'use strict';

const { spawn, execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const execFileAsync = promisify(execFile);
const { sendRaw } = require('./transport-tcp');

/** Yazıcı listesi cache — her basımda PowerShell Get-Printer çağrılmasın */
let _printerListCache = { at: 0, list: null };
const PRINTER_LIST_TTL_MS = 3 * 60 * 1000;
const _resolveCache = new Map(); // hintLower -> { at, name }

function psEscape(s) {
  return String(s || '').replace(/'/g, "''");
}

function lanTargetFromPrinterRow(p) {
  if (!p) return null;
  const portName = String(p.portName || '');
  if (/^(USB|COM|LPT|FILE:|DOT4|BTH)/i.test(portName)) return null;
  let host = String(p.host || '').trim();
  if (!host) {
    const m = portName.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/);
    if (m) host = m[1];
  }
  if (!host || host === '0.0.0.0' || host === '127.0.0.1') return null;
  let port = parseInt(p.port, 10) || 0;
  if (port === 515 || port === 631 || port === 80 || port === 443) return null;
  if (!port || port < 1 || port > 65535) port = 9100;
  return { host, port };
}

async function listWindowsPrinters(opts = {}) {
  const now = Date.now();
  if (
    !opts.fresh &&
    _printerListCache.list &&
    now - _printerListCache.at < PRINTER_LIST_TTL_MS
  ) {
    return _printerListCache.list;
  }
  const script = `
$ErrorActionPreference='Continue'
$def = (Get-CimInstance -ClassName Win32_Printer -Filter "Default=$true" -ErrorAction SilentlyContinue | Select-Object -First 1).Name
$portMap = @{}
try {
  Get-PrinterPort -ErrorAction SilentlyContinue | ForEach-Object {
    $addr = ''
    try { $addr = [string]$_.PrinterHostAddress } catch {}
    if (-not $addr) {
      try {
        $url = [string]$_.DeviceURL
        if ($url -match '(\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3})') { $addr = $Matches[1] }
      } catch {}
    }
    $pn = 0
    try { $pn = [int]$_.PortNumber } catch {}
    $portMap[$_.Name] = @{ Host = $addr; Port = $pn }
  }
} catch {}
try {
  Get-CimInstance Win32_TCPIPPrinterPort -ErrorAction SilentlyContinue | ForEach-Object {
    $nm = [string]$_.Name
    $ha = [string]$_.HostAddress
    $pn = 0
    try { $pn = [int]$_.PortNumber } catch {}
    if ($ha -and (-not $portMap.ContainsKey($nm) -or -not $portMap[$nm].Host)) {
      $portMap[$nm] = @{ Host = $ha; Port = $pn }
    }
  }
} catch {}
Get-Printer | ForEach-Object {
  $h = ''
  $p = 0
  $info = $portMap[$_.PortName]
  if ($info) { $h = [string]$info.Host; $p = [int]$info.Port }
  if (-not $h -and $_.PortName -match '(\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3})') { $h = $Matches[1] }
  [PSCustomObject]@{ Name = $_.Name; Default = ($_.Name -eq $def); PortName = $_.PortName; Host = $h; Port = $p }
} | ConvertTo-Json -Compress
`;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 }
    );
    const raw = stdout.trim();
    if (!raw) {
      _printerListCache = { at: now, list: [] };
      return [];
    }
    let parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) parsed = [parsed];
    const list = parsed.map((p) => ({
      name: p.Name,
      default: !!p.Default,
      portName: p.PortName || '',
      host: p.Host || '',
      port: parseInt(p.Port, 10) || 0,
    }));
    _printerListCache = { at: now, list };
    return list;
  } catch (e) {
    if (_printerListCache.list) return _printerListCache.list;
    return [];
  }
}

async function resolveLanTarget(printerName, { fresh = false } = {}) {
  const name = String(printerName || '').trim();
  try {
    const list = await listWindowsPrinters({ fresh });
    let hit = null;
    if (name) {
      const hl = name.toLowerCase();
      hit = list.find((p) => p.name === name) || list.find((p) => String(p.name).toLowerCase() === hl);
    } else {
      hit = list.find((p) => p.default) || list[0];
    }
    return lanTargetFromPrinterRow(hit);
  } catch (_) {
    return null;
  }
}

// Uygulama başlarken arka planda önceden yazıcı listesini RAM önbelleğine al (0ms gecikme için)
if (process.platform === 'win32') {
  setImmediate(() => {
    listWindowsPrinters().catch(() => {});
  });
}

function normPrinterLabel(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

async function resolveWin32PrinterName(hint) {
  const h = String(hint || '').trim();
  if (!h || process.platform !== 'win32') return h;
  const key = h.toLowerCase();
  const cached = _resolveCache.get(key);
  if (cached && Date.now() - cached.at < PRINTER_LIST_TTL_MS) {
    return cached.name;
  }
  try {
    const printers = await listWindowsPrinters();
    const names = printers.map((p) => p.name);
    const hl = h.toLowerCase();
    for (const name of names) {
      if (name.toLowerCase() === hl) {
        _resolveCache.set(key, { at: Date.now(), name });
        return name;
      }
    }
    const hn = normPrinterLabel(h);
    const normMatches = names.filter((n) => normPrinterLabel(n) === hn);
    if (normMatches.length === 1) {
      _resolveCache.set(key, { at: Date.now(), name: normMatches[0] });
      return normMatches[0];
    }
    for (const name of names) {
      if (name === h) {
        _resolveCache.set(key, { at: Date.now(), name });
        return name;
      }
    }
  } catch (_) {
    /* ignore */
  }
  _resolveCache.set(key, { at: Date.now(), name: h });
  return h;
}

// --------------------------------------------------------------------------
// PERSISTENT WIN32 PRINTER WORKER DAEMON (0 Saniye / 5ms Baskı Gecikmesi)
// --------------------------------------------------------------------------
let _daemonProc = null;
let _daemonRl = null;
let _daemonReady = false;
let _daemonPendingJobs = new Map(); // id -> { resolve, reject, timeoutTimer }
let _jobIdCounter = 0;

const DAEMON_SCRIPT = `
$ErrorActionPreference='Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class GmRawPrint {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct DOCINFO { [MarshalAs(UnmanagedType.LPWStr)] public string pDocName; [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile; [MarshalAs(UnmanagedType.LPWStr)] public string pDatatype; }
  [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool OpenPrinter(string p, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool StartDocPrinter(IntPtr h, int lvl, ref DOCINFO d);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool WritePrinter(IntPtr h, byte[] b, int c, out int w);
}
"@

[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::ReadLine()
  if ($null -eq $line) { break }
  $line = $line.Trim()
  if ($line -eq "") { continue }
  $reqId = "0"
  try {
    $job = $line | ConvertFrom-Json
    $reqId = $job.id
    $printer = $job.printer
    $file = $job.file

    if ([string]::IsNullOrWhiteSpace($printer)) {
      $printer = (Get-CimInstance -ClassName Win32_Printer -Filter "Default=$true" -ErrorAction SilentlyContinue | Select-Object -First 1).Name
    }
    if ([string]::IsNullOrWhiteSpace($printer)) { throw "Yazici bulunamadi" }

    $bytes = [System.IO.File]::ReadAllBytes($file)
    [IntPtr]$h = [IntPtr]::Zero
    if (-not [GmRawPrint]::OpenPrinter($printer, [ref]$h, [IntPtr]::Zero)) { throw "OpenPrinter basarisiz: $printer" }
    try {
      $di = New-Object GmRawPrint+DOCINFO
      $di.pDocName = 'GaziMenu'
      $di.pOutputFile = $null
      $di.pDatatype = 'RAW'
      if (-not [GmRawPrint]::StartDocPrinter($h, 1, [ref]$di)) {
        $err = [System.Runtime.InteropServices.Marshal]::GetLastWin32Error()
        throw "StartDocPrinter basarisiz err=$err"
      }
      try {
        if (-not [GmRawPrint]::StartPagePrinter($h)) { throw "StartPagePrinter basarisiz" }
        [int]$written = 0
        if (-not [GmRawPrint]::WritePrinter($h, $bytes, $bytes.Length, [ref]$written)) { throw "WritePrinter basarisiz" }
        [void][GmRawPrint]::EndPagePrinter($h)
      } finally { [void][GmRawPrint]::EndDocPrinter($h) }
    } finally { [void][GmRawPrint]::ClosePrinter($h) }

    [Console]::Out.WriteLine('{"id":"' + $reqId + '","ok":true}')
    [Console]::Out.Flush()
  } catch {
    $errMsg = $_.Exception.Message -replace '"', '\\"'
    [Console]::Out.WriteLine('{"id":"' + $reqId + '","ok":false,"error":"' + $errMsg + '"}')
    [Console]::Out.Flush()
  }
}
`;

function ensureDaemonRunning() {
  if (_daemonProc && _daemonReady && !_daemonProc.killed) return _daemonProc;

  try {
    _daemonProc = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', DAEMON_SCRIPT],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
    );

    _daemonRl = readline.createInterface({ input: _daemonProc.stdout });
    _daemonRl.on('line', (line) => {
      const trimmed = line.trim();
      if (trimmed === 'READY') {
        _daemonReady = true;
        return;
      }
      if (trimmed.startsWith('{')) {
        try {
          const res = JSON.parse(trimmed);
          const pending = _daemonPendingJobs.get(res.id);
          if (pending) {
            clearTimeout(pending.timeoutTimer);
            _daemonPendingJobs.delete(res.id);
            if (res.ok) pending.resolve(true);
            else pending.reject(new Error(res.error || 'Daemon print failed'));
          }
        } catch (_) {}
      }
    });

    _daemonProc.on('exit', () => {
      _daemonReady = false;
      _daemonProc = null;
      for (const [id, pending] of _daemonPendingJobs.entries()) {
        clearTimeout(pending.timeoutTimer);
        pending.reject(new Error('Daemon exited'));
      }
      _daemonPendingJobs.clear();
    });

    _daemonProc.on('error', () => {
      _daemonReady = false;
      _daemonProc = null;
    });
  } catch (_) {
    _daemonReady = false;
    _daemonProc = null;
  }

  return _daemonProc;
}

// Uygulama başlarken yazıcı daemon'ını arka planda önden ısıt (0ms gecikme)
if (process.platform === 'win32') {
  setImmediate(() => {
    ensureDaemonRunning();
  });
}

function printRawViaDaemon(printer, filePath, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const daemon = ensureDaemonRunning();
    if (!daemon || !daemon.stdin || daemon.stdin.destroyed) {
      return reject(new Error('Daemon not available'));
    }

    const id = String(++_jobIdCounter);
    const timeoutTimer = setTimeout(() => {
      _daemonPendingJobs.delete(id);
      reject(new Error('Daemon response timeout'));
    }, timeoutMs);

    _daemonPendingJobs.set(id, { resolve, reject, timeoutTimer });

    const payload = JSON.stringify({ id, printer, file: filePath }) + '\n';
    try {
      daemon.stdin.write(payload);
    } catch (err) {
      clearTimeout(timeoutTimer);
      _daemonPendingJobs.delete(id);
      reject(err);
    }
  });
}

/**
 * @param {string} printerName
 * @param {Buffer|Uint8Array} data
 * @param {{ alreadyResolved?: boolean }} [opts]
 */
async function printRawWindows(printerName, data, opts = {}) {
  if (process.platform !== 'win32') throw new Error('win32 yalnizca Windows');
  const buf = Buffer.from(data);

  const printer = opts.alreadyResolved
    ? String(printerName || '').trim()
    : await resolveWin32PrinterName(printerName);

  async function tryLanTcp(fresh) {
    const lan = await resolveLanTarget(printer, { fresh });
    if (!lan) return false;
    try {
      await sendRaw(lan.host, lan.port, buf, 8);
      return true;
    } catch (eLan) {
      console.error(
        '[GaziMenu] LAN TCP print failed',
        lan.host + ':' + lan.port,
        eLan.message || eLan
      );
      return false;
    }
  }

  // Ağ kuyruğu (USB değil): Windows RAW sürücüsü StartDocPrinter'ı reddeder.
  // ESC/POS şablonu aynı kalır — JetDirect 9100'e ham gönder.
  if (await tryLanTcp(false)) {
    return;
  }

  const tmp = path.join(os.tmpdir(), `gm-raw-${Date.now()}.bin`);
  fs.writeFileSync(tmp, buf);

  // 1) Hızlı Yol: Kalıcı İşçi Süreç (Daemon) ile 5ms içinde basım
  try {
    await printRawViaDaemon(printer, tmp, 6000);
    try { fs.unlinkSync(tmp); } catch (_) {}
    return;
  } catch (eDaemon) {
    console.error('[GaziMenu] Daemon print failed, falling back to one-shot PowerShell:', eDaemon.message || eDaemon);
    if (await tryLanTcp(true)) {
      try { fs.unlinkSync(tmp); } catch (_) {}
      return;
    }
  }

  // 2) Yedek Yol: Tek seferlik PowerShell
  const pArg = printer ? psEscape(printer) : '';
  const script = `
$ErrorActionPreference='Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class GmRawPrint {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct DOCINFO { [MarshalAs(UnmanagedType.LPWStr)] public string pDocName; [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile; [MarshalAs(UnmanagedType.LPWStr)] public string pDatatype; }
  [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool OpenPrinter(string p, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool StartDocPrinter(IntPtr h, int lvl, ref DOCINFO d);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool WritePrinter(IntPtr h, byte[] b, int c, out int w);
}
"@
$bytes = [System.IO.File]::ReadAllBytes('${psEscape(tmp)}')
$printer = '${pArg}'
if ([string]::IsNullOrWhiteSpace($printer)) {
  $printer = (Get-CimInstance -ClassName Win32_Printer -Filter "Default=$true" | Select-Object -First 1).Name
}
if ([string]::IsNullOrWhiteSpace($printer)) { throw 'Yazici bulunamadi' }
[IntPtr]$h = [IntPtr]::Zero
if (-not [GmRawPrint]::OpenPrinter($printer, [ref]$h, [IntPtr]::Zero)) { throw 'OpenPrinter basarisiz' }
try {
  $di = New-Object GmRawPrint+DOCINFO
  $di.pDocName = 'GaziMenu'
  $di.pOutputFile = $null
  $di.pDatatype = 'RAW'
  if (-not [GmRawPrint]::StartDocPrinter($h, 1, [ref]$di)) {
    $err = [System.Runtime.InteropServices.Marshal]::GetLastWin32Error()
    throw "StartDocPrinter basarisiz err=$err"
  }
  try {
    if (-not [GmRawPrint]::StartPagePrinter($h)) { throw 'StartPagePrinter basarisiz' }
    [int]$written = 0
    if (-not [GmRawPrint]::WritePrinter($h, $bytes, $bytes.Length, [ref]$written)) { throw 'WritePrinter basarisiz' }
    [void][GmRawPrint]::EndPagePrinter($h)
  } finally { [void][GmRawPrint]::EndDocPrinter($h) }
} finally { [void][GmRawPrint]::ClosePrinter($h) }
`;

  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 20000 }
    );
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch (_) {
      /* ignore */
    }
  }
}

/**
 * Sanal yazıcılar (Microsoft Print to PDF vb.) — RAW ESC/POS geçersiz PDF üretir.
 * GDI TextDocument ile düz metin bas → geçerli PDF/XPS.
 * @param {string} printerName
 * @param {string} text
 * @param {{ alreadyResolved?: boolean }} [opts]
 */
async function printTextWindows(printerName, text, opts = {}) {
  if (process.platform !== 'win32') throw new Error('win32 yalnizca Windows');
  const body = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!body.trim()) throw new Error('bos_metin');

  const tmp = path.join(os.tmpdir(), `gm-text-${Date.now()}.txt`);
  fs.writeFileSync(tmp, body, 'utf8');

  const printer = opts.alreadyResolved
    ? String(printerName || '').trim()
    : await resolveWin32PrinterName(printerName);
  const pArg = printer ? psEscape(printer) : '';
  const script = `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$printer = '${pArg}'
$lines = [System.IO.File]::ReadAllLines('${psEscape(tmp)}', [System.Text.Encoding]::UTF8)
$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.DocumentName = 'GaziMenu Fis'
if (-not [string]::IsNullOrWhiteSpace($printer)) {
  $doc.PrinterSettings.PrinterName = $printer
}
if (-not $doc.PrinterSettings.IsValid) { throw "Gecersiz yazici: $printer" }
$script:lineIdx = 0
$font = New-Object System.Drawing.Font 'Consolas', 9
$doc.add_PrintPage({
  param($sender, $e)
  $left = 24
  $top = 24
  $lineH = 13
  $bottom = $e.MarginBounds.Bottom
  if ($bottom -le 0) { $bottom = $e.PageBounds.Height - 24 }
  $y = $top
  while ($script:lineIdx -lt $lines.Length) {
    if ($y + $lineH -gt $bottom) {
      $e.HasMorePages = $true
      return
    }
    $e.Graphics.DrawString($lines[$script:lineIdx], $font, [System.Drawing.Brushes]::Black, $left, $y)
    $y += $lineH
    $script:lineIdx++
  }
  $e.HasMorePages = $false
})
try {
  $doc.Print()
} finally {
  $doc.Dispose()
  $font.Dispose()
}
`;

  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout: 120000 }
    );
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch (_) {
      /* ignore */
    }
  }
}

module.exports = {
  listWindowsPrinters,
  resolveWin32PrinterName,
  printRawWindows,
  printTextWindows,
};

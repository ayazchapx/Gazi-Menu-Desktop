'use strict';

const {
  env,
  boolEnv,
  loadConfig,
  deriveWakeUrl,
  deriveKesfetUrl,
  resolveCihazKimligi,
  cfgWakeDefault,
  cfgWsDefault,
  resolveConfig,
  resolveConfigAsync,
  PRINT_AGENT_VERSION,
} = require('./config');
const { tryRefreshCredential, isAuthForbiddenResponse } = require('./agent-auth');
const { appendMutfakAuthQuery, getJson, postJson, postForm } = require('./http');
const { mutfakAuthHeaders } = require('./http');
const {
  setLogFormat,
  normalizeLogLevel,
  redactUrl,
  logLine,
  sonResponseSummary,
  ackSummary,
  basarisizSummary,
  metrikResponseSummary,
  printJobSummaryForLog,
} = require('./log');
const { sendRaw, parseHostPort } = require('./transport-tcp');
const { printRawWindows, resolveWin32PrinterName } = require('./transport-win32');
const { sendPdfJob } = require('./transport-pdf');
const { printJobToEscpos, metinToEscposWrapped } = require('./render-escpos');
const { listLocalPrinters } = require('./discover-printers');
const { WsPrintBridge } = require('./ws-bridge');
const {
  printJobLocal,
  looksLikeFisTemplateJson,
  printableHtmlFromJob,
  escposB64LooksLikeTemplateJson,
} = require('../lan/print-local');
const { normalizePrintJobForLocalSablon } = require('../lan/print-job-html');

function sleep(sec) {
  return new Promise((r) => setTimeout(r, sec * 1000));
}

function paperCharsFromSon(cfg, data) {
  for (const raw of [data.paper_chars, cfg.paper_chars]) {
    if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
      const p = parseInt(raw, 10);
      if (p >= 24 && p <= 64) return p;
    }
  }
  return 42;
}

function ensureEscposCp857Init(payload) {
  if (!payload || !payload.length) return payload;
  const head = payload.slice(0, 96);
  if (head.includes(Buffer.from([0x1b, 0x74, 0x0d]))) return payload;
  if (payload[0] === 0x1b && payload[1] === 0x40) {
    return Buffer.concat([Buffer.from([0x1b, 0x40, 0x1b, 0x74, 0x0d]), payload.slice(2)]);
  }
  return Buffer.concat([Buffer.from([0x1b, 0x40, 0x1b, 0x74, 0x0d]), payload]);
}

function decodeServerEscposB64(data) {
  const raw = data.escpos_b64;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  if (escposB64LooksLikeTemplateJson(raw)) return null;
  try {
    return ensureEscposCp857Init(Buffer.from(raw.trim(), 'base64'));
  } catch (_) {
    return null;
  }
}

function metinAsRawEscpos(metin) {
  if (!String(metin || '').trim()) return null;
  const b = Buffer.from(metin, 'latin1');
  if (b[0] === 0x1b) return b;
  return null;
}

function buildPayloadBytes(cfg, data) {
  const render = String(cfg.render || 'escpos').toLowerCase().trim();
  const paper = paperCharsFromSon(cfg, data);
  const metin = typeof data.metin === 'string' ? data.metin : '';
  const meta = {
    render_config: render,
    paper_chars: paper,
    metin_len: metin.length,
    path: 'empty',
    payload_bytes: 0,
  };

  const b64 = decodeServerEscposB64(data);
  if (b64) {
    meta.path = 'server_escpos_b64';
    meta.payload_bytes = b64.length;
    return [b64, 'server_escpos_b64', meta];
  }

  const rawMetin = metinAsRawEscpos(metin);
  if (rawMetin && render !== 'metin') {
    meta.path = 'server_metin_raw_escpos';
    meta.payload_bytes = rawMetin.length;
    return [rawMetin, 'server_metin_raw_escpos', meta];
  }

  if (render === 'metin') {
    if (looksLikeFisTemplateJson(metin)) {
      return [Buffer.alloc(0), 'bos', meta];
    }
    const b = metin.trim() ? metinToEscposWrapped(metin, paper) : Buffer.alloc(0);
    meta.path = 'config_render_metin';
    meta.payload_bytes = b.length;
    return [b, 'metin', meta];
  }

  if (metin.trim() && !looksLikeFisTemplateJson(metin)) {
    const b = metinToEscposWrapped(metin, paper);
    meta.path = 'server_metin_wrapped';
    meta.payload_bytes = b.length;
    return [b, 'server_metin_wrapped', meta];
  }

  if (data.print_job && typeof data.print_job === 'object') {
    const b = printJobToEscpos(data.print_job, paper);
    if (b && b.length) {
      meta.path = 'print_job_escpos';
      meta.payload_bytes = b.length;
      return [b, 'print_job_escpos', meta];
    }
  }

  return [Buffer.alloc(0), 'bos', meta];
}

function overrideAddr(cfg, yaziciId) {
  const po = cfg.printer_overrides;
  if (!po || typeof po !== 'object' || yaziciId <= 0) return ['', 0];
  const block = po[String(yaziciId)];
  if (!block || typeof block !== 'object') return ['', 0];
  return [String(block.host || block.ip || '').trim(), parseInt(block.port || 9100, 10)];
}

async function resolvePrinterForJob(cfg, data) {
  for (const key of ['win32_printer', 'win32_printer_ad']) {
    const v = String(data[key] || '').trim();
    if (v) return resolveWin32PrinterName(v);
  }
  const ya = String(data.yazici_adi || '').trim();
  if (ya) return resolveWin32PrinterName(ya);
  const cfgv = String(cfg.win32_printer || env('GM_MUTFAK_PRINTER') || '').trim();
  if (cfgv) return resolveWin32PrinterName(cfgv);
  // Bos ise Windows varsayilan ofis yazicisi yerine termal POS tercih et
  try {
    const { listWindowsPrinters } = require('./transport-win32');
    const { isVirtualDocumentPrinter } = require('./render-escpos');
    const list = await listWindowsPrinters();
    const thermal = list.find((p) => {
      const n = String((p && p.name) || '')
        .trim()
        .toLowerCase();
      if (!n || isVirtualDocumentPrinter(n)) return false;
      if (/epson\s*l\d|l3360|l1210|m2070|laserjet|officejet|deskjet|inkjet|samsung/.test(n)) {
        return false;
      }
      return /(?:^|[^a-z])pos(?:[^a-z]|$)|mp-?pos|xp-?\d|xprinter|bixolon|thermal|termal|\b80\b/.test(
        n
      );
    });
    if (thermal && thermal.name) return String(thermal.name);
  } catch (_) {
    /* ignore */
  }
  return '';
}

async function sendBytes(cfg, data, payload, yaziciId) {
  const transport = String(cfg.transport || 'auto').toLowerCase().trim();
  const yazId = parseInt(yaziciId || data.yazici_id || 0, 10) || 0;
  const apiIp = String(data.yazici_ip || '').trim();
  const apiPort = parseInt(data.yazici_port || 9100, 10);
  const [oh, op] = overrideAddr(cfg, yazId);
  const [host, port] = parseHostPort(apiIp, apiPort, [oh, op]);
  const timeout = parseFloat(cfg.tcp_timeout_sec || 12);
  const winName = await resolvePrinterForJob(cfg, data);
  const steps = [];
  const details = {
    transport_config: transport,
    resolved_tcp_host: host || null,
    win32_printer_effective: winName || '(windows varsayilan)',
    payload_bytes: payload.length,
    steps,
    final_transport: null,
  };

  if (['tcp', 'auto'].includes(transport) && host) {
    const step = { op: 'tcp_sendall', host, port, timeout_sec: timeout };
    const t0 = Date.now();
    try {
      await sendRaw(host, port, payload, timeout);
      step.ok = true;
      step.elapsed_ms = Date.now() - t0;
      steps.push(step);
      details.final_transport = 'tcp';
      return [true, details];
    } catch (e) {
      step.ok = false;
      step.error = String(e);
      step.elapsed_ms = Date.now() - t0;
      steps.push(step);
      if (transport === 'tcp' || cfg.tcp_fallback_win32 === false) {
        details.final_transport = 'tcp_failed';
        return [false, details];
      }
    }
  }

  if (['win32', 'auto'].includes(transport)) {
    const { isVirtualDocumentPrinter, escposBufferToPlainText } = require('./render-escpos');
    const { printTextWindows } = require('./transport-win32');
    if (isVirtualDocumentPrinter(winName)) {
      const step = { op: 'win32_gdi_text', printer: winName || '(default)' };
      try {
        const text = escposBufferToPlainText(payload);
        await printTextWindows(winName, text || '(bos fis)');
        step.ok = true;
        steps.push(step);
        details.final_transport = 'win32_gdi_text';
        return [true, details];
      } catch (e) {
        step.ok = false;
        step.error = String(e);
        steps.push(step);
        details.final_transport = 'win32_gdi_failed';
        return [false, details];
      }
    }
    const step = { op: 'win32_raw', printer: winName || '(default)' };
    try {
      await printRawWindows(winName, payload);
      step.ok = true;
      steps.push(step);
      details.final_transport = 'win32';
      return [true, details];
    } catch (e) {
      step.ok = false;
      step.error = String(e);
      steps.push(step);
      details.final_transport = 'win32_failed';
      return [false, details];
    }
  }

  details.final_transport = 'unresolved';
  return [false, details];
}

function classifyPrintFailure(sendDetails, payloadSource) {
  const ft = String(sendDetails.final_transport || '');
  const steps = sendDetails.steps || [];
  let firstErr = '';
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (s && s.ok === false) {
      firstErr = String(s.error || '');
      break;
    }
  }
  const combined = (ft + ' ' + firstErr).toLowerCase();
  const human = `print_agent_send_failed: ${payloadSource}${firstErr ? ' | ' + firstErr.slice(0, 200) : ''}`;
  if (/timeout|timed out/.test(combined)) return ['timeout', human];
  if (/ssl|tls|certificate/.test(combined)) return ['tls', human];
  if (/refused|reset|unreachable|network|broken pipe/.test(combined)) return ['net', human];
  if (/win32/.test(ft) && /failed/.test(ft)) return ['print_win32', human];
  if (/pdf/.test(ft) || /pdf/.test(payloadSource)) return ['print_pdf', human];
  if (ft === 'tcp_failed') return ['print_tcp', human];
  return ['print_pdf', human];
}

async function fetchWake(wakeUrl, token, rev, tSec) {
  tSec = Math.max(12, Math.min(55, parseFloat(tSec)));
  const u = new URL(wakeUrl);
  u.searchParams.set('rev', String(parseInt(rev, 10)));
  u.searchParams.set('t', String(tSec));
  return getJson(appendMutfakAuthQuery(u.toString(), token), token, (tSec + 40) * 1000);
}

async function fetchMetrik(url, token, yaziciId) {
  const u = new URL(url);
  u.searchParams.set('islem', 'metrik');
  if (yaziciId) u.searchParams.set('yazici_id', yaziciId);
  return getJson(u.toString(), token, 30000);
}

async function fetchSon(url, token, yaziciId, cihazKimligi) {
  const u = new URL(url);
  u.searchParams.set('islem', 'son');
  if (yaziciId) u.searchParams.set('yazici_id', yaziciId);
  if (cihazKimligi) u.searchParams.set('cihaz_kimligi', cihazKimligi);
  return getJson(u.toString(), token, 60000);
}

async function postAck(url, token, kuyrukId, yaziciId) {
  const fields = { islem: 'tamam', kuyruk_id: String(kuyrukId) };
  if (yaziciId) fields.yazici_id = yaziciId;
  return postForm(url, token, fields);
}

async function postBirak(url, token, kuyrukId, yaziciId) {
  const fields = { islem: 'birak', kuyruk_id: String(kuyrukId) };
  if (yaziciId) fields.yazici_id = yaziciId;
  return postForm(url, token, fields);
}

async function postBasarisiz(url, token, kuyrukId, yaziciId, neden, nedenKodu) {
  const fields = {
    islem: 'basarisiz',
    kuyruk_id: String(kuyrukId),
    neden: String(neden).slice(0, 240),
    neden_kodu: String(nedenKodu || '').trim().toLowerCase().slice(0, 24),
  };
  if (yaziciId) fields.yazici_id = yaziciId;
  return postForm(url, token, fields);
}

class PrintAgentRunner {
  constructor(configPath) {
    this.configPath = configPath;
    this._stop = false;
    this._ws = null;
  }

  stop() {
    this._stop = true;
    if (this._ws) this._ws.stop();
  }

  async run() {
    const cfg = loadConfig(this.configPath);
    let { url, token, configDir, error } = await resolveConfigAsync(this.configPath, cfg);
    if (!url || !token) {
      logLine(0, 'error', 'agent_config_missing', { detail: error || 'api_url veya kimlik bilgisi bos' });
      throw new Error(error || 'api_url/token eksik');
    }

    const logLevel = normalizeLogLevel(env('GM_PRINT_AGENT_LOG_LEVEL') || cfg.log_level || 'normal');
    setLogFormat(env('GM_PRINT_AGENT_LOG_FORMAT') || cfg.log_format);
    const pollRaw = parseFloat(env('GM_MUTFAK_POLL_SEC') || cfg.poll_sec || 0.35);
    const poll = Number.isFinite(pollRaw) ? Math.max(0.15, Math.min(0.45, pollRaw)) : 0.35;
    const yaziciId = env('GM_MUTFAK_YAZICI_ID') || String(cfg.yazici_id || '').trim();
    const dry = boolEnv('GM_MUTFAK_DRY_RUN') || boolEnv('GM_PRINT_AGENT_DRY_RUN');

    const wakeUrl = deriveWakeUrl(url);
    let wakeEnabled = env('GM_MUTFAK_WAKE') ? boolEnv('GM_MUTFAK_WAKE') : cfgWakeDefault(cfg);
    if (wakeEnabled && !wakeUrl) wakeEnabled = false;

    let wsEnabled = env('GM_MUTFAK_WS') ? boolEnv('GM_MUTFAK_WS') : cfgWsDefault(cfg);
    const wakeT = parseFloat(env('GM_MUTFAK_WAKE_T') || cfg.wake_sec || cfg.wake_t || 10);
    let wsSafetySec = parseFloat(cfg.ws_safety_poll_sec || 0.35);
    if (!Number.isFinite(wsSafetySec) || wsSafetySec < 0.2) wsSafetySec = 0.35;
    if (wsSafetySec > 0.5) wsSafetySec = 0.35;

    let metrikInterval = parseFloat(env('GM_MUTFAK_METRIK_INTERVAL_SEC') || (cfg.metrik_interval_sec ?? 300));
    if (metrikInterval < 0) metrikInterval = 0;

    const kesfetUrl = deriveKesfetUrl(url);
    let kesfetOnStart = true;
    if (process.env.GM_MUTFAK_KESFET_ON_START !== undefined) {
      kesfetOnStart = boolEnv('GM_MUTFAK_KESFET_ON_START');
    } else if (cfg.kesfet_on_start !== undefined) {
      kesfetOnStart = cfg.kesfet_on_start !== false;
    }

    const rawCihaz = env('GM_MUTFAK_CIHAZ_KIMLIGI') || String(cfg.cihaz_kimligi || '').trim();
    const { id: cihazKimligi, meta: cihazMeta } = resolveCihazKimligi(configDir, rawCihaz);

    logLine(logLevel, 'info', 'agent_start', {
      api_url: redactUrl(url),
      poll_sec: poll,
      wake_longpoll: wakeEnabled,
      ws_enabled: wsEnabled,
      kesfet_on_start: kesfetOnStart,
    });

    if (cihazMeta?.kaynak === 'yeni_dosya') {
      logLine(logLevel, 'info', 'cihaz_kimligi_olusturuldu', { dosya: cihazMeta.dosya_adi });
    }

    if (kesfetOnStart && kesfetUrl && cihazKimligi && cihazKimligi.length <= 36) {
      try {
        const ylist = await listLocalPrinters();
        if (ylist.length) {
          const kr = await postJson(kesfetUrl, token, { cihaz_kimligi: cihazKimligi, yazicilar: ylist });
          logLine(logLevel, 'info', 'kesfet_baslangic', {
            yazici_sayisi: ylist.length,
            status: kr.status,
            eklenen: kr.eklenen,
            guncellenen: kr.guncellenen,
          });
        } else {
          logLine(logLevel, 'warn', 'kesfet_atlama_bos_liste', { platform: process.platform });
        }
      } catch (e) {
        logLine(logLevel, 'warn', 'kesfet_baslangic_hata', { error: String(e) });
      }
    }

    let wsBridge = null;
    if (wsEnabled) {
      try {
        wsBridge = await WsPrintBridge.start(url, token, logLine, logLevel);
        this._ws = wsBridge;
      } catch (e) {
        logLine(logLevel, 'warn', 'ws_start_failed', { error: String(e) });
      }
    }

    let panelRev = 0;
    let wakeBackoff = 1;
    let lastOkPrintAt = null;
    let lastMetrikMono = Date.now() - metrikInterval * 1000;
    let lastTransportLogged = '';
    let lastWsSafetySon = Date.now();
    let burstDrain = false;
    let pendingBootstrapDrain = false;
    const agentStarted = Date.now();

    try {
      const mr0 = await fetchMetrik(url, token, yaziciId);
      if (parseInt(mr0?.metrik?.bekleyen || 0, 10) > 0) pendingBootstrapDrain = true;
    } catch (_) {
      /* ignore */
    }

    while (!this._stop) {
      if (metrikInterval > 0 && Date.now() - lastMetrikMono >= metrikInterval * 1000) {
        lastMetrikMono = Date.now();
        if (cihazKimligi && cihazKimligi.length <= 36) {
          try {
            await postJson(url, token, {
              islem: 'heartbeat',
              cihaz_kimligi: cihazKimligi,
              versiyon: env('GM_MUTFAK_AGENT_VERSION') || PRINT_AGENT_VERSION,
              uptime_sec: Math.max(0, Math.floor((Date.now() - agentStarted) / 1000)),
            });
          } catch (_) {
            /* ignore */
          }
        }
        try {
          const mr = await fetchMetrik(url, token, yaziciId);
          logLine(2, 'info', 'ops_metrik', { last_ok_print_at: lastOkPrintAt, ...metrikResponseSummary(mr) });
        } catch (e) {
          logLine(2, 'error', 'ops_metrik_failed', { error: String(e) });
        }
      }

      const useWake = wakeEnabled && wakeUrl && (!wsBridge || wsBridge.useWakeFallback());
      let transport = 'poll_only';
      if (wsBridge && wsBridge.isConnected() && !wsBridge.useWakeFallback()) transport = 'websocket';
      else if (useWake) transport = 'wake_longpoll';

      if (transport !== lastTransportLogged) {
        lastTransportLogged = transport;
        logLine(logLevel, 'info', 'realtime_transport', { transport });
      }

      let forceImmediateSon = burstDrain || pendingBootstrapDrain;
      if (wsBridge?.consumePrintSignal()) forceImmediateSon = true;

      if (!forceImmediateSon && useWake && wakeUrl) {
        let wsWait = null;
        try {
          let wr = null;
          if (wsBridge && typeof wsBridge.waitUntilOpen === 'function') {
            wsWait = wsBridge.waitUntilOpen(Math.max(2000, (Number(wakeT) || 12) + 45) * 1000);
            const raced = await Promise.race([
              fetchWake(wakeUrl, token, panelRev, wakeT).then((x) => ({ t: 'wake', wr: x })),
              wsWait.then((ok) => ({ t: ok ? 'ws' : 'none' })),
            ]);
            if (raced.t === 'ws') continue;
            wr = raced.wr || null;
          }
          if (!wr) wr = await fetchWake(wakeUrl, token, panelRev, wakeT);
          wakeBackoff = 1;
          panelRev = parseInt(wr.rev, 10);
          if (!wr.changed) {
            await sleep(Math.max(0.05, Math.min(parseFloat(wr.next_poll_ms || 180) / 1000, 5)));
            continue;
          }
        } catch (e) {
          wakeBackoff = Math.min(wakeBackoff * 2, 120);
          logLine(logLevel, 'error', 'wake_http_error', { error: String(e), backoff_sec: wakeBackoff });
          await sleep(Math.min(wakeBackoff, 5));
        } finally {
          if (wsWait && typeof wsWait.cancel === 'function') wsWait.cancel();
        }
      } else if (!forceImmediateSon && wsBridge && !wsBridge.useWakeFallback()) {
        await wsBridge.waitOrSleep(Math.min(poll, 1));
        if (Date.now() - lastWsSafetySon < wsSafetySec * 1000 && !wsBridge.consumePrintSignal()) continue;
        lastWsSafetySon = Date.now();
      }

      let data;
      try {
        data = await fetchSon(url, token, yaziciId, cihazKimligi);
        wakeBackoff = 1;
      } catch (e) {
        let refreshed = false;
        if (e.status === 403) {
          try {
            const body = JSON.parse(String(e.body || '{}'));
            if (isAuthForbiddenResponse(body)) {
              const next = await tryRefreshCredential(this.configPath, cfg, url, token);
              if (next.refreshed) {
                url = next.url;
                token = next.token;
                refreshed = true;
                logLine(logLevel, 'warning', 'auth_refreshed', { api_url: redactUrl(url) });
              }
            }
          } catch (_) {
            /* ignore */
          }
        }
        if (refreshed) continue;
        logLine(logLevel, 'error', 'son_http_error', { error: String(e), url: redactUrl(url) });
        await sleep(Math.max(poll, 5));
        continue;
      }

      if (data.status !== 'var') {
        burstDrain = false;
        pendingBootstrapDrain = false;
        if (!forceImmediateSon) await sleep(poll);
        continue;
      }

      const kuyrukId = parseInt(data.kuyruk_id || 0, 10);
      let pdfMode = !!data.pdf_mode && !!String(data.pdf_url || '').trim();
      let payload = Buffer.alloc(0);
      let src = '';
      let buildMeta = {};
      const job = normalizePrintJobForLocalSablon(Object.assign({}, data));
      if (!job.print_job) {
        if (looksLikeFisTemplateJson(job.metin)) job.metin = '';
        const extractedHtml = printableHtmlFromJob(data);
        if (extractedHtml) job.html = extractedHtml;
        else if (looksLikeFisTemplateJson(job.html)) job.html = '';
        if (escposB64LooksLikeTemplateJson(job.escpos_b64)) job.escpos_b64 = '';
      }

      // Web kuyruğu: ürün verisi + masaüstü şablon (sunucu html/escpos yok)
      if (job.print_job || printableHtmlFromJob(job)) {
        try {
          const localRes = await printJobLocal(job, cfg);
          if (localRes && localRes.ok) {
            logLine(logLevel, 'info', 'job_alindi', {
              ...sonResponseSummary(data),
              payload_source: 'print_job_local',
              payload_bytes: Number(localRes.bytes) || 0,
              pdf_mode: false,
            });
            logLine(logLevel, 'info', 'gonderim_tamam', {
              kuyruk_id: kuyrukId,
              ok: true,
              payload_source: 'print_job_local',
              ...localRes,
            });
            if (kuyrukId > 0) {
              try {
                await postAck(url, token, kuyrukId, yaziciId);
              } catch (_) {
                /* ignore */
              }
            }
            burstDrain = true;
            continue;
          }
        } catch (eLocal) {
          logLine(logLevel, 'warn', 'print_job_local_fallback', {
            kuyruk_id: kuyrukId,
            error: String(eLocal && eLocal.message ? eLocal.message : eLocal),
          });
        }
      }

      const [fastPayload, fastSrc, fastMeta] = buildPayloadBytes(cfg, job);
      if (fastPayload && fastPayload.length > 0) {
        payload = fastPayload;
        src = fastSrc;
        buildMeta = fastMeta;
        pdfMode = false; // Termal yazıcılarda 1.3s PDF yavaşlığı yerine 0.05s anlık ESC/POS kullan
      } else if (looksLikeFisTemplateJson(data.metin) || looksLikeFisTemplateJson(data.html)) {
        logLine(logLevel, 'warn', 'sablon_json_atladi', {
          kuyruk_id: kuyrukId,
          detail: 'Web kuyrugu fis sablonu JSON gonderdi; print_job/html yok',
        });
      }

      logLine(logLevel, 'info', 'job_alindi', {
        ...sonResponseSummary(data),
        payload_source: pdfMode ? 'server_pdf' : src,
        payload_bytes: payload.length,
        pdf_mode: pdfMode,
      });

      if (!pdfMode && !payload.length) {
        if (kuyrukId > 0) {
          try {
            await postAck(url, token, kuyrukId, yaziciId);
          } catch (_) {
            try {
              await postBirak(url, token, kuyrukId, yaziciId);
            } catch (_) {
              /* ignore */
            }
          }
        }
        continue;
      }

      let okPrint = false;
      let sendDetails = {};
      try {
        if (dry) {
          okPrint = true;
        } else if (pdfMode) {
          [okPrint, sendDetails] = await sendPdfJob(cfg, data, token, kuyrukId);
          if (!okPrint) {
            const [fbPayload, fbSrc] = buildPayloadBytes(cfg, data);
            if (fbPayload.length) {
              [okPrint, sendDetails] = await sendBytes(cfg, data, fbPayload, yaziciId);
            }
          }
        } else {
          [okPrint, sendDetails] = await sendBytes(cfg, data, payload, yaziciId);
          logLine(logLevel, 'info', okPrint ? 'gonderim_tamam' : 'gonderim_basarisiz', {
            kuyruk_id: kuyrukId,
            ok: okPrint,
            payload_source: src,
            ...sendDetails,
          });
        }
      } catch (e) {
        logLine(logLevel, 'error', 'gonderim_exception', { kuyruk_id: kuyrukId, error: String(e) });
        okPrint = false;
      }

      if (!okPrint && kuyrukId > 0) {
        try {
          const [code, hum] = classifyPrintFailure(sendDetails, src);
          await postBasarisiz(url, token, kuyrukId, yaziciId, hum, code);
        } catch (_) {
          try {
            await postBirak(url, token, kuyrukId, yaziciId);
          } catch (_) {
            /* ignore */
          }
        }
        await sleep(0.3);
        continue;
      }

      if (kuyrukId <= 0) {
        await sleep(poll);
        continue;
      }

      try {
        const ack = await postAck(url, token, kuyrukId, yaziciId);
        const needBirak = ack.status !== 'ok' || ack.guncellendi === false;
        logLine(logLevel, 'info', needBirak ? 'ack_tamam' : 'ack_tamam', {
          kuyruk_id: kuyrukId,
          need_birak: needBirak,
          ...ackSummary(ack),
        });
        if (!needBirak) {
          lastOkPrintAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
          burstDrain = true;
          pendingBootstrapDrain = false;
        } else {
          await postBirak(url, token, kuyrukId, yaziciId);
        }
      } catch (e) {
        try {
          await postBirak(url, token, kuyrukId, yaziciId);
        } catch (_) {
          /* ignore */
        }
      }
    }
  }
}

module.exports = { PrintAgentRunner };

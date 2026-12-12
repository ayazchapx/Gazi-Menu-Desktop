<#
.SYNOPSIS
  GaziMenu'yu Windows kiosk hesabi olarak kurar (Ayarlar listesine ihtiyac yok).

.DESCRIPTION
  Windows Ayarlar kiosk listesi SADECE Store/UWP uygulamalarini gosterir.
  GaziMenu Win32 (Electron) oldugu icin o listede CIKAMAZ - Microsoft kisitlamasi.

  Bu script alternatif yol:
  - Yerel kullanici olusturur (varsayilan: GaziKiosk)
  - Oturum acilinca Explorer yerine GaziMenu.exe acilir (ozel shell)
  - Otomatik giris KAPALI (diger oturumda acmak icin). -AutoLogon ile acilir.

  Yonetici olarak calistirin.
#>
param(
  [string]$InstallDir = "",
  [string]$UserName = "GaziKiosk",
  [string]$Password = "GaziKiosk!2026",
  [switch]$AutoLogon,
  [switch]$NoAutoLogon
)

$ErrorActionPreference = "Stop"

function Assert-Admin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $p = New-Object Security.Principal.WindowsPrincipal($id)
  if (-not $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw "Yonetici olarak calistirin (Sag tik > Yonetici olarak calistir)."
  }
}

function Resolve-InstallDir {
  param([string]$Hint)
  if ($Hint -and (Test-Path (Join-Path $Hint "GaziMenu.exe"))) { return (Resolve-Path $Hint).Path }
  $candidates = @(
    "${env:ProgramFiles}\GaziMenu",
    "${env:ProgramFiles(x86)}\GaziMenu",
    (Split-Path -Parent $PSScriptRoot)
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path (Join-Path $c "GaziMenu.exe"))) { return (Resolve-Path $c).Path }
  }
  throw "GaziMenu.exe bulunamadi. Setup ile kurun veya -InstallDir verin."
}

Assert-Admin
$InstallDir = Resolve-InstallDir -Hint $InstallDir
$exe = Join-Path $InstallDir "GaziMenu.exe"
Write-Host "GaziMenu: $exe"

# --- Kullanici ---
$existing = Get-LocalUser -Name $UserName -ErrorAction SilentlyContinue
$secure = ConvertTo-SecureString $Password -AsPlainText -Force
if (-not $existing) {
  Write-Host "Kullanici olusturuluyor: $UserName"
  New-LocalUser -Name $UserName -Password $secure -FullName "GaziMenu Kiosk" -PasswordNeverExpires -UserMayNotChangePassword | Out-Null
  Add-LocalGroupMember -Group "Users" -Member $UserName -ErrorAction SilentlyContinue
} else {
  Write-Host "Kullanici mevcut, sifre guncelleniyor: $UserName"
  Set-LocalUser -Name $UserName -Password $secure -PasswordNeverExpires $true
}

# Profil olusturmak icin bir kez yuklenmemis hive olabilir
$profilePath = "C:\Users\$UserName"
if (-not (Test-Path $profilePath)) {
  Write-Host "Profil olusturuluyor..."
  $tmp = Join-Path $env:TEMP "gm-kiosk-profile.cmd"
  "@echo off`r`nwhoami > `"%TEMP%\gm-kiosk-whoami.txt`"`r`n" | Set-Content -Path $tmp -Encoding ASCII
  try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "cmd.exe"
    $psi.Arguments = "/c `"$tmp`""
    $psi.UserName = $UserName
    $psi.Password = $secure
    $psi.UseShellExecute = $false
    $psi.LoadUserProfile = $true
    $psi.CreateNoWindow = $true
    $p = [Diagnostics.Process]::Start($psi)
    if ($p) { $p.WaitForExit(15000) | Out-Null }
  } catch {
    Write-Warning ("Profil on-olusturma atlandi: " + $_.Exception.Message)
  }
}

# --- Kullanici shell = GaziMenu.exe ---
function Set-UserShell {
  param([string]$User, [string]$ShellExe)
  $sid = (Get-LocalUser -Name $User).Sid.Value
  $hive = "HKU\GMKioskShell"
  $ntuser = "C:\Users\$User\NTUSER.DAT"
  $loaded = $false

  if (Test-Path "Registry::HKEY_USERS\$sid") {
    $base = "Registry::HKEY_USERS\$sid"
  } elseif (Test-Path $ntuser) {
    reg.exe load $hive $ntuser | Out-Null
    $loaded = $true
    $base = "Registry::$hive"
  } else {
    throw "Kullanici hive yok ($ntuser). Bir kez $User ile giris yapip cikin, scripti tekrar calistirin."
  }

  $winlogon = Join-Path $base "Software\Microsoft\Windows NT\CurrentVersion\Winlogon"
  if (-not (Test-Path $winlogon)) { New-Item -Path $winlogon -Force | Out-Null }
  New-ItemProperty -Path $winlogon -Name "Shell" -Value $ShellExe -PropertyType String -Force | Out-Null

  $explorer = Join-Path $base "Software\Microsoft\Windows\CurrentVersion\Policies\System"
  if (-not (Test-Path $explorer)) { New-Item -Path $explorer -Force | Out-Null }

  if ($loaded) {
    [gc]::Collect()
    Start-Sleep -Milliseconds 300
    reg.exe unload $hive | Out-Null
  }
  Write-Host "Shell ayarlandi: $ShellExe"
}

try {
  Set-UserShell -User $UserName -ShellExe ("`"{0}`"" -f $exe)
} catch {
  Write-Warning $_.Exception.Message
  Write-Host ""
  Write-Host "Manuel adim: $UserName hesabina bir kez giris yapin, cikin, bu scripti tekrar calistirin."
}

# --- Auto logon: varsayilan KAPALI (diger oturumda acmak icin). -AutoLogon ile acilir. ---
$doAuto = $false
if ($AutoLogon) { $doAuto = $true }
if ($NoAutoLogon) { $doAuto = $false }

if ($doAuto) {
  $wl = "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon"
  Set-ItemProperty -Path $wl -Name "AutoAdminLogon" -Value "1" -Type String
  Set-ItemProperty -Path $wl -Name "DefaultUserName" -Value $UserName -Type String
  Set-ItemProperty -Path $wl -Name "DefaultPassword" -Value $Password -Type String
  Remove-ItemProperty -Path $wl -Name "DefaultDomainName" -ErrorAction SilentlyContinue
  Write-Host "Otomatik giris acik: $UserName"
} else {
  Write-Host "Otomatik giris kapali. Kiosk icin Kullanici degistir > $UserName"
}

# Enterprise Assigned Access XML yedek (DesktopAppPath)
$xmlPath = Join-Path $InstallDir "kiosk-identity\GaziMenu-AssignedAccess.xml"
$guid = [guid]::NewGuid().ToString().ToUpper()
$xml = @"
<?xml version="1.0" encoding="utf-8"?>
<AssignedAccessConfiguration xmlns="http://schemas.microsoft.com/AssignedAccess/2017/config"
  xmlns:rs5="http://schemas.microsoft.com/AssignedAccess/201810/config">
  <Profiles>
    <Profile Id="{$guid}">
      <AllAppsList>
        <AllowedApps>
          <App DesktopAppPath="$exe" rs5:AutoLaunch="true" />
        </AllowedApps>
      </AllAppsList>
      <rs5:FileExplorerNamespaceRestrictions/>
      <Taskbar ShowTaskbar="false"/>
    </Profile>
  </Profiles>
  <Configs>
    <Config>
      <Account>$env:COMPUTERNAME\$UserName</Account>
      <DefaultProfile Id="{$guid}"/>
    </Config>
  </Configs>
</AssignedAccessConfiguration>
"@
$xmlDir = Split-Path $xmlPath -Parent
if (-not (Test-Path $xmlDir)) { New-Item -ItemType Directory -Force -Path $xmlDir | Out-Null }
Set-Content -Path $xmlPath -Value $xml -Encoding UTF8
Write-Host "Assigned Access XML (Enterprise/Education icin): $xmlPath"

Write-Host ""
Write-Host "========================================"
Write-Host " TAMAM"
Write-Host "========================================"
Write-Host "1) Ctrl+Alt+Del > Kullanici degistir"
Write-Host "2) Hesap: $UserName"
Write-Host "3) Sifre: $Password"
Write-Host "4) Bu oturumda GaziMenu shell olarak acilir."
Write-Host "5) Ayarlar > Kiosk listesinde GaziMenu CIKMAZ - bu normal."
Write-Host "Cikis: Ctrl+Alt+Del > oturumu kapat / kullanici degistir"
Write-Host ""

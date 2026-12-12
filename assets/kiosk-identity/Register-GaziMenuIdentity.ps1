# GaziMenu sparse identity — Setup sonrasi Windows paket kimligi
# Kiosk listesinde GaziMenu gorunmesi icin ExternalLocation = kurulum klasoru

param(
  [Parameter(Mandatory = $true)][string]$InstallDir,
  [Parameter(Mandatory = $true)][string]$MsixPath,
  [string]$CerPath = ""
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $InstallDir)) {
  throw "InstallDir yok: $InstallDir"
}
if (-not (Test-Path -LiteralPath $MsixPath)) {
  throw "MSIX yok: $MsixPath"
}

# Imza guveni (self-signed)
if ($CerPath -and (Test-Path -LiteralPath $CerPath)) {
  try {
    certutil -addstore -f TrustedPeople "$CerPath" | Out-Null
  } catch {}
  try {
    certutil -addstore -f Root "$CerPath" | Out-Null
  } catch {}
}

# Eski surumu kaldir
Get-AppxPackage -Name "GaziMenu.Desktop*" -AllUsers -ErrorAction SilentlyContinue | ForEach-Object {
  try { Remove-AppxPackage -Package $_.PackageFullName -AllUsers -ErrorAction SilentlyContinue } catch {}
}
Get-AppxPackage -Name "GaziMenu.Desktop*" -ErrorAction SilentlyContinue | ForEach-Object {
  try { Remove-AppxPackage -Package $_.PackageFullName -ErrorAction SilentlyContinue } catch {}
}

# Kaydet (Win10 2004+ ExternalLocation)
$addParams = @{
  Path             = $MsixPath
  ExternalLocation = $InstallDir
  ErrorAction      = "Stop"
}
try {
  Add-AppxPackage @addParams -ForceApplicationShutdown
} catch {
  # Bazi surumlerde -AllUsers ayrica denensin
  try {
    Add-AppxPackage @addParams -AllUsers -ForceApplicationShutdown
  } catch {
    throw
  }
}

# Dogrula
$pkg = Get-AppxPackage -Name "GaziMenu.Desktop*" | Select-Object -First 1
if (-not $pkg) {
  Write-Warning "GaziMenu.Desktop paketi bulunamadi (kayit basarisiz olabilir)."
} else {
  Write-Host "GaziMenu identity kayit OK:" $pkg.PackageFullName
  Write-Host "AUMID ornegi: $($pkg.PackageFamilyName)!App"
}

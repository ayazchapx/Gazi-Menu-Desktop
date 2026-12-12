# Pack gm-beko-wire-hub + vendor IntegrationHub/native DLLs into dist/beko-wire-hub
$ErrorActionPreference = "Stop"
$hubDir = $PSScriptRoot
$root = Resolve-Path (Join-Path $hubDir "..\..")
$vendor = Join-Path $hubDir "vendor"
$msbuild = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\MSBuild.exe"
if (-not (Test-Path $msbuild)) { throw "MSBuild not found: $msbuild" }

& $msbuild (Join-Path $hubDir "GmBekoWireHub.csproj") /p:Configuration=Release /p:Platform=x86 /v:m
if ($LASTEXITCODE -ne 0) { throw "MSBuild failed" }

$outDir = Join-Path $root "dist\beko-wire-hub"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
Copy-Item -Force (Join-Path $hubDir "bin\Release\gm-beko-wire-hub.exe") $outDir

foreach ($n in @(
  "IntegrationHub.dll",
  "IntegrationHubCpp.dll",
  "libcrypto-3.dll",
  "libusb-1.0.dll",
  "zlib1.dll",
  "TokenX-Connect-Wired-Driver-Setup-v2.9.3.exe"
)) {
  $src = Join-Path $vendor $n
  if (-not (Test-Path $src)) { throw "MISSING vendor\$n" }
  Copy-Item -Force $src (Join-Path $outDir $n)
}

Write-Host "Packed -> $outDir"
Get-ChildItem $outDir | Format-Table Name, Length

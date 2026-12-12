# GaziMenu sparse identity kaldir

$ErrorActionPreference = "SilentlyContinue"

Get-AppxPackage -Name "GaziMenu.Desktop*" -AllUsers | ForEach-Object {
  Remove-AppxPackage -Package $_.PackageFullName -AllUsers -ErrorAction SilentlyContinue
}
Get-AppxPackage -Name "GaziMenu.Desktop*" | ForEach-Object {
  Remove-AppxPackage -Package $_.PackageFullName -ErrorAction SilentlyContinue
}

Write-Host "GaziMenu identity kaldirildi (varsa)."

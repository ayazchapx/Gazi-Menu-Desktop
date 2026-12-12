@echo off
:: GaziMenu Kiosk — yonetici PowerShell
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Setup-GaziMenu-Kiosk.ps1" -InstallDir "%~dp0.."
pause

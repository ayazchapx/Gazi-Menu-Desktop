!macro customInstall
  WriteRegStr HKCU "Software\GaziMenu" "InstallPath" "$INSTDIR"
  ; Veri AppData'da; kurulum kokunde yalniz legacy data + chrome-profiles yazilabilir
  CreateDirectory "$INSTDIR\data"
  CreateDirectory "$INSTDIR\data\offline"
  CreateDirectory "$INSTDIR\data\lan"
  CreateDirectory "$INSTDIR\data\okc-agent"
  CreateDirectory "$INSTDIR\data\session"
  CreateDirectory "$INSTDIR\chrome-profiles"

  ; H3: eski kurulum Users-Modify /T kokten kaldir. Exe/asar Users yazamasin.
  nsExec::ExecToLog 'icacls "$INSTDIR" /remove:g *S-1-5-32-545 /T'
  nsExec::ExecToLog 'icacls "$INSTDIR" /grant *S-1-5-32-545:(OI)(CI)RX'
  nsExec::ExecToLog 'icacls "$INSTDIR\GaziMenu.exe" /grant:r *S-1-5-32-545:RX'
  IfFileExists "$INSTDIR\resources\app.asar" 0 gm_skip_asar_acl
    nsExec::ExecToLog 'icacls "$INSTDIR\resources\app.asar" /grant:r *S-1-5-32-545:R'
  gm_skip_asar_acl:
  nsExec::ExecToLog 'icacls "$INSTDIR\data" /grant:r *S-1-5-32-545:(OI)(CI)M /T'
  nsExec::ExecToLog 'icacls "$INSTDIR\chrome-profiles" /grant:r *S-1-5-32-545:(OI)(CI)M /T'

  ; Windows paket kimligi (Start menusu / bazi listeler) — Ayarlar>Kiosk UWP listesine Win32 eklenemez
  IfFileExists "$INSTDIR\kiosk-identity\GaziMenu.Identity.msix" 0 gm_skip_kiosk_id
    IfFileExists "$INSTDIR\kiosk-identity\Register-GaziMenuIdentity.ps1" 0 gm_skip_kiosk_id
      DetailPrint "GaziMenu Windows uygulama kimligi kaydediliyor..."
      nsExec::ExecToLog 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\kiosk-identity\Register-GaziMenuIdentity.ps1" -InstallDir "$INSTDIR" -MsixPath "$INSTDIR\kiosk-identity\GaziMenu.Identity.msix" -CerPath "$INSTDIR\kiosk-identity\GaziMenu-Identity.cer"'
  gm_skip_kiosk_id:

  ; LAN hub :8787 — yalniz Ozel (Private) ag. Public/otel kapali kalsin.
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="GaziMenu LAN Hub"'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="GaziMenu LAN Hub" dir=in action=allow protocol=TCP localport=8787 profile=private enable=yes'

  ; Baslat menusune kiosk kisayolu (Ayarlar listesi yerine gercek kiosk)
  IfFileExists "$INSTDIR\kiosk-identity\GaziMenu-Kiosk-Kur.cmd" 0 gm_skip_kiosk_lnk
    CreateShortCut "$SMPROGRAMS\${PRODUCT_NAME}\GaziMenu Kiosk Kur.lnk" "$INSTDIR\kiosk-identity\GaziMenu-Kiosk-Kur.cmd" "" "$INSTDIR\GaziMenu.exe" 0
    Delete "$SMPROGRAMS\GaziMenu\GaziMenu Kiosk Kur.lnk"
  gm_skip_kiosk_lnk:
!macroend

!macro customUnInstall
  IfFileExists "$INSTDIR\kiosk-identity\Unregister-GaziMenuIdentity.ps1" 0 gm_skip_kiosk_unreg
    nsExec::ExecToLog 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\kiosk-identity\Unregister-GaziMenuIdentity.ps1"'
  gm_skip_kiosk_unreg:
  Delete "$SMPROGRAMS\${PRODUCT_NAME}\GaziMenu Kiosk Kur.lnk"
  Delete "$SMPROGRAMS\GaziMenu\GaziMenu Kiosk Kur.lnk"
  DeleteRegKey HKCU "Software\GaziMenu"
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="GaziMenu LAN Hub"'
!macroend

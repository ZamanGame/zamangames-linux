; GENERATED from build/prerequisites.json by scripts/gen-prereq-nsh.js. Do not edit by hand.
; Each item: check registry -> (if missing) use bundled file or download from the vendor URL -> verify Authenticode signer -> run silently -> re-check.
!macro zgPrereqs
  SetRegView 64
  Push $0
  Push $1
  Push $2
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Major"
  IntCmp $0 14 zgp0_done zgp0_need zgp0_done
  zgp0_need:
    DetailPrint "Microsoft Visual C++ x64 runtime not found"
    StrCpy $1 "$INSTDIR\resources\prerequisites\vc_redist.x64.exe"
    IfFileExists "$1" zgp0_verify 0
    StrCpy $1 "$TEMP\zg_vcredist_x64.exe"
    nsExec::ExecToLog `powershell -NoProfile -ExecutionPolicy Bypass -Command "try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri 'https://aka.ms/vc14/vc_redist.x64.exe' -OutFile '$1' } catch { exit 1 }"`
    Pop $2
    IntCmp $2 0 zgp0_verify zgp0_fail zgp0_fail
  zgp0_verify:
    nsExec::ExecToLog `powershell -NoProfile -ExecutionPolicy Bypass -Command "$$s = Get-AuthenticodeSignature -LiteralPath '$1'; if ($$s.Status -eq 'Valid' -and $$s.SignerCertificate.Subject -like '*O=Microsoft Corporation*') { exit 0 } else { exit 1 }"`
    Pop $2
    IntCmp $2 0 zgp0_run zgp0_fail zgp0_fail
  zgp0_run:
    ExecShellWait "runas" "$1" "/install /quiet /norestart" SW_HIDE
    ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Major"
    IntCmp $0 14 zgp0_clean zgp0_fail zgp0_clean
  zgp0_fail:
    DetailPrint "Microsoft Visual C++ x64 runtime was not installed"
    MessageBox MB_OK|MB_ICONINFORMATION "البرنامج اتثبّت تمام، بس لازم تنزّل برنامج مايكروسوفت المساعد (Visual C++) عشان بعض المشغّلات تشتغل.$\r$\nهنفتحلك صفحة التحميل الرسمية. ثبّته وبعدين افتح ألعاب زمان." /SD IDOK
    IfSilent zgp0_clean 0
    ExecShell "open" "https://aka.ms/vc14/vc_redist.x64.exe"
  zgp0_clean:
    IfFileExists "$TEMP\zg_vcredist_x64.exe" 0 zgp0_done
    Delete "$TEMP\zg_vcredist_x64.exe"
  zgp0_done:
  Pop $2
  Pop $1
  Pop $0
!macroend

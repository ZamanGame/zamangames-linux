; Zaman Games installer hooks. Prerequisites come from build/prerequisites.json (see scripts/gen-prereq-nsh.js).
!include "${BUILD_RESOURCES_DIR}\prereqs.generated.nsh"

; Update-wipe fix: electron-builder's stock uninstaller deletes the ENTIRE install folder
; (RMDir /r $INSTDIR) and every update runs the old uninstaller first. In portable mode the
; install folder holds the user's whole library: Data\ (settings, library, covers, backups,
; profile) and Emulators\ (every one-click-installed emulator). Move both to $TEMP staging
; before the old uninstaller can run (customInit fires in .onInit, after $INSTDIR is read
; from the registry, before any section), and put them back after the new files land
; (customInstall fires at the end of the install section). Never deletes user data: a failed
; rename falls back to a copy, and staging is only removed after a successful restore.
!macro zgPreserveDir NAME
  ${If} ${FileExists} "$INSTDIR\${NAME}\*.*"
    ClearErrors
    Rename "$INSTDIR\${NAME}" "$TEMP\ZamanGamesUpdatePreserve\${NAME}"
    ${If} ${Errors}
      CreateDirectory "$TEMP\ZamanGamesUpdatePreserve\${NAME}"
      CopyFiles /SILENT "$INSTDIR\${NAME}\*.*" "$TEMP\ZamanGamesUpdatePreserve\${NAME}"
      RMDir /r "$INSTDIR\${NAME}"
    ${EndIf}
  ${EndIf}
!macroend

!macro zgRestoreDir NAME
  ${If} ${FileExists} "$TEMP\ZamanGamesUpdatePreserve\${NAME}\*.*"
    ClearErrors
    Rename "$TEMP\ZamanGamesUpdatePreserve\${NAME}" "$INSTDIR\${NAME}"
    ${If} ${Errors}
      CreateDirectory "$INSTDIR\${NAME}"
      CopyFiles /SILENT "$TEMP\ZamanGamesUpdatePreserve\${NAME}\*.*" "$INSTDIR\${NAME}"
      RMDir /r "$TEMP\ZamanGamesUpdatePreserve\${NAME}"
    ${EndIf}
  ${EndIf}
!macroend

!macro customInit
  !insertmacro zgPreserveDir "Data"
  !insertmacro zgPreserveDir "Emulators"
  ; The drop-in BIOS inbox (main/lib/bios-dropin.js) also lives next to the exe in
  ; portable mode and holds the user's OWN dumps, possibly his only copies.
  !insertmacro zgPreserveDir "BIOS"
!macroend

!macro customInstall
  !insertmacro zgRestoreDir "Data"
  !insertmacro zgRestoreDir "Emulators"
  !insertmacro zgRestoreDir "BIOS"
  RMDir "$TEMP\ZamanGamesUpdatePreserve" ; non-recursive: removes the staging shell only when already empty
  !insertmacro zgPrereqs
!macroend

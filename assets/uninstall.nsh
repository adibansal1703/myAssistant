# Extra steps for when someone uninstalls Teddy. electron-builder puts them in the installer (see package.json).
# They are skipped when a newer version replaces him: then his settings and his place in the startup list stay.

!macro customUnInstall
  ${ifNot} ${isUpdated}

    # Take him off the list of apps that start with Windows, unless the entry there is for another copy of him.
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Teddy"
    StrCpy $1 $0 1
    ${if} $1 == '"'
      StrCpy $0 $0 "" 1
    ${endIf}
    StrLen $1 "$INSTDIR\"
    StrCpy $1 $0 $1
    ${if} $1 == "$INSTDIR\"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Teddy"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Teddy"
    ${endIf}

    # His memory and settings are yours, so ask. A silent uninstall (/S) can't ask, and keeps them.
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} $0 "/S" $1
    ${if} ${Errors}
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete what Teddy remembers about you, your changes to his lines, and his settings?" IDNO keepThem
      RMDir /r "$APPDATA\Teddy"
      keepThem:
    ${endIf}

  ${endIf}
!macroend

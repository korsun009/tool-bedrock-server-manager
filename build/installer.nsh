!include "WordFunc.nsh"
!insertmacro VersionCompare

!macro customInit
  ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}" "DisplayVersion"
  ${If} $R0 != ""
    ${VersionCompare} "$R0" "${VERSION}" $R1
    ${If} $R1 == 1
      SetErrorLevel 2
      IfSilent +2 0
      MessageBox MB_ICONSTOP|MB_OK "Уже установлена более новая версия ($R0)."
      Quit
    ${EndIf}
  ${EndIf}
!macroend

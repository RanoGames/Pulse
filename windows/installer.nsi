Unicode true
ManifestSupportedOS all
RequestExecutionLevel user
Name "Пульс"
OutFile "${OUTDIR}\Pulse-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Pulse"
SetCompressor /SOLID lzma
VIProductVersion "0.1.0.0"
VIAddVersionKey "ProductName" "Пульс"
VIAddVersionKey "CompanyName" "Pulse Track"
VIAddVersionKey "FileDescription" "Установка Пульса для Windows"
VIAddVersionKey "FileVersion" "0.1.0"
VIAddVersionKey "LegalCopyright" "Pulse Track"

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "WinVer.nsh"

!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\PulseTrack"
!define MUI_ICON "${PAYLOAD}\Pulse.ico"
!define MUI_UNICON "${PAYLOAD}\Pulse.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${PAYLOAD}\wizard.bmp"
!define MUI_WELCOMEPAGE_TITLE "Пульс для Windows"
!define MUI_WELCOMEPAGE_TEXT "Твои направления, ИИ-наставник и игра в отдельном окне.$\r$\n$\r$\nВыбери папку для установки. В конце можно добавить ярлык на рабочий стол.$\r$\n$\r$\nДля работы нужны интернет и Microsoft Edge WebView2. Войди с тем же логином, что и на сайте."
!define MUI_DIRECTORYPAGE_TEXT_TOP "Выбери пустую папку для Пульса. Здесь же будет храниться локальный профиль WebView2. Для обновления оставь прежний путь."
!define MUI_FINISHPAGE_TITLE "Пульс установлен"
!define MUI_FINISHPAGE_TEXT "Готово! Приложение доступно в меню «Пуск»."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Pulse.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Открыть Пульс"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Создать ярлык на рабочем столе"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION MakeDesktopLink
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

Var ExtractOnly
Var Existing

Function .onInit
  StrCpy $ExtractOnly 0
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "Нужна Windows 10 или 11." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" "Release"
  ${If} $0 < 528040
    MessageBox MB_OK|MB_ICONSTOP "Установи Microsoft .NET Framework 4.8 с сайта Microsoft и повтори установку." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}

  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/EXTRACTONLY" $1
  ${IfNot} ${Errors}
    ${IfNot} ${Silent}
    ${OrIf} $INSTDIR == "$LOCALAPPDATA\Programs\Pulse"
      SetErrorLevel 2
      Abort
    ${EndIf}
    StrCpy $ExtractOnly 1
    Return
  ${EndIf}

  ReadRegStr $Existing HKCU "${UNINSTALL}" "InstallLocation"
  ${If} $Existing != ""
    StrCpy $INSTDIR $Existing
  ${ElseIf} $INSTDIR == "$LOCALAPPDATA\Programs\Pulse"
    System::Call 'kernel32::GetDriveTypeW(w "D:\")i.r0'
    ${If} $0 == 3
      StrCpy $INSTDIR "D:\Programs\Pulse"
    ${EndIf}
  ${EndIf}
FunctionEnd

; Also check immediately before extraction so silent runs cannot replace unrelated files.
Function CheckDirectory
  StrCpy $2 0
  ${If} $Existing != ""
    ${If} $Existing == $INSTDIR
      StrCpy $2 1
    ${EndIf}
    Return
  ${EndIf}
  StrCpy $2 1
  ClearErrors
  FindFirst $0 $1 "$INSTDIR\*"
  IfErrors finish
  loop:
    StrCmp $1 "" done
    StrCmp $1 "." next
    StrCmp $1 ".." next
    ${If} $ExtractOnly != 1
    ${AndIf} $1 == "UserData"
      IfFileExists "$INSTDIR\UserData\*.*" next
    ${EndIf}
    StrCpy $2 0
    Goto done
  next:
    FindNext $0 $1
    Goto loop
  done:
    FindClose $0
  finish:
    ClearErrors
FunctionEnd

Function .onVerifyInstDir
  Call CheckDirectory
  StrCmp $2 1 +2
  Abort
FunctionEnd

Function MakeDesktopLink
  IfFileExists "$DESKTOP\Пульс.lnk" done
  ClearErrors
  CreateShortcut "$DESKTOP\Пульс.lnk" "$INSTDIR\Pulse.exe"
  IfErrors done
  WriteRegDWORD HKCU "${UNINSTALL}" "DesktopLink" 1
  done:
FunctionEnd

Section "Пульс"
  SetShellVarContext current
  Call CheckDirectory
  ${If} $2 != 1
    SetErrorLevel 3
    Abort
  ${EndIf}
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File "${PAYLOAD}\Pulse.exe"
  File "${PAYLOAD}\Pulse.exe.config"
  File "${PAYLOAD}\Microsoft.Web.WebView2.Core.dll"
  File "${PAYLOAD}\Microsoft.Web.WebView2.WinForms.dll"
  File "${PAYLOAD}\WebView2-LICENSE.txt"
  File "${PAYLOAD}\WebView2-NOTICE.txt"
  ${If} ${IsNativeARM64}
    File "${PAYLOAD}\arm64\WebView2Loader.dll"
  ${ElseIf} ${RunningX64}
    File "${PAYLOAD}\x64\WebView2Loader.dll"
  ${Else}
    File "${PAYLOAD}\x86\WebView2Loader.dll"
  ${EndIf}

  ${If} $ExtractOnly == 1
    Return
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "Пульс"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "0.1.0"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\Pulse.exe"
  WriteRegStr HKCU "${UNINSTALL}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "Pulse Track"
  WriteRegStr HKCU "${UNINSTALL}" "URLInfoAbout" "https://pulse-track.ru/windows/"
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
  IfFileExists "$SMPROGRAMS\Пульс.lnk" done
  ClearErrors
  CreateShortcut "$SMPROGRAMS\Пульс.lnk" "$INSTDIR\Pulse.exe"
  IfErrors done
  WriteRegDWORD HKCU "${UNINSTALL}" "StartLink" 1
  done:
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ReadRegStr $0 HKCU "${UNINSTALL}" "InstallLocation"
  ${If} $0 != $INSTDIR
    Abort
  ${EndIf}
  ReadRegDWORD $1 HKCU "${UNINSTALL}" "DesktopLink"
  ${If} $1 == 1
    Delete "$DESKTOP\Пульс.lnk"
  ${EndIf}
  ReadRegDWORD $1 HKCU "${UNINSTALL}" "StartLink"
  ${If} $1 == 1
    Delete "$SMPROGRAMS\Пульс.lnk"
  ${EndIf}
  Delete "$INSTDIR\Pulse.exe"
  Delete "$INSTDIR\Pulse.exe.config"
  Delete "$INSTDIR\Microsoft.Web.WebView2.Core.dll"
  Delete "$INSTDIR\Microsoft.Web.WebView2.WinForms.dll"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\WebView2-LICENSE.txt"
  Delete "$INSTDIR\WebView2-NOTICE.txt"
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "${UNINSTALL}"
  ; Never recurse through the user's folder or the WebView2 profile.
  RMDir "$INSTDIR"
SectionEnd

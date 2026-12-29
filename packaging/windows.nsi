Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "LogicLib.nsh"
!define APP "TinyASR for Premiere"
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\TinyASR.Premiere"
!define CEP "$APPDATA\Adobe\CEP\extensions\org.tinyasr.cep"
Name "${APP}"
OutFile "..\dist\TinyASR-Windows-x64-Setup.exe"
InstallDir "$PROFILE\TinyASR\bin"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUninstDetails show
VIProductVersion "0.1.0.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "${APP} Setup"
VIAddVersionKey "FileVersion" "0.1.0"
VIAddVersionKey "LegalCopyright" "TinyASR for Premiere contributors"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "Close Premiere Pro before installing this preview build.$\r$\n$\r$\nSetup installs the local speech engine, FFmpeg, and the panel for Premiere 25.0 to 25.5 for your account.$\r$\n$\r$\nFor Premiere 25.6 and later, complete the Creative Cloud installation on the last page."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TEXT "Premiere 25.0 to 25.5 users can uncheck the option below and open TinyASR under Window > Extensions.$\r$\n$\r$\nFor Premiere 25.6 or newer, approve installation in Creative Cloud. You can reopen the CCX from the Start menu at any time."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Open TinyASR.ccx for Premiere 25.6 and later"
!define MUI_FINISHPAGE_RUN_FUNCTION InstallPanel
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "This build requires 64-bit Windows."
    Abort
  ${EndIf}
FunctionEnd
Function InstallPanel
  ExecShell "open" "$INSTDIR\TinyASR.ccx"
  IfErrors 0 +2
  MessageBox MB_ICONEXCLAMATION "Install Creative Cloud Desktop, then open TinyASR.ccx from the Start menu."
FunctionEnd
Section "Install"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File "..\target\x86_64-pc-windows-gnu\release\tinyasr-premiere.exe"
  File "..\.local\build\ff-win\ffmpeg.exe"
  File "..\dist\TinyASR.ccx"
  File "Install.txt"
  SetOutPath "$INSTDIR\Notices"
  File /r "..\.local\build\notices\*"
  SetOutPath "${CEP}"
  File /r "${CEP_SOURCE}/*"
  SetOutPath "$INSTDIR"
  CreateDirectory "$SMPROGRAMS\TinyASR"
  CreateShortCut "$SMPROGRAMS\TinyASR\Install Premiere 25.6+ panel.lnk" "$INSTDIR\TinyASR.ccx"
  CreateShortCut "$SMPROGRAMS\TinyASR\Installation guide.lnk" "$INSTDIR\Install.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${REG}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${REG}" "DisplayVersion" "0.1.0"
  WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${REG}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${REG}" "NoModify" 1
  WriteRegDWORD HKCU "${REG}" "NoRepair" 1
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\TinyASR\Install Premiere 25.6+ panel.lnk"
  Delete "$SMPROGRAMS\TinyASR\Installation guide.lnk"
  RMDir "$SMPROGRAMS\TinyASR"
  Delete "${CEP}\CSXS\manifest.xml"
  Delete "${CEP}\META-INF\signatures.xml"
  Delete "${CEP}\mimetype"
  Delete "${CEP}\JSON3-LICENSE.txt"
  Delete "${CEP}\bridge.jsx"
  Delete "${CEP}\editor.html"
  Delete "${CEP}\editor.js"
  Delete "${CEP}\host.js"
  Delete "${CEP}\style.css"
  Delete "${CEP}\Vazirmatn-Bold.ttf"
  Delete "${CEP}\Vazirmatn-Regular.ttf"
  Delete "${CEP}\OFL.txt"
  RMDir "${CEP}\CSXS"
  RMDir "${CEP}\META-INF"
  RMDir "${CEP}"
  Delete "$INSTDIR\ffmpeg.exe"
  Delete "$INSTDIR\tinyasr-premiere.exe"
  Delete "$INSTDIR\TinyASR.ccx"
  Delete "$INSTDIR\Install.txt"
  Delete "$INSTDIR\Notices\*"
  RMDir "$INSTDIR\Notices"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REG}"
  IfSilent +2
  MessageBox MB_OK "Use Creative Cloud to remove the UXP panel. Projects, exports and language packs have been kept."
SectionEnd

; Run ISCC from the repository after staging a reviewed static FFmpeg.
[Setup]
AppId=org.tinyasr.premiere.helper
AppName=TinyASR for Premiere
AppVersion=0.1.0
DefaultDirName={userprofile}\TinyASR\bin
DisableDirPage=yes
UsePreviousAppDir=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=TinyASR-Windows-x64
Compression=lzma2
SolidCompression=yes
UninstallDisplayName=TinyASR helper and panel files
#ifdef SignRelease
SignTool=tinyasr
SignedUninstaller=yes
#endif
[Files]
Source: "..\target\release\tinyasr-premiere.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\encoder\ffmpeg.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\encoder\NOTICE*"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\cep\*"; DestDir: "{userappdata}\Adobe\CEP\extensions\org.tinyasr.cep"; Flags: recursesubdirs ignoreversion
Source: "..\dist\uxp\*"; DestDir: "{app}\uxp"; Flags: recursesubdirs ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"
Source: "..\vendor\tinyasr\LICENSE"; DestDir: "{app}"; DestName: "TinyASR-LICENSE.txt"
Source: "..\README.md"; DestDir: "{app}"
#if FileExists("..\dist\TinyASR.ccx")
Source: "..\dist\TinyASR.ccx"; DestDir: "{app}"
[Run]
Filename: "{app}\TinyASR.ccx"; Description: "Install the UXP panel via Creative Cloud"; Flags: postinstall shellexec skipifsilent
#endif

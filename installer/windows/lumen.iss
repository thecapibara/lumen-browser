#ifndef AppVersion
  #define AppVersion "0.3.0-alpha"
#endif
#ifndef SourceDir
  #define SourceDir "..\..\dist\lumen-browser-win"
#endif

[Setup]
AppId={{8F6C4B2A-9D4E-4B1F-8E21-7C3B9D1E4A10}
AppName=Lumen
AppVersion={#AppVersion}
AppVerName=Lumen {#AppVersion}
AppPublisher=Lumen Browser
AppPublisherURL=https://github.com/thecapibara/lumen-browser
AppSupportURL=https://github.com/thecapibara/lumen-browser/issues
AppUpdatesURL=https://github.com/thecapibara/lumen-browser/releases
DefaultDirName={autopf}\Lumen
DisableProgramGroupPage=yes
DisableWelcomePage=no
WizardStyle=modern
WizardResizable=no
SetupIconFile=..\..\browser\branding\lumen\lumen.ico
UninstallDisplayIcon={app}\firefox.exe
UninstallDisplayName=Lumen Browser
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
Compression=lzma2/max
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..\dist
OutputBaseFilename=Lumen-Setup-{#AppVersion}-x86_64

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Lumen"; Filename: "{app}\firefox.exe"
Name: "{autodesktop}\Lumen"; Filename: "{app}\firefox.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\firefox.exe"; Description: "{cm:LaunchProgram,Lumen}"; Flags: nowait postinstall skipifsilent

; NStudio-Setup.exe - installs NStudio for the current Windows user (no admin needed).
; Built by build-installer.ps1 with Inno Setup 6.7 (https://jrsoftware.org).
;   /TESTCOPY=1  installs a test copy: no shortcuts and no entry in Installed apps, so the real install is untouched.
[Setup]
AppId=NStudio
AppName=NStudio
AppVersion=1.0
AppVerName=NStudio v1.0
AppPublisher=n1r0ntv
AppPublisherURL=https://github.com/n1r0ntv/nstudio
AppCopyright=Copyright (c) 2026 n1r0ntv
VersionInfoVersion=1.0.0.0
VersionInfoDescription=NStudio Setup
VersionInfoOriginalFileName=NStudio-Setup.exe
DefaultDirName={localappdata}\Programs\NStudio
AppendDefaultDirName=yes
UsePreviousAppDir=no
DisableProgramGroupPage=yes
DisableDirPage=no
DisableWelcomePage=no
DisableReadyPage=yes
PrivilegesRequired=lowest
MinVersion=10.0
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; NStudio has its own uninstaller (NStudio.exe --uninstall), so Inno's is not used.
Uninstallable=no
CloseApplications=no
RestartIfNeededByRun=no
OutputDir={#Out}
OutputBaseFilename={#Name}
SetupIconFile={#Work}\nstudio.ico
LicenseFile={#Work}\terms.txt
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes
; ffmpeg.exe and ffprobe.exe are 100 MB each and almost the same: a 256 MB window packs the second one to nearly nothing.
LZMADictionarySize=262144
WizardStyle=modern dark hidebevels
WizardSizePercent=120,115
WizardBackColor=#0f1115
WizardImageFile={#Work}\side.png
WizardSmallImageFile={#Work}\small.png
WizardImageBackColor=#0f1115

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"

[Messages]
SetupAppTitle=NStudio Setup
SetupWindowTitle=NStudio Setup
WelcomeLabel1=Welcome to NStudio Setup
WelcomeLabel2=This will install NStudio v1.0 on your computer.%n%n•  Cut clips, gameplay and streams into shorts%n•  AI captions that run on your PC, offline%n•  Python, FFmpeg and a fast caption model included%n•  Free, with free updates%n%nClose other programs before you continue.
WizardLicense=Terms of use
LicenseLabel=Please read them before installing NStudio.
LicenseLabel3=Scroll down to read everything, then choose "I accept the terms".
LicenseAccepted=I &accept the terms
LicenseNotAccepted=I &do not accept the terms
WizardSelectDir=Choose where to install
SelectDirDesc=Where should NStudio be installed?
SelectDirLabel3=NStudio will be installed in this folder.
SelectDirBrowseLabel=To use a different folder, press Browse.
WizardSelectTasks=Shortcuts
SelectTasksDesc=Which shortcuts would you like?
SelectTasksLabel2=Choose the shortcuts you want, then press Install.
WizardInstalling=Installing NStudio
InstallingLabel=Please wait while NStudio is installed on your computer.
FinishedHeadingLabel=NStudio is ready
FinishedLabel=NStudio has been installed on your computer.
FinishedLabelNoIcons=NStudio has been installed on your computer.
ClickFinish=Uninstall any time from Settings > Apps > Installed apps.
ExitSetupTitle=NStudio Setup
ExitSetupMessage=Are you sure you want to cancel NStudio Setup?

[Tasks]
Name: "desktop"; Description: "Create a desktop shortcut"; Check: RealInstall
Name: "startmenu"; Description: "Add to the Start menu"; Check: RealInstall

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\NStudio"; Filename: "{app}\NStudio.exe"; WorkingDir: "{app}"; Comment: "NStudio v1.0 - Made by a Clipper for a Clipper"; Tasks: startmenu
Name: "{userdesktop}\NStudio"; Filename: "{app}\NStudio.exe"; WorkingDir: "{app}"; Comment: "NStudio v1.0 - Made by a Clipper for a Clipper"; Tasks: desktop

[Registry]
#define Un "Software\Microsoft\Windows\CurrentVersion\Uninstall\NStudio"
Root: HKCU; Subkey: "{#Un}"; ValueType: string; ValueName: "DisplayName"; ValueData: "NStudio"; Check: RealInstall
Root: HKCU; Subkey: "{#Un}"; ValueType: string; ValueName: "DisplayVersion"; ValueData: "1.0"; Check: RealInstall
Root: HKCU; Subkey: "{#Un}"; ValueType: string; ValueName: "Publisher"; ValueData: "n1r0ntv"; Check: RealInstall
Root: HKCU; Subkey: "{#Un}"; ValueType: string; ValueName: "DisplayIcon"; ValueData: "{app}\NStudio.exe"; Check: RealInstall
Root: HKCU; Subkey: "{#Un}"; ValueType: string; ValueName: "InstallLocation"; ValueData: "{app}"; Check: RealInstall
Root: HKCU; Subkey: "{#Un}"; ValueType: string; ValueName: "UninstallString"; ValueData: """{app}\NStudio.exe"" --uninstall"; Check: RealInstall
Root: HKCU; Subkey: "{#Un}"; ValueType: dword; ValueName: "NoModify"; ValueData: "1"; Check: RealInstall
Root: HKCU; Subkey: "{#Un}"; ValueType: dword; ValueName: "NoRepair"; ValueData: "1"; Check: RealInstall
Root: HKCU; Subkey: "{#Un}"; ValueType: dword; ValueName: "EstimatedSize"; ValueData: "{#SizeKb}"; Check: RealInstall

[Run]
Filename: "{app}\NStudio.exe"; WorkingDir: "{app}"; Description: "Launch NStudio now"; Flags: postinstall nowait skipifsilent

[Code]
function RealInstall: Boolean;
begin
  Result := ExpandConstant('{param:TESTCOPY|0}') <> '1';
end;

{ NStudio keeps this mutex while it is open; its files cannot be replaced until it is closed. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if RealInstall and CheckForMutexes('NStudio-launcher-1') then
    Result := 'NStudio is open. Quit it from the tray icon, then press Install again.';
end;

{ Shortcuts is the last page before installing, so its button says Install. }
procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpSelectTasks then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall);
end;
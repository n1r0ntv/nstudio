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
SelectTasksDesc=How would you like to open NStudio?
SelectTasksLabel2=NStudio is always added to the Start menu, so you can find it by searching for NStudio.%n%nChoose if you also want it on your desktop, then press Install.
WizardInstalling=Installing NStudio
InstallingLabel=Please wait while NStudio is installed on your computer.
FinishedHeadingLabel=NStudio is ready
FinishedLabel=NStudio has been installed on your computer.%n%nTo open it, press the Windows key and type NStudio.%n%nTo keep it at the top of the Start menu, right-click it there and choose Pin to Start.
FinishedLabelNoIcons=NStudio has been installed on your computer.%n%nTo open it, press the Windows key and type NStudio.%n%nTo keep it at the top of the Start menu, right-click it there and choose Pin to Start.
ClickFinish=Uninstall any time from Settings > Apps > Installed apps.
ExitSetupTitle=NStudio Setup
ExitSetupMessage=Are you sure you want to cancel NStudio Setup?

[Tasks]
Name: "desktop"; Description: "Create a desktop shortcut"; Check: RealInstall

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
; Always in the Start menu, so Windows search finds NStudio whatever is ticked. Windows only lets the user pin apps to the main Start page.
Name: "{userprograms}\NStudio"; Filename: "{app}\NStudio.exe"; WorkingDir: "{app}"; Comment: "NStudio v1.0 - Made by a Clipper for a Clipper"; Check: RealInstall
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
{ Browse opens the normal Windows folder window instead of Inno's old folder list. }
type
  IShellItem = interface(IUnknown)
    '{43826D1E-E718-42EE-BC55-A1E261C37BFE}'
    procedure BindToHandler;
  end;
  IFileOpenDialog = interface(IUnknown)
    '{D57C7288-D4AD-4768-BE02-9D969532D960}'
    function Show(Owner: HWND): HRESULT;
    procedure SetFileTypes;
    procedure SetFileTypeIndex;
    procedure GetFileTypeIndex;
    procedure Advise;
    procedure Unadvise;
    function SetOptions(Options: DWORD): HRESULT;
    function GetOptions(out Options: DWORD): HRESULT;
    procedure SetDefaultFolder;
    function SetFolder(Item: IShellItem): HRESULT;
    procedure GetFolder;
    procedure GetCurrentSelection;
    procedure SetFileName;
    procedure GetFileName;
    function SetTitle(Title: String): HRESULT;
    function SetOkButtonLabel(Text: String): HRESULT;
    procedure SetFileNameLabel;
    function GetResult(out Item: IShellItem): HRESULT;
  end;

function SHCreateItemFromParsingName(Path: String; Bind: DWORD; const Id: TGUID; out Item: IShellItem): HRESULT;
  external 'SHCreateItemFromParsingName@shell32.dll stdcall';
function SHGetIDListFromObject(Item: IUnknown; out List: DWORD): HRESULT;
  external 'SHGetIDListFromObject@shell32.dll stdcall';
function SHGetPathFromIDList(List: DWORD; Path: String): BOOL;
  external 'SHGetPathFromIDListW@shell32.dll stdcall';
procedure CoTaskMemFree(P: DWORD);
  external 'CoTaskMemFree@ole32.dll stdcall';

function SetWindowsHookEx(Kind: Integer; Proc: LongWord; Module, Thread: DWORD): DWORD;
  external 'SetWindowsHookExW@user32.dll stdcall';
function UnhookWindowsHookEx(Hook: DWORD): BOOL;
  external 'UnhookWindowsHookEx@user32.dll stdcall';
function GetCurrentThreadId: DWORD;
  external 'GetCurrentThreadId@kernel32.dll stdcall';

{ Setup's dark style repaints every new window of this program and leaves white boxes in the Windows folder window.
  It is told about new windows by a hook. This newer hook answers first and does not pass the message on. }
function KeepStyleOut(Code: Integer; W, L: Longint): Longint;
begin
  Result := 0;
end;

var
  OldBrowse: TNotifyEvent;

procedure BrowseClick(Sender: TObject);
var
  Dialog: IFileOpenDialog;
  Item: IShellItem;
  Options: DWORD;
  List: DWORD;
  Path: String;
  Hook: DWORD;
  Shown: HRESULT;
begin
  try
    Dialog := IFileOpenDialog(CreateComObject(StringToGUID('{DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7}')));
    OleCheck(Dialog.GetOptions(Options));
    OleCheck(Dialog.SetOptions(Options or $20 or $40)); { pick folders, only real ones on this PC }
    Dialog.SetTitle('Choose where to install NStudio');
    Dialog.SetOkButtonLabel('Select folder');
    { Start next to the NStudio folder, or in the nearest folder that exists. }
    Path := ExtractFileDir(RemoveBackslashUnlessRoot(WizardForm.DirEdit.Text));
    while (Path <> '') and not DirExists(Path) and (ExtractFileDir(Path) <> Path) do Path := ExtractFileDir(Path);
    if DirExists(Path) and (SHCreateItemFromParsingName(Path, 0, StringToGUID('{43826D1E-E718-42EE-BC55-A1E261C37BFE}'), Item) = 0) then
      Dialog.SetFolder(Item);
    Hook := SetWindowsHookEx(5, CreateCallback(@KeepStyleOut), 0, GetCurrentThreadId); { 5 = WH_CBT }
    try
      Shown := Dialog.Show(WizardForm.Handle);
    finally
      if Hook <> 0 then UnhookWindowsHookEx(Hook);
    end;
    if Shown <> 0 then Exit; { cancelled }
    OleCheck(Dialog.GetResult(Item));
    OleCheck(SHGetIDListFromObject(Item, List));
    SetLength(Path, 1024);
    if SHGetPathFromIDList(List, Path) then begin
      Path := RemoveBackslashUnlessRoot(Copy(Path, 1, Pos(#0, Path) - 1));
      { NStudio always gets a folder of its own. }
      if CompareText(ExtractFileName(Path), 'NStudio') <> 0 then Path := AddBackslash(Path) + 'NStudio';
      WizardForm.DirEdit.Text := Path;
    end;
    CoTaskMemFree(List);
  except
    OldBrowse(Sender); { very old or broken Windows: the simple list still works }
  end;
end;

procedure InitializeWizard;
begin
  OldBrowse := WizardForm.DirBrowseButton.OnClick;
  WizardForm.DirBrowseButton.OnClick := @BrowseClick;
end;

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
; Low-privilege mirror of the real installer for wizard screenshots.
; Same languages, tasks, license, images and strings; tiny payload.

#define MyAppName "OpenStarCloud 桌面版"
#define MyAppVersion "0.1.2"
#define MyAppVerName "OpenStarCloud 桌面版 0.1.2"
#define MyAppPublisher "OpenStarCloud"
#define MyAppExeName "OpenStarCloud.exe"

[Setup]
AppId={{7E2B41C9-3A5D-4E77-9B21-5C8D0E6F1A33}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppVerName}
AppPublisher={#MyAppPublisher}
DefaultDirName=[workspace]\osc_desktop\build\wizard_install
DisableProgramGroupPage=yes
UsePreviousAppDir=no
OutputDir=..\dist
OutputBaseFilename=WizardTest
SetupIconFile=..\src\app.ico
LicenseFile=..\installer\许可协议.txt
WizardImageFile=..\installer\wizard.bmp
WizardSmallImageFile=..\installer\wizard-small.bmp
WizardStyle=modern
Compression=lzma2/fast
SolidCompression=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x86 x64
MinVersion=6.1
CloseApplications=no
AllowNoIcons=yes
ShowLanguageDialog=no
VersionInfoVersion=0.1.2.0

[Languages]
Name: "chinesesimp"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "启动与快捷方式："; Flags: checkedonce
Name: "startmenu"; Description: "添加到开始菜单"; GroupDescription: "启动与快捷方式："; Flags: unchecked
Name: "autostart"; Description: "开机自动启动（最小化到托盘）"; GroupDescription: "启动与快捷方式："; Flags: checkedonce

[Files]
Source: "..\build\OpenStarCloud.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\installer\使用说明.txt"; DestDir: "{app}"; Flags: ignoreversion

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "立即启动 OpenStarCloud"; Flags: nowait postinstall skipifsilent

[Code]
procedure LaunchAutoCapture;
var
  ResultCode: Integer;
begin
  SaveStringToFile('[workspace]\osc_desktop\build\wizard_shots\code_launch.txt', 'launch', False);
  Exec('[workspace]\osc_desktop\tools\WizardAuto.exe',
       'auto "[workspace]\osc_desktop\build\wizard_shots"',
       '', SW_HIDE, ewNoWait, ResultCode);
end;

procedure InitializeWizard();
begin
  SaveStringToFile('[workspace]\osc_desktop\build\wizard_shots\code_init.txt', 'init', False);
  LaunchAutoCapture;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  SaveStringToFile('[workspace]\osc_desktop\build\wizard_shots\code_page_' + IntToStr(CurPageID) + '.txt', 'page', False);
  if CurPageID = wpLicense then
    WizardForm.LicenseAcceptedRadio.Checked := True;
end;
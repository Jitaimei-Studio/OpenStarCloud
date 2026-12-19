; Wizard-only build: same Chinese language, tasks, license, images and pages as the
; real installer, but no payload and no uninstaller. Used only for wizard screenshots.

#define MyAppName "OpenStarCloud 桌面版"
#define MyAppVersion "0.1.2"
#define MyAppVerName "OpenStarCloud 桌面版 0.1.2"

[Setup]
AppId={{9F3C2A7E-5B1D-4C8A-9E2F-7A6B5C4D3E99}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppVerName}
DefaultDirName=[workspace]\osc_desktop\build\wizard_demo_install
DisableProgramGroupPage=yes
UsePreviousAppDir=no
OutputDir=..\dist
OutputBaseFilename=WizardDemo
SetupIconFile=..\src\app.ico
LicenseFile=..\installer\许可协议.txt
WizardImageFile=..\installer\wizard.bmp
WizardSmallImageFile=..\installer\wizard-small.bmp
WizardStyle=modern
Compression=none
SolidCompression=no
PrivilegesRequired=lowest
UseSetupLdr=no
Uninstallable=no
CreateUninstallRegKey=no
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

[Run]
Filename: "{sys}\notepad.exe"; Description: "立即启动 OpenStarCloud"; Flags: nowait postinstall skipifsilent

[Code]
procedure LaunchAutoCapture;
var
  ResultCode: Integer;
begin
  SaveStringToFile('[workspace]\osc_desktop\build\wizard_shots\demo_launch.txt', 'launch', False);
  Exec('[workspace]\osc_desktop\tools\WizardAuto.exe',
       'auto "[workspace]\osc_desktop\build\wizard_shots"',
       '', SW_HIDE, ewNoWait, ResultCode);
end;

procedure InitializeWizard();
begin
  SaveStringToFile('[workspace]\osc_desktop\build\wizard_shots\demo_init.txt', 'init', False);
  LaunchAutoCapture;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  SaveStringToFile('[workspace]\osc_desktop\build\wizard_shots\demo_page_' + IntToStr(CurPageID) + '.txt', 'page', False);
  if CurPageID = wpLicense then
    WizardForm.LicenseAcceptedRadio.Checked := True;
end;

; OpenStarCloud Desktop - Inno Setup 5.6.1 (Unicode) script
; Produces one setup exe with: WPF shell, both OpenList architectures,
; and the offline .NET Framework 4.0 installer.

#define MyAppName "OpenStarCloud 桌面版"
#define MyAppVersion "0.1.7"
#define MyAppVerName "OpenStarCloud 桌面版 0.1.6"
#define MyAppPublisher "OpenStarCloud"
#define MyAppExeName "OpenStarCloud.exe"
#define MyAppId "{{9F3C2A7E-5B1D-4C8A-9E2F-7A6B5C4D3E21}"

[Setup]
AppId={#MyAppId}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppVerName}
AppPublisher={#MyAppPublisher}
AppCopyright=OpenStarCloud
DefaultDirName={pf}\OpenStarCloud
DefaultGroupName=OpenStarCloud
DisableProgramGroupPage=yes
UsePreviousAppDir=yes
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
OutputDir=..\dist
OutputBaseFilename=OpenStarCloud-0.1.7-inner
SetupIconFile=..\src\app.ico
LicenseFile=..\installer\许可协议.txt
WizardImageFile=..\installer\wizard.bmp
WizardSmallImageFile=..\installer\wizard-small.bmp
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes
PrivilegesRequired=admin
UseSetupLdr=no
ArchitecturesAllowed=x86 x64
ArchitecturesInstallIn64BitMode=x64
MinVersion=6.1
CloseApplications=no
RestartApplications=no
AllowNoIcons=yes
ShowLanguageDialog=auto
VersionInfoVersion=0.1.6.0
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppVerName} 安装程序
VersionInfoProductName={#MyAppName}
VersionInfoProductVersion={#MyAppVersion}
VersionInfoTextVersion={#MyAppVersion}

[Languages]
Name: "chinesesimp"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "启动与快捷方式："; Flags: checkedonce
Name: "startmenu"; Description: "添加到开始菜单"; GroupDescription: "启动与快捷方式："; Flags: unchecked
Name: "autostart"; Description: "开机自动启动（最小化到托盘）"; GroupDescription: "启动与快捷方式："; Flags: checkedonce
Name: "firewall"; Description: "允许局域网访问（Windows 防火墙入站规则）"; GroupDescription: "网络访问："; Flags: checkedonce
Name: "dotnet"; Description: "缺少 .NET Framework 4.0 时自动安装（推荐）"; GroupDescription: "运行环境："; Flags: checkedonce

[Files]
Source: "..\build\OpenStarCloud.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\installer\使用说明.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\backend\amd64\openlist.exe"; DestDir: "{app}\backend"; DestName: "openlist.exe"; Flags: ignoreversion; Check: Is64BitInstallMode
Source: "..\backend\386\openlist.exe"; DestDir: "{app}\backend"; DestName: "openlist.exe"; Flags: ignoreversion; Check: not Is64BitInstallMode
Source: "..\backend\_dl\dotNetFx40_Full_x86_x64.exe"; DestDir: "{tmp}"; DestName: "ndp40.exe"; Flags: deleteafterinstall; Check: ShouldInstallDotNet

[Icons]
Name: "{group}\OpenStarCloud"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\{#MyAppExeName}"; Tasks: startmenu
Name: "{group}\使用说明"; Filename: "{app}\使用说明.txt"; IconFilename: "{app}\{#MyAppExeName}"; Tasks: startmenu
Name: "{group}\卸载 OpenStarCloud"; Filename: "{uninstallexe}"; IconFilename: "{app}\{#MyAppExeName}"; Tasks: startmenu
Name: "{commondesktop}\OpenStarCloud"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; IconFilename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\OpenStarCloud"; ValueType: string; ValueName: "DataDir"; ValueData: "{localappdata}\OpenStarCloud"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "OpenStarCloud"; ValueData: """{app}\{#MyAppExeName}"" --minimized"; Tasks: autostart; Flags: uninsdeletevalue

[Run]
Filename: "{tmp}\ndp40.exe"; Parameters: "/q /norestart"; StatusMsg: "正在安装 .NET Framework 4.0（约 2-5 分钟）…"; Flags: waituntilterminated; Check: ShouldInstallDotNet
Filename: "{app}\{#MyAppExeName}"; Description: "立即启动 OpenStarCloud"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{app}\{#MyAppExeName}"; Parameters: "--uninstall-clean"; Flags: runhidden waituntilterminated; RunOnceId: "StopOpenStarCloud"
Filename: "{sys}\taskkill.exe"; Parameters: "/IM {#MyAppExeName} /F"; Flags: runhidden waituntilterminated; RunOnceId: "KillOpenStarCloud"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""OpenStarCloud"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveFirewallRule"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\backend"
Type: filesandordirs; Name: "{app}"
Type: filesandordirs; Name: "{localappdata}\OpenStarCloud"

[Code]
var
  DotNetWasMissing: Boolean;

function IsDotNet40Installed: Boolean;
var
  InstallFlag: Cardinal;
  ReleaseValue: Cardinal;
  VersionText: String;
begin
  Result := False;
  if RegQueryDWordValue(HKLM, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Install', InstallFlag) then
    if InstallFlag = 1 then Result := True;
  if RegQueryStringValue(HKLM, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Version', VersionText) then
    Result := True;
  if RegQueryDWordValue(HKLM, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', ReleaseValue) then
    Result := True;
  if IsWin64 then
  begin
    if RegQueryDWordValue(HKLM64, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Install', InstallFlag) then
      if InstallFlag = 1 then Result := True;
    if RegQueryStringValue(HKLM64, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Version', VersionText) then
      Result := True;
    if RegQueryDWordValue(HKLM64, 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full', 'Release', ReleaseValue) then
      Result := True;
  end;
end;

function NeedsDotNetFile: Boolean;
begin
  Result := not IsDotNet40Installed;
end;

function ShouldInstallDotNet: Boolean;
begin
  if IsDotNet40Installed then
    Result := False
  else
    Result := IsTaskSelected('dotnet');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
  AppExe: String;
begin
  Result := '';

  // Close a running instance from an older install before replacing files.
  AppExe := ExpandConstant('{app}\{#MyAppExeName}');
  if FileExists(AppExe) then
  begin
    Exec(AppExe, '--uninstall-clean', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Sleep(700);
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM {#MyAppExeName} /F', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Sleep(400);
  end;

  DotNetWasMissing := not IsDotNet40Installed;
  if DotNetWasMissing and (not IsTaskSelected('dotnet')) then
  begin
    if MsgBox('未检测到 .NET Framework 4.0。' + #13#10 + #13#10 +
              'OpenStarCloud 需要 .NET Framework 4.0 或更高版本才能启动。' + #13#10 +
              '安装包已附带离线安装程序，建议勾选“缺少 .NET Framework 4.0 时自动安装”。' + #13#10 + #13#10 +
              '仍要继续安装吗？（安装后需要自行补装 .NET 4.0）',
              mbConfirmation, MB_YESNO) = IDNO then
    begin
      Result := '安装已取消：请勾选 .NET Framework 4.0 安装选项。';
    end;
  end;
end;

procedure AddFirewallRule;
var
  ResultCode: Integer;
  AppExe: String;
begin
  AppExe := ExpandConstant('{app}\backend\openlist.exe');
  // 先删同名旧规则，避免升级后重复；任务取消时也删除旧规则。
  Exec(ExpandConstant('{sys}\netsh.exe'), 'advfirewall firewall delete rule name="OpenStarCloud"',
       '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  if not IsTaskSelected('firewall') then
    Exit;
  if (not Exec(ExpandConstant('{sys}\netsh.exe'),
       'advfirewall firewall add rule name="OpenStarCloud" dir=in action=allow program="' + AppExe + '" enable=yes profile=any',
       '', SW_HIDE, ewWaitUntilTerminated, ResultCode)) or (ResultCode <> 0) then
  begin
    MsgBox('未能添加 Windows 防火墙规则。' + #13#10 + #13#10 +
           '局域网设备可能无法访问本机服务。' + #13#10 +
           '请以管理员身份手动执行：' + #13#10 +
           'netsh advfirewall firewall add rule name="OpenStarCloud" dir=in action=allow program="' + AppExe + '" enable=yes profile=any',
           mbInformation, MB_OK);
  end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  TestFile: String;
begin
  Result := True;
  if CurPageID = wpSelectDir then
  begin
    TestFile := WizardForm.DirEdit.Text + '\.osc_write_test.tmp';
    if (not ForceDirectories(WizardForm.DirEdit.Text)) or
       (not SaveStringToFile(TestFile, 'ok', False)) then
    begin
      MsgBox('无法写入安装目录：' + WizardForm.DirEdit.Text + #13#10 + #13#10 +
             '请检查安全软件（杀毒/勒索防护）、磁盘权限或换一个目录。',
             mbError, MB_OK);
      Result := False;
    end
    else
      DeleteFile(TestFile);
  end;
end;
procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    // 安装器里的“开机自动启动”选项与应用的 HKCU Run 开关是同一个值。
    if not IsTaskSelected('autostart') then
      RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'OpenStarCloud');
    AddFirewallRule;
  end;
end;
procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpFinished then
  begin
    WizardForm.FinishedLabel.Caption :=
      '安装完成。' + #13#10 + #13#10 +
      '默认账号：admin' + #13#10 +
      '默认密码：123' + #13#10 + #13#10 +
      '首次登录后请在管理后台修改密码。' + #13#10 +
      '文件浏览请使用主界面的“在浏览器打开”或“用局域网地址打开”。';
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    if RegQueryStringValue(HKCU, 'Software\OpenStarCloud', 'DataDir', DataDir) then
      DelTree(DataDir, True, True, True);
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'OpenStarCloud');
  end;
end;

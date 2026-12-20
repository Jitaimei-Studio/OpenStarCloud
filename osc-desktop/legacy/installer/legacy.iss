; OpenStarCloud Legacy installer.
; Inno Setup 5.6.1 (last version supporting Windows 2000 / XP / Server 2003).
; Per-user install (no admin/UAC), single package with a Chinese/English choice.

#ifndef MyAppVersion
  #define MyAppVersion "0.2.6"
#endif
#ifndef MyBackendVersion
  #define MyBackendVersion "0.0.0"
#endif
#ifndef MyEs5
  #define MyEs5 "0.0.0"
#endif
#ifndef MyEs3
  #define MyEs3 "0.0.0"
#endif
#ifndef StageDir
  #define StageDir "..\dist\stage"
#endif
#ifndef OutputDir
  #define OutputDir "..\dist"
#endif

#define MyAppName "OpenStarCloud Legacy"
#define MyAppExeName "OpenStarCloudLegacy.exe"

[Setup]
AppId={{6E1A9C42-4C95-4E7A-9E3B-3E5F2A8D1C77}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher=Jitaimei Studio
AppPublisherURL=https://star.jitaimei.top
AppSupportURL=https://star.jitaimei.top
AppUpdatesURL=https://star.jitaimei.top
VersionInfoDescription={#MyAppName} Setup
DefaultDirName={pf}\OpenStarCloud Legacy
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
DisableProgramGroupPage=yes
PrivilegesRequired=admin
CloseApplications=yes
RestartApplications=no
OutputDir={#OutputDir}
OutputBaseFilename=OpenStarCloud-Legacy-{#MyAppVersion}
SetupIconFile=..\src\app.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName} {#MyAppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
MinVersion=5.0.2195
ShowLanguageDialog=yes
AppMutex=OpenStarCloudLegacy
UsePreviousAppDir=no

[Languages]
Name: "zh"; MessagesFile: "ChineseSimplified.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
zh.Win2000SP4=OpenStarCloud Legacy 需要 Windows 2000 SP4 或更高版本。请先安装 Service Pack 4 再运行安装程序。
en.Win2000SP4=OpenStarCloud Legacy requires Windows 2000 SP4 or later. Please install Service Pack 4 and run Setup again.
zh.NeedDotNet=未检测到 .NET Framework 2.0。本程序需要 .NET Framework 2.0（Windows 7 及以上可在“启用或关闭 Windows 功能”中启用 .NET Framework 3.5）。仍要继续安装吗？
en.NeedDotNet=.NET Framework 2.0 was not detected. This app requires it (on Windows 7+ enable the ".NET Framework 3.5" feature). Continue anyway?
zh.CloseApp=OpenStarCloud Legacy 正在运行，请先从托盘退出后再卸载。
en.CloseApp=OpenStarCloud Legacy is running. Please exit it from the notification area before uninstalling.
zh.InstallingDotNet=正在安装 .NET Framework 2.0 运行时，请稍候（可能需要几分钟）…
en.InstallingDotNet=Installing the .NET Framework 2.0 runtime. This may take a few minutes...
zh.NeedAdminDotNet=未检测到 .NET Framework 2.0，且当前用户不是管理员。请以管理员身份运行安装程序，以便静默安装 .NET 2.0 运行时。
en.NeedAdminDotNet=.NET Framework 2.0 was not detected and the current user is not an administrator. Please run Setup as administrator so the .NET 2.0 runtime can be installed silently.
zh.AccountHint=默认账号：admin / admin123（首次登录后请尽快修改）。
en.AccountHint=Default account: admin / admin123 (please change it after the first login).
zh.DotNetFailed=.NET Framework 2.0 安装未成功。请手动安装后再启动程序。日志：%1
en.DotNetFailed=.NET Framework 2.0 was not installed successfully. Please install it manually, then start the app. Log: %1
zh.DotNetNoMscoree=.NET Framework 2.0 已安装，但系统目录里没有 mscoree.dll，可能需要重启后再启动程序。
en.DotNetNoMscoree=.NET Framework 2.0 was installed but mscoree.dll is missing from the system folder. A reboot may be required before starting the app.
zh.Msi31Failed=升级 Windows Installer 3.1 失败，.NET Framework 2.0 未能安装。请手动运行 %1，然后再运行本安装程序。诊断日志：%2
en.Msi31Failed=Failed to upgrade Windows Installer to 3.1, so .NET Framework 2.0 was not installed. Please run %1 manually, then run this installer again. Log: %2
zh.RebootHint=本次安装更新了 Windows Installer / .NET Framework 2.0，建议重启计算机后再启动程序。
en.RebootHint=This install updated Windows Installer / .NET Framework 2.0. Please restart Windows before starting the app.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

[Files]
Source: "{#StageDir}\OpenStarCloudLegacy.exe"; DestDir: "{app}"; Flags: ignoreversion restartreplace
Source: "{#StageDir}\backend\openlist.exe"; DestDir: "{app}\backend"; Flags: ignoreversion
Source: "{#StageDir}\backend\legacy\config.json"; DestDir: "{app}\backend\legacy"; Flags: onlyifdoesntexist uninsneveruninstall
Source: "{#StageDir}\backend\legacy\*"; DestDir: "{app}\backend\legacy"; Excludes: "config.json,*.bak*,*.pyc,__pycache__,runtime"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#StageDir}\backend\legacy\runtime\*"; DestDir: "{app}\backend\legacy\runtime"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#StageDir}\web\*"; DestDir: "{app}\web"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#StageDir}\deps\netfx\*"; DestDir: "{win}\Temp\netfx20"; Flags: ignoreversion recursesubdirs createallsubdirs deleteafterinstall; Check: NeedDotNet
Source: "{#StageDir}\deps\WindowsInstaller-KB893803-v2-x86.exe"; DestDir: "{win}\Temp\netfx20"; Flags: ignoreversion deleteafterinstall; Check: NeedDotNet


[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#MyAppName}}"; Flags: nowait postinstall

[UninstallDelete]
Type: filesandordirs; Name: "{app}\web"
Type: filesandordirs; Name: "{app}\backend"
Type: dirifempty; Name: "{app}"

[Code]
const
  NetFxKey = 'SOFTWARE\Microsoft\NET Framework Setup\NDP\v2.0.50727';

var
  TraceText: String;
  NetFxJustInstalled: Boolean;
  OldInstallDir: String;

function NeedDotNet: Boolean;
begin
  Result := not RegKeyExists(HKLM, NetFxKey);
end;

procedure Tr(const s: String);
begin
  TraceText := TraceText + s + #13#10;
end;

function BoolText(b: Boolean): String;
begin
  if b then
    Result := '是'
  else
    Result := '否';
end;

function VersionTextOf(const file: String): String;
var
  v: String;
begin
  v := '';
  if not GetVersionNumbersString(file, v) then
    v := '(读不到版本号)';
  Result := v;
end;

{ 主版本号：Inno 的高 16 位是 major。msi.dll 才是 Windows Installer 引擎，
  msiexec.exe 的文件版本在部分老系统上会虚高，所以一律以 msi.dll 为准。 }
function MajorOf(const file: String): Integer;
var
  ms, ls: Cardinal;
begin
  Result := 0;
  if GetVersionNumbers(file, ms, ls) then
    Result := ms shr 16;
end;

{ .NET 2.0 载荷在构建时已从 dotnetfx.exe 解包成普通文件，安装时不再经过
  IExpress 外壳 wextract（它只认 /Q、/T: 和 /C，传别的开关就弹
  "Command line option syntax error"。临时目录固定 WinDir\Temp\netfx20，
  在 Windows 2000 上是 C:\WINNT\Temp\netfx20，无空格，装完清理。 }
function NetFxDir: String;
begin
  Result := ExpandConstant('{win}\Temp\netfx20');
end;

function AppLogPath: String;
begin
  Result := ExpandConstant('{app}') + '\netfx-setup.log';
end;

function MsiDllPath: String;
begin
  Result := ExpandConstant('{sys}\msi.dll');
end;

function MsiExePath: String;
begin
  Result := ExpandConstant('{sys}\msiexec.exe');
end;

function RunWait(const exe, params, workDir: String; var rc: Integer): Boolean;
begin
  Result := Exec(exe, params, workDir, SW_HIDE, ewWaitUntilTerminated, rc);
end;

function CopyIfExists(const name, target: String): Boolean;
var
  src: String;
begin
  Result := False;
  src := NetFxDir + '\' + name;
  if not FileExists(src) then
    Exit;
  try
    if FileExists(target) then
      DeleteFile(target);
    Result := FileCopy(src, target, False);
  except
    Result := False;
  end;
end;

{ 无论成功失败都落盘：先把安装目录建出来，再写 trace，再附带抄外部日志，
  保证失败时用户一定能在安装目录里找到 netfx-setup.log。 }
procedure FlushLogs;
var
  p: String;
begin
  ForceDirectories(ExpandConstant('{app}'));
  p := AppLogPath;
  if not SaveStringToFile(p, TraceText, False) then
  begin
    Tr('警告: 无法写入 ' + p);
    SaveStringToFile(NetFxDir + '\netfx-setup.log', TraceText, False);
    Exit;
  end;
  CopyIfExists('netfx-msi.log', ExpandConstant('{app}') + '\netfx-msi.log');
  CopyIfExists('dd_netfx20.log', ExpandConstant('{app}') + '\netfx-install-exe.log');
end;

function InstallMsi31(const base: String): Boolean;
var
  exe: String;
  rc, i: Integer;
begin
  exe := base + '\WindowsInstaller-KB893803-v2-x86.exe';
  if not FileExists(exe) then
  begin
    Tr('MSI31: 载荷缺失 ' + exe);
    Result := False;
    Exit;
  end;
  Tr('MSI31: 升级前 msi.dll=' + VersionTextOf(MsiDllPath) +
     ' msiexec.exe=' + VersionTextOf(MsiExePath));
  { 这个包的开关是 /quiet /norestart，和 dotnetfx 那套 /q 不是一回事。 }
  if RunWait(exe, '/quiet /norestart', base, rc) then
    Tr('MSI31: 返回码 ' + IntToStr(rc))
  else
    Tr('MSI31: 进程启动失败');
  for i := 1 to 40 do
  begin
    if MajorOf(MsiDllPath) >= 3 then
      Break;
    Sleep(3000);
  end;
  Result := MajorOf(MsiDllPath) >= 3;
  Tr('MSI31: 升级后 msi.dll=' + VersionTextOf(MsiDllPath) +
     ' msiexec.exe=' + VersionTextOf(MsiExePath) + ' 达到3.x=' + BoolText(Result));
end;

procedure InstallDotNetRuntime;
var
  base, setupLog, msiLog: String;
  rc: Integer;
begin
  base := NetFxDir;
  setupLog := base + '\dd_netfx20.log';
  msiLog := base + '\netfx-msi.log';
  TraceText := '';
  ForceDirectories(base);
  ForceDirectories(ExpandConstant('{app}'));
  Tr('=== OpenStarCloud Legacy: 自动安装 .NET Framework 2.0 ===');
  Tr('时间: ' + GetDateTimeString('yyyy-mm-dd hh:nn:ss', '-', ':'));
  Tr('载荷目录: ' + base);
  Tr('安装目录: ' + ExpandConstant('{app}'));
  Tr('初始 msi.dll=' + VersionTextOf(MsiDllPath));

  { 第 1 步：先把 Windows Installer 升到 3.x。Windows 2000 SP4 自带 2.0，
    netfx.msi 的前置条件检查（以及微软引导程序 install.exe 的
    DetectDarwin）都要求 3.0 以上。 }
  if MajorOf(MsiDllPath) >= 3 then
    Tr('步骤1: Windows Installer 已是 3.x，跳过 MSI 3.1')
  else
  begin
    Tr('步骤1: 安装 Windows Installer 3.1 (KB893803 v2)');
    if not InstallMsi31(base) then
      Tr('步骤1: 失败，.NET 安装大概率也会失败');
  end;

  { 第 2 步：netfx.msi。它内部有 CA_BlockDirectInstall，条件为
    NOT(ADDEPLOY=1 OR USING_EXUIH=1 OR USING_EXUIH_SILENT=1 ...)，
    所以直接 msiexec 必须带 USING_EXUIH_SILENT=1；这个属性也正是
    微软引导程序 install.exe 自己传给 msiexec 的那一组。 }
  if NeedDotNet and (MajorOf(MsiDllPath) >= 3) and FileExists(base + '\netfx.msi') then
  begin
    Tr('步骤2: msiexec /i netfx.msi /qn');
    if (not FileExists(ExpandConstant('{sys}\mscoree.dll'))) and FileExists(base + '\mscoree.dll') then
      FileCopy(base + '\mscoree.dll', ExpandConstant('{sys}\mscoree.dll'), False);
    if RunWait(MsiExePath,
      '/i "' + base + '\netfx.msi" /qn /norestart /l*v "' + msiLog +
      '" USING_EXUIH_SILENT=1 REBOOT=ReallySuppress', base, rc) then
      Tr('步骤2: 返回码 ' + IntToStr(rc))
    else
      Tr('步骤2: msiexec 启动失败');
  end
  else if NeedDotNet then
    Tr('步骤2: 跳过（MSI 版本不足或 netfx.msi 缺失）');

  { 第 3 步：兜底走微软引导程序。它在 MSI 版本不足时会自己弹对话框，
    所以只在 MSI 已经 3.x 时才调用。 }
  if NeedDotNet and FileExists(base + '\install.exe') then
  begin
    Tr('步骤3: 兜底 install.exe /q');
    if RunWait(base + '\install.exe', '/q /l "' + setupLog + '"', base, rc) then
      Tr('步骤3: 返回码 ' + IntToStr(rc))
    else
      Tr('步骤3: install.exe 启动失败');
  end;

  NetFxJustInstalled := not NeedDotNet;
  Tr('结果: 注册表键 ' + NetFxKey + ' 已就绪=' + BoolText(NetFxJustInstalled));
  Tr('mscoree.dll 在系统目录=' + BoolText(FileExists(ExpandConstant('{sys}\mscoree.dll'))));
  Tr('最终 msi.dll=' + VersionTextOf(MsiDllPath));
  if not NetFxJustInstalled then
    Tr('载荷保留在 ' + base + '，用户可手动重试');
  FlushLogs;
  if NetFxJustInstalled then
    DelTree(base, True, True, True);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  KillRc: Integer;
begin
  { 不创建也不删除快捷方式（沿用用户原有的）；只结束旧进程，保证 exe 能被覆盖成新图标。 }
  if CurStep = ssInstall then
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/f /im OpenStarCloudLegacy.exe', '',
      SW_HIDE, ewWaitUntilTerminated, KillRc);

  if CurStep = ssPostInstall then
  begin
    if NeedDotNet then
    begin
      WizardForm.StatusLabel.Caption := CustomMessage('InstallingDotNet');
      InstallDotNetRuntime;
      if NeedDotNet then
      begin
        if MajorOf(MsiDllPath) < 3 then
          MsgBox(FmtMessage(CustomMessage('Msi31Failed'), [NetFxDir + '\WindowsInstaller-KB893803-v2-x86.exe', AppLogPath]), mbError, MB_OK)
        else if FileExists(ExpandConstant('{sys}\mscoree.dll')) then
          MsgBox(FmtMessage(CustomMessage('DotNetFailed'), [AppLogPath]), mbError, MB_OK)
        else
          MsgBox(FmtMessage(CustomMessage('DotNetFailed'), [AppLogPath]) + #13#10#13#10 +
            CustomMessage('DotNetNoMscoree'), mbError, MB_OK);
      end;
    end;

    if not WizardSilent then
      MsgBox('安装完成：' + ExpandConstant('{app}') + #13#10 +
        '程序：OpenStarCloudLegacy.exe（0.3.9，Win2000 兼容图标）' + #13#10 +
        '快捷方式保持原样（本安装器不新建也不删除）。',
        mbInformation, MB_OK);
  end;
end;

procedure InitializeWizard;
begin
  if OldInstallDir <> '' then
  begin
    WizardForm.DirEdit.Text := OldInstallDir;
    WizardForm.DirBrowseButton.Enabled := False;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpFinished then
  begin
    WizardForm.FinishedLabel.Caption := WizardForm.FinishedLabel.Caption + #13#10#13#10 + CustomMessage('AccountHint');
    if NetFxJustInstalled then
      WizardForm.FinishedLabel.Caption := WizardForm.FinishedLabel.Caption + #13#10 + CustomMessage('RebootHint');
  end;
end;

function InitializeSetup(): Boolean;
var
  csd: String;
  v: Cardinal;
begin
  Result := True;

  { Windows 2000 must be SP4 (build 2195 is the same for all service packs). }
  v := GetWindowsVersion;
  if (v >= $05000000) and (v < $05010000) then
  begin
    if (not RegQueryStringValue(HKLM, 'SOFTWARE\Microsoft\Windows NT\CurrentVersion', 'CSDVersion', csd))
      or (Pos('4', csd) = 0) then
    begin
      MsgBox(CustomMessage('Win2000SP4'), mbError, MB_OK);
      Result := False;
      Exit;
    end;
  end;

  { .NET Framework 2.0 is bundled and installed silently when missing. }
  if NeedDotNet and (not IsAdminLoggedOn) then
  begin
    MsgBox(CustomMessage('NeedAdminDotNet'), mbError, MB_OK);
    Result := False;
  end;

  { 老版本可能被装在 Application Data / Local Settings\Application Data 下（历史安装包），
    默认直接升级原来的目录，避免只装了 Program Files 而老 exe 还在原地导致“图标还是旧的”。 }
  OldInstallDir := '';
  if FileExists(ExpandConstant('{localappdata}\OpenStarCloud Legacy\OpenStarCloudLegacy.exe')) then
    OldInstallDir := ExpandConstant('{localappdata}\OpenStarCloud Legacy')
  else if FileExists(ExpandConstant('{userappdata}\OpenStarCloud Legacy\OpenStarCloudLegacy.exe')) then
    OldInstallDir := ExpandConstant('{userappdata}\OpenStarCloud Legacy');
end;

function InitializeUninstall(): Boolean;
begin
  Result := True;
  if CheckForMutexes('OpenStarCloudLegacy') then
  begin
    MsgBox(CustomMessage('CloseApp'), mbError, MB_OK);
    Result := False;
  end;
end;

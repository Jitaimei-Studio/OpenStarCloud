# Win11 安装失败诊断清单

按顺序执行，把每一步输出发回。重点先确认 `%ProgramData%` 可写、杀软拦截、.NET 4.x 状态和 Event Viewer 错误。

## 1. ProgramData 目标目录权限

以管理员 PowerShell 运行：

```powershell
$d = "$env:ProgramData\OpenStarCloud\setup"
New-Item -ItemType Directory -Force -Path $d
Set-Content -Path "$d\write-test.txt" -Value "ok" -Encoding ASCII
Get-Content "$d\write-test.txt"
icacls "$d"
Get-Acl "$d" | Format-List
```

失败/拒绝访问说明是目录权限或安全软件；把 `icacls` 输出发回。

## 2. 杀软 / 受控文件夹访问 / ASR

```powershell
Get-MpComputerStatus | Select-Object AMServiceEnabled, RealTimeProtectionEnabled, AntivirusEnabled
Get-MpPreference | Select-Object EnableControlledFolderAccess, AttackSurfaceReductionRules_Ids, AttackSurfaceReductionRules_Actions
Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct |
  Select-Object displayName, productState, pathToSignedProductExe
```

如果 `EnableControlledFolderAccess=True`，把 `%ProgramData%\OpenStarCloud` 加入允许列表，或临时关闭受控文件夹访问后重试。
也检查第三方杀软（360、火绒、卡巴等）是否拦截 `OpenStarCloud-Setup-*.exe` / `openlist.exe`。

## 3. .NET 4.x 状态

```cmd
reg query "HKLM\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" /v Release
reg query "HKLM\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" /v Version
```

`Release` 对照：

- `>= 533320`：4.8.1
- `>= 528040`：4.8
- `>= 461808`：4.7.2
- `>= 394802`：4.6.2
- `>= 378389`：4.5

如果键不存在或版本很低，安装器的 `ndp40` 静默安装可能被组策略/安全软件拦截；发回命令输出和安装日志。

检查 .NET 4.x 是否被禁用/精简：

```powershell
Get-WindowsOptionalFeature -Online -FeatureName NetFx4-AdvSrvs,NetFx4Extended-ASPNET45,NetFx3 |
  Select-Object FeatureName, State
```

> 引导程序已改为原生 exe 方案时不需要 .NET；内层 Inno 安装器本身是原生的，只在应用运行/内层检测时需要 .NET 4.0。

## 4. TEMP / 当前用户

```powershell
$env:TEMP
$env:TMP
icacls $env:TEMP
whoami /groups | findstr /i "S-1-16"
```

`S-1-16-8192` 是普通完整性；`S-1-16-12288` 是高完整性（管理员）。如果 TEMP 在只读目录或被杀软锁定，手动安装脚本会改用 `%ProgramData%\OpenStarCloud\setup`。

## 5. SmartScreen / 文件锁定 / 签名

```powershell
Get-Item .\OpenStarCloud-Setup-0.1.7.exe | Format-List Name,Length,VersionInfo
Get-Item .\OpenStarCloud-Setup-0.1.7.exe -Stream * -ErrorAction SilentlyContinue
Get-AuthenticodeSignature .\OpenStarCloud-Setup-0.1.7.exe | Format-List Status,StatusMessage,SignerCertificate
Unblock-File .\OpenStarCloud-Setup-0.1.7.exe
```

安装包未签名，SmartScreen 可能提示“Windows 已保护你的电脑”；点“更多信息 → 仍要运行”。如果被组织策略直接阻止，需要 IT 放行哈希。

## 6. Event Viewer / 安装日志

```powershell
Get-WinEvent -LogName Application -MaxEvents 100 |
  Where-Object { $_.ProviderName -match 'Inno|OpenStar|Application Error|Application Hang|MsiInstaller' -or $_.Message -match 'OpenStarCloud|Setup' } |
  Select-Object TimeCreated, Id, LevelDisplayName, ProviderName, Message |
  Format-List
```

同时收集：

```text
%ProgramData%\OpenStarCloud\install.log
%ProgramData%\OpenStarCloud\manual-install.log
%LOCALAPPDATA%\OpenStarCloud\logs\app.log
%TEMP%\is-*.tmp  （如果存在）
```

Event Viewer 路径：`Windows Logs → Application`，筛选 `Application Error`、`Application Hang`、`MsiInstaller`、`Setup`。

## 7. 磁盘 / 路径 / 语言

```powershell
Get-PSDrive C | Select-Object Used,Free
[Environment]::OSVersion.VersionString
(Get-Culture).Name
(Get-UICulture).Name
```

至少留 1 GB 空闲；路径不要放在同步盘/网络盘；中文用户名本身不应影响，但可把安装包放到 `C:\Temp` 再试。

## 8. 手动安装（先验证内层）

如果单文件引导仍失败，使用 `manual-0.1.7\install-manual.cmd`：

1. 右键“以管理员身份运行”（或双击后同意 UAC）。
2. 脚本创建 `%ProgramData%\OpenStarCloud\setup`，复制 inner exe + 两个 bin。
3. 设置 `TEMP/TMP` 到该目录，执行 `inner.exe /TEMP=<目录>`。
4. 日志：`%ProgramData%\OpenStarCloud\manual-install.log`。

这能区分“引导层问题”还是“内层 Inno/系统权限问题”。

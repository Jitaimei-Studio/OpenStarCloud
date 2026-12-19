# OpenStarCloud 桌面版（Windows）

**简体中文** | [English](README.md)

OpenStarCloud 桌面版是基于官方 OpenList v4.2.10 Windows 二进制的轻量 WPF 前端（`.NET Framework 4.0`、C# 5），支持 Windows 7 及以上（含 32 位 Win7）。

## 功能

- 内置官方 OpenList 后端（`amd64` / `386`），默认端口 9180，被占用自动 +1。
- 主界面显示服务状态、本机/局域网地址、复制按钮、存储状态，以及启动 / 停止 / 重启 / 在浏览器打开。
- 不再内嵌 WebBrowser：文件浏览使用系统默认浏览器；“用局域网地址打开”使用物理网卡 IPv4 地址。
- 首次默认账号 `admin / 123`（与安卓版一致），主界面打码显示，安装完成页也会提示；已有配置不覆盖。
- 安装器提供 Windows 防火墙入站规则任务，卸载时删除。
- **0.1.8 中英双语**：跟随系统 / 简体中文 / English，保存在 `data/ui-settings.json`；切换后应用自动重启。
- 主界面、设置、存储对话框、更新窗口、托盘菜单、提示与错误均支持中英双语。

## 从源码构建

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
build\OpenStarCloud.exe
```

默认数据目录 `%LOCALAPPDATA%\OpenStarCloud`；测试时可用 `OPENSTARCLOUD_HOME` 覆盖。

## 语言

设置 → **Language / 语言**：

- 跟随系统
- 简体中文
- English

选择写入 `data\ui-settings.json`。切换后显示确认提示并自动重启，所有页面、对话框、托盘和更新窗口都会用新语言重建。

## 当前 0.1.11（前端 1.1.34，关于页四版本）

网页资源已同步到 ES5 **1.1.34** / ES3 **1.1.34**，包含 `vendor/highlight/`（19 文件）。关于页显示四个版本：桌面 `v0.1.11 (111)`、OpenList 后端、ES5、ES3。前端版本在打包时从 `web/app.js`、`web/compat/compat.js` 提取，提取失败则构建失败。

主题默认跟随系统；读不到系统主题偏好（Win7/8/8.1）回退深色；手动浅色/深色优先。见 [docs/0.1.11-about.md](docs/0.1.11-about.md)。

## 0.1.10（历史）


浅色模式已统一为主界面、设置、日志预览、更新窗口、关于页的深色字/浅色底；灰底按钮深色字，主按钮保持蓝底白字，禁用态浅灰字+透明度。日志框浅色白底深字+边框，深色反之。

外观设置支持 **跟随系统 / 浅色 / 深色**；系统主题变化后立即重建当前页面，不重启。截图与哈希见 [docs/0.1.10-theme.md](docs/0.1.10-theme.md)。

## 0.1.9 安装包（历史）


`OpenStarCloud-Setup.exe`（36,352 B）按系统语言和 CPU 架构自动选择四个 MSI 之一：

- `OpenStarCloud-0.1.9-x64.msi` / `-x64-en.msi`
- `OpenStarCloud-0.1.9-x86.msi` / `-x86-en.msi`

启动器与四个 MSI 放在同一目录；直接调用 `msiexec /i`，不解压到 `%TEMP%`。x64 仅 amd64，x86 仅 386，均安装到 `backend/bin/openlist.exe`；桌面与开始菜单快捷方式默认创建。

体积、SHA256 和选择验证见 [docs/0.1.9-msi.md](docs/0.1.9-msi.md)。

## 0.1.8 安装包（历史）


最终包是 **原生 MSI**，用 WiX Toolset 3.14 构建；不依赖 .NET 引导、不向 `%TEMP%` 自解压。

[OpenStarCloud-0.1.8.msi](OpenStarCloud-0.1.8.msi)

- 体积：141,332,480 B（134.73 MiB）
- SHA256：`0EE429E700D938CE79B8CAB9AC4EBCA14E45527FD2E73E94D9E23C0E83D37F5A`
- PerMachine 安装到 `C:\Program Files\OpenStarCloud`（x64 MSI）
- 桌面快捷方式默认创建；开始菜单快捷方式放在 Level=0 feature，默认不装
- HKCU Run 自启由自定义动作写入（`--minimized`），卸载删除
- 防火墙为 `backend\openlist-amd64.exe` / `openlist-386.exe` 各一条规则，失败忽略
- 检测注册表 .NET 4.x；缺失时才通过 deferred CA 运行 `ndp40.exe /q /norestart`（退出码归一为 0）
- 卸载删除 Program Files、快捷方式、防火墙规则、HKCU Run；保留 `%LOCALAPPDATA%\OpenStarCloud` 数据
- 载荷含 app（3,121,152 B）、扁平 backend、`web\*`（51 文件；ES5 1.1.31 / ES3 1.1.32，compat 29 含 driver-i18n.js、labels.js）、`ndp40.exe`、图标、两版 README
- `msiexec /a` 管理安装已验证：56 个文件、394,377,337 B，关键文件齐全

`manual-0.1.7\install-manual.cmd` 兜底保留，供 MSI 被拦截的机器使用。

Win11 诊断见 `docs/win11-diagnostics.md`。

## 0.1.8 应用双语


Windows 更新使用 Star 上的 `latest/latest-win.json`。每次发布必须同步 `version/versionCode/size/sha256/downloadUrl`（带 `&v=<ver>-<sha8>`）和 `notes`，并镜像到 `osc_update/latest-win.json`。见 [docs/release-windows.md](docs/release-windows.md)。

## 已知限制

- MSI 未签名。
- 当前沙箱未执行 MSI `/i` 安装/自定义动作（防火墙、HKCU Run、ndp40）与 `/x` 卸载；`msiexec /a` 载荷解包已通过，需干净管理员机器验收。
- 最终 `OpenStarCloud-0.1.8.msi` 为中文 UI；`OpenStarCloud-0.1.8-en.msi` 为英文变体。Windows Installer/WiX 单个 MSI 只能有一个 UI 语言，无法在单文件内按系统语言自动切换；请按系统选择对应 MSI。应用本身中英双语。
- 此 x64 MSI 不覆盖 32 位 Win7；应用/后端本身支持。
- OpenList v4.2.10 无存储级只读字段；桌面端“只读”只是界面标记。

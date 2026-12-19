# OpenStarCloud Legacy（Windows 2000 SP4 及以上）

版本 **0.2.0**。C# 2.0 / WinForms / .NET Framework 2.0 外壳，单文件 Inno Setup 5.6.1 安装包，安装时选择中文 / English。

## 各系统能用到什么程度

| 系统 | 后端 | 说明 |
|---|---|---|
| Windows 2000 SP4 | 随包 legacy 后端（Python 2.6） | 完整外壳界面；无搜索、无在线预览 |
| Windows XP / Server 2003 | 随包 legacy 后端（Python 2.6） | 同上 |
| Windows Vista | 随包 legacy 后端（Python 2.6） | 同上 |
| Windows 7 / 8 / 8.1 / 10 / 11 | 随包 Go 386 后端（OpenList 4.2.10） | 完整界面与原有能力 |

- 安装包本身：Inno Setup 5.6.1，最低 Windows 2000 SP4；低于 2000、或 2000 未打 SP4 会被拦下并提示。
- 外壳为 `AnyCPU`，PE 头 CLR 版本为 **v2.0.50727**。
- 运行时端口：默认 **9178**，被占用时自动在 **9178–9198** 内选择空闲端口，并写回设置；全部占用时报“未找到可用端口”并记录尝试范围。

## 安装与依赖

- 单个安装包，**按用户安装**到 `%LOCALAPPDATA%\OpenStarCloud Legacy`，不需要管理员（安装 .NET 2.0 时除外）。
- 依赖全部随包，安装时不联网：
  - `.NET Framework 2.0` 运行时：`tmp\dotnetfx.exe`，检测到缺失时静默安装（`/q /norestart`）。非管理员且缺失 .NET 时会提示以管理员身份运行。
  - `Python 2.6.6` 运行时：纯文件拷贝到 `{app}\python`（`python26.dll`、`python.exe`、`stdlib`、`msvcr71.dll`），不写注册表、不安装系统 Python。
  - Go 后端 `backend\openlist.exe`（386）与 legacy 后端 `backend\legacy\`。
  - 前端：ES5 根目录 `web\` + ES3 `web\compat\`。
- 桌面与开始菜单快捷方式；安装完成后自动启动外壳。
- 卸载保留 `%LOCALAPPDATA%\OpenStarCloud-Legacy`（设置/数据）与 `%LOCALAPPDATA%\OpenStarCloud Legacy` 下的用户数据。

## 界面（与 0.1.x 桌面版对齐）

- 左侧竖栏：品牌 + 版本、运行状态块（绿点 + 实际端口）、文件浏览 / 挂载管理 / 设置、打开数据目录 / 查看运行日志。
- 顶部自绘深色标题栏：右侧“运行中/启动中/已停止/启动失败”胶囊 + 最小化 / 关闭。
- 内容区：服务状态、访问地址、后端版本、内存占用四张信息卡；本机/局域网地址 + 复制、局域网可访问标记、存储数量；默认账号卡（密码打码，显示/复制）；启动/停止/重启/浏览器打开/局域网打开；存储状态卡（添加存储、挂载管理、刷新）。
- 关闭窗口最小化到托盘，双击托盘恢复；托盘菜单可启动/停止/重启后端并退出。
- 挂载管理：列出挂载路径、类型、启用状态，可启用/停用/删除；添加存储使用目录选择框。
- 关于：桌面版、OpenList 后端、ES5 前端、ES3 前端（前端版本由构建脚本从 `web/app.js`、`web/compat/compat.js` 提取，提取失败构建中止）。
- 双语：安装时选语言；应用内“跟随系统 / 中文 / English”，Windows 2000 默认中文。

## 检查更新

- 三条更新源依次降级：
  1. `https://oscupdate.jitaimei.top/api/latest-win-legacy`
  2. `http://oscupdate.jitaimei.top/api/latest-win-legacy`
  3. `https://oscupdate.jitaimei.top/latest-win-legacy.json`
- 清单字段：`version`、`versionCode`、`url`、`sha256`、`size`、`notes`、`notesEn`。
- 仅当 `versionCode` 大于当前 200 时提示；启动时后台检查一次，24 小时内不重复提示。
- 自绘更新窗显示版本、说明、包大小，按钮：下载 / 下载并安装 / 稍后。
- 下载到 `%TEMP%`，SHA256 不一致删除重试一次；通过后静默运行安装包（`/VERYSILENT /LANG=<当前语言>`），安装器结束时重新启动应用。
- `latest-win-legacy.json` 与 0.1.x 的 `latest-win.json` 完全独立。
- 测试用：设置环境变量 `OSC_LEGACY_UPDATE_URL` 可插入第一优先更新源。

## 构建

```bat
legacy\build.cmd
```

一条命令完成：版本提取 → csc 2.0 编译 → CLR/PE 校验 → 载荷暂存 → 分支自检 → Inno 5.6.1 打包。

- 编译器：`C:\Windows\Microsoft.NET\Framework\v2.0.50727\csc.exe`（缺失时回退 v3.5 csc + `/langversion:ISO-2`）。
- 依赖目录：`legacy\deps\dotnetfx.exe`（.NET 2.0 RTM，2.0.50727.42）、`legacy\deps\python26-extract\`（由 `python-2.6.6.msi` 管理安装解出）。
- 产物：`legacy\dist\OpenStarCloud-Legacy-0.2.0.exe`。
- 构建脚本会检查安装脚本中是否出现 `InitOnceExecuteOnce` / `GetSystemTimePreciseAsFileTime` / `GetTickCount64` / `SetThreadDescription` 等 XP+ API，出现即失败。
- 构建自检报告：`legacy\dist\selftest\fake-win2000.txt` 等，验证 2000/XP/Vista → legacy 后端、Win7+ → Go 后端，以及各界面控件分支。

## 验证记录（0.2.0）

- 安装包：68,314,490 B（65.15 MiB），SHA256 `8064fa822c18cbc2e245f2b8e6202f86389d073a35959dbfdd79277b3235f365`。
- 外壳：139,264 B，CLR `v2.0.50727`（COR20 2.5，machine 0x014C）。
- 安装包内已包含 `python\python26.dll`（2.05 MiB）与 `tmp\dotnetfx.exe`（22.4 MiB）。
- Windows 10 实测：静默安装成功、快捷方式指向正确、Go 后端启动、端口自动从 9178 迁移到空闲端口、挂载管理可列出存储、更新窗可解析测试清单。
- 未在真实 Windows 2000/XP 机器上运行（本机无此环境）；2000/XP 分支为注入版本号的自检结果。

## 已知限制 / 待接

- legacy 后端已并入：`backend\legacy\osc_server.py` + `config.json` + `runtime\python.exe`（Python 2.6.6）；外壳写端口/存储根/密码后以 `runtime\python.exe osc_server.py --port N --web {app}\web` 启动，端口回退后读 config.json 实际值显示。
- Windows 2000/XP/Vista 无搜索与在线预览（legacy 后端能力限制），界面已标注；如后续出现对应按钮需按能力置灰。
- OpenList 4.2.10 初始化接口要求密码至少 4 位，`admin/123` 会被后端拒绝；Go 模式下自动改用 `admin123` 并写回设置，默认账号卡显示实际密码。legacy 后端如支持 `123` 则保持 `123`。
- 安装包未签名，SmartScreen 可能提示。
- 安装到 `%LOCALAPPDATA%`（按用户），不支持多用户共享安装。

## 目录

```
legacy/
  src/             C# 2.0 源码（WinForms）
  installer/       Inno Setup 5.6.1 脚本 + 简体中文语言文件
  deps/            .NET 2.0 安装包、Python 2.6.6 解包目录（构建用，不入包）
  build.cmd        一键构建
  build.ps1        构建实现
  dist/            产物与自检报告
```

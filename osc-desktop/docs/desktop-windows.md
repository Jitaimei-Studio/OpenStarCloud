# OpenStarCloud Desktop for Windows

版本：**0.1.8**（2026-12-10）

0.1.8 在 0.1.5 的局域网/无内嵌浏览器基础上，加入**应用内中英双语**（跟随系统 / 简体中文 / English，持久化并自动重启），安装包改为 **WiX 3.14 原生 MSI**（单文件、不依赖 .NET 引导、不自解压到用户 `%TEMP%`）。0.1.5 的安装器/局域网内容保留在本文后半部分。

## 0.1.8 MSI 交付

| 文件 | 体积 | SHA256 |
|---|---:|---|
| `OpenStarCloud-0.1.8.msi` | 141,332,480 B（134.73 MiB） | `0EE429E700D938CE79B8CAB9AC4EBCA14E45527FD2E73E94D9E23C0E83D37F5A` |
| `OpenStarCloud.exe`（包内） | 3,038,208 B | `C536E4ECA7A9733F787E34120091DE8DF8B42CA81A06617FF2743961904D9AD3` |

MSI 内容/行为：

- PerMachine 安装到 `C:\Program Files\OpenStarCloud`（x64 MSI；`ProgramFiles64Folder`）。
- 桌面快捷方式默认创建；开始菜单快捷方式放在 Level=0 feature，默认不安装。
- HKCU Run 自启由 custom action 写入 `...\Run\OpenStarCloud`（`--minimized`）；卸载删除。
- 防火墙规则：`OpenStarCloud` 指向 `backend\openlist-amd64.exe`，`OpenStarCloud-386` 指向 `backend\openlist-386.exe`；`Return=ignore`。
- .NET 检测：`RegistrySearch` 读 `HKLM\...\NDP\v4\Full\Release`；缺失时 deferred CA 执行 `ndp40.exe /q /norestart`（`Impersonate=no`，命令归一退出码 0，`Return=check`）。不添加会直接拒绝安装的 LaunchCondition。
- 卸载删除 Program Files、快捷方式、防火墙、HKCU Run；保留 `%LOCALAPPDATA%\OpenStarCloud`。
- 载荷：app、`backend\openlist-amd64.exe` / `openlist-386.exe`、`web\*`（51 文件；ES5 1.1.31 / ES3 1.1.32，compat 29 含 driver-i18n.js、labels.js）、`ndp40.exe`、`app.ico`、中英 README。
- 最终 `OpenStarCloud-0.1.8.msi` 为中文 UI（Control 表已核对欢迎/许可/目标文件夹/进度/完成/错误全中文）；`OpenStarCloud-0.1.8-en.msi` 为英文变体。单个 MSI 无法按系统语言自动切换，需按系统选择对应 MSI。
- `msiexec /a` 管理安装已验证：56 文件，394,377,337 B；关键文件齐全。

构建：WiX 3.14（NuGet 包内 candle/light），源 `installer\OpenStarCloud.msi.wxs`，生成器 `tools\gen_msi_wxs.py`。light 使用 `-sval` 跳过 ICE（本沙箱无 Windows Installer 服务），最终仍需在干净机器做 `/i`、`/x` 和 ICE 验证。

当前 **未更新 `latest-win.json`**；等 MSI 安装/卸载验收后发布。

## 0.1.8 应用双语

- 设置页新增 **Language / 语言**：`跟随系统` / `简体中文` / `English` 三个单选。
- 选择写入 `data\ui-settings.json`；切换后显示确认并**自动重启**，重启后仍保持。
- `Strings` 资源字典 + WPF 视觉树本地化，覆盖主界面、设置、存储对话框、更新窗口、托盘菜单、提示/错误；主界面动态状态（端口、存储、LAN 提示）也有规则翻译。
- 英文截图：
  - `screenshots/shot-017-home-en.png`
  - `screenshots/shot-017-settings-en.png`
  - `screenshots/shot-017-storage-en.png`
  - `screenshots/shot-017-tray-en.png`
  - `screenshots/shot-017-update-en.png`
- 中文截图：`screenshots/shot-017-settings-zh.png`
- 说明：应用内切换为**自动重启**，不是原地重绘；README 已写明。

## 0.1.8 Win11 诊断

见 `docs/win11-diagnostics.md`：ProgramData 权限、受控文件夹访问/杀软、.NET 4.x Release、TEMP ACL、SmartScreen/未签名、Event Viewer 应用日志、手动安装步骤。




---

# 0.1.5 内容（保留）

版本：**0.1.5**

0.1.5 修复 Windows 局域网访问，去掉主界面内嵌 WebBrowser，并把首次默认账号改为 `admin / 123`。

---

## 1. 交付物

| 文件 | 体积 | SHA256 |
|---|---:|---|
| `OpenStarCloud-Setup-0.1.5.exe` | 131,508,487 B（125.42 MiB） | `DA38E14F9CF4B76C10683436CC701B161843D5227BDDE7ECF5C70BFC7B3C7F62` |
| `OpenStarCloud.exe`（包内） | 3,011,072 B（2.87 MiB） | `F4EC10DC513CA19B1CE3F47ECC5F1C8E5F620F374B5445BD6C89378BD2243FE3` |
| `web.oscpack` | 2,788,633 B（2.66 MiB） | `D425625F53A4CD92CB490F795A7C83ECE633FB15F0885207749928682EA3BE61` |

截图：

- `screenshots/shot-main.png`：无内嵌浏览器；状态卡显示本机 + 局域网地址、默认账号（密码打码）、存储状态，端口 5244（测试用已放行端口）
- `screenshots/shot-browser-lan.png`：浏览器访问 `http://192.0.2.20:5244/`，文件列表正常
- `screenshots/shot-check-014.png`：真实 0.1.4 客户端检查到 0.1.5
- `screenshots/shot-update-014.png`：0.1.4 客户端更新窗口（0.1.5 notes / 125.4 MiB / 下载按钮）
- `screenshots/shot-download-014.png`：0.1.4 客户端从 Star 公网下载 0.1.5，SHA256 校验通过

> 安装向导三页截图仍受本环境 `%TEMP%` 拒绝阻塞（Inno 在 InitializeWizard 前失败），安装器未实际执行；见 `screenshots/WIZARD-SCREENSHOTS-BLOCKED.txt`。

---

## 2. 局域网访问（0.1.5）

### 2.1 后端监听 0.0.0.0

OpenList 4.2.10 的 `server` **没有 `--http-addr` 参数**（`server --help` 明确“address is defined in config file”）。因此监听地址通过 `config.json` 写入：

```json
"scheme": { "address": "0.0.0.0", "http_port": 9180 }
```

- `ConfigBuilder` 每次启动写入 `address = 0.0.0.0`；已有配置的端口/其他字段保留，只覆盖监听地址。
- 实测：`curl http://192.0.2.20:5244/api/public/settings` → 200；后端日志出现 `192.0.2.20` 来源的请求。
- 端口被占用时仍自动 +1；默认 9180，测试环境 9180 被占用，使用已放行的 5244 验证。

### 2.2 防火墙

安装器新增任务：

```
允许局域网访问（Windows 防火墙入站规则）  默认勾选
```

安装时 `[Code] AddFirewallRule` 执行：

```
netsh advfirewall firewall add rule name="OpenStarCloud" dir=in action=allow
  program="<安装目录>\backend\openlist.exe" enable=yes profile=any
```

- 先删同名旧规则，避免升级重复；任务取消时也删除。
- 添加失败会弹出安装器提示，说明需管理员手动放行。
- 卸载 `[UninstallRun]` 执行 `netsh advfirewall firewall delete rule name="OpenStarCloud"`。
- 本环境无管理员，无法实际添加该规则；浏览器状态显示“局域网可访问（防火墙未确认）”，安装器在真实管理员安装时会添加。

### 2.3 主界面地址/自检

- 状态卡“访问地址”仍显示 `127.0.0.1`；下方新增一条：
  - 本机 `http://127.0.0.1:端口` + **复制**
  - 局域网 `http://<第一个物理网卡 IPv4>:端口` + **复制**
  - 状态胶囊：`局域网可访问` / `局域网可访问（防火墙未确认）` / `仅本机` / `局域网访问异常`
  - 存储状态：`无 / 全部禁用 / N 个已启用`
- 局域网 IP 选择优先物理网卡（Ethernet/Wireless、有网关），跳过 VMware/VMnet、ZeroTier、Hyper-V、WSL、TAP、蓝牙、APIPA；本机选到 `192.0.2.20`。
- 自检：后端就绪后分别请求 `127.0.0.1:端口/api/public/settings` 与 `局域网IP:端口/api/public/settings`：
  - 本机失败 → “本机访问失败：检查后端绑定/端口”；
  - 局域网失败且无规则 → “未检测到防火墙规则 OpenStarCloud，可能被 Windows 防火墙拦截”；
  - 局域网失败且有规则 → “检查 0.0.0.0 绑定/端口/多网卡”；
  - 局域网成功且规则缺失 → “可访问（防火墙未确认）”，提示外部设备仍可能被拦截；
  - 局域网成功且规则存在 → 绿色“局域网可访问”。
  - 多个物理网卡时提示“显示第一个 IP”。

### 2.4 Win7 32 位

- 安装器 `[Files]` 用 `Is64BitInstallMode` 选择 amd64/386；32 位 Win7 释放 `backend\openlist.exe`（386）。
- `scheme.address=0.0.0.0` 对两种架构相同；防火墙规则指向同一 `backend\openlist.exe`。
- 未在真机 Win7 32 位复测。

---

## 3. 默认账号 admin / 123

- 首次初始化管理员：`admin / 123`。
- 首次启动仅在没有 `.osc_initialized` 和 `admin-password.txt` 时注入 `OPENLIST_ADMIN_PASSWORD=123`，由 OpenList 直接创建管理员；实测：
  - `POST /api/auth/login` `admin/123` → **200**
  - `admin/admin123` → **401**
  - `admin-password.txt` = `123`
- **已有配置不覆盖**：已有 `.osc_initialized` 时不再注入密码环境变量，不改 DB 密码；旧安装仍可用 `admin123` 登录（Initializer 与 StorageApi 有 legacy 回退）。
- 主界面“默认账号”卡：
  - 用户名 `admin` + 复制
  - 密码默认 `••••••`，“显示”后展开 + 复制
  - 提示“仅用于首次登录，可在管理后台修改；若已修改请以实际密码为准”
- 安装向导完成页 `CurPageChanged(wpFinished)` 设置 `FinishedLabel`，提示默认账号 admin / 123 和首次登录后改密码。
- 账号卡位于访问地址/状态卡下方，与安卓版文案一致。

---

## 4. 去掉内嵌 WebBrowser

- 首页不再创建/添加 WebBrowser 卡片；删除内嵌页刷新、导航、覆盖层依赖。
- 主界面：
  - 状态卡（服务、访问地址、版本、内存、局域网、存储状态）
  - 默认账号卡
  - 大按钮：启动 / 停止 / 重启 / **在浏览器打开** / **用局域网地址打开**
  - 存储状态卡（无存储/全禁用/已启用 + 添加/挂载管理/刷新 + 使用步骤）
- 空存储/全禁用不再靠内嵌区域：状态卡“存储：无/全部禁用”，存储卡给出按钮与提示。
- “在浏览器打开”使用默认浏览器打开 `http://127.0.0.1:端口/`；服务未启动时先启动，就绪后打开。
- “用局域网地址打开”打开 `http://<LAN IP>:端口/`。
- 托盘“打开界面”改为打开默认浏览器（不再弹主窗口）；托盘“设置”仍打开设置页。
- 主界面布局为状态卡 → 账号卡 → 按钮 → 存储卡（占满剩余高度，无 WebBrowser 空档）。

---

## 5. 验证

- 主界面截图：无内嵌浏览框；v0.1.5；端口 5244；本机/局域网两个地址、复制按钮、账号密码打码、存储状态。
- 浏览器截图：`http://192.0.2.20:5244/` 文件列表正常。
- 首次启动管理员 123：登录 200；admin123 401；密码文件 123；配置地址 0.0.0.0。
- 安装包 `innoextract --codepage 65001`：包内 exe 3,011,072 B / `F4EC10DC...`；后端 165,139,968 B；`ndp40` 50,449,456 B；包内 `assets/compat/compat.js` `OSC_VERSION=1.1.27`。
- 安装包未实际执行（无管理员）。

### 0.1.5 更新清单（已发布）

`desktop/latest/latest-win.json` 已更新为 0.1.5：

- version `0.1.5` / versionCode `105`
- size `131508487`
- sha256 `da38e14f9cf4b76c10683436cc701b161843d5227bdde7ecf5c70bfc7b3c7f62`
- downloadUrl Star 直链 `?sign=22Reo8...=:0&v=0.1.5-da38e1`
- notes：局域网访问、防火墙规则、admin/123、移除内嵌浏览器
- 本地镜像：`[workspace]\osc_update\latest-win.json`（与 G 盘一致）

公网清单（0.1.4 客户端旧 `&v=0.1.4` 与 `&v=0.1.5` 均实测）：

`https://star.jitaimei.top/p/%E6%8A%95%E7%A8%BF%E5%88%B0%E6%98%9F%E8%BE%B0%E7%BD%91%E7%9B%984.0/OpenStarCloud%E6%B5%8B%E8%AF%95/desktop/latest/latest-win.json?sign=REDACTED&v=0.1.5`

→ HTTP 200，versionCode 105。

真实 0.1.4 客户端：

- `shot-check-014.png`：当前 v0.1.4 / 最新 v0.1.5 / 发现新版本
- `shot-update-014.png`：更新窗口 0.1.5 notes、125.4 MiB、下载并安装/仅下载/取消
- `shot-download-014.png`：从 Star 公网下载 131,508,487 B 完成，SHA256 校验通过

发布流程见 `docs/release-windows.md`：以后每次 Windows 包必须同步 latest-win.json（version/versionCode/size/sha256/downloadUrl/notes）并验证旧客户端 `&v=` URL。

### 外部设备验证的限制（必须说明）

- 本环境 Windows 防火墙三个配置文件均为 ON；`OpenStarCloud` 规则不存在，且无管理员无法添加。9180/9181 入站被拦截。
- 为验证 0.0.0.0 绑定，测试使用已被现有防火墙规则放行的 **5244** 端口；从本机通过 `http://192.0.2.20:5244/` 打开了文件列表（截图）。
- 局域网内有一台 Windows 2000 VMware 虚拟机，IE 可访问另一台 LAN 主机 `192.0.2.25:5244`，但本环境无法向该 VM 注入键盘/凭据（VMware Tools 密码未知、跨桌面输入未抓住），因此**未能让该第三方设备访问本机 9180/5244 并截图**。
- 真实 Win7/局域网另一台设备 + 管理员安装（安装器自动加防火墙规则）仍需现场验收；本次不伪造“另一台设备成功”截图。

---

## 6. 已知限制

1. 安装包未签名；向导三页截图/实际安装仍受 `%TEMP%` 环境阻塞。
2. 无管理员，防火墙规则未实际添加；安装器代码已实现，添加失败会提示。
3. 开机自启 HKCU 写入/重启托盘未实机验证。
4. “只读”仍是桌面端标记（OpenList 4.2.10 无存储级只读字段）。
5. XP 不支持；Win7 未真机复测。
6. 以后每次 Windows 发布必须同步 `latest-win.json`，见 `docs/release-windows.md`。

---

## 7. 关键 SHA256

```
DA38E14F9CF4B76C10683436CC701B161843D5227BDDE7ECF5C70BFC7B3C7F62  OpenStarCloud-Setup-0.1.5.exe
F4EC10DC513CA19B1CE3F47ECC5F1C8E5F620F374B5445BD6C89378BD2243FE3  OpenStarCloud.exe
D425625F53A4CD92CB490F795A7C83ECE633FB15F0885207749928682EA3BE61  web.oscpack
```

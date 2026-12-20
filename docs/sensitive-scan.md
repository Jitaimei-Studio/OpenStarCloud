# 敏感信息扫描与处理

整理日期：2026-12-18；增量刷新：2026-12-21

以下行号均指**源目录**中的行号。真实口令、令牌和 hostkey 值不在本文件中重复记录。

## 扫描方法

- 对准备复制和已经复制的文本文件做 `Select-String` 扫描；模式包括：
  `admin_password`、`token_secret`、`password`、`api_key`、`sk-`、`cfut_`、`Authorization`、
  `BEGIN ... PRIVATE KEY`、内网 IP（`192.168.` / `10.` / `172.16-31.`）、SSH hostkey、
  `sign=` 签名下载链接、本机绝对路径、邮箱、QQ 号、Frp 凭据等。
- 扫描前先按目录排除浏览器 profile、`.git`、构建输出、预编译库、日志和安装包。
- 复制后再对目标目录复扫一次，确认高危值已经清除。
- **未做 OCR**：截图图片没有做文字/人脸/凭据识别。Android 的 `docs/screenshots/main-ui-preview-revealed.png`
  会显示公开的默认口令 `admin / 123`（该默认值本身已在 README 与源码中），如不希望展示，可由项目所有者移除该截图。

## 1. 硬编码测试/SSH 口令（24 处）

值已从目标移除/清空，不在此重复。

| 处理 | 源文件:行 |
| --- | --- |
| 已脱敏 | `osc-update/tools/publish.py:43`（SSH 默认口令 → 空） |
| 已脱敏 | `osc-web/test_server.py:43`（本地测试服务器 `ADMIN_PASS` 默认值 → 空） |
| 已脱敏 | `osc-web/docs/parity-checklist.md:20`（测试账号 → `admin/<REDACTED>`） |
| 已脱敏 | `osc-web/tools/check_labels.py:43`（`--password` 默认值 → 空） |
| 未复制 | `olfp-web/README.md:129` |
| 未复制 | `olfp-web/cdp_test.py:94`、`.cdp_admin125.py:15`、`.cdp_admin126.py:15`、`.cdp_light134.py:18` |
| 未复制 | `olfp-web/_dump_drivers.py:14`、`_relogin.py:12`、`_test_1126_guest_dir.py:21`、`_test_1127_upload.py:21`、`_test_1129_admin.py:14`、`_test_1130_admin.py:34`、`_test_1131_footer.py:43`、`_test_1132_en.py:75` |
| 未复制 | `olfp-web/_test_edge_1129_admin.py:25`、`_test_edge_1130_admin.py:34`、`_test_edge_1131_footer.py:41`、`_test_edge_1132_en.py:75`、`_test_edge_storage_ui.py:17,68`、`_validate_edge_1129.py:40` |

说明：这些是开发/验收脚本使用的测试口令；它不是从 `config.json` 读取的用户配置，但在公开发布前不应保留。

## 2. 配置与令牌

| 类别 | 源文件:行 | 处理 |
| --- | --- | --- |
| `token_secret` | `osc-legacy/config.json:22` | 整个 `config.json` 未复制；新增 `osc-legacy/config.example.json`，`admin_user`、`admin_password`、`token_secret` 为空 |
| `token_secret` | `osc-desktop/backend/legacy/config.json:18` | 整个 `osc-desktop/backend/` 未复制（重复的后端/运行产物） |
| OpenFRP token | `osc-update/frpc-osc.ini:4`、`frpc-osc.toml:7` | 两个 Frp 配置未复制 |
| Frp/隧道服务器 | `osc-update/frpc-osc.ini:2,7`、`frpc-osc.toml:1,21` | 上述文件未复制；`frpc-osc.service`、`get_frpc_386.py` 作为隧道部署辅助也未复制 |
| SSH hostkey | `osc-update/README.md:18,170`、`osc-update/tools/publish.py:46`、`osc-web/docs/compat-features.md:251` | 已替换为 `SHA256:<REDACTED>` / `SHA256:REPLACE_ME` |
| 管理员口令/令牌密钥 | `osc-legacy/osc_server.py:378`、`tests/*.py` 中的测试配置 | 源码/测试默认值，保留；见第 6 节 |
| 明文密码镜像 | `osc-android/backend/internal/conf/local_credentials.go` | 这是 Android 版原有设计：管理员改密后把明文写入 App 私有目录（0600）供主界面显示；保留代码，建议项目所有者复核是否接受该设计 |

未发现 `BEGIN ... PRIVATE KEY` 私钥、`cfut_`、`sk-` 形式的真实密钥。

## 3. 内网 IP 与服务器地址

### 3.1 一个内网 IP（31 处）

已复制并替换为文档保留地址 `192.0.2.25`：

- `osc-desktop/docs/desktop-windows.md:209`
- `osc-update/README.md:18,127,156,172,173,174,221,222`
- `osc-update/tools/e2e_check.py:10`
- `osc-update/tools/publish.py:41`
- `osc-web/test_server.py:39`
- `osc-web/docs/compat-features.md:12,252`
- `osc-web/docs/driver-fields-dump.json:3`
- `osc-web/shared/api-contract.md:384`

未复制：`olfp-web/README.md:126`、`.cdp_edge119.py:3`、`_dump_drivers.py:10`、`_test_1126_guest_dir.py:12`、`_test_1127_upload.py:12`、`_test_edge_1128_preview.py:10`、`_test_edge_1129_admin.py:9`、`_test_edge_1130_admin.py:11,24`、`_test_edge_1131_footer.py:11,26`、`_test_edge_1132_en.py:12,53`、`_test_edge_storage_ui.py:14`、`_validate_edge_1129.py:7`。

### 3.2 其他私有 IP

| 源 IP | 源文件:行 | 处理 |
| --- | --- | --- |
| 内网 IP | `osc-desktop/docs/desktop-windows.md:72,92,122,175,208` | 已替换为 `192.0.2.20` |
| 内网 IP | `olfp-web/_tools/es3test.html:10` | 未复制（`_tools/` 临时目录） |
| 示例内网 IP | `osc-android/tools/make_ui_preview.py:68` | 已替换为 UI 预览用保留地址 `192.0.2.9` |

### 3.3 保留的 IP 相关代码/测试数据（不是泄露）

以下命中是“判断私有地址”的逻辑、单元测试或示例数据，保留：

- `osc-web/app.js:5009`、`osc-legacy/web/app.js:5052`、`osc-desktop/web/app.js:5009`、`osc-desktop/legacy/web/app.js:5009`（IPv4 私有网段判断）。
- `osc-android/app/src/main/assets/web/app.js:5056`、`osc-android/app/src/main/java/com/openstarcloud/app/NetUtils.java:17`。
- `osc-android/backend/pkg/utils/ip.go:45-48`、`osc-android/backend/internal/op/sharing_test.go:119`、`osc-android/backend/server/common/base_test.go:21,56`。

公网域名 `jitaimei.top`、`oscupdate.jitaimei.top` 是项目既有更新/发布域名，保留在客户端与部署配置中。

## 4. 签名下载链接

共 19 处源命中；15 处进入目标，均已把 `sign=` 后的签名值改为 `REDACTED`，保留其余 URL/路径用于说明：

- `osc-desktop/docs/desktop-windows.md:193`
- `osc-desktop/docs/release-windows.md:94,96`
- `osc-desktop/src/UpdateChecker.cs:49`
- `osc-desktop/legacy/src/UpdateChecker.cs:58`
- `osc-android/app/src/main/java/com/openstarcloud/app/UpdateChecker.java:69`
- `osc-update/latest.json:8,29`
- `osc-update/latest-win.json:6,7,8,9`
- `osc-update/latest-win-legacy.json:7`
- `osc-update/latest-linux.json:14,20`

未复制：`olfp-web/dom5.html:288,299`、`olfp-web/dom_home.html:288,299`。

**影响**：这些静态兜底 URL 在目标副本中已不能下载；项目所有者需要在发布前重新生成签名链接，
或移除这些静态兜底逻辑。更新清单中的历史签名也应在实际部署时由发布脚本重新生成。

## 5. 本机绝对路径与用户名

| 类别 | 源命中数 | 处理 |
| --- | --- | --- |
| 用户目录（`C:\Users\<本机用户>` 及工作区路径） | 1,382 | 进入目标的 34 个文件共 1,257 处：其中 31 个文件使用 `[workspace]` 占位符，另 3 个改写为 `<workspace>` 或项目相对路径；其余 125 处位于排除的日志、验证输出、临时脚本中（2026-12-21 新增文件未增加此类路径） |
| 源目录绝对路径 | 2,277 | 2026-12-21 新增的 20 个 0.1.13–0.1.17 `.wxs`（每份 112 处，共 2,240 处）已替换为 `[source-root]`；`osc-legacy/README` 2 处改为相对路径；`tools/gen_msi_arch.py` 1 处替换；其余在未复制的脚本/文档中或已在前次替换 |
| 发布目录绝对路径 | 6 | 全部替换为 `[release-root]`（`release-windows.md:23,50`、Android README:21、`docs/android.md:38,960,1282`） |
| `C:\Python314` 等开发机 Python 路径 | 4 | 仅在未复制的 `olfp-web/README.md` 中 |
| LibreOffice 本机路径 | 1 | `osc-web/test_server.py:46` 的默认路径改为 `soffice`；`olfp-web/README.md` 中的同类路径未复制 |

34 个已替换用户路径的文件中，31 个使用 `[workspace]` 占位符，主要是 `osc-desktop/installer/` 下生成的 `.wxs`（每个 59–79 处）、`BootstrapTest.nsi`、
`WizardDemo.iss`、`WizardTest.iss`、`docs/desktop-windows.md`、`docs/release-windows.md`、
`osc-android/docs/android.md`、`osc-android/tools/make_icons.py` 等。替换使用
`[workspace]` / `[source-root]` / `[release-root]`，不使用尖括号，因此 `.wxs` 仍保持 XML 合法。2026-12-21 新增的 20 个 `.wxs` 使用 `[source-root]`；新增的 Android `UpdateChecker.java` 与 `latest-linux.json` 签名已脱敏。

另外，源目录 `olfp-web/.git/config` 含机器人提交邮箱，但源 `.git/` 未复制；`olfp-web/README.md` 含本机命令与测试账号，
已整体替换为新 README。

## 6. 源码中的默认凭据（保留，需项目所有者决定）

这些是程序行为的一部分，不是个人泄露的凭据；本次没有改变，以免改变首次启动行为：

| 项目 | 源文件:行 |
| --- | --- |
| 桌面版默认 `admin / 123` | `osc-desktop/src/AppInfo.cs:14`（`AdminPassword`） |
| 桌面 legacy 默认 `admin / admin123` | `osc-desktop/legacy/src/AppInfo.cs:15`、`legacy/src/Backends.cs:328`、`legacy/src/Settings.cs:18` |
| Android 默认 `admin / 123` | `osc-android/app/src/main/java/com/openstarcloud/app/AdminStore.java:21-22` |
| legacy 后端默认 `admin / admin` | `osc-legacy/osc_server.py:378` |
| 文档示例 | `osc-desktop/docs/desktop-windows.md:142`、`osc-android/docs/android.md:231`、`osc-legacy/README.md` 等 |

建议：开源发布前强制首次登录改密，或至少在 README/安装器中明确要求改密，并评估 Android 的明文密码镜像功能。

## 7. 邮箱、QQ、第三方版权

- 未发现真实 QQ 号或 `@qq.com` 邮箱。
- 保留的公开联系邮箱：`contact@jitaimei.top`（`osc-desktop/linux/build-deb.py:42`，Debian 包维护者字段）。
- 保留的上游作者邮箱（版权/署名，如 `i@nn.ci`、`da3zki7@duck.com`、`ilovescratch@foxmail.com` 等）位于
  `osc-android/backend/` 的源码头和 `AGENTS.md` 中；这些是第三方署名，不是本项目访问凭据。
- 第三方 minified 文件（highlight.js / PDF.js）中的 `password`、`token` 字样是库代码/字典，不是凭据。

## 8. 上游/第三方硬编码 key

- `osc-android/backend/drivers/degoo/util.go:28` 的 `apiKey` 和
  `osc-android/backend/drivers/netease_music/crypto.go:21-22` 的 `linuxapiKey`/`eapiKey` 是 OpenList 上游
  驱动中的公开应用 key；保留并在 `NOTICE` 说明 OpenList 来源。
- 其余 `api_key` 命中是配置字段名、文档说明或示例值。

## 9. 复制后复扫结果

- 高危值（真实测试/SSH 口令、token_secret、Frp token、SSH hostkey、内网服务器 IP、签名 token、本机用户路径）：**0 命中**。
- 目标工作树中没有 `config.json`（只有 `osc-legacy/config.example.json`）、没有 `*.exe/*.apk/*.dll/*.msi`、
  没有 `*.pyc`、`*.db`、`*.log`；根目录 `.git/` 是项目所有者初始化的仓库，不计入工作树。
- 复扫发现的私有 IP 只剩“判断私有地址”的代码和测试夹具（第 3.3 节）；目标中的
  `192.0.2.x` 是文档保留地址（TEST-NET-3），不是内网主机。
- 复扫发现 `sign=` 仅剩 `sign=REDACTED`，没有真实签名。
- `[workspace]` / `[source-root]` / `[release-root]` 仍为占位符，构建安装器前需要替换或重新生成。
- 2026-12-21 新增的 `update-anim.mp4`、`update-anim.gif`、`update-frames.bin` 和 Android 81 帧 `update_anim/*.jpg` 是二进制资源，未做图像内容识别；文本型凭据扫描结果为 0。

## 10. 复扫命令（维护时使用）

```powershell
$root = 'G:\openstarcloud仓库'
$files = Get-ChildItem -LiteralPath $root -Recurse -File -Force |
  Where-Object { $_.FullName -notlike '*\.git\*' -and $_.Extension -in '.py','.js','.json','.md','.cs','.go','.java','.wxs','.iss','.nsi','.bat','.ps1','.service','.conf','.txt' -and $_.Length -lt 2000000 }
$files | Select-String -Encoding UTF8 -Pattern 'admin_password\s*"\s*:\s*"[^"]+"','token_secret\s*"\s*:\s*"[^"]+"',
  'sign=[A-Za-z0-9_\-]{10,}=:0','192\.168\.','C:\\Users\\'
```

运行前请把模式改为本机维护用的检查项；真实凭据应只在密码管理器中维护。
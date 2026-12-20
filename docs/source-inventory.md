# 源码盘点与取舍

整理日期：2026-12-18；增量刷新：2026-12-21

本文件使用“源目录”指代本次读取的开发目录，不写本机绝对路径。目标目录下的组件与源目录对应关系如下。

## 总量

- 源目录约 **39.9 GB**（大部分是 Android/桌面构建缓存、Web 浏览器 profile、安装包和运行时）。
- 目标目录当前约 **1,775 个文件 / 约 42.9 MB**（工作树，不含 `.git/`）。`.git/` 由项目所有者初始化，约 1,678 个文件 / 5.5 MB；本次未提交、未推送。
- 组件文件数：`osc-legacy` 85、`osc-desktop` 340、`osc-android` 1,239、`osc-update` 15、`osc-web` 86。
  顶层另外有 `README.md`、`README.CN.md`、`NOTICE`、`LICENSE`、`.gitignore` 和本 `docs/` 目录。

## 源目录与目标目录

| 源目录 | 源大小（约） | 目标 | 处理 |
| --- | --- | --- | --- |
| `osc-legacy` | 13 MB | `osc-legacy/` | 源码、前端、tests、testdata；排除配置和运行产物 |
| `osc-desktop` | 11.3 GB | `osc-desktop/` | C#、安装器、Web、legacy 外壳、Linux 启动器、构建脚本 |
| `osc-android` | 11.9 GB | `osc-android/` | Android 源码、内嵌 OpenList Go 后端、内嵌 Web；排除缓存和预编译库 |
| `osc-update` | 2.6 GB | `osc-update/` | Python 服务、版本清单、服务配置；排除 APK 和隧道凭据 |
| `olfp-web` | 8.4 GB | `osc-web/` | 纯 ES5/ES3 前端；排除浏览器 profile、Git 历史、截图和临时脚本 |
| `shared-apk` | 3.6 GB | 未复制 | 安装包/APK/zip，全部排除 |
| `osc-update/_migrate_from_c3` | 5.3 MB | 未复制 | 旧更新服务迁移副本，含 exe；排除 |
| `_snapshots` | 3.8 MB | 未复制 | 开发快照；排除 |
| `_netfx_unpack` | 0.5 MB | 未复制 | .NET Framework 安装包解包/探测脚本和 probe.exe；排除 |
| `osc-web/.git` | 420 MB | 未复制 | 无 Git 历史；如需要历史请另行使用原仓库 |
| `osc-web/.edge-*` | 数 GB | 未复制 | 浏览器 profile / 截图工具缓存 |

> 源目录顶层没有找到 `.dsh` 目录或 `服务器账号.md` 文件；如它们位于别处，本次没有读取或复制。

## osc-legacy（85 files，约 12.1 MB）

已复制：

- `osc_server.py`（Python 2 后端）、`VERSION`、`README.md`、`run.bat`。
- `web/`：ES5 根目录（当前 ES5 1.1.35）、`compat/` ES3 版、`assets/icons/`、`vendor/highlight/`、`vendor/pdfjs/`。
- `tests/*.py`（6 个验收脚本）、`testdata/`（中文名/子目录/8 MB 测试文件）。
- 新增 `config.example.json`：账号、密码、`token_secret` 字段为空，并带说明字段。
- 新增 `web/vendor/highlight/LICENSE`（BSD-3-Clause 文本）。

未复制：

- `config.json`：真实 `admin_password`、`token_secret`。
- `logs/`、`*.bak-*`、`osc_server.pyc`、`tests/*.pyc`、`__pycache__`。
- 运行产生的 `runtime/`（源目录也不存在）。

## osc-desktop（340 files，约 13.9 MB）

已复制：

- 根 `README.md`、`README.zh-CN.md`、`build.ps1`、`docs/`。
- `src/`（35 个 C# 源码、图标、manifest，含 `UpdateProgressWindow.cs`、`UpdateResultWindow.cs`、`update-anim.mp4`）。
- `installer/`（52 个安装器脚本/许可/向导图；含生成的 `.wxs`，新增 0.1.13–0.1.17 版本）。
- `web/`（前端、compat、vendor、icons；ES5 1.1.35；排除 `vendor/pdfjs/_backup_110/`），新增 highlight.js LICENSE。
- `legacy/src/`、`legacy/web/`、`legacy/installer/legacy.iss`、`legacy/installer/ChineseSimplified.isl`、`legacy/src/update-anim.gif`、`legacy/src/update-frames.bin`、
  `legacy/tools/vmctl.py`、`legacy/tools/vm2000.bat`、`legacy/build.cmd`、`legacy/build.ps1`、`legacy/README.md`。当前 legacy 外壳版本为 0.4.0。
- `tools/` 中 13 个构建脚本/启动器源码（`pack_web.py`、`check_pack_version.py`、`gen_msi_arch.py`、`gen_msi_wxs.py`、
  `make_wizard.py`、`compose_tray.py`、`peinfo.py`、`sections.py`、`bootstrap/` 4 个文件、`launcher/SetupLauncher.cs`）。
- `linux/`：`README.md`、`build-deb.py`、`build.ps1`、`packaging/` 6 个文件、`launcher/openstarcloud`；2026-12-21 同步了更新后的 README、构建脚本和启动器。

未复制：

- `build/`（约 5.3 GB）、`dist/`（约 3.2 GB）、`backend/`（约 483 MB，含 `openlist.exe` 和已排除的 legacy 配置/副本）。
- `legacy/deps/`（Python/.NET 运行时，约 110 MB）、`legacy/dist/`（约 1.1 GB）、`legacy/tools/InnoSetup/`。
- `tools/7z/`、`tools/nsis/`、`tools/wix/`、`tools/InnoSetup/`、`tools/innoextract/`、`tools/tcc/`、`*.exe`、`*.zip` 等工具链和二进制。
- 带本机路径的安装器/向导测试脚本（`DeskDump.cs`、`DeskShot.cs`、`VmSend.cs`、`WizardAuto.cs`、`WizardShot.cs`、
  `capture_wizard.ps1`、`console_test.cmd`、`run_wizard_*.cmd`、`session_test*.cmd`、`_add_versions.py`、`_gate_patch.py`）。
- `linux/dist/`、`linux/vendor/`（约 819 MB 的 Linux 后端/安装包）、`__pycache__`、`*.bak`；本次新增的 `linux/vendor/openlist-linux-386-static-v4.2.10/openlist`（约 94 MB）也未复制。
- `osc-desktop/backend/legacy/config.json`（含 `token_secret`）和重复的 legacy 后端副本。

处理说明：`installer/*.wxs`、`BootstrapTest.nsi`、`tools/check_pack_version.py`、`tools/gen_msi_arch.py`、文档和 legacy 工具中的本机绝对路径
已统一替换为 `[workspace]` / `[source-root]` / `[release-root]` 占位符。生成的 `.wxs` 仍可作为历史参考，
但需要用生成脚本重新生成后才能构建。2026-12-21 新增的 0.1.13–0.1.17 `.wxs` 中的源目录路径已替换为 `[source-root]`。

## osc-android（1,239 files，约 12.4 MB）

已复制：

- 根：`README.md`、`.gitignore`、`build.gradle`、`settings.gradle`、`gradle.properties`、`gradlew`、`gradlew.bat`、`gradle/wrapper/`。
- `app/build.gradle`、`app/src/main/AndroidManifest.xml`、`java/`（33 个，含 `UpdateCheckDialog.java`）、`res/`（9 个）、`assets/web/`（Web 资源）、`assets/update_anim/`（81 帧更新动画）。
- `backend/`：OpenList 派生的 Go 源码、`go.mod`、`go.sum`、README、`public/dist/` 等（排除编译产物和 wrapper 二进制）。
  其中 `public/dist/` 被 `//go:embed all:dist` 引用，因此保留。
- `tools/`：`build.ps1`、图标/预览脚本、`tools/test/` Java 测试。
- `docs/android.md`、`docs/screenshots/`；`docs/verify/README.md` 为说明页（原 169 个验证输出未复制）。

未复制：

- `.gocache420/`（约 6.1 GB）、`.backend121/`（约 1.0 GB）、`.gradle/`、`.p16lib/`。
- `dist/`（约 887 MB，APK 等）、`build/`、`app/build/`、`app/src/main/jniLibs/`（约 422 MB 预编译 `.so`）。
- `app/src/main/assets/web_backup_0410/`、`web_backup_046/`、`vendor/pdfjs/_backup_110/`。
- 根目录 `build_*.log`、`compile*.log`、`lint*.log`；`local.properties`。
- `docs/verify/`（`aapt2` / `apksigner` / API 验证输出，含本机路径）；`docs/web-sync-20261218/`、`docs/web-sync-20261219/`（Web 合并差异与验证脚本，属于内部证据）。

需要项目所有者注意：`jniLibs/` 中的 `libmutool.so` 没有对应源码；`libopenlist.so` 可以从 `backend/` 重新编译。
`tools/build.ps1` 目前只交叉编译 arm64 / armv7 的 `libopenlist.so`；x86/x86_64 产物需要另行确认。

## osc-update（15 files，约 0.07 MB）

已复制：

- `README.md`、`server.py`、`notes.json`、`versioncodes.json`、`latest.json`、`latest-win.json`、`latest-win-legacy.json`、`latest-linux.json`、`latest-linux.example.json`。
- `tools/e2e_check.py`、`tools/publish.py`、`tools/notes-0.4.3.txt`。
- `osc-update.service`、`osc-update.core3.service`、`oscupdate.jitaimei.top.conf`。

未复制：

- `apks/`（33 个 APK，约 2.66 GB）。
- `_migrate_from_c3/`（旧服务迁移副本和 legacy exe）。
- `frpc-osc.toml`、`frpc-osc.ini`（含隧道令牌）、`frpc-osc.service`、`get_frpc_386.py`。
- `local.out`、`local.err`。

处理说明：清单里的签名下载链接（含新增的 `latest-linux.json`）已替换为 `sign=REDACTED`；`publish.py`/`e2e_check.py` 中的内网主机、
SSH 口令、hostkey 默认值已替换/清空，部署时需通过环境变量或参数提供。

## osc-web（86 files，约 4.4 MB；ES5 1.1.35 / ES3 1.1.36）

已复制：

- 新写 `README.md`；`.gitignore`；`index.html`、`app.js`（1.1.35）、`admin.js`、`labels.js`、`style.css`、`site-content.json`。
- `compat/`、`assets/`、`vendor/highlight/`、`vendor/pdfjs/`（排除 `_backup_110`）、新增 highlight.js LICENSE。
- `docs/` 10 个文档、`shared/api-contract.md`、`tools/` 4 个脚本、`test_server.py`、`es5_check.py`。

未复制：

- `.git/`（含历史与 bot 邮箱）、`.edge-*` 浏览器 profile、`shots/`、`_snapshots/`、`OpenStarCloud-Legacy-0.2.0.exe`。
- `compat-dev/`（并行的开发版 ES3 前端，29 files）。
- `_broken_1.0.41/`、`_tools/`、`_snapshots/`、所有 `_*.py` / `_*.txt` / `_*.json` / `_*.js` 开发临时文件、`_tokens.json`、
  `.cdp_*.py`、`cdp_test.py`、`diag.html`、`dom*.html`、`index.broken.html`、`index.recovered.html`、`snap.ps1`、
  `srv*.out/.err`、`p1.bin`、`__pycache__`、`*.bak-*`。
- 原 `olfp-web/README.md`：文件内容为双重编码乱码，且含测试账号；本次未复制，改为新写的简洁 README。

## 顶层未复制内容

- `shared-apk/`：3.6 GB 的 APK、MSI、EXE、ZIP，全部属于安装包，按“安装包不进入源码仓库”排除。
- `_snapshots/`、`_netfx_unpack/`：打包用快照/解包探测脚本，按整理范围排除。
- 源目录中的任何 `.git/`、`node_modules/`、`__pycache__/`、`*.pyc`、`*.exe`、`*.apk`、`*.dll`、`*.msi`、`*.db`、`*.log`、`*.bak*`、`.edge-*`、`.workbuddy`；目标自身的 `.git/` 由项目所有者管理。
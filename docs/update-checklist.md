# 新版本同步清单

本文件是维护者清单。每次新版本构建完成后，按下面的对应关系把“源码/必要配置”同步到本仓库；
不要同步构建产物、运行缓存、安装包和任何真实凭据。同步时只用复制/新增，不要对源目录执行删除或覆盖式移动。

## 0. 通用步骤

1. 先确认要同步的是源码、脚本、清单和文档，而不是 `build/`、`dist/`、`stage/`、`out/`、`apks/` 等产物。
2. 不要在目标中提交 `.git/`、`.edge-*`、`node_modules/`、`__pycache__/`、`*.pyc`、`*.exe`、`*.apk`、`*.dll`、`*.msi`、
   `*.db`、日志、`.bak*`、临时脚本。
3. 不要把 `config.json`、`config.example.json` 里的真实值、Frp 配置、SSH 口令、hostkey、内网 IP、签名下载链接带进仓库。
   新出现这类内容时，按 `docs/sensitive-scan.md` 的方式脱敏。
4. 版本号更新后，更新本文件提到的清单文件以及 `osc-update` 的版本映射。
5. 同步完成后运行一次敏感信息复扫，并确认没有新增二进制/大文件。

## 1. 目录映射

| 源目录 | 目标目录 |
| --- | --- |
| `osc-legacy` | `osc-legacy/` |
| `osc-desktop` | `osc-desktop/` |
| `osc-android` | `osc-android/` |
| `osc-update` | `osc-update/` |
| `olfp-web` | `osc-web/` |

顶层 `README.md`、`NOTICE`、`LICENSE`、`.gitignore`、`docs/` 是本次新增的跨组件文件。

## 2. osc-legacy

同步：

- `osc_server.py`、`run.bat`、`README.md`。
- `web/`（含 `compat/`、`assets/`、`vendor/`；版本提取自 `web/app.js` 和 `web/compat/compat.js`）。
- `tests/*.py`。
- `testdata/` 中新增或变更的测试夹具；如果不需要提交大文件，可只保留 `tests/make_testdata.py` 并在本地重新生成。
- 若新增了配置字段：更新 `config.example.json` 的字段，但保持 `admin_user`、`admin_password`、`token_secret` 为空。

不要同步：

- `config.json`（真实管理员密码、token_secret）。
- `logs/`、`*.bak-*`、`*.pyc`、`__pycache__/`。

注意：后端只支持 Python 2.6/2.7；新增代码不要引入 Python 3 语法或第三方依赖。

## 3. osc-desktop

同步：

- 根 `README.md`、`README.zh-CN.md`、`build.ps1`、`docs/`。
- `src/` 中变化或新增的 `.cs`、图标、manifest。
- `web/` 中的前端源码与 `vendor/`；排除 `vendor/pdfjs/_backup_*`。
- `installer/` 中当前版本的安装器脚本/许可/向导图。安装器 `.wxs` 多为生成文件：
  建议只提交生成脚本和当前需要保留的模板；旧版本 `OpenStarCloud-<version>-*.wxs` 不要继续累积。
  必须提交时，先确认没有本机绝对路径。
- `legacy/src/`、`legacy/web/`、`legacy/installer/legacy.iss`、`legacy/installer/ChineseSimplified.isl`、
  `legacy/tools/vmctl.py`、`legacy/tools/vm2000.bat`、`legacy/build.cmd`、`legacy/build.ps1`、`legacy/README.md`。
- `tools/` 中 `pack_web.py`、`check_pack_version.py`、`gen_msi_arch.py`、`gen_msi_wxs.py`、`make_wizard.py`、
  `compose_tray.py`、`peinfo.py`、`sections.py`、`bootstrap/`、`launcher/SetupLauncher.cs`。
- `linux/` 中的 `README.md`、`build-deb.py`、`build.ps1`、`packaging/`、`launcher/openstarcloud`。

不要同步：

- `build/`、`dist/`、`backend/`（二进制和已排除的 legacy 配置/副本）、`legacy/deps/`、`legacy/dist/`。
- `tools/7z`、`tools/nsis`、`tools/wix`、`tools/InnoSetup`、`tools/innoextract`、`tools/tcc`、`*.exe`、`*.zip`。
- 带本机路径的测试/截图脚本（`DeskDump.cs`、`DeskShot.cs`、`VmSend.cs`、`WizardAuto.cs`、`WizardShot.cs`、
  `capture_wizard.ps1`、`console_test.cmd`、`run_wizard_*.cmd`、`session_test*.cmd`、`_add_versions.py`、`_gate_patch.py`）。
- `osc-desktop/backend/legacy/config.json`；如果构建 legacy 安装包，legacy 后端源码可以从 `osc-legacy/` 取用，但不要把其真实 `config.json` 带进来。

版本更新：

- 改 `src/AppInfo.cs` 的 `Version` / `VersionCode`。
- legacy 的 `legacy/build.ps1` 里 `$clientVersion` 决定生成 `GeneratedVersion.cs`；同步后确认生成值与 README 一致。
- 发布后由发布流程更新 `osc-update/latest-win*.json`（不要在源码仓库写真实签名）。

## 4. osc-android

同步：

- 根 `.gitignore`、`build.gradle`、`settings.gradle`、`gradle.properties`、`gradlew`、`gradlew.bat`、`gradle/wrapper/`。
- `README.md`。
- `app/build.gradle`（版本号在这里改）。
- `app/src/main/AndroidManifest.xml`、`app/src/main/java/`、`app/src/main/res/`、`app/src/main/assets/web/`、`app/src/main/assets/update_anim/`。
- `backend/` 的 Go 源码、`go.mod`、`go.sum`、README、`public/dist/` 等；不要带走 `out/` 和 `wrapper/`。
- `tools/`、`docs/android.md`、`docs/screenshots/`。

不要同步：

- `.gocache*/`、`.backend*/`、`.gradle/`、`.p16lib/`、`build/`、`app/build/`、`dist/`。
- `app/src/main/jniLibs/`（预编译 `.so`）、`dist/*.apk`、根目录构建日志、`local.properties`。
- `app/src/main/assets/web_backup_*/`、`vendor/pdfjs/_backup_*`、`backend/out/`、`backend/wrapper/`。
- `docs/verify/`（验证日志；如要公开，重新生成并先脱敏）、`docs/web-sync-*/`（Web 合并差异与验证脚本，属于内部证据）。

重要：

- `app/src/main/assets/web/` 含 Android 专用文件/改动（例如 `android-overrides.js`、`osc-login.html`），
  不能简单用 `osc-web/` 整目录覆盖。前端同步应优先使用 Android 源目录中的版本。
- `tools/build.ps1` 会从 `backend/` 编译 arm64 / armv7 的 `libopenlist.so`；`libmutool.so` 目前没有源码，
  必须由项目所有者另行提供。x86/x86_64 的构建方式也需要确认。
- 版本号：`app/build.gradle` 的 `versionCode` / `versionName`，同时更新
  `osc-update/versioncodes.json`、`osc-update/notes.json`、`osc-update/latest*.json`。

## 5. osc-update

同步：

- `server.py`、`notes.json`、`versioncodes.json`、`latest.json`、`latest-win.json`、`latest-win-legacy.json`、`latest-linux.json`、`latest-linux.example.json`。
- `tools/e2e_check.py`、`tools/publish.py`、`tools/notes-*.txt`。
- `README.md`、`osc-update.service`、`osc-update.core3.service`、`oscupdate.jitaimei.top.conf`。
- 发布前把新版本的 `notes`、`versioncodes` 补全，并确认 `versionCode` 与 APK/安装包真实值一致。

不要同步：

- `apks/`、`_migrate_from_c3/`、`frpc-osc.toml`、`frpc-osc.ini`、`frpc-osc.service`、`get_frpc_386.py`。
- `local.out`、`local.err`。
- 真实 SSH 主机、口令、hostkey、签名链接；这些通过环境变量/部署时生成。

注意：

- 源码里的 `latest*.json` 当前签名已脱敏为 `REDACTED`，不能直接用于线上下载；部署时由 `publish.py`/发布流程
  重新生成或由服务端动态返回。
- 发布脚本默认值已改为占位符（`192.0.2.25`、空 SSH 口令、`SHA256:REPLACE_ME`），实际执行前设置
  `OSC_SSH_HOST`、`OSC_SSH_USER`、`OSC_SSH_PASS`、`OSC_SSH_HOSTKEY` 等环境变量。

## 6. osc-web（源目录 olfp-web）

同步：

- `index.html`、`app.js`、`admin.js`、`labels.js`、`style.css`、`site-content.json`、`es5_check.py`。
- `compat/`、`assets/`、`vendor/`（排除 `vendor/pdfjs/_backup_*`；保留 pdf.js 的 `LICENSE`，
  highlight.js 的 `LICENSE` 已在目标中补上）。
- `docs/`、`shared/api-contract.md`、`tools/`、`test_server.py`、`.gitignore`。
- 新增/变更文件如果包含测试口令、内网 IP、签名链接或本机路径，先按敏感文档脱敏。

不要同步：

- `.git/`、`.edge-*/`、`shots/`、`_snapshots/`、`_broken_*/`、`_tools/`。
- `compat-dev/`（如确认这是对外交付版本再单独决定）。
- `_*.py`、`_*.txt`、`_*.json`、`_*.js`、`.cdp_*.py`、`cdp_test.py`、`diag.html`、`dom*.html`、
  `index.broken.html`、`index.recovered.html`、`snap.ps1`、`srv*.out/.err`、`p1.bin`、`__pycache__`、`*.bak-*`。
- 原 `olfp-web/README.md`（内容乱码且含测试账号）。目标中的 `osc-web/README.md` 是本次重写的简洁版；
  功能变化时直接手工更新它，不要从源 README 覆盖。

前端副本关系：

- `osc-web/` 是整理后的独立前端仓库。
- 桌面、legacy、Android 各自带有 Web 副本。它们的版本常量可能不同，构建脚本会在打包时提取版本；
  同步时以各组件源目录中的副本为准，尤其不要覆盖 Android 的专用文件。
- 当前源码常量：`osc-web`、桌面/legacy 副本为 ES5 1.1.35 / ES3 1.1.36；Android `assets/web` 目前仍是带 Android 差异的 ES5 1.1.34，其他副本以各自 `app.js`、`compat/compat.js` 为准。

## 7. 版本号对照与清单更新

| 组件 | 版本位置 | 需要联动 |
| --- | --- | --- |
| Android | `osc-android/app/build.gradle` | 更新 `osc-update/versioncodes.json`、`notes.json`、`latest.json`、`README` |
| 桌面 | `osc-desktop/src/AppInfo.cs` | 更新 `osc-update/latest-win.json`、安装器版本 |
| 桌面 legacy | `osc-desktop/legacy/build.ps1`、生成的 `GeneratedVersion.cs` | 更新 `osc-update/latest-win-legacy.json` |
| Linux | `osc-desktop/linux/build-deb.py`、`README.md` | 更新 `osc-update/latest-linux.json`（签名由发布流程生成） |
| legacy 后端 | `osc-legacy/osc_server.py` 的 `VERSION` / `APP_VERSION` | 更新前端/包的兼容版本说明 |
| 前端 | `app.js` 的 `APP_VERSION`、`compat/compat.js` 的 `OSC_VERSION` | 重新打包桌面/Android/legacy 的 Web 资源 |

## 8. 同步后的检查

- [ ] 目标中不出现 `config.json`、真实密码、`token_secret`、Frp token、SSH hostkey、签名链接、内网 IP、本机绝对路径。
- [ ] 没有把源目录的 `.git/`、`.edge-*`、`node_modules/`、`__pycache__/`、`*.exe`、`*.apk`、`*.dll`、`*.msi`、`*.pyc`、`*.db`、日志带进来；目标自身的 `.git/` 保留。
- [ ] 没有 `build/`、`dist/`、`stage/`、`out/`、`apks/` 等构建产物（`osc-android/backend/public/dist/` 是 Go embed 需要，保留）。
- [ ] `README` 中的构建入口和版本号与实际源码一致。
- [ ] 若更新了第三方 vendor 库，更新 `NOTICE` 并保留各自的 LICENSE。
- [ ] 源 `olfp-web/.git` 历史未复制；目标自身的 `.git/` 由项目所有者管理，确认是否需要保留源提交历史。

> 再次提醒：源目录保持只读。复制用 `Copy-Item` 逐文件/逐目录进行，不要对源目录执行删除、移动、格式化或清空。
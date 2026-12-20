# 验证结果与未完成事项

整理日期：2026-12-18；增量刷新：2026-12-21

## 1. 本次已经做过的检查

- **2026-12-21 增量同步**：更新了 Web（`osc-web`、桌面、legacy、`osc-legacy` 为 ES5 1.1.35）、桌面 0.1.17 与 legacy 0.4.0 的 C#/图标/帧动画、Android 0.4.34 的 `UpdateCheckDialog.java`/`UpdateChecker.java`/81 帧 `update_anim` 与合并后的 `assets/web`、`osc-update` 的 `server.py`/`latest-linux*.json`、`osc-legacy` 的 `VERSION`/README/后端，以及 `docs/` 盘点；没有删除文件，修改前已备份。
- **源目录盘点**：按目录统计大小和文件类型，确认大多数体积来自构建缓存、浏览器 profile、安装包、
  预编译库和运行时；没有整盘复制。
- **只读源目录**：本次对源目录的工作树只执行了读取/复制操作，没有执行写入、删除、重命名、格式化或覆盖；2026-12-21 增量刷新未在源目录执行 git 命令，2026-12-18 的 `olfp-web/.git/index` 刷新见第 4 节。
- **目标目录**：没有删除/清空/覆盖已有目录；目标已由项目所有者初始化为 Git 仓库，本次没有提交或推送；没有连接项目/部署服务器，没有发布或 push；仅访问 gnu.org 取得 AGPL 许可证文本。
- **许可证**：从 `https://www.gnu.org/licenses/agpl-3.0.txt` 下载 AGPL-3.0 全文（34,523 字节）保存为
  顶层 `LICENSE`。
- **第三方许可**：确认前端 vendor 只有 highlight.js（v11.9.0，BSD-3-Clause）和 PDF.js（v3.24.1，Apache-2.0）。
  保留 PDF.js 的 `LICENSE`，并为每个 Web 副本新增 highlight.js 的 BSD-3-Clause 文本。
- **格式检查**：
  - `osc-legacy/config.example.json`、`osc-update/*.json` 可以解析为 JSON。
  - `osc-desktop/installer/*.wxs` 在路径占位符替换后仍可解析为 XML。
  - 目标工作树没有 `config.json`、`*.exe`、`*.apk`、`*.dll`、`*.msi`、`*.pyc`、`*.db`、`*.log`；根目录的 `.git/` 属于项目所有者的仓库，不计入工作树统计
    （`osc-android/backend/public/dist/` 是 Go embed 需要的目录）。
- **敏感信息复扫**：见 `docs/sensitive-scan.md`；目标中已无真实测试/SSH 口令、token_secret、Frp token、
  SSH hostkey、签名 token、内网服务器 IP、本机用户目录路径。
- **文件统计（2026-12-21 增量后）**：工作树 1,775 个文件、约 42.9 MB；`.git/` 另约 1,678 个文件 / 5.5 MB（未计入工作树）；各组件数量见 `docs/source-inventory.md`。

## 2. 没有做/没有验证到的内容

- **没有构建任何组件**：
  - 没有运行 `osc-legacy` 的 Python 2.6/2.7 验收脚本（当前环境未使用 Python 2）。
  - 没有编译/运行 `osc-desktop`（需要 .NET Framework 4.0、Python + Pillow、OpenList 后端和安装器工具链）。
  - 没有编译/运行 `osc-android`（需要 JDK、Go、Android SDK/NDK、`libmutool.so` 等）。
  - 没有构建/测试 `osc-android/backend` 的 Go 代码；没有执行 `go test`。
  - 没有运行 `osc-update/server.py` 或 `publish.py`，也没有向更新服务发起真实请求。
  - 没有在浏览器或 IE/旧 WebView 中打开 `osc-web` 或各端的 Web 资源。
  - 没有构建 Linux `.deb`。
- **没有做法律审查**；AGPL 与第三方许可的兼容性、安装器许可文本、OpenLFPanNext 的许可需要项目所有者确认。
- **没有对图片/视频做 OCR 或内容识别**；安装器截图、Android 截图、更新动画帧可能显示默认口令、内网 IP 或其他画面信息。
- **没有检查被排除二进制的内容**（APK、EXE、`.so` 等）；本次只按类型/来源判断是否进入源码仓库。
- **没有复制源 Git 历史**（源 `olfp-web/.git` 被排除）；目标 `.git/` 由项目所有者初始化，本次没有生成提交或 diff。
- **没有建立源目录哈希基线**；工作树源码没有写入，但 2026-12-18 源 `olfp-web/.git/index` 被 Git 刷新（见第 4 节）；2026-12-21 未在源目录执行 git 命令。
- **没有验证 `[workspace]` / `[source-root]` / `[release-root]` 占位符替换后的安装器是否仍可构建**。

## 3. 需要项目所有者协助/确认的事项

1. **Android `libmutool.so`**：`jniLibs/` 下的 `libmutool.so` 没有对应源码，本次按二进制排除。构建 APK 前需要
   项目所有者提供该文件（或提供构建源码/方法）。`libopenlist.so` 可以由 `osc-android/backend/` 重新编译；
   x86/x86_64 的 `libopenlist.so` 目前不在 `tools/build.ps1` 的交叉编译流程中，需确认是否仍需要。
2. **桌面/legacy 后端和运行时**：Windows 安装包需要官方 OpenList v4.2.10 的 `amd64`/`386` 二进制；
   legacy 还需要 `legacy/deps/`（Python 2.6/.NET 运行时）和 Inno Setup 等工具。本次只保留了外壳源码和构建脚本；`osc-desktop/backend/legacy/` 的 legacy 后端源码已按重复/凭据风险排除，可从 `osc-legacy/` 取用（不要带入 `config.json`）。
3. **OpenLFPanNext**：源目录和上游仓库中没有找到其许可证文本；请确认对应的项目、版本和许可，再决定
   `NOTICE` 中的表述。
4. **安装器许可文本**：`osc-desktop/installer/License.rtf`、`License.zh-CN.rtf`、`许可协议.txt` 仍写“现状提供”
   和旧版本号，没有 AGPL 声明；发布前需要替换为与 AGPL-3.0 一致的法律文本。
5. **默认口令**：桌面/Android 为 `admin / 123`，legacy 为 `admin / admin123`，`osc-legacy` 为 `admin / admin`。
   这些是行为默认值，本次没有改。建议强制首次登录改密，至少在安装器和 README 中明确提示。
6. **Android 明文管理员密码镜像**：`osc-android/backend/internal/conf/local_credentials.go` 会把管理员密码写入
   App 私有目录（0600）供界面显示。请确认是否接受该设计。
7. **签名链接**：源码中的静态兜底清单签名和 `osc-update/latest*.json` 已改为 `REDACTED`，发布前必须重新生成；
   否则更新兜底/静态清单下载会失败。
8. **生成的安装器文件**：`osc-desktop/installer/*.wxs` 是历史生成文件，含 `[workspace]` / `[source-root]` 占位符。建议公开仓库
   只保留生成脚本和当前模板；本次因“只增不删”保留了它们并做了脱敏，并新增了 0.1.13–0.1.17 版本。`BootstrapTest.nsi` 等测试脚本同理。
9. **被排除但可能有用的内容**：`olfp-web/compat-dev/`、`osc-android/docs/verify/`、`_snapshots/`、`_netfx_unpack/`、
   `osc-desktop/tools/` 的截图测试脚本、`osc-update` 的 Frp 隧道辅助文件、`osc-android/docs/web-sync-*` 合并差异。如确认需要，提供脱敏后的版本再单独加入。
10. **`osc-web` README**：源 `olfp-web/README.md` 是双重编码乱码且含测试账号；目标用新写的 README 替代。
    请确认是否接受，或者提供一份修复后的源 README。
11. **版本/文档不一致**：例如 `osc-web` 的 ES5 已为 1.1.35、ES3 为 1.1.36，但 Android `assets/web` 仍是带 Android 差异的 ES5 1.1.34；桌面 README 标题仍提到 0.1.11，
    而源码版本为 0.1.17；Android 文档中部分 versionCode 示例仍是旧值。发布前需要统一。
12. **仓库拆分方式**：如果这些子目录以后各自成为独立 Git 仓库，请把顶层 `LICENSE`、`NOTICE` 复制到各子仓库，
    并补充各自的 `.gitignore`/同步流程。
13. **`.git` 历史**：源 `olfp-web/.git` 历史仍按规则排除；目标 `.git/` 是项目所有者初始化的仓库，本次未提交、未推送。如果开源需要保留源提交历史，需另行迁移。
14. **`共享 APK` 和 `_snapshots`**：按“安装包不进源码仓库”排除；如果某个二进制被判定为必须保留，请明确指定。
15. **更新清单数据未完全联动**：`osc-update/versioncodes.json` 和 `notes.json` 仍停在 0.4.29，而 `latest.json` 已是 0.4.34 / versionCode 42；本次按源目录同步，未自行补写。`latest-linux.json` 当前为 0.1.13-1，与 Linux 包脚本默认版本一致。

## 4. 源目录只读偏差（2026-12-18，重要）

- 2026-12-18 没有对源目录的工作树文件执行写入、删除、重命名或覆盖；2026-12-21 增量刷新同样未写入或执行 git 命令。
- 但为确认 `olfp-web` 的已跟踪文件，本次执行了 `git ls-files` / `git status --short`。Git 在读取期间刷新了
  源目录的 `olfp-web/.git/index`（修改时间 2026-12-18 03:30:28）。这是 Git 的 stat 缓存，不是源码内容，
  也不在复制范围内；但它确实是源目录内唯一被写入的文件。
- 如果项目所有者要求连 `.git` 元数据也逐字节保持原样，请从备份恢复该 `index` 文件。本次没有对源 Git 元数据
  做进一步回滚或写操作。

## 5. 结论

源码、脚本、清单和必要的 Web 资源已按组件整理到目标目录；敏感配置和大型产物没有直接进入仓库。
当前状态适合作为开源候选，但在公开发布前，至少需要先处理第 3 节的 1（Android 原生库）、3（OpenLFPanNext 许可）、
4（安装器许可）、5（默认口令）以及 7（签名链接）这几项。
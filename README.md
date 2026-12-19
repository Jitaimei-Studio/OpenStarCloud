# OpenStarCloud（Jitaimei Studio）

本目录是 OpenStarCloud 各组件在开源前的源码汇总，整理自现有开发目录。整理过程只做复制与脱敏，
没有修改源目录的工作树文件（Git 索引的偏差说明见 `docs/verification.md`），也没有执行 git push 或连接项目/部署服务器（仅访问 gnu.org 取得 AGPL 许可证文本）。本目录本身没有初始化 Git 仓库。

## 组件

| 目录 | 原目录名 | 内容 | 构建 / 运行入口 |
| --- | --- | --- | --- |
| `osc-legacy/` | `osc-legacy` | Python 2.6/2.7 单文件兼容后端、ES5/ES3 前端、tests、testdata | `python2 osc_server.py` 或 `run.bat` |
| `osc-desktop/` | `osc-desktop` | Windows WPF 外壳（.NET Framework 4.0 / C# 5）、安装器脚本、Linux .deb 启动器、legacy C# 2.0 外壳、Web 资源 | `build.ps1`、`legacy/build.cmd`、`linux/build.ps1` |
| `osc-android/` | `osc-android` | Android App（Java）＋内嵌 OpenList Go 后端源码＋内嵌 Web 资源 | `tools/build.ps1` 或 `gradlew` |
| `osc-update/` | `osc-update` | Python 3 标准库更新检查服务、版本清单、发布脚本 | `python3 server.py` |
| `osc-web/` | `olfp-web` | 静态 ES5/ES3 前端，无构建步骤 | 任意静态文件服务器 |

`osc-web/` 使用产品名命名，原开发目录是 `olfp-web/`；README 中的目录说明与同步清单会使用这个对应关系。

## 源码中的版本常量

- Android：`versionName 0.4.29` / `versionCode 37`（`osc-android/app/build.gradle`）
- 桌面版：`0.1.12` / `112`（`osc-desktop/src/AppInfo.cs`）
- 桌面 legacy：`0.3.0` / `300`（`osc-desktop/legacy/src/GeneratedVersion.cs`）
- legacy 后端：`VERSION = v0.1.0-legacy`、`APP_VERSION = v4.2.10-osc-legacy`（`osc-legacy/osc_server.py`）
- 前端：ES5 `APP_VERSION = 1.1.34`、ES3 `OSC_VERSION = 1.1.36`（`osc-web/app.js`、`osc-web/compat/compat.js`）

## 构建与运行要点

- `osc-legacy`：只支持 Python 2.6/2.7，仅标准库；详见 `osc-legacy/README.md`。
- `osc-desktop`：主程序需要 .NET Framework 4.0 的 `csc.exe` 和 Python 3（`tools/pack_web.py` 需要 Pillow）；
  OpenList 后端二进制、安装器工具链（7-Zip/NSIS/WiX/Inno Setup）和 legacy 运行时依赖没有随源码提交；legacy 后端的 Python 源码可从 `osc-legacy/` 取用（不要带入其 `config.json`）。
  详见 `osc-desktop/README.md`、`osc-desktop/linux/README.md`。
- `osc-android`：需要 JDK 17、Go、Android SDK 34 / build-tools 34.0.0；`go.mod` 当前声明
  `go 1.26.4` / `toolchain go1.27.3`。`tools/build.ps1` 会从 `backend/` 交叉编译
  `libopenlist.so`。`jniLibs/` 下的预编译库没有提交；其中 `libmutool.so` 在本源码树中没有对应构建源码，
  构建 APK 前必须另行提供。
- `osc-update`：Python 3 标准库；清单里的签名下载链接已脱敏，部署前需要重新生成。
- `osc-web`：没有构建步骤；`test_server.py` 需要 Python 3 和一个可用的 OpenList 上游服务。

## 许可与声明

- 本仓库以 **GNU AGPL-3.0** 发布，完整文本见 `LICENSE`。
- 第三方组件、上游项目与许可说明见 `NOTICE`。
- 源目录中的安装器许可文本仍使用旧的“现状提供”措辞，尚未替换为 AGPL 声明；发布前需要项目所有者确认并更新。

## 安全与发布前检查

- 原始 `config.json`（含管理员密码/令牌密钥）没有复制；`osc-legacy/config.example.json` 的账号、密码、
  `token_secret` 字段均为空。
- 真实测试/SSH 密码、SSH hostkey、Frp 凭据、内网 IP、本机绝对路径和签名下载链接均已剔除、脱敏或替换为占位符。
- 默认管理员口令在源码中仍是弱口令（桌面/Android 为 `admin / 123`，legacy 为 `admin / admin123`），
  本次没有改变代码行为。发布前请决定是否强制首次登录改密。
- 详细命中与处理见 `docs/sensitive-scan.md`，尚未完成的事项见 `docs/verification.md`。

## 文档

- [`docs/source-inventory.md`](docs/source-inventory.md)：源目录盘点、复制与排除清单
- [`docs/sensitive-scan.md`](docs/sensitive-scan.md)：敏感信息扫描与处理记录
- [`docs/update-checklist.md`](docs/update-checklist.md)：新版本同步清单
- [`docs/verification.md`](docs/verification.md)：已做/未做的验证，以及需要项目所有者确认的事项

> 如果以后把各子目录拆成独立仓库，请将顶层的 `LICENSE` 和 `NOTICE` 一并复制到每个子仓库根目录。
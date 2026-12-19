# OpenStarCloud · Android

OpenStarCloud = OpenList 后端（Go）+ 自研 ES5 前端的 Android 单 APK。
App 内置后端可执行文件与前端资源，启动后在手机本地监听 **9178**，
局域网设备用浏览器访问 `http://<手机IP>:9178`。

## 0.4.19 产物（单 APK）

| 项目 | 值 |
|---|---|
| 文件 | `OpenStarCloud-0.4.19-android.apk` |
| 大小 | 85.37 MB（89,513,380 B） |
| 包名 | `com.openstarcloud.app` |
| 版本 | versionCode 27 / versionName 0.4.19 |
| minSdk / targetSdk | 21 / 34 |
| ABI | arm64-v8a + armeabi-v7a（同一个包） |
| 签名 | debug，v1 + v2 通过 |

- `aapt2 dump badging`：`native-code: 'arm64-v8a' 'armeabi-v7a'`
- SHA256：`B79A39BA707E552F933C89950746DD18A5A1FC75935659886F57E8831CF6DCE6`
- 发布目录：`<release-directory>\`（0.2.3~0.4.24 旧版本保留）

更新服务：`https://oscupdate.jitaimei.top/api/latest`，失败自动降级 `http://`（发布流程见
`osc-update/README.md`）。

## 0.4.x 变化

- **停做 full/GeckoView**：只保留系统 WebView lite。
- **单 APK**：去掉 ABI splits，两个 `libopenlist.so` 同时打入。
- **设置页**（主界面右上角 ⚙）：
  - 外观：跟随系统 / 深色 / 浅色（App 外壳 + Web 主题注入）
  - 存储位置：本机 / SD 卡（默认 SD 优先，切换不搬文件，旧存储自动禁用）
  - 打开存储目录、重新扫描、查看日志、重启后端
  - SAF 添加存储目录（有全盘权限时真实路径挂载；无权限提示去授权）
  - 显示 IP:9178 + 二维码
- **权限**：每次启动检查；Android 6–10 请求 READ/WRITE，11+ 引导 MANAGE；拒绝降级 app-specific。
- **下载**：DownloadManager 接管，`/d/` 不白页，文件名解析 + 通知栏。
- **预览策略（0.4.0）**：保留图片/文本/Markdown/代码/音视频/压缩包/PDF 标准（pdf.js）；
  Office 统一“移动端不支持在线预览”+下载+“用其他应用打开”；关闭图片模式、Office 转 PDF、HTML。
  通过 `android-overrides.js`（UA `OpenStarCloudAndroid`）生效，网页端不受影响。
- **上传（0.4.1）**：`<input type=file>` 走 `onShowFileChooser`；≥64MB 自动 4MB 分片到
  `/api/fs/multipart/*`，后端磁盘环形缓冲 + 流式落盘；中断提示“上传中断，服务可能已重启”；
  后端进程退出自动重启一次。
- **更新双协议（0.4.4）**：检查更新先 HTTPS，失败自动 HTTP；下载地址同样降级；
  设置页显示最近协议。`latest/latest.apk` 覆盖为 0.4.4。
- **公告（0.4.2）**：安卓默认改为手机版四段；旧网页五段/上游英文只在 marker 未写时迁移一次，
  0.4.1 安卓五段补一次；用户自定义永不覆盖。网页端不动。
- **站点名（0.4.0）**：默认 `欢迎来到 OpenStarCloud`，旧库 `OpenList` 一次性迁移
  （`site_title_migrated`），用户改名后永不再覆盖；`<title>`/顶栏品牌跟随。

- **更新（0.4.3）**：新增「检查更新」——启动时自动检查、`AlarmManager` 每 24 小时检查、
  设置页「关于与更新 → 检查更新」手动检查；比对 `versionCode`，有新版本弹窗展示更新说明，
  确认后 `DownloadManager` 下载 → sha256 校验 → `FileProvider` 拉起安装器，
  Android 8+ 未授权时引导开启「安装未知应用」。实现见 `UpdateChecker.java`。

- **打开存储目录（0.3.1）**：FileProvider `resource/folder` → 系统文件应用 DocumentsProvider → 文件选择器 → 路径弹窗+复制；不再直接报“没有文件查看器”。
- 保留：用户目录只放用户文件（data/web/logs 在私有空间）、游客 5376、公告一次性迁移、
  默认 admin/123、新图标。

## 快速构建

```powershell
$env:JAVA_HOME='C:\Program Files\Java\jdk-17'
$env:ANDROID_HOME='C:\Android'
.\tools\build.ps1 -Clean
# 产物：app/build/outputs/apk/debug/OpenStarCloud-0.4.19-android.apk
```

## 文档与证据

- 完整说明/手动验证/坑：[docs/android.md](docs/android.md)
- 接口与单测证据：`docs/verify/`
  - `v030-storage-switch.json`（切换后仅一个启用 `/`）
  - `v040-preview-android.json` / `v040-site-title.json`（0.4.0）
  - `v041-upload-memory.json` / `v041-upload-fixes.json`（0.4.1）
  - `v042-announcement.json`（0.4.2）
  - `v044-update-urls.json`（0.4.4）
  - `v045-update-urls.json`（0.4.5）
  - `v046-keepalive.json`（0.4.6）
  - `v047-web-sync.json`（0.4.7）
  - `v048-update-flow.json`（0.4.8）
  - `v049-preview.json`（0.4.9）
  - `v0410-language.json`（0.4.10）
  - `v0411-web-lang.json`（0.4.11）
  - `v0412-notes-compat.json`（0.4.12）
  - `v0413-open-folder.json`（0.4.13）
  - `v0414-open-folder.json`（0.4.14）
  - `v0416-16k-pdf-open.json`（0.4.16）
  - `v0417-pie-ssl-scroll.json`（0.4.17）
  - `v0418-startup-scroll.json`（0.4.18）
  - `v0419-api21-lint.json`（0.4.19）
  - `v0421-armv7-ndk21.json`（0.4.21）
  - `v0422-native-only.json`（0.4.22）
  - `v0423-native-dir.json`（0.4.23）
  - `v0424-dynamic-pie.json`（0.4.24）
  - `v0425-16k-saf.json`（0.4.25）
  - `v040-publish-fs-list.json`（5246 列出 0.3.1 APK）
  - `v030-publish-fs-list.json`（5246 列出发布 APK）
  - `badging-OpenStarCloud-0.4.0-android.txt`、`apksigner-*.txt`、`ziplist-*.txt`
- 截图：`docs/screenshots/`（web-v030-dark.png、web-v023-userdir.png、web-v022-guest.png 等）

## 已知限制

没有真机/adb，且本机无硬件虚拟化；权限弹窗、SD 实际路径、SAF、DownloadManager 需真机按
docs/android.md 第 9 节验证。默认密码 `123` 很弱。SAF tree URI 只有在 MANAGE 时才能转真实路径；
Android 11+ 无 MANAGE 时 SD 根不可写会退回 SD 的 app-specific 目录。

# OpenStarCloud Android（0.4.29）

> 构建时间：2026-12-09
> 构建机：Windows 11 + JDK 17 + Go 1.23（toolchain 1.27.3）+ Android SDK 34 / build-tools 34.0.0
> 产物：**单个 APK** `OpenStarCloud-0.4.29-android.apk`（arm64-v8a + armeabi-v7a 同在包内）
> 说明：0.3.0 起**停做 full/GeckoView 版本**，只保留系统 WebView；不再按 ABI 拆包。

---

## 1. 产物

| 项目 | 值 |
|---|---|
| 文件 | `app/build/outputs/apk/debug/OpenStarCloud-0.4.29-android.apk` |
| 大小 | 89,554,685 B |
| 包名 | `com.openstarcloud.app` |
| versionCode / versionName | 37 / `0.4.29` |
| minSdk / targetSdk | 21 / 34 |
| ABI | `arm64-v8a` + `armeabi-v7a`（系统安装时自动选） |
| 签名 | Android debug，v1 + v2 均通过 |

`aapt2 dump badging` 关键行：

```
package: name='com.openstarcloud.app' versionCode='27' versionName='0.4.19'
sdkVersion:'21'
targetSdkVersion:'34'
native-code: 'arm64-v8a' 'armeabi-v7a'
```

包内原生库：

```
lib/arm64-v8a/libopenlist.so    102,498,598 B
lib/armeabi-v7a/libopenlist.so   95,748,256 B
```

发布目录（固定流程）：`<release-directory>\OpenStarCloud-0.4.29-android.apk`
（旧版本保留；已用 5246 `/api/fs/list` 验证可列出）。

SHA256：`5F4A4584BFFF7757058B87C4A7059EBEFA28C0BC83D8818704E4218AAA8AE068`

---

## 2. 0.4.0 变更摘要

1. **停做 full**：移除 GeckoView 依赖、full flavor、`src/full`、maven.mozilla.org 仓库、`geckoviewVersion`。
2. **单 APK**：去掉 ABI splits，`jniLibs/arm64-v8a` 与 `jniLibs/armeabi-v7a` 同时打入一个包。
3. **设置页**（主界面右上角 ⚙）：外观、存储位置、存储操作、访问地址 + 二维码。
4. **SD 卡优先**：有可移除卡默认用 `<SD 卡>/OpenStarCloud`；否则 `/storage/emulated/0/OpenStarCloud`。
5. **权限每次启动检查**：Android 6–10 请求 READ/WRITE；11+ 引导 MANAGE_EXTERNAL_STORAGE；拒绝则降级 app-specific。
6. **下载接管**（0.2.4）：`Downloader` + `DownloadNaming` + DownloadManager，`/d/` 不再白页。
7. 0.2.3 能力保留：用户目录只放用户文件、data/web/logs 在 App 私有空间、游客 5376、公告一次性迁移、默认 admin/123、图标。

---

## 3. 工具链（从零安装）

```powershell
# cmdline-tools
curl.exe -L -o C:\Android\dl\cmdline-tools.zip `
  https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip
Expand-Archive C:\Android\dl\cmdline-tools.zip -DestinationPath C:\Android\dl\ct -Force
Move-Item C:\Android\dl\ct\cmdline-tools C:\Android\cmdline-tools\latest

$env:JAVA_HOME='C:\Program Files\Java\jdk-17'
$env:ANDROID_HOME='C:\Android'; $env:ANDROID_SDK_ROOT='C:\Android'
(1..50 | % {'y'}) | & C:\Android\cmdline-tools\latest\bin\sdkmanager.bat --sdk_root=C:\Android --licenses
(1..50 | % {'y'}) | & C:\Android\cmdline-tools\latest\bin\sdkmanager.bat --sdk_root=C:\Android `
  "platform-tools" "platforms;android-34" "build-tools;34.0.0"
```

- `JAVA_HOME` 不能从 `javapath\java.exe` 推，必须用 `java -XshowSettings:properties` 得到的 `java.home`。
- Gradle 8.7 wrapper（腾讯镜像 `https://mirrors.cloud.tencent.com/gradle/gradle-8.7-bin.zip`）；
  `services.gradle.org` 的 307 会让 wrapper 校验失败。
- `maven.google.com` 在本机不可达，仓库用阿里云 google + `dl.google.com/dl/android/maven2`。

---

## 4. 构建

```powershell
$env:JAVA_HOME='C:\Program Files\Java\jdk-17'
$env:ANDROID_HOME='C:\Android'
cd [workspace]\osc_android
.\tools\build.ps1 -Clean       # 先编 arm64/armv7 后端，再 assembleDebug
# 或手动：
.\gradlew.bat --no-daemon assembleDebug
```

APK 命名由 `app/build.gradle` 固定：

```groovy
android.applicationVariants.all { variant ->
    variant.outputs.all { output ->
        output.outputFileName = "OpenStarCloud-${variant.versionName}-android.apk"
    }
}
```

---

## 5. 后端（OpenList v4.2.10 fork）

源码：`backend/`（从项目 `openstarc/backend` 复制，`go.mod` 仍为 `github.com/OpenListTeam/OpenList/v4`）。

编译：

```powershell
$env:CGO_ENABLED='0'; $env:GOFLAGS='-buildvcs=false'
$env:GOOS='android'; $env:GOARCH='arm64'
go build -trimpath -ldflags "-s -w" -o out/openlist-arm64 .
$env:GOOS='linux'; $env:GOARCH='arm'; $env:GOARM='7'
go build -trimpath -ldflags "-s -w" -o out/openlist-arm .
```

坑：`GOOS=android GOARCH=arm` 需要 cgo 外部链接，纯 Go 用 `linux/arm` 等价。

本 fork 的后端改动：

1. **静态托管**：`server/static/static.go` 的 `noRoute` 优先返回 `dist_dir` 里真实存在的文件
   （上游只托管 `/assets /images /streamer /static`，根目录 app.js 会 404/回 index）。
   用 `path.Clean` + `fs.ValidPath` + `http.ServeContent`。
2. **游客只读**：`guest_permission=5376`（bit8 256 + bit10 1024 + bit12 4096）、
   `guest_disabled=false`、`allow_ldap=true`；App 每次启动 `GuestPolicy.ensure()` 调
   `/api/admin/user/list` + `/api/admin/user/update` 幂等校准（重试 3 次，role=GUEST=1）。
3. **管理员密码镜像**：App 通过 `OPENLIST_ADMIN_PASSWORD` 创建 admin，后端在创建/改密时
   把明文写入 `OPENLIST_ADMIN_PASSWORD_FILE`（App 私有目录 0600），供主界面展示；不写日志。
4. **公告一次性迁移**：setting 表内部键 `announcement_migrated`。
   - 首次启动：若 marker≠1 且 announcement 等于上游英文默认 → 改成五段；
   - 写 marker=1，日志 `[announce] migrated once`（只出现一次）；
   - 之后无论用户改成“自定义测试”、清空、甚至改回旧英文，都不再迁移。

---

## 6. 前端资源

来源 `olfp_front`，打进 `app/src/main/assets/web/`：

```
index.html / app.js / admin.js / style.css
compat/（22 个 HTML）
vendor/pdfjs/
assets/icons/（favicon 32/64/192、apple-touch 180、osc-icon 64/192/512、favicon.ico）
osc-login.html（本地 token/主题注入）
```

- 图标：`tools/apply_icons.py` 从 `assets/osc-icon.jpg` 生成；顶栏、favicon、compat 页面均已替换；
  后端默认 `logo/favicon` 也指向本地 `/assets/icons/...`。
- 公告：`white-space: pre-wrap` 保留五段；初始 `expandAnnouncement(true)` 默认展开、可收起。
- 主题：`osc-login.html` 解析 URL fragment 的 `theme=dark|light`，写入
  `localStorage.openstarcloud_theme`，跳转前生效。

---

## 7. App 实现

### 7.1 存储目录

- **用户目录**（storage mount `/` 的 root）：
  - 有 SD：`<SD 卡根>/OpenStarCloud`（从 `getExternalFilesDirs(null)[1]` 的
    `.../Android/data/<pkg>/files` 反推 `/storage/XXXX-XXXX`）；
  - 无 SD：`/storage/emulated/0/OpenStarCloud`；
  - 没有 MANAGE/WRITE 时依次退到 SD 上的 app-specific、本机 app-specific。
  - 纯逻辑 `StoragePaths.volumeRoot/selectRoot`，默认模式 `StoragePrefs` 首次自动选 SD，不问用户。
- **私有工作目录**（0.2.3 起）：
  - `<filesDir>/backend-data`（`server --data`，config/db/temp）
  - `<filesDir>/web`（`dist_dir`）
  - `<filesDir>/logs`
  - `InternalDirs.migrateLegacy()` 在启动后端前把旧版用户目录里的 data/web/logs 复制过来再删除；
    只识别内部特征文件，用户文件不动。`Config.ensure()` 强制改写旧 config 的路径。
- 主界面显示“用户目录 / 内部数据”两条路径。

### 7.2 权限（每次启动检查）

- `PermissionHelper`：
  - **API 23–29**：`READ/WRITE_EXTERNAL_STORAGE` 缺失 → `requestPermissions(REQ_LEGACY=4001)`；
  - **API 30+**：`Environment.isExternalStorageManager()` 缺失 → 主界面“授予存储权限”按钮/
    设置页“授予所有文件访问权限”，跳系统设置；
  - **被拒绝**：`StoragePrefs.resolveRoot` 自动降级 app-specific，Toast 提示；
  - Android 5（21/22）安装即授权。
- 授权 MANAGE 后 `MainActivity.applyAllFilesRootAndRestart()` 会切换到新用户目录
  （旧 `/` 存储禁用）并重启后端。

### 7.3 设置页（`SettingsActivity`，右上角 ⚙）

- **外观**：跟随系统 / 深色 / 浅色（`ThemePrefs`）；App 外壳颜色随主题重建，
  Web 通过 `osc-login.html#theme=dark|light` 注入。
- **存储位置**：本机 / SD 单选项 + 当前路径；切换时确认弹窗，`StorageBootstrap.switchRoot()`：
  - 旧 `mount=/` 更新为 `/__osc_old_<id>_<ts>` 且 `disabled=true`；
  - 新建 `mount=/` 指向新目录；
  - 不搬用户文件，提示“原目录文件需手动移动”。
- **存储操作**：打开存储目录、重新扫描（`/api/admin/storage/load_all`）、查看日志、
  重启后端（确认弹窗后 stop/start 服务）。

  **“打开存储目录”逐级降级（0.3.1 修复 MIUI 无反应/FileUriExposed）：**

  1. `FileProvider.getUriForFile(ctx, "<pkg>.fileprovider", root)` +
     `ACTION_VIEW` + `setDataAndType(uri, "resource/folder")` +
     `FLAG_GRANT_READ_URI_PERMISSION`；`queryIntentActivities` 有 resolver 才启动。
     Manifest 已声明 `androidx.core.content.FileProvider`，
     `res/xml/file_paths.xml` 含 `external-path / external-files-path / files-path / root-path(storage/)`
     （root-path 用于 `/storage/XXXX-XXXX/OpenStarCloud` 的 SD 根目录）。
  2. resolver 不支持 `resource/folder` 时：`DocumentsContract.buildDocumentUri(
     "com.android.externalstorage.documents", "<primary:…|XXXX-XXXX:…>")` +
     `ACTION_VIEW` + `vnd.android.document/directory`，打开系统“文件”应用定位目录。
  3. 再失败：`ACTION_OPEN_DOCUMENT`（`*/*`）打开系统文件选择器，Toast 提示进入的路径；
     若也不可用再试 `ACTION_OPEN_DOCUMENT_TREE`。
  4. 全部失败：弹窗显示真实路径，提供“复制路径”按钮（不再直接抛“没有文件查看器”）。

  每一级都先 `queryIntentActivities` 探测并 try/catch；某级 ActivityNotFound 自动进入下一级。
- **添加存储目录**：SAF `ACTION_OPEN_DOCUMENT_TREE` 选择目录；
  - 有 MANAGE：tree URI 转真实路径 `/storage/...`，弹窗选挂载点（默认 `/`，占用则 `/<目录名>`），
    `StorageBootstrap.addExtraStorage()`；
  - 无 MANAGE：提示“需要全盘访问权限才能挂载该目录”+ 去授权按钮。
- **访问地址**：显示 `http://IP:9178` + ZXing 生成二维码。

### 7.4 下载（0.2.4）

- lite：`WebUiActivity.onCreate` → `WebView.setDownloadListener` → `Downloader.handle`；
  `WebViewClient.shouldOverrideUrlLoading` 两个重载对 `/d/` 直接入队并 `return true`（不白页）。
- `Downloader.enqueue`：DownloadManager，`setDestinationInExternalPublicDir(DOWNLOADS, name)`，
  通知栏可见；本机 URL 带 `Authorization` token + UA；Toast“已开始下载”。
- 文件名：`DownloadNaming`（RFC5987/quoted Content-Disposition、URL decode、fallback
  `openstarc-<时间戳>`、非法字符替换、重名 `-1/-2`）。
- Android 6–9 下载时若 WRITE 权限缺失会再请求（`REQ_WRITE_STORAGE=2001`）。

### 7.5 其他保留能力

- 游客只读 5376，`GuestPolicy` 每次启动 API 校准。
- 默认 admin/123，密码镜像到 `files/osc_admin_password`（0600），主界面打码显示。
- 公告只在网页显示，App 不请求/不渲染。
- 通知前台服务 + WakeLock + 9178。

---

### 7.6 与网页版的预览差异（0.4.0）

安卓版不实现服务端转换，靠构建期开关 `assets/web/android-overrides.js`：
App WebView 的 UA 追加 `OpenStarCloudAndroid/0.4.0` → 该脚本设置
`window.OSC_ANDROID=true`；普通浏览器不命中，网页端逻辑不变。

**保留（纯前端）**

| 类型 | 实现 |
|---|---|
| 图片 | `<img>` + 缩放/拖动，原有 canvas 降采样 |
| 文本 / Markdown / 代码 | 原 `requestTextLimited` + markdown 渲染 |
| 音频 / 视频 | 原 `<audio>/<video>` |
| 压缩包 | 原目录浏览 + 包内文本/图片预览 |
| PDF 标准模式 | 内置 `vendor/pdfjs/pdf.min.js` + `pdf.worker.min.js`，canvas 渲染；失败给下载卡片 |

**砍掉（Android 下）**

| 类型 | 行为 |
|---|---|
| Office（doc/docx/rtf/odt/xls/xlsx/ods/ppt/pptx/odp） | 显示“移动端不支持 Office 在线预览”+ 下载 + “用其他应用打开”（WebView bridge → FileProvider/ACTION_VIEW，MIME 按扩展名） |
| 图片模式 `/api/preview/page` | 图片模式菜单隐藏；`createImagePdfPreview` 在 Android 直接返回下载卡片；不再请求接口 |
| Office 转 PDF `/api/preview/convert` | 不发起 XHR；不再有 404/501 噪音 |
| HTML | 显示“移动端不支持 HTML 在线预览”+ 下载 |

- PDF 图片模式入口：`showPreviewModeMenu` 在 Android 直接 return；
  `createImagePdfPreview` 首行 `if (IS_ANDROID) return androidPreviewFailure(...)`。
- Office 分支首行 `if (IS_ANDROID) { ... return wrap; }`，不会走到
  `/api/preview/convert`。
- 下载卡片按钮“用其他应用打开”仅在 `window.OSCAndroid` 存在时出现；
  `WebUiActivity.AndroidBridge.openWithOtherApp(fullPath,mime)` 用
  `FileProvider.getUriForFile(...)` + `ACTION_VIEW` + `FLAG_GRANT_READ_URI_PERMISSION`
  打开 WPS/Office。
- pdf.js 打包完整：`pdf.min.js`、`pdf.worker.min.js`；当前未配置 cMapUrl，
  不依赖 `cmaps/`（CJK 内嵌字体 PDF 由 pdf.js 内置字体处理；后续需要时再补 cmaps）。

### 7.7 上传修复（0.4.1）

**一、`<input type=file>` 无法唤起选择器**

调用链：

```
WebView <input type=file>
  → WebChromeClient.onShowFileChooser(WebView, ValueCallback<Uri[]>, FileChooserParams)
  → WebUiActivity.showFileChooser(callback, params)
  → ACTION_OPEN_DOCUMENT (+ CATEGORY_OPENABLE, accept MIME, EXTRA_ALLOW_MULTIPLE)
  → WebUiActivity.onActivityResult(REQ_FILE_CHOOSER=5001, ...)
  → filePathCallback.onReceiveValue(Uri[] results)  // 取消/失败传 null
```

- `accept`：`params.getAcceptTypes()` 非空时设 `Intent.type`（单个）或
  `EXTRA_MIME_TYPES`（多个）；空则 `*/*`。
- 多选：`params.getMode()==MODE_OPEN_MULTIPLE` 时 `EXTRA_ALLOW_MULTIPLE=true`，
  `onActivityResult` 从 `ClipData` 取全部 URI。
- 取消：`filePathCallback.onReceiveValue(null)` 并清空，保证下次点击还能拉起。
- 不依赖相机；需要拍照时由系统文件选择器/WPS 侧处理。

**二、大文件上传卡死/服务不可访问**

| 层 | 0.4.1 行为 |
|---|---|
| 前端 | `uploadSingle` 检测 `file.size >= 64MB` → `uploadMultipart`，按 4MB 分片调 `/api/fs/multipart/init`、`/chunk`、`/complete`；每次只 `file.slice()` 一片，不再 `xhr.send(整个 File)` |
| 后端 | 复用 `internal/multipart` 磁盘环形缓冲；`MultipartInit/Chunk/Complete` 逐片写盘，complete 后由 Local 驱动 `io.Copy` 流式落盘，不使用 `io.ReadAll` |
| 小文件 | `<64MB` 仍走 `/api/fs/put`（`FsStream` 直接用 `c.Request.Body` 流式 `io.Copy`）或 `<8MB` `/api/fs/form`（Gin `FormFile` 仅把 multipart 落临时文件，不整体进内存） |
| 日志 | 后端 size≥64MB 打印 `[upload] stream mode size=... path=...` |
| 错误提示 | 前端 `onerror/ontimeout/status 0` 统一显示“上传中断，服务可能已重启，请刷新页面重试。” |
| 自动恢复 | `BackendService.startMonitor` 检测进程退出；第一次退出自动 `startBackend()` 一次，通知文案“后端异常退出，正在自动重启…”；再次退出进入 ERROR/停止 |

**101MB 实测（Windows Go 后端）**：

- 文件 105,906,176 B，26 个 4MB 分片，`complete` 200，落盘大小一致；
- 进程 WorkingSet：baseline 60,821,504 B → peak 60,837,888 B → after 60,837,888 B；
- 服务全程存活，无 8% 卡死；日志 `[upload] stream mode size=105906176 path=/big4.bin`。

### 7.8 检查更新三源降级（0.4.5）

URL 顺序固定为：

1. `https://oscupdate.jitaimei.top/api/latest`
2. `http://oscupdate.jitaimei.top/api/latest`
3. 网盘静态清单（core3 不可用兜底）：
   `https://star.jitaimei.top/p/.../latest/latest.json?sign=OcRS03...`

三条都失败才提示检查失败；`lastProtocol` 记录成功来源：
`HTTPS` / `HTTP（HTTPS 失败后降级）` / `Star 静态清单` / `不可用`。
设置页显示“更新服务 / 备用 / 兜底 / 最近检查协议”。

下载地址：

- 以接口返回的 `downloadUrl` 为准；
- 仅对 **非 star** 的 `https://` 地址做 `https→http` 降级；
- star 的 `https://star.jitaimei.top/...latest.apk` 保持 HTTPS，不降级；
- 静态清单的 `downloadUrl` 带 `&v=0.4.5-15ec7e` 缓存穿透，避免 Edge 继续返回旧 APK。

`AndroidManifest.xml` 的 `android:usesCleartextTraffic="true"` 已确认生效。
版本：0.4.5 / versionCode 14。

### 7.9 后台保活与后台性能（0.4.6）

**前台服务 / 通知**

- 服务类型 `dataSync|specialUse`；API 29+ `startForeground(..., FOREGROUND_SERVICE_TYPE_DATA_SYNC)`。
- 通知 `setOngoing(true)`，不可滑动清除；文案带 `http://IP:9178` 与“点按恢复”。

**电池优化白名单**

- 首次启动 `BatteryHelper.promptOnce()` 弹一次；设置页“后台保活”可重新打开。
- 文案明确“把省电策略设为【无限制】/【允许后台活动】”，按厂商给路径：
  - MIUI：设置 → 应用设置 → 应用管理 → OpenStarCloud → 省电策略 → 无限制；同时打开自启动；
  - ColorOS：设置 → 电池 → 应用耗电管理 → OpenStarCloud → 允许后台运行；
  - HarmonyOS/EMUI：设置 → 电池 → 启动管理 → 手动管理，全部允许；
  - 原生 Android：设置 → 应用 → OpenStarCloud → 电池 → 不限制。
- “去设置”优先 `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`，失败回退应用详情；
  设置页用红点/绿点显示 `isIgnoringBatteryOptimizations` 当前状态。
- 拒绝时 Toast 提示可在设置页重新打开；首次只弹一次。

**15 分钟存活检查 / 自恢复**

- `AlarmScheduler` 每 15 分钟 `setExactAndAllowWhileIdle`；无 exact 权限时 `setAndAllowWhileIdle`。
- `BackendAliveReceiver` → `BackendService.ACTION_CHECK`：进程不在则 `restartFromWatchdog()`；
  `watchdogRestarts` 最多连续 3 次。
- `BootReceiver` 监听 `BOOT_COMPLETED`、`MY_PACKAGE_REPLACED`、`QUICKBOOT_POWERON`，开机/覆盖安装自动恢复。
- `onTaskRemoved` **不停止服务**，重新安排 Alarm；厂商 ROM 通知追加“开启自启动/后台运行”提示。

**后台性能**

- `WebUiActivity.onStop()`：`evaluateJavascript("window.__OSC_BG=true;")` + `WebView.onPause()`；
  `onResume()` 恢复 `onResume()` 并置 false。前端 `refreshCurrent` 在 `__OSC_BG` 时直接返回。
- `onTrimMemory(TRIM_MEMORY_COMPLETE)` 才 `clearCache(false)`。
- 后端环境 `GOMEMLIMIT=128MiB`。
- 厂商自启动入口：设置页“自启动/后台运行设置”，按 MIUI/EMUI/ColorOS 组件跳转，失败回退应用详情。

**用户在厂商 ROM 需要开的权限**

| ROM | 路径 |
|---|---|
| MIUI/HyperOS | 省电策略 → 无限制；自启动打开；后台弹出界面/锁屏显示按需 |
| ColorOS/realme UI | 电池 → 应用耗电管理 → 允许后台运行；自启动 |
| HarmonyOS/EMUI | 电池 → 启动管理 → 手动管理，全部允许 |

### 7.10 网页资源同步（0.4.7）

- `assets/web` 从 `[workspace]\olfp_front` 重新同步：
  `index.html / app.js / admin.js / style.css / vendor/ / compat/ / assets/`。
- **`compat/compat.js` 的 `OSC_VERSION = 1.1.27`**（App 内 `APP_VERSION=1.1.23`）。
- 保留 Android 专属：
  - `android-overrides.js` 与 `index.html` 的引入；
  - `IS_ANDROID`、Office/HTML 预览关闭、PDF 标准模式/图片模式禁用、PDF 12 秒下载兜底；
  - 64MB 分片上传、`__OSC_BG` 后台暂停、品牌 `#brand-title`；
  - `osc-login.html` 主题/token 注入。
- 新 compat 的目录级写权限、上传 HTML 响应、存储向导、底部登录/管理/退出等随 1.1.27 一起带入。
- APK 内 `assets/web/compat/compat.js` 已校验 OSC_VERSION=1.1.27。

### 7.11 更新安装权限前置（0.4.8）

**点击“立即更新” → 先检查安装权限**

```
startDownload(act, info)
  → canRequestPackageInstalls()
  → false: 记住 K_WAIT_DOWNLOAD / 版本 / URL / sha256 / size / 目标路径
           + 弹“需要允许安装未知应用才能完成更新”
           + ACTION_MANAGE_UNKNOWN_APP_SOURCES
  → 用户返回 → MainActivity/SettingsActivity.onResume()
           → UpdateChecker.onResume() → 已授权则 downloadNow()
```

- `K_PENDING_FILE` 在下载前记录目标路径，下载完成后指向实际文件。
- 下载目录固定 `getExternalFilesDir()/updates/`，文件名固定
  `OpenStarCloud-<version>-android.apk`（忽略接口 fileName）。
- 下载时 `ProgressDialog` 显示百分比，可点“取消” → `DownloadManager.remove(id)`。
- 下载完成校验 sha256；通过后 `FileProvider` + `ACTION_VIEW`
  (`application/vnd.android.package-archive`) 拉起系统安装器。
- 若下载完成时仍无权限：保存待安装路径，弹权限对话框；返回并授权后
  `onResume` 自动安装，不需要用户去文件管理找包。
- 安装器无处理器：对话框“打开安装包所在目录”，用 FileProvider
  `resource/folder` 打开 `updates/` 目录，失败显示真实路径。
- 完成后发通知“OpenStarCloud <version> 已下载 / 点按安装”；点击通知打开
  MainActivity，`onResume/onNewIntent` 复用同一安装逻辑。
- 不做静默安装，始终拉起系统安装器。

### 7.12 服务端 PDF 出图（0.4.9）

安卓 Go 后端已注册：

```
GET /api/preview/page?path=/x.pdf&page=1&w=900
```

- PDF：`op.GetStorageAndActualPath` 取文件；Local 驱动直接读绝对路径，
  其它驱动走 raw/临时文件；`mutool draw` 输出 PNG，再转 JPEG。
- 非 PDF：`501 {"code":501,"message":"only pdf"}`（Office 仍走前端下载卡片）。
- 缓存：私有 `data/temp/cache/pages`，24h TTL，500MB 上限，并发 2。
- `mutool` 查找顺序：`OPENSTARC_MUTOOL` → exeDir/tools/mutool → exeDir/mutool → PATH。

**mutool 打包**

- 使用 MuPDF 1.24.9 源码 + Android NDK r26b，静态 libc++，API 21 交叉编译。
- `jniLibs/arm64-v8a/libmutool.so` 7,346,560 B；
  `jniLibs/armeabi-v7a/libmutool.so` 5,127,524 B。
- `Mutool.ensure()` 返回 `nativeLibraryDir/libmutool.so` 并 chmod 700；
  `BackendService` 启动时设置 `OPENSTARC_MUTOOL`。
- 未使用 filesDir 解压，避免 Android 10+ W^X 禁止执行 app data 的问题；
  nativeLibraryDir 是系统允许执行的位置。

**Windows 验证**

- 同一份 Go 代码 + Windows `mutool.exe`：真实 PDF 请求返回
  `200 image/jpeg`，52,092 B；二次命中缓存。
- 非 PDF：501 `only pdf`。
- 缓存目录出现 `c42ad9b1a1120267b4e071cc6343aead.jpg`。

APK 体积：79,235,408 B → **86,442,193 B**（+7,206,785 B）。

### 7.13 中英双语（0.4.10）

设置页新增“语言 / Language”：

- 跟随系统 / 简体中文 / English；存 `SharedPreferences osc_settings.app_language`。
- `LanguagePrefs.isEnglish()`：明确选择优先；跟随系统看 `Locale`。
- 切换后 `SettingsActivity`/`MainActivity` 检测语言变化并 `recreate()`；重启保持。

App 文案：

- `I18n` 代码内字典 + 动态前缀替换；`tv()`/`button()`/`addButton()`/`addRadio()` 统一走 `I18n.tr`。
- 主界面：状态、启动/停止、打开界面、复制按钮、默认账号、路径、网络/引擎、Toast。
- 设置页：语言、外观、存储位置、存储操作、后台保活、访问地址、关于与更新；电池/自启动引导。
- 通知：`BackendService` 运行中/点按恢复/重启提示。
- 更新：标题、按钮、下载进度、权限提示、安装失败、通知“点按安装”。
- 更新接口返回的 `notes` 原样显示（中文在英文模式仍显示中文，不置空）。

WebView：

- `LocalAuth` 在 `osc-login.html#...&lang=en` 传语言；
  `osc-login.html` 写 `localStorage.openstarcloud_lang`。
- `osc-lang.js` 按 `window.__OSC_LANG` 翻译 DOM 文本/placeholder/title/aria-label，
  `MutationObserver` 覆盖动态渲染；默认公告四段提供英文版本。
- 顶栏、按钮、提示、About/Sign in、兼容模式/夜间/根目录等常见文案可切换；
  未命中的中文保持原样。

### 7.14 最新前端与语言联动（0.4.11）

- `assets/web` 同步 `olfp_front`：
  - ES5 `app.js` **APP_VERSION=1.1.31**
  - ES3 `compat/compat.js` **OSC_VERSION=1.1.32**，`compat/` **29 文件**（含 `driver-i18n.js`）
  - 新增 `labels.js`、最新 `index.html`、`admin.js`、`style.css`、`vendor/`、`assets/`。
- Android 契约不变：Office/HTML 下载卡片；PDF 标准模式 + `/api/preview/page`（mutool）；
  图片模式禁用；64MB 分片上传、`__OSC_BG` 保留。

**语言联动**

- App → Web：
  - `LocalAuth.buildStartUrl` 追加 `&lang=zh|en`；
  - `osc-login.html` 写 `localStorage.openstarcloud_lang`、`localStorage.osc_lang`
    与 cookie `osc_lang=zh|en`；
  - `labels.js` 使用 `osc_lang` 自动切换页面文案。
- Web → App：
  - 页脚“中文 / English”点击 `labels.js` 调
    `window.OSCAndroid.setLanguage('zh'|'en')`；
  - `WebUiActivity.AndroidBridge.setLanguage` 写 `LanguagePrefs`，
    下次回主界面 `onResume` 重建生效；同时写 localStorage/cookie 供页面使用。

**更新 notes 双语**

- `latest.json` 的 `notes` 改为 `{zh, en}` 数组；
- `UpdateChecker` 的 `notesFor(ctx)` 按 App 语言取对应项，英文模式不空。
- 旧字符串 notes 仍兼容。

### 7.15 更新说明兼容（0.4.12）

问题：`latest.json` 的 `notes` 被改为 `{zh,en}` 对象，0.4.9 客户端用
`arr.optString(i,"")` 读取，结果把对象原样显示成带转义的 JSON。

修复：

- `latest.json`：
  - `notes` 恢复为**纯中文字符串数组**；
  - 新增 `notesEn` 英文字符串数组；
  - `downloadUrl` 等旧字段保持字符串，不塞对象。
- 0.4.12 `UpdateChecker`：
  - 中文环境读 `notes`；
  - 英文环境优先读 `notesEn`，缺失时回退 `notes`；
  - 历史对象项只取 `.zh`（英文取 `.en`），绝不 `JSON.stringify`。
- 旧客户端 0.4.9：`notes` 是字符串数组，`optString` 直接得到正常中文条目。

### 7.16 MIUI「打开存储目录」（0.4.13）

线上问题：MIUI 有小米文件管理器和 MT，但 App 报“没有可打开该目录的文件管理器”。
根因是 Android 11+ 包可见性让 `queryIntentActivities` 返回空，被误判为无处理器。

修复：

- `AndroidManifest.xml` 增加 `<queries>`：
  - `ACTION_VIEW` + `resource/folder`
  - `ACTION_VIEW` + `vnd.android.document/directory`
  - `ACTION_VIEW` + `content` scheme
- 不再用 `queryIntentActivities` 判断；`startIfPossible` 直接 `startActivity`，
  只捕获 `ActivityNotFoundException` / `SecurityException`。
- 打开顺序：
  1. `DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:OpenStarCloud")`
     + `ACTION_VIEW` + `vnd.android.document/directory`（再试 `resource/folder`）；
  2. FileProvider 目录 URI + `resource/folder`；
  3. `ACTION_OPEN_DOCUMENT_TREE` + `DocumentsContract.EXTRA_INITIAL_URI`；
  4. 最后显示真实路径 + 复制路径。
- 目标目录 `primary:OpenStarCloud` 由 `documentId(root)` 生成；SD 卡为 `XXXX-XXXX:路径`。

### 7.17 打开目录收紧 + 多存储选择（0.4.14）

问题：`content://` + `resource/folder` 没有文件管理器匹配时，系统列出 WPS、网盘、
APK 安装助手等所有能处理 content 的应用。

修复：

- 不再发送 `content://` + `resource/folder`；只发送目录 MIME：
  `vnd.android.document/directory`。
- 打开顺序：
  1. `DocumentsContract.buildDocumentUri("com.android.externalstorage.documents",
     "primary:OpenStarCloud")` + `ACTION_VIEW`；
     先 `setPackage("com.android.documentsui")` 试一次，失败去掉 package 重试；
  2. `DocumentsContract.buildRootUri(...)` + `ACTION_VIEW`；
  3. `ACTION_OPEN_DOCUMENT_TREE` + `DocumentsContract.EXTRA_INITIAL_URI`；
  4. 路径 fallback（复制）。
- `startActivity` 前不再 `queryIntentActivities` 预判；只 catch
  `ActivityNotFoundException` / `SecurityException`。

**多存储先选目录**

- 点「打开存储目录」先请求
  `GET /api/admin/storage/list?page=1&per_page=100`；
- 过滤 `driver == Local` 且 `disabled == false`；
- 从 `addition` 的 `root_folder_path` 取真实路径，`mount_path` 作挂载标签；
- 多于一个：App 自己的底部弹窗列出“挂载路径 + 真实路径”；
- 只有一个：直接打开；
- 列表为空/全部禁用/请求失败：打开默认 `currentRoot()`。

### 7.18 Android 15+ 16 KB 页对齐（0.4.16）

- Go 后端 arm64 / armv7 使用 external link：
  `-linkmode external -extldflags '-Wl,-z,max-page-size=16384'`。
  - armv7 额外使用 `osusergo,netgo`，并用空 `libpthread.a` 与 `-llog` 解决
    Android 21 无 `libpthread` / log 符号问题。
- mutool 的 NDK 链接增加 `-Wl,-z,max-page-size=16384`。
- 验证：
  - `zipalign -c -P 16 -v 4`：**Verification succesful**；
  - 两 ABI 的 `libopenlist.so` / `libmutool.so` LOAD Align 均为 **0x4000**。

### 7.19 打开目录日志与 App 内兜底（0.4.16）

- 打开顺序只使用目录 MIME：
  1. DocumentsProvider document URI `primary:OpenStarCloud` + `vnd.android.document/directory`
     （先 DocumentsUI 包，失败去包名）；
  2. DocumentsProvider root URI；
  3. `inode/directory`；
  4. `application/x-directory`；
  5. **App 内 `LocalBrowserActivity` 文件列表**（不依赖系统文件管理器）；
  6. 最后才 SAF 选择器，标题“打开哪个目录”。
- 每一步写入 `openDir: step=N ... err=...` 日志到
  `SharedPreferences osc_settings.open_dir_log`，设置页“最近错误”卡片显示。
- 不再发送 `content://` + `resource/folder`。

### 7.20 PDF 服务端渲染兜底（0.4.16）

- Android 上不再整体禁用 PDF 自动兜底；只保留“手动切换图片模式”入口禁用。
- `createImagePdfPreview` 不再因 `IS_ANDROID` 直接失败，改为调用
  `/api/preview/page?path=&page=&w=`，UI 名称“服务端渲染”。
- pdf.js 失败 / `probePdfCapability` 不通过 / WebView Chrome < 77：
  自动服务端渲染。
- `loadPage` 用 XHR 取 JPEG，失败卡片显示：
  - 请求 URL
  - HTTP 状态码 / 网络/超时/图片解码错误
  - 重试按钮 + 下载卡片
- 本地 pdf.js：
  `assets/web/vendor/pdfjs/pdf.min.js` 与 `pdf.worker.min.js` 均在包内，
  `workerSrc` 指向本地 `vendor/pdfjs/pdf.worker.min.js?v=1.0.45`，无 CDN。

### 7.21 Android 5 PIE / 更新 TLS / 滚动（0.4.17）

**PIE**

- 外部链接同时加 `-pie`：
  `-extldflags '-pie -Wl,-z,max-page-size=16384'`；
  armv7 同样加 `-pie`，并保留 `-Llibpthread.a -llog`。
- `llvm-readelf -h` 两 ABI 均为 `DYN (Shared object file)`；
  LOAD Align 均 `0x4000`；`zipalign -c -P 16` 通过。
- Go 仍为 `GOOS=android/linux GOARCH=arm GOARM=7`（armv7）。

**更新 TLS**

- 仅 `oscupdate.jitaimei.top` / `star.jitaimei.top` 使用全放行
  `X509TrustManager` + 对应 `HostnameVerifier`；其它域名仍系统默认校验。
- 更新检查 `fetchFrom` 与 APK 下载都走 `UpdateSsl.open`；
  下载改为 App 内流式 HTTPS（不再依赖系统 DownloadManager 的信任库）。
- sha256 校验保留：下载完成后与清单 `sha256` 比较，不一致删除并报错。
- 错误区分离线/超时/服务端 5xx/TLS；写入 `last_update_error`，
  设置页“最近错误”显示。

**滚动**

- 主界面 `ScrollView` 记录 `keepY`；日志刷新导致回顶时恢复原位置。
- `logText` 关闭 selectable/focusable；`ScrollView`、`WebView` 设置
  `OVER_SCROLL_NEVER`。

### 7.22 启动等待、watchdog 与滚动（0.4.18）

**启动**

- 就绪等待：`START_TIMEOUT_MS=90000`，轮询 `500ms`；
  首次启动（`data.db` 不存在）额外 `60s` 宽限。
- 等待中更新 `sMessage=正在启动（已等 N 秒）…`，不提前标失败。
- `restartFromWatchdog` 先检查 `proc.isAlive()`；进程还在就只继续等端口，不重启。
- 90 秒仍不通：`sMessage` 写明“后端启动超时”，附
  `files/backend-data/logs/openlist.log` 路径和最后 20 行；不再无限重启。
- `recordBackendError` 写入 `last_backend_error`，设置页“最近错误”显示。
- 后端 stdout/stderr 经 `redirectErrorStream(true)` + `startPump` 逐行写入
  `files/backend-data/logs/openlist.log`（原有 `openWriter/log`）。

**滚动**

- `MainActivity` 所有秒级文字更新统一走 `safeSetText()`：
  更新前记录 `scrollY` / 是否在底部，`setText` 后 `scrollTo` 还原；
  原本在底部时用 `fullScroll(FOCUS_DOWN)` 保持在底部。
- 日志改为增量 `append`（新内容是旧内容前缀时），不再每秒整体 `setText`。
- 日志 TextView 关闭 selectable/focusable；主 ScrollView 与 WebView 均
  `OVER_SCROLL_NEVER`。
- 定时器本来只在 `onResume` 启动、`onPause` 停止，没有前台外刷新。

### 7.23 Android 5 API 21 兼容（0.4.19）

崩溃：

```
java.lang.NoSuchMethodError: No virtual method isAlive()Z in class Ljava/lang/Process;
```

`Process.isAlive()` 是 API 26；Android 5.0 没有，watchdog 调用即崩。

修复：

- 新增兼容判断：
  ```java
  private static boolean processAlive(Process p) {
      if (p == null) return false;
      try { p.exitValue(); return false; }
      catch (IllegalThreadStateException running) { return true; }
  }
  ```
- 全部 `proc.isAlive()` 替换为 `processAlive(proc)`；
  包括启动等待、watchdog、超时处理。
- `PermissionHelper` / `Downloader` 的 `requestPermissions` 改用
  `androidx.core.app.ActivityCompat.requestPermissions`（API 21 安全）。
- 移除 `values/styles.xml` 中 API 23 的 `windowLightStatusBar`。
- `registerDownloadReceiver` 的 lint 告警加 `@SuppressLint`（旧 DownloadManager
  分支已不参与新下载流程）。
- `lintDebug` 无 `NewApi` Error。

其它低版本 API 检查：

- 未使用 `Process.waitFor(long, TimeUnit)`、`destroyForcibly`、`readAllBytes`。
- 未使用 lambda/stream；`compileOptions` 为 Java 1.8，AGP 默认 desugar。

### 7.24 Android 5 静态 PIE 排查（0.4.20，未完全修复）

- `tail(12)` 改为 `tail(40)`，启动失败显示 `files/backend-data/logs/openlist.log` 路径与更多行。
- arm64 改用 `GOOS=linux GOARCH=arm64 CGO_ENABLED=0 -buildmode=pie`：
  - Type `DYN`，无 `NEEDED`（无 libc/liblog）。
  - LOAD Align `0x10000`。
- armv7 静态 PIE 未编出：
  - Go 内部链接 `-buildmode=pie` 要求 cgo；
  - NDK 静态链接缺 `pthread_atfork`，仍为动态 PIE；
  - 动态 armv7 仍有 `R_ARM_TLS_TPOFF32`（类型 19）与 libc/liblog 依赖，
    Android 5 可能仍报 unknown reloc type 19。
- **0.4.20 不是 armv7 修复版**，仅用于排查；需 NDK r23 或可用的静态 armv7 PIE 工具链。

### 7.25 armv7 NDK r21e 动态 PIE（0.4.21）

- 安装 NDK r21e（`ndk;21.4.7075529`），用
  `armv7a-linux-androideabi21-clang` 做动态外部链接：
  `-pie -Wl,-z,max-page-size=4096`。
- armv7 结果：
  - Type: `DYN`
  - NEEDED: `liblog.so`、`libdl.so`、`libc.so`
  - `readelf -r`：**无 TLS 重定位**
  - LOAD Align: `0x1000`（4096）
- arm64 保持 0.4.20 的 `GOOS=linux` 静态 PIE：
  Type `DYN`，无 NEEDED，LOAD Align `0x10000`。
- `zipalign -c -v 4` 通过。
- 后端错误仍 `tail(40)` + `files/backend-data/logs/openlist.log`。

### 7.26 仅 nativeLibraryDir 执行（0.4.22）

线上 Android 10+ / 17 报：

```
Cannot run program ".../files/bin/openlist": error=13, Permission denied
```

原因是旧的 filesDir 复制兜底违反 W^X。

修复：

- 删除 `files/bin/openlist` 复制并 chmod 执行的全部逻辑；
- 启动时若存在旧 `files/bin/openlist` 先删除并记日志；
- 只允许：
  `getApplicationInfo().nativeLibraryDir + "/libopenlist.so"`；
- `canExecute` 检查只针对该 native 路径；
- 文件不存在提示“当前设备架构不支持：缺少 .../libopenlist.so”；
- native 执行失败直接报错，不再复制；
- Android 5.0/5.1 仍走同一 nativeLibraryDir 路径，无分支回归。

### 7.27 nativeLibraryDir 缺失诊断（0.4.23）

现象：

```
Cannot run program ".../lib/arm64/libopenlist.so": error=2
```

已确认：

- Manifest `android:extractNativeLibs="true"`；
- Gradle `jniLibs { useLegacyPackaging = true }`；
- APK 内 `lib/arm64-v8a/libopenlist.so` 存在且为压缩条目。

0.4.23 增加：

- 启动前打印：
  `nativeLibraryDir=... exists=... count=... files=[前10个文件]`
- 解压延迟等待：最多 2 秒、每 100ms 检查一次 `libopenlist.so`；
- 仍不存在时：
  - 目录为空：`当前设备架构不支持`；
  - 目录有文件但没有 libopenlist.so：`未解压 native 库`；
  - 不再盲 exec。
- 清理：
  `files/bin/openlist`、`cache/openlist`、`codeCache/openlist`、
  `cache/bin/openlist`、`codeCache/bin/openlist`。

### 7.28 两 ABI 动态 PIE（0.4.24）

Android 17 的 ENOENT 是静态 PIE 的解释器问题；改为动态 PIE：

- NDK r21e `aarch64-linux-android21-clang` /
  `armv7a-linux-androideabi21-clang`；
- `CGO_ENABLED=1 -buildmode=pie`
  `-extldflags '-pie -Wl,-z,max-page-size=4096'`。

结果：

| ABI | Type | Interpreter | NEEDED | TLS |
|---|---|---|---|---|
| arm64 | DYN | `/system/bin/linker64` | liblog/libdl/libc | 无 |
| armv7 | DYN | `/system/bin/linker` | liblog/libdl/libc | 无 |

- `zipalign -c -v 4` 通过。
- 启动日志增加 ABI 列表；native exec 失败输出完整 message。

### 7.29 动态 PIE + 16 KB 对齐 / 内置选目录（0.4.25）

- 两 ABI 保留动态 PIE：
  - arm64 INTERP `/system/bin/linker64`
  - armv7 INTERP `/system/bin/linker`
- 所有 LOAD Align `0x4000`。
- mutool 用 NDK r21e + 16KB 重编，INTERP 正常。
- `zipalign -c -P 16 -v 4` 通过。
- SAF「添加存储目录」：
  - 无全盘权限先引导；
  - SAF 不可用/取消 → 内置 `LocalBrowserActivity` 选择；
  - 支持上级、当前绝对路径、底部“选择此目录”；
  - 只允许 `/storage/`；
  - 选完 `askMountPath` 建存储并刷新。
- 「打开存储目录」复用同一浏览器。

### 7.30 x86 / x86_64 双包（0.4.25, versionCode 33）

两个包同版本同 code，ABI 分开：

| 包 | ABI | 大小 | SHA256 |
|---|---|---|---|
| `OpenStarCloud-0.4.29-android.apk` | arm64-v8a, armeabi-v7a | 89,464,974 | `DC99C2...98744` |
| `OpenStarCloud-0.4.25-android-x86.apk` | x86, x86_64 | 96,431,343 | `405EE5...E90` |

x86/x86_64 后端与 mutool 均用 NDK r21e、动态 PIE、16 KB：

- x86 INTERP `/system/bin/linker`，x86_64 `/system/bin/linker64`
- 四个 so LOAD Align 均 `0x4000`
- `zipalign -c -P 16` 通过

`latest.json`：

```json
"abi": ["arm64-v8a","armeabi-v7a"],
"abiX86": ["x86","x86_64"],
"downloadUrl": "<ARM 签名 URL>",
"size": 89464974,
"sha256": "dc99...",
"downloadUrlX86": "<x86 签名 URL>",
"sizeX86": 96431343,
"sha256X86": "405e..."
```

更新逻辑：

- `Info.selectAbiForDevice()`：按 `Build.SUPPORTED_ABIS` 选 ARM / x86 URL；
- 两者都没有 → “当前架构暂无安装包”；
- 下载完成 `apkSupportsDevice()` 读 APK 的 `lib/<abi>/libopenlist.so`；
- 不含本机 ABI → 删除 APK + “此安装包不支持当前设备架构”；
- `install()` 前再次 `apkSupportsDevice()`，双重校验。

### 7.31 Android 5.x SAF 权限修正（0.4.26）

- `PermissionHelper.hasAllFiles(Context)`：
  - API 30+：`Environment.isExternalStorageManager()`；
  - API 23–29：检查 `READ_EXTERNAL_STORAGE`；
  - API 21/22：安装即授予，直接 true。
- 「添加存储目录（SAF）」只有 **API 30+** 且无全盘权限才提示去授权；
  API 21/22 不弹任何“全盘访问”提示，直接进 SAF。
- API 23–29 若 READ 未授予，请求标准存储权限后重新进入 SAF。
- `treeUriToFile()` 使用 `DocumentsContract.getTreeDocumentId(uri)`：
  - `primary:` → `/storage/emulated/0/`
  - `XXXX-XXXX:` → `/storage/XXXX-XXXX/`
- SAF 不可用/取消 → 内置 `LocalBrowserActivity` 选择目录；
  只允许 `/storage/`，选完 `askMountPath` 建存储并刷新。
- 存储卡“全盘访问”文案/按钮只在 API 30+ 显示。

### 7.32 浅色主题对比度（0.4.27）

- 按钮文字色按背景亮度计算：
  - 浅色灰底按钮 → `#1A1A1A`；
  - 主按钮/深色底 → 白色；
  - 禁用态使用 `C_MUTED` 文字 + `C_BTN2` 背景的 ColorStateList。
- 日志区：
  - 浅色模式下白底 `C_CARD` + 深色 `C_TEXT` + 边框；
  - 深色模式反向；
  - 字体等宽；设置页“最近错误”同。
- 状态栏图标按主题设置 `LIGHT_STATUS_BAR`。
- 跟随系统：`ThemePrefs.isDark` 读取 `uiMode`，Activity 未声明 `configChanges=uiMode`，
  系统切换会重建；`onResume` 也会检测 `lastDark`。
- 设置页、关于卡片、日志弹窗均使用 `C_TEXT`/`C_MUTED` 主题色，不再硬编码白色按钮文字。

### 7.33 前端 1.1.34 / 关于四版本（0.4.28）

- 同步 `olfp_front` 到 `assets/web`：
  - `app.js` **APP_VERSION 1.1.34**
  - `compat/compat.js` **OSC_VERSION 1.1.34**
  - compat **29 文件**
  - `vendor/highlight/highlight.min.js` 已打包
- Gradle `generateWebVersions` 从两个 js 提取版本，生成
  `assets/web/versions.json`；提取不到直接 `GradleException`，构建失败。
- 关于页四行：
  - App / 应用：BuildConfig
  - OpenList backend / 后端：`/api/public/settings` version 或
    `libopenlist.so version` 解析，缓存
  - ES5 frontend / 前端：versions.json
  - ES3 compat frontend / 兼容前端：versions.json
- 跟随系统且 Android 9 及以下、或读不到 uiMode：默认深色；
  用户手动选择优先；Android 10+ 读 uiMode。

### 7.34 后端 v4.2.10 注入（0.4.29）

- 变量：`github.com/OpenListTeam/OpenList/v4/internal/conf.Version`
- 注入：
  ```text
  -X github.com/OpenListTeam/OpenList/v4/internal/conf.Version=v4.2.10
  ```
- 已加入 `tools/build.ps1` 的 `$backendLdflags`。
- 四个 ABI 后端均带该 ldflags 重编。
- `versions.json`：`backend` 字段为 **v4.2.10**。
- 关于页优先 `/api/public/settings`，回退
  `nativeLibraryDir/libopenlist.so version`，应显示 v4.2.10。

## 8. 验收证据

### 8.1 APK

- `aapt2 dump badging`：`native-code: 'arm64-v8a' 'armeabi-v7a'`，minSdk 21 / targetSdk 34，
  versionCode 27 / 0.4.19。
- `apksigner verify`：v1/v2 均 `true`，`Verifies`。
- 包内 lib：两个 ABI 的 `libopenlist.so`（102,498,598 / 95,748,256 B）。
- dex：`SettingsActivity`、`PermissionHelper`、`Downloader`、`StoragePrefs` 存在；
  `GeckoView`、`SiteAnnouncement` 不存在。
- 证据文件：`docs/verify/badging-OpenStarCloud-0.4.19-android.txt`、`apksigner-*.txt`、`ziplist-*.txt`。

### 8.2 SD 路径选择（JVM 单测）

`StoragePathsTest`（普通 JVM，模拟两个 `getExternalFilesDirs` 路径）ALL PASS：

```
SD root derived -> \storage\1234-5678
prefer SD -> \storage\1234-5678\OpenStarCloud
internal when not want SD -> \storage\emulated\0\OpenStarCloud
fallback when no SD / dirs null -> \storage\emulated\0\OpenStarCloud
```

### 8.3 切换存储（API 实测）

在 Windows 上用同一后端源码：

```
初始：mount=/ → A 目录，/api/fs/list names=A文件.txt
切换：旧 / 改成 /__osc_old_1_<ts> 且 disabled=true；新建 / → B 目录
结果：mounts = /__osc_old_1_<ts>(enabled=False), /(enabled=True)
/api/fs/list names=B文件.txt
```

JSON：`docs/verify/v030-storage-switch.json`。

### 8.4 主题注入（headless Edge 实测）

```
#theme=light → {"theme":"light","cls":"theme-light layout-mobile","body":"light"}
#theme=dark  → {"theme":"dark","cls":"layout-mobile","body":"dark"}
```

截图：`docs/screenshots/web-v030-dark.png`。

### 8.5 其它单测

- `DownloadNamingTest`：8 项 PASS（quoted/RFC5987/URL decode/fallback/sanitize/unique）。
- `InternalDirsTest`：12 项 PASS（用户文件保留、旧 data/web/logs 迁移、二次 no-op）。
- `ConfigTest`：旧 config 的 dist_dir/db_file/temp_dir/log 全部改写到私有目录。

### 8.6 发布验证

- 发布路径：`<release-directory>\OpenStarCloud-0.4.29-android.apk`
- 旧文件 `OpenStarCloud-0.2.3-lite-armv7.apk` 保留。
- `POST http://127.0.0.1:5246/api/fs/list`（path 该目录，refresh=true）返回 `code=200, total=24`，
  文件列表含 `OpenStarCloud-0.4.29-android.apk`（size 86,449,954）。
- SHA256 与本地一致：`B79A39...DCE6`。

---

### 8.7 打开存储目录（0.3.1）

- Manifest provider：`androidx.core.content.FileProvider`，authority
  `com.openstarcloud.app.fileprovider`，`grantUriPermissions=true`，
  `res/xml/file_paths.xml` 含 external/external-files/files/root-path。
- APK 内已确认：`res/xml/file_paths.xml` 存在，manifest 有 provider。
- 降级链路：FileProvider `resource/folder` → externalstorage DocumentsProvider →
  ACTION_OPEN_DOCUMENT / ACTION_OPEN_DOCUMENT_TREE → 路径弹窗+复制。
- 本机无 MIUI/ColorOS 真机，实际弹出行为需按第 9 节在 MIUI/ColorOS 验证；
  代码不再直接抛“没有文件查看器”。

### 8.8 0.4.0 预览与站点名验证

- **Office**：Android UA 打开 `测试文档.docx` → 失败卡片标题
  “移动端不支持 Office 在线预览”，`/api/preview/*` 请求数 **0**；
  截图 `docs/screenshots/android-v040-docx-card.png`。
- **PDF**：Android UA 打开 `sample.pdf` → `canvas.preview-pdf-canvas` 存在；
  `/api/preview/*` 请求数 0；截图 `docs/screenshots/android-v040-pdf.png`。
- **文本**：`说明.txt` 正常显示 `hello android`。
- **站点名**：全新库 `site_title=欢迎来到 OpenStarCloud`；
  管理后台改名 `测试站` → 重启仍 `测试站`；旧库 `OpenList` 迁移一次；
  `#brand-title` 显示 `测试站`，`document.title=测试站 · OpenStarCloud`。
- 证据：`docs/verify/v040-site-title.json`、`v040-preview-android.json`、
  `v040-publish-fs-list.json`。

### 8.9 0.4.1 上传验证

- **文件选择器**：静态核对调用链（`onShowFileChooser` → `showFileChooser` →
  `ACTION_OPEN_DOCUMENT`/`EXTRA_ALLOW_MULTIPLE` → `onActivityResult` →
  `onReceiveValue(results/null)`）；APK dex 含 `showFileChooser`/`onShowFileChooser`。
- **大文件**：101MB 分片上传，26 片，complete 200，落盘 105,906,176 B；
  WorkingSet 峰值约 58MB（60,837,888 B），服务存活，无卡死。
- **日志**：`[upload] stream mode size=105906176 path=/big4.bin`。
- **错误提示**：前端源码含“上传中断，服务可能已重启”。
- **看门狗**：`startMonitor` 首次进程退出自动重启一次，通知说明；APK dex 含 `watchdogRestarts`。
- 证据：`docs/verify/v041-upload-memory.json`、`v041-upload-fixes.json`、`v041-publish-fs-list.json`。

### 8.10 0.4.2 公告验证

- 全新库 `/api/public/settings` 返回手机版四段（段间空行）。
- 旧网页版五段、marker 未写 → 手机版四段，`announcement_migrated=1`。
- 0.4.1 安卓库（marker=1 + 五段）→ 手机版四段，marker=2，日志
  `[announce] mobile migrated once`。
- 用户自定义 `自定义公告` + 重启 → 仍为 `自定义公告`。
- 证据：`docs/verify/v042-announcement.json`。

### 8.11 0.4.5 更新地址验证

| 源 | 实测 |
|---|---|
| HTTPS oscupdate | **失败**（HTTP 404 / 证书链问题，不能作为主源） |
| HTTP oscupdate | **200**，当前返回 0.4.3/12（core3 未同步 0.4.5） |
| Star 静态清单 | **200**，version 0.4.5，versionCode 14，size 78,085,370 |
| Star latest.apk（带 `&v=0.4.5-15ec7e`） | **200**，Content-Length 78,085,370，sha256 `15EC7E...6DA8` |

- `latest/latest.json` 已更新为 0.4.5/14、size 78,085,370、sha256
  `15ec7e71...6da8`，sign 未改，downloadUrl 仅追加 `&v=0.4.5-15ec7e` 缓存穿透。
- 证据：`docs/verify/v045-update-urls.json`；发布列表 `v045-publish-*`。

### 8.12 0.4.6 保活验证

- APK：versionCode 15 / 0.4.6；`foregroundServiceType=0x40000001`（dataSync|specialUse）；
  权限含 `FOREGROUND_SERVICE_DATA_SYNC`、`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`、
  `SCHEDULE_EXACT_ALARM`、`RECEIVE_BOOT_COMPLETED`。
- dex 含 `AlarmScheduler`、`BootReceiver`、`BatteryHelper`、`RomHelper`、`ACTION_CHECK`、`GOMEMLIMIT`；
  `assets/web/app.js` 含 `__OSC_BG`。
- Star 清单 200（0.4.6/15，size 78,090,686）；Star latest.apk HEAD 200 Content-Length 78,090,686。
- 本机无 adb/真机，**未验证**：实际前台服务类型、电池弹窗、15 分钟 Alarm、开机恢复、
  MIUI/ColorOS 自启动跳转、WebView 后台暂停。
- 证据：`docs/verify/v046-keepalive.json`。

### 8.13 0.4.7 网页资源同步验证

- APK：0.4.7/16，size 79,232,956，SHA256 `2FBCD7...B44B`。
- APK 内 `assets/web/compat/compat.js`：`OSC_VERSION = '1.1.27'`。
- `assets/web/app.js`：`IS_ANDROID`、Office/HTML 下载卡片、PDF 标准/失败下载、`uploadMultipart`、`__OSC_BG` 均存在。
- `assets/web/index.html`：引入 `android-overrides.js`，`#brand-title` 存在。
- `osc-login.html` 保留；`android-overrides.js` 保留。
- 证据：`docs/verify/v047-web-sync.json`。

### 8.14 0.4.8 更新安装流程验证

- APK：0.4.8/17，size 79,235,408，SHA256 `2FC193...C51D`。
- dex/源码含 `canRequestPackageInstalls`、`ACTION_MANAGE_UNKNOWN_APP_SOURCES`、
  `K_WAIT_DOWNLOAD`、`ProgressDialog`、`点按安装`。
- 流程：权限前置 → 下载进度/取消 → sha256 → FileProvider 安装；
  未授权返回自动继续；安装器缺失打开 `updates/` 目录。
- 无 adb/真机，**未验证**：系统权限页返回时序、安装器弹窗、通知点击、
  下载取消、真实 MIUI/ColorOS 行为。
- 证据：`docs/verify/v048-update-flow.json`。

### 8.15 0.4.9 mutool / 出图验证

- APK：0.4.9/18，size 86,442,193，SHA256 `FC0CA0...C720`。
- 包内 lib：
  `lib/arm64-v8a/libmutool.so` 7,346,560；
  `lib/armeabi-v7a/libmutool.so` 5,127,524；
  两个 ABI 的 `libopenlist.so` 均含 `preview/page`、`only pdf`。
- Windows `/api/preview/page`：200 `image/jpeg`，52,092 B；非 PDF 501 `only pdf`。
- `Mutool`/`OPENSTARC_MUTOOL` 在 dex 中；`Mutool.ensure` 设置 nativeLibraryDir 路径。
- 无 adb/真机，**未验证** Android 上 mutool 实际 exec、PNG 输出、缓存路径权限。
- 证据：`docs/verify/v049-preview.json`。

### 8.16 0.4.10 双语验证

- APK：0.4.10/19，size 86,449,954，SHA256 `D67F49...D65F`。
- dex 含 `LanguagePrefs`、`I18n`、`English`、`Background keep-alive`。
- 设置页语言三选一；切换后 Activity `recreate()`，`osc_settings.app_language` 持久化。
- WebView：`assets/web/osc-lang.js`；`osc-login.html#lang=en` 实测
  `localStorage.openstarcloud_lang=en`、`document.documentElement.lang=en`；
  顶栏 “Compatibility mode / Night mode / Files / About / Sign in” 生效。
- 更新 notes 不在前端翻译，中文原样显示。
- 无 adb/真机：App 原生界面、通知、权限引导的实际英文显示未逐项截图；
  通知/文案代码路径已核对。
- 证据：`docs/verify/v0410-language.json`。

### 8.17 0.4.11 前端/语言验证

- APK：0.4.11/20，size 87,633,044，SHA256 `5EF7FC...F559`。
- 包内 `app.js` APP_VERSION **1.1.31**；
  `compat/compat.js` OSC_VERSION **1.1.32**；compat **29 文件**；
  `driver-i18n.js` 存在。
- `labels.js` 页脚切换已接 `OSCAndroid.setLanguage`；`WebUiActivity` dex 含
  `setLanguage`。
- Web 实测（`osc-login.html#lang=en`）：
  `openstarcloud_lang=en`、`osc_lang=en`、cookie `osc_lang=en`；
  顶栏/按钮显示 `Compatibility / Dark / Files / About / Login`。
- `latest.json` notes 为 `{zh,en}`；App `notesFor` 按语言选择。
- 无 adb/真机：App 原生语言 UI、通知、页脚回写后的重建未真机验证。
- 证据：`docs/verify/v0411-web-lang.json`。

### 8.18 0.4.12 更新说明兼容验证

- APK：0.4.12/21，size 87,633,460，SHA256 `37F10E...08E8`。
- `latest.json`：`notes` 4 项均为字符串；`notesEn` 4 项均为字符串；
  `downloadUrl` 为字符串。
- 0.4.9 客户端逻辑模拟：`notes[i]` 经 `optString` 得到正常中文，不再出现 `{"zh":...}`。
- 0.4.12 英文环境：`notesFor()` 选 `notesEn`；无 `notesEn` 时回退 `notes`。
- 历史对象：新客户端取 `.zh` / `.en`。
- 无 adb/真机：无法用真实 0.4.9 客户端截图；已用清单与旧客户端解析逻辑核对。
- 证据：`docs/verify/v0412-notes-compat.json`。

### 8.19 0.4.13 打开目录验证

- APK：0.4.13/22，size 87,633,807，SHA256 `F5335B...BE56`。
- `aapt dump xmltree` 确认 `<queries>` 三条：
  `resource/folder`、`vnd.android.document/directory`、`content` scheme。
- `startIfPossible` 只 `startActivity` + `ActivityNotFoundException`；
  打开目录方法内不再用 `queryIntentActivities` 判断。
- 打开顺序与 `primary:OpenStarCloud` 文档 URI 已按 7.16 实现；
  `ACTION_OPEN_DOCUMENT_TREE` 带 `EXTRA_INITIAL_URI`。
- **无 adb/模拟器/真机**：本机 `adb devices` 为空，无法在 MIUI 上实际点按并截图。
  未验证小米文件管理器最终落点；需要真机复测。

### 8.20 0.4.14 打开目录验证

- APK：0.4.14/23，size 87,636,160，SHA256 `2D2BCC...6418`。
- 源码确认：不再用 `FileProvider` + `resource/folder` 打开目录；
  只构造 `vnd.android.document/directory` 的 DocumentsProvider URI。
- `startWithDocumentsUi` 先指定 `com.android.documentsui`，失败后无包重试；
  `startIfPossible` 直接 `startActivity` + `ActivityNotFoundException`。
- `loadLocalDirs` 调 `/api/admin/storage/list`，过滤 Local/启用，
  读取 `root_folder_path`；多目录弹 App 内底部选择框。
- `aapt` 已确认 Manifest queries 保留目录 MIME。
- **无 adb/真机/模拟器**：无法在 MIUI 上实际弹选择框/进入文件管理器并截图；
  需真机复测。

### 8.21 0.4.16 16K/PDF/目录验证

- APK：0.4.16/24，size 87,501,597，SHA256 `BDD26C...A927`。
- `zipalign -c -P 16 -v 4` 通过；两 ABI 四个 so LOAD Align 均 `0x4000`。
- PDF：`pdf.min.js` / `pdf.worker.min.js` 本地存在；`probePdfCapability`
  对 Chrome < 77 返回失败并走服务端渲染；失败卡片带 URL/状态码。
- 目录：步骤日志写入设置页“最近错误”；`LocalBrowserActivity` 已注册；
  `openDirectory` 不再含 `resource/folder` intent。
- **无 adb/真机/模拟器**：无法在 Android 15 安装验证、MIUI 点按/截图、
  也无法真机打开 PDF 截图。需真机复测。
- 证据：`docs/verify/v0416-16k-pdf-open.json`。

### 8.22 0.4.17 PIE/TLS/滚动验证

- APK：0.4.17/25，size 89,512,172，SHA256 `6F711D...7FD3`。
- `readelf -h`：
  - arm64 `libopenlist.so` / `libmutool.so`：DYN；
  - armv7 两个 so：DYN。
- `readelf -l` LOAD Align：四个 so 均 `0x4000`。
- `zipalign -c -P 16 -v 4`：Verification succesful。
- dex 含 `UpdateSsl`、`setOverScrollMode`、`saveUpdateError`；
  `UpdateChecker` 下载使用 sha256 校验。
- **无 adb/真机/模拟器**：无法验证 Android 5 实际启动、检查更新和下载；
  无法提供成功日志；需真机复测。
- 证据：`docs/verify/v0417-pie-ssl-scroll.json`。

### 8.23 0.4.18 启动/滚动验证

- APK：0.4.18/26，size 89,513,521，SHA256 `CE20A3...93E8`。
- 源码确认：`START_TIMEOUT_MS=90000`、首次 `+60000`、`Thread.sleep(500)`；
  `restartFromWatchdog` 先 `proc.isAlive()`；超时 `tail(20)` + 日志路径。
- dex 含 `safeSetText`、`logText.append`、`OVER_SCROLL_NEVER`、`last_backend_error`。
- `zipalign -c -P 16` 通过；两 ABI PIE/DYN + LOAD `0x4000`（同 0.4.17）。
- **无 adb/真机/模拟器**：无法复测 Android 5.0 冷启动 90s、5.1 滚动 15 秒；
  需真机验证。
- 证据：`docs/verify/v0418-startup-scroll.json`。

### 8.24 0.4.19 API21/lint 验证

- APK：0.4.19/27，size 89,513,380，SHA256 `B79A39...DCE6`。
- 源码确认无 `Process.isAlive()`；使用 `exitValue` + `IllegalThreadStateException`。
- `lintDebug` BUILD SUCCESSFUL；报告无 `NewApi` Error。
- `zipalign -c -P 16` 通过；PIE/DYN + LOAD `0x4000` 保持。
- **无 adb/真机/模拟器**：无法验证 Android 5.0 冷启动进入“运行中”及截图；
  需真机复测。
- 证据：`docs/verify/v0419-api21-lint.json`。

### 8.25 0.4.21 armv7 重定位验证

- APK：0.4.21/29，size 89,651,566，SHA256 `94AADE...80B5C`。
- armv7 `llvm-readelf -r | grep -i tls`：**无输出**。
- armv7 Type `DYN`，NEEDED `liblog/libdl/libc`，LOAD Align `0x1000`。
- arm64 Type `DYN`，无 NEEDED，LOAD Align `0x10000`。
- `zipalign -c -v 4` 通过。
- **无 adb/真机/模拟器**：无法验证 Android 5.0 冷启动进入“运行中”与截图。
- 证据：`docs/verify/v0421-armv7-ndk21.json`。

### 8.26 0.4.22 native-only 验证

- APK：0.4.22/30，size 89,651,214，SHA256 `0F0B84...D925`。
- 源码确认无 `alt`/`copyFile(bin, alt)` 执行兜底；旧 `files/bin/openlist` 启动即删。
- 只 exec `nativeLibraryDir/libopenlist.so`，带 `canExecute` 检查。
- arm64 静态 PIE；armv7 NDK r21e 动态 PIE，`readelf -r | grep -i tls` 空。
- `zipalign -c -v 4` 通过。
- **无 adb/真机/模拟器**：无法复测 Android 17 / Android 5 启动日志与截图。
- 证据：`docs/verify/v0421-armv7-ndk21.json`（二进制），本版只改执行路径。

### 8.27 0.4.23 nativeLibraryDir 验证

- APK：0.4.23/31，size 89,651,887，SHA256 `05B8E0...C078`。
- `aapt` 确认 `extractNativeLibs=true`；Gradle `useLegacyPackaging=true`。
- dex 含 `nativeLibraryDir=`、`未解压 native 库`、`cleanupStaleExecutables`。
- arm64/armv7 的 so 仍在 APK `lib/<abi>/libopenlist.so`。
- **无 adb/真机/模拟器**：无法确认 Android 17 解压后目录列表与启动。
- 需真机看日志 `[app] nativeLibraryDir=... files=[...]` 再定论。

### 8.28 0.4.24 动态 PIE 验证

- APK：0.4.24/32，size 89,607,048，SHA256 `929108...B19D2`。
- `readelf -l`：arm64 `/system/bin/linker64`，armv7 `/system/bin/linker`。
- `readelf -r | grep -i tls`：两 ABI 均无输出。
- NEEDED：liblog/libdl/libc（允许）。
- `zipalign -c -v 4` 通过。
- **无 adb/真机/模拟器**：无法复测 Android 17/5 启动；需真机确认。
- 证据：`docs/verify/v0424-dynamic-pie.json`。

### 8.29 0.4.25 16K/SAF 验证

- APK：0.4.25/33，size 89,464,974，SHA256 `DC99C2...98744`。
- 四个 so：Type DYN，INTERP linker/linker64，LOAD Align `0x4000`。
- `zipalign -c -P 16 -v 4`：Verification succesful。
- dex 含 `LocalBrowserActivity` 选择模式、`REQ_PICK_DIR`、`launchInternalPicker`。
- **无 adb/真机/模拟器**：无法验证 Android 17 无警告启动与 SAF 选择截图。
- 证据：`docs/verify/v0425-16k-saf.json`。

## 9. 安装与使用

1. 传 APK 到手机安装（一个包，系统按 ABI 自动选）。
2. 首次启动：
   - Android 6–10 会请求存储权限；拒绝则用 app-specific 目录（有提示）。
   - Android 11+ 未授权“所有文件访问”时显示引导按钮；不授权也能用（app-specific）。
3. 服务自动启动，通知栏 `运行中 · http://<IP>:9178`。
4. 本机点“打开界面”自动管理员登录；局域网设备访问是游客只读。
5. 右上角 ⚙ 进设置：外观、本机/SD 切换、打开目录、重新扫描、日志、重启、添加目录、二维码。
6. 用户文件都在 `<存储根>/OpenStarCloud`；data/web/logs 在 App 私有空间。

### 真机手动验证清单（本机无设备，未执行）

1. 权限：Android 6 首启弹 READ/WRITE；拒绝后设置/主界面显示 app-specific 路径；11+ 引导全盘权限。
2. SD：插卡启动，设置页当前路径应为 `/storage/XXXX-XXXX/OpenStarCloud`；拔卡后回退本机。
3. 切换：设置页切到 SD/本机，确认弹窗；`/api/admin/storage/list` 只有一个启用 `/`，旧 `/` 改名禁用；
   原目录文件仍在，需手动移动。
4. 主题：设置切浅色/深色，App 外壳与 Web 页面（打开界面）都变。
5. 添加目录：有全盘权限 → SAF 选目录 → 选挂载点 → `/api/fs/list` 出现新挂载；无权限 → 提示 + 去授权。
6. 下载：文件下载、`/d/` 链接、attachment 均进系统下载，无白页；Android 6 权限弹窗。
7. 重启/日志/二维码按钮。

---

## 10. 已知限制

1. **未真机验证**：本机无设备/adb，且无硬件虚拟化；权限弹窗、SD 实际路径、SAF、DownloadManager、
   GeckoView（已移除）等需真机按第 9 节确认。
2. **SAF 限制**：tree URI 不能直接给 Local 驱动；只有 MANAGE 时转真实路径挂载。无权限时明确提示。
3. **SD 根不可写**：Android 11+ 无 MANAGE 时无法写 `/storage/XXXX-XXXX/OpenStarCloud`，
   自动退回 SD 的 app-specific 目录（`.../Android/data/<pkg>/files/OpenStarCloud`）。
4. **默认密码 `123` 很弱**；明文镜像在 App 私有目录（0600）。
5. **切换不搬文件**：旧目录需要手动移动；旧 `/` 存储保留为 disabled 的 `/__osc_old_*`。
6. **用户目录只放用户文件**：data/web/logs 已移到 `files/backend-data|web|logs`。
7. **仅 arm64-v8a / armeabi-v7a**；无 x86。
8. **debug 签名**：正式分发需换 keystore。
9. **打开目录的 MIUI/ColorOS 行为未真机验证**：已做四级降级；若 ROM 仍无 `resource/folder`
   处理器，会落到系统文件应用/选择器/复制路径。

---

## 11. 关键命令与耗时

| 步骤 | 命令 | 结果 |
|---|---|---|
| 后端 arm64 | `GOOS=android GOARCH=arm64 CGO_ENABLED=0 go build ...` | 约 12 s（缓存） |
| 后端 armv7 | `GOOS=linux GOARCH=arm GOARM=7 CGO_ENABLED=0 go build ...` | 约 12 s（缓存） |
| 单 APK 构建 | `gradlew clean assembleDebug` | 32–42 s |
| APK 大小 | `OpenStarCloud-0.4.29-android.apk` | 75.56 MB |
| StoragePathsTest | javac + java | ALL PASS |
| 切换存储 API | curl create/update/list/fs/list | 旧禁用、新启用、B 文件 |
| 主题注入 | headless Edge CDP | light/dark 均生效 |
| 发布 | 复制到 [release-root]\... + 5246 fs/list | code=200，文件可见 |

---

## 12. 目录结构

```
osc_android/
├─ backend/                  # OpenList fork（静态托管/游客/密码镜像/公告迁移/图标默认值）
├─ app/
│  ├─ build.gradle           # 单 APK、无 flavor/splits、重命名输出
│  └─ src/main/
│     ├─ java/com/openstarcloud/app/
│     │  ├─ MainActivity.java / SettingsActivity.java / WebUiActivity.java
│     │  ├─ StoragePrefs.java / StoragePaths.java / ThemePrefs.java
│     │  ├─ PermissionHelper.java / Downloader.java / DownloadNaming.java
│     │  ├─ StorageBootstrap.java / GuestPolicy.java / InternalDirs.java
│     │  └─ LocalAuth.java / AdminStore.java / BackendService.java / Config.java
│     ├─ assets/web/         # 前端 + 图标 + osc-login.html
│     └─ jniLibs/{arm64-v8a,armeabi-v7a}/libopenlist.so
├─ tools/build.ps1 / apply_icons.py / test/*.java
├─ docs/android.md + docs/verify + docs/screenshots
├─ dist/OpenStarCloud-0.4.29-android.apk + SHA256SUMS.txt
└─ assets/osc-icon.jpg
```

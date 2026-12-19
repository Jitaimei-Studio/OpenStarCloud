# OpenStarCloud 更新检查服务

给 Android 客户端提供「检查更新 / 下载新版 APK」的小服务。纯 Python3 标准库，无第三方依赖，
扫描 `apks/` 目录里版本号最高的 APK 作为最新版本对外提供。

- 代码 & 前端页面：`server.py`
- 版本说明：`notes.json`（版本 → 说明数组）
- versionCode 映射：`versioncodes.json`（版本 → versionCode）
- 安装包：`apks/OpenStarCloud-<x.y.z>-android.apk`
- 发布脚本：`tools/publish.py`
- 端到端自检：`tools/e2e_check.py`（状态码 + 首字节 + 关键字段）
- systemd 单元：`osc-update.service`

## 一、部署与地址

| 项目 | 值 |
| --- | --- |
| 边缘服务器 | `192.0.2.25`（SSH `root`，hostkey `SHA256:<REDACTED>`） |
| 部署目录 | `/opt/osc_update/` |
| 服务名 | `osc-update.service` |
| 监听 | `0.0.0.0:9188` |
| 公网地址 | `https://oscupdate.jitaimei.top`（`OSC_PUBLIC_BASE`） |
| 日志 | `/var/log/osc-update.log` |
| 服务内部下载地址 | `https://oscupdate.jitaimei.top/api/download` |

环境变量（见 `osc-update.service`）：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `OSC_UPDATE_HOST` | `0.0.0.0` | 监听地址 |
| `OSC_UPDATE_PORT` | `9199`（线上覆盖为 `9188`） | 监听端口 |
| `OSC_APK_DIR` | `./apks` | APK 目录 |
| `OSC_PUBLIC_BASE` | 空 | 对外域名，拼进 `downloadUrl` |
| `OSC_MIN_VERSION_CODE` | `1` | 低于此 versionCode 强制更新（客户端可选使用） |
| `OSC_NOTES_FILE` / `OSC_CODES_FILE` | `./notes.json` / `./versioncodes.json` | 可覆盖路径 |

常用运维命令：

```bash
systemctl status osc-update.service
systemctl restart osc-update.service
tail -f /var/log/osc-update.log
curl -s http://127.0.0.1:9188/api/latest | python3 -m json.tool
```

## 二、接口

### `GET /healthz`

```json
{"ok": true}
```

### `GET /api/latest`

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "version": "0.4.3",
    "versionCode": 12,
    "fileName": "OpenStarCloud-0.4.3-android.apk",
    "size": 78084128,
    "sha256": "…64位小写…",
    "minVersionCode": 1,
    "downloadUrl": "https://oscupdate.jitaimei.top/api/download",
    "notes": ["新增「检查更新」：启动自动检查、每 24 小时定时检查、设置页手动检查"]
  }
}
```

字段说明：

- `versionCode`：优先取 `versioncodes.json` 的值，缺省用文件名推算（`major*10000 + minor*100 + patch`）。
  **必须与 APK 内真实 versionCode 一致**，否则客户端会出现「一直提示更新」或「永远不提示」。
- `sha256`：服务端实时计算，客户端下载后必须校验。
- `notes`：`notes.json` 中该版本的数组，没有则为 `[]`。
- `downloadUrl`：`OSC_PUBLIC_BASE + /api/download`；没配 `OSC_PUBLIC_BASE` 时是相对路径。

### `GET /api/download`

返回最新 APK，`Content-Type: application/vnd.android.package-archive`，
`Content-Disposition` 带真实文件名，支持 `Range`（可断点续传）。sha256 以
`(文件名, 大小, mtime)` 为缓存键，覆盖同名文件后会自动重算，不需要重启服务。

### `GET /`（更新检查页）

浏览器里检查最新版本。支持 `?v=0.4.1`，与当前版本比对：

- `0.4.1` → 「发现新版本：0.4.1 → 0.4.3，建议更新」
- `0.4.3` → 「已经是最新版本」
- 当前版本更高 → 「你的版本比线上还新」
- 格式错误 → 提示应该写成 `0.4.1` 这样

### 未知路径

`404 {"code": 404, "message": "not found"}`

## 三、发布流程

### 1. 构建 APK

```powershell
cd <workspace>\osc_android
.\tools\build.ps1 -SkipBackend        # 只改 Java 时跳过 Go 交叉编译
```

产物：`app\build\outputs\apk\debug\OpenStarCloud-<版本>-android.apk`
（`versionName`/`versionCode` 在 `app/build.gradle` 里改，例如 `0.4.3` / `12`。）

### 2. 发布到边缘服务器

```powershell
cd <workspace>\osc_update
python tools\publish.py --apk "<workspace>\osc_android\app\build\outputs\apk\debug\OpenStarCloud-0.4.3-android.apk" --notes "第一条更新说明" "第二条更新说明"
```

脚本按顺序做：

1. 校验文件名必须匹配 `OpenStarCloud-<x.y.z>-android.apk`，并用 `aapt2 dump badging` 读真实 `versionName`/`versionCode`；
   文件名版本与 APK 内 `versionName` 不一致直接失败。
2. 复制进 `apks/`（内容相同则跳过），自动补 `versioncodes.json`；若已有记录与 APK 实际值冲突 → **失败**，等人确认。
3. `--notes` 有值才写 `notes.json`（按版本排序、原子写入）。
4. 通过 `pscp` 同步到 `/opt/osc_update/`：只传内容变化的文件（`sha256` 比对），全部没变则连服务都不重启。
5. `systemctl restart osc-update.service` 并检查 `is-active`。
6. 验证 `192.0.2.25:9188` 的 `/healthz`、`/api/latest`（version/versionCode/size/sha256/fileName 全字段比对）、
   `/?v=<新版本>`、`/api/download` 首字节是否为 `PK\x03\x04`；最后尽力验证公网域名。

常用参数：

| 参数 | 作用 |
| --- | --- |
| `--local-only` | 只整理本地 `apks/` 与两个 json，不连服务器（演练） |
| `--verify-only` | 只跑接口验证 |
| `--dry-run` | 打印计划，不做任何改动 |
| `--no-restart` | 同步文件但不重启服务 |
| `--no-notes` 之外的省略 | 不传 `--notes` 就不改 `notes.json`（会警告该版本没有说明） |
| `--notes-file x.txt` | 一行一条读取更新说明 |
| `--aapt` | 指定 `aapt2` 路径 |
| `--ssh-host/--ssh-user/--ssh-pass/--hostkey/--remote-dir/--service/--port/--public-base` | 覆盖默认连接参数 |

也可以用环境变量覆盖：`OSC_SSH_HOST`、`OSC_SSH_USER`、`OSC_SSH_PASS`、`OSC_SSH_HOSTKEY`、
`OSC_REMOTE_DIR`、`OSC_SERVICE`、`OSC_PORT`、`OSC_PUBLIC_BASE`、`AAPT2`、`PUTTY_DIR`。

脚本是**幂等**的：重复执行同一版本不会重复上传、不会重复重启；任何一步失败立即非零退出，
不会出现「本地已写入但没上传成功」的沉默状态（失败信息会明确停在哪一步）。

> Windows PowerShell 注意：`--notes` 的说明文字里**不要用中文弯引号 `“ ”`**，
> PowerShell 会把它们当参数分隔符，导致一条说明被拆成两条。用 `「」` 或写成文件走 `--notes-file`
> （见 `tools/notes-0.4.3.txt`）。

发布后自检（也包含在 `publish.py` 内部）：

```powershell
python tools\e2e_check.py http://192.0.2.25:9188
```

输出每一项的 HTTP 状态码、`Content-Type`、首字节与 `/api/latest` 全字段。

### 3. 手动发布（脚本不可用时）

```bash
# 本地
cp OpenStarCloud-0.4.3-android.apk apks/
# 补 versioncodes.json： "0.4.3": 12
# 补 notes.json：       "0.4.3": ["说明1", "说明2"]

# 上传（Windows 用 pscp）
pscp -hostkey SHA256:<REDACTED> -pw *** \
  apks/OpenStarCloud-0.4.3-android.apk versioncodes.json notes.json \
  root@192.0.2.25:/opt/osc_update/apks/   # 注意 json 放 /opt/osc_update/，APK 放 /opt/osc_update/apks/
ssh root@192.0.2.25 'systemctl restart osc-update.service'
curl -s http://192.0.2.25:9188/api/latest
```

## 四、版本号规则

- `versionName`：`x.y.z`，同时体现在文件名里。
- `versionCode`：建议 `10000*x + 100*y + z`（`0.4.3` → `12`，这是历史遗留的手工序列，
  两者都不强制；**唯一硬约束是 `versioncodes.json` 必须等于 APK 实际值**）。
- 服务按 `versionCode` 排序取最新；文件名不合规的 APK 会被直接忽略，不会报错。

## 五、常见问题

### 1. 上传后页面/接口还是旧版本

- 文件名不规范：必须是 `OpenStarCloud-<x.y.z>-android.apk`。`OpenStarCloud-0.4.3.apk`、
  `openstacloud-0.4.3-android.apk`、`OpenStarCloud-0.4.3-arm64.apk` 都会被忽略，
  `parse_versions()` 的正则是 `^OpenStarCloud-(\d+)\.(\d+)\.(\d+)-android\.apk$`。
- `versionCode` 没变：服务按 `versionCode` 取最大，`0.4.3` 若被写成和 `0.4.2` 一样就排不上去。
- 浏览器缓存：接口带 `Cache-Control: no-store`，但页面本身可能被代理缓存，强制刷新试试。
- 没重启服务：文件改动不需要重启，但 `server.py` 改了必须重启。

### 2. 客户端提示「有新版本」但下载的是旧包 / 装了还是旧版本

`versioncodes.json` 与 APK 实际 `versionCode` 不一致。核对：

```powershell
C:\Android\build-tools\34.0.0\aapt2.exe dump badging apks\OpenStarCloud-0.4.3-android.apk |
  Select-String '^package:'
```

### 3. 客户端下载后校验失败（sha256 不一致）

- 上传中断导致文件截断：`sha256sum` 对比本地与远端，重新 `pscp`。
- 中间代理改写了内容（极少见）。
- 客户端拿到的是旧 `sha256`：接口本身有 `no-store`，确认客户端没自行缓存 JSON。

### 4. `https://oscupdate.jitaimei.top` 打不开

公网地址依赖 **DNS 记录 + 反向代理** 两部分，缺一不可：

```bash
getent hosts oscupdate.jitaimei.top        # 无输出 = 没有解析
curl -I https://oscupdate.jitaimei.top/healthz
```

- 解析不到：去 Cloudflare（`jitaimei.top` 的 NS 是 `jasper/raphaela.ns.cloudflare.com`）
  加 `oscupdate` 的 A/CNAME 记录。
- 解析到但 404/502：反向代理没有把该域名转到 `192.0.2.25:9188`。
- 内网验证始终可用：`curl -s http://192.0.2.25:9188/healthz`。

> 注意：边缘机上的 frpc 只映射了 `8888` 与 `5244`，没有映射 `9188`；nginx 也没有该域名站点。
> 排查公网问题时先确认这一点，不要误改 openstarc / 宝塔 的配置。

### 5. 端口被占用启动失败

`ss -lntp | grep 9188` 看是谁。线上端口由 `osc-update.service` 的 `OSC_UPDATE_PORT=9188` 指定，
不要改成本机 5244/5246（那是另外两个服务）。

### 6. 日志在哪、怎么查请求

`/var/log/osc-update.log`，每行 `[update] "GET /api/latest HTTP/1.1" 200 -`。
服务是 `Restart=always`，崩溃会自动拉起。

日志里出现 `ConnectionResetError: [Errno 104] Connection reset by peer` 通常是正常的：
`/api/download` 支持 `Range`，客户端（浏览器预取、`curl -r 0-1023`、发布脚本的首字节检查）
只取开头几 KB 就断开，服务端写 socket 时报这个错，不影响后续请求。

### 7. `TypeError: unsupported operand` / 页面 500

`notes.json` 必须是「版本 → 字符串数组」的 JSON 对象。写成 `{"0.4.3": "一句话"}`（字符串而不是数组）
时页面渲染会出错。发布脚本始终写数组，手改时照抄已有格式。

## 六、客户端对接要点（0.4.3 起）

App 侧 `UpdateChecker.java`：

- 请求 `https://oscupdate.jitaimei.top/api/latest`，比对 `versionCode` 与 `BuildConfig.VERSION_CODE`。
- 触发：启动时（24h 内最多一次）、`AlarmManager` 每 24 小时、设置页「检查更新」按钮。
- 确认更新 → `DownloadManager` 下载到 `getExternalFilesDir()/updates/` → 校验 sha256 →
  `FileProvider` 拉起系统安装器；Android 8+ 未授权时先跳「安装未知应用」设置页。
- 接口改动时保持 `versionCode`、`fileName`、`size`、`sha256` 字段语义不变，否则老客户端会校验失败。

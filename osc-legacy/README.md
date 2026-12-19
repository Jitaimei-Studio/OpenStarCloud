# osc-legacy — OpenStarCloud 轻量兼容后端（第一 + 第二里程碑）

给跑不了 Go 版 OpenList（Go 1.11+ 要求 Win7 起）的老系统用的**接口兼容**后端。
第一里程碑：浏览 / 下载 / 双前端；第二里程碑：写接口 + 大文件流式上传。
纯标准库、单进程多线程、Python 2.6/2.7 可跑；前端一行不改，只对着接口。

- 目标运行时：CPython **2.6 / 2.7**（Windows 2000 / XP / 7 / 10 均可）
- 依赖：**只有标准库**，不装任何 pip 包
- 前端：同一个 web 目录里同时伺服 **ES5 标准版**（根）和 **ES3 兼容版**（`compat/`）

实测环境：Windows 10 x64 + CPython 2.6.6 / 2.7.18（两个解释器都跑通了下面全部验收项）。
Win2000/XP 本体没有机器实测，但 2.6.6 就是那代系统上能装的最后一个 CPython。

---

## 1. 目录结构

```
osc-legacy\
├─ osc_server.py          服务本体（单文件，标准库）
├─ config.json            配置（首次启动自动生成，端口会写回）
├─ run.bat                一键启动
├─ README.md
├─ web\                   静态前端
│  ├─ index.html          ES5 标准版入口（默认 `/`）
│  ├─ app.js / admin.js / labels.js / style.css
│  ├─ vendor\             highlight.js / pdf.js
│  ├─ assets\icons\       favicon 等
│  └─ compat\             ES3 兼容版（入口 `compat/entry.html`、`compat/index.html`）
├─ testdata\              验收用测试目录（中文名/子目录/大文件/特殊字符）
├─ tests\
│  ├─ accept.py           验收脚本（登录→列表→下载→Range→静态页）
│  └─ make_testdata.py    重新生成 testdata
└─ logs\                  运行日志（不记录 token）
```

`web\` 的来源是 `olfp_front`：根目录的 ES5 那套 + `compat\` 的 ES3 那套，原样拷入。
只补了一个 `web\assets\icons\osc-icon-32.png`（原仓库缺这个文件，compat 页会引用它，补上避免 404）。

---

## 2. 快速开始

```bat
:: 方式一：双击
run.bat

:: 方式二：指定解释器
py -2.7 osc_server.py

:: 方式三：临时换端口 / 换配置
py -2.7 osc_server.py --port 9200
py -2.7 osc_server.py --config d:\osc\config.json
```

启动日志：

```
2026-12-13 18:01:49 [INFO] 挂载 / -> testdata
2026-12-13 18:01:49 [INFO] 前端目录: web
2026-12-13 18:01:49 [INFO] 配置已写回生效端口: ...\config.json
2026-12-13 18:01:49 [INFO] listening on 0.0.0.0:9179
```

然后浏览器打开 `http://<本机IP>:<端口>/`（现代浏览器得到 ES5 版，老浏览器会自动跳
`/compat/entry.html`）。

### 端口自动避让

- 默认 9178；被占用时依次试 9179、9180 … 最多 **+20**（共 21 个）
- 绑定成功后把**实际生效端口**写回 `config.json`（外壳读这个值显示在界面上）
- 监听地址固定 `0.0.0.0`，局域网可访问
- 21 个全被占用：日志打印尝试范围后退出，**退出码 1**

实测（本机 9178 被别的进程占着）：

```
[WARN] 端口 9178 不可用: [Errno 10048] 通常每个套接字地址...
[WARN] 端口 9178 被占用, 已回退到 9179 (尝试范围 9178..9179)
[INFO] listening on 0.0.0.0:9179
```

全占满时的实测输出与退出码：

```
[ERROR] 端口全部被占用, 已尝试 9210..9230 共 21 个端口; 最后一次错误: [Errno 10048] ...
EXITCODE=1
```

---

## 3. 配置 config.json

首次运行自动生成；改完重启生效。相对路径按 `osc_server.py` 所在目录解析。

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `port` | `9178` | 首选端口；实际生效端口会被写回这里 |
| `host` | `0.0.0.0` | 监听地址 |
| `roots` | `["testdata"]` | 存储根目录列表。**1 个**时挂在 `/`；**多个**时各自挂到 `/<目录名>`，`/` 列出各挂载点 |
| `admin_user` | `admin` | 管理员用户名 |
| `admin_password` | `admin` | 管理员密码（**请改**；留空表示禁止登录） |
| `site_title` | `OpenStarCloud` | 站点标题 |
| `announcement` | `""` | 站点公告（ES5 用 settings.announcement 显示） |
| `favicon` | `""` | 图标 URL（可留空） |
| `version` | `v4.2.10-osc-legacy` | `/api/public/settings` 的 version |
| `allow_indexed` | `true` | 允许游客列目录 |
| `allow_mounted` | `true` | 允许列出挂载点 |
| `site_header` / `site_footer` | `""` | `/api/site-custom-content` 的页头页脚 |
| `web_dir` | `web` | 静态前端目录 |
| `token_secret` | 随机 | 首次生成，用于 HMAC 签名；换掉等于让所有旧 token 失效 |
| `token_ttl_seconds` | `604800` | token 有效期（7 天） |
| `log_file` | `logs/osc-server.log` | 日志文件，`--no-log-file` 可关 |
| `download_chunk_size` | `65536` | 下载分块大小 |

多个存储根的例子：

```json
"roots": [
  { "name": "影视", "path": "D:\\media" },
  { "name": "备份", "path": "E:\\backup" }
]
```

---

## 4. 已实现接口

统一返回体（HTTP 200，业务码放 `code`）：

```json
{"code":200,"message":"success","data":{}}
{"code":404,"message":"object not found","data":null}
```

失败**不用 HTTP 500 丢 message**，一律 `HTTP 200 + code`，前端按 `code` 判断。
`/api/*` 之外的 `/d/`、`/p/`、静态文件是给浏览器直接用的，仍返回真实 HTTP 状态码
（404 / 403 / 416 / 206）。

| # | 接口 | 方法 | 状态 |
| --- | --- | --- | --- |
| 1 | `/api/public/settings` | GET | ✅ |
| 2 | `/api/auth/login` | POST | ✅ |
| 3 | `/api/me` | GET | ✅ |
| 4 | `/api/fs/list` | POST | ✅ |
| 5 | `/api/fs/get` | POST | ✅ |
| 6 | `/d/<path>?sign=` | GET/HEAD | ✅ 支持 Range/206 |
| 7 | `/`、静态文件 | GET/HEAD | ✅ ES5 + ES3 两套 |
| 8 | `/p/<path>` | GET/HEAD | ✅ 同一条文件管线，`Content-Disposition: inline` |
| 16 | `/api/fs/search` | POST | ✅ 本地文件名遍历（深度/节点/时间三重上限） |
| 附 | `/api/auth/logout` | POST | ✅ 无状态，直接返回成功（ES5 会调） |
| 附 | `/api/site-custom-content` | GET | ✅ 返回 `{header, footer}`（ES5 会调） |

### 4.1 GET /api/public/settings

```json
{"code":200,"message":"success","data":{
  "title":"OpenStarCloud","site_title":"OpenStarCloud",
  "announcement":"","favicon":"","version":"v4.2.10-osc-legacy",
  "allow_indexed":true,"allow_mounted":true
}}
```

`title` 和 `site_title` 都返回同一个值：任务书写 `title`，两套前端实际读 `site_title`。

### 4.2 POST /api/auth/login

请求 `{"username":"admin","password":"admin"}`，可选 `otp_code`（忽略）。

```json
{"code":200,"message":"success","data":{"token":"eyJlIjoxNzk3NzYwOTM4LCJwIjo0..."}}
```

- token = `base64url(payload).base64url(HMAC-SHA256)`，payload 含 `u/r/p/e`（用户名/角色/权限/过期时间）
- 无状态，重启服务不失效；改 `token_secret` 立即全失效
- 后续请求头：`Authorization: <token>`（**不加 Bearer**，加了也认）或 cookie `osc_token`（ES3 就是这么存的）
- 密码错：`code 401`，`message: "username or password is incorrect"`

### 4.3 GET /api/me

游客 `permission=5376`（没有 bit3 写位）、`role=0`；管理员 `role=2`、`permission=4294967295`（全位）。

```json
{"code":200,"message":"success","data":{
  "id":1,"username":"admin","role":2,"permission":4294967295,
  "base_path":"/","disabled":false,"otp":false,"password":"",
  "sso_id":"","authn":"","groups":[],"group_names":[],"allow_ldap":false
}}
```

### 4.4 POST /api/fs/list

请求 `{"path":"/","password":"","page":1,"per_page":0,"refresh":false}`
（`per_page<=0` 返回全部；`page` 从 1 开始；路径带不带尾斜杠都认）

```json
{"code":200,"message":"success","data":{
  "content":[{
    "name":"中文文件.txt","size":38,"is_dir":false,
    "modified":"2026-12-13T18:01:17.672510+08:00",
    "created":"2026-12-13T18:01:17.671481+08:00",
    "sign":"YmZicP5Xpkcnbf2SsV1AbBSp1n_vjn8-","thumb":"","type":0,
    "hashinfo":"{}","hash_info":{}
  }],
  "total":6,"readme":"","header":"",
  "write":false,"write_content_bypass":false,
  "provider":"osc-legacy",
  "storage":{"mount_path":"/","driver":"Local","order":0,"status":"work"}
}}
```

- 目录 `type=1, size=0, sign=""`；文件 `type=0`
- 排序：目录在前，然后按名字（不区分大小写）
- 游客 `write=false / write_content_bypass=false`（ES3 的 `canWrite()` 靠这两个值判断只读）；
  管理员两者都 `true`
- 错误：`404 object not found`（不存在）、`400 not a directory`（对文件列目录）

### 4.5 POST /api/fs/get

请求 `{"path":"/中文文件.txt","password":""}`，返回同上的文件信息 + `raw_url`：

```json
{"code":200,"message":"success","data":{
  "name":"中文文件.txt","size":38,"is_dir":false,
  "modified":"...","created":"...","sign":"...","thumb":"","type":0,
  "hashinfo":"{}","hash_info":{},
  "raw_url":"/d/%E4%B8%AD%E6%96%87%E6%96%87%E4%BB%B6.txt"
}}
```

### 4.6 GET /d/&lt;path&gt;?sign=

- 逐段 percent-decode（UTF-8）；`+` 保持字面 `+`（不按空格处理），`#`/`%` 必须先编码
- **Range 支持**：`bytes=0-9`、`bytes=100-`、`bytes=-10` → `206` + `Content-Range` + `Content-Length`；
  非法/越界 → `416` + `Content-Range: bytes */<size>`
- 无 Range → `200` + `Content-Length` + `Accept-Ranges: bytes`
- 中文文件名的下载名走 RFC 5987：`Content-Disposition: attachment; filename="???.txt"; filename*=UTF-8''%E4%B8%AD...`
- 目录 → `400`；不存在 → `404`（都是 JSON 错误体 + 真实 HTTP 状态）
- `sign` 现在只是"生成但暂不校验"（游客可读模型），见第 8 节

### 4.7 GET /p/&lt;path&gt;

和 `/d/` 共用同一条读文件管线（同样支持 Range/HEAD），区别只是
`Content-Disposition: inline`，让浏览器能直接显示图片/PDF，而不是弹下载框。

### 4.8 写操作（第二里程碑）

所有写接口都要求 `Authorization: <token>`（或 cookie `osc_token`）**且** `permission & 8`
（管理员 `4294967295` 满足）。未登录 → `code 401`，权限不够 → `code 403`。

| 接口 | 方法 | 请求体 |
| --- | --- | --- |
| `/api/fs/mkdir` | POST | `{"path":"/父目录/新目录"}` |
| `/api/fs/rename` | POST | `{"path":"/旧路径","name":"新名字","overwrite":false}` |
| `/api/fs/remove` | POST | `{"dir":"/父目录","names":["a","b"],"follow_seed":false}` |
| `/api/fs/move` | POST | `{"src_dir":"/a","dst_dir":"/b","names":["x"],"overwrite":false}` |
| `/api/fs/copy` | POST | 同 move |
| `/api/fs/put` | PUT/POST | 裸 body，目标路径在 `File-Path` 头（URL 编码） |
| `/api/fs/form` | PUT/POST | `multipart/form-data`，字段 `file`，目标同上 |
| `/compat-upload?p=&o=` | POST | ES3 上传页的表单桥接（见下） |

成功统一 `{"code":200,"message":"success","data":null}`（copy/move 返回 `data={"message":""}`）。
常见错误码：`401` 未登录 / `403` 越权或穿越 / `404` 源不存在 / `409` 目标已存在 /
`400` 名字非法或目录套目录 / `507` 磁盘满 / `500` 其它 IO 错误。

**上传（大文件）**

- `File-Path: encodeURIComponent("/目录/文件名.ext")`，`Overwrite: true|false`
- `PUT /api/fs/put`：body 就是文件原始字节；`PUT /api/fs/form`：multipart，取 `file` 字段
- **流式落盘**：每次从 socket 读 4MB 直接写盘，临时写 `目标名.oscpart`，成功后 rename 覆盖。
  列表里会自动隐藏 `*.oscpart`，上传失败/中断会被删掉，不会留垃圾
- **分片续传**：带 `Content-Range: bytes start-end/total` 时按偏移 `seek` 写入，
  最后一片 `truncate` 收尾；适合断点续传/多片并发（本项目不分片，客户端自己分）
- `Last-Modified`（毫秒或秒）会写回文件 mtime
- 实测：传 64MB 文件，服务进程 RSS 从 20.3MB → 峰值 27.0MB → 21.5MB，
  也就是**没有把整个文件读进内存**（4MB 缓冲 + 0.25MB multipart 缓冲）

**ES3 / IE5 的上传桥接**

`compat/upload.html` 在老 IE 里是"表单 + 隐藏 iframe"，提交到
`/compat-upload?p=<encodeURIComponent(目标路径)>&o=0|1`，由服务端转成同一条上传管线。
返回的是一张 HTML 页，把 JSON 信封放在 `<pre>` 里（前端读 iframe 的 `innerText` 再截 `{...}`）：

```html
<pre>{"code": 200, "message": "success", "data": null}</pre>
```

认证走 cookie（表单提交带不了自定义头），所以服务端同时认 `Authorization` 和 `osc_token` cookie。

### 4.9 POST /api/fs/search

请求 `{"parent":"/","keywords":"中文","scope":0,"page":1,"per_page":50,"password":""}`，
`scope`：0=全部、1=只看文件夹、2=只看文件。纯本地遍历文件名（大小写不敏感），不建索引。

`data.content[]` 与 `fs/list` 同字段，另加 **`parent`**（所在目录，两套前端都读它来拼完整路径）；
`data.total` 为命中总数。分页 `page`/`per_page`（`per_page` 上限 500）。

防止深目录卡死：`depth <= search_max_depth(12)`、`nodes <= search_max_nodes(20000)`、
`时间 <= search_max_seconds(3s)`、命中 `<= search_max_results(2000)`，任一触顶立即停，
返回已找到的部分结果并置 `data.partial = true` + `data.hint`（日志同时 WARN）。

### 4.10 还没实现的

`/api/task/*`、`/api/share/*`、`/api/admin/*`、`/api/preview/*`：
未登录 → `code 401`，已登录 → `code 501 not implemented: <path>`，
前端会把 message 显示在顶部，不会出现 HTML 404 页。

---

## 5. 静态前端（ES5 + ES3 两套）

| 路径 | 内容 |
| --- | --- |
| `/` → `web/index.html` | ES5 标准版（现代浏览器） |
| `/compat/entry.html`、`/compat/index.html` | ES3 兼容版（老 IE/老内核） |
| `/app.js`、`/style.css`、`/vendor/...` | ES5 资源 |
| `/compat/compat.js`、`/compat/compat.css` | ES3 资源 |

- 根路径给 ES5 版，它自带能力探测：缺 `fetch`/`Object.assign`/`Array.from`/`Element.closest`
  或 localStorage 不可用 → 自动跳 `/compat/entry.html`
- 目录无尾斜杠会 301 到带斜杠（`/compat` → `/compat/`），带不带都认
- Content-Type 已按扩展名映射，且 **`.js` 一律 `text/javascript`**（IE5 只认这个，
  `application/javascript` 会让脚本静默不执行、整页卡在"正在加载"）；
  覆盖 `js css svg woff woff2 ico json png jpg gif webp html txt md pdf mp4 mp3` …
  文本类统一带 `charset=utf-8`
- 静态文件也不允许越界（`..`、`%2e%2e`、盘符、`CON/NUL` 等设备名一律拒绝）

---

## 6. 安全

- **路径越界**：`..` 在根内回退，越过根 → `403`；再用 `realpath` 做二次containment 校验，
  符号链接/junction 逃逸也拦；`CON`/`NUL`/`COM1` 这类设备名拒绝
- **未登录只读**：所有写接口先校验 token（`401`），再校验 `permission & 8`（`403`）
- **写操作**：`names` 只接受单段文件名（`/`、`\`、`..`、控制字符、`CON/NUL` 设备名一律拒绝）；
  copy/move 会拦"把目录塞进自己的子目录"；rename 默认不覆盖（要 `overwrite` 显式开）；
  remove 碰到符号链接/junction 只删链接本身，不递归进目标
- **上传**：先写 `名.oscpart` 再原子 rename 覆盖，中断/失败自动删除临时文件；
  列表隐藏 `*.oscpart`；必须有 `Content-Length`（不会盲读到 EOF）
- **token 不进日志**：访问日志只记 `METHOD /path`，query 一律打码成 `?<redacted>`；
  日志里搜不到 `eyJ`（token 前缀）/`Authorization`/`token=`
- **密码比较**：常数时间比较（自己实现，2.6 没有 `hmac.compare_digest`）
- 目录列表不隐藏文件（没有 `hide_files` 实现），需要的话加在 `_dir_items()`

> 已知取舍：`config.json` 里 `admin_password` 是明文，且本后端**只监听局域网**、没有 HTTPS。
> 只适合内网/老系统小环境；要暴露到公网请套一层反向代理 + TLS。

---

## 7. 验收

```bat
:: 服务先起来（另开一个窗口）
run.bat

:: 另一个窗口跑验收（自动从 config.json 读端口）
py -2.7 tests\accept.py

:: 或指定端口
py -2.7 tests\accept.py --port 9179
```

实测结果（CPython 2.6.6 与 2.7.18 各跑一遍，**PASS 45 / FAIL 0**）：

```
target: http://127.0.0.1:9179
python: 2.7.18
[ OK ] GET /api/public/settings           http=200 code=200 title='OpenStarCloud' version='v4.2.10-osc-legacy'
[ OK ] POST /api/auth/login (错误密码)        http=200 code=401 message='username or password is incorrect'
[ OK ] POST /api/auth/login (正确密码)        http=200 code=200 token_len=110
[ OK ] GET /api/me (游客)                   http=200 code=200 permission=5376 role=0
[ OK ] GET /api/me (管理员)                  http=200 role=2 permission=4294967295 bit8=True
[ OK ] POST /api/fs/list (根目录)            http=200 code=200 total=6
[ OK ] fs/list 中文子目录 (带/不带尾斜杠)   code=200 n=1 | code=200 n=1
[ OK ] fs/list 分页 per_page=2              content=2 total=6
[ OK ] fs/list 不存在路径                      http=200 code=404 message='object not found'
[ OK ] POST /api/fs/get                   http=200 raw_url='/d/100%25%E6%B5%8B%E8%AF%95%2Ba%23b%20...'
[ OK ] GET /d/<文件名> 下载                 http=200 bytes=27 content-length=27 与磁盘一致=True
[ OK ] GET /d/ Range bytes=0-9 -> 206     http=206 bytes=10 Content-Range='bytes 0-9/27'
[ OK ] 大文件 Range 偏移校验                  http=206 Content-Range='bytes 100-199/8388608' 字节逐位一致
[ OK ] GET /d/ Range bytes=-10 -> 206     http=206 Content-Range='bytes 8388598-8388607/8388608'
[ OK ] GET /d/ 越界 Range -> 416            http=416 Content-Range='bytes */8388608'
[ OK ] HEAD /d/ 大文件                       http=200 body=0 Content-Length=8388608
[ OK ] 特殊字符名 (#, %, +)                   http=200 内容一致=True
[ OK ] 路径穿越被拒绝                        /d/..%2fconfig.json->403 等 4 项全部 403
[ OK ] GET / -> ES5 标准版                   http=200 bytes=34121 引用app.js=True
[ OK ] GET /compat/index.html -> ES3      http=200 bytes=5286 引用compat.js=True
[ OK ] 静态资源 MIME (js/css/ico/png/json)   10/10 ok
[ OK ] .js + 查询串 = text/javascript        5/5 ok (IE5 可执行)
[ OK ] 未登录写操作 -> 401                  http=200 code=401 message='unauthorized'
[ OK ] POST /api/fs/mkdir                 http=200 code=200 目录已建=True
[ OK ] mkdir 同名 -> 409                    code=409 message='object already exists'
[ OK ] 上传 PUT /api/fs/put (8MB 流式)        http=200 code=200 落盘=8388608 字节 sha一致=True
[ OK ] 上传 PUT /api/fs/form (multipart)    http=200 code=200 sha一致=True
[ OK ] 分片上传 Content-Range (2 片)           片1=200 片2=200 合并sha一致=True size=8388608
[ OK ] 上传后无 .oscpart 残留                   names=['chunk.bin', 'form.bin', 'put.bin']
[ OK ] POST /api/fs/rename                code=200 新名存在=True 旧名已消失=True
[ OK ] POST /api/fs/copy                  code=200 源还在=True 副本已建=True
[ OK ] POST /api/fs/move (覆盖)             code=200 源已移走=True
[ OK ] POST /api/fs/remove                code=200 form.bin已删=True sub已删=True
[ OK ] /compat-upload 桥接 (ES3)            http=200 响应含code200=True 落盘一致=True
[ OK ] 写操作路径穿越 -> 403                     code=403 message='permission denied'
[ OK ] 清理 /_accept                        目录已删=True
[ OK ] keep-alive 连续 POST                5 个连续 POST 全部 200, 连接复用正常
PASS 45 / FAIL 0
```

浏览器端实测（headless Edge 渲染真实页面，走真实接口）：

- `/compat/index.html` → 表格 6 行，`中文文件.txt 38.0 B` / `大文件.bin 8.00 MB` / `分类 目录/ <DIR>`，
  底部"共 6 项"，每行有"下载"链接
- 带 hash 进子目录 `#/%E5%88%86%E7%B1%BB%20%E7%9B%AE%E5%BD%95` → 面包屑 `根目录 / 分类 目录`、
  `.. 上级目录`、`子文件-测试.txt 28.0 B`、"共 1 项" —— 能列、能点开
- 下载链接实际形态：`/d/%E5%A4%A7%E6%96%87%E4%BB%B6.bin?sign=GY4E...`（中文逐段编码、sign 带在 query）
- `/`（ES5）同样列出 6 项，`/d/` 链接含 `100%25%E6%B5%8B%E8%AF%95%2Ba%23b%20...`，`%`/`+`/`#` 全对

### 手动 curl 抽查

```bat
curl -s http://127.0.0.1:9178/api/public/settings
curl -s -X POST http://127.0.0.1:9178/api/auth/login -H "Content-Type: application/json" -d "{\"username\":\"admin\",\"password\":\"admin\"}"
curl -s -X POST http://127.0.0.1:9178/api/fs/list -H "Content-Type: application/json" -d "{\"path\":\"/\",\"page\":1,\"per_page\":0}"
curl -s -D - -o out.bin -H "Range: bytes=0-99" "http://127.0.0.1:9178/d/%E4%B8%AD%E6%96%87%E6%96%87%E4%BB%B6.txt"
curl -s -o NUL -w "%{http_code}\n" http://127.0.0.1:9178/                    :: 200 ES5
curl -s -o NUL -w "%{http_code}\n" http://127.0.0.1:9178/compat/index.html   :: 200 ES3
```

> Windows 的 `curl.exe` 在 PowerShell 里直接写 `-d '{...}'` 会被参数解析吃掉引号，
> 用 `--data-binary "@body.json"` 最稳。

---

## 8. 这一版缺什么（下一里程碑）

**没做，会报 501 或功能不可用：**

1. **写操作**：`/api/fs/mkdir /rename /remove /move /copy /put /form`（上传、新建、重命名、删除、移动、复制）
2. **搜索**：`/api/fs/search`（前端搜索页会报错）
3. **分享**：`/api/share/*`、`/sd/<sid>/<path>`
4. **任务队列**：`/api/task/*`（前端管理页的任务列表）
5. **管理后台**：`/api/admin/*`（站点设置、用户、存储管理）；ES5 管理页进去大多会是 501
6. **预览转换**：`/api/preview/convert`、`/api/preview/page`（office/pdf 转图片）；PDF/图片/文本预览不依赖它
7. **缩略图**：`thumb` 恒为空字符串
8. **签名校验**：`sign` 现在只生成不校验；正式版应改成 `/d/` 必须带有效 sign 或已登录
9. **目录密码**、**多用户/角色**、**HTTPS**、**限速**、**断点续传的 ETag/If-Range**（Range 本身有）
10. **隐藏文件规则**（`hide_files`）、**readme/header 的 Markdown**（现在返回空串）
11. 空目录的自动索引页（静态目录不给 autoindex，只有 `index.html`）

**已知行为差异（有意为之）：**

- `/api/*` 的错误一律 `HTTP 200 + code`，这是任务书要求；`/d/`、`/p/`、静态文件仍用真实 HTTP 状态码
- `/p/` 不是 302 到 `/d/`，而是同一条管线 + `inline`：这样浏览器能直接显示图片/PDF，
  而且 Range 继续有效（302 会丢 sign 并强制下载）
- `permission` 管理员给 `4294967295`（全位），游客 `5376`（与前端注释一致）

---

## 9. 兼容性备注

- 代码按 **Python 2.6 语法**写：没有 f-string、没有 `{k:v for ...}`、没有 `{1,2}` 集合字面量、
  没有 `argparse`/`OrderedDict`/`.format()`，`except ... as e` 这种 2.6 就有的才用
- 同一份代码在 **2.6.6** 和 **2.7.18** 上都跑完了 45 项验收（含写接口与大文件上传）
- Windows 文件名：用 `os.listdir(unicode)` / `open(unicode)`，中文、空格、`#`、`%`、`+`、
  非 GBK 字符（实测 U+1D54A）都能读写
- 单进程 `ThreadingMixIn`，每连接一个线程，`daemon_threads=True`；不追求并发性能
- `allow_reuse_address=False`：Windows 上 `SO_REUSEADDR` 会让"端口已被占用"的 bind 也成功，
  那样端口避让就失效了，所以关掉它

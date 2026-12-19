# OpenStarCloud 共享接口与视觉契约

版本：0.1.0
适用：OpenStarCloud 标准版（Chromium 37+）与兼容模式（极致老设备）
后端：OpenList v4.x API（实测 v4.2.10）

本文件是两套前端共用的事实来源。接口、字段、工具函数签名和视觉规范如有变化，先改这里，再改各自实现。

---

## 1. 通用约定

- 部署形态：静态站与 OpenList 同源，前端直接请求相对路径 `/api/*`、`/d/*`。
- 请求编码：JSON 请求体统一使用 `Content-Type: application/json`；响应为 UTF-8 JSON。
- 认证头：登录成功后，后续请求统一带 `Authorization: <token>`，**不加 Bearer 前缀**。
- 成功信封：

```json
{"code":200,"message":"success","data":{}}
```

- 失败信封：

```json
{"code":500,"message":"错误说明","data":null}
```

- 前端判定：以响应体 `code === 200` 为成功，而不是只看 HTTP 状态码。任何 `code != 200` 都必须把 `message` 显示在页面顶部。
- 网络失败：XHR `status === 0`、超时、JSON 解析失败，统一视为失败，给出中文提示。
- 游客访问：OpenList 可以配置为允许游客读取部分目录；未登录时列表接口也可能返回 `code: 200`。

---

## 2. 接口清单

### 2.1 站点信息

```http
GET /api/public/settings
```

请求体：无。

成功响应关键字段（`data` 内字段很多，前端只依赖以下字段）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `site_title` | string | 站点标题，例如 `星辰网盘3.9`；用于页头副标题和 `document.title` |
| `favicon` | string | 站点图标 URL，可能是绝对地址或站点相对地址；用于 `<link rel="icon">` |
| `announcement` | string | 站点公告；当前前端不消费，公告优先用列表接口的 `readme` |
| `version` | string | OpenList 版本信息 |

示例：

```json
{
  "code": 200,
  "message": "success",
  "data": {
    "site_title": "星辰网盘3.9",
    "favicon": "https://example.com/icon.jpg?sign=xxx",
    "version": "v4.2.10"
  }
}
```

错误码：`500`（服务异常）。读不到时前端不应阻塞文件列表，只在顶部提示“读取站点信息失败”。

### 2.2 文件列表

```http
POST /api/fs/list
Content-Type: application/json
Authorization: <token>   # 游客可省略
```

请求体：

```json
{
  "path": "/",
  "password": "",
  "page": 1,
  "per_page": 0,
  "refresh": false
}
```

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | string | 是 | 目录绝对路径，以 `/` 开头；根目录为 `/` |
| `password` | string | 是 | 目录密码，当前前端固定传空字符串 |
| `page` | number | 是 | 页码，当前前端固定 `1` |
| `per_page` | number | 是 | 每页数量，`0` 表示由服务端返回全部 |
| `refresh` | boolean | 是 | 普通浏览传 `false`；用户点“刷新”传 `true` |

成功响应 `data`：

```json
{
  "content": [
    {
      "name": "2024级新九年级",
      "size": 0,
      "is_dir": true,
      "modified": "2026-07-04T17:59:47.5547264+08:00",
      "created": "2026-07-02T15:28:27.0046423+08:00",
      "sign": "",
      "thumb": "",
      "type": 1,
      "hashinfo": "{}",
      "hash_info": {}
    }
  ],
  "total": 11,
  "readme": "公告纯文本",
  "write": true,
  "provider": "OpenList"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `content` | array \| null | 文件/目录数组；`null` 或缺失按空目录处理 |
| `content[].name` | string | 文件/目录名，不含父路径 |
| `content[].size` | number | 字节数；目录通常为 `0` |
| `content[].is_dir` | boolean | 是否目录；优先用这个字段判断 |
| `content[].type` | number | OpenList 类型，实测目录为 `1`；作为 `is_dir` 缺失时的兜底 |
| `content[].modified` | string | ISO 8601 时间，带时区 |
| `content[].created` | string | 创建时间 |
| `content[].sign` | string | 下载签名；目录通常为空字符串 |
| `content[].thumb` | string | 缩略图，当前前端不使用 |
| `total` | number | 总条数 |
| `readme` | string | 公告，可能是 Markdown 源文本；**当前前端只按纯文本渲染，只处理换行** |
| `write` | boolean | 当前用户是否可写；当前前端不消费 |
| `provider` | string | 存储提供方 |

下载 URL：

```text
/d/<path>?sign=<sign>
```

- `<path>` 必须逐段 `encodeURIComponent`，保留 `/`。
- `sign` 必须 `encodeURIComponent`。
- 新窗口打开：`target="_blank"`。
- 目录不下载，点击进入下一层。

错误码：

| code | HTTP 常见值 | 含义 | 前端处理 |
| --- | --- | --- | --- |
| `200` | 200 | 成功 | 渲染列表与公告 |
| `401` | 401 | 需要登录 / token 失效 / 目录密码错误 | 顶部报错；有 token 时清除；显示“去登录”提示，不自动弹框 |
| `403` | 403 | 无权限 | 顶部报错 + 空状态 |
| `404` | 404 | 路径不存在 | 顶部报错 + 空状态 |
| `500` | 500 | 服务端错误 | 顶部报错 + 空状态 |

### 2.3 登录

```http
POST /api/auth/login
Content-Type: application/json
```

请求体：

```json
{"username":"admin","password":"******"}
```

成功响应 `data`：

```json
{"token":"openlist-token-value"}
```

- 将 `data.token` 原样存入 `localStorage`，key 为 `openstarcloud_token`。
- 后续请求头：`Authorization: <token>`。
- 退出登录：删除本地 token 并重新请求当前目录（游客可读时继续浏览）。
- 当前前端不调用 `/api/auth/logout`，只做本地退出。

错误码：

| code | 含义 | 前端处理 |
| --- | --- | --- |
| `200` | 成功 | 保存 token、关闭弹窗、重新加载当前目录 |
| `401` | 用户名或密码错误 | 顶部 + 登录框内提示 |
| `500` | 服务端错误 | 顶部 + 登录框内提示 |

### 2.4 下载

```http
GET /d/<encoded-path>?sign=<encoded-sign>
```

- 由浏览器新窗口直接打开，前端不通过 XHR 读取。
- 上游可能返回 `302` 到对象存储或签名地址，也可能直接返回文件流；测试服务器原样转发。
- 不支持 Range、断点续传的前端逻辑；交给浏览器与 OpenList。

---

## 3. 前端工具函数契约

以下签名在 `app.js` 中实现，并挂到 `window.OpenStarCloud` 上，兼容模式可以直接复用或按签名重写。

### 3.1 `detectCapabilities()`

```js
var caps = detectCapabilities();
```

同步返回：

```js
{
  flex: true,          // 是否支持 display:flex（含 -webkit-flex 探测）
  flexWrap: true,      // 是否支持 flex-wrap（含 -webkit-flex-wrap）
  localStorage: true,  // 是否可读写 localStorage（会写入并清理探针）
  xhr: true,           // 是否存在 XMLHttpRequest
  json: true,          // 是否存在 JSON.parse / JSON.stringify
  classList: true,     // 是否存在 classList
  events: true,        // 是否存在 addEventListener 或 attachEvent
  touch: true,         // 是否疑似触摸设备
  history: true,       // 是否存在 history.pushState
  cssRgba: true        // 是否支持 rgba 背景
}
```

使用约定：

- `flex === false`：给 `<html>` 加 `no-flex` 类，CSS 切换到块级/浮动降级布局。
- `localStorage === false`：登录状态只保留在内存，UI 显示“临时模式/临时登录”。
- `xhr === false` 或 `json === false` 或 `events === false`：判定为致命，停止请求并显示“浏览器版本不受支持”。

### 3.2 `escapeHtml(value)`

```js
escapeHtml(value) -> string
```

- `null` / `undefined` 转成空字符串。
- 转义 `& < > " '`，输出可直接拼进 HTML 文本或双引号属性。
- 当前标准版页面所有数据都用 `textContent` / DOM API 渲染，**不使用 innerHTML**；本函数用于兼容模式中必须使用字符串模板的场景。

### 3.3 `formatSize(value)`

```js
formatSize(0)        // "0 B"
formatSize(1024)     // "1.00 KB"
formatSize(1048576)  // "1.00 MB"
formatSize(-1)       // "—"
```

- 入参按 `Number(value)` 转换。
- 非有限数或负数返回 `—`。
- 单位：`B KB MB GB TB PB`，超过 100 保留 0 位小数，10–99 保留 1 位，小于 10 保留 2 位。
- 目录不调用此函数，直接显示“文件夹”。

### 3.4 `requestJson(method, url, payload, token, onDone)`

```js
requestJson('POST', '/api/fs/list', body, token, function (result) {
  // result.ok / result.code / result.data / result.message
});
```

参数：

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `method` | string | `GET` / `POST` / ... |
| `url` | string | 相对路径，例如 `/api/fs/list` |
| `payload` | object \| null | 非空时 `JSON.stringify`，并设 `Content-Type: application/json` |
| `token` | string | 非空时设置 `Authorization: <token>`；登录请求传 `''` |
| `onDone` | function | 只回调一次 |

回调对象：

```js
{
  ok: true,          // 仅当 Envelope code === 200
  code: 200,         // 业务码；网络错误为 0
  data: {},          // data 原样
  message: "success"
}
```

行为约定：

- 超时 30 秒。
- XHR `status === 0`、`onerror`、`ontimeout`、`onabort` 都统一回调失败，不抛异常。
- 响应不是合法 JSON 对象时给出“服务器返回了无法解析的数据（HTTP xxx）”。
- `code != 200` 时保留上游 `message`。
- 只回调一次（内部 `finished` 标记）。

### 3.5 其他内部函数（建议兼容模式保持同名）

```js
normalizePath(path) -> "/a/b"
joinPath("/a", "b.txt") -> "/a/b.txt"
encodePath("/a/中文.txt") -> "/a/%E4%B8%AD%E6%96%87.txt"
buildDownloadUrl("/a/中文.txt", "sign") -> "/d/a/%E4%B8%AD%E6%96%87.txt?sign=sign"
pathParts("/a/b") -> [{name:"a",path:"/a"},{name:"b",path:"/a/b"}]
parentPath("/a/b") -> "/a"
formatModified("2026-07-04T17:59:47+08:00") -> "2026-07-04 17:59"
iconFor("movie.mp4") -> {kind:"video"}  // 图标由内联 SVG 生成
```

---

## 4. 视觉规范

主色与背景：

| 用途 | 色值 |
| --- | --- |
| 页面背景 | `#0b0f16` |
| 背景氛围光（蓝） | `rgba(47,107,255,0.20)` |
| 背景氛围光（橙） | `rgba(255,154,64,0.11)` |
| 卡片渐变起点 | `#171f2d` |
| 卡片渐变终点 | `#101621` |
| 主色 / 登录按钮 | `#3f7cff`，渐变到 `#2f68f0` |
| 主色浅文字 / 链接 | `#8eb8ff` |
| 主文字 | `#e7edf7` |
| 次级文字 | `#9eacc1` |
| 弱化文字 | `#78879e` |
| 极弱文字 | `#59677d` |
| 分割线 | `rgba(148,170,205,0.10)` |
| 成功 | `#47c68e` |
| 危险 / 错误 | `#f05e6f`，提示背景 `rgba(116,38,49,0.55)` |
| 文件夹图标底色 | `rgba(255,187,84,0.09)` |

圆角：

- 页面主卡片：`18px`
- 文件行图标：`12px`（42×42）
- 按钮：`10px`
- 登录/关于弹窗：`20px`
- 胶囊标签：`999px`

字号与行高：

- 品牌主标题：18px / 700（移动端 16px）
- 品牌副标题：11px / 400
- 文件主名：14px / 600 / 21px
- 尺寸与时间：12px / 400
- 文件移动端元信息：11px
- 公告：13px / 1.85
- 按钮：13px
- 页脚：11px

布局：

- 内容最大宽度：`1080px`；左右安全边距 20px（移动端 12px）。
- 顶栏高度：72px（移动端 64px）。
- 文件行最小高度：68px（移动端 62px）。
- 三列布局：名称弹性；大小 104px；修改时间 172px；操作 34px。
- 移动端隐藏大小/时间列，合并为文件名下方的一行“大小 · 修改时间”。
- 使用 flex 基础特性；**禁止 `gap`、`grid`、CSS 变量、`backdrop-filter`、`:is`、`:where`**。
- 不使用外部 CDN 字体、图标库、JS/CSS 资源。图标使用 emoji 或内联 SVG。

交互动效：

- 背景/边框/按钮过渡 130–150ms。
- 加载动画为 26×26 旋转圆环。
- 错误提示固定在页面顶部内容区，`role="alert"`，可手动关闭。
- 弹层遮罩使用半透明纯色，不使用模糊滤镜。

---

## 5. 兼容性红线

- 语法只用 ES5：`var`、`function`、`XMLHttpRequest`、回调；禁止 `let`、`const`、箭头函数、模板字符串、`class`、`Promise`、`async`/`await`、`fetch`、`Map`/`Set`、`for...of`、展开运算符、可选链、`**`。
- CSS 不使用变量、`gap`、`grid`、`backdrop-filter`、`:where`、`:is`、`position: sticky`。
- 不使用任何外部 CDN 资源。
- 所有服务端文本（文件名、公告、错误信息、站点标题）必须通过 `textContent` 或 `escapeHtml` 处理，禁止把未转义内容塞进 `innerHTML`。
- 兼容模式如果使用字符串模板，必须先调用 `escapeHtml`，再拼接到 HTML。

---

## 6. 当前验收环境

- OpenList：`http://192.0.2.25:5244/`，版本 `v4.2.10`。
- 测试前端：`http://127.0.0.1:8899/`，由 `test_server.py` 提供静态文件并代理 `/api/*`、`/d/*`。
- 游客访问：已验证 `POST /api/fs/list` 返回 `code: 200` 和 11 个根目录项；登录接口因没有可用账号，未做真实登录验证。

---

## 7. 默认入口与兼容模式约定（2026-12-01 追加）

ES5 版是默认入口，兼容版入口为 `/compat/entry.html`。

### 7.1 入口常量

`index.html` 的 `<head>` 内先于 CSS 和 app.js 执行：

```js
var COMPAT_ENTRY = window.OSC_COMPAT_ENTRY || '/compat/entry.html';
window.COMPAT_ENTRY = COMPAT_ENTRY;
```

- 默认：绝对路径 `/compat/entry.html`。
- 可改成相对路径：`compat/entry.html`、`../compat/entry.html`。
- 也可在页面加载前设置 `window.OSC_COMPAT_ENTRY` 覆盖，无需修改源码。
- 兼容版仓库需要实际提供该路径；ES5 版仓库不创建该文件。

### 7.2 能力探测

任一项缺失即跳转：

- `localStorage` 可读写（实际 set/get/remove 探针）
- `JSON.parse` / `JSON.stringify`
- `addEventListener`
- `XMLHttpRequest`
- `document.querySelector`
- `Array.prototype.forEach`
- `Object.keys`

行为：

```js
window.__OSC_UNSUPPORTED__ = true;
window.location.replace(COMPAT_ENTRY);
```

`app.js` 在末尾检查该标记，未通过时**不执行 init**，避免在不支持环境继续渲染。

### 7.3 页脚手动切换

页脚有一个“切换兼容模式”链接：

```html
<a class="footer-link" id="compat-link" href="/compat/entry.html">切换兼容模式</a>
```

`app.js` 会把 `href` 重置为 `window.COMPAT_ENTRY`，保证与入口常量一致。

---

## 8. 窄屏与视觉规范 v2

### 8.1 窄屏行为（JS 驱动）

- 阈值：`window.innerWidth < 720`。
- 启动时与 `window.onresize`（100ms 防抖）重新计算。
- 给 `<html>` 加 `layout-mobile`，宽屏移除。
- 不依赖媒体查询完成关键布局；旧内核也能切换。
- 单列布局；文件表格只保留名称与大小；修改时间、上传、新建、下载、分享、重命名、移动、复制、删除、排序、筛选、搜索、视图切换收进“更多”折叠。
- “更多”按钮 `#more-toggle` 切换 `.actionbar.more-open`。

兼容版建议遵循同一类名 `layout-mobile` 和 `more-toggle` 约定，便于两套 UI 合并。

### 8.2 视觉 token 更新

| 用途 | 色值 |
| --- | --- |
| 页面底色 | `#0b0f16` |
| 卡片底色 | `#131a26` |
| 次级表面 | `#101722` |
| 悬浮行 | `#172131` |
| 边框 | `#232e40` |
| 主色 | `#3f7cff` |
| 主色 hover | `#5d93ff` |
| 主文字 | `#e8eef9` |
| 次级文字 | `#8393ab` |
| 弱化文字 | `#6f819b` |
| 成功 | `#47c68e` |
| 警告 | `#ffb14c` |
| 危险 | `#f05e6f` |

排版阶梯：10 / 11 / 12 / 13 / 14 / 20px；行高 1.5。表头 10px、大写、字距 1px。圆角：卡片 16px、控件 9px、胶囊 999px。控件全部有 hover / active / focus / disabled 状态，不使用外部字体、图标库或 CDN。

### 8.3 实际接口修正

任务接口实际为：

```text
GET  /api/task/<type>/undone
GET  /api/task/<type>/done
POST /api/task/<type>/cancel?tid=
POST /api/task/<type>/delete?tid=
POST /api/task/<type>/clear_done
POST /api/task/<type>/clear_succeeded
```

`<type>` 实测包括 `copy`、`upload`、`offline_download`、`move`、`decompress`、`seed`。
不要依赖 `/api/admin/task/*`；当前 Go 后端部分路径会落到 SPA HTML。

预览与分享代理：

- 预览：`/p/<encoded-path>?sign=`
- 分享下载：`/sd/<sid>/<path>`
- 归档：`/ad/`、`/ap/`、`/ae/`
- 反向代理需同时覆盖 `/api/`、`/d/`、`/p/`、`/sd/`。

---

## 9. 登录状态与可见性约定（2026-12-01 追加）

ES5 版与兼容版必须一致：

- 默认游客进入，不自动弹登录框。
- 只有用户点击文件列表下方的“登录”或顶部提示条的“去登录”链接，才打开登录框。
- 本地 token 存在时静默调用 `GET /api/me`；成功则恢复登录态，失败清除 token，不弹窗。
- 列表/操作返回 401/403 时，不弹窗；在页面顶部显示“需要登录才能执行该操作”，旁边提供“去登录”。
- 未登录时，以下内容必须从 DOM 移除，而不是仅用 `display:none` / `visibility` / `opacity`：
  - `#nav-admin` 管理入口；
  - 整个 `#admin-view`，并清空 `#admin-menu` / `#admin-content`；
  - 上传、新建文件夹、分享、重命名、移动、复制、删除按钮。
- 直接访问 `#/admin` 的游客应被带回文件列表，不渲染管理内容。
- 前台游客保留：列表、进入目录、预览、下载、搜索、排序、筛选、视图切换、主题切换。
- 登录后无需刷新页面，立即重建导航和操作按钮。
- 已登录但权限不足时按 permission 位隐藏：

| 操作 | bit |
| --- | --- |
| 上传 / 新建文件夹 | 8 |
| 重命名 | 16 |
| 移动 | 32 |
| 复制 | 64 |
| 删除 | 128 |
| 创建分享 | 16384 |

管理员 `role === 2` 直接放行。非管理员访问管理路由时只展示个人资料页，其余管理页面不生成内容。

---

## 10. Chrome 40 / Android 5 兼容补充（2026-12-01 追加）

### 10.1 已避免的 API

ES5 标准版源码不使用：

- `fetch`、`Promise`
- `Object.assign`
- `String.prototype.includes`、`String.prototype.startsWith`
- `Array.from`、`Array.prototype.find` / `findIndex`
- `Element.closest`
- `Map` / `Set` / `WeakMap`
- 箭头函数、`let` / `const`、模板字符串、class、展开运算符、可选链

替代：XHR 回调、`indexOf`、`substr`、普通 `for`、`parentNode` 循环。

### 10.2 能力探测与兜底

`index.html` 引导脚本检测：

- 核心 7 项缺失 -> 直接 `location.replace(COMPAT_ENTRY)`
- `fetch`、`Object.assign`、`String.prototype.startsWith`、`Array.from`、`Element.prototype.closest` 缺失 -> 先安装纯 ES5 兜底；安装后仍缺失才跳兼容版

兜底列表写入 `window.__OSC_LEGACY_SHIMS__`。这是为了 Android 5 直接运行 ES5 版，而不是被 `fetch` 等非必要 API 误跳走。

### 10.3 动态工具栏

写操作按钮不再写在 HTML 里，而是在 `buildWriteActions()` 中按当前会话生成：

- 没有 token -> `#write-actions` 为空，绝不生成上传/新建/分享/重命名/移动/复制/删除；
- 有 token + `/api/me` 成功 -> 按 permission 位生成；
- 退出登录 -> 立即清空 `#write-actions`；
- 同时从 DOM 移除 `#nav-admin`、`#admin-view`。

### 10.4 极小视口

- 宽度 `<720`：`layout-mobile`
- 宽度 `<720` 且高度 `<420`：额外 `layout-short`
- `layout-short` 压缩顶栏、路径栏、文件行，360×285 下可见约 3 行；
- 移动端核心字号最小 12px；
- 工具栏允许 wrap，测试 `scrollWidth === innerWidth === 360`。

---

## 11. 登录入口、管理退出与公告（2026-12-02 追加）

### 11.1 登录入口

- 顶部导航不再放登录按钮；文件列表下方为“登录/管理”，管理页顶栏右侧为“退出登录”。
- 文件列表下方、页脚上方放居中低调文字按钮：
  - 游客：文字“登录”，点击打开登录框；
  - 已登录：文字“管理”，点击进入 `#/admin`（非管理员落到个人资料页）。
- 登录成功后停留在当前文件列表，不自动跳管理页。
- 底部入口随 token 状态即时切换，无需刷新。

### 11.2 管理页退出

- 管理页顶栏右侧“退出登录”（`#admin-logout-top`），随顶栏布局，不使用 fixed。
- 点击后清除 token、退出登录、回到文件列表，底部还原“登录”。
- 管理页显示时给 `<html>` 加 `admin-mode`，隐藏顶部主题/状态，避免与固定退出按钮冲突。
- 游客直接访问 `#/admin` 仍然回到文件列表，管理视图不渲染。

### 11.3 站点公告

- 数据源只使用 `GET /api/public/settings` 的 `announcement`，不再使用列表 `readme`。
- 页面主体不再有 readme/公告区域。
- 固定右上角浅色圆角卡片，宽度 300px，标题“站点公告”，右上角 `×`。
- 窄屏 `max-width: calc(100vw - 16px)`，最大高度受限并内部滚动。
- 桌面位置在列表首行之上；窄屏贴近顶部，不覆盖列表第一行。
- 关闭状态只存在内存：
  - 点 `×` 后当前页面会话不再出现；
  - 刷新页面后重新读取并显示；
  - 禁止写 localStorage 持久化关闭状态。
- `announcement` 为空时卡片不显示。

---

## 12. readme / header Markdown 渲染（2026-12-02 追加）

OpenList `POST /api/fs/list` 返回的 `data.header` 与 `data.readme` 都是 Markdown：

- `header` 渲染在文件列表上方；
- `readme` 渲染在文件列表下方，标题“说明”，可折叠；
- 不再用 `textContent` 原样输出。

纯 ES5 渲染器支持：

- `#` / `##` / `###` 标题；
- 加粗、斜体、行内代码；
- 链接、裸链接、图片；
- 无序/有序列表；
- 引用、分隔线、段落、换行、围栏代码块。

安全：

- 先 `escapeHtml` 整个输入；
- 仅渲染器生成的标签进入 `innerHTML`；
- 链接/图片只允许 `http:` / `https:` / 无协议相对路径；
- `javascript:`、`data:`、`mailto:` 等协议丢弃：链接保留文字，图片保留 alt；
- 链接统一 `target="_blank" rel="noopener noreferrer"`；
- 避免复杂嵌套正则，链接 URL 只允许一层括号。

样式：

- 标题层级、段落行距、列表缩进、引用左边条、代码块等宽字体和底色；
- 深色主题下正文/链接/代码对比度可读；
- 亮色主题单独覆盖；
- 移动端字号不小于 12px，图片 `max-width:100%`。

---

## 13. 布局、图标、弹层与动效补充（2026-12-02）

### 13.1 四档布局

- `layout-desktop`：>=1024
- `layout-tablet`：720–1023
- `layout-mobile`：360–719
- `layout-tiny`：<360；同时保留 `layout-mobile` 共享样式

`layout-tiny`：

- 顶栏只保留站名 + “更多”折叠按钮；
- 工具栏进入固定纵向菜单，含下载、刷新、排序、筛选、搜索、视图；
- 只保留名称列，行高 30px，点击区 >=28px；
- body 顶部/底部 safe padding 12px，容器左右 8px；
- 弹窗全屏；
- 六视口 scrollWidth 必须等于 innerWidth。

### 13.2 顶栏/后台

- 顶栏两级：`topbar-main`（logo+站名 / 主题+退出登录）+ `topnav`（文件 / 管理后台）；
- 只用 flex，禁止绝对定位/负 margin；两块间距 12px，导航间距 8px；
- 后台菜单项：18px 图标容器 + `margin-right:8px` + `flex:1` 文字；
- 管理员信息行：1px 分隔线 + 12px 间距；
- 窄屏 admin-head 纵向排列，操作按钮不与标题重叠；
- 网格项 `min-width:140px`，空间不足减列。

### 13.3 图标

- 顶栏/工具栏按钮：`<span class="ico">` 内联 SVG + `<span class="txt">` 文字；
- 主题：月亮/太阳 path + fill，文字“夜间/日间”；
- <360 只留图标，`title` / `aria-label` 补文字；
- SVG 不支持：给 `<html>` / `<body>` 加 `no-svg`，`.ico{display:none}`，文字始终可见；
- 文件类型图标：内联 SVG，不同颜色；缩略图 `thumb` 加载成功才显示，失败删除 img 回退类型图标。

### 13.4 弹层

- 所有 `.modal-dialog` 加 `.modal-panel`；
- 面板实色：`#131a26` / `#ffffff`，`background-image:none`，1px 边框；
- 遮罩只做 `rgba(0,0,0,.6)`；`no-blur` 时 `rgba(0,0,0,.85)`；
- `.modal.show .modal-panel{opacity:1!important}`；
- 禁止把 backdrop-filter 当作唯一背景。

### 13.5 公告主题

- 使用 `body.dark` / `body.light`，禁止 CSS 变量；
- 深色 `#131a26 / #e7edf7 / #243044`；
- 浅色 `#ffffff / #1b2b3a / #e3e8ef`；
- 标题、正文、关闭、小胶囊、链接分别两套颜色，0.2s 过渡；
- 3 秒自动收缩，悬停暂停，`×` 才永久关闭（仅本次会话）。

### 13.6 动效

- 现代：行 hover 0.15s、目录点击 0.18s、面板 0.2s、弹窗 0.2s、公告 0.2s、骨架 shimmer 1.2s、进度条 0.2s；
- `prefers-reduced-motion` 全部关闭；
- `legacy-ui`：动画/过渡时长为 0；仍保留图标+文字；`no-svg` 才退纯文字。

---

## 14. 兼容按钮、间距、弹窗横向与密码管理器（2026-12-02）

### 14.1 兼容模式按钮

- 顶栏主题按钮左侧 `#compat-btn`，图标 + “兼容模式”；
- 点击 `location.href = window.COMPAT_ENTRY || '/compat/entry.html'`，同标签；
- 与主题按钮同高/圆角/hover，间距 8px；
- <360 只留图标，`title`/`aria-label` 为“兼容模式”；
- 页脚原链接保留。

### 14.2 路径栏/工具条间距

- pathbar 右侧按钮 `min-width:64px; padding:0 12px; white-space:nowrap`；
- “更多/刷新”间距 12px，容器右侧 12px 内边距，允许换行且右对齐；
- actionbar 按钮 `margin:8px 10px 8px 0`，窄屏统一 10px。

### 14.3 弹窗横向

- action-dialog 宽度 `calc(100vw - 32px)`，max 560px，padding 16px；
- action-body `overflow-x:hidden`，只允许纵向；
- input/select/textarea `width:100%; max-width:100%`；
- textarea/pre-wrap + word-break；form-help break-word；
- body/modal `overflow-x:hidden`；需要横向滚动用 `.scroll-x`。

### 14.4 公告动画

- 展开 220ms ease-out：opacity、scale .9→1、translateY -8→0；
- 收缩 160ms ease-in，结束后再切胶囊；
- transitionend + 190ms setTimeout 兜底；
- 胶囊 hover 1.05 / active .97；
- legacy/reduced 直接切换。

### 14.5 登录表单

- 真 `<form method="post" action="/api/auth/login">`；
- username/current-password 的 name/autocomplete/type 完整；
- submit 按钮；submit 中 preventDefault 后 XHR；
- 成功后清空密码，保留用户名；登出不清用户名；
- 满足浏览器密码管理器识别条件。

### 14.6 无横向溢出

- 360、240、320、390、768、1280 全视口 `scrollWidth === innerWidth`；
- 360 编辑存储弹窗 `#action-body` client/scroll 均为 290；
- 1280 编辑存储弹窗 526/526，dialog 560。

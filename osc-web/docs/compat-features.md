# compat 兼容版 1.1.32 说明

> ES3 / IE5.0 基线；1.1.32 源码在 `compat-dev/`，**本机 `compat/` 与边缘 `/opt/openstarc/compat/` 同步 1.1.32**；改动在 `compat-dev/`，部署后同时覆盖本机。

## 1. 版本与目录约定

| 项 | 值 |
| --- | --- |
| 1.1.32 版本 | **1.1.32**（`compat-dev/compat.js` 的 `OSC_VERSION` 与 html 的 `?v=`） |
| 本机 `compat/` | **1.1.23，24 个文件，不再修改**（本机 5244/9178 的静态根） |
| 1.1.32 源码 | **`compat-dev/`**，28 个文件 |
| 边缘部署 | `192.0.2.25:5244`，`/opt/openstarc/compat/`，29 个文件 |
| 边缘服务 | systemd `openstarc`（本机 5244 → 上游 5245） |
| 目标环境 | IE5.0 / IE5.5 / IE6、旧 WebKit；ES3 子集 + DOM 0 + table 布局 |

新增页面（均在 `compat-dev/`，部署到边缘 `compat/`）：

| 文件 | 作用 |
| --- | --- |
| `admin.html` | 精简管理后台：登录、用户增删改、存储列表/启停/新建/删除、站点设置 |
| `search.html` | 关键字搜索输入框 + 结果列表 |
| `upload.html` | `<form target="隐藏iframe">` 上传页 |
| `browse.html` | 服务器目录选择窗口（Local 驱动根目录） |

服务端 `test_server.py` 增加 `POST /compat-upload`、`GET /compat-browse`（见 §5）。

## 2. 功能

### 2.1 文件 / 上传 / 下载 / 搜索 / 预览

| 能力 | 实现 | 接口 |
| --- | --- | --- |
| 列表 / 进目录 / 上级 / 刷新 | 保留 | `POST /api/fs/list` |
| 新建 / 重命名 / 删除 / 复制 / 移动 | 工具条 + 行内操作 | `/api/fs/mkdir|rename|remove|copy|move` |
| 上传 | 表单 + 隐藏 iframe，单文件，“上传中…” | `POST /compat-upload` → `PUT /api/fs/form` |
| 下载 | 行内「下载」/ 预览页「下载」，隐藏 iframe | `/d/<path>?sign=...` |
| 预览 | 图片/文本/PDF/Office；文本补 token、缺 sign 自动取 | `/api/fs/get`、`/api/preview/page` |
| 搜索 | `search.html` 输入 + 结果 | `POST /api/fs/search` |
| 存储新建 | 驱动下拉 + 目录选择 + 动态字段 + 单列表单 | `/api/admin/driver/list|info`、`/api/admin/storage/create` |
| 管理 | 用户/存储/站点设置 | `/api/admin/user/*`、`storage/*`、`setting/*` |

### 2.2 存储新建向导

- 驱动：`GET /api/admin/driver/list`（94 个），显示「中文名 (English)」。
- 字段：`GET /api/admin/driver/info?driver=<name>`；`bool`→复选框、`select`→下拉、`text`→textarea、`number`→数字框；不再编辑整段 JSON。
- Local 根目录：`browse.html` 新窗口 + `GET /compat-browse` 逐级进入，`window.opener` 回填绝对路径。
- 挂载路径：输入 + 常用路径下拉；提示“已存在会冲突”，保存前比对现有存储。
- 校验：必填、数字、Local 绝对路径、挂载路径重复；全部页内红字，无 alert。
- 布局：单列表格；通用字段可折叠。
- 管理入口只对 `role=2` 显示。

### 2.3 按目录写权限（1.1.27 核心修复，1.1.28 未改）

**判断顺序：**

1. 全局 `/api/me` 的 `permission & 8` 为真 → 可写；
2. 否则看**当前目录** `/api/fs/list` 的 `write`；
3. 只有 `/api/me` 拿不到时才退回 `data.write`；
4. 管理入口只看 `role === 2`。

**后端现状与实现细节：**

- 边缘对 guest 的 `data.write` 在**未授权目录也返回 true**，只有元信息“允许写入”的目录 `write_content_bypass=true`。
- 因此前端对“无 bit8 的游客”使用：`write === true && write_content_bypass === true` 作为该目录可写依据；
- 有 bit8 的用户（管理员/被授权用户）直接显示，不受 `write_content_bypass` 限制；
- 切目录时 `loadList` 会更新 `dirWrite/dirBypass` 并重新渲染工具条与行内操作，不沿用上一目录状态；
- 上传页也按同一规则判断；接口 403/500 页内提示「没有写入权限，请登录管理员账号」。

| 场景 | 写操作 | 底部 |
| --- | --- | --- |
| guest 5376，已授权目录（投稿） | 显示，可上传/新建/重命名/删除 | 「登录」 |
| guest 5376，未授权目录 | 隐藏 | 「登录」 |
| 普通用户 permission 含 bit3 | 显示 | 「退出」 |
| 管理员 role=2 且 bit3 | 显示 | 「管理」+「退出」 |

### 2.4 预览失败与降级（1.1.28）

- 失败时先 `OSC.probeUrl` 取页面接口 HTTP 状态/文本，再用 `/api/fs/get` 判断文件是否存在；
- 404 / `object not found` / `no raw url` → **“文件不存在或已被移动”** + 「返回列表」「下载原文件」；
- 502 / 转换失败 → **“无法在线转换”** + 「下载原文件」；
- 其它 → 显示 HTTP 状态码 + 短原因 + 「下载原文件」；
- 降级链：`/api/preview/page` → `/api/preview/convert`（PDF 直接透传，能出 PDF 就嵌 iframe）→ 再失败才显示错误卡片；
- 路径只编码一次、带前导 `/`、不双重编码；错误卡片同时打印：
  `文件路径`、`请求路径`、`文件是否存在`；
- 错误卡片在页内，不弹 alert；手机上标题、原因、按钮同屏（实测卡片底部 215px < 844px）。

### 2.5 中文文案与错误本地化（1.1.29）

- 存储驱动下拉全部中文名：`Local` → **本机存储**；不再显示 `(English key)` 后缀。
- 驱动字段标签中文，去掉 `(root_folder_path)` 这类英文 key；未收录字段把下划线转空格。
- 字段下方 help 全部中文；未收录字段用“扩展配置项，按服务商要求填写。”兜底，不再显示英文 help。
- 站点设置：`图标地址`（说明“站点左上角图标地址”）、`标签页图标`（说明“浏览器标签页图标地址，建议 32×32”）。
- 管理表格表头/角色值全中文：ID / 用户名 / 角色 / 权限位 / 状态 / 操作；角色值 管理员/访客/普通用户。
- 错误本地化：`object not found` → 文件或目录不存在；401 → 登录已过期，请重新登录；403 → 没有权限。
- 预览错误卡片的短原因也复用同一套本地化。

### 2.6 中英切换（1.1.30）

- 管理后台右上角增加「中文 / English」，在「文件浏览 / 退出」下一行；退出登录仍在上方。
- 语言存 cookie `osc_lang=zh|en`，刷新保持；无 cookie 时跟随 `navigator.userLanguage` / `navigator.language`，`zh` 开头中文，否则英文。
- 菜单、表头、按钮、字段标签、help、错误提示共用同一套 key 的 zh/en 两份值。
- 英文错误示例：`File or folder not found`、`Login expired, please sign in again`、`No permission`。

### 2.7 驱动字段穷举（1.1.30）

- `docs/driver-fields-dump.json`：94 个驱动、753 个 additional 字段、295 个唯一字段，含 name/type/default/help/options。
- `docs/driver-fields-i18n.json` + `compat-dev/driver-i18n.js`：一字段一条，label/help/options 均有中英值。
- 未收录字段 label：下划线转空格 + 首字母大写 + **（扩展字段）**；help 中文兜底“按服务商文档填写。”，不输出英文原文。
- options 枚举：`true/false`→是/否，`asc/desc`→升序/降序，`v1/v2`→第一版/第二版，`file_name...`→文件名等；未收录值保留原值并加“（可选值）”。
- 生成脚本：`_dump_drivers.py`（dump）、`_build_driver_i18n.py`（词表）；检查：`_check_driver_i18n.py`。
- 覆盖脚本 `_check_driver_i18n.py`：**753/753 字段（100%）**、**295/295 唯一字段**、**275/275 options**、**0 英文残留**。

### 2.8 页脚语言切换（1.1.31）

- 语言切换从管理后台顶栏移至页脚「关于」旁边，与「关于」「登录/管理/退出」同一行。
- 入口：列表页 `index.html` / `compat.html` / `mobile.html`、管理页、预览页。
- 点击写 `osc_lang` cookie 后立即 `location.reload()`；刷新保持。
- 无 cookie 时按 `navigator.userLanguage || navigator.language` 判断，`zh` 开头中文，否则英文。
- 管理后台顶栏不再有第二处入口。
- IE5 约束：只用 `document.cookie` 和 `getElementsByTagName`/`getElementById`，未用 `data-*` + `querySelector`、`fetch`、`localStorage`。

### 2.9 前台英文覆盖（1.1.32）

- 列表页：顶栏、搜索、表头、空行、分页、按钮、页脚、关于框全英文。
- 关于页：版本、兼容模式、兼容基线、返回标准版、调试按钮全英文。
- 页脚：`About / Sign in / Admin / Sign out / 中文 / English`；中文标签保留中文。
- 登录页：标题、说明、用户名/密码/动态码、两步验证提示、登录按钮全英文。
- 预览页：下载/打开/返回列表、上一页/下一页/第 N 页、下载原文件、错误卡片、PDF 转换提示全英文。
- 管理页：菜单/表头/字段/按钮/错误沿用 1.1.30 词表；登录页补齐。
- 自检：英文态抓可见文本并排除站点标题、公告、文件名、路径、语言链接“中文”，四页中文字符均为 **0**。

## 3. 未做项

- 多选/批量操作、上传百分比/断点续传/分片、一次多文件。
- 存储“编辑”（新建已完整；编辑仍需反填动态字段）。
- 站点设置全量编辑（只做名称/公告/logo/favicon）。
- 搜索分页/范围、分享/任务/索引/元信息/插件/备份。
- PDF 原生渲染、拖拽上传、右键菜单。

## 4. IE5 / ES3 限制

1. 禁用 `indexOf`、`forEach`、`JSON` 内建、`encodeURIComponent`、`addEventListener`、`documentElement`、`classList`、`querySelector`、模板字符串、箭头函数、`let/const`。
2. 网络：原生 XHR 优先，失败退回 ActiveX（Microsoft.XMLHTTP 等 4 个 ProgID）；同步请求；IE 需启用 ActiveX/可信站点。
3. DOM 0 事件；表单 + 隐藏 iframe 上传；隐藏 iframe 下载；无 `download` 属性。
4. token 存 Cookie `osc_token`（7 天），无 localStorage。
5. 目录选择用新窗口 + `window.opener`（不用 `showModalDialog`）。
6. CSS1 + 少量 CSS2，table 单列表单；低占用模式 50 行、普通 200 行。
7. IE5 TLS 栈老，现代仅 TLS1.2+ 的站点可能握手失败。

## 5. 服务端接口

### 5.1 `POST /compat-upload`

```text
表单 POST /compat-upload?p=<完整文件路径>&o=1
  -> Cookie osc_token -> Authorization
  -> PUT /api/fs/form（File-Path / As-Task / Last-Modified / Password / Overwrite）
  -> 响应固定 HTTP 200 + Content-Type: text/html; charset=utf-8
     无 Content-Disposition / X-Content-Type-Options: nosniff
     body 为朴素 HTML, JSON 文本放在 <pre>{...}</pre>
  -> 前端读 iframe 的 document.body.innerText 解析 code
```

错误分支（路径缺失/无权限/上游 403/500）同样返回 **200 + text/html**，`<pre>` 里是
`{"code":403,...}` 或 `{"code":400,...}`；这样老 IE 不会把响应当成附件下载。

### 5.2 `GET /compat-browse?path=...`

- 仅管理员（Cookie token 调 `/api/me`，`role!==2` → 403）。
- 只返回目录，最多 500 个；`{path,parent,dirs,total,truncated}`。
- 支持 Linux `/...` 与 Windows `C:\...`。

## 6. 验收结果（边缘，1.1.32）

### 6.1 静态检查

源码 `compat-dev/`：`tools/check_ie5.sh` 禁用 API/语法 grep **0 命中**；额外 ES5+ 检查 0；`node --check` 与全部 html 内联脚本通过；`OSC_VERSION='1.1.32'`。

### 6.2 边缘自动化

| 测试 | 结果 | 覆盖 |
| --- | --- | --- |
| `_test_1127_upload.py` | **6/6** | 上传页表单可见、上传成功、iframe 内 `<pre>` 含 `"code":200`；未授权目录表单隐藏 |
| `_test_1126_guest_dir.py` | **13/13**（1.1.26 目录权限） | 授权目录写入口/上传；切未授权目录写入口消失 |
| `_test_edge_1132_en.py` | **6/6** | 英文列表/关于/登录/管理/预览；残留中文统计 |
| `_test_edge_1131_footer.py` | **6/6** | IE5 UA 下列表/管理/预览页脚；中文/English 切换；刷新保持 |
| `_test_edge_1130_admin.py` | **26/26** | 中英切换/刷新保持；中文/英文存储与用户页；5 个驱动字段/help 中文；枚举中文 |
| `_check_driver_i18n.py` | **100%** | 94 驱动 753 字段 295 唯一字段 275 options，0 英文残留 |
| `_test_edge_1128_preview.py` | **6/6** | 现有 PDF 出图；不存在路径错误卡片；convert 降级 iframe |
| `_validate_edge_1129.py` | **34/34** | 页面/驱动/目录/上传 HTML/存储/权限字段 |
| `_test_edge_storage_ui.py` | 16/16（模块未改） | 驱动下拉、目录弹窗、WebDav 字段、创建+列表 |

关键结果：

- 授权目录 `/【投稿到链接2】`：guest `canWrite=true`，工具条「新建文件夹/上传」、行内「重命名/删除」，上传真实成功。
- 未授权目录 `/2024级新九年级`：guest `canWrite=false`，工具条无写入口，行内无写操作；DOM 中 `新建文件夹/上传/重命名/删除/复制/移动/管理` 均 **0 次**。
- 同一页面从授权目录切到未授权目录，写入口立即消失（不沿用上一目录状态）。
- guest 底部只有「登录」，无「管理」。

### 6.3 截图

| 场景 | 文件 |
| --- | --- |
| 授权目录：游客写操作可用 | `shots/edge-1126-authorized.png` |
| 上传前：表单页（无下载对话框） | `shots/edge-1127-upload-before.png` |
| 上传后：HTML 结果页（成功提示） | `shots/edge-1127-upload-after.png` |
| 未授权目录：写操作全部消失 | `shots/edge-1126-unauthorized.png` |
| 英文列表 | `shots/edge-132-list-en.png` |
| 英文关于 | `shots/edge-132-about-en.png` |
| 英文登录 | `shots/edge-132-login-en.png` |
| 英文管理 | `shots/edge-132-admin-en.png` |
| 英文预览 | `shots/edge-132-preview-en.png` |
| 列表页脚中文 | `shots/edge-131-footer-zh.png` |
| 列表页脚 English | `shots/edge-131-footer-en.png` |
| 管理页脚 | `shots/edge-131-admin-footer.png` |
| 预览页脚 | `shots/edge-131-preview-footer.png` |
| 存储表单中文 | `shots/edge-1130-admin-storage-zh.png` |
| 存储表单英文 | `shots/edge-1130-admin-storage-en.png` |
| 用户列表中文 | `shots/edge-1130-admin-users-zh.png` |
| 用户列表英文 | `shots/edge-1130-admin-users-en.png` |
| 驱动 Local 中文 | `shots/edge-1130-driver-Local.png` |
| 驱动 WebDav 中文 | `shots/edge-1130-driver-WebDav.png` |
| 驱动 123Pan 中文 | `shots/edge-1130-driver-123Pan.png` |
| 驱动 115 Open 中文 | `shots/edge-1130-driver-115-Open.png` |
| 驱动 S3 中文 | `shots/edge-1130-driver-S3.png` |
| 站点设置中文（图标/标签页） | `shots/edge-1129-admin-settings.png` |
| 用户列表中文表头 | `shots/edge-1129-admin-users.png` |
| 手机 PDF 预览正常 | `shots/edge-1128-pdf-ok-mobile.png` |
| 手机不存在文件错误卡片 | `shots/edge-1128-missing-mobile.png` |
| convert 降级 iframe | `shots/edge-1128-fallback-mobile.png` |
| 管理员写操作 + 底部「管理/退出」 | `shots/edge-perm-admin.png` |
| 存储向导：Local + 目录选择 | `shots/edge-storage-local.png` |
| 目录选择弹窗 | `shots/edge-storage-browse.png` |
| WebDav 字段变化 | `shots/edge-storage-webdav.png` |
| 创建成功后的列表 | `shots/edge-storage-created.png` |

### 6.4 预览接口（补充）

- `/api/preview/page`：PDF/Office 出图；失败返回 JSON（404/502 等）。
- `/api/preview/convert`：PDF 直接透传原文件（1.1.28 新增），Office 用 LibreOffice 转 PDF。
- HEAD 请求只回头不回 body（供前端探测状态，避免 76MB PDF 白传）。

## 7. 部署与回滚

### 7.1 边缘本次部署

```bash
cp -a /opt/openstarc/compat /opt/openstarc/compat.bak.20261211-004333
cp -a /opt/openstarc/test_server.py /opt/openstarc/test_server.py.bak.20261210-162348
# 1.1.32 从 compat-dev 上传（含 driver-i18n.js）
pscp -batch -hostkey SHA256:<REDACTED> -pw *** \
  -r "...\olfp_front\compat-dev\*" root@192.0.2.25:/opt/openstarc/compat/
```

### 7.2 回滚（边缘）

```bash
systemctl stop openstarc
rm -rf /opt/openstarc/compat
cp -a /opt/openstarc/compat.bak.20261211-004333 /opt/openstarc/compat
cp -a /opt/openstarc/test_server.py.bak.20261210-162348 /opt/openstarc/test_server.py
systemctl start openstarc
```

最近可用本地快照：`_snapshots\compat-dev-20261211-004328`（1.1.31）、`_snapshots\compat-dev-20261211-003423`（1.1.30）、`_snapshots\compat-dev-20261211-001222`（1.1.28）、`_snapshots\compat-dev-20261210-162039`（1.1.27）、`_snapshots\compat-dev-20261210-152750`（1.1.26）、`_snapshots\compat-dev-20261210-151457`（1.1.25）。

### 7.3 本机约定

`olfp_front/compat/` 与本机 5244/9178、边缘同步 1.1.32；以后每次改 `compat-dev/` 后，先部署边缘，再覆盖本机 `compat/`（29 个文件），最后验证三处版本一致。

## 8. 维护提示

- 写权限：先看 `/api/me` 的 `permission & 8`，再按当前目录 `write`（无 bit8 时要求 `write_content_bypass`）；`data.write` 只在 `/api/me` 取不到时兜底。
- 管理入口只看 `role=2`。
- 切目录必须重新取 list 并刷新工具条，不能缓存上一目录的写状态。
- 版本号只在 `compat-dev/compat.js` 的 `OSC_VERSION` 写死，html 的 `?v=` 同步改。

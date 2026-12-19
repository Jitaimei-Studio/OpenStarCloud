# IE9 支持清单（现状审计）

目标：IE9 至少能完成「打开首页 → 浏览列表 → 进目录 → 下载 → 查看文本/图片」。
当前代码是 ES5 语法，但运行时 API 和 CSS 布局仍按较新的移动浏览器编写。

说明：
- “当前用到”只统计 `olfp_front/app.js`、`style.css`、`index.html`、`vendor/`。
- IE9 = Internet Explorer 9，标准模式；兼容模式不纳入。
- 本轮只是清单，不改代码。

## 一、关键能力矩阵

| 能力 | IE9 支持 | 当前是否用到 | 用到位置 | 不支持会怎样 | 替代方案 |
| --- | --- | --- | --- | --- | --- |
| Flexbox | 不支持（IE10 才支持旧版 flex，IE11 才较完整） | **大量使用** | `style.css` 中 182 处 `display:flex`，顶栏、文件列表、工具栏、预览、弹层、关于页等 | 布局塌陷：按钮换行/错位、文件列表列对不齐、弹层内容堆叠 | 关键容器改用 `float`/`inline-block` + `clearfix`；非关键区域允许自然块布局。保留现有 flex 供现代浏览器使用，增加 `.no-flex`/IE9 class 覆盖 |
| `classList` | 不支持 | 探测使用 + 2 处直接用法 | `detectCapabilities()` 探测；`app.js` 中 `document.documentElement.classList` 等 | 直接调用会抛错；class 切换失败 | 统一走已有 `addClass/removeClass/hasClass`；把剩余直接 `classList` 改为该封装 |
| `XMLHttpRequest` | 支持基础 XHR | **大量使用** | `requestJson()`、`requestTextLimited()`、`requestBinary()`、上传、分享、管理接口 | 无法读取目录/文件 | 保留基础 GET/POST；不使用 `responseType`/`response` 的二进制能力，必要时用 `overrideMimeType('text/plain; charset=x-user-defined')` 逐字节转换 |
| `FormData` | 不支持 | 上传用到 | 上传相关函数（`new FormData()`） | 上传直接抛错 | IE9 禁用上传入口并提示「IE9 不支持上传，请用现代浏览器或下载」；不要调用 FormData |
| XHR 上传进度 | 不支持 `xhr.upload` | 上传进度用到 | `upload`/进度相关函数 | 进度条空白或报错 | IE9 禁用上传，不初始化进度逻辑 |
| `addEventListener` | 不支持（IE9 用 `attachEvent`） | 直接使用 11 处，部分已有兼容封装 | `on()` 有 `attachEvent` 分支；但 `document.addEventListener('click')`（模式菜单）、`window.addEventListener('scroll'/'resize')`、`touchmove`、`fullscreenchange` 等直接调用 | 启动阶段可能抛错，后续脚本不执行 | 所有直接调用改为 `on(target, ...)` 封装；`on()` 内部用能力检测选择 `addEventListener`/`attachEvent`；IE9 不支持的事件直接跳过 |
| `attachEvent` | 支持 | 兼容分支存在 | `on()` 函数 | 无 | 保留；事件对象需兼容 `window.event`、`srcElement`、`returnValue` |
| `querySelectorAll` | 支持（CSS2 选择器较完整，部分 CSS3 选择器有限） | 用到 | `document.querySelectorAll('.icon-text-btn')`、预览菜单/元素查询 | 选择器不支持时返回空或抛错 | 只用简单 class/id 选择器；必要时 `getElementsByClassName` + 过滤 |
| Array `forEach/map/filter/indexOf` | 支持（ES5） | 用到 `indexOf` 等 | 列表、筛选、权限、预览 | IE9 基本可用 | 保留；如需兼容 IE8 再加 polyfill，本目标不需要 |
| String `trim` | 支持（ES5） | 用到 `trimText()` 封装 | 表单、路径处理 | 可用 | 保留 |
| String `startsWith/endsWith/includes` | 不支持 | 当前未使用（已用 `indexOf`） | — | 无 | 禁止新增；继续用 `indexOf` |
| `JSON` | 支持（IE8+ 原生） | 用到 `JSON.parse/stringify` | 会话、位置、缓存、分享 | 一般可用 | 保留；若遇企业策略禁用，加载本地 json2 兜底 |
| `localStorage` | 支持（IE8+，受隐私/域限制） | 用到 | token、主题、视图、公告状态 | 存储失败会抛异常 | 已有 `storageGet/Set` 包装和 `caps.localStorage` 探测；所有访问继续走包装并 try/catch |
| File API / `FileReader` | 不支持（IE10+） | 用到 | 本地文件读取、Office 转换结果、压缩包内文件、上传 | 读取失败/抛错 | 文件预览在 IE9 降级为下载；`FileReader` 分支做能力检测；不执行上传 |
| Canvas | 支持（IE9 原生） | 用到 | PDF.js 预览 | PDF.js 2.x 在 IE9 上通常无法运行 | IE9 直接走图片模式；`createImagePdfPreview()` 用 `<img>`，不依赖 canvas |
| Touch 事件 | 不支持（IE9 桌面无 touch） | 用到 | 公告拖动、预览滑动、模式菜单关闭等 | 绑定 `touchstart/touchmove` 可能报错 | 用 `'ontouchstart' in window` 能力检测；鼠标事件作为主路径；无 touch 时跳过 |
| CSS 变量 `var(--x)` | 不支持 | 当前未使用 | — | 无 | 禁止新增；颜色/间距写死或用类覆盖 |
| CSS `calc()` | IE9 部分支持（部分属性/版本有限制） | 用到 31 处 | 宽度、弹层高度、图片模式高度、布局 | 部分尺寸失效或整条声明被忽略 | 为关键尺寸提供固定/百分比兜底；布局不依赖 calc 才能成立 |
| 媒体查询 | 支持（IE9 支持 CSS3 Media Queries） | 用到 21 处 | 响应式布局、窄屏工具 | 无（IE9 基本可用） | 保留；IE9 只按桌面宽度匹配 |
| CSS 渐变 | 不支持（IE10+） | 用到 34 处 | 背景、按钮、装饰 | 背景变纯色/透明，通常不影响功能 | 提供纯色 `background-color` 兜底；不把渐变当布局/可读性必要条件 |
| `position:fixed` | IE9 支持，但滚动/缩放时表现旧 | 用到 | 顶栏、公告、模式面板、预览工具 | 可能有轻微抖动 | 保留；弹层定位用 `getBoundingClientRect()` 计算 |
| `overflow:hidden` + body fixed 滚动锁 | 支持基础 CSS，但 `touch` 无 | 用到 | 新滚动锁 `lockPageScroll()` | 无 touch 不会触发 touchmove；鼠标滚动仍锁 | IE9 只走 body fixed/overflow 锁，跳过 touch 监听 |
| `history.pushState` / hash 路由 | IE9 不支持 pushState | 当前使用 hash 路由 | `#/`、`#/s/<id>` | hash 可用 | 保留 hash；不要切 History API |
| `matchMedia` | 不支持 | 当前未使用（CSS 媒体查询为主） | — | 无 | 用 `window.innerWidth` 判断 |

## 二、当前代码中的高风险点

1. **CSS flex 是最大风险**
   - 顶栏、文件行、工具栏、预览胶囊、关于页几乎都依赖 flex。
   - 仅靠现有 `.no-flex` 不足以覆盖全部页面。
   - 第一轮最小改造应优先：顶栏、文件列表、路径栏、下载/文本/图片预览。

2. **直接 `addEventListener`**
   - `bindPreviewModeMenuOutside()`、滚动锁、预览菜单、全屏事件存在直接调用。
   - IE9 会在这些位置抛 `Object doesn't support property or method 'addEventListener'`，中断后续初始化。
   - 必须全部改为 `on()` 或能力检测。

3. **二进制 XHR / FileReader**
   - PDF 预览、Office 转换、压缩包读取依赖 `FileReader`/`responseType`。
   - IE9 上应直接降级：PDF → 图片模式（仍可能失败则下载）；Office/压缩包 → 下载。

4. **上传**
   - `FormData` 在 IE9 不可用。
   - 上传按钮在 IE9 应隐藏或点击后提示不支持；不要进入上传流程。

5. **Canvas / PDF.js**
   - IE9 有 canvas，但 PDF.js 2.16 使用较新语法/API，实际不可用。
   - 应提前识别 IE9，跳过 pdf.js，直接图片模式或下载。

## 三、最小改造建议（下一步执行）

### A. 启动与事件
- 增加 IE9 检测：`document.documentMode === 9`。
- 给 `document.documentElement` 加 `ie9` class。
- 把所有直接 `addEventListener` 改为 `on()`；`on()` 内：
  - `addEventListener` 存在则用；
  - 否则 `attachEvent('on'+event, wrapper)`；
  - 包装事件对象：`target/srcElement`、`preventDefault/returnValue`、`stopPropagation/cancelBubble`。
- 无 touch 时全部 touch 绑定跳过。

### B. 布局
- 新增 `ie9.css`（或 `html.ie9` 作用域）：
  - 顶栏：`float:left` + `overflow:hidden`；
  - 顶栏操作区：`float:right`；
  - 文件行：`display:table`/`table-cell` 或 float 列；
  - 路径栏/按钮组：`inline-block` + `vertical-align:middle`；
  - 弹层：固定宽度、`max-width` 用百分比，不依赖 flex。
- 预览/图片模式不依赖 flex；图片 `width:100%;height:auto`。

### C. 网络与预览
- IE9 不上传：隐藏上传按钮/禁用并提示。
- PDF：IE9 直接跳过 pdf.js，先尝试 `/api/preview/page` 图片模式；失败显示下载。
- 文本：基础 XHR 读取；图片：`<img>`。
- 压缩包/Office：IE9 直接下载，不进入 FileReader/转换预览。

### D. 验证
- IE9 UA 无头打开首页，检查 `window.__OSC_ERRORS__` 为空。
- 进入一个目录、点击文本、点击图片、点击下载。
- 截图文件列表页。
- 注：当前环境没有真实 IE9 引擎；无头 Chromium 只能模拟 UA，不能等价验证 IE9 的 CSS/JS 引擎。最终仍需老板机器实测。

## 四、结论

- **能保留**：ES5 语法、基础 XHR、hash 路由、localStorage 包装、JSON、querySelectorAll、canvas 标签。
- **必须兜底**：flex 布局、addEventListener、触摸事件、CSS calc/渐变、FileReader/FormData、PDF.js。
- **IE9 第一优先级**：让页面初始化不抛错、列表能显示、目录能进、文件能下载、文本和图片能打开。
- 上传、Office/压缩包预览、PDF.js、模式面板等可作为 IE9 降级项。

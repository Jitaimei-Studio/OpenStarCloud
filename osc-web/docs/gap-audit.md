# 前端缺口审查（1.0.42 → 补齐验收）

审查对象：`olfp_front/`（`app.js` / `admin.js` / `index.html` / `style.css`）
参考实现：`_broken_1.0.41/`（对照用）
审查方式：代码通读 + Edge headless（CDP）实测几何/交互 + 截图。
时间：2026-12-04。
截图目录：`shots/audit-*.png`。

## 结论总览

| # | 项目 | 审查前现状 | 结论 |
|---|---|---|---|
| 1 | 「更多」入口彻底去掉 | 仍有 3 处入口：顶栏 `#tiny-more`、路径栏 `#more-toggle`、`#watch-menu` 弹层 | 已修 |
| 2 | 站点说明 / 元信息移到文件浏览区上方 | 卡片内部（路径栏之下）、标题写「元信息」、展开时标题占一整行 | 已修 |
| 3 | 预览全屏自动适应宽高 | 图片全屏不缩放（横屏 46vh、竖屏横向溢出被裁切），非全屏也溢出，且多出 43px 偏移 | 已修 |
| 4 | 后台「退出登录」在卡片右上角 | 只有顶栏一颗（在按钮排里）；侧栏卡片上的 `#admin-logout-head` 静态 DOM 里根本不存在 | 已修 |
| 5 | 关于页版本号读 `APP_VERSION` | `app.js` 已读 `APP_VERSION`；`index.html` 仍写死 `1.0.42` 占位 | 已收紧 |
| 6 | 复选框 18×18 | 全局规则已 18px 且实测 18×18（列表/网格） | 原本正确 |
| 7 | 顶部「文件 / 管理」上下文切换 | `#context-btn` 存在且仅登录可见；`#nav-admin-label` 游客也能看到且点击无反应 | 已修 |
| 8 | 公告胶囊 | 默认是展开大卡、窄屏被改成居中、未读点元素不存在、关闭状态不持久 | 已修 |
| 9 | 预览胶囊/无级缩放/全屏顶底栏/退出按钮 | 胶囊 3 秒才淡出、图片缩放 0.25 阶梯无滑杆、全屏顶栏与底栏被 `display:none !important` 永久隐藏 | 已修 |

## 1. 「更多」入口彻底去掉

- 审查前：`index.html` 顶栏 `#tiny-more`（文案「更多」，`aria-controls="watch-menu"`）、路径栏 `#more-toggle`、`#watch-menu` 弹层（文件 / 管理后台 / 兼容模式 / 关于 / 文件操作 / 退出登录）；`app.js` 有 `openWatchMenu/closeWatchMenu/updateWatchMenu/runWatchAction/setMoreOpen` 与 `ensureAdminNodes()` 动态造 `#watch-admin`；`style.css` 有 `.tiny-more`、`.watch-menu*`、`.more-toggle`、`body.watch-menu-open`、`.actionbar.more-open` 规则。
- 期望：文件浏览区不再出现任何「更多」按钮/菜单项，功能落到正确位置。
- 处理：删除上述 HTML 节点、JS 函数与绑定、CSS 选择器（58 条选择器条目）；功能去向：
  - 文件 / 管理后台 → `#context-btn`（仅登录可见）+ `#topnav` 的 `#nav-files` / `#nav-admin`
  - 兼容模式 → `#compat-btn`（窄屏强制可见）、页脚 `#compat-link`、关于弹层 `#about-compat`
  - 关于 → `.session-entry` 的 `#about-btn`
  - 文件操作（上传/新建/重命名/移动/复制/删除/分享/下载/刷新/视图/排序）→ FAB `#file-fab` / `#fab-panel`
  - 选择 → FAB「勾选模式」`setSelectMode(true)` + `#selection-bar`
  - 退出登录 → 侧栏卡片右上角（见第 4 项）
- 验收：1280 / 390 / 320 / 240 四档截图与 DOM 断言：`document.body.textContent` 不含「更多」，`button/a` 里没有文案为「更多」的节点。`shots/audit-10-nomore-*.png`。

## 2. 站点说明 / 元信息移到文件浏览区上方

- 审查前：`#header-panel` 是 `.browser-panel` 的子元素，排在路径栏/操作栏/搜索条之后；标题文案「元信息」；展开时标题与图标都显示。
- 期望：说明块在列表卡片之上的顶部区域；默认展开、可收起；收起只显示「站点说明」四个字，展开不显示标题字。
- 处理：`index.html` 把 `#header-panel` 移到 `#browser-view` 下、`.browser-panel` 之前，标题改「站点说明」；`app.js renderHeader()` 按 `state.headerCollapsed` 切换 `.collapsed`、图标 `−/＋`、`aria-label` 展开/收起站点说明；`style.css` 追加：`.md-header-panel .md-toggle-title{display:none}`、`.collapsed` 时显示标题、展开态工具栏 24px 高只留左侧一个「−」小图标（右侧留给公告胶囊）。
- 验收：DOM 断言 `panelParent=browser-view`、`aboveCard=true`、展开 `titleDisplay=none`、收起 `titleDisplay=block` 且只显示「站点说明」。`shots/audit-11-header-1280.png`、`shots/audit-12-header-collapsed-1280.png`。

## 3. 预览全屏自动适应屏幕宽高

- 审查前（390×844）：全屏后 `.preview-image` 仍 689×388（`max-height:46vh` 生效、`.preview-tier-720 .preview-image{max-width:1280px}` 压过 `max-width:100%`），横向溢出被裁切；844×390 横屏竖图只有 93×179。非全屏同样溢出。`.preview-stage` 顶部还多 43px（`.preview-pager` 用 opacity 隐藏但仍占位）。
- 期望：全屏按容器宽高自动缩放（横屏按高、竖屏按宽，不留大片黑边），退出全屏恢复原状。
- 处理（`style.css`）：`.preview-tier-* .preview-image{max-width:100%;max-height:56vh}`；全屏下 `.preview-stage{height:100%;padding:0}`、`.preview-image{max-width:100%;max-height:100%;object-fit:contain}`；`.is-original` 仍可 1:1；全屏 `display:none` 掉 `.preview-pager`（消掉 43px）。PDF 两条渲染路径（`mountPdfBlob()` 与 `previewBody()` 内联实现）原本已按横屏高度 fit，未改动。
- 验收：390×844 全屏图片 388×219（按宽铺满、上下留黑属正常），844×390 全屏竖图 202×390（按高铺满），退出后回到 350×220 舞台内的 348×196；PDF 全屏画布 372×527（按宽）。`shots/audit-20-*`、`shots/audit-21-*`、`shots/audit-22-*`。

## 4. 后台「退出登录」在卡片右上角

- 审查前：`index.html` 顶栏有 `#admin-logout-top`（与「管理/文件」同排，属按钮排）；`app.js ensureAdminNodes()` 只在 `#admin-view` 不存在时才注入 `#admin-logout-head`，而 `index.html` 静态就写了 `#admin-view`，所以侧栏卡片那颗按钮实际不存在（实测 MISSING）。
- 期望：卡片右上角 `top:16px; right:16px` 绝对定位，不在内容按钮排里。
- 处理：`index.html` 在 `.admin-side` 内加 `#admin-logout-head`，删除顶栏 `#admin-logout-top`；`app.js` 在 `bindEvents()` 绑定（带防重复标记），删掉原顶栏绑定；`style.css` 删除 13 条 `.admin-logout-top` 选择器条目。
- 验收：`#admin-logout-head` 位置 `top=16px right=16px`、`position=absolute`，落在 `.admin-side` 卡片 (74,119,222) 内，实际矩形 (211,136,68,28)；顶栏不再有退出按钮。`shots/audit-30-admin-logout-1280.png`、`shots/audit-31-admin-logout-390.png`。

## 5. 关于页版本号读 `APP_VERSION`

- 审查前：`app.js` 第 10 行 `var APP_VERSION='1.0.42'`；`openAbout()` 写 `#about-version`/`#about-version-card`/`#about-build`；`admin.js renderAbout()` 读 `window.OpenStarCloud.version`。但 `index.html` 里两处版本与构建时间写死。
- 期望：版本号单一来源，不写死。
- 处理：`index.html` 的 `#about-version`、`#about-version-card`、`#about-build` 占位改为 `—`，显示值全部由 `APP_VERSION` / `APP_BUILD_TIME` 注入。
- 验收：打开关于弹层，`window.OSC.version` = 1.0.42 = 弹层 pill = 卡片值；后台「关于」页「版本 1.0.42」。`shots/audit-40-about-version.png`。
- 备注：`index.html` 里仍有 3 处 `?v=1.0.42` 查询串，是静态资源缓存戳、不渲染版本号，保留。

## 6. 复选框 18×18 方框

- 审查前/后：`style.css` 全局 `input[type="checkbox"]{width:18px !important;height:18px !important;flex:0 0 18px}`；列表 `.check-cell`、网格 `.grid-check`、后台表单实测均 18×18，未出现整行宽条形。
- 结论：原本正确，未改行为（只在文档标注，避免后续全宽 input 规则回压）。

## 7. 顶部「文件 / 管理」上下文切换按钮

- 审查前：`#context-btn` 在 `.top-actions`，`updateContextButton()` 保证未登录隐藏、文案「管理/文件」随视图切换（1280 实测登录后 (1093,13,50,32) 可见）；但 `#topnav` 里是 `<span id="nav-admin-label">管理后台</span>`，游客也可见、点击无反应。
- 处理：`index.html` 改为真正的 `<button id="nav-admin" … is-hidden>`；`app.js ensureAdminNodes()` 去掉「改 span id」的偷懒写法（缺失时才创建），`updateAuthUI()` 按登录态显隐，`removeAdminNodes()` 不再删除导航项只隐藏；`index.html` 末尾兜底脚本也从「删除节点」改成「加 is-hidden」。
- 验收：游客 `#nav-admin` display=none、`#context-btn` display=none；登录后 `#nav-admin` (130,58,78) 可见、`#context-btn` 显示「管理」。`shots/audit-50-guest-nav-1280.png`、`shots/audit-51-logged-nav-1280.png`。

## 8. 公告胶囊

- 审查前：`loadSettings()` 拿到 announcement 直接 `expandAnnouncement()`（大卡）3 秒后自动收起；窄屏 CSS 把胶囊改成 `left:50%` 居中；`.announcement-mini.has-unread .announcement-dot` 有样式但 DOM 里没有 `.announcement-dot`；`closeAnnouncement()` 只改内存状态，刷新又出现。
- 期望：默认在右上角（胶囊）、可拖动、点一下展开、关闭后本会话不再出现、最小化保留未读点。
- 处理：
  - `index.html` 胶囊内加 `.announcement-dot`；
  - `state.announcementCollapsed` 默认 `true`；`loadSettings()` 走新增 `showAnnouncementCapsule(true)`（胶囊 + 未读点 + 卡片隐藏）；
  - 关闭写 `sessionStorage['openstarcloud_announcement_closed']='1'`，`init()` 读回；
  - `style.css` 窄屏 `.announcement-mini` 回到右上角（`top:64px; right:8px; left:auto`，压在说明卡片上沿、不遮正文），卡片 `top:72px`；补 `.announcement-dot` 基础样式。
- 验收（CDP 实测）：默认 `mini=is-open has-unread`、`dot=block`、卡片 `opacity=0`；点胶囊 → 卡片展开、未读点消失；点「−」→ 胶囊 + 未读点；点「×」→ 两者隐藏且 `stored=1`；刷新后仍隐藏；拖动从 (332,72) 到 (140,352) 并写入 `osc_ann_pos`，刷新后还原。`shots/audit-60-ann-*.png`、`shots/audit-61..65-ann-*.png`。

## 9. 预览相关（翻页胶囊 / 无级缩放 / 全屏顶底栏 / 退出按钮）

- 审查前：胶囊 `showPreviewPager()` 全屏用 3000ms、非全屏 2000ms，且 `margin-bottom:8px` 让实际距底 32px；图片缩放只有「－ / 1:1 / ＋」0.25 阶梯；全屏顶栏与底部条被 `.preview-dialog.is-preview-fullscreen .preview-topbar,…{display:none !important}` 永久隐藏；退出按钮常驻（92×36，右 16 / 下 12–16）✓。
- 处理：
  - `showPreviewPager()` 统一 `2000ms`；
  - CSS 去掉胶囊 `margin-bottom`（距底 24px）；
  - 图片缩放加 `input[type=range]`（0.25–4，step 0.01，`on('input')` 连续），按钮步进改 0.1；
  - 全屏顶栏/`preview-actions`/`preview-bottom`/`preview-fileinfo`/`preview-hint` 改为绝对定位覆盖层：默认 `fs-ui-hidden` 隐藏，点屏 `fs-tools-visible` 出现，3 秒后自动隐藏；退出按钮在工具出现时上移到胶囊上方（130/126px），避免与胶囊/底栏重叠。
- 验收：胶囊初始隐藏 → 滚动后出现 → 2.7s 后隐藏、水平居中偏移 0、距底 25px（24px + 1px 边框）；图片滑杆 2.35 → `scale(2.35)`；全屏点屏后顶栏与底部条出现、退出按钮常驻且不压胶囊。`shots/audit-70-fs-tap-390x844.png`、`shots/audit-71/72-pdf-pager-*.png`、`shots/audit-90/91-*`、`shots/audit-92-image-zoom.png`。

---

## 易漏点核查（老板点名的 16 项）

| 项目 | 现状 | 结论 |
|---|---|---|
| 加载骨架 | `renderLoading()` 生成 5 行 `.skeleton-row`，`__OSC_CSS_LEGACY__` 时降级为文字 | 在位 |
| 空状态 | `renderEmpty()`：图标 + 标题 + 说明；实测空目录「📂 这个目录还是空的」 | 在位 |
| 错误卡片带下载按钮 | `previewFailure()` 含「下载文件」按钮；列表失败走 `renderListError()` | 在位 |
| 长文件名省略 | `.file-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`；实测 `（答案）福州十一中…解析(3).docx` scrollWidth 396 > clientWidth 211 且带 `title` | 在位 |
| 表格整行可点 | `.file-row` 内 `.file-link` 占满 367/377px，`elementFromPoint` 命中链接内 svg；右侧为下载/进入箭头 | 在位 |
| 面包屑层级 | `renderCrumbs()`：根目录 › 一级 › 当前（当前项为 span 不可点，其余可点），深链 `#/2024级新九年级/历史` 实测 3 段 | 在位 |
| 排序切换 | `#sort-select` / `#sort-order` / `#sort-legacy` + FAB 内排序下拉，`syncSortControls()` 同步 | 在位 |
| 网格视图切换 | `#view-toggle` + `state.view` 持久化；实测 9 个 `.grid-card`、`file-list file-grid` | 在位 |
| 选择模式底部栏按钮 | `#selection-bar`：下载 / 移动 / 复制 / 删除 / 退出选择 / 清除选择，按权限与选中数显隐；实测已选 1 项时显示「已选择 1 项 / 下载 / 清除选择」 | 在位 |
| 拖拽上传 | `#drop-overlay` + `#browser-view` 的 dragenter/dragover/dragleave/drop，`canWrite(8)` 判定后 `openUpload(files)` | 在位 |
| 上传进度 | `uploadSingle()` 的 `xhr.upload.onprogress` → `progressBody()`（进度条 + 百分比） | 在位 |
| 图片预览缩放按钮 | `− / 1:1 / ＋` + 新增无级滑杆 | 已补 |
| 文本预览截断提示 | `requestTextLimited()` 按 `Content-Range` 判断，`preview-hint`「文件较大，仅显示 200KB」 | 在位 |
| PDF 页码输入 | `pageInput`（type=number，`#preview-pdf-page`）+ 「/ N 页」，回车跳页 | 在位 |
| 全屏退出按钮 | `.preview-fs-exit` 常驻右下角，全屏工具出现时上移避让 | 已调整 |
| watch 240×240 不横向滚动 | 实测 `document.scrollWidth = 240 = innerWidth`，无横向滚动 | 在位 |

## 待老板确认（未擅自删功能）

1. **公告默认形态**：审查前是「进入页面展开大卡、3 秒后收成胶囊」，本次按「公告胶囊：默认在右上角、点一下展开」改成默认胶囊 + 未读点。若本意是「默认展开」，回退点在 `app.js state.announcementCollapsed` 默认值与 `loadSettings()` 的 `showAnnouncementCapsule(true)`（一处改动）。
2. **预览里的「⋯」按钮**：它不是文件区的「更多」，承载缩放/旋转/翻转页面，未删除；只把它的 `aria-label` 从「更多预览操作」改成「缩放与旋转工具」，避免文案里再出现「更多」。若要连这个按钮一起去掉，需要再定缩放入口放哪。
3. **全屏工具出现时的排布**：为了让「底部条 + 翻页胶囊 + 右下角退出」三者不重叠，退出按钮在工具出现时上移到胶囊上方（130px），胶囊在非全屏才是严格距底 24px。若要求全屏也严格 24px，需要牺牲底部条或胶囊之一。
4. **240×240 顶栏**：删掉「更多」后，超小屏顶栏是「品牌 + 兼容模式 + 夜间」，品牌会被省略号截断（可点图标仍是完整功能）。若觉得挤，可再定超小屏只留图标。
5. **旧样式清理**：`.admin-logout-top`、`.tiny-more`、`.watch-menu*`、`.more-toggle`、`.actionbar.more-open` 的 CSS 已按选择器删除；HTML/JS 里已无引用。`admin.js` 里「加载更多」是分页类型枚举文案，不属于本次移除范围。

## 提交列表

```
96ac2ba fix: 彻底移除「更多」入口（顶栏/路径栏/全屏菜单），功能保留在上下文按钮/FAB/选择模式
92893de fix: 站点说明移到列表卡片上方，默认展开；展开只显示内容，收起只显示「站点说明」
2cd226a fix: 预览图片按容器宽高自适应（普通态不溢出，全屏横屏按高/竖屏按宽），退出全屏复原
261f3d7 fix: 后台退出登录移到侧栏卡片右上角（top/right 16px 绝对定位），顶栏按钮排里的那颗移除
769b8e3 fix: 关于页版本号占位去掉写死的 1.0.42，统一由 APP_VERSION 注入
ede54b8 fix: 顶部「管理后台」改为真正的上下文按钮，游客隐藏、登录后显示
66db5f5 fix: 预览翻页胶囊停手 2 秒淡出/距底 24px，图片无级缩放滑杆，全屏顶底栏点屏出现且退出按钮常驻
2fa4edb docs: 补 docs/gap-audit.md
f6fa572 fix: 窄屏公告胶囊贴说明卡片上沿（避免压住正文），同步审查文档
cb5257d fix: 公告胶囊补未读点元素（默认胶囊形态 + 本会话关闭记忆）
```

说明：第 8 项（公告胶囊）的 `app.js` / `style.css` 改动与第 9 项同批提交，落在 `66db5f5`；`index.html` 的未读点元素单独一条，见上表最后一行。第 6 项（18×18 复选框）核对为原本正确，无代码改动。

## 关键截图

| 文件 | 内容 |
|---|---|
| `shots/audit-10-nomore-390x844.png` / `-1280x900.png` / `-240x240.png` / `-320x320.png` | 「更多」移除后的四档布局 |
| `shots/audit-11-header-1280.png` | 站点说明在卡片上方、展开只显示内容 |
| `shots/audit-12-header-collapsed-1280.png` | 收起后只剩「站点说明」四个字 |
| `shots/audit-20-fs-390x844.png` | 图片全屏竖屏按宽铺满 |
| `shots/audit-21-fs-844x390.png` | 图片全屏横屏按高铺满 |
| `shots/audit-22-exit-390x844.png` | PDF 全屏退出后复原 |
| `shots/audit-30-admin-logout-1280.png` | 后台卡片右上角退出登录 |
| `shots/audit-31-admin-logout-390.png` | 窄屏后台右上角退出登录 |
| `shots/audit-40-about-version.png` | 关于页版本号来自 `APP_VERSION` |
| `shots/audit-50-guest-nav-1280.png` | 游客看不到「管理后台」 |
| `shots/audit-51-logged-nav-1280.png` | 登录后「文件 / 管理后台」都在 |
| `shots/audit-60-ann-390x844.png` | 公告胶囊默认右上角 + 未读点 |
| `shots/audit-61..65-ann-*.png` | 展开 / 最小化 / 关闭 / 拖动 / 位置还原 |
| `shots/audit-70-fs-tap-390x844.png` | 全屏点屏出现顶栏与底部条、退出常驻 |
| `shots/audit-71/72-pdf-pager-*.png` | PDF 翻页胶囊出现与 2 秒淡出 |
| `shots/audit-80-crumbs-390.png` … `audit-85-selected-390.png` | 面包屑 / 网格 / FAB / 选择模式 / 空状态 |
| `shots/audit-100-final-1280.png` / `-final-390.png` / `-final-240.png` | 收尾复核（无「更多」、站点说明在上、公告胶囊右上） |

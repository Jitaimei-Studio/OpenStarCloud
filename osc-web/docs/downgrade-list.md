# 老内核能力与降级清单（待老板拍板）

目标基线候选：**Chrome 37 / Android 5 WebView** 可接受；若坚持 **Chrome 30 / Android 4.4 WebView**，按下面清单逐项决定。
本文件只列方案，不在代码中预先删除功能；现有实现均保留能力检测，新内核完整、老内核走降级。

| 功能 | Chrome 30 | Chrome 37 | 建议方案 | 用户可感知影响 | 推荐 |
|---|---|---|---|---|---|
| CSS Flex 布局 | 需 `-webkit-` 前缀；无 `gap` | 需 `-webkit-` 前缀 | 保留带前缀写法；间距用 margin；`gap` 已移除 | 布局基本一致，间距可能少 1 档 | 是 |
| CSS Grid（权限位/关于 2×2） | 不支持 | 不支持 | 用 flex + 50% 宽度兜底；窄屏 100% | 排列一致，非严格 grid 对齐 | 是 |
| CSS 变量 | 不支持 | 不支持 | 不引入；颜色全部静态值 | 无 | 是 |
| `:is() / :where()` | 不支持 | 不支持 | 不使用 | 无 | 是 |
| `backdrop-filter` | 不支持 | 不支持 | 不使用；弹层实色底 | 遮罩无毛玻璃，可读性更好 | 是 |
| `will-change / filter / 3D transform` | 不稳定 | 部分 | 不使用；只用 transition + 2D transform | 动画仍保留，只是硬件合成较弱 | 是 |
| `position: sticky`（预览顶栏/底栏） | 不支持 | 不支持（Chrome 56+） | 保留但退化为普通定位；内容仍可滚动 | 滚动时顶/底栏不吸顶 | 是 |
| 无前缀 `@keyframes / animation` | 需 `-webkit-` 前缀 | 需 `-webkit-` 前缀 | 骨架、面板动画补 `-webkit-` 前缀 | Chrome 30/37 动画可能不跑；内容不丢 | 是 |
| `object-fit: contain`（图片预览） | 不支持 | 支持（32+） | Chrome 30 用 max-width/max-height 兜底 | 极老内核图片可能被比例拉伸 | 是 |
| Blob PDF 预览（XHR→blob） | 支持 Blob；PDF 插件不一定 | 支持；PDF 插件不一定 | 无插件时显示下载兜底，不白屏 | 老内核看 PDF 需下载 | 是 |
| pdf.js canvas PDF 渲染 | legacy 构建依赖 Promise/Canvas；Chrome 30 无 Promise | Chrome 37 支持 Promise/Canvas | 已本地 vendor/pdfjs 2.16.105 legacy；pdf.js 加载失败或 canvas 无则提示+下载 | Chrome 30 需 polyfill/降级；37 可完整用 | 是 |
| Microsoft Office 在线查看器 | 取决于公网访问 | 同左 | 内网/http 直接失败区+下载；公网才 iframe | 内网用户需下载 Office 文件 | 是 |
| MP4/H.264 视频 | 通常支持；MKV/AVI 不支持 | 同左 | `<video>` controls；不支持格式显示下载提示 | 个别编码需下载 | 是 |
| 图片缩略图接口 thumb | 不影响 | 不影响 | 有 thumb 用 thumb；无则原图并限制尺寸 | 老内核大图加载慢 | 是 |
| `touch-action`（拖动） | 不支持 | 部分支持 | 保留；拖动仍靠 touchstart/move 事件 | 浏览器可能同时滚动，需 preventDefault | 是 |
| 触摸拖动公告胶囊 | touch 事件可用 | touch 事件可用 | 只有 `'ontouchstart' in window` 才绑定；IE/Trident 不启用 | 老 IE 胶囊固定，不可拖 | 是 |
| `sessionStorage`（公告位置/折叠状态） | 支持 | 支持 | 能力检测；失败退回内存状态 | 刷新后位置/折叠可能不保留 | 是 |
| `history.pushState` | 支持 | 支持 | 已有 history 检测；失败走 hash | 后退行为略不同 | 是 |
| `File API / FormData / XHR2` | 基本支持 | 支持 | 能力检测；上传按能力降级 | 极老内核可能不能上传 | 是 |
| `fetch / Promise` | 无 | 无 | 不使用，全部 XHR + 回调 | 无 | 是 |
| `classList / Object.assign / Array.from / String.includes / Element.closest / Array.find` | 无/不全 | 无/不全 | 不使用；className、手写循环、ES5 方法 | 无 | 是 |
| CSS `calc()` / `vh` / data URI / 内联 SVG | 支持 | 支持 | 保留 | 无 | 是 |
| 骨架 shimmer（1.2s keyframes） | 需 `-webkit-` 前缀 | 需 `-webkit-` 前缀 | 保留；补前缀；无动画时静态骨架 | 老内核可能静态灰条 | 是 |
| 预览不确定进度条（1.2s） | 需 `-webkit-` 前缀 | 需 `-webkit-` 前缀 | 保留；补前缀；无动画时仍显示进度条 | 老内核进度条不动但可见 | 是 |

## 结论建议

1. **推荐基线：Chrome 37 / Android 5 WebView**。当前功能可完整保留，只补 `-webkit-` 动画前缀和 sticky/object-fit 兜底。
2. 若必须 **Chrome 30 / Android 4.4 WebView**：建议保留功能但接受上表“功能受限”项，尤其是 PDF/Office 在线预览、sticky 顶底栏、object-fit 和动画前缀；不建议直接删除 FAB、拖动、复选框或预览，因为这些功能已有能力检测/降级路径。
3. 代码策略：**不预删功能**，继续使用 `caps`、`window.__OSC_CSS_LEGACY__`、`ontouchstart`、Blob/URL、sessionStorage 能力检测；等老板批准后再把某项固化为降级实现。

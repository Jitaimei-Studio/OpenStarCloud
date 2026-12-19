# 预览类型矩阵

按当前前端 `iconFor()`、`previewBody()` 和本地测试代理实际实现整理。

| 扩展名 | 预览方式 |
| --- | --- |
| jpg, jpeg, png, gif, webp, bmp, svg, ico, heic, heif, avif | 图片预览 |
| txt, log, ini, conf | 文本预览 |
| csv | 文本预览 |
| md, markdown, mdown | Markdown 预览 |
| json, xml, yml, yaml, js, ts, jsx, tsx, css, sh, py, java, c, cpp, h, go, rs, php, sql | 代码/文本预览 |
| html, htm, xhtml | sandbox iframe（`allow-scripts`，不带 same-origin） |
| pdf | PDF.js 标准模式；失败时图片模式 |
| doc, docx, rtf, odt | Office 转 PDF 后预览 |
| xls, xlsx, ods | Office 转 PDF 后预览 |
| ppt, pptx, odp | Office 转 PDF 后预览 |
| zip, rar, 7z, tar, gz, tgz, bz2, xz | 压缩包列表预览；包内文件递归判断 |
| mp4, mkv, avi, mov, webm, m4v, wmv, flv, ts, rmvb | 原生视频播放 |
| mp3, flac, wav, aac, ogg, m4a, wma, ape | 原生音频播放 |
| exe, msi, apk, dmg, pkg, deb, rpm, iso, bin, 字体、数据库 | 不支持预览，直接下载 |
| epub, mobi | 暂不支持预览，直接下载（后续实现） |

说明：
- 压缩包走 `/api/fs/archive/meta` 与 `/api/fs/archive/list`，不会直接下载。
- HTML 走 sandbox iframe，不能读取站点 cookie。
- 图片模式页面走 `/api/preview/page?path=&page=&w=`。
- 其他未知类型按“不支持预览，直接下载”处理。

## 变更记录

- 2026-12-09：`test_server.py` 的 `fetch_raw_url` 增加 `rewrite_raw_url`，用 `urllib.parse.urlsplit` 把任意上游返回的 `raw_url` 重写到当前实例 `UPSTREAM`（只保留 path+query，sign 不变），修复 9178 链路图片模式出图 `WinError 10061`。

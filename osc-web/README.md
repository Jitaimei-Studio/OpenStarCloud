# OpenStarCloud 前端（osc-web）

OpenStarCloud 的纯静态前端：无构建步骤、无框架、无外部 CDN。根目录是 ES5 版，
`compat/` 是 ES3 兼容版。ES5 版的目标环境是 Chromium 37 / Android 5 WebView；
更老内核的说明见 `docs/ie9-support.md`。

- ES5 入口：`index.html`（`app.js` 中 `APP_VERSION = '1.1.34'`）
- ES3 入口：`compat/entry.html`（`compat/compat.js` 中 `OSC_VERSION = '1.1.36'`）
- 上游对标：`OpenListTeam/OpenList-Frontend`（官方前端为 SolidJS）。本目录是手写的
  ES5/ES3 实现，不是上游源码的直接拷贝。
- 开发目录原名：`olfp-web`。

## 目录

| 路径 | 说明 |
| --- | --- |
| `index.html`、`app.js`、`admin.js`、`labels.js`、`style.css` | ES5 标准版前端与文案 |
| `compat/` | ES3 兼容版前端（旧浏览器 / 旧 WebView） |
| `vendor/highlight/` | highlight.js 11.9.0，BSD-3-Clause |
| `vendor/pdfjs/` | PDF.js 3.24.1，Apache-2.0（`LICENSE` 随附） |
| `assets/icons/` | 图标资源 |
| `docs/` | 兼容性、功能覆盖、布局与性能等开发文档 |
| `shared/api-contract.md` | 前后端接口约定 |
| `tools/` | 检查脚本（i18n、标签、IE5 检查、性能探针） |
| `test_server.py` | 本地静态服务器 + 到 OpenList 的反向代理 |
| `es5_check.py` | ES5 语法检查脚本 |

## 本地运行

无需构建。可用任意静态服务器，或：

```bash
python test_server.py --host 127.0.0.1 --port 8899 --target http://127.0.0.1:5244
```

打开 `http://127.0.0.1:8899/`。`test_server.py` 里的管理员自动登录账号来自
`OSC_ADMIN_USER` / `OSC_ADMIN_PASS` 环境变量；源码中不内置密码，`OSC_ADMIN_PASS`
默认为空。

## 检查脚本

```bash
python es5_check.py app.js
python es5_check.py admin.js
python tools/check_labels.py --base http://127.0.0.1:5244 --user admin --password '***'
```

`tools/check_labels.py` 另外会读取父目录的 `settings_keys.txt`，该文件属于开发数据，未随本仓库提供。

## 许可

AGPL-3.0（见仓库根 `LICENSE`）。第三方组件许可见根 `NOTICE`。
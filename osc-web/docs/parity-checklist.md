# OpenStarCloud 功能对标清单

对标对象：`OpenListTeam/OpenList-Frontend`（官方前端，SolidJS，不是 React）。
快照时间：2026-12-01，`main` 分支。
参考目录：`src/pages/home`、`src/pages/manage`、`src/pages/login`、`src/pages/init`。

说明：官方前端在独立仓库 `OpenList-Frontend`，主仓库 `OpenListTeam/OpenList` 的 `web/` 目录并不存在。本清单按官方前端的实际页面与对话框拆分。

状态标记：

- `完成`：页面/操作可用，并用真实 admin 账号验证。
- `部分`：页面/操作可用，但覆盖不完整或未做端到端验证。
- `未开始`：尚未实现。
- `后端未实现`：当前 OpenList 实例/Go 后端没有对应接口，或接口返回 404/500 not support。

## 1. 登录与初始化

| # | 页面 / 对话框 | 对应接口 | 优先级 | 状态 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 1 | 账号密码登录 | `POST /api/auth/login` | P0 | 完成 | admin/<REDACTED> 已验证 |
| 2 | OTP / 两步验证登录 | `POST /api/auth/login` 的 `otp_code` | P1 | 部分 | 登录框有 OTP 字段；未用真实 2FA 账号走完整登录 |
| 3 | SSO 登录 | `/api/auth/sso*` | P2 | 未开始 | 需要站点 SSO 配置 |
| 4 | WebAuthn 登录 | `/api/authn/webauthn_*` | P2 | 未开始 | 老内核兼容性风险 |
| 5 | 初始化向导 | `/api/public/init_status`、`/api/public/init/setup` | P2 | 未开始 | 当前实例已初始化 |

## 2. 首页与文件浏览

| # | 页面 / 对话框 | 对应接口 | 优先级 | 状态 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 6 | 首页文件列表 | `POST /api/fs/list` | P0 | 完成 | root 11–12 项、子目录 7/8 项已验证 |
| 7 | 目录浏览 / 面包屑 / 返回上一级 | `POST /api/fs/list` | P0 | 完成 | hash 路由 `#/a/b` |
| 8 | 刷新与地址栏直链 | `POST /api/fs/list` | P0 | 完成 | 刷新、分享地址可直达 |
| 9 | 浏览器后退 | hash history | P0 | 完成 | CDP 验证 `history.back()` 返回上一级 |
| 10 | README / 公告 | `POST /api/fs/list` 的 `readme` | P1 | 完成 | 纯文本 + `white-space: pre-wrap` |
| 11 | 目录密码输入 | `POST /api/fs/list` 的 `password` | P1 | 未开始 | 当前固定空密码 |
| 12 | 搜索 | `POST /api/fs/search` | P1 | 完成 | 关键词“请假”返回 1 项 |
| 13 | 排序 / 筛选 | 本地处理 | P1 | 完成 | 名称/大小/时间/类型 + 升/降序 |
| 14 | 列表 / 网格切换 | 本地状态 + localStorage | P1 | 完成 | 网格用 flex-wrap，不用 grid |
| 15 | 暗色 / 亮色主题 | 本地状态 + localStorage | P1 | 完成 | 2026 视觉重构；两套主题均截图 |
| 16 | 单文件下载 | `GET /d/<path>?sign=` | P0 | 完成 | 206 + PDF 文件头验证 |
| 17 | 批量 / 目录打包下载 | `/d` + 客户端 ZIP | P1 | 完成 | ZIP 用 store 模式，文件/目录结构验证通过 |
| 18 | 上传（表单） | `PUT /api/fs/form` | P0 | 完成 | UI 实测 `upload-form.txt` |
| 19 | 上传（流式） | `PUT /api/fs/put` | P0 | 完成 | UI 实测 `upload-stream.txt` |
| 20 | 上传进度 | `xhr.upload.onprogress` | P0 | 完成 | 进度条 + 百分比 |
| 21 | 拖拽上传 | File API + 上传接口 | P1 | 完成 | 拖入文件后走同一上传队列 |
| 22 | 分片 / 秒传上传 | `/api/fs/multipart/*` | P2 | 未开始 | 官方支持多种上传器 |
| 23 | 直传存储 | `/api/fs/get_direct_upload_info` | P2 | 未开始 | 需要驱动能力 |
| 24 | 新建文件夹 | `POST /api/fs/mkdir` | P0 | 完成 | UI 实测 |
| 25 | 重命名 | `POST /api/fs/rename` | P0 | 完成 | UI 实测 |
| 26 | 移动 | `POST /api/fs/move` | P0 | 完成 | UI 实测到 `dest/` |
| 27 | 复制 | `POST /api/fs/copy` | P0 | 完成 | 真实接口验证（同目录复制会生成复制任务） |
| 28 | 删除 | `POST /api/fs/remove` | P0 | 完成 | UI 实测，递归清理测试目录 |
| 29 | 批量重命名 / 正则重命名 | `/api/fs/batch_rename`、`/regex_rename` | P2 | 未开始 | — |
| 30 | 新建空文件 | `PUT /api/fs/put` | P2 | 未开始 | — |
| 31 | 删除空目录 | `/api/fs/remove_empty_directory` | P2 | 未开始 | — |
| 32 | 解压 | `/api/fs/archive/decompress` | P2 | 未开始 | — |

## 3. 预览

| # | 页面 / 对话框 | 对应接口 | 优先级 | 状态 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 33 | 图片预览 | `POST /api/fs/get` → `raw_url` | P1 | 完成 | `<img>`，上传 PNG 实测 |
| 34 | 视频预览 | `/p/<path>?sign=` | P1 | 完成 | `<video controls>` |
| 35 | 音频预览 | `/p/<path>?sign=` | P1 | 完成 | `<audio controls>` |
| 36 | PDF 预览 | `/p/<path>?sign=` | P1 | 部分 | iframe + 新窗口/下载兜底；不同内核可能强制下载 |
| 37 | 文本 / 代码预览 | `/p/<path>?sign=` | P1 | 完成 | XHR 读取后 `textContent` |
| 38 | Markdown 预览 | 同上 | P2 | 部分 | 当前按纯文本显示，不渲染 Markdown |
| 39 | Office / 压缩包 / 种子 | `/p` 或第三方 iframe | P2 | 部分 | 提供直链/下载，不做在线转换 |
| 40 | 预览信息 / 下载页 | `POST /api/fs/get` | P2 | 部分 | 元信息 + 下载链接 |

## 4. 分享、账户与本地能力

| # | 页面 / 对话框 | 对应接口 | 优先级 | 状态 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 41 | 创建分享 | `POST /api/share/create` | P1 | 完成 | 前端 UI 实测 |
| 42 | 复制分享链接 | 本地生成 `#/s/<id>` | P1 | 完成 | 分享链接可复制 |
| 43 | 分享访问页 | `GET /api/share/get` | P2 | 部分 | 展示元信息与文件路径；未做完整密码分享浏览 |
| 44 | 管理分享 | `/api/share/list`、`update`、`delete`、`enable`、`disable` | P1 | 完成 | UI 创建、编辑、启停、删除实测 |
| 45 | 个人资料 / 修改密码 | `GET /api/me`、`POST /api/me/update` | P1 | 完成 | 测试用户改密后旧密码 401、新密码 200 |
| 46 | 2FA 状态展示 / 开启 | `/api/auth/2fa/generate`、`verify` | P2 | 部分 | 个人资料页显示状态，生成/验证 UI 已接；未真实扫码启用 |
| 47 | WebAuthn 密钥管理 | `/api/authn/*` | P3 | 未开始 | 老内核风险 |
| 48 | SSH 公钥管理 | `/api/me/sshkey/*` | P3 | 未开始 | — |
| 49 | 本地设置 / 语言切换 | localStorage | P2 | 部分 | 主题、视图、排序已持久化；多语言未做 |
| 50 | 关于页 | 本地 | P3 | 完成 | 项目、版本、兼容说明 |

## 5. 管理后台

| # | 页面 / 对话框 | 对应接口 | 优先级 | 状态 | 备注 |
| --- | --- | --- | --- | --- | --- |
| 51 | 管理后台布局 / 侧栏 | 本地 | P0 | 完成 | 左侧竖条选中态；移动端单列 |
| 52 | 存储列表 | `GET /api/admin/storage/list` | P0 | 完成 | 15 条真实数据 |
| 53 | 新增存储 + 驱动动态表单 | `GET /api/admin/driver/list`、`storage/create` | P0 | 完成 | 26 个动态字段，Local 根目录字段验证 |
| 54 | 编辑存储 | `storage/get`、`storage/update` | P0 | 完成 | 驱动字段只读、备注修改实测 |
| 55 | 复制存储 | `storage/get` + `storage/create` | P1 | 完成 | 复制后修改挂载路径并创建 |
| 56 | 启用 / 禁用存储 | `storage/enable`、`storage/disable` | P0 | 完成 | 实测状态切换 |
| 57 | 删除存储 | `storage/delete` | P0 | 完成 | 二次确认 + 清理 |
| 58 | 重载全部存储 | `storage/load_all` | P1 | 完成 | 按钮已接并测试 |
| 59 | 存储导入 / 导出 | 本地 JSON | P2 | 未开始 | 官方还有导入对话框 |
| 60 | 用户列表 | `GET /api/admin/user/list` | P0 | 完成 | 3 个真实用户 |
| 61 | 新增用户 | `user/create` | P0 | 完成 | 7 个字段 + 16 个权限位 |
| 62 | 编辑用户 | `user/get`、`user/update` | P0 | 完成 | 密码、权限、Base Path、禁用实测 |
| 63 | 删除用户 | `user/delete` | P0 | 完成 | 二次确认 |
| 64 | 取消用户 2FA | `user/cancel_2fa` | P2 | 未开始 | — |
| 65 | 用户 SSH 公钥 | `user/sshkey/*` | P3 | 未开始 | — |
| 66 | 任务列表（复制/上传/离线/移动/解压） | `GET /api/task/<type>/undone`、`done` | P1 | 完成 | 5 个类型页签 |
| 67 | 取消任务 | `POST /api/task/<type>/cancel?tid=` | P1 | 部分 | 代码已接，无运行中任务做实测 |
| 68 | 删除已完成任务 | `POST /api/task/<type>/delete?tid=` | P2 | 部分 | 代码已接 |
| 69 | 清除已完成 / 成功任务 | `clear_done`、`clear_succeeded` | P1 | 完成 | 真实复制任务清除 |
| 70 | 任务重试 / 批量操作 | `retry`、`*_some` | P2 | 未开始 | — |
| 71 | 设置分组读取 | `GET /api/admin/setting/list` | P0 | 完成 | 178 项、14 分组 |
| 72 | 设置保存 | `POST /api/admin/setting/save` | P0 | 完成 | 改 site_title 后前台标题变化并改回 |
| 73 | 设置恢复默认 | `setting/default?group=` | P2 | 部分 | 已接，未逐个分组执行 |
| 74 | 元信息列表 | `GET /api/admin/meta/list` | P1 | 完成 | 4 条真实数据 |
| 75 | 元信息新增/编辑/删除 | `meta/create`、`update`、`delete` | P1 | 完成 | 测试 meta 创建并删除 |
| 76 | 索引进度与构建/更新/停止/清空 | `/api/admin/index/*` | P1 | 部分 | 进度读取完成；未实际跑全量构建 |
| 77 | 手动扫描 | `/api/admin/scan/*` | P2 | 部分 | 页面与接口已接，未执行扫描 |
| 78 | 驱动列表 | `GET /api/admin/driver/list` | P2 | 完成 | 94 个驱动 |
| 79 | 备份导出 | 多接口聚合 | P2 | 部分 | JSON 快照导出；无加密/覆盖恢复 |
| 80 | 备份恢复 | 本地 JSON | P2 | 未开始 | 官方使用加密备份 |
| 81 | 插件管理 | `/api/admin/plugin/*` | P3 | 后端未实现 | 当前 Go 后端 router 未暴露该组接口 |
| 82 | 媒体库后台 | `/api/admin/media/*` | P3 | 未开始 | 媒体墙/刮削/转码不在本轮范围 |
| 83 | 消息 / Messenger | `/api/admin/message/*` | P3 | 未开始 | — |
| 84 | 管理首页 Dashboard | 多接口聚合 | P2 | 未开始 | 当前默认落存储页 |

## 6. 已实测接口记录

| 接口 | 结果 |
| --- | --- |
| `POST /api/auth/login` | `code=200`，token 203 字符 |
| `POST /api/fs/list` | `code=200`，root total=11/12，子目录 7/8 |
| `POST /api/fs/get` | `code=200`，返回 `/p/...?sign=...` |
| `GET /d/...?sign=` | 206，`application/pdf`，Range 16 字节 |
| `PUT /api/fs/form` | 200，文件落盘 |
| `PUT /api/fs/put` | 200，文件落盘 |
| `POST /api/fs/mkdir` | 200 |
| `POST /api/fs/rename` | 200 |
| `POST /api/fs/move` | 200 |
| `POST /api/fs/copy` | 200，返回 copy task |
| `POST /api/fs/remove` | 200 |
| `POST /api/fs/search` | 200，关键词“请假”1 项 |
| `GET /api/admin/storage/list` | 200，15 条 |
| `POST /api/admin/storage/create` | 200，返回 id |
| `POST /api/admin/storage/update` | 200 |
| `POST /api/admin/storage/enable` | 200 |
| `POST /api/admin/storage/disable` | 200 |
| `POST /api/admin/storage/delete` | 200 |
| `POST /api/admin/storage/load_all` | 200 |
| `GET /api/admin/driver/list` | 200，94 个驱动 |
| `GET /api/admin/user/list` | 200，3 条 |
| `POST /api/admin/user/create` | 200 |
| `POST /api/admin/user/update` | 200 |
| `POST /api/admin/user/delete` | 200 |
| `GET /api/admin/setting/list` | 200，178 项 |
| `POST /api/admin/setting/save` | 200，标题修改/恢复成功 |
| `GET /api/admin/meta/list` | 200 |
| `POST /api/admin/meta/create` | 200 |
| `POST /api/admin/meta/delete` | 200 |
| `GET /api/task/copy/undone` | 200，空数组 |
| `GET /api/task/copy/done` | 200，1 条测试任务 |
| `POST /api/task/copy/clear_done` | 200，清空 |
| `GET /api/share/list` | 200 |
| `POST /api/share/create` | 200 |
| `POST /api/share/update` | 200 |
| `POST /api/share/delete` | 200 |
| `POST /api/share/disable` / `enable` | 200 |
| `GET /api/admin/index/progress` | 200，空闲 |
| `GET /api/admin/scan/progress` | 200，空闲 |
| `POST /api/me/update` | 200，测试用户改密成功 |

## 7. 明确未做的部分

- 官方媒体库（视频/音乐/图片/书籍墙、播放器、刮削、转码）。
- 官方插件系统（TS Worker）。
- 官方完整备份恢复（AES 加密、覆盖导入）。
- 分片/秒传/HTTP 直传上传器。
- 目录密码输入、批量重命名、正则重命名、解压、离线下载创建。
- 2FA 完整扫码启用、WebAuthn、SSH 公钥管理。
- SSO/LDAP 登录。
- 多语言。
- 分享访问页的完整密码校验与目录浏览。

这些项目在后续轮次继续，不在当前版本假装“完成”。

# 文档索引

本目录是跨组件的整理文档；各组件原有的开发文档仍保留在各自的 `docs/` 或根目录 README 中。

| 文件 | 内容 |
| --- | --- |
| [`source-inventory.md`](source-inventory.md) | 源目录盘点、向目标结构复制了哪些内容、排除了哪些内容 |
| [`sensitive-scan.md`](sensitive-scan.md) | 敏感信息扫描结果、命中行号与处理方式 |
| [`update-checklist.md`](update-checklist.md) | 新版本到来后的同步清单与注意事项 |
| [`verification.md`](verification.md) | 已验证与未验证项、需要项目所有者确认的事项 |

## 整理原则

- 只从源目录读取；源目录工作树未做写入、重命名或删除。2026-12-18 读取源目录 Git 状态时刷新了 `olfp-web/.git/index` 的 stat 缓存；2026-12-21 增量刷新未在源目录执行 git 命令。详见 `verification.md`。
- 目标目录没有删除、清空或覆盖整个目录；2026-12-21 增量刷新只做同名覆盖，修改前已备份。
- 目标目录未连接项目/部署服务器、未发布、未执行 `git push`；仅访问 gnu.org 取得 AGPL 许可证文本。目标目录已由项目所有者初始化为 Git 仓库；本次未提交、未推送。
- 敏感文件（真实配置、凭据、签名链接、本机路径）不进入目标；必要时在写入目标前脱敏。
- 顶层 `LICENSE` 与 `NOTICE` 适用于所有子目录；如果以后拆成独立仓库，请一并复制到各子仓库根目录。
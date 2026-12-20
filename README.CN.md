<div align="center">

<img width="100" height="100" alt="Logo" src="osc-android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" />

# OpenStarCloud

一个给老设备用的轻量文件云。

<a href="https://github.com/Jitaimei-Studio/OpenStarCloud/blob/main/LICENSE"><img src="https://img.shields.io/github/license/Jitaimei-Studio/OpenStarCloud" alt="License" /></a>
<a href="https://github.com/Jitaimei-Studio/OpenStarCloud/releases"><img src="https://img.shields.io/github/release/Jitaimei-Studio/OpenStarCloud" alt="Latest" /></a>

by [**Jitaimei Studio**](https://www.jitaimei.top)

[English](README.md) | **简体中文**

</div>

## 特性

- [x] Windows 2000 及以上：legacy 桌面版，使用自研后端。
- [x] Windows 7 SP1 及以上：标准桌面版，使用 OpenList 原版后端。
- [x] 安卓客户端最低兼容 Android 5.0，使用 OpenList 原版后端。
- [x] Linux：支持 Debian 10 及以上（amd64 与 i386）。
- [x] 前端最低兼容 Windows 3.1 与 IE 5.0，提供 ES3 与 ES5 两套前端。
- [x] 同时支持 32 位与 64 位设备。
- [x] 支持检查更新并下载安装包。
- [x] 以 GNU AGPL-3.0 开源。

## 兼容性

| 平台 | 最低版本 |
| --- | --- |
| 前端 | Windows 3.1 + IE 5.0 |
| legacy 服务端 | Windows 2000 |
| 标准版服务端 | Windows 7 SP1 |
| 安卓客户端 | Android 5.0 |
| Linux | Debian 10 |

## 组件

| 目录 | 说明 |
| --- | --- |
| `osc-legacy/` | Python 2 兼容的 legacy 后端、ES5/ES3 前端、测试与测试数据 |
| `osc-desktop/` | Windows 桌面外壳、安装器脚本、Linux 启动器、legacy 桌面外壳与网页资源 |
| `osc-android/` | 安卓客户端，内嵌 OpenList 后端源码与网页资源 |
| `osc-update/` | 更新检查服务与版本清单 |
| `osc-web/` | 静态 ES5/ES3 前端 |

## 截图

<img width="320" alt="主界面" src="osc-android/docs/screenshots/main-ui-preview-masked.png" />

<img width="320" alt="网页界面" src="osc-android/docs/screenshots/web-guest.png" />

## 下载

安装包与 APK 见 [Releases](https://github.com/Jitaimei-Studio/OpenStarCloud/releases) 页面。

历史版本大全请前往 [星辰网盘](https://star.jitaimei.top/#/%E6%8A%95%E7%A8%BF%E5%88%B0%E6%98%9F%E8%BE%B0%E7%BD%91%E7%9B%984.0/OpenStarCloud%E6%B5%8B%E8%AF%95) 下载。

## 从源码构建

- [osc-legacy/README.md](osc-legacy/README.md)
- [osc-desktop/README.md](osc-desktop/README.md)
- [osc-desktop/linux/README.md](osc-desktop/linux/README.md)
- [osc-android/README.md](osc-android/README.md)
- [osc-update/README.md](osc-update/README.md)
- [osc-web/README.md](osc-web/README.md)

内部说明、源码盘点与发布前清单在 [docs/](docs/README.md) 下。

## 许可证

以 [GNU Affero General Public License v3.0](LICENSE) 发布。

第三方组件与上游项目见 [NOTICE](NOTICE)。

## 联系我们

- [GitHub](https://github.com/Jitaimei-Studio)
- [邮箱 contact@jitaimei.top](mailto:contact@jitaimei.top)
- [官网 www.jitaimei.top](https://www.jitaimei.top)

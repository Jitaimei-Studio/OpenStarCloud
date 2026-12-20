<div align="center">

<img width="100" height="100" alt="Logo" src="osc-android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" />

# OpenStarCloud

A lightweight file cloud for old devices.

<a href="https://github.com/Jitaimei-Studio/OpenStarCloud/blob/main/LICENSE"><img src="https://img.shields.io/github/license/Jitaimei-Studio/OpenStarCloud" alt="License" /></a>
<a href="https://github.com/Jitaimei-Studio/OpenStarCloud/releases"><img src="https://img.shields.io/github/release/Jitaimei-Studio/OpenStarCloud" alt="Latest" /></a>

by [**Jitaimei Studio**](https://www.jitaimei.top)

**English** | [简体中文](README.CN.md)

</div>

## Features

- [x] Windows 2000 and up: legacy desktop edition with our own backend.
- [x] Windows 7 SP1 and up: standard desktop edition on the original OpenList backend.
- [x] Android 5.0 and up client, on the original OpenList backend.
- [x] Linux: Debian 10 and up (amd64 and i386).
- [x] The frontend works down to Windows 3.1 and IE 5.0; ES3 and ES5 builds are both available.
- [x] 32-bit and 64-bit devices are both supported.
- [x] Built-in update check and installer downloads.
- [x] Open source under GNU AGPL-3.0.

## Compatibility

| Platform | Minimum |
| --- | --- |
| Frontend | Windows 3.1 + IE 5.0 |
| Legacy backend | Windows 2000 |
| Standard backend | Windows 7 SP1 |
| Android client | Android 5.0 |
| Linux | Debian 10 |

## Components

| Directory | Description |
| --- | --- |
| `osc-legacy/` | Python 2 compatible legacy backend, ES5/ES3 frontend, tests and test data |
| `osc-desktop/` | Windows desktop shell, installer scripts, Linux launcher, legacy desktop shell and web assets |
| `osc-android/` | Android client with embedded OpenList backend source and web assets |
| `osc-update/` | Update check service and version manifests |
| `osc-web/` | Static ES5/ES3 frontend |

## Screenshots

<img width="320" alt="Main UI" src="osc-android/docs/screenshots/main-ui-preview-masked.png" />

<img width="320" alt="Web UI" src="osc-android/docs/screenshots/web-guest.png" />

## Download

Installers and APKs are published on the [Releases](https://github.com/Jitaimei-Studio/OpenStarCloud/releases) page.

All historical versions can be downloaded from the [Star netdisk](https://star.jitaimei.top/#/%E6%8A%95%E7%A8%BF%E5%88%B0%E6%98%9F%E8%BE%B0%E7%BD%91%E7%9B%984.0/OpenStarCloud%E6%B5%8B%E8%AF%95).

## Build from source

- [osc-legacy/README.md](osc-legacy/README.md)
- [osc-desktop/README.md](osc-desktop/README.md)
- [osc-desktop/linux/README.md](osc-desktop/linux/README.md)
- [osc-android/README.md](osc-android/README.md)
- [osc-update/README.md](osc-update/README.md)
- [osc-web/README.md](osc-web/README.md)

Internal notes, source inventory and pre-release checklists are under [docs/](docs/README.md).

## License

Licensed under the [GNU Affero General Public License v3.0](LICENSE).

Third-party components and upstream projects are listed in [NOTICE](NOTICE).

## Contact Us

- [GitHub](https://github.com/Jitaimei-Studio)
- [Email contact@jitaimei.top](mailto:contact@jitaimei.top)
- [Website www.jitaimei.top](https://www.jitaimei.top)

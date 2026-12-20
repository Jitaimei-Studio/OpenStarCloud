# OpenStarCloud Desktop for Linux

Official-OpenList-based desktop package for **Debian / Ubuntu**.

This directory builds `.deb` packages that ship **only the official OpenList
server**. They contain **no Python runtime and no legacy backend**
(`osc_server.py` is not included, in any form).

| 架构 | 后端构建 | 依赖 | 可安装系统 |
|---|---|---|---|
| `amd64` | `openlist-linux-musl-amd64` v4.2.10（**静态**，无 PT_INTERP） | 无 `Depends` | Debian 10+ / Ubuntu 18.04+ 等任意 glibc/musl 发行版 |
| `i386` | 本仓库源码交叉编译的 **静态** 386 构建（`CGO_ENABLED=0`，官方无 musl-386） | 无 `Depends` | Debian 10+ / Ubuntu 18.04+ 等任意发行版 |

## 方案（为什么这样做）

Windows 桌面端是 WPF / .NET Framework 4.0，Linux 上无法运行，也不应该为了一个
本地服务去移植 WPF。因此 Linux 版采用「官方 OpenList 二进制 + 启动器 + 浏览器
界面」的最小可用形态：

* **后端**：官方 OpenList v4.2.10 单文件二进制（Go，自带管理界面）。
  amd64 用 **musl 静态构建**，因此不依赖目标机 glibc 版本。
* **界面**：OpenList 自带的 Web 管理界面，由启动器在默认浏览器中打开。
  不额外打包前端资源，也不修改后端。
* **启动器**：`/opt/openstarcloud/openstarcloud`（bash），负责：
  * 数据目录（默认 `$XDG_DATA_HOME/openstarcloud`，即
    `~/.local/share/openstarcloud`，可用 `OPENSTARCLOUD_HOME` 覆盖）；
  * 首次启动生成 `data/config.json`（SQLite，`data/data.db`，日志
    `logs/openlist.log`）；
  * 端口默认 **9180**，被占用时自动顺延（最多 80 个，与 Windows 版一致）；
  * 首次运行通过 `POST /api/public/init/setup` 创建管理员 **admin / 123**
    （站点标题 `OpenStarCloud`），已有配置不动；
  * 单实例（`flock`，无 flock 时退化为 PID 文件），重复启动只打开浏览器；
  * 退出时（Ctrl+C / 关闭终端）停止后端进程。
* **桌面集成**：`.desktop` 入口、hicolor 图标（48/64/128/256）、
  `/usr/lib/systemd/user/openstarcloud.service`（**未自动启用**）。

## 安装 / 卸载

```bash
sudo dpkg -i openstarcloud-desktop_0.1.12-2_amd64.deb
# i386 版本（静态，无 libc 依赖）：
sudo dpkg -i openstarcloud-desktop_0.1.12-3_i386.deb
# 依赖缺失时：
sudo apt-get -f install

openstarcloud              # 启动（自动开浏览器）
openstarcloud --help       # 用法
openstarcloud --stop       # 停止后台实例
openstarcloud --check-update   # 检查更新（按本机架构 amd64/i386 查询；0=最新，10=有新版本，1=失败）
openstarcloud --update         # 下载并安装本架构的新版本（校验 SHA256 后 apt/dpkg 安装）

sudo dpkg -r openstarcloud-desktop     # 卸载（保留用户数据）
sudo dpkg -P openstarcloud-desktop     # 彻底卸载（同样保留用户数据）
```

用户数据（默认 `~/.local/share/openstarcloud`）**不会**被卸载脚本删除，
需要时请自行清理。

### 可选：用户级 systemd 服务

```bash
systemctl --user enable --now openstarcloud.service
systemctl --user status openstarcloud.service
```

该单元默认不启用；启用后服务以 `--no-browser` 方式常驻，浏览器可随时打开
`http://127.0.0.1:9180`。

## 构建

Windows（本仓库现状）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File linux\build.ps1          # amd64 + i386
powershell -NoProfile -ExecutionPolicy Bypass -File linux\build.ps1 -Arch amd64
```

Linux 或任意装有 Python 3 的机器：

```bash
cd osc-desktop/linux
python3 build-deb.py                 # 产物写入 linux/dist/
python3 build-deb.py --arch i386
python3 build-deb.py --version 0.1.13-1
python3 build-deb.py --inspect dist/openstarcloud-desktop_0.1.12-2_amd64.deb
```

构建依赖 Python 3 + Pillow（仅用于从 `src/app.ico` 生成 PNG 图标）。
`.deb` 的 ar 容器由 `build-deb.py` 手写，不依赖 `dpkg-deb`。

### 后端二进制（官方 v4.2.10）

| 文件 | SHA256 |
|---|---|
| `openlist-linux-musl-amd64.tar.gz` | `d862094de34f8cca4a57dcee8fb21e4f935fc4fcbd6a561b66ab2e07852e7e82` |
| 386 静态（本仓库编译） | `27732fa1c0a52bbc42881d0a9f23e8110250a1c38288815c01b121a688b8d09b` |

来源：<https://github.com/OpenListTeam/OpenList/releases/tag/v4.2.10>。
解压到：

```
linux/vendor/openlist-linux-musl-amd64-v4.2.10/openlist
linux/vendor/openlist-linux-386-static-v4.2.10/openlist
```

（`vendor/` 下的压缩包与解压目录只是构建输入，不会被打进包里；
只有二进制本身进入 `data.tar.gz`。）

## 包内文件

```
/opt/openstarcloud/openlist                                 官方 OpenList v4.2.10
/opt/openstarcloud/openstarcloud                            启动器 (bash)
/usr/bin/openstarcloud -> /opt/openstarcloud/openstarcloud  命令入口
/usr/share/applications/openstarcloud.desktop               桌面入口
/usr/share/icons/hicolor/{48,64,128,256}x…/apps/openstarcloud.png
/usr/lib/systemd/user/openstarcloud.service                 用户级 systemd 单元（未启用）
/usr/share/doc/openstarcloud/{README.Debian,copyright,changelog.Debian.gz}
```

## 已知限制

* 未在真实的 Debian/Ubuntu 机器上执行过 `dpkg -i`（构建机是 Windows，
  没有可用的 Debian 环境/WSL 发行版），仅做了 `.deb` 结构自检与启动器实测。
* 未在真实桌面会话中点击 `.desktop` 入口验证浏览器唤起。
* **i386 版本**是本仓库用 Go 1.27.3 交叉编译的静态二进制（`GOOS=linux GOARCH=386
  CGO_ENABLED=0`，`-trimpath -ldflags "-s -w"`），无 `PT_INTERP`、无 GLIBC 符号，
  因此没有 libc 依赖；官方只提供 glibc 动态的 linux-386 构建，本仓库自行编译以满足
  Debian 10/11。
* rpm / arm64 未做。

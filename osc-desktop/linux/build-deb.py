#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build the OpenStarCloud Desktop .deb (Debian/Ubuntu).

No dpkg-deb on Windows, so the ar container is written by hand:
    debian-binary   ("2.0\\n")
    control.tar.gz  (./control, ./md5sums, ./postinst, ./prerm, ./postrm)
    data.tar.gz     (the payload, root:root, fixed mtimes)

Official OpenList binaries (v4.2.10):
    amd64 -> openlist-linux-musl-amd64  (static, no libc dependency)
    i386  -> openlist-linux-386          (glibc dynamic; upstream ships no
                                          musl 386 build, hence libc6 >= 2.34)

The binary is streamed straight from the vendor directory into data.tar.gz;
no staging copy is created (and nothing is deleted).

Usage:
    python build-deb.py                        # build amd64 + i386 into linux/dist
    python build-deb.py --arch amd64
    python build-deb.py --version 0.1.13-1
    python build-deb.py --inspect <deb>        # dump ar members/control/data listing
"""

import argparse
import gzip
import hashlib
import io
import os
import sys
import tarfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PACKAGING = os.path.join(HERE, "packaging")
LAUNCHER = os.path.join(HERE, "launcher", "openstarcloud")
VENDOR_DIR = os.path.join(HERE, "vendor")
SRC_DIR = os.path.normpath(os.path.join(HERE, "..", "src"))
DEFAULT_EPOCH = 1765800000  # 2025-12-15T18:40:00Z, keeps the build reproducible

PACKAGE = "openstarcloud-desktop"
MAINTAINER = "OpenStarCloud <contact@jitaimei.top>"
OPENLIST_VERSION = "4.2.10"
LICENSE_NOTE = (
    "OpenStarCloud Desktop for Linux\n"
    "\n"
    "The bundled OpenList server is distributed by the OpenListTeam project\n"
    "(https://github.com/OpenListTeam/OpenList) under the MIT license.\n"
    "See /usr/share/doc/openstarcloud/copyright for details.\n"
)

# arch -> (binary path, Depends value, human description of the build)
ARCH_PROFILES = {
    "amd64": {
        "openlist": os.path.join(
            VENDOR_DIR, "openlist-linux-musl-amd64-v4.2.10", "openlist"),
        "depends": "",  # musl build is statically linked: no libc dependency
        "binary_desc": "linux-musl-amd64 static build, v4.2.10",
    },
    "i386": {
        # 官方不提供 musl/静态 386 构建，这里用本仓库源码交叉编译的静态二进制
        # （GOOS=linux GOARCH=386 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w"），
        # 无 PT_INTERP、无 GLIBC 符号，因此没有任何 libc 依赖。
        "openlist": os.path.join(
            VENDOR_DIR, "openlist-linux-386-static-v4.2.10", "openlist"),
        "depends": "",
        "binary_desc": "linux-386 static build (from source), v4.2.10",
    },
}


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def md5_bytes(data):
    return hashlib.md5(data).hexdigest()


# --------------------------------------------------------------------- icons
def build_icons():
    """Return {size: png_bytes} for 48/64/128/256, from app.ico then brand.png."""
    try:
        from PIL import Image
    except ImportError:
        raise SystemExit("需要 Pillow（pip install pillow）才能生成图标")

    source = None
    ico = os.path.join(SRC_DIR, "app.ico")
    brand = os.path.join(SRC_DIR, "brand.png")

    if os.path.isfile(ico):
        try:
            im = Image.open(ico)
            try:
                sizes = im.ico.sizes()
                best = max(sizes, key=lambda s: s[0] * s[1])
                im.size = best
            except Exception:
                pass
            source = im.convert("RGBA")
        except Exception as exc:  # noqa: BLE001
            print("警告: 无法读取 app.ico (%s)，改用 brand.png" % exc)

    if source is None:
        if not os.path.isfile(brand):
            raise SystemExit("缺少图标源：%s" % brand)
        source = Image.open(brand).convert("RGBA")

    icons = {}
    for size in (256, 128, 64, 48):
        resized = source.resize((size, size), Image.LANCZOS)
        buf = io.BytesIO()
        resized.save(buf, format="PNG", optimize=True)
        icons[size] = buf.getvalue()
    return icons


# ----------------------------------------------------------------------- tar
def make_tar_gz(builder, epoch):
    """builder(tarfile) writes entries; returns gzip bytes with mtime=0."""
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", compresslevel=9, mtime=0) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.GNU_FORMAT) as tf:
            builder(tf, epoch)
    return buf.getvalue()


def _tar_info(name, mode, epoch, size=0):
    ti = tarfile.TarInfo(name=name)
    ti.mode = mode
    ti.mtime = epoch
    ti.uid = 0
    ti.gid = 0
    ti.uname = "root"
    ti.gname = "root"
    ti.size = size
    return ti


def add_dir(tf, name, epoch, mode=0o755):
    ti = _tar_info(name.rstrip("/") + "/", mode, epoch, 0)
    ti.type = tarfile.DIRTYPE
    tf.addfile(ti)


def add_bytes(tf, name, data, epoch, mode=0o644):
    ti = _tar_info(name, mode, epoch, len(data))
    ti.type = tarfile.REGTYPE
    tf.addfile(ti, io.BytesIO(data))


def add_path(tf, name, path, epoch, mode=0o644):
    size = os.path.getsize(path)
    ti = _tar_info(name, mode, epoch, size)
    ti.type = tarfile.REGTYPE
    with open(path, "rb") as fh:
        tf.addfile(ti, fh)


def add_symlink(tf, name, target, epoch):
    ti = _tar_info(name, 0o777, epoch, 0)
    ti.type = tarfile.SYMTYPE
    ti.linkname = target
    tf.addfile(ti)


# ------------------------------------------------------------------ control
def build_control(version, arch, installed_size_kb, depends, binary_desc):
    with open(os.path.join(PACKAGING, "control.in"), "r", encoding="utf-8") as fh:
        text = fh.read()
    depends_line = ("Depends: %s\n" % depends) if depends else ""
    text = (
        text.replace("@PACKAGE@", PACKAGE)
        .replace("@VERSION@", version)
        .replace("@ARCH@", arch)
        .replace("@MAINTAINER@", MAINTAINER)
        .replace("@INSTALLED_SIZE@", str(installed_size_kb))
        .replace("@DEPENDS_LINE@", depends_line)
        .replace("@BINARY_DESC@", binary_desc)
        .replace("@OPENLIST_VERSION@", OPENLIST_VERSION)
    )
    return text.encode("utf-8")


def build_md5sums(entries):
    lines = []
    for name, data in entries:
        lines.append("%s  %s" % (md5_bytes(data), name.lstrip("./")))
    return ("\n".join(lines) + "\n").encode("utf-8")


def read_text(path):
    with open(path, "rb") as fh:
        return fh.read()


# -------------------------------------------------------------------- build
def build_one(arch, args):
    profile = ARCH_PROFILES[arch]
    openlist = profile["openlist"]
    if not os.path.isfile(openlist):
        raise SystemExit(
            "缺少官方 OpenList Linux 二进制（%s）：%s\n"
            "请先下载并解压对应的 openlist-linux-*-v4.2.10.tar.gz 到 %s"
            % (arch, openlist, VENDOR_DIR))
    if not os.path.isfile(LAUNCHER):
        raise SystemExit("缺少启动器：%s" % LAUNCHER)

    epoch = args.source_date_epoch
    version = args.version
    icons = build_icons()

    # Debian 版本 -> 更新用的 versionCode（0.1.13-1 -> 113）
    base_version = version.split("-", 1)[0]
    parts = (base_version.split(".") + ["0", "0", "0"])[:3]
    try:
        version_code = int(parts[0]) * 10000 + int(parts[1]) * 100 + int(parts[2])
    except ValueError:
        raise SystemExit("版本号格式无效（应为 major.minor.patch[-rev]）：%s" % version)
    if version_code <= 0:
        raise SystemExit("版本号无效：%s" % version)

    launcher_data = read_text(LAUNCHER)
    launcher_data = launcher_data.replace(b"__OSC_APP_VERSION__", version.encode("utf-8"))
    launcher_data = launcher_data.replace(b"__OSC_VERSION_CODE__", str(version_code).encode("ascii"))
    desktop_data = read_text(os.path.join(PACKAGING, "openstarcloud.desktop"))
    service_data = read_text(os.path.join(PACKAGING, "openstarcloud.service"))
    readme = read_text(os.path.join(HERE, "README.md"))
    copyright_data = LICENSE_NOTE.encode("utf-8")
    changelog = (
        "%s (%s) unstable; urgency=medium\n\n"
        "  * OpenStarCloud Desktop for Linux, official OpenList %s (%s).\n"
        "  * Launcher, .desktop entry, icons and user-level systemd unit.\n"
        "  * No legacy/Python backend is shipped.\n\n"
        " -- %s  %s\n"
        % (PACKAGE, version, OPENLIST_VERSION, profile["binary_desc"],
           MAINTAINER,
           time.strftime("%a, %d %b %Y %H:%M:%S +0000", time.gmtime(epoch)))
    ).encode("utf-8")
    changelog_gz_buf = io.BytesIO()
    with gzip.GzipFile(fileobj=changelog_gz_buf, mode="wb", mtime=0) as gz:
        gz.write(changelog)
    changelog_gz = changelog_gz_buf.getvalue()

    payload = [
        ("./opt/openstarcloud/openstarcloud", launcher_data, 0o755),
        ("./usr/share/applications/openstarcloud.desktop", desktop_data, 0o644),
        ("./usr/lib/systemd/user/openstarcloud.service", service_data, 0o644),
        ("./usr/share/doc/openstarcloud/README.Debian", readme, 0o644),
        ("./usr/share/doc/openstarcloud/copyright", copyright_data, 0o644),
        ("./usr/share/doc/openstarcloud/changelog.Debian.gz", changelog_gz, 0o644),
    ]
    for size, data in sorted(icons.items()):
        payload.append(
            ("./usr/share/icons/hicolor/%dx%d/apps/openstarcloud.png" % (size, size),
             data, 0o644)
        )

    installed_size_kb = (
        sum(len(d) for _, d, _ in payload) + os.path.getsize(openlist) + 1023
    ) // 1024

    control_data = build_control(version, arch, installed_size_kb,
                                 profile["depends"], profile["binary_desc"])
    md5sums = build_md5sums([(n, d) for n, d, _ in payload])

    def control_builder(tf, ep):
        add_bytes(tf, "./control", control_data, ep, 0o644)
        add_bytes(tf, "./md5sums", md5sums, ep, 0o644)
        add_bytes(tf, "./postinst", read_text(os.path.join(PACKAGING, "postinst")), ep, 0o755)
        add_bytes(tf, "./prerm", read_text(os.path.join(PACKAGING, "prerm")), ep, 0o755)
        add_bytes(tf, "./postrm", read_text(os.path.join(PACKAGING, "postrm")), ep, 0o755)

    def data_builder(tf, ep):
        dirs = [
            "./opt/", "./opt/openstarcloud/",
            "./usr/", "./usr/bin/", "./usr/lib/", "./usr/lib/systemd/",
            "./usr/lib/systemd/user/",
            "./usr/share/", "./usr/share/applications/",
            "./usr/share/icons/", "./usr/share/icons/hicolor/",
            "./usr/share/doc/", "./usr/share/doc/openstarcloud/",
        ]
        for size in sorted(icons, reverse=True):
            dirs.append("./usr/share/icons/hicolor/%dx%d/" % (size, size))
            dirs.append("./usr/share/icons/hicolor/%dx%d/apps/" % (size, size))
        for name in dirs:
            add_dir(tf, name, ep, 0o755)

        add_path(tf, "./opt/openstarcloud/openlist", openlist, ep, 0o755)
        for name, data, mode in payload:
            add_bytes(tf, name, data, ep, mode)
        add_symlink(tf, "./usr/bin/openstarcloud", "/opt/openstarcloud/openstarcloud", ep)

    control_tgz = make_tar_gz(control_builder, epoch)
    data_tgz = make_tar_gz(data_builder, epoch)

    out_dir = os.path.abspath(args.out_dir)
    os.makedirs(out_dir, exist_ok=True)
    deb_name = "%s_%s_%s.deb" % (PACKAGE, version, arch)
    deb_path = os.path.join(out_dir, deb_name)

    with open(deb_path, "wb") as fh:
        fh.write(b"!<arch>\n")
        for name, data in (
            ("debian-binary", b"2.0\n"),
            ("control.tar.gz", control_tgz),
            ("data.tar.gz", data_tgz),
        ):
            header = (
                ("%s/" % name).ljust(16, " ")[:16].encode("ascii")
                + b"0".ljust(12, b" ")
                + b"0".ljust(6, b" ")
                + b"0".ljust(6, b" ")
                + b"100644".ljust(8, b" ")
                + str(len(data)).encode("ascii").ljust(10, b" ")
                + b"`\n"
            )
            fh.write(header)
            fh.write(data)
            if len(data) % 2 == 1:
                fh.write(b"\n")

    size = os.path.getsize(deb_path)
    print("构建完成")
    print("  包名     : %s" % deb_name)
    print("  版本     : %s (%s)" % (version, arch))
    print("  后端     : %s" % profile["binary_desc"])
    print("  Depends  : %s" % (profile["depends"] or "<无>"))
    print("  产物     : %s" % deb_path)
    print("  体积     : %d 字节 (%.2f MiB)" % (size, size / 1024.0 / 1024.0))
    print("  SHA256   : %s" % sha256_file(deb_path))
    print("  Installed-Size: %d KiB" % installed_size_kb)
    return deb_path


# ------------------------------------------------------------------ inspect
def inspect(deb_path):
    with open(deb_path, "rb") as fh:
        blob = fh.read()
    if not blob.startswith(b"!<arch>\n"):
        raise SystemExit("不是 ar 归档：%s" % deb_path)

    members = []
    pos = 8
    while pos + 60 <= len(blob):
        header = blob[pos:pos + 60]
        name = header[0:16].decode("ascii", "replace").strip().rstrip("/")
        size = int(header[48:58].decode("ascii").strip())
        start = pos + 60
        members.append((name, blob[start:start + size]))
        pos = start + size + (size % 2)

    print("== ar 成员 ==")
    for name, data in members:
        print("  %-16s %10d 字节" % (name, len(data)))

    control = dict(members).get("control.tar.gz")
    data_tgz = dict(members).get("data.tar.gz")
    print("\n== control.tar.gz 成员 ==")
    with tarfile.open(fileobj=io.BytesIO(control), mode="r:gz") as tf:
        for ti in tf.getmembers():
            print("  %-12s mode=%04o" % (ti.name, ti.mode))
        print("\n== control ==")
        print(tf.extractfile("./control").read().decode("utf-8"))
        print("== md5sums ==")
        print(tf.extractfile("./md5sums").read().decode("utf-8"))

    print("== data.tar.gz 清单（权限/大小）==")
    with tarfile.open(fileobj=io.BytesIO(data_tgz), mode="r:gz") as tf:
        total = 0
        for ti in tf.getmembers():
            kind = "d" if ti.isdir() else ("l" if ti.issym() else "-")
            extra = (" -> " + ti.linkname) if ti.issym() else ""
            print("  %s %06o %12d  %s%s" % (kind, ti.mode, ti.size, ti.name, extra))
            if ti.isreg():
                total += ti.size
    print("\n  data 未压缩总大小: %d 字节" % total)
    print("  deb 大小         : %d 字节" % len(blob))
    print("  deb SHA256       : %s" % hashlib.sha256(blob).hexdigest())


def main(argv):
    ap = argparse.ArgumentParser(description="Build OpenStarCloud Desktop .deb")
    ap.add_argument("--version", default="0.1.13-1")
    ap.add_argument("--arch", default="all", choices=["amd64", "i386", "all"])
    ap.add_argument("--openlist", default=None,
                    help="覆盖默认后端二进制路径（仅单架构时有效）")
    ap.add_argument("--out-dir", default=os.path.join(HERE, "dist"))
    ap.add_argument("--source-date-epoch", type=int, default=DEFAULT_EPOCH)
    ap.add_argument("--inspect", default=None, help="只解析已有 .deb 并打印结构")
    args = ap.parse_args(argv)

    if args.inspect:
        inspect(args.inspect)
        return 0

    arches = ["amd64", "i386"] if args.arch == "all" else [args.arch]
    if args.openlist:
        if len(arches) != 1:
            raise SystemExit("--openlist 只能配合单一 --arch 使用")
        ARCH_PROFILES[arches[0]]["openlist"] = os.path.abspath(args.openlist)

    built = []
    for arch in arches:
        built.append(build_one(arch, args))
        print()
    print("全部产物：")
    for path in built:
        print("  %s  (%d 字节)" % (path, os.path.getsize(path)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

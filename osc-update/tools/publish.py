#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OpenStarCloud 更新服务 —— 一键发布脚本。

做四件事（每步失败立即退出，不留下半成品状态）：
  1. 校验 APK 文件名与 aapt2 里的 versionName / versionCode
  2. 复制进 apks/，自动补 versioncodes.json（以 APK 实际 versionCode 为准）
  3. 可选追加 notes.json（更新说明）
  4. 同步到边缘服务器 /opt/osc_update，重启 osc-update.service，再验证接口

用法示例：
    python tools\\publish.py --apk ..\\osc_android\\app\\build\\outputs\\apk\\debug\\OpenStarCloud-0.4.3-android.apk --notes "修复XX" "新增YY"
    python tools\\publish.py --apk ... --local-only          # 只整理本地，不上传（演练）
    python tools\\publish.py --verify-only                   # 只做线上接口自检
    python tools\\publish.py --apk ... --dry-run             # 打印将要做什么

幂等：APK / server.py / 配置文件内容没变就不重复上传、不重启服务。
"""

from __future__ import print_function

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APK_DIR = os.path.join(ROOT, "apks")
CODES_FILE = os.path.join(ROOT, "versioncodes.json")
NOTES_FILE = os.path.join(ROOT, "notes.json")
NAME_RE = re.compile(r"^OpenStarCloud-(\d+)\.(\d+)\.(\d+)-android\.apk$")

DEFAULTS = {
    "ssh_host": os.environ.get("OSC_SSH_HOST", "192.0.2.25"),
    "ssh_user": os.environ.get("OSC_SSH_USER", "root"),
    "ssh_pass": os.environ.get("OSC_SSH_PASS", ""),
    "hostkey": os.environ.get(
        "OSC_SSH_HOSTKEY",
        "SHA256:REPLACE_ME",
    ),
    "remote_dir": os.environ.get("OSC_REMOTE_DIR", "/opt/osc_update"),
    "service": os.environ.get("OSC_SERVICE", "osc-update.service"),
    "port": int(os.environ.get("OSC_PORT", "9188")),
    "public_base": os.environ.get("OSC_PUBLIC_BASE", "https://oscupdate.jitaimei.top"),
}


class PublishError(Exception):
    """任何一步失败都抛这个，主流程统一打印并退出 1。"""


# --------------------------------------------------------------------------
# 基础工具
# --------------------------------------------------------------------------

def log(msg):
    print("[publish] %s" % msg, flush=True)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_json(path, default):
    if not os.path.exists(path):
        return default
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, type(default)) else default
    except (OSError, ValueError) as exc:
        raise PublishError("读取 %s 失败：%s" % (path, exc))


def write_json(path, data):
    """原子写入，避免中途失败把配置写坏。"""
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2, sort_keys=False)
        fh.write("\n")
    os.replace(tmp, path)


def version_key(ver):
    return tuple(int(x) for x in ver.split("."))


def human_size(n):
    v = float(n)
    for unit in ("B", "KB", "MB", "GB"):
        if v < 1024 or unit == "GB":
            return ("%d %s" % (n, unit)) if unit == "B" else ("%.2f %s" % (v, unit))
        v /= 1024.0
    return str(n)


def run(cmd, timeout=600, capture=True):
    try:
        proc = subprocess.run(
            cmd,
            stdout=subprocess.PIPE if capture else None,
            stderr=subprocess.PIPE if capture else None,
            timeout=timeout,
        )
    except FileNotFoundError:
        raise PublishError("找不到命令：%s" % cmd[0])
    except subprocess.TimeoutExpired:
        raise PublishError("命令超时：%s" % " ".join(cmd))
    out = ""
    if capture:
        out = (proc.stdout or b"").decode("utf-8", "replace").strip()
        err = (proc.stderr or b"").decode("utf-8", "replace").strip()
    else:
        err = ""
    if proc.returncode != 0:
        raise PublishError(
            "命令失败（%d）：%s\n%s" % (proc.returncode, " ".join(cmd), err or out)
        )
    return out, err


# --------------------------------------------------------------------------
# aapt2 / APK 校验
# --------------------------------------------------------------------------

def find_aapt2(explicit):
    if explicit:
        if os.path.isfile(explicit):
            return explicit
        raise PublishError("指定的 aapt2 不存在：%s" % explicit)
    if os.environ.get("AAPT2") and os.path.isfile(os.environ["AAPT2"]):
        return os.environ["AAPT2"]
    candidates = []
    sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or r"C:\Android"
    bt = os.path.join(sdk, "build-tools")
    if os.path.isdir(bt):
        for name in sorted(os.listdir(bt), reverse=True):
            exe = os.path.join(bt, name, "aapt2.exe" if os.name == "nt" else "aapt2")
            if os.path.isfile(exe):
                candidates.append(exe)
    candidates.append(r"C:\Android\build-tools\34.0.0\aapt2.exe")
    for c in candidates:
        if os.path.isfile(c):
            return c
    raise PublishError("找不到 aapt2，请用 --aapt 指定或设置环境变量 AAPT2")


def aapt_badging(aapt2, apk_path):
    out, _ = run([aapt2, "dump", "badging", apk_path], timeout=180)
    info = {}
    for line in out.splitlines():
        if line.startswith("package:"):
            for key in ("versionCode", "versionName"):
                m = re.search(r"%s='([^']*)'" % key, line)
                if m:
                    info[key] = m.group(1)
    if "versionCode" not in info or "versionName" not in info:
        raise PublishError("aapt2 未能解析出版本信息：%s" % apk_path)
    info["versionCode"] = int(info["versionCode"])
    return info


def check_apk(apk_path, aapt2):
    if not os.path.isfile(apk_path):
        raise PublishError("APK 不存在：%s" % apk_path)
    name = os.path.basename(apk_path)
    m = NAME_RE.match(name)
    if not m:
        raise PublishError(
            "文件名不规范：%s\n"
            "必须是 OpenStarCloud-<x.y.z>-android.apk，例如 OpenStarCloud-0.4.3-android.apk"
            % name
        )
    file_version = "%d.%d.%d" % tuple(int(x) for x in m.groups())
    meta = aapt_badging(aapt2, apk_path)
    if meta["versionName"] != file_version:
        raise PublishError(
            "文件名版本(%s) 与 APK 内 versionName(%s) 不一致，请先改对再发布"
            % (file_version, meta["versionName"])
        )
    expected = tuple(int(x) for x in m.groups())
    expected_code = expected[0] * 10000 + expected[1] * 100 + expected[2]
    if meta["versionCode"] != expected_code:
        log(
            "提示：APK 实际 versionCode=%d，按版本号推算应为 %d；以 APK 实际值为准"
            % (meta["versionCode"], expected_code)
        )
    log(
        "APK 校验通过：%s  versionName=%s  versionCode=%d  体积=%s"
        % (name, meta["versionName"], meta["versionCode"], human_size(os.path.getsize(apk_path)))
    )
    return {
        "name": name,
        "version": file_version,
        "versionCode": meta["versionCode"],
        "size": os.path.getsize(apk_path),
        "sha256": sha256_file(apk_path),
    }


# --------------------------------------------------------------------------
# 本地整理
# --------------------------------------------------------------------------

def install_local(apk_path, info, notes, dry_run=False):
    """复制 APK 到 apks/、维护 versioncodes.json / notes.json。幂等。"""
    dest = os.path.join(APK_DIR, info["name"])
    changed = False

    if not os.path.isdir(APK_DIR):
        if dry_run:
            log("[dry-run] 创建目录 %s" % APK_DIR)
        else:
            os.makedirs(APK_DIR, exist_ok=True)

    if os.path.isfile(dest) and sha256_file(dest) == info["sha256"]:
        log("apks/ 里已有相同内容的 %s，跳过复制" % info["name"])
    else:
        if os.path.isfile(dest):
            log("apks/ 里已有同名但内容不同的文件，覆盖（旧 sha256 将被替换）")
        if dry_run:
            log("[dry-run] 复制 %s -> %s" % (apk_path, dest))
        else:
            shutil.copy2(apk_path, dest)
            if sha256_file(dest) != info["sha256"]:
                raise PublishError("复制后校验不一致：%s" % dest)
            log("已复制到 apks/%s（%s）" % (info["name"], human_size(info["size"])))
        changed = True

    codes = load_json(CODES_FILE, {})
    old = codes.get(info["version"])
    if old is None:
        codes[info["version"]] = info["versionCode"]
        changed = True
        log("versioncodes.json 补录 %s -> %d" % (info["version"], info["versionCode"]))
    elif int(old) == info["versionCode"]:
        log("versioncodes.json 已有 %s -> %d，一致" % (info["version"], old))
    else:
        raise PublishError(
            "versioncodes.json 里 %s 记录为 %s，但 APK 实际是 %d。\n"
            "客户端用 versionCode 比对，写错会导致更新提示异常；请确认后手动修正。"
            % (info["version"], old, info["versionCode"])
        )
    if changed and not dry_run:
        ordered = dict(sorted(codes.items(), key=lambda kv: version_key(kv[0])))
        write_json(CODES_FILE, ordered)

    if notes is not None:
        all_notes = load_json(NOTES_FILE, {})
        clean = [n for n in notes if n]
        if all_notes.get(info["version"]) == clean:
            log("notes.json 中 %s 的说明未变化" % info["version"])
        else:
            all_notes[info["version"]] = clean
            if dry_run:
                log("[dry-run] notes.json 写入 %s: %s" % (info["version"], clean))
            else:
                ordered_notes = dict(
                    sorted(all_notes.items(), key=lambda kv: version_key(kv[0]))
                )
                write_json(NOTES_FILE, ordered_notes)
                log("notes.json 更新 %s：%d 条" % (info["version"], len(clean)))
    else:
        all_notes = load_json(NOTES_FILE, {})
        if not all_notes.get(info["version"]):
            log("警告：notes.json 里没有 %s 的更新说明，App 弹窗将只显示版本号" % info["version"])

    return dest


# --------------------------------------------------------------------------
# 远程操作
# --------------------------------------------------------------------------

class Remote(object):
    def __init__(self, args, dry_run=False):
        self.host = args.ssh_host
        self.user = args.ssh_user
        self.passwd = args.ssh_pass
        self.hostkey = args.hostkey
        self.dir = args.remote_dir
        self.dry_run = dry_run
        putty = os.environ.get("PUTTY_DIR", r"C:\Program Files\PuTTY")
        if os.name == "nt" and os.path.isdir(putty):
            self.plink = os.path.join(putty, "plink.exe")
            self.pscp = os.path.join(putty, "pscp.exe")
        else:
            self.plink = "plink" if os.path.isdir(putty) else shutil.which("plink") or "plink"
            self.pscp = shutil.which("pscp") or "pscp"

    def _auth(self, tool):
        return [
            tool,
            "-batch",
            "-hostkey",
            self.hostkey,
            "-pw",
            self.passwd,
        ]

    def ssh(self, command, timeout=120):
        if self.dry_run:
            log("[dry-run] ssh: %s" % command)
            return ""
        target = "%s@%s" % (self.user, self.host)
        out, _ = run(self._auth(self.plink) + [target, command], timeout=timeout)
        return out

    def scp(self, local, remote_rel, timeout=900):
        target = "%s@%s:%s/%s" % (self.user, self.host, self.dir.rstrip("/"), remote_rel)
        if self.dry_run:
            log("[dry-run] scp %s -> %s" % (local, target))
            return
        run(self._auth(self.pscp) + [local, target], timeout=timeout)

    def remote_sha256(self, remote_rel):
        path = "%s/%s" % (self.dir.rstrip("/"), remote_rel)
        out = self.ssh("sha256sum '%s' 2>/dev/null | awk '{print $1}'" % path)
        return out.strip().splitlines()[-1].strip() if out.strip() else ""

    def upload_if_changed(self, local, remote_rel, label=None):
        """内容一致就跳过，保证重复执行不会做无谓传输。"""
        label = label or remote_rel
        local_sha = sha256_file(local)
        if self.dry_run:
            log("[dry-run] 检查远端 %s 是否需要上传" % label)
            self.scp(local, remote_rel)
            return True
        remote_sha = self.remote_sha256(remote_rel)
        if remote_sha == local_sha:
            log("远端 %s 已是最新，跳过上传" % label)
            return False
        log("上传 %s（本地 %s）" % (label, local_sha[:12]))
        self.scp(local, remote_rel)
        after = self.remote_sha256(remote_rel)
        if after != local_sha:
            raise PublishError(
                "上传 %s 后校验失败：远端 %s，本地 %s" % (label, after or "(空)", local_sha)
            )
        return True


# --------------------------------------------------------------------------
# 接口验证
# --------------------------------------------------------------------------

def http_get_json(url, timeout=10):
    req = Request(url, headers={"Accept": "application/json", "User-Agent": "osc-publish/1"})
    with urlopen(req, timeout=timeout) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def http_head_bytes(url, nbytes=1024, timeout=15):
    """只取前 nbytes 字节，避免把 78MB 全下下来。"""
    req = Request(url, headers={
        "Range": "bytes=0-%d" % (nbytes - 1),
        "User-Agent": "osc-publish/1",
    })
    try:
        resp = urlopen(req, timeout=timeout)
    except HTTPError as exc:
        return exc.code, b"", dict(exc.headers or {})
    with resp:
        return resp.status, resp.read(nbytes), dict(resp.headers or {})


def verify_api(base, expect, timeout=12, strict=True):
    """验证 /healthz、/api/latest、页面、/api/download 首字节。"""
    base = base.rstrip("/")
    problems = []

    status, body, _ = http_head_bytes(base + "/healthz", 256, timeout)
    text = body.decode("utf-8", "replace")
    ok = status == 200 and '"ok"' in text
    log("  /healthz              -> %s  %s" % (status, text[:60]))
    if not ok:
        problems.append("/healthz 异常（%s）" % status)

    status, data = http_get_json(base + "/api/latest", timeout)
    d = (data or {}).get("data") or {}
    log("  /api/latest           -> %s  version=%s versionCode=%s"
        % (status, d.get("version"), d.get("versionCode")))
    if status != 200 or not d:
        problems.append("/api/latest 无有效数据（%s）" % status)
    else:
        if expect:
            for key, want in (("version", expect["version"]),
                              ("versionCode", expect["versionCode"]),
                              ("sha256", expect["sha256"]),
                              ("size", expect["size"]),
                              ("fileName", expect["name"])):
                got = d.get(key)
                if got != want:
                    problems.append("/api/latest 的 %s=%r，期望 %r" % (key, got, want))
        if not d.get("notes"):
            log("  提示：最新版本没有更新说明（notes.json）")

    status, body, _ = http_head_bytes(base + "/?v=" + (d.get("version") or ""), 4096, timeout)
    text = body.decode("utf-8", "replace")
    log("  /?v=%s -> %s" % (d.get("version"), status))
    if status != 200 or "最新版本" not in text:
        problems.append("更新检查页异常（%s）" % status)
    elif d.get("version") and "已经是最新版本" not in text:
        problems.append("页面没有正确识别“已是最新版本”")

    status, body, headers = http_head_bytes(base + "/api/download", 1024, timeout)
    ctype = (headers.get("Content-Type") or headers.get("content-type") or "")
    log("  /api/download         -> %s  %s  first4=%r"
        % (status, ctype, body[:4]))
    if status != 200:
        problems.append("/api/download 异常（%s）" % status)
    elif not body.startswith(b"PK\x03\x04"):
        problems.append("/api/download 首字节不是 APK（zip）魔数")

    if problems:
        msg = "接口验证未通过：\n  - " + "\n  - ".join(problems)
        if strict:
            raise PublishError(msg)
        log("警告：" + msg)
    else:
        log("接口验证通过（%s）" % base)
    return problems


# --------------------------------------------------------------------------
# 主流程
# --------------------------------------------------------------------------

def parse_args(argv):
    p = argparse.ArgumentParser(
        description="OpenStarCloud 更新服务发布：校验 APK → 入 apks/ → 同步边缘 → 重启 → 验证"
    )
    p.add_argument("--apk", help="新版 APK 路径")
    p.add_argument("--notes", nargs="*", default=None,
                   help="本版更新说明（多条用空格分隔；不传则不改 notes.json）")
    p.add_argument("--notes-file", help="从文本文件读取更新说明，一行一条")
    p.add_argument("--aapt", help="aapt2 路径（默认自动找 build-tools）")
    p.add_argument("--local-only", action="store_true", help="只整理本地，不连服务器")
    p.add_argument("--verify-only", action="store_true", help="只做线上接口验证")
    p.add_argument("--no-restart", action="store_true", help="同步文件但不重启服务")
    p.add_argument("--dry-run", action="store_true", help="打印计划，不实际改动")
    p.add_argument("--ssh-host", default=DEFAULTS["ssh_host"])
    p.add_argument("--ssh-user", default=DEFAULTS["ssh_user"])
    p.add_argument("--ssh-pass", default=DEFAULTS["ssh_pass"])
    p.add_argument("--hostkey", default=DEFAULTS["hostkey"])
    p.add_argument("--remote-dir", default=DEFAULTS["remote_dir"])
    p.add_argument("--service", default=DEFAULTS["service"])
    p.add_argument("--port", type=int, default=DEFAULTS["port"])
    p.add_argument("--public-base", default=DEFAULTS["public_base"])
    return p.parse_args(argv)


def main(argv=None):
    args = parse_args(argv or sys.argv[1:])
    dry = args.dry_run
    remote = Remote(args, dry)

    if args.verify_only:
        log("只做接口验证")
        try:
            verify_api(args.public_base, None, strict=False)
        except (PublishError, HTTPError, URLError, OSError) as exc:
            log("警告：公网地址验证失败（%s），继续验证内网地址" % exc)
        verify_api("http://%s:%d" % (args.ssh_host, args.port), None)
        return 0

    if not args.apk:
        raise PublishError("缺少 --apk（或用 --verify-only 只做验证）")

    notes = args.notes
    if args.notes_file:
        with open(args.notes_file, "r", encoding="utf-8") as fh:
            notes = [line.strip() for line in fh if line.strip()]

    aapt2 = find_aapt2(args.aapt)
    log("aapt2: %s" % aapt2)
    info = check_apk(os.path.abspath(args.apk), aapt2)
    install_local(os.path.abspath(args.apk), info, notes, dry)

    if args.local_only:
        log("本地整理完成（--local-only，未上传）")
        return 0

    log("同步到边缘服务器 %s" % args.ssh_host)
    remote.ssh("mkdir -p %s/apks" % args.remote_dir)
    uploaded = False
    uploaded |= remote.upload_if_changed(
        os.path.join(APK_DIR, info["name"]), "apks/" + info["name"], "apk")
    for name in ("versioncodes.json", "notes.json", "server.py", "osc-update.service"):
        local = os.path.join(ROOT, name)
        if os.path.isfile(local):
            uploaded |= remote.upload_if_changed(local, name, name)

    need_restart = uploaded and not args.no_restart
    if args.no_restart:
        log("按参数要求不重启服务")
    elif not uploaded:
        log("文件均无变化，不重启服务（服务已是最新）")
    else:
        log("重启 %s" % args.service)
        if dry:
            log("[dry-run] systemctl restart %s" % args.service)
        else:
            remote.ssh("systemctl restart %s" % args.service)
            time.sleep(2)
            state = remote.ssh("systemctl is-active %s" % args.service)
            if state.strip() != "active":
                raise PublishError("服务启动失败，状态：%s" % (state or "(空)"))
            log("服务状态：%s" % state.strip())

    if dry:
        log("[dry-run] 结束，未做任何改动")
        return 0

    log("验证线上接口")
    local_base = "http://%s:%d" % (args.ssh_host, args.port)
    verify_api(local_base, info)
    if args.public_base:
        try:
            verify_api(args.public_base, info, timeout=10)
        except (PublishError, HTTPError, URLError, OSError) as exc:
            log(
                "警告：公网地址 %s 验证失败（%s）。\n"
                "      内网 %s 已正常；公网不可用通常是域名 DNS / 反向代理未配置，"
                "需要基础设施侧处理。" % (args.public_base, exc, local_base)
            )

    log("完成：%s  versionCode=%d  %s  sha256=%s"
        % (info["version"], info["versionCode"], human_size(info["size"]), info["sha256"]))
    if need_restart:
        log("（本轮有文件更新并已重启服务）")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except PublishError as exc:
        print("[publish] 失败：%s" % exc, file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        print("[publish] 已中断", file=sys.stderr)
        sys.exit(130)

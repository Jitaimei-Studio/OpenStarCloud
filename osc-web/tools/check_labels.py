#!/usr/bin/env python3
"""Validate that every backend setting key has a zh/en label.

Usage:
  python tools/check_labels.py --base http://127.0.0.1:5244 --user admin --password ***
"""
import argparse
import json
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
LABELS = ROOT / "labels.js"
KEYS_FILE = ROOT.parent / "settings_keys.txt"


def parse_labels():
    text = LABELS.read_text(encoding="utf-8")
    start = text.find("var settingText = {")
    if start < 0:
        return set()
    end = text.find("\n  };", start)
    block = text[start:end]
    return set(re.findall(r"^\s+'([a-zA-Z0-9_]+)':\s*\{", block, re.M))


def api(base, path, payload=None, token=None):
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(base.rstrip("/") + path, data=data)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", token)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8", "replace"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:5244")
    ap.add_argument("--user", default="admin")
    ap.add_argument("--password", default="")
    args = ap.parse_args()

    labels = parse_labels()
    keys = []
    try:
        login = api(args.base, "/api/auth/login", {
            "username": args.user,
            "password": args.password,
            "captcha_token": "",
            "remember": False,
            "next": "",
        })
        token = (login.get("data") or {}).get("token")
        result = api(args.base, "/api/admin/setting/list", token=token)
        items = result.get("data") or []
        keys = [item.get("key") for item in items if item.get("key")]
    except Exception as exc:
        print("API failed:", exc)
        if KEYS_FILE.exists():
            for line in KEYS_FILE.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if not line or line.startswith("==="):
                    continue
                keys.append(line.split("\t")[0])
    missing = sorted(set(keys) - labels)
    print("coverage: %d/%d" % (len(set(keys)) - len(missing), len(set(keys))))
    print("missing: %d" % len(missing))
    if missing:
        print("\n".join(missing))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

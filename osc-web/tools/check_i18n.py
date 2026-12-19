#!/usr/bin/env python3
"""Scan a running page for Chinese residue in English mode.

Start Edge/Chrome with --remote-debugging-port=9222, then:
  python tools/check_i18n.py --port 9222
"""
import argparse
import json
import re
import time
import urllib.request

import websocket


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=9222)
    ap.add_argument("--wait", type=float, default=3.0)
    args = ap.parse_args()
    tabs = json.loads(urllib.request.urlopen(
        "http://127.0.0.1:%d/json/list" % args.port).read().decode())
    pages = [t for t in tabs if t.get("type") == "page"]
    if not pages:
        raise SystemExit("no page tab")
    ws = websocket.create_connection(pages[0]["webSocketDebuggerUrl"],
                                     timeout=20, suppress_origin=True)
    seq = 0

    def cmd(method, params=None):
        nonlocal seq
        seq += 1
        ws.send(json.dumps({"id": seq, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(ws.recv())
            if msg.get("id") == seq:
                return msg.get("result", {})

    def evaluate(expr):
        res = cmd("Runtime.evaluate", {"expression": expr, "returnByValue": True,
                                       "awaitPromise": True})
        return res.get("result", {}).get("value")

    cmd("Runtime.enable")
    evaluate("localStorage.setItem('osc_lang','en');location.reload();'ok'")
    time.sleep(args.wait)
    text = evaluate("""(function(){
      var clone=document.body.cloneNode(true);
      var remove=clone.querySelectorAll('script,style,textarea,input,pre,.brand-title,.brand-sub,.announcement-card,.announcement-mini,.file-name,.admin-row-title,.md-panel,.md-body,.footer-lang');
      for(var i=remove.length-1;i>=0;i--){if(remove[i].parentNode)remove[i].parentNode.removeChild(remove[i]);}
      return clone.innerText||'';
    })()""") or ""
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    excluded = ('\u5feb\u901f\u4f20\u9001', '\u4f7f\u7528\u534f\u8bae', 'All rights reserved', 'Jitaimei Studio')
    bad = [ln for ln in lines if re.search(r"[\u4e00-\u9fa5]", ln) and not any(x in ln for x in excluded)]
    print("scanned lines: %d" % len(lines))
    print("chinese residue lines: %d" % len(bad))
    for line in bad[:40]:
        print("  " + line)
    ws.close()
    return 0 if not bad else 1


if __name__ == "__main__":
    raise SystemExit(main())

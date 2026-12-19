import os
import sys
import time

import pyautogui
import win32gui
import win32con

TITLE_SUB = "Windows 2000 Professional"
SHOT_DIR = r"[source-root]\osc-desktop\legacy\dist\vm"
os.makedirs(SHOT_DIR, exist_ok=True)


def find_window():
    found = []

    def cb(h, _):
        if not win32gui.IsWindowVisible(h):
            return True
        title = win32gui.GetWindowText(h)
        if TITLE_SUB in title and "VMware" in title:
            found.append(h)
        return True

    win32gui.EnumWindows(cb, None)
    if not found:
        raise RuntimeError("VMware window not found")
    return found[0]


def rect():
    return win32gui.GetWindowRect(find_window())


def activate():
    h = find_window()
    pyautogui.press("alt")
    time.sleep(0.3)
    try:
        win32gui.SetForegroundWindow(h)
    except Exception:
        pass
    time.sleep(0.5)
    return h


def shot(name):
    r = rect()
    region = (r[0], r[1], r[2] - r[0], r[3] - r[1])
    img = pyautogui.screenshot(region=region)
    path = os.path.join(SHOT_DIR, name + ".png")
    img.save(path)
    print(path, img.size, r)


def click(x, y, clicks=1):
    r = rect()
    pyautogui.click(r[0] + x, r[1] + y, clicks=clicks)
    time.sleep(0.4)


def dclick(x, y):
    click(x, y, clicks=2)


def key(k, presses=1):
    for _ in range(presses):
        pyautogui.press(k)
        time.sleep(0.15)


def hotkey(a, b):
    pyautogui.hotkey(a, b)
    time.sleep(0.3)


def write(text, interval=0.02):
    pyautogui.write(text, interval=interval)
    time.sleep(0.2)


def enter_guest():
    activate()
    click(400, 400)
    hotkey("ctrl", "g")
    time.sleep(0.5)


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "shot":
        activate()
        shot(sys.argv[2])
    elif cmd == "activate":
        activate()
        print("ok")
    elif cmd == "enter":
        enter_guest()
        print("ok")

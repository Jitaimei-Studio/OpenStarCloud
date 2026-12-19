# OpenStarCloud Desktop for Windows

[简体中文](README.zh-CN.md) | **English**

OpenStarCloud Desktop is a lightweight WPF (`.NET Framework 4.0`, C# 5) front end for the official OpenList v4.2.10 Windows builds. It targets Windows 7 and newer, including 32-bit Windows 7.

## Features

- Bundled official OpenList backend (`amd64` or `386`), default port 9180, auto +1 when busy.
- Main window with service state, local/LAN addresses, copy buttons, storage status and large Start / Stop / Restart / Open browser buttons.
- No embedded WebBrowser: files open in the system default browser; “Open LAN address” opens the physical LAN IPv4 URL.
- Default first-run account `admin / 123` (same as the Android edition), shown masked on the main window and on the setup finish page. Existing configs are not overwritten.
- Windows Firewall inbound rule task in the installer; removed on uninstall.
- **Bilingual UI (0.1.8)**: Follow system / 简体中文 / English, persisted in `data/ui-settings.json`; app restarts automatically after switching.
- English/Chinese coverage for main UI, settings, Storage dialog, update dialog, tray menu, prompts and errors.

## Run from source build

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
build\OpenStarCloud.exe
```

The app stores its data under `%LOCALAPPDATA%\OpenStarCloud` by default (`OPENSTARCLOUD_HOME` can override it for tests).

## Language

Settings → **Language**:

- Follow system
- 简体中文
- English

The choice is written to `data\ui-settings.json`. Switching shows a confirmation and restarts the app, so every page, dialog, tray item and update window is rebuilt in the new language.

## Current 0.1.11 (web 1.1.34, About versions)

Web resources are synced to ES5 **1.1.34** / ES3 **1.1.34**, including `vendor/highlight/` (19 files). The About page shows four versions: desktop `v0.1.11 (111)`, OpenList backend, ES5 and ES3. Frontend versions are extracted at pack time from `web/app.js` and `web/compat/compat.js`; missing versions fail the build.

Theme default: Follow system; if the Windows theme preference is missing (Win7/8/8.1), fall back to dark. Manual Light/Dark always wins. See [docs/0.1.11-about.md](docs/0.1.11-about.md).

## 0.1.10 (historical)


Light mode now uses a dark-on-light palette across the main window, settings, log preview, update dialog and About page. Gray buttons use dark text, primary buttons stay blue/white, and disabled buttons use muted text with opacity. The log box is white with dark text and a border in light mode, inverse in dark.

Appearance offers **Follow system / Light / Dark**; system theme changes rebuild the current page immediately without restart. See [docs/0.1.10-theme.md](docs/0.1.10-theme.md) for screenshots and hashes.

## 0.1.9 installers (historical)


`OpenStarCloud-Setup.exe` (36,352 B) auto-selects one of four MSIs by system language and CPU architecture:

- `OpenStarCloud-0.1.9-x64.msi` / `-x64-en.msi`
- `OpenStarCloud-0.1.9-x86.msi` / `-x86-en.msi`

Run the launcher from the same folder as the four MSIs. It calls `msiexec /i` directly and does not extract to `%TEMP%`. x64 uses amd64 only; x86 uses 386 only; both install to `backend/bin/openlist.exe`. Desktop and Start-menu shortcuts are created by default.

See [docs/0.1.9-msi.md](docs/0.1.9-msi.md) for sizes, hashes and selection output.

## 0.1.8 installer (historical)


The final package is a **native MSI**, built with WiX Toolset 3.14. It does not use a .NET bootstrap and does not self-extract to `%TEMP%`.

[OpenStarCloud-0.1.8.msi](OpenStarCloud-0.1.8.msi)

- Size: 141,332,480 B (134.73 MiB)
- SHA256: `0EE429E700D938CE79B8CAB9AC4EBCA14E45527FD2E73E94D9E23C0E83D37F5A`
- Per-machine install to `C:\Program Files\OpenStarCloud` (x64 MSI)
- Desktop shortcut created by default; Start-menu shortcut is a level-0 feature (not installed by default)
- HKCU Run autostart is written by a custom action (`--minimized`); removed on uninstall
- Firewall rules for both `backend\openlist-amd64.exe` and `backend\openlist-386.exe`; failures ignored
- Existing .NET 4.x is detected via the registry; if missing, the bundled `ndp40.exe /q /norestart` runs via a deferred CA (exit is normalized to 0)
- Uninstall removes Program Files, shortcuts, firewall rules and HKCU Run; `%LOCALAPPDATA%\OpenStarCloud` data is preserved
- Payload includes app (`3,121,152 B`), flat backend files, `web\*` (51 files; ES5 1.1.31 / ES3 1.1.32, compat 29 incl. driver-i18n.js and labels.js), `ndp40.exe`, icon and both READMEs
- `msiexec /a` administrative extraction was verified: 56 files, 394,377,337 B, all key files present

The `manual-0.1.7\install-manual.cmd` fallback remains in the desktop folder for machines where MSI installation is blocked.

See `docs/win11-diagnostics.md` for the Win11 checklist.

## 0.1.7 bilingual app


Windows updates use `latest/latest-win.json` on Star. Every release must update `version`, `versionCode`, `size`, `sha256`, `downloadUrl` (with `&v=<ver>-<sha8>`), and `notes`; mirror the JSON to `osc_update/latest-win.json`. See [docs/release-windows.md](docs/release-windows.md).

## Known limitations

- The MSI is not code-signed.
- MSI install/uninstall and custom actions (firewall, HKCU Run, ndp40) have not been run in this sandbox; `msiexec /a` payload extraction passed. Clean-machine `/i` and `/x` are required.
- The final `OpenStarCloud-0.1.8.msi` is Chinese UI; `OpenStarCloud-0.1.8-en.msi` is the English variant. Windows Installer/WiX supports one UI language per MSI, so automatic system-language selection in one MSI is not possible; choose the matching MSI. The app itself is bilingual.
- Win7 32-bit is not covered by this x64 MSI; the app/backend support it, but the package is x64 per Program Files.
- OpenList v4.2.10 has no storage-level read-only field; the desktop read-only flag is UI metadata only.

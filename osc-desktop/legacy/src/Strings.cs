using System;
using System.Collections.Generic;

namespace OpenStarCloud.Legacy
{
    /// <summary>Bilingual UI strings. Chinese is the default fallback (and fixed default on Windows 2000).</summary>
    internal static class Strings
    {
        public const string Auto = "auto";
        public const string Chinese = "zh";
        public const string English = "en";

        private static readonly Dictionary<string, string> Zh = new Dictionary<string, string>();
        private static readonly Dictionary<string, string> En = new Dictionary<string, string>();
        private static bool _chinese = true;
        private static string _mode = Auto;

        static Strings()
        {
            Build();
        }

        public static string Mode
        {
            get { return _mode; }
        }

        public static bool IsChinese
        {
            get { return _chinese; }
        }

        public static void Configure(string mode)
        {
            if (mode == Chinese) { _mode = Chinese; _chinese = true; return; }
            if (mode == English) { _mode = English; _chinese = false; return; }

            _mode = Auto;
            if (OsInfo.IsWin2000) { _chinese = true; return; }

            int lang = OsInfo.UiLanguage;
            if (lang == 0) { _chinese = true; return; }
            _chinese = (lang & 0x3ff) == 0x04;
        }

        public static string T(string key)
        {
            Dictionary<string, string> map = _chinese ? Zh : En;
            string value;
            if (map.TryGetValue(key, out value)) return value;
            return key;
        }

        public static string Format(string key, params object[] args)
        {
            return string.Format(T(key), args);
        }

        private static void Add(string key, string zh, string en)
        {
            Zh.Add(key, zh);
            En.Add(key, en);
        }

        private static void Build()
        {
            Add("app.desktop", "桌面版", "Desktop");

            Add("nav.browse", "文件浏览", "Files");
            Add("nav.storage", "挂载管理", "Storages");
            Add("nav.settings", "设置", "Settings");
            Add("nav.browseShort", "文件", "Files");
            Add("nav.storageShort", "挂载", "Mount");
            Add("nav.settingsShort", "设置", "Config");
            Add("sidebar.openData", "打开数据目录", "Open data folder");
            Add("sidebar.viewLog", "查看运行日志", "View log");
            Add("sidebar.trayNote", "关闭窗口不退出，双击托盘图标恢复", "Closing keeps it in the tray; double-click to restore");
            Add("sidebar.port", "端口", "Port");

            Add("card.state", "服务状态", "Service");
            Add("card.address", "访问地址", "Address");
            Add("card.backend", "后端版本", "Backend");
            Add("card.memory", "内存占用", "Memory");

            Add("status.running", "运行中", "Running");
            Add("status.starting", "启动中…", "Starting...");
            Add("status.stopped", "已停止", "Stopped");
            Add("status.error", "启动失败", "Failed");

            Add("mode.legacy", "Legacy 后端（Python 2.6）", "Legacy backend (Python 2.6)");
            Add("mode.go", "Go 后端", "Go backend");

            Add("addr.local", "本机", "Local");
            Add("addr.lan", "局域网", "LAN");
            Add("addr.storageCount", "存储：{0} 个已启用", "Storages: {0} enabled");
            Add("addr.lanOk", "局域网可访问", "LAN reachable");
            Add("addr.localOnly", "仅本机", "Local only");

            Add("account.title", "默认账号", "Default account");
            Add("account.user", "用户名", "User");
            Add("account.password", "密码", "Password");
            Add("account.show", "显示", "Show");
            Add("account.hide", "隐藏", "Hide");
            Add("account.hint", "默认账号仅用于首次登录，可在管理后台修改；若已修改请以实际密码为准。",
                "The default account is for the first login only and can be changed in the admin UI.");

            Add("action.start", "启动服务", "Start");
            Add("action.stop", "停止", "Stop");
            Add("action.restart", "重启", "Restart");
            Add("action.open", "在浏览器打开", "Open in browser");
            Add("action.openLan", "用局域网地址打开", "Open via LAN");
            Add("action.hint", "关闭窗口后服务继续在托盘运行", "The service keeps running in the tray after closing");

            Add("storage.title", "存储状态", "Storage status");
            Add("storage.enabledZero", "尚未启用存储", "No storage enabled");
            Add("storage.enabledCount", "已启用 {0} 个存储", "{0} storage(s) enabled");
            Add("storage.total", "共 {0} 个存储，{1} 个已启用", "{0} storage(s), {1} enabled");
            Add("storage.hint", "文件浏览请点击“在浏览器打开”；此处可添加本地目录作为存储。",
                "Use \"Open in browser\" to browse files; add local folders as storage here.");
            Add("storage.add", "添加存储", "Add storage");
            Add("storage.manage", "挂载管理", "Manage");
            Add("storage.refresh", "刷新", "Refresh");
            Add("storage.hint2", "文件浏览已移至系统浏览器，点击“在浏览器打开”。",
                "File browsing moved to your system browser; click \"Open in browser\".");
            Add("storage.steps", "使用步骤\r\n1. 添加或启用一个存储；2. 点“在浏览器打开”；3. 在浏览器中浏览 / 上传 / 登录管理。\r\n局域网设备请使用上方“局域网”地址访问。",
                "How to use\r\n1. Add or enable a storage; 2. Click \"Open in browser\"; 3. Browse / upload / log in from the browser.\r\nLAN devices should use the \"LAN\" address above.");
            Add("storage.legacyNote", "legacy 后端由本机 Python 2.6 提供，搜索与在线预览由后端提供，功能以兼容为准。",
                "The legacy backend runs on the bundled Python 2.6; search and online preview come from the backend, compatibility comes first.");
            Add("storage.edit", "编辑", "Edit");
            Add("storage.editTitle", "编辑存储", "Edit storage");
            Add("storage.mountPath", "挂载路径", "Mount path");
            Add("storage.remark", "备注", "Remark");
            Add("storage.mountHint", "挂载路径必须以“/”开头，且不能包含空格，例如 /docs。",
                "The mount path must start with \"/\" and contain no spaces, for example /docs.");
            Add("storage.badMount", "挂载路径必须以“/”开头且不能包含空格。",
                "The mount path must start with \"/\" and contain no spaces.");
            Add("storage.save", "保存", "Save");
            Add("storage.cancel", "取消", "Cancel");
            Add("storage.unsupportedAdmin", "该后端版本不支持多存储管理，请升级后端。",
                "This backend version does not support storage management. Please upgrade the backend.");
            Add("storage.driverLocal", "本地目录", "Local folder");
            Add("storage.enabled", "已启用", "Enabled");
            Add("storage.disabled", "已停用", "Disabled");
            Add("storage.addTitle", "选择要挂载的本地目录", "Choose a local folder to mount");
            Add("storage.folderMissing", "目录不存在", "Folder does not exist");
            Add("storage.createFailed", "添加存储失败：", "Failed to add storage: ");
            Add("storage.loadFailed", "读取存储失败：", "Failed to load storages: ");
            Add("storage.updateFailed", "保存存储失败：", "Failed to save the storage: ");
            Add("storage.deleteFailed", "删除存储失败：", "Failed to delete the storage: ");
            Add("storage.loading", "正在读取存储…", "Loading storages...");
            Add("storage.empty", "暂无存储，点击“添加存储”挂载本地目录。",
                "No storage yet. Click \"Add storage\" to mount a local folder.");
            Add("storage.notRunning", "服务未启动", "The service is not running");
            Add("storage.loginFailed", "管理员登录失败：", "Admin login failed: ");
            Add("storage.requestFailed", "请求失败：", "Request failed: ");
            Add("storage.sessionExpired", "管理员会话已失效", "The admin session expired");
            Add("storage.deleteConfirm", "确定删除存储“{0}”吗？只删除挂载记录，不会删除文件。",
                "Delete storage \"{0}\"? Only the mount is removed; files are kept.");
            Add("storage.deleteTitle", "删除存储", "Delete storage");
            Add("storage.enable", "启用", "Enable");
            Add("storage.disable", "停用", "Disable");
            Add("storage.delete", "删除", "Delete");
            Add("storage.close", "关闭", "Close");

            Add("copied", "已复制", "Copied");
            Add("copy", "复制", "Copy");
            Add("error.title", "提示", "Notice");
            Add("error.openLocal", "服务尚未运行，请先启动服务。", "The service is not running. Please start it first.");
            Add("error.noLan", "未检测到局域网地址。", "No LAN address detected.");
            Add("error.noPort", "未找到可用端口（9178-9198 均被占用），详情见日志。",
                "No free port found (9178-9198 are all in use). See the log for details.");
            Add("error.noLog", "日志文件还不存在。", "The log file does not exist yet.");
            Add("error.backendMissing", "未找到后端文件：", "Backend not found: ");
            Add("error.legacyMissing", "未找到 legacy 后端：", "Legacy backend not found: ");
            Add("error.portBusy", "端口 {0} 已被占用。", "Port {0} is in use.");
            Add("error.backendTimeout", "后端启动超时。", "The backend did not start in time.");
            Add("error.backendExit", "后端启动失败（退出码 {0}）。", "The backend failed to start (exit code {0}).");

            Add("tray.show", "显示主界面", "Show window");
            Add("tray.open", "打开界面", "Open");
            Add("tray.start", "启动服务", "Start service");
            Add("tray.stop", "停止服务", "Stop service");
            Add("tray.restart", "重启服务", "Restart service");
            Add("tray.settings", "设置", "Settings");
            Add("tray.exit", "退出", "Exit");
            Add("tray.balloon.title", "OpenStarCloud Legacy", "OpenStarCloud Legacy");
            Add("tray.balloon.text", "程序仍在后台运行，双击托盘图标可重新打开。",
                "Still running in the notification area. Double-click the tray icon to reopen.");

            Add("settings.title", "设置", "Settings");
            Add("settings.port", "服务端口", "Service port");
            Add("settings.portHint", "端口被占用时会自动改用 9178-9198 中的空闲端口。",
                "If the port is taken, a free port in 9178-9198 is used automatically.");
            Add("settings.datadir", "数据目录", "Data folder");
            Add("settings.browse", "浏览…", "Browse...");
            Add("settings.autostart", "开机自动启动", "Start with Windows");
            Add("settings.language", "界面语言", "Language");
            Add("settings.language.auto", "跟随系统", "Follow system");
            Add("settings.language.zh", "中文", "中文");
            Add("settings.language.en", "English", "English");
            Add("settings.ok", "确定", "OK");
            Add("settings.cancel", "取消", "Cancel");
            Add("settings.badDir", "数据目录无效或无法写入，请更换目录。",
                "The data folder is invalid or not writable. Please choose another one.");
            Add("settings.languageNote", "修改界面语言后需要重启应用。", "Restart the app after changing the language.");
            Add("settings.checkUpdate", "检查更新", "Check for updates");
            Add("settings.legacyNote", "当前系统使用 legacy 后端（Python 2.6），搜索与在线预览由后端提供，功能以兼容为准。",
                "This system uses the legacy backend (Python 2.6); search and online preview come from the backend, compatibility comes first.");

            Add("lang.restart.title", "需要重启", "Restart required");
            Add("lang.restart.text", "界面语言已修改，需要重启应用后生效。现在重启吗？",
                "The interface language has changed. Restart the app now?");

            Add("about.title", "关于", "About");
            Add("about.client", "桌面版", "Desktop");
            Add("about.backend", "OpenList 后端", "OpenList backend");
            Add("about.es5", "ES5 前端", "ES5 frontend");
            Add("about.es3", "ES3 前端", "ES3 frontend");
            Add("about.mode", "运行模式", "Mode");
            Add("about.os", "操作系统", "Operating system");
            Add("about.build", "构建日期", "Build date");
            Add("about.close", "关闭", "Close");

            Add("update.title", "检查更新", "Check for updates");
            Add("update.checking", "正在检查更新…", "Checking for updates...");
            Add("update.found", "发现新版本", "New version available");
            Add("update.checked", "已完成检查", "Check complete");
            Add("update.failedShort", "检查失败", "Check failed");
            Add("update.retryHint", "请稍后再试", "Please try again later");
            Add("update.notes", "更新说明", "What's new");
            Add("update.size", "包大小", "Size");
            Add("update.source", "更新源", "Source");
            Add("update.later", "稍后", "Later");
            Add("update.download", "下载", "Download");
            Add("update.downloadInstall", "下载并安装", "Download & install");
            Add("update.downloading", "正在下载…", "Downloading...");
            Add("update.downloaded", "已下载到：", "Downloaded to: ");
            Add("update.installing", "正在安装更新…", "Installing update...");
            Add("update.downloadFailed", "下载失败：", "Download failed: ");
            Add("update.verifyRetry", "校验不一致，已删除，正在重试…", "Checksum mismatch; deleted, retrying...");
            Add("update.verifyFailed", "安装包校验失败，已删除，请稍后重试。",
                "The installer checksum did not match. It was deleted; please retry later.");
            Add("update.installFailed", "启动安装包失败：", "Failed to launch the installer: ");
            Add("update.noNotes", "暂无更新说明。", "No release notes.");
            Add("update.newer", "发现新版本 {0}（当前 {1}）。", "New version {0} available (current {1}).");
            Add("update.isLatest", "当前已是最新版本。", "You are up to date.");
            Add("update.isAhead", "当前版本比清单更新。", "The current version is newer than the manifest.");
            Add("update.failed", "检查更新失败：", "Update check failed: ");
            Add("update.noResponse", "无响应", "no response");
            Add("update.notJson", "返回不是 JSON", "response is not JSON");
            Add("update.badManifest", "清单缺少 version/versionCode/url", "manifest missing version/versionCode/url");
            Add("update.sourceHttp", "HTTP API", "HTTP API");
            Add("update.sourceStatic", "静态清单", "Static manifest");
            Add("update.sourceStar", "Star 网盘", "Star drive");
            Add("update.sourceTest", "测试清单", "Test manifest");
        }
    }
}

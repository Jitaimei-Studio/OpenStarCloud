using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

namespace OpenStarCloud
{
    /// <summary>Runtime UI language. Chinese source strings are the keys; English comes from the dictionary.</summary>
    internal static class Strings
    {
        public const string Auto = "auto";
        public const string Chinese = "zh-CN";
        public const string English = "en-US";

        private static bool _loaded;
        private static string _mode = Auto;
        private static string _language = Chinese;
        private static readonly Dictionary<string, string> Map =
            new Dictionary<string, string>(StringComparer.Ordinal);
        private static readonly List<KeyValuePair<string, string>> Replacements =
            new List<KeyValuePair<string, string>>();

        public static string Mode
        {
            get { Ensure(); return _mode; }
        }

        public static string Language
        {
            get { Ensure(); return _language; }
        }

        public static bool IsEnglish
        {
            get { Ensure(); return _language == English; }
        }

        public static void Ensure()
        {
            if (_loaded) return;
            _loaded = true;
            BuildDictionary();
            LoadSetting();
        }

        private static void LoadSetting()
        {
            try
            {
                string file = SettingFile;
                if (!File.Exists(file)) return;
                Dictionary<string, object> d = Json.Dict(Json.Parse(File.ReadAllText(file, Encoding.UTF8)));
                string m = Json.GetString(d, "language", Auto);
                _mode = NormalizeMode(m);
            }
            catch { _mode = Auto; }
            _language = Resolve(_mode);
        }

        public static void SetMode(string mode)
        {
            Ensure();
            _mode = NormalizeMode(mode);
            _language = Resolve(_mode);
            try
            {
                AppPaths.Ensure();
                string json = "{\r\n  \"language\": \"" + _mode + "\"\r\n}\r\n";
                File.WriteAllText(SettingFile, json, new UTF8Encoding(false));
            }
            catch { }
        }

        private static string SettingFile
        {
            get { return Path.Combine(AppPaths.DataDir, "ui-settings.json"); }
        }

        private static string NormalizeMode(string mode)
        {
            if (string.Equals(mode, Chinese, StringComparison.OrdinalIgnoreCase)) return Chinese;
            if (string.Equals(mode, English, StringComparison.OrdinalIgnoreCase)) return English;
            if (string.Equals(mode, "zh", StringComparison.OrdinalIgnoreCase)) return Chinese;
            if (string.Equals(mode, "en", StringComparison.OrdinalIgnoreCase)) return English;
            return Auto;
        }

        private static string Resolve(string mode)
        {
            if (mode == Chinese || mode == English) return mode;
            try
            {
                string name = CultureInfo.CurrentUICulture.Name;
                if (name.StartsWith("zh", StringComparison.OrdinalIgnoreCase)) return Chinese;
                if (name.StartsWith("en", StringComparison.OrdinalIgnoreCase)) return English;
                // Chinese Windows often exposes zh-CN; fall back to the OS UI language.
                name = CultureInfo.InstalledUICulture.Name;
                if (name.StartsWith("zh", StringComparison.OrdinalIgnoreCase)) return Chinese;
            }
            catch { }
            return English;
        }

        public static string T(string text)
        {
            Ensure();
            if (!IsEnglish || string.IsNullOrEmpty(text)) return text;
            string exact;
            if (Map.TryGetValue(text, out exact)) return exact;

            string result = text;
            Match m = Regex.Match(result, @"^已启用 (\d+) 个存储$");
            if (m.Success) return m.Groups[1].Value + " storage(s) enabled";
            m = Regex.Match(result, @"^存储：(\d+) 个已启用$");
            if (m.Success) return "Storage: " + m.Groups[1].Value + " enabled";
            m = Regex.Match(result, @"^(\d+) 个挂载 · (.+)$");
            if (m.Success) return m.Groups[1].Value + " mount(s) · " + T(m.Groups[2].Value);
            m = Regex.Match(result, @"^(\d+) 个存储$");
            if (m.Success) return m.Groups[1].Value + " storage(s)";
            m = Regex.Match(result, @"^已启用挂载 (.+)$");
            if (m.Success) return "Enabled mount " + m.Groups[1].Value;
            m = Regex.Match(result, @"^已禁用挂载 (.+)$");
            if (m.Success) return "Disabled mount " + m.Groups[1].Value;
            m = Regex.Match(result, @"^已删除挂载 (.+)$");
            if (m.Success) return "Deleted mount " + m.Groups[1].Value;
            m = Regex.Match(result, @"^发现新版本 v(.+)$");
            if (m.Success) return "New version v" + m.Groups[1].Value;

            for (int i = 0; i < Replacements.Count; i++)
            {
                if (result.IndexOf(Replacements[i].Key, StringComparison.Ordinal) >= 0)
                    result = result.Replace(Replacements[i].Key, Replacements[i].Value);
            }
            return result;
        }

        /// <summary>Translate every string content in a WPF visual/logical tree.</summary>
        public static void Apply(DependencyObject root)
        {
            if (root == null || !IsEnglish) return;
            try { Walk(root); } catch { }
        }

        private static void Walk(DependencyObject node)
        {
            if (node == null) return;

            Window w = node as Window;
            if (w != null) w.Title = T(w.Title);

            TextBlock tb = node as TextBlock;
            if (tb != null && !string.IsNullOrEmpty(tb.Text)
                && tb.Text.IndexOf(":\\", StringComparison.Ordinal) < 0
                && !tb.Text.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                && !tb.Text.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                tb.Text = T(tb.Text);

            ContentControl cc = node as ContentControl;
            if (cc != null && cc.Content is string) cc.Content = T((string)cc.Content);

            HeaderedContentControl hcc = node as HeaderedContentControl;
            if (hcc != null && hcc.Header is string) hcc.Header = T((string)hcc.Header);

            FrameworkElement fe = node as FrameworkElement;
            if (fe != null && fe.ToolTip is string) fe.ToolTip = T((string)fe.ToolTip);

            int n = 0;
            try { n = VisualTreeHelper.GetChildrenCount(node); } catch { n = 0; }
            for (int i = 0; i < n; i++)
            {
                DependencyObject child = null;
                try { child = VisualTreeHelper.GetChild(node, i); } catch { }
                if (child != null) Walk(child);
            }
        }

        private static void Add(string zh, string en)
        {
            if (!Map.ContainsKey(zh)) Map.Add(zh, en);
        }

        private static void R(string zh, string en)
        {
            Replacements.Add(new KeyValuePair<string, string>(zh, en));
        }

        private static void BuildDictionary()
        {
            // Shell / sidebar
            Add("OpenStarCloud 桌面版", "OpenStarCloud Desktop");
            Add("桌面版", "Desktop");
            Add("桌面版 ", "Desktop ");
            Add("已停止", "Stopped");
            Add("运行中", "Running");
            Add("启动中…", "Starting…");
            Add("启动中...", "Starting…");
            Add("服务状态", "Service status");
            Add("访问地址", "Access address");
            Add("OpenList 版本", "OpenList version");
            Add("内存占用", "Memory");
            Add("本机", "Local");
            Add("局域网", "LAN");
            Add("复制", "Copy");
            Add("复制失败：", "Copy failed: ");
            Add("已复制。", "Copied.");
            Add("端口 —", "Port —");
            Add("服务未启动", "Service not started");
            Add("文件浏览", "Files");
            Add("挂载管理", "Mounts");
            Add("设置", "Settings");
            Add("打开数据目录", "Open data folder");
            Add("查看运行日志", "View logs");
            Add("关闭窗口不退出，双击托盘图标恢复", "Closing keeps it in the tray. Double-click the tray icon to restore.");
            Add("关闭窗口后服务继续在托盘运行", "Service keeps running in the tray after closing.");
            Add("最小化", "Minimize");
            Add("关闭到托盘", "Close to tray");

            // Home / status
            Add("启动服务", "Start service");
            Add("停止", "Stop");
            Add("重启", "Restart");
            Add("在浏览器打开", "Open in browser");
            Add("用局域网地址打开", "Open LAN address");
            Add("局域网可访问", "LAN accessible");
            Add("局域网可访问（防火墙未确认）", "LAN accessible (firewall unconfirmed)");
            Add("仅本机", "Local only");
            Add("仅本机 / 局域网异常", "Local only / LAN error");
            Add("局域网访问异常", "LAN access error");
            Add("检测中…", "Checking…");
            Add("检测中...", "Checking…");
            Add("后端未运行；启动服务后检测局域网访问。", "Backend is not running. Start the service to test LAN access.");
            Add("启动服务后检测局域网访问。", "Start the service to test LAN access.");
            Add("存储：", "Storage: ");
            Add("存储：无", "Storage: none");
            Add("存储：全部禁用", "Storage: all disabled");
            Add("存储：读取中", "Storage: loading");
            Add("存储状态", "Storage status");
            Add("默认账号", "Default account");
            Add("用户名", "Username");
            Add("密码", "Password");
            Add("显示", "Show");
            Add("隐藏", "Hide");
            Add("默认账号仅用于首次登录，可在管理后台修改；若已修改请以实际密码为准。",
                "The default account is for first login only. Change it in the admin panel; if already changed, use the actual password.");
            Add("正在检查挂载…", "Checking mounts…");
            Add("正在检查挂载...", "Checking mounts…");
            Add("正在读取已配置的存储。", "Loading configured storage.");
            Add("挂载读取失败", "Failed to load mounts");
            Add("还没有挂载任何存储", "No storage mounted yet");
            Add("所有存储都已禁用", "All storage is disabled");
            Add("点“添加存储”挂载本地目录或网盘；添加后在浏览器中浏览文件。",
                "Click Add storage to mount a local folder or cloud drive; then browse files in your browser.");
            Add("在“挂载管理”中启用一个存储；文件浏览请使用系统浏览器。",
                "Enable a storage in Mounts; use your system browser to browse files.");
            Add("文件浏览请点击“在浏览器打开”或“用局域网地址打开”。",
                "Click Open in browser or Open LAN address to browse files.");
            Add("已启用 ", "Enabled ");
            Add("添加存储", "Add storage");
            Add("刷新", "Refresh");
            Add("使用步骤", "Steps");
            Add("文件浏览已移至系统浏览器：点击“在浏览器打开”或“用局域网地址打开”。",
                "File browsing moved to your system browser: click Open in browser or Open LAN address.");
            Add("1. 添加或启用一个存储；2. 点“在浏览器打开”；3. 在浏览器中浏览 / 上传 / 登录管理。",
                "1. Add or enable a storage; 2. Click Open in browser; 3. Browse / upload / sign in from the browser.");
            Add("局域网设备请用上方“局域网”地址；安装时勾选“允许局域网访问”可通过 Windows 防火墙。",
                "For LAN devices use the LAN address above; select Allow LAN access during setup to pass Windows Firewall.");
            Add("正在启动服务，启动后将用默认浏览器打开。", "Starting the service; the default browser will open when ready.");
            Add("正在启动服务，启动后将用局域网地址打开。", "Starting the service; the LAN address will open when ready.");
            Add("未检测到局域网 IPv4。", "No LAN IPv4 address found.");
            Add("请先启动 OpenList 服务。", "Start the OpenList service first.");
            Add("关闭窗口后服务继续在托盘运行", "The service keeps running in the tray after closing.");

            // Settings
            Add("启动项、端口、数据目录与更新检查", "Startup, port, folders and updates");
            Add("启动与端口", "Startup & port");
            Add("开机自启", "Start with Windows");
            Add("登录 Windows 后自动最小化到托盘并启动文件服务。",
                "Minimize to the tray and start the file service after Windows sign-in.");
            Add("已关闭", "Off");
            Add("已开启", "On");
            Add("服务端口", "Service port");
            Add("默认 9180；被占用时自动 +1。修改端口会重启后端。",
                "Default 9180; automatically +1 if busy. Changing the port restarts the backend.");
            Add("保存并重启", "Save & restart");
            Add("数据与日志", "Data & logs");
            Add("数据目录", "Data folder");
            Add("日志目录", "Logs folder");
            Add("打开", "Open");
            Add("清空日志", "Clear logs");
            Add("版本更新", "Updates");
            Add("检查更新", "Check for updates");
            Add("Windows 清单 latest-win.json：HTTPS/HTTP API 优先，失败自动降级 Star 静态清单；按 versionCode 比较。",
                "Windows manifest latest-win.json: HTTPS/HTTP API first, fall back to Star static manifest; compare versionCode.");
            Add("尚未检查", "Not checked");
            Add("关于", "About");
            Add("产品", "Product");
            Add("OpenList 后端", "OpenList backend");
            Add("管理员账号", "Admin account");
            Add("运行环境", "Runtime");
            Add("64 位", "64-bit");
            Add("32 位", "32-bit");
            Add("语言 / Language", "Language / 语言");
            Add("界面语言", "Interface language");
            Add("跟随系统", "Follow system");
            Add("简体中文", "Simplified Chinese");
            Add("切换语言后应用会自动重启。", "The app will restart automatically after changing the language.");
            Add("语言", "Language");
            Add("语言已切换，应用将重启。", "Language changed. The app will restart.");

            // Storage editor
            Add("驱动", "Driver");
            Add("驱动参数", "Driver options");
            Add("服务商", "Provider");
            Add("挂载路径", "Mount path");
            Add("根目录", "Root folder");
            Add("备注 / 排序", "Note / order");
            Add("保存", "Save");
            Add("取消", "Cancel");
            Add("关闭", "Close");
            Add("删除", "Delete");
            Add("编辑", "Edit");
            Add("启用", "Enable");
            Add("禁用", "Disable");
            Add("删除挂载", "Delete mount");
            Add("高级选项（缓存 / 代理 / 排序）", "Advanced (cache / proxy / order)");
            Add("请选择驱动。", "Select a driver.");
            Add("请填写：", "Required: ");
            Add("请选择本地目录。", "Select a local folder.");
            Add("本地目录（Local）", "Local folder");
            Add("本地目录不存在：", "Local folder not found: ");
            Add("保存失败：", "Save failed: ");
            Add("保存存储失败", "Failed to save storage");
            Add("读取驱动列表失败", "Failed to load drivers");
            Add("驱动列表加载失败：", "Failed to load drivers: ");
            Add("驱动列表为空", "No drivers available");
            Add("点“添加存储”挂载本地目录或网盘；添加后文件列表会立即刷新。",
                "Click Add storage to mount a local folder or cloud drive; the file list refreshes immediately.");
            Add("可以添加本机目录，也可以连接 WebDAV、123 云盘、115 开放平台等网盘。添加后文件列表会立即刷新。",
                "Mount a local folder or connect WebDAV, 123Pan, 115 Open and other drives. The file list refreshes immediately.");
            Add("保存后会立即加载并刷新文件列表", "The file list loads and refreshes immediately after saving.");
            Add("备注仅用于管理页展示；排序数字越小越靠前。",
                "Notes are shown in the manager only; lower order numbers appear first.");
            Add("例如 / 或 /电影；已存在的路径会提示更换。",
                "For example / or /Movies; an existing path will be rejected.");
            Add("标准模式", "Standard mode");
            Add("兼容模式", "Compatibility mode");
            Add("仅本机 / 局域网异常", "Local only / LAN error");
            Add("请用“浏览…”选择一个实际的本地文件夹，不能使用默认的 /。",
                "Use Browse… to select a real local folder; the default / is not allowed.");
            Add("存储表单截图失败：", "Storage form screenshot failed: ");
            Add("存储表单截图已保存：", "Storage form screenshot saved: ");

            // Confirm / messages
            Add("取消", "Cancel");
            Add("确定", "OK");
            Add("确定清空运行日志吗？该操作不会删除文件数据。",
                "Clear the runtime log? File data will not be deleted.");
            Add("日志已清空。", "Logs cleared.");
            Add("端口需为 1024–65000 之间的整数。", "Port must be an integer between 1024 and 65000.");
            Add("操作失败：", "Operation failed: ");
            Add("删除失败：", "Delete failed: ");
            Add("请求失败：", "Request failed: ");
            Add("读取存储列表失败", "Failed to load storage list");
            Add("无法读取挂载列表：", "Cannot load mounts: ");
            Add("正在读取挂载…", "Loading mounts…");
            Add("正在读取挂载列表…", "Loading mount list…");
            Add("正在启用挂载…", "Enabling mount…");
            Add("正在禁用挂载…", "Disabling mount…");
            Add("正在删除挂载…", "Deleting mount…");
            Add("正在重新加载存储…", "Reloading storage…");
            Add("挂载已添加，正在刷新文件列表…", "Mount added; refreshing file list…");
            Add("挂载已更新。", "Mount updated.");
            Add("挂载读取失败", "Failed to load mounts");
            Add("读取挂载失败：", "Failed to load mounts: ");
            Add("重新加载失败：", "Reload failed: ");
            Add("保存更新状态失败：", "Failed to save update state: ");
            Add("当前已是最新版本。", "You are up to date.");
            Add("发现新版本 v", "New version v");
            Add("，可在设置中检查更新。", " Check for updates in Settings.");
            Add("检查更新失败：", "Update check failed: ");

            // Update dialog
            Add("发现新版本", "New version found");
            Add("当前 ", "Current ");
            Add("  →  最新 ", "  →  Latest ");
            Add("更新说明", "Release notes");
            Add("暂无更新说明。", "No release notes.");
            Add("仅下载", "Download only");
            Add("下载并安装", "Download & install");
            Add("取消下载", "Cancel download");
            Add("正在下载安装包…", "Downloading installer…");
            Add("正在下载 ", "Downloading ");
            Add("下载完成，SHA256 校验通过。", "Download complete; SHA256 verified.");
            Add("已保存：", "Saved to: ");
            Add("检查更新", "Check for updates");
            Add("发现新版本", "New version available");
            Add("已完成检查", "Check complete");
            Add("检查失败", "Check failed");
            Add("请稍后再试", "Please try again later");
            Add("包大小", "Size");
            Add("更新源", "Source");
            Add("更新说明", "Release notes");
            Add("暂无更新说明。", "No release notes.");
            Add("稍后", "Later");
            Add("下载", "Download");
            Add("下载并安装", "Download & install");
            Add("正在检查更新…", "Checking for updates…");
            Add("正在下载…", "Downloading…");
            Add("已下载到：", "Downloaded to: ");
            Add("正在安装更新…", "Installing update…");
            Add("下载失败：", "Download failed: ");
            Add("启动安装程序失败：", "Failed to launch the installer: ");

            Add(" · SHA256 校验 · 来源 ", " · SHA256 verified · Source ");
            Add("下载已取消。", "Download canceled.");
            Add("下载失败：", "Download failed: ");
            Add("安装失败：", "Install failed: ");
            Add("启动安装程序失败：", "Failed to start installer: ");
            Add("正在启动安装程序…", "Starting installer…");
            Add("关闭", "Close");
            Add("取消", "Cancel");
            Add("Star 静态清单", "Star static manifest");
            Add("本地测试清单", "Local test manifest");
            Add("安卓 APK 清单", "Android APK manifest");
            Add("管理员登录失败（密码可能已被修改），跳过自动配置；存储请在“挂载管理”中添加",
                "Admin sign-in failed (password may have changed); skipped auto configuration. Add storage in Mounts.");
            Add("密码可能已修改", "Password may have changed");
            Add("异常", "Error");
            Add("读取中…", "Reading…");
            Add("读取中...", "Reading…");
            Add("有可用存储", "storage available");
            Add("全部禁用", "All disabled");
            Add("大小未知", "Unknown size");
            Add("正在启动安装程序，应用即将退出…", "Starting installer; the app will exit…");
            Add("正在启动安装程序…", "Starting installer…");


            Add("当前 ", "Current ");
            Add("  →  最新 ", "  →  Latest ");
            Add("更新包下载已取消", "Download canceled.");
            Add("更新包下载失败：", "Download failed: ");
            Add("更新包下载并校验完成：", "Downloaded and verified: ");
            Add("启动安装程序失败：", "Failed to start installer: ");
            Add("端口已保存", "Port saved");
            Add("当前已是最新版本。", "You are up to date.");
            Add("已是最新版本。", "You are up to date.");
            Add("语言 / Language", "Language / 语言");
            Add("跟随系统 / Follow system", "Follow system");
            Add("切换语言后应用会自动重启。", "The app restarts automatically after changing the language.");
            Add("确定", "OK");
            Add("提示", "Notice");

            // Update manifest notes
            Add("局域网访问：后端监听 0.0.0.0，主界面显示局域网地址与访问状态",
                "LAN access: backend listens on 0.0.0.0; the UI shows the LAN address and status.");
            Add("安装器新增 Windows 防火墙入站规则（卸载删除），允许局域网设备访问",
                "Installer adds a Windows Firewall inbound rule (removed on uninstall) for LAN devices.");
            Add("默认账号改为 admin / 123；主界面与安装完成页提示，可在管理后台修改",
                "Default account is admin / 123; shown on the main UI and setup finish page; change it in the admin panel.");
            Add("移除主界面内嵌浏览器，改用默认浏览器 / 局域网地址打开",
                "Removed the embedded browser; use the default browser or LAN address.");
            Add("同步 olfp_front 最新网页资源（compat 1.1.27）",
                "Updated olfp_front web assets (compat 1.1.27).");

            Add("无响应", "No response");
            Add("允许局域网访问", "Allow LAN access");
            R("本机访问 ", "Local access ");
            R(" 成功，但未检测到防火墙规则 OpenStarCloud；外部设备仍可能被拦截。", " succeeded, but the OpenStarCloud firewall rule was not found; external devices may still be blocked.");
            R(" 请在安装时勾选“允许局域网访问”，或手动放行 backend\\openlist.exe。", " Select Allow LAN access during setup, or manually allow backend\\openlist.exe.");
            R("请求失败：", "request failed: ");
            R("。请检查后端是否绑定成功、端口是否被占用。", ". Check whether the backend bound successfully and the port is free.");
            R("未检测到非回环 IPv4，当前只能通过 127.0.0.1 访问。", "No non-loopback IPv4 found; only 127.0.0.1 is available.");
            R("局域网 http://", "LAN http://");
            R(" 请求失败；未检测到防火墙规则 OpenStarCloud，可能被 Windows 防火墙拦截。", " request failed; OpenStarCloud firewall rule not found; Windows Firewall may be blocking it.");
            R(" 请求失败：", " request failed: ");
            R("。请检查后端是否监听 0.0.0.0、端口是否被占用或多网卡地址是否正确。", ". Check the 0.0.0.0 bind, the port, and the multi-NIC address.");
            R("（检测到 ", " (detected ");
            R(" 个物理网卡，当前显示第一个 IP）", " physical adapters; showing the first IP)");
            R(" 可访问；防火墙规则 OpenStarCloud 已存在。", " is accessible; the OpenStarCloud firewall rule exists.");
            R(" 检测到 ", " Detected ");
            R(" 个物理网卡，当前显示第一个 IP。", " physical adapters; showing the first IP.");
            Add("（首次启动，请登录后修改）", " (first run; change after signing in)");
            Add("OpenList（等待读取）", "OpenList (waiting)");
            Add("OpenStarCloud · 基于 OpenList 后端 · 本机 127.0.0.1 运行", "OpenStarCloud · powered by OpenList · running on 127.0.0.1");
            Add("首次启动，请登录后修改", "first run; change after signing in");
            Add("管理员登录失败：", "Admin sign-in failed: ");
            Add("管理员会话已失效，请重试", "Admin session expired; try again");
            Add("密码 / 令牌", "Password / token");
            Add("密码", "Password");
            Add("保存存储", "Save storage");
            Add("删除存储失败", "Failed to delete storage");
            Add("启用存储失败", "Failed to enable storage");
            Add("禁用存储失败", "Failed to disable storage");
            Add("创建存储失败", "Failed to create storage");
            Add("创建存储成功但未返回 id", "Storage created but no id returned");
            Add("读取存储列表失败", "Failed to load storage list");
            Add("读取站点设置失败，跳过标题/公告写入", "Failed to read site settings; skipped title/announcement");
            Add("请选择驱动。", "Select a driver.");
            Add("请填写：", "Required: ");
            Add("请选择本地目录。", "Select a local folder.");
            Add("只读", "Read-only");
            Add("根目录", "Root folder");
            Add("浏览…", "Browse…");
            Add("统计目录大小", "Calculate folder size");
            Add("生成缩略图", "Generate thumbnails");
            Add("PDF 缩略图", "PDF thumbnails");
            Add("桌面端添加", "Added from desktop");
            Add("本地目录（Local）", "Local folder (Local)");
            Add("驱动", "Driver");
            Add("启用", "Enable");
            Add("禁用", "Disable");
            Add("缓存时间（分钟）", "Cache time (minutes)");
            Add("回收站目录", "Recycle bin folder");
            Add("缩略图缓存目录", "Thumbnail cache folder");
            Add("缩略图并发数", "Thumbnail concurrency");
            Add("视频缩略图位置", "Video thumbnail position");
            Add("排序字段", "Sort field");
            Add("排序方向", "Sort direction");
            Add("排序", "Order");
            Add("备注 / 排序", "Note / order");
            Add("服务商", "Provider");
            Add("挂载路径", "Mount path");
            Add("驱动参数", "Driver options");
            Add("高级选项（缓存 / 代理 / 排序）", "Advanced (cache / proxy / order)");
            Add("保存", "Save");
            Add("取消", "Cancel");
            R("安装包 ", "Installer ");
            R(" · SHA256 校验 · 来源 ", " · SHA256 verified · Source ");
            R("Star 静态清单", "Star static manifest");
            R("本地测试清单", "Local test manifest");
            R("局域网访问：后端监听 0.0.0.0，主界面显示局域网地址与访问状态", "LAN access: backend listens on 0.0.0.0; the UI shows the LAN address and status.");
            R("安装器新增 Windows 防火墙入站规则（卸载删除），允许局域网设备访问", "Installer adds a Windows Firewall inbound rule (removed on uninstall) for LAN devices.");
            R("默认账号改为 admin / 123；主界面与安装完成页提示，可在管理后台修改", "Default account is admin / 123; shown on the main UI and setup finish page; change it in the admin panel.");
            R("移除主界面内嵌浏览器，改用默认浏览器 / 局域网地址打开", "Removed the embedded browser; use the default browser or LAN address.");
            R("同步 olfp_front 最新网页资源（compat 1.1.27）", "Updated olfp_front web assets (compat 1.1.27).");
            Add("本地目录 (Local)", "Local folder (Local)");
            Add("根目录 *", "Root folder *");
            Add("生成缩略图 *", "Generate thumbnails *");
            Add("统计目录大小 *", "Calculate folder size *");
            Add("从后端真实驱动列表中读取；含 Local、WebDAV、123 云盘、115 开放平台等。",
                "Loaded from the backend driver list; includes Local, WebDAV, 123Pan, 115 Open, etc.");
            Add("OpenList 4.2.10 没有存储级只读字段；此标记保存在桌面端并显示在挂载列表，内嵌浏览本身以游客只读运行。",
                "OpenList 4.2.10 has no storage-level read-only field; this flag is stored by the desktop app and shown in Mounts; browsing is guest read-only.");
            Add("未知", "Unknown");
            R("（首次启动，请登录后修改）", " (first run; change after signing in)");
            R("（兼容模式）", " (compatibility mode)");
            Add("外观", "Appearance");
            Add("浅色", "Light");
            Add("深色", "Dark");
            Add("跟随系统", "Follow system");
            Add("界面主题", "Interface theme");
            Add("切换主题会立即刷新界面。", "The interface updates immediately when the theme changes.");
            Add("日志预览", "Log preview");
            Add("最近 50 行运行日志。", "Last 50 lines of the runtime log.");
            Add("暂无日志。", "No log entries yet.");
            Add("前端 ES5", "Frontend ES5");
            Add("兼容前端 ES3", "Compat frontend ES3");
            // Tray
            Add("打开界面", "Open");
            Add("打开数据目录", "Open data folder");
            Add("重启服务", "Restart service");
            Add("退出", "Exit");
            Add("已最小化到托盘，双击图标可重新打开界面。",
                "Minimized to the tray. Double-click the icon to reopen.");

            // Replacements for dynamic strings (longest first where it matters)
            R("当前版本：v", "Current: v");
            R("桌面版 ", "Desktop ");
            R("端口 ", "Port ");
            R("最新版本：v", "Latest: v");
            R("检查时间：", "Checked: ");
            R("结果：", "Result: ");
            R("（当前桌面版 ", " (current desktop ");
            R("（端口 ", " (port ");
            R("），1 秒后自动重启一次", "), auto-restarting in 1 second");
            R("），已结束", "), finished");
            R("（防火墙未确认）", " (firewall unconfirmed)");
            R("（兼容模式）", " (compatibility mode)");
            R("，端口：", ", port: ");
            R("本机访问失败", "Local access failed");
            R("检查防火墙规则失败：", "Failed to check firewall rule: ");
            R("读取 OpenList 版本失败：", "Failed to read OpenList version: ");
            R("读取站点设置失败，跳过标题/公告写入", "Failed to read site settings; skipped title/announcement");
            R("读取更新状态失败：", "Failed to read update state: ");
            R("保存更新状态失败：", "Failed to save update state: ");
            R("后端启动失败：", "Backend start failed: ");
            R("启动后端：", "Starting backend: ");
            R("后端已就绪：", "Backend ready: ");
            R("后端异常退出，正在自动重启…", "Backend crashed; restarting…");
            R("后端异常退出（code=", "Backend exited abnormally (code=");
            R("后端再次异常退出（code=", "Backend exited abnormally again (code=");
            R("后端进程异常退出（code=", "Backend process exited abnormally (code=");
            R("后端启动超时（120 秒）", "Backend start timed out (120s)");
            R("发现上次残留的后端进程（PID ", "Found a leftover backend process (PID ");
            R("已启用挂载 ", "Enabled mount ");
            R("已禁用挂载 ", "Disabled mount ");
            R("已删除挂载 ", "Deleted mount ");
            R("读取挂载失败：", "Failed to load mounts: ");
            R("请求失败：", "Request failed: ");
            R("操作失败：", "Operation failed: ");
            R("删除失败：", "Delete failed: ");
            R("重新加载失败：", "Reload failed: ");
            R("挂载已添加，正在刷新文件列表…", "Mount added; refreshing file list…");
            R("发现新版本 v", "New version v");
            R("可在设置中检查更新。", "Check for updates in Settings.");
            R("登录 Windows 后自动最小化到托盘并启动文件服务。", "Minimize to the tray and start the file service after Windows sign-in.");
            R("默认 9180；被占用时自动 +1。修改端口会重启后端。", "Default 9180; +1 if busy. Changing the port restarts the backend.");
        }
    }
}

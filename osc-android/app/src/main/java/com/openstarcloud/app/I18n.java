package com.openstarcloud.app;

import android.content.Context;

import java.util.HashMap;
import java.util.Map;

/** 轻量双语：代码内字典 + 动态前缀替换；英文模式未命中的中文保持原样。 */
public final class I18n {

    private static final Map<String, String> EN = new HashMap<String, String>();
    private static final String[][] PREFIX = new String[][]{
            {"网络：", "Network: "},
            {"引擎：", "Engine: "},
            {"用户目录：", "User folder: "},
            {"内部数据：", "Internal data: "},
            {"当前：", "Current: "},
            {"模式：", "Mode: "},
            {"已复制", "Copied "},
            {"已开始下载", "Download started"},
            {"下载失败：", "Download failed: "},
            {"上传中断", "Upload interrupted"},
            {"需要", "Needs "},
            {"正在", "Working: "}
    };

    private I18n() {
    }

    static {
        put("设置", "Settings");
        put("语言 / Language", "Language / 语言");
        put("跟随系统", "Follow system");
        put("简体中文", "Simplified Chinese");
        put("English", "English");
        put("外观", "Appearance");
        put("深色", "Dark");
        put("浅色", "Light");
        put("存储位置", "Storage location");
        put("跟随手机深色/浅色设置", "Follow system dark/light");
        put("本机", "Internal");
        put("本机存储", "Internal storage");
        put("SD 卡", "SD card");
        put("SD 卡（未检测到）", "SD card (not detected)");
        put("存储操作", "Storage actions");
        put("打开存储目录", "Open storage folder");
        put("重新扫描存储", "Rescan storage");
        put("查看日志", "View logs");
        put("重启后端", "Restart backend");
        put("添加存储目录（SAF）", "Add storage folder (SAF)");
        put("后台保活", "Background keep-alive");
        put("电池优化设置（去设置）", "Battery optimization settings");
        put("自启动 / 后台运行设置", "Autostart / background settings");
        put("重新查看保活引导", "Show keep-alive guide");
        put("访问地址", "Access address");
        put("关于与更新", "About & updates");
        put("检查更新", "Check for updates");
        put("更新服务：", "Update service: ");
        put("备用：", "Fallback: ");
        put("兜底：Star 静态清单", "Fallback: Star static manifest");
        put("最近检查协议：", "Last check protocol: ");
        put("默认账号", "Default account");
        put("用户名", "Username");
        put("密码", "Password");
        put("显示", "Show");
        put("隐藏", "Hide");
        put("收起", "Collapse");
        put("展开", "Expand");
        put("启动服务", "Start service");
        put("停止服务", "Stop service");
        put("打开界面", "Open UI");
        put("复制地址", "Copy URL");
        put("复制账号", "Copy account");
        put("复制密码", "Copy password");
        put("授予存储权限", "Grant storage permission");
        put("手机上的 OpenList 文件服务", "OpenList file service on your phone");
        put("已停止", "Stopped");
        put("运行中", "Running");
        put("正在启动…", "Starting…");
        put("启动失败", "Start failed");
        put("请先连接网络", "Connect to a network first");
        put("请先启动服务", "Start the service first");
        put("已复制", "Copied");
        put("复制失败：", "Copy failed: ");
        put("暂无可用地址，请先连接网络", "No address available; connect to a network first");
        put("启动服务失败：", "Failed to start service: ");
        put("打开失败：", "Open failed: ");
        put("无法打开权限设置，请手动到系统设置中授予", "Cannot open permission settings; grant it in system settings");
        put("已获得全盘权限，正在应用新存储目录", "All-files access granted; applying new storage folder");
        put("存储权限已授予", "Storage permission granted");
        put("未授予存储权限，将使用应用专属目录", "Storage permission denied; using app-specific folder");
        put("需要安装权限", "Install permission required");
        put("需要允许安装未知应用才能完成更新。\\n\\n请在系统设置中允许 OpenStarCloud 安装应用，返回后会自动继续。",
                "Allow installing unknown apps to finish the update.\\n\\nEnable it in system settings; the app will continue automatically when you return.");
        put("去设置", "Open settings");
        put("取消", "Cancel");
        put("稍后", "Later");
        put("知道了", "OK");
        put("立即更新", "Update now");
        put("立即安装", "Install now");
        put("下载", "Download");
        put("下载文件", "Download file");
        put("用其他应用打开", "Open with another app");
        put("移动端不支持 Office 在线预览", "Office preview is not supported on mobile");
        put("移动端不支持 HTML 在线预览", "HTML preview is not supported on mobile");
        put("PDF 预览不可用", "PDF preview unavailable");
        put("正在检查更新…", "Checking for updates…");
        put("已是最新版本", "You're up to date");
        put("检查更新失败", "Update check failed");
        put("发现新版本", "New version available");
        put("已下载", "Downloaded");
        put("点按安装", "Tap to install");
        put("点按恢复", "Tap to restore");
        put("正在下载更新", "Downloading update");
        put("已取消下载", "Download canceled");
        put("上传中断，服务可能已重启，请刷新页面重试。", "Upload interrupted; the service may have restarted. Refresh and retry.");
        put("未授权安装，更新未开始", "Install permission not granted; update not started");
        put("需要允许安装未知应用才能完成更新", "Allow installing unknown apps to finish the update");
        put("无法拉起安装器", "Cannot launch installer");
        put("打开安装包所在目录", "Open APK folder");
        put("安装包目录：", "APK folder: ");
        put("移动端不支持 Office 在线预览，请下载后用 WPS 打开。", "Office preview is not supported on mobile; download and open with WPS.");
    }

    static {
        put("后台服务运行中", "Background service is running");
        put("若被系统清理，请开启自启动/后台运行", "If it gets killed, enable autostart/background activity");
        put("正在检查后台服务…", "Checking background service…");
        put("运行中 · 等待网络连接 · 点按恢复", "Running · waiting for network · tap to restore");
        put("正在启动…", "Starting…");
        put("已停止", "Stopped");
        put("把省电策略设为【无限制】/【允许后台活动】。", "Set battery policy to [Unrestricted] / [Allow background activity].");
        put("否则锁屏/切后台后系统可能限制文件服务。", "Otherwise the system may restrict the file service after screen-off/background.");
        put("可在 设置 → 后台保活 重新打开本引导", "You can reopen this guide in Settings → Background keep-alive");
        put("当前系统无需电池优化设置", "Battery optimization settings are not required on this system");
        put("电池优化白名单：已加入", "Battery optimization allowlist: enabled");
        put("电池优化白名单：未加入（点“去设置”设为无限制）", "Battery optimization allowlist: disabled (tap Settings → Unrestricted)");
        put("后台保活", "Background keep-alive");
        put("需要允许安装未知应用才能完成更新。", "Allow installing unknown apps to finish the update.");
        put("无法连接更新服务：", "Cannot reach update service: ");
        put("已尝试 HTTPS、HTTP 和 Star 静态清单，请检查网络后重试。", "Tried HTTPS, HTTP and Star manifest; check your network and retry.");
        put("更新下载失败：", "Update download failed: ");
        put("安装包目录：", "APK folder: ");
        put("未授权安装，更新未开始", "Install permission not granted; update not started");
        put("需要安装权限", "Install permission required");
        put("无法拉起安装器", "Cannot launch installer");
        put("打开安装包所在目录", "Open APK folder");
    }

    private static void put(String zh, String en) {
        EN.put(zh, en);
    }

    public static String tr(Context ctx, String text) {
        if (text == null || text.length() == 0 || !LanguagePrefs.isEnglish(ctx)) {
            return text;
        }
        String exact = EN.get(text);
        if (exact != null) {
            return exact;
        }
        String out = text;
        for (String[] p : PREFIX) {
            if (out.startsWith(p[0])) {
                out = p[1] + out.substring(p[0].length());
                break;
            }
        }
        return out;
    }

    public static android.widget.Toast makeToast(Context ctx, CharSequence text, int duration) {
        return android.widget.Toast.makeText(ctx, tr(ctx, text == null ? "" : text.toString()), duration);
    }

    public static android.widget.Toast makeToast(Context ctx, int resId, int duration) {
        return android.widget.Toast.makeText(ctx, tr(ctx, ctx.getString(resId)), duration);
    }

    public static String tr(Context ctx, String zh, String en) {
        return LanguagePrefs.isEnglish(ctx) ? en : zh;
    }
}

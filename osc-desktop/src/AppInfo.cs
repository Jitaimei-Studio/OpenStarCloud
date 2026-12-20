using System;

namespace OpenStarCloud
{
    /// <summary>Product-wide constants and Chinese UI copy.</summary>
    internal static class AppInfo
    {
        public const string ProductName = "OpenStarCloud";
        public const string ProductTitle = "OpenStarCloud 桌面版";
        public const string Version = "0.1.17";
        public const int VersionCode = 117;
        public const string AdminUser = "admin";
        public const string AdminPassword = "123";
        public const string AdminPasswordLegacy = "admin123";
        public const string SiteTitle = "欢迎来到 OpenStarCloud";

        public const string Announcement =
            "欢迎来到 OpenStarCloud 项目！\n\n" +
            "OpenStarCloud 是给老设备准备的轻量文件浏览前端，兼容 IE5 及以上浏览器，安卓 5 那代手机也能流畅打开。\n\n" +
            "手机版支持图片、文本、PDF 预览和音视频播放；Office 文档请下载后用 WPS 查看，或点“用其他应用打开”。\n\n" +
            "默认只读开放，需要写入请登录管理员账号。";

        public static string VersionText
        {
            get { return "v" + Version; }
        }
    }
}

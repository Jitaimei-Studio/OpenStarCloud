namespace OpenStarCloud
{
    /// <summary>Hidden test switches used to capture acceptance screenshots in a headless session.</summary>
    internal static class TestMode
    {
        public static string AutoAddLocal = "";
        public static string DialogShot = "";
        public static bool Mounts;
        public static bool LogShot;
        public static bool ThemeCycle;
        public static int ShotDelaySeconds = 10;

        public static string UpdateManifest = "";
        public static int UpdateCurrentCode;
        public static string UpdateCurrentVersion = "";
        public static string UpdateShot = "";
        public static string UpdateDownloadShot = "";
        public static string UpdateProgressShot = "";
        public static bool UpdateCheckOnly;
    }
}

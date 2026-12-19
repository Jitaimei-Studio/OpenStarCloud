using System;
using System.Collections.Generic;
using System.IO;

namespace OpenStarCloud
{
    /// <summary>
    /// First-run bootstrap: admin account, site title, announcement, guest read-only policy
    /// and the Local storage mounted at "/". Safe to run on every start (idempotent).
    /// </summary>
    internal static class Initializer
    {
        /// <summary>Raised after the first-run checks finish (or fail), on a worker thread.</summary>
        public static event EventHandler Completed;

        public static void Run(string baseUrl, string dataDir)
        {
            try
            {
                Logger.Info("开始检查站点初始化状态");

                bool initialized = false;
                Dictionary<string, object> status = Http.Get(baseUrl + "/api/public/init_status", null);
                if (status != null && Json.GetInt(status, "code", 0) == 200)
                {
                    initialized = Json.GetBool(Json.GetDict(status, "data"), "initialized", false);
                }

                if (!initialized)
                {
                    Dictionary<string, object> body = new Dictionary<string, object>();
                    body["username"] = AppInfo.AdminUser;
                    body["password"] = AppInfo.AdminPassword;
                    body["site_title"] = AppInfo.SiteTitle;
                    Dictionary<string, object> result = Http.Post(baseUrl + "/api/public/init/setup", body, null);
                    int code = result == null ? -1 : Json.GetInt(result, "code", -1);
                    if (code == 200)
                    {
                        Logger.Info("站点初始化完成，管理员账号：" + AppInfo.AdminUser);
                        if (!File.Exists(AppPaths.AdminPasswordFile))
                            File.WriteAllText(AppPaths.AdminPasswordFile, AppInfo.AdminPassword, new System.Text.UTF8Encoding(false));
                    }
                    else
                    {
                        string message = result == null ? "无响应" : Json.GetString(result, "message", "");
                        Logger.Warn("站点初始化返回：" + code + " " + message);
                    }
                }

                string token = Login(baseUrl, AppInfo.AdminPassword);
                if (string.IsNullOrEmpty(token)) token = Login(baseUrl, AppInfo.AdminPasswordLegacy);
                if (!string.IsNullOrEmpty(token)
                    && !File.Exists(AppPaths.InitMarker)
                    && !File.Exists(AppPaths.AdminPasswordFile))
                {
                    File.WriteAllText(AppPaths.AdminPasswordFile, AppInfo.AdminPassword, new System.Text.UTF8Encoding(false));
                }
                if (string.IsNullOrEmpty(token))
                {
                    Logger.Warn("管理员登录失败（密码可能已被修改），跳过自动配置；存储请在“挂载管理”中添加");
                    WriteMarker("login-failed");
                    return;
                }

                bool firstRun = !File.Exists(AppPaths.InitMarker);
                if (!initialized || firstRun)
                {
                    ApplyBranding(baseUrl, token);
                }
                ApplyGuestPolicy(baseUrl, token);

                // 0.1.1: no storage is created automatically. The desktop "挂载管理"
                // page guides the user to add the first Local/WebDAV/cloud mount.
                WriteMarker("no-auto-storage");
                Logger.Info("初始化检查完成（不自动创建存储；请通过“挂载管理”添加）");
            }
            catch (Exception ex)
            {
                Logger.Error("自动初始化异常：" + ex);
            }
            finally
            {
                EventHandler handler = Completed;
                if (handler != null)
                {
                    try { handler(null, EventArgs.Empty); } catch { }
                }
            }
        }

        private static string Login(string baseUrl, string password)
        {
            Dictionary<string, object> body = new Dictionary<string, object>();
            body["username"] = AppInfo.AdminUser;
            body["password"] = password;
            Dictionary<string, object> result = Http.Post(baseUrl + "/api/auth/login", body, null);
            if (result == null) return "";
            if (Json.GetInt(result, "code", 0) != 200) return "";
            Dictionary<string, object> data = Json.GetDict(result, "data");
            return Json.GetString(data, "token", "");
        }

        private static void ApplyBranding(string baseUrl, string token)
        {
            Dictionary<string, object> list = Http.Get(baseUrl + "/api/admin/setting/list", token);
            if (list == null || Json.GetInt(list, "code", 0) != 200)
            {
                Logger.Warn("读取站点设置失败，跳过标题/公告写入");
                return;
            }

            object[] items = Json.GetArray(list, "data");
            List<object> changed = new List<object>();
            for (int i = 0; i < items.Length; i++)
            {
                Dictionary<string, object> item = items[i] as Dictionary<string, object>;
                if (item == null) continue;
                string key = Json.GetString(item, "key", "");
                string value = Json.GetString(item, "value", "");
                if (key == "site_title")
                {
                    if (string.IsNullOrEmpty(value) || value == "OpenList" || value == "OpenList Demo Site")
                    {
                        item["value"] = AppInfo.SiteTitle;
                        changed.Add(item);
                    }
                }
                else if (key == "announcement")
                {
                    if (string.IsNullOrEmpty(value) || !value.Contains("OpenStarCloud 是给老设备准备"))
                    {
                        item["value"] = AppInfo.Announcement;
                        changed.Add(item);
                    }
                }
            }

            if (changed.Count == 0)
            {
                Logger.Info("站点标题与公告已是 OpenStarCloud 文案");
                return;
            }

            Dictionary<string, object> result = Http.Post(baseUrl + "/api/admin/setting/save", changed.ToArray(), token);
            int code = result == null ? -1 : Json.GetInt(result, "code", -1);
            Logger.Info("写入站点标题/公告：" + code);
        }

        private static void ApplyGuestPolicy(string baseUrl, string token)
        {
            Dictionary<string, object> users = Http.Get(baseUrl + "/api/admin/user/list?page=1&per_page=100", token);
            if (users == null || Json.GetInt(users, "code", 0) != 200) return;
            object[] content = Json.GetArray(Json.GetDict(users, "data"), "content");
            for (int i = 0; i < content.Length; i++)
            {
                Dictionary<string, object> user = content[i] as Dictionary<string, object>;
                if (user == null) continue;
                if (Json.GetString(user, "username", "") != "guest") continue;

                int permission = Json.GetInt(user, "permission", -1);
                bool disabled = Json.GetBool(user, "disabled", true);
                bool allowLdap = Json.GetBool(user, "allow_ldap", false);
                if (permission == 5376 && !disabled && allowLdap) return;

                user["permission"] = 5376;
                user["disabled"] = false;
                user["allow_ldap"] = true;
                Dictionary<string, object> result = Http.Post(baseUrl + "/api/admin/user/update", user, token);
                Logger.Info("访客只读策略：" + (result == null ? "无响应" : Json.GetInt(result, "code", -1).ToString()));
                return;
            }
        }

        private static void WriteMarker(string note)
        {
            try
            {
                File.WriteAllText(AppPaths.InitMarker,
                    DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + note,
                    new System.Text.UTF8Encoding(false));
            }
            catch { }
        }
    }
}

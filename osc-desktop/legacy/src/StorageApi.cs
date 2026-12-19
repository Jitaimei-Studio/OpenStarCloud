using System;
using System.Collections.Generic;
using System.IO;

namespace OpenStarCloud.Legacy
{
    internal sealed class StorageItem
    {
        public int Id;
        public string MountPath = "";
        public string Driver = "";
        public string Status = "";
        public string Remark = "";
        public bool Disabled;
        /// <summary>Driver options, kept as the JSON text the backend stores in "addition".</summary>
        public string Addition = "";
        public int Order;
        public string Modified = "";

        public string DriverLabel
        {
            get
            {
                if (string.Equals(Driver, "Local", StringComparison.OrdinalIgnoreCase))
                    return Strings.T("storage.driverLocal");
                return Driver;
            }
        }
    }

    /// <summary>Admin token handling for the local OpenList-compatible API.</summary>
    internal static class AdminApi
    {
        public static string BaseUrl = "";
        public static string LastError = "";
        /// <summary>True when the backend answered 404/501/405 for the storage admin API.</summary>
        public static bool Unsupported;
        private static string _token = "";

        public static void SetBase(string url)
        {
            if (!string.Equals(BaseUrl, url, StringComparison.OrdinalIgnoreCase))
            {
                BaseUrl = url ?? "";
                _token = "";
            }
        }

        public static void Reset()
        {
            _token = "";
        }

        public static bool EnsureToken()
        {
            if (!string.IsNullOrEmpty(_token)) return true;
            if (string.IsNullOrEmpty(BaseUrl))
            {
                LastError = Strings.T("storage.notRunning");
                return false;
            }

            string[] passwords = new string[] { AppInfo.AdminPassword, "admin123" };
            string lastMessage = "";
            for (int i = 0; i < passwords.Length; i++)
            {
                Dictionary<string, object> body = new Dictionary<string, object>();
                body["username"] = AppInfo.AdminUser;
                body["password"] = passwords[i];
                Dictionary<string, object> result = Http.Post(BaseUrl + "/api/auth/login", body, null);
                if (result == null)
                {
                    LastError = Strings.T("storage.notRunning");
                    continue;
                }
                int code = Json.GetInt(result, "code", 0);
                if (IsMissingApi(code))
                {
                    ReportMissingApi();
                    return false;
                }
                if (code != 200)
                {
                    lastMessage = Json.GetString(result, "message", "");
                    continue;
                }
                _token = Json.GetString(Json.GetDict(result, "data"), "token", "");
                if (!string.IsNullOrEmpty(_token)) return true;
                lastMessage = "no token";
            }
            LastError = Strings.T("storage.loginFailed") + lastMessage;
            return false;
        }

        /// <summary>404/501/405 = the running backend does not implement the storage admin API.</summary>
        public static bool IsMissingApi(int code)
        {
            return code == 404 || code == 501 || code == 405;
        }

        public static void ReportMissingApi()
        {
            Unsupported = true;
            LastError = Strings.T("storage.unsupportedAdmin");
        }

        /// <summary>
        /// 404 can mean "this route does not exist" (old backend) or "this storage id does
        /// not exist" (new backend). The list route is the discriminator: if it answers,
        /// the admin API is there and the 404 was about data, not about the API.
        /// </summary>
        private static bool RouteMissing()
        {
            Dictionary<string, object> probe = Http.Get(BaseUrl + "/api/admin/storage/list?page=1&per_page=1", _token);
            if (probe == null) return false;
            return IsMissingApi(Json.GetInt(probe, "code", 0));
        }

        public static Dictionary<string, object> Get(string path)
        {
            return Call("GET", path, null);
        }

        public static Dictionary<string, object> Post(string path, object body)
        {
            return Call("POST", path, body);
        }

        public static Dictionary<string, object> PostNoBody(string path)
        {
            return Call("POST", path, null);
        }

        /// <summary>
        /// POST an {"id":N} body. The id is mirrored in the query string as well so both the
        /// documented contract (body) and the OpenList-style ?id= routes are served.
        /// </summary>
        public static Dictionary<string, object> PostId(string path, int id)
        {
            Dictionary<string, object> body = new Dictionary<string, object>();
            body["id"] = id;
            return Call("POST", path + "?id=" + id.ToString(), body);
        }

        private static Dictionary<string, object> Call(string method, string path, object body)
        {
            for (int attempt = 0; attempt < 2; attempt++)
            {
                if (!EnsureToken()) return null;
                Dictionary<string, object> result;
                if (method == "GET") result = Http.Get(BaseUrl + path, _token);
                else if (body == null) result = Http.PostNoBody(BaseUrl + path, _token);
                else result = Http.Post(BaseUrl + path, body, _token);

                if (result == null)
                {
                    LastError = Strings.T("storage.requestFailed") + Http.LastError;
                    return null;
                }
                int code = Json.GetInt(result, "code", 0);
                if (IsMissingApi(code) && RouteMissing())
                {
                    ReportMissingApi();
                    return null;
                }
                if (code == 401)
                {
                    _token = "";
                    continue;
                }
                return result;
            }
            LastError = Strings.T("storage.sessionExpired");
            return null;
        }
    }

    /// <summary>Storage list / create / enable / delete for the local backend.</summary>
    internal static class StorageService
    {
        public static readonly List<StorageItem> Items = new List<StorageItem>();
        public static string LastError = "";

        public static int EnabledCount
        {
            get
            {
                int count = 0;
                for (int i = 0; i < Items.Count; i++) if (!Items[i].Disabled) count++;
                return count;
            }
        }

        public static bool Load()
        {
            Items.Clear();
            AdminApi.Unsupported = false;
            LastError = "";
            Dictionary<string, object> result = AdminApi.Get("/api/admin/storage/list?page=1&per_page=100");
            if (result == null)
            {
                LastError = AdminApi.LastError;
                return false;
            }
            int code = Json.GetInt(result, "code", 0);
            if (code != 200)
            {
                LastError = Json.GetString(result, "message", Strings.T("storage.loadFailed"));
                return false;
            }

            // The documented contract returns data as an array; OpenList wraps it as
            // {"data":{"content":[...]}}. Accept both shapes.
            object[] content = Json.Array(GetDataNode(result));
            if (content.Length == 0) content = Json.GetArray(Json.GetDict(result, "data"), "content");

            for (int i = 0; i < content.Length; i++)
            {
                Dictionary<string, object> item = content[i] as Dictionary<string, object>;
                if (item == null) continue;
                StorageItem s = new StorageItem();
                s.Id = Json.GetInt(item, "id", 0);
                s.MountPath = Json.GetString(item, "mount_path", "/");
                s.Driver = Json.GetString(item, "driver", "");
                s.Status = Json.GetString(item, "status", "");
                s.Remark = Json.GetString(item, "remark", "");
                s.Disabled = Json.GetBool(item, "disabled", false);
                s.Addition = Json.GetString(item, "addition", "");
                s.Order = Json.GetInt(item, "order", 0);
                s.Modified = Json.GetString(item, "modified", "");
                Items.Add(s);
            }
            return true;
        }

        /// <summary>Returns the raw "data" node (array, or object for paged responses).</summary>
        private static object GetDataNode(Dictionary<string, object> result)
        {
            object data;
            if (result != null && result.TryGetValue("data", out data)) return data;
            return null;
        }

        public static bool CreateLocal(string folder, out string error)
        {
            error = "";
            if (!Directory.Exists(folder))
            {
                error = Strings.T("storage.folderMissing");
                return false;
            }

            string name = "";
            try { name = new DirectoryInfo(folder).Name; }
            catch { }
            if (string.IsNullOrEmpty(name)) name = "storage";
            char[] bad = new char[] { '/', '\\', ':', '*', '?', '"', '<', '>', '|' };
            for (int i = 0; i < bad.Length; i++) name = name.Replace(bad[i], '_');
            if (name.Length == 0) name = "storage";
            string mount = "/" + name;
            int suffix = 2;
            while (HasMount(mount))
            {
                mount = "/" + name + "-" + suffix;
                suffix++;
            }

            // "addition" is a JSON *string* on the wire. Local drivers in the wild read
            // either "root_folder_path" (OpenList) or "root" (new contract), so both are sent.
            Dictionary<string, object> addition = new Dictionary<string, object>();
            addition["root"] = folder;
            addition["root_folder_path"] = folder;

            Dictionary<string, object> body = new Dictionary<string, object>();
            body["mount_path"] = mount;
            body["driver"] = "Local";
            body["order"] = 0;
            body["remark"] = "";
            body["status"] = "work";
            body["disabled"] = false;
            body["addition"] = Json.Stringify(addition);
            body["readonly"] = false;

            Dictionary<string, object> result = AdminApi.Post("/api/admin/storage/create", body);
            if (result == null)
            {
                error = AdminApi.LastError;
                return false;
            }
            int code = Json.GetInt(result, "code", 0);
            if (code != 200)
            {
                error = Json.GetString(result, "message", Strings.T("storage.createFailed"));
                return false;
            }

            int id = Json.GetInt(Json.GetDict(result, "data"), "id", 0);
            if (id > 0) AdminApi.PostId("/api/admin/storage/enable", id);
            AdminApi.PostNoBody("/api/admin/storage/load_all");
            Load();
            return true;
        }

        /// <summary>Edits mount_path/remark of an existing storage (POST /api/admin/storage/update).</summary>
        public static bool Update(StorageItem item, string mountPath, string remark, out string error)
        {
            error = "";
            if (item == null)
            {
                error = Strings.T("storage.loadFailed");
                return false;
            }
            if (!mountPath.StartsWith("/"))
            {
                error = Strings.T("storage.badMount");
                return false;
            }

            Dictionary<string, object> body = new Dictionary<string, object>();
            body["id"] = item.Id;
            body["mount_path"] = mountPath;
            body["driver"] = item.Driver;
            body["addition"] = item.Addition.Length > 0 ? item.Addition : "{}";
            body["order"] = item.Order;
            body["status"] = item.Status.Length > 0 ? item.Status : "work";
            body["remark"] = remark;
            body["disabled"] = item.Disabled;
            if (item.Modified.Length > 0) body["modified"] = item.Modified;

            Dictionary<string, object> result = AdminApi.Post("/api/admin/storage/update", body);
            if (result == null)
            {
                error = AdminApi.LastError;
                return false;
            }
            int code = Json.GetInt(result, "code", 0);
            if (code != 200)
            {
                error = Json.GetString(result, "message", Strings.T("storage.updateFailed"));
                return false;
            }
            AdminApi.PostNoBody("/api/admin/storage/load_all");
            Load();
            return true;
        }

        public static bool SetEnabled(int id, bool enabled)
        {
            LastError = "";
            Dictionary<string, object> result = AdminApi.PostId(
                "/api/admin/storage/" + (enabled ? "enable" : "disable"), id);
            if (result == null)
            {
                LastError = AdminApi.LastError;
                return false;
            }
            int code = Json.GetInt(result, "code", 0);
            if (code != 200 && code != 409)
            {
                LastError = Json.GetString(result, "message", Strings.T("storage.updateFailed"));
                return false;
            }
            AdminApi.PostNoBody("/api/admin/storage/load_all");
            Load();
            return true;
        }

        public static bool Delete(int id)
        {
            LastError = "";
            Dictionary<string, object> result = AdminApi.PostId("/api/admin/storage/delete", id);
            if (result == null)
            {
                LastError = AdminApi.LastError;
                return false;
            }
            int code = Json.GetInt(result, "code", 0);
            if (code != 200)
            {
                LastError = Json.GetString(result, "message", Strings.T("storage.deleteFailed"));
                return false;
            }
            AdminApi.PostNoBody("/api/admin/storage/load_all");
            Load();
            return true;
        }

        private static bool HasMount(string mount)
        {
            for (int i = 0; i < Items.Count; i++)
            {
                if (string.Equals(Items[i].MountPath, mount, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }
    }
}

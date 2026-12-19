package com.openstarcloud.app;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;

/**
 * 本机（127.0.0.1）管理员自动登录 + 游客只读策略。
 *
 * - 只用 App 私有目录里的 admin/密码（默认 admin/123），调 /api/auth/login 拿 token；
 * - token 只交给本机 WebView（通过 /osc-login.html#token=... 写入 localStorage），
 *   局域网其他设备没有 token，仍是游客；
 * - token 失效时自动重登一次，失败则清 token 退回游客；
 * - 登录后把 guest 权限校准为只读组 5376（webdav read 256 + ftp read 1024 + 读压缩包 4096）。
 *
 * 安全：不打印密码与 token，只打印结果。
 */
public final class LocalAuth {

    private static final String TAG = "OpenStarCloud";

    /** 游客只读组：bit8 WebDAV 读(256) + bit10 FTP 读(1024) + bit12 读压缩包(4096)。 */
    public static final int GUEST_PERMISSION = 5376;

    private static final String BASE = "http://127.0.0.1:" + BackendService.PORT;
    private static final Object LOCK = new Object();
    private static final long TOKEN_TTL_MS = 6L * 60L * 60L * 1000L;

    private static String sToken;
    private static long sTokenAt;

    private LocalAuth() {
    }

    /** 当前缓存的 token（不触发网络登录），供下载请求头使用。 */
    public static String getCachedToken() {
        synchronized (LOCK) {
            return sToken;
        }
    }

    public static void invalidate() {
        synchronized (LOCK) {
            sToken = null;
            sTokenAt = 0;
        }
    }

    /** 当前缓存的 token 是否仍有效（会请求 /api/me 校验）。 */
    public static boolean validateCurrent() {
        String token;
        synchronized (LOCK) {
            token = sToken;
        }
        return token != null && meOk(token);
    }

    /** 返回可直接加载的引导页 URL；登录失败返回 null（调用方应加载 clearUrl 并提示游客态）。 */
    public static String buildStartUrl(Context ctx) {
        return buildStartUrl(ctx, ThemePrefs.webTheme(ctx));
    }

    public static String buildStartUrl(Context ctx, String theme) {
        String token = ensureToken(ctx);
        if (token == null) {
            return null;
        }
        try {
            return BASE + "/osc-login.html#token=" + URLEncoder.encode(token, "UTF-8")
                    + "&theme=" + (theme == null ? "dark" : theme)
                    + "&lang=" + LanguagePrefs.webLang(ctx);
        } catch (Throwable t) {
            return null;
        }
    }

    public static String clearUrl() {
        return clearUrl("dark");
    }

    public static String clearUrl(String theme) {
        return BASE + "/osc-login.html#clear=1&theme=" + (theme == null ? "dark" : theme);
    }

    /** 确保有可用 token：缓存失效则重新登录；必要时兜底走 /api/setup/init 建管理员。 */
    public static String ensureToken(Context ctx) {
        synchronized (LOCK) {
            long now = System.currentTimeMillis();
            if (sToken != null && now - sTokenAt < TOKEN_TTL_MS && meOk(sToken)) {
                return sToken;
            }
            sToken = null;

            String user = AdminStore.getUsername(ctx);
            String password = AdminStore.getPassword(ctx);
            String token = login(user, password);
            if (token == null && needsSetup()) {
                if (setup(user, password)) {
                    token = login(user, password);
                }
            }
            if (token == null) {
                Log.w(TAG, "[auth] 管理员自动登录失败（将退回游客态）");
                return null;
            }
            sToken = token;
            sTokenAt = System.currentTimeMillis();
            Log.i(TAG, "[auth] 管理员自动登录成功");
            return token;
        }
    }

    // ---------------- OpenList API ----------------

    private static String login(String username, String password) {
        try {
            JSONObject body = new JSONObject();
            body.put("username", username);
            body.put("password", password);
            body.put("otp_code", "");
            JSONObject resp = request("POST", "/api/auth/login", body, null);
            if (resp == null || resp.optInt("code", 0) != 200) {
                return null;
            }
            JSONObject data = resp.optJSONObject("data");
            if (data == null) {
                return null;
            }
            String token = data.optString("token", "");
            return token.length() > 0 ? token : null;
        } catch (Throwable t) {
            return null;
        }
    }

    private static boolean meOk(String token) {
        try {
            JSONObject resp = request("GET", "/api/me", null, token);
            return resp != null && resp.optInt("code", 0) == 200;
        } catch (Throwable t) {
            return false;
        }
    }

    private static boolean needsSetup() {
        try {
            JSONObject resp = request("GET", "/api/setup/status", null, null);
            JSONObject data = resp == null ? null : resp.optJSONObject("data");
            return data != null && data.optBoolean("needs_setup", false);
        } catch (Throwable t) {
            return false;
        }
    }

    private static boolean setup(String username, String password) {
        try {
            JSONObject body = new JSONObject();
            body.put("username", username);
            body.put("password", password);
            JSONObject resp = request("POST", "/api/setup/init", body, null);
            return resp != null && resp.optInt("code", 0) == 200;
        } catch (Throwable t) {
            return false;
        }
    }

    static JSONObject request(String method, String path, JSONObject body, String token) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(BASE + path).openConnection();
            conn.setConnectTimeout(3000);
            conn.setReadTimeout(8000);
            conn.setRequestMethod(method);
            conn.setUseCaches(false);
            if (token != null && token.length() > 0) {
                conn.setRequestProperty("Authorization", token);
            }
            if (body != null) {
                byte[] bytes = body.toString().getBytes("UTF-8");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                conn.setFixedLengthStreamingMode(bytes.length);
                OutputStream os = conn.getOutputStream();
                try {
                    os.write(bytes);
                } finally {
                    os.close();
                }
            }
            int status = conn.getResponseCode();
            InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String text = readAll(in);
            if (text == null || text.length() == 0) {
                return null;
            }
            return new JSONObject(text);
        } catch (Throwable t) {
            return null;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static String readAll(InputStream in) {
        if (in == null) {
            return null;
        }
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) {
                bos.write(buf, 0, n);
            }
            return new String(bos.toByteArray(), "UTF-8");
        } catch (Throwable t) {
            return null;
        } finally {
            try {
                in.close();
            } catch (Throwable ignored) {
            }
        }
    }
}

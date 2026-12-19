package com.openstarcloud.app;

import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 游客只读策略校准（0.2.2）。
 *
 * 不能只依赖 config.json 的 guest_permission / initGuest：
 * - 旧版 datab.db 里的 guest 可能仍是 disabled=true / permission=0；
 * - initGuest 只在“guest 不存在”时执行，已有库不会重建。
 *
 * 所以 App 每次启动、管理员登录成功后都显式走管理 API 校准一次（幂等）：
 *   GET  /api/admin/user/list              找到 username=guest 的记录（role=GUEST=1）
 *   POST /api/admin/user/update            写回 permission=5376 / disabled=false / allow_ldap=true
 *   GET  再查一次验证
 * 失败重试 3 次，结果写入运行日志（不打印任何密码/token）。
 *
 * 5376 = bit8 WebDAV 读(256) + bit10 FTP 读(1024) + bit12 读压缩包(4096)。
 */
public final class GuestPolicy {

    private static final String TAG = "OpenStarCloud";
    private static final int GUEST_ROLE = 1; // model.GUEST：GENERAL=0, GUEST=1, ADMIN=2
    private static final int RETRIES = 3;

    private GuestPolicy() {
    }

    public static boolean ensure(String token) {
        if (token == null || token.length() == 0) {
            Log.w(TAG, "[guest] 无 admin token，跳过校准");
            return false;
        }
        for (int attempt = 1; attempt <= RETRIES; attempt++) {
            try {
                JSONObject guest = findGuest(token);
                if (guest == null) {
                    // guest 理论上由后端 initGuest 自动创建；API 禁止创建 guest（role=GUEST）
                    Log.w(TAG, "[guest] 未找到 guest（尝试 " + attempt + "/" + RETRIES + "）");
                    if (attempt == 1) {
                        attemptCreate(token);
                    }
                } else {
                    int id = guest.optInt("id", 0);
                    boolean already = guest.optInt("permission", -1) == LocalAuth.GUEST_PERMISSION
                            && !guest.optBoolean("disabled", true)
                            && guest.optBoolean("allow_ldap", false);
                    if (already) {
                        Log.i(TAG, "[guest] 已是只读组: id=" + id
                                + " disabled=false permission=" + LocalAuth.GUEST_PERMISSION + " allow_ldap=true");
                        return true;
                    }
                    if (update(token, id)) {
                        JSONObject check = findGuest(token);
                        if (check != null
                                && check.optInt("permission", -1) == LocalAuth.GUEST_PERMISSION
                                && !check.optBoolean("disabled", true)
                                && check.optBoolean("allow_ldap", false)) {
                            Log.i(TAG, "[guest] 校准成功: id=" + id
                                    + " disabled=false permission=" + LocalAuth.GUEST_PERMISSION + " allow_ldap=true");
                            return true;
                        }
                        Log.w(TAG, "[guest] 更新后校验不一致（尝试 " + attempt + "/" + RETRIES + "）");
                    }
                }
            } catch (Throwable t) {
                Log.w(TAG, "[guest] 校准异常（尝试 " + attempt + "/" + RETRIES + "）: "
                        + t.getClass().getSimpleName());
            }
            try {
                Thread.sleep(600);
            } catch (InterruptedException e) {
                return false;
            }
        }
        Log.w(TAG, "[guest] 校准失败（已重试 " + RETRIES + " 次）");
        return false;
    }

    private static JSONObject findGuest(String token) {
        JSONObject resp = LocalAuth.request("GET", "/api/admin/user/list?page=1&per_page=100", null, token);
        if (resp == null || resp.optInt("code", 0) != 200) {
            return null;
        }
        JSONObject data = resp.optJSONObject("data");
        JSONArray content = data == null ? null : data.optJSONArray("content");
        if (content == null) {
            return null;
        }
        for (int i = 0; i < content.length(); i++) {
            JSONObject user = content.optJSONObject(i);
            if (user == null) {
                continue;
            }
            // 以用户名为主，role=1(GUEST) 兜底
            if ("guest".equalsIgnoreCase(user.optString("username", ""))
                    || user.optInt("role", -1) == GUEST_ROLE) {
                return user;
            }
        }
        return null;
    }

    private static boolean update(String token, int id) {
        try {
            JSONObject body = new JSONObject();
            body.put("id", id);
            body.put("username", "guest");
            body.put("password", "");
            body.put("base_path", "/");
            body.put("role", GUEST_ROLE);
            body.put("disabled", false);
            body.put("permission", LocalAuth.GUEST_PERMISSION);
            body.put("allow_ldap", true);
            body.put("sso_id", "");
            JSONObject resp = LocalAuth.request("POST", "/api/admin/user/update", body, token);
            int code = resp == null ? -1 : resp.optInt("code", -1);
            if (code != 200) {
                Log.w(TAG, "[guest] update id=" + id + " 失败 code=" + code
                        + (resp == null ? "" : " msg=" + resp.optString("message", "")));
                return false;
            }
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    /** 后端 CreateUser 明确拒绝 guest 角色；这里尝试一次并记录结果，便于排查。 */
    private static void attemptCreate(String token) {
        try {
            JSONObject body = new JSONObject();
            body.put("username", "guest");
            body.put("password", "guest");
            body.put("base_path", "/");
            body.put("role", GUEST_ROLE);
            body.put("disabled", false);
            body.put("permission", LocalAuth.GUEST_PERMISSION);
            body.put("allow_ldap", true);
            JSONObject resp = LocalAuth.request("POST", "/api/admin/user/create", body, token);
            int code = resp == null ? -1 : resp.optInt("code", -1);
            Log.w(TAG, "[guest] create code=" + code
                    + (resp == null ? "" : " msg=" + resp.optString("message", "")));
        } catch (Throwable ignored) {
        }
    }
}

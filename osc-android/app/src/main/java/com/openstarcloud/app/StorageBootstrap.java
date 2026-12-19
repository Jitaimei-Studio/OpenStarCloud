package com.openstarcloud.app;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;

/**
 * 本机存储驱动初始化 / 切换（0.2.5）。
 *
 * - 首次：在 <用户目录> 建 Local 存储，mount=/, order=0, mkdir_perm=777；
 * - 切换存储位置：不搬文件，旧 mount=/ 改成 /__osc_old_<id>_<ts> 并 disabled=true，
 *   再建新的 mount=/ 指向新目录，保证只有一个启用；
 * - 幂等：已有 mount=/ 就跳过（必要时 enable），最后 /api/fs/list 验证 200。
 */
public final class StorageBootstrap {

    private static final String TAG = "OpenStarCloud";
    private static final String MOUNT = "/";

    private StorageBootstrap() {
    }

    public static boolean ensure(Context ctx, String token) {
        if (token == null || token.length() == 0) {
            Log.w(TAG, "[storage] 无 admin token，跳过本机存储初始化");
            return false;
        }
        File root = currentRoot(ctx);
        if (!mkdirs(root)) {
            Log.w(TAG, "[storage] 无法创建根目录: " + root.getAbsolutePath());
            return false;
        }
        JSONObject found = findStorage(token, MOUNT);
        if (found != null) {
            int id = found.optInt("id", 0);
            if (found.optBoolean("disabled", false) && id > 0) {
                enable(token, id);
            }
            boolean ok = verifyList(token);
            Log.i(TAG, "[storage] 已存在挂载点 " + MOUNT + "（id=" + id + "），列表验证=" + ok);
            return ok;
        }
        int id = createStorage(token, MOUNT, root, "本机存储");
        if (id <= 0) {
            JSONObject again = findStorage(token, MOUNT);
            id = again == null ? 0 : again.optInt("id", 0);
        }
        if (id > 0) {
            enable(token, id);
        }
        boolean ok = verifyList(token);
        Log.i(TAG, "[storage] 本机存储已创建: " + root.getAbsolutePath() + " id=" + id + " 列表验证=" + ok);
        return ok;
    }

    /**
     * 切换用户目录：旧 mount=/ 先改成 /__osc_old_<id>_<ts> 并禁用，再建新 mount=/。
     * 不移动任何用户文件。
     */
    public static boolean switchRoot(Context ctx, String token, File newRoot) {
        if (token == null || token.length() == 0 || newRoot == null) {
            return false;
        }
        if (!mkdirs(newRoot)) {
            Log.w(TAG, "[storage] 切换失败，无法创建目录: " + newRoot.getAbsolutePath());
            return false;
        }
        boolean disabledOld = false;
        JSONArray content = listStorages(token);
        if (content != null) {
            long ts = System.currentTimeMillis();
            for (int i = 0; i < content.length(); i++) {
                JSONObject item = content.optJSONObject(i);
                if (item == null || !MOUNT.equals(item.optString("mount_path", ""))) {
                    continue;
                }
                int id = item.optInt("id", 0);
                try {
                    item.put("mount_path", "/__osc_old_" + id + "_" + ts);
                    item.put("disabled", true);
                } catch (Throwable ignored) {
                }
                JSONObject upd = LocalAuth.request(
                        "POST", "/api/admin/storage/update", item, token);
                int code = upd == null ? -1 : upd.optInt("code", -1);
                Log.i(TAG, "[storage] 旧 mount=/ id=" + id + " 禁用 code=" + code);
                if (code == 200) {
                    disabledOld = true;
                }
            }
        }
        int id = createStorage(token, MOUNT, newRoot, "本机存储");
        if (id <= 0) {
            Log.w(TAG, "[storage] 切换失败：新存储创建失败（旧存储 disabled=" + disabledOld + "）");
            return false;
        }
        enable(token, id);
        boolean ok = verifyList(token);
        Log.i(TAG, "[storage] 已切换到 " + newRoot.getAbsolutePath() + " id=" + id + " 验证=" + ok);
        return ok;
    }

    /** SAF/任意目录：作为额外存储挂在 <mountPath>（不占用 /）。 */
    public static boolean addExtraStorage(String token, String mountPath, File root, String remark) {
        if (token == null || mountPath == null || root == null) {
            return false;
        }
        if (!mkdirs(root)) {
            return false;
        }
        if (findStorage(token, mountPath) != null) {
            Log.i(TAG, "[storage] 挂载点已存在，跳过: " + mountPath);
            return true;
        }
        int id = createStorage(token, mountPath, root, remark);
        if (id <= 0) {
            return false;
        }
        enable(token, id);
        return verifyList(token);
    }

    private static File currentRoot(Context ctx) {
        String known = BackendService.getRootPath();
        if (known != null && known.length() > 0) {
            return new File(known);
        }
        return Storage.resolveRoot(ctx);
    }

    private static int createStorage(String token, String mountPath, File root, String remark) {
        try {
            JSONObject addition = new JSONObject();
            addition.put("root_folder_path", root.getAbsolutePath());
            addition.put("thumb", false);
            addition.put("show_hidden", false);
            addition.put("mkdir_perm", "777");

            JSONObject body = new JSONObject();
            body.put("mount_path", mountPath);
            body.put("driver", "Local");
            body.put("order", 0);
            body.put("addition", addition.toString());
            body.put("remark", remark);
            body.put("disabled", false);
            body.put("webdav_policy", "native_proxy");
            body.put("order_by", "name");
            body.put("order_direction", "asc");

            JSONObject created = LocalAuth.request("POST", "/api/admin/storage/create", body, token);
            int code = created == null ? -1 : created.optInt("code", -1);
            if (code != 200) {
                Log.w(TAG, "[storage] 创建存储失败 mount=" + mountPath + " code=" + code);
                return 0;
            }
            JSONObject data = created.optJSONObject("data");
            return data == null ? 0 : data.optInt("id", 0);
        } catch (Throwable t) {
            Log.w(TAG, "[storage] 创建存储异常: " + t.getClass().getSimpleName());
            return 0;
        }
    }

    private static JSONArray listStorages(String token) {
        JSONObject resp = LocalAuth.request(
                "GET", "/api/admin/storage/list?page=1&per_page=100", null, token);
        if (resp == null || resp.optInt("code", 0) != 200) {
            return null;
        }
        JSONObject data = resp.optJSONObject("data");
        return data == null ? null : data.optJSONArray("content");
    }

    private static JSONObject findStorage(String token, String mountPath) {
        JSONArray content = listStorages(token);
        if (content == null) {
            return null;
        }
        for (int i = 0; i < content.length(); i++) {
            JSONObject item = content.optJSONObject(i);
            if (item != null && mountPath.equals(item.optString("mount_path", ""))) {
                return item;
            }
        }
        return null;
    }

    private static void enable(String token, int id) {
        if (id <= 0) {
            return;
        }
        JSONObject resp = LocalAuth.request(
                "POST", "/api/admin/storage/enable?id=" + id, null, token);
        int code = resp == null ? -1 : resp.optInt("code", -1);
        Log.i(TAG, "[storage] enable id=" + id + " code=" + code
                + (code == 500 ? "（已是启用状态）" : ""));
    }

    private static boolean verifyList(String token) {
        JSONObject body;
        try {
            body = new JSONObject();
            body.put("path", "/");
            body.put("password", "");
            body.put("page", 1);
            body.put("per_page", 0);
        } catch (Throwable t) {
            return false;
        }
        for (int i = 0; i < 5; i++) {
            JSONObject resp = LocalAuth.request("POST", "/api/fs/list", body, token);
            if (resp != null && resp.optInt("code", 0) == 200) {
                JSONObject data = resp.optJSONObject("data");
                JSONArray content = data == null ? null : data.optJSONArray("content");
                Log.i(TAG, "[storage] /api/fs/list 200, 条目=" + (content == null ? 0 : content.length()));
                return true;
            }
            try {
                Thread.sleep(400);
            } catch (InterruptedException e) {
                return false;
            }
        }
        return false;
    }

    private static boolean mkdirs(File dir) {
        try {
            return dir.exists() || dir.mkdirs();
        } catch (Throwable t) {
            return false;
        }
    }
}

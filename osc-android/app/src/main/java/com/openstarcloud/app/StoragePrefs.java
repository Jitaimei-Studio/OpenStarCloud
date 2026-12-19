package com.openstarcloud.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Environment;

import java.io.File;

/**
 * 存储位置偏好：本机 / SD 卡。
 *
 * 默认优先 SD 卡：getExternalFilesDirs(null) 的第二个目录（可移除卡）下建 OpenStarCloud。
 * 没有 SD 卡则 /storage/emulated/0/OpenStarCloud（无全盘权限时退回 app-specific）。
 *
 * 纯选择逻辑 selectRoot() 不依赖 Android，可用 JVM 单测模拟两个路径。
 */
public final class StoragePrefs {

    public static final String MODE_INTERNAL = "internal";
    public static final String MODE_SD = "sd";
    private static final String PREFS = "osc_settings";
    private static final String KEY_STORAGE = "storage_location";
    public static final String DIR = "OpenStarCloud";

    private StoragePrefs() {
    }

    /** 纯函数：externalFilesDirs[1] 存在且 wantSd 时返回 <sd>/OpenStarCloud，否则 internalRoot。 */
    public static File selectRoot(File[] externalFilesDirs, File internalRoot, boolean wantSd) {
        return StoragePaths.selectRoot(externalFilesDirs, internalRoot, wantSd);
    }

    /** 从 .../Android/data/<pkg>/files 推导可移除卡根目录 /storage/XXXX-XXXX。 */
    public static File volumeRoot(File appFilesDir) {
        return StoragePaths.volumeRoot(appFilesDir);
    }

    public static File[] externalFilesDirs(Context ctx) {
        try {
            return ctx.getExternalFilesDirs(null);
        } catch (Throwable t) {
            return new File[0];
        }
    }

    public static boolean hasSd(Context ctx) {
        File[] dirs = externalFilesDirs(ctx);
        if (dirs == null || dirs.length < 2 || dirs[1] == null) {
            return false;
        }
        if (dirs[0] != null && dirs[0].getAbsolutePath().equals(dirs[1].getAbsolutePath())) {
            return false;
        }
        try {
            return Environment.isExternalStorageRemovable(dirs[1]);
        } catch (Throwable t) {
            return true;
        }
    }

    public static File sdRoot(Context ctx) {
        File[] dirs = externalFilesDirs(ctx);
        if (dirs == null || dirs.length < 2 || dirs[1] == null) {
            return null;
        }
        return new File(volumeRoot(dirs[1]), DIR);
    }

    /** SD 根目录不可写时（没有全盘权限）的 app-specific 回退目录。 */
    public static File sdAppSpecificRoot(Context ctx) {
        File[] dirs = externalFilesDirs(ctx);
        if (dirs == null || dirs.length < 2 || dirs[1] == null) {
            return null;
        }
        return new File(dirs[1], DIR);
    }

    public static String getMode(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String mode = sp.getString(KEY_STORAGE, "");
        if (MODE_INTERNAL.equals(mode) || MODE_SD.equals(mode)) {
            return mode;
        }
        // 首次：有 SD 卡默认 SD，否则本机
        String def = hasSd(ctx) ? MODE_SD : MODE_INTERNAL;
        sp.edit().putString(KEY_STORAGE, def).apply();
        return def;
    }

    public static void setMode(Context ctx, String mode) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_STORAGE, mode).apply();
    }

    public static File resolveRoot(Context ctx) {
        String mode = getMode(ctx);
        File internal = Storage.resolveInternalRoot(ctx);
        if (MODE_SD.equals(mode) && hasSd(ctx)) {
            File sd = sdRoot(ctx);
            if (sd != null && Storage.ensureWritable(sd)) {
                return sd;
            }
            // 没有 MANAGE/WRITE 时，SD 根不可写，退回 SD 上的 app-specific 目录
            File appSd = sdAppSpecificRoot(ctx);
            if (appSd != null && Storage.ensureWritable(appSd)) {
                return appSd;
            }
        }
        if (Storage.ensureWritable(internal)) {
            return internal;
        }
        File ext = ctx.getExternalFilesDir(null);
        return ext == null ? new File(ctx.getFilesDir(), DIR) : new File(ext, DIR);
    }

    public static String describe(Context ctx) {
        boolean sd = hasSd(ctx);
        String mode = getMode(ctx);
        if (MODE_SD.equals(mode) && sd) {
            return "SD 卡";
        }
        return "本机";
    }
}

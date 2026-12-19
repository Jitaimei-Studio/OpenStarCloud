package com.openstarcloud.app;

import android.content.Context;
import android.os.Build;
import android.os.Environment;

import java.io.File;
import java.io.FileOutputStream;

/**
 * 数据根目录选择。
 *
 * 1. Android 11+ 且已授予 MANAGE_EXTERNAL_STORAGE：/storage/emulated/0/OpenStarCloud
 * 2. Android 10 及以下且可写：/storage/emulated/0/OpenStarCloud
 * 3. 否则退回应用专属外部目录 .../Android/data/<pkg>/files/OpenStarCloud
 * 4. 再不行用内部私有目录 /data/data/<pkg>/files/OpenStarCloud
 */
public final class Storage {

    public static final String DIR_NAME = "OpenStarCloud";

    private Storage() {
    }

    public static boolean hasAllFilesAccess() {
        if (Build.VERSION.SDK_INT >= 30) {
            return Environment.isExternalStorageManager();
        }
        return true;
    }

    public static File publicRoot() {
        return new File(Environment.getExternalStorageDirectory(), DIR_NAME);
    }

    public static File resolveRoot(Context ctx) {
        return StoragePrefs.resolveRoot(ctx);
    }

    /** 本机用户目录（/storage/emulated/0/OpenStarCloud，或 app-specific 回退）。 */
    public static File resolveInternalRoot(Context ctx) {
        File primary = publicRoot();
        if (hasAllFilesAccess() && ensureWritable(primary)) {
            return primary;
        }
        File ext = ctx.getExternalFilesDir(null);
        if (ext != null) {
            File f = new File(ext, DIR_NAME);
            if (ensureWritable(f)) {
                return f;
            }
        }
        File internal = new File(ctx.getFilesDir(), DIR_NAME);
        ensureWritable(internal);
        return internal;
    }

    public static boolean isPublicRoot(File dir) {
        try {
            return dir != null && dir.getAbsolutePath().equals(publicRoot().getAbsolutePath());
        } catch (Throwable t) {
            return false;
        }
    }

    static boolean ensureWritable(File dir) {
        try {
            if (!dir.exists() && !dir.mkdirs()) {
                return false;
            }
            if (!dir.isDirectory()) {
                return false;
            }
            File probe = new File(dir, ".osc_write_test");
            FileOutputStream out = new FileOutputStream(probe);
            try {
                out.write(1);
                out.flush();
            } finally {
                out.close();
            }
            //noinspection ResultOfMethodCallIgnored
            probe.delete();
            return true;
        } catch (Throwable t) {
            return false;
        }
    }
}

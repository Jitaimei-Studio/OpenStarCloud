package com.openstarcloud.app;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Environment;

/** 启动时权限检查：API 23–29 请求 READ/WRITE；API 30+ 引导 MANAGE_EXTERNAL_STORAGE。 */
public final class PermissionHelper {

    public static final int REQ_LEGACY = 4001;

    private PermissionHelper() {
    }

    public static boolean needsLegacy(Activity a) {
        if (Build.VERSION.SDK_INT < 23 || Build.VERSION.SDK_INT > 29) {
            return false;
        }
        return a.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED
                || a.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED;
    }

    public static void requestLegacy(Activity a) {
        androidx.core.app.ActivityCompat.requestPermissions(a, new String[]{
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
        }, REQ_LEGACY);
    }

    public static boolean hasAllFiles(android.content.Context ctx) {
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                return Environment.isExternalStorageManager();
            } catch (Throwable t) {
                return false;
            }
        }
        if (Build.VERSION.SDK_INT >= 23 && ctx != null) {
            return ctx.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    public static boolean hasAllFiles() {
        return hasAllFiles(null);
    }

    public static boolean legacyGranted(int[] grantResults) {
        if (grantResults == null || grantResults.length < 2) {
            return false;
        }
        return grantResults[0] == PackageManager.PERMISSION_GRANTED
                && grantResults[1] == PackageManager.PERMISSION_GRANTED;
    }
}

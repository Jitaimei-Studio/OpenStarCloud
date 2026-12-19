package com.openstarcloud.app;

import java.io.File;

/** 纯路径计算（无 Android 依赖，可用 JVM 单测）。 */
public final class StoragePaths {

    public static final String DIR = "OpenStarCloud";

    private StoragePaths() {
    }

    /** 从 .../Android/data/<pkg>/files 推导可移除卡根目录 /storage/XXXX-XXXX。 */
    public static File volumeRoot(File appFilesDir) {
        if (appFilesDir == null) {
            return null;
        }
        String p = appFilesDir.getAbsolutePath();
        String norm = p.replace('\\', '/');
        int idx = norm.indexOf("/Android/");
        if (idx > 0) {
            return new File(p.substring(0, idx));
        }
        return appFilesDir;
    }

    /** 有 SD 且 wantSd 时返回 <SD 根>/OpenStarCloud，否则 internalRoot。 */
    public static File selectRoot(File[] externalFilesDirs, File internalRoot, boolean wantSd) {
        if (wantSd && externalFilesDirs != null && externalFilesDirs.length > 1
                && externalFilesDirs[1] != null) {
            return new File(volumeRoot(externalFilesDirs[1]), DIR);
        }
        return internalRoot;
    }
}

package com.openstarcloud.app;

import android.content.Context;

import java.io.File;

/**
 * 随包分发的 mutool（MuPDF CLI）。
 *
 * 以 libmutool.so 放进 jniLibs，由系统安装时解压到 app 私有 nativeLibraryDir；
 * 这里做一次 chmod 700 并返回绝对路径，供 Go 后端 OPENSTARC_MUTOOL 使用。
 * Android 10+ 对 app data 有 W^X 限制，因此不使用 filesDir 解压，nativeLibraryDir
 * 是系统允许执行的可执行文件位置。
 */
public final class Mutool {

    private Mutool() {
    }

    public static String ensure(Context ctx) {
        try {
            File f = new File(ctx.getApplicationInfo().nativeLibraryDir, "libmutool.so");
            if (!f.isFile()) {
                return "";
            }
            // 系统通常会保留可执行位；失败也不影响，因为 nativeLibraryDir 本身可执行。
            try {
                f.setExecutable(true, false);
            } catch (Throwable ignored) {
            }
            return f.getAbsolutePath();
        } catch (Throwable t) {
            return "";
        }
    }
}

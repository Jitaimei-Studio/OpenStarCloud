package com.openstarcloud.app;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;

/**
 * App 私有工作目录（0.2.3）。
 *
 * 用户目录（/storage/emulated/0/OpenStarCloud）只放用户文件；
 * OpenList 的 data（config/db/logs 元数据）、web（前端解压）、logs 全部放 App 私有空间：
 *   <filesDir>/backend-data  ← --data
 *   <filesDir>/web           ← dist_dir
 *   <filesDir>/logs          ← 日志
 *
 * 首次升级时把旧版本放在用户目录下的 data/web/logs 复制到私有目录，然后删除旧目录。
 * 为避免误删用户自己创建的 data/web 目录，只在识别到内部特征文件时才迁移：
 *   data: config.json 或 data.db
 *   web:  index.html
 *   logs: 任意 *.log
 *
 * 本类不依赖 Android API，可用普通 JVM 单测（tools/InternalDirsTest.java）。
 */
public final class InternalDirs {

    public static final String DATA = "backend-data";
    public static final String WEB = "web";
    public static final String LOGS = "logs";

    private InternalDirs() {
    }

    public static File data(File filesRoot) {
        return new File(filesRoot, DATA);
    }

    public static File web(File filesRoot) {
        return new File(filesRoot, WEB);
    }

    public static File logs(File filesRoot) {
        return new File(filesRoot, LOGS);
    }

    /** @return 迁移摘要（空字符串表示没有需要迁移的旧目录）。 */
    public static String migrateLegacy(File userRoot, File filesRoot) {
        StringBuilder moved = new StringBuilder();
        if (userRoot == null || filesRoot == null) {
            return "";
        }
        File oldData = new File(userRoot, "data");
        if (looksLikeData(oldData)) {
            migrateOne(oldData, data(filesRoot), "data", moved);
        }
        File oldWeb = new File(userRoot, "web");
        if (new File(oldWeb, "index.html").isFile()) {
            migrateOne(oldWeb, web(filesRoot), "web", moved);
        }
        File oldLogs = new File(userRoot, "logs");
        if (hasLogFile(oldLogs)) {
            migrateOne(oldLogs, logs(filesRoot), "logs", moved);
        }
        return moved.toString();
    }

    private static boolean looksLikeData(File dir) {
        return new File(dir, "config.json").isFile() || new File(dir, "data.db").isFile();
    }

    private static boolean hasLogFile(File dir) {
        File[] files = dir.listFiles();
        if (files == null) {
            return false;
        }
        for (File f : files) {
            if (f.isFile() && f.getName().endsWith(".log")) {
                return true;
            }
        }
        return false;
    }

    private static void migrateOne(File src, File dst, String label, StringBuilder moved) {
        if (!src.isDirectory()) {
            return;
        }
        if (!dst.exists() && !dst.mkdirs()) {
            return;
        }
        if (!copyRecursive(src, dst)) {
            // 复制失败保留旧目录，避免丢数据；下次启动再试
            return;
        }
        if (deleteRecursive(src)) {
            if (moved.length() > 0) {
                moved.append(", ");
            }
            moved.append(label).append("→").append(dst.getAbsolutePath());
        }
    }

    private static boolean copyRecursive(File src, File dst) {
        if (src.isDirectory()) {
            if (!dst.exists() && !dst.mkdirs()) {
                return false;
            }
            File[] children = src.listFiles();
            if (children == null) {
                return true;
            }
            for (File child : children) {
                if (!copyRecursive(child, new File(dst, child.getName()))) {
                    return false;
                }
            }
            return true;
        }
        File parent = dst.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) {
            return false;
        }
        FileInputStream in = null;
        FileOutputStream out = null;
        try {
            in = new FileInputStream(src);
            out = new FileOutputStream(dst);
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
            }
            out.flush();
            return true;
        } catch (Throwable t) {
            return false;
        } finally {
            close(in);
            close(out);
        }
    }

    private static boolean deleteRecursive(File f) {
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File child : children) {
                    if (!deleteRecursive(child)) {
                        return false;
                    }
                }
            }
        }
        return f.delete();
    }

    private static void close(java.io.Closeable c) {
        if (c != null) {
            try {
                c.close();
            } catch (Throwable ignored) {
            }
        }
    }
}

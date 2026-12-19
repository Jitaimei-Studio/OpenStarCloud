package com.openstarcloud.app;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;

/**
 * 生成 / 补全 OpenList 的 config.json。
 *
 * 只写必要字段，其余交给 OpenList 的 DefaultConfig 合并默认值。
 * 已存在的配置只覆盖 dist_dir（保证指向本次解压出来的 web 目录）。
 */
public final class Config {

    private Config() {
    }

    public static File ensure(File dataDir, File webDir, File logDir, int port) throws Exception {
        if (!dataDir.exists() && !dataDir.mkdirs()) {
            throw new java.io.IOException("无法创建数据目录: " + dataDir);
        }
        File cfg = new File(dataDir, "config.json");
        JSONObject o = new JSONObject();
        if (cfg.exists()) {
            String text = read(cfg);
            if (text.trim().length() > 0) {
                try {
                    o = new JSONObject(text);
                } catch (Exception e) {
                    // 配置损坏（比如上次写入中断）：丢弃，重新生成最小配置
                    o = new JSONObject();
                }
            }
        }

        JSONObject scheme = o.optJSONObject("scheme");
        if (scheme == null) {
            scheme = new JSONObject();
        }
        if (!scheme.has("address")) {
            scheme.put("address", "0.0.0.0");
        }
        if (!scheme.has("http_port")) {
            scheme.put("http_port", port);
        }
        if (!scheme.has("https_port")) {
            scheme.put("https_port", -1);
        }
        o.put("scheme", scheme);

        // dist_dir 永远指向 APK 解压出来的前端目录
        o.put("dist_dir", webDir.getAbsolutePath());
        // 游客只读组：WebDAV 读 + FTP 读 + 读压缩包 = 5376（首次创建 guest 时写入 data.db）
        o.put("guest_permission", 5376);
        o.put("guest_disabled", false);

        // 内部工作目录固定到 App 私有空间；旧版本 config 里的 data/web/logs 路径要强制改写，
        // 否则后端会在用户目录重新创建 data/、导致“用户目录只放用户文件”失效。
        o.put("temp_dir", new File(dataDir, "temp").getAbsolutePath());

        JSONObject db = o.optJSONObject("database");
        if (db == null) {
            db = new JSONObject();
        }
        if (!db.has("type")) {
            db.put("type", "sqlite3");
        }
        db.put("db_file", new File(dataDir, "data.db").getAbsolutePath());
        if (!db.has("table_prefix")) {
            db.put("table_prefix", "x_");
        }
        o.put("database", db);

        JSONObject log = o.optJSONObject("log");
        if (log == null) {
            log = new JSONObject();
        }
        log.put("enable", true);
        log.put("name", new File(logDir, "openlist.log").getAbsolutePath());
        o.put("log", log);
        if (!o.has("max_concurrency")) {
            o.put("max_concurrency", 32);
        }

        write(cfg, o.toString(2));
        return cfg;
    }

    private static String read(File f) throws Exception {
        FileInputStream in = new FileInputStream(f);
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                bos.write(buf, 0, n);
            }
            return new String(bos.toByteArray(), "UTF-8");
        } finally {
            in.close();
        }
    }

    private static void write(File f, String text) throws Exception {
        FileOutputStream out = new FileOutputStream(f);
        try {
            out.write(text.getBytes("UTF-8"));
        } finally {
            out.close();
        }
    }
}

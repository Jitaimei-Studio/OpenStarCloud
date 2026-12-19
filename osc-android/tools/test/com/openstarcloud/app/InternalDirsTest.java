package com.openstarcloud.app;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/** 普通 JVM 单测：验证 InternalDirs.migrateLegacy 不会动用户文件、只搬内部目录。 */
public class InternalDirsTest {

    private static int failures = 0;

    public static void main(String[] args) throws Exception {
        File base = new File(args.length > 0 ? args[0] : "build/internal-dirs-test");
        delete(base);
        File userRoot = new File(base, "OpenStarCloud");
        File filesRoot = new File(base, "files");

        // 用户文件
        write(new File(userRoot, "照片.jpg"), "user-photo");
        File userDocs = new File(userRoot, "文档");
        write(new File(userDocs, "说明.txt"), "user-doc");

        // 旧版本内部目录
        write(new File(userRoot, "data/我的文件.txt"), "user-data");
        write(new File(userRoot, "data/config.json"), "{\"dist_dir\":\"old\"}");
        write(new File(userRoot, "data/data.db"), "sqlite");
        write(new File(userRoot, "web/index.html"), "<html>old</html>");
        write(new File(userRoot, "web/app.js"), "js");
        write(new File(userRoot, "logs/openlist.log"), "log");

        String summary = InternalDirs.migrateLegacy(userRoot, filesRoot);
        System.out.println("summary=" + summary);

        check("user photo kept", new File(userRoot, "照片.jpg").isFile());
        check("user doc kept", new File(userDocs, "说明.txt").isFile());
        check("old internal data removed", !new File(userRoot, "data/config.json").exists());
        check("old web removed", !new File(userRoot, "web").exists());
        check("old logs removed", !new File(userRoot, "logs").exists());

        // 旧 data 目录里的用户文件随目录一起搬到私有空间（不删除）
        check("file inside legacy data moved", new File(filesRoot, "backend-data/我的文件.txt").isFile());
        check("data migrated", new File(filesRoot, "backend-data/data.db").isFile());
        check("config migrated", new File(filesRoot, "backend-data/config.json").isFile());
        check("web migrated", new File(filesRoot, "web/index.html").isFile());
        check("web asset migrated", new File(filesRoot, "web/app.js").isFile());
        check("logs migrated", new File(filesRoot, "logs/openlist.log").isFile());

        // 第二次调用应无操作
        String again = InternalDirs.migrateLegacy(userRoot, filesRoot);
        check("second migrate no-op", again.isEmpty());

        System.out.println(failures == 0 ? "ALL PASS" : ("FAILURES=" + failures));
        if (failures != 0) {
            System.exit(1);
        }
    }

    private static void check(String name, boolean ok) {
        System.out.println((ok ? "  PASS " : "  FAIL ") + name);
        if (!ok) {
            failures++;
        }
    }

    private static void write(File f, String text) throws Exception {
        File p = f.getParentFile();
        if (p != null && !p.exists() && !p.mkdirs()) {
            throw new IllegalStateException("mkdirs failed: " + p);
        }
        FileOutputStream out = new FileOutputStream(f);
        out.write(text.getBytes(StandardCharsets.UTF_8));
        out.close();
    }

    private static void delete(File f) {
        if (f == null || !f.exists()) {
            return;
        }
        File[] children = f.listFiles();
        if (children != null) {
            for (File c : children) {
                delete(c);
            }
        }
        f.delete();
    }
}

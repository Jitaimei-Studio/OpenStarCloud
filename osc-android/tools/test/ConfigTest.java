import com.openstarcloud.app.Config;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/** 普通 JVM 单测：旧 config 里的 data/web/logs 路径必须被改写到 App 私有目录。 */
public class ConfigTest {

    private static int failures = 0;

    public static void main(String[] args) throws Exception {
        File base = new File(args.length > 0 ? args[0] : "build/config-test");
        delete(base);
        File data = new File(base, "files/backend-data");
        File web = new File(base, "files/web");
        File logs = new File(base, "files/logs");
        data.mkdirs();
        web.mkdirs();
        logs.mkdirs();

        // 模拟 0.2.2 旧配置：路径都在用户目录
        String old = "{"
                + "\"scheme\":{\"address\":\"0.0.0.0\",\"http_port\":9178},"
                + "\"dist_dir\":\"/storage/emulated/0/OpenStarCloud/web\","
                + "\"temp_dir\":\"/storage/emulated/0/OpenStarCloud/data/temp\","
                + "\"database\":{\"type\":\"sqlite3\",\"db_file\":\"/storage/emulated/0/OpenStarCloud/data/data.db\",\"table_prefix\":\"x_\"},"
                + "\"log\":{\"enable\":true,\"name\":\"/storage/emulated/0/OpenStarCloud/logs/openlist.log\"},"
                + "\"guest_permission\":0"
                + "}";
        write(new File(data, "config.json"), old);

        File cfg = Config.ensure(data, web, logs, 9178);
        String text = read(cfg);
        System.out.println(text);

        check("dist_dir -> private web", text.contains("\"dist_dir\": \"" + web.getAbsolutePath().replace("\\", "\\\\") + "\"")
                || text.contains("\"dist_dir\":\"" + web.getAbsolutePath().replace("\\", "\\\\") + "\""));
        check("db_file -> private data", text.contains(new File(data, "data.db").getAbsolutePath().replace("\\", "\\\\")));
        check("temp_dir -> private data", text.contains(new File(data, "temp").getAbsolutePath().replace("\\", "\\\\")));
        check("log -> private logs", text.contains(new File(logs, "openlist.log").getAbsolutePath().replace("\\", "\\\\")));
        check("guest_permission 5376", text.contains("\"guest_permission\": 5376") || text.contains("\"guest_permission\":5376"));
        check("guest_disabled false", text.contains("\"guest_disabled\": false") || text.contains("\"guest_disabled\":false"));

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
        if (p != null && !p.exists()) {
            p.mkdirs();
        }
        FileOutputStream out = new FileOutputStream(f);
        out.write(text.getBytes(StandardCharsets.UTF_8));
        out.close();
    }

    private static String read(File f) throws Exception {
        byte[] buf = java.nio.file.Files.readAllBytes(f.toPath());
        return new String(buf, StandardCharsets.UTF_8);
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

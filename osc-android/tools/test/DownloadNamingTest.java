import com.openstarcloud.app.DownloadNaming;

import java.io.File;
import java.io.FileOutputStream;

/** 普通 JVM 单测：Content-Disposition / URL 文件名解析与去重。 */
public class DownloadNamingTest {

    private static int failures = 0;

    public static void main(String[] args) throws Exception {
        eq("quoted filename",
                DownloadNaming.parse("attachment; filename=\"报告 2026.pdf\"", "http://x/d/", 0),
                "报告 2026.pdf");
        eq("rfc5987 filename*",
                DownloadNaming.parse("attachment; filename*=UTF-8''%E6%B5%8B%E8%AF%95.txt",
                        "http://x/d/", 0),
                "测试.txt");
        eq("url decode",
                DownloadNaming.parse(null, "http://127.0.0.1:9178/d/a/b%20c.zip?sign=abc", 0),
                "b c.zip");
        eq("fallback timestamp",
                DownloadNaming.parse(null, "http://127.0.0.1:9178/d/", 123456),
                "openstarc-123456");
        eq("sanitize", DownloadNaming.sanitize("a/b:c*?.txt"), "a_b_c__.txt");
        eq("empty sanitize fallback", DownloadNaming.sanitize("..."), "");

        File dir = new File(args.length > 0 ? args[0] : "build/download-naming-test");
        delete(dir);
        dir.mkdirs();
        write(new File(dir, "a.txt"), "x");
        eq("unique -1", DownloadNaming.unique(dir, "a.txt"), "a-1.txt");
        write(new File(dir, "a-1.txt"), "x");
        eq("unique -2", DownloadNaming.unique(dir, "a.txt"), "a-2.txt");

        System.out.println(failures == 0 ? "ALL PASS" : ("FAILURES=" + failures));
        if (failures != 0) {
            System.exit(1);
        }
    }

    private static void eq(String name, String actual, String expected) {
        boolean ok = expected.equals(actual);
        System.out.println((ok ? "  PASS " : "  FAIL ") + name + " -> " + actual);
        if (!ok) {
            failures++;
        }
    }

    private static void write(File f, String s) throws Exception {
        FileOutputStream out = new FileOutputStream(f);
        out.write(s.getBytes("UTF-8"));
        out.close();
    }

    private static void delete(File f) {
        if (f == null || !f.exists()) {
            return;
        }
        File[] cs = f.listFiles();
        if (cs != null) {
            for (File c : cs) {
                delete(c);
            }
        }
        f.delete();
    }
}

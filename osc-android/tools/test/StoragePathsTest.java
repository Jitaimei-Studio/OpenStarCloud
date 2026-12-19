import com.openstarcloud.app.StoragePaths;

import java.io.File;

/** 普通 JVM 单测：模拟两个 getExternalFilesDirs 路径，验证 SD 优先与回退。 */
public class StoragePathsTest {

    private static int failures = 0;

    public static void main(String[] args) {
        File internal = new File("/storage/emulated/0/OpenStarCloud");
        File internalFiles = new File("/storage/emulated/0/Android/data/com.openstarcloud.app/files");
        File sdFiles = new File("/storage/1234-5678/Android/data/com.openstarcloud.app/files");

        eq("SD root derived",
                StoragePaths.volumeRoot(sdFiles).getAbsolutePath(),
                new File("/storage/1234-5678").getAbsolutePath());
        eq("prefer SD",
                StoragePaths.selectRoot(new File[]{internalFiles, sdFiles}, internal, true).getAbsolutePath(),
                new File("/storage/1234-5678/OpenStarCloud").getAbsolutePath());
        eq("internal when not want SD",
                StoragePaths.selectRoot(new File[]{internalFiles, sdFiles}, internal, false).getAbsolutePath(),
                internal.getAbsolutePath());
        eq("fallback when no SD",
                StoragePaths.selectRoot(new File[]{internalFiles}, internal, true).getAbsolutePath(),
                internal.getAbsolutePath());
        eq("fallback when dirs null",
                StoragePaths.selectRoot(null, internal, true).getAbsolutePath(),
                internal.getAbsolutePath());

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
}

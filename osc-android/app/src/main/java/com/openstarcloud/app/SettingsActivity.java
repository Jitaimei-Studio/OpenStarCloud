package com.openstarcloud.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.qrcode.QRCodeWriter;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;

/** 设置页：外观、存储位置、存储操作、访问地址与二维码。 */
public class SettingsActivity extends Activity {

    private static final int REQ_TREE = 3001;
    private static final int REQ_PICK_DIR = 3002;
    private boolean pendingInternalPicker;

    private int C_BG, C_CARD, C_CARD2, C_TEXT, C_MUTED, C_ACCENT, C_BTN2;
    private final Handler ui = new Handler(Looper.getMainLooper());

    private TextView currentPath;
    private RadioGroup storageGroup;
    private RadioButton rbInternal, rbSd;
    private TextView ipText;
    private ImageView qrImage;
    private TextView updateProtocolText;
    private TextView batteryStatus;
    private boolean updating;
    private boolean switching;
    private String qrContent = "";
    private boolean lastEnglish;
    private TextView versionsText;
    private String backendVersion = "dev";
    private TextView openDirLogText;
    private String openDirLog = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyColors();
        lastEnglish = LanguagePrefs.isEnglish(this);
        openDirLog = getSharedPreferences("osc_settings", MODE_PRIVATE).getString("open_dir_log", "");
        setContentView(buildUi());
        refreshAll();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (LanguagePrefs.isEnglish(this) != lastEnglish) {
            recreate();
            return;
        }
        UpdateChecker.onResume(this);
        if (pendingInternalPicker && PermissionHelper.hasAllFiles(this)) {
            pendingInternalPicker = false;
            launchInternalPicker();
        }
        refreshAll();
    }

    private void applyColors() {
        boolean dark = ThemePrefs.isDark(this);
        C_BG = dark ? 0xFF0B0F16 : 0xFFF5F7FB;
        C_CARD = dark ? 0xFF141B26 : 0xFFFFFFFF;
        C_CARD2 = dark ? 0xFF101722 : 0xFFEEF2F8;
        C_TEXT = dark ? 0xFFE8EEF7 : 0xFF18202B;
        C_MUTED = dark ? 0xFF8B9BB0 : 0xFF5E6C7E;
        C_BTN2 = dark ? 0xFF243044 : 0xFFE1E8F2;
        C_ACCENT = 0xFF2F6BFF;
        try {
            getWindow().setStatusBarColor(C_BG);
            if (Build.VERSION.SDK_INT >= 23) {
                int flags = getWindow().getDecorView().getSystemUiVisibility();
                if (dark) {
                    flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                } else {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                }
                getWindow().getDecorView().setSystemUiVisibility(flags);
            }
        } catch (Throwable ignored) {
        }
    }

    private GradientDrawable rounded(int color, float radius) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(radius));
        return g;
    }

    private int dp(float v) {
        return (int) (v * getResources().getDisplayMetrics().density + 0.5f);
    }

    private View buildUi() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(C_BG);
        scroll.setFillViewport(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(20), dp(24), dp(20), dp(28));
        scroll.addView(root);

        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        TextView back = tv("←", 24, C_MUTED, false);
        back.setPadding(dp(8), dp(4), dp(16), dp(8));
        back.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                finish();
            }
        });
        head.addView(back);
        head.addView(tv("设置", 24, C_TEXT, true));
        root.addView(head);

        // 语言 / Language
        addSectionTitle(root, "语言 / Language");
        LinearLayout langCard = card(root);
        RadioGroup langGroup = new RadioGroup(this);
        langGroup.setOrientation(RadioGroup.VERTICAL);
        String langMode = LanguagePrefs.getMode(this);
        addRadio(langGroup, LanguagePrefs.SYSTEM, "跟随系统", "", langMode);
        addRadio(langGroup, LanguagePrefs.ZH, "简体中文", "", langMode);
        addRadio(langGroup, LanguagePrefs.EN, "English", "", langMode);
        langCard.addView(langGroup);
        langGroup.setOnCheckedChangeListener(new RadioGroup.OnCheckedChangeListener() {
            @Override
            public void onCheckedChanged(RadioGroup group, int checkedId) {
                if (updating) {
                    return;
                }
                String m = (String) group.findViewById(checkedId).getTag();
                LanguagePrefs.setMode(SettingsActivity.this, m);
                if (BackendService.isRunning()) {
                    try {
                        startService(new Intent(SettingsActivity.this, BackendService.class)
                                .setAction(BackendService.ACTION_CHECK));
                    } catch (Throwable ignored) {
                    }
                }
                recreate();
            }
        });

        // 外观
        addSectionTitle(root, "外观");
        LinearLayout themeCard = card(root);
        RadioGroup themeGroup = new RadioGroup(this);
        themeGroup.setOrientation(RadioGroup.VERTICAL);
        String mode = ThemePrefs.getMode(this);
        addRadio(themeGroup, "system", "跟随系统", "跟随手机深色/浅色设置", mode);
        addRadio(themeGroup, "dark", "深色", "", mode);
        addRadio(themeGroup, "light", "浅色", "", mode);
        themeCard.addView(themeGroup);
        themeGroup.setOnCheckedChangeListener(new RadioGroup.OnCheckedChangeListener() {
            @Override
            public void onCheckedChanged(RadioGroup group, int checkedId) {
                if (updating) {
                    return;
                }
                String m = (String) group.findViewById(checkedId).getTag();
                ThemePrefs.setMode(SettingsActivity.this, m);
                recreate();
            }
        });

        // 存储位置
        addSectionTitle(root, "存储位置");
        LinearLayout storageCard = card(root);
        currentPath = tv("", 12, C_MUTED, false);
        currentPath.setTextIsSelectable(true);
        storageCard.addView(currentPath);

        storageGroup = new RadioGroup(this);
        storageGroup.setOrientation(RadioGroup.VERTICAL);
        rbInternal = new RadioButton(this);
        rbInternal.setTag(StoragePrefs.MODE_INTERNAL);
        rbInternal.setTextColor(C_TEXT);
        rbInternal.setText(I18n.tr(this, "本机存储") + "\n" + Storage.resolveInternalRoot(this).getAbsolutePath());
        rbSd = new RadioButton(this);
        rbSd.setTag(StoragePrefs.MODE_SD);
        rbSd.setTextColor(C_TEXT);
        File sd = StoragePrefs.sdRoot(this);
        if (sd == null) {
            rbSd.setText(I18n.tr(this, "SD 卡（未检测到）"));
            rbSd.setEnabled(false);
        } else {
            rbSd.setText(I18n.tr(this, "SD 卡") + "\n" + sd.getAbsolutePath());
        }
        storageGroup.addView(rbInternal);
        storageGroup.addView(rbSd);
        storageCard.addView(storageGroup);
        storageCard.addView(tv("切换只改存储指向，不搬文件；原目录文件需手动移动。", 11, C_MUTED, false));
        if (Build.VERSION.SDK_INT >= 30) {
            storageCard.addView(tv("全盘访问：" + (PermissionHelper.hasAllFiles(this) ? "已授予" : "未授予（默认目录会退到应用专属空间）"),
                    11, C_MUTED, false));
        }
        if (Build.VERSION.SDK_INT >= 30 && !PermissionHelper.hasAllFiles(this)) {
            addButton(storageCard, "授予所有文件访问权限", new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    openAllFilesSettings();
                }
            });
        }

        storageGroup.setOnCheckedChangeListener(new RadioGroup.OnCheckedChangeListener() {
            @Override
            public void onCheckedChanged(RadioGroup group, int checkedId) {
                if (updating) {
                    return;
                }
                String target = (String) group.findViewById(checkedId).getTag();
                String old = StoragePrefs.getMode(SettingsActivity.this);
                if (target.equals(old)) {
                    return;
                }
                confirmSwitch(target);
            }
        });

        // 存储操作
        addSectionTitle(root, "存储操作");
        LinearLayout opCard = card(root);
        addButton(opCard, "打开存储目录", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openStorageDir();
            }
        });
        addButton(opCard, "重新扫描存储", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                rescan();
            }
        });
        addButton(opCard, "查看日志", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showLogs();
            }
        });
        addButton(opCard, "重启后端", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                confirmRestart();
            }
        });
        addButton(opCard, "添加存储目录（SAF）", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                addDirectory();
            }
        });
        opCard.addView(tv("任意目录挂载需要“所有文件访问”权限；否则只能用默认的本机/SD 目录。",
                11, C_MUTED, false));
        addSectionTitle(root, "最近错误");
        LinearLayout logCard = card(root);
        GradientDrawable logBg = rounded(C_CARD, 12);
        logBg.setStroke(dp(1), C_CARD2);
        logCard.setBackground(logBg);
        openDirLogText = tv(openDirLog.length() == 0 ? "暂无" : openDirLog, 11, C_TEXT, false);
        openDirLogText.setTypeface(android.graphics.Typeface.MONOSPACE);
        openDirLogText.setTextIsSelectable(true);
        logCard.addView(openDirLogText);

        // 后台保活
        addSectionTitle(root, "后台保活");
        LinearLayout keepCard = card(root);
        batteryStatus = tv("", 12, C_TEXT, true);
        batteryStatus.setTextIsSelectable(true);
        keepCard.addView(batteryStatus);
        keepCard.addView(tv(RomHelper.vendorLabel() + " 省电设置：\n" + RomHelper.batterySteps(),
                11, C_MUTED, false));
        addButton(keepCard, "电池优化设置（去设置）", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                BatteryHelper.requestIgnore(SettingsActivity.this);
            }
        });
        if (RomHelper.isVendor()) {
            addButton(keepCard, "自启动 / 后台运行设置", new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    RomHelper.openAutoStart(SettingsActivity.this);
                }
            });
        }
        addButton(keepCard, "重新查看保活引导", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                BatteryHelper.showGuide(SettingsActivity.this, "后台保活");
            }
        });
        keepCard.addView(tv("未加入白名单时，锁屏/切后台可能被系统冻结；点“电池优化设置”选择无限制/允许后台活动。",
                11, C_MUTED, false));

        // 访问地址
        addSectionTitle(root, "访问地址");
        LinearLayout qrCard = card(root);
        ipText = tv("", 16, C_TEXT, true);
        ipText.setTypeface(Typeface.MONOSPACE);
        ipText.setTextIsSelectable(true);
        qrCard.addView(ipText);
        qrImage = new ImageView(this);
        LinearLayout.LayoutParams qlp = new LinearLayout.LayoutParams(dp(200), dp(200));
        qlp.topMargin = dp(12);
        qlp.gravity = Gravity.CENTER_HORIZONTAL;
        qrCard.addView(qrImage, qlp);

        // 关于与更新
        addSectionTitle(root, "关于与更新");
        LinearLayout aboutCard = card(root);
        versionsText = tv(versionsSummary(), 12, C_TEXT, false);
        versionsText.setTextIsSelectable(true);
        aboutCard.addView(versionsText);
        refreshBackendVersion();
        updateProtocolText = tv(I18n.tr(this, "更新服务：") + UpdateChecker.API_URL_HTTPS
                + I18n.tr(this, "\n备用：") + UpdateChecker.API_URL_HTTP
                + "\n兜底：Star 静态清单"
                + "\n最近检查协议：" + UpdateChecker.getLastProtocol(), 11, C_MUTED, false);
        updateProtocolText.setTextIsSelectable(true);
        LinearLayout.LayoutParams apiLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        apiLp.topMargin = dp(6);
        aboutCard.addView(updateProtocolText, apiLp);
        addButton(aboutCard, "检查更新", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                UpdateChecker.checkManual(SettingsActivity.this, new Runnable() {
                    @Override
                    public void run() {
                        refreshUpdateProtocol();
                    }
                });
            }
        });
        aboutCard.addView(tv("有新版本时会提示更新内容；下载完成后校验 sha256 再拉起系统安装器。",
                11, C_MUTED, false));

        return scroll;
    }

    private String readWebVersion(String key) {
        try {
            java.io.InputStream in = getAssets().open("web/versions.json");
            java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[1024];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            in.close();
            JSONObject o = new JSONObject(new String(bos.toByteArray(), "UTF-8"));
            return o.optString(key, "未知");
        } catch (Throwable t) {
            return "未知";
        }
    }

    private String versionsSummary() {
        return "App / 应用: " + BuildConfig.VERSION_NAME + " (" + BuildConfig.VERSION_CODE + ")"
                + "\nOpenList backend / 后端: " + backendVersion
                + "\nES5 frontend / 前端: " + readWebVersion("es5")
                + "\nES3 compat frontend / 兼容前端: " + readWebVersion("es3");
    }

    private void refreshBackendVersion() {
        backendVersion = getSharedPreferences("osc_settings", MODE_PRIVATE)
                .getString("backend_version", backendVersion);
        if (versionsText != null) versionsText.setText(versionsSummary());
        new Thread(new Runnable() {
            @Override
            public void run() {
                String v = "";
                try {
                    String token = LocalAuth.ensureToken(SettingsActivity.this);
                    JSONObject resp = LocalAuth.request("GET", "/api/public/settings", null, token);
                    JSONObject data = resp == null ? null : resp.optJSONObject("data");
                    if (data != null) v = data.optString("version", "");
                } catch (Throwable ignored) {
                }
                if (v.length() == 0) {
                    try {
                        File bin = new File(getApplicationInfo().nativeLibraryDir, "libopenlist.so");
                        Process p = new ProcessBuilder(bin.getAbsolutePath(), "version")
                                .redirectErrorStream(true).start();
                        java.io.BufferedReader r = new java.io.BufferedReader(
                                new java.io.InputStreamReader(p.getInputStream(), "UTF-8"));
                        String line;
                        while ((line = r.readLine()) != null) {
                            line = line.trim();
                            if (line.startsWith("Version:")) v = line.substring("Version:".length()).trim();
                        }
                        r.close();
                        p.waitFor();
                    } catch (Throwable ignored) {
                    }
                }
                if (v.length() == 0) v = "未知";
                final String fv = v;
                getSharedPreferences("osc_settings", MODE_PRIVATE).edit()
                        .putString("backend_version", fv).apply();
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        backendVersion = fv;
                        if (versionsText != null) versionsText.setText(versionsSummary());
                    }
                });
            }
        }, "backend-version").start();
    }

    private void addSectionTitle(LinearLayout root, String text) {
        TextView t = tv(text, 14, C_MUTED, true);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(20);
        lp.bottomMargin = dp(8);
        root.addView(t, lp);
    }

    private LinearLayout card(LinearLayout root) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(16), dp(14), dp(16), dp(14));
        GradientDrawable g = new GradientDrawable();
        g.setColor(C_CARD);
        g.setCornerRadius(dp(14));
        card.setBackground(g);
        root.addView(card, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        return card;
    }

    private void addRadio(RadioGroup group, String tag, String label, String sub, String current) {
        RadioButton rb = new RadioButton(this);
        rb.setTag(tag);
        rb.setTextColor(C_TEXT);
        rb.setText(sub.length() > 0 ? I18n.tr(this, label) + "\n" + I18n.tr(this, sub) : I18n.tr(this, label));
        group.addView(rb);
        if (tag.equals(current)) {
            rb.setChecked(true);
        }
    }

    private int contrastText(int bg) {
        int r = (bg >> 16) & 0xFF;
        int g = (bg >> 8) & 0xFF;
        int b = bg & 0xFF;
        double lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0;
        return lum > 0.55 ? 0xFF1A1A1A : 0xFFFFFFFF;
    }

    private android.content.res.ColorStateList buttonTextColors(int bg) {
        return new android.content.res.ColorStateList(
                new int[][]{new int[]{-android.R.attr.state_enabled}, new int[]{}},
                new int[]{C_MUTED, contrastText(bg)});
    }

    private android.content.res.ColorStateList buttonBackgroundColors(int bg) {
        return new android.content.res.ColorStateList(
                new int[][]{new int[]{-android.R.attr.state_enabled}, new int[]{}},
                new int[]{C_CARD2, bg});
    }

    private void addButton(LinearLayout parent, String label, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(I18n.tr(this, label));
        b.setAllCaps(false);
        b.setTextSize(14);
        b.setTextColor(buttonTextColors(C_BTN2));
        b.setBackgroundTintList(buttonBackgroundColors(C_BTN2));
        b.setOnClickListener(l);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(8);
        parent.addView(b, lp);
    }

    private TextView tv(String text, float sp, int color, boolean bold) {
        TextView v = new TextView(this);
        v.setText(I18n.tr(this, text));
        v.setTextSize(sp);
        v.setTextColor(color);
        if (bold) {
            v.setTypeface(Typeface.DEFAULT_BOLD);
        }
        return v;
    }

    private File currentRoot() {
        String p = BackendService.getRootPath();
        if (p != null && p.length() > 0) {
            return new File(p);
        }
        return StoragePrefs.resolveRoot(this);
    }

    private void refreshAll() {
        File root = currentRoot();
        currentPath.setText(I18n.tr(this, "当前：") + root.getAbsolutePath()
                + I18n.tr(this, "\n模式：") + StoragePrefs.describe(this));
        updating = true;
        String mode = StoragePrefs.getMode(this);
        rbInternal.setChecked(StoragePrefs.MODE_INTERNAL.equals(mode));
        if (StoragePrefs.sdRoot(this) != null) {
            rbSd.setChecked(StoragePrefs.MODE_SD.equals(mode));
        }
        updating = false;

        String ip = NetUtils.getLanIp();
        final String url = ip == null ? null : "http://" + ip + ":" + BackendService.PORT;
        ipText.setText(url == null ? "请先连接网络" : url);
        if (url != null && !url.equals(qrContent)) {
            qrContent = url;
            Bitmap bmp = makeQr(url);
            if (bmp != null) {
                qrImage.setImageBitmap(bmp);
                qrImage.setVisibility(View.VISIBLE);
            }
        } else if (url == null) {
            qrContent = "";
            qrImage.setVisibility(View.GONE);
        }
        refreshUpdateProtocol();
        refreshBatteryStatus();
    }

    private void confirmSwitch(final String target) {
        new AlertDialog.Builder(this)
                .setTitle("切换存储位置")
                .setMessage("切换后不会搬移文件：会禁用旧的 / 存储，新建一个指向新目录的存储。\n\n"
                        + "原目录里的文件需要你手动移动。")
                .setPositiveButton("切换", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        applyStorage(target);
                    }
                })
                .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        resetStorageRadios();
                    }
                })
                .setCancelable(false)
                .show();
    }

    private void resetStorageRadios() {
        updating = true;
        String mode = StoragePrefs.getMode(this);
        rbInternal.setChecked(StoragePrefs.MODE_INTERNAL.equals(mode));
        if (StoragePrefs.sdRoot(this) != null) {
            rbSd.setChecked(StoragePrefs.MODE_SD.equals(mode));
        }
        updating = false;
    }

    private void applyStorage(final String target) {
        if (switching) {
            return;
        }
        final File newRoot;
        if (StoragePrefs.MODE_SD.equals(target)) {
            newRoot = StoragePrefs.sdRoot(this);
        } else {
            newRoot = Storage.resolveInternalRoot(this);
        }
        if (newRoot == null) {
            I18n.makeToast(this, "未检测到 SD 卡", Toast.LENGTH_LONG).show();
            resetStorageRadios();
            return;
        }
        switching = true;
        I18n.makeToast(this, "正在切换存储…", Toast.LENGTH_SHORT).show();
        new Thread(new Runnable() {
            @Override
            public void run() {
                final String token = LocalAuth.ensureToken(getApplicationContext());
                final boolean ok = token != null
                        && StorageBootstrap.switchRoot(SettingsActivity.this, token, newRoot);
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        switching = false;
                        if (ok) {
                            StoragePrefs.setMode(SettingsActivity.this, target);
                            BackendService.setRootPath(newRoot.getAbsolutePath());
                            I18n.makeToast(SettingsActivity.this,
                                    "已切换存储；原目录文件需手动移动", Toast.LENGTH_LONG).show();
                        } else {
                            I18n.makeToast(SettingsActivity.this,
                                    "切换失败，请查看日志", Toast.LENGTH_LONG).show();
                        }
                        resetStorageRadios();
                        refreshAll();
                    }
                });
            }
        }, "osc-storage-switch").start();
    }

    private void openStorageDir() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                final java.util.List<LocalDir> dirs = loadLocalDirs();
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (dirs.size() > 1) {
                            showStoragePicker(dirs);
                        } else if (dirs.size() == 1) {
                            openDirectory(new File(dirs.get(0).path));
                        } else {
                            openDirectory(currentRoot());
                        }
                    }
                });
            }
        }, "osc-open-storage").start();
    }

    private static final class LocalDir {
        final String mount;
        final String path;

        LocalDir(String mount, String path) {
            this.mount = mount;
            this.path = path;
        }
    }

    /** 拉取 /api/admin/storage/list，仅保留启用的 Local 存储。 */
    private java.util.List<LocalDir> loadLocalDirs() {
        java.util.List<LocalDir> out = new java.util.ArrayList<LocalDir>();
        try {
            String token = LocalAuth.ensureToken(this);
            if (token == null) {
                return out;
            }
            JSONObject resp = LocalAuth.request(
                    "GET", "/api/admin/storage/list?page=1&per_page=100", null, token);
            JSONObject dataObj = resp == null ? null : resp.optJSONObject("data");
            JSONArray content = dataObj == null ? null : dataObj.optJSONArray("content");
            if (content == null) {
                return out;
            }
            java.util.Set<String> seen = new java.util.HashSet<String>();
            for (int i = 0; i < content.length(); i++) {
                JSONObject item = content.optJSONObject(i);
                if (item == null) {
                    continue;
                }
                if (!"Local".equalsIgnoreCase(item.optString("driver", ""))) {
                    continue;
                }
                if (item.optBoolean("disabled", false)) {
                    continue;
                }
                String path = "";
                Object addRaw = item.opt("addition");
                JSONObject add = null;
                if (addRaw instanceof JSONObject) {
                    add = (JSONObject) addRaw;
                } else if (addRaw instanceof String) {
                    try {
                        add = new JSONObject((String) addRaw);
                    } catch (Throwable ignored) {
                    }
                }
                if (add != null) {
                    path = add.optString("root_folder_path", "");
                }
                path = path == null ? "" : path.trim();
                if (path.length() == 0 || seen.contains(path)) {
                    continue;
                }
                seen.add(path);
                String mount = item.optString("mount_path", "");
                if (mount.length() == 0) {
                    mount = "/";
                }
                out.add(new LocalDir(mount, path));
            }
        } catch (Throwable ignored) {
        }
        return out;
    }

    private void showStoragePicker(final java.util.List<LocalDir> dirs) {
        final Dialog dialog = new Dialog(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(18), dp(20), dp(16));
        box.setBackground(rounded(C_CARD, 18));

        TextView title = tv("选择存储目录", 18, C_TEXT, true);
        box.addView(title);
        TextView sub = tv("选择要打开的本机存储", 12, C_MUTED, false);
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        slp.topMargin = dp(4);
        box.addView(sub, slp);

        for (int i = 0; i < dirs.size(); i++) {
            final LocalDir d = dirs.get(i);
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.VERTICAL);
            row.setPadding(dp(4), dp(14), dp(4), dp(12));
            row.setBackground(rounded(C_CARD2, 12));
            LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT);
            rlp.topMargin = dp(10);
            TextView mount = tv(d.mount, 15, C_TEXT, true);
            TextView path = tv(d.path, 12, C_MUTED, false);
            row.addView(mount);
            row.addView(path);
            row.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    dialog.dismiss();
                    openDirectory(new File(d.path));
                }
            });
            box.addView(row, rlp);
        }

        Button cancel = new Button(this);
        cancel.setText(I18n.tr(this, "取消"));
        cancel.setAllCaps(false);
        cancel.setTextColor(C_MUTED);
        cancel.setBackgroundColor(0x00000000);
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        clp.topMargin = dp(6);
        cancel.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        });
        box.addView(cancel, clp);

        dialog.setContentView(box);
        android.view.Window w = dialog.getWindow();
        if (w != null) {
            w.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0x00000000));
            w.setGravity(Gravity.BOTTOM);
            w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            w.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            android.view.WindowManager.LayoutParams attrs = w.getAttributes();
            attrs.dimAmount = 0.45f;
            w.setAttributes(attrs);
        }
        dialog.show();
    }

    /** 只使用文件管理器能识别的目录 URI；不再发 content:// + resource/folder。 */
    private void openDirectory(File root) {
        final String docId = documentId(root);
        Uri docUri = null;
        if (docId != null) {
            try {
                docUri = DocumentsContract.buildDocumentUri(
                        "com.android.externalstorage.documents", docId);
            } catch (Throwable ignored) {
            }
        }

        // 1) DocumentsProvider 目录 document URI
        if (docUri != null) {
            tryDirectoryStep("step=1", new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(docUri, "vnd.android.document/directory")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                            | Intent.FLAG_ACTIVITY_NEW_TASK));
            if (lastStepOk) return;
        } else {
            logOpenDir("openDir: step=1 err=no documentId");
        }

        // 2) DocumentsProvider root URI
        if (docId != null) {
            try {
                int colon = docId.indexOf(':');
                String rootId = colon > 0 ? docId.substring(0, colon) : docId;
                Uri rootUri = DocumentsContract.buildRootUri(
                        "com.android.externalstorage.documents", rootId);
                tryDirectoryStep("step=2", new Intent(Intent.ACTION_VIEW)
                        .setDataAndType(rootUri, "vnd.android.document/directory")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                                | Intent.FLAG_ACTIVITY_NEW_TASK));
                if (lastStepOk) return;
            } catch (Throwable e) {
                logOpenDir("openDir: step=2 err=" + e.getClass().getSimpleName() + ":" + e.getMessage());
            }
        }

        // 3) 部分文件管理器认 inode/directory
        if (docUri != null) {
            tryDirectoryStep("step=3", new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(docUri, "inode/directory")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                            | Intent.FLAG_ACTIVITY_NEW_TASK));
            if (lastStepOk) return;

            // 4) 其次 application/x-directory
            tryDirectoryStep("step=4", new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(docUri, "application/x-directory")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                            | Intent.FLAG_ACTIVITY_NEW_TASK));
            if (lastStepOk) return;
        }

        // 5) App 内文件列表（不依赖系统文件管理器）
        try {
            Intent browser = new Intent(this, LocalBrowserActivity.class)
                    .putExtra("path", root.getAbsolutePath())
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (startIfPossible(browser)) {
                logOpenDir("openDir: step=5 ui=LocalBrowserActivity ok=true");
                return;
            }
            logOpenDir("openDir: step=5 err=LocalBrowserActivity not started");
        } catch (Throwable e) {
            logOpenDir("openDir: step=5 err=" + e.getClass().getSimpleName() + ":" + e.getMessage());
        }

        // 6) 最后才弹系统目录选择器，并明确标题
        try {
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                    .putExtra(Intent.EXTRA_TITLE, "打开哪个目录")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                            | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (Build.VERSION.SDK_INT >= 26 && docId != null) {
                try {
                    Uri initial = DocumentsContract.buildDocumentUri(
                            "com.android.externalstorage.documents", docId);
                    i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initial);
                } catch (Throwable ignored) {
                }
            }
            if (startIfPossible(i)) {
                logOpenDir("openDir: step=6 ui=SAF ok=true");
                I18n.makeToast(this, "请选择目录：" + root.getAbsolutePath(),
                        Toast.LENGTH_LONG).show();
                return;
            }
            logOpenDir("openDir: step=6 err=SAF not started");
        } catch (Throwable e) {
            logOpenDir("openDir: step=6 err=" + e.getClass().getSimpleName() + ":" + e.getMessage());
        }

        logOpenDir("openDir: all steps failed path=" + root.getAbsolutePath());
        showPathFallback(root);
    }

    private boolean lastStepOk;

    private void tryDirectoryStep(String step, Intent intent) {
        lastStepOk = false;
        boolean pkgOk = startWithDocumentsUi(intent);
        logOpenDir("openDir: " + step + " pkg=com.android.documentsui ok=" + pkgOk
                + (pkgOk ? "" : " err=ActivityNotFoundException/no handler"));
        if (pkgOk) {
            lastStepOk = true;
            return;
        }
        boolean ok = startIfPossible(intent);
        logOpenDir("openDir: " + step + " pkg=<none> ok=" + ok
                + (ok ? "" : " err=ActivityNotFoundException/no handler"));
        lastStepOk = ok;
    }

    private void logOpenDir(String line) {
        String ts = new java.text.SimpleDateFormat("MM-dd HH:mm:ss",
                java.util.Locale.ROOT).format(new java.util.Date());
        String entry = ts + " " + line;
        openDirLog = openDirLog.length() == 0 ? entry : (openDirLog + "\n" + entry);
        if (openDirLog.length() > 5000) {
            openDirLog = openDirLog.substring(openDirLog.length() - 5000);
        }
        try {
            getSharedPreferences("osc_settings", MODE_PRIVATE).edit()
                    .putString("open_dir_log", openDirLog).apply();
        } catch (Throwable ignored) {
        }
        if (openDirLogText != null) {
            openDirLogText.setText(openDirLog);
        }
    }

    private boolean startIfPossible(Intent intent) {
        try {
            startActivity(intent);
            return true;
        } catch (android.content.ActivityNotFoundException e) {
            return false;
        } catch (SecurityException e) {
            return false;
        } catch (Throwable t) {
            return false;
        }
    }

    /** 先指定 DocumentsUI 包试一次，失败由调用方去掉 package 重试。 */
    private boolean startWithDocumentsUi(Intent intent) {
        try {
            Intent i = new Intent(intent);
            i.setPackage("com.android.documentsui");
            startActivity(i);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    /** /storage/emulated/0/OpenStarCloud -> primary:OpenStarCloud；SD -> XXXX-XXXX:OpenStarCloud */
    private String documentId(File root) {
        try {
            String p = root.getAbsolutePath();
            if (p.startsWith("/storage/emulated/0/")) {
                return "primary:" + p.substring("/storage/emulated/0/".length());
            }
            if (p.startsWith("/storage/")) {
                String rest = p.substring("/storage/".length());
                int slash = rest.indexOf('/');
                if (slash > 0) {
                    return rest.substring(0, slash) + ":" + rest.substring(slash + 1);
                }
                return rest + ":";
            }
        } catch (Throwable ignored) {
        }
        return null;
    }

    private void showPathFallback(File root) {
        final String path = root.getAbsolutePath();
        new AlertDialog.Builder(this)
                .setTitle("存储目录")
                .setMessage(I18n.tr(this, "当前设备没有可打开该目录的文件管理器。") + "\n\n" + path)
                .setPositiveButton("复制路径", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        copyPath(path);
                    }
                })
                .setNegativeButton("关闭", null)
                .show();
    }

    private void copyPath(String path) {
        try {
            ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("OpenStarCloud path", path));
                I18n.makeToast(this, "路径已复制", Toast.LENGTH_SHORT).show();
            }
        } catch (Throwable t) {
            I18n.makeToast(this, "复制失败", Toast.LENGTH_SHORT).show();
        }
    }

    private void rescan() {
        I18n.makeToast(this, "正在重新扫描…", Toast.LENGTH_SHORT).show();
        new Thread(new Runnable() {
            @Override
            public void run() {
                final String token = LocalAuth.ensureToken(getApplicationContext());
                final int code;
                if (token == null) {
                    code = -1;
                } else {
                    JSONObject resp = LocalAuth.request(
                            "POST", "/api/admin/storage/load_all", null, token);
                    code = resp == null ? -1 : resp.optInt("code", -1);
                }
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        I18n.makeToast(SettingsActivity.this,
                                code == 200 ? "存储已重新加载" : "重新扫描失败 code=" + code,
                                Toast.LENGTH_LONG).show();
                    }
                });
            }
        }, "osc-rescan").start();
    }

    private void showLogs() {
        String text = BackendService.getLog();
        if (text == null || text.length() < 20) {
            text = readLogTail();
        }
        final TextView body = new TextView(this);
        body.setText(text == null || text.length() == 0 ? "暂无日志" : text);
        body.setTextSize(10);
        body.setTypeface(Typeface.MONOSPACE);
        body.setTextColor(C_TEXT);
        body.setTextIsSelectable(true);
        ScrollView sv = new ScrollView(this);
        sv.addView(body);
        new AlertDialog.Builder(this)
                .setTitle("运行日志")
                .setView(sv)
                .setPositiveButton("关闭", null)
                .show();
    }

    private String readLogTail() {
        File f = new File(InternalDirs.logs(getFilesDir()), "openlist.log");
        FileInputStream in = null;
        try {
            in = new FileInputStream(f);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                bos.write(buf, 0, n);
            }
            String s = new String(bos.toByteArray(), "UTF-8");
            return s.length() > 20000 ? s.substring(s.length() - 20000) : s;
        } catch (Throwable t) {
            return "";
        } finally {
            try {
                if (in != null) in.close();
            } catch (Throwable ignored) {
            }
        }
    }

    private void restartBackend() {
        I18n.makeToast(this, "正在重启后端…", Toast.LENGTH_SHORT).show();
        startService(new Intent(this, BackendService.class).setAction(BackendService.ACTION_STOP));
        ui.postDelayed(new Runnable() {
            @Override
            public void run() {
                Intent i = new Intent(SettingsActivity.this, BackendService.class)
                        .setAction(BackendService.ACTION_START);
                if (Build.VERSION.SDK_INT >= 26) {
                    startForegroundService(i);
                } else {
                    startService(i);
                }
            }
        }, 1000);
    }

    private void addDirectory() {
        if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) {
            pendingInternalPicker = true;
            new AlertDialog.Builder(this)
                    .setTitle("需要全盘访问权限")
                    .setMessage("SAF 选中的 URI 不能直接给 OpenList Local 驱动使用；\n"
                            + "只有授予“所有文件访问”后，才能把真实路径挂载为额外存储。")
                    .setPositiveButton("去授权", new DialogInterface.OnClickListener() {
                        @Override
                        public void onClick(DialogInterface dialog, int which) {
                            openAllFilesSettings();
                        }
                    })
                    .setNegativeButton("取消", null)
                    .show();
            return;
        }
        if (Build.VERSION.SDK_INT >= 23 && Build.VERSION.SDK_INT < 30
                && !PermissionHelper.hasAllFiles(this)) {
            pendingInternalPicker = true;
            PermissionHelper.requestLegacy(this);
            return;
        }
        try {
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), REQ_TREE);
        } catch (Throwable t) {
            I18n.makeToast(this, "系统 SAF 不可用，改用内置浏览器", Toast.LENGTH_LONG).show();
            launchInternalPicker();
        }
    }

    private void launchInternalPicker() {
        Intent i = new Intent(this, LocalBrowserActivity.class)
                .putExtra("select", true)
                .putExtra("path", Storage.publicRoot().getAbsolutePath());
        try {
            startActivityForResult(i, REQ_PICK_DIR);
        } catch (Throwable t) {
            I18n.makeToast(this, "无法打开内置浏览器", Toast.LENGTH_LONG).show();
        }
    }

    private void openAllFilesSettings() {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    Uri.parse("package:" + getPackageName()));
            startActivity(i);
        } catch (Throwable t) {
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
            } catch (Throwable t2) {
                I18n.makeToast(this, "请手动到系统设置授予所有文件访问", Toast.LENGTH_LONG).show();
            }
        }
    }

    private void refreshBatteryStatus() {
        if (batteryStatus == null) {
            return;
        }
        boolean ok = BatteryHelper.isIgnoring(this);
        String ue = getSharedPreferences("osc_settings", MODE_PRIVATE)
                .getString("last_update_error", "");
        if (openDirLogText != null) {
            String text = openDirLog == null ? "" : openDirLog;
            if (ue != null && ue.length() > 0) {
                text = (text.length() == 0 ? "" : text + "\n") + "更新： " + ue;
            }
            String be = getSharedPreferences("osc_settings", MODE_PRIVATE)
                    .getString("last_backend_error", "");
            if (be != null && be.length() > 0) {
                text = (text.length() == 0 ? "" : text + "\n") + "后端： " + be;
            }
            openDirLogText.setText(text.length() == 0 ? "暂无" : text);
        }
        batteryStatus.setText("● " + BatteryHelper.statusText(this));
        batteryStatus.setTextColor(ok ? 0xFF1E9E5A : 0xFFFF6B6B);
    }

    private void refreshUpdateProtocol() {
        if (updateProtocolText == null) {
            return;
        }
        updateProtocolText.setText(I18n.tr(this, "更新服务：") + UpdateChecker.API_URL_HTTPS
                + I18n.tr(this, "\n备用：") + UpdateChecker.API_URL_HTTP
                + "\n兜底：Star 静态清单"
                + "\n最近检查协议：" + UpdateChecker.getLastProtocol());
    }

    private void confirmRestart() {
        new AlertDialog.Builder(this)
                .setTitle("重启后端")
                .setMessage("将停止并重新启动 OpenStarCloud 后端，期间服务短暂不可用。")
                .setPositiveButton("重启", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        restartBackend();
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    /** 选中目录后让用户选挂载点：默认 /（空闲时），否则 /<目录名>。 */
    private void askMountPath(final File dir) {
        final String rawName = dir.getName();
        final String dirName = (rawName == null || rawName.length() == 0 || "0".equals(rawName))
                ? "extra" : rawName.replaceAll("[\\/:*?\"<>|]", "_");
        new Thread(new Runnable() {
            @Override
            public void run() {
                final String token = LocalAuth.ensureToken(getApplicationContext());
                boolean rootUsed = false;
                List<String> used = new ArrayList<String>();
                if (token != null) {
                    JSONObject resp = LocalAuth.request(
                            "GET", "/api/admin/storage/list?page=1&per_page=100", null, token);
                    JSONObject dataObj = resp == null ? null : resp.optJSONObject("data");
                    JSONArray content = dataObj == null ? null : dataObj.optJSONArray("content");
                    if (content != null) {
                        for (int i = 0; i < content.length(); i++) {
                            JSONObject item = content.optJSONObject(i);
                            if (item == null) {
                                continue;
                            }
                            String mp = item.optString("mount_path", "");
                            used.add(mp);
                            if ("/".equals(mp)) {
                                rootUsed = true;
                            }
                        }
                    }
                }
                String sub = "/" + dirName;
                if (used.contains(sub)) {
                    sub = sub + "-" + (System.currentTimeMillis() % 100000);
                }
                final boolean rootFree = !rootUsed && !used.contains("/");
                final String subMount = sub;
                final String tokenFinal = token;
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        List<String> labels = new ArrayList<String>();
                        final List<String> values = new ArrayList<String>();
                        if (rootFree) {
                            labels.add("挂载到根目录 /");
                            values.add("/");
                        }
                        labels.add("挂载到子目录 " + subMount);
                        values.add(subMount);
                        new AlertDialog.Builder(SettingsActivity.this)
                                .setTitle("选择挂载点")
                                .setItems(labels.toArray(new String[0]),
                                        new DialogInterface.OnClickListener() {
                                            @Override
                                            public void onClick(DialogInterface dialog, int which) {
                                                addMount(tokenFinal, values.get(which), dir);
                                            }
                                        })
                                .setNegativeButton("取消", null)
                                .show();
                    }
                });
            }
        }, "osc-mount-options").start();
    }

    private void addMount(final String token, final String mount, final File dir) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                final boolean ok = token != null
                        && StorageBootstrap.addExtraStorage(token, mount, dir, "外接目录");
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        I18n.makeToast(SettingsActivity.this,
                                ok ? "已添加存储 " + mount : "添加存储失败",
                                Toast.LENGTH_LONG).show();
                        refreshAll();
                    }
                });
            }
        }, "osc-add-storage").start();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PermissionHelper.REQ_LEGACY) {
            if (PermissionHelper.legacyGranted(grantResults)) {
                if (pendingInternalPicker) {
                    pendingInternalPicker = false;
                    addDirectory();
                }
            } else {
                I18n.makeToast(this, "未授予存储权限，无法浏览目录", Toast.LENGTH_LONG).show();
            }
        }
    }

    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PICK_DIR) {
            if (resultCode == RESULT_OK && data != null) {
                String path = data.getStringExtra("path");
                if (path != null && path.startsWith("/storage/") && new File(path).isDirectory()) {
                    askMountPath(new File(path));
                }
            }
            return;
        }
        if (requestCode == REQ_TREE && resultCode != RESULT_OK) {
            launchInternalPicker();
            return;
        }
        if (requestCode != REQ_TREE || resultCode != RESULT_OK || data == null || data.getData() == null) {
            return;
        }
        final File dir = treeUriToFile(data.getData());
        if (dir == null) {
            I18n.makeToast(this, "无法从该 URI 得到真实路径", Toast.LENGTH_LONG).show();
            return;
        }
        askMountPath(dir);
    }

    private File treeUriToFile(Uri tree) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(tree);
            String[] parts = docId.split(":", 2);
            String volume = parts[0];
            String rel = parts.length > 1 ? parts[1] : "";
            String base = "primary".equalsIgnoreCase(volume)
                    ? Environment.getExternalStorageDirectory().getAbsolutePath()
                    : "/storage/" + volume;
            return new File(base, rel);
        } catch (Throwable t) {
            return null;
        }
    }

    private Bitmap makeQr(String text) {
        try {
            int size = dp(200);
            com.google.zxing.common.BitMatrix matrix =
                    new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, size, size);
            Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            for (int x = 0; x < size; x++) {
                for (int y = 0; y < size; y++) {
                    bmp.setPixel(x, y, matrix.get(x, y) ? 0xFF000000 : 0xFFFFFFFF);
                }
            }
            return bmp;
        } catch (Throwable t) {
            return null;
        }
    }
}

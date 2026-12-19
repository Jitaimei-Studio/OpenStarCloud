package com.openstarcloud.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;

/**
 * 主界面：http://IP:9178、网络类型、启停、三个复制按钮、默认账号（可折叠/密码打码）。
 */
public class MainActivity extends Activity {

    private static final int REQ_NOTIFICATIONS = 101;
    private static final int REQ_ALL_FILES = 102;
    private static final int REQ_STORAGE = 103;

    private int C_BG, C_CARD, C_CARD2, C_TEXT, C_MUTED, C_ACCENT, C_BTN2;
    private int C_GREEN, C_AMBER, C_RED, C_GRAY;
    private boolean lastDark;
    private boolean lastEnglish;

    private final Handler ui = new Handler(Looper.getMainLooper());

    private View statusDot;
    private TextView statusText;
    private TextView urlText;
    private TextView netText;
    private TextView engineText;
    private TextView pathText;
    private TextView errorText;
    private TextView logText;
    private Button startStopBtn;
    private Button permBtn;
    private ScrollView mainScroll;

    private LinearLayout accountBody;
    private TextView accountToggle;
    private TextView accountPassValue;
    private Button passToggleBtn;
    private boolean accountExpanded = true;
    private boolean passVisible = false;
    private String currentPassword = AdminStore.DEFAULT_PASSWORD;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            refresh();
            ui.postDelayed(this, 1000);
        }
    };

    private void applyTheme() {
        boolean dark = ThemePrefs.isDark(this);
        lastDark = dark;
        C_BG = dark ? 0xFF0B0F16 : 0xFFF5F7FB;
        C_CARD = dark ? 0xFF141B26 : 0xFFFFFFFF;
        C_CARD2 = dark ? 0xFF101722 : 0xFFEEF2F8;
        C_TEXT = dark ? 0xFFE8EEF7 : 0xFF18202B;
        C_MUTED = dark ? 0xFF8B9BB0 : 0xFF5E6C7E;
        C_BTN2 = dark ? 0xFF243044 : 0xFFE1E8F2;
        C_ACCENT = 0xFF2F6BFF;
        C_GREEN = 0xFF1E9E5A;
        C_AMBER = 0xFFB77900;
        C_RED = 0xFFD64545;
        C_GRAY = dark ? 0xFF5A6A80 : 0xFFA0AABB;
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

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyTheme();
        lastEnglish = LanguagePrefs.isEnglish(this);
        setContentView(buildUi());

        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFICATIONS);
            }
        }

        if (!AdminStore.isHintShown(this)) {
            AdminStore.markHintShown(this);
            ui.postDelayed(new Runnable() {
                @Override
                public void run() {
                    I18n.makeToast(MainActivity.this,
                            "默认账号 admin / 123，可在管理后台修改", Toast.LENGTH_LONG).show();
                }
            }, 600);
        }

        if (savedInstanceState == null) {
            ensurePermissionsAndStart();
            BatteryHelper.promptOnce(this);
        }

        // 检查更新：启动时（24 小时内最多自动提示一次）+ 每 24 小时定时检查
        UpdateChecker.scheduleDailyCheck(getApplicationContext());
        UpdateChecker.autoCheckOnLaunch(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        UpdateChecker.onResume(this);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (ThemePrefs.isDark(this) != lastDark
                || LanguagePrefs.isEnglish(this) != lastEnglish) {
            recreate();
            return;
        }
        ui.removeCallbacks(tick);
        ui.post(tick);
        // 上次下载完成但还没安装：回到前台再提示一次
        UpdateChecker.promptPendingInstall(this);
    }

    @Override
    protected void onPause() {
        ui.removeCallbacks(tick);
        super.onPause();
    }

    // ---------------- UI ----------------

    private int dp(float v) {
        return (int) (v * getResources().getDisplayMetrics().density + 0.5f);
    }

    private View buildUi() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(C_BG);
        mainScroll = scroll;
        scroll.setFillViewport(true);
        scroll.setOverScrollMode(View.OVER_SCROLL_NEVER);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(20), dp(28), dp(20), dp(28));
        scroll.addView(root);

        LinearLayout titleRow = new LinearLayout(this);
        titleRow.setOrientation(LinearLayout.HORIZONTAL);
        titleRow.setGravity(Gravity.CENTER_VERTICAL);
        titleRow.addView(tv("OpenStarCloud", 28, C_TEXT, true),
                new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        TextView gear = tv("⚙", 24, C_MUTED, false);
        gear.setPadding(dp(10), dp(4), dp(4), dp(8));
        gear.setContentDescription("设置");
        gear.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                startActivity(new Intent(MainActivity.this, SettingsActivity.class));
            }
        });
        titleRow.addView(gear);
        root.addView(titleRow);
        LinearLayout.LayoutParams slp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        slp.topMargin = dp(4);
        root.addView(tv("手机上的 OpenList 文件服务", 13, C_MUTED, false), slp);

        // ---- 状态卡片（IP / 网络 / 引擎）----
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(18), dp(18), dp(18), dp(18));
        card.setBackground(rounded(C_CARD, 16));
        LinearLayout.LayoutParams clp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        clp.topMargin = dp(22);
        root.addView(card, clp);

        LinearLayout statusRow = new LinearLayout(this);
        statusRow.setOrientation(LinearLayout.HORIZONTAL);
        statusRow.setGravity(Gravity.CENTER_VERTICAL);

        statusDot = new View(this);
        LinearLayout.LayoutParams dlp = lp(dp(10), dp(10));
        dlp.rightMargin = dp(8);
        statusRow.addView(statusDot, dlp);

        statusText = tv("已停止", 14, C_MUTED, true);
        statusRow.addView(statusText);
        card.addView(statusRow);

        urlText = tv("请先连接网络", 26, C_TEXT, true);
        urlText.setTypeface(Typeface.MONOSPACE);
        urlText.setTextIsSelectable(true);
        LinearLayout.LayoutParams ulp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        ulp.topMargin = dp(14);
        card.addView(urlText, ulp);

        netText = tv("网络：请先连接网络", 13, C_MUTED, false);
        LinearLayout.LayoutParams nlp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        nlp.topMargin = dp(8);
        card.addView(netText, nlp);

        engineText = tv("引擎：系统 WebView", 12, C_MUTED, false);
        LinearLayout.LayoutParams elp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        elp.topMargin = dp(4);
        card.addView(engineText, elp);

        errorText = tv("", 12, C_RED, false);
        errorText.setVisibility(View.GONE);
        LinearLayout.LayoutParams xlp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        xlp.topMargin = dp(10);
        card.addView(errorText, xlp);

        // ---- 第一排：启动/停止 + 打开界面 ----
        LinearLayout btnRow1 = new LinearLayout(this);
        btnRow1.setOrientation(LinearLayout.HORIZONTAL);
        btnRow1.setWeightSum(2f);
        LinearLayout.LayoutParams blp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        blp.topMargin = dp(18);
        root.addView(btnRow1, blp);

        startStopBtn = button("启动服务", C_ACCENT, 14);
        LinearLayout.LayoutParams b1 = new LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        b1.rightMargin = dp(6);
        btnRow1.addView(startStopBtn, b1);
        startStopBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                toggleService();
            }
        });

        Button openBtn = button("打开界面", C_BTN2, 14);
        LinearLayout.LayoutParams b2 = new LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        b2.leftMargin = dp(6);
        btnRow1.addView(openBtn, b2);
        openBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openWebUi();
            }
        });

        // ---- 第二排：三个小按钮（复制地址 / 复制账号 / 复制密码）----
        LinearLayout copyRow = new LinearLayout(this);
        copyRow.setOrientation(LinearLayout.HORIZONTAL);
        copyRow.setWeightSum(3f);
        LinearLayout.LayoutParams crlp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        crlp.topMargin = dp(10);
        root.addView(copyRow, crlp);

        Button copyAddr = smallButton("复制地址");
        LinearLayout.LayoutParams ca = new LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        ca.rightMargin = dp(4);
        copyRow.addView(copyAddr, ca);
        copyAddr.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                copyUrl();
            }
        });

        Button copyAccount = smallButton("复制账号");
        LinearLayout.LayoutParams cu = new LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        cu.leftMargin = dp(4);
        cu.rightMargin = dp(4);
        copyRow.addView(copyAccount, cu);
        copyAccount.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                copyText("账号", AdminStore.getUsername(MainActivity.this));
            }
        });

        Button copyPassword = smallButton("复制密码");
        LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        cp.leftMargin = dp(4);
        copyRow.addView(copyPassword, cp);
        copyPassword.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                copyText("密码", AdminStore.getPassword(MainActivity.this));
            }
        });

        // 存储权限按钮（需要时显示，占满一行，避免挤压其他按钮）
        permBtn = button("授予存储权限", C_BTN2, 13);
        LinearLayout.LayoutParams plpBtn = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        plpBtn.topMargin = dp(10);
        root.addView(permBtn, plpBtn);
        permBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                requestAllFiles();
            }
        });

        // ---- 默认账号卡片（可折叠，放在按钮之后，不遮挡 IP 和启动按钮）----
        LinearLayout accountCard = new LinearLayout(this);
        accountCard.setOrientation(LinearLayout.VERTICAL);
        accountCard.setPadding(dp(16), dp(12), dp(16), dp(12));
        accountCard.setBackground(rounded(C_CARD, 14));
        LinearLayout.LayoutParams aclp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        aclp.topMargin = dp(14);
        root.addView(accountCard, aclp);

        LinearLayout accountHeader = new LinearLayout(this);
        accountHeader.setOrientation(LinearLayout.HORIZONTAL);
        accountHeader.setGravity(Gravity.CENTER_VERTICAL);
        final TextView accountTitle = tv("默认账号", 13, C_TEXT, true);
        LinearLayout.LayoutParams atl = new LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        accountHeader.addView(accountTitle, atl);
        accountToggle = tv("收起", 12, C_MUTED, false);
        accountHeader.addView(accountToggle);
        accountCard.addView(accountHeader);

        accountBody = new LinearLayout(this);
        accountBody.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams abl = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        abl.topMargin = dp(10);
        accountCard.addView(accountBody, abl);

        accountBody.addView(accountRow("用户名", tv(AdminStore.DEFAULT_USERNAME, 16, C_TEXT, true), null, null));

        accountPassValue = tv(mask(AdminStore.DEFAULT_PASSWORD), 16, C_TEXT, true);
        passToggleBtn = smallButton("显示");
        accountBody.addView(accountRow("密码", accountPassValue, passToggleBtn, null));
        passToggleBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                passVisible = !passVisible;
                updatePasswordView();
            }
        });

        TextView hint = tv("改密入口：管理后台 → 个人资料。此处显示会自动跟随新密码。", 11, C_MUTED, false);
        LinearLayout.LayoutParams hlp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        hlp.topMargin = dp(8);
        accountBody.addView(hint, hlp);

        View.OnClickListener toggle = new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                accountExpanded = !accountExpanded;
                accountBody.setVisibility(accountExpanded ? View.VISIBLE : View.GONE);
                safeSetText(accountToggle, I18n.tr(MainActivity.this, accountExpanded ? "收起" : "展开"));
            }
        };
        accountHeader.setOnClickListener(toggle);

        pathText = tv("", 11, C_MUTED, false);
        LinearLayout.LayoutParams plp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        plp.topMargin = dp(16);
        root.addView(pathText, plp);

        // ---- 日志 ----
        LinearLayout logCard = new LinearLayout(this);
        logCard.setOrientation(LinearLayout.VERTICAL);
        logCard.setPadding(dp(14), dp(12), dp(14), dp(12));
        GradientDrawable logBg = rounded(C_CARD, 12);
        logBg.setStroke(dp(1), C_CARD2);
        logCard.setBackground(logBg);
        LinearLayout.LayoutParams llp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        llp.topMargin = dp(14);
        root.addView(logCard, llp);

        logCard.addView(tv("运行日志", 12, C_MUTED, true));
        logText = tv("", 11, C_TEXT, false);
        logText.setTypeface(Typeface.MONOSPACE);
        logText.setTextIsSelectable(false);
        logText.setFocusable(false);
        logText.setFocusableInTouchMode(false);
        logText.setMaxLines(18);
        LinearLayout.LayoutParams tlp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        tlp.topMargin = dp(6);
        logCard.addView(logText, tlp);

        return scroll;
    }

    private LinearLayout accountRow(String label, TextView value, Button extra1, Button extra2) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams rlp = lp(LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        rlp.topMargin = dp(6);
        row.setLayoutParams(rlp);

        TextView l = tv(label, 12, C_MUTED, false);
        LinearLayout.LayoutParams llp = lp(dp(52), LinearLayout.LayoutParams.WRAP_CONTENT);
        row.addView(l, llp);

        if (value != null) {
            value.setTypeface(Typeface.MONOSPACE);
            value.setTextIsSelectable(true);
            value.setSingleLine(true);
            LinearLayout.LayoutParams vlp = new LinearLayout.LayoutParams(0,
                    LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
            row.addView(value, vlp);
        }
        if (extra1 != null) {
            LinearLayout.LayoutParams x1 = lp(LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT);
            x1.leftMargin = dp(6);
            row.addView(extra1, x1);
        }
        if (extra2 != null) {
            LinearLayout.LayoutParams x2 = lp(LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT);
            x2.leftMargin = dp(6);
            row.addView(extra2, x2);
        }
        return row;
    }

    /** 所有秒级文字刷新统一走这里，setText 后恢复外层 ScrollView 位置。 */
    private void safeSetText(TextView v, CharSequence text) {
        if (v == null) return;
        int y = mainScroll == null ? 0 : mainScroll.getScrollY();
        boolean bottom = isMainAtBottom();
        v.setText(text);
        restoreMainScroll(y, bottom);
    }

    private void updateLogText(String log) {
        if (log == null) return;
        String current = logText.getText().toString();
        boolean bottom = isMainAtBottom();
        int y = mainScroll == null ? 0 : mainScroll.getScrollY();
        if (current.length() > 0 && log.startsWith(current) && log.length() > current.length()) {
            logText.append(log.substring(current.length()));
        } else if (!log.equals(current)) {
            logText.setText(log);
        } else {
            return;
        }
        restoreMainScroll(y, bottom);
    }

    private boolean isMainAtBottom() {
        if (mainScroll == null || mainScroll.getChildCount() == 0) return false;
        View child = mainScroll.getChildAt(0);
        return mainScroll.getScrollY() >= child.getHeight() - mainScroll.getHeight() - dp(8);
    }

    private void restoreMainScroll(final int y, final boolean bottom) {
        if (mainScroll == null) return;
        mainScroll.post(new Runnable() {
            @Override
            public void run() {
                if (mainScroll.isPressed()) return;
                if (bottom) {
                    mainScroll.fullScroll(View.FOCUS_DOWN);
                } else {
                    mainScroll.scrollTo(0, y);
                }
            }
        });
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

    private Button button(String text, int color, float sp) {
        Button b = new Button(this);
        b.setText(I18n.tr(this, text));
        b.setAllCaps(false);
        b.setTextSize(sp);
        b.setTextColor(buttonTextColors(color));
        b.setBackgroundTintList(buttonBackgroundColors(color));
        return b;
    }

    private int contrastText(int bg) {
        int r = (bg >> 16) & 0xFF;
        int g = (bg >> 8) & 0xFF;
        int b = bg & 0xFF;
        double lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0;
        return lum > 0.55 ? 0xFF1A1A1A : 0xFFFFFFFF;
    }

    private android.content.res.ColorStateList buttonTextColors(int bg) {
        int normal = contrastText(bg);
        int disabled = C_MUTED;
        return new android.content.res.ColorStateList(
                new int[][]{new int[]{-android.R.attr.state_enabled}, new int[]{}},
                new int[]{disabled, normal});
    }

    private android.content.res.ColorStateList buttonBackgroundColors(int bg) {
        int disabled = C_BTN2;
        return new android.content.res.ColorStateList(
                new int[][]{new int[]{-android.R.attr.state_enabled}, new int[]{}},
                new int[]{disabled, bg});
    }

    private Button smallButton(String text) {
        Button b = button(text, C_BTN2, 12);
        b.setMinHeight(dp(36));
        b.setMinimumHeight(dp(36));
        b.setPadding(dp(6), 0, dp(6), 0);
        return b;
    }

    private LinearLayout.LayoutParams lp(int w, int h) {
        return new LinearLayout.LayoutParams(w, h);
    }

    private GradientDrawable rounded(int color, float radius) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(radius));
        return g;
    }

    private GradientDrawable circle(int color) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(color);
        return g;
    }

    private String mask(String password) {
        if (password == null || password.length() == 0) {
            return "未设置";
        }
        return "••••••";
    }

    private void updatePasswordView() {
        String pwd = AdminStore.getPassword(this);
        currentPassword = pwd;
        safeSetText(accountPassValue, passVisible ? pwd : mask(pwd));
        safeSetText(passToggleBtn, I18n.tr(MainActivity.this, passVisible ? "隐藏" : "显示"));
    }

    // ---------------- 状态刷新 ----------------

    private void refresh() {
        int state = BackendService.getState();
        String ip = NetUtils.getLanIp();
        String url = ip == null ? null : "http://" + ip + ":" + BackendService.PORT;

        int dotColor;
        String statusLabel;
        if (state == BackendService.STATE_RUNNING) {
            dotColor = C_GREEN;
            statusLabel = "运行中";
        } else if (state == BackendService.STATE_STARTING) {
            dotColor = C_AMBER;
            statusLabel = "正在启动…";
        } else if (state == BackendService.STATE_ERROR) {
            dotColor = C_RED;
            statusLabel = "启动失败";
        } else {
            dotColor = C_GRAY;
            statusLabel = "已停止";
        }
        statusDot.setBackground(circle(dotColor));
        safeSetText(statusText, I18n.tr(this, statusLabel));
        statusText.setTextColor(state == BackendService.STATE_RUNNING ? C_GREEN : C_MUTED);

        safeSetText(urlText, url != null ? url : I18n.tr(this, "请先连接网络"));
        urlText.setTextColor(url != null ? C_TEXT : C_MUTED);
        safeSetText(netText, I18n.tr(this, "网络：") + NetUtils.describe());
        safeSetText(engineText, I18n.tr(this, "引擎：") + EngineInfo.describe(this));

        String root = BackendService.getRootPath();
        if (root == null || root.length() == 0) {
            root = Storage.publicRoot().getAbsolutePath();
        }
        String storageTip = Storage.hasAllFilesAccess()
                ? root : root + "（未授予所有文件访问权限）";
        String dataPath = BackendService.getDataPath();
        if (dataPath == null || dataPath.length() == 0) {
            dataPath = InternalDirs.data(getFilesDir()).getAbsolutePath();
        }
        safeSetText(pathText, I18n.tr(this, "用户目录：") + storageTip
                + I18n.tr(this, "\n内部数据：") + dataPath
                + "\n端口：" + BackendService.PORT + " · 同一局域网设备用浏览器访问上方地址");

        if (state == BackendService.STATE_ERROR) {
            String msg = BackendService.getMessage();
            if (msg != null && msg.length() > 0) {
                safeSetText(errorText, msg.length() > 300 ? msg.substring(0, 300) + "…" : msg);
                errorText.setVisibility(View.VISIBLE);
            }
        } else {
            errorText.setVisibility(View.GONE);
        }

        boolean running = state == BackendService.STATE_RUNNING || state == BackendService.STATE_STARTING;
        safeSetText(startStopBtn, I18n.tr(this, running ? "停止服务" : "启动服务"));
        startStopBtn.setBackgroundTintList(android.content.res.ColorStateList.valueOf(
                running ? 0xFF9B2C2C : C_ACCENT));

        boolean needPerm = Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager();
        permBtn.setVisibility(needPerm ? View.VISIBLE : View.GONE);

        // 账号信息跟随实际密码变化（后端改密后会写镜像文件）
        updatePasswordView();

        String log = BackendService.getLog();
        if (log.length() > 4000) {
            log = log.substring(log.length() - 4000);
        }
        updateLogText(log);
    }

    // ---------------- 操作 ----------------

    private void toggleService() {
        int state = BackendService.getState();
        if (state == BackendService.STATE_RUNNING || state == BackendService.STATE_STARTING) {
            Intent i = new Intent(this, BackendService.class).setAction(BackendService.ACTION_STOP);
            startService(i);
        } else {
            startServiceAction();
        }
    }

    private void startServiceAction() {
        BackendService.setUserStopped(false);
        Intent i = new Intent(this, BackendService.class).setAction(BackendService.ACTION_START);
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                startForegroundService(i);
            } else {
                startService(i);
            }
            ui.postDelayed(tick, 300);
        } catch (Throwable t) {
            I18n.makeToast(this, "启动服务失败：" + t, Toast.LENGTH_LONG).show();
        }
    }

    private void copyUrl() {
        String text = urlText.getText().toString();
        if (text == null || !text.startsWith("http")) {
            I18n.makeToast(this, "暂无可用地址，请先连接网络", Toast.LENGTH_SHORT).show();
            return;
        }
        copyText("地址", text);
    }

    private void copyText(String label, String value) {
        if (value == null || value.length() == 0) {
            I18n.makeToast(this, "没有可复制的" + label, Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("OpenStarCloud " + label, value));
                I18n.makeToast(this, "已复制" + label, Toast.LENGTH_SHORT).show();
            }
        } catch (Throwable t) {
            I18n.makeToast(this, "复制失败：" + t, Toast.LENGTH_SHORT).show();
        }
    }

    private void openWebUi() {
        if (!BackendService.isRunning()) {
            I18n.makeToast(this, "请先启动服务", Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            startActivity(new Intent(this, WebUiActivity.class));
        } catch (Throwable t) {
            I18n.makeToast(this, "打开失败：" + t, Toast.LENGTH_LONG).show();
        }
    }

    private void ensurePermissionsAndStart() {
        if (PermissionHelper.needsLegacy(this)) {
            // Android 6–10：每次启动检查 READ/WRITE，缺失就请求
            PermissionHelper.requestLegacy(this);
            return;
        }
        startServiceAction();
        if (!PermissionHelper.hasAllFiles(this)) {
            I18n.makeToast(this,
                    "未授予所有文件访问，暂用应用专属目录（可在设置页授权）", Toast.LENGTH_LONG).show();
        }
    }

    /** 授权全盘后：若新目录与当前不同，切换存储（旧 / 禁用）再重启后端。 */
    private void applyAllFilesRootAndRestart() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                final File newRoot = StoragePrefs.resolveRoot(MainActivity.this);
                String token = LocalAuth.ensureToken(getApplicationContext());
                if (token != null && newRoot != null) {
                    String old = BackendService.getRootPath();
                    if (old == null || !old.equals(newRoot.getAbsolutePath())) {
                        StorageBootstrap.switchRoot(MainActivity.this, token, newRoot);
                        BackendService.setRootPath(newRoot.getAbsolutePath());
                    }
                }
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        restartBackendToApply();
                    }
                });
            }
        }, "osc-allfiles").start();
    }

    private void restartBackendToApply() {
        startService(new Intent(this, BackendService.class).setAction(BackendService.ACTION_STOP));
        ui.postDelayed(new Runnable() {
            @Override
            public void run() {
                startServiceAction();
            }
        }, 1000);
    }

    private void requestAllFiles() {
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                        Uri.parse("package:" + getPackageName()));
                startActivityForResult(i, REQ_ALL_FILES);
                return;
            } catch (Throwable ignored) {
            }
            try {
                startActivityForResult(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION),
                        REQ_ALL_FILES);
                return;
            } catch (Throwable ignored) {
            }
            I18n.makeToast(this, "无法打开权限设置，请手动到系统设置中授予", Toast.LENGTH_LONG).show();
        } else if (Build.VERSION.SDK_INT >= 23) {
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_ALL_FILES) {
            if (PermissionHelper.hasAllFiles(this)) {
                I18n.makeToast(this, "已获得全盘权限，正在应用新存储目录", Toast.LENGTH_LONG).show();
                applyAllFilesRootAndRestart();
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PermissionHelper.REQ_LEGACY) {
            if (PermissionHelper.legacyGranted(grantResults)) {
                I18n.makeToast(this, "存储权限已授予", Toast.LENGTH_SHORT).show();
            } else {
                I18n.makeToast(this, "未授予存储权限，将使用应用专属目录", Toast.LENGTH_LONG).show();
            }
            startServiceAction();
        } else if (requestCode == REQ_STORAGE) {
            startServiceAction();
        }
    }
}

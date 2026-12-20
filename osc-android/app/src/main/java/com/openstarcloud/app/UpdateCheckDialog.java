package com.openstarcloud.app;

import android.app.Activity;
import android.app.Dialog;
import android.content.DialogInterface;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.InputStream;
import java.util.List;
import java.util.Locale;

/**
 * 手动检查更新窗口：同一窗口先播帧序列动画，结果出来后切换为结果界面。
 *
 * 0.4.33 用 WebView + HTML5 video 在 Android 5.0（Chromium 37）上本地资源播不出来；
 * 现改为 Legacy 同思路：assets/update_anim/frame_001.jpg ... frame_081.jpg，
 * Handler 每 100ms 换一张 ImageView 位图；结果先到时改成 25ms/帧加速播完再切结果。
 * 静音天然满足（没有音频）；最后一帧由帧序列结束自然定格；解码失败显示文字降级。
 */
public final class UpdateCheckDialog implements UpdateChecker.CheckListener {

    private static final int FRAME_COUNT = 81;
    private static final long FRAME_INTERVAL_MS = 100L;
    private static final long FRAME_INTERVAL_FAST_MS = 25L;
    private static final long CHECK_TIMEOUT_MS = 30000L;

    private final Activity act;
    private final Runnable onDone;
    private final Dialog dialog;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final int cardWidth;
    private final int cCard, cCard2, cText, cMuted, cAccent, cBtn2, cBtnText, cBorder, cGreen, cRed;

    private ImageView frameView;
    private TextView fallbackView;
    private Bitmap currentFrame;
    private View checkPanel;
    private View resultPanel;
    private View actions;
    private TextView statusView;
    private TextView versionView;
    private TextView metaView;
    private TextView notesView;
    private Button laterButton;
    private Button installButton;

    private UpdateChecker.Info pendingInfo;
    private String pendingError;
    private UpdateChecker.Info info;
    private int nextFrameIndex;
    private long frameIntervalMs = FRAME_INTERVAL_MS;
    private boolean closed;
    private boolean animationEnded;
    private boolean resultReady;
    private boolean resultShown;
    private boolean doneNotified;

    private final Runnable checkTimeoutTask = new Runnable() {
        @Override
        public void run() {
            if (closed || resultReady || resultShown) {
                return;
            }
            Toast.makeText(act, I18n.tr(act,
                    "检查更新超时，请稍后重试。",
                    "Update check timed out. Please try again later."), Toast.LENGTH_LONG).show();
            try {
                dialog.dismiss();
            } catch (Throwable ignored) {
            }
        }
    };

    private final Runnable frameTask = new Runnable() {
        @Override
        public void run() {
            showNextFrame();
        }
    };

    private UpdateCheckDialog(final Activity act, final Runnable onDone) {
        this.act = act;
        this.onDone = onDone;
        boolean dark = ThemePrefs.isDark(act);
        cCard = dark ? 0xFF141B26 : 0xFFFFFFFF;
        cCard2 = dark ? 0xFF101722 : 0xFFEEF2F8;
        cText = dark ? 0xFFE8EEF7 : 0xFF18202B;
        cMuted = dark ? 0xFF8B9BB0 : 0xFF5E6C7E;
        cAccent = 0xFF2F6BFF;
        cBtn2 = dark ? 0xFF243044 : 0xFFE1E8F2;
        cBtnText = dark ? 0xFFE8EEF7 : 0xFF18202B;
        cBorder = dark ? 0xFF243044 : 0xFFDCE4EF;
        cGreen = dark ? 0xFF4ADE80 : 0xFF1E9E5A;
        cRed = dark ? 0xFFFF8A8A : 0xFFD9363E;

        DisplayMetrics dm = act.getResources().getDisplayMetrics();
        int screenW = dm.widthPixels;
        int screenH = dm.heightPixels;
        cardWidth = Math.max(dp(220), Math.min(dp(380), screenW - dp(24)));
        int mediaSide = Math.min(dp(300), Math.min(cardWidth - dp(40), screenH - dp(140)));
        mediaSide = Math.max(dp(120), mediaSide);
        int notesHeight = Math.max(dp(60), Math.min(dp(170), screenH - dp(300)));

        dialog = new Dialog(act);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setCancelable(true);
        dialog.setCanceledOnTouchOutside(false);

        LinearLayout card = new LinearLayout(act);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(20), dp(14), dp(20), dp(16));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(cCard);
        bg.setCornerRadius(dp(14));
        bg.setStroke(dp(1), cBorder);
        card.setBackground(bg);

        LinearLayout header = new LinearLayout(act);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(0, 0, 0, dp(4));
        TextView title = text(I18n.tr(act, "检查更新", "Check for updates"), 20, cText, true);
        title.setSingleLine(true);
        header.addView(title, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView close = text("×", 22, cMuted, false);
        close.setGravity(Gravity.CENTER);
        close.setContentDescription(I18n.tr(act, "关闭", "Close"));
        close.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        });
        header.addView(close, new LinearLayout.LayoutParams(dp(44), dp(44)));
        card.addView(header, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        checkPanel = buildCheckingPanel(act, mediaSide);
        card.addView(checkPanel, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        resultPanel = buildResultPanel(act, notesHeight);
        resultPanel.setVisibility(View.GONE);
        card.addView(resultPanel, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        actions = buildActions();
        actions.setVisibility(View.GONE);
        LinearLayout.LayoutParams actionLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        actionLp.topMargin = dp(14);
        card.addView(actions, actionLp);

        dialog.setContentView(card);
        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(0x00000000));
            window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            window.setGravity(Gravity.CENTER);
            window.setLayout(cardWidth, ViewGroup.LayoutParams.WRAP_CONTENT);
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.dimAmount = 0.55f;
            window.setAttributes(lp);
        }
        dialog.setOnDismissListener(new DialogInterface.OnDismissListener() {
            @Override
            public void onDismiss(DialogInterface d) {
                closed = true;
                cleanup();
            }
        });
    }

    /** 立即弹出动画窗口并开始检查。创建失败返回 false，由调用方走旧 AlertDialog 兜底。 */
    public static boolean show(Activity act, Runnable onDone) {
        if (act == null || act.isFinishing()) {
            return false;
        }
        UpdateCheckDialog d = null;
        try {
            d = new UpdateCheckDialog(act, onDone);
            d.dialog.show();
            d.resizeToContent();
            d.startCheck();
            return true;
        } catch (Throwable t) {
            if (d != null) {
                try {
                    d.dialog.dismiss();
                } catch (Throwable ignored) {
                }
            }
            return false;
        }
    }

    private void startCheck() {
        ui.removeCallbacks(checkTimeoutTask);
        ui.postDelayed(checkTimeoutTask, CHECK_TIMEOUT_MS);
        startAnimation();
        UpdateChecker.checkManualForDialog(act, this);
    }

    private void startAnimation() {
        nextFrameIndex = 0;
        frameIntervalMs = FRAME_INTERVAL_MS;
        showNextFrame();
    }

    private void showNextFrame() {
        ui.removeCallbacks(frameTask);
        if (closed || resultShown || animationEnded) {
            return;
        }
        if (nextFrameIndex >= FRAME_COUNT) {
            handleAnimationEnded();
            return;
        }
        Bitmap frame = decodeFrame(nextFrameIndex + 1);
        if (frame == null) {
            handleAnimationDecodeFailure();
            return;
        }
        Bitmap old = currentFrame;
        currentFrame = frame;
        if (frameView != null) {
            frameView.setVisibility(View.VISIBLE);
            frameView.setImageBitmap(frame);
        }
        if (old != null && old != frame) {
            try {
                old.recycle();
            } catch (Throwable ignored) {
            }
        }
        nextFrameIndex++;
        ui.postDelayed(frameTask, frameIntervalMs);
    }

    private Bitmap decodeFrame(int number) {
        InputStream in = null;
        try {
            String name = String.format(Locale.US, "update_anim/frame_%03d.jpg", number);
            in = act.getAssets().open(name);
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inPreferredConfig = Bitmap.Config.RGB_565;
            opts.inDither = false;
            return BitmapFactory.decodeStream(in, null, opts);
        } catch (Throwable t) {
            return null;
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (Throwable ignored) {
                }
            }
        }
    }

    private View buildCheckingPanel(Activity ctx, int side) {
        LinearLayout panel = new LinearLayout(ctx);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER_HORIZONTAL);

        FrameLayout host = new FrameLayout(ctx);
        host.setBackgroundColor(0xFF000000);

        frameView = new ImageView(ctx);
        frameView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        frameView.setBackgroundColor(0xFF000000);
        host.addView(frameView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        fallbackView = text(I18n.tr(ctx, "正在检查更新…", "Checking for updates…"), 16, cText, true);
        fallbackView.setGravity(Gravity.CENTER);
        fallbackView.setVisibility(View.GONE);
        host.addView(fallbackView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        panel.addView(host, new LinearLayout.LayoutParams(side, side));

        TextView caption = text(I18n.tr(ctx, "正在检查更新…", "Checking for updates…"), 14, cText, true);
        caption.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(10);
        panel.addView(caption, lp);
        return panel;
    }

    private View buildResultPanel(Activity ctx, int notesHeight) {
        LinearLayout panel = new LinearLayout(ctx);
        panel.setOrientation(LinearLayout.VERTICAL);

        statusView = text("", 12, cMuted, false);
        panel.addView(statusView);

        versionView = text("", 24, cText, true);
        LinearLayout.LayoutParams vlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        vlp.topMargin = dp(6);
        panel.addView(versionView, vlp);

        metaView = text("", 11.5f, cMuted, false);
        metaView.setLineSpacing(0, 1.1f);
        LinearLayout.LayoutParams mlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        mlp.topMargin = dp(10);
        panel.addView(metaView, mlp);

        TextView notesTitle = text(I18n.tr(ctx, "更新说明", "Release notes"), 13, cText, true);
        LinearLayout.LayoutParams ntlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        ntlp.topMargin = dp(16);
        ntlp.bottomMargin = dp(8);
        panel.addView(notesTitle, ntlp);

        ScrollView scroll = new ScrollView(ctx);
        GradientDrawable sbg = new GradientDrawable();
        sbg.setColor(cCard2);
        sbg.setCornerRadius(dp(8));
        scroll.setBackground(sbg);
        scroll.setPadding(dp(10), dp(8), dp(8), dp(8));
        notesView = text("", 12, cText, false);
        notesView.setLineSpacing(0, 1.15f);
        scroll.addView(notesView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        panel.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, notesHeight));
        return panel;
    }

    private View buildActions() {
        LinearLayout row = new LinearLayout(act);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);

        laterButton = makeButton(I18n.tr(act, "稍后", "Later"), cBtn2, cBtnText);
        laterButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        });
        LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        llp.rightMargin = dp(8);
        row.addView(laterButton, llp);

        installButton = makeButton(I18n.tr(act, "下载并安装", "Download & install"), cAccent, 0xFFFFFFFF);
        installButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (info == null || !info.isNewerThanInstalled()) {
                    return;
                }
                installButton.setEnabled(false);
                dialog.dismiss();
                UpdateChecker.startDownloadFromDialog(act, info);
            }
        });
        row.addView(installButton, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1.35f));
        return row;
    }

    private Button makeButton(String label, int bg, int fg) {
        Button b = new Button(act);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(14);
        b.setTextColor(fg);
        GradientDrawable g = new GradientDrawable();
        g.setColor(bg);
        g.setCornerRadius(dp(9));
        b.setBackground(g);
        b.setPadding(dp(10), dp(8), dp(10), dp(8));
        b.setMinWidth(0);
        b.setMinimumWidth(0);
        b.setMinHeight(0);
        b.setMinimumHeight(0);
        return b;
    }

    private TextView text(String value, float sp, int color, boolean bold) {
        TextView v = new TextView(act);
        v.setText(value);
        v.setTextSize(sp);
        v.setTextColor(color);
        if (bold) {
            v.setTypeface(Typeface.DEFAULT_BOLD);
        }
        return v;
    }

    private void handleAnimationEnded() {
        if (closed || animationEnded || resultShown) {
            return;
        }
        animationEnded = true;
        ui.removeCallbacks(frameTask);
        if (resultReady) {
            showResultNow();
        }
    }

    private void handleAnimationDecodeFailure() {
        if (closed || animationEnded || resultShown) {
            return;
        }
        animationEnded = true;
        ui.removeCallbacks(frameTask);
        if (frameView != null) {
            frameView.setImageDrawable(null);
            frameView.setVisibility(View.GONE);
        }
        releaseCurrentFrame();
        if (fallbackView != null) {
            fallbackView.setVisibility(View.VISIBLE);
        }
        if (resultReady) {
            showResultNow();
        }
    }

    private void releaseCurrentFrame() {
        if (frameView != null) {
            frameView.setImageDrawable(null);
        }
        Bitmap b = currentFrame;
        currentFrame = null;
        if (b != null) {
            try {
                b.recycle();
            } catch (Throwable ignored) {
            }
        }
    }

    private void cleanup() {
        ui.removeCallbacks(checkTimeoutTask);
        ui.removeCallbacks(frameTask);
        releaseCurrentFrame();
    }

    @Override
    public void onCheckFinished(UpdateChecker.Info checked, String error) {
        if (closed) {
            notifyDone();
            return;
        }
        if (!isActivityAlive()) {
            try {
                dialog.dismiss();
            } catch (Throwable ignored) {
            }
            notifyDone();
            return;
        }
        if (resultReady) {
            notifyDone();
            return;
        }
        pendingInfo = checked;
        pendingError = error;
        resultReady = true;
        ui.removeCallbacks(checkTimeoutTask);
        notifyDone();
        if (animationEnded) {
            showResultNow();
        } else {
            frameIntervalMs = FRAME_INTERVAL_FAST_MS;
            ui.removeCallbacks(frameTask);
            ui.postDelayed(frameTask, FRAME_INTERVAL_FAST_MS);
        }
    }

    private void notifyDone() {
        if (onDone != null && !doneNotified) {
            doneNotified = true;
            onDone.run();
        }
    }

    private boolean isActivityAlive() {
        if (act == null || act.isFinishing()) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= 17 && act.isDestroyed()) {
            return false;
        }
        return true;
    }

    private void showResultNow() {
        if (closed || resultShown || !resultReady || !animationEnded) {
            return;
        }
        resultShown = true;
        ui.removeCallbacks(checkTimeoutTask);
        ui.removeCallbacks(frameTask);
        releaseCurrentFrame();
        checkPanel.setVisibility(View.GONE);
        resultPanel.setVisibility(View.VISIBLE);
        actions.setVisibility(View.VISIBLE);
        info = pendingInfo;

        if (pendingInfo == null) {
            statusView.setText(I18n.tr(act, "检查失败", "Check failed"));
            statusView.setTextColor(cRed);
            versionView.setText(I18n.tr(act, "请稍后再试", "Please try again later"));
            versionView.setTextSize(16);
            versionView.setTextColor(cText);
            metaView.setText(pendingError == null ? "" : pendingError);
            notesView.setText(I18n.tr(act, "暂无更新说明。", "No release notes."));
            notesView.setTextColor(cMuted);
            installButton.setEnabled(false);
            installButton.setAlpha(0.4f);
            resizeToContent();
            return;
        }

        boolean newer = pendingInfo.isNewerThanInstalled();
        statusView.setText(newer
                ? I18n.tr(act, "发现新版本", "New version available")
                : I18n.tr(act, "已完成检查", "Check complete"));
        statusView.setTextColor(newer ? cGreen : cMuted);
        if (newer) {
            versionView.setText("v" + pendingInfo.version + "  ←  v" + BuildConfig.VERSION_NAME);
            versionView.setTextSize(24);
        } else {
            versionView.setText("v" + BuildConfig.VERSION_NAME);
            versionView.setTextSize(22);
        }
        versionView.setTextColor(cText);

        metaView.setText(I18n.tr(act, "包大小", "Package size") + " "
                + UpdateChecker.humanSize(pendingInfo.size)
                + "   ·   " + I18n.tr(act, "更新源", "Source") + " " + sourceLabel(pendingInfo));

        List<String> list = pendingInfo.notesFor(act);
        StringBuilder sb = new StringBuilder();
        if (list != null) {
            for (String n : list) {
                if (n == null || n.length() == 0) {
                    continue;
                }
                if (sb.length() > 0) {
                    sb.append('\n');
                }
                sb.append("· ").append(n);
            }
        }
        if (sb.length() == 0) {
            notesView.setText(I18n.tr(act, "暂无更新说明。", "No release notes."));
            notesView.setTextColor(cMuted);
        } else {
            notesView.setText(sb.toString());
            notesView.setTextColor(cText);
        }
        installButton.setEnabled(newer);
        installButton.setAlpha(newer ? 1f : 0.4f);
        resizeToContent();
    }

    private String sourceLabel(UpdateChecker.Info checked) {
        String p = checked == null ? "" : checked.protocol;
        if ("https".equals(p)) {
            return "HTTPS";
        }
        if ("http".equals(p)) {
            return "HTTP";
        }
        if ("star".equals(p)) {
            return "Star";
        }
        return UpdateChecker.getLastProtocol();
    }

    private void resizeToContent() {
        Window window = dialog.getWindow();
        if (window != null) {
            try {
                window.setLayout(cardWidth, ViewGroup.LayoutParams.WRAP_CONTENT);
            } catch (Throwable ignored) {
            }
        }
    }

    private int dp(float v) {
        return (int) (v * act.getResources().getDisplayMetrics().density + 0.5f);
    }
}

package com.openstarcloud.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/** 系统文件管理器打不开时的 App 内本地目录浏览兜底。 */
public class LocalBrowserActivity extends Activity {

    private int C_BG, C_CARD, C_TEXT, C_MUTED, C_ACCENT;
    private File current;
    private boolean selectMode;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        boolean dark = ThemePrefs.isDark(this);
        C_BG = dark ? 0xFF0B0F16 : 0xFFF5F7FB;
        C_CARD = dark ? 0xFF141B26 : 0xFFFFFFFF;
        C_TEXT = dark ? 0xFFE8EEF7 : 0xFF18202B;
        C_MUTED = dark ? 0xFF8B9BB0 : 0xFF5E6C7E;
        C_ACCENT = 0xFF2F6BFF;
        selectMode = getIntent() != null && getIntent().getBooleanExtra("select", false);
        String path = getIntent() == null ? null : getIntent().getStringExtra("path");
        current = path == null ? Storage.publicRoot() : new File(path);
        if (!current.isDirectory()) {
            current = Storage.publicRoot();
        }
        build();
    }

    private int dp(float v) {
        return (int) (v * getResources().getDisplayMetrics().density + 0.5f);
    }

    private GradientDrawable rounded(int color, float radius) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(radius));
        return g;
    }

    private void build() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(C_BG);
        root.setPadding(dp(16), dp(20), dp(16), dp(12));

        LinearLayout head = new LinearLayout(this);
        head.setGravity(Gravity.CENTER_VERTICAL);
        Button up = new Button(this);
        up.setText("←");
        up.setAllCaps(false);
        up.setTextColor(C_MUTED);
        up.setBackgroundColor(0x00000000);
        up.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                File parent = current.getParentFile();
                if (parent != null) {
                    current = parent;
                    build();
                } else {
                    finish();
                }
            }
        });
        head.addView(up);
        TextView title = new TextView(this);
        title.setText(selectMode ? "选择目录" : "目录");
        title.setTextSize(22);
        title.setTextColor(C_TEXT);
        title.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        head.addView(title);
        root.addView(head);

        TextView path = new TextView(this);
        path.setText(current.getAbsolutePath());
        path.setTextSize(12);
        path.setTextColor(C_MUTED);
        path.setTextIsSelectable(true);
        path.setPadding(0, dp(4), 0, dp(12));
        root.addView(path);

        List<File> files = new ArrayList<File>();
        File[] list = current.listFiles();
        if (list != null) {
            files.addAll(Arrays.asList(list));
        }
        java.util.Collections.sort(files, new Comparator<File>() {
            @Override
            public int compare(File a, File b) {
                if (a.isDirectory() != b.isDirectory()) {
                    return a.isDirectory() ? -1 : 1;
                }
                return a.getName().toLowerCase(Locale.ROOT)
                        .compareTo(b.getName().toLowerCase(Locale.ROOT));
            }
        });

        if (files.isEmpty()) {
            TextView empty = new TextView(this);
            empty.setText("此目录为空或无法读取");
            empty.setTextColor(C_MUTED);
            empty.setTextSize(14);
            empty.setPadding(0, dp(24), 0, 0);
            root.addView(empty);
        } else {
            ListView listView = new ListView(this);
            listView.setDividerHeight(1);
            listView.setBackground(rounded(C_CARD, 14));
            final List<String> labels = new ArrayList<String>();
            for (File f : files) {
                String size = f.isDirectory() ? "" : "  " + humanSize(f.length());
                labels.add((f.isDirectory() ? "📁  " : "📄  ") + f.getName() + size);
            }
            ArrayAdapter<String> adapter = new ArrayAdapter<String>(
                    this, android.R.layout.simple_list_item_1, labels);
            listView.setAdapter(adapter);
            listView.setOnItemClickListener(new android.widget.AdapterView.OnItemClickListener() {
                @Override
                public void onItemClick(android.widget.AdapterView<?> parent, View view, int position, long id) {
                    File f = files.get(position);
                    if (f.isDirectory()) {
                        current = f;
                        build();
                    } else if (!selectMode) {
                        openFile(f);
                    }
                }
            });
            root.addView(listView, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        }

        if (selectMode) {
            Button pick = new Button(this);
            pick.setText("选择此目录");
            pick.setAllCaps(false);
            pick.setTextColor(0xFFFFFFFF);
            pick.setBackgroundColor(C_ACCENT);
            boolean allowed = current.getAbsolutePath().startsWith("/storage/");
            pick.setEnabled(allowed);
            pick.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    if (!current.getAbsolutePath().startsWith("/storage/")) return;
                    Intent data = new Intent();
                    data.putExtra("path", current.getAbsolutePath());
                    setResult(RESULT_OK, data);
                    finish();
                }
            });
            LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            plp.topMargin = dp(8);
            root.addView(pick, plp);
        }
        setContentView(root);
    }

    private String humanSize(long n) {
        if (n < 1024) return n + " B";
        if (n < 1024 * 1024) return String.format(Locale.ROOT, "%.1f KB", n / 1024.0);
        if (n < 1024L * 1024 * 1024) return String.format(Locale.ROOT, "%.1f MB", n / 1024.0 / 1024.0);
        return String.format(Locale.ROOT, "%.2f GB", n / 1024.0 / 1024.0 / 1024.0);
    }

    private void openFile(File f) {
        try {
            Uri uri = FileProvider.getUriForFile(this,
                    getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, mime(f.getName()))
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                            | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Throwable t) {
            I18n.makeToast(this, "无法打开该文件", Toast.LENGTH_SHORT).show();
        }
    }

    private String mime(String name) {
        String n = name == null ? "" : name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".gif")) return "image/gif";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".pdf")) return "application/pdf";
        if (n.endsWith(".txt") || n.endsWith(".log")) return "text/plain";
        if (n.endsWith(".mp4")) return "video/mp4";
        if (n.endsWith(".mp3")) return "audio/mpeg";
        return "*/*";
    }
}

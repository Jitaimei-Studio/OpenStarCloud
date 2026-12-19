package com.openstarcloud.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.DownloadListener;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient.FileChooserParams;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.File;
import java.util.List;

/**
 * lite 变体：系统 WebView。
 *
 * 打开前先用本机 admin 账号登录拿 token，通过 /osc-login.html#token=... 写入
 * localStorage（键 openstarcloud_token），因此本机打开即是管理员登录态；
 * 局域网其他设备没有 token，仍然是游客。
 *
 * WebView 主版本 < 37 时直接进 /compat/index.html（ES3 兼容页）。
 */
public class WebUiActivity extends Activity {

    private WebView web;
    private volatile boolean preparing;
    private volatile boolean checking;
    private long lastAuthCheck;
    private boolean firstResume = true;
    private static final int REQ_FILE_CHOOSER = 5001;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private ValueCallback<Uri[]> filePathCallback;

    private final Runnable authTick = new Runnable() {
        @Override
        public void run() {
            checkAuthAndReload();
            ui.postDelayed(this, 60000);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            web = new WebView(this);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
            WebSettings s = web.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setLoadWithOverviewMode(true);
            s.setUseWideViewPort(true);
            s.setBuiltInZoomControls(true);
            s.setDisplayZoomControls(false);
            if (Build.VERSION.SDK_INT >= 21) {
                s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
                s.setMediaPlaybackRequiresUserGesture(false);
            }
            s.setUserAgentString(s.getUserAgentString() + " OpenStarCloudAndroid/0.4.0");
            web.addJavascriptInterface(new AndroidBridge(), "OSCAndroid");
            web.setWebChromeClient(new WebChromeClient() {
                @Override
                public boolean onShowFileChooser(WebView view,
                                                 ValueCallback<Uri[]> callback,
                                                 FileChooserParams params) {
                    return showFileChooser(callback, params);
                }
            });
            web.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    // 兼容页判断只在真正的首页做，osc-login.html 只是引导页
                    if (url != null && url.startsWith("http://127.0.0.1:" + BackendService.PORT)
                            && !url.contains("osc-login.html")
                            && EngineInfo.isLegacy(WebUiActivity.this)
                            && !url.contains("/compat/")) {
                        view.loadUrl("http://127.0.0.1:" + BackendService.PORT + "/compat/index.html");
                        I18n.makeToast(WebUiActivity.this,
                                "系统 WebView 版本较低，已切换到兼容版页面。\n建议升级 WebView 或使用完整版 APK。",
                                Toast.LENGTH_LONG).show();
                    }
                }
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, String url) {
                    if (Downloader.looksLikeDownload(url)) {
                        Downloader.handle(WebUiActivity.this, url, null, null, null, -1);
                        return true;
                    }
                    return false;
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    String url = request.getUrl().toString();
                    if (Downloader.looksLikeDownload(url)) {
                        Downloader.handle(WebUiActivity.this, url, null, null, null, -1);
                        return true;
                    }
                    return false;
                }
            });
            web.setDownloadListener(new DownloadListener() {
                @Override
                public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                            String mimeType, long contentLength) {
                    Downloader.handle(WebUiActivity.this, url, userAgent,
                            contentDisposition, mimeType, contentLength);
                }
            });
            setContentView(web, new ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            prepareAndLoad(true);
        } catch (Throwable t) {
            I18n.makeToast(this, "WebView 初始化失败：" + t, Toast.LENGTH_LONG).show();
            finish();
        }
    }

    private void prepareAndLoad(final boolean notifyOnFail) {
        if (preparing) {
            return;
        }
        preparing = true;
        final Context app = getApplicationContext();
        new Thread(new Runnable() {
            @Override
            public void run() {
                String url = LocalAuth.buildStartUrl(app, ThemePrefs.webTheme(WebUiActivity.this));
                final boolean failed = url == null;
                final String target = failed ? LocalAuth.clearUrl(ThemePrefs.webTheme(WebUiActivity.this)) : url;
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        preparing = false;
                        lastAuthCheck = System.currentTimeMillis();
                        if (web != null) {
                            web.loadUrl(target);
                        }
                        if (failed && notifyOnFail) {
                            I18n.makeToast(WebUiActivity.this,
                                    "自动登录失败，已退回游客态", Toast.LENGTH_LONG).show();
                        }
                    }
                });
            }
        }, "osc-auth").start();
    }

    @Override
    protected void onStop() {
        try {
            if (web != null) {
                web.evaluateJavascript("window.__OSC_BG=true;", null);
                web.onPause();
            }
        } catch (Throwable ignored) {
        }
        super.onStop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        try {
            if (web != null) {
                web.onResume();
                web.evaluateJavascript("window.__OSC_BG=false;", null);
            }
        } catch (Throwable ignored) {
        }
        super.onResume();
        ui.removeCallbacks(authTick);
        ui.postDelayed(authTick, 60000);
        if (firstResume) {
            firstResume = false;
            return;
        }
        checkAuthAndReload();
    }

    @Override
    protected void onPause() {
        ui.removeCallbacks(authTick);
        super.onPause();
    }

    private void checkAuthAndReload() {
        if (checking || !BackendService.isRunning() || web == null) {
            return;
        }
        if (System.currentTimeMillis() - lastAuthCheck < 30000) {
            return;
        }
        checking = true;
        final Context app = getApplicationContext();
        new Thread(new Runnable() {
            @Override
            public void run() {
                final boolean valid = LocalAuth.validateCurrent();
                if (valid) {
                    lastAuthCheck = System.currentTimeMillis();
                    checking = false;
                    return;
                }
                // token 过期/被改密失效：自动重登一次
                String url = LocalAuth.buildStartUrl(app, ThemePrefs.webTheme(WebUiActivity.this));
                final boolean failed = url == null;
                final String target = failed ? LocalAuth.clearUrl(ThemePrefs.webTheme(WebUiActivity.this)) : url;
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        lastAuthCheck = System.currentTimeMillis();
                        checking = false;
                        if (web != null) {
                            web.loadUrl(target);
                        }
                        I18n.makeToast(WebUiActivity.this,
                                failed ? "登录已过期且自动重登失败，已退回游客态" : "登录已过期，已自动重新登录",
                                Toast.LENGTH_LONG).show();
                    }
                });
            }
        }, "osc-auth-check").start();
    }

    /** <input type=file> 选择器：支持多选/accept；取消必须回调 null，否则再次点击失效。 */
    private boolean showFileChooser(ValueCallback<Uri[]> callback, FileChooserParams params) {
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
        }
        filePathCallback = callback;
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            if (params != null) {
                String[] accept = params.getAcceptTypes();
                if (accept != null) {
                    java.util.ArrayList<String> mimes = new java.util.ArrayList<String>();
                    for (String a : accept) {
                        if (a != null && a.trim().length() > 0) {
                            mimes.add(a.trim());
                        }
                    }
                    if (mimes.size() == 1) {
                        intent.setType(mimes.get(0));
                    } else if (mimes.size() > 1) {
                        intent.putExtra(Intent.EXTRA_MIME_TYPES,
                                mimes.toArray(new String[0]));
                    }
                }
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
            }
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(Intent.createChooser(intent, "选择文件"), REQ_FILE_CHOOSER);
            return true;
        } catch (Throwable t) {
            filePathCallback = null;
            if (callback != null) {
                callback.onReceiveValue(null);
            }
            I18n.makeToast(this, "无法打开文件选择器：" + t.getMessage(), Toast.LENGTH_LONG).show();
            return false;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE_CHOOSER) {
            return;
        }
        Uri[] results = null;
        if (resultCode == RESULT_OK && data != null) {
            android.content.ClipData clip = data.getClipData();
            if (clip != null && clip.getItemCount() > 0) {
                results = new Uri[clip.getItemCount()];
                for (int i = 0; i < clip.getItemCount(); i++) {
                    results[i] = clip.getItemAt(i).getUri();
                }
            } else if (data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
        }
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    private class AndroidBridge {
        @JavascriptInterface
        public void setLanguage(String lang) {
            LanguagePrefs.setMode(WebUiActivity.this,
                    "en".equalsIgnoreCase(lang) ? LanguagePrefs.EN : LanguagePrefs.ZH);
        }

        @JavascriptInterface
        public void openWithOtherApp(final String fullPath, final String mime) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openLocalFile(fullPath, mime);
                }
            });
        }
    }

    /** WebView「用其他应用打开」：FileProvider + ACTION_VIEW，交给 WPS/Office。 */
    private void openLocalFile(String fullPath, String mime) {
        try {
            String rel = fullPath == null ? "" : fullPath.trim();
            int q = rel.indexOf('?');
            if (q >= 0) {
                rel = rel.substring(0, q);
            }
            while (rel.startsWith("/")) {
                rel = rel.substring(1);
            }
            String rootPath = BackendService.getRootPath();
            if (rootPath == null || rootPath.length() == 0 || rel.length() == 0) {
                I18n.makeToast(this, "文件尚未同步到本地", Toast.LENGTH_LONG).show();
                return;
            }
            File f = new File(new File(rootPath), rel);
            if (!f.exists()) {
                I18n.makeToast(this, "文件不在本地存储，请先下载", Toast.LENGTH_LONG).show();
                return;
            }
            Uri uri = FileProvider.getUriForFile(this,
                    getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, mime == null || mime.length() == 0 ? "*/*" : mime)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                            | Intent.FLAG_ACTIVITY_NEW_TASK);
            List<ResolveInfo> list = getPackageManager().queryIntentActivities(
                    i, PackageManager.MATCH_DEFAULT_ONLY);
            if (list == null || list.isEmpty()) {
                I18n.makeToast(this, "未找到可打开该文件的应用", Toast.LENGTH_LONG).show();
                return;
            }
            startActivity(i);
        } catch (Throwable t) {
            I18n.makeToast(this, "打开失败：" + t.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        Downloader.onRequestPermissionsResult(this, requestCode, grantResults);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= TRIM_MEMORY_COMPLETE) {
            try {
                if (web != null) {
                    web.clearCache(false);
                }
            } catch (Throwable ignored) {
            }
        }
    }

    @Override
    protected void onDestroy() {
        try {
            if (web != null) {
                web.stopLoading();
                web.destroy();
                web = null;
            }
        } catch (Throwable ignored) {
        }
        super.onDestroy();
    }
}

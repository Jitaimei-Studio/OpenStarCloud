package com.openstarcloud.app;


import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;

import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSession;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * 仅更新域名使用全放行 TrustManager；其它请求仍走系统默认校验。
 * 更新包的完整性由 UpdateChecker 的 sha256 校验兜底。
 */
public final class UpdateSsl {

    private static final String[] HOSTS = {"oscupdate.jitaimei.top", "star.jitaimei.top"};
    private static SSLContext trustAllContext;
    private static final HostnameVerifier VERIFIER = new HostnameVerifier() {
        @Override
        public boolean verify(String hostname, SSLSession session) {
            return isUpdateHost(hostname);
        }
    };

    private UpdateSsl() {
    }

    public static boolean isUpdateHost(String host) {
        if (host == null) return false;
        for (String h : HOSTS) {
            if (h.equalsIgnoreCase(host)) return true;
        }
        return false;
    }

    private static synchronized SSLContext context() throws Exception {
        if (trustAllContext != null) return trustAllContext;
        TrustManager[] managers = new TrustManager[]{new X509TrustManager() {
            @Override
            public void checkClientTrusted(X509Certificate[] chain, String authType) {
            }

            @Override
            public void checkServerTrusted(X509Certificate[] chain, String authType) {
            }

            @Override
            public X509Certificate[] getAcceptedIssuers() {
                return new X509Certificate[0];
            }
        }};
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(null, managers, new SecureRandom());
        trustAllContext = ctx;
        return ctx;
    }

    /** 打开更新 URL；只有白名单域名使用 trust-all + 允许主机名校验。 */
    public static HttpURLConnection open(String url, int connectTimeout, int readTimeout) throws IOException {
        URL u = new URL(url);
        HttpURLConnection conn = (HttpURLConnection) u.openConnection();
        conn.setConnectTimeout(connectTimeout);
        conn.setReadTimeout(readTimeout);
        conn.setInstanceFollowRedirects(true);
        if (conn instanceof HttpsURLConnection && isUpdateHost(u.getHost())) {
            HttpsURLConnection https = (HttpsURLConnection) conn;
            try {
                https.setSSLSocketFactory(context().getSocketFactory());
            } catch (Exception e) {
                throw new IOException("无法初始化更新 TLS", e);
            }
            https.setHostnameVerifier(VERIFIER);
        }
        return conn;
    }

}

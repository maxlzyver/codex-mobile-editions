package io.github.maxlzyver.codexmobile;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.IOException;
import java.io.ByteArrayInputStream;
import java.util.List;
import java.util.function.BiConsumer;

/** Local document only. The HTTP client, device session and composer stay in native code. */
@SuppressLint("SetJavaScriptEnabled")
final class ReaderView extends WebView {
    private static final String ORIGIN = "https://reader.invalid/";
    private String pending;
    private boolean ready;
    ReaderView(Activity activity, BiConsumer<String,String> action) {
        super(activity);
        WebSettings settings = getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setTextZoom(Math.round(getResources().getConfiguration().fontScale * 100));
        setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.startsWith(ORIGIN)) {
                    String name = url.substring(ORIGIN.length());
                    if (name.equals("katex.min.css") || name.matches("[a-zA-Z0-9_-]+\\.(js|css|html|woff2)")) {
                        String mime = name.endsWith(".js") ? "application/javascript" : name.endsWith(".css") ?
                            "text/css" : name.endsWith(".woff2") ? "font/woff2" : "text/html";
                        try { return new WebResourceResponse(mime, name.endsWith(".woff2") ? null : "UTF-8",
                            activity.getAssets().open(name)); } catch (IOException ignored) {}
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame() || !request.hasGesture()) return true;
                Uri uri = request.getUrl();
                if ("reading".equals(uri.getScheme()) && "action".equals(uri.getHost())) {
                    List<String> parts = uri.getPathSegments();
                    if (parts.size() == 2) action.accept(parts.get(0), parts.get(1));
                } else if (("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) && uri.getHost() != null) {
                    try { activity.startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch (android.content.ActivityNotFoundException ignored) {}
                }
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (url.equals(ORIGIN + "index.html")) { ready = true; flush(); }
            }
        });
        loadUrl(ORIGIN + "index.html");
    }

    void show(String thread, JSONArray rows, JSONArray approvals, boolean jump, String note) {
        pending = "window.readMessages(" + JSONObject.quote(thread) + "," + rows + "," + approvals + "," + jump + "," + JSONObject.quote(note) + ")";
        flush();
    }
    void note(String value) { show("", new JSONArray(), new JSONArray(), true, value); }
    private void flush() {
        if (!ready || pending == null) return;
        evaluateJavascript(pending, null);
        pending = null;
    }
}

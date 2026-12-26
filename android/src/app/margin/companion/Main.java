package app.margin.companion;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

/**
 * Margin on Android: the same page as the website, and behind it, in a second view that is never shown, the same code
 * as in the Mac and Windows app that keeps the keys and logins (app/). Neither view loads anything from the internet by itself.
 */
public class Main extends Activity implements Core.Host {
  private static final String PAGE = "appassets.androidplatform.net", CORE = "core.margin.invalid";   // both only exist inside the app
  private static final Map<String, String> TYPES = new HashMap<>();
  static { String[] t = { "html", "text/html", "js", "text/javascript", "css", "text/css", "woff2", "font/woff2", "svg", "image/svg+xml", "png", "image/png", "json", "application/json", "wasm", "application/wasm" }; for (int i = 0; i < t.length; i += 2) TYPES.put(t[i], t[i + 1]); }
  private FrameLayout root; private WebView page, core; private Core back; private PermissionRequest asked; private int busy; private boolean gone;
  private Map<String, String> rules;

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    root = new FrameLayout(this); root.setBackgroundColor(getColor(R.color.back)); setContentView(root);
    if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
    root.setOnApplyWindowInsetsListener((v, in) -> {
      if (Build.VERSION.SDK_INT >= 30) { Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); v.setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED; }
      v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom()); return in.consumeSystemWindowInsets();
    });
    try { rules = new HashMap<>(); JSONObject o = new JSONObject(new String(all("rules.json"), "UTF-8")); for (java.util.Iterator<String> i = o.keys(); i.hasNext();) { String k = i.next(); rules.put(k, o.getString(k)); } } catch (Exception e) { throw new IllegalStateException(e); }
    if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
    back = new Core(this, getFilesDir());
    core = view(CORE); core.addJavascriptInterface(back, "Native"); core.loadUrl("https://" + CORE + "/core/core.html");
    page = view(PAGE); page.addJavascriptInterface(new Page(), "MarginPhone"); page.setBackgroundColor(getColor(R.color.back));
    root.addView(page, new FrameLayout.LayoutParams(-1, -1)); page.loadUrl("https://" + PAGE + "/");
  }
  private byte[] all(String asset) throws IOException { try (InputStream in = getAssets().open(asset)) { java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; for (int n; (n = in.read(b)) > 0;) out.write(b, 0, n); return out.toByteArray(); } }

  @SuppressLint("SetJavaScriptEnabled") private WebView view(String home) {
    WebView w = new WebView(this); WebSettings s = w.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setGeolocationEnabled(false);
    w.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false); w.setOverScrollMode(View.OVER_SCROLL_NEVER);
    w.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(home, r.getUrl()); }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { Uri u = r.getUrl(); if (home.equals(u.getHost())) return false; if ("https".equals(u.getScheme())) browse(u.toString()); return true; }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { if (!gone) { gone = true; root.post(Main.this::recreate); } return true; }
    });
    w.setWebChromeClient(new WebChromeClient() {
      /** The microphone for Margin's own page, and nothing else. */
      @Override public void onPermissionRequest(PermissionRequest r) {
        String[] want = r.getResources(); if (!PAGE.equals(home) || !PAGE.equals(r.getOrigin().getHost()) || want.length != 1 || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(want[0])) { r.deny(); return; }
        if (may()) { r.grant(want); return; }
        asked = r; requestPermissions(Build.VERSION.SDK_INT >= 33 ? new String[] { Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS } : new String[] { Manifest.permission.RECORD_AUDIO }, 1);
      }
    });
    return w;
  }
  private boolean may() { return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED; }
  @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) { PermissionRequest r = asked; asked = null; if (r != null) { if (may()) r.grant(r.getResources()); else r.deny(); } }

  /** Everything comes out of the app itself. The page gets public/, the core also gets app/ and core/. */
  private WebResourceResponse serve(String home, Uri u) {
    String path = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath(), type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
    if (home.equals(u.getHost()) && type != null && !path.contains("..")) try {
      WebResourceResponse r = new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, getAssets().open((home.equals(PAGE) ? "public" : "").concat(home.equals(PAGE) ? path : path.substring(1))));
      if (home.equals(PAGE)) r.setResponseHeaders(rules); return r;
    } catch (IOException e) { /* not there */ }
    WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0])); r.setStatusCodeAndReasonPhrase(404, "Not found"); return r;
  }

  /** What the page can ask for. Requests go to the core, which knows the few places they may lead to. */
  private class Page {
    @JavascriptInterface public void send(String json) { core("pageAsks(" + JSONObject.quote(json) + ")"); }
    /** A lecture is running: keep the screen on, and keep listening behind other apps. */
    @JavascriptInterface public void awake(boolean on) { runOnUiThread(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); busy(Busy.LISTEN, on); }); }
    @JavascriptInterface public boolean save(String name, String type, String data) {
      ContentValues v = new ContentValues(); v.put(MediaStore.Downloads.DISPLAY_NAME, name); v.put(MediaStore.Downloads.MIME_TYPE, type);
      Uri to = null; try { to = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); try (OutputStream out = getContentResolver().openOutputStream(to)) { out.write(Base64.decode(data, Base64.DEFAULT)); } return true; } catch (Exception e) { if (to != null) getContentResolver().delete(to, null, null); return false; }
    }
    /** The bars above and below take the colour of the page. */
    @JavascriptInterface public void colour(int r, int g, int b) { runOnUiThread(() -> {
      int c = Color.rgb(r, g, b); root.setBackgroundColor(c); getWindow().setStatusBarColor(c); getWindow().setNavigationBarColor(c);
      int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS; boolean dark = Color.luminance(c) > .4;
      if (Build.VERSION.SDK_INT >= 30) getWindow().getInsetsController().setSystemBarsAppearance(dark ? light : 0, light); else getWindow().getDecorView().setSystemUiVisibility(dark ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
    }); }
  }

  @Override public void core(String call) { runOnUiThread(() -> { if (core != null) core.evaluateJavascript(call, null); }); }
  @Override public void page(String call) { runOnUiThread(() -> { if (page != null) page.evaluateJavascript(call, null); }); }
  /** The person's own browser, laid over Margin, so that they are signed in where they usually are. Named outright, because another app may claim the address. */
  @Override public boolean browse(String url) {
    try {
      Bundle tab = new Bundle(); tab.putBinder("android.support.customtabs.extra.SESSION", null);
      Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE).putExtras(tab);
      ResolveInfo b = getPackageManager().resolveActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://margin.invalid")).addCategory(Intent.CATEGORY_BROWSABLE), PackageManager.MATCH_DEFAULT_ONLY);
      if (b != null && b.activityInfo != null && !"android".equals(b.activityInfo.packageName)) i.setPackage(b.activityInfo.packageName);
      startActivity(i); return true;
    } catch (RuntimeException e) { return false; }
  }
  @Override public void front() { runOnUiThread(() -> { try { startActivity(new Intent(this, Main.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)); } catch (RuntimeException e) { /* the person comes back by themselves */ } }); }
  @Override public void login(boolean on) { runOnUiThread(() -> busy(Busy.LOGIN, on)); }
  private void busy(int what, boolean on) {
    int now = on ? busy | what : busy & ~what; if (now == busy) return; busy = now; Intent i = new Intent(this, Busy.class).putExtra("what", now);
    try { if (now != 0) startForegroundService(i); else startService(i); } catch (RuntimeException e) { if (now == 0) stopService(i); }
  }

  @SuppressWarnings("deprecation") @Override public void onBackPressed() { page.evaluateJavascript("marginBack()", (r) -> { if (!"true".equals(r)) moveTaskToBack(true); }); }
  @Override protected void onDestroy() { busy = 0; stopService(new Intent(this, Busy.class)); back.end(); root.removeAllViews(); page.destroy(); core.destroy(); page = core = null; super.onDestroy(); }
}

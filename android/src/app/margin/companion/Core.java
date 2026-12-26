package app.margin.companion;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigInteger;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.KeyFactory;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.spec.RSAPublicKeySpec;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/**
 * What the computer app gets from Node and Electron: requests, a door on 127.0.0.1 for the login, safe storage and cryptography.
 * Only the core (core/core.js, in a view of its own) can call this. The page you see can't.
 */
class Core {
  interface Host { void core(String call); void page(String call); boolean browse(String url); void front(); void login(boolean on); }
  private final Host host; private final File dir;
  private final ExecutorService work = Executors.newCachedThreadPool();
  private final Map<Integer, HttpURLConnection> calls = new ConcurrentHashMap<>();
  private final Map<Integer, ServerSocket> doors = new ConcurrentHashMap<>();
  private final Map<Integer, Socket> guests = new ConcurrentHashMap<>();
  private final AtomicInteger count = new AtomicInteger();
  Core(Host host, File dir) { this.host = host; this.dir = dir; }

  private static String b64(byte[] b) { return Base64.encodeToString(b, Base64.NO_WRAP); }
  private static byte[] raw(String s) { return Base64.decode(s, Base64.DEFAULT); }
  private static String q(String s) { return JSONObject.quote(s); }

  @JavascriptInterface public void toPage(String json) { host.page("marginHears(" + q(json) + ")"); }
  @JavascriptInterface public boolean browse(String url) { return url.startsWith("https://") && host.browse(url); }
  @JavascriptInterface public void front() { host.front(); }
  @JavascriptInterface public void login(boolean on) { host.login(on); }

  /* ---------- cryptography ---------- */
  @JavascriptInterface public String sha256(String data) throws Exception { return b64(MessageDigest.getInstance("SHA-256").digest(raw(data))); }
  /** RS256, with the public key's two numbers. */
  @JavascriptInterface public boolean verify(String n, String e, String data, String signature) {
    try {
      Signature s = Signature.getInstance("SHA256withRSA"); s.initVerify(KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(new BigInteger(1, raw(n)), new BigInteger(1, raw(e))))); s.update(raw(data)); return s.verify(raw(signature));
    } catch (Exception x) { return false; }
  }
  /** The key never leaves the phone's own key store, so a copied file is of no use elsewhere. */
  private SecretKey key() throws Exception {
    KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null);
    if (store.containsAlias("margin")) return (SecretKey) store.getKey("margin", null);
    KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
    g.init(new KeyGenParameterSpec.Builder("margin", KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
    return g.generateKey();
  }
  /** Empty when the phone can't. */
  @JavascriptInterface public synchronized String seal(String data) {
    try { Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, key()); byte[] iv = c.getIV(), body = c.doFinal(raw(data)), all = Arrays.copyOf(iv, iv.length + body.length); System.arraycopy(body, 0, all, iv.length, body.length); return b64(all); } catch (Exception e) { return ""; }
  }
  @JavascriptInterface public synchronized String unseal(String data) {
    try { byte[] all = raw(data); Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, 12)); return b64(c.doFinal(all, 12, all.length - 12)); } catch (Exception e) { return ""; }
  }

  /* ---------- files, only in Margin's own folder ---------- */
  private File file(String name) { return new File(dir, new File(name).getName()); }
  @JavascriptInterface public boolean exists(String name) { return file(name).exists(); }
  @JavascriptInterface public String read(String name) { try { return b64(Files.readAllBytes(file(name).toPath())); } catch (IOException e) { return ""; } }
  @JavascriptInterface public boolean write(String name, String data) { try (FileOutputStream out = new FileOutputStream(file(name))) { out.write(raw(data)); out.getFD().sync(); return true; } catch (IOException e) { return false; } }
  @JavascriptInterface public boolean rename(String from, String to) { return file(from).renameTo(file(to)); }

  /* ---------- requests ---------- */
  @JavascriptInterface public void http(int id, String json) {
    work.execute(() -> {
      HttpURLConnection c = null;
      try {
        JSONObject o = new JSONObject(json); URL url = new URL(o.getString("url")); if (!"https".equals(url.getProtocol())) throw new IOException("https only");
        c = (HttpURLConnection) url.openConnection(); calls.put(id, c); boolean strict = "error".equals(o.optString("redirect"));
        c.setInstanceFollowRedirects(!strict); c.setConnectTimeout(20000); c.setReadTimeout(180000); c.setUseCaches(false); c.setRequestMethod(o.getString("method"));
        c.setRequestProperty("Accept-Encoding", "identity");   // so that an answer arrives word by word
        c.setRequestProperty("User-Agent", "Margin (Android)");
        JSONObject h = o.getJSONObject("headers"); for (Iterator<String> i = h.keys(); i.hasNext();) { String k = i.next(); c.setRequestProperty(k, h.getString(k)); }
        if (!o.isNull("body")) { byte[] body = o.getString("body").getBytes(StandardCharsets.UTF_8); c.setDoOutput(true); c.setFixedLengthStreamingMode(body.length); c.getOutputStream().write(body); }
        int status = c.getResponseCode(); if (strict && status >= 300 && status < 400) throw new IOException("redirect");
        JSONObject back = new JSONObject(); for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet()) if (e.getKey() != null) back.put(e.getKey(), String.join(", ", e.getValue()));
        host.core("net(" + id + ",'head'," + status + "," + back + ")");
        InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream(); byte[] b = new byte[16384];
        if (in != null) for (int n; (n = in.read(b)) >= 0;) if (n > 0) host.core("net(" + id + ",'data','" + b64(Arrays.copyOf(b, n)) + "')");
        host.core("net(" + id + ",'end')");
      } catch (Exception e) { host.core("net(" + id + ",'fail')"); } finally { calls.remove(id); if (c != null) c.disconnect(); }
    });
  }
  @JavascriptInterface public void stop(int id) { HttpURLConnection c = calls.remove(id); if (c != null) work.execute(c::disconnect); }

  /* ---------- a door on this phone only, for the browser to come back to ---------- */
  /** Gives the port, or 0 when it is taken. */
  @JavascriptInterface public int listen(int id, int port) {
    try {
      ServerSocket s = new ServerSocket(port, 8, InetAddress.getByAddress(new byte[] { 127, 0, 0, 1 })); doors.put(id, s);
      work.execute(() -> { while (!s.isClosed()) try { Socket guest = s.accept(); work.execute(() -> hear(id, guest)); } catch (IOException e) { /* closed */ } }); return s.getLocalPort();
    } catch (IOException e) { return 0; }
  }
  private void hear(int door, Socket s) {
    int id = count.incrementAndGet();
    try {
      s.setSoTimeout(10000); InputStream in = s.getInputStream(); ByteArrayOutputStream got = new ByteArrayOutputStream(); int last = 0;
      for (int c; got.size() < 32768 && (c = in.read()) >= 0;) { got.write(c); last = (last << 8) | c; if (last == 0x0d0a0d0a) break; }
      String[] lines = got.toString("ISO-8859-1").split("\r\n"), first = lines[0].split(" "); if (last != 0x0d0a0d0a || first.length < 3 || !first[1].startsWith("/")) { s.close(); return; }
      String to = ""; for (String l : lines) if (l.toLowerCase(java.util.Locale.ROOT).startsWith("host:")) to = l.substring(5).trim();
      guests.put(id, s); host.core("door(" + door + "," + id + "," + q(first[0]) + "," + q(first[1]) + "," + q(to) + ")");
    } catch (IOException e) { try { s.close(); } catch (IOException x) { /* gone */ } }
  }
  @JavascriptInterface public void reply(int id, int status, String headers, String body) {
    work.execute(() -> { try (Socket s = guests.remove(id)) {
      if (s == null) return; byte[] b = body.getBytes(StandardCharsets.UTF_8); StringBuilder h = new StringBuilder("HTTP/1.1 " + status + " Margin\r\nConnection: close\r\nContent-Length: " + b.length + "\r\n"); JSONObject o = new JSONObject(headers);
      for (Iterator<String> i = o.keys(); i.hasNext();) { String k = i.next(); h.append(k).append(": ").append(o.getString(k)).append("\r\n"); }
      s.getOutputStream().write(h.append("\r\n").toString().getBytes(StandardCharsets.UTF_8)); s.getOutputStream().write(b); s.getOutputStream().flush(); s.shutdownOutput();
    } catch (Exception e) { /* the browser has gone */ } });
  }
  @JavascriptInterface public void shut(int id) { ServerSocket s = doors.remove(id); if (s != null) try { s.close(); } catch (IOException e) { /* closed already */ } }
  @JavascriptInterface public void drop(int id) { Socket s = guests.remove(id); if (s != null) try { s.close(); } catch (IOException e) { /* closed already */ } }

  void end() { for (int id : doors.keySet()) shut(id); for (int id : guests.keySet()) drop(id); for (int id : calls.keySet()) stop(id); work.shutdown(); }
}

package com.kashima.spotidown;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.WindowManager;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import androidx.core.splashscreen.SplashScreen;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends BridgeActivity {
    private volatile boolean painted = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // El logo de Android se queda hasta que la página ya pintó su pantalla de carga (máx. 3 s);
        // antes se alcanzaba a ver un cuadro vacío entre los dos
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(() -> !painted);
        splash.setOnExitAnimationListener(v -> v.remove());   // sin desvanecerse: abajo ya está el mismo logo
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> painted = true, 3000);
        registerPlugin(MusicPlugin.class);   // tu música del celular (MusicPlugin.java)
        registerPlugin(InternetPlugin.class);   // música de internet (InternetPlugin.java)
        super.onCreate(savedInstanceState);
        // Canciones de internet que suenan (NetCache): lo de otras veces se borra al abrir
        NetCache.dir = new File(getCacheDir(), "net");
        File[] old = NetCache.dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        // Android 13+: los controles de la notificación necesitan este permiso
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 1);
        // (antes se fijaba la pantalla a lo más rápido, 144 Hz, todo el tiempo: gastaba batería. Ahora
        // la frecuencia la decide Android con lo que pusiste en Ajustes → Pantalla, y baja cuando nada se mueve)
        WebView web = getBridge().getWebView();
        // Mismo gris que la pantalla de carga (si no, entre el logo de Android y la página se ve un cuadro negro)
        web.setBackgroundColor(Color.parseColor("#202020"));
        // Abajo (donde va el gesto de Android) negro como la app; antes se veía una franja gris
        getWindow().setNavigationBarColor(Color.BLACK);
        if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);
        // La música empieza a sonar sin tener que tocar dos veces
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        // Los archivos de música se sirven en /_music_/<ruta>, con los encabezados de "Range"
        // bien puestos (el de Capacitor no los ponía bien y no se podía adelantar).
        web.setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                String p = url.getPath();
                if (p != null && p.startsWith("/_music_/")) return serveMusic(p.substring("/_music_".length()), request);
                // Música de internet: el audio de YouTube pasa por aquí para que sea "de la app". Directo
                // desde googlevideo el motor de audio (Web Audio) lo dejaba mudo por ser de otro sitio
                if ("/_net_".equals(p)) return serveNet(url.getQueryParameter("u"), url.getQueryParameter("id"), request);
                if ("www.youtube-nocookie.com".equals(url.getHost()) && p != null && p.startsWith("/embed/")) {
                    WebResourceResponse r = serveEmbed(request);
                    if (r != null) return r;
                }
                return super.shouldInterceptRequest(view, request);
            }
            @Override
            public void onPageCommitVisible(WebView view, String url) {
                super.onPageCommitVisible(view, url);
                // Un momento más para que el logo de la página ya esté pintado
                view.postDelayed(() -> painted = true, 150);
            }
        });
    }

    // 120 Hz mientras tocas la pantalla (scroll, deslizar, abrir páginas) y hasta 2 s después; luego
    // la frecuencia vuelve a la que decida Android. Sin pedirlo, Android dejaba la app en 60 Hz y el
    // movimiento se sentía trabado; fija a 144 Hz todo el tiempo gastaba batería.
    private int fastModeId = -2;
    private boolean fast = false;
    private final android.os.Handler hz = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable slow = () -> setFast(false);
    private int fastMode() {
        if (fastModeId != -2) return fastModeId;
        fastModeId = 0;
        try {
            Display d = Build.VERSION.SDK_INT >= 30 ? getDisplay() : getWindowManager().getDefaultDisplay();
            Display.Mode cur = d.getMode();
            float bestDiff = Float.MAX_VALUE;
            for (Display.Mode m : d.getSupportedModes()) {
                if (m.getPhysicalWidth() != cur.getPhysicalWidth() || m.getPhysicalHeight() != cur.getPhysicalHeight()) continue;
                float diff = Math.abs(m.getRefreshRate() - 120f);   // 120 (no 144: casi igual de fluido, menos batería)
                if (m.getRefreshRate() >= 90f && diff < bestDiff) { bestDiff = diff; fastModeId = m.getModeId(); }
            }
        } catch (Exception ignored) {}
        return fastModeId;
    }
    private void setFast(boolean on) {
        if (on == fast) return;
        int id = fastMode();
        if (id == 0) return;
        fast = on;
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        lp.preferredDisplayModeId = on ? id : 0;
        getWindow().setAttributes(lp);
    }
    @Override
    public boolean dispatchTouchEvent(android.view.MotionEvent ev) {
        setFast(true);
        hz.removeCallbacks(slow);
        hz.postDelayed(slow, 2000);
        return super.dispatchTouchEvent(ev);
    }

    // Canvas: la página del video de YouTube se pide aquí para meterle un estilo que esconde todo
    // menos el video (el ícono de pausa, el título, el logo…), como hace main.js en escritorio.
    // Si algo falla regresa null y el WebView la carga normal.
    private static final String EMBED_STYLE = "<style>body *:not(video):not(:has(video)){display:none!important}"
        + "html,body{background:#000!important}</style>"
        // Calidad 720p: sola arrancaba en la más baja (256x136) y se veía borroso
        + "<script>setInterval(function(){var p=document.getElementById('movie_player');"
        + "if(p&&p.setPlaybackQualityRange&&p.getPlaybackQuality()!=='hd720'){try{p.setPlaybackQualityRange('hd720','hd720')}catch(e){}}},1500)</script>";
    private static WebResourceResponse serveEmbed(WebResourceRequest request) {
        if (!"GET".equals(request.getMethod())) return null;
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(request.getUrl().toString()).openConnection();
            for (Map.Entry<String, String> h : request.getRequestHeaders().entrySet()) {
                if (!h.getKey().equalsIgnoreCase("Accept-Encoding")) c.setRequestProperty(h.getKey(), h.getValue());
            }
            // Sin "Referer" el reproductor de YouTube no carga
            if (c.getRequestProperty("Referer") == null) c.setRequestProperty("Referer", "https://localhost/");
            c.setConnectTimeout(8000);
            c.setReadTimeout(8000);
            if (c.getResponseCode() != 200) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[16384];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            }
            String html = out.toString("UTF-8");
            int head = html.indexOf("</head>");
            if (head < 0) return null;
            html = html.substring(0, head) + EMBED_STYLE + html.substring(head);
            return new WebResourceResponse("text/html", "utf-8", new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            return null;
        }
    }

    private static WebResourceResponse serveMusic(String path, WebResourceRequest request) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Accept-Ranges", "bytes");
        headers.put("Access-Control-Allow-Origin", "*");
        File f = new File(path);
        String ext = MimeTypeMap.getFileExtensionFromUrl(Uri.fromFile(f).toString());
        String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext == null ? "" : ext.toLowerCase());
        if (mime == null) mime = "audio/mpeg";
        if (!f.canRead()) return new WebResourceResponse(mime, null, 404, "Not Found", headers, null);
        try {
            long len = f.length(), from = 0, to = len - 1;
            String range = request.getRequestHeaders().get("Range");
            if (range == null) range = request.getRequestHeaders().get("range");
            InputStream in = new FileInputStream(f);
            if (range != null && range.startsWith("bytes=")) {
                String[] r = range.substring(6).split("-", -1);
                if (!r[0].isEmpty()) from = Long.parseLong(r[0].trim());
                if (r.length > 1 && !r[1].trim().isEmpty()) to = Math.min(Long.parseLong(r[1].trim()), len - 1);
                // Ojo: el WebView mismo se brinca hasta "from" (lee el Range de la petición), pero no
                // corta en "to": aquí se le da el archivo desde el principio, cortado en "to". Si también
                // se brincaba aquí era doble, y cerca del final se salía del archivo (la canción se
                // trababa y no pasaba a la siguiente)
                headers.put("Content-Range", "bytes " + from + "-" + to + "/" + len);
                headers.put("Content-Length", String.valueOf(to - from + 1));
                return new WebResourceResponse(mime, null, 206, "Partial Content", headers, new Capped(in, to + 1));
            }
            headers.put("Content-Length", String.valueOf(len));
            return new WebResourceResponse(mime, null, 200, "OK", headers, in);
        } catch (Exception e) {
            return new WebResourceResponse(mime, null, 500, "Error", headers, null);
        }
    }

    /**
     * Audio de internet por la app (mismo origen): se pide a YouTube el pedazo que pide el WebView y se
     * entrega con la misma convención que serveMusic (el WebView se brinca solo hasta "from", así que se
     * le dan "from" bytes de relleno antes de los de verdad).
     */
    private static WebResourceResponse serveNet(String u, String id, WebResourceRequest request) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Accept-Ranges", "bytes");
        headers.put("Access-Control-Allow-Origin", "*");
        if (u == null || !u.startsWith("https://")) return new WebResourceResponse("text/plain", null, 400, "Bad Request", headers, null);
        try {
            String range = request.getRequestHeaders().get("Range");
            if (range == null) range = request.getRequestHeaders().get("range");
            long from = 0;
            if (range != null && range.startsWith("bytes=")) {
                String a = range.substring(6).split("-", -1)[0].trim();
                if (!a.isEmpty()) from = Long.parseLong(a);
            }
            // Una canción (trae su id): se baja completa a un archivo y se lee de ahí (NetCache), así
            // un cambio de red a media canción ya no la para
            NetCache nc = id != null && !id.isEmpty() && NetCache.dir != null ? NetCache.get(id, u) : null;
            if (nc != null) {
                if (from >= nc.total) from = 0;
                headers.put("Content-Range", "bytes " + from + "-" + (nc.total - 1) + "/" + nc.total);
                headers.put("Content-Length", String.valueOf(nc.total - from));
                return new WebResourceResponse(nc.mime, null, 206, "Partial Content", headers, new Padded(nc.reader(from), from));
            }
            HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
            c.setRequestProperty("User-Agent", NetDownloader.UA);
            c.setRequestProperty("Range", "bytes=" + from + "-");
            c.setConnectTimeout(15000);
            c.setReadTimeout(20000);
            int code = c.getResponseCode();
            if (code != 206 && code != 200) return new WebResourceResponse("text/plain", null, 502, "Bad Gateway", headers, null);
            String mime = c.getContentType();
            if (mime == null) mime = "audio/webm";
            int semi = mime.indexOf(';');
            if (semi > 0) mime = mime.substring(0, semi).trim();
            long total = -1;
            String cr = c.getHeaderField("Content-Range");
            if (cr != null && cr.contains("/")) try { total = Long.parseLong(cr.substring(cr.lastIndexOf('/') + 1).trim()); } catch (NumberFormatException ignored) {}
            if (code == 200) { total = c.getContentLengthLong(); from = 0; }
            InputStream body = c.getInputStream();
            if (total <= 0) return new WebResourceResponse(mime, null, 200, "OK", headers, body);
            long to = total - 1;
            headers.put("Content-Range", "bytes " + from + "-" + to + "/" + total);
            headers.put("Content-Length", String.valueOf(to - from + 1));
            return new WebResourceResponse(mime, null, 206, "Partial Content", headers, new Padded(body, from));
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", null, 502, "Bad Gateway", headers, null);
        }
    }

    /** "pad" bytes de relleno (que el WebView se brinca) y luego el audio de verdad */
    private static class Padded extends InputStream {
        private final InputStream in;
        private long pad;
        Padded(InputStream in, long pad) { this.in = in; this.pad = pad; }
        @Override public int read() throws java.io.IOException {
            if (pad > 0) { pad--; return 0; }
            return in.read();
        }
        @Override public int read(byte[] b, int off, int len) throws java.io.IOException {
            if (pad > 0) {
                int n = (int) Math.min(len, pad);
                java.util.Arrays.fill(b, off, off + n, (byte) 0);
                pad -= n;
                return n;
            }
            return in.read(b, off, len);
        }
        @Override public long skip(long n) throws java.io.IOException {
            if (pad > 0) { long s = Math.min(n, pad); pad -= s; return s; }
            return in.skip(n);
        }
        @Override public int available() throws java.io.IOException { return pad > 0 ? (int) Math.min(pad, Integer.MAX_VALUE) : in.available(); }
        @Override public void close() throws java.io.IOException { in.close(); }
    }

    /** El archivo hasta el byte "to" (cuenta también lo que el WebView se brinca) */
    private static class Capped extends InputStream {
        private final InputStream in;
        private long left;
        Capped(InputStream in, long left) { this.in = in; this.left = left; }
        @Override public int read() throws java.io.IOException {
            if (left <= 0) return -1;
            int b = in.read();
            if (b >= 0) left--;
            return b;
        }
        @Override public int read(byte[] b, int off, int len) throws java.io.IOException {
            if (left <= 0) return -1;
            int n = in.read(b, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }
        @Override public long skip(long n) throws java.io.IOException {
            long s = in.skip(Math.min(n, left));
            if (s > 0) left -= s;
            return s;
        }
        @Override public int available() throws java.io.IOException { return (int) Math.min(in.available(), left); }
        @Override public void close() throws java.io.IOException { in.close(); }
    }
}

package com.kashima.spotidown;

import org.schabi.newpipe.extractor.ServiceList;
import org.schabi.newpipe.extractor.stream.AudioStream;
import org.schabi.newpipe.extractor.stream.StreamInfo;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Canciones de internet que se están escuchando: se bajan completas a un archivo temporal mientras
 * suenan, y el reproductor lee de ese archivo (MainActivity.serveNet).
 *
 * Antes el audio pasaba directo de YouTube al reproductor por una sola conexión: al cambiar de wifi a
 * datos la conexión se moría y la canción se paraba ("Reconectando…"). Ahora, si se cae a media
 * descarga, se sigue desde donde iba (y si YouTube ya no acepta la dirección vieja por el cambio de
 * red, se pide una nueva del mismo formato). Una canción pesa 3–5 MB: en unos segundos ya está toda
 * en el celular y la red deja de importar. Se guardan las últimas 15, también al cerrar la app (repetir una no
 * gasta datos): ya completa toma el nombre "<id>.<m4a|webm>.done" y al abrir la app sirve tal cual.
 */
class NetCache {
    static File dir;
    private static final int KEEP = 15;
    private static final long CHUNK = 1024 * 1024;   // por pedazos: de un jalón YouTube lo entrega a la velocidad de la canción
    private static final Map<String, NetCache> all = new LinkedHashMap<>(16, 0.75f, true);

    final String id;
    volatile File file;
    private String url;
    private final int itag;
    String mime = "audio/mp4";
    volatile long total = -1, have = 0;
    private volatile boolean failed = false;
    private final Object lock = new Object();

    private NetCache(String id, String url) {
        this.id = id;
        this.url = url;
        this.file = new File(dir, id.replaceAll("[^A-Za-z0-9_-]", "_") + ".bin");
        int t = -1;
        try { t = Integer.parseInt(android.net.Uri.parse(url).getQueryParameter("itag")); } catch (Exception ignored) {}
        this.itag = t;
    }

    // Una que ya estaba completa de la vez pasada
    private NetCache(String id, File done, String mime) {
        this.id = id;
        this.url = null;
        this.itag = -1;
        this.file = done;
        this.mime = mime;
        this.total = this.have = done.length();
    }

    /** Al abrir la app: dónde van y las completas de la vez pasada (lo que quedó a medias se borra) */
    static void init(File d) {
        dir = d;
        synchronized (all) {
            all.clear();
            File[] files = d.listFiles();
            if (files == null) return;
            java.util.Arrays.sort(files, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
            for (File f : files) {
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("^([A-Za-z0-9_-]+)\\.(m4a|webm)\\.done$").matcher(f.getName());
                if (!m.matches() || f.length() == 0) { f.delete(); continue; }
                all.put(m.group(1), new NetCache(m.group(1), f, "webm".equals(m.group(2)) ? "audio/webm" : "audio/mp4"));
            }
            while (all.size() > KEEP) { String old = all.keySet().iterator().next(); NetCache o = all.remove(old); if (o != null) o.file.delete(); }
        }
    }

    /** El de esta canción (lo empieza a bajar si no estaba); null si no se pudo ni empezar */
    static NetCache get(String id, String url) {
        NetCache c;
        synchronized (all) {
            c = all.get(id);
            if (c != null && !c.failed) return c;
            c = new NetCache(id, url);
            all.put(id, c);
            while (all.size() > KEEP) {
                String old = all.keySet().iterator().next();
                NetCache o = all.remove(old);
                if (o != null) o.file.delete();
            }
        }
        if (!c.start()) { synchronized (all) { all.remove(id); } return null; }
        return c;
    }

    private HttpURLConnection open(long from) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestProperty("User-Agent", NetDownloader.UA);
        c.setRequestProperty("Range", "bytes=" + from + "-" + (total > 0 ? Math.min(from + CHUNK, total) - 1 : from + CHUNK - 1));
        c.setConnectTimeout(10000);
        c.setReadTimeout(15000);
        return c;
    }

    // La primera conexión, aquí mismo (se necesita el tamaño y el tipo para contestarle al
    // reproductor); el resto se baja en otro hilo
    private boolean start() {
        try {
            if (dir != null) dir.mkdirs();
            HttpURLConnection c = open(0);
            int code = c.getResponseCode();
            if (code != 200 && code != 206) return false;
            String m = c.getContentType();
            if (m != null) { int semi = m.indexOf(';'); mime = (semi > 0 ? m.substring(0, semi) : m).trim(); }
            String cr = c.getHeaderField("Content-Range");
            if (cr != null && cr.contains("/")) try { total = Long.parseLong(cr.substring(cr.lastIndexOf('/') + 1).trim()); } catch (NumberFormatException ignored) {}
            if (total <= 0) total = c.getContentLengthLong();
            if (total <= 0) return false;
            new Thread(() -> download(c), "net-cache-" + id).start();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void download(HttpURLConnection first) {
        HttpURLConnection c = first;
        long lastProgress = System.currentTimeMillis();
        int refreshed = 0;
        try (RandomAccessFile out = new RandomAccessFile(file, "rw")) {
            byte[] buf = new byte[64 * 1024];
            while (have < total) {
                try {
                    if (c == null) {
                        c = open(have);
                        int code = c.getResponseCode();
                        if (code == 403 || code == 410) {   // la dirección ya no sirve (otra red): una nueva
                            c.disconnect(); c = null;
                            if (refreshed++ < 3 && refresh()) continue;
                            throw new IOException("http " + code);
                        }
                        if (code != 206 && !(code == 200 && have == 0)) { c.disconnect(); c = null; throw new IOException("http " + code); }
                        String cr = c.getHeaderField("Content-Range");   // otro pedazo que el pedido: no se escribe
                        if (code == 206 && cr != null && !cr.startsWith("bytes " + have + "-")) throw new IOException("otro rango: " + cr);
                    }
                    InputStream in = c.getInputStream();
                    int n;
                    long before = have;
                    while (have < total && (n = in.read(buf, 0, (int) Math.min(buf.length, total - have))) > 0) {
                        out.seek(have);
                        out.write(buf, 0, n);
                        synchronized (lock) { have += n; lock.notifyAll(); }
                        lastProgress = System.currentTimeMillis();
                    }
                    c.disconnect(); c = null;
                    // contestó vacío: cuenta como falla (antes volvía a pedir sin parar ni un momento)
                    if (have == before) throw new IOException("respuesta vacía");
                } catch (IOException e) {
                    // se cayó la red (o cambió): se reintenta desde donde iba, hasta 2 min sin avanzar
                    if (c != null) { try { c.disconnect(); } catch (Exception ignored) {} c = null; }
                    if (System.currentTimeMillis() - lastProgress > 120000) throw e;
                    try { Thread.sleep(1500); } catch (InterruptedException ie) { return; }
                }
            }
        } catch (Exception e) {
            failed = true;
        } finally {
            // completa: toma su nombre final (la próxima vez que abras la app sigue sirviendo)
            if (!failed && total > 0 && have >= total) {
                File done = new File(file.getParentFile(), id.replaceAll("[^A-Za-z0-9_-]", "_") + (mime.contains("webm") ? ".webm" : ".m4a") + ".done");
                if (file.renameTo(done)) file = done;
            }
            synchronized (lock) { lock.notifyAll(); }
        }
    }

    // Otra dirección del mismo audio (mismo formato: los bytes cuadran con lo que ya se bajó)
    private boolean refresh() {
        try {
            StreamInfo info = StreamInfo.getInfo(ServiceList.YouTube, InternetPlugin.videoUrl(id));
            for (AudioStream a : info.getAudioStreams()) {
                if (a.getItag() == itag && a.isUrl()) { url = a.getContent(); return true; }
            }
        } catch (Exception ignored) {}
        return false;
    }

    /** Lo que se lee desde "from": espera a que llegue lo que todavía no se baja */
    InputStream reader(long from) {
        return new InputStream() {
            long pos = from;
            RandomAccessFile f;
            private boolean ready() throws IOException {
                synchronized (lock) {
                    long t0 = System.currentTimeMillis();
                    while (pos >= have && have < total && !failed) {
                        try { lock.wait(1000); } catch (InterruptedException e) { throw new IOException("cancelado"); }
                        if (System.currentTimeMillis() - t0 > 150000) throw new IOException("sin datos");
                    }
                }
                if (pos >= total) return false;
                if (pos >= have) throw new IOException("no se pudo bajar");
                if (f == null) f = new RandomAccessFile(file, "r");
                return true;
            }
            @Override public int read() throws IOException {
                byte[] b = new byte[1];
                return read(b, 0, 1) <= 0 ? -1 : (b[0] & 0xff);
            }
            @Override public int read(byte[] b, int off, int len) throws IOException {
                if (!ready()) return -1;
                int n = (int) Math.min(len, have - pos);
                f.seek(pos);
                n = f.read(b, off, n);
                if (n > 0) pos += n;
                return n;
            }
            @Override public long skip(long n) { long s = Math.max(0, Math.min(n, total - pos)); pos += s; return s; }
            @Override public int available() { return (int) Math.max(0, Math.min(Integer.MAX_VALUE, have - pos)); }
            @Override public void close() throws IOException { if (f != null) f.close(); }
        };
    }
}

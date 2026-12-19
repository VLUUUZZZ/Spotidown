package com.kashima.spotidown;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.schabi.newpipe.extractor.Image;
import org.schabi.newpipe.extractor.InfoItem;
import org.schabi.newpipe.extractor.NewPipe;
import org.schabi.newpipe.extractor.ServiceList;
import org.schabi.newpipe.extractor.localization.ContentCountry;
import org.schabi.newpipe.extractor.localization.Localization;
import org.schabi.newpipe.extractor.search.SearchExtractor;
import org.schabi.newpipe.extractor.services.youtube.linkHandler.YoutubeSearchQueryHandlerFactory;
import org.schabi.newpipe.extractor.stream.AudioStream;
import org.schabi.newpipe.extractor.stream.DeliveryMethod;
import org.schabi.newpipe.extractor.stream.StreamInfo;
import org.schabi.newpipe.extractor.stream.StreamInfoItem;

import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Música de internet (YouTube Music) con NewPipeExtractor: buscar canciones, las relacionadas de
 * una, y el enlace del audio para tocarla. Todo en hilos de fondo; los errores se regresan a la app.
 */
@CapacitorPlugin(name = "Internet")
public class InternetPlugin extends Plugin {
    // Escuchar y buscar nunca esperan a una descarga: carriles separados
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private final ExecutorService dlPool = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        NewPipe.init(new NetDownloader(), new Localization("es", "MX"), new ContentCountry("MX"));
    }

    static String videoUrl(String id) { return "https://www.youtube.com/watch?v=" + id; }

    static String idOf(String url) {
        int i = url.indexOf("v=");
        if (i < 0) return url;
        String id = url.substring(i + 2);
        int amp = id.indexOf('&');
        return amp >= 0 ? id.substring(0, amp) : id;
    }

    static String biggest(List<Image> imgs) {
        String best = null;
        int bw = -1;
        for (Image im : imgs) if (im.getWidth() > bw) { bw = im.getWidth(); best = im.getUrl(); }
        return best;
    }

    static JSObject item(StreamInfoItem s) {
        JSObject o = new JSObject();
        o.put("id", idOf(s.getUrl()));
        o.put("title", s.getName());
        String artist = s.getUploaderName() == null ? "" : s.getUploaderName().replaceAll(" - Topic$", "");
        o.put("artist", artist);
        o.put("duration", s.getDuration());
        o.put("thumb", biggest(s.getThumbnails()));
        return o;
    }

    static JSObject items(List<? extends InfoItem> list, int max) {
        JSArray arr = new JSArray();
        for (InfoItem it : list) {
            if (!(it instanceof StreamInfoItem)) continue;
            arr.put(item((StreamInfoItem) it));
            if (arr.length() >= max) break;
        }
        JSObject r = new JSObject();
        r.put("items", arr);
        return r;
    }

    /** pages: cuántas páginas de resultados (~20 c/u). Para la página de un artista se piden varias */
    @PluginMethod
    public void search(PluginCall call) {
        String q = call.getString("q", "");
        int pages = Math.max(1, Math.min(6, call.getInt("pages", 1)));
        pool.execute(() -> {
            try {
                SearchExtractor ex = ServiceList.YouTube.getSearchExtractor(q,
                    Collections.singletonList(YoutubeSearchQueryHandlerFactory.MUSIC_SONGS), "");
                ex.fetchPage();
                java.util.List<InfoItem> all = new java.util.ArrayList<>();
                org.schabi.newpipe.extractor.ListExtractor.InfoItemsPage<InfoItem> page = ex.getInitialPage();
                all.addAll(page.getItems());
                for (int i = 1; i < pages && page.hasNextPage(); i++) {
                    try { page = ex.getPage(page.getNextPage()); all.addAll(page.getItems()); }
                    catch (Exception stop) { break; }   // lo que ya hay sirve
                }
                call.resolve(items(all, 20 * pages));
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
        });
    }

    /** Álbumes de YouTube Music: { items: [{ url, title, artist, thumb, count }] } */
    @PluginMethod
    public void albums(PluginCall call) {
        String q = call.getString("q", "");
        pool.execute(() -> {
            try {
                SearchExtractor ex = ServiceList.YouTube.getSearchExtractor(q,
                    Collections.singletonList(YoutubeSearchQueryHandlerFactory.MUSIC_ALBUMS), "");
                ex.fetchPage();
                JSArray arr = new JSArray();
                for (InfoItem it : ex.getInitialPage().getItems()) {
                    if (!(it instanceof org.schabi.newpipe.extractor.playlist.PlaylistInfoItem)) continue;
                    org.schabi.newpipe.extractor.playlist.PlaylistInfoItem p = (org.schabi.newpipe.extractor.playlist.PlaylistInfoItem) it;
                    JSObject o = new JSObject();
                    o.put("url", p.getUrl());
                    o.put("title", p.getName());
                    o.put("artist", p.getUploaderName() == null ? "" : p.getUploaderName().replaceAll(" - Topic$", ""));
                    o.put("thumb", biggest(p.getThumbnails()));
                    o.put("count", p.getStreamCount());
                    arr.put(o);
                    if (arr.length() >= 20) break;
                }
                JSObject r = new JSObject();
                r.put("items", arr);
                call.resolve(r);
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
        });
    }

    /** Las canciones de un álbum (por su url) */
    @PluginMethod
    public void album(PluginCall call) {
        String url = call.getString("url", "");
        pool.execute(() -> {
            try {
                org.schabi.newpipe.extractor.playlist.PlaylistInfo info =
                    org.schabi.newpipe.extractor.playlist.PlaylistInfo.getInfo(ServiceList.YouTube, url);
                java.util.List<InfoItem> all = new java.util.ArrayList<>(info.getRelatedItems());
                org.schabi.newpipe.extractor.Page next = info.getNextPage();
                for (int i = 0; i < 3 && next != null; i++) {   // álbumes largos: unas páginas más
                    try {
                        org.schabi.newpipe.extractor.ListExtractor.InfoItemsPage<StreamInfoItem> more =
                            org.schabi.newpipe.extractor.playlist.PlaylistInfo.getMoreItems(ServiceList.YouTube, url, next);
                        all.addAll(more.getItems());
                        next = more.hasNextPage() ? more.getNextPage() : null;
                    } catch (Exception stop) { break; }
                }
                call.resolve(items(all, 200));
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
        });
    }

    @PluginMethod
    public void related(PluginCall call) {
        String id = call.getString("id", "");
        pool.execute(() -> {
            try {
                StreamInfo info = StreamInfo.getInfo(ServiceList.YouTube, videoUrl(id));
                call.resolve(items(info.getRelatedItems(), 20));
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
        });
    }

    /** El mejor audio que quepa en la calidad pedida (normal ≤ 160 kbps, ahorro ≤ 70 kbps) */
    static AudioStream pick(List<AudioStream> streams, String quality) {
        int max = "ahorro".equals(quality) ? 70 : 160;
        AudioStream best = null, low = null;
        for (AudioStream a : streams) {
            if (a.getDeliveryMethod() != DeliveryMethod.PROGRESSIVE_HTTP || !a.isUrl()) continue;
            int kb = a.getAverageBitrate();
            if (low == null || kb < low.getAverageBitrate()) low = a;
            if (kb <= max && (best == null || kb > best.getAverageBitrate())) best = a;
        }
        return best != null ? best : low;
    }

    /**
     * Descarga el audio (m4a si hay, si no el mejor que quepa) a Music/Spotidown con MediaStore
     * (Android 10+, sin permisos extra). Avisa el avance con el evento "downloadProgress" y regresa
     * la ruta del archivo. La letra, título y carátula los guarda la app (net-meta.json).
     */
    @PluginMethod
    public void download(PluginCall call) {
        String id = call.getString("id", "");
        String name = call.getString("name", id).replaceAll("[\\\\/:*?\"<>|]", "_");
        if (android.os.Build.VERSION.SDK_INT < 29) { call.reject("Descargar necesita Android 10 o más nuevo"); return; }
        dlPool.execute(() -> {
            android.net.Uri uri = null;
            android.content.ContentResolver cr = getContext().getContentResolver();
            try {
                StreamInfo info = StreamInfo.getInfo(ServiceList.YouTube, videoUrl(id));
                AudioStream a = null;
                for (AudioStream s : info.getAudioStreams()) {
                    if (s.getDeliveryMethod() != DeliveryMethod.PROGRESSIVE_HTTP || !s.isUrl()) continue;
                    boolean m4a = s.getFormat() != null && "m4a".equals(s.getFormat().getSuffix());
                    if (m4a && s.getAverageBitrate() <= 160 && (a == null || s.getAverageBitrate() > a.getAverageBitrate())) a = s;
                }
                if (a == null) a = pick(info.getAudioStreams(), "normal");
                if (a == null) { call.reject("sin audio"); return; }
                String ext = a.getFormat() != null ? a.getFormat().getSuffix() : "m4a";
                String mime = a.getFormat() != null ? a.getFormat().getMimeType() : "audio/mp4";

                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.Audio.Media.DISPLAY_NAME, name + "." + ext);
                v.put(android.provider.MediaStore.Audio.Media.MIME_TYPE, mime);
                v.put(android.provider.MediaStore.Audio.Media.RELATIVE_PATH, "Music/Spotidown");
                v.put(android.provider.MediaStore.Audio.Media.IS_PENDING, 1);
                uri = cr.insert(android.provider.MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, v);
                if (uri == null) { call.reject("no se pudo crear el archivo"); return; }

                // Por pedazos de 2 MB (de un jalón YouTube lo entrega a la velocidad de la canción)
                okhttp3.OkHttpClient http = new okhttp3.OkHttpClient.Builder()
                    .connectTimeout(15, java.util.concurrent.TimeUnit.SECONDS).readTimeout(30, java.util.concurrent.TimeUnit.SECONDS).build();
                long total = -1, done = 0;
                final int CHUNK = 2 * 1024 * 1024;
                int lastPct = -1;
                String link = a.getContent();
                int fails = 0, renewed = 0;
                try (java.io.OutputStream out = cr.openOutputStream(uri)) {
                    if (out == null) throw new java.io.IOException("no se pudo crear el archivo");
                    while (total < 0 || done < total) {
                        byte[] bytes;
                        try {
                            okhttp3.Request req = new okhttp3.Request.Builder().url(link)
                                .header("User-Agent", NetDownloader.UA).header("Range", "bytes=" + done + "-" + (done + CHUNK - 1)).build();
                            try (okhttp3.Response r = http.newCall(req).execute()) {
                                if ((r.code() == 403 || r.code() == 410) && renewed < 2) {
                                    // YouTube ya no acepta esa dirección: otra del mismo audio y se sigue donde iba
                                    renewed++;
                                    String fresh = null;
                                    for (AudioStream s : StreamInfo.getInfo(ServiceList.YouTube, videoUrl(id)).getAudioStreams()) {
                                        if (s.isUrl() && s.getDeliveryMethod() == DeliveryMethod.PROGRESSIVE_HTTP && s.getItag() == a.getItag()) { fresh = s.getContent(); break; }
                                    }
                                    if (fresh == null) throw new BadDownload("http " + r.code());
                                    link = fresh;
                                    continue;
                                }
                                if (r.code() == 429 || r.code() >= 500) throw new java.io.IOException("http " + r.code());   // pasajero: se reintenta
                                if (r.code() != 206 && !(r.code() == 200 && done == 0)) throw new BadDownload("http " + r.code());
                                String range = r.header("Content-Range");
                                long size = range != null && range.contains("/") ? Long.parseLong(range.substring(range.lastIndexOf('/') + 1)) : r.body().contentLength();
                                if (total >= 0 && size != total) throw new BadDownload("el audio cambió de tamaño");
                                bytes = r.body().bytes();
                                if (bytes.length == 0) throw new java.io.IOException("respuesta vacía");
                                total = size > 0 ? size : bytes.length;
                            }
                        } catch (BadDownload e) {
                            throw e;
                        } catch (java.io.IOException e) {
                            // se fue la red un momento: se sigue donde iba (hasta 5 veces seguidas)
                            if (++fails > 5) throw new java.io.IOException("network: " + e.getMessage(), e);
                            Thread.sleep(1500L * fails);
                            continue;
                        }
                        fails = 0;
                        out.write(bytes);
                        done += bytes.length;
                        int pct = total > 0 ? (int) Math.min(100, done * 100 / total) : 0;
                        if (pct != lastPct) {
                            lastPct = pct;
                            JSObject p = new JSObject();
                            p.put("id", id);
                            p.put("pct", pct);
                            notifyListeners("downloadProgress", p);
                        }
                    }
                }
                android.content.ContentValues fin = new android.content.ContentValues();
                fin.put(android.provider.MediaStore.Audio.Media.IS_PENDING, 0);
                cr.update(uri, fin, null, null);
                String path = null;
                try (android.database.Cursor c = cr.query(uri, new String[] { android.provider.MediaStore.Audio.Media.DATA }, null, null, null)) {
                    if (c != null && c.moveToFirst()) path = c.getString(0);
                }
                JSObject r = new JSObject();
                r.put("path", path);
                call.resolve(r);
            } catch (Exception e) {
                if (uri != null) try { cr.delete(uri, null, null); } catch (Exception ignored) {}   // nada a medias
                call.reject(String.valueOf(e.getMessage()), e);
            }
        });
    }

    @PluginMethod
    public void stream(PluginCall call) {
        String id = call.getString("id", "");
        String quality = call.getString("quality", "normal");
        pool.execute(() -> {
            try {
                StreamInfo info = StreamInfo.getInfo(ServiceList.YouTube, videoUrl(id));
                AudioStream a = pick(info.getAudioStreams(), quality);
                if (a == null) { call.reject("sin audio"); return; }
                JSObject r = new JSObject();
                r.put("url", a.getContent());
                r.put("mime", a.getFormat() != null ? a.getFormat().getMimeType() : "audio/mp4");
                r.put("bitrate", a.getAverageBitrate());
                call.resolve(r);
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
        });
    }

    /** Un error de descarga que no se arregla volviendo a intentar. */
    private static final class BadDownload extends java.io.IOException {
        BadDownload(String m) { super(m); }
    }
}

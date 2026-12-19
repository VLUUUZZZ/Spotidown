package com.kashima.spotidown;

import com.sun.net.httpserver.HttpServer;
import java.io.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Pruebas de NetCache.java (canciones de internet en Android) sin teléfono: un servidor local hace de
 * YouTube y falla a propósito. Se corre con run.sh (en GitHub Actions y en la compu).
 */
public class NetCacheTest {
  static final byte[] SONG = new byte[3_500_000];
  static int failures = 0;

  public static void main(String[] args) throws Exception {
    new Random(1).nextBytes(SONG);
    check("normal", "", true);
    check("503, 403, otro rango y conexión cortada", "54rc", true);
    // contesta vacío siempre: antes volvía a pedir sin parar (miles de veces por segundo)
    reopen();
    int asked = emptyLoop();
    System.out.println((asked < 20 ? "ok  " : "MAL ") + "respuesta vacía: " + asked + " peticiones en 3 s");
    if (asked >= 20) failures++;
    System.exit(failures == 0 ? 0 : 1);
  }

  static HttpServer server(String mode, AtomicInteger n) throws IOException {
    HttpServer s = HttpServer.create(new java.net.InetSocketAddress("127.0.0.1", 0), 0);
    s.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
    s.createContext("/", x -> {
      int k = n.incrementAndGet();
      String[] r = x.getRequestHeaders().getFirst("Range").substring(6).split("-", -1);
      int f = Integer.parseInt(r[0]), t = r[1].isEmpty() ? SONG.length - 1 : Math.min(Integer.parseInt(r[1]), SONG.length - 1);
      try {
        if (mode.contains("5") && k == 2) { x.sendResponseHeaders(503, -1); return; }
        if (mode.contains("4") && k == 3) { x.sendResponseHeaders(403, -1); return; }
        if (mode.contains("r") && k == 4) { x.getResponseHeaders().set("Content-Range", "bytes 0-9/" + SONG.length); x.sendResponseHeaders(206, 10); x.getResponseBody().write(SONG, 0, 10); return; }
        if (mode.contains("v") && k > 1) { x.getResponseHeaders().set("Content-Range", "bytes " + f + "-" + t + "/" + SONG.length); x.sendResponseHeaders(206, -1); return; }
        if (mode.contains("v")) t = f + 99_999;
        x.getResponseHeaders().set("Content-Range", "bytes " + f + "-" + t + "/" + SONG.length);
        x.getResponseHeaders().set("Content-Type", "audio/mp4");
        x.sendResponseHeaders(206, t - f + 1);
        OutputStream o = x.getResponseBody();
        if (mode.contains("c") && k == 5) { o.write(SONG, f, 5000); o.flush(); return; }
        o.write(SONG, f, t - f + 1);
      } finally { x.close(); }
    });
    s.start();
    return s;
  }

  static NetCache open(String mode, AtomicInteger n, String id) throws Exception {
    HttpServer s = server(mode, n);
    String u = "http://127.0.0.1:" + s.getAddress().getPort() + "/?itag=140";
    org.schabi.newpipe.extractor.stream.AudioStream.url = u;
    NetCache.dir = java.nio.file.Files.createTempDirectory("netcache").toFile();
    return NetCache.get(id, u);
  }

  static void check(String name, String mode, boolean expectComplete) throws Exception {
    AtomicInteger n = new AtomicInteger();
    NetCache c = open(mode, n, "id" + mode);
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] b = new byte[30_000];
    try (InputStream in = c.reader(1000)) { int k; while ((k = in.read(b, 0, b.length)) > 0) out.write(b, 0, k); }
    boolean ok = Arrays.equals(out.toByteArray(), Arrays.copyOfRange(SONG, 1000, SONG.length)) == expectComplete;
    System.out.println((ok ? "ok  " : "MAL ") + name + ": completa e idéntica (" + n.get() + " peticiones)");
    if (!ok) failures++;
  }

  // Ya completa, se cierra la app y se vuelve a abrir sin internet: sigue sonando desde el archivo
  static void reopen() throws Exception {
    AtomicInteger n = new AtomicInteger();
    HttpServer s = server("", n);
    String u = "http://127.0.0.1:" + s.getAddress().getPort() + "/?itag=140";
    File d = java.nio.file.Files.createTempDirectory("netcache").toFile();
    NetCache.init(d);
    NetCache c = NetCache.get("guardada", u);
    try (InputStream in = c.reader(0)) { byte[] b = new byte[65536]; while (in.read(b, 0, b.length) > 0) {} }
    for (int i = 0; i < 50 && !new File(d, "guardada.m4a.done").exists(); i++) Thread.sleep(20);
    new File(d, "otra.bin").createNewFile();
    s.stop(0);
    NetCache.init(d);   // (la app se volvió a abrir)
    NetCache again = NetCache.get("guardada", "http://127.0.0.1:1/?itag=140");
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] b = new byte[30_000];
    try (InputStream in = again.reader(0)) { int k; while ((k = in.read(b, 0, b.length)) > 0) out.write(b, 0, k); }
    boolean ok = Arrays.equals(out.toByteArray(), SONG) && !new File(d, "otra.bin").exists();
    System.out.println((ok ? "ok  " : "MAL ") + "al volver a abrir la app sigue desde el archivo, sin internet");
    if (!ok) failures++;
  }

  static int emptyLoop() throws Exception {
    AtomicInteger n = new AtomicInteger();
    open("v", n, "vacio");
    Thread.sleep(3000);
    return n.get();
  }
}

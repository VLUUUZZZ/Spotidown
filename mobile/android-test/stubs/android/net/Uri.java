package android.net;
// Lo único de Android que usa NetCache.java (para leer el itag de la dirección)
public class Uri {
  private String s;
  public static Uri parse(String s) { Uri u = new Uri(); u.s = s; return u; }
  public String getQueryParameter(String k) {
    for (String p : s.substring(s.indexOf('?') + 1).split("&")) if (p.startsWith(k + "=")) return p.substring(k.length() + 1);
    return null;
  }
}

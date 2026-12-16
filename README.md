# Spotidown

Reproductor de música personal. Este repo junta las dos versiones:

- **Escritorio** (Electron): la raíz del repo
- **Celular** (Android, Capacitor): la carpeta `mobile/`, que usa la misma interfaz

## Escritorio

```
npm install
npm start
npm test
```

Para el análisis de audio y la voz Dalia hace falta `ffmpeg` (junto a la app, en la carpeta de arriba o instalado en el sistema).

## Celular

Primero `npm install` en la raíz (de ahí salen los modelos y onnxruntime-web) y luego, con JDK 17 y el SDK de Android:

```
npm run movil:instalar
npm run movil:apk        # APK en mobile/android/app/build/outputs/apk/debug/
```

## Lo que pasó del celular al escritorio

| Escritorio | De dónde viene (mobile/) | Qué hace |
|---|---|---|
| `internet.js` | `InternetPlugin.java`, `api-mobile.js` | Buscar, escuchar y descargar música de internet, álbumes, relacionadas, letras, catálogo |
| `net-cache.js` | `NetCache.java` | Baja la canción mientras suena y aguanta cortes de red |
| `covers-hd.js` | `src/covers-hd.js` | Carátulas en alta resolución |
| `artist-info.js` | `api-mobile.js` (artistInfo) | Foto y fans del artista |
| `desk-ui.js` | `src/mobile-ui.js` | Explorar todo, avisos, Acerca del artista, sugerencias del DJ |
| `lastfm.js`, `musicinfo.js` | `src/lastfm-web.js` | Artistas parecidos |
| `gemini.js`, `main.js` | `src/gemini-web.js`, `src/youtube-web.js` | Límite de 6 s para la voz en vivo; no guardar "sin video" cuando YouTube no contestó |

Las descargas quedan en `Música/Spotidown`.

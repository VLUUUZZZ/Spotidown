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

Con Electron 45 el programa de Electron ya no se baja con `npm install`: se baja la primera vez que corres `npm start`.

### Instalador (Linux)

```
npm run instalador      # dist/music-player_1.0.0_amd64.deb
sudo apt install ./dist/music-player_1.0.0_amd64.deb
```

Queda en el menú como **Spotidown** y en la terminal como `spotidown`, con el sandbox de Chromium (sin `--no-sandbox`). Usa los mismos datos que `npm start` (`~/.config/music-player`).

### Pruebas

`npm test` corre las del backend (descargas, caché, letras) y las de la interfaz (`test/ui.test.js`): éstas abren la app de verdad, escondida y sin sonido, con canciones de prueba generadas con `ffmpeg` y en carpetas temporales (no tocan tu música). Para probar la versión empaquetada: `SPOTIDOWN_BIN=dist/linux-unpacked/spotidown node --test test/ui.test.js`.

### Cómo está armada la interfaz

La interfaz está en `ui/`, un archivo por sección (inicio, búsqueda, reproducción, DJ, letras…). `index.html` los carga en orden y comparten sus variables, así que **el orden importa**: un archivo no puede usar al cargar algo que se define en uno de más abajo (dentro de funciones sí).

### Letras

Si una canción no tiene letra se busca en lrclib; si tampoco está, Whisper la escucha y la escribe solo, a partir de 20 s de canción, en un proceso aparte con prioridad baja y 4 núcleos (~1.5 min por canción). El modelo (~240 MB) se baja la primera vez.

## Celular

Primero `npm install` en la raíz (de ahí salen los modelos y onnxruntime-web) y luego, con JDK 17 y el SDK de Android:

```
npm run movil:instalar
npm run movil:apk        # APK en mobile/android/app/build/outputs/apk/debug/
```

## Lo mismo en las tres versiones

Lo que se toca está en `ui/` y es el mismo código para todos; cada sistema sólo cambia cómo se llega:

| Función | Escritorio | Android | iPhone |
|---|---|---|---|
| "Oye Nat" y dictado | Whisper en la compu (~77 MB la primera vez) | Dictado del sistema | Dictado del sistema |
| Al ritmo de tu paso | Escoges caminando, trotando o corriendo | Sensor de movimiento | Sensor de movimiento |
| Accesos rápidos (`spotidownapp://…`, `ui/enlaces.js`) | Clic derecho en el ícono | Mantener el ícono y widget | Mantener el ícono, Atajos y Siri |
| Compartir tarjetas | Se guarda la imagen | Menú de compartir | Menú de compartir |
| Música tuya | Carpeta Música | Carpeta Music | Archivos → Spotidown |
| Canciones de internet | Se bajan completas mientras suenan (`net-cache.js`) | Igual (`NetCache.java`) | Igual (`internet-ios.js`), y si YouTube deja de confiar en la sesión de BotGuard se pide otra |
| Repetir una de internet | Las últimas 15 siguen guardadas al cerrar la app | Igual | Igual |
| Al acabarse la fila | Sigue con parecidas (tuyas o la radio de YouTube Music) | Igual | Igual |
| Controles del sistema | Teclas multimedia y MPRIS | Notificación y pantalla de bloqueo | Pantalla de bloqueo y Centro de control |

Sólo en escritorio: Claude como cerebro de Nat, la voz Dalia y el análisis de audio de canciones nuevas (los celulares usan el que ya hizo la compu).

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

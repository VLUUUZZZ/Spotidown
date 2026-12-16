# Spotidown móvil (Android)

La app de Android de Spotidown, hecha con Capacitor. Usa la **misma interfaz** que la versión de
escritorio (`index.html`, `renderer.js`, `styles.css`, en la raíz del repo): esta carpeta sólo trae lo
propio del celular.

- `src/api-mobile.js` — hace en Android lo que en escritorio hacen `preload.js` + `main.js`
- `src/mobile.css` — acomodo para pantalla de celular (mini reproductor, barra de abajo)
- `android/app/src/main/java/.../MusicPlugin.java` — busca la música del celular y lee carátulas y letras

## Compilar

Antes, `npm install` en la raíz del repo. Luego, en esta carpeta:

```
npm install
npm run apk         # APK en android/app/build/outputs/apk/debug/app-debug.apk
```

JDK 17 (Capacitor 6).

# Spotidown móvil (Android y iPhone)

La app de celular de Spotidown, hecha con Capacitor. Usa la **misma interfaz** que la versión de
escritorio (`index.html`, `ui/`, `styles.css`, en la raíz del repo): esta carpeta sólo trae lo
propio del celular.

- `src/api-mobile.js` — hace en el celular lo que en escritorio hacen `preload.js` + `main.js`
- `src/mobile.css` — acomodo para pantalla de celular (mini reproductor, barra de abajo)
- `src/whisper-web.js` — genera la letra de las canciones que no tienen (Whisper base, dentro del celular)
- `android/app/src/main/java/.../MusicPlugin.java` — busca la música del celular y lee carátulas y letras
- `android/app/src/main/java/.../InternetPlugin.java` — música de internet con NewPipe
- `src/ios/` — lo mismo para el iPhone (que no tiene NewPipe): internet con youtubei.js + PO token
  (como en la compu, con `yt-music.js` de la raíz) y tu música de la carpeta de la app en Archivos
- `ios/App/App/AppDelegate.swift` — audio con la pantalla apagada y la vista escondida del PO token

Los textos compartidos con escritorio: `yt-music.js` (búsqueda, álbumes, formatos) y `lyrics-find.js`
(buscar letras en lrclib), en la raíz.

## Compilar para Android

Antes, `npm install` en la raíz del repo. Luego, en esta carpeta:

```
npm install
npm run apk         # Windows
npm run apk-linux   # Linux / Mac
```

El APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`. JDK 17 (Capacitor 6).

## Compilar para iPhone (en una Mac)

Sólo se puede en una Mac con Xcode. Con un Apple ID normal (gratis) basta para instalarla en tu iPhone.

1. Instala **Xcode** desde la App Store (ábrelo una vez y acepta todo), **Node 20 o más nuevo**
   (https://nodejs.org) y **CocoaPods**: `sudo gem install cocoapods` (o `brew install cocoapods`).
2. Baja el repo y entra:
   ```
   git clone https://github.com/VLUUUZZZ/Spotidown.git
   cd Spotidown
   npm install
   cd mobile
   npm install
   ```
3. Arma la app y ábrela en Xcode:
   ```
   npm run build
   npx cap sync ios        # copia la app y corre "pod install"
   npx cap open ios        # abre Xcode
   ```
   (`npm run ios` hace los tres pasos.)
4. En Xcode:
   - Arriba a la izquierda, clic en **App** (el ícono azul) → pestaña **Signing & Capabilities**.
   - **Team**: "Add an Account…" y entra con tu Apple ID; luego elige "(tu nombre) (Personal Team)".
   - Si dice que el **Bundle Identifier** ya está ocupado, cámbialo por algo tuyo, por ejemplo
     `com.tunombre.spotidown`.
5. Conecta el iPhone con cable, desbloquéalo y dale **Confiar** en esta computadora. Arriba en Xcode
   elige tu iPhone y dale ▶ (Run).
6. La primera vez el iPhone no la deja abrir: en el iPhone ve a **Ajustes → General → VPN y gestión
   de dispositivos**, toca tu Apple ID y **Confiar**. En iOS 16 o más nuevo también hay que prender
   **Ajustes → Privacidad y seguridad → Modo de desarrollador** (se reinicia).
7. Con Apple ID gratis la app **caduca a los 7 días**: para renovarla, conecta el iPhone y dale ▶ otra vez
   en Xcode (no se borra nada).

### Tu música en el iPhone

iOS no deja a otras apps leer la música de la app Música, así que Spotidown usa su propia carpeta:
en la app **Archivos → En mi iPhone → Spotidown** pon tus canciones (desde la Mac con Finder → tu
iPhone → Archivos, por AirDrop o copiándolas en Archivos). Las que bajes de internet también quedan
ahí, en `Spotidown/`.

### Si algo cambia en el código

Después de cambiar algo en la raíz o en `mobile/src`, vuelve a correr `npm run build && npx cap sync ios`
y dale ▶ en Xcode.

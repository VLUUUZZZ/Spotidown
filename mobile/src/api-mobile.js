// window.api del celular (Android y iPhone): lo mismo que en escritorio hacen preload.js + main.js, con
// lo que da cada sistema (Capacitor). La interfaz (ui/) es la misma; sólo cambia esta capa.
//
// Ya está todo lo de escritorio: tu música, carátulas y letras, música de internet y descargas, Last.fm
// (o MusicBrainz e iTunes sin key), DJ Nat con Gemini (lastfm-web.js, gemini-web.js), clima, Canvas
// (youtube-web.js) y Whisper. Sólo en la compu: Claude como cerebro de Nat, la voz Dalia y analizar el
// audio de canciones nuevas (los teléfonos usan lo que ya analizó la compu: build.mjs lo mete en la app).
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core'
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem'
import { MediaSession } from '@jofr/capacitor-media-session'
import { App } from '@capacitor/app'
import { Share } from '@capacitor/share'
import { TextToSpeech } from '@capacitor-community/text-to-speech'
import { createLastfm } from './lastfm-web.js'
import { createGemini, weatherFor } from './gemini-web.js'
import { getJson, toBase64, readJson, writeJson } from './store.js'
import { ytVideos } from './youtube-web.js'
import { songKey } from './song-key.mjs'
import { hdCover } from './covers-hd.js'
import { setupMobileUiWhenReady, goBack } from './mobile-ui.js'
import { createLyricsFinder } from '../../lyrics-find.js'
import { buildLrc } from '../../lyrics-gen.js'

// Volumen de la música siempre al 100 % (el original): el volumen lo ponen los botones del celular.
// renderer.js arrancaba en 66 % (el de escritorio) y se oía más bajito que en otros reproductores.
try { localStorage.setItem('sd.volume', '1') } catch {}

// En el iPhone no hay MusicPlugin ni InternetPlugin (son de Android): ios.js (src/ios/) hace lo mismo
// con youtubei.js y la carpeta de la app en Archivos; se carga sólo ahí, la primera vez que se usa
const IOS = Capacitor.getPlatform() === 'ios'
let iosLoad = null
const loadIos = () => iosLoad || (iosLoad = new Promise((ok, bad) => {
  const s = document.createElement('script')
  s.src = 'ios.js'
  s.onload = () => ok(window.__ios)
  s.onerror = () => bad(new Error('no cargó ios.js'))
  document.head.appendChild(s)
}))
// (los errores van al registro del iPhone: se leen desde la compu con idevicesyslog)
const iosPlugin = name => new Proxy({}, { get: (_, m) => (...a) => loadIos().then(x => x[name][m](...a)).catch(e => {
  console.error(`[ios] ${name}.${m}:`, e?.message || e, e?.stack || '')
  throw e
}) })
// android/.../MusicPlugin.java (en la compu, para ver el diseño, se puede simular con window.__musicWeb)
const Music = IOS ? iosPlugin('Music') : registerPlugin('Music', { web: () => window.__musicWeb })
// Música de internet (InternetPlugin.java)
const Internet = IOS ? iosPlugin('Internet') : registerPlugin('Internet')
if (IOS) {
  // Los mensajes de la app al registro del iPhone (se leen desde la compu con idevicesyslog)
  const NativeLog = registerPlugin('NativeLog')
  const show = x => x instanceof Error ? (x.stack || x.message) : typeof x === 'object' ? (() => { try { return JSON.stringify(x).slice(0, 400) } catch { return String(x) } })() : String(x)
  for (const k of ['log', 'warn', 'error']) {
    const orig = console[k].bind(console)
    console[k] = (...a) => { orig(...a); NativeLog.log({ text: k + ': ' + a.map(show).join(' ').slice(0, 1500) }).catch(() => {}) }
  }
  window.addEventListener('error', e => console.error('error', e.message, e.filename, e.lineno))
  window.addEventListener('unhandledrejection', e => console.error('promesa', e.reason))
  // Audio como reproductor de música: con el motor de audio de la app el iPhone lo ponía como "ambiente"
  // y se callaba con el botón de silencio
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch {}
}
// Lo de internet se deja listo a los pocos segundos de abrir (cuando la app ya se pintó)
if (IOS) setTimeout(() => Internet.warm().catch(() => {}), 4000)
let netLyricsCache = null
// Letras igual que en la compu (lyrics-find.js): lrclib con el título limpio, luego con el primer
// artista y luego por texto; las fallas no se guardan (se reintenta la próxima vez)
const lyricsFinder = createLyricsFinder({
  Online: window.Online,
  getJson: async url => {
    const r = await CapacitorHttp.get({ url, headers: { 'User-Agent': 'Spotidown (app personal)' }, connectTimeout: 15000, readTimeout: 15000 })
    return { status: r.status, data: typeof r.data === 'string' ? JSON.parse(r.data || 'null') : r.data }
  },
})
// La letra que pusiste tú (o que generó Whisper): va antes que todo, como my-lyrics.json en la compu
let myLyrics = null
const myLyricsLoad = async () => myLyrics || (myLyrics = await readJson('my-lyrics.json', {}))
// Whisper (whisper-web.js en un Web Worker): una canción a la vez
const lyricsGenListeners = []
let lyricsGenFor = null
let netMeta = null
const netMetaLoad = async () => netMeta || (netMeta = await readJson('net-meta.json', {}))

// ── Archivos de la app (en escritorio: la carpeta userData) ──────────────────
// (readJson y writeJson: store.js)

// Análisis de las mezclas que se va midiendo en el celular
const mixPending = {}
let mixTimer = null
async function flushMix() {
  mixTimer = null
  const store = await readJson('mix-features.json', { songs: {} })
  Object.assign(store.songs, mixPending)
  for (const k of Object.keys(mixPending)) delete mixPending[k]
  await writeJson('mix-features.json', store)
}

// ── iPhone: cada instalación nueva (Impactor) le cambia la carpeta a la app ──
// …/Data/Application/<otra>/Documents/…: tus me gusta, historial, títulos, carátulas y letras de las descargadas
// estaban guardados con la carpeta vieja y la app ya no los encontraba. Al abrir se cambian a la de ahora
// (una vez por instalación) y se vuelve a cargar para que la interfaz los lea ya bien
if (IOS) (async () => {
  try {
    const uri = (await Filesystem.getUri({ path: '', directory: Directory.Documents })).uri
    const cur = /\/Data\/Application\/([0-9A-F-]{36})\//i.exec(uri)?.[1]
    if (!cur || localStorage.getItem('sd.container') === cur) return
    const to = `/Data/Application/${cur}/`, fix = t => t.replace(/\/Data\/Application\/[0-9A-F-]{36}\//gi, to)
    let changed = false
    for (const k of Object.keys(localStorage)) {
      const v = localStorage.getItem(k)
      if (v && fix(v) !== v) { localStorage.setItem(k, fix(v)); changed = true }
    }
    for (const name of ['net-meta.json', 'music-cache.json', 'my-lyrics.json', 'net-lyrics.json', 'mix-features.json', 'internet-songs.json']) {
      const r = await Filesystem.readFile({ path: name, directory: Directory.Data, encoding: Encoding.UTF8 }).catch(() => null)
      if (r && fix(r.data) !== r.data) { await writeJson(name, JSON.parse(fix(r.data))); changed = true }
    }
    localStorage.setItem('sd.container', cur)
    if (changed) location.reload()
  } catch (e) { console.error('carpeta nueva', e) }
})()

// ── Música: una sola búsqueda en el celular sirve para la caché y la lista ───
let scanPromise = null
function scanOnce() {
  if (!scanPromise) {
    scanPromise = Music.scan().then(r => r.songs)   // (si falla, la interfaz deja la música que ya se veía)
    // La siguiente vez (al volver a la app) se vuelve a buscar
    scanPromise.catch(() => {}).then(() => setTimeout(() => { scanPromise = null }, 2000))
  }
  return scanPromise
}

// Lista de la última vez guardada en localStorage (se lee al instante): al abrir la app sale ya,
// y la búsqueda de verdad (~1.7 s) va unos segundos después; si encontró algo distinto, se refresca
const SNAP = 'music-snap'
let snap = null
try { snap = JSON.parse(localStorage.getItem(SNAP)) } catch {}
const snapFiles = cache => Object.entries(cache.songs).map(([path, c]) => ({ path, mtime: c.mtime }))
const snapSig = cache => Object.entries(cache.songs).map(([p, c]) => p + '|' + c.mtime + '|' + (c.cover || '')).join(';')
function saveSnap(cache) {
  try { localStorage.setItem(SNAP, JSON.stringify(cache)) } catch (e) { console.error('snap', e) }
}
async function realCache() {
  // La caché trae título, artista… de lo que ya se leyó; lo nuevo se llena con lo que
  // Android ya sabe de cada canción (así la lista sale completa desde el primer momento)
  const [cache, found] = await Promise.all([readJson('music-cache.json', { version: 1, songs: {} }), scanOnce().catch(e => { console.error('scan', e); return [] })])
  for (const s of found) {
    const c = cache.songs[s.path]
    if (!c || c.mtime !== s.mtime) {
      cache.songs[s.path] = { title: s.title, artist: s.artist, album: s.album, duration: s.duration, mtime: s.mtime }
    }
    // Carátula ya guardada en el celular: sale desde que abre la app
    cache.songs[s.path].cover = s.cover ? window.api.fileUrl(s.cover) : null
  }
  return cache
}
let fastCache = !!snap?.songs, fastFiles = fastCache
function checkLater() {
  if (fastCache || fastFiles) return
  setTimeout(async () => {
    const real = await realCache(), list = await scanOnce().catch(() => null)
    if (!list) return
    const found = new Set(list.map(x => x.path))
    for (const p of Object.keys(real.songs)) if (!found.has(p)) delete real.songs[p]
    if (snapSig(real) === snapSig(snap)) return
    saveSnap(real)
    for (const cb of listeners.library) cb()
  }, 4000)
}

// ── Botones de la notificación / pantalla de bloqueo ─────────────────────────
// renderer.js usa navigator.mediaSession como en escritorio; aquí se manda al plugin nativo
// (que además mantiene la app viva mientras suena)
const handlers = {}
let metaSeq = 0
// La notificación sale hasta que algo suena por primera vez (antes, al abrir la app salía un
// reproductor gris vacío: la app avisaba "en pausa" y el plugin la creaba)
let started = false, lastMeta = null
const mediaSessionShim = {
  set metadata(m) {
    if (!m) return
    lastMeta = m
    if (!started) return
    const seq = ++metaSeq   // si cambias de canción rápido, gana la última
    // El título y el artista van al instante; la carátula después (antes se esperaba a bajarla y, si la
    // red se atoraba, la notificación se quedaba con lo de antes: "DJ Nat · Preparando tu música")
    const text = { title: m.title, artist: m.artist, album: m.album }
    MediaSession.setMetadata({ ...text, artwork: [] }).catch(() => {})
    const art = [...(m.artwork || [])][0]
    if (!art?.src) return
    const limit = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('tardó')), ms))])
    const get = async u => { const r = await limit(fetch(u), 5000); if (!r.ok) throw new Error('http ' + r.status); const b = await r.blob(); if (!b.size) throw new Error('vacía'); return b }
    const external = /^https?:\/\/(?!localhost)/.test(art.src)
    const load = async () => {
      // (de internet: si no se deja bajar directo, por la app)
      const blob = await get(art.src).catch(e => external && !IOS ? get(location.origin + '/_net_?u=' + encodeURIComponent(art.src)) : Promise.reject(e))
      return await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(blob) })
    }
    const attempt = tries => load().then(src => {
      if (seq === metaSeq) MediaSession.setMetadata({ ...text, artwork: [{ ...art, src }] }).catch(() => {})
    }).catch(e => {
      // para revisar si vuelve a fallar: qué canción y qué imagen
      try {
        const log = JSON.parse(localStorage.getItem('cover-log') || '[]')
        log.push({ at: Date.now(), title: m.title, src: String(art.src).slice(0, 200), err: 'notif ' + e.message })
        localStorage.setItem('cover-log', JSON.stringify(log.slice(-30)))
      } catch {}
      if (tries > 0 && seq === metaSeq) setTimeout(() => seq === metaSeq && attempt(tries - 1), 10000)   // otra vez en 10 s
    })
    attempt(1)
  },
  get metadata() { return null },
  set playbackState(s) {
    if (!started && s !== 'playing') return
    if (!started) {
      started = true
      if (lastMeta) mediaSessionShim.metadata = lastMeta
      setupExtraButtons()
    }
    MediaSession.setPlaybackState({ playbackState: s }).catch(() => {})
  },
  get playbackState() { return 'none' },
  ownPosition: true,   // (setupExtraButtons manda por dónde va)
  setActionHandler(action, fn) {
    handlers[action] = fn
    MediaSession.setActionHandler({ action }, fn ? d => fn(d) : null).catch(() => {})
  },
  setPositionState(p) { if (started) MediaSession.setPositionState(p || {}).catch(() => {}) },
}

// Si sales de la app con la música en pausa, se quita la notificación (y la isla): antes se quedaba
// la canción ahí como si siguiera sonando. Al darle play otra vez vuelve a salir. (Si pausas desde
// la notificación con la app cerrada, se queda para que puedas volver a darle play.)
// Sólo se quita la notificación: la sesión sigue viva para que el play de los audífonos despierte
// la app como en otros reproductores (antes con 'none' se apagaba todo y ya no respondía)
document.addEventListener('visibilitychange', () => {
  const audio = document.getElementById('audio')
  if (!document.hidden || !started || !audio?.paused || window.sd?.dj?.on) return
  MediaSession.hideNotification().catch(() => {})
})

// Se desconectaron los audífonos (Bluetooth o de cable): se pausa como en otros reproductores,
// en lugar de seguir sonando por la bocina. Lo avisa MusicPlugin.java
if (Capacitor.isNativePlatform()) Music.addListener('noisy', () => {
  const audio = document.getElementById('audio')
  if (audio && !audio.paused) (handlers.pause || (() => audio.pause()))()
  document.getElementById('dj-voice')?.pause()
}).catch?.(() => {})

// Llamadas: MusicPlugin.java avisa cuando el celular timbra o entra a una llamada ("pause") y cuando
// cuelgas ("resume"). Se pausa y, si la pausó la llamada, al colgar sigue sola
if (Capacitor.isNativePlatform()) {
  let byCall = false
  Music.addListener('focus', ({ state }) => {
    const a = document.getElementById('audio')
    if (!a) return
    if (state === 'pause') {
      if (!a.paused) { byCall = true; (handlers.pause || (() => a.pause()))() }
      document.getElementById('dj-voice')?.pause()
    } else if (state === 'resume' && byCall) {
      byCall = false
      if (a.paused) (handlers.play || (() => a.play()))()
    }
  }).catch?.(() => {})
}

// Botones extra de la notificación, a la derecha (MediaSessionService.java, parche en patches/):
// aleatorio (con puntito si está prendido) y DJ (si está sonando el DJ cambia la vibra; si no, lo arranca)
function setupExtraButtons() {
  // Por dónde va la canción (renderer.js no lo manda: en escritorio no hace falta). Con esto la
  // barra de la notificación y de la isla avanza sola; se manda al cambiar algo y cada 5 s.
  const audio = document.getElementById('audio')
  const sendPos = () => {
    const duration = window.getDur()   // la real (el archivo puede decir de más)
    if (!duration || !isFinite(duration)) return
    MediaSession.setPositionState({ duration, position: Math.min(audio.currentTime, duration), playbackRate: audio.paused ? 0 : audio.playbackRate }).catch(() => {})
  }
  for (const ev of ['play', 'pause', 'seeked', 'durationchange', 'ratechange']) audio.addEventListener(ev, sendPos)
  setInterval(() => { if (!audio.paused) sendPos() }, 5000)
  sendPos()
  const shuffleBtn = document.getElementById('btn-shuffle')
  const syncShuffle = () => MediaSession.setShuffle({ on: shuffleBtn.classList.contains('active') }).catch(() => {})
  syncShuffle()
  new MutationObserver(syncShuffle).observe(shuffleBtn, { attributes: true, attributeFilter: ['class'] })
  MediaSession.setActionHandler({ action: 'shuffle' }, () => shuffleBtn.click()).catch(() => {})
  MediaSession.setActionHandler({ action: 'dj' }, () => {
    const sd = window.sd
    if (sd.dj.on) sd.djSwitch('botón DJ de la notificación')
    else sd.djStart()
  }).catch(() => {})
}
// (en el iPhone no: el plugin no existe en iOS y WebKit ya pone la canción en la pantalla de bloqueo)
if (Capacitor.isNativePlatform() && !IOS) {
  Object.defineProperty(navigator, 'mediaSession', { value: mediaSessionShim, configurable: true })
}
// El WebView de Android no trae MediaMetadata: renderer.js tronaba al darle play (antes de
// cargar la canción) y no sonaba nada
if (!window.MediaMetadata) {
  window.MediaMetadata = class MediaMetadata {
    constructor({ title = '', artist = '', album = '', artwork = [] } = {}) {
      Object.assign(this, { title, artist, album, artwork })
    }
  }
}

// ── Avisos al renderer ───────────────────────────────────────────────────────
const listeners = { library: [], audioResult: [], audioProgress: [], djChunk: [] }
// Al regresar a la app se revisa si hay música nueva (en escritorio lo avisa el watcher)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') for (const cb of listeners.library) cb()
})

// Como en main.js: los errores viajan como { error } para que el renderer decida el respaldo
const wrap = fn => (...a) => Promise.resolve().then(() => fn(...a)).then(v => ({ ok: v }), e => ({ error: e.message }))

const lastfm = createLastfm()
const gemini = createGemini()

// Voz de respaldo: la de Android (el WebView no trae speechSynthesis y Dalia necesita algo que
// el celular no puede abrir). renderer.js usa speechSynthesis cuando no hay archivo de voz.
// (con defineProperty: en el iPhone el navegador sí trae speechSynthesis y no deja reemplazarlo con "=";
// Nat le pasaba la frase a la de WebKit, que no la aceptaba, y se quedaba "hablando" en silencio)
if (Capacitor.isNativePlatform()) {
  const set = (k, v) => Object.defineProperty(window, k, { value: v, configurable: true, writable: true })
  set('SpeechSynthesisUtterance', class { constructor(text) { this.text = text; this.rate = 1; this.lang = 'es-MX' } })
  set('speechSynthesis', {
    getVoices: () => [],
    cancel: () => { TextToSpeech.stop().catch(() => {}) },
    speak: u => {
      TextToSpeech.speak({ text: u.text, lang: 'es-MX', rate: u.rate || 1, pitch: 1.05, category: 'playback' })
        .then(() => u.onend?.(), () => u.onerror?.())
    },
  })
}

// Enlaces spotidownapp://… (Atajos, Siri, accesos del ícono, widget): cuando la interfaz ya está lista
if (Capacitor.isNativePlatform()) {
  const deep = url => { const run = () => window.__deepLink ? setTimeout(() => window.__deepLink(url), 300) : setTimeout(run, 300); run() }
  App.addListener('appUrlOpen', e => e?.url && deep(e.url))
  App.getLaunchUrl().then(r => r?.url && deep(r.url)).catch(() => {})
}

// En el celular los paneles tapan toda la pantalla: al abrir la app se empieza en Inicio
try { localStorage.setItem('sd.rightMode', 'null') } catch {}

// ── Pantalla de celular (barra de abajo, Buscar, mini reproductor): mobile-ui.js ──
setupMobileUiWhenReady()
// Botón "atrás" de Android: cierra lo de encima o regresa; en Inicio la app se va a segundo
// plano sin cerrarse (la música sigue), como Spotify
// Un "atrás" a la vez: a veces llegaba dos veces seguidas (con el gesto) y el segundo, mientras
// Reproduciendo todavía bajaba, te regresaba a la página anterior (un álbum o un artista)
let lastBack = 0
if (Capacitor.isNativePlatform()) App.addListener('backButton', () => {
  const now = Date.now()
  if (now - lastBack < 450) return
  lastBack = now
  if (!goBack()) App.minimizeApp()
})

window.api = {
  // Imagen (resumen del mes, tarjeta de una canción) → menú de compartir del teléfono (WhatsApp, historias…)
  shareText: wrap(text => Share.share({ text })),
  // (ntfy.sh no deja mandar desde la página: va por la parte nativa, sin "Origin")
  jamSend: async (topic, body) => { try { return (await CapacitorHttp.post({ url: 'https://ntfy.sh/' + topic, data: body, headers: { 'content-type': 'text/plain' } })).status < 300 } catch { return false } },
  shareImage: wrap(async (dataUrl, name, text) => {
    const r = await Filesystem.writeFile({ path: name, data: dataUrl.split(',')[1], directory: Directory.Cache })
    await Share.share({ title: text || 'Spotidown', text: text || '', files: [r.uri] })
    return true
  }),
  // Música
  getMusicDir: async () => '/storage/emulated/0/Music',
  // MainActivity.java sirve /_music_/<ruta> (bien hecho para adelantar la canción)
  // (en el iPhone, el archivo directo: iOS sí deja adelantar la canción)
  fileUrl: p => Capacitor.isNativePlatform() && !IOS ? location.origin + '/_music_' + p.split('/').map(encodeURIComponent).join('/') : Capacitor.convertFileSrc(p),
  loadCache: async () => {
    const withNet = async c => {
      // las descargadas de internet siempre con su título y artista guardados (no el nombre del archivo)
      const m = await netMetaLoad()
      for (const [p, d] of Object.entries(m)) {
        const s = c.songs?.[p] || c.songs?.[p.replace('file:///var/', 'file:///private/var/')]
        if (s) Object.assign(s, { title: d.title || s.title, artist: d.artist || s.artist })
      }
      return c
    }
    if (fastCache) { fastCache = false; checkLater(); return withNet(structuredClone(snap)) }
    const cache = await realCache()
    saveSnap(cache)
    return withNet(cache)
  },
  saveCache: cache => { saveSnap(cache); return writeJson('music-cache.json', cache) },
  scanMusic: async () => {
    if (fastFiles) { fastFiles = false; checkLater(); return snapFiles(snap) }
    return (await scanOnce()).map(s => ({ path: s.path, mtime: s.mtime }))
  },
  // DJ preparando / hablando sin música todavía: notificación "DJ Nat" y la app despierta (si no,
  // con la pantalla apagada Android la dormía y no ponía nada hasta prenderla)
  djBusy: on => {
    Music.keepAwake({ on }).catch(() => {})
    const audio = document.getElementById('audio')
    if (on) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'DJ Nat', artist: 'Preparando tu música', album: 'Spotidown' })
      navigator.mediaSession.playbackState = 'playing'
    } else if (audio.paused) navigator.mediaSession.playbackState = 'paused'
  },
  // Cortes en la voz del DJ (las últimas 100 veces que habló), para saber si es el internet
  djVoiceLog: e => {
    try {
      const log = JSON.parse(localStorage.getItem('dj-voice-log') || '[]')
      log.push({ at: Date.now(), net: navigator.connection?.effectiveType, ...e })
      localStorage.setItem('dj-voice-log', JSON.stringify(log.slice(-100)))
    } catch {}
  },
  // Carátula grande para Reproduciendo y las portadas (covers-hd.js)
  hdCover: song => hdCover(Music, song, window.api.fileUrl),
  readMeta: async path => {
    const m = await Music.readMeta({ path })
    if (m.cover && !m.cover.startsWith('data:')) m.cover = window.api.fileUrl(m.cover)
    // Descargada de internet: título, artista, carátula y letra guardados al bajarla
    // (en el iPhone las bajadas antes quedaron anotadas con /var en lugar de /private/var)
    const metas = await netMetaLoad()
    const d = metas[path] || metas[path.replace('file:///private/var/', 'file:///var/')]
    if (d) {
      Object.assign(m, { title: d.title || m.title, artist: d.artist || m.artist, album: d.album || m.album })
      if (!m.cover && d.cover) m.cover = d.cover
      if (!m.lyrics && d.lyrics) m.lyrics = window.Online.cleanLyrics(d.lyrics)
    }
    const mine = (await myLyricsLoad())[path]
    if (mine) m.lyrics = mine
    return m
  },
  onLibraryChanged: cb => listeners.library.push(cb),

  // Ventana: en el celular no hay
  winClose: () => {}, winMinimize: () => {}, winMaximize: () => {},
  openExternal: url => window.open(url, '_blank'),

  // Last.fm (géneros, moods y radio)
  // (como en escritorio: sin key igual hay géneros, de MusicBrainz e iTunes)
  lastfmStatus: async () => ({ hasKey: true, lastfm: lastfm.hasKey(), source: lastfm.hasKey() ? 'Last.fm' : 'MusicBrainz e iTunes' }),
  lastfmSetKey: key => lastfm.setKey(key),
  lastfmCached: () => lastfm.cached(),
  lastfmTags: q => lastfm.tags(q),
  lastfmSimilar: q => lastfm.similar(q),
  lastfmSimilarArtists: artist => lastfm.similarArtists(artist),

  // ── Música de internet (InternetPlugin.java, con NewPipeExtractor) ──
  netOnline: () => navigator.onLine,
  netSearch: async (q, pages = 1) => (await Internet.search({ q, pages })).items.map(it => window.Online.toSong(it)),
  netAlbums: async q => (await Internet.albums({ q })).items.map(a => ({ ...a, thumb: window.Online.fixThumb(a.thumb) })),
  netAlbum: async (url, album) => (await Internet.album({ url })).items.map(it => ({ ...window.Online.toSong(it), album: album || '' })),
  netRelated: async id => (await Internet.related({ id })).items.map(it => window.Online.toSong(it)),
  // Lo que sigue solo al acabarse la fila. En Android las "relacionadas" son videos de YouTube (de todo, no
  // sólo música): se pide la radio de YouTube Music de la canción, que es una lista
  netRadio: async id => {
    if (IOS) return window.api.netRelated(id)
    const r = await Internet.album({ url: `https://www.youtube.com/watch?v=${id}&list=RDAMVM${id}` })
    return r.items.map(it => window.Online.toSong(it)).filter(s => s.id !== id)
  },
  // El enlace pasa por la app (MainActivity /_net_): directo de googlevideo el motor de audio lo dejaba mudo
  netStream: async id => {
    const r = await Internet.stream({ id, quality: localStorage.getItem('sd.netQuality')?.replace(/"/g, '') || 'normal' })
    // en el iPhone por la propia app (NetProxy en AppDelegate.swift): directo a googlevideo el motor de
    // audio la recibía en silencio (otro dominio)
    if (IOS) return r.local ? r : { ...r, url: 'spotidown://net?u=' + encodeURIComponent(r.url) }
    // con el id: la app la baja completa mientras suena (NetCache.java) y un cambio de red no la para
    return { ...r, url: location.origin + '/_net_?u=' + encodeURIComponent(r.url) + '&id=' + encodeURIComponent(id) }
  },
  // (iPhone) la dirección de la canción ya bajada completa al teléfono, o null
  netLocal: async id => IOS ? (await Internet.local({ id }).catch(() => null))?.url || null : null,
  netCatalog: () => readJson('internet-songs.json', { version: 1, songs: {} }),
  netCatalogSave: cat => writeJson('internet-songs.json', cat),
  // Descargar: el audio a Music/Spotidown (InternetPlugin) y aquí título, artista, carátula y letra
  netDownload: async song => {
    const name = (song.artist ? song.artist + ' - ' : '') + song.title
    const { path } = await Internet.download({ id: song.id, name })
    if (!path) throw new Error('no se supo dónde quedó el archivo')
    // la carátula en su propio archivo (dentro de un solo JSON hacía lenta la app al abrir)
    let cover = null
    try {
      const r = await CapacitorHttp.get({ url: song.cover, responseType: 'blob', connectTimeout: 10000, readTimeout: 15000 })
      if (r.status === 200 && r.data) {
        const file = 'covers-net/' + song.id + '.jpg'
        await Filesystem.writeFile({ path: file, directory: Directory.Data, data: r.data, recursive: true })
        cover = Capacitor.convertFileSrc((await Filesystem.getUri({ path: file, directory: Directory.Data })).uri)
      }
    } catch {}
    const lyrics = await window.api.netLyrics(song).catch(() => null)
    const meta = await netMetaLoad()
    meta[path] = { title: song.title, artist: song.artist, album: song.album || '', cover, lyrics: lyrics || '', from: song.path }
    await writeJson('net-meta.json', meta)
    return { path }
  },
  onNetProgress: cb => { Internet.addListener('downloadProgress', d => cb(d)) },
  // Letra de lrclib (como el Downloader): sincronizada de duración más cercana; se guarda por canción
  netLyrics: async song => {
    const mine = (await myLyricsLoad())[song.path]
    if (mine) return mine
    const cache = netLyricsCache || (netLyricsCache = await readJson('net-lyrics.json', {}))
    // antes se guardaba también "no hay" (null) y ya nunca se volvía a buscar: ésas se intentan otra vez
    if (cache[song.path]) return window.Online.cleanLyrics(cache[song.path])
    try {
      const lrc = await lyricsFinder.lookup(song)
      if (lrc) { cache[song.path] = lrc; writeJson('net-lyrics.json', cache) }
      return lrc
    } catch { return null }
  },
  // Poner la letra a mano: buscar en lrclib, guardar la tuya (vacía la quita)
  findLyrics: q => lyricsFinder.find(q),
  myLyrics: async songPath => (await myLyricsLoad())[songPath] || null,
  setLyrics: async (songPath, text) => {
    const all = await myLyricsLoad()
    const t = String(text || '').replace(/\r\n?/g, '\n').trim()
    if (t) all[songPath] = t
    else delete all[songPath]
    await writeJson('my-lyrics.json', all)
    return t || null
  },
  // Los bytes de una canción de tu música (para escucharla con Whisper)
  readAudio: async path => new Uint8Array(await (await fetch(window.api.fileUrl(path))).arrayBuffer()),
  // Generar o sincronizar la letra con Whisper (whisper-base, 77 MB, se baja la primera vez)
  generateLyrics: async (songPath, pcm, plain) => {
    if (lyricsGenFor) throw new Error('ya se está generando la letra de otra canción')
    if (!(pcm instanceof Float32Array) || pcm.length < 16000 * 5) throw new Error('no se pudo leer el audio')
    lyricsGenFor = String(songPath)
    const w = new Worker('whisper-web.js', { type: 'module' })
    try {
      const words = await new Promise((ok, bad) => {
        w.onmessage = ({ data: m }) => {
          if (m.type === 'progress') lyricsGenListeners.forEach(cb => cb({ path: lyricsGenFor, stage: m.stage, pct: m.pct }))
          else if (m.type === 'done') ok(m.words)
          else bad(new Error(m.error))
        }
        w.onerror = e => bad(new Error('Whisper se cerró: ' + (e.message || 'error')))
        w.postMessage({ pcm }, [pcm.buffer])
      })
      const lrc = buildLrc(words, plain)
      if (!lrc) throw new Error('no se oyó letra en la canción')
      return window.api.setLyrics(lyricsGenFor, lrc)
    } finally {
      lyricsGenFor = null
      w.terminate()
    }
  },
  onLyricsGenProgress: cb => lyricsGenListeners.push(cb),

  // Análisis de audio: el que hizo la compu (build.mjs lo mete en la app), por título y artista
  audioCached: async () => {
    const [db, cache] = await Promise.all([
      fetch('audio-features.json').then(r => r.json()).catch(() => ({})),
      readJson('music-cache.json', { songs: {} }),
    ])
    const out = {}
    for (const [p, c] of Object.entries(cache.songs)) {
      const d = db[songKey(c.title, c.artist)]
      if (d) out[p] = d
    }
    return out
  },
  audioAnalyze: async () => 0,   // (lo nuevo se analiza en la compu)

  // Mezclas: la app mide cada canción (mix-analysis.js, vox.js) y se guarda aquí; lo que ya midió
  // la compu llega en www/mix-features.json (por título y artista) para no repetirlo
  fileBytes: p => fetch(window.api.fileUrl(p)).then(r => r.arrayBuffer()),
  mixCached: async () => {
    const [mine, db, cache] = await Promise.all([
      readJson('mix-features.json', { songs: {} }),
      fetch('mix-features.json').then(r => r.json()).catch(() => ({})),
      readJson('music-cache.json', { songs: {} }),
    ])
    const out = {}
    for (const [p, c] of Object.entries(cache.songs)) {
      const d = db[songKey(c.title, c.artist)]
      if (d) out[p] = { ...d, mtime: c.mtime }
    }
    return Object.assign(out, mine.songs)
  },
  mixSave: (p, rec) => {
    mixPending[p] = rec
    if (!mixTimer) mixTimer = setTimeout(flushMix, 5000)   // a lo mucho un guardado cada 5 s
  },
  onAudioResult: cb => listeners.audioResult.push(cb),
  onAudioProgress: cb => listeners.audioProgress.push(cb),

  // DJ Nat (Gemini) y clima
  geminiStatus: async () => ({ hasKey: gemini.hasKey() }),
  geminiSetKey: key => gemini.setKey(key),
  // engine 'dalia': en el celular no hay; el renderer usa entonces la voz de Android
  djSay: wrap((text, engine) => engine === 'gemini' ? gemini.say(text) : Promise.reject(new Error('sin dalia'))),
  djSayNow: async (text, id) => {
    try {
      return { ok: await gemini.sayNow(text, buf => { const b = toBase64(buf); for (const cb of listeners.djChunk) cb(id, b) }, id) }
    } catch (e) { return { error: e.message, partial: !!e.partial } }
  },
  djCancel: id => gemini.cancelNow(id),
  djCached: text => gemini.cached(text),
  djClean: keep => gemini.cleanup(keep),
  djThink: wrap((system, prompt, schema, urgent) => gemini.think(system, prompt, schema, urgent)),
  // Lo que le escribes a Nat (para después hacer frases con tu estilo): las últimas 500
  djChatLog: (who, text) => {
    try {
      const log = JSON.parse(localStorage.getItem('sd.djChat') || '[]')
      log.push([new Date().toLocaleString('es-MX'), who, String(text).replace(/\s+/g, ' ')])
      localStorage.setItem('sd.djChat', JSON.stringify(log.slice(-500)))
    } catch {}
  },
  onDjChunk: cb => listeners.djChunk.push(cb),
  weather: city => weatherFor(city, getJson),

  // Foto y fans del artista (Deezer, sin key): para "Acerca del artista" y la página de artista.
  // Se guarda por artista: cada uno se busca una sola vez (30 días)
  artistInfo: async name => {
    const key = 'sd.artistInfo'
    let cache = {}
    try { cache = JSON.parse(localStorage.getItem(key) || '{}') } catch {}
    const k = String(name || '').toLowerCase().trim()
    if (!k) return null
    const c = cache[k]
    if (c && Date.now() - c.at < 30 * 864e5) return c.info
    try {
      const r = await CapacitorHttp.get({ url: 'https://api.deezer.com/search/artist?limit=1&q=' + encodeURIComponent(name), connectTimeout: 10000, readTimeout: 10000 })
      const a = (typeof r.data === 'string' ? JSON.parse(r.data) : r.data)?.data?.[0]
      const same = x => x.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')
      const info = a && same(a.name) === same(k) ? { name: a.name, picture: a.picture_xl, fans: a.nb_fan } : null
      cache[k] = { info, at: Date.now() }
      // los 400 más recientes; y si no hay espacio para guardarla, igual se muestra
      const keep = Object.entries(cache).sort((x, y) => y[1].at - x[1].at).slice(0, 400)
      try { localStorage.setItem(key, JSON.stringify(Object.fromEntries(keep))) } catch {}
      return info
    } catch { return null }   // sin internet
  },

  // Canvas (video de fondo)
  ytVideos: (artist, title, live) => ytVideos(artist, title, live),
}

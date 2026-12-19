// Lo básico: config, iconos, estado, audio, ayudantes y portadas. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
if (typeof api === 'undefined') {
  document.body.innerHTML = '<div style="color:#fff;padding:2rem;font-family:sans-serif"><h2>Error de inicialización</h2><p>El bridge IPC no cargó. Reinicia la aplicación.</p></div>'
  throw new Error('window.api no definida — preload.js falló')
}

// ── Config ────────────────────────────────────────────────────────────────────
const BAR_COUNT  = 48
const ROW_HEIGHT = 56
const OVERSCAN   = 6
const VOL_BOOST  = 1     // ganancia máxima (100%): más de 1 satura el audio
const $ = id => document.getElementById(id)

// ── Iconos ────────────────────────────────────────────────────────────────────
const I = {
  check:     '<path d="M9.6 16.6 5.3 12.3l1.4-1.4 2.9 2.9 7.7-7.7 1.4 1.4z"/>',
  download:  '<path d="M12 3a1 1 0 0 1 1 1v9.59l3.3-3.3 1.4 1.42L12 17.41l-5.7-5.7 1.4-1.42 3.3 3.3V4a1 1 0 0 1 1-1zM5 19h14v2H5z"/>',
  history:   '<path d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6a7 7 0 1 1 2.05 4.95l-1.42 1.42A9 9 0 1 0 13 3zm-1 5v5l4.25 2.52.77-1.28-3.52-2.09V8H12z"/>',
  play:      '<path d="M7.05 3.606l13.49 7.788a.7.7 0 0 1 0 1.212L7.05 20.394A.7.7 0 0 1 6 19.788V4.212a.7.7 0 0 1 1.05-.606z"/>',
  pause:     '<path d="M5.7 3a.7.7 0 0 0-.7.7v16.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V3.7a.7.7 0 0 0-.7-.7H5.7zm10 0a.7.7 0 0 0-.7.7v16.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V3.7a.7.7 0 0 0-.7-.7h-2.6z"/>',
  note:      '<path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/>',
  person:    '<path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/>',
  folder:    '<path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/>',
  disc:      '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 14.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-5.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/>',
  search:    '<path d="M10.5 3a7.5 7.5 0 0 1 5.96 12.05l4.25 4.24-1.42 1.42-4.24-4.25A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z"/>',
  heart:     '<path d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z"/>',
  heartFill: '<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>',
  volMute:   '<path d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z"/>',
  volLow:    '<path d="M7 9v6h4l5 5V4l-5 5H7z"/>',
  volMid:    '<path d="M18.5 12A4.5 4.5 0 0 0 16 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z"/>',
  volHigh:   '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>',
  tag:       '<path d="M21.41 11.58l-9-9A2 2 0 0 0 11 2H4a2 2 0 0 0-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58s1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41s-.23-1.06-.59-1.42zM5.5 7A1.5 1.5 0 1 1 7 5.5 1.5 1.5 0 0 1 5.5 7z"/>',
  radio:     '<path d="M12 11c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm6 2c0-3.31-2.69-6-6-6s-6 2.69-6 6c0 2.22 1.21 4.15 3 5.19l1-1.74c-1.19-.7-2-1.97-2-3.45 0-2.21 1.79-4 4-4s4 1.79 4 4c0 1.48-.81 2.75-2 3.45l1 1.74c1.79-1.04 3-2.97 3-5.19zM12 3C6.48 3 2 7.48 2 13c0 3.7 2.01 6.92 4.99 8.65l1-1.73C5.61 18.53 4 15.96 4 13c0-4.42 3.58-8 8-8s8 3.58 8 8c0 2.96-1.61 5.53-4 6.92l1 1.73c2.99-1.73 5-4.95 5-8.65 0-5.52-4.48-10-10-10z"/>',
}
const svg = (p, s = 16, cls = '') =>
  `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" fill="currentColor" width="${s}" height="${s}">${p}</svg>`

// ── Persistencia (localStorage) ───────────────────────────────────────────────
function load(key, def) {
  try { const v = localStorage.getItem('sd.' + key); return v == null ? def : JSON.parse(v) } catch { return def }
}
function save(key, val) {
  const text = JSON.stringify(val)
  try { localStorage.setItem('sd.' + key, text) } catch {
    // Se llenó el espacio: se sueltan las copias que se vuelven a hacer solas, para que lo tuyo (me gusta,
    // historial) sí se guarde
    for (const k of ['music-snap', 'cover-log', 'dj-voice-log', 'dj-ask-log']) localStorage.removeItem(k)
    try { localStorage.setItem('sd.' + key, text) } catch (e) { console.error('no se pudo guardar', key, e) }
  }
}

// ── State ─────────────────────────────────────────────────────────────────────
let allSongs    = []
let songByPath  = new Map()
let filtered    = []     // contexto de reproducción actual (lo que suena y su orden)
let currentIdx  = -1
let currentSong = null   // objeto canción activo (sobrevive al re-escaneo)
let playContext = null   // { key, title } de la vista desde la que se reprodujo
let shuffle      = false
let shuffleQueue = []    // indices de filtered[] en orden barajado
let shufflePos   = -1    // posición actual dentro de shuffleQueue
let repeatMode  = 0      // 0 = no, 1 = toda la lista, 2 = una canción
let seeking     = false
let lyricLines  = []
let curLyric    = -1
let view        = { name: 'home' }
let histBack    = []
let histFwd     = []
let viewSongs   = []     // canciones mostradas en la vista de colección
let viewTitle   = ''
let selectedIdx = -1
let libFilter   = load('libFilter', 'all')
let rightMode   = load('rightMode', 'np')   // 'np' | 'queue' | null
let recentPaths = load('recents', [])
let plays       = load('plays', {})     // path → { n: veces escuchada, last: timestamp }
let playLog     = load('playLog', [])   // [[path, timestamp]] de las últimas escuchas
let likedPaths  = new Set(load('liked', []))
let volume      = load('volume', 0.66)
let muted       = false

const SONGS_CTX = { key: 'songs:', title: 'Todas las canciones' }
const LIKED_CTX = { key: 'liked:', title: 'Tus me gusta' }

// ── Audio (Web Audio API) ─────────────────────────────────────────────────────
const audio    = $('audio')
// 'balanced': colchón de audio de ~20 ms. Con 'interactive' (~5 ms, pensado para juegos) cualquier
// momento ocupado del celular (el video del Canvas, la letra) cortaba el sonido a ratos; con
// 'playback' el colchón era igual pero el sonido salía ~0.22 s tarde (la pausa y el play se sentían
// desfasados del toque). 'balanced' da la misma protección con ~0.09 s
const audioCtx = new AudioContext({ latencyHint: 'balanced' })
const analyser = audioCtx.createAnalyser()
const gainNode = audioCtx.createGain()
// Sin música ni voz del DJ, el audio de la app se apaga a los 5 s (seguía procesando silencio y
// gastaba batería); vuelve en cuanto algo suena
let ctxIdle = 0
function audioIdleCheck() {
  clearTimeout(ctxIdle)
  // En el teléfono no: iOS no deja volver a prender el audio sin un toque en la app, y el play de la pantalla de
  // bloqueo (o de los audífonos) arrancaba la canción sin sonido y se volvía a pausar al instante
  if (typeof MOBILE_UI !== 'undefined' && MOBILE_UI) return
  ctxIdle = setTimeout(() => {
    if (audio.paused && !dj.speaking && !dj.thinking && audioCtx.state === 'running') audioCtx.suspend()
  }, 5000)
}
audio.addEventListener('pause', audioIdleCheck)
audio.addEventListener('play', () => { clearTimeout(ctxIdle); if (audioCtx.state === 'suspended') audioCtx.resume() })
const srcNode  = audioCtx.createMediaElementSource(audio)

analyser.fftSize = 2048
srcNode.connect(analyser)
analyser.connect(gainNode)
gainNode.connect(audioCtx.destination)

// ── Helpers ───────────────────────────────────────────────────────────────────
function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Minúsculas y sin acentos, para que "cancion" encuentre "canción" (y al revés)
function fold(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function fmtTime(s) {
  s = Math.max(0, s || 0)
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

function fmtLong(s) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
  return h ? `${h} h ${m} min` : `${m} min ${Math.floor(s % 60)} s`
}

// encodeURI no escapa '#' ni '?', así que un archivo como "Track #1.mp3" no cargaba
function toFileUrl(p) {
  if (api.fileUrl) return api.fileUrl(p)   // celular
  return 'file:///' + p.split(/[\\/]/).map((seg, i) => i === 0 ? seg : encodeURIComponent(seg)).join('/')
}
const fileName = p => p.split(/[\\/]/).pop()

// La duración que dice el archivo; en las de internet, si es mucho más que la real (YouTube la sabe), la
// real. Los .m4a de YouTube traen su duración dos veces (en el encabezado y en sus pedazos) y el iPhone las
// suma: 4 minutos salían como 8, con silencio al final. Las descargadas son el mismo archivo: igual, al doble
function getDur() {
  const s = currentSong, real = s?.duration || 0, d = audio.duration
  if (!isFinite(d)) return real
  if (s?.online) return real && d > real * 1.3 ? real : d
  return real && /\.m4a$/i.test(s?.path || '') && d > real * 1.8 && d < real * 2.2 ? real : d
}

function folderName(s) {
  const parts = s.path.split(/[\\/]/)
  return parts[parts.length - 2] || 'Sin álbum'
}
function splitArtists(a) { return (a || '').split(/\s*,\s*/).filter(Boolean) }
function albumKey(s)     { return (s.album || folderName(s)).toLowerCase() }
function likedSongs()    { return allSongs.filter(s => likedPaths.has(s.path)) }
function nSongs(n)       { return `${n} ${n === 1 ? 'canción' : 'canciones'}` }

function artistLinks(artist) {
  return splitArtists(artist)
    .map(n => `<span class="link" data-artist="${esc(n.toLowerCase())}">${esc(n)}</span>`)
    .join(', ')
}

// ── Carga de metadata bajo demanda ────────────────────────────────────────────
// La caché sólo guarda texto; portadas y letras se leen cuando algo las muestra.
const metaQueue   = []
const metaPending = new Map()
let metaActive    = 0

function ensureMeta(song) {
  // las de internet ya traen título, artista y carátula: leer "su archivo" (no existe) les borraba todo
  if (song.metaLoaded || song.online) return Promise.resolve(true)
  let p = metaPending.get(song.path)
  if (p) return p
  p = new Promise(resolve => metaQueue.push({ song, resolve }))
  metaPending.set(song.path, p)
  // Al hacer scroll rápido se descartan las peticiones más viejas (ya no visibles)
  if (metaQueue.length > 120) {
    const old = metaQueue.shift()
    metaPending.delete(old.song.path)
    old.resolve(false)
  }
  pumpMeta()
  return p
}

function pumpMeta() {
  while (metaActive < 6 && metaQueue.length) {
    const { song, resolve } = metaQueue.pop()   // lo más reciente primero
    metaActive++
    api.readMeta(song.path)
      .then(meta => Object.assign(song, meta, { metaLoaded: true }))
      .catch(() => {})
      .finally(() => {
        metaActive--
        metaPending.delete(song.path)
        resolve(!!song.metaLoaded)
        pumpMeta()
      })
  }
}

// ── Portadas perezosas ────────────────────────────────────────────────────────
const lazyObs = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting) continue
    lazyObs.unobserve(e.target)
    const fn = e.target._lazy
    e.target._lazy = null
    if (fn) fn()
  }
}, { rootMargin: '300px' })

// Volver a pintar lo mismo hacía parpadear la app (sobre todo el iPhone): keepSame dice si lo que ya está
// en "el" es justo lo que se iba a pintar (sig), para dejarlo quieto
function keepSame(el, sig) {
  if (el._sig === sig && el.childElementCount && !el.querySelector('.ph')) return true
  el._sig = sig
  return false
}
const songsSig = songs => songs.map(s => s.path + '@' + (s.mtime || 0) + '@' + (s.cover || '')).join('\n')
const groupSig = g => [g.key, g.name, g.artist, g.sub, songsSig(g.songs)].join('|')

// Una carátula que no carga. En el iPhone las de tus canciones viven en la carpeta Caché, que iOS borra cuando le
// falta espacio: se vuelve a sacar del archivo de la canción (antes se quedaba el hueco para siempre). Las de
// internet que fallan: la portada del disco de Deezer o iTunes (nunca la miniatura del video: son cuadros del video)
let coverFixTimer = 0
document.addEventListener('error', e => {
  const img = e.target
  if (img?.tagName !== 'IMG') return
  const src = img.getAttribute('src') || ''
  let n = 0
  for (const s of songByPath.values()) {
    if (s.cover !== src) continue
    if (s.online) {
      if (s.coverFallback) continue
      s.coverFallback = true
      s.cover = null
      if (api.hdCover) api.hdCover(s).then(r => {
        if (!r) return
        s.cover = /^(https?|capacitor|file|data):/.test(r) ? r : toFileUrl(r)
        if (s === currentSong) { setCover(s.cover); updateMediaSession() }
        clearTimeout(coverFixTimer); coverFixTimer = setTimeout(() => { groupsCache = null; refreshLibraryViews() }, 600)
      }).catch(() => {})
    } else if (/^(file:|capacitor:|https?:\/\/localhost)|_capacitor_file_/.test(src)) {
      s.cover = null; s.metaLoaded = false
    } else continue
    n++
  }
  if (!n) return
  clearTimeout(coverFixTimer)
  coverFixTimer = setTimeout(() => { groupsCache = null; mosaicCache.clear(); refreshLibraryViews(); if (currentSong && !currentSong.cover) ensureMeta(currentSong).then(() => setCover(currentSong?.cover)) }, 600)
}, true)

function putImg(el, src) {
  el.classList.remove('ph')
  el._covers = null
  if (el.querySelector('img')?._for === src) return   // ya es ésa
  el.innerHTML = ''
  const img = new Image()
  img.alt = ''; img.draggable = false; img.src = src; img._for = src
  el.appendChild(img)
}

// Pone en `el` la primera portada disponible de `songs`, cargándola cuando el
// elemento entra en pantalla. onCover recibe la portada para sacar su color.
function fillCover(el, songs, icon, onCover) {
  lazyObs.unobserve(el)
  el._lazy = null
  el._mkey = null   // cancela un mosaico que se estuviera cargando en este elemento
  const withCover = songs.find(s => s.cover)
  if (withCover) { putImg(el, withCover.cover); onCover?.(withCover.cover); return }
  el.classList.add('ph')
  el.innerHTML = svg(icon)
  const candidates = songs.slice(0, 3).filter(s => !s.metaLoaded)
  if (!candidates.length) return
  el._lazy = async () => {
    for (const s of candidates) {
      await ensureMeta(s)
      if (s.cover) {
        if (el.isConnected) { putImg(el, s.cover); onCover?.(s.cover) }
        return
      }
    }
  }
  queueMicrotask(() => { if (el._lazy) lazyObs.observe(el) })
}

// ── Mosaico de portadas (playlists de género / estilo) ────────────────────────
// 4 portadas de artistas distintos; si no alcanzan, de álbumes distintos
const mosaicCache = new Map()

function mosaicCandidates(songs) {
  const out = [], artists = new Set(), albums = new Set()
  for (const s of songs) {
    const a = (splitArtists(s.artist)[0] || '').toLowerCase()
    if (artists.has(a)) continue
    artists.add(a); albums.add(albumKey(s)); out.push(s)
    if (out.length >= 12) return out
  }
  for (const s of songs) {
    if (albums.has(albumKey(s))) continue
    albums.add(albumKey(s)); out.push(s)
    if (out.length >= 12) break
  }
  return out
}

function fillMosaic(el, key, songs, color) {
  lazyObs.unobserve(el)
  el._lazy = null
  const same = el._mkey === key && el._covers && el.querySelector('img')   // se queda el que ya se ve
  el._mkey = key
  el.classList.add('mosaic')
  el.classList.remove('m4', 'ph')
  el.style.background = rgb(color)
  const draw = covers => {
    if (el._mkey !== key) return
    el.classList.toggle('m4', covers.length >= 4)
    const sig = covers.slice(0, 4).join('\n')
    if (sig && el._covers === sig && el.querySelector('img')) return
    el._covers = sig
    el.innerHTML = ''
    if (!covers.length) { el.innerHTML = svg(I.tag); return }
    for (const c of covers.slice(0, covers.length >= 4 ? 4 : 1)) {
      const img = new Image()
      img.alt = ''; img.draggable = false; img.src = c
      el.appendChild(img)
    }
  }
  const cached = mosaicCache.get(key)
  if (cached) { draw(cached); return }
  if (same) el.classList.toggle('m4', el.querySelectorAll('img').length >= 4)
  else el.innerHTML = svg(I.tag)
  el._lazy = async () => {
    const covers = []
    for (const s of mosaicCandidates(songs)) {
      if (!s.metaLoaded) await ensureMeta(s)
      if (s.cover && !covers.includes(s.cover)) covers.push(s.cover)
      if (covers.length >= 4) break
    }
    if (covers.length >= 4) mosaicCache.set(key, covers)   // con menos se reintenta luego
    draw(covers)
  }
  queueMicrotask(() => { if (el._lazy) lazyObs.observe(el) })
}

// ── Colores a partir de portadas ──────────────────────────────────────────────
const colorCache = new Map()

function coverColor(dataUrl) {
  if (colorCache.has(dataUrl)) return Promise.resolve(colorCache.get(dataUrl))
  return new Promise(resolve => {
    const tmp = new Image()
    if (/^https?:/.test(dataUrl) && !dataUrl.startsWith(location.origin)) tmp.crossOrigin = 'anonymous'
    tmp.onload = () => {
      const size = 48
      const c  = document.createElement('canvas')
      c.width  = c.height = size
      const cx = c.getContext('2d')
      cx.drawImage(tmp, 0, 0, size, size)
      const px = cx.getImageData(0, 0, size, size).data
      // El color que más ocupa la portada (antes: el pixel más llamativo, y un detalle chiquito,
      // como un logo rojo en una portada oscura, pintaba todo el fondo de un color que no le quedaba).
      // Se agrupan los pixeles por tono; los grises cuentan aparte, y los colores vivos pesan un poco más.
      const bins = new Map()
      for (let i = 0; i < px.length; i += 4) {
        const r = px[i], g = px[i + 1], b = px[i + 2]
        const max = Math.max(r, g, b), min = Math.min(r, g, b)
        if (max < 28 || min > 235) continue   // casi negro o casi blanco: no dice nada del color
        const l = (max + min) / 510
        const s = max === min ? 0 : (max - min) / (255 * (1 - Math.abs(2 * l - 1)))
        let key = 'gray'
        if (s > 0.18) {
          const d = max - min
          let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
          h = (h * 60 + 360) % 360
          key = Math.round(h / 24) % 15
        }
        const w = 1 + s * 1.5
        const bin = bins.get(key) || { w: 0, r: 0, g: 0, b: 0 }
        bin.w += w; bin.r += r * w; bin.g += g * w; bin.b += b * w
        bins.set(key, bin)
      }
      let col = [83, 83, 83], best = 0
      for (const [key, bin] of bins) {
        const score = bin.w * (key === 'gray' ? 0.55 : 1)
        if (score > best) { best = score; col = [bin.r, bin.g, bin.b].map(v => Math.round(v / bin.w)) }
      }
      colorCache.set(dataUrl, col)
      resolve(col)
    }
    tmp.onerror = () => resolve([83, 83, 83])
    tmp.src = dataUrl
  })
}

// Normaliza la luminosidad para que el texto blanco siempre se lea encima
function tone([r, g, b], light) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  let h = 0
  if (d) {
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  const l = (max + min) / 2
  let s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  if (s > 0.08) s = Math.max(s, 0.4)
  return `hsl(${Math.round(h)} ${Math.round(Math.min(s, 0.65) * 100)}% ${Math.round(light * 100)}%)`
}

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
  try { localStorage.setItem('sd.' + key, JSON.stringify(val)) } catch {}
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

function getDur() {
  return isFinite(audio.duration) ? audio.duration : (currentSong?.duration || 0)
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

function putImg(el, src) {
  el.classList.remove('ph')
  el.innerHTML = ''
  const img = new Image()
  img.alt = ''; img.draggable = false; img.src = src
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
  el._mkey = key
  el.classList.add('mosaic')
  el.classList.remove('m4', 'ph')
  el.style.background = rgb(color)
  const draw = covers => {
    if (el._mkey !== key) return
    el.innerHTML = ''
    el.classList.toggle('m4', covers.length >= 4)
    if (!covers.length) { el.innerHTML = svg(I.tag); return }
    for (const c of covers.slice(0, covers.length >= 4 ? 4 : 1)) {
      const img = new Image()
      img.alt = ''; img.draggable = false; img.src = c
      el.appendChild(img)
    }
  }
  const cached = mosaicCache.get(key)
  if (cached) { draw(cached); return }
  el.innerHTML = svg(I.tag)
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

// ── Agrupación: artistas y álbumes ────────────────────────────────────────────
let groupsCache = null

function getGroups() {
  if (groupsCache) return groupsCache
  const artists = new Map(), albums = new Map(), folders = new Map()
  for (const s of allSongs) {
    // Carpeta donde está la canción (muchos las usan como playlists)
    const dir = s.path.replace(/[\\/][^\\/]*$/, '')
    if (!folders.has(dir)) folders.set(dir, { kind: 'folder', key: dir, name: folderName(s), songs: [] })
    folders.get(dir).songs.push(s)
    const names = splitArtists(s.artist)
    for (const n of (names.length ? names : ['Artista desconocido'])) {
      const k = n.toLowerCase()
      if (!artists.has(k)) artists.set(k, { kind: 'artist', key: k, name: n, songs: [] })
      artists.get(k).songs.push(s)
    }
    const ak = albumKey(s)
    if (!albums.has(ak)) albums.set(ak, { kind: 'album', key: ak, name: s.album || folderName(s), artist: names[0] || '', songs: [] })
    albums.get(ak).songs.push(s)
  }
  const UNKNOWN = 'artista desconocido'
  const byName = (a, b) => (a.key === UNKNOWN) - (b.key === UNKNOWN) || a.name.localeCompare(b.name)
  groupsCache = {
    artists, albums, folders,
    artistList: [...artists.values()].sort(byName),
    albumList:  [...albums.values()].sort(byName),
    folderList: [...folders.values()].sort((a, b) => a.name.localeCompare(b.name)),
  }
  return groupsCache
}

const groupCtx = g => ({ key: `${g.kind}:${g.key}`, title: g.name })

// ── Géneros y mood (etiquetas de Last.fm) ─────────────────────────────────────
// Cada canción se clasifica con SUS etiquetas en Last.fm; las del artista sólo se
// usan si la canción no trae ningún género (así una cumbia de un artista de
// reggaetón cae en Cumbia y no en Reggaetón).
const GENRES = [
  { id: 'salsa',      name: 'Salsa',             color: [200, 50, 40],  tags: ['salsa', 'salsa romantica', 'salsa romántica', 'salsa dura', 'timba', 'son cubano'] },
  { id: 'cumbia',     name: 'Cumbia',            color: [230, 120, 20], tags: ['cumbia', 'cumbia villera', 'cumbia sonidera', 'tecnocumbia', 'cumbia mexicana', 'cumbia norteña', 'cumbia nortena', 'cumbia andina', 'cumbia colombiana', 'chicha', 'cumbia pop', 'electrocumbia', 'eletrocumbia', 'electro cumbia', 'cumbia electronica', 'cumbia electrónica', 'cumbia rebajada'] },
  { id: 'corridos',   name: 'Corridos',          color: [120, 80, 40],  tags: ['corridos tumbados', 'corridos', 'corrido', 'corridos belicos', 'corridos bélicos', 'corrido tumbado', 'sierreno', 'sierreño', 'tumbado'] },
  { id: 'regional',   name: 'Regional mexicano', color: [30, 120, 60],  tags: ['regional mexicano', 'regional mexican', 'musica mexicana', 'música mexicana', 'banda', 'banda sinaloense', 'norteno', 'norteño', 'grupera', 'grupero', 'mariachi', 'ranchera', 'duranguense', 'tejano', 'tex-mex'] },
  // Grabaciones en vivo: se detectan por el título o el álbum ("(En Vivo)", "Live at…"), no por Last.fm
  { id: 'envivo',     name: 'En vivo',           color: [180, 30, 60],  tags: ['en vivo', 'live recording'],
    alias: ['en vivo', 'vivo', 'live', 'concierto', 'conciertos', 'directo'] },
  { id: 'reggaeton',  name: 'Reggaetón',         color: [220, 40, 140], tags: ['reggaeton', 'reggaetón', 'regueton', 'perreo', 'dembow', 'urbano latino', 'latin urban', 'neoperreo', 'urbano'],
    alias: ['bellakeo', 'bellaqueo', 'bellaco', 'bellaca', 'bellakas', 'perrear', 'perreito'] },
  { id: 'trap-latino',name: 'Trap latino',       color: [90, 40, 160],  tags: ['latin trap', 'trap latino', 'trap en español', 'trap en espanol', 'spanish trap', 'argentine trap', 'trap argentino'] },
  { id: 'bachata',    name: 'Bachata',           color: [180, 30, 80],  tags: ['bachata'] },
  { id: 'merengue',   name: 'Merengue',          color: [240, 160, 20], tags: ['merengue'] },
  { id: 'vallenato',  name: 'Vallenato',         color: [140, 110, 30], tags: ['vallenato'] },
  { id: 'pop-latino', name: 'Pop latino',        color: [230, 70, 90],  tags: ['latin pop', 'pop latino', 'pop en español', 'pop en espanol', 'spanish pop', 'mexican pop'] },
  { id: 'rock-es',    name: 'Rock en español',   color: [70, 70, 90],   tags: ['rock en español', 'rock en espanol', 'rock mexicano', 'latin rock', 'rock nacional', 'spanish rock', 'rock argentino', 'rock latino'] },
  { id: 'indie',      name: 'Indie / Folk',      color: [60, 130, 140], tags: ['indie', 'indie pop', 'indie rock', 'bedroom pop', 'indie folk', 'dream pop', 'indie latino', 'alternative', 'alternativo', 'folk', 'contemporary folk'] },
  { id: 'balada',     name: 'Baladas',           color: [150, 60, 110], tags: ['balada', 'baladas', 'ballad', 'bolero', 'balada romantica', 'balada romántica', 'romantica'] },
  { id: 'pop',        name: 'Pop',               color: [40, 110, 220], tags: ['pop', 'dance pop', 'synthpop', 'electropop', 'teen pop', 'pop rock'] },
  { id: 'rock',       name: 'Rock',              color: [110, 30, 30],  tags: ['rock', 'classic rock', 'hard rock', 'alternative rock', 'punk', 'pop punk', 'grunge', 'punk rock'] },
  { id: 'metal',      name: 'Metal',             color: [50, 50, 50],   tags: ['metal', 'heavy metal', 'nu metal', 'metalcore', 'thrash metal'] },
  { id: 'hiphop',     name: 'Hip hop / Rap',     color: [180, 100, 30], tags: ['hip-hop', 'hip hop', 'rap', 'hiphop', 'trap', 'underground hip-hop', 'rap en español'] },
  { id: 'rnb',        name: 'R&B / Soul',        color: [100, 50, 130], tags: ['rnb', 'r&b', 'soul', 'neo-soul', 'contemporary r&b'] },
  { id: 'electronica',name: 'Electrónica',       color: [20, 140, 180], tags: ['electronic', 'edm', 'house', 'techno', 'electro', 'dubstep', 'trance', 'deep house', 'electronica'] },
  { id: 'kpop',       name: 'K-pop',             color: [240, 90, 160], tags: ['k-pop', 'kpop'] },
  { id: 'jazz',       name: 'Jazz',              color: [160, 120, 60], tags: ['jazz'] },
  { id: 'clasica',    name: 'Clásica',           color: [120, 100, 80], tags: ['classical', 'clasica', 'clásica'] },
  // Mood: sólo con etiquetas de la canción (las del artista no dicen nada del mood)
  // alias: palabras con las que se encuentra en el buscador ("canciones tristes" → Triste)
  { id: 'm-bailar',   name: 'Para bailar',       color: [230, 50, 100], mood: true, tags: ['dance', 'party', 'perreo', 'bailable', 'fiesta', 'club'],
    alias: ['bailar', 'bailable', 'bailables', 'fiesta', 'perreo', 'party', 'antro', 'reventon'] },
  { id: 'm-peda',     name: 'Para la peda',      color: [190, 110, 30], mood: true, tags: ['drinking', 'drinking songs', 'borracho'],
    alias: ['peda', 'pisto', 'chupe', 'borracho', 'borrachera', 'cantina', 'cheve', 'cerveza', 'tomar', 'drinking', 'pedo'] },
  { id: 'm-feliz',    name: 'Feliz / Alegre',    color: [235, 180, 30], mood: true, tags: ['happy', 'feel good', 'cheerful', 'fun', 'alegre', 'feliz'],
    alias: ['feliz', 'felices', 'alegre', 'alegres', 'alegria', 'happy', 'contento', 'buena vibra', 'good vibes'] },
  { id: 'm-chill',    name: 'Tranqui',           color: [60, 140, 120], mood: true, tags: ['chill', 'chillout', 'relax', 'relaxing', 'mellow', 'lo-fi', 'lofi', 'calm', 'acoustic'],
    alias: ['tranqui', 'tranquila', 'tranquilas', 'relajada', 'relajante', 'relax', 'chill', 'calma', 'dormir', 'estudiar'] },
  { id: 'm-triste',   name: 'Triste / Despecho', color: [60, 80, 150],  mood: true, tags: ['sad', 'melancholic', 'melancholy', 'heartbreak', 'despecho', 'triste', 'depressing', 'emotional'],
    alias: ['triste', 'tristes', 'tristeza', 'despecho', 'llorar', 'sad', 'desamor', 'ardido', 'ardida', 'dolido', 'melancolica', 'corazon roto', 'depre'] },
  { id: 'm-romance',  name: 'Romántica',         color: [200, 60, 80],  mood: true, tags: ['romantic', 'love', 'love songs', 'romantico', 'romántico', 'amor', 'love song'],
    alias: ['romantica', 'romanticas', 'romance', 'amor', 'enamorado', 'enamorada', 'love', 'cursi'] },
  { id: 'm-energia',  name: 'Con energía',       color: [240, 140, 20], mood: true, tags: ['energetic', 'upbeat', 'workout', 'gym', 'hype'],
    alias: ['energia', 'gym', 'ejercicio', 'motivacion', 'prender', 'animo', 'animada', 'entrenar'] },
]
const GENRE_BY_ID = new Map(GENRES.map(g => [g.id, g]))
const TAG_TO_GENRE = new Map()
for (const g of GENRES) for (const t of g.tags) if (!TAG_TO_GENRE.has(t) || g.mood) TAG_TO_GENRE.set(t, g.id)
// 'perreo' es género (Reggaetón) y mood (Para bailar): se cuenta en ambos
const TAG_EXTRA = new Map([['perreo', 'reggaeton']])
const LATIN_TAGS = new Set(['mexico', 'mexican', 'latin', 'latino', 'spanish', 'español', 'espanol', 'argentina',
  'colombia', 'puerto rico', 'chile', 'peru', 'venezuela', 'en español', 'reggaeton', 'corridos tumbados'])
const LATIN_REMAP = [['rock', 'rock-es'], ['pop', 'pop-latino'], ['hiphop', 'trap-latino']]

// Estilos del modelo de audio (Discogs) → géneros de la app
const AUDIO_STYLE = {
  'Latin---Cumbia': 'cumbia', 'Latin---Porro': 'cumbia',
  'Latin---Salsa': 'salsa', 'Latin---Descarga': 'salsa', 'Latin---Son Montuno': 'salsa', 'Latin---Son': 'salsa',
  'Latin---Guaracha': 'salsa', 'Latin---Mambo': 'salsa', 'Latin---Boogaloo': 'salsa', 'Latin---Pachanga': 'salsa',
  'Latin---Charanga': 'salsa', 'Latin---Cubano': 'salsa', 'Latin---Guaguancó': 'salsa', 'Latin---Afro-Cuban': 'salsa',
  'Latin---Cha-Cha': 'salsa',
  'Latin---Merengue': 'merengue', 'Latin---Vallenato': 'vallenato', 'Latin---Reggaeton': 'reggaeton',
  'Latin---Norteño': 'regional', 'Latin---Ranchera': 'regional', 'Latin---Mariachi': 'regional', 'Latin---Tejano': 'regional',
  'Latin---Bolero': 'balada', 'Pop---Ballad': 'balada', 'Folk, World, & Country---Folk': 'indie',
}
function styleToGenre(name) {
  if (AUDIO_STYLE[name]) return AUDIO_STYLE[name]
  const [parent, style = ''] = name.split('---')
  if (/metal|grind|thrash|doom/i.test(style)) return 'metal'
  if (parent === 'Rock')        return /indie|dream pop|shoegaze|lo-fi/i.test(style) ? 'indie' : 'rock'
  if (parent === 'Hip Hop')     return 'hiphop'
  if (parent === 'Electronic')  return /dance-pop|synth-pop/i.test(style) ? 'pop' : style === 'Hip Hop' ? 'hiphop' : 'electronica'
  if (parent === 'Funk / Soul') return 'rnb'
  if (parent === 'Jazz')        return 'jazz'
  if (parent === 'Classical')   return 'clasica'
  if (parent === 'Pop')         return style === 'Indie Pop' ? 'indie' : style === 'K-pop' ? null : 'pop'
  return null
}
// Ritmos que el audio reconoce con mucha seguridad: mandan sobre el género del artista
const AUDIO_DISTINCT = new Set(['cumbia', 'salsa', 'merengue', 'vallenato', 'regional', 'reggaeton'])
const AUDIO_FAMILY   = { regional: ['corridos'], reggaeton: ['trap-latino', 'pop-latino'] }
const LIVE_RE = /\b(en vivo|en directo|ao vivo)\b|[([/]\s*live\b|-\s*live\b|\blive (at|from|in|en|desde)\b/i
const TITLE_HINT = /\b(cumbia|cumbias|salsa|bachata|merengue|vallenato|corrido|corridos)\b/i
const TITLE_HINT_GENRE = { cumbia: 'cumbia', cumbias: 'cumbia', salsa: 'salsa', bachata: 'bachata', merengue: 'merengue',
                           vallenato: 'vallenato', corrido: 'corridos', corridos: 'corridos' }
const AUDIO_CHECKABLE = ['clasica', 'jazz', 'metal', 'electronica', 'salsa', 'cumbia', 'merengue', 'vallenato']
const DANCE_GENRES   = ['cumbia', 'salsa', 'merengue', 'reggaeton', 'bachata']
const AUDIO_MOOD = {
  sad: 'm-triste', melancholic: 'm-triste', romantic: 'm-romance', love: 'm-romance', happy: 'm-feliz', fun: 'm-feliz',
  calm: 'm-chill', relaxing: 'm-chill', soft: 'm-chill', meditative: 'm-chill',
  party: 'm-bailar', groovy: 'm-bailar', energetic: 'm-energia', upbeat: 'm-energia', powerful: 'm-energia',
}
// El modelo de mood da valores bajos (entrenado con música de stock); estos umbrales
// dejan ~10% de la biblioteca en cada uno
const AUDIO_MOOD_MIN = { 'm-chill': 0.08, 'm-energia': 0.2 }
// [clave de lyrics-mood.js, mood, palabras clave por cada 100 palabras para contar]
// Umbrales calibrados con la biblioteca (~15% de canciones por mood)
const LYRIC_MOODS = [
  ['triste', 'm-triste', 2.5], ['romance', 'm-romance', 1.8], ['feliz', 'm-feliz', 0.8],
  ['bailar', 'm-bailar', 1.0], ['peda', 'm-peda', 0.8],
]
const LYRIC_MOOD_IDS = new Set(LYRIC_MOODS.map(([, id]) => id))

const rgb = ([r, g, b]) => `rgb(${r} ${g} ${b})`

const lfm = { ready: false, tracks: {}, artists: {} }   // caché de Last.fm en memoria
const audioFeat = new Map()   // path → { styles, moods, vec } del análisis de audio
let songsByKey  = new Map()   // lfmKey → canciones (para cruzar con "similares")
let genreCache  = null

function normKey(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

// Quita "(feat. X)", "- Remastered 2011", "(En Vivo)"… para encontrarla en Last.fm
function cleanTitle(t) {
  const c = String(t || '')
    .replace(/\s*[([](?:feat|ft|with|con|prod)\.?\s[^)\]]*[)\]]/gi, '')
    .replace(/\s*[([][^)\]]*(?:remaster|en vivo|live|official|video|audio|lyric|letra|visualizer|versi[oó]n)[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+[^-]*(?:remaster|en vivo|live|versi[oó]n)[^-]*$/i, '')
    .trim()
  return c || String(t || '')
}

const trackKey = (artist, title) => normKey(artist) + '|' + normKey(cleanTitle(title))

function lookupOf(song) {
  const artist = splitArtists(song.artist)[0]
  if (!artist || !song.title) return null
  const title = cleanTitle(song.title)
  return { key: trackKey(artist, title), akey: normKey(artist), artist, title }
}

function applyTags(song) {
  const q = lookupOf(song)
  song.lfmKey  = q?.key
  song.lfmAkey = q?.akey
  const t = q ? lfm.tracks[q.key] : null
  const a = q ? lfm.artists[q.akey] : null

  // Vector de etiquetas para comparar canciones (radio)
  const vec = new Map()
  const addVec = (tags, w) => { for (const [n, c] of tags || []) vec.set(n, (vec.get(n) || 0) + w * c / 100) }
  addVec(t, 1)
  addVec(a, t?.length ? 0.3 : 0.8)
  song.tagVec = vec

  const score = new Map()
  const addScore = (tags, w, moods) => {
    for (const [n, c] of tags || []) {
      for (const id of [TAG_TO_GENRE.get(n), TAG_EXTRA.get(n)]) {
        if (!id || !!GENRE_BY_ID.get(id).mood !== moods) continue
        score.set(id, Math.max(score.get(id) || 0, w * c / 100))
      }
    }
  }
  addScore(t, 1, false)
  const trackHasGenre = score.size > 0
  if (trackHasGenre) {
    addScore(a, 0.25, false)   // 0.25 nunca llega al umbral: el artista sólo rellena huecos
  } else {
    // Las etiquetas de artista traen mucha basura ("All", "mexico"…) y el género real
    // puede tener poco peso (Espinoza Paz → banda: 5); se escala al mejor género que tenga
    addScore(a, 1, false)
    const top = Math.max(0, ...score.values())
    if (top) for (const [id, v] of score) score.set(id, v / top)
  }

  // El título a veces lo dice ("Baila Esta Cumbia", "Yo No Sé Mañana (salsa)")
  const hint = TITLE_HINT.exec(song.title || '')
  if (hint) {
    const id = TITLE_HINT_GENRE[hint[1].toLowerCase()]
    score.set(id, Math.max(score.get(id) || 0, 0.6))
  }

  // Análisis de audio: distingue una cumbia o una salsa aunque el artista sea de reggaetón
  const af = audioFeat.get(song.path)
  if (af) {
    const au = new Map()
    for (const [name, v] of af.styles) {
      const id = styleToGenre(name)
      if (id) au.set(id, Math.max(au.get(id) || 0, v))
    }
    // Si Last.fm / el título ya dicen un ritmo y el audio lo confirma aunque sea poco,
    // no se agrega otro (el modelo confunde cumbias sonideras con reggaetón)
    const confirmed = [...score.keys()].some(id => AUDIO_DISTINCT.has(id) && (au.get(id) || 0) >= 0.15)
    // Last.fm a veces confunde artistas homónimos (Alex Luna → un cantante de ópera):
    // si el género del artista se oye claramente y el audio no lo detecta, pierde peso
    if (!trackHasGenre)
      for (const id of AUDIO_CHECKABLE)
        if (score.has(id) && (au.get(id) || 0) < 0.05) score.set(id, score.get(id) * 0.2)
    const strong = [...au].filter(([id, v]) => AUDIO_DISTINCT.has(id) && v >= 0.45).map(([id]) => id)
    if (!trackHasGenre && !confirmed && strong.length) {
      const keep = new Set(strong.flatMap(id => [id, ...(AUDIO_FAMILY[id] || [])]))
      for (const [id, v] of score) if (!keep.has(id)) score.set(id, v * 0.2)
    }
    const hasLfm = score.size > 0
    for (const [id, v] of au) {
      if (v < 0.3) continue
      const ok = AUDIO_DISTINCT.has(id) ? !confirmed || score.has(id) || v >= 0.7 : !hasLfm
      if (ok) score.set(id, Math.max(score.get(id) || 0, v))
    }
  }

  // Artista latino: "rock" / "pop" / "rap" se refieren a su versión en español
  if ([...(a || []), ...(t || [])].some(([n]) => LATIN_TAGS.has(n)) ||
      af?.styles.some(([n, v]) => n.startsWith('Latin---') && v >= 0.15)) {
    for (const [from, to] of LATIN_REMAP) {
      if (!score.has(from)) continue
      score.set(to, Math.max(score.get(to) || 0, score.get(from)))
      score.delete(from)
    }
  }
  addScore(t, 1, true)
  // Ánimo por letra: lo más fiable para música en español (un corrido triste suena "alegre")
  const ly = af?.lyr
  if (ly) {
    for (const [key, id, min] of LYRIC_MOODS) {
      const v = ly[key] || 0
      if (v >= min) score.set(id, Math.max(score.get(id) || 0, Math.min(1, 0.4 + 0.15 * v / min)))
    }
  }
  // El ánimo por audio es débil; sólo rellena lo que la letra no puede decir
  // (tranquila / con energía) o canciones sin letra
  if (af) {
    for (const [name, v] of af.moods) {
      const id = AUDIO_MOOD[name]
      if (!id || v < (AUDIO_MOOD_MIN[id] || 0.25) || score.has(id) || (ly && LYRIC_MOOD_IDS.has(id))) continue
      score.set(id, v)
    }
  }
  // Peso bajo a propósito: "En vivo" no es el género principal (un corrido en vivo sigue siendo corrido)
  if (LIVE_RE.test(song.title || '') || LIVE_RE.test(song.album || '')) score.set('envivo', Math.max(score.get('envivo') || 0, 0.3))
  const dance = Math.max(0, ...DANCE_GENRES.map(id => score.get(id) || 0))
  if (dance >= 0.45) score.set('m-bailar', Math.max(score.get('m-bailar') || 0, 0.3))
  song.genreScore = score
  song.genres = [...score].filter(([id, v]) => v >= (GENRE_BY_ID.get(id).mood ? 0.2 : 0.25))
    .sort((x, y) => y[1] - x[1]).map(([id]) => id)
  song.tagText = song.genres.map(id => GENRE_BY_ID.get(id).name).join(' ') + ' ' + (t || []).map(([n]) => n).join(' ')
}

function reindexTags() {
  songsByKey = new Map()
  for (const s of allSongs) {
    applyTags(s)
    if (!s.lfmKey) continue
    if (!songsByKey.has(s.lfmKey)) songsByKey.set(s.lfmKey, [])
    songsByKey.get(s.lfmKey).push(s)
  }
  genreCache = null
}

function getGenreGroups() {
  if (genreCache) return genreCache
  const map = new Map(GENRES.map(g => [g.id, { ...g, kind: 'genre', key: g.id, songs: [] }]))
  for (const s of allSongs) for (const id of s.genres || []) map.get(id).songs.push(s)
  for (const g of map.values()) g.songs.sort((a, b) => b.genreScore.get(g.id) - a.genreScore.get(g.id))
  const list = [...map.values()].filter(g => g.songs.length).sort((a, b) => b.songs.length - a.songs.length)
  genreCache = { map, genres: list.filter(g => !g.mood), moods: list.filter(g => g.mood) }
  return genreCache
}

// Redibujar toda la biblioteca (miles de filas) tarda más de un segundo: si siguen
// siendo los mismos géneros sólo se actualiza el número de canciones de cada uno
let sidebarGenreIds = ''
function refreshSidebarGenres() {
  const gg = getGenreGroups()
  const list = [...gg.genres, ...gg.moods]
  const ids = list.map(x => x.key).sort().join(',')
  if (ids !== sidebarGenreIds) { renderSidebar(); return }
  for (const x of list) {
    const sub = document.querySelector(`#lib-list li[data-key="genre:${x.key}"] .lib-sub`)
    if (sub) sub.textContent = `${x.mood ? 'Mood' : 'Género'} • ${nSongs(x.songs.length)}`
  }
}

function genresChanged() {
  genreCache = null
  if (libFilter === 'all' || libFilter === 'genre') refreshSidebarGenres()
  const kind = viewKind(view)
  if (kind === 'home') fillGenreShelves()
  else if (kind === 'browse') buildBrowse()
  else if (view.name === 'genre') openCollection(true)
  if (currentSong) renderNpGenres()
}

// Tareas en segundo plano que comparten la línea de estado de la biblioteca
const bgStatus = { lfm: '', audio: '', radio: '' }
function setBg(key, text) {
  bgStatus[key] = text
  const t = Object.values(bgStatus).filter(Boolean).join(' · ')
  setStatus(t || `${allSongs.length} canciones`)
}

// ── Análisis de audio (proceso aparte) ────────────────────────────────────────
function decodeVec(b64) {
  const bin = atob(b64)
  const v = new Float32Array(bin.length)
  for (let i = 0; i < bin.length; i++) { const x = bin.charCodeAt(i); v[i] = (x > 127 ? x - 256 : x) / 127 }
  return v
}

function setAudioFeat(path, d) {
  if (!d || d.error) audioFeat.delete(path)
  else audioFeat.set(path, { styles: d.styles, moods: d.moods, vec: decodeVec(d.emb), lyr: d.lyr })
}

// ── Análisis para las mezclas (ritmo, tono y dónde cantan; mix-analysis.js, vox.js) ──
// Se mide la canción que suena y la siguiente, una a la vez, y se guarda por canción
let mixFeat = {}
const mixReady = (api.mixCached ? api.mixCached() : Promise.resolve({})).then(c => { mixFeat = c || {} }).catch(() => {})
const mixJobs = new Map()   // ruta → { promise, run } del análisis pendiente o en curso
const mixQueue = []         // pendientes, en orden; los urgentes (la que suena y la siguiente) van adelante
let mixRunning = false
let voxBroken = false   // si el modelo de voz no carga, no se reintenta en esta sesión
const mixWrap = rec => rec && rec.rhythm ? { rhythm: rec.rhythm, key: rec.key, voice: rec.voice ? Vox.voiceSpan(rec.voice) : null } : null
// Lo que ya está medido (para ordenar un bloque de Nat sin esperar)
function mixCacheSync(song) {
  const rec = mixFeat[song.path]
  try { return rec && rec.mtime === song.mtime ? mixWrap(rec) : null } catch { return null }
}
async function decodeMono(bytes, sr) {
  const b = await new OfflineAudioContext(1, 1, sr).decodeAudioData(bytes)
  const x = new Float32Array(b.length)
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += d[i] / b.numberOfChannels }
  return x
}
// El cálculo pesado va en un hilo aparte (mix-worker.js) para que la interfaz no se trabe; si el
// Worker no arranca, se hace aquí como antes
let mixWorker = null, mixWorkerSeq = 0
const mixWorkerJobs = new Map()
try {
  mixWorker = new Worker('mix-worker.js')
  mixWorker.onmessage = ({ data }) => { const j = mixWorkerJobs.get(data.id); if (j) { mixWorkerJobs.delete(data.id); j(data) } }
  mixWorker.onerror = e => { console.warn('Mezclas: el hilo de análisis falló', e.message); mixWorker = null; for (const j of mixWorkerJobs.values()) j({ err: 'worker' }); mixWorkerJobs.clear() }
} catch { mixWorker = null }
async function decodeChans(bytes, sr) {
  const b = await new OfflineAudioContext(1, 1, sr).decodeAudioData(bytes)
  return Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c).slice())
}
function inWorker(kind, chans, sr) {
  return new Promise((ok, bad) => {
    const id = ++mixWorkerSeq
    mixWorkerJobs.set(id, d => d.ok ? ok(d.ok) : bad(Object.assign(new Error(d.err), { voxBroken: d.voxBroken })))
    mixWorker.postMessage({ id, kind, chans, sr }, chans.map(c => c.buffer))
  })
}
async function analyzeForMix(song) {
  await mixReady
  let rec = mixFeat[song.path]
  try {
    if (rec && rec.mtime === song.mtime && (rec.voice || voxBroken)) return mixWrap(rec)
    const bytes = await api.fileBytes(song.path)
    if (!rec || rec.mtime !== song.mtime) {
      if (mixWorker) {
        const r = await inWorker('rhythm', await decodeChans(bytes.slice(0), MixAnalysis.SR), MixAnalysis.SR)
        rec = { mtime: song.mtime, ...r }
      } else {
        const x = await decodeMono(bytes.slice(0), MixAnalysis.SR)
        rec = { mtime: song.mtime, rhythm: MixAnalysis.analyzeRhythm(x, MixAnalysis.SR), key: { camelot: MixAnalysis.detectKey(x, MixAnalysis.SR).camelot } }
      }
    }
    // Dónde cantan: sólo el primer y el último minuto (es lo que importa para mezclar). Si el modelo
    // no carga se deja de intentar; si falla con una canción, sólo esa se queda sin datos de voz
    if (!voxBroken && mixWorker) {
      try { rec.voice = await inWorker('voice', await decodeChans(bytes.slice(0), Mel.SR), Mel.SR) }
      catch (e) { if (e.voxBroken) voxBroken = true; console.warn('Mezclas: sin datos de voz para', song.title, e.message) }
    } else if (!voxBroken) {
      try { await Vox.load() } catch (e) { voxBroken = true; console.warn('Mezclas: el modelo de voz no cargó', e.message) }
      if (!voxBroken) try {
        const y = await decodeMono(bytes.slice(0), Mel.SR), dur = y.length / Mel.SR
        rec.voice = await Vox.timeline(y, dur > 130 ? [{ from: 0, to: 60 }, { from: dur - 60, to: dur }] : [{ from: 0, to: dur }])
      } catch (e) { console.warn('Mezclas: sin datos de voz para', song.title, e.message) }
    }
    mixFeat[song.path] = rec
    api.mixSave(song.path, rec)
    return mixWrap(rec)
  } catch (e) {
    console.warn('Mezclas: no se pudo analizar', song.title, e.message)
    try { return rec ? mixWrap(rec) : null } catch { return null }
  }
}
async function mixPump() {
  if (mixRunning) return
  mixRunning = true
  while (mixQueue.length) {
    const job = mixQueue.shift()
    try { job.resolve(await analyzeForMix(job.song)) } catch { job.resolve(null) }
    mixJobs.delete(job.song.path)
  }
  mixRunning = false
}
// SongInfo de la canción (del caché o midiéndola); null si no se pudo. urgent: la que suena y la
// siguiente se miden antes que las de los bloques de Nat (que a lo mejor ni suenan)
function mixInfo(song, { urgent = false } = {}) {
  if (!song || !api.fileBytes || song.online) return Promise.resolve(null)   // de internet: sin medir (gastaría datos)
  const have = mixJobs.get(song.path)
  if (have) {
    if (urgent) { have.urgent = true; const i = mixQueue.indexOf(have); if (i > 0) { mixQueue.splice(i, 1); mixQueue.unshift(have) } }
    return have.promise
  }
  const job = { song }
  job.promise = new Promise(r => { job.resolve = r })
  mixJobs.set(song.path, job)
  if (urgent) mixQueue.unshift(job)
  else {
    mixQueue.push(job)
    // a lo mucho 12 sin prisa: las más viejas (de bloques que ya no van a sonar) se sueltan
    const lazy = mixQueue.filter(j => !j.urgent)
    if (lazy.length > 12) { const drop = lazy[0]; mixQueue.splice(mixQueue.indexOf(drop), 1); mixJobs.delete(drop.song.path); drop.resolve(null) }
  }
  job.urgent = urgent
  mixPump()
  return job.promise
}

// ── Mezclas: cuándo y cómo (mix-plan.js elige, mixer.js toca) ──
let mixOn = load('mixOn', true)
const mixer = Mixer.create({ audioCtx, audio, srcNode, analyser, gainNode })
let mixAuto = false               // la mezcla misma está pasando a la siguiente (no es el usuario)
let mixPlan = null, mixPlanFor = ''
const nextByMix = () => { mixAuto = true; try { nextSong() } finally { mixAuto = false } }
// Pausa del usuario (botón, notificación, audífonos): se suelta la mezcla y se pausa
function userPause() { mixer.cancel(); audio.pause() }
// "Siguiente" del usuario: cambio rápido y suave de ~1 s si hay siguiente en la lista
function userNext() {
  if (mixOn && !audio.paused && currentSong && upcoming(1).length) mixer.quick(nextByMix)
  else { mixer.cancel(); nextSong() }
}
// Álbum que se pega (en vivo, conceptual): la siguiente es del mismo álbum, va justo después en la
// lista y la que suena no termina en silencio → no se mezcla
function gaplessPair(a, b, A) {
  return !!A && albumKey(a) === albumKey(b) && filtered[currentIdx + 1] === b && A.rhythm.soundEnd > A.rhythm.dur - 0.5
}
function mixTick() {
  if (!mixOn || mixer.busy || audio.paused || !currentSong || repeatMode === 2) return
  if (sleepTimer?.endOfSong) return   // apagado al terminar la canción: esta termina sola y se detiene
  const ni = upcoming(1)[0]
  if (ni == null) return   // fin de la lista (o del bloque de Nat): sin mezcla
  const cur = currentSong, next = filtered[ni], key = cur.path + '>' + next.path
  // la siguiente real: si cambió la fila o el aleatorio, se arma otro plan
  if (mixPlanFor !== key) {
    mixPlanFor = key
    mixPlan = null
    Promise.all([mixInfo(cur, { urgent: true }), mixInfo(next, { urgent: true })]).then(([A, B]) => {
      if (mixPlanFor === key) mixPlan = MixPlan.choosePlan(A, B, { gapless: gaplessPair(cur, next, A) })
    }).catch(() => {})
  }
  const dur = audio.duration
  if (!isFinite(dur) || dur <= 0) return
  // a 8 s del final sin análisis todavía: transición suave de respaldo
  if (!mixPlan && dur - audio.currentTime <= 8) mixPlan = MixPlan.choosePlan(null, null, {})
  const plan = mixPlan
  if (!plan || plan.mode === 'none') return
  if (plan.mixStart == null) { plan.mixStart = Math.max(0, dur - plan.mixLen); plan.cutAt = dur }
  // una sola vez por plan: si la mezcla falla, la canción termina normal (sin reintentar a cada rato)
  if (!plan.started && audio.currentTime >= plan.mixStart - 2.5 && audio.currentTime < plan.mixStart + 1) { plan.started = true; mixer.run(plan, nextByMix) }
}
setInterval(mixTick, 100)

let audioDirty = 0
async function analyzeAudio(files) {
  const cached = await api.audioCached()
  for (const [p, d] of Object.entries(cached)) setAudioFeat(p, d)
  reindexTags()
  genresChanged()
  const n = await api.audioAnalyze(files)
  if (n) setBg('audio', `Analizando audio… faltan ${n}`)
}

api.onAudioResult(({ path, data }) => {
  setAudioFeat(path, data)
  const s = songByPath.get(path)
  if (s) applyTags(s)
  if (++audioDirty >= 40) { audioDirty = 0; genresChanged() }
})
api.onAudioProgress(m => {
  if (m.type === 'fatal') { console.error('Análisis de audio:', m.error); setBg('audio', 'Análisis de audio no disponible'); return }
  if (m.lyrics) { setBg('audio', `Leyendo letras… faltan ${m.lyrics}`); return }
  if (m.left) { setBg('audio', `Analizando audio… faltan ${m.left}`); return }
  setBg('audio', '')
  audioDirty = 0
  genresChanged()
})

// Clasifica en segundo plano las canciones que aún no tienen etiquetas
let tagRun = 0
async function tagLibrary() {
  const run = ++tagRun
  const [st, cached] = await Promise.all([api.lastfmStatus(), api.lastfmCached()])
  if (run !== tagRun) return
  lfm.ready   = st.hasKey
  lfm.lastfm  = st.lastfm ?? st.hasKey
  lfm.source  = st.source || 'Last.fm'
  lfm.tracks  = cached.tracks
  lfm.artists = cached.artists
  reindexTags()
  genresChanged()
  if (!lfm.ready) return

  const seen = new Set()
  const todo = allSongs.filter(s => s.lfmKey && !(s.lfmKey in lfm.tracks) && !seen.has(s.lfmKey) && seen.add(s.lfmKey))
  // De 20 en 20 a la vez: con Last.fm igual van en fila (main.js respeta su límite); con Claude
  // las 20 se clasifican en una sola pregunta
  const STEP = 20
  for (let i = 0; i < todo.length; i += STEP) {
    if (run !== tagRun) return
    const qs = todo.slice(i, i + STEP).map(lookupOf).filter(q => q && !(q.key in lfm.tracks))
    if (!qs.length) continue
    setBg('lfm', `Géneros (${lfm.source}) ${Math.min(i + STEP, todo.length)}/${todo.length}`)
    let rs
    try {
      rs = await Promise.all(qs.map(q => api.lastfmTags(q)))
    } catch (e) {
      setBg('lfm', String(e.message).includes('invalid-key')
        ? 'La API key de Last.fm no es válida'
        : `Sin conexión con ${lfm.source}`)
      return
    }
    if (run !== tagRun) return
    if (rs.some(r => !r)) { setBg('lfm', ''); return }
    qs.forEach((q, k) => {
      lfm.tracks[q.key]   = rs[k].track
      lfm.artists[q.akey] = rs[k].artist
      for (const s of songsByKey.get(q.key) || []) applyTags(s)
    })
    if (i % 60 === 40) genresChanged()
  }
  if (todo.length) genresChanged()
  setBg('lfm', '')
}

// ── Radio (aleatorio inteligente) ─────────────────────────────────────────────
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0
  for (const [k, v] of a) { na += v * v; const w = b.get(k); if (w) dot += v * w }
  for (const v of b.values()) nb += v * v
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}

async function startRadio(seed, { quiet = false } = {}) {
  if (!seed) return
  setBg('radio', 'Armando radio…')
  const list = await similarSongs(seed)
  setBg('radio', '')
  const ctx = { key: 'radio:' + seed.path, title: `Radio de ${seed.title}` }
  if (seed === currentSong) {
    // Sigue sonando la misma canción; sólo cambia lo que viene después
    playContext = ctx
    filtered = [seed, ...list]
    currentIdx = 0
    if (shuffle) buildShuffleQueue()
    markSidebar()
    renderRight()
    updatePlayButtons()
  } else {
    playList([seed, ...list], 0, ctx)
  }
  if (!quiet && rightMode !== 'queue') setRight('queue')
}

// Hasta 50 canciones parecidas a `seed`, en orden barajado ponderado (radio y DJ)
async function similarSongs(seed) {
  const q = lookupOf(seed)
  let sim = null
  if (lfm.ready && q) {
    try {
      if (!(q.key in lfm.tracks)) {
        const r = await api.lastfmTags(q)
        if (r) { lfm.tracks[q.key] = r.track; lfm.artists[q.akey] = r.artist; applyTags(seed) }
      }
      sim = await api.lastfmSimilar(q)
    } catch {}
  }

  const score = new Map()
  const add = (s, v) => { if (s !== seed) score.set(s, (score.get(s) || 0) + v) }

  // 1) Lo que Last.fm dice que escucha la gente junto con esta canción
  if (sim) {
    for (const [a, t, m] of sim.tracks)
      for (const s of songsByKey.get(trackKey(a, t)) || []) add(s, 1 + m)
    const simArtists = new Map(sim.artists.map(([a, m]) => [normKey(a), m]))
    for (const s of allSongs) { const m = simArtists.get(s.lfmAkey); if (m) add(s, 0.4 * m) }
  }
  // 2) Canciones con etiquetas parecidas (mismo género / mood)
  if (seed.tagVec?.size) {
    for (const s of allSongs) {
      if (!s.tagVec?.size) continue
      const c = cosine(seed.tagVec, s.tagVec)
      if (c > 0.3) add(s, 0.8 * c)
    }
  }
  // 3) Canciones que SUENAN parecido (huella del análisis de audio). Se resta la
  // media de la biblioteca para que cuente lo que distingue a cada canción.
  const seedVec = audioFeat.get(seed.path)?.vec
  if (seedVec) {
    const vecs = allSongs.map(s => audioFeat.get(s.path)?.vec)
    const mean = new Float32Array(seedVec.length)
    let n = 0
    for (const v of vecs) if (v) { n++; for (let i = 0; i < v.length; i++) mean[i] += v[i] }
    for (let i = 0; i < mean.length; i++) mean[i] /= n
    const center = v => {
      const c = new Float32Array(v.length)
      let norm = 0
      for (let i = 0; i < v.length; i++) { c[i] = v[i] - mean[i]; norm += c[i] * c[i] }
      norm = Math.sqrt(norm) || 1
      for (let i = 0; i < v.length; i++) c[i] /= norm
      return c
    }
    const cs = center(seedVec)
    allSongs.forEach((s, k) => {
      if (!vecs[k] || s === seed) return
      const cv = center(vecs[k])
      let c = 0
      for (let i = 0; i < cs.length; i++) c += cs[i] * cv[i]
      if (c > 0.3) add(s, 3 * (c - 0.3))
    })
  }
  // 4) Un poco del mismo artista
  for (const s of allSongs) if (s.lfmAkey && s.lfmAkey === seed.lfmAkey) add(s, 0.3)

  let picks = [...score].sort((a, b) => b[1] - a[1]).slice(0, 80)
  if (picks.length < 10) {
    const ak = albumKey(seed)
    for (const s of allSongs) if (albumKey(s) === ak || s.artist === seed.artist) add(s, 0.1)
    picks = [...score].sort((a, b) => b[1] - a[1]).slice(0, 80)
  }
  // Barajado ponderado: lo más parecido tiende a salir antes, pero cada radio es distinta
  return picks.map(([s, v]) => [s, Math.pow(Math.random(), 1 / v)])
    .sort((a, b) => b[1] - a[1]).slice(0, 50).map(([s]) => s)
}

// ── Navegación ────────────────────────────────────────────────────────────────
function viewKey(v) { return `${v.name}:${v.key ?? v.q ?? ''}` }
function viewKind(v) { return ['home', 'lyrics', 'search', 'stats', 'history', 'browse'].includes(v.name) ? v.name : 'collection' }

function navigate(v) {
  if (viewKey(v) === viewKey(view)) return
  histBack.push(view)
  histFwd = []
  view = v
  renderView()
}

// Al cambiar de pestaña en el celular: "atrás" sólo recorre lo que abriste en esa pestaña (antes se
// mezclaban todas y te regresaba a páginas viejas de otras pestañas)
function resetNavHistory() {
  histBack = []
  histFwd = []
  $('btn-back').disabled = true
  $('btn-fwd').disabled = true
}

function goBack() {
  if (!histBack.length) return
  histFwd.push(view)
  view = histBack.pop()
  renderView()
}

function goForward() {
  if (!histFwd.length) return
  histBack.push(view)
  view = histFwd.pop()
  renderView()
}

function renderView() {
  const kind = viewKind(view)
  for (const k of ['home', 'search', 'collection', 'lyrics', 'stats', 'history', 'browse']) $('view-' + k).hidden = k !== kind
  $('btn-home').classList.toggle('active', kind === 'home')
  $('btn-lyrics').classList.toggle('active', kind === 'lyrics')
  $('btn-back').disabled = !histBack.length
  $('btn-fwd').disabled  = !histFwd.length
  if (view.q != null) {
    $('search').value = view.q
    $('search-clear').hidden = false
  } else if (kind !== 'lyrics') {
    $('search').value = ''
    $('search-clear').hidden = true
  }

  if (kind === 'home') buildHome()
  else if (kind === 'search') buildSearch()
  else if (kind === 'collection') openCollection()
  else if (kind === 'stats') buildStats()
  else if (kind === 'browse') buildBrowse()
  else if (kind === 'history') { historyShown = 60; buildHistory() }
  else { curLyric = -1; syncLyrics(heardTime(), true) }
  markSidebar()
}

// ── Sidebar: Tu biblioteca ────────────────────────────────────────────────────
// Son miles de filas: las primeras salen al instante y las demás se van armando en pedacitos
// (antes se armaban todas de golpe y la app tardaba segundos en mostrar el inicio)
let sidebarJob = 0
function renderSidebar() {
  document.querySelectorAll('.sb-chips .chip').forEach(c =>
    c.classList.toggle('active', c.dataset.filter === libFilter))

  const ul = $('lib-list')
  const keepTop = ul.scrollTop
  ul.innerHTML = ''
  const rows = []
  const frag = { appendChild: li => rows.push(() => li) }

  const add = (...args) => rows.push(() => sidebarRow(...args))
  const sidebarRow = (key, nav, title, sub, fillThumb, round) => {
    const li = document.createElement('li')
    li.dataset.key = key
    li.title = title
    const th = document.createElement('div')
    th.className = 'lib-thumb' + (round ? ' round' : '')
    // La imagen se carga hasta que la fila se ve
    th._lazy = () => fillThumb(th)
    lazyObs.observe(th)
    const tx = document.createElement('div')
    tx.className = 'lib-text'
    tx.innerHTML = `<div class="lib-name">${esc(title)}</div><div class="lib-sub">${esc(sub)}</div>`
    const spk = document.createElement('span')
    spk.className = 'lib-playing'
    spk.innerHTML = svg(I.volMid)
    li.append(th, tx, spk)
    li.addEventListener('click', () => navigate(nav))
    return li
  }

  if (libFilter === 'all') {
    add('liked:', { name: 'liked' }, 'Tus me gusta', `Playlist • ${nSongs(likedPaths.size)}`,
      th => { th.classList.add('tile-liked'); th.innerHTML = svg(I.heartFill) })
    add('songs:', { name: 'songs' }, 'Todas las canciones', `Playlist • ${nSongs(allSongs.length)}`,
      th => { th.classList.add('tile-songs'); th.innerHTML = svg(I.note) })
    add('history:', { name: 'history' }, 'Historial', 'Lo que escuchaste, por fecha',
      th => { th.classList.add('tile-history'); th.innerHTML = svg(I.history) })
  }

  sidebarGenreIds = ''
  if (libFilter === 'all' || libFilter === 'genre') {
    const gg = getGenreGroups()
    sidebarGenreIds = [...gg.genres, ...gg.moods].map(x => x.key).sort().join(',')
    for (const x of [...gg.genres, ...gg.moods])
      add(`genre:${x.key}`, { name: 'genre', key: x.key }, x.name, `${x.mood ? 'Mood' : 'Género'} • ${nSongs(x.songs.length)}`,
        th => fillMosaic(th, `genre:${x.key}`, x.songs, x.color))
    if (libFilter === 'genre' && !gg.genres.length) {
      const li = document.createElement('li')
      li.className = 'lib-cta'
      li.innerHTML = lfm.ready
        ? '<div class="lib-sub">Clasificando tu música… los géneros irán apareciendo aquí.</div>'
        : '<div class="lib-name">Ordena tu música por género</div><div class="lib-sub">Conecta Last.fm para empezar →</div>'
      if (!lfm.ready) li.addEventListener('click', openSettings)
      frag.appendChild(li)
    }
  }

  const g = getGroups()
  // Carpetas (como playlists): en "Todo" van antes de los artistas
  if (libFilter === 'all' || libFilter === 'folder')
    g.folderList.forEach(f => add(`folder:${f.key}`, { name: 'folder', key: f.key }, f.name, `Carpeta • ${nSongs(f.songs.length)}`,
      th => fillMosaic(th, `folder:${f.key}`, f.songs, [70, 70, 70])))
  if (libFilter === 'all' || libFilter === 'artist')
    g.artistList.forEach(a => add(`artist:${a.key}`, { name: 'artist', key: a.key }, a.name, 'Artista',
      th => fillCover(th, a.songs, I.person), true))
  if (libFilter === 'all' || libFilter === 'album')
    g.albumList.forEach(a => add(`album:${a.key}`, { name: 'album', key: a.key }, a.name, `Álbum • ${a.artist || 'Varios artistas'}`,
      th => fillCover(th, a.songs, I.disc)))

  const job = ++sidebarJob
  const put = (from, to) => {
    const f = document.createDocumentFragment()
    for (let i = from; i < Math.min(to, rows.length); i++) f.appendChild(rows[i]())
    ul.appendChild(f)
    markSidebar()
  }
  put(0, 60)
  ul.scrollTop = keepTop
  const more = from => {
    if (job !== sidebarJob || from >= rows.length) return
    put(from, from + 150)
    setTimeout(() => more(from + 150), 16)
  }
  setTimeout(() => more(60), 300)
}

function markSidebar() {
  const vk = viewKey(view)
  document.querySelectorAll('#lib-list li').forEach(li => {
    li.classList.toggle('active', li.dataset.key === vk)
    li.classList.toggle('playing', !!playContext && li.dataset.key === playContext.key)
  })
}

function setStatus(t) { $('lib-status').textContent = t }
// Aviso: título corto, detalle opcional y tipo (ok, err, info). En escritorio sale como tarjeta
// arriba a la derecha (desk-ui.js); el celular sigue recibiendo el texto de siempre (sd-notify)
function notify(title, body = '', type = 'info') {
  const t = body ? `${title}. ${body}` : title
  setStatus(t)
  window.dispatchEvent(new CustomEvent('sd-notify', { detail: t }))
  window.dispatchEvent(new CustomEvent('sd-note', { detail: { title, body, type } }))
}
// Por qué falló algo de internet, dicho corto
function netErrText(e) {
  const m = String(e?.message || e || '')
  const until = /en pausa hasta las (\d{1,2}:\d{2})/.exec(m)
  if (until) return `YouTube está en pausa hasta las ${until[1]}`
  if (netBotBlock(m)) return 'YouTube pide confirmar que no eres un bot'
  if (/http 40[34]|http 410/.test(m)) return 'YouTube no dejó bajarla completa'
  if (/respuesta mala/.test(m)) return 'YouTube mandó pedazos que no cuadran'
  if (/cambió de tamaño/.test(m)) return 'El audio cambió a media descarga'
  if (/tardó|timeout|aborted/i.test(m)) return 'Tardó demasiado en contestar'
  if (/fetch failed|network|sin datos|ENOTFOUND|ECONN/i.test(m)) return 'Sin conexión a internet'
  return 'Algo falló con YouTube'
}

// ── Home ──────────────────────────────────────────────────────────────────────
function playButton(cls) {
  const b = document.createElement('button')
  b.className = cls
  b.title = 'Reproducir'
  b.innerHTML = svg(I.play, 22)
  return b
}

function setHomeColor(src) {
  const bg = $('home-bg')
  if (!src) { bg.style.backgroundColor = ''; return }
  coverColor(src).then(c => { bg.style.backgroundColor = tone(c, 0.32) })
}

function makeCard(g) {
  const round = g.kind === 'artist'
  const card = document.createElement('div')
  card.className = 'card'
  card.innerHTML =
    `<div class="card-img-wrap"><div class="card-img${round ? ' round' : ''}"></div></div>` +
    `<div class="card-title">${esc(g.name)}</div>` +
    `<div class="card-sub">${esc(round ? 'Artista' : (g.artist || 'Varios artistas'))}</div>`
  fillCover(card.querySelector('.card-img'), g.songs, round ? I.person : I.disc)
  const btn = playButton('card-play')
  btn.addEventListener('click', e => { e.stopPropagation(); playList(g.songs, null, groupCtx(g)) })
  card.querySelector('.card-img-wrap').appendChild(btn)
  card.addEventListener('click', () => navigate({ name: g.kind, key: g.key }))
  return card
}

// Álbum de YouTube Music (en Buscar): abre su página con sus canciones
function makeNetAlbumCard(a) {
  const card = document.createElement('div')
  card.className = 'card'
  card.innerHTML = `<div class="card-img-wrap"><div class="card-img">${a.thumb ? `<img src="${esc(a.thumb)}" alt="" loading="lazy">` : svg(I.disc)}</div></div>` +
    `<div class="card-title">${esc(a.title)}</div><div class="card-sub">${esc(a.artist || 'Álbum')}</div>`
  card.addEventListener('click', () => navigate({ name: 'netalbum', key: a.url, title: a.title, artist: a.artist, cover: a.thumb }))
  return card
}

function fillShelf(id, groups) {
  const row = $(id)
  row.innerHTML = ''
  row.closest('.shelf').hidden = !groups.length
  const frag = document.createDocumentFragment()
  groups.forEach(g => frag.appendChild(makeCard(g)))
  row.appendChild(frag)
}

// ── Mixes del día (como los "Mix diario" de Spotify): cambian cada día ─────────
// Mismo día = mismos mixes (azar con semilla de la fecha); al día siguiente, otras canciones
function seeded(seed) {
  let a = 0
  for (const c of seed) a = (a * 31 + c.charCodeAt(0)) | 0
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
let mixCache = null
function dailyMixes() {
  const day = new Date().toLocaleDateString('en-CA')
  // Se vuelven a armar si cambia la biblioteca o llegan los géneros (al abrir la app tardan)
  const sig = allSongs.length + '|' + getGenreGroups().genres.length
  if (mixCache?.day === day && mixCache.sig === sig) return mixCache.mixes
  const rnd = seeded(day)
  const pickN = (pool, n, weight) => {
    const out = [], left = [...new Map(pool.map(s => [songKey(s), s])).values()]
    while (out.length < n && left.length) {
      const ws = left.map(weight), sum = ws.reduce((a, b) => a + b, 0)
      let r = rnd() * sum, i = 0
      while (i < left.length - 1 && (r -= ws[i]) > 0) i++
      out.push(left.splice(i, 1)[0])
    }
    return out
  }
  const artistsOf = songs => [...new Set(songs.flatMap(s => splitArtists(s.artist).slice(0, 1)))].slice(0, 3).join(', ')
  const mixes = []
  // Uno por cada género que más escuchas: tus favoritas pesan más y se cuelan algunas que casi no oyes
  const gg = getGenreGroups()
  const score = g => g.songs.reduce((a, s) => a + affinity(s), 0)
  const top = [...gg.genres].filter(g => g.songs.length >= 15).sort((a, b) => score(b) - score(a)).slice(0, 6)
  top.forEach((g, i) => {
    const songs = pickN(g.songs, 30, s => 1 + Math.log1p(affinity(s)) * 1.5 + (plays[s.path] ? 0 : 0.6))
    mixes.push({ kind: 'mix', key: 'g' + i, name: `Mix de ${g.name}`, songs, artist: artistsOf(songs), color: g.color })
  })
  const never = allSongs.filter(s => !plays[s.path])
  if (never.length >= 10) {
    const songs = pickN(never, 30, () => 1)
    mixes.push({ kind: 'mix', key: 'new', name: 'Descubrimiento del día', songs, artist: 'Canciones tuyas que nunca has escuchado', color: [30, 90, 160] })
  }
  const back = allSongs.filter(forgotten)
  if (back.length >= 8) {
    const songs = pickN(back, 30, s => 1 + Math.log1p(affinity(s)))
    mixes.push({ kind: 'mix', key: 'back', name: 'De vuelta a…', songs, artist: 'Las que te gustaban y ya no pones', color: [150, 90, 30] })
  }
  const t = Date.now() - 30 * 864e5
  const recent = allSongs.filter(s => plays[s.path]?.last > t).sort((a, b) => affinity(b) - affinity(a)).slice(0, 30)
  if (recent.length >= 10) mixes.push({ kind: 'mix', key: 'rep', name: 'Tu repetición', songs: recent, artist: 'Lo que más estás oyendo', color: [120, 30, 120] })
  mixCache = { day, sig, mixes }
  return mixes
}

function buildHome() {
  const h = new Date().getHours()
  $('home-greeting').textContent =
    h >= 6 && h < 12 ? 'Buenos días' :
    h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches'

  const recents = recentPaths.map(p => songByPath.get(p)).filter(Boolean)
  const tiles = [
    { title: 'DJ Nat', cls: 'tile-dj', html: '<span class="mini-orb"><i></i><i></i><i></i></span><b>DJ</b>',
      open: () => { if (rightMode !== 'dj') setRight('dj') }, play: () => djStart() },
    { title: 'Tus me gusta', cls: 'tile-liked', icon: I.heartFill,
      open: () => navigate({ name: 'liked' }), play: () => playList(likedSongs(), null, LIKED_CTX) },
    { title: 'Todas las canciones', cls: 'tile-songs', icon: I.note,
      open: () => navigate({ name: 'songs' }), play: () => playList(allSongs, null, SONGS_CTX) },
    ...(recents.length ? recents : allSongs).slice(0, 5).map(s => ({
      title: s.title, song: s,
      open: () => navigate({ name: 'album', key: albumKey(s) }),
      play: () => playInLibrary(s),
    })),
  ]

  const grid = $('home-tiles')
  grid.innerHTML = ''
  for (const t of tiles) {
    const el = document.createElement('div')
    el.className = 'tile'
    const img = document.createElement('div')
    img.className = 'tile-img'
    if (t.song) fillCover(img, [t.song], I.note)
    else { img.classList.add(t.cls); img.innerHTML = t.html || svg(t.icon) }
    const name = document.createElement('span')
    name.className = 'tile-name'
    name.textContent = t.title
    const btn = playButton('card-play')
    btn.addEventListener('click', e => { e.stopPropagation(); t.play() })
    el.append(img, name, btn)
    el.addEventListener('click', t.open)
    el.addEventListener('mouseenter', () => { if (t.song?.cover) setHomeColor(t.song.cover) })
    grid.appendChild(el)
  }
  setHomeColor(recents.find(s => s.cover)?.cover)

  const g = getGroups()
  const bySize = (a, b) => b.songs.length - a.songs.length
  const recentAlbums = [...new Set(recents.map(albumKey))].map(k => g.albums.get(k)).filter(Boolean)
  fillShelf('home-mixes', dailyMixes())
  fillHomeStats()
  fillShelf('home-recent-albums', recentAlbums.slice(0, 12))
  fillGenreShelves()
  fillShelf('home-artists', g.artistList.filter(a => a.name !== 'Artista desconocido').sort(bySize).slice(0, 12))
  fillShelf('home-albums', [...g.albumList].sort(bySize).slice(0, 12))
}

function makeGenreCard(g) {
  const card = document.createElement('div')
  card.className = 'card'
  card.innerHTML =
    `<div class="card-img-wrap"><div class="card-img genre-img" style="background:${rgb(g.color)}">` +
    `<span class="genre-name">${esc(g.name)}</span><div class="genre-art"></div></div></div>` +
    `<div class="card-title">${esc(g.name)}</div><div class="card-sub">${nSongs(g.songs.length)}</div>`
  fillCover(card.querySelector('.genre-art'), g.songs, I.tag)
  const btn = playButton('card-play')
  btn.addEventListener('click', e => { e.stopPropagation(); playList(g.songs, null, groupCtx(g)) })
  card.querySelector('.card-img-wrap').appendChild(btn)
  card.addEventListener('click', () => navigate({ name: g.kind === 'tag' ? 'tag' : 'genre', key: g.key }))
  return card
}

function fillGenreShelves() {
  fillShelf('home-mixes', dailyMixes())   // los mixes de género necesitan los géneros
  const gg = getGenreGroups()
  for (const [id, list] of [['home-genres', gg.genres], ['home-moods', gg.moods]]) {
    const row = $(id)
    row.innerHTML = ''
    row.closest('.shelf').hidden = !list.length && (lfm.ready || id === 'home-moods')
    const frag = document.createDocumentFragment()
    list.slice(0, 16).forEach(g => frag.appendChild(makeGenreCard(g)))
    if (!list.length && !lfm.ready && id === 'home-genres') {
      const card = document.createElement('div')
      card.className = 'card'
      card.innerHTML =
        `<div class="card-img-wrap"><div class="card-img genre-img genre-cta"><span class="genre-name">Ordena tu música por género</span></div></div>` +
        `<div class="card-title">Conectar Last.fm</div><div class="card-sub">Géneros, mood y radio</div>`
      card.addEventListener('click', openSettings)
      frag.appendChild(card)
    }
    row.appendChild(frag)
  }
}

// ── Búsqueda ──────────────────────────────────────────────────────────────────
function searchMatches(q) {
  const f = fold(q)
  // Etiquetas de estilo (Last.fm) y géneros detectados: "electrocumbia" → Raymix.
  // Con menos de 3 letras casi cualquier etiqueta coincide, así que no se usan.
  const useTags = f.length >= 3
  const tagHit = tags => useTags && (tags || []).some(([n, c]) => c >= 20 && fold(n).includes(f))
  // Palabras con las que la gente pide un mood: "triste", "canciones tristes", "para la peda"…
  const words = f.split(/\s+/)
  const aliasHit = x => useTags && (x.alias || []).some(a => {
    const fa = fold(a)
    return fa === f || fa.startsWith(f) || (fa.length >= 4 && (words.includes(fa) || f.includes(fa + ' ') || f.endsWith(' ' + fa)))
  })
  const genreHit = s => useTags && (s.genres || []).some(id => {
    const g = GENRE_BY_ID.get(id)
    return fold(g.name).includes(f) || aliasHit(g)
  })
  const songTagHit = s => tagHit(lfm.tracks[s.lfmKey]) || tagHit(lfm.artists[s.lfmAkey]) || genreHit(s)

  const rank = s => {
    const t = fold(s.title)
    return t === f ? 0 : t.startsWith(f) ? 1 : t.includes(f) ? 2
         : fold(s.artist).includes(f) ? 3 : fold(s.album).includes(f) ? 4 : songTagHit(s) ? 5 : -1
  }
  const songs = allSongs.map(s => [s, rank(s)]).filter(([, r]) => r >= 0)
    .sort((a, b) => a[1] - b[1]).map(([s]) => s)

  const g = getGroups(), gg = getGenreGroups()
  const byName = list => list.filter(x => fold(x.name).includes(f))
    .sort((a, b) => fold(b.name).startsWith(f) - fold(a.name).startsWith(f) || b.songs.length - a.songs.length)
  const named = byName(g.artistList.filter(a => a.name !== 'Artista desconocido'))
  const tagged = g.artistList.filter(a => !named.includes(a) && tagHit(lfm.artists[normKey(a.name)]))
    .sort((a, b) => b.songs.length - a.songs.length)
  const direct = x => fold(x.name).includes(f) || aliasHit(x)
  const genres = [...gg.genres, ...gg.moods]
    .filter(x => direct(x) || (useTags && x.tags.some(t => fold(t).includes(f))))
    .sort((a, b) => direct(b) - direct(a) || b.songs.length - a.songs.length)
  const moodAlias = genres.find(aliasHit)
  // Playlist del estilo buscado: canciones cuya etiqueta coincide (sin contar el nombre)
  const tagSongs = allSongs.filter(s => tagHit(lfm.tracks[s.lfmKey]) || tagHit(lfm.artists[s.lfmAkey]))
  const exactTag = genres.find(x => x.tags.some(t => fold(t) === f))
  const style = tagSongs.length && !moodAlias && !genres.some(x => fold(x.name) === f) && {
    kind: 'tag', key: f, songs: tagSongs, tags: [],
    name: q.trim().replace(/^./, c => c.toUpperCase()),
    color: exactTag?.color || [90, 90, 90],
  }
  return {
    songs, style, moodAlias,
    genres: style ? [style, ...genres] : genres,
    nameSongs: songs.filter(s => rank(s) < 5).length,
    artists: [...named, ...tagged],
    namedArtists: named.length,
    albums:  byName(g.albumList),
  }
}

// El mejor resultado: lo que se llame así; si nada coincide por nombre, el artista
// cuyo estilo coincide (buscar "electrocumbia" pone a Raymix arriba)
function bestMatch(q, m) {
  const f = fold(q)
  const exact = list => list.find(x => fold(x.name) === f)
  const starts = list => list.find(x => fold(x.name).startsWith(f))
  const song = m.nameSongs ? { kind: 'song', song: m.songs[0] } : null
  // "electrocumbia" / "corridos tumbados" → playlist de ese estilo
  return exact(m.genres) || exact(m.artists.slice(0, m.namedArtists)) || m.moodAlias || m.style ||
         (song && fold(song.song.title).startsWith(f) && song) ||
         m.genres.find(x => fold(x.name).includes(f)) || starts(m.artists.slice(0, m.namedArtists)) ||
         song || m.albums[0] || m.artists[0] || m.genres[0] ||
         (m.songs[0] && { kind: 'song', song: m.songs[0] }) || null
}

const searchCtx = () => ({ key: viewKey(view), title: `Búsqueda "${view.q}"` })

function playSongAlone(s) {
  if (s === currentSong) { togglePlay(); return }
  playList([s], 0, searchCtx())
}

function makeBestCard(b) {
  const el = document.createElement('div')
  el.className = 'best-card'
  const img = document.createElement('div')
  img.className = 'best-img'
  let title, sub, play, open
  if (b.kind === 'song') {
    const s = b.song
    fillCover(img, [s], I.note)
    title = s.title
    sub = `<span class="best-pill">Canción</span> ${artistLinks(s.artist)}`
    play = () => playSongAlone(s)
    open = () => navigate({ name: 'album', key: albumKey(s) })
  } else if (b.kind === 'genre' || b.kind === 'tag') {
    fillMosaic(img, `${b.kind}:${b.key}`, b.songs, b.color)
    title = b.name
    sub = `<span class="best-pill">${b.kind === 'tag' ? 'Estilo' : b.mood ? 'Mood' : 'Género'}</span> ${nSongs(b.songs.length)}`
    play = () => playList(b.songs, null, groupCtx(b))
    open = () => navigate({ name: b.kind, key: b.key })
  } else {
    if (b.kind === 'artist') img.classList.add('round')
    fillCover(img, b.songs, b.kind === 'artist' ? I.person : I.disc)
    title = b.name
    sub = `<span class="best-pill">${b.kind === 'artist' ? 'Artista' : 'Álbum'}</span> ${nSongs(b.songs.length)}`
    play = () => playList(b.songs, null, groupCtx(b))
    open = () => navigate({ name: b.kind, key: b.key })
  }
  const t = document.createElement('div')
  t.className = 'best-title'
  t.textContent = title
  const st = document.createElement('div')
  st.className = 'best-sub'
  st.innerHTML = sub
  const btn = playButton('card-play')
  btn.addEventListener('click', e => { e.stopPropagation(); play() })
  el.append(img, t, st, btn)
  el.addEventListener('click', open)
  return el
}

// Circulito rojo con ✓ en las descargadas (para distinguirlas de las de internet); mientras se
// descarga, un anillo que se va llenando
function dlBadge(s) {
  if (!api.netSearch) return ''
  if (netDownloading.has(s.path)) return `<span class="dl-badge prog" style="--p:${netDownloading.get(s.path)}"></span>`
  return s.online ? '' : `<span class="dl-badge">${svg(I.check, 12)}</span>`
}

function searchRow(s) {
  const li = document.createElement('li')
  li.className = 'srow' + (s === currentSong ? ' playing' : '')
  li.dataset.path = s.path
  const th = document.createElement('div')
  th.className = 'srow-thumb'
  fillCover(th, [s], I.note)
  const ov = document.createElement('span')
  ov.className = 'srow-play'
  ov.innerHTML = svg(I.play, 16)
  th.appendChild(ov)
  const tx = document.createElement('div')
  tx.className = 'mini-text'
  tx.innerHTML = `<div class="mini-title">${esc(s.title)}</div><div class="mini-sub">${dlBadge(s)}${artistLinks(s.artist)}</div>`
  const end = document.createElement('div')
  end.className = 'srow-end'
  const liked = likedPaths.has(s.path)
  end.innerHTML = (s.online && api.netDownload && !netDownloading.has(s.path) ? `<button class="srow-dl" title="Descargar">${svg(I.download)}</button>` : '') +
                  `<button class="like-btn srow-like${liked ? ' on' : ''}" title="Me gusta">${svg(liked ? I.heartFill : I.heart)}</button>` +
                  `<span>${s.duration ? fmtTime(s.duration) : ''}</span>`
  li.append(th, tx, end)
  li._song = s
  return li
}

let searchSongs = []
function buildSearch() {
  const q = view.q
  const m = searchMatches(q)
  searchSongs = m.songs
  const best = bestMatch(q, m)
  const none = !best && !m.songs.length

  $('search-top').hidden = none
  const bestBox = $('search-best')
  bestBox.innerHTML = ''
  bestBox.closest('section').hidden = !best
  if (best) bestBox.appendChild(makeBestCard(best))

  searchLocalCount = m.songs.length
  $('search-songs-wrap').hidden = !m.songs.length
  $('search-all').hidden = m.songs.length <= 5
  $('search-all').textContent = `Mostrar todas (${m.songs.length})`
  const ul = $('search-songs')
  ul.innerHTML = ''
  m.songs.slice(0, 5).forEach(s => ul.appendChild(searchRow(s)))

  fillShelf('search-artists', m.artists.slice(0, 12))
  fillShelf('search-albums', m.albums.slice(0, 12))
  const gRow = $('search-genres')
  gRow.innerHTML = ''
  gRow.closest('.shelf').hidden = !m.genres.length
  m.genres.slice(0, 12).forEach(g => gRow.appendChild(makeGenreCard(g)))

  $('search-empty').textContent = none ? `No se encontraron resultados para "${q}".` : ''
  $('search-scroll').scrollTop = 0
  if (MOBILE_UI) mSearchStart(q, m)
  searchNet(q)
}

// ── Buscar en internet (api.netSearch: internet.js en escritorio, InternetPlugin.java en el celular) ──
// Se busca 400 ms después de dejar de escribir; si llega una respuesta vieja se ignora
let netSeq = 0, netTimer = 0, searchLocalCount = 0
function searchNet(q) {
  const wrap = $('search-songs-wrap'), ul = $('search-net'), msg = $('search-net-msg')
  clearTimeout(netTimer)
  const my = ++netSeq
  ul.innerHTML = ''; msg.textContent = ''
  if (!api.netSearch || !q || q.trim().length < 2) return
  wrap.hidden = false
  $('search-top').hidden = false   // para que se vea "Buscando en internet…" aunque no tengas nada que coincida
  // "No se encontraron resultados" sólo revisa tu música: mientras busca en internet, no se muestra
  const localEmpty = $('search-empty').textContent
  if (!searchLocalCount) $('search-empty').textContent = ''
  if (!api.netOnline()) {
    if (MOBILE_UI && msr) { msr.netErr = 'Sin conexión: sólo se busca en tu música.'; mSearchRender(); return }
    ul.innerHTML = ''; msg.textContent = 'Sin conexión: sólo se busca en tu música.'; return
  }
  msg.textContent = 'Buscando en internet…'
  netTimer = setTimeout(async () => {
    try {
      const res = await api.netSearch(q.trim())
      if (my !== netSeq) return
      // las que ya tienes descargadas no se repiten; las de tu biblioteca de internet son las mismas
      // primero lo que de verdad buscaste (si con eso no queda nada, p. ej. por un error al escribir,
      // lo que dio YouTube tal cual)
      const ranked = Online.rankResults(res, q.trim())
      if (MOBILE_UI) {   // celular: la lista única como Spotify (mSearchRender)
        if (msr && msr.q === q.trim()) { msr.netSongs = Online.dedupe(ranked.length ? ranked : res, allSongs, songKey).slice(0, 30).map(s => songByPath.get(s.path) || s); mSearchRender() }
        searchNetAlbums(q.trim(), my)
        return
      }
      const list = Online.dedupe(ranked.length ? ranked : res, allSongs, songKey).slice(0, 10).map(s => songByPath.get(s.path) || s)
      ul.innerHTML = ''
      list.forEach(s => ul.appendChild(searchRow(s)))
      msg.textContent = ''
      wrap.hidden = !list.length && !searchLocalCount
      // "Canciones" vive dentro del bloque de arriba, que se escondía si no tenías nada que coincidiera
      // (buscar una canción que no tienes no mostraba nada aunque hubiera resultados de internet)
      if (list.length) $('search-top').hidden = false
      if (list.length >= 5) $('search-all').hidden = false   // "Mostrar todas" lleva también a las de internet
      searchNetAlbums(q.trim(), my)
      if (!list.length && !searchLocalCount) $('search-empty').textContent = localEmpty
    } catch (e) {
      if (my === netSeq && MOBILE_UI && msr) { msr.netErr = 'No se pudo buscar en internet. Intenta otra vez.'; mSearchRender(); return }
      if (my === netSeq) { ul.innerHTML = ''; msg.textContent = 'No se pudo buscar en internet. Intenta otra vez.'; if (!searchLocalCount) $('search-empty').textContent = localEmpty }
    }
  }, 400)
}
// Álbumes de internet en la fila de álbumes de Buscar (después de los tuyos)
async function searchNetAlbums(q, my) {
  if (!api.netAlbums) return
  try {
    const res = await api.netAlbums(q)
    if (my !== netSeq) return
    if (MOBILE_UI) { if (msr && msr.q === q) { msr.netAlbums = Online.rankResults(res, q).slice(0, 12); mSearchRender() } return }
    const row = $('search-albums')
    row.querySelectorAll('.card.net').forEach(c => c.remove())
    const mine = new Set([...row.querySelectorAll('.card-title')].map(t => fold(t.textContent)))
    const ranked = Online.rankResults(res, q).filter(a => !mine.has(fold(a.title))).slice(0, 12)
    for (const a of ranked) { const c = makeNetAlbumCard(a); c.classList.add('net'); row.appendChild(c) }
    if (ranked.length) { row.closest('.shelf').hidden = false; $('search-top').hidden = false }
  } catch {}
}

// ── Buscar en el celular, como Spotify: chips (Todo, Canciones, Álbumes, Artistas) y una sola lista:
// el artista primero (si buscaste uno), sus álbumes y las canciones (tuyas y de internet) ──
const MOBILE_UI = document.documentElement.classList.contains('mobile')
// Carátulas de internet que la red corta (pasa con las de Google en algunas redes): se vuelven a pedir
// por la app (/_net_, como el audio); si tampoco, se quita la imagen y queda el ícono
const NET_IMG = api.netImg || (MOBILE_UI ? u => location.origin + '/_net_?u=' + encodeURIComponent(u) : null)
if (NET_IMG) document.addEventListener('error', e => {
  const img = e.target
  // carátula de lo que suena que no cargó: se anota (cover-log) para revisarlo
  if (img?.tagName === 'IMG' && img.closest('#np-cover, #bar-cover')) try {
    const log = JSON.parse(localStorage.getItem('cover-log') || '[]')
    log.push({ at: Date.now(), title: currentSong?.title, src: String(img.src).slice(0, 200), err: 'img ' + (img.closest('[id]')?.id || '') })
    localStorage.setItem('cover-log', JSON.stringify(log.slice(-30)))
  } catch {}
  if (img?.tagName !== 'IMG' || !/^(https?|spotidown):\/\//.test(img.src)) return
  if (img.src.startsWith(location.origin) && !img.dataset.retry) return   // (de la app: sólo si ya era el reintento)
  if (img.dataset.retry) {
    if (img.parentElement?.classList.contains('m-sr-img')) { img.remove(); return }
    // tampoco por la app (la red se atoró un momento): se esconde la imagen rota y se vuelve a
    // intentar en 15 s, hasta 3 veces (antes se quedaba el ícono de imagen rota)
    const tries = +(img.dataset.tries || 0)
    img.style.visibility = 'hidden'
    if (tries < 3) setTimeout(() => {
      if (!img.isConnected) return
      img.dataset.tries = tries + 1
      delete img.dataset.retry
      img.style.visibility = ''
      img.src = img.dataset.orig
    }, 15000)
    return
  }
  img.dataset.retry = '1'
  img.dataset.orig = img.dataset.orig || img.src
  img.src = NET_IMG(img.dataset.orig)
}, true)
const DOTS = '<circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>'
let msr = null   // { q, m, netSongs, netAlbums, netErr, chip, items }
function mSearchStart(q, m) {
  if (!q || !q.trim()) { $('m-search')?.remove(); msr = null; return }
  msr = { q, m, netSongs: null, netAlbums: null, netErr: '', chip: msr?.q === q ? msr.chip : 'all' }
  mSearchRender()
}
function mSearchBox() {
  let box = $('m-search')
  if (!box) {
    box = document.createElement('div')
    box.id = 'm-search'
    box.innerHTML = '<div class="m-chips" id="m-search-chips"></div><ul class="m-sr-list" id="m-search-list"></ul><p class="m-sr-msg" id="m-search-msg"></p>'
    $('search-scroll').prepend(box)
    box.addEventListener('click', mSearchClick)
  }
  return box
}
// ¿Buscaste un artista? el tuyo que se llame así, o el que más sale en lo de internet
function mSearchArtist() {
  const fq = fold(msr.q)
  const local = msr.m.artists.find(a => fold(a.name) === fq) || msr.m.artists.find(a => fq.length >= 3 && fold(a.name).startsWith(fq))
  if (local) return { name: local.name, key: local.key }
  const count = new Map()
  for (const s of msr.netSongs || []) for (const a of splitArtists(s.artist)) if (fold(a).includes(fq) || fq.includes(fold(a))) count.set(a, (count.get(a) || 0) + 1)
  const best = [...count.entries()].sort((a, b) => b[1] - a[1])[0]
  return best && best[1] >= 2 ? { name: best[0], key: best[0].toLowerCase() } : null
}
function mSearchItems() {
  const artist = mSearchArtist()
  const albums = [...msr.m.albums.slice(0, 8).map(a => ({ t: 'album', a })), ...(msr.netAlbums || []).map(a => ({ t: 'netalbum', a }))]
  const songs = [...msr.m.songs.slice(0, 40), ...(msr.netSongs || [])].map(s => ({ t: 'song', s }))
  if (msr.chip === 'songs') return songs
  if (msr.chip === 'albums') return albums
  if (msr.chip === 'artists') {
    const seen = new Set(), out = []
    const add = (name, key) => { const k = fold(name); if (k && !seen.has(k)) { seen.add(k); out.push({ t: 'artist', name, key }) } }
    if (artist) add(artist.name, artist.key)
    msr.m.artists.forEach(a => add(a.name, a.key))
    for (const s of msr.netSongs || []) for (const a of splitArtists(s.artist)) add(a, a.toLowerCase())
    return out
  }
  return artist ? [{ t: 'artist', name: artist.name, key: artist.key }, ...albums.slice(0, 4), ...songs, ...albums.slice(4)]
                : [...songs, ...albums]
}
function mThumb(src, round) {
  return `<div class="m-sr-img${round ? ' round' : ''}">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : svg(round ? I.person : I.note)}</div>`
}
// Fila de canción (búsqueda y página de artista): ✓ rojo si la tienes, ⬇ si es de internet, y ⋮
function mSongRow(s, i, num) {
  const right = s.online
    ? (netDownloading.has(s.path) ? `<span class="dl-badge prog" style="--p:${netDownloading.get(s.path)}"></span>` : `<button class="m-sr-dl" title="Descargar">${svg(I.download)}</button>`)
    : `<span class="dl-badge">${svg(I.check, 12)}</span>`
  return `<li class="m-sr${s === currentSong ? ' playing' : ''}" data-i="${i}">${num != null ? `<span class="m-sr-num">${num}</span>` : ''}${mThumb(s.cover)}` +
    `<div class="m-sr-txt"><b>${esc(s.title)}</b><span>${num != null ? esc(s.album || s.artist || '') : 'Canción • ' + esc(s.artist || '')}</span></div>${right}` +
    `<button class="m-sr-more" title="Más">${svg(DOTS)}</button></li>`
}
function mSearchRow(it, i) {
  if (it.t === 'artist') return `<li class="m-sr" data-i="${i}">${mThumb(null, true)}<div class="m-sr-txt"><b>${esc(it.name)}</b><span>Artista</span></div><span class="m-sr-go">›</span></li>`
  if (it.t === 'album') return `<li class="m-sr" data-i="${i}">${mThumb(it.a.songs.find(x => x.cover)?.cover)}<div class="m-sr-txt"><b>${esc(it.a.name)}</b><span>Álbum • ${esc(it.a.artist || 'Varios artistas')}</span></div><span class="dl-badge">${svg(I.check, 12)}</span></li>`
  if (it.t === 'netalbum') return `<li class="m-sr" data-i="${i}">${mThumb(it.a.thumb)}<div class="m-sr-txt"><b>${esc(it.a.title)}</b><span>Álbum • ${esc(it.a.artist || '')}</span></div></li>`
  return mSongRow(it.s, i)
}
// foto del artista (Deezer) en las filas redondas
function mFillArtistPics(list, items) {
  items.forEach((it, i) => {
    if (it.t !== 'artist' || i > 40 || !api.artistInfo) return
    api.artistInfo(it.name).then(info => {
      const el = list.querySelector(`li[data-i="${i}"] .m-sr-img`)
      if (info?.picture && el) el.innerHTML = `<img src="${esc(info.picture)}" alt="">`
    }).catch(() => {})
  })
}
function mSearchRender() {
  if (!msr) return
  mSearchBox()
  const CH = [['all', 'Todo'], ['songs', 'Canciones'], ['albums', 'Álbumes'], ['artists', 'Artistas']]
  $('m-search-chips').innerHTML = CH.map(([k, l]) => `<button class="chip${k === msr.chip ? ' active' : ''}" data-chip="${k}">${l}</button>`).join('')
  const items = mSearchItems()
  msr.items = items
  const list = $('m-search-list')
  list.innerHTML = items.map(mSearchRow).join('')
  const waiting = api.netSearch && msr.netSongs == null && !msr.netErr
  $('m-search-msg').textContent = waiting ? 'Buscando en internet…' : msr.netErr || (items.length ? '' : `No se encontraron resultados para "${msr.q}".`)
  mFillArtistPics(list, items)
}
function mSearchClick(e) {
  const chip = e.target.closest('[data-chip]')
  if (chip) { msr.chip = chip.dataset.chip; mSearchRender(); return }
  const li = e.target.closest('.m-sr')
  if (!li) return
  const it = msr.items[+li.dataset.i]
  if (!it) return
  if (it.t === 'artist') return navigate({ name: 'artist', key: it.key })
  if (it.t === 'album') return navigate({ name: 'album', key: it.a.key })
  if (it.t === 'netalbum') return navigate({ name: 'netalbum', key: it.a.url, title: it.a.title, artist: it.a.artist, cover: it.a.thumb })
  if (e.target.closest('.m-sr-dl')) { netDownload(it.s); setTimeout(mSearchRender, 300); return }
  if (e.target.closest('.m-sr-more')) { const r = e.target.closest('.m-sr-more').getBoundingClientRect(); openSongMenu(it.s, r.left, r.bottom); return }
  playSongAlone(it.s)
  setTimeout(mSearchRender, 300)
}

$('search-net').addEventListener('click', e => {
  const li = e.target.closest('.srow')
  if (!li || e.target.closest('.link')) return
  if (e.target.closest('.srow-like')) { toggleLike(li._song); li.querySelector('.srow-like').classList.toggle('on', likedPaths.has(li._song.path)); return }
  if (e.target.closest('.srow-dl')) { netDownload(li._song); return }
  playSongAlone(li._song)
})
$('search-net').addEventListener('contextmenu', e => {
  const li = e.target.closest('.srow')
  if (!li) return
  e.preventDefault()
  openSongMenu(li._song, e.clientX, e.clientY)
})

function markSearchRows() {
  document.querySelectorAll('#search-songs .srow').forEach(li =>
    li.classList.toggle('playing', li._song === currentSong))
}

$('search-songs').addEventListener('click', e => {
  const li = e.target.closest('.srow')
  if (!li || e.target.closest('.link')) return
  if (e.target.closest('.srow-like')) { toggleLike(li._song); buildSearchRowsLikes(); return }
  playSongAlone(li._song)
})
$('search-songs').addEventListener('contextmenu', e => {
  const li = e.target.closest('.srow')
  if (!li) return
  e.preventDefault()
  openSongMenu(li._song, e.clientX, e.clientY)
})
$('search-all').addEventListener('click', () => navigate({ name: 'searchall', q: view.q }))

function buildSearchRowsLikes() {
  document.querySelectorAll('#search-songs .srow').forEach(li => {
    const on = likedPaths.has(li._song.path)
    const b = li.querySelector('.srow-like')
    b.classList.toggle('on', on)
    b.innerHTML = svg(on ? I.heartFill : I.heart)
  })
}

// ── Colección (lista de canciones con cabecera) ───────────────────────────────
function collectionFor(v) {
  const g = getGroups()
  switch (v.name) {
    case 'songs':
      return { type: 'Playlist', title: 'Todas las canciones', songs: allSongs, tile: 'tile-songs', icon: I.note, color: [150, 20, 30] }
    case 'liked':
      return { type: 'Playlist', title: 'Tus me gusta', songs: likedSongs(), tile: 'tile-liked', icon: I.heartFill, color: [80, 56, 160],
               empty: 'Las canciones que te gusten aparecerán aquí. Toca el ♥ en cualquier canción para guardarla.' }
    case 'artist': {
      const a = g.artists.get(v.key)
      if (a) return { type: 'Artista', title: a.name, songs: a.songs, round: true, icon: I.person }
      // de internet (no tienes nada suyo): su página con sus canciones de internet
      if (!api.netSearch) return null
      const known = [...songByPath.values()].find(s => s.online && splitArtists(s.artist).some(x => x.toLowerCase() === v.key))
      const name = known ? splitArtists(known.artist).find(x => x.toLowerCase() === v.key) : v.key.replace(/(^|\s)\S/g, ch => ch.toUpperCase())
      return { type: 'Artista', title: name, songs: [], round: true, icon: I.person, empty: 'Buscando sus canciones en internet…' }
    }
    case 'album': {
      const a = g.albums.get(v.key)
      return a && { type: 'Álbum', title: a.name, sub: a.artist, songs: a.songs, icon: I.disc }
    }
    case 'folder': {
      const f = g.folders.get(v.key)
      return f && { type: 'Carpeta', title: f.name, songs: f.songs, mosaic: `folder:${f.key}`, color: [70, 70, 70] }
    }
    case 'genre': {
      const x = getGenreGroups().map.get(v.key)
      return x && { type: x.mood ? 'Mood' : 'Género', title: x.name, songs: x.songs, mosaic: `genre:${x.key}`,
                    color: x.color, empty: 'Todavía no hay canciones clasificadas aquí.' }
    }
    case 'tag': {
      const st = searchMatches(v.key).style
      return st && { type: 'Estilo', title: st.name, songs: st.songs, mosaic: `tag:${st.key}`, color: st.color }
    }
    case 'mix': {
      const m = dailyMixes().find(x => x.key === v.key)
      return m && { type: 'Playlist', title: m.name, sub: m.artist, songs: m.songs, mosaic: `mix:${m.key}`, color: m.color }
    }
    case 'artistall': {
      const c = collectionFor({ ...v, name: 'artist' })
      return c && { ...c, type: 'Todas las canciones de' }
    }
    case 'netalbum':
      return { type: 'Álbum', title: v.title, sub: v.artist, songs: [], icon: I.disc, empty: 'Cargando el álbum…' }
    case 'searchall':
      return { type: 'Canciones que coinciden con', title: v.q, songs: searchMatches(v.q).songs, icon: I.search, color: [60, 60, 60],
               empty: `No se encontraron canciones para "${v.q}".` }
  }
}

function setHeroColor(css) {
  $('view-collection').style.setProperty('--hero', css)
}

// ── Filtros por estilo dentro de cada lista (como Spotify: "Sierreño", "Indie", "Lentos"…) ──
// Cada uno junta géneros de la app, etiquetas de Last.fm de la canción y lo que dijo el análisis
// de audio (estilos de Discogs y moods). No cambian los géneros ni los mixes: sólo filtran la lista.
const LATIN = ['salsa', 'cumbia', 'corridos', 'regional', 'reggaeton', 'trap-latino', 'bachata', 'merengue', 'vallenato', 'pop-latino', 'rock-es']
const CHIPS = [
  { id: 'latino',     name: 'Latino',        genres: LATIN },
  { id: 'corridos',   name: 'Corridos',      genres: ['corridos'] },
  { id: 'sierreno',   name: 'Sierreño',      tags: ['sierreno', 'sierreño', 'requinto', 'sierreño tumbado'] },
  { id: 'banda',      name: 'Banda',         tags: ['banda', 'banda sinaloense', 'tecnobanda'] },
  { id: 'norteno',    name: 'Norteño',       tags: ['norteno', 'norteño', 'nortena', 'norteña'], styles: ['Norteño'] },
  { id: 'cumbia',     name: 'Cumbia',        genres: ['cumbia'], styles: ['Cumbia'] },
  { id: 'reggaeton',  name: 'Reggaetón',     genres: ['reggaeton'] },
  { id: 'electropop', name: 'Electropop',    tags: ['electropop', 'synthpop', 'synth-pop', 'synth pop'], styles: ['Synth-pop', 'Dance-pop'] },
  { id: 'poprock',    name: 'Pop rock',      tags: ['pop rock', 'pop-rock'], styles: ['Pop Rock'] },
  { id: 'indie',      name: 'Indie',         tags: ['indie', 'indie pop', 'indie rock', 'bedroom pop', 'indie latino', 'dream pop'], styles: ['Indie Rock', 'Indie Pop', 'Dream Pop'] },
  { id: 'folk',       name: 'Folk',          tags: ['folk', 'indie folk', 'contemporary folk', 'acoustic'], styles: ['Folk', 'Folk Rock', 'Neofolk', 'Acoustic'] },
  { id: 'beats',      name: 'Beats',         tags: ['beats', 'lofi', 'lo-fi', 'instrumental hip-hop', 'instrumental hip hop', 'boom bap', 'chillhop'], styles: ['Instrumental', 'Lo-Fi', 'Boom Bap'] },
  { id: 'sofis',      name: 'Sofisticación', genres: ['jazz', 'rnb'], styles: ['Jazz---', 'Funk / Soul---', 'Bossa Nova'] },
  { id: 'chill',      name: 'Chill',         genres: ['m-chill'], moods: ['relaxing', 'chill'] },
  { id: 'serenidad',  name: 'Serenidad',     moods: ['meditative', 'calm', 'soft', 'deep'] },
  { id: 'lentos',     name: 'Lentos',        genres: ['balada'], moods: ['ballad', 'slow'], styles: ['Bolero', 'Ballad'] },
  { id: 'energetica', name: 'Energética',    genres: ['m-energia'], moods: ['energetic', 'upbeat'] },
]
let chipSets = null, chipSetsOf = null
function chipSongs(chip) {
  const gg = getGenreGroups()
  if (chipSetsOf !== gg) { chipSets = new Map(); chipSetsOf = gg }
  if (chipSets.has(chip.id)) return chipSets.get(chip.id)
  const set = new Set()
  for (const id of chip.genres || []) for (const s of gg.map.get(id)?.songs || []) set.add(s.path)
  for (const s of allSongs) {
    if (set.has(s.path)) continue
    if (chip.tags && s.tagVec && chip.tags.some(t => (s.tagVec.get(t) || 0) >= 0.1)) { set.add(s.path); continue }
    const af = audioFeat.get(s.path)
    if (!af) continue
    if (chip.styles && (af.styles || []).some(([k, v]) => v >= 0.15 && chip.styles.some(x => x.endsWith('---') ? k.startsWith(x) : k.endsWith('---' + x)))) { set.add(s.path); continue }
    if (chip.moods && (af.moods || []).some(([k, v]) => v >= 0.2 && chip.moods.includes(k))) set.add(s.path)
  }
  chipSets.set(chip.id, set)
  return set
}
// El DJ también los usa: los estilos "de sonido" pueden ser una vibra completa y los de ánimo
// (Chill, Lentos…) se combinan con un género, como los moods. Latino, Corridos, Cumbia y Reggaetón
// no, porque ya son géneros de la app.
const CHIP_AS_GENRE = new Set(['latino', 'corridos', 'cumbia', 'reggaeton'])
const CHIP_MOODLIKE = new Set(['chill', 'serenidad', 'lentos', 'energetica'])
const CHIP_COLOR = { sierreno: [140, 90, 50], banda: [200, 140, 30], norteno: [60, 110, 70], electropop: [160, 60, 200],
  poprock: [200, 70, 70], indie: [60, 130, 140], folk: [120, 110, 60], beats: [90, 90, 120], sofis: [150, 110, 70],
  chill: [60, 120, 170], serenidad: [90, 140, 160], lentos: [130, 60, 110], energetica: [220, 90, 30] }
let styleCache = null, styleCacheOf = null
function styleGroups() {
  const gg = getGenreGroups()
  if (styleCacheOf === gg && styleCache) return styleCache
  const list = CHIPS.filter(c => !CHIP_AS_GENRE.has(c.id)).map(c => {
    const set = chipSongs(c)
    return { key: 's-' + c.id, name: c.name, songs: allSongs.filter(x => set.has(x.path)), color: CHIP_COLOR[c.id] || [90, 90, 90],
      style: true, mood: CHIP_MOODLIKE.has(c.id), tags: c.tags || [], alias: [c.name] }
  })
  styleCache = { list, map: new Map(list.map(g => [g.key, g])) }
  styleCacheOf = gg
  return styleCache
}
// Un género, mood o estilo por su id (lo que manda la IA o lo que guarda una vibra)
const vibeGroup = id => getGenreGroups().map.get(id) || styleGroups().map.get(id)
// Género "de verdad" de una vibra (para no mezclar en un bloque rolas de otro género principal);
// los estilos no tienen: juntan canciones de varios géneros
const vibeGenre = key => { const g = key.split('+')[0]; return GENRE_BY_ID.has(g) ? g : null }

// Los que tienen al menos 2 canciones de la lista (y no son toda la lista), de más a menos
function chipsFor(songs) {
  if (songs.length < 6) return []
  return CHIPS.map(c => { const set = chipSongs(c); return { c, n: songs.filter(s => set.has(s.path)).length } })
    .filter(x => x.n >= 2 && x.n < songs.length).sort((a, b) => b.n - a.n).slice(0, 14).map(x => x.c)
}

// Lo que escribes en "Buscar en esta lista" y el filtro de estilo (se borran al abrir otra)
let colSongs = [], colFilter = '', colChip = null
function colFiltered() {
  const q = fold(colFilter).trim()
  const set = colChip ? chipSongs(colChip) : null
  if (!q && !set) return colSongs
  const words = q ? q.split(/\s+/) : []
  return colSongs.filter(s => {
    if (set && !set.has(s.path)) return false
    const t = fold(`${s.title} ${s.artist} ${s.album}`)
    return words.every(w => t.includes(w))
  })
}
function renderColChips() {
  const chips = chipsFor(colSongs)
  if (colChip && !chips.includes(colChip)) chips.unshift(colChip)
  $('col-chips').hidden = !chips.length
  $('col-chips').innerHTML = chips.map(c => `<button class="chip${c === colChip ? ' active' : ''}" data-chip="${c.id}">${esc(c.name)}</button>`).join('')
}
$('col-chips').addEventListener('click', e => {
  const b = e.target.closest('[data-chip]')
  if (!b) return
  const c = CHIPS.find(x => x.id === b.dataset.chip)
  colChip = colChip === c ? null : c
  viewSongs = colFiltered()
  selectedIdx = -1
  $('col-empty').textContent = viewSongs.length ? '' : noMatch()
  renderColChips()
  renderList()
  updatePlayButtons()
})
const noMatch = () => colFilter.trim() ? `Nada con "${colFilter.trim()}" aquí.` : 'Nada de ese estilo aquí.'
$('col-search').addEventListener('input', e => {
  colFilter = e.target.value
  viewSongs = colFiltered()
  selectedIdx = -1
  if (colSongs.length) $('col-empty').textContent = viewSongs.length ? '' : noMatch()
  renderList()
  updatePlayButtons()
})

// Artista y "Mostrar todas" de la búsqueda: además de las tuyas, las de internet que no tienes
// Se buscan una vez por artista o búsqueda y se agregan abajo
const UNKNOWN_ARTIST = 'Artista desconocido'   // no es nadie: no se busca en internet
const netExtra = new Map()   // viewKey → Song[] | 'cargando'
function withNetExtra(v, c) {
  if (!api.netSearch || !c || c.title === UNKNOWN_ARTIST || !['artist', 'artistall', 'searchall', 'netalbum'].includes(v.name)) return c
  const isArtist = v.name === 'artist' || v.name === 'artistall'
  const k = isArtist ? 'artist:' + v.key : viewKey(v), have = netExtra.get(k)
  if (Array.isArray(have)) {
    if (v.name === 'artist') return c   // (van en "Populares")
    return { ...c, songs: [...c.songs, ...have], empty: have.length ? c.empty : 'No encontré canciones en internet.' }
  }
  if (!have) {
    netExtra.set(k, 'cargando')
    const q = isArtist ? c.title : v.q
    const get = v.name === 'netalbum' ? api.netAlbum(v.key, v.title) : api.netSearch(q, isArtist ? 5 : 3)
    get.then(res => {
      // un álbum va completo y en su orden (las que ya tienes, con la tuya)
      if (v.name === 'netalbum') {
        const mine = new Map(allSongs.filter(s => !s.online).map(s => [songKey(s), s]))
        const list = res.map(s => mine.get(songKey(s)) || songByPath.get(s.path) || s)
        netExtra.set(k, list)
        if (viewKey(view) === viewKey(v)) openCollection(true)
        return
      }
      let list = Online.rankResults(res, q)
      if (isArtist) list = list.filter(s => splitArtists(s.artist).some(a => fold(a) === fold(c.title)))
      if (isArtist) netPopular.set(v.key, list)   // "Populares": en el orden de YouTube, también las que ya tienes
      list = Online.dedupe(list, allSongs, songKey).map(s => songByPath.get(s.path) || s)   // (dedupe también quita repetidas)
      netExtra.set(k, list)
      if (viewKey(view) === viewKey(v)) openCollection(true)
    }).catch(() => { netExtra.delete(k); if (viewKey(view) === viewKey(v)) $('col-empty').textContent = 'No se pudo buscar en internet.' })
  }
  return c
}

function openCollection(keepScroll = false) {
  const c = withNetExtra(view, collectionFor(view))
  if (!c) { view = { name: 'home' }; renderView(); return }
  const vk = viewKey(view)
  if (!keepScroll) { colFilter = ''; $('col-search').value = ''; colChip = null }
  colSongs = c.songs
  viewSongs = colFiltered()
  renderColChips()
  viewTitle = c.title
  if (!keepScroll) selectedIdx = -1

  $('col-type').textContent = c.type
  const t = $('col-title')
  t.textContent = c.title
  t.className = 'col-title' + (c.title.length > 28 ? ' long' : c.title.length > 14 ? ' mid' : '')
  $('col-sticky-title').textContent = c.title

  const total = c.songs.reduce((a, s) => a + (s.duration || 0), 0)
  $('col-meta').innerHTML =
    (c.sub ? `<b class="link" data-artist="${esc(c.sub.toLowerCase())}">${esc(c.sub)}</b> • ` : '') +
    nSongs(c.songs.length) + (total ? `, ${fmtLong(total)}` : '')

  const cv = $('col-cover')
  cv.className = 'col-cover' + (c.round ? ' round' : '')
  cv.style.background = c.bg || ''
  if (c.mosaic) {
    fillMosaic(cv, c.mosaic, c.songs, c.color)
    setHeroColor(tone(c.color, 0.32))
    // (luego, el color que más tienen sus portadas: el fijo a veces no combinaba con ellas)
    const first = c.songs.find(s => s.cover)
    if (first) coverColor(first.cover).then(col => { if (viewKey(view) === vk) setHeroColor(tone(col, 0.32)) })
  } else if (c.tile) {
    lazyObs.unobserve(cv)
    cv.classList.add(c.tile)
    cv.innerHTML = svg(c.icon)
    setHeroColor(tone(c.color, 0.32))
  } else {
    setHeroColor(c.color ? tone(c.color, 0.25) : '#3a3a3a')
    fillCover(cv, c.songs, c.icon, src => coverColor(src).then(col => {
      if (viewKey(view) === vk) setHeroColor(tone(col, 0.32))
    }))
  }

  $('col-empty').textContent = c.songs.length ? (viewSongs.length ? '' : noMatch()) : (c.empty || 'No hay canciones aquí.')
  $('col-actions').hidden = !c.songs.length
  $('track-head').hidden  = !c.songs.length
  if (!keepScroll) colScroll.scrollTop = 0
  renderList()
  updateSticky()
  updatePlayButtons()
  if (api.netSearch) mArtistRender(view, c)
}

// ── Página del artista, como Spotify: Populares (5, con "Ver todas"), Discografía,
// tus canciones (la lista de siempre), Acerca del artista y "A los fans también les gusta" ──
const netArtistAlbums = new Map(), netSimilar = new Map(), netPopular = new Map()
function mArtistBoxes() {
  let top = $('m-artist'), bottom = $('m-artist-after')
  if (!top) {
    top = document.createElement('div'); top.id = 'm-artist'
    $('col-actions').after(top)
    bottom = document.createElement('div'); bottom.id = 'm-artist-after'
    $('song-list').after(bottom)
    top.addEventListener('click', mArtistClick)
    bottom.addEventListener('click', mArtistClick)
  }
  return [top, bottom]
}
let mArt = null   // { key, name, popular }
function mArtistRender(v, c) {
  const [top, bottom] = mArtistBoxes()
  const on = (v.name === 'artist' || v.name === 'artistall') && !!api.netSearch && c.title !== UNKNOWN_ARTIST
  top.hidden = bottom.hidden = !on
  // artista: sin los filtros ni el buscador de la lista; "Todas": la lista con el estilo nuevo
  $('col-scroll').classList.toggle('m-art', on)
  $('col-scroll').classList.toggle('m-all', on && v.name === 'artistall')
  if (!on) return
  if (v.name === 'artistall') return mArtistAll(v, c, top, bottom)
  const name = c.title, key = v.key, mine = c.songs.filter(s => !s.online)
  const net = netExtra.get('artist:' + key)
  const local = new Map(allSongs.filter(s => !s.online).map(s => [songKey(s), s]))
  const seenPop = new Set()
  const popular = (netPopular.get(key) || []).map(s => local.get(songKey(s)) || songByPath.get(s.path) || s)
    .filter(s => { const k = songKey(s); if (seenPop.has(k)) return false; seenPop.add(k); return true }).slice(0, 5)
  mArt = { key, name, popular }
  // Populares
  let h = '<h2 class="m-sec">Populares</h2>'
  if (popular.length) {
    h += `<ul class="m-sr-list" data-list="popular">${popular.map((s, i) => mSongRow(s, i, i + 1)).join('')}</ul>`
    h += '<button class="m-more" data-act="all">Ver todas sus canciones</button>'
  } else h += `<p class="m-sr-msg">${net === 'cargando' || net == null ? 'Buscando sus canciones…' : 'No encontré sus canciones en internet.'}</p>`
  // Discografía (tuyos + de internet)
  const g = getGroups()
  const myAlbums = g.albumList.filter(a => splitArtists(a.artist).some(x => fold(x) === fold(name)))
  const netAlb = netArtistAlbums.get(key)
  if (!netAlb) {
    netArtistAlbums.set(key, 'cargando')
    api.netAlbums(name).then(res => {
      netArtistAlbums.set(key, res.filter(a => splitArtists(a.artist).some(x => fold(x) === fold(name))))
      if (view.name === 'artist' && view.key === key) mArtistRender(view, c)
    }).catch(() => netArtistAlbums.delete(key))
  }
  // primero los álbumes de verdad (tuyos con 3+ canciones y los de internet), luego tus sencillos
  const big = myAlbums.filter(a => a.songs.length >= 3), singles = myAlbums.filter(a => a.songs.length < 3)
  const albums = [...big.map(a => ({ local: a })), ...(Array.isArray(netAlb) ? netAlb.filter(a => !myAlbums.some(m => fold(m.name) === fold(a.title))) : []).map(a => ({ net: a })), ...singles.map(a => ({ local: a }))]
  if (albums.length) {
    h += '<h2 class="m-sec">Discografía</h2><div class="shelf-row m-shelf" data-list="albums"></div>'
  }
  h += mine.length ? `<h2 class="m-sec">Tus canciones</h2>` : ''
  top.innerHTML = h
  const row = top.querySelector('[data-list="albums"]')
  if (row) for (const a of albums) row.appendChild(a.local ? makeCard(a.local) : makeNetAlbumCard(a.net))
  if (!mine.length) $('col-empty').textContent = ''
  // Abajo: Acerca del artista y artistas parecidos
  let b = `<h2 class="m-sec">Acerca del artista</h2><div class="m-about"><div class="m-about-pic"></div><div class="m-about-txt"><b>${esc(name)}</b><span class="m-about-fans"></span><span>${mine.length} ${mine.length === 1 ? 'canción' : 'canciones'} en tu biblioteca</span></div></div>`
  const sim = netSimilar.get(key)
  if (sim == null && api.lastfmSimilarArtists) {
    netSimilar.set(key, 'cargando')
    api.lastfmSimilarArtists(name).then(list => { netSimilar.set(key, list || []); if (view.name === 'artist' && view.key === key) mArtistRender(view, c) })
      .catch(() => netSimilar.set(key, []))
  }
  if (Array.isArray(sim) && sim.length) {
    b += '<h2 class="m-sec">A los fans también les gusta</h2><div class="shelf-row m-shelf m-fans">' +
      sim.slice(0, 10).map(n => `<button class="m-fan" data-artist-go="${esc(n.toLowerCase())}"><div class="m-sr-img round" data-pic="${esc(n)}">${svg(I.person)}</div><span>${esc(n)}</span></button>`).join('') + '</div>'
  }
  bottom.innerHTML = b
  if (api.artistInfo) {
    api.artistInfo(name).then(info => {
      if (!info || mArt?.key !== key) return
      bottom.querySelector('.m-about-pic').innerHTML = info.picture ? `<img src="${esc(info.picture)}" alt="">` : ''
      if (info.fans) bottom.querySelector('.m-about-fans').textContent = info.fans.toLocaleString('es-MX') + ' fans en Deezer'
    }).catch(() => {})
    bottom.querySelectorAll('[data-pic]').forEach(el => api.artistInfo(el.dataset.pic).then(info => {
      if (info?.picture) el.innerHTML = `<img src="${esc(info.picture)}" alt="" loading="lazy">`
    }).catch(() => {}))
  }
}
// "Ver todas sus canciones": en el orden de YouTube (las que tienes, con la tuya) y luego las demás tuyas
function mArtistAll(v, c, top, bottom) {
  const key = v.key, name = c.title
  const local = new Map(allSongs.filter(s => !s.online).map(s => [songKey(s), s]))
  const seen = new Set(), all = []
  const add = s => { const k = songKey(s); if (!seen.has(k)) { seen.add(k); all.push(s) } }
  ;(netPopular.get(key) || []).forEach(s => add(local.get(songKey(s)) || songByPath.get(s.path) || s))
  c.songs.filter(s => !s.online).forEach(add)
  mArt = { key, name, popular: [], all }
  const waiting = !Array.isArray(netExtra.get('artist:' + key))
  top.innerHTML = `<ul class="m-sr-list" data-list="all">${all.map((s, i) => mSongRow(s, i)).join('')}</ul>` +
    (waiting ? '<p class="m-sr-msg">Buscando sus canciones en internet…</p>' : '')
  bottom.innerHTML = ''
}
function mArtistClick(e) {
  const go = e.target.closest('[data-artist-go]')
  if (go) return navigate({ name: 'artist', key: go.dataset.artistGo })
  if (e.target.closest('[data-act="all"]')) return navigate({ name: 'artistall', key: mArt.key })
  const li = e.target.closest('[data-list] .m-sr')
  if (!li) return
  const list = li.closest('[data-list]').dataset.list === 'all' ? mArt.all : mArt.popular
  const s = list[+li.dataset.i]
  if (!s) return
  if (e.target.closest('.m-sr-dl')) { netDownload(s); return }
  if (e.target.closest('.m-sr-more')) { const r = e.target.closest('.m-sr-more').getBoundingClientRect(); openSongMenu(s, r.left, r.bottom); return }
  playList(list, +li.dataset.i, { key: 'artist:' + mArt.key, title: mArt.name })
}

// ── Virtual Scroll ────────────────────────────────────────────────────────────
const colScroll = $('col-scroll')
const vsList    = $('song-list')
const vsTop     = document.createElement('div')
const vsBot     = document.createElement('div')
const vsRows    = []
vsList.append(vsTop, vsBot)

let vsStart   = 0
let vsEnd     = 0
let vsPending = false

function vsCalc() {
  const rel   = colScroll.scrollTop - vsList.offsetTop
  const start = Math.max(0, Math.floor(rel / ROW_HEIGHT) - OVERSCAN)
  const end   = Math.min(viewSongs.length, Math.ceil((rel + colScroll.clientHeight) / ROW_HEIGHT) + OVERSCAN)
  return { start, end: Math.max(start, end) }
}

function vsMakeLi() {
  const li = document.createElement('li')
  li.className = 'tr'
  li.innerHTML =
    `<div class="tr-num"><span class="n"></span><span class="eq"><i></i><i></i><i></i></span>${svg(I.play, 14, 'tr-play')}${svg(I.pause, 14, 'tr-pause')}</div>` +
    '<div class="tr-main"><div class="tr-thumb"><img alt="" draggable="false"/></div>' +
    '<div class="tr-text"><div class="tr-title"></div><div class="tr-artist"></div></div></div>' +
    '<div class="tr-album"></div>' +
    '<div class="tr-end"><button class="like-btn tr-like" title="Me gusta"></button><span class="tr-dur"></span></div>'
  li._r = {
    n:      li.querySelector('.n'),
    img:    li.querySelector('img'),
    title:  li.querySelector('.tr-title'),
    artist: li.querySelector('.tr-artist'),
    album:  li.querySelector('.tr-album'),
    like:   li.querySelector('.tr-like'),
    dur:    li.querySelector('.tr-dur'),
  }
  return li
}

function vsUpdateRow(li, i) {
  const s = viewSongs[i]
  const r = li._r
  li.dataset.idx = i
  li.classList.toggle('playing', s === currentSong)
  li.classList.toggle('selected', i === selectedIdx)
  r.n.textContent = i + 1
  if (li._song !== s || li._ver !== s.metaLoaded) {
    li._song = s
    li._ver  = s.metaLoaded
    r.title.textContent = s.title || ''
    r.artist.innerHTML  = dlBadge(s) + artistLinks(s.artist)
    r.album.innerHTML   = `<span class="link" data-album="${esc(albumKey(s))}">${esc(s.album || folderName(s))}</span>`
    r.dur.textContent   = s.duration ? fmtTime(s.duration) : ''
  }
  const liked = likedPaths.has(s.path)
  if (r.like._on !== liked) {
    r.like._on = liked
    r.like.classList.toggle('on', liked)
    r.like.innerHTML = svg(liked ? I.heartFill : I.heart)
  }
  if (r.img._src !== s.cover) {
    r.img._src = s.cover
    if (s.cover) r.img.src = s.cover
    else r.img.removeAttribute('src')
  }
  if (!s.metaLoaded) ensureMeta(s).then(ok => { if (ok) scheduleRender() })
}

function renderList() {
  const { start, end } = vsCalc()
  const count = end - start
  while (vsRows.length < count) { const li = vsMakeLi(); vsList.insertBefore(li, vsBot); vsRows.push(li) }
  while (vsRows.length > count) vsRows.pop().remove()
  vsTop.style.height = (start * ROW_HEIGHT) + 'px'
  vsBot.style.height = (Math.max(0, viewSongs.length - end) * ROW_HEIGHT) + 'px'
  vsRows.forEach((li, j) => vsUpdateRow(li, start + j))
  vsStart = start
  vsEnd   = end
}

function scheduleRender() {
  if (vsPending || viewKind(view) !== 'collection') return
  vsPending = true
  requestAnimationFrame(() => { vsPending = false; renderList(); updateSticky() })
}

function updateSticky() {
  const top = colScroll.scrollTop
  $('col-sticky').classList.toggle('show', top > $('col-hero').offsetHeight)
  $('track-head').classList.toggle('stuck', top + 64 >= vsList.offsetTop - 44)
}

colScroll.addEventListener('scroll', scheduleRender)
window.addEventListener('resize', scheduleRender)

vsList.addEventListener('click', e => {
  const li = e.target.closest('li.tr')
  if (!li) return
  const i = +li.dataset.idx
  if (e.target.closest('.tr-like')) { toggleLike(viewSongs[i]); return }
  if (e.target.closest('.tr-num'))  { playFromView(i); return }
  selectedIdx = i
  renderList()
})
vsList.addEventListener('dblclick', e => {
  const li = e.target.closest('li.tr')
  if (li && !e.target.closest('.tr-like, .link')) playFromView(+li.dataset.idx)
})

// ── Panel derecho: Reproduciendo / Cola ───────────────────────────────────────
function upcoming(n) {
  const out = []
  if (shuffle && shuffleQueue.length) {
    for (let p = shufflePos + 1; p < shuffleQueue.length && out.length < n; p++) out.push(shuffleQueue[p])
  } else {
    for (let i = currentIdx + 1; i < filtered.length && out.length < n; i++) out.push(i)
  }
  return out
}

function miniRow(song, idx, isNow) {
  const li = document.createElement('li')
  li.className = 'mini-row' + (isNow ? ' now' : '')
  const th = document.createElement('div')
  th.className = 'mini-thumb'
  fillCover(th, [song], I.note)
  const tx = document.createElement('div')
  tx.className = 'mini-text'
  tx.innerHTML = `<div class="mini-title">${esc(song.title)}</div><div class="mini-sub">${artistLinks(song.artist)}</div>`
  li.append(th, tx)
  if (idx != null) li.addEventListener('click', () => loadAndPlay(idx))
  return li
}

// ── Fila: "Agregar a la fila" (después de las que ya agregaste) y reacomodar ─────
const queued = new Set()   // agregadas con "Agregar a la fila" que todavía no suenan
function addToQueue(song) {
  if (!currentSong) { playList([song], 0, null); return }
  if (shuffle && shuffleQueue.length) {
    filtered.push(song)
    let p = shufflePos + 1
    while (p < shuffleQueue.length && queued.has(filtered[shuffleQueue[p]])) p++
    shuffleQueue.splice(p, 0, filtered.length - 1)
  } else {
    let p = currentIdx + 1
    while (p < filtered.length && queued.has(filtered[p])) p++
    filtered.splice(p, 0, song)
  }
  queued.add(song)
  notify('Agregada a la fila', song.title, 'ok')
  if (rightMode === 'queue') renderQueue()
  else if (rightMode === 'np') renderNpNext()
}
// Mueve una canción de la fila: from/to son posiciones en lo que sigue (0 = la siguiente)
function moveUpcoming(from, to) {
  if (from === to) return
  if (shuffle && shuffleQueue.length) {
    const base = shufflePos + 1
    const [x] = shuffleQueue.splice(base + from, 1)
    shuffleQueue.splice(base + to, 0, x)
  } else {
    const base = currentIdx + 1
    const [x] = filtered.splice(base + from, 1)
    filtered.splice(base + to, 0, x)
  }
  if (rightMode === 'queue') renderQueue()
}

// ── Apagado automático: la música se pausa sola a los N minutos o al acabar la canción ──
let sleepTimer = null   // { until, t } | { endOfSong: true }
function setSleepTimer(min) {   // 0 = quitar, -1 = al terminar la canción
  clearTimeout(sleepTimer?.t)
  sleepTimer = !min ? null
    : min < 0 ? { endOfSong: true }
    : { until: Date.now() + min * 60000, t: setTimeout(() => { sleepTimer = null; userPause() }, min * 60000) }
  notify(!min ? 'Apagado automático desactivado'
    : min < 0 ? 'La música se apaga al terminar esta canción' : `La música se apaga en ${min} min`)
}
const sleepLabel = () => !sleepTimer ? '' : sleepTimer.endOfSong ? 'al terminar la canción'
  : `en ${Math.max(1, Math.round((sleepTimer.until - Date.now()) / 60000))} min`

function renderQueue() {
  const now = $('queue-now'), list = $('queue-list')
  now.innerHTML = ''
  list.innerHTML = ''
  if (currentSong) now.appendChild(miniRow(currentSong, null, true))
  const up = upcoming(50)
  $('queue-next-label').textContent = up.length
    ? `A continuación${playContext ? ' de: ' + playContext.title : ''}`
    : !currentSong ? 'La cola está vacía'
    : repeatMode === 1 ? 'Se repetirá la lista' : 'Después sonarán canciones parecidas'
  const frag = document.createDocumentFragment()
  up.forEach(i => frag.appendChild(miniRow(filtered[i], i)))
  list.appendChild(frag)
}

function renderNpNext() {
  const box = $('np-next')
  box.innerHTML = ''
  const i = upcoming(1)[0]
  $('np-next-card').hidden = i == null
  if (i != null) box.appendChild(miniRow(filtered[i], i))
}

function renderRight() {
  $('right-panel').hidden = !rightMode
  $('btn-np').classList.toggle('active', rightMode === 'np')
  $('btn-queue').classList.toggle('active', rightMode === 'queue')
  $('btn-dj').classList.toggle('active', rightMode === 'dj')
  $('rp-np').hidden    = rightMode !== 'np'
  $('rp-queue').hidden = rightMode !== 'queue'
  $('rp-dj').hidden    = rightMode !== 'dj'
  $('rp-title').textContent = rightMode === 'queue' ? 'Cola'
    : rightMode === 'dj' ? 'DJ Nat'
    : (playContext?.title || currentSong?.album || 'Reproduciendo')
  if (rightMode === 'queue') renderQueue()
  if (rightMode === 'np') renderNpNext()
  updateCanvas()
  if (rightMode === 'dj') renderDjPanel()
  // el panel cambia el ancho de la lista central
  scheduleRender()
}

function setRight(mode) {
  rightMode = rightMode === mode ? null : mode
  save('rightMode', rightMode)
  renderRight()
}

// ── Me gusta ──────────────────────────────────────────────────────────────────
// ── Canciones de internet en tu biblioteca (catálogo, sin descargar) ──
let netCat = { version: 1, songs: {} }, netCatLoaded = false
const netSongFromCatalog = (p, m) => ({ ...Online.toSong({ id: p.slice(Online.PREFIX.length), ...m, thumb: m.cover }), mtime: 0 })
// Las de internet que escuchaste (aunque no les des like) para que salgan en tu historial y tus
// estadísticas: se registran por su ruta, sin meterlas a tu biblioteca. Las últimas 500
let netSeen = load('netSeen', {})
function netSeenAdd(song) {
  if (!song?.online || netSeen[song.path]) return
  const { title, artist, album, duration, cover } = song
  netSeen[song.path] = { title, artist, album, duration, cover, at: Date.now() }
  const keys = Object.keys(netSeen)
  if (keys.length > 500) for (const k of keys.sort((a, b) => netSeen[a].at - netSeen[b].at).slice(0, keys.length - 500)) delete netSeen[k]
  save('netSeen', netSeen)
  if (!songByPath.has(song.path)) songByPath.set(song.path, song)
}
function netKeep(song) {
  if (!song?.online || netCat.songs[song.path]) return
  netCat = Online.addToCatalog(netCat, song)
  api.netCatalogSave(netCat)
  if (!songByPath.has(song.path)) { allSongs.push(song); songByPath.set(song.path, song); groupsCache = null; refreshLibraryViews() }
}
function netForget(song) {
  if (!song?.online || !netCat.songs[song.path]) return
  netCat = Online.removeFromCatalog(netCat, song.path)
  api.netCatalogSave(netCat)
  allSongs = allSongs.filter(s => s !== song)
  songByPath.delete(song.path)
  groupsCache = null
  refreshLibraryViews()
}

// Descargar una de internet: el archivo queda en tu música (con letra y carátula) y likes, historial
// y fila pasan a él; si estaba sonando, sigue sonando sin cortarse
const netDownloading = new Map()   // ruta yt: → porcentaje
if (api.onNetProgress) api.onNetProgress(({ id, pct }) => {
  const p = Online.PREFIX + id
  if (!netDownloading.has(p)) return
  netDownloading.set(p, pct)
  const li = document.querySelector(`#search-net li[data-path="${CSS.escape(p)}"]`)
  if (!li) return
  let ring = li.querySelector('.dl-badge')
  if (!ring) { li.querySelector('.mini-sub')?.insertAdjacentHTML('afterbegin', '<span class="dl-badge prog"></span>'); ring = li.querySelector('.dl-badge') }
  ring?.style.setProperty('--p', pct)
  li.querySelector('.srow-dl')?.remove()
})
async function netDownload(song, { quiet = false } = {}) {
  if (!song?.online || netDownloading.has(song.path)) return
  netDownloading.set(song.path, 0)
  if (!quiet) notify('Descargando…', song.title)
  try {
    const { path } = await api.netDownload(song)
    for (let i = 0; i < 10 && !songByPath.has(path); i++) { await scanLibrary(); if (!songByPath.has(path)) await new Promise(r => setTimeout(r, 1000)) }
    const local = songByPath.get(path)
    if (!local) throw new Error('no apareció en tu música')
    // sus datos (título, artista, carátula, letra) por si se leyó el archivo antes de guardarlos
    Object.assign(local, await api.readMeta(path), { metaLoaded: true })
    groupsCache = null
    const out = Online.migratePath({ liked: [...likedPaths], listens, playLog, queue: [] }, song.path, path)
    likedPaths = new Set(out.liked); save('liked', [...likedPaths])
    listens = out.listens; saveListens()
    playLog = out.playLog; save('playLog', playLog)
    if (plays[song.path]) { plays[path] = plays[song.path]; delete plays[song.path]; save('plays', plays) }   // veces escuchada
    filtered = filtered.map(s => (s === song ? local : s))
    if (currentSong === song) { currentSong = local; updateNowPlaying(local) }   // sigue sonando el mismo audio
    netForget(song)
    if (!quiet) notify('Descargada', song.title, 'ok')
    return true
  } catch (e) {
    if (!quiet) notify('No se pudo descargar', `${song.title}: ${netErrText(e)}.`, 'err')
    if (netBotBlock(e)) throw e   // la descarga automática se detiene
  } finally {
    netDownloading.delete(song.path)
    if (view.name === 'search') searchNet(view.q)
  }
}

// Las de internet con like se descargan solas (con wifi, una a la vez, sin avisos): así suenan aunque
// después no haya internet o la red las bloquee. Se apaga en Ajustes
let netAutoOn = load('netAutoDl', true), netAutoRunning = false, netAutoRetry = 0
async function netAutoDownload() {
  if (!netAutoOn || netAutoRunning || !api.netDownload) return
  if (navigator.connection?.type === 'cellular') return   // con datos no: gasta tu plan
  netAutoRunning = true
  let done = 0, failed = 0, blocked = false
  try {
    for (const p of [...likedPaths].filter(p => p.startsWith(Online.PREFIX))) {
      const s = songByPath.get(p)
      if (!s?.online || !netAutoOn) continue
      if (await netDownload(s, { quiet: true })) done++
      else failed++
    }
  } catch { failed++; blocked = true }   // YouTube bloqueó la conexión (o está en pausa)
  finally {
    netAutoRunning = false
    // otra vez en 2 min; si YouTube pidió verificar, hasta que pase la pausa (30 min): insistir lo alarga
    if (failed) { clearTimeout(netAutoRetry); netAutoRetry = setTimeout(netAutoDownload, blocked ? 31 * 60000 : 120000) }
    if (done) notify(done === 1 ? 'Se descargó 1 canción que te gusta' : `Se descargaron ${done} canciones que te gustan`, '', 'ok')
  }
}
setTimeout(netAutoDownload, 20000)   // al abrir la app (ya con la biblioteca cargada)
window.addEventListener('online', () => setTimeout(netAutoDownload, 5000))

function toggleLike(song) {
  if (!song) return
  if (likedPaths.has(song.path)) likedPaths.delete(song.path)
  else { likedPaths.add(song.path); netKeep(song); if (song.online) setTimeout(netAutoDownload, 1500) }   // una de internet con like se queda en tu biblioteca (y se descarga sola)
  save('liked', [...likedPaths])
  updateLikeButtons()
  if (view.name === 'liked') openCollection(true)
  else renderList()
  const sub = document.querySelector('#lib-list li[data-key="liked:"] .lib-sub')
  if (sub) sub.textContent = `Playlist • ${nSongs(likedPaths.size)}`
}

function updateLikeButtons() {
  const on = !!currentSong && likedPaths.has(currentSong.path)
  for (const id of ['bar-like', 'np-like']) {
    const b = $(id)
    b.hidden = !currentSong
    b.classList.toggle('on', on)
    b.innerHTML = svg(on ? I.heartFill : I.heart, 18)
    b.title = on ? 'Quitar de Tus me gusta' : 'Guardar en Tus me gusta'
  }
  $('np-radio').hidden = !currentSong
}

// ── Reproducción ──────────────────────────────────────────────────────────────
function playList(songs, idx, ctx) {
  if (!songs.length) return
  if (dj.on && ctx !== DJ_CTX) djStop()   // elegiste otra cosa: el DJ se retira
  playContext = ctx
  filtered = [...songs]
  if (idx == null || idx < 0) idx = shuffle ? Math.floor(Math.random() * filtered.length) : 0
  currentIdx = idx
  if (shuffle) buildShuffleQueue()
  loadAndPlay(idx)
}

// Una canción dentro de toda tu biblioteca. Las de internet que sólo escuchaste (sin guardarlas) no
// están en ella: indexOf daba -1 y sonaba la primera de la biblioteca en su lugar. Ésas suenan solas
// y al terminar sigue la reproducción automática (como desde la búsqueda)
function playInLibrary(s) {
  const i = allSongs.indexOf(s)
  if (i >= 0) playList(allSongs, i, SONGS_CTX)
  else playList([s], 0, { key: 'song:' + s.path, title: s.title })
}

function playFromView(i) {
  const s = viewSongs[i]
  if (!s) return
  const ctx = { key: viewKey(view), title: viewTitle }
  if (s === currentSong && playContext?.key === ctx.key) { togglePlay(); return }
  // Desde la búsqueda sólo suena la canción elegida (los demás resultados no tienen
  // por qué parecerse); al terminar sigue la reproducción automática
  if (view.name === 'searchall') playList([s], 0, ctx)
  else playList(viewSongs, i, ctx)
}

function playCurrentView() {
  if (playContext?.key === viewKey(view) && currentSong) { togglePlay(); return }
  playList(viewSongs, null, { key: viewKey(view), title: viewTitle })
}

function loadAndPlay(idx) {
  if (idx < 0 || idx >= filtered.length) return
  if (!mixAuto) mixer.cancel()   // elegiste otra canción: la mezcla en curso se suelta
  currentIdx  = idx
  currentSong = filtered[idx]
  queued.delete(currentSong)
  // Sincronizar posición en cola barajada si shuffle está activo
  if (shuffle && shuffleQueue.length) {
    const pos = shuffleQueue.indexOf(idx)
    if (pos >= 0) shufflePos = pos
  }
  const song = currentSong
  addToRecents(song)
  updateNowPlaying(song)

  $('t-cur').textContent = '0:00'
  $('t-tot').textContent = fmtTime(song.duration)
  seekSlider.set(0)

  if (song.metaLoaded) {
    setCover(song.cover)
    buildLyrics(song.lyrics)
    if (!song.lyrics && !song.online) fetchLyricsFor(song)
  } else if (song.online) {
    // De internet: la carátula ya viene; la letra se pide a lrclib
    setCover(song.cover)
    buildLyrics('', { loading: true })
    api.netLyrics(song).then(lrc => {
      Object.assign(song, { lyrics: lrc || '', metaLoaded: lrc != null })
      if (song === currentSong) buildLyrics(lrc || '')
      if (!lrc) autoGenerateLyrics(song)
    }).catch(() => {})
  } else {
    setCover(null)
    buildLyrics('')
    // Directo (sin cola) para que la canción actual no espere a las miniaturas
    api.readMeta(song.path).then(meta => {
      Object.assign(song, meta, { metaLoaded: true })
      if (song !== currentSong) return
      updateNowPlaying(song)
      setCover(meta.cover)
      buildLyrics(meta.lyrics)
      if (!meta.lyrics) fetchLyricsFor(song)
      $('t-tot').textContent = fmtTime(getDur())
    }).catch(() => {})
  }

  scheduleRender()   // sólo si la lista está a la vista (forzar el layout aquí costaba ~250 ms)
  if (view.name === 'search') markSearchRows()
  markSidebar()
  renderRight()
  countedSong = null
  // Última canción de la lista: se prepara lo que sigue para que el cambio sea inmediato
  if (dj.on && playContext === DJ_CTX) { if (!upcoming(1).length) djPrepare((song.duration || 0) * 1000) }
  else if (!upcoming(1).length && repeatMode !== 1) prefetchRadio(song)

  if (audioCtx.state === 'suspended') audioCtx.resume()
  netLoad++
  netRetry = null
  if (song.online) {
    // la anterior se calla ya: si no, seguía sonando (y contando, mezclándose o terminando) mientras
    // llegaba el enlace de la nueva
    audio.pause(); audio.removeAttribute('src'); audio.load()
    netSeenAdd(song)
    playOnline(song)
    return
  }
  audio.crossOrigin = null
  audio.src = toFileUrl(song.path)
  audio.play().catch(err => {
    // AbortError = se pidió otra canción antes de que ésta empezara (saltar rápido)
    if (err.name === 'AbortError' || song !== currentSong) return
    console.error('Error al reproducir:', song.path, err.message)
    $('bar-song-title').textContent  = '⚠ Error al reproducir'
    $('bar-song-artist').textContent = fileName(song.path)
  })
}

// ── Canciones de internet: el enlace del audio se pide al momento (YouTube lo cambia cada pocas
// horas). Si se cae la red, reintenta cada 3 s durante 30 s ("Reconectando…") y retoma donde iba; si
// no regresa, salta a la siguiente con aviso (nunca se queda callada ni trabada)
let netLoad = 0, netRetry = null, netStall = 0
const NET_RETRY_MS = 30000   // el wifi tarda en reconectarse
async function playOnline(song, resumeAt = 0) {
  const my = ++netLoad
  $('bar-song-artist').textContent = netRetry ? 'Reconectando…' : 'Cargando de internet…'
  try {
    const r = await withTimeout(netStreamFor(song, !!resumeAt), 12000)   // un "conectado pero sin datos" cuenta como falla
    if (my !== netLoad || song !== currentSong) return
    audio.crossOrigin = r.url.startsWith('spotidown:') ? 'anonymous' : null   // escritorio: sin esto el motor de audio la deja muda
    audio.src = r.url
    if (resumeAt) audio.currentTime = resumeAt
    await audio.play()
    netRetry = null
    if (song === currentSong) $('bar-song-artist').innerHTML = artistLinks(song.artist)
  } catch (e) {
    if (my !== netLoad || song !== currentSong || e?.name === 'AbortError') return
    netFailed(song, e)
  }
}
// El enlace de la siguiente (si es de internet) se pide en cuanto empieza la actual: al darle
// "siguiente" ya está listo (antes tardaba ~2 s). YouTube lo cambia cada pocas horas: vale 1 h
const netStreamCache = new Map()   // id → { at, p }
function netStreamFor(song, fresh = false) {
  const c = netStreamCache.get(song.id)
  if (!fresh && c && Date.now() - c.at < 3600000) return c.p
  const p = api.netStream(song.id)
  netStreamCache.set(song.id, { at: Date.now(), p })
  p.catch(() => netStreamCache.delete(song.id))
  return p
}
function netPrefetchNext() {
  const ni = upcoming(1)[0], s = ni != null ? filtered[ni] : null
  if (s?.online && api.netStream) netStreamFor(s).catch(() => {})
}
audio.addEventListener('playing', netPrefetchNext)

// YouTube a veces bloquea la conexión ("confirma que no eres un bot"), por una VPN o porque desconfía de la red: no
// sirve reintentar. Se avisa (una vez cada 2 min) y se sigue con la siguiente canción descargada
const netBotBlock = e => /not a bot|LOGIN_REQUIRED|confirm (that )?you/i.test(String(e?.message || e || ''))
let netBlockNoticeAt = 0
function netBlocked(song, err) {
  netRetry = null
  const until = /en pausa hasta las (\d{1,2}:\d{2})/.exec(String(err?.message || err || ''))?.[1]
  // la siguiente que no sea de internet (así no se salta una por una todas las de internet)
  const next = upcoming(200).find(i => !filtered[i]?.online)
  if (Date.now() - netBlockNoticeAt > 120000) {
    netBlockNoticeAt = Date.now()
    const why = until ? `Lo dejo descansar hasta las ${until} para que se le pase.` : 'Pide confirmar que no eres un bot.'
    notify('YouTube bloqueó tu conexión', `${why} ${next != null ? 'Sigo con tus canciones descargadas.' : 'Intenta más tarde.'}`, 'err')
  }
  if (next != null) loadAndPlay(next)
  else { audio.pause(); if (song === currentSong) $('bar-song-artist').innerHTML = artistLinks(song.artist) }
}

// YouTube a veces sólo deja bajar el primer pedazo de la canción (~1 min). Se sabe a los pocos
// segundos de empezar (la app baja la canción completa mientras suena): en vez de quedarse callada
// donde se acaba, pasa a la siguiente justo ahí
let netCut = null, netCutCheckAt = 0, netCutNoticeAt = 0
async function netCutState(song) {
  if (!api.netState || !song?.online) return null
  const st = await api.netState(song.id).catch(() => null)
  return st?.cut && st.total ? st : null
}
// Por qué se cortó (reason de net-cache): rechazo del PO token o dirección caducada sin reemplazo
const NET_CUT_WHY = {
  rechazo:  'YouTube no aceptó la verificación de la app ni con una sesión nueva; sólo deja oír el principio.',
  caducada: 'El enlace de YouTube caducó y no se pudo sacar otro.',
}
function netCutSkip(song, reason) {
  if (song !== currentSong) return
  netCut = null
  netRetry = null
  if (Date.now() - netCutNoticeAt > 10 * 60000) {
    netCutNoticeAt = Date.now()
    notify('YouTube cortó la canción', `${NET_CUT_WHY[reason] || 'Desde tu conexión sólo deja oír el principio.'} Sigo con la siguiente.`, 'err')
  }
  nextSong()
}
audio.addEventListener('timeupdate', async () => {
  const s = currentSong
  if (!s?.online) return
  if (netCut?.path === s.path) { if (audio.currentTime >= netCut.at) netCutSkip(s, netCut.reason); return }
  if (Date.now() - netCutCheckAt < 2000) return
  netCutCheckAt = Date.now()
  const st = await netCutState(s)
  if (!st || s !== currentSong) return
  const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : s.duration || 0
  // donde se acaba lo bajado, un poco antes para no cortar a media palabra
  if (dur) netCut = { path: s.path, at: Math.max(1, dur * st.have / st.total - 1.5), reason: st.reason }
})

function netFailed(song, err) {
  if (song !== currentSong) return
  if (netBotBlock(err)) { netBlocked(song, err); return }
  // ya se sabe que YouTube la cortó: reintentar no sirve
  if (netCut?.path === song.path) { netCutSkip(song, netCut.reason); return }
  netStreamCache.delete(song.id)   // el enlace guardado pudo caducar: el reintento pide uno nuevo
  // primera falla: se anota dónde iba y desde cuándo; luego reintentos cada 3 s
  if (!netRetry || netRetry.path !== song.path) netRetry = { path: song.path, at: audio.currentTime || 0, since: Date.now() }
  if (Date.now() - netRetry.since < NET_RETRY_MS) {
    if (netRetry.timer) return   // ya hay un reintento en camino (la falla llegó por dos lados)
    const r = netRetry
    r.timer = setTimeout(() => { r.timer = 0; if (song === currentSong && netRetry === r) playOnline(song, audio.currentTime || r.at) }, 3000)
    $('bar-song-artist').textContent = 'Reconectando…'
    return
  }
  netRetry = null
  notify('No se pudo cargar', `${song.title}: ${netErrText(err || 'sin datos')}. Sigo con la siguiente.`, 'err')
  nextSong()   // si era la última: sigue el siguiente bloque de Nat o la radio
}
audio.addEventListener('error', () => { if (currentSong?.online && /^(https?|spotidown):/.test(audio.src)) netFailed(currentSong) })
// Sin datos el audio se queda "esperando" sin marcar error: 12 s sin avanzar cuenta como falla
audio.addEventListener('waiting', () => {
  clearTimeout(netStall)
  const s = currentSong
  if (s?.online && netCut?.path === s.path && audio.currentTime >= netCut.at - 5) { netCutSkip(s); return }   // llegó al corte
  if (s?.online) netStall = setTimeout(() => { if (s === currentSong && !audio.paused && audio.readyState < 3) netFailed(s) }, 12000)
})
audio.addEventListener('playing', () => clearTimeout(netStall))

function updateNowPlaying(song) {
  $('bar-song-title').textContent = song.title
  $('bar-song-artist').innerHTML  = artistLinks(song.artist)
  $('np-title').textContent       = song.title
  $('np-artist').innerHTML        = artistLinks(song.artist)
  $('lyr-title').textContent      = song.title
  $('lyr-artist').innerHTML       = artistLinks(song.artist)
  document.title = song.artist ? `${song.title} • ${song.artist}` : song.title
  updateLikeButtons()
  updateMediaSession()
  renderNpGenres()
  updateCanvas()
}

// Chips con los géneros de la canción actual (clic → abre el género)
function renderNpGenres() {
  const box = $('np-genres')
  box.innerHTML = (currentSong?.genres || [])
    .map(id => `<button class="g-chip" data-genre="${id}">${esc(GENRE_BY_ID.get(id).name)}</button>`).join('')
}

// ── Video de fondo (tipo Canvas de Spotify) ───────────────────────────────────
// El video oficial de YouTube sin sonido, en loop, encima de la carátula. Sin internet, sin
// video, o si el video no se deja incrustar, se queda la carátula. Sólo con el panel abierto.
const canvasBox = $('np-canvas')
const canvasState = { song: null, ids: [], i: 0, frame: null }
let canvasOn = load('canvasOn', true)
function canvasCmd(func, args = []) {
  canvasState.frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
}
function canvasClear() {
  canvasHide()
  canvasState.frame?.remove()
  canvasState.frame = null
}
// Loop corto como el Canvas de Spotify: del segundo CANVAS_AT, CANVAS_LEN segundos
const CANVAS_AT = 30, CANVAS_LEN = 9
function canvasMode(on) {
  canvasBox.classList.toggle('on', on)
  $('right-panel').classList.toggle('canvas-mode', on)
  canvasBtn()
}
function canvasShow() {
  // Se muestra un poquito después de que arranca (para que ya esté corriendo)
  clearTimeout(canvasState.showTimer)
  canvasState.showTimer = setTimeout(() => { if (canvasState.frame) canvasMode(true) }, 1500)
}
function canvasHide() { clearTimeout(canvasState.showTimer); canvasMode(false) }
// "Cambiar a video" / "Cambiar a carátula": sólo si la canción tiene video
function canvasBtn() {
  $('np-switch').hidden = !canvasState.ids.length
  $('np-switch-text').textContent = canvasState.userOff ? 'Cambiar a video' : 'Cambiar a carátula'
}
$('np-lyrics').addEventListener('click', () => navigate({ name: 'lyrics' }))
$('np-switch').addEventListener('click', () => {
  canvasState.userOff = !canvasState.userOff
  if (canvasState.userOff) canvasClear()
  else { canvasState.i = 0; canvasTry() }
  canvasBtn()
})

// Si en 20 s el video no arrancó (YouTube lo bloquea, p. ej. con VPN), se quita: el reproductor de
// YouTube seguía trabajando escondido y gastaba batería
let canvasGiveUp = 0
// Al volver a la app: si la canción cambió mientras estaba escondida, el video se carga ahora (escondido
// YouTube no lo arrancaba y se quedaba sin video hasta que salías y entrabas a la canción)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && canvasState.pendingTry) { canvasState.pendingTry = false; canvasTry(); return }
  if (!canvasState.frame) return
  canvasState.tick = Date.now()
  canvasCmd(document.hidden ? 'pauseVideo' : 'playVideo')
})
// Vigilante: si el video dejó de avanzar (Android lo congela al salir de la app, o se atoró la red), se
// quita y vuelve la carátula, y se vuelve a cargar. Antes se quedaba el hueco en blanco: ni video ni
// carátula ("como si no existiera")
setInterval(() => {
  if (!canvasState.frame || document.hidden || !canvasBox.classList.contains('on')) return
  if (Date.now() - (canvasState.tick || 0) > 6000) { canvasState.stalls = (canvasState.stalls || 0) + 1; canvasHide(); if (canvasState.stalls <= 3) canvasTry() }
}, 2000)
function canvasTry() {
  canvasClear()
  clearTimeout(canvasGiveUp)
  if (document.hidden) { canvasState.pendingTry = true; return }
  // Si en 20 s no arrancó: se quita, pero los videos encontrados se guardan y se reintenta en un rato
  // (antes se borraban y ya no salía hasta volver a entrar a la canción)
  canvasGiveUp = setTimeout(() => {
    if (!canvasState.frame || canvasBox.classList.contains('on') || document.hidden) return
    const song = canvasState.song
    canvasClear()
    canvasState.retries = (canvasState.retries || 0) + 1
    if (canvasState.retries <= 2) setTimeout(() => { if (canvasState.song === song && !canvasState.frame && !canvasState.userOff) canvasTry() }, 30000)
  }, 20000)
  canvasState.tick = Date.now()
  const id = canvasState.ids[canvasState.i]
  if (!id) { canvasState.ids = []; canvasBtn(); return }   // ninguno se dejó poner
  const f = document.createElement('iframe')
  f.allow = 'autoplay; encrypted-media'
  // Un pedazo de CANVAS_LEN s desde CANVAS_AT, sin subtítulos (cc_load_policy=0)
  f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&iv_load_policy=3` +
    `&modestbranding=1&playsinline=1&rel=0&cc_load_policy=0&start=${CANVAS_AT}&end=${CANVAS_AT + CANVAS_LEN + 2}&enablejsapi=1`
  f.onload = () => f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*')
  canvasState.frame = f
  canvasBox.appendChild(f)
}
async function updateCanvas() {
  const song = currentSong
  if (!canvasOn || rightMode !== 'np' || !song || !navigator.onLine) {
    canvasState.song = null; canvasState.ids = []; canvasClear(); return
  }
  if (canvasState.song === song) return
  canvasState.song = song
  canvasState.ids = []
  canvasState.retries = canvasState.stalls = 0
  canvasState.pendingTry = false
  canvasClear()
  const ids = await api.ytVideos(splitArtists(song.artist)[0] || song.artist || '', cleanTitle(song.title), /en vivo|live/i.test(song.title))
  if (canvasState.song !== song || !ids?.length) return
  canvasState.ids = ids
  canvasState.i = 0
  canvasBtn()
  if (!canvasState.userOff) canvasTry()
}
window.addEventListener('message', e => {
  if (!canvasState.frame || e.source !== canvasState.frame.contentWindow) return
  let m
  try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data } catch { return }
  if (m.event === 'onError') { canvasState.i++; canvasTry(); return }   // no se deja incrustar: el siguiente
  if (m.event === 'onReady' || m.event === 'initialDelivery') {
    canvasCmd('unloadModule', ['captions'])   // sin subtítulos aunque el video los traiga
    canvasCmd('unloadModule', ['cc'])
  }
  // Antes de llegar al final se regresa al inicio del pedazo (al terminar, YouTube enseña
  // sugerencias y botones)
  const t = m.info?.currentTime
  if (typeof t === 'number' && t !== canvasState.lastT) { canvasState.lastT = t; canvasState.tick = Date.now() }   // (va avanzando)
  if (typeof t === 'number' && t >= CANVAS_AT + CANVAS_LEN) canvasCmd('seekTo', [CANVAS_AT, true])
  const st = m.event === 'onStateChange' ? m.info : m.info?.playerState
  if (st === 0) { canvasCmd('seekTo', [CANVAS_AT, true]); canvasCmd('playVideo') }
  if (st === 1) {
    if (!canvasBox.classList.contains('on')) canvasShow()
  }
})
window.addEventListener('offline', () => { canvasState.song = null; canvasClear() })
window.addEventListener('online', updateCanvas)

function setCover(src) {
  for (const id of ['bar-cover', 'np-cover', 'lyr-cover']) {
    const el = $(id)
    if (src) putImg(el, src)
    else { el.classList.add('ph'); el.innerHTML = svg(I.note) }
  }
  const lyr = $('view-lyrics')
  if (src) coverColor(src).then(c => {
    if (currentSong?.cover !== src) return
    lyr.style.backgroundColor = tone(c, 0.36)
    $('np-lyrics').style.backgroundColor = tone(c, 0.3)   // la tarjeta de la letra, del color de la portada
  })
  else lyr.style.backgroundColor = $('np-lyrics').style.backgroundColor = ''
  updateMediaSession()
}

function addToRecents(song) {
  recentPaths = [song.path, ...recentPaths.filter(p => p !== song.path)].slice(0, 30)
  save('recents', recentPaths)
}

function setPlayState(playing) {
  document.body.classList.toggle('is-playing', playing)
  $('icon-play').innerHTML = playing ? I.pause : I.play
  $('btn-play').title = playing ? 'Pausar' : 'Reproducir'
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
  updatePlayButtons()
}

function updatePlayButtons() {
  const active = !!playContext && playContext.key === viewKey(view) && !audio.paused
  $('col-play').innerHTML        = svg(active ? I.pause : I.play, 24)
  $('col-sticky-play').innerHTML = svg(active ? I.pause : I.play, 20)
  $('col-shuffle').classList.toggle('active', shuffle)
}

// ── Transport ─────────────────────────────────────────────────────────────────
function togglePlay() {
  if (!currentSong) {
    if (viewKind(view) === 'collection' && viewSongs.length) playCurrentView()
    else playList(allSongs, null, SONGS_CTX)
    return
  }
  if (audioCtx.state === 'suspended') audioCtx.resume()
  if (audio.paused) audio.play().catch(() => {})
  else userPause()
}

function nextSong() {
  if (!filtered.length) return
  if (shuffle) {
    if (!shuffleQueue.length) buildShuffleQueue()
    const next = shufflePos + 1
    if (next >= shuffleQueue.length) {
      if (repeatMode !== 1) { autoplay(); return }
      buildShuffleQueue()
      if (shuffleQueue.length) { shufflePos = 0; loadAndPlay(shuffleQueue[0]) }
    } else {
      shufflePos = next
      loadAndPlay(shuffleQueue[next])
    }
  } else {
    const next = currentIdx + 1
    if (next < filtered.length) loadAndPlay(next)
    else if (repeatMode === 1) loadAndPlay(0)
    else autoplay()
  }
}

function prefetchRadio(song) {
  const q = lookupOf(song)
  if (!lfm.ready || !q) return
  api.lastfmSimilar(q).catch(() => {})
}

// Se acabó la lista (p. ej. un resultado de búsqueda) y no hay repetición:
// sigue con canciones parecidas a la última, como la reproducción automática de Spotify
let autoplaying = false
async function autoplay() {
  if (dj.on) { djNextBlock(); return }
  if (autoplaying || !currentSong) return
  autoplaying = true
  try {
    await startRadio(currentSong, { quiet: true })
    if (filtered.length > 1) nextSong()
  } finally {
    autoplaying = false
  }
}

function prevSong() {
  if (!filtered.length) return
  mixer.cancel()
  if (audio.currentTime > 3) { audio.currentTime = 0; return }
  if (shuffle && shuffleQueue.length) {
    const prev = shufflePos - 1
    if (prev >= 0) { shufflePos = prev; loadAndPlay(shuffleQueue[prev]) }
  } else {
    const prev = currentIdx - 1
    if (prev >= 0) loadAndPlay(prev)
    else if (repeatMode === 1) loadAndPlay(filtered.length - 1)
  }
}

function toggleShuffle() {
  shuffle = !shuffle
  $('btn-shuffle').classList.toggle('active', shuffle)
  if (shuffle) buildShuffleQueue()
  else { shuffleQueue = []; shufflePos = -1 }
  updatePlayButtons()
  renderRight()
}

function buildShuffleQueue() {
  const indices = filtered.map((_, i) => i)
  // Fisher-Yates
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]]
  }
  // Poner la canción actual al inicio de la cola barajada
  if (currentIdx >= 0) {
    const pos = indices.indexOf(currentIdx)
    if (pos > 0) { indices.splice(pos, 1); indices.unshift(currentIdx) }
    shufflePos = 0
  } else {
    shufflePos = -1
  }
  shuffleQueue = indices
}

function toggleRepeat() {
  repeatMode = (repeatMode + 1) % 3
  audio.loop = repeatMode === 2
  const b = $('btn-repeat')
  b.classList.toggle('active', repeatMode > 0)
  b.classList.toggle('one', repeatMode === 2)
  b.title = ['Activar repetición', 'Repetir una canción', 'Desactivar repetición'][repeatMode]
}

// ── Historial de escucha ──────────────────────────────────────────────────────
// Una canción cuenta como escuchada a los 30 s (o a la mitad si es más corta)
let countedSong = null

function countPlay(song) {
  const p = plays[song.path] || (plays[song.path] = { n: 0, last: 0 })
  p.n++
  p.last = Date.now()
  playLog.push([song.path, p.last])
  if (playLog.length > 600) playLog = playLog.slice(-600)
  save('plays', plays)
  save('playLog', playLog)
}

// ── Estadísticas: cada escucha con lo que de verdad sonó ──────────────────────
// listens = [[ruta, cuándo empezó, segundos]]; cuenta a partir de 30 s, como Spotify. Las escuchas
// de antes de que existiera esto salen del historial (playLog), con la duración de la canción.
let listens = load('listens', null)
if (!listens) { listens = playLog.map(([p, ts]) => [p, ts, 0]); save('listens', listens) }
{ const old = Date.now() - 3 * 365 * 864e5; if (listens.length && listens[0][1] < old) listens = listens.filter(l => l[1] >= old) }
let listenCur = null, listenSaved = 0
function saveListens() { listenSaved = Date.now(); save('listens', listens) }
function trackListen() {
  if (!currentSong || audio.paused || seeking) return
  const t = audio.currentTime
  // Otra canción, o la misma desde el principio (repetir): escucha nueva
  if (!listenCur || listenCur.path !== currentSong.path || (t < 3 && listenCur.lastT > t + 5))
    listenCur = { path: currentSong.path, idx: -1, secs: 0, lastT: t }
  const d = t - listenCur.lastT
  listenCur.lastT = t
  if (d <= 0 || d > 10) return   // (adelantar o regresar no cuenta)
  listenCur.secs += d
  if (listenCur.idx < 0 && listenCur.secs >= 30)
    listenCur.idx = listens.push([listenCur.path, Date.now() - Math.round(listenCur.secs * 1000), 30]) - 1
  if (listenCur.idx < 0) return
  listens[listenCur.idx][2] = Math.round(listenCur.secs)
  if (Date.now() - listenSaved > 15000) saveListens()
}
audio.addEventListener('timeupdate', trackListen)
audio.addEventListener('seeked', () => { if (listenCur) listenCur.lastT = audio.currentTime })
audio.addEventListener('pause', saveListens)
document.addEventListener('visibilitychange', () => { if (document.hidden) saveListens() })

const DAY_MS = 864e5
const dayId = t => new Date(t).toLocaleDateString('en-CA')
function statsData(period) {
  const now = Date.now()
  const since = period === 'week' ? now - 7 * DAY_MS : period === 'month' ? now - 30 * DAY_MS : 0
  const gg = getGenreGroups(), genreOf = new Map()
  for (const g of gg.genres) for (const s of g.songs) if (!genreOf.has(s.path)) genreOf.set(s.path, g)
  const rows = []
  for (const [p, ts, secs] of listens) {
    if (ts < since) continue
    const song = songByPath.get(p)
    if (song) rows.push({ song, ts, secs: secs || Math.min(song.duration || 180, 600) })
  }
  const bySong = new Map(), byArtist = new Map(), byGenre = new Map(), hours = Array(24).fill(0)
  let total = 0
  for (const r of rows) {
    total += r.secs
    hours[new Date(r.ts).getHours()] += r.secs
    const s = bySong.get(r.song.path) || bySong.set(r.song.path, { song: r.song, n: 0, secs: 0 }).get(r.song.path)
    s.n++; s.secs += r.secs
    for (const name of splitArtists(r.song.artist).slice(0, 2)) {
      const k = name.toLowerCase()
      const a = byArtist.get(k) || byArtist.set(k, { key: k, name, n: 0, secs: 0, songs: [] }).get(k)
      a.n++; a.secs += r.secs
      if (!a.songs.includes(r.song)) a.songs.push(r.song)
    }
    const g = genreOf.get(r.song.path)
    if (g) { const x = byGenre.get(g.key) || byGenre.set(g.key, { g, secs: 0 }).get(g.key); x.secs += r.secs }
  }
  // Barras: por día (semana / mes) o por mes (siempre)
  const bars = []
  if (period === 'all') {
    const d = new Date(now)
    for (let i = 11; i >= 0; i--) {
      const m = new Date(d.getFullYear(), d.getMonth() - i, 1)
      bars.push({ key: m.getFullYear() + '-' + m.getMonth(), label: m.toLocaleDateString('es-MX', { month: 'short' }).replace('.', ''),
        tip: m.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }), secs: 0 })
    }
    for (const r of rows) { const t = new Date(r.ts), b = bars.find(x => x.key === t.getFullYear() + '-' + t.getMonth()); if (b) b.secs += r.secs }
  } else {
    const n = period === 'week' ? 7 : 30
    for (let i = n - 1; i >= 0; i--) {
      const t = now - i * DAY_MS
      bars.push({ key: dayId(t), label: n === 7 ? new Date(t).toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '') : (i % 5 === 0 ? String(new Date(t).getDate()) : ''),
        tip: new Date(t).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' }), secs: 0 })
    }
    for (const r of rows) { const b = bars.find(x => x.key === dayId(r.ts)); if (b) b.secs += r.secs }
  }
  // Racha: días seguidos escuchando (hasta hoy, o hasta ayer si hoy todavía no)
  const days = new Set(listens.map(l => dayId(l[1])))
  let streak = 0
  for (let t = days.has(dayId(now)) ? now : now - DAY_MS; days.has(dayId(t)); t -= DAY_MS) streak++
  const topHour = hours.some(Boolean) ? hours.indexOf(Math.max(...hours)) : -1
  return {
    total, listens: rows.length, songs: bySong.size, artists: byArtist.size, bars, hours, topHour, streak,
    topSongs: [...bySong.values()].sort((a, b) => b.n - a.n || b.secs - a.secs).slice(0, 5),
    topArtists: [...byArtist.values()].sort((a, b) => b.secs - a.secs).slice(0, 5),
    topGenres: [...byGenre.values()].sort((a, b) => b.secs - a.secs).slice(0, 5),
  }
}
const fmtMin = s => Math.round(s / 60).toLocaleString('es-MX')
const hourText = h => new Date(2000, 0, 1, h).toLocaleTimeString('es-MX', { hour: 'numeric', hour12: true }).replace(/\s?([ap])\.?\s?m\.?/i, ' $1. m.')

let statsPeriod = 'week'
function barChart(bars, tipOf) {
  const max = Math.max(...bars.map(b => b.secs), 1)
  const top = bars.findIndex(b => b.secs === max && max > 1)
  return '<div class="st-chart">' + bars.map((b, i) =>
    `<div class="st-col" data-tip="${esc(tipOf(b))}">` +
      (i === top ? `<span class="st-max">${fmtMin(b.secs)}</span>` : '') +
      `<i style="height:${b.secs ? Math.max(3, b.secs / max * 100) : 0}%"></i><small>${esc(b.label || '')}</small></div>`).join('') +
    '</div>'
}
function buildStats() {
  const d = statsData(statsPeriod), g = getGroups(), gg = getGenreGroups()
  const name = { week: 'esta semana', month: 'este mes', all: 'desde siempre' }[statsPeriod]
  const coverOf = songs => songs.find(s => s.cover)?.cover
  const img = (src, round) => `<div class="st-img${round ? ' round' : ''}">${src ? `<img src="${src}" alt="">` : svg(round ? I.person : I.note)}</div>`
  const libHours = Math.round(allSongs.reduce((a, s) => a + (s.duration || 0), 0) / 3600)
  const empty = !d.listens
  $('stats').innerHTML = `
    <h1 class="st-title">Tus estadísticas</h1>
    <button class="st-history" id="st-history">${svg(I.history, 20)}<span>Ver tu historial por fecha</span></button>
    <div class="st-chips">${[['week', 'Semana'], ['month', 'Mes'], ['all', 'Siempre']]
      .map(([k, l]) => `<button class="chip${k === statsPeriod ? ' active' : ''}" data-period="${k}">${l}</button>`).join('')}</div>
    <div class="st-hero">
      <div><b>${fmtMin(d.total)}</b><span>minutos escuchados ${name}</span></div>
      <div><b>${d.songs}</b><span>${d.songs === 1 ? 'canción' : 'canciones'}</span></div>
      <div><b>${d.artists}</b><span>${d.artists === 1 ? 'artista' : 'artistas'}</span></div>
    </div>
    ${empty ? '<p class="st-empty">Todavía no hay escuchas en este periodo. Cada canción cuenta cuando la oyes 30 segundos.</p>' : `
    <section class="st-sec">
      <h2>Minutos por ${statsPeriod === 'all' ? 'mes' : 'día'}</h2>
      <p class="st-tip" id="st-tip">Toca una barra para ver sus minutos</p>
      ${barChart(d.bars, b => `${b.tip}: ${fmtMin(b.secs)} min`)}
    </section>
    <section class="st-sec">
      <h2>Tus canciones más escuchadas</h2>
      ${d.topSongs.map((x, i) => `<button class="st-row" data-play="${esc(x.song.path)}"><span class="st-n">${i + 1}</span>${img(x.song.cover)}
        <div class="st-txt"><b>${esc(x.song.title)}</b><span>${esc(x.song.artist || '')}</span></div><em>${x.n} ${x.n === 1 ? 'vez' : 'veces'}</em></button>`).join('')}
    </section>
    <section class="st-sec">
      <h2>Tus artistas</h2>
      ${d.topArtists.map((x, i) => `<button class="st-row" data-artist-go="${esc(x.key)}"><span class="st-n">${i + 1}</span>${img(coverOf(x.songs), true)}
        <div class="st-txt"><b>${esc(x.name)}</b><span>${x.n} ${x.n === 1 ? 'escucha' : 'escuchas'}</span></div><em>${fmtMin(x.secs)} min</em></button>`).join('')}
    </section>
    ${d.topGenres.length ? `<section class="st-sec">
      <h2>Tus géneros</h2>
      ${d.topGenres.map(x => `<button class="st-genre" data-genre-go="${esc(x.g.key)}"><div class="st-gname"><b>${esc(x.g.name)}</b><em>${Math.round(x.secs / d.total * 100)}%</em></div>
        <div class="st-gbar"><i style="width:${Math.max(2, x.secs / d.topGenres[0].secs * 100)}%"></i></div></button>`).join('')}
    </section>` : ''}
    <section class="st-two">
      <div class="st-card"><span>Tu hora favorita</span><b>${d.topHour >= 0 ? hourText(d.topHour) : '—'}</b>
        ${barChart(d.hours.map((s, h) => ({ secs: s, label: ['12 a.m.', '6 a.m.', '12 p.m.', '6 p.m.'][h / 6] || '', tip: hourText(h) })), b => `${b.tip}: ${fmtMin(b.secs)} min`)}</div>
      <div class="st-card"><span>Racha</span><b>${d.streak} ${d.streak === 1 ? 'día' : 'días'}</b><p>seguidos escuchando música</p></div>
    </section>`}
    <section class="st-sec">
      <h2>Tu biblioteca</h2>
      <div class="st-lib">
        ${[[allSongs.length.toLocaleString('es-MX'), 'canciones'], [libHours.toLocaleString('es-MX'), 'horas de música'], [g.artistList.length.toLocaleString('es-MX'), 'artistas'],
          [g.albumList.length.toLocaleString('es-MX'), 'álbumes'], [g.folderList.length, 'carpetas'], [gg.genres.length, 'géneros']]
          .map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}
      </div>
    </section>`
}
$('stats').addEventListener('click', e => {
  const per = e.target.closest('[data-period]')
  if (per) { statsPeriod = per.dataset.period; buildStats(); return }
  const col = e.target.closest('.st-col')
  if (col) { const tip = col.closest('.st-sec, .st-card').querySelector('.st-tip'); if (tip) tip.textContent = col.dataset.tip; else col.closest('.st-card').querySelector('b').title = col.dataset.tip; return }
  const play = e.target.closest('[data-play]')
  if (play) { const s = songByPath.get(play.dataset.play); if (s) playInLibrary(s); return }
  const ar = e.target.closest('[data-artist-go]')
  if (ar) { navigate({ name: 'artist', key: ar.dataset.artistGo }); return }
  const ge = e.target.closest('[data-genre-go]')
  if (ge) navigate({ name: 'genre', key: ge.dataset.genreGo })
})
// Pasar el dedo / el mouse por las barras enseña sus minutos
$('stats').addEventListener('pointerover', e => {
  const col = e.target.closest('.st-col'), tip = col?.closest('.st-sec')?.querySelector('.st-tip')
  if (col && tip) tip.textContent = col.dataset.tip
})
$('home-stats').addEventListener('click', () => navigate({ name: 'stats' }))

// ── Historial: lo que escuchaste (30 s o más, como en las estadísticas), por día ──
const HISTORY_CTX = { key: 'history:', title: 'Historial' }
let historyShown = 60   // escuchas que se pintan al abrir (con 300 de golpe tardaba); al bajar se agregan más
function historyDayName(ts) {
  const d = new Date(ts), today = new Date()
  const diff = Math.round((new Date(today.toDateString()) - new Date(d.toDateString())) / 864e5)
  if (diff === 0) return 'Hoy'
  if (diff === 1) return 'Ayer'
  const txt = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== today.getFullYear() && { year: 'numeric' }) })
  return txt.charAt(0).toUpperCase() + txt.slice(1)
}
function buildHistory() {
  const rows = []
  for (let i = listens.length - 1; i >= 0 && rows.length < historyShown; i--) {
    const [p, ts, secs] = listens[i]
    const song = songByPath.get(p)
    if (song && secs >= 30) rows.push({ song, ts })
  }
  const days = []
  for (const r of rows) {
    const name = historyDayName(r.ts)
    if (days[days.length - 1]?.name !== name) days.push({ name, rows: [] })
    days[days.length - 1].rows.push(r)
  }
  const hour = ts => new Date(ts).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })
  const img = src => `<div class="st-img">${src ? `<img src="${src}" alt="" loading="lazy">` : svg(I.note)}</div>`
  const more = rows.length === historyShown && listens.length > historyShown
  $('history').innerHTML = `<h1 class="st-title">Historial</h1>` + (days.length ? days.map((d, di) => `
    <section class="st-sec hist-day">
      <h2>${esc(d.name)}<small>${nSongs(d.rows.length)}</small></h2>
      ${d.rows.map((r, ri) => `<button class="st-row${r.song === currentSong ? ' playing' : ''}" data-day="${di}" data-i="${ri}">${img(r.song.cover)}
        <div class="st-txt"><b>${esc(r.song.title)}</b><span>${esc(r.song.artist || '')}</span></div><em>${hour(r.ts)}</em></button>`).join('')}
    </section>`).join('') + (more ? '<button class="chip hist-more" id="hist-more">Ver más</button>' : '')
    : '<p class="st-empty">Todavía no hay nada en tu historial. Cada canción se guarda aquí cuando la oyes 30 segundos.</p>')
  $('history')._days = days
  const moreBtn = $('hist-more')
  if (moreBtn) histObs.observe(moreBtn)
  else historyShown = Math.max(60, historyShown)
}
// Al llegar cerca del final se cargan más solas (sin tener que tocar "Ver más")
function historyMore() {
  const y = $('history-scroll').scrollTop
  historyShown += 120
  buildHistory()
  $('history-scroll').scrollTop = y
}
const histObs = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { histObs.disconnect(); historyMore() } }, { root: $('history-scroll'), rootMargin: '600px' })
$('history').addEventListener('click', e => {
  if (e.target.closest('#hist-more')) { historyMore(); return }
  const row = e.target.closest('[data-day]')
  if (!row) return
  const day = $('history')._days[+row.dataset.day]
  // Suena esa canción y después las que siguieron ese día, en el orden en que las oíste
  const list = day.rows.slice(0, +row.dataset.i + 1).reverse().map(r => r.song)
  playList(list, 0, HISTORY_CTX)
})
$('stats').addEventListener('click', e => { if (e.target.closest('#st-history')) navigate({ name: 'history' }) })
function fillHomeStats() {
  const d = statsData('week')
  $('home-stats').innerHTML = `<div class="sc-num"><b>${fmtMin(d.total)}</b><span>min esta semana</span></div>
    <div class="sc-txt">${d.topArtists[0] ? `Tu artista #1: <b>${esc(d.topArtists[0].name)}</b>` : 'Tus canciones, artistas y géneros'}<span>Ver tus estadísticas</span></div>`
}

// Qué tanto la escuchas últimamente (las escuchas viejas pesan menos)
function affinity(s) {
  const p = plays[s.path]
  return p ? p.n * Math.exp(-(Date.now() - p.last) / (21 * 864e5)) : 0
}

function weightedPick(items, weight) {
  const ws = items.map(weight)
  let r = Math.random() * ws.reduce((a, b) => a + b, 0)
  for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i] }
  return items[items.length - 1]
}

// ── DJ ────────────────────────────────────────────────────────────────────────
// Arma bloques de canciones según tus gustos, la hora y el día, y entre bloques
// habla. Con Gemini escribe lo que dice y entiende peticiones; sin Gemini usa
// frases armadas y palabras clave. La voz es Gemini (Laomedeia) o la de Windows.
const DJ_CTX = { key: 'dj:', title: 'DJ Nat' }
const dj = {
  on: false, ai: false, vibe: null, recent: [], played: new Set(), next: null, prep: null, alt: null, altPrep: null, sinceHello: 0,
  quietUntil: 0, prepWip: null, voiceWaiting: false,   // hasta cuándo no se graba nada en segundo plano (le acabas de escribir)
  sameVibe: 0, used: new Set(),   // bloques seguidos en la misma vibra / canciones ya puestas en la sesión
  log: [], thinking: false, speaking: false,
}
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

function timeBoost(id) {
  const d = new Date(), h = d.getHours(), wd = d.getDay()
  const night   = h >= 21 || h < 4
  const party   = (wd === 5 || wd === 6) && (h >= 19 || h < 4)
  const morning = h >= 6 && h < 12
  let b = 1
  if (night && ['m-triste', 'm-romance', 'm-chill'].includes(id)) b *= 1.6
  if (party && ['m-bailar', 'm-peda', 'reggaeton', 'cumbia'].includes(id)) b *= 1.8
  if (morning && ['m-feliz', 'm-energia', 'm-chill'].includes(id)) b *= 1.5
  return b
}

// Una vibra es un género, a veces combinado con un mood ("Corridos · Triste / Despecho").
// Los moods solos mezclan estilos que no pegan entre sí, por eso siempre van con un género.
// avoid: vibras que no se excluyen pero pesan mucho menos (p. ej. con la que arrancó la vez pasada)
// uniform: todos los géneros con la misma probabilidad (para arrancar el DJ)
function pickVibe(exclude = [], avoid = [], uniform = false) {
  const gg = getGenreGroups()
  // Tus gustos pesan poco (logaritmo a la mitad): si no, el género que más escuchas (cumbia)
  // salía en casi cada cambio de vibra
  const score = songs => { let a = 0; for (const s of songs) a += affinity(s); return 1 + 0.5 * Math.log1p(a) }
  // Se excluye por género: "merengue+m-bailar" también excluye "merengue" (si no, "cambiar
  // de vibra" podía pasar de merengue a merengue)
  const excludeGenres = exclude.map(k => k.split('+')[0])
  const st = styleGroups().list
  const genres = [...gg.genres, ...st.filter(x => !x.mood)].filter(g => g.songs.length >= 8 && !excludeGenres.includes(g.key))
  if (!genres.length) return null
  // (un estilo pesa un poco menos que un género: si no, salían muy seguido porque se enciman)
  const genre = uniform ? genres[Math.floor(Math.random() * genres.length)] : weightedPick(genres, g => score(g.songs) * timeBoost(g.key) *
    (dj.played.has(g.key) ? 0.05 : 1) * (avoid.includes(g.key) ? 0.2 : 1) * (g.style ? 0.7 : 1))
  const inGenre = new Set(genre.songs)
  const combos = [...gg.moods, ...st.filter(x => x.mood)].map(m => ({ m, songs: m.songs.filter(s => inGenre.has(s)) })).filter(c => c.songs.length >= 6)
  // Con mood la mitad de las veces, o casi siempre si la hora pide uno (noche → triste…)
  if (combos.length && Math.random() < 0.5 + 0.2 * Math.max(...combos.map(c => timeBoost(c.m.key) - 1))) {
    const c = weightedPick(combos, c => score(c.songs) * timeBoost(c.m.key))
    const key = `${genre.key}+${c.m.key}`
    if (!exclude.includes(key)) return { key, name: `${genre.name} · ${c.m.name}`, songs: c.songs, color: genre.color }
  }
  return genre
}

const forgotten = s => (likedPaths.has(s.path) || plays[s.path]?.n >= 3) && Date.now() - (plays[s.path]?.last || 0) > 30 * 864e5

// Género principal de una canción (el de más puntaje): una cumbia que también trae "vallenato"
// es cumbia, no vallenato
const mainGenre = s => (s.genres || []).find(id => !GENRE_BY_ID.get(id)?.mood)

// 5–6 canciones: lo que más te late de ese pool, alguna olvidada, máximo 2 por artista.
// genre: si la vibra es un género, las que son de otro género principal pesan poco, máximo
// 1 por bloque y nunca abren (si no, la cumbia que más escuchas abría casi cualquier vibra)
const keyPart = t => fold(t).replace(/[^a-z0-9ñ]/g, '')
const songKey = s => s._key || (s._key = keyPart(cleanTitle(s.title)) + '|' + keyPart(splitArtists(s.artist)[0] || ''))

// Lo que el DJ ya puso y cuándo (canción → fecha): lo de los últimos días casi no se repite
let djSeen = load('djSeen', {})
function markDjSeen(songs) {
  const now = Date.now(), limit = now - 14 * 864e5
  for (const s of songs) djSeen[songKey(s)] = now
  for (const p in djSeen) if (djSeen[p] < limit) delete djSeen[p]
  save('djSeen', djSeen)
}
function seenFactor(s) {
  const age = Date.now() - (djSeen[songKey(s)] || 0)
  return age < 3 * 864e5 ? 0.06 : age < 7 * 864e5 ? 0.35 : 1
}

function buildBlock(pool, n = 5, genre = null) {
  const t = Date.now() - 3 * 36e5
  const keyOf = p => { const x = songByPath.get(p); return x ? songKey(x) : p }
  const recent = new Set(playLog.filter(([, ts]) => ts > t).map(([p]) => keyOf(p)))
  const now = currentSong && songKey(currentSong)
  // Una sola copia de cada canción (la que más escuchas)
  const byKey = new Map()
  for (const x of pool) { const k = songKey(x), o = byKey.get(k); if (!o || affinity(x) > affinity(o)) byKey.set(k, x) }
  const uniq = [...byKey.values()]
  let cands = uniq.filter(x => songKey(x) !== now && !recent.has(songKey(x)))
  if (cands.length < n) cands = uniq.filter(x => songKey(x) !== now)
  const heard = new Set(Object.keys(plays).map(keyOf))
  const pure = s => !genre || mainGenre(s) === genre
  const enoughPure = cands.filter(pure).length >= n
  let mixed = 0
  const out = [], perArtist = new Map()
  // Si el pool es de pocos artistas (p. ej. "pon a Kevin Kaarl") se permiten más por artista
  const artists = new Set(cands.map(s => splitArtists(s.artist)[0] || ''))
  const cap = Math.max(2, Math.ceil(n / artists.size))
  // 1–2 por bloque que nunca has escuchado (o casi), para descubrir lo que tienes guardado
  const fresh = cands.filter(x => !heard.has(songKey(x)) && pure(x) && seenFactor(x) === 1)
  let wantFresh = Math.min(fresh.length, n >= 5 ? 2 : 1)
  while (out.length < n && cands.length) {
    const pickFresh = wantFresh > 0
    const from = pickFresh ? cands.filter(x => fresh.includes(x)) : cands
    if (!from.length) { wantFresh = 0; continue }
    // Tus gustos pesan menos que antes (con 2× salían siempre las mismas favoritas)
    const s = pickFresh ? from[Math.floor(Math.random() * from.length)]
      : weightedPick(from, x => (1 + Math.log1p(affinity(x)) + (likedPaths.has(x.path) ? 0.5 : 0) + (forgotten(x) ? 2 : 0)) *
        (pure(x) ? 1 : 0.25) * seenFactor(x))
    if (pickFresh) wantFresh--
    cands = cands.filter(x => x !== s)
    const a = splitArtists(s.artist)[0] || ''
    if ((perArtist.get(a) || 0) >= cap) continue
    if (!pure(s) && enoughPure && mixed++ >= 1) continue
    perArtist.set(a, (perArtist.get(a) || 0) + 1)
    out.push(s)
  }
  // Arranca con una conocida que sea de verdad de ese género
  out.sort((a, b) => (pure(b) - pure(a)) || affinity(b) - affinity(a))
  // y las demás en el orden en que mejor se mezclan (ritmo, tono, voces); las que falten de medir
  // se miden ya, para el siguiente bloque
  for (const s of out) if (!mixCacheSync(s)) mixInfo(s)
  return MixPlan.orderBlock(out, mixCacheSync, { keepFirst: true })
}

// Vibra para arrancar: un género al azar (todos igual de probables, no importa cuánto lo
// escuches), sin repetir los de los últimos 3 arranques
function startVibe() {
  const starts = load('djStarts', [])
  return pickVibe(starts, [], true) || pickVibe([], [], true)
}

// Lo más escuchado de la semana (y de hoy), para que Nat lo comente de vez en cuando.
// Los minutos son aproximados: duración de la canción × veces que la escuchaste
function weekStats() {
  const now = Date.now(), t = now - 7 * 864e5, today = new Date().setHours(0, 0, 0, 0)
  const byArtist = new Map(), artistMin = new Map(), bySong = new Map(), songToday = new Map(), byGenre = new Map()
  let minutes = 0
  const inc = (m, k, v = 1) => m.set(k, (m.get(k) || 0) + v)
  for (const [p, ts] of playLog) {
    if (ts < t) continue
    const s = songByPath.get(p)
    if (!s) continue
    const min = (s.duration || 180) / 60
    minutes += min
    const a = splitArtists(s.artist)[0]
    if (a) { inc(byArtist, a); inc(artistMin, a, min) }
    inc(bySong, s)
    if (ts >= today) inc(songToday, s)
    const g = mainGenre(s)
    if (g) inc(byGenre, g)
  }
  const top = m => [...m].sort((x, y) => y[1] - x[1])[0]
  const artist = top(byArtist)
  return { artist, artistMin: artist && Math.round(artistMin.get(artist[0])), song: top(bySong),
           songToday: top(songToday), genre: top(byGenre), minutes: Math.round(minutes) }
}

// Un dato al azar de lo que has escuchado; no repite el último que dijo
function personalFact() {
  const { artist, artistMin, song, songToday, genre, minutes } = weekStats()
  const name = s => `${cleanTitle(s.title)} de ${splitArtists(s.artist)[0]}`
  const facts = []
  if (artist?.[1] >= 3) facts.push(`esta semana escuchó ${artist[1]} veces a ${artist[0]}`)
  if (artistMin >= 15) facts.push(`esta semana lleva como ${artistMin} minutos escuchando a ${artist[0]}`)
  if (song?.[1] >= 3) facts.push(`la rola que más ha repetido esta semana es ${name(song[0])} (${song[1]} veces)`)
  if (songToday?.[1] >= 3) facts.push(`hoy ya repitió ${songToday[1]} veces ${name(songToday[0])}`)
  if (minutes >= 60) facts.push(`esta semana lleva como ${minutes >= 120 ? Math.round(minutes / 60) + ' horas' : minutes + ' minutos'} de música`)
  if (genre?.[1] >= 5) facts.push(`el género que más escuchó esta semana es ${GENRE_BY_ID.get(genre[0]).name}`)
  const last = load('djLastFact', '')
  const pool = facts.filter(f => f.replace(/\d+/g, '') !== last)
  const pick = (pool.length ? pool : facts)[Math.floor(Math.random() * (pool.length || facts.length))]
  if (pick) save('djLastFact', pick.replace(/\d+/g, ''))
  return pick || null
}

function weatherText() {
  const k = { lluvia: 'está lloviendo', calor: 'hace mucho calor', frio: 'hace frío' }[weather.kind] || 'clima normal'
  return `${k} en ${weather.city || 'su ciudad'}, ${weather.temp} °C`
}

function blockFacts(block) {
  const first = block.songs[0], p = plays[first.path]
  const old = block.songs.find(forgotten)
  return {
    vibra: block.vibe.name.replace(' · ', ' con mood '),
    primera_cancion: cleanTitle(first.title), primer_artista: splitArtists(first.artist)[0] || '',
    // Sólo si hay historial: sin él la IA cree que 0 = "nunca la has oído"
    veces_que_la_has_escuchado: p?.n >= 2 ? p.n : undefined,
    otros_artistas: [...new Set(block.songs.slice(1).map(s => splitArtists(s.artist)[0]).filter(Boolean))].slice(0, 3),
    continua_lo_que_escuchaba: block.vibe.fromRecent || undefined,
    cancion_que_no_escuchas_hace_mucho: old && old !== first ? `${cleanTitle(old.title)} de ${splitArtists(old.artist)[0]}` : null,
    // una que no tiene y Nat le encontró en internet (preséntala como hallazgo)
    descubrimiento_que_no_tiene: (d => d ? `${cleanTitle(d.title)} de ${splitArtists(d.artist)[0] || ''}` : undefined)(block.songs.find(x => x.discovery)),
  }
}

const DJ_SYSTEM =
  'Eres la voz que presenta la música en el reproductor personal del usuario, como una locutora de radio mexicana ' +
  'joven: cálida, carismática y con jerga mexicana natural, sin exagerar. ' +
  'Tu personalidad: divertida y un poco chismosa, le echas carrilla al usuario con cariño, tienes opiniones ' +
  'de la música (te emocionas con las rolas que te laten), haces referencias a la vida diaria en México ' +
  '(el tráfico, los tacos, la quincena, el calor, la desvelada), te ríes de ti misma y a veces eres coqueta ' +
  'pero respetuosa. Suenas a amiga, no a anuncio. ' +
  'Te llamas DJ Nat. Reglas: de 1 a 3 frases y máximo 32 palabras; platica como en la radio, no sólo anuncies la rola. Se escribe "rola" (con una sola ele). ' +
  'NO te presentes ni digas tu nombre (nada de "soy DJ Nat", "aquí tu…") salvo que la tarea lo pida. NO saludes ni digas la hora o el día, salvo que la tarea lo pida. Ve directo a la música. ' +
  'Usa sólo los datos que te dan; no inventes canciones, artistas ni datos. Sin emojis, comillas, asteriscos, ' +
  'listas ni acotaciones entre paréntesis. Háblale de tú. Varía tus frases: no empieces siempre igual. ' +
  'Si hablas de la hora del día (mañana, tarde, noche, madrugada), usa la de momento_del_dia; nunca otra.'

const DJ_TASK = {
  welcome: 'El usuario acaba de abrir la app. Salúdalo con el saludo y su nombre (si lo hay), preséntate ("soy DJ Nat"), si viene el clima coméntalo en pocas palabras, dile la hora ' +
           'tal cual viene en los datos (con números, ej. "son las 11:30 p. m."), y dile que empiezan con una playlist que ' +
           'le hiciste, mencionando la vibra y la primera rola. Si viene un dato personal, coméntalo de forma natural y ' +
           'con sus números (ej. "esta semana llevas 95 minutos con Bad Bunny"). Si es de madrugada, puedes comentarlo. Máximo 40 palabras.',
  welcome2: 'Ya lo saludaste hace un segundo: NO vuelvas a saludar ni a presentarte. Dile la hora tal cual viene en los ' +
            'datos (con números, ej. "son las 11:30 p. m.") y que empiezan con una playlist que le hiciste, mencionando la ' +
            'vibra y la primera rola. Si viene un dato personal, coméntalo de forma natural y con sus números ' +
            '(ej. "hoy ya repetiste 5 veces Gil"). Máximo 35 palabras.',
  intro:   'Es la primera canción de la sesión: un saludo muy corto (dos o tres palabras) y presenta el bloque.',
  next:    'Haz la transición al siguiente bloque como en la radio, sin saludar.',
  continue: 'Siguen con la misma vibra de antes: haz la transición dando a entender que continúan con ese mood o ' +
            'estilo, con tus propias palabras, sin saludar.',
  drift:   'Siguen con rolas parecidas a lo que venía sonando: haz la transición conectando con el estilo anterior, sin saludar.',
  switch:  'El usuario pidió cambiar de vibra. Confírmalo con buena onda y presenta el nuevo bloque, sin saludar.',
}

// Para que no diga siempre lo mismo: cada frase lleva un estilo distinto, un par de
// expresiones sugeridas al azar y las últimas frases que dijo (para no repetirlas)
const DJ_ANGLES = [
  'Échale porras al artista de la primera rola, como fan.',
  'Hazle una pregunta juguetona al usuario sobre la rola o su mood.',
  'Dilo con mucha energía, como si fuera el mejor momento de la noche en la radio.',
  'Dilo tranqui y cercana, como si platicaran en confianza.',
  'Haz una comparación chistosa o una exageración ligera sobre la vibra.',
  'Invítalo a hacer algo con la rola: cantarla, bailarla, subirle, cerrar los ojos…',
  'Conecta la vibra con un momento cotidiano (la chamba, el tráfico, la desvelada, la fiesta, el desamor).',
  'Haz un mini comentario de complicidad, como si ya conocieras sus gustos.',
  'Empieza directo con el nombre de la rola o del artista y luego un comentario.',
  'Usa un tono de locutora que anuncia algo especial: "atención", "ojo", "aguas"…',
  'Hazlo cortito y con punch: una sola frase.',
  'Ponle un toque de humor con un dicho o refrán mexicano: DICHO.',
  'Cuéntalo como chisme: "te tengo una"…',
  'Dilo como si la rola fuera un regalo que le tenías guardado.',
  'Haz como que la rola te encanta a ti también y por qué.',
  'Describe en pocas palabras cómo se siente la rola (el ritmo, la voz, la letra).',
  'Dale un consejo cortito relacionado con el mood (pa la tusa, pa la fiesta, pa relajarse).',
  'Hazlo con picardía y coqueteo ligero de locutora.',
  'Dilo como si estuvieras en vivo con mucha gente escuchando.',
  'Haz una predicción juguetona: "esta va a ser tu nueva favorita", "esta la vas a repetir"…',
  'Haz que suene a complicidad de desvelo o de fiesta según la hora.',
  'Menciona sólo al artista y deja que la rola hable, súper breve.',
  'Haz un brindis por la vibra o por el usuario.',
  'Dilo con dramatismo de telenovela, de forma chistosa.',
  'Relaciónalo con un plan: la peda, el gym, limpiar el cuarto, manejar, estudiar.',
  'Hazlo como reto: a ver si no la canta, a ver si aguanta sin bailar.',
]
// Cómo empezar la frase (lo que más se repetía era el inicio)
const DJ_OPENERS = ['con una exclamación', 'con una pregunta', 'con el nombre de la rola', 'con el nombre del artista',
  'hablando de la vibra', 'con una expresión mexicana', 'con un comentario sobre el momento del día', 'con algo chistoso',
  'con "oye"', 'con "atención"', 'con un "uff" o "uy"', 'directo con lo que sigue']
const DJ_SLANG = ['qué chido', 'está cañón', 'aguas', 'sale y vale', 'no manches', 'qué rico', 'está perrón',
  'neta', 'a darle', 'ándale', 'pura vida', 'bien bonito', 'de lujo', 'que no pare', 'súbele', 'qué tal eh',
  'a lo que vinimos', 'ni modo', 'chulada', 'qué belleza', 'ahí te va', 'pa que te acuerdes', 'agárrate',
  'esto pega', 'bien sabrosón', 'para el alma', 'sin miedo', 'arre', 'échale', 'pura calidad',
  'qué joyita', 'me encanta', 'puro sentimiento', 'pa llorar bonito', 'con todo el power', 'ufff', 'qué temazo',
  'esta sí', 'te va a gustar', 'pa los compas', 'ni cómo ayudarte', 'de las buenas', 'sin pena', 'bien recio',
  'a todo volumen', 'pa la banda', 'está de poca', 'qué onda con esta', 'joya', 'qué viaje', 'bien prendido',
  'pa que se te quite lo aguado', 'como debe ser', 'directo al corazón', 'qué rolón']
const DJ_DICHOS = ['al mal tiempo, buena cara', 'el que es perico donde quiera es verde', 'no hay mal que por bien no venga',
  'más vale tarde que nunca', 'a darle que es mole de olla', 'de lengua me como un taco', 'el que madruga, Dios lo ayuda',
  'echando a perder se aprende', 'hierba mala nunca muere', 'ojos que no ven, corazón que no siente',
  'a falta de pan, tortillas', 'más vale paso que dure y no trote que canse', 'el que no arriesga no gana',
  'genio y figura hasta la sepultura', 'como anillo al dedo', 'no hay quinto malo', 'cada quien su mole',
  'agua que no has de beber, déjala correr', 'el amor y el interés se fueron al campo un día', 'eso es harina de otro costal',
  'quien canta su mal espanta', 'más vale maña que fuerza', 'del plato a la boca se cae la sopa',
  'a buen entendedor, pocas palabras', 'donde comen dos comen tres', 'no por mucho madrugar amanece más temprano',
  'el que es buen gallo donde quiera canta', 'a otro perro con ese hueso', 'ni tanto que queme al santo ni tanto que no lo alumbre',
  'después de la tormenta viene la calma']
const DJ_BANNED = 'camarón que se duerme (ni ningún otro dicho que no te den), ¿a poco no se antoja?, ¿a poco no?, ¿a poco no está buenísima?, se antoja, bien a gusto, ' +
  'la neta se va a poner buena, la neta te va a encantar, va que va, arrancamos con, cambiamos de vibra, ' +
  'esta rola de X llamada Y, de hace rato, empezar con "Va", empezar con el nombre del usuario'
let djLines = load('djLines', [])
let djAngleLog = []
function djVariety() {
  const free = DJ_ANGLES.filter(a => !djAngleLog.includes(a))
  const angle = free[Math.floor(Math.random() * free.length)]
    .replace('DICHO', '"' + DJ_DICHOS[Math.floor(Math.random() * DJ_DICHOS.length)] + '"')
  djAngleLog = [angle.replace(/: ".*"\.$/, ': DICHO.'), ...djAngleLog].slice(0, 5)
  const slang = [...DJ_SLANG].sort(() => Math.random() - 0.5).slice(0, 2)
  const opener = DJ_OPENERS[Math.floor(Math.random() * DJ_OPENERS.length)]
  return `\nEstilo de esta vez: ${angle} Empieza ${opener}. Si te late, usa alguna de estas expresiones: ${slang.join(', ')}. ` +
    `Prohibido usar: ${DJ_BANNED}.` +
    (djLines.length ? `\nFrases que ya dijiste (NO repitas sus inicios, cierres ni muletillas; que suene distinta): ${djLines.slice(0, 8).join(' | ')}` : '')
}
function rememberLine(line) {
  djLines = [line, ...djLines].slice(0, 12)
  save('djLines', djLines)
}

const DJ_TEMPLATES = {
  welcome2: ['Son las {hora}. Empecemos con una playlist que te hice: {vibra}, y abre {artista}.'],
  welcome: [
    '{saludo}{nombre}. Soy DJ Nat y son las {hora}. Empecemos con una playlist que te hice: {vibra}, y abre {artista}.',
  ],
  intro: [
    '¡Qué onda! Hoy el ambiente huele a {vibra}, y abre {artista}.',
    'Hoy toca {vibra}. Para empezar, {cancion} de {artista}.',
    '¡Atención! {artista} abre esta selección de {vibra}.',
    'Ya estamos al aire con {vibra}. Primero, {cancion}.',
  ],
  next: [
    'Ahora le toca a {vibra}. Abre {artista}, súbele.',
    'Lo que sigue es {vibra}, y {artista} viene con {cancion}.',
    'Ahí te va un bloque de {vibra}. {artista} pone el ambiente.',
    '¿Listo? Ahora va {vibra} con {cancion} de {artista}.',
    'Oye, esto pega: {cancion} de {artista}, puro {vibra}.',
    'Uff, viene {artista} con {cancion}. Que no pare el {vibra}.',
  ],
  switch: [
    '¡Sale! Otro rollo: {vibra}. Va {artista}.',
    'Cambio de aires: {vibra}, con {cancion} de {artista}.',
    'Lo que pidas. Ahora suena {vibra}, empezando por {artista}.',
    '¡Uy, buena elección! {vibra} con {cancion}.',
  ],
}

function templateLine(kind, f) {
  const list = DJ_TEMPLATES[kind] || DJ_TEMPLATES.next
  return list[Math.floor(Math.random() * list.length)]
    .replace('{vibra}', f.vibra.toLowerCase()).replace('{artista}', f.primer_artista)
    .replace('{cancion}', f.primera_cancion).replace('{dia}', f.dia)
    .replace('{saludo}', f.saludo || '¡Hola').replace('{nombre}', f.nombre ? `, ${f.nombre}` : '').replace('{hora}', f.hora || '')
}

// Lo que escribe la IA antes de pasarlo a voz: sin acotaciones entre paréntesis (la voz las
// leería), comillas ni asteriscos, "rola" bien escrito
function cleanLine(t) {
  return String(t).replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ')
    // La muletilla que ya cansaba, por si se le escapa
    .replace(/\s*¿?\s*a poco no se (te )?antoja\s*\??/gi, '').replace(/\s{2,}/g, ' ').replace(/[*"“”]/g, '').replace(/\brollas?\b/gi, m => m.replace(/ll/i, 'l')).trim()
}

const clockText = t => new Date(t).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true })

// urgent: alguien está esperando (no se prepara con calma): si Google tarda, frase armada
async function djLine(kind, block, { noTime = false, urgent = false } = {}) {
  const f = blockFacts(block)
  const ph = partOfDay(new Date(Date.now() + (block.ahead || 0)).getHours())
  f.momento_del_dia = ph === 'manana' ? 'mañana' : ph
  if (kind === 'welcome' || kind === 'welcome2') {
    // Sólo en la bienvenida: saludo según la hora, nombre y hora exacta
    const d = new Date(), h = d.getHours()
    // De 12 a 6 am no es "buenas noches": es madrugada
    f.saludo = h < 6 ? 'Qué onda' : h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
    f.momento = partOfDay(h) === 'manana' ? 'mañana' : partOfDay(h)
    f.nombre = userName || undefined
    f.hora = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true })
    f.dia = DAYS[d.getDay()]
    if (weather?.kind) f.clima = weatherText()   // sólo si llueve, hace calor o frío
    const fact = Math.random() < 0.5 && personalFact()
    if (fact) f.dato_personal = fact
    block.timed = Date.now()
  }
  // Cada 3 bloques (contando desde el saludo) dice tu nombre y la hora, como en la radio
  let task = DJ_TASK[kind] || DJ_TASK.next
  const transition = ['next', 'switch', 'continue', 'drift'].includes(kind)
  if (transition && dj.sinceHello >= 2 && !noTime) {
    f.nombre = userName || undefined
    // ahead: se prepara unos segundos antes de que acabe la canción; la hora es la de cuando hable
    f.hora = block.hora = clockText(Date.now() + (block.ahead || 0))
    const where = ['a la mitad de la frase', 'al final', 'al principio pero sin empezar con su nombre', 'como comentario al pasar'][Math.floor(Math.random() * 4)]
    task += ` Esta vez dile su nombre (si lo hay) y la hora tal cual viene en los datos (con números), ${where}.`
    block.timed = Date.now()
  } else if (transition) {
    // De vez en cuando, algo personal o el día, para que no suene siempre igual
    // Su nombre también entre bloques (no sólo cuando toca la hora)
    if (userName && Math.random() < 0.45) {
      f.nombre = userName
      task += ' Dile su nombre de forma natural.'
    }
    const roll = Math.random(), fact = roll < 0.3 && personalFact()
    if (fact) {
      f.dato_personal = fact
      task += ' Menciona el dato personal con tus propias palabras.'
    } else if (roll >= 0.3 && roll < 0.5) {
      f.dia = DAYS[new Date().getDay()]
      task += ' Menciona el día con tus propias palabras.'
    } else if (roll >= 0.5 && roll < 0.65 && weather?.kind) {
      f.clima = weatherText()
      task += ' Comenta el clima con tus propias palabras.'
    }
  }
  if (dj.ai) {
    const r = await api.djThink(DJ_SYSTEM, `${task}\nDatos: ${JSON.stringify(f)}${djVariety()}`, undefined, urgent)
    if (r.ok) { const line = cleanLine(r.ok); rememberLine(line); return line }
  }
  return templateLine(kind, f)
}

// Texto → archivo de voz para frases que se preparan con calma (el siguiente bloque):
// Laomedeia (Gemini) generada completa y verificada; si no sale bien, Dalia (Edge, sin
// límite). Sin internet, la voz de Windows. Cuando alguien espera se usa speakLive().
async function djVoice(text) {
  if (dj.ai) {
    const r = await api.djSay(text, 'gemini')
    if (r.ok) return r.ok
  }
  const r = await api.djSay(text, 'dalia')
  return r.ok || null
}

// Mientras el DJ habla la música baja; al terminar sube poco a poco
const musicLevel = () => (muted ? 0 : volume) * VOL_BOOST
function duck(on) {
  const g = gainNode.gain, now = audioCtx.currentTime
  g.cancelScheduledValues(now)
  g.setValueAtTime(g.value, now)
  g.setTargetAtTime(on ? musicLevel() * 0.2 : musicLevel(), now, on ? 0.25 : 0.7)
}

const djAudio = $('dj-voice')
// onNearEnd: se llama cuando a la voz le falta ~1.5 s (ahí entra la música nueva)
let speakAbort = null   // calla lo que Nat esté diciendo (archivo o voz del celular)
function speak(text, file, onNearEnd, { keepDuck = false } = {}) {
  return new Promise(resolve => {
    let done = false, near = false
    const my = ++voiceSeq
    const nearEnd = () => { if (!near) { near = true; onNearEnd?.() } }
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(guard)
      djAudio.ontimeupdate = null
      nearEnd()
      if (my === voiceSeq) {
        dj.speaking = false
        if (!keepDuck) duck(false)
      }
      renderDjPanel()
      resolve()
    }
    const guard = setTimeout(finish, 45000)
    speakAbort = () => { djAudio.pause(); if ('speechSynthesis' in window) speechSynthesis.cancel(); finish() }
    dj.speaking = true
    duck(true)
    if (audioCtx.state === 'suspended') audioCtx.resume()
    djSay(text)   // el texto aparece cuando empieza a hablar, no antes
    if (file) {
      djAudio.src = toFileUrl(file)
      djAudio.onended = djAudio.onerror = finish
      djAudio.ontimeupdate = () => { if (djAudio.duration - djAudio.currentTime <= 1.5) nearEnd() }
      djAudio.play().catch(finish)
    } else if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'es-MX'
      u.voice = speechSynthesis.getVoices().find(v => v.lang === 'es-MX') || null
      u.rate = 1.05
      u.onend = u.onerror = finish
      speechSynthesis.speak(u)
    } else {
      finish()
    }
  })
}

// ── Voz en vivo: los pedazos de PCM (16 bits, 24 kHz) se encolan en Web Audio en cuanto
// llegan, así Nat empieza a hablar ~2 s después en lugar de esperar todo el audio.
const voiceOut = audioCtx.createGain()   // la voz no pasa por el volumen/analizador de la música
voiceOut.connect(audioCtx.destination)
const voiceAnalyser = audioCtx.createAnalyser()
voiceAnalyser.fftSize = 1024
voiceOut.connect(voiceAnalyser)
audioCtx.createMediaElementSource(djAudio).connect(voiceOut)
const voiceStreams = new Map()
let streamSeq = 0
let activeStream = null
// Turno de habla del DJ: al iniciar, pedirle algo o pasar a otro bloque se toma un turno nuevo y lo
// del turno anterior ya no suena ni pone su playlist (antes, si le escribías mientras preparaba lo
// del arranque, hablaban los dos: tu respuesta salía con la voz del celular, luego llegaba la frase
// vieja y se quedaba trabado en "A continuación")
let djTurn = 0
// La última voz que empezó es la que, al terminar, quita "hablando" y sube la música
let voiceSeq = 0
api.onDjChunk((id, b64) => voiceStreams.get(id)?.(b64))

// Segundos de audio que se juntan antes de que Nat empiece a hablar: 0.8 normal, más si en las
// últimas frases hubo cortes (internet lento)
function voiceCushion() {
  let log = []
  try { log = JSON.parse(localStorage.getItem('dj-voice-log') || '[]').slice(-6) } catch {}
  const bad = log.filter(e => e.cuts > 0).length
  return bad >= 3 ? 1.8 : bad >= 1 ? 1.2 : 0.8
}
function streamVoice(id, { onFirst, onNearEnd, after }) {
  let next = 0, playing = 0, ended = false, near = false, resolveDone, cancelled = false
  let cuts = 0, maxGap = 0, t0 = 0   // cortes: un pedazo llegó cuando ya se había acabado lo anterior
  let gateOpen = !after
  const sources = [], pending = []
  // Colchón: se junta algo de audio antes de empezar (y otra vez si se acaba a media frase), para que
  // la voz no se corte cuando los pedazos llegan disparejos (datos, VPN). Si en las últimas frases
  // hubo cortes, se junta más
  const need0 = voiceCushion()
  let hold = [], holdSecs = 0, holdTimer = null, need = need0
  const done = new Promise(r => { resolveDone = r })
  const check = () => {
    if (!gateOpen) return
    if (ended && hold.length) flush()
    if (ended && !near && next - audioCtx.currentTime <= 1.5) { near = true; onNearEnd?.() }
    if (ended && playing === 0) resolveDone()
  }
  const timer = setInterval(check, 100)
  const play = (buf, at) => {
    const src = audioCtx.createBufferSource()
    src.buffer = buf
    src.connect(voiceOut)
    src.start(at)
    next = at + buf.duration
    playing++
    sources.push(src)
    src.onended = () => { playing--; check() }
  }
  // lo juntado suena seguido
  const flush = () => {
    clearTimeout(holdTimer); holdTimer = null
    if (!hold.length || cancelled) return
    if (!next) { if (audioCtx.state === 'suspended') audioCtx.resume(); t0 = Date.now(); onFirst?.() }
    let at = Math.max(next, audioCtx.currentTime + 0.05)
    for (const b of hold.splice(0)) { play(b, at); at = next }
    holdSecs = 0
  }
  const schedule = b64 => {
    const bin = atob(b64), n = bin.length >> 1
    if (!n) return
    const buf = audioCtx.createBuffer(1, n, 24000), ch = buf.getChannelData(0)
    for (let i = 0; i < n; i++) {
      let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)
      if (v >= 32768) v -= 65536
      ch[i] = v / 32768
    }
    const now = audioCtx.currentTime
    // sonando y con audio por delante: sigue de corrido
    if (next && now < next - 0.03 && !hold.length) { play(buf, next); return }
    // se acabó lo de antes antes de que llegara esto: un corte; se junta otro poco antes de seguir
    if (next && !hold.length && now >= next - 0.03) {
      cuts++; maxGap = Math.max(maxGap, now - next)
      need = Math.min(2.5, need0 + 0.5 * cuts)
    }
    hold.push(buf); holdSecs += buf.duration
    if (holdSecs >= need) flush()
    // tampoco esperar de más: si en 1.5 s no se juntó, suena lo que haya
    else if (!holdTimer) holdTimer = setTimeout(flush, 1500)
  }
  // after: lo que está sonando antes (el saludo grabado); mientras, los pedazos se guardan
  if (after) after.then(() => { if (cancelled) return; gateOpen = true; for (const b of pending.splice(0)) schedule(b); check() })
  // (ya cancelada no suena nada: si la voz de Google llegaba tarde, sonaba encima de la de respaldo
  // y se oían dos frases a la vez, brincando de una a otra)
  const feed = b64 => { if (cancelled) return; dj.voiceWaiting = true; gateOpen ? schedule(b64) : pending.push(b64) }
  if (id != null) voiceStreams.set(id, feed)
  const stop = () => { clearInterval(timer); clearTimeout(holdTimer); if (id != null) voiceStreams.delete(id) }
  return {
    feed,
    started: () => next > 0 || pending.length > 0 || hold.length > 0,
    end: () => { ended = true; flush(); check(); return done.finally(() => { stop(); if (next) api.djVoiceLog?.({ cuts, maxGap: Math.round(maxGap * 1000), secs: Math.round((Date.now() - t0) / 100) / 10 }) }) },
    ids: [],
    cancel() { cancelled = true; pending.length = 0; for (const s of sources) try { s.stop() } catch {} ; for (const id of this.ids) api.djCancel?.(id); stop(); resolveDone() },
  }
}

// Dice `text` al instante con la voz de Nat (en vivo). Dalia se genera en paralelo: si Google
// no manda audio, entra ella sin otra espera. Sin Gemini, directo a la voz de respaldo.
async function speakLive(text, onNearEnd, after, turn = djTurn) {
  if (!dj.ai) { const file = await djVoice(text); await after; if (turn !== djTurn) return; return speak(text, file, onNearEnd) }
  const dalia = api.djSay(text, 'dalia')
  let near = false
  const nearEnd = () => { if (!near) { near = true; onNearEnd?.() } }
  let my = 0
  const player = streamVoice(null, {
    onFirst: () => {
      my = ++voiceSeq; dj.thinking = false; dj.speaking = true; duck(true); djSay(text)
      // cuánto tardó en contestar lo que le pediste: pensar, buscar, voz (para revisar si se atora)
      if (dj.askT) {
        const a = dj.askT; dj.askT = null
        try {
          const log = JSON.parse(localStorage.getItem('dj-ask-log') || '[]')
          log.push({ at: a.t0, think: a.think, search: a.search, ready: a.ready, voice: Date.now() - a.t0, net: navigator.connection?.effectiveType })
          localStorage.setItem('dj-ask-log', JSON.stringify(log.slice(-50)))
        } catch {}
      }
    },
    onNearEnd: nearEnd,
    after,
  })
  if (turn !== djTurn) { player.cancel(); return }
  activeStream?.cancel()   // (lo que estuviera sonando de antes se calla)
  activeStream = player
  const t0 = Date.now()
  // Google a veces manda el texto pero no el audio: se intenta otra vez (con dos intentos a la
  // vez) hasta ~12 s; si no, Dalia (o la voz del celular), que ya está lista
  // tope real de 12 s para que empiece a hablar (antes sólo se revisaba entre intentos y uno atorado
  // duraba hasta 45 s)
  let r
  const deadline = ms => new Promise(res => setTimeout(() => res({ error: 'tardó' }), ms))
  let rv
  do { rv = raceVoice(text, player); r = await Promise.race([rv, deadline(Math.max(500, 12000 - (Date.now() - t0)))]) }
  while (activeStream === player && !player.started() && r.error && !r.partial &&
         r.error !== 'invalid-key' && r.error !== 'tardó' && Date.now() - t0 < 12000)
  // empezó a hablar justo al llegar al tope: se espera a que Google termine de mandar la frase
  if (r.error === 'tardó' && player.started()) r = await rv
  if (activeStream !== player) return   // se detuvo el DJ mientras hablaba
  activeStream = null
  if (player.started()) {
    await player.end()
    nearEnd()
    if (my === voiceSeq) { dj.speaking = false; duck(false) }
    renderDjPanel()
    return
  }
  player.cancel()
  // No sonó nada: estaba en caché (archivo) o Google no mandó audio (Dalia ya está lista)
  const file = r.ok?.file || (await dalia).ok || null
  await after
  if (turn !== djTurn) return
  dj.thinking = false
  return speak(text, file, onNearEnd)
}

// Dos intentos de voz a la vez: si en 2 s el primero no manda audio (o falla antes), sale otro, y
// el primero que mande audio es el que suena (el otro se cancela). Igual que con el texto.
function raceVoice(text, player) {
  return new Promise(resolve => {
    const ids = []
    let winner = null, pending = 0, hedged = false, last = null
    const launch = () => {
      const id = ++streamSeq
      ids.push(id)
      player.ids?.push(id)
      pending++
      voiceStreams.set(id, b64 => {
        if (winner == null) { winner = id; for (const o of ids) if (o !== id) api.djCancel?.(o) }
        if (winner === id) player.feed(b64)
      })
      api.djSayNow(text, id).then(r => {
        voiceStreams.delete(id)
        pending--
        if (winner === id || r.ok?.file || r.error === 'invalid-key') { clearTimeout(t); resolve(r); return }
        if (winner != null) return   // perdió la carrera: se espera al que sí está sonando
        last = r
        if (!hedged && activeStream === player) { hedged = true; clearTimeout(t); launch() }
        else if (!pending) { clearTimeout(t); resolve(last) }
      })
    }
    launch()
    const t = setTimeout(() => {
      if (winner == null && !hedged && activeStream === player) { hedged = true; launch() }
    }, 2000)
  })
}

function djSay(text) { dj.log.push({ who: 'dj', text }); dj.log = dj.log.slice(-30); api.djChatLog('Nat', text); renderDjPanel() }

// Pone un bloque como en la radio: primero habla Nat (lo que ya sonaba sigue mientras
// prepara qué decir) y cuando está por terminar entra la primera canción desde abajo.
// after: algo que está sonando antes (el saludo grabado); la frase entra al terminar
async function djPlay(block, prepared, after) {
  const turn = ++djTurn
  dj.on = true
  dj.sameVibe = dj.vibe?.key === block.vibe.key ? dj.sameVibe + 1 : 0
  for (const s of block.songs) dj.used.add(songKey(s))
  markDjSeen(block.songs)
  dj.vibe = block.vibe
  dj.recent = [block.vibe.key, ...dj.recent.filter(k => k !== block.vibe.key)].slice(0, 3)
  // Géneros que ya sonaron en la sesión (dj.recent guarda "cumbia+m-bailar", que nunca
  // coincidía con "cumbia", y por eso la cumbia regresaba seguido)
  if (!block.vibe.key.startsWith('sim:')) dj.played.add(block.vibe.key.split('+')[0])
  dj.sinceHello = block.timed ? 0 : dj.sinceHello + 1
  dj.next = null
  dj.prepWip = null
  const ready = prepared && 'file' in prepared
  dj.thinking = !ready
  renderDjPanel()
  const line = prepared?.line ?? await djLine(block.kind, block, { urgent: true })
  if (turn !== djTurn) return   // mientras pensaba le pediste otra cosa: eso manda
  if (block.timed) dj.sinceHello = 0
  if (!dj.on) { dj.thinking = false; renderDjPanel(); return }
  let started = false
  const startMusic = () => {
    if (started || !dj.on) return
    started = true
    playList(block.songs, 0, DJ_CTX)   // entra bajita (la voz la tiene agachada) y sube al terminar
  }
  // Preparada (siguiente bloque): suena de inmediato. Si no, en vivo.
  if (ready) { await after; if (turn !== djTurn) return; dj.thinking = false; await speak(line, prepared.file, startMusic) }
  else await speakLive(line, startMusic, after, turn)
  if (turn !== djTurn) return
  startMusic()
  setTimeout(() => { if (dj.on && playContext === DJ_CTX) djPrepare(blockLeftMs()) }, 40000)
  prepareAlt()
}

// ── Nat con internet: en cada bloque 1–2 canciones que no tienes, parecidas (las "relacionadas" de
// YouTube Music de canciones del bloque). Nunca abren el bloque; máx. 5 s (si no, sólo lo tuyo)
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('tardó')), ms))])
// Canciones nuevas parecidas a `s`: las que Last.fm dice que la gente escucha junto con ella, buscadas
// en YouTube Music como canciones. (Antes eran las "relacionadas" del video de YouTube, que traen de
// todo: el DJ llegó a meter "8 Minutes of Rowan Atkinson" en un bloque de electrónica.) Sin Last.fm,
// sólo relacionadas de artistas que ya tienes y que duren como canción.
async function netRelatedOf(s) {
  const q = lfm.ready ? lookupOf(s) : null
  const sim = q ? await api.lastfmSimilar(q).catch(() => null) : null
  const cands = (sim?.tracks || []).filter(([a, t]) => a && t && !findSong(t, a)).slice(0, 15)
  if (cands.length) {
    const pick = []
    while (pick.length < 3 && cands.length) pick.push(cands.splice(Math.floor(Math.random() * cands.length), 1)[0])
    const found = await Promise.all(pick.map(([a, t]) => api.netSearch(`${a} ${t}`).then(res => {
      const hit = Online.rankResults(res, `${a} ${t}`)[0]
      return hit && splitArtists(hit.artist).some(x => fold(x) === fold(a) || fold(x).includes(fold(a))) && isSongLike(hit) ? hit : null
    }).catch(() => null)))
    return found.filter(Boolean)
  }
  const seed = s.online ? s : (await api.netSearch(`${splitArtists(s.artist)[0] || ''} ${cleanTitle(s.title)}`))[0]
  if (!seed) return []
  const mine = new Set(allSongs.flatMap(x => splitArtists(x.artist)).map(fold))
  return (await api.netRelated(seed.id)).filter(x => isSongLike(x) && splitArtists(x.artist).some(a => mine.has(fold(a))))
}
// que dure como canción y no sea karaoke, letra, 8D…
const isSongLike = x => (!x.duration || (x.duration >= 90 && x.duration <= 480)) && !Online.isJunk(x.title)
// Si no llegan a tiempo (cada búsqueda tarda ~3 s, más con VPN), el bloque arranca con lo tuyo y
// las de internet se meten a la fila en cuanto llegan (antes, al cambiar vibra casi nunca entraban)
async function addDiscoveries(block, ms = 5000) {
  if (!block || !api.netRelated || block.songs.length < 3) return block
  const pickFrom = found => {
    const inBlock = new Set(block.songs.map(songKey))
    const fresh = Online.dedupe(found.flat(), allSongs, songKey)
      .filter(s => !Online.isJunk(s.title) && !dj.used.has(songKey(s)) && !inBlock.has(songKey(s)))
    const n = Math.min(fresh.length, Math.random() < 0.5 ? 1 : 2), out = []
    for (let i = 0; i < n; i++) out.push({ ...fresh.splice(Math.floor(Math.random() * Math.min(5, fresh.length)), 1)[0], discovery: true })
    return out
  }
  const search = Promise.all(block.songs.slice(1, 3).map(s => netRelatedOf(s).catch(() => [])))
  try {
    const found = await withTimeout(search, ms)
    for (const d of pickFrom(found)) block.songs.splice(1 + Math.floor(Math.random() * Math.min(3, block.songs.length - 1)) + 1, 0, d)
  } catch {
    // tarde: a la fila del bloque cuando lleguen (si sigue sonando ese bloque)
    withTimeout(search, 20000).then(found => {
      if (!dj.on) return
      const playing = playContext === DJ_CTX && block.songs.some(s => filtered.includes(s))
      if (!playing) {   // el bloque todavía no suena (preparado de antemano): van en el bloque
        for (const d of pickFrom(found)) block.songs.splice(2 + Math.floor(Math.random() * Math.max(1, block.songs.length - 2)), 0, d)
        return
      }
      if (shuffle) return
      for (const d of pickFrom(found)) {
        dj.used.add(songKey(d))
        const left = filtered.length - currentIdx - 1
        if (left < 2) break   // ya casi se acaba el bloque
        filtered.splice(currentIdx + 2 + Math.floor(Math.random() * Math.min(2, left - 1)), 0, d)
      }
      if (rightMode === 'queue') renderQueue()
      else if (rightMode === 'np') renderNpNext()
    }).catch(() => {})
  }
  return block
}

function startBlock(kind) {
  const vibe = startVibe()
  return vibe && { kind, vibe, songs: buildBlock(vibe.songs, 5, vibeGenre(vibe.key)) }
}

// Siguiente bloque: sigue con la misma vibra (hasta 2 bloques o hasta que se acaben sus
// canciones) y luego pasa a rolas que suenan parecido a la última. Cambiar de género es
// cosa de "Cambiar vibra".
async function continueBlock() { const b = await continueBlockBase(); return b ? addDiscoveries(b) : netMixBlock('next') }

// Con poca música (no alcanza para una vibra de un solo género) Nat no se queda esperando: arma
// "Tu mezcla" con lo que tienes y rolas parecidas de internet; sin nada tuyo, lo que suena ahorita
async function netMixBlock(kind) {
  const own = allSongs.filter(s => !dj.used.has(songKey(s)))
  const top = [...allSongs].sort((a, b) => affinity(b) - affinity(a)).slice(0, 8)
  const seeds = top.sort(() => Math.random() - 0.5).slice(0, 3)
  let net = []
  if (api.netRelated && seeds.length) {
    const found = await Promise.all(seeds.map(s => withTimeout(netRelatedOf(s), 8000).catch(() => [])))
    net = Online.dedupe(found.flat(), allSongs, songKey).filter(s => isSongLike(s) && !dj.used.has(songKey(s)))
  }
  if (own.length + net.length < 5 && api.netSearch) {
    const q = seeds[0] ? splitArtists(seeds[0].artist)[0] || 'éxitos del momento' : 'éxitos del momento'
    const res = await withTimeout(api.netSearch(q), 8000).catch(() => [])
    net.push(...Online.dedupe(res, [...allSongs, ...net], songKey).filter(s => isSongLike(s) && !dj.used.has(songKey(s))))
  }
  const pool = [...own, ...net]
  if (!pool.length) return null
  return { kind, vibe: { key: 'mix', name: 'Tu mezcla', songs: pool }, songs: buildBlock(pool, 6) }
}
async function continueBlockBase() {
  const v = dj.vibe
  if (v?.songs && dj.sameVibe < 1) {
    const pool = v.songs.filter(s => !dj.used.has(songKey(s)))
    if (pool.length >= 5) return { kind: 'continue', vibe: v, songs: buildBlock(pool, 5, vibeGenre(v.key)) }
  }
  const seed = currentSong
  if (seed) {
    const sim = (await similarSongs(seed)).filter(s => !dj.used.has(songKey(s)))
    if (sim.length >= 5) {
      const g = (seed.genres || []).map(id => GENRE_BY_ID.get(id)).find(x => x && !x.mood)
      const vibe = { key: 'sim:' + seed.path, name: g ? `${g.name} y parecidas` : 'Rolas parecidas', songs: sim }
      return { kind: 'drift', vibe, songs: buildBlock(sim) }
    }
  }
  return newBlock('next', v ? [v.key] : [])
}

function newBlock(kind, exclude = []) {
  const vibe = pickVibe(exclude)
  return vibe && { kind, vibe, songs: buildBlock(vibe.songs, 5, vibeGenre(vibe.key)) }
}

let userName    = load('userName', '')

// La primera vez que lo inicias en cada sesión te saluda (hora, tu nombre); luego ya no
let welcomed = false
async function djStart() {
  const turn0 = djTurn   // si mientras arranca le pides algo, lo tuyo manda
  dj.recent = []
  dj.played = new Set()
  dj.used = new Set()
  const kind = welcomed ? 'intro' : 'welcome'
  welcomed = true
  const ready = kind === 'welcome' && welcomeReady && Date.now() - welcomeReady.at < 2 * 60 * 1000 ? welcomeReady : null
  welcomeReady = null
  // Si el saludo completo no alcanzó a grabarse, suena al instante uno de los guardados y lo
  // demás (la hora y la playlist) se prepara en vivo mientras lo dice
  const greet = kind === 'welcome' && !ready ? await cachedGreeting() : null
  if (!ready && !greet) { dj.thinking = true; renderDjPanel() }   // se ve al instante que ya va
  const first = startBlock(greet ? 'welcome2' : kind)
  const block = ready?.block || (first ? await addDiscoveries(first) : await netMixBlock(greet ? 'welcome2' : kind))
  if (!block) {
    dj.thinking = false
    djSay('No encontré música para arrancar. Revisa tu internet y dale otra vez.')
    notify('DJ Nat no pudo arrancar', 'No hay canciones tuyas y no hubo respuesta de internet.', 'err')
    return
  }
  const g0 = block.vibe.key.split('+')[0]
  save('djStarts', [g0, ...load('djStarts', []).filter(k => k !== g0)].slice(0, 3))
  if (djTurn !== turn0) return
  if (rightMode !== 'dj') setRight('dj')
  const after = greet ? speak(greet.text, greet.file) : undefined
  await djPlay(block, ready && { line: ready.line, file: ready.file }, after)
}

// ── Saludos ya grabados ───────────────────────────────────────────────────────
// Se graban con calma (y revisados) mientras usas la app y se guardan para siempre, así al
// iniciar a DJ Nat siempre hay uno listo para sonar al instante, aunque acabes de abrir la app.
const GREETINGS = {
  madrugada: [
    '¡Qué onda, {n}! Aquí DJ Nat, desvelándome contigo.',
    '¡Ey, {n}! Soy DJ Nat, ¿otra vez de desvelo en plena madrugada?',
    '¡Hey, {n}! DJ Nat en la madrugada, aquí seguimos al pie del cañón.',
    '¡{n}! Aquí DJ Nat, pa la desvelada no hay nada como buena música.',
    '¡Qué onda, {n}! DJ Nat al habla, ya de madrugada y seguimos con todo.',
    '¡Qué onda, {n}! Aquí DJ Nat, los demás ya duermen pero nosotros no.',
    '¡Qué onda, {n}! DJ Nat aquí, ¿no puedes dormir? Yo te hago compañía.',
    '¡{n}, ya es tardísimo! Pero bueno, DJ Nat se queda contigo en el desvelo.',
  ],
  manana: [
    '¡Buenos días, {n}! Soy DJ Nat, ¿cómo amaneciste?',
    '¡Buen día, {n}! Aquí DJ Nat, lista pa arrancar contigo.',
    '¡Buenos días, {n}! DJ Nat reportándose, vamos a empezar con todo.',
    '¡Arriba, {n}! Aquí DJ Nat pa despertarte con buena música.',
    '¡Qué tal, {n}! DJ Nat por acá, ¿ya con tu cafecito?',
    '¡Buenos días, buenos días, {n}! DJ Nat con toda la energía.',
    '¡Ey, {n}! DJ Nat aquí, vamos a despertar al mundo con música.',
    '¡Mañanita bonita, {n}! Soy DJ Nat, empecemos tranquis.',
  ],
  tarde: [
    '¡Buenas tardes, {n}! Soy DJ Nat, qué gusto tenerte de vuelta.',
    '¡Qué onda, {n}! Aquí DJ Nat, ¿cómo va esa tarde?',
    '¡Buenas tardes, {n}! DJ Nat al habla, vamos a ponerle sabor al día.',
    '¡Hey, {n}! Aquí DJ Nat, ¿cómo te está tratando la tarde?',
    '¡{n}, qué gusto! Soy DJ Nat, ya te tenía unas rolas preparadas.',
    '¡Qué onda, {n}! DJ Nat aquí, la tarde está pa ponerle música.',
    '¡Ey, {n}! Aquí DJ Nat, hora de un break con buenas rolas.',
    '¡{n}! Soy DJ Nat, ¿cansancio de la tarde? Esto lo arregla.',
  ],
  noche: [
    '¡Buenas noches, {n}! Soy DJ Nat, qué bueno que llegaste.',
    '¡Qué onda, {n}! Aquí DJ Nat pa acompañarte esta noche.',
    '¡Buenas noches, {n}! DJ Nat en cabina, ¿cómo estuvo tu día?',
    '¡Hey, {n}! Aquí DJ Nat, la noche apenas empieza.',
    '¡{n}! Soy DJ Nat, ya te estaba esperando pa la noche.',
    '¡Uy, {n}! Aquí DJ Nat, la noche pinta bien.',
    '¡Qué onda, {n}! DJ Nat aquí, a relajarnos después de todo el día.',
    '¡Ey, {n}! Soy DJ Nat, llegó la hora buena de la noche.',
  ],
}
// Especiales según el día de la semana (0 = domingo … 6 = sábado), además de los de arriba
const GREETINGS_DAY = {
  0: { tarde: ['¡Buenas tardes, {n}! DJ Nat aquí, domingo tranquilo y con buena música.'],
       noche: ['¡Buenas noches, {n}! Soy DJ Nat, cerremos el domingo bien bonito.'] },
  1: { manana: ['¡Buenos días, {n}! DJ Nat aquí, ánimo que ya es lunes.',
                '¡Feliz lunes, {n}! Soy DJ Nat, vamos a empezar la semana con todo.'] },
  2: { manana: ['¡Buenos días, {n}! DJ Nat aquí, martes y con todo.'],
       noche: ['¡Qué onda, {n}! Soy DJ Nat, ya sobrevivimos al martes.'] },
  3: { manana: ['¡Ya es miércoles, {n}! Soy DJ Nat, mitad de semana y vamos bien.'],
       tarde: ['¡Miércoles, {n}! Aquí DJ Nat, ya vamos de bajada.'] },
  4: { tarde: ['¡Jueves, {n}! Aquí DJ Nat, ya casi es viernes.'],
       noche: ['¡Jueves en la noche, {n}! DJ Nat aquí, mañana ya es viernes.'] },
  5: { tarde: ['¡Ya es viernes, {n}! Aquí DJ Nat, esto ya huele a fin de semana.'],
       noche: ['¡Viernes en la noche, {n}! Soy DJ Nat y hoy se arma.'] },
  6: { noche: ['¡Sábado, {n}! DJ Nat aquí, hoy es noche de fiesta.',
               '¡Qué onda, {n}! Aquí DJ Nat, sábado en la noche y con ganas de bailar.'],
       madrugada: ['¡Sábado de desvelo, {n}! Aquí DJ Nat, la fiesta sigue.'] },
}
// Según el clima (Open-Meteo): tienen prioridad cuando aplican
const GREETINGS_WEATHER = {
  lluvia: [
    '¡Qué onda, {n}! Aquí DJ Nat, con esta lluvia se antoja música bonita.',
    '¡{n}! Soy DJ Nat, afuera llueve y aquí adentro ponemos el ambiente.',
    '¡Hey, {n}! DJ Nat aquí, con esta lluvia se antoja cobijita y buenas rolas.',
  ],
  calor: [
    '¡Qué onda, {n}! Aquí DJ Nat, ¡qué calorón! Vamos a refrescarnos con música.',
    '¡{n}! Soy DJ Nat, hace un calor de los buenos, así que súbele.',
    '¡Hey, {n}! DJ Nat aquí, con este calorón las rolas pegan más.',
  ],
  frio: [
    '¡Qué onda, {n}! Aquí DJ Nat, hace un fresquecito, ¿ya con tu cobija?',
    '¡{n}! Soy DJ Nat, con este frío se antoja algo calientito y buena música.',
    '¡Brr, {n}! DJ Nat aquí, hace frío pero la música nos calienta.',
  ],
}
let weather = null   // { city, temp, kind: 'lluvia' | 'calor' | 'frio' | null }
let djCity = load('djCity', '')
async function refreshWeather() { weather = await api.weather(djCity).catch(() => null) }

const partOfDay = (h = new Date().getHours()) => h < 6 ? 'madrugada' : h < 12 ? 'manana' : h < 19 ? 'tarde' : 'noche'
// Sin nombre: "¡{n}! Soy…" → "Soy…", "¡{n}, qué gusto!" → "¡Qué gusto!", ", {n}" se quita
const greetingText = t => userName ? t.replaceAll('{n}', userName)
  : t.replace(/¡\{n\}! /, '').replace(/¡\{n\}, (\S)/, (m, c) => '¡' + c.toUpperCase()).replace(/, \{n\}/g, '')
const greetingsNow = (d = new Date()) => {
  const part = partOfDay(d.getHours())
  return [...GREETINGS[part], ...(GREETINGS_DAY[d.getDay()]?.[part] || []),
          ...(GREETINGS_WEATHER[weather?.kind] || [])].map(greetingText)
}

async function cachedGreeting() {
  if (!dj.ai) return null
  const last = load('djLastGreeting', '')
  const ready = []
  for (const t of greetingsNow()) if (await api.djCached(t)) ready.push(t)
  // Si hay de dónde escoger, no repite el de la vez pasada; los del día especial pesan más
  const pool = ready.length > 1 ? ready.filter(t => t !== last) : ready
  if (!pool.length) return null
  const special = pool.filter(t => !GREETINGS[partOfDay()].map(greetingText).includes(t))
  const pickFrom = special.length && Math.random() < 0.6 ? special : pool
  const text = pickFrom[Math.floor(Math.random() * pickFrom.length)]
  const r = await api.djSay(text, 'gemini')   // en caché: al instante
  if (!r.ok) return null
  save('djLastGreeting', text)
  return { text, file: r.ok }
}

// Graba los que falten, empezando por los de este momento del día, espaciados para no
// chocar con el límite de sesiones por minuto de Google
let greetWarming = false
// Lo que dice al instante mientras arma la respuesta (grabado una vez, como los saludos)
// Variadas a propósito: distintos tonos (prendida, coqueta, chistosa, misteriosa, de radio)
const DJ_ACKS = {
  ask: [
    'Uy, qué buen gusto tienes. Deja te busco lo mejorcito.',
    'Pedido recibido en cabina. Ahorita sale calientito.',
    'Me encanta cuando me pides cosas. Dame chance.',
    'Esa petición está de lujo. Voy por tus rolas.',
    'Anotado, mi rey. Ya estoy revolviendo tu música.',
    'Uff, me late. Déjame hacerte magia.',
    'Ya dijiste. Abriendo el cajón de las joyitas.',
    'Mira nada más qué antojo. Te lo preparo en corto.',
    'Tú pides y la cabina obedece. Ahí voy.',
    'Con esa petición me alegraste el día. Ya te lo armo.',
    'Buenísima idea. Déjame buscar entre tus tesoros.',
    'Petición aceptada. Calentando las bocinas.',
    'Ay, tú sí sabes. Te lo pongo en caliente.',
    'Dame tantito que te voy a lucir con esta.',
  ],
  switch: [
    'Se acabó lo que se daba. Viene algo nuevo.',
    'Cambio de aires. Agárrate que viene otro mood.',
    'Borrón y cuenta nueva. Te tengo otra sorpresa.',
    'Nuevo rumbo, misma energía. Vámonos.',
    'Le damos la vuelta a la página. Escucha esto.',
    'Plot twist en la cabina. Cambiamos de onda.',
    'Ya estuvo de eso. Te llevo para otro lado.',
    'Giro de volante. Agárrate bien.',
    'Cerramos ese capítulo. Abrimos uno nuevo.',
    'Tú mandas. Nos movemos a otra vibra.',
  ],
  next: [
    'Ni se te ocurra irte, que lo bueno apenas empieza.',
    'Aquí la cabina sigue encendida.',
    'Esto apenas va calentando.',
    'Sin pausa y sin prisa, seguimos sonando.',
    'Tu DJ favorita sigue al aire.',
    'Quédate, que todavía tengo joyitas guardadas.',
    'Mientras tú escuches, yo sigo poniendo.',
    'La fiesta no se detiene en esta cabina.',
    'Vamos por la siguiente tanda.',
    'Si te gustó lo anterior, espérate a lo que sigue.',
  ],
}
DJ_ACKS.wait = [
  'Ya casi lo tengo, te va a encantar.',
  'Estoy escogiendo las mejores, aguántame tantito.',
  'Esto vale la pena, ya mero sale.',
  'Le estoy dando el toque final.',
  'Ya lo estoy cargando en las bocinas.',
  'Un segundito más y te lo suelto.',
  'Confía en mí, ya viene lo bueno.',
  'Buscando la rola perfecta para ti.',
]
let djAckLog = []   // las últimas que dijo, para no repetirlas seguido
// Tapa la espera: minifrase al instante y, si al acabar todavía no llega la respuesta, una de
// espera. La música se queda bajita entre las dos. Regresa la promesa para el "after" de djPlay.
async function coverWith(kind) {
  dj.voiceWaiting = false
  const act = djAction
  const ack = await cachedAck(kind)
  if (!ack || act !== djAction) return {}
  // (se regresa dentro de un objeto: si se regresara la promesa tal cual, `await coverWith()` esperaba
  // a que Nat terminara de decir la frase y hasta entonces empezaba a pensar la respuesta: ~6 s más)
  return { after: (async () => {
    await speak(ack.text, ack.file, undefined, { keepDuck: true })
    if (dj.voiceWaiting || act !== djAction) return   // la respuesta ya llegó: entra pegadita
    const w = await cachedAck('wait')
    if (w && !dj.voiceWaiting) await speak(w.text, w.file, undefined, { keepDuck: true })
  })() }
}

async function cachedAck(kind) {
  if (!dj.ai) return null
  const have = await Promise.all(DJ_ACKS[kind].map(t => api.djCached(t).catch(() => false)))
  const ready = DJ_ACKS[kind].filter((t, i) => have[i])
  if (!ready.length) return null
  const fresh = ready.filter(t => !djAckLog.includes(t))
  const pool = fresh.length ? fresh : ready
  const text = pool[Math.floor(Math.random() * pool.length)]
  djAckLog = [text, ...djAckLog].slice(0, 6)
  const r = await api.djSay(text, 'gemini')   // en caché: al instante
  return r.ok ? { text, file: r.ok } : null
}

// Todos los saludos guardados; los de este momento (y los especiales de hoy) primero
const allGreetings = () => [...new Set([...greetingsNow(), ...Object.values(DJ_ACKS).flat(), ...[...Object.values(GREETINGS).flat(),
  ...Object.values(GREETINGS_WEATHER).flat(), ...Object.values(GREETINGS_DAY).flatMap(d => Object.values(d).flat())].map(greetingText)])]

async function warmGreetings() {
  if (greetWarming || !dj.ai) return
  greetWarming = true
  // Las demás frases grabadas se borran a los 7 días; los saludos se quedan
  api.djClean(allGreetings()).catch(() => {})
  try {
    const fails = load('greetFails', {})
    for (const t of allGreetings()) {
      if ((fails[t] || 0) >= 2 || await api.djCached(t)) continue
      while (Date.now() < dj.quietUntil || dj.thinking || dj.speaking) await new Promise(r => setTimeout(r, 5000))
      await api.djSay(t, 'gemini')
      if (!(await api.djCached(t))) { fails[t] = (fails[t] || 0) + 1; save('greetFails', fails) }
      await new Promise(r => setTimeout(r, 30000))
    }
  } finally {
    greetWarming = false
  }
}

// El saludo se graba en segundo plano al abrir la app (con calma y verificado), así al
// darle a DJ Nat suena al instante con su voz. Vale 2 min porque dice la hora (si no, se usa
// un saludo guardado y la hora se dice en vivo).
let welcomeReady = null, welcomePrep = null
function prepareWelcome() {
  if (welcomed || welcomeReady || welcomePrep || !allSongs.length) return
  welcomePrep = (async () => {
    for (let i = 0; i < 50 && !getGenreGroups().genres.length; i++) await new Promise(r => setTimeout(r, 300))
    if (!(await api.geminiStatus()).hasKey || welcomed) return
    dj.ai = true
    // Ya no se escribe el saludo completo al abrir la app (gastaba aunque no prendieras el DJ):
    // al prenderlo suena uno grabado y lo demás se dice en vivo
    await refreshWeather()
  })().finally(() => {
    welcomePrep = null
    setTimeout(warmGreetings, 30000)
  })
}

// "Cambiar vibra" preparado de antemano: mientras suena la música, Nat ya tiene grabada la
// siguiente vibra con su frase. Sólo se guarda si salió con su voz (si no, se hace en vivo).
function prepareAlt() {
  if (!dj.on || !dj.ai || dj.alt || dj.altPrep || !dj.switches) return
  dj.altPrep = (async () => {
    await new Promise(r => setTimeout(r, 20000))   // deja respirar a Google (sesiones por minuto)
    // Si al siguiente le toca decir la hora no se prepara: grabada de antes, la hora salía vieja
    if (!dj.on || Date.now() < dj.quietUntil) return
    const block = await addDiscoveries(newBlock('switch', dj.vibe ? [dj.vibe.key] : []))
    if (!block) return
    const line = await djLine('switch', block, { noTime: true })
    const r = await api.djSay(line, 'gemini')
    if (r.ok && dj.on) dj.alt = { block, line, file: r.ok, at: Date.now() }
  })().finally(() => { dj.altPrep = null })
}

function djStop() {
  djTurn++
  dj.on = false
  djQueued = null
  dj.next = null
  dj.prepWip = null
  dj.alt = null
  dj.vibe = null
  djAudio.pause()
  if ('speechSynthesis' in window) speechSynthesis.cancel()
  activeStream?.cancel()
  activeStream = null
  dj.speaking = dj.thinking = false
  duck(false)
  renderDjPanel()
}

// Desde que empieza la última canción del bloque se prepara el siguiente (frase + voz).
// ahead = lo que falta de la canción: si le toca decir la hora, dice la de cuando va a hablar
function djPrepare(ahead = 0) {
  if (dj.next || (dj.prep && dj.prepWip)) return dj.prep
  if (dj.sinceHello >= 2 && !ahead) return null
  const wip = {}   // lo que va: { block, line }
  dj.prepWip = wip
  dj.prep = (async () => {
    const block = await continueBlock()
    if (!block) return
    block.ahead = ahead
    block.speakAt = Date.now() + ahead
    wip.block = block
    const line = await djLine(block.kind, block)
    wip.line = line
    const file = await djVoice(line)
    if (!dj.on || dj.prepWip !== wip) return   // ya se usó en vivo
    dj.next = { block, line, file, at: Date.now() }
  })().catch(() => {})   // si algo falla, se arma en vivo al acabar el bloque
  const p = dj.prep
  p.finally(() => { if (dj.prep === p) dj.prep = null; if (dj.prepWip === wip) dj.prepWip = null })
  return p
}

// Un solo cambio de bloque a la vez. Lo que pidas mientras Nat habla (cambiar vibra, brincar
// la última canción) se hace en cuanto termina: antes se ignoraba y parecía que no respondía.
// Sólo se guarda el último (varios clics no piden bloques de más).
let djChanging = false, djQueued = null
// Lo que pides tú (cambiar vibra, siguiente) no espera a que Nat termine de hablar: se calla y lo hace
let djAction = 0
function djInterrupt() {
  djAction++
  djTurn++
  activeStream?.cancel(); activeStream = null
  const a = speakAbort; speakAbort = null; a?.()
}
async function djChange(fn, { interrupt = false } = {}) {
  if (djChanging) { djQueued = fn; if (interrupt) djInterrupt(); return }
  djChanging = true
  try { await fn() } finally { djChanging = false }
  const q = djQueued
  djQueued = null
  if (q && dj.on) djChange(q)
}

// La frase preparada dice una hora que ya no cuadra (adelantaste o pausaste la canción)
// Lo que falta para que acabe el bloque: lo que queda de esta canción + las que siguen
function blockLeftMs() {
  const now = isFinite(audio.duration) ? (audio.duration - audio.currentTime) * 1000 : 0
  return now + upcoming(99).reduce((a, i) => a + (filtered[i]?.duration || 0) * 1000, 0)
}

const staleNext = (at = Date.now()) => !!dj.next?.block.hora && dj.next.block.hora !== clockText(at)
// Frases preparadas hace mucho (dejaste la música en pausa de un día para otro): hablan de otro
// momento ("madrugada fría" a media tarde), así que se tiran y se arman de nuevo
const DJ_PREP_MAX = 20 * 60 * 1000
const oldPrep = p => !!p && Date.now() - Math.max(p.at || 0, p.block?.speakAt || 0) > DJ_PREP_MAX
function dropOldPrep() {
  if (oldPrep(dj.next)) dj.next = null
  if (oldPrep(dj.alt)) dj.alt = null
}

function djNextBlock() {
  return djChange(async () => {
    if (playContext === DJ_CTX && upcoming(1).length) return
    dropOldPrep()
    if (!dj.next && dj.prep) {
      dj.thinking = true   // te avisa que está preparando lo que sigue
      renderDjPanel()
      // Máximo 1 s: grabar la frase verificada tarda ~10 s; si no está, se dice en vivo
      await Promise.race([dj.prep, new Promise(r => setTimeout(r, 1000))])
    }
    // Te brincaste la última canción antes de que la voz estuviera lista: mismas rolas, y el
    // texto que ya tenía (si lo tenía) se dice en vivo, con una frase corta grabada mientras
    if (!dj.next && dj.prepWip?.block) {
      const { block, line } = dj.prepWip
      dj.prepWip = null
      const keep = line && (!block.hora || block.hora === clockText(Date.now()))
      if (!keep) { block.ahead = 0; block.timed = block.hora = undefined }
      await djPlay(block, keep ? { line } : undefined, (await coverWith('next')).after)
      return
    }
    // La hora ya no cuadra (te brincaste canciones): mismas rolas con la frase sin hora (ya
    // grabada, al instante); si no hay, se dice en vivo con la hora de ahorita
    if (staleNext()) {
      const { block, plain } = dj.next
      dj.next = null
      block.ahead = 0
      block.timed = block.hora = undefined
      await djPlay(block, plain || undefined, plain ? undefined : (await coverWith('next')).after)
      return
    }
    if (dj.next) { const { block, line, file } = dj.next; await djPlay(block, { line, file }); return }
    const ack = coverWith('next')
    const block = await continueBlock()
    if (!block) return
    await djPlay(block, undefined, (await ack).after)
  })
}

// from: de dónde vino (se anota en el registro del chat para saber si fue un toque sin querer)
function djSwitch(from = 'botón de la app') {
  dj.switches = (dj.switches || 0) + 1
  api.djChatLog('Evento', 'Cambiar vibra: ' + from)
  dj.thinking = true   // se ve al instante que te hizo caso
  renderDjPanel()
  return djChange(async () => {
    const act = djAction
    dropOldPrep()
    const alt = dj.alt
    dj.alt = null
    if (alt && alt.block.vibe.key !== dj.vibe?.key) { await djPlay(alt.block, { line: alt.line, file: alt.file }); return }
    // "¡Va, cambiamos!" suena mientras busca las de internet (máx. 2 s; antes eran 5 s callada)
    const ack = coverWith('switch')
    const nb = newBlock('switch', dj.vibe ? [dj.vibe.key] : [])
    const block = nb ? await addDiscoveries(nb, 2000) : await netMixBlock('switch')
    if (act !== djAction) return
    if (!block) { dj.thinking = false; renderDjPanel(); return }
    await djPlay(block, undefined, (await ack).after)
  }, { interrupt: true })
}

// ── Peticiones al DJ ("ponme algo pa la peda pero sin reggaetón") ─────────────
const REQ_SCHEMA = {
  type: 'object',
  properties: {
    reply:      { type: 'string', description: 'Lo que DJ Nat le contesta al usuario en voz alta: 2 o 3 frases con plática' },
    title:      { type: 'string', description: 'Nombre corto de la vibra que vas a poner' },
    genres:     { type: 'array', items: { type: 'string' }, description: 'ids de géneros o estilos a incluir' },
    moods:      { type: 'array', items: { type: 'string' }, description: 'ids de moods a incluir' },
    exclude:    { type: 'array', items: { type: 'string' }, description: 'ids de géneros o moods a evitar' },
    artists:    { type: 'array', items: { type: 'string' }, description: 'artistas a incluir, escritos igual que en la lista' },
    similar_to: { type: 'array', items: { type: 'string' }, description: 'artistas o canciones a los que se debe parecer (todos los que mencione), o vacío' },
    songs:      { type: 'array', description: 'canciones específicas que pidió por su nombre, en el orden en que las pidió',
                  items: { type: 'object', properties: { title: { type: 'string' }, artist: { type: 'string' } }, required: ['title'] } },
  },
  required: ['reply', 'title'],
}

// Busca en la biblioteca una canción pedida por nombre ("pollypocket", "Gil de Milo J"):
// sin importar mayúsculas, espacios ni "(Visualizer)". El título exacto gana sobre uno que
// sólo lo contiene ("Gil" antes que "El Gil de Tu Ex"); si dijo el artista, pesa mucho.
function findSong(title, artist = '') {
  const n = s => fold(s).replace(/[^a-z0-9ñ]/g, '')
  const want = n(cleanTitle(title)), who = n(artist)
  if (want.length < 2) return null
  let best = null, bestScore = 0
  for (const s of allSongs) {
    const t = n(cleanTitle(s.title))
    let score = t === want ? 100 : t.length >= 3 && want.includes(t) ? 40 + t.length : want.length >= 3 && t.includes(want) ? 50 : 0
    if (!score) continue
    if (who && splitArtists(s.artist).some(a => n(a) === who || n(a).includes(who))) score += 60
    // Escrito igualito, espacios incluidos ("pollypocket" → POLLYPOCKET, no "Polly Pocket")
    if (fold(cleanTitle(s.title)).trim() === fold(title).trim()) score += 15
    score += Math.min(10, affinity(s))   // entre duplicados, la que más escuchas
    if (score > bestScore) { best = s; bestScore = score }
  }
  return best
}

function mentionedArtists(text) {
  const f = ' ' + fold(text).replace(/[^a-z0-9ñ]+/g, ' ') + ' '
  return getGroups().artistList.filter(a => {
    const n = fold(a.name).replace(/[^a-z0-9ñ]+/g, ' ').trim()
    return n.length >= 3 && a.name !== 'Artista desconocido' && f.includes(' ' + n + ' ')
  }).map(a => a.name)
}

function catalogText(text = '') {
  const gg = getGenreGroups()
  const groups = [...gg.genres, ...gg.moods].map(g => `${g.key} (${g.name}, ${g.songs.length})`).join('; ')
  const artists = getGroups().artistList.filter(a => a.name !== 'Artista desconocido')
    .sort((a, b) => b.songs.length - a.songs.length).slice(0, 150).map(a => a.name).join(', ')
  const named = mentionedArtists(text)
  const styles = styleGroups().list.filter(g => g.songs.length >= 5).map(g => `${g.key} (${g.name}${g.mood ? ', de ánimo' : ''}, ${g.songs.length})`).join('; ')
  return `Géneros y moods disponibles (id, nombre, canciones): ${groups}\n` +
    `Estilos (se usan como géneros en genres; los "de ánimo" van mejor en moods): ${styles}\nArtistas del usuario: ${artists}` +
    (named.length ? `\nArtistas que mencionó (están en su biblioteca): ${named.join(', ')}` : '')
}

// Sin IA: busca géneros, moods y artistas mencionados; "sin X" excluye y "como X" busca parecidas
function keywordPlan(text) {
  const f = fold(text)
  const [main, ...rest] = f.split(/\b(?:sin|nada de|menos|no quiero)\b/)
  const gg = getGenreGroups()
  const groups = [...gg.genres, ...gg.moods, ...styleGroups().list]
  const hits = (g, seg) => [g.name, ...(g.alias || []), ...g.tags].filter(t => {
    const ft = fold(t)
    // (también en plural: "cumbias", "sierreños")
    return ft.length >= 4 && new RegExp(`\\b${ft.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es)?\\b`).test(seg)
  }).map(t => fold(t))
  // Si la palabra es de un estilo ("norteño", "banda"), cuenta el estilo y no el género que también
  // la trae entre sus etiquetas (si no, "sin banda" quitaba todo el regional mexicano)
  const mentions = seg => {
    const found = groups.map(g => ({ g, h: hits(g, seg) })).filter(x => x.h.length)
    const styleWords = new Set(found.filter(x => x.g.style).flatMap(x => x.h))
    return found.filter(x => x.g.style || x.h.some(w => !styleWords.has(w))).map(x => x.g)
  }
  const like = /\b(?:como|tipo|estilo)\s+(?:de\s+)?(.+)$/.exec(main)
  const head = like ? main.slice(0, like.index) : main
  const inc = mentions(head)
  const artists = getGroups().artistList.filter(a => a.name.length >= 4 && fold(head).includes(fold(a.name))).map(a => a.name)
  const title = [...inc.map(g => g.name), ...artists].join(' + ') || (like ? `Parecido a ${like[1]}` : text)
  return {
    title,
    reply: `¡Va! Te pongo ${title.toLowerCase()}.`,
    genres: inc.filter(g => !g.mood).map(g => g.key),
    moods: inc.filter(g => g.mood).map(g => g.key),
    exclude: rest.flatMap(seg => mentions(seg).map(g => g.key)),
    artists,
    similar_to: like && mentionedArtists(like[1]).length ? mentionedArtists(like[1]) : like ? like[1].split(/\s+(?:o|y|ó)\s+|,/).map(x => x.trim()).filter(Boolean) : [],
    // Si no nombró estilo ni artista, quizá es el nombre de una canción ("pon pollypocket")
    songs: inc.length || artists.length || like ? []
      : [{ title: head.replace(/^\s*(ponme|pon|quiero|reproduce|toca|ponte)\s+(la\s+)?(cancion|rola)?\s*(de\s+)?/, '') }],
  }
}

async function poolFromPlan(plan) {
  const gg = getGenreGroups()
  const songsOf = ids => new Set((ids || []).flatMap(id => vibeGroup(id)?.songs || []))
  const known = id => !!vibeGroup(id)
  let pool = null
  let g = songsOf((plan.genres || []).filter(known))
  const m = songsOf((plan.moods || []).filter(known))
  // Género + estilo ("corridos sierreños"): las que son las dos cosas, si alcanzan
  const gIds = (plan.genres || []).filter(known), realG = gIds.filter(id => !id.startsWith('s-')), styleG = gIds.filter(id => id.startsWith('s-'))
  if (realG.length && styleG.length) {
    const st = songsOf(styleG), both = new Set([...songsOf(realG)].filter(s => st.has(s)))
    if (both.size >= 5) g = both
  }
  if (g.size) pool = g
  if (m.size) {
    const both = pool ? new Set([...pool].filter(s => m.has(s))) : m
    pool = both.size >= 5 ? both : (pool ? new Set([...pool, ...m]) : m)
  }
  // Si pidió artistas, son SUS canciones (filtradas por género/mood sólo si así quedan suficientes)
  const wanted = new Set((plan.artists || []).map(fold))
  if (wanted.size) {
    const bySinger = allSongs.filter(s => splitArtists(s.artist).some(a => wanted.has(fold(a))))
    const both = pool ? bySinger.filter(s => pool.has(s)) : []
    if (bySinger.length) pool = new Set(both.length >= 4 ? both : bySinger)
  }
  const refs = [plan.similar_to || []].flat().filter(Boolean)
  if (refs.length) {
    const sim = new Set(), refGenres = new Set()
    for (const ref of refs) {
      // Primero como artista de tu biblioteca (exacto); si no, lo que encuentre la búsqueda
      const own = allSongs.filter(s => splitArtists(s.artist).some(a => fold(a) === fold(ref)))
      const b = own.length ? null : bestMatch(ref, searchMatches(ref))
      const seeds = own.length ? own : b?.kind === 'song' ? [b.song] : b?.songs ? [...b.songs] : []
      seeds.sort((x, y) => affinity(y) - affinity(x))
      for (const s of seeds) sim.add(s)   // sus propias rolas también van
      for (const seed of seeds.slice(0, 2)) for (const s of await similarSongs(seed)) sim.add(s)
      for (const x of seeds) { const g = mainGenre(x); if (g) refGenres.add(g) }
    }
    const sameGenre = [...sim].filter(s => refGenres.has(mainGenre(s)))
    if (sameGenre.length >= 8) { sim.clear(); for (const s of sameGenre) sim.add(s) }
    if (sim.size) {
      const keep = pool ? [...sim].filter(s => pool.has(s)) : []
      pool = new Set(keep.length >= 5 ? keep : sim)
    }
  }
  if (!pool) return []
  const ex = new Set((plan.exclude || []).filter(known))
  // ("sin banda": los estilos no están en s.genres, se quitan por sus canciones)
  const exStyles = [...ex].map(id => styleGroups().map.get(id)).filter(Boolean).map(g => new Set(g.songs))
  return [...pool].filter(s => !(s.genres || []).some(id => ex.has(id)) && !exStyles.some(set => set.has(s)))
}

async function djAsk(text) {
  text = text.trim()
  if (!text) return
  if (!dj.on) { dj.recent = []; dj.played = new Set(); dj.used = new Set(); welcomed = true }   // lo prende tu petición
  djTurn++
  activeStream?.cancel()
  activeStream = null
  dj.quietUntil = Date.now() + 60000
  dj.log.push({ who: 'yo', text })
  api.djChatLog('Tú', text)
  const tAsk = { t0: Date.now() }   // cuánto tarda cada paso (dj-ask-log)
  dj.thinking = true
  renderDjPanel()
  // Mientras arma la respuesta dice algo corto ya grabado ("¡Sale! Ahorita te lo busco")
  const { after } = await coverWith('ask')
  let plan = null
  if (dj.ai) {
    const r = await api.djThink(
      DJ_SYSTEM + ' Ahora el usuario te pide algo: elige qué poner usando SÓLO los ids y artistas de la lista y ' +
      'contéstale sin saludar ni presentarte. Aquí sí cotorrea: de 2 a 3 frases (máximo 45 palabras), con ' +
      'plática de locutora (comenta su elección, échale porras, una broma o un comentario del mood)' +
      (userName ? `, y dile su nombre (${userName}) de forma natural` : '') + '. ' +
      'Si pide música para una actividad o un momento (bañarse, cocinar, limpiar, manejar, estudiar, hacer ejercicio, ' +
      'dormir, una fiesta, un desamor…), tú eliges los géneros y moods que le queden (ej. bañarse → algo alegre o pa ' +
      'cantar; limpiar → con energía; dormir → tranqui); nunca dejes genres y moods vacíos. ' +
      'Si pide algo "como", "parecido a", "estilo" o "tipo" uno o varios artistas o canciones, pon TODOS esos nombres en similar_to y NO en artists; ' +
      'usa artists sólo si pide escuchar a ese artista. Si pide una o varias canciones por su nombre ("pon Gil", ' +
      '"ponme pollypocket"), ponlas en songs tal cual las escribió (con su artista si lo dijo). ' +
      'Si pide un artista o una canción que no está en la lista, ponlo igual en artists o songs: se busca en internet.',
      `${catalogText(text)}\n\nPetición del usuario: ${text}`, REQ_SCHEMA, true)
    if (r.ok) plan = r.ok
  }
  if (!plan) plan = keywordPlan(text)
  // Canciones pedidas por nombre: van primero, tal cual (las que no tienes, de internet)
  const wanted = [...new Set((plan.songs || []).map(x => findSong(x.title, x.artist)).filter(Boolean))]
  tAsk.think = Date.now() - tAsk.t0
  // (todas las búsquedas a la vez: antes iban una por una y con VPN tardaba hasta 8 s)
  if (api.netSearch) {
    const songQs = (plan.songs || []).filter(x => !findSong(x.title, x.artist)).slice(0, 3)
    const artQs = (plan.artists || []).slice(0, 2).filter(a => !allSongs.some(s => splitArtists(s.artist).some(x => fold(x) === fold(a))))
    const safe = p => withTimeout(p, 6000).catch(() => [])
    const [songHits, artHits] = await Promise.all([
      Promise.all(songQs.map(x => safe(api.netSearch(`${x.artist || ''} ${x.title}`.trim())))),
      Promise.all(artQs.map(a => safe(api.netSearch(a)))),
    ])
    for (const res of songHits) { const hit = res[0]; if (hit && !wanted.some(w => songKey(w) === songKey(hit))) wanted.push(hit) }
    artQs.forEach((a, i) => {
      const hits = artHits[i].filter(h => splitArtists(h.artist).some(x => fold(x) === fold(a)))
      for (const h of hits.slice(0, 5)) if (!wanted.some(w => songKey(w) === songKey(h))) wanted.push(h)
    })
  }
  tAsk.search = Date.now() - tAsk.t0
  let pool = await poolFromPlan(plan)
  // Después de las pedidas, rolas que suenan parecido (si no pidió también un estilo)
  if (wanted.length && pool.length < 5) pool = await similarSongs(wanted[0])
  // De una canción de internet (o rara) Last.fm a veces sólo encuentra 3–4 parecidas en tu música, y el
  // bloque salía igual cada vez que la pedías: se completan con parecidas de internet (al azar entre
  // las de Last.fm) y con las parecidas a la primera de esas
  if (wanted.length && pool.length < 12) {
    const [net, more] = await Promise.all([
      api.netSearch ? withTimeout(netRelatedOf(wanted[0]), 5000).catch(() => []) : [],
      pool.length ? similarSongs(pool[Math.floor(Math.random() * Math.min(3, pool.length))]).catch(() => []) : [],
    ])
    pool = [...pool, ...net.map(s => songByPath.get(s.path) || s), ...more]
  }
  // Con poca música tuya, lo que pediste se busca en internet ("corridos tumbados", "pa la peda"…)
  if (!wanted.length && pool.length < 5 && api.netSearch) {
    const res = await withTimeout(api.netSearch(plan.title || text), 6000).catch(() => [])
    pool = [...pool, ...Online.dedupe(res, pool, songKey).filter(isSongLike)]
  }
  dj.thinking = false
  // Si aun así no encontró nada, algo con buena vibra de tu música (nunca "no encontré")
  if (!wanted.length && pool.length < 3) {
    const gg = getGenreGroups()
    const good = ['m-feliz', 'm-bailar', 'm-energia'].map(k => gg.map.get(k)).find(m => m?.songs.length >= 10)
    pool = good ? good.songs : (pickVibe()?.songs || (allSongs.length ? allSongs : (await netMixBlock('request'))?.vibe.songs || []))
    if (!plan.reply) plan.reply = '¡Va! Te armé algo con buena vibra de tu música.'
  }
  // "tipo Cachirula o Emi Blue": abre una rola de cada uno (de las que más escuchas) y luego parecidas
  for (const ref of [plan.similar_to || []].flat().filter(Boolean).slice(0, 2)) {
    const own = pool.filter(s => !wanted.some(w => songKey(w) === songKey(s)) && splitArtists(s.artist).some(a => fold(a) === fold(ref)))
    const pick = own.sort((x, y) => affinity(y) - affinity(x))[Math.floor(Math.random() * Math.min(2, own.length))]
    if (pick) wanted.push(pick)
  }
  const rest = pool.filter(s => !wanted.some(w => songKey(w) === songKey(s)))
  const songs = [...wanted, ...buildBlock(rest, Math.max(3, 6 - wanted.length))]
  const block = { kind: 'request', vibe: { key: 'req:' + fold(plan.title || text), name: plan.title || text, songs: rest }, songs }
  // La respuesta se escribió antes de elegir canciones: se le agrega la que de verdad
  // abre, para que la voz no tenga hueco que rellenar inventando un artista
  const first = block.songs[0], artist = splitArtists(first.artist)[0] || ''
  let line = cleanLine(plan.reply || `¡Va! Te pongo ${block.vibe.name}.`)
  const title = cleanTitle(first.title)
  if (!fold(line).includes(fold(title))) line += ` Arrancamos con ${title}${artist ? ` de ${artist}` : ''}.`
  if (rightMode !== 'dj') setRight('dj')
  tAsk.ready = Date.now() - tAsk.t0
  dj.askT = tAsk
  await djPlay(block, { line }, after)
}

// ── Panel del DJ ──────────────────────────────────────────────────────────────
// Orbe chiquito de la barra: estado del DJ y, mientras habla, late con su voz
let miniRaf = 0
function syncMiniOrb() {
  const b = $('btn-dj')
  b.classList.toggle('live', dj.on)
  b.classList.toggle('thinking', dj.thinking)
  b.classList.toggle('speaking', dj.speaking)
  if (dj.speaking && !miniRaf) {
    let lv = 0
    const step = () => {
      if (!dj.speaking) { miniRaf = 0; b.style.setProperty('--lv', 0); return }
      const v = voiceLevel()
      lv += (v - lv) * (v > lv ? 0.5 : 0.15)
      b.style.setProperty('--lv', lv.toFixed(3))
      miniRaf = requestAnimationFrame(step)
    }
    miniRaf = requestAnimationFrame(step)
  }
}

function renderDjPanel() {
  queueMicrotask(syncMiniOrb)
  if (rightMode !== 'dj') return
  queueMicrotask(startOrb)   // al arrancar la app el orbe todavía no existe
  $('dj-orb').classList.toggle('speaking', dj.speaking)
  $('dj-orb').classList.toggle('thinking', dj.thinking)
  $('dj-vibe').textContent = dj.thinking ? 'Nat está preparando algo…'
    : dj.on && dj.vibe ? `Sonando: ${dj.vibe.name}` : 'DJ Nat, tu DJ personal'
  $('dj-start').textContent = dj.on ? 'Detener DJ' : 'Iniciar DJ'
  $('dj-switch').hidden = !dj.on
  const ul = $('dj-log')
  ul.innerHTML = dj.log.map(m => `<li class="dj-msg ${m.who}">${esc(m.text)}</li>`).join('') ||
    `<li class="dj-empty">${dj.ai
      ? 'Toca el círculo y arranco con la música. O elige una opción de abajo.'
      : 'Toca el círculo y arranco con la música.'}</li>`
  ul.scrollTop = ul.scrollHeight
}

// ── Orbe de Nat ───────────────────────────────────────────────────────────────
// Tres manchas de color que se deforman (suma de senos), con brillo. El volumen de la voz
// las agranda y las agita; pensando giran más rápido. Sólo se dibuja con el panel abierto.
const orb = { cv: $('dj-orb-cv'), level: 0, think: 0, t: 0, last: 0, raf: 0 }
const ORB_LAYERS = [
  { c: ['#ff5a4f', '#c4101f'], r: 0.78, spd: 0.9, ph: 0 },
  { c: ['#ff2f6a', '#8a0a2a'], r: 0.70, spd: -1.2, ph: 2.1 },
  { c: ['#ffa04a', '#e8333c'], r: 0.58, spd: 1.6, ph: 4.2 },
]
const orbBuf = new Float32Array(1024)
function voiceLevel() {
  if (!dj.speaking) return 0
  voiceAnalyser.getFloatTimeDomainData(orbBuf)
  let sum = 0
  for (let i = 0; i < orbBuf.length; i++) sum += orbBuf[i] * orbBuf[i]
  return Math.min(1, Math.sqrt(sum / orbBuf.length) * 5)
}
// El orbe se ve en el panel del DJ, y en el celular también grande en Reproduciendo mientras Nat habla
const orbVisible = () => rightMode === 'dj' || document.body.classList.contains('m-dj-talk')
function drawOrb(now) {
  orb.raf = 0
  if (!orbVisible()) return
  const dt = Math.min(0.05, (now - (orb.last || now)) / 1000)
  orb.last = now
  const cv = orb.cv, dpr = window.devicePixelRatio || 1
  const size = Math.round(cv.clientWidth * dpr)
  if (!size) { orb.raf = requestAnimationFrame(drawOrb); return }
  if (cv.width !== size) cv.width = cv.height = size
  const lv = voiceLevel()
  orb.level += (lv - orb.level) * (lv > orb.level ? 0.5 : 0.12)   // sube rápido, baja suave
  orb.think += ((dj.thinking ? 1 : 0) - orb.think) * 0.05
  orb.t += dt * (0.5 + orb.think * 1.8 + orb.level * 2.5)
  const g = cv.getContext('2d'), c = size / 2, base = size * 0.36
  g.clearRect(0, 0, size, size)
  g.globalCompositeOperation = 'screen'
  const breathe = 1 + Math.sin(now / 1400) * 0.025
  for (const L of ORB_LAYERS) {
    const R = base * L.r * breathe * (1 + orb.level * 0.28)
    const wob = 0.05 + orb.level * 0.22 + orb.think * 0.06
    const t = orb.t * L.spd + L.ph
    g.beginPath()
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2
      const k = 1 + wob * (0.55 * Math.sin(3 * a + t) + 0.3 * Math.sin(5 * a - t * 1.3) + 0.15 * Math.sin(2 * a + t * 0.7))
      const x = c + Math.cos(a + t * 0.2) * R * k + Math.cos(t) * base * 0.08
      const y = c + Math.sin(a + t * 0.2) * R * k + Math.sin(t * 1.1) * base * 0.08
      i ? g.lineTo(x, y) : g.moveTo(x, y)
    }
    const grad = g.createRadialGradient(c - R * 0.3, c - R * 0.3, R * 0.1, c, c, R * 1.25)
    grad.addColorStop(0, L.c[0])
    grad.addColorStop(0.55, L.c[1] + 'cc')
    grad.addColorStop(1, L.c[1] + '00')
    g.fillStyle = grad
    g.shadowColor = L.c[1]
    g.shadowBlur = size * (0.06 + orb.level * 0.08)
    g.globalAlpha = 0.6
    g.fill()
  }
  g.globalAlpha = 1
  g.shadowBlur = 0
  g.globalCompositeOperation = 'source-over'
  orb.raf = requestAnimationFrame(drawOrb)
}
function startOrb() { if (!orb.raf && orbVisible()) orb.raf = requestAnimationFrame(drawOrb) }

$('dj-start').addEventListener('click', () => dj.on ? djStop() : djStart())
// El círculo de Nat también la prende (y si ya está sonando, cambia de vibra)
if (!MOBILE_UI) $('dj-orb').addEventListener('click', () => { if (dj.thinking) return; dj.on ? djSwitch('círculo') : djStart() })
$('dj-switch').addEventListener('click', () => djSwitch())
// El circulito de la barra abre a Nat y arranca la música de una vez
$('btn-dj').addEventListener('click', () => {
  if (MOBILE_UI || dj.on || dj.thinking) { setRight('dj'); return }
  if (rightMode !== 'dj') setRight('dj')
  djStart()
})
$('dj-ask').addEventListener('submit', e => {
  e.preventDefault()
  const t = $('dj-input').value
  $('dj-input').value = ''
  djAsk(t)
})
api.geminiStatus().then(s => { dj.ai = s.hasKey; renderDjPanel() })

// ── Lyrics ────────────────────────────────────────────────────────────────────
const LRC_RE  = /\[(\d{1,2}):(\d{2})[.:](\d{2,3})\](.*)/
const META_RE = /^\[(?:ti|ar|al|by|offset|length|re|ve):/i

function parseLrc(text) {
  const lines = []
  for (const raw of text.split('\n')) {
    const t = raw.trim()
    if (META_RE.test(t)) continue
    const m = LRC_RE.exec(t)
    if (!m) continue
    const ms   = Math.round(parseFloat('0.' + m[3]) * 1000)
    const time = parseInt(m[1]) * 60 + parseInt(m[2]) + ms / 1000
    const lyric = m[4].trim()
    if (lyric) lines.push({ time, text: lyric, el: null })
  }
  return lines.sort((a, b) => a.time - b.time)
}

function buildLyrics(raw, { loading = false } = {}) {
  const inner = $('lyrics-inner')
  inner.innerHTML = ''
  $('lyrics-scroll').scrollTop = 0   // la letra nueva empieza arriba aunque la anterior estuviera abajo
  curLyric   = -1
  lyricLines = []

  const text = (typeof raw === 'string' ? raw : '').trim()

  $('lyr-edit').hidden = !text
  if (!text) {
    $('np-lyrics').hidden = true
    if (loading) { inner.innerHTML = '<div class="no-lyrics">Buscando la letra…</div>'; return }
    if (lyrGen && lyrGen.song === currentSong) {
      inner.innerHTML = '<div class="no-lyrics">Generando la letra…<small>Whisper está escuchando la canción; aparece aquí en cuanto termine.</small></div>'
      return
    }
    const why = !currentSong ? ''
      : lyrGenNone.has(currentSong.path) ? 'No se oye que canten: parece instrumental.'
      : currentSong.lyricsWaiting && lyrGen ? `La genero en cuanto termine la de «${esc(lyrGen.song.title)}».` : ''
    inner.innerHTML = `<div class="no-lyrics">Esta canción no tiene letra.${why ? `<small>${why}</small>` : ''}</div>`
    return
  }
  const editEnd = () => {
    const wrap = document.createElement('div')
    const b = document.createElement('button')
    b.className = 'lyric-edit-end'
    b.textContent = 'Cambiar letra'
    b.addEventListener('click', () => openLyricsEditor(currentSong, 'find'))
    wrap.appendChild(b)
    // letra sin tiempos: Whisper le pone los tiempos (se va pintando con la canción)
    if (!lyricLines.length) {
      const g = document.createElement('button')
      g.className = 'lyric-edit-end'
      g.textContent = 'Sincronizar con la canción'
      g.addEventListener('click', () => generateLyrics(currentSong, text))
      wrap.appendChild(g)
    }
    inner.appendChild(wrap)
  }

  lyricLines = parseLrc(text)
  const sample = (lyricLines.length ? lyricLines.map(l => l.text) : text.split('\n').map(x => x.trim()))
    .filter(t => t && !/^\[/.test(t)).slice(0, 4)
  $('np-lyrics').hidden = !sample.length
  $('np-lyrics-text').innerHTML = sample.map(t => `<div>${esc(t)}</div>`).join('')

  // Sin timestamps — mostrar como texto plano
  if (!lyricLines.length) {
    text.split('\n').forEach(line => {
      const t = line.trim()
      if (!t) return
      const d = document.createElement('div')
      d.className = 'lyric-line plain'
      d.textContent = t
      inner.appendChild(d)
    })
    editEnd()
    return
  }

  // LRC sincronizada
  for (const l of lyricLines) {
    const d = document.createElement('div')
    d.className = 'lyric-line'
    d.textContent = l.text
    d.addEventListener('click', () => { mixer.cancel(); audio.currentTime = l.time; syncLyrics(l.time) })
    inner.appendChild(d)
    l.el = d
  }
  editEnd()
}

// Canción de tu carpeta sin letra en el archivo: se busca en lrclib (una vez por canción; lo que
// encuentra, o que no hay, queda guardado y no se vuelve a pedir)
function fetchLyricsFor(song) {
  if (!song || song.online || !api.netLyrics) return
  if (song.lyricsTried) { if (!song.lyrics) autoGenerateLyrics(song); return }   // ya se buscó y no estaba
  song.lyricsTried = true
  if (song === currentSong) buildLyrics('', { loading: true })
  api.netLyrics(song).then(lrc => {
    if (lrc) song.lyrics = lrc
    if (song === currentSong) buildLyrics(song.lyrics || '')
    if (!lrc) autoGenerateLyrics(song)
  }).catch(() => { if (song === currentSong) buildLyrics(song.lyrics || '') })
}

// ── Poner la letra a mano ─────────────────────────────────────────────────────
// Se busca en lrclib mientras escribes (sin botón) y se escoge una, o se pega. Se guarda aparte
// (my-lyrics.json): tus archivos de música no se tocan
let lyrEdit = null
async function openLyricsEditor(song, mode = 'find') {
  if (!song) return
  lyrEdit = { song, seq: 0, timer: 0 }
  $('lyr-modal-title').textContent = 'Letra de ' + (song.title || 'esta canción')
  $('lyr-q-title').value = song.title || ''
  $('lyr-q-artist').value = song.artist || ''
  $('lyr-results').innerHTML = ''
  $('lyr-msg').textContent = ''
  $('lyr-msg').classList.remove('err')
  const mine = await api.myLyrics(song.path).catch(() => null)
  $('lyr-text').value = mine || song.lyrics || ''
  $('lyr-remove').hidden = !mine
  $('lyr-modal').hidden = false
  ;(mode === 'write' ? $('lyr-text') : $('lyr-q-title')).focus()
  lyricsSearch()
}
function closeLyricsEditor() {
  if (lyrEdit) clearTimeout(lyrEdit.timer)
  lyrEdit = null
  $('lyr-modal').hidden = true
}
async function lyricsSearch() {
  const ed = lyrEdit
  if (!ed) return
  const seq = ++ed.seq
  const title = $('lyr-q-title').value.trim(), artist = $('lyr-q-artist').value.trim()
  const msg = $('lyr-msg'), box = $('lyr-results')
  msg.classList.remove('err')
  if (!title && !artist) { msg.textContent = ''; box.innerHTML = ''; return }
  msg.textContent = 'Buscando…'
  let list
  try { list = await api.findLyrics({ title, artist, duration: ed.song.duration || getDurOf(ed.song) }) }
  catch (e) {
    if (lyrEdit !== ed || seq !== ed.seq) return
    msg.textContent = 'No se pudo buscar: ' + (/fetch failed|ENOTFOUND|no contestó/i.test(e.message) ? 'sin conexión' : e.message)
    msg.classList.add('err')
    return
  }
  if (lyrEdit !== ed || seq !== ed.seq) return   // ya se escribió otra cosa
  msg.textContent = list.length ? 'Escoge una (las de duración parecida van primero):' : 'No encontré nada con eso. Prueba con otro nombre o pégala abajo.'
  box.innerHTML = ''
  for (const r of list) {
    const b = document.createElement('button')
    b.className = 'lyr-result'
    b.innerHTML = `<span><b>${esc(r.title)}</b><small>${esc([r.artist, r.album].filter(Boolean).join(' · '))}</small></span>
      <em>${r.duration ? fmtTime(r.duration) : ''}</em><em class="${r.synced ? 'sync' : ''}">${r.synced ? 'Sincronizada' : 'Sólo texto'}</em>`
    b.addEventListener('click', () => {
      for (const x of box.children) x.classList.toggle('sel', x === b)
      $('lyr-text').value = r.text
    })
    box.appendChild(b)
  }
}
const getDurOf = song => (song === currentSong && isFinite(audio.duration) ? audio.duration : 0)
for (const id of ['lyr-q-title', 'lyr-q-artist']) {
  $(id).addEventListener('input', () => {
    if (!lyrEdit) return
    clearTimeout(lyrEdit.timer)
    lyrEdit.timer = setTimeout(lyricsSearch, 450)
  })
}
// Muestra la letra que le quedó a la canción (la tuya, o si la quitaste, la de siempre)
async function applyLyrics(song, text) {
  song.lyrics = text || ''
  if (!text) {
    song.lyricsTried = false
    if (song.online) song.lyrics = (await api.netLyrics(song).catch(() => null)) || ''
    else {
      const meta = await api.readMeta(song.path).catch(() => null)
      song.lyrics = meta?.lyrics || ''
    }
  }
  if (song === currentSong) {
    buildLyrics(song.lyrics)
    if (!song.lyrics) fetchLyricsFor(song)
  }
}
async function saveLyrics(text) {
  const ed = lyrEdit
  if (!ed) return
  $('lyr-save').disabled = true
  try {
    const saved = await api.setLyrics(ed.song.path, text)
    closeLyricsEditor()
    await applyLyrics(ed.song, saved)
    notify(saved ? 'Letra guardada' : 'Letra quitada', ed.song.title || '')
  } catch (e) {
    $('lyr-msg').textContent = 'No se pudo guardar: ' + e.message
    $('lyr-msg').classList.add('err')
  } finally { $('lyr-save').disabled = false }
}
// ── Generar la letra con Whisper (como subtítulos) ──
// plain: la letra sin tiempos que ya hay (sólo se le ponen los tiempos), o '' para escribirla desde cero
let lyrGen = null   // { song, stage, pct }
function showGenPill() {
  const pill = $('lyr-gen-pill')
  if (!lyrGen) { pill.hidden = true; return }
  const { stage, pct, plain } = lyrGen
  pill.textContent = stage === 'model' ? `Preparando el modelo de voz (la primera vez se baja, ~240 MB)… ${pct}%`
    : stage === 'read' ? 'Leyendo el audio…'
    : `${plain ? 'Sincronizando' : 'Escuchando la letra de'} «${lyrGen.song.title}»… ${pct || 0}%`
  pill.hidden = false
}
api.onLyricsGenProgress?.(d => { if (lyrGen && d.path === lyrGen.song.path) { lyrGen.stage = d.stage; lyrGen.pct = d.pct; showGenPill() } })
// El audio de la canción a 16 kHz mono (lo que oye Whisper), decodificado por el navegador
async function songPcm(song) {
  let bytes
  if (song.online) {
    const r = await netStreamFor(song)
    bytes = await (await fetch(r.url)).arrayBuffer()   // spotidown://net/…: espera a que esté completa
  } else {
    const b = await api.readAudio(song.path)
    bytes = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
  }
  const buf = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes)
  const pcm = new Float32Array(buf.length)
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c)
    for (let i = 0; i < ch.length; i++) pcm[i] += ch[i] / buf.numberOfChannels
  }
  return pcm
}
// Las que Whisper escuchó y no tenían voz (instrumentales): no se vuelven a intentar
const lyrGenNone = new Set(JSON.parse(localStorage.getItem('sd.lyrGenNone') || '[]'))
// Sin letra en ningún lado: se genera sola mientras suena (una a la vez; si ya hay otra en camino, esta
// se genera la próxima vez que suene)
function autoGenerateLyrics(song) {
  if (!song || song !== currentSong || song.lyrics || lyrGenNone.has(song.path)) return
  if (lyrGen) { song.lyricsWaiting = true; if (song !== lyrGen.song) buildLyrics(''); return }   // en cuanto termine la otra
  song.lyricsWaiting = false
  generateLyrics(song, '', { auto: true })
}
async function generateLyrics(song, plain, { auto = false } = {}) {
  if (!song || !api.generateLyrics) return
  if (lyrGen) { if (!auto) notify('Ya estoy generando una letra', `Espera a que termine «${lyrGen.song.title}».`, 'err'); return }
  plain = String(plain || '').trim()
  lyrGen = { song, stage: 'read', pct: 0, plain: !!plain }
  showGenPill()
  if (song === currentSong) {
    if (!song.lyrics) buildLyrics('')   // "Generando la letra…"
    if (!auto && view.name !== 'lyrics') navigate({ name: 'lyrics' })
  }
  try {
    const pcm = await songPcm(song)
    const lrc = await api.generateLyrics(song.path, pcm, plain)
    song.lyrics = lrc || ''
    lyrGen = null
    if (song === currentSong) buildLyrics(song.lyrics)
    if (!auto) notify(plain ? 'Letra sincronizada' : 'Letra generada',
      plain ? `«${song.title}» ya se va pintando con la canción.` : `«${song.title}»: la escribió Whisper y puede tener errores; corrígela con "Cambiar letra".`)
  } catch (e) {
    lyrGen = null
    if (/no se oyó letra/.test(e.message)) {
      lyrGenNone.add(song.path)
      localStorage.setItem('sd.lyrGenNone', JSON.stringify([...lyrGenNone]))
    } else if (!auto) notify('No se pudo generar la letra', `${song.title}: ${e.message}.`, 'err')
    else console.warn('letra automática:', song.title, e.message)
    if (song === currentSong && !song.lyrics) buildLyrics('')
  } finally {
    lyrGen = null
    showGenPill()
    // la que está sonando esperaba su turno
    if (currentSong?.lyricsWaiting && currentSong !== song) autoGenerateLyrics(currentSong)
  }
}
$('lyr-gen').addEventListener('click', () => {
  const song = lyrEdit?.song, text = $('lyr-text').value
  closeLyricsEditor()
  // con letra sin tiempos en el cuadro: se sincroniza esa; si ya trae tiempos o está vacío, se escribe
  generateLyrics(song, /\[\d{1,2}:\d{2}/.test(text) ? '' : text)
})
$('lyr-save').addEventListener('click', () => saveLyrics($('lyr-text').value))
$('lyr-remove').addEventListener('click', () => saveLyrics(''))
$('lyr-cancel').addEventListener('click', closeLyricsEditor)
$('lyr-modal').addEventListener('click', e => { if (e.target === $('lyr-modal')) closeLyricsEditor() })
$('lyr-edit').addEventListener('click', () => openLyricsEditor(currentSong, 'find'))

// Lo que se está oyendo: el sonido sale del motor de audio un poco después de la posición del
// reproductor (~0.1 s en el celular), y sin esto la letra iba adelantada
const heardTime = () => Math.max(0, audio.currentTime - (audioCtx.state === 'running' ? (audioCtx.outputLatency || 0) + audioCtx.baseLatency : 0))

function syncLyrics(t, instant = false) {
  if (!lyricLines.length) return
  let idx = -1
  for (let i = 0; i < lyricLines.length; i++) {
    if (lyricLines[i].time <= t) idx = i
    else break
  }
  if (idx === curLyric) return
  curLyric = idx

  lyricLines.forEach((l, i) => {
    l.el.className = 'lyric-line' + (i < idx ? ' past' : i === idx ? ' cur' : '')
  })

  if (view.name !== 'lyrics' || idx < 0) return
  const el = lyricLines[idx].el
  const scroll = $('lyrics-scroll')
  // en escritorio la línea que suena queda a media pantalla, junto a la carátula
  const top = MOBILE_UI ? el.offsetTop - scroll.clientHeight * 0.3 : el.offsetTop - (scroll.clientHeight - el.offsetHeight) / 2
  scroll.scrollTo({ top, behavior: instant ? 'auto' : 'smooth' })
}

// ── Spectrum ──────────────────────────────────────────────────────────────────
const canvas   = $('spectrum')
const ctx2d    = canvas.getContext('2d')
const fftData  = new Uint8Array(analyser.frequencyBinCount)
const smoothed = new Float32Array(BAR_COUNT)

let _cW = 0, _cH = 0
let spectrumRafId = null

function drawSpectrum() {
  if (audio.paused) {
    ctx2d.clearRect(0, 0, _cW, _cH)
    spectrumRafId = null
    return
  }
  // escondido (en el celular no se muestra): no se dibuja en cada cuadro, sólo se revisa cada segundo
  if (!canvas.offsetWidth) { spectrumRafId = setTimeout(() => { spectrumRafId = null; drawSpectrum() }, 1000); return }
  spectrumRafId = requestAnimationFrame(drawSpectrum)

  const W = canvas.offsetWidth
  const H = canvas.offsetHeight
  if (!W || !H) return   // panel cerrado
  if (_cW !== W || _cH !== H) {
    canvas.width = _cW = W
    canvas.height = _cH = H
  }
  ctx2d.clearRect(0, 0, W, H)
  analyser.getByteFrequencyData(fftData)
  ctx2d.fillStyle = '#e8333c'

  const gap = 2
  const bw  = (W - gap * (BAR_COUNT - 1)) / BAR_COUNT
  const len = fftData.length

  for (let i = 0; i < BAR_COUNT; i++) {
    const lo = Math.floor(Math.pow(len * 0.8, i / BAR_COUNT))
    const hi = Math.ceil(Math.pow(len * 0.8, (i + 1) / BAR_COUNT))
    let peak = 0
    for (let j = lo; j < Math.min(hi, len); j++)
      if (fftData[j] > peak) peak = fftData[j]

    const target = peak / 255
    smoothed[i] = smoothed[i] > target
      ? smoothed[i] * 0.82
      : smoothed[i] * 0.25 + target * 0.75

    const bh = Math.max(smoothed[i] * H, 2)
    ctx2d.beginPath()
    ctx2d.roundRect(i * (bw + gap), H - bh, bw, bh, 2)
    ctx2d.fill()
  }
}

// ── Custom sliders ────────────────────────────────────────────────────────────
function makeSlider(trackId, onDrag, onRelease) {
  const track = $(trackId)
  const fill  = $(trackId.replace('track', 'fill'))
  const thumb = $(trackId.replace('track', 'thumb'))
  let dragging = false

  function pctFromEvent(e) {
    const r = track.getBoundingClientRect()
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))
  }

  function setVisual(pct) {
    fill.style.width = (pct * 100) + '%'
    thumb.style.left = (pct * 100) + '%'
  }

  // Pointer (dedo o mouse): con sólo eventos de mouse, en el celular la bolita no seguía el dedo
  track.style.touchAction = 'none'
  track.addEventListener('pointerdown', e => {
    if (e.button > 0) return
    dragging = true
    track.classList.add('drag')
    try { track.setPointerCapture(e.pointerId) } catch {}
    const p = pctFromEvent(e)
    setVisual(p)
    onDrag(p)
    e.preventDefault()
  })
  track.addEventListener('pointermove', e => {
    if (!dragging) return
    const p = pctFromEvent(e)
    setVisual(p)
    onDrag(p)
  })
  const end = e => {
    if (!dragging) return
    dragging = false
    track.classList.remove('drag')
    const p = pctFromEvent(e)
    setVisual(p)
    onRelease ? onRelease(p) : onDrag(p)
  }
  track.addEventListener('pointerup', end)
  track.addEventListener('pointercancel', end)
  // que arrastrar la barra no active los gestos de deslizar del reproductor (cambiar canción, cerrar)
  for (const ev of ['touchstart', 'touchmove']) track.addEventListener(ev, e => e.stopPropagation(), { passive: true })

  return { set: setVisual }
}

// Barra de progreso
const seekSlider = makeSlider(
  'seek-track',
  pct => {
    seeking = true
    $('t-cur').textContent = fmtTime(pct * getDur())
  },
  pct => {
    if (!currentSong) { seeking = false; return }
    mixer.cancel()
    audio.currentTime = pct * getDur()
    syncLyrics(heardTime())
    // la bolita se queda donde la soltaste hasta que la canción termine de brincar ahí (antes
    // regresaba un momento a la posición vieja y se veía trabada)
    const my = ++seekHold
    const done = () => { if (my === seekHold) seeking = false }
    audio.addEventListener('seeked', done, { once: true })
    setTimeout(done, 2500)
  }
)
let seekHold = 0

// Volumen
const volSlider = makeSlider('vol-track', pct => {
  if (audioCtx.state === 'suspended') audioCtx.resume()
  muted  = false
  volume = pct
  applyVolume()
}, pct => {
  volume = pct
  applyVolume()
  save('volume', volume)
})

function applyVolume() {
  const v = muted ? 0 : volume
  gainNode.gain.value = v * VOL_BOOST
  volSlider.set(v)
  $('btn-mute').innerHTML = svg(v === 0 ? I.volMute : v < 0.34 ? I.volLow : v < 0.67 ? I.volMid : I.volHigh, 18)
  $('btn-mute').title = v === 0 ? 'Activar sonido' : 'Silenciar'
}

function setVolume(v) {
  muted  = false
  volume = Math.max(0, Math.min(1, v))
  applyVolume()
  save('volume', volume)
}

// ── RAF loop (barra fluida a 60fps) ──────────────────────────────────────────
let seekRafId = null

function rafLoop() {
  if (!seeking && !audio.paused && !audio.ended) {
    const dur = getDur()
    if (dur > 0) {
      if (currentSong && countedSong !== currentSong && audio.currentTime >= Math.min(30, dur / 2)) {
        countedSong = currentSong
        countPlay(currentSong)
      }
      seekSlider.set(audio.currentTime / dur)
      $('t-cur').textContent = fmtTime(audio.currentTime)
      syncLyrics(heardTime())
    }
  }
  // 10 veces por segundo basta para la barra y la letra; antes era en cada cuadro de la pantalla
  // (120 veces por segundo a 120 Hz) y la app redibujaba sin parar: gastaba mucha batería
  if (!audio.paused && !audio.ended) {
    seekRafId = setTimeout(rafLoop, 100)
  } else {
    seekRafId = null
  }
}
// Loop starts from audio 'play' event — not called here directly

// ── Audio events ──────────────────────────────────────────────────────────────
audio.addEventListener('loadedmetadata', () => {
  $('t-tot').textContent = fmtTime(getDur())
})
audio.addEventListener('ended', () => {
  if (sleepTimer?.endOfSong) { sleepTimer = null; return }   // apagado automático
  if (mixer.busy) return   // la mezcla ya está pasando a la siguiente
  if (repeatMode !== 2) nextSong()
})
// Últimos 15 segundos de la última canción del bloque: Nat ya va armando lo que sigue
// (escribir y grabar la frase tarda de 3 a 8 s)
audio.addEventListener('timeupdate', () => {
  if (!dj.on || playContext !== DJ_CTX || upcoming(1).length || repeatMode === 2) return
  const left = audio.duration - audio.currentTime
  if (left > 0 && left <= 15) {
    dropOldPrep()
    if (staleNext(Date.now() + left * 1000)) dj.next = null   // se rehace con la hora buena
    djPrepare(left * 1000)
  }
})
audio.addEventListener('play', () => {
  setPlayState(true)
  if (!spectrumRafId) drawSpectrum()
  if (!seekRafId)     rafLoop()
})
audio.addEventListener('pause', () => setPlayState(false))   // el Canvas sigue en loop aunque pauses
audio.addEventListener('playing', () => canvasCmd('playVideo'))

// ── Media keys / control de Windows (SMTC) ────────────────────────────────────
function updateMediaSession() {
  if (!('mediaSession' in navigator) || !currentSong) return
  const s = currentSong
  navigator.mediaSession.metadata = new MediaMetadata({
    title: s.title, artist: s.artist || '', album: s.album || '',
    artwork: s.cover ? [{ src: s.cover, sizes: '400x400', type: 'image/jpeg' }] : [],
  })
}

if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession
  ms.setActionHandler('play',          () => { if (audio.paused) togglePlay() })
  ms.setActionHandler('pause',         () => userPause())
  ms.setActionHandler('previoustrack', prevSong)
  ms.setActionHandler('nexttrack',     () => userNext())
  ms.setActionHandler('seekto',        d => { mixer.cancel(); audio.currentTime = d.seekTime })
}

// ── Library ───────────────────────────────────────────────────────────────────
// Una lectura de la biblioteca a la vez (dos encimadas podían dejar la vieja al final y desaparecer
// una canción recién descargada)
let scanChain = Promise.resolve()
function scanLibrary() { return (scanChain = scanChain.then(scanLibraryNow, scanLibraryNow)) }
async function scanLibraryNow() {
  setStatus('Cargando biblioteca…')

  const [cache, files, cat] = await Promise.all([api.loadCache(), api.scanMusic(), api.netCatalog ? api.netCatalog() : null])
  if (cat && !netCatLoaded) { netCat = cat; netCatLoaded = true }   // después, lo que está en memoria manda
  // cache = { version: 1, songs: { path → { title, artist, album, duration, mtime } } }
  // files = [{ path, mtime }]

  const prevMap = songByPath
  const pathSet = new Set(files.map(f => f.path))

  // Remove deleted files from cache
  for (const p of Object.keys(cache.songs)) {
    if (!pathSet.has(p)) delete cache.songs[p]
  }

  // Build allSongs from cache instantly
  allSongs = files.map(({ path: p, mtime }) => {
    const prev = prevMap.get(p)
    if (prev && prev.mtime === mtime) return prev
    const cached = cache.songs[p]
    if (cached && cached.mtime === mtime) {
      return {
        path: p, mtime,
        title: cached.title, artist: cached.artist,
        album: cached.album, duration: cached.duration,
        cover: cached.cover || null, lyrics: ''   // (en el celular viene la carátula guardada)
      }
    }
    return {
      path: p, mtime,
      title: fileName(p).replace(/\.(mp3|m4a|flac|ogg|opus|wav|aac|webm)$/i, '').replace(/^\d+\s*[-–.]\s*/, ''),
      artist: '', album: '', duration: 0, cover: null, lyrics: ''
    }
  })
  // Las de internet que están en tu biblioteca (sin descargar)
  for (const [p, m] of Object.entries(netCat.songs)) allSongs.push(prevMap.get(p) || netSongFromCatalog(p, m))
  songByPath  = new Map(allSongs.map(s => [s.path, s]))
  for (const [p, m] of Object.entries(netSeen)) if (!songByPath.has(p)) songByPath.set(p, prevMap.get(p) || netSongFromCatalog(p, m))
  groupsCache = null
  refreshLibraryViews()
  setStatus(`${allSongs.length} canciones`)

  // Only read new/modified MP3s, 8 at a time in parallel
  const uncached = files.filter(({ path: p, mtime }) => {
    const c = cache.songs[p]
    return !c || c.mtime !== mtime
  })

  const BATCH = 8
  for (let i = 0; i < uncached.length; i += BATCH) {
    setStatus(`Leyendo metadatos… ${i}/${uncached.length}`)
    await Promise.all(
      uncached.slice(i, i + BATCH).map(async ({ path: p, mtime }) => {
        const meta = await api.readMeta(p)
        const song = songByPath.get(p)
        if (!song) return
        const found = song.lyrics   // la que ya se encontró en lrclib no se pisa con la vacía del archivo
        Object.assign(song, meta, { mtime, metaLoaded: true })
        if (!meta.lyrics && found) song.lyrics = found
        cache.songs[p] = {
          title: meta.title, artist: meta.artist,
          album: meta.album, duration: meta.duration, mtime
        }
        if (song === currentSong) {
          updateNowPlaying(song)
          setCover(meta.cover)
          buildLyrics(meta.lyrics)
        }
      })
    )
    scheduleRender()
  }

  await api.saveCache(cache)

  if (uncached.length) {
    groupsCache = null
    refreshLibraryViews()
  }
  setStatus(`${allSongs.length} canciones`)
  analyzeAudio(files)
  tagLibrary()
  prepareWelcome()
}

function refreshLibraryViews() {
  renderSidebar()
  const kind = viewKind(view)
  if (kind === 'home') buildHome()
  else if (kind === 'search') buildSearch()
  else if (kind === 'browse') buildBrowse()
  else if (kind === 'collection') openCollection(true)
}

// "Explorar todo": tarjetas de géneros y moods (en el celular es la pestaña Buscar, mobile-ui.js)
function buildBrowse() {
  const gg = getGenreGroups()
  $('browse-cards').innerHTML = [...gg.genres, ...gg.moods].map(g =>
    `<button class="browse-card" data-genre="${esc(g.key)}" style="background:${rgb(g.color)}"><span>${esc(g.name)}</span><div></div></button>`).join('') ||
    '<p class="empty-msg">Tus géneros aparecen aquí cuando se clasifique tu música.</p>'
  const all = [...gg.genres, ...gg.moods]
  $('browse-cards').querySelectorAll('.browse-card div').forEach((el, i) => fillCover(el, all[i].songs, I.note))
}

// ── Eventos de la UI ──────────────────────────────────────────────────────────
$('btn-min').addEventListener('click',   () => api.winMinimize())
$('btn-max').addEventListener('click',   () => api.winMaximize())
$('btn-close').addEventListener('click', () => api.winClose())

$('btn-play').addEventListener('click',    togglePlay)
$('btn-prev').addEventListener('click',    prevSong)
$('btn-next').addEventListener('click',    () => userNext())
$('btn-shuffle').addEventListener('click', toggleShuffle)
$('btn-repeat').addEventListener('click',  toggleRepeat)
$('btn-mute').addEventListener('click',    () => {
  if (volume === 0) { volume = 0.5; muted = false }
  else muted = !muted
  applyVolume()
})

$('btn-np').addEventListener('click',      () => setRight('np'))
$('btn-queue').addEventListener('click',   () => setRight('queue'))
$('rp-close').addEventListener('click',    () => setRight(rightMode))
$('np-open-queue').addEventListener('click', () => setRight('queue'))
// La carátula abre la vista grande (carátula y letra en medio); otra vez, regresa
$('bar-cover').addEventListener('click',   () => { if (view.name === 'lyrics') goBack(); else navigate({ name: 'lyrics' }) })
$('bar-like').addEventListener('click',    () => toggleLike(currentSong))
$('np-like').addEventListener('click',     () => toggleLike(currentSong))

const openCurrentAlbum = () => { if (currentSong) navigate({ name: 'album', key: albumKey(currentSong) }) }
$('bar-song-title').addEventListener('click', openCurrentAlbum)
$('np-title').addEventListener('click',       openCurrentAlbum)
$('lyr-title').addEventListener('click',      openCurrentAlbum)

$('btn-lyrics').addEventListener('click', () => {
  if (view.name === 'lyrics') goBack()
  else navigate({ name: 'lyrics' })
})

$('btn-home').addEventListener('click', () => navigate({ name: 'home' }))
$('app-logo').addEventListener('click', () => navigate({ name: 'home' }))
$('btn-back').addEventListener('click', goBack)
$('btn-fwd').addEventListener('click',  goForward)

$('col-play').addEventListener('click',        playCurrentView)
$('col-sticky-play').addEventListener('click', playCurrentView)
// Aleatorio de la página: si no está sonando esta lista, la arranca en aleatorio (como Spotify);
// si ya está sonando, sólo prende o apaga el modo aleatorio
$('col-shuffle').addEventListener('click', () => {
  if (playContext?.key === viewKey(view) && currentSong) { toggleShuffle(); return }
  if (!shuffle) toggleShuffle()
  playList(viewSongs, null, { key: viewKey(view), title: viewTitle })
})

document.querySelectorAll('.sb-chips .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    libFilter = libFilter === chip.dataset.filter ? 'all' : chip.dataset.filter
    save('libFilter', libFilter)
    renderSidebar()
  })
})

// Links a artista / álbum / género en cualquier parte de la UI
document.addEventListener('click', e => {
  const a = e.target.closest('[data-artist]')
  if (a) { e.stopPropagation(); navigate({ name: 'artist', key: a.dataset.artist }); return }
  const al = e.target.closest('[data-album]')
  if (al) { e.stopPropagation(); navigate({ name: 'album', key: al.dataset.album }); return }
  const ge = e.target.closest('[data-genre]')
  if (ge) { e.stopPropagation(); navigate({ name: 'genre', key: ge.dataset.genre }) }
}, true)

$('np-radio').innerHTML = svg(I.radio, 18)
$('np-radio').addEventListener('click', () => startRadio(currentSong))

// Para la versión de celular (mobile-ui.js), que no ve las variables de este archivo
window.sd = {
  // El color de fondo de la página sacado de una imagen (la foto del artista en el celular)
  heroFromImage: src => { const vk = viewKey(view); coverColor(src).then(col => { if (viewKey(view) === vk) setHeroColor(tone(col, 0.32)) }) },
  get currentSong() { return currentSong },
  get playContext() { return playContext },
  get shuffle() { return shuffle },
  get lyricNow() { return curLyric >= 0 ? lyricLines[curLyric]?.text || '' : '' },
  get lyricLines() { return lyricLines },   // [{ time, text }] si la letra trae tiempos
  get lyricIdx() { return curLyric },
  get allSongs() { return allSongs },
  get sleepTimer() { return sleepTimer && sleepLabel() },
  openSongMenu: (...a) => openSongMenu(...a), addToQueue: s => addToQueue(s),
  moveUpcoming: (a, b) => moveUpcoming(a, b), setSleepTimer: m => setSleepTimer(m),
  openSleepMenu: () => openSleepMenu(), toggleShuffle: () => toggleShuffle(),
  get dj() { return { on: dj.on, ai: dj.ai, speaking: dj.speaking, thinking: dj.thinking, vibe: dj.vibe?.name || '' } },
  djStart: () => djStart(), djStop: () => djStop(), djSwitch: from => djSwitch(from), djAsk: t => djAsk(t),
  startOrb: () => startOrb(),
}

// ── Menú contextual (clic derecho en una canción) ────────────────────────────
const ctxMenu = $('ctx-menu')

function openSongMenu(song, x, y) {
  const liked = likedPaths.has(song.path)
  const items = [
    ['like',  liked ? 'Quitar de Tus me gusta' : 'Agregar a Tus me gusta'],
    ['queue', 'Agregar a la fila'],
    ...(song.online ? [netCat.songs[song.path] ? ['netdel', 'Quitar de tu biblioteca'] : ['netadd', 'Agregar a tu biblioteca']] : []),
    ...(song.online && api.netDownload ? [['netdl', netDownloading.has(song.path) ? `Descargando… ${netDownloading.get(song.path)}%` : 'Descargar']] : []),
    ['goqueue', 'Ir a la fila'],
    ...(splitArtists(song.artist).length ? [['artist', 'Ir al artista']] : []),
    ['album', 'Ir al álbum'],
    ['radio', 'Ir a radio de la canción'],
    ['sleep', 'Apagado automático' + (sleepTimer ? ' • ' + sleepLabel() : '')],
  ]
  const genres = (song.genres || []).map(id => GENRE_BY_ID.get(id).name).join(', ')
  ctxMenu.innerHTML = items.map(([k, t]) => `<button data-act="${k}">${esc(t)}</button>`).join('') +
    `<div class="ctx-info">${genres ? 'Géneros: ' + esc(genres) : (lfm.ready ? 'Sin género detectado' : 'Conecta Last.fm para ver géneros')}</div>`
  ctxMenu._song = song
  ctxMenu.hidden = false
  const r = ctxMenu.getBoundingClientRect()
  ctxMenu.style.left = Math.min(x, innerWidth - r.width - 8) + 'px'
  ctxMenu.style.top  = Math.min(y, innerHeight - r.height - 8) + 'px'
}

function closeMenu() { ctxMenu.hidden = true; ctxMenu._song = null }

// Opciones del apagado automático (en el mismo menú)
function openSleepMenu() {
  const opts = [[5, '5 minutos'], [10, '10 minutos'], [15, '15 minutos'], [30, '30 minutos'],
                [45, '45 minutos'], [60, '1 hora'], [-1, 'Al terminar la canción'],
                ...(sleepTimer ? [[0, 'Desactivar apagado automático']] : [])]
  ctxMenu.innerHTML = '<div class="ctx-info">Apagado automático' + (sleepTimer ? ' • ' + esc(sleepLabel()) : '') + '</div>' +
    opts.map(([m, t]) => `<button data-sleep="${m}">${t}</button>`).join('')
  ctxMenu._song = null
  ctxMenu.hidden = false
}
ctxMenu.addEventListener('click', e => {
  const b = e.target.closest('[data-sleep]')
  if (!b) return
  closeMenu()
  setSleepTimer(+b.dataset.sleep)
})

ctxMenu.addEventListener('click', e => {
  const b = e.target.closest('[data-act]')
  const s = ctxMenu._song
  if (!b || !s) return
  closeMenu()
  if (b.dataset.act === 'radio')  startRadio(s)
  if (b.dataset.act === 'queue')  addToQueue(s)
  if (b.dataset.act === 'netadd') netKeep(s)
  if (b.dataset.act === 'netdel') netForget(s)
  if (b.dataset.act === 'netdl')  netDownload(s)
  if (b.dataset.act === 'goqueue') { if (rightMode !== 'queue') setRight('queue') }
  if (b.dataset.act === 'sleep')  openSleepMenu()
  if (b.dataset.act === 'like')   toggleLike(s)
  if (b.dataset.act === 'artist') navigate({ name: 'artist', key: splitArtists(s.artist)[0].toLowerCase() })
  if (b.dataset.act === 'album')  navigate({ name: 'album', key: albumKey(s) })
})

vsList.addEventListener('contextmenu', e => {
  const li = e.target.closest('li.tr')
  if (!li) return
  e.preventDefault()
  selectedIdx = +li.dataset.idx
  renderList()
  openSongMenu(viewSongs[selectedIdx], e.clientX, e.clientY)
})
for (const id of ['bar-cover', 'np-cover', 'lyr-cover']) {
  $(id).addEventListener('contextmenu', e => {
    if (!currentSong) return
    e.preventDefault()
    openSongMenu(currentSong, e.clientX, e.clientY)
  })
}
document.addEventListener('mousedown', e => { if (!ctxMenu.hidden && !ctxMenu.contains(e.target)) closeMenu() })
document.addEventListener('scroll', closeMenu, true)
window.addEventListener('blur', closeMenu)

// ── Ajustes: API key de Last.fm ───────────────────────────────────────────────
function openSettings() {
  $('settings').hidden = false
  $('lfm-msg').textContent = lfm.lastfm ? 'Last.fm ya está conectado. Pega otra key sólo si quieres cambiarla.'
    : lfm.ready ? 'Sin key, los géneros salen de Claude y la radio de Deezer (gratis).' : ''
  $('gem-msg').textContent = ''
  $('claude-msg').textContent = ''
  $('claude-msg').className = 'modal-msg'
  api.geminiStatus().then(s => {
    $('gem-msg').textContent = s.gemini ? 'Gemini ya está conectado. Pega otra key sólo si quieres cambiarla.' : ''
    $('claude-on').checked = !!s.claude
  })
  $('dj-name').value = userName
  $('dj-city').value = djCity
  $('canvas-on').checked = canvasOn
  $('mix-on').checked = mixOn
  $('net-save-row').hidden = !api.netStream
  $('net-save').checked = load('netQuality', 'normal') === 'ahorro'
  $('net-auto-row').hidden = !api.netDownload
  $('net-auto').checked = netAutoOn
  $('lfm-msg').className = $('gem-msg').className = 'modal-msg'
  $('lfm-key').value = $('gem-key').value = ''
  $('settings-adv').open = false
}
function closeSettings() { $('settings').hidden = true }

// Guarda nombre y bienvenida, y sólo las keys que se escribieron (cada una se comprueba antes)
async function saveSettings() {
  userName = $('dj-name').value.trim()
  if ($('dj-city').value.trim() !== djCity) {
    djCity = $('dj-city').value.trim()
    save('djCity', djCity)
    refreshWeather()
  }
  save('userName', userName)
  const lk = $('lfm-key').value.trim(), gk = $('gem-key').value.trim()
  if (!lk && !gk) { closeSettings(); return }
  $('lfm-save').disabled = true
  let ok = true
  for (const [key, msgId, set, after] of [
    [lk, 'lfm-msg', api.lastfmSetKey, () => tagLibrary()],
    [gk, 'gem-msg', api.geminiSetKey, () => { dj.ai = true; renderDjPanel() }],
  ]) {
    if (!key) continue
    const msg = $(msgId)
    msg.textContent = 'Comprobando…'
    msg.className = 'modal-msg'
    const r = await set(key)
    if (r.ok) { msg.textContent = '¡Conectado!'; after() }
    else { ok = false; msg.textContent = r.error; msg.className = 'modal-msg err'; $('settings-adv').open = true }
  }
  $('lfm-save').disabled = false
  if (ok) closeSettings()
}

$('btn-settings').addEventListener('click', openSettings)
$('net-save').addEventListener('change', e => save('netQuality', e.target.checked ? 'ahorro' : 'normal'))
$('net-auto').addEventListener('change', e => { netAutoOn = e.target.checked; save('netAutoDl', netAutoOn); if (netAutoOn) netAutoDownload() })
$('claude-on').addEventListener('change', async e => {
  const box = e.target, on = box.checked
  box.disabled = true
  $('claude-msg').className = 'modal-msg'
  $('claude-msg').textContent = on ? 'Conectando con Claude…' : ''
  const r = await api.claudeSetOn(on)
  box.disabled = false
  if (!r.ok) { box.checked = !on; $('claude-msg').className = 'modal-msg err'; $('claude-msg').textContent = r.error; return }
  $('claude-msg').textContent = on ? 'Claude ya es el cerebro del DJ.' : ''
  dj.ai = (await api.geminiStatus()).hasKey
  renderDjPanel()
})
$('mix-on').addEventListener('change', e => {
  mixOn = e.target.checked
  save('mixOn', mixOn)
  if (!mixOn) mixer.cancel()
})
$('canvas-on').addEventListener('change', e => {
  canvasOn = e.target.checked
  save('canvasOn', canvasOn)
  updateCanvas()
})
$('lfm-cancel').addEventListener('click', closeSettings)
$('lfm-save').addEventListener('click', saveSettings)
$('lfm-create').addEventListener('click', () => api.openExternal('https://www.last.fm/api/account/create'))
$('gem-create').addEventListener('click', () => api.openExternal('https://aistudio.google.com/apikey'))
for (const id of ['lfm-key', 'gem-key']) {
  $(id).addEventListener('keydown', e => {
    if (e.key === 'Enter') saveSettings()
    if (e.key === 'Escape') closeSettings()
  })
}
$('settings').addEventListener('mousedown', e => { if (e.target === $('settings')) closeSettings() })

// Los botones no se quedan con el foco: así la barra espaciadora no los "pulsa"
document.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault() })

// Botones laterales del mouse (atrás / adelante)
document.addEventListener('mouseup', e => {
  if (e.button === 3) goBack()
  if (e.button === 4) goForward()
})

// ── Búsqueda ──────────────────────────────────────────────────────────────────
let searchTimer = null

$('search').addEventListener('input', () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    const q = $('search').value.trim()
    $('search-clear').hidden = !q
    if (q) {
      if (view.name === 'search') { view = { name: 'search', q }; buildSearch() }
      else navigate({ name: 'search', q })
    } else if (view.name === 'search') {
      goBack()
    }
  }, 250)
})

$('search').addEventListener('keydown', e => {
  if (e.key === 'Enter' && view.name === 'search' && searchSongs.length) playSongAlone(searchSongs[0])
  if (e.key === 'Escape') e.target.blur()
})

$('search-clear').addEventListener('click', e => {
  e.preventDefault()
  $('search').value = ''
  $('search-clear').hidden = true
  if (view.name === 'search') goBack()
})

// ── Atajos de teclado ─────────────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  // con la ventana de la letra abierta los atajos no aplican (ahí se escribe); Escape la cierra
  if (!$('lyr-modal').hidden) { if (e.key === 'Escape') closeLyricsEditor(); return }
  if (e.ctrlKey && (e.key === 'f' || e.key === 'l' || e.key === 'k')) {
    e.preventDefault()
    $('search').focus()
    $('search').select()
    return
  }
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
  if (e.key === 'Escape' && !ctxMenu.hidden) { closeMenu(); return }
  if (e.key === 'Escape' && !$('settings').hidden) { closeSettings(); return }

  if (e.code === 'Space') { e.preventDefault(); togglePlay() }
  else if (e.ctrlKey && e.key === 'ArrowRight') nextSong()
  else if (e.ctrlKey && e.key === 'ArrowLeft')  prevSong()
  else if (e.ctrlKey && e.key === 'ArrowUp')    { e.preventDefault(); setVolume(volume + 0.1) }
  else if (e.ctrlKey && e.key === 'ArrowDown')  { e.preventDefault(); setVolume(volume - 0.1) }
  else if (e.altKey && e.key === 'ArrowLeft')   goBack()
  else if (e.altKey && e.key === 'ArrowRight')  goForward()
  else if (e.key === 'Enter' && selectedIdx >= 0 && viewKind(view) === 'collection') playFromView(selectedIdx)
})

// ── Start ─────────────────────────────────────────────────────────────────────
setPlayState(false)
audioIdleCheck()
applyVolume()
updateLikeButtons()
setCover(null)
buildLyrics('')
renderRight()
renderView()

api.onLibraryChanged(() => {
  setStatus('Actualizando…')
  scanLibrary()
})
scanLibrary()

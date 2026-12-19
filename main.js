const { app, BrowserWindow, ipcMain, shell, nativeImage, utilityProcess, session, webFrameMain, protocol } = require('electron')
const os = require('os')
const path = require('path')
const fs   = require('fs')
const createLastfm = require('./lastfm')
const createGemini = require('./gemini')
const createClaude = require('./claude')
const createMusicInfo = require('./musicinfo')
const createInternet = require('./internet')
const createArtistInfo = require('./artist-info')
const createCoversHd = require('./covers-hd')
const saveJson = require('./save-json')
const { fork } = require('child_process')
const { buildLrc } = require('./lyrics-gen')
const { fileURLToPath } = require('url')

// ── Quién puede pedirle cosas a esta parte de la app ──────────────────────────
// Sólo la página de la app (su index.html, en el marco principal de su ventana). Si algún día otra página
// llegara a cargarse ahí (un enlace, un video incrustado, una falla de seguridad en la interfaz), no podría
// leer archivos ni usar las llaves guardadas
const APP_PAGE = path.join(__dirname, 'index.html')
function trusted(e) {
  const f = e.senderFrame
  if (!f || f !== e.sender.mainFrame || !f.url.startsWith('file:')) return false
  try { return fileURLToPath(f.url.split(/[?#]/)[0]) === APP_PAGE } catch { return false }
}
const refuse = (ch, e) => console.warn('canal rechazado:', ch, 'desde', e.senderFrame?.url || '(sin marco)')
function handle(ch, fn) {
  ipcMain.handle(ch, (e, ...a) => { if (!trusted(e)) { refuse(ch, e); throw new Error('no permitido') } return fn(e, ...a) })
}
function on(ch, fn) {
  ipcMain.on(ch, (e, ...a) => { if (!trusted(e)) { refuse(ch, e); return } fn(e, ...a) })
}

// ── Qué archivos se pueden leer ───────────────────────────────────────────────
// Sólo canciones: dentro de tu carpeta de música (o las que encontró su escaneo, aunque sean accesos
// directos a otro lado). Una ruta cualquiera ("/home/…/.ssh/id_rsa", "../../") se rechaza
const inside = (dir, p) => { const r = path.relative(dir, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r) }
function songFile(p) {
  if (typeof p !== 'string' || p.length > 4096 || p.includes('\0') || !path.isAbsolute(p) || path.resolve(p) !== p || !AUDIO_EXT.test(p)) return false
  if (knownMtimes.has(p)) return true
  if (!inside(MUSIC_DIR, p)) return false
  try { return inside(fs.realpathSync(MUSIC_DIR), fs.realpathSync(p)) } catch { return true }   // (todavía no existe: no hay nada que leer)
}
function needSong(p) { if (!songFile(p)) throw new Error('archivo no permitido'); return p }

// Pruebas de la interfaz (test/ui.test.js): datos y música en carpetas aparte, ventana escondida y sin
// sonido, para no tocar tu biblioteca ni lo que tienes guardado
const TEST = !!process.env.SPOTIDOWN_TEST
// Tus datos siempre en ~/.config/music-player: instalada (.deb) se llamaría "Spotidown" y no los encontraría
app.setPath('userData', process.env.SPOTIDOWN_DATA || path.join(app.getPath('appData'), 'music-player'))
if (process.env.SPOTIDOWN_MUSIC) app.setPath('music', process.env.SPOTIDOWN_MUSIC)
if (TEST) app.commandLine.appendSwitch('mute-audio')

const MUSIC_DIR = app.getPath('music')
const CACHE_PATH = path.join(app.getPath('userData'), 'music-cache.json')
const lastfm = createLastfm(app.getPath('userData'))
const gemini = createGemini(app.getPath('userData'))
const claude = createClaude(app.getPath('userData'))
// Sin key de Last.fm: Deezer (similares) + Claude (géneros y mood)
const musicinfo = createMusicInfo(app.getPath('userData'), claude)
const voice  = require('./voice')(app.getPath('userData'))
// Música de internet, foto del artista y carátulas grandes (lo que antes sólo tenía el celular)
const internet = createInternet({ dir: app.getPath('userData'), musicDir: MUSIC_DIR, onProgress: p => toRenderer('net-progress', p) })
const artistInfo = createArtistInfo(app.getPath('userData'))
const hdCover = createCoversHd(app.getPath('userData'), { readPicture, toJpeg })

// Lo que se toma como música (antes sólo .mp3; las descargas de internet son .m4a)
const AUDIO_EXT = /\.(mp3|m4a|flac|ogg|opus|wav|aac|webm)$/i
const baseTitle = p => path.basename(p).replace(AUDIO_EXT, '')

// spotidown://net/<id>: el audio de internet pasa por la app (directo de YouTube el motor de audio lo deja mudo)
protocol.registerSchemesAsPrivileged([
  { scheme: 'spotidown', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
])

// Una sola ventana: abrirla otra vez (o un enlace spotidownapp://… del clic derecho en el ícono) le avisa
// a la que ya está. Si el enlace es el que abre la app, se guarda hasta que la interfaz lo pida
const linkIn = argv => argv.find(a => /^spotidownapp:/i.test(a)) || null
let firstLink = linkIn(process.argv)
const mainInstance = app.requestSingleInstanceLock()
if (!mainInstance) app.quit()
app.on('second-instance', (_, argv) => {
  const win = BrowserWindow.getAllWindows()[0], link = linkIn(argv)
  if (!win) return
  if (link) toRenderer('open-link', link)
  else { if (win.isMinimized()) win.restore(); win.focus() }
})
handle('first-link', () => { const l = firstLink; firstLink = null; return l })

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 800,
    minWidth: 800, minHeight: 560,
    frame: false,
    title: 'Spotidown',
    backgroundColor: '#000000',
    show: !TEST,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,         // la página no toca Node ni archivos: todo pasa por los canales de arriba
      webviewTag: false,
      backgroundThrottling: !TEST,   // escondida, sin esto los relojes de la página van lentos
    }
  })
  win.loadFile('index.html')
  // La ventana sólo muestra la app: ni se va a otra página ni abre ventanas nuevas (los enlaces van al
  // navegador con openExternal, que sólo acepta https)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => {
    try { if (url.startsWith('file:') && fileURLToPath(url.split(/[?#]/)[0]) === APP_PAGE) return } catch {}
    e.preventDefault()
  })
  win.webContents.on('will-attach-webview', e => e.preventDefault())
  // Si la ventana truena (memoria, video) se vuelve a abrir sola; máximo 3 veces en 5 min
  let crashes = []
  win.webContents.on('render-process-gone', (_, d) => {
    console.error('la ventana se cerró:', d.reason)
    crashes = crashes.filter(t => Date.now() - t < 5 * 60000)
    if (d.reason === 'clean-exit' || d.reason === 'killed' || crashes.length >= 3) return
    crashes.push(Date.now())
    win.webContents.reload()
  })
  // Canvas: dentro del reproductor de YouTube se esconde todo lo suyo (ícono de pausa al
  // brincar, títulos, logos, subtítulos, sugerencias, círculo de carga) y el pedazo se repite
  // directo en el <video> (sin comandos, que hacen aparecer los íconos)
  win.webContents.on('did-frame-finish-load', (_, isMain, pid, rid) => {
    if (isMain) return
    const f = webFrameMain.fromId(pid, rid)
    if (!f || !/youtube-nocookie\.com\/embed\//.test(f.url)) return
    const at = Number(new URL(f.url).searchParams.get('start')) || 0
    const len = Math.max(4, (Number(new URL(f.url).searchParams.get('end')) || at + 11) - at - 2)
    f.executeJavaScript(`(() => {
      const st = document.createElement('style')
      // Se esconde todo menos el video y lo que lo contiene (la interfaz de YouTube cambia de
      // nombres seguido: player-controls, play-pause-icon, spinner, ytp-…)
      st.textContent = 'body *:not(video):not(:has(video)){display:none!important}'
      document.head.appendChild(st)
      setInterval(() => {
        const v = document.querySelector('video')
        if (v && v.currentTime >= ${at + len} - 0.2) v.currentTime = ${at}
      }, 100)
    })()`).catch(() => {})
  })
}

app.whenReady().then(() => {
  if (!mainInstance) return
  protocol.handle('spotidown', req => internet.handle(req))
  // Permisos: el micrófono (manos libres y dictado), copiar el código de "Escuchar con amigos" y lo que pida
  // el video de fondo de YouTube. Nada más (ubicación, cámara, notificaciones, USB…)
  const allowed = (perm, origin, details = {}) =>
    (perm === 'media' && !(details.mediaTypes || []).includes('video') && origin.startsWith('file:')) ||
    (perm === 'clipboard-sanitized-write' && origin.startsWith('file:')) ||
    (perm === 'mediaKeySystem' && /^https:\/\/www\.youtube-nocookie\.com/.test(origin))
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => cb(allowed(perm, details.requestingUrl || wc.getURL(), details)))
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin, details) => allowed(perm, origin || details?.requestingUrl || '', details))
  // El reproductor incrustado de YouTube no carga sin "Referer" (la app es file://)
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['*://*.youtube-nocookie.com/*', '*://*.youtube.com/*'] },
    (d, cb) => { d.requestHeaders.Referer = 'https://spotidown.local/'; cb({ requestHeaders: d.requestHeaders }) })
  createWindow()
  createShortcut()
  watchMusicDir()
})
app.on('window-all-closed', () => app.quit())
// Lo que ya estaba guardado también queda sólo para tu usuario (antes cualquiera en la compu podía leer tus llaves)
app.whenReady().then(() => {
  const dir = app.getPath('userData')
  fs.promises.readdir(dir).then(list => Promise.all(list.filter(f => /\.(json|log)$/.test(f))
    .map(f => fs.promises.chmod(path.join(dir, f), 0o600).catch(() => {})))).catch(() => {})
})
app.on('before-quit', () => { lastfm.flush(); musicinfo.flush(); artistInfo.flush(); saveAudio(); saveMix() })

// ── Acceso directo en escritorio ──────────────────────────────────────────────
// Acceso directo en el escritorio: sólo existe en Windows (.lnk). En Linux el lanzador lo pone el
// instalador (.deb) y antes tronaba en cada arranque
function createShortcut() {
  if (process.platform !== 'win32') return
  try {
    const desktop  = app.getPath('desktop')
    const shortcut = path.join(desktop, 'Music Player.lnk')
    if (!fs.existsSync(shortcut)) {
      shell.writeShortcutLink(shortcut, {
        target:      process.execPath,
        args:        `"${app.getAppPath()}"`,
        description: 'Music Player',
        iconPath:    process.execPath,
        iconIndex:   0,
      })
    }
  } catch (e) { console.error('createShortcut error:', e.message) }
}

// ── Watcher: recarga cuando se añade música ───────────────────────────────────
// mtime de cada canción según el último escaneo. En Windows fs.watch también avisa
// cuando un archivo sólo se LEE (fecha de último acceso), así que se compara el
// mtime para no re-escanear la biblioteca cada vez que se analiza una canción.
const knownMtimes = new Map()

function watchMusicDir() {
  let debounce = null
  const notify = () => {
    clearTimeout(debounce)
    debounce = setTimeout(() => {
      const win = BrowserWindow.getAllWindows()[0]
      if (win) win.webContents.send('library-changed')
    }, 3000)
  }
  try {
    fs.watch(MUSIC_DIR, { recursive: true }, (_, filename) => {
      if (!filename || !AUDIO_EXT.test(filename)) return
      const full = path.join(MUSIC_DIR, filename)
      fs.promises.stat(full)
        .then(st => { if (knownMtimes.get(full) !== st.mtimeMs) notify() })
        .catch(() => { if (knownMtimes.has(full)) notify() })   // se borró o se renombró
    })
  } catch (e) { console.error('watchMusicDir error:', e.message) }
}

// ── IPC: devolver directorio de música al renderer ────────────────────────────
handle('get-music-dir', () => MUSIC_DIR)

// ── IPC: caché de metadata ────────────────────────────────────────────────────
handle('load-cache', async () => {
  try {
    const data = await fs.promises.readFile(CACHE_PATH, 'utf8')
    return JSON.parse(data)
  } catch {
    return { version: 1, songs: {} }
  }
})

handle('save-cache', async (_, cache) => {
  if (!cache || typeof cache !== 'object' || typeof cache.songs !== 'object') return
  try {
    saveJson(CACHE_PATH, cache)
  } catch (e) {
    console.error('save-cache error:', e.message)
  }
})

// ── IPC: escanear directorio de música ───────────────────────────────────────
handle('scan-music', async () => {
  if (!fs.existsSync(MUSIC_DIR)) return []
  const results = []
  async function walk(d) {
    try {
      const entries = await fs.promises.readdir(d, { withFileTypes: true })
      for (const entry of entries) {
        const full = path.join(d, entry.name)
        if (entry.isDirectory()) {
          await walk(full)
        } else if (AUDIO_EXT.test(entry.name)) {
          try {
            const stat = await fs.promises.stat(full)
            results.push({ path: full, mtime: stat.mtimeMs })
          } catch {
            results.push({ path: full, mtime: 0 })
          }
        }
      }
    } catch (e) { console.error('scan-music walk error:', d, e.message) }
  }
  await walk(MUSIC_DIR)
  results.sort((a, b) => a.path.localeCompare(b.path))
  knownMtimes.clear()
  for (const r of results) knownMtimes.set(r.path, r.mtime)
  return results
})

// Portadas reducidas a 400px en JPEG: una portada incrustada puede pesar varios MB
// y se guarda en memoria para cada canción de la biblioteca
function coverToDataUrl(pic) {
  const buf = Buffer.from(pic.data)
  try {
    const img = nativeImage.createFromBuffer(buf)
    if (!img.isEmpty()) {
      const out = img.getSize().width > 400 ? img.resize({ width: 400, quality: 'good' }) : img
      return 'data:image/jpeg;base64,' + out.toJPEG(85).toString('base64')
    }
  } catch {}
  return `data:${pic.format};base64,${buf.toString('base64')}`
}

// Para las carátulas en HD: la incrustada tal cual, y achicada a lo mucho a `max` px de ancho
async function readPicture(filePath) {
  const { parseFile } = await import('music-metadata')
  const pic = (await parseFile(filePath, { duration: false, skipCovers: false })).common.picture?.[0]
  return pic ? Buffer.from(pic.data) : null
}
function toJpeg(buf, max) {
  const img = nativeImage.createFromBuffer(buf)
  if (img.isEmpty()) return null
  const out = img.getSize().width > max ? img.resize({ width: max, quality: 'best' }) : img
  return { width: out.getSize().width, jpg: out.toJPEG(90) }
}

// Descargada de internet: título, artista, álbum, carátula y letra guardados al bajarla
function withNetMeta(filePath, m) {
  const mine = internet.myLyrics(filePath)   // la letra que pusiste tú va antes que la del archivo
  if (mine) m.lyrics = mine
  const d = internet.metaFor(filePath)
  if (!d) return m
  Object.assign(m, { title: d.title || m.title, artist: d.artist || m.artist, album: d.album || m.album })
  if (!m.cover && d.cover) { try { m.cover = coverToDataUrl({ data: fs.readFileSync(d.cover), format: 'image/jpeg' }) } catch {} }
  if (!m.lyrics && d.lyrics) m.lyrics = d.lyrics
  return m
}

// ── IPC: leer metadata de una canción ────────────────────────────────────────
handle('read-meta', async (_, filePath) => withNetMeta(filePath, await readMeta(needSong(filePath))))
async function readMeta(filePath) {
  try {
    const { parseFile } = await import('music-metadata')
    const meta = await parseFile(filePath, { duration: true, skipCovers: false })
    const tag  = meta.common

    const coverBase64 = tag.picture?.length ? coverToDataUrl(tag.picture[0]) : null

    // Buscar letras en múltiples lugares
    let lyrics = ''

    // 1) common.lyrics (estructura varía por versión)
    if (tag.lyrics?.length) {
      const l = tag.lyrics[0]
      lyrics = typeof l === 'string' ? l : (l?.text || '')
    }

    // 2) Tags nativos — buscar USLT en ID3v2.x
    if (!lyrics) {
      for (const fmt of Object.keys(meta.native || {})) {
        const uslt = meta.native[fmt].find(t => t.id === 'USLT')
        if (uslt) {
          const v = uslt.value
          lyrics = typeof v === 'string' ? v : (v?.text || '')
          break
        }
      }
    }

    return {
      title:    tag.title  || baseTitle(filePath).replace(/^\d+\s*[-–.]\s*/, ''),
      artist:   (tag.artists || [tag.artist]).filter(Boolean).join(', ') || '',
      album:    tag.album  || '',
      duration: meta.format.duration || 0,
      cover:    coverBase64,
      lyrics: typeof lyrics === 'string' ? lyrics : '',
    }
  } catch (e) {
    console.error('read-meta ERROR:', filePath, e.message)
    return { title: baseTitle(filePath), artist: '', album: '', duration: 0, cover: null, lyrics: '' }
  }
}

// ── IPC: Last.fm (géneros y radio) ───────────────────────────────────────────
// hasKey: hay de dónde sacar géneros y similares (Last.fm con key, o si no Deezer + Claude)
// lastfm: si la key de Last.fm está puesta; source: el nombre que se muestra
handle('lastfm-status',  () => ({ hasKey: true, lastfm: lastfm.hasKey(), source: lastfm.hasKey() ? 'Last.fm' : 'Deezer y Claude' }))
handle('lastfm-set-key', (_, key) => lastfm.setKey(key))
handle('lastfm-cached',  () => lastfm.hasKey() ? lastfm.cached() : musicinfo.cached())
handle('lastfm-tags',    (_, q) => lastfm.hasKey() ? lastfm.tags(q) : musicinfo.tags(q))
handle('lastfm-similar', (_, q) => lastfm.hasKey() ? lastfm.similar(q) : musicinfo.similar(q))
// Artistas parecidos a uno ("A los fans también les gusta")
handle('similar-artists', (_, name) => lastfm.hasKey() ? lastfm.similarArtists(name) : musicinfo.similarArtists(name))


// ── IPC: análisis de audio (género por canción y "huella" para la radio) ─────
const AUDIO_PATH = path.join(app.getPath('userData'), 'audio-features.json')
let audioStore = null
let audioWorker = null
let audioSaveTimer = null

function loadAudio() {
  if (audioStore) return audioStore
  try { audioStore = JSON.parse(fs.readFileSync(AUDIO_PATH, 'utf8')) } catch {}
  if (!audioStore?.songs) audioStore = { version: 1, songs: {} }
  return audioStore
}
function saveAudio() {
  clearTimeout(audioSaveTimer)
  audioSaveTimer = null
  if (!audioStore) return
  try { saveJson(AUDIO_PATH, audioStore) }
  catch (e) { console.error('audio save error:', e.message) }
}
const toRenderer = (ch, data) => BrowserWindow.getAllWindows()[0]?.webContents.send(ch, data)

function startAudioWorker() {
  if (audioWorker) return audioWorker
  audioWorker = utilityProcess.fork(path.join(__dirname, 'audio-worker.js'), [], { serviceName: 'Análisis de audio' })
  audioWorker.on('message', msg => {
    if (msg.type === 'result' || msg.type === 'lyrics') {
      const songs = loadAudio().songs
      if (msg.type === 'result') songs[msg.path] = msg.data
      else if (songs[msg.path]) songs[msg.path].lyr = msg.lyr
      else return
      // A lo mucho un guardado cada 5 s mientras llegan resultados
      if (!audioSaveTimer) audioSaveTimer = setTimeout(saveAudio, 5000)
      toRenderer('audio-result', { path: msg.path, data: songs[msg.path] })
    } else {
      toRenderer('audio-progress', msg)
    }
  })
  audioWorker.on('exit', () => { audioWorker = null })
  return audioWorker
}

handle('audio-cached', () => loadAudio().songs)

// ── IPC: análisis para las mezclas (ritmo, tono, dónde cantan). Lo hace la app (mix-analysis.js,
// vox.js); aquí sólo se guarda por canción y se le dan los bytes del archivo (fetch no lee file://)
const MIX_PATH = path.join(app.getPath('userData'), 'mix-features.json')
let mixStore = null, mixTimer = null
function loadMix() {
  if (mixStore) return mixStore
  try { mixStore = JSON.parse(fs.readFileSync(MIX_PATH, 'utf8')) } catch {}
  if (!mixStore?.songs) mixStore = { version: 1, songs: {} }
  return mixStore
}
function saveMix() {
  clearTimeout(mixTimer)
  mixTimer = null
  if (!mixStore) return
  try { saveJson(MIX_PATH, mixStore) } catch (e) { console.error('mix save error:', e.message) }
}
handle('file-bytes', async (_, p) => { const b = await fs.promises.readFile(needSong(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) })
handle('mix-cached', () => loadMix().songs)
on('mix-save', (_, p, rec) => {
  if (!songFile(p) || !rec || typeof rec !== 'object') return
  loadMix().songs[p] = rec
  if (!mixTimer) mixTimer = setTimeout(saveMix, 5000)   // a lo mucho un guardado cada 5 s
})

// files = toda la biblioteca [{ path, mtime }]: se limpia lo borrado y se encola lo nuevo
handle('audio-analyze', (_, files) => {
  files = (Array.isArray(files) ? files : []).filter(f => songFile(f?.path)).map(f => ({ path: f.path, mtime: +f.mtime || 0 }))
  const store = loadAudio()
  const alive = new Set(files.map(f => f.path))
  for (const p of Object.keys(store.songs)) if (!alive.has(p)) delete store.songs[p]
  const mix = loadMix().songs
  for (const p of Object.keys(mix)) if (!alive.has(p)) delete mix[p]
  const todo = files.filter(f => store.songs[f.path]?.mtime !== f.mtime)
  // Analizadas antes de que existiera el ánimo por letra: sólo falta leer la letra
  const lyrics = files.filter(f => { const s = store.songs[f.path]; return s?.mtime === f.mtime && !s.error && s.lyr === undefined })
  if (todo.length || lyrics.length) startAudioWorker().postMessage({ type: 'analyze', items: todo, lyrics })
  return todo.length + lyrics.length
})

// ── IPC: Gemini (cerebro y voz del DJ) ───────────────────────────────────────
// Los errores viajan como { error } para que el renderer decida el respaldo
const wrap = fn => (_, ...a) => fn(...a).then(v => ({ ok: v }), e => ({ error: e.message }))

// ── IPC: música de internet (internet.js) ────────────────────────────────────
handle('net-search',   wrap((q, pages) => internet.search(q, pages)))
handle('net-albums',   wrap(q => internet.albums(q)))
handle('net-album',    wrap((id, title) => internet.album(id, title)))
handle('net-related',  wrap(id => internet.related(id)))
handle('net-state',    (_, id, quality) => internet.state(String(id), quality))
handle('net-stream',   wrap((id, quality) => internet.stream(id, quality)))
handle('net-download', wrap(song => internet.download(song)))
handle('net-lyrics',   wrap(song => internet.lyrics(song)))
handle('lyrics-find',  wrap(q => internet.findLyrics(q)))
// ── Letra generada con Whisper (como subtítulos) ──
// La ventana decodifica el audio (16 kHz, mono) y lo manda; Whisper corre en otro hilo que se cierra al
// terminar (usa ~1.3 GB de RAM). Si la canción ya tiene letra sin tiempos, sólo se le ponen los tiempos.
// Queda guardada como letra tuya (la puedes corregir con "Cambiar letra"). Una a la vez.
let lyricsGenFor = null
handle('lyrics-generate', wrap(async (songPath, pcm, plain) => {
  if (lyricsGenFor) throw new Error('ya se está generando la letra de otra canción')
  if (!(pcm instanceof Float32Array) || pcm.length < 16000 * 5) throw new Error('no se pudo leer el audio')
  // Whisper usa ~1.3 GB: con menos de 1.5 GB libres ahogaría la compu; se intenta la próxima vez
  if (os.freemem() < 1.5 * 1024 ** 3) throw new Error(`poca memoria libre (${(os.freemem() / 1024 ** 3).toFixed(1)} GB)`)
  lyricsGenFor = String(songPath)
  // Proceso aparte con prioridad baja (whisper-worker.js): el ejecutable de Electron corriendo como Node
  const w = fork(path.join(__dirname, 'whisper-worker.js'), [], {
    serialization: 'advanced',   // el audio va como Float32Array, sin convertirlo
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', WHISPER_CACHE: path.join(app.getPath('userData'), 'whisper') },
  })
  try {
    const words = await new Promise((ok, bad) => {
      w.on('message', m => {
        if (m.type === 'progress') toRenderer('lyrics-gen-progress', { path: lyricsGenFor, stage: m.stage, pct: m.pct })
        else if (m.type === 'done') ok(m.words)
        else bad(new Error(m.error))
      })
      w.on('error', bad)
      w.on('exit', code => bad(new Error('Whisper se cerró (' + code + ')')))
      w.send({ pcm })
    })
    const lrc = buildLrc(words, plain)
    if (!lrc) throw new Error('no se oyó letra en la canción')
    return internet.setMyLyrics(lyricsGenFor, lrc)
  } finally {
    lyricsGenFor = null
    w.kill()
  }
}))
// Micrófono ("Oye Nat" y dictado): una frase corta → texto, con el mismo Whisper chico que el celular
// (~77 MB, se baja la primera vez). El proceso se queda listo entre frases y se cierra solo a los 3 min
// sin usarse, o al apagar el manos libres
let ear = null, earIdle = null, earChain = Promise.resolve()
function earClose() { clearTimeout(earIdle); ear?.kill(); ear = null }
async function earHear(pcm, names) {
  clearTimeout(earIdle)
  if (!ear) {
    if (os.freemem() < 0.9 * 1024 ** 3) throw new Error('hay poca memoria libre: cierra algún programa')   // usa ~0.8 GB
    const w = ear = fork(path.join(__dirname, 'whisper-worker.js'), [], {
      serialization: 'advanced',
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', WHISPER_CACHE: path.join(app.getPath('userData'), 'whisper'),
        WHISPER_MODEL: 'onnx-community/whisper-base', WHISPER_NICE: '0' },
    })
    w.on('exit', () => { if (ear === w) ear = null })
  }
  const w = ear
  return new Promise((ok, bad) => {
    const end = (fn, v) => { w.off('message', onMsg); w.off('exit', onExit); w.off('error', bad); fn(v) }
    const onExit = () => end(bad, new Error('el micrófono se apagó'))
    const onMsg = m => {
      if (m.type === 'progress') toRenderer('voice-progress', m.pct)
      else if (m.type === 'text') end(ok, String(m.text || '').trim())
      else if (m.type === 'error') end(bad, new Error(m.error))
    }
    w.on('message', onMsg); w.on('exit', onExit); w.on('error', bad)
    w.send({ pcm, text: true, hint: `${names.length ? `Oye Nat, pon ${names.join(', ')}. ` : ''}Oye Nat, siguiente. Nat, pausa. Oye Nat, súbele. Nat, cambia de vibra. Oye Nat, pon corridos.` })
  }).finally(() => { clearTimeout(earIdle); earIdle = setTimeout(earClose, 3 * 60000) })
}
handle('voice-hear', wrap(async (pcm, names) => {
  // artistas que más oyes: así entiende sus nombres
  names = (Array.isArray(names) ? names : []).slice(0, 8).map(n => String(n).replace(/[<>|]/g, '').slice(0, 30))
  if (!(pcm instanceof Float32Array) || pcm.length < 4000 || pcm.length > 16000 * 30) throw new Error('no se pudo leer el micrófono')
  const run = earChain.then(() => earHear(pcm, names))   // una frase a la vez
  earChain = run.catch(() => {})
  return run
}))
on('voice-stop', earClose)
app.on('before-quit', earClose)

// Los bytes de un archivo de audio de tu música (para decodificarlo en la ventana)
handle('read-audio', wrap(async filePath => {
  return fs.promises.readFile(needSong(filePath))
}))
// Escuchar con amigos: ntfy.sh no acepta mensajes de una página web (sí de la app): se mandan desde aquí
handle('jam-send', async (_, topic, body) => {
  if (!/^spotidown-jam-[a-z0-9]{6,12}$/.test(String(topic))) return false
  try { return (await fetch('https://ntfy.sh/' + topic, { method: 'POST', body: String(body).slice(0, 4000) })).ok } catch { return false }
})
handle('lyrics-mine',  (_, songPath) => internet.myLyrics(String(songPath)))
handle('lyrics-set',   wrap(async (songPath, text) => {
  if (!/^yt:[\w-]{6,20}$/.test(songPath) && !songFile(songPath)) throw new Error('canción no válida')
  return internet.setMyLyrics(songPath, String(text ?? '').slice(0, 200000))
}))
handle('net-catalog',  () => internet.catalog())
handle('net-catalog-save', (_, cat) => internet.saveCatalog(cat))
handle('artist-info',  (_, name) => artistInfo.get(name))
handle('hd-cover',     (_, song) => {
  if (!song || typeof song.path !== 'string' || (!song.online && !songFile(song.path))) return null
  return hdCover({ path: song.path, mtime: +song.mtime || 0, title: String(song.title || ''), artist: String(song.artist || ''), album: String(song.album || ''), online: !!song.online }).catch(() => null)
})
// Cortes en la voz del DJ (las últimas 100 veces que habló), para saber si es el internet
on('dj-voice-log', (_, e) => {
  const file = path.join(app.getPath('userData'), 'dj-cortes.json')
  let log = []
  try { log = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {}
  try { saveJson(file, [...log, { at: Date.now(), ...e }].slice(-100)) } catch {}
})

// hasKey: el DJ tiene cerebro (Gemini o Claude); gemini / claude: cuál de los dos está conectado
handle('gemini-status',  () => ({ hasKey: gemini.hasKey() || claude.isOn(), gemini: gemini.hasKey(), claude: claude.isOn() }))
handle('claude-set-on',  (_, on) => claude.setOn(on))
handle('gemini-set-key', (_, key) => gemini.setKey(key))
// engine: 'gemini' (Laomedeia, verificada antes de entregarla) o 'dalia' (Edge, sin límite)
// Con Claude como cerebro y sin key de Gemini, la voz de Nat es Dalia
handle('dj-say', wrap((text, engine) => engine === 'gemini' && gemini.hasKey() ? gemini.say(text) : voice.say(text)))
// En vivo: el audio llega al renderer por pedazos ('dj-chunk') para que Nat hable al instante
handle('dj-cached', (_, text) => gemini.cached(text))
handle('dj-clean', (_, keep) => gemini.cleanup(keep))

// ── IPC: video de fondo (tipo Canvas de Spotify) ─────────────────────────────
// Se busca en YouTube leyendo la página de resultados (sin key ni límite diario). Se prefiere
// el video oficial del artista (o su visualizer oficial, que es una animación en loop); letras,
// "audio" y visualizers de fans no.
// Se guarda por canción: cada una se busca una sola vez.
const YT_PATH = path.join(app.getPath('userData'), 'yt-cache.json')
let ytCache = null
const ytFold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim()
async function ytSearch(q) {
  const res = await fetch('https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '&hl=es', {
    headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', 'accept-language': 'es-MX,es;q=0.9' },
    signal: AbortSignal.timeout(10000),
  })
  const m = (await res.text()).match(/var ytInitialData = (\{.*?\});<\/script>/s)
  if (!m) return []
  const out = []
  const walk = o => {
    if (!o || typeof o !== 'object' || out.length >= 12) return
    if (o.videoRenderer?.videoId) {
      const v = o.videoRenderer
      out.push({ id: v.videoId, title: (v.title?.runs || []).map(r => r.text).join(''), channel: v.ownerText?.runs?.[0]?.text || '' })
      return
    }
    for (const k in o) walk(o[k])
  }
  walk(JSON.parse(m[1]))
  return out
}
handle('yt-videos', async (_, artist, title, live) => {
  const key = 'v2|' + ytFold(artist) + '|' + ytFold(title)   // v2: con visualizers oficiales
  if (!ytCache) { try { ytCache = JSON.parse(fs.readFileSync(YT_PATH, 'utf8')) } catch { ytCache = {} } }
  const c = ytCache[key]
  if (c && Date.now() - c.at < (c.ids.length ? 60 : 7) * 864e5) return c.ids
  let list
  try { list = await ytSearch(`${artist} ${title} video oficial`) } catch { return null }   // sin internet
  // YouTube contestó sin resultados (aviso de cookies, "¿eres un robot?", VPN): no se guarda como
  // "no tiene video" (antes esa canción se quedaba 7 días sin video)
  if (!list.length) return null
  const t = ytFold(title), a = ytFold(artist).split(' ')[0]
  const scored = list.map(v => {
    const vt = ytFold(v.title), ch = ytFold(v.channel)
    if (!vt.includes(t.split(' ').slice(0, 3).join(' '))) return null            // otra canción
    if (/\b(letra|lyrics?|lyric video|audio|karaoke|cover|reaccion|reaction|8d|slowed|sped up|nightcore)\b/.test(vt)) return null
    if (!live && /\b(en vivo|live|concierto)\b/.test(vt)) return null
    const official = a && (ch.includes(a) || /vevo/.test(ch))
    if (/\bvisualizer\b/.test(vt) && !official) return null
    let score = 0
    if (/\b(video oficial|official video|official music video|videoclip|video clip)\b/.test(vt)) score += 3
    if (official) score += 2
    if (a && vt.includes(a)) score += 1
    return { id: v.id, score }
  }).filter(Boolean).sort((x, y) => y.score - x.score)
  const ids = scored.filter(x => x.score >= 2).slice(0, 3).map(x => x.id)
  ytCache[key] = { ids, at: Date.now() }
  try { saveJson(YT_PATH, ytCache) } catch {}
  return ids
})

// ── IPC: clima (Open-Meteo, gratis y sin key) para que DJ Nat lo comente ───────
// Ubicación: la ciudad que escribiste en Ajustes o, si no, la aproximada por tu IP.
// Se guarda la ubicación y el clima se consulta como mucho cada 30 min.
const WEATHER_PATH = path.join(app.getPath('userData'), 'weather.json')
let weatherCache = null
handle('weather', async (_, city) => {
  city = String(city || '').trim()
  try {
    const saved = weatherCache || (() => { try { return JSON.parse(fs.readFileSync(WEATHER_PATH, 'utf8')) } catch { return {} } })()
    if (saved.at && Date.now() - saved.at < 30 * 60 * 1000 && saved.query === city) return saved.data
    let loc = saved.query === city ? saved.loc : null
    if (!loc && city) {
      // "Cuautla, Morelos": se busca la ciudad y se prefiere la del estado que dijiste
      // (sólo "Morelos" da pueblos de Coahuila, Zacatecas… antes que el estado)
      const [name, region = ''] = city.split(',').map(x => x.trim())
      const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=10&language=es&name=${encodeURIComponent(name)}`,
        { signal: AbortSignal.timeout(10000) })).json()
      const fold = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      const list = g.results || []
      const r = (region && list.find(x => fold(`${x.admin1} ${x.country}`).includes(fold(region)))) || list[0]
      if (r) loc = { lat: r.latitude, lon: r.longitude, name: r.name }
    }
    if (!loc) {
      const ip = await (await fetch('https://ipwho.is/', { signal: AbortSignal.timeout(10000) })).json()
      if (ip.success && ip.latitude) loc = { lat: ip.latitude, lon: ip.longitude, name: ip.city }
    }
    if (!loc) return null
    const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
      '&current=temperature_2m,apparent_temperature,weather_code&timezone=auto', { signal: AbortSignal.timeout(10000) })).json()
    const c = w.current
    if (!c) return null
    // Códigos WMO: llovizna 51-57, lluvia 61-67, chubascos 80-82, tormenta 95-99
    const rain = (c.weather_code >= 51 && c.weather_code <= 67) || (c.weather_code >= 80 && c.weather_code <= 82) || c.weather_code >= 95
    const feels = c.apparent_temperature ?? c.temperature_2m
    const data = { city: loc.name, temp: Math.round(c.temperature_2m),
                   kind: rain ? 'lluvia' : feels >= 30 ? 'calor' : feels <= 14 ? 'frio' : null }
    weatherCache = { at: Date.now(), query: city, loc, data }
    saveJson(WEATHER_PATH, weatherCache)
    return data
  } catch {
    return null
  }
})
// Lo que le escribes a DJ Nat (y lo que te contesta), para después hacer frases con tu estilo
on('dj-chat-log', (_, who, text) => {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'dj-chat.log'),
      `${new Date().toLocaleString('es-MX')}\t${String(who).slice(0, 20)}\t${String(text).replace(/\s+/g, ' ').slice(0, 2000)}\n`)
  } catch {}
})
handle('dj-say-now', async (e, text, id) => {
  if (!gemini.hasKey()) return { error: 'invalid-key' }   // sin voz de Gemini: el renderer usa Dalia
  try {
    return { ok: await gemini.sayNow(text, buf => { if (!e.sender.isDestroyed()) e.sender.send('dj-chunk', id, buf.toString('base64')) }, id) }
  } catch (err) {
    return { error: err.message, partial: !!err.partial }
  }
})
on('dj-cancel', (_, id) => gemini.cancelNow(id))
handle('dj-think', wrap((system, prompt, schema, urgent) =>
  claude.isOn() ? claude.think(system, prompt, schema, urgent) : gemini.think(system, prompt, schema, urgent)))

on('open-external', (_, url) => {
  if (/^https:\/\//.test(url)) shell.openExternal(url)
})

// ── IPC: control de ventana ───────────────────────────────────────────────────
on('win-close',    () => BrowserWindow.getFocusedWindow()?.close())
on('win-minimize', () => BrowserWindow.getFocusedWindow()?.minimize())
on('win-maximize', () => {
  const w = BrowserWindow.getFocusedWindow()
  w?.isMaximized() ? w.unmaximize() : w?.maximize()
})

const fs   = require('fs')
const path = require('path')
const Online = require('./online')
const { createLyricsFinder } = require('./lyrics-find')
// Lo de YouTube Music que no depende de Node (el iPhone usa lo mismo): yt-music.js
const { CLIENTS, BOT, str, biggest, toItem, audioFormats, kbps, isM4a, pick, withPot, createYtMusic } = require('./yt-music')
const { createNetCache, fetchRange, stillValid } = require('./net-cache')
const createPoToken = require('./potoken')

// Música de internet (YouTube Music) en escritorio: lo que en el celular hace InternetPlugin.java con
// NewPipeExtractor, aquí con youtubei.js. Buscar canciones y álbumes, las relacionadas de una, el audio
// para escucharla y descargarla, la letra (lrclib) y el catálogo de las que están en tu biblioteca.
// Las canciones salen con la misma forma que en el celular (online.js: toSong), así la interfaz es la misma.

const CHUNK = 2 * 1024 * 1024
// Se prueban en orden: estos clientes dan la dirección del audio directa (sin descifrar nada).
// VISIONOS primero: con PO token es el que entrega la canción completa (IOS y ANDROID_VR, aun con
// token, se cortan en el primer MiB con 403 en casi todas)
const sleep = ms => new Promise(r => setTimeout(r, ms))
function readJson(p, def) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return def }
}
// Primero a un temporal: si se cierra la app a medio guardar no se pierde el catálogo
function writeJson(p, data) {
  try { fs.writeFileSync(p + '.tmp', JSON.stringify(data)); fs.renameSync(p + '.tmp', p) }
  catch (e) { console.error('internet save error:', path.basename(p), e.message) }
}

// Nombre de archivo válido en Windows (y en los demás)
function safeName(name) {
  const n = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 150).replace(/[. ]+$/, '')
  return !n ? 'canción' : /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? n + '_' : n
}

// Con PO token: la sesión va con el visitorData al que está atado el token (el de la página de inicio
// de YouTube). Si no se pudo sacar el token se sigue sin él (como antes) y se vuelve a intentar en 10 min
async function connectYt(tokens, log = () => {}) {
  const { Innertube } = await import('youtubei.js')
  const opts = { lang: 'es', location: 'MX', retrieve_player: false }
  if (tokens) {
    try {
      const t = await tokens.get()
      return await Innertube.create({ ...opts, visitor_data: t.visitorData, po_token: t.session })
    } catch (e) { log('po token', 'sin token, se sigue sin él: ' + e.message) }
  }
  return Innertube.create({ ...opts, generate_session_locally: true })
}
// dir: datos de la app; musicDir: tu carpeta de música (las descargas van a musicDir/Spotidown)
module.exports = function createInternet({ dir, musicDir, connect = connectYt, poToken, onProgress = () => {}, cacheOptions }) {
  const CATALOG = path.join(dir, 'internet-songs.json')
  const META    = path.join(dir, 'net-meta.json')
  const LYRICS  = path.join(dir, 'net-lyrics.json')
  const MY_LYRICS = path.join(dir, 'my-lyrics.json')   // las que pusiste tú: van antes que todo
  const COVERS  = path.join(dir, 'covers-net')
  const ERRLOG  = path.join(dir, 'net-errors.log')
  const STATE   = path.join(dir, 'net-state.json')

  // ── Registro de fallos: hora, qué se pedía, cliente y el mensaje exacto (se queda en ~200 KB) ──
  function log(what, msg, client = '') {
    try {
      const line = [new Date().toLocaleString('es-MX'), what, client, String(msg).replace(/\s+/g, ' ').slice(0, 300)].join('\t') + '\n'
      fs.appendFileSync(ERRLOG, line)
      if (fs.statSync(ERRLOG).size > 200 * 1024) {
        const all = fs.readFileSync(ERRLOG, 'utf8')
        fs.writeFileSync(ERRLOG, all.slice(all.indexOf('\n', all.length / 2) + 1))
      }
    } catch {}
  }
  const cache   = createNetCache(path.join(dir, 'net-cache'), { ...cacheOptions, log })
  // PO token sólo con la conexión de verdad (las pruebas traen la suya)
  const tokens  = poToken !== undefined ? poToken : connect === connectYt ? createPoToken({ log }) : null

  // ── El cliente que funcionó la última vez va primero; si YouTube pide verificar que no eres
  // un bot, nada de YouTube por 30 min (insistir sólo alarga el bloqueo). Se guarda entre sesiones ──
  const PAUSE_MS = 30 * 60 * 1000
  const st = readJson(STATE, {})
  let goodClient = CLIENTS.includes(st.client) ? st.client : null
  let pausedUntil = +st.pausedUntil || 0
  const saveState = () => writeJson(STATE, { client: goodClient, pausedUntil })
  const hhmm = t => new Date(t).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })
  function guard() {
    if (Date.now() < pausedUntil) throw new Error(`LOGIN_REQUIRED: YouTube en pausa hasta las ${hhmm(pausedUntil)}`)
  }
  // Regresa el error con la hora de la pausa, para que el aviso diga hasta cuándo
  function pause(e) {
    pausedUntil = Date.now() + PAUSE_MS
    saveState()
    log('pausa', `YouTube en pausa hasta las ${hhmm(pausedUntil)}: ${e.message}`)
    return new Error(`${e.message} · YouTube en pausa hasta las ${hhmm(pausedUntil)}`)
  }
  // Envuelve lo que habla con YouTube: en pausa no se pide nada, y si contesta "no eres un bot" se pausa
  const yt1 = (what, fn) => async (...a) => {
    guard()
    try { return await fn(...a) }
    catch (e) {
      log(what, e.message)
      throw BOT.test(e.message || '') ? pause(e) : e
    }
  }
  const meta    = readJson(META, {})
  const lyricsCache = readJson(LYRICS, {})
  // Las que quedaron "sin letra" con la búsqueda vieja (sin el paso del primer artista) se buscan otra vez
  if (lyricsCache.__v !== 2) {
    for (const k of Object.keys(lyricsCache)) if (!lyricsCache[k]) delete lyricsCache[k]
    lyricsCache.__v = 2
  }
  const myLyrics = readJson(MY_LYRICS, {})

  // La sesión con YouTube se abre hasta la primera vez que se usa; si falla, la siguiente lo intenta otra vez.
  // Con PO token se abre otra cuando el token va a caducar (o a los 10 min si no se pudo sacar)
  let session = null, sessionUntil = Infinity
  function yt() {
    if (session && Date.now() > sessionUntil) session = null
    if (!session) {
      const s = session = connect(tokens, log)
      sessionUntil = Infinity
      s.then(() => { if (tokens && session === s) sessionUntil = tokens.until() || Date.now() + 10 * 60 * 1000 },
             () => { if (session === s) session = null })
    }
    return session
  }
  // YouTube no aceptó el PO token de esta sesión de BotGuard: una nueva (y la sesión de YouTube con ella).
  // false si no hay token o ya se renovó demasiadas veces seguidas
  async function renewSession(why) {
    if (!tokens) return false
    log('po token', 'sesión nueva: ' + why)
    try {
      if (!(await tokens.renew())) { log('po token', 'demasiadas sesiones nuevas seguidas: se deja de intentar un rato'); return false }
    } catch (e) { log('po token', 'no se pudo renovar: ' + e.message); return false }
    session = null
    return true
  }

  // ── Buscar ──────────────────────────────────────────────────────────────────
  // pages: páginas de resultados (~20 c/u); para la página de un artista se piden varias
  const { search, albums, album, related, toSongs } = createYtMusic({ yt, Online })

  // ── Audio ───────────────────────────────────────────────────────────────────
  // Prueba cada cliente y usa el primero que de verdad entregue el audio. use(formatos) regresa lo que
  // se quiera con ellos, o lanza error para pasar al siguiente
  async function withFormats(id, use) {
    guard()
    const tube = await yt()
    const pot = tube.session?.po_token   // el de la sesión, para la dirección del audio
    const po = tokens ? await tokens.mint(id) : null   // el de este video, para pedir sus datos
    let error = null, bot = false
    for (const client of goodClient ? [goodClient, ...CLIENTS.filter(c => c !== goodClient)] : CLIENTS) {
      try {
        const info = await tube.getBasicInfo(id, po ? { client, po_token: po } : { client })
        const ps = info.playability_status
        const formats = audioFormats(info)
        if (!formats.length) throw new Error([ps?.status, ps?.reason].filter(Boolean).join(': ') || 'sin audio')
        const out = await use(formats, client, pot, po)
        if (goodClient !== client) { goodClient = client; saveState() }
        return out
      } catch (e) {
        log('audio ' + id, e.message, client)
        if (BOT.test(e.message || '')) bot = true
        // "confirma que no eres un bot" es lo que la interfaz necesita saber: no se pisa con otro error
        if (!error || (!BOT.test(error.message) && BOT.test(e.message))) error = e
      }
    }
    // Ningún cliente sirvió y alguno pidió verificar: pausa (si otro sí servía, no hace falta)
    if (bot) throw pause(error)
    throw error || new Error('sin audio')
  }

  const opening = new Map()   // la misma canción pedida dos veces a la vez es una sola
  function openStream(id, quality) {
    const key = id + '-' + quality
    const have = cache.get(key)
    if (have) return Promise.resolve(have)
    if (!opening.has(key)) {
      opening.set(key, withFormats(id, async (formats, client, pot, po) => {
        const f = pick(formats, quality)
        // Otra dirección del mismo formato (los bytes cuadran). Si la anterior todavía valía YouTube
        // rechazó el token: sólo sirve con una sesión nueva de PO token
        const refresh = async ({ rejected } = {}) => {
          if (rejected && !(await renewSession('rechazo al escuchar ' + id))) return null
          const tube = await yt()
          const po2 = tokens ? await tokens.mint(id) : po
          const info = await tube.getBasicInfo(id, po2 ? { client, po_token: po2 } : { client })
          const url = audioFormats(info).find(x => x.itag === f.itag)?.url
          return url ? withPot(url, tube.session?.po_token) : null
        }
        return cache.open(key, withPot(f.url, pot), { refresh })
      }).finally(() => opening.delete(key)))
    }
    return opening.get(key)
  }

  async function stream(id, quality) {
    quality = quality === 'ahorro' ? 'ahorro' : 'normal'
    const e = await openStream(id, quality)
    return { url: `spotidown://net/${encodeURIComponent(id)}?q=${quality}`, mime: e.mime }
  }

  // Contesta spotidown://net/<id>?q=… (el audio) y spotidown://img/?u=… (carátulas que la red corta)
  async function handle(req) {
    const u = new URL(req.url)
    const cors = { 'Access-Control-Allow-Origin': '*' }
    try {
      if (u.hostname === 'net') {
        const id = decodeURIComponent(u.pathname.slice(1))
        if (!/^[\w-]{6,20}$/.test(id)) return new Response(null, { status: 400, headers: cors })
        const e = await openStream(id, u.searchParams.get('q') === 'ahorro' ? 'ahorro' : 'normal')
        return cache.respond(e, req.headers.get('range'))
      }
      if (u.hostname === 'img') {
        const src = new URL(u.searchParams.get('u') || '')
        if (src.protocol !== 'https:' || !/(^|\.)(googleusercontent\.com|ggpht\.com|ytimg\.com|dzcdn\.net|mzstatic\.com)$/.test(src.hostname)) {
          return new Response(null, { status: 403, headers: cors })
        }
        const r = await fetch(src, { signal: AbortSignal.timeout(15000) })
        return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': r.headers.get('content-type') || 'image/jpeg' } })
      }
    } catch (e) { console.error('spotidown://', u.hostname, e.message) }
    return new Response(null, { status: 502, headers: cors })
  }

  // ── Descargar ───────────────────────────────────────────────────────────────
  // El audio va a Música/Spotidown; título, artista, carátula y letra a net-meta.json. Una a la vez
  let dlChain = Promise.resolve()
  function download(song) {
    const run = dlChain.then(() => downloadNow(song))
    dlChain = run.catch(() => {})
    return run
  }
  async function downloadNow(song) {
    const id = String(song.id || '')
    if (!/^[\w-]{6,20}$/.test(id)) throw new Error('canción no válida')
    const folder = path.join(musicDir, 'Spotidown')
    fs.mkdirSync(folder, { recursive: true })
    const base = safeName((song.artist ? song.artist + ' - ' : '') + (song.title || id))
    const part = path.join(folder, `.${id}.part`)   // a medias no lo ve el escaneo
    try {
      // Si YouTube rechaza el token a medias (403 con la dirección vigente), con una sesión nueva se
      // vuelve a empezar (hasta 4 veces: a veces rechaza dos o tres sesiones seguidas); otros errores no se arreglan así
      let ext = null
      for (let attempt = 0; !ext; attempt++) {
        try {
          ext = await withFormats(id, async (formats, client, pot) => {
            // m4a si hay (lo lee todo); si no, el mejor que quepa
            const f = pick(formats.filter(isM4a), 'normal') || pick(formats, 'normal')
            await saveTo(part, withPot(f.url, pot), pct => onProgress({ id, pct }))
            return isM4a(f) ? 'm4a' : 'webm'
          })
        } catch (e) {
          if (!(e.reason === 'rechazo' && attempt < 4 && await renewSession('rechazo al descargar ' + id))) throw e
        }
      }
      let file = path.join(folder, `${base}.${ext}`)
      for (let i = 2; fs.existsSync(file); i++) file = path.join(folder, `${base} (${i}).${ext}`)
      const [cover, lrc] = await Promise.all([saveCover(id, song.cover), lyrics(song).catch(() => null)])
      // Los datos antes que el archivo: así el primer escaneo ya lo lee con su título
      meta[file] = { title: song.title || '', artist: song.artist || '', album: song.album || '', cover, lyrics: lrc || '', from: song.path }
      writeJson(META, meta)
      fs.renameSync(part, file)
      return { path: file }
    } catch (e) {
      fs.rmSync(part, { force: true })   // nada a medias
      throw e
    }
  }
  async function saveTo(file, url, progress) {
    const out = await fs.promises.open(file, 'w')
    try {
      let done = 0, total = -1, last = -1, fails = 0
      const fail = (reason, msg) => Object.assign(new Error(msg), { reason })
      while (total < 0 || done < total) {
        let r = null
        try { r = await fetchRange(url, done, done + CHUNK - 1) }
        catch (e) {
          if (++fails > 5) throw fail('red', e.message)
          await sleep(cacheOptions?.retryMs ?? 1500); continue
        }
        if (r.bad) {   // otro rango u otro tamaño: no se escribe
          log('descarga', `respuesta mala en el byte ${done}: ${r.bad}`)
          if (++fails > 5) throw fail('rango', 'respuesta mala: ' + r.bad)
          await sleep(cacheOptions?.retryMs ?? 1500); continue
        }
        if (r.status === 429 || r.status >= 500) {   // error pasajero de YouTube: se espera y sigue donde iba
          log('descarga', `http ${r.status} en el byte ${done}`)
          if (++fails > 5) throw fail('http', 'http ' + r.status)
          await sleep((cacheOptions?.retryMs ?? 1500) * fails); continue
        }
        if (!r.bytes?.length) {
          const rejected = (r.status === 403 || r.status === 410) && stillValid(url)
          log('descarga', `http ${r.status} en el byte ${done}${total > 0 ? ' de ' + total : ''}${rejected ? ' (rechazo: la dirección todavía valía)' : ''}`)
          throw fail(rejected ? 'rechazo' : r.status === 403 || r.status === 410 ? 'caducada' : 'http', 'http ' + r.status)
        }
        if (total >= 0 && r.total !== total) throw fail('formato', `el audio cambió de tamaño (${total} → ${r.total})`)
        fails = 0
        total = r.total
        await out.write(r.bytes, 0, r.bytes.length, done)
        done += r.bytes.length
        const pct = Math.min(100, Math.floor(done * 100 / total))
        if (pct !== last) progress(last = pct)
      }
    } finally { await out.close() }
  }
  async function saveCover(id, url) {
    if (!/^https:\/\//.test(url || '')) return null
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) })
      if (!r.ok) return null
      fs.mkdirSync(COVERS, { recursive: true })
      const file = path.join(COVERS, id + '.jpg')
      fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()))
      return file
    } catch { return null }
  }

  // ── Letra de lrclib: la sincronizada de duración más cercana; se guarda por canción ──
  // Primero por título y artista; si no sale, por texto libre con el título limpio (en tu carpeta hay
  // títulos como "Artista - Canción (Video Oficial)")
  const LRCLIB_UA = { 'User-Agent': 'Spotidown (app personal)' }
  // lrclib (lyrics-find.js, el mismo código que el celular)
  const finder = createLyricsFinder({
    Online,
    getJson: async url => {
      const r = await fetch(url, { headers: LRCLIB_UA, signal: AbortSignal.timeout(15000) })
      return { status: r.status, data: r.ok ? await r.json() : null }
    },
  })
  async function lyrics(song) {
    if (myLyrics[song.path]) return myLyrics[song.path]
    if (song.path in lyricsCache) return Online.cleanLyrics(lyricsCache[song.path])
    try {
      const lrc = await finder.lookup(song)
      lyricsCache[song.path] = lrc
      writeJson(LYRICS, lyricsCache)
      return lrc
    } catch { return null }   // sin guardar: se vuelve a intentar la próxima vez
  }

  // Para escoger a mano: los resultados de lrclib, los de duración parecida primero
  const findLyrics = song => finder.find(song)
  // La que pusiste tú (texto simple o LRC con tiempos); vacía la quita y vuelve la de siempre
  function setMyLyrics(songPath, text) {
    const t = String(text || '').replace(/\r\n?/g, '\n').trim()
    if (t) myLyrics[songPath] = t
    else delete myLyrics[songPath]
    writeJson(MY_LYRICS, myLyrics)
    return t || null
  }

  return {
    search: yt1('buscar', search), albums: yt1('álbumes', albums), album: yt1('álbum', album), related: yt1('relacionadas', related),
    stream, download, lyrics, handle, findLyrics, setMyLyrics,
    myLyrics: songPath => myLyrics[songPath] || null,
    pausedUntil: () => (Date.now() < pausedUntil ? pausedUntil : 0),
    state: (id, quality) => cache.state(id + '-' + (quality === 'ahorro' ? 'ahorro' : 'normal')),
    catalog: () => readJson(CATALOG, { version: 1, songs: {} }),
    saveCatalog: cat => { if (cat?.songs) writeJson(CATALOG, cat) },
    // Lo que se guardó al descargar un archivo (null si no es de internet)
    metaFor: file => meta[file] || null,
  }
}
Object.assign(module.exports, { toItem, pick, safeName, biggest, withPot })

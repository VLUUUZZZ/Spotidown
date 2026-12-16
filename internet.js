const fs   = require('fs')
const path = require('path')
const Online = require('./online')
const { createNetCache, fetchRange } = require('./net-cache')

// Música de internet (YouTube Music) en escritorio: lo que en el celular hace InternetPlugin.java con
// NewPipeExtractor, aquí con youtubei.js. Buscar canciones y álbumes, las relacionadas de una, el audio
// para escucharla y descargarla, la letra (lrclib) y el catálogo de las que están en tu biblioteca.
// Las canciones salen con la misma forma que en el celular (online.js: toSong), así la interfaz es la misma.

const CHUNK = 2 * 1024 * 1024
// Se prueban en orden: estos clientes dan la dirección del audio directa (sin descifrar nada)
const CLIENTS = ['ANDROID_VR', 'IOS', 'VISIONOS', 'ANDROID']
const BOT = /not a bot|LOGIN_REQUIRED|confirm (that )?you/i

const sleep = ms => new Promise(r => setTimeout(r, ms))
function readJson(p, def) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return def }
}
// Primero a un temporal: si se cierra la app a medio guardar no se pierde el catálogo
function writeJson(p, data) {
  try { fs.writeFileSync(p + '.tmp', JSON.stringify(data)); fs.renameSync(p + '.tmp', p) }
  catch (e) { console.error('internet save error:', path.basename(p), e.message) }
}

const str = x => String(x?.toString?.() ?? x ?? '').trim()
// La miniatura más grande; las de Google se piden a 544 px (en los resultados vienen de 60 o 120)
function biggest(thumbs) {
  const best = [...(thumbs || [])].sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || null
  return best && best.replace(/=w\d+-h\d+/, '=w544-h544')
}
const names = list => (list || []).map(a => str(a.name)).filter(Boolean).join(', ')
// Artistas sin página propia no traen liga: salen del texto ("Artista • Álbum • 3:21")
function artistFromText(item) {
  const runs = item.flex_columns?.[1]?.title?.runs || []
  const parts = runs.map(r => str(r.text)).join('').split(' • ')
  return /^(canción|video|song|sencillo|álbum|album|single|ep)$/i.test(parts[0] || '') ? parts[1] || '' : parts[0] || ''
}
// youtubei.js → { id, title, artist, album, duration, thumb } (lo que entiende Online.toSong)
function toItem(x, dflt = {}) {
  const v = x?.primary || x   // en las listas de reproducción viene envuelta
  const id = v?.video_id || v?.id
  if (!id || !v.title || /^(MPR|VL|UC|PL)/.test(id)) return null
  return {
    id, title: str(v.title),
    artist: names(v.artists) || names(v.authors) || str(v.author?.name || v.author) || dflt.artist || artistFromText(v),
    album: str(v.album?.name) || dflt.album || '',
    duration: v.duration?.seconds || 0,
    thumb: biggest(v.thumbnail?.contents || v.thumbnail || v.thumbnails) || dflt.thumb || null,
  }
}
const toSongs = (list, max, dflt) => (list || []).map(x => toItem(x, dflt)).filter(Boolean).slice(0, max).map(Online.toSong)

// Sólo audio, con dirección directa
const audioFormats = info => (info.streaming_data?.adaptive_formats || []).filter(f => f.url && f.has_audio && !f.has_video && !f.is_drc)
const kbps = f => Math.round((f.average_bitrate || f.bitrate || 0) / 1000)
const isM4a = f => /audio\/mp4/.test(f.mime_type || '')
// El mejor que quepa en la calidad pedida (normal ≤ 160 kbps, ahorro ≤ 70 kbps); si ninguno, el más chico
function pick(formats, quality) {
  const max = quality === 'ahorro' ? 70 : 160
  const sorted = [...formats].sort((a, b) => kbps(b) - kbps(a))
  return sorted.find(f => kbps(f) <= max) || sorted[sorted.length - 1] || null
}

// Nombre de archivo válido en Windows (y en los demás)
function safeName(name) {
  const n = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 150).replace(/[. ]+$/, '')
  return !n ? 'canción' : /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? n + '_' : n
}

async function connectYt() {
  const { Innertube } = await import('youtubei.js')
  return Innertube.create({ lang: 'es', location: 'MX', retrieve_player: false, generate_session_locally: true })
}

// dir: datos de la app; musicDir: tu carpeta de música (las descargas van a musicDir/Spotidown)
module.exports = function createInternet({ dir, musicDir, connect = connectYt, onProgress = () => {}, cacheOptions }) {
  const CATALOG = path.join(dir, 'internet-songs.json')
  const META    = path.join(dir, 'net-meta.json')
  const LYRICS  = path.join(dir, 'net-lyrics.json')
  const COVERS  = path.join(dir, 'covers-net')
  const cache   = createNetCache(path.join(dir, 'net-cache'), cacheOptions)
  const meta    = readJson(META, {})
  const lyricsCache = readJson(LYRICS, {})

  // La sesión con YouTube se abre hasta la primera vez que se usa; si falla, la siguiente lo intenta otra vez
  let session = null
  function yt() {
    if (!session) { session = connect(); session.catch(() => { session = null }) }
    return session
  }

  // ── Buscar ──────────────────────────────────────────────────────────────────
  // pages: páginas de resultados (~20 c/u); para la página de un artista se piden varias
  async function search(q, pages = 1) {
    pages = Math.max(1, Math.min(6, pages))
    let page = await (await yt()).music.search(String(q), { type: 'song' })
    const shelves = [].concat(page.contents || [])
    const all = shelves.flatMap(s => [...(s?.contents || [])])
    for (let i = 1; i < pages && page.has_continuation; i++) {
      try { page = await page.getContinuation(); all.push(...(page.contents?.contents || [])) }
      catch { break }   // lo que ya hay sirve
    }
    return toSongs(all, 20 * pages)
  }

  // [{ url, title, artist, thumb, count }] — url es la clave con la que luego se pide el álbum
  async function albums(q) {
    const page = await (await yt()).music.search(String(q), { type: 'album' })
    return [].concat(page.contents || []).flatMap(s => [...(s?.contents || [])])
      .filter(a => a?.id && /^MPR/.test(a.id))
      .slice(0, 20)
      .map(a => ({ url: a.id, title: str(a.title), artist: names(a.artists) || str(a.author?.name) || artistFromText(a),
                   thumb: Online.fixThumb(biggest(a.thumbnail?.contents)), count: 0 }))
  }

  async function album(id, title) {
    const a = await (await yt()).music.getAlbum(String(id))
    const h = a.header || {}
    const thumb  = biggest(h.thumbnail?.contents || h.thumbnails || h.thumbnail)
    const artist = str(h.author?.name) || str(h.strapline_text_one)
    return toSongs(a.contents, 200, { album: title || str(h.title), artist, thumb }).map(s => ({ ...s, album: title || s.album }))
  }

  async function related(id) {
    const panel = await (await yt()).music.getUpNext(String(id), true)
    return toSongs(panel?.contents, 21).filter(s => s.id !== id).slice(0, 20)
  }

  // ── Audio ───────────────────────────────────────────────────────────────────
  // Prueba cada cliente y usa el primero que de verdad entregue el audio. use(formatos) regresa lo que
  // se quiera con ellos, o lanza error para pasar al siguiente
  async function withFormats(id, use) {
    const tube = await yt()
    let error = null
    for (const client of CLIENTS) {
      try {
        const info = await tube.getBasicInfo(id, { client })
        const st = info.playability_status
        const formats = audioFormats(info)
        if (!formats.length) throw new Error([st?.status, st?.reason].filter(Boolean).join(': ') || 'sin audio')
        return await use(formats, client)
      } catch (e) {
        // "confirma que no eres un bot" es lo que la interfaz necesita saber: no se pisa con otro error
        if (!error || (!BOT.test(error.message) && BOT.test(e.message))) error = e
      }
    }
    throw error || new Error('sin audio')
  }

  const opening = new Map()   // la misma canción pedida dos veces a la vez es una sola
  function openStream(id, quality) {
    const key = id + '-' + quality
    const have = cache.get(key)
    if (have) return Promise.resolve(have)
    if (!opening.has(key)) {
      opening.set(key, withFormats(id, async (formats, client) => {
        const f = pick(formats, quality)
        const refresh = async () => {
          const info = await (await yt()).getBasicInfo(id, { client })
          return audioFormats(info).find(x => x.itag === f.itag)?.url || null   // mismo formato: los bytes cuadran
        }
        return cache.open(key, f.url, { refresh })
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
      const ext = await withFormats(id, async formats => {
        // m4a si hay (lo lee todo); si no, el mejor que quepa
        const f = pick(formats.filter(isM4a), 'normal') || pick(formats, 'normal')
        await saveTo(part, f.url, pct => onProgress({ id, pct }))
        return isM4a(f) ? 'm4a' : 'webm'
      })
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
      while (total < 0 || done < total) {
        let r = null
        try { r = await fetchRange(url, done, done + CHUNK - 1) }
        catch (e) { if (++fails > 5) throw e; await sleep(cacheOptions?.retryMs ?? 1500); continue }
        if (!r.bytes?.length) throw new Error('http ' + r.status)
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
  async function lyrics(song) {
    if (song.path in lyricsCache) return Online.cleanLyrics(lyricsCache[song.path])
    const url = 'https://lrclib.net/api/search?' + new URLSearchParams({ track_name: song.title || '', artist_name: song.artist || '' })
    for (let i = 0, wait = 1000; i < 4; i++, wait *= 2) {
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Spotidown (app personal)' }, signal: AbortSignal.timeout(15000) })
        if (r.status === 429 || r.status === 503) { await sleep(wait); continue }
        if (!r.ok) break
        const data = await r.json()
        const lrc = Online.pickLyrics(Array.isArray(data) ? data : [], song.duration || 0)
        lyricsCache[song.path] = lrc
        writeJson(LYRICS, lyricsCache)
        return lrc
      } catch { await sleep(wait) }
    }
    return null   // sin guardar: se vuelve a intentar la próxima vez
  }

  return {
    search, albums, album, related, stream, download, lyrics, handle,
    state: (id, quality) => cache.state(id + '-' + (quality === 'ahorro' ? 'ahorro' : 'normal')),
    catalog: () => readJson(CATALOG, { version: 1, songs: {} }),
    saveCatalog: cat => { if (cat?.songs) writeJson(CATALOG, cat) },
    // Lo que se guardó al descargar un archivo (null si no es de internet)
    metaFor: file => meta[file] || null,
  }
}
Object.assign(module.exports, { toItem, pick, safeName, biggest })

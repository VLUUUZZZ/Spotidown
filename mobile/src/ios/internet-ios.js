// Música de internet en el iPhone: lo que en Android hace InternetPlugin.java con NewPipe (que no existe
// en iOS), aquí con youtubei.js y PO token, como en la compu (el mismo yt-music.js). Responde igual que el
// plugin de Android para que api-mobile.js no cambie: search/albums/album/related → { items },
// stream → { url, mime, bitrate }, download → { path }, y avisa 'downloadProgress' { id, pct }.
import { Innertube } from 'youtubei.js/web'
import { Filesystem, Directory } from '@capacitor/filesystem'
import ytm from '../../../yt-music.js'
import { capFetch, capChunk } from './cap-fetch.js'
import { createPoTokenWeb } from './potoken-web.js'

const { CLIENTS, BOT, audioFormats, pick, isM4a, withPot, createYtMusic } = ytm
const log = (...a) => console.log('[internet]', ...a)
const tokens = createPoTokenWeb({ fetch: capFetch, log })

let tube = null, tubeFor = null
async function yt() {
  let t = null
  try { t = await tokens.get() } catch (e) { log('sin token, se sigue sin él:', e.message) }
  if (tube && tubeFor === (t?.session || null)) return tube
  const opts = { lang: 'es', location: 'MX', retrieve_player: false, fetch: capFetch }
  tube = t ? await Innertube.create({ ...opts, visitor_data: t.visitorData, po_token: t.session })
           : await Innertube.create({ ...opts, generate_session_locally: true })
  tubeFor = t?.session || null
  return tube
}
const music = createYtMusic({ yt, Online: window.Online })
// canción de la app → lo que regresa el plugin de Android (api-mobile.js le vuelve a pasar Online.toSong)
const asItem = s => ({ id: s.id, title: s.title, artist: s.artist, album: s.album, duration: s.duration, thumb: s.cover })

let goodClient = null
// El primer cliente que de verdad dé el audio (como withFormats en internet.js)
async function audioFor(id, quality) {
  const t = await yt()
  const pot = t.session?.po_token
  let po = null
  try { po = await tokens.mint(id) } catch {}
  let error = null
  for (const client of goodClient ? [goodClient, ...CLIENTS.filter(c => c !== goodClient)] : CLIENTS) {
    try {
      const info = await t.getBasicInfo(id, po ? { client, po_token: po } : { client })
      const formats = audioFormats(info)
      if (!formats.length) throw new Error([info.playability_status?.status, info.playability_status?.reason].filter(Boolean).join(': ') || 'sin audio')
      // AAC normal (mp4a.40.2) primero: el reproductor del iPhone no toca bien el WebM/Opus, y el HE-AAC
      // (mp4a.40.5) lo mide al doble (quedaban minutos de silencio al final)
      const q = quality || 'normal', m4a = formats.filter(isM4a)
      const f = pick(m4a.filter(x => /mp4a\.40\.2/.test(x.mime_type || '')), q) || pick(m4a, q) || pick(formats, q)
      goodClient = client
      return { f, url: withPot(f.url, pot) }
    } catch (e) {
      log('audio', id, client, e.message)
      if (!error || (!BOT.test(error.message) && BOT.test(e.message))) error = e
    }
  }
  throw error || new Error('sin audio')
}

const listeners = { downloadProgress: [] }
const CHUNK = 2 * 1024 * 1024
const safeName = n => String(n).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 150) || 'canción'

// La dirección del archivo tal como la da la lista de la carpeta (así lo conoce la biblioteca). getUri da
// file:///var/… y la lista file:///private/var/… (y los acentos pueden venir escritos de otra forma): con la
// de getUri la app no encontraba la canción recién bajada y decía que falló, aunque ya estaba ahí
async function listedUri(path) {
  const i = path.lastIndexOf('/'), name = path.slice(i + 1).normalize('NFC')
  const { files } = await Filesystem.readdir({ path: path.slice(0, i), directory: Directory.Documents })
  const f = files.find(x => x.name.normalize('NFC') === name)
  return f ? f.uri : (await Filesystem.getUri({ path, directory: Directory.Documents })).uri
}

// En pedazos de 2 MB a un archivo .part (la biblioteca no lo ve a medias) que al terminar toma su nombre.
// Si se va la red un momento sigue donde iba; si YouTube la rechaza, se pide otra dirección
let dlChain = Promise.resolve()
const DOCS = { directory: Directory.Documents }
const inFolder = async () => (await Filesystem.readdir({ path: 'Spotidown', ...DOCS }).catch(() => ({ files: [] }))).files
// Restos de descargas que se quedaron a medias porque la app se cerró (una vez, antes de la primera descarga)
let cleaned = null
const cleanParts = () => (cleaned ||= inFolder().then(files => Promise.all(files.filter(f => /^\..+\.part$/.test(f.name))
  .map(f => Filesystem.deleteFile({ path: 'Spotidown/' + f.name, ...DOCS }).catch(() => {})))))
// Otra canción que se llama igual no se borra: la nueva queda como "… (2)" (como en Android y la compu)
async function freePath(base, ext) {
  const taken = new Set((await inFolder()).map(f => f.name.normalize('NFC').toLowerCase()))
  let name = `${base}.${ext}`
  for (let i = 2; taken.has(name.normalize('NFC').toLowerCase()); i++) name = `${base} (${i}).${ext}`
  return 'Spotidown/' + name
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function downloadNow({ id, name }) {
  const dir = DOCS, part = `Spotidown/.${id}.part`
  await cleanParts()
  let { f, url } = await audioFor(id)
  let done = 0, total = 0, renewed = 0, fails = 0, last = -1
  const restart = async () => { done = 0; total = 0; await Filesystem.writeFile({ path: part, ...dir, data: '', recursive: true }) }
  try {
    await restart()
    while (!total || done < total) {
      let r
      try { r = await capChunk(url, { range: `bytes=${done}-${done + CHUNK - 1}` }) }
      catch (e) {
        if (++fails > 5) throw new Error('network: ' + (e?.message || e))
        await sleep(1500); continue
      }
      if (r.status === 403 && renewed < 5) {   // (a veces rechaza dos o tres sesiones seguidas y la siguiente sí)
        if (renewed++) await sleep(1000)
        goodClient = null
        await tokens.renew().catch(e => log('po token', e.message)); tube = null
        const before = f.itag
        ;({ f, url } = await audioFor(id))
        if (f.itag !== before) await restart()   // otro formato: los pedazos no cuadran
        continue
      }
      if (r.status === 429 || r.status >= 500) {   // error pasajero de YouTube: se espera y sigue
        if (++fails > 5) throw new Error('http ' + r.status)
        await sleep(1500 * fails); continue
      }
      if (r.status !== 206 && r.status !== 200) throw new Error('http ' + r.status)
      const [, from, size] = /bytes (\d+)-\d+\/(\d+)/.exec(r.range) || [, r.status === 200 ? 0 : done, r.status === 200 ? r.size : 0]
      if (!r.size || +from !== done || (total && +size !== total)) {
        if (++fails > 5) throw new Error('respuesta mala en el byte ' + done)
        await (done && total && +size !== total ? restart() : sleep(1500)); continue
      }
      if (!+size) throw new Error('respuesta mala: sin tamaño')
      total = +size
      await Filesystem.appendFile({ path: part, ...dir, data: r.data })
      done += r.size
      fails = 0
      const pct = Math.min(100, Math.floor(done * 100 / total))
      if (pct !== last) listeners.downloadProgress.forEach(cb => cb({ id, pct: last = pct }))
    }
    const path = await freePath(safeName(name || id), isM4a(f) ? 'm4a' : 'webm')
    await Filesystem.rename({ from: part, to: path, directory: Directory.Documents, toDirectory: Directory.Documents })
    return { path: await listedUri(path) }
  } catch (e) {
    await Filesystem.deleteFile({ path: part, ...dir }).catch(() => {})
    throw e
  }
}

export const Internet = {
  search: async ({ q, pages }) => ({ items: (await music.search(q, pages)).map(asItem) }),
  albums: async ({ q }) => ({ items: await music.albums(q) }),
  album: async ({ url }) => ({ items: (await music.album(url)).map(asItem) }),
  related: async ({ id }) => ({ items: (await music.related(id)).map(asItem) }),
  // En el iPhone el reproductor pide la dirección de googlevideo directo (con el PO token en "pot").
  // Hay sesiones de BotGuard en las que YouTube no confía: entrega el primer MiB y luego 403, y la canción se
  // queda en el minuto. Antes de darla se prueba un pedacito de después del primer MiB; si lo rechaza, sesión
  // nueva (como hace la compu en net-cache.js). Sin esto, una sesión mala cortaba todas las canciones
  stream: async ({ id, quality = 'normal' }) => {
    for (let renewed = 0; ; renewed++) {
      const { f, url } = await audioFor(id, quality)
      const out = { url, mime: (f.mime_type || 'audio/mp4').split(';')[0], bitrate: f.average_bitrate || f.bitrate || 0 }
      const size = +f.content_length || 0
      if (size && size < 1200000) return out   // cabe en el primer MiB: no hay qué probar
      const r = await capChunk(url, { range: 'bytes=1100000-1100999' }).catch(() => null)
      if (!r || r.status !== 403 || renewed >= 2) return out   // (sin red: que lo intente el reproductor)
      log('audio', id, 'YouTube no confió en la sesión: otra')
      goodClient = null
      await tokens.renew().catch(e => log('po token', e.message)); tube = null
    }
  },
  // A Documentos/Spotidown (se ve en la app Archivos), una a la vez
  download: song => {
    const run = dlChain.then(() => downloadNow(song))
    dlChain = run.catch(() => {})
    return run
  },
  // Deja lista la sesión (PO token + youtubei.js) poco después de abrir la app: antes se armaba al
  // poner la primera canción y ésta tardaba más (o pasaba el límite de 12 s)
  warm: async () => { await yt().catch(e => log('warm', e.message)); return {} },
  addListener: (event, cb) => { (listeners[event] ||= []).push(cb); return Promise.resolve({ remove: () => {} }) },
}

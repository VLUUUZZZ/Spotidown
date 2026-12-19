// Tu música en el iPhone: lo que en Android hace MusicPlugin.java. iOS no deja a las apps leer la
// biblioteca de Música (Apple Music), así que se usa la carpeta de la app en Archivos ("En mi iPhone →
// Spotidown"): ahí pones tus canciones (desde la compu, AirDrop o Archivos) y ahí quedan las descargadas.
// Responde igual que el plugin de Android: scan → { songs }, readMeta → { title, artist, …, cover, lyrics }.
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { parseBuffer } from 'music-metadata'
import { toBase64, fromBase64 } from '../store.js'

const AUDIO = /\.(mp3|m4a|aac|flac|wav|ogg|opus|webm)$/i
const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm' }
const HEAD = 1024 * 1024   // los datos de la canción (título, carátula…) casi siempre vienen al principio
const COVER_PX = 400       // como en Android (las listas); la grande la da hdCover (covers-hd.js)
const fileUrl = uri => Capacitor.convertFileSrc(uri)

async function walk(path, out) {
  let entries = []
  try { entries = (await Filesystem.readdir({ path, directory: Directory.Documents })).files }
  catch (e) { if (!path) throw e; return out }   // (toda la carpeta ilegible no es "sin música")
  for (const e of entries) {
    const p = path ? `${path}/${e.name}` : e.name
    if (e.type === 'directory') await walk(p, out)
    else if (AUDIO.test(e.name)) out.push({ path: e.uri, mtime: Math.round(+e.mtime || 0), name: e.name })
  }
  return out
}

// Sólo el principio del archivo (antes se cargaba completo, 10 MB o más por canción); si ahí no
// vienen los datos (algunos .m4a los traen al final), entonces sí completo
async function readTags(path) {
  const url = fileUrl(path)
  const mimeType = MIME[path.split('.').pop().toLowerCase()]
  const r = await fetch(url, { headers: { range: `bytes=0-${HEAD - 1}` } })
  const total = +(r.headers.get('content-range') || '').split('/')[1] || 0
  const head = new Uint8Array(await r.arrayBuffer())
  const partial = r.status === 206 && total > head.length
  let m = await parseBuffer(head, { mimeType, size: total || head.length }, { skipPostHeaders: true }).catch(() => null)
  if (partial && (!m?.common.title || !m.format.duration)) {
    const all = new Uint8Array(await (await fetch(url)).arrayBuffer())
    m = await parseBuffer(all, { mimeType, size: all.length }).catch(() => m)
  }
  return m
}

// La carátula a un archivo chico en Caché (antes iba como texto base64 dentro de la lista y llenaba
// la memoria del iPhone con muchas canciones)
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36) }
async function saveCover(path, pic, { dir = 'covers', px = COVER_PX } = {}) {
  const file = `${dir}/${hash(path)}.jpg`
  let blob = pic instanceof Blob ? pic : new Blob([pic.data], { type: pic.format })
  let w = 0
  try {
    const img = await createImageBitmap(blob)
    const k = Math.min(1, px / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); w = c.width
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    img.close?.()
    blob = await new Promise(ok => c.toBlob(b => ok(b || blob), 'image/jpeg', 0.85))
  } catch {}
  const data = toBase64(new Uint8Array(await blob.arrayBuffer()))
  await Filesystem.writeFile({ path: file, directory: Directory.Cache, data, recursive: true })
  const uri = (await Filesystem.getUri({ path: file, directory: Directory.Cache })).uri
  return dir === 'covers' ? uri : { cover: uri, w }
}

export const Music = {
  scan: async () => {
    const files = await walk('', [])
    return { songs: files.map(f => ({ path: f.path, mtime: f.mtime, title: f.name.replace(AUDIO, ''), artist: '', album: '', duration: 0, cover: null })) }
  },
  readMeta: async ({ path }) => {
    const name = decodeURIComponent(path.split('/').pop()).replace(AUDIO, '')
    try {
      const m = await readTags(path)
      const t = m?.common || {}
      const l = t.lyrics?.[0]
      const pic = t.picture?.[0]
      return {
        title: t.title || name, artist: (t.artists || [t.artist]).filter(Boolean).join(', '), album: t.album || '',
        duration: m?.format.duration || 0, cover: pic ? await saveCover(path, pic).catch(() => null) : null,
        lyrics: typeof l === 'string' ? l : (l?.text || ''),
      }
    } catch {
      return { title: name, artist: '', album: '', duration: 0, cover: null, lyrics: '' }
    }
  },
  // En el iPhone la música sigue con la pantalla apagada por la sesión de audio (AppDelegate.swift)
  keepAwake: async () => {},
  // Carátula grande (Reproduciendo): la del archivo a buen tamaño, o la que covers-hd.js encontró en
  // internet ({ url }); → { cover, w } como MusicPlugin.java
  hdCover: async ({ path, url }) => {
    const opt = { dir: 'covers-hd', px: 1200 }
    if (url) {
      const r = await CapacitorHttp.get({ url, responseType: 'blob', connectTimeout: 10000, readTimeout: 20000 })
      if (r.status !== 200 || !r.data) return {}
      return saveCover(path, new Blob([fromBase64(r.data)], { type: 'image/jpeg' }), opt)
    }
    if (!/^file:/.test(path)) return {}   // de internet: no hay archivo (covers-hd.js la busca en internet)
    const pic = (await readTags(path))?.common.picture?.[0]
    return pic ? saveCover(path, pic, opt) : {}
  },
  addListener: () => Promise.resolve({ remove: () => {} }),
}

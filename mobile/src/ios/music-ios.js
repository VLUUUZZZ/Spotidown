// Tu música en el iPhone: lo que en Android hace MusicPlugin.java. iOS no deja a las apps leer la
// biblioteca de Música (Apple Music), así que se usa la carpeta de la app en Archivos ("En mi iPhone →
// Spotidown"): ahí pones tus canciones (desde la compu, AirDrop o Archivos) y ahí quedan las descargadas.
// Responde igual que el plugin de Android: scan → { songs }, readMeta → { title, artist, …, cover, lyrics }.
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Capacitor } from '@capacitor/core'
import { parseBlob } from 'music-metadata'

const AUDIO = /\.(mp3|m4a|aac|flac|wav|ogg|opus|webm)$/i
const fileUrl = uri => Capacitor.convertFileSrc(uri)

async function walk(path, out) {
  let entries = []
  try { entries = (await Filesystem.readdir({ path, directory: Directory.Documents })).files } catch { return out }
  for (const e of entries) {
    const p = path ? `${path}/${e.name}` : e.name
    if (e.type === 'directory') await walk(p, out)
    else if (AUDIO.test(e.name)) out.push({ path: e.uri, mtime: Math.round(+e.mtime || 0), name: e.name })
  }
  return out
}

const toDataUrl = pic => {
  let s = ''
  for (let i = 0; i < pic.data.length; i += 0x8000) s += String.fromCharCode(...pic.data.subarray(i, i + 0x8000))
  return `data:${pic.format};base64,${btoa(s)}`
}

export const Music = {
  scan: async () => {
    const files = await walk('', [])
    return { songs: files.map(f => ({ path: f.path, mtime: f.mtime, title: f.name.replace(AUDIO, ''), artist: '', album: '', duration: 0, cover: null })) }
  },
  readMeta: async ({ path }) => {
    const name = decodeURIComponent(path.split('/').pop()).replace(AUDIO, '')
    try {
      const blob = await (await fetch(fileUrl(path))).blob()
      const m = await parseBlob(blob, { duration: true })
      const t = m.common
      const l = t.lyrics?.[0]
      return {
        title: t.title || name, artist: (t.artists || [t.artist]).filter(Boolean).join(', '), album: t.album || '',
        duration: m.format.duration || 0, cover: t.picture?.[0] ? toDataUrl(t.picture[0]) : null,
        lyrics: typeof l === 'string' ? l : (l?.text || ''),
      }
    } catch {
      return { title: name, artist: '', album: '', duration: 0, cover: null, lyrics: '' }
    }
  },
  // En el iPhone la música sigue con la pantalla apagada por la sesión de audio (AppDelegate.swift)
  keepAwake: async () => {},
  hdCover: async () => ({}),
  addListener: () => Promise.resolve({ remove: () => {} }),
}

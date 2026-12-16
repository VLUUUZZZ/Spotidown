// Buscar letras en lrclib, igual en la compu (internet.js) y en el celular (mobile/src/api-mobile.js):
// cada uno pasa cómo pedir una URL (getJson) y online.js (pickLyrics, cleanLyrics).
//   lookup(song)  → la mejor letra (sincronizada de duración más cercana) o null; lanza si lrclib no contesta
//   find(song)    → hasta 20 resultados para escoger a mano, los de duración parecida primero
const LRCLIB = 'https://lrclib.net/api/search?'

const sleep = ms => new Promise(r => setTimeout(r, ms))

// "Carlitos (Video Oficial)" → "Carlitos"
const cleanTitle = t => String(t || '')
  .replace(/\s*[([][^)\]]*(?:official|oficial|video|audio|lyric|letra|visualizer|remaster|en vivo|live|hd|4k)[^)\]]*[)\]]/gi, '')
  .replace(/\s+/g, ' ').trim()
// "Natanael Cano, Tito Double P, Ovi" → "Natanael Cano" (lrclib no encuentra con todos juntos)
const firstArtist = a => String(a || '').split(/\s*(?:,|&|\/|\bfeat\.?|\bft\.?|\bx\b|\by\b)\s*/i)[0].trim()

// getJson(url) → { status, data }
function createLyricsFinder({ getJson, Online }) {
  async function lrclib(params) {
    const url = LRCLIB + new URLSearchParams(params)
    for (let i = 0, wait = 1000; i < 4; i++, wait *= 2) {
      let r
      try { r = await getJson(url) } catch { await sleep(wait); continue }
      if (r.status === 429 || r.status === 503) { await sleep(wait); continue }
      if (r.status !== 200) throw new Error('lrclib http ' + r.status)
      return Array.isArray(r.data) ? r.data : []
    }
    throw new Error('lrclib no contestó')
  }

  async function lookup(song) {
    const title = cleanTitle(song.title), artist = song.artist || '', first = firstArtist(artist)
    const d = song.duration || 0
    let lrc = Online.pickLyrics(await lrclib({ track_name: title, artist_name: artist }), d)
    if (!lrc && first && first !== artist) lrc = Online.pickLyrics(await lrclib({ track_name: title, artist_name: first }), d)
    if (!lrc && title) lrc = Online.pickLyrics(await lrclib({ q: [first, title].filter(Boolean).join(' ') }), d)
    return lrc || null
  }

  async function find({ title, artist, duration }) {
    const q = [firstArtist(artist), cleanTitle(title)].filter(Boolean).join(' ').trim()
    if (!q) return []
    const list = await lrclib({ q })
    const d = +duration || 0
    return list
      .filter(r => r.syncedLyrics || r.plainLyrics)
      .map(r => ({ id: r.id, title: r.trackName || r.name || '', artist: r.artistName || '', album: r.albumName || '', duration: r.duration || 0,
                   synced: !!r.syncedLyrics, text: Online.cleanLyrics(r.syncedLyrics || r.plainLyrics) || '' }))
      .filter(r => r.text)
      .sort((a, b) => (d ? Math.abs(a.duration - d) - Math.abs(b.duration - d) : 0) || b.synced - a.synced)
      .slice(0, 20)
  }

  return { lrclib, lookup, find }
}

module.exports = { createLyricsFinder, cleanTitle, firstArtist }

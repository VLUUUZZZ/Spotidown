// YouTube Music con youtubei.js, sin nada de Node: lo usan la compu (internet.js) y el iPhone
// (mobile/src/internet-ios.js). Convierte lo que regresa youtubei.js en canciones de la app, busca,
// abre álbumes y relacionadas, y escoge el audio. Quien lo usa pone cómo conectarse (yt) y online.js.
const CLIENTS = ['VISIONOS', 'IOS', 'ANDROID_VR', 'ANDROID']
const BOT = /not a bot|LOGIN_REQUIRED|confirm (that )?you/i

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
// La dirección del audio con el PO token de la sesión (pot), como la pide el reproductor web
function withPot(url, pot) {
  if (!pot) return url
  const u = new URL(url)
  u.searchParams.set('pot', pot)
  return u.toString()
}

// yt() → la sesión de youtubei.js (Innertube); Online → online.js
function createYtMusic({ yt, Online }) {
  const toSongs = (list, max, dflt) => (list || []).map(x => toItem(x, dflt)).filter(Boolean).slice(0, max).map(Online.toSong)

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

  return { search, albums, album, related, toSongs }
}

module.exports = { CLIENTS, BOT, str, biggest, names, artistFromText, toItem, audioFormats, kbps, isM4a, pick, withPot, createYtMusic }

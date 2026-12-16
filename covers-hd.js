const fs     = require('fs')
const path   = require('path')
const crypto = require('crypto')

// Carátulas en HD donde se ven grandes (Reproduciendo y la portada de un álbum); las listas siguen con
// la de 400 px. Si la que trae el archivo es chica, se busca la del álbum en Deezer y luego en iTunes, y
// sólo se usa si el álbum y el artista coinciden. No se tocan los archivos de música: todo se guarda
// dentro de la app (covers-hd/).
const MIN_W = 900    // menos que esto se ve borrosa en grande
const MAX_W = 1200

const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\s*[([].*?[)\]]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim()
const firstArtist = a => String(a || '').split(/,|&| x | feat\.?| ft\.?/i)[0].trim()
const same = (a, b) => { a = fold(a); b = fold(b); return !!a && !!b && (a === b || a.startsWith(b) || b.startsWith(a)) }

const getJson = async url => (await fetch(url, { signal: AbortSignal.timeout(10000) })).json()

// Regresa la liga de la carátula, '' si no hay, o lanza error sin internet
async function findOnline(song) {
  const artist = firstArtist(song.artist), album = song.album || ''
  if (!artist) return ''
  if (album) {
    const d = await getJson('https://api.deezer.com/search/album?q=' + encodeURIComponent(`artist:"${artist}" album:"${album}"`))
    const hit = (d.data || []).find(x => same(x.title, album) && same(x.artist?.name, artist))
    if (hit?.cover_xl) return hit.cover_xl
  }
  // Sin álbum (sencillos): por la canción
  const t = await getJson('https://api.deezer.com/search/track?q=' + encodeURIComponent(`artist:"${artist}" track:"${song.title}"`))
  const th = (t.data || []).find(x => same(x.title, song.title) && same(x.artist?.name, artist) && (!album || same(x.album?.title, album)))
  if (th?.album?.cover_xl) return th.album.cover_xl
  const i = await getJson('https://itunes.apple.com/search?entity=' + (album ? 'album' : 'song') + '&limit=10&term=' + encodeURIComponent(`${artist} ${album || song.title}`))
  const ih = (i.results || []).find(x => same(album ? x.collectionName : x.trackName, album || song.title) && same(x.artistName, artist))
  return ih?.artworkUrl100 ? ih.artworkUrl100.replace(/\/\d+x\d+bb\./, '/1200x1200bb.') : ''
}

// readPicture(ruta) → Buffer de la carátula incrustada (o null); toJpeg(buffer, ancho) → { width, jpg } (o null)
module.exports = function createCoversHd(dir, { readPicture, toJpeg }) {
  const DIR  = path.join(dir, 'covers-hd')
  const SEEN = path.join(dir, 'covers-hd.json')
  let tried = {}   // lo que ya se buscó (artista + álbum): la liga encontrada o '' si no hubo
  try { tried = JSON.parse(fs.readFileSync(SEEN, 'utf8')) } catch {}
  const sha = s => crypto.createHash('sha1').update(s).digest('hex')

  function store(file, pic) {
    fs.mkdirSync(DIR, { recursive: true })
    fs.writeFileSync(file, pic.jpg)
    return file
  }

  // Regresa la ruta del JPG grande, o null si no hay nada mejor que la de siempre
  return async function hdCover(song) {
    if (!song?.path) return null
    const own = path.join(DIR, sha(`${song.path}|${song.mtime || 0}`) + '.jpg')
    if (fs.existsSync(own)) return own
    let mine = null
    if (!song.online) {
      const buf = await readPicture(song.path).catch(() => null)
      mine = buf ? toJpeg(buf, MAX_W) : null
      if (mine && mine.width >= MIN_W) return store(own, mine)
    }
    // Chica o sin carátula: una búsqueda por álbum (o canción suelta)
    const key = fold(firstArtist(song.artist)) + '|' + fold(song.album || song.title)
    const shared = path.join(DIR, 'album-' + sha(key) + '.jpg')
    if (fs.existsSync(shared)) return shared
    try {
      if (tried[key] === undefined) {
        tried[key] = await findOnline(song)
        try { fs.writeFileSync(SEEN, JSON.stringify(tried)) } catch {}
      }
      if (tried[key]) {
        const r = await fetch(tried[key], { signal: AbortSignal.timeout(15000) })
        const pic = r.ok ? toJpeg(Buffer.from(await r.arrayBuffer()), MAX_W) : null
        if (pic && pic.width > (mine?.width || 0)) return store(shared, pic)
      }
    } catch {}   // sin internet: sin guardar, se intenta otra vez después
    return mine && mine.width > 400 ? store(own, mine) : null
  }
}
Object.assign(module.exports, { same, firstArtist })

const fs   = require('fs')
const path = require('path')
const saveJson = require('./save-json')

// Foto y fans del artista (Deezer, sin key) para "Acerca del artista" y su página. Se guarda por
// artista: cada uno se busca una sola vez (30 días)
const TTL = 30 * 24 * 3600 * 1000
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]/gu, '')

module.exports = function createArtistInfo(dir) {
  const FILE = path.join(dir, 'artist-info.json')
  let cache = {}
  try { cache = JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch {}
  let timer = null
  function flush() {
    clearTimeout(timer)
    if (!timer) return
    timer = null
    try { saveJson(FILE, cache) } catch {}
  }
  const pending = new Map()

  async function lookup(name, k) {
    const r = await fetch('https://api.deezer.com/search/artist?limit=1&q=' + encodeURIComponent(name), { signal: AbortSignal.timeout(10000) })
    const j = await r.json()
    if (j.error) return null   // límite de peticiones: sin guardar
    const a = j.data?.[0]
    const info = a && fold(a.name) === fold(name) ? { name: a.name, picture: a.picture_xl, fans: a.nb_fan } : null
    cache[k] = { info, at: Date.now() }
    if (!timer) timer = setTimeout(flush, 3000)
    return info
  }
  function get(name) {
    const k = String(name || '').toLowerCase().trim()
    if (!k) return Promise.resolve(null)
    const c = cache[k]
    if (c && Date.now() - c.at < TTL) return Promise.resolve(c.info)
    if (!pending.has(k)) pending.set(k, lookup(name, k).catch(() => null).finally(() => pending.delete(k)))
    return pending.get(k)
  }
  return { get, flush }
}

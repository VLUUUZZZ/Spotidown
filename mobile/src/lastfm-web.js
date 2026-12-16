// Last.fm en el celular: lo mismo que lastfm.js de escritorio (etiquetas de género/mood y
// canciones parecidas, con caché), guardando en el celular en lugar de archivos.
import { readJson, writeJson, getJson } from './store.js'

const API       = 'https://ws.audioscrobbler.com/2.0/'
const GAP_MS    = 250          // Last.fm permite ~5 peticiones por segundo
const DAY       = 24 * 3600 * 1000
const TAGS_TTL  = 90 * DAY
const SIM_TTL   = 30 * DAY
const MIN_COUNT = 3            // tags con menos peso suelen ser ruido
const TEMP_ERRORS = new Set([8, 11, 16, 29])   // fallos temporales del servidor: no se cachean
const KEY = 'sd.lastfmKey'

const sleep = ms => new Promise(r => setTimeout(r, ms))
const asList = x => Array.isArray(x) ? x : x ? [x] : []
function cleanTags(list) {
  return asList(list)
    .map(t => [String(t.name || '').toLowerCase().trim(), +t.count || 0])
    .filter(([n, c]) => n && c >= MIN_COUNT)
    .slice(0, 20)
}

// ── Sin key de Last.fm: géneros gratis y sin cuenta, por artista ──
// MusicBrainz (etiquetas que pone la comunidad, como Last.fm; 1 consulta por segundo) e iTunes
// (el género principal del artista). Sus nombres se pasan a los que entiende la app (generos.js).
const MB_UA = 'Spotidown/1.0 ( https://github.com/VLUUUZZZ/Spotidown )'
const ITUNES_MAP = {
  'música mexicana': 'regional mexicano', 'musica mexicana': 'regional mexicano', 'regional mexicano': 'regional mexicano',
  'mexican': 'regional mexicano', 'regional mexican': 'regional mexicano', 'urbano latino': 'urbano latino', 'urban latino': 'urbano latino',
  'pop latino': 'pop latino', 'latin pop': 'pop latino', 'latino': 'latin', 'latin': 'latin', 'música tropical': 'cumbia', 'tropical': 'cumbia',
  'salsa y tropical': 'salsa', 'rock y alternativo': 'rock', 'rock latino': 'rock en español', 'alternativa': 'alternative',
  'alternative': 'alternative', 'alternativo latino': 'rock en español', 'hip-hop/rap': 'hip hop', 'hip hop/rap': 'hip hop', 'r&b/soul': 'r&b',
  'electrónica': 'electronic', 'electronic': 'electronic', 'dance': 'dance', 'pop': 'pop', 'rock': 'rock', 'metal': 'metal', 'jazz': 'jazz',
  'clásica': 'classical', 'classical': 'classical', 'k-pop': 'k-pop', 'reggae': 'reggae', 'baladas y boleros': 'balada', 'romántica': 'balada',
  'cantautores': 'cantautor', 'singer/songwriter': 'cantautor', 'indie pop': 'indie pop', 'indie rock': 'indie rock', 'banda': 'banda',
  'norteño': 'norteño', 'ranchera': 'ranchera', 'mariachi': 'mariachi', 'cumbia': 'cumbia', 'bachata': 'bachata', 'merengue': 'merengue',
  'reggaeton': 'reggaeton', 'reggaetón': 'reggaeton', 'trap latino': 'trap latino', 'pop en español': 'pop en español',
  'folk': 'folk', 'rock en español': 'rock en español', 'hip-hop': 'hip hop', 'rap': 'rap', 'country': 'country',
}
const norm = t => String(t || '').toLowerCase().trim()
async function freeArtistTags(artist) {
  const out = new Map()
  const add = (t, c) => { t = norm(t); if (t) out.set(t, Math.max(out.get(t) || 0, c)) }
  try {
    const d = await getJson('https://musicbrainz.org/ws/2/artist/?fmt=json&limit=3&query=' + encodeURIComponent(`artist:"${artist}"`), { 'user-agent': MB_UA, accept: 'application/json' })
    const best = (d?.artists || []).find(a => norm(a.name) === norm(artist) || (a.score || 0) >= 95)
    let tags = best?.tags || []
    if (best?.id) {
      // (la búsqueda casi nunca trae las etiquetas: se piden aparte, con géneros)
      await sleep(1100)
      const full = await getJson(`https://musicbrainz.org/ws/2/artist/${best.id}?fmt=json&inc=genres+tags`, { 'user-agent': MB_UA, accept: 'application/json' })
      tags = [...(full?.genres || []), ...(full?.tags || []), ...tags]
    }
    tags = [...tags].sort((a, b) => b.count - a.count)
    const top = tags[0]?.count || 1
    for (const t of tags.slice(0, 12)) if (t.count > 0) add(t.name, Math.round(30 + 70 * t.count / top))
  } catch {}
  await sleep(1100)
  try {
    const d = await getJson('https://itunes.apple.com/search?entity=musicArtist&limit=3&country=mx&term=' + encodeURIComponent(artist))
    const best = (d?.results || []).find(a => norm(a.artistName) === norm(artist)) || d?.results?.[0]
    const g = norm(best?.primaryGenreName)
    if (g && g !== 'música' && g !== 'music') add(ITUNES_MAP[g] || g, 100)
  } catch {}
  await sleep(2000)   // iTunes deja ~20 consultas por minuto
  return [...out].sort((a, b) => b[1] - a[1]).slice(0, 20)
}

export function createLastfm() {
  let cache = { version: 1, tracks: {}, artists: {}, similar: {} }
  const ready = readJson('lastfm-cache.json', {}).then(c => { cache = Object.assign(cache, c) })
  const key = () => localStorage.getItem(KEY) || ''

  let saveTimer = null
  const scheduleSave = () => { if (!saveTimer) saveTimer = setTimeout(flush, 3000) }
  function flush() { clearTimeout(saveTimer); saveTimer = null; writeJson('lastfm-cache.json', cache) }

  // Todas las peticiones pasan por una cola para respetar el límite de Last.fm
  let chain = Promise.resolve()
  function call(params, k = key()) {
    const run = chain.then(async () => {
      const url = API + '?' + new URLSearchParams({ ...params, api_key: k, format: 'json', autocorrect: '1' })
      for (let attempt = 0; ; attempt++) {
        let data
        try { data = await getJson(url) }
        catch {
          if (attempt < 2) { await sleep(2000); continue }
          throw new Error('network')
        }
        if (data.error === 10 || data.error === 26) throw new Error('invalid-key')
        if (TEMP_ERRORS.has(data.error)) {
          if (attempt < 3) { await sleep(5000); continue }
          throw new Error('network')
        }
        return data.error ? null : data
      }
    })
    chain = run.catch(() => {}).then(() => sleep(GAP_MS))
    return run
  }
  const fresh = (e, ttl) => e && Date.now() - e.at < ttl

  return {
    hasKey: () => !!key(),
    async setKey(k) {
      k = String(k || '').trim()
      if (k) {
        try { await call({ method: 'artist.gettoptags', artist: 'Queen' }, k) }
        catch (e) {
          return { ok: false, error: e.message === 'invalid-key' ? 'La API key no es válida.' : 'No se pudo conectar con Last.fm. Revisa tu internet.' }
        }
        localStorage.setItem(KEY, k)
      } else localStorage.removeItem(KEY)
      return { ok: true }
    },
    async cached() {
      await ready
      const pick = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v.tags]))
      return { tracks: pick(cache.tracks), artists: pick(cache.artists) }
    },
    async tags(q) {
      await ready
      if (!key()) {
        // Sin key: sólo por artista (una consulta por artista, no por canción), con fuentes gratis
        let a = cache.artists[q.akey]
        if (!fresh(a, TAGS_TTL)) {
          const run = chain.then(() => freeArtistTags(q.artist))
          chain = run.catch(() => {})
          a = cache.artists[q.akey] = { tags: await run, at: Date.now(), free: true }
          scheduleSave()
        }
        if (!cache.tracks[q.key]) { cache.tracks[q.key] = { tags: [], at: Date.now(), free: true }; scheduleSave() }
        return { track: cache.tracks[q.key].tags, artist: a.tags }
      }
      let t = cache.tracks[q.key]
      if (t?.free) t = null   // con key, Last.fm sustituye lo de las fuentes gratis
      if (!fresh(t, TAGS_TTL)) {
        const d = await call({ method: 'track.gettoptags', artist: q.artist, track: q.title })
        t = cache.tracks[q.key] = { tags: cleanTags(d?.toptags?.tag), at: Date.now() }
        scheduleSave()
      }
      let a = cache.artists[q.akey]
      if (a?.free) a = null
      if (!fresh(a, TAGS_TTL)) {
        const d = await call({ method: 'artist.gettoptags', artist: q.artist })
        a = cache.artists[q.akey] = { tags: cleanTags(d?.toptags?.tag), at: Date.now() }
        scheduleSave()
      }
      return { track: t.tags, artist: a.tags }
    },
    async similar(q) {
      await ready
      if (!key()) return null
      const s = cache.similar[q.key]
      if (fresh(s, SIM_TTL)) return s.data
      const [tr, ar] = await Promise.all([
        call({ method: 'track.getsimilar', artist: q.artist, track: q.title, limit: '150' }),
        call({ method: 'artist.getsimilar', artist: q.artist, limit: '50' }),
      ])
      const data = {
        tracks:  asList(tr?.similartracks?.track).map(x => [x.artist?.name || '', x.name || '', +x.match || 0]),
        artists: asList(ar?.similarartists?.artist).map(x => [x.name || '', +x.match || 0]),
      }
      cache.similar[q.key] = { data, at: Date.now() }
      scheduleSave()
      return data
    },
    // Artistas parecidos a uno (para "A los fans también les gusta" en la página del artista)
    async similarArtists(artist) {
      await ready
      if (!key()) return []
      const k = 'ar:' + String(artist).toLowerCase()
      const s = cache.similar[k]
      if (fresh(s, SIM_TTL)) return s.data
      const d = await call({ method: 'artist.getsimilar', artist, limit: '15' })
      const data = asList(d?.similarartists?.artist).map(x => x.name).filter(Boolean)
      cache.similar[k] = { data, at: Date.now() }
      scheduleSave()
      return data
    },
    flush,
  }
}

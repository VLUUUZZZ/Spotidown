const fs   = require('fs')
const path = require('path')
const saveJson = require('./save-json')

// Reemplazo gratis de Last.fm (que desde el 1 de diciembre de 2026 pide Pro para esto):
// - Similares: Deezer (sin key). Radio del artista = canciones que la gente escucha junto con él,
//   y artistas relacionados.
// - Géneros y mood: Claude, en tandas, con las mismas etiquetas que entiende la app.
// Devuelve lo mismo que lastfm.js (tags → { track, artist }, similar → { tracks, artists }),
// así el renderer no distingue de dónde viene.

const DEEZER   = 'https://api.deezer.com'
const GAP_MS   = 120           // Deezer permite 50 peticiones cada 5 s
const DAY      = 24 * 3600 * 1000
const TAGS_TTL = 90 * DAY
const SIM_TTL  = 30 * DAY
const BATCH    = 20            // canciones por pregunta a Claude
const WAIT_MS  = 250           // se juntan las que llegan casi al mismo tiempo

const sleep = ms => new Promise(r => setTimeout(r, ms))
function readJson(p, def) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return def }
}
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

// Las etiquetas que la app convierte en géneros y moods (ui/generos.js: GENRES) más las que
// marcan a un artista como latino (LATIN_TAGS)
const VOCAB = [
  'salsa', 'cumbia', 'cumbia sonidera', 'cumbia norteña', 'corridos tumbados', 'corridos', 'corridos bélicos', 'sierreño',
  'regional mexicano', 'banda', 'norteño', 'grupera', 'mariachi', 'ranchera', 'duranguense',
  'reggaeton', 'perreo', 'dembow', 'latin trap', 'bachata', 'merengue', 'vallenato', 'latin pop',
  'rock en español', 'indie', 'indie pop', 'indie rock', 'bedroom pop', 'indie folk', 'folk', 'alternative',
  'balada', 'bolero', 'pop', 'dance pop', 'synthpop', 'pop rock', 'rock', 'classic rock', 'hard rock', 'punk',
  'metal', 'hip-hop', 'rap', 'trap', 'rnb', 'soul', 'electronic', 'house', 'techno', 'edm', 'k-pop', 'jazz', 'classical',
  'dance', 'party', 'drinking', 'happy', 'chill', 'acoustic', 'sad', 'heartbreak', 'romantic', 'love', 'energetic', 'workout',
  'mexico', 'latin', 'spanish', 'argentina', 'colombia', 'puerto rico', 'chile',
]

const SYSTEM = 'Eres un experto en música, sobre todo latina y mexicana. Clasificas canciones con etiquetas como las de ' +
  'Last.fm. Usa SÓLO etiquetas de esta lista: ' + VOCAB.join(', ') + '. ' +
  'Cada etiqueta lleva un peso de 1 a 100: 100 para el género principal, 50-80 para géneros secundarios y para el ánimo ' +
  '(dance, party, drinking, happy, chill, sad, heartbreak, romantic, energetic…) cuando de verdad le queda a la canción. ' +
  'En artist pon los géneros del artista en general y, si es latino, también su país o latin. ' +
  'Si no conoces la canción, deja track vacío y llena sólo artist; si tampoco conoces al artista, deja los dos vacíos. ' +
  'No inventes: es mejor vacío que equivocado. Contesta todas las canciones, con el mismo n que traen.'

const TAG = { type: 'object', properties: { name: { type: 'string' }, weight: { type: 'integer' } }, required: ['name', 'weight'] }
const SCHEMA = {
  type: 'object',
  properties: {
    songs: { type: 'array', items: { type: 'object', properties: {
      n: { type: 'integer' }, track: { type: 'array', items: TAG }, artist: { type: 'array', items: TAG },
    }, required: ['n', 'track', 'artist'] } },
  },
  required: ['songs'],
}
const VOCAB_SET = new Set(VOCAB)
const toTags = list => (Array.isArray(list) ? list : [])
  .map(t => [String(t.name || '').toLowerCase().trim(), Math.max(0, Math.min(100, Math.round(+t.weight || 0)))])
  .filter(([n, c]) => VOCAB_SET.has(n) && c >= 3)
  .sort((a, b) => b[1] - a[1]).slice(0, 12)

module.exports = function createMusicInfo(dir, claude) {
  const CACHE_PATH = path.join(dir, 'musicinfo-cache.json')
  const cache = Object.assign({ version: 1, tracks: {}, artists: {}, similar: {}, deezer: {} }, readJson(CACHE_PATH, {}))

  let saveTimer = null
  function scheduleSave() { if (!saveTimer) saveTimer = setTimeout(flush, 3000) }
  function flush() {
    clearTimeout(saveTimer)
    saveTimer = null
    try { saveJson(CACHE_PATH, cache) } catch (e) { console.error('musicinfo cache save error:', e.message) }
  }
  const fresh = (entry, ttl) => entry && Date.now() - entry.at < ttl

  // ── Deezer ──────────────────────────────────────────────────────────────────
  let chain = Promise.resolve()
  function deezer(pathAndQuery) {
    const run = chain.then(async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await fetch(DEEZER + pathAndQuery, { signal: AbortSignal.timeout(15000) })
          const j = await res.json()
          if (j.error?.code === 4 && attempt < 3) { await sleep(5000); continue }   // límite de peticiones
          if (j.error) return null
          return j
        } catch {
          if (attempt < 2) { await sleep(2000); continue }
          throw new Error('network')
        }
      }
    })
    chain = run.catch(() => {}).then(() => sleep(GAP_MS))
    return run
  }

  // Id del artista en Deezer (se guarda: no cambia)
  async function artistId(name) {
    const k = norm(name)
    if (k in cache.deezer) return cache.deezer[k]
    const j = await deezer('/search/artist?limit=5&q=' + encodeURIComponent(name))
    const list = j?.data || []
    const hit = list.find(a => norm(a.name) === k) || list[0]
    cache.deezer[k] = hit ? hit.id : null
    scheduleSave()
    return cache.deezer[k]
  }

  async function similar(q) {
    const s = cache.similar[q.key]
    if (fresh(s, SIM_TTL)) return s.data
    const id = await artistId(q.artist)
    let tracks = [], artists = []
    if (id) {
      const [radio, related] = await Promise.all([
        deezer(`/artist/${id}/radio?limit=100`),
        deezer(`/artist/${id}/related?limit=50`),
      ])
      // Deezer no da un "qué tanto se parece": se usa el orden en que los regresa
      const r = radio?.data || [], a = related?.data || []
      tracks  = r.map((t, i) => [t.artist?.name || '', t.title_short || t.title || '', 1 - 0.7 * i / Math.max(1, r.length)])
      artists = a.map((x, i) => [x.name || '', 1 - 0.8 * i / Math.max(1, a.length)])
    }
    const data = { tracks, artists }
    cache.similar[q.key] = { data, at: Date.now() }
    scheduleSave()
    return data
  }

  // Artistas parecidos a uno (para "A los fans también les gusta" en la página del artista)
  async function similarArtists(name) {
    const k = 'ar:' + norm(name)
    const s = cache.similar[k]
    if (fresh(s, SIM_TTL)) return s.data
    const id = await artistId(name)
    const r = id ? await deezer(`/artist/${id}/related?limit=15`) : null
    const data = (r?.data || []).map(x => x.name).filter(Boolean)
    cache.similar[k] = { data, at: Date.now() }
    scheduleSave()
    return data
  }

  // ── Claude: géneros y mood en tandas ────────────────────────────────────────
  // Las peticiones que llegan juntas (el renderer pide de 20 en 20) se van en una sola pregunta
  let pending = [], timer = null
  function flushTags() {
    clearTimeout(timer); timer = null
    const batch = pending.splice(0, BATCH)
    if (pending.length) timer = setTimeout(flushTags, 0)
    if (!batch.length) return
    const list = batch.map((p, n) => `${n + 1}. ${p.q.artist} — ${p.q.title}`).join('\n')
    claude.ask(SYSTEM, 'Canciones:\n' + list, SCHEMA).then(r => {
      const byN = new Map((r?.songs || []).map(x => [x.n, x]))
      batch.forEach((p, n) => {
        const x = byN.get(n + 1)
        const t = { tags: toTags(x?.track), at: Date.now() }
        const a = { tags: toTags(x?.artist), at: Date.now() }
        cache.tracks[p.q.key] = t
        // Un artista ya clasificado con etiquetas no se pisa con una respuesta vacía
        if (a.tags.length || !cache.artists[p.q.akey]?.tags?.length) cache.artists[p.q.akey] = a
        p.resolve({ track: t.tags, artist: cache.artists[p.q.akey].tags })
      })
      scheduleSave()
    }, e => batch.forEach(p => p.reject(e)))
  }

  function tags(q) {
    const t = cache.tracks[q.key], a = cache.artists[q.akey]
    if (fresh(t, TAGS_TTL) && fresh(a, TAGS_TTL)) return Promise.resolve({ track: t.tags, artist: a.tags })
    return new Promise((resolve, reject) => {
      pending.push({ q, resolve, reject })
      if (pending.length >= BATCH) flushTags()
      else if (!timer) timer = setTimeout(flushTags, WAIT_MS)
    })
  }

  return {
    cached() {
      const pick = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v.tags]))
      return { tracks: pick(cache.tracks), artists: pick(cache.artists) }
    },
    tags, similar, similarArtists, flush,
  }
}

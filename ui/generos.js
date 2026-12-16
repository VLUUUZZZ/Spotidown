// Artistas, álbumes, géneros y moods. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Agrupación: artistas y álbumes ────────────────────────────────────────────
let groupsCache = null

function getGroups() {
  if (groupsCache) return groupsCache
  const artists = new Map(), albums = new Map(), folders = new Map()
  for (const s of allSongs) {
    // Carpeta donde está la canción (muchos las usan como playlists)
    const dir = s.path.replace(/[\\/][^\\/]*$/, '')
    if (!folders.has(dir)) folders.set(dir, { kind: 'folder', key: dir, name: folderName(s), songs: [] })
    folders.get(dir).songs.push(s)
    const names = splitArtists(s.artist)
    for (const n of (names.length ? names : ['Artista desconocido'])) {
      const k = n.toLowerCase()
      if (!artists.has(k)) artists.set(k, { kind: 'artist', key: k, name: n, songs: [] })
      artists.get(k).songs.push(s)
    }
    const ak = albumKey(s)
    if (!albums.has(ak)) albums.set(ak, { kind: 'album', key: ak, name: s.album || folderName(s), artist: names[0] || '', songs: [] })
    albums.get(ak).songs.push(s)
  }
  const UNKNOWN = 'artista desconocido'
  const byName = (a, b) => (a.key === UNKNOWN) - (b.key === UNKNOWN) || a.name.localeCompare(b.name)
  groupsCache = {
    artists, albums, folders,
    artistList: [...artists.values()].sort(byName),
    albumList:  [...albums.values()].sort(byName),
    folderList: [...folders.values()].sort((a, b) => a.name.localeCompare(b.name)),
  }
  return groupsCache
}

const groupCtx = g => ({ key: `${g.kind}:${g.key}`, title: g.name })

// ── Géneros y mood (etiquetas de Last.fm) ─────────────────────────────────────
// Cada canción se clasifica con SUS etiquetas en Last.fm; las del artista sólo se
// usan si la canción no trae ningún género (así una cumbia de un artista de
// reggaetón cae en Cumbia y no en Reggaetón).
const GENRES = [
  { id: 'salsa',      name: 'Salsa',             color: [200, 50, 40],  tags: ['salsa', 'salsa romantica', 'salsa romántica', 'salsa dura', 'timba', 'son cubano'] },
  { id: 'cumbia',     name: 'Cumbia',            color: [230, 120, 20], tags: ['cumbia', 'cumbia villera', 'cumbia sonidera', 'tecnocumbia', 'cumbia mexicana', 'cumbia norteña', 'cumbia nortena', 'cumbia andina', 'cumbia colombiana', 'chicha', 'cumbia pop', 'electrocumbia', 'eletrocumbia', 'electro cumbia', 'cumbia electronica', 'cumbia electrónica', 'cumbia rebajada'] },
  { id: 'corridos',   name: 'Corridos',          color: [120, 80, 40],  tags: ['corridos tumbados', 'corridos', 'corrido', 'corridos belicos', 'corridos bélicos', 'corrido tumbado', 'sierreno', 'sierreño', 'tumbado'] },
  { id: 'regional',   name: 'Regional mexicano', color: [30, 120, 60],  tags: ['regional mexicano', 'regional mexican', 'musica mexicana', 'música mexicana', 'banda', 'banda sinaloense', 'norteno', 'norteño', 'grupera', 'grupero', 'mariachi', 'ranchera', 'duranguense', 'tejano', 'tex-mex'] },
  // Grabaciones en vivo: se detectan por el título o el álbum ("(En Vivo)", "Live at…"), no por Last.fm
  { id: 'envivo',     name: 'En vivo',           color: [180, 30, 60],  tags: ['en vivo', 'live recording'],
    alias: ['en vivo', 'vivo', 'live', 'concierto', 'conciertos', 'directo'] },
  { id: 'reggaeton',  name: 'Reggaetón',         color: [220, 40, 140], tags: ['reggaeton', 'reggaetón', 'regueton', 'perreo', 'dembow', 'urbano latino', 'latin urban', 'neoperreo', 'urbano'],
    alias: ['bellakeo', 'bellaqueo', 'bellaco', 'bellaca', 'bellakas', 'perrear', 'perreito'] },
  { id: 'trap-latino',name: 'Trap latino',       color: [90, 40, 160],  tags: ['latin trap', 'trap latino', 'trap en español', 'trap en espanol', 'spanish trap', 'argentine trap', 'trap argentino'] },
  { id: 'bachata',    name: 'Bachata',           color: [180, 30, 80],  tags: ['bachata'] },
  { id: 'merengue',   name: 'Merengue',          color: [240, 160, 20], tags: ['merengue'] },
  { id: 'vallenato',  name: 'Vallenato',         color: [140, 110, 30], tags: ['vallenato'] },
  { id: 'pop-latino', name: 'Pop latino',        color: [230, 70, 90],  tags: ['latin pop', 'pop latino', 'pop en español', 'pop en espanol', 'spanish pop', 'mexican pop'] },
  { id: 'rock-es',    name: 'Rock en español',   color: [70, 70, 90],   tags: ['rock en español', 'rock en espanol', 'rock mexicano', 'latin rock', 'rock nacional', 'spanish rock', 'rock argentino', 'rock latino'] },
  { id: 'indie',      name: 'Indie / Folk',      color: [60, 130, 140], tags: ['indie', 'indie pop', 'indie rock', 'bedroom pop', 'indie folk', 'dream pop', 'indie latino', 'alternative', 'alternativo', 'folk', 'contemporary folk'] },
  { id: 'balada',     name: 'Baladas',           color: [150, 60, 110], tags: ['balada', 'baladas', 'ballad', 'bolero', 'balada romantica', 'balada romántica', 'romantica'] },
  { id: 'pop',        name: 'Pop',               color: [40, 110, 220], tags: ['pop', 'dance pop', 'synthpop', 'electropop', 'teen pop', 'pop rock'] },
  { id: 'rock',       name: 'Rock',              color: [110, 30, 30],  tags: ['rock', 'classic rock', 'hard rock', 'alternative rock', 'punk', 'pop punk', 'grunge', 'punk rock'] },
  { id: 'metal',      name: 'Metal',             color: [50, 50, 50],   tags: ['metal', 'heavy metal', 'nu metal', 'metalcore', 'thrash metal'] },
  { id: 'hiphop',     name: 'Hip hop / Rap',     color: [180, 100, 30], tags: ['hip-hop', 'hip hop', 'rap', 'hiphop', 'trap', 'underground hip-hop', 'rap en español'] },
  { id: 'rnb',        name: 'R&B / Soul',        color: [100, 50, 130], tags: ['rnb', 'r&b', 'soul', 'neo-soul', 'contemporary r&b'] },
  { id: 'electronica',name: 'Electrónica',       color: [20, 140, 180], tags: ['electronic', 'edm', 'house', 'techno', 'electro', 'dubstep', 'trance', 'deep house', 'electronica'] },
  { id: 'kpop',       name: 'K-pop',             color: [240, 90, 160], tags: ['k-pop', 'kpop'] },
  { id: 'jazz',       name: 'Jazz',              color: [160, 120, 60], tags: ['jazz'] },
  { id: 'clasica',    name: 'Clásica',           color: [120, 100, 80], tags: ['classical', 'clasica', 'clásica'] },
  // Mood: sólo con etiquetas de la canción (las del artista no dicen nada del mood)
  // alias: palabras con las que se encuentra en el buscador ("canciones tristes" → Triste)
  { id: 'm-bailar',   name: 'Para bailar',       color: [230, 50, 100], mood: true, tags: ['dance', 'party', 'perreo', 'bailable', 'fiesta', 'club'],
    alias: ['bailar', 'bailable', 'bailables', 'fiesta', 'perreo', 'party', 'antro', 'reventon'] },
  { id: 'm-peda',     name: 'Para la peda',      color: [190, 110, 30], mood: true, tags: ['drinking', 'drinking songs', 'borracho'],
    alias: ['peda', 'pisto', 'chupe', 'borracho', 'borrachera', 'cantina', 'cheve', 'cerveza', 'tomar', 'drinking', 'pedo'] },
  { id: 'm-feliz',    name: 'Feliz / Alegre',    color: [235, 180, 30], mood: true, tags: ['happy', 'feel good', 'cheerful', 'fun', 'alegre', 'feliz'],
    alias: ['feliz', 'felices', 'alegre', 'alegres', 'alegria', 'happy', 'contento', 'buena vibra', 'good vibes'] },
  { id: 'm-chill',    name: 'Tranqui',           color: [60, 140, 120], mood: true, tags: ['chill', 'chillout', 'relax', 'relaxing', 'mellow', 'lo-fi', 'lofi', 'calm', 'acoustic'],
    alias: ['tranqui', 'tranquila', 'tranquilas', 'relajada', 'relajante', 'relax', 'chill', 'calma', 'dormir', 'estudiar'] },
  { id: 'm-triste',   name: 'Triste / Despecho', color: [60, 80, 150],  mood: true, tags: ['sad', 'melancholic', 'melancholy', 'heartbreak', 'despecho', 'triste', 'depressing', 'emotional'],
    alias: ['triste', 'tristes', 'tristeza', 'despecho', 'llorar', 'sad', 'desamor', 'ardido', 'ardida', 'dolido', 'melancolica', 'corazon roto', 'depre'] },
  { id: 'm-romance',  name: 'Romántica',         color: [200, 60, 80],  mood: true, tags: ['romantic', 'love', 'love songs', 'romantico', 'romántico', 'amor', 'love song'],
    alias: ['romantica', 'romanticas', 'romance', 'amor', 'enamorado', 'enamorada', 'love', 'cursi'] },
  { id: 'm-energia',  name: 'Con energía',       color: [240, 140, 20], mood: true, tags: ['energetic', 'upbeat', 'workout', 'gym', 'hype'],
    alias: ['energia', 'gym', 'ejercicio', 'motivacion', 'prender', 'animo', 'animada', 'entrenar'] },
]
const GENRE_BY_ID = new Map(GENRES.map(g => [g.id, g]))
const TAG_TO_GENRE = new Map()
for (const g of GENRES) for (const t of g.tags) if (!TAG_TO_GENRE.has(t) || g.mood) TAG_TO_GENRE.set(t, g.id)
// 'perreo' es género (Reggaetón) y mood (Para bailar): se cuenta en ambos
const TAG_EXTRA = new Map([['perreo', 'reggaeton']])
const LATIN_TAGS = new Set(['mexico', 'mexican', 'latin', 'latino', 'spanish', 'español', 'espanol', 'argentina',
  'colombia', 'puerto rico', 'chile', 'peru', 'venezuela', 'en español', 'reggaeton', 'corridos tumbados'])
const LATIN_REMAP = [['rock', 'rock-es'], ['pop', 'pop-latino'], ['hiphop', 'trap-latino']]

// Estilos del modelo de audio (Discogs) → géneros de la app
const AUDIO_STYLE = {
  'Latin---Cumbia': 'cumbia', 'Latin---Porro': 'cumbia',
  'Latin---Salsa': 'salsa', 'Latin---Descarga': 'salsa', 'Latin---Son Montuno': 'salsa', 'Latin---Son': 'salsa',
  'Latin---Guaracha': 'salsa', 'Latin---Mambo': 'salsa', 'Latin---Boogaloo': 'salsa', 'Latin---Pachanga': 'salsa',
  'Latin---Charanga': 'salsa', 'Latin---Cubano': 'salsa', 'Latin---Guaguancó': 'salsa', 'Latin---Afro-Cuban': 'salsa',
  'Latin---Cha-Cha': 'salsa',
  'Latin---Merengue': 'merengue', 'Latin---Vallenato': 'vallenato', 'Latin---Reggaeton': 'reggaeton',
  'Latin---Norteño': 'regional', 'Latin---Ranchera': 'regional', 'Latin---Mariachi': 'regional', 'Latin---Tejano': 'regional',
  'Latin---Bolero': 'balada', 'Pop---Ballad': 'balada', 'Folk, World, & Country---Folk': 'indie',
}
function styleToGenre(name) {
  if (AUDIO_STYLE[name]) return AUDIO_STYLE[name]
  const [parent, style = ''] = name.split('---')
  if (/metal|grind|thrash|doom/i.test(style)) return 'metal'
  if (parent === 'Rock')        return /indie|dream pop|shoegaze|lo-fi/i.test(style) ? 'indie' : 'rock'
  if (parent === 'Hip Hop')     return 'hiphop'
  if (parent === 'Electronic')  return /dance-pop|synth-pop/i.test(style) ? 'pop' : style === 'Hip Hop' ? 'hiphop' : 'electronica'
  if (parent === 'Funk / Soul') return 'rnb'
  if (parent === 'Jazz')        return 'jazz'
  if (parent === 'Classical')   return 'clasica'
  if (parent === 'Pop')         return style === 'Indie Pop' ? 'indie' : style === 'K-pop' ? null : 'pop'
  return null
}
// Ritmos que el audio reconoce con mucha seguridad: mandan sobre el género del artista
const AUDIO_DISTINCT = new Set(['cumbia', 'salsa', 'merengue', 'vallenato', 'regional', 'reggaeton'])
const AUDIO_FAMILY   = { regional: ['corridos'], reggaeton: ['trap-latino', 'pop-latino'] }
const LIVE_RE = /\b(en vivo|en directo|ao vivo)\b|[([/]\s*live\b|-\s*live\b|\blive (at|from|in|en|desde)\b/i
const TITLE_HINT = /\b(cumbia|cumbias|salsa|bachata|merengue|vallenato|corrido|corridos)\b/i
const TITLE_HINT_GENRE = { cumbia: 'cumbia', cumbias: 'cumbia', salsa: 'salsa', bachata: 'bachata', merengue: 'merengue',
                           vallenato: 'vallenato', corrido: 'corridos', corridos: 'corridos' }
const AUDIO_CHECKABLE = ['clasica', 'jazz', 'metal', 'electronica', 'salsa', 'cumbia', 'merengue', 'vallenato']
const DANCE_GENRES   = ['cumbia', 'salsa', 'merengue', 'reggaeton', 'bachata']
const AUDIO_MOOD = {
  sad: 'm-triste', melancholic: 'm-triste', romantic: 'm-romance', love: 'm-romance', happy: 'm-feliz', fun: 'm-feliz',
  calm: 'm-chill', relaxing: 'm-chill', soft: 'm-chill', meditative: 'm-chill',
  party: 'm-bailar', groovy: 'm-bailar', energetic: 'm-energia', upbeat: 'm-energia', powerful: 'm-energia',
}
// El modelo de mood da valores bajos (entrenado con música de stock); estos umbrales
// dejan ~10% de la biblioteca en cada uno
const AUDIO_MOOD_MIN = { 'm-chill': 0.08, 'm-energia': 0.2 }
// [clave de lyrics-mood.js, mood, palabras clave por cada 100 palabras para contar]
// Umbrales calibrados con la biblioteca (~15% de canciones por mood)
const LYRIC_MOODS = [
  ['triste', 'm-triste', 2.5], ['romance', 'm-romance', 1.8], ['feliz', 'm-feliz', 0.8],
  ['bailar', 'm-bailar', 1.0], ['peda', 'm-peda', 0.8],
]
const LYRIC_MOOD_IDS = new Set(LYRIC_MOODS.map(([, id]) => id))

const rgb = ([r, g, b]) => `rgb(${r} ${g} ${b})`

const lfm = { ready: false, tracks: {}, artists: {} }   // caché de Last.fm en memoria
const audioFeat = new Map()   // path → { styles, moods, vec } del análisis de audio
let songsByKey  = new Map()   // lfmKey → canciones (para cruzar con "similares")
let genreCache  = null

function normKey(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

// Quita "(feat. X)", "- Remastered 2011", "(En Vivo)"… para encontrarla en Last.fm
function cleanTitle(t) {
  const c = String(t || '')
    .replace(/\s*[([](?:feat|ft|with|con|prod)\.?\s[^)\]]*[)\]]/gi, '')
    .replace(/\s*[([][^)\]]*(?:remaster|en vivo|live|official|video|audio|lyric|letra|visualizer|versi[oó]n)[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+[^-]*(?:remaster|en vivo|live|versi[oó]n)[^-]*$/i, '')
    .trim()
  return c || String(t || '')
}

const trackKey = (artist, title) => normKey(artist) + '|' + normKey(cleanTitle(title))

function lookupOf(song) {
  const artist = splitArtists(song.artist)[0]
  if (!artist || !song.title) return null
  const title = cleanTitle(song.title)
  return { key: trackKey(artist, title), akey: normKey(artist), artist, title }
}

function applyTags(song) {
  const q = lookupOf(song)
  song.lfmKey  = q?.key
  song.lfmAkey = q?.akey
  const t = q ? lfm.tracks[q.key] : null
  const a = q ? lfm.artists[q.akey] : null

  // Vector de etiquetas para comparar canciones (radio)
  const vec = new Map()
  const addVec = (tags, w) => { for (const [n, c] of tags || []) vec.set(n, (vec.get(n) || 0) + w * c / 100) }
  addVec(t, 1)
  addVec(a, t?.length ? 0.3 : 0.8)
  song.tagVec = vec

  const score = new Map()
  const addScore = (tags, w, moods) => {
    for (const [n, c] of tags || []) {
      for (const id of [TAG_TO_GENRE.get(n), TAG_EXTRA.get(n)]) {
        if (!id || !!GENRE_BY_ID.get(id).mood !== moods) continue
        score.set(id, Math.max(score.get(id) || 0, w * c / 100))
      }
    }
  }
  addScore(t, 1, false)
  const trackHasGenre = score.size > 0
  if (trackHasGenre) {
    addScore(a, 0.25, false)   // 0.25 nunca llega al umbral: el artista sólo rellena huecos
  } else {
    // Las etiquetas de artista traen mucha basura ("All", "mexico"…) y el género real
    // puede tener poco peso (Espinoza Paz → banda: 5); se escala al mejor género que tenga
    addScore(a, 1, false)
    const top = Math.max(0, ...score.values())
    if (top) for (const [id, v] of score) score.set(id, v / top)
  }

  // El título a veces lo dice ("Baila Esta Cumbia", "Yo No Sé Mañana (salsa)")
  const hint = TITLE_HINT.exec(song.title || '')
  if (hint) {
    const id = TITLE_HINT_GENRE[hint[1].toLowerCase()]
    score.set(id, Math.max(score.get(id) || 0, 0.6))
  }

  // Análisis de audio: distingue una cumbia o una salsa aunque el artista sea de reggaetón
  const af = audioFeat.get(song.path)
  if (af) {
    const au = new Map()
    for (const [name, v] of af.styles) {
      const id = styleToGenre(name)
      if (id) au.set(id, Math.max(au.get(id) || 0, v))
    }
    // Si Last.fm / el título ya dicen un ritmo y el audio lo confirma aunque sea poco,
    // no se agrega otro (el modelo confunde cumbias sonideras con reggaetón)
    const confirmed = [...score.keys()].some(id => AUDIO_DISTINCT.has(id) && (au.get(id) || 0) >= 0.15)
    // Last.fm a veces confunde artistas homónimos (Alex Luna → un cantante de ópera):
    // si el género del artista se oye claramente y el audio no lo detecta, pierde peso
    if (!trackHasGenre)
      for (const id of AUDIO_CHECKABLE)
        if (score.has(id) && (au.get(id) || 0) < 0.05) score.set(id, score.get(id) * 0.2)
    const strong = [...au].filter(([id, v]) => AUDIO_DISTINCT.has(id) && v >= 0.45).map(([id]) => id)
    if (!trackHasGenre && !confirmed && strong.length) {
      const keep = new Set(strong.flatMap(id => [id, ...(AUDIO_FAMILY[id] || [])]))
      for (const [id, v] of score) if (!keep.has(id)) score.set(id, v * 0.2)
    }
    const hasLfm = score.size > 0
    for (const [id, v] of au) {
      if (v < 0.3) continue
      const ok = AUDIO_DISTINCT.has(id) ? !confirmed || score.has(id) || v >= 0.7 : !hasLfm
      if (ok) score.set(id, Math.max(score.get(id) || 0, v))
    }
  }

  // Artista latino: "rock" / "pop" / "rap" se refieren a su versión en español
  if ([...(a || []), ...(t || [])].some(([n]) => LATIN_TAGS.has(n)) ||
      af?.styles.some(([n, v]) => n.startsWith('Latin---') && v >= 0.15)) {
    for (const [from, to] of LATIN_REMAP) {
      if (!score.has(from)) continue
      score.set(to, Math.max(score.get(to) || 0, score.get(from)))
      score.delete(from)
    }
  }
  addScore(t, 1, true)
  // Ánimo por letra: lo más fiable para música en español (un corrido triste suena "alegre")
  const ly = af?.lyr
  if (ly) {
    for (const [key, id, min] of LYRIC_MOODS) {
      const v = ly[key] || 0
      if (v >= min) score.set(id, Math.max(score.get(id) || 0, Math.min(1, 0.4 + 0.15 * v / min)))
    }
  }
  // El ánimo por audio es débil; sólo rellena lo que la letra no puede decir
  // (tranquila / con energía) o canciones sin letra
  if (af) {
    for (const [name, v] of af.moods) {
      const id = AUDIO_MOOD[name]
      if (!id || v < (AUDIO_MOOD_MIN[id] || 0.25) || score.has(id) || (ly && LYRIC_MOOD_IDS.has(id))) continue
      score.set(id, v)
    }
  }
  // Peso bajo a propósito: "En vivo" no es el género principal (un corrido en vivo sigue siendo corrido)
  if (LIVE_RE.test(song.title || '') || LIVE_RE.test(song.album || '')) score.set('envivo', Math.max(score.get('envivo') || 0, 0.3))
  const dance = Math.max(0, ...DANCE_GENRES.map(id => score.get(id) || 0))
  if (dance >= 0.45) score.set('m-bailar', Math.max(score.get('m-bailar') || 0, 0.3))
  song.genreScore = score
  song.genres = [...score].filter(([id, v]) => v >= (GENRE_BY_ID.get(id).mood ? 0.2 : 0.25))
    .sort((x, y) => y[1] - x[1]).map(([id]) => id)
  song.tagText = song.genres.map(id => GENRE_BY_ID.get(id).name).join(' ') + ' ' + (t || []).map(([n]) => n).join(' ')
}

function reindexTags() {
  songsByKey = new Map()
  for (const s of allSongs) {
    applyTags(s)
    if (!s.lfmKey) continue
    if (!songsByKey.has(s.lfmKey)) songsByKey.set(s.lfmKey, [])
    songsByKey.get(s.lfmKey).push(s)
  }
  genreCache = null
}

// Las de internet que escuchaste (aunque no las guardes) también cuentan para tus géneros
function heardOnline() {
  const out = []
  for (const [p, m] of Object.entries(netSeen)) {
    if (netCat.songs[p]) continue   // las guardadas ya están en allSongs
    let s = songByPath.get(p)
    if (!s) { s = netSongFromCatalog(p, m); songByPath.set(p, s) }
    applyTags(s)
    out.push(s)
  }
  return out
}

function getGenreGroups() {
  if (genreCache) return genreCache
  const map = new Map(GENRES.map(g => [g.id, { ...g, kind: 'genre', key: g.id, songs: [] }]))
  for (const s of [...allSongs, ...heardOnline()]) for (const id of s.genres || []) map.get(id).songs.push(s)
  for (const g of map.values()) g.songs.sort((a, b) => b.genreScore.get(g.id) - a.genreScore.get(g.id))
  const list = [...map.values()].filter(g => g.songs.length).sort((a, b) => b.songs.length - a.songs.length)
  genreCache = { map, genres: list.filter(g => !g.mood), moods: list.filter(g => g.mood) }
  return genreCache
}

// Redibujar toda la biblioteca (miles de filas) tarda más de un segundo: si siguen
// siendo los mismos géneros sólo se actualiza el número de canciones de cada uno
let sidebarGenreIds = ''
function refreshSidebarGenres() {
  const gg = getGenreGroups()
  const list = [...gg.genres, ...gg.moods]
  const ids = list.map(x => x.key).sort().join(',')
  if (ids !== sidebarGenreIds) { renderSidebar(); return }
  for (const x of list) {
    const sub = document.querySelector(`#lib-list li[data-key="genre:${x.key}"] .lib-sub`)
    if (sub) sub.textContent = `${x.mood ? 'Mood' : 'Género'} • ${nSongs(x.songs.length)}`
  }
}

function genresChanged() {
  genreCache = null
  if (libFilter === 'all' || libFilter === 'genre') refreshSidebarGenres()
  const kind = viewKind(view)
  if (kind === 'home') fillGenreShelves()
  else if (kind === 'browse') buildBrowse()
  else if (view.name === 'genre') openCollection(true)
  if (currentSong) renderNpGenres()
}

// Tareas en segundo plano que comparten la línea de estado de la biblioteca
const bgStatus = { lfm: '', audio: '', radio: '' }
function setBg(key, text) {
  bgStatus[key] = text
  const t = Object.values(bgStatus).filter(Boolean).join(' · ')
  setStatus(t || `${allSongs.length} canciones`)
}

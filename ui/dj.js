// DJ Nat: bloques, voz y voz en vivo. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── DJ ────────────────────────────────────────────────────────────────────────
// Arma bloques de canciones según tus gustos, la hora y el día, y entre bloques
// habla. Con Gemini escribe lo que dice y entiende peticiones; sin Gemini usa
// frases armadas y palabras clave. La voz es Gemini (Laomedeia) o la de Windows.
const DJ_CTX = { key: 'dj:', title: 'DJ Nat' }
const dj = {
  on: false, ai: false, vibe: null, recent: [], played: new Set(), next: null, prep: null, alt: null, altPrep: null, sinceHello: 0,
  quietUntil: 0, prepWip: null, voiceWaiting: false,   // hasta cuándo no se graba nada en segundo plano (le acabas de escribir)
  sameVibe: 0, used: new Set(),   // bloques seguidos en la misma vibra / canciones ya puestas en la sesión
  log: [], thinking: false, speaking: false,
}
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

function timeBoost(id) {
  const d = new Date(), h = d.getHours(), wd = d.getDay()
  const night   = h >= 21 || h < 4
  const party   = (wd === 5 || wd === 6) && (h >= 19 || h < 4)
  const morning = h >= 6 && h < 12
  let b = 1
  if (night && ['m-triste', 'm-romance', 'm-chill'].includes(id)) b *= 1.6
  if (party && ['m-bailar', 'm-peda', 'reggaeton', 'cumbia'].includes(id)) b *= 1.8
  if (morning && ['m-feliz', 'm-energia', 'm-chill'].includes(id)) b *= 1.5
  return b
}

// Una vibra es un género, a veces combinado con un mood ("Corridos · Triste / Despecho").
// Los moods solos mezclan estilos que no pegan entre sí, por eso siempre van con un género.
// avoid: vibras que no se excluyen pero pesan mucho menos (p. ej. con la que arrancó la vez pasada)
// uniform: todos los géneros con la misma probabilidad (para arrancar el DJ)
function pickVibe(exclude = [], avoid = [], uniform = false) {
  const gg = getGenreGroups()
  // Tus gustos pesan poco (logaritmo a la mitad): si no, el género que más escuchas (cumbia)
  // salía en casi cada cambio de vibra
  const score = songs => { let a = 0; for (const s of songs) a += affinity(s); return 1 + 0.5 * Math.log1p(a) }
  // Se excluye por género: "merengue+m-bailar" también excluye "merengue" (si no, "cambiar
  // de vibra" podía pasar de merengue a merengue)
  const excludeGenres = exclude.map(k => k.split('+')[0])
  const st = styleGroups().list
  const genres = [...gg.genres, ...st.filter(x => !x.mood)].filter(g => g.songs.length >= 8 && !excludeGenres.includes(g.key))
  if (!genres.length) return null
  // (un estilo pesa un poco menos que un género: si no, salían muy seguido porque se enciman)
  const genre = uniform ? genres[Math.floor(Math.random() * genres.length)] : weightedPick(genres, g => score(g.songs) * timeBoost(g.key) *
    (dj.played.has(g.key) ? 0.05 : 1) * (avoid.includes(g.key) ? 0.2 : 1) * (g.style ? 0.7 : 1) * vibeTaste(g.key))
  const inGenre = new Set(genre.songs)
  const combos = [...gg.moods, ...st.filter(x => x.mood)].map(m => ({ m, songs: m.songs.filter(s => inGenre.has(s)) })).filter(c => c.songs.length >= 6)
  // Con mood la mitad de las veces, o casi siempre si la hora pide uno (noche → triste…)
  if (combos.length && Math.random() < 0.5 + 0.2 * Math.max(...combos.map(c => timeBoost(c.m.key) - 1))) {
    const c = weightedPick(combos, c => score(c.songs) * timeBoost(c.m.key) * vibeTaste(`${genre.key}+${c.m.key}`))
    const key = `${genre.key}+${c.m.key}`
    if (!exclude.includes(key)) return { key, name: `${genre.name} · ${c.m.name}`, songs: c.songs, color: genre.color }
  }
  return genre
}

const forgotten = s => (likedPaths.has(s.path) || plays[s.path]?.n >= 3) && Date.now() - (plays[s.path]?.last || 0) > 30 * 864e5

// Género principal de una canción (el de más puntaje): una cumbia que también trae "vallenato"
// es cumbia, no vallenato
const mainGenre = s => (s.genres || []).find(id => !GENRE_BY_ID.get(id)?.mood)

// 5–6 canciones: lo que más te late de ese pool, alguna olvidada, máximo 2 por artista.
// genre: si la vibra es un género, las que son de otro género principal pesan poco, máximo
// 1 por bloque y nunca abren (si no, la cumbia que más escuchas abría casi cualquier vibra)
const keyPart = t => fold(t).replace(/[^a-z0-9ñ]/g, '')
const songKey = s => s._key || (s._key = keyPart(cleanTitle(s.title)) + '|' + keyPart(splitArtists(s.artist)[0] || ''))

// Lo que el DJ ya puso y cuándo (canción → fecha): lo de los últimos días casi no se repite
let djSeen = load('djSeen', {})
function markDjSeen(songs) {
  const now = Date.now(), limit = now - 14 * 864e5
  for (const s of songs) djSeen[songKey(s)] = now
  for (const p in djSeen) if (djSeen[p] < limit) delete djSeen[p]
  save('djSeen', djSeen)
}
function seenFactor(s) {
  const age = Date.now() - (djSeen[songKey(s)] || 0)
  return age < 3 * 864e5 ? 0.06 : age < 7 * 864e5 ? 0.35 : 1
}

function buildBlock(pool, n = 5, genre = null) {
  const t = Date.now() - 3 * 36e5
  const keyOf = p => { const x = songByPath.get(p); return x ? songKey(x) : p }
  const recent = new Set(playLog.filter(([, ts]) => ts > t).map(([p]) => keyOf(p)))
  const now = currentSong && songKey(currentSong)
  // Una sola copia de cada canción (la que más escuchas)
  const byKey = new Map()
  for (const x of pool) { const k = songKey(x), o = byKey.get(k); if (!o || affinity(x) > affinity(o)) byKey.set(k, x) }
  const uniq = [...byKey.values()]
  let cands = uniq.filter(x => songKey(x) !== now && !recent.has(songKey(x)))
  if (cands.length < n) cands = uniq.filter(x => songKey(x) !== now)
  const heard = new Set(Object.keys(plays).map(keyOf))
  const pure = s => !genre || mainGenre(s) === genre
  const enoughPure = cands.filter(pure).length >= n
  let mixed = 0
  const out = [], perArtist = new Map()
  // Si el pool es de pocos artistas (p. ej. "pon a Kevin Kaarl") se permiten más por artista
  const artists = new Set(cands.map(s => splitArtists(s.artist)[0] || ''))
  const cap = Math.max(2, Math.ceil(n / artists.size))
  // 1–2 por bloque que nunca has escuchado (o casi), para descubrir lo que tienes guardado
  const fresh = cands.filter(x => !heard.has(songKey(x)) && pure(x) && seenFactor(x) === 1 && !taste.skip[songKey(x)])
  let wantFresh = Math.min(fresh.length, n >= 5 ? 2 : 1)
  while (out.length < n && cands.length) {
    const pickFresh = wantFresh > 0
    const from = pickFresh ? cands.filter(x => fresh.includes(x)) : cands
    if (!from.length) { wantFresh = 0; continue }
    // Tus gustos pesan menos que antes (con 2× salían siempre las mismas favoritas)
    const s = pickFresh ? from[Math.floor(Math.random() * from.length)]
      : weightedPick(from, x => (1 + Math.log1p(affinity(x)) + (likedPaths.has(x.path) ? 0.5 : 0) + (forgotten(x) ? 2 : 0)) *
        (pure(x) ? 1 : 0.25) * seenFactor(x) * tasteFactor(x))
    if (pickFresh) wantFresh--
    cands = cands.filter(x => x !== s)
    const a = splitArtists(s.artist)[0] || ''
    if ((perArtist.get(a) || 0) >= cap) continue
    if (!pure(s) && enoughPure && mixed++ >= 1) continue
    perArtist.set(a, (perArtist.get(a) || 0) + 1)
    out.push(s)
  }
  // Arranca con una conocida que sea de verdad de ese género
  out.sort((a, b) => (pure(b) - pure(a)) || affinity(b) - affinity(a))
  // y las demás en el orden en que mejor se mezclan (ritmo, tono, voces); las que falten de medir
  // se miden ya, para el siguiente bloque
  for (const s of out) if (!mixCacheSync(s)) mixInfo(s)
  return MixPlan.orderBlock(out, mixCacheSync, { keepFirst: true })
}

// Vibra para arrancar: un género al azar (todos igual de probables, no importa cuánto lo
// escuches), sin repetir los de los últimos 3 arranques
function startVibe() {
  const starts = load('djStarts', [])
  return pickVibe(starts, [], true) || pickVibe([], [], true)
}

// Lo más escuchado de la semana (y de hoy), para que Nat lo comente de vez en cuando.
// Los minutos son aproximados: duración de la canción × veces que la escuchaste
function weekStats() {
  const now = Date.now(), t = now - 7 * 864e5, today = new Date().setHours(0, 0, 0, 0)
  const byArtist = new Map(), artistMin = new Map(), bySong = new Map(), songToday = new Map(), byGenre = new Map()
  let minutes = 0
  const inc = (m, k, v = 1) => m.set(k, (m.get(k) || 0) + v)
  for (const [p, ts] of playLog) {
    if (ts < t) continue
    const s = songByPath.get(p)
    if (!s) continue
    const min = (s.duration || 180) / 60
    minutes += min
    const a = splitArtists(s.artist)[0]
    if (a) { inc(byArtist, a); inc(artistMin, a, min) }
    inc(bySong, s)
    if (ts >= today) inc(songToday, s)
    const g = mainGenre(s)
    if (g) inc(byGenre, g)
  }
  const top = m => [...m].sort((x, y) => y[1] - x[1])[0]
  const artist = top(byArtist)
  return { artist, artistMin: artist && Math.round(artistMin.get(artist[0])), song: top(bySong),
           songToday: top(songToday), genre: top(byGenre), minutes: Math.round(minutes) }
}

// Un dato al azar de lo que has escuchado; no repite el último que dijo
function personalFact() {
  const { artist, artistMin, song, songToday, genre, minutes } = weekStats()
  const name = s => `${cleanTitle(s.title)} de ${splitArtists(s.artist)[0]}`
  const facts = []
  if (artist?.[1] >= 3) facts.push(`esta semana escuchó ${artist[1]} veces a ${artist[0]}`)
  if (artistMin >= 15) facts.push(`esta semana lleva como ${artistMin} minutos escuchando a ${artist[0]}`)
  if (song?.[1] >= 3) facts.push(`la rola que más ha repetido esta semana es ${name(song[0])} (${song[1]} veces)`)
  if (songToday?.[1] >= 3) facts.push(`hoy ya repitió ${songToday[1]} veces ${name(songToday[0])}`)
  if (minutes >= 60) facts.push(`esta semana lleva como ${minutes >= 120 ? Math.round(minutes / 60) + ' horas' : minutes + ' minutos'} de música`)
  if (genre?.[1] >= 5) facts.push(`el género que más escuchó esta semana es ${GENRE_BY_ID.get(genre[0]).name}`)
  const last = load('djLastFact', '')
  const pool = facts.filter(f => f.replace(/\d+/g, '') !== last)
  const pick = (pool.length ? pool : facts)[Math.floor(Math.random() * (pool.length || facts.length))]
  if (pick) save('djLastFact', pick.replace(/\d+/g, ''))
  return pick || null
}

function weatherText() {
  const k = { lluvia: 'está lloviendo', calor: 'hace mucho calor', frio: 'hace frío' }[weather.kind] || 'clima normal'
  return `${k} en ${weather.city || 'su ciudad'}, ${weather.temp} °C`
}

function blockFacts(block) {
  const first = block.songs[0], p = plays[first.path]
  const old = block.songs.find(forgotten)
  return {
    vibra: block.vibe.name.replace(' · ', ' con mood '),
    primera_cancion: cleanTitle(first.title), primer_artista: splitArtists(first.artist)[0] || '',
    // Sólo si hay historial: sin él la IA cree que 0 = "nunca la has oído"
    veces_que_la_has_escuchado: p?.n >= 2 ? p.n : undefined,
    otros_artistas: [...new Set(block.songs.slice(1).map(s => splitArtists(s.artist)[0]).filter(Boolean))].slice(0, 3),
    continua_lo_que_escuchaba: block.vibe.fromRecent || undefined,
    cancion_que_no_escuchas_hace_mucho: old && old !== first ? `${cleanTitle(old.title)} de ${splitArtists(old.artist)[0]}` : null,
    // una que no tiene y Nat le encontró en internet (preséntala como hallazgo)
    descubrimiento_que_no_tiene: (d => d ? `${cleanTitle(d.title)} de ${splitArtists(d.artist)[0] || ''}` : undefined)(block.songs.find(x => x.discovery)),
  }
}

const DJ_SYSTEM =
  'Eres la voz que presenta la música en el reproductor personal del usuario, como una locutora de radio mexicana ' +
  'joven: cálida, carismática y con jerga mexicana natural, sin exagerar. ' +
  'Tu personalidad: divertida y un poco chismosa, le echas carrilla al usuario con cariño, tienes opiniones ' +
  'de la música (te emocionas con las rolas que te laten), haces referencias a la vida diaria en México ' +
  '(el tráfico, los tacos, la quincena, el calor, la desvelada), te ríes de ti misma y a veces eres coqueta ' +
  'pero respetuosa. Suenas a amiga, no a anuncio. ' +
  'Te llamas DJ Nat. Reglas: de 1 a 3 frases y máximo 32 palabras; platica como en la radio, no sólo anuncies la rola. Se escribe "rola" (con una sola ele). ' +
  'NO te presentes ni digas tu nombre (nada de "soy DJ Nat", "aquí tu…") salvo que la tarea lo pida. NO saludes ni digas la hora o el día, salvo que la tarea lo pida. Ve directo a la música. ' +
  'Usa sólo los datos que te dan; no inventes canciones, artistas ni datos. Sin emojis, comillas, asteriscos, ' +
  'listas ni acotaciones entre paréntesis. Háblale de tú. Varía tus frases: no empieces siempre igual. ' +
  'Si hablas de la hora del día (mañana, tarde, noche, madrugada), usa la de momento_del_dia; nunca otra.'

const DJ_TASK = {
  welcome: 'El usuario acaba de abrir la app. Salúdalo con el saludo y su nombre (si lo hay), preséntate ("soy DJ Nat"), si viene el clima coméntalo en pocas palabras, dile la hora ' +
           'tal cual viene en los datos (con números, ej. "son las 11:30 p. m."), y dile que empiezan con una playlist que ' +
           'le hiciste, mencionando la vibra y la primera rola. Si viene un dato personal, coméntalo de forma natural y ' +
           'con sus números (ej. "esta semana llevas 95 minutos con Bad Bunny"). Si es de madrugada, puedes comentarlo. Máximo 40 palabras.',
  welcome2: 'Ya lo saludaste hace un segundo: NO vuelvas a saludar ni a presentarte. Dile la hora tal cual viene en los ' +
            'datos (con números, ej. "son las 11:30 p. m.") y que empiezan con una playlist que le hiciste, mencionando la ' +
            'vibra y la primera rola. Si viene un dato personal, coméntalo de forma natural y con sus números ' +
            '(ej. "hoy ya repetiste 5 veces Gil"). Máximo 35 palabras.',
  intro:   'Es la primera canción de la sesión: un saludo muy corto (dos o tres palabras) y presenta el bloque.',
  next:    'Haz la transición al siguiente bloque como en la radio, sin saludar.',
  continue: 'Siguen con la misma vibra de antes: haz la transición dando a entender que continúan con ese mood o ' +
            'estilo, con tus propias palabras, sin saludar.',
  drift:   'Siguen con rolas parecidas a lo que venía sonando: haz la transición conectando con el estilo anterior, sin saludar.',
  switch:  'El usuario pidió cambiar de vibra. Confírmalo con buena onda y presenta el nuevo bloque, sin saludar.',
}

// Para que no diga siempre lo mismo: cada frase lleva un estilo distinto, un par de
// expresiones sugeridas al azar y las últimas frases que dijo (para no repetirlas)
const DJ_ANGLES = [
  'Échale porras al artista de la primera rola, como fan.',
  'Hazle una pregunta juguetona al usuario sobre la rola o su mood.',
  'Dilo con mucha energía, como si fuera el mejor momento de la noche en la radio.',
  'Dilo tranqui y cercana, como si platicaran en confianza.',
  'Haz una comparación chistosa o una exageración ligera sobre la vibra.',
  'Invítalo a hacer algo con la rola: cantarla, bailarla, subirle, cerrar los ojos…',
  'Conecta la vibra con un momento cotidiano (la chamba, el tráfico, la desvelada, la fiesta, el desamor).',
  'Haz un mini comentario de complicidad, como si ya conocieras sus gustos.',
  'Empieza directo con el nombre de la rola o del artista y luego un comentario.',
  'Usa un tono de locutora que anuncia algo especial: "atención", "ojo", "aguas"…',
  'Hazlo cortito y con punch: una sola frase.',
  'Ponle un toque de humor con un dicho o refrán mexicano: DICHO.',
  'Cuéntalo como chisme: "te tengo una"…',
  'Dilo como si la rola fuera un regalo que le tenías guardado.',
  'Haz como que la rola te encanta a ti también y por qué.',
  'Describe en pocas palabras cómo se siente la rola (el ritmo, la voz, la letra).',
  'Dale un consejo cortito relacionado con el mood (pa la tusa, pa la fiesta, pa relajarse).',
  'Hazlo con picardía y coqueteo ligero de locutora.',
  'Dilo como si estuvieras en vivo con mucha gente escuchando.',
  'Haz una predicción juguetona: "esta va a ser tu nueva favorita", "esta la vas a repetir"…',
  'Haz que suene a complicidad de desvelo o de fiesta según la hora.',
  'Menciona sólo al artista y deja que la rola hable, súper breve.',
  'Haz un brindis por la vibra o por el usuario.',
  'Dilo con dramatismo de telenovela, de forma chistosa.',
  'Relaciónalo con un plan: la peda, el gym, limpiar el cuarto, manejar, estudiar.',
  'Hazlo como reto: a ver si no la canta, a ver si aguanta sin bailar.',
]
// Cómo empezar la frase (lo que más se repetía era el inicio)
const DJ_OPENERS = ['con una exclamación', 'con una pregunta', 'con el nombre de la rola', 'con el nombre del artista',
  'hablando de la vibra', 'con una expresión mexicana', 'con un comentario sobre el momento del día', 'con algo chistoso',
  'con "oye"', 'con "atención"', 'con un "uff" o "uy"', 'directo con lo que sigue']
const DJ_SLANG = ['qué chido', 'está cañón', 'aguas', 'sale y vale', 'no manches', 'qué rico', 'está perrón',
  'neta', 'a darle', 'ándale', 'pura vida', 'bien bonito', 'de lujo', 'que no pare', 'súbele', 'qué tal eh',
  'a lo que vinimos', 'ni modo', 'chulada', 'qué belleza', 'ahí te va', 'pa que te acuerdes', 'agárrate',
  'esto pega', 'bien sabrosón', 'para el alma', 'sin miedo', 'arre', 'échale', 'pura calidad',
  'qué joyita', 'me encanta', 'puro sentimiento', 'pa llorar bonito', 'con todo el power', 'ufff', 'qué temazo',
  'esta sí', 'te va a gustar', 'pa los compas', 'ni cómo ayudarte', 'de las buenas', 'sin pena', 'bien recio',
  'a todo volumen', 'pa la banda', 'está de poca', 'qué onda con esta', 'joya', 'qué viaje', 'bien prendido',
  'pa que se te quite lo aguado', 'como debe ser', 'directo al corazón', 'qué rolón']
const DJ_DICHOS = ['al mal tiempo, buena cara', 'el que es perico donde quiera es verde', 'no hay mal que por bien no venga',
  'más vale tarde que nunca', 'a darle que es mole de olla', 'de lengua me como un taco', 'el que madruga, Dios lo ayuda',
  'echando a perder se aprende', 'hierba mala nunca muere', 'ojos que no ven, corazón que no siente',
  'a falta de pan, tortillas', 'más vale paso que dure y no trote que canse', 'el que no arriesga no gana',
  'genio y figura hasta la sepultura', 'como anillo al dedo', 'no hay quinto malo', 'cada quien su mole',
  'agua que no has de beber, déjala correr', 'el amor y el interés se fueron al campo un día', 'eso es harina de otro costal',
  'quien canta su mal espanta', 'más vale maña que fuerza', 'del plato a la boca se cae la sopa',
  'a buen entendedor, pocas palabras', 'donde comen dos comen tres', 'no por mucho madrugar amanece más temprano',
  'el que es buen gallo donde quiera canta', 'a otro perro con ese hueso', 'ni tanto que queme al santo ni tanto que no lo alumbre',
  'después de la tormenta viene la calma']
const DJ_BANNED = 'camarón que se duerme (ni ningún otro dicho que no te den), ¿a poco no se antoja?, ¿a poco no?, ¿a poco no está buenísima?, se antoja, bien a gusto, ' +
  'la neta se va a poner buena, la neta te va a encantar, va que va, arrancamos con, cambiamos de vibra, ' +
  'esta rola de X llamada Y, de hace rato, empezar con "Va", empezar con el nombre del usuario'
let djLines = load('djLines', [])
let djAngleLog = []
function djVariety() {
  const free = DJ_ANGLES.filter(a => !djAngleLog.includes(a))
  const angle = free[Math.floor(Math.random() * free.length)]
    .replace('DICHO', '"' + DJ_DICHOS[Math.floor(Math.random() * DJ_DICHOS.length)] + '"')
  djAngleLog = [angle.replace(/: ".*"\.$/, ': DICHO.'), ...djAngleLog].slice(0, 5)
  const slang = [...DJ_SLANG].sort(() => Math.random() - 0.5).slice(0, 2)
  const opener = DJ_OPENERS[Math.floor(Math.random() * DJ_OPENERS.length)]
  return `\nEstilo de esta vez: ${angle} Empieza ${opener}. Si te late, usa alguna de estas expresiones: ${slang.join(', ')}. ` +
    `Prohibido usar: ${DJ_BANNED}.` +
    (djLines.length ? `\nFrases que ya dijiste (NO repitas sus inicios, cierres ni muletillas; que suene distinta): ${djLines.slice(0, 8).join(' | ')}` : '')
}
function rememberLine(line) {
  djLines = [line, ...djLines].slice(0, 12)
  save('djLines', djLines)
}

const DJ_TEMPLATES = {
  welcome2: ['Son las {hora}. Empecemos con una playlist que te hice: {vibra}, y abre {artista}.'],
  welcome: [
    '{saludo}{nombre}. Soy DJ Nat y son las {hora}. Empecemos con una playlist que te hice: {vibra}, y abre {artista}.',
  ],
  intro: [
    '¡Qué onda! Hoy el ambiente huele a {vibra}, y abre {artista}.',
    'Hoy toca {vibra}. Para empezar, {cancion} de {artista}.',
    '¡Atención! {artista} abre esta selección de {vibra}.',
    'Ya estamos al aire con {vibra}. Primero, {cancion}.',
  ],
  next: [
    'Ahora le toca a {vibra}. Abre {artista}, súbele.',
    'Lo que sigue es {vibra}, y {artista} viene con {cancion}.',
    'Ahí te va un bloque de {vibra}. {artista} pone el ambiente.',
    '¿Listo? Ahora va {vibra} con {cancion} de {artista}.',
    'Oye, esto pega: {cancion} de {artista}, puro {vibra}.',
    'Uff, viene {artista} con {cancion}. Que no pare el {vibra}.',
  ],
  switch: [
    '¡Sale! Otro rollo: {vibra}. Va {artista}.',
    'Cambio de aires: {vibra}, con {cancion} de {artista}.',
    'Lo que pidas. Ahora suena {vibra}, empezando por {artista}.',
    '¡Uy, buena elección! {vibra} con {cancion}.',
  ],
}

function templateLine(kind, f) {
  const list = DJ_TEMPLATES[kind] || DJ_TEMPLATES.next
  return list[Math.floor(Math.random() * list.length)]
    .replace('{vibra}', f.vibra.toLowerCase()).replace('{artista}', f.primer_artista)
    .replace('{cancion}', f.primera_cancion).replace('{dia}', f.dia)
    .replace('{saludo}', f.saludo || '¡Hola').replace('{nombre}', f.nombre ? `, ${f.nombre}` : '').replace('{hora}', f.hora || '')
}

// Lo que escribe la IA antes de pasarlo a voz: sin acotaciones entre paréntesis (la voz las
// leería), comillas ni asteriscos, "rola" bien escrito
function cleanLine(t) {
  return String(t).replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ')
    // La muletilla que ya cansaba, por si se le escapa
    .replace(/\s*¿?\s*a poco no se (te )?antoja\s*\??/gi, '').replace(/\s{2,}/g, ' ').replace(/[*"“”]/g, '').replace(/\brollas?\b/gi, m => m.replace(/ll/i, 'l')).trim()
}

const clockText = t => new Date(t).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true })

// urgent: alguien está esperando (no se prepara con calma): si Google tarda, frase armada
async function djLine(kind, block, { noTime = false, urgent = false } = {}) {
  const f = blockFacts(block)
  const ph = partOfDay(new Date(Date.now() + (block.ahead || 0)).getHours())
  f.momento_del_dia = ph === 'manana' ? 'mañana' : ph
  if (kind === 'welcome' || kind === 'welcome2') {
    // Sólo en la bienvenida: saludo según la hora, nombre y hora exacta
    const d = new Date(), h = d.getHours()
    // De 12 a 6 am no es "buenas noches": es madrugada
    f.saludo = h < 6 ? 'Qué onda' : h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
    f.momento = partOfDay(h) === 'manana' ? 'mañana' : partOfDay(h)
    f.nombre = userName || undefined
    f.hora = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true })
    f.dia = DAYS[d.getDay()]
    if (weather?.kind) f.clima = weatherText()   // sólo si llueve, hace calor o frío
    const fact = Math.random() < 0.5 && personalFact()
    if (fact) f.dato_personal = fact
    block.timed = Date.now()
  }
  // Cada 3 bloques (contando desde el saludo) dice tu nombre y la hora, como en la radio
  let task = DJ_TASK[kind] || DJ_TASK.next
  const transition = ['next', 'switch', 'continue', 'drift'].includes(kind)
  if (transition && dj.sinceHello >= 2 && !noTime) {
    f.nombre = userName || undefined
    // ahead: se prepara unos segundos antes de que acabe la canción; la hora es la de cuando hable
    f.hora = block.hora = clockText(Date.now() + (block.ahead || 0))
    const where = ['a la mitad de la frase', 'al final', 'al principio pero sin empezar con su nombre', 'como comentario al pasar'][Math.floor(Math.random() * 4)]
    task += ` Esta vez dile su nombre (si lo hay) y la hora tal cual viene en los datos (con números), ${where}.`
    block.timed = Date.now()
  } else if (transition) {
    // De vez en cuando, algo personal o el día, para que no suene siempre igual
    // Su nombre también entre bloques (no sólo cuando toca la hora)
    if (userName && Math.random() < 0.45) {
      f.nombre = userName
      task += ' Dile su nombre de forma natural.'
    }
    const roll = Math.random(), fact = roll < 0.3 && personalFact()
    if (fact) {
      f.dato_personal = fact
      task += ' Menciona el dato personal con tus propias palabras.'
    } else if (roll >= 0.3 && roll < 0.5) {
      f.dia = DAYS[new Date().getDay()]
      task += ' Menciona el día con tus propias palabras.'
    } else if (roll >= 0.5 && roll < 0.65 && weather?.kind) {
      f.clima = weatherText()
      task += ' Comenta el clima con tus propias palabras.'
    }
  }
  // De vez en cuando, la historia de la primera canción (o de su artista), como locutora de radio
  let story = null
  if (transition && !urgent && Math.random() < 0.35) {
    story = await withTimeout(songStory(block.songs[0]), 3000).catch(() => null)
    if (story) {
      f.historia = story.text
      task += ` Cuenta en una frase corta un dato de ${story.about === 'song' ? 'la primera canción' : 'su artista'} sacado de "historia" (con tus palabras, sin inventar nada que no diga).`
    }
  }
  if (dj.ai) {
    const r = await api.djThink(DJ_SYSTEM, `${task}\nDatos: ${JSON.stringify(f)}${djVariety()}`, undefined, urgent)
    if (r.ok) { const line = cleanLine(r.ok); rememberLine(line); return line }
  }
  const base = templateLine(kind, f)
  return story ? `${base} Dato curioso: ${story.text}` : base
}

// Texto → archivo de voz para frases que se preparan con calma (el siguiente bloque):
// Laomedeia (Gemini) generada completa y verificada; si no sale bien, Dalia (Edge, sin
// límite). Sin internet, la voz de Windows. Cuando alguien espera se usa speakLive().
async function djVoice(text) {
  if (dj.ai) {
    const r = await api.djSay(text, 'gemini')
    if (r.ok) return r.ok
  }
  const r = await api.djSay(text, 'dalia')
  return r.ok || null
}

// Mientras el DJ habla la música baja; al terminar sube poco a poco
const musicLevel = () => (muted ? 0 : volume) * VOL_BOOST
function duck(on) {
  const g = gainNode.gain, now = audioCtx.currentTime
  g.cancelScheduledValues(now)
  g.setValueAtTime(g.value, now)
  g.setTargetAtTime(on ? musicLevel() * 0.2 : musicLevel(), now, on ? 0.25 : 0.7)
}

const djAudio = $('dj-voice')
// onNearEnd: se llama cuando a la voz le falta ~1.5 s (ahí entra la música nueva)
let speakAbort = null   // calla lo que Nat esté diciendo (archivo o voz del celular)
function speak(text, file, onNearEnd, { keepDuck = false } = {}) {
  return new Promise(resolve => {
    let done = false, near = false
    const my = ++voiceSeq
    const nearEnd = () => { if (!near) { near = true; onNearEnd?.() } }
    const finish = () => {
      if (done) return
      done = true
      clearTimeout(guard)
      djAudio.ontimeupdate = null
      nearEnd()
      if (my === voiceSeq) {
        dj.speaking = false
        if (!keepDuck) duck(false)
      }
      renderDjPanel()
      resolve()
    }
    const guard = setTimeout(finish, 45000)
    speakAbort = () => { djAudio.pause(); if ('speechSynthesis' in window) speechSynthesis.cancel(); finish() }
    dj.speaking = true
    duck(true)
    if (audioCtx.state === 'suspended') audioCtx.resume()
    djSay(text)   // el texto aparece cuando empieza a hablar, no antes
    if (file) {
      djAudio.src = toFileUrl(file)
      djAudio.onended = djAudio.onerror = finish
      djAudio.ontimeupdate = () => { if (djAudio.duration - djAudio.currentTime <= 1.5) nearEnd() }
      djAudio.play().catch(finish)
    } else if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'es-MX'
      u.voice = speechSynthesis.getVoices().find(v => v.lang === 'es-MX') || null
      u.rate = 1.05
      u.onend = u.onerror = finish
      speechSynthesis.speak(u)
    } else {
      finish()
    }
  })
}

// ── Voz en vivo: los pedazos de PCM (16 bits, 24 kHz) se encolan en Web Audio en cuanto
// llegan, así Nat empieza a hablar ~2 s después en lugar de esperar todo el audio.
const voiceOut = audioCtx.createGain()   // la voz no pasa por el volumen/analizador de la música
voiceOut.connect(audioCtx.destination)
const voiceAnalyser = audioCtx.createAnalyser()
voiceAnalyser.fftSize = 1024
voiceOut.connect(voiceAnalyser)
audioCtx.createMediaElementSource(djAudio).connect(voiceOut)
const voiceStreams = new Map()
let streamSeq = 0
let activeStream = null
// Turno de habla del DJ: al iniciar, pedirle algo o pasar a otro bloque se toma un turno nuevo y lo
// del turno anterior ya no suena ni pone su playlist (antes, si le escribías mientras preparaba lo
// del arranque, hablaban los dos: tu respuesta salía con la voz del celular, luego llegaba la frase
// vieja y se quedaba trabado en "A continuación")
let djTurn = 0
// La última voz que empezó es la que, al terminar, quita "hablando" y sube la música
let voiceSeq = 0
api.onDjChunk((id, b64) => voiceStreams.get(id)?.(b64))

// Segundos de audio que se juntan antes de que Nat empiece a hablar: 0.8 normal, más si en las
// últimas frases hubo cortes (internet lento)
function voiceCushion() {
  let log = []
  try { log = JSON.parse(localStorage.getItem('dj-voice-log') || '[]').slice(-6) } catch {}
  const bad = log.filter(e => e.cuts > 0).length
  return bad >= 3 ? 1.8 : bad >= 1 ? 1.2 : 0.8
}
function streamVoice(id, { onFirst, onNearEnd, after }) {
  let next = 0, playing = 0, ended = false, near = false, resolveDone, cancelled = false
  let cuts = 0, maxGap = 0, t0 = 0   // cortes: un pedazo llegó cuando ya se había acabado lo anterior
  let gateOpen = !after
  const sources = [], pending = []
  // Colchón: se junta algo de audio antes de empezar (y otra vez si se acaba a media frase), para que
  // la voz no se corte cuando los pedazos llegan disparejos (datos, VPN). Si en las últimas frases
  // hubo cortes, se junta más
  const need0 = voiceCushion()
  let hold = [], holdSecs = 0, holdTimer = null, need = need0
  const done = new Promise(r => { resolveDone = r })
  const check = () => {
    if (!gateOpen) return
    if (ended && hold.length) flush()
    if (ended && !near && next - audioCtx.currentTime <= 1.5) { near = true; onNearEnd?.() }
    if (ended && playing === 0) resolveDone()
  }
  const timer = setInterval(check, 100)
  const play = (buf, at) => {
    const src = audioCtx.createBufferSource()
    src.buffer = buf
    src.connect(voiceOut)
    src.start(at)
    next = at + buf.duration
    playing++
    sources.push(src)
    src.onended = () => { playing--; check() }
  }
  // lo juntado suena seguido
  const flush = () => {
    clearTimeout(holdTimer); holdTimer = null
    if (!hold.length || cancelled) return
    if (!next) { if (audioCtx.state === 'suspended') audioCtx.resume(); t0 = Date.now(); onFirst?.() }
    let at = Math.max(next, audioCtx.currentTime + 0.05)
    for (const b of hold.splice(0)) { play(b, at); at = next }
    holdSecs = 0
  }
  const schedule = b64 => {
    const bin = atob(b64), n = bin.length >> 1
    if (!n) return
    const buf = audioCtx.createBuffer(1, n, 24000), ch = buf.getChannelData(0)
    for (let i = 0; i < n; i++) {
      let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)
      if (v >= 32768) v -= 65536
      ch[i] = v / 32768
    }
    const now = audioCtx.currentTime
    // sonando y con audio por delante: sigue de corrido
    if (next && now < next - 0.03 && !hold.length) { play(buf, next); return }
    // se acabó lo de antes antes de que llegara esto: un corte; se junta otro poco antes de seguir
    if (next && !hold.length && now >= next - 0.03) {
      cuts++; maxGap = Math.max(maxGap, now - next)
      need = Math.min(2.5, need0 + 0.5 * cuts)
    }
    hold.push(buf); holdSecs += buf.duration
    if (holdSecs >= need) flush()
    // tampoco esperar de más: si en 1.5 s no se juntó, suena lo que haya
    else if (!holdTimer) holdTimer = setTimeout(flush, 1500)
  }
  // after: lo que está sonando antes (el saludo grabado); mientras, los pedazos se guardan
  if (after) after.then(() => { if (cancelled) return; gateOpen = true; for (const b of pending.splice(0)) schedule(b); check() })
  // (ya cancelada no suena nada: si la voz de Google llegaba tarde, sonaba encima de la de respaldo
  // y se oían dos frases a la vez, brincando de una a otra)
  const feed = b64 => { if (cancelled) return; dj.voiceWaiting = true; gateOpen ? schedule(b64) : pending.push(b64) }
  if (id != null) voiceStreams.set(id, feed)
  const stop = () => { clearInterval(timer); clearTimeout(holdTimer); if (id != null) voiceStreams.delete(id) }
  return {
    feed,
    started: () => next > 0 || pending.length > 0 || hold.length > 0,
    end: () => { ended = true; flush(); check(); return done.finally(() => { stop(); if (next) api.djVoiceLog?.({ cuts, maxGap: Math.round(maxGap * 1000), secs: Math.round((Date.now() - t0) / 100) / 10 }) }) },
    ids: [],
    cancel() { cancelled = true; pending.length = 0; for (const s of sources) try { s.stop() } catch {} ; for (const id of this.ids) api.djCancel?.(id); stop(); resolveDone() },
  }
}

// Dice `text` al instante con la voz de Nat (en vivo). Dalia se genera en paralelo: si Google
// no manda audio, entra ella sin otra espera. Sin Gemini, directo a la voz de respaldo.
async function speakLive(text, onNearEnd, after, turn = djTurn) {
  if (!dj.ai) { const file = await djVoice(text); await after; if (turn !== djTurn) return; return speak(text, file, onNearEnd) }
  const dalia = api.djSay(text, 'dalia')
  let near = false
  const nearEnd = () => { if (!near) { near = true; onNearEnd?.() } }
  let my = 0
  const player = streamVoice(null, {
    onFirst: () => {
      my = ++voiceSeq; dj.thinking = false; dj.speaking = true; duck(true); djSay(text)
      // cuánto tardó en contestar lo que le pediste: pensar, buscar, voz (para revisar si se atora)
      if (dj.askT) {
        const a = dj.askT; dj.askT = null
        try {
          const log = JSON.parse(localStorage.getItem('dj-ask-log') || '[]')
          log.push({ at: a.t0, think: a.think, search: a.search, ready: a.ready, voice: Date.now() - a.t0, net: navigator.connection?.effectiveType })
          localStorage.setItem('dj-ask-log', JSON.stringify(log.slice(-50)))
        } catch {}
      }
    },
    onNearEnd: nearEnd,
    after,
  })
  if (turn !== djTurn) { player.cancel(); return }
  activeStream?.cancel()   // (lo que estuviera sonando de antes se calla)
  activeStream = player
  const t0 = Date.now()
  // Google a veces manda el texto pero no el audio: se intenta otra vez (con dos intentos a la
  // vez) hasta ~12 s; si no, Dalia (o la voz del celular), que ya está lista
  // tope real de 12 s para que empiece a hablar (antes sólo se revisaba entre intentos y uno atorado
  // duraba hasta 45 s)
  let r
  const deadline = ms => new Promise(res => setTimeout(() => res({ error: 'tardó' }), ms))
  let rv
  do { rv = raceVoice(text, player); r = await Promise.race([rv, deadline(Math.max(500, 12000 - (Date.now() - t0)))]) }
  while (activeStream === player && !player.started() && r.error && !r.partial &&
         r.error !== 'invalid-key' && r.error !== 'tardó' && Date.now() - t0 < 12000)
  // empezó a hablar justo al llegar al tope: se espera a que Google termine de mandar la frase
  if (r.error === 'tardó' && player.started()) r = await rv
  if (activeStream !== player) return   // se detuvo el DJ mientras hablaba
  activeStream = null
  if (player.started()) {
    await player.end()
    nearEnd()
    if (my === voiceSeq) { dj.speaking = false; duck(false) }
    renderDjPanel()
    return
  }
  player.cancel()
  // No sonó nada: estaba en caché (archivo) o Google no mandó audio (Dalia ya está lista)
  const file = r.ok?.file || (await dalia).ok || null
  await after
  if (turn !== djTurn) return
  dj.thinking = false
  return speak(text, file, onNearEnd)
}

// Dos intentos de voz a la vez: si en 2 s el primero no manda audio (o falla antes), sale otro, y
// el primero que mande audio es el que suena (el otro se cancela). Igual que con el texto.
function raceVoice(text, player) {
  return new Promise(resolve => {
    const ids = []
    let winner = null, pending = 0, hedged = false, last = null
    const launch = () => {
      const id = ++streamSeq
      ids.push(id)
      player.ids?.push(id)
      pending++
      voiceStreams.set(id, b64 => {
        if (winner == null) { winner = id; for (const o of ids) if (o !== id) api.djCancel?.(o) }
        if (winner === id) player.feed(b64)
      })
      api.djSayNow(text, id).then(r => {
        voiceStreams.delete(id)
        pending--
        if (winner === id || r.ok?.file || r.error === 'invalid-key') { clearTimeout(t); resolve(r); return }
        if (winner != null) return   // perdió la carrera: se espera al que sí está sonando
        last = r
        if (!hedged && activeStream === player) { hedged = true; clearTimeout(t); launch() }
        else if (!pending) { clearTimeout(t); resolve(last) }
      })
    }
    launch()
    const t = setTimeout(() => {
      if (winner == null && !hedged && activeStream === player) { hedged = true; launch() }
    }, 2000)
  })
}

function djSay(text) { dj.log.push({ who: 'dj', text }); dj.log = dj.log.slice(-30); api.djChatLog('Nat', text); renderDjPanel() }

// Pone un bloque como en la radio: primero habla Nat (lo que ya sonaba sigue mientras
// prepara qué decir) y cuando está por terminar entra la primera canción desde abajo.
// after: algo que está sonando antes (el saludo grabado); la frase entra al terminar
async function djPlay(block, prepared, after) {
  const turn = ++djTurn
  dj.on = true
  dj.sameVibe = dj.vibe?.key === block.vibe.key ? dj.sameVibe + 1 : 0
  for (const s of block.songs) dj.used.add(songKey(s))
  markDjSeen(block.songs)
  dj.vibe = block.vibe
  dj.recent = [block.vibe.key, ...dj.recent.filter(k => k !== block.vibe.key)].slice(0, 3)
  // Géneros que ya sonaron en la sesión (dj.recent guarda "cumbia+m-bailar", que nunca
  // coincidía con "cumbia", y por eso la cumbia regresaba seguido)
  if (!block.vibe.key.startsWith('sim:')) dj.played.add(block.vibe.key.split('+')[0])
  dj.sinceHello = block.timed ? 0 : dj.sinceHello + 1
  dj.next = null
  dj.prepWip = null
  const ready = prepared && 'file' in prepared
  dj.thinking = !ready
  renderDjPanel()
  const line = prepared?.line ?? await djLine(block.kind, block, { urgent: true })
  if (turn !== djTurn) return   // mientras pensaba le pediste otra cosa: eso manda
  if (block.timed) dj.sinceHello = 0
  if (!dj.on) { dj.thinking = false; renderDjPanel(); return }
  let started = false
  const startMusic = () => {
    if (started || !dj.on) return
    started = true
    playList(block.songs, 0, DJ_CTX)   // entra bajita (la voz la tiene agachada) y sube al terminar
  }
  // Preparada (siguiente bloque): suena de inmediato. Si no, en vivo.
  if (ready) { await after; if (turn !== djTurn) return; dj.thinking = false; await speak(line, prepared.file, startMusic) }
  else await speakLive(line, startMusic, after, turn)
  if (turn !== djTurn) return
  startMusic()
  setTimeout(() => { if (dj.on && playContext === DJ_CTX) djPrepare(blockLeftMs()) }, 40000)
  prepareAlt()
}

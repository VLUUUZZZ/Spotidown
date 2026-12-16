// DJ Nat: canciones de internet y saludos. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Nat con internet: en cada bloque 1–2 canciones que no tienes, parecidas (las "relacionadas" de
// YouTube Music de canciones del bloque). Nunca abren el bloque; máx. 5 s (si no, sólo lo tuyo)
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('tardó')), ms))])
// Canciones nuevas parecidas a `s`: las que Last.fm dice que la gente escucha junto con ella, buscadas
// en YouTube Music como canciones. (Antes eran las "relacionadas" del video de YouTube, que traen de
// todo: el DJ llegó a meter "8 Minutes of Rowan Atkinson" en un bloque de electrónica.) Sin Last.fm,
// sólo relacionadas de artistas que ya tienes y que duren como canción.
async function netRelatedOf(s) {
  const q = lfm.ready ? lookupOf(s) : null
  const sim = q ? await api.lastfmSimilar(q).catch(() => null) : null
  const cands = (sim?.tracks || []).filter(([a, t]) => a && t && !findSong(t, a)).slice(0, 15)
  if (cands.length) {
    const pick = []
    while (pick.length < 3 && cands.length) pick.push(cands.splice(Math.floor(Math.random() * cands.length), 1)[0])
    const found = await Promise.all(pick.map(([a, t]) => api.netSearch(`${a} ${t}`).then(res => {
      const hit = Online.rankResults(res, `${a} ${t}`)[0]
      return hit && splitArtists(hit.artist).some(x => fold(x) === fold(a) || fold(x).includes(fold(a))) && isSongLike(hit) ? hit : null
    }).catch(() => null)))
    return found.filter(Boolean)
  }
  const seed = s.online ? s : (await api.netSearch(`${splitArtists(s.artist)[0] || ''} ${cleanTitle(s.title)}`))[0]
  if (!seed) return []
  const mine = new Set(allSongs.flatMap(x => splitArtists(x.artist)).map(fold))
  return (await api.netRelated(seed.id)).filter(x => isSongLike(x) && splitArtists(x.artist).some(a => mine.has(fold(a))))
}
// que dure como canción y no sea karaoke, letra, 8D…
const isSongLike = x => (!x.duration || (x.duration >= 90 && x.duration <= 480)) && !Online.isJunk(x.title)
// Si no llegan a tiempo (cada búsqueda tarda ~3 s, más con VPN), el bloque arranca con lo tuyo y
// las de internet se meten a la fila en cuanto llegan (antes, al cambiar vibra casi nunca entraban)
async function addDiscoveries(block, ms = 5000) {
  if (!block || !api.netRelated || block.songs.length < 3) return block
  const pickFrom = found => {
    const inBlock = new Set(block.songs.map(songKey))
    const fresh = Online.dedupe(found.flat(), allSongs, songKey)
      .filter(s => !Online.isJunk(s.title) && !dj.used.has(songKey(s)) && !inBlock.has(songKey(s)))
    const n = Math.min(fresh.length, Math.random() < 0.5 ? 1 : 2), out = []
    for (let i = 0; i < n; i++) out.push({ ...fresh.splice(Math.floor(Math.random() * Math.min(5, fresh.length)), 1)[0], discovery: true })
    return out
  }
  const search = Promise.all(block.songs.slice(1, 3).map(s => netRelatedOf(s).catch(() => [])))
  try {
    const found = await withTimeout(search, ms)
    for (const d of pickFrom(found)) block.songs.splice(1 + Math.floor(Math.random() * Math.min(3, block.songs.length - 1)) + 1, 0, d)
  } catch {
    // tarde: a la fila del bloque cuando lleguen (si sigue sonando ese bloque)
    withTimeout(search, 20000).then(found => {
      if (!dj.on) return
      const playing = playContext === DJ_CTX && block.songs.some(s => filtered.includes(s))
      if (!playing) {   // el bloque todavía no suena (preparado de antemano): van en el bloque
        for (const d of pickFrom(found)) block.songs.splice(2 + Math.floor(Math.random() * Math.max(1, block.songs.length - 2)), 0, d)
        return
      }
      if (shuffle) return
      for (const d of pickFrom(found)) {
        dj.used.add(songKey(d))
        const left = filtered.length - currentIdx - 1
        if (left < 2) break   // ya casi se acaba el bloque
        filtered.splice(currentIdx + 2 + Math.floor(Math.random() * Math.min(2, left - 1)), 0, d)
      }
      if (rightMode === 'queue') renderQueue()
      else if (rightMode === 'np') renderNpNext()
    }).catch(() => {})
  }
  return block
}

function startBlock(kind) {
  const vibe = startVibe()
  return vibe && { kind, vibe, songs: buildBlock(vibe.songs, 5, vibeGenre(vibe.key)) }
}

// Siguiente bloque: sigue con la misma vibra (hasta 2 bloques o hasta que se acaben sus
// canciones) y luego pasa a rolas que suenan parecido a la última. Cambiar de género es
// cosa de "Cambiar vibra".
async function continueBlock() { const b = await continueBlockBase(); return b ? addDiscoveries(b) : netMixBlock('next') }

// Con poca música (no alcanza para una vibra de un solo género) Nat no se queda esperando: arma
// "Tu mezcla" con lo que tienes y rolas parecidas de internet; sin nada tuyo, lo que suena ahorita
async function netMixBlock(kind) {
  const own = allSongs.filter(s => !dj.used.has(songKey(s)))
  const top = [...allSongs].sort((a, b) => affinity(b) - affinity(a)).slice(0, 8)
  const seeds = top.sort(() => Math.random() - 0.5).slice(0, 3)
  let net = []
  if (api.netRelated && seeds.length) {
    const found = await Promise.all(seeds.map(s => withTimeout(netRelatedOf(s), 8000).catch(() => [])))
    net = Online.dedupe(found.flat(), allSongs, songKey).filter(s => isSongLike(s) && !dj.used.has(songKey(s)))
  }
  if (own.length + net.length < 5 && api.netSearch) {
    const q = seeds[0] ? splitArtists(seeds[0].artist)[0] || 'éxitos del momento' : 'éxitos del momento'
    const res = await withTimeout(api.netSearch(q), 8000).catch(() => [])
    net.push(...Online.dedupe(res, [...allSongs, ...net], songKey).filter(s => isSongLike(s) && !dj.used.has(songKey(s))))
  }
  const pool = [...own, ...net]
  if (!pool.length) return null
  return { kind, vibe: { key: 'mix', name: 'Tu mezcla', songs: pool }, songs: buildBlock(pool, 6) }
}
async function continueBlockBase() {
  const v = dj.vibe
  if (v?.songs && dj.sameVibe < 1) {
    const pool = v.songs.filter(s => !dj.used.has(songKey(s)))
    if (pool.length >= 5) return { kind: 'continue', vibe: v, songs: buildBlock(pool, 5, vibeGenre(v.key)) }
  }
  const seed = currentSong
  if (seed) {
    const sim = (await similarSongs(seed)).filter(s => !dj.used.has(songKey(s)))
    if (sim.length >= 5) {
      const g = (seed.genres || []).map(id => GENRE_BY_ID.get(id)).find(x => x && !x.mood)
      const vibe = { key: 'sim:' + seed.path, name: g ? `${g.name} y parecidas` : 'Rolas parecidas', songs: sim }
      return { kind: 'drift', vibe, songs: buildBlock(sim) }
    }
  }
  return newBlock('next', v ? [v.key] : [])
}

function newBlock(kind, exclude = []) {
  const vibe = pickVibe(exclude)
  return vibe && { kind, vibe, songs: buildBlock(vibe.songs, 5, vibeGenre(vibe.key)) }
}

let userName    = load('userName', '')

// La primera vez que lo inicias en cada sesión te saluda (hora, tu nombre); luego ya no
let welcomed = false
async function djStart() {
  const turn0 = djTurn   // si mientras arranca le pides algo, lo tuyo manda
  dj.recent = []
  dj.played = new Set()
  dj.used = new Set()
  const kind = welcomed ? 'intro' : 'welcome'
  welcomed = true
  const ready = kind === 'welcome' && welcomeReady && Date.now() - welcomeReady.at < 2 * 60 * 1000 ? welcomeReady : null
  welcomeReady = null
  // Si el saludo completo no alcanzó a grabarse, suena al instante uno de los guardados y lo
  // demás (la hora y la playlist) se prepara en vivo mientras lo dice
  const greet = kind === 'welcome' && !ready ? await cachedGreeting() : null
  if (!ready && !greet) { dj.thinking = true; renderDjPanel() }   // se ve al instante que ya va
  const first = startBlock(greet ? 'welcome2' : kind)
  const block = ready?.block || (first ? await addDiscoveries(first) : await netMixBlock(greet ? 'welcome2' : kind))
  if (!block) {
    dj.thinking = false
    djSay('No encontré música para arrancar. Revisa tu internet y dale otra vez.')
    notify('DJ Nat no pudo arrancar', 'No hay canciones tuyas y no hubo respuesta de internet.', 'err')
    return
  }
  const g0 = block.vibe.key.split('+')[0]
  save('djStarts', [g0, ...load('djStarts', []).filter(k => k !== g0)].slice(0, 3))
  if (djTurn !== turn0) return
  if (rightMode !== 'dj') setRight('dj')
  const after = greet ? speak(greet.text, greet.file) : undefined
  await djPlay(block, ready && { line: ready.line, file: ready.file }, after)
}

// ── Saludos ya grabados ───────────────────────────────────────────────────────
// Se graban con calma (y revisados) mientras usas la app y se guardan para siempre, así al
// iniciar a DJ Nat siempre hay uno listo para sonar al instante, aunque acabes de abrir la app.
const GREETINGS = {
  madrugada: [
    '¡Qué onda, {n}! Aquí DJ Nat, desvelándome contigo.',
    '¡Ey, {n}! Soy DJ Nat, ¿otra vez de desvelo en plena madrugada?',
    '¡Hey, {n}! DJ Nat en la madrugada, aquí seguimos al pie del cañón.',
    '¡{n}! Aquí DJ Nat, pa la desvelada no hay nada como buena música.',
    '¡Qué onda, {n}! DJ Nat al habla, ya de madrugada y seguimos con todo.',
    '¡Qué onda, {n}! Aquí DJ Nat, los demás ya duermen pero nosotros no.',
    '¡Qué onda, {n}! DJ Nat aquí, ¿no puedes dormir? Yo te hago compañía.',
    '¡{n}, ya es tardísimo! Pero bueno, DJ Nat se queda contigo en el desvelo.',
  ],
  manana: [
    '¡Buenos días, {n}! Soy DJ Nat, ¿cómo amaneciste?',
    '¡Buen día, {n}! Aquí DJ Nat, lista pa arrancar contigo.',
    '¡Buenos días, {n}! DJ Nat reportándose, vamos a empezar con todo.',
    '¡Arriba, {n}! Aquí DJ Nat pa despertarte con buena música.',
    '¡Qué tal, {n}! DJ Nat por acá, ¿ya con tu cafecito?',
    '¡Buenos días, buenos días, {n}! DJ Nat con toda la energía.',
    '¡Ey, {n}! DJ Nat aquí, vamos a despertar al mundo con música.',
    '¡Mañanita bonita, {n}! Soy DJ Nat, empecemos tranquis.',
  ],
  tarde: [
    '¡Buenas tardes, {n}! Soy DJ Nat, qué gusto tenerte de vuelta.',
    '¡Qué onda, {n}! Aquí DJ Nat, ¿cómo va esa tarde?',
    '¡Buenas tardes, {n}! DJ Nat al habla, vamos a ponerle sabor al día.',
    '¡Hey, {n}! Aquí DJ Nat, ¿cómo te está tratando la tarde?',
    '¡{n}, qué gusto! Soy DJ Nat, ya te tenía unas rolas preparadas.',
    '¡Qué onda, {n}! DJ Nat aquí, la tarde está pa ponerle música.',
    '¡Ey, {n}! Aquí DJ Nat, hora de un break con buenas rolas.',
    '¡{n}! Soy DJ Nat, ¿cansancio de la tarde? Esto lo arregla.',
  ],
  noche: [
    '¡Buenas noches, {n}! Soy DJ Nat, qué bueno que llegaste.',
    '¡Qué onda, {n}! Aquí DJ Nat pa acompañarte esta noche.',
    '¡Buenas noches, {n}! DJ Nat en cabina, ¿cómo estuvo tu día?',
    '¡Hey, {n}! Aquí DJ Nat, la noche apenas empieza.',
    '¡{n}! Soy DJ Nat, ya te estaba esperando pa la noche.',
    '¡Uy, {n}! Aquí DJ Nat, la noche pinta bien.',
    '¡Qué onda, {n}! DJ Nat aquí, a relajarnos después de todo el día.',
    '¡Ey, {n}! Soy DJ Nat, llegó la hora buena de la noche.',
  ],
}
// Especiales según el día de la semana (0 = domingo … 6 = sábado), además de los de arriba
const GREETINGS_DAY = {
  0: { tarde: ['¡Buenas tardes, {n}! DJ Nat aquí, domingo tranquilo y con buena música.'],
       noche: ['¡Buenas noches, {n}! Soy DJ Nat, cerremos el domingo bien bonito.'] },
  1: { manana: ['¡Buenos días, {n}! DJ Nat aquí, ánimo que ya es lunes.',
                '¡Feliz lunes, {n}! Soy DJ Nat, vamos a empezar la semana con todo.'] },
  2: { manana: ['¡Buenos días, {n}! DJ Nat aquí, martes y con todo.'],
       noche: ['¡Qué onda, {n}! Soy DJ Nat, ya sobrevivimos al martes.'] },
  3: { manana: ['¡Ya es miércoles, {n}! Soy DJ Nat, mitad de semana y vamos bien.'],
       tarde: ['¡Miércoles, {n}! Aquí DJ Nat, ya vamos de bajada.'] },
  4: { tarde: ['¡Jueves, {n}! Aquí DJ Nat, ya casi es viernes.'],
       noche: ['¡Jueves en la noche, {n}! DJ Nat aquí, mañana ya es viernes.'] },
  5: { tarde: ['¡Ya es viernes, {n}! Aquí DJ Nat, esto ya huele a fin de semana.'],
       noche: ['¡Viernes en la noche, {n}! Soy DJ Nat y hoy se arma.'] },
  6: { noche: ['¡Sábado, {n}! DJ Nat aquí, hoy es noche de fiesta.',
               '¡Qué onda, {n}! Aquí DJ Nat, sábado en la noche y con ganas de bailar.'],
       madrugada: ['¡Sábado de desvelo, {n}! Aquí DJ Nat, la fiesta sigue.'] },
}
// Según el clima (Open-Meteo): tienen prioridad cuando aplican
const GREETINGS_WEATHER = {
  lluvia: [
    '¡Qué onda, {n}! Aquí DJ Nat, con esta lluvia se antoja música bonita.',
    '¡{n}! Soy DJ Nat, afuera llueve y aquí adentro ponemos el ambiente.',
    '¡Hey, {n}! DJ Nat aquí, con esta lluvia se antoja cobijita y buenas rolas.',
  ],
  calor: [
    '¡Qué onda, {n}! Aquí DJ Nat, ¡qué calorón! Vamos a refrescarnos con música.',
    '¡{n}! Soy DJ Nat, hace un calor de los buenos, así que súbele.',
    '¡Hey, {n}! DJ Nat aquí, con este calorón las rolas pegan más.',
  ],
  frio: [
    '¡Qué onda, {n}! Aquí DJ Nat, hace un fresquecito, ¿ya con tu cobija?',
    '¡{n}! Soy DJ Nat, con este frío se antoja algo calientito y buena música.',
    '¡Brr, {n}! DJ Nat aquí, hace frío pero la música nos calienta.',
  ],
}
let weather = null   // { city, temp, kind: 'lluvia' | 'calor' | 'frio' | null }
let djCity = load('djCity', '')
async function refreshWeather() { weather = await api.weather(djCity).catch(() => null) }

const partOfDay = (h = new Date().getHours()) => h < 6 ? 'madrugada' : h < 12 ? 'manana' : h < 19 ? 'tarde' : 'noche'
// Sin nombre: "¡{n}! Soy…" → "Soy…", "¡{n}, qué gusto!" → "¡Qué gusto!", ", {n}" se quita
const greetingText = t => userName ? t.replaceAll('{n}', userName)
  : t.replace(/¡\{n\}! /, '').replace(/¡\{n\}, (\S)/, (m, c) => '¡' + c.toUpperCase()).replace(/, \{n\}/g, '')
const greetingsNow = (d = new Date()) => {
  const part = partOfDay(d.getHours())
  return [...GREETINGS[part], ...(GREETINGS_DAY[d.getDay()]?.[part] || []),
          ...(GREETINGS_WEATHER[weather?.kind] || [])].map(greetingText)
}

async function cachedGreeting() {
  if (!dj.ai) return null
  const last = load('djLastGreeting', '')
  const ready = []
  for (const t of greetingsNow()) if (await api.djCached(t)) ready.push(t)
  // Si hay de dónde escoger, no repite el de la vez pasada; los del día especial pesan más
  const pool = ready.length > 1 ? ready.filter(t => t !== last) : ready
  if (!pool.length) return null
  const special = pool.filter(t => !GREETINGS[partOfDay()].map(greetingText).includes(t))
  const pickFrom = special.length && Math.random() < 0.6 ? special : pool
  const text = pickFrom[Math.floor(Math.random() * pickFrom.length)]
  const r = await api.djSay(text, 'gemini')   // en caché: al instante
  if (!r.ok) return null
  save('djLastGreeting', text)
  return { text, file: r.ok }
}

// Graba los que falten, empezando por los de este momento del día, espaciados para no
// chocar con el límite de sesiones por minuto de Google
let greetWarming = false
// Lo que dice al instante mientras arma la respuesta (grabado una vez, como los saludos)
// Variadas a propósito: distintos tonos (prendida, coqueta, chistosa, misteriosa, de radio)
const DJ_ACKS = {
  ask: [
    'Uy, qué buen gusto tienes. Deja te busco lo mejorcito.',
    'Pedido recibido en cabina. Ahorita sale calientito.',
    'Me encanta cuando me pides cosas. Dame chance.',
    'Esa petición está de lujo. Voy por tus rolas.',
    'Anotado, mi rey. Ya estoy revolviendo tu música.',
    'Uff, me late. Déjame hacerte magia.',
    'Ya dijiste. Abriendo el cajón de las joyitas.',
    'Mira nada más qué antojo. Te lo preparo en corto.',
    'Tú pides y la cabina obedece. Ahí voy.',
    'Con esa petición me alegraste el día. Ya te lo armo.',
    'Buenísima idea. Déjame buscar entre tus tesoros.',
    'Petición aceptada. Calentando las bocinas.',
    'Ay, tú sí sabes. Te lo pongo en caliente.',
    'Dame tantito que te voy a lucir con esta.',
  ],
  switch: [
    'Se acabó lo que se daba. Viene algo nuevo.',
    'Cambio de aires. Agárrate que viene otro mood.',
    'Borrón y cuenta nueva. Te tengo otra sorpresa.',
    'Nuevo rumbo, misma energía. Vámonos.',
    'Le damos la vuelta a la página. Escucha esto.',
    'Plot twist en la cabina. Cambiamos de onda.',
    'Ya estuvo de eso. Te llevo para otro lado.',
    'Giro de volante. Agárrate bien.',
    'Cerramos ese capítulo. Abrimos uno nuevo.',
    'Tú mandas. Nos movemos a otra vibra.',
  ],
  next: [
    'Ni se te ocurra irte, que lo bueno apenas empieza.',
    'Aquí la cabina sigue encendida.',
    'Esto apenas va calentando.',
    'Sin pausa y sin prisa, seguimos sonando.',
    'Tu DJ favorita sigue al aire.',
    'Quédate, que todavía tengo joyitas guardadas.',
    'Mientras tú escuches, yo sigo poniendo.',
    'La fiesta no se detiene en esta cabina.',
    'Vamos por la siguiente tanda.',
    'Si te gustó lo anterior, espérate a lo que sigue.',
  ],
}
DJ_ACKS.wait = [
  'Ya casi lo tengo, te va a encantar.',
  'Estoy escogiendo las mejores, aguántame tantito.',
  'Esto vale la pena, ya mero sale.',
  'Le estoy dando el toque final.',
  'Ya lo estoy cargando en las bocinas.',
  'Un segundito más y te lo suelto.',
  'Confía en mí, ya viene lo bueno.',
  'Buscando la rola perfecta para ti.',
]
let djAckLog = []   // las últimas que dijo, para no repetirlas seguido
// Tapa la espera: minifrase al instante y, si al acabar todavía no llega la respuesta, una de
// espera. La música se queda bajita entre las dos. Regresa la promesa para el "after" de djPlay.
async function coverWith(kind) {
  dj.voiceWaiting = false
  const act = djAction
  const ack = await cachedAck(kind)
  if (!ack || act !== djAction) return {}
  // (se regresa dentro de un objeto: si se regresara la promesa tal cual, `await coverWith()` esperaba
  // a que Nat terminara de decir la frase y hasta entonces empezaba a pensar la respuesta: ~6 s más)
  return { after: (async () => {
    await speak(ack.text, ack.file, undefined, { keepDuck: true })
    if (dj.voiceWaiting || act !== djAction) return   // la respuesta ya llegó: entra pegadita
    const w = await cachedAck('wait')
    if (w && !dj.voiceWaiting) await speak(w.text, w.file, undefined, { keepDuck: true })
  })() }
}

async function cachedAck(kind) {
  if (!dj.ai) return null
  const have = await Promise.all(DJ_ACKS[kind].map(t => api.djCached(t).catch(() => false)))
  const ready = DJ_ACKS[kind].filter((t, i) => have[i])
  if (!ready.length) return null
  const fresh = ready.filter(t => !djAckLog.includes(t))
  const pool = fresh.length ? fresh : ready
  const text = pool[Math.floor(Math.random() * pool.length)]
  djAckLog = [text, ...djAckLog].slice(0, 6)
  const r = await api.djSay(text, 'gemini')   // en caché: al instante
  return r.ok ? { text, file: r.ok } : null
}

// Todos los saludos guardados; los de este momento (y los especiales de hoy) primero
const allGreetings = () => [...new Set([...greetingsNow(), ...Object.values(DJ_ACKS).flat(), ...[...Object.values(GREETINGS).flat(),
  ...Object.values(GREETINGS_WEATHER).flat(), ...Object.values(GREETINGS_DAY).flatMap(d => Object.values(d).flat())].map(greetingText)])]

async function warmGreetings() {
  if (greetWarming || !dj.ai) return
  greetWarming = true
  // Las demás frases grabadas se borran a los 7 días; los saludos se quedan
  api.djClean(allGreetings()).catch(() => {})
  try {
    const fails = load('greetFails', {})
    for (const t of allGreetings()) {
      if ((fails[t] || 0) >= 2 || await api.djCached(t)) continue
      while (Date.now() < dj.quietUntil || dj.thinking || dj.speaking) await new Promise(r => setTimeout(r, 5000))
      await api.djSay(t, 'gemini')
      if (!(await api.djCached(t))) { fails[t] = (fails[t] || 0) + 1; save('greetFails', fails) }
      await new Promise(r => setTimeout(r, 30000))
    }
  } finally {
    greetWarming = false
  }
}

// El saludo se graba en segundo plano al abrir la app (con calma y verificado), así al
// darle a DJ Nat suena al instante con su voz. Vale 2 min porque dice la hora (si no, se usa
// un saludo guardado y la hora se dice en vivo).
let welcomeReady = null, welcomePrep = null
function prepareWelcome() {
  if (welcomed || welcomeReady || welcomePrep || !allSongs.length) return
  welcomePrep = (async () => {
    for (let i = 0; i < 50 && !getGenreGroups().genres.length; i++) await new Promise(r => setTimeout(r, 300))
    if (!(await api.geminiStatus()).hasKey || welcomed) return
    dj.ai = true
    // Ya no se escribe el saludo completo al abrir la app (gastaba aunque no prendieras el DJ):
    // al prenderlo suena uno grabado y lo demás se dice en vivo
    await refreshWeather()
  })().finally(() => {
    welcomePrep = null
    setTimeout(warmGreetings, 30000)
  })
}

// "Cambiar vibra" preparado de antemano: mientras suena la música, Nat ya tiene grabada la
// siguiente vibra con su frase. Sólo se guarda si salió con su voz (si no, se hace en vivo).
function prepareAlt() {
  if (!dj.on || !dj.ai || dj.alt || dj.altPrep || !dj.switches) return
  dj.altPrep = (async () => {
    await new Promise(r => setTimeout(r, 20000))   // deja respirar a Google (sesiones por minuto)
    // Si al siguiente le toca decir la hora no se prepara: grabada de antes, la hora salía vieja
    if (!dj.on || Date.now() < dj.quietUntil) return
    const block = await addDiscoveries(newBlock('switch', dj.vibe ? [dj.vibe.key] : []))
    if (!block) return
    const line = await djLine('switch', block, { noTime: true })
    const r = await api.djSay(line, 'gemini')
    if (r.ok && dj.on) dj.alt = { block, line, file: r.ok, at: Date.now() }
  })().finally(() => { dj.altPrep = null })
}

function djStop() {
  djTurn++
  dj.on = false
  djQueued = null
  dj.next = null
  dj.prepWip = null
  dj.alt = null
  dj.vibe = null
  djAudio.pause()
  if ('speechSynthesis' in window) speechSynthesis.cancel()
  activeStream?.cancel()
  activeStream = null
  dj.speaking = dj.thinking = false
  duck(false)
  renderDjPanel()
}

// Desde que empieza la última canción del bloque se prepara el siguiente (frase + voz).
// ahead = lo que falta de la canción: si le toca decir la hora, dice la de cuando va a hablar
function djPrepare(ahead = 0) {
  if (dj.next || (dj.prep && dj.prepWip)) return dj.prep
  if (dj.sinceHello >= 2 && !ahead) return null
  const wip = {}   // lo que va: { block, line }
  dj.prepWip = wip
  dj.prep = (async () => {
    const block = await continueBlock()
    if (!block) return
    block.ahead = ahead
    block.speakAt = Date.now() + ahead
    wip.block = block
    const line = await djLine(block.kind, block)
    wip.line = line
    const file = await djVoice(line)
    if (!dj.on || dj.prepWip !== wip) return   // ya se usó en vivo
    dj.next = { block, line, file, at: Date.now() }
  })().catch(() => {})   // si algo falla, se arma en vivo al acabar el bloque
  const p = dj.prep
  p.finally(() => { if (dj.prep === p) dj.prep = null; if (dj.prepWip === wip) dj.prepWip = null })
  return p
}

// Un solo cambio de bloque a la vez. Lo que pidas mientras Nat habla (cambiar vibra, brincar
// la última canción) se hace en cuanto termina: antes se ignoraba y parecía que no respondía.
// Sólo se guarda el último (varios clics no piden bloques de más).
let djChanging = false, djQueued = null
// Lo que pides tú (cambiar vibra, siguiente) no espera a que Nat termine de hablar: se calla y lo hace
let djAction = 0
function djInterrupt() {
  djAction++
  djTurn++
  activeStream?.cancel(); activeStream = null
  const a = speakAbort; speakAbort = null; a?.()
}
async function djChange(fn, { interrupt = false } = {}) {
  if (djChanging) { djQueued = fn; if (interrupt) djInterrupt(); return }
  djChanging = true
  try { await fn() } finally { djChanging = false }
  const q = djQueued
  djQueued = null
  if (q && dj.on) djChange(q)
}

// La frase preparada dice una hora que ya no cuadra (adelantaste o pausaste la canción)
// Lo que falta para que acabe el bloque: lo que queda de esta canción + las que siguen
function blockLeftMs() {
  const now = isFinite(audio.duration) ? (audio.duration - audio.currentTime) * 1000 : 0
  return now + upcoming(99).reduce((a, i) => a + (filtered[i]?.duration || 0) * 1000, 0)
}

const staleNext = (at = Date.now()) => !!dj.next?.block.hora && dj.next.block.hora !== clockText(at)
// Frases preparadas hace mucho (dejaste la música en pausa de un día para otro): hablan de otro
// momento ("madrugada fría" a media tarde), así que se tiran y se arman de nuevo
const DJ_PREP_MAX = 20 * 60 * 1000
const oldPrep = p => !!p && Date.now() - Math.max(p.at || 0, p.block?.speakAt || 0) > DJ_PREP_MAX
function dropOldPrep() {
  if (oldPrep(dj.next)) dj.next = null
  if (oldPrep(dj.alt)) dj.alt = null
}

function djNextBlock() {
  return djChange(async () => {
    if (playContext === DJ_CTX && upcoming(1).length) return
    dropOldPrep()
    if (!dj.next && dj.prep) {
      dj.thinking = true   // te avisa que está preparando lo que sigue
      renderDjPanel()
      // Máximo 1 s: grabar la frase verificada tarda ~10 s; si no está, se dice en vivo
      await Promise.race([dj.prep, new Promise(r => setTimeout(r, 1000))])
    }
    // Te brincaste la última canción antes de que la voz estuviera lista: mismas rolas, y el
    // texto que ya tenía (si lo tenía) se dice en vivo, con una frase corta grabada mientras
    if (!dj.next && dj.prepWip?.block) {
      const { block, line } = dj.prepWip
      dj.prepWip = null
      const keep = line && (!block.hora || block.hora === clockText(Date.now()))
      if (!keep) { block.ahead = 0; block.timed = block.hora = undefined }
      await djPlay(block, keep ? { line } : undefined, (await coverWith('next')).after)
      return
    }
    // La hora ya no cuadra (te brincaste canciones): mismas rolas con la frase sin hora (ya
    // grabada, al instante); si no hay, se dice en vivo con la hora de ahorita
    if (staleNext()) {
      const { block, plain } = dj.next
      dj.next = null
      block.ahead = 0
      block.timed = block.hora = undefined
      await djPlay(block, plain || undefined, plain ? undefined : (await coverWith('next')).after)
      return
    }
    if (dj.next) { const { block, line, file } = dj.next; await djPlay(block, { line, file }); return }
    const ack = coverWith('next')
    const block = await continueBlock()
    if (!block) return
    await djPlay(block, undefined, (await ack).after)
  })
}

// from: de dónde vino (se anota en el registro del chat para saber si fue un toque sin querer)
function djSwitch(from = 'botón de la app') {
  dj.switches = (dj.switches || 0) + 1
  if (dj.on && dj.vibe?.key) tasteAdd('vibe', dj.vibe.key)   // este estilo no le latió ahorita
  api.djChatLog('Evento', 'Cambiar vibra: ' + from)
  dj.thinking = true   // se ve al instante que te hizo caso
  renderDjPanel()
  return djChange(async () => {
    const act = djAction
    dropOldPrep()
    const alt = dj.alt
    dj.alt = null
    if (alt && alt.block.vibe.key !== dj.vibe?.key) { await djPlay(alt.block, { line: alt.line, file: alt.file }); return }
    // "¡Va, cambiamos!" suena mientras busca las de internet (máx. 2 s; antes eran 5 s callada)
    const ack = coverWith('switch')
    const nb = newBlock('switch', dj.vibe ? [dj.vibe.key] : [])
    const block = nb ? await addDiscoveries(nb, 2000) : await netMixBlock('switch')
    if (act !== djAction) return
    if (!block) { dj.thinking = false; renderDjPanel(); return }
    await djPlay(block, undefined, (await ack).after)
  }, { interrupt: true })
}

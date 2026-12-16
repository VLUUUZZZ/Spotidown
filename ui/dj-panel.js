// DJ Nat: peticiones, panel y esfera. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Peticiones al DJ ("ponme algo pa la peda pero sin reggaetón") ─────────────
const REQ_SCHEMA = {
  type: 'object',
  properties: {
    reply:      { type: 'string', description: 'Lo que DJ Nat le contesta al usuario en voz alta: 2 o 3 frases con plática' },
    title:      { type: 'string', description: 'Nombre corto de la vibra que vas a poner' },
    genres:     { type: 'array', items: { type: 'string' }, description: 'ids de géneros o estilos a incluir' },
    moods:      { type: 'array', items: { type: 'string' }, description: 'ids de moods a incluir' },
    exclude:    { type: 'array', items: { type: 'string' }, description: 'ids de géneros o moods a evitar' },
    artists:    { type: 'array', items: { type: 'string' }, description: 'artistas a incluir, escritos igual que en la lista' },
    similar_to: { type: 'array', items: { type: 'string' }, description: 'artistas o canciones a los que se debe parecer (todos los que mencione), o vacío' },
    songs:      { type: 'array', description: 'canciones específicas que pidió por su nombre, en el orden en que las pidió',
                  items: { type: 'object', properties: { title: { type: 'string' }, artist: { type: 'string' } }, required: ['title'] } },
  },
  required: ['reply', 'title'],
}

// Busca en la biblioteca una canción pedida por nombre ("pollypocket", "Gil de Milo J"):
// sin importar mayúsculas, espacios ni "(Visualizer)". El título exacto gana sobre uno que
// sólo lo contiene ("Gil" antes que "El Gil de Tu Ex"); si dijo el artista, pesa mucho.
function findSong(title, artist = '') {
  const n = s => fold(s).replace(/[^a-z0-9ñ]/g, '')
  const want = n(cleanTitle(title)), who = n(artist)
  if (want.length < 2) return null
  let best = null, bestScore = 0
  for (const s of allSongs) {
    const t = n(cleanTitle(s.title))
    let score = t === want ? 100 : t.length >= 3 && want.includes(t) ? 40 + t.length : want.length >= 3 && t.includes(want) ? 50 : 0
    if (!score) continue
    if (who && splitArtists(s.artist).some(a => n(a) === who || n(a).includes(who))) score += 60
    // Escrito igualito, espacios incluidos ("pollypocket" → POLLYPOCKET, no "Polly Pocket")
    if (fold(cleanTitle(s.title)).trim() === fold(title).trim()) score += 15
    score += Math.min(10, affinity(s))   // entre duplicados, la que más escuchas
    if (score > bestScore) { best = s; bestScore = score }
  }
  return best
}

function mentionedArtists(text) {
  const f = ' ' + fold(text).replace(/[^a-z0-9ñ]+/g, ' ') + ' '
  return getGroups().artistList.filter(a => {
    const n = fold(a.name).replace(/[^a-z0-9ñ]+/g, ' ').trim()
    return n.length >= 3 && a.name !== 'Artista desconocido' && f.includes(' ' + n + ' ')
  }).map(a => a.name)
}

function catalogText(text = '') {
  const gg = getGenreGroups()
  const groups = [...gg.genres, ...gg.moods].map(g => `${g.key} (${g.name}, ${g.songs.length})`).join('; ')
  const artists = getGroups().artistList.filter(a => a.name !== 'Artista desconocido')
    .sort((a, b) => b.songs.length - a.songs.length).slice(0, 150).map(a => a.name).join(', ')
  const named = mentionedArtists(text)
  const styles = styleGroups().list.filter(g => g.songs.length >= 5).map(g => `${g.key} (${g.name}${g.mood ? ', de ánimo' : ''}, ${g.songs.length})`).join('; ')
  return `Géneros y moods disponibles (id, nombre, canciones): ${groups}\n` +
    `Estilos (se usan como géneros en genres; los "de ánimo" van mejor en moods): ${styles}\nArtistas del usuario: ${artists}` +
    (named.length ? `\nArtistas que mencionó (están en su biblioteca): ${named.join(', ')}` : '')
}

// Sin IA: busca géneros, moods y artistas mencionados; "sin X" excluye y "como X" busca parecidas
function keywordPlan(text) {
  const f = fold(text)
  const [main, ...rest] = f.split(/\b(?:sin|nada de|menos|no quiero)\b/)
  const gg = getGenreGroups()
  const groups = [...gg.genres, ...gg.moods, ...styleGroups().list]
  const hits = (g, seg) => [g.name, ...(g.alias || []), ...g.tags].filter(t => {
    const ft = fold(t)
    // (también en plural: "cumbias", "sierreños")
    return ft.length >= 4 && new RegExp(`\\b${ft.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es)?\\b`).test(seg)
  }).map(t => fold(t))
  // Si la palabra es de un estilo ("norteño", "banda"), cuenta el estilo y no el género que también
  // la trae entre sus etiquetas (si no, "sin banda" quitaba todo el regional mexicano)
  const mentions = seg => {
    const found = groups.map(g => ({ g, h: hits(g, seg) })).filter(x => x.h.length)
    const styleWords = new Set(found.filter(x => x.g.style).flatMap(x => x.h))
    return found.filter(x => x.g.style || x.h.some(w => !styleWords.has(w))).map(x => x.g)
  }
  const like = /\b(?:como|tipo|estilo)\s+(?:de\s+)?(.+)$/.exec(main)
  const head = like ? main.slice(0, like.index) : main
  const inc = mentions(head)
  const artists = getGroups().artistList.filter(a => a.name.length >= 4 && fold(head).includes(fold(a.name))).map(a => a.name)
  const title = [...inc.map(g => g.name), ...artists].join(' + ') || (like ? `Parecido a ${like[1]}` : text)
  return {
    title,
    reply: `¡Va! Te pongo ${title.toLowerCase()}.`,
    genres: inc.filter(g => !g.mood).map(g => g.key),
    moods: inc.filter(g => g.mood).map(g => g.key),
    exclude: rest.flatMap(seg => mentions(seg).map(g => g.key)),
    artists,
    similar_to: like && mentionedArtists(like[1]).length ? mentionedArtists(like[1]) : like ? like[1].split(/\s+(?:o|y|ó)\s+|,/).map(x => x.trim()).filter(Boolean) : [],
    // Si no nombró estilo ni artista, quizá es el nombre de una canción ("pon pollypocket")
    songs: inc.length || artists.length || like ? []
      : [{ title: head.replace(/^\s*(ponme|pon|quiero|reproduce|toca|ponte)\s+(la\s+)?(cancion|rola)?\s*(de\s+)?/, '') }],
  }
}

async function poolFromPlan(plan) {
  const gg = getGenreGroups()
  const songsOf = ids => new Set((ids || []).flatMap(id => vibeGroup(id)?.songs || []))
  const known = id => !!vibeGroup(id)
  let pool = null
  let g = songsOf((plan.genres || []).filter(known))
  const m = songsOf((plan.moods || []).filter(known))
  // Género + estilo ("corridos sierreños"): las que son las dos cosas, si alcanzan
  const gIds = (plan.genres || []).filter(known), realG = gIds.filter(id => !id.startsWith('s-')), styleG = gIds.filter(id => id.startsWith('s-'))
  if (realG.length && styleG.length) {
    const st = songsOf(styleG), both = new Set([...songsOf(realG)].filter(s => st.has(s)))
    if (both.size >= 5) g = both
  }
  if (g.size) pool = g
  if (m.size) {
    const both = pool ? new Set([...pool].filter(s => m.has(s))) : m
    pool = both.size >= 5 ? both : (pool ? new Set([...pool, ...m]) : m)
  }
  // Si pidió artistas, son SUS canciones (filtradas por género/mood sólo si así quedan suficientes)
  const wanted = new Set((plan.artists || []).map(fold))
  if (wanted.size) {
    const bySinger = allSongs.filter(s => splitArtists(s.artist).some(a => wanted.has(fold(a))))
    const both = pool ? bySinger.filter(s => pool.has(s)) : []
    if (bySinger.length) pool = new Set(both.length >= 4 ? both : bySinger)
  }
  const refs = [plan.similar_to || []].flat().filter(Boolean)
  if (refs.length) {
    const sim = new Set(), refGenres = new Set()
    for (const ref of refs) {
      // Primero como artista de tu biblioteca (exacto); si no, lo que encuentre la búsqueda
      const own = allSongs.filter(s => splitArtists(s.artist).some(a => fold(a) === fold(ref)))
      const b = own.length ? null : bestMatch(ref, searchMatches(ref))
      const seeds = own.length ? own : b?.kind === 'song' ? [b.song] : b?.songs ? [...b.songs] : []
      seeds.sort((x, y) => affinity(y) - affinity(x))
      for (const s of seeds) sim.add(s)   // sus propias rolas también van
      for (const seed of seeds.slice(0, 2)) for (const s of await similarSongs(seed)) sim.add(s)
      for (const x of seeds) { const g = mainGenre(x); if (g) refGenres.add(g) }
    }
    const sameGenre = [...sim].filter(s => refGenres.has(mainGenre(s)))
    if (sameGenre.length >= 8) { sim.clear(); for (const s of sameGenre) sim.add(s) }
    if (sim.size) {
      const keep = pool ? [...sim].filter(s => pool.has(s)) : []
      pool = new Set(keep.length >= 5 ? keep : sim)
    }
  }
  if (!pool) return []
  const ex = new Set((plan.exclude || []).filter(known))
  // ("sin banda": los estilos no están en s.genres, se quitan por sus canciones)
  const exStyles = [...ex].map(id => styleGroups().map.get(id)).filter(Boolean).map(g => new Set(g.songs))
  return [...pool].filter(s => !(s.genres || []).some(id => ex.has(id)) && !exStyles.some(set => set.has(s)))
}

async function djAsk(text) {
  text = text.trim()
  if (!text) return
  if (!dj.on) { dj.recent = []; dj.played = new Set(); dj.used = new Set(); welcomed = true }   // lo prende tu petición
  djTurn++
  activeStream?.cancel()
  activeStream = null
  dj.quietUntil = Date.now() + 60000
  dj.log.push({ who: 'yo', text })
  api.djChatLog('Tú', text)
  const tAsk = { t0: Date.now() }   // cuánto tarda cada paso (dj-ask-log)
  dj.thinking = true
  renderDjPanel()
  // Mientras arma la respuesta dice algo corto ya grabado ("¡Sale! Ahorita te lo busco")
  const { after } = await coverWith('ask')
  let plan = null
  if (dj.ai) {
    const r = await api.djThink(
      DJ_SYSTEM + ' Ahora el usuario te pide algo: elige qué poner usando SÓLO los ids y artistas de la lista y ' +
      'contéstale sin saludar ni presentarte. Aquí sí cotorrea: de 2 a 3 frases (máximo 45 palabras), con ' +
      'plática de locutora (comenta su elección, échale porras, una broma o un comentario del mood)' +
      (userName ? `, y dile su nombre (${userName}) de forma natural` : '') + '. ' +
      'Si pide música para una actividad o un momento (bañarse, cocinar, limpiar, manejar, estudiar, hacer ejercicio, ' +
      'dormir, una fiesta, un desamor…), tú eliges los géneros y moods que le queden (ej. bañarse → algo alegre o pa ' +
      'cantar; limpiar → con energía; dormir → tranqui); nunca dejes genres y moods vacíos. ' +
      'Si pide algo "como", "parecido a", "estilo" o "tipo" uno o varios artistas o canciones, pon TODOS esos nombres en similar_to y NO en artists; ' +
      'usa artists sólo si pide escuchar a ese artista. Si pide una o varias canciones por su nombre ("pon Gil", ' +
      '"ponme pollypocket"), ponlas en songs tal cual las escribió (con su artista si lo dijo). ' +
      'Si pide un artista o una canción que no está en la lista, ponlo igual en artists o songs: se busca en internet.',
      `${catalogText(text)}\n\nPetición del usuario: ${text}`, REQ_SCHEMA, true)
    if (r.ok) plan = r.ok
  }
  if (!plan) plan = keywordPlan(text)
  for (const id of [...(plan.genres || []), ...(plan.moods || [])]) if (vibeGroup(id)) tasteAdd('ask', id)
  for (const a of plan.artists || []) tasteAdd('ask', 'a:' + fold(a))
  for (const id of plan.exclude || []) if (vibeGroup(id)) tasteAdd('vibe', id)   // "sin banda": eso no
  // Canciones pedidas por nombre: van primero, tal cual (las que no tienes, de internet)
  const wanted = [...new Set((plan.songs || []).map(x => findSong(x.title, x.artist)).filter(Boolean))]
  tAsk.think = Date.now() - tAsk.t0
  // (todas las búsquedas a la vez: antes iban una por una y con VPN tardaba hasta 8 s)
  if (api.netSearch) {
    const songQs = (plan.songs || []).filter(x => !findSong(x.title, x.artist)).slice(0, 3)
    const artQs = (plan.artists || []).slice(0, 2).filter(a => !allSongs.some(s => splitArtists(s.artist).some(x => fold(x) === fold(a))))
    const safe = p => withTimeout(p, 6000).catch(() => [])
    const [songHits, artHits] = await Promise.all([
      Promise.all(songQs.map(x => safe(api.netSearch(`${x.artist || ''} ${x.title}`.trim())))),
      Promise.all(artQs.map(a => safe(api.netSearch(a)))),
    ])
    for (const res of songHits) { const hit = res[0]; if (hit && !wanted.some(w => songKey(w) === songKey(hit))) wanted.push(hit) }
    artQs.forEach((a, i) => {
      const hits = artHits[i].filter(h => splitArtists(h.artist).some(x => fold(x) === fold(a)))
      for (const h of hits.slice(0, 5)) if (!wanted.some(w => songKey(w) === songKey(h))) wanted.push(h)
    })
  }
  tAsk.search = Date.now() - tAsk.t0
  let pool = await poolFromPlan(plan)
  // Después de las pedidas, rolas que suenan parecido (si no pidió también un estilo)
  if (wanted.length && pool.length < 5) pool = await similarSongs(wanted[0])
  // De una canción de internet (o rara) Last.fm a veces sólo encuentra 3–4 parecidas en tu música, y el
  // bloque salía igual cada vez que la pedías: se completan con parecidas de internet (al azar entre
  // las de Last.fm) y con las parecidas a la primera de esas
  if (wanted.length && pool.length < 12) {
    const [net, more] = await Promise.all([
      api.netSearch ? withTimeout(netRelatedOf(wanted[0]), 5000).catch(() => []) : [],
      pool.length ? similarSongs(pool[Math.floor(Math.random() * Math.min(3, pool.length))]).catch(() => []) : [],
    ])
    pool = [...pool, ...net.map(s => songByPath.get(s.path) || s), ...more]
  }
  // Con poca música tuya, lo que pediste se busca en internet ("corridos tumbados", "pa la peda"…)
  if (!wanted.length && pool.length < 5 && api.netSearch) {
    const res = await withTimeout(api.netSearch(plan.title || text), 6000).catch(() => [])
    pool = [...pool, ...Online.dedupe(res, pool, songKey).filter(isSongLike)]
  }
  dj.thinking = false
  // Si aun así no encontró nada, algo con buena vibra de tu música (nunca "no encontré")
  if (!wanted.length && pool.length < 3) {
    const gg = getGenreGroups()
    const good = ['m-feliz', 'm-bailar', 'm-energia'].map(k => gg.map.get(k)).find(m => m?.songs.length >= 10)
    pool = good ? good.songs : (pickVibe()?.songs || (allSongs.length ? allSongs : (await netMixBlock('request'))?.vibe.songs || []))
    if (!plan.reply) plan.reply = '¡Va! Te armé algo con buena vibra de tu música.'
  }
  // "tipo Cachirula o Emi Blue": abre una rola de cada uno (de las que más escuchas) y luego parecidas
  for (const ref of [plan.similar_to || []].flat().filter(Boolean).slice(0, 2)) {
    const own = pool.filter(s => !wanted.some(w => songKey(w) === songKey(s)) && splitArtists(s.artist).some(a => fold(a) === fold(ref)))
    const pick = own.sort((x, y) => affinity(y) - affinity(x))[Math.floor(Math.random() * Math.min(2, own.length))]
    if (pick) wanted.push(pick)
  }
  const rest = pool.filter(s => !wanted.some(w => songKey(w) === songKey(s)))
  const songs = [...wanted, ...buildBlock(rest, Math.max(3, 6 - wanted.length))]
  const block = { kind: 'request', vibe: { key: 'req:' + fold(plan.title || text), name: plan.title || text, songs: rest }, songs }
  // La respuesta se escribió antes de elegir canciones: se le agrega la que de verdad
  // abre, para que la voz no tenga hueco que rellenar inventando un artista
  const first = block.songs[0], artist = splitArtists(first.artist)[0] || ''
  let line = cleanLine(plan.reply || `¡Va! Te pongo ${block.vibe.name}.`)
  const title = cleanTitle(first.title)
  if (!fold(line).includes(fold(title))) line += ` Arrancamos con ${title}${artist ? ` de ${artist}` : ''}.`
  if (rightMode !== 'dj') setRight('dj')
  tAsk.ready = Date.now() - tAsk.t0
  dj.askT = tAsk
  await djPlay(block, { line }, after)
}

// ── Panel del DJ ──────────────────────────────────────────────────────────────
// Orbe chiquito de la barra: estado del DJ y, mientras habla, late con su voz
let miniRaf = 0
function syncMiniOrb() {
  const b = $('btn-dj')
  b.classList.toggle('live', dj.on)
  b.classList.toggle('thinking', dj.thinking)
  b.classList.toggle('speaking', dj.speaking)
  if (dj.speaking && !miniRaf) {
    let lv = 0
    const step = () => {
      if (!dj.speaking) { miniRaf = 0; b.style.setProperty('--lv', 0); return }
      const v = voiceLevel()
      lv += (v - lv) * (v > lv ? 0.5 : 0.15)
      b.style.setProperty('--lv', lv.toFixed(3))
      miniRaf = requestAnimationFrame(step)
    }
    miniRaf = requestAnimationFrame(step)
  }
}

// Vista grande: mientras Nat habla (o prepara algo con la música parada) sale su esfera en lugar
// de la carátula y lo que dice en lugar de la letra; al terminar regresan la portada y la letra
function syncDjStage() {
  const v = $('view-lyrics')
  const talk = dj.speaking || (dj.on && dj.thinking && audio.paused)
  const was = v.classList.contains('dj-talk')
  v.classList.toggle('dj-talk', talk)
  if (talk) {
    const said = [...dj.log].reverse().find(m => m.who === 'dj')
    const box = $('lyr-dj-text')
    const text = dj.speaking && said ? said.text : 'Nat está preparando algo…'
    if (box.textContent !== text) {
      box.textContent = text
      box.classList.toggle('wait', !dj.speaking)
      box.style.animation = 'none'; void box.offsetWidth; box.style.animation = ''
    }
    $('lyr-dj-vibe').textContent = dj.on && dj.vibe ? dj.vibe.name : 'Tu DJ personal'
    startOrb()
  } else if (dj.on && document.documentElement.classList.contains('mobile')) {
    // Al tocar "Cambiar" el botón dice "Buscando…" hasta que Nat empieza a hablar (mobile-ui.js)
    const side = $('lyr-orb').parentElement
    if (side.classList.contains('switching') && !dj.thinking) side.classList.remove('switching')
    $('lyr-dj-vibe').textContent = side.classList.contains('switching') ? 'Buscando otra vibra…' : dj.vibe ? dj.vibe.name : 'Tu DJ personal'
    startOrb()
  }
  if (talk) $('lyr-orb').parentElement.classList.remove('switching')
  if (!talk && was) {
    const c = $('lyr-cover')
    c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop')
  }
}
$('lyr-cover').addEventListener('animationend', e => e.currentTarget.classList.remove('pop'))
$('lyr-orb').addEventListener('click', () => { if (!(dj.thinking && audio.paused)) dj.on ? djSwitch('círculo') : djStart() })

function renderDjPanel() {
  queueMicrotask(syncMiniOrb)
  queueMicrotask(syncDjStage)
  if (rightMode !== 'dj') return
  queueMicrotask(startOrb)   // al arrancar la app el orbe todavía no existe
  $('dj-orb').classList.toggle('speaking', dj.speaking)
  $('dj-orb').classList.toggle('thinking', dj.thinking)
  $('dj-vibe').textContent = dj.thinking ? 'Nat está preparando algo…'
    : dj.on && dj.vibe ? `Sonando: ${dj.vibe.name}` : 'DJ Nat, tu DJ personal'
  $('dj-start').textContent = dj.on ? 'Detener DJ' : 'Iniciar DJ'
  $('dj-switch').hidden = !dj.on
  const ul = $('dj-log')
  ul.innerHTML = dj.log.map(m => `<li class="dj-msg ${m.who}">${esc(m.text)}</li>`).join('') ||
    `<li class="dj-empty">${dj.ai
      ? 'Toca el círculo y arranco con la música. O elige una opción de abajo.'
      : 'Toca el círculo y arranco con la música.'}</li>`
  ul.scrollTop = ul.scrollHeight
}

// ── Orbe de Nat ───────────────────────────────────────────────────────────────
// Tres manchas de color que se deforman (suma de senos), con brillo. El volumen de la voz
// las agranda y las agita; pensando giran más rápido. Sólo se dibuja con el panel abierto.
const orb = { cvs: [$('dj-orb-cv'), $('lyr-orb-cv')], level: 0, think: 0, t: 0, last: 0, raf: 0 }
const ORB_LAYERS = [
  { c: ['#ff5a4f', '#c4101f'], r: 0.78, spd: 0.9, ph: 0 },
  { c: ['#ff2f6a', '#8a0a2a'], r: 0.70, spd: -1.2, ph: 2.1 },
  { c: ['#ffa04a', '#e8333c'], r: 0.58, spd: 1.6, ph: 4.2 },
]
const orbBuf = new Float32Array(1024)
function voiceLevel() {
  if (!dj.speaking) return 0
  voiceAnalyser.getFloatTimeDomainData(orbBuf)
  let sum = 0
  for (let i = 0; i < orbBuf.length; i++) sum += orbBuf[i] * orbBuf[i]
  return Math.min(1, Math.sqrt(sum / orbBuf.length) * 5)
}
// El orbe se ve en el panel del DJ, y en el celular también grande en Reproduciendo mientras Nat habla
// En la compu también en grande en la vista de la letra, mientras Nat habla
// (en el celular la esfera también se ve, chica, arriba de la letra mientras Nat está prendido)
const centerOrb = () => view.name === 'lyrics' && ($('view-lyrics').classList.contains('dj-talk') ||
  (dj.on && document.documentElement.classList.contains('mobile')))
const orbCanvases = () => [rightMode === 'dj' || document.body.classList.contains('m-dj-talk') ? orb.cvs[0] : null, centerOrb() ? orb.cvs[1] : null].filter(Boolean)
const orbVisible = () => orbCanvases().length > 0
function drawOrb(now) {
  orb.raf = 0
  if (!orbVisible()) return
  const dt = Math.min(0.05, (now - (orb.last || now)) / 1000)
  orb.last = now
  const lv = voiceLevel()
  orb.level += (lv - orb.level) * (lv > orb.level ? 0.5 : 0.12)   // sube rápido, baja suave
  orb.think += ((dj.thinking ? 1 : 0) - orb.think) * 0.05
  orb.t += dt * (0.5 + orb.think * 1.8 + orb.level * 2.5)
  for (const cv of orbCanvases()) paintOrb(cv, now)
  orb.raf = requestAnimationFrame(drawOrb)
}
function paintOrb(cv, now) {
  // máximo 2x: en el iPhone (3x) eran 2.25 veces más píxeles con difuminado en cada cuadro y no se nota
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const size = Math.round(cv.clientWidth * dpr)
  if (!size) return
  if (cv.width !== size) cv.width = cv.height = size
  const g = cv.getContext('2d'), c = size / 2, base = size * 0.36
  g.clearRect(0, 0, size, size)
  g.globalCompositeOperation = 'screen'
  const breathe = 1 + Math.sin(now / 1400) * 0.025
  for (const L of ORB_LAYERS) {
    const R = base * L.r * breathe * (1 + orb.level * 0.28)
    const wob = 0.05 + orb.level * 0.22 + orb.think * 0.06
    const t = orb.t * L.spd + L.ph
    g.beginPath()
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2
      const k = 1 + wob * (0.55 * Math.sin(3 * a + t) + 0.3 * Math.sin(5 * a - t * 1.3) + 0.15 * Math.sin(2 * a + t * 0.7))
      const x = c + Math.cos(a + t * 0.2) * R * k + Math.cos(t) * base * 0.08
      const y = c + Math.sin(a + t * 0.2) * R * k + Math.sin(t * 1.1) * base * 0.08
      i ? g.lineTo(x, y) : g.moveTo(x, y)
    }
    const grad = g.createRadialGradient(c - R * 0.3, c - R * 0.3, R * 0.1, c, c, R * 1.25)
    grad.addColorStop(0, L.c[0])
    grad.addColorStop(0.55, L.c[1] + 'cc')
    grad.addColorStop(1, L.c[1] + '00')
    g.fillStyle = grad
    g.shadowColor = L.c[1]
    g.shadowBlur = size * (0.06 + orb.level * 0.08)
    g.globalAlpha = 0.6
    g.fill()
  }
  g.globalAlpha = 1
  g.shadowBlur = 0
  g.globalCompositeOperation = 'source-over'
}
function startOrb() { if (!orb.raf && orbVisible()) orb.raf = requestAnimationFrame(drawOrb) }

$('dj-start').addEventListener('click', () => dj.on ? djStop() : djStart())
// El círculo de Nat también la prende (y si ya está sonando, cambia de vibra)
if (!MOBILE_UI) $('dj-orb').addEventListener('click', () => { if (dj.thinking) return; dj.on ? djSwitch('círculo') : djStart() })
$('dj-switch').addEventListener('click', () => djSwitch())
// El circulito de la barra abre a Nat y arranca la música de una vez
$('btn-dj').addEventListener('click', () => {
  const wasCenter = view.name === 'lyrics'
  if (!MOBILE_UI && !wasCenter) navigate({ name: 'lyrics' })   // Nat sale en medio, en grande
  if (MOBILE_UI || dj.on || dj.thinking) { if (MOBILE_UI || wasCenter || rightMode !== 'dj') setRight('dj'); return }
  if (rightMode !== 'dj') setRight('dj')
  djStart()
})
$('dj-ask').addEventListener('submit', e => {
  e.preventDefault()
  const t = $('dj-input').value
  $('dj-input').value = ''
  djAsk(t)
})
api.geminiStatus().then(s => { dj.ai = s.hasKey; renderDjPanel() })

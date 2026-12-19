// Análisis de audio, mezclas entre canciones y radio. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Análisis de audio (proceso aparte) ────────────────────────────────────────
function decodeVec(b64) {
  const bin = atob(b64)
  const v = new Float32Array(bin.length)
  for (let i = 0; i < bin.length; i++) { const x = bin.charCodeAt(i); v[i] = (x > 127 ? x - 256 : x) / 127 }
  return v
}

function setAudioFeat(path, d) {
  if (!d || d.error) audioFeat.delete(path)
  else audioFeat.set(path, { styles: d.styles, moods: d.moods, vec: decodeVec(d.emb), lyr: d.lyr })
}

// ── Análisis para las mezclas (ritmo, tono y dónde cantan; mix-analysis.js, vox.js) ──
// Se mide la canción que suena y la siguiente, una a la vez, y se guarda por canción
let mixFeat = {}
const mixReady = (api.mixCached ? api.mixCached() : Promise.resolve({})).then(c => { mixFeat = c || {} }).catch(() => {})
const mixJobs = new Map()   // ruta → { promise, run } del análisis pendiente o en curso
const mixQueue = []         // pendientes, en orden; los urgentes (la que suena y la siguiente) van adelante
let mixRunning = false
let voxBroken = false   // si el modelo de voz no carga, no se reintenta en esta sesión
const mixWrap = rec => rec && rec.rhythm ? { rhythm: rec.rhythm, key: rec.key, voice: rec.voice ? Vox.voiceSpan(rec.voice) : null } : null
// Lo que ya está medido (para ordenar un bloque de Nat sin esperar)
function mixCacheSync(song) {
  const rec = mixFeat[song.path]
  try { return rec && rec.mtime === song.mtime ? mixWrap(rec) : null } catch { return null }
}
async function decodeMono(bytes, sr) {
  const b = await new OfflineAudioContext(1, 1, sr).decodeAudioData(bytes)
  const x = new Float32Array(b.length)
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += d[i] / b.numberOfChannels }
  return x
}
// El cálculo pesado va en un hilo aparte (mix-worker.js) para que la interfaz no se trabe; si el
// Worker no arranca, se hace aquí como antes
let mixWorker = null, mixWorkerSeq = 0
const mixWorkerJobs = new Map()
try {
  mixWorker = new Worker('mix-worker.js')
  mixWorker.onmessage = ({ data }) => { const j = mixWorkerJobs.get(data.id); if (j) { mixWorkerJobs.delete(data.id); j(data) } }
  mixWorker.onerror = e => { console.warn('Mezclas: el hilo de análisis falló', e.message); mixWorker = null; for (const j of mixWorkerJobs.values()) j({ err: 'worker' }); mixWorkerJobs.clear() }
} catch { mixWorker = null }
async function decodeChans(bytes, sr) {
  const b = await new OfflineAudioContext(1, 1, sr).decodeAudioData(bytes)
  return Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c).slice())
}
function inWorker(kind, chans, sr) {
  return new Promise((ok, bad) => {
    const id = ++mixWorkerSeq
    mixWorkerJobs.set(id, d => d.ok ? ok(d.ok) : bad(Object.assign(new Error(d.err), { voxBroken: d.voxBroken })))
    mixWorker.postMessage({ id, kind, chans, sr }, chans.map(c => c.buffer))
  })
}
async function analyzeForMix(song) {
  await mixReady
  let rec = mixFeat[song.path]
  try {
    if (rec && rec.mtime === song.mtime && (rec.voice || voxBroken)) return mixWrap(rec)
    const bytes = await api.fileBytes(song.path)
    if (!rec || rec.mtime !== song.mtime) {
      if (mixWorker) {
        const r = await inWorker('rhythm', await decodeChans(bytes.slice(0), MixAnalysis.SR), MixAnalysis.SR)
        rec = { mtime: song.mtime, ...r }
      } else {
        const x = await decodeMono(bytes.slice(0), MixAnalysis.SR)
        rec = { mtime: song.mtime, rhythm: MixAnalysis.analyzeRhythm(x, MixAnalysis.SR), key: { camelot: MixAnalysis.detectKey(x, MixAnalysis.SR).camelot } }
      }
    }
    // Dónde cantan: sólo el primer y el último minuto (es lo que importa para mezclar). Si el modelo
    // no carga se deja de intentar; si falla con una canción, sólo esa se queda sin datos de voz
    if (!voxBroken && mixWorker) {
      try { rec.voice = await inWorker('voice', await decodeChans(bytes.slice(0), Mel.SR), Mel.SR) }
      catch (e) { if (e.voxBroken) voxBroken = true; console.warn('Mezclas: sin datos de voz para', song.title, e.message) }
    } else if (!voxBroken) {
      try { await Vox.load() } catch (e) { voxBroken = true; console.warn('Mezclas: el modelo de voz no cargó', e.message) }
      if (!voxBroken) try {
        const y = await decodeMono(bytes.slice(0), Mel.SR), dur = y.length / Mel.SR
        rec.voice = await Vox.timeline(y, dur > 130 ? [{ from: 0, to: 60 }, { from: dur - 60, to: dur }] : [{ from: 0, to: dur }])
      } catch (e) { console.warn('Mezclas: sin datos de voz para', song.title, e.message) }
    }
    mixFeat[song.path] = rec
    api.mixSave(song.path, rec)
    return mixWrap(rec)
  } catch (e) {
    console.warn('Mezclas: no se pudo analizar', song.title, e.message)
    try { return rec ? mixWrap(rec) : null } catch { return null }
  }
}
async function mixPump() {
  if (mixRunning) return
  mixRunning = true
  while (mixQueue.length) {
    const job = mixQueue.shift()
    try { job.resolve(await analyzeForMix(job.song)) } catch { job.resolve(null) }
    mixJobs.delete(job.song.path)
  }
  mixRunning = false
}
// SongInfo de la canción (del caché o midiéndola); null si no se pudo. urgent: la que suena y la
// siguiente se miden antes que las de los bloques de Nat (que a lo mejor ni suenan)
function mixInfo(song, { urgent = false } = {}) {
  if (!song || !api.fileBytes || song.online) return Promise.resolve(null)   // de internet: sin medir (gastaría datos)
  const have = mixJobs.get(song.path)
  if (have) {
    if (urgent) { have.urgent = true; const i = mixQueue.indexOf(have); if (i > 0) { mixQueue.splice(i, 1); mixQueue.unshift(have) } }
    return have.promise
  }
  const job = { song }
  job.promise = new Promise(r => { job.resolve = r })
  mixJobs.set(song.path, job)
  if (urgent) mixQueue.unshift(job)
  else {
    mixQueue.push(job)
    // a lo mucho 12 sin prisa: las más viejas (de bloques que ya no van a sonar) se sueltan
    const lazy = mixQueue.filter(j => !j.urgent)
    if (lazy.length > 12) { const drop = lazy[0]; mixQueue.splice(mixQueue.indexOf(drop), 1); mixJobs.delete(drop.song.path); drop.resolve(null) }
  }
  job.urgent = urgent
  mixPump()
  return job.promise
}

// ── Mezclas: cuándo y cómo (mix-plan.js elige, mixer.js toca) ──
let mixOn = load('mixOn', true)
const mixer = Mixer.create({ audioCtx, audio, srcNode, analyser, gainNode })
let mixAuto = false               // la mezcla misma está pasando a la siguiente (no es el usuario)
let mixPlan = null, mixPlanFor = ''
const nextByMix = () => { mixAuto = true; try { nextSong() } finally { mixAuto = false } }
// Pausa del usuario (botón, notificación, audífonos): se suelta la mezcla y se pausa
function userPause() { mixer.cancel(); netHold(); audio.pause() }
// "Siguiente" del usuario: cambio rápido y suave de ~1 s si hay siguiente en la lista
async function userNext() {
  noteSkip()
  if (mixOn && !audio.paused && currentSong && upcoming(1).length) mixer.quick(nextByMix, { src: await localCopy(), fallback: nextSong })
  else { mixer.cancel(); nextSong() }
}
// La que suena, ya bajada al teléfono (la tornamesa la toma de ahí, sin esperar a internet)
const localCopy = () => currentSong?.online ? netLocalFor(currentSong.id) : Promise.resolve(null)
// "Anterior" del usuario: si ya avanzó más de 3 s, regresa al inicio bajando y subiendo el volumen; si no, a la
// anterior con el mismo cambio suave de "siguiente" (antes era un corte seco)
async function userPrev() {
  if (!filtered.length) return
  if (audio.currentTime > 3 || !hasPrev()) {
    mixer.cancel()
    const g = gainNode.gain, now = audioCtx.currentTime
    if (audio.paused) { audio.currentTime = 0; return }
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.setTargetAtTime(0, now, 0.04)
    setTimeout(() => { audio.currentTime = 0; const t = audioCtx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.setTargetAtTime(musicLevel() * (dj.speaking ? 0.2 : 1), t, 0.08) }, 160)
    return
  }
  if (mixOn && !audio.paused && currentSong) mixer.quick(() => { mixAuto = true; try { goPrev() } finally { mixAuto = false } }, { src: await localCopy(), fallback: goPrev })
  else { mixer.cancel(); goPrev() }
}
// Álbum que se pega (en vivo, conceptual): la siguiente es del mismo álbum, va justo después en la
// lista y la que suena no termina en silencio → no se mezcla
function gaplessPair(a, b, A) {
  return !!A && albumKey(a) === albumKey(b) && filtered[currentIdx + 1] === b && A.rhythm.soundEnd > A.rhythm.dur - 0.5
}
function mixTick() {
  if (!mixOn || mixer.busy || audio.paused || !currentSong || repeatMode === 2) return
  if (sleepTimer?.endOfSong) return   // apagado al terminar la canción: esta termina sola y se detiene
  const ni = upcoming(1)[0]
  if (ni == null) return   // fin de la lista (o del bloque de Nat): sin mezcla
  const cur = currentSong, next = filtered[ni], key = cur.path + '>' + next.path
  // la siguiente real: si cambió la fila o el aleatorio, se arma otro plan
  if (mixPlanFor !== key) {
    mixPlanFor = key
    mixPlan = null
    Promise.all([mixInfo(cur, { urgent: true }), mixInfo(next, { urgent: true })]).then(([A, B]) => {
      if (mixPlanFor === key) mixPlan = MixPlan.choosePlan(A, B, { gapless: gaplessPair(cur, next, A) })
    }).catch(() => {})
  }
  const dur = getDur()
  if (!isFinite(dur) || dur <= 0) return
  // a 8 s del final sin análisis todavía: transición suave de respaldo
  if (!mixPlan && dur - audio.currentTime <= 8) mixPlan = MixPlan.choosePlan(null, null, {})
  const plan = mixPlan
  if (!plan || plan.mode === 'none') return
  if (plan.mixStart == null) { plan.mixStart = Math.max(0, dur - plan.mixLen); plan.cutAt = dur }
  // una sola vez por plan: si la mezcla falla, la canción termina normal (sin reintentar a cada rato)
  if (!plan.started && audio.currentTime >= plan.mixStart - 2.5 && audio.currentTime < plan.mixStart + 1) { plan.started = true; mixer.run(plan, nextByMix) }
}
setInterval(mixTick, 100)

let audioDirty = 0
async function analyzeAudio(files) {
  const cached = await api.audioCached()
  for (const [p, d] of Object.entries(cached)) setAudioFeat(p, d)
  reindexTags()
  genresChanged()
  const n = await api.audioAnalyze(files)
  if (n) setBg('audio', `Analizando audio… faltan ${n}`)
}

api.onAudioResult(({ path, data }) => {
  setAudioFeat(path, data)
  const s = songByPath.get(path)
  if (s) applyTags(s)
  if (++audioDirty >= 40) { audioDirty = 0; genresChanged() }
})
api.onAudioProgress(m => {
  if (m.type === 'fatal') { console.error('Análisis de audio:', m.error); setBg('audio', 'Análisis de audio no disponible'); return }
  if (m.lyrics) { setBg('audio', `Leyendo letras… faltan ${m.lyrics}`); return }
  if (m.left) { setBg('audio', `Analizando audio… faltan ${m.left}`); return }
  setBg('audio', '')
  audioDirty = 0
  genresChanged()
})

// Clasifica en segundo plano las canciones que aún no tienen etiquetas
let tagRun = 0
async function tagLibrary() {
  const run = ++tagRun
  const [st, cached] = await Promise.all([api.lastfmStatus(), api.lastfmCached()])
  if (run !== tagRun) return
  lfm.ready   = st.hasKey
  lfm.lastfm  = st.lastfm ?? st.hasKey
  lfm.source  = st.source || 'Last.fm'
  lfm.tracks  = cached.tracks
  lfm.artists = cached.artists
  reindexTags()
  genresChanged()
  if (!lfm.ready) return

  const seen = new Set()
  const todo = [...allSongs, ...heardOnline()].filter(s => s.lfmKey && !(s.lfmKey in lfm.tracks) && !seen.has(s.lfmKey) && seen.add(s.lfmKey))
  // De 20 en 20 a la vez: con Last.fm igual van en fila (main.js respeta su límite); con Claude
  // las 20 se clasifican en una sola pregunta
  const STEP = 20
  for (let i = 0; i < todo.length; i += STEP) {
    if (run !== tagRun) return
    const qs = todo.slice(i, i + STEP).map(lookupOf).filter(q => q && !(q.key in lfm.tracks))
    if (!qs.length) continue
    setBg('lfm', `Géneros (${lfm.source}) ${Math.min(i + STEP, todo.length)}/${todo.length}`)
    let rs
    try {
      rs = await Promise.all(qs.map(q => api.lastfmTags(q)))
    } catch (e) {
      setBg('lfm', String(e.message).includes('invalid-key')
        ? 'La API key de Last.fm no es válida'
        : `Sin conexión con ${lfm.source}`)
      return
    }
    if (run !== tagRun) return
    if (rs.some(r => !r)) { setBg('lfm', ''); return }
    qs.forEach((q, k) => {
      lfm.tracks[q.key]   = rs[k].track
      lfm.artists[q.akey] = rs[k].artist
      for (const s of songsByKey.get(q.key) || []) applyTags(s)
    })
    if (i % 60 === 40) genresChanged()
  }
  if (todo.length) genresChanged()
  setBg('lfm', '')
}

// ── Radio (aleatorio inteligente) ─────────────────────────────────────────────
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0
  for (const [k, v] of a) { na += v * v; const w = b.get(k); if (w) dot += v * w }
  for (const v of b.values()) nb += v * v
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}

async function startRadio(seed, { quiet = false } = {}) {
  if (!seed) return
  setBg('radio', 'Armando radio…')
  const list = await moreLike(seed, [seed]).finally(() => setBg('radio', ''))
  const ctx = { key: 'radio:' + seed.path, title: `Radio de ${seed.title}` }
  if (seed === currentSong) {
    // Sigue sonando la misma canción; sólo cambia lo que viene después
    playContext = ctx
    filtered = [seed, ...list]
    currentIdx = 0
    if (shuffle) buildShuffleQueue()
    markSidebar()
    renderRight()
    updatePlayButtons()
  } else {
    playList([seed, ...list], 0, ctx)
  }
  if (!quiet && rightMode !== 'queue') setRight('queue')
}

// Con qué seguir después de `seed`: parecidas tuyas y, si son pocas o la canción es de internet, las de la
// radio de YouTube Music (misma vibra y mismos artistas). Antes sólo se buscaba en lo tuyo: con poca
// música en el teléfono no salía nada y se quedaba en silencio. `skip`: las que ya están en la fila
async function moreLike(seed, skip = []) {
  const net = !!api.netSearch && navigator.onLine && !netDown()
  const has = new Set([seed, ...skip.slice(-150)].map(songKey))
  const usable = s => !has.has(songKey(s)) && (net || !s.online)
  const ownP = similarSongs(seed, { quick: true }).catch(() => [])
  const netP = net && (seed.online || allSongs.length < 30) ? withTimeout(netRadioOf(seed), 15000).catch(() => []) : null
  const own = (await ownP).filter(usable)
  if (own.length >= 10 && !seed.online) return own
  const mine = new Map(allSongs.filter(s => !s.online).map(s => [songKey(s), s]))   // si ya la tienes, la tuya
  const found = net ? (await (netP || withTimeout(netRadioOf(seed), 15000).catch(() => []))).map(s => mine.get(songKey(s)) || s) : []
  // de internet en su orden (primero lo más parecido) y una tuya cada cuatro
  const out = [], rest = [...own]
  const add = s => { if (s && usable(s)) { has.add(songKey(s)); out.push(s) } }
  if (seed.online) found.forEach((s, i) => { add(s); if (i % 4 === 3) add(rest.shift()) })
  rest.forEach(add)
  found.forEach(add)
  // Sin red y sin parecidas: lo tuyo, primero lo que más oyes
  if (!out.length) allSongs.filter(usable).map(s => [s, (1 + affinity(s)) * Math.random()]).sort((a, b) => b[1] - a[1]).forEach(([s]) => add(s))
  // lo que acabas de oír, hasta el final
  const heard = new Set(recentPaths.slice(0, 15))
  return [...out.filter(s => !heard.has(s.path)), ...out.filter(s => heard.has(s.path))].slice(0, 50)
}
async function netRadioOf(seed) {
  const artist = splitArtists(seed.artist)[0] || ''
  const id = seed.online ? seed.id : (await api.netSearch(`${artist} ${cleanTitle(seed.title)}`))[0]?.id
  const list = id ? (await (api.netRadio || api.netRelated)(id).catch(() => [])).filter(isSongLike) : []
  // pocas: más del mismo artista
  if (list.length < 5 && artist) list.push(...(await api.netSearch(artist).catch(() => [])).filter(s => isSongLike(s) && splitArtists(s.artist).some(a => fold(a) === fold(artist))))
  return Online.dedupe(list, [], songKey)
}

// Hasta 50 canciones parecidas a `seed`, en orden barajado ponderado (radio y DJ)
async function similarSongs(seed, { quick = false } = {}) {
  const q = lookupOf(seed)
  let sim = null
  if (lfm.ready && q) {
    try {
      if (!(q.key in lfm.tracks)) {
        // (quick: la cola de géneros puede tardar minutos en el celular; la música no espera tanto)
        const r = await (quick ? withTimeout(api.lastfmTags(q), 4000).catch(() => null) : api.lastfmTags(q))
        if (r) { lfm.tracks[q.key] = r.track; lfm.artists[q.akey] = r.artist; applyTags(seed) }
      }
      sim = await (quick ? withTimeout(api.lastfmSimilar(q), 6000) : api.lastfmSimilar(q))
    } catch {}
  }

  const score = new Map()
  const add = (s, v) => { if (s !== seed) score.set(s, (score.get(s) || 0) + v) }

  // 1) Lo que Last.fm dice que escucha la gente junto con esta canción
  if (sim) {
    for (const [a, t, m] of sim.tracks)
      for (const s of songsByKey.get(trackKey(a, t)) || []) add(s, 1 + m)
    const simArtists = new Map(sim.artists.map(([a, m]) => [normKey(a), m]))
    for (const s of allSongs) { const m = simArtists.get(s.lfmAkey); if (m) add(s, 0.4 * m) }
  }
  // 2) Canciones con etiquetas parecidas (mismo género / mood)
  if (seed.tagVec?.size) {
    for (const s of allSongs) {
      if (!s.tagVec?.size) continue
      const c = cosine(seed.tagVec, s.tagVec)
      if (c > 0.3) add(s, 0.8 * c)
    }
  }
  // 3) Canciones que SUENAN parecido (huella del análisis de audio). Se resta la
  // media de la biblioteca para que cuente lo que distingue a cada canción.
  const seedVec = audioFeat.get(seed.path)?.vec
  if (seedVec) {
    const vecs = allSongs.map(s => audioFeat.get(s.path)?.vec)
    const mean = new Float32Array(seedVec.length)
    let n = 0
    for (const v of vecs) if (v) { n++; for (let i = 0; i < v.length; i++) mean[i] += v[i] }
    for (let i = 0; i < mean.length; i++) mean[i] /= n
    const center = v => {
      const c = new Float32Array(v.length)
      let norm = 0
      for (let i = 0; i < v.length; i++) { c[i] = v[i] - mean[i]; norm += c[i] * c[i] }
      norm = Math.sqrt(norm) || 1
      for (let i = 0; i < v.length; i++) c[i] /= norm
      return c
    }
    const cs = center(seedVec)
    allSongs.forEach((s, k) => {
      if (!vecs[k] || s === seed) return
      const cv = center(vecs[k])
      let c = 0
      for (let i = 0; i < cs.length; i++) c += cs[i] * cv[i]
      if (c > 0.3) add(s, 3 * (c - 0.3))
    })
  }
  // 4) Un poco del mismo artista
  for (const s of allSongs) if (s.lfmAkey && s.lfmAkey === seed.lfmAkey) add(s, 0.3)

  let picks = [...score].sort((a, b) => b[1] - a[1]).slice(0, 80)
  if (picks.length < 10) {
    const ak = albumKey(seed)
    for (const s of allSongs) if (albumKey(s) === ak || s.artist === seed.artist) add(s, 0.1)
    picks = [...score].sort((a, b) => b[1] - a[1]).slice(0, 80)
  }
  // Barajado ponderado: lo más parecido tiende a salir antes, pero cada radio es distinta
  return picks.map(([s, v]) => [s, Math.pow(Math.random(), 1 / v)])
    .sort((a, b) => b[1] - a[1]).slice(0, 50).map(([s]) => s)
}

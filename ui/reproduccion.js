// Reproducción, audio de internet, video de fondo y controles. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Reproducción ──────────────────────────────────────────────────────────────
function playList(songs, idx, ctx) {
  if (!songs.length) return
  if (dj.on && ctx !== DJ_CTX) djStop()   // elegiste otra cosa: el DJ se retira
  playContext = ctx
  autoPicks.clear()
  filtered = [...songs]
  if (idx == null || idx < 0) idx = shuffle ? Math.floor(Math.random() * filtered.length) : 0
  currentIdx = idx
  if (shuffle) buildShuffleQueue()
  loadAndPlay(idx)
}

// Una canción dentro de toda tu biblioteca. Las de internet que sólo escuchaste (sin guardarlas) no
// están en ella: indexOf daba -1 y sonaba la primera de la biblioteca en su lugar. Ésas suenan solas
// y al terminar sigue la reproducción automática (como desde la búsqueda)
function playInLibrary(s) {
  const i = allSongs.indexOf(s)
  if (i >= 0) playList(allSongs, i, SONGS_CTX)
  else playList([s], 0, { key: 'song:' + s.path, title: s.title })
}

function playFromView(i) {
  const s = viewSongs[i]
  if (!s) return
  const ctx = { key: viewKey(view), title: viewTitle }
  if (s === currentSong && playContext?.key === ctx.key) { togglePlay(); return }
  // Desde la búsqueda sólo suena la canción elegida (los demás resultados no tienen
  // por qué parecerse); al terminar sigue la reproducción automática
  if (view.name === 'searchall') playList([s], 0, ctx)
  else playList(viewSongs, i, ctx)
}

function playCurrentView() {
  if (playContext?.key === viewKey(view) && currentSong) { togglePlay(); return }
  playList(viewSongs, null, { key: viewKey(view), title: viewTitle })
}

function loadAndPlay(idx) {
  if (idx < 0 || idx >= filtered.length) return
  if (!mixAuto) mixer.cancel()   // elegiste otra canción: la mezcla en curso se suelta
  currentIdx  = idx
  currentSong = filtered[idx]
  queued.delete(currentSong)
  // Sincronizar posición en cola barajada si shuffle está activo
  if (shuffle && shuffleQueue.length) {
    const pos = shuffleQueue.indexOf(idx)
    if (pos >= 0) shufflePos = pos
  }
  const song = currentSong
  addToRecents(song)
  updateNowPlaying(song)

  $('t-cur').textContent = '0:00'
  $('t-tot').textContent = fmtTime(song.duration)
  seekSlider.set(0)

  if (song.metaLoaded) {
    setCover(song.cover)
    buildLyrics(song.lyrics)
    if (!song.lyrics && !song.online) fetchLyricsFor(song)
  } else if (song.online) {
    // De internet: la carátula ya viene; la letra se pide a lrclib
    setCover(song.cover)
    buildLyrics('', { loading: true })
    api.netLyrics(song).then(lrc => {
      Object.assign(song, { lyrics: lrc || '', metaLoaded: lrc != null })
      if (song === currentSong) buildLyrics(lrc || '')
      if (!lrc) autoGenerateLyrics(song)
    }).catch(() => {})
  } else {
    setCover(null)
    buildLyrics('')
    // Directo (sin cola) para que la canción actual no espere a las miniaturas
    api.readMeta(song.path).then(meta => {
      Object.assign(song, meta, { metaLoaded: true })
      if (song !== currentSong) return
      updateNowPlaying(song)
      setCover(meta.cover)
      buildLyrics(meta.lyrics)
      if (!meta.lyrics) fetchLyricsFor(song)
      $('t-tot').textContent = fmtTime(getDur())
    }).catch(() => {})
  }

  scheduleRender()   // sólo si la lista está a la vista (forzar el layout aquí costaba ~250 ms)
  if (view.name === 'search') markSearchRows()
  markSidebar()
  renderRight()
  countedSong = null
  // Última canción de la lista: se prepara lo que sigue para que el cambio sea inmediato
  if (dj.on && playContext === DJ_CTX) { if (!upcoming(1).length) djPrepare((song.duration || 0) * 1000) }

  if (audioCtx.state === 'suspended') audioCtx.resume()
  netLoad++
  clearTimeout(netRetry?.timer)
  netRetry = null
  netPaused = null
  netLoading = false
  // Cambio suave: si algo suena (y no es la mezcla automática), se baja en ~0.15 s antes de
  // cortarla y la nueva entra subiendo (antes era un corte seco y la nueva arrancaba de golpe)
  if (!audio.paused && !mixAuto && !audio.ended) {
    const my = netLoad, g = gainNode.gain, now = audioCtx.currentTime
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.setTargetAtTime(0, now, 0.07)
    fadeInNext = true
    setTimeout(() => { if (my === netLoad && song === currentSong) startSong(song) }, 260)
    return
  }
  startSong(song)
}

// Al empezar a sonar tras un cambio suave, el volumen sube poco a poco (respeta si Nat está hablando)
let fadeInNext = false
audio.addEventListener('playing', () => {
  if (!fadeInNext) return
  fadeInNext = false
  const g = gainNode.gain, now = audioCtx.currentTime
  g.cancelScheduledValues(now); g.setValueAtTime(0, now)
  g.setTargetAtTime(musicLevel() * (dj.speaking ? 0.2 : 1), now, 0.18)
})

function startSong(song) {
  if (song.online) {
    // la anterior se calla ya: si no, seguía sonando (y contando, mezclándose o terminando) mientras
    // llegaba el enlace de la nueva
    audio.pause(); audio.removeAttribute('src'); audio.load()
    netSeenAdd(song)
    playOnline(song)
    return
  }
  audio.crossOrigin = null
  audio.src = toFileUrl(song.path)
  audio.play().catch(err => {
    // AbortError = se pidió otra canción antes de que ésta empezara (saltar rápido)
    if (err.name === 'AbortError' || song !== currentSong) return
    console.error('Error al reproducir:', song.path, err.message)
    $('bar-song-title').textContent  = '⚠ Error al reproducir'
    $('bar-song-artist').textContent = fileName(song.path)
  })
}

// ── Canciones de internet: el enlace del audio se pide al momento (YouTube lo cambia cada pocas
// horas). Si se cae la red, reintenta cada 3 s durante 30 s ("Reconectando…") y retoma donde iba; si
// no regresa, salta a la siguiente con aviso (nunca se queda callada ni trabada)
let netLoad = 0, netRetry = null, netStall = 0
let netLoading = false   // pidiendo el enlace o arrancando
let netSrc = ''        // lo que está puesto en el reproductor, si es de internet
let netPaused = null   // { path, at }: la pausaste mientras cargaba o se reconectaba (no vuelve sola; sigue al darle play)
function netHold() {
  const s = currentSong
  if (!s?.online || !(netRetry || !audio.currentSrc || !audio.getAttribute('src') || audio.error)) return
  netPaused = { path: s.path, at: audio.currentTime || netRetry?.at || 0 }
  clearTimeout(netRetry?.timer)
  netRetry = null
  netLoad++   // lo que venía en camino ya no se pone
  netLoading = false
  $('bar-song-artist').innerHTML = artistLinks(s.artist)
}
const NET_RETRY_MS = 30000   // el wifi tarda en reconectarse
async function playOnline(song, resumeAt = 0) {
  const my = ++netLoad
  netLoading = true
  $('bar-song-artist').textContent = netRetry ? 'Reconectando…' : 'Cargando de internet…'
  try {
    const r = await withTimeout(netStreamFor(song, !!resumeAt), 12000)   // un "conectado pero sin datos" cuenta como falla
    if (my !== netLoad || song !== currentSong) return
    audio.crossOrigin = r.url.startsWith('spotidown:') ? 'anonymous' : null   // escritorio: sin esto el motor de audio la deja muda
    audio.src = r.url
    netSrc = audio.src
    if (resumeAt) audio.currentTime = resumeAt
    await audio.play()
    netRetry = null
    if (song === currentSong) $('bar-song-artist').innerHTML = artistLinks(song.artist)
  } catch (e) {
    if (my !== netLoad || song !== currentSong || e?.name === 'AbortError') return
    netLoading = false
    netFailed(song, e)
  } finally { if (my === netLoad) netLoading = false }
}
// El enlace de la siguiente (si es de internet) se pide en cuanto empieza la actual: al darle
// "siguiente" ya está listo (antes tardaba ~2 s). YouTube lo cambia cada pocas horas: vale 1 h
const netStreamCache = new Map()   // id → { at, p }
// Ya bajada completa al teléfono (iPhone): de ahí, sin internet (window: así las pruebas la pueden cambiar)
function netLocalFor(id) { return api.netLocal ? api.netLocal(id).catch(() => null) : Promise.resolve(null) }
function netStreamFor(song, fresh = false) {
  const c = netStreamCache.get(song.id)
  if (!fresh && c && Date.now() - c.at < 3600000) return netLocalFor(song.id).then(url => url ? { url } : c.p)
  const p = api.netStream(song.id)
  netStreamCache.set(song.id, { at: Date.now(), p })
  p.catch(() => netStreamCache.delete(song.id))
  return p
}
function netPrefetchNext() {
  const ni = upcoming(1)[0], s = ni != null ? filtered[ni] : null
  if (s?.online && api.netStream) netStreamFor(s).catch(() => {})
}
audio.addEventListener('playing', netPrefetchNext)

// YouTube a veces bloquea la conexión ("confirma que no eres un bot"), por una VPN o porque desconfía de la red: no
// sirve reintentar. Se avisa (una vez cada 2 min) y se sigue con la siguiente canción descargada
const netBotBlock = e => /not a bot|LOGIN_REQUIRED|confirm (that )?you/i.test(String(e?.message || e || ''))
let netBlockNoticeAt = 0
function netBlocked(song, err) {
  netRetry = null
  const until = /en pausa hasta las (\d{1,2}:\d{2})/.exec(String(err?.message || err || ''))?.[1]
  // la siguiente que no sea de internet (así no se salta una por una todas las de internet)
  const next = upcoming(200).find(i => !filtered[i]?.online)
  if (Date.now() - netBlockNoticeAt > 120000) {
    netBlockNoticeAt = Date.now()
    const why = until ? `Lo dejo descansar hasta las ${until} para que se le pase.` : 'Pide confirmar que no eres un bot.'
    notify('YouTube bloqueó tu conexión', `${why} ${next != null ? 'Sigo con tus canciones descargadas.' : 'Intenta más tarde.'}`, 'err')
  }
  if (next != null) loadAndPlay(next)
  else { audio.pause(); if (song === currentSong) $('bar-song-artist').innerHTML = artistLinks(song.artist) }
}

// YouTube a veces sólo deja bajar el primer pedazo de la canción (~1 min). Se sabe a los pocos
// segundos de empezar (la app baja la canción completa mientras suena): en vez de quedarse callada
// donde se acaba, pasa a la siguiente justo ahí
let netCut = null, netCutCheckAt = 0, netCutNoticeAt = 0
async function netCutState(song) {
  if (!api.netState || !song?.online) return null
  const st = await api.netState(song.id).catch(() => null)
  return st?.cut && st.total ? st : null
}
// Por qué se cortó (reason de net-cache): rechazo del PO token o dirección caducada sin reemplazo
const NET_CUT_WHY = {
  rechazo:  'YouTube no aceptó la verificación de la app ni con una sesión nueva; sólo deja oír el principio.',
  caducada: 'El enlace de YouTube caducó y no se pudo sacar otro.',
}
// YouTube cambió algo: varias canciones de internet distintas fallan seguidas (3 en 10 min). En vez
// de intentarlas una por una, se avisa claro y por 15 min, al pasar de canción, se sigue con las
// descargadas (si tú eliges una de internet, sí se intenta). En cuanto una de internet pasa del
// minuto sin cortarse, todo vuelve a la normalidad
const NET_STREAK = 3, NET_STREAK_WINDOW = 10 * 60000, NET_REST = 15 * 60000
const netStreak = { songs: new Set(), at: 0, until: 0 }
const netDown = () => Date.now() < netStreak.until
function netStreakFail(song) {
  if (Date.now() - netStreak.at > NET_STREAK_WINDOW) netStreak.songs.clear()
  netStreak.at = Date.now()
  netStreak.songs.add(song.path)
  if (netStreak.songs.size < NET_STREAK || netDown()) return false
  netStreak.until = Date.now() + NET_REST
  const local = upcoming(200).some(i => !filtered[i]?.online)
  notify('YouTube está fallando', `${netStreak.songs.size} canciones de internet seguidas no cargaron o se cortaron: seguramente YouTube cambió algo. ` +
    (local ? 'Por 15 min sigo con tus canciones descargadas y luego lo vuelvo a intentar.' : 'Intenta en unos 15 min; tus canciones descargadas siguen funcionando.'), 'err')
  return true
}
function netStreakOk() { netStreak.songs.clear(); netStreak.until = 0 }
// Después de que una de internet falló: la siguiente, o con YouTube fallando la siguiente descargada
function nextAfterNetFail() {
  if (!netDown()) { nextSong(); return }
  const next = upcoming(200).find(i => !filtered[i]?.online)
  if (next != null) loadAndPlay(next)
  else audio.pause()
}

function netCutSkip(song, reason) {
  if (song !== currentSong) return
  netCut = null
  netRetry = null
  const streak = netStreakFail(song)
  if (!streak && !netDown() && Date.now() - netCutNoticeAt > 10 * 60000) {
    netCutNoticeAt = Date.now()
    notify('YouTube cortó la canción', `${NET_CUT_WHY[reason] || 'Desde tu conexión sólo deja oír el principio.'} Sigo con la siguiente.`, 'err')
  }
  nextAfterNetFail()
}
audio.addEventListener('timeupdate', async () => {
  const s = currentSong
  if (!s?.online) return
  if (netCut?.path === s.path) { if (audio.currentTime >= netCut.at) netCutSkip(s, netCut.reason); return }
  if (audio.currentTime > 60 && (netStreak.songs.size || netStreak.until)) netStreakOk()   // YouTube ya responde
  if (Date.now() - netCutCheckAt < 2000) return
  netCutCheckAt = Date.now()
  const st = await netCutState(s)
  if (!st || s !== currentSong) return
  const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : s.duration || 0
  // donde se acaba lo bajado, un poco antes para no cortar a media palabra
  if (dur) netCut = { path: s.path, at: Math.max(1, dur * st.have / st.total - 1.5), reason: st.reason }
})

function netFailed(song, err) {
  if (song !== currentSong) return
  // se cayó estando en pausa: se queda en pausa y al darle play se vuelve a pedir desde ahí
  if (netPaused?.path === song.path) return
  if (audio.paused && netSrc && audio.getAttribute('src') && !netRetry && audio.currentTime > 0) { netStreamCache.delete(song.id); netPaused = { path: song.path, at: audio.currentTime }; return }
  if (netBotBlock(err)) { netBlocked(song, err); return }
  // ya se sabe que YouTube la cortó: reintentar no sirve
  if (netCut?.path === song.path) { netCutSkip(song, netCut.reason); return }
  netStreamCache.delete(song.id)   // el enlace guardado pudo caducar: el reintento pide uno nuevo
  // primera falla: se anota dónde iba y desde cuándo; luego reintentos cada 3 s
  if (!netRetry || netRetry.path !== song.path) netRetry = { path: song.path, at: audio.currentTime || 0, since: Date.now() }
  if (Date.now() - netRetry.since < NET_RETRY_MS) {
    if (netRetry.timer) return   // ya hay un reintento en camino (la falla llegó por dos lados)
    const r = netRetry
    const go = () => { r.timer = 0; if (song === currentSong && netRetry === r) playOnline(song, audio.currentTime || r.at) }
    r.timer = setTimeout(go, 3000)
    // si ya está bajada completa en el teléfono, se cambia a ella luego luego (sin 3 s de silencio)
    netLocalFor(song.id).then(url => { if (url && r.timer && netRetry === r) { clearTimeout(r.timer); go() } })
    $('bar-song-artist').textContent = 'Reconectando…'
    return
  }
  netRetry = null
  if (!netStreakFail(song) && !netDown()) notify('No se pudo cargar', `${song.title}: ${netErrText(err || 'sin datos')}. Sigo con la siguiente.`, 'err')
  nextAfterNetFail()   // si era la última: sigue el siguiente bloque de Nat o la radio
}
// Se terminó de descargar mientras sonaba la de internet y la conexión se cayó: sigue con el archivo
function localTakesOver() {
  const s = currentSong
  if (!s || s.online || !netSrc || audio.src !== netSrc) return false
  const at = audio.currentTime || 0
  netSrc = ''
  startSong(s)
  audio.currentTime = at
  return true
}
audio.addEventListener('error', () => { if (localTakesOver()) return; if (currentSong?.online && /^(https?|spotidown):/.test(audio.src)) netFailed(currentSong) })
// Sin datos el audio se queda "esperando" sin marcar error: 12 s sin avanzar cuenta como falla
audio.addEventListener('waiting', () => {
  clearTimeout(netStall)
  const s = currentSong
  if (s?.online && netCut?.path === s.path && audio.currentTime >= netCut.at - 5) { netCutSkip(s); return }   // llegó al corte
  if (s && !s.online && netSrc && audio.src === netSrc) netStall = setTimeout(() => { if (s === currentSong && !audio.paused && audio.readyState < 3) localTakesOver() }, 4000)
  if (s?.online) netStall = setTimeout(() => { if (s === currentSong && !audio.paused && audio.readyState < 3) netFailed(s) }, 12000)
  // atorada y ya bajada en el teléfono: se sigue de ahí a los 2.5 s, sin esperar los 12
  if (s?.online && !audio.src.startsWith(location.origin)) setTimeout(() => {
    if (s !== currentSong || audio.paused || audio.readyState >= 3) return
    netLocalFor(s.id).then(url => { if (url && s === currentSong && audio.readyState < 3) { clearTimeout(netStall); playOnline(s, audio.currentTime) } })
  }, 2500)
})
audio.addEventListener('playing', () => clearTimeout(netStall))

function updateNowPlaying(song) {
  $('bar-song-title').textContent = song.title
  $('bar-song-artist').innerHTML  = artistLinks(song.artist)
  $('np-title').textContent       = song.title
  $('np-artist').innerHTML        = artistLinks(song.artist)
  $('lyr-title').textContent      = song.title
  $('lyr-artist').innerHTML       = artistLinks(song.artist)
  document.title = song.artist ? `${song.title} • ${song.artist}` : song.title
  updateLikeButtons()
  updateMediaSession()
  renderNpGenres()
  updateCanvas()
}

// Chips con los géneros de la canción actual (clic → abre el género)
function renderNpGenres() {
  const box = $('np-genres')
  box.innerHTML = (currentSong?.genres || [])
    .map(id => `<button class="g-chip" data-genre="${id}">${esc(GENRE_BY_ID.get(id).name)}</button>`).join('')
}

// ── Video de fondo (tipo Canvas de Spotify) ───────────────────────────────────
// El video oficial de YouTube sin sonido, en loop, encima de la carátula. Sin internet, sin
// video, o si el video no se deja incrustar, se queda la carátula. Sólo con el panel abierto.
const canvasBox = $('np-canvas')
const canvasState = { song: null, ids: [], i: 0, frame: null }
let canvasOn = load('canvasOn', true)
function canvasCmd(func, args = []) {
  canvasState.frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
}
function canvasClear() {
  canvasHide()
  canvasState.frame?.remove()
  canvasState.frame = null
}
// Loop corto como el Canvas de Spotify: del segundo CANVAS_AT, CANVAS_LEN segundos
const CANVAS_AT = 30, CANVAS_LEN = 9
function canvasMode(on) {
  canvasBox.classList.toggle('on', on)
  $('right-panel').classList.toggle('canvas-mode', on)
  canvasBtn()
}
function canvasShow() {
  // Se muestra un poquito después de que arranca (para que ya esté corriendo)
  clearTimeout(canvasState.showTimer)
  canvasState.showTimer = setTimeout(() => { if (canvasState.frame) canvasMode(true) }, 1500)
}
function canvasHide() { clearTimeout(canvasState.showTimer); canvasMode(false) }
// "Cambiar a video" / "Cambiar a carátula": sólo si la canción tiene video
function canvasBtn() {
  $('np-switch').hidden = !canvasState.ids.length
  $('np-switch-text').textContent = canvasState.userOff ? 'Cambiar a video' : 'Cambiar a carátula'
}
$('np-lyrics').addEventListener('click', () => navigate({ name: 'lyrics' }))
$('np-switch').addEventListener('click', () => {
  canvasState.userOff = !canvasState.userOff
  if (canvasState.userOff) canvasClear()
  else { canvasState.i = 0; canvasTry() }
  canvasBtn()
})

// Si en 20 s el video no arrancó (YouTube lo bloquea, p. ej. con VPN), se quita: el reproductor de
// YouTube seguía trabajando escondido y gastaba batería
let canvasGiveUp = 0
// Al volver a la app: si la canción cambió mientras estaba escondida, el video se carga ahora (escondido
// YouTube no lo arrancaba y se quedaba sin video hasta que salías y entrabas a la canción)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && canvasState.pendingTry) { canvasState.pendingTry = false; canvasTry(); return }
  if (!canvasState.frame) return
  // Teléfono: al bloquearlo o salir de la app el video se quita del todo (y vuelve al regresar). El reproductor de
  // YouTube también le dice al teléfono "esto suena", con su miniatura y cuadros del video: la pantalla de
  // bloqueo a veces le hacía caso a él y salían pedazos del video en vez de la carátula de tu canción
  if (document.hidden && MOBILE_UI) {
    canvasClear()
    canvasState.pendingTry = true
    updateMediaSession()   // y la pantalla de bloqueo vuelve a tener la de la app
    return
  }
  canvasState.tick = Date.now()
  canvasCmd(document.hidden ? 'pauseVideo' : 'playVideo')
})
// Vigilante: si el video dejó de avanzar (Android lo congela al salir de la app, o se atoró la red), se
// quita y vuelve la carátula, y se vuelve a cargar. Antes se quedaba el hueco en blanco: ni video ni
// carátula ("como si no existiera")
setInterval(() => {
  if (!canvasState.frame || document.hidden || !canvasBox.classList.contains('on')) return
  if (Date.now() - (canvasState.tick || 0) > 6000) { canvasState.stalls = (canvasState.stalls || 0) + 1; canvasHide(); if (canvasState.stalls <= 3) canvasTry() }
}, 2000)
function canvasTry() {
  canvasClear()
  clearTimeout(canvasGiveUp)
  if (document.hidden) { canvasState.pendingTry = true; return }
  // Si en 20 s no arrancó: se quita, pero los videos encontrados se guardan y se reintenta en un rato
  // (antes se borraban y ya no salía hasta volver a entrar a la canción)
  canvasGiveUp = setTimeout(() => {
    if (!canvasState.frame || canvasBox.classList.contains('on') || document.hidden) return
    const song = canvasState.song
    canvasClear()
    canvasState.retries = (canvasState.retries || 0) + 1
    if (canvasState.retries <= 2) setTimeout(() => { if (canvasState.song === song && !canvasState.frame && !canvasState.userOff) canvasTry() }, 30000)
  }, 20000)
  canvasState.tick = Date.now()
  const id = canvasState.ids[canvasState.i]
  if (!id) { canvasState.ids = []; canvasBtn(); return }   // ninguno se dejó poner
  const f = document.createElement('iframe')
  f.allow = 'autoplay; encrypted-media'
  // Un pedazo de CANVAS_LEN s desde CANVAS_AT, sin subtítulos (cc_load_policy=0)
  f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&iv_load_policy=3` +
    `&modestbranding=1&playsinline=1&rel=0&cc_load_policy=0&start=${CANVAS_AT}&end=${CANVAS_AT + CANVAS_LEN + 2}&enablejsapi=1`
  f.onload = () => f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*')
  canvasState.frame = f
  canvasBox.appendChild(f)
}
async function updateCanvas() {
  const song = currentSong
  if (!canvasOn || rightMode !== 'np' || !song || !navigator.onLine) {
    canvasState.song = null; canvasState.ids = []; canvasClear(); return
  }
  if (canvasState.song === song) return
  canvasState.song = song
  canvasState.ids = []
  canvasState.retries = canvasState.stalls = 0
  canvasState.pendingTry = false
  canvasClear()
  const ids = await api.ytVideos(splitArtists(song.artist)[0] || song.artist || '', cleanTitle(song.title), /en vivo|live/i.test(song.title))
  if (canvasState.song !== song || !ids?.length) return
  canvasState.ids = ids
  canvasState.i = 0
  canvasBtn()
  if (!canvasState.userOff) canvasTry()
}
window.addEventListener('message', e => {
  if (!canvasState.frame || e.source !== canvasState.frame.contentWindow) return
  let m
  try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data } catch { return }
  if (m.event === 'onError') { canvasState.i++; canvasTry(); return }   // no se deja incrustar: el siguiente
  if (m.event === 'onReady' || m.event === 'initialDelivery') {
    canvasCmd('unloadModule', ['captions'])   // sin subtítulos aunque el video los traiga
    canvasCmd('unloadModule', ['cc'])
  }
  // Antes de llegar al final se regresa al inicio del pedazo (al terminar, YouTube enseña
  // sugerencias y botones)
  const t = m.info?.currentTime
  if (typeof t === 'number' && t !== canvasState.lastT) { canvasState.lastT = t; canvasState.tick = Date.now() }   // (va avanzando)
  if (typeof t === 'number' && t >= CANVAS_AT + CANVAS_LEN) canvasCmd('seekTo', [CANVAS_AT, true])
  const st = m.event === 'onStateChange' ? m.info : m.info?.playerState
  if (st === 0) { canvasCmd('seekTo', [CANVAS_AT, true]); canvasCmd('playVideo') }
  if (st === 1) {
    if (!canvasBox.classList.contains('on')) canvasShow()
  }
})
window.addEventListener('offline', () => { canvasState.song = null; canvasClear() })
window.addEventListener('online', updateCanvas)

function setCover(src) {
  for (const id of ['bar-cover', 'np-cover', 'lyr-cover']) {
    const el = $(id)
    if (src) putImg(el, src)
    else { el.classList.add('ph'); el.innerHTML = svg(I.note) }
  }
  const lyr = $('view-lyrics')
  if (src) coverColor(src).then(c => {
    if (currentSong?.cover !== src) return
    lyr.style.backgroundColor = tone(c, 0.36)
    $('np-lyrics').style.backgroundColor = tone(c, 0.3)   // la tarjeta de la letra, del color de la portada
  })
  else lyr.style.backgroundColor = $('np-lyrics').style.backgroundColor = ''
  updateMediaSession()
}

function addToRecents(song) {
  recentPaths = [song.path, ...recentPaths.filter(p => p !== song.path)].slice(0, 30)
  save('recents', recentPaths)
}

function setPlayState(playing) {
  document.body.classList.toggle('is-playing', playing)
  $('icon-play').innerHTML = playing ? I.pause : I.play
  $('btn-play').title = playing ? 'Pausar' : 'Reproducir'
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
  updatePlayButtons()
}

function updatePlayButtons() {
  const active = !!playContext && playContext.key === viewKey(view) && !audio.paused
  $('col-play').innerHTML        = svg(active ? I.pause : I.play, 24)
  $('col-sticky-play').innerHTML = svg(active ? I.pause : I.play, 20)
  $('col-shuffle').classList.toggle('active', shuffle)
}

// ── Transport ─────────────────────────────────────────────────────────────────
function togglePlay() {
  if (!currentSong) {
    if (viewKind(view) === 'collection' && viewSongs.length) playCurrentView()
    else playList(allSongs, null, SONGS_CTX)
    return
  }
  if (audioCtx.state === 'suspended') audioCtx.resume()
  const s = currentSong
  // se quedó sin audio (falló la red o YouTube, o la pausaste cargando): se vuelve a pedir desde donde iba
  if (s.online && (netPaused?.path === s.path || ((audio.error || !audio.getAttribute('src')) && !netRetry && !netLoading))) {
    const at = netPaused?.path === s.path ? netPaused.at : audio.currentTime || 0
    netPaused = null
    playOnline(s, at)
  }
  else if (s.online && audio.paused && (netRetry || netLoading)) return   // ya está cargando: el toque no la cancela
  else if (audio.paused) audio.play().catch(() => {})
  else userPause()
}

function nextSong() {
  if (!filtered.length) return
  if (shuffle) {
    if (!shuffleQueue.length) buildShuffleQueue()
    const next = shufflePos + 1
    if (next >= shuffleQueue.length) {
      if (repeatMode !== 1) { autoplay(); return }
      buildShuffleQueue()
      if (shuffleQueue.length) { shufflePos = 0; loadAndPlay(shuffleQueue[0]) }
    } else {
      shufflePos = next
      loadAndPlay(shuffleQueue[next])
    }
  } else {
    const next = currentIdx + 1
    if (next < filtered.length) loadAndPlay(next)
    else if (repeatMode === 1) loadAndPlay(0)
    else autoplay()
  }
}

// ── Se acaba lo que pusiste (una canción de la búsqueda, un álbum, una lista) y la música sigue sola con
// algo parecido. Se busca mientras todavía suena: con el teléfono bloqueado, al quedarse en silencio el
// iPhone duerme la app y ya no alcanzaba a buscar nada
let autoJob = null, autoTriedAt = 0, autoLast = null, autoplaying = false, autoWaiting = false
const autoPicks = new Set()   // las que puso la app (para el título de la fila)
const sameSong = (a, b) => a === b || (!!a && !!b && songKey(a) === songKey(b))   // (al descargarla cambia el objeto)
// Invitado en "Escuchar con amigos": lo que sigue lo pone el anfitrión
const autoAllowed = () => !!currentSong && !dj.on && repeatMode !== 1 && jam.role !== 'guest'
function prepareNext() {
  const song = currentSong
  if (!autoAllowed() || upcoming(1).length) return Promise.resolve(false)
  if (autoJob && sameSong(autoJob.song, song)) return autoJob.p
  const job = autoJob = { song }
  autoTriedAt = Date.now()
  job.p = moreLike(song, filtered).then(list => {
    if (autoJob !== job || !sameSong(currentSong, song) || !autoAllowed() || upcoming(1).length || !list.length) return false
    const at = filtered.length
    filtered.push(...list)
    if (shuffle && shuffleQueue.length) list.forEach((_, k) => shuffleQueue.push(at + k))
    list.forEach(s => autoPicks.add(s))
    if (rightMode === 'queue') renderQueue()
    else if (rightMode === 'np') renderNpNext()
    netPrefetchNext()   // el enlace de la siguiente también queda listo
    return true
  }).catch(e => { console.error('seguir con parecidas', e); return false })
    .finally(() => { if (autoJob === job) autoJob = null })
  return job.p
}
// A los 3 s de empezar la última de la fila; si no se pudo (sin red), otra vez cada 20 s mientras suene
audio.addEventListener('timeupdate', () => {
  if (repeatMode !== 0 || audio.currentTime < 3 || autoJob || Date.now() - autoTriedAt < (sameSong(autoLast, currentSong) ? 20000 : 0)) return
  if (!autoAllowed() || upcoming(1).length) return
  autoLast = currentSong
  prepareNext()
})

async function autoplay() {
  if (dj.on) { djNextBlock(); return }
  if (autoplaying || !autoAllowed()) return
  autoplaying = true
  autoWaiting = false
  const from = currentSong
  try {
    if (!upcoming(1).length) setBg('radio', 'Buscando algo parecido…')
    for (let i = 0; i < 2 && !upcoming(1).length && sameSong(currentSong, from); i++) await prepareNext()
    if (!sameSong(currentSong, from)) return   // ya pusiste otra
    if (upcoming(1).length) nextSong()
    else if (audio.ended || audio.paused) {
      autoWaiting = true   // sigue sola en cuanto regrese el internet
      notify('No encontré con qué seguir', navigator.onLine ? 'Pon otra canción o intenta más tarde.' : 'No hay internet. Sigo en cuanto regrese.')
    }
  } finally {
    autoplaying = false
    setBg('radio', '')
  }
}
audio.addEventListener('play', () => { autoWaiting = false })
window.addEventListener('online', () => setTimeout(() => { if (autoWaiting && audio.paused) autoplay() }, 2000))

function prevSong() {
  if (!filtered.length) return
  mixer.cancel()
  if (audio.currentTime > 3) { audio.currentTime = 0; return }
  goPrev()
}
const hasPrev = () => shuffle && shuffleQueue.length ? shufflePos > 0 : currentIdx > 0 || repeatMode === 1
function goPrev() {
  if (shuffle && shuffleQueue.length) {
    const prev = shufflePos - 1
    if (prev >= 0) { shufflePos = prev; loadAndPlay(shuffleQueue[prev]) }
  } else {
    const prev = currentIdx - 1
    if (prev >= 0) loadAndPlay(prev)
    else if (repeatMode === 1) loadAndPlay(filtered.length - 1)
  }
}

function toggleShuffle() {
  shuffle = !shuffle
  $('btn-shuffle').classList.toggle('active', shuffle)
  if (shuffle) buildShuffleQueue()
  else { shuffleQueue = []; shufflePos = -1 }
  updatePlayButtons()
  renderRight()
}

function buildShuffleQueue() {
  const indices = filtered.map((_, i) => i)
  // Fisher-Yates
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]]
  }
  // Poner la canción actual al inicio de la cola barajada
  if (currentIdx >= 0) {
    const pos = indices.indexOf(currentIdx)
    if (pos > 0) { indices.splice(pos, 1); indices.unshift(currentIdx) }
    shufflePos = 0
  } else {
    shufflePos = -1
  }
  shuffleQueue = indices
}

function toggleRepeat() {
  repeatMode = (repeatMode + 1) % 3
  audio.loop = repeatMode === 2
  const b = $('btn-repeat')
  b.classList.toggle('active', repeatMode > 0)
  b.classList.toggle('one', repeatMode === 2)
  b.title = ['Activar repetición', 'Repetir una canción', 'Desactivar repetición'][repeatMode]
}

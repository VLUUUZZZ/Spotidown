// Panel derecho, fila, apagado automático y canciones de internet en tu biblioteca. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Panel derecho: Reproduciendo / Cola ───────────────────────────────────────
function upcoming(n) {
  const out = []
  if (shuffle && shuffleQueue.length) {
    for (let p = shufflePos + 1; p < shuffleQueue.length && out.length < n; p++) out.push(shuffleQueue[p])
  } else {
    for (let i = currentIdx + 1; i < filtered.length && out.length < n; i++) out.push(i)
  }
  return out
}

function miniRow(song, idx, isNow) {
  const li = document.createElement('li')
  li.className = 'mini-row' + (isNow ? ' now' : '')
  const th = document.createElement('div')
  th.className = 'mini-thumb'
  fillCover(th, [song], I.note)
  const tx = document.createElement('div')
  tx.className = 'mini-text'
  tx.innerHTML = `<div class="mini-title">${esc(song.title)}</div><div class="mini-sub">${artistLinks(song.artist)}</div>`
  li.append(th, tx)
  if (idx != null) li.addEventListener('click', () => loadAndPlay(idx))
  return li
}

// ── Fila: "Agregar a la fila" (después de las que ya agregaste) y reacomodar ─────
const queued = new Set()   // agregadas con "Agregar a la fila" que todavía no suenan
function addToQueue(song) {
  if (!currentSong) { playList([song], 0, null); return }
  if (shuffle && shuffleQueue.length) {
    filtered.push(song)
    let p = shufflePos + 1
    while (p < shuffleQueue.length && queued.has(filtered[shuffleQueue[p]])) p++
    shuffleQueue.splice(p, 0, filtered.length - 1)
  } else {
    let p = currentIdx + 1
    while (p < filtered.length && queued.has(filtered[p])) p++
    filtered.splice(p, 0, song)
  }
  queued.add(song)
  notify('Agregada a la fila', song.title, 'ok')
  if (rightMode === 'queue') renderQueue()
  else if (rightMode === 'np') renderNpNext()
}
// Mueve una canción de la fila: from/to son posiciones en lo que sigue (0 = la siguiente)
function moveUpcoming(from, to) {
  if (from === to) return
  if (shuffle && shuffleQueue.length) {
    const base = shufflePos + 1
    const [x] = shuffleQueue.splice(base + from, 1)
    shuffleQueue.splice(base + to, 0, x)
  } else {
    const base = currentIdx + 1
    const [x] = filtered.splice(base + from, 1)
    filtered.splice(base + to, 0, x)
  }
  if (rightMode === 'queue') renderQueue()
}

// ── Apagado automático: la música se pausa sola a los N minutos o al acabar la canción ──
let sleepTimer = null   // { until, t } | { endOfSong: true }
function setSleepTimer(min) {   // 0 = quitar, -1 = al terminar la canción
  clearTimeout(sleepTimer?.t)
  sleepTimer = !min ? null
    : min < 0 ? { endOfSong: true }
    : { until: Date.now() + min * 60000, t: setTimeout(() => { sleepTimer = null; userPause() }, min * 60000) }
  notify(!min ? 'Apagado automático desactivado'
    : min < 0 ? 'La música se apaga al terminar esta canción' : `La música se apaga en ${min} min`)
}
const sleepLabel = () => !sleepTimer ? '' : sleepTimer.endOfSong ? 'al terminar la canción'
  : `en ${Math.max(1, Math.round((sleepTimer.until - Date.now()) / 60000))} min`

function renderQueue() {
  const now = $('queue-now'), list = $('queue-list')
  now.innerHTML = ''
  list.innerHTML = ''
  if (currentSong) now.appendChild(miniRow(currentSong, null, true))
  const up = upcoming(50)
  $('queue-next-label').textContent = up.length
    ? autoPicks.has(filtered[up[0]]) ? 'A continuación: canciones parecidas'
    : `A continuación${playContext ? ' de: ' + playContext.title : ''}`
    : !currentSong ? 'La cola está vacía'
    : repeatMode === 1 ? 'Se repetirá la lista' : 'Después sonarán canciones parecidas'
  const frag = document.createDocumentFragment()
  up.forEach(i => frag.appendChild(miniRow(filtered[i], i)))
  list.appendChild(frag)
}

function renderNpNext() {
  const box = $('np-next')
  box.innerHTML = ''
  const i = upcoming(1)[0]
  $('np-next-card').hidden = i == null
  if (i != null) box.appendChild(miniRow(filtered[i], i))
}

function renderRight() {
  $('right-panel').hidden = !rightMode
  $('btn-np').classList.toggle('active', rightMode === 'np')
  $('btn-queue').classList.toggle('active', rightMode === 'queue')
  $('btn-dj').classList.toggle('active', rightMode === 'dj')
  $('rp-np').hidden    = rightMode !== 'np'
  $('rp-queue').hidden = rightMode !== 'queue'
  $('rp-dj').hidden    = rightMode !== 'dj'
  $('rp-title').textContent = rightMode === 'queue' ? 'Cola'
    : rightMode === 'dj' ? 'DJ Nat'
    : (playContext?.title || currentSong?.album || 'Reproduciendo')
  if (rightMode === 'queue') renderQueue()
  if (rightMode === 'np') renderNpNext()
  updateCanvas()
  if (rightMode === 'dj') renderDjPanel()
  // el panel cambia el ancho de la lista central
  scheduleRender()
}

function setRight(mode) {
  rightMode = rightMode === mode ? null : mode
  save('rightMode', rightMode)
  renderRight()
}

// ── Me gusta ──────────────────────────────────────────────────────────────────
// ── Canciones de internet en tu biblioteca (catálogo, sin descargar) ──
let netCat = { version: 1, songs: {} }, netCatLoaded = false
const netSongFromCatalog = (p, m) => ({ ...Online.toSong({ id: p.slice(Online.PREFIX.length), ...m, thumb: m.cover }), mtime: 0 })
// Las de internet que escuchaste (aunque no les des like) para que salgan en tu historial y tus
// estadísticas: se registran por su ruta, sin meterlas a tu biblioteca. Las últimas 500
let netSeen = load('netSeen', {})
function netSeenAdd(song) {
  if (!song?.online || netSeen[song.path]) return
  const { title, artist, album, duration, cover } = song
  netSeen[song.path] = { title, artist, album, duration, cover, at: Date.now() }
  const keys = Object.keys(netSeen)
  if (keys.length > 500) for (const k of keys.sort((a, b) => netSeen[a].at - netSeen[b].at).slice(0, keys.length - 500)) delete netSeen[k]
  save('netSeen', netSeen)
  if (!songByPath.has(song.path)) songByPath.set(song.path, song)
  // se le busca su género (para Tus géneros) unos segundos después, sin estorbar a la canción
  clearTimeout(netSeenTagTimer); netSeenTagTimer = setTimeout(() => tagLibrary(), 8000)
}
let netSeenTagTimer = null
function netKeep(song) {
  if (!song?.online || netCat.songs[song.path]) return
  netCat = Online.addToCatalog(netCat, song)
  api.netCatalogSave(netCat)
  if (!songByPath.has(song.path)) { allSongs.push(song); songByPath.set(song.path, song); groupsCache = null; refreshLibraryViews() }
}
function netForget(song) {
  if (!song?.online || !netCat.songs[song.path]) return
  netCat = Online.removeFromCatalog(netCat, song.path)
  api.netCatalogSave(netCat)
  allSongs = allSongs.filter(s => s !== song)
  songByPath.delete(song.path)
  groupsCache = null
  refreshLibraryViews()
}

// Descargar una de internet: el archivo queda en tu música (con letra y carátula) y likes, historial
// y fila pasan a él; si estaba sonando, sigue sonando sin cortarse
const netDownloading = new Map()   // ruta yt: → porcentaje
if (api.onNetProgress) api.onNetProgress(({ id, pct }) => {
  const p = Online.PREFIX + id
  if (!netDownloading.has(p)) return
  netDownloading.set(p, pct)
  for (const row of document.querySelectorAll(`.m-sr[data-path="${CSS.escape(p)}"]`)) {   // celular: el anillo avanza en su fila
    row._html = null
    row.querySelector('.m-sr-dl')?.replaceWith(Object.assign(document.createElement('span'), { className: 'dl-badge prog' }))
    row.querySelector('.dl-badge.prog')?.style.setProperty('--p', pct)
  }
  const li = document.querySelector(`#search-net li[data-path="${CSS.escape(p)}"]`)
  if (!li) return
  let ring = li.querySelector('.dl-badge')
  if (!ring) { li.querySelector('.mini-sub')?.insertAdjacentHTML('afterbegin', '<span class="dl-badge prog"></span>'); ring = li.querySelector('.dl-badge') }
  ring?.style.setProperty('--p', pct)
  li.querySelector('.srow-dl')?.remove()
})
async function netDownload(song, { quiet = false } = {}) {
  if (!song?.online || netDownloading.has(song.path)) return
  netDownloading.set(song.path, 0)
  if (!quiet) notify('Descargando…', song.title)
  let held = false
  try {
    const { path } = await api.netDownload(song)
    holdRefresh(); held = true
    for (let i = 0; i < 10 && !songByPath.has(path); i++) { await scanLibrary(); if (!songByPath.has(path)) await new Promise(r => setTimeout(r, 1000)) }
    const local = songByPath.get(path)
    if (!local) throw new Error('no apareció en tu música')
    // sus datos (título, artista, carátula, letra) por si se leyó el archivo antes de guardarlos
    Object.assign(local, await api.readMeta(path), { metaLoaded: true })
    groupsCache = null
    const out = Online.migratePath({ liked: [...likedPaths], listens, playLog, queue: [] }, song.path, path)
    likedPaths = new Set(out.liked); save('liked', [...likedPaths])
    listens = out.listens; saveListens()
    playLog = out.playLog; save('playLog', playLog)
    if (plays[song.path]) { plays[path] = plays[song.path]; delete plays[song.path]; save('plays', plays) }   // veces escuchada
    recentPaths = [...new Set(recentPaths.map(p => (p === song.path ? path : p)))]; save('recents', recentPaths)
    if (netSeen[song.path]) { delete netSeen[song.path]; save('netSeen', netSeen) }
    filtered = filtered.map(s => (s === song ? local : s))
    if (currentSong === song) { currentSong = local; updateNowPlaying(local) }   // sigue sonando el mismo audio
    netForget(song)
    if (!quiet) notify('Descargada', song.title, 'ok')
    return true
  } catch (e) {
    if (!quiet) notify('No se pudo descargar', `${song.title}: ${netErrText(e)}.`, 'err')
    if (netBotBlock(e)) throw e   // la descarga automática se detiene
  } finally {
    netDownloading.delete(song.path)
    if (held) releaseRefresh()
    if (viewKind(view) === 'search') refreshSearch()
  }
}

// Las de internet con like se descargan solas (con wifi, una a la vez, sin avisos): así suenan aunque
// después no haya internet o la red las bloquee. Se apaga en Ajustes
let netAutoOn = load('netAutoDl', true), netAutoRunning = false, netAutoRetry = 0, netAutoFails = 0
async function netAutoDownload() {
  if (!netAutoOn || netAutoRunning || !api.netDownload) return
  if (navigator.connection?.type === 'cellular') return   // con datos no: gasta tu plan
  netAutoRunning = true
  let done = 0, failed = 0, blocked = false
  try {
    for (const p of [...likedPaths].filter(p => p.startsWith(Online.PREFIX))) {
      const s = songByPath.get(p)
      if (!s?.online || !netAutoOn) continue
      if (await netDownload(s, { quiet: true })) done++
      else failed++
    }
  } catch { failed++; blocked = true }   // YouTube bloqueó la conexión (o está en pausa)
  finally {
    netAutoRunning = false
    // otra vez en 2 min; si YouTube pidió verificar, hasta que pase la pausa (30 min): insistir lo alarga
    // y si sigue fallando, cada vez más espaciado (2, 4, 8… hasta 60 min): cada 2 min gastaba pila y datos
    netAutoFails = failed && !done ? netAutoFails + 1 : 0
    if (failed) { clearTimeout(netAutoRetry); netAutoRetry = setTimeout(netAutoDownload, blocked ? 31 * 60000 : Math.min(60, 2 ** Math.max(1, netAutoFails)) * 60000) }
    if (done) notify(done === 1 ? 'Se descargó 1 canción que te gusta' : `Se descargaron ${done} canciones que te gustan`, '', 'ok')
  }
}
setTimeout(netAutoDownload, 20000)   // al abrir la app (ya con la biblioteca cargada)
window.addEventListener('online', () => setTimeout(netAutoDownload, 5000))

function toggleLike(song) {
  if (!song) return
  if (likedPaths.has(song.path)) likedPaths.delete(song.path)
  else { likedPaths.add(song.path); netKeep(song); if (song.online) setTimeout(netAutoDownload, 1500) }   // una de internet con like se queda en tu biblioteca (y se descarga sola)
  save('liked', [...likedPaths])
  updateLikeButtons()
  if (view.name === 'liked') openCollection(true)
  else renderList()
  const sub = document.querySelector('#lib-list li[data-key="liked:"] .lib-sub')
  if (sub) sub.textContent = `Playlist • ${nSongs(likedPaths.size)}`
}

function updateLikeButtons() {
  const on = !!currentSong && likedPaths.has(currentSong.path)
  for (const id of ['bar-like', 'np-like']) {
    const b = $(id)
    b.hidden = !currentSong
    b.classList.toggle('on', on)
    b.innerHTML = svg(on ? I.heartFill : I.heart, 18)
    b.title = on ? 'Quitar de Tus me gusta' : 'Guardar en Tus me gusta'
  }
  $('np-radio').hidden = !currentSong
}

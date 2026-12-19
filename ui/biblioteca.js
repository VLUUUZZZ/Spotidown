// Carga de la biblioteca y eventos de la interfaz. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Library ───────────────────────────────────────────────────────────────────
// Una lectura de la biblioteca a la vez (dos encimadas podían dejar la vieja al final y desaparecer
// una canción recién descargada)
let scanChain = Promise.resolve()
function scanLibrary() { return (scanChain = scanChain.then(scanLibraryNow, scanLibraryNow)) }
let libSig = null   // qué había la última vez: si no cambió nada, no se toca la pantalla
async function scanLibraryNow() {
  if (libSig == null) setStatus('Cargando biblioteca…')

  // Si no se pudo leer la carpeta se queda la música que ya se veía (antes desaparecía toda)
  let failed = false
  const [cache, files, cat] = await Promise.all([api.loadCache(),
    api.scanMusic().catch(e => { console.error('leer música', e); failed = true; return [] }), api.netCatalog ? api.netCatalog() : null])
  if (cat && !netCatLoaded) { netCat = cat; netCatLoaded = true }   // después, lo que está en memoria manda
  const sig = files.map(f => f.path + '@' + f.mtime).sort().join('\n') + '\n#' + Object.keys(netCat.songs).sort().join('\n')
  if (libSig != null && (failed || sig === libSig)) { setBg('lfm', bgStatus.lfm); return }
  // cache = { version: 1, songs: { path → { title, artist, album, duration, mtime } } }
  // files = [{ path, mtime }]

  const prevMap = songByPath
  const pathSet = new Set(files.map(f => f.path))

  // Remove deleted files from cache
  for (const p of Object.keys(cache.songs)) {
    if (!pathSet.has(p)) delete cache.songs[p]
  }

  // Build allSongs from cache instantly
  allSongs = files.map(({ path: p, mtime }) => {
    const prev = prevMap.get(p)
    if (prev && prev.mtime === mtime) return prev
    const cached = cache.songs[p]
    if (cached && cached.mtime === mtime) {
      return {
        path: p, mtime,
        title: cached.title, artist: cached.artist,
        album: cached.album, duration: cached.duration,
        cover: cached.cover || null, lyrics: ''   // (en el celular viene la carátula guardada)
      }
    }
    return {
      path: p, mtime,
      title: fileName(p).replace(/\.(mp3|m4a|flac|ogg|opus|wav|aac|webm)$/i, '').replace(/^\d+\s*[-–.]\s*/, ''),
      artist: '', album: '', duration: 0, cover: null, lyrics: ''
    }
  })
  // Las de internet que están en tu biblioteca (sin descargar)
  for (const [p, m] of Object.entries(netCat.songs)) allSongs.push(prevMap.get(p) || netSongFromCatalog(p, m))
  songByPath  = new Map(allSongs.map(s => [s.path, s]))
  for (const [p, m] of Object.entries(netSeen)) if (!songByPath.has(p)) songByPath.set(p, prevMap.get(p) || netSongFromCatalog(p, m))
  groupsCache = null

  // Only read new/modified MP3s, 8 at a time in parallel
  const uncached = files.filter(({ path: p, mtime }) => {
    const c = cache.songs[p]
    return !c || c.mtime !== mtime
  })

  const BATCH = 8
  // Llegaron pocas (una descarga): se pinta una sola vez, ya con su título y carátula
  if (libSig == null || !uncached.length || uncached.length > BATCH) refreshLibraryViews()
  setStatus(`${allSongs.length} canciones`)

  for (let i = 0; i < uncached.length; i += BATCH) {
    setStatus(`Leyendo metadatos… ${i}/${uncached.length}`)
    await Promise.all(
      uncached.slice(i, i + BATCH).map(async ({ path: p, mtime }) => {
        // una canción dañada (o que no contesta) se queda con el nombre de su archivo; antes detenía la lectura de todas
        const meta = await withTimeout(api.readMeta(p), 20000).catch(e => { console.error('no se pudo leer', p, e); return null })
        const song = songByPath.get(p)
        if (!meta) return
        if (!song) return
        const found = song.lyrics   // la que ya se encontró en lrclib no se pisa con la vacía del archivo
        Object.assign(song, meta, { mtime, metaLoaded: true })
        if (!meta.lyrics && found) song.lyrics = found
        cache.songs[p] = {
          title: meta.title, artist: meta.artist,
          album: meta.album, duration: meta.duration, mtime
        }
        if (song === currentSong) {
          updateNowPlaying(song)
          setCover(meta.cover)
          buildLyrics(meta.lyrics)
        }
      })
    )
    scheduleRender()
  }

  if (!failed) await api.saveCache(cache)
  libSig = failed ? '' : sig

  if (uncached.length) {
    groupsCache = null
    refreshLibraryViews()
  }
  setStatus(`${allSongs.length} canciones`)
  analyzeAudio(files)
  tagLibrary()
  prepareWelcome()
}

// Mientras se acomoda una descarga (leerla, pasarle likes, quitar la de internet) se espera y se pinta una vez
let refreshHold = 0, refreshPending = false
function holdRefresh() { refreshHold++ }
function releaseRefresh() {
  if (--refreshHold > 0 || !refreshPending) return
  refreshPending = false
  refreshLibraryViews()
}
function refreshLibraryViews() {
  if (refreshHold) { refreshPending = true; return }
  renderSidebar()
  const kind = viewKind(view)
  if (kind === 'home') buildHome()
  else if (kind === 'search') refreshSearch()
  else if (kind === 'browse') buildBrowse()
  else if (kind === 'collection') openCollection(true)
}

// "Explorar todo": tarjetas de géneros y moods (en el celular es la pestaña Buscar, mobile-ui.js)
function buildBrowse() {
  const gg = getGenreGroups()
  $('browse-cards').innerHTML = [...gg.genres, ...gg.moods].map(g =>
    `<button class="browse-card" data-genre="${esc(g.key)}" style="background:${rgb(g.color)}"><span>${esc(g.name)}</span><div></div></button>`).join('') ||
    '<p class="empty-msg">Tus géneros aparecen aquí cuando se clasifique tu música.</p>'
  const all = [...gg.genres, ...gg.moods]
  $('browse-cards').querySelectorAll('.browse-card div').forEach((el, i) => fillCover(el, all[i].songs, I.note))
}

// ── Eventos de la UI ──────────────────────────────────────────────────────────
$('btn-min').addEventListener('click',   () => api.winMinimize())
$('btn-max').addEventListener('click',   () => api.winMaximize())
$('btn-close').addEventListener('click', () => api.winClose())

$('btn-play').addEventListener('click',    togglePlay)
$('btn-prev').addEventListener('click',    () => userPrev())
$('btn-next').addEventListener('click',    () => userNext())
$('btn-shuffle').addEventListener('click', toggleShuffle)
$('btn-repeat').addEventListener('click',  toggleRepeat)
$('btn-mute').addEventListener('click',    () => {
  if (volume === 0) { volume = 0.5; muted = false }
  else muted = !muted
  applyVolume()
})

$('btn-np').addEventListener('click',      () => setRight('np'))
$('btn-queue').addEventListener('click',   () => setRight('queue'))
$('rp-close').addEventListener('click',    () => setRight(rightMode))
$('np-open-queue').addEventListener('click', () => setRight('queue'))
// La carátula abre la vista grande (carátula y letra en medio); otra vez, regresa
$('bar-cover').addEventListener('click',   () => { if (view.name === 'lyrics') goBack(); else navigate({ name: 'lyrics' }) })
$('bar-like').addEventListener('click',    () => toggleLike(currentSong))
$('np-like').addEventListener('click',     () => toggleLike(currentSong))

const openCurrentAlbum = () => { if (currentSong) navigate({ name: 'album', key: albumKey(currentSong) }) }
$('bar-song-title').addEventListener('click', openCurrentAlbum)
$('np-title').addEventListener('click',       openCurrentAlbum)
$('lyr-title').addEventListener('click',      openCurrentAlbum)

$('btn-lyrics').addEventListener('click', () => {
  if (view.name === 'lyrics') goBack()
  else navigate({ name: 'lyrics' })
})

$('btn-home').addEventListener('click', () => navigate({ name: 'home' }))
$('app-logo').addEventListener('click', () => navigate({ name: 'home' }))
$('btn-back').addEventListener('click', goBack)
$('btn-fwd').addEventListener('click',  goForward)

$('col-play').addEventListener('click',        playCurrentView)
$('col-sticky-play').addEventListener('click', playCurrentView)
// Aleatorio de la página: si no está sonando esta lista, la arranca en aleatorio (como Spotify);
// si ya está sonando, sólo prende o apaga el modo aleatorio
$('col-shuffle').addEventListener('click', () => {
  if (playContext?.key === viewKey(view) && currentSong) { toggleShuffle(); return }
  if (!shuffle) toggleShuffle()
  playList(viewSongs, null, { key: viewKey(view), title: viewTitle })
})

document.querySelectorAll('.sb-chips .chip').forEach(chip => {
  chip.addEventListener('click', () => {
    libFilter = libFilter === chip.dataset.filter ? 'all' : chip.dataset.filter
    save('libFilter', libFilter)
    renderSidebar()
  })
})

// Links a artista / álbum / género en cualquier parte de la UI
document.addEventListener('click', e => {
  const a = e.target.closest('[data-artist]')
  if (a) { e.stopPropagation(); navigate({ name: 'artist', key: a.dataset.artist }); return }
  const al = e.target.closest('[data-album]')
  if (al) { e.stopPropagation(); navigate({ name: 'album', key: al.dataset.album }); return }
  const ge = e.target.closest('[data-genre]')
  if (ge) { e.stopPropagation(); navigate({ name: 'genre', key: ge.dataset.genre }) }
}, true)

$('np-radio').innerHTML = svg(I.radio, 18)
$('np-radio').addEventListener('click', () => startRadio(currentSong))

// Para la versión de celular (mobile-ui.js), que no ve las variables de este archivo
window.sd = {
  // El color de fondo de la página sacado de una imagen (la foto del artista en el celular)
  heroFromImage: src => { const vk = viewKey(view); coverColor(src).then(col => { if (viewKey(view) === vk) setHeroColor(tone(col, 0.32)) }) },
  get currentSong() { return currentSong },
  get filtered() { return filtered }, get currentIdx() { return currentIdx },   // (la fila: la pastilla de "Siguiente" del celular)
  get playContext() { return playContext },
  get shuffle() { return shuffle },
  get lyricNow() { return curLyric >= 0 ? lyricLines[curLyric]?.text || '' : '' },
  get lyricLines() { return lyricLines },   // [{ time, text }] si la letra trae tiempos
  get lyricIdx() { return curLyric },
  get allSongs() { return allSongs },
  get sleepTimer() { return sleepTimer && sleepLabel() },
  openSongMenu: (...a) => openSongMenu(...a), addToQueue: s => addToQueue(s),
  moveUpcoming: (a, b) => moveUpcoming(a, b), setSleepTimer: m => setSleepTimer(m),
  openSleepMenu: () => openSleepMenu(), toggleShuffle: () => toggleShuffle(),
  get dj() { return { on: dj.on, ai: dj.ai, speaking: dj.speaking, thinking: dj.thinking, vibe: dj.vibe?.name || '' } },
  djStart: () => djStart(), djStop: () => djStop(), djSwitch: from => djSwitch(from), djAsk: t => djAsk(t),
  startOrb: () => startOrb(),
}

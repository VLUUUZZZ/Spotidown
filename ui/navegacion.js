// Navegación y Tu biblioteca (barra de la izquierda). Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Navegación ────────────────────────────────────────────────────────────────
function viewKey(v) { return `${v.name}:${v.key ?? v.q ?? ''}` }
function viewKind(v) { return ['home', 'lyrics', 'search', 'stats', 'history', 'browse'].includes(v.name) ? v.name : 'collection' }

function navigate(v) {
  if (viewKey(v) === viewKey(view)) return
  histBack.push(view)
  histFwd = []
  view = v
  renderView()
}

// Al cambiar de pestaña en el celular: "atrás" sólo recorre lo que abriste en esa pestaña (antes se
// mezclaban todas y te regresaba a páginas viejas de otras pestañas)
function resetNavHistory() {
  histBack = []
  histFwd = []
  $('btn-back').disabled = true
  $('btn-fwd').disabled = true
}

function goBack() {
  if (!histBack.length) return
  histFwd.push(view)
  view = histBack.pop()
  renderView()
}

function goForward() {
  if (!histFwd.length) return
  histBack.push(view)
  view = histFwd.pop()
  renderView()
}

function renderView() {
  const kind = viewKind(view)
  for (const k of ['home', 'search', 'collection', 'lyrics', 'stats', 'history', 'browse']) $('view-' + k).hidden = k !== kind
  $('btn-home').classList.toggle('active', kind === 'home')
  $('btn-lyrics').classList.toggle('active', kind === 'lyrics')
  if (kind === 'lyrics') queueMicrotask(startOrb)   // si Nat está hablando, su esfera se dibuja ahí
  $('btn-back').disabled = !histBack.length
  $('btn-fwd').disabled  = !histFwd.length
  if (view.q != null) {
    $('search').value = view.q
    $('search-clear').hidden = false
  } else if (kind !== 'lyrics') {
    $('search').value = ''
    $('search-clear').hidden = true
  }

  if (kind === 'home') buildHome()
  else if (kind === 'search') buildSearch()
  else if (kind === 'collection') openCollection()
  else if (kind === 'stats') buildStats()
  else if (kind === 'browse') buildBrowse()
  else if (kind === 'history') { historyShown = 60; buildHistory() }
  else { curLyric = -1; syncLyrics(heardTime(), true) }
  markSidebar()
}

// ── Sidebar: Tu biblioteca ────────────────────────────────────────────────────
// Son miles de filas: las primeras salen al instante y las demás se van armando en pedacitos
// (antes se armaban todas de golpe y la app tardaba segundos en mostrar el inicio)
let sidebarJob = 0
function renderSidebar() {
  document.querySelectorAll('.sb-chips .chip').forEach(c =>
    c.classList.toggle('active', c.dataset.filter === libFilter))

  const ul = $('lib-list')
  const keepTop = ul.scrollTop
  // las filas que siguen igual se reutilizan (con su imagen ya cargada)
  const before = new Map([...ul.children].filter(li => li.dataset.key).map(li => [li.dataset.key, li])), shown = ul.childElementCount
  ul.innerHTML = ''
  const rows = []
  const frag = { appendChild: li => rows.push(() => li) }

  const add = (...args) => rows.push(() => sidebarRow(...args))
  const sidebarRow = (key, nav, title, sub, fillThumb, round) => {
    const old = before.get(key)
    if (old && old.title === title && !old.querySelector('.ph')) {
      const el = old.querySelector('.lib-sub')
      if (el.textContent !== sub) el.textContent = sub
      return old
    }
    const li = document.createElement('li')
    li.dataset.key = key
    li.title = title
    const th = document.createElement('div')
    th.className = 'lib-thumb' + (round ? ' round' : '')
    // La imagen se carga hasta que la fila se ve
    th._lazy = () => fillThumb(th)
    lazyObs.observe(th)
    const tx = document.createElement('div')
    tx.className = 'lib-text'
    tx.innerHTML = `<div class="lib-name">${esc(title)}</div><div class="lib-sub">${esc(sub)}</div>`
    const spk = document.createElement('span')
    spk.className = 'lib-playing'
    spk.innerHTML = svg(I.volMid)
    li.append(th, tx, spk)
    li.addEventListener('click', () => navigate(nav))
    return li
  }

  if (libFilter === 'all') {
    add('liked:', { name: 'liked' }, 'Tus me gusta', `Playlist • ${nSongs(likedPaths.size)}`,
      th => { th.classList.add('tile-liked'); th.innerHTML = svg(I.heartFill) })
    add('songs:', { name: 'songs' }, 'Todas las canciones', `Playlist • ${nSongs(allSongs.length)}`,
      th => { th.classList.add('tile-songs'); th.innerHTML = svg(I.note) })
    add('history:', { name: 'history' }, 'Historial', 'Lo que escuchaste, por fecha',
      th => { th.classList.add('tile-history'); th.innerHTML = svg(I.history) })
  }

  sidebarGenreIds = ''
  if (libFilter === 'all' || libFilter === 'genre') {
    const gg = getGenreGroups()
    sidebarGenreIds = [...gg.genres, ...gg.moods].map(x => x.key).sort().join(',')
    for (const x of [...gg.genres, ...gg.moods])
      add(`genre:${x.key}`, { name: 'genre', key: x.key }, x.name, `${x.mood ? 'Mood' : 'Género'} • ${nSongs(x.songs.length)}`,
        th => fillMosaic(th, `genre:${x.key}`, x.songs, x.color))
    if (libFilter === 'genre' && !gg.genres.length) {
      const li = document.createElement('li')
      li.className = 'lib-cta'
      li.innerHTML = lfm.ready
        ? '<div class="lib-sub">Clasificando tu música… los géneros irán apareciendo aquí.</div>'
        : '<div class="lib-name">Ordena tu música por género</div><div class="lib-sub">Conecta Last.fm para empezar →</div>'
      if (!lfm.ready) li.addEventListener('click', openSettings)
      frag.appendChild(li)
    }
  }

  const g = getGroups()
  // Carpetas (como playlists): en "Todo" van antes de los artistas
  if (libFilter === 'all' || libFilter === 'folder')
    g.folderList.forEach(f => add(`folder:${f.key}`, { name: 'folder', key: f.key }, f.name, `Carpeta • ${nSongs(f.songs.length)}`,
      th => fillMosaic(th, `folder:${f.key}`, f.songs, [70, 70, 70])))
  if (libFilter === 'all' || libFilter === 'artist')
    g.artistList.forEach(a => add(`artist:${a.key}`, { name: 'artist', key: a.key }, a.name, 'Artista',
      th => fillCover(th, a.songs, I.person), true))
  if (libFilter === 'all' || libFilter === 'album')
    g.albumList.forEach(a => add(`album:${a.key}`, { name: 'album', key: a.key }, a.name, `Álbum • ${a.artist || 'Varios artistas'}`,
      th => fillCover(th, a.songs, I.disc)))

  const job = ++sidebarJob
  const put = (from, to) => {
    const f = document.createDocumentFragment()
    for (let i = from; i < Math.min(to, rows.length); i++) f.appendChild(rows[i]())
    ul.appendChild(f)
    markSidebar()
  }
  const first = Math.max(60, shown)
  put(0, first)
  ul.scrollTop = keepTop
  const more = from => {
    if (job !== sidebarJob || from >= rows.length) return
    put(from, from + 150)
    setTimeout(() => more(from + 150), 16)
  }
  setTimeout(() => more(first), 300)
}

function markSidebar() {
  const vk = viewKey(view)
  document.querySelectorAll('#lib-list li').forEach(li => {
    li.classList.toggle('active', li.dataset.key === vk)
    li.classList.toggle('playing', !!playContext && li.dataset.key === playContext.key)
  })
}

function setStatus(t) { $('lib-status').textContent = t }
// Aviso: título corto, detalle opcional y tipo (ok, err, info). En escritorio sale como tarjeta
// arriba a la derecha (desk-ui.js); el celular sigue recibiendo el texto de siempre (sd-notify)
function notify(title, body = '', type = 'info') {
  const t = body ? `${title}. ${body}` : title
  setStatus(t)
  window.dispatchEvent(new CustomEvent('sd-notify', { detail: t }))
  window.dispatchEvent(new CustomEvent('sd-note', { detail: { title, body, type } }))
}
// Por qué falló algo de internet, dicho corto
function netErrText(e) {
  const m = String(e?.message || e || '')
  const until = /en pausa hasta las (\d{1,2}:\d{2})/.exec(m)
  if (until) return `YouTube está en pausa hasta las ${until[1]}`
  if (netBotBlock(m)) return 'YouTube pide confirmar que no eres un bot'
  if (/http 40[34]|http 410/.test(m)) return 'YouTube no dejó bajarla completa'
  if (/respuesta mala/.test(m)) return 'YouTube mandó pedazos que no cuadran'
  if (/cambió de tamaño/.test(m)) return 'El audio cambió a media descarga'
  if (/tardó|timeout|aborted/i.test(m)) return 'Tardó demasiado en contestar'
  if (/fetch failed|network|sin datos|ENOTFOUND|ECONN/i.test(m)) return 'Sin conexión a internet'
  if (/no apareció en tu música|no se supo dónde quedó/.test(m)) return 'Se bajó, pero la app no encontró el archivo'
  return m ? 'Falló: ' + m.slice(0, 120) : 'Algo falló con YouTube'   // el error tal cual, para saber qué pasó
}

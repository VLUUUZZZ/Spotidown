// Menú contextual, ajustes, atajos de teclado y arranque. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Menú contextual (clic derecho en una canción) ────────────────────────────
const ctxMenu = $('ctx-menu')

function openSongMenu(song, x, y) {
  const liked = likedPaths.has(song.path)
  const items = [
    ['like',  liked ? 'Quitar de Tus me gusta' : 'Agregar a Tus me gusta'],
    ['queue', 'Agregar a la fila'],
    ['share', 'Compartir'],
    ['dedica', 'Dedicar'],
    ...(jam.role === 'guest' ? [['jamreq', 'Pedírsela al anfitrión']] : [['jam', 'Escuchar con amigos']]),
    ...(song.online ? [netCat.songs[song.path] ? ['netdel', 'Quitar de tu biblioteca'] : ['netadd', 'Agregar a tu biblioteca']] : []),
    ...(song.online && api.netDownload ? [['netdl', netDownloading.has(song.path) ? `Descargando… ${netDownloading.get(song.path)}%` : 'Descargar']] : []),
    ['goqueue', 'Ir a la fila'],
    ...(splitArtists(song.artist).length ? [['artist', 'Ir al artista']] : []),
    ['album', 'Ir al álbum'],
    ['radio', 'Ir a radio de la canción'],
    ['sleep', 'Apagado automático' + (sleepTimer ? ' • ' + sleepLabel() : '')],
  ]
  const genres = (song.genres || []).map(id => GENRE_BY_ID.get(id).name).join(', ')
  ctxMenu.innerHTML = items.map(([k, t]) => `<button data-act="${k}">${esc(t)}</button>`).join('') +
    `<div class="ctx-info">${genres ? 'Géneros: ' + esc(genres) : (lfm.ready ? 'Sin género detectado' : 'Conecta Last.fm para ver géneros')}</div>`
  ctxMenu._song = song
  ctxMenu.hidden = false
  const r = ctxMenu.getBoundingClientRect()
  ctxMenu.style.left = Math.min(x, innerWidth - r.width - 8) + 'px'
  ctxMenu.style.top  = Math.min(y, innerHeight - r.height - 8) + 'px'
}

function closeMenu() { ctxMenu.hidden = true; ctxMenu._song = null }

// Opciones del apagado automático (en el mismo menú)
function openSleepMenu() {
  const opts = [[5, '5 minutos'], [10, '10 minutos'], [15, '15 minutos'], [30, '30 minutos'],
                [45, '45 minutos'], [60, '1 hora'], [-1, 'Al terminar la canción'],
                ...(sleepTimer ? [[0, 'Desactivar apagado automático']] : [])]
  ctxMenu.innerHTML = '<div class="ctx-info">Apagado automático' + (sleepTimer ? ' • ' + esc(sleepLabel()) : '') + '</div>' +
    opts.map(([m, t]) => `<button data-sleep="${m}">${t}</button>`).join('')
  ctxMenu._song = null
  ctxMenu.hidden = false
}
ctxMenu.addEventListener('click', e => {
  const b = e.target.closest('[data-sleep]')
  if (!b) return
  closeMenu()
  setSleepTimer(+b.dataset.sleep)
})

ctxMenu.addEventListener('click', e => {
  const b = e.target.closest('[data-act]')
  const s = ctxMenu._song
  if (!b || !s) return
  closeMenu()
  if (b.dataset.act === 'radio')  startRadio(s)
  if (b.dataset.act === 'queue')  addToQueue(s)
  if (b.dataset.act === 'share')  openShareSong(s)
  if (b.dataset.act === 'dedica') openDedicate(s)
  if (b.dataset.act === 'jam')    openJam()
  if (b.dataset.act === 'jamreq') jamRequest(s)
  if (b.dataset.act === 'netadd') netKeep(s)
  if (b.dataset.act === 'netdel') netForget(s)
  if (b.dataset.act === 'netdl')  netDownload(s)
  if (b.dataset.act === 'goqueue') { if (rightMode !== 'queue') setRight('queue') }
  if (b.dataset.act === 'sleep')  openSleepMenu()
  if (b.dataset.act === 'like')   toggleLike(s)
  if (b.dataset.act === 'artist') navigate({ name: 'artist', key: splitArtists(s.artist)[0].toLowerCase() })
  if (b.dataset.act === 'album')  navigate({ name: 'album', key: albumKey(s) })
})

vsList.addEventListener('contextmenu', e => {
  const li = e.target.closest('li.tr')
  if (!li) return
  e.preventDefault()
  selectedIdx = +li.dataset.idx
  renderList()
  openSongMenu(viewSongs[selectedIdx], e.clientX, e.clientY)
})
for (const id of ['bar-cover', 'np-cover', 'lyr-cover']) {
  $(id).addEventListener('contextmenu', e => {
    if (!currentSong) return
    e.preventDefault()
    openSongMenu(currentSong, e.clientX, e.clientY)
  })
}
document.addEventListener('mousedown', e => { if (!ctxMenu.hidden && !ctxMenu.contains(e.target)) closeMenu() })
// Recorrer la página cierra el menú, pero sólo si lo recorres tú (rueda, dedo, teclado): la letra avanza sola y se
// desplazaba a cada línea, y el menú de ⋮ se cerraba solito mientras sonaba la canción. En el teléfono el menú es una
// hoja que se cierra tocando afuera o deslizándola hacia abajo: ahí recorrer no la cierra
let userScrollAt = 0
for (const ev of ['wheel', 'touchmove', 'keydown']) document.addEventListener(ev, () => { userScrollAt = Date.now() }, { capture: true, passive: true })
document.addEventListener('scroll', e => {
  if (MOBILE_UI || ctxMenu.contains(e.target) || Date.now() - userScrollAt > 600) return
  closeMenu()
}, true)
window.addEventListener('blur', closeMenu)

// ── Ajustes: API key de Last.fm ───────────────────────────────────────────────
function openSettings() {
  $('settings').hidden = false
  $('lfm-msg').textContent = lfm.lastfm ? 'Last.fm ya está conectado. Pega otra key sólo si quieres cambiarla.'
    : lfm.ready ? (/claude/i.test(lfm.source) ? 'Sin key, los géneros salen de Claude y la radio de Deezer (gratis).' : `Sin key, los géneros salen de ${lfm.source} (gratis).`) : ''
  $('gem-msg').textContent = ''
  $('claude-msg').textContent = ''
  $('claude-msg').className = 'modal-msg'
  api.geminiStatus().then(s => {
    $('gem-msg').textContent = s.gemini ? 'Gemini ya está conectado. Pega otra key sólo si quieres cambiarla.' : ''
    $('claude-on').checked = !!s.claude
  })
  $('dj-name').value = userName
  $('dj-city').value = djCity
  $('canvas-on').checked = canvasOn
  $('mix-on').checked = mixOn
  $('net-save-row').hidden = !api.netStream
  $('net-save').checked = load('netQuality', 'normal') === 'ahorro'
  $('net-auto-row').hidden = !api.netDownload
  $('net-auto').checked = netAutoOn
  $('lfm-msg').className = $('gem-msg').className = 'modal-msg'
  $('lfm-key').value = $('gem-key').value = ''
  $('settings-adv').open = false
}
function closeSettings() { $('settings').hidden = true }

// Guarda nombre y bienvenida, y sólo las keys que se escribieron (cada una se comprueba antes)
async function saveSettings() {
  userName = $('dj-name').value.trim()
  if ($('dj-city').value.trim() !== djCity) {
    djCity = $('dj-city').value.trim()
    save('djCity', djCity)
    refreshWeather()
  }
  save('userName', userName)
  const lk = $('lfm-key').value.trim(), gk = $('gem-key').value.trim()
  if (!lk && !gk) { closeSettings(); return }
  $('lfm-save').disabled = true
  let ok = true
  for (const [key, msgId, set, after] of [
    [lk, 'lfm-msg', api.lastfmSetKey, () => tagLibrary()],
    [gk, 'gem-msg', api.geminiSetKey, () => { dj.ai = true; renderDjPanel() }],
  ]) {
    if (!key) continue
    const msg = $(msgId)
    msg.textContent = 'Comprobando…'
    msg.className = 'modal-msg'
    const r = await set(key)
    if (r.ok) { msg.textContent = '¡Conectado!'; after() }
    else { ok = false; msg.textContent = r.error; msg.className = 'modal-msg err'; $('settings-adv').open = true }
  }
  $('lfm-save').disabled = false
  if (ok) closeSettings()
}

$('btn-settings').addEventListener('click', openSettings)
$('net-save').addEventListener('change', e => save('netQuality', e.target.checked ? 'ahorro' : 'normal'))
$('net-auto').addEventListener('change', e => { netAutoOn = e.target.checked; save('netAutoDl', netAutoOn); if (netAutoOn) netAutoDownload() })
$('claude-on').addEventListener('change', async e => {
  const box = e.target, on = box.checked
  box.disabled = true
  $('claude-msg').className = 'modal-msg'
  $('claude-msg').textContent = on ? 'Conectando con Claude…' : ''
  const r = await api.claudeSetOn(on)
  box.disabled = false
  if (!r.ok) { box.checked = !on; $('claude-msg').className = 'modal-msg err'; $('claude-msg').textContent = r.error; return }
  $('claude-msg').textContent = on ? 'Claude ya es el cerebro del DJ.' : ''
  dj.ai = (await api.geminiStatus()).hasKey
  renderDjPanel()
})
$('mix-on').addEventListener('change', e => {
  mixOn = e.target.checked
  save('mixOn', mixOn)
  if (!mixOn) mixer.cancel()
})
$('canvas-on').addEventListener('change', e => {
  canvasOn = e.target.checked
  save('canvasOn', canvasOn)
  updateCanvas()
})
$('lfm-cancel').addEventListener('click', closeSettings)
$('lfm-save').addEventListener('click', saveSettings)
$('lfm-create').addEventListener('click', () => api.openExternal('https://www.last.fm/api/account/create'))
$('gem-create').addEventListener('click', () => api.openExternal('https://aistudio.google.com/apikey'))
for (const id of ['lfm-key', 'gem-key']) {
  $(id).addEventListener('keydown', e => {
    if (e.key === 'Enter') saveSettings()
    if (e.key === 'Escape') closeSettings()
  })
}
$('settings').addEventListener('mousedown', e => { if (e.target === $('settings')) closeSettings() })

// Los botones no se quedan con el foco: así la barra espaciadora no los "pulsa"
document.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault() })

// Botones laterales del mouse (atrás / adelante)
document.addEventListener('mouseup', e => {
  if (e.button === 3) goBack()
  if (e.button === 4) goForward()
})

// ── Búsqueda ──────────────────────────────────────────────────────────────────
let searchTimer = null

$('search').addEventListener('input', () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    const q = $('search').value.trim()
    $('search-clear').hidden = !q
    if (q) {
      if (view.name === 'search') { view = { name: 'search', q }; buildSearch() }
      else navigate({ name: 'search', q })
    } else if (view.name === 'search') {
      goBack()
    }
  }, 250)
})

$('search').addEventListener('keydown', e => {
  if (e.key === 'Enter' && view.name === 'search' && searchSongs.length) playSongAlone(searchSongs[0])
  if (e.key === 'Escape') e.target.blur()
})

$('search-clear').addEventListener('click', e => {
  e.preventDefault()
  $('search').value = ''
  $('search-clear').hidden = true
  if (view.name === 'search') goBack()
})

// ── Atajos de teclado ─────────────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  // con la ventana de la letra abierta los atajos no aplican (ahí se escribe); Escape la cierra
  if (!$('lyr-modal').hidden) { if (e.key === 'Escape') closeLyricsEditor(); return }
  if (e.ctrlKey && (e.key === 'f' || e.key === 'l' || e.key === 'k')) {
    e.preventDefault()
    $('search').focus()
    $('search').select()
    return
  }
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
  if (e.key === 'Escape' && !ctxMenu.hidden) { closeMenu(); return }
  if (e.key === 'Escape' && !$('settings').hidden) { closeSettings(); return }

  if (e.code === 'Space') { e.preventDefault(); togglePlay() }
  else if (e.ctrlKey && e.key === 'ArrowRight') nextSong()
  else if (e.ctrlKey && e.key === 'ArrowLeft')  userPrev()
  else if (e.ctrlKey && e.key === 'ArrowUp')    { e.preventDefault(); setVolume(volume + 0.1) }
  else if (e.ctrlKey && e.key === 'ArrowDown')  { e.preventDefault(); setVolume(volume - 0.1) }
  else if (e.altKey && e.key === 'ArrowLeft')   goBack()
  else if (e.altKey && e.key === 'ArrowRight')  goForward()
  else if (e.key === 'Enter' && selectedIdx >= 0 && viewKind(view) === 'collection') playFromView(selectedIdx)
})

// ── Start ─────────────────────────────────────────────────────────────────────
setPlayState(false)
audioIdleCheck()
applyVolume()
updateLikeButtons()
setCover(null)
buildLyrics('')
renderRight()
renderView()

api.onLibraryChanged(() => {
  setStatus('Actualizando…')
  scanLibrary()
})
scanLibrary()

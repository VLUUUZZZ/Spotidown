// Lo que la versión de celular tenía en pantalla (mobile/src/mobile-ui.js) y faltaba en escritorio:
// "Explorar todo", avisos cortos, "Acerca del artista", foto en la página de artista, carátulas en HD y
// sugerencias para DJ Nat. Va después de ui/ (la interfaz) y usa sus funciones. El celular no carga este archivo.
;(() => {
  if (MOBILE_UI) return

  // ── Explorar todo: botón a la derecha del buscador ──
  const browseBtn = document.createElement('button')
  browseBtn.id = 'btn-browse'
  browseBtn.className = 'tb-browse'
  browseBtn.title = 'Explorar todo'
  browseBtn.innerHTML = svg('<path d="M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z"/>', 20)
  browseBtn.addEventListener('click', e => {
    e.preventDefault()   // está dentro de la etiqueta del buscador: que no le dé el foco
    navigate({ name: 'browse' })
  })
  document.querySelector('.tb-search').append(browseBtn)

  // ── Avisos: tarjetas arriba a la derecha (ícono, título, detalle y una barrita de tiempo) ──
  const notes = document.createElement('div')
  notes.className = 'notes'
  notes.setAttribute('aria-live', 'polite')
  document.body.append(notes)
  const NOTE_ICON = {
    ok:   '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    err:  '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>',
    info: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  }
  const line = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`
  window.addEventListener('sd-note', e => {
    const { title, body, type } = e.detail
    const ms = type === 'err' ? 7000 : type === 'ok' ? 4500 : 3600
    const n = document.createElement('div')
    n.className = 'nt ' + (NOTE_ICON[type] ? type : 'info')
    n.setAttribute('role', type === 'err' ? 'alert' : 'status')
    n.innerHTML = `<span class="ni">${line(NOTE_ICON[type] || NOTE_ICON.info)}</span>` +
      `<div class="nb"><b>${esc(title)}</b>${body ? `<p>${esc(body)}</p>` : ''}</div>` +
      `<button class="nx" aria-label="Cerrar">${line('<path d="M6 6l12 12M18 6L6 18"/>')}</button><i class="nl"></i>`
    notes.prepend(n)
    while (notes.children.length > 4) notes.lastChild.remove()
    const bar = n.querySelector('.nl')
    bar.style.animationDuration = ms + 'ms'
    requestAnimationFrame(() => n.classList.add('on'))
    let left = ms, t0 = 0, tm = 0
    const close = () => { clearTimeout(tm); n.classList.remove('on'); n.classList.add('off'); setTimeout(() => n.remove(), 260) }
    const run = () => { t0 = Date.now(); tm = setTimeout(close, left); bar.style.animationPlayState = 'running' }
    n.addEventListener('mouseenter', () => { clearTimeout(tm); left -= Date.now() - t0; bar.style.animationPlayState = 'paused' })
    n.addEventListener('mouseleave', run)
    n.querySelector('.nx').addEventListener('click', close)
    run()
  })

  // ── "Acerca del artista" en Reproduciendo: foto, fans y cuántas canciones suyas tienes ──
  const card = document.createElement('div')
  card.className = 'np-artist-card'
  card.hidden = true
  $('np-next-card').after(card)
  let shownFor = ''
  async function fillArtist() {
    const name = splitArtists(currentSong?.artist)[0] || ''
    if (name === shownFor) return
    shownFor = name
    card.hidden = true
    if (!name) return
    const info = await api.artistInfo(name).catch(() => null)
    if (shownFor !== name) return
    const mine = getGroups().artists.get(name.toLowerCase())?.songs.length || 0
    card.innerHTML = `<div class="np-artist-pic">${info?.picture ? `<img src="${esc(info.picture)}" alt="">` : svg(I.person, 64)}<span>Acerca del artista</span></div>
      <div class="np-artist-body"><b class="link" data-artist="${esc(name.toLowerCase())}">${esc(name)}</b>
      <span>${info?.fans ? info.fans.toLocaleString('es-MX') + ' fans en Deezer · ' : ''}${mine} ${mine === 1 ? 'canción' : 'canciones'} en tu biblioteca</span></div>`
    card.hidden = false
  }
  new MutationObserver(fillArtist).observe($('np-artist'), { childList: true, characterData: true, subtree: true })

  // ── Página de artista: su foto en lugar de la carátula de una canción ──
  const col = $('col-cover')
  async function artistPhoto() {
    if (!col.classList.contains('round') || col.querySelector('img[data-artist-pic]')) return
    const name = $('col-title').textContent
    if (!name || name === UNKNOWN_ARTIST) return
    const info = await api.artistInfo(name).catch(() => null)
    if (!info?.picture || $('col-title').textContent !== name || !col.classList.contains('round') || col.querySelector('img[data-artist-pic]')) return
    const img = new Image()
    img.alt = ''; img.draggable = false; img.crossOrigin = 'anonymous'; img.dataset.artistPic = '1'
    img.onload = () => {
      if ($('col-title').textContent !== name || !col.classList.contains('round')) return
      col.classList.remove('ph')
      col.replaceChildren(img)
      window.sd.heroFromImage(info.picture)
    }
    img.src = info.picture
  }

  // ── Carátulas en HD donde se ven grandes: se cambia cuando la grande ya cargó (sin parpadeo) ──
  async function swapHd(box, song) {
    const img = box.querySelector('img')
    if (!img || !song?.cover || img.dataset.hd || img.src !== song.cover) return
    img.dataset.hd = '1'
    const file = await api.hdCover(song).catch(() => null)
    if (!file || !box.contains(img)) return
    const pre = new Image()
    pre.onload = () => { if (box.contains(img)) img.src = pre.src }
    pre.src = toFileUrl(file)
  }
  new MutationObserver(() => swapHd($('np-cover'), currentSong)).observe($('np-cover'), { childList: true })
  new MutationObserver(() => swapHd($('lyr-cover'), currentSong)).observe($('lyr-cover'), { childList: true })
  new MutationObserver(() => {
    if (col.classList.contains('round')) { artistPhoto(); return }
    if (col.classList.contains('mosaic')) return   // playlist: cuatro portadas chicas
    const src = col.querySelector('img')?.src
    if (src) swapHd(col, colSongs.find(s => s.cover === src))
  }).observe(col, { childList: true })
  new MutationObserver(artistPhoto).observe($('col-title'), { childList: true, characterData: true, subtree: true })

  // ── DJ Nat: sugerencias armadas con tu música (géneros, moods y artistas que más tienes) ──
  const MOOD_PHRASE = { 'm-triste': 'tristes pa la noche', 'm-bailar': 'para bailar', 'm-peda': 'pa la peda',
    'm-romance': 'románticas', 'm-chill': 'tranquilas', 'm-energia': 'con energía', 'm-feliz': 'alegres' }
  const chips = document.createElement('div')
  chips.className = 'dj-chips'
  $('dj-ask').before(chips)
  function suggestions() {
    const gg = getGenreGroups(), out = []
    for (const g of gg.genres.slice(0, 6)) {
      const has = new Set(g.songs)
      const m = gg.moods.find(m => MOOD_PHRASE[m.key] && !out.some(o => o.includes(MOOD_PHRASE[m.key])) && m.songs.filter(s => has.has(s)).length >= 8)
      out.push(m ? `${g.name} ${MOOD_PHRASE[m.key]}` : `Puro ${g.name.toLowerCase()}`)
    }
    const artists = getGroups().artistList.filter(a => a.name !== UNKNOWN_ARTIST).sort((a, b) => b.songs.length - a.songs.length)
    for (const a of artists.slice(0, 3)) out.splice(1 + out.length % 3, 0, `Algo como ${a.name}`)
    // con poca música tuya también hay de dónde escoger (Nat lo busca en internet)
    for (const t of GENERAL) if (out.length < 8 && !out.some(o => fold(o) === fold(t))) out.push(t)
    return [SURPRISE, ...out.slice(0, 8)]
  }
  const SURPRISE = 'Sorpréndeme'
  const GENERAL = ['Corridos tumbados', 'Regional mexicano', 'Reggaetón', 'Cumbias pa bailar', 'Románticas',
    'Pa la peda', 'Tranquilas pa relajarme', 'Rock en español']
  function fillChips() {
    if ($('rp-dj').hidden || $('right-panel').hidden) return
    chips.innerHTML = suggestions().map(t => `<button class="chip">${esc(t)}</button>`).join('')
  }
  chips.addEventListener('click', e => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.textContent === SURPRISE) { if (!dj.thinking) dj.on ? djSwitch('Sorpréndeme') : djStart() }
    else djAsk(b.textContent)
  })
  for (const id of ['rp-dj', 'right-panel']) new MutationObserver(fillChips).observe($(id), { attributes: true, attributeFilter: ['hidden'] })
})()

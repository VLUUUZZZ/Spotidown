// Búsqueda (en tu música y en internet). Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Búsqueda ──────────────────────────────────────────────────────────────────
function searchMatches(q) {
  const f = fold(q)
  // Etiquetas de estilo (Last.fm) y géneros detectados: "electrocumbia" → Raymix.
  // Con menos de 3 letras casi cualquier etiqueta coincide, así que no se usan.
  const useTags = f.length >= 3
  const tagHit = tags => useTags && (tags || []).some(([n, c]) => c >= 20 && fold(n).includes(f))
  // Palabras con las que la gente pide un mood: "triste", "canciones tristes", "para la peda"…
  const words = f.split(/\s+/)
  const aliasHit = x => useTags && (x.alias || []).some(a => {
    const fa = fold(a)
    return fa === f || fa.startsWith(f) || (fa.length >= 4 && (words.includes(fa) || f.includes(fa + ' ') || f.endsWith(' ' + fa)))
  })
  const genreHit = s => useTags && (s.genres || []).some(id => {
    const g = GENRE_BY_ID.get(id)
    return fold(g.name).includes(f) || aliasHit(g)
  })
  const songTagHit = s => tagHit(lfm.tracks[s.lfmKey]) || tagHit(lfm.artists[s.lfmAkey]) || genreHit(s)

  const rank = s => {
    const t = fold(s.title)
    return t === f ? 0 : t.startsWith(f) ? 1 : t.includes(f) ? 2
         : fold(s.artist).includes(f) ? 3 : fold(s.album).includes(f) ? 4 : songTagHit(s) ? 5 : -1
  }
  const songs = allSongs.map(s => [s, rank(s)]).filter(([, r]) => r >= 0)
    .sort((a, b) => a[1] - b[1]).map(([s]) => s)

  const g = getGroups(), gg = getGenreGroups()
  const byName = list => list.filter(x => fold(x.name).includes(f))
    .sort((a, b) => fold(b.name).startsWith(f) - fold(a.name).startsWith(f) || b.songs.length - a.songs.length)
  const named = byName(g.artistList.filter(a => a.name !== 'Artista desconocido'))
  const tagged = g.artistList.filter(a => !named.includes(a) && tagHit(lfm.artists[normKey(a.name)]))
    .sort((a, b) => b.songs.length - a.songs.length)
  const direct = x => fold(x.name).includes(f) || aliasHit(x)
  const genres = [...gg.genres, ...gg.moods]
    .filter(x => direct(x) || (useTags && x.tags.some(t => fold(t).includes(f))))
    .sort((a, b) => direct(b) - direct(a) || b.songs.length - a.songs.length)
  const moodAlias = genres.find(aliasHit)
  // Playlist del estilo buscado: canciones cuya etiqueta coincide (sin contar el nombre)
  const tagSongs = allSongs.filter(s => tagHit(lfm.tracks[s.lfmKey]) || tagHit(lfm.artists[s.lfmAkey]))
  const exactTag = genres.find(x => x.tags.some(t => fold(t) === f))
  const style = tagSongs.length && !moodAlias && !genres.some(x => fold(x.name) === f) && {
    kind: 'tag', key: f, songs: tagSongs, tags: [],
    name: q.trim().replace(/^./, c => c.toUpperCase()),
    color: exactTag?.color || [90, 90, 90],
  }
  return {
    songs, style, moodAlias,
    genres: style ? [style, ...genres] : genres,
    nameSongs: songs.filter(s => rank(s) < 5).length,
    artists: [...named, ...tagged],
    namedArtists: named.length,
    albums:  byName(g.albumList),
  }
}

// El mejor resultado: lo que se llame así; si nada coincide por nombre, el artista
// cuyo estilo coincide (buscar "electrocumbia" pone a Raymix arriba)
function bestMatch(q, m) {
  const f = fold(q)
  const exact = list => list.find(x => fold(x.name) === f)
  const starts = list => list.find(x => fold(x.name).startsWith(f))
  const song = m.nameSongs ? { kind: 'song', song: m.songs[0] } : null
  // "electrocumbia" / "corridos tumbados" → playlist de ese estilo
  return exact(m.genres) || exact(m.artists.slice(0, m.namedArtists)) || m.moodAlias || m.style ||
         (song && fold(song.song.title).startsWith(f) && song) ||
         m.genres.find(x => fold(x.name).includes(f)) || starts(m.artists.slice(0, m.namedArtists)) ||
         song || m.albums[0] || m.artists[0] || m.genres[0] ||
         (m.songs[0] && { kind: 'song', song: m.songs[0] }) || null
}

const searchCtx = () => ({ key: viewKey(view), title: `Búsqueda "${view.q}"` })

function playSongAlone(s) {
  if (s === currentSong) { togglePlay(); return }
  playList([s], 0, searchCtx())
}

function makeBestCard(b) {
  const el = document.createElement('div')
  el.className = 'best-card'
  const img = document.createElement('div')
  img.className = 'best-img'
  let title, sub, play, open
  if (b.kind === 'song') {
    const s = b.song
    fillCover(img, [s], I.note)
    title = s.title
    sub = `<span class="best-pill">Canción</span> ${artistLinks(s.artist)}`
    play = () => playSongAlone(s)
    open = () => navigate({ name: 'album', key: albumKey(s) })
  } else if (b.kind === 'genre' || b.kind === 'tag') {
    fillMosaic(img, `${b.kind}:${b.key}`, b.songs, b.color)
    title = b.name
    sub = `<span class="best-pill">${b.kind === 'tag' ? 'Estilo' : b.mood ? 'Mood' : 'Género'}</span> ${nSongs(b.songs.length)}`
    play = () => playList(b.songs, null, groupCtx(b))
    open = () => navigate({ name: b.kind, key: b.key })
  } else {
    if (b.kind === 'artist') img.classList.add('round')
    fillCover(img, b.songs, b.kind === 'artist' ? I.person : I.disc)
    title = b.name
    sub = `<span class="best-pill">${b.kind === 'artist' ? 'Artista' : 'Álbum'}</span> ${nSongs(b.songs.length)}`
    play = () => playList(b.songs, null, groupCtx(b))
    open = () => navigate({ name: b.kind, key: b.key })
  }
  const t = document.createElement('div')
  t.className = 'best-title'
  t.textContent = title
  const st = document.createElement('div')
  st.className = 'best-sub'
  st.innerHTML = sub
  const btn = playButton('card-play')
  btn.addEventListener('click', e => { e.stopPropagation(); play() })
  el.append(img, t, st, btn)
  el.addEventListener('click', open)
  return el
}

// Circulito rojo con ✓ en las descargadas (para distinguirlas de las de internet); mientras se
// descarga, un anillo que se va llenando
function dlBadge(s) {
  if (!api.netSearch) return ''
  if (netDownloading.has(s.path)) return `<span class="dl-badge prog" style="--p:${netDownloading.get(s.path)}"></span>`
  return s.online ? '' : `<span class="dl-badge">${svg(I.check, 12)}</span>`
}

function searchRow(s) {
  const li = document.createElement('li')
  li.className = 'srow' + (s === currentSong ? ' playing' : '')
  li.dataset.path = s.path
  const th = document.createElement('div')
  th.className = 'srow-thumb'
  fillCover(th, [s], I.note)
  const ov = document.createElement('span')
  ov.className = 'srow-play'
  ov.innerHTML = svg(I.play, 16)
  th.appendChild(ov)
  const tx = document.createElement('div')
  tx.className = 'mini-text'
  tx.innerHTML = `<div class="mini-title">${esc(s.title)}</div><div class="mini-sub">${dlBadge(s)}${artistLinks(s.artist)}</div>`
  const end = document.createElement('div')
  end.className = 'srow-end'
  const liked = likedPaths.has(s.path)
  end.innerHTML = (s.online && api.netDownload && !netDownloading.has(s.path) ? `<button class="srow-dl" title="Descargar">${svg(I.download)}</button>` : '') +
                  `<button class="like-btn srow-like${liked ? ' on' : ''}" title="Me gusta">${svg(liked ? I.heartFill : I.heart)}</button>` +
                  `<span>${s.duration ? fmtTime(s.duration) : ''}</span>`
  li.append(th, tx, end)
  li._song = s
  return li
}

let searchSongs = []
// Cambió tu música (o terminó una descarga) con una búsqueda en pantalla: sólo se actualiza lo que cambió, sin
// buscar otra vez en internet ni borrar los resultados (antes la lista se vaciaba y volvía a salir)
function refreshSearch() {
  const q = view.q
  if (q == null) return
  if (MOBILE_UI) {
    if (!msr || msr.q !== q) { buildSearch(); return }
    msr.m = searchMatches(q)
    if (msr.netSongs) msr.netSongs = Online.dedupe(msr.netSongs, allSongs, songKey).map(s => songByPath.get(s.path) || s)
    mSearchRender()
    return
  }
  buildSearch(true)
  const rows = [...$('search-net').children], left = new Set(Online.dedupe(rows.map(li => li._song), allSongs, songKey))
  for (const li of rows) {
    if (!left.has(li._song)) li.remove()
    else if (li.querySelector('.dl-badge.prog') && !netDownloading.has(li._song.path)) li.replaceWith(searchRow(li._song))
  }
  if ($('search-net').childElementCount || $('search-net-msg').textContent) { $('search-songs-wrap').hidden = false; $('search-top').hidden = false }
}

function buildSearch(refresh = false) {
  const q = view.q
  const m = searchMatches(q)
  searchSongs = m.songs
  const best = bestMatch(q, m)
  const none = !best && !m.songs.length

  $('search-top').hidden = none
  const bestBox = $('search-best')
  bestBox.innerHTML = ''
  bestBox.closest('section').hidden = !best
  if (best) bestBox.appendChild(makeBestCard(best))

  searchLocalCount = m.songs.length
  $('search-songs-wrap').hidden = !m.songs.length
  $('search-all').hidden = m.songs.length <= 5
  $('search-all').textContent = `Mostrar todas (${m.songs.length})`
  const ul = $('search-songs')
  ul.innerHTML = ''
  m.songs.slice(0, 5).forEach(s => ul.appendChild(searchRow(s)))

  fillShelf('search-artists', m.artists.slice(0, 12))
  fillShelf('search-albums', m.albums.slice(0, 12))
  const gRow = $('search-genres')
  gRow.innerHTML = ''
  gRow.closest('.shelf').hidden = !m.genres.length
  m.genres.slice(0, 12).forEach(g => gRow.appendChild(makeGenreCard(g)))

  if (refresh) return
  $('search-albums').querySelectorAll('.card.net').forEach(c => c.remove())   // las de la búsqueda anterior
  $('search-empty').textContent = none ? `No se encontraron resultados para "${q}".` : ''
  $('search-scroll').scrollTop = 0
  if (MOBILE_UI) mSearchStart(q, m)
  searchNet(q)
}

// ── Buscar en internet (api.netSearch: internet.js en escritorio, InternetPlugin.java en el celular) ──
// Se busca 400 ms después de dejar de escribir; si llega una respuesta vieja se ignora
let netSeq = 0, netTimer = 0, searchLocalCount = 0
function searchNet(q) {
  const wrap = $('search-songs-wrap'), ul = $('search-net'), msg = $('search-net-msg')
  clearTimeout(netTimer)
  const my = ++netSeq
  ul.innerHTML = ''; msg.textContent = ''
  if (!api.netSearch || !q || q.trim().length < 2) return
  wrap.hidden = false
  $('search-top').hidden = false   // para que se vea "Buscando en internet…" aunque no tengas nada que coincida
  // "No se encontraron resultados" sólo revisa tu música: mientras busca en internet, no se muestra
  const localEmpty = $('search-empty').textContent
  if (!searchLocalCount) $('search-empty').textContent = ''
  if (!api.netOnline()) {
    if (MOBILE_UI && msr) { msr.netErr = 'Sin conexión: sólo se busca en tu música.'; mSearchRender(); return }
    ul.innerHTML = ''; msg.textContent = 'Sin conexión: sólo se busca en tu música.'; return
  }
  msg.textContent = 'Buscando en internet…'
  netTimer = setTimeout(async () => {
    try {
      const res = await api.netSearch(q.trim())
      if (my !== netSeq) return
      // las que ya tienes descargadas no se repiten; las de tu biblioteca de internet son las mismas
      // primero lo que de verdad buscaste (si con eso no queda nada, p. ej. por un error al escribir,
      // lo que dio YouTube tal cual)
      const ranked = Online.rankResults(res, q.trim())
      if (MOBILE_UI) {   // celular: la lista única como Spotify (mSearchRender)
        if (msr && msr.q === q.trim()) { msr.netSongs = Online.dedupe(ranked.length ? ranked : res, allSongs, songKey).slice(0, 30).map(s => songByPath.get(s.path) || s); mSearchRender() }
        searchNetAlbums(q.trim(), my)
        return
      }
      const list = Online.dedupe(ranked.length ? ranked : res, allSongs, songKey).slice(0, 10).map(s => songByPath.get(s.path) || s)
      ul.innerHTML = ''
      list.forEach(s => ul.appendChild(searchRow(s)))
      msg.textContent = ''
      wrap.hidden = !list.length && !searchLocalCount
      // "Canciones" vive dentro del bloque de arriba, que se escondía si no tenías nada que coincidiera
      // (buscar una canción que no tienes no mostraba nada aunque hubiera resultados de internet)
      if (list.length) $('search-top').hidden = false
      if (list.length >= 5) $('search-all').hidden = false   // "Mostrar todas" lleva también a las de internet
      searchNetAlbums(q.trim(), my)
      if (!list.length && !searchLocalCount) $('search-empty').textContent = localEmpty
    } catch (e) {
      if (my === netSeq && MOBILE_UI && msr) { msr.netErr = 'No se pudo buscar en internet. Intenta otra vez.'; mSearchRender(); return }
      if (my === netSeq) { ul.innerHTML = ''; msg.textContent = 'No se pudo buscar en internet. Intenta otra vez.'; if (!searchLocalCount) $('search-empty').textContent = localEmpty }
    }
  }, 400)
}
// Álbumes de internet en la fila de álbumes de Buscar (después de los tuyos)
async function searchNetAlbums(q, my) {
  if (!api.netAlbums) return
  try {
    const res = await api.netAlbums(q)
    if (my !== netSeq) return
    if (MOBILE_UI) { if (msr && msr.q === q) { msr.netAlbums = Online.rankResults(res, q).slice(0, 12); mSearchRender() } return }
    const row = $('search-albums')
    row.querySelectorAll('.card.net').forEach(c => c.remove())
    const mine = new Set([...row.querySelectorAll('.card-title')].map(t => fold(t.textContent)))
    const ranked = Online.rankResults(res, q).filter(a => !mine.has(fold(a.title))).slice(0, 12)
    for (const a of ranked) { const c = makeNetAlbumCard(a); c.classList.add('net'); row.appendChild(c) }
    if (ranked.length) { row.closest('.shelf').hidden = false; $('search-top').hidden = false }
  } catch {}
}

// ── Buscar en el celular, como Spotify: chips (Todo, Canciones, Álbumes, Artistas) y una sola lista:
// el artista primero (si buscaste uno), sus álbumes y las canciones (tuyas y de internet) ──
const MOBILE_UI = document.documentElement.classList.contains('mobile')
// Carátulas de internet que la red corta (pasa con las de Google en algunas redes): se vuelven a pedir
// por la app (/_net_, como el audio); si tampoco, se quita la imagen y queda el ícono
const NET_IMG = api.netImg || (MOBILE_UI ? u => location.origin + '/_net_?u=' + encodeURIComponent(u) : null)
if (NET_IMG) document.addEventListener('error', e => {
  const img = e.target
  // carátula de lo que suena que no cargó: se anota (cover-log) para revisarlo
  if (img?.tagName === 'IMG' && img.closest('#np-cover, #bar-cover')) try {
    const log = JSON.parse(localStorage.getItem('cover-log') || '[]')
    log.push({ at: Date.now(), title: currentSong?.title, src: String(img.src).slice(0, 200), err: 'img ' + (img.closest('[id]')?.id || '') })
    localStorage.setItem('cover-log', JSON.stringify(log.slice(-30)))
  } catch {}
  if (img?.tagName !== 'IMG' || !/^(https?|spotidown):\/\//.test(img.src)) return
  if (img.src.startsWith(location.origin) && !img.dataset.retry) return   // (de la app: sólo si ya era el reintento)
  if (img.dataset.retry) {
    if (img.parentElement?.classList.contains('m-sr-img')) { img.remove(); return }
    // tampoco por la app (la red se atoró un momento): se esconde la imagen rota y se vuelve a
    // intentar en 15 s, hasta 3 veces (antes se quedaba el ícono de imagen rota)
    const tries = +(img.dataset.tries || 0)
    img.style.visibility = 'hidden'
    if (tries < 3) setTimeout(() => {
      if (!img.isConnected) return
      img.dataset.tries = tries + 1
      delete img.dataset.retry
      img.style.visibility = ''
      img.src = img.dataset.orig
    }, 15000)
    return
  }
  img.dataset.retry = '1'
  img.dataset.orig = img.dataset.orig || img.src
  img.src = NET_IMG(img.dataset.orig)
}, true)
const DOTS = '<circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>'
let msr = null   // { q, m, netSongs, netAlbums, netErr, chip, items }
function mSearchStart(q, m) {
  if (!q || !q.trim()) { $('m-search')?.remove(); msr = null; return }
  msr = { q, m, netSongs: null, netAlbums: null, netErr: '', chip: msr?.q === q ? msr.chip : 'all' }
  mSearchRender()
}
function mSearchBox() {
  let box = $('m-search')
  if (!box) {
    box = document.createElement('div')
    box.id = 'm-search'
    box.innerHTML = '<div class="m-chips" id="m-search-chips"></div><ul class="m-sr-list" id="m-search-list"></ul><p class="m-sr-msg" id="m-search-msg"></p>'
    $('search-scroll').prepend(box)
    box.addEventListener('click', mSearchClick)
  }
  return box
}
// ¿Buscaste un artista? el tuyo que se llame así, o el que más sale en lo de internet
function mSearchArtist() {
  const fq = fold(msr.q)
  const local = msr.m.artists.find(a => fold(a.name) === fq) || msr.m.artists.find(a => fq.length >= 3 && fold(a.name).startsWith(fq))
  if (local) return { name: local.name, key: local.key }
  const count = new Map()
  for (const s of msr.netSongs || []) for (const a of splitArtists(s.artist)) if (fold(a).includes(fq) || fq.includes(fold(a))) count.set(a, (count.get(a) || 0) + 1)
  const best = [...count.entries()].sort((a, b) => b[1] - a[1])[0]
  return best && best[1] >= 2 ? { name: best[0], key: best[0].toLowerCase() } : null
}
function mSearchItems() {
  const artist = mSearchArtist()
  const albums = [...msr.m.albums.slice(0, 8).map(a => ({ t: 'album', a })), ...(msr.netAlbums || []).map(a => ({ t: 'netalbum', a }))]
  const songs = [...msr.m.songs.slice(0, 40), ...(msr.netSongs || [])].map(s => ({ t: 'song', s }))
  if (msr.chip === 'songs') return songs
  if (msr.chip === 'albums') return albums
  if (msr.chip === 'artists') {
    const seen = new Set(), out = []
    const add = (name, key) => { const k = fold(name); if (k && !seen.has(k)) { seen.add(k); out.push({ t: 'artist', name, key }) } }
    if (artist) add(artist.name, artist.key)
    msr.m.artists.forEach(a => add(a.name, a.key))
    for (const s of msr.netSongs || []) for (const a of splitArtists(s.artist)) add(a, a.toLowerCase())
    return out
  }
  return artist ? [{ t: 'artist', name: artist.name, key: artist.key }, ...albums.slice(0, 4), ...songs, ...albums.slice(4)]
                : [...songs, ...albums]
}
function mThumb(src, round) {
  return `<div class="m-sr-img${round ? ' round' : ''}">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : svg(round ? I.person : I.note)}</div>`
}
// Fila de canción (búsqueda y página de artista): ✓ rojo si la tienes, ⬇ si es de internet, y ⋮
function mSongRow(s, i, num) {
  const right = s.online
    ? (netDownloading.has(s.path) ? `<span class="dl-badge prog" style="--p:${netDownloading.get(s.path)}"></span>` : `<button class="m-sr-dl" title="Descargar">${svg(I.download)}</button>`)
    : `<span class="dl-badge">${svg(I.check, 12)}</span>`
  return `<li class="m-sr${s === currentSong ? ' playing' : ''}" data-i="${i}" data-path="${esc(s.path)}">${num != null ? `<span class="m-sr-num">${num}</span>` : ''}${mThumb(s.cover)}` +
    `<div class="m-sr-txt"><b>${esc(s.title)}</b><span>${num != null ? esc(s.album || s.artist || '') : 'Canción • ' + esc(s.artist || '')}</span></div>${right}` +
    `<button class="m-sr-more" title="Más">${svg(DOTS)}</button></li>`
}
function mSearchRow(it, i) {
  if (it.t === 'artist') return `<li class="m-sr" data-i="${i}">${mThumb(null, true)}<div class="m-sr-txt"><b>${esc(it.name)}</b><span>Artista</span></div><span class="m-sr-go">›</span></li>`
  if (it.t === 'album') return `<li class="m-sr" data-i="${i}">${mThumb(it.a.songs.find(x => x.cover)?.cover)}<div class="m-sr-txt"><b>${esc(it.a.name)}</b><span>Álbum • ${esc(it.a.artist || 'Varios artistas')}</span></div><span class="dl-badge">${svg(I.check, 12)}</span></li>`
  if (it.t === 'netalbum') return `<li class="m-sr" data-i="${i}">${mThumb(it.a.thumb)}<div class="m-sr-txt"><b>${esc(it.a.title)}</b><span>Álbum • ${esc(it.a.artist || '')}</span></div></li>`
  return mSongRow(it.s, i)
}
// foto del artista (Deezer) en las filas redondas
function mFillArtistPics(list, items) {
  items.forEach((it, i) => {
    if (it.t !== 'artist' || i > 40 || !api.artistInfo) return
    api.artistInfo(it.name).then(info => {
      const el = list.querySelector(`li[data-i="${i}"] .m-sr-img`)
      if (info?.picture && el && el.querySelector('img')?.getAttribute('src') !== info.picture) el.innerHTML = `<img src="${esc(info.picture)}" alt="">`
    }).catch(() => {})
  })
}
function mSearchRender() {
  if (!msr) return
  mSearchBox()
  const CH = [['all', 'Todo'], ['songs', 'Canciones'], ['albums', 'Álbumes'], ['artists', 'Artistas']]
  $('m-search-chips').innerHTML = CH.map(([k, l]) => `<button class="chip${k === msr.chip ? ' active' : ''}" data-chip="${k}">${l}</button>`).join('')
  const items = mSearchItems()
  msr.items = items
  const list = $('m-search-list')
  // las filas que no cambiaron se quedan (con su carátula ya cargada): sólo cambia su lugar
  const old = new Map()
  for (const li of list.children) if (li._html) old.set(li._html, li)
  const tpl = document.createElement('template')
  list.replaceChildren(...items.map((it, i) => {
    const html = mSearchRow(it, '')
    let li = old.get(html)
    old.delete(html)
    if (!li) { tpl.innerHTML = html; li = tpl.content.firstElementChild; li._html = html }
    li.dataset.i = i
    return li
  }))
  const waiting = api.netSearch && msr.netSongs == null && !msr.netErr
  $('m-search-msg').textContent = waiting ? 'Buscando en internet…' : msr.netErr || (items.length ? '' : `No se encontraron resultados para "${msr.q}".`)
  mFillArtistPics(list, items)
}
function mSearchClick(e) {
  const chip = e.target.closest('[data-chip]')
  if (chip) { msr.chip = chip.dataset.chip; mSearchRender(); return }
  const li = e.target.closest('.m-sr')
  if (!li) return
  const it = msr.items[+li.dataset.i]
  if (!it) return
  if (it.t === 'artist') return navigate({ name: 'artist', key: it.key })
  if (it.t === 'album') return navigate({ name: 'album', key: it.a.key })
  if (it.t === 'netalbum') return navigate({ name: 'netalbum', key: it.a.url, title: it.a.title, artist: it.a.artist, cover: it.a.thumb })
  if (e.target.closest('.m-sr-dl')) { netDownload(it.s); setTimeout(mSearchRender, 300); return }
  if (e.target.closest('.m-sr-more')) { const r = e.target.closest('.m-sr-more').getBoundingClientRect(); openSongMenu(it.s, r.left, r.bottom); return }
  playSongAlone(it.s)
  setTimeout(mSearchRender, 300)
}

$('search-net').addEventListener('click', e => {
  const li = e.target.closest('.srow')
  if (!li || e.target.closest('.link')) return
  if (e.target.closest('.srow-like')) { toggleLike(li._song); li.querySelector('.srow-like').classList.toggle('on', likedPaths.has(li._song.path)); return }
  if (e.target.closest('.srow-dl')) { netDownload(li._song); return }
  playSongAlone(li._song)
})
$('search-net').addEventListener('contextmenu', e => {
  const li = e.target.closest('.srow')
  if (!li) return
  e.preventDefault()
  openSongMenu(li._song, e.clientX, e.clientY)
})

function markSearchRows() {
  document.querySelectorAll('#search-songs .srow').forEach(li =>
    li.classList.toggle('playing', li._song === currentSong))
}

$('search-songs').addEventListener('click', e => {
  const li = e.target.closest('.srow')
  if (!li || e.target.closest('.link')) return
  if (e.target.closest('.srow-like')) { toggleLike(li._song); buildSearchRowsLikes(); return }
  playSongAlone(li._song)
})
$('search-songs').addEventListener('contextmenu', e => {
  const li = e.target.closest('.srow')
  if (!li) return
  e.preventDefault()
  openSongMenu(li._song, e.clientX, e.clientY)
})
$('search-all').addEventListener('click', () => navigate({ name: 'searchall', q: view.q }))

function buildSearchRowsLikes() {
  document.querySelectorAll('#search-songs .srow').forEach(li => {
    const on = likedPaths.has(li._song.path)
    const b = li.querySelector('.srow-like')
    b.classList.toggle('on', on)
    b.innerHTML = svg(on ? I.heartFill : I.heart)
  })
}

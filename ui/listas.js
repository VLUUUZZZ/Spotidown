// Listas de canciones, filtros, página del artista y scroll virtual. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Colección (lista de canciones con cabecera) ───────────────────────────────
function collectionFor(v) {
  const g = getGroups()
  switch (v.name) {
    case 'songs':
      return { type: 'Playlist', title: 'Todas las canciones', songs: allSongs, tile: 'tile-songs', icon: I.note, color: [150, 20, 30] }
    case 'liked':
      return { type: 'Playlist', title: 'Tus me gusta', songs: likedSongs(), tile: 'tile-liked', icon: I.heartFill, color: [80, 56, 160],
               empty: 'Las canciones que te gusten aparecerán aquí. Toca el ♥ en cualquier canción para guardarla.' }
    case 'artist': {
      const a = g.artists.get(v.key)
      if (a) return { type: 'Artista', title: a.name, songs: a.songs, round: true, icon: I.person }
      // de internet (no tienes nada suyo): su página con sus canciones de internet
      if (!api.netSearch) return null
      const known = [...songByPath.values()].find(s => s.online && splitArtists(s.artist).some(x => x.toLowerCase() === v.key))
      const name = known ? splitArtists(known.artist).find(x => x.toLowerCase() === v.key) : v.key.replace(/(^|\s)\S/g, ch => ch.toUpperCase())
      return { type: 'Artista', title: name, songs: [], round: true, icon: I.person, empty: 'Buscando sus canciones en internet…' }
    }
    case 'album': {
      const a = g.albums.get(v.key)
      return a && { type: 'Álbum', title: a.name, sub: a.artist, songs: a.songs, icon: I.disc }
    }
    case 'folder': {
      const f = g.folders.get(v.key)
      return f && { type: 'Carpeta', title: f.name, songs: f.songs, mosaic: `folder:${f.key}`, color: [70, 70, 70] }
    }
    case 'genre': {
      const x = getGenreGroups().map.get(v.key)
      return x && { type: x.mood ? 'Mood' : 'Género', title: x.name, songs: x.songs, mosaic: `genre:${x.key}`,
                    color: x.color, empty: 'Todavía no hay canciones clasificadas aquí.' }
    }
    case 'tag': {
      const st = searchMatches(v.key).style
      return st && { type: 'Estilo', title: st.name, songs: st.songs, mosaic: `tag:${st.key}`, color: st.color }
    }
    case 'mix': {
      const m = dailyMixes().find(x => x.key === v.key)
      return m && { type: 'Playlist', title: m.name, sub: m.artist, songs: m.songs, mosaic: `mix:${m.key}`, color: m.color }
    }
    case 'artistall': {
      const c = collectionFor({ ...v, name: 'artist' })
      return c && { ...c, type: 'Todas las canciones de' }
    }
    case 'netalbum':
      return { type: 'Álbum', title: v.title, sub: v.artist, songs: [], icon: I.disc, empty: 'Cargando el álbum…' }
    case 'searchall':
      return { type: 'Canciones que coinciden con', title: v.q, songs: searchMatches(v.q).songs, icon: I.search, color: [60, 60, 60],
               empty: `No se encontraron canciones para "${v.q}".` }
  }
}

function setHeroColor(css) {
  $('view-collection').style.setProperty('--hero', css)
}

// ── Filtros por estilo dentro de cada lista (como Spotify: "Sierreño", "Indie", "Lentos"…) ──
// Cada uno junta géneros de la app, etiquetas de Last.fm de la canción y lo que dijo el análisis
// de audio (estilos de Discogs y moods). No cambian los géneros ni los mixes: sólo filtran la lista.
const LATIN = ['salsa', 'cumbia', 'corridos', 'regional', 'reggaeton', 'trap-latino', 'bachata', 'merengue', 'vallenato', 'pop-latino', 'rock-es']
const CHIPS = [
  { id: 'latino',     name: 'Latino',        genres: LATIN },
  { id: 'corridos',   name: 'Corridos',      genres: ['corridos'] },
  { id: 'sierreno',   name: 'Sierreño',      tags: ['sierreno', 'sierreño', 'requinto', 'sierreño tumbado'] },
  { id: 'banda',      name: 'Banda',         tags: ['banda', 'banda sinaloense', 'tecnobanda'] },
  { id: 'norteno',    name: 'Norteño',       tags: ['norteno', 'norteño', 'nortena', 'norteña'], styles: ['Norteño'] },
  { id: 'cumbia',     name: 'Cumbia',        genres: ['cumbia'], styles: ['Cumbia'] },
  { id: 'reggaeton',  name: 'Reggaetón',     genres: ['reggaeton'] },
  { id: 'electropop', name: 'Electropop',    tags: ['electropop', 'synthpop', 'synth-pop', 'synth pop'], styles: ['Synth-pop', 'Dance-pop'] },
  { id: 'poprock',    name: 'Pop rock',      tags: ['pop rock', 'pop-rock'], styles: ['Pop Rock'] },
  { id: 'indie',      name: 'Indie',         tags: ['indie', 'indie pop', 'indie rock', 'bedroom pop', 'indie latino', 'dream pop'], styles: ['Indie Rock', 'Indie Pop', 'Dream Pop'] },
  { id: 'folk',       name: 'Folk',          tags: ['folk', 'indie folk', 'contemporary folk', 'acoustic'], styles: ['Folk', 'Folk Rock', 'Neofolk', 'Acoustic'] },
  { id: 'beats',      name: 'Beats',         tags: ['beats', 'lofi', 'lo-fi', 'instrumental hip-hop', 'instrumental hip hop', 'boom bap', 'chillhop'], styles: ['Instrumental', 'Lo-Fi', 'Boom Bap'] },
  { id: 'sofis',      name: 'Sofisticación', genres: ['jazz', 'rnb'], styles: ['Jazz---', 'Funk / Soul---', 'Bossa Nova'] },
  { id: 'chill',      name: 'Chill',         genres: ['m-chill'], moods: ['relaxing', 'chill'] },
  { id: 'serenidad',  name: 'Serenidad',     moods: ['meditative', 'calm', 'soft', 'deep'] },
  { id: 'lentos',     name: 'Lentos',        genres: ['balada'], moods: ['ballad', 'slow'], styles: ['Bolero', 'Ballad'] },
  { id: 'energetica', name: 'Energética',    genres: ['m-energia'], moods: ['energetic', 'upbeat'] },
]
let chipSets = null, chipSetsOf = null
function chipSongs(chip) {
  const gg = getGenreGroups()
  if (chipSetsOf !== gg) { chipSets = new Map(); chipSetsOf = gg }
  if (chipSets.has(chip.id)) return chipSets.get(chip.id)
  const set = new Set()
  for (const id of chip.genres || []) for (const s of gg.map.get(id)?.songs || []) set.add(s.path)
  for (const s of allSongs) {
    if (set.has(s.path)) continue
    if (chip.tags && s.tagVec && chip.tags.some(t => (s.tagVec.get(t) || 0) >= 0.1)) { set.add(s.path); continue }
    const af = audioFeat.get(s.path)
    if (!af) continue
    if (chip.styles && (af.styles || []).some(([k, v]) => v >= 0.15 && chip.styles.some(x => x.endsWith('---') ? k.startsWith(x) : k.endsWith('---' + x)))) { set.add(s.path); continue }
    if (chip.moods && (af.moods || []).some(([k, v]) => v >= 0.2 && chip.moods.includes(k))) set.add(s.path)
  }
  chipSets.set(chip.id, set)
  return set
}
// El DJ también los usa: los estilos "de sonido" pueden ser una vibra completa y los de ánimo
// (Chill, Lentos…) se combinan con un género, como los moods. Latino, Corridos, Cumbia y Reggaetón
// no, porque ya son géneros de la app.
const CHIP_AS_GENRE = new Set(['latino', 'corridos', 'cumbia', 'reggaeton'])
const CHIP_MOODLIKE = new Set(['chill', 'serenidad', 'lentos', 'energetica'])
const CHIP_COLOR = { sierreno: [140, 90, 50], banda: [200, 140, 30], norteno: [60, 110, 70], electropop: [160, 60, 200],
  poprock: [200, 70, 70], indie: [60, 130, 140], folk: [120, 110, 60], beats: [90, 90, 120], sofis: [150, 110, 70],
  chill: [60, 120, 170], serenidad: [90, 140, 160], lentos: [130, 60, 110], energetica: [220, 90, 30] }
let styleCache = null, styleCacheOf = null
function styleGroups() {
  const gg = getGenreGroups()
  if (styleCacheOf === gg && styleCache) return styleCache
  const list = CHIPS.filter(c => !CHIP_AS_GENRE.has(c.id)).map(c => {
    const set = chipSongs(c)
    return { key: 's-' + c.id, name: c.name, songs: allSongs.filter(x => set.has(x.path)), color: CHIP_COLOR[c.id] || [90, 90, 90],
      style: true, mood: CHIP_MOODLIKE.has(c.id), tags: c.tags || [], alias: [c.name] }
  })
  styleCache = { list, map: new Map(list.map(g => [g.key, g])) }
  styleCacheOf = gg
  return styleCache
}
// Un género, mood o estilo por su id (lo que manda la IA o lo que guarda una vibra)
const vibeGroup = id => getGenreGroups().map.get(id) || styleGroups().map.get(id)
// Género "de verdad" de una vibra (para no mezclar en un bloque rolas de otro género principal);
// los estilos no tienen: juntan canciones de varios géneros
const vibeGenre = key => { const g = key.split('+')[0]; return GENRE_BY_ID.has(g) ? g : null }

// Los que tienen al menos 2 canciones de la lista (y no son toda la lista), de más a menos
function chipsFor(songs) {
  if (songs.length < 6) return []
  return CHIPS.map(c => { const set = chipSongs(c); return { c, n: songs.filter(s => set.has(s.path)).length } })
    .filter(x => x.n >= 2 && x.n < songs.length).sort((a, b) => b.n - a.n).slice(0, 14).map(x => x.c)
}

// Lo que escribes en "Buscar en esta lista" y el filtro de estilo (se borran al abrir otra)
let colSongs = [], colFilter = '', colChip = null
function colFiltered() {
  const q = fold(colFilter).trim()
  const set = colChip ? chipSongs(colChip) : null
  if (!q && !set) return colSongs
  const words = q ? q.split(/\s+/) : []
  return colSongs.filter(s => {
    if (set && !set.has(s.path)) return false
    const t = fold(`${s.title} ${s.artist} ${s.album}`)
    return words.every(w => t.includes(w))
  })
}
function renderColChips() {
  const chips = chipsFor(colSongs)
  if (colChip && !chips.includes(colChip)) chips.unshift(colChip)
  $('col-chips').hidden = !chips.length
  $('col-chips').innerHTML = chips.map(c => `<button class="chip${c === colChip ? ' active' : ''}" data-chip="${c.id}">${esc(c.name)}</button>`).join('')
}
$('col-chips').addEventListener('click', e => {
  const b = e.target.closest('[data-chip]')
  if (!b) return
  const c = CHIPS.find(x => x.id === b.dataset.chip)
  colChip = colChip === c ? null : c
  viewSongs = colFiltered()
  selectedIdx = -1
  $('col-empty').textContent = viewSongs.length ? '' : noMatch()
  renderColChips()
  renderList()
  updatePlayButtons()
})
const noMatch = () => colFilter.trim() ? `Nada con "${colFilter.trim()}" aquí.` : 'Nada de ese estilo aquí.'
$('col-search').addEventListener('input', e => {
  colFilter = e.target.value
  viewSongs = colFiltered()
  selectedIdx = -1
  if (colSongs.length) $('col-empty').textContent = viewSongs.length ? '' : noMatch()
  renderList()
  updatePlayButtons()
})

// Artista y "Mostrar todas" de la búsqueda: además de las tuyas, las de internet que no tienes
// Se buscan una vez por artista o búsqueda y se agregan abajo
const UNKNOWN_ARTIST = 'Artista desconocido'   // no es nadie: no se busca en internet
const netExtra = new Map()   // viewKey → Song[] | 'cargando'
function withNetExtra(v, c) {
  if (!api.netSearch || !c || c.title === UNKNOWN_ARTIST || !['artist', 'artistall', 'searchall', 'netalbum'].includes(v.name)) return c
  const isArtist = v.name === 'artist' || v.name === 'artistall'
  const k = isArtist ? 'artist:' + v.key : viewKey(v), have = netExtra.get(k)
  if (Array.isArray(have)) {
    if (v.name === 'artist') return c   // (van en "Populares")
    return { ...c, songs: [...c.songs, ...have], empty: have.length ? c.empty : 'No encontré canciones en internet.' }
  }
  if (!have) {
    netExtra.set(k, 'cargando')
    const q = isArtist ? c.title : v.q
    const get = v.name === 'netalbum' ? api.netAlbum(v.key, v.title) : api.netSearch(q, isArtist ? 5 : 3)
    get.then(res => {
      // un álbum va completo y en su orden (las que ya tienes, con la tuya)
      if (v.name === 'netalbum') {
        const mine = new Map(allSongs.filter(s => !s.online).map(s => [songKey(s), s]))
        const list = res.map(s => mine.get(songKey(s)) || songByPath.get(s.path) || s)
        netExtra.set(k, list)
        if (viewKey(view) === viewKey(v)) openCollection(true)
        return
      }
      let list = Online.rankResults(res, q)
      if (isArtist) list = list.filter(s => splitArtists(s.artist).some(a => fold(a) === fold(c.title)))
      if (isArtist) netPopular.set(v.key, list)   // "Populares": en el orden de YouTube, también las que ya tienes
      list = Online.dedupe(list, allSongs, songKey).map(s => songByPath.get(s.path) || s)   // (dedupe también quita repetidas)
      netExtra.set(k, list)
      if (viewKey(view) === viewKey(v)) openCollection(true)
    }).catch(() => { netExtra.delete(k); if (viewKey(view) === viewKey(v)) $('col-empty').textContent = 'No se pudo buscar en internet.' })
  }
  return c
}

function openCollection(keepScroll = false) {
  const c = withNetExtra(view, collectionFor(view))
  if (!c) { view = { name: 'home' }; renderView(); return }
  const vk = viewKey(view)
  if (!keepScroll) { colFilter = ''; $('col-search').value = ''; colChip = null }
  colSongs = c.songs
  viewSongs = colFiltered()
  renderColChips()
  viewTitle = c.title
  if (!keepScroll) selectedIdx = -1

  $('col-type').textContent = c.type
  const t = $('col-title')
  t.textContent = c.title
  t.className = 'col-title' + (c.title.length > 28 ? ' long' : c.title.length > 14 ? ' mid' : '')
  $('col-sticky-title').textContent = c.title

  const total = c.songs.reduce((a, s) => a + (s.duration || 0), 0)
  $('col-meta').innerHTML =
    (c.sub ? `<b class="link" data-artist="${esc(c.sub.toLowerCase())}">${esc(c.sub)}</b> • ` : '') +
    nSongs(c.songs.length) + (total ? `, ${fmtLong(total)}` : '')

  const cv = $('col-cover')
  cv.className = 'col-cover' + (c.round ? ' round' : '')
  // en el teléfono todas van a todo lo ancho: las de ícono (Tus me gusta…) con su degradado y las demás con la portada
  $('view-collection').dataset.tile = c.tile || ''
  $('view-collection').dataset.hero = c.round ? 'round' : c.tile ? 'tile' : 'wide'
  cv.style.background = c.bg || ''
  // sólo se actualiza la página del artista: su foto ya está puesta
  const keepPhoto = keepScroll && c.round && cv._vk === vk && cv.querySelector('img')
  cv._vk = vk
  if (keepPhoto) { /* se queda */ } else if (c.mosaic) {
    fillMosaic(cv, c.mosaic, c.songs, c.color)
    setHeroColor(tone(c.color, 0.32))
    // (luego, el color que más tienen sus portadas: el fijo a veces no combinaba con ellas)
    const first = c.songs.find(s => s.cover)
    if (first) coverColor(first.cover).then(col => { if (viewKey(view) === vk) setHeroColor(tone(col, 0.32)) })
  } else if (c.tile) {
    lazyObs.unobserve(cv)
    cv.classList.add(c.tile)
    cv.innerHTML = svg(c.icon)
    setHeroColor(tone(c.color, 0.32))
  } else {
    setHeroColor(c.color ? tone(c.color, 0.25) : '#3a3a3a')
    fillCover(cv, c.songs, c.icon, src => coverColor(src).then(col => {
      if (viewKey(view) === vk) setHeroColor(tone(col, 0.32))
    }))
  }

  $('col-empty').textContent = c.songs.length ? (viewSongs.length ? '' : noMatch()) : (c.empty || 'No hay canciones aquí.')
  $('col-actions').hidden = !c.songs.length
  $('track-head').hidden  = !c.songs.length
  if (!keepScroll) colScroll.scrollTop = 0
  renderList()
  updateSticky()
  updatePlayButtons()
  if (api.netSearch) mArtistRender(view, c)
}

// ── Página del artista, como Spotify: Populares (5, con "Ver todas"), Discografía,
// tus canciones (la lista de siempre), Acerca del artista y "A los fans también les gusta" ──
const netArtistAlbums = new Map(), netSimilar = new Map(), netPopular = new Map()
function mArtistBoxes() {
  let top = $('m-artist'), bottom = $('m-artist-after')
  if (!top) {
    top = document.createElement('div'); top.id = 'm-artist'
    $('col-actions').after(top)
    bottom = document.createElement('div'); bottom.id = 'm-artist-after'
    $('song-list').after(bottom)
    top.addEventListener('click', mArtistClick)
    bottom.addEventListener('click', mArtistClick)
  }
  return [top, bottom]
}
let mArt = null   // { key, name, popular }
function mArtistRender(v, c) {
  const [top, bottom] = mArtistBoxes()
  const on = (v.name === 'artist' || v.name === 'artistall') && !!api.netSearch && c.title !== UNKNOWN_ARTIST
  top.hidden = bottom.hidden = !on
  // artista: sin los filtros ni el buscador de la lista; "Todas": la lista con el estilo nuevo
  $('col-scroll').classList.toggle('m-art', on)
  $('col-scroll').classList.toggle('m-all', on && v.name === 'artistall')
  if (!on) return
  if (v.name === 'artistall') return mArtistAll(v, c, top, bottom)
  const name = c.title, key = v.key, mine = c.songs.filter(s => !s.online)
  const net = netExtra.get('artist:' + key)
  const local = new Map(allSongs.filter(s => !s.online).map(s => [songKey(s), s]))
  const seenPop = new Set()
  const popular = (netPopular.get(key) || []).map(s => local.get(songKey(s)) || songByPath.get(s.path) || s)
    .filter(s => { const k = songKey(s); if (seenPop.has(k)) return false; seenPop.add(k); return true }).slice(0, 5)
  mArt = { key, name, popular }
  // Populares
  let h = '<h2 class="m-sec">Populares</h2>'
  if (popular.length) {
    h += `<ul class="m-sr-list" data-list="popular">${popular.map((s, i) => mSongRow(s, i, i + 1)).join('')}</ul>`
    h += '<button class="m-more" data-act="all">Ver todas sus canciones</button>'
  } else h += `<p class="m-sr-msg">${net === 'cargando' || net == null ? 'Buscando sus canciones…' : 'No encontré sus canciones en internet.'}</p>`
  // Discografía (tuyos + de internet)
  const g = getGroups()
  const myAlbums = g.albumList.filter(a => splitArtists(a.artist).some(x => fold(x) === fold(name)))
  const netAlb = netArtistAlbums.get(key)
  if (!netAlb) {
    netArtistAlbums.set(key, 'cargando')
    api.netAlbums(name).then(res => {
      netArtistAlbums.set(key, res.filter(a => splitArtists(a.artist).some(x => fold(x) === fold(name))))
      if (view.name === 'artist' && view.key === key) mArtistRender(view, c)
    }).catch(() => netArtistAlbums.delete(key))
  }
  // primero los álbumes de verdad (tuyos con 3+ canciones y los de internet), luego tus sencillos
  const big = myAlbums.filter(a => a.songs.length >= 3), singles = myAlbums.filter(a => a.songs.length < 3)
  const albums = [...big.map(a => ({ local: a })), ...(Array.isArray(netAlb) ? netAlb.filter(a => !myAlbums.some(m => fold(m.name) === fold(a.title))) : []).map(a => ({ net: a })), ...singles.map(a => ({ local: a }))]
  if (albums.length) {
    h += '<h2 class="m-sec">Discografía</h2><div class="shelf-row m-shelf" data-list="albums"></div>'
  }
  h += mine.length ? `<h2 class="m-sec">Tus canciones</h2>` : ''
  top.innerHTML = h
  const row = top.querySelector('[data-list="albums"]')
  if (row) for (const a of albums) row.appendChild(a.local ? makeCard(a.local) : makeNetAlbumCard(a.net))
  if (!mine.length) $('col-empty').textContent = ''
  // Abajo: Acerca del artista y artistas parecidos
  let b = `<h2 class="m-sec">Acerca del artista</h2><div class="m-about"><div class="m-about-pic"></div><div class="m-about-txt"><b>${esc(name)}</b><span class="m-about-fans"></span><span>${mine.length} ${mine.length === 1 ? 'canción' : 'canciones'} en tu biblioteca</span></div></div>`
  const sim = netSimilar.get(key)
  if (sim == null && api.lastfmSimilarArtists) {
    netSimilar.set(key, 'cargando')
    api.lastfmSimilarArtists(name).then(list => { netSimilar.set(key, list || []); if (view.name === 'artist' && view.key === key) mArtistRender(view, c) })
      .catch(() => netSimilar.set(key, []))
  }
  if (Array.isArray(sim) && sim.length) {
    b += '<h2 class="m-sec">A los fans también les gusta</h2><div class="shelf-row m-shelf m-fans">' +
      sim.slice(0, 10).map(n => `<button class="m-fan" data-artist-go="${esc(n.toLowerCase())}"><div class="m-sr-img round" data-pic="${esc(n)}">${svg(I.person)}</div><span>${esc(n)}</span></button>`).join('') + '</div>'
  }
  bottom.innerHTML = b
  if (api.artistInfo) {
    api.artistInfo(name).then(info => {
      if (!info || mArt?.key !== key) return
      bottom.querySelector('.m-about-pic').innerHTML = info.picture ? `<img src="${esc(info.picture)}" alt="">` : ''
      if (info.fans) bottom.querySelector('.m-about-fans').textContent = info.fans.toLocaleString('es-MX') + ' fans en Deezer'
    }).catch(() => {})
    bottom.querySelectorAll('[data-pic]').forEach(el => api.artistInfo(el.dataset.pic).then(info => {
      if (info?.picture) el.innerHTML = `<img src="${esc(info.picture)}" alt="" loading="lazy">`
    }).catch(() => {}))
  }
}
// "Ver todas sus canciones": en el orden de YouTube (las que tienes, con la tuya) y luego las demás tuyas
function mArtistAll(v, c, top, bottom) {
  const key = v.key, name = c.title
  const local = new Map(allSongs.filter(s => !s.online).map(s => [songKey(s), s]))
  const seen = new Set(), all = []
  const add = s => { const k = songKey(s); if (!seen.has(k)) { seen.add(k); all.push(s) } }
  ;(netPopular.get(key) || []).forEach(s => add(local.get(songKey(s)) || songByPath.get(s.path) || s))
  c.songs.filter(s => !s.online).forEach(add)
  mArt = { key, name, popular: [], all }
  const waiting = !Array.isArray(netExtra.get('artist:' + key))
  top.innerHTML = `<ul class="m-sr-list" data-list="all">${all.map((s, i) => mSongRow(s, i)).join('')}</ul>` +
    (waiting ? '<p class="m-sr-msg">Buscando sus canciones en internet…</p>' : '')
  bottom.innerHTML = ''
}
function mArtistClick(e) {
  const go = e.target.closest('[data-artist-go]')
  if (go) return navigate({ name: 'artist', key: go.dataset.artistGo })
  if (e.target.closest('[data-act="all"]')) return navigate({ name: 'artistall', key: mArt.key })
  const li = e.target.closest('[data-list] .m-sr')
  if (!li) return
  const list = li.closest('[data-list]').dataset.list === 'all' ? mArt.all : mArt.popular
  const s = list[+li.dataset.i]
  if (!s) return
  if (e.target.closest('.m-sr-dl')) { netDownload(s); return }
  if (e.target.closest('.m-sr-more')) { const r = e.target.closest('.m-sr-more').getBoundingClientRect(); openSongMenu(s, r.left, r.bottom); return }
  playList(list, +li.dataset.i, { key: 'artist:' + mArt.key, title: mArt.name })
}

// ── Virtual Scroll ────────────────────────────────────────────────────────────
const colScroll = $('col-scroll')
const vsList    = $('song-list')
const vsTop     = document.createElement('div')
const vsBot     = document.createElement('div')
const vsRows    = []
vsList.append(vsTop, vsBot)

let vsStart   = 0
let vsEnd     = 0
let vsPending = false

function vsCalc() {
  const rel   = colScroll.scrollTop - vsList.offsetTop
  const start = Math.max(0, Math.floor(rel / ROW_HEIGHT) - OVERSCAN)
  const end   = Math.min(viewSongs.length, Math.ceil((rel + colScroll.clientHeight) / ROW_HEIGHT) + OVERSCAN)
  return { start, end: Math.max(start, end) }
}

function vsMakeLi() {
  const li = document.createElement('li')
  li.className = 'tr'
  li.innerHTML =
    `<div class="tr-num"><span class="n"></span><span class="eq"><i></i><i></i><i></i></span>${svg(I.play, 14, 'tr-play')}${svg(I.pause, 14, 'tr-pause')}</div>` +
    '<div class="tr-main"><div class="tr-thumb"><img alt="" draggable="false"/></div>' +
    '<div class="tr-text"><div class="tr-title"></div><div class="tr-artist"></div></div></div>' +
    '<div class="tr-album"></div>' +
    '<div class="tr-end"><button class="like-btn tr-like" title="Me gusta"></button><span class="tr-dur"></span></div>'
  li._r = {
    n:      li.querySelector('.n'),
    img:    li.querySelector('img'),
    title:  li.querySelector('.tr-title'),
    artist: li.querySelector('.tr-artist'),
    album:  li.querySelector('.tr-album'),
    like:   li.querySelector('.tr-like'),
    dur:    li.querySelector('.tr-dur'),
  }
  return li
}

function vsUpdateRow(li, i) {
  const s = viewSongs[i]
  const r = li._r
  li.dataset.idx = i
  li.classList.toggle('playing', s === currentSong)
  li.classList.toggle('selected', i === selectedIdx)
  r.n.textContent = i + 1
  if (li._song !== s || li._ver !== s.metaLoaded) {
    li._song = s
    li._ver  = s.metaLoaded
    r.title.textContent = s.title || ''
    r.artist.innerHTML  = dlBadge(s) + artistLinks(s.artist)
    r.album.innerHTML   = `<span class="link" data-album="${esc(albumKey(s))}">${esc(s.album || folderName(s))}</span>`
    r.dur.textContent   = s.duration ? fmtTime(s.duration) : ''
  }
  const liked = likedPaths.has(s.path)
  if (r.like._on !== liked) {
    r.like._on = liked
    r.like.classList.toggle('on', liked)
    r.like.innerHTML = svg(liked ? I.heartFill : I.heart)
  }
  if (r.img._src !== s.cover) {
    r.img._src = s.cover
    if (s.cover) r.img.src = s.cover
    else r.img.removeAttribute('src')
  }
  if (!s.metaLoaded) ensureMeta(s).then(ok => { if (ok) scheduleRender() })
}

function renderList() {
  const { start, end } = vsCalc()
  const count = end - start
  while (vsRows.length < count) { const li = vsMakeLi(); vsList.insertBefore(li, vsBot); vsRows.push(li) }
  while (vsRows.length > count) vsRows.pop().remove()
  vsTop.style.height = (start * ROW_HEIGHT) + 'px'
  vsBot.style.height = (Math.max(0, viewSongs.length - end) * ROW_HEIGHT) + 'px'
  vsRows.forEach((li, j) => vsUpdateRow(li, start + j))
  vsStart = start
  vsEnd   = end
}

function scheduleRender() {
  if (vsPending || viewKind(view) !== 'collection') return
  vsPending = true
  requestAnimationFrame(() => { vsPending = false; renderList(); updateSticky() })
}

function updateSticky() {
  const top = colScroll.scrollTop
  $('col-sticky').classList.toggle('show', top > $('col-hero').offsetHeight)
  $('track-head').classList.toggle('stuck', top + 64 >= vsList.offsetTop - 44)
}

colScroll.addEventListener('scroll', scheduleRender)
window.addEventListener('resize', scheduleRender)

vsList.addEventListener('click', e => {
  const li = e.target.closest('li.tr')
  if (!li) return
  const i = +li.dataset.idx
  if (e.target.closest('.tr-like')) { toggleLike(viewSongs[i]); return }
  if (e.target.closest('.tr-num'))  { playFromView(i); return }
  selectedIdx = i
  renderList()
})
vsList.addEventListener('dblclick', e => {
  const li = e.target.closest('li.tr')
  if (li && !e.target.closest('.tr-like, .link')) playFromView(+li.dataset.idx)
})

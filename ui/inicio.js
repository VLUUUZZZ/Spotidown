// Inicio y mixes del día. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Home ──────────────────────────────────────────────────────────────────────
function playButton(cls) {
  const b = document.createElement('button')
  b.className = cls
  b.title = 'Reproducir'
  b.innerHTML = svg(I.play, 22)
  return b
}

function setHomeColor(src) {
  const bg = $('home-bg')
  if (!src) { bg.style.backgroundColor = ''; return }
  coverColor(src).then(c => { bg.style.backgroundColor = tone(c, 0.32) })
}

function makeCard(g) {
  const round = g.kind === 'artist'
  const card = document.createElement('div')
  card.className = 'card'
  card.innerHTML =
    `<div class="card-img-wrap"><div class="card-img${round ? ' round' : ''}"></div></div>` +
    `<div class="card-title">${esc(g.name)}</div>` +
    `<div class="card-sub">${esc(round ? 'Artista' : (g.artist || 'Varios artistas'))}</div>`
  fillCover(card.querySelector('.card-img'), g.songs, round ? I.person : I.disc)
  const btn = playButton('card-play')
  btn.addEventListener('click', e => { e.stopPropagation(); playList(g.songs, null, groupCtx(g)) })
  card.querySelector('.card-img-wrap').appendChild(btn)
  card.addEventListener('click', () => navigate({ name: g.kind, key: g.key }))
  return card
}

// Álbum de YouTube Music (en Buscar): abre su página con sus canciones
function makeNetAlbumCard(a) {
  const card = document.createElement('div')
  card.className = 'card'
  card.innerHTML = `<div class="card-img-wrap"><div class="card-img">${a.thumb ? `<img src="${esc(a.thumb)}" alt="" loading="lazy">` : svg(I.disc)}</div></div>` +
    `<div class="card-title">${esc(a.title)}</div><div class="card-sub">${esc(a.artist || 'Álbum')}</div>`
  card.addEventListener('click', () => navigate({ name: 'netalbum', key: a.url, title: a.title, artist: a.artist, cover: a.thumb }))
  return card
}

function fillShelf(id, groups) {
  const row = $(id)
  row.closest('.shelf').hidden = !groups.length
  if (keepSame(row, groups.map(groupSig).join('\n\n'))) return
  row.innerHTML = ''
  const frag = document.createDocumentFragment()
  groups.forEach(g => frag.appendChild(makeCard(g)))
  row.appendChild(frag)
}

// ── Mixes del día (como los "Mix diario" de Spotify): cambian cada día ─────────
// Mismo día = mismos mixes (azar con semilla de la fecha); al día siguiente, otras canciones
function seeded(seed) {
  let a = 0
  for (const c of seed) a = (a * 31 + c.charCodeAt(0)) | 0
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
let mixCache = null
function dailyMixes() {
  const day = new Date().toLocaleDateString('en-CA')
  // Se vuelven a armar si cambia la biblioteca o llegan los géneros (al abrir la app tardan)
  const sig = allSongs.length + '|' + getGenreGroups().genres.length
  if (mixCache?.day === day && mixCache.sig === sig) return mixCache.mixes
  const rnd = seeded(day)
  const pickN = (pool, n, weight) => {
    const out = [], left = [...new Map(pool.map(s => [songKey(s), s])).values()]
    while (out.length < n && left.length) {
      const ws = left.map(weight), sum = ws.reduce((a, b) => a + b, 0)
      let r = rnd() * sum, i = 0
      while (i < left.length - 1 && (r -= ws[i]) > 0) i++
      out.push(left.splice(i, 1)[0])
    }
    return out
  }
  const artistsOf = songs => [...new Set(songs.flatMap(s => splitArtists(s.artist).slice(0, 1)))].slice(0, 3).join(', ')
  const mixes = []
  // Uno por cada género que más escuchas: tus favoritas pesan más y se cuelan algunas que casi no oyes
  const gg = getGenreGroups()
  const score = g => g.songs.reduce((a, s) => a + affinity(s), 0)
  const top = [...gg.genres].filter(g => g.songs.length >= 15).sort((a, b) => score(b) - score(a)).slice(0, 6)
  top.forEach((g, i) => {
    const songs = pickN(g.songs, 30, s => 1 + Math.log1p(affinity(s)) * 1.5 + (plays[s.path] ? 0 : 0.6))
    mixes.push({ kind: 'mix', key: 'g' + i, name: `Mix de ${g.name}`, songs, artist: artistsOf(songs), color: g.color })
  })
  const never = allSongs.filter(s => !plays[s.path])
  if (never.length >= 10) {
    const songs = pickN(never, 30, () => 1)
    mixes.push({ kind: 'mix', key: 'new', name: 'Descubrimiento del día', songs, artist: 'Canciones tuyas que nunca has escuchado', color: [30, 90, 160] })
  }
  const back = allSongs.filter(forgotten)
  if (back.length >= 8) {
    const songs = pickN(back, 30, s => 1 + Math.log1p(affinity(s)))
    mixes.push({ kind: 'mix', key: 'back', name: 'De vuelta a…', songs, artist: 'Las que te gustaban y ya no pones', color: [150, 90, 30] })
  }
  const t = Date.now() - 30 * 864e5
  const recent = allSongs.filter(s => plays[s.path]?.last > t).sort((a, b) => affinity(b) - affinity(a)).slice(0, 30)
  if (recent.length >= 10) mixes.push({ kind: 'mix', key: 'rep', name: 'Tu repetición', songs: recent, artist: 'Lo que más estás oyendo', color: [120, 30, 120] })
  mixCache = { day, sig, mixes }
  return mixes
}

function buildHome() {
  const h = new Date().getHours()
  $('home-greeting').textContent =
    h >= 6 && h < 12 ? 'Buenos días' :
    h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches'

  const recents = recentPaths.map(p => songByPath.get(p)).filter(Boolean)
  const tiles = [
    { title: 'DJ Nat', cls: 'tile-dj', html: '<span class="mini-orb"><i></i><i></i><i></i></span><b>DJ</b>',
      open: () => { navigate({ name: 'lyrics' }); if (rightMode !== 'dj') setRight('dj') },
      play: () => { navigate({ name: 'lyrics' }); if (rightMode !== 'dj') setRight('dj'); djStart() } },
    { title: 'Tus me gusta', cls: 'tile-liked', icon: I.heartFill,
      open: () => navigate({ name: 'liked' }), play: () => playList(likedSongs(), null, LIKED_CTX) },
    { title: 'Todas las canciones', cls: 'tile-songs', icon: I.note,
      open: () => navigate({ name: 'songs' }), play: () => playList(allSongs, null, SONGS_CTX) },
    ...(recents.length ? recents : allSongs).slice(0, 5).map(s => ({
      title: s.title, song: s,
      // En el celular (sin botón de play) tocar una canción la pone; los álbumes, artistas y mezclas se
      // abren. Las de internet tampoco tienen álbum entre tu música (se quedaba igual al tocarla)
      open: () => s.online || document.documentElement.classList.contains('mobile')
        ? playInLibrary(s) : navigate({ name: 'album', key: albumKey(s) }),
      play: () => playInLibrary(s),
    })),
  ]

  const grid = $('home-tiles')
  if (!keepSame(grid, tiles.map(t => t.title + '|' + (t.song ? songsSig([t.song]) : '')).join('\n'))) grid.innerHTML = ''
  else tiles.length = 0   // son los mismos: se quedan como están
  for (const t of tiles) {
    const el = document.createElement('div')
    el.className = 'tile'
    const img = document.createElement('div')
    img.className = 'tile-img'
    if (t.song) fillCover(img, [t.song], I.note)
    else { img.classList.add(t.cls); img.innerHTML = t.html || svg(t.icon) }
    const name = document.createElement('span')
    name.className = 'tile-name'
    name.textContent = t.title
    const btn = playButton('card-play')
    btn.addEventListener('click', e => { e.stopPropagation(); t.play() })
    el.append(img, name, btn)
    el.addEventListener('click', t.open)
    el.addEventListener('mouseenter', () => { if (t.song?.cover) setHomeColor(t.song.cover) })
    grid.appendChild(el)
  }
  setHomeColor(recents.find(s => s.cover)?.cover)

  const g = getGroups()
  const bySize = (a, b) => b.songs.length - a.songs.length
  const recentAlbums = [...new Set(recents.map(albumKey))].map(k => g.albums.get(k)).filter(Boolean)
  fillShelf('home-mixes', dailyMixes())
  fillHomeStats()
  fillShelf('home-recent-albums', recentAlbums.slice(0, 12))
  fillGenreShelves()
  fillShelf('home-artists', g.artistList.filter(a => a.name !== 'Artista desconocido').sort(bySize).slice(0, 12))
  fillShelf('home-albums', [...g.albumList].sort(bySize).slice(0, 12))
}

function makeGenreCard(g) {
  const card = document.createElement('div')
  card.className = 'card'
  card.innerHTML =
    `<div class="card-img-wrap"><div class="card-img genre-img" style="background:${rgb(g.color)}">` +
    `<span class="genre-name">${esc(g.name)}</span><div class="genre-art"></div></div></div>` +
    `<div class="card-title">${esc(g.name)}</div><div class="card-sub">${nSongs(g.songs.length)}</div>`
  fillCover(card.querySelector('.genre-art'), g.songs, I.tag)
  const btn = playButton('card-play')
  btn.addEventListener('click', e => { e.stopPropagation(); playList(g.songs, null, groupCtx(g)) })
  card.querySelector('.card-img-wrap').appendChild(btn)
  card.addEventListener('click', () => navigate({ name: g.kind === 'tag' ? 'tag' : 'genre', key: g.key }))
  return card
}

function fillGenreShelves() {
  fillShelf('home-mixes', dailyMixes())   // los mixes de género necesitan los géneros
  const gg = getGenreGroups()
  for (const [id, list] of [['home-genres', gg.genres], ['home-moods', gg.moods]]) {
    const row = $(id)
    const net = !list.length && id === 'home-genres' && api.netSearch
    row.closest('.shelf').hidden = !list.length && !net && (lfm.ready || id === 'home-moods')
    if (keepSame(row, list.length ? list.slice(0, 16).map(groupSig).join('\n\n') : net ? 'internet' : 'nada' + lfm.ready)) continue
    row.innerHTML = ''
    const frag = document.createDocumentFragment()
    list.slice(0, 16).forEach(g => frag.appendChild(makeGenreCard(g)))
    // Sin canciones tuyas con género (p. ej. en el iPhone, todo de internet): los géneros de la app,
    // que se buscan en internet al tocarlos
    if (net) {
      for (const g of GENRES.filter(g => !g.mood && g.id !== 'envivo').slice(0, 16)) {
        const card = document.createElement('div')
        card.className = 'card'
        card.innerHTML = `<div class="card-img-wrap"><div class="card-img genre-img" style="background:${rgb(g.color)}"><span class="genre-name">${esc(g.name)}</span></div></div>` +
          `<div class="card-title">${esc(g.name)}</div><div class="card-sub">En internet</div>`
        card.addEventListener('click', () => {
          document.querySelector('.m-nav [data-k=search]')?.click()
          $('search').value = g.name
          $('search').dispatchEvent(new Event('input', { bubbles: true }))
        })
        frag.appendChild(card)
      }
    } else if (!list.length && !lfm.ready && id === 'home-genres') {
      const card = document.createElement('div')
      card.className = 'card'
      card.innerHTML =
        `<div class="card-img-wrap"><div class="card-img genre-img genre-cta"><span class="genre-name">Ordena tu música por género</span></div></div>` +
        `<div class="card-title">Conectar Last.fm</div><div class="card-sub">Géneros, mood y radio</div>`
      card.addEventListener('click', openSettings)
      frag.appendChild(card)
    }
    row.appendChild(frag)
  }
}

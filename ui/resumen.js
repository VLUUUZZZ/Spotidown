// Resumen de cada mes (tipo Wrapped, pero mensual): pantallas que se pasan solas o tocando, y al
// final una tarjeta para compartir. Sale de las escuchas de las estadísticas (listens).
window.SHARE_ICON = '<path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11A2.99 2.99 0 1 0 15 5c0 .24.04.47.09.7L8.04 9.81a3 3 0 1 0 0 4.38l7.12 4.16c-.05.21-.08.43-.08.65A2.92 2.92 0 1 0 18 16.08z"/>'
const CLOSE_ICON = '<path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>'
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

function monthRange(y, m) { return [new Date(y, m, 1).getTime(), new Date(y, m + 1, 1).getTime()] }

function monthData(y, m) {
  const [from, to] = monthRange(y, m)
  const gg = getGenreGroups(), genreOf = new Map()
  for (const g of gg.genres) for (const s of g.songs) if (!genreOf.has(s.path)) genreOf.set(s.path, g)
  const firstHeard = new Map()
  for (const [p, ts] of listens) if (!firstHeard.has(p) || ts < firstHeard.get(p)) firstHeard.set(p, ts)
  const bySong = new Map(), byArtist = new Map(), byGenre = new Map(), hours = Array(24).fill(0), days = Array(7).fill(0)
  const dayset = new Set()
  let total = 0, n = 0
  for (const [p, ts, secs0] of listens) {
    if (ts < from || ts >= to) continue
    const song = songByPath.get(p)
    if (!song) continue
    const secs = secs0 || Math.min(song.duration || 180, 600)
    n++; total += secs
    const d = new Date(ts)
    hours[d.getHours()] += secs; days[d.getDay()] += secs; dayset.add(d.getDate())
    const s = bySong.get(p) || bySong.set(p, { song, n: 0, secs: 0 }).get(p)
    s.n++; s.secs += secs
    for (const name of splitArtists(song.artist).slice(0, 2)) {
      const k = name.toLowerCase()
      const a = byArtist.get(k) || byArtist.set(k, { key: k, name, n: 0, secs: 0, songs: new Set(), first: Infinity }).get(k)
      a.n++; a.secs += secs; a.songs.add(song)
      a.first = Math.min(a.first, firstHeard.get(p) ?? ts)
    }
    const g = genreOf.get(p)
    if (g) { const x = byGenre.get(g.key) || byGenre.set(g.key, { g, secs: 0 }).get(g.key); x.secs += secs }
  }
  const artists = [...byArtist.values()].sort((a, b) => b.secs - a.secs)
  // Descubrimiento: el artista que más oíste de los que empezaste a escuchar este mes
  const discovery = artists.find(a => a.first >= from && a !== artists[0])
  const topHour = hours.some(Boolean) ? hours.indexOf(Math.max(...hours)) : -1
  const topDay = days.some(Boolean) ? days.indexOf(Math.max(...days)) : -1
  return {
    y, m, total, listens: n, days: dayset.size,
    topSongs: [...bySong.values()].sort((a, b) => b.n - a.n || b.secs - a.secs).slice(0, 5),
    topArtists: artists.slice(0, 5), artistCount: artists.length, songCount: bySong.size,
    topGenres: [...byGenre.values()].sort((a, b) => b.secs - a.secs).slice(0, 3),
    discovery, topHour, topDay,
  }
}

// Meses con escuchas (el más reciente primero), para elegir cuál ver
function wrapMonths() {
  const set = new Map()
  for (const [, ts] of listens) { const d = new Date(ts), k = d.getFullYear() * 12 + d.getMonth(); set.set(k, (set.get(k) || 0) + 1) }
  return [...set].filter(([, c]) => c >= 3).map(([k]) => k).sort((a, b) => b - a).map(k => ({ y: Math.floor(k / 12), m: k % 12 }))
}

const partOfDayName = h => h < 6 ? 'de madrugada' : h < 12 ? 'en las mañanas' : h < 19 ? 'en las tardes' : 'en las noches'
const coverOfSongs = songs => [...songs].find(s => s.cover)?.cover

function wrapSlides(d) {
  const mes = MONTHS[d.m], prev = monthData(d.m ? d.y : d.y - 1, d.m ? d.m - 1 : 11)
  const diff = prev.total ? Math.round((d.total - prev.total) / prev.total * 100) : null
  const img = (src, cls = '') => `<div class="wr-img ${cls}">${src ? `<img src="${src}" alt="">` : svg(cls.includes('round') ? I.person : I.note)}</div>`
  const a = d.topArtists[0], g = d.topGenres[0], s = d.topSongs[0]
  const slides = [
    { c: 'c1', h: `<p class="wr-k">Tu resumen</p><h1 class="wr-big">Tu ${mes}<br>en música</h1><p class="wr-p">${d.days} ${d.days === 1 ? 'día' : 'días'} con música · ${d.songCount} canciones</p>` },
    { c: 'c2', h: `<p class="wr-k">Escuchaste</p><h1 class="wr-num">${fmtMin(d.total)}</h1><p class="wr-p">minutos de música${d.total >= 3600 ? ` (unas ${Math.round(d.total / 3600)} horas)` : ''}</p>` +
      (diff != null ? `<p class="wr-chip">${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff)}% ${diff >= 0 ? 'más' : 'menos'} que en ${MONTHS[prev.m]}</p>` : '') },
  ]
  if (a) slides.push({ c: 'c3', h: `<p class="wr-k">Tu artista del mes</p>${img(coverOfSongs(a.songs), 'round xl')}<h1 class="wr-mid">${esc(a.name)}</h1>
    <p class="wr-p">${fmtMin(a.secs)} minutos · ${a.songs.size} ${a.songs.size === 1 ? 'canción' : 'canciones'}</p>` +
    (d.topArtists.length > 1 ? `<ol class="wr-list small">${d.topArtists.slice(1).map((x, i) => `<li><span>${i + 2}</span><b>${esc(x.name)}</b></li>`).join('')}</ol>` : '') })
  if (s) slides.push({ c: 'c4', h: `<p class="wr-k">Tus canciones de ${mes}</p><ol class="wr-list">${d.topSongs.map((x, i) =>
    `<li data-play="${esc(x.song.path)}"><span>${i + 1}</span>${img(x.song.cover)}<div><b>${esc(x.song.title)}</b><em>${esc(x.song.artist || '')} · ${x.n} ${x.n === 1 ? 'vez' : 'veces'}</em></div></li>`).join('')}</ol>` })
  if (g) slides.push({ c: 'c5', h: `<p class="wr-k">Tu género del mes</p><h1 class="wr-mid">${esc(g.g.name)}</h1><p class="wr-p">${Math.round(g.secs / d.total * 100)}% de lo que escuchaste</p>` +
    (d.topGenres.length > 1 ? `<p class="wr-p dim">Después: ${d.topGenres.slice(1).map(x => esc(x.g.name)).join(' y ')}</p>` : '') +
    (d.discovery ? `<div class="wr-disc">${img(coverOfSongs(d.discovery.songs), 'round')}<div><em>Tu descubrimiento</em><b>${esc(d.discovery.name)}</b></div></div>` : '') })
  if (d.topHour >= 0) slides.push({ c: 'c6', h: `<p class="wr-k">Así escuchas</p><h1 class="wr-mid">Fuiste más ${partOfDayName(d.topHour)}</h1>
    <p class="wr-p">Tu hora: ${hourText(d.topHour)}${d.topDay >= 0 ? ` · Tu día: los ${WEEKDAYS[d.topDay]}` : ''}</p>` })
  slides.push({ c: 'c7', last: true, h: `<p class="wr-k">Tu ${mes} en una tarjeta</p><div class="wr-card" id="wr-card"></div>
    <div class="wr-acts"><button class="wr-btn" id="wr-share">${svg(window.SHARE_ICON, 20)}<span>Compartir</span></button><button class="wr-btn ghost" id="wr-again">Ver otra vez</button></div>` })
  return slides
}

// Tarjeta para compartir (vertical, como las historias)
async function wrapCardCanvas(d) {
  const W = 1080, H = 1920, c = document.createElement('canvas')
  c.width = W; c.height = H
  const x = c.getContext('2d')
  const grd = x.createLinearGradient(0, 0, W, H)
  grd.addColorStop(0, '#7b1fa2'); grd.addColorStop(0.55, '#c2185b'); grd.addColorStop(1, '#ff7043')
  x.fillStyle = grd; x.fillRect(0, 0, W, H)
  const font = getComputedStyle(document.body).fontFamily
  const text = (t, px, y, { w = 800, color = '#fff', align = 'left', X = 90 } = {}) => {
    x.font = `${w} ${px}px ${font}`; x.fillStyle = color; x.textAlign = align
    let s = String(t)
    while (x.measureText(s).width > W - 180 && s.length > 3) s = s.slice(0, -2).trimEnd() + '…'
    x.fillText(s, align === 'center' ? W / 2 : X, y)
  }
  const loadImg = src => new Promise(r => { if (!src) return r(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => r(i); i.onerror = () => r(null); i.src = src })
  text('SPOTIDOWN', 34, 140, { color: 'rgba(255,255,255,.75)' })
  text(`Mi ${MONTHS[d.m]} ${d.y}`, 92, 250)
  const a = d.topArtists[0]
  const art = await loadImg(a && coverOfSongs(a.songs))
  if (art) {
    x.save(); x.beginPath(); x.arc(W / 2, 560, 230, 0, Math.PI * 2); x.clip()
    x.drawImage(art, W / 2 - 230, 330, 460, 460); x.restore()
  }
  if (a) { text('ARTISTA DEL MES', 32, 880, { align: 'center', color: 'rgba(255,255,255,.75)' }); text(a.name, 72, 965, { align: 'center' }) }
  text('CANCIONES', 32, 1100, { color: 'rgba(255,255,255,.75)' })
  d.topSongs.slice(0, 5).forEach((s, i) => { text(`${i + 1}  ${s.song.title}`, 44, 1170 + i * 66, { w: 700 }) })
  text('MINUTOS', 32, 1590, { color: 'rgba(255,255,255,.75)' })
  text(fmtMin(d.total), 96, 1690)
  if (d.topGenres[0]) {
    text('GÉNERO', 32, 1590, { color: 'rgba(255,255,255,.75)', X: 560 })
    x.font = `800 60px ${font}`; x.fillStyle = '#fff'; x.textAlign = 'left'
    let gname = d.topGenres[0].g.name; while (x.measureText(gname).width > 430 && gname.length > 3) gname = gname.slice(0, -2) + '…'
    x.fillText(gname, 560, 1680)
  }
  return c
}

// Comparte (o guarda) una imagen: en el celular abre el menú de compartir; en la compu la descarga
async function shareCanvas(c, name, text) {
  let url
  try { url = c.toDataURL('image/png') } catch { notify('No se pudo armar la imagen'); return }
  if (api.shareImage) { const r = await api.shareImage(url, name, text); if (r?.error && !/cancel/i.test(r.error)) notify('No se pudo compartir'); return }
  const link = document.createElement('a')
  link.href = url; link.download = name; link.click()
}

let wrapState = null
function openWrap(y, m) {
  if (y == null) { const last = wrapMonths()[0]; if (!last) { notify('Todavía no hay escuchas para un resumen'); return } ({ y, m } = last) }
  const d = monthData(y, m)
  if (!d.listens) { notify(`No escuchaste música en ${MONTHS[m]}`); return }
  closeWrap()
  const slides = wrapSlides(d)
  const el = document.createElement('div')
  el.className = 'wrap-ov'
  el.innerHTML = `<div class="wr-bars">${slides.map(() => '<i><b></b></i>').join('')}</div>
    <button class="wr-x" aria-label="Cerrar">${svg(CLOSE_ICON, 26)}</button>
    ${slides.map((s, i) => `<section class="wr-slide ${s.c}" data-i="${i}">${s.h}</section>`).join('')}`
  document.body.append(el)
  wrapState = { el, d, slides, i: -1, timer: null, start: 0 }
  el.querySelector('.wr-x').addEventListener('click', closeWrap)
  el.addEventListener('click', e => {
    if (e.target.closest('.wr-x')) return
    if (e.target.closest('#wr-share')) { wrapCardCanvas(d).then(c => shareCanvas(c, `resumen-${MONTHS[m]}-${y}.png`, `Mi ${MONTHS[m]} en música`)); return }
    if (e.target.closest('#wr-again')) { wrapGo(0); return }
    const row = e.target.closest('[data-play]')
    if (row) { const s = songByPath.get(row.dataset.play); if (s) playInLibrary(s); return }
    if (e.target.closest('.wr-acts')) return
    wrapGo(wrapState.i + (e.clientX < innerWidth * 0.3 ? -1 : 1))
  })
  wrapGo(0)
}
const WRAP_MS = 6500
function wrapGo(i) {
  const w = wrapState
  if (!w) return
  i = Math.max(0, i)
  if (i >= w.slides.length) { closeWrap(); return }
  w.i = i
  clearTimeout(w.timer)
  w.el.querySelectorAll('.wr-slide').forEach((s, k) => s.classList.toggle('on', k === i))
  w.el.querySelectorAll('.wr-bars i').forEach((b, k) => {
    b.className = k < i ? 'done' : k === i ? 'run' : ''
    const bar = b.firstChild; bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''
  })
  if (w.slides[i].last) {
    const box = w.el.querySelector('#wr-card')
    wrapCardCanvas(w.d).then(c => { box.innerHTML = ''; box.append(c) })
  } else w.timer = setTimeout(() => wrapGo(w.i + 1), WRAP_MS)
}
function closeWrap() {
  if (!wrapState) return
  clearTimeout(wrapState.timer)
  wrapState.el.remove()
  wrapState = null
}
document.addEventListener('keydown', e => {
  if (!wrapState) return
  if (e.key === 'Escape') closeWrap()
  else if (e.key === 'ArrowRight') wrapGo(wrapState.i + 1)
  else if (e.key === 'ArrowLeft') wrapGo(wrapState.i - 1)
})

// Entradas: en Estadísticas (con los meses que tienen escuchas) y en Inicio los primeros días del
// mes ("Ya está tu resumen de noviembre")
function wrapStatsBox() {
  const ms = wrapMonths().slice(0, 12)
  if (!ms.length) return ''
  return `<section class="st-wrap"><button class="wr-open" data-wrap="${ms[0].y}-${ms[0].m}"><span class="wr-open-k">Tu resumen</span>
    <b>${MONTHS[ms[0].m][0].toUpperCase() + MONTHS[ms[0].m].slice(1)} en música</b><span class="wr-open-go">Ver ▸</span></button>` +
    (ms.length > 1 ? `<div class="st-chips wr-months">${ms.slice(1).map(x => `<button class="chip" data-wrap="${x.y}-${x.m}">${MONTHS[x.m]}${x.y !== new Date().getFullYear() ? ' ' + x.y : ''}</button>`).join('')}</div>` : '') +
    '</section>'
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-wrap]')
  if (!b) return
  const [y, m] = b.dataset.wrap.split('-').map(Number)
  openWrap(y, m)
})
function fillHomeWrap() {
  let box = document.getElementById('home-wrap')
  const now = new Date(), y = now.getMonth() ? now.getFullYear() : now.getFullYear() - 1, m = now.getMonth() ? now.getMonth() - 1 : 11
  const show = now.getDate() <= 10 && monthData(y, m).listens >= 3
  if (!show) { box?.remove(); return }
  if (!box) {
    box = document.createElement('button')
    box.id = 'home-wrap'; box.className = 'wr-open home'
    $('home-stats').before(box)
  }
  box.dataset.wrap = `${y}-${m}`
  box.innerHTML = `<span class="wr-open-k">Ya está tu resumen</span><b>Tu ${MONTHS[m]} en música</b><span class="wr-open-go">Ver ▸</span>`
}

// Historial y estadísticas. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Historial de escucha ──────────────────────────────────────────────────────
// Una canción cuenta como escuchada a los 30 s (o a la mitad si es más corta)
let countedSong = null

function countPlay(song) {
  const p = plays[song.path] || (plays[song.path] = { n: 0, last: 0 })
  p.n++
  p.last = Date.now()
  if (taste.skip[songKey(song)]) tasteAdd('skip', songKey(song), -1)   // ya la escuchaste: se le perdona un salto
  playLog.push([song.path, p.last])
  if (playLog.length > 600) playLog = playLog.slice(-600)
  save('plays', plays)
  save('playLog', playLog)
}

// ── Estadísticas: cada escucha con lo que de verdad sonó ──────────────────────
// listens = [[ruta, cuándo empezó, segundos]]; cuenta a partir de 30 s, como Spotify. Las escuchas
// de antes de que existiera esto salen del historial (playLog), con la duración de la canción.
let listens = load('listens', null)
if (!listens) { listens = playLog.map(([p, ts]) => [p, ts, 0]); save('listens', listens) }
{ const old = Date.now() - 3 * 365 * 864e5; if (listens.length && listens[0][1] < old) listens = listens.filter(l => l[1] >= old) }
let listenCur = null, listenSaved = 0
function saveListens() { listenSaved = Date.now(); save('listens', listens) }
function trackListen() {
  if (!currentSong || audio.paused || seeking) return
  const t = audio.currentTime
  // Otra canción, o la misma desde el principio (repetir): escucha nueva
  if (!listenCur || listenCur.path !== currentSong.path || (t < 3 && listenCur.lastT > t + 5))
    listenCur = { path: currentSong.path, idx: -1, secs: 0, lastT: t }
  const d = t - listenCur.lastT
  listenCur.lastT = t
  if (d <= 0 || d > 10) return   // (adelantar o regresar no cuenta)
  listenCur.secs += d
  if (listenCur.idx < 0 && listenCur.secs >= 30)
    listenCur.idx = listens.push([listenCur.path, Date.now() - Math.round(listenCur.secs * 1000), 30]) - 1
  if (listenCur.idx < 0) return
  listens[listenCur.idx][2] = Math.round(listenCur.secs)
  if (Date.now() - listenSaved > 15000) saveListens()
}
audio.addEventListener('timeupdate', trackListen)
audio.addEventListener('seeked', () => { if (listenCur) listenCur.lastT = audio.currentTime })
audio.addEventListener('pause', saveListens)
document.addEventListener('visibilitychange', () => { if (document.hidden) saveListens() })

const DAY_MS = 864e5
const dayId = t => new Date(t).toLocaleDateString('en-CA')
function statsData(period) {
  const now = Date.now()
  const since = period === 'week' ? now - 7 * DAY_MS : period === 'month' ? now - 30 * DAY_MS : 0
  const gg = getGenreGroups(), genreOf = new Map()
  for (const g of gg.genres) for (const s of g.songs) if (!genreOf.has(s.path)) genreOf.set(s.path, g)
  const rows = []
  for (const [p, ts, secs] of listens) {
    if (ts < since) continue
    const song = songByPath.get(p)
    if (song) rows.push({ song, ts, secs: secs || Math.min(song.duration || 180, 600) })
  }
  const bySong = new Map(), byArtist = new Map(), byGenre = new Map(), hours = Array(24).fill(0)
  let total = 0
  for (const r of rows) {
    total += r.secs
    hours[new Date(r.ts).getHours()] += r.secs
    const s = bySong.get(r.song.path) || bySong.set(r.song.path, { song: r.song, n: 0, secs: 0 }).get(r.song.path)
    s.n++; s.secs += r.secs
    for (const name of splitArtists(r.song.artist).slice(0, 2)) {
      const k = name.toLowerCase()
      const a = byArtist.get(k) || byArtist.set(k, { key: k, name, n: 0, secs: 0, songs: [] }).get(k)
      a.n++; a.secs += r.secs
      if (!a.songs.includes(r.song)) a.songs.push(r.song)
    }
    const g = genreOf.get(r.song.path)
    if (g) { const x = byGenre.get(g.key) || byGenre.set(g.key, { g, secs: 0 }).get(g.key); x.secs += r.secs }
  }
  // Barras: por día (semana / mes) o por mes (siempre)
  const bars = []
  if (period === 'all') {
    const d = new Date(now)
    for (let i = 11; i >= 0; i--) {
      const m = new Date(d.getFullYear(), d.getMonth() - i, 1)
      bars.push({ key: m.getFullYear() + '-' + m.getMonth(), label: m.toLocaleDateString('es-MX', { month: 'short' }).replace('.', ''),
        tip: m.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }), secs: 0 })
    }
    for (const r of rows) { const t = new Date(r.ts), b = bars.find(x => x.key === t.getFullYear() + '-' + t.getMonth()); if (b) b.secs += r.secs }
  } else {
    const n = period === 'week' ? 7 : 30
    for (let i = n - 1; i >= 0; i--) {
      const t = now - i * DAY_MS
      bars.push({ key: dayId(t), label: n === 7 ? new Date(t).toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '') : (i % 5 === 0 ? String(new Date(t).getDate()) : ''),
        tip: new Date(t).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short' }), secs: 0 })
    }
    for (const r of rows) { const b = bars.find(x => x.key === dayId(r.ts)); if (b) b.secs += r.secs }
  }
  // Racha: días seguidos escuchando (hasta hoy, o hasta ayer si hoy todavía no)
  const days = new Set(listens.map(l => dayId(l[1])))
  let streak = 0
  for (let t = days.has(dayId(now)) ? now : now - DAY_MS; days.has(dayId(t)); t -= DAY_MS) streak++
  const topHour = hours.some(Boolean) ? hours.indexOf(Math.max(...hours)) : -1
  return {
    total, listens: rows.length, songs: bySong.size, artists: byArtist.size, bars, hours, topHour, streak,
    topSongs: [...bySong.values()].sort((a, b) => b.n - a.n || b.secs - a.secs).slice(0, 5),
    topArtists: [...byArtist.values()].sort((a, b) => b.secs - a.secs).slice(0, 5),
    topGenres: [...byGenre.values()].sort((a, b) => b.secs - a.secs).slice(0, 5),
  }
}
const fmtMin = s => Math.round(s / 60).toLocaleString('es-MX')
const hourText = h => new Date(2000, 0, 1, h).toLocaleTimeString('es-MX', { hour: 'numeric', hour12: true }).replace(/\s?([ap])\.?\s?m\.?/i, ' $1. m.')

let statsPeriod = 'week'
function barChart(bars, tipOf) {
  const max = Math.max(...bars.map(b => b.secs), 1)
  const top = bars.findIndex(b => b.secs === max && max > 1)
  return '<div class="st-chart">' + bars.map((b, i) =>
    `<div class="st-col" data-tip="${esc(tipOf(b))}">` +
      (i === top ? `<span class="st-max">${fmtMin(b.secs)}</span>` : '') +
      `<i style="height:${b.secs ? Math.max(3, b.secs / max * 100) : 0}%"></i><small>${esc(b.label || '')}</small></div>`).join('') +
    '</div>'
}
function buildStats() {
  const d = statsData(statsPeriod), g = getGroups(), gg = getGenreGroups()
  const name = { week: 'esta semana', month: 'este mes', all: 'desde siempre' }[statsPeriod]
  const coverOf = songs => songs.find(s => s.cover)?.cover
  const img = (src, round) => `<div class="st-img${round ? ' round' : ''}">${src ? `<img src="${src}" alt="">` : svg(round ? I.person : I.note)}</div>`
  const libHours = Math.round(allSongs.reduce((a, s) => a + (s.duration || 0), 0) / 3600)
  const empty = !d.listens
  $('stats').innerHTML = `
    <h1 class="st-title">Tus estadísticas</h1>
    ${wrapStatsBox()}
    <button class="st-history" id="st-history">${svg(I.history, 20)}<span>Ver tu historial por fecha</span></button>
    <div class="st-chips">${[['week', 'Semana'], ['month', 'Mes'], ['all', 'Siempre']]
      .map(([k, l]) => `<button class="chip${k === statsPeriod ? ' active' : ''}" data-period="${k}">${l}</button>`).join('')}</div>
    <div class="st-hero">
      <div><b>${fmtMin(d.total)}</b><span>minutos escuchados ${name}</span></div>
      <div><b>${d.songs}</b><span>${d.songs === 1 ? 'canción' : 'canciones'}</span></div>
      <div><b>${d.artists}</b><span>${d.artists === 1 ? 'artista' : 'artistas'}</span></div>
    </div>
    ${empty ? '<p class="st-empty">Todavía no hay escuchas en este periodo. Cada canción cuenta cuando la oyes 30 segundos.</p>' : `
    <section class="st-sec">
      <h2>Minutos por ${statsPeriod === 'all' ? 'mes' : 'día'}</h2>
      <p class="st-tip" id="st-tip">Toca una barra para ver sus minutos</p>
      ${barChart(d.bars, b => `${b.tip}: ${fmtMin(b.secs)} min`)}
    </section>
    <section class="st-sec">
      <h2>Tus canciones más escuchadas</h2>
      ${d.topSongs.map((x, i) => `<button class="st-row" data-play="${esc(x.song.path)}"><span class="st-n">${i + 1}</span>${img(x.song.cover)}
        <div class="st-txt"><b>${esc(x.song.title)}</b><span>${esc(x.song.artist || '')}</span></div><em>${x.n} ${x.n === 1 ? 'vez' : 'veces'}</em></button>`).join('')}
    </section>
    <section class="st-sec">
      <h2>Tus artistas</h2>
      ${d.topArtists.map((x, i) => `<button class="st-row" data-artist-go="${esc(x.key)}"><span class="st-n">${i + 1}</span>${img(coverOf(x.songs), true)}
        <div class="st-txt"><b>${esc(x.name)}</b><span>${x.n} ${x.n === 1 ? 'escucha' : 'escuchas'}</span></div><em>${fmtMin(x.secs)} min</em></button>`).join('')}
    </section>
    ${d.topGenres.length ? `<section class="st-sec">
      <h2>Tus géneros</h2>
      ${d.topGenres.map(x => `<button class="st-genre" data-genre-go="${esc(x.g.key)}"><div class="st-gname"><b>${esc(x.g.name)}</b><em>${Math.round(x.secs / d.total * 100)}%</em></div>
        <div class="st-gbar"><i style="width:${Math.max(2, x.secs / d.topGenres[0].secs * 100)}%"></i></div></button>`).join('')}
    </section>` : ''}
    <section class="st-two">
      <div class="st-card"><span>Tu hora favorita</span><b>${d.topHour >= 0 ? hourText(d.topHour) : '—'}</b>
        ${barChart(d.hours.map((s, h) => ({ secs: s, label: ['12 a.m.', '6 a.m.', '12 p.m.', '6 p.m.'][h / 6] || '', tip: hourText(h) })), b => `${b.tip}: ${fmtMin(b.secs)} min`)}</div>
      <div class="st-card"><span>Racha</span><b>${d.streak} ${d.streak === 1 ? 'día' : 'días'}</b><p>seguidos escuchando música</p></div>
    </section>`}
    <section class="st-sec">
      <h2>Tu biblioteca</h2>
      <div class="st-lib">
        ${[[allSongs.length.toLocaleString('es-MX'), 'canciones'], [libHours.toLocaleString('es-MX'), 'horas de música'], [g.artistList.length.toLocaleString('es-MX'), 'artistas'],
          [g.albumList.length.toLocaleString('es-MX'), 'álbumes'], [g.folderList.length, 'carpetas'], [gg.genres.length, 'géneros']]
          .map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}
      </div>
    </section>`
}
$('stats').addEventListener('click', e => {
  const per = e.target.closest('[data-period]')
  if (per) { statsPeriod = per.dataset.period; buildStats(); return }
  const col = e.target.closest('.st-col')
  if (col) { const tip = col.closest('.st-sec, .st-card').querySelector('.st-tip'); if (tip) tip.textContent = col.dataset.tip; else col.closest('.st-card').querySelector('b').title = col.dataset.tip; return }
  const play = e.target.closest('[data-play]')
  if (play) { const s = songByPath.get(play.dataset.play); if (s) playInLibrary(s); return }
  const ar = e.target.closest('[data-artist-go]')
  if (ar) { navigate({ name: 'artist', key: ar.dataset.artistGo }); return }
  const ge = e.target.closest('[data-genre-go]')
  if (ge) navigate({ name: 'genre', key: ge.dataset.genreGo })
})
// Pasar el dedo / el mouse por las barras enseña sus minutos
$('stats').addEventListener('pointerover', e => {
  const col = e.target.closest('.st-col'), tip = col?.closest('.st-sec')?.querySelector('.st-tip')
  if (col && tip) tip.textContent = col.dataset.tip
})
$('home-stats').addEventListener('click', () => navigate({ name: 'stats' }))

// ── Historial: lo que escuchaste (30 s o más, como en las estadísticas), por día ──
const HISTORY_CTX = { key: 'history:', title: 'Historial' }
let historyShown = 60   // escuchas que se pintan al abrir (con 300 de golpe tardaba); al bajar se agregan más
function historyDayName(ts) {
  const d = new Date(ts), today = new Date()
  const diff = Math.round((new Date(today.toDateString()) - new Date(d.toDateString())) / 864e5)
  if (diff === 0) return 'Hoy'
  if (diff === 1) return 'Ayer'
  const txt = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== today.getFullYear() && { year: 'numeric' }) })
  return txt.charAt(0).toUpperCase() + txt.slice(1)
}
function buildHistory() {
  const rows = []
  for (let i = listens.length - 1; i >= 0 && rows.length < historyShown; i--) {
    const [p, ts, secs] = listens[i]
    const song = songByPath.get(p)
    if (song && secs >= 30) rows.push({ song, ts })
  }
  const days = []
  for (const r of rows) {
    const name = historyDayName(r.ts)
    if (days[days.length - 1]?.name !== name) days.push({ name, rows: [] })
    days[days.length - 1].rows.push(r)
  }
  const hour = ts => new Date(ts).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })
  const img = src => `<div class="st-img">${src ? `<img src="${src}" alt="" loading="lazy">` : svg(I.note)}</div>`
  const more = rows.length === historyShown && listens.length > historyShown
  $('history').innerHTML = `<h1 class="st-title">Historial</h1>` + (days.length ? days.map((d, di) => `
    <section class="st-sec hist-day">
      <h2>${esc(d.name)}<small>${nSongs(d.rows.length)}</small></h2>
      ${d.rows.map((r, ri) => `<button class="st-row${r.song === currentSong ? ' playing' : ''}" data-day="${di}" data-i="${ri}">${img(r.song.cover)}
        <div class="st-txt"><b>${esc(r.song.title)}</b><span>${esc(r.song.artist || '')}</span></div><em>${hour(r.ts)}</em></button>`).join('')}
    </section>`).join('') + (more ? '<button class="chip hist-more" id="hist-more">Ver más</button>' : '')
    : '<p class="st-empty">Todavía no hay nada en tu historial. Cada canción se guarda aquí cuando la oyes 30 segundos.</p>')
  $('history')._days = days
  const moreBtn = $('hist-more')
  if (moreBtn) histObs.observe(moreBtn)
  else historyShown = Math.max(60, historyShown)
}
// Al llegar cerca del final se cargan más solas (sin tener que tocar "Ver más")
function historyMore() {
  const y = $('history-scroll').scrollTop
  historyShown += 120
  buildHistory()
  $('history-scroll').scrollTop = y
}
const histObs = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { histObs.disconnect(); historyMore() } }, { root: $('history-scroll'), rootMargin: '600px' })
$('history').addEventListener('click', e => {
  if (e.target.closest('#hist-more')) { historyMore(); return }
  const row = e.target.closest('[data-day]')
  if (!row) return
  const day = $('history')._days[+row.dataset.day]
  // Suena esa canción y después las que siguieron ese día, en el orden en que las oíste
  const list = day.rows.slice(0, +row.dataset.i + 1).reverse().map(r => r.song)
  playList(list, 0, HISTORY_CTX)
})
$('stats').addEventListener('click', e => { if (e.target.closest('#st-history')) navigate({ name: 'history' }) })
function fillHomeStats() {
  fillHomeWrap()
  const d = statsData('week')
  $('home-stats').innerHTML = `<div class="sc-num"><b>${fmtMin(d.total)}</b><span>min esta semana</span></div>
    <div class="sc-txt">${d.topArtists[0] ? `Tu artista #1: <b>${esc(d.topArtists[0].name)}</b>` : 'Tus canciones, artistas y géneros'}<span>Ver tus estadísticas</span></div>`
}

// Qué tanto la escuchas últimamente (las escuchas viejas pesan menos)
function affinity(s) {
  const p = plays[s.path]
  return p ? p.n * Math.exp(-(Date.now() - p.last) / (21 * 864e5)) : 0
}

// ── Lo que Nat aprende de ti ──────────────────────────────────────────────────
// skip: canciones que quitas rápido · ask: géneros, moods y artistas que le pides · vibe: estilos que
// le cambias con "Cambiar". Cada cosa pesa menos con el tiempo (a los 30 días ya casi no cuenta)
let taste = load('taste', { skip: {}, ask: {}, vibe: {} })
const tasteNow = e => e ? e.n * Math.exp(-(Date.now() - e.last) / (30 * 864e5)) : 0
function tasteAdd(kind, key, d = 1) {
  if (!key) return
  const box = taste[kind] || (taste[kind] = {})
  const n = Math.max(0, tasteNow(box[key]) + d)
  if (n < 0.05) delete box[key]
  else box[key] = { n, last: Date.now() }
  // (sólo lo más reciente: no crece sin fin)
  const keys = Object.keys(box)
  if (keys.length > 400) keys.sort((a, b) => box[a].last - box[b].last).slice(0, keys.length - 400).forEach(k => delete box[k])
  save('taste', taste)
}
// La quitaste antes de los 30 s (o de la mitad si es corta): cuenta como "no me gusta mucho"
function noteSkip() {
  const s = currentSong, t = audio.currentTime || 0, d = getDur() || s?.duration || 0
  if (!s || audio.paused || t < 1 || t >= Math.min(30, d * 0.5)) return
  tasteAdd('skip', songKey(s))
}
// Peso extra (o menos) de una canción por lo que has hecho con ella y lo que le has pedido a Nat
function tasteFactor(s) {
  const skips = tasteNow(taste.skip[songKey(s)])
  const asked = splitArtists(s.artist).reduce((a, x) => a + tasteNow(taste.ask['a:' + fold(x)]), 0) +
    (s.genres || []).reduce((a, g) => a + tasteNow(taste.ask[g]), 0) * 0.5
  return (1 + 0.5 * Math.log1p(asked)) / (1 + skips)
}
// Para elegir estilo: más lo que pides, menos lo que siempre cambias
function vibeTaste(key) {
  const base = key.split('+')[0]
  const asked = tasteNow(taste.ask[key]) + tasteNow(taste.ask[base])
  const changed = tasteNow(taste.vibe[key]) + 0.5 * tasteNow(taste.vibe[base])
  return (1 + 0.6 * Math.log1p(asked)) / (1 + 0.7 * changed)
}

function weightedPick(items, weight) {
  const ws = items.map(weight)
  let r = Math.random() * ws.reduce((a, b) => a + b, 0)
  for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i] }
  return items[items.length - 1]
}

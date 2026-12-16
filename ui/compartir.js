// Compartir una canción como imagen (para historias o estados): portada, título y, si quieres, un
// pedazo de la letra que eliges tocando las líneas (hasta 4), con los colores de la portada.
const loadImage = src => new Promise(r => {
  if (!src) return r(null)
  const i = new Image(); i.crossOrigin = 'anonymous'
  i.onload = () => r(i); i.onerror = () => r(null); i.src = src
})
// Color de fondo sacado de la portada (más oscuro para que se lea el texto blanco)
function coverTone(img) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 12
    const x = c.getContext('2d'); x.drawImage(img, 0, 0, 12, 12)
    const d = x.getImageData(0, 0, 12, 12).data
    let r = 0, g = 0, b = 0, n = 0
    for (let i = 0; i < d.length; i += 4) { const sat = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); const w = 1 + sat / 40; r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; n += w }
    const k = 0.62
    return `rgb(${Math.round(r / n * k)},${Math.round(g / n * k)},${Math.round(b / n * k)})`
  } catch { return null }
}

async function songCardCanvas(song, lines) {
  const W = 1080, H = 1920, c = document.createElement('canvas')
  c.width = W; c.height = H
  const x = c.getContext('2d')
  const cover = await loadImage(song.cover)
  const tone = (cover && coverTone(cover)) || '#3a2a5a'
  const bg = x.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, tone); bg.addColorStop(1, '#0b0b0b')
  x.fillStyle = bg; x.fillRect(0, 0, W, H)
  const font = getComputedStyle(document.body).fontFamily
  const wrap = (t, px, maxW, weight) => {
    x.font = `${weight} ${px}px ${font}`
    const out = []; let cur = ''
    for (const w of String(t).split(/\s+/)) { const test = cur ? cur + ' ' + w : w; if (x.measureText(test).width > maxW && cur) { out.push(cur); cur = w } else cur = test }
    if (cur) out.push(cur)
    return out
  }
  // Panel (como la tarjeta de letra de Spotify): portada chica + título arriba y la letra grande
  const pad = 90, cardX = 80, cardW = W - 160
  const lyr = lines.length ? lines.flatMap(l => wrap(l, 64, cardW - 2 * pad, 800)) : []
  const big = !lyr.length
  const coverSize = big ? 640 : 150
  const titleL = wrap(song.title, big ? 66 : 44, cardW - 2 * pad - (big ? 0 : coverSize + 30), 800).slice(0, 2)
  const cardH = big ? 1260 : 120 + coverSize + 60 + lyr.length * 84 + 80
  const cardY = Math.max(140, (H - cardH) / 2 - 40)
  x.fillStyle = 'rgba(255,255,255,.08)'
  x.beginPath(); x.roundRect(cardX, cardY, cardW, cardH, 40); x.fill()
  const drawCover = (cx, cy, size) => {
    x.save(); x.beginPath(); x.roundRect(cx, cy, size, size, 18); x.clip()
    if (cover) x.drawImage(cover, cx, cy, size, size); else { x.fillStyle = 'rgba(255,255,255,.15)'; x.fillRect(cx, cy, size, size) }
    x.restore()
  }
  x.fillStyle = '#fff'; x.textAlign = 'left'
  if (big) {
    drawCover((W - coverSize) / 2, cardY + 100, coverSize)
    let y = cardY + 100 + coverSize + 110
    x.textAlign = 'center'
    x.font = `800 66px ${font}`; for (const t of titleL) { x.fillText(t, W / 2, y); y += 80 }
    x.font = `500 44px ${font}`; x.fillStyle = 'rgba(255,255,255,.75)'; x.fillText(song.artist || '', W / 2, y + 10)
  } else {
    const cx = cardX + pad, cy = cardY + 100
    drawCover(cx, cy, coverSize)
    let ty = cy + 60 - (titleL.length - 1) * 24
    x.font = `800 44px ${font}`; for (const t of titleL) { x.fillText(t, cx + coverSize + 30, ty); ty += 52 }
    x.font = `500 36px ${font}`; x.fillStyle = 'rgba(255,255,255,.75)'; x.fillText(song.artist || '', cx + coverSize + 30, ty + 6)
    x.fillStyle = '#fff'; x.font = `800 64px ${font}`
    let y = cy + coverSize + 120
    for (const t of lyr) { x.fillText(t, cx, y); y += 84 }
  }
  x.textAlign = 'center'; x.font = `800 34px ${font}`; x.fillStyle = 'rgba(255,255,255,.7)'
  x.fillText('SPOTIDOWN', W / 2, H - 120)
  return c
}

let shareState = null
function openShareSong(song) {
  if (!song) return
  closeShareSong()
  const lines = (song === currentSong && lyricLines.length ? lyricLines : parseLrc(song.lyrics || '')).map(l => l.text)
  const plain = !lines.length && song.lyrics ? song.lyrics.split('\n').map(t => t.trim()).filter(t => t && !/^\[/.test(t)) : []
  const all = lines.length ? lines : plain
  const el = document.createElement('div')
  el.className = 'share-ov'
  el.innerHTML = `<div class="sh-top"><button class="sh-x" aria-label="Cerrar">${svg(CLOSE_ICON, 26)}</button><b>Compartir</b><span></span></div>
    <div class="sh-prev"><div class="sh-card"></div></div>
    ${all.length ? `<p class="sh-hint">Toca hasta 4 líneas de la letra para ponerlas en la tarjeta</p>
    <div class="sh-lines">${[...new Set(all)].slice(0, 120).map(t => `<button class="sh-line">${esc(t)}</button>`).join('')}</div>` : ''}
    <div class="sh-acts"><button class="wr-btn" id="sh-go">${svg(window.SHARE_ICON, 20)}<span>Compartir</span></button></div>`
  document.body.append(el)
  shareState = { el, song, picked: [] }
  const redraw = async () => {
    const my = shareState
    const c = await songCardCanvas(song, my.picked)
    if (shareState !== my) return
    const box = el.querySelector('.sh-card'); box.innerHTML = ''; box.append(c); my.canvas = c
  }
  el.addEventListener('click', e => {
    if (e.target.closest('.sh-x')) { closeShareSong(); return }
    const line = e.target.closest('.sh-line')
    if (line) {
      const t = line.textContent, p = shareState.picked, i = p.indexOf(t)
      if (i >= 0) p.splice(i, 1); else if (p.length < 4) p.push(t); else { notify('Hasta 4 líneas'); return }
      // en el orden de la canción
      const order = [...el.querySelectorAll('.sh-line')].map(b => b.textContent)
      p.sort((a, b) => order.indexOf(a) - order.indexOf(b))
      el.querySelectorAll('.sh-line').forEach(b => b.classList.toggle('on', p.includes(b.textContent)))
      redraw(); return
    }
    if (e.target.closest('#sh-go') && shareState.canvas) {
      const name = `${song.title}`.replace(/[^\w\sáéíóúñü-]/gi, '').trim().slice(0, 40) || 'cancion'
      shareCanvas(shareState.canvas, `${name}.png`, `${song.title} · ${song.artist || ''}`)
    }
  })
  redraw()
}
function closeShareSong() {
  if (!shareState) return
  shareState.el.remove()
  shareState = null
}

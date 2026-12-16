// Traducir la letra (como Apple Music): cada línea con su traducción abajo, más chica. Con el
// traductor gratis de Google (sin cuenta). El botón sólo sale si la letra no está en español; si lo
// dejas prendido, las siguientes canciones en otro idioma se traducen solas.
let lyrTrOn = load('lyrTr', false)
const lyrTrCache = new Map()   // texto de la letra → { lang, lines }
let lyrTrRun = 0

async function translateLines(lines) {
  const key = lines.join('\n')
  if (lyrTrCache.has(key)) return lyrTrCache.get(key)
  // en pedazos (la dirección no aguanta textos muy largos); cada línea se separa con \n
  const chunks = [[]]
  let len = 0
  for (const l of lines) { if (len + l.length > 1500 && chunks.at(-1).length) { chunks.push([]); len = 0 } chunks.at(-1).push(l); len += l.length + 1 }
  const out = []
  let lang = ''
  for (const c of chunks) {
    const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=' + encodeURIComponent(c.join('\n')))
    if (!r.ok) throw new Error('traductor ' + r.status)
    const d = await r.json()
    lang ||= d[2] || ''
    const text = (d[0] || []).map(x => x[0] || '').join('')
    const parts = text.split('\n')
    for (let i = 0; i < c.length; i++) out.push((parts[i] || '').trim())
  }
  const res = { lang, lines: out }
  lyrTrCache.set(key, res)
  return res
}

const lyricEls = () => [...$('lyrics-inner').querySelectorAll('.lyric-line')]
function clearLyricTr() { $('lyrics-inner').querySelectorAll('.lyric-tr').forEach(e => e.remove()) }

// ¿La letra está en otro idioma? (se pregunta con las primeras líneas; así sale o no el botón)
async function checkLyricLang() {
  const my = ++lyrTrRun
  const btn = $('lyr-tr-btn')
  const els = lyricEls()
  btn.hidden = true
  if (!els.length) return
  const texts = els.map(e => e.firstChild?.textContent || e.textContent)
  try {
    const head = await translateLines(texts.slice(0, 4))
    if (my !== lyrTrRun) return
    if (!head.lang || head.lang.startsWith('es')) return
    btn.hidden = false
    if (lyrTrOn) showLyricTr(my)
  } catch {}
}

async function showLyricTr(my = lyrTrRun) {
  const els = lyricEls()
  if (!els.length) return
  const texts = els.map(e => e.firstChild?.textContent || e.textContent)
  $('lyr-tr-btn').classList.add('busy')
  try {
    const r = await translateLines(texts)
    if (my !== lyrTrRun || !lyrTrOn) return
    clearLyricTr()
    els.forEach((e, i) => {
      const t = r.lines[i]
      if (!t || t.toLowerCase() === texts[i].toLowerCase()) return
      const s = document.createElement('span')
      s.className = 'lyric-tr'
      s.textContent = t
      e.append(s)
    })
  } catch { notify('No se pudo traducir la letra (¿hay internet?)') }
  finally { $('lyr-tr-btn').classList.remove('busy') }
}

{
  const b = document.createElement('button')
  b.id = 'lyr-tr-btn'
  b.className = 'lyr-tr-btn' + (lyrTrOn ? ' on' : '')
  b.hidden = true
  b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12.87 15.07-2.54-2.51.03-.03A17.52 17.52 0 0 0 14.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7 1.62-4.33L19.12 17h-3.24z"/></svg><span>Traducir</span>'
  b.addEventListener('click', () => {
    lyrTrOn = !lyrTrOn
    save('lyrTr', lyrTrOn)
    b.classList.toggle('on', lyrTrOn)
    if (lyrTrOn) showLyricTr(); else clearLyricTr()
  })
  $('view-lyrics').append(b)
  // Letra nueva (otra canción, o la que llega de internet): se vuelve a revisar el idioma
  let t = null
  new MutationObserver(muts => {
    if (muts.every(m => [...m.addedNodes, ...m.removedNodes].every(n => n.classList?.contains('lyric-tr')))) return
    clearTimeout(t); t = setTimeout(checkLyricLang, 400)
  }).observe($('lyrics-inner'), { childList: true })
}

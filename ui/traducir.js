// Traducir la letra (como Apple Music): cada línea con su traducción abajo, más chica. Con el
// traductor gratis de Google (sin cuenta). El botón sólo sale si la letra no está en español; si lo
// dejas prendido, las siguientes canciones en otro idioma se traducen solas.
let lyrTrOn = load('lyrTr', false)
const lyrTrCache = new Map()   // texto de la letra → { lang, lines }
let lyrTrRun = 0

// Idioma de la letra por sus palabras más comunes (para MyMemory, que necesita saberlo)
const LANG_WORDS = {
  es: 'que el la de y mi tu no me te lo en yo por con un una es se si pero como mas más amor quiero', en: "the you i and my me to it is in your a of on don't i'm love be we all oh baby that",
  pt: 'você voce não nao eu meu minha com uma pra tá ta sou muito saudade', fr: "je tu et le les pas mon moi est c'est une dans pour", it: 'io sei che non il della per sono mio ti amo',
}
const LANG_SETS = Object.fromEntries(Object.entries(LANG_WORDS).map(([k, v]) => [k, new Set(v.split(' '))]))
function guessLang(lines) {
  const score = Object.fromEntries(Object.keys(LANG_SETS).map(k => [k, 0]))
  for (const w of lines.join(' ').toLowerCase().match(/[\p{L}']+/gu) || []) for (const k in LANG_SETS) if (LANG_SETS[k].has(w)) score[k]++
  const [best, n] = Object.entries(score).sort((a, b) => b[1] - a[1])[0]
  return n ? best : ''
}
// MyMemory (servicio público de traducción, sin cuenta): una línea por consulta, sin repetir el coro
let lyrLangHint = ''
async function translateMyMemory(lines, lang) {
  if (!lang) lang = guessLang(lines) || lyrLangHint
  if (!lang || lang === 'es') return { lang: lang || 'es', lines: lines.map(() => '') }
  const uniq = [...new Set(lines)], tr = new Map()
  for (let i = 0; i < uniq.length; i += 4) {
    await Promise.all(uniq.slice(i, i + 4).map(async l => {
      const d = await (await fetch(`https://api.mymemory.translated.net/get?langpair=${lang}|es&q=` + encodeURIComponent(l.slice(0, 450)))).json()
      if (d?.responseStatus === 200) tr.set(l, String(d.responseData?.translatedText || ''))
    }))
  }
  return { lang, lines: lines.map(l => tr.get(l) || '') }
}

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
    // Google a veces no deja (en el iPhone contesta "demasiadas consultas"): entonces MyMemory
    const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=' + encodeURIComponent(c.join('\n'))).catch(() => null)
    if (!r?.ok) { const res = await translateMyMemory(lines); lyrTrCache.set(key, res); return res }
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
  lyrLangHint = guessLang(texts)
  if (lyrLangHint === 'es') return   // en español: ni se pregunta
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

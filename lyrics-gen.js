// Letra generada con Whisper (como subtítulos): lo que sale de whisper-worker.js son palabras con
// tiempo [{ text, t, e }]. Aquí se limpian, y con eso:
//   - si ya hay letra sin tiempos (de lrclib o tuya): align() le pone a cada línea el tiempo en que se
//     canta (el texto queda igual: sólo se toman los tiempos de Whisper)
//   - si no hay letra: toLines() arma las líneas como subtítulos
// Todo regresa LRC ([mm:ss.xx]línea), lo que entiende la vista de la letra.

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9ñ ]+/g, ' ').split(/\s+/).filter(Boolean)

// Frases que Whisper inventa (lo entrenaron con subtítulos de internet) y nunca son letra
const JUNK = /(subt[ií]tulos|amara\.?org|suscr[ií]bete|gracias por ver)/i

// Fuera alucinaciones y la misma palabra 4+ veces seguidas ("eh, eh, eh, eh…" en los instrumentales)
function cleanWords(words) {
  const ws = words.filter(w => w && String(w.text || '').trim()).map(w => ({ text: String(w.text).trim(), t: +w.t || 0, e: w.e == null ? (+w.t || 0) + 0.3 : +w.e }))
  // una frase inventada se quita completa: desde "Subtítulos…" hasta "Amara.org" (máximo 8 palabras)
  const out = []
  for (let i = 0; i < ws.length; i++) {
    if (JUNK.test(ws[i].text)) {
      const end = ws.slice(i, i + 8).findIndex(w => /amara|\.org|ver$/i.test(w.text))
      if (end > 0) i += end
      continue
    }
    out.push(ws[i])
  }
  const res = []
  for (const w of out) {
    const k = norm(w.text).join(' ')
    let run = 0
    for (let j = res.length - 1; j >= 0 && norm(res[j].text).join(' ') === k; j--) run++
    if (k && run >= 3) continue
    res.push(w)
  }
  return res
}

// Qué tanto se parecen dos palabras (0 si nada): Whisper escribe "jodió" como "odió", "dringos" por "gringos"
function sim(a, b) {
  if (a === b) return 1
  if (a.length < 3 || b.length < 3) return 0
  const n = a.length, m = b.length
  let prev = Array.from({ length: m + 1 }, (_, j) => j)
  for (let i = 1; i <= n; i++) {
    const cur = [i]
    for (let j = 1; j <= m; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  const r = 1 - prev[m] / Math.max(n, m)
  return r >= 0.6 ? r : 0
}

// lines: [texto] de la letra correcta; words: lo de Whisper (ya limpio) → [{ t, text }]
// Alineación global (como la de dos secuencias de ADN): las palabras parecidas cuentan a favor; saltarse
// palabras de Whisper (lo que inventó o repitió) cuesta poco, saltarse letra cuesta más
function align(lines, words) {
  const W = words.flatMap(w => norm(w.text).map(x => ({ w: x, t: w.t })))
  const L = lines.map(text => ({ text, words: norm(text) }))
  const A = L.flatMap(l => l.words)
  const n = A.length, m = W.length, GAP = -0.4
  const S = Array.from({ length: n + 1 }, () => new Float32Array(m + 1))
  const P = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1))
  for (let i = 1; i <= n; i++) { S[i][0] = i * GAP; P[i][0] = 1 }
  for (let j = 1; j <= m; j++) { S[0][j] = j * GAP * 0.5; P[0][j] = 2 }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const s = sim(A[i - 1], W[j - 1].w)
    const d = S[i - 1][j - 1] + (s || -0.6), u = S[i - 1][j] + GAP, l = S[i][j - 1] + GAP * 0.5
    if (d >= u && d >= l) { S[i][j] = d; P[i][j] = 0 } else if (u >= l) { S[i][j] = u; P[i][j] = 1 } else { S[i][j] = l; P[i][j] = 2 }
  }
  const tOf = new Array(n).fill(null)
  for (let i = n, j = m; i > 0 && j > 0;) {
    if (P[i][j] === 0) { if (sim(A[i - 1], W[j - 1].w)) tOf[i - 1] = W[j - 1].t; i--; j-- }
    else if (P[i][j] === 1) i--
    else j--
  }
  // cada línea: el tiempo de su primera palabra encontrada (menos lo que tardan las de antes en la línea)
  const times = L.map(() => null)
  let k = 0
  L.forEach((l, li) => {
    for (let q = 0; q < l.words.length; q++, k++) if (times[li] == null && tOf[k] != null) times[li] = Math.max(0, tOf[k] - q * 0.3)
  })
  // las que no tuvieron ninguna: repartidas entre la anterior y la siguiente
  for (let i = 0; i < times.length; i++) {
    if (times[i] != null) continue
    let a = i - 1; while (a >= 0 && times[a] == null) a--
    let b = i + 1; while (b < times.length && times[b] == null) b++
    const ta = a >= 0 ? times[a] : 0, tb = b < times.length ? times[b] : ta + 4 * (i - a)
    times[i] = ta + (tb - ta) * (i - a) / (b - a)
  }
  for (let i = 1; i < times.length; i++) if (times[i] < times[i - 1]) times[i] = times[i - 1] + 0.1   // siempre en orden
  return L.map((l, i) => ({ t: times[i], text: l.text }))
}

// Sin letra: líneas como subtítulos. Se corta antes de una mayúscula (Whisper empieza así las frases),
// después de una nota sostenida (≥1 s) o una pausa (≥0.5 s), o a las 10 palabras; no deja líneas de
// 1-2 palabras sueltas, y los "eh, oh" seguidos van juntos en una
const INTERJ = /^(eh|oh|ah|uh|yeah|ey|hey|uoh|ooh|mm|na|la)[,.!]*$/i
function toLines(words) {
  const lines = []
  let cur = []
  const push = () => { if (cur.length) lines.push(cur); cur = [] }
  for (const w of words) {
    const prev = cur[cur.length - 1]
    const startsNew = /^\p{Lu}/u.test(w.text) && !/^(I|Baby)\b/.test(w.text)
    if (cur.length >= 3 && (startsNew || (prev && (prev.e - prev.t >= 1 || w.t - prev.e >= 0.5)))) push()
    else if (cur.length >= 10) push()
    cur.push(w)
    if (/[.?!]$/.test(w.text) && cur.length >= 3) push()
  }
  push()
  const allInterj = ws => ws.every(x => INTERJ.test(x.text))
  const out = []
  for (const l of lines) {
    const last = out[out.length - 1]
    if (last && ((l.length <= 2 && l[0].t - last[last.length - 1].e < 2) || (allInterj(l) && allInterj(last)))) last.push(...l)
    else out.push([...l])
  }
  return out.map(l => ({ t: l[0].t, text: l.map(x => x.text).join(' ').replace(/^\p{Ll}/u, c => c.toUpperCase()) }))
}

const stamp = s => { const t = Math.max(0, s); return `[${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}]` }
const toLrc = lines => lines.map(l => stamp(l.t) + l.text).join('\n')
const isSynced = text => /^\s*\[\d{1,2}:\d{2}[.:]\d{2,3}\]/m.test(String(text || ''))
// Las líneas de una letra sin tiempos (sin vacías ni [Coro], [Verso]…)
const plainLines = text => String(text || '').split('\n').map(l => l.trim()).filter(l => l && !/^\[[^\]]*\]$/.test(l))

// palabras de Whisper (+ letra sin tiempos opcional) → LRC, o null si no salió nada
function buildLrc(words, plain) {
  const clean = cleanWords(words)
  if (!clean.length) return null
  const lines = plainLines(plain)
  return toLrc(lines.length && !isSynced(plain) ? align(lines, clean) : toLines(clean))
}

module.exports = { cleanWords, align, toLines, toLrc, isSynced, plainLines, buildLrc, norm }

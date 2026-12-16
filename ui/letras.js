// Letras: sincronizadas, a mano y generadas con Whisper. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Lyrics ────────────────────────────────────────────────────────────────────
const LRC_RE  = /\[(\d{1,2}):(\d{2})[.:](\d{2,3})\](.*)/
const META_RE = /^\[(?:ti|ar|al|by|offset|length|re|ve):/i

function parseLrc(text) {
  const lines = []
  for (const raw of text.split('\n')) {
    const t = raw.trim()
    if (META_RE.test(t)) continue
    const m = LRC_RE.exec(t)
    if (!m) continue
    const ms   = Math.round(parseFloat('0.' + m[3]) * 1000)
    const time = parseInt(m[1]) * 60 + parseInt(m[2]) + ms / 1000
    const lyric = m[4].trim()
    if (lyric) lines.push({ time, text: lyric, el: null })
  }
  return lines.sort((a, b) => a.time - b.time)
}

function buildLyrics(raw, { loading = false } = {}) {
  const inner = $('lyrics-inner')
  inner.innerHTML = ''
  $('lyrics-scroll').scrollTop = 0   // la letra nueva empieza arriba aunque la anterior estuviera abajo
  curLyric   = -1
  lyricLines = []

  const text = (typeof raw === 'string' ? raw : '').trim()

  $('lyr-edit').hidden = !text
  if (!text) {
    $('np-lyrics').hidden = true
    if (loading) { inner.innerHTML = '<div class="no-lyrics">Buscando la letra…</div>'; return }
    if (lyrGen && lyrGen.song === currentSong) {
      inner.innerHTML = '<div class="no-lyrics">Generando la letra…<small>Whisper está escuchando la canción; aparece aquí en cuanto termine.</small></div>'
      return
    }
    const why = !currentSong ? ''
      : lyrGenNone.has(currentSong.path) ? 'No se oye que canten: parece instrumental.'
      : currentSong.lyricsWaiting && lyrGen ? `La genero en cuanto termine la de «${esc(lyrGen.song.title)}».`
    : currentSong.lyricsSoon ? 'Si la sigues escuchando, en unos segundos la empiezo a generar.' : ''
    inner.innerHTML = `<div class="no-lyrics">Esta canción no tiene letra.${why ? `<small>${why}</small>` : ''}</div>`
    return
  }
  const editEnd = () => {
    const wrap = document.createElement('div')
    const b = document.createElement('button')
    b.className = 'lyric-edit-end'
    b.textContent = 'Cambiar letra'
    b.addEventListener('click', () => openLyricsEditor(currentSong, 'find'))
    wrap.appendChild(b)
    // letra sin tiempos: Whisper le pone los tiempos (se va pintando con la canción)
    if (!lyricLines.length) {
      const g = document.createElement('button')
      g.className = 'lyric-edit-end'
      g.textContent = 'Sincronizar con la canción'
      g.addEventListener('click', () => generateLyrics(currentSong, text))
      wrap.appendChild(g)
    }
    inner.appendChild(wrap)
  }

  lyricLines = parseLrc(text)
  const sample = (lyricLines.length ? lyricLines.map(l => l.text) : text.split('\n').map(x => x.trim()))
    .filter(t => t && !/^\[/.test(t)).slice(0, 4)
  $('np-lyrics').hidden = !sample.length
  $('np-lyrics-text').innerHTML = sample.map(t => `<div>${esc(t)}</div>`).join('')

  // Sin timestamps — mostrar como texto plano
  if (!lyricLines.length) {
    text.split('\n').forEach(line => {
      const t = line.trim()
      if (!t) return
      const d = document.createElement('div')
      d.className = 'lyric-line plain'
      d.textContent = t
      inner.appendChild(d)
    })
    editEnd()
    return
  }

  // LRC sincronizada
  for (const l of lyricLines) {
    const d = document.createElement('div')
    d.className = 'lyric-line'
    d.textContent = l.text
    d.addEventListener('click', () => { mixer.cancel(); audio.currentTime = l.time; syncLyrics(l.time) })
    inner.appendChild(d)
    l.el = d
  }
  editEnd()
}

// Canción de tu carpeta sin letra en el archivo: se busca en lrclib (una vez por canción; lo que
// encuentra, o que no hay, queda guardado y no se vuelve a pedir)
function fetchLyricsFor(song) {
  if (!song || song.online || !api.netLyrics) return
  if (song.lyricsTried) { if (!song.lyrics) autoGenerateLyrics(song); return }   // ya se buscó y no estaba
  song.lyricsTried = true
  if (song === currentSong) buildLyrics('', { loading: true })
  api.netLyrics(song).then(lrc => {
    if (lrc) song.lyrics = lrc
    if (song === currentSong) buildLyrics(song.lyrics || '')
    if (!lrc) autoGenerateLyrics(song)
  }).catch(() => { if (song === currentSong) buildLyrics(song.lyrics || '') })
}

// ── Poner la letra a mano ─────────────────────────────────────────────────────
// Se busca en lrclib mientras escribes (sin botón) y se escoge una, o se pega. Se guarda aparte
// (my-lyrics.json): tus archivos de música no se tocan
let lyrEdit = null
async function openLyricsEditor(song, mode = 'find') {
  if (!song) return
  lyrEdit = { song, seq: 0, timer: 0 }
  $('lyr-modal-title').textContent = 'Letra de ' + (song.title || 'esta canción')
  $('lyr-q-title').value = song.title || ''
  $('lyr-q-artist').value = song.artist || ''
  $('lyr-results').innerHTML = ''
  $('lyr-msg').textContent = ''
  $('lyr-msg').classList.remove('err')
  const mine = await api.myLyrics(song.path).catch(() => null)
  $('lyr-text').value = mine || song.lyrics || ''
  $('lyr-remove').hidden = !mine
  $('lyr-modal').hidden = false
  ;(mode === 'write' ? $('lyr-text') : $('lyr-q-title')).focus()
  lyricsSearch()
}
function closeLyricsEditor() {
  if (lyrEdit) clearTimeout(lyrEdit.timer)
  lyrEdit = null
  $('lyr-modal').hidden = true
}
async function lyricsSearch() {
  const ed = lyrEdit
  if (!ed) return
  const seq = ++ed.seq
  const title = $('lyr-q-title').value.trim(), artist = $('lyr-q-artist').value.trim()
  const msg = $('lyr-msg'), box = $('lyr-results')
  msg.classList.remove('err')
  if (!title && !artist) { msg.textContent = ''; box.innerHTML = ''; return }
  msg.textContent = 'Buscando…'
  let list
  try { list = await api.findLyrics({ title, artist, duration: ed.song.duration || getDurOf(ed.song) }) }
  catch (e) {
    if (lyrEdit !== ed || seq !== ed.seq) return
    msg.textContent = 'No se pudo buscar: ' + (/fetch failed|ENOTFOUND|no contestó/i.test(e.message) ? 'sin conexión' : e.message)
    msg.classList.add('err')
    return
  }
  if (lyrEdit !== ed || seq !== ed.seq) return   // ya se escribió otra cosa
  msg.textContent = list.length ? 'Escoge una (las de duración parecida van primero):' : 'No encontré nada con eso. Prueba con otro nombre o pégala abajo.'
  box.innerHTML = ''
  for (const r of list) {
    const b = document.createElement('button')
    b.className = 'lyr-result'
    b.innerHTML = `<span><b>${esc(r.title)}</b><small>${esc([r.artist, r.album].filter(Boolean).join(' · '))}</small></span>
      <em>${r.duration ? fmtTime(r.duration) : ''}</em><em class="${r.synced ? 'sync' : ''}">${r.synced ? 'Sincronizada' : 'Sólo texto'}</em>`
    b.addEventListener('click', () => {
      for (const x of box.children) x.classList.toggle('sel', x === b)
      $('lyr-text').value = r.text
    })
    box.appendChild(b)
  }
}
const getDurOf = song => (song === currentSong && isFinite(audio.duration) ? audio.duration : 0)
for (const id of ['lyr-q-title', 'lyr-q-artist']) {
  $(id).addEventListener('input', () => {
    if (!lyrEdit) return
    clearTimeout(lyrEdit.timer)
    lyrEdit.timer = setTimeout(lyricsSearch, 450)
  })
}
// Muestra la letra que le quedó a la canción (la tuya, o si la quitaste, la de siempre)
async function applyLyrics(song, text) {
  song.lyrics = text || ''
  if (!text) {
    song.lyricsTried = false
    if (song.online) song.lyrics = (await api.netLyrics(song).catch(() => null)) || ''
    else {
      const meta = await api.readMeta(song.path).catch(() => null)
      song.lyrics = meta?.lyrics || ''
    }
  }
  if (song === currentSong) {
    buildLyrics(song.lyrics)
    if (!song.lyrics) fetchLyricsFor(song)
  }
}
async function saveLyrics(text) {
  const ed = lyrEdit
  if (!ed) return
  $('lyr-save').disabled = true
  try {
    const saved = await api.setLyrics(ed.song.path, text)
    closeLyricsEditor()
    await applyLyrics(ed.song, saved)
    notify(saved ? 'Letra guardada' : 'Letra quitada', ed.song.title || '')
  } catch (e) {
    $('lyr-msg').textContent = 'No se pudo guardar: ' + e.message
    $('lyr-msg').classList.add('err')
  } finally { $('lyr-save').disabled = false }
}
// ── Generar la letra con Whisper (como subtítulos) ──
// plain: la letra sin tiempos que ya hay (sólo se le ponen los tiempos), o '' para escribirla desde cero
let lyrGen = null   // { song, stage, pct }
function showGenPill() {
  const pill = $('lyr-gen-pill')
  if (!lyrGen) { pill.hidden = true; return }
  const { stage, pct, plain } = lyrGen
  pill.textContent = stage === 'model' ? `Preparando el modelo de voz (la primera vez se baja, ~240 MB)… ${pct}%`
    : stage === 'read' ? 'Leyendo el audio…'
    : `${plain ? 'Sincronizando' : 'Escuchando la letra de'} «${lyrGen.song.title}»… ${pct || 0}%`
  pill.hidden = false
}
api.onLyricsGenProgress?.(d => { if (lyrGen && d.path === lyrGen.song.path) { lyrGen.stage = d.stage; lyrGen.pct = d.pct; showGenPill() } })
// El audio de la canción a 16 kHz mono (lo que oye Whisper), decodificado por el navegador
async function songPcm(song) {
  let bytes
  if (song.online) {
    const r = await netStreamFor(song)
    bytes = await (await fetch(r.url)).arrayBuffer()   // spotidown://net/…: espera a que esté completa
  } else {
    const b = await api.readAudio(song.path)
    bytes = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
  }
  const buf = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes)
  const pcm = new Float32Array(buf.length)
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c)
    for (let i = 0; i < ch.length; i++) pcm[i] += ch[i] / buf.numberOfChannels
  }
  return pcm
}
// Las que Whisper escuchó y no tenían voz (instrumentales): no se vuelven a intentar
const lyrGenNone = new Set(JSON.parse(localStorage.getItem('sd.lyrGenNone') || '[]'))
// Sin letra en ningún lado: se genera sola mientras suena (una a la vez; si ya hay otra en camino, esta
// se genera la próxima vez que suene)
// Arranca hasta que llevas 20 s oyéndola: si sólo vas pasando canciones, Whisper no se prende
const AUTO_LYRICS_AFTER = 20
let autoLyricsTimer = 0
function autoGenerateLyrics(song) {
  clearTimeout(autoLyricsTimer)
  if (!song || song !== currentSong || song.lyrics || lyrGenNone.has(song.path)) return
  if (lyrGen) { song.lyricsWaiting = true; if (song !== lyrGen.song) buildLyrics(''); return }   // en cuanto termine la otra
  song.lyricsWaiting = false
  if (audio.currentTime < AUTO_LYRICS_AFTER) {
    if (!song.lyricsSoon) { song.lyricsSoon = true; buildLyrics('') }
    autoLyricsTimer = setTimeout(() => autoGenerateLyrics(song), 1000)
    return
  }
  song.lyricsSoon = false
  generateLyrics(song, '', { auto: true })
}
async function generateLyrics(song, plain, { auto = false } = {}) {
  if (!song || !api.generateLyrics) return
  if (lyrGen) { if (!auto) notify('Ya estoy generando una letra', `Espera a que termine «${lyrGen.song.title}».`, 'err'); return }
  plain = String(plain || '').trim()
  lyrGen = { song, stage: 'read', pct: 0, plain: !!plain }
  showGenPill()
  if (song === currentSong) {
    if (!song.lyrics) buildLyrics('')   // "Generando la letra…"
    if (!auto && view.name !== 'lyrics') navigate({ name: 'lyrics' })
  }
  try {
    const pcm = await songPcm(song)
    const lrc = await api.generateLyrics(song.path, pcm, plain)
    song.lyrics = lrc || ''
    lyrGen = null
    if (song === currentSong) buildLyrics(song.lyrics)
    if (!auto) notify(plain ? 'Letra sincronizada' : 'Letra generada',
      plain ? `«${song.title}» ya se va pintando con la canción.` : `«${song.title}»: la escribió Whisper y puede tener errores; corrígela con "Cambiar letra".`)
  } catch (e) {
    lyrGen = null
    if (/no se oyó letra/.test(e.message)) {
      lyrGenNone.add(song.path)
      localStorage.setItem('sd.lyrGenNone', JSON.stringify([...lyrGenNone]))
    } else if (!auto) notify('No se pudo generar la letra', `${song.title}: ${e.message}.`, 'err')
    else console.warn('letra automática:', song.title, e.message)
    if (song === currentSong && !song.lyrics) buildLyrics('')
  } finally {
    lyrGen = null
    showGenPill()
    // la que está sonando esperaba su turno
    if (currentSong?.lyricsWaiting && currentSong !== song) autoGenerateLyrics(currentSong)
  }
}
$('lyr-gen').addEventListener('click', () => {
  const song = lyrEdit?.song, text = $('lyr-text').value
  closeLyricsEditor()
  // con letra sin tiempos en el cuadro: se sincroniza esa; si ya trae tiempos o está vacío, se escribe
  generateLyrics(song, /\[\d{1,2}:\d{2}/.test(text) ? '' : text)
})
$('lyr-save').addEventListener('click', () => saveLyrics($('lyr-text').value))
$('lyr-remove').addEventListener('click', () => saveLyrics(''))
$('lyr-cancel').addEventListener('click', closeLyricsEditor)
$('lyr-modal').addEventListener('click', e => { if (e.target === $('lyr-modal')) closeLyricsEditor() })
$('lyr-edit').addEventListener('click', () => openLyricsEditor(currentSong, 'find'))

// Lo que se está oyendo: el sonido sale del motor de audio un poco después de la posición del
// reproductor (~0.1 s en el celular), y sin esto la letra iba adelantada
const heardTime = () => Math.max(0, audio.currentTime - (audioCtx.state === 'running' ? (audioCtx.outputLatency || 0) + audioCtx.baseLatency : 0))

function syncLyrics(t, instant = false) {
  if (!lyricLines.length) return
  let idx = -1
  for (let i = 0; i < lyricLines.length; i++) {
    if (lyricLines[i].time <= t) idx = i
    else break
  }
  if (idx === curLyric) return
  curLyric = idx

  lyricLines.forEach((l, i) => {
    l.el.className = 'lyric-line' + (i < idx ? ' past' : i === idx ? ' cur' : '')
  })

  if (view.name !== 'lyrics' || idx < 0) return
  const el = lyricLines[idx].el
  const scroll = $('lyrics-scroll')
  // en escritorio la línea que suena queda a media pantalla, junto a la carátula
  const top = MOBILE_UI ? el.offsetTop - scroll.clientHeight * 0.3 : el.offsetTop - (scroll.clientHeight - el.offsetHeight) / 2
  scroll.scrollTo({ top, behavior: instant ? 'auto' : 'smooth' })
}

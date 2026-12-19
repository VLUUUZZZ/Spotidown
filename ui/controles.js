// Espectro, sliders, barra a 60 fps, eventos del audio y teclas multimedia. Parte de la interfaz (antes renderer.js): los archivos de ui/
// se cargan en orden desde index.html y comparten sus variables.
// ── Spectrum ──────────────────────────────────────────────────────────────────
const canvas   = $('spectrum')
const ctx2d    = canvas.getContext('2d')
const fftData  = new Uint8Array(analyser.frequencyBinCount)
const smoothed = new Float32Array(BAR_COUNT)

let _cW = 0, _cH = 0
let spectrumRafId = null

function drawSpectrum() {
  if (audio.paused) {
    ctx2d.clearRect(0, 0, _cW, _cH)
    spectrumRafId = null
    return
  }
  // escondido (en el celular no se muestra): no se dibuja en cada cuadro, sólo se revisa cada segundo
  if (!canvas.offsetWidth) { spectrumRafId = setTimeout(() => { spectrumRafId = null; drawSpectrum() }, 1000); return }
  spectrumRafId = requestAnimationFrame(drawSpectrum)

  const W = canvas.offsetWidth
  const H = canvas.offsetHeight
  if (!W || !H) return   // panel cerrado
  if (_cW !== W || _cH !== H) {
    canvas.width = _cW = W
    canvas.height = _cH = H
  }
  ctx2d.clearRect(0, 0, W, H)
  analyser.getByteFrequencyData(fftData)
  ctx2d.fillStyle = '#e8333c'

  const gap = 2
  const bw  = (W - gap * (BAR_COUNT - 1)) / BAR_COUNT
  const len = fftData.length

  for (let i = 0; i < BAR_COUNT; i++) {
    const lo = Math.floor(Math.pow(len * 0.8, i / BAR_COUNT))
    const hi = Math.ceil(Math.pow(len * 0.8, (i + 1) / BAR_COUNT))
    let peak = 0
    for (let j = lo; j < Math.min(hi, len); j++)
      if (fftData[j] > peak) peak = fftData[j]

    const target = peak / 255
    smoothed[i] = smoothed[i] > target
      ? smoothed[i] * 0.82
      : smoothed[i] * 0.25 + target * 0.75

    const bh = Math.max(smoothed[i] * H, 2)
    ctx2d.beginPath()
    ctx2d.roundRect(i * (bw + gap), H - bh, bw, bh, 2)
    ctx2d.fill()
  }
}

// ── Custom sliders ────────────────────────────────────────────────────────────
function makeSlider(trackId, onDrag, onRelease) {
  const track = $(trackId)
  const fill  = $(trackId.replace('track', 'fill'))
  const thumb = $(trackId.replace('track', 'thumb'))
  let dragging = false

  function pctFromEvent(e) {
    const r = track.getBoundingClientRect()
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))
  }

  function setVisual(pct) {
    fill.style.width = (pct * 100) + '%'
    thumb.style.left = (pct * 100) + '%'
  }

  // Pointer (dedo o mouse): con sólo eventos de mouse, en el celular la bolita no seguía el dedo
  track.style.touchAction = 'none'
  track.addEventListener('pointerdown', e => {
    if (e.button > 0) return
    dragging = true
    track.classList.add('drag')
    try { track.setPointerCapture(e.pointerId) } catch {}
    const p = pctFromEvent(e)
    setVisual(p)
    onDrag(p)
    e.preventDefault()
  })
  track.addEventListener('pointermove', e => {
    if (!dragging) return
    const p = pctFromEvent(e)
    setVisual(p)
    onDrag(p)
  })
  const end = e => {
    if (!dragging) return
    dragging = false
    track.classList.remove('drag')
    const p = pctFromEvent(e)
    setVisual(p)
    onRelease ? onRelease(p) : onDrag(p)
  }
  track.addEventListener('pointerup', end)
  track.addEventListener('pointercancel', end)
  // que arrastrar la barra no active los gestos de deslizar del reproductor (cambiar canción, cerrar)
  for (const ev of ['touchstart', 'touchmove']) track.addEventListener(ev, e => e.stopPropagation(), { passive: true })

  return { set: setVisual }
}

// Barra de progreso
const seekSlider = makeSlider(
  'seek-track',
  pct => {
    seeking = true
    $('t-cur').textContent = fmtTime(pct * getDur())
  },
  pct => {
    if (!currentSong) { seeking = false; return }
    mixer.cancel()
    audio.currentTime = pct * getDur()
    syncLyrics(heardTime())
    // la bolita se queda donde la soltaste hasta que la canción termine de brincar ahí (antes
    // regresaba un momento a la posición vieja y se veía trabada)
    const my = ++seekHold
    const done = () => { if (my === seekHold) seeking = false }
    audio.addEventListener('seeked', done, { once: true })
    setTimeout(done, 2500)
  }
)
let seekHold = 0

// Volumen
const volSlider = makeSlider('vol-track', pct => {
  if (audioCtx.state === 'suspended') audioCtx.resume()
  muted  = false
  volume = pct
  applyVolume()
}, pct => {
  volume = pct
  applyVolume()
  save('volume', volume)
})

function applyVolume() {
  const v = muted ? 0 : volume
  gainNode.gain.value = v * VOL_BOOST
  volSlider.set(v)
  $('btn-mute').innerHTML = svg(v === 0 ? I.volMute : v < 0.34 ? I.volLow : v < 0.67 ? I.volMid : I.volHigh, 18)
  $('btn-mute').title = v === 0 ? 'Activar sonido' : 'Silenciar'
}

function setVolume(v) {
  muted  = false
  volume = Math.max(0, Math.min(1, v))
  applyVolume()
  save('volume', volume)
}

// ── RAF loop (barra fluida a 60fps) ──────────────────────────────────────────
let seekRafId = null

function rafLoop() {
  if (!seeking && !audio.paused && !audio.ended) {
    const dur = getDur()
    if (dur > 0) {
      if (currentSong && countedSong !== currentSong && audio.currentTime >= Math.min(30, dur / 2)) {
        countedSong = currentSong
        countPlay(currentSong)
      }
      seekSlider.set(audio.currentTime / dur)
      $('t-cur').textContent = fmtTime(audio.currentTime)
      syncLyrics(heardTime())
    }
  }
  // 10 veces por segundo basta para la barra y la letra; antes era en cada cuadro de la pantalla
  // (120 veces por segundo a 120 Hz) y la app redibujaba sin parar: gastaba mucha batería
  if (!audio.paused && !audio.ended) {
    seekRafId = setTimeout(rafLoop, 100)
  } else {
    seekRafId = null
  }
}
// Loop starts from audio 'play' event — not called here directly

// ── Audio events ──────────────────────────────────────────────────────────────
audio.addEventListener('loadedmetadata', () => {
  $('t-tot').textContent = fmtTime(getDur())
})
function songEnded() {
  if (sleepTimer?.endOfSong) { sleepTimer = null; audio.pause(); return }   // apagado automático
  if (mixer.busy) return   // la mezcla ya está pasando a la siguiente
  if (repeatMode !== 2) nextSong()
  else { fakeEnd = null; audio.currentTime = 0; audio.play().catch(() => {}) }
}
audio.addEventListener('ended', () => { if (!fakeEnd) songEnded() })
// De internet con duración de más (ver getDur): al llegar a la real cuenta como terminada, en vez de
// seguir en silencio hasta lo que dice el archivo
let fakeEnd = null
audio.addEventListener('timeupdate', () => {
  const s = currentSong
  if (!s || fakeEnd === s || !isFinite(audio.duration)) return
  const dur = getDur()
  if (dur < audio.duration && audio.currentTime >= dur + 0.5) { fakeEnd = s; songEnded() }
})
audio.addEventListener('loadstart', () => { fakeEnd = null })
// Últimos 15 segundos de la última canción del bloque: Nat ya va armando lo que sigue
// (escribir y grabar la frase tarda de 3 a 8 s)
audio.addEventListener('timeupdate', () => {
  if (!dj.on || playContext !== DJ_CTX || upcoming(1).length || repeatMode === 2) return
  const left = getDur() - audio.currentTime
  if (left > 0 && left <= 15) {
    dropOldPrep()
    if (staleNext(Date.now() + left * 1000)) dj.next = null   // se rehace con la hora buena
    djPrepare(left * 1000)
  }
})
audio.addEventListener('play', () => {
  setPlayState(true)
  if (!spectrumRafId) drawSpectrum()
  if (!seekRafId)     rafLoop()
})
audio.addEventListener('pause', () => setPlayState(false))   // el Canvas sigue en loop aunque pauses
audio.addEventListener('playing', () => canvasCmd('playVideo'))

// ── Media keys / control de Windows (SMTC) ────────────────────────────────────
function updateMediaSession() {
  if (!('mediaSession' in navigator) || !currentSong) return
  const s = currentSong
  navigator.mediaSession.metadata = new MediaMetadata({
    title: s.title, artist: s.artist || '', album: s.album || '',
    artwork: s.cover ? [{ src: s.cover, sizes: '400x400', type: 'image/jpeg' }] : [],
  })
  if (s.duration) sendPosition(s.duration, 0)   // la de esta canción desde ya (no la de la anterior)
}
// Pantalla de bloqueo: la duración y por dónde va las dice la app. Si no, el sistema toma la del archivo, que en
// el iPhone puede salir al doble (decía que una canción que ya acabó iba a la mitad)
function sendPosition(duration, position) {
  const ms = navigator.mediaSession
  if (!ms?.setPositionState || ms.ownPosition || !(duration > 0) || !isFinite(duration)) return   // (Android la manda en api-mobile.js)
  try { ms.setPositionState({ duration, position: Math.max(0, Math.min(position || 0, duration)), playbackRate: audio.playbackRate || 1 }) } catch {}
}
let positionAt = 0
const syncPosition = () => { if (currentSong) { positionAt = Date.now(); sendPosition(getDur(), audio.currentTime) } }
for (const ev of ['loadedmetadata', 'durationchange', 'playing', 'pause', 'seeked', 'ratechange']) audio.addEventListener(ev, syncPosition)
audio.addEventListener('timeupdate', () => { if (Date.now() - positionAt > 5000) syncPosition() })

if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession
  ms.setActionHandler('play',          () => { if (audio.paused) togglePlay() })
  ms.setActionHandler('pause',         () => userPause())
  ms.setActionHandler('previoustrack', () => userPrev())
  ms.setActionHandler('nexttrack',     () => userNext())
  ms.setActionHandler('seekto',        d => { mixer.cancel(); audio.currentTime = d.seekTime })
  // Sin adelantar/regresar 10 s: así la pantalla de bloqueo (iPhone) pone anterior/siguiente canción
  for (const a of ['seekforward', 'seekbackward']) try { ms.setActionHandler(a, null) } catch {}
}

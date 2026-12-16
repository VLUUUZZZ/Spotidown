// Música al ritmo de tu paso: con el sensor de movimiento del teléfono se cuentan tus pasos por
// minuto; cuando pasas de estar quieto a caminar o a correr (y lo sostienes), Nat pone canciones a
// ese ritmo (las que ya tienen el tempo medido por las mezclas) o, si no hay suficientes, algo que
// vaya con lo que haces.
const STEP = { on: false, samples: [], steps: [], lastPeak: 0, avg: 9.8, mode: 'quieto', cand: null, candN: 0, changedAt: 0, timer: null }

function onMotion(e) {
  const a = e.accelerationIncludingGravity
  if (!a || a.x == null) return
  const t = performance.now(), mag = Math.hypot(a.x, a.y, a.z)
  STEP.avg += (mag - STEP.avg) * 0.02   // la gravedad (y cómo traes el teléfono) se va restando sola
  const v = mag - STEP.avg
  const s = STEP.samples
  s.push(v); if (s.length > 3) s.shift()
  // un paso = un pico claro, al menos 0.27 s después del anterior (máx. ~220 pasos por minuto)
  if (s.length === 3 && s[1] > 1.2 && s[1] >= s[0] && s[1] > s[2] && t - STEP.lastPeak > 270) {
    STEP.lastPeak = t
    STEP.steps.push(t)
  }
}

function cadence() {
  const now = performance.now()
  STEP.steps = STEP.steps.filter(t => now - t < 12000)
  return STEP.steps.length < 4 ? 0 : Math.round(STEP.steps.length * 60000 / 12000)
}
const stepMode = spm => spm >= 140 ? 'corriendo' : spm >= 70 ? 'caminando' : 'quieto'

function stepCheck() {
  const spm = cadence(), mode = stepMode(spm)
  if (mode === STEP.mode) { STEP.cand = null; return }
  // que lo sostengas unos 15 s, y no más de un cambio cada 2 minutos
  if (STEP.cand === mode) STEP.candN++; else { STEP.cand = mode; STEP.candN = 1 }
  if (STEP.candN < 3 || Date.now() - STEP.changedAt < 120000) return
  STEP.mode = mode; STEP.cand = null; STEP.changedAt = Date.now()
  if (mode !== 'quieto') playAtPace(spm, mode)
}

// Canciones cuyo tempo (o su doble/mitad) queda cerca de tus pasos por minuto
function songsAtPace(spm) {
  const out = []
  for (const s of allSongs) {
    const bpm = mixCacheSync(s)?.rhythm?.bpm
    if (!bpm) continue
    const near = [bpm, bpm * 2, bpm / 2].some(b => Math.abs(b / spm - 1) < 0.06)
    if (near) out.push(s)
  }
  return out
}

function playAtPace(spm, mode) {
  const pool = songsAtPace(spm).filter(s => !dj.used?.has(songKey(s)))
  if (pool.length >= 5) {
    const songs = pool.sort(() => Math.random() - 0.5).sort((a, b) => tasteFactor(b) - tasteFactor(a)).slice(0, 10)
    const line = mode === 'corriendo'
      ? `¡Vas corriendo a ${spm} pasos por minuto! Te pongo canciones a ese mismo ritmo, no aflojes.`
      : `Vas caminando a ${spm} pasos por minuto: ahí te van canciones a tu paso.`
    if (!dj.on) { dj.recent = []; dj.played = new Set(); dj.used = new Set(); welcomed = true }
    djPlay({ kind: 'switch', songs, vibe: { key: 'paso:' + mode, name: mode === 'corriendo' ? 'Al ritmo de tu carrera' : 'Al ritmo de tu paso', songs } }, { line })
  } else {
    djAsk(mode === 'corriendo' ? 'pon algo con energía para correr' : 'pon algo alegre para caminar')
  }
}

async function setStepMode(on) {
  if (on) {
    try {
      if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) {
        const p = await DeviceMotionEvent.requestPermission()
        if (p !== 'granted') { notify('Sin permiso de movimiento no puedo contar tus pasos'); return false }
      }
    } catch {}
    Object.assign(STEP, { on: true, steps: [], mode: 'quieto', cand: null, changedAt: 0 })
    addEventListener('devicemotion', onMotion)
    STEP.timer = setInterval(stepCheck, 5000)
    notify('Al ritmo de tu paso: empieza a caminar o a correr y Nat se acopla')
  } else {
    STEP.on = false
    removeEventListener('devicemotion', onMotion)
    clearInterval(STEP.timer)
  }
  document.body.classList.toggle('m-stepmode', STEP.on)
  return STEP.on
}

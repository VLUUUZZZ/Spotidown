// Ecualizador y modo karaoke. Van después del volumen (gainNode): les toca a todas las canciones y
// a las mezclas, pero no a la voz de Nat.
//   gainNode → 5 bandas → normal ─────────────────────────────┐
//                       └→ karaoke: (izq − der) sin graves + graves en mono ┴→ salida
// El karaoke quita lo que está al centro de la mezcla (casi siempre la voz) y deja bajo y batería.
const EQ_FREQS = [60, 230, 910, 3600, 12000]
const EQ_NAMES = ['Bajos', 'Graves', 'Medios', 'Voces', 'Agudos']
const EQ_PRESETS = [
  ['normal',   'Normal',      [0, 0, 0, 0, 0]],
  ['bajos',    'Más bajos',   [7, 4, 0, 0, 1]],
  ['voz',      'Voces claras',[-2, -1, 2, 5, 2]],
  ['fiesta',   'Fiesta',      [6, 3, -1, 2, 5]],
  ['acustico', 'Acústico',    [2, 2, 1, 3, 2]],
  ['tranqui',  'Tranqui',     [1, 1, 0, -2, -4]],
  ['bocina',   'Bocina chica',[-6, 2, 3, 2, 1]],
]
let eqState = load('eq', { preset: 'normal', gains: [0, 0, 0, 0, 0] })
let karaokeOn = false

gainNode.disconnect()
const eqBands = EQ_FREQS.map((f, i) => {
  const b = audioCtx.createBiquadFilter()
  b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking'
  b.frequency.value = f
  b.Q.value = 1
  return b
})
gainNode.connect(eqBands[0])
for (let i = 1; i < eqBands.length; i++) eqBands[i - 1].connect(eqBands[i])
const eqOut = eqBands[eqBands.length - 1]
const dryGain = audioCtx.createGain()
eqOut.connect(dryGain); dryGain.connect(audioCtx.destination)
// Karaoke
const kSplit = audioCtx.createChannelSplitter(2), kInv = audioCtx.createGain(), kSide = audioCtx.createGain()
kInv.gain.value = -1
eqOut.connect(kSplit)
kSplit.connect(kSide, 0)           // izquierda
kSplit.connect(kInv, 1); kInv.connect(kSide)   // − derecha
const kHp = audioCtx.createBiquadFilter(); kHp.type = 'highpass'; kHp.frequency.value = 180
const kLp = audioCtx.createBiquadFilter(); kLp.type = 'lowpass'; kLp.frequency.value = 180
kSide.connect(kHp)
eqOut.connect(kLp)
const wetGain = audioCtx.createGain()
wetGain.gain.value = 0
dryGain.gain.value = 1
kHp.connect(wetGain); kLp.connect(wetGain)
wetGain.connect(audioCtx.destination)
kSide.channelCount = 1; kSide.channelCountMode = 'explicit'

function applyEq() {
  const now = audioCtx.currentTime
  eqBands.forEach((b, i) => b.gain.setTargetAtTime(eqState.gains[i] || 0, now, 0.05))
}
applyEq()
function setEqPreset(key) {
  const p = EQ_PRESETS.find(x => x[0] === key)
  if (!p) return
  eqState = { preset: key, gains: [...p[2]] }
  save('eq', eqState); applyEq()
}
function setEqBand(i, v) {
  eqState.gains[i] = v
  eqState.preset = EQ_PRESETS.find(p => p[2].every((g, k) => g === eqState.gains[k]))?.[0] || 'manual'
  save('eq', eqState); applyEq()
}
function setKaraoke(on) {
  karaokeOn = !!on
  const now = audioCtx.currentTime
  dryGain.gain.setTargetAtTime(karaokeOn ? 0 : 1, now, 0.15)
  wetGain.gain.setTargetAtTime(karaokeOn ? 1.25 : 0, now, 0.15)
  document.body.classList.toggle('karaoke', karaokeOn)
  document.querySelectorAll('.karaoke-btn').forEach(b => b.classList.toggle('on', karaokeOn))
}

// ── Pantalla del ecualizador ──
function openEq() {
  closeEq()
  const el = document.createElement('div')
  el.className = 'eq-ov'
  el.innerHTML = `<div class="eq-box">
    <div class="eq-head"><b>Ecualizador</b><button class="eq-x" aria-label="Cerrar">${svg(CLOSE_ICON, 24)}</button></div>
    <div class="eq-presets">${EQ_PRESETS.map(([k, n]) => `<button class="chip" data-eq="${k}">${n}</button>`).join('')}</div>
    <div class="eq-bands">${EQ_FREQS.map((f, i) => `<label class="eq-band"><em>+12</em>
      <input type="range" min="-12" max="12" step="1" data-band="${i}" aria-label="${EQ_NAMES[i]}"><em>−12</em><b>${EQ_NAMES[i]}</b></label>`).join('')}</div>
    <label class="modal-switch eq-k"><span><b>Modo karaoke</b><small>Baja la voz del cantante para que cantes tú (funciona mejor en canciones de estudio)</small></span>
      <input type="checkbox" id="eq-karaoke"/><i></i></label>
  </div>`
  document.body.append(el)
  const sync = () => {
    el.querySelectorAll('[data-eq]').forEach(b => b.classList.toggle('active', b.dataset.eq === eqState.preset))
    el.querySelectorAll('[data-band]').forEach(r => { r.value = eqState.gains[+r.dataset.band] || 0 })
    el.querySelector('#eq-karaoke').checked = karaokeOn
  }
  el.addEventListener('click', e => {
    if (e.target === el || e.target.closest('.eq-x')) { closeEq(); return }
    const p = e.target.closest('[data-eq]')
    if (p) { setEqPreset(p.dataset.eq); sync() }
  })
  el.addEventListener('input', e => {
    if (e.target.dataset.band != null) { setEqBand(+e.target.dataset.band, +e.target.value); sync() }
    if (e.target.id === 'eq-karaoke') setKaraoke(e.target.checked)
  })
  sync()
}
function closeEq() { document.querySelector('.eq-ov')?.remove() }

// Botón en Ajustes (Reproducción)
{
  const row = document.createElement('button')
  row.className = 'modal-switch modal-link'
  row.innerHTML = '<span><b>Ecualizador</b><small>Más bajos, voces claras, fiesta… o a tu gusto</small></span><em>›</em>'
  row.addEventListener('click', () => { $('settings').hidden = true; openEq() })
  $('mix-on').closest('label').after(row)
}
// Botón de karaoke en la letra (como Apple Music Sing)
{
  const k = document.createElement('button')
  k.className = 'karaoke-btn'
  k.title = 'Modo karaoke'
  k.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg><span>Karaoke</span>'
  k.addEventListener('click', () => { setKaraoke(!karaokeOn); notify(karaokeOn ? 'Modo karaoke: la voz se baja' : 'Modo karaoke apagado') })
  $('view-lyrics').append(k)
}

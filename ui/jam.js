// Escuchar con amigos: tú creas una sesión y compartes un código; quien entra con él oye lo mismo que
// tú, en el mismo segundo (su app pone la canción: la misma de internet, o la busca si es tuya). Ellos
// te pueden pedir canciones, que entran a tu fila. Los mensajes pasan por ntfy.sh (gratis, sin
// cuenta) en un canal con el código al azar: sólo viaja el nombre de la canción y en qué segundo va.
const JAM_RELAY = 'https://ntfy.sh/'
const jam = { role: null, code: '', es: null, me: Math.random().toString(36).slice(2, 10), guests: new Map(), lastSent: 0, beat: null, applying: false, sendTimer: null }
const jamTopic = code => 'spotidown-jam-' + code.toLowerCase()
const JAM_CTX = { key: 'jam:', title: 'Escuchando con amigos' }

function newJamCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), b => abc[b % abc.length]).join('')
}
function jamSend(msg) {
  // (por la app, no por la página: ntfy.sh bloquea lo que manda una página web)
  return api.jamSend?.(jamTopic(jam.code), JSON.stringify({ ...msg, from: jam.me, name: userName || 'Alguien' }))
}
const jamSongOf = s => s && { key: songKey(s), id: s.online ? s.id : undefined, title: s.title, artist: s.artist || '', cover: /^https?:/.test(s.cover || '') ? s.cover : '' }

// ── Anfitrión: avisa qué suena (al cambiar algo, y cada 2 min por si se perdió un aviso; al que entra se le avisa luego luego) ──
function jamState() {
  if (jam.role !== 'host' || !currentSong) return
  clearTimeout(jam.sendTimer)
  const wait = 1500 - (Date.now() - jam.lastSent)   // ntfy aguanta poco: máx. un mensaje cada 1.5 s
  if (wait > 0) { jam.sendTimer = setTimeout(jamState, wait); return }
  jam.lastSent = Date.now()
  jamSend({ t: 'state', song: jamSongOf(currentSong), pos: audio.currentTime || 0, at: Date.now(), playing: !audio.paused })
}
for (const ev of ['playing', 'pause', 'seeked']) audio.addEventListener(ev, () => { if (jam.role === 'host') jamState() })

// ── Invitado: pone lo mismo y se empareja en el tiempo ──
let jamRun = 0
async function jamApply(m) {
  const want = m.song
  if (!want) return
  const my = ++jamRun   // si llega otro aviso mientras carga ésta, manda el nuevo
  jam.applying = true
  try {
    if (!currentSong || songKey(currentSong) !== want.key) {
      let s = want.id ? Online.toSong({ id: want.id, title: want.title, artist: want.artist, thumb: want.cover }) : null
      s ||= findSong(want.title, want.artist)
      if (!s && api.netSearch) s = (await withTimeout(api.netSearch(`${want.artist} ${want.title}`.trim()), 8000).catch(() => []))[0]
      if (my !== jamRun || jam.role !== 'guest') return
      if (!s) { notify(`No encontré "${want.title}" para seguir la sesión`); return }
      playList([s], 0, JAM_CTX)
      await new Promise(r => { audio.addEventListener('playing', r, { once: true }); setTimeout(r, 12000) })
      if (my !== jamRun || jam.role !== 'guest') return
    } else if (playContext !== JAM_CTX) {
      // ya la estabas oyendo: sigue sonando, pero al acabar manda el anfitrión y no la fila que traías
      if (dj.on) djStop()
      playContext = JAM_CTX; filtered = [currentSong]; currentIdx = 0
      if (shuffle) buildShuffleQueue()
      renderRight()
    }
    const target = m.pos + (m.playing ? (Date.now() - m.at) / 1000 : 0)
    if (Math.abs((audio.currentTime || 0) - target) > 2.5 && target < (getDur() || 1e9)) audio.currentTime = target
    if (m.playing && audio.paused) audio.play().catch(() => {})
    if (!m.playing && !audio.paused) audio.pause()
  } finally { if (my === jamRun) jam.applying = false }
}

function jamOnMessage(raw) {
  let m
  try { m = JSON.parse(raw) } catch { return }
  if (!m || m.from === jam.me) return
  if (jam.role === 'guest' && m.t === 'state') jamApply(m)
  if (jam.role === 'guest' && m.t === 'end') { notify('El anfitrión terminó la sesión'); leaveJam() }
  if (jam.role === 'host' && m.t === 'hello') {
    if (!jam.guests.has(m.from)) notify(`${m.name} se unió a tu sesión`)
    jam.guests.set(m.from, m.name); renderJam(); jam.lastSent = 0; jamState()
  }
  if (jam.role === 'host' && m.t === 'bye') { jam.guests.delete(m.from); renderJam() }
  if (jam.role === 'host' && m.t === 'req' && m.song) {
    let s = m.song.id ? Online.toSong({ id: m.song.id, title: m.song.title, artist: m.song.artist, thumb: m.song.cover }) : findSong(m.song.title, m.song.artist)
    if (s) { addToQueue(s); notify(`${m.name} pidió ${m.song.title}`) }
  }
}

function jamListen(sinceRecent) {
  jam.es?.close()
  jam.es = new EventSource(JAM_RELAY + jamTopic(jam.code) + '/sse' + (sinceRecent ? '?since=2m' : ''))
  jam.es.addEventListener('message', e => { try { jamOnMessage(JSON.parse(e.data).message) } catch {} })
}

function startJam() {
  leaveJam(true)
  jam.role = 'host'; jam.code = newJamCode(); jam.guests.clear()
  jamListen(false)
  // (ntfy.sh gratis tiene un tope de mensajes al día: cada 15 s y sin nadie adentro se acababa en una hora)
  jam.beat = setInterval(() => { if (jam.guests.size && !audio.paused) jamState() }, 120000)
  jamState(); renderJam()
}
function joinJam(code) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (code.length < 6) { notify('Escribe el código que te pasaron'); return }
  leaveJam(true)
  jam.role = 'guest'; jam.code = code
  jamListen(true)
  jamSend({ t: 'hello' })
  notify('Te uniste: en cuanto suene algo, lo vas a oír igual')
  renderJam()
}
function leaveJam(quiet) {
  if (!jam.role) return
  if (!quiet) jamSend({ t: jam.role === 'host' ? 'end' : 'bye' })
  jam.es?.close(); jam.es = null
  clearInterval(jam.beat); clearTimeout(jam.sendTimer)
  jam.role = null; jam.code = ''
  renderJam()
}
function jamRequest(song) {
  if (jam.role !== 'guest' || !song) return
  jamSend({ t: 'req', song: jamSongOf(song) })
  notify(`Le pediste ${song.title} al anfitrión`)
}

// ── Pantalla y pastilla ──
function jamShareCode() {
  const text = `Escucha conmigo en Spotidown: abre "Escuchar con amigos" y escribe el código ${jam.code}`
  if (api.shareText) api.shareText(text)
  else navigator.clipboard?.writeText(jam.code).then(() => notify('Código copiado: ' + jam.code))
}
function openJam() {
  document.querySelector('.jam-ov')?.remove()
  const el = document.createElement('div')
  el.className = 'eq-ov jam-ov'
  document.body.append(el)
  el.addEventListener('click', e => {
    if (e.target === el || e.target.closest('.eq-x')) { el.remove(); return }
    if (e.target.closest('#jam-new')) startJam()
    if (e.target.closest('#jam-join')) joinJam(el.querySelector('#jam-code').value)
    if (e.target.closest('#jam-share')) jamShareCode()
    if (e.target.closest('#jam-leave')) leaveJam()
  })
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'jam-code') joinJam(e.target.value) })
  renderJam()
}
function renderJam() {
  let pill = document.getElementById('jam-pill')
  if (jam.role && !pill) {
    pill = document.createElement('button'); pill.id = 'jam-pill'; pill.className = 'jam-pill'
    pill.addEventListener('click', openJam)
    document.body.append(pill)
  }
  if (pill) {
    pill.hidden = !jam.role
    pill.textContent = jam.role === 'host' ? `👥 Tu sesión · ${jam.guests.size} ${jam.guests.size === 1 ? 'amigo' : 'amigos'}` : '👥 Escuchando con amigos'
  }
  const el = document.querySelector('.jam-ov')
  if (!el) return
  const head = `<div class="eq-head"><b>Escuchar con amigos</b><button class="eq-x" aria-label="Cerrar">${svg(CLOSE_ICON, 24)}</button></div>`
  el.innerHTML = `<div class="eq-box jam-box">${head}${
    jam.role === 'host' ? `<p class="jam-p">Pásales este código. Lo que pongas lo oyen igual, en el mismo segundo.</p>
      <div class="jam-code">${jam.code}</div>
      <p class="jam-p dim">${jam.guests.size ? 'En tu sesión: ' + [...jam.guests.values()].map(esc).join(', ') : 'Todavía no entra nadie'}</p>
      <div class="ded-acts"><button class="wr-btn" id="jam-share">${svg(window.SHARE_ICON, 18)}<span>Compartir código</span></button><button class="wr-btn ghost" id="jam-leave">Terminar</button></div>`
    : jam.role === 'guest' ? `<p class="jam-p">Estás en la sesión <b>${jam.code}</b>. Para pedir una canción, ábrele el menú y elige "Pedírsela al anfitrión".</p>
      <div class="ded-acts"><button class="wr-btn ghost" id="jam-leave">Salir de la sesión</button></div>`
    : `<p class="jam-p">Crea una sesión y lo que pongas lo oyen tus amigos al mismo tiempo, cada quien en su teléfono.</p>
      <button class="wr-btn" id="jam-new">Crear sesión</button>
      <p class="jam-p dim">¿Te pasaron un código?</p>
      <input class="modal-input modal-text jam-input" id="jam-code" placeholder="Código" maxlength="10" autocapitalize="characters" spellcheck="false">
      <button class="wr-btn ghost" id="jam-join">Unirme</button>`}</div>`
}
addEventListener('beforeunload', () => leaveJam())

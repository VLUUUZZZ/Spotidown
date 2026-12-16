// Dedicatorias: eliges una canción, para quién, de quién y un mensaje; Nat lo dice como en la radio
// ("Esta va de parte de Victor para Evelyn…"), pone la canción y sigue con parecidas. También sale
// una tarjeta para mandársela a esa persona.
function dedicationLineTemplate(d, song) {
  const msg = d.msg ? ` Y te manda decir: ${d.msg.replace(/[.!¡¿?\s]+$/, '')}.` : ''
  const opts = [
    `¡Atención, ${d.to}! Esta va con todo el cariño de parte de ${d.from}.${msg} Aquí está ${song.title}, de ${song.artist}.`,
    `Tenemos una dedicatoria: de ${d.from} para ${d.to}.${msg} Suena ${song.title}.`,
    `${d.to}, alguien se acordó de ti: ${d.from} te dedica esta.${msg} Ahí te va ${song.title}, de ${song.artist}.`,
  ]
  return opts[Math.floor(Math.random() * opts.length)]
}

async function dedicate(song, d) {
  if (!song || !d.to) return
  let line = null
  if (dj.ai) {
    const r = await withTimeout(api.djThink(DJ_SYSTEM,
      `Es una dedicatoria, como en la radio: dila con emoción y cariño en 2 o 3 frases (máximo 45 palabras), sin presentarte. ` +
      `Di para quién es, de parte de quién, el mensaje (con tus palabras pero sin cambiar lo que quiso decir) y la canción.\n` +
      `Datos: ${JSON.stringify({ para: d.to, de: d.from, mensaje: d.msg || '', cancion: song.title, artista: song.artist })}`, undefined, true), 8000).catch(() => null)
    if (r?.ok) line = cleanLine(r.ok)
  }
  line ||= dedicationLineTemplate(d, song)
  const more = await withTimeout(similarSongs(song), 4000).catch(() => [])
  const block = { kind: 'dedica', songs: [song, ...more.filter(s => s !== song).slice(0, 7)],
    vibe: { key: 'ded:' + songKey(song), name: `Para ${d.to}`, songs: [song] } }
  if (!dj.on) { dj.recent = []; dj.played = new Set(); dj.used = new Set(); welcomed = true }
  djPlay(block, { line })
}

// Tarjeta para mandarla: la de la canción con "Para … · De …" y el mensaje
async function dedicationCard(song, d) {
  const lines = [`Para ${d.to}`, ...(d.msg ? [`“${d.msg}”`] : []), `De ${d.from || 'alguien que te quiere'}`]
  return songCardCanvas(song, lines)
}

function openDedicate(song) {
  if (!song) return
  document.querySelector('.ded-ov')?.remove()
  const el = document.createElement('div')
  el.className = 'eq-ov ded-ov'
  el.innerHTML = `<div class="eq-box ded-box">
    <div class="eq-head"><b>Dedicar canción</b><button class="eq-x" aria-label="Cerrar">${svg(CLOSE_ICON, 24)}</button></div>
    <div class="ded-song">${song.cover ? `<img src="${song.cover}" alt="">` : ''}<div><b>${esc(song.title)}</b><span>${esc(song.artist || '')}</span></div></div>
    <input class="modal-input modal-text" id="ded-to" placeholder="¿Para quién?" maxlength="40" spellcheck="false">
    <input class="modal-input modal-text" id="ded-from" placeholder="¿De parte de quién?" maxlength="40" spellcheck="false" value="${esc(userName || '')}">
    <textarea class="modal-input modal-text ded-msg" id="ded-msg" placeholder="Tu mensaje (opcional)" maxlength="160"></textarea>
    <div class="ded-acts"><button class="wr-btn" id="ded-go">Que Nat la dedique</button><button class="wr-btn ghost" id="ded-card">${svg(window.SHARE_ICON, 18)}<span>Mandar tarjeta</span></button></div>
  </div>`
  document.body.append(el)
  const val = () => ({ to: el.querySelector('#ded-to').value.trim(), from: el.querySelector('#ded-from').value.trim(), msg: el.querySelector('#ded-msg').value.trim() })
  el.addEventListener('click', async e => {
    if (e.target === el || e.target.closest('.eq-x')) { el.remove(); return }
    const go = e.target.closest('#ded-go'), card = e.target.closest('#ded-card')
    if (!go && !card) return
    const d = val()
    if (!d.to) { el.querySelector('#ded-to').focus(); notify('Escribe para quién es'); return }
    if (go) { el.remove(); dedicate(song, d); return }
    const c = await dedicationCard(song, d)
    shareCanvas(c, `dedicatoria-${d.to}.png`.replace(/[^\w.-]+/g, '-'), `${d.from || 'Alguien'} te dedica ${song.title}`)
  })
  setTimeout(() => el.querySelector('#ded-to').focus(), 50)
}

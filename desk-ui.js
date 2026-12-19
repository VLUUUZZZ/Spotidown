// Lo que la versión de celular tenía en pantalla (mobile/src/mobile-ui.js) y faltaba en escritorio:
// "Explorar todo", avisos cortos, "Acerca del artista", foto en la página de artista, carátulas en HD y
// sugerencias para DJ Nat. Va después de ui/ (la interfaz) y usa sus funciones. El celular no carga este archivo.
;(() => {
  if (MOBILE_UI) return

  // ── Explorar todo: botón a la derecha del buscador ──
  const browseBtn = document.createElement('button')
  browseBtn.id = 'btn-browse'
  browseBtn.className = 'tb-browse'
  browseBtn.title = 'Explorar todo'
  browseBtn.innerHTML = svg('<path d="M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z"/>', 20)
  browseBtn.addEventListener('click', e => {
    e.preventDefault()   // está dentro de la etiqueta del buscador: que no le dé el foco
    navigate({ name: 'browse' })
  })
  document.querySelector('.tb-search').append(browseBtn)

  // ── Avisos: tarjetas arriba a la derecha (ícono, título, detalle y una barrita de tiempo) ──
  const notes = document.createElement('div')
  notes.className = 'notes'
  notes.setAttribute('aria-live', 'polite')
  document.body.append(notes)
  const NOTE_ICON = {
    ok:   '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    err:  '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>',
    info: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  }
  const line = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`
  window.addEventListener('sd-note', e => {
    const { title, body, type } = e.detail
    const ms = type === 'err' ? 7000 : type === 'ok' ? 4500 : 3600
    const n = document.createElement('div')
    n.className = 'nt ' + (NOTE_ICON[type] ? type : 'info')
    n.setAttribute('role', type === 'err' ? 'alert' : 'status')
    n.innerHTML = `<span class="ni">${line(NOTE_ICON[type] || NOTE_ICON.info)}</span>` +
      `<div class="nb"><b>${esc(title)}</b>${body ? `<p>${esc(body)}</p>` : ''}</div>` +
      `<button class="nx" aria-label="Cerrar">${line('<path d="M6 6l12 12M18 6L6 18"/>')}</button><i class="nl"></i>`
    notes.prepend(n)
    while (notes.children.length > 4) notes.lastChild.remove()
    const bar = n.querySelector('.nl')
    bar.style.animationDuration = ms + 'ms'
    requestAnimationFrame(() => n.classList.add('on'))
    let left = ms, t0 = 0, tm = 0
    const close = () => { clearTimeout(tm); n.classList.remove('on'); n.classList.add('off'); setTimeout(() => n.remove(), 260) }
    const run = () => { t0 = Date.now(); tm = setTimeout(close, left); bar.style.animationPlayState = 'running' }
    n.addEventListener('mouseenter', () => { clearTimeout(tm); left -= Date.now() - t0; bar.style.animationPlayState = 'paused' })
    n.addEventListener('mouseleave', run)
    n.querySelector('.nx').addEventListener('click', close)
    run()
  })

  // ── "Acerca del artista" en Reproduciendo: foto, fans y cuántas canciones suyas tienes ──
  const card = document.createElement('div')
  card.className = 'np-artist-card'
  card.hidden = true
  $('np-next-card').after(card)
  let shownFor = ''
  async function fillArtist() {
    const name = splitArtists(currentSong?.artist)[0] || ''
    if (name === shownFor) return
    shownFor = name
    card.hidden = true
    if (!name) return
    const info = await api.artistInfo(name).catch(() => null)
    if (shownFor !== name) return
    const mine = getGroups().artists.get(name.toLowerCase())?.songs.length || 0
    card.innerHTML = `<div class="np-artist-pic">${info?.picture ? `<img src="${esc(info.picture)}" alt="">` : svg(I.person, 64)}<span>Acerca del artista</span></div>
      <div class="np-artist-body"><b class="link" data-artist="${esc(name.toLowerCase())}">${esc(name)}</b>
      <span>${info?.fans ? info.fans.toLocaleString('es-MX') + ' fans en Deezer · ' : ''}${mine} ${mine === 1 ? 'canción' : 'canciones'} en tu biblioteca</span></div>`
    card.hidden = false
  }
  new MutationObserver(fillArtist).observe($('np-artist'), { childList: true, characterData: true, subtree: true })

  // ── Página de artista: su foto en lugar de la carátula de una canción ──
  const col = $('col-cover')
  async function artistPhoto() {
    if (!col.classList.contains('round') || col.querySelector('img[data-artist-pic]')) return
    const name = $('col-title').textContent
    if (!name || name === UNKNOWN_ARTIST) return
    const info = await api.artistInfo(name).catch(() => null)
    if (!info?.picture || $('col-title').textContent !== name || !col.classList.contains('round') || col.querySelector('img[data-artist-pic]')) return
    const img = new Image()
    img.alt = ''; img.draggable = false; img.crossOrigin = 'anonymous'; img.dataset.artistPic = '1'
    img.onload = () => {
      if ($('col-title').textContent !== name || !col.classList.contains('round')) return
      col.classList.remove('ph')
      col.replaceChildren(img)
      window.sd.heroFromImage(info.picture)
    }
    img.src = info.picture
  }

  // ── Carátulas en HD donde se ven grandes: se cambia cuando la grande ya cargó (sin parpadeo) ──
  async function swapHd(box, song) {
    const img = box.querySelector('img')
    if (!img || !song?.cover || img.dataset.hd || img.src !== song.cover) return
    img.dataset.hd = '1'
    const file = await api.hdCover(song).catch(() => null)
    if (!file || !box.contains(img)) return
    const pre = new Image()
    pre.onload = () => { if (box.contains(img)) img.src = pre.src }
    pre.src = toFileUrl(file)
  }
  new MutationObserver(() => swapHd($('np-cover'), currentSong)).observe($('np-cover'), { childList: true })
  new MutationObserver(() => swapHd($('lyr-cover'), currentSong)).observe($('lyr-cover'), { childList: true })
  new MutationObserver(() => {
    if (col.classList.contains('round')) { artistPhoto(); return }
    if (col.classList.contains('mosaic')) return   // playlist: cuatro portadas chicas
    const src = col.querySelector('img')?.src
    if (src) swapHd(col, colSongs.find(s => s.cover === src))
  }).observe(col, { childList: true })
  new MutationObserver(artistPhoto).observe($('col-title'), { childList: true, characterData: true, subtree: true })

  // ── DJ Nat: sugerencias armadas con tu música (géneros, moods y artistas que más tienes) ──
  const chips = document.createElement('div')
  chips.className = 'dj-chips'
  $('dj-ask').before(chips)
  function fillChips() {
    if ($('rp-dj').hidden || $('right-panel').hidden) return
    chips.innerHTML = djSuggestions().map(t => `<button class="chip">${esc(t)}</button>`).join('')
  }
  chips.addEventListener('click', e => {
    const b = e.target.closest('button')
    if (!b) return
    djPick(b.textContent)
  })
  for (const id of ['rp-dj', 'right-panel']) new MutationObserver(fillChips).observe($(id), { attributes: true, attributeFilter: ['hidden'] })

  // ── DJ Nat: lo que el celular tiene en su hoja (manos libres, ritmo, dedicar, amigos) ──
  const tools = document.createElement('div')
  tools.className = 'dj-chips dj-tools'
  chips.before(tools)
  function fillTools() {
    tools.innerHTML = `<button class="chip${handsFree ? ' active' : ''}" data-t="hf" title="Di «Oye Nat, siguiente»">🎙️ Manos libres</button>` +
      '<button class="chip" data-t="step">🏃 Al ritmo de tu paso</button>' +
      '<button class="chip" data-t="ded">💌 Dedicar</button><button class="chip" data-t="jam">👥 Escuchar con amigos</button>'
  }
  tools.addEventListener('click', e => {
    const t = e.target.closest('button')?.dataset.t
    if (t === 'hf') setHandsFree(!handsFree)
    if (t === 'jam') openJam()
    if (t === 'step') window.stepMenu()
    if (t === 'ded') currentSong ? openDedicate(currentSong) : notify('Pon una canción para dedicarla')
  })
  // La compu no trae sensor de pasos: aquí dices a qué ritmo vas
  window.stepMenu = () => {
    document.querySelector('.pace-ov')?.remove()
    const el = document.createElement('div')
    el.className = 'eq-ov pace-ov'
    el.innerHTML = '<div class="eq-box"><div class="eq-head"><b>¿A qué ritmo vas?</b></div><div class="dj-chips">' +
      '<button class="chip" data-spm="110">🚶 Caminando</button><button class="chip" data-spm="150">🏃 Trotando</button><button class="chip" data-spm="170">⚡ Corriendo</button></div></div>'
    el.addEventListener('click', e => {
      const spm = +e.target.closest('button')?.dataset.spm
      if (spm) playAtPace(spm, stepMode(spm))
      if (spm || e.target === el) el.remove()
    })
    document.body.append(el)
  }

  // ── Micrófono: dictarle a Nat y "Oye Nat" sin tocar nada. La compu espera a que alguien hable, corta la
  // frase y Whisper la escribe aquí mismo (la voz no sale de la compu) ──
  const RATE = 16000
  let mic = null, micWant = 0, handsFree = false, dictating = false, hearing = 0, said = false
  const micBtn = document.createElement('button')
  micBtn.type = 'button'; micBtn.className = 'dj-mic'; micBtn.title = 'Dictar'
  micBtn.innerHTML = svg('<path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/>', 18)
  $('dj-ask').querySelector('button[type=submit]').before(micBtn)
  const pill = document.createElement('button')
  pill.className = 'hf-pill'; pill.hidden = true; pill.title = 'Apagar manos libres'
  pill.innerHTML = '<span>🎙️ Di «Oye Nat…»</span><b>×</b>'
  pill.addEventListener('click', () => setHandsFree(false))
  document.body.append(pill)

  // Corta frases del micrófono: empieza cuando el volumen sube claro sobre el ruido del cuarto y termina a
  // los 0.7 s de silencio. Lo que pasa de 8 s no es una orden (plática o la misma música): no se transcribe
  function phraseCutter(onPhrase) {
    let floor = 0.005, pre = [], cur = null, quiet = 0, loud = 0, talk = 0, skip = false
    return buf => {
      let e = 0
      for (const x of buf) e += x * x
      const rms = Math.sqrt(e / buf.length), dt = buf.length / RATE, voice = rms > Math.max(0.01, floor * 3)
      if (!voice || skip) floor += (rms - floor) * 0.05
      if (!cur) {
        pre.push(buf); if (pre.length * dt > 0.45) pre.shift()
        loud = voice ? loud + dt : 0
        if (loud >= 0.09) { cur = pre; pre = []; quiet = 0; talk = loud; skip = false }
        return
      }
      if (!skip) cur.push(buf)
      if (voice) { quiet = 0; talk += dt } else quiet += dt
      if (cur.length * dt > 8) { skip = true; cur.length = 1 }
      if (quiet < 0.7) return
      const parts = cur, bad = skip
      cur = null; loud = 0; skip = false
      if (bad || talk < 0.3) return   // un golpe o un clic, no una frase
      const pcm = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
      let o = 0
      for (const p of parts) { pcm.set(p, o); o += p.length }
      onPhrase(pcm)
    }
  }
  function topArtists() {
    const n = new Map()
    for (const [p] of listens.slice(-400)) {
      const a = splitArtists(songByPath.get(p)?.artist || '')[0]
      if (a && a !== UNKNOWN_ARTIST) n.set(a, (n.get(a) || 0) + 1)
    }
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0])
  }
  async function onPhrase(pcm) {
    if (dj.speaking || hearing >= 2 || !(handsFree || dictating)) return   // no se oye a sí misma
    const forInput = dictating
    if (forInput) stopDictation(true)
    hearing++
    try {
      const text = (await api.voiceHear(pcm, topArtists())).replace(/^[\s¿¡"'.,-]+/, '').replace(/\s*\[[^\]]*\]|\([^)]*\)/g, '').trim()
      if (!text) { if (forInput) notify('No te entendí', 'Intenta otra vez.'); return }
      if (forInput) { if (!handleVoice(text)) djAsk(text.replace(/[.]+$/, '')) }
      else if (handsFree) handleVoice(text)
    } catch (e) { if (forInput || !said) { said = true; notify('No se pudo usar el micrófono', e.message, 'err') } }
    finally { hearing--; if (forInput) $('dj-input').placeholder = ASK }
  }
  async function openMic() {
    const want = ++micWant
    if (mic) return true
    let stream, ctx
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
      ctx = new AudioContext({ sampleRate: RATE })
      const code = 'registerProcessor("mic",class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(512);this.n=0}process(i){const c=i[0][0];if(c)for(const x of c){this.b[this.n++]=x;if(this.n===512){this.port.postMessage(this.b.slice());this.n=0}}return true}})'
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
      await ctx.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
    } catch (e) {
      stream?.getTracks().forEach(t => t.stop()); ctx?.close()
      notify('No se pudo abrir el micrófono', /NotFound/.test(e.name) ? 'No hay ninguno conectado.' : e.message, 'err')
      return false
    }
    if (want !== micWant || mic) { stream.getTracks().forEach(t => t.stop()); ctx.close(); return !!mic }   // se apagó mientras abría
    const node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0 }), cut = phraseCutter(onPhrase)
    node.port.onmessage = e => cut(e.data)
    ctx.createMediaStreamSource(stream).connect(node)
    mic = { stream, ctx }
    api.voiceHear(new Float32Array(RATE)).catch(() => {})   // que Whisper vaya cargando: la primera frase ya no espera
    return true
  }
  function closeMic() {
    if (handsFree || dictating) return
    micWant++
    mic?.stream.getTracks().forEach(t => t.stop()); mic?.ctx.close()
    mic = null
  }
  const ASK = $('dj-input').placeholder
  let dictTimer = null
  async function startDictation() {
    dictating = true
    micBtn.classList.add('on'); $('dj-input').placeholder = 'Te escucho…'
    if (!await openMic()) { stopDictation(); return }
    clearTimeout(dictTimer); dictTimer = setTimeout(() => dictating && stopDictation(), 10000)
  }
  function stopDictation(thinking) {
    clearTimeout(dictTimer)
    dictating = false
    micBtn.classList.remove('on'); $('dj-input').placeholder = thinking ? 'Entendiendo…' : ASK
    closeMic()
  }
  micBtn.addEventListener('click', () => dictating ? stopDictation() : startDictation())
  async function setHandsFree(on) {
    if (on === handsFree) return
    handsFree = on
    if (on && !await openMic()) handsFree = false
    if (handsFree) notify('Manos libres', 'Di «Oye Nat, pon…» o «Nat, siguiente»')
    else { closeMic(); if (!dictating) api.voiceStop() }
    pill.hidden = !handsFree
    fillTools()
  }
  window.setHandsFree = setHandsFree
  window.__phraseCutter = phraseCutter   // (pruebas)
  let lastPct = -1, dlStart = 0
  api.onVoiceProgress(pct => {   // sólo la primera vez: se baja lo que entiende la voz
    dlStart ||= Date.now()
    if (Date.now() - dlStart < 4000) return   // ya estaba bajado: sólo lo está abriendo
    const step = Math.floor(pct / 25)
    if (step !== lastPct && pct < 100) notify('Preparando el micrófono', `Se baja una sola vez: ${pct}%`)
    lastPct = step
  })
  fillTools()

  // ── Enlaces spotidownapp://… (clic derecho en el ícono de la app) ──
  window.__deepLink = openLink
  api.onOpenLink(openLink)
  api.firstLink().then(l => l && setTimeout(() => openLink(l), 1500))
})()

// Pruebas de la interfaz: abren la app de verdad (Electron, escondida y sin sonido) con datos y música
// en carpetas temporales —no tocan tu biblioteca— y la manejan por el protocolo de depuración de Chromium.
// Las canciones de prueba son tonos de 40 s que se generan con ffmpeg al empezar.
// Sin pantalla (o sin ffmpeg o sin el binario de Electron) se saltan.
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net')
const { spawn, spawnSync } = require('child_process')
const WebSocket = require('ws')

const ROOT = path.join(__dirname, '..')
// SPOTIDOWN_BIN=dist/linux-unpacked/spotidown prueba la app ya empaquetada (y con el sandbox de Chromium)
const packaged = process.env.SPOTIDOWN_BIN ? path.resolve(process.env.SPOTIDOWN_BIN) : null
let electronBin = packaged
if (!electronBin) try { electronBin = require('electron') } catch {}
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0
const display = !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY)
const skip = !display ? 'sin pantalla' : !ffmpeg ? 'sin ffmpeg' : !electronBin || !fs.existsSync(electronBin) ? 'sin Electron' : false

const SONGS = [
  { file: '01 Prueba Uno.mp3', title: 'Prueba Uno', artist: 'Artista A', album: 'Disco Prueba', hz: 330, color: 'red' },
  { file: '02 Prueba Dos.mp3', title: 'Prueba Dos', artist: 'Artista A', album: 'Disco Prueba', hz: 440, color: 'blue' },
  { file: '03 Otra Cosa.mp3', title: 'Otra Cosa', artist: 'Artista B', album: 'Otro Disco', hz: 550, color: 'green' },
  { file: '04 Sin Letra.mp3', title: 'Sin Letra', artist: 'Artista C', album: 'Tercer Disco', hz: 660, color: 'yellow' },
]
// Letras inventadas (el repo es público: nada de letras reales)
const LRC = n => `[00:00.50]Primera línea ${n}\n[00:02.00]Segunda línea ${n}\n[00:04.00]Tercera línea ${n}\n[00:30.00]Última línea ${n}`

let tmp, proc, ws, id = 0
const pending = new Map(), errors = [], cspErrors = []

function freePort() {
  return new Promise(ok => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)) }) })
}
function send(method, params = {}) {
  return new Promise((ok, bad) => { pending.set(++id, m => m.error ? bad(new Error(m.error.message)) : ok(m.result)); ws.send(JSON.stringify({ id, method, params })) })
}
// Corre código dentro de la página (las funciones de ui/*.js están a la mano) y regresa el resultado
async function page(code) {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(code, ms = 8000) {
  const t0 = Date.now()
  for (;;) {
    const v = await page(code)
    if (v) return v
    if (Date.now() - t0 > ms) throw new Error('no pasó a tiempo: ' + code)
    await sleep(150)
  }
}

before(async () => {
  if (skip) return
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spotidown-ui-'))
  const music = path.join(tmp, 'musica'), data = path.join(tmp, 'datos')
  fs.mkdirSync(music); fs.mkdirSync(data)
  const lyrics = {}
  for (const s of SONGS) {
    const f = path.join(music, s.file)
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=f=${s.hz}:d=40`, '-f', 'lavfi', '-i', `color=${s.color}:s=96x96:d=1`,
      '-map', '0', '-map', '1', '-c:a', 'libmp3lame', '-b:a', '64k', '-c:v', 'mjpeg', '-disposition:v', 'attached_pic', '-id3v2_version', '3',
      '-metadata', `title=${s.title}`, '-metadata', `artist=${s.artist}`, '-metadata', `album=${s.album}`, f])
    if (r.status !== 0) throw new Error('ffmpeg: ' + r.stderr)
    if (s.title !== 'Sin Letra') lyrics[f] = LRC(s.title)
  }
  // Con letra ya puesta no se busca en internet ni se prende Whisper
  fs.writeFileSync(path.join(data, 'my-lyrics.json'), JSON.stringify(lyrics))

  const port = await freePort()
  proc = spawn(electronBin, [...(packaged ? [] : [ROOT, '--no-sandbox']), `--remote-debugging-port=${port}`, '--remote-allow-origins=http://127.0.0.1'], {
    env: { ...process.env, SPOTIDOWN_TEST: '1', SPOTIDOWN_DATA: data, SPOTIDOWN_MUSIC: music }, stdio: 'ignore',
  })
  let target
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(200)
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && /index\.html/.test(t.url)) } catch {}
  }
  if (!target) throw new Error('la app no abrió')
  ws = new WebSocket(target.webSocketDebuggerUrl, { origin: 'http://127.0.0.1' })
  await new Promise((ok, bad) => { ws.on('open', ok); ws.on('error', bad) })
  ws.on('message', raw => {
    const m = JSON.parse(raw)
    if (m.method === 'Log.entryAdded' && /Content Security Policy/i.test(m.params.entry.text)) cspErrors.push(m.params.entry.text)
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
  })
  await send('Runtime.enable')
  await send('Log.enable')
  // los avisos de la app (notify) quedan a la mano para revisarlos
  await page(`window.__notes = []; window.addEventListener('sd-note', e => __notes.push(e.detail)); return true`)
  await until(`return typeof allSongs !== 'undefined' && allSongs.filter(s => !s.online).length === ${SONGS.length}`, 20000)
  // lo que sigue solo al acabarse la fila se pide a YouTube: aquí no (las pruebas no usan internet)
  await page(`window.netRadioOf = async () => []; return 1`)
})

after(async () => {
  ws?.close()
  if (proc && proc.exitCode == null) { proc.kill(); await new Promise(r => { proc.on('exit', r); setTimeout(r, 3000) }) }
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true })
})

test('arranca con las canciones de la carpeta y sin errores', { skip }, async () => {
  // primero salen con el nombre del archivo; las etiquetas (título, artista, carátula) se leen después
  const want = JSON.stringify(SONGS.map(s => s.title).sort())
  await until(`return JSON.stringify(allSongs.map(s => s.title).sort()) === ${JSON.stringify(want)}`, 15000)
  await until(`return allSongs.find(s => s.title === 'Prueba Uno')?.artist === 'Artista A' && !!allSongs.find(s => s.title === 'Prueba Uno').cover`, 15000)
  assert.deepEqual(errors, [])
})

test('tocar una canción en el inicio pone esa, también si es de internet y no está en tu biblioteca', { skip }, async () => {
  // Antes sonaba la primera de la biblioteca (indexOf daba -1)
  const r = await page(`
    const web = Online.toSong({ id: 'abcdefghijk', title: 'Una de Internet', artist: 'Alguien' })
    songByPath.set(web.path, web)
    recentPaths = [web.path, ...recentPaths]
    navigate({ name: 'home' })
    buildHome()
    const tile = [...document.querySelectorAll('#home-tiles .tile')].find(t => t.querySelector('.tile-name').textContent === 'Una de Internet')
    if (!tile) return 'sin tarjeta'
    tile.querySelector('.card-play').click()
    const was = currentSong?.title
    playList([allSongs.find(s => s.title === 'Prueba Uno')], 0, SONGS_CTX)   // ya no se intenta bajar
    // En el celular el botón no se ve: tocar la tarjeta también la pone (no tiene álbum en tu música)
    tile.click()
    const tapped = currentSong?.title
    playList([allSongs.find(s => s.title === 'Prueba Uno')], 0, SONGS_CTX)
    recentPaths = recentPaths.filter(p => p !== web.path)
    return was + ' | ' + tapped`)
  assert.equal(r, 'Una de Internet | Una de Internet')
})

test('reproduce, pasa a la siguiente y pausa', { skip }, async () => {
  await page(`playList(allSongs.filter(s => !s.online), 0, SONGS_CTX); return true`)
  await until(`return !audio.paused && audio.currentTime > 0.5`)
  const first = await page(`return currentSong.title`)
  await page(`nextSong(); return true`)
  await until(`return currentSong.title !== ${JSON.stringify(first)} && audio.currentTime > 0.2`)
  await page(`togglePlay(); return true`)
  assert.equal(await page(`return audio.paused`), true)
})

test('la búsqueda filtra sola mientras escribes', { skip }, async () => {
  await page(`const i = $('search'); i.value = 'prueba'; i.dispatchEvent(new Event('input')); return true`)
  await until(`return view.name === 'search' && searchSongs.length === 2`)
  assert.deepEqual(await page(`return searchSongs.map(s => s.title).sort()`), ['Prueba Dos', 'Prueba Uno'])
  await page(`const i = $('search'); i.value = ''; i.dispatchEvent(new Event('input')); return true`)
})

test('la letra se pinta con la canción', { skip }, async () => {
  await page(`playList([allSongs.find(s => s.title === 'Prueba Dos')], 0, SONGS_CTX); navigate({ name: 'lyrics' }); return true`)
  await until(`return lyricLines.length === 4`)
  await page(`audio.currentTime = 2.5; return true`)
  await until(`return lyricIdx() === 1`.replace('lyricIdx()', 'curLyric'))
  assert.equal(await page(`return lyricLines[curLyric].text`), 'Segunda línea Prueba Dos')
  assert.equal(await page(`return $('lyr-title').textContent`), 'Prueba Dos')
  await page(`audio.pause(); return true`)
})

test('sin letra: no hay botones y Whisper espera 20 s de canción antes de arrancar', { skip }, async () => {
  const r = await page(`
    const s = allSongs.find(x => x.title === 'Sin Letra')
    playList([s], 0, SONGS_CTX)
    await new Promise(r => setTimeout(r, 300))
    audio.pause()
    s.lyrics = ''
    audio.currentTime = 1
    autoGenerateLyrics(s)
    return { soon: !!s.lyricsSoon, gen: !!lyrGen, text: $('lyrics-inner').textContent, buttons: $('lyrics-inner').querySelectorAll('button').length }`)
  assert.equal(r.soon, true)
  assert.equal(r.gen, false, 'no debe arrancar antes de 20 s')
  assert.match(r.text, /no tiene letra/)
  assert.match(r.text, /en unos segundos la empiezo a generar/)
  assert.equal(r.buttons, 0)
  await page(`playList([allSongs.find(s => s.title === 'Prueba Uno')], 0, SONGS_CTX); audio.pause(); return true`)   // así no se prende
})

test('DJ Nat: mientras habla sale en grande y al terminar regresan la carátula y la letra', { skip }, async () => {
  await page(`navigate({ name: 'lyrics' }); dj.speaking = true; djSay('Hola, aquí Nat con algo bueno.'); return true`)
  await until(`return $('view-lyrics').classList.contains('dj-talk')`)
  const talk = await page(`return { text: $('lyr-dj-text').textContent, orb: getComputedStyle($('lyr-orb')).opacity, lyrics: getComputedStyle($('lyrics-scroll')).display }`)
  assert.equal(talk.text, 'Hola, aquí Nat con algo bueno.')
  assert.equal(talk.lyrics, 'none')
  await page(`dj.speaking = false; renderDjPanel(); return true`)
  await until(`return !$('view-lyrics').classList.contains('dj-talk')`)
  assert.equal(await page(`return $('lyr-cover').classList.contains('pop')`), true)
  assert.notEqual(await page(`return getComputedStyle($('lyrics-scroll')).display`), 'none')
})

test('el circulito de DJ abre a Nat en medio', { skip }, async () => {
  await page(`navigate({ name: 'home' }); dj.thinking = true; $('btn-dj').click(); return true`)   // pensando: no arranca nada
  assert.equal(await page(`return view.name`), 'lyrics')
  assert.equal(await page(`return rightMode`), 'dj')
  await page(`dj.thinking = false; renderDjPanel(); return true`)
})

test('una de internet cuyo archivo dice durar de más pasa a la siguiente al llegar a su duración real', { skip }, async () => {
  // El iPhone mide al doble el audio HE-AAC: sonaba la canción y luego minutos de silencio
  await page(`
    const local = allSongs.filter(s => !s.online)
    playList(local, 0, SONGS_CTX)
    await new Promise(r => audio.addEventListener('playing', r, { once: true }))
    currentSong = { ...local[0], online: true, duration: 2 }   // el archivo dura 40 s; la canción "real", 2
    return true`)
  assert.equal(await page(`return fmtTime(getDur())`), '0:02')
  await until(`return currentSong.title !== ${JSON.stringify('Prueba Uno')} && !currentSong.online`)
  await page(`togglePlay(); return true`)
})

test('Nat aprende: lo que quitas rápido, lo que le pides y los estilos que cambias', { skip }, async () => {
  const r = await page(`
    taste = { skip: {}, ask: {}, vibe: {} }
    const local = allSongs.filter(s => !s.online)
    playList(local, 0, SONGS_CTX)
    await new Promise(r => audio.addEventListener('playing', r, { once: true }))
    audio.currentTime = 3
    const s = currentSong, before = tasteFactor(s)
    userNext()
    const skipped = tasteFactor(s) < before
    tasteAdd('ask', 'a:' + fold(splitArtists(s.artist)[0]))
    const asked = tasteFactor(s) > tasteFactor({ ...s, artist: 'Nadie', path: 'x' }) / 2
    const v0 = vibeTaste('cumbia'); tasteAdd('vibe', 'cumbia'); const changed = vibeTaste('cumbia') < v0
    const a0 = vibeTaste('rock'); tasteAdd('ask', 'rock'); const more = vibeTaste('rock') > a0
    countPlay(s); const forgiven = !taste.skip[songKey(s)]
    togglePlay(); taste = { skip: {}, ask: {}, vibe: {} }; save('taste', taste)
    return { skipped, asked, changed, more, forgiven }`)
  assert.deepEqual(r, { skipped: true, asked: true, changed: true, more: true, forgiven: true })
})

test('dedicatoria: Nat la dice y pone la canción dedicada', { skip }, async () => {
  const r = await page(`
    const song = allSongs.filter(s => !s.online)[1]
    openDedicate(song)
    document.getElementById('ded-to').value = 'Evelyn'
    document.getElementById('ded-from').value = 'Victor'
    document.getElementById('ded-msg').value = 'Te quiero mucho'
    document.getElementById('ded-go').click()
    for (let i = 0; i < 80 && !(currentSong === song && dj.log.some(m => m.who === 'dj' && /Evelyn/.test(m.text))); i++) await new Promise(r => setTimeout(r, 250))
    const said = dj.log.filter(m => m.who === 'dj').map(m => m.text).find(t => /Evelyn/.test(t)) || ''
    const res = { playing: currentSong === song, to: /Evelyn/.test(said), from: /Victor/.test(said), overlay: !!document.querySelector('.ded-ov') }
    djStop(); audio.pause()
    return res`)
  assert.deepEqual(r, { playing: true, to: true, from: true, overlay: false })
})

test('Oye Nat: órdenes de voz', { skip }, async () => {
  const r = await page(`
    const local = allSongs.filter(s => !s.online)
    playList(local, 0, SONGS_CTX)
    await new Promise(r => audio.addEventListener('playing', r, { once: true }))
    const first = currentSong
    const notMe = handleVoice('pon la siguiente')
    const heard = handleVoice('Oye Nat, siguiente')
    for (let i = 0; i < 40 && currentSong === first; i++) await new Promise(r => setTimeout(r, 150))
    const next = heard && currentSong !== first
    setVolume(0.5); handleVoice('Nat súbele'); const louder = volume > 0.5
    handleVoice('nat pausa'); const paused = audio.paused
    let asked = null; const orig = djAsk; djAsk = t => { asked = t }
    handleVoice('Oye Nat pon algo para limpiar la casa'); djAsk = orig
    return { notMe, next, louder, paused, asked }`)
  assert.deepEqual(r, { notMe: false, next: true, louder: true, paused: true, asked: 'pon algo para limpiar la casa' })
})

test('enlaces spotidownapp://: hacen lo mismo en las tres versiones y lo desconocido no hace nada', { skip }, async () => {
  const r = await page(`
    const out = {}, a = djAsk, n = userNext, j = openJam
    djAsk = t => { out.pide = t }; userNext = () => { out.sig = true }; openJam = () => { out.jam = true }
    openLink('spotidownapp://pide?q=corridos%20tumbados'); openLink('spotidownapp://siguiente'); openLink('spotidownapp://amigos/')
    openLink('spotidownapp://constructor'); openLink('https://example.com/siguiente'); openLink('nada')
    djAsk = a; userNext = n; openJam = j
    openLink('spotidownapp://paso')
    out.paso = document.querySelectorAll('.pace-ov [data-spm]').length
    document.querySelector('.pace-ov').remove()
    return out`)
  assert.deepEqual(r, { pide: 'corridos tumbados', sig: true, jam: true, paso: 3 })
})

test('volver a leer la música no repinta nada si no cambió; una canción nueva deja quieto lo demás', { skip }, async () => {
  await page(`navigate({ name: 'home' }); await scanLibrary(); await new Promise(r => setTimeout(r, 800))
    window.__paint = 0
    const tile = document.querySelector('#home-tiles .tile'), row = document.querySelector('#lib-list li'), card = document.querySelector('#home-albums .card')
    window.__keep = { tile, row, card }
    window.__mo = new MutationObserver(ms => { for (const m of ms) __paint += m.addedNodes.length + m.removedNodes.length })
    for (const id of ['home-tiles', 'lib-list', 'home-albums', 'home-artists', 'home-genres', 'home-mixes']) __mo.observe(document.getElementById(id), { childList: true, subtree: true })
    return 1`)
  assert.equal(await page(`await scanLibrary(); await scanLibrary(); await new Promise(r => setTimeout(r, 500)); return __paint`), 0)
  const music = path.join(tmp, 'musica'), extra = path.join(music, '05 Nueva.mp3')
  fs.copyFileSync(path.join(music, SONGS[0].file), extra)
  try {
    const r = await page(`await scanLibrary(); await new Promise(r => setTimeout(r, 500))
      return { n: allSongs.filter(s => !s.online).length, row: __keep.row.isConnected }`)
    assert.deepEqual(r, { n: SONGS.length + 1, row: true })
  } finally {
    fs.rmSync(extra, { force: true })
    await page(`__mo.disconnect(); await scanLibrary(); return 1`)
  }
  assert.equal(await page(`return allSongs.filter(s => !s.online).length`), SONGS.length)
})

test('abrir la app otra vez con un enlace se lo pasa a la ventana que ya está', { skip }, async () => {
  await page(`window.__jam = 0; window.__j = openJam; openJam = () => { __jam++ }; return 1`)
  const p = spawn(electronBin, [...(packaged ? [] : [ROOT, '--no-sandbox']), 'spotidownapp://amigos'], {
    env: { ...process.env, SPOTIDOWN_TEST: '1', SPOTIDOWN_DATA: path.join(tmp, 'datos'), SPOTIDOWN_MUSIC: path.join(tmp, 'musica') }, stdio: 'ignore' })
  const closed = new Promise(r => p.on('exit', r))
  try {
    await until(`return __jam === 1`, 10000)
    await Promise.race([closed, sleep(5000).then(() => { throw new Error('la segunda no se cerró') })])
  } finally { p.kill(); await page(`openJam = __j; return 1`) }
})

test('micrófono de escritorio: corta la frase al callarte y no transcribe ruido ni música larga', { skip }, async () => {
  const r = await page(`
    const got = [], cut = __phraseCutter(p => got.push(+(p.length / 16000).toFixed(1)))
    const feed = (sec, amp) => { for (let i = 0; i < sec * 16000 / 512; i++) cut(Float32Array.from({ length: 512 }, () => (Math.random() * 2 - 1) * amp)) }
    feed(2, 0.002); const noise = got.length
    feed(1.5, 0.2); feed(1, 0.002); const one = got.slice()
    feed(0.15, 0.2); feed(1, 0.002); const click = got.length
    feed(12, 0.2); feed(1, 0.002); const long = got.length
    feed(1, 0.2); feed(1, 0.002)
    return { noise, one, click, long, after: got.length }`)
  assert.equal(r.noise, 0)
  assert.equal(r.one.length, 1)
  assert.ok(r.one[0] > 1.9 && r.one[0] < 3, 'dura ' + r.one[0])
  assert.equal(r.click, 1); assert.equal(r.long, 1); assert.equal(r.after, 2)
})

test('al ritmo de tu paso: detecta que caminas y le avisa a Nat una sola vez', { skip }, async () => {
  const r = await page(`
    let called = []; const orig = playAtPace; playAtPace = (spm, mode) => called.push([mode, spm])
    Object.assign(STEP, { mode: 'quieto', cand: null, candN: 0, changedAt: 0 })
    // picos de aceleración como pasos: 2 por segundo (120 por minuto)
    const t0 = performance.now()
    STEP.steps = []
    for (let k = 0; k < 24; k++) STEP.steps.push(t0 - 12000 + k * 500 + 250)
    stepCheck(); stepCheck(); const early = called.length
    stepCheck(); stepCheck()
    playAtPace = orig
    return { early, called: called.map(c => c[0]), spm: called[0]?.[1] }`)
  assert.deepEqual(r, { early: 0, called: ['caminando'], spm: 120 })
})

test('escuchar con amigos: el invitado pone la misma canción en el mismo segundo (por ntfy.sh)', { skip }, async () => {
  const r = await page(`
    const local = allSongs.filter(s => !s.online)
    const code = 'T' + Math.random().toString(36).slice(2, 9).toUpperCase()
    joinJam(code)
    for (let i = 0; i < 40 && jam.es?.readyState !== 1; i++) await new Promise(r => setTimeout(r, 200))   // que se abra la conexión
    await new Promise(r => setTimeout(r, 500))
    const host = 'otro-telefono'
    await api.jamSend(jamTopic(code), JSON.stringify({ t: 'state', from: host, name: 'Victor', song: jamSongOf(local[2]), pos: 10, at: Date.now(), playing: true }))
    for (let i = 0; i < 100 && !(currentSong === local[2] && audio.currentTime > 9); i++) await new Promise(r => setTimeout(r, 250))
    const res = { song: currentSong === local[2], synced: audio.currentTime > 9 && audio.currentTime < 20, ctx: playContext?.key }
    leaveJam(); audio.pause()
    return res`)
  assert.deepEqual(r, { song: true, synced: true, ctx: 'jam:' })
})

test('escuchar con amigos: si ya estabas oyendo esa canción no se corta y tu fila deja de mandar', { skip }, async () => {
  const r = await page(`
    const local = allSongs.filter(s => !s.online)
    playList(local, 1, SONGS_CTX)
    for (let i = 0; i < 40 && !(audio.currentTime > 0.3); i++) await new Promise(r => setTimeout(r, 100))
    const src = audio.src
    jam.role = 'guest'
    await jamApply({ song: jamSongOf(local[1]), pos: audio.currentTime, at: Date.now(), playing: true })
    const res = { same: currentSong === local[1] && audio.src === src && !audio.paused, ctx: playContext?.key, next: upcoming(5).length }
    jam.role = null; audio.pause()
    return res`)
  assert.deepEqual(r, { same: true, ctx: 'jam:', next: 0 })
})

test('si fallan 3 canciones de internet seguidas avisa una vez y sigue con las descargadas', { skip }, async () => {
  const r = await page(`
    __notes.length = 0
    netStreakOk()
    const fake = n => Online.toSong({ id: 'falla' + n + 'xxxxx', title: 'Falla ' + n, artist: 'X' })
    const locals = allSongs.filter(s => !s.online)
    const list = [fake(1), locals[0], fake(2), fake(3), locals[1]]
    playList(list, 0, SONGS_CTX); audio.pause()
    const a = netStreakFail(list[0]), b = netStreakFail(list[2]), c = netStreakFail(list[3])
    const down = netDown()
    filtered = [list[3], fake(4), locals[1]]; currentIdx = 0; currentSong = list[3]
    nextAfterNetFail()
    const next = currentSong.title
    audio.pause()
    const res = { a, b, c, down, next, notes: __notes.filter(n => n.title === 'YouTube está fallando').length }
    netStreakOk()
    return res`)
  assert.equal(r.a, false)
  assert.equal(r.b, false)
  assert.equal(r.c, true)
  assert.equal(r.down, true)
  assert.equal(r.notes, 1)
  assert.equal(r.next, 'Prueba Dos', 'se salta la de internet y pone la descargada')
})

test('de internet: si la pausas reconectándose no vuelve sola, y al darle play sigue donde iba', { skip }, async () => {
  try {
    await page(`
      const l = allSongs.find(s => s.title === 'Prueba Uno')
      window.__nsf = window.netStreamFor; window.__asks = 0; window.__l = l
      window.netStreamFor = async () => { __asks++; if (window.__down) throw new Error('sin red'); return { url: toFileUrl(l.path) } }
      window.__w = { ...Online.toSong({ id: 'reconexion1', title: 'Se Cae', artist: 'X' }), duration: 40 }
      playList([__w], 0, { key: 'prueba', title: 'prueba' }); return 1`)
    await until(`return !audio.paused && audio.currentTime > 0.5`)
    await page(`audio.currentTime = 10; return 1`)
    await until(`return audio.currentTime > 10.2`)
    await page(`window.__down = true; netFailed(__w, new Error('sin red')); togglePlay(); window.__n = __asks; return 1`)
    await sleep(4000)   // el reintento era a los 3 s
    assert.deepEqual(await page(`return [audio.paused, __asks - __n]`), [true, 0])
    await page(`window.__down = false; togglePlay(); return 1`)
    await until(`return !audio.paused && audio.currentTime > 10`)
    // cargando: un toque impaciente no la cancela
    await page(`let go; window.netStreamFor = () => new Promise(r => { go = r }); playList([{ ...__w, path: 'yt:reconexion2' }], 0, { key: 'prueba', title: 'prueba' })
      await new Promise(r => setTimeout(r, 400)); togglePlay(); go({ url: toFileUrl(__l.path) }); return 1`)
    await until(`return !audio.paused && audio.currentTime > 0.3`)
    // terminó de descargarse mientras sonaba y la conexión se cae: sigue con el archivo
    await page(`audio.currentTime = 12; currentSong = __l; filtered = [__l]; audio.dispatchEvent(new Event('error')); return 1`)
    await until(`return !audio.paused && audio.currentTime > 12.2 && netSrc === ''`)
  } finally { await page(`window.netStreamFor = __nsf; window.__down = false; audio.pause(); return 1`) }
})

test('se atora la de internet y ya está bajada en el teléfono: sigue de ahí en el mismo segundo, sin esperar', { skip }, async () => {
  try {
    await page(`
      const l = allSongs.find(s => s.title === 'Prueba Uno')
      window.__nsf = window.netStreamFor; window.__nlf = window.netLocalFor; window.__l = l
      window.netStreamFor = async (s, fresh) => fresh && window.__bajada ? { url: toFileUrl(l.path) } : { url: toFileUrl(l.path) + '?remota' }
      window.netLocalFor = async () => window.__bajada ? toFileUrl(l.path) : null
      playList([{ ...Online.toSong({ id: 'seatora0001', title: 'Se Atora', artist: 'X' }), duration: 40 }], 0, { key: 'prueba', title: 'prueba' }); return 1`)
    await until(`return !audio.paused && audio.currentTime > 0.5`)
    await page(`audio.currentTime = 15; window.__bajada = true; window.__t = Date.now(); netFailed(currentSong, new Error('403')); return 1`)
    await until(`return !audio.src.includes('remota') && !audio.paused && audio.currentTime > 15`, 5000)
    assert.ok(await page(`return Date.now() - __t`) < 2500, 'no esperó los 3 s del reintento')
  } finally { await page(`window.netStreamFor = __nsf; window.netLocalFor = __nlf; window.__bajada = false; audio.pause(); return 1`) }
})

test('una sola canción buscada: lo que sigue se prepara mientras suena y al acabar continúa sola', { skip }, async () => {
  try {
    await page(`
      const l = allSongs.find(s => s.title === 'Prueba Uno')
      window.__nsf = window.netStreamFor; window.__nro = window.netRadioOf; window.__asked = []; window.__l = l
      window.netStreamFor = async s => { __asked.push(s.title); return { url: toFileUrl(l.path) } }
      const mk = (n, t) => ({ ...Online.toSong({ id: 'continua' + String(n).padStart(3, '0'), title: t, artist: 'Banda ' + n }), duration: 40 })
      window.netRadioOf = async () => [1, 2, 3, 4, 5].map(n => mk(n, 'Parecida ' + n))
      window.__mk = mk
      playList([mk(0, 'La Buscada')], 0, { key: 'search:', title: 'Búsqueda' }); return 1`)
    // todavía suena y ya está lista la siguiente (con su enlace): con el teléfono bloqueado no hay que buscar nada
    await until(`return !audio.paused && upcoming(1).length > 0 && __asked.includes('Parecida 1')`, 15000)
    assert.deepEqual(await page(`return [currentSong.title, filtered[upcoming(1)[0]].title]`), ['La Buscada', 'Parecida 1'])
    await page(`audio.currentTime = 39; return 1`)
    await until(`return currentSong.title === 'Parecida 1' && !audio.paused && audio.currentTime > 0.2`, 15000)
    // YouTube no contesta: sigue con algo tuyo, no se queda callada
    await page(`window.netRadioOf = async () => { throw new Error('sin red') }; playList([__mk(9, 'Otra Buscada')], 0, { key: 'search:', title: 'Búsqueda' })
      await new Promise(r => setTimeout(r, 700)); audio.currentTime = 39.5; return 1`)
    await until(`return currentSong.title !== 'Otra Buscada' && !currentSong.online && !audio.paused`, 15000)
    // con repetir la lista, o de invitado con amigos, no se agrega nada
    assert.deepEqual(await page(`
      playList([__l], 0, SONGS_CTX); const out = []
      repeatMode = 1; out.push(await prepareNext()); repeatMode = 0
      jam.role = 'guest'; out.push(await prepareNext()); jam.role = null
      return [...out, filtered.length]`), [false, false, 1])
  } finally { await page(`window.netStreamFor = __nsf; window.netRadioOf = __nro; repeatMode = 0; jam.role = null; audio.pause(); return 1`) }
})

test('pantalla de bloqueo: recibe la duración real aunque el archivo diga el doble, también en las descargadas', { skip }, async () => {
  try {
    await page(`
      const l = allSongs.find(s => s.title === 'Prueba Uno')
      window.__pos = []; window.__sps = navigator.mediaSession.setPositionState.bind(navigator.mediaSession)
      Object.defineProperty(navigator.mediaSession, 'setPositionState', { configurable: true, value: p => { __pos.push(p); __sps(p) } })
      playList([l, allSongs.find(s => s.title === 'Prueba Dos')], 0, SONGS_CTX); return 1`)
    await until(`return !audio.paused && audio.currentTime > 0.3`)
    assert.ok(Math.abs(await page(`return __pos.at(-1).duration`) - 40) < 1)
    // la misma como la ve el iPhone: el archivo dice 40 s y la canción dura 20
    const seen = await page(`
      const out = [], real = currentSong
      for (const s of [{ ...real, online: true, duration: 20 }, { ...real, path: '/x/Descargada.m4a', duration: 20 }, { ...real, path: '/x/otra.mp3', duration: 20 }]) {
        currentSong = s; syncPosition(); out.push(Math.round(__pos.at(-1).duration))
      }
      currentSong = { ...real, path: '/x/Descargada.m4a', duration: 20 }; audio.currentTime = 20
      return out`)
    assert.deepEqual(seen, [20, 20, 40])   // (un .mp3 no se toca: ahí la duración calculada puede fallar)
    await until(`return currentSong.title === 'Prueba Dos' && !audio.paused`)   // y al llegar a la real pasa a la siguiente
  } finally { await page(`delete navigator.mediaSession.setPositionState; audio.pause(); return 1`) }
})

test('repetir una de internet que dice durar de más: da vueltas sin quedarse callada', { skip }, async () => {
  try {
    await page(`const l = allSongs.find(s => s.title === 'Prueba Uno'); window.__rep = repeatMode
      playList([l], 0, SONGS_CTX); await new Promise(r => setTimeout(r, 600))
      repeatMode = 2; window.__loops = 0; let last = 0
      window.__lt = setInterval(() => { if (audio.currentTime < last) __loops++; last = audio.currentTime }, 50)
      currentSong = { ...l, online: true, duration: 1 }; return 1`)
    await until(`return __loops >= 3 && !audio.paused`, 15000)
  } finally { await page(`clearInterval(__lt); repeatMode = __rep; audio.pause(); return 1`) }
})

test('si el almacenamiento se llena, los me gusta sí se guardan', { skip }, async () => {
  const r = await page(`
    let big = 'x'.repeat(1 << 20)
    localStorage.setItem('music-snap', big)
    for (let i = 0; big.length; i++) { try { localStorage.setItem('lleno' + i, big) } catch { big = big.slice(0, big.length >> 1) } }
    save('pruebaLleno', 'y'.repeat(5000))
    const ok = load('pruebaLleno', '').length
    for (const k of Object.keys(localStorage)) if (/^lleno|pruebaLleno/.test(k)) localStorage.removeItem(k)
    return ok`)
  assert.equal(r, 5000)
})

test('en pausa el audio de la app se apaga en la compu (batería), pero no en el teléfono (el play de la pantalla de bloqueo)', { skip }, async () => {
  assert.equal(await page(`return typeof MOBILE_UI !== 'undefined' && MOBILE_UI`), false)
  const r = await page(`
    playList([allSongs.find(s => s.title === 'Prueba Uno')], 0, SONGS_CTX)
    for (let i = 0; i < 40 && !(audio.currentTime > 0.3); i++) await new Promise(r => setTimeout(r, 100))
    audio.pause(); await new Promise(r => setTimeout(r, 5600))
    return audioCtx.state`)
  assert.equal(r, 'suspended')
})

test('el menú de ⋮ no se cierra cuando la letra avanza sola; sí cuando recorres la página', { skip }, async () => {
  const r = await page(`
    const s = allSongs.find(x => x.title === 'Prueba Uno')
    navigate({ name: 'lyrics' })
    openSongMenu(s, 200, 200)
    await new Promise(r => setTimeout(r, 300))
    const abierto = () => !ctxMenu.hidden
    const box = document.getElementById('lyrics-scroll') || document.querySelector('#view-lyrics [class*=scroll]') || document.getElementById('lyrics-inner').parentElement
    box.scrollTop += 60; box.dispatchEvent(new Event('scroll'))
    await new Promise(r => setTimeout(r, 300))
    const trasLetra = abierto()
    document.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 })); box.dispatchEvent(new Event('scroll'))
    await new Promise(r => setTimeout(r, 300))
    return { trasLetra, trasRueda: abierto() }`)
  assert.deepEqual(r, { trasLetra: true, trasRueda: false })
})

test('siguiente y anterior a mano: cambio suave, sin hueco de silencio, y anterior pasa de verdad a la anterior', { skip }, async () => {
  const r = await page(`
    const songs = allSongs.filter(s => !s.online).slice(0, 3)
    window.__mix = mixOn; mixOn = true
    playList(songs, 1, SONGS_CTX)
    for (let i = 0; i < 60 && !(audio.currentTime > 4.5); i++) await new Promise(r => setTimeout(r, 100))
    const buf = new Float32Array(analyser.fftSize)
    const level = () => { analyser.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); return m }
    const measure = async (act, ms) => {
      let gap = 0, longest = 0, t = performance.now()
      act()
      while (performance.now() - t < ms) { await new Promise(r => setTimeout(r, 20)); if (level() < 0.002) { gap += 20; longest = Math.max(longest, gap) } else gap = 0 }
      return longest
    }
    const out = {}
    out.siguiente = await measure(() => userNext(), 2600)
    out.tras = currentSong.title
    for (let i = 0; i < 60 && !(audio.currentTime > 1); i++) await new Promise(r => setTimeout(r, 100))
    out.anterior = await measure(() => userPrev(), 2600)
    out.trasAnterior = currentSong.title
    audio.pause(); mixOn = __mix
    return out`)
  assert.equal(r.tras, 'Otra Cosa')
  assert.equal(r.trasAnterior, 'Prueba Dos')
  assert.ok(r.siguiente <= 120, 'silencio al darle siguiente: ' + r.siguiente + ' ms')
  assert.ok(r.anterior <= 120, 'silencio al darle anterior: ' + r.anterior + ' ms')
})

test('carátula que ya no existe (iOS borró la caché): se vuelve a sacar de la canción', { skip }, async () => {
  const r = await page(`
    const s = allSongs.find(x => x.title === 'Prueba Dos'), good = s.cover
    await ensureMeta(s)
    s.cover = 'file:///no/existe/caratula.jpg'
    navigate({ name: 'album', key: albumKey(s) }); refreshLibraryViews()
    for (let i = 0; i < 40 && !(s.cover && s.cover.startsWith('data:')); i++) await new Promise(r => setTimeout(r, 150))
    return { volvio: !!s.cover && s.cover.startsWith('data:'), rotaEnPantalla: [...document.querySelectorAll('img')].some(i => i.getAttribute('src') === 'file:///no/existe/caratula.jpg' && i.isConnected) }`)
  assert.deepEqual(r, { volvio: true, rotaEnPantalla: false })
})

test('seguridad: sólo se leen canciones de tu carpeta, la ventana no se va a otra página ni abre ventanas', { skip }, async () => {
  const r = await page(`
    const tryIt = p => p.then(() => 'leyó', e => String(e.message).includes('no permitido') ? 'rechazado' : 'otro: ' + e.message)
    const mine = allSongs.find(s => !s.online).path, dir = mine.slice(0, mine.lastIndexOf('/'))
    const out = {
      cancion: await tryIt(api.fileBytes(mine)),
      passwd: await tryIt(api.fileBytes('/etc/passwd')),
      subirCarpetas: await tryIt(api.readMeta(dir + '/../../../../etc/hosts.mp3')),
      fueraDeMusica: await tryIt(api.readAudio('/usr/share/sounds/x.mp3')),
      relativa: await tryIt(api.fileBytes('musica/a.mp3')),
    }
    // código metido en la página (como haría un ataque): la política de contenido no lo deja correr
    const sc = document.createElement('script'); sc.textContent = 'window.__inyectado = 1'; document.body.append(sc)
    out.inyeccionBloqueada = window.__inyectado === undefined
    out.ventana = window.open('https://example.com') === null
    location.href = 'https://example.com'
    await new Promise(r => setTimeout(r, 800))
    out.sigueEnLaApp = location.protocol === 'file:' && typeof allSongs !== 'undefined'
    return out`)
  assert.deepEqual(r, { cancion: 'leyó', passwd: 'rechazado', subirCarpetas: 'rechazado', fueraDeMusica: 'rechazado', relativa: 'rechazado', inyeccionBloqueada: true, ventana: true, sigueEnLaApp: true })
})

test('paneles, menú y ajustes abren sin errores', { skip }, async () => {
  await page(`
    setRight('queue'); setRight('dj')
    openSongMenu(allSongs[0], 200, 200); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    openSettings()
    for (const v of ['songs', 'stats', 'history', 'liked']) navigate({ name: v })
    navigate({ name: 'artist', key: allSongs[0].artist })
    navigate({ name: 'album', key: albumKey(allSongs.find(s => s.title === 'Prueba Uno')) })
    return true`)
  await sleep(500)
  assert.deepEqual(await page(`return viewSongs.map(s => s.title).sort()`), ['Prueba Dos', 'Prueba Uno'])
  assert.deepEqual(errors, [])
})

test('la política de contenido no bloqueó nada de la app en todas las pruebas', { skip }, async () => {
  assert.deepEqual(cspErrors.filter(t => !t.includes("'unsafe-inline'") || !/script/i.test(t)), [])   // (sólo la inyección de la prueba de seguridad)
})

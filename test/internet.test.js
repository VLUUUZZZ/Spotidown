const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const createInternet = require('../internet')
const { pick, safeName } = createInternet

const fmt = (kb, mime, url = 'http://x/' + kb) => ({ average_bitrate: kb * 1000, mime_type: mime, url, has_audio: true, has_video: false, itag: kb })
const item = (id, title, artist) => ({ id, title, artists: [{ name: artist }], album: { name: 'Disco' }, duration: { seconds: 200 },
  thumbnail: { contents: [{ width: 60, url: 'https://yt3.ggpht.com/x=w60-h60-l90' }, { width: 120, url: 'https://yt3.ggpht.com/x=w120-h120-l90' }] } })

function setup(tube) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inet-'))
  const dir = path.join(root, 'datos'), musicDir = path.join(root, 'musica')
  fs.mkdirSync(dir)
  const pcts = []
  return { dir, musicDir, pcts, net: createInternet({ dir, musicDir, connect: async () => tube, onProgress: p => pcts.push(p), cacheOptions: { retryMs: 10 } }) }
}

test('calidad: normal hasta 160 kbps, ahorro hasta 70, y si ninguno cabe el más chico', () => {
  const f = [fmt(48, 'audio/webm'), fmt(128, 'audio/mp4'), fmt(256, 'audio/mp4')]
  assert.equal(pick(f, 'normal').itag, 128)
  assert.equal(pick(f, 'ahorro').itag, 48)
  assert.equal(pick([fmt(300, 'a'), fmt(200, 'a')], 'normal').itag, 200)
  assert.equal(pick([], 'normal'), null)
})

test('nombres de archivo válidos en Windows', () => {
  assert.equal(safeName('AC/DC - ¿Qué? "x" '), 'AC_DC - ¿Qué_ _x_')
  assert.equal(safeName('Fin...'), 'Fin')
  assert.equal(safeName('CON'), 'CON_')
})

test('buscar: canciones con la forma de la app y varias páginas', async () => {
  const more = { contents: { contents: [item('idididid002', 'Dos', 'B')] }, has_continuation: false }
  const { net } = setup({ music: { search: async () => ({ contents: [{ contents: [item('idididid001', 'Uno', 'A')] }], has_continuation: true, getContinuation: async () => more }) } })
  const one = await net.search('x')
  assert.equal(one.length, 1)
  assert.deepEqual({ ...one[0] }, { path: 'yt:idididid001', id: 'idididid001', title: 'Uno', artist: 'A', album: 'Disco', duration: 200,
    cover: 'https://lh3.googleusercontent.com/x=w544-h544-l90', online: true })
  assert.equal((await net.search('x', 3)).length, 2)
})

test('el bloqueo de YouTube llega a la interfaz con su mensaje', async () => {
  const { net } = setup({ getBasicInfo: async (id, { client }) => client === 'IOS' ? { playability_status: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you’re not a bot' } } : { playability_status: { status: 'ERROR' } } })
  await assert.rejects(net.stream('idididid001', 'normal'), /LOGIN_REQUIRED/)
})

test('escuchar y descargar: si un cliente da una dirección que no sirve, usa el siguiente', async () => {
  const data = Buffer.alloc(5 * 1024 * 1024, 7)
  const srv = http.createServer((q, s) => {
    if (q.url === '/mala') { s.writeHead(403); return s.end() }
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(q.headers.range)
    const end = Math.min(+b, data.length - 1)
    s.writeHead(206, { 'content-type': 'audio/mp4', 'content-range': `bytes ${a}-${end}/${data.length}` })
    s.end(data.subarray(+a, end + 1))
  })
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
  const base = `http://127.0.0.1:${srv.address().port}`
  const tube = { getBasicInfo: async (id, { client }) => ({ streaming_data: { adaptive_formats: [fmt(128, 'audio/mp4; codecs="mp4a.40.2"', base + (client === 'ANDROID_VR' ? '/mala' : '/buena'))] } }) }
  const { net, musicDir, dir, pcts } = setup(tube)

  const r = await net.stream('idididid001', 'normal')
  assert.equal(r.url, 'spotidown://net/idididid001?q=normal')
  const res = await net.handle(new Request(r.url, { headers: { range: 'bytes=0-' } }))
  assert.equal(Buffer.from(await res.arrayBuffer()).length, data.length)
  assert.equal((await net.handle(new Request('spotidown://net/..%2Fotro'))).status, 400)
  assert.equal((await net.handle(new Request('spotidown://img/?u=' + encodeURIComponent('https://malo.com/a.jpg')))).status, 403)

  // (la letra ya guardada: la prueba no usa internet)
  fs.writeFileSync(path.join(dir, 'net-lyrics.json'), JSON.stringify({ 'yt:idididid001': 'la la' }))
  const net2 = createInternet({ dir, musicDir, connect: async () => tube, onProgress: p => pcts.push(p) })
  const song = { id: 'idididid001', path: 'yt:idididid001', title: 'Uno: dos', artist: 'A/B', album: 'D' }
  const a = await net2.download(song), b = await net2.download(song)
  assert.equal(a.path, path.join(musicDir, 'Spotidown', 'A_B - Uno_ dos.m4a'))
  assert.equal(b.path, path.join(musicDir, 'Spotidown', 'A_B - Uno_ dos (2).m4a'))
  assert.equal(fs.statSync(a.path).size, data.length)
  assert.equal(pcts.at(-1).pct, 100)
  assert.equal(net2.metaFor(a.path).lyrics, 'la la')
  assert.deepEqual(fs.readdirSync(path.join(musicDir, 'Spotidown')).filter(f => f.startsWith('.')), [])   // nada a medias
  srv.closeAllConnections(); srv.close()
})

test('descargar: un error pasajero de YouTube (503, 429) no la cancela, sigue donde iba', async () => {
  const data = Buffer.from(Array.from({ length: 3 * 1024 * 1024 }, (_, i) => (i * 31 + (i >> 10)) & 255))
  let n = 0
  const srv = http.createServer((q, s) => {
    n++
    if (n === 2 || n === 3) { s.writeHead(n === 2 ? 503 : 429); return s.end() }
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(q.headers.range)
    const end = Math.min(+b, data.length - 1)
    s.writeHead(206, { 'content-type': 'audio/mp4', 'content-range': `bytes ${a}-${end}/${data.length}` })
    s.end(data.subarray(+a, end + 1))
  })
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
  const tube = { getBasicInfo: async () => ({ streaming_data: { adaptive_formats: [fmt(128, 'audio/mp4', `http://127.0.0.1:${srv.address().port}/a`)] } }) }
  const { dir, musicDir } = setup(tube)
  fs.writeFileSync(path.join(dir, 'net-lyrics.json'), JSON.stringify({ 'yt:idididid001': '' }))   // (no busca la letra en internet)
  const net = createInternet({ dir, musicDir, connect: async () => tube, cacheOptions: { retryMs: 10 } })
  const r = await net.download({ id: 'idididid001', path: 'yt:idididid001', title: 'Uno', artist: 'A' }).finally(() => { srv.closeAllConnections(); srv.close() })
  assert.ok(fs.readFileSync(r.path).equals(data))
})

test('si YouTube pide verificar, se pausa 30 min sin pedirle nada más', async () => {
  let calls = 0
  const { net } = setup({ getBasicInfo: async () => { calls++; return { playability_status: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you’re not a bot' } } },
    music: { search: async () => { calls++; return { contents: [] } } } })
  await assert.rejects(net.stream('idididid001', 'normal'), /en pausa hasta las \d{1,2}:\d{2}/)
  const before = calls
  assert.ok(net.pausedUntil() > Date.now() + 29 * 60000)
  await assert.rejects(net.stream('idididid002', 'normal'), /en pausa/)
  await assert.rejects(net.search('x'), /en pausa/)
  assert.equal(calls, before)   // en pausa no se le pidió nada a YouTube
})

test('el cliente que funcionó va primero la siguiente vez', async () => {
  const data = Buffer.alloc(1024, 7)
  const srv = http.createServer((q, s) => {
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(q.headers.range)
    const end = Math.min(+b, data.length - 1)
    s.writeHead(206, { 'content-type': 'audio/mp4', 'content-range': `bytes ${a}-${end}/${data.length}` })
    s.end(data.subarray(+a, end + 1))
  })
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
  const asked = []
  const tube = { getBasicInfo: async (id, { client }) => { asked.push(client)
    return client === 'IOS' ? { streaming_data: { adaptive_formats: [fmt(128, 'audio/mp4', `http://127.0.0.1:${srv.address().port}/a`)] } } : { playability_status: { status: 'ERROR' } } } }
  const { net } = setup(tube)
  await net.stream('idididid001', 'normal')
  assert.deepEqual(asked, ['VISIONOS', 'IOS'])
  asked.length = 0
  await net.stream('idididid002', 'normal')
  assert.deepEqual(asked, ['IOS'])   // ya no se gasta una petición en el que no sirvió
  srv.closeAllConnections(); srv.close()
})

// ── PO token ──────────────────────────────────────────────────────────────────
// Servidor como googlevideo: la sesión 1 (token en el que YouTube no confía) sólo entrega el primer MiB
// y luego 403 con la dirección vigente; la sesión 2 entrega todo
function tokenWorld({ renewOk = true } = {}) {
  const data = Buffer.from(Array.from({ length: 5 * 1024 * 1024 }, (_, i) => (i * 31 + (i >> 10)) & 255))
  const MiB = 1024 * 1024
  const seen = []
  const srv = http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x')
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(q.headers.range)
    seen.push({ pot: u.searchParams.get('pot'), from: +a })
    if (u.searchParams.get('pot') === 'sesion-1' && +a >= MiB) { s.writeHead(403); return s.end() }
    const end = Math.min(+b, data.length - 1)
    s.writeHead(206, { 'content-type': 'audio/mp4', 'content-range': `bytes ${a}-${end}/${data.length}` })
    s.end(data.subarray(+a, end + 1))
  })
  let n = 1
  const calls = { renew: 0, connect: 0, mint: [], info: [] }
  const poToken = {
    get: async () => ({ visitorData: 'vd', session: 'sesion-' + n }),
    renew: async () => { calls.renew++; if (!renewOk) return false; n++; return true },
    mint: async id => { calls.mint.push(id); return 'video-' + id + '-' + n },
    valid: () => true, until: () => Date.now() + 3600e3,
  }
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => {
    const base = `http://127.0.0.1:${srv.address().port}`
    const exp = Math.floor(Date.now() / 1000) + 6 * 3600
    const connect = async tokens => {
      calls.connect++
      const t = await tokens.get()
      return { session: { po_token: t.session }, getBasicInfo: async (id, o) => { calls.info.push(o)
        return { streaming_data: { adaptive_formats: [fmt(128, 'audio/mp4; codecs="mp4a.40.2"', `${base}/a?expire=${exp}`)] } } } }
    }
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inet-'))
    const dir = path.join(root, 'datos'), musicDir = path.join(root, 'musica')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'net-lyrics.json'), JSON.stringify({ 'yt:idididid001': '' }))
    const net = createInternet({ dir, musicDir, connect, poToken, cacheOptions: { retryMs: 10 } })
    ok({ net, data, seen, calls, dir, musicDir, close: () => { srv.closeAllConnections(); srv.close() } })
  }))
}

test('PO token: va el del video al pedir los datos y el de la sesión en la dirección del audio', async () => {
  const w = await tokenWorld()
  await net_stream_all(w)
  assert.equal(w.calls.info[0].client, 'VISIONOS')
  assert.equal(w.calls.info[0].po_token, 'video-idididid001-1')
  assert.equal(w.seen[0].pot, 'sesion-1')
  w.close()
})

async function net_stream_all(w) {
  const r = await w.net.stream('idididid001', 'normal')
  const res = await w.net.handle(new Request(r.url, { headers: { range: 'bytes=0-' } }))
  return Buffer.from(await res.arrayBuffer())
}

test('PO token rechazado al escuchar: sesión nueva y la canción sigue completa', async () => {
  const w = await tokenWorld()
  assert.ok((await net_stream_all(w)).equals(w.data))
  assert.equal(w.calls.renew, 1)
  assert.equal(w.calls.connect, 2)   // la sesión de YouTube se abrió otra vez con el token nuevo
  assert.ok(w.seen.some(x => x.pot === 'sesion-2' && x.from === 1024 * 1024))   // sigue donde se cortó
  assert.deepEqual(w.net.state('idididid001', 'normal'), { have: w.data.length, total: w.data.length, failed: false, cut: false, reason: null })
  const log = fs.readFileSync(path.join(w.dir, 'net-errors.log'), 'utf8')
  assert.match(log, /rechazo: la dirección todavía valía/)
  assert.match(log, /sesión nueva: rechazo al escuchar idididid001/)
  w.close()
})

test('PO token rechazado y sin poder renovar: la interfaz se entera de que fue un rechazo', async () => {
  const w = await tokenWorld({ renewOk: false })
  await assert.rejects(net_stream_all(w))
  const st = w.net.state('idididid001', 'normal')
  assert.equal(st.cut, true)
  assert.equal(st.reason, 'rechazo')
  assert.equal(st.have, 1024 * 1024)
  w.close()
})

test('PO token rechazado al descargar: sesión nueva, vuelve a empezar y el archivo queda completo', async () => {
  const w = await tokenWorld()
  const song = { id: 'idididid001', path: 'yt:idididid001', title: 'Uno', artist: 'A' }
  const r = await w.net.download(song)
  assert.ok(fs.readFileSync(r.path).equals(w.data))
  assert.equal(w.calls.renew, 1)
  assert.deepEqual(fs.readdirSync(path.join(w.musicDir, 'Spotidown')).filter(f => f.startsWith('.')), [])
  w.close()
})

test('PO token rechazado al descargar sin poder renovar: error con motivo y nada a medias', async () => {
  const w = await tokenWorld({ renewOk: false })
  const song = { id: 'idididid001', path: 'yt:idididid001', title: 'Uno', artist: 'A' }
  await assert.rejects(w.net.download(song), e => e.reason === 'rechazo' && /http 403/.test(e.message))
  assert.deepEqual(fs.readdirSync(path.join(w.musicDir, 'Spotidown')), [])
  w.close()
})

// ── Letras ───────────────────────────────────────────────────────────────────
// lrclib simulado: se cambia fetch sólo para las direcciones de lrclib
function withLrclib(handler, fn) {
  const real = global.fetch
  const asked = []
  global.fetch = async (url, o) => {
    const u = new URL(String(url))
    if (u.hostname !== 'lrclib.net') return real(url, o)
    asked.push(Object.fromEntries(u.searchParams))
    const { status = 200, body = [] } = handler(Object.fromEntries(u.searchParams), asked.length) || {}
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }
  return Promise.resolve(fn(asked)).finally(() => { global.fetch = real })
}
const hit = (o = {}) => ({ id: 1, trackName: 'Ella', artistName: 'Peso', albumName: 'G', duration: 200, plainLyrics: 'hola\nadiós', syncedLyrics: null, ...o })

test('letra: con un título con basura ("Video Oficial") la busca limpia, y si no sale, por texto libre', () => withLrclib(
  q => (q.q ? { body: [hit({ syncedLyrics: '[00:01.00]hola' })] } : { body: [] }),
  async asked => {
    const { net } = setup({})
    const lrc = await net.lyrics({ path: '/m/a.mp3', title: 'Ella (Video Oficial)', artist: 'Peso', duration: 201 })
    assert.equal(lrc, '[00:01.00]hola')
    assert.deepEqual(asked[0], { track_name: 'Ella', artist_name: 'Peso' })
    assert.deepEqual(asked[1], { q: 'Peso Ella' })
    await net.lyrics({ path: '/m/a.mp3', title: 'Ella', artist: 'Peso', duration: 201 })
    assert.equal(asked.length, 2)   // ya guardada: no se vuelve a pedir
  }))

test('letra: si lrclib falla no se guarda "sin letra" (se reintenta la próxima vez)', () => withLrclib(
  (q, n) => (n === 1 ? { status: 500 } : { body: [hit()] }),
  async () => {
    const { net } = setup({})
    const song = { path: '/m/b.mp3', title: 'Ella', artist: 'Peso', duration: 200 }
    assert.equal(await net.lyrics(song), null)
    assert.equal(await net.lyrics(song), 'hola\nadiós')
  }))

test('letra tuya: va antes que todo, se guarda entre sesiones y quitarla regresa la de siempre', () => withLrclib(
  () => ({ body: [hit()] }),
  async asked => {
    const { net, dir, musicDir } = setup({})
    const song = { path: '/m/c.mp3', title: 'Ella', artist: 'Peso', duration: 200 }
    assert.equal(net.setMyLyrics(song.path, '  mía\r\nlínea 2  '), 'mía\nlínea 2')
    assert.equal(await net.lyrics(song), 'mía\nlínea 2')
    assert.equal(asked.length, 0)
    const net2 = createInternet({ dir, musicDir, connect: async () => ({}) })
    assert.equal(net2.myLyrics(song.path), 'mía\nlínea 2')
    assert.equal(net2.setMyLyrics(song.path, '   '), null)
    assert.equal(net2.myLyrics(song.path), null)
    assert.equal(await net2.lyrics(song), 'hola\nadiós')
  }))

test('letra: con varios artistas también prueba sólo con el primero', () => withLrclib(
  q => (q.artist_name === 'Natanael Cano' ? { body: [hit({ duration: 336, syncedLyrics: '[00:02.00]olivia' })] } : { body: [] }),
  async asked => {
    const { net } = setup({})
    const lrc = await net.lyrics({ path: 'yt:x', title: 'OLIVIA LA FLAKA', artist: 'Natanael Cano, Tito Double P, Victor Mendivil, Ovi', duration: 336 })
    assert.equal(lrc, '[00:02.00]olivia')
    assert.deepEqual(asked.map(a => a.artist_name), ['Natanael Cano, Tito Double P, Victor Mendivil, Ovi', 'Natanael Cano'])
  }))

test('letra: las que quedaron sin letra con la búsqueda vieja se buscan otra vez (una sola vez)', () => withLrclib(
  () => ({ body: [hit()] }),
  async asked => {
    const { dir, musicDir } = setup({})
    fs.writeFileSync(path.join(dir, 'net-lyrics.json'), JSON.stringify({ 'yt:a': null, 'yt:b': 'vieja' }))
    const net = createInternet({ dir, musicDir, connect: async () => ({}) })
    assert.equal(await net.lyrics({ path: 'yt:b', title: 'B', duration: 200 }), 'vieja')
    assert.equal(await net.lyrics({ path: 'yt:a', title: 'Ella', artist: 'Peso', duration: 200 }), 'hola\nadiós')
    assert.equal(asked.length, 1)
  }))

test('buscar letras a mano: sin vacías, las de duración parecida primero y con la sincronizada marcada', () => withLrclib(
  () => ({ body: [hit({ id: 1, duration: 300 }), hit({ id: 2, duration: 201, syncedLyrics: '[00:01.00]x' }), hit({ id: 3, plainLyrics: null })] }),
  async asked => {
    const { net } = setup({})
    const list = await net.findLyrics({ title: 'Ella (Audio)', artist: 'Peso, Otro', duration: 200 })
    assert.deepEqual(asked[0], { q: 'Peso Ella' })
    assert.deepEqual(list.map(r => [r.id, r.synced]), [[2, true], [1, false]])
    assert.equal(list[0].text, '[00:01.00]x')
    assert.deepEqual(await net.findLyrics({ title: ' ', artist: '' }), [])
  }))

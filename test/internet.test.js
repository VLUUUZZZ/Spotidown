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

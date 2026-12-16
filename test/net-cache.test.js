const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const { createNetCache } = require('../net-cache')

const data = Buffer.from(Array.from({ length: 300000 }, (_, i) => (i * 7 + (i >> 8)) & 255))
// Servidor que entrega por Range; onReq puede contestar otra cosa (fallas)
function serve(onReq = () => false) {
  const reqs = []
  const srv = http.createServer((q, s) => {
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(q.headers.range)
    reqs.push({ url: q.url, from: +a })
    if (onReq(q, s, reqs)) return
    const end = Math.min(+b, data.length - 1)
    s.writeHead(206, { 'content-type': 'audio/mp4; codecs=x', 'content-range': `bytes ${a}-${end}/${data.length}` })
    s.end(data.subarray(+a, end + 1))
  })
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}`, reqs, close: () => { srv.closeAllConnections(); srv.close() } })))
}
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'net-')), 'c')
const opts = { retryMs: 10, giveUpMs: 300, chunk: 50000 }
const body = async r => Buffer.from(await r.arrayBuffer())

test('la canción llega completa y por pedazos (Range)', async () => {
  const s = await serve(), c = createNetCache(tmp(), opts)
  const e = await c.open('a', s.url)
  assert.equal(e.mime, 'audio/mp4')
  const whole = c.respond(e, 'bytes=0-')
  assert.equal(whole.status, 206)
  assert.equal(whole.headers.get('content-range'), `bytes 0-${data.length - 1}/${data.length}`)
  assert.ok((await body(whole)).equals(data))
  const part = c.respond(e, 'bytes=123456-200000')
  assert.ok((await body(part)).equals(data.subarray(123456, 200001)))
  assert.equal(c.respond(e, 'bytes=999999-').status, 416)
  s.close()
})

test('si se cae la red a media canción sigue desde donde iba', async () => {
  let drops = 3
  const s = await serve((q, r, reqs) => reqs.length > 2 && drops-- > 0 && (q.socket.destroy(), true))
  const c = createNetCache(tmp(), opts)
  assert.ok((await body(c.respond(await c.open('a', s.url), null))).equals(data))
  s.close()
})

test('si la dirección ya no sirve (403) pide otra', async () => {
  const s = await serve((q, r, reqs) => q.url === '/vieja' && reqs.length > 1 && (r.writeHead(403), r.end(), true))
  const c = createNetCache(tmp(), opts)
  let asked = 0
  const e = await c.open('a', s.url + '/vieja', { refresh: async () => { asked++; return s.url + '/nueva' } })
  assert.ok((await body(c.respond(e, null))).equals(data))
  assert.equal(asked, 1)
  s.close()
})

test('403 con la dirección todavía vigente es un corte: no pide otra y avisa que se cortó', async () => {
  const s = await serve((q, r, reqs) => reqs.length > 1 && (r.writeHead(403), r.end(), true))
  const c = createNetCache(tmp(), opts)
  let asked = 0
  const exp = Math.floor(Date.now() / 1000) + 6 * 3600
  const e = await c.open('a', s.url + '/x?expire=' + exp, { refresh: async () => { asked++; return s.url + '/nueva' } })
  await assert.rejects(body(c.respond(e, null)))
  assert.equal(asked, 0)
  assert.equal(c.state('a').cut, true)
  s.close()
})

test('sin red de plano: error en lugar de quedarse esperando', async () => {
  const s = await serve((q, r, reqs) => reqs.length > 1 && (q.socket.destroy(), true))
  const c = createNetCache(tmp(), opts)
  const e = await c.open('a', s.url)
  await assert.rejects(body(c.respond(e, null)))
  assert.equal(c.get('a'), null)   // la siguiente vez se abre de nuevo
  s.close()
})

test('sólo se guardan las últimas 5', async () => {
  const s = await serve(), dir = tmp(), c = createNetCache(dir, opts)
  for (const k of 'abcdefg') await c.open(k, s.url)
  assert.equal(c.size(), 5)
  assert.equal(c.get('a'), null)
  assert.ok(c.get('g'))
  s.close()
})

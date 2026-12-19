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

const exp = () => Math.floor(Date.now() / 1000) + 6 * 3600   // una dirección que todavía vale 6 h

test('403 con la dirección vigente es rechazo: pide sesión nueva y, si no la hay, se corta ahí', async () => {
  const s = await serve((q, r, reqs) => reqs.length > 1 && (r.writeHead(403), r.end(), true))
  const c = createNetCache(tmp(), opts)
  const asked = []
  const e = await c.open('a', s.url + '/x?expire=' + exp(), { refresh: async o => { asked.push(o); return null } })
  await assert.rejects(body(c.respond(e, null)))
  assert.deepEqual(asked, [{ rejected: true }])   // una vez: sin sesión nueva no sirve insistir
  assert.deepEqual(c.state('a'), { have: 50000, total: data.length, failed: true, cut: true, reason: 'rechazo' })
  s.close()
})

test('rechazo con sesión nueva: sigue desde donde iba y llega completa', async () => {
  const s = await serve((q, r, reqs) => q.url.startsWith('/vieja') && reqs.length > 1 && (r.writeHead(403), r.end(), true))
  const c = createNetCache(tmp(), opts)
  const e = await c.open('a', s.url + '/vieja?expire=' + exp(), { refresh: async o => (o.rejected ? s.url + '/nueva?expire=' + exp() : null) })
  assert.ok((await body(c.respond(e, null))).equals(data))
  assert.equal(s.reqs.filter(r => r.url.startsWith('/nueva'))[0].from, 50000)   // no vuelve a bajar lo que ya tenía
  s.close()
})

test('410 con la dirección caducada: pide otra (sin sesión nueva)', async () => {
  const s = await serve((q, r, reqs) => q.url === '/vieja' && reqs.length > 1 && (r.writeHead(410), r.end(), true))
  const c = createNetCache(tmp(), opts)
  const asked = []
  const e = await c.open('a', s.url + '/vieja', { refresh: async o => { asked.push(o); return s.url + '/nueva' } })
  assert.ok((await body(c.respond(e, null))).equals(data))
  assert.deepEqual(asked, [{ rejected: false }])
  s.close()
})

test('caducada y sin dirección nueva: se corta y dice por qué', async () => {
  const s = await serve((q, r, reqs) => reqs.length > 1 && (r.writeHead(403), r.end(), true))
  const c = createNetCache(tmp(), opts)
  const e = await c.open('a', s.url + '/x?expire=1', { refresh: async () => null })
  await assert.rejects(body(c.respond(e, null)))
  assert.equal(c.state('a').reason, 'caducada')
  s.close()
})

test('un rango que no es el pedido no se escribe: reintenta y la canción queda intacta', async () => {
  let wrong = 2
  const s = await serve((q, r, reqs) => {
    if (reqs.length < 3 || wrong-- <= 0) return false
    r.writeHead(206, { 'content-type': 'audio/mp4', 'content-range': `bytes 0-49999/${data.length}` })   // otro pedazo
    r.end(data.subarray(0, 50000))
    return true
  })
  const c = createNetCache(tmp(), opts)
  assert.ok((await body(c.respond(await c.open('a', s.url), null))).equals(data))
  s.close()
})

test('si sigue mandando rangos malos se rinde con motivo "rango"', async () => {
  const s = await serve((q, r, reqs) => reqs.length > 1 && (r.writeHead(206, { 'content-range': `bytes 7-9/${data.length}` }), r.end('abc'), true))
  const c = createNetCache(tmp(), opts)
  const e = await c.open('a', s.url)
  await assert.rejects(body(c.respond(e, null)))
  assert.equal(c.state('a').reason, 'rango')
  assert.equal(c.state('a').have, 50000)
  s.close()
})

test('si el cuerpo trae menos bytes que su Content-Range no se usa', async () => {
  const s = await serve((q, r, reqs) => reqs.length === 2 && (r.writeHead(206, { 'content-range': `bytes 50000-99999/${data.length}` }), r.end(data.subarray(50000, 60000)), true))
  const c = createNetCache(tmp(), opts)
  assert.ok((await body(c.respond(await c.open('a', s.url), null))).equals(data))
  s.close()
})

test('la dirección nueva es de otro tamaño: no mezcla dos archivos (motivo "formato")', async () => {
  const other = Buffer.alloc(400000, 1)
  const s = await serve((q, r, reqs) => {
    if (q.url === '/vieja' && reqs.length > 1) { r.writeHead(410); r.end(); return true }
    if (q.url !== '/otra') return false
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(q.headers.range)
    r.writeHead(206, { 'content-range': `bytes ${a}-${b}/${other.length}` }); r.end(other.subarray(+a, +b + 1))
    return true
  })
  const c = createNetCache(tmp(), opts)
  const e = await c.open('a', s.url + '/vieja', { refresh: async () => s.url + '/otra' })
  await assert.rejects(body(c.respond(e, null)))
  assert.equal(c.state('a').reason, 'formato')
  s.close()
})

test('404 no se arregla reintentando: falla de una vez', async () => {
  const s = await serve((q, r, reqs) => reqs.length > 1 && (r.writeHead(404), r.end(), true))
  const c = createNetCache(tmp(), { ...opts, giveUpMs: 5000 })
  const e = await c.open('a', s.url)
  await assert.rejects(body(c.respond(e, null)))
  assert.equal(c.state('a').reason, 'http')
  assert.equal(s.reqs.length, 2)
  s.close()
})

test('un error pasajero del servidor (503) se reintenta y llega completa', async () => {
  let errs = 3
  const s = await serve((q, r, reqs) => reqs.length > 2 && errs-- > 0 && (r.writeHead(503), r.end(), true))
  const c = createNetCache(tmp(), opts)
  assert.ok((await body(c.respond(await c.open('a', s.url), null))).equals(data))
  s.close()
})

test('el registro dice cada cosa: rechazo, red caída y respuesta mala', async () => {
  const lines = []
  const s = await serve((q, r, reqs) => {
    if (reqs.length === 2) { q.socket.destroy(); return true }
    if (reqs.length === 3) { r.writeHead(206, { 'content-range': `bytes 1-2/${data.length}` }); r.end('ab'); return true }
    if (reqs.length === 4) { r.writeHead(403); r.end(); return true }
    return false
  })
  const c = createNetCache(tmp(), { ...opts, log: (w, m) => lines.push(m) })
  const e = await c.open('a', s.url + '/x?expire=' + exp(), { refresh: async () => s.url + '/y?expire=' + exp() })
  assert.ok((await body(c.respond(e, null))).equals(data))
  assert.ok(lines.some(l => /^red: /.test(l)), lines.join('\n'))
  assert.ok(lines.some(l => /respuesta mala en el byte 50000/.test(l)))
  assert.ok(lines.some(l => /http 403 en el byte 50000 .*rechazo/.test(l)))
  s.close()
})

test('sin red de plano: error en lugar de quedarse esperando', async () => {
  const s = await serve((q, r, reqs) => reqs.length > 1 && (q.socket.destroy(), true))
  const c = createNetCache(tmp(), opts)
  const e = await c.open('a', s.url)
  await assert.rejects(body(c.respond(e, null)))
  assert.equal(c.get('a'), null)   // la siguiente vez se abre de nuevo
  assert.equal(c.state('a').reason, 'red')
  s.close()
})

test('las completas siguen sirviendo al volver a abrir la app (sin internet); lo que quedó a medias se borra', async () => {
  const s = await serve(), dir = tmp(), c = createNetCache(dir, opts)
  const e = await c.open('vid00000001-normal', s.url)
  assert.ok((await body(c.respond(e, 'bytes=0-'))).equals(data))
  for (let i = 0; i < 50 && !e.done; i++) await new Promise(r => setTimeout(r, 20))
  fs.writeFileSync(path.join(dir, 'otra-normal-9.bin'), 'a medias')
  s.close()
  const c2 = createNetCache(dir, opts)   // (la app se volvió a abrir)
  const again = c2.get('vid00000001-normal')
  assert.ok(again, 'la encontró')
  assert.equal(again.mime, 'audio/mp4')
  assert.ok((await body(c2.respond(again, 'bytes=1000-'))).equals(data.subarray(1000)))
  assert.ok(!fs.existsSync(path.join(dir, 'otra-normal-9.bin')))
})

test('sólo se guardan las últimas 15', async () => {
  const s = await serve(), dir = tmp(), c = createNetCache(dir, opts)
  for (const k of 'abcdefghijklmnopq') await c.open(k, s.url)
  assert.equal(c.size(), 15)
  assert.equal(c.get('a'), null)
  assert.ok(c.get('q'))
  s.close()
})

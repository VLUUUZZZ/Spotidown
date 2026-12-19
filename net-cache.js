const fs   = require('fs')
const path = require('path')

// Canciones de internet que se están escuchando (en el celular: NetCache.java): se bajan completas a
// un archivo temporal mientras suenan y el reproductor lee de ese archivo. Si se cae la red a media
// canción se sigue desde donde iba, y si YouTube ya no acepta la dirección se pide otra del mismo
// formato. Se guardan las últimas 15, también al cerrar la app (repetir una no gasta datos).
const KEEP     = 15
const CHUNK    = 1024 * 1024       // por pedazos: de un jalón YouTube lo entrega a la velocidad de la canción
const GIVE_UP  = 2 * 60 * 1000     // sin avanzar
const RETRY_MS = 1500

const sleep = ms => new Promise(r => setTimeout(r, ms))

// Un pedazo del audio. Regresa { status, bytes, total, mime }, o { status } si no lo entregó, o
// { status, bad } si entregó algo que no es lo que se pidió (otro rango, otro tamaño): eso no se escribe.
// Si se cae la red lanza el error (lo distingue quien llama)
async function fetchRange(url, from, to, headers = {}) {
  const res = await fetch(url, { headers: { ...headers, Range: `bytes=${from}-${to}` }, signal: AbortSignal.timeout(30000) })
  if (res.status !== 206 && !(res.status === 200 && from === 0)) {
    res.body?.cancel().catch(() => {})
    return { status: res.status }
  }
  const bytes = Buffer.from(await res.arrayBuffer())
  const mime = (res.headers.get('content-type') || 'audio/mp4').split(';')[0].trim()
  if (res.status === 200) return { status: 200, bytes, total: bytes.length, mime }   // no hizo caso al Range: es todo
  const cr = /^bytes (\d+)-(\d+)\/(\d+)\s*$/.exec(res.headers.get('content-range') || '')
  if (!cr) return { status: 206, bad: 'sin Content-Range' }
  const [a, b, total] = [+cr[1], +cr[2], +cr[3]]
  if (a !== from || b > to || b >= total) return { status: 206, bad: `pidió ${from}-${to}, llegó ${a}-${b}/${total}` }
  if (bytes.length !== b - a + 1) return { status: 206, bad: `${a}-${b} son ${b - a + 1} bytes, llegaron ${bytes.length}` }
  return { status: 206, bytes, total, mime }
}

// La dirección del audio trae hasta cuándo vale (expire=, en segundos). Si da 403 y todavía vale, no
// caducó: YouTube rechazó el PO token (o no había). Otra dirección con la misma sesión no sirve
function stillValid(url) {
  try { const exp = +new URL(url).searchParams.get('expire'); return exp > 0 && exp * 1000 > Date.now() + 30000 } catch { return false }
}

// Una ya completa toma el nombre "<clave>.<m4a|webm>.done": al abrir la app sirve tal cual (sin internet)
const doneName = (key, mime) => `${key.replace(/[^\w-]/g, '_')}.${/webm/.test(mime) ? 'webm' : 'm4a'}.done`

function createNetCache(dir, { retryMs = RETRY_MS, giveUpMs = GIVE_UP, chunk = CHUNK, log = () => {} } = {}) {
  fs.mkdirSync(dir, { recursive: true })
  const all = new Map()   // clave → entrada (la última usada va al final)
  let seq = 0
  const entry = (key, props) => ({ key, failed: false, dropped: false, running: false, waiters: new Set(),
    wake() { for (const w of [...this.waiters]) w() }, ...props })
  // Las completas de la vez pasada siguen (las más recientes); lo que quedó a medias se borra
  try {
    const files = fs.readdirSync(dir).map(name => { const p = path.join(dir, name); try { return { name, p, st: fs.statSync(p) } } catch { return null } }).filter(Boolean)
    for (const f of files.sort((a, b) => a.st.mtimeMs - b.st.mtimeMs)) {
      const m = /^([\w-]+)\.(m4a|webm)\.done$/.exec(f.name)
      if (!m || !f.st.size) { fs.rmSync(f.p, { force: true }); continue }
      all.set(m[1], entry(m[1], { file: f.p, mime: m[2] === 'webm' ? 'audio/webm' : 'audio/mp4', total: f.st.size, have: f.st.size, done: true }))
    }
    while (all.size > KEEP) { const k = all.keys().next().value; fs.rmSync(all.get(k).file, { force: true }); all.delete(k) }
  } catch {}

  function touch(key) {
    const e = all.get(key)
    if (e) { all.delete(key); all.set(key, e) }
    return e
  }
  function drop(key) {
    const e = all.get(key)
    if (!e) return
    all.delete(key)
    e.dropped = true
    e.wake()
    fs.promises.rm(e.file, { force: true }).catch(() => {})
  }

  // Empieza una canción. El primer pedazo se baja aquí mismo (se necesita el tamaño y el tipo, y así
  // se sabe si la dirección sirve); el resto, cuando el reproductor la pida.
  // refresh(): otra dirección del mismo audio, o null
  async function open(key, url, { headers, refresh } = {}) {
    const first = await fetchRange(url, 0, chunk - 1, headers)
    if (first.bad) { log('audio', 'respuesta mala al empezar: ' + first.bad); throw new Error('respuesta mala: ' + first.bad) }
    if (!first.bytes || !first.total) throw new Error('http ' + first.status)
    const e = entry(key, { url, headers, refresh, mime: first.mime, total: first.total, have: 0,
      file: path.join(dir, `${key.replace(/[^\w-]/g, '_')}-${++seq}.bin`) })
    await fs.promises.writeFile(e.file, first.bytes)
    e.have = first.bytes.length
    drop(key)
    all.set(key, e)
    while (all.size > KEEP) drop(all.keys().next().value)
    return e
  }

  // Por qué se dejó de bajar (e.reason, lo ve la interfaz con state()):
  //   'rechazo'  403 con la dirección todavía vigente: YouTube no aceptó el PO token de la sesión
  //   'caducada' 403/410 con la dirección vencida y no se pudo sacar otra
  //   'red'      sin conexión (o sin avanzar) por más de giveUpMs
  //   'rango'    el servidor entrega otra cosa que la pedida (no se escribe nada de eso)
  //   'formato'  la dirección nueva es de otro tamaño: no se mezclan bytes de dos archivos
  //   'http'     otro error que no se arregla reintentando (404, 416…)
  const fail = (reason, msg, cut = false) => Object.assign(new Error(msg), { reason, cut })

  async function download(e) {
    if (e.running || e.done) return
    if (e.have >= e.total) { await finish(e); return }
    e.running = true
    e.failed = false
    e.reason = null
    let last = Date.now(), refreshed = 0, bad = 0, netErr = null, out = null
    try {
      out = await fs.promises.open(e.file, 'r+')
      while (e.have < e.total && !e.dropped) {
        let r = null
        try { r = await fetchRange(e.url, e.have, Math.min(e.have + chunk, e.total) - 1, e.headers) }
        catch (err) {
          // se anota cuando cambia (no 80 líneas iguales mientras no hay red)
          if (err.message !== netErr) { netErr = err.message; log('audio', `red: ${err.message} en el byte ${e.have} de ${e.total}`) }
        }
        if (r?.bytes?.length) {
          if (r.total !== e.total) throw fail('formato', `el audio cambió de tamaño (${e.total} → ${r.total})`)
          const { bytesWritten } = await out.write(r.bytes, 0, r.bytes.length, e.have)
          if (bytesWritten !== r.bytes.length) throw fail('rango', `se escribieron ${bytesWritten} de ${r.bytes.length} bytes`)
          e.have += r.bytes.length   // hasta que ya está escrito: lo leído nunca va adelante de lo guardado
          last = Date.now()
          netErr = null
          e.wake()
          continue
        }
        if (r?.bad) {
          log('audio', `respuesta mala en el byte ${e.have}: ${r.bad}`)
          if (++bad > 3) throw fail('rango', 'respuesta mala: ' + r.bad)
          await sleep(retryMs)
          continue
        }
        if (r && (r.status === 403 || r.status === 410)) {
          const rejected = stillValid(e.url)
          log('audio', `http ${r.status} en el byte ${e.have} de ${e.total} (${rejected ? 'rechazo: la dirección todavía valía' : 'caducada'})`)
          // refresh({ rejected }) decide si vale la pena: con rechazo sólo sirve una sesión de PO token nueva
          const url = refreshed++ < 3 && e.refresh
            ? await e.refresh({ rejected }).catch(err => { log('audio', 'no se pudo renovar la dirección: ' + err.message); return null })
            : null
          if (url) { e.url = url; continue }
          // YouTube ya no entrega más: la canción se corta donde va
          throw fail(rejected ? 'rechazo' : 'caducada', 'http ' + r.status, true)
        }
        if (r && r.status >= 400 && r.status < 500 && r.status !== 429) throw fail('http', 'http ' + r.status)
        // Se cayó la red, cambió, o el servidor tuvo un error pasajero (5xx, 429): desde donde iba
        if (Date.now() - last > giveUpMs) throw fail('red', r ? 'http ' + r.status : 'sin datos')
        await sleep(retryMs)
      }
    } catch (err) {
      e.failed = true
      e.reason = err.reason || 'red'
      if (err.cut) e.cut = true
      if (!err.reason) log('audio', 'falla inesperada: ' + err.message)
    } finally {
      e.running = false
      await out?.close().catch(() => {})
      await finish(e)
      e.wake()
    }
  }
  // Completa: toma su nombre final (la próxima vez que abras la app sigue sirviendo)
  async function finish(e) {
    if (e.failed || e.dropped || e.done || e.have < e.total) return
    const to = path.join(dir, doneName(e.key, e.mime))
    try { await fs.promises.rename(e.file, to); e.file = to; e.done = true } catch {}
  }

  // Espera a que ya esté bajado el byte `pos`
  async function waitFor(e, pos, isCancelled) {
    while (pos >= e.have) {
      if (e.failed || e.dropped) throw new Error('no se pudo bajar')
      if (isCancelled()) return
      await new Promise(ok => {
        const done = () => { clearTimeout(t); e.waiters.delete(done); ok() }
        const t = setTimeout(done, 1000)
        e.waiters.add(done)
      })
    }
  }

  // Los bytes [from, to] del archivo, esperando lo que todavía no llega
  function stream(e, from, to) {
    let pos = from, fd = null, cancelled = false
    const close = async () => { const f = fd; fd = null; await f?.close().catch(() => {}) }
    return new ReadableStream({
      async pull(ctrl) {
        try {
          if (pos > to) { await close(); ctrl.close(); return }
          await waitFor(e, pos, () => cancelled)
          if (cancelled) return
          fd = fd || await fs.promises.open(e.file, 'r')
          const n = Math.min(64 * 1024, to + 1 - pos, e.have - pos)
          const { bytesRead, buffer } = await fd.read(Buffer.alloc(n), 0, n, pos)
          if (!bytesRead) throw new Error('no se pudo leer')
          pos += bytesRead
          ctrl.enqueue(new Uint8Array(buffer.buffer, buffer.byteOffset, bytesRead))
        } catch (err) { await close(); if (!cancelled) ctrl.error(err) }
      },
      async cancel() { cancelled = true; e.wake(); await close() },
    })
  }

  // Lo que se le contesta al reproductor, con soporte para adelantar (Range)
  function respond(e, range) {
    touch(e.key)
    download(e)
    const base = { 'Content-Type': e.mime, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
    const m = /^bytes=(\d*)-(\d*)$/.exec(range || '')
    if (!m || (!m[1] && !m[2])) return new Response(stream(e, 0, e.total - 1), { status: 200, headers: { ...base, 'Content-Length': String(e.total) } })
    const from = m[1] ? +m[1] : Math.max(0, e.total - +m[2])
    const to   = m[1] && m[2] ? Math.min(+m[2], e.total - 1) : e.total - 1
    if (from > to) return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${e.total}` } })
    return new Response(stream(e, from, to), { status: 206,
      headers: { ...base, 'Content-Length': String(to - from + 1), 'Content-Range': `bytes ${from}-${to}/${e.total}` } })
  }

  const get = key => { const e = all.get(key); return e && !e.failed ? touch(key) : null }
  // Cuánto lleva bajado y si YouTube la cortó (para pasar a la siguiente justo donde se acaba)
  const state = key => { const e = all.get(key); return e ? { have: e.have, total: e.total, failed: e.failed, cut: !!e.cut, reason: e.reason || null } : null }
  return { open, get, respond, state, size: () => all.size }
}

module.exports = { createNetCache, fetchRange, stillValid }

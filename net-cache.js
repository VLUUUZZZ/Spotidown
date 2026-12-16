const fs   = require('fs')
const path = require('path')

// Canciones de internet que se están escuchando (en el celular: NetCache.java): se bajan completas a
// un archivo temporal mientras suenan y el reproductor lee de ese archivo. Si se cae la red a media
// canción se sigue desde donde iba, y si YouTube ya no acepta la dirección se pide otra del mismo
// formato. Se guardan las últimas 5 (repetir una no gasta datos).
const KEEP     = 5
const CHUNK    = 1024 * 1024       // por pedazos: de un jalón YouTube lo entrega a la velocidad de la canción
const GIVE_UP  = 2 * 60 * 1000     // sin avanzar
const RETRY_MS = 1500

const sleep = ms => new Promise(r => setTimeout(r, ms))

// Un pedazo del audio. Regresa { status, bytes, total, mime }
async function fetchRange(url, from, to, headers = {}) {
  const res = await fetch(url, { headers: { ...headers, Range: `bytes=${from}-${to}` }, signal: AbortSignal.timeout(30000) })
  if (res.status !== 206 && !(res.status === 200 && from === 0)) {
    res.body?.cancel().catch(() => {})
    return { status: res.status }
  }
  const bytes = Buffer.from(await res.arrayBuffer())
  const cr = /\/(\d+)\s*$/.exec(res.headers.get('content-range') || '')
  return { status: res.status, bytes, total: cr ? +cr[1] : res.status === 200 ? bytes.length : 0,
           mime: (res.headers.get('content-type') || 'audio/mp4').split(';')[0].trim() }
}

// La dirección del audio trae hasta cuándo vale (expire=, en segundos). Si da 403 y todavía vale, no
// caducó: YouTube cortó la canción ahí y pedir otra dirección no sirve (sólo gasta peticiones)
function stillValid(url) {
  try { const exp = +new URL(url).searchParams.get('expire'); return exp > 0 && exp * 1000 > Date.now() + 30000 } catch { return false }
}

function createNetCache(dir, { retryMs = RETRY_MS, giveUpMs = GIVE_UP, chunk = CHUNK, log = () => {} } = {}) {
  // Las de la sesión anterior ya no sirven
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
  fs.mkdirSync(dir, { recursive: true })
  const all = new Map()   // clave → entrada (la última usada va al final)
  let seq = 0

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
    if (!first.bytes || !first.total) throw new Error('http ' + first.status)
    const e = {
      key, url, headers, refresh, mime: first.mime, total: first.total, have: 0, failed: false, dropped: false, running: false,
      file: path.join(dir, `${key.replace(/[^\w-]/g, '_')}-${++seq}.bin`),
      waiters: new Set(),
      wake() { for (const w of [...this.waiters]) w() },
    }
    await fs.promises.writeFile(e.file, first.bytes)
    e.have = first.bytes.length
    drop(key)
    all.set(key, e)
    while (all.size > KEEP) drop(all.keys().next().value)
    return e
  }

  async function download(e) {
    if (e.running || e.have >= e.total) return
    e.running = true
    e.failed = false
    let last = Date.now(), refreshed = 0, out = null
    try {
      out = await fs.promises.open(e.file, 'r+')
      while (e.have < e.total && !e.dropped) {
        let r = null
        try { r = await fetchRange(e.url, e.have, Math.min(e.have + chunk, e.total) - 1, e.headers) } catch {}
        if (r?.bytes?.length) {
          await out.write(r.bytes, 0, r.bytes.length, e.have)
          e.have += r.bytes.length
          last = Date.now()
          e.wake()
          continue
        }
        if (r && (r.status === 403 || r.status === 410)) {   // la dirección ya no sirve: una nueva
          const valid = stillValid(e.url)
          log('audio', `http ${r.status} en el byte ${e.have} de ${e.total} (${valid ? 'corte: la dirección todavía valía' : 'caducada'})`)
          const url = !valid && refreshed++ < 3 && e.refresh ? await e.refresh().catch(() => null) : null
          if (url) { e.url = url; continue }
          // YouTube ya no entrega más (en algunas redes sólo deja el primer pedazo): la canción se corta ahí
          throw Object.assign(new Error('http ' + r.status), { cut: true })
        }
        // Se cayó la red (o cambió): se reintenta desde donde iba
        if (Date.now() - last > giveUpMs) throw new Error('sin datos')
        await sleep(retryMs)
      }
    } catch (err) {
      e.failed = true
      if (err.cut) e.cut = true
    } finally {
      e.running = false
      await out?.close().catch(() => {})
      e.wake()
    }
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
  const state = key => { const e = all.get(key); return e ? { have: e.have, total: e.total, failed: e.failed, cut: !!e.cut } : null }
  return { open, get, respond, state, size: () => all.size }
}

module.exports = { createNetCache, fetchRange }

const path = require('path')
const { Worker } = require('worker_threads')

// PO token (proof of origin) de YouTube: la prueba de BotGuard de que las peticiones salen de un
// navegador de verdad. Con él YouTube deja pasar al cliente VISIONOS y entrega la canción completa;
// sin él sólo da el primer MiB (y luego 403) o pide "confirma que no eres un bot".
// Lo genera potoken-worker.js en otro hilo con el reto de la página de inicio de YouTube; el token de
// sesión va atado al visitorData que da esa misma página.
//   get()    → { visitorData, session, expires }: el actual, o uno nuevo si no hay o va a caducar
//   renew()  → uno nuevo de a fuerza (YouTube no confió en la sesión de BotGuard)
//   mint(id) → token de ese video (null si no se pudo)
// Hay sesiones de BotGuard en las que YouTube no confía: el arreglo es otra sesión, no otro token.

const MARGIN    = 10 * 60 * 1000   // se renueva 10 min antes de que caduque
const MAX_RENEW = 6                // sesiones nuevas forzadas por ventana
const WINDOW    = 10 * 60 * 1000   // (así un rechazo tras otro no se vuelve un martilleo a Google)

module.exports = function createPoToken({ log = () => {} } = {}) {
  let worker = null, n = 0, current = null, making = null
  const pending = new Map()
  const renewals = []

  function start() {
    const w = worker = new Worker(path.join(__dirname, 'potoken-worker.js'))
    w.unref()   // no detiene el cierre de la app
    w.on('message', ({ n, out, error }) => {
      const p = pending.get(n)
      pending.delete(n)
      if (p) error ? p.reject(new Error(error)) : p.resolve(out)
    })
    const die = e => {
      if (worker !== w) return   // ya se había cambiado por otro
      for (const p of pending.values()) p.reject(e)
      pending.clear()
      worker = null; current = null
    }
    w.on('error', die)
    w.on('exit', () => die(new Error('PO token: el hilo se cerró')))
  }
  function call(type, arg) {
    if (!worker) start()
    return new Promise((resolve, reject) => {
      pending.set(++n, { resolve, reject })
      worker.postMessage({ n, type, arg })
    })
  }

  async function make() {
    if (worker) { const w = worker; worker = null; current = null; await w.terminate().catch(() => {}) }   // reto nuevo, hilo nuevo
    const t0 = Date.now()
    const { session, ttl, visitorData } = await call('setup', { home: true })
    if (!session || !visitorData) throw new Error('PO token: la sesión vino vacía')
    // el visitorData de la página viene codificado para URL; la sesión de YouTube lo quiere tal cual
    current = { visitorData: decodeURIComponent(visitorData), session, expires: Date.now() + (ttl ? ttl * 1000 : 6 * 3600 * 1000) }
    log('po token', `sesión nueva en ${Date.now() - t0} ms, vale ${Math.round((current.expires - Date.now()) / 60000)} min`)
    return current
  }
  const valid = () => !!current && Date.now() < current.expires - MARGIN
  function get() {
    if (valid()) return Promise.resolve(current)
    if (!making) making = make().finally(() => { making = null })
    return making
  }
  // false si ya se renovó demasiadas veces en la ventana (entonces no sirve seguir intentando)
  async function renew() {
    if (making) { await making; return true }
    const now = Date.now()
    while (renewals.length && now - renewals[0] > WINDOW) renewals.shift()
    if (renewals.length >= MAX_RENEW) return false
    renewals.push(now)
    making = make().finally(() => { making = null })
    await making
    return true
  }
  async function mint(id) {
    if (!valid()) return null
    try { return await call('mint', id) }
    catch (e) { log('po token', 'no se pudo acuñar el de ' + id + ': ' + e.message); return null }
  }
  // hasta cuándo sirve la sesión que usa el token actual (0 si no hay)
  return { get, renew, mint, valid, until: () => (valid() ? current.expires - MARGIN : 0) }
}

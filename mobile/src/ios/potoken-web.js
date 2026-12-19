// PO token en el iPhone: lo mismo que potoken-worker.js de la compu. BotGuard tiene que correr "en
// youtube.com" (si no, YouTube no da el integrity token), así que corre en una vista web escondida
// (BotGuardPlugin.swift + bg-driver.js); la app hace las peticiones (por la vía nativa) y le pasa el reto.
// get() → { visitorData, session } · mint(id) → token de ese video · renew() → sesión nueva
import { registerPlugin } from '@capacitor/core'
import { GOOG_API_KEY, USER_AGENT, buildURL } from 'bgutils-js/utils'

const REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo'
const MARGIN = 10 * 60000   // se renueva 10 min antes de que caduque

function challengeFromHome(html) {
  const m = html.match(/ytAtN\(\{'R':\s*'((?:[^'\\]|\\.)*)'/)
  if (!m) return null
  const raw = m[1].replace(/\\x([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)))
    .replace(/\\u([0-9a-f]{4})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))).replace(/\\(.)/g, '$1')
  const c = JSON.parse(raw).bgChallenge
  return c ? { program: c.program, globalName: c.globalName, src: c.interpreterUrl?.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue } : null
}

// host.run(código) corre "return …" dentro de la vista de YouTube y regresa { value }
export function createPoTokenWeb({ fetch, host = registerPlugin('BotGuard', { web: () => window.__botGuardWeb }), log = () => {} }) {
  let state = null, making = null
  const inYouTube = async code => (await host.run({ code })).value

  async function make() {
    const t0 = Date.now()
    const html = await (await fetch('https://www.youtube.com/', { headers: { 'accept-language': 'es-MX,es;q=0.9' } })).text()
    const visitorData = html.match(/"VISITOR_DATA":"([^"]+)"/)?.[1]
    const bg = challengeFromHome(html)
    if (!visitorData || !bg?.src) throw new Error('PO token: YouTube no dio el reto')
    const js = await (await fetch('https:' + bg.src)).text()
    await host.reset?.()   // vista nueva: BotGuard deja cosas en su "window"
    const snapshot = await inYouTube(`return await __bg.start(${JSON.stringify({ program: bg.program, globalName: bg.globalName, js })})`)
    const r = await fetch(buildURL('GenerateIT', true), {
      method: 'POST',
      headers: { 'content-type': 'application/json+protobuf', 'x-goog-api-key': GOOG_API_KEY, 'x-user-agent': 'grpc-web-javascript/0.1', 'user-agent': USER_AGENT },
      body: JSON.stringify([REQUEST_KEY, snapshot]),
    })
    const it = await r.json()
    if (typeof it?.[0] !== 'string') throw new Error('PO token: sin integrity token (' + r.status + ')')
    await inYouTube(`return await __bg.minter(${JSON.stringify(it[0])})`)
    const ttl = (+it[1] || 3600) * 1000
    state = { visitorData, session: await inYouTube(`return await __bg.mint(${JSON.stringify(visitorData)})`), until: Date.now() + ttl, made: Date.now() }
    log('po token', `sesión nueva en ${Date.now() - t0} ms, vale ${Math.round(ttl / 60000)} min`)
    return state
  }

  return {
    async get() {
      if (state && Date.now() < state.until - MARGIN) return state
      return making || (making = make().finally(() => { making = null }))
    },
    // Una sola sesión nueva aunque la pidan varios a la vez (la canción, la que sigue, una descarga): si se acaba de
    // hacer una (hace menos de 20 s), sirve ésa
    async renew() {
      if (making) return making
      if (state && Date.now() - state.made < 20000) return state
      state = null
      return this.get()
    },
    async mint(id) { await this.get(); return inYouTube(`return await __bg.mint(${JSON.stringify(String(id))})`) },
  }
}

// Corre en un hilo aparte (worker_threads): BotGuard necesita window/document de jsdom y así no se
// meten en el proceso principal. Saca el reto de YouTube, lo resuelve, pide el integrity token y
// acuña PO tokens: uno de sesión (atado al visitor_data) y los de cada video (atados a su id).
// setup({ home, visitorData }) → { session, ttl, visitorData } · mint(id) → token de ese video
const { parentPort } = require('worker_threads')

const REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo'
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
let minter = null

async function setup({ visitorData, home = true } = {}) {
  const { JSDOM, VirtualConsole } = require('jsdom')
  const { BotGuardClient } = await import('bgutils-js/botguard')
  const { WebPoMinter } = await import('bgutils-js/webpo')
  const { GOOG_API_KEY, USER_AGENT, buildURL } = await import('bgutils-js/utils')
  const { Innertube } = await import('youtubei.js')

  const dom = new JSDOM('<!DOCTYPE html><html lang="es"><head><title></title></head><body></body></html>', {
    url: 'https://www.youtube.com/', referrer: 'https://www.youtube.com/', userAgent: USER_AGENT,
    virtualConsole: new VirtualConsole(),   // sin los avisos de jsdom ("Not implemented: canvas…") en la terminal
  })
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, location: dom.window.location, origin: dom.window.origin })
  if (!Reflect.has(globalThis, 'navigator')) Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator })

  // El reto sale de la página de inicio de YouTube (ytAtN), como lo hace el navegador; ahí mismo viene
  // el visitorData al que se ata la sesión. Si no se encuentra, se pide por InnerTube (/att/get)
  let bg = null
  if (home) {
    const html = await (await fetch('https://www.youtube.com/', { headers: { 'user-agent': BROWSER_UA, 'accept-language': 'es-MX,es;q=0.9' }, signal: AbortSignal.timeout(20000) })).text()
    visitorData = visitorData || html.match(/"VISITOR_DATA":"([^"]+)"/)?.[1] || null
    const m = html.match(/ytAtN\(\{'R':\s*'((?:[^'\\]|\\.)*)'/)
    if (m) {
      const raw = m[1].replace(/\\x([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)))
        .replace(/\\u([0-9a-f]{4})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))).replace(/\\(.)/g, '$1')
      const c = JSON.parse(raw).bgChallenge
      if (c) bg = { program: c.program, global_name: c.globalName, src: c.interpreterUrl?.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue }
    }
  }
  if (!bg) {
    const tube = await Innertube.create({ visitor_data: visitorData || undefined, retrieve_player: false, generate_session_locally: true })
    visitorData = visitorData || tube.session.context.client.visitorData
    const c = (await tube.getAttestationChallenge('ENGAGEMENT_TYPE_UNBOUND')).bg_challenge
    if (c) bg = { program: c.program, global_name: c.global_name, src: c.interpreter_url.private_do_not_access_or_else_trusted_resource_url_wrapped_value }
  }
  if (!bg || !bg.src) throw new Error('PO token: YouTube no dio el reto')
  const js = await (await fetch(`https:${bg.src}`, { signal: AbortSignal.timeout(20000) })).text()
  if (!js) throw new Error('PO token: no bajó el intérprete')
  new Function(js)()

  const client = await BotGuardClient.create({ program: bg.program, globalName: bg.global_name, globalObject: globalThis })
  const webPoSignalOutput = []
  const snapshot = await client.snapshot({ webPoSignalOutput })
  const r = await fetch(buildURL('GenerateIT', true), {
    method: 'POST',
    headers: { 'content-type': 'application/json+protobuf', 'x-goog-api-key': GOOG_API_KEY, 'x-user-agent': 'grpc-web-javascript/0.1', 'user-agent': USER_AGENT },
    body: JSON.stringify([REQUEST_KEY, snapshot]),
    signal: AbortSignal.timeout(20000),
  })
  const it = await r.json()
  if (typeof it?.[0] !== 'string') throw new Error('PO token: sin integrity token (' + r.status + ')')
  minter = await WebPoMinter.create({ integrityToken: it[0] }, webPoSignalOutput)
  // segundos que vale el integrity token (YouTube suele dar ~12 h)
  return { ttl: +it[1] || 0, visitorData, session: await minter.mintAsWebsafeString(visitorData) }
}

parentPort.on('message', async ({ n, type, arg }) => {
  try {
    if (type !== 'setup' && !minter) throw new Error('PO token: todavía no hay sesión')
    const out = type === 'setup' ? await setup(arg) : await minter.mintAsWebsafeString(String(arg))
    parentPort.postMessage({ n, out })
  } catch (e) {
    parentPort.postMessage({ n, error: e?.message || String(e) })
  }
})

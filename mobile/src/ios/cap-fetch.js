// fetch por la vía nativa (CapacitorHttp): desde la página, YouTube no deja leer sus respuestas
// (CORS). Lo usan youtubei.js, el PO token y las descargas en el iPhone. Con { binary: true } la
// respuesta trae bytes (los pedazos de una canción).
import { CapacitorHttp, Capacitor } from '@capacitor/core'
import { USER_AGENT } from 'bgutils-js/utils'
import { fromBase64 } from '../store.js'

const WEB = Capacitor.getPlatform() === 'web'
const NO_BODY = new Set([101, 204, 205, 304])

// Un pedazo de canción tal como llega (base64), listo para pegarse al archivo: sin convertirlo de ida y
// vuelta en JavaScript, que trababa la pantalla con cada pedazo de 2 MB
export async function capChunk(url, headers) {
  const r = await CapacitorHttp.request({ url, method: 'GET', headers: { 'user-agent': USER_AGENT, ...headers },
    responseType: 'arraybuffer', connectTimeout: 20000, readTimeout: 30000 })
  const data = typeof r.data === 'string' ? r.data : ''
  const h = new Headers(r.headers || {})
  return { status: r.status, data, size: Math.floor(data.length * 3 / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0), range: h.get('content-range') || '' }
}

export async function capFetch(input, init = {}) {
  const req = typeof Request !== 'undefined' && input instanceof Request ? input : null
  const url = req ? req.url : String(input instanceof URL ? input.href : input)
  const method = String(init.method || req?.method || 'GET').toUpperCase()
  const headers = {}
  if (req) req.headers.forEach((v, k) => { headers[k] = v })
  new Headers(init.headers || {}).forEach((v, k) => { headers[k] = v })
  let data = init.body ?? (req && method !== 'GET' && method !== 'HEAD' ? await req.clone().text() : undefined)
  if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) data = new TextDecoder().decode(data)
  // En la compu (para probar), CapacitorHttp convierte "data" a JSON otra vez si ya viene como texto
  // JSON y YouTube no lo entiende; en el iPhone el texto se manda tal cual (así debe ir)
  const type = Object.entries(headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] || ''
  if (WEB && typeof data === 'string' && /json/i.test(type)) { try { data = JSON.parse(data) } catch {} }
  // Sin esto el iPhone se presenta como "App/1 CFNetwork" y YouTube contesta distinto (sin el reto del
  // PO token, otra página): se presenta como el navegador de escritorio, igual que en la compu
  if (!Object.keys(headers).some(k => k.toLowerCase() === 'user-agent')) headers['user-agent'] = USER_AGENT
  const r = await CapacitorHttp.request({
    url, method, headers, data,
    responseType: init.binary ? 'arraybuffer' : 'text',
    connectTimeout: 20000, readTimeout: 30000,
  })
  let body = null
  if (!NO_BODY.has(r.status)) {
    if (init.binary) body = typeof r.data === 'string' ? fromBase64(r.data) : new Uint8Array(r.data || [])
    else body = typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? '')
  }
  return new Response(body, { status: r.status, headers: r.headers || {} })
}

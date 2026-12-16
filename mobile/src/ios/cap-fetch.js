// fetch por la vía nativa (CapacitorHttp): desde la página, YouTube no deja leer sus respuestas
// (CORS). Lo usan youtubei.js, el PO token y las descargas en el iPhone. Con { binary: true } la
// respuesta trae bytes (los pedazos de una canción).
import { CapacitorHttp } from '@capacitor/core'
import { fromBase64 } from '../store.js'

const NO_BODY = new Set([101, 204, 205, 304])

export async function capFetch(input, init = {}) {
  const req = typeof Request !== 'undefined' && input instanceof Request ? input : null
  const url = req ? req.url : String(input instanceof URL ? input.href : input)
  const method = String(init.method || req?.method || 'GET').toUpperCase()
  const headers = {}
  if (req) req.headers.forEach((v, k) => { headers[k] = v })
  new Headers(init.headers || {}).forEach((v, k) => { headers[k] = v })
  let data = init.body ?? (req && method !== 'GET' && method !== 'HEAD' ? await req.clone().text() : undefined)
  if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) data = new TextDecoder().decode(data)
  // Con content-type JSON, CapacitorHttp convierte "data" a JSON él mismo: si ya viene como texto JSON
  // (youtubei.js, GenerateIT) quedaría convertido dos veces y YouTube no lo entiende
  const type = Object.entries(headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] || ''
  if (typeof data === 'string' && /json/i.test(type)) { try { data = JSON.parse(data) } catch {} }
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

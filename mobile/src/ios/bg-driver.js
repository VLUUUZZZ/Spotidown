// Corre dentro de la vista web escondida del iPhone (BotGuardPlugin.swift), que carga una página vacía
// con dirección base https://www.youtube.com: BotGuard sólo da un token válido si cree que está en
// YouTube (en capacitor://localhost, YouTube lo rechaza). Aquí sólo corre BotGuard; las peticiones las
// hace la app (potoken-web.js) y le pasa lo necesario.
//   __bg.start({ program, globalName, js }) → snapshot (para pedir el integrity token)
//   __bg.minter(integrityToken)             → listo para acuñar
//   __bg.mint(texto)                        → PO token (de la sesión con el visitorData, o de un video con su id)
import { BotGuardClient } from 'bgutils-js/botguard'
import { WebPoMinter } from 'bgutils-js/webpo'

let signals = null, minter = null

window.__bg = {
  async start({ program, globalName, js }) {
    new Function(js)()   // el intérprete de BotGuard (lo bajó la app)
    const client = await BotGuardClient.create({ program, globalName, globalObject: window })
    signals = []
    return client.snapshot({ webPoSignalOutput: signals })
  },
  async minter(integrityToken) {
    minter = await WebPoMinter.create({ integrityToken }, signals)
    return true
  },
  async mint(text) {
    if (!minter) throw new Error('PO token: todavía no hay sesión')
    return minter.mintAsWebsafeString(String(text))
  },
}

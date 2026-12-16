// Lo propio del iPhone (www/ios.js): sólo se carga en iOS, así el APK de Android no lleva youtubei.js
// ni music-metadata. api-mobile.js lo usa en lugar de los plugins de Android (Internet y Music).
import { Internet } from './internet-ios.js'
import { Music } from './music-ios.js'

window.__ios = { Internet, Music }

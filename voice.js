// Voz Dalia (Microsoft Edge, gratis y sin límite), de corrido: el texto completo va en una sola
// petición y Dalia hace sus propias pausas en comas y puntos, como cuando alguien habla.
// (Antes se pedía frase por frase y se pegaban con pausas: la mitad del audio era silencio y sonaba
// lenta y cortada.)
const fs     = require('fs')
const path   = require('path')
const crypto = require('crypto')
const { spawn } = require('child_process')
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts')

const VOICE = 'es-MX-DaliaNeural'
const RATE = '+8%', PITCH = '+2Hz'

function findFfmpeg() {
  for (const p of [path.join(__dirname, '..', 'ffmpeg.exe'), path.join(__dirname, 'ffmpeg.exe')])
    if (fs.existsSync(p)) return p
  return 'ffmpeg'
}
const FFMPEG = findFfmpeg()

// El texto va dentro de SSML: un "&" o "<" (p. ej. "Wisin & Yandel") rompería la petición
const escapeXml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const clean = text => escapeXml(String(text).replace(/\.\.\./g, '…').replace(/\s+/g, ' ').trim())

async function synth(text) {
  const tts = new MsEdgeTTS()
  await tts.setMetadata(VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
  const { audioStream } = tts.toStream(text, { rate: RATE, pitch: PITCH })
  return new Promise((resolve, reject) => {
    const chunks = []
    const timer = setTimeout(() => reject(new Error('network')), 30000)
    audioStream.on('data', c => chunks.push(c))
    audioStream.on('close', () => { clearTimeout(timer); tts.close?.(); chunks.length ? resolve(Buffer.concat(chunks)) : reject(new Error('network')) })
    audioStream.on('error', () => { clearTimeout(timer); reject(new Error('network')) })
  })
}

// mp3 → wav, sin el silencio que Edge deja al principio y al final (así empieza a hablar al instante)
function toWav(mp3, out) {
  const trim = 'silenceremove=start_periods=1:start_threshold=-45dB'
  const args = ['-v', 'error', '-y', '-i', mp3, '-af', `${trim},areverse,${trim},areverse,apad=pad_dur=0.1`, '-ac', '1', '-ar', '24000', out]
  return new Promise((resolve, reject) => {
    const ff = spawn(FFMPEG, args, { windowsHide: true })
    ff.on('error', reject)
    ff.on('close', code => code === 0 ? resolve(out) : reject(new Error('ffmpeg')))
  })
}

module.exports = function createVoice(dir) {
  const VOICE_DIR = path.join(dir, 'dj-voice')
  return {
    async say(text) {
      // v2: de corrido (las de antes, por frases, se borran solas a los 7 días con la limpieza del caché)
      const file = path.join(VOICE_DIR, crypto.createHash('sha1').update('dalia-v2' + text).digest('hex') + '.wav')
      if (fs.existsSync(file)) return file
      fs.mkdirSync(VOICE_DIR, { recursive: true })
      const tmp = `${file}.mp3`
      try {
        fs.writeFileSync(tmp, await synth(clean(text)))
        return await toWav(tmp, file)
      } finally {
        fs.rmSync(tmp, { force: true })
      }
    },
  }
}

Object.assign(module.exports, { clean })

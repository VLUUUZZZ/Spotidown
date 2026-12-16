// Whisper en el celular (Android e iPhone), dentro de la app, en un Web Worker para no trabar la
// pantalla. Es whisper-base (77 MB, se baja la primera vez y queda guardado): en el teléfono el de la
// compu (whisper-small) tardaría 5–10 min por canción. Con tu música medido: whisper-base acierta ~63 %
// de la letra (small ~75 %, tiny ~33 %); para sincronizar una letra de lrclib sobra.
// Mismo trabajo que whisper-worker.js de la compu: tramos de 60 s encimados 5 s, palabra por palabra.
// Mensajes: { pcm: Float32Array 16 kHz mono, language } → { type: 'progress', stage, pct } … { type: 'done', words } | { type: 'error' }
import { pipeline, env } from '@huggingface/transformers'

const MODEL = 'onnx-community/whisper-base_timestamped'
const RATE = 16000
const SEG = 60, OVERLAP = 5

env.allowLocalModels = false
env.useBrowserCache = true                         // el modelo queda guardado en la app
env.backends.onnx.wasm.wasmPaths = new URL('ort/', self.location.href).href   // build.mjs copia ahí los .wasm
env.backends.onnx.wasm.numThreads = 1             // sin aislamiento de origen no hay hilos en el WebView

let asr = null
async function load() {
  if (asr) return asr
  const files = {}
  asr = await pipeline('automatic-speech-recognition', MODEL, {
    dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
    device: 'wasm',
    progress_callback: p => {
      if (p.status !== 'progress' || !p.total) return
      files[p.file] = [p.loaded, p.total]
      const [a, b] = Object.values(files).reduce(([x, y], [l, t]) => [x + l, y + t], [0, 0])
      self.postMessage({ type: 'progress', stage: 'model', pct: Math.floor(a * 100 / b) })
    },
  })
  return asr
}

async function run(pcm, language) {
  const model = await load()
  const total = pcm.length / RATE
  const words = []
  for (let start = 0; start < total; start += SEG - OVERLAP) {
    self.postMessage({ type: 'progress', stage: 'listen', pct: Math.floor(Math.min(start / total, 1) * 100) })
    const end = Math.min(total, start + SEG)
    const out = await model(pcm.subarray(Math.floor(start * RATE), Math.floor(end * RATE)), {
      language, task: 'transcribe', return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5,
      repetition_penalty: 1.15, no_repeat_ngram_size: 8,
    })
    const from = start === 0 ? 0 : start + OVERLAP / 2
    const to = end >= total ? Infinity : end - OVERLAP / 2
    for (const c of out.chunks || []) {
      const t = start + (+c.timestamp[0] || 0)
      if (t < from || t >= to) continue
      words.push({ text: c.text, t, e: c.timestamp[1] == null ? t + 0.3 : start + +c.timestamp[1] })
    }
    if (end >= total) break
  }
  return words
}

self.onmessage = async ({ data: { pcm, language = 'spanish' } }) => {
  try { self.postMessage({ type: 'done', words: await run(pcm, language) }) }
  catch (e) { self.postMessage({ type: 'error', error: e?.message || String(e) }) }
}

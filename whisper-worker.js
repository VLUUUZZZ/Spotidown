// Corre en un proceso aparte: Whisper (whisper-small con tiempos por palabra, transformers.js sobre
// onnxruntime) escucha la canción y regresa cada palabra con su tiempo. El modelo (~240 MB) se baja la
// primera vez a la carpeta de datos de la app. Usa ~1.3 GB de RAM mientras trabaja; al terminar quien
// lo llamó cierra el proceso y se libera.
// Mensajes: { pcm: Float32Array a 16 kHz mono } → { type: 'progress', stage, pct } … { type: 'done', words } | { type: 'error' }
// Para no trabar la compu mientras escucha: prioridad baja (si otra cosa necesita el procesador,
// Whisper espera) y sólo una parte de los núcleos. Es un proceso aparte y no un hilo porque en Linux
// la prioridad es por hilo: se baja aquí, antes de que existan los demás, y todos la heredan
const os = require('os')
// (al micrófono le toca contestar rápido: main.js le pide prioridad normal)
try { os.setPriority(+(process.env.WHISPER_NICE ?? 19)) } catch {}
const send = m => process.send(m)
const workerData = { cacheDir: process.env.WHISPER_CACHE }
const THREADS = Math.max(2, Math.min(4, Math.floor(os.availableParallelism() / 3)))

const MODEL = process.env.WHISPER_MODEL || 'onnx-community/whisper-small_timestamped'
const RATE = 16000
const SEG = 60, OVERLAP = 5   // tramos de 60 s que se enciman 5 s: así se puede decir cuánto lleva

let asr = null
async function load() {
  if (asr) return asr
  const { pipeline, env } = await import('@huggingface/transformers')
  env.cacheDir = workerData.cacheDir
  env.allowRemoteModels = true
  const files = {}
  asr = await pipeline('automatic-speech-recognition', MODEL, {
    dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
    device: 'cpu',
    session_options: { intraOpNumThreads: THREADS, interOpNumThreads: 1 },
    // la primera vez: cuánto lleva bajado el modelo
    progress_callback: p => {
      if (p.status !== 'progress' || !p.total) return
      files[p.file] = [p.loaded, p.total]
      const [a, b] = Object.values(files).reduce(([x, y], [l, t]) => [x + l, y + t], [0, 0])
      send({ type: 'progress', stage: 'model', pct: Math.floor(a * 100 / b) })
    },
  })
  return asr
}

async function run(pcm, language) {
  const model = await load()
  const total = pcm.length / RATE
  const words = []
  for (let start = 0; start < total; start += SEG - OVERLAP) {
    send({ type: 'progress', stage: 'listen', pct: Math.floor(Math.min(start / total, 1) * 100) })
    const end = Math.min(total, start + SEG)
    const out = await model(pcm.subarray(Math.floor(start * RATE), Math.floor(end * RATE)), {
      language, task: 'transcribe', return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5,
      // sin esto se atora repitiendo "eh, eh, eh…" y se salta letra de verdad
      repetition_penalty: 1.15, no_repeat_ngram_size: 8,
    })
    // cada tramo se queda con su parte del medio de lo encimado (ni repetidas ni perdidas)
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

process.on('message', async ({ pcm, language = 'spanish', text, hint }) => {
  if (text) {   // una frase corta del micrófono: sólo el texto
    try {
      const { tokenizer, processor, model } = await load()
      // hint: cómo suenan las órdenes (va como "lo que se dijo antes"); sin esa pista escribe "Oye, no" u
      // "Oye, na" en lugar de "Oye Nat"
      const ids = t => tokenizer.encode(t, { add_special_tokens: false })
      const start = [...(hint ? ids('<|startofprev|> ' + hint) : []), ...ids('<|startoftranscript|><|es|><|transcribe|><|notimestamps|>')]
      const { input_features } = await processor(pcm)
      const out = await model.generate({ input_features, decoder_input_ids: start, max_new_tokens: 60 })
      send({ type: 'text', text: tokenizer.decode(out.tolist()[0].slice(start.length).map(Number), { skip_special_tokens: true }) })
    }
    catch (e) { send({ type: 'error', error: e?.message || String(e) }) }
    return
  }
  try { send({ type: 'done', words: await run(pcm, language) }) }
  catch (e) { send({ type: 'error', error: e?.message || String(e) }) }
})
process.on('disconnect', () => process.exit(0))   // si la app se cierra, éste también

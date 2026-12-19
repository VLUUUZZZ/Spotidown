const fs   = require('fs')
const os   = require('os')
const path = require('path')
const saveJson = require('./save-json')
const { spawn } = require('child_process')

// Claude (claude -p de Claude Code, con la cuenta de la compu) como "cerebro" del DJ en lugar de
// Gemini: escribe lo que dice Nat y entiende lo que le pides. No tiene voz: la voz sigue siendo
// la de Gemini si hay key, o Dalia si no.
const MODEL = 'sonnet'

// Gemini no los usa y Dalia los leería en voz alta
const noEmoji = t => String(t).replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/\s{2,}/g, ' ').trim()

function readJson(p, def) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return def }
}

// Abierta desde el dock la app no trae el PATH de la terminal: se busca también en ~/.local/bin
function findClaude() {
  const dirs = (process.env.PATH || '').split(path.delimiter)
    .concat([path.join(os.homedir(), '.local', 'bin'), path.join(os.homedir(), '.claude', 'local'), '/usr/local/bin', '/usr/bin'])
  for (const d of dirs) {
    const f = path.join(d, 'claude')
    try { fs.accessSync(f, fs.constants.X_OK); return f } catch {}
  }
  return null
}

module.exports = function createClaude(dir) {
  const SETTINGS_PATH = path.join(dir, 'claude.json')
  const settings = readJson(SETTINGS_PATH, {})

  function run(system, prompt, schema, timeoutMs) {
    return new Promise((resolve, reject) => {
      const bin = findClaude()
      if (!bin) return reject(new Error('no-claude'))
      const args = ['-p', '--model', MODEL, '--tools', '', '--no-session-persistence',
        '--setting-sources', '', '--strict-mcp-config', '--output-format', 'json']
      if (system) args.push('--system-prompt', system)
      if (schema) args.push('--json-schema', JSON.stringify(schema))
      const p = spawn(bin, args, { cwd: os.tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] })
      let out = '', err = ''
      const timer = setTimeout(() => { p.kill(); reject(new Error('timeout')) }, timeoutMs)
      p.stdout.on('data', d => { out += d })
      p.stderr.on('data', d => { err += d })
      p.on('error', e => { clearTimeout(timer); reject(e) })
      p.on('close', () => {
        clearTimeout(timer)
        try {
          const j = JSON.parse(out)
          if (j.is_error) throw new Error(String(j.result || 'error'))
          if (schema) {
            const o = j.structured_output || JSON.parse(String(j.result).replace(/^```(?:json)?\s*|\s*```$/g, ''))
            if (typeof o.reply === 'string') o.reply = noEmoji(o.reply)
            return resolve(o)
          }
          const text = noEmoji(j.result || '')
          if (!text) throw new Error('network')
          resolve(text)
        } catch (e) {
          reject(new Error(e.message || err.trim() || 'network'))
        }
      })
      p.stdin.end(prompt)
    })
  }

  return {
    isOn: () => !!settings.on,

    // Pregunta suelta (géneros y ánimo de canciones, musicinfo.js), aunque no sea el cerebro del DJ
    ask: (system, prompt, schema, timeoutMs = 120000) => run(system, prompt, schema, timeoutMs),

    // Lo urgente (te está contestando) espera hasta 20 s; lo de fondo, hasta 60 s
    think: (system, prompt, schema, urgent = false) => run(system, prompt, schema, urgent ? 20000 : 60000),

    async setOn(on) {
      if (on) {
        try { await run('', 'Responde sólo: ok', null, 30000) }
        catch (e) {
          return { ok: false, error: e.message === 'no-claude'
            ? 'No se encontró Claude Code (el comando claude) en esta compu.'
            : 'Claude no contestó. Revisa tu internet o que tengas la sesión iniciada en Claude Code.' }
        }
      }
      settings.on = !!on
      try { saveJson(SETTINGS_PATH, settings) } catch {}
      return { ok: true }
    },
  }
}

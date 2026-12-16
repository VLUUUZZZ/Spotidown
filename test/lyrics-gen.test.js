const test = require('node:test')
const assert = require('node:assert')
const { cleanWords, align, toLines, buildLrc, isSynced, plainLines } = require('../lyrics-gen')

// palabras de Whisper desde un texto: cada una 0.4 s, empezando en t0
const say = (text, t0, step = 0.4) => text.split(' ').map((w, i) => ({ text: w, t: t0 + i * step, e: t0 + (i + 1) * step }))

test('limpieza: fuera "Subtítulos por la comunidad de Amara.org" y los "eh" de más', () => {
  const ws = [...say('hola mundo', 0), ...say('eh, eh, eh, eh, eh, eh,', 2), ...say('Subtítulos por la comunidad de Amara.org', 6), ...say('adiós', 9)]
  assert.deepEqual(cleanWords(ws).map(w => w.text), ['hola', 'mundo', 'eh,', 'eh,', 'eh,', 'adiós'])
})

test('alinear: a cada línea le toca el tiempo en que se canta, aunque Whisper escriba mal algunas palabras', () => {
  const lines = ['Caminando por la calle', 'me encontré con tu recuerdo', 'y la luna me miraba']
  const ws = cleanWords([...say('caminado por la calle', 10), ...say('eh eh', 12), ...say('me encontre con tu recuerdo', 20), ...say('y la luma me miraba', 31.5)])
  const got = align(lines, ws)
  assert.deepEqual(got.map(l => l.text), lines)   // el texto no cambia
  assert.deepEqual(got.map(l => +l.t.toFixed(1)), [10, 20, 31.5])
})

test('alinear: una línea que Whisper no oyó queda entre la anterior y la siguiente, y todo en orden', () => {
  const got = align(['uno dos tres', 'zzz qqq www', 'cuatro cinco seis'], [...say('uno dos tres', 5), ...say('cuatro cinco seis', 15)])
  assert.equal(got[0].t, 5)
  assert.equal(got[2].t, 15)
  assert.ok(got[1].t > 5 && got[1].t < 15)
})

test('alinear: si Whisper metió frases que no son de la letra, no mueven las demás', () => {
  const got = align(['vengo a cantarte', 'toda la noche'], [...say('vengo a cantarte', 3), ...say('gracias gracias señores', 6), ...say('toda la noche', 12)])
  assert.deepEqual(got.map(l => l.t), [3, 12])
})

test('líneas como subtítulos: corta en mayúsculas, no deja palabras sueltas y junta los "oh"', () => {
  const ws = [...say('Esperé tanto por ti que cuando cuenta yo me', 1), { text: 'di', t: 5, e: 7 }, ...say('Oh, oh, oh', 8), ...say('Ya me habías dejado atrás', 10)]
  assert.deepEqual(toLines(ws).map(l => l.text), ['Esperé tanto por ti que cuando cuenta yo me di', 'Oh, oh, oh', 'Ya me habías dejado atrás'])
})

test('líneas como subtítulos: una frase larga sin mayúsculas se parte a las 10 palabras', () => {
  const lines = toLines(say('a b c d e f g h i j k l m n', 0))
  assert.equal(lines[0].text.split(' ').length, 10)
  assert.equal(lines.length, 2)
})

test('LRC: con letra sin tiempos la sincroniza; sin letra (o si ya traía tiempos) la escribe', () => {
  const ws = say('Hola amor mío te extraño', 61)
  assert.equal(buildLrc(ws, 'hola amor mío\n[Coro]\nte extraño'), '[01:01.00]hola amor mío\n[01:02.20]te extraño')
  assert.equal(buildLrc(ws, ''), '[01:01.00]Hola amor mío te extraño')
  assert.equal(buildLrc(ws, '[00:01.00]otra'), '[01:01.00]Hola amor mío te extraño')
  assert.equal(buildLrc([], 'algo'), null)
  assert.equal(buildLrc(say('Subtítulos por Amara.org', 0), ''), null)
})

test('detectar letra sincronizada y quitar [Coro]/[Verso]', () => {
  assert.equal(isSynced('[00:12.34]hola'), true)
  assert.equal(isSynced('hola\n[Coro]'), false)
  assert.deepEqual(plainLines(' uno \n\n[Verso 1]\ndos '), ['uno', 'dos'])
})

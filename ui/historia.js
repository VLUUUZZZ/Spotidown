// Nat cuenta la historia de la canción: un dato corto de Wikipedia en español (gratis, sin cuenta).
// Sólo si el artículo es de verdad de esa canción (o del artista): el título coincide y el texto
// menciona al artista. Se guarda para no buscarlo cada vez.
let songStories = load('songStories', {})
const WIKI = 'https://es.wikipedia.org'
async function songStory(song) {
  if (!song?.title) return null
  const k = songKey(song)
  if (k in songStories) return songStories[k]
  const artist = splitArtists(song.artist)[0] || ''
  const fa = fold(artist), ft = fold(cleanTitle(song.title))
  let story = null
  try {
    const s = await (await fetch(`${WIKI}/w/api.php?action=query&list=search&format=json&origin=*&srlimit=4&srsearch=` + encodeURIComponent(`${cleanTitle(song.title)} ${artist} canción`))).json()
    const hits = (s?.query?.search || []).map(h => h.title)
    if (fa && !hits.some(h => fold(h).replace(/\s*\(.*\)/, '') === fa)) {
      const s2 = await (await fetch(`${WIKI}/w/api.php?action=query&list=search&format=json&origin=*&srlimit=3&srsearch=` + encodeURIComponent(artist))).json()
      hits.push(...(s2?.query?.search || []).map(h => h.title))
    }
    const songHit = hits.find(h => fold(h).replace(/\s*\(.*\)/, '') === ft)
    for (const [title, about] of [[songHit, 'song'], [hits.find(h => fa && fold(h).replace(/\s*\(.*\)/, '') === fa), 'artist']]) {
      if (!title) continue
      const d = await (await fetch(`${WIKI}/api/rest_v1/page/summary/` + encodeURIComponent(title))).json()
      const text = String(d?.extract || '')
      if (!text || (about === 'song' && fa && !fold(text).includes(fa))) continue   // (del artista basta con que el título sea su nombre)
      // la primera o las dos primeras oraciones, cortas
      const sents = text.match(/[^.!?]+[.!?]+(\s|$)/g) || [text]
      let out = sents[0].trim()
      if (out.length < 90 && sents[1]) out += ' ' + sents[1].trim()
      if (out.length > 220) { const cut = out.lastIndexOf(', ', 220); out = (cut > 80 ? out.slice(0, cut) : out.slice(0, out.lastIndexOf(' ', 220))) + '.' }
      story = { about, text: out }
      break
    }
  } catch { return null }   // sin internet: no se guarda, se intenta otra vez
  songStories[k] = story
  const keys = Object.keys(songStories)
  if (keys.length > 500) delete songStories[keys[0]]
  save('songStories', songStories)
  return story
}

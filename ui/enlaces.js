// Lo que usan igual las tres versiones (escritorio, Android y iPhone): los enlaces spotidownapp://… y las
// sugerencias de DJ Nat. Parte de la interfaz: se carga en orden desde index.html.

// spotidownapp://dj, cambia, siguiente, anterior, pausa, play, voz, paso, amigos, resumen, pide?q=…
// Los mandan Atajos y Siri (iPhone), el widget y los accesos del ícono (Android) y el clic derecho en el
// ícono (escritorio). window.setHandsFree y window.stepMenu los pone la pantalla de cada sistema, que es
// quien los conecta (window.__deepLink) cuando ya está lista
function openLink(url) {
  let u
  try { u = new URL(url) } catch { return }
  if (u.protocol !== 'spotidownapp:') return
  const what = (u.host || u.pathname.replace(/^\/+/, '')).replace(/\/+$/, '').toLowerCase()
  const q = u.searchParams.get('q') || u.searchParams.get('texto')
  const go = {
    dj: () => { if (!dj.on) djStart() },
    cambia: () => dj.on ? djSwitch() : djStart(),
    siguiente: () => userNext(), anterior: () => userPrev(),
    pausa: () => userPause(), play: () => { if (audio.paused) togglePlay() },
    voz: () => window.setHandsFree?.(true),
    paso: () => window.stepMenu ? window.stepMenu() : STEP.on || setStepMode(true),
    amigos: () => openJam(), resumen: () => openWrap(),
    pide: () => q && djAsk(q),
  }
  if (Object.hasOwn(go, what)) go[what]()
}

// Sugerencias para Nat armadas con tu música (géneros, moods y artistas que más tienes); con poca música
// tuya se completan con generales (Nat las busca en internet)
const DJ_SURPRISE = 'Sorpréndeme'
const MOOD_PHRASE = { 'm-triste': 'tristes pa la noche', 'm-bailar': 'para bailar', 'm-peda': 'pa la peda',
  'm-romance': 'románticas', 'm-chill': 'tranquilas', 'm-energia': 'con energía', 'm-feliz': 'alegres' }
const DJ_GENERAL = ['Corridos tumbados', 'Regional mexicano', 'Reggaetón', 'Cumbias pa bailar', 'Románticas',
  'Pa la peda', 'Tranquilas pa relajarme', 'Rock en español']
function djSuggestions() {
  const gg = getGenreGroups(), out = []
  for (const g of gg.genres.slice(0, 6)) {
    const has = new Set(g.songs)
    const m = gg.moods.find(m => MOOD_PHRASE[m.key] && !out.some(o => o.includes(MOOD_PHRASE[m.key])) && m.songs.filter(s => has.has(s)).length >= 8)
    out.push(m ? `${g.name} ${MOOD_PHRASE[m.key]}` : `Puro ${g.name.toLowerCase()}`)
  }
  const artists = getGroups().artistList.filter(a => a.name !== UNKNOWN_ARTIST).sort((a, b) => b.songs.length - a.songs.length)
  for (const a of artists.slice(0, 3)) out.splice(1 + out.length % 3, 0, `Algo como ${a.name}`)
  for (const t of DJ_GENERAL) if (out.length < 8 && !out.some(o => fold(o) === fold(t))) out.push(t)
  return [DJ_SURPRISE, ...out.slice(0, 8)]
}
// Lo que se toca en una sugerencia
function djPick(text) {
  if (text !== DJ_SURPRISE) { djAsk(text); return }
  if (!(dj.thinking && audio.paused)) dj.on ? djSwitch(DJ_SURPRISE) : djStart()
}

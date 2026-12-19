// "Oye Nat": órdenes de voz sin tocar la pantalla (manos libres, en el celular). Lo que empieza con
// "Nat" / "Oye Nat" se entiende aquí: siguiente, pausa, súbele… y lo demás se le pide a Nat.
const WAKE_RE = /^(?:oye|hey|ey|ok|órale|orale)?[\s,]*(?:dj\s+|di\s*yei\s+)?(?:nat|nath|nata|natt|nad|naty|nati)\b[\s,.:]*/i
const VOICE_CMDS = [
  [/^(?:pon |ponme )?(?:la )?(?:siguiente|que sigue)|^(?:s[aá]ltal[ae]|salta|cambia de canci[oó]n|otra canci[oó]n|quita esta)/, () => userNext()],
  [/^(?:la )?anterior|^(?:regr[eé]sa(?:te|la)?|la de antes|vuelve a la otra)/, () => prevSong()],
  [/^(?:pausa|p[aá]rale|det[eé]n|cállate|silencio|para la m[uú]sica)/, () => userPause()],
  [/^(?:sigue|reanuda|play|dale play|contin[uú]a|ponle)$/, () => { if (audio.paused) togglePlay() }],
  [/^(?:s[uú]bele|m[aá]s fuerte|m[aá]s volumen|sube (?:el )?volumen)/, () => setVolume(Math.min(1, volume + 0.15))],
  [/^(?:b[aá]jale|m[aá]s bajito|menos volumen|baja (?:el )?volumen)/, () => setVolume(Math.max(0, volume - 0.15))],
  [/^(?:cambia(?:le)?(?: de)? (?:vibra|estilo|rollo)|otra vibra|otro estilo|otro rollo|cambia)$/, () => dj.on ? djSwitch('voz') : djStart()],
  [/^(?:me gusta|dale like|gu[aá]rdala|esta me gusta)/, () => { if (currentSong && !likedPaths.has(currentSong.path)) toggleLike(currentSong) }],
  [/^(?:qu[eé] canci[oó]n ?es|c[oó]mo se llama(?: esta)?|qui[eé]n canta)/, () => {
    if (!currentSong) return
    const t = `Es ${currentSong.title}${currentSong.artist ? ', de ' + currentSong.artist : ''}.`
    djVoice(t).then(f => speak(t, f))
  }],
]

// true si era para Nat (y ya se hizo algo)
function handleVoice(raw) {
  const m = WAKE_RE.exec(String(raw || '').trim())
  if (!m) return false
  const text = raw.trim().slice(m[0].length).trim()
  if (!text) { notify('Te escucho: dime qué pongo'); return true }
  const f = fold(text).replace(/[¿?¡!.,]/g, '').trim()
  for (const [re, fn] of VOICE_CMDS) if (re.test(f)) { fn(); notify('Nat: ' + text); return true }
  djAsk(text)   // "pon algo pa limpiar", "algo como Peso Pluma"…
  return true
}

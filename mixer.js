// Motor de las mezclas: una segunda "tornamesa" toca la canción que se va mientras el <audio>
// principal (que siempre es la canción actual: barra, letra, notificación) entra con la nueva.
// Las curvas (volumen en decibeles, cambio de bajos, filtro que "aleja", eco) se programan de una vez
// en el reloj del AudioContext, así la transición ocurre aunque el celular frene los timers (pantalla
// apagada). La sincronía de golpes ("mano en el disco") ajusta tantito la velocidad de la nueva.
// Global Mixer. Los planes vienen de MixPlan.choosePlan (mix-plan.js).
;(function (root) {
  const wait = ms => new Promise(r => setTimeout(r, ms))
  const once = (el, ev, ms = 4000) => new Promise(r => {
    const t = setTimeout(r, ms)
    el.addEventListener(ev, () => { clearTimeout(t); r() }, { once: true })
  })
  // Curva de volumen en decibeles (de a a b dB), con forma shape(x) en 0..1
  const dbCurve = (a, b, shape = x => x, n = 64) =>
    Float32Array.from({ length: n }, (_, i) => 10 ** ((a + (b - a) * shape(i / (n - 1))) / 20))
  const easeOut = x => Math.sin(x * Math.PI / 2)

  function create({ audioCtx, audio, srcNode, analyser, gainNode }) {
    // La que se va: tornamesa → sin bajos → pasa-altos → volumen (+ envío al eco)
    const deck = new Audio()
    deck.preload = 'auto'
    const dSrc = audioCtx.createMediaElementSource(deck)
    const outEq = audioCtx.createBiquadFilter(), outHp = audioCtx.createBiquadFilter(), outGain = audioCtx.createGain()
    outEq.type = 'lowshelf'; outEq.frequency.value = 220
    outHp.type = 'highpass'; outHp.frequency.value = 20; outHp.Q.value = 0.7
    outGain.gain.value = 0
    dSrc.connect(outEq); outEq.connect(outHp); outHp.connect(outGain); outGain.connect(gainNode)
    const send = audioCtx.createGain(), delay = audioCtx.createDelay(3), fb = audioCtx.createGain(), echoLp = audioCtx.createBiquadFilter()
    send.gain.value = 0; fb.gain.value = 0.5; echoLp.type = 'lowpass'; echoLp.frequency.value = 2500
    outHp.connect(send); send.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(echoLp); echoLp.connect(gainNode)
    // La que entra (el <audio> principal): sin bajos → volumen → analizador (espectro) → volumen general
    const inEq = audioCtx.createBiquadFilter(), inGain = audioCtx.createGain()
    inEq.type = 'lowshelf'; inEq.frequency.value = 220
    srcNode.disconnect(); srcNode.connect(inEq); inEq.connect(inGain); inGain.connect(analyser)

    let token = 0, lockTimer = 0, rateTimer = 0, lockUntil = Infinity
    const params = [inEq.gain, inGain.gain, outEq.gain, outHp.frequency, outGain.gain, send.gain]
    const m = { busy: false, log: [] }
    const L = s => { m.log.push(s); if (m.log.length > 40) m.log.shift() }

    function reset() {
      clearInterval(lockTimer); clearInterval(rateTimer)
      const now = audioCtx.currentTime
      for (const p of params) p.cancelScheduledValues(now)
      inEq.gain.setValueAtTime(0, now); inGain.gain.setValueAtTime(1, now)
      outEq.gain.setValueAtTime(0, now); outHp.frequency.setValueAtTime(20, now)
      outGain.gain.setValueAtTime(0, now); send.gain.setValueAtTime(0, now)
      deck.pause(); deck.removeAttribute('src'); deck.load()
      audio.playbackRate = 1
      m.busy = false
    }

    // La que suena pasa a la tornamesa sin que se note: misma posición (< 10 ms) y cruce de 60 ms
    // src: el archivo ya bajado de esa canción (en el iPhone): si la tornamesa la volvía a pedir a internet tardaba y
    // se oía un tropezón. fast (siguiente/anterior a mano): sin los brinquitos para empatar al milisegundo
    async function handover(my, { src, fast = false } = {}) {
      deck.crossOrigin = src ? null : audio.crossOrigin   // (de internet en escritorio: sin esto la tornamesa queda muda)
      deck.src = src || audio.src; deck.playbackRate = 1
      deck.currentTime = audio.currentTime + 0.2
      await Promise.race([deck.play(), wait(3000).then(() => { throw new Error('la tornamesa no arrancó') })])
      for (let i = 0; i < (fast ? 1 : 5) && my === token; i++) {
        if (fast && Math.abs(deck.currentTime - audio.currentTime) < 0.25) break
        const off = deck.currentTime - audio.currentTime
        if (Math.abs(off) < 0.008) break
        deck.currentTime -= off
        await once(deck, 'seeked'); await wait(80)
      }
      if (my !== token) return false
      const now = audioCtx.currentTime
      outGain.gain.cancelScheduledValues(now); outGain.gain.setValueAtTime(0, now); outGain.gain.linearRampToValueAtTime(1, now + 0.06)
      inGain.gain.cancelScheduledValues(now); inGain.gain.setValueAtTime(1, now); inGain.gain.linearRampToValueAtTime(0, now + 0.06)
      await wait(120)
      return my === token
    }

    async function startIncoming(my, startNext) {
      const playing = once(audio, 'playing', 15000)   // una de internet puede tardar en llegar
      startNext()
      await playing
      return my === token && !audio.paused
    }

    async function run(plan, startNext) {
      if (m.busy) reset()
      const my = ++token
      m.busy = true
      try {
        if (!await handover(my)) return 'cancelled'
        inEq.gain.setValueAtTime(plan.mode === 'C' ? 0 : -30, audioCtx.currentTime)
        if (!await startIncoming(my, startNext)) { if (my === token) reset(); return 'cancelled' }
        audio.preservesPitch = true
        const rate = plan.rate || 1
        audio.playbackRate = rate
        lockUntil = Infinity
        let mixStart = plan.mixStart ?? deck.currentTime
        let want = () => audio.currentTime   // fade: no se empatan golpes
        if (plan.mode !== 'fade') {
          // la nueva se pone a tiempo: su golpe bk cae justo en el golpe de arranque (+ cueShift)
          while (mixStart - deck.currentTime < 0.6) mixStart += plan.PA
          const cs = plan.cueShift || 0
          let bk = plan.bkB
          while (bk < (mixStart + cs - deck.currentTime) * rate + 0.3) bk += plan.PB
          want = () => bk - (mixStart + cs - deck.currentTime) * rate
          for (let i = 0; i < 5 && my === token; i++) {
            const e = audio.currentTime - want()
            if (Math.abs(e) < 0.008) break
            audio.currentTime -= e
            await once(audio, 'seeked'); await wait(60)
          }
          // "Mano en el disco": cada ~60 ms se acelera o frena tantito hasta que acaba la mezcla
          // Se suelta al terminar la mezcla o si la vieja ya se acabó (su posición se congela al final
          // del archivo y seguir midiendo contra ella hacía tambalear el tempo de la nueva)
          const errs = []
          lockTimer = setInterval(() => {
            if (my !== token) return clearInterval(lockTimer)
            const over = deck.ended || deck.paused || deck.currentTime > mixStart + plan.mixLen || audioCtx.currentTime > lockUntil
            if (!over) {
              const e = audio.currentTime - want()
              audio.playbackRate = rate - Math.max(-0.04, Math.min(0.04, e * 0.9))
              if (deck.currentTime >= mixStart) errs.push(Math.abs(e))
            }
            if (over) {
              clearInterval(lockTimer); audio.playbackRate = rate
              if (errs.length) L(`desfase promedio ${Math.round(errs.reduce((a, b) => a + b) / errs.length * 1000)} ms`)
            }
          }, 60)
        } else mixStart = deck.currentTime
        if (my !== token) return 'cancelled'
        // Todo se programa ya, en el reloj del AudioContext
        const t0 = audioCtx.currentTime + Math.max(0, mixStart - deck.currentTime), T = plan.mixLen, PA = plan.PA || 0.5
        const tEnd = t0 + T, cut = plan.cutAt != null ? t0 + (plan.cutAt - mixStart) : tEnd
        lockUntil = Math.min(tEnd, cut)
        for (const p of params) p.cancelScheduledValues(audioCtx.currentTime)
        outGain.gain.setValueAtTime(1, audioCtx.currentTime); inGain.gain.setValueAtTime(0, audioCtx.currentTime)
        if (plan.mode === 'A') {
          // la nueva sube pareja sin bajos la primera mitad; a la mitad, en un golpe, se cambian los
          // bajos; la vieja se va en la mitad de lo que queda, alejándose con el filtro
          const mid = t0 + T / 2
          inGain.gain.setValueCurveAtTime(dbCurve(-40, 0, easeOut), t0, T / 2 - 0.02)
          inEq.gain.setValueAtTime(-30, mid - 0.03); inEq.gain.linearRampToValueAtTime(0, mid)
          outEq.gain.setValueAtTime(0, mid - 0.03); outEq.gain.linearRampToValueAtTime(-30, mid)
          outGain.gain.setValueAtTime(1, mid)
          outGain.gain.setValueCurveAtTime(dbCurve(0, -45, x => x ** 1.5), mid, T / 4)
          outGain.gain.setValueAtTime(0, mid + T / 4 + 0.01)
          outHp.frequency.setValueAtTime(20, mid); outHp.frequency.exponentialRampToValueAtTime(1200, mid + T / 4)
        } else if (plan.mode === 'C') {
          // 4 golpes: la vieja se aleja (filtro), en el último suelta un eco y la nueva, que venía
          // subiendo sin bajos, cae completa en el golpe
          delay.delayTime.setValueAtTime(PA / 2, audioCtx.currentTime)
          outHp.frequency.setValueAtTime(20, t0); outHp.frequency.exponentialRampToValueAtTime(1500, tEnd)
          outGain.gain.setValueAtTime(1, tEnd - PA); outGain.gain.linearRampToValueAtTime(0, tEnd)
          send.gain.setValueAtTime(0, tEnd - PA); send.gain.linearRampToValueAtTime(1, tEnd - PA / 2); send.gain.linearRampToValueAtTime(0, tEnd)
          inEq.gain.setValueAtTime(-24, t0); inEq.gain.setValueAtTime(-24, tEnd - 0.02); inEq.gain.linearRampToValueAtTime(0, tEnd)
          inGain.gain.setValueCurveAtTime(dbCurve(-40, -6, x => x ** 0.7), t0, T - 0.02); inGain.gain.linearRampToValueAtTime(1, tEnd)
        } else {
          inEq.gain.setValueAtTime(0, t0)
          inGain.gain.setValueCurveAtTime(dbCurve(-40, 0, easeOut), t0, T)
          outGain.gain.setValueCurveAtTime(dbCurve(0, -45, x => x * x), t0, T)
          outGain.gain.setValueAtTime(0, tEnd + 0.01)
        }
        // la vieja nunca suena después del fin de su golpe (si al final sólo hablan, se corta)
        if (cut < tEnd) { outGain.gain.cancelAndHoldAtTime(cut); outGain.gain.linearRampToValueAtTime(0, cut + 0.05) }
        L(`${plan.mode} ${T.toFixed(1)} s a ${(rate * 100).toFixed(1)} % · ${plan.why || ''}`)
        // Al acabar: se suelta la tornamesa y la nueva regresa poco a poco a su velocidad
        const left = () => (tEnd - audioCtx.currentTime) * 1000 + 300
        while (my === token && left() > 0) await wait(Math.min(left(), 1000))
        if (my !== token) return 'cancelled'
        clearInterval(lockTimer)
        deck.pause(); deck.removeAttribute('src'); deck.load()
        outHp.frequency.setValueAtTime(20, audioCtx.currentTime); outEq.gain.setValueAtTime(0, audioCtx.currentTime)
        m.busy = false
        if (rate !== 1) {
          let i = 0
          rateTimer = setInterval(() => {
            if (my !== token || ++i > 20) { clearInterval(rateTimer); if (my === token) audio.playbackRate = 1; return }
            audio.playbackRate = rate + (1 - rate) * i / 20
          }, 250)
        }
        return 'done'
      } catch (e) {
        L('error ' + e.message)
        if (my === token) reset()
        return 'cancelled'
      }
    }

    // Tú le diste "siguiente": cambio suave de ~1 s, sin esperar ni empatar golpes
    // fallback: si la canción no se pudo pasar a la tornamesa, el cambio normal (baja suave y entra la otra) en vez del
    // corte seco
    async function quick(startNext, { src, fallback } = {}) {
      if (m.busy) reset()
      const my = ++token
      m.busy = true
      const plain = () => { if (my === token) reset(); (fallback || startNext)() }
      try {
        if (audio.paused || !audio.src) { plain(); return 'done' }
        if (!await handover(my, { src, fast: true }).catch(() => false)) { if (my === token) plain(); return 'done' }
        inEq.gain.setValueAtTime(0, audioCtx.currentTime)
        if (!await startIncoming(my, startNext)) { if (my === token) reset(); return 'cancelled' }
        const t0 = audioCtx.currentTime
        inGain.gain.cancelScheduledValues(t0); inGain.gain.setValueCurveAtTime(dbCurve(-30, 0, easeOut), t0, 1)
        outGain.gain.cancelScheduledValues(t0); outGain.gain.setValueCurveAtTime(dbCurve(0, -45), t0, 1); outGain.gain.setValueAtTime(0, t0 + 1.01)
        await wait(1300)
        if (my === token) { deck.pause(); deck.removeAttribute('src'); deck.load(); m.busy = false }
        return 'done'
      } catch (e) {
        if (my === token) plain()
        return 'cancelled'
      }
    }

    // Deja sólo la canción principal, normal (pausa, elegir otra, adelantar…)
    function cancel() {
      if (!m.busy) return
      token++
      reset()
    }

    return Object.assign(m, { run, quick, cancel, deck })
  }

  root.Mixer = { create }
})(typeof self !== 'undefined' ? self : this)

import { SpeechRecognition } from '@capacitor-community/speech-recognition'
// Pantalla de celular al estilo de la app de Spotify, encima de la interfaz de escritorio:
// barra de abajo (Inicio, Buscar, Tu biblioteca, DJ Nat), pestaña Buscar con "Explorar todo",
// mini reproductor del color de la portada y "Reproduciendo" a pantalla completa.
// Usa funciones de renderer.js (navigate, getGenreGroups…), que ya existen cuando se usan.

const $ = id => document.getElementById(id)
const icon = d => `<svg viewBox="0 0 24 24" fill="currentColor"><path d="${d}"/></svg>`
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const CHEVRON_DOWN = 'M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z'

function setupMobileUi() {
  const body = document.body
  body.dataset.tab = 'home'

  // ── Barra de abajo ──
  const nav = document.createElement('nav')
  nav.className = 'm-nav'
  nav.innerHTML = [
    ['home', 'Inicio', 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z'],
    ['search', 'Buscar', 'M10.5 3a7.5 7.5 0 0 1 5.96 12.05l4.25 4.24-1.42 1.42-4.24-4.25A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z'],
    ['lib', 'Tu biblioteca', 'M20 2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-2 5h-3v5.5a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1 2.5-2.5c.57 0 1.08.19 1.5.51V5h4v2zM4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6z'],
    // Ajustes en lugar del DJ (el DJ tiene su botón en Reproduciendo y su tarjeta en Inicio)
    ['settings', 'Ajustes', 'M19.14 12.94a7.07 7.07 0 0 0 .05-.94 7.07 7.07 0 0 0-.05-.94l2.03-1.58a.49.49 0 0 0 .12-.62l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54A.48.48 0 0 0 13.92 2h-3.84a.48.48 0 0 0-.48.41l-.36 2.54a7.37 7.37 0 0 0-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.72 8.47a.48.48 0 0 0 .12.62l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.49.49 0 0 0-.12.62l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.04.7 1.62.94l.36 2.54c.05.24.25.41.48.41h3.84c.24 0 .44-.17.48-.41l.36-2.54a7.37 7.37 0 0 0 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.62l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z'],
  ].map(([k, label, d]) => `<button data-k="${k}">${icon(d)}<span>${label}</span></button>`).join('')
  body.appendChild(nav)

  // ── Arriba, como Spotify: logo + título de la pestaña, y en Inicio los filtros ──
  const head = document.createElement('div')
  head.className = 'm-head'
  head.innerHTML = '<span class="m-title"></span>'
  document.querySelector('.tb-left').after(head)
  // En Inicio, el saludo con tu nombre (como Spotify): Buenos días / tardes / noches, Kashima
  const greet = () => {
    const h = new Date().getHours()
    const g = h >= 6 && h < 12 ? 'Buenos días' : h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches'
    let n = ''
    try { n = JSON.parse(localStorage.getItem('sd.userName') || '""') } catch {}
    n = String(n || '').trim().split(/\s+/)[0]   // sólo el nombre: con el completo se cortaba
    return n ? g + ', ' + n : g
  }
  const TITLES = { home: greet, search: 'Buscar', lib: 'Tu biblioteca' }
  const title = k => typeof TITLES[k] === 'function' ? TITLES[k]() : TITLES[k] || ''
  setInterval(() => { if (body.dataset.tab === 'home') head.querySelector('.m-title').textContent = title('home') }, 60000)
  head.querySelector('.m-title').textContent = title(body.dataset.tab)

  // ── Buscar: "Explorar todo" con tarjetas de géneros y moods ──
  const NET_CATS = [['Regional mexicano', '#e8115b'], ['Corridos', '#8d67ab'], ['Banda', '#1e3264'], ['Reggaetón', '#e13300'],
    ['Pop en español', '#148a08'], ['Rock en español', '#ba5d07'], ['Cumbia', '#0d73ec'], ['Norteño', '#7358ff'],
    ['Hip hop', '#bc5900'], ['Baladas', '#dc148c'], ['Salsa', '#27856a'], ['Electrónica', '#509bf5']]
  const browse = document.createElement('section')
  browse.className = 'm-browse'
  browse.hidden = true
  browse.innerHTML = '<h2>Explorar todo</h2><div class="m-cards"></div>'
  document.querySelector('.app-layout').appendChild(browse)
  const fillBrowse = () => {
    const gg = window.getGenreGroups?.()
    if (!gg) return
    browse.querySelector('.m-cards').innerHTML = [...gg.genres, ...gg.moods].map(g => {
      const art = g.songs.find(s => s.cover)?.cover
      return `<button class="m-card" data-key="${esc(g.key)}" style="background:rgb(${g.color.join(',')})">
        <span>${esc(g.name)}</span>${art ? `<img src="${art}" alt="">` : ''}</button>`
    }).join('') || NET_CATS.map(([name, color]) =>
      // Sin música clasificada (p. ej. en el iPhone, sin canciones guardadas): categorías que se buscan en internet
      `<button class="m-card m-card-net" data-q="${esc(name)}" style="background:${color}"><span>${esc(name)}</span></button>`).join('')
  }
  browse.addEventListener('click', e => {
    const q = e.target.closest('.m-card-net')?.dataset.q
    if (q) {
      $('search').value = q
      $('search').dispatchEvent(new Event('input', { bubbles: true }))
      return
    }
    const key = e.target.closest('.m-card')?.dataset.key
    if (!key) return
    browse.hidden = true
    window.navigate({ name: 'genre', key })
  })
  // Al escribir se ven los resultados; al borrar, otra vez "Explorar todo"
  $('search').addEventListener('input', () => {
    if (body.dataset.tab === 'search') browse.hidden = !!$('search').value.trim()
  })

  const closePanels = () => {
    body.classList.remove('show-lib')
    if (!$('right-panel').hidden) $('rp-close').click()
  }
  const setTab = k => {
    if (k === 'settings') { window.openSettings?.(); return }
    closePanels()
    body.dataset.tab = k
    head.querySelector('.m-title').textContent = title(k)
    browse.hidden = true
    if (k === 'home') $('btn-home').click()
    if (k === 'lib') body.classList.add('show-lib')
    if (k === 'search') {
      if ($('search').value.trim()) window.navigate({ name: 'search', q: $('search').value.trim() })
      else {
        // Si venías de una playlist o un álbum (p. ej. desde Tu biblioteca) esa página seguía abierta
        // debajo y escondía la barra de arriba con el buscador; se regresa a Inicio, abajo de "Explorar todo"
        if ($('view-home').hidden) $('btn-home').click()
        fillBrowse(); browse.hidden = false
      }
    }
    window.resetNavHistory?.()   // cada pestaña con su propio "atrás"
  }
  nav.addEventListener('click', e => {
    const k = e.target.closest('button')?.dataset.k
    if (k) setTab(k)
    markNav()
  })
  // La ✕ del buscador vacía el texto sin evento "input": se revisa al momento
  $('search-clear').addEventListener('click', () => setTimeout(() => { if (body.dataset.tab === 'search') setTab('search') }, 0))
  // Elegir algo de la biblioteca la cierra
  $('lib-list').addEventListener('click', () => setTimeout(() => body.classList.remove('show-lib'), 0))
  // El logo lleva a Inicio
  $('app-logo').addEventListener('click', () => setTab('home'))

  // Tocar el mini reproductor abre "Reproduciendo" a pantalla completa
  document.querySelector('.bar-left').addEventListener('click', e => {
    if (e.target.closest('.like-btn, a, .link')) return
    if ($('right-panel').hidden || !body.classList.contains('rp-np')) $('btn-np').click()
  })
  const showLyr = document.createElement('button')
  showLyr.className = 'm-show-lyrics'
  showLyr.textContent = 'Mostrar la letra'
  $('np-lyrics').append(showLyr)

  // En el celular los paneles se cierran con la flecha hacia abajo (como Spotify)
  $('rp-close').innerHTML = icon(CHEVRON_DOWN)

  // Color de la portada (renderer.js lo pone de fondo en la vista de letra): para el mini
  // reproductor y el fondo de "Reproduciendo"
  new MutationObserver(() => {
    body.style.setProperty('--m-tint', $('view-lyrics').style.backgroundColor || '')
  }).observe($('view-lyrics'), { attributes: true, attributeFilter: ['style'] })

  // Qué panel está abierto (para el acomodo y la barra de abajo)
  const markNav = () => {
    const dj = !$('right-panel').hidden && !$('rp-dj').hidden
    for (const b of nav.children) b.classList.toggle('on', !dj && b.dataset.k === body.dataset.tab)
  }
  // En "Reproduciendo" los controles van dentro de la pantalla, justo debajo del título (como
  // Spotify: título → barra de tiempo → botones → letra), y al cerrar regresan a la barra
  const center = document.querySelector('.bar-center')
  const barRight = document.querySelector('.bar-right')
  const extra = document.createElement('div')
  extra.className = 'm-np-extra'
  // Letra a pantalla completa (como Spotify): flecha, título y artista arriba; barra de tiempo
  // y play abajo. Va encima de "Reproduciendo".
  const lyr = $('view-lyrics')
  const lyrHead = document.createElement('div')
  lyrHead.className = 'm-lyr-head'
  lyrHead.innerHTML = `<button class="m-lyr-close">${icon(CHEVRON_DOWN)}</button><div><b></b><span></span></div>`
  lyr.prepend(lyrHead)
  const lyrFoot = document.createElement('div')
  lyrFoot.className = 'm-lyr-foot m-host'
  lyr.append(lyrFoot)
  lyrHead.querySelector('.m-lyr-close').addEventListener('click', () => {
    if (!$('btn-back').disabled) $('btn-back').click()
    else window.navigate({ name: 'home' })
  })
  // El micrófono era el ícono de letra de escritorio: en el celular, uno de texto
  $('btn-lyrics').innerHTML = icon('M3 18h12v-2H3v2zM3 6v2h18V6H3zm0 7h18v-2H3v2z')

  // Los controles van donde se ven: letra > Reproduciendo > mini reproductor
  const moveControls = where => {
    if (where === 'lyrics') {
      if (center.parentNode !== lyrFoot) { lyrFoot.append(center); extra.remove() }
    } else if (where === 'np') {
      if (center.parentNode !== $('rp-np')) {
        $('rp-np').querySelector('.np-row').after(center)
        center.after(extra)
        extra.append($('btn-lyrics'), $('btn-queue'))
        if (!extra.querySelector('.m-share')) {
          const sh = document.createElement('button')
          sh.className = 'bar-btn m-share'; sh.title = 'Compartir'
          sh.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor">${window.SHARE_ICON || ''}</svg>`
          sh.addEventListener('click', () => window.openShareSong?.(window.sd?.currentSong || null))
          extra.insertBefore(sh, $('btn-queue'))
        }
      }
    } else if (center.parentNode !== document.querySelector('.player-bar')) {
      document.querySelector('.bar-left').after(center)
      barRight.prepend($('btn-lyrics'), $('btn-queue'))
      extra.remove()
    }
  }
  $('rp-np').classList.add('m-host')
  // La tarjeta de Nat arriba de la letra: tocarla (no sólo la esfera) cambia de estilo
  document.querySelector('#view-lyrics .lyr-side')?.addEventListener('click', e => {
    if (!body.classList.contains('m-dj-on') || $('view-lyrics').classList.contains('dj-talk')) return
    // (Nat "pensando" con la canción sonando sólo prepara lo que sigue: cambiar lo interrumpe)
    const side = e.currentTarget
    if (side.classList.contains('switching') || (sd.dj.thinking && $('audio').paused)) return
    side.classList.add('switching')
    setTimeout(() => side.classList.remove('switching'), 20000)   // por si no encontró nada   // se ve al instante, antes de que Nat empiece a pensar
    $('lyr-dj-vibe').textContent = 'Buscando otra vibra…'
    sd.djSwitch()
  })
  const sync = () => {
    const inNp = !$('right-panel').hidden && !$('rp-np').hidden
    const inLyr = !lyr.hidden
    body.classList.toggle('rp-np', inNp)
    body.classList.toggle('m-lyrics', inLyr)
    if (inLyr) window.syncDjStage?.()   // la esfera de Nat arriba de la letra (si está prendido)
    // En las páginas (playlist, álbum, artista…) arriba sólo va la flecha, como Spotify
    body.classList.toggle('m-sub', !$('view-collection').hidden || !$('view-stats').hidden || !$('view-history').hidden)
    const inQueue = !$('right-panel').hidden && !$('rp-queue').hidden
    body.classList.toggle('m-queue', inQueue)
    if (inQueue) $('rp-title').textContent = 'Fila de reproducción'
    // Sin nada sonando no hay mini reproductor (el corazón sólo aparece con una canción)
    body.classList.toggle('m-nosong', $('bar-like').hidden && !inNp)
    if (inLyr) {
      lyrHead.querySelector('b').textContent = $('np-title').textContent
      lyrHead.querySelector('span').textContent = $('np-artist').textContent
    }
    moveControls(inLyr ? 'lyrics' : inNp ? 'np' : 'bar')
    markNav()
    // En Buscar con el buscador vacío siempre va "Explorar todo" (con la ✕ se borraba sin avisar y
    // abajo se quedaba Inicio, como si estuvieras en esa pestaña)
    if (body.dataset.tab === 'search' && !$('search').value.trim() && !$('view-home').hidden && browse.hidden) { fillBrowse(); browse.hidden = false }
  }
  new MutationObserver(sync).observe(body, { subtree: true, attributes: true, attributeFilter: ['hidden'] })
  sync()
}

// ── Páginas de playlist / álbum / artista / género, menú de canción y "atrás" ──
// (como Spotify: flecha para regresar, "⋮" en cada canción y el menú como hoja desde abajo)
function setupPages() {
  const body = document.body
  // Flecha de regresar arriba a la izquierda de cada página
  const back = document.createElement('button')
  back.className = 'm-page-back'
  back.innerHTML = icon('M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z')
  back.addEventListener('click', () => goBack())
  $('view-collection').prepend(back)
  const back2 = back.cloneNode(true)   // (también en Tus estadísticas)
  back2.addEventListener('click', () => goBack())
  $('view-stats').prepend(back2)
  const back3 = back.cloneNode(true)   // (y en el Historial)
  back3.addEventListener('click', () => goBack())
  $('view-history').prepend(back3)

  // "⋮" de cada canción (es la orilla derecha de la fila): abre su menú
  // Un toque pone la canción (en escritorio un clic selecciona y doble clic la pone: en el
  // celular se sentía como si hubiera que tocar dos veces)
  $('song-list').addEventListener('click', e => {
    const li = e.target.closest('.tr')
    if (!li || e.target.closest('.link, a')) return
    e.preventDefault()
    e.stopPropagation()
    if (e.clientX >= li.getBoundingClientRect().right - 52)
      li.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: e.clientX, clientY: e.clientY }))
    else li.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  }, true)

  // "Buscar" del teclado sólo cierra el teclado (en escritorio Enter ponía la primera canción)
  window.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.target.id !== 'search') return
    e.preventDefault()
    e.stopImmediatePropagation()
    e.target.blur()
  }, true)

  // Menú de canción como hoja de Spotify / Apple Music: barrita para deslizar, la canción con su ♥,
  // tres botones grandes (fila, compartir, dedicar) y lo demás en renglones con ícono
  const menu = $('ctx-menu')
  const P = {
    heart: 'M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z',
    heartFill: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
    queue: 'M3 6h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm14 0v-4h2v4h4v2h-4v4h-2v-4h-4v-2z',
    share: 'M12 2l4 4-1.4 1.4L13 5.8V15h-2V5.8L9.4 7.4 8 6zM5 10h3v2H6v8h12v-8h-2v-2h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V11a1 1 0 0 1 1-1z',
    dedica: 'M20 7h-2.2A3 3 0 0 0 12 3.8 3 3 0 0 0 6.2 7H4a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1zm-5-2a1 1 0 1 1 0 2h-2V6a1 1 0 0 1 2-1zM9 5a1 1 0 0 1 2 1v1H9a1 1 0 1 1 0-2zM5 9h6v1H5zm2 3h4v7H7zm6 7v-7h4v7zm6-9h-6V9h6z',
    jam: 'M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5C15 14.17 10.33 13 8 13zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
    netadd: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm5 11h-4v4h-2v-4H7v-2h4V7h2v4h4z',
    netdel: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-2 15-5-5 1.4-1.4 3.6 3.6 7.6-7.6L19 8z',
    netdl: 'M12 3a1 1 0 0 1 1 1v9.59l3.3-3.3 1.4 1.42L12 17.41l-5.7-5.7 1.4-1.42 3.3 3.3V4a1 1 0 0 1 1-1zM5 19h14v2H5z',
    goqueue: 'M15 6H3v2h12zm0 4H3v2h12zM3 16h8v-2H3zM17 6v8.18A3 3 0 1 0 19 17V8h3V6z',
    artist: 'M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z',
    album: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 14.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-5.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
    radio: 'M12 11a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 2a6 6 0 1 0-9 5.19l1-1.74A4 4 0 1 1 16 13a4 4 0 0 1-2 3.45l1 1.74A6 6 0 0 0 18 13zM12 3A10 10 0 0 0 7 21.65l1-1.73a8 8 0 1 1 8 0l1 1.73A10 10 0 0 0 12 3z',
    sleep: 'M12.3 22A10 10 0 0 1 9.7 2.3a8 8 0 0 0 12 12A10 10 0 0 1 12.3 22z',
  }
  P.jamreq = P.jam
  const QUICK = { queue: 'A la fila', share: 'Compartir', dedica: 'Dedicar' }
  const buildSheet = () => {
    if (menu.hidden || menu.querySelector('.m-sheet-grab')) return
    const grab = document.createElement('div')
    grab.className = 'm-sheet-grab'
    menu.prepend(grab)
    const s = menu._song
    if (!s) return
    const likeBtn = menu.querySelector('[data-act=like]')
    const liked = /Quitar/.test(likeBtn?.textContent || '')
    const head = document.createElement('div')
    head.className = 'm-sheet-head'
    head.innerHTML = `<div class="m-sheet-cover">${s.cover ? `<img src="${s.cover}" alt="">` : ''}</div>
      <div><b>${esc(s.title || '')}</b><span>${esc(s.artist || '')}</span></div>
      <button class="m-sheet-like${liked ? ' on' : ''}" data-act="like" aria-label="${liked ? 'Quitar de Tus me gusta' : 'Agregar a Tus me gusta'}">${icon(liked ? P.heartFill : P.heart)}</button>`
    likeBtn?.remove()
    const quick = document.createElement('div')
    quick.className = 'm-sheet-quick'
    for (const [k, label] of Object.entries(QUICK)) {
      const b = menu.querySelector(`button[data-act=${k}]`)
      if (!b) continue
      b.innerHTML = icon(P[k]) + `<span>${label}</span>`
      quick.append(b)
    }
    for (const b of menu.querySelectorAll('button[data-act]:not(.m-sheet-like)')) {
      if (b.parentNode === quick || !P[b.dataset.act]) continue
      b.innerHTML = icon(P[b.dataset.act]) + `<span>${esc(b.textContent)}</span>`
      b.classList.add('m-sheet-row')
    }
    grab.after(head, quick)
    const info = menu.querySelector('.ctx-info')
    if (info) info.classList.add('m-sheet-info')
  }
  new MutationObserver(() => {
    body.classList.toggle('m-sheet', !menu.hidden)
    menu.style.transform = ''
    buildSheet()
  }).observe(menu, { attributes: true, attributeFilter: ['hidden'], childList: true })
  // Deslizar hacia abajo para cerrarla (desde arriba de la hoja)
  let y0 = null, dy = 0
  menu.addEventListener('touchstart', e => { if (menu.scrollTop <= 0) { y0 = e.touches[0].clientY; dy = 0; menu.style.transition = 'none' } }, { passive: true })
  menu.addEventListener('touchmove', e => {
    if (y0 == null) return
    dy = e.touches[0].clientY - y0
    if (dy > 0 && menu.scrollTop <= 0) menu.style.transform = `translateY(${dy}px)`
  }, { passive: true })
  menu.addEventListener('touchend', () => {
    if (y0 == null) return
    y0 = null
    menu.style.transition = 'transform .2s ease-out'
    if (dy > 90) { menu.style.transform = 'translateY(100%)'; setTimeout(() => window.closeMenu?.(), 180) }
    else menu.style.transform = ''
  })
}

// ── Reproduciendo y Fila de reproducción como Spotify ──
function setupNowPlaying() {
  const sd = window.sd
  // "⋮" arriba a la derecha: el menú de la canción que suena
  const more = document.createElement('button')
  more.className = 'm-np-more'
  more.innerHTML = icon('M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z')
  more.addEventListener('click', () => { if (sd.currentSong) sd.openSongMenu(sd.currentSong, 0, 0) })
  document.querySelector('.rp-header').append(more)

  // La línea de la letra que va sonando, encima del título (si la letra trae tiempos)
  const lyrNow = document.createElement('div')
  lyrNow.className = 'm-lyr-now'
  $('rp-np').querySelector('.np-row').before(lyrNow)
  $('audio').addEventListener('timeupdate', () => {
    const t = sd.lyricNow
    if (lyrNow.textContent !== t) lyrNow.textContent = t
  })

  // Fila: la que suena con su botón de play, "≡" para reacomodar arrastrando, y abajo
  // "Modo aleatorio" y "Temporizador"
  const q = $('rp-queue')
  const bar = document.createElement('div')
  bar.className = 'm-q-bar'
  bar.innerHTML = `<button data-q="shuffle">${icon('M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z')}<span>Modo aleatorio</span></button>
    <button data-q="sleep">${icon('M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61 1.42-1.42c-.43-.51-.9-.99-1.41-1.41l-1.42 1.42A8.96 8.96 0 0 0 12 4a9 9 0 1 0 9 9c0-2.12-.74-4.07-1.97-5.61zM12 20a7 7 0 1 1 0-14 7 7 0 0 1 0 14z')}<span>Temporizador</span></button>`
  q.append(bar)
  bar.addEventListener('click', e => {
    const k = e.target.closest('[data-q]')?.dataset.q
    if (k === 'shuffle') sd.toggleShuffle()
    if (k === 'sleep') sd.openSleepMenu()
    markBar()
  })
  // Sólo cambia lo que cambió: la barra está dentro de la fila, que se vigila para decorar
  // las canciones (si se reescribía siempre, se volvía un ciclo sin fin y la app se congelaba)
  const markBar = () => {
    bar.querySelector('[data-q=shuffle]').classList.toggle('on', sd.shuffle)
    const t = sd.sleepTimer
    bar.querySelector('[data-q=sleep]').classList.toggle('on', !!t)
    const label = bar.querySelector('[data-q=sleep] span'), text = t ? 'Se apaga ' + t : 'Temporizador'
    if (label.textContent !== text) label.textContent = text
  }
  window.addEventListener('sd-notify', markBar)
  const playBtn = icon('M8 5v14l11-7z')
  const handle = icon('M3 15h18v-2H3v2zm0 4h18v-2H3v2zm0-8h18V9H3v2zm0-6v2h18V5H3z')
  const decorate = () => {
    const now = $('queue-now').querySelector('.mini-row')
    if (now && !now.querySelector('.m-q-play')) {
      const b = document.createElement('button')
      b.className = 'm-q-play'
      b.innerHTML = playBtn
      b.addEventListener('click', e => { e.stopPropagation(); $('btn-play').click() })
      now.append(b)
    }
    $('queue-list').querySelectorAll('.mini-row').forEach((li, i) => {
      if (li.querySelector('.m-q-handle')) return
      const h = document.createElement('span')
      h.className = 'm-q-handle'
      h.innerHTML = handle
      h.dataset.pos = i
      li.append(h)
    })
    markBar()
  }
  new MutationObserver(decorate).observe(q, { childList: true, subtree: true })
  setInterval(() => { if (document.body.classList.contains('m-queue')) markBar() }, 30000)   // minutos que faltan

  // Reacomodar: arrastrar el "≡" de una canción a otra posición
  let drag = null
  $('queue-list').addEventListener('pointerdown', e => {
    const h = e.target.closest('.m-q-handle')
    if (!h) return
    e.preventDefault()
    const li = h.closest('.mini-row')
    const rows = [...$('queue-list').children]
    drag = { li, from: rows.indexOf(li), y0: e.clientY, rowH: li.getBoundingClientRect().height, n: rows.length }
    li.classList.add('m-dragging')
    h.setPointerCapture(e.pointerId)
  })
  $('queue-list').addEventListener('pointermove', e => {
    if (!drag) return
    drag.dy = e.clientY - drag.y0
    drag.li.style.transform = `translateY(${drag.dy}px)`
  })
  const drop = () => {
    if (!drag) return
    const to = Math.max(0, Math.min(drag.n - 1, drag.from + Math.round((drag.dy || 0) / drag.rowH)))
    drag.li.style.transform = ''
    drag.li.classList.remove('m-dragging')
    const { from } = drag
    drag = null
    sd.moveUpcoming(from, to)
  }
  $('queue-list').addEventListener('pointerup', drop)
  $('queue-list').addEventListener('pointercancel', drop)

  // Avisos cortos abajo ("Se agregó a la fila…")
  const toast = document.createElement('div')
  toast.className = 'm-toast'
  document.body.append(toast)
  let tt = 0
  window.addEventListener('sd-notify', e => {
    toast.textContent = e.detail
    toast.classList.add('on')
    clearTimeout(tt)
    tt = setTimeout(() => toast.classList.remove('on'), Math.min(8000, Math.max(2500, String(e.detail).length * 60)))   // los largos duran más
  })
}

// ── Tarjeta de la letra que avanza con la canción y "Acerca del artista" ──
let libPage = null   // página abierta desde Tu biblioteca: "atrás" regresa a la biblioteca
function setupExtras() {
  const sd = window.sd
  $('lib-list').addEventListener('click', () => setTimeout(() => { libPage = $('col-title').textContent }, 300))

  // Letra: la tarjeta trae la letra completa y va bajando sola. Con tiempos marca la línea
  // que suena; sin tiempos avanza parejo con la canción (aproximado)
  const box = $('np-lyrics-text')
  let built = '', lines = []
  const build = () => {
    const src = [...$('lyrics-inner').querySelectorAll('.lyric-line')].map(e => e.textContent)
    const sig = sd.currentSong?.path + '|' + src.length
    // La app vuelve a escribir la muestra de 4 líneas en cada canción (aunque se repita)
    if (!src.length || (sig === built && box.children.length === src.length)) return
    built = sig
    box.innerHTML = src.map(t => `<div>${esc(t)}</div>`).join('')
    lines = [...box.children]
    box.scrollTop = 0
  }
  new MutationObserver(build).observe($('lyrics-inner'), { childList: true })
  let last = -2
  $('audio').addEventListener('timeupdate', () => {
    if (!lines.length || !document.body.classList.contains('rp-np')) return
    const a = $('audio')
    const synced = sd.lyricLines.length > 0
    const idx = synced ? sd.lyricIdx : -1
    if (synced && idx !== last) {
      last = idx
      lines.forEach((l, i) => l.classList.toggle('cur', i === idx))
      if (idx >= 0) box.scrollTo({ top: lines[idx].offsetTop - box.offsetTop - 8, behavior: 'smooth' })
    } else if (!synced && a.duration) {
      box.scrollTop = (box.scrollHeight - box.clientHeight) * (a.currentTime / a.duration)
    }
  })

  // "Acerca del artista": foto, nombre, fans y cuántas canciones suyas tienes
  const card = document.createElement('div')
  card.className = 'm-artist-card'
  card.hidden = true
  $('np-lyrics').after(card)
  let shownFor = ''
  const fillArtist = async () => {
    const s = sd.currentSong
    const name = (s?.artist || '').split(/\s*,\s*/)[0]
    if (!name || name === shownFor) return
    shownFor = name
    const info = await window.api.artistInfo?.(name)
    if (shownFor !== name) return
    const mine = sd.allSongs.filter(x => (x.artist || '').toLowerCase().includes(name.toLowerCase())).length || 0
    card.hidden = false
    card.innerHTML = `<div class="m-artist-pic">${info?.picture ? `<img src="${info.picture}" alt="">` : ''}<span>Acerca del artista</span></div>
      <div class="m-artist-body"><b>${esc(name)}</b>
      <span>${info?.fans ? info.fans.toLocaleString('es-MX') + ' fans en Deezer · ' : ''}${mine} ${mine === 1 ? 'canción' : 'canciones'} en tu biblioteca</span>
      <button class="m-artist-go">Ver artista</button></div>`
    card.querySelector('.m-artist-go').onclick = () => {
      $('rp-close').click()
      window.navigate({ name: 'artist', key: name.toLowerCase() })
    }
  }
  $('audio').addEventListener('play', fillArtist)
  new MutationObserver(fillArtist).observe($('np-title'), { childList: true, characterData: true, subtree: true })

  // Página de artista: su foto en lugar de la carátula de una canción
  new MutationObserver(async () => {
    // (cada vez que se abre la página: al volver a un artista, la página pone otra vez la carátula)
    const cover = $('col-cover')
    if (!cover.classList.contains('round')) return
    const name = $('col-title').textContent
    const info = await window.api.artistInfo?.(name)
    if (info?.picture && $('col-title').textContent === name && cover.classList.contains('round')
        && cover.querySelector('img')?.src !== info.picture) {
      cover.innerHTML = `<img src="${info.picture}" alt="" crossorigin="anonymous">`
      window.sd.heroFromImage(info.picture)   // el fondo del color de la foto (antes: de una canción)
    }
  }).observe($('col-title'), { childList: true, characterData: true, subtree: true })
}

// ── DJ Nat como el DJ de Spotify ──
// Sin chat: el DJ se ve en Reproduciendo (orbe grande mientras habla, "DJ" + la vibra arriba) y
// el botón del DJ abre la hoja "¿Qué te gustaría escuchar?" con sugerencias y el micrófono.
const MOOD_PHRASE = { 'm-triste': 'tristes pa la noche', 'm-bailar': 'para bailar', 'm-peda': 'pa la peda',
  'm-romance': 'románticas', 'm-chill': 'tranquilas', 'm-energia': 'con energía', 'm-feliz': 'alegres' }
function setupDj() {
  const sd = window.sd, body = document.body
  // El panel del DJ (con el texto) no se usa en el celular: se va a Reproduciendo
  // Tocar la tarjeta DJ Nat de Inicio lo prende (sólo se activa cuando lo pides)
  new MutationObserver(() => {
    if ($('right-panel').hidden || $('rp-dj').hidden) return
    $('btn-np').click()
    if (!sd.dj.on) sd.djStart()
  }).observe($('rp-dj'), { attributes: true, attributeFilter: ['hidden'] })

  // Mientras habla: el orbe grande en lugar de la carátula y "A continuación / DJ Nat"
  const label = document.createElement('div')
  label.className = 'm-dj-label'
  label.innerHTML = '<b>A continuación</b><span>DJ Nat</span>'
  $('rp-np').querySelector('.np-row').prepend(label)
  const orbHome = $('dj-orb').parentNode, orbNext = $('dj-orb').nextSibling
  // Mientras habla el DJ no va el video (el orbe ocupa el lugar de la carátula: con el video se
  // estiraba feo); el video sale cuando ya empieza la canción
  const panel = $('right-panel')
  const syncCanvasTalk = () => {
    const talkingNow = body.classList.contains('m-dj-talk')
    if (talkingNow && panel.classList.contains('canvas-mode')) panel.classList.remove('canvas-mode')
    else if (!talkingNow && $('np-canvas').classList.contains('on') && !panel.classList.contains('canvas-mode')) panel.classList.add('canvas-mode')
  }
  new MutationObserver(syncCanvasTalk).observe(panel, { attributes: true, attributeFilter: ['class'] })
  new MutationObserver(syncCanvasTalk).observe($('np-canvas'), { attributes: true, attributeFilter: ['class'] })

  // Barra de abajo mientras habla
  const barDj = document.createElement('div')
  barDj.className = 'm-bar-dj'
  barDj.innerHTML = '<span class="mini-orb"><i></i><i></i><i></i></span><div class="m-bar-dj-text"><b>DJ Nat</b><span></span></div>'
  $('bar-cover').parentNode.prepend(barDj)
  const barDjSub = barDj.querySelector('.m-bar-dj-text span')
  let talking = false, djBusy = false
  setInterval(() => {
    const sub = sd.dj.thinking ? 'Preparando lo que sigue…' : sd.dj.vibe ? `Hablando · ${sd.dj.vibe}` : 'Hablando'
    if (barDjSub.textContent !== sub) barDjSub.textContent = sub
    const d = sd.dj, ctxDj = sd.playContext?.key === 'dj:'
    body.classList.toggle('m-djmode', d.on && (ctxDj || d.speaking || d.thinking))
    body.classList.toggle('m-dj-on', !!d.on)   // (el orbe sólo se anima con el DJ prendido)
    const busy = !!d.on && (d.thinking || d.speaking) && $('audio').paused
    if (busy !== djBusy) { djBusy = busy; window.api.djBusy?.(busy) }
    // "Pensando" con la canción sonando es Nat preparando lo que sigue por detrás: la barra muestra la canción
    const t = d.on && (d.speaking || (d.thinking && $('audio').paused))
    if (t !== talking) {
      talking = t
      body.classList.toggle('m-dj-talk', t)
      if (t) { document.querySelector('#rp-np .np-media').append($('dj-orb')); sd.startOrb() }
      else orbHome.insertBefore($('dj-orb'), orbNext)
      syncCanvasTalk()
    }
    if (body.classList.contains('rp-np') && body.classList.contains('m-djmode')) {
      const v = d.vibe || 'DJ Nat'
      if ($('rp-title').textContent !== v) $('rp-title').textContent = v
    }
  }, 250)

  // Botón del DJ (abajo a la derecha en Reproduciendo, como Spotify)
  const btn = document.createElement('button')
  btn.className = 'm-dj-btn'
  btn.innerHTML = '<span class="mini-orb"><i></i><i></i><i></i></span>'
  btn.addEventListener('click', () => openSheet())
  document.querySelector('.m-np-extra')?.append(btn)
  // (la fila de botones de abajo se crea antes; si no, se agrega cuando aparezca)
  new MutationObserver(() => {
    const x = document.querySelector('.m-np-extra')
    if (x && btn.parentNode !== x) x.append(btn)
  }).observe($('rp-np'), { childList: true, subtree: true })   // la fila va dentro del bloque de arriba

  // Hoja "¿Qué te gustaría escuchar?"
  const sheet = document.createElement('div')
  sheet.className = 'm-dj-sheet'
  sheet.hidden = true
  sheet.innerHTML = `
    <div class="m-dj-now"><div class="m-dj-now-cover"></div><div class="m-dj-now-text"><b></b><span></span></div>
      <button class="m-dj-now-play">${icon('M8 5v14l11-7z')}</button></div>
    <h2>¿Qué te gustaría escuchar?</h2>
    <div class="m-dj-chips"></div>
    <form class="m-dj-ask"><input type="text" placeholder="Escribe una solicitud en español" spellcheck="false" autocomplete="off">
      <button type="button" class="m-dj-mic">${icon('M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z')}</button></form>`
  body.append(sheet)
  const input = sheet.querySelector('input')
  const send = text => {
    text = String(text || '').trim()
    if (!text) return
    closeSheet()
    // Con el DJ apagado tu petición lo prende sola (antes se prendía con su saludo y su bloque
    // al azar, y ése le ganaba a lo que pediste)
    sd.djAsk(text)
  }
  sheet.querySelector('form').addEventListener('submit', e => { e.preventDefault(); send(input.value) })
  // Con texto escrito, el micrófono se vuelve el botón de enviar (como Spotify)
  const mic = sheet.querySelector('.m-dj-mic'), MIC = mic.innerHTML, SEND = icon('M2.01 21 23 12 2.01 3 2 10l15 2-15 2z')
  const markMic = () => {
    const typing = !!input.value.trim()
    if (mic.classList.contains('send') === typing) return
    mic.classList.toggle('send', typing)
    mic.innerHTML = typing ? SEND : MIC
    mic.title = typing ? 'Enviar' : 'Dictar'
  }
  input.addEventListener('input', markMic)
  sheet.querySelector('.m-dj-now-play').addEventListener('click', () => $('btn-play').click())
  sheet.querySelector('.m-dj-chips').addEventListener('click', e => {
    const c = e.target.closest('button')
    if (!c) return
    if (c.dataset.switch) { closeSheet(); if (sd.dj.on) sd.djSwitch(); else sd.djStart(); return }
    if (c.dataset.hf) { closeSheet(); setHandsFree(!handsFree); return }
    if (c.dataset.jam) { closeSheet(); window.openJam?.(); return }
    if (c.dataset.step) { closeSheet(); window.setStepMode?.(!document.body.classList.contains('m-stepmode')); return }
    if (c.dataset.ded) { closeSheet(); window.openDedicate?.(sd.currentSong); return }
    send(c.textContent)
  })
  // Micrófono: dictado de Android (pide permiso la primera vez)
  sheet.querySelector('.m-dj-mic').addEventListener('click', async () => {
    if (mic.classList.contains('send')) { send(input.value); return }
    const SR = SpeechRecognition
    try {
      const p = await SR.checkPermissions()
      if (p.speechRecognition !== 'granted') await SR.requestPermissions()
      const r = await SR.start({ language: 'es-MX', maxResults: 1, prompt: 'Pídele algo a DJ Nat', partialResults: false, popup: true })
      const said = r?.matches?.[0]
      if (said) { input.value = said; send(said) }
    } catch (e) { console.warn('dictado', e) }
  })

  // ── Manos libres: la app escucha sola y lo que empieza con "Nat…" / "Oye Nat…" lo hace (voz.js).
  // Se escucha a ratos (el sistema corta tras un silencio) y se vuelve a empezar; mientras Nat habla, no.
  let handsFree = false, hfText = '', hfTimer = null, hfListening = false
  const hfPill = document.createElement('button')
  hfPill.className = 'm-hf-pill'; hfPill.hidden = true
  hfPill.innerHTML = '<span class="mini-orb"><i></i><i></i><i></i></span><span>Di «Oye Nat…»</span><b>×</b>'
  hfPill.addEventListener('click', () => setHandsFree(false))
  document.body.append(hfPill)
  SpeechRecognition.addListener?.('partialResults', d => { hfText = d?.matches?.[0] || hfText })
  SpeechRecognition.addListener?.('listeningState', d => {
    if (d?.status !== 'stopped') return
    hfListening = false
    const said = hfText; hfText = ''
    if (said && handsFree) window.handleVoice?.(said)
    if (handsFree) { clearTimeout(hfTimer); hfTimer = setTimeout(hfListen, 400) }
  })
  async function hfListen() {
    if (!handsFree || hfListening) return
    if (sd.dj.speaking) { hfTimer = setTimeout(hfListen, 800); return }
    try {
      hfListening = true
      await SpeechRecognition.start({ language: 'es-MX', maxResults: 1, partialResults: true, popup: false })
    } catch (e) {
      hfListening = false
      if (handsFree) hfTimer = setTimeout(hfListen, 1500)
    }
  }
  async function setHandsFree(on) {
    if (on) {
      try {
        const p = await SpeechRecognition.checkPermissions()
        if (p.speechRecognition !== 'granted' && (await SpeechRecognition.requestPermissions()).speechRecognition !== 'granted') {
          window.notify?.('Sin permiso de micrófono no puedo escucharte'); return
        }
      } catch {}
    }
    handsFree = on
    hfPill.hidden = !on
    body.classList.toggle('m-handsfree', on)
    clearTimeout(hfTimer)
    if (on) { window.notify?.('Manos libres: di «Oye Nat, pon…» o «Nat, siguiente»'); hfListen() }
    else { hfListening = false; SpeechRecognition.stop?.().catch(() => {}) }
  }

  // Enlaces spotidownapp://… (Atajos de iPhone, Siri, accesos del ícono, widget de Android):
  // dj, cambia, siguiente, anterior, pausa, play, voz, paso, amigos, resumen, pide?q=…
  window.__deepLink = url => {
    let u
    try { u = new URL(url) } catch { return }
    const what = (u.host || u.pathname.replace(/^\/+/, '')).toLowerCase(), q = u.searchParams.get('q') || u.searchParams.get('texto')
    const go = {
      dj: () => { if (!sd.dj.on) sd.djStart() },
      cambia: () => sd.dj.on ? sd.djSwitch() : sd.djStart(),
      siguiente: () => window.userNext?.(), anterior: () => window.prevSong?.(),
      pausa: () => window.userPause?.(), play: () => { if ($('audio').paused) window.togglePlay?.() },
      voz: () => { if (!handsFree) setHandsFree(true) },
      paso: () => { if (!body.classList.contains('m-stepmode')) window.setStepMode?.(true) },
      amigos: () => window.openJam?.(), resumen: () => window.openWrap?.(),
      pide: () => q && sd.djAsk(q),
    }[what]
    go?.()
  }

  // Sugerencias armadas con tu música (géneros, moods y artistas que más tienes)
  const suggestions = () => {
    const gg = window.getGenreGroups?.()
    const out = []
    if (gg) {
      for (const g of gg.genres.slice(0, 6)) {
        const m = gg.moods.find(m => MOOD_PHRASE[m.key] && m.songs.filter(s => g.songs.includes(s)).length >= 8 && !out.some(o => o.includes(MOOD_PHRASE[m.key])))
        out.push(m ? `${g.name} ${MOOD_PHRASE[m.key]}` : `Puro ${g.name.toLowerCase()}`)
      }
    }
    const artists = window.getGroups?.().artistList?.filter(a => a.name !== 'Artista desconocido').sort((a, b) => b.songs.length - a.songs.length) || []
    for (const a of artists.slice(0, 3)) out.splice(1 + out.length % 3, 0, `Algo como ${a.name}`)
    return out.slice(0, 8)
  }
  function openSheet() {
    const s = sd.currentSong
    sheet.querySelector('.m-dj-now').hidden = !s
    if (s) {
      sheet.querySelector('.m-dj-now-cover').innerHTML = s.cover ? `<img src="${s.cover}" alt="">` : ''
      sheet.querySelector('.m-dj-now-text b').textContent = s.title || ''
      sheet.querySelector('.m-dj-now-text span').textContent = s.artist || ''
    }
    sheet.querySelector('.m-dj-chips').innerHTML =
      `<button data-switch="1" class="m-dj-chip-switch"><span class="mini-orb"><i></i><i></i><i></i></span>${sd.dj.on ? 'Cambia la vibra' : 'Iniciar DJ'}</button>` +
      `<button data-hf="1" class="m-dj-chip-hf">${handsFree ? 'Apagar manos libres' : '🎙️ Manos libres («Oye Nat»)'}</button>` +
      `<button data-step="1">${document.body.classList.contains('m-stepmode') ? 'Apagar ritmo de tu paso' : '🏃 Al ritmo de tu paso'}</button>` +
      (s ? '<button data-ded="1">💌 Dedicar esta canción</button>' : '') +
      '<button data-jam="1">👥 Escuchar con amigos</button>' +
      suggestions().map(t => `<button>${esc(t)}</button>`).join('')
    input.value = ''
    markMic()
    sheet.hidden = false
  }
  function closeSheet() { sheet.hidden = true; input.blur() }
  window.__closeDjSheet = () => { if (sheet.hidden) return false; closeSheet(); return true }

  // Botón flotante del DJ en las pantallas principales (abajo a la derecha, arriba del mini
  // reproductor): abre "¿Qué te gustaría escuchar?"
  const fab = document.createElement('button')
  fab.className = 'm-dj-fab'
  fab.title = 'DJ Nat'
  fab.innerHTML = '<span class="mini-orb"><i></i><i></i><i></i></span>'
  fab.addEventListener('click', () => openSheet())
  document.querySelector('.app-layout').append(fab)
}

// Primera pantalla de Reproduciendo como Spotify: llena todo el alto, la carátula arriba y el título,
// la barra de tiempo y los botones abajo; la letra y el artista aparecen al deslizar
function setupNpLayout() {
  const np = $('rp-np')
  const top = document.createElement('div')
  top.className = 'm-np-top'
  const gap = document.createElement('div')
  gap.className = 'm-np-gap'
  np.prepend(top)
  top.append(np.querySelector('.np-media'), gap, ...[np.querySelector('.m-lyr-now'), np.querySelector('.np-row')].filter(Boolean))
  // (los controles y la fila de abajo se acomodan después de .np-row, dentro de este bloque)
}

// Un artista, álbum o género tocado en Reproduciendo, la letra o la fila: la página se abría
// detrás (no se veía nada) y cada toque dejaba una página más para el "atrás". Ahora se cierra
// lo que está encima y se ve la página.
function closeOverlaysOnLink() {
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-artist], [data-album], [data-genre]')) return
    const body = document.body
    if (body.classList.contains('m-lyrics')) document.querySelector('.m-lyr-close').click()
    if (!$('right-panel').hidden) $('rp-close').click()
  }, true)   // antes que el de renderer.js, que abre la página
}

// ── Canvas como Spotify ──
// Con video: la carátula chiquita junto al título, el botón "Cambiar a carátula" abajo a la derecha
// del video, y al tocar el video se esconden los botones (sólo quedan la canción y la barra)
function setupCanvas() {
  const body = document.body, panel = $('right-panel'), top = document.querySelector('.m-np-top')
  // Con video, abajo a la derecha del video (arriba de la canción); con carátula, encima de ella como antes
  const sw = $('np-switch'), media = top.querySelector('.np-media')
  const placeSwitch = () => {
    if (panel.classList.contains('canvas-mode')) { if (sw.parentNode !== top) top.insertBefore(sw, top.querySelector('.m-lyr-now') || top.querySelector('.np-row')) }
    else if (sw.parentNode !== media) media.append(sw)
  }
  const thumb = document.createElement('img')
  thumb.className = 'm-np-thumb'
  thumb.alt = ''
  $('rp-np').querySelector('.np-row').prepend(thumb)
  const fillThumb = () => { const c = window.sd.currentSong?.cover; if (c && thumb.src !== c) thumb.src = c }
  new MutationObserver(fillThumb).observe($('np-title'), { childList: true, characterData: true, subtree: true })
  // Tocar el video (no los botones): esconde / enseña los controles
  let animating = false
  top.addEventListener('click', e => {
    if (!panel.classList.contains('canvas-mode') || animating) return
    if (e.target.closest('button, a, input, .slider-track, .np-row, .bar-center, .m-np-extra, .m-lyr-now')) return
    animating = true
    toggleClean(() => { animating = false })
  })
  // Lo que se queda (letra, canción, barra) se desliza a su nuevo lugar; lo que se va se desvanece
  const EASE = 'cubic-bezier(.2, .8, .2, 1)'
  const movers = () => [...document.querySelectorAll('#rp-np .m-lyr-now, #rp-np .np-row, #rp-np .bar-seek')]
  const fading = () => [...document.querySelectorAll('#rp-np .bar-controls, #rp-np .m-np-extra, #np-like')]
  const slide = (els, before) => els.forEach((el, i) => {
    const dy = before[i] - el.getBoundingClientRect().top
    if (dy) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 340, easing: EASE })
  })
  function toggleClean(done) {
    const hide = !body.classList.contains('m-np-clean')
    const els = movers()
    if (hide) {
      // Se desvanecen los botones y el título y la barra quedan de una vez en su lugar: con el video
      // corriendo, deslizarlos se atoraba y se quedaban "flotando" como un segundo
      const outs = fading().map(el => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, easing: 'ease-out', fill: 'forwards' }))
      setTimeout(() => {
        body.classList.add('m-np-clean')
        outs.forEach(a => a.cancel())
        done()
      }, 170)
    } else {
      const before = els.map(el => el.getBoundingClientRect().top)
      body.classList.remove('m-np-clean')
      slide(els, before)
      fading().forEach(el => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 90, easing: 'ease-out', fill: 'backwards' }))
      setTimeout(done, 350)
    }
  }
  // Con video, sin tocar la pantalla 2 s: se esconden solos (tocar los vuelve a enseñar)
  let idleT = 0
  const armIdle = () => {
    clearTimeout(idleT)
    idleT = setTimeout(() => {
      if (!panel.classList.contains('canvas-mode') || panel.hidden || body.classList.contains('m-np-clean')) return
      if (animating || $('rp-np').scrollTop > 10 || body.classList.contains('m-dj-talk')) return
      animating = true
      toggleClean(() => { animating = false })
    }, 2000)
  }
  panel.addEventListener('touchstart', armIdle, { passive: true })
  panel.addEventListener('touchend', armIdle, { passive: true })
  $('rp-np').addEventListener('scroll', armIdle, { passive: true })
  new MutationObserver(armIdle).observe(panel, { attributes: true, attributeFilter: ['class', 'hidden'] })

  // Sin video, o al cerrar Reproduciendo, vuelven los controles
  new MutationObserver(() => {
    if (!panel.classList.contains('canvas-mode') || panel.hidden) body.classList.remove('m-np-clean')
    placeSwitch()
    fillThumb()
  }).observe(panel, { attributes: true, attributeFilter: ['class', 'hidden'] })
}

// ── Carátulas en HD donde se ven grandes (Reproduciendo y la portada de un álbum) ──
// Las listas siguen con la de 400 px; aquí se cambia por la grande cuando ya cargó (sin parpadeo)
function setupHdCovers() {
  const swap = async (box, song) => {
    const img = box.querySelector('img')
    if (!img || !song?.cover || img.dataset.hd) return
    img.dataset.hd = '1'
    const url = await window.api.hdCover?.(song)
    if (!url || !box.contains(img)) return
    const pre = new Image()
    pre.onload = () => { if (box.contains(img)) img.src = url }
    pre.src = url
  }
  const np = $('np-cover'), col = $('col-cover')
  new MutationObserver(() => swap(np, window.sd.currentSong)).observe(np, { childList: true })
  new MutationObserver(() => {
    if (col.classList.contains('round') || col.classList.contains('mosaic')) return   // (artista: foto; playlist: mosaico)
    const src = col.querySelector('img')?.src
    swap(col, src && window.sd.allSongs.find(s => s.cover === src))
  }).observe(col, { childList: true })
}

// ── Animaciones suaves y rápidas (como Spotify) ──
// Abrir Reproduciendo / la fila sube desde abajo (CSS); cerrarlo baja antes de esconderse
function setupAnimations() {
  const panel = $('right-panel'), rpClose = $('rp-close')
  let closing = false
  rpClose.addEventListener('click', e => {
    // (si ya va bajando, por ejemplo con el gesto de deslizar, que se cierre normal)
    if (closing || panel.hidden || panel.style.transform) return
    e.stopImmediatePropagation()
    closing = true
    panel.style.transition = 'transform .24s cubic-bezier(.4, 0, 1, 1)'
    panel.style.transform = 'translateY(100%)'
    setTimeout(() => {
      rpClose.click()
      closing = false
      panel.style.transition = ''
      panel.style.transform = ''
    }, 230)
  }, true)
  // De una playlist / álbum / artista a otro la página no se esconde: la animación se repite a mano
  const col = $('view-collection')
  new MutationObserver(() => {
    col.style.animation = 'none'
    void col.offsetWidth
    col.style.animation = ''
  }).observe($('col-title'), { childList: true, characterData: true, subtree: true })
}

// ── Gestos ──
// Mini reproductor: deslizar a los lados cambia de canción. Reproduciendo: deslizar hacia abajo lo cierra.
function setupGestures() {
  // Regresar deslizando desde la orilla izquierda, como en cualquier app del iPhone (que no tiene botón
  // de atrás como Android). La pantalla acompaña al dedo y, si lo soltaste lejos, regresa
  {
    const EDGE = 24, GO = 90
    let ex = 0, ey = 0, edx = 0, edge = false, moved = null
    const page = () => document.querySelector('.app-layout')
    document.addEventListener('touchstart', e => {
      const t = e.touches[0]
      edge = e.touches.length === 1 && t.clientX <= EDGE && !e.target.closest('.slider-track, input, textarea, .m-dj-sheet')
      if (!edge) return
      ex = t.clientX; ey = t.clientY; edx = 0; moved = null
    }, { passive: true })
    document.addEventListener('touchmove', e => {
      if (!edge) return
      const t = e.touches[0], dx = t.clientX - ex, dy = t.clientY - ey
      if (moved === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) moved = Math.abs(dx) > Math.abs(dy) * 1.5 && dx > 0
      if (!moved) { edge = moved !== false; return }
      edx = Math.max(0, dx)
      const el = page(); if (el) el.style.transform = `translateX(${Math.min(edx, innerWidth) * 0.35}px)`
    }, { passive: true })
    document.addEventListener('touchend', () => {
      if (!edge) return
      edge = false
      const el = page()
      if (el) { el.style.transition = 'transform .18s'; el.style.transform = ''; setTimeout(() => { el.style.transition = '' }, 200) }
      if (moved && edx > GO) goBack()
    })
  }

  // iPhone sin música guardada: en Tu biblioteca, cómo poner la tuya (iOS no deja leer la app Música)
  if (window.Capacitor?.getPlatform?.() === 'ios') {
    const hint = document.createElement('p')
    hint.className = 'm-lib-hint'
    hint.innerHTML = 'Para escuchar tu propia música, ponla en la app <b>Archivos → En mi iPhone → Spotidown</b>. ' +
      'Lo que descargas de internet también queda ahí y aparece aquí.'
    $('lib-list').after(hint)
    // eslint-disable-next-line no-undef
    const sync = () => { hint.hidden = (typeof allSongs !== 'undefined' ? allSongs.length : 0) > 0 }
    sync()
    window.api?.onLibraryChanged?.(() => setTimeout(sync, 500))
    document.querySelector('.m-nav').addEventListener('click', () => setTimeout(sync, 0))
  }

  const body = document.body
  const bar = document.querySelector('.player-bar')
  let sx = 0, sy = 0, dx = 0, swiping = false, swiped = false
  bar.addEventListener('touchstart', e => {
    if (body.classList.contains('rp-np') || e.target.closest('button, .slider-track')) return
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; swiping = true; swiped = false
  }, { passive: true })
  bar.addEventListener('touchmove', e => {
    if (!swiping) return
    dx = e.touches[0].clientX - sx
    const dy = e.touches[0].clientY - sy
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 12) { swiping = false; bar.style.transform = ''; return }
    bar.querySelector('.bar-left').style.transform = `translateX(${dx * 0.6}px)`
  }, { passive: true })
  bar.addEventListener('touchend', () => {
    if (!swiping) return
    swiping = false
    const left = bar.querySelector('.bar-left')
    left.style.transition = 'transform .2s'
    left.style.transform = ''
    setTimeout(() => { left.style.transition = '' }, 220)
    if (Math.abs(dx) > 70) {
      // (primero el botón: está dentro de la barra y el bloqueo de abajo también lo frenaba)
      $(dx < 0 ? 'btn-next' : 'btn-prev').click()
      swiped = true
    }
  })
  // (que el deslizar no cuente también como toque que abre Reproduciendo)
  bar.addEventListener('click', e => { if (swiped) { swiped = false; e.stopPropagation(); e.preventDefault() } }, true)

  const panel = $('right-panel'), np = $('rp-np')
  let py = 0, pdy = 0, pulling = false
  panel.addEventListener('touchstart', e => {
    pulling = false
    if (!body.classList.contains('rp-np') || np.scrollTop > 0 || body.classList.contains('m-queue')) return
    if (e.target.closest('.slider-track, input, .m-dj-sheet')) return
    py = e.touches[0].clientY; pdy = 0; pulling = true
  }, { passive: true })
  panel.addEventListener('touchmove', e => {
    if (!pulling) return
    pdy = e.touches[0].clientY - py
    if (pdy < 0 || np.scrollTop > 0) { pdy = 0; panel.style.transform = ''; return }
    panel.style.transform = `translateY(${pdy}px)`
  }, { passive: true })
  panel.addEventListener('touchend', () => {
    if (!pulling) return
    pulling = false
    if (pdy > 140) {
      panel.style.transition = 'transform .18s'
      panel.style.transform = 'translateY(100%)'
      setTimeout(() => { $('rp-close').click(); panel.style.transition = ''; panel.style.transform = '' }, 180)
    } else {
      panel.style.transition = 'transform .2s'
      panel.style.transform = ''
      setTimeout(() => { panel.style.transition = '' }, 220)
    }
  })
}

// Regresar, como el "atrás" de Android: cierra lo que esté encima o va a la pantalla anterior
export function goBack() {
  const body = document.body
  if (window.__closeDjSheet?.()) return true
  if (document.querySelector('.wrap-ov')) { window.closeWrap?.(); return true }
  if (document.querySelector('.share-ov')) { window.closeShareSong?.(); return true }
  if (document.querySelector('.jam-ov')) { document.querySelector('.jam-ov').remove(); return true }
  if (document.querySelector('.ded-ov')) { document.querySelector('.ded-ov').remove(); return true }
  if (document.querySelector('.eq-ov')) { window.closeEq?.(); return true }
  if (!$('ctx-menu').hidden) { window.closeMenu?.(); return true }
  if (!$('settings').hidden) { window.closeSettings?.(); return true }
  if (body.classList.contains('m-lyrics')) { document.querySelector('.m-lyr-close').click(); return true }
  if (!$('right-panel').hidden) { $('rp-close').click(); return true }
  if (body.classList.contains('show-lib')) { document.querySelector('.m-nav [data-k=home]').click(); return true }
  // Página abierta desde Tu biblioteca: regresa a la biblioteca
  if (libPage && !$('view-collection').hidden && $('col-title').textContent === libPage) {
    libPage = null
    document.querySelector('.m-nav [data-k=lib]').click()
    return true
  }
  if ($('view-home').hidden && !$('btn-back').disabled) { $('btn-back').click(); return true }
  if (body.dataset.tab === 'search' && $('view-home').hidden) {   // resultados → "Explorar todo"
    $('search').value = ''; document.querySelector('.m-nav [data-k=search]').click(); return true
  }
  if (body.dataset.tab !== 'home') { document.querySelector('.m-nav [data-k=home]').click(); return true }   // como Spotify
  if ($('view-home').hidden) { window.navigate({ name: 'home' }); return true }
  return false   // en Inicio, sin a dónde regresar: la app se va a segundo plano (sigue sonando)
}

// Quita la pantalla de carga cuando ya salieron tus canciones y las carátulas que se ven
// (éstas máximo 1 s más; todo máximo 4 s, por si algo falla)
function hideSplash() {
  const t0 = performance.now()
  let songsAt = 0
  const coversReady = () => [...document.querySelectorAll('#home-tiles img, .shelf-row img')]
    .filter(i => i.getBoundingClientRect().top < innerHeight).every(i => i.complete)
  const check = () => {
    const now = performance.now()
    if (!songsAt && window.sd?.allSongs?.length) songsAt = now
    if ((songsAt && (coversReady() || now - songsAt > 1000)) || now - t0 > 4000) {
      // Dos cuadros más para que el inicio ya esté pintado debajo
      requestAnimationFrame(() => requestAnimationFrame(() => {
        document.documentElement.classList.add('m-ready')
        setTimeout(() => document.getElementById('m-splash')?.remove(), 400)
      }))
    } else requestAnimationFrame(check)
  }
  check()
}

// Buscador arriba de la portada y el degradado hasta el botón de reproducir
function setupCollection() {
  $('col-scroll').insertBefore($('col-search-wrap'), $('col-hero'))
  const scroll = $('col-scroll'), actions = $('col-actions')
  const fit = () => {
    if (!scroll.clientHeight) return   // (la página está escondida)
    const end = actions.getBoundingClientRect().bottom - scroll.getBoundingClientRect().top + scroll.scrollTop
    scroll.style.setProperty('--grad-end', Math.round(end) + 'px')
  }
  new ResizeObserver(fit).observe($('col-hero'))
  new MutationObserver(fit).observe($('col-title'), { childList: true, characterData: true, subtree: true })
  fit()
}

export function setupMobileUiWhenReady() {
  const go = () => { setupMobileUi(); setupPages(); setupNowPlaying(); setupExtras(); setupDj(); setupNpLayout(); setupCollection(); closeOverlaysOnLink(); setupCanvas(); setupGestures(); setupAnimations(); setupHdCovers(); hideSplash() }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', go); return }
  go()
}

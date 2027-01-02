// SPDX-License-Identifier: Apache-2.0
;(() => {
  'use strict'
  let workspacePaused = false
  if (window.parent !== window && location.origin !== 'null') {
    addEventListener('message', (event) => {
      if (event.source !== window.parent || event.origin !== location.origin) return
      if (event.data?.type === 'bunla-suite-pause') {
        workspacePaused = true
        prepareInput()
        stopNotes()
        dispatchEvent(new Event('bunla-suite-pause'))
      } else if (event.data?.type === 'bunla-suite-resume') {
        workspacePaused = false
        prepareInput()
      }
    })
  }
  const $ = (id) => document.getElementById(id)
  const layout = (id) => window.PlayVoices[id].layout
  document.documentElement.dataset.host = window.bunlaPlatform || 'web'
  const symbols = {
    down: 'M6 9l6 6 6-6',
    plus: 'M4 12h16M12 4v16',
    minus: 'M4 12h16',
    plug: 'M8 3v6m8-6v6M5 9h14v2a7 7 0 0 1-14 0zM12 18v4',
    stop: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM9 9h6v6H9z',
    pedal: 'M3 17h18l-1 3H4zM4 14l2-5 13 4 1 4M8 6l11 3',
    keyboard: 'M2 5h20v14H2zM8 5v14m8-14v14M6 5h4v7H6zM14 5h4v7h-4z',
    type: 'M2 5h20v14H2zM6 9h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M7 14h10',
    guitar:
      'M13 9l6-6 2 2-6 6q1 4-3 5-1 5-5 5t-4-4q0-4 5-5 1-4 5-3M12 14a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    drums:
      'M2 10a10 3 0 1 0 20 0 10 3 0 1 0-20 0M2 10v7a10 3 0 0 0 20 0v-7M5 3l7 7m1-2 7-6M7 13v6m10-6v6',
    guzheng: 'M3 4v16m18-16v16M3 7h18M3 12h18M3 17h18M8 5v4m4 1v4m4 1v4',
  }
  document
    .querySelectorAll('[data-icon]')
    .forEach(
      (i) =>
        (i.outerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
          symbols[i.dataset.icon] +
          '"/></svg>'),
    )
  const starts = { 25: 48, 32: 41, 37: 36, 49: 36, 61: 36, 76: 28, 88: 21 },
    names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
    name = (n) => names[n % 12] + (Math.floor(n / 12) - 1),
    black = (n) => [1, 3, 6, 8, 10].includes(n % 12),
    signed = (n) => (n > 0 ? '+' + n : String(n))
  const letters = 'AWSEDFTGYHUJKOLP',
    heldKeys = new Map(),
    contacts = new Map(),
    voices = new Map(),
    pedals = new Set(),
    keys = new Map(),
    pads = new Map(),
    surfaceNotes = new Map()
  let count = 49,
    start = 36,
    oct = 0,
    semi = 0,
    typing = true,
    base = 60,
    space = false,
    latch = false,
    last = null,
    hint = null,
    serial = 0,
    view = 'keyboard',
    surface = null,
    liveScore = null
  const localHold = () => space || latch,
    holdFor = (v) => (v.source === 'midi' ? pedals.has(v.channel) : localHold())
  function fire(type, detail) {
    // Score input already sounds in press(). Don't advance the underlying
    // instrument lesson or pedalboard exercise while the score has focus.
    if (type === 'note' && liveScore) {
      liveScore.note(detail)
      return
    }
    document.dispatchEvent(
      new CustomEvent('bunla-' + type, { detail: { ...detail, instrument: view } }),
    )
  }
  function status(s, warn = false) {
    $('status').textContent = s
    $('status').classList.toggle('warn', warn)
  }
  function light(el, v) {
    if (!el) return
    el.classList.toggle('down', !!v && !v.held)
    el.classList.toggle('held', !!v && v.held)
    if (v) el.style.setProperty('--v', Math.round((v.velocity * 100) / 127) + '%')
  }
  // Keep MIDI messages and recording synchronous. A chord only needs one
  // keyboard/meter repaint, even when the host dispatches several packets.
  let midiFrame = null
  function drawNote(source) {
    if (source !== 'midi') return draw()
    if (liveScore || midiFrame !== null) return
    midiFrame = requestAnimationFrame(() => {
      midiFrame = null
      draw()
    })
  }
  function draw() {
    if (midiFrame !== null) cancelAnimationFrame(midiFrame)
    midiFrame = null
    if (liveScore) return
    const sounding = new Map(),
      physical = new Map()
    let current = null
    for (const v of voices.values()) {
      const add = (map, key) => {
        if (!v.held || !map.has(key) || map.get(key).held) map.set(key, v)
      }
      add(sounding, v.midi)
      add(physical, v.key)
      if (!current || current.held || !v.held) current = v
    }
    keys.forEach((el, n) => light(el, physical.get(n)))
    pads.forEach((el, n) => light(el, sounding.get(n)))
    if (surface) {
      for (const n of surfaceNotes.keys())
        if (!sounding.has(n)) {
          surface.noteOff(n)
          surfaceNotes.delete(n)
        }
      for (const [n, v] of sounding) {
        const signature = v.velocity + ':' + v.held
        if (surfaceNotes.get(n) !== signature) {
          surface.noteOn(n, v.velocity, v.held)
          surfaceNotes.set(n, signature)
        }
      }
    }
    const v = current || last
    $('miniNote').textContent = v ? name(v.midi) : '—'
    $('miniVel').textContent = v ? 'Velocity ' + v.velocity + (v.held ? ' · Held' : '') : 'Ready'
    $('miniMeter').style.setProperty('--pct', (current ? (current.velocity / 127) * 100 : 0) + '%')
    $('screen').className = 'screen' + (current ? ' live' : last ? ' last' : '')
    $('noteLabel').textContent = current || !last ? 'Note' : 'Last note'
    $('note').textContent = v ? name(v.midi) : '—'
    $('velocity').textContent = v ? v.velocity : '—'
    $('meter').style.setProperty('--level', (current ? (current.velocity / 127) * 100 : 0) + '%')
    const source = { pointer: 'Touch', typing: 'Typing', pad: 'Pad', surface: layout(view), midi: 'MIDI' }
    $('source').textContent = current
      ? current.held
        ? 'Sustain'
        : source[current.source] + (current.channel ? ' · ' + current.channel : '')
      : 'Ready'
    $('voices').textContent = voices.size + ' active'
    $('sustain').classList.toggle('on', localHold() || pedals.size > 0)
    $('sustain').setAttribute('aria-pressed', String(localHold() || pedals.size > 0))
    $('sustain').querySelector('span').textContent =
      pedals.size && !localHold() ? 'MIDI pedal' : 'Sustain'
  }
  function press(id, midi, velocity, source, channel = 0, key = midi, time) {
    if (document.hidden || $('clearPractice')?.open || $('library').open || $('takePanel').open) return
    if (midi < 0 || midi > 127 || !Number.isInteger(midi)) return
    if (voices.has(id)) release(id, true)
    const v = {
      id,
      midi,
      velocity: Math.min(127, Math.max(1, Math.round(velocity))),
      source,
      channel,
      key,
      held: false,
    }
    window.PlayTake?.attack(v, time)
    voices.set(id, v)
    window.PlaySound?.start(view, v)
    last = v
    drawNote(source)
    fire('note', v)
  }
  function release(id, force = false, time) {
    const v = voices.get(id)
    if (!v) return
    const wasHeld = v.held
    if (!wasHeld) window.PlayTake?.lift(v.id, time)
    if (!force && holdFor(v)) v.held = true
    else {
      voices.delete(id)
      window.PlaySound?.release(id, force)
    }
    drawNote(v.source)
    if (!wasHeld) fire('note', { ...v, velocity: 0, cancelled: force })
  }
  function clearWhere(test) {
    const offs = []
    for (const [id, v] of voices)
      if (test(v)) {
        voices.delete(id)
        window.PlaySound?.release(id, true)
        if (!v.held) { window.PlayTake?.lift(id); offs.push(v) }
      }
    if (last && test(last)) last = null
    draw()
    offs.forEach((v) => fire('note', { ...v, velocity: 0, cancelled: true }))
  }
  function holdChanged() {
    window.PlayTake?.pedal(0, localHold())
    clearWhere((v) => v.held && !holdFor(v))
  }
  function applyHint() {
    keys.forEach((e, n) => e.classList.toggle('target', n === hint))
    surface?.hint?.(hint)
  }
  function reveal(n) {
    const e = keys.get(n),
      p = $('viewport')
    if (e) {
      const x = e.offsetLeft + e.offsetWidth / 2
      if (x < p.scrollLeft + 18 || x > p.scrollLeft + p.clientWidth - 18)
        p.scrollLeft = x - p.clientWidth / 2
    }
  }
  window.BunlaPlay = {
    selectInstrument: switchTo,
    sustained: channel => channel ? pedals.has(channel) : localHold(),
    stopNotes,
    get notes() {
      return [...voices.values()].map((v) => ({ ...v }))
    },
    get instrument() {
      return view
    },
    hint(n) {
      hint = n
      applyHint()
      if (layout(view) === 'keyboard' && n != null) reveal(n)
    },
  }
  for (const c of Object.keys(starts)) $('count').add(new Option(c + ' keys', c, false, c === '49'))
  for (let i = 1; i <= 16; i++) $('channel').add(new Option('Ch ' + i, i))
  // Keep touch slides on the playing surface available for glissando.
  // Pan separately, including when an iPad window changes width.
  const viewport = $('viewport')
  const pan = document.createElement('div')
  pan.id = 'keyPan'
  pan.hidden = true
  pan.innerHTML = `
    <button id="lowerKeys" aria-label="Scroll to lower keys" aria-controls="viewport">‹</button>
    <input id="keyPanRange" type="range" min="0" aria-label="Scroll keyboard" aria-controls="viewport">
    <button id="higherKeys" aria-label="Scroll to higher keys" aria-controls="viewport">›</button>`
  viewport.after(pan)
  const slider = $('keyPanRange')
  function syncPan() {
    const max = viewport.scrollWidth - viewport.clientWidth
    pan.hidden = layout(view) !== 'keyboard' || max < 1
    if (pan.hidden) return
    const left = Math.round(viewport.scrollLeft)
    // One arrow-key step shifts roughly one white key.
    const step = $('bed').querySelector('.white').offsetWidth + 1
    slider.max = Math.ceil(max / step)
    slider.value = Math.round((left * slider.max) / max)
    $('lowerKeys').disabled = left <= 0
    $('higherKeys').disabled = left >= max
    const visible = [...keys].filter(
      ([, key]) =>
        key.offsetLeft >= left &&
        key.offsetLeft + key.offsetWidth <= left + viewport.clientWidth + 1,
    )
    if (visible.length)
      slider.setAttribute('aria-valuetext', name(visible[0][0]) + ' – ' + name(visible.at(-1)[0]))
  }
  function panTo(x) {
    viewport.scrollLeft = x
    syncPan()
  }
  slider.oninput = () =>
    panTo(((viewport.scrollWidth - viewport.clientWidth) * slider.value) / slider.max)
  $('lowerKeys').onclick = () => panTo(viewport.scrollLeft - viewport.clientWidth * 0.75)
  $('higherKeys').onclick = () => panTo(viewport.scrollLeft + viewport.clientWidth * 0.75)
  viewport.addEventListener('scroll', syncPan)
  const resize = new ResizeObserver(syncPan)
  resize.observe(viewport)
  resize.observe($('bed'))
  function build() {
    keys.clear()
    $('bed').replaceChildren()
    const end = start + count - 1
    const mid = start + count / 2
    base = Math.max(
      Math.ceil(start / 12) * 12,
      Math.min(Math.floor((end - 12) / 12) * 12, Math.round(mid / 12) * 12),
    )
    $('anchor').replaceChildren()
    for (let n = 0; n <= 128 - count; n++)
      if (!black(n) && !black(n + count - 1))
        $('anchor').add(new Option(name(n), n, false, start === n))
    $('range').textContent = name(start) + ' – ' + name(end)
    const range = Array.from({ length: count }, (_, i) => start + i)
    const whites = range.filter((n) => !black(n)).length
    $('bed').style.setProperty('--white-keys', whites)
    let wi = 0
    for (const n of range) {
      const k = document.createElement('div'),
        b = black(n)
      k.dataset.note = n
      k.className = 'key ' + (b ? 'black' : 'white')
      k.setAttribute('role', 'button')
      k.setAttribute('aria-label', name(n))
      k.style.left =
        ((wi + (b ? { 1: -0.39, 3: -0.24, 6: -0.4, 8: -0.31, 10: -0.22 }[n % 12] : 0)) * 100) /
          whites +
        '%'
      k.style.width = 'calc(' + (b ? 62 : 100) / whites + '% - ' + (b ? 0 : 1) + 'px)'
      if (n % 12 === 0) k.innerHTML = '<span class="pitch">' + name(n) + '</span>'
      if (typing && letters[n - base])
        k.innerHTML += '<span class="letter">' + letters[n - base] + '</span>'
      if (!b) wi++
      keys.set(n, k)
      $('bed').append(k)
    }
    applyHint()
    draw()
    $('viewport').scrollLeft = Math.max(
      0,
      (keys.get(base)?.offsetLeft || 0) - $('viewport').clientWidth * 0.34,
    )
    syncPan()
  }
  function tuning() {
    $('octave').textContent = signed(oct)
    $('transpose').textContent = signed(semi)
    $('octDown').disabled = oct <= -3
    $('octUp').disabled = oct >= 3
    $('semiDown').disabled = semi <= -12
    $('semiUp').disabled = semi >= 12
  }
  $('count').onchange = (e) => {
    count = +e.target.value
    start = starts[count]
    build()
  }
  $('anchor').onchange = (e) => {
    start = +e.target.value
    build()
  }
  $('octDown').onclick = () => {
    oct--
    tuning()
  }
  $('octUp').onclick = () => {
    oct++
    tuning()
  }
  $('semiDown').onclick = () => {
    semi--
    tuning()
  }
  $('semiUp').onclick = () => {
    semi++
    tuning()
  }
  $('octave').onclick = () => {
    oct = 0
    tuning()
  }
  $('transpose').onclick = () => {
    semi = 0
    tuning()
  }
  function newLocal(n, v, source) {
    const id = source + '-' + ++serial,
      m = source === 'pad' ? n : n + oct * 12 + semi
    if (m < 0 || m > 127) {
      status('Outside the MIDI range. Reduce octave or transpose.', true)
      return id
    }
    press(id, m, v, source, 0, n)
    return id
  }
  function localPoint(e, el) {
    const pad = el.dataset.pad != null,
      n = +(pad ? el.dataset.pad : el.dataset.note)
    const r = el.getBoundingClientRect(),
      v =
        e.pressure > 0 && e.pressure !== 0.5
          ? e.pressure * 127
          : 25 + (102 * (e.clientY - r.top)) / r.height
    const id = newLocal(n, v, pad ? 'pad' : 'pointer')
    contacts.set(e.pointerId, { el, id })
  }
  for (const n of [40, 41, 42, 43, 36, 37, 38, 39]) {
    const el = document.createElement('button')
    el.dataset.pad = n
    el.className = 'pad'
    el.textContent = '0' + (n - 35)
    el.setAttribute('aria-label', 'Pad ' + (n - 35))
    $('pads').append(el)
    pads.set(n, el)
  }
  for (const box of [$('bed'), $('pads')]) {
    const selector = box === $('bed') ? '[data-note]' : '[data-pad]'
    box.onpointerdown = (e) => {
      const el = e.target.closest(selector)
      if (!el || e.button !== 0) return
      e.preventDefault()
      box.setPointerCapture(e.pointerId)
      localPoint(e, el)
    }
    box.onpointermove = (e) => {
      const c = contacts.get(e.pointerId)
      if (!c || !box.hasPointerCapture(e.pointerId)) return
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest(selector) || null
      if (el === c.el) return
      release(c.id)
      if (el) localPoint(e, el)
      else contacts.set(e.pointerId, { el: null })
    }
    box.onlostpointercapture =
      box.onpointercancel =
      box.onpointerup =
        (e) => {
          const c = contacts.get(e.pointerId)
          if (c) {
            contacts.delete(e.pointerId)
            release(c.id)
          }
        }
  }
  const gestures = new Map()
  function surfaceGesture(n, v, key) {
    const old = gestures.get(key)
    if (old) {
      release(old)
      gestures.delete(key)
    }
    if (v > 0) {
      const id = 'surface-' + ++serial
      gestures.set(key, id)
      press(id, n, v, 'surface')
    }
  }
  function cleanupLocal() {
    contacts.clear()
    heldKeys.clear()
    gestures.clear()
    space = false
    latch = false
    window.PlayTake?.pedal(0, false)
    clearWhere((v) => v.source !== 'midi')
  }
  function switchTo(kind) {
    if (window.PlayTake?.active || kind === view || !Object.hasOwn(window.PlayVoices, kind)) return
    const isKeys = layout(kind) === 'keyboard'
    if (!isKeys && !window.BunlaSurfaces) {
      status('This view is still being prepared.', true)
      return
    }
    panic()
    surface?.destroy()
    surface = null
    surfaceNotes.clear()
    view = kind
    $('viewport').hidden = $('keyTools').hidden = !isKeys
    $('surface').hidden = $('surfaceHint').hidden = isKeys
    document
      .querySelectorAll('[data-instrument]')
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset.instrument === kind))
    if (!isKeys) {
      pan.hidden = true
      $('surfaceHint').textContent = window.BunlaSurfaces.hint?.(layout(kind)) || ''
      surface = window.BunlaSurfaces.mount($('surface'), layout(kind), surfaceGesture)
    } else build()
    status(
      isKeys
        ? 'Tap a key or press A to begin.'
        : 'Tap the instrument to begin. Use Controls for more options.',
    )
    draw()
    applyHint()
    fire('instrument', { instrument: kind })
    prepareInput()
  }
  document
    .querySelectorAll('[data-instrument]')
    .forEach((b) => (b.onclick = () => switchTo(b.dataset.instrument)))
  $('typing').onclick = () => {
    typing = !typing
    $('typing').setAttribute('aria-pressed', typing)
    for (const id of heldKeys.values()) release(id)
    heldKeys.clear()
    space = false
    holdChanged()
    build()
  }
  $('sustain').onclick = () => {
    latch = !latch
    holdChanged()
  }
  addEventListener('keydown', (e) => {
    if (e.isComposing || !(e.target instanceof Element)) return
    if (liveScore) {
      // The score owns Escape, transport and form controls. Keep Play's
      // typing layout for notes, including the user's current transposition.
      if (!e.code.startsWith('Key') || !e.target.closest('#bunla-live-score') ||
          e.composedPath()[0]?.matches?.('input:not([type=range]),textarea,select,[contenteditable=true]')) return
    } else if (e.target.closest('dialog')) return
    if (e.code === 'Escape') {
      panic()
      return
    }
    if (
      e.defaultPrevented ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.repeat ||
      !typing ||
      (!liveScore && e.target.closest('button,a,select,textarea,input,[role=button],[contenteditable=true]') &&
        (!e.target.matches('#libraryOpen,#showLiveScore,#showPractice') || e.code === 'Space'))
    )
      return
    if (e.code === 'Space') {
      if (e.target.closest('#surface')) return
      e.preventDefault()
      space = true
      holdChanged()
      return
    }
    if (e.code === 'KeyZ' || e.code === 'KeyX') {
      if (liveScore) return
      e.preventDefault()
      $(e.code === 'KeyZ' ? 'octDown' : 'octUp').click()
      return
    }
    if (!e.code.startsWith('Key')) return
    const i = letters.indexOf(e.code.slice(3))
    if (i < 0 || heldKeys.has(e.code)) return
    e.preventDefault()
    const midi = view === 'drums' ? [36, 38, 42, 46, 41, 45, 48, 49, 51][i] : base + i
    if (midi != null) heldKeys.set(e.code, newLocal(midi, 96, 'typing'))
  })
  addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      space = false
      holdChanged()
    }
    if (heldKeys.has(e.code)) {
      release(heldKeys.get(e.code))
      heldKeys.delete(e.code)
    }
  })
  const wheelState = { bend: new Map(), mod: new Map() }
  function setWheel(id, value, source) {
    const map = wheelState[id]
    if (source) {
      map.delete(source)
      map.set(source, value)
    }
    const v = [...map.values()].at(-1) || 0
    $(id).value = v
    window.PlaySound?.wheel(id, v)
    $(id === 'bend' ? 'pitchValue' : 'modValue').textContent = id === 'bend' ? signed(v) : String(v)
  }
  function resetWheels(match) {
    for (const [id, map] of Object.entries(wheelState)) {
      for (const source of map.keys()) if (match(source)) map.delete(source)
      setWheel(id)
    }
  }
  for (const id of ['bend', 'mod']) $(id).oninput = (e) => setWheel(id, +e.target.value, 'local')
  $('bend').onchange =
    $('bend').onpointerup =
    $('bend').onpointercancel =
    $('bend').onkeyup =
      () => setWheel('bend', 0, 'local')
  $('mod').ondblclick = () => setWheel('mod', 0, 'local')
  let access = null,
    port = null,
    chosen = '',
    chosenLabel = '',
    generation = 0
  function clearMidi(channel = 0, time) {
    if (channel) window.PlayTake?.reset(channel, time)
    else window.PlayTake?.interrupt(true)
    if (channel) pedals.delete(channel)
    else pedals.clear()
    resetWheels((s) => s !== 'local' && (!channel || s === channel))
    clearWhere((v) => v.source === 'midi' && (!channel || v.channel === channel))
  }
  function midiData(event) {
    const [s, n, v] = event.data || [],
      kind = s & 240,
      ch = (s & 15) + 1
    if (document.hidden || (+$('channel').value && +$('channel').value !== ch)) return
    if (!Number.isInteger(n) || n < 0 || n > 127 || !Number.isInteger(v) || v < 0 || v > 127) return
    if (kind === 144 && v > 0) press('midi-' + ++serial, n, v, 'midi', ch, n, event.timeStamp)
    else if (kind === 128 || kind === 144) {
      for (const x of voices.values())
        if (x.source === 'midi' && x.channel === ch && x.midi === n && !x.held) {
          release(x.id, false, event.timeStamp)
          break
        }
    } else if (kind === 176) {
      if (n === 64) {
        window.PlayTake?.pedal(ch, v >= 64, event.timeStamp)
        if (v >= 64) pedals.add(ch)
        else pedals.delete(ch)
        holdChanged()
      }
      if (n === 1) setWheel('mod', v, ch)
      if (n === 120 || n === 123) clearMidi(ch, event.timeStamp)
      if (n === 121) {
        window.PlayTake?.pedal(ch, false, event.timeStamp)
        pedals.delete(ch)
        holdChanged()
        resetWheels((s) => s === ch)
      }
    } else if (kind === 224) setWheel('bend', (v << 7) + n - 8192, ch)
  }
  function prepareInput() {
    window.PlaySound?.prepareMIDI?.(port && !workspacePaused && !document.hidden ? view : null)
  }
  function detach() {
    if (port) {
      port.onmidimessage = null
      fire('midi-disconnect')
    }
    port = null
    prepareInput()
    clearMidi()
    $('signal').classList.remove('lit')
  }
  let awaitingDevice = false
  function scan(first = false) {
    if (!access) return
    const ports = [...access.inputs.values()].filter((p) => p.state !== 'disconnected' && p.id)
    if (first) {
      try {
        chosen = localStorage.getItem('bunla.play.port') || ''
      } catch {}
      awaitingDevice = true
    }
    // Settle only once. Don't move an active session to a different controller
    // when its port vanishes, even if another port has the same display name.
    if (awaitingDevice && ports.length) {
      if (!chosen || (window.PlayMIDI && !ports.some((p) => p.id === chosen))) chosen = ports[0].id
      awaitingDevice = false
    }
    const next = ports.find((p) => p.id === chosen) || null
    $('input').replaceChildren(new Option(ports.length ? 'Choose input' : 'No MIDI input', ''))
    for (const p of ports) $('input').add(new Option(p.name || 'MIDI input', p.id))
    if (chosen && !next) $('input').add(new Option((chosenLabel || 'Input') + ' · Offline', chosen))
    $('input').value = chosen
    $('input').disabled = !ports.length && !chosen
    $('nextInput').hidden = ports.length < 2
    $('nextInput').onclick = () => {
      const n = ports.findIndex((p) => p.id === chosen)
      $('input').value = ports[(n + 1) % ports.length].id
      $('input').dispatchEvent(new Event('change'))
    }
    $('connect').title = ports.length ? 'Disconnect MIDI' : 'Stop looking for keyboards'
    $('connect').querySelector('span').textContent = ports.length ? 'Disconnect' : 'Stop scan'
    window.PlayMIDI?.choose(chosen)
    if (port !== next) {
      detach()
      port = next
      if (next) {
        chosenLabel = next.name || 'MIDI input'
        try {
          localStorage.setItem('bunla.play.port', chosen)
        } catch {}
        next.onmidimessage = (e) => {
          if (!workspacePaused && port === next && next.state !== 'disconnected') midiData(e)
        }
        prepareInput()
        $('signal').classList.add('lit')
      }
    }
    if (next) status('MIDI input · ' + chosenLabel)
    else if (chosen)
      status('Input disconnected. Waiting for the same device or your selection.', true)
    else
      status(
        ports.length
          ? 'Choose a MIDI input.'
          : 'No MIDI inputs found. Connect a device or keep playing on screen.',
      )
  }
  $('input').onchange = (e) => {
    awaitingDevice = false
    chosen = e.target.value
    if (!chosen) {
      try {
        localStorage.removeItem('bunla.play.port')
      } catch {}
    }
    scan()
  }
  $('channel').onchange = () => {
    clearMidi()
    status(
      +$('channel').value
        ? 'Listening on channel ' + $('channel').value + '.'
        : 'All MIDI channels selected.',
    )
  }
  let hasRequested = false
  window.bunlaActivateMIDI = () => {
    if (window.PlayMIDI && !hasRequested) $('connect').click()
  }
  $('connect').onclick = async () => {
    hasRequested = true
    if (access) {
      generation++
      window.PlayMIDI?.stop()
      access.onstatechange = null
      access = null
      detach()
      chosen = ''
      chosenLabel = ''
      $('input').replaceChildren(new Option('MIDI input', ''))
      $('input').disabled = true
      $('connect').classList.remove('active')
      $('connect').title = 'Connect MIDI'
      $('nextInput').hidden = true
      $('connect').querySelector('span').textContent = 'Connect'
      status('MIDI disconnected. On-screen controls are ready.')
      return
    }
    if (!window.PlayMIDI && !navigator.requestMIDIAccess) {
      status('Web MIDI is unavailable here. Use touch, a pointer or typing.', true)
      return
    }
    const token = ++generation
    $('connect').disabled = true
    status('Waiting for MIDI input permission…')
    try {
      const result = window.PlayMIDI
        ? await window.PlayMIDI.open()
        : await navigator.requestMIDIAccess({ sysex: false })
      if (token !== generation) return
      access = result
      access.onstatechange = () => scan()
      $('connect').classList.add('active')
      $('connect').querySelector('span').textContent = 'Disconnect'
      scan(true)
    } catch (e) {
      status('MIDI input unavailable. Check browser permissions or keep playing on screen.', true)
    } finally {
      $('connect').disabled = false
    }
  }
  function stopNotes() {
    window.PlayTake?.interrupt()
    window.PlaySound?.panic()
    pedals.clear()
    resetWheels(() => true)
    last = null
    cleanupLocal()
    clearMidi()
    surface?.clear()
    surfaceNotes.clear()
    applyHint()
  }
  function panic() {
    stopNotes()
    status(port ? 'Notes stopped. MIDI is still connected.' : 'Notes stopped and sustain released.')
  }
  $('panic').onclick = panic
  $('showLiveScore').onclick = () => {
    if (liveScore || document.querySelector('dialog[open]')) return
    const error = 'Could not open the score. Reload and try again.'
    if (!window.BunlaLiveScore?.open) return status(error, true)
    stopNotes()
    // Keep score playback separate from MIDI/typing, even at the same pitch.
    const playback = new Map(), pressed = new Map()
    let controller
    liveScore = {
      note({ midi, velocity }) {
        const count = pressed.get(midi) || 0
        if (velocity) {
          pressed.set(midi, count + 1)
          controller?.input(midi, true)
        } else if (count > 1) pressed.set(midi, count - 1)
        else if (pressed.delete(midi)) controller?.input(midi, false)
      },
    }
    function close() {
      controller = null
      stopNotes()
      liveScore = null
      draw()
    }
    try {
      controller = window.BunlaLiveScore.open({
        product: 'Play',
        instrument: layout(view),
        lang: document.documentElement.lang.startsWith('zh') ? 'zh' : 'en',
        ready: () => window.PlaySound?.ready(),
        sound(pitch, down, velocity) {
          const ids = playback.get(pitch) || []
          if (down) {
            const id = 'score-' + ++serial
            ids.push(id)
            playback.set(pitch, ids)
            window.PlaySound?.start(view, { id, midi: pitch, velocity })
          } else if (ids.length) {
            window.PlaySound?.release(ids.shift())
            if (!ids.length) playback.delete(pitch)
          }
        },
        silence() {
          for (const ids of playback.values())
            for (const id of ids) window.PlaySound?.release(id, true)
          playback.clear()
        },
        onClose: close,
      })
    } catch {
      close()
      status(error, true)
    }
  }
  addEventListener('blur', () => {
    cleanupLocal()
    resetWheels((s) => s === 'local')
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) panic()
    prepareInput()
  })
  addEventListener('pagehide', panic)
  // On iPad a tap opens the system picker during click. Blurring its select
  // here immediately dismisses it. Only release pointer-activated action buttons.
  document.addEventListener('click', (e) => {
    if (!e.detail) return
    const button = e.composedPath()[0]?.closest?.('button')
    if (button && !button.closest('dialog') && button === document.activeElement) button.blur()
  })
  // Keys and strings prevent the default focus change to support sliding.
  // Return computer-keyboard control when the player actually resumes playing.
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.target.closest('#bed,#pads,#surface')) return
    const focused = document.activeElement
    const field = focused?.shadowRoot?.activeElement ?? focused
    if (field?.matches('select,input')) field.blur()
  }, true)
  build()
  tuning()
  $('showControls').onclick = () => {
    const open = $('deck').hidden
    $('deck').hidden = !open
    $('showControls').setAttribute('aria-expanded', open)
    $('showControls').textContent = open ? 'Controls −' : 'Controls ＋'
  }
})()

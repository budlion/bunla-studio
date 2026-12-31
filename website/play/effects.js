// SPDX-License-Identifier: Apache-2.0
;(() => {
  'use strict'
  const $ = (id) => document.getElementById(id),
    root = $('rack'),
    host = window.BunlaPlay
  const catalog = {
    EQ: ['Tone', '#b9acf9', 52],
    Compressor: ['Amount', '#84ebd6', 35],
    Reverb: ['Room', '#ffce8a', 26],
    Drive: ['Grit', '#ffa899', 20],
    Delay: ['Echo', '#87cdfb', 23],
  }
  const starters = {
    keyboard: ['Reverb', 'EQ'],
    guitar: ['Delay', 'Drive'],
    drums: ['Compressor', 'EQ'],
    guzheng: ['Delay', 'EQ'],
  }
  const banks = new Map(),
    slot = (k) => ({ k, on: true, value: catalog[k][2] }),
    initial = () => ({ slots: [], dry: true })
  let kind = host.instrument,
    state,
    dragged,
    preview = null,
    press = null
  const index = () => (preview?.rack ?? state.now).slots,
    fresh = () => {
      state.checked = 0
      state.moved = false
      press = null
    }
  const valid = () =>
    state.moved &&
    starters[window.PlayVoices[kind].layout].every(
      (k, i) => index()[1 - i]?.k === k && index()[1 - i].on && index()[1 - i].value > 0,
    )
  // The board and the practice chain are alternatives on the same instrument.
  const storageKey = () => 'bunla.play.board.v1.' + kind
  function readBoard() {
    try {
      return window.BunlaBoard.decode(localStorage.getItem(storageKey()))
    } catch {
      return null
    }
  }
  function persist(board) {
    try {
      if (board) localStorage.setItem(storageKey(), JSON.stringify(board))
      else localStorage.removeItem(storageKey())
    } catch {
      throw Error('save')
    }
  }
  // Export only an applied instrument board. Live auditions and the practice
  // rack belong to this window and are never copied into a take.
  host.appliedBoard = () => state.now.board && window.BunlaBoard.validate(state.now.board)
  function applyBoard(board) {
    persist(board)
    change((o) => {
      o.board = board
    })
    return true
  }
  $('showBoard').onclick = () => {
    discardPreview()
    const owner = state,
      before = state.now,
      zh = document.documentElement.lang.startsWith('zh')
    if (!root.hidden) $('showFX').click()
    const current = () => owner === state && before === state.now
    window.BunlaBoardEditor.open({
      title: window.PlayVoices[kind][zh ? 'zh' : 'en'],
      zh,
      preset: state.now.board,
      current,
      preview: (board) => {
        if (current()) window.PlaySound?.configure(kind, board ? { ...before, board } : before)
      },
      commit: applyBoard,
    })
  }
  function guide() {
    window.PlaySound?.configure(kind, preview?.rack ?? state.now)
    const board = state.now.board
    $('showBoard').setAttribute('aria-pressed', String(!!board))
    $('rackActions').hidden = !!board
    $('fxReset').disabled = !!board || !state.now.slots.length
    if (board) {
      $('rackGuide').textContent = 'Using the pedalboard. Restore the original rack to practice.'
      $('rackLog').textContent = board.name
      root.dataset.dry = board.bypass
      return
    }
    const dry = state.now.dry,
      checked = preview ? 0 : state.checked,
      [second, first] = starters[window.PlayVoices[kind].layout]
    const text = !index().length
      ? 'Choose Try preset to start the effects exercise.'
      : !index().some((s) => s.k === first) || !index().some((s) => s.k === second)
        ? 'Add ' + first + ' and ' + second + ' or choose Try preset.'
        : index().some((s) => [first, second].includes(s.k) && (!s.on || !s.value))
          ? 'Switch on ' + first + ' and ' + second + ' with a value above zero.'
          : !state.moved && index()[0].k === first && index()[1].k === second
            ? 'Move a slot away and back to practice changing the order.'
            : !valid()
              ? 'Move ' + first + ' to slot 1 and ' + second + ' to slot 2. Use the arrows or drag.'
              : checked === 3
                ? '✓ Routing check passed. You tried both paths with the same settings.'
                : checked === 0
                  ? 'Play and release a note on the instrument below.'
                  : checked === (dry ? 1 : 2)
                    ? 'Select ' + (dry ? 'Chain' : 'Dry') + ', then play and release again.'
                    : 'Play and release once more to compare.'
    $('rackGuide').textContent = text
    $('rackGuide').dataset.ok = valid() && checked === 3
    $('rackLog').textContent = dry
      ? 'Dry → Out'
      : index()
          .filter((s) => s.on)
          .map((s) => s.k)
          .concat('Out')
          .join(' → ')
    root.dataset.dry = dry
    $('dry').setAttribute('aria-pressed', dry)
    $('wet').setAttribute('aria-pressed', !dry)
  }
  // Keep history and completed exercises untouched until a native change
  // commits the final value. An interrupted drag restores both UI and engine.
  function discardPreview() {
    if (!preview) return
    const { dial, original } = preview
    preview = null
    dial.value = original
    dial.nextElementSibling.textContent = original + '%'
    guide()
  }
  function draw() {
    const slots = index()
    $('rackName').textContent = window.PlayVoices[kind].en + ' · Effects'
    $('wet').disabled = !slots.length
    $('fxUndo').disabled = !state.prev.length
    $('fxRedo').disabled = !state.next.length
    $('fxReset').disabled = !slots.length
    $('fxAdd').disabled = slots.length === 3
    $('fxAdd').replaceChildren(new Option('＋ Add', ''))
    for (const k of Object.keys(catalog))
      if (!slots.some((s) => s.k === k)) $('fxAdd').add(new Option(k, k))
    $('rackSlots').replaceChildren()
    if (state.now.board) {
      const restore = document.createElement('button')
      restore.textContent = 'Use original rack'
      restore.onclick = () => {
        try {
          applyBoard(null)
        } catch {
          $('rackGuide').textContent = 'Storage unavailable'
        }
      }
      $('rackSlots').append(restore)
      guide()
      return
    }
    for (let i = 0; i < 3; i++) {
      const s = slots[i],
        el = document.createElement('div')
      el.className = 'fxSlot'
      $('rackSlots').append(el)
      if (!s) {
        el.classList.add('emptySlot')
        el.textContent = '0' + (i + 1) + '  ·  Empty'
        continue
      }
      const [title, accent] = catalog[s.k]
      el.dataset.on = s.on
      el.dataset.k = s.k
      el.style.setProperty('--accent', accent)
      const button = (id, text, label, disabled = false) =>
        '<button data-f="' +
        id +
        '" aria-label="' +
        label +
        ' ' +
        s.k +
        '" title="' +
        label +
        ' ' +
        s.k +
        '" ' +
        (disabled ? 'disabled' : '') +
        '>' +
        text +
        '</button>'
      el.innerHTML =
        '<div class="fxFlag"><span draggable="true" title="Drag to reorder">⠿ 0' +
        (i + 1) +
        '</span>' +
        button('power', '⏻', 'Enable') +
        '<b>' +
        s.k +
        '</b><div class="grow"></div>' +
        button('earlier', '‹', 'Move earlier', i === 0) +
        button('later', '›', 'Move later', i === slots.length - 1) +
        button('remove', '×', 'Remove') +
        '</div><label class="fxDial">' +
        title +
        '<input type="range" min="0" max="100" value="' +
        s.value +
        '" aria-label="' +
        s.k +
        ' ' +
        title +
        '"><output>' +
        s.value +
        '%</output></label>'
      el.querySelector('[data-f=power]').setAttribute('aria-pressed', s.on)
      el.onclick = (e) => {
        const action = e.target.closest('button')?.dataset.f
        if (!action) return
        if (action === 'earlier' || action === 'later')
          return move(i, i + (action === 'earlier' ? -1 : 1))
        change((o) => {
          if (action === 'power') o.slots[i].on = !s.on
          if (action === 'remove') {
            o.slots.splice(i, 1)
            if (!o.slots.length) o.dry = true
          }
        })
        if (action === 'power' && !e.detail)
          $('rackSlots').children[i].querySelector('[data-f=power]').focus()
      }
      const dial = el.querySelector('input')
      dial.oninput = () => {
        if (!dial.isConnected || root.hidden) return
        if (preview && preview.dial !== dial) discardPreview()
        const slots = state.now.slots.slice()
        slots[i] = { ...s, value: dial.valueAsNumber }
        preview = { dial, original: s.value, rack: { ...state.now, slots } }
        dial.nextElementSibling.textContent = dial.value + '%'
        press = null
        guide()
      }
      dial.onblur = () => {
        if (preview?.dial === dial) discardPreview()
      }
      dial.onchange = () => {
        if (preview?.dial !== dial) return
        const n = dial.valueAsNumber
        preview = null
        change((o) => (o.slots[i].value = n))
        $('rackSlots').children[i].querySelector('input').focus({ preventScroll: true })
      }
      el.ondragstart = (e) => {
        dragged = i
        e.dataTransfer.setData('text/plain', s.k)
        e.dataTransfer.effectAllowed = 'move'
      }
      el.ondragover = (e) => {
        if (dragged != null) {
          e.preventDefault()
          el.classList.add('over')
        }
      }
      el.ondragleave = () => el.classList.remove('over')
      el.ondragend = () => {
        dragged = null
        el.classList.remove('over')
      }
      el.ondrop = (e) => {
        e.preventDefault()
        el.classList.remove('over')
        if (dragged != null) move(dragged, i)
        dragged = null
      }
    }
    guide()
  }
  function change(edit, reorder = false, restart = false) {
    discardPreview()
    const o = JSON.parse(JSON.stringify(state.now))
    edit(o)
    if (restart) fresh()
    if (JSON.stringify(o) !== JSON.stringify(state.now)) {
      state.prev.push(state.now)
      if (state.prev.length > 40) state.prev.shift()
      state.next = []
      state.now = o
      state.checked = 0
      press = null
      if (reorder) state.moved = true
    }
    draw()
  }
  function move(i, j) {
    if (i === j || j < 0 || j >= index().length || !index()[i]) return
    change((o) => o.slots.splice(j, 0, o.slots.splice(i, 1)[0]), true)
    $('rackSlots')
      .children[j].querySelector('[data-f=' + (i > j ? 'later' : 'earlier') + ']')
      .focus({ preventScroll: true })
  }
  function history(from, to) {
    discardPreview()
    if (!state[from].length) return
    if (state.now.board || state[from].at(-1).board) {
      try {
        persist(state[from].at(-1).board)
      } catch {
        return
      }
    }
    state[to].push(state.now)
    state.now = state[from].pop()
    fresh()
    draw()
  }
  function select() {
    discardPreview()
    window.BunlaBoardEditor.cancel()
    kind = host.instrument
    dragged = null
    press = null
    if (!banks.has(kind))
      banks.set(kind, {
        now: { ...initial(), board: readBoard() },
        prev: [],
        next: [],
        moved: false,
        checked: 0,
      })
    state = banks.get(kind)
    root.dataset.lit = false
    draw()
  }
  $('fxUndo').onclick = () => history('prev', 'next')
  $('fxRedo').onclick = () => history('next', 'prev')
  $('fxAdd').onchange = (e) => {
    const k = e.target.value
    if (!Object.hasOwn(catalog, k) || index().some((s) => s.k === k) || index().length >= 3) return
    change(
      (o) => {
        o.slots.push(slot(k))
        o.dry = false
      },
      false,
      true,
    )
  }
  $('starter').onclick = () =>
    change(
      (o) => {
        o.slots = starters[window.PlayVoices[kind].layout].map(slot)
        o.dry = false
      },
      false,
      true,
    )
  $('fxReset').onclick = () => change((o) => Object.assign(o, initial()), false, true)
  for (const id of ['dry', 'wet'])
    $(id).onclick = () => {
      discardPreview()
      if (state.now.dry !== (id === 'dry')) {
        press = null
        state.now.dry = id === 'dry'
        root.dataset.lit = false
        guide()
      }
    }
  $('showFX').onclick = () => {
    window.BunlaBoardEditor.cancel()
    discardPreview()
    const open = root.hidden
    if (open && !$('deck').hidden) $('showControls').click()
    $('showFX').setAttribute('aria-expanded', open)
    root.hidden = !open
    press = null
    root.dataset.lit = false
    document.dispatchEvent(new CustomEvent('bunla-rack'))
    if (open) host.hint(null)
  }
  $('showControls').addEventListener('click', () => {
    if (!root.hidden) $('showFX').click()
  })
  document.addEventListener('bunla-instrument', () => {
    select()
    if (!root.hidden) host.hint(null)
  })
  function cancel(event) {
    if (event.type !== 'pointercancel' || event.target === preview?.dial) discardPreview()
    press = null
    root.dataset.lit = false
  }
  for (const event of ['blur', 'pagehide']) window.addEventListener(event, cancel)
  document.addEventListener('visibilitychange', cancel)
  document.addEventListener('pointercancel', cancel, true)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancel(e)
  })
  document.addEventListener('bunla-note', (e) => {
    const v = e.detail
    if (state.now.board || root.hidden || v.instrument !== kind || document.hidden || v.source === 'pad')
      return
    root.dataset.lit = !!v.velocity && !state.now.dry
    if (preview || !valid()) return
    if (
      (window.PlayVoices[kind].layout === 'guitar' && (v.midi < 40 || v.midi > 76)) ||
      (kind === 'drums' && ![36, 38, 42, 46, 41, 45, 48, 49, 51].includes(v.midi)) ||
      (kind === 'guzheng' && !(v.midi >= 38 && v.midi <= 86 && [2, 4, 6, 9, 11].includes(v.midi % 12)))
    ) {
      press = null
      return
    }
    if (v.velocity) {
      press = host.notes.length === 1 ? v.id : null
      return
    }
    if (v.id === press && !v.cancelled && !v.held && !host.notes.length) {
      state.checked |= state.now.dry ? 1 : 2
      guide()
    }
    press = null
  })
  select()
})()

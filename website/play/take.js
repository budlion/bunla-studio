// SPDX-License-Identifier: Apache-2.0
// A take is opt-in, session-local and independent of the practice score. One
// Studio track has one pedal lane. Never merge pedals from independent inputs.
;(() => {
  'use strict'
  const $ = id => document.getElementById(id)
  const host = window.BunlaPlay, button = $('recordTake'), panel = $('takePanel')
  const text = (en, zh) => document.documentElement.lang.startsWith('zh') ? zh : en
  const name = voice => {
    const v = window.PlayVoices[voice === 'piano' ? 'keyboard' : voice]
    return text(v.en, v.zh)
  }
  const lockedControls = document.querySelectorAll('#libraryOpen,[data-instrument],#showFX,#showBoard,#showPractice,#showLiveScore')
  const maxTime = 256, minGate = 0.000261
  let active, completed, timeout, warning = '', confirming = false, exporting
  function display() {
    const state = active ? 'active' : completed ? 'ready' : 'idle'
    button.dataset.state = state
    button.firstElementChild.textContent = active ? text('Stop', '停止')
      : completed ? text('Take', '演奏片段') : text('Record', '录制')
    button.title = active ? text('Stop recording', '停止录制')
      : completed ? text('Save this take', '保存这次演奏') : text('Record for Studio', '录制演奏带到 Studio')
    for (const control of lockedControls) control.disabled = !!active
  }
  function show() {
    confirming = false
    const voice = completed?.voice ?? host.instrument
    const board = completed ? completed.board : host.appliedBoard()
    const details = [name(voice)]
    if (completed) details.push(completed.notes.length + text(' notes', ' 个音符'), completed.bpm + ' BPM')
    if (board) details.push(text('Board · ', '效果板 · ') + board.name + (board.bypass ? text(' (bypassed)', '（已旁通）') : ''))
    $('takeTitle').textContent = completed ? text('Take for Studio', '带到 Studio') : text('Record a take', '录制演奏')
    $('takeSummary').textContent = details.join(' · ')
    $('takeInfo').textContent = completed
      ? text('Save the JSON file, then open it in Studio to add a new track. Your take stays here until you discard it or close Play.',
        '保存 JSON 文件后，在 Studio 中打开即可加入新轨。演奏片段会保留到你丢弃它或关闭 Play。')
      : text('Play on screen, type, or use one MIDI channel. The first note selects the input. Record up to 256 beats with velocity, sustain and your applied board. Practice FX and wheel movements stay in Play.',
        '用触屏、电脑键盘或单个 MIDI 通道演奏。第一音选定输入。最多录制 256 拍，保留力度、延音和已应用的效果板。练习效果链和滚轮动作仅在 Play 生效。')
    $('takeTempo').hidden = $('startTake').hidden = !!completed
    $('saveTake').hidden = $('discardTake').hidden = !completed
    $('saveTake').disabled = $('discardTake').disabled = !!exporting
    $('discardTake').textContent = text('Discard', '丢弃')
    $('takeMessage').textContent = warning
    if (!panel.open) panel.showModal()
  }
  function beat(stamp) {
    const time = Number.isFinite(stamp) ? stamp : performance.now()
    return Math.min(maxTime, Math.round((time - active.origin) * active.take.bpm / 60000 * 1e6) / 1e6)
  }

  function attack(v, time) {
    if (!active) return
    const start = beat(time)
    if (!Number.isFinite(start) || start < 0) return
    if (active.channel != null && active.channel !== v.channel) return
    const { notes } = active.take
    if (start > maxTime - minGate || notes.length >= 4096) return limit()
    if (active.channel == null) {
      active.channel = v.channel
      if (host.sustained(v.channel)) point(true, Math.min(active.down.get(v.channel) ?? 0, start))
      $('status').textContent = text('Recording · ', '录制中 · ') + name(active.take.voice) +
        (v.channel ? ' · MIDI ' + v.channel : text(' · Screen and typing', ' · 屏幕与键盘'))
    }
    const note = { pitch: v.midi, velocity: v.velocity, start, duration: minGate }
    notes.push(note)
    active.pressed.set(v.id, note)
  }
  function lift(id, time) {
    const note = active?.pressed.get(id)
    if (!note) return
    active.pressed.delete(id)
    // Store key-up separately. Studio extends playback with the CC64 lane.
    note.duration = Math.max(minGate, beat(time) - note.start)
  }
  function point(down, position) {
    const points = active.take.sustain
    const value = down ? 1 : 0
    if ((points.at(-1)?.value ?? 0) === value) return
    if (down && points.length >= 8191) return limit()
    if (!points.length && position > 0) points.push({ beat: 0, value: 0, shape: 'hold' })
    const at = Math.max(position, points.at(-1)?.beat ?? 0)
    if (points.at(-1)?.beat === at) points.pop()
    points.push({ beat: at, value, shape: 'hold' })
  }
  function pedal(channel, down, time) {
    if (!active) return
    const position = beat(time)
    if (!Number.isFinite(position) || position < 0) return
    if (active.channel === channel) point(down, position)
    else if (active.channel == null) {
      if (down && !active.down.has(channel)) active.down.set(channel, position)
      else if (!down) active.down.delete(channel)
    }
  }
  function reset(channel, time) {
    pedal(channel, false, time)
    if (active?.channel === channel) for (const id of active.pressed.keys()) lift(id, time)
  }
  function finish(message = '') {
    if (!active) return
    clearTimeout(timeout)
    const time = performance.now()
    for (const id of active.pressed.keys()) lift(id, time)
    point(false, beat(time))
    const { take } = active
    active = null
    take.notes.sort((a, b) => a.start - b.start)
    completed = take.notes.length ? take : null
    warning = completed ? message : text('No notes recorded. Play after starting.', '未录到音符。请在开始录制后演奏。')
    display()
    $('status').textContent = warning || text('Take ready. Save a copy for Studio.', '录制完成，可保存到 Studio。')
    if (!document.hidden) show()
  }
  function limit() {
    finish(text('Recording reached its limit. Save the notes captured so far.', '已达录制上限，可保存已录制的音符。'))
  }
  function interrupt(midiOnly = false) {
    if (active && (!midiOnly || active.channel > 0)) {
      finish(text('Recording stopped. You can still save this take.', '录制已中断，仍可保存这次演奏。'))
    }
  }
  window.PlayTake = { attack, lift, pedal, reset, interrupt, get active() { return !!active } }
  button.onclick = () => {
    if (!active) return show()
    finish()
    host.stopNotes()
  }
  $('startTake').onclick = () => {
    if (active || completed || !panel.open || !$('takeBPM').reportValidity()) return
    if (host.notes.some(n => !n.held)) {
      $('takeMessage').textContent = text('Release the keys before recording.', '请先松开按键再录制。')
      return
    }
    if (!$('rack').hidden) $('showFX').click()
    if (!$('teaching').hidden) $('showPractice').click()
    const bpm = $('takeBPM').valueAsNumber
    const voice = host.instrument === 'keyboard' ? 'piano' : host.instrument
    const take = { kind: 'bunla.play.take', version: 1, voice, bpm, notes: [], sustain: [] }
    const board = host.appliedBoard()
    if (board) take.board = board
    warning = ''
    active = { take, origin: performance.now(), channel: null, pressed: new Map(), down: new Map() }
    timeout = setTimeout(limit, maxTime * 60000 / bpm)
    panel.close()
    display()
    document.querySelector('main').focus({ preventScroll: true })
    $('status').textContent = text('Recording · Play your first note', '录制中 · 请弹奏第一音')
  }
  $('closeTake').onclick = () => panel.close()
  $('discardTake').onclick = () => {
    if (!confirming) {
      confirming = true
      $('discardTake').textContent = text('Discard now', '确认丢弃')
      $('takeMessage').textContent = text('Discard the take in Play? Saved files stay intact.', '丢弃 Play 中的演奏片段？已保存的文件不受影响。')
      return
    }
    completed = null
    $('status').textContent = 'Press A or tap a key to begin. Hold Space to sustain.'
    warning = ''
    display()
    show()
  }
  $('saveTake').onclick = async () => {
    if (!completed || exporting) return
    if (confirming) show()
    const json = JSON.stringify(completed)
    const bridge = window.webkit?.messageHandlers?.playTake
    if (bridge) {
      exporting = true
      $('saveTake').disabled = $('discardTake').disabled = true
      let saved = false
      try { saved = await bridge.postMessage(json) } catch {}
      exporting = false
      warning = saved ? text('File saved.', '文件已保存。') : text('File not saved. You can try again.', '文件未保存，可以重试。')
      if (panel.open) show()
    } else {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
      a.download = 'Bunla Play.bunla-take.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    }
  }
  new MutationObserver(display).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  display()
})()

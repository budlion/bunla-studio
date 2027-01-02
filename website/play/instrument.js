// SPDX-License-Identifier: Apache-2.0
// Live, player-triggered input only. Read Studio's licensed BUN2 regions without
// loading the arranger, a demo, song data or an external sound library.
;(() => {
  'use strict'
  const voice = window.PlayVoices
  const button = document.getElementById('sound')
  const status = document.getElementById('status')
  const zones = 16 + 40 * 20,
    data = zones + 40 * 128 * 24
  const steps = Array.from({ length: 90 }, (_, i) => Math.round(7 * 1.1 ** i))
  const adjust = [-1, -1, -1, -1, 2, 4, 6, 8]
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
  let bank,
    loading,
    context,
    input,
    limiter,
    output,
    path,
    muted = false
  let activeRack = { dry: true, slots: [] },
    bend = 0,
    mod = 0
  const buffers = new Map(),
    held = new Map(),
    sounding = new Set()
  const load = async () => {
    if (bank) return
    let bytes
    if (window.bunlaRegions) {
      const s = atob(window.bunlaRegions)
      delete window.bunlaRegions
      bytes = Uint8Array.from(s, (c) => c.charCodeAt(0))
    } else {
      const r = await fetch('../studio/engine/bank.bin')
      if (!r.ok) throw Error('bank unavailable')
      bytes = new Uint8Array(await r.arrayBuffer())
    }
    const b = new DataView(bytes.buffer)
    if (
      b.getUint32(0, true) !== 0x324e5542 ||
      b.getUint32(4, true) !== data - zones ||
      b.getUint32(8, true) !== bytes.length - data
    )
      throw Error('bank format')
    bank = b
    button.removeAttribute('aria-busy')
    if (!muted) button.textContent = 'Sound on'
  }
  function preload() {
    if (!loading) {
      button.setAttribute('aria-busy', 'true')
      if (!window.bunlaRegions) button.textContent = 'Loading…'
      loading = load().catch(() => {
        loading = null
        button.removeAttribute('aria-busy')
        status.textContent = 'Instrument samples unavailable. Use Sound to retry.'
        button.textContent = 'Retry sound'
        return false
      })
    }
    return loading
  }
  function region(v, pitch) {
    const z = zones + (128 * v + pitch) * 24
    const first = bank.getUint32(z, true),
      count = bank.getUint32(z + 4, true)
    const a = bank.getUint32(z + 8, true),
      b = bank.getUint32(z + 12, true)
    const speed = bank.getFloat32(z + 16, true),
      gain = bank.getFloat32(z + 20, true)
    if (
      first % 2 ||
      count < 2 ||
      first + count > 2 * (bank.byteLength - data) ||
      b > count ||
      (b && b <= a) ||
      !(speed > 0 && speed <= 64 && gain >= 0 && gain <= 8)
    )
      throw Error('invalid region')
    if (!buffers.has(first)) {
      const buf = context.createBuffer(1, count, 44100),
        out = buf.getChannelData(0)
      let level = 0,
        index = 0
      for (let i = 0; i < count; i++) {
        const code = (bank.getUint8(data + first / 2 + (i >> 1)) >> ((i & 1) * 4)) & 15
        const step = ((2 * (code & 7) + 1) * steps[index]) >> 3
        level = clamp(level + (code & 8 ? -step : step), -32768, 32767)
        index = clamp(index + adjust[code & 7], 0, 89)
        out[i] = level / 32768
      }
      buffers.set(first, buf)
    }
    prepared.delete(first)
    const patch = 16 + v * 20
    return {
      buffer: buffers.get(first),
      a,
      b,
      speed,
      level: gain * bank.getFloat32(patch, true),
      attack: bank.getFloat32(patch + 4, true),
      release: bank.getFloat32(patch + 8, true),
      decay: bank.getFloat32(patch + 12, true),
      cutoff: bank.getFloat32(patch + 16, true),
    }
  }
  // Only prepare the current controller voice. Changing port, hiding Play or
  // muting invalidates outstanding work. A live note can always decode first.
  let midiVoice = null, warmGeneration = 0
  const prepared = new Set()
  function prepareMIDI(kind) {
    const generation = ++warmGeneration
    // Keep samples actually used. Drop unused prefetches when changing instruments.
    if (kind !== midiVoice) {
      for (const key of prepared) buffers.delete(key)
      prepared.clear()
    }
    midiVoice = kind
    if (!kind || !Object.hasOwn(voice, kind) || muted || document.hidden) return
    enable()
    if (!context || !loading) return
    const index = voice[kind].index
    const current = () => generation === warmGeneration && !muted && !document.hidden
    loading.then(() => {
      if (!current() || !bank) return
      const pitches = Array.from({ length: 88 }, (_, n) => n + 21)
      pitches.sort((a, b) => Math.abs(a - 60) - Math.abs(b - 60))
      let next = 0
      function step() {
        if (!current()) return
        while (next < pitches.length) {
          const pitch = pitches[next++]
          const z = zones + (128 * index + pitch) * 24
          const key = bank.getUint32(z, true)
          if (buffers.has(key)) continue
          try {
            region(index, pitch)
            prepared.add(key)
          } catch { /* Report an invalid sample only if the musician plays it. */ }
          schedule()
          break
        }
      }
      function schedule() {
        if (window.requestIdleCallback) window.requestIdleCallback(step, { timeout: 100 })
        else setTimeout(step, 8)
      }
      schedule()
    })
  }
  const stages = (rack) => (rack.dry ? [] : rack.slots.filter((slot) => slot.on))
  const amount = (slot) => clamp(slot.value, 0, 100) / 100
  // Reserve graph changes for adding, moving or bypassing stages. Moving a
  // dial updates only its own parameters, including a drag through zero.
  function connectRack() {
    const nodes = [], controls = []
    function node(n) {
      nodes.push(n)
      return n
    }
    function gain(n) {
      const g = node(context.createGain())
      g.gain.value = n
      return g
    }
    const begin = gain(1)
    const board = activeRack.board && window.connectPlayBoard(context, begin, activeRack.board, node, gain)
    let tail = board?.tail ?? begin
    for (const slot of board ? [] : stages(activeRack)) {
      const params = []
      controls.push(params)
      function bind(param, scale) {
        param.value = scale(amount(slot))
        params.push((value, time) => param.setTargetAtTime(scale(value), time, 0.005))
      }
      function level(scale) {
        const g = gain(0)
        bind(g.gain, scale)
        return g
      }
      // A zero amount bypasses nonlinear processing, including its latency.
      function bypassAtZero(effect, makeup = () => 1) {
        const sum = gain(1)
        tail.connect(level((v) => (v ? 0 : 1))).connect(sum)
        effect.connect(level((v) => (v ? makeup(v) : 0))).connect(sum)
        return sum
      }
      if (slot.k === 'EQ') {
        const eq = node(context.createBiquadFilter())
        eq.type = 'highshelf'
        eq.frequency.value = 1800
        bind(eq.gain, (v) => v * 18 - 9)
        tail = tail.connect(eq)
      } else if (slot.k === 'Compressor') {
        const c = node(context.createDynamicsCompressor())
        bind(c.threshold, (v) => -10 - 32 * v)
        bind(c.ratio, (v) => 1 + 10 * v)
        c.attack.value = 0.005
        c.release.value = 0.16
        tail = bypassAtZero(tail.connect(c))
      } else if (slot.k === 'Drive') {
        const drive = node(context.createWaveShaper())
        // A fixed tanh curve spans ±16. Change the input gain instead of
        // allocating a new WaveShaper curve for every pointer movement.
        drive.curve = Float32Array.from({ length: 4097 }, (_, i) => Math.tanh((i - 2048) / 128))
        drive.oversample = '2x'
        tail.connect(level((v) => (1 + 15 * v) / 16)).connect(drive)
        tail = bypassAtZero(drive, (v) => 1 / (1 + 4 * v))
      } else if (slot.k === 'Delay' || slot.k === 'Reverb') {
        // Parallel, bounded delay lines fed only by the current instrument.
        const sum = gain(1),
          room = slot.k === 'Reverb',
          times = room ? [0.029, 0.037, 0.043, 0.053] : [0.28]
        tail.connect(level((v) => 1 - 0.35 * v)).connect(sum)
        for (const seconds of times) {
          const delay = node(context.createDelay(0.5)),
            tone = node(context.createBiquadFilter())
          delay.delayTime.value = seconds
          tone.frequency.value = room ? 4100 : 6600
          tail.connect(delay).connect(tone)
          tone.connect(level((v) => (v * 0.8) / times.length)).connect(sum)
          tone.connect(level((v) => (room ? 0.55 + 0.22 * v : 0.25 + 0.28 * v))).connect(delay)
        }
        tail = sum
      }
    }
    const out = gain(0),
      now = context.currentTime
    input.connect(begin)
    tail.connect(out).connect(limiter)
    out.gain.linearRampToValueAtTime(1, now + 0.015)
    const old = path
    path = { begin, out, nodes, controls, board }
    if (old) {
      old.out.gain.cancelScheduledValues(now)
      old.out.gain.setTargetAtTime(0, now, 0.004)
      setTimeout(() => {
        input.disconnect(old.begin)
        old.nodes.forEach((n) => { n.stop?.(); n.disconnect() })
      }, 90)
    }
  }
  function enable() {
    if (muted) return
    try {
      if (!context) {
        context = new AudioContext({ latencyHint: 'interactive' })
        input = context.createGain()
        output = context.createGain()
        output.gain.value = 0.55
        limiter = context.createDynamicsCompressor()
        limiter.threshold.value = -5
        limiter.knee.value = 2
        limiter.ratio.value = 18
        limiter.attack.value = 0.003
        limiter.release.value = 0.12
        limiter.connect(output).connect(context.destination)
        connectRack()
      }
      if (context.state !== 'running')
        context.resume().catch(() => {
          status.textContent = 'Tap Sound to enable audio.'
        })
      preload()
    } catch {
      status.textContent = 'Audio is unavailable. You can still practice.'
    }
  }
  function finish(v, hard) {
    if (held.get(v.id) === v) held.delete(v.id)
    if (hard) sounding.delete(v)
    if (!v.src || (!hard && v.kind === 'drums')) return
    const now = context.currentTime,
      end = hard ? now : Math.max(now, v.at + 0.055)
    v.gain.gain.setTargetAtTime(0, end, hard ? 0.004 : Math.max(0.015, v.fade / 5))
    v.src.stop(end + (hard ? 0.025 : v.fade + 0.03))
  }
  async function start(kind, event) {
    if (muted || !Object.hasOwn(voice, kind)) return
    enable()
    if (!context) return
    const v = { id: event.id, kind }
    held.set(v.id, v)
    if (!bank) {
      await preload()
      if (!bank && held.get(v.id) === v) held.delete(v.id)
    }
    if (!bank || held.get(v.id) !== v || document.hidden || muted) return
    try {
      const r = region(voice[kind].index, event.midi)
      if (sounding.size >= 36) finish(sounding.values().next().value, true)
      const src = context.createBufferSource(),
        filter = context.createBiquadFilter(),
        gain = context.createGain()
      const now = context.currentTime,
        level = (r.level * event.velocity) / 127
      Object.assign(v, { src, gain, filter, at: now, fade: r.release, cutoff: r.cutoff })
      src.buffer = r.buffer
      src.playbackRate.value = r.speed
      src.detune.value = (bend * 200) / 8192
      if (r.b && kind !== 'drums') {
        src.loop = true
        src.loopStart = r.a / 44100
        src.loopEnd = r.b / 44100
      }
      filter.frequency.value = r.cutoff * (1 - (0.7 * mod) / 127)
      gain.gain.value = 0
      gain.gain.linearRampToValueAtTime(level, now + r.attack)
      gain.gain.setTargetAtTime(0, now + r.attack, r.decay)
      src.connect(filter).connect(gain).connect(input)
      src.onended = () => {
        sounding.delete(v)
        if (held.get(v.id) === v) held.delete(v.id)
        src.disconnect()
        filter.disconnect()
        gain.disconnect()
      }
      sounding.add(v)
      src.start()
      src.stop(now + 60)
    } catch {
      held.delete(v.id)
      status.textContent = 'Sample unavailable. Select another instrument.'
    }
  }
  function panic() {
    held.clear()
    for (const v of sounding) finish(v, true)
    if (context) connectRack()
  }
  window.PlaySound = {
    ready() {
      enable()
      return loading
    },
    prepareMIDI,
    start,
    panic,
    release(id, force) {
      const v = held.get(id)
      if (v) finish(v, force)
    },
    wheel(id, value) {
      if (id === 'bend') bend = value
      else mod = value
      for (const v of sounding) {
        if (id === 'bend')
          v.src.detune.setTargetAtTime((value * 200) / 8192, context.currentTime, 0.008)
        else
          v.filter.frequency.setTargetAtTime(
            v.cutoff * (1 - (0.7 * mod) / 127),
            context.currentTime,
            0.008,
          )
      }
    },
    configure(kind, rack) {
      const before = stages(activeRack)
      activeRack = { dry: rack.dry, slots: rack.slots.map((s) => ({ ...s })), board: rack.board }
      if (!context) return
      if (path.board || rack.board) {
        if (!(rack.board && path.board?.update(rack.board))) connectRack()
        return
      }
      const after = stages(activeRack)
      if (before.length !== after.length || after.some((s, i) => s.k !== before[i].k)) {
        connectRack()
        return
      }
      const now = context.currentTime
      for (const [i, slot] of after.entries()) {
        if (slot.value === before[i].value) continue
        for (const update of path.controls[i]) update(amount(slot), now)
      }
    },
  }
  button.onclick = () => {
    muted = !bank && !loading ? false : !muted
    if (muted) {
      ++warmGeneration
      panic()
    } else if (midiVoice) prepareMIDI(midiVoice)
    else enable()
    button.textContent = muted ? 'Sound off' : 'Sound on'
    button.setAttribute('aria-pressed', !muted)
  }
  preload()
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.target.closest('#connect,#surface,#bed,#pads')) enable()
    },
    { capture: true },
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.isTrusted && !e.metaKey && !e.ctrlKey && !e.altKey) enable()
    },
    { capture: true },
  )
})()

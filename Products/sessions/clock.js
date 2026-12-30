class SessionClock {
  static #LOOKAHEAD = 0.04
  static #FADE_TIME = 0.015
  static #PAN_BACKING = -0.35
  static #PAN_MELODY = 0.35

  #ctx
  #masterGain
  #noiseBuffer = null
  #activeSession = null
  #previewVoices = new Set()
  #playToken = 0
  #stopEpoch = 0
  #disposed = false

  constructor(ctx) {
    if (!ctx || typeof ctx.createGain !== 'function' || !ctx.destination) {
      throw new TypeError('SessionClock requires a valid AudioContext.')
    }
    this.#ctx = ctx
    this.#masterGain = ctx.createGain()
    this.#masterGain.gain.setValueAtTime(0.9, ctx.currentTime)
    this.#masterGain.connect(ctx.destination)
  }

  async play(options = {}) {
    if (this.#disposed || !this.#masterGain) {
      return
    }

    const {
      steps,
      tempo = 120,
      countIn = 0,
      clickSettings,
      melody = false,
      backing = false,
      spread = false,
      onStep,
      onCount,
      onEnd,
    } = options && typeof options === 'object' ? options : {}

    const token = ++this.#playToken
    const epoch = this.#stopEpoch
    this.#stopActiveSession()

    if (!(await this.#ensureRunning())) {
      throw new Error('Audio output is unavailable')
    }
    if (this.#disposed || !this.#masterGain || token !== this.#playToken || epoch !== this.#stopEpoch) {
      return
    }

    const bpm = this.#clampTempo(tempo)
    const beatDur = 60 / bpm
    const eighthDur = beatDur / 2
    const countInBars = this.#clampCountIn(countIn)
    const countBeats = countInBars * 4
    const stepNotes = this.#normalizeSteps(steps)
    const useMelody = Boolean(melody)
    const useBacking = Boolean(backing)
    const useSpread = Boolean(spread)

    const startTime = this.#ctx.currentTime + SessionClock.#LOOKAHEAD
    const barStart = startTime + countBeats * beatDur
    const barEnd = barStart + 8 * eighthDur

    const sessionGain = this.#ctx.createGain()
    sessionGain.gain.setValueAtTime(1, startTime)
    sessionGain.connect(this.#masterGain)

    const busNodes = [sessionGain]
    const melodyDest = this.#createBusOutput(sessionGain, useSpread ? SessionClock.#PAN_MELODY : 0, busNodes)
    const backingDest = this.#createBusOutput(sessionGain, useSpread ? SessionClock.#PAN_BACKING : 0, busNodes)

    const session = {
      token,
      gainNode: sessionGain,
      busNodes,
      sources: new Set(),
      events: [],
      eventIndex: 0,
      firstSoundTime: Infinity,
      rafId: null,
      timerId: null,
      ended: false,
      stopped: false,
    }

    const countCb = typeof onCount === 'function' ? onCount : null
    const stepCb = typeof onStep === 'function' ? onStep : null
    const endCb = typeof onEnd === 'function' ? onEnd : null

    // One buffer on the existing backing bus. Subdivisions never advance the visual count.
    if (countBeats) this.#scheduleCountIn(session, backingDest, startTime, beatDur, countBeats, clickSettings)
    for (let b = 0; b < countBeats; b += 1) {
      const beatTime = startTime + b * beatDur
      const remaining = countBeats - b
      if (countCb) {
        session.events.push({
          time: beatTime,
          kind: 'count',
          fn: () => countCb(remaining),
        })
      }
    }

    // Schedule one bar of 8 equal eighth notes (4 beats).
    const melodyDur = Math.max(0.045, eighthDur * 0.82)
    for (let i = 0; i < 8; i += 1) {
      const stepTime = barStart + i * eighthDur
      if (useMelody && stepNotes[i] !== null) {
        this.#scheduleMelodyVoice(session, melodyDest, stepNotes[i], stepTime, melodyDur, 0.22)
      }
      if (useBacking) {
        if (i % 2 === 0) {
          this.#scheduleKick(session, backingDest, stepTime, i === 0 ? 0.22 : 0.16)
        }
        this.#scheduleHiHat(session, backingDest, stepTime, i % 2 === 0 ? 0.06 : 0.038)
      }
      if (stepCb) {
        const index = i
        session.events.push({
          time: stepTime,
          kind: 'step',
          fn: () => stepCb(index),
        })
      }
    }

    session.events.push({
      time: barEnd,
      kind: 'end',
      fn: endCb,
    })

    this.#activeSession = session
    this.#startClockLoop(session)
  }

  async note(midi, spread = false) {
    if (this.#disposed || !this.#masterGain) {
      return
    }
    const clampedMidi = this.#clampMidi(midi)
    if (clampedMidi === null) {
      return
    }

    const epoch = this.#stopEpoch
    if (!(await this.#ensureRunning())) {
      throw new Error('Audio output is unavailable')
    }
    if (this.#disposed || !this.#masterGain || epoch !== this.#stopEpoch) {
      return
    }

    const now = this.#ctx.currentTime
    const startTime = now + 0.005
    const duration = 0.22
    const pan = Boolean(spread) ? SessionClock.#PAN_MELODY : 0

    const osc = this.#ctx.createOscillator()
    const filter = this.#ctx.createBiquadFilter()
    const env = this.#ctx.createGain()
    const panner = this.#createPanner(pan)
    const nodes = panner ? [osc, filter, env, panner] : [osc, filter, env]

    const freq = this.#midiToFreq(clampedMidi)
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, startTime)

    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(Math.min(4800, Math.max(1200, freq * 5)), startTime)
    filter.Q.setValueAtTime(0.7, startTime)

    const endTime = this.#applyNoteEnvelope(env.gain, startTime, duration, 0.22)

    osc.connect(filter)
    filter.connect(env)
    if (panner) {
      env.connect(panner)
      panner.connect(this.#masterGain)
    } else {
      env.connect(this.#masterGain)
    }

    const voice = {
      source: osc,
      gainNode: env,
      nodes,
      startTime,
      endTime,
      stopped: false,
      cleanupTimer: null,
    }

    osc.onended = () => {
      if (voice.cleanupTimer !== null) {
        clearTimeout(voice.cleanupTimer)
        voice.cleanupTimer = null
      }
      this.#previewVoices.delete(voice)
      this.#disconnectNodes(voice.nodes)
    }

    this.#previewVoices.add(voice)
    osc.start(startTime)
    this.#stopSource(osc, endTime + 0.005)
  }

  stop() {
    this.#cancelAll()
  }

  dispose() {
    if (this.#disposed) {
      return
    }
    this.#disposed = true
    const hadFade = this.#cancelAll()
    this.#noiseBuffer = null

    const master = this.#masterGain
    this.#masterGain = null
    if (!master) {
      return
    }
    if (hadFade && this.#ctx.state === 'running') {
      setTimeout(() => this.#disconnectNodes([master]), 40)
    } else {
      this.#disconnectNodes([master])
    }
  }

  #cancelAll() {
    this.#playToken += 1
    this.#stopEpoch += 1
    const sessionFaded = this.#stopActiveSession()
    const previewsFaded = this.#stopPreviewVoices()
    return sessionFaded || previewsFaded
  }

  async #ensureRunning() {
    if (this.#disposed || this.#ctx.state === 'closed') {
      return false
    }
    if (this.#ctx.state !== 'running') {
      try {
        await this.#ctx.resume()
      } catch (_) {
        return false
      }
    }
    return !this.#disposed && this.#ctx.state === 'running'
  }

  #stopActiveSession() {
    const session = this.#activeSession
    if (!session) {
      return false
    }
    this.#activeSession = null
    session.stopped = true
    session.ended = true
    session.events.length = 0
    this.#clearSessionTimers(session)

    const now = this.#ctx.currentTime
    const isAudible = this.#ctx.state === 'running' && now >= session.firstSoundTime - 0.005

    if (isAudible) {
      const fadeEnd = now + SessionClock.#FADE_TIME
      this.#holdAndRampToZero(session.gainNode.gain, now, SessionClock.#FADE_TIME)
      for (const source of session.sources) {
        this.#stopSource(source, fadeEnd + 0.005)
      }
      setTimeout(() => this.#disconnectNodes(session.busNodes), 50)
      return true
    }

    session.gainNode.gain.cancelScheduledValues(now)
    session.gainNode.gain.setValueAtTime(0, now)
    for (const source of session.sources) {
      this.#stopSource(source, now)
    }
    session.sources.clear()
    this.#disconnectNodes(session.busNodes)
    return false
  }

  #stopPreviewVoices() {
    if (this.#previewVoices.size === 0) {
      return false
    }
    const voices = Array.from(this.#previewVoices)
    this.#previewVoices.clear()
    const now = this.#ctx.currentTime
    const running = this.#ctx.state === 'running'
    let anyFaded = false

    for (let i = 0; i < voices.length; i += 1) {
      const voice = voices[i]
      if (voice.stopped) {
        continue
      }
      voice.stopped = true
      const isAudible = running && now >= voice.startTime - 0.005 && now < voice.endTime

      if (isAudible) {
        anyFaded = true
        const fadeEnd = now + SessionClock.#FADE_TIME
        this.#holdAndRampToZero(voice.gainNode.gain, now, SessionClock.#FADE_TIME)
        this.#stopSource(voice.source, fadeEnd + 0.005)
        voice.cleanupTimer = setTimeout(() => {
          voice.cleanupTimer = null
          this.#disconnectNodes(voice.nodes)
        }, 50)
      } else {
        voice.gainNode.gain.cancelScheduledValues(now)
        voice.gainNode.gain.setValueAtTime(0, now)
        this.#stopSource(voice.source, now)
        this.#disconnectNodes(voice.nodes)
      }
    }
    return anyFaded
  }

  #startClockLoop(session) {
    const step = () => {
      this.#clearSessionTimers(session)
      if (this.#disposed || session.stopped || session.token !== this.#playToken) {
        return
      }

      const now = this.#ctx.currentTime
      while (session.eventIndex < session.events.length) {
        const ev = session.events[session.eventIndex]
        if (ev.time > now + 0.004) {
          break
        }
        session.eventIndex += 1

        if (ev.kind === 'end') {
          session.ended = true
          if (this.#activeSession === session) {
            this.#activeSession = null
          }
          if (session.sources.size === 0) {
            this.#disconnectNodes(session.busNodes)
          }
          if (ev.fn) {
            this.#invokeCallback(ev.fn)
          }
          return
        }

        if (ev.fn) {
          this.#invokeCallback(ev.fn)
        }
        if (this.#disposed || session.stopped || session.token !== this.#playToken) {
          return
        }
      }

      if (session.eventIndex < session.events.length) {
        const next = session.events[session.eventIndex]
        const delayMs = Math.max(12, Math.ceil((next.time - this.#ctx.currentTime) * 1000) + 8)
        session.timerId = setTimeout(step, delayMs)
        if (typeof requestAnimationFrame === 'function') {
          session.rafId = requestAnimationFrame(step)
        }
      }
    }

    step()
  }

  #clearSessionTimers(session) {
    if (session.rafId !== null) {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(session.rafId)
      }
      session.rafId = null
    }
    if (session.timerId !== null) {
      clearTimeout(session.timerId)
      session.timerId = null
    }
  }

  #scheduleMelodyVoice(session, destination, midi, startTime, duration, peakGain) {
    const osc = this.#ctx.createOscillator()
    const filter = this.#ctx.createBiquadFilter()
    const env = this.#ctx.createGain()
    const freq = this.#midiToFreq(midi)

    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, startTime)

    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(Math.min(4800, Math.max(1200, freq * 5)), startTime)
    filter.Q.setValueAtTime(0.7, startTime)

    const endTime = this.#applyNoteEnvelope(env.gain, startTime, duration, peakGain)

    osc.connect(filter)
    filter.connect(env)
    env.connect(destination)

    this.#registerSessionSource(session, osc, [osc, filter, env], startTime)
    osc.start(startTime)
    this.#stopSource(osc, endTime + 0.005)
  }

  #scheduleKick(session, destination, startTime, peakGain) {
    const osc = this.#ctx.createOscillator()
    const env = this.#ctx.createGain()
    const dur = 0.15
    const endTime = startTime + dur

    osc.type = 'sine'
    osc.frequency.setValueAtTime(135, startTime)
    osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.065)

    env.gain.setValueAtTime(0, startTime)
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.003)
    env.gain.linearRampToValueAtTime(peakGain * 0.25, startTime + 0.055)
    env.gain.linearRampToValueAtTime(0, endTime)

    osc.connect(env)
    env.connect(destination)

    this.#registerSessionSource(session, osc, [osc, env], startTime)
    osc.start(startTime)
    this.#stopSource(osc, endTime + 0.005)
  }

  #scheduleHiHat(session, destination, startTime, peakGain) {
    const src = this.#ctx.createBufferSource()
    const filter = this.#ctx.createBiquadFilter()
    const env = this.#ctx.createGain()
    const dur = 0.042
    const endTime = startTime + dur

    src.buffer = this.#getNoiseBuffer()

    filter.type = 'highpass'
    filter.frequency.setValueAtTime(7500, startTime)
    filter.Q.setValueAtTime(0.8, startTime)

    env.gain.setValueAtTime(0, startTime)
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.002)
    env.gain.linearRampToValueAtTime(0, endTime)

    src.connect(filter)
    filter.connect(env)
    env.connect(destination)

    this.#registerSessionSource(session, src, [src, filter, env], startTime)
    src.start(startTime)
    this.#stopSource(src, endTime + 0.005)
  }

  #scheduleCountIn(session, destination, startTime, beatDuration, beats, settings) {
    const rate = this.#ctx.sampleRate
    const frames = beatDuration * rate
    const buffer = this.#ctx.createBuffer(1, Math.round(frames * beats), rate)
    const samples = buffer.getChannelData(0)
    for (let b = 0; b < beats; b++) {
      globalThis.BunlaClick.writeBeat(samples, rate, Math.round(b * frames), frames, b % 4, settings, 0.4)
    }
    const source = this.#ctx.createBufferSource()
    source.buffer = buffer
    source.connect(destination)
    this.#registerSessionSource(session, source, [source], startTime)
    source.start(startTime)
  }

  #registerSessionSource(session, source, voiceNodes, startTime) {
    if (startTime < session.firstSoundTime) {
      session.firstSoundTime = startTime
    }
    session.sources.add(source)
    source.onended = () => {
      session.sources.delete(source)
      this.#disconnectNodes(voiceNodes)
      if (session.ended && session.sources.size === 0) {
        this.#disconnectNodes(session.busNodes)
      }
    }
  }

  #applyNoteEnvelope(gainParam, startTime, duration, peakGain) {
    const totalDur = Math.max(0.04, duration)
    const attack = Math.min(0.006, totalDur * 0.15)
    const release = Math.min(0.035, totalDur * 0.35)
    const holdEnd = Math.max(startTime + attack + 0.002, startTime + totalDur - release)
    const endTime = startTime + totalDur

    gainParam.setValueAtTime(0, startTime)
    gainParam.linearRampToValueAtTime(peakGain, startTime + attack)
    gainParam.linearRampToValueAtTime(peakGain * 0.78, holdEnd)
    gainParam.linearRampToValueAtTime(0, endTime)
    return endTime
  }

  #createBusOutput(sessionGain, pan, busNodes) {
    const panner = this.#createPanner(pan)
    if (!panner) {
      return sessionGain
    }
    panner.connect(sessionGain)
    busNodes.push(panner)
    return panner
  }

  #createPanner(pan) {
    if (pan === 0 || typeof this.#ctx.createStereoPanner !== 'function') {
      return null
    }
    const panner = this.#ctx.createStereoPanner()
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), this.#ctx.currentTime)
    return panner
  }

  #getNoiseBuffer() {
    if (this.#noiseBuffer) {
      return this.#noiseBuffer
    }
    const sampleRate = this.#ctx.sampleRate || 44100
    const length = Math.max(1, Math.floor(sampleRate * 0.1))
    const buffer = this.#ctx.createBuffer(1, length, sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1
    }
    this.#noiseBuffer = buffer
    return buffer
  }

  #holdAndRampToZero(param, now, fadeSeconds) {
    if (typeof param.cancelAndHoldAtTime === 'function') {
      try {
        param.cancelAndHoldAtTime(now)
      } catch (_) {
        param.cancelScheduledValues(now)
        param.setValueAtTime(param.value, now)
      }
    } else {
      param.cancelScheduledValues(now)
      param.setValueAtTime(param.value, now)
    }
    param.linearRampToValueAtTime(0, now + fadeSeconds)
  }

  #stopSource(source, when) {
    try {
      source.stop(when)
    } catch (_) {
      // Ignore sources that have already stopped or cannot be rescheduled.
    }
  }

  #disconnectNodes(nodes) {
    for (let i = 0; i < nodes.length; i += 1) {
      try {
        nodes[i].disconnect()
      } catch (_) {
        // Ignore already disconnected nodes.
      }
    }
  }

  #invokeCallback(fn) {
    try {
      fn()
    } catch (err) {
      if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error(err)
      }
    }
  }

  #normalizeSteps(steps) {
    const out = new Array(8).fill(null)
    if (!Array.isArray(steps)) {
      return out
    }
    for (let i = 0; i < 8; i += 1) {
      out[i] = this.#clampMidi(steps[i])
    }
    return out
  }

  #clampMidi(midi) {
    if (typeof midi !== 'number' || !Number.isFinite(midi)) {
      return null
    }
    return Math.max(0, Math.min(127, Math.round(midi)))
  }

  #clampTempo(tempo) {
    if (typeof tempo !== 'number' || !Number.isFinite(tempo)) {
      return 120
    }
    return Math.max(20, Math.min(300, tempo))
  }

  #clampCountIn(countIn) {
    if (typeof countIn !== 'number' || !Number.isFinite(countIn)) {
      return 0
    }
    return Math.max(0, Math.min(2, Math.trunc(countIn)))
  }

  #midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12)
  }
}

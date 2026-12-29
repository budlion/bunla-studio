// CompareTransport: sample-synchronous, looping A/B playback of two AudioBuffers.
// Both buffers always play together; select() crossfades between them.
class CompareTransport {
  static #RAMP = 0.005 // gain smoothing time constant (s)
  static #TAIL = 0.05 // fade-out time before sources stop (10 time constants)
  static #MAX_TRIM_DB = 18 // largest attenuation applied by level matching
  static #SILENCE = 1e-5 // RMS below this (-100 dBFS) counts as silence

  #ctx
  #out // owned output node, connected to ctx.destination
  #buffers = null // [bufferA, bufferB]
  #duration = 0
  #offset = 0 // position (s) when the current session started, or when paused
  #selected = 0 // 0 = A, 1 = B
  #match = true
  #trim = [0, 0]
  #session = null // currently audible session, null when paused
  #live = new Set() // all sessions that still own nodes (incl. fading out)
  #token = 0 // invalidates play() calls still awaiting ctx.resume()
  #disposed = false

  constructor(ctx) {
    if (!ctx || typeof ctx.createGain !== 'function') {
      throw new TypeError('CompareTransport expects an AudioContext')
    }
    this.#ctx = ctx
    this.#out = ctx.createGain()
    this.#out.connect(ctx.destination)
  }

  // Loads a buffer pair. Stops playback, cancels a pending play() and rewinds to 0.
  // The RMS scan is synchronous and covers only the shared (looped) region.
  load(bufferA, bufferB) {
    if (this.#disposed) throw new Error('CompareTransport is disposed')
    for (const b of [bufferA, bufferB]) {
      if (!b || typeof b.getChannelData !== 'function') {
        throw new TypeError('load() expects two AudioBuffers')
      }
    }
    if (bufferA.sampleRate !== bufferB.sampleRate) {
      throw new RangeError('Buffers must share the same sample rate')
    }
    const frames = Math.min(bufferA.length, bufferB.length)
    const trim = CompareTransport.#computeTrim(
      CompareTransport.#rms(bufferA, frames),
      CompareTransport.#rms(bufferB, frames),
    )
    // Commit only after validation and analysis succeeded.
    this.#token++
    this.#stop()
    this.#buffers = [bufferA, bufferB]
    this.#duration = frames / bufferA.sampleRate
    this.#offset = 0
    this.#trim = trim
  }

  get duration() {
    return this.#duration
  }

  get position() {
    if (!this.#session) return this.#offset
    const elapsed = Math.max(0, this.#ctx.currentTime - this.#session.t0)
    return (this.#offset + elapsed) % this.#duration
  }

  // True once sources are actually running (not while resume() is pending).
  get playing() {
    return this.#session !== null
  }

  // [trimA, trimB] in dB (<= 0). The louder buffer is attenuated to the RMS of
  // the quieter one, capped at -18 dB; never a boost. [0, 0] if either is silent.
  get trimDB() {
    return [this.#trim[0], this.#trim[1]]
  }

  async play() {
    if (this.#disposed || !this.#buffers) return
    const token = ++this.#token
    if (this.#ctx.state !== 'running') await this.#ctx.resume()
    // Skip if pause(), load(), dispose() or a newer play() happened meanwhile.
    if (token === this.#token) this.#start()
  }

  pause() {
    this.#token++
    this.#stop()
  }

  // Clamps to [0, duration); seeking to the end wraps to the loop start.
  seek(seconds) {
    if (!Number.isFinite(seconds)) throw new TypeError('seek() expects a finite number')
    if (this.#disposed || !this.#buffers) return
    const wasPlaying = this.playing
    this.#stop()
    this.#offset = seconds >= this.#duration ? 0 : Math.max(0, seconds)
    if (wasPlaying) this.#start()
  }

  select(index) {
    if (index !== 0 && index !== 1) throw new RangeError('select() expects 0 (A) or 1 (B)')
    this.#selected = index
    this.#applyGains()
  }

  match(enabled) {
    this.#match = Boolean(enabled)
    this.#applyGains()
  }

  // Stops playback and disconnects every owned node. The context stays open.
  dispose() {
    if (this.#disposed) return
    this.#disposed = true
    this.#token++
    this.#session = null
    for (const session of [...this.#live]) this.#free(session)
    this.#out.disconnect()
    this.#buffers = null
    this.#duration = 0
    this.#offset = 0
  }

  // Target linear gain for buffer i given the current selection and matching.
  #gainFor(i) {
    if (i !== this.#selected) return 0
    return this.#match ? Math.pow(10, this.#trim[i] / 20) : 1
  }

  #applyGains() {
    if (!this.#session) return
    const now = this.#ctx.currentTime
    this.#session.voices.forEach((voice, i) => {
      // setTargetAtTime always continues from the current value: no clicks.
      voice.gain.gain.setTargetAtTime(this.#gainFor(i), now, CompareTransport.#RAMP)
    })
  }

  // Each start builds a fresh session (2 sources + 2 gains + 1 fade gain), so
  // rapid stop/start cycles overlap as short crossfades instead of clicking.
  #start() {
    if (this.#session || this.#disposed || !this.#buffers) return
    const ctx = this.#ctx
    const t0 = ctx.currentTime

    const fade = ctx.createGain()
    fade.gain.value = 0
    fade.gain.setTargetAtTime(1, t0, CompareTransport.#RAMP)
    fade.connect(this.#out)

    const voices = this.#buffers.map((buffer, i) => {
      const src = ctx.createBufferSource()
      const gain = ctx.createGain()
      src.buffer = buffer
      src.loop = true
      src.loopStart = 0
      src.loopEnd = this.#duration
      gain.gain.value = this.#gainFor(i)
      src.connect(gain)
      gain.connect(fade)
      return { src, gain }
    })

    const session = { t0, fade, voices }
    this.#live.add(session)
    voices[0].src.onended = () => this.#free(session)
    // Same start time and offset keeps A and B sample-aligned.
    for (const voice of voices) voice.src.start(t0, this.#offset)
    this.#session = session
  }

  // Fades the current session out; its nodes are freed when the sources end.
  #stop() {
    const session = this.#session
    if (!session) return
    this.#offset = this.position
    this.#session = null
    const now = this.#ctx.currentTime
    session.fade.gain.setTargetAtTime(0, now, CompareTransport.#RAMP)
    for (const voice of session.voices) voice.src.stop(now + CompareTransport.#TAIL)
  }

  // Immediately stops and disconnects a session's nodes (idempotent).
  #free(session) {
    if (!this.#live.delete(session)) return
    for (const voice of session.voices) {
      voice.src.onended = null
      try {
        voice.src.stop()
      } catch (e) {
        /* already stopped */
      }
      voice.src.disconnect()
      voice.gain.disconnect()
    }
    session.fade.disconnect()
  }

  // RMS over all channels of the first `frames` sample frames.
  static #rms(buffer, frames) {
    let sum = 0
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c)
      for (let i = 0; i < frames; i++) sum += data[i] * data[i]
    }
    return Math.sqrt(sum / (frames * buffer.numberOfChannels))
  }

  static #computeTrim(rmsA, rmsB) {
    const trim = [0, 0]
    const floor = CompareTransport.#SILENCE
    // Silent (or non-finite) material cannot be matched: leave both untouched.
    if (!(rmsA > floor && rmsB > floor)) return trim
    const diff = 20 * Math.log10(rmsA / rmsB) // > 0 means A is louder
    const cap = -CompareTransport.#MAX_TRIM_DB
    if (diff > 0) trim[0] = Math.max(cap, -diff)
    else if (diff < 0) trim[1] = Math.max(cap, diff)
    return trim
  }
}

'use strict'
// Runs in AudioWorkletGlobalScope. Keep timing in floating-point frames, only
// rounding the next edge when a sample is written. UI timers never emit clicks.
class TempoRenderer {
  constructor(rate, config, send) {
    this.rate = rate
    this.c = config
    this.send = send
    this.frames = 0
    this.checkpoint = 60
    this.edge = 0
    this.bar = 0
    this.cycle = 0
    this.pos = 0
    this.quiet = false
    this.finished = false
    this.left = 0
    this.modes = new Float64Array(7 * 4)
  }
  message(action, c) {
    if (action === 'update') this.pending = c
    if (action === 'adjust') {
      for (let target of [this.c, this.pending]) {
        if (target) for (let k of ['volume', 'accentGain', 'normalGain', 'subGain', 'bpm']) target[k] = c[k]
      }
    }
  }
  boundary() {
    this.bar++
    this.cycle++
    if (this.c.preview) {
      this.finished = true
      return
    }
    if (this.pending) {
      this.c = this.pending
      this.pending = null
      this.cycle = 0
    }
    let c = this.c
    if (this.cycle && c.rampEvery && this.cycle % c.rampEvery === 0 && c.bpm < c.rampTarget)
      c.bpm = Math.min(c.rampTarget, c.bpm + c.rampStep)
    this.quiet = this.cycle % (c.playBars + c.quietBars) >= c.playBars
    this.pos = 0
  }
  pulse() {
    if (this.pos === this.c.pulses.length) this.boundary()
    if (this.finished) return
    const c = this.c,
      p = c.pulses[this.pos]
    if (!this.pos || c.pulses[this.pos - 1].index !== p.index)
      this.send({
        type: 'tick',
        bar: this.bar,
        index: p.index,
        quiet: this.quiet,
        seconds: this.frames / this.rate,
        bpm: c.bpm,
        revision: c.revision,
      })
    this.pos++
    // Anchor each constant-tempo span. Adding rounded thirds independently
    // can put a half-sample bar boundary on the wrong side of rounding.
    if (this.pos === 1 || this.anchorBpm !== c.bpm) {
      this.anchor = this.edge
      this.anchorBpm = c.bpm
      this.offset = p.phase
    }
    const span = (c.pulses[this.pos]?.phase ?? c.length) - this.offset
    this.edge = this.anchor + (span * this.rate * 60) / c.bpm
    this.kind = p.kind
    this.left = 0
    if (this.quiet || !p.kind) return
    this.strike(c.voice, p.kind)
  }
  // Hz, amplitude and decay. Mirrors Engine/TempoStrike.h, including the cut-off
  // at low device rates and a short release before the next subdivision.
  static voices = [
    [1.32, .108, .00031, .17, 530, [[790,.53,68],[1193,.14,106],[2180,.17,158],[4266,.06,315]]],
    [1.5, .045, .00020, .018, 1250, [[1100,.72,185],[2200,.15,322],[3300,.05,490]]],
    [1.25, .42, .00050, .07, 840, [[580,.12,15],[1160,.36,17],[1167,.15,19],[1390,.09,24],
      [2328,.14,29],[3168,.09,40],[4690,.04,72]]],
    [1.18, .065, .00013, .41, 675, [[408,.17,130],[1625,.29,214],[2388,.16,295],[3440,.11,415],[4850,.04,490]]],
  ]
  strike(voice, kind) {
    const v = TempoRenderer.voices[voice]
    const pitch = kind === 2 ? v[0] : kind === 3 ? .86 : 1
    this.length = this.left = Math.min(Math.round(this.edge) - this.frames, Math.round(this.rate * v[1]))
    this.attack = 1 / (v[2] * this.rate)
    this.seed = 123456789
    this.previousNoise = 0
    this.stick = v[3]
    this.stickDecay = Math.exp(-v[4] / this.rate)
    this.modes.fill(0)
    for (let i = 0; i < v[5].length; i++) {
      const m = v[5][i], hz = m[0] * pitch
      if (hz >= this.rate * .47) continue
      const angle = 2 * Math.PI * hz / this.rate
      const r = Math.exp(-m[2] * (kind === 3 ? 1.3 : 1) / this.rate)
      this.modes[i * 4] = 2 * r * Math.cos(angle)
      this.modes[i * 4 + 1] = r * r
      this.modes[i * 4 + 2] = -m[1] * Math.sin(angle) / r
    }
  }
  sampleStrike() {
    let body = 0
    const bank = this.modes
    for (let i = 0; i < bank.length; i += 4) {
      const now = bank[i + 3]
      body += now
      bank[i + 3] = bank[i] * now - bank[i + 1] * bank[i + 2]
      bank[i + 2] = now
    }
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    const noise = this.seed / 4294967296
    body += this.stick * (noise - this.previousNoise)
    this.previousNoise = noise
    this.stick *= this.stickDecay
    const onset = Math.min(1, (this.length - this.left) * this.attack)
    const release = Math.min(1, (this.left - 1) / (this.rate * .003))
    return body * onset * release
  }
  render(output) {
    for (let i = 0; i < output.length; i++) {
      if (!this.finished && this.frames >= Math.round(this.edge)) this.pulse()
      if (this.finished) {
        output.fill(0, i)
        return false
      }
      let value = 0
      if (this.left > 0) {
        const c = this.c,
          level = this.kind === 2 ? c.accentGain : this.kind === 1 ? 0.68 * c.normalGain : 0.42 * c.subGain
        value = 0.59 * c.volume * level * this.sampleStrike()
        this.left--
      }
      output[i] = value
      this.frames++
    }
    // Checkpoints are independent of the current meter and beat edges.
    if (!this.c.preview && this.frames >= this.rate * this.checkpoint) {
      this.send({ type: 'checkpoint', seconds: this.checkpoint })
      this.checkpoint += 10
    }
    return true
  }
}
globalThis.TempoRenderer = TempoRenderer
// The hosted app registers this same-origin script as its worklet. The
// offline file serializes the same class and registration function to a Blob.
function registerTempoClock() {
  class TempoProcessor extends AudioWorkletProcessor {
    constructor(opts) {
      super()
      this.clock = new TempoRenderer(sampleRate, opts.processorOptions, (e) => this.port.postMessage(e))
      this.port.onmessage = ({ data }) => {
        if (data.action === 'stop') this.clock.finished = true
        else this.clock.message(data.action, data.config)
      }
    }
    process(inputs, outputs) {
      if (!outputs[0]?.length) return false
      const ok = this.clock.render(outputs[0][0])
      if (!ok) this.port.postMessage({ type: 'done', seconds: this.clock.frames / sampleRate })
      return ok
    }
  }
  registerProcessor('bunla-clock', TempoProcessor)
}
if (typeof AudioWorkletProcessor !== 'undefined') registerTempoClock()
else
  globalThis.TempoClock = (() => {
    let context,
      current,
      serial = 0,
      registration
    const notify = (e) => window.tempoNative(e)
    const onlineModule =
      typeof document !== 'undefined' && /^https?:$/.test(location.protocol)
        ? document.currentScript?.src
        : null
    function finish(reason = 'user', message = '', seconds) {
      let active = current
      if (!active) return
      current = null
      serial++
      const node = active.node
      if (node) {
        if (node.port) {
          node.port.postMessage({ action: 'stop' })
          node.port.onmessage = null
          node.port.close()
        } else node.onaudioprocess = null
        node.disconnect()
      }
      if (context?.state === 'running') context.suspend().catch(() => {})
      notify({
        type: 'stopped',
        reason,
        seconds: seconds ?? (active.origin == null ? 0 : Math.max(0, context.currentTime - active.origin)),
        message,
      })
    }
    async function start(config) {
      if (current) finish()
      const token = ++serial
      current = { config, queue: [] }
      try {
        if (!context || context.state === 'closed') {
          context = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })
          context.onstatechange = () => {
            if (current?.node && context.state !== 'running') finish('interrupted')
          }
          if (context.audioWorklet) {
            const path =
              onlineModule ||
              URL.createObjectURL(
                new Blob([TempoRenderer.toString(), '\n(', registerTempoClock.toString(), ')()'], {
                  type: 'text/javascript',
                }),
              )
            registration = context.audioWorklet
              .addModule(path)
              .then(
                () => true,
                () => false,
              )
              .finally(() => {
                if (!onlineModule) URL.revokeObjectURL(path)
              })
          } else registration = false
        }
        await context.resume()
        const modern = await registration
        if (token !== serial) return
        const receive = (e) => {
          if (token !== serial) return
          if (e.type === 'done') {
            finish('preview', '', e.seconds)
            return
          }
          if (current.origin == null) current.origin = context.currentTime - e.seconds
          notify(e)
        }
        let node
        if (modern) {
          node = new AudioWorkletNode(context, 'bunla-clock', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [1],
            processorOptions: config,
          })
          node.port.onmessage = ({ data }) => receive(data)
          node.onprocessorerror = () => {
            if (token === serial) finish('error', '音频处理已中断，请重新启动。')
          }
        } else {
          // Older WebKit file viewers do not support worklet modules.
          node = context.createScriptProcessor(1024, 0, 1)
          const core = new TempoRenderer(context.sampleRate, config, receive)
          node.onaudioprocess = (e) => {
            if (!core.render(e.outputBuffer.getChannelData(0)))
              receive({ type: 'done', seconds: core.frames / context.sampleRate })
          }
          node.core = core
        }
        current.node = node
        for (const msg of current.queue) send(msg.action, msg.config)
        node.connect(context.destination)
      } catch (e) {
        if (token === serial) finish('error', '音频无法启动，请检查浏览器的声音权限。')
      }
    }
    function send(action, config) {
      if (!current) return
      const n = current.node
      if (!n) current.queue.push({ action, config })
      else if (n.port) n.port.postMessage({ action, config })
      else n.core.message(action, config)
    }
    return {
      start,
      update: (c) => send('update', c),
      adjust: (c) => send('adjust', c),
      stop: () => finish(),
      interrupt: () => finish('interrupted'),
    }
  })()

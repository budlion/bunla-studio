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
    const v = c.voice
    this.timbre = v
    this.freq =
      (v === 0 ? 860 : v === 1 ? 1240 : v === 2 ? 1380 : 610) *
      (p.kind === 2 ? 1.28 : p.kind === 3 ? 0.81 : 1)
    this.ratio = v === 0 ? 1.52 : v === 1 ? 2 : v === 2 ? 2.71 : 2.16
    this.length = Math.min(
      Math.round(this.edge) - this.frames,
      Math.round(this.rate * (v === 2 ? 0.17 : v === 3 ? 0.032 : 0.062)),
    )
    this.left = this.length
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
        const t = (this.length - this.left) / this.rate,
          angle = 6.283185307179586 * t * this.freq
        const a = this.timbre === 0 ? angle * (1 - 1.9 * t) : angle
        const env = Math.min(1, t * 1800) * Math.exp(-7 * (1 - this.left / this.length))
        const c = this.c,
          level = this.kind === 2 ? c.accentGain : this.kind === 1 ? 0.68 * c.normalGain : 0.42 * c.subGain
        value = 0.42 * c.volume * level * env * (Math.sin(a) + 0.32 * Math.sin(this.ratio * angle))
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

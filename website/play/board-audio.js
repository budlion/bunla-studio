// SPDX-License-Identifier: Apache-2.0
// Stereo Web Audio adapter. All branches share the existing instrument input,
// safety limiter and destination. No independent session, device or MIDI listener.
;(() => {
  const { inspect } = globalThis.BunlaBoard
  const curve = (f) => Float32Array.from({ length: 4097 }, (_, i) => f(i / 2048 - 1))
  function connect(context, input, preset, node, gain) {
    const controls = new Map(),
      pins = new Map([[0, input]])
    function stage(n) {
      const from = pins.get(n.a),
        actions = []
      controls.set(n.id, actions)
      const bind = (param, f) => {
        param.value = f(...n.values)
        actions.push((values, now) => param.setTargetAtTime(f(...values), now, 0.008))
      }
      function level(f) {
        const g = gain(1)
        bind(g.gain, f)
        return g
      }
      function filter(type, f, q = 0) {
        const b = node(context.createBiquadFilter())
        b.type = type
        b.Q.value = q
        bind(b.frequency, f)
        return b
      }
      function shape(fn) {
        const s = node(context.createWaveShaper())
        s.curve = curve(fn)
        return s
      }
      function modulate(param, rate, depth, distort = false) {
        // Only a control signal. The modulator feeds an AudioParam, never an output.
        const osc = node(context.createOscillator())
        bind(osc.frequency, rate)
        if (distort) {
          const sum = gain(1)
          osc.connect(level((x, y, z) => 1 - z)).connect(sum)
          osc
            .connect(shape((x) => Math.tanh(x * 8)))
            .connect(level((x, y, z) => z))
            .connect(sum)
          sum.connect(level(depth)).connect(param)
        } else osc.connect(level(depth)).connect(param)
        osc.start()
      }
      const speed = (x) => 0.08 + 4 * x * x
      const mix = (wet, dryAmount = (x, y, z) => 1 - z, wetAmount = (x, y, z) => z) => {
        const sum = gain(1)
        from.connect(level(dryAmount)).connect(sum)
        wet.connect(level(wetAmount)).connect(sum)
        return sum
      }
      if (n.bypassed) return from
      switch (n.kind) {
        case 'blend':
          return mix(
            pins.get(n.b),
            (x) => 1 - x,
            (x) => x,
          )
        case 'eq':
          return [130, 1000, 6500].reduce((prev, hz, i) => {
            const b = filter(['lowshelf', 'peaking', 'highshelf'][i], () => hz, 0.8)
            bind(b.gain, (...v) => v[i])
            return prev.connect(b)
          }, from)
        case 'compressor': {
          const c = node(context.createDynamicsCompressor())
          c.knee.value = 0
          bind(c.threshold, (x) => x)
          bind(c.ratio, (x, y) => y)
          bind(c.attack, (x, y, z) => z / 1000)
          bind(c.release, (x, y, z, w) => w / 1000)
          return from.connect(c)
        }
        case 'gate': {
          // A rectified envelope opens a smooth gate. A longer hold widens the
          // detector window and release smooths the closing edge.
          const gate = gain(0)
          from
            .connect(shape(Math.abs))
            .connect(filter('lowpass', (x, y) => 65 / (1 + 30 * y), -6))
            .connect(level((x) => Math.pow(10, (72 - 54 * x) / 20)))
            .connect(shape((v) => Math.max(0, Math.min(1, (v - 0.42) / 0.54))))
            .connect(filter('lowpass', (x, y, z) => 12 / (1 + 27.5 * z), -6))
            .connect(gate.gain)
          return from.connect(gate)
        }
        case 'wah': {
          const b = filter('bandpass', (x, y) => 360 + 1300 * y)
          bind(b.Q, (x, y, z) => 1 / (1.5 - 1.26 * z))
          modulate(b.frequency, speed, (x, y) => 1300 * y)
          return mix(
            from.connect(b),
            () => 0.24,
            () => 0.76,
          )
        }
        case 'tremolo': {
          const g = level((x, y) => 1 - 0.5 * y)
          modulate(
            g.gain,
            (x) => 0.5 + 11 * x,
            (x, y) => 0.5 * y,
            true,
          )
          return from.connect(g)
        }
        case 'overdrive':
        case 'distortion':
        case 'fuzz':
        case 'amp': {
          const fuzz = n.kind === 'fuzz',
            drive = n.kind === 'overdrive',
            dist = n.kind === 'distortion'
          const pre = level((x) => (fuzz ? 3 + 85 * x : 1 + (drive ? 15 : dist ? 45 : 9) * x) / 32)
          const s = shape((v) =>
            drive
              ? (32 * v) / (1 + 32 * Math.abs(v))
              : dist
                ? Math.max(-0.78, Math.min(0.78, v * 32))
                : Math.tanh(v * 32),
          )
          if (fuzz) {
            const bias = node(context.createConstantSource())
            bind(bias.offset, (x, y) => ((y - 0.5) * 1.4) / 32)
            pre.connect(s)
            bias.connect(s)
            bias.start()
            const nullBias = node(context.createConstantSource())
            bind(nullBias.offset, (x, y) => -Math.tanh((y - 0.5) * 1.4))
            const sum = gain(1)
            s.connect(sum)
            nullBias.connect(sum)
            nullBias.start()
            from.connect(pre)
            return sum
              .connect(filter('highpass', () => 18))
              .connect(filter('lowpass', () => 5800))
              .connect(level((x, y, z) => z))
          }
          return from
            .connect(pre)
            .connect(s)
            .connect(filter('highpass', () => 18))
            .connect(
              filter('lowpass', (x, y) =>
                drive ? 900 + 9500 * y : dist ? 700 + 9300 * y : 7600 - 5600 * y,
              ),
            )
            .connect(level((x, y, z) => z))
        }
        case 'delay':
        case 'flanger':
        case 'chorus': {
          const d = node(context.createDelay(1))
          if (n.kind === 'delay') {
            bind(d.delayTime, (x) => 0.04 + 0.86 * x)
            d.connect(level((x, y) => 0.95 * y)).connect(d)
          } else {
            const flange = n.kind === 'flanger'
            d.delayTime.value = flange ? 0.00275 : 0.016
            modulate(d.delayTime, speed, (x, y) => (flange ? 0.00225 : (0.006 * y) / (1 + 2 * speed(x))))
            if (flange) d.connect(level((x, y) => 0.9 * y)).connect(d)
          }
          return mix(from.connect(d))
        }
        case 'reverb': {
          const wet = gain(0.25)
          for (const seconds of [0.029, 0.037, 0.043, 0.053]) {
            const d = node(context.createDelay(0.1))
            d.delayTime.value = seconds
            const f = filter('lowpass', (x, y) => 600 + 17400 * y * y, -6)
            from.connect(d).connect(f).connect(wet)
            f.connect(level((x) => Math.pow(0.001, seconds / (0.3 + 9.7 * x * x)))).connect(d)
          }
          return mix(wet)
        }
        default:
          throw new Error('Unsupported pedal')
      }
    }
    if (!preset.bypass) for (const n of inspect(preset.graph).ordered) pins.set(n.id, stage(n))
    const matches = (a, b) =>
      a.id === b.id && a.kind === b.kind && a.a === b.a && a.b === b.b && a.bypassed === b.bypassed
    return {
      tail: preset.bypass ? input : pins.get(preset.graph.output),
      update(next) {
        if (
          next.bypass !== preset.bypass ||
          next.graph.output !== preset.graph.output ||
          next.graph.nodes.length !== preset.graph.nodes.length ||
          !preset.graph.nodes.every((n, i) => matches(n, next.graph.nodes[i]))
        )
          return false
        for (const n of next.graph.nodes)
          for (const fn of controls.get(n.id) ?? []) fn(n.values, context.currentTime)
        return true
      },
    }
  }
  globalThis.connectPlayBoard = connect
})()

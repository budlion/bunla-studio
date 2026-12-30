'use strict'
globalThis.TempoModel = (() => {
  const meters = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8', '3/8', '5/8', '7/4', '2/2']
  const order = [2, 1, 4, 0, 7, 8, 11, 3, 9, 5, 6, 10]
  const subs = ['整拍', '二等分', '三等分', '四等分', '长短拍']
  const sounds = ['木块', '电子', '铜铃', '鼓边']
  const patterns = ['2', '3', '4', '3+2', '3+3', '2+2+3', '3+3+3', '3+3+3+3', '3', '2+3', '4+3', '2']
  const groups = {
    3: ['3+2', '2+3'],
    5: ['2+2+3', '2+3+2', '3+2+2'],
    9: ['2+3', '3+2'],
    10: ['4+3', '3+4', '2+2+3', '3+2+2'],
  }
  const group = (m, pattern) => (groups[m]?.includes(pattern) ? pattern : patterns[m])
  const isCompound = (m) => [4, 6, 7].includes(m)
  const unit = (m) =>
    isCompound(m)
      ? '附点四分音符'
      : m === 11
        ? '二分音符'
        : meters[m].endsWith('/8')
          ? '八分音符'
          : '四分音符'
  const defaultBeat = (m, pattern) =>
    group(m, pattern)
      .split('+')
      .flatMap((x) => Array.from({ length: +x }, (_, i) => (i ? '' : 'ac')))
  const finite = (v, lo, hi, d) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d)
  const int = (...args) => Math.round(finite(...args))
  function normalize(s = {}) {
    s = s || {}
    const m = int(s.m, 0, 11, 2),
      pattern = group(m, s.pattern)
    const beat = defaultBeat(m, pattern).map((k, i) =>
      ['', 'ac', 'no'].includes(s.beat?.[i]) ? s.beat[i] : k,
    )
    return {
      m,
      beat,
      pattern,
      bpm: int(s.bpm, 40, 208, 96),
      v: int(s.v, 0, 3, 0),
      d: int(s.d, 0, isCompound(m) ? 2 : 4, isCompound(m) ? 1 : 0),
      skin: int(s.skin, 0, 5, 1),
      volume: finite(s.volume, 0, 1, 0.7),
      gains: [0, 1, 2].map((i) => finite(s.gains?.[i], 0, 1, 1)),
      ramp: {
        every: int(s.ramp?.every, 0, 64, 0),
        step: int(s.ramp?.step, 1, 24, 2),
        target: int(s.ramp?.target, 40, 208, 144),
      },
      gap: { on: int(s.gap?.on, 1, 32, 4), off: int(s.gap?.off, 0, 32, 0) },
    }
  }
  // Phase is in the displayed note value. Index always addresses a physical pad.
  function wire(settings, preview = false, revision = 0) {
    const { m, bpm, v, d, volume, beat, ramp, gap, gains } = normalize(settings)
    const compound = isCompound(m),
      divisor = compound ? 3 : 1
    const pulses = []
    beat.forEach((k, i) => {
      if (compound && d === 0 && i % 3 !== 0) return
      const slots = compound ? (d === 2 ? 2 : 1) : d === 4 ? 2 : d + 1
      for (let j = 0; j < slots; j++) {
        const offset = !compound && d === 4 && j === 1 ? 0.75 : j / slots
        pulses.push({
          phase: (i + offset) / divisor,
          index: i,
          kind: k === 'no' ? 0 : j !== 0 ? 3 : k === 'ac' ? 2 : 1,
        })
      }
    })
    return {
      bpm,
      length: beat.length / divisor,
      voice: v,
      volume,
      accentGain: gains[0],
      normalGain: gains[1],
      subGain: gains[2],
      rampEvery: preview ? 0 : ramp.every,
      rampStep: ramp.step,
      rampTarget: ramp.target,
      playBars: gap.on,
      quietBars: preview ? 0 : gap.off,
      preview,
      revision,
      pulses,
    }
  }
  const formatSeconds = (seconds) =>
    [Math.floor(seconds / 60), Math.floor(seconds % 60)].map((x) => String(x).padStart(2, '0')).join(':')
  return {
    meters,
    order,
    sounds,
    subs,
    groups,
    group,
    defaultBeat,
    isCompound,
    unit,
    normalize,
    defaults: () => normalize(),
    wire,
    formatSeconds,
  }
})()

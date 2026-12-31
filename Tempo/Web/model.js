'use strict'
globalThis.TempoModel = (() => {
  // Saved settings, presets and practice history use numeric IDs. Keep the
  // original twelve, then append in fixed denominator and numerator order.
  // Reorder the shortcuts below without ever renumbering the catalog.
  const meters = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8', '3/8', '5/8', '7/4', '2/2']
  const denominators = [1, 2, 4, 8, 16, 32]
  for (const denominator of denominators) {
    for (let n = 1; n <= 32; n++) {
      const name = n + '/' + denominator
      if (!meters.includes(name)) meters.push(name)
    }
  }
  const order = [
    '4/4', '3/4', '6/8', '2/4', '12/8', '3/8', '2/2', '5/4', '5/8', '7/8', '9/8', '7/4',
    '3/2', '4/2', '1/4', '6/4', '8/4', '9/4', '12/4', '2/8', '4/8', '8/8', '10/8', '11/8',
    '2/16', '3/16', '4/16', '5/16', '6/16', '7/16', '9/16', '12/16',
  ].map((name) => meters.indexOf(name))
  const subs = ['整拍', '二等分', '三等分', '四等分', '长短拍']
  const sounds = ['木块', '电子', '铜铃', '鼓边']
  const unitNames = { 1: '全音符', 2: '二分音符', 4: '四分音符', 8: '八分音符', 16: '十六分音符', 32: '三十二分音符' }
  const values = meters.map((name) => name.split('/').map(Number))
  const denominator = (m) => values[m][1]
  // In compound time each BPM tick spans three written notes. Other custom
  // meters, including odd meters, count one denominator note per tick.
  const isCompound = (m) => denominator(m) >= 4 && [6, 9, 12].includes(values[m][0])
  const unit = (m) => isCompound(m) ? '附点' + unitNames[denominator(m) / 2] : unitNames[denominator(m)]
  const groups = {}
  const patterns = values.map(([n, d], m) => {
    if (isCompound(m)) return Array(n / 3).fill('3').join('+')
    if (n === 5) groups[m] = d >= 8 ? ['2+3', '3+2'] : ['3+2', '2+3']
    if (n === 7) groups[m] = d >= 8 ? ['2+2+3', '2+3+2', '3+2+2'] : ['4+3', '3+4', '2+2+3', '3+2+2']
    if (n === 8) groups[m] = d >= 8 ? ['3+3+2', '3+2+3', '2+3+3', '4+4'] : ['4+4', '3+3+2']
    if (n === 10) groups[m] = ['3+3+2+2', '2+2+3+3', '5+5']
    if (n === 11) groups[m] = ['3+3+3+2', '2+3+3+3', '5+6', '6+5']
    return groups[m]?.[0] ?? String(n)
  })
  const group = (m, pattern) => (groups[m]?.includes(pattern) ? pattern : patterns[m])
  const defaultBeat = (m, pattern) =>
    group(m, pattern)
      .split('+')
      .flatMap((x) => Array.from({ length: +x }, (_, i) => (i ? '' : 'ac')))
  const finite = (v, lo, hi, d) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d)
  const int = (...args) => Math.round(finite(...args))
  function normalize(s = {}) {
    s = s || {}
    const m = int(s.m, 0, meters.length - 1, 2),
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
    denominators,
    denominator,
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

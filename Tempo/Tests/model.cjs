'use strict'
const assert = require('node:assert/strict')
for (const script of ['model', 'clock', 'library', 'reconcile', 'session', 'components']) require(`../Web/${script}.js`)
const M = TempoModel,
  L = TempoLibrary
// IDs were already persisted before arbitrary meters were available.
assert.deepEqual(M.meters.slice(0, 12), [
  '2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8', '3/8', '5/8', '7/4', '2/2',
])
assert.deepEqual(M.order.slice(0, 4).map((m) => M.meters[m]), ['4/4', '3/4', '6/8', '2/4'])
assert.equal(M.order.length, new Set(M.order).size)
assert.equal(M.meters.length, 192)
assert.deepEqual(M.denominators, [1, 2, 4, 8, 16, 32])
for (const denominator of M.denominators) {
  for (let n = 1; n <= 32; n++) {
    const m = M.meters.indexOf(n + '/' + denominator)
    assert.ok(m >= 0)
    const compound = M.isCompound(m)
    const divisor = compound ? 3 : 1
    const settings = M.normalize({ m })
    assert.equal(settings.m, m)
    assert.equal(settings.beat.length, n)
    assert.equal(M.denominator(m), denominator)
    assert.ok(M.unit(m) && !M.unit(m).includes('undefined'))
    for (const pattern of M.groups[m] || [settings.pattern]) {
      const accents = M.defaultBeat(m, pattern)
      assert.equal(accents.length, n)
      assert.equal(accents.filter(Boolean).length, pattern.split('+').length)
    }
    const view = TempoUI.rack(settings)
    assert.equal(view.match(/data-act="beat[0-9]+"/g).length, n)
    assert.ok(view.includes('data-act="meter' + m + '" class="key hit"'))
    assert.doesNotMatch(view + TempoUI.tempoGlyph(m), /NaN|undefined/)
    const slots = compound ? [1, 3, 6] : [1, 2, 3, 4, 2]
    slots.forEach((perBeat, d) => {
      const config = M.wire({ m, d })
      assert.equal(config.length, n / divisor)
      assert.ok(Number.isInteger(config.length))
      assert.equal(config.pulses.length, perBeat * config.length)
      assert.ok(config.pulses.length <= 128)
      let last = -1
      for (const { phase, index } of config.pulses) {
        assert.ok(phase > last && phase < config.length && index >= 0 && index < n)
        last = phase
      }
    })
    const record = L.record(0, 90, settings)
    assert.deepEqual(L.sanitizeRecord(JSON.parse(JSON.stringify(record))).settings, settings)
  }
}
assert.equal(M.unit(M.meters.indexOf('6/4')), '附点二分音符')
assert.equal(M.unit(M.meters.indexOf('12/16')), '附点八分音符')
assert.equal(M.unit(M.meters.indexOf('4/16')), '十六分音符')
assert.equal(M.wire({ m: M.meters.indexOf('4/16') }).pulses.length, 4)
assert.equal(M.wire({ m: M.meters.indexOf('4/4'), d: 3 }).pulses.length, 16)
assert.equal(M.wire({ m: M.meters.indexOf('32/32'), d: 3 }).pulses.length, 128)
console.log('PASS 192 meters, subdivisions, UI selection, saved settings and legacy IDs')
let count = 0
for (let rate of [44100, 48000]) {
  for (const m of M.order)
    for (let d = 0; d < (M.isCompound(m) ? 3 : 5); d++) {
      const config = M.wire({ m, d, bpm: 96, v: m % 4 }, true)
      const events = []
      const renderer = new TempoRenderer(rate, config, (evt) => events.push(evt))
      const expected = Math.round((config.length * rate * 60) / config.bpm)
      const block = new Float32Array(257)
      let frames = 0
      while (renderer.render(block)) {
        frames += block.length
        assert.ok(frames < expected + 257)
      }
      assert.equal(renderer.frames, expected)
      assert.equal(events.length, M.isCompound(m) && !d ? config.length : parseInt(M.meters[m]))
      for (let event of events) {
        const ref = ((event.index / (M.isCompound(m) ? 3 : 1)) * rate * 60) / 96
        assert.ok(Math.abs(event.seconds * rate - ref) <= 0.50001)
      }
      count++
    }
}
assert.deepEqual(
  M.wire({ m: 4, d: 0 }).pulses.map((p) => p.index),
  [0, 3],
)
assert.equal(M.wire({ m: 4, d: 2 }).pulses.length, 12)
assert.deepEqual(
  M.wire({ m: 5, pattern: '2+3+2' })
    .pulses.filter((p) => p.kind === 2)
    .map((p) => p.index),
  [0, 2, 5],
)
assert.equal(M.wire({ m: 1, d: 4 }).pulses[1].phase, 0.75)
const speed = M.wire({ m: 0, bpm: 120, ramp: { every: 1, step: 12, target: 132 }, gap: { on: 1, off: 1 } })
const played = []
const render = new TempoRenderer(48000, speed, (e) => played.push(e))
const out = new Float32Array(96000)
render.render(out)
assert.deepEqual(
  played.map((x) => x.bpm),
  [120, 120, 132, 132, 132],
)
assert.ok(out.slice(48000, 91636).every((v) => v === 0))
assert.ok(out.slice(91636).some(Boolean))
console.log('PASS', count, 'preview combinations, compound, additive, dotted, gap, ramp')
const messages = []
let raw = null,
  quota = false,
  ui
globalThis.localStorage = {
  getItem: () => raw,
  setItem: (key, value) => {
    if (quota) throw Error('full')
    raw = value
  },
}
globalThis.window = {
  webkit: { messageHandlers: { tempo: { postMessage: (m) => messages.push(m) } } },
  addEventListener() {},
}
globalThis.document = { addEventListener() {} }
const newSession = () =>
  TempoSession(
    () => (s) => (ui = s),
    () => {},
  )
const api = newSession()
function run(seconds, reason = 'user', preview = false) {
  api.start(preview ? M.defaults() : undefined)
  const c = messages.at(-1).config
  window.tempoNative({ type: 'tick', bar: 0, index: 0, bpm: c.bpm, revision: c.revision, seconds: 0 })
  window.tempoNative({ type: 'stopped', reason, seconds })
}
api.tap(0)
api.tap(500)
api.tap(1000)
assert.equal(ui.s.bpm, 120)
run(59.999)
run(90, 'preview', true)
assert.equal(api.read().records.length, 0)
run(60)
assert.equal(api.read().records.length, 1)
api.undo()
assert.equal(api.read().records.length, 0)
api.enable(false)
run(63)
assert.equal(api.read().records.length, 0)
api.enable(true)
run(61, 'interrupted')
assert.equal(api.read().records.length, 1)
api.start()
const rev = messages.at(-1).config.revision
const tick = (seconds, bpm = 120, revision = rev) =>
  window.tempoNative({ type: 'tick', index: 0, seconds, bpm, bar: 0, revision })
tick(0)
tick(31, 130)
api.modify({ m: 4, beat: M.defaultBeat(4) }, 'update')
assert.equal(ui.actual.m, 2)
tick(33, 130, rev + 1)
assert.equal(ui.actual.m, 4)
tick(61, 130, rev + 1)
assert.equal(L.load().draft.seconds, 61)
window.tempoNative({ type: 'stopped', reason: 'user', seconds: 66 })
assert.equal(L.load().draft, null)
let rec = L.load().records[0]
assert.deepEqual(L.stats([rec]).bins, [0, 0, 0, 66])
assert.deepEqual(
  rec.segments.map((s) => s.unit),
  ['四分音符', '四分音符', '附点四分音符'],
)
quota = true
run(64)
assert.ok(ui.unsaved)
quota = false
api.recover(true)
assert.equal(L.load().records.length, 3)
const days = Array.from({ length: 60 }, (_, i) =>
  L.record(new Date(2025, 1, i + 1).getTime(), 600, api.settings()),
)
assert.equal(L.awards(days).filter((x) => x.earned).length, 9)
assert.equal(L.awards([]).filter((x) => x.earned).length, 0)
assert.equal(L.stats(days).seconds, 36000)
api.shutdown()
raw = '{invalid'
const broken = newSession()
assert.ok(ui.blocked)
broken.modify({ bpm: 199 })
broken.shutdown()
assert.equal(raw, '{invalid')
console.log('PASS TAP, interrupted, pending, undo, auto-record, recovery, storage, awards')

require('../Web/reconcile.js')
const assert = require('node:assert')
const R = globalThis.tempoReconcile
const S = { m: 4, d: 4, beat: 1, pattern: [1, 0, 0, 0], bpm: 120, vol: 0.8 }
const rec = (id, seconds = 60) => ({ id, start: 0, seconds, day: '2026-12-30', settings: S, segments: [] })
const pre = (id, name) => ({ id, name, settings: S })
const snap = (o = {}) => ({
  records: [],
  presets: [],
  settings: S,
  enabled: false,
  midi: false,
  draft: null,
  ...o,
})
const ids = (s) => s.records.map((r) => r.id)
const base = snap({ records: [rec('a')] })
// concurrent adds are both kept
const adds = R(base, snap({ records: [rec('a'), rec('b')] }), snap({ records: [rec('a'), rec('c')] }))
assert.deepStrictEqual(ids(adds), ['a', 'b', 'c'])
// a remote delete beats a stale local edit; a local delete beats a remote edit
assert.deepStrictEqual(ids(R(base, snap({ records: [rec('a', 90)] }), snap())), [])
assert.deepStrictEqual(ids(R(base, snap(), snap({ records: [rec('a', 90)] }))), [])
// duplicate preset names are rejected, not overwritten
const dupL = snap({ presets: [pre('p1', 'Waltz')] }),
  dupF = snap({ presets: [pre('p2', 'Waltz')] })
assert.throws(() => R(snap(), dupL, dupF), { code: 'DUPLICATE_NAME' })
// settings merge per changed key; a remote flag change survives a local flag change
const remote = snap({ settings: { ...S, vol: 0.5, m: 3, pattern: [1, 0, 0] }, midi: true })
let out = R(snap(), snap({ settings: { ...S, bpm: 90 }, enabled: true }), remote)
assert.deepStrictEqual(out.settings, { ...S, bpm: 90, vol: 0.5, m: 3, pattern: [1, 0, 0] })
assert.deepStrictEqual([out.enabled, out.midi], [true, true])
// meter bundle: one local change keeps all of m, d, beat, pattern local
out = R(
  snap(),
  snap({ settings: { ...S, m: 3 } }),
  snap({ settings: { ...S, d: 8, pattern: [1, 1, 1, 1], vol: 0.2 } }),
)
assert.deepStrictEqual(out.settings, { ...S, m: 3, vol: 0.2 })
// identities, draft passthrough, no mutation
const local = snap({ records: [rec('z'), rec('a', 9)], draft: { bpm: 99 } })
const fresh = snap({ records: [rec('c'), rec('a', 5)], midi: true })
const before = JSON.stringify([base, local, fresh])
assert.deepStrictEqual(R(base, base, fresh), fresh)
assert.deepStrictEqual(R(base, local, base), local)
assert.strictEqual(R(base, local, fresh).draft, local.draft)
assert.strictEqual(JSON.stringify([base, local, fresh]), before)
console.log('ok')

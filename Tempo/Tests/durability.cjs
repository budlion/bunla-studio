'use strict'
const assert = require('node:assert/strict')
for (const file of ['model', 'clock', 'library', 'reconcile', 'session']) require('../Web/' + file + '.js')
const L = TempoLibrary,
  M = TempoModel,
  rows = new Map(),
  messages = []
let quota = false
globalThis.localStorage = {
  get length() {
    return rows.size
  },
  key: (i) => [...rows.keys()][i] ?? null,
  getItem: (k) => rows.get(k) ?? null,
  setItem: (k, v) => {
    if (quota) throw Error('quota')
    rows.set(k, v)
  },
  removeItem: (k) => rows.delete(k),
}
globalThis.window = {
  webkit: { messageHandlers: { tempo: { postMessage: (m) => messages.push(m) } } },
  addEventListener() {},
}
globalThis.document = { addEventListener() {} }
function open(recovery) {
  let view
  const api = TempoSession(
    () => (v) => {
      view = v
    },
    () => {},
  )
  const receive = window.tempoNative
  receive({ type: 'ready', recovery })
  return { api, receive, view: () => view }
}
const legacy = {
  version: 5,
  enabled: true,
  midi: false,
  settings: M.defaults(),
  records: [L.record(1700000000000, 75, M.defaults())],
  presets: [],
  draft: null,
}
rows.set('tempo.library.v5', JSON.stringify(legacy))
quota = true
assert.throws(() => L.load(), /quota/)
assert.equal(rows.get('tempo.library.v5'), JSON.stringify(legacy))
quota = false
assert.deepEqual(L.load().records, legacy.records)
assert.deepEqual(L.load().records, legacy.records)
const a = open(),
  b = open()
a.api.modify({ bpm: 100 })
a.api.start()
const { config, practice } = messages.at(-1)
assert.ok(practice.id && practice.day && Number.isInteger(practice.offset))
assert.equal(practice.settings.bpm, 100)
assert.equal(practice.unit, M.unit(2))
for (let i = 0; i < 101; i++) {
  a.receive({
    type: 'tick',
    bar: Math.floor(i / 4),
    seconds: i * 0.6,
    index: i % 4,
    bpm: 100,
    revision: config.revision,
  })
  if (i === 99) assert.equal(L.load().draft, null)
}
const first = L.load().draft
assert.equal(first.seconds, 60)
assert.equal(first.id, practice.id)
b.api.modify({ volume: 0.3 })
b.api.shutdown()
assert.equal(L.load().draft.id, practice.id)
assert.equal(L.load().settings.bpm, 100)
const recovered = open({ ...first, seconds: 67 })
assert.equal(recovered.view().unsaved.seconds, 67)
recovered.api.recover(true)
assert.equal(messages.at(-1).action, 'settled')
assert.equal(messages.at(-1).id, practice.id)
assert.equal(L.load().draft, null)
assert.equal(L.load().records[0].seconds, 67)
b.api.modify({ bpm: 140 })
b.api.shutdown()
assert.equal(L.load().records.length, 2)
assert.equal(open(first).view().unsaved, null)
assert.equal(L.load().records.length, 2)
assert.equal(recovered.api.commit({ records: legacy.records }), true)
b.api.modify({ bpm: 133 })
b.api.shutdown()
assert.deepEqual(L.load().records, legacy.records)
const r = open()
r.api.start()
const start = messages.at(-1)
r.receive({ type: 'tick', seconds: 0, index: 0, bar: 0, bpm: 133, revision: start.config.revision })
r.receive({ type: 'checkpoint', seconds: 60 })
assert.equal(L.load().draft.id, start.practice.id)
quota = true
r.receive({ type: 'stopped', seconds: 63, reason: 'user' })
assert.equal(r.view().unsaved.seconds, 63)
assert.notEqual(messages.at(-1).action, 'settled')
quota = false
r.api.recover(false)
assert.equal(L.load().draft, null)
assert.equal(messages.at(-1).action, 'settled')
r.api.enable(false)
r.api.start()
assert.equal(messages.at(-1).practice, undefined)
r.receive({ type: 'stopped', seconds: 75, reason: 'user' })
assert.deepEqual(L.load().records, legacy.records)
const clockEvents = []
const rate = 44100
const c = new TempoRenderer(rate, M.wire({ bpm: 101 }), (e) => {
  if (e.type === 'checkpoint') clockEvents.push(e.seconds)
})
const buffer = new Float32Array(128)
while (c.frames < rate * 73) c.render(buffer)
assert.deepEqual(clockEvents, [60, 70])
console.log(
  'PASS: legacy migration and storage failure, 60s hard exit, longer native recovery, stable IDs, stale writes, delete, discard, opt-out, audio checkpoints',
)

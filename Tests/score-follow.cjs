// No browser, audio engine, external files or network needed.
const assert = require('node:assert/strict')
require('../website/studio/live-score-follow.js')
const { guitarPositions, pianoRange, followLayout } = globalThis.BunlaScoreFollow
const tuning = [64, 59, 55, 50, 45, 40]
const note = (pitch) => ({ pitch })
assert.deepEqual(guitarPositions([note(65)]), [{ pitch: 65, string: 2, fret: 6, explicit: false }])
assert.deepEqual(guitarPositions([{ pitch: 65, string: 1, fret: 1 }]), [
  { pitch: 65, string: 1, fret: 1, explicit: true },
])
assert.deepEqual(guitarPositions([{ pitch: 65, string: 1, fret: 7 }]), guitarPositions([note(65)]))
assert.equal(guitarPositions([note(40), note(40)])[0].fret, 0)
assert.deepEqual(guitarPositions([note(39), note(87)]), [])
// Even with ten pitches available, none of these can go on the high E string.
const cluster = guitarPositions(Array.from({ length: 10 }, (_, i) => note(50 + i)))
assert.equal(cluster.length, 5)
for (const notes of [cluster, guitarPositions(Array.from({ length: 128 }, (_, i) => note(i)))]) {
  assert.equal(new Set(notes.map((p) => p.string)).size, notes.length)
  for (const p of notes) assert.equal(tuning[p.string - 1] + p.fret, p.pitch)
}
for (const [w, n] of [
  [300, 10],
  [570, 15],
  [920, 22],
]) {
  for (let pitch = 0; pitch <= 127; pitch++) {
    const keys = pianoRange([pitch], w)
    assert.equal(keys.length, n)
    assert(keys[0] <= pitch && keys.at(-1) >= pitch)
    assert(keys.every((p, i) => [0, 2, 4, 5, 7, 9, 11].includes(p % 12) && (!i || p > keys[i - 1])))
  }
}
assert.equal(pianoRange([21, 108], 300).length, 52)
assert.deepEqual(followLayout(1300, 420, Array(12).fill(7)), [
  [
    { first: 0, count: 4 },
    { first: 4, count: 4 },
    { first: 8, count: 4 },
  ],
])
assert.equal(followLayout(1300, 420, [18, 18, 18])[0][0].count, 2)
for (const [w, c] of [
  [1080, 4],
  [1079, 3],
  [808, 3],
  [807, 2],
  [535, 2],
  [534, 1],
]) {
  const pages = followLayout(
    w,
    500,
    Array.from({ length: 32768 }, (_, i) => (i % 7) * 5),
  )
  let cursor = 0
  for (const page of pages) {
    assert(page.length >= 1 && page.length <= 4)
    for (const r of page) {
      assert.equal(r.first, cursor)
      assert(r.count > 0 && r.count <= c)
      cursor += r.count
    }
  }
  assert.equal(cursor, 32768)
}
console.log('PASS guitar assignments, piano range and page boundaries')

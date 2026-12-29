const test = require('node:test');
const assert = require('node:assert/strict');
require('../studio/live-score.js');
const { createScoreEdits } = globalThis.BunlaLiveScore;

test('initial state, getters, shapes, and immutability', () => {
  const src = [
    { pitch: 50, start: 0, duration: 1, velocity: 80, string: 4, fret: 2 },
    { pitch: 60, start: 0, duration: 1, velocity: 90 },
    { pitch: 50, start: 1, duration: 2, velocity: 70 },
  ];
  const ed = createScoreEdits(src);
  src[0].pitch = 99;
  src.push({ pitch: 1, start: 4, duration: 1, velocity: 50 });
  assert.deepStrictEqual([ed.dirty, ed.canUndo, ed.undo(), ed.items.length], [false, false, false, 3]);
  assert.deepStrictEqual([ed.items[0].pitch, ed.items[0].rest, ed.items[0].string, ed.items[0].fret], [50, false, 4, 2]);
  assert.deepStrictEqual(ed.notes, [
    { pitch: 50, start: 0, duration: 1, velocity: 80, string: 4, fret: 2 },
    { pitch: 60, start: 0, duration: 1, velocity: 90 },
    { pitch: 50, start: 1, duration: 2, velocity: 70 },
  ]);
  try { ed.items[0].pitch = 1; ed.items.pop(); } catch {}
  try { ed.notes[0].pitch = 1; ed.notes.pop(); } catch {}
  assert.deepStrictEqual([ed.items.length, ed.items[0].pitch, ed.notes.length, ed.notes[0].pitch], [3, 50, 3, 50]);
});

test('repitch removes string/fret, re-sorts notes, preserves order and bounds', () => {
  const ed = createScoreEdits([
    { pitch: 50, start: 0, duration: 1, velocity: 80, string: 5, fret: 3 },
    { pitch: 60, start: 0, duration: 1, velocity: 90, string: 3, fret: 5 },
  ]);
  assert.equal(ed.change(1, { pitch: 0 }), true);
  assert.deepStrictEqual([ed.dirty, ed.canUndo, ed.items[0].pitch, ed.items[1].pitch], [true, true, 50, 0]);
  assert.deepStrictEqual(['string' in ed.items[1], 'fret' in ed.items[1]], [false, false]);
  assert.deepStrictEqual(ed.notes, [
    { pitch: 0, start: 0, duration: 1, velocity: 90 },
    { pitch: 50, start: 0, duration: 1, velocity: 80, string: 5, fret: 3 },
  ]);
  assert.equal(ed.change(0, { pitch: 127 }), true);
  assert.equal(ed.change(0, { pitch: 50 }), true);
  assert.equal(ed.dirty, true);
  assert.deepStrictEqual([ed.undo(), ed.undo(), ed.undo(), ed.undo()], [true, true, true, false]);
  assert.deepStrictEqual([ed.dirty, ed.canUndo, ed.items[0].string, ed.items[1].fret], [false, false, 5, 5]);
});

test('duration bounds, touch-at-end, chord vs same-pitch overlap', () => {
  const ed = createScoreEdits([
    { pitch: 40, start: 0, duration: 1, velocity: 64, string: 6, fret: 1 },
    { pitch: 45, start: 0, duration: 1, velocity: 88 },
    { pitch: 40, start: 2, duration: 1, velocity: 72 },
  ]);
  assert.equal(ed.change(0, { duration: 1 / 3840 }), true);
  assert.deepStrictEqual([ed.items[0].string, ed.items[0].fret, ed.items[0].velocity, ed.items[0].start], [6, 1, 64, 0]);
  assert.equal(ed.change(0, { duration: 2 }), true);
  assert.equal(ed.change(0, { duration: 2.001 }), false);
  assert.equal(ed.change(1, { pitch: 40 }), false);
  assert.equal(ed.change(1, { duration: 3 }), true);
  assert.equal(ed.change(2, { pitch: 45 }), false);
  assert.equal(ed.change(2, { duration: 4094 }), true);
  assert.equal(ed.change(2, { duration: 4094.0001 }), false);
});

test('rest toggle, non-empty voice guard, rested overlap, dirty accuracy', () => {
  const ed = createScoreEdits([
    { pitch: 30, start: 0, duration: 1, velocity: 50, string: 2, fret: 4 },
    { pitch: 30, start: 1, duration: 1, velocity: 60 },
  ]);
  assert.equal(ed.change(0, { rest: true }), true);
  assert.deepStrictEqual([ed.items[0].rest, ed.items[0].string, ed.notes.length], [true, 2, 1]);
  assert.equal(ed.change(1, { rest: true }), false);
  assert.equal(ed.change(0, { rest: false }), true);
  assert.deepStrictEqual([ed.dirty, ed.canUndo], [false, true]);
  assert.equal(ed.change(1, { rest: true }), true);
  assert.equal(ed.change(0, { duration: 2 }), true);
  assert.equal(ed.change(1, { rest: false }), false);
  assert.equal(ed.change(0, { pitch: 31 }), true);
  assert.equal(ed.change(1, { rest: false }), true);
  assert.equal(createScoreEdits([{ pitch: 20, start: 0, duration: 1, velocity: 50 }]).change(0, { rest: true }), false);
});

test('invalid index, invalid patches, and no-ops leave history clean', () => {
  const ed = createScoreEdits([{ pitch: 40, start: 0, duration: 1, velocity: 75, string: 4, fret: 0 }, { pitch: 48, start: 1, duration: 1, velocity: 75 }]);
  for (const idx of [-1, 2, 0.5, NaN, '0', null, undefined]) assert.equal(ed.change(idx, { pitch: 41 }), false);
  const bad = [null, undefined, 41, [], {}, { pitch: 41, duration: 2 }, { velocity: 99 }, { start: 2 }, Object.create({ pitch: 41 }), { pitch: -1 }, { pitch: 128 }, { pitch: 40.5 }, { pitch: NaN }, { pitch: '41' }, { duration: 0 }, { duration: -1 }, { duration: 1 / 3841 }, { duration: Infinity }, { duration: NaN }, { duration: '1' }, { rest: 1 }, { rest: 'true' }, { rest: null }, { pitch: 40 }, { duration: 1 }, { rest: false }];
  for (const patch of bad) assert.equal(ed.change(0, patch), false);
  assert.deepStrictEqual([ed.dirty, ed.canUndo, ed.items[0].string], [false, false, 4]);
  assert.deepStrictEqual([ed.change(0, { rest: true }), ed.change(0, { rest: true }), ed.undo(), ed.canUndo], [true, false, true, false]);
});

test('undo bound of 64 edits, dirty past bound, and reset', () => {
  const ed = createScoreEdits([{ pitch: 10, start: 0, duration: 1, velocity: 80, string: 5, fret: 5 }]);
  for (let i = 1; i <= 65; i++) assert.equal(ed.change(0, { pitch: 10 + i }), true);
  for (let i = 0; i < 64; i++) assert.equal(ed.undo(), true);
  assert.deepStrictEqual([ed.undo(), ed.canUndo, ed.dirty, ed.items[0].pitch], [false, false, true, 11]);
  ed.reset();
  assert.deepStrictEqual([ed.dirty, ed.canUndo, ed.undo(), ed.notes], [false, false, false, [{ pitch: 10, start: 0, duration: 1, velocity: 80, string: 5, fret: 5 }]]);
});

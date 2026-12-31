'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

require('../website/studio/live-score-repertoire.js');

const EXPECTED_COUNT = 200;
const MAX_BEATS = 4096;
const MAX_NOTES = 16384;
const TIERS = [1, 2, 3, 4, 5];
const HAS_LATIN = /[A-Za-z]/;
const HAS_HAN = /[\u3400-\u9fff]/;
const METER_RE = /^(\d+)\/(\d+)$/;

const isPlainObject = (v) =>
  typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;

const isTier = (v) => Number.isInteger(v) && v >= 1 && v <= 5;

function parseMeter(meter) {
  assert.equal(typeof meter, 'string');
  const match = METER_RE.exec(meter);
  assert.ok(match, `invalid meter: ${meter}`);
  const num = Number(match[1]);
  const den = Number(match[2]);
  assert.ok(num >= 1 && den >= 1 && (den & (den - 1)) === 0, `invalid meter ratio: ${meter}`);
  return (num * 4) / den;
}

function noteFingerprint(tracks) {
  const flat = [];
  for (const track of tracks) {
    for (const n of track.notes) flat.push(n);
  }
  flat.sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.duration - b.duration);
  return flat
    .map((n) => `${n.pitch}@${Math.round(n.start * 1e4)}:${Math.round(n.duration * 1e4)}`)
    .join(',');
}

test('exposes readonly repertoire contract with 200 unique ordinary entries', () => {
  const rep = globalThis.BunlaRepertoire;
  assert.ok(rep && typeof rep === 'object', 'globalThis.BunlaRepertoire must be defined');
  assert.equal(typeof rep.score, 'function', 'score(id, zh) must be a function');

  const { entries } = rep;
  assert.ok(Array.isArray(entries), 'entries must be an array');
  assert.equal(entries.length, EXPECTED_COUNT);
  assert.equal(Object.isFrozen(entries), true, 'entries array must be readonly');
  assert.throws(() => {
    entries.push(entries[0]);
  }, TypeError);

  const ids = new Set();
  for (const entry of entries) {
    assert.ok(isPlainObject(entry), 'each entry must be an ordinary object');
    assert.ok(isNonEmptyString(entry.id) && entry.id === entry.id.trim(), 'id must be trimmed non-empty string');
    assert.ok(!ids.has(entry.id), `duplicate id: ${entry.id}`);
    ids.add(entry.id);

    assert.ok(isNonEmptyString(entry.zh), `zh missing for ${entry.id}`);
    assert.ok(isNonEmptyString(entry.en), `en missing for ${entry.id}`);
    assert.ok(isNonEmptyString(entry.composer), `composer missing for ${entry.id}`);
    assert.ok(isNonEmptyString(entry.composerZh), `composerZh missing for ${entry.id}`);
    assert.ok(Array.isArray(entry.aliases), `aliases must be array for ${entry.id}`);
    for (const alias of entry.aliases) {
      assert.ok(isNonEmptyString(alias), `alias must be non-empty string for ${entry.id}`);
    }
    assert.ok(isTier(entry.piano), `piano tier out of 1..5 for ${entry.id}`);
    assert.ok(isTier(entry.guitar), `guitar tier out of 1..5 for ${entry.id}`);
    assert.equal(typeof entry.excerpt, 'boolean', `excerpt must be boolean for ${entry.id}`);
    assert.ok(isNonEmptyString(entry.source), `source missing for ${entry.id}`);
  }
  assert.equal(ids.size, EXPECTED_COUNT);
});

test('covers bilingual metadata, all 1..5 tiers on both instruments, and excerpt/full entries', () => {
  const { entries } = globalThis.BunlaRepertoire;
  const pianoTiers = new Set();
  const guitarTiers = new Set();
  let excerptCount = 0;
  let fullCount = 0;

  for (const entry of entries) {
    assert.match(entry.en, HAS_LATIN, `en title must contain Latin text for ${entry.id}`);
    assert.match(entry.zh, HAS_HAN, `zh title must contain CJK text for ${entry.id}`);
    assert.match(entry.composer, HAS_LATIN, `composer must contain Latin text for ${entry.id}`);
    assert.match(entry.composerZh, HAS_HAN, `composerZh must contain CJK text for ${entry.id}`);
    assert.notEqual(entry.en, entry.zh, `bilingual titles must differ for ${entry.id}`);

    pianoTiers.add(entry.piano);
    guitarTiers.add(entry.guitar);
    if (entry.excerpt) excerptCount += 1;
    else fullCount += 1;
  }

  for (const tier of TIERS) {
    assert.ok(pianoTiers.has(tier), `missing piano tier ${tier}`);
    assert.ok(guitarTiers.has(tier), `missing guitar tier ${tier}`);
  }
  assert.ok(excerptCount > 0, 'must include excerpt entries');
  assert.ok(fullCount > 0, 'must include full entries');
});

test('generates valid, distinct, bilingual scores within MIDI and offline limits', () => {
  const rep = globalThis.BunlaRepertoire;
  const sequenceOwners = new Map();
  let sawSubUnitVelocity = false;
  let sawMidiIntVelocity = false;

  for (const entry of rep.entries) {
    const scoreEn = rep.score(entry.id, false);
    const scoreZh = rep.score(entry.id, true);

    assert.ok(isPlainObject(scoreEn) && isPlainObject(scoreZh));
    assert.ok(isNonEmptyString(scoreEn.title) && scoreEn.title.includes(entry.en));
    assert.ok(isNonEmptyString(scoreZh.title) && scoreZh.title.includes(entry.zh));
    assert.notEqual(scoreEn.title, scoreZh.title, `zh flag must affect title for ${entry.id}`);

    const expectedBeatsPerBar = parseMeter(scoreEn.meter);
    assert.equal(scoreZh.meter, scoreEn.meter);
    assert.ok(typeof scoreEn.beatsPerBar === 'number' && Number.isFinite(scoreEn.beatsPerBar));
    assert.ok(Math.abs(scoreEn.beatsPerBar - expectedBeatsPerBar) < 1e-6, `beatsPerBar mismatch for ${entry.id}`);
    assert.equal(scoreZh.beatsPerBar, scoreEn.beatsPerBar);

    assert.ok(
      typeof scoreEn.bpm === 'number' && Number.isFinite(scoreEn.bpm) && scoreEn.bpm > 0 && scoreEn.bpm <= 400,
      `invalid bpm for ${entry.id}`
    );
    assert.equal(scoreZh.bpm, scoreEn.bpm);

    assert.ok(Array.isArray(scoreEn.tracks) && scoreEn.tracks.length > 0, `empty tracks for ${entry.id}`);
    assert.equal(scoreZh.tracks.length, scoreEn.tracks.length);

    let totalNotes = 0;
    let maxEnd = 0;
    const pitches = new Set();

    for (let i = 0; i < scoreEn.tracks.length; i += 1) {
      const track = scoreEn.tracks[i];
      const trackZh = scoreZh.tracks[i];
      assert.ok(isPlainObject(track) && isPlainObject(trackZh));
      assert.ok(isNonEmptyString(track.name) && isNonEmptyString(trackZh.name));
      assert.ok(Array.isArray(track.notes) && track.notes.length > 0, `empty track notes for ${entry.id}`);
      assert.deepEqual(trackZh.notes, track.notes, `localized score must keep identical notes for ${entry.id}`);

      for (const note of track.notes) {
        assert.ok(isPlainObject(note));
        assert.ok(
          Number.isInteger(note.pitch) && note.pitch >= 0 && note.pitch <= 127,
          `pitch out of MIDI range 0..127 for ${entry.id}`
        );
        assert.ok(
          typeof note.start === 'number' && Number.isFinite(note.start) && note.start >= 0,
          `invalid start for ${entry.id}`
        );
        assert.ok(
          typeof note.duration === 'number' && Number.isFinite(note.duration) && note.duration > 0,
          `invalid duration for ${entry.id}`
        );
        assert.ok(
          typeof note.velocity === 'number' && Number.isFinite(note.velocity) && note.velocity > 0 && note.velocity <= 127,
          `velocity out of MIDI limits for ${entry.id}`
        );

        if (note.velocity < 1) {
          sawSubUnitVelocity = true;
        } else if (note.velocity > 1) {
          assert.ok(Number.isInteger(note.velocity), `MIDI velocity > 1 must be integer for ${entry.id}`);
          sawMidiIntVelocity = true;
        }

        const end = note.start + note.duration;
        assert.ok(Number.isFinite(end) && end <= MAX_BEATS, `score exceeds ${MAX_BEATS} beats for ${entry.id}`);
        if (end > maxEnd) maxEnd = end;
        pitches.add(note.pitch);
        totalNotes += 1;
      }
    }

    assert.ok(totalNotes >= 2 && totalNotes <= MAX_NOTES, `note count out of 2..${MAX_NOTES} for ${entry.id}`);
    assert.ok(maxEnd > 0 && maxEnd <= MAX_BEATS, `duration out of bounds for ${entry.id}`);
    assert.ok(pitches.size >= 2, `score must contain distinct pitches for ${entry.id}`);

    const fp = noteFingerprint(scoreEn.tracks);
    assert.ok(!sequenceOwners.has(fp), `duplicated note sequence between ${sequenceOwners.get(fp)} and ${entry.id}`);
    sequenceOwners.set(fp, entry.id);
  }

  assert.equal(sequenceOwners.size, EXPECTED_COUNT);
  assert.ok(!(sawSubUnitVelocity && sawMidiIntVelocity), 'velocity scale must be consistent across scores');
});

test('returns deeply cloned fresh score objects on every call', () => {
  const rep = globalThis.BunlaRepertoire;
  const sampleIndices = [0, Math.floor(rep.entries.length / 2), rep.entries.length - 1];

  for (const idx of sampleIndices) {
    const { id } = rep.entries[idx];
    for (const zh of [false, true]) {
      const first = rep.score(id, zh);
      const snapshot = structuredClone(first);

      first.title = '__mutated__';
      first.meter = '1/1';
      first.beatsPerBar = 99;
      first.bpm = 1;
      first.tracks[0].name = '__mutated_track__';
      first.tracks[0].notes[0].pitch = 0;
      first.tracks[0].notes[0].start = MAX_BEATS;
      first.tracks[0].notes[0].duration = 99;
      first.tracks[0].notes[0].velocity = 1;
      first.tracks[0].notes.push({ pitch: 60, start: 0, duration: 1, velocity: 1 });
      first.tracks.push({ name: '__extra__', notes: [] });

      const second = rep.score(id, zh);
      assert.notEqual(second, first);
      assert.notEqual(second.tracks, first.tracks);
      assert.notEqual(second.tracks[0], first.tracks[0]);
      assert.notEqual(second.tracks[0].notes, first.tracks[0].notes);
      assert.notEqual(second.tracks[0].notes[0], first.tracks[0].notes[0]);
      assert.deepEqual(second, snapshot);
    }
  }
});

test('throws for missing or unknown score ids', () => {
  const rep = globalThis.BunlaRepertoire;
  const ids = new Set(rep.entries.map((e) => e.id));
  let missingId = '__missing_repertoire_id__';
  while (ids.has(missingId)) missingId += '_x';

  assert.throws(() => rep.score(missingId, false));
  assert.throws(() => rep.score(missingId, true));
  assert.throws(() => rep.score('', false));
  assert.throws(() => rep.score(undefined, false));
});

test('five batches have distinct melodies, exact bars and playable ranges', () => {
  const { entries, score } = globalThis.BunlaRepertoire
  const signatures = new Set()
  for (const instrument of ['piano', 'guitar']) {
    for (const tier of TIERS) {
      const batch = entries.filter(e => e[instrument] === tier)
      assert.equal(batch.length, 40)
      for (const entry of batch) {
        const { tracks, barStarts } = score(entry.id)
        const line = tracks[0].notes
        assert.equal(barStarts[0], 0)
        assert.ok(barStarts.every((b, i) => !i || b > barStarts[i-1]), entry.id)
        assert.ok(line.length >= 12 && line[0].start < barStarts[1], entry.id)
        let end = 0
        for (const { start, pitch, duration } of line) {
          assert.ok(start >= end - 1e-6 && pitch >= 40 && pitch <= 86, entry.id)
          end = start + duration
        }
        assert.ok(end <= barStarts.at(-1) + 1e-6, entry.id)
        // Renaming or transposing an existing line cannot grow the collection.
        if (instrument === 'piano') {
          const signature = line.map(n => n.pitch - line[0].pitch).join(',')
          assert.ok(!signatures.has(signature), entry.id)
          signatures.add(signature)
        }
      }
    }
  }
  assert.equal(signatures.size, EXPECTED_COUNT)
})

test('preserves the return of the theme, pickups, and partial bars', () => {
  const { entries, score } = globalThis.BunlaRepertoire
  const theme = score('twinkle')
  assert.equal(theme.barStarts.length, 25)
  const melody = theme.tracks[0].notes
  assert.deepEqual(melody.filter(n => n.start < 16), melody.filter(n => n.start >= 32)
    .map(n => ({ ...n, start: n.start - 32 })))
  assert.equal(score('m931').barStarts[1], 0.5)
  for (const { id } of entries) {
    const { barStarts, beatsPerBar, tracks } = score(id)
    const last = tracks[0].notes.at(-1)
    assert.ok(barStarts.every((v, i) => !i || v - barStarts[i-1] <= beatsPerBar + 1e-6), id)
    assert.ok(barStarts.at(-1) - last.start - last.duration < beatsPerBar, id)
  }
})

test('practice codes and Studio transfers use the same written bars in both languages', () => {
  const { entries, score, studyTake, practiceCode, fromCode } = globalThis.BunlaRepertoire
  for (const { id } of entries) {
    const { tracks, barStarts } = score(id)
    for (const inst of ['piano', 'guitar']) {
      const state = { v: 1, id, inst, bar: barStarts.length - 2, loop: 1, speed: 1.25 }
      assert.deepEqual(fromCode(practiceCode(state)), state, id)
      assert.equal(fromCode(practiceCode({ ...state, loop: 2 })), null, id)
      const allBars = { ...state, bar: 0, loop: barStarts.length - 1 }
      assert.deepEqual(fromCode(practiceCode(allBars)), allBars, id)
      const take = studyTake(id, inst, inst === 'guitar')
      assert.equal(take.notes.length, tracks[0].notes.length)
      assert.equal(take.endBar, barStarts.length - 1)
      assert.equal(take.voice, inst)
      assert.equal(take.title, score(id, inst === 'guitar').title)
      assert.ok(take.notes.every((n, i) => n.pitch === tracks[0].notes[i].pitch &&
        Math.abs(n.duration - tracks[0].notes[i].duration) < 1e-6 && n.start === tracks[0].notes[i].start))
    }
  }
  const { barStarts } = score('m931')
  const pickup = studyTake('m931', 'guitar', true, { start: 0, end: barStarts[1] })
  assert.equal(pickup.endBar, 1)
  assert.ok(pickup.notes.every(n => n.start >= 0 && n.start + n.duration <= 0.5))
  const phrase = studyTake('m931', 'piano', false, { start: 0, end: barStarts[3] })
  assert.deepEqual([phrase.startBar, phrase.endBar], [1, 3])
  assert.ok(phrase.notes.length > pickup.notes.length)
  assert.ok(phrase.notes.every(n => n.start >= 0 && n.start + n.duration <= barStarts[3] + 1e-6))
  const held = score('m1741').barStarts
  assert.throws(() => studyTake('m1741', 'piano', false, { start: held[2], end: held[3] }), /Empty passage/)
  for (const section of [{start: 0, end: 0.1}, {start: barStarts[3], end: barStarts[1]},
    {start: 0, end: barStarts.at(-1) + 1}, {start: NaN, end: 0.5}])
    assert.throws(() => studyTake('m931', 'piano', false, section))
  for (const code of ['BP2.ode.P1.1.75', 'BP1.ode.G0.0.75', 'BP1.ode.P1.1.90', 'BP1.ode.G1.0.75.extra',
    'BP1.twinkle.G3.23.75', 'BP1.twinkle.G3.03.75', 'BP1.twinkle.G3.-3.75', 'BP1.twinkle.G3.2.5.75',
    'BP1.no-such-piece.P1.1.75', 'BP1.ode.G1.0.75' + ' '.repeat(80), null])
    assert.equal(fromCode(code), null)
})

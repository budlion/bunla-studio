// SPDX-License-Identifier: Apache-2.0
// No browser or external packages required. Run on Node 22.7 or later.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Core, BLOCK, MAX_NOTES, MAX_TRACKS } from "../studio/engine/core.js";
import { pack } from "../studio/engine/engine.js";
import { demo } from "../studio/presets.js";
import { instruments } from "../studio/engine/instruments.js";
import { VOICES, DRUMS, makeTrack } from "../studio/score.js";

const file = name => readFileSync(new URL("../studio/engine/" + name, import.meta.url));
const assets = { wasm: new WebAssembly.Module(file("engine.wasm")), bank: file("bank.bin") };
assert.deepEqual(WebAssembly.Module.imports(assets.wasm), []);
assert.throws(() => new Core({ ...assets, bank: assets.bank.subarray(0, 128) }, 48000));
assert.throws(() => new Core(assets, 7999));

const invalidAttack = Buffer.from(assets.bank);
invalidAttack.writeFloatLE(NaN, 20);
assert.throws(() => new Core({ ...assets, bank: invalidAttack }, 48000));
assert.equal(assets.bank.readUInt32LE(12),398);
assert.ok(assets.bank.byteLength < 8 * 1024 * 1024);

const rate = 48000;
const core = new Core(assets, rate);
const dsp = core.dsp;
const note = (pitch = 60) => ({ pitch, start: 0, duration: 2, velocity: 96 });
const track = (voice = "piano", pitch = 60, settings = {}) =>
  ({ ...makeTrack(voice), reverb: 0, notes: [note(pitch)], ...settings });
const score = (...tracks) => ({ bars: 1, bpm: 120, tracks });
const play = (...tracks) => core.play(pack(score(...tracks), rate), 0, false);
const power = samples => samples.reduce((sum, x) => sum + x * x, 0);
const peak = samples => samples.reduce((value, x) => Math.max(value, Math.abs(x)), 0);

function sample(frames, size = BLOCK) {
  const left = new Float32Array(frames), right = new Float32Array(frames);
  for (let i = 0; i < frames; i += size) {
    const n = Math.min(frames - i, size);
    assert.equal(dsp.render(n), 1);
    left.set(core.left.subarray(0, n), i);
    right.set(core.right.subarray(0, n), i);
  }
  return [left, right];
}

assert.equal(dsp.render(128), 0);
assert.equal(dsp.render(BLOCK + 1), 0);
const identities = new Set();
for (const voice of VOICES) {
  const keys = voice === "drums" ? DRUMS : [voice === "bass" ? 40 : 60];
  for (const pitch of keys) {
    play(track(voice, pitch));
    const [left, right] = sample(24000);
    assert.deepEqual(left, right);
    assert.ok(peak(left) > .015 && peak(left) < .96, voice + "/" + pitch);
    identities.add(power(left));
  }
}
assert.equal(identities.size, VOICES.length - 1 + DRUMS.length);
for (const voice of VOICES) {
  if (voice === "drums") continue;
  const [,lo,hi] = instruments[voice];
  for (const pitch of [lo,Math.round((lo+hi)/2),hi]) {
    play(track(voice,pitch));
    const [left] = sample(48000);
    assert.ok(peak(left)<.96 && power(left)/left.length>.00001,voice+"/"+pitch);
  }
}
play(track("erhu",67,{notes:[{...note(67),duration:4}]}));
const bowed = sample(96000)[0];
assert.ok(peak(bowed.subarray(85000))>.01,"erhu holds the bow");

// Mute takes precedence over solo. Other lanes do not leak into the dry pan.
const guitar = track("guitar", 60, { pan: -1, solo: true });
play(track(), guitar);
const [solo, silent] = sample(8000);
assert.equal(peak(silent), 0);
play(guitar);
assert.deepEqual(sample(8000)[0], solo);
play(track(), { ...guitar, mute: true });
assert.equal(peak(sample(8000)[0]), 0);
play({ ...guitar, volume: guitar.volume / 2 });
const quiet = sample(8000)[0];
assert.ok(Math.abs(power(solo) / power(quiet) - 4) < .001);
play({ ...guitar, drive: .8 });
assert.ok(Math.abs(power(sample(8000)[0]) - power(solo)) > .1);
play({ ...guitar, notes: [{ ...note(), velocity: 32 }] });
assert.ok(power(sample(8000)[0]) < power(solo) * .2);
play({ ...guitar, reverb: 1 });
const [wet, reflected] = sample(80000);
assert.ok(peak(reflected) > .01);
assert.ok(peak(wet.subarray(60000)) > .0001, "room tail after note release");

// An update to the mixer must ramp smoothly and leave the playhead in place.
play(track("strings"));
const before = sample(5000)[0];
const muted = track("strings", 60, { mute: true });
core.update(pack(score(muted), rate), false);
assert.equal(dsp.frame(), 5000);
const after = sample(5000)[0];
assert.ok(Math.abs(before.at(-1) - after[0]) < .04);
assert.ok(peak(after.subarray(4500)) < .0001);
core.update(pack(score(track("strings")), rate), false);
assert.ok(peak(sample(5000)[0]) > .01);
core.update(pack({ ...score(track("strings")), bpm: 60 }, rate), false);
assert.equal(dsp.frame(), 30000);

play(track("strings"));
sample(2048);
const beforeFader = core.dsp.frame();
core.fader(0, [0,0,0,0]);
assert.equal(core.dsp.frame(), beforeFader);
assert.ok(peak(sample(16000)[0].subarray(14000)) < .001);
core.fader(0, [.8,0,0,0]);
assert.ok(peak(sample(6000)[0]) > .01);
const mutedSequence = pack(score(muted), rate);
core.play(mutedSequence, 0, true);
assert.equal(peak(sample(5000)[0]), 0);
core.update(pack(score(track("strings")), rate), true);
assert.ok(peak(sample(5000)[0]) > .01, "unmute into an already held note");
core.play(mutedSequence, 1.5, true);
dsp.metronome(1);
assert.equal(peak(sample(11000)[0]), 0, "enabling a click midway must wait until the next beat");
assert.ok(peak(sample(2000)[0]) > .05);
dsp.metronome(0);
core.play(mutedSequence, 3.99, true);
sample(480);
assert.equal(dsp.frame(), 240);
dsp.loop(0);
sample(rate * 3.5 - 240);
assert.equal(dsp.running(), 0);
dsp.stop();
assert.equal(dsp.render(128), 0);
dsp.key_down(4, 5, 60, 98, .8, 0, 0, 0);
dsp.key_up(4);
assert.ok(peak(sample(6000)[0]) > .01, "fast tap");
assert.equal(peak(sample(24000)[0].subarray(18000)), 0);
dsp.key_down(5, 5, 60, 98, .8, 0, 0, 0);
dsp.key_down(6, 5, 60, 98, .8, 0, 0, 0);
dsp.key_up(5);
assert.ok(peak(sample(60000)[0].subarray(54000)) > .01, "second finger on same key");
dsp.key_up(6);
assert.equal(peak(sample(24000)[0].subarray(18000)), 0);
dsp.audition(2, 72, 88, .72, 0, .3, 0);
assert.ok(peak(sample(8000)[1]) > .05);
assert.equal(dsp.running(), 0);

// Browser (128 frames) and export (2048 frames) must agree at the same rate.
for (const name of ["canon", "rock", "duet"]) {
  const packed = pack(demo(name), rate);
  core.play(packed, 0, false);
  const realtime = sample(rate * 2, 128);
  core.play(packed, 0, false);
  const offline = sample(rate * 2);
  assert.deepEqual(realtime, offline);
  assert.ok(peak(offline[0]) > .08);
}
for (const hz of [8000, 44100, 96000, 192000]) {
  const variant = new Core(assets, hz);
  variant.play(pack(score(track()), hz), 1, false);
  assert.equal(variant.dsp.frame(), hz / 2);
  variant.dsp.render(BLOCK);
  assert.ok(peak(variant.left) > .005);
}

const burst = Array.from({ length: MAX_NOTES }, (_, i) => ({ ...note(48 + i % 36), velocity: 127 }));
const full = score(track("strings", 60, { notes: burst }));
while (full.tracks.length < MAX_TRACKS) full.tracks.push(track("piano"));
assert.throws(() => pack(full, rate));
full.tracks[0].notes.length -= MAX_TRACKS - 1;
core.play(pack(full, rate), 0, false);
const [limited] = sample(8192);
assert.ok(peak(limited) > .1 && peak(limited) <= .96);
assert.throws(() => pack({ ...full, bars: 65 }, rate));
assert.throws(() => pack(score(track("piano", 128)), rate));
assert.throws(() => pack(score(track("piano", 60, { pan: NaN })), rate));
assert.throws(() => pack(score(track("unknown")), rate));
console.log("PASS WASM bank, 40 voices, eleven drums, mix, effects, transport, sample rates, block parity and bounds");

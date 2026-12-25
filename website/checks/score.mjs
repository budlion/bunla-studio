// Run with Node 22.12+ using node --test checks/score.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DRUMS, MAX_BYTES, MAX_NOTES, MAX_TRACKS, ScoreError, VOICES, describe, fromJSON,
  fromMidi, makeTrack, toMidi, toNative, validate
} from "../studio/score.js";
import { PATTERNS, fromPattern, parsePattern, patternVoice, toPattern } from "../studio/pattern.js";
import { instruments } from "../studio/engine/instruments.js";
import { demo } from "../studio/presets.js";

test("Practice assigns strings and piano ranges and paginates dense bars", async () => {
  await import("../../Tests/score-follow.cjs");
});

function rejects(code, action) {
  assert.throws(action, e => e instanceof ScoreError && e.code === code && describe(e,"zh") !== describe(e,"en"));
}
const note = (pitch=60,start=0,duration=.25,velocity=96) => ({pitch,start,duration,velocity});
const single = (notes = [note()],voice = "piano") => ({
  ...demo("blank"), tracks:[{...makeTrack(voice),notes}]
});
const total = score => score.tracks.reduce((n,t) => n+t.notes.length,0);
const decoded = value => fromJSON(JSON.stringify(value));

function compareMusic(a,b,tolerance) {
  assert.equal(a.bars,b.bars);
  assert.equal(a.bpm,b.bpm);
  assert.deepEqual(a.tempoMap,b.tempoMap);
  assert.deepEqual(a.tempoEnds,b.tempoEnds);
  assert.equal(a.tracks.length,b.tracks.length);
  for (const [i,t] of a.tracks.entries()) {
    const notes = b.tracks[i].notes;
    assert.equal(t.notes.length,notes.length);
    for (const [j,n] of t.notes.entries()) {
      assert.equal(n.pitch,notes[j].pitch);
      assert.equal(n.velocity,notes[j].velocity);
      assert.ok(Math.abs(n.start-notes[j].start) < tolerance);
      assert.ok(Math.abs(n.duration-notes[j].duration) < tolerance);
    }
  }
}

for (const id of ["canon","rock","duet","blank","parallel","scenes"]) {
  test("Fresh "+id+" demo and export round trips",() => {
    const score = demo(id);
    assert.deepEqual(validate(score),score);
    assert.deepEqual(decoded(score),{score,warnings:[]});
    const native = toNative(score);
    assert.equal(native.version,3);
    assert.equal(new Set(native.parts.flatMap(p => p.notes.map(n => n.id))).size,total(score));
    assert.deepEqual(decoded(native),{score,warnings:[]});
    const smf = fromMidi(toMidi(score));
    assert.deepEqual(smf.warnings,[]);
    assert.equal(smf.score.rooms,undefined);
    assert.ok(smf.score.tracks.every(t=>t.rigCues===undefined));
    compareMusic(score,smf.score,1/3840+1e-6);
    assert.equal(smf.score.title,score.title);
    assert.deepEqual(smf.score.tracks.map(t => t.voice),score.tracks.map(t => t.voice));
    if (id !== "blank") compareMusic(score,fromPattern(toPattern(score)).score,1e-7);
    else rejects("patternExport",() => toPattern(score));
    score.tracks[0].notes.push(note());
    assert.notEqual(total(score),total(demo(id)));
  });
}

test("The first four beats ask a question, the last beat leaves space",() => {
  const duet = demo("duet");
  assert.deepEqual(duet.tracks[0].notes.slice(0,4).map(n => n.pitch),[60,64,65,67]);
  assert.deepEqual(duet.tracks[1].notes.slice(0,3).map(n => n.pitch),[67,64,62]);
  assert.ok(duet.tracks.every(t => t.notes.every(n => n.start+n.duration<=7 || n.start>=8)));
  assert.deepEqual(demo("canon").tracks.map(t => t.voice),["piano","guzheng","strings","bass","guitar"]);
  assert.equal(total(demo("blank")),0);
});

for (const [title,bars,parts] of [["Classical",57,5],["Jiangyue",37,17],["Twin",37,17],["Pipa",8,3]]) {
  test("Native site score • "+title,() => {
    const data = readFileSync(new URL("../../Examples/Canon-"+title+".json",import.meta.url),"utf8");
    const {score,warnings} = fromJSON(data);
    assert.equal(warnings.includes("substitute"),title==="Jiangyue" || title==="Twin");
    if (title==="Classical") assert.deepEqual(score.tracks.map(t=>t.voice),
      ["violin","violin","violin","cello","harpsichord"]);
    if (title==="Pipa") assert.deepEqual(score.tracks.map(t=>t.voice),["piano","cello","pipa"]);
    if (bars > 8) assert.ok(!warnings.includes("timing") && warnings.includes("effects"));
    assert.equal(score.bars,bars);
    assert.equal(score.tracks.length,parts);
    assert.equal(total(score),JSON.parse(data).parts.reduce((n,t) => n+t.notes.length,0));
    const round = decoded(toNative(score)).score;
    compareMusic(score,round,1e-7);
    if (title==="Twin") {
      const cues = parts => parts.flatMap(p=>p.rigCues??[]);
      assert.deepEqual(cues(score.tracks).map(c=>c.beat),[32,80,96,112,128,112]);
      assert.deepEqual(cues(round.tracks),cues(score.tracks));
    }
    const midi = fromMidi(toMidi(score)).score;
    assert.equal(total(midi),total(score));
    assert.equal(midi.tracks.length,parts);
    assert.equal(midi.bars,bars);
  });
}

test("Bounds for titles, voices, time, pitch and the mixer",() => {
  const base = single();
  for (const [key,val,code] of [
    ["bpm",39,"tempo"],["bpm",221,"tempo"],["bars",0,"bars"],["bars",65,"bars"],["bars",1.5,"bars"],
    ["title","","title"],["title","x".repeat(129),"title"],["title","\ud800","title"],
    ["tracks",[],"tracks"],["tracks",Array(MAX_TRACKS+1),"tracks"]
  ]) rejects(code,() => validate({...base,[key]:val}));
  rejects("voice",() => makeTrack("__proto__"));
  for (const [key,val] of [["volume",2],["pan",NaN],["drive",-.1],["reverb",1.2],["mute",0],["solo","true"]])
    rejects("mixer",() => validate({...base,tracks:[{...makeTrack(),[key]:val}]}));
  for (const invalid of [note(-1),note(128),note(60.1),note(60,-.25),note(60,15,2),note(60,0,1/3841),
    note(60,0,1,0),note(60,0,1,128),note(Infinity),null])
    rejects("note",() => validate(single([invalid])));
  assert.deepEqual(validate(single([note(0,0,1/3840,1),note(127,15,1,127)])).tracks[0].notes,
    [note(0,0,1/3840,1),note(127,15,1,127)]);
  rejects("notes",() => validate(single(Array(MAX_NOTES+1))));
  rejects("format",() => fromJSON("{not JSON}"));
  rejects("size",() => fromJSON("🎵".repeat(MAX_BYTES/4+1)));
  assert.equal(fromJSON("\ufeff"+JSON.stringify(base)).score.title,base.title);
  assert.deepEqual(decoded({...base,extra:"ignored"}).score,base);
});

test("Native import warns about audio, out-of-range tempo, effects and non-kit sounds",() => {
  const native = toNative(demo("rock"));
  native.parts[0].instrument = 39; // Jazz guitar still uses the basic guitar.
  native.parts[1].sample = "recording";
  native.impulses[0] = "AQ=="; // Impulse responses stay native.
  native.bars[1].endBPM = 235;
  const result = decoded(native);
  assert.equal(result.score.tempoEnds[1],220);
  assert.deepEqual(result.warnings.sort(),["audio","effects","substitute","timing"]);
  native.parts[2].notes[0].pitch = 11;
  rejects("note",() => decoded(native));
  const audio = toNative(demo("blank"));
  audio.parts[0].instrument = 4;
  rejects("noNotes",() => decoded(audio));
  for (const broken of [null,{...audio,bars:[null]},{...audio,impulses:{some:2}},{...audio,parts:[null]}])
    rejects("format",() => decoded(broken));
});

test("Native exports respect the playable register, kit and drive",() => {
  for (const [voice,lo,hi] of [["piano",21,108],["epiano",21,108],["bass",28,67],
    ["guitar",40,88],["guzheng",38,86],["strings",36,96]]) {
    const score = single([note(lo),note(hi)],voice);
    assert.deepEqual(decoded(toNative(score)).score,score);
    rejects("register",() => toNative(single([note(20)],voice)));
    rejects("register",() => toNative(single([note(109)],voice)));
    rejects("register",() => toPattern(single([note(20)],voice)));
    if (lo > 21) {
      const warnings = [];
      assert.equal(toNative(single([note(lo-1)],voice),warnings).parts[0].instrument,0);
      assert.deepEqual(warnings,["substitute"]);
    }
  }
  const warnings = [];
  assert.equal(toNative(single([note(35)],"drums"),warnings).parts[0].notes[0].pitch,0);
  assert.deepEqual(warnings,["percussion"]);
  rejects("percussionExport",() => toPattern(single([note(35)],"drums")));
  const score = single();
  score.tracks[0].drive = .41;
  toNative(score,warnings);
  assert.ok(warnings.includes("effects"));
  assert.deepEqual(decoded(toNative(single(DRUMS.map(p=>note(p)),"drums"))).score,
    validate(single(DRUMS.map(p=>note(p)),"drums")));
});

// Build type 0 fixtures independently of the writer.
function smf(events, format=0, division=96) {
  const data = [...events,0,255,47,0];
  return Uint8Array.of(77,84,104,100,0,0,0,6,0,format,0,1,division>>8,division&255,
    77,84,114,107,0,0,0,data.length,...data);
}

test("SMF type 0 running status, polyphony, repeated keys, channel 10 and zero velocity",() => {
  const {score,warnings} = fromMidi(smf([
    0,192,4, 0,144,60,108, 0,64,96, 24,60,72, 24,60,0, 24,60,0, 24,64,0,
    0,153,36,111, 24,137,36,0
  ]));
  assert.deepEqual(warnings,[]);
  assert.equal(score.tracks[0].voice,"epiano");
  assert.equal(score.tracks[1].voice,"drums");
  assert.deepEqual(score.tracks[0].notes,[note(60,0,.5,108),note(64,0,1),note(60,.25,.5,72)]);
  assert.deepEqual(score.tracks[1].notes,[note(36,1,.25,111)]);
});

test("SMF changes and missing releases are reported",() => {
  const {score,warnings} = fromMidi(smf([
    0,255,81,3,7,161,32, 0,255,88,4,3,2,24,8, 0,144,60,70,
    96,255,81,3,9,39,192, 0,176,64,127
  ]));
  assert.equal(score.bpm,120);
  assert.deepEqual(score.tracks[0].notes,[note(60,0,1,70)]);
  assert.deepEqual(warnings.sort(),["midiControls","release","timing"]);
});

test("SMF supports 24 parts, UTF-8 names, 64 bars and 16,384 notes",() => {
  const score = {title:"Étude 𝄞",bars:64,bpm:220,tracks:Array.from({length:MAX_TRACKS},(_,i) => ({
    ...makeTrack(VOICES[i%VOICES.length]),name:"Part "+i+" 🐰",pan:i%2 ? -1 : 1
  }))};
  score.tracks[0].notes = Array.from({length:MAX_NOTES},(_,i) => note(60,i/64,1/64));
  const round = fromMidi(toMidi(score)).score;
  assert.equal(round.title,score.title);
  compareMusic(score,round,1e-7);
  assert.deepEqual(round.tracks.map(t => [t.name,t.pan]),score.tracks.map(t => [t.name,t.pan]));
});

test("SMF rejects broken lengths, VLQs, unsupported formats and excess input",() => {
  const bytes = smf([0,144,60,96,96,128,60,0]);
  for (let i=0; i<bytes.length; i++) rejects("midi",() => fromMidi(bytes.subarray(0,i)));
  for (const invalid of [smf([0,60,70]),smf([0,144,60,255]),smf([0,255,81,3,0,0,0]),
    smf([0,240,127]),smf([128,128,128,128,1]),smf([],2),smf([],0,0x8018)])
    rejects("midi",() => fromMidi(invalid));
  rejects("noNotes",() => fromMidi(smf([])));
  rejects("bars",() => fromMidi(smf([129,128,0,144,60,100],0,32)));
  rejects("size",() => fromMidi(new Uint8Array(MAX_BYTES+1)));
});

test("Strudel editor handles rests, alternation, chords, subdivisions and kit layers",() => {
  assert.deepEqual(parsePattern(PATTERNS.melody,1).map(n => n.pitch),[62,66,69,71]);
  assert.deepEqual(parsePattern(PATTERNS.chords,2).map(n => n.pitch),[62,66,69,57,61,64]);
  assert.equal(parsePattern(PATTERNS.drums,4).length,48);
  assert.equal(patternVoice(PATTERNS.drums,2),"drums");
  assert.equal(patternVoice(PATTERNS.melody,2),null);
  const whole = 'setcpm(25); stack(note("c4 _ d4 ~").s("guitar"), s("bd sd"))';
  rejects("stack",() => parsePattern(whole,4));
  const {score} = fromPattern(whole);
  assert.equal(score.bpm,100);
  assert.deepEqual(score.tracks.map(t => t.voice),["guitar","drums"]);
  assert.equal(score.tracks[0].notes[0].duration,2);
  assert.ok(toPattern(demo("canon")).includes('gm_viola'));
  assert.deepEqual(parsePattern('note("ab3*2 f#4")',1).map(n=>n.pitch),[56,56,66]);
});

test("Strudel is a bounded data reader, including hostile text",() => {
  for (const source of [
    'note("c4"); globalThis.__bunlaTouched=true', 'fetch("https://example.com/")', 'note("c4").constructor("x")',
    'note("~")', 'note("128")', 'note("c4*65")', 'note("c4*64").fast(64)',
    'note("'+"[".repeat(13)+'c4'+"]".repeat(13)+'")', 'note("c4").late(0.25)', 's("boom")',
    "//"+"x".repeat(256*1024), 'note("x")', null
  ]) rejects("pattern",() => parsePattern(source,4));
  assert.equal(globalThis.__bunlaTouched,undefined);
  rejects("patternExport",() => toPattern(single(Array(2049).fill(note()))));
  rejects("tempo",() => fromPattern('setcpm(65); note(60)'));
  const code = 'note("d4")\n.bad(4)';
  assert.throws(() => parsePattern(code,1), error => describe(error,"zh").includes("第 2 行"));
});

test("All 40 catalog voices retain identity in web, native and MIDI projects", () => {
  assert.equal(VOICES.length,40);
  for (const voice of VOICES) {
    const [id,lo,hi,program] = instruments[voice];
    const score = single(voice==="drums"?[note(38)]:[note(lo),note(hi,1)],voice);
    score.tracks[0].name = "Theme";
    assert.deepEqual(decoded(score),{score,warnings:[]});
    const warnings = [];
    const native = toNative(score,warnings);
    assert.equal(native.parts[0].instrument,id);
    assert.deepEqual(warnings,[]);
    assert.deepEqual(decoded(native),{score,warnings:[]});
    const midi = fromMidi(toMidi(score));
    assert.equal(midi.score.tracks[0].voice,voice,voice+" · GM "+program);
    assert.equal(midi.score.tracks[0].name,"Theme");
    assert.deepEqual(midi.warnings,[]);
    const pattern = fromPattern(toPattern(score,warnings));
    compareMusic(score,pattern.score,1e-7);
    if (!warnings.includes("substitute")) assert.equal(pattern.score.tracks[0].voice,voice);
  }
  assert.equal(patternVoice('note("d4 f4").s("erhu")',2),"erhu");
  assert.equal(patternVoice('note("d4 f4").s("gm_accordion")',2),"accordion");
  assert.equal(patternVoice('note("d4 f4")',2),null);
});

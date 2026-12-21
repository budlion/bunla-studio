import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {fromJSON,fromMidi,makeTrack,toMidi,toNative,trimScenes,validate} from "../studio/score.js";

const project = () => ({title:"Tempo study",bars:4,bpm:120,tracks:[makeTrack()]});
const decode = input => fromJSON(JSON.stringify(input));
const reject = (input,code) => assert.throws(()=>validate(input),error=>error.code===code);

test("The tempo map is optional, bounded and independent of the source",()=>{
  const score = project();
  assert.deepEqual(validate(score),score);
  const tempoMap = [120,40,180.25,220];
  const result = validate({...score,tempoMap});
  assert.deepEqual(result.tempoMap,tempoMap);
  assert.notEqual(result.tempoMap,tempoMap);
  assert.deepEqual(decode(toNative(result)),{score:result,warnings:[]});
  for (const malformed of [null,{},[],[120,100],[120,90,80,70,60],[121,80,90,100],[120,80,,100],
    ...[0,39.99,220.1,NaN,Infinity,"90",null].map(value=>[120,80,value,100])]) {
    reject({...score,tempoMap:malformed},"tempo");
  }
});

const sortedNotes = notes => notes.map(({id,...n})=>n).sort((a,b)=>a.start-b.start || a.pitch-b.pitch);
// MIDI releases identify the key but not an individual overlapping attack.
// Compare every on/off event independently at the writer's tick resolution.
function midiEvents(track) {
  return track.notes.flatMap(({pitch,start,velocity,duration})=>[
    [pitch,Math.round(start*3840),velocity],[pitch,Math.round((start+duration)*3840),0]
  ]).sort((a,b)=>a[1]-b[1] || a[0]-b[0] || a[2]-b[2]);
}

for (const [name,count] of [["Classical",2894],["Jiangyue",2211],["Twin",2822]]) {
  test("Full Canon in D · "+name+" retains the native score and mix",()=>{
    const text = readFileSync(new URL("../../Examples/Canon-"+name+".json",import.meta.url),"utf8");
    const original = JSON.parse(text);
    const {score,warnings} = fromJSON(text);
    assert.ok(!warnings.includes("timing"));
    assert.deepEqual(score.tempoMap,original.bars.map(b=>b.bpm));
    assert.deepEqual(score.tempoEnds,original.bars.map(b=>b.endBPM));
    assert.deepEqual(decode(score),{score,warnings:[]});
    const native = toNative(decode(score).score);
    assert.deepEqual(native.bars,original.bars);
    assert.deepEqual(native.master,original.master);
    assert.deepEqual(native.halls,original.halls);
    assert.deepEqual(native.rooms,original.rooms);
    assert.equal(native.parts.length,original.parts.length);
    assert.equal(native.parts.reduce((n,p)=>n+p.notes.length,0),count);
    for (const [i,{id,notes,...part}] of original.parts.entries()) {
      const {id:newID,notes:newNotes,webRig,...mix} = native.parts[i];
      assert.notEqual(id,newID);
      assert.deepEqual(mix,part);
      assert.deepEqual(sortedNotes(newNotes),sortedNotes(notes));
    }
    assert.deepEqual(decode(native).score,score);
    const midi = fromMidi(toMidi(score));
    assert.deepEqual(midi.warnings,[]);
    assert.deepEqual(midi.score.tempoMap,score.tempoMap);
    assert.deepEqual(midi.score.tempoEnds,score.tempoEnds);
    assert.deepEqual(midi.score.tracks.map(t=>t.voice),score.tracks.map(t=>t.voice));
    assert.deepEqual(midi.score.tracks.map(midiEvents),score.tracks.map(midiEvents));
  });
}

test("Ramps require a complete map, while marks and note expression stay bounded",()=>{
  const tempoMap=[120,110,90,100],tempoEnds=[130,110,90,80];
  const score={...project(),tempoMap,tempoEnds,
    barMarks:[{bar:0,label:"Entry",keySignature:{fifths:2,mode:"major"}},{bar:3,label:"Coda"}]};
  const note={pitch:60,start:0,duration:1,velocity:80,bend:1,style:"slide",lag:.2};
  score.tracks[0].notes=[note];
  assert.deepEqual(decode(toNative(score)).score,score);
  for (const malformed of [[],null,[130,110,90],[130,110,90,NaN],[130,110,90,221]]) {
    reject({...score,tempoEnds:malformed},"tempo");
  }
  reject({...score,tempoMap:undefined},"tempo");
  for (const patch of [{lag:-1},{lag:.31},{bend:25},{style:"unknown"}]) {
    reject({...score,tracks:[{...makeTrack(),notes:[{...note,...patch}]}]},"note");
  }
  for (const patch of [{bar:4},{bar:.5},{label:"x".repeat(1025)},{keySignature:{fifths:8,mode:"major"}}]) {
    reject({...score,barMarks:[{...score.barMarks[0],...patch}]},"format");
  }
  reject({...score,barMarks:score.barMarks.toReversed()},"format");
  trimScenes(score,12);
  assert.deepEqual(score.barMarks.map(m=>m.label),["Entry"]);
});

test("A changed voice or register replaces the original instrument without shifting a note",()=>{
  const score=project();
  const part=score.tracks[0]={...makeTrack("flute"),nativeInstrument:93,
    notes:[{pitch:55,start:0,duration:.5,velocity:96}]};
  assert.equal(toNative(score).parts[0].instrument,93);
  part.notes[0].pitch=96;
  const warnings=[];
  const fallback=toNative(score,warnings).parts[0];
  assert.equal(fallback.instrument,13);
  assert.equal(fallback.notes[0].pitch,96);
  assert.deepEqual(warnings,["substitute"]);
  part.voice="piano";
  assert.equal(validate(score).tracks[0].nativeInstrument,undefined);
  assert.equal(toNative(score).parts[0].instrument,0);
  part.nativeInstrument=4;
  reject(score,"voice");
});

test("MIDI keeps trailing silence, tempo steps and consecutive ramps",()=>{
  const score={...project(),tempoMap:[120,120,180.25,110],tempoEnds:[120,180.25,60,40]};
  const result=fromMidi(toMidi(score));
  assert.deepEqual(result.warnings,[]);
  assert.equal(result.score.bars,4);
  assert.deepEqual(result.score.tempoMap,score.tempoMap);
  assert.deepEqual(result.score.tempoEnds,score.tempoEnds);
});

test("A steep ramp survives rounding to whole microseconds per beat",()=>{
  const score={...project(),bars:1,bpm:210.22137,tempoMap:[210.22137],tempoEnds:[46.34684]};
  const result=fromMidi(toMidi(score));
  assert.deepEqual(result.warnings,[]);
  for (const field of ["tempoMap","tempoEnds"]) {
    assert.ok(Math.abs(score[field][0]-result.score[field][0])<.001);
  }
});

// Independent type 0 fixture, 24 ticks per beat. A program creates a silent part.
function midiTiming(events) {
  const track=[0,192,0,...events,0,255,47,0];
  return fromMidi(Uint8Array.of(77,84,104,100,0,0,0,6,0,0,0,1,0,24,
    77,84,114,107,0,0,0,track.length,...track));
}
test("MIDI uses 120 BPM until the first event, then carries the latest rate into each bar",()=>{
  const at100=[255,81,3,9,39,192],at60=[255,81,3,15,66,64];
  const exact=midiTiming([96,...at100,96,...at60,96,192,0]);
  assert.deepEqual(exact.warnings,[]);
  assert.deepEqual(exact.score.tempoMap,[120,100,60]);
  const partial=midiTiming([48,...at100,48,192,0,96,192,0]);
  assert.deepEqual(partial.warnings,["timing"]);
  assert.deepEqual(partial.score.tempoMap,[120,100]);
});

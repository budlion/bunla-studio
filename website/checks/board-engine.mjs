// SPDX-License-Identifier: Apache-2.0
// Run with node checks/board-engine.mjs. No output device or files are opened for writing.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Core, BLOCK} from "../studio/engine/core.js";
import {Engine, pack} from "../studio/engine/engine.js";
import {validate, makeTrack, webDocument, fromJSON, toNative} from "../studio/score.js";
import {Library} from "../studio/library.js";

const board=globalThis.BunlaBoard;
const asset=name=>readFileSync(new URL("../studio/engine/"+name,import.meta.url));
const assets={wasm:new WebAssembly.Module(asset("engine.wasm")),bank:asset("bank.bin")};
const preset=(...kinds)=>{
  const result=board.blank("Studio · 练习室");
  for (const key of kinds) result.graph=board.insert(result.graph,key);
  return result;
};
const note={start:0,duration:3,pitch:57,velocity:88};
const track={...makeTrack("guitar"),reverb:0,notes:[note]};
const song=(board,other={})=>({title:"Board",bars:1,bpm:120,tracks:[{...track,...other,board}]});
const rig=preset("overdrive","amp","blend","reverb");
rig.graph.nodes[0].x=150;
rig.graph.nodes[1].y=85;
rig.graph.nodes.find(n=>n.kind==="blend").values=[.35];
rig.graph.nodes.reverse(); // storage order must never choose the direction of a cable
const example=song(rig);
const decode=value=>fromJSON(JSON.stringify(value)).score;
assert.deepEqual(decode(webDocument(example)),example);
assert.deepEqual(decode(toNative(example)),example);
assert.equal(toNative(example).version,4);
const legacy=validate(song());
assert.equal(webDocument(legacy),legacy);
assert.equal(toNative(legacy).version,3);
assert.deepEqual(decode(toNative(legacy)),legacy);
assert.throws(()=>decode({...toNative(example),version:3}));
assert.throws(()=>decode({...toNative(legacy),version:4}));
assert.throws(()=>decode({...webDocument(example),version:5}));
const missing=toNative(legacy);
missing.parts[0].board=null;
assert.deepEqual(decode(missing),legacy);
const recording=toNative(example);
recording.parts[0].instrument=4;
recording.parts.push(...missing.parts);
assert.throws(()=>decode(recording),e=>e.code==="audioBoard");
const clone=validate(example);
clone.tracks[0].board.graph.nodes[0].values[0]=0;
assert.notDeepEqual(clone,example);
const limit=song(preset(...Array(16).fill("delay")));
limit.tracks=Array.from({length:4},()=>structuredClone(limit.tracks[0]));
assert.deepEqual(validate(limit),limit);
assert.throws(()=>validate({...limit,tracks:[...limit.tracks,...song(preset("reverb")).tracks]}));
for (const damage of [
  p=>p.version++,
  p=>p.graph.nodes[0].a=p.graph.output,
  p=>p.graph.nodes[1].b=999,
  p=>p.graph.nodes[1].values=[NaN],
  p=>p.graph.nodes[0].kind="future",
  p=>p.graph.nodes.push(...Array(16).fill(p.graph.nodes[0]))
]) {
  const bad=structuredClone(rig);
  damage(bad);
  assert.throws(()=>validate(song(bad)),e=>e.code==="board");
  assert.throws(()=>pack(song(bad),48000));
}
// Check the representation handed to the browser storage boundary.
const db=new Library(), snapshots=[];
db.run=async (_,fn)=>fn({add:r=>snapshots.push(r),getAll:()=>snapshots});
await db.keep(example);
assert.equal(snapshots[0].score.version,4);
const future={id:"newer",snapshot:true,score:{...webDocument(example),version:5}};
snapshots.push(future);
assert.deepEqual((await db.versions()).map(v=>v.score),[example]);
// Loading an unsupported draft must not let an autosaved example overwrite it.
globalThis.indexedDB={open(){
  const request={result:{}};
  queueMicrotask(()=>request.onsuccess());
  return request;
}};
const library=new Library();
let draft=future;
library.run=async (mode,fn)=>{
  if(mode==="readonly") return draft;
  const request={result:draft};
  fn({get:()=>request,put:r=>{draft=r}},reason=>{throw Error(reason)});
  request.onsuccess();
};
await assert.rejects(library.open(),e=>e.code==="board");
await assert.rejects(library.write(legacy),/conflict/);
assert.equal(draft,future);
draft=snapshots[0];
assert.deepEqual(await library.open(),example);
await library.write(legacy);
assert.equal(draft.score.version,undefined);
await library.write(example);
assert.deepEqual(draft.score,webDocument(example));
delete globalThis.indexedDB;
console.log("PASS portable preset, independent snapshots, v3/v4 exchange, malformed and oversized boards");

function read(core,frames,block=BLOCK) {
  const result=new Float32Array(frames);
  for(let i=0;i<frames;i+=block) {
    const n=Math.min(block,frames-i);
    assert.equal(core.dsp.render(n),1);
    result.set(core.left.subarray(0,n),i);
    assert.ok(core.right.subarray(0,n).every(Number.isFinite));
  }
  assert.ok(result.every(Number.isFinite));
  return result;
}
const power=data=>data.reduce((sum,x)=>sum+x*x,0);
for (const rate of [44100,48000]) {
  const core=new Core(assets,rate), heap=core.dsp.memory.buffer;
  const render=(score,block=BLOCK,frames=16384)=>{
    core.play(pack(score,rate),0,false);
    return read(core,frames,block);
  };
  const dry=render(song());
  assert.ok(power(dry)>.01);
  for(const kind of Object.keys(board.catalog)) {
    if(kind==="blend") continue;
    const p=preset(kind), n=p.graph.nodes[0];
    if(kind==="eq") n.values=[-9,4,2];
    if(kind==="compressor") n.values=[-48,4,3,200];
    if(kind==="gate") n.values=[1,.1,.1];
    const signal=render(song(p));
    assert.notDeepEqual(signal,dry,kind+" active");
    assert.deepEqual(signal,render(song(p),128),kind+" playback/export");
    n.bypassed=true;
    assert.deepEqual(render(song(p)),dry,kind+" bypass");
  }
  // A muted B provides an analytical result at each ratio, including unity at 0.
  const p=preset("blend");
  const [branch,blend]=p.graph.nodes;
  branch.kind="amp";
  branch.values=[.2,.5,0];
  for(const ratio of [0,.35,1]){
    blend.values=[ratio];
    const data=render(song(p));
    assert.ok(data.every((v,i)=>Math.abs(v-dry[i]*(1-ratio))<1e-6));
  }
  blend.bypassed=true;
  assert.deepEqual(render(song(p)),dry);
  const hidden={drive:1,rig:{pedals:[],links:[]},rigCues:[{beat:.2,rig:{pedals:[],links:[]}}]};
  assert.deepEqual(render(song({...rig,bypass:true},hidden)),dry);
  assert.deepEqual(render(song(rig,hidden)),render(example));
  assert.equal(power(render(song(undefined,hidden))),0);
  assert.ok(heap.byteLength<70*1024*1024);
  assert.ok(power(render(limit))>0);
  assert.equal(heap,core.dsp.memory.buffer);
  console.log("PASS",rate,"Hz, all processors, 16 nodes, Blend 0/35/100%, bypass and legacy restoration");
}
for (const rate of [8000,96000,192000]) {
  const core=new Core(assets,rate);
  const rack=preset(...Array.from({length:16},(_,i)=>["delay","chorus","flanger","reverb"][i%4]));
  for(const n of rack.graph.nodes) n.values=[1,1,.25];
  core.play(pack(song(rack),rate),0,false);
  const series=read(core,rate);
  assert.ok(power(series)>0);
}
console.log("PASS bounded history, 8–192 kHz and maximum time controls");

// Exercise the actual monitor command path while a key is held.
let Processor;
const rate=48000;
globalThis.sampleRate=rate;
globalThis.registerProcessor=(_,ctor)=>Processor=ctor;
globalThis.AudioWorkletProcessor=class {port={postMessage:()=>{}}};
await import("../studio/engine/processor.js");
const processor=new Processor({processorOptions:assets});
const engine=new Engine();
engine.context={sampleRate:rate};
engine.connect=async()=>{};
engine.node={port:{postMessage:data=>processor.command(data)}};
const voice=example.tracks[0];
await engine.keyDown(1,voice.voice,note.pitch,note.velocity,voice,example,0);
const current=read(processor.core,16384,128);
const bounce=new Core(assets,rate);
bounce.play(pack(example,rate),0,false);
assert.deepEqual(current,read(bounce,current.length));
const silent=preset("amp");
silent.graph.nodes[0].values=[1,.5,0];
engine.mix(song(silent));
assert.equal(power(read(processor.core,1024)),0);
// From a zero-level amp to its dry input. The bypass should be fully dry
// after 5 ms, even if the host refreshes its mixer halfway through the ramp.
const dryPass=song({...silent,bypass:true});
bounce.play(pack(dryPass,rate),0,false);
read(bounce,current.length+1024);
const reference=read(bounce,512);
engine.mix(dryPass);
const onset=read(processor.core,128);
engine.mix(dryPass);
const fade=[...onset,...read(processor.core,384)];
assert.ok(power(reference)>.001);
assert.ok(fade.every((v,i)=>Math.abs(v-reference[i]*Math.min(1,(i+1)*200/rate))<1e-6));
engine.mix(song(silent));
assert.ok(power(read(processor.core,240))>0);
assert.equal(power(read(processor.core,128)),0);
engine.mix(example);
assert.ok(power(read(processor.core,2048))>0);
engine.keyUp(1);
engine.stop();
let exported;
globalThis.self={postMessage:message=>exported=message};
await import("../studio/engine/export.js");
self.onmessage({data:{assets,score:pack(example,rate),rate}});
assert.ok(exported.wav,exported.error);
const samples=new DataView(exported.wav);
for(let i=0;i<current.length;i++)
  assert.equal(samples.getInt16(44+i*4,true),Math.round(current[i]*32767)||0);
console.log("PASS live monitor, held-note edit, playback and WAV agree at the PCM16 boundary");

// SPDX-License-Identifier: Apache-2.0
// Test the shipped renderer, worklet commands and PCM16 worker without a device.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BLOCK, Core, MAX_CUES, MAX_TRACKS } from "../studio/engine/core.js";
import { Engine, mixPlan, pack } from "../studio/engine/engine.js";

const file=name=>readFileSync(new URL("../studio/engine/"+name,import.meta.url));
const assets={wasm:new WebAssembly.Module(file("engine.wasm")),bank:file("bank.bin")};
const rate=48000, beat=frame=>frame/(rate/2);
const core=new Core(assets,rate), memory=core.dsp.memory.buffer;
const note={start:0,duration:3,pitch:57,velocity:98};
const track={voice:"guitar",reverb:0,volume:.6,notes:[note]};
const song=(part={},extra={})=>({bpm:120,bars:1,tracks:[{...track,...part}],...extra});
const cue=(frame,rig)=>({beat:beat(frame),rig});
const direct={source:"electric"},cut={...direct,links:[]},nylon={source:"nylon"};
const hall={mix:.76,decay:.94,damping:.2,predelay:0},off={...hall,enabled:false};
const delay={id:"echo",kind:"delay",values:[.1,.6,.4]},echo={pedals:[delay]};
const peak=a=>a.reduce((p,x)=>Math.max(p,Math.abs(x)),0);
function frames(count,size=BLOCK,player=core) {
  const out=[new Float32Array(count),new Float32Array(count)];
  for(let i=0;i<count;i+=size) {
    const n=Math.min(size,count-i);
    assert.equal(player.dsp.render(n),1);
    out[0].set(player.left.subarray(0,n),i);
    out[1].set(player.right.subarray(0,n),i);
  }
  return out;
}
function render(score,count,size,at=0) {
  core.play(pack(score,rate),at,false);
  return frames(count,size);
}
const dry=render(song(),12000)[0];
const switches=song({rigCues:[cue(0,cut),cue(127,direct),cue(128,cut),cue(129,direct),
  cue(2048,cut),cue(4097,direct),cue(4097.02,cut),cue(4097.1,direct),cue(6209,{output:.25})]});
const expected=dry.slice();
expected.fill(0,0,127);
expected[128]=0;
expected.fill(0,2048,4097);
expected.set(render(song({rig:{output:.25}}),12000)[0].subarray(6209),6209);
for(const size of [1,127,128,839,BLOCK]) assert.deepEqual(render(switches,dry.length,size)[0],expected);
assert.deepEqual(render(song({rigCues:[cue(10,nylon)]}),dry.length)[0],dry);
const source=song({rigCues:[cue(127,nylon)]});
assert.deepEqual(render(source,4096,128,1),render(song(),4096,128,1));
for(const delta of [-.1,0,.1]) {
  const notes=[{...note,start:beat(127+delta)}];
  assert.deepEqual(render(song({notes,rigCues:[cue(127,nylon)]}),4096),
    render(song({notes,rig:delta<0?direct:nylon}),4096));
}
console.log("PASS exact boundaries, rounded ties, attack source and seek into a held guitar note");

const fx=song({rig:echo});
const moved=song({rig:echo,rigCues:[cue(4000,{pedals:[{...delay,id:"off",on:false},delay]})]});
assert.deepEqual(render(fx,16000),render(moved,16000),"reordered delay keeps its ring");
const changed=song({rig:echo,rigCues:[cue(4000,{pedals:[{...delay,id:"fresh"}]})]});
assert.notDeepEqual(render(fx,16000),render(changed,16000));
const rooms=[{beat:beat(4097),hall},{beat:beat(6501),hall:off},{beat:beat(8151),hall}];
const wet=song({pan:-1,reverb:1},{halls:[off,off],rooms});
const right=render(wet,16000,128)[1];
assert.equal(peak(right.subarray(0,4097+456)),0);
assert.ok(Math.abs(right[4097+456])>1e-7);
assert.deepEqual(right,render(wet,16000)[1]);
assert.ok(pack(wet,rate).tail>5*rate);
assert.deepEqual(render(wet,4096,128,1),render(song({pan:-1,reverb:1},{halls:[hall,off]}),4096,128,1));
const bOnly=song({pan:-1,sendB:1},{halls:[off,hall]});
assert.deepEqual(render({...bOnly,rooms},16000),render(bOnly,16000));
assert.deepEqual(render({...wet,halls:undefined,rooms:[{beat:0,hall}]},16000),
  render({...wet,halls:[hall,off],rooms:undefined},16000));
console.log("PASS pedal identity, room A reflection timing, independent B, seek and tail budget");

const loop=song({rigCues:[cue(2000,cut)]},{halls:[off,off],rooms:[{beat:1,hall}]});
core.play(pack(loop,rate),beat(96000-549),true);
const wrapped=frames(4096)[0];
assert.equal(peak(wrapped.subarray(0,549)),0);
assert.deepEqual(wrapped.subarray(549,2549),dry.subarray(0,2000));
assert.equal(peak(wrapped.subarray(2549)),0);
assert.equal(core.buses[25],0);
core.mix(mixPlan(song(),rate));
assert.ok(peak(frames(1000)[0])>.01);
core.update(pack(loop,rate),true);
assert.equal(peak(frames(1000)[0]),0);
assert.equal(core.dsp.frame(),5547);
core.play(pack(loop,rate),beat(95900),false);
frames(200);
core.dsp.loop(1);
assert.deepEqual(frames(1000)[0].subarray(1),dry.subarray(0,999));
console.log("PASS mid-block loop restores initial settings, live scene replacement preserves time");

let Processor;
globalThis.sampleRate=rate;
globalThis.registerProcessor=(_,ctor)=>Processor=ctor;
globalThis.AudioWorkletProcessor=class { port={postMessage:()=>{}}; };
await import("../studio/engine/processor.js");
const processor=new Processor({processorOptions:assets});
const engine=new Engine();
engine.context={sampleRate:rate};
engine.connect=async()=>{};
engine.node={port:{postMessage:msg=>processor.command(structuredClone(msg))}};
function quantum() {
  const out=[new Float32Array(128),new Float32Array(128)];
  processor.process([],[out]);
  return out;
}
const starting=engine.play(song());
engine.mix(song({rigCues:[cue(0,cut)]}));
await starting;
assert.equal(peak(quantum()[0]),0);
engine.stop();
const project=song({...switches.tracks[0],pan:-1,reverb:.8,curves:{pitch:[{beat:0,value:4}]}},
  {halls:[off,off],rooms});
const signal=render(project,16384);
const silent={...project,tracks:[{...project.tracks[0],notes:[]}]};
for(const live of [false,true]) {
  await engine.play(live?silent:project);
  if (live) await engine.keyDown("m","guitar",57,98,silent.tracks[0],silent,0);
  for(let i=0;i<16384;i+=128) {
    if (i===2560) engine.fader(0,project.tracks[0]);
    if (i===5120) engine.mix(live?silent:project);
    const actual=quantum();
    for(let side=0;side<2;side++) assert.deepEqual(actual[side],signal[side].subarray(i,i+128));
  }
  engine.stop();
}
let exported;
globalThis.self={postMessage:data=>exported=data};
await import("../studio/engine/export.js");
self.onmessage({data:{assets,score:pack(project,rate),rate}});
assert.ok(exported.wav,exported.error);
const wav=new DataView(exported.wav);
for(let i=0;i<signal[0].length;i++) for(let side=0;side<2;side++)
  assert.equal(wav.getInt16(44+4*i+2*side,true),Math.round(signal[side][i]*32767)||0);
console.log("PASS scene audio in worklet, running keys, fader updates, automation and stereo WAV");

const stopped=song({pan:-1,reverb:1,rig:cut,rigCues:[cue(1000,nylon)]},{halls:[off,off],rooms});
const target=render(song({pan:-1,reverb:1,rig:nylon},{halls:[hall,off]}),8192);
for(const key of [false,true]) {
  const args=["guitar",57,98,stopped.tracks[0],stopped,0,1];
  if (key) await engine.keyDown("stopped",...args);
  else await engine.audition(...args);
  for(let i=0;i<8192;i+=128) {
    if(i===512) engine.fader(0,stopped.tracks[0]);
    if(i===1024) engine.mix(stopped);
    const actual=quantum();
    for(let side=0;side<2;side++) assert.deepEqual(actual[side],target[side].subarray(i,i+128));
  }
  engine.stop();
}
await engine.play({...stopped,tracks:[{...stopped.tracks[0],notes:[]}]},1);
await engine.keyDown("play","guitar",57,98,stopped.tracks[0],stopped,0);
assert.deepEqual(quantum()[0],target[0].subarray(0,128));
engine.stop();
await engine.play(silent);
await engine.keyDown("test","guitar",57,98,{...track,rig:cut},project,0);
for(let i=0;i<100;i++) {
  if (i===10) engine.mix(silent);
  assert.equal(peak(quantum()[0]),0);
}
engine.stop();
console.log("PASS stopped cursor, audition override, monitor joining a running scene");

const excerpt=song({notes:[{...note,start:4,duration:5},{...note,start:8,duration:1}],
  rig:cut,rigCues:[{beat:3,rig:direct},{beat:8,rig:echo}],
  curves:{sustain:[{beat:0,value:1}]}},{bars:3,rooms:[{beat:8,hall}]});
await engine.play(excerpt,4,false,null,null,8);
const subset=processor.core.score;
assert.equal(subset.length,192000);
assert.equal(subset.events.length,5);
assert.equal(subset.events[1],subset.length);
assert.equal(subset.tail,rate*1.5);
assert.deepEqual(quantum()[0],dry.subarray(0,128));
engine.update(excerpt);
assert.equal(processor.core.dsp.frame(),96128);
frames(96000-128+1024,BLOCK,processor.core);
engine.mix(excerpt);
frames(subset.tail-1024,BLOCK,processor.core);
assert.equal(processor.core.dsp.running(),0);
assert.equal(processor.core.buses[24],0);
engine.stop();
console.log("PASS Hear bar keeps absolute offsets, clips sustain and excludes later cues from releases");

for(const hz of [8000,44100,96000,192000]) {
  const use=new Core(assets,hz);
  const piece=song({rigCues:[{beat:.31,rig:cut}]},{bpm:173});
  const plan=pack(piece,hz), split=Math.round(.31*60*hz/173);
  use.play(plan,0,false);
  const left=frames(split+100,128,use)[0];
  assert.ok(peak(left.subarray(0,split))>.001);
  assert.equal(peak(left.subarray(split)),0);
}
console.log("PASS nonintegral frames per beat across device rates from 8 to 192 kHz");

const many=Array.from({length:MAX_CUES},(_,i)=>cue(i,i%2?cut:nylon));
const dense=song({},{tracks:Array.from({length:MAX_TRACKS},()=>({...track,rigCues:many})),
  rooms:many.map(({beat})=>({beat,hall:off}))});
const packed=pack(dense,rate);
core.play(packed,0,false);
const first=frames(2048,128);
assert.deepEqual(first,render(dense,2048));
assert.ok(peak(first[0])>0);
assert.equal(core.dsp.memory.buffer,memory);
assert.ok(memory.byteLength<70*1024*1024);
for(const rigCues of [[cue(-1,cut)],[cue(96000,cut)],[cue(33,cut),cue(33,nylon)],
  [...many,cue(513,cut)],[cue(1,{links:[{from:"missing",to:"out"}]})]])
  assert.throws(()=>pack(song({rigCues}),rate));
assert.throws(()=>pack(song({},{rooms:[{beat:0,hall:{mix:2}}]}),rate));
assert.throws(()=>pack(song({},{rooms:[{beat:0,hall},{beat:0,hall}]}),rate));
console.log("PASS 512 cues per lane across 24 rigs and room A, fixed WASM heap, malformed lanes rejected");

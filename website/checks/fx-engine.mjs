// SPDX-License-Identifier: Apache-2.0
// Node 22.7+. Exercise the shipped WASM, worklet command path and WAV encoder.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Core, BLOCK, MAX_TRACKS } from "../studio/engine/core.js";
import { Engine, pack, mixPlan } from "../studio/engine/engine.js";

const file = name => readFileSync(new URL("../studio/engine/"+name,import.meta.url));
const assets = {wasm:new WebAssembly.Module(file("engine.wasm")),bank:file("bank.bin")};
const rate = 48000;
const core = new Core(assets, rate);
const memory = core.dsp.memory.buffer;
const reserved = memory.byteLength;
assert.ok(memory.byteLength < 70*1024*1024);
const peak = data => data.reduce((v,x)=>Math.max(v,Math.abs(x)),0);
const power = data => data.reduce((v,x)=>v+x*x,0);
const distance = (a,b) => a.reduce((v,x,i)=>v+(x-b[i])**2,0);
const note = {start:0,duration:1,pitch:57,velocity:107};
const track = {voice:"guitar",volume:.66,reverb:0,notes:[note]};
const song = (changes={},opts={}) => ({bars:1,bpm:120,tracks:[{...track,...changes}],...opts});
const pedal = (kind,id="p",values=[.42,.68,.54]) => ({id,kind,values,on:true});
const rig = (...pedals) => ({source:"electric",bypass:false,output:.5,pedals});
const link = (from,to,gainDB=0,mute=false) => ({from,to,gainDB,mute});
const play = score => core.play(pack(score,rate),0,false);
function frames(n,block=BLOCK,engine=core) {
  const left=new Float32Array(n),right=new Float32Array(n);
  for(let i=0;i<n;i+=block) {
    const size=Math.min(block,n-i);
    assert.equal(engine.dsp.render(size),1);
    left.set(engine.left.subarray(0,size),i);
    right.set(engine.right.subarray(0,size),i);
  }
  assert.ok(Number.isFinite(peak(left)) && Number.isFinite(peak(right)));
  return [left,right];
}
function render(score,n=rate,block) {
  play(score);
  return frames(n,block)[0];
}

const dry = render(song());
const all = ["gate","compressor","wah","overdrive","distortion","fuzz","amp","eq",
  "chorus","flanger","tremolo","delay","reverb"];
const sounds=new Set();
for (const kind of all) {
  const settings=rig(pedal(kind));
  const signal=render(song({rig:settings}));
  assert.ok(peak(signal)>.002 && peak(signal)<.97, kind+" audible");
  assert.ok(distance(dry,signal)>.000001,kind+" modifies the signal");
  sounds.add(power(signal));
  assert.deepEqual(signal,render(song({rig:settings}),rate,128),kind+" 128/2048 parity");
  assert.deepEqual(dry,render(song({rig:{...settings,bypass:true}})),kind+" bypass");
  assert.deepEqual(dry,render(song({rig:rig({...pedal(kind),on:false})})),kind+" disabled");
}
assert.equal(sounds.size,all.length);
assert.deepEqual(render(song({voice:"nylon"})),render(song({rig:{...rig(),source:"nylon"}})));
assert.equal(new Set(["electric","muted","steel","nylon"].map(source =>
  power(render(song({rig:{...rig(),source}}))))).size,4);
console.log("PASS all 13 pedals change audio, bypass, four guitar sources and 128/2048 frame parity");

const a=pedal("amp","a"), b=pedal("eq","b");
const graph=links=>({...rig(a,b),links});
const via=links=>render(song({rig:graph(links)}));
const serial=render(song({rig:rig(a,b)}));
assert.deepEqual(via([link("a","b"),link("b","out"),link("in","a")]),serial);
assert.ok(distance(serial,via([link("in","b"),link("b","a"),link("a","out")]))>1);
assert.equal(peak(via([])),0);
assert.equal(peak(via([link("in","out",0,true)])),0);
assert.ok(Math.abs(power(via([link("in","out",-6)]))/power(dry)-10**(-.6))<.001);
assert.ok(Math.abs(power(render(song({rig:{...rig(),output:.25}})))/power(dry)-10**(-.6))<.001);
const merged=via([link("in","a"),link("in","b"),link("a","out"),link("b","out")]);
const branch=via([link("in","a"),link("in","b"),link("a","out"),link("b","out",0,true)]);
assert.ok(distance(merged,branch)>1);
assert.ok(Math.abs(power(branch)/power(render(song({rig:rig(a)})))-.5)<.001);
for (const links of [[link("in","out"),link("a","b"),link("b","a")],
                     [link("in","a"),link("in","a")],[link("in","missing")],[link("a","out",13)]]) {
  assert.throws(()=>pack(song({rig:graph(links)}),rate));
}
assert.throws(()=>pack(song({rig:rig(pedal("gate","p",[NaN,.4,0]))}),rate));
console.log("PASS order, fan-out, normalized fan-in, cable gain, mute, disconnect and invalid graphs");

for (const field of ["lowDB","midDB","highDB"]) {
  assert.ok(distance(dry,render(song({[field]:12})))>1);
}
const key={...track,voice:"drums",notes:[{...note,pitch:36}],mute:true};
const ducked=song({}, {tracks:[{...track,sidechain:1,ducking:.95},key]});
const duck=render(ducked);
assert.ok(power(duck)<power(dry)*.8);
assert.deepEqual(duck,render(song({}, {tracks:[key,{...track,sidechain:0,ducking:.95}]})));
assert.deepEqual(dry,render(song({}, {tracks:[track,key]})));
play(song({}, {tracks:[track,{...track,mute:true}]}));
frames(2048);
core.mix(mixPlan(song({}, {tracks:[{...track,sidechain:1,ducking:1},{...track,mute:true}]}),rate));
assert.ok(power(frames(12000)[0])<power(dry.subarray(2048,14048))*.8);
assert.equal(core.peaks[1],0);
const hall={mix:.74,decay:.78,damping:.22,predelay:.9},off={...hall,enabled:false};
const left={pan:-1,reverb:1,sendB:1};
play(song(left,{halls:[off,off]}));
assert.equal(peak(frames(rate)[1]),0);
play(song({pan:-1,reverb:0,sendB:.8}));
assert.ok(peak(frames(rate)[1])>.001);
play(song(left,{halls:[off,hall]}));
const wet=frames(rate*2)[1];
assert.equal(peak(wet.subarray(0,4800)),0);
assert.ok(peak(wet.subarray(7000))>.01);
assert.ok(peak(wet.subarray(80000))>.00001);
play(song(left,{halls:[{...hall,predelay:0},off]}));
assert.ok(peak(frames(4800)[1])>.01);
console.log("PASS channel EQ, pre-fader sidechain including muted keys, independent halls and predelay");

const master={gainDB:0,ratio:1,ceiling:0};
const hallScore=song({reverb:.65,sendB:.7},{halls:[hall,{...hall,predelay:.05}],master});
assert.deepEqual(render(hallScore,rate,128),render(hallScore));
assert.ok(pack(hallScore,rate).tail>rate*4);
assert.equal(pack(song(),rate).tail,rate*1.5);
assert.ok(distance(dry,render(song({},{master:{...master,lowDB:9}})))>1);
assert.ok(power(render(song({},{master:{...master,ratio:8,threshold:-30}})))<power(dry)*.5);
const hot=song({volume:1.5},{master:{...master,gainDB:24,ceiling:-9}});
const limited=render(hot);
assert.ok(Math.abs(peak(limited)-10**(-9/20))<.0001);
assert.deepEqual(peak(limited),core.peaks[MAX_TRACKS]);
assert.ok(core.peaks[0]>.01);
assert.deepEqual(dry,render(song()));
const echoRig=rig(pedal("delay","d",[.94,.8,.69]));
const echo=song({rig:echoRig});
assert.equal(pack(echo,rate).tail,rate*9);
const reference=render(echo);
play(echo);
const head=frames(12345)[0];
core.mix(mixPlan(echo,rate));
assert.equal(core.dsp.frame(),12345);
const tail=frames(rate-head.length)[0];
assert.deepEqual(reference.subarray(head.length),tail);
assert.deepEqual(reference,render(echo));
console.log("PASS master EQ, compression, linked limiter, meters, memory reset and live mix continuity");

// Feed the real worklet command handler with Engine messages, without a device.
let Processor;
globalThis.sampleRate=rate;
globalThis.registerProcessor=(_,ctor)=>Processor=ctor;
const received=[];
globalThis.AudioWorkletProcessor=class {
  port={postMessage:data=>received.push(structuredClone(data))};
};
await import("../studio/engine/processor.js");
const processor=new Processor({processorOptions:assets});
const engine=new Engine();
engine.context={sampleRate:rate};
engine.connect=async()=>{};
engine.node={port:{postMessage:data=>processor.command(data)}};
function quantum() {
  const channels=[new Float32Array(128),new Float32Array(128)];
  processor.process([],[channels]);
  return channels[0];
}
const stage=song({rig:rig(a,b),lowDB:-1},{master:{...master,gainDB:-3}});
await engine.keyDown("stage","guitar",note.pitch,note.velocity,stage.tracks[0],stage,0);
const played=render(stage,12800,128);
for (let i=0;i<100;i++) assert.deepEqual(quantum(),played.subarray(i*128,(i+1)*128));
assert.ok(received.some(msg=>msg.type==="meters"&&msg.peaks[0]>.01&&msg.peaks[MAX_TRACKS]>.01));
engine.fader(0,{...stage.tracks[0],volume:0});
for (let i=0;i<50;i++) quantum();
assert.ok(peak(quantum())<.0001);
engine.mix(stage);
for (let i=0;i<15;i++) quantum();
assert.ok(peak(quantum())>.001);
engine.keyUp("stage");
engine.stop();
await engine.audition("guitar",note.pitch,note.velocity,{...track,rig:graph([])},stage,0);
for(let i=0;i<32;i++) assert.equal(peak(quantum()),0);
engine.stop();
await engine.play(stage);
quantum();
await engine.audition("guitar",note.pitch,note.velocity,stage.tracks[0],stage,0);
engine.mix(stage);
quantum();
assert.equal(processor.core.dsp.frame(),256);
assert.equal(processor.core.dsp.running(),1);
engine.stop();
console.log("PASS live Stage worklet, meter bus, monitor fader, audition and score sample equality");

let exported;
globalThis.self={postMessage:message=>exported=message};
await import("../studio/engine/export.js");
self.onmessage({data:{assets,rate,score:pack(stage,rate)}});
assert.ok(exported.wav,exported.error);
const samples=new DataView(exported.wav);
for(let i=0;i<played.length;i++) assert.equal(samples.getInt16(44+i*4,true),Math.round(played[i]*32767)||0);
const wetScore=pack(hallScore,rate);
self.onmessage({data:{assets,rate,score:wetScore}});
assert.equal(exported.wav.byteLength,44+4*(wetScore.length+wetScore.tail));
console.log("PASS WAV effect worker matches the live take and variable tail duration");

const maximum=rig(...Array.from({length:12},(_,i)=>pedal("delay","delay"+i,[1,1,.5])));
const full=song({},{tracks:Array.from({length:MAX_TRACKS},()=>({...track,rig:maximum}))});
play(full);
frames(50000);
assert.equal(memory,core.dsp.memory.buffer);
const stress=song({rig:rig(...all.slice(1).map(kind=>pedal(kind,kind,[1,1,1]))),
  lowDB:24,midDB:-24,highDB:24,sendB:1},{master:{gainDB:24,ratio:40,threshold:-80},halls:[hall,hall]});
for (const hz of [8000,44100,96000,192000]) {
  const test=new Core(assets,hz);
  test.play(pack(stress,hz),0,false);
  assert.ok(peak(frames(hz*2,BLOCK,test)[0])<=1);
}
assert.throws(()=>pack(song({rig:{...maximum,pedals:[...maximum.pedals,pedal("delay")]}}),rate));
assert.throws(()=>pack({...full,tracks:[...full.tracks,track]},rate));
console.log("PASS 24 x 12 delays, fixed "+memory.byteLength+" byte heap and 8–192 kHz stress");

// Exercise all 300 independent rings, including a 25th live monitor strip,
// while the sequence repeats. Report timing without imposing a flaky CI
// threshold on shared runners. Set BUNLA_FX_REALTIME=1 for a local gate.
function sustained(kinds,seconds) {
  const voices=Array.from({length:MAX_TRACKS},(_,index)=>({...track,volume:.17,
    lowDB:-1,highDB:2,sidechain:(index+1)%MAX_TRACKS,ducking:.4,sendB:.12,reverb:.18,
    notes:[{...note,pitch:40+index,duration:4}],
    rig:rig(...kinds.map((kind,i)=>pedal(kind,"pedal"+i,[.55,.54,.19])))}));
  const project=song({},{master:{...master,ratio:3,threshold:-15},halls:[hall,hall],tracks:voices});
  const plan=pack(project,rate);
  core.play(plan,0,true);
  core.monitor({index:0,strip:plan.strips[0],buses:plan.buses});
  core.dsp.key_down(9,3,57,92,.17,.1,.18,0);
  const size=128, count=seconds*rate/size;
  const times=new Float64Array(count);
  const began=performance.now();
  for(let i=0;i<count;i++) {
    const start=performance.now();
    assert.equal(core.dsp.render(size),1);
    times[i]=performance.now()-start;
    for(let j=0;j<size;j++) if (!(Math.abs(core.left[j])<=1 && Math.abs(core.right[j])<=1))
      assert.fail("Nonfinite or clipped signal");
  }
  const elapsed=performance.now()-began;
  times.sort();
  const p99=times[Math.floor(times.length*.99)];
  assert.ok(core.peaks.every(x=>x>0 && Number.isFinite(x)));
  assert.equal(core.dsp.running(),1);
  assert.equal(core.dsp.frame(),seconds*rate%plan.length);
  assert.equal(memory,core.dsp.memory.buffer);
  assert.equal(memory.byteLength,reserved);
  const chain=new Set(kinds).size===1?kinds.length+" x "+kinds[0]:kinds.join("/");
  console.log("PASS 24 tracks + monitor, "+chain+
    ", "+seconds+" s at 48 kHz. "+(seconds*1000/elapsed).toFixed(2)+
    "x real-time, p99 "+p99.toFixed(3)+" ms per 128 frames");
  if (process.env.BUNLA_FX_REALTIME==="1") assert.ok(elapsed<seconds*1000);
}
sustained(["overdrive","amp","eq","delay","reverb"],8);
sustained(Array(12).fill("delay"),4);
sustained(Array(12).fill("reverb"),4);

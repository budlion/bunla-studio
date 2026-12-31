// SPDX-License-Identifier: Apache-2.0
// Exercise the shipped WASM, worklet and WAV worker without an audio device.
import assert from "node:assert/strict";
import "../../Tempo/Web/model.js";
import "../../Tempo/Web/clock.js";
import { readFileSync } from "node:fs";
import { BLOCK, Core, EVENT } from "../studio/engine/core.js";
import { Engine, pack } from "../studio/engine/engine.js";
import { secondsAtBeat, beatAtSeconds } from "../studio/engine/tempo.js";
import { demo } from "../studio/presets.js";
import { measure } from "../studio/meter.js";

const file=name=>readFileSync(new URL("../studio/engine/"+name,import.meta.url));
const assets={wasm:new WebAssembly.Module(file("engine.wasm")),bank:file("bank.bin")};
const rate=48000;
const core=new Core(assets,rate);
const note={pitch:60,start:0,duration:12,velocity:93};
const song=(track={},timing={})=>({bpm:120,bars:3,tempoMap:[120,60,40],tempoEnds:[120,60,220],
  tracks:[{voice:"strings",reverb:0,notes:[note],...track}],...timing});
const time=b=>b<=4 ? b/2 : b<=8 ? b-2 : 6+4/3*Math.log(1+(b-8)*45/40);
const frame=b=>Math.round(time(b)*rate);
const close=(a,b,d=1e-10)=>assert.ok(Math.abs(a-b)<d,a+" vs "+b);
const peak=s=>s.reduce((m,x)=>Math.max(m,Math.abs(x)),0);
function samples(n,size=BLOCK,player=core) {
  const out=new Float32Array(n);
  for(let i=0;i<n;i+=size) {
    const count=Math.min(size,n-i);
    assert.equal(player.dsp.render(count),1);
    out.set(player.left.subarray(0,count),i);
  }
  return out;
}
function render(score,size=BLOCK) {
  const plan=pack(score,rate);
  core.play(plan,0,false);
  return samples(plan.length,size);
}

for (let beat=0;beat<=12;beat+=.125) {
  close(secondsAtBeat(song(),beat),time(beat));
  close(beatAtSeconds(song(),time(beat)),beat);
}
assert.equal(secondsAtBeat(song(),-1),0);
assert.equal(beatAtSeconds(song(),1000),12);
const constant=song({}, {tempoMap:undefined,tempoEnds:undefined});
assert.deepEqual(pack(constant,rate),pack(song({}, {tempoMap:[120,120,120],tempoEnds:[120,120,120]}),rate));
for(const timing of [{tempoMap:null},{tempoEnds:null},{tempoMap:undefined},{tempoMap:[121,60,40]},
  {tempoMap:[120,60]},{tempoEnds:[120,60,221]},{tempoEnds:[120,,80]},{tempoMap:[120,NaN,60]}]) {
  assert.throws(()=>pack(song({},timing),rate),RangeError);
}
for(const name of ["Twin","Jiangyue","Classical"]) {
  const source=JSON.parse(readFileSync(new URL("../../Examples/Canon-"+name+".json",import.meta.url)));
  const score=demo(name.toLowerCase());
  let elapsed=0;
  const starts=[];
  for (const [i,{bpm,endBPM}] of source.bars.entries()) {
    close(secondsAtBeat(score,i*4),elapsed);
    starts.push(elapsed);
    elapsed+=bpm===endBPM ? 240/bpm : 240*Math.log(endBPM/bpm)/(endBPM-bpm);
  }
  const attacks=source.parts.flatMap(part=>part.notes.map(({start,lag})=>{
    const bar=Math.floor(start/4),q=start-4*bar;
    const {bpm,endBPM}=source.bars[bar];
    const k=(endBPM-bpm)/4;
    return starts[bar]+(k ? 60*Math.log1p(k*q/bpm)/k : 60*q/bpm)+lag;
  })).sort((a,b)=>a-b);
  for(const hz of [8000,44100,48000,192000]) {
    const plan=pack(score,hz);
    assert.equal(plan.length,Math.round(elapsed*hz));
    assert.equal(plan.events.length/EVENT,attacks.length);
    // A native onset exactly between two samples can round either way.
    attacks.forEach((t,i)=>close(plan.events[i*EVENT],t*hz,.500001));
  }
  console.log("PASS",name,score.bars,"bars,",elapsed.toFixed(3),"seconds before tail");
}

const extreme=song({notes:[]},{bars:64,bpm:220,tempoMap:Array(64).fill(220),tempoEnds:Array(64).fill(40)});
const longPlan=pack(extreme,rate);
const barSeconds=4/3*Math.log(220/40);
assert.equal(longPlan.length,Math.round(64*barSeconds*rate));
for(let bar=0;bar<64;bar++) {
  const elapsed=bar*barSeconds+4/3*Math.log(220/85);
  close(beatAtSeconds(extreme,elapsed),4*bar+3);
  core.play(longPlan,4*bar+3,false);
  assert.equal(core.dsp.frame(),Math.round(elapsed*rate));
}
console.log("PASS 64 decelerating bars accumulate no per-bar rounding drift");

const phrased=song({notes:[
  {...note,start:3.5,duration:1.5,lag:.02},
  {...note,start:6,duration:1,style:"staccato"},
  {...note,start:7.5,duration:1,style:"legato"},
  {...note,start:9,duration:.5}
],curves:{sustain:[{beat:0,value:0,shape:"hold"},{beat:9,value:1,shape:"hold"},{beat:11,value:0}]}});
const events=pack(phrased,rate).events;
assert.deepEqual([events[0],events[1]],[frame(3.5)+960,frame(5)+960]);
assert.equal(events[6],frame(6)+Math.round(7800*rate/44100));
assert.equal(events[11],frame(8.5)+Math.round(1800*rate/44100));
assert.equal(events[16],frame(11));
assert.equal(pack(phrased,rate,10).events[16],frame(10));
console.log("PASS absolute starts, note lag, legato, staccato, sustain and preview clipping");

const silent=song({notes:[]}), plan=pack(silent,rate);
core.dsp.metronome(1);
core.play(plan,0,true);
const clicks=samples(plan.length+512,128);
for(let beat=0;beat<=12;beat++) {
  const at=frame(beat);
  assert.equal(peak(clicks.subarray(Math.max(0,at-500),at)),0);
  assert.ok(peak(clicks.subarray(at,at+500))>.08);
  assert.deepEqual(clicks.subarray(at,at+500),clicks.subarray(frame(beat%4),frame(beat%4)+500));
}
assert.equal(core.dsp.frame(),512);
core.dsp.metronome(0);
core.play(plan,8.3,false);
core.dsp.metronome(1);
assert.equal(peak(samples(frame(9)-frame(8.3))),0);
assert.ok(peak(samples(500))>.08);
core.dsp.metronome(0);
for(let beat=1;beat<12;beat++) {
  core.play(plan,beat,false);
  assert.equal(core.dsp.frame(),frame(beat));
  assert.equal(core.beat,beat);
}
const swapped=pack(song({notes:[]},{tempoMap:[120,40,60],tempoEnds:[120,220,60]}),rate);
assert.equal(plan.length,swapped.length);
core.play(plan,6,false);
core.update(swapped,false);
assert.equal(core.dsp.frame(),frame(10)-4*rate);
core.update(pack({...constant,tracks:silent.tracks},rate),false);
assert.equal(core.dsp.frame(),3*rate);
console.log("PASS accented clicks, loop, late click enable, seeks and equal-duration tempo edits");

const dry=render(song());
for (const shape of ["linear","smooth","hold"]) {
  const score=song({curves:{expression:[{beat:0,value:0,shape},{beat:12,value:1}]}});
  const wet=render(score,128);
  for(let f=0;f<dry.length;f+=73) {
    const t=f/rate;
    const b=t<=2 ? 2*t : t<=6 ? t+2 : 8+40/45*Math.expm1((t-6)*.75);
    const x=b/12, gain=shape==="linear" ? x : shape==="smooth" ? x*x*(3-2*x) : 0;
    close(wet[f],dry[f]*gain,1e-6);
  }
}
function correlation(a,b) {
  const dot=(u,v)=>u.reduce((n,x,i)=>n+x*v[i],0);
  return dot(a,b)/Math.sqrt(dot(a,a)*dot(b,b));
}
for (const style of ["pitch","vibrato","slide","bend"]) {
  const score=style==="pitch" ? song({curves:{pitch:[
    {beat:0,value:-4,shape:"smooth"},{beat:8.5,value:6},{beat:12,value:0}]}})
    : song({notes:[{...note,style,bend:style==="vibrato" ? .14 : 2}]});
  const full=render(score);
  assert.notDeepEqual(full,dry);
  core.play(pack(score,rate),10,false);
  const joined=samples(4800);
  const match=correlation(full.subarray(frame(10)+2000,frame(10)+4800),joined.subarray(2000));
  assert.ok(match>.999,style+" seek "+match);
}
console.log("PASS beat-domain curves, integrated pitch and held-note inflection during a ramp");

let Processor;
const messages=[];
globalThis.sampleRate=rate;
globalThis.AudioWorkletProcessor=class {port={postMessage:m=>messages.push(m)};};
globalThis.registerProcessor=(_,ctor)=>Processor=ctor;
await import("../studio/engine/processor.js");
const processor=new Processor({processorOptions:assets});
const engine=new Engine();
engine.context={sampleRate:rate};
engine.connect=async()=>{};
engine.node={port:{postMessage:msg=>processor.command(structuredClone(msg))}};
// Test the real Engine → AudioWorklet → WASM command path against standalone
// Tempo's waveform. Cover mute on a whole beat (including every subdivision),
// a 3:1 long-short beat, and all four voices at Studio's 220 BPM ceiling.
const monitor={voice:0,division:0,volume:.7,beats:[2,0,1,1]};
const fastest={bars:1,bpm:220,tracks:silent.tracks};
for (let voice=0;voice<4;voice++) for (let division=0;division<=4;division++) {
  engine.configureClick({...monitor,division,voice});
  engine.metronome(true);
  await engine.play(fastest,0,true);
  const c=TempoModel.wire({beat:["ac","no","",""],v:voice,d:division});
  c.bpm=fastest.bpm; // Standalone Tempo's tempo dial ends at 208.
  const length=processor.core.score.length;
  const expected=new Float32Array(length);
  new TempoRenderer(rate,c,()=>{}).render(expected);
  const actual=samples(length+128,128,processor.core);
  let error=0;
  for(let i=0;i<length;i++)error=Math.max(error,Math.abs(actual[i]-expected[i]));
  assert.ok(error<.0001,"Tempo voice "+voice+" division "+division+" waveform error "+error);
  assert.equal(peak(actual.subarray(Math.round(length/4),Math.round(length/2))),0);
  assert.deepEqual(actual.subarray(length),actual.subarray(0,128));
  engine.stop();
}

// Seek and reconfigure between two pulses in a 40 → 220 BPM ramp.
// Validate the exact sample before and after each attack, not merely a BPM.
engine.configureClick({...monitor,division:2});
await engine.play(silent,8.1);
const start=frame(8.1), third=frame(8+1/3), swing=frame(8.75);
const monitorSamples=n=>samples(n,128,processor.core);
assert.equal(peak(monitorSamples(third-start+1)),0);
assert.ok(monitorSamples(1)[0]>0);
engine.configureClick({...monitor,division:4});
assert.equal(peak(monitorSamples(swing-third-1)),0);
assert.ok(monitorSamples(1)[0]>0);
engine.configureClick({...monitor,division:4,volume:0});
assert.equal(peak(monitorSamples(frame(11)-swing)),0);
engine.metronome(false);
engine.configureClick(monitor);
assert.equal(peak(monitorSamples(frame(12)-frame(11))),0);
engine.stop();
console.log("PASS Tempo voice parity, 5 subdivisions, beat mute, loop, seek and live ramp changes");

const hall={mix:.8,decay:.2,predelay:0};
const scene=song({voice:"guitar",notes:[{...note,start:4,duration:8}],reverb:.5,
  rigCues:[{beat:4,rig:{source:"nylon"}},{beat:8.5,rig:{links:[]}},{beat:9,rig:{}}],
  curves:{pitch:[{beat:4,value:0},{beat:11,value:4}],pan:[{beat:2,value:-1},{beat:11,value:1}]}},
  {rooms:[{beat:8.25,hall}]});
const packed=pack(scene,rate);
assert.deepEqual([...packed.scenes[0].frames],[0,frame(4),frame(8.5),frame(9)]);
assert.equal(packed.scenes[1].frames[1],frame(8.25));
const reference=render(scene);
for (const live of [false,true]) {
  const score=live ? {...scene,tracks:[{...scene.tracks[0],notes:[]}]} : scene;
  await engine.play(score,4);
  if (live) await engine.keyDown("m","guitar",60,93,score.tracks[0],score,0);
  const out=[new Float32Array(128),new Float32Array(128)];
  for(let start=frame(4);start+128<=frame(11);start+=128) {
    if(start===frame(8)) engine.mix(score);
    processor.process([],[out]);
    assert.deepEqual(out[0],reference.subarray(start,start+128));
  }
  const clocks=messages.filter(m=>m.type==="beat");
  assert.ok(clocks.length>100);
  close(time(clocks.at(-1).beat),processor.core.dsp.frame()/rate,.04);
  messages.length=0;
  engine.stop();
}
await engine.play(scene,4,false,null,null,8);
assert.equal(processor.core.score.length,frame(8));
assert.equal(processor.core.score.tail,rate*1.5);
samples(frame(8)-frame(4)+rate*1.5,BLOCK,processor.core);
assert.equal(processor.core.beat,8);
assert.equal(processor.core.dsp.running(),0);
assert.equal(processor.core.buses[24],0);
engine.stop();
let result;
globalThis.self={postMessage:data=>result=data};
await import("../studio/engine/export.js");
self.onmessage({data:{assets,score:packed,rate}});
assert.ok(result.wav,result.error);
const pcm=new Int16Array(result.wav,44);
assert.equal(pcm.length,2*(packed.length+packed.tail));
for (let i=0;i<reference.length;i++) assert.equal(pcm[2*i],Math.round(reference[i]*32767)||0);
const report=measure(pcm);
assert.equal(report.seconds,pcm.length/(rate*2));
assert.ok(Number.isFinite(report.lufs));
console.log("PASS running monitor, rig and room cues, bar preview, WAV and mix measurement");

import test from 'node:test';
import assert from 'node:assert/strict';
import {trimCurves,CURVE_LIMITS,validate, fromJSON, toNative, toMidi, fromMidi, defaultHalls, defaultMaster,
  duplicateTrack,removeTrack,MAX_CUES,MAX_BYTES,setRigCue,setRoomCue,trimScenes} from '../studio/score.js';
import {rigPreset,blankRig,makePedal,FX_KINDS,normalizeRig} from '../studio/fx-rig.js';
import {demo} from '../studio/presets.js';

function example(){
  const score=demo('canon');
  Object.assign(score.tracks[0],{volume:1.48,lowDB:-14,midDB:8,highDB:12,sendB:.45,sidechain:3,ducking:.5});
  score.tracks[4].rig=rigPreset('parallel');
  Object.assign(score.tracks[4].rig.positions,{in:{x:-5,y:20},out:{x:500,y:22}});
  score.tracks[4].rig.links[0].gainDB=-6;
  score.master={...defaultMaster(),ratio:2.5,ceiling:-1.5,highDB:2};
  score.halls=defaultHalls();
  score.halls[1].mix=.68;
  return validate(score);
}
const decode=input=>fromJSON(JSON.stringify(input));
const rejects=(fn,code='mixer')=>assert.throws(fn,error=>error?.code===code);

test('Two sends, channel EQ, master and graph survive v3 and Web JSON',()=>{
  const s=example();
  const v3=toNative(s);
  assert.equal(v3.parts[0].sidechain,v3.parts[3].id);
  assert.equal(v3.parts[0].sendB,.45);
  assert.deepEqual(v3.parts[4].rig,s.tracks[4].rig);
  assert.deepEqual(decode(s),{score:s,warnings:[]});
  assert.deepEqual(decode(v3),{score:s,warnings:[]});
  v3.parts[4].rig.pedals[0].values[0]=.912;
  assert.notEqual(s.tracks[4].rig.pedals[0].values[0],.912);
  const midi=fromMidi(toMidi(s)).score;
  assert.equal(midi.tracks[0].volume,1);
  assert.equal(midi.tracks.length,s.tracks.length);
});
test('Sidechain follows its source or disconnects when removed',()=>{
  const s=example();
  duplicateTrack(s,0);
  assert.equal(s.tracks[0].sidechain,4);
  assert.equal(s.tracks[1].sidechain,4);
  assert.equal(s.tracks[4].voice,'bass');
  removeTrack(s,2);
  assert.equal(s.tracks[0].sidechain,3);
  removeTrack(s,3);
  assert.equal(s.tracks[0].sidechain,undefined);
  assert.equal(s.tracks[1].ducking,undefined);
  assert.deepEqual(validate(s),s);
  const n=toNative(example());
  n.parts[3].instrument=4;
  const {score,warnings}=decode(n);
  assert.ok(warnings.includes('effects')&&warnings.includes('audio'));
  assert.equal(score.tracks[0].sidechain,undefined);
});
test('Mixer rejects self sends, malformed buses and unbounded coefficients',()=>{
  for(const mutation of [
    s=>s.master.ratio=41,s=>s.master.threshold=4,s=>s.master.ceiling=3,
    s=>s.halls.length=1,s=>s.halls[0].damping=Infinity,s=>s.halls[0].enabled=1,
    s=>s.tracks[0].sidechain=0,s=>s.tracks[0].sidechain=9,s=>s.tracks[0].sidechain=.1,
    s=>s.tracks[0].ducking=1.2,s=>s.tracks[0].lowDB=-19,s=>s.tracks[2].volume=1.51
  ]){const s=example();mutation(s);rejects(()=>validate(s));}
});
test('All pedal types, explicit silence, bypass, serial and parallel routing',()=>{
  assert.equal(FX_KINDS.length,13);
  for(const kind of FX_KINDS){
    const s=example();
    const rig=s.tracks[4].rig={...blankRig(),pedals:[makePedal(kind)]};
    for(const links of [undefined,[]]){
      if(links)rig.links=links;
      assert.deepEqual(decode(toNative(s)).score,s);
    }
    rig.bypass=true;
    assert.deepEqual(decode(toNative(s)).score,s);
  }
});
test('Reject cycles, duplicate ids, invalid values and dangling or duplicate wires',()=>{
  const s=example();
  const rig=s.tracks[4].rig;
  const [a,b]=rig.pedals;
  for(const patch of [
    {links:[{from:a.id,to:b.id},{from:b.id,to:a.id}]},
    {links:[{from:'in',to:'constructor'}]}, {pedals:[a,a]},
    {links:[rig.links[0],rig.links[0]]},{pedals:[{...a,values:[1,2]}]},
    {pedals:Array.from({length:13},()=>makePedal('wah'))},
    {positions:{out:{x:Infinity,y:0}}},{output:1.1},{source:'unknown'}
  ]){
    assert.throws(()=>normalizeRig({...rig,...patch}));
    const next=structuredClone(s);
    next.tracks[4].rig={...rig,...patch};
    rejects(()=>validate(next),'rig');
  }
});

test('All seven automation lanes round-trip, trim at a bar and reject bad edits',()=>{
  const s=example();
  s.tracks[0].curves=Object.fromEntries(Object.entries(CURVE_LIMITS).map(([name,[lo,hi]])=>
    [name,[{beat:0,value:lo,shape:'smooth'},{beat:8,value:hi,shape:'linear'}]]));
  assert.equal(Object.keys(s.tracks[0].curves).length,7);
  assert.deepEqual(decode(toNative(s)).score,s);
  assert.deepEqual(decode(s).score,s);
  trimCurves(s.tracks[0],4);
  assert.equal(s.tracks[0].curves.volume.at(-1).value,.75);
  assert.equal(s.tracks[0].curves.pan.at(-1).beat,4);
  const point={beat:0,value:1,shape:'linear'};
  for(const list of [[point,point],[{...point,value:2}],[{...point,beat:33}],
    [{...point,shape:'jump'}],Array(8193).fill(point)]){
    s.tracks[0].curves.volume=list;
    rejects(()=>validate(s),'automation');
  }
  s.tracks[0].curves={test:[]};
  rejects(()=>validate(s),'automation');
});

test('Web and v3 preserve independent rig and Room A snapshots, including beat zero',()=>{
  const base=example();
  const rig=base.tracks[4].rig;
  const hall={...base.halls[1],enabled:false};
  let score=setRigCue(base,4,2.75,rig);
  score=setRigCue(score,4,0,{...blankRig(),links:[]});
  score=setRoomCue(score,2.75,hall);
  score=setRoomCue(score,0,base.halls[0]);
  rig.links[0].gainDB=-3;
  hall.mix=.01;
  assert.equal(base.tracks[4].rigCues,undefined);
  assert.equal(base.rooms,undefined);
  assert.equal(score.tracks[4].rigCues[1].rig.links[0].gainDB,-6);
  assert.equal(score.rooms[1].hall.mix,.68);
  assert.deepEqual(score.rooms.map(c=>c.beat),[0,2.75]);
  assert.deepEqual(score.tracks[4].rigCues.map(c=>c.beat),[0,2.75]);
  const native=toNative(score);
  assert.deepEqual(native.parts[4].rigCues,score.tracks[4].rigCues);
  assert.deepEqual(native.rooms,score.rooms);
  assert.deepEqual(decode(native),{score,warnings:[]});
  assert.deepEqual(decode(score),{score,warnings:[]});
  // The native encoder omits default gain and mute from a saved cable.
  const wire=native.parts[4].rigCues[1].rig.links[1];
  delete wire.gainDB;
  delete wire.mute;
  native.rooms[0].extra='ignored';
  assert.deepEqual(decode(native),{score,warnings:[]});
  native.parts[4].rigCues[1].rig.links[0].mute=true;
  native.rooms[0].hall.mix=.09;
  assert.equal(score.tracks[4].rigCues[1].rig.links[0].mute,false);
  assert.notEqual(score.rooms[0].hall.mix,.09);
});

test('A scene replacing guitar Drive warns on Mac export and keeps the independent web dial',()=>{
  const s=demo('rock');
  assert.equal(s.tracks[0].voice,'guitar');
  s.tracks[0].drive=.4;
  const score=setRigCue(s,0,2,blankRig());
  const warnings=[];
  assert.deepEqual(decode(toNative(score,warnings)),{score,warnings:[]});
  assert.deepEqual(warnings,['effects']);
});

test('Replace, remove and trim scenes without changing the initial rig or rooms',()=>{
  const s=demo('blank');
  const [a,b]=defaultHalls();
  const first=setRoomCue(setRigCue(s,0,1,rigPreset('clean')),1,a);
  const next=setRoomCue(setRigCue(first,0,1,blankRig()),1,b);
  assert.deepEqual(next.rooms,[{beat:1,hall:b}]);
  assert.deepEqual(next.tracks[0].rigCues,[{beat:1,rig:blankRig()}]);
  assert.deepEqual(first.rooms,[{beat:1,hall:a}]);
  assert.equal(next.tracks[0].rig,undefined);
  assert.equal(next.halls,undefined);
  assert.deepEqual(decode(toNative(next)),{score:next,warnings:[]});
  assert.deepEqual(setRoomCue(setRigCue(next,0,1,null),1,null),s);
  assert.deepEqual(setRoomCue(setRigCue(next,0,2,null),2,null),next);
  const longer=setRoomCue(setRigCue(next,0,4,rigPreset('crunch')),4.5,a);
  duplicateTrack(longer,0);
  longer.tracks[1].rigCues[0].rig.output=.9;
  assert.equal(longer.tracks[0].rigCues[0].rig.output,.5);
  trimScenes(longer,4);
  assert.deepEqual(longer.rooms,next.rooms);
  assert.deepEqual(longer.tracks[0].rigCues,next.tracks[0].rigCues);
  assert.equal(longer.tracks[1].rigCues.length,1);
  trimScenes(longer,1);
  assert.equal(longer.rooms,undefined);
  assert.ok(longer.tracks.every(t=>t.rigCues===undefined));
});

test('Scene lists reject unordered, duplicate, out-of-range and malformed data before editing',()=>{
  const base=demo('blank');
  const rig=blankRig(),hall=defaultHalls()[0];
  for (const beat of [-.1,base.bars*4,NaN,Infinity,null,'2']) {
    rejects(()=>setRigCue(base,0,beat,rig),'automation');
    rejects(()=>setRoomCue(base,beat,null),'automation');
  }
  for (const index of [-1,.5,1,'0']) rejects(()=>setRigCue(base,index,0,rig),'tracks');
  const cue={beat:1,rig,hall};
  for(const list of [null,{},[null],[cue,cue],[cue,{...cue,beat:0}],[{...cue,beat:base.bars*4}]]){
    const native=toNative(base);
    native.parts[0].rigCues=list;
    rejects(()=>decode(native),'automation');
    rejects(()=>decode({...base,rooms:list}),'automation');
  }
  rejects(()=>setRoomCue(base,0,{...hall,mix:2}));
  rejects(()=>setRoomCue(base,0,{...hall,legacy:'false'}));
  const cycle=rigPreset('parallel');
  cycle.links.push({from:cycle.pedals[1].id,to:cycle.pedals[0].id});
  rejects(()=>setRigCue(base,0,2,cycle),'rig');
  const native=toNative(base);
  native.bars=[{...native.bars[0],n:3}];
  native.rooms=[{beat:3,hall}];
  rejects(()=>decode(native),'automation');
  native.rooms[0].beat=2.99;
  native.parts[0].rigCues=[{beat:3,rig}];
  rejects(()=>decode(native),'automation');
  native.parts[0].rigCues[0].beat=2.99;
  assert.deepEqual(decode(native).warnings,['timing']);
  assert.deepEqual(base,demo('blank'));
});

test('Each scene list allows 512 changes and all tracks share the score size limit',()=>{
  const s=demo('blank'),rig=blankRig(),hall=defaultHalls()[0];
  assert.equal(MAX_CUES,512);
  s.tracks[0].rigCues=Array.from({length:MAX_CUES},(_,i)=>({beat:i/64,rig}));
  s.rooms=Array.from({length:MAX_CUES},(_,i)=>({beat:i/64,hall}));
  assert.deepEqual(decode(toNative(s)),{score:s,warnings:[]});
  assert.equal(setRoomCue(s,0,hall).rooms.length,MAX_CUES);
  assert.equal(setRigCue(s,0,0,rig).tracks[0].rigCues.length,MAX_CUES);
  rejects(()=>setRoomCue(s,8,hall),'automation');
  rejects(()=>setRigCue(s,0,8,rig),'automation');
  const full=rigPreset('parallel');
  s.tracks[0].rigCues.forEach(c=>c.rig=full);
  const bytes=JSON.stringify(s.tracks[0].rigCues).length;
  s.tracks=Array(Math.floor(MAX_BYTES/bytes)+1).fill(s.tracks[0]);
  rejects(()=>validate(s),'size');
});

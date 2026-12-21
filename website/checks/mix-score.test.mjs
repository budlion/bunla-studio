import test from 'node:test';
import assert from 'node:assert/strict';
import {trimCurves,CURVE_LIMITS,validate, fromJSON, toNative, toMidi, fromMidi, defaultHalls, defaultMaster,
  duplicateTrack,removeTrack} from '../studio/score.js';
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

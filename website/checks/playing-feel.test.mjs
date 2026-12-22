import test from 'node:test';
import assert from 'node:assert/strict';
import {demo} from '../studio/presets.js';
import {fromJSON,makeTrack,toNative,validate} from '../studio/score.js';
import {secondsAtBeat} from '../studio/engine/tempo.js';
import {recordClock,takeScore} from '../studio/takes.js';

const project={title:'Sweep',bars:3,bpm:90,tempoMap:[90,130,92],tempoEnds:[130,92,80],
  tracks:[makeTrack('guitar'),makeTrack('piano')]};
test('a 100 ms sweep keeps six ordered attacks through Web JSON and v3, including a tempo ramp',()=>{
  const clock=recordClock(project,3.95,true,1200);
  const notes=[40,45,50,55,59,64].map((pitch,i)=>{
    const start=clock.attack(1200+i*20);
    return {pitch,start,duration:clock.duration(start,1460),velocity:100};
  });
  const score=validate({...project,tracks:[{...project.tracks[0],notes}]});
  for(const value of [score,toNative(score)]){
    const copy=fromJSON(JSON.stringify(value)).score;
    const times=copy.tracks[0].notes.map(n=>secondsAtBeat(copy,n.start));
    assert.equal(times.length,6);
    assert.ok(times.every((v,i)=>!i||v>times[i-1]));
    assert.ok(Math.abs(times.at(-1)-times[0]-.1)<.005);
  }
});
test('sixteenths remain the default and held notes never exceed the piece',()=>{
  const grid=recordClock(project,0,false,0);
  assert.equal(grid.attack(340,1.13),1.25);
  assert.equal(grid.duration(1.25,455,1.26),.25);
  const clock=recordClock(project,8,true,0);
  const last=clock.attack(5000);
  assert.equal(clock.duration(last,5100)+last,12);
  assert.ok(clock.duration(last,5100)>=1/3840);
  assert.equal(clock.attack(-8),8);
});
test('a tap while audio wakes does not add a second of drift to the take',()=>{
  const clock=recordClock({bars:2,bpm:120},0,true,0);
  const start=clock.attack(50,0);
  assert.ok(clock.duration(start,100,0)>0);
  clock.sync(0,1000);
  clock.sync(.5,1300);
  assert.equal(clock.attack(1500,1),1);
});
test('only new notes cross into the part file, with rests intact and no mix dependencies',()=>{
  const song=demo('twin'), original=structuredClone(song);
  const events=[{pitch:61,start:4.5,duration:.5,velocity:80},{pitch:63,start:8.25,duration:.5,velocity:97}];
  const reply=takeScore(song,1,events,4);
  assert.equal(reply.bars,2);
  assert.equal(reply.bpm,song.tempoMap[1]);
  const {parts}=toNative(reply);
  assert.equal(parts.length,1);
  assert.deepEqual(parts[0].notes.map(n=>n.start),[.5,4.25]);
  assert.deepEqual(parts[0].clips,[]);
  assert.deepEqual(parts[0].rig.pedals,[]);
  assert.equal(parts[0].sidechain,undefined);
  assert.equal(parts[0].mute,false);
  assert.deepEqual(song,original);
  assert.throws(()=>takeScore(song,1,[],0));
});

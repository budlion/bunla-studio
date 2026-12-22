import test from 'node:test';
import assert from 'node:assert/strict';
import {study, arrangementFor, newAnswer} from '../studio/lessons.js';
import {validate} from '../studio/score.js';

test('The response removes only the opening of violin III, leaving the library unchanged',()=>{
  const lesson=study('classical'), original=structuredClone(lesson.score);
  const line=[78,76,74,73,71,69,71,73];
  for(const [i,offset] of [8,16,24].entries()){
    assert.deepEqual(original.tracks[i].notes.slice(0,8).map(n=>[n.start,n.pitch]),line.map((p,k)=>[offset+k,p]));
  }
  assert.deepEqual(lesson.keys,[69,71,73,74,76,78]);
  const silent=arrangementFor(lesson,'turn');
  assert.equal(silent.tracks[2].notes[0].start,32);
  const events=[{pitch:78,start:24.5,duration:1,velocity:84}];
  const mine=arrangementFor(lesson,'take',events);
  assert.deepEqual(mine,validate(mine));
  assert.deepEqual(mine.tracks[2].notes,[...events,...original.tracks[2].notes.slice(8)]);
  for(const i of [0,1,3,4])assert.deepEqual(mine.tracks[i],original.tracks[i]);
  assert.deepEqual(arrangementFor(lesson,'original'),original);
  assert.deepEqual(lesson.score,original);
});

test('A four-beat reply preserves rests, filters warm-ups and releases held keys at the end',()=>{
  const duet=study('duet'), capture=newAnswer(duet);
  capture.down('early',60,90,2);
  capture.up('early',5);
  capture.down('almost',60,99,3.9);
  capture.up('almost',3.92);
  capture.down('a',67,99,4.48);
  capture.up('a',5.26);
  capture.down('b',62,40,7.99);
  capture.down('past',61,80,8);
  const notes=capture.finish(8);
  assert.deepEqual(notes,[{pitch:67,velocity:99,start:4.5,duration:.75},{pitch:62,velocity:40,start:7.75,duration:.25}]);
  const mine=arrangementFor(duet,'take',notes);
  assert.equal(mine.tracks[1].notes[2].start,8);
  assert.deepEqual(arrangementFor(duet,'turn').tracks[0],duet.score.tracks[0]);
});

test('Listening comparisons change only the requested players in a temporary arrangement',()=>{
  const strings=study('jiangyue'), band=study('twin');
  assert.deepEqual([strings.start,strings.end,band.start,band.end],[16,20,48,52]);
  for(const [lesson,mode,muted] of [[strings,'omit',14],[band,'left',15],[band,'right',14]]){
    const before=structuredClone(lesson.score),after=arrangementFor(lesson,mode);
    assert.deepEqual(lesson.score,before);
    assert.equal(before.tracks[muted].voice,mode==='omit'?'pipa':'guitar');
    before.tracks[muted].mute=true;
    assert.deepEqual(after,before);
  }
});

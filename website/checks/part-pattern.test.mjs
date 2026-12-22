import assert from 'node:assert/strict';
import test from 'node:test';
import {demo} from '../studio/presets.js';
import {fromPattern,preparePattern} from '../studio/pattern.js';

test('all 39 Canon parts export independently with a tempo preview and no partial score',()=>{
  let notes=0,parts=0;
  for(const id of ['twin','jiangyue','classical']){
    const score=demo(id),before=structuredClone(score);
    assert.throws(()=>preparePattern(score),{code:'patternExport'});
    for(const [index,track] of score.tracks.entries()){
      const preview=preparePattern(score,index);
      assert.equal(preview.low,Math.min(...score.tempoMap,...score.tempoEnds));
      assert.equal(preview.high,Math.max(...score.tempoMap,...score.tempoEnds));
      assert.equal(preview.count,track.notes.length);
      const round=fromPattern(preview.source).score;
      assert.equal(round.bpm,preview.bpm);
      assert.equal(round.tracks.length,1);
      assert.equal(round.tracks[0].notes.length,track.notes.length);
      if(round.tracks[0].voice!==track.voice)assert.equal(preview.changes[0].voice,round.tracks[0].voice);
      notes+=preview.count;
      parts++;
    }
    assert.deepEqual(score,before);
  }
  assert.equal(parts,39);
  assert.equal(notes,7927);
});

test('an empty, stale or oversized selection cannot fall back to another part',()=>{
  const score=demo('classical');
  assert.throws(()=>preparePattern(score,-1),{code:'tracks'});
  const note=score.tracks[0].notes[0];
  for(const count of [0,2049]){
    score.tracks[0].notes=Array(count).fill(note);
    assert.throws(()=>preparePattern(score,0),{code:'patternExport'});
  }
});

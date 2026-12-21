import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {demo} from '../studio/presets.js';
import {fromJSON} from '../studio/score.js';
for(const [name,bars,parts,count] of [['Twin',37,17,2822],['Jiangyue',37,17,2211],['Classical',57,5,2894]]){
  test(name+' • every track, note, tempo, scene and mix matches the published project',()=>{
    const native=readFileSync(new URL('../../Examples/Canon-'+name+'.json',import.meta.url),'utf8');
    const expected=fromJSON(native).score,id=name.toLowerCase(),score=demo(id);
    assert.equal(score.bars,bars);
    assert.equal(score.tracks.length,parts);
    assert.equal(score.tracks.reduce((sum,t)=>sum+t.notes.length,0),count);
    assert.deepEqual(score,expected);
    score.tracks[0].notes[0].pitch=1;
    score.tempoMap[0]=40;
    score.tracks.pop();
    assert.deepEqual(demo(id),expected,'Each copy is independent');
  });
}

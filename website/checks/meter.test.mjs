import assert from 'node:assert/strict';
import test from 'node:test';
import {measure} from '../studio/meter.js';

test('Silence has no gain recommendation and no finite peak',()=>{
  const m=measure(new Int16Array(96000));
  assert.equal(m.lufs,null);assert.equal(m.peak,null);
});
test('Gated loudness, stereo summation and zero-padding',()=>{
  const tone=Int16Array.from({length:96000},(_,i)=>Math.round(3276.8*Math.sin(2*Math.PI*1000*Math.floor(i/2)/48000)));
  const m=measure(tone);
  assert.ok(Math.abs(m.lufs+20)<.1);
  assert.ok(Math.abs(m.peak+20)<.1);
  assert.ok(Math.abs(m.sample+20)<.01);
  const mono=measure(tone.map((x,i)=>i%2?0:x));
  assert.ok(Math.abs(m.lufs-mono.lufs-3.01)<.01);
  const quiet=new Int16Array(6*tone.length);quiet.set(tone);
  assert.ok(Math.abs(m.lufs-measure(quiet).lufs)<1);
});
test('True peak detects a crest between samples across block boundaries',()=>{
  const signal=Int16Array.from({length:36000},(_,i)=>Math.round(24000*Math.sin(Math.PI*.5*Math.floor(i/2)+Math.PI/4)));
  const m=measure(signal);
  assert.ok(m.peak>m.sample+2.9);
  assert.ok(m.peak<0&&m.wave.length===128);
});

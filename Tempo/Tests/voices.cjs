'use strict'

// Compare both public renderers offline. No audio hardware or recorded fixtures.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
require('../Web/clock.js')

// Isolate accent, ordinary beat and subdivision with half a second per strike.
// Different block sizes catch an envelope or noise source reset at buffer boundaries.
const runner = `
#include "TempoDSP.h"
#include <stdio.h>
#include <stdlib.h>

int main(int argc, char **argv) {
    if (argc != 3) return 1;
    int rate = atoi(argv[1]);
    BTConfig c = {
        .bpm=120, .length=3, .voice=atoi(argv[2]), .playBars=1, .preview=true,
        .volume=1, .accentGain=1, .normalGain=1, .subGain=1,
        .count=3, .pulses={{0,0,2}, {1,1,1}, {2,2,3}}
    };
    BTClock *clock = bt_create(rate);
    if (!clock || !bt_start(clock, &c)) return 2;
    float block[257];
    for (int left=rate*3/2; left>0; left-=257) {
        int n = left < 257 ? left : 257;
        bt_render(clock, block, n);
        if (fwrite(block, sizeof(float), n, stdout) != (size_t)n) return 3;
    }
    bt_destroy(clock);
    return 0;
}
`

function webBar(rate, voice) {
  const config = {
    bpm: 120, length: 3, voice, playBars: 1, preview: true,
    volume: 1, accentGain: 1, normalGain: 1, subGain: 1,
    pulses: [2, 1, 3].map((kind, index) => ({ phase: index, index, kind })),
  }
  const clock = new TempoRenderer(rate, config, () => {})
  const bar = new Float32Array(rate * 3 / 2)
  for (let i = 0; i < bar.length; i += 128) clock.render(bar.subarray(i, i + 128))
  return bar
}

function level(samples, rate, label) {
  assert.ok(samples[0] === 0, label + ' nonzero attack boundary')
  let peak = 0, energy = 0, last = 0
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]
    if (!Number.isFinite(x)) assert.fail(label + ' nonfinite sample at ' + i)
    peak = Math.max(peak, Math.abs(x))
    energy += x * x
    if (x !== 0) last = i
  }
  assert.ok(peak > 0.01 && peak < 1, label + ' silent or clipped, peak ' + peak)
  // Inspect the final millisecond of the actual strike, excluding trailing silence.
  const tail = samples.subarray(Math.max(0, last + 1 - Math.round(rate / 1000)), last + 1)
  assert.ok(tail.every(x => Math.abs(x) < peak * 0.05), label + ' abrupt cutoff')
  return Math.sqrt(energy / samples.length)
}

function compare(exe, rate, voice) {
  const label = rate + ' Hz voice ' + voice
  const web = webBar(rate, voice)
  const data = execFileSync(exe, [String(rate), String(voice)])
  assert.equal(data.length, web.byteLength, label)
  const native = new Float32Array(data.buffer, data.byteOffset, web.length)
  for (const [name, bar] of [['Apple', native], ['Web', web]]) {
    const [accent, beat, sub] = ['accent', 'beat', 'sub'].map((kind, i) =>
      level(bar.subarray(i * rate / 2, (i + 1) * rate / 2), rate, label + ' ' + name + ' ' + kind),
    )
    assert.ok(accent > beat * 1.15 && beat > sub * 1.15, label + ' ' + name + ' dynamics')
  }
  let error = 0
  for (let i = 0; i < web.length; i++) error = Math.max(error, Math.abs(web[i] - native[i]))
  assert.ok(error < 1e-4, label + ' peak difference ' + error)
  return error
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'BunlaTempoVoices-'))
try {
  const engine = path.resolve(__dirname, '../Engine')
  const exe = path.join(temp, 'render')
  execFileSync('cc', ['-std=c11', '-O2', '-I', engine, path.join(engine, 'TempoDSP.c'),
    '-x', 'c', '-', '-lm', '-o', exe], { input: runner })
  for (const rate of [44100, 48000]) {
    const errors = [0, 1, 2, 3].map(voice => compare(exe, rate, voice))
    console.log('PASS', rate, 'Hz, 4 voices × 3 levels, max sample error', Math.max(...errors))
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true })
}

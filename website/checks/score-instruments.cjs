// Synthetic events only. No playback, devices, network or project writes.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
require('../studio/live-score-import.js')

const patch = (program, ch = 0) => [0, 192 + ch, program]
const note = (pitch, ch = 0) => [0, 144 + ch, pitch, 96, 96, 128 + ch, pitch, 0]
async function midi(...events) {
  const data = [...events.flat(), 0, 255, 47, 0]
  const bytes = new Uint8Array([77,84,104,100, 0,0,0,6, 0,0, 0,1, 0,96,
    77,84,114,107, 0,0,0,data.length, ...data])
  const result = await BunlaScoreFiles.read({ name: 'fixture.mid', arrayBuffer: () => bytes })
  assert.equal(result.tracks.length, 1)
  return result.tracks[0]
}

test('Honor unique explicit GM programs only within their Studio register', async () => {
  const { instruments } = await import('../studio/engine/instruments.js')
  const specs = Object.values(instruments)
  for (const [voice, [, low, high, gm]] of Object.entries(instruments)) {
    if (!gm || specs.filter(spec => spec[3] === gm).length !== 1) continue
    const track = await midi(patch(gm), note(low), note(high))
    assert.equal(track.voice, voice)
    assert.deepEqual(track.notes.map(n => n.pitch), [low, high])
    assert.equal((await midi(patch(gm), note(low - 1))).voice, undefined)
    assert.equal((await midi(patch(gm), note(high + 1))).voice, undefined)
  }
})
test('Honor channel 10 and leave mixed tracks, unknown banks and ambiguous programs alone', async () => {
  const drums = await midi(patch(40, 9), note(38, 9), note(45, 9), note(48, 9))
  assert.equal(drums.voice, 'drums')
  assert.deepEqual(drums.notes.map(n => n.pitch), [38, 45, 48])
  for (const events of [
    [note(60)], [note(20,9)], [patch(107), note(60)], [patch(127), note(60)],
    [[0,176,0,9],patch(40),note(60)], [patch(40), note(60), note(42,9)],
    [patch(40), note(60), patch(73), note(62)], [note(60), patch(40), note(62)],
  ]) assert.equal((await midi(...events)).voice, undefined)
  assert.equal((await midi(patch(40, 2), note(65, 2), patch(73, 2))).voice, 'violin')
})
test('MusicXML numbers programs and channels from one and preserves original pitches', async () => {
  const browser = await require('playwright').chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    const page = await browser.newPage({ offline: true })
    await page.addScriptTag({ path: path.resolve(__dirname, '../studio/live-score-import.js') })
    const results = await page.evaluate(async () => {
      const patch = '<midi-instrument id="p"><midi-program>41</midi-program></midi-instrument>'
      const output = []
      for (const [xml, octave, extra] of [
        [patch, 4], [patch, 2], [patch + patch, 4], [patch, 4, '<sound>' + patch + '</sound>'],
        ['<midi-instrument id="p"><midi-channel>10</midi-channel></midi-instrument>', 2],
        ['', 4],
      ]) {
        const source = '<score-partwise><part-list><score-part id="a"><part-name>Example</part-name>' +
          xml + '</score-part></part-list><part id="a"><measure number="1">' + (extra || '') +
          '<note><pitch><step>C</step><octave>' + octave + '</octave></pitch>' +
          '<duration>1</duration><instrument id="p"/></note></measure></part></score-partwise>'
        const result = await BunlaScoreFiles.read(new File([source], 'example.musicxml'))
        output.push([result.tracks[0].voice ?? null, result.tracks[0].notes[0].pitch])
      }
      return output
    })
    assert.deepEqual(results, [['violin',60],[null,36],[null,60],[null,60],['drums',36],[null,60]])
  } finally {
    await browser.close()
  }
})

// NODE_PATH=website/node_modules node Products/reel/v2.cjs path/to/Reel.html
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const fs = require('node:fs/promises')
const assert = require('node:assert/strict')

// Synthetic chromatic exercise. The bass holds over a barline and the
// final note arrives after the old four-bar cutoff.
const note = (pitch, start, duration = 1) => ({ pitch, start, duration, velocity: 96 })
const track = (name, notes) => ({
  name,
  notes,
  voice: 'piano',
  volume: 0.8,
  pan: 0,
  reverb: 0,
  drive: 0,
  mute: false,
  solo: false,
})
const score = {
  title: '五小节音阶',
  bpm: 120,
  bars: 5,
  tempoMap: [120, 180, 180, 180, 180],
  tempoEnds: [180, 180, 180, 180, 180],
  tracks: [
    track(
      '音阶',
      Array.from({ length: 20 }, (_, i) => note(61 + i, i)),
    ),
    track('<b>低音</b>', [note(48, 0, 5), note(49, 17, 2)]),
  ],
}
const json = (value) => ({
  name: 'scale.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(value)),
})
const mid = (bytes) => ({ name: 'scale.mid', mimeType: 'audio/midi', buffer: Buffer.from(bytes) })
// Type 0, PPQN 96, 200 BPM, two channels with a 1-beat rest in the second.
const events = [0, 255, 81, 3, 4, 147, 224]
for (let i = 0; i < 20; i++) {
  events.push(0, 144, 61 + i, 96)
  if (i) events.push(0, 145, 48, 96)
  events.push(96, 128, 61 + i, 0)
  if (i) events.push(0, 129, 48, 0)
}
events.push(0, 255, 47, 0)
function midiFile(type, ...tracks) {
  const header = [77, 84, 104, 100, 0, 0, 0, 6, 0, type, 0, tracks.length, 0, 96]
  const chunks = tracks.flatMap((t) => [77, 84, 114, 107, 0, 0, t.length >> 8, t.length & 255, ...t])
  return mid([...header, ...chunks])
}
const midi = midiFile(0, events)
const multitrack = midiFile(1, events, [0, 153, 36, 96, 96, 137, 36, 0, 0, 255, 47, 0])

async function exercise(browser) {
  const p = await browser.newPage({ hasTouch: true, locale: 'zh-CN', viewport: { width: 1180, height: 850 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.route(/^https?:/, (r) => {
    errors.push('network')
    return r.abort()
  })
  p.setDefaultTimeout(5000)
  await p.goto(pathToFileURL(path.resolve(process.argv[2])).href)
  const tap = (id) => p.tap('#' + id)
  const text = (id) => p.locator('#' + id).innerText()
  const seek = (ms) =>
    p.locator('#filmScrub').evaluate((el, v) => {
      el.value = v
      el.dispatchEvent(new Event('input'))
    }, ms)
  async function load(file, apply = true) {
    await tap('rImport')
    await p.setInputFiles('#rFile', file)
    await p.waitForSelector('#rUse:enabled')
    if (apply) await tap('rUse')
  }
  const shot = async (name) => {
    if (process.env.REEL_SHOTS)
      await p.screenshot({ path: path.join(process.env.REEL_SHOTS, name + '.png'), fullPage: true })
  }
  for (const file of process.argv.slice(3)) {
    await load(path.resolve(file))
    assert.match(await text('span'), /4 小节/)
    assert.match(await text('rSource'), /32 音/)
  }
  await load(multitrack)
  assert.match(await text('rCurrent'), /C♯4 鼓36/)
  assert.equal(await p.locator('#rPart option').count(), 4)
  await p.selectOption('#rPart', '3')
  assert.match(await text('rCurrent'), /鼓36/)
  assert.doesNotMatch(await text('rCurrent'), /C♯4/)
  await seek(301)
  assert.match(await text('rCurrent'), /休止/)
  const native = {
    version: 3,
    title: '原生工程',
    bars: score.tempoMap.map((bpm, i) => ({ n: 4, d: 4, bpm, endBPM: score.tempoEnds[i] })),
    parts: score.tracks.map(({ name, notes }) => ({
      name,
      notes,
      instrument: 0,
      volume: 0.8,
      pan: 0,
      sendA: 0,
      sendB: 0,
      piano: 'concert',
      mute: false,
      solo: false,
    })),
  }
  await load(json(native))
  assert.match(await text('rTitle'), /原生工程/)
  assert.match(await text('rDuration'), /120–180 BPM · 7.0 秒/)
  await seek(6800)
  assert.match(await text('rCurrent'), /第 5 小节.*G♯5/)
  await load(
    json({
      title: '最长曲谱',
      bars: 64,
      bpm: 40,
      tracks: [track('终点', [note(32, 255)])],
    }),
  )
  assert.equal(await p.getAttribute('#filmScrub', 'max'), '384000')
  await seek(383500)
  assert.match(await text('rCurrent'), /第 64 小节.*G♯1/)
  await tap('rInstrument button:nth-child(2)')
  assert.match(await p.getAttribute('#film', 'aria-label'), /超出标准吉他音域/)
  await tap('rInstrument button:first-child')
  await load(json(score))
  assert.match(await text('rDuration'), /120–180 BPM · 7.0 秒/)
  assert.match(await text('rCurrent'), /C♯4 C3/)
  await shot('reel-whole')
  await seek(1635)
  assert.match(await text('rCurrent'), /第 2 小节.*F4 C3/)
  await p.selectOption('#rPart', '2')
  assert.doesNotMatch(await text('rCurrent'), /F4/)
  await seek(2550)
  assert.match(await text('rCurrent'), /休止/)
  await tap('rSpeed button:nth-child(3)')
  assert.equal(await p.inputValue('#filmScrub'), '5100')
  assert.match(await text('rDuration'), /60–90 BPM · 13.9 秒/)
  await tap('reelCheck')
  assert.match(await text('rSummarySelection'), /<b>低音<\/b>/)
  assert.equal(await p.locator('#rSummarySelection b').count(), 0)
  await tap('allowReel')
  await tap('close')
  await load(midi, false)
  await p.keyboard.press('Escape')
  assert.equal(await p.inputValue('#filmScrub'), '5100')
  assert.equal(await p.inputValue('#rPart'), '2')
  for (const invalid of [
    mid([77, 84]),
    json({}),
    json({ ...score, bars: 65 }),
    json({ ...score, tracks: [track('空轨', [])] }),
    json({ ...score, tracks: [track('密集', Array(129).fill(note(60, 0)))] }),
    mid(Buffer.alloc(8 * 1024 * 1024 + 1)),
  ]) {
    await tap('rImport')
    await p.setInputFiles('#rFile', invalid)
    await p.waitForSelector('#rFileStatus.gold')
    assert.match(await text('rFileStatus'), /当前内容已保留/)
    assert(await p.isDisabled('#rUse'))
    await tap('close')
    assert.equal(await p.inputValue('#filmScrub'), '5100')
    assert.equal(await p.inputValue('#rPart'), '2')
  }
  await tap('rSpeed button:first-child')
  await load(midi)
  assert.match(await text('rDuration'), /200 BPM · 6.0 秒/)
  assert.match(await text('span'), /5 小节/)
  assert.equal(await p.locator('#rPart option').count(), 3)
  await seek(5701)
  assert.match(await text('rCurrent'), /第 5 小节.*G♯5 C3/)
  await p.selectOption('#rPart', '1')
  assert.doesNotMatch(await text('rCurrent'), /C3/)
  await tap('rInstrument button:nth-child(2)')
  assert.match(await p.getAttribute('#film', 'aria-label'), /16 品/)
  await tap('rInstrument button:first-child')
  await tap('rSwitch')
  assert(await p.isVisible('#cuts'))
  await tap('rSwitch')
  assert.equal(await p.inputValue('#rPart'), '1')
  await seek(350)
  await tap('rPlay')
  await p.waitForTimeout(400)
  await tap('rPlay')
  assert(+(await p.inputValue('#filmScrub')) > 500)
  await seek(1700)
  await tap('reelCheck')
  assert(await p.isDisabled('#rReady'))
  await tap('allowReel')
  await tap('rReady')
  await p.waitForTimeout(300)
  await tap('rCancel')
  assert.equal(await p.inputValue('#filmScrub'), '1700')
  assert(!(await p.isVisible('#rVideo')))
  // Simulate a stalled renderer while audio keeps advancing. The clip
  // must be discarded, with the selection and playhead intact.
  await tap('reelCheck')
  await p.evaluate(() => {
    const raf = window.requestAnimationFrame
    window.requestAnimationFrame = (callback) => {
      window.requestAnimationFrame = raf
      return setTimeout(() => raf(callback), 1100)
    }
    document.querySelector('#rReady').click()
  })
  await p.waitForFunction(() => document.querySelector('#msg').textContent.includes('未能及时处理'))
  assert.equal(await p.inputValue('#filmScrub'), '1700')
  assert(!(await p.isVisible('#rVideo')))
  await tap('reelCheck')
  await tap('rReady')
  await p.waitForSelector('#rVideo', { timeout: 13000 })
  await p.waitForFunction(() => document.querySelector('#rVideo').readyState >= 2)
  assert.equal(await p.inputValue('#filmScrub'), '1700')
  assert.deepEqual(await p.locator('#rVideo').evaluate((v) => [v.videoWidth, v.videoHeight]), [720, 1280])
  // Check an actual decoded movie frame near the last note. G♯5 is
  // the fifth black-key boundary in the visible octave.
  const pixel = await p.locator('#rVideo').evaluate(async (v) => {
    const ready = new Promise((resolve, reject) => {
      v.onseeked = resolve
      setTimeout(() => reject(Error('Video seek timeout')), 3000)
    })
    v.currentTime = 5.88
    await ready
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    const ctx = c.getContext('2d')
    ctx.drawImage(v, 0, 0)
    return Array.from(ctx.getImageData(495, 930, 1, 1).data)
  })
  assert(pixel[1] > 165 && pixel[1] - pixel[0] > 55, JSON.stringify(pixel))
  const downloading = p.waitForEvent('download')
  await tap('rDownload')
  const movie = await downloading
  const data = await fs.readFile(await movie.path())
  assert(data.length > 10000)
  if (process.env.REEL_SHOTS) await movie.saveAs(path.join(process.env.REEL_SHOTS, 'scale.webm'))
  // Decode the actual export. Zero crossings at the beginning and end
  // verify pitch and the presence of the last note after bar four.
  const audio = await p.evaluate(async (b64) => {
    const ctx = new AudioContext()
    const buffer = await ctx.decodeAudioData(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer)
    const sample = buffer.getChannelData(0)
    function frequency(t) {
      const start = Math.floor(t * buffer.sampleRate),
        n = Math.round(0.14 * buffer.sampleRate)
      let count = 0
      for (let i = start; i < start + n; i++) if (sample[i] < 0 && sample[i + 1] >= 0) count++
      return Math.round(count / 0.14)
    }
    await ctx.close()
    return [buffer.duration, frequency(0.14), frequency(buffer.duration - 0.22)]
  }, data.toString('base64'))
  assert(
    Math.abs(audio[0] - 6) < 0.3 && Math.abs(audio[1] - 277) < 14 && Math.abs(audio[2] - 831) < 18,
    JSON.stringify(audio),
  )
  await tap('close')
  for (const width of [820, 390, 320]) {
    await p.setViewportSize({ width, height: 844 })
    await load(
      json({ ...score, title: '长标题'.repeat(30), tracks: [track('长声部'.repeat(30), [note(61, 0)])] }),
    )
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await shot('reel-long-' + width)
    await tap('rImport')
    assert(await p.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth))
    await tap('close')
  }
  assert.deepEqual(errors, [])
  console.log(
    'Reel v2 OK · MIDI, Studio, parts, ramp, rests, chromatic, cancellation, limits, complete movie audio',
    audio,
  )
}
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] })
  try {
    await exercise(browser)
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

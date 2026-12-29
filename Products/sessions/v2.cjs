// Local Chrome, synthetic stems, disabled output. No input devices, no external requests.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { readFile } = require('node:fs/promises')
const { resolve } = require('node:path')
const { pathToFileURL } = require('node:url')

function wav(name, seconds, hz, bits = 16, channels = 1, rate = 16000) {
  const frames = Math.round(seconds * rate),
    stride = (channels * bits) / 8
  const buffer = Buffer.alloc(44 + frames * stride)
  buffer.write('RIFF')
  buffer.writeUInt32LE(buffer.length - 8, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(bits === 32 ? 3 : 1, 20)
  buffer.writeUInt16LE(channels, 22)
  buffer.writeUInt32LE(rate, 24)
  buffer.writeUInt32LE(rate * stride, 28)
  buffer.writeUInt16LE(stride, 32)
  buffer.writeUInt16LE(bits, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(frames * stride, 40)
  let p = 44
  for (let i = 0; i < frames; i++) {
    const amp = 0.32 * Math.sin((2 * Math.PI * i * hz) / rate) * (0.5 + 0.5 * Math.sin((11 * i) / rate))
    for (let c = 0; c < channels; c++, p += bits / 8) {
      if (bits === 32) buffer.writeFloatLE(amp, p)
      else buffer.writeIntLE(Math.round(amp * 2 ** (bits - 1)), p, bits / 8)
    }
  }
  return { name, buffer, mimeType: 'audio/wav' }
}

async function main() {
  const { fromJSON, fromMidi } = await import('../../website/studio/score.js')
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--mute-audio', '--disable-audio-output'],
  })
  try {
    const c = await browser.newContext({
      locale: 'zh-CN',
      hasTouch: true,
      acceptDownloads: true,
      reducedMotion: 'reduce',
    })
    c.setDefaultTimeout(4600)
    const errors = []
    c.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
    await c.route(/^https?:/, (r) => {
      errors.push('network')
      return r.abort()
    })
    const set = await c.newPage()
    await set.goto(pathToFileURL(resolve(__dirname, '../../website/studio/set.html')).href)
    const p = await c.newPage()
    await p.addInitScript(() => {
      window.starts = []
      window.master = []
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        starts.push({ args, loop: this.loop, end: this.loopEnd, gain: this.testGain })
        return start.apply(this, args)
      }
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (dest, ...args) {
        if (this instanceof AudioBufferSourceNode) this.testGain = dest.gain
        if (dest === this.context.destination) {
          const a = this.context.createAnalyser()
          master.push(a)
          connect.call(this, a)
        }
        return connect.call(this, dest, ...args)
      }
      window.peak = () => {
        const a = master.at(-1)
        if (!a) return 0
        const data = new Float32Array(a.fftSize)
        a.getFloatTimeDomainData(data)
        return Math.max(...data.map(Math.abs))
      }
    })
    await p.goto(pathToFileURL(resolve(process.argv[2])).href)
    const tap = (s) => p.tap(s)
    const text = (s) => p.textContent(s)
    const download = async (s) => {
      const dl = p.waitForEvent('download')
      await tap(s)
      const file = await dl
      return {
        name: file.suggestedFilename(),
        buffer: await readFile(await file.path()),
        mimeType: 'application/json',
      }
    }
    async function layout(width, view) {
      await p.setViewportSize({ width, height: 844 })
      const overflow = await p.evaluate(() =>
        Math.max(
          document.documentElement.scrollWidth - innerWidth,
          ...Array.from(document.querySelectorAll('dialog[open]')).map((d) => d.scrollWidth - d.clientWidth),
        ),
      )
      assert(overflow <= 1, view + ' at ' + width + ' overflow ' + overflow)
      if (process.env.SESSIONS_SCREEN_DIR) {
        await p.evaluate(() => window.scrollTo(0, 0))
        await p.waitForTimeout(100)
        await p.screenshot({
          path: resolve(process.env.SESSIONS_SCREEN_DIR, view + '-' + width + '.png'),
          fullPage: true,
        })
      }
    }
    const widths = [320, 390, 610, 820, 1180]
    for (const w of widths) await layout(w, 'initial')
    await tap('#sesLibrary')
    const ids = await p.locator('[data-study]').evaluateAll((els) => els.map((el) => el.dataset.study))
    assert(ids.length >= 6)
    for (const w of widths) await layout(w, 'library')
    await p.keyboard.press('Escape')
    const unique = new Set()
    let saved
    for (const id of ids) {
      await tap('#sesLibrary')
      await tap('[data-study="' + id + '"]')
      const title = await text('.sesTitle h1')
      assert.equal(await p.locator('#sesBars button').count(), 4)
      const notes = []
      for (let i = 0; i < 4; i++) {
        await tap('#sesBars [data-index="' + i + '"]')
        for (let n = 0; n < 8; n++) {
          const target = await p.locator('#sesKeyboard .pressed').getAttribute('data-midi')
          notes.push(+target)
          await p.keyboard.press('asdfghj'[[60, 62, 64, 65, 67, 69, 71].indexOf(+target)])
        }
        assert.match(await text('#status'), /全部弹对/)
      }
      unique.add(notes.join(','))
      await tap('#sesFaster')
      const bpm = parseInt(await text('#sesBpm'))
      const bar = Number(await text('#sesBars [aria-pressed=true]'))
      await tap('#sesExport')
      if (id === ids[0]) {
        await layout(320, 'export')
        await layout(820, 'export')
      }
      const json = await download('#sesJson')
      const midi = await download('#sesMidi')
      assert.match(json.name, /\.json$/)
      assert.match(midi.name, /\.mid$/)
      for (const doc of [fromJSON(json.buffer.toString()), fromMidi(midi.buffer)]) {
        assert.deepEqual(doc.warnings, [])
        assert.equal(doc.score.title, title)
        assert.equal(doc.score.bars, 4)
        assert(Math.abs(doc.score.bpm - bpm) < 0.001)
        const line = doc.score.tracks[0].notes
        assert.deepEqual(
          line.map((n) => n.pitch),
          notes,
        )
        assert(line.every((n, i) => n.start === i * 0.5 && n.duration === 0.5))
      }
      const handout = await download('#sesHandout')
      assert.match(handout.name, /\.bunlaset$/)
      await set.setInputFiles('#setFile', handout)
      await set.waitForFunction(
        (s) =>
          document.querySelector('h1').textContent === s &&
          document.querySelector('.song .label').textContent.includes('只读'),
        title,
      )
      assert.equal(await set.textContent('#bar'), String(bar))
      assert((await set.textContent('#tempo')).includes(bpm + ' BPM'))
      assert((await set.textContent('#cue p')).includes('4'))
      await tap('#close')
      if (id === ids[1]) saved = await download('#saveStudy')
    }
    assert.equal(unique.size, ids.length)
    await tap('#sesLibrary')
    await tap('[data-study="' + ids[1] + '"]')
    assert.match(await text('#sesPitch'), /8 \/ 8/)
    await tap('#sesSlower')
    await tap('#restart')
    await p.setInputFiles('#studyFile', saved)
    await tap('#restoreStudy')
    assert.match(await text('#sesPitch'), /8 \/ 8/)
    assert.equal(parseInt(await text('#sesBpm')), JSON.parse(saved.buffer).tempo)
    await tap('#sesSource [data-index="1"]')
    for (const w of widths) await layout(w, 'local')
    const tracks = [
      wav('01-Left.wav', 3.2, 208),
      wav('02-<b>test</b>-abcdefghijklmnopqrstuvwxyz-很长很长的分轨名称.wav', 2.4, 315, 24, 2, 44100),
      wav('03-Right.wav', 2.8, 522, 32, 1, 48000),
    ]
    const load = (files) => p.setInputFiles('#stemFiles', files)
    await load(tracks)
    for (const w of widths) await layout(w, 'confirm')
    await tap('#stemConfirm')
    assert.equal(await p.locator('.stemRow').count(), 3)
    assert.equal(await p.locator('.stemName bdi b').count(), 0)
    assert.equal(await p.locator('#stemSeek').getAttribute('max'), '2.4')
    await tap('#stemRow1 .solo')
    await p.locator('#level1').press('ArrowLeft')
    assert.equal(await text('#stemRow1 output'), '79%')
    for (const w of widths) await layout(w, 'stems')
    const last = () => p.evaluate(() => starts.slice(-3).map((s) => s.gain.value))
    await tap('#stemPlay')
    await p.waitForFunction(() => peak() > 0.005)
    const starts = await p.evaluate(() => window.starts.slice(-3).map((s) => s.args))
    assert.equal(starts.length, 3)
    assert(starts.every((a) => a[0] === starts[0][0] && !a[1] && a[2] === 2.4))
    assert.deepEqual(
      (await last()).map((n) => Math.round(100 * n)),
      [0, 79, 0],
    )
    await tap('#stemRow1 .mute')
    await p.waitForFunction(() => peak() < 0.0001)
    assert.match(await text('#stemMix'), /全部静音/)
    await tap('#stemReset')
    await p.waitForFunction(() => peak() > 0.005)
    await tap('#stemPlay')
    const paused = await p.inputValue('#stemSeek')
    assert(+paused > 0)
    await tap('#stemRow0 .mute')
    await load(tracks.slice(0, 2))
    await p.locator('#stemConfirm:enabled').waitFor()
    await p.keyboard.press('Escape')
    await load([tracks[0], { ...tracks[2], buffer: Buffer.from('broken') }])
    await p.waitForFunction(() => document.querySelector('#stemProgress').textContent.includes('无法读取'))
    await tap('#close')
    await load([tracks[0]])
    assert.match(await text('#stemStatus'), /2–8/)
    assert.equal(await p.inputValue('#stemSeek'), paused)
    assert.equal(await p.locator('.stemRow').count(), 3)
    assert.equal(await p.locator('#stemRow0 .mute').getAttribute('aria-pressed'), 'true')
    await tap('#stemLoop')
    await tap('#stemPlay')
    await p.waitForFunction(() => starts.at(-1).loop)
    assert(await p.evaluate(() => starts.slice(-3).every((s) => s.args[1] > 0 && s.loop && s.end === 2.4)))
    await p.locator('#stemSeek').press('End')
    await p.locator('#stemSeek').press('ArrowLeft')
    await tap('#stemPlay')
    await p.waitForFunction(() => +document.querySelector('#stemSeek').value < 0.5)
    await tap('#stemStop')
    assert.equal(await p.inputValue('#stemSeek'), '0')
    await tap('#stemPlay')
    await p.waitForFunction(() => peak() > 0.002)
    await p.keyboard.press('a')
    await tap('#stemKeyboard [data-midi="67"]')
    assert.equal(await p.locator('#stemPlay').getAttribute('aria-label'), '暂停分轨')
    for (let j = 0; j < 4; j++) await p.locator('#stemSeek').press('ArrowRight')
    await p.waitForFunction(() => peak() > 0.002)
    await p.locator('#stemSeek').press('Escape')
    assert.equal(await p.inputValue('#stemSeek'), '0')
    await p.waitForFunction(() => peak() < 0.00001)
    const bad = wav('bad-float.wav', 0.5, 440, 32)
    bad.buffer.writeFloatLE(Infinity, 44)
    await load([tracks[0], bad])
    await p.waitForFunction(() => document.querySelector('#stemProgress').textContent.includes('无法读取'))
    await tap('#close')
    assert.equal(await p.locator('.stemRow').count(), 3)
    await load(tracks.slice(1))
    await tap('#stemConfirm')
    assert.equal(await p.locator('.stemRow').count(), 2)
    await tap('#stemPlay')
    await tap('#sesSource [data-index="0"]')
    assert.equal(await p.locator('#stemPlay').getAttribute('aria-label'), '播放分轨')
    assert.match(await text('#sesPitch'), /8 \/ 8/)
    await tap('#sesSource [data-index="1"]')
    const stem = wav('synth.wav', 0.35, 440)
    await p.evaluate((bytes) => {
      const dataTransfer = new DataTransfer()
      for (let i = 0; i < 8; i++)
        dataTransfer.items.add(new File([Uint8Array.from(bytes)], 'track-' + i + '.wav'))
      document
        .querySelector('#sesLocal')
        .dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
    }, Array.from(stem.buffer))
    await tap('#stemConfirm')
    assert.equal(await p.locator('.stemRow').count(), 8)
    await p.setViewportSize({ width: 320, height: 640 })
    await tap('#stemRow7 .solo')
    assert.match(await text('#stemMix'), /1 \/ 8/)
    await tap('#stemPlay')
    await p.waitForFunction(() => peak() > 0.001)
    await p.waitForFunction(() => document.querySelector('#stemState').textContent.includes('起点'))
    await tap('#stemPlay')
    await p.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    assert.equal(await p.locator('#stemPlay').getAttribute('aria-label'), '播放分轨')
    await p.waitForFunction(() => peak() < 0.00001)
    assert.deepEqual(errors, [])
    console.log(
      'Sessions v2 OK · ' +
        ids.length +
        ' studies × 4 bars, progress, Studio JSON/MIDI, Set, PCM WAV, aligned transport, mute/solo/gain, loop, cancel, replace',
    )
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

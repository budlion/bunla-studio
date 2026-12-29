// Requires Playwright from website/node_modules. No capture, speaker output or input files.
const { chromium } = require('playwright')
const fs = require('node:fs/promises')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--disable-audio-output'] })
  try {
    const p = await browser.newPage({ hasTouch: true, locale: 'zh-CN', acceptDownloads: true })
    const errors = []
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('network')
    })
    p.setDefaultTimeout(4500)
    const url = pathToFileURL(path.resolve(process.argv[2])).href
    await p.addInitScript(() => {
      window.signal = { sources: [], pans: [], peak: 0 }
      const start = AudioScheduledSourceNode.prototype.start
      AudioScheduledSourceNode.prototype.start = function (...args) {
        signal.sources.push(args[0])
        return start.apply(this, args)
      }
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (dest, ...args) {
        if (this instanceof StereoPannerNode) signal.pans.push(this.pan)
        if (dest === this.context.destination) {
          const analyser = this.context.createAnalyser()
          connect.call(this, analyser)
          const levels = new Float32Array(analyser.fftSize)
          setInterval(() => {
            analyser.getFloatTimeDomainData(levels)
            signal.peak = Math.max(...levels.map(Math.abs), signal.peak)
          }, 25)
        }
        return connect.call(this, dest, ...args)
      }
    })
    await p.goto(url)
    const tap = (s) => p.tap(s)
    const text = (s) => p.innerText(s)
    const mode = (i) => tap('#sesTools button[data-index="' + i + '"]')
    const file = (data) =>
      p.setInputFiles('#studyFile', { name: 'a.bunlasession', mimeType: 'application/json', buffer: data })
    for (const width of [1180, 820, 390, 320]) {
      await p.setViewportSize({ width, height: 844 })
      for (let i = 0; i < 4; i++) {
        await mode(i)
        assert((await p.evaluate(() => document.documentElement.scrollWidth)) <= width)
      }
    }
    await p.setViewportSize({ width: 390, height: 844 })
    await mode(0)
    await tap('[data-midi="60"]')
    assert.match(await text('#status'), /再试一次/)
    await tap('[data-midi="64"]')
    assert.match(await text('#sesPitch'), /1 \/ 8/)
    for (const c of 'fghjhgf') await p.keyboard.press(c)
    assert.match(await text('#status'), /全部弹对/)
    await p.waitForFunction(() => signal.peak > 0)
    await tap('#sesBars [data-index="2"]')
    await tap('#sesFaster')
    const check = async () => assert.equal(await text('#sesHere'), '第 23 小节 · 80 BPM')
    await check()
    await tap('#sesNext')
    await tap('#sesMute')
    await check()
    assert.equal(await text('#sesMute'), '恢复旋律')
    await tap('#sesRun')
    await p.waitForFunction(() => document.querySelector('.sesLane i.hit'))
    await tap('#sesRun')
    await tap('#sesNext')
    await check()
    await tap('#sesRun')
    await p.waitForTimeout(250)
    const pans = await p.evaluate(() => signal.pans.map((v) => v.value))
    assert(pans.some((x) => x < 0) && pans.some((x) => x > 0))
    await tap('#sesMix button')
    assert.match(await text('#sesAudioTip'), /中央/)
    await tap('#sesNext')
    await check()
    assert.match(await text('#sesStage'), /从第 21 小节/)
    await tap('#sesRun')
    await p.waitForFunction(() => document.querySelector('#readout').textContent === '还有 8 拍')
    await tap('#sesRun')
    await p.waitForTimeout(830)
    assert.equal(await p.locator('.sesCount i.hit').count(), 0)
    const dl = p.waitForEvent('download')
    await tap('#saveStudy')
    const data = await fs.readFile(await (await dl).path())
    assert.equal(JSON.parse(data).mode, 3)
    await tap('#sesSlower')
    await file(Buffer.from('{"spec":"other"}'))
    await p.waitForSelector('#msg:not([hidden])')
    assert.match(await text('#sesHere'), /76 BPM/)
    await file(data)
    await tap('#close')
    assert.match(await text('#sesHere'), /76 BPM/)
    await file(data)
    await tap('#restoreStudy')
    await check()
    await tap('#sesRun')
    await p.waitForFunction(
      () => document.querySelector('#status').textContent.includes('进场 · 第 23 小节'),
      null,
      { timeout: 8500 },
    )
    await p.waitForFunction(() => document.querySelector('#status').textContent.includes('已结束'), null, {
      timeout: 4500,
    })
    assert.deepEqual(errors, [])
    await p.addInitScript(() => {
      window.AudioContext = window.webkitAudioContext = undefined
    })
    await p.reload()
    await tap('#sesRun')
    assert.match(await text('#status'), /无法播放/)
    assert.equal(await p.locator('#sesRun').getAttribute('aria-label'), '播放本小节')
    console.log(
      'Sessions OK · keyboard, touch, signal, panning, two-bar count, stop, progress validation, no audio',
    )
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

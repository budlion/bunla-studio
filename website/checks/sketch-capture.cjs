// SPDX-License-Identifier: Apache-2.0
// Local Sketch only. Synthetic streams + the browser's real MediaRecorder & WAV decoder.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

const url = pathToFileURL(process.argv[2] || path.join(__dirname, '../studio/sketch.html')).href
const out = process.env.BUNLA_TEST_DIR
const errors = []
async function screenshot(page, name) {
  if (out) await page.screenshot({ path: path.join(out, 'sketch-' + name + '.png'), fullPage: true })
}

function fixtures(wav) {
  const fixture = (window.fixture = { asked: 0, tracks: [], mode: 'ok', events: [] })
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {
      getUserMedia: async ({ audio, video }) => {
        fixture.asked++
        if (audio !== true || video !== false) throw new Error('Only audio capture is allowed')
        if (fixture.mode === 'deny') throw new DOMException('Denied', 'NotAllowedError')
        if (fixture.mode === 'delay') await new Promise((resolve) => (fixture.grant = resolve))
        const context = new AudioContext()
        const sink = context.createMediaStreamDestination()
        const oscillator = context.createOscillator()
        oscillator.connect(sink)
        oscillator.start()
        fixture.tracks.push(...sink.stream.getTracks())
        sink.stream.getAudioTracks()[0].addEventListener('ended', () => context.close())
        return sink.stream
      },
    },
  })
  Object.defineProperty(navigator, 'canShare', { value: ({ files }) => files.length === 1 })
  Object.defineProperty(navigator, 'share', {
    value: async ({ files }) => {
      const file = files[0]
      fixture.events.push([file.name, file.type, file.size])
      if (fixture.mode === 'abort') throw new DOMException('Cancelled', 'AbortError')
    },
  })
  if (!wav) return
  const postMessage = async (message) => {
    fixture.events.push(message.command)
    if (message.command === 'record') {
      if (fixture.mode === 'deny') return { status: 'denied' }
      dispatchEvent(new CustomEvent('bunlaRecording', { detail: message.id }))
      return new Promise((resolve) => (fixture.answer = resolve))
    }
    if (message.command === 'cancel') return fixture.answer({ status: 'cancelled' })
    if (message.command === 'stop') return fixture.answer({ status: 'stopped', wav })
    fixture.export = message
    return fixture.mode === 'abort' ? 'cancelled' : 'completed'
  }
  window.webkit = { messageHandlers: { bunlaSketch: { postMessage } } }
}

async function pageFor(browser, wav) {
  const page = await browser.newPage({
    hasTouch: true,
    locale: 'en-US',
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
  })
  page.setDefaultTimeout(7000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const target = new URL(route.request().url())
    if (['file:', 'blob:', 'data:'].includes(target.protocol)) return route.continue()
    errors.push(target.hostname)
    return route.abort()
  })
  await page.addInitScript(fixtures, wav)
  await page.goto(url)
  return page
}

const mode = (p, value) => p.evaluate((x) => (window.fixture.mode = x), value)
const status = (p, text) =>
  p.waitForFunction((t) => document.querySelector('#status').textContent.includes(t), text)
const released = (p) => p.waitForFunction(() => fixture.tracks.every((t) => t.readyState === 'ended'))
const bounds = (p) => p.textContent('#bounds')
async function record(p) {
  await p.tap('#record')
  await p.waitForSelector('#stopRecording:enabled')
  assert(await p.isDisabled('#add'))
  assert(await p.locator('.layout').evaluate((el) => el.inert))
}
async function elapsed(p) {
  await p.waitForFunction(() => document.querySelector('#captureTime').textContent >= '00:00.6')
}
async function fits(p) {
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
}
async function browserFlow(browser, wav) {
  const p = await pageFor(browser)
  await screenshot(p, 'ready')
  await p.setInputFiles('#audioFiles', { name: 'synthetic.wav', mimeType: 'audio/wav', buffer: wav })
  await p.waitForSelector('.take')
  await p.focus('#in')
  await p.keyboard.press('ArrowRight')
  const original = await bounds(p)
  assert.equal(original, '0.1 – 1.0 s')
  assert.equal(await p.evaluate(() => fixture.asked), 0)
  await p.evaluate(() => {
    fixture.recorder = window.MediaRecorder
    window.MediaRecorder = undefined
  })
  await p.tap('#record')
  await status(p, 'Recording unavailable')
  assert.equal(await p.evaluate(() => fixture.asked), 0)
  await p.evaluate(() => (window.MediaRecorder = fixture.recorder))
  await mode(p, 'deny')
  await p.tap('#record')
  await status(p, 'Allow microphone')
  assert.equal(await bounds(p), original)
  await mode(p, 'delay')
  await p.tap('#record')
  await p.waitForFunction(() => !!fixture.grant)
  await p.tap('#cancelRecording')
  await p.evaluate(() => fixture.grant())
  await p.waitForFunction(() => fixture.tracks.length === 1)
  await released(p)
  assert.equal(await bounds(p), original)
  await mode(p, 'ok')
  await p.evaluate(() => {
    window.MediaRecorder = class {
      constructor() {
        throw new Error('unsupported codec')
      }
    }
  })
  await p.tap('#record')
  await status(p, 'No take')
  await released(p)
  assert.equal(await bounds(p), original)
  await p.evaluate(() => (window.MediaRecorder = fixture.recorder))
  await record(p)
  await p.keyboard.press('Escape')
  await released(p)
  assert.equal(await bounds(p), original)
  console.log(
    'PASS unsupported recorder, denied and late permission, codec failure, live cancellation and release',
  )

  await record(p)
  await elapsed(p)
  for (const width of [320, 390, 820, 1180]) {
    await p.setViewportSize({ width, height: width === 320 ? 568 : 844 })
    await fits(p)
    const button = await p.locator('#stopRecording').boundingBox()
    assert(button.width >= 44 && button.height >= 44 && button.y + button.height <= p.viewportSize().height)
    if (width === 390) await screenshot(p, 'recording')
  }
  await p.tap('#stopRecording')
  await released(p)
  await p.waitForSelector('.take:nth-child(2)[aria-pressed=true]')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.focus('#in')
  await p.keyboard.press('ArrowRight')
  const trimmed = await bounds(p)
  assert.match(trimmed, /^0\.1 – /)
  await p.tap('#listen')
  await p.waitForSelector('#listen[aria-pressed=true]')
  await p.tap('#toStudio')
  assert.equal(await p.getAttribute('#listen', 'aria-pressed'), 'false')
  await p.fill('#dest', '7')
  await mode(p, 'abort')
  await p.tap('#share')
  await p.waitForFunction(() => document.querySelector('#problem').textContent.includes('Cancelled'))
  assert.equal(await bounds(p), trimmed)
  const [download] = await Promise.all([p.waitForEvent('download'), p.tap('#save')])
  const data = fs.readFileSync(await download.path())
  assert.equal(download.suggestedFilename(), 'Bunla-Sketch-T2-B7.wav')
  assert.deepEqual(await p.evaluate(() => fixture.events), [
    [download.suggestedFilename(), 'audio/wav', data.length],
  ])
  assert.equal(data.toString('ascii', 0, 4), 'RIFF')
  assert.equal(data.readUInt32LE(24), 48000)
  assert.equal(data.readUInt16LE(34), 16)
  assert(data.length > 20000 && data.subarray(44).some((x) => x !== 0))
  await p.tap('#toStudio')
  await mode(p, 'ok')
  await p.tap('#share')
  await status(p, 'Share requested')
  await p.tap('.take:first-child')
  assert.equal(await bounds(p), original)
  console.log('PASS real browser recording, trim, audition, cancelled + completed sharing and WAV download')

  await p.evaluate(() => {
    const decode = OfflineAudioContext.prototype.decodeAudioData
    OfflineAudioContext.prototype.decodeAudioData = function () {
      OfflineAudioContext.prototype.decodeAudioData = decode
      throw new Error('decoder failure')
    }
  })
  await record(p)
  await elapsed(p)
  await p.tap('#stopRecording')
  await status(p, 'No take')
  await released(p)
  assert.equal(await bounds(p), original)
  await record(p)
  await elapsed(p)
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await status(p, 'Interrupted')
  await released(p)
  await p.waitForSelector('.take:nth-child(3)[aria-pressed=true]')
  const count = await p.evaluate(() => fixture.asked)
  await p.tap('#record')
  await status(p, 'three takes')
  assert.equal(await p.evaluate(() => fixture.asked), count)
  await p.tap('.take:nth-child(2)')
  assert.equal(await bounds(p), trimmed)
  await p.tap('#language')
  await fits(p)
  await screenshot(p, 'takes')
  await p.close()
  console.log('PASS decoder failure, interrupted recording retained, 3-take cap and independent selections')
}

async function nativeFlow(browser, wav) {
  const p = await pageFor(browser, wav.toString('base64'))
  await mode(p, 'deny')
  await p.tap('#record')
  await status(p, 'Allow microphone')
  await mode(p, 'ok')
  await record(p)
  await p.tap('#cancelRecording')
  assert.equal(await p.locator('.take').count(), 0)
  await record(p)
  await p.tap('#stopRecording')
  await p.waitForSelector('.take')
  assert.equal(await bounds(p), '0.0 – 1.0 s')
  await p.focus('#in')
  await p.keyboard.press('ArrowRight')
  await p.tap('#toStudio')
  await p.fill('#dest', '512')
  await mode(p, 'abort')
  await p.tap('#share')
  await p.waitForFunction(() => document.querySelector('#problem').textContent.includes('Cancelled'))
  await mode(p, 'ok')
  await p.tap('#save')
  await status(p, 'Save requested')
  assert.deepEqual(await p.evaluate(() => fixture.events), [
    'record',
    'record',
    'cancel',
    'record',
    'stop',
    'share',
    'save',
  ])
  assert.equal(await p.evaluate(() => fixture.asked), 0)
  const file = await p.evaluate(() => fixture.export)
  assert.equal(file.name, 'Bunla-Sketch-T1-B512.wav')
  const bytes = Buffer.from(file.wav, 'base64')
  assert.equal(bytes.length, 44 + 43200 * 2)
  assert.equal(bytes.readUInt32LE(24), 48000)
  assert.equal(await bounds(p), '0.1 – 1.0 s')
  await p.close()
  console.log(
    'PASS simulated iOS bridge, native permission, take injection, selected WAV transfer and cancel',
  )
}

// Optional wall-clock test of the native browser encoder and the 120 s ceiling.
async function durationFlow(browser) {
  const p = await pageFor(browser)
  await record(p)
  await p.waitForFunction(() => document.querySelector('#capturing').open === false, null, {
    timeout: 145000,
  })
  await released(p)
  assert.match(await p.textContent('#status'), /two-minute limit/)
  assert.match(await p.textContent('#status'), /90 s/)
  assert.equal(await bounds(p), '0.0 – 90.0 s')
  assert.match(await p.textContent('.take small'), /^(01:59|02:00)/)
  await screenshot(p, 'limit')
  await p.close()
  console.log('PASS two-minute automatic stop, release and 90 s excerpt')
}

async function main() {
  await import('../studio/sketch-pcm.js')
  const samples = Float32Array.from({ length: 48000 }, (_, i) => Math.sin(i / 17) * 0.25)
  const wav = Buffer.from(
    globalThis.SketchPCM.wav(
      { length: samples.length, sampleRate: 48000, numberOfChannels: 1, getChannelData: () => samples },
      0,
      1,
    ),
  )
  const browser = await chromium.launch({
    ...(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'chrome' }),
    args: ['--mute-audio', '--disable-background-networking', '--use-fake-device-for-media-stream'],
  })
  try {
    if (process.env.BUNLA_TEST_LONG) await durationFlow(browser)
    await browserFlow(browser, wav)
    await nativeFlow(browser, wav)
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

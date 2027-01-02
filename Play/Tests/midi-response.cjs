// SPDX-License-Identifier: Apache-2.0
// node Play/Tests/midi-response.cjs [optional pre-change offline HTML]
// Probe the native message boundary, never a real MIDI or audio device.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function measure(browser, file, baseline) {
  const page = await browser.newPage()
  await page.addInitScript(() => {
    window.webkit = { messageHandlers: { playMidi: { postMessage(message) {
      if (message.type === 'list')
        queueMicrotask(() => window.playMidiDevices([{ id: 'fixture', name: 'Test keyboard' }]))
    } } } }
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest instanceof AudioDestinationNode) return dest
      return connect.call(this, dest, ...args)
    }
    window.probe = { buffers: 0, starts: [] }
    for (const [proto, method, record] of [
      [BaseAudioContext.prototype, 'createBuffer', () => probe.buffers++],
      [AudioBufferSourceNode.prototype, 'start', () => probe.starts.push(performance.now())],
    ]) {
      const original = proto[method]
      proto[method] = function (...args) {
        record()
        return original.apply(this, args)
      }
    }
  })
  await page.goto(pathToFileURL(file).href)
  await page.evaluate(() => window.bunlaActivateMIDI())
  await page.waitForFunction(() => document.getElementById('input').value === 'fixture')
  // Idle preparation should never trigger a voice. No assertions on elapsed
  // time, since this includes VM warmup and depends on the test machine.
  if (!baseline) await page.waitForFunction(() => probe.buffers > 0)
  await page.waitForTimeout(650)
  const result = await page.evaluate(async () => {
    const send = (...data) => playMidiReceive('fixture', data, Date.now())
    const keys = [60, 64, 66, 70]
    const before = probe.buffers
    const silent = probe.starts.length === 0
    const observer = new MutationObserver(() => {})
    observer.observe(document.getElementById('voices'), { childList: true })
    const start = performance.now()
    for (const key of keys) send(144, key, 96)
    const firstMs = probe.starts[0] - start
    const scheduled = probe.starts.length
    const held = BunlaPlay.notes.length
    const decodedOnPress = probe.buffers - before
    const inlinePaints = observer.takeRecords().length
    observer.disconnect()
    await new Promise(requestAnimationFrame)
    const displayed = parseInt(document.getElementById('voices').textContent, 10)
    send(176, 64, 127)
    for (const key of keys) send(128, key, 0)
    const sustained = BunlaPlay.notes.filter(n => n.held).length
    send(176, 64, 0)
    const released = BunlaPlay.notes.length
    send(144, 60, 96)
    playMidiDevices([])
    send(144, 63, 96)
    return { silent, before, firstMs, decodedOnPress, inlinePaints, scheduled,
      held, displayed, sustained, released, disconnected: BunlaPlay.notes.length }
  })
  await page.close()
  console.log(baseline ? 'baseline' : 'candidate', JSON.stringify(result))
  assert.equal(result.silent, true)
  for (const key of ['scheduled', 'held', 'displayed', 'sustained']) assert.equal(result[key], 4, key)
  assert.equal(result.released, 0)
  assert.equal(result.disconnected, 0)
  if (!baseline) {
    assert.equal(result.decodedOnPress, 0)
    assert.equal(result.inlinePaints, 0)
  }
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH || undefined,
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  try {
    if (process.argv[2]) await measure(browser, process.argv[2], true)
    await measure(browser, path.join(__dirname, '../Bundle/index.html'), false)
  } finally {
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })

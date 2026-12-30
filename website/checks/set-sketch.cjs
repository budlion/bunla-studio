// SPDX-License-Identifier: Apache-2.0
// Run from the repo with Playwright available. No microphone, remote services or real files.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http')
const { pathToFileURL } = require('node:url')
const root = path.resolve(__dirname, '..'),
  out = process.env.BUNLA_TEST_DIR
const errors = []
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
}
const server = http.createServer((req, res) => {
  let name = new URL(req.url, 'http://localhost').pathname
  if (name.endsWith('/')) name += 'index.html'
  const target = path.resolve(root, '.' + name)
  if (!target.startsWith(root + path.sep) || !/^\/(play|studio)\//.test(name)) {
    res.writeHead(404)
    res.end()
    return
  }
  fs.readFile(target, (err, data) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(name)] || 'application/octet-stream' })
    res.end(err ? '' : data)
  })
})
// Deterministic stereo test frames. Mark the two excluded regions at full scale.
function fixture(n, seconds) {
  const frames = 48000 * seconds,
    bytes = frames * 4,
    buf = Buffer.alloc(44 + bytes)
  buf.write('RIFF')
  buf.writeUInt32LE(bytes + 36, 4)
  buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(2, 22)
  buf.writeUInt32LE(48000, 24)
  buf.writeUInt32LE(192000, 28)
  buf.writeUInt16LE(4, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(bytes, 40)
  for (let i = 0; i < frames; i++) {
    const level =
      i < 4800 || i >= frames - 4800
        ? 32767
        : Math.round((0.4 + 0.3 * Math.sin(i / 2000) + 0.18 * Math.cos(i / 530)) * 18000)
    buf.writeInt16LE(level, 44 + 4 * i)
    buf.writeInt16LE(-n * 100, 46 + 4 * i)
  }
  return { name: 'private-' + n + '.wav', mimeType: 'audio/wav', buffer: buf }
}
async function shot(p, name) {
  if (out) await p.screenshot({ path: path.join(out, name + '.png'), fullPage: true })
}
async function fits(p) {
  const sizes = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  assert(sizes[0] <= sizes[1], p.url() + ' overflow ' + sizes)
}
async function download(p, selector) {
  const [file] = await Promise.all([p.waitForEvent('download'), p.click(selector)])
  return { name: file.suggestedFilename(), buffer: fs.readFileSync(await file.path()) }
}
async function sketch(p, url, width) {
  await p.goto(url)
  await p.waitForSelector('#pick')
  await fits(p)
  const files = [fixture(1, 1.5), fixture(2, 1), fixture(3, 2)]
  // Delay a real decode so that a subsequent drop cannot steal an in-flight selection.
  if (width === 390)
    await p.evaluate(() => {
      const original = OfflineAudioContext.prototype.decodeAudioData
      OfflineAudioContext.prototype.decodeAudioData = async function (bytes) {
        OfflineAudioContext.prototype.decodeAudioData = original
        await new Promise((resolve) => {
          window.releaseTake = resolve
        })
        return original.call(this, bytes)
      }
    })
  await p.setInputFiles('#audioFiles', files)
  if (width === 390) {
    await p.waitForFunction(() => window.releaseTake !== undefined)
    assert(await p.isDisabled('#add'))
    assert(await p.locator('.layout').evaluate((el) => el.inert))
    await p.setInputFiles('#audioFiles', fixture(4, 1.5))
    await p.evaluate(() => window.releaseTake())
  }
  await p.waitForSelector('.take:nth-child(3)[aria-pressed=true]')
  const tap = (sel) => p.tap(sel)
  await tap('.take:nth-child(2)')
  const bounds = () => p.textContent('#bounds')
  assert.equal(await bounds(), '0.0 – 1.0 s')
  if (width === 390) {
    const cdp = await p.context().newCDPSession(p)
    const rect = await p.locator('#wave').boundingBox()
    const contact = async (type, fraction) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          fraction === null ? [] : [{ x: rect.x + rect.width * fraction, y: rect.y + rect.height / 2 }],
      })
    await contact('touchStart', 0)
    await contact('touchMove', 0.1)
    await contact('touchEnd', null)
    await cdp.detach()
  } else {
    await p.focus('#in')
    await p.keyboard.press('ArrowRight')
  }
  await tap('#nudgeOut')
  await tap('#minus')
  await tap('#apply')
  assert.equal(await bounds(), '0.1 – 0.9 s')
  await tap('.take:nth-child(1)')
  assert.equal(await bounds(), '0.0 – 1.5 s')
  await tap('.take:nth-child(2)')
  assert.equal(await bounds(), '0.1 – 0.9 s')
  await fits(p)
  if (width === 390 || width === 1180) await shot(p, 'sketch' + width)
  await tap('#listen')
  await p.waitForSelector('#listen[aria-pressed=true]')
  await p.evaluate(() => window.dispatchEvent(new Event('blur')))
  assert.equal(await p.getAttribute('#listen', 'aria-pressed'), 'false')
  await tap('#range button:first-child')
  await tap('#toStudio')
  await p.fill('#dest', '513')
  assert(await p.isDisabled('#save'))
  await tap('#cancel')
  assert.equal(await bounds(), '0.1 – 0.9 s')
  await tap('#toStudio')
  await p.fill('#dest', '4')
  if (width === 390) await shot(p, 'review390')
  const wav = await download(p, '#save')
  assert.equal(wav.name, 'Bunla-Sketch-T2-B4.wav')
  const b = wav.buffer
  assert.equal(b.length, 44 + 38400 * 4)
  assert.equal(b.readUInt32LE(24), 48000)
  assert.equal(b.readUInt16LE(22), 2)
  for (let i = 44; i < b.length; i += 4) {
    assert(Math.abs(b.readInt16LE(i) - files[1].buffer.readInt16LE(i + 4800 * 4)) <= 1)
    assert.equal(b.readInt16LE(i + 2), -200)
  }
  if (out) fs.writeFileSync(path.join(out, wav.name), b)
  await tap('#menu')
  await tap('#remove')
  await p.setInputFiles('#audioFiles', {
    name: 'invalid.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from('bad'),
  })
  await p.waitForFunction(() => !document.querySelector('#add').disabled)
  assert.equal(await p.locator('.take').count(), 2)
  await tap('#language')
  await fits(p)
  if (width === 390) {
    await p.focus('#in')
    await p.keyboard.press('ArrowRight')
    await p.reload()
    await p.waitForSelector('#pick')
    await p.setInputFiles('#audioFiles', files[2])
    await p.waitForSelector('.take')
    if (await p.evaluate(() => !!crypto.subtle)) assert.equal(await bounds(), '0.1 – 2.0 s')
  }
  console.log('PASS Sketch', width)
}
async function set(p, url, width) {
  await p.goto(url)
  await p.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start
    window.setBuffers = []
    AudioBufferSourceNode.prototype.start = function (...args) {
      const { length } = this.buffer
      const data = this.buffer.getChannelData(0)
      setBuffers.push(Array.from({ length: 16 }, (_, j) => {
        const frame = Math.round(j * length / 16)
        return Math.max(...data.subarray(frame, frame + 1024).map(Math.abs))
      }))
      return start.apply(this, args)
    }
  })
  for (const [i, cue, start] of [
    [0, 21, 19],
    [1, 17, 15],
    [2, 20, 18],
  ]) {
    await p.tap('#roles [data-role="' + i + '"]')
    assert.equal(Number(await p.textContent('#bar')), cue)
    assert.match(await p.textContent('#clock'), new RegExp(String(start)))
    assert.equal(await p.getAttribute('#go', 'aria-pressed'), 'false')
    await fits(p)
    if (i === 0) {
      if (width === 390 || width === 1180) await shot(p, 'set' + width)
      await p.tap('#go')
      await p.waitForSelector('#go[aria-pressed=true]')
      await p.waitForFunction(() => setBuffers.length > 0)
      const buffers = await p.evaluate(() => setBuffers)
      assert.equal(buffers.length, 1)
      const [peaks] = buffers
      assert(peaks.every(peak => peak > 0) && peaks[8] > peaks[0] && peaks[0] > peaks[1])
      if (width === 390) {
        await p.tap('#setClick .tempo-monitor-trigger')
        await p.tap('#setClick [data-beat="1"]')
        await p.tap('#setClick .tm-close')
        assert(await p.isVisible('#setClickHint'))
        assert.equal(await p.evaluate(() => setBuffers.length), 1)
        await p.tap('#go')
        await p.tap('#go')
        await p.waitForFunction(() => setBuffers.length === 2)
        const changed = await p.evaluate(() => setBuffers[1])
        assert(changed[8] > changed[0] && changed[0] > 0)
        for (const at of [1, 5, 9, 13]) assert.equal(changed[at], 0)
      }
    }
  }
  await p.tap('#version')
  await p.setInputFiles('#scoreFile', {
    name: 'reference.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%%EOF'),
  })
  await p.waitForSelector('#readScore[href^="blob:"]')
  await p.tap('#close')
  await p.tap('#organize')
  await p.tap('#sendRoles button:first-child')
  await p.fill('#partPrompt', 'private cue A')
  await p.tap('#sendRoles button:nth-child(2)')
  await p.fill('#partPrompt', 'test cue B')
  await p.tap('#checkPrep')
  await p.waitForSelector('#exportSet')
  const f = await download(p, '#exportSet')
  const sheet = JSON.parse(f.buffer)
  assert.equal(sheet.role.position, 17)
  assert.equal(sheet.role.prompt, 'test cue B')
  assert(!f.buffer.includes('private cue A'))
  assert(!f.buffer.includes('reference.pdf'))
  assert(!sheet.mix && !sheet.roles)
  await p.tap('#close')
  await p.setInputFiles('#setFile', { ...f, mimeType: 'application/json' })
  await p.waitForFunction(() => document.querySelector('#bar').textContent === '17')
  assert.equal(await p.locator('#roles [data-role]').count(), 1)
  assert.equal(await p.getAttribute('#readScore', 'href'), null)
  await p.setInputFiles('#setFile', {
    name: 'bad.bunlaset',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await p.waitForFunction(() => document.querySelector('#status').textContent.length > 0)
  assert.equal(await p.textContent('#bar'), '17')
  const starts = await p.evaluate(() => setBuffers.length)
  assert(await p.isVisible('#setClick .tempo-monitor-trigger'))
  const freeTime = {
    ...sheet, timed: false, bars: null, bpm: null, sections: [],
    role: { ...sheet.role, position: 4, old: null },
  }
  await p.setInputFiles('#setFile', { ...f, buffer: Buffer.from(JSON.stringify(freeTime)), mimeType: 'application/json' })
  await p.waitForSelector('#beats.elapsed')
  assert.equal(await p.isVisible('#setClick'), false)
  await p.tap('#go')
  await p.waitForSelector('#go[aria-pressed=true]')
  assert.equal(await p.evaluate(() => setBuffers.length), starts, 'no click in elapsed-time mode')
  await p.tap('#go')
  console.log('PASS Set', width)
}
async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH, args: ['--mute-audio'] })
  try {
    const c = await browser.newContext({ hasTouch: true, locale: 'zh-CN', serviceWorkers: 'block' })
    c.setDefaultTimeout(5500)
    c.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
    await c.route('**/*', (r) => {
      const u = new URL(r.request().url())
      if (u.origin === origin || ['file:', 'blob:', 'data:'].includes(u.protocol)) return r.continue()
      errors.push(u.hostname)
      return r.abort()
    })
    const p = await c.newPage()
    for (const width of [390, 1180, 320, 820]) {
      await p.setViewportSize({ width, height: width > 800 ? 845 : 844 })
      const local = process.env.BUNLA_STANDALONE
      const url = (id) =>
        local
          ? pathToFileURL(path.join(local, id + '.html')).href
          : origin + '/studio/' + id.toLowerCase() + '.html'
      await sketch(p, url('Sketch'), width)
      await set(p, url('Set'), width)
    }
    if (!process.env.BUNLA_STANDALONE) {
      await p.goto(origin + '/studio/')
      await p.click('[data-act="export"]')
      const [child] = await Promise.all([p.waitForEvent('popup'), p.click('[data-act="set"]')])
      await child.waitForSelector('#songTitle')
      assert((await child.inputValue('#songTitle')).length > 0)
      await child.close()
      await p.goto(origin + '/play/')
      for (const id of ['Set', 'Sketch']) {
        const [tool] = await Promise.all([c.waitForEvent('page'), p.click('#open' + id)])
        await tool.waitForSelector(id === 'Set' ? '#roles button' : '#pick')
        await tool.close()
      }
      console.log('PASS Studio and Play handoffs')
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}
main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => server.close())

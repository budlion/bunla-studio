// Run node Products/review/test.cjs /path/to/Review.html with website/node_modules on NODE_PATH.
const { chromium } = require('playwright')
const path = require('node:path')
const fs = require('node:fs/promises')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')

function signal(name, seconds, scale) {
  const rate = 24000,
    n = rate * seconds,
    b = Buffer.alloc(44 + 2 * n)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++)
    b.writeInt16LE(
      Math.round(scale * (0.55 + 0.34 * Math.sin(i / 3900) + 0.1 * Math.sin(i / 200)) * Math.sin(i * 0.085)),
      44 + 2 * i,
    )
  return { name, mimeType: 'audio/wav', buffer: b }
}
async function run() {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--disable-audio-output'] })
  try {
    const p = await browser.newPage({ viewport: { width: 1180, height: 860 }, hasTouch: true })
    p.setDefaultTimeout(3500)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (request) => {
      if (/^https?:/.test(request.url())) errors.push('Unexpected network request')
    })
    const url = pathToFileURL(path.resolve(process.argv[2])).href
    await p.goto(url)
    const text = (s) => p.locator(s).first().innerText()
    const layout = async (w) => {
      await p.setViewportSize({ width: w, height: 850 })
      assert((await p.evaluate(() => document.documentElement.scrollWidth)) <= w)
    }
    const load = async (i, s) => {
      await p.setInputFiles('#file' + i, s)
      await p.waitForSelector('#cancelLoad', { state: 'hidden' })
    }
    const notes = async (doc) =>
      p.setInputFiles('#noteFile', {
        name: 'notes.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(doc)),
      })
    assert(await p.isDisabled('#compare'))
    const a = signal('very-long-version-name-aaaaaaaaaa.wav', 9, 26000)
    const b = signal('B.wav', 8, 13000)
    await load(0, a)
    assert(await p.isDisabled('#compare'))
    await load(1, b)
    assert.equal(await p.isDisabled('#compare'), false)
    assert.match(await text('#revStatus'), /较短/)
    assert.match(await text('[data-side="0"] small'), /-6\.0 dB/)
    assert.equal(await p.locator('.mixLane > svg path').count(), 2)
    await p.click('#compare')
    await p.waitForFunction(() => +document.querySelector('#seek').value > 0.2)
    const start = +(await p.inputValue('#seek'))
    await p.keyboard.press('b')
    assert.match(await text('#revTime'), /^B/)
    assert(+(await p.inputValue('#seek')) >= start)
    await p.click('#compare')
    await p.click('#blind')
    await p.click('#match')
    assert.match(await text('.revChoice strong'), /版本 A/)
    await p.click('#gridOpen')
    await p.fill('#base', '21')
    await p.fill('#bpm', '120')
    await p.click('#applyGrid')
    await p.locator('#seek').evaluate((el) => {
      el.value = '4.5'
      el.dispatchEvent(new Event('input'))
    })
    assert.equal(await text('#revPosition'), '23 小节 · 第 2 拍')
    await p.click('#write')
    await p.fill('#thought', '原声 <i> & 留白')
    await p.keyboard.press('Escape')
    await p.click('#abSwitch button')
    await p.click('#write')
    assert.equal(await p.inputValue('#thought'), '原声 <i> & 留白')
    await p.click('#saveNote')
    assert.equal(await text('.noteBadge'), 'B')
    assert.equal(await p.locator('.noteView i').count(), 0)
    await p.click('#moved')
    await p.click('#keep')
    assert(!/改编版/.test(await text('.noteView')))
    await p.click('#moved')
    await p.click('#adopt')
    assert.match(await text('.noteView'), /改编版 27 小节/)
    const download = p.waitForEvent('download')
    await p.click('#downloadNotes')
    const doc = JSON.parse(await fs.readFile(await (await download).path(), 'utf8'))
    assert.equal(doc.notes[0].seconds, 4.5)
    assert(!JSON.stringify(doc).includes(a.name))
    await p.reload()
    await load(0, a)
    await load(1, b)
    await notes(doc)
    await p.waitForSelector('.noteView')
    await p.tap('.noteView')
    assert.equal(await text('#revPosition'), '23 小节 · 第 2 拍')
    assert.match(await text('#revTime'), /^B/)
    await notes({ ...doc, pair: doc.pair.slice().reverse() })
    await p.waitForFunction(() => document.querySelector('#revStatus').textContent.includes('不匹配'))
    await notes({ ...doc, notes: [{ ...doc.notes[0], seconds: -1 }] })
    await p.waitForFunction(() => document.querySelector('#revStatus').textContent.includes('无效'))
    await load(0, { ...b, buffer: Buffer.alloc(0) })
    assert.equal(await text('#noteCount'), '1')
    for (const w of [1180, 820, 390, 320]) {
      await layout(w)
      await p.tap('#moved')
      await layout(w)
      await p.tap('#keep')
      await p.tap('#gridOpen')
      await layout(w)
      await p.tap('#close')
      await p.tap('#write')
      await layout(w)
      await p.tap('#discard')
    }
    assert.deepEqual(errors, [])
    console.log(
      'PASS Review RV1–4 • local A/B playback, RMS, waveform, beat notes, retained draft, explicit offset, validated file round-trip, width and touch',
    )
  } finally {
    await browser.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

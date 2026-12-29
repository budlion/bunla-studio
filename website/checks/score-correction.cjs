// node website/checks/study-resume.cjs. All responses come from this checkout.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')

async function check(page) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(4500)
  const origin = 'https://bunla.test/'
  await page.route('**/*', route => {
    const url = route.request().url()
    if (url === origin) return route.fulfill({ contentType: 'text/html', body:
      '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="live-score.css" media="not all">' +
      ['live-score-follow', 'live-score-repertoire', 'live-score'].map(name =>
        '<script src="' + name + '.js"></script>').join('') + '<body></body>' })
    if (!url.startsWith(origin + 'live-score')) return route.abort()
    return route.fulfill({ path: path.resolve(__dirname, '../studio', new URL(url).pathname.slice(1)) })
  })
  await page.goto(origin)
  await page.context().setOffline(true)
  const reader = page.locator('#bunla-live-score')
  const get = selector => reader.locator(selector)
  const tap = selector => get(selector).tap()
  const data = {
    bpm: 80, title: 'Imported', tracks: [
      { name: 'Part', notes: [{ pitch: 60, start: 0, duration: 1, velocity: 91 },
         { pitch: 66, start: 0, duration: 1, velocity: 42 }, { pitch: 64, start: 2, duration: 1, velocity: 76 }] },
    ],
  }
  const original = Buffer.from(JSON.stringify(data))
  for (const product of ['Studio', 'Play']) {
    await page.evaluate(product => {
      globalThis.reader = BunlaLiveScore.open({ lang: 'en', product, addTrack: async part => {
        window.received = part.notes
        return false
      } })
    }, product)
    await get('#file').setInputFiles({ name: 'sample.json', mimeType: 'application/json', buffer: original })
    await tap('#settings')
    await tap('[data-option="edit-score"]')
    const tool = id => tap('[data-edit="'+id+'"]')
    const selected = () => get('.score-edit output').textContent()
    assert.match(await selected(), /C4/)
    await tool('later')
    await tool('down')
    assert.match(await selected(), /F4/)
    await tool('shorter')
    await tool('rest')
    await page.keyboard.press('Control+z')
    assert.match(await selected(), /F4.*0.5/)
    await tool('earlier')
    await page.keyboard.press('ArrowUp')
    await tool('done')
    await tap('#settings')
    await tap('[data-option="add-track"]')
    const result = await page.evaluate(() => window.received)
    assert.deepEqual(result, [{...data.tracks[0].notes[0], pitch:61},
      {...data.tracks[0].notes[1], pitch:65, duration:0.5}, data.tracks[0].notes[2]])
    await tap('#back')
    await tap('.score-discard button:first-of-type')
    await get('.score-discard').waitFor({state:'detached'})
    await tap('#back')
    await tap('.score-discard button:last-of-type')
    await reader.waitFor({state:'detached'})
    assert.deepEqual(JSON.parse(original), data)
  }
  assert.deepEqual(errors, [])
}
async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    const page = await browser.newPage({ hasTouch: true, serviceWorkers: 'block' })
    await check(page)
    console.log('PASS offline chord corrections, rests, undo, preview, handoff and discard')
  } finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })

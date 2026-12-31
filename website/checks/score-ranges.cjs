// A/B editing in the shared reader. All scripts are local and sound is a silent event log.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')

async function check(page) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(5000)
  const origin = 'https://range.test/'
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
  const find = selector => reader.locator(selector)
  const tap = selector => find(selector).tap()
  const edit = async () => { await tap('#loop'); await tap('[data-option=loop-range]') }
  const sheet = find('.loop-range'), a = find('#loop-a'), b = find('#loop-b')
  const submit = sheet.locator('button[type=submit]')
  const loop = find('#loop')
  const progress = find('.range input')
  const input = pitch => page.evaluate(p => { practice.input(p, true); practice.input(p, false) }, pitch)
  await page.evaluate(() => {
    // Irregular written bars, a pickup, a held chord across a bar with no new
    // onset, a silent gap and a partial last measure.
    window.events = []
    window.practice = BunlaLiveScore.open({
      product: 'Studio', lang: 'en', sound: (pitch, down) => events.push([pitch, down]),
      score: { title: 'Range fixture', bpm: 120, barStarts: [0, 0.5, 1.25, 2, 3, 3.5, 4.5, 5],
        tracks: [{ voice: 'piano', notes: [
          { pitch: 51, start: 0, duration: 0.5 },
          { pitch: 60, start: 0.5, duration: 1 },
          { pitch: 64, start: 0.5, duration: 1 },
          { pitch: 63, start: 2, duration: 1.5 },
          { pitch: 55, start: 4.5, duration: 0.5 },
        ] }],
      },
    })
  })
  await tap('#play')
  await loop.press('Enter')
  await find('[data-option=loop-range]').press('Enter')
  assert.deepEqual(errors, [])
  assert.equal(await a.inputValue(), '1')
  assert.equal(await b.inputValue(), '1')
  await a.press('ArrowUp')
  await b.fill('4')
  assert.equal(await find('#loop-preview').innerText(), 'Loop bars 2–4')
  await b.press('Enter')
  await sheet.waitFor({ state: 'detached' })
  assert.equal(await loop.getAttribute('aria-label'), 'Loop bars 2–4')
  assert.equal(await progress.inputValue(), '1000')
  assert.ok(await loop.evaluate(el => el.getRootNode().activeElement === el))
  await input(60)

  // Attempts that cannot form a loop must never replace the live selection.
  await edit()
  for (const [start, end, message] of [
    ['4', '3', /at or after/], ['3', '3', /No notes/], ['5', '6', /No notes/],
    ['0', '3', /1 to 7/], ['2', '8', /1 to 7/], ['1.5', '4', /1 to 7/], ['2', '', /1 to 7/],
  ]) {
    await a.fill(start)
    await b.fill(end)
    assert.ok(await submit.isDisabled())
    assert.match(await find('#loop-preview').innerText(), message)
    assert.equal(await loop.getAttribute('aria-label'), 'Loop bars 2–4')
    assert.equal(await progress.inputValue(), '1000')
  }
  await input(64)
  await b.press('Escape')
  await sheet.waitFor({ state: 'detached' })
  assert.equal(await progress.inputValue(), '1000')
  await input(64)
  assert.equal(await progress.inputValue(), '4000')
  await input(63)
  assert.equal(await progress.inputValue(), '1000')
  assert.deepEqual(await page.evaluate(() => events), [])

  for (const [width, height] of [[320, 568], [740, 320], [1194, 834]]) {
    await page.setViewportSize({ width, height })
    await edit()
    assert.equal(await a.inputValue(), '2')
    assert.equal(await b.inputValue(), '4')
    assert.ok(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth &&
      [...el.querySelectorAll('button, input')].every(control =>
        control.offsetWidth >= 44 && control.offsetHeight >= 44)))
    await tap('#loop-b + button')
    assert.equal(await b.inputValue(), '5')
    await tap('.loop-range .study-actions button[type=button]')
    await sheet.waitFor({ state: 'detached' })
    assert.equal(await loop.getAttribute('aria-label'), 'Loop bars 2–4')
  }
  await tap('#toggle')
  await page.waitForFunction(() => events.filter(([pitch, down]) => pitch === 60 && down).length >= 2)
  await tap('#toggle')
  const log = await page.evaluate(() => events)
  assert.deepEqual(log.filter(([, down]) => down).slice(0, 5).map(([pitch]) => pitch), [60, 64, 63, 60, 64])
  assert.ok(log.every(([pitch]) => ![51, 55].includes(pitch)))
  for (const pitch of [60, 64, 63]) {
    const balance = log.reduce((total, [p, down]) => total + (p !== pitch ? 0 : down ? 1 : -1), 0)
    assert.equal(balance, 0)
  }
  // A silent first bar is legal when a later onset is inside the range.
  await edit()
  await a.fill('5')
  await b.fill('7')
  await submit.tap()
  assert.equal(await progress.inputValue(), '6000')
  await tap('#detail')
  assert.equal(await progress.inputValue(), '9000')
  await input(55)
  assert.equal(await progress.inputValue(), '9000')
  await tap('#loop')
  assert.equal(await find('[data-option=loop-2]').count(), 0)
  await tap('[data-option=loop-1]')
  assert.equal(await loop.getAttribute('aria-label'), 'Loop bar 7')
  await tap('#prev')
  assert.equal(await loop.getAttribute('aria-pressed'), 'false')
  await tap('#settings')
  assert.equal(await find('[data-option=share-study],[data-option=add-study]').count(), 0)
  await page.evaluate(() => practice.close())
  assert.deepEqual(errors, [])
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || process.env.BROWSER_PATH || undefined,
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    await check(await browser.newPage({ hasTouch: true, serviceWorkers: 'block' }))
    console.log('PASS A/B editor, touch, keyboard, chord recovery, irregular bars, wait and follow wraps')
  } finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })

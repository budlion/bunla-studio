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
  const open = (product, lang, bookmark) => page.evaluate(({ product, lang, bookmark }) => {
    window.writes = []
    window.sound = []
    window.reader = BunlaLiveScore.open({
      product, lang, sound: pitch => window.sound.push(pitch),
      score: product === 'Studio' ? { title: 'Original', bpm: 80, bars: 4, tracks: [
        { notes: [{ pitch: 56, start: 2, duration: 1 }] },
      ] } : undefined,
      ...(bookmark !== undefined ? { studyResume: bookmark, onStudyResume: json => window.writes.push(json) } : {}),
    })
  }, { product, lang, bookmark })
  const close = () => page.evaluate(() => window.reader.close())
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('bunla.liveScore.study.1.Play')))
  const expected = { v: 1, id: 'twinkle', inst: 'guitar', bar: 2, loop: 2, speed: 0.75 }

  await open('Play', 'zh')
  await tap('#open-library')
  assert.equal(await get('.rp-resume').count(), 0)
  await tap('[data-work="twinkle"]')
  await tap('#instrument')
  await tap('[data-option="guitar"]')
  await tap('#next')
  await tap('#next')
  await tap('#pace')
  await get('#popup button').filter({ hasText: '0.75×' }).tap()
  await tap('#loop')
  await tap('[data-option="loop-2"]')
  const pos = await get('.range input').inputValue()
  assert(Number(pos) > 0)
  assert.deepEqual(await stored(), expected)
  await close()
  await page.reload()

  // Same domain, independent libraries. Verify the native host round trip too.
  await open('Studio', 'en')
  await tap('#library')
  assert.equal(await get('.rp-resume').count(), 0)
  await close()
  await open('Studio', 'en', JSON.stringify(expected))
  await tap('#library')
  await tap('.rp-resume')
  assert.equal(await get('.range input').inputValue(), pos)
  await tap('#loop')
  await tap('[data-option="loop-0"]')
  assert.deepEqual(await page.evaluate(() => JSON.parse(window.writes.at(-1))), { ...expected, loop: 0 })
  await tap('#back')
  assert.equal(await get('h1').textContent(), 'Original')
  await tap('#library')
  await tap('.rp-forget')
  assert.equal(await page.evaluate(() => window.writes.at(-1)), null)
  await close()
  assert.deepEqual(await stored(), expected)

  await open('Play', 'en')
  await page.setViewportSize({ width: 320, height: 568 })
  await tap('#open-library')
  assert.equal(await get('[data-work]').count(), 200)
  assert.match(await get('.rp-resume').innerText(), /Guitar · Loop 3–4 · 78 BPM/)
  assert.equal(await get('[data-inst="guitar"]').getAttribute('aria-pressed'), 'true')
  assert(await get('.rp-bookmark').evaluate(el => el.scrollWidth <= el.clientWidth))
  await tap('[data-inst="piano"]')
  assert.equal(await get('.rp-resume').isVisible(), false)
  await tap('[data-inst="guitar"]')
  assert.equal(await get('.rp-resume').isVisible(), true)
  await get('.rp-input').fill('Ode to Joy')
  assert.equal(await get('.rp-resume').isVisible(), false)
  await tap('.rp-clear')
  await page.setViewportSize({ width: 1194, height: 834 })
  await tap('.rp-resume')
  assert.equal(await get('.range input').inputValue(), pos)
  assert.equal(await get('#loop').getAttribute('aria-pressed'), 'true')
  assert.equal(await get('#bed').getAttribute('data-kind'), 'guitar')
  assert.equal(await get('#pace span').textContent(), '78 BPM')
  assert.equal(await get('#toggle').getAttribute('aria-label'), 'Play demonstration')
  assert.deepEqual(await page.evaluate(() => window.sound), [])
  await tap('#library')
  await tap('.rp-forget')
  await tap('.rp-head button')
  await tap('#back')
  await close()
  assert.equal(await stored(), null)

  // Ignore stale or corrupt bookmarks. Denied storage must not block playing.
  for (const bad of ['{', { id: 'removed' }, { speed: 1.1 }, { v: 2 }, { bar: 23 }, { loop: 3 }, { inst: 'banjo' }]) {
    await open('Studio', 'zh', typeof bad === 'string' ? bad : JSON.stringify({ ...expected, ...bad }))
    await tap('#library')
    assert.equal(await get('.rp-resume').count(), 0)
    await close()
  }
  await page.evaluate(() => Object.defineProperty(window, 'localStorage', { get() { throw Error('blocked') } }))
  await open('Play', 'zh')
  await tap('#open-library')
  await tap('[data-work="twinkle"]')
  await page.evaluate(() => {
    for (const n of BunlaRepertoire.score('twinkle').tracks[0].notes.slice(0, 2)) {
      window.reader.input(n.pitch, true)
      window.reader.input(n.pitch, false)
    }
  })
  await tap('#back')
  await tap('#open-library')
  assert.match(await get('.rp-resume').innerText(), /第 2 小节/)
  await get('.rp-input').focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  assert.match(await get('#bar').textContent(), /^第 2 /)
  await close()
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
    console.log('PASS study resume, paused loops, navigation, host isolation, storage recovery and touch')
  } finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })

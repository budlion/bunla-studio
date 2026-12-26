// Exhaustive optional acceptance run on both portable builds. No sound, MIDI or network.
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')

function followBatch({ instrument, level }) {
  const root = document.querySelector('#bunla-live-score>div').shadowRoot
  const click = selector => root.querySelector(selector).click()
  const works = BunlaRepertoire.entries.filter(w => w[instrument] === level)
  let presses = 0
  for (const entry of works) {
    click('#open-library')
    click('[data-inst="' + instrument + '"]')
    click('[data-stage="' + level + '"]')
    click('[data-work="' + entry.id + '"]')
    if (root.querySelector('#app').dataset.repertoire !== entry.id ||
        root.querySelector('#bed').dataset.kind !== instrument) throw Error(entry.id + ' failed to load')
    for (const { pitch } of BunlaRepertoire.score(entry.id).tracks[0].notes) {
      if (!root.querySelector('.want[data-pitch="' + pitch + '"]'))
        throw Error(entry.id + ' missing pitch ' + pitch + ' on ' + instrument)
      window.reader.input(pitch, true)
      window.reader.input(pitch, false)
      presses++
    }
    if (root.querySelector('.range input').value !== '10000') throw Error(entry.id + ' did not finish')
    click('#back')
    if (root.querySelector('#empty').hidden) throw Error(entry.id + ' did not restore')
  }
  return { count: works.length, presses }
}

async function verify(browser, product, file) {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 820, height: 730 } })
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await page.route('**/*', route => route.request().url().startsWith('file:') ? route.continue() : route.abort())
  await page.goto(pathToFileURL(file).href)
  await page.context().setOffline(true)
  await page.evaluate(product => {
    window.reader = BunlaLiveScore.open({ product, lang: product === 'Play' ? 'zh' : 'en' })
  }, product)
  for (const instrument of ['piano', 'guitar']) {
    for (let level = 1; level <= 5; level++) {
      const result = await page.evaluate(followBatch, { instrument, level })
      assert.equal(result.count, 40)
      console.log(product, instrument, level, result)
    }
  }
  await page.evaluate(() => window.reader.close())
  assert.deepEqual(errors, [])
  await page.close()
}

async function check() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    await verify(browser, 'Play', process.env.PLAY_HTML)
    await verify(browser, 'Studio', process.env.STUDIO_HTML)
  } finally {
    await browser.close()
  }
}
check().catch(error => {
  console.error(error)
  process.exitCode = 1
})

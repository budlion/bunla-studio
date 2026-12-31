'use strict'

const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const path = require('node:path')

async function exercise(browser, locale, target) {
  const page = await browser.newPage({
    locale, offline: true, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(4000)
  await page.goto(target)
  await page.evaluate(() => document.fonts.ready)
  const keys = page.locator('[data-meter]')
  assert.equal(await keys.count(), 32)
  assert.deepEqual((await keys.allTextContents()).slice(0, 4), ['4/4', '3/4', '6/8', '2/4'])
  const select = (id, value) => page.locator('#' + id).selectOption(String(value))
  async function check(n, unit) {
    assert.equal(await page.locator('#meterCount').inputValue(), String(n))
    assert.equal(await page.locator('#meterUnit').inputValue(), String(unit))
    assert.equal(await page.locator('#lights i').count(), n)
    assert.ok((await page.locator('#footer [data-act=rack]').innerText()).includes(n + '/' + unit))
  }
  await keys.nth(2).tap()
  await check(6, 8)
  await keys.filter({ hasText: /^4\/16$/ }).tap()
  await check(4, 16)
  await select('meterCount', 32)
  await select('meterUnit', 32)
  await check(32, 32)
  await page.waitForTimeout(420)
  await page.reload()
  await check(32, 32)
  const save = async name => {
    if (process.env.TEMPO_CAPTURES) await page.screenshot({
      animations: 'disabled', path: path.join(process.env.TEMPO_CAPTURES, locale + '-' + name + '.png'),
    })
  }
  for (const [width, height] of [[320,568], [390,844], [430,932], [568,320], [844,390], [1024,768], [1080,790]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const failures = await page.evaluate(() => {
      const errors = []
      if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('page overflow')
      for (const sel of ['#meterCount','#meterUnit','#transport .power','#lights i:last-child','#footer [data-act=rack]']) {
        const b = document.querySelector(sel).getBoundingClientRect()
        if (b.x < 0 || b.y < 0 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1 ||
          (!sel.includes('lights') && (b.width < 44 || b.height < 44))) errors.push([sel,b.toJSON()])
      }
      return errors
    })
    await save(String(width))
    assert.deepEqual(failures, [], locale + ' ' + width + ': ' + JSON.stringify(failures))
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await keys.first().tap()
  await check(4, 4)
  await save('home')
  await page.locator('#transport [data-act=rack]').tap()
  await save('cancel')
  await page.locator('#inner [data-act=cancel]').tap()
  await page.locator('#transport [data-act=toggle]').tap()
  await page.waitForSelector('#lights .glow')
  await keys.nth(1).tap()
  assert.equal(await page.locator('#lights i').count(), 4)
  await page.waitForFunction(() => document.querySelectorAll('#lights i').length === 3)
  await page.locator('#transport [data-act=toggle]').tap()
  await check(3, 4)
  assert.deepEqual(errors, [])
  await page.close()
  console.log('PASS',locale,'meter shortcuts, custom controls, reload, visible targets, live bar transition')
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    const target = pathToFileURL(path.resolve(process.argv[2] || 'Web/index.html')).href
    for (const locale of ['en-US','zh-CN']) await exercise(browser,locale,target)
  } finally {
    await browser.close()
  }
}
main().catch(e => {console.error(e);process.exitCode=1})

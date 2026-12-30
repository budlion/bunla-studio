'use strict'
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const target = pathToFileURL(path.resolve(process.argv[2] || 'Web/index.html')).href

async function check(browser, locale) {
  const page = await browser.newPage({ locale, hasTouch: true, isMobile: true, offline: true })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(4500)
  const open = () => page.locator('#transport [data-act=rack]').tap()
  const button = (id) => page.locator('#overlay [data-act=' + id + ']')
  const cancel = button('cancel')
  const settings = () => page.evaluate(() => TempoLibrary.load().settings)
  await page.goto(target)
  await page.waitForSelector('#transport .power')
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [[320, 568], [390, 844], [430, 932]]) {
    await page.setViewportSize({ width, height })
    const initial = await settings()
    await open()
    assert.equal(await cancel.innerText(), locale === 'en-US' ? 'Cancel' : '取消')
    assert.equal(await page.locator('#overlay h2:focus').count(), 1)
    assert.equal(await cancel.evaluate((el) => getComputedStyle(el).outlineStyle), 'none')
    await page.keyboard.press('Tab')
    const key = await cancel.evaluate((el) => {
      const style = getComputedStyle(el)
      const box = el.getBoundingClientRect()
      const text = document.createRange()
      text.selectNodeContents(el)
      const label = text.getBoundingClientRect()
      return {
        focus: el.matches(':focus-visible') && style.outlineStyle !== 'none',
        padding: Math.min(label.left - box.left, box.right - label.right),
        fits: box.width >= 44 && box.height >= 44 && el.scrollWidth <= el.clientWidth + 1,
        rounded: parseFloat(style.borderRadius) > 0,
      }
    })
    assert.ok(key.focus && key.rounded && key.fits && key.padding >= 6, JSON.stringify(key))
    await button('meter1').tap()
    assert.equal(await page.locator('#overlay .pad').count(), 3)
    await cancel.tap()
    assert.equal(await page.locator('#overlay[open]').count(), 0)
    assert.deepEqual(await settings(), initial)
    await open()
    assert.equal(await page.locator('#overlay .pad').count(), initial.beat.length)
    await page.keyboard.press('Escape')
  }

  await page.evaluate(() => {
    const state = TempoLibrary.load()
    const m = TempoModel.meters.indexOf('32/16')
    state.settings = TempoModel.normalize({ m, d: 3 })
    TempoLibrary.save(state)
  })
  await page.reload()
  const initial = await settings()
  await open()
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    const layout = await page.locator('#overlay').evaluate((el) => {
      const pads = [...el.querySelectorAll('.bank .pad')]
      return pads.length === 32 && pads.every((p) => p.offsetWidth >= 44 && p.offsetHeight >= 44)
        && el.scrollWidth <= el.clientWidth + 1
    })
    assert.ok(layout, '32/16 editing at ' + width)
  }
  const last = button('beat31')
  const label = await last.getAttribute('aria-label')
  await last.tap()
  assert.notEqual(await last.getAttribute('aria-label'), label)
  await cancel.tap()
  assert.deepEqual(await settings(), initial)
  assert.deepEqual(errors, [])
  await page.close()
  console.log('PASS', locale, 'Cancel, keyboard focus and 32-beat edit at 320, 390 and 430 px')
}

;(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    for (const locale of ['en-US', 'zh-CN']) await check(browser, locale)
  } finally {
    await browser.close()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})

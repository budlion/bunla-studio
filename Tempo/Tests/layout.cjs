const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const assert = require('node:assert/strict')
const target = pathToFileURL(path.resolve(process.argv[2] || 'Web/index.html')).href
async function test(browser) {
  const p = await browser.newPage({ locale: 'zh-CN', hasTouch: true, offline: true })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(3800)
  await p.goto(target)
  const act = async (a) => p.locator(`[data-act="${a}"]:visible`).first().click()
  await act('rack')
  let fails = [],
    n = 0
  for (const [width, height] of [
    [320, 568],
    [360, 720],
    [375, 667],
    [390, 844],
    [402, 874],
    [430, 932],
    [568, 320],
    [720, 375],
    [844, 390],
    [834, 1100],
    [1024, 768],
    [1152, 768],
  ]) {
    await p.setViewportSize({ width, height })
    const checks = await p.evaluate(() => {
      const results = []
      const dialog = document.getElementById('overlay')
      for (let m = 0; m < 12; m++) {
        dialog.querySelector(`[data-act=meter${m}]`).click()
        const small = Array.from(dialog.querySelectorAll('.pad')).filter(
          (b) => b.offsetWidth < 44 || b.offsetHeight < 44,
        )
        if (
          dialog.scrollWidth > dialog.clientWidth + 1 ||
          small.length ||
          document.documentElement.scrollWidth > innerWidth ||
          document.querySelector('#transport .power').getBoundingClientRect().bottom > innerHeight + 1
        )
          results.push([
            m,
            dialog.scrollWidth - dialog.clientWidth,
            document.documentElement.scrollWidth - innerWidth,
            small[0]?.offsetWidth,
            small[0]?.offsetHeight,
          ])
      }
      return results
    })
    if (checks.length) fails.push([width, checks])
    n += 12
  }
  console.log('layout', n, 'cases', JSON.stringify(fails))
  await p.setViewportSize({ width: 390, height: 844 })
  await act('cancel')
  await act('rack')
  const lane = p.locator('.meter.swipe')
  await lane.scrollIntoViewIfNeeded()
  let { x, y, width, height } = await lane.boundingBox()
  let cdp = await p.context().newCDPSession(p)
  const swipe = async (type, at) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at ? [{ x: x + at * width, y: y + height * 0.5 }] : [],
    })
  await swipe('touchStart', 0.88)
  for (let i = 8; i >= 1; i--) await swipe('touchMove', i / 10)
  await swipe('touchEnd')
  await p.waitForTimeout(570)
  assert.ok(await lane.evaluate((el) => el.scrollLeft > 10))
  assert.equal(await lane.locator('.hit').innerText(), '4/4')
  await lane.locator('[data-act=meter5]').tap()
  assert.equal(await lane.locator('.hit').innerText(), '7/8')
  await act('cancel')
  assert.equal(await p.locator('#lights i').count(), 4)
  await act('rack')
  await act('beat0')
  await act('beat0')
  for (let i = 1; i < 4; i++) await act('beat' + i)
  await act('apply')
  await act('restore')
  await act('rack')
  await act('meter4')
  await act('div0')
  assert.equal(await p.locator('.bank .pad:disabled').count(), 4)
  await act('audition')
  await p.waitForFunction(() => document.querySelector('.audition').dataset.playing === 'false')
  await act('cancel')
  await act('speed')
  await p.locator('input[name=bpm]').fill('151')
  await p.locator('#tempoInput button').click()
  await act('toggle')
  await act('practice')
  await act('stop')
  await p.waitForFunction(() => document.querySelector('.stopBar').hidden)
  await act('cancel')
  await p.waitForTimeout(370)
  const db = await p.evaluate(() => TempoLibrary.load())
  assert.equal(db.records.length, 0)
  assert.equal(db.settings.bpm, 151)
  assert.deepEqual(db.settings.beat, ['ac', '', '', ''])
  assert.deepEqual(errors, [])
  assert.deepEqual(fails, [])
  console.log('PASS: swipe, cancel, mute, preview, direct input and stop')
}
;(async () => {
  const b = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio'],
  })
  try {
    await test(b)
  } catch (e) {
    console.error(e)
    process.exitCode = 1
  } finally {
    await b.close()
  }
})()

const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const html = path.resolve(process.argv[2] || 'Web/index.html')
const out = process.argv[3]
const errors = []
async function check(browser) {
  const page = await browser.newPage({
    locale: 'zh-CN',
    viewport: { width: 402, height: 874 },
    hasTouch: true,
    offline: true,
  })
  page.on('pageerror', (e) => errors.push(e.stack))
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 250))
  })
  page.setDefaultTimeout(4500)
  const show = async (id) => {
    if (out) await page.screenshot({ path: path.join(out, `${id}.png`), animations: 'disabled' })
  }
  const click = (a) => page.locator(`button[data-act="${a}"]:visible`).first().click()
  const close = () => page.keyboard.press('Escape')
  await page.goto(pathToFileURL(html).href)
  await page.waitForTimeout(440)
  console.log('init', await page.locator('main').innerText(), errors)
  await show('01-phone')
  await click('toggle')
  await page.waitForFunction(() => document.querySelector('#lights .glow'))
  console.log('started', await page.locator('#elapsed').innerText())
  await click('rack')
  await click('meter4')
  await show('02-rack')
  await click('apply')
  await page.waitForFunction(() => document.querySelector('#lights').children.length === 6)
  await click('toggle')
  assert.equal((await page.evaluate(() => TempoLibrary.load())).records.length, 0)
  await click('rack')
  await click('meter5')
  await click('pattern1')
  await click('div1')
  await show('03-groups')
  await click('apply')
  await click('practice')
  await click('ramp')
  await click('gap')
  await show('04-practice')
  await click('apply')
  await click('presets')
  await page.locator('input[name=name]').fill('七拍练习')
  await page.locator('#savePreset button').click()
  await show('05-presets')
  await close()
  await click('down')
  await click('presets')
  await click('load0')
  assert.equal(await page.locator('#speed b').innerText(), '96')
  await click('controls')
  await show('06-controls')
  await close()
  await click('choose')
  async function checkImages(selector, count) {
    assert.equal(await page.locator(selector).count(), count)
    await page.locator(selector).evaluateAll(async (els) => {
      const sources = new Set(els.map((el) => getComputedStyle(el).backgroundImage))
      if (sources.has('none')) throw new Error('Missing images')
      for (const url of sources) {
        const img = new Image()
        img.src = url.slice(5, -2)
        await img.decode()
      }
    })
  }
  const thumbnails = page.locator('.modelgrid .thumb svg.tf-preview')
  assert.equal(await thumbnails.count(), 6)
  await thumbnails.evaluateAll(async (previews) => {
    for (const svg of previews) {
      if (svg.getBBox().width < 1) throw Error('Empty thumbnail')
      for (const source of svg.querySelectorAll('image')) {
        const img = new Image()
        img.src = source.getAttribute('href')
        await img.decode()
      }
    }
  })
  await show('07-models')
  await click('skin0')
  await page.setViewportSize({ width: 1152, height: 768 })
  await page.waitForTimeout(3150)
  await show('08-mac')
  await click('journal')
  await show('09-empty')
  await close()
  await page.setViewportSize({ width: 844, height: 390 })
  await show('10-stand')
  await page.setViewportSize({ width: 820, height: 1180 })
  await click('next')
  await page.waitForTimeout(190)
  await show('11-tablet')
  await click('mute')
  await click('restore')
  await page.waitForTimeout(410)
  await page.reload()
  assert.equal(await page.locator('#lights i').count(), 7)
  assert.equal(await page.locator('#models strong').innerText(), 'Quartz')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => document.querySelector('#lights .glow'))
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('.power').ariaLabel === '启动')
  if (process.env.LONG) {
    await page.setViewportSize({ width: 402, height: 874 })
    await click('toggle')
    await page.waitForFunction(() => document.querySelector('#elapsed').innerText.includes('留白'), null, {
      timeout: 29000,
    })
    console.log('quiet', await page.locator('#elapsed').innerText())
    await show('12-quiet')
    await page.waitForFunction(
      () => document.querySelector('#elapsed').innerText.startsWith('01:0'),
      null,
      { timeout: 65000 },
    )
    await click('toggle')
    let db = await page.evaluate(() => TempoLibrary.load())
    console.log('record', db.records[0]?.seconds, db.records[0]?.segments.length)
    assert.equal(db.records.length, 1)
    assert.ok(db.records[0].segments.length > 2)
    await click('journal')
    await show('13-record')
    await page.locator('.logrow').first().click()
    await show('16-detail')
    await page.getByRole('button', { name: '返回', exact: true }).click()
    console.log('journal', await page.locator('#inner').innerText())
    for (let [i, n] of ['14-stats', '15-medals'].entries()) {
      await page
        .locator('#inner .tabs button')
        .nth(i + 1)
        .click()
      if (i === 1) await checkImages('.collection .medal', 9)
      await show(n)
      assert.ok(
        await page.evaluate(() => {
          const header = document.querySelector('.j-top')
          return (
            header.getBoundingClientRect().bottom <=
            header.nextElementSibling.getBoundingClientRect().top + 1
          )
        }),
      )
    }
    await page.locator('#inner .tabs button').first().click()
    await page.locator('.logrow').first().click()
    await page.getByText('载入这组设置').click()
    assert.equal(await page.locator('#speed b').innerText(), String(db.records[0].settings.bpm))
    await click('journal')
    await page.locator('.logrow').first().click()
    await page.getByRole('button', { name: '删除这次练习' }).click()
    await page.locator('.prompt .danger').click()
    assert.equal(await page.evaluate(() => TempoLibrary.load().records.length), 0)
  }
  assert.deepEqual(errors, [])
  console.log('PASS: offline flow')
}
;(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio'],
  })
  try {
    await check(browser)
  } catch (e) {
    console.error(e, errors)
    process.exitCode = 1
  } finally {
    await browser.close()
  }
})()

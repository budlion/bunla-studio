// NODE_PATH=website/node_modules node Products/reel/test.cjs path/to/Reel.html
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const fs = require('node:fs/promises')
const assert = require('node:assert/strict')

async function test(browser) {
  const scene = await browser.newPage({
    hasTouch: true,
    viewport: { width: 1180, height: 850 },
    locale: 'zh-CN',
    deviceScaleFactor: 1,
  })
  const errors = []
  scene.on('pageerror', (e) => errors.push(e.message))
  scene.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 120))
  })
  await scene.route(/^https?:/, (r) => {
    errors.push('network request')
    return r.abort()
  })
  scene.setDefaultTimeout(4500)
  await scene.goto(pathToFileURL(path.resolve(process.argv[2])).href)
  const tap = async (s) => {
    await scene.tap('#' + s)
    assert.deepEqual(errors, [])
  }
  const text = (id) => scene.locator('#' + id).innerText()
  const shot = async (id) => {
    if (process.env.REEL_SHOTS)
      await scene.screenshot({ path: path.join(process.env.REEL_SHOTS, id + '.png'), fullPage: true })
  }
  await scene.waitForSelector('#rPlay')
  await scene.waitForTimeout(200)
  assert.deepEqual(errors, [])
  await shot('reel-wide')
  await tap('rPlay')
  await scene.waitForTimeout(550)
  await tap('rPlay')
  assert(+(await scene.inputValue('#filmScrub')) > 0)
  await tap('rInstrument button:nth-child(2)')
  await tap('rSpeed button:nth-child(2)')
  assert.match(await text('rDuration'), /69 BPM/)
  await tap('rFullscreen')
  await scene.waitForSelector('#cleanFilm')
  await tap('close')
  await tap('reelCheck')
  assert(await scene.isDisabled('#rReady'))
  await tap('allowReel')
  assert(!(await scene.isDisabled('#rReady')))
  await tap('rReady')
  await scene.waitForTimeout(300)
  await tap('rCancel')
  assert(!(await scene.isVisible('#rVideo')))
  await tap('reelCheck')
  await tap('rReady')
  await scene.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
  })
  assert(!(await scene.isVisible('#rProgress')))
  assert(!(await scene.isVisible('#rVideo')))
  await tap('cuts button:first-child')
  await tap('reelCheck')
  assert(await scene.isDisabled('#rReady'))
  await tap('close')
  await tap('rEdit')
  await tap('rClear')
  await scene.fill('#rInput', 'C4 D4 ###')
  assert(await scene.isDisabled('#rApply'))
  await scene.fill('#rInput', '1 2 3 4 5 6 7 6')
  await scene.fill('#rTempo', '160')
  await scene.fill('#rName', '我的练习')
  await tap('rApply')
  assert.match(await text('rCurrent'), /C4/)
  assert.match(await text('rDuration'), /120 BPM · 2.0 秒/)
  await tap('reelCheck')
  await tap('allowReel')
  await tap('rReady')
  await scene.waitForSelector('#rVideo', { timeout: 10000 })
  await scene.waitForFunction(() => document.querySelector('#rVideo').readyState >= 2)
  assert.deepEqual(await scene.locator('#rVideo').evaluate((v) => [v.videoWidth, v.videoHeight]), [720, 1280])
  const downloaded = scene.waitForEvent('download')
  await tap('rDownload')
  const movie = await downloaded
  assert((await fs.stat(await movie.path())).size > 10000)
  if (process.env.REEL_SHOTS) await movie.saveAs(path.join(process.env.REEL_SHOTS, movie.suggestedFilename()))
  await tap('close')
  await scene.evaluate(() => {
    window.MediaRecorder = undefined
  })
  await tap('reelCheck')
  assert(await scene.isDisabled('#rReady'))
  assert.match(await text('rReason'), /不支持/)
  await tap('close')
  for (const width of [820, 390, 320]) {
    await scene.setViewportSize({ width, height: 844 })
    assert((await scene.evaluate(() => document.documentElement.scrollWidth)) <= width)
    await shot('reel-' + width)
    await tap('rEdit')
    assert(await scene.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth))
    await tap('close')
  }
  assert.deepEqual(errors, [])
  console.log('Reel OK · offline audition, score entry, cancel, encode, download, fallback, touch')
}
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] })
  try {
    await test(browser)
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

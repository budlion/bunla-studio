// SPDX-License-Identifier: Apache-2.0
// Isolate the source UI in a fresh browser context. No bank, audio engine or MIDI hardware.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')

async function exercise(browser, width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const errors = []
  page.setDefaultTimeout(3000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('dialog', (dialog) => {
    errors.push('Unexpected browser dialog')
    return dialog.dismiss()
  })
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === 'https://play.invalid' && ['/studio/board.js','/studio/board-editor.js','/studio/live-score.css','/studio/pdf-engine.js', '/studio/live-score-import.js', '/studio/live-score-pdf.js', '/studio/live-score-follow.js', '/studio/live-score-repertoire.js','/studio/live-score.js'].includes(url.pathname))
      return route.fulfill({ path: path.join(__dirname, '../../website', url.pathname) })
    const file = url.pathname.slice('/play/'.length)
    if (url.origin !== 'https://play.invalid' || !url.pathname.startsWith('/play/'))
      return route.abort()
    if (file === 'instrument.js') return route.fulfill({ contentType: 'text/javascript', body: '' })
    if (
      !/^(index\.html|play\.css|language\.js|icon\.png|board-audio\.js|devices\.js|performance\.js|practice\.js|surfaces\.js|effects\.js|take\.js|voices\.js|library\.js)$/.test(
        file,
      )
    )
      return route.abort()
    return route.fulfill({ path: path.resolve(__dirname, '../../website/play', file) })
  })
  await context.addInitScript(() => {
    for (const key of ['AudioContext', 'webkitAudioContext', 'OfflineAudioContext'])
      Object.defineProperty(window, key, { value: undefined })
    window.received = []
    document.addEventListener('bunla-note', (e) => received.push(e.detail))
    window.device = { id: 'mock', name: 'Fixture', state: 'connected' }
    window.access = { inputs: new Map([[device.id, device]]) }
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access })
  })
  await page.goto('https://play.invalid/play/index.html')
  const $ = (selector) => page.locator(selector)
  const passed = () => $('#teaching').evaluate((el) => el.classList.contains('passed'))
  const progress = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('bunla.play.practice.v1') || '{}'))
  assert(await page.evaluate(() => !window.PlaySound && !window.AudioContext))
  assert(await $('#deck').isVisible())
  assert(await $('#teaching').isHidden())
  await page.keyboard.press('a')
  assert(!(await passed()))
  assert.deepEqual(await progress(), {}, 'playing before opting in must not save lesson progress')
  await $('#showPractice').click()
  assert(await $('#teaching').isVisible())
  await page.keyboard.press('a')
  assert(await passed())
  await $('#lessonClear').click()
  assert(await $('#clearPractice').isVisible(), 'WK must not depend on browser confirm')
  assert(await $('#keepProgress').evaluate((e) => e === document.activeElement))
  await page.keyboard.press('Enter')
  assert(await passed())
  await $('#lessonClear').click()
  await page.keyboard.press('Escape')
  assert.deepEqual(await progress(), { keyboard: 1 })
  await page.evaluate(() => (received.length = 0))
  for (const control of ['#showControls', '#lessonClear', '#count']) {
    await $(control).focus()
    await page.keyboard.press('a')
    await page.keyboard.press('z')
  }
  assert.equal(await $('#octave').textContent(), '0')
  const peer = await context.newPage()
  await peer.goto(page.url())
  assert(await peer.locator('#teaching').isHidden(), 'saved progress must not open practice')
  await peer.locator('#showPractice').click()
  assert.equal(await peer.locator('#lessonCount').textContent(), '1 / 3')
  await page.bringToFront()
  await $('#lessonClear').click()
  await page.keyboard.press('a')
  await page.evaluate(() => {
    window.originalRemove = Storage.prototype.removeItem
    Storage.prototype.removeItem = () => {
      throw new Error('Storage unavailable')
    }
  })
  await $('#eraseProgress').tap()
  assert(await $('#clearPracticeError').isVisible())
  assert.deepEqual(await progress(), { keyboard: 1 })
  await page.evaluate(() => {
    Storage.prototype.removeItem = window.originalRemove
  })
  await $('#eraseProgress').tap()
  await peer.waitForFunction(
    () => document.getElementById('lessonCount').textContent === '0 / 3',
    null,
    { timeout: 3000 },
  )
  await peer.close()
  assert.deepEqual(await progress(), {})
  assert.equal(await $('#lessonCount').textContent(), '0 / 3')
  assert(!(await passed()))
  assert.deepEqual(await page.evaluate(() => received), [])

  await $('#count').selectOption('88')
  const pan = $('#keyPanRange')
  assert(await pan.isVisible())
  const position = () => $('#viewport').evaluate((v) => v.scrollLeft)
  const initial = await position()
  await pan.press('ArrowLeft')
  assert((await position()) < initial)
  await pan.press('ArrowRight')
  await $('#lowerKeys').tap()
  assert((await position()) < initial)
  await $('#higherKeys').tap()
  assert((await position()) > 0)
  for (const [key, note] of [
    ['Home', 21],
    ['End', 108],
  ]) {
    await pan.press(key)
    const visible = await $('#bed [data-note="' + note + '"]').evaluate((el) => {
      const bounds = el.getBoundingClientRect()
      const viewport = document.getElementById('viewport').getBoundingClientRect()
      return bounds.left >= viewport.left - 1 && bounds.right <= viewport.right + 1
    })
    assert(visible, 'Keyboard edge ' + note + ' must be reachable')
  }
  assert.deepEqual(await page.evaluate(() => received), [])
  await page.setViewportSize({ width: 1220, height: 760 })
  await $('#count').selectOption('25')
  await $('#keyPan').waitFor({ state: 'hidden' })
  await page.setViewportSize({ width, height })
  await $('#count').selectOption('88')
  await $('#keyPan').waitFor({ state: 'visible' })
  await $('[data-instrument=drums]').click()
  assert(!(await pan.isVisible()))
  await $('#connect').click()
  const hit = () =>
    page.evaluate(() => {
      device.onmidimessage({ data: [144, 49, 88] })
      device.onmidimessage({ data: [128, 49, 0] })
    })
  for (const change of ['unplug', 'channel']) {
    await $('[data-stage="3"]').click()
    await hit()
    if (change === 'unplug') {
      await page.evaluate(() => {
        device.state = 'disconnected'
        access.onstatechange()
        device.state = 'connected'
        access.onstatechange()
      })
    } else await $('#channel').selectOption('1')
    assert.equal(await $('#lessonFeedback').getAttribute('data-tone'), 'retry')
    await hit()
    assert(!(await passed()), change + ' must cancel the first strike')
    await hit()
    assert(await passed(), 'two fresh strikes must succeed')
  }
  assert.deepEqual(errors, [])
  await context.close()
  console.log(
    'PASS',
    width,
    'silent controls, progress dialog, piano panning, MIDI interruption and retry',
  )
}

async function run() {
  const browser = await chromium.launch({
    executablePath:
      process.env.BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio'],
    headless: true,
  })
  try {
    for (const [width, height] of [
      [390, 844],
      [540, 768],
      [820, 1024],
      [1220, 760],
    ])
      await exercise(browser, width, height)
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

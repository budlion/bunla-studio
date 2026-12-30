// SPDX-License-Identifier: Apache-2.0
// Exercise native pickers with trusted touch events. Headless Chromium exposes
// the open popup via :open but its rows are outside the page, so commit using
// the browser's own keyboard events. Never set a control value from the test.
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

async function selectNext(page, selector, arrow = 'ArrowDown') {
  const cancelWithMouse = arrow === 'Escape'
  const field = page.locator(selector)
  const expected = await field.evaluate((el, arrow) => {
    const events = (window.pickerEvents = [])
    // The OS popup is outside the page. Headless macOS Chrome can tear it
    // down before a separate CDP round trip. Sample its state during the
    // trusted click, then check both focus and the committed change afterwards.
    el.addEventListener('click', (event) => {
      if (event.isTrusted) events.push(['click', el.matches(':open')])
    }, { capture: true, once: true })
    for (const type of ['pointerdown', 'blur', 'change']) {
      el.addEventListener(
        type,
        (event) => {
          if (event.isTrusted) events.push([type, event.pointerType || el.value])
        },
        { capture: true, once: true },
      )
    }
    if (arrow === 'Escape') return el.value
    return el.options[el.selectedIndex + (arrow === 'ArrowUp' ? -1 : 1)]?.value
  }, arrow)
  assert.notEqual(expected, undefined, selector + ' has another choice')
  const box = await field.boundingBox()
  if (!selector.startsWith('#bunla-board')) {
    assert(box.width >= 44 && box.height >= 44, selector + ' has a full touch target')
  }
  // Alternate between the chevron and label so decorative overlays cannot steal a tap.
  if (cancelWithMouse) await field.click()
  else if (selector === '#count' || selector === '#input')
    await field.tap({ position: { x: box.width - 12, y: box.height / 2 } })
  else await field.tap()
  assert.deepEqual(
    await page.evaluate(() => window.pickerEvents),
    [['pointerdown', cancelWithMouse ? 'mouse' : 'touch'], ['click', true]],
    selector + ' lost focus during the tap',
  )
  assert(
    await field.evaluate((el) => el.getRootNode().activeElement === el),
    selector + ' should keep focus after a click',
  )
  await page.keyboard.press(arrow)
  if (cancelWithMouse) {
    assert.equal(await field.inputValue(), expected)
  } else {
    await page.keyboard.press('Enter')
    assert.deepEqual(
      await page.evaluate(() => pickerEvents.find(([name]) => name === 'change')),
      ['change', expected],
      selector + ' commits the next option',
    )
  }
  // Wait for the native popup to close and its replacement layout to paint
  // before tapping the adjacent field. Some changes rebuild the whole row.
  await page.waitForFunction(
    () =>
      !document.querySelector('select:open') &&
      !document.querySelector('#bunla-board')?.shadowRoot?.querySelector('select:open'),
  )
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  )
  return expected
}

async function scrollLibrary(page) {
  await page.locator('#libraryOpen').tap()
  const list = page.locator('#voiceList')
  await list.waitFor()
  const box = await list.boundingBox()
  const session = await page.context().newCDPSession(page)
  const touch = (type, ratio) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints:
        ratio == null ? [] : [{ x: box.x + box.width * 0.3, y: box.y + box.height * ratio }],
    })
  try {
    await touch('touchStart', 0.8)
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', 0.8 - i * 0.05)
      await page.evaluate(() => new Promise(requestAnimationFrame))
    }
    await touch('touchEnd')
  } finally {
    await session.detach()
  }
  await page.waitForFunction(() => document.querySelector('#voiceList').scrollTop > 0)
  const id = await list.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    return [...el.querySelectorAll('button[data-voice]')].find((option) => {
      const { top, bottom } = option.getBoundingClientRect()
      return (
        top >= rect.top && bottom <= rect.bottom && option.dataset.voice !== BunlaPlay.instrument
      )
    })?.dataset.voice
  })
  assert(id, 'scroll reveals an instrument to select')
  await list.locator('button[data-voice="' + id + '"]').tap()
  assert.equal(await page.evaluate(() => BunlaPlay.instrument), id)
  assert(!(await page.locator('#library').isVisible()))
}

async function exercise(browser, width, height, bundled) {
  const bundle = pathToFileURL(path.join(__dirname, '../Bundle/index.html')).href
  const context = await browser.newContext({
    ...devices['iPad Pro 11'],
    viewport: { width, height },
    locale: width === 834 || width === 540 ? 'zh-CN' : 'en-US',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  try {
    const errors = []
    const page = await context.newPage()
    page.setDefaultTimeout(4000)
    page.on('pageerror', (error) => errors.push(error.message))
    await context.route('**/*', (route) => {
      if (bundled && route.request().url() === bundle) return route.continue()
      const { origin, pathname } = new URL(route.request().url())
      if (
        origin !== 'https://play.invalid' ||
        !/^\/(play\/[a-z-]+\.(js|html|css|png)|studio\/(?:board(?:-editor)?\.js|(?:pdf-engine|live-score(?:-import|-pdf|-follow|-repertoire)?)\.js|live-score\.css))$/.test(pathname)
      )
        return route.abort()
      if (pathname === '/play/instrument.js')
        return route.fulfill({ contentType: 'text/javascript', body: '' })
      return route.fulfill({ path: path.join(__dirname, '../../website', pathname) })
    })
    await context.addInitScript((bundled) => {
      if (bundled) {
        window.bunlaPlatform = 'ipad'
        window.webkit = {
          messageHandlers: {
            playMidi: {
              postMessage({ type, id }) {
                if (type === 'list')
                  queueMicrotask(() =>
                    playMidiDevices([
                      { id: 'A', name: 'Keyboard A' },
                      { id: 'B', name: 'Keyboard B' },
                    ]),
                  )
                if (type === 'connect') window.selectedInput = id
              },
            },
          },
        }
      }
      for (const key of ['AudioContext', 'webkitAudioContext', 'OfflineAudioContext'])
        Object.defineProperty(window, key, { value: undefined })
      const inputs = new Map(
        ['A', 'B'].map((id) => [id, { id, name: 'Keyboard ' + id, state: 'connected' }]),
      )
      Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => ({ inputs }) })
      window.strikes = []
      document.addEventListener('bunla-note', ({ detail }) => {
        if (detail.velocity) strikes.push(detail.source)
      })
    }, bundled)
    await page.goto(bundled ? bundle : 'https://play.invalid/play/index.html')
    const $ = (selector) => page.locator(selector)
    assert(await page.evaluate(() => !window.AudioContext))
    if (bundled) await page.evaluate(() => bunlaActivateMIDI())
    else await $('#connect').tap()
    assert.equal(await $('#input').inputValue(), 'A')
    await selectNext(page, '#input')
    assert.equal(await page.evaluate(() => localStorage.getItem('bunla.play.port')), 'B')
    if (bundled) assert.equal(await page.evaluate(() => selectedInput), 'B')
    await selectNext(page, '#channel')
    assert.equal(await $('#channel').inputValue(), '1')
    const count = await selectNext(page, '#count')
    assert.equal(await $('#bed [data-note]').count(), Number(count))
    const anchor = await selectNext(page, '#anchor')
    assert.equal(await $('#bed [data-note]').first().getAttribute('data-note'), anchor)
    assert.deepEqual(await page.evaluate(() => strikes), [])
    await $('#bed [data-note="60"]').tap()
    await page.keyboard.press('a')
    assert.deepEqual(await page.evaluate(() => strikes), ['pointer', 'typing'])
    await $('#showFX').tap()
    const effect = await selectNext(page, '#fxAdd')
    assert.equal(await $('#rackSlots [data-k]').first().getAttribute('data-k'), effect)
    await $('#showBoard').tap()
    await selectNext(page, '#bunla-board #add')
    assert.equal(await $('#bunla-board #nodes').inputValue(), '1')
    await selectNext(page, '#bunla-board #nodes', 'ArrowUp')
    assert.equal(await $('#bunla-board #nodes').inputValue(), '0')
    await $('#bunla-board #wiring').tap()
    await selectNext(page, '#bunla-board #route select', 'ArrowUp')
    assert.equal(await $('#bunla-board #route select').inputValue(), '0')
    await $('#bunla-board #close').tap()
    await scrollLibrary(page)
    await selectNext(page, '#channel', 'Escape')
    assert.deepEqual(errors, [])
    console.log(
      'PASS',
      bundled ? 'iPad bundle' : 'tablet web',
      width,
      height,
      'touch pickers, resumed performance, pedal routing, instrument list swipe',
    )
  } finally {
    await context.close()
  }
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
      [834, 1194],
      [1194, 834],
      [540, 820],
    ]) {
      await exercise(browser, width, height, true)
    }
    await exercise(browser, 820, 1024, false)
  } finally {
    await browser.close()
  }
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

// SPDX-License-Identifier: Apache-2.0
// Exercise the bundled UI with synthetic host flags and no audio or MIDI hardware.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const path = require('node:path')

async function exercise(browser, host, width, height) {
  const touch = host === 'ipad'
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    locale: touch ? 'zh-CN' : 'en-US',
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(5000)
  await page.addInitScript((platform) => {
    window.bunlaPlatform = platform
    for (const key of ['AudioContext', 'webkitAudioContext', 'OfflineAudioContext'])
      Object.defineProperty(window, key, { value: undefined })
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: async () => ({ inputs: new Map() }),
    })
    window.noteEvents = 0
    document.addEventListener('bunla-note', () => window.noteEvents++)
  }, host)
  await page.goto(pathToFileURL(path.resolve(__dirname, '../Bundle/index.html')).href)
  const $ = (selector) => page.locator(selector)
  const activate = (selector) => (touch ? $(selector).tap() : $(selector).click())
  const family = (id) => activate('#library button[data-family="' + id + '"]')
  const voices = () => $('#library button[data-voice]:visible').evaluateAll((rows) =>
    rows.map((row) => row.dataset.voice).sort(),
  )
  const freePlay = async () => {
    assert(await $('#teaching').isHidden())
    assert(await $('#showPractice').isVisible())
    assert((await $('#showPractice').innerText()).trim(), 'Practice must have a visible label')
    assert.equal(await $('#bed .target, .bsv-guide').count(), 0, 'no lesson guides in free play')
  }
  const search = $('#voiceSearch')
  const fits = async () => {
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'page overflows at ' + width,
    )
    if (await $('#library').isVisible()) {
      assert(
        await $('#library').evaluate((dialog) => {
          const { left, top, right, bottom } = dialog.getBoundingClientRect()
          return left >= -1 && top >= -1 && right <= innerWidth + 1 && bottom <= innerHeight + 1
        }),
        'instrument picker clipped at ' + width,
      )
    }
  }
  const open = async () => {
    if (touch) await activate('#libraryOpen')
    else await page.keyboard.press('Meta+k')
    await $('#library').waitFor()
    assert.equal(
      await search.evaluate((el) => el === document.activeElement),
      !touch,
      'only the Mac shortcut should focus search automatically',
    )
    await fits()
  }
  assert.equal(await $('html').getAttribute('data-host'), host)
  assert.equal(await $('html').getAttribute('lang'), touch ? 'zh-CN' : 'en')
  await freePlay()
  assert(await $('#deck').isVisible())
  assert.equal(await $('#showControls').getAttribute('aria-expanded'), 'true')
  await fits()
  await open()
  await search.pressSequentially('asdfghjkl')
  assert.deepEqual(await voices(), [])
  assert.equal(await page.evaluate(() => window.noteEvents), 0, 'search must not play notes')
  await search.fill('')
  if (!touch) {
    await search.press('ArrowDown')
    assert.equal(await page.evaluate(() => document.activeElement.dataset.voice), 'keyboard')
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.evaluate(() => document.activeElement.dataset.voice), 'epiano')
  }
  await page.keyboard.press('Escape')
  await $('#library').waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => BunlaPlay.instrument), 'keyboard')
  if (touch) await $('#bed [data-note="60"]').tap()
  else {
    await page.keyboard.down('a')
    assert.deepEqual(await page.evaluate(() => BunlaPlay.notes.map((v) => v.midi)), [60])
    await page.keyboard.up('a')
  }
  assert.equal(await $('#lessonCount').textContent(), '0 / 3', 'free play must not score C4')
  assert.equal(await $('.note-glyph').count(), 0, 'reduced motion suppresses flourishes')
  if (!touch) {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.keyboard.press('s')
    assert.equal(await $('.note-glyph').count(), 1)
    assert(await $('.note-glyph').isVisible(), 'the toolbar still shows notes when the compact meter is hidden')
    await $('.note-glyph').waitFor({ state: 'detached' })
    await page.emulateMedia({ reducedMotion: 'reduce' })
  }
  await activate('#showPractice')
  assert(await $('#teaching').isVisible())
  assert(await $('#bed [data-note="60"].target').isVisible())
  await activate('#bed [data-note="60"]')
  assert.equal(await $('#lessonCount').textContent(), '1 / 3')
  await activate('#lessonFree')
  await freePlay()
  assert(await $('#deck').isVisible())
  await open()
  await family('all')
  const all = await voices()
  assert.equal(all.length, 40)
  assert.deepEqual(all, await page.evaluate(() => Object.keys(PlayVoices).sort()))
  await family('guitars')
  assert.deepEqual(await voices(), ['bass', 'distortion', 'guitar', 'nylon', 'overdrive'])
  await family('keys')
  assert.deepEqual(await voices(), ['accordion', 'celesta', 'epiano', 'harpsichord', 'keyboard', 'organ'])
  await family('all')
  await search.fill('Violin')
  assert.deepEqual(await voices(), ['violin'])
  await activate('#library button[data-favorite="violin"]')
  await search.fill('小提琴')
  assert.deepEqual(await voices(), ['violin'])
  if (touch) await activate('#library button[data-voice="violin"]')
  else await search.press('Enter')
  await $('#library').waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => BunlaPlay.instrument), 'violin')
  if (!touch) {
    // Return to the instrument immediately, including Space for sustain.
    await page.keyboard.down('a')
    await page.keyboard.down('Space')
    await page.keyboard.up('a')
    assert.equal(await page.evaluate(() => BunlaPlay.notes.length), 1)
    await page.keyboard.up('Space')
    assert.equal(await page.evaluate(() => BunlaPlay.notes.length), 0)
    assert.equal(await $('#library').isVisible(), false)
  }
  await freePlay()
  assert.equal(await $('#lessonStages [data-stage]').count(), 3)
  await activate('#showFX')
  assert(await $('#teaching').isHidden())
  await activate('#starter')
  assert.equal(await $('.fxSlot[data-k]').count(), 2)
  await fits()
  await open()
  await family('keys')
  await activate('#library button[data-voice="keyboard"]')
  assert.equal(await page.evaluate(() => BunlaPlay.instrument), 'keyboard')
  assert.equal(await $('.fxSlot[data-k]').count(), 0, 'each instrument owns its effects')
  await activate('#showFX')
  await freePlay()
  assert.equal(await $('#lessonCount').textContent(), '1 / 3')
  await open()
  await family('favorites')
  await activate('#library button[data-voice="violin"]')
  await activate('#showFX')
  assert.equal(await $('.fxSlot[data-k]').count(), 2, 'the violin rack survives switching')
  await page.reload()
  await freePlay()
  await open()
  await family('favorites')
  assert.deepEqual(await voices(), ['violin'], 'favorites survive relaunch')
  if (width === 1194) {
    await page.setViewportSize({ width: 375, height: 812 })
    await fits()
    assert.deepEqual(await voices(), ['violin'], 'rotation and Split View preserve the filter')
  }
  if (width === 820) {
    await page.setViewportSize({ width: 500, height: 610 })
    await search.fill('violin')
    const visible = await page.evaluate(() => {
      const vv = window.visualViewport
      Object.defineProperty(vv, 'height', { configurable: true, value: 202 })
      vv.dispatchEvent(new Event('resize'))
      const row = document.querySelector('.voiceRow').getBoundingClientRect()
      const list = document.querySelector('#voiceList').getBoundingClientRect()
      return Math.min(row.bottom, list.bottom, vv.height) - Math.max(row.top, list.top, 0)
    })
    assert(visible >= 48, 'Split View must leave a tappable result above the keyboard')
  }
  assert.deepEqual(errors, [])
  await page.close()
  console.log('PASS instrument library', host, width, height)
}

async function hotplug(browser) {
  const page = await browser.newPage()
  await page.addInitScript(() => {
    window.bunlaPlatform = 'mac'
    Object.defineProperty(window, 'AudioContext', { value: undefined })
    window.webkit = { messageHandlers: { playMidi: { postMessage() {} } } }
  })
  await page.goto(pathToFileURL(path.resolve(__dirname, '../Bundle/index.html')).href)
  await page.evaluate(() => {
    localStorage.setItem('bunla.play.port', 'gone')
    bunlaActivateMIDI()
    playMidiDevices([])
  })
  await page.keyboard.press('Meta+k')
  await page.locator('#voiceSearch').fill('flute')
  const ports = [{ id: 'one', name: 'Keys' }, { id: 'two', name: 'Keys' }]
  await page.evaluate((rows) => playMidiDevices(rows), ports)
  assert.equal(await page.locator('#input').inputValue(), 'one')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'voiceSearch')
  assert.equal(await page.locator('#voiceSearch').inputValue(), 'flute')
  await page.keyboard.press('Escape')
  await page.locator('#nextInput').click()
  await page.evaluate(() => {
    playMidiReceive('two', [144, 60, 80])
    playMidiReceive('two', [128, 60, 0])
  })
  assert.equal(await page.locator('#lessonCount').textContent(), '0 / 3', 'MIDI free play')
  await page.locator('#showPractice').click()
  const progress = await page.locator('#lessonCount').textContent()
  await page.evaluate(() => playMidiReceive('two', [144, 60, 80]))
  assert.equal(await page.evaluate(() => BunlaPlay.notes.length), 1)
  await page.keyboard.press('Meta+k')
  await page.evaluate(() => {
    playMidiReceive('two', [128, 60, 0])
    playMidiReceive('two', [144, 60, 80])
  })
  assert.equal(await page.evaluate(() => BunlaPlay.notes.length), 0, 'no new voices under picker')
  await page.evaluate(() => playMidiReceive('two', [128, 60, 0]))
  assert.equal(await page.locator('#lessonCount').textContent(), progress)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#input').inputValue(), 'two')
  await page.evaluate(() => {
    playMidiReceive('two', [176, 64, 127])
    playMidiReceive('two', [144, 60, 80])
    playMidiReceive('two', [128, 60, 0])
  })
  assert.equal(await page.evaluate(() => BunlaPlay.notes.length), 1)
  await page.locator('#panic').click()
  assert.equal(await page.evaluate(() => BunlaPlay.notes.length), 0)
  assert.equal(await page.locator('#input').inputValue(), 'two')
  assert(await page.locator('#signal.lit').count())
  await page.locator('#input').selectOption('')
  await page.evaluate((rows) => playMidiDevices(rows), ports)
  assert.equal(await page.locator('#input').inputValue(), '')
  await page.close()
  console.log('PASS native MIDI fallback, focus, explicit clearing, cycling and stop with sustain')
}

;(async () => {
  const browser = await chromium.launch({
    executablePath:
      process.env.BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--mute-audio'],
  })
  try {
    await hotplug(browser)
    await exercise(browser, 'mac', 1180, 800)
    await exercise(browser, 'mac', 680, 480)
    for (const [width, height] of [[820, 1180], [1194, 834], [375, 812]])
      await exercise(browser, 'ipad', width, height)
  } finally {
    await browser.close()
  }
})().catch((error) => {
  console.error(error)
  process.exit(1)
})

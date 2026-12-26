// Run with node website/checks/live-score.cjs. All requests are fulfilled
// from this checkout. No real audio, MIDI devices, or remote content.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const website = path.resolve(__dirname, '..')
const fixture = require('../../Examples/Canon-Classical.json')
const submitted = {
  name: 'local.json',
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      title: fixture.title,
      bpm: fixture.bars[0].bpm,
      bars: fixture.bars.length,
      tracks: fixture.parts,
    }),
  ),
}
const testOrigin = 'https://bunla.test'
async function check() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    const p = await browser.newPage({
      viewport: { width: 1280, height: 820 },
      locale: 'zh-CN',
      hasTouch: true,
      serviceWorkers: 'block',
    })
    const errors = []
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.stack)
    })
    p.setDefaultTimeout(5500)
    await p.route('**/*', (r) => {
      const url = new URL(r.request().url())
      if (url.protocol === 'file:') return r.continue()
      if (url.origin !== testOrigin) return r.abort()
      const f = path.resolve(website, '.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''))
      if (!f.startsWith(website + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return r.abort()
      return r.fulfill({ path: f })
    })
    const reader = p.locator('#bunla-live-score')
    const panel = reader.locator('#app')
    const range = reader.locator('input[type=range]')
    const tap = (sel) => reader.locator(sel).tap()
    const jump = async () => {
      const before = await range.inputValue()
      const motion = await panel.getAttribute('data-motion')
      await tap('#detail')
      assert.equal(await range.inputValue(), before)
      assert.equal(await panel.getAttribute('data-motion'), motion === 'line' ? 'jump' : 'line')
    }
    async function fit() {
      const bad = await panel.evaluate((node) => {
        const bad = []
        const selectors = ['header button', 'footer button', '.voice']
        for (const b of node.querySelectorAll(selectors.join(','))) {
          if (!b.offsetWidth || b.disabled) continue
          const rect = b.getBoundingClientRect()
          const el = node.getRootNode().elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          if (
            !b.contains(el) ||
            rect.x < -0.5 ||
            rect.right > innerWidth + 0.5 ||
            rect.bottom > innerHeight + 0.5
          )
            bad.push(b.id || b.className)
        }
        return bad
      })
      assert.deepEqual(bad, [], JSON.stringify(p.viewportSize()))
    }
    async function verify(product, url) {
      await p.setViewportSize({ width: 1280, height: 820 })
      await p.goto(url)
      const entry = p.locator(product === 'play' ? '#showLiveScore' : '[data-act="live-score"]').first()
      await entry.tap()
      await reader.waitFor()
      if (product === 'play') {
        await reader.locator('#browse').waitFor()
        await tap('#open-library')
        assert.equal(await reader.locator('[data-work]').count(), 200)
        await tap('.rp-head button')
        await reader.locator('#file').setInputFiles(submitted)
      }
      await reader.locator('#detail').waitFor()
      await range.evaluate((e) => {
        e.value = 1650
        e.dispatchEvent(new Event('input'))
      })
      await p.waitForTimeout(100)
      assert(Number(await range.inputValue()) > 0)
      await jump()
      await tap('#settings')
      await tap('[data-option=light]')
      assert.equal(await panel.evaluate((e) => e.classList.contains('ink')), false)
      await tap('#read')
      assert.equal(await reader.locator('#detail').isVisible(), false)
      await tap('#listen')
      const motion = await panel.getAttribute('data-motion')
      const title = await reader.locator('h1').textContent()
      await require('./score-repertoire.cjs')(p, reader)
      await reader
        .locator('#file')
        .setInputFiles({ name: 'invalid.xml', mimeType: 'text/xml', buffer: Buffer.from('<invalid/>') })
      await reader.locator('#msg').waitFor()
      assert.equal(await reader.locator('h1').textContent(), title)
      for (const [width, height] of [
        [1366, 1024],
        [1024, 768],
        [820, 1180],
        [768, 600],
        [560, 780],
        [390, 760],
        [320, 568],
        [740, 370],
      ]) {
        await p.setViewportSize({ width, height })
        await p.waitForTimeout(75)
        await fit()
      }
      await p.setViewportSize({ width: 820, height: 1180 })
      await tap('#play')
      await reader.locator('#keyboard .want').first().waitFor()
      await tap('#back')
      await reader.waitFor({ state: 'detached' })
      await entry.tap()
      if (!(await panel.count()))
        console.log(
          'No active panel after tap',
          await p.evaluate(() => [
            document.activeElement.outerHTML.slice(0, 125),
            document.querySelector('dialog[open]')?.id,
          ]),
        )
      assert.equal(await panel.getAttribute('data-motion'), motion)
      assert.equal(await panel.evaluate((e) => e.classList.contains('ink')), false)
      await p.keyboard.press('Escape')
      await reader.waitFor({ state: 'detached' })
      console.log(product, 'OK', new URL(url).protocol)
    }
    await verify('studio', testOrigin + '/studio/?lang=zh&canon=classical')
    await verify('play', testOrigin + '/play/?lang=zh')
    if (process.env.STUDIO_HTML)
      await verify('studio', pathToFileURL(process.env.STUDIO_HTML).href + '?lang=zh&canon=classical')
    if (process.env.PLAY_HTML) await verify('play', pathToFileURL(process.env.PLAY_HTML).href)
    // Same asynchronous bridge as the WKWebView host. Count draws instead
    // of relying on rendered pixel colors. Never start an audio engine.
    const result = await p.evaluate(async (score) => {
      const writes = [],
        events = []
      const controller = window.BunlaLiveScore.open({
        score,
        lang: 'zh',
        product: 'Studio',
        sound: () => events.push('sound'),
        onPreference: (p) => writes.push(p),
        transport: {
          initial: { beat: 32, bpm: 72, playing: true },
          play: () => events.push('play'),
          pause: () => events.push('pause'),
          seek: () => events.push('seek'),
        },
      })
      const root = document.querySelector('#bunla-live-score>div').shadowRoot
      const get = (s) => root.querySelector(s)
      const position = () => +get('input[type=range]').value
      const curves = () => {
        const ctx = get('canvas').getContext('2d')
        let dots = 0
        const arc = ctx.arc
        ctx.arc = function (...args) {
          if (args[2] > 2.4) dots++
          return arc.apply(this, args)
        }
        get('#settings').click()
        get('[data-option="jump"]').click()
        ctx.arc = arc
        return dots
      }
      const next = () => new Promise((r) => requestAnimationFrame(r))
      await next()
      const first = position(),
        dots = curves()
      const positions = []
      for (let i = 1; i <= 8; i++) {
        controller.sync(32 + i * 0.045, true, 72)
        positions.push(position())
        get('#detail').click()
        await next()
      }
      const stayedPlaying = get('#toggle').getAttribute('aria-label') === '暂停'
      controller.sync(33, false, 72)
      const a = position()
      get('#detail').click()
      const b = position()
      controller.close()
      return { first, positions, dots, stayedPlaying, events, writes, a, b }
    }, JSON.parse(submitted.buffer))
    assert.equal(result.stayedPlaying, true)
    assert.deepEqual(result.events, [])
    assert(result.positions.at(-1) > result.first)
    assert.equal(result.a, result.b)
    assert.equal(result.dots, 3)
    assert.deepEqual([...new Set(result.writes.map((p) => p.motion))].sort(), ['jump', 'line'])
    // Play follows its own timebase. Its observer must never retrigger notes on
    // a visual change or advance wait-for-me on the wrong input.
    const independent = await p.evaluate(async (score) => {
      const events = []
      const c = window.BunlaLiveScore.open({
        product: 'Play',
        score,
        lang: 'zh',
        sound: (pitch, down) => events.push([pitch, down]),
      })
      const root = document.querySelector('#bunla-live-score>div').shadowRoot
      const get = (s) => root.querySelector(s)
      const range = get('input[type=range]')
      const position = () => Number(range.value)
      get('#play').click()
      const start = position(),
        first = score.tracks[0].notes[0].pitch
      c.input(first + 1, true)
      c.input(first + 1, false)
      const wrong = position()
      c.input(first, true)
      c.input(first, false)
      const right = position()
      get('#listen').click()
      get('#toggle').click()
      await new Promise((r) => setTimeout(r, 45))
      const cursor = position(),
        count = events.length
      for (let i = 0; i < 4; i++) get('#detail').click()
      const same = cursor === position() && events.length === count
      const stillRunning = get('#toggle').getAttribute('aria-label') === '暂停'
      c.close()
      return { wrong, start, right, same, stillRunning, events }
    }, JSON.parse(submitted.buffer))
    assert.equal(independent.wrong, independent.start)
    assert(independent.right > independent.start)
    assert(independent.same && independent.stillRunning)
    const active = new Set()
    for (const [pitch, down] of independent.events) {
      if (down) active.add(pitch)
      else active.delete(pitch)
    }
    assert(independent.events.length > 0 && !active.size)
    await require('./score-follow.cjs')(p,reader)
    assert.deepEqual(errors, [])
    console.log('PASS live score transport, trails, persistence, safe import and responsive touch')
  } finally {
    await browser.close()
  }
}
check().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

// Run from Tempo with Playwright on NODE_PATH. Optionally pass a screenshot directory.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')

async function check(browser) {
  const page = await browser.newPage({
    offline: true,
    hasTouch: true,
    viewport: { width: 1350, height: 690 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 180))
  })
  await page.setContent(`<style>
    body{margin:0;display:flex;background:#232044} main{width:500px;height:664px}
    aside{display:grid;grid-template-columns:repeat(3,280px)}
    article{position:relative;height:340px}
  </style><main></main><aside></aside>`)
  await page.addStyleTag({ path: 'Web/face.css' })
  await page.addScriptTag({ path: 'Web/face.js' })
  const art = {}
  for (const name of ['classic', 'pocket', 'fader', 'bunny']) {
    const file = name + '.png'
    art[file] = 'data:image/png;base64,' + fs.readFileSync(path.join('Web', file), 'base64')
  }
  const matching = await page.evaluate((images) => {
    globalThis.TempoArt = images
    const state = { gains: [1, 1, 1], beat: ['ac', '', '', ''] }
    const view = TempoFace.mount(document.querySelector('main'), (delta) => {
      window.changes.push(delta)
      view.update(Object.assign(state, delta))
    })
    window.selectSkin = (skin) => {
      window.changes = []
      view.update(Object.assign(state, { skin, bpm: 96 }))
    }
    const skins = [0, 1, 2, 3, 4, 5]
    const aside = document.querySelector('aside')
    aside.innerHTML = skins.map((i) => '<article>' + TempoFace.preview(i) + '</article>').join('')
    if (aside.innerHTML.includes('base64')) throw Error('Image data included in markup')
    for (const image of aside.querySelectorAll('image')) {
      const source = images[image.dataset.tempoArt]
      if (!source || image.hasAttribute('href')) throw Error('Invalid artwork placeholder')
      image.setAttribute('href', source)
    }
    function calibration(root) {
      return [...root.querySelectorAll('.tf-move,.tf-mark,.tf-digit,.tf-gain,.tf-gain-text')].map((el) => [
        el.getAttribute('transform'),
        el.getAttribute('opacity'),
        el.textContent.trim(),
      ])
    }
    return skins.map((skin) => {
      selectSkin(skin)
      const main = document.querySelector('main')
      const thumb = aside.children[skin]
      const ids = [...document.querySelectorAll('[id]')].map((el) => el.id)
      const sample = document.createElement('template')
      sample.innerHTML = TempoFace.preview(skin)
      ids.push(...[...sample.content.querySelectorAll('[id]')].map((el) => el.id))
      if (new Set(ids).size !== ids.length) throw Error('Colliding SVG IDs')
      for (const root of [main, thumb]) {
        if (root.querySelectorAll('image').length !== ([1, 4].includes(skin) ? 0 : 1))
          throw Error('Unexpected image for skin ' + skin)
      }
      return JSON.stringify(calibration(main)) === JSON.stringify(calibration(thumb))
    })
  }, art)
  assert.deepEqual(matching, Array(6).fill(true))
  const changes = () => page.evaluate(() => window.changes)
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  for (const skin of [1, 3, 4]) {
    await page.evaluate((i) => selectSkin(i), skin)
    const hit = page.locator('.tf-angle-hit')
    const { x, y, width, height } = await hit.boundingBox()
    const cx = x + width / 2,
      cy = y + height / 2
    const point = (a) => [cx + width * 0.35 * Math.sin(a), cy - height * 0.35 * Math.cos(a)]
    if (process.argv[2])
      await page.screenshot({ path: path.join(process.argv[2], 'faces-' + skin + '.png') })
    await page.mouse.click(...point(1), { delay: 320 })
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(...point(0), { steps: 5 })
    await page.mouse.move(...point(1))
    await page.mouse.up()
    assert.deepEqual(await changes(), [], 'hold and center drag')
    await page.mouse.move(...point(0))
    await page.mouse.down()
    await page.mouse.move(cx, cy)
    await page.mouse.move(...point(Math.PI))
    assert.deepEqual(await changes(), [], 'passing through center')
    await page.mouse.move(...point(Math.PI + 0.35))
    const rotated = await changes()
    assert.equal(rotated.length, 1)
    assert.ok(rotated[0].bpm > 96 && rotated[0].bpm < 115, 'continuous clockwise seam')
    await page.mouse.move(...point(Math.PI))
    await page.mouse.up()
    assert.equal((await changes()).at(-1).bpm, 96)
    // A straight segment crossing the hub between two sampled points must also be ignored.
    await page.mouse.move(cx, cy - height * 0.11)
    await page.mouse.down()
    await page.mouse.move(cx + width * 0.11, cy)
    await page.mouse.up()
    assert.equal((await changes()).length, 2, 'unsampled hub crossing')
    const finger = (id, angle) => {
      const [x, y] = point(angle)
      return { id, x, y }
    }
    await touch('touchStart', finger(1, 0))
    await touch('touchStart', finger(1, 0), finger(2, 1))
    await touch('touchMove', finger(1, 0), finger(2, 2))
    await touch('touchCancel')
    assert.equal((await changes()).length, 2, 'ignore secondary pointer')
    await touch('touchStart', finger(3, 0))
    await touch('touchMove', finger(3, 0.5))
    await touch('touchEnd')
    assert.ok((await changes()).at(-1).bpm > 96, 'fresh gesture after cancellation')
    await page.evaluate((i) => selectSkin(i), skin)
    for (const [key, bpm] of [
      ['ArrowRight', 97],
      ['Home', 40],
      ['End', 208],
      ['Shift+ArrowDown', 198],
    ]) {
      await hit.press(key)
      assert.equal(await hit.getAttribute('aria-valuenow'), String(bpm))
      assert.deepEqual((await changes()).at(-1), { bpm })
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS: six calibrated 96 BPM previews, unique SVGs, offline images, rotary and keyboard controls',
  )
}

;(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    await check(browser)
  } finally {
    await browser.close()
  }
})()

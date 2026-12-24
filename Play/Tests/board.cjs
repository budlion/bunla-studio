// SPDX-License-Identifier: Apache-2.0
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
// Build each adapter in an isolated graph. A numerical impulse exercises the
// actual control paths at two sample rates without using an audio device.
async function verifyAdapter() {
  const kinds = Object.keys(BunlaBoard.catalog)
  for (const rate of [44100, 48000]) {
    for (const kind of kinds) {
      const ctx = new OfflineAudioContext(2, Math.floor(rate / 4), rate)
      const source = ctx.createBufferSource()
      source.buffer = ctx.createBuffer(1, 128, rate)
      source.buffer.getChannelData(0)[0] = 0.5
      const preset = BunlaBoard.blank(kind)
      preset.graph = BunlaBoard.insert(preset.graph, kind)
      const gain = (v) => {
        const n = ctx.createGain()
        n.gain.value = v
        return n
      }
      const path = connectPlayBoard(ctx, source, preset, (n) => n, gain)
      path.tail.connect(ctx.destination)
      const edited = structuredClone(preset)
      edited.graph.nodes.at(-1).values[0] = BunlaBoard.ranges(kind, 0)[0]
      if (!path.update(edited) || path.update({ ...preset, bypass: true }))
        throw Error('Parameter path ' + kind)
      source.start()
      const result = await ctx.startRendering()
      for (let c = 0; c < 2; c++) {
        const samples = result.getChannelData(c)
        if (!samples.every(Number.isFinite)) throw Error('Nonfinite ' + kind)
        if (kind !== 'gate' && !samples.some((v) => Math.abs(v) > 1e-6)) throw Error('Silent ' + kind)
      }
    }
  }
  return kinds.length
}
const site = path.resolve(__dirname, '../../website')

async function test(browser) {
  const page = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 1300, height: 850 },
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  const board = page.locator('#bunla-board')
  const field = (id) => board.locator('#' + id)
  const click = (id) => field(id).click()
  const add = (kind) => field('add').selectOption(kind)
  async function shot(name) {
    if (process.env.BOARD_SHOTS)
      await page.screenshot({ path: path.join(process.env.BOARD_SHOTS, name + '.png') })
  }
  async function download() {
    const [dl] = await Promise.all([page.waitForEvent('download'), click('save')])
    return JSON.parse(await fs.readFile(await dl.path(), 'utf8'))
  }
  async function upload(file) {
    await field('file').setInputFiles({
      name: 'session.bunla.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(file)),
    })
  }
  await page.goto(pathToFileURL(path.resolve(__dirname, '../Bundle/index.html')).href)
  const saved = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('bunla.play.board.v1.keyboard')))
  assert.equal(await page.evaluate(verifyAdapter), 14)
  console.log('PASS Play OfflineAudioContext, all 13 effects and Blend at 44.1 and 48 kHz')
  await page.click('#showBoard')
  assert.equal(await board.locator('.terminal[data-linked=true]').count(), 2)
  await add('overdrive')
  await add('amp')
  await add('blend')
  await board.locator('[data-join="b"]').click()
  await add('reverb')
  await field('nodes').selectOption('4')
  await field('param-0').evaluate((el) => {
    el.value = 0.35
    el.dispatchEvent(new Event('input'))
    el.dispatchEvent(new Event('change'))
  })
  await click('listen')
  assert.equal(await field('listen').getAttribute('aria-pressed'), 'true')
  assert.equal(await saved(), null)
  await click('menu')
  await field('name').fill('Practice room')
  await field('name').blur()
  await click('fit')
  assert.equal(await board.locator('.monitor[data-linked=true]').count(), 1)
  await shot('Play')
  const preset = await download()
  assert.deepEqual(
    preset,
    JSON.parse(await fs.readFile(path.resolve(site, '../Examples/Practice-room.bunla.json'), 'utf8')),
  )
  if (process.env.BOARD_SHOTS)
    await fs.writeFile(
      path.join(process.env.BOARD_SHOTS, 'Practice-room.bunla.json'),
      JSON.stringify(preset, null, 2) + '\n',
    )
  const { nodes } = preset.graph
  assert.deepEqual(
    nodes.map((n) => n.kind),
    ['overdrive', 'amp', 'eq', 'blend', 'reverb'],
  )
  assert.deepEqual([nodes[3].a, nodes[3].b, nodes[3].values[0]], [2, 5, 0.35])
  await click('apply')
  assert.deepEqual(await saved(), preset)
  await page.click('#showFX')
  await page.click('#fxUndo')
  assert.equal(await saved(), null)
  await page.click('#fxRedo')
  assert.deepEqual(await saved(), preset)
  await page.reload()
  await page.click('#showBoard')
  assert.equal(await board.locator('.unit').count(), 5)
  await click('bypass')
  await click('close')
  assert.deepEqual(await saved(), preset)
  console.log('PASS Play create, insert on B, audition, apply, host undo/redo, save, restart, cancel')
  await page.route('https://board.invalid/**', async (route) => {
    const file = path.resolve(site, '.' + new URL(route.request().url()).pathname)
    if (!file.startsWith(site + path.sep)) return route.abort()
    await route.fulfill({ path: file }).catch(() => route.fulfill({ status: 404, body: '' }))
  })
  await page.goto('https://board.invalid/studio/index.html?stage=1&lang=zh')
  await page.waitForSelector('body[data-audio=wasm]')
  const entry = page.locator('[data-act="instrument-board"]:visible').first()
  await entry.click()
  await upload(preset)
  await board.locator('.unit.blend').waitFor()
  await click('menu')
  assert.deepEqual(await download(), preset)
  const broken = structuredClone(preset)
  broken.graph.nodes[0].a = 4
  await upload(broken)
  await page.waitForFunction(() =>
    document
      .getElementById('bunla-board')
      .shadowRoot.getElementById('hint')
      .textContent.match(/feed back|cycle|loop|循环|回路/i),
  )
  assert.deepEqual(await download(), preset)
  await click('menu')
  await click('listen')
  await click('apply')
  assert.equal(await entry.getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Control+z')
  assert.equal(await entry.getAttribute('aria-pressed'), 'false')
  await page.keyboard.press('Control+Shift+z')
  assert.equal(await entry.getAttribute('aria-pressed'), 'true')
  await entry.click()
  await click('menu')
  assert.deepEqual(await download(), preset)
  await click('menu')
  for (const [width, height] of [
    [1194, 834],
    [820, 1180],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await field('nodes').selectOption('2')
    if (width === 1194) {
      await click('menu')
      await click('fit')
      await click('menu')
    }
    await shot('Studio-' + width)
    if (width === 1194) {
      await click('menu')
      for (let i = 0; i < 3; i++) await click('larger')
      await click('menu')
    }
    assert.ok((await field('add').boundingBox()).width >= 80)
    assert.ok((await field('close').boundingBox()).x < width - 30)
    assert.ok(await field('apply').isVisible())
    await click('compact')
    await click('compact')
  }
  await click('close')
  await page.goto('https://board.invalid/studio/index.html?lang=en')
  await page.locator('[data-act="tab:keys"]').first().click()
  await entry.click()
  await upload(preset)
  await board.locator('.unit.blend').waitFor()
  await click('apply')
  assert.equal(await entry.getAttribute('aria-pressed'), 'true')
  await entry.click()
  await click('menu')
  await click('restore')
  assert.equal(await entry.getAttribute('aria-pressed'), 'false')
  if (process.env.BUNLA_PORTABLE) {
    await page.setViewportSize({ width: 1280, height: 820 })
    await page.goto(pathToFileURL(process.env.BUNLA_PORTABLE).href + '?stage=1')
    await page.waitForSelector('body[data-audio=wasm]')
    await entry.click()
    await upload(preset)
    await board.locator('.unit.blend').waitFor()
    await click('menu')
    assert.deepEqual(await download(), preset)
    console.log('PASS portable Studio from disk with embedded editor and renderer')
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS Studio imports exact Play JSON, rejects cycle, undo/redo, narrow viewports and re-export',
  )
}
;(async () => {
  const b = await chromium.launch({ executablePath: process.env.BROWSER_PATH, args: ['--mute-audio'] })
  try {
    await test(b)
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

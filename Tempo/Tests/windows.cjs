'use strict'
// Two tabs of the same local URL, isolated from the system's browser profile.
// Drive the real session protocol without connecting a physical audio device.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const url = pathToFileURL(path.resolve(process.argv[2] || 'Web/index.html')).href
async function run(browser) {
  const context = await browser.newContext({ offline: true, locale: 'zh-CN' })
  const errors = []
  const open = async () => {
    const p = await context.newPage()
    p.setDefaultTimeout(4500)
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(url)
    await p.evaluate(() => {
      // Leave the page in Web mode so locks and recovery remain exercised.
      window.TempoClock = {
        start(c) {
          window.config = c
          window.tempoNative({
            type: 'tick',
            bar: 0,
            index: 0,
            seconds: 0,
            quiet: false,
            revision: c.revision,
            bpm: c.bpm,
          })
        },
        stop() {
          window.tempoNative({ type: 'stopped', reason: 'user', seconds: 62 })
        },
        interrupt() {},
      }
    })
    return p
  }
  const press = (p, a) =>
    p
      .locator('[data-act="' + a + '"]:visible')
      .first()
      .click()
  const current = (p) => p.evaluate(() => TempoLibrary.load())
  const begin = async (p) => {
    await press(p, 'toggle')
    await p.evaluate(() => {
      const c = window.config
      for (let i = 1; i <= 100; i++)
        window.tempoNative({
          type: 'tick',
          bar: i >> 2,
          index: i % 4,
          revision: c.revision,
          seconds: i * 0.6,
          bpm: 100,
        })
    })
  }
  const a = await open(),
    b = await open()
  await begin(a)
  let live = await current(b)
  assert.equal(live.draft.seconds, 60)
  const third = await open()
  await third.waitForTimeout(220)
  assert.equal(await third.locator('dialog[open]').count(), 0, 'active draft stays private')
  await press(a, 'toggle')
  await press(b, 'up')
  await b.waitForTimeout(400)
  const saved = await current(b)
  assert.equal(saved.records.length, 1)
  assert.equal(saved.records[0].id, live.draft.id)
  assert.equal(saved.draft, null)
  await Promise.all([begin(a), begin(b)])
  assert.equal(await a.evaluate(() => TempoLibrary.readStore().drafts.length), 2)
  await Promise.all([press(a, 'toggle'), press(b, 'toggle')])
  const all = await current(b)
  assert.equal(all.records.length, 3)
  assert.equal(new Set(all.records.map((r) => r.id)).size, 3)
  await begin(b)
  const lost = (await current(b)).draft
  await b.close({ runBeforeUnload: false })
  const recovering = await open()
  await press(recovering, 'confirm')
  assert.equal((await current(a)).records.filter((r) => r.id === lost.id).length, 1)
  await recovering.reload()
  assert.equal((await current(a)).records.length, 4)
  assert.equal((await current(a)).draft, null)
  assert.deepEqual(errors, [])
  console.log(
    'PASS: two stale writers, active draft isolation, concurrent stops, closed tab and recovery without duplication',
  )
}
chromium
  .launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio', '--disable-background-networking'],
  })
  .then((b) => run(b).finally(() => b.close()))
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })

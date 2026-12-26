// SPDX-License-Identifier: Apache-2.0
const { chromium } = require('playwright')
const http = require('node:http')
const { createHash } = require('node:crypto')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const assert = require('node:assert/strict')

async function verify() {
  const root = path.resolve(__dirname, '../../website')
  const index = await readFile(path.join(root, 'play/index.html'), 'utf8')
  const digest = (data) => createHash('sha256').update(data).digest('base64')
  let build = 1
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost')
    const key = url.pathname === '/play/' ? '/play/index.html' : url.pathname
    if (
      !/^\/(play\/[\w.-]+|studio\/(?:board(?:-editor)?\.js|(?:pdf-engine|live-score(?:-import|-pdf|-follow|-repertoire)?)\.js|live-score\.css)|studio\/engine\/(bank\.bin|FluidR3-License\.txt|LICENSE|NOTICE\.txt))$/.test(
        key,
      )
    ) {
      response.writeHead(404).end()
      return
    }
    try {
      let body = await readFile(path.join(root, key))
      if (build === 2 && key === '/play/practice.js') throw Error('incomplete deploy')
      const page = index.replace('<html ', '<html data-release="' + build + '" ')
      if (key === '/play/sw.js') {
        body = String(body)
          .replace("const version = '", "const version = '" + build + '-')
          .replace(digest(index), digest(page))
      }
      if (key === '/play/index.html') body = page
      // A successful HTTP status and even the right MIME type can hide a bad update.
      if (build === 4 && key === '/play/practice.js') body = page
      if (build === 5 && key === '/studio/engine/bank.bin') body[body.length - 1] ^= 1
      if (build === 6 && key === '/studio/engine/NOTICE.txt') body = page
      response.setHeader(
        'Content-Type',
        { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' }[
          path.extname(key)
        ] || 'application/octet-stream',
      )
      response.setHeader('Cache-Control', 'no-store')
      response.end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  let browser
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      args: ['--mute-audio'],
    })
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 390, height: 844 } })
    const address = 'http://127.0.0.1:' + server.address().port + '/play/'
    let page = await context.newPage()
    const current = async (version) => {
      await page.waitForFunction(
        () => window.BunlaPlay && !document.querySelector('#sound').hasAttribute('aria-busy'),
        null,
        { timeout: 10000 },
      )
      assert.equal(await page.locator('html').getAttribute('data-release'), String(version))
      assert.equal(await page.locator('#sound').innerText(), 'Sound on')
      assert.equal(await page.locator('#bed [data-note]').count(), 49)
      assert(await page.locator('#deck').isVisible())
      assert(await page.locator('#teaching').isHidden())
    }
    const offlineStatus = (expected) =>
      page.locator('[data-offline="' + expected + '"]').waitFor({ timeout: 10000 })
    build = 6
    await page.goto(address)
    await current(6)
    await offlineStatus('unavailable')
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller), null)
    assert.equal(await page.evaluate(async () => (await caches.keys()).length), 0)
    build = 1
    await page.goto(address)
    await current(1)
    await offlineStatus('ready')
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
      await caches.open('foreign-fixture')
    })
    await page.waitForFunction(() => navigator.serviceWorker.controller)
    await context.setOffline(true)
    await page.reload()
    await current(1)
    await offlineStatus('ready')
    await page.locator('#showLiveScore').click()
    await page.locator('#bunla-live-score #browse').waitFor({timeout:3000})
    await page.locator('#bunla-live-score #back').click()
    await context.setOffline(false)
    const update = () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready
        return new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(Error('worker not updated')), 12000)
          registration.onupdatefound = () => {
            const worker = registration.installing
            worker.onstatechange = () => {
              if (['installed', 'redundant'].includes(worker.state)) {
                clearTimeout(timeout)
                resolve(worker.state)
              }
            }
          }
          registration.update().catch(reject)
        })
      })
    for (build of [4, 5, 2]) {
      assert.equal(await update(), 'redundant', 'reject broken build ' + build)
      await offlineStatus('ready')
      await context.setOffline(true)
      await page.reload()
      await current(1)
      await page.locator('#showPractice').click()
      assert(await page.locator('#lessonStages').isVisible())
      await page.locator('#lessonFree').click()
      assert(await page.locator('#teaching').isHidden())
      await context.setOffline(false)
    }
    // Remove one entry in this disposable profile. A repair must match the
    // active version, even if a newer deployment currently returns HTML.
    await page.evaluate(async () => {
      const name = (await caches.keys()).find((key) => key.startsWith('bunla-play-'))
      const cache = await caches.open(name)
      if (!(await cache.delete('practice.js'))) throw Error('missing practice fixture')
    })
    build = 4
    const repair = () =>
      page.evaluate(() =>
        fetch('practice.js')
          .then((r) => r.ok)
          .catch(() => false),
      )
    assert.equal(await repair(), false)
    build = 1
    assert.equal(await repair(), true)
    await context.setOffline(true)
    assert.equal(await repair(), true)
    await context.setOffline(false)
    build = 3
    assert.equal(await update(), 'installed')
    await current(1)
    await page.close()
    page = await context.newPage()
    await page.goto(address)
    await current(3)
    await context.setOffline(true)
    await page.reload()
    await current(3)
    const keys = await page.evaluate(() => caches.keys())
    assert(keys.includes('foreign-fixture'))
    assert.equal(keys.filter((key) => key.startsWith('bunla-play-')).length, 1)
    console.log(
      'PASS failed first install, offline readiness, 404 and corrupt 200 rollback, repair, warm tab continuity, new tab upgrade, cache scope',
    )
  } finally {
    if (browser) await browser.close()
    server.close()
  }
}
verify().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

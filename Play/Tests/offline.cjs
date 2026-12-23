// SPDX-License-Identifier: Apache-2.0
const { chromium } = require('playwright')
const http = require('node:http')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const assert = require('node:assert/strict')

async function verify() {
  const root = path.resolve(__dirname, '../../website')
  let build = 1
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost')
    const key = url.pathname === '/play/' ? '/play/index.html' : url.pathname
    if (
      !/^\/(play\/[\w.-]+|studio\/engine\/(bank\.bin|FluidR3-License\.txt|LICENSE|NOTICE\.txt))$/.test(
        key,
      )
    ) {
      response.writeHead(404).end()
      return
    }
    try {
      let body = await readFile(path.join(root, key))
      if (build === 2 && key === '/play/practice.js') throw Error('incomplete deploy')
      if (key === '/play/sw.js')
        body = String(body).replace("const version = '", "const version = '" + build + '-')
      if (key === '/play/index.html')
        body = String(body).replace('<html ', '<html data-release="' + build + '" ')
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
    const context = await browser.newContext()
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
    }
    await page.goto(address)
    await current(1)
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
      await caches.open('foreign-fixture')
    })
    await page.waitForFunction(() => navigator.serviceWorker.controller)
    await context.setOffline(true)
    await page.reload()
    await current(1)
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
    build = 2
    assert.equal(await update(), 'redundant')
    await page.reload()
    await current(1)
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
      'PASS offline reload, incomplete update rollback, warm tab continuity, new tab upgrade, cache scope',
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

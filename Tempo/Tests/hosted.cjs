'use strict'
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const base = path.resolve(process.argv[2] || 'Web')
const http = require('node:http')
const policy =
  "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; base-uri 'self'"
async function run(browser) {
  const page = await browser.newPage({ locale: 'zh-CN', serviceWorkers: 'block' })
  const failures = []
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 240))
  })
  page.setDefaultTimeout(4500)
  page.on('pageerror', (e) => failures.push(e.message))
  const server = http.createServer((req, res) => {
    const file = req.url.slice('/tempo/'.length)
    const type = {
      html: 'text/html; charset=utf-8',
      js: 'text/javascript',
      css: 'text/css',
      png: 'image/png',
      woff2: 'font/woff2',
    }[file.split('.').pop()]
    if (
      !req.url.startsWith('/tempo/') ||
      !type ||
      !/^[-\w.]+\.\w+$/.test(file) ||
      !fs.existsSync(path.join(base, file))
    ) {
      failures.push(req.url)
      res.writeHead(404)
      return res.end()
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Security-Policy': policy,
      'X-Content-Type-Options': 'nosniff',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    })
    fs.createReadStream(path.join(base, file)).pipe(res)
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  try {
    await page.addInitScript(() => {
      window.created = 0
      window.csp = []
      window.addEventListener('securitypolicyviolation', (e) => window.csp.push(e.violatedDirective))
      window.AudioWorkletNode = class extends AudioWorkletNode {
        constructor(...args) {
          super(...args)
          window.created++
        }
      }
    })
    await page.goto(origin + '/tempo/index.html')
    await page.locator('[data-act=toggle]').click()
    await page.waitForFunction(() => document.querySelector('#lights .glow'))
    await page.locator('[data-act=toggle]').click()
    assert.equal(await page.evaluate(() => window.created), 1)
    assert.deepEqual(await page.evaluate(() => window.csp), [])
    assert.deepEqual(failures, [])
    console.log('PASS: strict hosted CSP, AudioWorklet starts without Blob or remote dependencies')
  } finally {
    server.close()
  }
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

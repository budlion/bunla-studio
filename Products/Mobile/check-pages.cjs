// SPDX-License-Identifier: Apache-2.0
// Run against the standalone HTML files from Products/build.py. No device or server needed.
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright')

const products = ['Sketch', 'Set', 'Sessions', 'Reel', 'Review', 'Remote']
const screens = [[320, 568], [390, 844], [1024, 1366]]

async function checkViewport(page, width, height) {
  await page.setViewportSize({ width, height })
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  const metrics = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
    touch: navigator.maxTouchPoints,
    entry: !!document.querySelector('main button'),
  }))
  assert.equal(metrics.width, width, 'mobile viewport was not applied')
  assert.ok(metrics.content <= width + 1, `page overflows: ${metrics.content} > ${width}`)
  assert.ok(metrics.touch && metrics.entry, 'missing touch or primary controls')
}

async function checkTap(page, product) {
  if (product === 'Set') {
    const loop = page.locator('#loop')
    const original = await loop.getAttribute('aria-pressed')
    assert.match(original, /^(true|false)$/)
    await loop.tap()
    assert.equal(await loop.getAttribute('aria-pressed'), String(original !== 'true'))
    await loop.tap()
    assert.equal(await loop.getAttribute('aria-pressed'), original)
    return
  }
  const help = page.locator(product === 'Sketch' ? '#info' : '#about')
  const panel = page.locator('dialog[open]')
  await help.tap()
  await panel.waitFor({ state: 'visible' })
  await panel.locator('#close').tap()
  await panel.waitFor({ state: 'hidden' })
}

async function checkProduct(browser, folder, product) {
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true,
    offline: true, locale: 'zh-CN', permissions: [],
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('request', request => {
    if (/^(https?|wss?):/.test(request.url())) errors.push(`External request: ${request.url()}`)
  })
  page.setDefaultTimeout(6000)
  try {
    await page.goto(pathToFileURL(path.join(folder, product + '.html')).href)
    assert.ok((await page.title()).includes('Bunla ' + product))
    for (const [w, h] of screens) {
      for (const [width, height] of [[w, h], [h, w]]) {
        try {
          await checkViewport(page, width, height)
          await checkTap(page, product)
          assert.deepEqual(errors, [])
        } catch (error) {
          throw new Error(`${product} ${width}x${height}: ${error.message}`, { cause: error })
        }
      }
    }
    console.log(`PASS ${product}: ${screens.length * 2} mobile layouts, tap and restore, no page errors`)
  } finally {
    await page.close()
  }
}

async function main() {
  assert.equal(process.argv.length, 3, 'Usage: node Products/Mobile/check-pages.cjs HTML_DIRECTORY')
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    for (const product of products) {
      try {
        await checkProduct(browser, process.argv[2], product)
      } catch (error) {
        console.error('FAIL', product, error.message)
        process.exitCode = 1
      }
    }
  } finally {
    await browser.close()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })

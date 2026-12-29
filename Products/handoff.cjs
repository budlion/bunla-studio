// SPDX-License-Identifier: Apache-2.0
// Test only our own extracted loopback server. Browser downloads stay in a temporary profile.
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const { resolve } = require('node:path')
const assert = require('node:assert/strict')

async function run() {
  const [root, studioURL] = process.argv.slice(2)
  const studio = new URL(studioURL)
  assert.equal(studio.hostname, '127.0.0.1')
  assert.equal(studio.pathname, '/studio/')
  const pageURL = name => pathToFileURL(resolve(root, name + '.html')).href
  const browser = await chromium.launch({channel: 'chrome', args: ['--mute-audio', '--disable-audio-output']})
  try {
    const page = await browser.newPage({
      viewport: {width: 1180, height: 800}, hasTouch: true, locale: 'zh-CN', serviceWorkers: 'block',
    })
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(pageURL('Sessions'))
    await page.tap('#sesExport')
    const [download] = await Promise.all([page.waitForEvent('download'), page.tap('#sesMidi')])
    const midi = {
      name: download.suggestedFilename(), mimeType: 'audio/midi',
      buffer: await require('node:fs/promises').readFile(await download.path()),
    }
    await page.goto(new URL('/play/', studio).href)
    await page.tap('#showLiveScore')
    const reader = page.locator('#bunla-live-score')
    await reader.locator('#file').setInputFiles(midi)
    await reader.locator('#detail').waitFor()
    assert.match(await reader.locator('h1').innerText(), /雾港来信/)
    await page.goto(pageURL('Reel'))
    await page.tap('#rImport')
    await page.setInputFiles('#rFile', midi)
    await page.tap('#rUse')
    assert.match(await page.innerText('#rSource'), /32 音/)
    await page.goto(studio.href)
    await page.click('[data-act="export"]')
    await page.click('[data-act="review"]')
    await page.waitForSelector('[data-act="review-open"]')
    assert.deepEqual(errors, [])
    console.log('PASS Sessions MIDI in Play and Reel, Studio Review entry')
  } finally {
    await browser.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })

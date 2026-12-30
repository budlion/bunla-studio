// SPDX-License-Identifier: Apache-2.0
// Inspect the signed local development bundles without launching them.
'use strict'
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright')

const names = 'Studio Audio Play Tempo Sketch Set Sessions Review Remote Reel'.split(' ')
const [desktop, mobile] = process.argv.slice(2)
assert(desktop && mobile, 'Expected the Mac and mobile development bundle folders')

function inspectMobile(name) {
  const app = path.join(mobile, 'Bunla ' + name + '.app')
  for (const [filename, size] of [['AppIcon60x60@2x.png', 120], ['AppIcon76x76@2x~ipad.png', 152]]) {
    const info = execFileSync('sips', ['-g', 'hasAlpha', '-g', 'space', '-g', 'pixelWidth',
      '-g', 'pixelHeight', path.join(app, filename)], { encoding: 'utf8' })
    for (const value of ['hasAlpha: no', 'space: RGB', 'pixelWidth: ' + size, 'pixelHeight: ' + size])
      assert(info.includes(value), name + ' ' + filename + ' expected ' + value)
  }
}

async function inspectMac(name, dir, page) {
  const bundle = path.join(desktop, 'Bunla ' + name + ' Dev.app', 'Contents')
  const icon = execFileSync('plutil', ['-extract', 'CFBundleIconFile', 'raw',
    path.join(bundle, 'Info.plist')], { encoding: 'utf8' }).trim()
  const unpacked = path.join(dir, name + '.iconset')
  execFileSync('iconutil', ['-c', 'iconset', path.join(bundle, 'Resources',
    icon.endsWith('.icns') ? icon : icon + '.icns'), '-o', unpacked])
  const png = fs.readFileSync(path.join(unpacked, 'icon_128x128.png'))
  const error = await page.evaluate(async (source) => {
    const img = new Image()
    img.src = source
    await img.decode()
    if (img.width !== 128 || img.height !== 128) throw Error('Expected 128 px')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const pixels = ctx.getImageData(0, 0, 128, 128).data
    // Compare every row against the rounded tile, allowing subpixel antialiasing.
    const inset = 98 / 8, radius = 188 / 8
    let worst = 0
    for (let y = 0; y < 128; y++) {
      const row = []
      for (let x = 0; x < 128; x++) {
        if (pixels[(y * 128 + x) * 4 + 3] >= 128) row.push(x)
      }
      const dy = Math.max(0, Math.abs(y + .5 - 64) - (64 - inset - radius))
      if (dy > radius) {
        if (row.length) return 128
        continue
      }
      if (!row.length || row.length !== row.at(-1) - row[0] + 1) return 128
      const edge = Math.round(inset + radius - Math.sqrt(radius ** 2 - dy ** 2))
      worst = Math.max(worst, Math.abs(row[0] - edge), Math.abs(127 - row.at(-1) - edge))
    }
    return worst
  }, 'data:image/png;base64,' + png.toString('base64'))
  assert(error <= 1, name + ' silhouette deviated by ' + error + ' px')
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--disable-background-networking', '--mute-audio'],
  })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'BunlaIconCheck-'))
  try {
    const page = await browser.newPage({ offline: true })
    for (const name of names) {
      if (name !== 'Audio') inspectMobile(name)
      await inspectMac(name, dir, page)
    }
    console.log('PASS 10 Mac contours and 18 opaque iPhone/iPad RGB icons')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
    await browser.close()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })

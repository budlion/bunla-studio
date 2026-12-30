'use strict'
// Compile the two source atlases to the four textures used at runtime.
// Only the SVG and the compiled textures are needed for subsequent app builds.
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
process.chdir(path.resolve(__dirname, '..'))
const directory = 'Assets.xcassets/AppIcon.appiconset'
async function run(browser) {
  const page = await browser.newPage({ offline: true })
  const write = async (source, file, size, mac = false, left = null) => {
    const mime = source.endsWith('.svg') ? 'svg+xml' : 'png'
    const src = `data:image/${mime};base64,${fs.readFileSync(source).toString('base64')}`
    const data = await page.evaluate(
      async ({ src, size, mac, left }) => {
        const image = new Image()
        image.src = src
        await image.decode()
        const c = document.createElement('canvas')
        c.height = size
        c.width = left === null ? size : 512
        const ctx = c.getContext('2d', { alpha: mac || left !== null })
        ctx.imageSmoothingQuality = 'high'
        if (left !== null) {
          if (image.width !== 1536 || image.height !== 1024) throw Error('Check atlas dimensions')
          ctx.drawImage(image, left, 0, 512, 1024, 0, 0, 512, 1024)
        } else {
          if (mac) {
            const d = size * 0.089
            ctx.beginPath()
            ctx.roundRect(d, d, size - 2 * d, size - 2 * d, size * 0.19)
            ctx.clip()
            ctx.drawImage(image, d, d, size - 2 * d, size - 2 * d)
          } else ctx.drawImage(image, 0, 0, size, size)
        }
        return c.toDataURL().split(',')[1]
      },
      { src, size, mac, left },
    )
    fs.writeFileSync(file, Buffer.from(data, 'base64'))
  }
  if (process.argv[2]) {
    for (const [source, l, r] of [
      ['Classic-Quartz-Pocket', 'classic', 'pocket'],
      ['Fader-Chrono-Bunny', 'fader', 'bunny'],
    ]) {
      for (const [col, name] of [l, r].entries())
        await write(`${process.argv[2]}/Bunla-Tempo-${source}.png`, `Web/${name}.png`, 1024, false, col * 1024)
    }
  }
  const src = 'Icons/Tempo.svg'
  fs.mkdirSync(directory, { recursive: true })
  const images = []
  for (const pt of [16, 32, 128, 256, 512]) {
    for (const mult of [1, 2]) {
      const filename = `mac-${pt}@${mult}x.png`
      await write(src, `${directory}/${filename}`, pt * mult, true)
      images.push({ idiom: 'mac', size: `${pt}x${pt}`, scale: `${mult}x`, filename })
    }
  }
  const temp = directory + '/opaque-source.png'
  await write(src, temp, 1024)
  try {
    require('node:child_process').execFileSync('xcrun', [
      'pngcrush',
      '-q',
      '-c',
      '2',
      temp,
      directory + '/mobile.png',
    ])
  } finally {
    fs.unlinkSync(temp)
  }
  images.push({ idiom: 'universal', platform: 'ios', size: '1024x1024', filename: 'mobile.png' })
  await write(src, 'Web/icon.png', 128)
  const info = { author: 'xcode', version: 1 }
  fs.writeFileSync(`${directory}/Contents.json`, JSON.stringify({ images, info }, null, 2) + '\n')
  fs.writeFileSync('Assets.xcassets/Contents.json', JSON.stringify({ info }, null, 2) + '\n')
}
chromium
  .launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio'],
  })
  .then((browser) => run(browser).finally(() => browser.close()))
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })

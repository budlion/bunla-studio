'use strict'
// Compile the two source atlases to the four textures used at runtime.
// Only the SVG and the compiled textures are needed for subsequent app builds.
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
process.chdir(path.resolve(__dirname, '..'))
const directory = 'Assets.xcassets/AppIcon.appiconset'
// Render the mobile palette from the same artwork as Mac. Write RGB pixels
// directly. A second conversion with pngcrush previously left invalid scanlines.
async function mobileIcon(page, source, dest) {
  const src = 'data:image/svg+xml;base64,' + fs.readFileSync(source).toString('base64')
  const size = 1024
  const rows = await page.evaluate(async ({ src, size }) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d', { alpha: false })
    ctx.drawImage(img, 0, 0, size, size)
    const bytes = ctx.getImageData(0, 0, size, size).data
    const lines = []
    for (let y = 0; y < size; y++) {
      const row = new Uint8Array(size * 3 + 1)
      for (let x = 0; x < size; x++) {
        const at = 4 * (y * size + x)
        row.set(bytes.subarray(at, at + 3), 1 + x * 3)
      }
      lines.push(btoa(String.fromCharCode(...row)))
    }
    return lines
  }, { src, size })
  const { crc32, deflateSync } = require('node:zlib')
  const u32 = (n) => {
    const bytes = Buffer.alloc(4)
    bytes.writeUInt32BE(n)
    return bytes
  }
  const chunk = (type, data) => {
    const payload = Buffer.concat([Buffer.from(type), data])
    return Buffer.concat([u32(data.length), payload, u32(crc32(payload))])
  }
  const pixels = Buffer.concat(rows.map(row => Buffer.from(row, 'base64')))
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', Buffer.concat([u32(size), u32(size), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(pixels, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
  // Decode the finished file, including a background sample clear of the glyph.
  await page.evaluate(async (data) => {
    const image = new Image()
    image.src = data
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, 0, 0, 128, 128)
    const [r, g, b] = ctx.getImageData(17, 27, 1, 1).data
    if (image.width !== 1024 || image.height !== 1024 || b - g < 65 || r <= g)
      throw Error('Mobile icon must be a full-size purple RGB image')
  }, 'data:image/png;base64,' + png.toString('base64'))
  fs.writeFileSync(dest, png)
}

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
        const ctx = c.getContext('2d')
        ctx.imageSmoothingQuality = 'high'
        if (left !== null) {
          if (image.width !== 1536 || image.height !== 1024) throw Error('Check atlas dimensions')
          ctx.drawImage(image, left, 0, 512, 1024, 0, 0, 512, 1024)
        } else {
          if (mac) {
            // Draw the same 828-point tile as Audio at full resolution before
            // reducing it. Small direct SVG renders lose the enamel highlights.
            const tile = document.createElement('canvas')
            tile.width = tile.height = 1024
            const paint = tile.getContext('2d')
            paint.beginPath()
            paint.roundRect(98, 98, 828, 828, 188)
            paint.clip()
            paint.drawImage(image, 98, 98, 828, 828)
            const rim = paint.createLinearGradient(0, 98, 0, 926)
            rim.addColorStop(0, '#efe0ff80')
            rim.addColorStop(0.38, '#dbbfff24')
            rim.addColorStop(0.7, '#33145218')
            rim.addColorStop(1, '#25154055')
            paint.strokeStyle = rim
            paint.lineWidth = 42
            paint.stroke()
            // Canvas downsampling varies by GPU. Average whole pixel blocks
            // in premultiplied alpha, including the translucent corner pixels.
            const scale = tile.width / size
            if (!Number.isInteger(scale)) throw Error('Unexpected Mac icon size')
            const pixels = paint.getImageData(0, 0, tile.width, tile.height).data
            const result = ctx.createImageData(size, size)
            for (let y = 0; y < size; y++) {
              for (let x = 0; x < size; x++) {
                let r = 0, g = 0, b = 0, a = 0
                for (let row = 0; row < scale; row++) {
                  let i = ((y * scale + row) * tile.width + x * scale) * 4
                  for (let col = 0; col < scale; col++, i += 4) {
                    const alpha = pixels[i + 3]
                    a += alpha
                    r += pixels[i] * alpha
                    g += pixels[i + 1] * alpha
                    b += pixels[i + 2] * alpha
                  }
                }
                if (a) result.data.set([r / a, g / a, b / a, a / (scale * scale)], (y * size + x) * 4)
              }
            }
            ctx.putImageData(result, 0, 0)
          } else ctx.drawImage(image, 98, 98, 828, 828, 0, 0, size, size)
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
  await mobileIcon(page, src, directory + '/mobile.png')
  images.push({ idiom: 'universal', platform: 'ios', size: '1024x1024', filename: 'mobile.png' })
  // Preserve the Mac rim on the Web tile, without the Finder margin.
  await write(directory + '/mac-512@2x.png', 'Web/icon.png', 128)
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

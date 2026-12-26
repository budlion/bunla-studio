// Run with node website/checks/score-pdf.cjs. No uploads, audio, or external OMR installation.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const { deflateRawSync } = require('node:zlib')
const website = path.resolve(__dirname, '..')
const origin = 'https://bunla.test'

// Different center pixels make it possible to catch a stale canvas even if its page label changed.
function twoPages() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Count 2 /Kids [3 0 R 5 0 R] >>']
  for (const rgb of ['1 0 0', '0 0 1']) {
    const draw = rgb + ' rg 50 100 200 220 re f\n'
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 420] /Resources << >> /Contents ' +
        (objects.length + 2) +
        ' 0 R >>',
      '<< /Length ' + draw.length + ' >>\nstream\n' + draw + 'endstream',
    )
  }
  let pdf = '%PDF-1.4\n'
  const size = objects.length + 1
  let xref = 'xref\n0 ' + size + '\n0000000000 65535 f \n'
  objects.forEach((obj, i) => {
    xref += String(pdf.length).padStart(10, '0') + ' 00000 n \n'
    pdf += i + 1 + ' 0 obj\n' + obj + '\nendobj\n'
  })
  return Buffer.from(
    pdf + xref + 'trailer\n<< /Size ' + size + ' /Root 1 0 R >>\nstartxref\n' + pdf.length + '\n%%EOF\n',
  )
}

// One isolated event from the repository fixture, wrapped in a standard compressed MusicXML container.
const note = require('../../Examples/Canon-Classical.json').parts[0].notes[0]
assert.equal(note.pitch, 78)
const xml =
  '<score-partwise version="4.0"><work><work-title>Paired fixture</work-title></work>' +
  '<part-list><score-part id="P1"><part-name>Test</part-name></score-part></part-list>' +
  '<part id="P1"><measure number="1"><attributes><divisions>1000</divisions></attributes>' +
  '<note><pitch><step>F</step><alter>1</alter><octave>5</octave></pitch><duration>' +
  Math.round(note.duration * 1000) +
  '</duration></note></measure></part></score-partwise>'
// Node 20 does not expose zlib.crc32.
function checksum(bytes) {
  let n = -1
  for (const byte of bytes) {
    n ^= byte
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  }
  return ~n >>> 0
}
function mxlFixture(fault) {
  const root = fault === 'path' ? '../sheet.xml' : 'parts/sheet.xml'
  const contents = {
    'META-INF/container.xml':
      '<container><rootfiles><rootfile full-path="' +
      root +
      '" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>',
    [root]: xml,
  }
  const data = [],
    index = []
  let offset = 0
  for (const [name, raw] of Object.entries(contents)) {
    const bytes = Buffer.from(raw),
      zipped = deflateRawSync(bytes)
    const header = Buffer.alloc(30)
    header.writeUInt32LE(0x04034b50)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(8, 8)
    header.writeUInt32LE((checksum(bytes) ^ Number(name === root && fault === 'crc')) >>> 0, 14)
    header.writeUInt32LE(zipped.length, 18)
    header.writeUInt32LE(name === root && fault === 'size' ? 8 * 1024 * 1024 + 1 : bytes.length, 22)
    header.writeUInt16LE(name.length, 26)
    const directory = Buffer.alloc(46)
    directory.writeUInt32LE(0x02014b50)
    directory.writeUInt16LE(20, 4)
    header.copy(directory, 6, 4)
    directory.writeUInt32LE(offset, 42)
    data.push(header, Buffer.from(name), zipped)
    index.push(directory, Buffer.from(name))
    offset += header.length + name.length + zipped.length
  }
  const end = Buffer.alloc(22),
    directory = Buffer.concat(index)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(index.length / 2, 8)
  end.writeUInt16LE(index.length / 2, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...data, directory, end])
}
const pdf = { name: 'pages.pdf', mimeType: 'application/pdf', buffer: twoPages() }
const mxl = { name: 'paired.mxl', mimeType: 'application/vnd.recordare.musicxml', buffer: mxlFixture() }
const plain = {
  name: 'export.musicxml',
  mimeType: 'application/vnd.recordare.musicxml+xml',
  buffer: Buffer.from(
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" ' +
      '"http://www.musicxml.org/dtds/partwise.dtd">\n' +
      xml.replace('Paired fixture', 'Plain XML fixture'),
  ),
}

async function verify(browser, product, url) {
  const page = await browser.newPage({
    viewport: { width: 1194, height: 834 },
    locale: 'zh-CN',
    hasTouch: true,
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.pathname.endsWith('partwise.dtd')) errors.push('unexpected DTD request')
    if (u.protocol === 'file:') return route.continue()
    if (u.origin !== origin || route.request().method() !== 'GET') return route.abort()
    const f = path.resolve(website, '.' + u.pathname + (u.pathname.endsWith('/') ? 'index.html' : ''))
    if (!f.startsWith(website + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile())
      return route.abort()
    return route.fulfill({ path: f })
  })
  // A deferred bridge lets an old result arrive while a subsequent job is still running.
  if (product === 'studio') {
    await page.addInitScript(
      (data) => {
        window.jobs = []
        window.BunlaScoreOMR = {
          recognize(file) {
            return new Promise((resolve) => {
              const job = {
                name: file.name,
                reads: 0,
                finish() {
                  const result = new File([new Uint8Array(data)], 'paired.mxl')
                  result.arrayBuffer = () => {
                    job.reads++
                    return File.prototype.arrayBuffer.call(result)
                  }
                  resolve(result)
                },
              }
              window.jobs.push(job)
            })
          },
          cancel() {
            window.jobs.at(-1).cancelled = true
          },
        }
      },
      [...mxl.buffer],
    )
  }
  await page.goto(url)
  const reader = page.locator('#bunla-live-score')
  const get = (sel) => reader.locator(sel)
  const tap = (sel) => get(sel).tap()
  const view = (mode) => get('#app[data-pdf-view="' + mode + '"]').waitFor()
  const sheet = get('#pdf-sheet')
  const checkPage = async (number) => {
    await sheet.waitFor()
    await page.waitForFunction((n) => {
      const root = document.querySelector('#bunla-live-score>div').shadowRoot
      const c = root.querySelector('#pdf-sheet')
      if (!c.width || !c.height) return false
      const rgb = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data
      return (
        root.querySelector('#pdf-page').textContent.includes(n + ' / 2') &&
        rgb[n === 1 ? 0 : 2] > 220 &&
        rgb[n === 1 ? 2 : 0] < 30
      )
    }, number)
  }
  const pair = async (file) => {
    const chooser = page.waitForEvent('filechooser')
    await tap('#pdf-link')
    const input = await chooser
    assert.equal(await input.element().getAttribute('id'), 'pdf-pair-file')
    assert.match(await input.element().getAttribute('accept'), /\.mxl/)
    await input.setFiles(file)
  }
  const entry = page.locator(product === 'play' ? '#showLiveScore' : '[data-act="live-score"]').first()
  const title = get('#title h1')
  const range = get('input[type=range]')
  await entry.tap()
  const accept = await get('#file').getAttribute('accept')
  assert.match(accept, /\.pdf/)
  assert.match(accept, /\.mxl/)
  // Before opening a PDF, both file formats are ordinary standalone score imports.
  for (const [file, expected] of [
    [plain, 'Plain XML fixture'],
    [mxl, 'Paired fixture'],
  ]) {
    await get('#file').setInputFiles(file)
    await title.filter({ hasText: expected }).waitFor()
    await get('#detail').waitFor()
    assert.equal(await get('#app').getAttribute('data-pdf-view'), null)
  }
  await get('#file').setInputFiles(pdf)
  await view('original')
  await checkPage(1)
  await tap('#pdf-next')
  await checkPage(2)
  const before = (await sheet.boundingBox()).width
  await tap('#pdf-plus')
  await page.waitForFunction(
    (width) =>
      document
        .querySelector('#bunla-live-score>div')
        .shadowRoot.querySelector('#pdf-sheet')
        .getBoundingClientRect().width > width,
    before,
  )
  await tap('#pdf-minus')
  await checkPage(2)

  if (product === 'play') {
    await pair({ ...mxl, buffer: Buffer.from('invalid archive') })
    await get('#msg').filter({ hasText: /ZIP/ }).waitFor()
    await view('original')
    await checkPage(2)
    await pair(mxl)
  } else {
    assert.equal(await page.evaluate(() => window.jobs.length), 0)
    await tap('#pdf-recognize')
    await tap('#pdf-cancel')
    assert.equal(await page.evaluate(() => window.jobs[0].cancelled), true)
    await checkPage(2)
    await tap('#pdf-recognize')
    await page.waitForFunction(() => window.jobs.length === 2)
    await page.evaluate(() => window.jobs[0].finish())
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    assert.equal(await page.evaluate(() => window.jobs[0].reads), 0)
    await view('original')
    assert(await get('#pdf-cancel').isVisible())
    assert.equal(await page.evaluate(() => window.jobs[1].name), pdf.name)
    await page.evaluate(() => window.jobs[1].finish())
  }

  await view('compare')
  await checkPage(2)
  await get('#cv').waitFor()
  if (product === 'studio') assert.equal(await page.evaluate(() => window.jobs[1].reads), 1)
  const expectedTitle = product === 'play' ? 'Paired fixture' : 'pages'
  assert.equal(await title.textContent(), expectedTitle)
  // A failed replacement must leave the exact linked score, its cursor and the PDF page intact.
  await range.evaluate((el) => {
    el.value = '3500'
    el.dispatchEvent(new Event('input'))
  })
  const cursor = await range.inputValue()
  assert(Number(cursor) > 0)
  await tap('#settings')
  await tap('[data-option="library"]')
  await tap('[data-work="twinkle"]')
  await get('#app[data-repertoire="twinkle"]').waitFor()
  assert.equal(await get('#pdf-viewer').isVisible(), false)
  await tap('#back')
  await view('compare')
  await checkPage(2)
  assert.equal(await title.textContent(), expectedTitle)
  assert.equal(await range.inputValue(), cursor)
  const retained = async (message) => {
    await get('#msg').filter({ hasText: message }).waitFor()
    await view('compare')
    await checkPage(2)
    assert.equal(await title.textContent(), expectedTitle)
    assert.equal(await range.inputValue(), cursor)
    assert(await get('#cv').isVisible())
  }
  await get('#file').setInputFiles({
    ...pdf,
    name: 'broken.pdf',
    buffer: Buffer.from('%PDF-1.4\ntruncated\n%%EOF'),
  })
  await retained(/PDF/)
  for (const [fault, message] of [
    ['crc', /CRC/],
    ['size', /8 MiB/],
    ['path', /路径|path/i],
  ]) {
    const file = { ...mxl, name: fault + '.mxl', buffer: mxlFixture(fault) }
    if (fault === 'crc') await get('#file').setInputFiles(file)
    else await pair(file)
    await retained(message)
  }
  const a = await get('#pdf-viewer').boundingBox(),
    b = await get('#stage').boundingBox()
  assert(a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1, 'landscape shows both panes side by side')
  await page.setViewportSize({ width: 834, height: 1194 })
  await tap('#pdf-prev')
  await checkPage(1)
  const top = await get('#pdf-viewer').boundingBox(),
    bottom = await get('#stage').boundingBox()
  assert(top.height > 0 && bottom.height > 0 && top.y + top.height <= bottom.y + 1, 'portrait stacks panes')
  await tap('#pdf-score')
  await view('score')
  assert.equal(await sheet.isVisible(), false)
  await tap('#listen')
  const motion = await get('#app').getAttribute('data-motion')
  const position = await range.inputValue()
  await tap('#detail')
  assert.equal(await get('#app').getAttribute('data-motion'), motion === 'line' ? 'jump' : 'line')
  assert.equal(await range.inputValue(), position)
  await tap('#pdf-original')
  await view('original')
  await checkPage(1)
  await tap('#pdf-compare')
  await view('compare')
  await checkPage(1)
  if (product === 'studio') {
    await tap('#pdf-recognize')
    await page.waitForFunction(() => window.jobs.length === 3)
  }
  await tap('#back')
  await reader.waitFor({ state: 'detached' })
  if (product === 'studio') {
    assert.equal(await page.evaluate(() => window.jobs[2].cancelled), true)
    await entry.tap()
    await get('#file').setInputFiles(plain)
    await title.filter({ hasText: 'Plain XML fixture' }).waitFor()
    await page.evaluate(() => window.jobs[2].finish())
    assert.equal(await page.evaluate(() => window.jobs[2].reads), 0)
    assert.equal(await title.textContent(), 'Plain XML fixture')
    assert.equal(await get('#app').getAttribute('data-pdf-view'), null)
    await tap('#back')
    await reader.waitFor({ state: 'detached' })
  }
  assert.deepEqual(errors, [])
  console.log(product, new URL(url).protocol, 'PASS PDF, pairing, comparison and touch')
  await page.close()
}

async function check() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    args: ['--mute-audio', '--disable-background-networking'],
  })
  try {
    await verify(browser, 'play', origin + '/play/?lang=zh')
    await verify(browser, 'studio', origin + '/studio/?lang=zh&canon=classical')
    if (process.env.PLAY_HTML) await verify(browser, 'play', pathToFileURL(process.env.PLAY_HTML).href)
    if (process.env.STUDIO_HTML)
      await verify(
        browser,
        'studio',
        pathToFileURL(process.env.STUDIO_HTML).href + '?lang=zh&canon=classical',
      )
  } finally {
    await browser.close()
  }
}
check().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

// SPDX-License-Identifier: Apache-2.0
// Local responses only. The seven tools are loaded on demand from the same origin.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')
const { once } = require('node:events')
const http = require('node:http')
const root = path.resolve(__dirname, '..', 'out')

// Exercise the worker's actual frame, microphone and script policies without a deployment.
async function serve() {
  const worker = (await import('../worker.mjs')).default
  const env = {
    CONTENT: {get: async () => null},
    ASSETS: {fetch: async url => {
      const file = path.resolve(root, '.' + url.pathname)
      if (!file.startsWith(root + path.sep) || !fs.statSync(file, {throwIfNoEntry:false})?.isFile())
        return new Response('Not found', {status:404})
      return new Response(fs.readFileSync(file))
    }},
  }
  const server = http.createServer(async (req, res) => {
    if (!/^\/(play|studio|tempo)\//.test(req.url)) return res.writeHead(404).end()
    const response = await worker.fetch(new Request('http://localhost' + req.url, {headers:req.headers}), env)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server
}
const order = ['studio', 'play', 'audio', 'sketch', 'set', 'sessions', 'reel', 'remote', 'review', 'tempo']

async function check(context, lang, origin) {
  const errors = []
  context.setDefaultTimeout(12000)
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  // No permission prompts or real devices. Count implicit starts, and leave
  // the simulated request pending until the player cancels it in Sketch.
  await page.addInitScript(() => {
    window.micRequests = 0
    navigator.mediaDevices.getUserMedia = () => {
      window.micRequests++
      return new Promise(() => {})
    }
  })
  const toggle = page.locator('#suite-toggle')
  const picker = page.locator('#suite-grid')
  const button = id => picker.locator('[data-workspace="' + id + '"]')
  const open = async id => {
    await toggle.tap()
    await button(id).tap()
  }
  await page.goto(origin + '/studio/?lang=' + lang)
  await page.locator('#title').waitFor()
  assert.equal(await toggle.count(), 1, 'Studio title bar needs a workspace switcher')
  assert.equal(page.frames().length, 1, 'Do not preload any child workspaces')
  await toggle.press('Enter')
  assert.deepEqual(await picker.locator('[data-workspace]').evaluateAll(nodes => nodes.map(n => n.dataset.workspace)), order)
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.evaluate(() => document.activeElement.dataset.workspace), 'play')
  await page.keyboard.press('Escape')
  assert(!await picker.isVisible())
  assert(await toggle.evaluate(node => node === document.activeElement))
  // The same picker must fit both languages on narrow phones and landscape tablets.
  const screen = async name => {
    if (process.env.QA_DIR)
      await page.screenshot({path:path.join(process.env.QA_DIR, 'suite-' + lang + '-' + name + '.png')})
  }
  // Probe wider fallback type at the compact/full toolbar boundaries.
  const wide = await page.addStyleTag({content:'.transport,.transport button,.transport label,.transport output {font-family: monospace !important; letter-spacing: .04em !important}'})
  for (const width of [1221,1101,1021,981,741,561,501]) {
    await page.setViewportSize({width,height:768})
    assert(await page.locator('#workspace .transport').evaluate(bar => bar.scrollWidth <= bar.clientWidth),
      'Transport fallback font at ' + width + ' · ' + lang)
  }
  await wide.evaluate(node => node.remove())
  for (const [width,height] of [[1280,800], [1221,800], [1101,768], [1024,768], [981,700], [816,700], [741,700], [561,664], [844,390], [568,320], [501,760], [436,800], [390,844], [341,700], [320,668]]) {
    await page.setViewportSize({width,height})
    if (width === 320) await screen('studio-' + width)
    await toggle.tap()
    const layout = await page.evaluate(() => {
      const bar = document.querySelector('#workspace .top')
      const transport = document.querySelector('#workspace .transport')
      const grid = document.getElementById('suite-grid')
      const rects = [...grid.querySelectorAll('[data-workspace]')].map(b => b.getBoundingClientRect())
      return [
        document.documentElement.scrollWidth - innerWidth, bar.scrollWidth - bar.clientWidth,
        transport.scrollWidth - transport.clientWidth, transport.scrollHeight - transport.clientHeight,
        grid.scrollWidth - grid.clientWidth,
        new Set(rects.map(r => r.x)).size, new Set(rects.map(r => r.y)).size,
        rects.every(r => r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight),
      ]
    })
    assert.deepEqual(layout, [0,0,0,0,0,3,4,true], 'Picker fit at ' + width + ' × ' + height + ' · ' + lang + ' ' + layout)
    if ([320,568,1024,1280].includes(width)) await screen('picker-' + width)
    await button('studio').tap()
    if (width === 320 || width === 1024) {
      const settings = page.locator('#studio-tempo dialog')
      await page.locator('#studio-tempo .tempo-monitor-trigger').tap()
      assert(await settings.isVisible())
      assert.equal(await settings.evaluate(el => el.scrollWidth - el.clientWidth), 0)
      const pads = settings.locator('.tm-pads button')
      assert(await pads.evaluateAll(buttons => buttons.length === 4 && buttons.every(b =>
        b.offsetTop === buttons[0].offsetTop && b.offsetHeight >= 44 && b.scrollWidth <= b.clientWidth
      )), 'Keep all four beat labels on one row')
      await settings.locator('input').press('Home')
      await settings.locator('input').press('Space')
      assert.equal(await settings.locator('input').inputValue(), '0')
      assert.equal(await page.locator('body.playing').count(), 0, 'The volume slider does not start Studio')
      await screen('monitor-' + width)
      await page.keyboard.press('Escape')
      await settings.waitFor({state: 'hidden'})
    }
  }
  await page.setViewportSize(lang === 'en' ? {width:1280,height:800} : {width:390,height:844})
  await page.locator('body[data-audio=wasm]').waitFor()
  await page.locator('.transport [data-act=record]').tap()
  await open('play')
  assert(await page.locator('body.recording #workspace').isVisible(), 'Keep Studio recording')
  assert.match(await page.textContent('#toast'), /recording|录音/)
  assert.equal(page.frames().length, 1)
  await page.locator('.transport [data-act=record]').tap()
  await page.locator('#title').tap()
  await page.locator('#name').fill('Local rehearsal')
  await page.locator('[data-act=rename]').tap()
  await page.locator('[data-act="tab:code"]').tap()
  await page.locator('#pattern').fill('draft in progress')
  await page.locator('[data-act=play]').tap()
  await page.locator('body.playing').waitFor()

  const frame = id => page.locator('[data-suite-frame="' + id + '"]')
  await open('play')
  const play = frame('play').contentFrame()
  await play.locator('#octUp').tap()
  assert(!await page.locator('body.playing').count(), 'Switching away stops playing')
  assert.equal(await play.locator('#octave').textContent(), '+1')
  await page.locator('#suite-back').tap()
  assert.equal(await page.textContent('#title'), 'Local rehearsal')
  assert.equal(await page.locator('#pattern').inputValue(), 'draft in progress')
  await open('audio')
  assert.match(await page.textContent('#suite-message'), /macOS/)
  assert(!await page.locator('#toast').isVisible(), 'Clear stale messages when switching')
  await screen('audio')
  await page.locator('#suite-message button').tap()
  await page.locator('.mx-console').waitFor()
  assert.equal(page.frames().length, 2, 'Audio offers the local project mixer')
  await open('play')
  assert.equal(await play.locator('#octave').textContent(), '+1', 'Keep Play settings')
  await open('studio')
  await page.locator('[data-act=undo]').tap()
  assert.notEqual(await page.textContent('#title'), 'Local rehearsal', 'Undo survives workspace switches')
  await page.locator('[data-act=redo]').tap()
  assert.equal(await page.textContent('#title'), 'Local rehearsal')

  // A failed child navigation must leave a working Studio and a retry action.
  await page.route('**/studio/sketch.html*', route => route.fulfill({status:404, body:'Not found'}), {times:1})
  await open('sketch')
  await page.locator('#suite-message button').tap()
  const sketch = frame('sketch').contentFrame()
  await sketch.locator('#record').waitFor()
  assert(await frame('sketch').evaluate(f => f.contentDocument.featurePolicy.allowsFeature('microphone')))
  assert.equal(await frame('sketch').evaluate(f => f.contentWindow.micRequests), 0)
  await sketch.locator('#record').tap()
  await page.locator('[data-suite-frame=sketch][data-busy=true]').waitFor()
  await page.locator('#suite-back').tap()
  assert(await sketch.locator('#cancelRecording').isVisible(), 'Hold while waiting for the mic')
  await open('review')
  assert.equal(await frame('review').count(), 0)
  await sketch.locator('#cancelRecording').tap()
  await page.locator('[data-suite-frame=sketch][data-busy=false]').waitFor()

  await page.evaluate(() => {
    const data = {type:'bunla-suite-busy', busy:true}
    const child = document.querySelector('[data-suite-frame=sketch]').contentWindow
    dispatchEvent(new MessageEvent('message', {origin:location.origin, source:window, data}))
    dispatchEvent(new MessageEvent('message', {origin:'https://other.invalid', source:child, data}))
  })
  assert.equal(await frame('sketch').getAttribute('data-busy'), 'false')
  await open('studio')
  assert.equal(await page.textContent('#title'), 'Local rehearsal')

  const songBpm = await page.locator('#bpm').inputValue()
  const markers = {
    play:'#instruments', sketch:'#record', set:'#version', sessions:'#sesBpm',
    reel:'#film', remote:'#remMode', review:'#match', tempo:'#transport [data-act=toggle]'
  }
  for (const [id,selector] of Object.entries(markers)) {
    await open(id)
    const child = frame(id)
    await child.contentFrame().locator(selector).waitFor({state:'attached'})
    await page.locator('#suite-message').waitFor({state:'hidden'})
    const actual = await child.evaluate(f => [
      f.contentWindow.location.href,
      f.contentDocument.featurePolicy.allowsFeature('microphone'),
      f.contentWindow.micRequests,
    ])
    const path = id === 'play' ? '/play/' : id === 'tempo' ? '/tempo/index.html' : '/studio/' + id + '.html'
    assert.deepEqual(actual, [origin + path + '?lang=' + lang, ['sketch','remote'].includes(id), id === 'sketch' ? 1 : 0])
    assert.equal(await page.locator('#suite-host iframe:visible').count(), 1)
    if (id === 'sessions') {
      await child.contentFrame().locator('#sesSlower').tap()
      await screen('sessions')
    }
    if (id === 'tempo') {
      const training = child.contentFrame()
      const power = training.locator('#transport [data-act=toggle]')
      const running = training.locator('#transport .playing')
      const lit = training.locator('#lights .glow')
      const speed = training.locator('#speed b')
      const bpm = Number(await speed.textContent())
      assert.equal(await running.count(), 0, 'Opening training stays silent')
      await training.locator('#speed [data-act=up]').tap()
      await power.tap()
      await running.waitFor()
      await lit.waitFor()
      await screen('tempo')
      await power.tap()
      await running.waitFor({state:'detached'})
      await power.tap()
      await lit.waitFor()
      await page.locator('#suite-back').tap()
      await running.waitFor({state:'detached'})
      assert.equal(await lit.count(), 0, 'The retained training clock stops on departure')
      assert.equal(await page.locator('body.playing').count(), 0)
      assert.equal(await page.locator('#bpm').inputValue(), songBpm, 'Practice speed must not edit the project')
      await open('tempo')
      assert.equal(Number(await speed.textContent()), bpm + 1, 'Keep the practice speed')
      assert.equal(await running.count(), 0, 'Returning never starts the click')
    }
  }
  const bpm = frame('sessions').contentFrame().locator('#sesBpm')
  const remembered = await bpm.textContent()
  await open('sessions')
  assert.equal(await bpm.textContent(), remembered)
  await page.locator('#suite-back').tap()
  assert.equal(await page.textContent('#title'), 'Local rehearsal')
  // Rebuilding the Studio title bar must keep the same tool documents.
  await page.locator('[data-act=language]').tap()
  await toggle.tap()
  assert.equal(await page.textContent('#suite-title'), lang === 'en' ? '工作区' : 'Workspaces')
  await button('play').tap()
  assert.equal(await play.locator('#octave').textContent(), '+1')
  await page.locator('#suite-back').tap()
  assert.equal(page.frames().length, 9)
  assert.equal(context.pages().length, 1)
  assert.deepEqual(errors, [])
}

;(async () => {
  assert(fs.existsSync(path.join(root, 'studio', 'review.html')), 'Run python3 sync.py --fixture first')
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH || process.env.CHROME_BIN || undefined,
    args: ['--mute-audio', '--disable-audio-output'],
  })
  const server = await serve()
  try {
    for (const lang of ['en', 'zh']) {
      const context = await browser.newContext({hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce'})
      await check(context, lang, 'http://127.0.0.1:' + server.address().port)
      await context.close()
      console.log('PASS', lang, 'Studio workspaces')
    }
  } finally {
    server.close()
    await browser.close()
  }
})().catch(error => {
  console.error(error)
  process.exitCode = 1
})

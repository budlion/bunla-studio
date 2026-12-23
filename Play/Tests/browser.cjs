const { chromium } = require('playwright'),
  assert = require('node:assert/strict'),
  { pathToFileURL } = require('url'),
  path = require('path')
;(async () => {
  let b = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--mute-audio'],
  })
  try {
    for (let [width, height] of [
      [1220, 760],
      [390, 844],
      [820, 1024],
    ]) {
      let p = await b.newPage({
        viewport: { width, height },
        hasTouch: true,
        reducedMotion: 'reduce',
      })
      p.setDefaultTimeout(5000)
      let errs = []
      p.on('pageerror', (e) => {
        errs.push(e)
        console.log(e.message)
      })
      await p.addInitScript(() => {
        window.starts = 0
        window.calls = 0
        const connect = AudioNode.prototype.connect
        AudioNode.prototype.connect = function (to, ...args) {
          if (to instanceof AudioDestinationNode) return to
          return connect.call(this, to, ...args)
        }
        AudioBufferSourceNode.prototype.start = function () {
          if (!this.buffer || !this.buffer.length) throw Error('Missing region')
          window.starts++
        }
        AudioBufferSourceNode.prototype.stop = function () {}
        window.dev = { id: 'testA', name: 'Test 49', state: 'connected' }
        window.mock = { inputs: new Map([['testA', window.dev]]) }
        Object.defineProperty(navigator, 'requestMIDIAccess', {
          value: async (opts) => {
            if (opts.sysex) throw Error('sysex')
            window.calls++
            return window.mock
          },
        })
      })
      await p.goto(pathToFileURL(path.resolve(__dirname, '../Bundle/index.html')).href)
      let $ = (x) => p.locator(x),
        states = () => p.evaluate(() => BunlaPlay.notes),
        snap = async (n) => {
          if (!process.env.D) return
          await p.waitForTimeout(90)
          await p.screenshot({ path: process.env.D + '/play' + width + n + '.png', fullPage: true })
        },
        send = (...data) => p.evaluate((d) => dev.onmidimessage({ data: d }), data)
      await snap('home')
      await $('#showControls').click()
      assert(await $('#deck').isVisible())
      await snap('controls')
      await $('#showControls').click()
      assert.equal(await p.evaluate(() => calls), 0)
      await p.keyboard.down('a')
      await p.keyboard.down('a')
      assert.equal((await states()).length, 1)
      assert((await states()).some((x) => x.midi === 60))
      await snap('key')
      await p.keyboard.up('a')
      assert(await $('#teaching').evaluate((x) => x.classList.contains('passed')))
      for (let k of ['guitar', 'drums', 'guzheng', 'keyboard']) {
        await $('#instruments [data-instrument=' + k + ']').click()
        await snap(k + 'demo')
      }
      await tabDemo()
      async function tabDemo() {
        await $('[data-instrument=guitar]').click()
        await $('#showFX').click()
        await $('#starter').click()
        await $('.fxSlot').nth(1).locator('[data-f=earlier]').click()
        assert(await $('#fxReset').evaluate((el) => el.scrollWidth <= el.clientWidth))
        await snap('rackdemo')
        await p.reload()
      }
      await $('#connect').click()
      assert.equal(await p.evaluate(() => calls), 1)
      await send(144, 65, 120)
      await send(176, 64, 127)
      await send(128, 65, 0)
      assert((await states()).some((x) => x.held))
      await p.keyboard.down('a')
      await p.evaluate(() => {
        dev.state = 'disconnected'
        mock.onstatechange()
      })
      assert.deepEqual(
        (await states()).map((x) => x.midi),
        [60],
      )
      await p.keyboard.up('a')
      await p.evaluate(() => {
        mock.inputs.set('testB', { id: 'testB', name: dev.name, state: 'connected' })
        mock.onstatechange()
      })
      assert(await p.evaluate(() => !mock.inputs.get('testB').onmidimessage))
      await p.evaluate(() => {
        dev.state = 'connected'
        mock.onstatechange()
      })
      const tab = async (k) => $('#instruments [data-instrument=' + k + ']').click()
      for (const k of ['keyboard', 'guitar', 'drums', 'guzheng']) {
        await tab(k)
        await $('#lessonStages [data-stage="1"]').click()
        const t = k === 'keyboard' ? $('#bed [data-note="60"]') : $('.bsv-guide .bsv-hit').first()
        await t.tap()
        assert(await $('#teaching').evaluate((x) => x.classList.contains('passed')), k + ' touch')
      }
      await tab('keyboard')
      await $('#showFX').click()
      for (const k of ['keyboard', 'guitar', 'drums', 'guzheng']) {
        await tab(k)
        const rack = () => $('.fxSlot[data-k]').evaluateAll((els) => els.map((el) => el.dataset.k))
        const btn = (i, n) =>
          $('.fxSlot')
            .nth(i)
            .locator('[data-f="' + n + '"]')
        const passed = () => $('#rackGuide').evaluate((x) => x.dataset.ok === 'true')
        assert.deepEqual(await rack(), [])
        await $('#starter').tap()
        const order = await rack()
        assert.equal(order.length, 2)
        await $('#dry').tap()
        await $('#wet').tap()
        assert(!(await passed()))
        if (k === 'guitar' && width > 1000)
          await $('.fxFlag span').last().dragTo($('.fxSlot').first())
        else await btn(1, 'earlier').tap()
        assert.deepEqual(await rack(), order.reverse())
        if (k === 'guitar') await snap('rack')
        const n = { keyboard: 60, guitar: 40, drums: 36, guzheng: 50 }[k],
          play = async () => {
            await send(144, n, 98)
            await send(128, n, 0)
          }
        await play()
        assert(!(await passed()))
        await $('#dry').tap()
        assert(!(await passed()))
        await play()
        assert(await passed(), k + ' FX')
        assert(!(await $('#teaching').evaluate((e) => e.classList.contains('passed'))))
        await btn(0, 'power').tap()
        assert(!(await passed()))
        await play()
        assert(!(await passed()))
        await $('#fxUndo').tap()
        assert.equal(await btn(0, 'power').getAttribute('aria-pressed'), 'true')
        await $('#fxAdd').selectOption({ index: 1 })
        assert.equal((await rack()).length, 3)
        assert(await $('#fxAdd').isDisabled())
        await btn(2, 'remove').tap()
        assert.deepEqual(await rack(), order)
        const dial = $('.fxDial input').first(),
          v = Number(await dial.inputValue())
        await dial.press('ArrowRight')
        assert.equal(Number(await dial.inputValue()), v + 1)
        await $('#fxReset').tap()
        assert.deepEqual(await rack(), [])
        await $('#fxUndo').tap()
        assert.deepEqual(await rack(), order)
        await $('#fxRedo').tap()
        assert.deepEqual(await rack(), [])
        await $('#fxUndo').tap()
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        console.log('PASS touch + rack', width, k)
      }
      await tab('keyboard')
      assert.equal(await $('.fxSlot[data-k]').count(), 2)
      await $('#showFX').tap()
      assert(await $('#teaching').isVisible())

      await $('#channel').selectOption('1')
      await send(145, 60, 127)
      assert.equal((await states()).length, 0)
      for (let k of ['keyboard', 'guitar', 'drums', 'guzheng']) {
        await $('#instruments [data-instrument=' + k + ']').click()
        if (k !== 'keyboard') {
          await snap(k)
          await $('.bsv-hit').first().tap({ force: true })
        }
        let nums = {
          keyboard: [60, 62, 64],
          guitar: [40, 43, 76],
          drums: [36, 38, 49],
          guzheng: [50, 57, 74],
        }[k]
        for (let j = 0; j < 3; j++) {
          await $('#lessonStages [data-stage="' + (j + 1) + '"]').click()
          let n = nums[j],
            passed = () => $('#teaching').evaluate((x) => x.classList.contains('passed'))
          await send(144, n - 1, 98)
          await send(128, n - 1, 0)
          assert(!(await passed()))
          await send(144, n, 112)
          if (j === 2 && k !== 'drums') await p.waitForTimeout(510)
          await send(128, n, 0)
          if (j === 2 && k === 'drums') {
            assert(!(await passed()))
            await send(144, n, 110)
            await send(128, n, 0)
          }
          if (!(await passed())) console.log(k, j, await $('#lessonFeedback').innerText())
          assert(await passed())
        }
        console.log('PASS drills', width, k, await p.evaluate(() => document.body.scrollWidth))
      }
      await $('#panic').click()
      await p.reload()
      assert.equal(await $('#lessonCount').innerText(), '3 / 3')
      await $('#lessonStages [data-stage="3"]').click()
      await p.keyboard.press('d')
      assert(!(await $('#teaching').evaluate((e) => e.classList.contains('passed'))))
      for (let count of [25, 32, 37, 49, 61, 76, 88]) {
        await $('#count').selectOption(String(count))
        assert.equal(await $('#bed [data-note]').count(), count)
      }
      assert.deepEqual(await states(), [])
      assert.equal(errs.length, 0)
      assert(await p.evaluate(() => starts > 0))
      console.log(
        'PASS',
        width,
        height,
        'input, 4 surfaces, lessons, ordered FX, MIDI and bank decoding',
      )
      await p.close()
    }
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})

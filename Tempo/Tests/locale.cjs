'use strict'
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const target = pathToFileURL(path.resolve(process.argv[2] || 'Web/index.html')).href

async function check(browser, languages, english) {
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    offline: true,
    locale: languages[0],
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(4500)
  // Simulate the transport so the test neither starts audio nor accesses real MIDI devices.
  await page.addInitScript((preferences) => {
    Object.defineProperty(navigator, 'languages', { get: () => preferences })
    window.webkit = {
      messageHandlers: {
        tempo: {
          postMessage: (event) => {
            if (event.action === 'start') window.revision = event.config.revision
            if (event.action === 'stop') {
              queueMicrotask(() => window.tempoNative({ type: 'stopped', reason: 'user', seconds: 65 }))
            }
          },
        },
      },
    }
  }, languages)
  const act = (action) => page.locator(`[data-act="${action}"]:visible`).first().click()
  const escape = () => page.keyboard.press('Escape')
  const select = (selector) => page.locator(selector).first().click()
  const clean = async (name) => {
    const issues = await page.evaluate(() => {
      const result = []
      const nodes = document.querySelectorAll('#app, #app *, dialog, dialog *, #toast')
      const chinese = /[\u4e00-\u9fff]/
      for (const el of nodes) {
        for (const key of ['aria-label', 'placeholder', 'title']) {
          if (chinese.test(el.getAttribute(key))) result.push(key + ' ' + el.getAttribute(key))
        }
        for (const child of el.childNodes) {
          if (child.nodeType === 3 && chinese.test(child.data)) result.push(child.data)
        }
      }
      for (const el of document.querySelectorAll('#overlay[open], #app, #footer, button')) {
        if (el.scrollWidth > el.clientWidth + 2)
          result.push('overflow ' + el.className + ' ' + el.innerText.slice(0, 35))
      }
      return result
    })
    assert.deepEqual(issues, [], name + ' ' + JSON.stringify(issues))
  }
  try {
    await page.goto(target)
    await page.waitForSelector('.power')
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.locator('html').getAttribute('lang'), english ? 'en' : 'zh-Hans')
    assert.equal(await page.locator('.power').getAttribute('aria-label'), english ? 'Start' : '启动')
    if (!english) {
      await act('journal')
      assert.equal(await page.locator('.j-top h2').innerText(), '练习手记')
      assert.deepEqual(errors, [])
      return
    }
    await clean('home')
    assert.equal(await page.evaluate(() => TempoModel.unit(4)), '附点四分音符')
    assert.equal(await page.locator('.power').getAttribute('title'), 'Start')
    await page.evaluate(() => {
      const recovery = TempoLibrary.record(Date.now(), 75, TempoModel.defaults())
      window.tempoNative({ type: 'ready', recovery })
    })
    assert.equal(await page.locator('.confirm .copy').innerText(), 'Your 01:15 session hasn’t been saved.')
    await clean('recovery')
    await act('cancel')
    await clean('discard confirmation')
    await act('confirm')
    await page.evaluate(() =>
      window.tempoNative({
        type: 'warning',
        message: '无法更新练习备份，请检查本机存储空间。',
      }),
    )
    assert.match(await page.locator('#toast').innerText(), /practice backup/)
    await act('mute')
    assert.equal(await page.locator('#sound button').getAttribute('aria-label'), 'Unmute')
    await act('restore')
    for (let i = 0; i < 6; i++) {
      await act('choose')
      await clean('models')
      await act('skin' + i)
      await clean('model ' + i)
    }
    for (const id of ['controls', 'speed', 'presets', 'journal']) {
      await act(id)
      if (id === 'controls') {
        await page.evaluate(() => window.tempoNative({ type: 'midi', message: '已连接 2 个 MIDI 输入' }))
        assert.equal(await page.locator('#midistatus').innerText(), '2 MIDI inputs connected')
      }
      await clean(id)
      await escape()
    }
    await act('rack')
    for (let m = 0; m < 12; m++) {
      await act('meter' + m)
      await clean('meter ' + m)
    }
    await act('meter4')
    await act('beat0')
    assert.equal(await page.locator('[data-act="beat0"]').getAttribute('aria-label'), 'Beat 1, Normal')
    await act('div2')
    await act('voice1')
    await act('apply')
    await act('practice')
    await act('ramp')
    await act('gap')
    await clean('practice')
    await act('apply')
    await clean('training')
    assert.equal(
      await page.locator('#footer [data-act="rack"] span').innerText(),
      '6/8 · Sixths · Electronic',
    )
    await act('toggle')
    await page.evaluate(() => {
      for (const [bar, seconds, bpm] of [
        [0, 0, 96],
        [4, 60, 98],
        [4, 65, 98],
      ]) {
        window.tempoNative({
          type: 'tick',
          bar,
          index: 0,
          bpm,
          seconds,
          quiet: bar === 4,
          revision: window.revision,
        })
      }
    })
    assert.equal(await page.locator('#elapsed').innerText(), '01:05 · Bar 5 · Silent')
    await clean('play')
    await act('toggle')
    await clean('stop')
    await act('journal')
    await clean('history')
    await select('.hist .date button')
    await clean('months')
    await escape()
    await select('.logrow')
    await clean('detail')
    assert.equal(await page.locator('.speedplot summary').innerText(), 'View 2 segments')
    assert.equal(await page.locator('.speedplot svg').getAttribute('aria-label'), '96 to 98 BPM')
    assert.match(await page.locator('.dt').innerText(), /^[A-Z][a-z]{2} \d+, \d{4}/)
    await select('[aria-label="Delete this session"]')
    await clean('delete')
    await escape()
    await escape()
    await select('.tabs button:nth-child(2)')
    for (const period of [1, 2, 3]) {
      await select('.period button:nth-child(' + period + ')')
      await clean('stats ' + period)
      await select('.bars button:enabled')
      await clean('day')
      await escape()
    }
    await select('.tabs button:nth-child(3)')
    await clean('badges')
    for (let i = 0; i < 9; i++) {
      await page.locator('.badge').nth(i).click()
      await clean('badge ' + i)
      await escape()
    }
    await select('[aria-label="Journal settings"]')
    await clean('preferences')
    await select('.prefs .rose')
    await clean('clear history')
    await escape()
    await escape()
    await escape()
    await act('presets')
    const name = '练习手记 · 静音 <b> & "训练"'
    await page.locator('#savePreset input').fill(name)
    await select('#savePreset button')
    assert.equal(await page.locator('.load b').innerText(), name)
    await page.locator('#savePreset input').fill(name)
    await select('#savePreset button')
    assert.match(await page.locator('#toast').innerText(), /(in use|choose another)/i)
    assert.equal(
      await page.locator('[data-act="delete0"]').getAttribute('aria-label'),
      'Delete preset ' + name,
    )
    await act('delete0')
    assert.equal(await page.locator('.confirm .copy').innerText(), name)
    await escape()
    await act('presets')
    assert.equal(await page.locator('.load b').innerText(), name)
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}

;(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--mute-audio'],
    headless: true,
  })
  try {
    await check(browser, ['zh-CN', 'en-US'], false)
    await check(browser, ['fr-FR'], false)
    await check(browser, ['fr-FR', 'en-GB', 'zh-CN'], true)
    console.log('PASS: preferred language, English controls, journal, labels and preset names')
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

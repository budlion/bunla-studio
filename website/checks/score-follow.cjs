// Invoked by live-score.cjs in a network-isolated browser. Only silent input fixtures.
const assert = require('node:assert/strict')

module.exports = async function checkPractice(page, reader) {
  const find = (s) => reader.locator(s)
  const tap = (s) => find(s).tap()
  const file = async (name, text) =>
    find('#file').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
  const pitch = () =>
    find('#keys .want').evaluateAll((nodes) => nodes.map((n) => +n.dataset.pitch).sort((a, b) => a - b))
  const instrument = async (id) => {
    await tap('#instrument')
    await tap('[data-option=' + id + ']')
  }
  const seek = async (value) =>
    find('.range input').evaluate((input, v) => {
      input.value = v
      input.dispatchEvent(new Event('input'))
    }, value)
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.evaluate(() => {
    window.presses = []
    window.practice = window.BunlaLiveScore.open({
      lang: 'zh',
      product: 'Play',
      ready: () => window.waitAudio?.(),
      sound: (p, down) => window.presses.push([p, down]),
    })
  })
  // A single F4 may be played in multiple locations. The supplied annotation overrides the default.
  await file(
    'single.musicxml',
    '<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Test</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes><note><pitch><step>F</step><octave>4</octave></pitch><duration>1</duration><notations><technical><string>1</string><fret>1</fret></technical></notations></note></measure></part></score-partwise>',
  )
  await find('h1').filter({ hasText: 'single' }).waitFor()
  await tap('#play')
  await find('.want[data-string="1"][data-fret="1"]').waitFor()
  assert(!(await find('#actual').innerText()).includes('建议'))
  const fixture = {
    title: 'Practice QA',
    bpm: 80,
    bars: 12,
    tracks: [
      {
        name: 'Tab',
        voice: 'guitar',
        notes: [
          { pitch: 65, start: 0, duration: 1 },
          { pitch: 67, start: 1, duration: 1, string: 2, fret: 8 },
          { pitch: 61, start: 4, duration: 1 },
          { pitch: 65, start: 4, duration: 2 },
          { pitch: 82, start: 8, duration: 1 },
          { pitch: 32, start: 12, duration: 1 },
          { pitch: 40, start: 16, duration: 1 },
          { pitch: 61, start: 44, duration: 1 },
        ],
      },
      { name: 'Keyboard', notes: [{ pitch: 60, start: 0, duration: 4 }] },
    ],
  }
  await file('test.json', JSON.stringify(fixture))
  await find('h1').filter({ hasText: fixture.title }).waitFor()
  await tap('#play')
  await find('.want[data-string="2"][data-fret="6"]').waitFor()
  assert.equal(await find('.soon').textContent(), 'G4')
  assert.equal(await find('#names').getAttribute('data-layer'), '2')
  const position = await find('.range input').inputValue()
  await page.keyboard.press('n')
  assert.equal(await find('#names').getAttribute('data-layer'), '3')
  assert.equal(await find('.note-pad.named').count(), 78)
  await tap('#names')
  await tap('[data-option=layer-0]')
  assert.equal(await find('.want').textContent(), '')
  await tap('#hint')
  assert.equal(await find('.soon').count(), 0)
  await tap('#hint')
  await tap('#names')
  await tap('[data-option=layer-1]')
  assert.equal(await find('.note-pad.named').count(), 2)
  await instrument('piano')
  assert.equal(await find('.note-pad.accidental').count(), 15)
  assert.equal(await find('.range input').inputValue(), position)
  await instrument('guitar')
  // The ruler must be included on the first paint, before a viewport resize.
  assert(await find('#app').evaluate((app) =>
    app.querySelector('#cv').getBoundingClientRect().bottom <=
      app.querySelector('#keyboard').getBoundingClientRect().top + 1,
  ))
  assert.deepEqual(await page.evaluate(() => window.presses), [])
  await tap('#keys [data-string="1"][data-fret="1"]')
  assert.deepEqual(await pitch(), [67])
  await tap('#loop')
  await tap('[data-option=loop-1]')
  await tap('#loop')
  await tap('[data-option=fade]')
  for (let i = 0; i < 2; i++) {
    await tap('.want')
    await tap('.want')
    assert.equal(await find('.soon').count(), 0)
    assert.equal(await find('.want').count(), i === 0 ? 1 : 0)
  }
  await tap('#loop')
  await tap('[data-option=loop-0]')
  await tap('#next')
  await instrument('piano')
  assert.deepEqual(await pitch(), [61, 65])
  await tap('.want.accidental')
  assert.deepEqual(await pitch(), [65])
  await tap('#fold')
  assert(!(await find('#actual').isVisible()))
  await page.evaluate(() => {
    window.practice.input(65, true)
    window.practice.input(65, false)
  })
  await tap('#fold')
  assert.deepEqual(await pitch(), [82])
  await instrument('guitar')
  await tap('.want')
  await tap('#shift')
  assert.deepEqual(await pitch(), [32])
  await tap('.want')
  await instrument('guitar')
  await find('.want[data-string="6"][data-fret="0"]').waitFor()
  await tap('#group')
  await find('#popup button').nth(1).tap()
  assert.deepEqual(await pitch(), [60])
  await tap('#group')
  await find('#popup button').nth(0).tap()
  // An A–B loop on a private import survives a detour through the catalog
  // without exposing a code for that import or its notes.
  await tap('#loop')
  await tap('[data-option=loop-range]')
  await find('#loop-a').fill('2')
  await find('#loop-b').fill('5')
  await tap('.loop-range button[type=submit]')
  assert.match(await find('#loop').getAttribute('aria-label'), /2–5/)
  await tap('#settings')
  assert.equal(await find('[data-option=share-study]').count(), 0)
  await tap('[data-option=library]')
  await tap('[data-work=twinkle]')
  await tap('#back')
  assert.equal(await find('h1').textContent(), fixture.title)
  assert.match(await find('#loop').getAttribute('aria-label'), /2–5/)
  await seek(0)
  assert.equal(await find('#loop').getAttribute('aria-pressed'), 'false')
  assert.equal(await find('#toggle').getAttribute('aria-label'), '播放示范')
  await tap('#toggle')
  assert.equal(await find('#toggle').getAttribute('aria-label'), '暂停')
  await tap('#toggle')
  await seek(0)
  await tap('#detail')
  for (const [width, height] of [
    [1194, 834],
    [834, 1194],
    [740, 370],
    [560, 750],
    [390, 790],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height })
    // A viewport resize resolves before ResizeObserver repaints the fretboard.
    // Require both backing stores to match the new layout before hit testing.
    await page.waitForFunction(() => {
      const root = document.querySelector('#bunla-live-score>div').shadowRoot
      const ratio = Math.min(2, devicePixelRatio || 1)
      return ['#cv', '#face'].every(id => {
        const canvas = root.querySelector(id)
        return canvas.width === Math.round(canvas.clientWidth * ratio) &&
          canvas.height === Math.round(canvas.clientHeight * ratio)
      })
    }, null, { timeout: 2000 })
    const bad = await find('#app').evaluate((el) => {
      const root = el.getRootNode()
      const cv = el.querySelector('#cv').getBoundingClientRect()
      const kb = el.querySelector('#keyboard').getBoundingClientRect()
      const bad = cv.height < 38 || cv.bottom > kb.top + 1 ? ['score'] : []
      for (const b of el.querySelectorAll('#tools button,footer button,.want')) {
        const r = b.getBoundingClientRect()
        if (!r.width) continue
        const under = root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        if (!b.contains(under) || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
          bad.push(b.id || b.className)
      }
      return bad
    })
    assert.deepEqual(bad, [], 'Control overlap at ' + width + ': ' + bad)
  }
  await page.setViewportSize({ width: 1360, height: 860 })
  await tap('#back')

  // Two presses use the same pointer id before readiness resolves. Only the second
  // may start, and its release must not leave the pitch sounding.
  const events = await page.evaluate(async (score) => {
    const queue = [],
      events = []
    const c = window.BunlaLiveScore.open({
      product: 'Studio',
      score,
      ready: () => new Promise((r) => queue.push(r)),
      sound: (p, d) => events.push([p, d]),
    })
    const root = document.querySelector('#bunla-live-score>div').shadowRoot
    root.querySelector('#play').click()
    const kb = root.querySelector('#keyboard'),
      btn = root.querySelector('.want')
    kb.setPointerCapture = () => {}
    const press = () => kb.onpointerdown({ target: btn, pointerId: 1, button: 0, preventDefault() {} })
    const lift = () => kb.onpointerup({ pointerId: 1 })
    press()
    lift()
    press()
    queue.forEach((r) => r())
    await new Promise((r) => requestAnimationFrame(r))
    lift()
    const result = events.slice()
    c.close()
    return result
  }, fixture)
  assert.deepEqual(events, [
    [65, true],
    [65, false],
  ])
  console.log(
    'PASS annotated tab, unisons, layers, chord touch, MIDI, folds, loops, range recovery, async release',
  )
}

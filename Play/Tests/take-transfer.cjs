// SPDX-License-Identifier: Apache-2.0
// Only fixtures. All traffic is answered from disk. No real MIDI, microphone or sound.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright')

const web = path.resolve(__dirname, '../../website')
const host = 'https://bunla.test'
const board = require('../../Examples/Practice-room.bunla.json')
const errors = []
async function saved(page) {
  await page.waitForFunction(() => /Saved locally|已存于本机/.test(document.querySelector('#saved')?.textContent))
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('bunla.studio.web')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const read = db.transaction('pieces').objectStore('pieces').get('draft')
      read.onerror = () => reject(read.error)
      read.onsuccess = () => { resolve(read.result.score); db.close() }
    }
  }))
}

async function run(browser, bundle = process.env.PLAY_HTML) {
  const context = await browser.newContext({ locale:'en-US', hasTouch: true, serviceWorkers: 'block' })
  context.setDefaultTimeout(4500)
  context.on('page', page => page.on('pageerror', e => errors.push(e.message)))
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.protocol === 'file:') return route.continue()
    const file = path.resolve(web, '.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''))
    if (url.origin !== host || !file.startsWith(web + path.sep)) return route.abort()
    return route.fulfill({ path: file })
  })
  const page = await context.newPage()
  await page.addInitScript(preset => {
    try { localStorage.setItem('bunla.play.board.v1.keyboard', JSON.stringify(preset)) } catch {}
    const device = { id: 'fixture', name: 'Silent fixture', state: 'connected' }
    window.fixture = device
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: async () => ({ inputs: new Map([[device.id, device]]) }),
    })
  }, board)
  await page.goto(bundle
    ? pathToFileURL(bundle).href : host + '/play/?lang=en')
  await page.evaluate(() => {
    PlaySound.start = () => {}
    // Input timestamps and the stop button run on the same monotonic clock.
    window.tick = 100
    performance.now = () => tick
  })
  const shot = async (page, name) => {
    if (process.env.TAKE_SHOTS) await page.screenshot({ path:path.join(process.env.TAKE_SHOTS,name+'.png') })
  }
  const tap = id => page.locator('#' + id).tap()
  const send = (ms, ...data) => page.evaluate(([timeStamp, data]) => {
    tick = timeStamp + 6
    fixture.onmidimessage({ data, timeStamp })
  }, [ms, data])
  for(const width of [320,390,540,710,820,1100]) {
    await page.setViewportSize({ width,height:800 })
    assert(await page.evaluate(() => {
      const record = document.getElementById('recordTake')
      return document.documentElement.scrollWidth <= innerWidth+1 && record.offsetWidth > 40 &&
        record.getBoundingClientRect().right < innerWidth
    }), 'Play clipped at '+width)
    if([320,540,1100].includes(width)) await shot(page,'play-'+width)
  }
  await tap('connect')
  await page.selectOption('#input', 'fixture')
  await send(150, 144, 78, 80)
  await send(200, 128, 78, 0)
  await tap('recordTake')
  await page.fill('#takeBPM', '230')
  await tap('startTake')
  assert(!await page.evaluate(() => PlayTake.active))
  await page.fill('#takeBPM', '120')
  await page.evaluate(() => { tick = 1000 })
  await tap('startTake')
  await shot(page,'active')
  await send(1010, 144, 60, 32)
  await send(1030, 144, 67, 112)
  await send(1040, 145, 64, 45) // independent channel cannot inherit this pedal
  await send(1100, 176, 64, 127)
  await send(1260, 144, 60, 0)
  await send(1280, 128, 67, 65)
  await send(1300, 144, 60, 82)
  await send(1550, 128, 60, 0)
  await send(3150, 176, 64, 0)
  await tap('recordTake')
  async function exportTake() {
    const [file] = await Promise.all([page.waitForEvent('download'), tap('saveTake')])
    assert.match(file.suggestedFilename(), /\.bunla-take\.json$/)
    return JSON.parse(await fs.readFile(await file.path(), 'utf8'))
  }
  await shot(page,'recorded')
  const take = await exportTake()
  assert.equal(take.kind, 'bunla.play.take')
  assert.equal(take.version, 1)
  assert.equal(take.voice, 'piano')
  assert.equal(take.bpm, 120)
  assert.deepEqual(take.notes.map(n => [n.pitch, n.velocity]), [[60, 32], [67, 112], [60, 82]])
  assert(Math.abs(take.notes[0].start - .02) < 1e-5 && Math.abs(take.notes[0].duration - .5) < 1e-5)
  assert.deepEqual(take.sustain.map(n => [n.beat, n.value, n.shape]), [[0,0,'hold'],[.2,1,'hold'],[4.3,0,'hold']])
  assert.deepEqual(take.board, board)
  assert(!JSON.stringify(take).includes('fixture'))
  await tap('closeTake')
  await tap('recordTake')
  assert.deepEqual(await exportTake(), take)
  console.log('PASS actual Play MIDI entry, two velocities, chord, re-strike, physical release, CC64, board and retry')

  await tap('discardTake')
  await tap('discardTake')
  await tap('closeTake')
  await page.setViewportSize({width:390,height:844})
  await tap('language')
  assert.equal((await page.innerText('#recordTake')).trim(),'录制')
  await tap('recordTake')
  assert.equal(await page.innerText('#startTake'),'开始录制')
  await shot(page,'setup-zh')
  await tap('startTake')
  await page.evaluate(() => { tick+=100 })
  await page.keyboard.down('a')
  await page.evaluate(() => { tick+=200 })
  await page.keyboard.down('Space')
  await page.evaluate(() => { tick+=200 })
  await page.keyboard.up('a')
  await page.evaluate(() => { tick+=400 })
  await page.keyboard.up('Space')
  await tap('recordTake')
  assert.equal(await page.innerText('#saveTake'),'保存演奏')
  await shot(page,'take-zh')
  const local=await exportTake()
  assert.equal(local.notes.length,1)
  assert.equal(local.notes[0].velocity,96)
  assert(Math.abs(local.notes[0].duration-.8)<1e-5)
  assert.deepEqual(local.sustain.map(k=>k.value),[0,1,0])
  await tap('discardTake')
  await tap('discardTake')
  await tap('startTake')
  await send(4300,144,65,78)
  await send(4400,176,64,127)
  await send(4600,128,65,0)
  await page.evaluate(() => { tick=4900 })
  await tap('connect')
  const disconnected=await exportTake()
  assert.equal(disconnected.notes.length,1)
  assert.deepEqual(disconnected.sustain.map(k=>k.value),[0,1,0])
  assert(disconnected.sustain.at(-1).beat > disconnected.notes[0].start+disconnected.notes[0].duration)
  console.log('PASS narrow displays, Chinese recording, computer keys, sustain and MIDI disconnect')
  const studio = await context.newPage()
  await studio.goto(host + '/studio/?lang=en')
  await studio.click('#title')
  await studio.fill('#name', 'Keep these tracks')
  await studio.click('[data-act=rename]')
  const before = await saved(studio)
  const upload = async value => {
    await studio.setInputFiles('#file', { name:'pass.bunla-take.json', mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(value)) })
    await studio.waitForSelector('#modal[open]')
  }
  await upload(take)
  await studio.click('#modal [data-act=close]')
  assert.deepEqual(await saved(studio), before)
  for (const bad of [{ version: 9 }, { notes: [] }, { notes:Array(4097).fill(take.notes[0]) },
    { notes:[{ ...take.notes[0], start:256 }] }, { voice:'unknown' }, { notes: [{ ...take.notes[0], velocity:0 }] },
    { board:{ ...board, version:0 } }, { sustain:take.sustain.slice(0,-1) },
    { sustain:[take.sustain[0],take.sustain[0]] }, { bpm:0 }, { path:'/tmp/x' }]) {
    await upload({ ...take,...bad })
    assert.equal(await studio.locator('#insertPlayTake').count(),0)
    await studio.click('#modal [data-act=close]')
    assert.deepEqual(await saved(studio), before)
  }
  await upload(take)
  const offset = (before.bars - 1) * 4
  await studio.fill('#playTakeBar', String(before.bars))
  await shot(studio,'studio-confirm')
  await studio.evaluate(() => {
    const previous=IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put=function(...args){
      IDBObjectStore.prototype.put=previous
      this.transaction.abort()
    }
  })
  await studio.click('#insertPlayTake')
  await studio.waitForSelector('#modal .dialog-warning')
  assert.deepEqual(await saved(studio),before)
  await studio.click('#insertPlayTake')
  await studio.waitForSelector('#modal[open]', { state:'hidden' })
  const after = await saved(studio)
  assert.equal(after.version,4)
  assert.equal(after.webScore.bars, before.bars+1)
  assert.deepEqual(after.webScore.tracks.slice(0,-1), before.tracks)
  const part = after.webScore.tracks.at(-1)
  assert.deepEqual(part.notes, take.notes.map(n => ({...n,start:n.start+offset})))
  assert.deepEqual(part.curves.sustain, take.sustain.map(k => ({...k,beat:k.beat+offset})))
  assert.deepEqual(part.board, board)
  await studio.click('[data-act=undo]')
  assert.deepEqual(await saved(studio), before)
  await studio.click('[data-act=redo]')
  assert.deepEqual(await saved(studio), after)
  const second=await context.newPage()
  await second.goto(host + '/studio/?lang=en')
  await second.waitForFunction(()=>document.querySelector('#title')?.textContent==='Keep these tracks')
  await upload(take)
  await second.click('#title')
  await second.fill('#name','Newer draft')
  await second.click('[data-act=rename]')
  const newer=await saved(second)
  await studio.click('#insertPlayTake')
  await studio.waitForSelector('#modal .dialog-warning')
  assert.deepEqual(await saved(studio),newer)
  assert.equal(await studio.innerText('#title'),'Keep these tracks')
  assert.deepEqual(errors,[])
  console.log('PASS Studio validation, cancel, pedal tail across bar, project persistence, one-step undo and redo')
  await context.close()
}
module.exports = run
if (require.main === module) (async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args:['--mute-audio'] })
  try { await run(browser) } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode=1 })

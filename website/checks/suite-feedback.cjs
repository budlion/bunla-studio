// SPDX-License-Identifier: Apache-2.0
// Run from the repo with Playwright available. No microphone, remote services or real files.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http')
const { pathToFileURL } = require('node:url')
const root = path.resolve(__dirname, '..'),
  out = process.env.BUNLA_TEST_DIR
const errors = []
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
}
const server = http.createServer((req, res) => {
  let name = new URL(req.url, 'http://localhost').pathname
  if (name.endsWith('/')) name += 'index.html'
  const target = path.resolve(root, '.' + name)
  if (!target.startsWith(root + path.sep) || !/^\/(play|studio)\//.test(name)) {
    res.writeHead(404)
    res.end()
    return
  }
  fs.readFile(target, (err, data) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': mime[path.extname(name)] || 'application/octet-stream' })
    res.end(err ? '' : data)
  })
})
function signal(name, seconds, scale) {
  const rate = 24000,
    n = rate * seconds,
    b = Buffer.alloc(44 + 2 * n)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++)
    b.writeInt16LE(
      Math.round(scale * (0.55 + 0.34 * Math.sin(i / 3900) + 0.1 * Math.sin(i / 200)) * Math.sin(i * 0.085)),
      44 + 2 * i,
    )
  return { name, mimeType: 'audio/wav', buffer: b }
}
// Check real browser transfers in both directions, with no shared origin or accounts.
const asFile = (obj, i=0) => ({ name: 'response'+i+'.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(obj)) })
async function grab(p, sel) {
  const [download] = await Promise.all([p.waitForEvent('download'),p.click(sel)])
  return JSON.parse(fs.readFileSync(await download.path(),'utf8'))
}
async function check(){
  const browser = await chromium.launch({channel:'chrome',args:['--mute-audio','--disable-audio-output']})
  const problems=[]
  try {
    const page = async (url, width=1180) => {
      const p=await browser.newPage({hasTouch:true, viewport:{width,height:820},serviceWorkers:'block'})
      p.on('pageerror',e=>problems.push(e.message))
      p.setDefaultTimeout(5000)
      await p.goto(url)
      return p
    }
    const local = name=>pathToFileURL(path.resolve(process.argv[2],name+'.html')).href
    const set = await page(local('Set'),390)
    await set.locator('[data-note]:visible').first().tap()
    await set.fill('#replyAuthor','吉他手')
    await set.fill('#memo','等两小节 <b>cue</b>')
    const one = await grab(set,'#saveReply')
    assert(!('mix' in one))
    const host = await page(local('Set'))
    await host.click('#inbox')
    const replies = async (batch, message) => {
      await host.setInputFiles('#responseFiles',batch.map(asFile))
      await host.waitForFunction(m=>document.querySelector('#replyMessage').textContent.includes(m),message)
    }
    await replies([one, one, {...one,author:'同伴'}], '新增 2')
    assert.equal(await host.locator('#replyItems .strip').count(),2)
    assert.equal(await host.locator('#replyItems p b').count(),0)
    await replies([{...one,text:'OK'}, {...one,revision:1}], '未导入')
    const report = await grab(host,'#saveReplies')
    assert.equal(report.replies.length,2)
    await host.setViewportSize({width:320,height:800})
    assert(await host.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    console.log('PASS Set · two devices, duplicate, stale batch rollback, export')
    const studio=await page('http://127.0.0.1:'+server.address().port+'/studio/?lang=zh')
    await studio.click('[data-act="export"]')
    const score=await grab(studio,'[data-act="out:web"]')
    const mix=await page(local('Review'))
    await mix.setInputFiles('#file0',signal('a.wav',9,20000))
    await mix.waitForSelector('#cancelLoad',{state:'hidden'})
    await mix.setInputFiles('#file1',signal('b.wav',8,17000))
    await mix.waitForSelector('#compare:enabled')
    await mix.setInputFiles('#projectFile',asFile(score))
    await mix.waitForFunction(()=>document.querySelector('#projectName').textContent.match(/[a-f0-9]{8}/))
    await mix.fill('#reviewAuthor','制作人')
    await mix.click('#write')
    await mix.fill('#thought','开头')
    await mix.click('#saveNote')
    const base=await grab(mix,'#downloadNotes')
    assert.equal(base.notes[0].author,'制作人')
    assert.equal(base.project.length,64)
    const alt={...base,notes:[{side:1,seconds:3.2,text:'<i>move</i>',author:'二号'}]}
    await mix.setInputFiles('#collectFile',[asFile(alt),asFile(alt,1)])
    await mix.waitForFunction(()=>document.querySelector('#noteCount').textContent==='2')
    await mix.setInputFiles('#collectFile',[asFile({...alt,notes:[{...alt.notes[0],text:'third'}]}),asFile({...alt,project:'0'.repeat(64)},1)])
    await mix.waitForFunction(()=>document.querySelector('#revStatus').textContent.includes('不匹配'))
    const merged=await grab(mix,'#downloadNotes')
    assert.equal(merged.notes.length,2)
    await studio.click('[data-act="export"]')
    await studio.click('[data-act="review"]')
    await studio.setInputFiles('#reviewFile',asFile(merged))
    await studio.waitForSelector('[data-act="review-go:1"]')
    await studio.setInputFiles('#reviewFile',asFile({...merged,project:'0'.repeat(64)}))
    await studio.waitForFunction(()=>document.querySelector('#reviewInfo').textContent.length>0)
    assert.equal(await studio.locator('[data-act^="review-go:"]').count(),2)
    const before=await studio.textContent('#clock')
    await studio.click('[data-act="review-go:1"]')
    assert.notEqual(await studio.textContent('#clock'),before)
    await studio.click('[data-act="export"]')
    assert.deepEqual(await grab(studio,'[data-act="out:web"]'),score)
    assert.deepEqual(problems,[])
    console.log('PASS Review · Studio JSON → A/B → merge → reject mismatch → jump, unchanged Studio project')
  } finally { await browser.close() }
}
server.listen(0,'127.0.0.1',()=>check().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>server.close()))

import {test} from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker.mjs'
const base = 'https://bunla-studio.app'
const seed = {ASSETS:{fetch:url=>new Response(new URL(url).pathname)}, CONTENT:{get:()=>Promise.resolve(null)}}
const request = (path,env=seed,method='GET')=>worker.fetch(new Request(base+path,{method}),env)

test('Play keeps its own mount, language and cache policy',async()=>{
  for(const lang of ['zh','en']){
    const redirect=await request('/play?lang='+lang)
    assert.equal(redirect.status,308)
    assert.equal(redirect.headers.get('location'),base+'/play/?lang='+lang)
    const page=await request('/play/?lang='+lang)
    assert.equal(await page.text(),'/play/index.html')
    assert.match(page.headers.get('Content-Type'),/^text\/html/)
    assert.match(page.headers.get('Content-Security-Policy'),/script-src 'self'/)
    assert.doesNotMatch(page.headers.get('Content-Security-Policy'),/unsafe-eval/)
    assert.match(page.headers.get('Permissions-Policy'),/microphone=\(\)/)
  }
  for(const [name,mime] of [['sw.js','text/javascript'],['language.js','text/javascript'],
      ['icon.png','image/png'],['play.css','text/css']]){
    const asset=await request('/play/'+name)
    assert.equal(asset.headers.get('Content-Type').split(';')[0],mime)
    assert.equal(asset.headers.get('Cache-Control'),'public, max-age=0, must-revalidate, no-transform')
    assert.equal(asset.headers.get('Service-Worker-Allowed'),null)
  }
  const env={CONTENT:{get:async key=>key==='live'?{files:{'/play/index.html':{sha256:'play-page'}}}:
    new TextEncoder().encode('Play').buffer}}
  assert.equal(await (await request('/play/?lang=zh',env)).text(),'Play')
  assert.equal((await request('/play/',env,'HEAD')).body,null)
  const cached=await worker.fetch(new Request(base+'/play/',{headers:{'If-None-Match':'"play-page"'}}),env)
  assert.equal(cached.status,304)
  assert.equal((await request('/play/unknown',env)).status,404)
  assert.equal((await request('/player/',env)).status,404)
})

test('keep the Studio scope, search parameters and attachment types intact',async()=>{
  const redirect=await request('/studio?lang=zh')
  assert.equal(redirect.status,308)
  assert.equal(redirect.headers.get('location'),base+'/studio/?lang=zh')
  const page=await request('/studio/?lang=en')
  assert.equal(await page.text(),'/studio/index.html')
  const csp=page.headers.get('Content-Security-Policy')
  assert.match(csp,/script-src 'self' 'wasm-unsafe-eval'/)
  assert.match(csp,/worker-src 'self'/)
  assert.doesNotMatch(csp,/'unsafe-eval'/)
  assert.doesNotMatch((await request('/')).headers.get('Content-Security-Policy'),/wasm-unsafe-eval/)
  for(const [path,mime] of [['studio/engine/engine.wasm','application/wasm'],['studio/manifest.webmanifest','application/manifest+json'],['studio/sw.js','text/javascript'],['downloads/Bunla-Studio-Web.zip','application/zip']]){
    const res=await request('/'+path)
    assert.equal(res.headers.get('Content-Type').split(';')[0],mime)
  }
  for(const ext of ['html','zip']){
    const file=await request('/downloads/Bunla-Studio-Web.'+ext)
    assert.equal(file.headers.get('Content-Disposition'),'attachment')
    assert.doesNotMatch(file.headers.get('Content-Security-Policy'),/wasm-unsafe-eval/)
  }
})

test('once published, load Studio from the active manifest and leave Mac download binding alone',async()=>{
  const env={CONTENT:{get:async key=>key==='live'?{files:{'/studio/index.html':{sha256:'demo'}}}:new TextEncoder().encode('published').buffer},
    RELEASES:{fetch:async url=>new Response(url)}}
  assert.equal(await (await request('/studio/',env)).text(),'published')
  assert.equal((await request('/studio/unknown',env)).status,404)
  assert.equal((await request('/studio/',env,'HEAD')).body,null)
  assert.equal(await (await request('/download/build.zip',env)).text(),'https://download.bunla-studio.app/build.zip')
})

test('Only Studio and its Sketch and Remote documents can request microphone capture',async()=>{
  for (const path of ['/studio/sketch.html','/studio/remote.html','/studio/review.html','/studio/','/studio/set.html','/play/']){
    const res=await request(path)
    const mic=path==='/studio/'||['/studio/sketch.html','/studio/remote.html','/studio/index.html'].includes(path)?'self':''
    assert.equal(res.headers.get('Permissions-Policy'),'camera=(), microphone=('+mic+'), geolocation=()')
  }
})

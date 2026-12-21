import {test} from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker.mjs'
const base = 'https://bunla-studio.app'
const seed = {ASSETS:{fetch:url=>new Response(new URL(url).pathname)}, CONTENT:{get:()=>Promise.resolve(null)}}
const request = (path,env=seed,method='GET')=>worker.fetch(new Request(base+path,{method}),env)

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

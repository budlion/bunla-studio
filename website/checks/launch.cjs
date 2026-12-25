// Recreate both site origins using only local candidates. The fixture makes no service requests.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {chromium} = require("playwright");
const site="https://bunla-studio.app/",mirror="https://budlion.github.io/bunla-studio/";
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.webmanifest':'application/manifest+json','.json':'application/json','.png':'image/png','.webp':'image/webp','.wasm':'application/wasm'};
async function mockOrigins(qa,local){
  await qa.route('**/*',route=>{
    const url=route.request().url();
    if(!url.startsWith(site)&&!url.startsWith(mirror))return route.abort();
    const here=url.startsWith(site);
    let tail=url.slice((here?site:mirror).length).split(/[?#]/)[0];
    if(!tail||tail.endsWith('/'))tail+='index.html';
    const dir=path.join(__dirname,'..','out');
    const file=path.resolve(dir,tail);
    if(!file.startsWith(path.resolve(dir)+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
    const headers={'Content-Type':mime[path.extname(file)]||'application/octet-stream'};
    if(here)headers['Content-Security-Policy']="script-src 'self'"+(local&&tail.startsWith('studio/')?" 'wasm-unsafe-eval'":"");
    return route.fulfill({status:200,headers,body:fs.readFileSync(file)});
  });
}

// Use a fresh profile per case. Only the launcher sees the mock registration.
// The destination must still boot the real local editor from the routed files.
async function launchCase(browser,{profile,lang='en',extra='',timeout,oldCSP=false}){
  const qa=await browser.newContext({serviceWorkers:'block',viewport:{width:320,height:840}});
  try{
    await mockOrigins(qa,!oldCSP);
    const p=await qa.newPage(),calls=new Set();
    p.on('console',m=>calls.add(m.text()));
    await p.addInitScript(profile=>{
      if(location.pathname!=='/studio.html')return;
      const scope=new URL('./studio/',location.href).href;
      const registration={
        scope,active:{state:'activated'},
        update(){console.debug('mock update');return new Promise(()=>{});}
      };
      Object.defineProperty(navigator,'serviceWorker',{value:{
        async getRegistration(url){
          if(new URL(url,location.href).href===scope&&profile!=='cold')return registration;
        }
      }});
      caches.has=async key=>{
        if(key!=='bunla-sessions:'+encodeURIComponent(scope))return false;
        console.debug('mock sessions');
        return profile==='current';
      };
    },profile);
    const stalled=profile==='current'||(profile==='cold'&&!oldCSP);
    let head=false;
    if(stalled)await p.route('**/*',route=>{
      if(route.request().method()!=='HEAD')return route.fallback();
      // Leave the probe unanswered until the launcher's own deadline.
      head=true;
    });
    const query='?lang='+lang;
    const target=(oldCSP?mirror:site)+'studio/'+query+(extra.includes('canon=twin')?'&canon=twin':'');
    const inspect=profile==='cold'&&!oldCSP;
    const visit=async()=>{
      await p.goto(site+'studio.html'+query+extra,{waitUntil:inspect?'domcontentloaded':'commit'});
      if(!inspect)return;
      const link=p.locator('#continue');
      await link.waitFor({state:'visible',timeout:2000});
      assert.equal(await link.textContent(),lang==='zh'?'进入网页版编曲':'Open Web Studio');
      for(const width of [320,2100]){
        await p.setViewportSize({width,height:840});
        const box=await link.boundingBox();
        assert.ok(box&&box.width>0&&box.height>0&&box.y>=0&&box.y+box.height<=840&&box.x>=0&&box.x+box.width<=width);
        assert.ok(Math.abs(box.x+box.width/2-width/2)<=2,lang+' continue link off center at '+width+'px');
      }
    };
    await Promise.all([p.waitForURL(target,{waitUntil:'commit',timeout}),visit()]);
    if(inspect)assert.ok(head,'cold launch did not probe support');
    if(profile==='current'){
      assert.ok(calls.has('mock sessions'),'missing current registration check');
      assert.equal(calls.has('mock update'),false,'launcher tried to update a current registration');
      assert.equal(head,false,'launcher probed the network with a current registration');
    }
    if(profile==='legacy')assert.ok(calls.has('mock update'),'legacy update was never attempted');
    await p.waitForSelector('body[data-audio=wasm] #title',{timeout:9000});
    const loaded=new URL(p.url());
    assert.equal(loaded.origin+loaded.pathname,(oldCSP?mirror:site)+'studio/');
    assert.equal(loaded.searchParams.get('lang'),lang);
    assert.equal(await p.textContent('#title'),'Twin Echoes • Canon in D');
    console.log('PASS launcher',profile,lang,extra,oldCSP?'explicit older CSP → mirror':'same origin');
  }finally{await qa.close();}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--mute-audio','--disable-audio-output']});
  try{
    for(const local of [true,false])for(const lang of ['zh','en']){
      const root=local?site:mirror;
      const qa=await browser.newContext({serviceWorkers:'block',hasTouch:true,viewport:{width:lang==='zh'?390:1140,height:840}});
      const p=await qa.newPage(),errors=[];
      p.setDefaultTimeout(9000);
      p.on('pageerror',e=>errors.push(e.message));
      await mockOrigins(qa,local);
      for (const entry of ['.family-primary[data-studio]', '.web-invite']) {
        await p.goto(site+'?lang='+lang);
        if(entry==='.web-invite') await p.locator('details.more > summary').first().tap();
        if(entry==='.web-invite') await p.locator(entry).press('Enter');
        else await p.tap(entry);
        const stage=entry==='.web-invite';
        await p.waitForURL(root+'studio/?lang='+lang+(stage?'&stage=1':''));
        if(stage)await p.waitForSelector('#instrument-host[data-voice=guzheng] canvas');
        await p.waitForSelector('body[data-audio=wasm]');
        assert.equal(await p.textContent('#title'),(stage?'Jiangyue':'Twin Echoes')+' • Canon in D');
      }
      for(const [side,id,title] of [[0,'jiangyue','Jiangyue'],[1,'twin','Twin Echoes'],[2,'classical','Three Violins']]){
        await p.goto(site+'?lang='+lang);
        await p.click('[data-track="'+side+'"]');
        assert.equal(await p.getAttribute('#edit-score','href'),'./studio.html?lang='+lang+'&canon='+id);
        await p.tap('#edit-score');
        await p.waitForSelector('body[data-audio=wasm] #title');
        assert.equal(await p.textContent('#title'),title+' • Canon in D');
      }
      for(const [mode,selector] of [['mix','[data-pane=mix]'],['fx','#fx-layer[open] [data-fx=back]']]){
        await p.goto(site+'?lang='+lang);
        await p.locator('details.more > summary').first().tap();
        await p.tap('[data-desk='+mode+']');
        await p.waitForURL(root+'studio/?lang='+lang+'&'+mode+'=1');
        await p.waitForSelector(selector);
      }
      await p.goto(site+'duet.html?lang='+lang);
      for(const selector of ["#silent","#pick5","#keep","#picknull","#keep","#open-studio"])await p.tap(selector);
      await p.waitForURL(root+'studio/?lang='+lang);
      await p.waitForSelector('#modal[open] #modal-title');
      await p.click('[data-act=ok]');
      assert.equal(await p.textContent('#title'),lang==='en'?'A little duet':'小小二重奏');
      assert.equal(await p.locator('.lane').count(),2);
      await p.click('[data-act=undo]');
      assert.equal(await p.textContent('#title'),'Twin Echoes • Canon in D');
      assert.deepEqual(errors,[]);
      console.log('PASS',lang,local?'new Worker':'previous Worker', 'site, duet, undo');
      await qa.close();
    }
    await launchCase(browser,{profile:'current',timeout:2000});
    for(const extra of ['','&update=1','&canon=twin']){
      await launchCase(browser,{profile:'legacy',extra,timeout:4000});
    }
    for(const lang of ['zh','en'])await launchCase(browser,{profile:'cold',lang,timeout:6000});
    await launchCase(browser,{profile:'cold',oldCSP:true,timeout:6000});
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

// Recreate both site origins using only local candidates. The fixture makes no service requests.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {chromium} = require("playwright");
const site="https://bunla-studio.app/",mirror="https://budlion.github.io/bunla-studio/";
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.webmanifest':'application/manifest+json','.json':'application/json','.png':'image/png','.webp':'image/webp','.wasm':'application/wasm'};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--mute-audio','--disable-audio-output']});
  try{
    for(const local of [true,false])for(const lang of ['zh','en']){
      const root=local?site:mirror;
      const qa=await browser.newContext({serviceWorkers:'block',hasTouch:true,viewport:{width:lang==='zh'?390:1140,height:840}});
      const p=await qa.newPage(),errors=[];
      p.setDefaultTimeout(9000);
      p.on('pageerror',e=>errors.push(e.message));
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
      for (const entry of ['.web-link', '.studio-badge', '.web-invite', ...(lang==='zh'?['.studio-menu']:[])]) {
        await p.goto(site+'?lang='+lang);
        if(entry==='.studio-menu') await p.tap('#nav-toggle');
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
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

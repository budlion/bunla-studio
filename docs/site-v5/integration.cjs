// Offline smoke test. Supply the original HTML with its normal download block and
// the same HTML plus the proposed changes. Only repository assets are served.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {join,resolve,extname}=require('node:path');
const {existsSync}=require('node:fs');
const root=resolve(__dirname,'../..','website');
const [original,candidate,assets]=process.argv.slice(2);

async function run(){
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--disable-audio-output']});
  try{
    const errors=[];
    const ctx=await browser.newContext({reducedMotion:'reduce',hasTouch:true,locale:'zh-CN'});
    let failOnce=true;
    await ctx.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://preview.invalid')return route.abort();
      const file=url.pathname.slice(1);
      if(!file)return route.fulfill({path:url.searchParams.has('original')?original:candidate,contentType:'text/html; charset=utf-8'});
      if(!['.js','.css','.svg','.woff2','.png','.webp','.jpg','.jpeg'].includes(extname(file)))return route.abort();
      if(failOnce && file==='assets/suite/Remote.png'){
        failOnce=false;
        return route.fulfill({status:404,body:'test'});
      }
      const locations=[assets,join(root,'public'),root].map(dir=>join(dir,file));
      const path=locations.find(existsSync);
      if(!path){errors.push('missing '+file);return route.abort()}
      return route.fulfill({path});
    });
    const p=await ctx.newPage();
    p.setDefaultTimeout(4000);
    p.on('pageerror',err=>errors.push(err.message.slice(0,120)));
    let baseline;
    for(const url of ['?lang=zh&original=1','?lang=zh']){
      await p.goto('https://preview.invalid/'+url);
      await p.waitForSelector('dialog#download',{state:'attached'});
      await p.waitForSelector('#preview-motion');
      const state=await p.evaluate(()=>({
        family:document.querySelector('.family').outerHTML,
        links:[...document.querySelectorAll('#download a')].map(a=>a.getAttribute('href')),
        labels:[...document.querySelectorAll('[data-mode]')].map(a=>a.textContent),
        nav:[...document.querySelectorAll('#main-nav a:not([href="#suite"])')].map(a=>a.getAttribute('href'))
      }));
      assert.equal(await p.locator('#download .download-row').count(),3);
      if(baseline)assert.deepEqual(state,baseline);
      else baseline=state;
    }
    console.log('PASS original product DOM, existing nav targets, score labels and download destinations identical');
    await p.locator('a[href="#suite"]').click();
    await p.locator('[data-companion=Remote]').click();
    await p.waitForSelector('#suite-retry:visible');
    await p.locator('#suite-expand').click();
    await p.waitForSelector('#suite-img:visible');
    assert.equal(await p.evaluate(async()=>{const img=document.querySelector('#suite-img');await img.decode();return img.naturalWidth}),1180);
    console.log('PASS missing preview recovers on retry');
    await require('./check.cjs')(p);
    await p.locator('a[href="#download"]').click();
    assert.equal(await p.isVisible('#download'),true);
    await p.keyboard.press('Escape');
    assert.equal(await p.isVisible('#download'),false);
    await p.locator('#main-nav a[href="#listen"]').click();
    await p.locator('[data-mode=line]').click();
    assert.equal(await p.getAttribute('[data-mode=line]','aria-pressed'),'true');
    await p.locator('#main-nav a[href="#features"]').click();
    assert.equal(await p.evaluate(()=>document.getElementById('features').closest('details').open),true);
    await p.setViewportSize({width:390,height:844});
    await p.locator('#nav-toggle').tap();
    await p.locator('a[href="#suite"]').tap();
    assert.equal(await p.getAttribute('#nav-toggle','aria-expanded'),'false');
    assert.equal(await p.evaluate(()=>location.hash),'#suite');
    assert.deepEqual(errors,[]);
    console.log('PASS original room language toggle, download open/close, score switch, feature index, mobile navigation');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(String(e.stack||e).slice(0,480));process.exitCode=1});

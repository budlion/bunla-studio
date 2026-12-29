'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {dirname}=require('node:path');
const {PNG}=require(resolve(dirname(require.resolve('playwright-core')), 'lib/utilsBundle.js'));
const dir=process.env.O || process.argv[2];
const go=filename=>pathToFileURL(resolve(dir,filename+'.html')).href;
async function run(){
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--disable-audio-output']});
  try {
    const ctx=await browser.newContext({locale:'zh-CN',reducedMotion:'reduce',hasTouch:true,viewport:{width:1344,height:1060}});
    const errors=[];
    await ctx.route(/^https?:/,route=>{errors.push('External request');return route.abort()});
    const [p,before]=await Promise.all([ctx.newPage(),ctx.newPage()]);
    for(const page of [p,before]){
      page.setDefaultTimeout(3200);
      page.on('pageerror',err=>errors.push(err.message.slice(0,140)));
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,125))});
    }
    const settle=page=>page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.images].filter(i=>i.src&&!i.hidden).map(i=>{i.loading='eager';return i.decode()}));
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    });
    const checkErrors=()=>{if(errors.length)throw Error(errors.join(' ').slice(0,400))};
    const snap=async(name,fullPage=false)=>{
      await settle(p);
      await p.screenshot({path:resolve(dir,name+'.png'),animations:'disabled',fullPage});
    };
    const size=async(page,width,height)=>{
      await page.setViewportSize({width,height});
      await page.evaluate(()=>scrollTo(0,0));
      await settle(page);
    };
    await Promise.all([before.goto(go('Original')),p.goto(go('Bunla'))]);
    checkErrors();
    await p.bringToFront();
    await snap('Desktop');
    await snap('Home-ZH',true);
    await size(p,390,844);
    await snap('Phone');
    await snap('Mobile-ZH',true);
    await p.locator('#nav-toggle').tap();
    await p.locator('#main-nav [href="#suite"]').tap();
    await p.waitForURL('**#suite');
    await snap('Phone-Suite');
    await size(p,1344,900);
    const center=async id=>p.locator(id).evaluate(e=>e.scrollIntoView({block:'center'}));
    await center('#suite');
    await snap('Suite');
    await p.locator('[data-companion=Sessions]').click();
    await snap('Sessions');
    await p.locator('[data-companion=Sketch]').click();
    await require('./check.cjs')(p);
    console.log('PASS six products, original-size screenshots decoded, language switch');
    await p.locator('#suite-expand').focus();
    await p.keyboard.press('Enter');
    assert.equal(await p.isVisible('#suite-view'),true);
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>document.activeElement.id==='suite-expand');
    await size(p,390,844);
    await p.locator('#suite-expand').tap();
    await p.locator('#suite-size').tap();
    assert.ok(await p.locator('#suite-pan').evaluate(e=>e.scrollWidth>e.clientWidth));
    await p.locator('#suite-close').tap();
    await p.locator('[data-companion=Sketch]').tap();
    await p.locator('[data-companion=Sketch]').focus();
    await p.keyboard.press('ArrowDown');
    assert.equal(await p.getAttribute('[data-companion=Set]','aria-pressed'),'true');
    await p.keyboard.press('Home');
    console.log('PASS small screen tap, original size, keyboard, Escape and focus return');
    for(const w of [320,375,390,430,560,740,768,820,930,931,980,981,1024,1180,1344,1440,1920]){
      const h=w<560?844:1030;
      for(const page of [before,p])await size(page,w,h);
      for(const lang of ['zh-CN','en']){
        for(const page of [before,p]){
          if(await page.getAttribute('html','lang')!==lang)await page.locator('#lang').click();
          await settle(page);
        }
        const boxes=page=>page.evaluate(()=>[...document.querySelectorAll('.masthead,.family,.family-product,.product-view,.family-primary,#listen,.live')].map(el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}));
        assert.deepEqual(await boxes(p),await boxes(before),'Layout differs from original at '+w+' '+lang);
        if([1344,390].includes(w)){
          const card=async page=>{
            await page.bringToFront();
            await page.mouse.move(2,2);
            await page.evaluate(()=>{ document.activeElement.blur();scrollTo(0,0) });
            await settle(page);
            return page.locator('.family').screenshot({animations:'disabled'});
          };
          const a=await card(before),b=await card(p);
          // Browser surface compositing can differ by one or two 8-bit levels.
          // Check every channel as well as exact CSS geometry above.
          const expected=PNG.sync.read(a), actual=PNG.sync.read(b);
          assert.equal(expected.width,actual.width);
          assert.equal(expected.height,actual.height);
          let max=0, sum=0;
          for(let i=0;i<actual.data.length;i++){
            const d=Math.abs(expected.data[i]-actual.data[i]);
            max=Math.max(max,d);
            sum+=d;
          }
          console.log(w,lang,'max channel diff',max,'mean', (sum/actual.data.length).toFixed(4));
          assert.ok(max<=2 && sum/actual.data.length<.1);
          if(lang==='en'){
            await p.evaluate(()=>scrollTo(0,0));
            await snap(w===390?'Mobile-EN':'Home-EN',true);
          }
        }
        const defects=await p.evaluate(async()=>{
          const fail=[];
          const image=document.getElementById('suite-img');
          const items=[...document.querySelectorAll('#suite [data-companion]')];
          const ids=new Set();
          for(const el of document.querySelectorAll('[id]')){
            if(ids.has(el.id))fail.push('duplicate '+el.id);
            ids.add(el.id);
          }
          const nav=[...document.querySelectorAll('#main-nav > a')].filter(a=>a.offsetWidth>0);
          if(innerWidth>930 && nav.some(a=>a.offsetHeight>60))fail.push('navigation wrapped');
          const sizes=new Set();
          for(const btn of items){
            btn.click();
            await image.decode();
            const r=image.getBoundingClientRect();
            if(document.documentElement.scrollWidth>innerWidth)fail.push('body overflow');
            if(btn.scrollWidth>btn.clientWidth+2||btn.clientHeight<44)fail.push(btn.dataset.companion+' button');
            if(!r.width||!r.height||Math.abs(r.width/r.height-image.naturalWidth/image.naturalHeight)>.025)fail.push('image ratio');
            sizes.add(image.naturalWidth+'x'+image.naturalHeight);
          }
          if(sizes.size!==6)fail.push('images');
          if(document.querySelectorAll('[href*="#download"]').length!==1)fail.push('download');
          if(document.querySelectorAll('[data-companion][aria-pressed=true]').length!==1)fail.push('selection');
          if(!document.querySelector('#suite-name').textContent.endsWith('Reel'))fail.push('title');
          if(document.querySelectorAll('#suite a').length)fail.push('link');
          items[0].click();
          return [...new Set(fail)];
        });
        if(defects.length)errors.push([w,lang,defects]);
      }
      if(w===820){
        await p.locator('#lang').click();
        await size(p,820,1180);
        await snap('Tablet');
      }
    }
    checkErrors();
    console.log('PASS 17 widths x 2 languages x 6 choices. Family and score layout unchanged. Family pixels checked at 390 and 1344.');
    await p.locator('[data-mode=line]').click();
    assert.equal(await p.getAttribute('[data-mode=line]','aria-pressed'),'true');
    await p.locator('#preview-motion').click();
    await p.waitForTimeout(350);
    assert.ok(+await p.inputValue('#seek')>1.18);
    await p.locator('#preview-motion').click();
    await p.locator('#seek').focus();
    await p.keyboard.press('Home');
    assert.equal(await p.inputValue('#seek'),'0');
    await p.locator('[data-track="2"]').click();
    await p.locator('[data-mode=jump]').click();
    assert.equal(await p.getAttribute('[data-mode=jump]','aria-pressed'),'true');
    checkErrors();
    console.log('PASS silent score, modes, playback position, track switch, offline');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(String(e.stack||e).slice(0,640));process.exitCode=1});

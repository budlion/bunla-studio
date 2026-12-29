'use strict';
const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {apps}=require('./suite.json');
const devices=[[320,568],[360,740],[374,812],[375,667],[390,844],[414,896],[430,932],
  [568,320],[600,800],[740,1024],[760,1024],[768,1024],[820,1180],[912,1368],[931,650],
  [1024,768],[1180,820],[1280,720],[1366,768],[1440,900],[1680,1050],[1920,1080]];
module.exports=async function regression(p,folder){
  const sel=s=>p.locator(s);
  const size=async(width,height)=>{
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  };
  const top=()=>p.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
  const failures=[];
  await p.reload();
  await p.evaluate(()=>document.fonts.ready);
  await top();
  for(const language of ['zh-CN','en']){
    if(language==='en')await sel('#lang').click();
    for(const [width,height] of devices){
      await size(width,height);
      await top();
      const issues=await p.evaluate(()=>{
        const nodes=s=>[...document.querySelectorAll(s)];
        const issues=[];
        if(document.documentElement.scrollWidth>innerWidth) issues.push('overflow');
        for(const b of nodes('[data-app]')){
          const box=b.getBoundingClientRect();
          if(box.height<44 || box.left<0 || box.right>innerWidth+.5) issues.push('target '+b.dataset.app);
          if(innerHeight>=568 && box.bottom>innerHeight+.5) issues.push('fold '+b.dataset.app+' '+Math.ceil(box.bottom));
          if(innerHeight>=568 && document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest('[data-app]')!==b)
            issues.push('hit '+b.dataset.app);
        }
        for(const el of nodes('.app-copy, .app-row>button, .app-row, .stages button, .ensemble h2, #family-title, #main-nav a, .app-copy strong')){
          if(el.clientWidth && el.scrollWidth>el.clientWidth+1) issues.push('clip '+el.className+' '+el.textContent.slice(0,20));
        }
        return issues;
      });
      if(issues.length)failures.push([language,width,issues]);
      if(language==='zh-CN' && width===820)await p.screenshot({path:resolve(folder,'Tablet.png')});
    }
  }
  if(failures.length)throw Error(JSON.stringify(failures));
  console.log('PASS 22 viewports x 2 languages, all 9 buttons fit above fold in 21; landscape phone scrolls vertically');
  await sel('#lang').click();
  await size(1360,886);
  await top();
  for(const name of Object.keys(apps)){
    const b=sel('[data-app='+name+']');
    await b.hover();
    const hero=b.locator('xpath=ancestor::article').locator('.hero-shot');
    await p.waitForFunction(id=>document.querySelector('.hero-shot[data-detail="'+id+'"]'),name);
    assert.equal(await hero.getAttribute('data-detail'),name);
    assert.equal(await hero.locator('img').getAttribute('alt'),'Bunla '+name);
  }
  await p.mouse.move(1,1);
  assert.deepEqual(await sel('.hero-shot').evaluateAll(a=>a.map(e=>e.dataset.detail)),['Studio','Audio','Play']);
  await sel('[data-app=Sketch]').focus();
  await p.keyboard.press('Tab');
  assert.equal(await sel('.hero-shot').first().getAttribute('data-detail'),'Reel');
  await p.keyboard.press('Enter');
  assert(await sel('[data-sheet=Reel]').isVisible());
  await p.keyboard.press('Escape');
  await sel('#suite-view').waitFor({state:'hidden'});
  await size(390,844);
  for(const name of Object.keys(apps)){
    await sel('[data-app='+name+']').tap();
    assert(await sel('[data-sheet='+name+']').isVisible());
    const partner=sel('.partners [data-partner]:visible').first();
    const next=await partner.getAttribute('data-partner');
    await partner.tap();
    assert(await sel('[data-sheet='+next+']').isVisible());
    await sel('#previous').tap();
    assert(await sel('[data-sheet='+name+']').isVisible());
    const full=sel('.full-size:visible');
    await full.tap();
    assert(await sel('#fit').isVisible());
    await p.keyboard.press('Escape');
    await sel('#fit').waitFor({state:'hidden'});
    assert(await full.isVisible());
    await sel('[data-follow]:visible').tap();
    assert.equal(await sel('[data-stage][aria-pressed=true]').getAttribute('data-stage'),String(apps[name].scene));
  }
  await sel('#lang').click();
  assert(await sel('#scene-1').isVisible());
  await sel('#lang').click();
  await sel('[data-stage="1"]').focus();
  await p.keyboard.press('ArrowRight');
  assert(await sel('#scene-2').isVisible());
  await sel('[data-go="3"]').tap();
  assert(await sel('#scene-3').isVisible());
  await sel('#scene-3 [data-detail=Review]').first().tap();
  assert(await sel('[data-sheet=Review]').isVisible());
  await sel('#dismiss').tap();
  assert(await sel('#scene-3').isVisible());
  await top();
  await sel('#nav-toggle').tap();
  await sel('#main-nav [href="#listen"]').tap();
  assert.equal(await sel('#nav-toggle').getAttribute('aria-expanded'),'false');
  await sel('[data-mode]').last().tap();
  assert.equal(await sel('[data-mode]').last().getAttribute('aria-pressed'),'true');
  await sel('[data-track]').last().tap();
  assert.equal(await sel('[data-track]').last().getAttribute('aria-pressed'),'true');
  assert.equal(await sel('.get-small').getAttribute('href'),'https://bunla-studio.app/?lang=zh#download');
  assert.equal(await sel('audio,video').count(),0);
  console.log('PASS hover, tap all 9 details and related products, zoom, back, return to chapter, nav, score, release destination');
};

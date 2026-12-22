const assert=require('node:assert/strict');
const path=require('node:path');

module.exports=async function checkLessons({browser,base,qa}){
  for(const lang of ['en','zh']){
    const width=lang==='en'?1280:390;
    const page=await browser.newPage({viewport:{width,height:840},hasTouch:true,reducedMotion:'reduce'});
    const errors=[];
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(e.message));
    const get=key=>page.locator('[data-act="'+key+'"]').first();
    const tap=key=>get(key).tap();
    const shot=async name=>{if(qa)await page.screenshot({path:path.join(qa,name+'-'+lang+'.png'),animations:'disabled'});};
    try{
      await page.goto(base+'?lang='+lang);
      await page.waitForSelector('body[data-audio=wasm] [data-state=ready]',{timeout:45000});
      const original=await page.title();
      await page.context().setOffline(true);
      await tap('tab:learn');
      const open=()=>page.locator('.learn-view article').first().locator('button').first().tap();
      await open();await tap('close');
      assert.equal(await page.title(),original);
      assert.ok(await get('undo').isDisabled());
      await open();await tap('ok');
      assert.equal(await page.locator('.lane.active').getAttribute('data-lane'),'1');
      assert.equal(await page.textContent('#clock'),'02.1.1');
      assert.equal(await page.locator('.roll-note').count(),3);
      assert.equal(await page.locator('.reply-clue').count(),0);
      await tap('hear-duet');
      await page.waitForFunction(()=>document.querySelector('#clock').textContent.startsWith('01.'));
      await page.waitForFunction(()=>!document.body.classList.contains('playing'),{timeout:12000});
      assert.equal(await page.textContent('#clock'),'02.1.1');
      await tap('reply-hint');
      await page.locator('.reply-clue').waitFor();
      await shot('Duet-gap');
      const last=page.locator('.slots[data-pitch="62"]');
      const box=await last.boundingBox();
      await page.touchscreen.tap(box.x+box.width*.77,box.y+box.height/2);
      assert.equal(await page.locator('.roll-note').count(),4);
      await tap('undo');
      assert.equal(await page.locator('.roll-note').count(),3);
      await tap('undo');
      assert.equal(await page.title(),original);
      await tap('projects');await tap('lesson:duet');await tap('ok');
      assert.equal(await page.locator('.lane.active').getAttribute('data-lane'),'0');
      assert.equal(await page.textContent('#clock'),'01.1.1');
      assert.equal(await get('reply-hint').count(),0);
      assert.deepEqual(errors,[]);
      console.log('PASS Learn focuses the reply while Project keeps its normal start',lang);
    }finally{await page.close();}
  }
};

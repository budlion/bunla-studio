const assert=require('node:assert/strict');
const fs=require('node:fs');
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
      await page.waitForFunction(()=>!document.body.classList.contains('playing'),null,{timeout:12000});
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
      await tap('undo');
      await tap('tab:learn');
      const button=key=>page.locator('[data-study="'+key+'"]');
      const press=key=>button(key).tap();
      for(const id of ['jiangyue','twin']){
        await tap('practice:'+id);
        for(const key of id==='twin'?['both','left','right']:['both','omit']){
          await press(key);
          assert.equal(await button(key).getAttribute('aria-pressed'),'true');
          assert.match(await page.textContent('.study-cue span'),id==='twin'?/13/:/5/);
        }
        await page.keyboard.press('Escape');
        assert.equal(await page.title(),original);
        assert.ok(await get('undo').isDisabled());
      }
      const id=lang==='en'?'classical':'duet';
      await tap('practice:'+id);
      await press('listen');
      await press('stop');
      if(id==='classical'){
        await page.evaluate(()=>{
          const port=Object.assign(new EventTarget(),{id:'keyboard',state:'connected'});
          const access=Object.assign(new EventTarget(),{inputs:new Map([['keyboard',port]])});
          Object.defineProperty(navigator,'requestMIDIAccess',{value:async()=>access,configurable:true});
          window.playMIDI=(pitch,velocity)=>port.dispatchEvent(Object.assign(new Event('midimessage'),{data:[144,pitch,velocity]}));
        });
        await press('midi');
      }
      await press('turn');
      await page.waitForSelector('#practice.answering',{timeout:26000});
      assert.equal(await page.locator('.phrase-keys .cue').getAttribute('data-tone'),id==='classical'?'78':'67');
      if(id==='classical'){
        await page.evaluate(()=>{window.playMIDI(78,104);window.playMIDI(78,0);});
      }
      await page.locator('[data-tone]').nth(1).tap();
      await page.keyboard.press('a');
      await shot('Play-answer');
      await press('stop');
      await press('original');await press('take');
      assert.equal(await button('take').getAttribute('aria-pressed'),'true');
      await shot('Compare-answer');
      await press('keep');
      assert.equal(await page.locator('.lane.active').getAttribute('data-lane'),id==='classical'?'2':'1');
      assert.equal(await page.textContent('#clock'),id==='classical'?'07.1.1':'02.1.1');
      await tap('export');
      const downloaded=page.waitForEvent('download');
      await tap('out:web');
      const score=JSON.parse(fs.readFileSync(await (await downloaded).path()));
      const start=id==='classical'?24:4;
      const notes=score.tracks[id==='classical'?2:1].notes.filter(n=>n.start>=start&&n.start<(start===24?32:8));
      assert.deepEqual(notes.map(n=>n.pitch).sort((a,b)=>a-b),id==='classical'?[69,71,78]:[60,62]);
      await tap('export');await tap('out:take');
      const file=page.waitForEvent('download');
      await tap('ok');
      const reply=JSON.parse(fs.readFileSync(await (await file).path()));
      assert.equal(reply.parts.length,1);
      assert.deepEqual(reply.parts[0].notes.map(n=>[n.pitch,n.start,n.velocity]),
        notes.map(n=>[n.pitch,n.start-start,n.velocity]));
      if(id==='classical')assert.equal(notes.find(n=>n.pitch===78).velocity,104);
      await tap('undo');
      assert.equal(await page.title(),original);
      await tap('redo');
      assert.equal(await page.textContent('#title'),score.title);
      await tap('tab:learn');
      await tap('practice:duet');
      await press('turn');
      await page.waitForSelector('#practice.answering');
      await page.keyboard.press('d');
      await press('stop');
      await button('keep').waitFor();
      await tap('close');
      assert.equal(await page.textContent('#title'),score.title);
      await tap('undo');
      assert.equal(await page.title(),original);
      if(lang==='zh'){
        // Repeat exactly one downbeat. The second acceptance should move
        // the selection back to the answer without duplicating history.
        for(let pass=0;pass<2;pass++){
          if(pass){await tap('select:0');await tap('bar:0');}
          await tap('tab:learn');await tap('practice:duet');
          await page.evaluate(()=>{
            const panel=document.querySelector('#practice');
            const observer=new MutationObserver(()=>{
              if(!panel.classList.contains('answering'))return;
              observer.disconnect();
              panel.querySelector('[data-tone]').click();
              panel.querySelector('[data-study=stop]').click();
            });
            observer.observe(panel,{attributes:true,attributeFilter:['class']});
          });
          await press('turn');await press('keep');
          assert.equal(await page.textContent('#clock'),'02.1.1');
          assert.equal(await page.locator('.lane.active').getAttribute('data-lane'),'1');
        }
        await tap('undo');
        assert.ok(await get('undo').isDisabled());
      }
      assert.deepEqual(errors,[]);
      console.log('PASS Learn · missing beat, listening games, answer, A/B and reversible copy',lang);
    }finally{await page.close();}
  }
};

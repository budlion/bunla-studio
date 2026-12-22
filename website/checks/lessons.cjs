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
    const ready=()=>page.waitForSelector('body[data-audio=wasm] [data-state=ready]',{timeout:45000});
    const saved=()=>page.waitForFunction(()=>/Saved locally|已存于本机/.test(document.querySelector('#saved')?.textContent));
    const exportScore=async()=>{
      await tap('export');
      const downloaded=page.waitForEvent('download');
      await tap('out:web');
      return JSON.parse(fs.readFileSync(await (await downloaded).path()));
    };
    try{
      await page.goto(base+'?lang='+lang);
      await ready();
      await page.context().setOffline(true);
      // The player's only copy is the local draft. No manual version exists.
      const name=lang==='en'?'Sunday rehearsal':'周末排练';
      await tap('title');await page.fill('#name',name);await tap('rename');
      await tap('faster');await saved();
      const personal=await exportScore();
      assert.equal(personal.title,name);
      await page.reload();await ready();
      const original=await page.title();
      assert.equal(await page.textContent('#title'),name);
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
      const keep=async()=>{
        await press('keep');
        await page.locator('#modal').waitFor({state:'hidden'});
      };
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
      if(lang==='en'){
        // Refuse just the next write. The same take should still be available to retry.
        await page.evaluate(()=>{
          const transaction=IDBDatabase.prototype.transaction;
          IDBDatabase.prototype.transaction=function(...args){
            if(this.name==='bunla.studio.web'&&args[1]==='readwrite'){
              IDBDatabase.prototype.transaction=transaction;
              throw new DOMException('Storage full','QuotaExceededError');
            }
            return transaction.apply(this,args);
          };
        });
        await press('keep');
        await page.locator('#modal .dialog-warning').waitFor();
        assert.equal(await page.title(),original);
        assert.ok(await get('undo').isDisabled());
        assert.ok(await button('keep').isEnabled());
      }
      await keep();
      assert.equal(await page.locator('.lane.active').getAttribute('data-lane'),id==='classical'?'2':'1');
      assert.equal(await page.textContent('#clock'),id==='classical'?'07.1.1':'02.1.1');
      const score=await exportScore();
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
          await press('turn');await keep();
          assert.equal(await page.textContent('#clock'),'02.1.1');
          assert.equal(await page.locator('.lane.active').getAttribute('data-lane'),'1');
        }
        await tap('undo');
        assert.ok(await get('undo').isDisabled());
      }
      // Leave the answer in the draft, then discard all in-memory history.
      await tap('redo');await saved();
      const keptTitle=await page.textContent('#title');
      assert.notEqual(keptTitle,name);
      await page.reload();await ready();
      assert.equal(await page.textContent('#title'),keptTitle);
      assert.ok(await get('undo').isDisabled());
      await tap('projects');await tap('versions');
      await page.locator('[data-act^="restore:"]').filter({hasText:name}).first().tap();
      await tap('ok');await saved();
      assert.deepEqual(await exportScore(),personal);
      console.log('PASS Learn · recover the previous draft from My versions after offline reload',lang);
      assert.deepEqual(errors,[]);
      console.log('PASS Learn · missing beat, listening games, answer, A/B and reversible copy',lang);
    }finally{await page.close();}
  }
};

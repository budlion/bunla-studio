// Exercise the same web editor and offline worker on localhost and the published URL.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');

module.exports=async function checkCanons({browser,base,qa}) {
  const ctx=await browser.newContext({viewport:{width:1600,height:1000},acceptDownloads:true});
  try{
    const page=await ctx.newPage(),errors=[];
    const {demo}=await import('../studio/presets.js');
    const {secondsAtBeat}=await import('../studio/engine/tempo.js');
    page.on('pageerror',e=>errors.push(e.message));
    const click=key=>page.locator('[data-act="'+key+'"]').first().click();
    const saved=()=>page.waitForFunction(()=>document.querySelector('#saved').textContent==='Saved locally');
    async function ready(){
      try{await page.waitForSelector('body[data-audio=wasm] [data-state=ready]',{timeout:50000});}
      catch(error){
        console.error('Audio, offline and page errors',await page.evaluate(()=>[
          document.body.dataset.audio,document.querySelector('[data-act=offline]')?.dataset.state,
          document.querySelector('#toast')?.textContent]),errors);
        throw error;
      }
    }
    const shot=async name=>{if(qa)await page.screenshot({path:path.join(qa,name+'.png'),animations:'disabled'});};
    const score=async()=>{
      await click('export');
      const next=page.waitForEvent('download');
      await click('out:web');
      return JSON.parse(fs.readFileSync(await (await next).path()));
    };
    await page.goto(base+'?lang=en&canon=classical');
    await ready();await page.reload();await ready();
    assert.equal(await page.textContent('#title'),demo('classical').title);
    await page.goto(base+'?lang=en');
    await ready();
    assert.equal(await page.textContent('#title'),demo('twin').title);
    await shot('Web-Studio-en');
    await click('language');await shot('Web-Studio-zh');
    await click('projects');
    assert.equal(await page.locator('.canon-shelf button').count(),3);
    await shot('Canons-zh');
    await click('close');await click('language');
    await ctx.setOffline(true);
    for(const [id,bars] of [['twin',37],['jiangyue',37],['classical',57]]){
      if(id!=='twin'){
        await click('projects');await click('lesson:'+id);await click('ok');await saved();
      }
      const expected=demo(id);
      assert.equal(await page.locator('.lane').count(),expected.tracks.length);
      assert.equal(await page.locator('.bar-numbers button').count(),bars);
      assert.deepEqual(await score(),expected);
      await click('select:1');
      await click('export');await click('out:pattern');
      assert.match(await page.textContent('#modal'),/2,048/);
      await click('out:part');
      assert.match(await page.textContent('#modal'),/→ .* BPM/);
      await click('close');
      await click('language');await click('export');await click('out:part');
      assert.match(await page.textContent('#modal'),/当前轨/);
      const saving=page.waitForEvent('download');
      await click('ok');
      const file=await saving;
      const {fromPattern}=await import('../studio/pattern.js');
      const copy=fromPattern(fs.readFileSync(await file.path(),'utf8')).score;
      assert.equal(copy.tracks.length,1);
      assert.equal(copy.tracks[0].notes.length,expected.tracks[1].notes.length);
      await click('language');
      assert.deepEqual(await score(),expected);
      assert.ok(await page.evaluate(()=>{
        const markers=[...document.querySelectorAll('.bar-numbers button')];
        const cell=document.querySelector('.sequence').getBoundingClientRect();
        return markers.every((el,i)=>Math.abs(el.getBoundingClientRect().left-cell.left-cell.width*i/markers.length)<1);
      }),'Every ruler marker lines up with the same bar in every track');
      await click('bar:'+(bars-2));
      const time=Math.floor(secondsAtBeat(expected,4*(bars-2)));
      assert.equal(await page.textContent('#elapsed'),[Math.floor(time/60),time%60].map(n=>String(n).padStart(2,'0')).join(':'));
      const before=await page.textContent('#clock');
      await click('play');
      await page.waitForFunction(t=>document.querySelector('#clock').textContent!==t,before);
      await click('play');
    }
    await click('undo');await saved();assert.deepEqual(await score(),demo('jiangyue'));
    await click('redo');await saved();assert.deepEqual(await score(),demo('classical'));
    await click('faster');await saved();
    const adjusted=await score(),reference=demo('classical');
    for(const key of ['tempoMap','tempoEnds'])for(let i=0;i<reference.bars;i++)
      assert.ok(Math.abs(adjusted[key][i]-reference[key][i]*57/56)<1e-8);
    await click('bars');await page.fill('#size','59');await click('resize');await saved();
    const longer=await score();
    assert.equal(longer.tempoEnds.length,59);
    assert.equal(longer.tempoMap[58],adjusted.tempoEnds.at(-1));
    await click('bars');await page.fill('#size','6');await click('resize');await click('ok');await saved();
    const short=await score();
    assert.equal(short.tempoMap.length,6);assert.equal(short.tempoEnds.length,6);
    assert.ok(short.barMarks.every(m=>m.bar<6));
    await click('undo');await saved();
    await page.reload();await ready();assert.deepEqual(await score(),longer);
    await page.goto(base+'?lang=en&canon=twin');await ready();
    await page.waitForSelector('#modal[open] [data-act=ok]');
    await click('close');assert.deepEqual(await score(),longer);
    assert.equal(new URL(page.url()).searchParams.has('canon'),false);
    await page.setViewportSize({width:320,height:640});await click('projects');
    await shot('Canons-en-phone');
    assert.ok(await page.locator('.canon-shelf button').evaluateAll(items=>items.every(el=>el.scrollWidth<=el.clientWidth)));
    await click('lesson:twin');await click('ok');await saved();
    await click('undo');await saved();assert.deepEqual(await score(),longer);
    assert.deepEqual(errors,[]);
    console.log('PASS full Canon scores offline, variable tempo, edits, resize, undo and draft-safe deep links');
  } finally {await ctx.close();}
};

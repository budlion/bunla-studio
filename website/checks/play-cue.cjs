// Check actual worklet starts with networking disabled. Pause only the visual
// cue so slow machines can inspect the same frame without delaying the audio.
const assert=require('node:assert/strict');
const path=require('node:path');

module.exports=async function checkPlayCue({browser,base,qa}){
  const ctx=await browser.newContext({reducedMotion:'no-preference'});
  try{
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const play=page.locator('.controls [data-act=play]');
    const cue=play.locator('.play-cue');
    const clock=()=>page.textContent('#clock');
    const tick=before=>page.waitForFunction(before=>document.querySelector('#clock').textContent!==before,before);
    const count=()=>page.evaluate(()=>window.playCues);
    await page.goto(base+'?lang=en');
    await page.waitForSelector('body[data-audio=wasm] [data-state=ready]',{timeout:50000});
    await ctx.setOffline(true);
    await play.evaluate(button=>{
      window.playCues=0;
      new MutationObserver(records=>{
        for(const record of records)for(const node of record.addedNodes){
          if(!node.matches?.('.play-cue'))continue;
          window.playCues++;
          const animation=node.getAnimations()[0];
          animation.pause();
          animation.currentTime=animation.effect.getTiming().duration*.59;
        }
      }).observe(button,{childList:true});
    });
    let expected=0;
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:844});
      const size=await play.evaluate(b=>[b.offsetLeft,b.offsetTop,b.offsetWidth,b.offsetHeight]);
      if(width===1440)await play.click();
      else await page.keyboard.press('Space');
      await cue.waitFor({state:'attached'});
      await tick(await clock());
      await page.click('[data-act=loop]'); // redraw transport status during playback
      assert.equal(await count(),++expected);
      assert.deepEqual(await play.evaluate(b=>[b.offsetLeft,b.offsetTop,b.offsetWidth,b.offsetHeight]),size);
      assert.equal(await cue.count(),1);
      assert.equal(await cue.getAttribute('aria-hidden'),'true');
      const frame=await cue.evaluate(note=>{
        const animation=note.getAnimations()[0],style=getComputedStyle(note);
        const {duration,iterations}=animation.effect.getTiming();
        const box=note.getBoundingClientRect(),button=note.parentElement.getBoundingClientRect();
        return {duration,iterations,width:parseFloat(style.width),opacity:style.opacity,pointer:style.pointerEvents,
          topRight:box.top<button.top&&box.left>button.left+button.width/2,
          colors:[...note.children].map(p=>p.getAttribute('fill'))};
      });
      assert.deepEqual(frame,{duration:480,iterations:1,width:width===390?15:20,opacity:'1',pointer:'none',
        topRight:true,colors:['#ffda78','#ffadc4']});
      if(qa)await page.screenshot({path:path.join(qa,'Play-cue-'+width+'.png')});
      await cue.evaluate(note=>note.getAnimations()[0].finish());
      await cue.waitFor({state:'detached'});
      await page.click('[data-act=rewind]');
      await tick(await clock());
      await play.click();
      assert.equal(await count(),expected,'seek and stop must not replay the cue');
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await play.click();
    await tick(await clock());
    assert.equal(await count(),expected,'reduced motion must suppress the cue');
    await play.click();
    assert.deepEqual(errors,[]);
    console.log('PASS offline Play and Space, one 480 ms note, desktop and phone, no seek replay or reduced-motion cue');
  }finally{await ctx.close();}
};

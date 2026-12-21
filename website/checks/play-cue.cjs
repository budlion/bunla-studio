// Real worklet playback with networking disabled. Leave the note running so
// a redraw or seek that accidentally restarts the animation is observable.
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
    const bounds=()=>play.evaluate(b=>[b.offsetLeft,b.offsetTop,b.offsetWidth,b.offsetHeight]);
    await page.goto(base+'?lang=en');
    await page.waitForSelector('body[data-audio=wasm] [data-state=ready]',{timeout:50000});
    await ctx.setOffline(true);
    await play.evaluate(button=>{
      window.playCues=0;
      new MutationObserver(records=>{
        for(const record of records)for(const node of record.addedNodes){
          if(node.matches?.('.play-cue'))window.playCues++;
        }
      }).observe(button,{childList:true});
    });
    let expected=0;
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:844});
      const size=await bounds();
      if(width===1440)await play.click();
      else await page.keyboard.press('Space');
      await cue.waitFor({state:'visible'});
      const frame=await cue.evaluate(note=>{
        const animation=note.getAnimations()[0],style=getComputedStyle(note);
        const {duration,iterations}=animation.effect.getTiming();
        const box=note.getBoundingClientRect(),button=note.parentElement.getBoundingClientRect();
        window.playAnimation=animation;
        return {duration,iterations,width:parseFloat(style.width),pointer:style.pointerEvents,
          topRight:box.top<button.top&&box.left>button.left+button.width/2,
          colors:[...note.children].map(p=>p.getAttribute('fill'))};
      });
      assert.deepEqual(frame,{duration:1600,iterations:Infinity,width:width===390?15:20,pointer:'none',
        topRight:true,colors:['#ffda78','#ffadc4']});
      await tick(await clock());
      await page.click('[data-act=loop]');
      await page.click('[data-act=rewind]');
      await tick(await clock());
      await page.waitForFunction(()=>window.playAnimation.currentTime>=3200,null,{timeout:10000});
      assert.equal(await count(),++expected,'seeking and transport redraws must keep the original note');
      assert.deepEqual(await bounds(),size);
      assert.equal(await cue.count(),1);
      assert.equal(await cue.getAttribute('aria-hidden'),'true');
      const cycle=await cue.evaluate(note=>{
        const animation=note.getAnimations()[0];
        return {same:animation===window.playAnimation,state:animation.playState,
          visible:getComputedStyle(note).opacity==='1',
          transforms:new Set(animation.effect.getKeyframes().map(frame=>frame.transform)).size};
      });
      assert.ok(cycle.same&&cycle.visible&&cycle.state==='running'&&cycle.transforms>=2);
      if(qa)await page.screenshot({path:path.join(qa,'Play-cue-'+width+'.png')});
      await play.click();
      assert.equal(await cue.count(),0,'stop must remove the note');
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await play.click();
    await tick(await clock());
    assert.equal(await count(),expected,'reduced motion must suppress the cue');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await cue.waitFor({state:'visible'});
    await page.emulateMedia({reducedMotion:'reduce'});
    await cue.waitFor({state:'detached'});
    await tick(await clock());
    await play.click();
    assert.deepEqual(errors,[]);
    console.log('PASS offline Play and Space, two 1.6 s cycles, stable seek, desktop and phone, Stop and live Reduce Motion');
  }finally{await ctx.close();}
};

// SPDX-License-Identifier: Apache-2.0
// Browser integration with the real worklet, file exporter and draft library.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

module.exports=async function sceneChecks({browser,base,qa}){
  const ctx=await browser.newContext({viewport:{width:1380,height:865},hasTouch:true,acceptDownloads:true});
  try{
    const page=await ctx.newPage(),errors=[];
    page.setDefaultTimeout(12500);
    page.on('pageerror',error=>errors.push(error.message));
    const find=s=>page.locator(s).first();
    const act=a=>find('[data-act="'+a+'"]').click();
    const fx=a=>find('[data-fx="'+a+'"]').click();
    const scene=(key,scope='#fx-layer')=>find(scope+' [data-scene="'+key+'"]');
    const snap=async name=>{if(qa)await page.screenshot({path:path.join(qa,'scenes-'+name+'.png'),animations:'disabled'});};
    const download=async type=>{
      await act('export');
      const wait=page.waitForEvent('download',{timeout:45000});
      await act('out:'+type);
      return fs.readFileSync(await (await wait).path());
    };
    const score=async()=>JSON.parse(await download('web'));
    const graph=async()=>{
      await find('[data-mx=fx][data-index="0"]').click();
      if(!await scene('edit').isVisible())await fx('scenes');
      await scene('edit').waitFor();
    };
    const clock=()=>page.textContent('#clock');
    const ready=()=>page.waitForSelector('body[data-audio=wasm] [data-state=ready]',{timeout:60000});
    await page.goto(base+'?lang=en&scenes=1');await ready();
    const before=await score(),original=await download('wav');
    assert.deepEqual(before.tracks[0].rigCues.map(c=>c.beat),[8,16,24]);
    assert.deepEqual(before.rooms.map(c=>c.beat),[16,24]);
    if(qa)fs.writeFileSync(path.join(qa,'Four-Guitar-Sounds.wav'),original);
    await graph();
    await scene('edit').selectOption('8');await scene('jump').click();
    assert.equal(await clock(),'03.1.1');
    await snap('guitar');await fx('bypass');await fx('back');
    const edited=await score(),changed=await download('wav');
    assert.equal(edited.tracks[0].rigCues[0].rig.bypass,true);
    assert.equal(edited.tracks[0].rig.bypass,false);
    const edge=44+4*Math.round(8*60*48000/before.bpm);
    assert.ok(original.subarray(44,edge).equals(changed.subarray(44,edge)),'Earlier samples changed');
    assert.ok(!original.subarray(edge,edge+192000).equals(changed.subarray(edge,edge+192000)),'Timed bypass is inaudible');
    await act('undo');assert.deepEqual(await score(),before);
    assert.ok((await download('wav')).equals(original),'Undo did not restore stereo PCM');
    await graph();await scene('bar').selectOption('4');await scene('beat').selectOption('2.25');
    await scene('write').click();
    assert.equal(await scene('edit').inputValue(),'13.25');
    await scene('jump').click();assert.equal(await clock(),'04.2.2');
    await scene('remove').click();
    await page.keyboard.press('Control+z');assert.equal(await clock(),'04.2.2');
    await fx('back');assert.deepEqual((await score()).tracks[0].rigCues.map(c=>c.beat),[8,13.25,16,24]);
    await act('redo');assert.deepEqual(await score(),before);
    const room=key=>scene(key,'.mx-rooms');
    await find('[data-pane=rooms]').click();
    await room('edit').selectOption('16');
    await room('jump').click();assert.equal(await clock(),'05.1.1');
    await find('select[data-room="0"]').selectOption('4');
    const wet=await score();
    assert.equal(wet.rooms[0].hall.decay,.91);
    assert.deepEqual(wet.halls,before.halls);
    await snap('rooms');
    await room('bar').selectOption('7');await room('beat').selectOption('1');
    await room('write').click();
    assert.equal((await score()).rooms[1].hall.decay,.91);
    await act('undo');assert.deepEqual(await score(),wet);
    await act('undo');assert.deepEqual(await score(),before);
    await act('tab:notes');await act('bar:4');await act('audition');
    await page.waitForSelector('body.playing');
    await page.waitForFunction(()=>/^05\.[2-4]/.test(document.querySelector('#clock').textContent));
    await page.waitForSelector('body:not(.playing)',{timeout:16000});
    assert.equal(await clock(),'05.1.1');
    await act('tab:mix');
    await page.waitForFunction(()=>/Saved locally/.test(document.querySelector('#saved').textContent));
    await ctx.setOffline(true);
    await page.reload();await ready();
    assert.deepEqual(await score(),before);
    await act('language');
    for(const [width,height] of [[390,844],[320,667],[844,390]]){
      await page.setViewportSize({width,height});
      await find('[data-pane=mix]').click();
      await graph();await scene('edit').selectOption('24');await scene('jump').click();
      assert.equal(await clock(),'07.1.1');
      await snap('guitar-'+width);
      const canvas=await find('#fx-layer .scene-strip').boundingBox();
      assert.ok(canvas.x>=-1 && canvas.x+canvas.width<=width+1 && canvas.y+canvas.height<=height-85,
        'Keep the scene row and graph on screen');
      await fx('back');
      await find('[data-pane=rooms]').click();
      await room('edit').selectOption('16');await room('jump').click();
      await room('write').scrollIntoViewIfNeeded();
      await snap('room-'+width);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    // Return to the full toolbar after the short landscape console.
    await page.setViewportSize({width:1280,height:842});
    assert.deepEqual(await score(),before);
    if(await find('#workspace.mix-focus').count())await find('[data-mx=expand]').click();
    await act('bars');await page.fill('#size','6');await act('resize');
    await page.waitForSelector('#modal[open] [data-act=ok]');await act('ok');
    const short=await score();
    assert.equal(short.bars,6);
    assert.deepEqual(short.tracks[0].rigCues.map(c=>c.beat),[8,16]);
    assert.deepEqual(short.rooms.map(c=>c.beat),[16]);
    await act('undo');assert.deepEqual(await score(),before);
    assert.deepEqual(errors,[]);
    console.log('PASS timed guitar and room scenes, one-bar audition, stereo PCM, precise undo/redo, offline phone and landscape');
  }finally{await ctx.close();}
};

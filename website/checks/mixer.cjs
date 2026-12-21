// Run from checks/studio.cjs. Exercise the real worklet, controls, editor history
// and export path. No hardware input or audio capture is required.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

module.exports=async function checkMixer({browser,base,qa}){
  const context=await browser.newContext({viewport:{width:1360,height:846},hasTouch:true,acceptDownloads:true});
  try{
    const page=await context.newPage(),errors=[];
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>errors.push(e.message));
    const command=action=>page.locator('[data-act="'+action+'"]').first().click();
    const pageOf=name=>page.locator('[data-pane="'+name+'"]').click();
    const button=(name,index='')=>page.locator('[data-mx="'+name+'"][data-index="'+index+'"]');
    const field=(name,index=0)=>page.locator('.mx-console input[data-mix="'+name+'"][data-index="'+index+'"]');
    const shot=name=>qa?page.screenshot({path:path.join(qa,'mixer-'+name+'.png'),animations:'disabled'}):null;
    const score=async()=>{
      await command('export');
      const pending=page.waitForEvent('download');
      await command('out:web');
      return JSON.parse(fs.readFileSync(await (await pending).path()));
    };
    await page.goto(base+'?lang=en&canon=study');
    await page.waitForSelector('body[data-audio=wasm] [data-state=ready]',{timeout:60000});
    await command('tab:mix');
    const before=await score();
    await command('play');
    await page.waitForFunction(()=>['left','right'].every(side=>
      Number(document.querySelector('[data-vu="'+side+'"]').getAttribute('aria-valuenow'))>-60)
      && [...document.querySelectorAll('.mx-strip [role=meter]')].some(m=>Number(m.getAttribute('aria-valuenow'))>-60));
    await shot('levels');
    await command('play');
    // Press the physical thumb, not a blank area of its input overlay.
    const thumb=page.locator('.mx-volume .mx-rail em').first();
    const stroke=async cancel=>{
      const box=await thumb.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
      await page.mouse.move(x,y);await page.mouse.down();
      await page.mouse.move(x+24,y+39,{steps:8});
      if(cancel)await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
      await page.mouse.up();
    };
    await stroke(true);assert.deepEqual(await score(),before);
    await stroke(false);
    const after=await score();
    assert.ok(after.tracks[0].volume<before.tracks[0].volume);
    await command('undo');assert.deepEqual(await score(),before);
    await command('redo');assert.deepEqual(await score(),after);
    await field('volume').dblclick();assert.equal((await score()).tracks[0].volume,1);
    await field('volume').press('End');
    await field('pan').press('Home');
    await field('reverb').press('End');
    await field('sendB').press('End');
    await field('drive').press('End');
    await field('lowDB').press('Home');
    await field('midDB').press('ArrowUp');
    await field('highDB').press('End');
    await button('solo',0).tap();await button('mute',1).tap();
    const channels=await score(),track=channels.tracks[0];
    assert.deepEqual([track.volume,track.pan,track.reverb,track.sendB,track.drive,track.lowDB,track.midDB,track.highDB],
      [1.5,-1,1,1,1,-18,.1,18]);
    assert.ok(track.solo&&channels.tracks[1].mute);
    await button('fx',1).click();await page.waitForSelector('#fx-layer[open]');
    await page.keyboard.press('Escape');await page.waitForSelector('#fx-layer',{state:'hidden'});
    assert.deepEqual(await score(),channels);
    console.log('PASS live stereo and track meters, grouped drag undo/redo, cancellation, EQ, sends and FX entry');

    await pageOf('duck');
    const source=page.locator('select[data-source="1"]');
    assert.equal(await source.locator('option[value="1"]').count(),0);
    await source.selectOption('0');
    assert.equal((await score()).tracks[1].ducking,.4);
    await field('ducking',1).press('End');
    const routed=(await score()).tracks[1];
    assert.equal(routed.sidechain,0);assert.equal(routed.ducking,1);
    await source.selectOption('');
    const off=(await score()).tracks[1];
    assert.equal(off.sidechain,undefined);assert.ok(!off.ducking);
    await command('undo');
    await pageOf('rooms');
    await page.locator('select[data-room="0"]').selectOption('4');
    await field('mix',1).press('End');
    await field('predelay',1).press('Home');
    await button('room',1).click();
    const rooms=await score();
    assert.equal(rooms.halls[0].decay,.91);assert.equal(rooms.halls[1].mix,1);
    assert.equal(rooms.halls[1].predelay,0);assert.equal(rooms.halls[1].enabled,false);
    await button('rooms').click();assert.equal((await score()).halls,undefined);
    await button('rooms').click();assert.deepEqual((await score()).halls,rooms.halls);
    await shot('returns');
    await pageOf('master');
    await field('threshold').press('Home');
    await field('ratio').press('End');
    await field('ceiling').press('ArrowLeft');
    await field('midDB').press('End');
    await field('gainDB').press('ArrowDown');
    const processed=(await score()).master;
    assert.deepEqual([processed.threshold,processed.ratio,processed.ceiling,processed.midDB,processed.gainDB],
      [-80,40,-2.1,24,-.1]);
    await button('process').click();assert.equal((await score()).master,undefined);
    await button('process').click();assert.deepEqual((await score()).master,processed);
    await shot('master');
    console.log('PASS source exclusion and routing, two room returns, master processing and bypass');

    await pageOf('mix');
    await page.locator('[data-mx=expand]').tap();
    await page.waitForSelector('#workspace.mix-focus');
    await shot('expanded');
    await command('language');
    for(const [width,height] of [[320,667],[390,844],[844,390]]){
      await page.setViewportSize({width,height});
      for(const mode of ['mix','duck','rooms','master']){
        await pageOf(mode);
        // Exercise the widest negative dB readout with the platform font.
        if(mode==='master')await field('gainDB').press('Home');
        const issues=await page.evaluate(()=>{
          const nodes=document.querySelectorAll('.mx-head,.mx-strip,.mx-output,.mx-sheet,.mx-rack');
          return [...nodes].filter(el=>el.scrollWidth-el.clientWidth>1||
            (!el.classList.contains('mx-sheet')&&el.scrollHeight-el.clientHeight>2)).map(el=>[el.className,el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]);
        });
        assert.deepEqual(issues,[],width+' px '+mode);
        if(width===320)await shot('zh-'+mode);
      }
    }
    // Use real Chromium touch input. A native range may swallow pan-x, and
    // synthetic PointerEvents cannot exercise pointer capture or scroll snapping.
    if(browser.browserType().name()==='chromium'){
      await page.setViewportSize({width:320,height:667});
      await pageOf('mix');
      const cdp=await context.newCDPSession(page);
      const swipe=async (slider,dx,dy)=>{
        const box=await slider.boundingBox();
        const point=ratio=>({x:box.x+box.width/2+ratio*dx,y:box.y+box.height/2+ratio*dy});
        const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
        await touch('touchStart',[point(0)]);
        for(let j=1;j<=6;j++)await touch('touchMove',[point(j/6)]);
        await touch('touchEnd',[]);
      };
      const pan=field('pan'),high=field('highDB');
      const beforePan=Number(await pan.inputValue()),beforeEQ=await high.inputValue();
      await swipe(pan,1,-36);
      assert.ok(Number(await pan.inputValue())>beforePan);
      await swipe(high,-144,4);
      await page.waitForFunction(()=>document.querySelector('.mix-view').scrollLeft>80);
      assert.equal(await high.inputValue(),beforeEQ);
      await cdp.detach();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS expanded mixer in portrait and landscape, touch channel swipe without EQ drift');
  }finally{await context.close();}
};

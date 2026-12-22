// Run through checks/studio.cjs. No real MIDI permission or device is needed.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

module.exports=async function checkStage({browser,base,qa}) {
  const context=await browser.newContext({viewport:{width:1240,height:870},hasTouch:true,acceptDownloads:true});
  try{
    const page=await context.newPage(),errors=[];
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      const input=Object.assign(new EventTarget(),{id:'fixture',state:'connected'});
      const midi=Object.assign(new EventTarget(),{inputs:new Map([[input.id,input]])});
      window.permissionsRequested=0;
      Object.defineProperty(navigator,'requestMIDIAccess',{value:async opts=>{
        if(opts.sysex)throw Error('Unexpected system exclusive request');
        window.permissionsRequested++;
        return midi;
      }});
      window.sendTestMidi=data=>input.dispatchEvent(Object.assign(new Event('midimessage'),{data}));
      window.unplug=()=>{input.state='disconnected';midi.dispatchEvent(new Event('statechange'));};
    });
    const click=operation=>page.locator('[data-act="'+operation+'"]').first().click();
    const midi=bytes=>page.evaluate(b=>window.sendTestMidi(b),bytes);
    const save=async name=>{if(qa)await page.screenshot({path:path.join(qa,'stage-'+name+'.png'),animations:'disabled'});};
    const exportScore=async()=>{
      await click('export');
      const saved=page.waitForEvent('download');
      await click('out:web');
      return JSON.parse(fs.readFileSync(await (await saved).path()));
    };
    await page.goto(base+'?lang=en');
    await page.waitForSelector('body[data-audio=wasm] [data-state=ready]',{timeout:60000});
    await click('projects');await click('lesson:blank');await click('ok');
    await click('tab:stage');
    await page.waitForSelector('.manual');
    const first=await exportScore();
    assert.equal(await page.evaluate(()=>window.permissionsRequested),0);
    await click('midi');
    assert.equal(await page.evaluate(()=>window.permissionsRequested),1);
    await click('record');
    await page.waitForFunction(()=>document.body.classList.contains('recording')&&document.querySelector('#clock').textContent!=='01.1.1');
    await midi([0x90,60,73]);await midi([0xB0,64,127]);await midi([0x80,60,0]);
    assert.equal(await page.textContent('#stage-note'),'C4');
    await page.waitForTimeout(290);
    await midi([0xB0,64,0]);await midi([0x91,62,109]);await midi([0x91,62,0]);
    await page.locator('.manual [data-pitch="52"]').first().tap();
    await click('record');
    const take=await exportScore(),notes=take.tracks[0].notes;
    assert.deepEqual(notes.map(n=>n.pitch).sort((a,b)=>a-b),[52,60,62]);
    assert.equal(notes.find(n=>n.pitch===60).velocity,73);
    assert.equal(notes.find(n=>n.pitch===62).velocity,109);
    await click('undo');assert.deepEqual(await exportScore(),first);
    await click('redo');assert.deepEqual(await exportScore(),take);await click('undo');
    await midi([0x90,62,100]);await page.evaluate(()=>window.unplug());
    assert.equal(await page.textContent('#stage-note'),'—');await click('midi');
    await page.locator('.duo').click();
    assert.equal(await page.locator('.manual').count(),2);
    await page.locator('.pedal').click();
    await page.locator('.manual').first().locator('.ivory').first().tap();
    assert.notEqual(await page.textContent('#stage-note'),'—');
    await page.locator('.pedal').click();
    assert.equal(await page.textContent('#stage-note'),'—');
    await page.locator('.pedal').click();
    await page.locator('.manual').first().locator('.ivory').first().tap();
    await click('play');
    assert.equal(await page.textContent('#stage-note'),'—');
    await click('play');
    await page.locator('.pedal').click();
    await save('manuals');
    const key=await page.locator('.manual').first().locator('.ivory').first().boundingBox();
    await page.mouse.move(key.x+key.width*.5,key.y+key.height*.87);await page.mouse.down();
    await page.mouse.move(key.x+key.width*5,key.y+key.height*.8,{steps:4});
    await page.mouse.up();await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    assert.equal(await page.textContent('#stage-note'),'—');
    assert.deepEqual(await exportScore(),first);
    console.log('PASS physical manuals, sustain, slide, MIDI, focus loss, grouped record undo/redo');
    await page.selectOption('#voice','guitar');
    const beforeStrum=await exportScore();
    await click('record');
    await page.waitForFunction(()=>document.body.classList.contains('recording'));
    const body=await page.locator('#instrument-host canvas[role=application]').boundingBox();
    const x=body.x+.76*body.width;
    await page.mouse.move(x,body.y+.09*body.height);await page.mouse.down();
    await page.mouse.move(x,body.y+.91*body.height);
    await page.mouse.up();await click('record');
    const guitarTake=await exportScore();
    assert.deepEqual([...new Set(guitarTake.tracks[0].notes.map(n=>n.pitch))].sort((a,b)=>a-b),[40,45,50,55,59,64]);
    await click('undo');assert.deepEqual(await exportScore(),beforeStrum);
    await click('redo');assert.deepEqual(await exportScore(),guitarTake);
    await click('undo');
    console.log('PASS six open guitar strings in one sweep, exported and restored as a single take');
    await click('rewind');await click('timing');
    assert.equal(await page.locator('[data-act=timing]').getAttribute('aria-pressed'),'true');
    await click('record');
    await page.waitForFunction(()=>document.body.classList.contains('recording')&&document.querySelector('#clock').textContent!=='01.1.1');
    assert.ok(await page.locator('[data-act=timing]').isDisabled());
    await page.waitForTimeout(150);
    await page.locator('#instrument-host canvas[role=application]').evaluate(canvas=>{
      const box=canvas.getBoundingClientRect(),start=performance.now()-100;
      for(const [type,y,offset] of [['pointerdown',.09,0],['pointermove',.91,100],['pointerup',.91,100]]){
        const event=new PointerEvent(type,{pointerId:55,clientX:box.x+.76*box.width,clientY:box.y+y*box.height});
        Object.defineProperty(event,'timeStamp',{value:start+offset});
        canvas.dispatchEvent(event);
      }
    });
    await click('record');
    const free=await exportScore();
    const starts=free.tracks[0].notes.map(n=>n.start);
    assert.equal(new Set(starts).size,6);
    assert.ok(Math.abs((starts.at(-1)-starts[0])*60/free.bpm-.1)<.005);
    await click('export');await click('out:take');await click('close');
    assert.deepEqual(await exportScore(),free);
    await click('export');await click('out:take');
    const downloadTake=page.waitForEvent('download');await click('ok');
    const separate=JSON.parse(fs.readFileSync(await (await downloadTake).path()));
    assert.equal(separate.parts.length,1);
    assert.deepEqual(separate.parts[0].notes.map(n=>n.start),starts);
    await click('undo');await click('export');
    assert.equal(await page.locator('[data-act="out:take"]').count(),0);
    await click('close');await click('redo');await click('export');
    assert.equal(await page.locator('[data-act="out:take"]').count(),1);
    await click('close');await click('undo');await click('timing');
    console.log('PASS As played sweep spans 100 ms, one-track v3, cancellation and history');
    await click('add');await click('new:drums');
    await page.waitForSelector('#instrument-host[data-voice=drums] [data-midi]');
    await click('stage-zoom');
    await page.selectOption('#stage-track','0');
    await page.waitForSelector('#instrument-host[data-voice=guitar]');
    await page.selectOption('#stage-track','1');
    await page.waitForSelector('#instrument-host[data-voice=drums]');
    await click('stage-zoom');await click('undo');
    assert.deepEqual(await exportScore(),beforeStrum);
    await page.locator('#toast').waitFor({state:'hidden'});
    const voices=await page.locator('#voice option').evaluateAll(options=>options.map(o=>o.value));
    const sample=['guitar','guzheng','guqin','harp','erhu','drums','yangqin','kalimba','trumpet','flute','harmonica','accordion'];
    assert.equal(voices.length,40);
    for(const [width,height] of [[1240,870],[320,667]]){
      await page.setViewportSize({width,height});
      if(width===320)await click('language');
      for(const voice of voices){
        await page.selectOption('#voice',voice);
        await page.waitForSelector('#instrument-host[data-voice="'+voice+'"] > :first-child',{state:'attached'});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        const dimensions=await page.evaluate(()=>{
          const host=document.querySelector('#instrument-host');
          return [host.clientWidth,host.clientHeight,document.documentElement.scrollWidth,
            document.querySelector('#stage-hint').textContent.trim().length];
        });
        assert.ok(dimensions[0]>280&&dimensions[1]>=140&&dimensions[2]===width&&dimensions[3]>0,voice+' '+dimensions);
        if(sample.includes(voice))await save(voice+'-'+width);
        assert.deepEqual(errors,[],voice);
      }
    }
    await page.setViewportSize({width:667,height:300});
    await page.waitForSelector('.stage-focus');
    const bounds=await page.locator('#instrument-host').boundingBox();
    assert.ok(bounds.y+bounds.height<=300);
    await page.setViewportSize({width:844,height:390});
    await page.waitForSelector('.stage-focus');
    assert.equal(await page.locator('#arrange').isVisible(),false);
    assert.ok(await page.locator('[data-act=record]').first().isVisible());
    await click('stage-zoom');await page.setViewportSize({width:1170,height:825});
    await click('tab:keys');
    assert.equal(await page.locator('#instrument-host').count(),0);
    await page.waitForFunction(()=>document.querySelector('[data-state=ready]'));
    await context.setOffline(true);
    await page.goto(base+'?lang=zh&stage=1');
    await page.waitForSelector('#instrument-host');
    await page.selectOption('#voice','harp');
    await page.waitForSelector('#instrument-host[data-voice=harp]');
    await click('stage-zoom');await save('harp-offline');
    assert.deepEqual(errors,[]);
    console.log('PASS 40 stage surfaces, desktop, phone, landscape, zoom, offline restart');
  }finally{await context.close();}
};

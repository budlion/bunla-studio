// SPDX-License-Identifier: Apache-2.0
// Standalone automation editor. The host simulates transport callbacks and project history.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--mute-audio','--disable-audio-output']});
  try{
    const page=await browser.newPage({viewport:{width:1260,height:770},hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>{if(!errors.includes(e.message)){errors.push(e.message);console.error(e);}});
    page.setDefaultTimeout(4000);
    await page.route('https://lanes.invalid/**',route=>{
      const name=new URL(route.request().url()).pathname.slice(1);
      if(!name)return route.fulfill({contentType:'text/html',body:'<!doctype html><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="automation.css"><div id="host" style="position:fixed;inset:0"></div>'});
      if(!['style.css','automation.css','automation.js'].includes(name))return route.abort();
      return route.fulfill({path:path.resolve(__dirname,'../studio',name),contentType:name.endsWith('.css')?'text/css':'text/javascript'});
    });
    await page.goto('https://lanes.invalid/');
    await page.evaluate(async()=>{
      const {mountAutomation}=await import('/automation.js');
      window.start=(lang='en')=>{
        const before=[],after=[];
        window.events=[];window.curves={pan:[{beat:4,value:0,shape:'hold'}]};
        const open=()=>{
          window.editor?.destroy();
          window.editor=mountAutomation({
            host:document.querySelector('#host'),bars:16,beat:5,track:{name:'Cello · Canon in D',volume:.85,pan:0,reverb:.37,sendB:.2,curves},
            t:(en,zh)=>lang==='en'?en:zh,commit:c=>{
              events.push('edit');before.push(curves);after.length=0;window.curves=c;
            },
            close:()=>editor.destroy(),play:()=>editor.update(9,true),
            undo:()=>{after.push(curves);window.curves=before.pop();open();},
            redo:()=>{before.push(curves);window.curves=after.pop();open();},
            canUndo:()=>before.length>0,canRedo:()=>after.length>0
          });
        };
        open();
      };
      start();
    });
    const btn=k=>page.locator('[data-auto="'+k+'"]');
    const tap=k=>btn(k).click();
    const menu=(k,v)=>page.selectOption('[data-auto-select="'+k+'"]',v);
    const lane=k=>page.locator('[data-lane="'+k+'"]').click();
    const field=k=>page.locator('[data-auto-field="'+k+'"]');
    const edit=async(k,v)=>{await field(k).fill(String(v));await field(k).press('Enter');};
    const model=()=>page.evaluate(()=>window.curves);
    const count=()=>page.evaluate(()=>events.length);
    const canvas=page.locator('.autoplot canvas');
    const shot=async name=>{
      if(process.env.QA_DIR)await page.screenshot({path:path.join(process.env.QA_DIR,'automation-'+name+'.png'),animations:'disabled'});
    };
    const drag=async(x,y,u,v)=>{
      const r=await canvas.boundingBox();
      await page.mouse.move(r.x+r.width*x,r.y+r.height*y);
      await page.mouse.down();await page.mouse.move(r.x+r.width*u,r.y+r.height*v,{steps:15});await page.mouse.up();
    };
    await tap('snap');
    await drag(.2,.6,.28,.7);
    let points=(await model()).volume;
    assert.equal(points.length,1);assert.equal(await count(),1);
    assert.ok(Number.isInteger(points[0].beat*4));
    await edit('beat',8);await edit('value',.25);await tap('smooth');
    points=(await model()).volume;
    assert.deepEqual(points,[{beat:8,value:.25,shape:'smooth'}]);
    await drag(.51,.32,.53,.27);await tap('hold');
    await edit('beat',32);await edit('value',1.1);
    await drag(.81,.35,.79,.52);await tap('linear');
    assert.equal((await model()).volume.length,3);
    await shot('curve');
    const last=(await model()).volume.at(-1);
    await edit('beat',32);
    assert.deepEqual((await model()).volume.at(-1),last);
    const rec=await canvas.boundingBox();
    const px=(61+last.beat*(rec.width-80)/64)/rec.width,py=(rec.height-23-last.value*(rec.height-55)/1.5)/rec.height;
    await drag(px,py,.21,.54);
    assert.equal((await model()).volume.length,3);
    assert.ok((await model()).volume[2].beat>32);
    await tap('prev');await tap('remove');
    assert.equal((await model()).volume.length,2);
    await tap('undo');assert.equal((await model()).volume.length,3);
    await tap('redo');assert.equal((await model()).volume.length,2);
    console.log('PASS sixteenth-note snap, typed beat and value, smooth/hold/linear, selection, remove and history');

    await tap('draw');
    const before=await count();
    await drag(.15,.35,.85,.65);
    assert.equal(await count(),before+1);
    points=(await model()).volume;
    assert.ok(points.length>10);
    assert.ok(points.every((p,i)=>!i||p.beat>points[i-1].beat));
    const r=await canvas.boundingBox();
    await page.mouse.move(r.x+65,r.y+80);await page.mouse.down();
    await page.mouse.move(r.x+175,r.y+100);await page.keyboard.press('Escape');await page.mouse.up();
    assert.deepEqual((await model()).volume,points);
    await tap('draw');
    await tap('clear');await tap('cancel');assert.deepEqual((await model()).volume,points);
    await tap('clear');await tap('confirm');assert.equal((await model()).volume,undefined);
    assert.equal((await model()).pan[0].shape,'hold');
    console.log('PASS one history entry per drawn stroke, Escape rollback, confirmation and lane isolation');

    await lane('sendA');assert.equal(await field('value').inputValue(),'0.37');
    await menu('preset','rise');await page.evaluate(()=>editor.update(16,true));
    assert.equal(Number(await field('value').inputValue()),0);
    await tap('add');assert.equal(Number(await field('value').inputValue()),.15625);
    for(const [k,lo,hi] of [['volume',0,.85],['pan',-1,1],['sendB',0,1],['pitch',-24,24],['expression',0,1],['sustain',0,1]]){
      await lane(k);await menu('preset','fall');
      const arr=(await model())[k];
      assert.deepEqual(arr.map(p=>p.value),[hi,lo]);
    }
    await lane('pitch');await menu('zoom','2');await menu('preset','flat');
    const pitch=(await model()).pitch;
    assert.equal(pitch.length,6);assert.deepEqual(pitch.slice(2,4).map(p=>p.value),[0,0]);
    assert.equal(pitch[0].value,24);assert.equal(pitch.at(-1).value,-24);
    await tap('right');await tap('left');
    await page.evaluate(()=>editor.update(0,false));
    await tap('play');assert.equal(await btn('play').getAttribute('aria-label'),'Stop');
    assert.equal(await page.locator('.autoplayhead').isVisible(),true);
    await shot('zoom');
    console.log('PASS all seven native ranges, curve interpolation, visible-range guard points and playhead');

    for(const [width,height] of [[320,667],[390,844],[560,700],[680,740],[844,390],[980,700],[1060,700],[1280,720]]){
      await page.setViewportSize({width,height});
      await page.evaluate(lang=>start(lang),width===390?'zh':'en');
      await page.waitForTimeout(80);
      const box=await canvas.boundingBox();
      assert.ok(box.height>140&&box.width>288);
      if(width===320||width===390){
        await menu('channel','sustain');
        await page.touchscreen.tap(box.x+box.width*.7,box.y+box.height*.4);
        assert.equal((await model()).sustain[0].shape,'hold');
        await menu('shape','linear');assert.equal((await model()).sustain[0].shape,'linear');
      }else await menu('preset','rise');
      await shot(width);
      const overflow=await page.locator('.autoedit').evaluate(el=>[el,...el.children].filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>[n.className,n.scrollWidth,n.clientWidth]));
      const fields=await page.locator('.autofoot label').evaluateAll(labels=>labels.map(el=>el.getBoundingClientRect().right-el.querySelector('input').getBoundingClientRect().right));
      assert.ok(fields.every(gap=>gap>=-1),width+'px input outside its label');
      assert.deepEqual(overflow,[],width+'px layout overflow '+JSON.stringify(overflow));
    }
    await tap('back');assert.equal(await canvas.count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS English and Chinese controls, touch gestures, compact layouts and teardown');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

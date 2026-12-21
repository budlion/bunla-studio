// Exercise the local module with a private browser profile and no network.
const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const dir=path.resolve(__dirname,'../studio'),out=process.env.QA_DIR;
const voices=['drums','timpani','vibraphone','marimba','kalimba','yangqin'];
const origin='https://percussion.invalid/';

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--mute-audio','--disable-audio-output']});
  try{
    const page=await browser.newPage({hasTouch:true,viewport:{width:1650,height:700},reducedMotion:'no-preference'});
    page.setDefaultTimeout(7500);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const html='<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="style.css">'+
      '<div id="host" style="position:relative;overflow:hidden"></div><script type="module">'+
      'import {mount} from "./stage-drums.js";import {instruments} from "./engine/instruments.js";'+
      'import {noteName} from "./ui.js";import {DRUMS} from "./score.js";'+
      'const host=document.getElementById("host");window.drums=DRUMS;window.events=[];'+
      'window.show=({voice,w,h,zh,octave})=>{window.stage?.destroy();window.events=[];'+
      'host.style.width=w+"px";host.style.height=h+"px";const [,lo,hi]=instruments[voice];'+
      'window.stage=mount({host,voice,octave:octave??(voice==="timpani"?3:4),lo,hi,noteName,'+
      't:(en,cn)=>zh?cn:en,hit:(p,v,d)=>events.push({p,v,d})});return {lo,hi,hint:stage.hint}};</script>';
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url===origin)return route.fulfill({contentType:'text/html',body:html});
      if(!url.startsWith(origin))return route.abort();
      const file=path.resolve(dir,url.slice(origin.length));
      if(!file.startsWith(dir+path.sep)||!fs.existsSync(file))return route.abort();
      return route.fulfill({path:file,contentType:file.endsWith('.css')?'text/css':'text/javascript'});
    });
    await page.goto(origin);
    await page.waitForFunction(()=>typeof window.show==='function');
    if(out)fs.mkdirSync(out,{recursive:true});
    const show=(voice,w,h,zh=false,octave)=>page.evaluate(args=>show(args),{voice,w,h,zh,octave});
    const save=async name=>{if(out)await page.locator('#host').screenshot({path:path.join(out,name+'.png')});};
    const zones=()=>page.locator('[data-midi]').evaluateAll(keys=>keys.map(el=>{
      const r=el.getBoundingClientRect();
      return {p:+el.dataset.midi,x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height,title:el.getAttribute('aria-label')};
    }));
    for(const [w,h] of [[1024,300],[290,140],[390,615],[1650,140],[1280,560]]){
      const zh=w<500;
      for(const voice of voices){
        const {lo,hi,hint}=await show(voice,w,h,zh);
        const buttons=await zones();
        assert.ok(buttons.length>=4&&hint);
        const pitches=[...new Set(buttons.map(z=>z.p))].sort((a,b)=>a-b);
        if(voice==='drums')assert.deepEqual(pitches,await page.evaluate(()=>[...drums].sort((a,b)=>a-b)));
        else assert(pitches.every(p=>p>=lo&&p<=hi));
        for(const z of buttons){
          assert.ok(z.x>=0&&z.x<w&&z.y>=0&&z.y<h&&z.title,voice+' outside its host '+JSON.stringify(z));
        }
        await save(voice+'-'+w);
        const missed=await page.evaluate(keys=>{
          const target=document.querySelector('#host > div');
          return keys.filter(({p,x,y})=>{
            const before=events.length;
            for(const type of ['pointerdown','pointerup'])target.dispatchEvent(new PointerEvent(type,
              {bubbles:true,pointerId:21,button:0,pointerType:'pen',clientX:x,clientY:y,pressure:.63}));
            return events.length!==before+1||events.at(-1).p!==p;
          });
        },buttons);
        assert.deepEqual(missed,[],voice+' '+w+' missed targets '+JSON.stringify(missed));
      }
      console.log('PASS',w,h,'all percussion surfaces and pitch targets');
    }
    for(const [voice,octave] of voices.flatMap(v=>[[v,1],[v,8]])){
      const {lo,hi}=await show(voice,1070,235,false,octave);
      const all=await zones();
      if(voice!=='drums')assert.ok(all.every(z=>z.p>=lo&&z.p<=hi));
      assert.ok(all.every(z=>z.x-z.w/2>=0&&z.x+z.w/2<=1070&&z.y-z.h/2>=0&&z.y+z.h/2<=235));
    }
    console.log('PASS extreme octave windows preserve playable ranges');
    await show('drums',920,410);
    const kit=await zones(),touch=await page.context().newCDPSession(page);
    const note=p=>kit.find(z=>z.p===p);
    const pair=[36,38].map((p,id)=>({id,x:note(p).x,y:note(p).y}));
    const send=(type,touchPoints)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',pair);
    await send('touchCancel',[]);
    assert.deepEqual(await page.evaluate(()=>events.map(e=>e.p).sort()),[36,38]);
    await page.locator('[data-midi="51"]').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    assert.deepEqual(await page.evaluate(()=>events.slice(-2).map(e=>e.p)),[51,51]);
    await page.evaluate(()=>stage.sync(new Set([49,51])));
    await save('cymbals-active');
    const {x,y,w}=note(38);
    await page.mouse.move(x,y);await page.mouse.down();
    await page.waitForTimeout(83);
    await page.mouse.move(x+w*.49,y);await page.mouse.up();
    const roll=await page.evaluate(()=>events.slice(-2));
    assert.deepEqual(roll.map(e=>e.p),[38,38]);assert.notEqual(roll[0].v,roll[1].v);
    await page.mouse.down();
    const before=await page.evaluate(()=>{window.dispatchEvent(new Event('blur'));return events.length;});
    await page.mouse.move(note(41).x,note(41).y);await page.mouse.up();
    assert.equal(await page.evaluate(()=>events.length),before);
    await show('timpani',800,320);
    const first=(await zones())[0].p;
    await page.locator('[data-pedal="0/1"]').tap();
    assert.equal((await zones())[0].p,first+1);
    assert.equal(await page.evaluate(()=>events.length),0);
    await page.locator('[data-midi]').first().tap();
    assert.equal(await page.evaluate(()=>events[0].p),first+1);
    await show('kalimba',780,370);
    const tines=await zones(),left=tines[0],right=tines.at(-1);
    const strumY=Math.min(...tines.map(k=>k.y));
    await page.mouse.move(left.x,strumY);await page.mouse.down();
    await page.mouse.move(right.x,strumY);await page.mouse.up();
    assert.deepEqual(await page.evaluate(()=>events.map(e=>e.p)),tines.map(k=>k.p));
    console.log('PASS concurrent touch, cancellation, keyboard, roll velocity, pedal tuning and swept tines');
    await show('yangqin',955,342);
    const c=(await zones())[12];
    await page.mouse.move(c.x,c.y);await page.mouse.down();
    await save('yangqin-hit');
    await page.evaluate(()=>stage.destroy());
    await page.mouse.move(40,40);await page.mouse.up();
    assert.equal(await page.evaluate(()=>events.length),1);
    await page.emulateMedia({reducedMotion:'reduce'});
    await show('yangqin',735,315,true);
    const struck=(await zones())[0];
    await page.touchscreen.tap(struck.x,struck.y);
    assert.equal(await page.evaluate(()=>events.length),1);
    await page.evaluate(()=>stage.sync(new Set([events[0].p])));
    await page.waitForTimeout(250);
    const snapshot=await page.locator('#host').screenshot();
    await page.waitForTimeout(85);
    assert.ok(snapshot.equals(await page.locator('#host').screenshot()),'reduced motion stops animation');
    await page.evaluate(()=>stage.sync(new Set()));
    await page.waitForTimeout(80);
    assert.ok(!snapshot.equals(await page.locator('#host').screenshot()),'sync removes the pitch highlight');
    await page.evaluate(()=>{document.querySelector('#host').style.width='308px';});
    await page.waitForFunction(()=>document.querySelector('#host canvas').width===308);
    await page.evaluate(()=>stage.destroy());
    assert.equal(await page.locator('#host > *').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS Chinese, reduced motion, external pitch feedback, resize and teardown');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

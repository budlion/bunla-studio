// SPDX-License-Identifier: Apache-2.0
// Run with node checks/stage-strings.cjs. No live server, audio device or network required.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const studio=join(__dirname,'..','studio');
const guitar=[64,59,55,50,45,40],bass=[43,38,33,28],cello=[57,50,43,36];
const scale=(low,n,steps)=>Array.from({length:n},(_,i)=>low+12*Math.floor(i/steps.length)+steps[i%steps.length]);
const tuning={
  guitar,nylon:guitar,overdrive:guitar,distortion:guitar,bass,pipa:[57,52,50,45],
  violin:[76,69,62,55],viola:[69,62,55,48],cello,strings:cello,contrabass:bass,erhu:[69,62],
  guqin:[36,38,41,43,45,48,50],guzheng:scale(38,21,[0,2,4,7,9]),harp:scale(24,47,[0,2,4,5,7,9,11])
};

(async()=>{
  const {instruments}=await import(pathToFileURL(join(studio,'engine/instruments.js')));
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--mute-audio','--disable-audio-output']});
  try{
    const page=await browser.newPage({viewport:{width:1650,height:750},hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('https://stage.invalid/**',route=>{
      if(route.request().url().endsWith('stage-strings.js')){
        return route.fulfill({contentType:'text/javascript',body:readFileSync(join(studio,'stage-strings.js'),'utf8')});
      }
      return route.fulfill({contentType:'text/html',body:'<style>body{margin:0}div{position:relative;overflow:hidden}</style><div></div>'});
    });
    await page.goto('https://stage.invalid/');
    await page.evaluate(async instruments=>{
      const {mount}=await import('/stage-strings.js');
      const host=document.querySelector('div');
      window.log=[];
      window.init=(voice,w,h,lang)=>{
        window.surface?.destroy();window.log=[];
        const [,lo,hi]=instruments[voice];
        const t=(en,zh)=>lang==='en'?en:zh;
        const noteName=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
        const down=(id,n,v)=>log.push(['down',n,v,id]),up=id=>log.push(['up',id]),hit=(n,v,d)=>log.push(['hit',n,v,d]);
        host.style.width=w+'px';host.style.height=h+'px';
        window.surface=mount({host,voice,lo,hi,octave:hi<=67?3:lo>=55?5:4,t,noteName,down,up,hit});
        return surface.hint;
      };
    },instruments);
    const init=(v,w=950,h=320,l='en')=>page.evaluate(args=>window.init(...args),[v,w,h,l]);
    const events=()=>page.evaluate(()=>log.splice(0));
    const played=events=>events.filter(([op])=>op!=='up').map(([,n])=>n);
    const canvas=page.getByRole('application');
    const menu=page.locator('select');
    const drag=async(x,y,u,v)=>{
      await page.mouse.move(x,y);await page.mouse.down();
      await page.mouse.move(u,v,{steps:1});await page.mouse.up();
      return events();
    };
    const open=v=>v==='harp'?drag(95,115,890,115):drag(698,10,698,307);
    for(const [voice,notes] of Object.entries(tuning)){
      const hint=await init(voice);
      assert.match(hint,/[A-Za-z]/);
      const e=await open(voice);
      assert.deepEqual(played(e),notes,voice+' fast sweep');
      for(const [op,,velocity] of e)if(op!=='up')assert.ok(velocity>0&&velocity<=1.3);
      assert.equal(e.filter(([op])=>op==='down').length,e.filter(([op])=>op==='up').length);
      assert.match(await init(voice,290,140,'zh'),/[\u3400-\u9fff]/);
      assert.match(await canvas.getAttribute('aria-description'),/方向键/);
      if(voice!=='guqin'){
        assert.match(await menu.getAttribute('aria-label'),/[\u3400-\u9fff]/);
        const i=await menu.locator('option').count()-1;
        assert.ok(i>=1);
        await menu.selectOption({index:i});
        assert.equal(await menu.evaluate(el=>el.selectedIndex),i,voice+' final page');
        await page.mouse.click(180,16);
        const [,lo,hi]=instruments[voice],ns=played(await events());
        assert.ok(ns.length===1&&ns[0]>=lo&&ns[0]<=hi,voice+' range');
      }
    }
    console.log('PASS all 15 tunings, single-event fast sweeps, ranges and localized controls');

    await init('harp',290,140);
    await menu.selectOption({index:1});
    assert.deepEqual(played(await drag(30,49,269,49)),tuning.harp.slice(0,8));
    await menu.selectOption({index:2});
    assert.deepEqual(played(await drag(30,49,269,49)),tuning.harp.slice(7,15));
    await menu.selectOption({index:0});
    assert.deepEqual(played(await drag(269,49,30,49)),[...tuning.harp].reverse());
    await init('guqin');
    for(const x of [258,321,458,750])await page.touchscreen.tap(x,65);
    assert.deepEqual(played(await events()),[41,43,48,36]);
    await init('violin');
    const bow=await drag(15,97,91,97);
    assert.deepEqual(played(bow),[76,77]);assert.deepEqual(bow.map(e=>e[0]),['down','up','down','up']);
    await init('guitar',350,650);
    assert.deepEqual(played(await drag(336,475,15,475)),guitar);
    await init('guitar');
    await canvas.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    assert.deepEqual(played(await events()),[65]);
    console.log('PASS harp reverse glissando, 8-wire zoom, guqin hui, violin legato, portrait and arrow controls');

    // A finger frets the B string. A second touch strums all six without releasing the first.
    await init('guitar');
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    const stop={x:88,y:100,id:1},pick={x:740,y:48,id:2};
    await touch('touchStart',[stop]);
    await touch('touchStart',[stop,pick]);
    await touch('touchMove',[stop,{...pick,y:283}]);
    await touch('touchEnd',[]);
    const chord=await events();
    assert.deepEqual(played(chord),[60,64,60,55,50,45,40]);
    assert.equal(chord.at(-1)[1],chord[0][3]);
    await touch('touchStart',[stop]);
    await touch('touchCancel',[]);
    assert.deepEqual((await events()).map(e=>e[0]),['down','up']);
    for(const action of ['blur','lostpointercapture','resize','destroy']){
      await init('cello');
      await page.mouse.move(108,135);await page.mouse.down();
      await page.evaluate(action=>{
        const layer=document.querySelector('canvas[role=application]');
        if(action==='blur')window.dispatchEvent(new Event('blur'));
        if(action==='lostpointercapture')layer.dispatchEvent(new PointerEvent(action,{pointerId:1}));
        if(action==='resize')layer.parentElement.style.width='595px';
        if(action==='destroy')surface.destroy();
      },action);
      if(action==='resize')await page.waitForFunction(()=>document.querySelector('canvas').width===595);
      const e=await events();
      assert.deepEqual(e.map(k=>k[0]),['down','up'],action);assert.equal(e[0][3],e[1][1]);
      await page.mouse.up();
      assert.deepEqual(await events(),[]);
    }
    assert.equal(await page.locator('div > *').count(),0);
    console.log('PASS simultaneous stop and strum, cancel, blur, lost capture, resize and destruction');

    const pixels=()=>page.evaluate(async()=>{
      await new Promise(requestAnimationFrame);
      const data=document.querySelector('canvas[role=application]').getContext('2d').getImageData(0,0,950,320).data;
      let hash=0;
      for(let i=3;i<data.length;i+=4)hash=(Math.imul(hash,31)+data[i])|0;
      return {hash,area:data.reduce((sum,v,i)=>i%4===3?sum+v:sum,0)};
    });
    const sync=notes=>page.evaluate(notes=>surface.sync(new Set(notes)),notes);
    await init('harp');
    const resting=await pixels();
    await sync([60,64,67]);const attack=await pixels();
    assert.ok(attack.area>1.03*resting.area);
    await page.waitForTimeout(55);
    assert.notEqual((await pixels()).hash,attack.hash);
    await sync([]);await page.waitForTimeout(1370);
    const decay=await pixels();
    // Chrome can change antialiasing backend after repeated canvas readbacks.
    assert.ok(Math.abs(decay.area-resting.area)<resting.area*.01);
    assert.deepEqual(await pixels(),decay);
    await page.emulateMedia({reducedMotion:'reduce'});
    await init('erhu');
    await sync([62]);const quiet=await pixels();
    await page.waitForTimeout(90);
    assert.deepEqual(await pixels(),quiet);
    assert.deepEqual(await events(),[]);
    assert.deepEqual(errors,[]);
    console.log('PASS transport highlighting, modal motion and decay, reduced motion and no audio feedback');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

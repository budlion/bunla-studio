// Browser fixture for the instrument surfaces, isolated from audio hardware.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const assets=path.resolve(__dirname,'..','studio');
const voices='flute oboe clarinet bassoon sax xiao suona sheng trumpet horn trombone tuba harmonica accordion'.split(' ');
const qa=process.env.WIND_SCREENSHOTS;
const html=`<!doctype html><html><head><meta charset=utf-8>
  <link rel="stylesheet" href="./style.css">
  <style>#host{position:relative;overflow:hidden;background:#262346}</style></head>
  <body><div id="host"></div><script type="module">
  import {mount} from "./stage-winds.js";
  import {instruments} from "./engine/instruments.js";
  import {noteName} from "./ui.js";
  const host=document.querySelector('#host'),live=new Map(),calls=[];
  let widget;
  const up=k=>{
    if(!live.has(k))throw Error('duplicate release '+k);
    calls.push(['up',live.get(k)]);live.delete(k);widget.sync(new Set(live.values()));
  };
  window.stageQA={live,calls,host,
    destroy(){widget.destroy();},
    reset(){widget.reset();},
    update(pitches){widget.sync(new Set(pitches));},
    show(voice,w,h,locale='en',octave){
      widget?.destroy();
      if(live.size)throw Error('held key after unmount');
      calls.length=0;host.style.width=w+'px';host.style.height=h+'px';
      const [,lo,hi]=instruments[voice];
      const check=p=>{if(!Number.isInteger(p)||p<lo||p>hi)throw Error(voice+' invalid note '+p)};
      widget=mount({host,voice,octave:octave??(hi<=67?3:lo>=55?5:4),lo,hi,
        t:(en,zh)=>locale==='zh'?zh:en,noteName,
        down:(id,pitch,vel)=>{check(pitch);if(live.has(id))throw Error('stale id');
          live.set(id,pitch);calls.push(['down',pitch,vel]);widget.sync(new Set(live.values()));},
        up,hit:(pitch)=>{check(pitch);calls.push(['hit',pitch]);}});
    }
  };
  </script></body></html>`;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--mute-audio','--disable-audio-output']});
  try{
    const p=await browser.newPage({viewport:{width:1700,height:850},hasTouch:true});
    const issues=[];
    p.on('pageerror',e=>issues.push(e.message));
    p.on('console',msg=>{if(msg.type()==='error')issues.push(msg.text());});
    await p.route('**/*',r=>{
      const url=new URL(r.request().url());
      if(url.origin!=='https://wind.test')return r.abort();
      if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:html});
      const file=path.resolve(assets,url.pathname.slice(1));
      return file.startsWith(assets+path.sep)&&fs.existsSync(file)
        ?r.fulfill({path:file,contentType:file.endsWith('.css')?'text/css':'text/javascript'})
        :r.fulfill({status:404,body:''});
    });
    p.setDefaultTimeout(5000);
    await p.goto('https://wind.test/');
    assert.deepEqual(issues,[]);
    await p.waitForFunction(()=>!!window.stageQA);
    const show=(...args)=>p.evaluate(args=>stageQA.show(...args),args);
    const zone=id=>p.locator('[data-w-zone="'+id+'"]');
    const point=async name=>{const r=await zone(name).boundingBox();return [r.x+r.width/2,r.y+r.height/2];};
    const notes=()=>p.evaluate(()=>[...stageQA.live.values()]);
    const shot=async(name)=>{if(qa)await p.locator('#host').screenshot({path:path.join(qa,name+'.png'),animations:'disabled'});};
    for(const voice of voices){
      for(const [w,h] of [[940,248],[290,140],[320,620],[1650,140]]){
        await show(voice,w,h,w===290?'zh':'en');
        const size=await p.evaluate(()=>{
          const rect=stageQA.host.getBoundingClientRect(),svg=document.querySelector('.winds-body svg').getBoundingClientRect();
          return [stageQA.host.scrollWidth-rect.width,stageQA.host.scrollHeight-rect.height,
            svg.left>=rect.left-1&&svg.top>=rect.top-1&&svg.right<=rect.right+1&&svg.bottom<=rect.bottom+1];
        });
        assert.deepEqual(size,[0,0,true],voice+' '+w+' geometry '+size);
        if(w===290||w===940)await shot(voice+'-'+w);
        if(w===320&&['trumpet','flute','harmonica','accordion'].includes(voice))await shot(voice+'-'+w);
        const target=voice==='accordion'?'key2':voice==='harmonica'?'draw3':voice==='sheng'?'pipe2':
          ['trumpet','horn','trombone','tuba'].includes(voice)?'pos2':'hole2';
        await p.touchscreen.tap(...await point(target));
        assert.equal((await notes()).length,0);
        const calls=await p.evaluate(()=>stageQA.calls);
        assert.equal(calls[0]?.[0],'down',voice+' '+w+' tap');
        assert.equal(calls.at(-1)?.[0],'up',voice+' '+w+' release');
      }
    }
    console.log('PASS 14 voices × 4 sizes, touch, concert-pitch bounds and release');

    const press=async key=>{await p.mouse.move(...await point(key));await p.mouse.down();};
    const swipe=async key=>p.mouse.move(...await point(key),{steps:6});
    const level=v=>p.locator('.winds-controls input').evaluate((el,v)=>{
      el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));
    },v);
    await show('flute',850,240);
    await level(24);await press('hole7');assert.deepEqual(await notes(),[60]);
    await swipe('hole0');assert.deepEqual(await notes(),[72]);
    await p.mouse.up();assert.deepEqual(await notes(),[]);
    await level(100);await press('air');assert.deepEqual(await notes(),[72]);
    await p.mouse.up();
    const attacks=await p.evaluate(()=>stageQA.calls.filter(([type])=>type==='down').map(([,p,v])=>v));
    assert.ok(attacks.at(-1)>attacks[0]*2);
    await zone('hole2').focus();await p.keyboard.down('Space');assert.deepEqual(await notes(),[69]);
    await p.keyboard.up('Space');assert.deepEqual(await notes(),[]);
    await p.evaluate(()=>stageQA.update([64]));
    assert.equal(await zone('hole5').getAttribute('aria-pressed'),'true');
    await p.evaluate(()=>stageQA.update([]));
    assert.equal(await zone('hole5').getAttribute('aria-pressed'),'false');
    console.log('PASS woodwind slide, breath, keyboard, external highlights');

    await show('harmonica',830,230);
    await press('blow0');assert.deepEqual(await notes(),[55]);
    await swipe('draw0');assert.deepEqual(await notes(),[57]);
    await swipe('draw9');assert.deepEqual(await notes(),[90]);await p.mouse.up();
    await show('trombone',820,248);
    const base=Number(await p.locator('.winds-controls select').inputValue());
    await press('pos0');assert.deepEqual(await notes(),[base]);
    await swipe('pos6');assert.deepEqual(await notes(),[base-6]);
    await p.mouse.up();
    await p.locator('.winds-controls select').selectOption('58');
    const slide=p.locator('[data-w-slide="pos0"]');
    const b=await slide.boundingBox();
    await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.mouse.down();
    assert.deepEqual(await notes(),[58]);
    await p.mouse.move(b.x+b.width*6.5,b.y+b.height/2);assert.deepEqual(await notes(),[52]);
    await p.mouse.up();
    console.log('PASS Richter tuning, seven slide positions and open-pitch changes');

    const touch=await p.context().newCDPSession(p);
    const finger=async(key,id)=>{const [x,y]=await point(key);return {x,y,id};};
    const send=(type,...touchPoints)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints});
    await show('trumpet',980,250);
    await p.locator('.winds-controls select').selectOption('65');
    const v1=await finger('valve0',1),v2=await finger('valve1',2);
    await send('touchStart',v1);assert.deepEqual(await notes(),[63]);
    await send('touchStart',v1,v2);assert.deepEqual(await notes(),[62]);
    await send('touchEnd');assert.deepEqual(await notes(),[]);
    await show('sheng',610,220);
    await send('touchStart',await finger('pipe0',1),await finger('pipe2',2));
    assert.deepEqual((await notes()).sort(),[48,52]);
    await send('touchCancel');assert.deepEqual(await notes(),[]);
    await show('accordion',860,350);
    await press('bass11');assert.deepEqual(await notes(),[60,64,67]);await p.mouse.up();
    await press('pull');const [x,y]=await point('pull');
    await p.mouse.move(x-70,y);await p.mouse.up();
    assert.ok(Number(await p.locator('.winds-controls input').inputValue())<60);
    await press('sharp0');assert.deepEqual(await notes(),[49]);await p.mouse.up();
    console.log('PASS multi-touch pistons and pipes, bass chord, bellows and accidentals');

    for(const reason of ['pointercancel','lostpointercapture','blur','reset','destroy']){
      await show('xiao',490,220);
      await p.evaluate(()=>stageQA.host.addEventListener('pointerdown',e=>stageQA.id=e.pointerId,{once:true}));
      await press('hole3');assert.equal((await notes()).length,1);
      await p.evaluate(reason=>{
        if(reason==='destroy')stageQA.destroy();
        else if(reason==='reset')stageQA.reset();
        else if(reason==='blur')window.dispatchEvent(new Event('blur'));
        else stageQA.host.querySelector('.wind-stage').dispatchEvent(new PointerEvent(reason,{pointerId:stageQA.id}));
      },reason);
      assert.deepEqual(await notes(),[],reason);
      await p.mouse.up();
    }
    await p.emulateMedia({reducedMotion:'reduce'});
    await show('trombone',710,210);
    assert.equal(await p.locator('.w-slide').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    assert.equal(await p.locator('#host [data-act],#host [data-key]').count(),0);
    console.log('PASS pointer cancellation, capture loss, blur, reset, disposal and reduced motion');
    assert.deepEqual(issues,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

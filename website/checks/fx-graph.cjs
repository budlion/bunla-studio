// SPDX-License-Identifier: Apache-2.0
// Run with node checks/fx-graph.cjs. Private local fixture, no sound or network.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const studio=path.resolve(__dirname,'../studio');

async function contracts(){
  const {FX_KINDS,blankRig,normalizeRig,rigEdges,rigOrder,rigPreset,patchRig,addPedal,movePedal,removePedal,RIG_PRESETS}
    =await import(pathToFileURL(path.join(studio,'fx-rig.js')));
  const base=blankRig();
  assert.equal(FX_KINDS.length,13);
  assert.equal(Object.keys(RIG_PRESETS).length,10);
  assert.deepEqual(rigEdges(base),[{from:'in',to:'out',gainDB:0,mute:false}]);
  assert.deepEqual(rigEdges({...base,links:[]}),[]);
  for(const key in RIG_PRESETS){
    const rig=rigPreset(key);
    assert.deepEqual(normalizeRig(JSON.parse(JSON.stringify(rig))),rig);
    assert.equal(rigOrder(rig).length,rig.pedals.length+2);
  }
  const r=rigPreset('parallel'),[a,b]=r.pedals;
  const direct={from:'in',to:'out'};
  for(const bad of [null,{},'rig',[],{...base,source:'other'},{...base,output:NaN},{...base,output:2},
    {...base,bypass:1},{...base,pedals:[a,{...a,id:a.id.toLowerCase()}]},
    {...base,positions:{in:{x:0,y:100001}}},{...base,positions:{bogus:{x:0,y:1}}},
    {...base,links:[direct,direct]},{...base,links:[{...direct,mute:'yes'}]},{...base,links:[{...direct,gainDB:-61}]},
    {...base,links:[{...direct,gainDB:13}]},{...base,links:[{from:'out',to:'in'}]},
    {...base,pedals:[a,b],links:[{from:a.id,to:b.id},{from:b.id,to:a.id,mute:true}]},
    {...base,links:[{from:a.id,to:'out'}]},{...base,pedals:[{...a,id:'id'}]},
    {...base,pedals:[{...a,kind:'vocoder'}]},{...base,pedals:[{...a,values:[0,0,1.1]}]},
    {...base,pedals:[{...a,values:[0,0]}]},{...base,pedals:[{...a,on:'true'}]}])
    assert.throws(()=>normalizeRig(bad));
  assert.throws(()=>patchRig(r,b.id,a.id));
  const twelve=FX_KINDS.slice(0,12).reduce(addPedal,base);
  assert.throws(()=>addPedal(twelve,'eq'));
  assert.equal(rigEdges(addPedal(r,'reverb')).length,8);
  assert.deepEqual(movePedal(movePedal(r,a.id,1),a.id,-1),r);
  const edited=structuredClone(r);
  edited.links[0].gainDB=-4;edited.links[1].gainDB=-12;edited.links[1].mute=true;
  const removed=removePedal(edited,a.id);
  assert.deepEqual(removed.links.find(w=>w.to===b.id),{from:'in',to:b.id,gainDB:-16,mute:true});
  assert.equal(r.pedals.length,5);
  console.log('PASS native graph shape, 13 pedals, presets, cable gain, validation and cycle checks');
}

(async()=>{
  await contracts();
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--mute-audio','--disable-audio-output']});
  try{
    const page=await browser.newPage({viewport:{width:1320,height:810},hasTouch:true});
    page.setDefaultTimeout(4500);
    const errors=[];
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
    page.on('pageerror',e=>{errors.push(e.message);console.error(e);});
    await page.route('https://fx.invalid/**',route=>{
      const name=new URL(route.request().url()).pathname.slice(1);
      if(name==='')return route.fulfill({contentType:'text/html',body:'<!doctype html><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="fx-graph.css"><div id="host" style="position:fixed;inset:0"></div>'});
      if(!['style.css','fx-graph.css','fx-rig.js','fx-graph.js'].includes(name))return route.abort();
      return route.fulfill({path:path.join(studio,name),contentType:name.endsWith('.css')?'text/css':'text/javascript'});
    });
    await page.goto('https://fx.invalid/');
    await page.evaluate(async()=>{
      const {mountGraph}=await import('/fx-graph.js');
      const {blankRig,rigPreset}=await import('/fx-rig.js');
      let component;
      window.start=(preset='',locale='en',voice='guitar')=>{
        window.rig=preset?rigPreset(preset):blankRig();
        window.events=[];const before=[],after=[];
        function open(){
          component?.destroy();
          component=mountGraph({host:document.querySelector('#host'),rig,voice,t:(en,zh)=>locale==='en'?en:zh,
            commit:next=>{events.push('commit');before.push(rig);after.length=0;window.rig=next;},
            preview:()=>events.push('preview'),test:()=>events.push('test'),
            close:()=>{events.push('close');component.destroy();},
            undo:()=>{after.push(rig);window.rig=before.pop();open();},canUndo:()=>before.length>0,
            redo:()=>{before.push(rig);window.rig=after.pop();open();},canRedo:()=>after.length>0});
        }
        open();
      };
    });
    const start=(...args)=>page.evaluate(args=>window.start(...args),args);
    const model=()=>page.evaluate(()=>window.rig);
    const trace=()=>page.evaluate(()=>events.splice(0));
    const screenshot=async name=>{
      if(process.env.QA_DIR)await page.screenshot({animations:'disabled',path:path.join(process.env.QA_DIR,'fx-'+name+'.png')});
    };
    const btn=name=>page.locator('[data-fx="'+name+'"]').first();
    const click=name=>btn(name).click();
    const pos=async el=>{const r=await el.boundingBox();assert.ok(r);return [r.x+r.width/2,r.y+r.height/2];};
    const drag=async(a,b)=>{
      await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(...b,{steps:7});await page.mouse.up();
    };
    const pedal=page.locator('.fxg-unit'),source=page.locator('[data-fx-select=source]');
    const socket=(index,kind)=>pedal.nth(index).locator('[data-port='+kind+']');
    const preset=name=>page.locator('[data-fx-select=preset]').selectOption(name);

    await start();await screenshot('empty');
    const linkedTerminals=page.locator('.fxg-terminal[data-linked=true]');
    assert.equal(await linkedTerminals.count(),2);
    await click('preset:parallel');
    assert.equal(await pedal.count(),5);
    assert.equal((await model()).links.length,7);
    await screenshot('parallel');
    await click('test');assert.ok((await trace()).includes('test'));
    await click('bypass');assert.equal((await model()).bypass,true);
    await click('undo');assert.equal((await model()).bypass,false);
    await click('redo');assert.equal((await model()).bypass,true);
    await click('bypass');
    await click('slot:1');assert.equal((await model()).bypass,true);
    await click('slot:0');assert.equal((await model()).bypass,false);
    await click('copy');
    await source.selectOption('steel');assert.equal((await model()).source,'steel');
    await pedal.first().locator('.fxg-switch').click();
    assert.equal((await model()).pedals[0].on,false);
    await click('later');assert.equal((await model()).pedals[1].kind,'overdrive');
    await click('earlier');assert.equal((await model()).pedals[0].kind,'overdrive');
    console.log('PASS test, bypass, history, A/B, source, pedal switch and reorder');

    const dial=pedal.first().locator('[data-dial="0"]');
    const [dx,dy]=await pos(dial);
    await trace();
    await drag([dx,dy],[dx,dy-52]);
    const turn=await trace();
    assert.ok(turn.includes('preview'));
    assert.equal(turn.filter(k=>k==='commit').length,1);
    const value=(await model()).pedals[0].values[0];
    assert.ok(value>.6);
    await dial.press('Home');assert.equal((await model()).pedals[0].values[0],0);
    await dial.press('ArrowUp');assert.equal((await model()).pedals[0].values[0],.01);
    await click('zero');
    const reset=(await model()).pedals[0].values[0];
    await page.mouse.move(dx,dy);await page.mouse.down();await page.mouse.move(dx,dy+40);
    await page.keyboard.press('Escape');await page.mouse.up();
    assert.equal((await model()).pedals[0].values[0],reset);
    const title=pedal.first().locator('.fxg-handle');
    const [x,y]=await pos(title);
    const initial=await model(),id=initial.pedals[0].id;
    await drag([x,y],[x+34,y+16]);
    assert.ok((await model()).positions[id].x>initial.positions[id].x);
    await click('fit');
    await page.locator('[data-fx-range=level]').press('ArrowRight');
    assert.ok((await model()).output>.5);
    console.log('PASS dial drag with preview and one commit, keyboard, Escape rollback, node drag and gain');

    await socket(1,'send').tap();await socket(0,'return').tap();
    assert.equal((await model()).links.length,7);
    assert.match(await page.locator('.fxg-notice').innerText(),/Feedback/);
    await socket(0,'send').tap();await socket(3,'return').tap();
    assert.equal((await model()).links.length,8);
    await page.locator('[data-fx-range=gain]').press('ArrowLeft');
    assert.equal((await model()).links.at(-1).gainDB,-.5);
    await click('mute');assert.equal((await model()).links.at(-1).mute,true);
    await screenshot('cable');await click('cut');
    assert.equal((await model()).links.length,7);
    await drag(await pos(socket(0,'send')),await pos(socket(3,'return')));
    assert.equal((await model()).links.length,8);
    await click('serial');assert.equal((await model()).links,undefined);
    await screenshot('serial');
    await page.locator('[data-cable="0"]').press('Enter');await click('cut');
    assert.equal((await model()).links.length,5);
    assert.equal(await linkedTerminals.count(),1);
    assert.equal(await linkedTerminals.getAttribute('data-fx-node'),'out');
    await click('serial');
    assert.equal(await linkedTerminals.count(),2);
    await click('add');await screenshot('catalog');
    assert.equal(await page.locator('[data-fx^="add:"]').count(),13);
    await click('add:gate');
    const gate=(await model()).pedals.at(-1);assert.equal(gate.kind,'gate');
    await click('remove:'+gate.id);assert.equal((await model()).pedals.length,5);
    console.log('PASS tap and drag patching, cycle guard, gain/mute/cut, serial reset, palette and deletion');

    for(const [width,height] of [[320,667],[844,390],[1024,768],[1280,720]]){
      await page.setViewportSize({width,height});
      await start('parallel',width===320?'zh':'en');
      await page.waitForTimeout(110);
      await screenshot(width);
      const overflow=await page.locator('.fxg').evaluate(el=>[el,...el.children].filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>n.className));
      assert.deepEqual(overflow,[]);
      if(width===320){
        await page.locator('.fxg-nav').selectOption({index:2});
        await screenshot('focused');
        await btn('fit').tap();
        await btn('settings').tap();
        await screenshot('settings');
        await btn('serial').tap();
        assert.equal((await model()).links,undefined);
        await btn('add').tap();await screenshot('catalog-320');await btn('add:amp').tap();
        assert.equal((await model()).pedals.at(-1).kind,'amp');
      }
    }
    await start('crunch','en','piano');assert.equal(await source.count(),0);
    await preset('heavy');assert.equal((await model()).pedals.length,4);
    const zoom=await btn('actual').textContent();
    await click('in');assert.notEqual(await btn('actual').textContent(),zoom);
    const card=await pos(pedal.first());
    const [sx,sy]=await page.locator('.fxg-view').evaluate(view=>{
      const r=view.getBoundingClientRect();
      for(let y=r.y+12;y<r.bottom-55;y+=20)for(let x=r.x+12;x<r.right-55;x+=20){
        if(document.elementFromPoint(x,y)===view)return [x,y];
      }
      throw Error('No open grid space');
    });
    await drag([sx,sy],[sx+43,sy+43]);
    assert.notDeepEqual(await pos(pedal.first()),card);
    await click('fit');await click('back');assert.equal(await page.locator('.fxg').count(),0);
    console.log('PASS bilingual phone, landscape, tablet, desktop, zoom, pan and teardown');

    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

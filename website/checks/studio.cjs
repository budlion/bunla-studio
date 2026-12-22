/* Web Studio integration. Use BASE for a published HTTPS deployment. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {once} = require('node:events');
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const root=path.join(__dirname,'..','out');
const qa=process.env.QA_DIR;
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const file=path.join(root,url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname);
  const type=({'.js':'text/javascript','.wasm':'application/wasm','.html':'text/html','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json','.zip':'application/zip','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.webp':'image/webp','.mp3':'audio/mpeg'})[path.extname(file)];
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile())return res.writeHead(404).end();
  res.setHeader('Content-Type',type||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
(async()=>{
  for(const name of ['index.html','duet.html','studio/sw.js','downloads/Bunla-Studio-Web.html','downloads/Bunla-Studio-Web.zip']){
    assert.ok(fs.existsSync(path.join(root,name)), 'Missing out/'+name+'. Run python3 sync.py --fixture in website/.');
  }
  if(!process.env.BASE){server.listen(0,'127.0.0.1');await once(server,'listening');}
  const base=process.env.BASE||'http://127.0.0.1:'+server.address().port+'/studio/';
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--mute-audio','--disable-audio-output']});
  const errors=[];
  try{
    for(const lang of ['en','zh']){
      const p=await browser.newPage({viewport:{width:lang==='en'?1280:390,height:840},hasTouch:true,reducedMotion:'reduce'});
      p.on('pageerror',e=>errors.push(e.message));
      const home=new URL('../',base).href;
      await p.goto(home+'?lang='+lang);await p.click('.web-link:visible');
      await p.waitForURL(base+'?lang='+lang);await p.locator('#title').waitFor();
      await p.goto(home+'duet.html?lang='+lang);
      for(const selector of ['#silent','#pick5','#keep','#picknull','#keep','#open-studio'])await p.tap(selector);
      await p.locator('#modal[open] #modal-title').waitFor();
      await p.click('[data-act=ok]');
      assert.equal(await p.locator('#title').textContent(),lang==='en'?'A little duet':'小小二重奏');
      assert.equal(await p.locator('.lane').count(),2);
      await p.click('[data-act=undo]');assert.equal(await p.locator('#title').textContent(),'Twin Echoes • Canon in D');
      await p.waitForFunction(()=>/Saved locally|已存于本机/.test(document.querySelector('#saved')?.textContent));
      await p.close();
    }
    console.log('PASS bilingual site → duet → open a copy → undo');
    const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
    const page=await ctx.newPage();
    page.on('pageerror',e=>{errors.push(e.message);console.warn(e);});
    page.setDefaultTimeout(7500);
    const button=(a,p=page)=>p.locator('[data-act="'+a+'"]').first();
    const click=(a,p=page)=>button(a,p).click();
    const ready=p=>p.waitForSelector('body[data-audio=wasm] [data-state=ready]',{timeout:45000});
    const save=(name,p=page)=>qa?p.screenshot({path:path.join(qa,name+'.png'),animations:'disabled'}):Promise.resolve();
    await page.goto(base+'?lang=en&canon=study');await ready(page);
    assert.equal(await page.locator('.lane').count(),5);
    for(const [width,height] of [[1440,900],[1024,768],[768,1024],[390,844],[320,667],[844,390],[1280,800]]){
      await page.setViewportSize({width,height});await page.waitForTimeout(160);
      const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,document.querySelector('.top').scrollWidth-document.querySelector('.top').clientWidth,document.querySelector('.transport').scrollWidth-document.querySelector('.transport').clientWidth]);
      console.log(width,'px · document, header and transport overflows',dims[0]-width,...dims.slice(1));
      assert.deepEqual(dims,[width,0,0]);
      await save('en-'+width);
    }
    await click('language');await save('zh-1280');
    for(const tab of ['mix','notes','code','learn','keys']){
      await click('tab:'+tab);await page.waitForTimeout(300);await save('zh-'+tab);
    }
    await click('language');

    const text=id=>page.locator(id).textContent();
    const saved=()=>page.waitForFunction(()=>document.querySelector('#saved').textContent==='Saved locally');
    const confirm=()=>click('ok');
    async function download(kind,stem){
      await click('export');
      const next=page.waitForEvent('download');
      await click('out:'+kind);
      if(await page.locator('#modal[open] [data-act=ok]').count())await confirm();
      const file=await next;
      if(qa&&stem)await file.saveAs(path.join(qa,stem));
      return fs.readFileSync(await file.path());
    }
    async function openFile(name,buffer){
      await click('projects');await click('import');
      await page.locator('#file').setInputFiles({name,mimeType:'application/octet-stream',buffer});
      await page.locator('#modal[open]').waitFor();
    }
    const score=async()=>JSON.parse(await download('web'));
    const mix=await download('wav','Canon-in-D.wav');
    assert.equal(mix.toString('ascii',0,4),'RIFF');
    assert.equal(mix.readUInt16LE(22),2);assert.equal(mix.readUInt32LE(24),48000);
    assert.ok(mix.length>4000000&&mix.subarray(12000,38000).some(n=>n>0));
    const web=await download('web','Canon-in-D.web.json');
    const native=await download('native','Canon-in-D.json');
    const midi=await download('midi','Canon-in-D.mid');
    const strudel=await download('pattern','Canon-in-D.strudel');
    assert.equal(midi.subarray(0,4).toString(),'MThd');
    assert.equal(JSON.parse(native).version,3);
    console.log('PASS stereo WAV, web and native JSON, MIDI and Strudel export');
    for(const [name,buf] of [['demo.json',native],['demo.mid',midi],['demo.strudel',strudel],['demo.web.json',web]]){
      await openFile(name,buf);await confirm();assert.equal(await page.locator('.lane').count(),5);
    }
    await openFile('broken.json',Buffer.from('{"tracks":[]}'));
    assert.match(await text('#modal-title'),/Could not open/);await click('close');
    assert.equal(await text('#title'),'Canon in D');
    await click('projects');await click('keep');
    await click('projects');await click('lesson:blank');await confirm();
    assert.equal(await text('#title'),'Untitled');
    await click('loop');await click('metro');await click('record');
    await page.waitForFunction(()=>document.querySelector('#clock').textContent!=='01.1.1');
    await page.keyboard.down('a');await page.waitForTimeout(530);
    await page.keyboard.up('a');await page.locator('[data-key="52"]').click({position:{x:20,y:105}});
    await page.keyboard.down('s');await page.waitForTimeout(90);
    await click('record');await page.keyboard.up('s');
    const take=(await score()).tracks[0].notes;
    assert.deepEqual(take.map(n=>n.pitch).sort((a,b)=>a-b),[48,50,52]);
    assert.ok(take[0].duration>=.5);
    await page.keyboard.press('Control+z');
    assert.deepEqual((await score()).tracks[0].notes,[]);
    await page.keyboard.press('Control+Shift+z');
    assert.deepEqual((await score()).tracks[0].notes,take);
    console.log('PASS held and tapped keys, transport, grouped undo/redo');
    await click('tab:notes');await click('bar:2');
    const row=page.locator('[data-pitch="48"]');
    await row.scrollIntoViewIfNeeded();
    await row.click({position:{x:12,y:10}});
    const sel=page.locator('.roll-note.selected');
    await sel.waitFor();
    await page.selectOption('#duration','1');
    const rect=await sel.boundingBox();
    await page.mouse.move(rect.x+8,rect.y+10);await page.mouse.down();
    await page.mouse.move(rect.x+92,rect.y-14,{steps:5});await page.mouse.up();
    const moved=(await score()).tracks[0].notes.at(-1);
    assert.equal(moved.pitch,49);assert.ok(moved.start>8);assert.equal(moved.duration,1);
    await click('copy');await click('bar:3');await click('paste');
    assert.equal((await score()).tracks[0].notes.at(-1).start,4+moved.start);
    await click('audition');await page.waitForSelector('body.playing');await click('play');
    await click('bars');await page.fill('#size','2');await click('resize');await confirm();
    assert.equal((await score()).bars,2);await click('undo');assert.equal((await score()).bars,4);
    console.log('PASS note insert, duration, drag, bar copy, paste, preview and trim');
    await click('add');await click('new:guitar');await click('track:1');await click('duplicate:1');
    await click('track:2');await click('remove:2');await click('tab:mix');
    await click('solo:1');await click('mute:0');
    await page.locator('.strip-card [data-mix="drive"][data-index="1"]').press('End');
    const two=await score();
    assert.equal(two.tracks.length,2);assert.equal(two.tracks[1].drive,1);
    assert.ok(two.tracks[0].mute&&two.tracks[1].solo);
    await click('tab:code');await page.fill('#pattern','globalThis.attack = 1');
    await page.locator('#code-message.warn').waitFor();await click('apply');
    assert.equal(await page.evaluate(()=>globalThis.attack),undefined);
    await page.selectOption('#preset','drums');await confirm();await click('preview');await click('play');await click('apply');
    const drums=(await score()).tracks[1];assert.equal(drums.voice,'drums');assert.ok(drums.notes.length>10);
    await click('undo');assert.deepEqual(await score(),two);
    await click('projects');await click('versions');await click('restore:0');await confirm();
    assert.deepEqual(await score(),JSON.parse(web));
    console.log('PASS track management, mixer, safe patterns, local snapshots and restore');
    await saved();
    // Auditions never add a track. Search works with either name in both languages.
    await click('add');
    assert.equal(await page.locator('.voice-card').count(),40);
    assert.equal(await page.locator('.instrument-list section').count(),7);
    await save('en-instruments');
    await page.fill('#find-voice','not-an-instrument');
    await page.locator('.instrument-list p:visible').waitFor();
    await page.fill('#find-voice','二胡');
    assert.equal(await page.locator('.voice-card:visible').count(),1);
    await click('sample:erhu');await click('close');
    assert.deepEqual(await score(),JSON.parse(web));
    await click('language');await page.setViewportSize({width:320,height:667});
    await click('add');await save('zh-instruments-320');
    assert.equal(await page.locator('#modal').evaluate(el=>el.scrollWidth-el.clientWidth),0);
    await page.fill('#find-voice','HarmoNiCa');await click('new:harmonica');
    assert.equal(await page.inputValue('#voice'),'harmonica');
    assert.equal(await page.locator('#voice option:checked').textContent(),'口琴');
    assert.equal(await page.locator('#voice option').count(),40);
    await page.selectOption('#voice','accordion');
    assert.equal(await page.inputValue('#voice'),'accordion');
    await click('undo');assert.equal(await page.inputValue('#voice'),'harmonica');
    assert.equal(await page.locator('.keys [data-key]').first().getAttribute('data-key'),'60');
    await click('redo');assert.equal(await page.inputValue('#voice'),'accordion');
    await click('undo');
    await click('undo');assert.equal(await page.locator('.lane').count(),5);
    await page.setViewportSize({width:1280,height:800});await click('language');
    console.log('PASS 40 instruments, bilingual search, preview without edits, switch and undo');
    const full=JSON.parse(web);
    const template=full.tracks[0].notes[0];
    full.tracks=full.tracks.slice(0,1);
    full.tracks[0].notes=Array.from({length:16384},(_,index)=>({...template,start:index/540,duration:.25}));
    await openFile('limit.web.json',Buffer.from(JSON.stringify(full)));
    await confirm();await click('record');
    assert.equal(await page.locator('body.recording').count(),0);
    assert.match(await text('#toast'),/16,384/);
    await click('undo');await saved();
    await click('offline');await page.locator('#modal[open]').waitFor();
    assert.equal(await text('#modal-title'),'Offline ready');
    for(const ext of ['html','zip']){
      const name='Bunla-Studio-Web.'+ext;
      const expected=fs.readFileSync(path.join(root,'downloads',name));
      if(base.startsWith('https://')){
        const waiting=page.waitForEvent('download',{timeout:45000});
        await page.click('#modal a[download][href="../downloads/'+name+'"]');
        const file=await waiting;
        assert.equal(file.suggestedFilename(),name);
        assert.deepEqual(fs.readFileSync(await file.path()),expected);
      }else{
        // The local server also serves the downloads. The install dialog links
        // are deliberately only shown on a published HTTPS site.
        const response=await ctx.request.get(new URL('../downloads/'+name,base).href);
        assert.equal(response.status(),200);
        assert.deepEqual(await response.body(),expected);
      }
    }
    await click('close');
    console.log('PASS full score record refusal and offline guide');
    await ctx.setOffline(true);
    await page.reload();await ready(page);
    assert.equal(await text('#title'),'Canon in D');await click('play');
    await page.waitForFunction(()=>document.querySelector('#clock').textContent!=='01.1.1');await click('play');
    assert.deepEqual(await download('wav'),mix);
    await click('add');await click('new:erhu');
    assert.equal(await page.inputValue('#voice'),'erhu');
    await page.locator('[data-key="62"]').click();
    await click('undo');await saved();
    await click('title');await page.fill('#name','My offline canon');await click('rename');await saved();
    const page2=await ctx.newPage();await page2.goto(base+'?lang=en');await ready(page2);
    assert.equal(await page2.locator('#title').textContent(),'My offline canon');
    await click('faster');await saved();await click('slower',page2);
    await page2.locator('#saved.warn').waitFor();
    assert.match(await page2.locator('#saved').textContent(),/another tab/);
    await page2.close();
    await page.reload();await ready(page);assert.equal(await page.inputValue('#bpm'),'89');
    console.log('PASS offline reload and playback, byte-identical WAV, two-tab conflict handling');

    assert.deepEqual(errors,[]);
    await require('./canons.cjs')({browser,base,qa});
    await require('./lessons.cjs')({browser,base,qa});
    await require('./play-cue.cjs')({browser,base,qa});
    await require('./stage.cjs')({browser,base,qa});
    await require('./mixer.cjs')({browser,base,qa});
    await require('./mix-desk.cjs')({browser,base,qa});
    await require('./scenes.cjs')({browser,base,qa});
    console.log('PASS Studio · '+base);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());

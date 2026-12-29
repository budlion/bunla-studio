const {chromium}=require("playwright");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
const dir=resolve(process.argv[2]);
const url=pathToFileURL(resolve(dir,"Bunla.html")).href;
const full=process.argv.includes("--full");
async function review(){
  console.log('browser');
  const browser=await chromium.launch({channel:"chrome",args:["--mute-audio","--disable-audio-output"]});
  try{
    const ctx=await browser.newContext({reducedMotion:"reduce",hasTouch:true,locale:"zh-CN"});
    const errors=[];
    await ctx.route(/^https?:/,route=>{errors.push('External request');return route.abort()});
    const p=await ctx.newPage();
    p.on("pageerror",e=>errors.push(e.message.slice(0,120)));
    p.setDefaultTimeout(3600);
    const sel=s=>p.locator(s);
    const settle=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    const shot=async (name,fullPage=false)=>{
      await settle();
      await p.screenshot({path:resolve(dir,name+'.png'),fullPage});
    };
    const size=async(width,height)=>{await p.setViewportSize({width,height});await settle()};
    console.log('page');
    await p.setViewportSize({width:1440,height:900});
    await p.goto(url,{waitUntil:'domcontentloaded',timeout:12000});
    console.log('dom',errors);
    await p.waitForFunction(()=>[...document.images].every(e=>!!e.naturalWidth));
    console.log('images');
    await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(el=>el.decode()));document.querySelector('audio').muted=true});
    assert.deepEqual(errors,[]);
    console.log('ready');
    if(!process.argv.includes('--quick')){
      await shot('Desktop');
      await size(390,844);
      await shot('Phone');
      await sel('#lang').click();
      await shot('Phone-EN');
      await size(1280,800);
      await shot('Desktop-EN');
      await sel('#lang').click();
      await sel('#story').evaluate(e=>e.scrollIntoView({block:'start'}));
      await size(1380,1080);
      await sel('#story').evaluate(e=>e.scrollIntoView({block:'start'}));
      await shot("Journal");
      if(!full)return;
      await p.evaluate(()=>scrollTo(0,0));
      await size(1360,900);
      await shot('Home-ZH',true);
      await size(820,1180);
      await shot("Tablet");
      await size(390,844);
      await shot("Mobile-ZH",true);
    }
    for(const [w,h] of [[390,844],[1440,900]]){
      await size(w,h);
      await p.reload({waitUntil:'domcontentloaded',timeout:15000});
      await require('./check.cjs')(p);
      console.log('PASS',w,'music start/stop, guitar cue, keyboard, language preservation, 9 details and 3 public launches');
    }
    await p.reload({waitUntil:'domcontentloaded',timeout:15000});
    const issues=[];
    for (const L of ['zh','en']){
      if(L==='en') await sel('#lang').click();
      for(const [w,h] of [[320,568],[360,740],[375,667],[390,844],[430,932],[600,900],[760,1024],[768,1024],[820,1180],[931,768],[1024,768],[1280,800],[1366,768],[1440,900],[1920,1080]]){
        await size(w,h);
        const metrics=await p.evaluate(()=>{
          const dock=[...document.querySelectorAll('#products button')];
          const rect=b=>b.getBoundingClientRect();
          const overlap=dock.slice(1).some((b,i)=>{
            const a=rect(dock[i].querySelector('strong')), c=rect(b.querySelector('svg'));
            return a.right>c.left && Math.abs(a.top-c.top)<15;
          });
          return [document.documentElement.scrollWidth-innerWidth,
            Math.ceil(rect(dock.at(-1)).bottom+scrollY-innerHeight),
            document.querySelector('#opening').scrollWidth-innerWidth,Number(overlap)];
        });
        if(Math.max(...metrics)>0)issues.push([L,w,...metrics,await p.evaluate(()=>[...document.body.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>e.tagName+'.'+e.className).slice(-6))]);
      }
    }
    console.log('layout issues',JSON.stringify(issues));
    assert.equal(issues.length,0);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
}
review().catch(error=>{console.error(String(error).slice(0,430),error.stack?.split('\n').filter(l=>l.includes('.cjs:')).slice(-3));process.exitCode=1})

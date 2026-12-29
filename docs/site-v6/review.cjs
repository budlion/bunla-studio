const {chromium}=require("playwright");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
const folder=resolve(process.argv[2]);
const pageUrl=pathToFileURL(resolve(folder,"Bunla.html")).href;
async function review(){
  const browser=await chromium.launch({channel:"chrome",args:["--mute-audio","--disable-audio-output"]});
  try{
    const ctx=await browser.newContext({reducedMotion:"reduce",hasTouch:true,locale:"zh-CN"});
    const errors=[];
    await ctx.route(/^https?:/,route=>{errors.push('External request');return route.abort()});
    const p=await ctx.newPage();
    p.on("pageerror",e=>errors.push(e.message.slice(0,150)));
    p.setDefaultTimeout(3800);
    const shot=async (name,fullPage=false)=>p.screenshot({path:resolve(folder,name+'.png'),fullPage});
    const settle=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const size=async (width,height)=>{await p.setViewportSize({width,height});await settle()};
    await p.goto(pageUrl);
    await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(el=>el.decode()))});
    assert.deepEqual(errors,[]);
    await size(1360,886);
    await shot("Desktop");
    await shot('Home-ZH',true);
    await size(390,844);
    await shot('Phone');
    await shot('Mobile-ZH',true);
    await p.locator('#lang').click();
    await settle();await shot('Phone-EN');
    await size(1280,800);
    await shot('Home-EN',true);
    await p.locator('#lang').click();
    await p.locator('#story').evaluate(e=>e.scrollIntoView({block:'center'}));await settle();
    await settle();
    await shot('Song');
    await p.locator('[data-stage="2"]').click();
    await p.locator('#story').evaluate(e=>e.scrollIntoView({block:'center'}));await settle();
    await shot('Recording');
    await p.locator('[data-app=Sketch]').click();
    await settle();await shot('Sketch');
    await p.keyboard.press('Escape');
    console.log('Screenshots ready');
    if(process.argv.includes('--shots'))return;
    for(const [width,height] of [[1280,800],[390,844]]){
      await size(width,height);
      await require('./check.cjs')(p);
      console.log('PASS',width,'9 product details, launch rules, 5 stages, keyboard and languages');
    }
    await require("./regression.cjs")(p,folder);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
}
review().catch(error=>{console.error(String(error).slice(0,480),error.stack?.split('\n').filter(l=>l.includes('.cjs:')).slice(-2));process.exitCode=1})

const assert=require("node:assert/strict");
const path=require("node:path");

// Scrub the actual CSS animations to sample later cycles without sleeping.
async function studioMotion(page,lang,width){
  const cycle=3200;
  const targets=[
    [".studio-badge","::after","studio-note",680],
    [".web-link","::after","studio-note",2280],
    [".studio-badge i",null,"studio-chord",510],
    [".web-link i",null,"studio-chord",2110]
  ];
  let activeLayout;
  await page.mouse.move(0,0);
  for(const reducedMotion of ["no-preference","reduce"]){
    await page.emulateMedia({reducedMotion});
    const {styles,layout}=await page.evaluate(targets=>{
      const styles=targets.map(([selector,pseudo])=>{
        const element=document.querySelector(selector);
        const css=getComputedStyle(element,pseudo);
        return {name:css.animationName,count:css.animationIterationCount,transition:css.transitionProperty,
          delay:Math.round(parseFloat(css.animationDelay)*1000),duration:Math.round(parseFloat(css.animationDuration)*1000),
          content:css.content,position:css.position,pointer:css.pointerEvents,image:css.backgroundImage,
          visible:(element.closest("svg")||element).getBoundingClientRect().width>0};
      });
      const layout=[".studio-badge",".studio-badge span",".web-link",".web-link span",".get-small"].map(selector=>{
        const {x,y,width,height}=document.querySelector(selector).getBoundingClientRect();
        return [x,y,width,height];
      });
      return {styles,layout};
    },targets);
    const reduced=reducedMotion==="reduce";
    for(const [i,[selector,pseudo,name,delay]] of targets.entries()){
      const label=[lang,width,selector+(pseudo||""),reducedMotion].join(" ");
      const style=styles[i];
      if(!pseudo)assert.equal(style.visible,true,label);
      if(reduced){
        assert.equal(style.name,"none",label);
        assert.equal(style.transition,"none",label);
        if(pseudo)assert.equal(style.content,"none",label);
        continue;
      }
      if(!pseudo&&!style.visible)continue;
      assert.equal(style.name,name,label);
      assert.equal(style.count,"infinite",label);
      assert.deepEqual([style.delay,style.duration],[delay,cycle],label);
      if(pseudo){
        assert.equal(style.content,'""',label);
        assert.equal(style.position,"absolute",label);
        assert.equal(style.pointer,"none",label);
        assert.match(style.image,/\/assets\/bunla-note\.svg"/,label);
      }
    }
    if(reduced)assert.deepEqual(layout,activeLayout,lang+" "+width+" stable Studio links");
    else {
      activeLayout=layout;
      const samples=await page.evaluate(cycle=>{
        const animations=document.getAnimations().filter(a=>a.animationName?.startsWith("studio-"));
        for(const a of animations)a.pause();
        const opacity=selector=>Number(getComputedStyle(document.querySelector(selector),"::after").opacity);
        return [0,1,20].map(pass=>{
          const frames=[];
          for(let t=0;t<cycle;t+=100){
            for(const a of animations)a.currentTime=cycle*pass+t;
            frames.push([opacity(".studio-badge"),opacity(".web-link")]);
          }
          return frames;
        });
      },cycle);
      for(const frames of samples){
        assert.deepEqual(frames[12],[1,0],"Play note");
        assert.deepEqual(frames[28],[0,1],"Studio note");
        assert.ok(frames.every(([a,b])=>a*b===0),lang+" "+width+" overlapping Studio notes");
      }
    }
  }
}

module.exports=async function(browser,base,output){
  let issues=[];
  for(const lang of ["zh","en"]){
    const page=await browser.newPage({reducedMotion:"reduce",locale:lang==="zh"?"zh-CN":"en-US"});
    page.setDefaultTimeout(5500);
    page.on("pageerror", e=>issues.push(e.message));
    page.on("response",r=>{if (r.status()>=400) issues.push(r.status()+" "+r.url())});
    await page.goto(base+"?lang="+lang);
    await page.evaluate(()=>document.fonts.ready);
    for (const section of await page.locator("details.more > summary").all()) await section.click();
    assert.ok(await page.evaluate(()=>document.fonts.check('650 16px "Plus Jakarta Sans"')));
    for(const width of [1440,1280,1100,1024,931,834,768,741,640,430,390,375,360,320]){
      const height=width>=1440?945:width>740?830:width<=360?680:844;
      await page.setViewportSize({width,height});
      await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0)});
      await page.waitForFunction(()=>document.querySelector("#record img").naturalWidth>0);
      if([1440,390,320].includes(width))await studioMotion(page,lang,width);
      const warnings=await page.evaluate(lang=>{
        const bad=[], rect=s=>document.querySelector(s).getBoundingClientRect();
        if (document.documentElement.scrollWidth>innerWidth+1) bad.push("overflow");
        if(Math.abs(rect("#edition").top-rect("#open-score summary").top)>4)bad.push("files wrap");
        const trial=rect(".get-small");
        if(trial.width<44||trial.height<44||trial.right>innerWidth||trial.left<rect("#lang").right-1)bad.push("header download");
        if(rect(".family-primary[data-studio]").height<44||rect("#live-score").width<200)bad.push("primary actions");
        if(!document.querySelector("main > #opening + #listen + .family + #journey + #story + #finish + .more #web-studio .web-invite[data-studio]"))bad.push("web studio order");
        const desks=[...document.querySelectorAll(".desk-choices a.family-primary")];
        if(desks.length!==4||desks.some(a=>!a.querySelector("img")||a.scrollWidth>a.clientWidth+2||a.offsetHeight<44))bad.push("trial links");
        if(!desks.some(a=>a.pathname==="/tempo/index.html"))bad.push("tempo trial");
        if(!desks.some(a=>a.hash==="#mixer"))bad.push("mixer trial");
        const count=document.querySelectorAll(".studio-index .gallery-choices [data-panel]").length;
        if(!count||parseInt(document.querySelector(".index-label small")?.textContent,10)!==count)bad.push("gallery count");
        if(rect(".index-label").right>rect(".studio-index summary").right-18)bad.push("gallery summary");
        const entries=[...document.querySelectorAll("a[data-studio]")];
        if(entries.length!==2||entries.some(a=>a.href!==new URL("./studio.html?lang="+lang+(a.matches(".web-invite")?"&stage=1":""),location.href).href))bad.push("studio links");
        const play=document.querySelectorAll("a[data-play-page]");
        if(play.length!==2||[...play].some(a=>a.href!==new URL("./play/?lang="+lang,location.href).href||
          a.getBoundingClientRect().height<44||a.scrollWidth>a.clientWidth+2))bad.push("Play entry");
        if(rect("#top").right>rect("#lang").left+1)bad.push("mobile tools");
        if(rect("#main-nav").width && (rect("#top").right>rect("#main-nav").left-4 || rect("#main-nav").right>rect("#lang").left-4)) bad.push("nav");
        for(const e of document.querySelectorAll("h1,.web-link,.studio-badge,.get-small,.gallery-choices button,.sides button")) if(e.scrollWidth>e.clientWidth+2)bad.push(e.className||e.tagName);
        if(document.querySelector(".intro").getBoundingClientRect().bottom>rect(".player").top+1)bad.push("hero");
        if(document.querySelectorAll('a[href="#download"]').length!==1)bad.push("download");
        return bad;
      },lang);
      if(warnings.length)issues.push([lang,width,warnings]);
      if(output&&[1440,390,320].includes(width)) await page.locator(".player").screenshot({path:path.join(output,"player-"+lang+"-"+width+".png"),animations:"disabled"});
      await page.locator("#open-score summary").click();
      assert.ok(await page.locator("#open-score #score-file").isVisible());
      const help=await page.locator("#open-score p").boundingBox();
      if(!help||help.x<0||help.x+help.width>width)issues.push([lang,width,"help",help]);
      if(help && !(await page.locator("#open-score p").evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}))) issues.push([lang,width,"obscured"]);
      await page.keyboard.press("Escape");
      assert.equal(await page.locator("#open-score p").isVisible(),false);
      await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0)});
      if(output&&[1440,1024,931,768,390,320].includes(width)) {
        await page.screenshot({path:path.join(output,"front-"+lang+"-"+width+".png"),animations:'disabled'});
        if([1440,390].includes(width)){
          const bottom=Math.ceil(await page.locator("#listen").evaluate(e=>e.getBoundingClientRect().bottom));
          await page.screenshot({path:path.join(output,"listening-"+lang+"-"+width+".png"),clip:{x:0,y:0,width,height:bottom},fullPage:true,animations:"disabled"});
          await page.locator("#screens").scrollIntoViewIfNeeded();
          await page.waitForFunction(()=>document.querySelector("[data-shot=keys]").naturalWidth>0);
          for(const id of ["web-studio","screens","features"]) await page.locator("#"+id).screenshot({path:path.join(output,id+"-"+lang+"-"+width+".png"),animations:'disabled'});
        }
      }
    }
    for(const width of [390,1280]){
      await page.setViewportSize({width,height:840});
      for(const id of ["keys","harp","mix","rig","ride"]) {
        await page.locator("[data-panel="+id+"]").click();
        await page.waitForFunction(id=>document.querySelector('[data-shot='+id+']:not([hidden])')?.naturalWidth>0,id);
        await page.locator("#showcase-view").click();
        await page.waitForFunction(id=>document.querySelector("#photo[open] img")?.src.endsWith("studio-"+id+".webp"),id);
        await page.keyboard.press("ArrowRight");
        assert.notEqual(await page.locator("#photo img").getAttribute("src"),"assets/studio-"+id+".webp");
        await page.keyboard.press("ArrowLeft");
        await page.keyboard.press("Escape");
        assert.equal(await page.locator("#photo").isVisible(),false);
        assert.equal(await page.evaluate(()=>document.activeElement.id),"showcase-view");
      }
    }
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:900});
      await page.locator('[data-panel="harp"]').click();
      for(const id of ["guitar","guqin","guzheng","bass","harp"]){
        await page.locator('[data-instrument="'+id+'"]').click();
        await page.waitForFunction(id=>{
          const img=document.querySelector('[data-shot="harp"]');
          return img.complete && img.naturalWidth && img.src.endsWith("studio-"+id+".webp");
        },id);
      }
      if(output)await page.locator("#screens").screenshot({path:path.join(output,"instruments-"+lang+"-"+width+".png")});
      for(const i of [1,2,3,0]){
        await page.locator(".reel-nav button").nth(i).click();
        assert.equal(await page.locator(".feature-family:visible").count(),1);
        await page.locator('.feature-family:visible h4 button[aria-expanded="false"]').first().click();
        assert.equal(await page.locator(".feature-family:visible p:visible").count(),1);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        await page.locator(".cassette").click();
        await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>/audio\/(guitar|piano|guzheng)\.mp3/.test(e.name)));
        assert.equal(await page.locator(".cassette").getAttribute("aria-pressed"),"true");
        assert.equal(await page.locator("#deck-error").innerText(),"");
        await page.locator(".cassette").click();
        assert.equal(await page.locator(".cassette").getAttribute("aria-pressed"),"false");
      }
    }
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.locator('[data-track="1"]').click();
    assert.equal(await page.locator(".sleeve img:not([hidden])").evaluate(i=>getComputedStyle(i).animationName),"reveal-cover");
    await page.emulateMedia({reducedMotion:"reduce"});
    assert.equal(await page.locator(".sleeve img:not([hidden])").evaluate(i=>getComputedStyle(i).animationName),"none");
    for (const selector of [".studio-badge img",".web-link img","#bunla-audio img",".web-invite img"]) {
      assert.equal(await page.locator(selector).evaluate(e=>getComputedStyle(e).transitionProperty),"none");
    }
    await page.locator(".web-invite").focus();
    await page.locator(".web-invite img").evaluate(img=>img.decode());
    await page.close();
  }
  assert.deepEqual(issues,[]);
  console.log("28 layout and project-help checks, direct downloads, font, gallery, keyboard navigation, focus, staggered Studio notes, reduced motion");
}

const assert = require("node:assert/strict");
const path = require("node:path");

// Start from a phone-sized page with no previous hash navigation, injected
// touch drag or mouse clicks. The first user gesture must unlock Web Audio.
async function touchPlayback(browser, base, errors) {
  const phone = await browser.newPage({viewport:{width:390,height:844}, locale:"zh-CN",
    reducedMotion:"reduce", isMobile:true, hasTouch:true});
  phone.setDefaultTimeout(7000);
  phone.on("pageerror", error => errors.push(error.message));
  try {
    await phone.goto(new URL("audio.html?lang=zh",base).href);
    await phone.evaluate(() => document.fonts.ready);
    const play = phone.locator("#listen-mix");
    await play.tap();
    await phone.waitForSelector('.device[data-state="playing"]');
    await phone.waitForFunction(()=>document.querySelector("time").textContent!=="00:00");
    await play.tap();
    await phone.waitForSelector('.device[data-state="idle"]');
  } finally {
    await phone.close();
  }
}

module.exports = async function audioPage(browser, base, output) {
  const page = await browser.newPage({locale:"en-US", reducedMotion:"reduce", hasTouch:true});
  page.setDefaultTimeout(7000);
  const errors = [];
  await touchPlayback(browser, base, errors);
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    window.tracks = [];
    const create = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createBufferSource = function() {
      const source = create.call(this);
      window.tracks.push(source);
      return source;
    };
  });
  const visit = url => page.goto(new URL(url,base).href);
  const click = selector => page.locator(selector).click();
  const mixer = page.locator(".device");
  const state = target => page.waitForSelector('.device[data-state="' + target + '"]');
  for (const lang of ["en","zh"]) {
    for (const file of ["./","audio.html"]) {
      await visit(file+"?lang="+lang);
      await page.waitForSelector(file === "./" ? "#keys button" : "#listen-mix[aria-label]", {state:"attached"});
      await page.evaluate(()=>document.fonts.ready);
      for (const width of [320,390,768,930,931,1024,1101,1261,1280,1440]) {
        await page.setViewportSize({width,height:840});
        const ok = await page.evaluate(() => {
          const rect = s => document.querySelector(s).getBoundingClientRect();
          const logo = rect("header .wordmark"), tools = rect("header .tools"), nav = rect("#main-nav");
          return document.documentElement.scrollWidth <= innerWidth + 1 &&
            (rect("#nav-toggle").width > 0 || (nav.left >= logo.right-1 && nav.right <= tools.left+1));
        });
        assert.ok(ok, file+" "+lang+" navigation or content overflow at "+width);
      }
      if (file === "./") {
        assert.equal(await page.locator("[data-audio-page]").count(),1);
        await click("#products [data-audio-page]");
        await state("idle");
        assert.ok(page.url().endsWith("/products/audio.html?lang="+lang));
      }
      if (output) await page.screenshot({path:path.join(output,"Audio-"+lang+".png"),animations:"disabled"});
      const version = await page.locator('[data-product-id="audio"] strong span').textContent();
      const stable = !version.includes("-");
      const root = "https://github.com/budlion/bunla-studio/releases/";
      const download = await page.locator(stable ? ".audio-zip" : ".audio-release").getAttribute("href");
      assert.equal(await page.locator(".audio-release").getAttribute("href"), root+"tag/audio-v"+version);
      assert.equal(await page.locator("#mixer [data-stable]").isVisible(), stable);
      const [major,minor] = version.split(".").map(Number);
      const overview = stable && (major > 3 || (major === 3 && minor >= 3));
      assert.equal(await page.locator("[data-overview]").isVisible(),overview);
      if (overview) {
        const snapshot = page.locator(".overview-zoom img");
        await snapshot.scrollIntoViewIfNeeded();
        await snapshot.evaluate(img => img.decode());
        assert.ok(await snapshot.evaluate(img => img.naturalWidth >= 1220));
      }
      if (stable) {
        assert.equal(download, root+"download/audio-v"+version+"/Bunla-Audio-"+version+"-macOS-arm64.zip");
        assert.equal(await page.locator(".identity span").textContent(),"Mac");
        assert.match(await page.locator("#mixer [data-stable]").innerText(),lang==="en" ? /volume keys/ : /音量键/);
      } else assert.match(download, /\/releases\/(download|tag)\/audio-v/);
      await click('#main-nav a[href="#mixer"]');
      const consoleImage = page.locator("#overview .console-zoom img");
      await consoleImage.evaluate(img => img.decode());
      const boards = stable && (major > 3 || (major === 3 && minor >= 4));
      assert.equal(await page.locator("#pedals").isVisible(),boards);
      assert.equal(await consoleImage.evaluate(i=>i.naturalWidth),boards ? 2440 : 1220);
      assert.ok(await page.locator("#mixer #listen-mix").isVisible());
      await click("details:first-child summary");
      assert.ok(await page.locator("details:first-child").evaluate(d=>d.open));
      await click("header .wordmark");
      await page.waitForSelector("#keys button",{state:"attached"});
      assert.ok(page.url().endsWith("/?lang="+lang));
    }
  }

  await page.setViewportSize({width:390,height:844});
  await click("#lang");
  await click("#nav-toggle");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#nav-toggle").getAttribute("aria-expanded"),"false");
  await page.tap("#nav-toggle");
  await page.tap('#main-nav a[href="#journey"]');
  await page.tap('#journey [data-app="Audio"]');
  await state("idle");
  assert.ok(page.url().endsWith("/products/audio.html?lang=en"));
  await page.tap("#nav-toggle");
  await page.tap('#main-nav a[href="#routing"]');
  assert.equal(await page.locator("#nav-toggle").getAttribute("aria-expanded"),"false");
  assert.ok(page.url().endsWith("#routing"));
  await click("#lang");
  assert.equal(await page.locator("html").getAttribute("lang"),"zh-CN");
  assert.equal(await page.locator("header [data-home]").first().getAttribute("href"),"/?lang=zh");
  assert.equal(await page.evaluate(()=>window.tracks.length),0);
  await mixer.scrollIntoViewIfNeeded();
  const guitar = page.locator("#guitar");
  const wheel = await guitar.boundingBox();
  const client = await page.context().newCDPSession(page);
  for (const [type, dy] of [["touchStart",0],["touchMove",55],["touchEnd",0]]) {
    const point = {x:wheel.x+wheel.width/2,y:wheel.y+wheel.height/2+dy};
    await client.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[point]});
  }
  await client.detach();
  assert.ok(Number(await guitar.inputValue())<70);
  await click("#reset-mix");
  assert.equal(await guitar.inputValue(),"78");

  // Keep the same input type after Reset and the same route for both requests.
  let pianoRequests = 0;
  await page.route("**/audio/piano.mp3", route =>
    ++pianoRequests === 1 ? route.abort() : route.continue());
  try {
    await click("#listen-mix");
    await page.waitForFunction(()=>document.querySelector("#demo-note").textContent.includes("重试"));
    await state("idle");
    assert.equal(pianoRequests,1);
    assert.equal(await page.evaluate(()=>window.tracks.length),0);
    await click("#listen-mix");
    await state("playing");
  } catch (error) {
    console.error("Audio retry", {pianoRequests, errors, state:await mixer.getAttribute("data-state"),
      status:await page.locator("#demo-note").textContent()});
    throw error;
  }
  assert.equal(pianoRequests,2);
  const tracks = await page.evaluate(()=>window.tracks.map(s=>({
    length:s.buffer.duration, peak:s.buffer.getChannelData(0).reduce((m,n)=>Math.max(m,Math.abs(n)),0)
  })));
  assert.equal(tracks.length,2);
  assert.ok(tracks.every(t=>t.length===16 && t.peak>.4 && t.peak<.45));
  await page.waitForFunction(()=>document.querySelector("time").textContent!=="00:00");
  await page.locator("#master").press("Home");
  assert.equal(await page.locator("#master").getAttribute("aria-valuetext"),"0%");
  const piano = await page.locator("#piano").boundingBox();
  const x = piano.x+piano.width/2, y = piano.y+piano.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x,y-40,{steps:4});
  await page.mouse.up();
  assert.ok(Number(await page.locator("#piano").inputValue())>60);
  await click("#listen-mix");
  await state("idle");
  await click("#reset-mix");
  await click("#listen-mix");
  await state("playing");
  await page.locator("video").evaluate(v=>v.play());
  await state("idle");
  await page.close();
  assert.deepEqual(errors,[]);
  console.log("Audio site: 40 layouts, both languages, mobile navigation, touch, keyboard, drag, two audio buffers, retry and pause.");
};

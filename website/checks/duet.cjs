const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

module.exports = async function duet(browser, base, output) {
  const page = await browser.newPage({ locale:"en", acceptDownloads:true, viewport:{width:1140,height:820}, reducedMotion:"reduce", hasTouch:true });
  page.setDefaultTimeout(10000);
  const errors = [], requests = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", req => { if (req.url().endsWith(".mp3")) requests.push(req.url()); });
  await page.addInitScript(() => {
    window.played = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(when, offset, length) {
      const rate = this.buffer.sampleRate;
      const samples = this.buffer.getChannelData(0).subarray(offset * rate, (offset + length) * rate);
      const peak = samples.reduce((max,x) => Math.max(max, Math.abs(x)), 0);
      window.played.push({ when, offset, length, peak });
      return start.apply(this, arguments);
    };
  });
  const click = id => page.locator("#" + id).click();
  const shot = async name => {
    if (output) await page.screenshot({path:path.join(output, "duet-" + name + ".png"), fullPage:true});
  };
  const visit = async suffix => {
    await page.goto(new URL("duet.html" + suffix, base).href);
    await page.waitForSelector("#play");
  };
  const layouts = async stage => {
    for (const width of [320, 390, 768, 1140]) {
      await page.setViewportSize({width,height:width < 768 ? 800 : 860});
      for (const lang of ["en","zh"]) {
        assert.equal(await page.locator("html").getAttribute("lang"), lang === "en" ? "en" : "zh-CN");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".step strong")].every(el => el.scrollWidth <= el.clientWidth+1)),
          "Duet overflow at " + width + " " + lang + " " + stage);
        if ([320,390,1140].includes(width)) await shot(stage + "-" + lang + "-" + width);
        await click("lang");
      }
    }
  };
  const save = async name => {
    const [file] = await Promise.all([page.waitForEvent("download"), click("save")]);
    assert.equal(file.suggestedFilename(), "Bunla-Duet.json");
    if (output) await file.saveAs(path.join(output, "duet-" + name + ".json"));
    const score = JSON.parse(fs.readFileSync(await file.path(), "utf8"));
    assert.equal(score.version,3);
    assert.deepEqual(score.bars.map(b => [b.bpm,b.n,b.d]), [[100,4,4],[100,4,4]]);
    const ids = [score.id,...score.parts.flatMap(p => [p.id,...p.notes.map(n => n.id)])];
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.every(id => /^[\dA-F-]{36}$/.test(id)));
    return score;
  };
  await page.goto(new URL("./?lang=en&side=C&take=full",base).href);
  await page.locator("details.more > summary").first().click();
  await page.waitForSelector("#keys button");
  await page.locator("#open-score summary").click();
  assert.match(await page.locator("#open-score").innerText(), /JSON.*All tools → Open project/);
  await click("start-duet");
  await page.waitForSelector("#play");
  assert.equal(page.url(), new URL("duet.html?lang=en",base).href);
  await layouts("listen");
  assert.deepEqual(requests, []);
  await page.focus("#play");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#pick0");
  const initial = await page.evaluate(() => window.played);
  assert.deepEqual(initial.map(n => n.offset), [0,8,14]);
  assert.ok(initial.every(n => n.peak > .001));
  assert.ok(Math.abs(initial[2].when - initial[1].when - 1.2) < .001);
  assert.equal(await page.evaluate(() => document.activeElement.id), "heading");
  await click("pick0");
  await click("pick5");
  await click("before");
  assert.equal(await page.locator(".step:nth-child(3) strong").innerText(), "Rest");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  assert.equal(await page.getAttribute("#pick0","aria-pressed"), "true");
  await click("redo");
  assert.equal(await page.getAttribute("#pick5","aria-pressed"), "true");
  await layouts("choice");
  await click("keep");
  await page.waitForSelector("#music .hit");
  await click("picknull");
  await layouts("reply");
  await page.evaluate(() => { window.played.length = 0; });
  await click("keep");
  await page.waitForFunction(() => window.played.length === 7);
  const pair = await page.evaluate(() => window.played);
  assert.deepEqual(pair.map(n => n.offset), [0,8,10,14,14,8,4]);
  assert.ok(pair.every((n,i) => n.peak > .001 && Math.abs(n.when - pair[0].when - .6*i) < .001));
  await layouts("pair");
  await click("parent");
  assert.match(await page.locator("#teacher").innerText(), /In class/);
  assert.equal(await page.getAttribute("#example","href"),"./?lang=en#string-film");
  assert.match(await page.locator("#worksheet").innerText(), /Print the four games/);
  const sheet = page.waitForEvent("download");
  await page.locator("#worksheet").click();
  const pdf = await sheet;
  assert.equal(pdf.suggestedFilename(), "Bunla-Family-Music.pdf");
  assert.deepEqual(fs.readFileSync(await pdf.path()), fs.readFileSync(path.join(__dirname,"../out/assets/Family-Music.pdf")));
  await shot("guidance");
  const rest = await save("rest");
  assert.deepEqual(rest.parts.map(p => p.instrument), [0,7]);
  assert.deepEqual(rest.parts.map(p => p.notes.map(n => n.pitch)), [[60,64,65,67],[67,64,62]]);
  assert.deepEqual(rest.parts[1].notes.map(n => n.start),[4,5,6]);
  await click("voice");
  await click("lang");
  assert.match(await page.locator("#worksheet").textContent(), /打印/);
  const downloadZh = page.waitForEvent("download");
  await page.click("#worksheet");
  const sheetZh = await downloadZh;
  assert.equal(sheetZh.suggestedFilename(), "Bunla-Family-Music-zh-CN.pdf");
  assert.deepEqual(fs.readFileSync(await sheetZh.path()), fs.readFileSync(path.join(__dirname,"../out/assets/Family-Music-zh-CN.pdf")));
  const zh = await save("zh");
  assert.deepEqual(zh.parts.map(p => p.instrument),[0,0]);
  assert.equal(zh.title,"小小二重奏");
  await click("retake");
  await click("pick0");
  await click("keep");
  await click("lang");
  const edit = await save("edited");
  assert.equal(edit.parts[1].notes.at(-1).start,7);
  assert.equal(edit.parts[1].notes.at(-1).pitch,60);
  await page.reload();
  await page.waitForSelector("#silent");
  assert.equal(await page.locator("#save").count(),0);

  // Carry an edited bar, including an accidental and high Do, by touch.
  await page.setViewportSize({width:320,height:640});
  await page.tap("#back");
  await page.waitForSelector("#keys button");
  await page.tap('[data-voice="guitar"]');
  for (const [i,n] of [[0,12],[1,8],[2,10]]) {
    await page.locator("#beats button").nth(i).tap();
    await page.locator("#keys button").nth(n).tap();
  }
  await page.tap("#continue-duet");
  await page.waitForSelector("#silent");
  assert.equal(new URL(page.url()).hash,"#bar=12.8.10.7&voice=guitar");
  assert.deepEqual(await page.locator(".step strong").allTextContents(),["Do′","Sol♯","La♯","Sol"]);
  await page.tap("#silent");
  assert.equal(await page.locator("#pick10").getAttribute("aria-pressed"),"true");
  await shot("guitar-320");
  await page.tap("#keep");
  await page.tap("#pick7");
  await page.tap("#keep");
  assert.deepEqual(await page.evaluate(() => window.played),[]);
  const guitar = await save("guitar");
  assert.deepEqual(guitar.parts.map(p => p.instrument),[1,7]);
  assert.deepEqual(guitar.parts[0].notes.map(n => n.pitch),[72,68,70,67]);
  await click("play");
  await page.waitForFunction(() => window.played.length === 8);
  assert.ok(await page.evaluate(() => window.played.every(n => n.peak > .001)));
  await page.keyboard.press("Escape");
  await visit("?lang=zh#bar=0.4.r.7&voice=guzheng");
  await click("silent");
  await click("picknull");
  await click("keep");
  await click("pick0");
  await click("keep");
  const guzheng = await save("guzheng");
  assert.deepEqual(guzheng.parts.map(p => p.instrument),[7,0]);
  assert.deepEqual(guzheng.parts[0].notes.map(n => n.start),[0,1,3]);
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", {
    get() { throw new DOMException("Storage disabled", "SecurityError"); }
  }));
  await visit("?lang=invalid#bar=13.5.0.10&voice=constructor");
  assert.equal(await page.locator("html").getAttribute("lang"),"en");
  assert.equal(await page.locator(".strip b").innerText(),"Piano");
  assert.deepEqual(await page.locator(".step strong").allTextContents(),["Do","Mi","Rest","Sol"]);
  await page.route("**/*.mp3", route => route.abort());
  await click("play");
  await page.waitForSelector("#error:not(:empty)");
  await page.unroute("**/*.mp3");
  await click("play");
  await page.waitForSelector(".step.hit");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#error").innerText(), "");
  assert.deepEqual(errors, []);
  await page.close();
  console.log("Duet · 4 steps × 4 widths × 2 languages, 3 voices, keyboard and touch, five JSON scores, silent mode, recovery");
};

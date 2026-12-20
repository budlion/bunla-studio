const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const root = path.resolve(__dirname, "..");
const target = process.argv[2];
const output = process.env.SCREENSHOTS;
const prefix = "/bunla-studio/";
const types = { json:"application/json", html:"text/html", css:"text/css", js:"text/javascript", webp:"image/webp", svg:"image/svg+xml", png:"image/png", mp3:"audio/mpeg" };

types.mp4 = "video/mp4";
types.bandroom = "application/octet-stream";

// Exercise project-relative paths and media byte ranges as on GitHub Pages.
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost").pathname;
  const file = url === prefix ? "index.html" : url.slice(prefix.length);
  const mime = types[path.extname(file).slice(1)];
  const fullPath = path.join(root, file);
  if (!url.startsWith(prefix) || !mime || !fullPath.startsWith(root + path.sep) || !fs.existsSync(fullPath)) {
    res.writeHead(404).end();
    return;
  }
  const size = fs.statSync(fullPath).size;
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end) return res.writeHead(416).end();
  if (range) res.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + size);
  res.writeHead(range ? 206 : 200, {
    "Content-Type": mime, "Content-Length": end - start + 1, "Accept-Ranges": "bytes"
  });
  fs.createReadStream(fullPath, { start, end }).pipe(res);
});

async function checkLanguages(browser, base) {
  const visit = async (page, expected, query = "") => {
    await page.goto(new URL("./" + query, base).href);
    await page.waitForSelector("#keys button");
    assert.equal(await page.locator("html").getAttribute("lang"), expected);
    assert.equal(await page.locator("#lang span").innerText(), expected === "en" ? "中文" : "EN");
    assert.match(await page.title(), expected === "en" ? /One canon/ : /同一首卡农/);
  };
  for (const [locale, expected] of [["en-US", "en"], ["ja-JP", "en"], ["zh-CN", "zh-CN"], ["zh-Hant-TW", "zh-CN"]]) {
    const reader = await browser.newPage({locale});
    await visit(reader, expected);
    await reader.close();
  }
  const reader = await browser.newPage({locale:"fr-FR"});
  await visit(reader, "en");
  await reader.evaluate(() => localStorage.setItem("bandroom.language", "zh"));
  await visit(reader, "zh-CN");
  await visit(reader, "en", "?lang=en");
  await visit(reader, "zh-CN", "?lang=unknown");
  await reader.click("#lang");
  assert.equal(await reader.evaluate(() => localStorage.getItem("bunla.language")), "en");
  await visit(reader, "en");
  await visit(reader, "zh-CN", "?lang=zh");
  await visit(reader, "en");
  await reader.evaluate(() => localStorage.setItem("bunla.language", "invalid"));
  await visit(reader, "zh-CN");
  await reader.addInitScript(() => Object.defineProperty(window, "localStorage", {
    get() { throw new DOMException("Storage disabled", "SecurityError"); }
  }));
  await visit(reader, "en");
  await visit(reader, "zh-CN", "?lang=zh");
  await reader.close();
  console.log("Browser locale, legacy and current preferences, URL overrides and disabled storage");
}

async function run() {
  if (!target) await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = target || ("http://127.0.0.1:" + server.address().port + prefix);
  const browser = await chromium.launch({ executablePath:process.env.BROWSER_PATH, args:["--mute-audio"] });
  if (output) fs.mkdirSync(output, { recursive:true });
  try {
    console.log("Testing", base, "in Chromium", browser.version());
    await checkLanguages(browser, base);
    const page = await browser.newPage({locale:"zh-CN", reducedMotion:"reduce"});
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", err => errors.push(err.message));
    page.on("response", r => { if (r.status() >= 400) errors.push(r.status() + " " + r.url()); });
    const shot = async (id, fullPage=false) => {
      if (output) await page.screenshot({ path: path.join(output, id + ".png"), fullPage, animations:"disabled" });
    };
    const click = s => page.locator(s).click();
    const layout = async () => {
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth - innerWidth;
      });
      assert.ok(overflow <= 1, "Overflow by " + overflow + "px at " + page.viewportSize().width);
    };
    // Observe the real buffers and offsets without changing how audio is scheduled.
    await page.addInitScript(() => {
      window.notesPlayed = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(when, offset, length) {
        const rate = this.buffer.sampleRate;
        const samples = this.buffer.getChannelData(0).subarray(offset * rate, (offset + .6) * rate);
        const peak = samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
        window.notesPlayed.push({ when, offset, length, peak });
        return start.apply(this, arguments);
      };
    });
    let filmRequests = 0;
    page.on("request", req => { if (req.url().endsWith(".mp4")) filmRequests++; });
    await page.goto(base, { waitUntil:"load" });
    await page.waitForSelector("#keys button");
    const film = page.locator("#replies");
    assert.ok(await film.evaluate(v => v.paused && v.preload === "none" && !v.autoplay && v.controls && v.playsInline));
    const poster = await page.request.get(await film.evaluate(v => v.poster));
    assert.ok(poster.ok());
    const editLink = page.locator("#string-film a[download]");
    const replies = await page.request.get(await editLink.evaluate(a => a.href));
    assert.ok(replies.ok());
    const piece = await replies.json();
    assert.equal(piece.bpm, 96);
    assert.deepEqual(piece.markers, [0, 2, 4]);
    assert.deepEqual(piece.sections, ["Concert harp", "Guzheng", "Guqin"]);
    assert.equal(piece.events.length, 83);
    const example = await page.locator('#part5 a[download]').getAttribute("href");
    const score = await page.request.get(new URL(example,base).href);
    assert.ok(score.ok());
    const mascot = page.locator(".wordmark img");
    assert.equal(await mascot.count(), 2);
    assert.ok(await mascot.evaluateAll(nodes => nodes.every(el =>
      el.naturalWidth === 128 && el.naturalHeight === 128 && el.src.endsWith("/assets/rabbit.png"))));
    const favicon = await page.locator('link[rel="icon"]').evaluate(node => node.href);
    assert.ok(favicon.endsWith("/assets/rabbit-small.png"));
    assert.equal((await page.request.get(favicon)).status(), 200);
    const project = await score.json();
    assert.equal(project.bars.length, 8);
    assert.equal(project.parts.length, 3);
    assert.deepEqual(project.strudelBinding.partIDs, project.parts.map(part => part.id));
    const source = Buffer.from(project.strudelOriginal, "base64").toString("utf8");
    assert.match(source, /^\/\/ Bunla cycles 8\n/);
    assert.equal(project.strudelBinding.cycles, 8);
    assert.match(source, /f#5/);
    assert.ok(source.includes('.s("pipa")'));
    assert.equal(await page.locator("#song").evaluate(el => el.paused), true);
    for (const lang of ["zh", "en"]) {
      if (lang === "en") await click("#lang");
      assert.match(await page.title(), /^Bunla Studio · /);
      assert.equal(await page.locator("#top").getAttribute("aria-label"), "Bunla Studio");
      assert.equal(await page.locator("#film-title").innerText(), lang === "en" ? "Three replies" : "三声应答");
      assert.match(await page.locator('[data-cue="5"]').getAttribute("aria-label"), lang === "en" ? /Play from Guzheng/ : /从古筝开始播放/);
      assert.doesNotMatch(await page.locator("body").innerText(), /bandroom/i);
      assert.ok(await page.locator(".wordmark").evaluateAll(marks => marks.every(mark =>
        mark.textContent.trim() === "Bunla Studio" && mark.getAttribute("aria-label") === "Bunla Studio")));
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), "https://budlion.github.io/bunla-studio/");
      assert.equal(await page.locator('meta[property="og:url"]').getAttribute("content"), "https://budlion.github.io/bunla-studio/");
      assert.ok(await page.locator('a[href^="https://github.com/"]').evaluateAll(links =>
        links.length >= 8 && links.every(link => /^\/budlion\/bunla-studio(\/|$)/.test(link.pathname))));
      assert.match(await page.locator("#get-title").innerText(), lang === "en" ? /3\.2 preview/ : /3\.2 预览版/);
      assert.equal(await page.locator('meta[name="theme-color"]').getAttribute("content"), "#232044");
      assert.equal(await page.locator("html").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(35, 32, 68)");
      assert.equal(await page.locator("#toggle").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(138, 241, 213)");
      const download = page.locator("#download");
      const details = await download.innerText();
      assert.match(details, /arm64/);
      assert.match(details, lang === "en" ? /Apple silicon only/ : /仅支持 Apple 芯片/);
      assert.match(details, lang === "en" ? /seven days/ : /七天/);
      assert.doesNotMatch(details, /Intel|universal|Rosetta/i);
      assert.match(await download.locator(".files a").first().getAttribute("href"), /actions.*branch%3Amain/);
      assert.ok(await page.locator(".guide").evaluateAll(links => links.every(l => l.href.includes("/main/docs/"))));
      for (const [width,height] of [[1440,950],[1280,800],[1024,768],[931,820],[834,1194],[768,1024],[390,844],[320,640]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(() => window.scrollTo(0,0));
        await page.waitForFunction(() => document.querySelector(".sleeve img:not([hidden])").naturalWidth > 0);
        await page.mouse.move(2,2);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        await layout();
        assert.ok(await page.locator("#top .studio-name").isVisible(), "Full wordmark at " + width);
        await shot(lang + "-" + width);
        if (output && [390,1280].includes(width)) {
          await download.screenshot({path:path.join(output, "builds-" + lang + "-" + width + ".png")});
          await page.locator("#string-film").screenshot({path:path.join(output, "strings-" + lang + "-" + width + ".png")});
        }
      }
    }
    await page.setViewportSize({width:1440,height:950});
    await click("#lang");
    await page.locator("#studio").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector("#screen").naturalWidth > 0);
    await shot("studio");
    await page.locator("#playground").scrollIntoViewIfNeeded();
    await shot("practice");
    await shot("page",true);
    console.log("8 widths × 2 languages, silent on arrival");
    assert.equal(filmRequests, 0, "No video request before play");
    const ready = () => page.waitForFunction(() => {
      const a = document.querySelector("#song");
      return !a.paused && a.currentTime > .08 && a.readyState >= 2;
    });
    const paused = () => page.locator("#song").evaluate(el => el.paused);
    await click("#toggle");
    await ready();
    await click("#lang");
    assert.equal(await paused(), false);
    assert.match(await page.locator("html").getAttribute("lang"), /^en$/);
    assert.ok(await page.locator(".guide").evaluateAll(links => links.every(l => l.href.endsWith("Studio-Guide.md"))));
    await click("#record");
    assert.ok(await paused());
    const pos = await page.locator("#seek").boundingBox();
    await page.mouse.click(pos.x + pos.width * .54, pos.y + 20);
    await page.waitForFunction(() => document.querySelector("#song").currentTime > 13);
    await click('[data-track="1"]');
    await ready();
    assert.ok(await page.locator("#song").evaluate(el => el.currentTime < 12 && el.src.endsWith("Twin.mp3")));
    assert.equal(await page.locator("#playError a").getAttribute("href"),"audio/Twin.mp3");
    await page.mouse.move(3,3);
    await page.waitForFunction(() => document.querySelector(".sleeve img:not([hidden])").naturalWidth > 0);
    await shot("twin-en");
    await click("#edition");
    await ready();
    assert.equal(await page.locator("#song").evaluate(el => el.src.endsWith("Twin-full.mp3") && el.duration > 85), true);
    const shared = await browser.newPage({locale:"en-US"});
    await shared.goto(page.url());
    assert.ok(await shared.locator("#song").evaluate(el=>el.paused && el.src.endsWith("Twin-full.mp3")));
    assert.equal(await shared.locator("#score-file").getAttribute("href"),"examples/Canon-Twin.json");
    await shared.close();
    await click('[data-track="0"]');
    await ready();
    assert.equal(await page.locator("#song").evaluate(el => el.src.endsWith("Jiangyue-full.mp3") && el.duration > 98), true);
    await page.locator("#seek").fill("72");
    await page.waitForFunction(() => document.querySelector("#elapsed").textContent.startsWith("1:"));
    await click("#lang");
    assert.ok(await page.locator("#song").evaluate(el => !el.paused && el.currentTime >= 71));
    await click("#lang");
    await click("#edition");
    await ready();
    assert.equal(await page.locator("#seek").getAttribute("max"), "30");
    for(const title of ["Jiangyue", "Twin"]){
      const resource = await page.request.get(new URL("examples/Canon-" + title + ".json", page.url()).href);
      const project = await resource.json();
      assert.equal(project.bars.length, 37);
      assert.equal(project.parts.length, 17);
      assert.equal(project.parts.reduce((n,p)=>n+p.notes.length,0), title === "Jiangyue"?2211:2822);
    }
    assert.ok((await page.locator("#score-file").getAttribute("href")).endsWith("Canon-Jiangyue.json"));
    console.log("Both full arrangements, projects, excerpt switch, minute seek and language persistence");
    await click("#phrase");
    await page.waitForFunction(() => window.notesPlayed.length >= 3);
    assert.ok(await paused());
    const first = await page.evaluate(() => window.notesPlayed.slice());
    assert.deepEqual(first.map(n => n.offset), [0,8,14]);
    assert.ok(Math.abs(first[2].when - first[1].when - 1.2) < .001);
    await click("#phrase");
    await page.evaluate(() => { window.notesPlayed.length = 0; });
    await page.locator("#playground").scrollIntoViewIfNeeded();
    for (const voice of ["piano","guzheng","guitar"]) {
      await page.evaluate(() => { window.notesPlayed.length = 0; });
      await click('[data-voice="' + voice + '"]');
      await page.waitForFunction(() => window.notesPlayed.length === 1);
      for (let i = 0; i < 13; i++) {
        await page.locator("#keys button").nth(i).click();
        await page.waitForFunction(n => window.notesPlayed.length >= n, i + 2);
      }
      const sound = await page.evaluate(() => window.notesPlayed.slice(1));
      assert.deepEqual(sound.map(n => n.offset),Array.from({length:13}, (_,i) => i*2));
      assert.ok(sound.every(n => n.peak > .01 && n.peak < 1));
    }
    await click("#beats button:nth-child(4)");
    await page.keyboard.press("f");
    assert.equal(await page.locator("#beats button:nth-child(4) span").textContent(),"Fa");
    await page.evaluate(() => { window.notesPlayed.length = 0; });
    await click("#phrase");
    await page.waitForFunction(() => window.notesPlayed.length === 4);
    await click('[data-voice="guzheng"]');
    await page.waitForFunction(() => window.notesPlayed.length === 8);
    await page.waitForSelector("#phrase:not(.on)");
    await click("#resetBar");
    assert.equal(await page.locator("#beats .rest span").textContent(),"?");
    console.log("Playback, seek, language during playback, 39 pitches, rest, keyboard, replay and reset");
    if (await film.evaluate(v => v.canPlayType('video/mp4; codecs="avc1.640020, mp4a.40.2"'))) {
      const cue = async seconds => {
        await click('[data-cue="' + seconds + '"]');
        await page.waitForFunction(s => {
          const v = document.querySelector("#replies");
          return !v.paused && !v.seeking && v.currentTime > s + .02 && v.currentTime < s + 2 &&
            document.querySelector('[data-cue][aria-current="time"]')?.dataset.cue === String(s);
        }, seconds);
      };
      await click("#toggle");
      await ready();
      await cue(5);
      assert.ok(await paused());
      assert.ok(await film.evaluate(v => v.videoWidth === 1280 && Math.abs(v.duration - 15) < .1));
      await click("#phrase");
      await page.waitForSelector("#phrase.on");
      assert.ok(await film.evaluate(v => v.paused));
      await cue(10);
      await page.waitForSelector("#phrase:not(.on)");
      await cue(0);
      await click("#toggle");
      await ready();
      assert.ok(await film.evaluate(v => v.paused));
      await film.evaluate(v => v.play());
      assert.ok(await paused());
      await film.evaluate(v => v.pause());
      console.log("Film jumps and exclusive playback across native video, record and keys");
    } else {
      console.log("H.264/AAC playback unavailable in this browser. Use BROWSER_PATH with Chrome for film playback checks.");
    }
    await page.reload();
    await page.waitForSelector("#keys button");
    assert.equal(await page.locator("html").getAttribute("lang"),"en");
    await page.goto(new URL("./", base).href);
    await page.waitForSelector("#keys button");
    assert.equal(await page.locator("html").getAttribute("lang"),"en");
    await click("#lang");
    assert.ok(!await page.locator("#advanced").evaluate(el => el.open));
    assert.equal(await page.locator("#advanced-index").evaluate(el => el.open), false);
    const search = page.locator("#lookup");
    for (const [term, id] of [["harp", "strings"], ["单旋律", "transcribe"], ["Transcribe", "transcribe"], ["Mac routing", "routing"], ["Loopback", "routing"], ["回环蓝图", "routing"]]) {
      await search.fill(term);
      assert.ok(await page.locator("#" + id).isVisible(), "Feature lookup " + term);
    }
    await search.fill("混响");
    assert.equal(await page.locator("#features .feature:visible").count(),1);
    await search.fill("sTrUdEl");
    assert.ok(await page.locator("#advanced-index").evaluate(el => el.open));
    await search.fill("unknown-field-for-test");
    assert.equal(await page.locator("#features .feature:visible").count(),0);
    await search.fill("");
    assert.equal(await page.locator("#advanced-index").evaluate(el => el.open),false);
    await click("#lang");
    await search.fill("声卡");
    assert.equal(await page.locator("#features .feature:visible").count(),1);
    await search.fill("");
    await page.locator("#features").scrollIntoViewIfNeeded();
    await shot("features-en");
    await click("#lang");
    await page.evaluate(() => document.querySelector("#features").scrollIntoView({behavior:"instant"}));
    await shot("features-zh");
    await search.fill("Strudel");
    await click('[data-jump="strudel"]');
    assert.equal(await page.locator('[data-image="strudel"]').getAttribute("aria-expanded"),"true");
    await click("#advanced summary");
    await page.waitForSelector('[data-image="largekeys"][aria-expanded="true"]');
    await search.fill("");
    await page.setViewportSize({width:834,height:1194});
    await page.evaluate(() => window.scrollTo(0,0));
    await click("#nav-toggle");
    await page.waitForSelector("#main-nav");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#nav-toggle").getAttribute("aria-expanded"),"false");
    await click("#nav-toggle");
    await click('#main-nav a[href="#features"]');
    await page.waitForFunction(() => location.hash === "#features");
    await shot("tablet-index");
    await page.setViewportSize({width:1194,height:834});
    await layout();
    assert.ok(await page.locator("#main-nav").isVisible());
    console.log("Bilingual feature search, empty state, hidden tools, links and disclosure reset");
    for (const width of [1280, 390]) {
      await page.setViewportSize({width,height:800});
      if (!await page.locator("#advanced").evaluate(el => el.open)) await click("#advanced summary");
      for (const button of await page.locator(".chapter h3 button").all()) {
        await button.click();
        await page.waitForFunction(() => {
          const image = document.querySelector("#screen");
          const name = document.querySelector('.chapter h3 button[aria-expanded="true"]').dataset.image;
          return image.currentSrc.endsWith("/" + name + ".webp") && image.naturalWidth > 0;
        });
        await layout();
        await click("#zoom");
        await page.waitForSelector("#photo[open] img");
        await page.keyboard.press("Escape");
        assert.ok(!(await page.locator("#photo").isVisible()));
      }
    }
    const phone = await browser.newPage({ locale:"zh-CN", viewport:{width:390,height:844}, isMobile:true, hasTouch:true });
    await phone.goto(base);
    await phone.waitForSelector("#keys button");
    if (output) await phone.screenshot({path:path.join(output, "phone.png")});
    await phone.tap("#nav-toggle");
    await phone.waitForSelector("#main-nav");
    if (output) await phone.screenshot({path:path.join(output,"phone-menu.png")});
    await phone.tap('#main-nav a[href="#features"]');
    assert.equal(await phone.locator("#nav-toggle").getAttribute("aria-expanded"),"false");
    await phone.waitForURL("**/#features");
    await phone.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
    await phone.tap(".play-link");
    await phone.locator("#playground").scrollIntoViewIfNeeded();
    await phone.locator("#keys button").nth(5).tap();
    await phone.waitForSelector("#keys .now");
    assert.equal(await phone.locator("#beats button:nth-child(3) span").textContent(),"Fa");
    await phone.evaluate(() => document.querySelector("#playground").scrollIntoView({behavior:"instant"}));
    if (output) await phone.screenshot({path:path.join(output,"phone-play.png")});
    await phone.close();
    console.log("Saved language, 7 chapter images and dialogs on desktop and mobile, touch input");
    if (!target) {
      const offline = await browser.newPage({locale:"zh-CN"});
      await offline.route("**/*.mp3",route => route.abort());
      await offline.route("**/*.mp4",route => route.abort());
      await offline.goto(base);
      await offline.waitForSelector("#keys button");
      await offline.click('[data-cue="5"]');
      await offline.waitForSelector("#film-error:not([hidden])");
      assert.ok(await offline.locator("#string-film a[download]").isVisible());
      await offline.click('[data-track="1"]');
      await offline.waitForSelector("#playError:not([hidden])");
      await offline.click("#phrase");
      await offline.waitForSelector("#playStatus:not([hidden])");
      await offline.unroute("**/*.mp3");
      await offline.click("#phrase");
      await offline.waitForSelector("#beats .now");
      await offline.click("#toggle");
      await offline.waitForFunction(() => document.querySelector("#song").currentTime > 0);
      assert.ok(await offline.locator("#playError").isHidden());
      await offline.close();
      console.log("Media failure and recovery");
    }
    assert.deepEqual(errors, []);
    console.log("All checks passed");
  } finally {
    await browser.close();
  }
}
run().catch(err => {
  console.error(err);
  process.exitCode = 1;
}).finally(() => server.close());

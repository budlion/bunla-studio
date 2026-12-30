const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const root = path.resolve(__dirname, "../out");
const target = process.argv[2];
const output = process.env.SCREENSHOTS;
const prefix = "/";
const types = { json:"application/json", html:"text/html", css:"text/css", js:"text/javascript", webp:"image/webp", svg:"image/svg+xml", png:"image/png", mp3:"audio/mpeg" };

types.woff2 = "font/woff2";
types.pdf = "application/pdf";
types.mp4 = "video/mp4";
types.bandroom = "application/octet-stream";
types.bin = "application/octet-stream";
types.txt = "text/plain";

// Exercise project-relative paths and media byte ranges at the origin.
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost").pathname;
  const relative = url.slice(prefix.length);
  const file = relative === "" || relative === "play/" ? relative + "index.html" : relative;
  const mime = file === "studio/engine/LICENSE" ? "text/plain" : types[path.extname(file).slice(1)];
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
    await page.waitForSelector("#keys button", {state:"attached"});
    assert.equal(await page.locator("html").getAttribute("lang"), expected);
    assert.equal(await page.locator("#lang span").innerText(), expected === "en" ? "中文" : "EN");
    assert.match(await page.title(), expected === "en" ? /Arrange, mix and play/ : /编曲、混音与乐器演奏/);
  };
  for (const [locale, expected] of [["en-US", "en"], ["ja-JP", "en"], ["zh-CN", "zh-CN"], ["zh-Hant-TW", "zh-CN"]]) {
    const reader = await browser.newPage({locale});
    await visit(reader, expected);
    if (locale === "en-US" || locale === "zh-CN") {
      // Switch away from the browser locale to exercise the forwarded preference.
      const language = expected === "en" ? "zh" : "en";
      const errors = [];
      reader.on("pageerror", error => errors.push(error.message));
      await reader.click("#lang");
      await reader.locator(".score-play").press("Enter");
      await reader.waitForURL(new URL("./play/?lang=" + language, base).href);
      await reader.waitForSelector("#bed [data-note]");
      assert.deepEqual(errors, []);
      assert.equal(await reader.locator("html").getAttribute("lang"), language === "en" ? "en" : "zh-CN");
      const stop = reader.getByRole("button", { name: language === "en" ? "Stop all notes" : "停止发声", exact: true });
      assert.equal(await stop.getAttribute("id"), "panic");
      assert.ok(await stop.isVisible());
      assert.equal(await stop.getAttribute("title"), language === "en"
        ? "Stop notes and sustain without disconnecting MIDI · Esc"
        : "停止所有发声并解除延音，保留 MIDI 连接 · Esc");
    }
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
  await visit(reader, "en", "?side=unknown&take=unknown");
  assert.ok(await reader.locator("#song").evaluate(el => el.paused && el.src.endsWith("Jiangyue.mp3")));
  await reader.close();
  console.log("Browser locale, legacy and current preferences, URL overrides and disabled storage");
}

async function run() {
  if (!target) await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = target || ("http://127.0.0.1:" + server.address().port + prefix);
  // Keep media and Web Audio clocks running without relying on a physical output device.
  const browser = await chromium.launch({ executablePath:process.env.BROWSER_PATH, args:["--mute-audio","--disable-audio-output"] });
  if (output) fs.mkdirSync(output, { recursive:true });
  try {
    console.log("Testing", base, "in Chromium", browser.version());
    if (!target) await require("./studio-icons.cjs")(browser, root);
    if (process.env.DESIGN_ONLY) {
      await require("./family.cjs")(browser,base,output);
      if (!target) await require("./download-panel.cjs")(browser,base);
      await require("./journey.cjs")(browser,base);
      return await require("./design.cjs")(browser,base,output);
    }
    await require("./audio-page.cjs")(browser, base, output);
    await require("./duet.cjs")(browser, base, output);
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
    await page.waitForSelector("#keys button", {state:"attached"});
    for (const section of await page.locator("details.more > summary").all()) await section.click();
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
      el.naturalWidth === 384 && el.naturalHeight === 384 && el.src.endsWith("/assets/rabbit.png"))));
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
    assert.equal(await page.locator("[data-track]").count(), 3);
    for (const lang of ["zh", "en"]) {
      if (lang === "en") await click("#lang");
      assert.match(await page.title(), /^Bunla · /);
      assert.match(await page.locator('[data-track="2"]').innerText(), lang === "en" ? /Three Violins/ : /三把小提琴/);
      assert.equal(await page.locator('[data-track="2"] small').innerText(), lang === "en" ? "Classical" : "古典");
      assert.equal(await page.locator("#top").getAttribute("aria-label"), "Bunla");
      assert.equal(await page.locator(".web-link").getAttribute("aria-label"), lang === "en" ? "Open Web Studio" : "打开网页编曲");
      assert.deepEqual(await page.locator("[data-studio]").evaluateAll(links => links.map(a => a.getAttribute("href"))),
        ["", "&stage=1"].map(suffix => "./studio.html?lang=" + lang + suffix), "Changing language updates every Web Studio entry");
      const play = page.locator(".family-primary[data-play-page]");
      assert.equal(await play.getAttribute("href"), "./play/?lang=" + lang);
      assert.equal(await page.locator(".play-link").getAttribute("href"), "#playground");
      assert.equal(await page.locator("#film-title").innerText(), lang === "en" ? "Three replies" : "三声应答");
      assert.match(await page.locator('[data-cue="5"]').getAttribute("aria-label"), lang === "en" ? /Play from Guzheng/ : /从古筝开始播放/);
      assert.doesNotMatch(await page.locator("body").innerText(), /bandroom/i);
      assert.ok(await page.locator(".wordmark").evaluateAll(marks => marks.every(mark =>
        mark.textContent.trim() === "Bunla" && mark.getAttribute("aria-label") === "Bunla")));
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), "https://bunla-studio.app/");
      assert.equal(await page.locator('meta[property="og:url"]').getAttribute("content"), "https://bunla-studio.app/");
      assert.ok(await page.locator('a[href^="https://github.com/"]').evaluateAll(links =>
        links.length >= 5 && links.every(link => /^\/budlion\/bunla-studio(\/|$)/.test(link.pathname))));
      assert.match(await page.locator(".download-row strong").first().textContent(), /Bunla Studio\s*\d+\.\d+\.\d+/);
      assert.equal(await page.locator('meta[name="theme-color"]').getAttribute("content"), "#232044");
      assert.equal(await page.locator("html").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(35, 32, 68)");
      assert.equal(await page.locator("#toggle").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(138, 241, 213)");
      const companion = page.locator("#bunla-audio");
      assert.equal(await companion.locator("h2").innerText(),"Bunla Audio");
      assert.equal(new URL(await companion.locator(".family-primary").evaluate(a=>a.href)).hash,"#mixer");
      assert.equal(await companion.locator("video").count(),0);
      await click(".get-small");
      const download = page.locator("#download");
      const details = await download.innerText();
      assert.match(details, /arm64/);
      assert.match(details, lang === "en" ? /Apple silicon only/ : /仅支持 Apple 芯片/);
      assert.match(details, lang === "en" ? /Offline scores and guides/ : /离线工程与手册/);
      assert.doesNotMatch(details, /Intel|universal|Rosetta/i);
      const release = "https://github.com/budlion/bunla-studio/releases/";
      const [,version,trust] = fs.readFileSync(path.join(root,"SHA256SUMS.txt"),"utf8")
        .match(/Bunla-Studio-(.+)-macOS-arm64-(signed|unsigned)\.zip$/m);
      const asset = "/download/v" + version + "/Bunla-Studio-" + version;
      const mac = asset + "-macOS-arm64-" + trust + ".zip";
      assert.deepEqual(await page.locator(".studio-zip").evaluateAll(links => links.map(a=>a.getAttribute("href"))),[mac]);
      if (trust==="signed") {
        assert.match(details, lang==="en" ? /notarized by Apple/i : /通过 Apple 公证/);
        assert.equal(await download.locator(".trust").count(),1);
      } else {
        assert.match(details, lang==="en" ? /unsigned and unnotarized/ : /未签名、未公证/);
      }
      assert.equal(await download.locator('a[href$="docs-and-skill.zip"]').getAttribute("href"), asset + "-docs-and-skill.zip");
      assert.equal(await download.locator(".studio-release").getAttribute("href"), release + "tag/v" + version);
      await page.keyboard.press("Escape");
      assert.ok(await page.locator(".guide").evaluateAll(links => links.every(l => l.href.endsWith(".pdf"))));
      for (const [width,height] of [[1440,950],[1280,800],[1024,768],[931,820],[834,1194],[768,1024],[390,844],[320,640]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(() => window.scrollTo(0,0));
        await page.waitForFunction(() => document.querySelector(".sleeve img:not([hidden])").naturalWidth > 0);
        await page.mouse.move(2,2);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        await layout();
        if (width <= 430) {
          assert.ok(await page.locator(".get-small").evaluate(a => {
            const box = a.getBoundingClientRect();
            return box.height >= 44 && box.width >= 44 && box.bottom <= innerHeight &&
              box.left >= document.querySelector("#lang").getBoundingClientRect().right &&
              box.right <= document.querySelector("#nav-toggle").getBoundingClientRect().left &&
              document.querySelector(".wordmark").getBoundingClientRect().right <=
                document.querySelector("#lang").getBoundingClientRect().left;
          }), "Download stays available beside the language button at " + width);
        }
        await page.locator("#start-duet").evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
        assert.ok(await page.locator("#start-duet").evaluate(a => {
          const rect = a.getBoundingClientRect();
          return rect.top >= 0 && rect.bottom <= innerHeight && rect.height >= 44;
        }), "Duet link in practice section at " + width);
        assert.ok(await page.locator("[data-track]").evaluateAll(buttons => buttons.every(button => {
          const box = button.getBoundingClientRect();
          return box.height >= 44 && [...button.children].every(child => {
            const part = child.getBoundingClientRect();
            return part.width > 0 && part.left >= box.left - 1 && part.right <= box.right + 1 &&
              part.height <= parseFloat(getComputedStyle(child).lineHeight) + 2;
          });
        })), "Three readable track names and genres in " + lang + " at " + width);
        assert.ok(await page.locator("#top .letters").isVisible(), "Full wordmark at " + width);
        await shot(lang + "-" + width);
        if (output && [390,1280].includes(width)) {
          await click(".get-small");
          await download.screenshot({path:path.join(output, "builds-" + lang + "-" + width + ".png")});
          await page.keyboard.press("Escape");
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
    const projectLinks = new Map();
    const rememberProject = async title => {
      const link = await page.locator("#score-file[download]").evaluate(el => el.href);
      assert.equal(link, new URL("examples/Canon-" + title + ".json", page.url()).href);
      projectLinks.set(title, link);
    };
    const waveforms = new Set();
    async function checkWave(index) {
      const waveform = await page.locator("#peaks").getAttribute("d");
      const peaks = await page.evaluate(async i => (await import(new URL("./waveforms.js?v=3", document.baseURI).href)).waves[i], index);
      assert.equal(peaks.length, 110);
      assert.deepEqual([...waveform.matchAll(/v([\d.]+)/g)].map(match => Math.round(Number(match[1]) / .56)), peaks);
      waveforms.add(waveform);
    }
    await checkWave(0);
    await rememberProject("Jiangyue");
    await click("#toggle");
    await ready();
    await click("#lang");
    assert.equal(await paused(), false);
    assert.match(await page.locator("html").getAttribute("lang"), /^en$/);
    assert.ok(await page.locator(".guide").evaluateAll(links => links.every(l => l.href.endsWith("Bunla-Studio-Guide-en.pdf"))));
    await click("#record");
    assert.ok(await paused());
    const seek = page.locator("#seek");
    const pos = await seek.boundingBox();
    await seek.click({position:{x:pos.width * .54,y:pos.height / 2}});
    await page.waitForFunction(() => document.querySelector("#song").currentTime > 13);
    await page.evaluate(() => history.replaceState(null, "", "#studio"));
    await click('[data-track="1"]');
    assert.equal(new URL(page.url()).hash,"#listen");
    await ready();
    assert.ok(await page.locator("#song").evaluate(el => el.currentTime < 12 && el.src.endsWith("Twin.mp3")));
    assert.equal(await page.locator("#playError a").getAttribute("href"),"audio/Twin.mp3");
    await checkWave(1);
    await page.mouse.move(3,3);
    await page.waitForFunction(() => document.querySelector(".sleeve img:not([hidden])").naturalWidth > 0);
    await shot("twin-en");
    await click("#edition");
    await ready();
    assert.equal(await page.locator("#song").evaluate(el => el.src.endsWith("Twin-full.mp3") && el.duration > 85), true);
    await checkWave(4);
    await rememberProject("Twin");
    const shared = await browser.newPage({locale:"en-US"});
    await shared.goto(page.url());
    assert.ok(await shared.locator("#song").evaluate(el=>el.paused && el.src.endsWith("Twin-full.mp3")));
    assert.equal(await shared.locator("#score-file").getAttribute("href"),"examples/Canon-Twin.json");
    await click('[data-track="2"]');
    await ready();
    await checkWave(5);
    assert.ok(await page.locator("#song").evaluate(el => el.src.endsWith("Classical-full.mp3") &&
      Math.abs(el.duration - Number(document.querySelector("#seek").max)) < .1 && el.duration > 30));
    assert.equal(await page.locator("#playError a").getAttribute("href"), "audio/Classical-full.mp3");
    await rememberProject("Classical");
    assert.equal(await page.locator(".total").innerText(), "/ 4:09");
    assert.match(await page.locator("#listen-for").innerText(), /bars 3, 5 and 7/);
    assert.equal(await page.locator("#score-file").getAttribute("aria-label"), "Three Violins · Get the 5-track project");
    assert.equal(new URL(page.url()).searchParams.get("side"), "C");
    assert.equal(new URL(page.url()).searchParams.get("take"), "full");
    await shared.goto(page.url());
    await shared.waitForSelector('[data-track="2"][aria-pressed="true"]');
    assert.ok(await shared.locator("#song").evaluate(el => el.paused && !el.currentTime && el.src.endsWith("Classical-full.mp3")));
    assert.equal(await shared.locator("#toggle").getAttribute("aria-label"), "Play Three Violins");
    assert.equal(await shared.locator("#score-file").getAttribute("href"), "examples/Canon-Classical.json");
    await shared.click("#lang");
    assert.equal(await shared.locator("#record").getAttribute("aria-label"), "播放三把小提琴");
    assert.match(await shared.locator("#listen-for").innerText(), /羽管键琴/);
    await shared.locator("#open-score summary").click();
    assert.equal(await shared.locator("#score-file").innerText(), "下载 5 轨工程");
    await shared.keyboard.press("Escape");
    assert.equal(new URL(shared.url()).searchParams.get("side"), "C");
    assert.ok(await shared.locator("#song").evaluate(el => el.paused));
    await shared.close();
    await page.waitForFunction(() => document.querySelector(".sleeve img:not([hidden])").src.endsWith("classical.webp") &&
      document.querySelector(".sleeve img:not([hidden])").naturalWidth > 0);
    await page.mouse.move(3,3);
    await shot("classical-full-en");
    await page.locator("#seek").fill("193");
    await page.waitForFunction(() => document.querySelector("#song").currentTime >= 192.9 &&
      document.querySelector("#elapsed").textContent.startsWith("3:"));
    await click("#edition");
    await ready();
    await checkWave(2);
    assert.match(await page.locator("#listen-for").innerText(), /32nd notes/);
    assert.ok(await page.locator("#song").evaluate(el => el.src.endsWith("Classical.mp3") && Math.abs(el.duration - 30) < .1));
    assert.equal(new URL(page.url()).searchParams.get("side"), "C");
    assert.ok(!new URL(page.url()).searchParams.has("take"));
    assert.equal(await page.locator("#seek").getAttribute("max"), "30");
    await click("#edition");
    await ready();
    await click('[data-track="0"]');
    await ready();
    await checkWave(3);
    assert.equal(waveforms.size, 6);
    assert.ok(!new URL(page.url()).searchParams.has("side"));
    assert.equal(await page.locator("#song").evaluate(el => el.src.endsWith("Jiangyue-full.mp3") && el.duration > 98), true);
    await page.locator("#seek").fill("72");
    await page.waitForFunction(() => document.querySelector("#elapsed").textContent.startsWith("1:"));
    await click("#lang");
    assert.ok(await page.locator("#song").evaluate(el => !el.paused && el.currentTime >= 71));
    await click("#lang");
    await click("#edition");
    await ready();
    assert.equal(await page.locator("#seek").getAttribute("max"), "30");
    for (const [title, bars, parts, notes] of [
      ["Jiangyue", 37, 17, 2211],
      ["Twin", 37, 17, 2822],
      ["Classical", 57, 5, 2894]
    ]) {
      const resource = await page.request.get(projectLinks.get(title));
      assert.ok(resource.ok());
      const project = await resource.json();
      assert.equal(project.bars.length, bars);
      assert.equal(project.parts.length, parts);
      assert.equal(project.parts.reduce((n,part) => n + part.notes.length, 0), notes);
      if (title === "Classical") {
        assert.deepEqual(project.parts.map(part => part.name), ["Violin I", "Violin II", "Violin III", "Violoncello", "Cembalo"]);
        assert.deepEqual(project.parts.map(part => part.notes[0].start), [8, 16, 24, 0, 0]);
      }
    }
    assert.ok((await page.locator("#score-file").getAttribute("href")).endsWith("Canon-Jiangyue.json"));
    await page.locator("#open-score summary").click();
    assert.equal(await page.locator("#score-file").innerText(), "17-track project");
    await page.keyboard.press("Escape");
    console.log("All three arrangements, six waveforms, projects, shared links, minute seek and language persistence");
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
    await page.waitForSelector("#keys button", {state:"attached"});
    assert.equal(await page.locator("html").getAttribute("lang"),"en");
    await page.goto(new URL("./", base).href);
    await page.waitForSelector("#keys button", {state:"attached"});
    assert.equal(await page.locator("html").getAttribute("lang"),"en");
    await click("#lang");
    assert.ok(!await page.locator("#advanced").evaluate(el => el.open));
    assert.equal(await page.locator("#advanced-index").evaluate(el => el.open), false);
    await page.locator("details.more > summary").last().click();
    const search = page.locator("#lookup");
    for (const [term, id] of [["harp", "strings"], ["单旋律", "transcribe"], ["Transcribe", "transcribe"], ["Mac routing", "routing"], ["Audio routing", "routing"], ["音频路由", "routing"], ["Routing canvas", "routing"], ["路由画布", "routing"], ["Loopback", "routing"], ["回环蓝图", "routing"], ["App mixer", "routing"], ["应用混音", "routing"]]) {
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
    assert.deepEqual(await page.locator("#features .feature:visible h4").allInnerTexts(),
      ["Audio and MIDI", "Mac routing and App mixer"], "Audio interfaces support capture and routing");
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
    await click('#main-nav a[href="#try-now"]');
    await page.waitForFunction(() => location.hash === "#try-now");
    await shot("tablet-trials");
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
    await phone.waitForSelector("#keys button", {state:"attached"});
    if (output) await phone.screenshot({path:path.join(output, "phone.png")});
    await phone.tap("#nav-toggle");
    await phone.waitForSelector("#main-nav");
    if (output) await phone.screenshot({path:path.join(output,"phone-menu.png")});
    await phone.tap('#main-nav a[href="#try-now"]');
    assert.equal(await phone.locator("#nav-toggle").getAttribute("aria-expanded"),"false");
    await phone.waitForURL("**/#try-now");
    assert.equal(await phone.locator("details.studio-index").evaluate(el => el.open), false);
    await phone.tap(".play-link");
    await phone.waitForURL("**/#playground");
    await phone.locator("#playground").scrollIntoViewIfNeeded();
    await phone.locator("#keys button").nth(5).tap();
    await phone.waitForSelector("#keys .now");
    assert.equal(await phone.locator("#beats button:nth-child(3) span").textContent(),"Fa");
    await phone.evaluate(() => document.querySelector("#playground").scrollIntoView({behavior:"instant"}));
    if (output) await phone.screenshot({path:path.join(output,"phone-play.png")});
    await phone.setViewportSize({width:320,height:640});
    await phone.goto(new URL("./?side=C&take=full#listen", base).href);
    await phone.waitForSelector('[data-track="2"][aria-pressed="true"]');
    assert.ok(await phone.locator("#song").evaluate(el => el.paused && el.src.endsWith("Classical-full.mp3")));
    if (output) await phone.locator("#listen").screenshot({path:path.join(output,"classical-zh-320.png")});
    await phone.tap("#edition");
    await phone.waitForFunction(() => document.querySelector("#song").currentTime > .05);
    assert.equal(new URL(phone.url()).hash, "#listen");
    assert.equal(new URL(phone.url()).searchParams.get("side"), "C");
    assert.ok(!new URL(phone.url()).searchParams.has("take"));
    await phone.tap('[data-track="0"]');
    await phone.tap('[data-track="2"]');
    await phone.waitForFunction(() => document.querySelector("#song").currentTime > .05 &&
      document.querySelector("#song").src.endsWith("Classical.mp3"));
    await phone.tap("#toggle");
    assert.ok(await phone.locator("#song").evaluate(el => el.paused));
    await phone.reload();
    await phone.waitForSelector('[data-track="2"][aria-pressed="true"]');
    assert.ok(await phone.locator("#song").evaluate(el => el.paused && el.src.endsWith("Classical.mp3")));
    await phone.close();
    console.log("Saved language, 7 chapter images and dialogs on desktop and mobile, touch input");
    if (!target) {
      const offline = await browser.newPage({locale:"zh-CN"});
      await offline.route("**/*.mp3",route => route.abort());
      await offline.route("**/*.mp4",route => route.abort());
      await offline.goto(base);
      await offline.waitForSelector("#keys button", {state:"attached"});
      await offline.locator("details.more > summary").first().click();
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
}).finally(() => {
  server.close();
  server.closeAllConnections?.();
});

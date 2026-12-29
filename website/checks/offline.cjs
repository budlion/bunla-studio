/* Run from website/ with node checks/offline.cjs. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const { chromium } = require("playwright");

const source = path.resolve(__dirname, "..");
const chromiumOptions = {executablePath:process.env.BROWSER_PATH,
  args:["--mute-audio","--disable-audio-output"]};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bunla-offline-"));
const python = process.env.PYTHON || "python3";
const run = (dir, ...args) => execFileSync(python, args, { cwd:dir, stdio:"pipe" });
const prefix = "/bunla-studio/studio/";
const ready = (page, key = "ready") => page.waitForFunction(
  value => window.state === value, key, {timeout:17000}
);
const mime = {
  ".js":"text/javascript", ".wasm":"application/wasm", ".bin":"application/octet-stream",
  ".css":"text/css", ".png":"image/png", ".webmanifest":"application/manifest+json", ".html":"text/html"
};

async function listen(root, port = 0) {
  const server = http.createServer((request, response) => {
    const key = new URL(request.url, "http://localhost").pathname;
    const name = key === prefix ? "index.html" : key.slice(prefix.length);
    const filename = path.join(root, "studio", name);
    const launcher = key.split("/").at(-1);
    if (["studio.html","studio-link.js"].includes(launcher) && key === "/bunla-studio/"+launcher) {
      response.writeHead(200,{"Content-Type":mime[path.extname(launcher)],"Cache-Control":"no-store"});
      return fs.createReadStream(path.join(source,"public",launcher)).pipe(response);
    }
    if (key === prefix + "index.html") return response.writeHead(308,{Location:prefix}).end();
    if (key === "/unrelated") return response.end("other site");
    if (request.method !== "GET") return response.writeHead(405).end();
    if (!key.startsWith(prefix) || name.includes("..") || !fs.existsSync(filename)) {
      return response.writeHead(404).end();
    }
    const type = mime[path.extname(name)] || "application/octet-stream";
    response.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store"});
    fs.createReadStream(filename).pipe(response);
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return server;
}

async function close(server) {
  if (!server.listening) return;
  const closed = once(server, "close");
  server.close();
  server.closeAllConnections?.();
  await closed;
}

function fixture() {
  const dir = path.join(tmp, "lifecycle");
  const studio = path.join(dir,"studio");
  fs.mkdirSync(path.join(studio,"engine"), {recursive:true});
  fs.mkdirSync(path.join(dir,"scripts"));
  fs.copyFileSync(path.join(source,"scripts","offline.py"),path.join(dir,"scripts","offline.py"));
  for (const name of ["sw.js", "manifest.webmanifest", "offline.js", "icons"]) {
    fs.cpSync(path.join(source,"studio",name),path.join(studio,name),{recursive:true});
  }
  // Simulate a slow verification. Pause one scan after it reads the last
  // asset so the next request arrives after eviction but before that reply.
  fs.appendFileSync(path.join(studio,"sw.js"),`
const scan = prepare;
let pause, releaseScan;
self.addEventListener("message",event=>{
  if(event.data==="hold-scan") pause=event.ports[0];
  if(event.data==="bunla:check" && releaseScan) {
    releaseScan();
    releaseScan=null;
  }
});
prepare=async function(){
  await scan();
  if(!pause)return;
  const port=pause;
  pause=null;
  await new Promise(resolve=>{
    releaseScan=resolve;
    port.postMessage("scanned");
  });
};
`);
  fs.writeFileSync(path.join(studio,"index.html"),'<meta charset="utf-8"><script type="module" src="./app.js"></script><textarea>Untitled</textarea>');
  fs.writeFileSync(path.join(studio,"app.js"),'import {startOffline} from "./offline.js";window.rev=1;window.events=[];startOffline(s=>{window.state=s;window.events.push(s)});');
  for (const file of ["rabbit.png", "score.js", "presets.js", "canon-data.js", "engine/tempo.js", "ui.js", "views.js", "pattern.js",
                       "live-score.css", "live-score.js", "live-score-import.js", "live-score-pdf.js", "live-score-follow.js", "live-score-repertoire.js", "pdf-engine.js",
                       "library.js", "board.js", "board-editor.js", "engine/engine.js", "engine/core.js", "engine/processor.js",
                       "engine/export.js", "engine/bank.bin", "engine/instruments.js", "stage.js", "stage-midi.js", "stage-keys.js", "stage-strings.js", "stage-winds.js", "stage-drums.js",
            "automation.js", "automation.css", "analysis.js", "meter.js", "mix-desk.js", "scenes.js", "mixer.js", "mixer.css", "fx-graph.js", "fx-graph.css", "fx-rig.js", "engine/LICENSE", "engine/NOTICE.txt",
                       "engine/FluidR3-License.txt"]) {
    fs.writeFileSync(path.join(studio,file),"fixture");
  }
  fs.writeFileSync(path.join(studio,"engine","engine.wasm"),Buffer.from("0061736d01000000","hex"));
  fs.writeFileSync(path.join(studio,"style.css"),"body {color:white}");
  fs.writeFileSync(path.join(studio,"engine","core.js"),"export const rev=1");
  fs.writeFileSync(path.join(studio,"engine","export.js"),'import {rev} from "./core.js";postMessage([1,rev])');
  run(dir,"scripts/offline.py","build");
  return dir;
}

async function update(page, expected) {
  return page.evaluate(async expected => {
    const reg = await navigator.serviceWorker.ready;
    const result = new Promise(resolve => reg.addEventListener("updatefound", () => {
      const candidate = reg.installing;
      candidate.addEventListener("statechange", () => {
        if (candidate.state === expected || candidate.state === "redundant") resolve(candidate.state);
      });
    },{once:true}));
    await reg.update();
    return Promise.race([result,new Promise(resolve=>setTimeout(()=>resolve("timeout"),12000))]);
  },expected);
}

async function lifecycle(browser) {
  const dir = fixture();
  let server = await listen(dir);
  const port = server.address().port;
  const addr = "http://127.0.0.1:" + port + prefix;
  const app = path.join(dir,"studio","app.js");
  const css = path.join(dir,"studio","style.css");
  const context = await browser.newContext();
  try {
    let page = await context.newPage();
    const initial = fs.readFileSync(css);
    fs.writeFileSync(css,"invalid release");
    await page.goto(addr);
    await ready(page,"error");
    assert.equal(await page.evaluate(()=>events.includes("ready")),false);
    fs.writeFileSync(css,initial);
    await page.reload();
    await ready(page);
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    assert.equal(await page.evaluate(()=>navigator.serviceWorker.ready.then(r=>r.scope)),addr);
    assert.equal(await page.evaluate(()=>fetch("/unrelated").then(r=>r.text())),"other site");
    assert.equal(await page.evaluate(()=>fetch("./app.js",{method:"POST"}).then(r=>r.status)),405);
    await page.evaluate(async () => {
      const untouched = await caches.open("bunla-web:another-studio:1");
      await untouched.put("/unrelated",new Response("keep"));
    });
    await close(server);
    await context.setOffline(true);
    await page.goto(addr+"index.html?lang=zh");
    await ready(page);
    await page.goto(addr+"?lang=en");
    await ready(page);
    assert.equal(await page.evaluate(async()=>WebAssembly.validate(await (await fetch("./engine/engine.wasm")).arrayBuffer())),true);
    await page.evaluate(async () => {
      const worker=(await navigator.serviceWorker.ready).active;
      const gate=new MessageChannel(), first=new MessageChannel();
      const done=new Promise(resolve=>gate.port1.onmessage=resolve);
      worker.postMessage("hold-scan",[gate.port2]);
      worker.postMessage("bunla:check",[first.port2]);
      await Promise.race([done,new Promise((_,reject)=>setTimeout(()=>reject(Error("Cache scan did not reach the test barrier")),10000))]);
      const key = (await caches.keys()).find(k=>k.startsWith("bunla-web:")&&!k.includes("another-studio"));
      if (!await (await caches.open(key)).delete("./engine/engine.wasm")) throw Error("Missing cached engine");
      window.dispatchEvent(new Event("offline"));
    });
    await ready(page,"error");
    server = await listen(dir,port);
    await context.setOffline(false);
    await ready(page);
    await page.fill("textarea","An unsaved score");
    fs.writeFileSync(app,fs.readFileSync(app,"utf8").replace("rev=1","rev=2"));
    fs.writeFileSync(path.join(dir,"studio","engine","core.js"),"export const rev=2");
    fs.writeFileSync(path.join(dir,"studio","engine","export.js"),'import {rev} from "./core.js";postMessage([2,rev])');
    assert.throws(()=>run(dir,"scripts/offline.py","check"),/Stale Studio cache manifest/);
    run(dir,"scripts/offline.py","build");
    fs.writeFileSync(css,"bad edge response");
    assert.equal(await update(page,"redundant"),"redundant");
    assert.match(await page.evaluate(()=>fetch("./app.js").then(r=>r.text())),/rev=1/);
    fs.writeFileSync(css,initial);
    assert.equal(await update(page,"activated"),"activated");
    await ready(page,"update");
    assert.equal(await page.inputValue("textarea"),"An unsaved score");
    assert.equal(await page.evaluate(()=>rev),1);
    const second = await context.newPage();
    await second.goto(addr);
    await ready(second);
    assert.equal(await second.evaluate(()=>rev),2);
    // Check routing after the browser recycles the worker, with no network
    // fallback for lazy modules in either document.
    const cdp=await context.newCDPSession(page);
    await cdp.send("ServiceWorker.enable");
    await cdp.send("ServiceWorker.stopAllWorkers");
    await cdp.detach();
    await context.setOffline(true);
    assert.match(await page.evaluate(()=>fetch("./app.js").then(r=>r.text())),/rev=1/);
    assert.equal(await page.inputValue("textarea"),"An unsaved score");
    const modules=p=>p.evaluate(()=>new Promise((resolve,reject)=>{
      const worker=new Worker("./engine/export.js",{type:"module"});
      worker.onmessage=e=>{worker.terminate();resolve(e.data);};
      worker.onerror=e=>reject(Error(e.message));
    }));
    assert.deepEqual(await modules(page),[1,1]);
    assert.deepEqual(await modules(second),[2,2]);
    await context.setOffline(false);
    await second.close();
    await page.close();
    page = await context.newPage();
    await page.goto(addr);
    await ready(page);
    assert.equal(await page.evaluate(()=>rev),2);
    assert.deepEqual(await page.evaluate(async()=>[
      (await caches.keys()).filter(k=>k.startsWith("bunla-web:")&&!k.includes("another-studio")).length,
      await (await (await caches.open("bunla-web:another-studio:1")).match("/unrelated")).text()
    ]),[2,"keep"]);
    console.log("PASS cold failure, repair, offline refresh, locale URLs, missing bytes, stale worker, two-tab update and cache isolation");
  } finally {
    await context.close();
    await close(server);
  }
}

async function versions(browser) {
  const dir = path.join(tmp, "versions"), studio = path.join(dir, "studio");
  fs.cpSync(path.join(source,"studio"),studio,{recursive:true});
  fs.mkdirSync(path.join(dir,"scripts"));
  fs.copyFileSync(path.join(source,"scripts","offline.py"),path.join(dir,"scripts","offline.py"));
  const app = path.join(studio,"app.js"), worker = path.join(studio,"sw.js");
  const code = fs.readFileSync(app,"utf8"), updater = fs.readFileSync(worker,"utf8");
  function publish(n) {
    const gate=n===1?`if (sessionStorage.getItem("delay-start")) {
      sessionStorage.removeItem("delay-start");
      await new Promise(resolve => window.completeStartup = resolve);
    }\n`:"";
    fs.writeFileSync(app,gate+code+"\nwindow.rev="+n+";\n");
    run(dir,"scripts/offline.py","build");
  }
  // Simulate a previously installed cache-first worker with neither the new
  // sessions metadata nor an activation command in its page.
  fs.writeFileSync(worker,`
const base=self.registration.scope;
const name="bunla-web:"+encodeURIComponent(base)+":legacy";
self.addEventListener("install",e=>e.waitUntil(caches.open(name).then(c=>c.add("./app.js"))));
self.addEventListener("activate", e=>e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e=>e.respondWith((async()=>{
  const url=new URL(e.request.url);
  url.search="";
  return await (await caches.open(name)).match(url.href===base?base+"index.html":url.href)||fetch(e.request);
})()));
`);
  fs.writeFileSync(app,'window.rev=0;navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"});');
  const server=await listen(dir);
  const addr="http://127.0.0.1:"+server.address().port+prefix+"?lang=en";
  const context=await browser.newContext();
  const errors=[];
  context.on("page",page=>page.on("pageerror",e=>errors.push(e.message)));
  try {
    const page=await context.newPage();
    page.setDefaultTimeout(16000);
    const click=action=>page.locator('[data-act="'+action+'"]').first().click();
    const version=n=>page.waitForFunction(n=>window.rev===n,n);
    const offered=p=>p.waitForSelector('[data-act=offline][data-state=update]');
    await page.goto(addr);
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    // Leave the replacement installed but waiting, as observed on the previous
    // live build. The launcher outside /studio/ must complete the handover.
    const deferred=updater.replaceAll("self.skipWaiting();","Promise.resolve();");
    assert.notEqual(deferred,updater);
    fs.writeFileSync(worker,deferred);
    publish(1);
    const recovery=await context.newPage();
    await recovery.goto(new URL("../studio.html?lang=en",addr).href);
    await recovery.waitForFunction(()=>window.rev===1);
    await studioReady(recovery);
    await recovery.close();
    await version(0);
    assert.match(await page.evaluate(()=>fetch("./app.js").then(r=>r.text())),/window.rev=0/);
    await page.reload();
    await version(1);
    await studioReady(page);
    fs.writeFileSync(worker,updater);
    publish(2);
    // Force a navigation update in the middle of boot. Replacing a controller
    // before its page has loaded all imports can abort the module graph.
    await page.evaluate(()=>sessionStorage.setItem("delay-start","1"));
    await page.reload({waitUntil:"commit"});
    await page.waitForFunction(()=>typeof window.completeStartup==="function");
    await page.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update();});
    await page.waitForFunction(async()=>(await navigator.serviceWorker.ready).waiting?.state==="installed");
    assert.equal(await page.evaluate(()=>window.rev),undefined);
    await page.evaluate(()=>window.completeStartup());
    await version(2);
    await studioReady(page);
    assert.equal(page.url(),addr);
    console.log("PASS legacy worker migration and unattended single-tab refresh");

    const second=await context.newPage();
    await second.goto(addr.replace("lang=en","lang=zh"));
    await studioReady(second);
    publish(3);
    await page.evaluate(()=>window.dispatchEvent(new Event("online")));
    await Promise.all([offered(page),offered(second)]);
    await version(2);
    assert.equal(await second.evaluate(()=>rev),2);
    await second.click('[data-act=offline]');
    assert.equal(await second.textContent('[data-act=update]'),"立即更新");
    assert.equal(await second.textContent('[data-act=retry]'),"检查更新");
    await second.close();

    await click("faster");
    await page.waitForFunction(()=>document.querySelector("#saved").textContent==="Saved locally");
    const tempo=await page.inputValue("#bpm");
    await click("tab:code");
    await page.fill("#pattern",'note("d4 e4")');
    await click("play");
    await page.waitForSelector("body.playing");
    await click("offline");
    assert.match(await page.textContent("#build"),/Build [0-9a-f]{8} → [0-9a-f]{8}/);
    await click("update");
    await page.waitForSelector(".dialog-warning");
    await page.waitForSelector("body.playing");
    await click("close");
    await click("play");
    await click("offline");
    await click("update");
    await version(3);
    await studioReady(page);
    assert.equal(await page.inputValue("#bpm"),tempo);
    await click("tab:code");
    assert.equal(await page.inputValue("#pattern"),'note("d4 e4")');
    console.log("PASS two active tabs, bilingual update actions, playback guard, saved project and Pattern draft");

    await click("record");
    await page.waitForSelector("body.recording");
    publish(4);
    await page.waitForTimeout(1100);
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await offered(page);
    await page.waitForSelector("body.recording");
    await version(3);
    await click("play");
    await click("tab:code");
    await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw Error("full");};});
    await page.fill("#pattern","unsaved pattern");
    await click("offline");
    const prior=await page.textContent("#build");
    publish(5);
    await click("retry");
    await page.waitForFunction(prior=>{
      const status=document.querySelector("#build").textContent;
      return status.includes("Update ready")&&status!==prior;
    },prior);
    await click("update");
    await page.waitForSelector(".dialog-warning");
    assert.equal(await page.inputValue("#pattern"),"unsaved pattern");
    await version(3);
    assert.match(await page.evaluate(()=>fetch("./app.js").then(r=>r.text())),/window.rev=3/);
    assert.deepEqual(errors,[]);
    console.log("PASS recording guard, focus, manual check, unsaved draft and pinned older build");
  } finally {
    await context.close();
    await close(server);
  }
}

function watchRequests(context, base) {
  const errors = [];
  context.on("page", page => page.on("pageerror", e => errors.push(e.message.slice(0,250))));
  context.on("request", request => {
    const url = request.url();
    if (!url.startsWith(base) && !/^(blob|data):/.test(url)) {
      errors.push("Unexpected request: " + url.slice(0,130));
    }
  });
  return () => assert.deepEqual(errors,[]);
}

async function studioReady(page, portable=false) {
  await page.waitForFunction(portable => {
    const badge = document.querySelector('[data-act="offline"]');
    const target = portable ? /Portable|便携版/ : /Offline ready|已可离线/;
    return badge && target.test(badge.title + " " + badge.textContent)
        && document.getElementById("bpm").value;
  },portable,{timeout:20000});
  assert(await page.evaluate(() => [...document.images].every(image=>image.naturalWidth>0)));
}

async function exercise(page) {
  const click = action => page.locator('[data-act="'+action+'"]').click();
  const tempo = async () => Number(await page.inputValue("#bpm"));
  assert.equal(await page.textContent("#title"),"Twin Echoes • Canon in D");
  assert.equal(await page.locator(".lane").count(),17);
  await click("projects");
  for (const id of ["twin","jiangyue","classical"]) assert.equal(await page.locator('[data-act="lesson:'+id+'"]').count(),1);
  await page.locator("#modal header button").click();
  const initial = await tempo();
  await click("faster");
  const after = await tempo();
  assert(after > initial);
  await click("undo");
  assert.equal(await tempo(),initial);
  await click("redo");
  assert.equal(await tempo(),after);
  // The first user gesture that requests real DSP happens after disconnection.
  const before = await page.textContent("#clock");
  await click("play");
  await page.waitForFunction(t=>document.querySelector("#clock").textContent!==t,before);
  await click("play");
  await click("export");
  const [download] = await Promise.all([
    page.waitForEvent("download", {timeout:30000}),
    page.locator('#modal button').filter({hasText:/WAV/i}).click()
  ]);
  const audio = fs.readFileSync(await download.path());
  assert.equal(audio.toString("ascii",0,4),"RIFF");
  assert.equal(audio.toString("ascii",8,12),"WAVE");
  assert.equal(audio.readUInt32LE(24),48000);
  assert.equal(audio.readUInt32LE(4),audio.byteLength-8);
  assert(audio.byteLength > 48000 * 4);
  const pcm = new Int16Array(audio.buffer,audio.byteOffset+44,(audio.byteLength-44)/2);
  assert(pcm.some(s=>Math.abs(s)>250),"WAV contains no audible notes");
  return after;
}

async function localServer() {
  const zip = path.join(tmp,"Web.zip");
  run(source,"scripts/offline.py","check");
  run(source,"scripts/offline.py","pack",zip);
  run(tmp,"-m","zipfile","-e",zip,tmp);
  const cwd = path.join(tmp,"Bunla-Studio-Web");
  const digests = JSON.parse(fs.readFileSync(path.join(cwd,"Files.json"),"utf8"));
  for (const [file,digest] of Object.entries(digests)) {
    const bytes = fs.readFileSync(path.join(cwd,file));
    assert.equal(require("node:crypto").createHash("sha256").update(bytes).digest("hex"),digest);
  }
  for (const note of ["README.md","LICENSE","NOTICE","THIRD_PARTY_NOTICES.md","studio/engine/NOTICE.txt"]) {
    assert(fs.statSync(path.join(cwd,note)).size>0,note);
  }
  for (const file of ["LICENSE","NOTICE","THIRD_PARTY_NOTICES.md","Art/FluidR3-License.txt"]) {
    assert.deepEqual(fs.readFileSync(path.join(cwd,file)),fs.readFileSync(path.join(source,"public",file)));
  }
  const child = spawn(python,["run.py","--port","0","--no-open"],{cwd,stdio:["ignore","pipe","inherit"]});
  const exit = once(child,"exit");
  const stop = async () => {
    if (child.exitCode===null && child.signalCode===null) child.kill();
    await exit;
  };
  const output = await Promise.race([once(child.stdout,"data"),exit.then(()=>null)]);
  if (!output) throw Error("ZIP runner did not launch");
  const addr = String(output[0]).split(/\r?\n/)[0];
  if (!/^http:\/\/127\.0\.0\.1:\d+\/studio\/$/.test(addr)) {
    await stop();
    throw Error("Unexpected ZIP URL: "+addr);
  }
  return {addr,stop};
}

async function integration() {
  const {addr,stop} = await localServer();
  const profile = path.join(tmp,"browser-profile");
  const launch = offline => chromium.launchPersistentContext(profile,{
    ...chromiumOptions, locale:"en-US", offline, timeout:20000
  });
  let context;
  try {
    context = await launch(false);
    const initial = watchRequests(context,addr);
    for (const document of ["../play/","set.html","sketch.html","sessions.html","remote.html","review.html","reel.html"]) {
      const response = await context.request.get(new URL(document,addr).href);
      assert.equal(response.status(),200,document);
      assert.match(response.headers()["content-type"],/^text\/html/);
    }
    const wasm = await context.request.head(addr+"engine/engine.wasm");
    assert.equal(wasm.headers()["content-type"],"application/wasm");
    const manifest = await context.request.get(addr+"manifest.webmanifest");
    assert.equal(manifest.headers()["content-type"],"application/manifest+json");
    assert.equal(new URL((await manifest.json()).scope,addr).href,addr);
    assert.equal((await context.request.get(new URL("/run.py",addr).href)).status(),404);
    let page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(addr);
    await studioReady(page);
    assert.equal(await page.evaluate(()=>navigator.serviceWorker.ready.then(r=>r.scope)),addr);
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    const cdp = await context.newCDPSession(page);
    const {installabilityErrors} = await cdp.send("Page.getInstallabilityErrors");
    await cdp.detach();
    assert.deepEqual(installabilityErrors,[]);
    initial();
    await context.close();
    await stop();
    // Reopen the same clean test profile in a new browser process. The local
    // server is already gone, so a fresh worklet must load from Cache Storage.
    context = await launch(true);
    const check = watchRequests(context,addr);
    page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(addr+"index.html?lang=zh");
    await studioReady(page);
    assert.match(await page.locator("html").getAttribute("lang"),/^zh/);
    await page.goto(addr+"?lang=en");
    await studioReady(page);
    const after = await exercise(page);
    await page.reload();
    await studioReady(page);
    assert.equal(Number(await page.inputValue("#bpm")),after,"Edited score did not persist");
    check();
    console.log("PASS ZIP hashes, local Python runner, installability, offline browser restart, language, editing, undo/redo, audio, WAV and saved project");
  } finally {
    await stop();
    await context?.close();
  }
}

async function portable(browser, file) {
  const address = pathToFileURL(path.resolve(file)).href;
  const context = await browser.newContext({offline:true, locale:"en-US"});
  const check = watchRequests(context,address);
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(address);
    await studioReady(page,true);
    const bankBytes = fs.readFileSync(path.join(source, "studio", "engine", "bank.bin"));
    const bankHash = require("node:crypto").createHash("sha256").update(bankBytes).digest("hex");
    const bank = await page.evaluate(async () => {
      const url = window.BUNLA_ASSETS?.["engine/bank.bin"];
      if (typeof url !== "string" || !url.startsWith("blob:")) return { url };
      const res = await fetch(url);
      if (!res.ok) throw Error("Blob fetch failed: " + res.status);
      const buf = await res.arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", buf);
      const sha256 = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
      return { url, size: buf.byteLength, sha256 };
    });
    assert.equal(typeof bank.url, "string");
    assert.match(bank.url, /^blob:/);
    assert.equal(bank.size, bankBytes.byteLength);
    assert.equal(bank.sha256, bankHash);
    assert.match(await page.locator("#bunla-credits").textContent(),/FluidR3-License\.txt/);
    assert.match(await page.locator("#bunla-credits").textContent(),/studio\/engine\/NOTICE\.txt/);
    assert.match(await page.locator(".brand img").getAttribute("src"),/^data:image\/png;base64,/);
    await exercise(page);
    check();
    await page.click('[data-act="tab:stage"]');
    for (const voice of ['organ','guzheng','accordion','drums']) {
      await page.selectOption('#voice', voice);
      await page.waitForSelector('#instrument-host[data-voice="'+voice+'"] > :first-child',{state:'attached'});
      assert.ok((await page.textContent('#stage-hint')).trim().length);
    }
    await page.locator('#instrument-host [data-midi]').first().press('Enter');
    check();
    await page.click('[data-act="tab:mix"]');
    await page.click('[data-pane="master"]');
    await page.click('[data-mx="analyze"]');
    await page.waitForSelector('.mix-readings',{timeout:30000});
    await page.click('#modal [data-act="close"]');
    check();
    console.log("PASS standalone master analysis with networking disabled");
    for(const action of ["projects","lesson:scenes","ok"])await page.click('[data-act="'+action+'"]');
    await page.click('[data-pane="rooms"]');
    await page.selectOption('.mx-rooms [data-scene=edit]',"16");
    await page.click('.mx-rooms [data-scene=jump]');
    assert.equal(await page.textContent('#clock'),'05.1.1');
    await page.click('[data-pane="mix"]');
    await page.click('[data-mx=fx][data-index="0"]');
    await page.selectOption('#fx-layer [data-scene=edit]',"24");
    await page.click('#fx-layer [data-scene=jump]');
    assert.equal(await page.textContent('#clock'),'07.1.1');
    check();
    console.log("PASS portable guitar and room scene selection without a server");
    console.log("PASS portable Stage, keyboards, strings, bellows and percussion");
    console.log("PASS standalone HTML cold file:// launch with network disabled, embedded instruments, edits, audio and WAV");
  } finally { await context.close(); }
}

async function main() {
  const browser = await chromium.launch(chromiumOptions);
  try {
    await lifecycle(browser);
    await versions(browser);
    if (!process.argv.includes("--fixture")) await integration();
    const index = process.argv.indexOf("--html");
    if (index !== -1) await portable(browser,process.argv[index+1]);
  } finally { await browser.close(); }
}
main().catch(err=>{ console.error(err); process.exitCode=1; })
  .finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));

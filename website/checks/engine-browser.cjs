// SPDX-License-Identifier: Apache-2.0
// Starts a loopback page with no service worker and deliberately generic
// .wasm MIME type. All output from the test browser is muted.
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");

const pageSource = `<!doctype html><button>Play</button><script type=module>
  import {Engine} from "./engine.js";
  window.audio = new Engine();
  window.beats = [];
  window.ended = 0;
  window.score = {
    bars: 1, bpm: 220,
    tracks: [{
      voice: "guitar", reverb: 0,
      notes: [{pitch: 64, start: 0, duration: 4, velocity: 112}]
    }]
  };
  window.play = (start = 0, repeat = false) =>
    audio.play(score, start, repeat, beat => beats.push(beat), () => ended++);
  document.querySelector("button").onclick = async () => {
    const quick = audio.keyDown("quick", "guzheng", 62, 122, { reverb: 0 });
    audio.keyUp("quick");
    await quick;
    window.tap = audio.context.createAnalyser();
    audio.node.disconnect();
    audio.node.connect(tap).connect(audio.context.destination);
    window.peak = () => {
      const samples = new Float32Array(tap.fftSize);
      tap.getFloatTimeDomainData(samples);
      return Math.max(...samples.map(Math.abs));
    };
  };
</script>`;

const server = http.createServer((req, res) => {
  if (req.url === "/") return res.writeHead(200, {"Content-Type": "text/html"}).end(pageSource);
  if (req.url === "/board.js") {
    res.writeHead(200, {"Content-Type": "text/javascript"});
    return fs.createReadStream(path.join(__dirname, "../studio/board.js")).pipe(res);
  }
  if (!/^\/(?:engine\.(?:wasm|js)|bank\.bin|(?:processor|export|core|instruments|tempo)\.js)$/.test(req.url)) {
    return res.writeHead(404).end();
  }
  const filename = path.join(__dirname, "../studio/engine", req.url);
  res.writeHead(200, {
    "Content-Type": req.url.endsWith(".js") ? "text/javascript" : "application/octet-stream"
  });
  fs.createReadStream(filename).pipe(res);
});

async function run() {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH, args: ["--mute-audio", "--disable-audio-output"]
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(7000);
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.getByRole("button").click();
    await page.waitForFunction(() => window.tap && audio.ready && peak() > .02);
    await page.evaluate(async () => {
      await audio.keyDown(7, "strings", 62, 116, { reverb: 0 });
      window.pressedAt = audio.context.currentTime;
    });
    await page.waitForFunction(() => audio.context.currentTime - pressedAt > 1 && peak() > .01);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.waitForFunction(() => peak() === 0);
    await page.evaluate(async () => {
      const aborted = play();
      audio.stop();
      await Promise.all([aborted, play(3, true)]);
    });
    await page.waitForFunction(() => beats[0] >= 3 && beats.at(-1) < 2);
    await page.evaluate(() => {
      score.tracks[0].mute = true;
      audio.update(score);
    });
    await page.waitForFunction(() => peak() < .0001);
    await page.evaluate(async () => {
      await audio.audition("guzheng", 65, 98);
      await audio.audition("piano", 72, 98);
    });
    await page.waitForFunction(() => peak() > .01);
    await page.evaluate(async () => {
      audio.stop();
      score.tracks[0].mute = false;
      audio.metronome(true);
      await play(3.75, true);
      audio.loop(false);
      score.bpm = 191;
      audio.update(score);
    });
    await page.waitForFunction(() => ended === 1);
    await page.evaluate(() => audio.stop());
    await page.waitForFunction(() => peak() === 0);
    const info = await page.evaluate(async () => {
      // Metronome must be absent even when enabled for playback.
      score.tracks[0].mute = true;
      const muted = new Uint8Array(await (await audio.wav(score)).arrayBuffer());
      if (muted.slice(44).some(Boolean)) throw Error("Muted export was audible");
      score.bpm = 40;
      score.bars = 64;
      score.tracks[0].mute = false;
      score.tracks[0].notes = Array.from({length: 16384}, (_, i) =>
        ({pitch: 60 + i % 12, start: i / 64, duration: 1 / 64, velocity: 100}));
      await play(255.5, true);
      const before = beats.length;
      const start = performance.now();
      const wav = await audio.wav(score);
      const bytes = await wav.slice(0, 96044).arrayBuffer();
      const sample = new Int16Array(bytes, 44);
      const header = new DataView(bytes);
      const result = {
        size: wav.size, mime: wav.type, rate: header.getUint32(24, true), channels: header.getUint16(22, true),
        bits: header.getUint16(34, true), dataBytes: header.getUint32(40, true),
        peak: Math.max(...sample), milliseconds: Math.round(performance.now() - start),
        live: beats.length > before, ends: ended,
      };
      await audio.dispose();
      return result;
    });
    assert.equal(info.size, 44 + 4 * 48000 * 385.5);
    assert.equal(info.mime, "audio/wav");
    assert.equal(info.dataBytes, info.size - 44);
    assert.equal(info.channels, 2);
    assert.equal(info.rate, 48000);
    assert.equal(info.bits, 16);
    assert.ok(info.peak > 1000 && info.peak < 32767);
    assert.ok(info.live, "Transport should continue while the worker exports");
    assert.equal(info.ends, 1, "Cancelled and looping passes must have no end events");
    assert.deepEqual(errors, []);
    console.log("PASS Chromium", browser.version(), "worklet, cold tap, key release, blur, preview, mixer, loop, stop, seek, WAV", info);
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => { server.close(); server.closeAllConnections?.(); });

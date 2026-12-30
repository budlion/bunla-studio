// Follow the public links with temporary audio and a denied microphone. No devices required.
const assert = require('node:assert/strict');

async function wave(level) {
  await import('../studio/sketch-pcm.js');
  const samples = Float32Array.from({ length: 24000 }, (_, i) => level * Math.sin(i / 12));
  const input = { length: samples.length, sampleRate: 24000, numberOfChannels: 1, getChannelData: () => samples };
  return { name: 'test-' + level + '.wav', mimeType: 'audio/wav', buffer: Buffer.from(globalThis.SketchPCM.wav(input, 0, 1)) };
}

const exercise = {
  async sketch(page) {
    await page.setInputFiles('#audioFiles', await wave(.5));
    await page.locator('#in').waitFor();
    await page.locator('#in').press('ArrowRight');
    assert.equal(await page.textContent('#bounds'), '0.1 – 1.0 s');
  },
  async sessions(page) {
    await page.click('#sesBars [data-index="2"]');
    await page.click('#sesFaster');
    assert.match(await page.textContent('#sesHere'), /23 小节 · 80 BPM/);
  },
  async set(page) {
    await page.click('#roles [data-role="1"]');
    assert.equal(await page.textContent('#bar'), '17');
  },
  async remote(page) {
    await page.click('#remTransport');
    await page.locator('#remNotice').filter({hasText: '未获得'}).waitFor();
    assert.equal(await page.evaluate(() => window.micRequests), 1);
    assert.equal(await page.isEnabled('#remTransport'), true);
  },
  async review(page) {
    await page.setInputFiles('#file0', await wave(.5));
    await page.waitForSelector('.mixLane > svg path');
    assert.ok(await page.isDisabled('#compare'));
    await page.setInputFiles('#file1', await wave(.25));
    await page.click('#abSwitch [data-index="1"]');
    assert.match(await page.textContent('#revTime'), /^B/);
  },
  async reel(page) {
    await page.click('#rSpeed [data-index="1"]');
    assert.match(await page.textContent('#rDuration'), /69 BPM/);
    await page.click('#reelCheck');
    assert.ok(await page.isDisabled('#rReady'));
    await page.click('#close');
  }
};

module.exports = async function checkStandalone(page, app, lang) {
  const target = new URL('/studio/' + app + '.html?lang=' + lang, page.url());
  const launch = page.locator('a[data-trial]');
  assert.equal(await launch.evaluate(a => a.href), target.href);
  assert.ok(await launch.isVisible());
  assert.ok(await page.isVisible('#limits'));
  if (lang === 'en' && app !== 'sketch') assert.match(await page.textContent('#limits'), /Chinese interface/);
  await launch.press('Enter');
  await page.waitForURL(target.href);
  assert.equal(await page.locator('script:not([src])').count(), 0, app);
  assert.equal(await page.locator('script[src="suite-child.js"]').count(), 1, app);
  assert.equal(await page.evaluate(() => window.BunlaSuiteActivity.busy), false, app);
  assert.equal(await page.evaluate(() => window.micRequests), 0, app);
  if (app === 'sketch') assert.equal(await page.getAttribute('html', 'lang'), lang === 'zh' ? 'zh-CN' : 'en');
  const tile = await page.locator('.brand img').evaluate(async img => {
    await img.decode();
    const {width, height} = img.getBoundingClientRect();
    if (Math.abs(width - height) > 1) throw Error('Distorted product icon');
    return img.src;
  });
  assert.equal(new URL(tile).pathname.split('/').pop(), app + '.webp');
  assert.equal(await page.locator('link[rel=icon]').evaluate(link => link.href), tile);
  await exercise[app](page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), app);
  assert.deepEqual(await page.evaluate(() => window.policyViolations), [], app);
};

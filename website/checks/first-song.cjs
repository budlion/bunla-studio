// SPDX-License-Identifier: Apache-2.0
// Run node checks/first-song.cjs from website/. No site build or server required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const source = path.resolve(__dirname, '../studio');
const project = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../Examples/First-Song-Studio.json')));
const origin = 'https://studio.test/';
const marker = 'bunla.studio.firstSong.seen';

async function check(browser, lang, {storage=true,leave}={}) {
  const width = lang === 'zh' ? 320 : 1280;
  const page = await browser.newPage({viewport:{width,height:width < 400 ? 667 : 800},
    hasTouch:true, reducedMotion:'reduce', serviceWorkers:'block'});
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = path.resolve(source, '.' + url.pathname);
    if (url.origin + '/' !== origin || !file.startsWith(source + path.sep)) return route.abort();
    return route.fulfill({path:file});
  });
  await page.addInitScript(enabled => {
    window.micRequests = 0;
    navigator.mediaDevices.getUserMedia = () => { window.micRequests++; return new Promise(() => {}); };
    if (!enabled) for (const key of ['localStorage','sessionStorage']) {
      Object.defineProperty(window, key, { get() { throw new DOMException('Storage disabled','SecurityError'); } });
    }
  }, storage);
  const button = name => page.locator('[data-act="' + name + '"]').first();
  const tap = name => button(name).tap();
  const hint = page.locator('#first-song');
  const none = async () => assert.equal(await hint.count(), 0);
  const file = async (data = project, name = 'First-Song-Studio.json') => {
    await tap('projects');
    const chooser = page.waitForEvent('filechooser');
    await tap('import');
    await (await chooser).setFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await page.locator('#modal[open]').waitFor();
  };
  const shot = async step => {
    assert.ok(await hint.evaluate(el => {
      const box = el.getBoundingClientRect();
      return el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight &&
        box.left >= 0 && box.right <= innerWidth && box.top >= 0 &&
        box.bottom <= document.querySelector('#arrange').getBoundingClientRect().top;
    }), 'The hint must fit without covering the arrangement');
    if (process.env.QA_DIR && storage && !leave) await page.screenshot({
      path:path.join(process.env.QA_DIR,'first-song-' + lang + '-' + width + '-' + step + '.png')
    });
  };
  const ready = () => page.locator('#title').waitFor();
  const title = () => page.textContent('#title');
  try {
    await page.goto(origin + 'index.html?lang=' + lang);
    await ready(); await none();
    const original = await title();
    if (leave === 'switch') {
      // An automatic handoff may offer the same native project. It isn't an explicit file open.
      await page.evaluate(data => sessionStorage.setItem('bunla.web.handoff',JSON.stringify(data)),project);
      await page.reload(); await ready(); await tap('ok'); await none();
      assert.equal(await title(),project.title);
    } else if (storage && !leave) {
      await file({...project,parts:[]});
      assert.equal(await button('ok').count(),0);
      await tap('close'); await none();
      await file(); await none(); await tap('close'); await none();
      assert.equal(await title(),original);
      // Same name, title and score. Only the native UUID differs.
      await file({...project,id:'82668036-AC22-4E4D-9807-0D1300612D1B'});
      await tap('ok'); await none();
      assert.equal(await page.evaluate(key => localStorage.getItem(key),marker),null);
    }
    const hidden = leave === 'undo' && await page.addStyleTag({content:'#first-song{display:none!important}'});
    await file(project,'renamed.json'); await none(); await tap('ok');
    if (hidden) {
      await hint.waitFor({state:'attached'});
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.equal(await page.evaluate(key => localStorage.getItem(key),marker),null,'Unseen hints do not count');
      await hidden.evaluate(style => style.remove());
    }
    await hint.waitFor();
    assert.equal(await title(),project.title);
    assert.match(await hint.innerText(),lang === 'zh' ? /我的第一首歌/ : /My first song/i);
    assert.match(await hint.innerText(),lang === 'zh' ? /第 3 小节/ : /Bar 3/);
    assert.equal(await page.textContent('#clock'),'01.1.1');
    await shot(1);
    if (storage) await page.waitForFunction(key => localStorage.getItem(key) === '1',marker);
    if (leave) {
      if (leave === 'switch') {
        await tap('projects'); await tap('lesson:blank'); await tap('ok'); await none();
        assert.notEqual(await title(),project.title);
        await tap('undo');
      } else {
        await tap('undo'); await none();
        assert.equal(await title(),original);
        await tap('redo');
      }
      await none();
      assert.equal(await title(),project.title);
    } else if (!storage) {
      // The same tab still remembers a shown hint without either Web Storage API.
      await page.keyboard.press('Escape');
      await none();
      assert.equal(await title(),project.title);
    } else if (lang === 'zh') {
      await tap('first-song:close'); await none();
      assert.equal(await title(),project.title);
      await tap('tab:notes');
      assert.equal(await page.locator('.roll-note').count(),0);
    } else {
      await button('first-song:bar').press('Space');
      assert.equal(await page.textContent('#clock'),'03.1.1');
      await tap('tab:notes');
      await page.locator('.slots[data-pitch="48"]').tap();
      assert.equal(await page.locator('.roll-note').count(),1);
      await tap('undo');
      assert.equal(await page.locator('.roll-note').count(),0);
      await tap('redo');
      await button('first-song:next').press('Enter');
      await tap('language');
      assert.match(await hint.innerText(),/第 7 小节/);
      await tap('language');
      assert.match(await hint.innerText(),/Bar 7/);
      await tap('first-song:bar');
      assert.equal(await page.textContent('#clock'),'07.1.1');
      await shot(2);
      await tap('first-song:next');
      assert.match(await hint.innerText(),/Export → Web JSON/);
      await shot(3);
      await tap('first-song:next'); await none();
      assert.equal(await page.textContent('#clock'),'07.1.1');
      await tap('bar:2');
      assert.equal(await page.locator('.roll-note').count(),1);
      await tap('undo');
      assert.equal(await page.locator('.roll-note').count(),0);
    }
    assert.equal(await page.evaluate(() => window.micRequests),0);
    assert.equal(await page.locator('body.playing,body.recording').count(),0);
    await file(); await tap('ok'); await none();
    if (storage) {
      await page.waitForFunction(() => /Saved locally|已存于本机/.test(document.querySelector('#saved').textContent));
      await page.reload(); await ready(); await none();
      assert.equal(await title(),project.title);
      await file(); await tap('ok'); await none();
    }
    assert.deepEqual(errors,[]);
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.BROWSER_PATH || process.env.CHROME_BIN,
    args:['--mute-audio','--disable-audio-output']});
  try {
    await check(browser,'en');
    await check(browser,'zh');
    await check(browser,'en',{storage:false});
    await check(browser,'en',{leave:'undo'});
    await check(browser,'en',{leave:'switch'});
    console.log('PASS First Song · UUID, confirmation, keyboard, touch, editing, dismissal and storage');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

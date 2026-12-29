// QA check: #song transport, #needle keyboard seek, #lang toggle, 9-app #suite-view. Duration is read after first play.
const assert = require('node:assert/strict');
const S = "document.querySelector('#song')";
const NAMES = ['Sketch', 'Play', 'Studio', 'Sessions', 'Set', 'Audio', 'Remote', 'Review', 'Reel'];
const LAUNCH = new Set(['Studio', 'Play', 'Audio']);
module.exports = async function check(p) {
  const until = (fn, arg) => p.waitForFunction(fn, arg);
  const st = () => p.$eval('#song', a => ({ audio: a instanceof HTMLAudioElement, paused: a.paused,
    t: a.currentTime, d: a.duration, muted: a.muted, lang: document.documentElement.lang }));
  const pause = async () => { if (!(await st()).paused) await p.click('#play-take'); await until(`${S}.paused`); };
  const view = p.locator('#suite-view'), needle = p.locator('#needle');
  const start = await st();
  assert.equal(start.audio, true, '#song must be an HTMLAudioElement');
  assert.equal(start.paused, true, '#song must start paused');
  assert.equal(start.lang, 'zh-CN', 'page must start in zh-CN');
  assert.equal(await view.isVisible(), false, '#suite-view must start closed');
  await p.$eval('#song', a => { a.muted = true; a.addEventListener('volumechange', () => { if (!a.muted) a.muted = true; }); });
  await p.click('#play-take');
  await until(`!${S}.paused && Number.isFinite(${S}.duration)`);
  const { d } = await st();
  assert.ok(Number.isFinite(d) && Math.abs(d - 48) < 1, `duration should be ~48s, got ${d}`);
  await pause();
  await p.click('#cue');
  await until(`!${S}.paused && ${S}.currentTime >= 23.5 && ${S}.currentTime < 27`);
  assert.equal(await needle.getAttribute('type'), 'range', '#needle must be a range input');
  await needle.press('Home');
  await until(`${S}.currentTime < 3`);
  await pause();
  const t0 = (await st()).t;
  for (let i = 0; i < 5; i++) await needle.press('ArrowRight');
  await until(`${S}.currentTime > ${t0}`);
  await pause();
  const kept = (await st()).t;
  assert.ok(kept > 0, `keyboard seek should leave a non-zero time, got ${kept}`);
  for (const lang of ['en', 'zh-CN']) {
    await p.click('#lang');
    await until(`document.documentElement.lang === '${lang}'`);
    const s = await st();
    assert.ok(s.paused && Math.abs(s.t - kept) < 0.25, `lang ${lang} must keep paused time ${kept}, got ${s.t}`);
  }
  const apps = await p.locator('#products button[data-app]').evaluateAll(bs => bs.map(b => b.dataset.app));
  assert.deepEqual([...apps].sort(), [...NAMES].sort(), 'expected exactly the 9 suite products');
  for (const name of NAMES) {
    await p.click(`#products button[data-app="${name}"]`);
    await view.waitFor({ state: 'visible' });
    await until(n => document.querySelector('#suite-view [data-sheet]:not([hidden]) h2')?.textContent.includes(n), name);
    const links = view.locator('a[data-launch]:visible');
    if (LAUNCH.has(name)) await links.first().waitFor({ state: 'visible' });
    assert.equal((await links.count()) > 0, LAUNCH.has(name), `${name}: visible a[data-launch] mismatch`);
    await p.keyboard.press('Escape');
    await view.waitFor({ state: 'hidden' });
  }
  for(const [i,name] of NAMES.entries()){
    await p.tap('[data-detail="'+name+'"]');
    const sheet = view.locator('[data-sheet="'+name+'"]');
    await sheet.waitFor({state:'visible'});
    if(name==='Sketch'){
      await sheet.locator('.full-size').tap();
      await p.waitForSelector('#fit:visible');
      await p.keyboard.press('Escape');
      await sheet.locator('[data-partner="Studio"]').tap();
      await view.locator('[data-sheet="Studio"]').waitFor({state:'visible'});
      await p.click('#previous');
      await sheet.waitFor({state:'visible'});
    }
    await sheet.locator('[data-follow]').tap();
    await view.waitFor({state:'hidden'});
    assert.equal(await p.evaluate(()=>document.activeElement.id),'part-'+Math.floor(i/3));
  }
  await p.tap('.platter');
  await until(`!${S}.paused`);
  await p.tap('.caption .turn');
  await until(`${S}.paused`);
  const end = await st();
  assert.ok(end.paused && end.muted, 'song must end paused and still muted');
};

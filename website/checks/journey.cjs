const assert = require('node:assert/strict');
const APPS = ['Sketch', 'Play', 'Studio', 'Sessions', 'Set', 'Audio', 'Remote', 'Review', 'Reel'].map(s => s.toLowerCase());
const TRIAL = ['studio', 'audio', 'play']; // the other six must show [data-preview] and carry no [data-trial]
const LANG = { zh: /^zh/i, en: /^en/i };
// Home runs in all four viewport/lang combos; app pages get one pass per viewport (en at 390, zh at 1440).
const RUNS = [[390, 844, 'en'], [1440, 900, 'zh']];
const links = (page, sel) => page.$$eval(sel, as => as.map(a => {
  const r = a.getBoundingClientRect(), root = document.documentElement;
  return { app: (a.dataset.app || '').toLowerCase(), href: a.href,
    seen: r.width > 0 && r.height > 0 && getComputedStyle(a).visibility === 'visible' &&
      r.left >= 0 && r.top >= 0 && r.right <= root.clientWidth + 1 && r.bottom <= root.clientHeight + 1 };
}));
const inspect = page => page.evaluate(() => {
  const all = s => [...document.querySelectorAll(s)], el = document.querySelector('#lang'), root = document.documentElement;
  return { canon: all('link[rel="canonical"]').map(l => l.href), h1: all('h1').map(h => h.textContent.trim()),
    lang: el && root.lang, fit: root.scrollWidth <= root.clientWidth,
    back: all('a[data-suite]').map(a => new URL(a.href, location.href)).map(u => [u.pathname, u.hash]) };
});
module.exports = async function checkJourney(browser, base) {
  for (const [width, height, deep] of RUNS) {
    const context = await browser.newContext({ viewport: { width, height } }), errors = [];
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', e => errors.push(`${page.url()}: ${e.message}`));
      for (const lang of ['zh', 'en']) {
        const tag = `[${width}x${height} ${lang}]`, home = await page.goto(new URL(`/?lang=${lang}`, base).href);
        assert.ok(home && home.ok(), `${tag} home HTTP ${home && home.status()}`);
        const prod = await links(page, '#products a[data-app]'), legs = await links(page, '#journey .leg a[data-app]');
        assert.deepEqual(prod.map(p => p.app), APPS, `${tag} #products order`);
        assert.equal(new Set(prod.map(p => p.href)).size, APPS.length, `${tag} product hrefs unique`);
        for (const p of prod) {
          assert.ok(p.seen, `${tag} ${p.app} link visible inside the viewport`);
          assert.equal(new URL(p.href).searchParams.get('lang'), lang, `${tag} ${p.app} href keeps lang`);
        }
        assert.deepEqual([...new Set(legs.map(l => l.app))].sort(), [...APPS].sort(), `${tag} #journey app set`);
        for (const l of legs) assert.equal(l.href, prod.find(p => p.app === l.app).href, `${tag} #journey ${l.app} href`);
        assert.ok((await inspect(page)).fit, `${tag} home fits ${width}px`);
        const song = await page.locator('#night-song').elementHandle();
        assert.equal(await song.evaluate(a => a.paused), true, `${tag} #night-song paused by default`);
        await song.evaluate(a => { a.muted = true; });
        await page.click('#cue');
        await page.waitForFunction(a => !a.paused && Math.abs(a.duration - 48) < 1 && a.currentTime >= 24 && a.currentTime < 30, song)
          .catch(e => assert.fail(`${tag} #cue should play from 24s of 48s: ${e.message}`));
        await page.click('#play-take');
        await page.waitForFunction(a => a.paused, song).catch(e => assert.fail(`${tag} #play-take should pause: ${e.message}`));
        if (lang !== deep) continue;
        await page.locator('#song').evaluate(a => { a.muted = true; });
        await page.click('#toggle');
        await page.waitForFunction(() => !document.querySelector('#song').paused);
        await page.click('#play-take');
        await page.waitForFunction(a => !a.paused && document.querySelector('#song').paused, song);
        await page.click('#toggle');
        await page.waitForFunction(a => a.paused && !document.querySelector('#song').paused, song);
        await page.click('#toggle');
        const canon = new Set(), heads = new Set();
        for (const { app, href } of prod) {
          const at = `${tag} ${app}`, res = await page.goto(href);
          assert.ok(res && res.ok(), `${at} HTTP ${res && res.status()}`);
          const d = await inspect(page);
          assert.ok(d.canon.length === 1 && d.canon[0] && !canon.has(d.canon[0]), `${at} unique canonical, got ${d.canon}`);
          assert.ok(d.h1.length === 1 && d.h1[0] && !heads.has(d.h1[0]), `${at} unique h1, got ${d.h1}`);
          canon.add(d.canon[0]); heads.add(d.h1[0]);
          assert.ok(d.fit, `${at} fits ${width}px`);
          assert.match(String(d.lang), LANG[lang], `${at} #lang`);
          assert.ok(d.back.length && d.back.every(b => b[0] === '/') && d.back.some(b => b[1] === '#journey'),
            `${at} a[data-suite] links back to / and #journey, got ${JSON.stringify(d.back)}`);
          if (!['play','audio'].includes(app)) {
            await page.click('#view-full');
            assert.ok(await page.locator('#enlarged[open]').isVisible(), at);
            await page.keyboard.press('Escape');
            await page.locator('#enlarged').waitFor({ state: 'hidden' });
            await page.click('#lang');
            assert.match((await inspect(page)).lang, LANG[lang === 'en' ? 'zh' : 'en'], at);
            await page.click('#lang');
            assert.match((await inspect(page)).lang, LANG[lang], at);
          }
          if (TRIAL.includes(app)) continue;
          assert.ok(await page.locator('[data-preview]').first().isVisible(), `${at} [data-preview] visible`);
          assert.equal(await page.locator('[data-trial]').count(), 0, `${at} has no [data-trial]`);
        }
      }
      assert.deepEqual(errors, [], `page errors at ${width}px`);
    } finally { await context.close(); }
  }
};

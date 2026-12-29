'use strict';
const assert = require('node:assert/strict');
const APPS = ['Studio', 'Sketch', 'Reel', 'Audio', 'Remote', 'Review', 'Play', 'Sessions', 'Set'];
const LIVE = new Set(['Studio', 'Audio', 'Play']);

module.exports = async function check(page) {
  const seen = [];
  const onReq = r => /^(data|blob):/.test(r.url()) || seen.push(`request ${r.url()}`);
  const onNav = f => f === page.mainFrame() && seen.push(`navigation ${f.url()}`);
  const onPop = () => seen.push('popup');
  page.on('request', onReq).on('framenavigated', onNav).on('popup', onPop);
  const dialog = page.locator('dialog#suite-view');
  const lang = () => page.evaluate(() => document.documentElement.lang);
  try {
    for (const L of ['zh-CN', 'en']) {
      if (L === 'en') await page.locator('#lang').click();
      assert.equal(await lang(), L, `expected documentElement.lang ${L}`);
      await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' }));
      const m = await page.evaluate(() => ({
        w: innerWidth, h: innerHeight, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
        apps: [...document.querySelectorAll('button[data-app]')].map(b => {
          const r = b.getBoundingClientRect();
          return { name: b.dataset.app, text: b.innerText, top: r.top, left: r.left, right: r.right, bottom: r.bottom, height: r.height };
        }),
      }));
      assert.ok(m.sw <= m.cw, `[${L}] horizontal overflow: scrollWidth ${m.sw} > clientWidth ${m.cw}`);
      assert.deepEqual(m.apps.map(a => a.name).sort(), [...APPS].sort(), `[${L}] expected exactly the nine app buttons`);
      for (const a of m.apps) {
        const id = `[${L}] ${a.name}`;
        const btn = page.locator(`button[data-app="${a.name}"]`);
        assert.ok(await btn.isVisible(), `${id} button not visible`);
        assert.ok(a.text.includes(a.name), `${id} button text lacks its name: "${a.text}"`);
        assert.ok(a.height >= 44, `${id} button height ${a.height} < 44`);
        assert.ok(a.top >= 0 && a.left >= 0 && a.right <= m.w + 0.5 && a.bottom <= m.h + 0.5, `${id} button outside first viewport`);
        await btn.click();
        assert.ok((await dialog.isVisible()) && (await dialog.evaluate(d => d.open)), `${id} dialog did not open`);
        assert.ok((await dialog.innerText()).includes(a.name), `${id} dialog lacks app name`);
        const launch = await dialog.locator('a[data-launch]:visible').count();
        const links = await dialog.locator('a:visible').count();
        if (LIVE.has(a.name)) assert.equal(launch, 1, `${id} live app needs exactly one visible launch link`);
        else assert.equal(links, 0, `${id} non-live app must show no links`);
        await page.keyboard.press('Escape');
        assert.ok(await dialog.isHidden(), `${id} dialog still open after Escape`);
        const focused = await page.evaluate(() => document.activeElement && document.activeElement.dataset.app);
        assert.equal(focused, a.name, `${id} focus not returned to its button`);
      }
      const stages = await page.locator('button[data-stage]').evaluateAll(els => els.map(e => e.dataset.stage));
      assert.deepEqual([...stages].sort(), ['0', '1', '2', '3', '4'], `[${L}] expected five stage buttons 0..4`);
      const details = new Set();
      for (const v of stages) {
        const stage = page.locator(`button[data-stage="${v}"]`);
        await stage.click();
        assert.equal(await stage.getAttribute('aria-pressed'), 'true', `[${L}] stage ${v} not aria-pressed`);
        const scene = page.locator(`#scene-${v}`);
        assert.ok(await scene.isVisible(), `[${L}] #scene-${v} not visible`);
        const found = await scene.locator('[data-detail]').evaluateAll(els => els.flatMap(e => e.dataset.detail.split(/[\s,]+/)));
        found.forEach(d => details.add(d));
      }
      assert.deepEqual(APPS.filter(n => !details.has(n)), [], `[${L}] apps missing from scene [data-detail] values`);
    }
    await page.locator('#lang').click();
    assert.equal(await lang(), 'zh-CN', 'language did not toggle back to zh-CN');
    await page.waitForTimeout(100);
    assert.deepEqual(seen, [], 'unexpected navigation, popup or network activity');
  } finally {
    page.off('request', onReq).off('framenavigated', onNav).off('popup', onPop);
  }
};

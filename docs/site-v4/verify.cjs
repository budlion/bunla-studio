const assert = require('node:assert/strict');
// Expects the prototype to be loaded in page already. Never navigates, follows links, downloads or plays media.
module.exports = async function verify(page) {
  const url = page.url().split('#')[0];
  const pageCount = page.context().pages().length;
  const lang = () => page.evaluate(() => document.documentElement.lang);
  const audit = async (at) => {
    const found = await page.evaluate(() => {
      const all = (s) => [...document.querySelectorAll(s)];
      const html = (e) => e.outerHTML.slice(0, 80);
      const ids = all('[id]').filter((e) => !e.closest('svg')).map((e) => e.id);
      const named = (b) => (b.getAttribute('aria-label') || '').trim() || b.getAttribute('aria-labelledby')
        || b.title || b.textContent.trim() || b.querySelector('img[alt]:not([alt=""])');
      const root = document.documentElement;
      return {
        duplicateIds: ids.filter((id, i) => ids.indexOf(id) !== i),
        unnamedButtons: all('button, [role=button]').filter((b) => !named(b)).map(html),
        imagesWithoutAlt: all('img:not([alt])').map(html),
        javascriptHrefs: all('[href^="javascript:" i]').map(html),
        soundSources: all('audio, video').filter((m) => m.tagName === 'AUDIO' || !m.muted).map(html),
        overflowX: Math.max(0, root.scrollWidth - root.clientWidth),
      };
    });
    assert.deepEqual({ at, ...found }, { at, duplicateIds: [], unnamedButtons: [], imagesWithoutAlt: [],
      javascriptHrefs: [], soundSources: [], overflowX: 0 });
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  assert.equal(await lang(), 'zh-CN', 'page must start in Chinese');
  const tabs = page.locator('#products [role=tab]');
  const tabNames = await tabs.allTextContents();
  assert.equal(tabNames.length, 3, 'expected three product tabs');
  ['Studio', 'Audio', 'Play'].forEach((n, i) => assert.ok(tabNames[i].includes(n), 'tab ' + (i + 1) + ' should be ' + n));
  const screen = page.locator('#featured img[data-screen]');
  await tabs.first().focus();
  const firstSrc = await screen.getAttribute('src');
  for (const [key, name] of [['ArrowRight', 'Audio'], ['End', 'Play'], ['Home', 'Studio']]) {
    await page.keyboard.press(key);
    const now = (await page.locator('#products [role=tab][aria-selected="true"]').allTextContents()).join(' | ');
    assert.ok(now.includes(name) && !now.includes('|'), key + ' should select only ' + name + ', got: ' + now);
    if (key === 'ArrowRight') assert.notEqual(await screen.getAttribute('src'), firstSrc, 'Audio should swap the featured screen');
  }
  const tools = page.locator('#future button[data-tool]');
  assert.equal(await tools.count(), 6, 'expected six tool buttons in #future');
  for (const [i, name] of ['Sketch', 'Remote', 'Sessions', 'Set', 'Review', 'Reel'].entries()) {
    assert.ok((await tools.nth(i).textContent()).includes(name), 'tool ' + (i + 1) + ' should be ' + name);
    await tools.nth(i).click();
    assert.ok((await page.locator('#future-title').textContent()).includes(name), '#future-title should name ' + name);
  }
  assert.equal(await page.locator('#future a').count(), 0, '#future must not contain anchors');
  const viewer = page.locator('dialog#viewer');
  await page.locator('button#zoom').focus(); // keyboard activation keeps focus on the opener in every engine
  await page.keyboard.press('Enter');
  assert.equal(await viewer.evaluate((d) => d.open && d.matches(':modal')), true, '#zoom should open #viewer as a modal dialog');
  await page.keyboard.press('Escape');
  assert.equal(await viewer.evaluate((d) => d.open), false, 'Escape should close #viewer');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'zoom', 'focus should return to #zoom');
  const external = await page.locator('a[href]').evaluateAll((links) => links
    .filter((a) => /^https?:$/.test(a.protocol) && a.origin !== location.origin && a.hash === "#download")
    .map((a) => [a.id, a.hash, Boolean(a.closest('header'))]));
  assert.deepEqual(external, [['get', '#download', true]]); // header #get is the sole download link; never clicked
  for (const width of [1440, 320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const next of ['en', 'zh-CN']) {
      await audit(width + 'px ' + (await lang()));
      await page.locator('#lang').click();
      assert.equal(await lang(), next, '#lang should switch to ' + next + ' at ' + width + 'px');
    }
  }
  assert.equal(page.url().split('#')[0], url, 'must stay on the same document');
  assert.equal(page.context().pages().length, pageCount, 'must not open other pages');
};

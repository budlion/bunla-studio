const assert = require('node:assert/strict');
const checkStandalone = require('./standalone.cjs');
const APPS = ['Sketch', 'Play', 'Studio', 'Tempo', 'Sessions', 'Set', 'Audio', 'Remote', 'Review', 'Reel'].map(s => s.toLowerCase());
const LANG = { zh: /^zh/i, en: /^en/i };
// Home runs in all four viewport/lang combos; app pages get one pass per viewport (en at 390, zh at 1440).
const RUNS = [[390, 844, 'en'], [1440, 900, 'zh']];
const links = (page, sel) => page.$$eval(sel, as => as.map(a => {
  const r = a.getBoundingClientRect(), root = document.documentElement;
  const board = a.parentElement.getBoundingClientRect();
  return { icon: new URL(a.querySelector('img').src).pathname, app: (a.dataset.app || '').toLowerCase(), href: a.href,
    seen: r.width > 0 && r.height > 0 && getComputedStyle(a).visibility === 'visible' &&
      r.left >= 0 && r.top >= board.top-1 && r.right <= root.clientWidth + 1 && r.bottom <= board.bottom+1 };
}));
const inspect = page => page.evaluate(() => {
  const all = s => [...document.querySelectorAll(s)], el = document.querySelector('#lang'), root = document.documentElement;
  return { canon: all('link[rel="canonical"]').map(l => l.href), h1: all('h1').map(h => h.textContent.trim()),
    lang: el && root.lang, fit: root.scrollWidth <= root.clientWidth,
    back: all('a[data-suite]').map(a => new URL(a.href, location.href)).map(u => [u.pathname, u.hash]) };
});

async function verifyFeedback(page) {
  const choose = mode => page.evaluate(scene => {
    document.querySelector('[data-path="' + scene + '"]').click();
    return [...document.querySelectorAll('.wires .glint')].map(p => p.getAnimations().length);
  }, mode);
  await page.emulateMedia({reducedMotion: 'no-preference'});
  assert.deepEqual(await choose('band'), [1, 1, 1]);
  assert.deepEqual(await choose('write'), [1, 1]);
  assert.deepEqual(await choose('record'), [1, 1]);
  assert.equal(await page.locator('.wires .glint.control').count(), 2);
  assert.deepEqual(await choose('share'), [1, 1]);
  await page.waitForSelector('.wires .glint', {state:'detached', timeout:3000});
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.deepEqual(await choose('band'), []);
  assert.deepEqual(await choose('all'), []);
  await page.locator('#products [data-app=Tempo]').focus();
  const review = page.locator('#products [data-app=Review]');
  await review.dispatchEvent('pointerenter', { pointerType: 'mouse' });
  const nearby = () => page.locator('.wires .near [data-edge]').evaluateAll(paths => paths.map(p => p.dataset.edge));
  assert.deepEqual(await nearby(), ['Studio-Tempo', 'Tempo-Sessions']);
  await review.hover();
  assert.deepEqual(await nearby(), ['Studio-Review']);
  await page.locator('[data-path=all]').focus();
  assert.equal(await page.locator('.wires .near').count(), 0);
  await page.emulateMedia({reducedMotion:null});
}

async function checkHome(page, assert) {
  assert.equal(await page.locator('#try-link').getAttribute('href'), '#try-now');
  assert.equal(await page.locator('#main-nav a').count(), 4);
  assert.equal(await page.locator('#main-nav a[href="#try-now"]').count(), 1);
  assert.equal(await page.locator('.sleeve img[src]').count(), 1);
  assert.equal(await page.locator('details.more[open]').count(), 0);
  assert.equal(await page.locator('.score-play').evaluate(el => el.getBoundingClientRect().top < 1.5 * innerHeight), true);
  const ordered = await page.evaluate((sels) => {
    const els = sels.map((s) => document.querySelector(s));
    return els.every(Boolean) && els.every((el, i) => !i || Boolean(els[i - 1].compareDocumentPosition(el) & 4));
  }, ['#listen', '#try-now', '#journey', '#story']);
  assert.ok(ordered, 'sections must exist in #listen -> #try-now -> #journey -> #story order');
  assert.equal(await page.locator('.desk-choices a.family-primary[href]').count(), 4);
  const buttons = page.locator('#story button[data-moment]');
  assert.equal(await buttons.count(), 3);
  const controls = await buttons.evaluateAll((els) => els.map((el) => el.getAttribute('aria-controls')));
  assert.equal(new Set(controls.filter(Boolean)).size, 3);
  for (const id of controls) {
    assert.equal(await page.locator(`#story article[id="${id}"]`).count(), 1);
  }
  for (const i of [0, 1, 2, 0]) {
    await buttons.nth(i).click();
    for (let j = 0; j < 3; j++) {
      assert.equal(await buttons.nth(j).getAttribute('aria-pressed'), String(j === i));
      assert.equal(await page.locator(`#story article[id="${controls[j]}"]`).isVisible(), j === i);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    assert.ok(await page.locator('#night-song').evaluate(a => a.paused && a.currentTime === 0));
  }
}

async function checkMap(page, assert) {
  const original = page.viewportSize();
  for (const width of [320, 390, 700, 701, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const { apps, edges, collisions, overflow } = await page.evaluate(async () => {
      const links = [...document.querySelectorAll('#journey .leg a[data-app]')];
      for (const img of links.flatMap((a) => [...a.querySelectorAll('img')])) {
        img.scrollIntoView({ block: 'center' }); // wake lazy-loaded images
        await Promise.race([img.decode().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
      }
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const apps = links.map((a) => ({ name: a.dataset.app.trim(), ...a.getBoundingClientRect().toJSON(),
        imgs: [...a.querySelectorAll('img')].map((img) => img.complete && img.naturalWidth > 0) }));
      // Compare in viewport coordinates, including the outer lines of the staff.
      const boxes = links.flatMap(a => [...a.children].map(child => child.getBoundingClientRect()));
      const collisions = [];
      for (const p of document.querySelectorAll('.wires [data-edge], .wires .threads[d]:not([d=""])')) {
        const matrix = p.getScreenCTM(), length = p.getTotalLength();
        for (let i = 0; i <= Math.ceil(length / 2); ++i) {
          const {x,y} = p.getPointAtLength(Math.min(length, 2*i)).matrixTransform(matrix);
          if (boxes.some(r => r.left <= x && x <= r.right && r.top <= y && y <= r.bottom)) {
            collisions.push(p.parentNode.querySelector('[data-edge]').dataset.edge);
            break;
          }
        }
      }
      const edges = [...document.querySelectorAll('.leg svg path[data-edge]')].map(p => {
        const length = p.getTotalLength(), start = p.getPointAtLength(0), end = p.getPointAtLength(length);
        const gap = (selector, point) => {
          const dot = p.parentNode.querySelector(selector);
          return Math.hypot(dot.cx.baseVal.value - point.x, dot.cy.baseVal.value - point.y);
        };
        return { name: p.dataset.edge, length, dx: end.x-start.x, dy: end.y-start.y,
          gap: Math.max(gap('.socket', start), gap('.tip', end)) };
      });
      return { apps, edges, collisions, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    assert.equal(apps.length, APPS.length, `expected ten app links at ${width}px`);
    assert.equal(new Set(apps.map((a) => a.name).filter(Boolean)).size, APPS.length, `app names not unique/nonempty at ${width}px`);
    for (const a of apps) assert.ok(a.imgs.length === 1 && a.imgs[0] && a.width * a.height > 0, `${a.name}: needs exactly one loaded, visible img at ${width}px`);
    apps.forEach((a, i) => apps.slice(i + 1).forEach((b) => assert.ok(a.right <= b.left + 0.5 || b.right <= a.left + 0.5
      || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, `${a.name} overlaps ${b.name} at ${width}px`)));
    assert.equal(edges.length, APPS.length - 1, `expected nine connectors at ${width}px`);
    assert.equal(new Set(edges.map((e) => e.name).filter(Boolean)).size, APPS.length - 1, `connector names not unique/nonempty at ${width}px`);
    assert.deepEqual(collisions, [], `routes cross artwork or text at ${width}px`);
    for (const e of edges) {
      assert.ok(e.length >= 16 && e.gap < .5, `check ${e.name} length and endpoints at ${width}px`);
      if (['Tempo-Sessions','Sessions-Set'].includes(e.name) || (width > 700 && e.name === 'Studio-Review')) {
        assert.ok(Math.abs(width > 700 ? e.dy : e.dx) < .5, `unaligned ${e.name} at ${width}px`);
      }
    }
    if (width === 320) assert.ok(overflow <= 1, `mobile page scrolls sideways by ${overflow}px`);
  }
  if (original) await page.setViewportSize(original);
}

module.exports = async function checkJourney(browser, base) {
  for (const [width, height, deep] of RUNS) {
    const context = await browser.newContext({ viewport: { width, height } }), errors = [];
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', e => errors.push(`${page.url()}: ${e.message}`));
      await page.addInitScript(() => {
        if (!location.pathname.startsWith('/studio/') && !location.pathname.startsWith('/tempo/')) return;
        window.policyViolations = [];
        document.addEventListener('securitypolicyviolation', e => window.policyViolations.push(e.violatedDirective));
        window.micRequests = 0;
        Object.defineProperty(navigator, 'mediaDevices', {value: {getUserMedia: async () => {
          window.micRequests++;
          throw new DOMException('Denied for test', 'NotAllowedError');
        }}});
      });
      for (const lang of ['zh', 'en']) {
        const tag = `[${width}x${height} ${lang}]`, home = await page.goto(new URL(`/?lang=${lang}`, base).href);
        assert.ok(home && home.ok(), `${tag} home HTTP ${home && home.status()}`);
        const prod = await links(page, '#journey #products a[data-app]');
        assert.equal(await page.locator('main a[data-app] img').count(), APPS.length, tag);
        assert.deepEqual(prod.map(p => p.app).sort(), [...APPS].sort(), `${tag} #products set`);
        assert.equal(new Set(prod.map(p => p.href)).size, APPS.length, `${tag} product hrefs unique`);
        const icons = new Map(prod.map(p => [p.app, p.icon]));
        assert.equal(new Set(icons.values()).size, APPS.length, tag);
        const downloads = await page.$$eval('.download-row[data-product-id]', rows => rows.map(row =>
          [row.dataset.productId, new URL(row.querySelector('img').src).pathname]));
        for (const [id, tile] of downloads) assert.equal(tile, icons.get(id), 'download icon ' + id);
        const tempo = await page.locator('.desk-choices a[href*="/tempo/"]').getAttribute('href');
        assert.equal(new URL(tempo, base).searchParams.get('lang'), lang);
        for (const p of prod) {
          const route = new URL('/products/' + p.app + '.html', base);
          assert.equal(new URL(p.href).origin, route.origin, tag);
          assert.equal(new URL(p.href).pathname, route.pathname, tag);
          assert.ok(p.seen, `${tag} ${p.app} link inside map`);
          assert.equal(new URL(p.href).searchParams.get('lang'), lang, `${tag} ${p.app} href keeps lang`);
        }
        assert.ok((await inspect(page)).fit, `${tag} home fits ${width}px`);
        if (width === 390) {
          await checkHome(page, assert);
          await checkMap(page, assert);
        }
        for (const [mode, count] of Object.entries({write: 3, band: 4, record: 3, share: 3, all: APPS.length})) {
          await page.click('[data-path="' + mode + '"]');
          assert.equal(await page.locator('#journey a:not(.dim)').count(), count);
          assert.ok(await page.locator('[data-explain="' + mode + '"]').isVisible());
        }
        await verifyFeedback(page);
        const song = await page.locator('#night-song').elementHandle();
        assert.equal(await song.evaluate(a => a.paused), true, `${tag} #night-song paused by default`);
        await song.evaluate(a => { a.muted = true; });
        await page.click('#cue');
        await page.waitForFunction(a => !a.paused && Math.abs(a.duration - 48) < 1 && a.currentTime >= 24 && a.currentTime < 30, song)
          .catch(e => assert.fail(`${tag} #cue should play from 24s of 48s: ${e.message}`));
        await page.locator('#story [data-moment]').last().click();
        assert.ok(await song.evaluate(a => !a.paused && a.currentTime >= 24));
        await page.click('#play-take');
        await page.waitForFunction(a => a.paused, song).catch(e => assert.fail(`${tag} #play-take should pause: ${e.message}`));
        await page.waitForFunction(() => document.querySelector('.platter .disc').getAnimations()
          .every(animation => animation.playState !== 'running'));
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
        for (const { app, href, icon } of prod) {
          const at = `${tag} ${app}`, res = await page.goto(href);
          assert.ok(res && res.ok(), `${at} HTTP ${res && res.status()}`);
          const d = await inspect(page);
          assert.equal(await page.locator('link[rel=icon]').getAttribute('href'), icon, at);
          const brand = page.locator('.identity img, .spread h1 img');
          assert.equal(await brand.getAttribute('src'), icon, at);
          assert.ok(await brand.evaluate(async img => { await img.decode(); return img.naturalWidth > 0; }), at);
          assert.ok(d.canon.length === 1 && d.canon[0] && !canon.has(d.canon[0]), `${at} unique canonical, got ${d.canon}`);
          assert.ok(d.h1.length === 1 && d.h1[0] && !heads.has(d.h1[0]), `${at} unique h1, got ${d.h1}`);
          assert.equal(d.canon[0], 'https://bunla-studio.app/products/' + app + '.html', at);
          const nested = await page.$$eval('[href], [src]', els => els.flatMap(el => {
            const raw = el.getAttribute('src') || el.getAttribute('href');
            if (!raw || raw.startsWith('#')) return [];
            const path = new URL(raw, document.URL).pathname;
            return path.startsWith('/products/') && !path.endsWith('.html') ? [path] : [];
          }));
          assert.deepEqual(nested, [], at + ' has unexpected nested assets');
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
          assert.equal(await page.locator('[data-preview]').count(), 0, at);
          if (app === 'tempo') await checkTempo(page, lang);
          else if (!['play','audio','studio'].includes(app)) await checkStandalone(page, app, lang);
        }
      }
      assert.deepEqual(errors, [], `page errors at ${width}px`);
    } finally { await context.close(); }
  }
};

async function checkTempo(page, lang) {
  const link = page.locator('a[data-trial]');
  assert.equal(await link.count(), 1);
  assert.ok(await page.locator('#screen img').evaluate(img => img.naturalWidth > 0));
  const url = new URL(await link.getAttribute('href'), page.url());
  assert.equal(url.origin, new URL(page.url()).origin);
  assert.equal(url.pathname, '/tempo/index.html');
  assert.equal(url.searchParams.get('lang'), lang);
  await link.click();
  await page.locator('#transport button').first().waitFor();
  assert.match(await page.title(), /Tempo/);
  assert.match(await page.locator('html').getAttribute('lang'), LANG[lang]);
  assert.equal(await page.evaluate(() => window.micRequests), 0);
  assert.deepEqual(await page.evaluate(() => window.policyViolations), []);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

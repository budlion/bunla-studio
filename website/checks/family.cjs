const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function checkFamily(browser, base, output) {
  const page = await browser.newPage({ locale:'zh-CN', hasTouch:true, reducedMotion:'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()) });
  const labels = ['Bunla Studio','Bunla Audio','Bunla Play','Bunla Tempo'];
  const internalLinks = async () => page.locator('a[href]').evaluateAll(links =>
    links.filter(a => a.origin === location.origin).map(a => a.href));
  const hasLangLink = (links, target, lang) => links.some(link => {
    const u = new URL(link);
    return u.pathname === target && u.searchParams.get('lang') === lang;
  });
  try {
    let manifest;
    for (const lang of ['zh','en']) {
      for (const route of ['/','/products/play.html','/products/audio.html']) {
        await page.goto(new URL(route+'?lang='+lang,base).href);
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('a[href="#download"]').count(),1);
        await page.tap('.get-small');
        const panel = page.locator('dialog.downloads[open]');
        const studioTag = new URL(await panel.locator('.studio-release').getAttribute('href')).pathname.split('/').pop();
        const title = studioTag.includes('-') ? '下载 Mac 预览版' : '下载 Mac 版';
        assert.equal(await panel.locator('h2').innerText(),lang==='zh'?title:'Download for Mac');
        const files = await panel.locator('a').evaluateAll(items=>items.map(a=>a.href));
        assert.deepEqual(files,manifest ??= files);
        assert.equal(new Set(files).size,files.length);
        await page.keyboard.press('Escape');
        assert.ok(await page.locator('.get-small').evaluate(a=>a===document.activeElement));
        if (route!=='/products/audio.html') {
          const score = page.locator('#live-score');
          await score.scrollIntoViewIfNeeded();
          await page.waitForSelector('#live-score[aria-label]');
          assert.equal(await page.locator('.voices span').count(),3);
          await page.tap('[data-mode="line"]');
          assert.equal(await page.locator('[data-mode="line"]').getAttribute('aria-pressed'),'true');
          await page.tap('[data-mode="jump"]');
          assert.equal(await page.locator('[data-mode="jump"]').getAttribute('aria-pressed'),'true');
          await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
        }
        const links = await internalLinks();
        const expected = route === '/' ? ['/products/audio.html','/products/play.html','/studio.html','/play/']
          : route === '/products/play.html' ? ['/products/audio.html','/','/play/'] : ['/','/products/play.html'];
        for (const target of expected) assert.ok(hasLangLink(links,target,lang), route+' -> '+target+' '+lang);
        assert.equal(await page.locator('h1').count(),1);
        for (const width of [320,390,768,930,931,1024,1280,1440]) {
          const height=width===390?844:900;
          await page.setViewportSize({width,height});
          const fit=await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1);
          assert.ok(fit, route+' overflow '+width+' '+lang);
          if (route==='/') {
            const headings=page.locator('.family-primary h2');
            assert.deepEqual(await headings.allTextContents(),labels);
            for (const selector of ['#products a','.family-primary']) {
              const boxes=await page.locator(selector).evaluateAll(items=>items.map(el=>{
                const {left,right,top,bottom,height}=el.getBoundingClientRect();
                return {left,right,top,bottom,height};
              }));
              assert.equal(boxes.length,selector==='#products a'?10:4);
              for (const b of boxes) {
                assert.ok(b.left>=0 && b.right<=width,
                  [width,lang,selector,JSON.stringify(b)].join(' '));
                assert.ok(b.height>=44);
              }
            }
          }
          if (output && [390,1440].includes(width)) {
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            const name=route==='/'?'home':route.slice(1,-5);
            await page.screenshot({path:path.join(output,name+'-'+lang+'-'+width+'.png'),animations:'disabled'});
          }
        }
        if (route==='/products/play.html') {
          await page.click('#lang');
          assert.ok(hasLangLink(await internalLinks(),'/play/',lang==='zh'?'en':'zh'));
          assert.equal(await page.locator('script[src*="/play/"]').count(),0);
          await page.setViewportSize({width:390,height:844});
          await page.tap('#nav-toggle');
          await page.tap('#main-nav a[href="#board"]');
          assert.equal(new URL(page.url()).hash,'#board');
          assert.equal(await page.locator('#nav-toggle').getAttribute('aria-expanded'),'false');
        }
      }
    }
    await page.goto(new URL('/?lang=en&side=B&take=full',base).href);
    assert.ok(Math.abs((await page.locator('#listen').boundingBox()).y)<2);
    assert.equal(await page.locator('[data-track="1"]').getAttribute('aria-pressed'),'true');
    assert.match(await page.locator('#score-intro').innerText(), /Twin Echoes/);
    // A product page or a saved bookmark can still open the folded material.
    await page.goto(new URL('/products/studio.html?lang=en', base).href);
    const resources = page.locator('.studio-resources a');
    const anchors = await resources.evaluateAll(items => items.map(a => a.href));
    assert.deepEqual(anchors.map(href => new URL(href).hash),
      ['#playground','#studio','#screens','#features','#export']);
    for (const href of anchors) {
      assert.equal(new URL(href).searchParams.get('lang'),'en');
      await page.goto(href);
      await page.waitForSelector(new URL(href).hash);
      assert.equal(await page.locator('details.studio-index').evaluate(el => el.open), true);
      await page.locator('details.studio-index > summary').click();
    }
    await page.goto(new URL('/?lang=en#part-2',base).href);
    await page.waitForSelector('#story [aria-controls="part-2"][aria-pressed=true]');
    assert.equal(await page.locator('#story article:visible').count(),1);
    assert.deepEqual(errors,[]);
    console.log('Product pages, listening links, first-screen actions and language switching passed');
  } finally { await page.close() }
};

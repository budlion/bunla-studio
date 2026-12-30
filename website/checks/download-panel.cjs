const assert = require('node:assert/strict');

// The offline build contains preview ZIPs. Exercise a ten-DMG release as
// well, using the same pages, without following any installer links.
module.exports = async function checkDownloadPanel(browser, base) {
  const page = await browser.newPage({hasTouch:true, reducedMotion:'reduce'});
  page.setDefaultTimeout(6000);
  const apps = ['Studio','Audio','Play','Tempo','Sketch','Sessions','Set','Remote','Review','Reel'];
  const rows = apps.map(name => {
    const id = name.toLowerCase();
    return `<section class="download-row" data-product-id="${id}" aria-label="Bunla ${name}">
      <img width="46" height="46" alt="" src="/assets/rabbit.png">
      <div><strong>Bunla ${name}<span>1.0.0</span></strong>
        <a href="/${id}.txt">DMG SHA-256</a><p class="trust">Test build</p></div>
      <a class="install" href="/${id}.dmg">DMG ↓</a>
      <div class="formats"><a class="archive" href="/${id}.zip">ZIP</a></div>
    </section>`;
  }).join('');
  try {
    for (const path of ['/?lang=zh', '/products/reel.html?lang=en']) {
      const url = new URL(path,base).href;
      await page.route(url, async route => {
        const response = await route.fetch();
        const html = await response.text();
        const start = html.indexOf('<section class="download-row"');
        const end = html.indexOf('</main>', start);
        assert.ok(start > 0 && end > start);
        await route.fulfill({response,body:html.slice(0,start)+rows+'</section>'+html.slice(end)});
      });
      await page.goto(url);
      const home = path.startsWith('/?');
      const trigger = page.locator(home ? '[data-download]' : '.get-small');
      const list = page.locator('#download .download-list');
      const close = page.locator('#download > button');
      for (const width of [320,390,768,1440]) {
        await page.setViewportSize({width,height:width===390 ? 844 : 600});
        await trigger.tap();
        const y = (await close.boundingBox()).y;
        assert.equal(await list.locator('a[href$=".dmg"]:visible').count(),10);
        assert.equal(await list.locator('a.archive:visible').count(),0);
        if (!home) assert.ok(await list.locator('a[href="/reel.dmg"]').evaluate(a=>a===document.activeElement));
        const more = list.locator('.download-more summary').last();
        assert.equal(await more.innerText(),home ? '更多' : 'More');
        await more.tap();
        assert.ok(await list.locator('a[href="/reel.zip"]').isVisible());
        assert.ok(await list.locator('a[href="/reel.txt"]').isVisible());
        assert.ok(await list.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await list.evaluate(el=>el.scrollTop=el.scrollHeight);
        assert.equal((await close.boundingBox()).y,y);
        if (home) await close.tap();
        else await page.keyboard.press('Escape');
        await page.waitForSelector('#download[open]',{state:'detached'});
        assert.ok(await trigger.evaluate(a=>a===document.activeElement));
      }
    }
  } finally { await page.close(); }
};

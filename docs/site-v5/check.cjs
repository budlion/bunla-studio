const assert = require('node:assert/strict');

const NAMES = ['Sketch', 'Remote', 'Sessions', 'Set', 'Review', 'Reel'];
const HAN = /\p{Script=Han}/u;

module.exports = async function (page) {
  const suite = page.locator('#suite');
  const items = page.locator('#suite [data-companion]');
  const lang = page.locator('#lang');

  const check = async (name) => {
    const pressed = await items.evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-pressed') === 'true')
    );
    assert.deepEqual(pressed, NAMES.map((n) => n === name), `exactly one pressed button: ${name}`);

    const title = await page.locator('#suite-name').textContent();
    assert.ok(title.includes(name), `#suite-name includes ${name}`);

    await page.locator('#suite-img').scrollIntoViewIfNeeded();
    const img = await page.locator('#suite-img').evaluate(async (el) => ({
      decoded: await el.decode().then(() => true, () => false),
      complete: el.complete,
      src: el.currentSrc,
      width: el.naturalWidth,
      height: el.naturalHeight,
    }));
    assert.ok(img.decoded && img.complete, `#suite-img decoded for ${name}`);
    assert.ok(img.src && img.width > 0 && img.height > 0, `#suite-img nonempty for ${name}`);

    assert.equal(await page.locator('#suite a').count(), 0, '#suite contains no links');
    assert.ok((await page.locator('#suite button').count()) >= 6, '#suite has at least 6 buttons');
  };

  assert.match(await suite.innerText(), HAN, 'page starts in Chinese');

  const found = await items.evaluateAll((els) =>
    els.map((el) => el.tagName === 'BUTTON' && el.getAttribute('data-companion'))
  );
  assert.deepEqual(found, NAMES, 'six companion buttons in order');

  for (let i = 0; i < NAMES.length; i += 1) {
    await items.nth(i).click();
    await check(NAMES[i]);
  }

  const selected = NAMES[NAMES.length - 1];
  const zhText = await suite.innerText();

  const isSelect = await lang.evaluate((el) => el.tagName === 'SELECT');
  const home = isSelect ? await lang.inputValue() : null;
  const away = isSelect
    ? await lang.evaluate((el, v) => [...el.options].map((o) => o.value).find((x) => x !== v), home)
    : null;
  const switchTo = (value) => (isSelect ? lang.selectOption(value) : lang.click());

  await switchTo(away);
  assert.notEqual(await suite.innerText(), zhText, 'language switched away from Chinese');
  await check(selected);

  await switchTo(home);
  await check(selected);
  const backText = await suite.innerText();
  assert.match(backText, HAN, 'language returned to Chinese');
  assert.equal(backText, zhText, 'Chinese content and selection restored');
};

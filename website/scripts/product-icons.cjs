// Regenerate the Audio and Play site tiles from the same art as the Mac builds.
// From website/ run node scripts/product-icons.cjs, then python3 ../Play/package.py.
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

async function tiles() {
  // These two tools also ship in the Studio offline archive, scoped to /studio/.
  for (const name of ['set', 'sketch']) {
    fs.copyFileSync(path.resolve(__dirname, '../public/assets/night', name+'.webp'),
                    path.resolve(__dirname, '../studio/icons', name+'.webp'));
  }
  const browser = await chromium.launch({executablePath:process.env.BROWSER_PATH});
  try {
    const page = await browser.newPage({offline:true});
    for (const [source, target] of [
      ['scripts/BunlaAudio.svg', 'public/assets/audio.png'],
      ['Play/Apple/Assets.xcassets/AppIcon.appiconset/icon_512x512@2x.png', 'play/icon.png']
    ]) {
      const bytes = fs.readFileSync(path.resolve(__dirname, '../..', source));
      const mime = source.endsWith('.svg') ? 'svg+xml' : 'png';
      const png = await page.evaluate(async url => {
        const image = new Image();
        image.src = url;
        await image.decode();
        if (image.width !== 1024 || image.height !== 1024) throw Error('Check Mac tile size');
        const full = new OffscreenCanvas(1024, 1024);
        full.getContext('2d').drawImage(image, 0, 0);
        const tile = document.createElement('canvas');
        tile.width = tile.height = 384;
        const ctx = tile.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        // Drop the macOS margin, retaining the original continuous rim.
        ctx.drawImage(full, 98, 98, 828, 828, 0, 0, 384, 384);
        return tile.toDataURL().split(',')[1];
      }, 'data:image/'+mime+';base64,'+bytes.toString('base64'));
      fs.writeFileSync(path.resolve(__dirname, '..', target), Buffer.from(png,'base64'));
    }
  } finally {
    await browser.close();
  }
}
tiles().catch(error => { console.error(error); process.exitCode = 1; });

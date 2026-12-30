const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Compare the packaged Web tiles to the matching full and simplified Mac artwork.
module.exports = async function checkStudioIcons(browser, root) {
  const native = path.resolve(__dirname, "../../Icons.xcassets/AppIcon.appiconset");
  const read = (dir, file) => fs.readFileSync(path.join(dir, file));
  assert.ok(read(root, "assets/rabbit.png").equals(read(root, "studio/rabbit.png")), "Studio launch icon");
  const banner = read(__dirname, "../../docs/images/Bunla-Studio.svg").toString();
  const label = read(native, "icon_512x512.png").toString("base64");
  assert.ok(banner.includes("data:image/png;base64," + label + '"'), "Offline cover label");
  const page = await browser.newPage();
  try {
    const sample = (bytes, size, mac = false, type = "png") => page.evaluate(async ({url, size, mac}) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (img.width !== size || img.height !== size) throw Error("Expected a " + size + "px square icon");
      const ctx = new OffscreenCanvas(32, 32).getContext("2d");
      // The native canvas includes a margin of 98 on each side at 1024px.
      const inset = mac ? size * 98 / 1024 : 0;
      const side = size - 2 * inset;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, inset, inset, side, side, 0, 0, 32, 32);
      return [...ctx.getImageData(0, 0, 32, 32).data];
    }, {url: "data:image/" + type + ";base64," + bytes.toString("base64"), size, mac});
    const full = await sample(read(native, "icon_512x512@2x.png"), 1024, true);
    const small = await sample(read(native, "icon_32x32@2x.png"), 64, true);
    const tiles = [["assets/rabbit.png", 384], ["assets/rabbit-small.png", 32],
                   ["studio/icons/192.png", 192], ["studio/icons/512.png", 512]];
    const repo = path.resolve(__dirname, "../..");
    for (const [name, size, source, type] of [
      ["assets/audio.png", 384, "scripts/BunlaAudio.svg", "svg+xml"],
      ["play/icon.png", 384, "Play/Apple/Assets.xcassets/AppIcon.appiconset/icon_512x512@2x.png"],
      ["tempo/icon.png", 128, "Tempo/Assets.xcassets/AppIcon.appiconset/mac-512@2x.png"]
    ]) {
      tiles.push([name, size, await sample(read(repo, source), 1024, true, type)]);
    }
    for (const [name, size, reference] of tiles) {
      const data = await sample(read(root, name), size);
      const ref = reference || (size === 32 ? small : full);
      const error = data.reduce((sum, v, i) => sum + Math.abs(v - ref[i]), 0) / data.length;
      assert.equal(data[3], 0, name + " must have rounded corners");
      assert.ok(data[16 * 32 * 4 + 3] >= 245, name + " must fill the canvas");
      assert.ok(error < (reference ? 9 : 5), name + " has a mean channel difference of " + error.toFixed(2));
    }
    console.log("Studio, Audio, Play and Tempo match native artwork, including Studio favicon and PWA sizes");
  } finally {
    await page.close();
  }
};

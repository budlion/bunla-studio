// SPDX-License-Identifier: Apache-2.0
import { Core, BLOCK } from "./core.js";

// Render from a private instance so playback can continue during a bounce.
// Allocate only the final PCM16 payload plus the fixed-size DSP scratch space.
function render({ assets, score, rate }) {
  const core = new Core(assets, rate);
  core.play(score, 0, false);
  const frames = score.length + Math.floor(rate * 1.5);
  const out = new ArrayBuffer(44 + frames * 4);
  const view = new DataView(out);
  const u16 = (at, value) => view.setUint16(at, value, true);
  const u32 = (at, value) => view.setUint32(at, value, true);
  const text = (at, value) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, "RIFF"); u32(4, out.byteLength - 8); text(8, "WAVEfmt ");
  u32(16, 16); u16(20, 1); u16(22, 2);
  u32(24, rate); u32(28, rate * 4); u16(32, 4); u16(34, 16);
  text(36, "data"); u32(40, frames * 4);
  for (let frame = 0; frame < frames; frame += BLOCK) {
    const n = Math.min(BLOCK, frames - frame);
    core.dsp.render(n);
    for (let i = 0, pos = 44 + frame * 4; i < n; i++, pos += 4) {
      view.setInt16(pos, Math.round(core.left[i] * 32767), true);
      view.setInt16(pos + 2, Math.round(core.right[i] * 32767), true);
    }
  }
  return out;
}

self.onmessage = ({ data }) => {
  try {
    const wav = render(data);
    self.postMessage({ wav }, [wav]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};

// SPDX-License-Identifier: Apache-2.0
// This module runs in both the audio worklet and the WAV worker.
// Keep the shape and limits in sync with engine.c.
export const BLOCK = 2048;
export const FIELDS = 6;
export const EVENT = 5;
export const MAX_TRACKS = 24;
export const MAX_NOTES = 16384;

export class Core {
  constructor({ wasm, bank }, rate) {
    const module = wasm instanceof WebAssembly.Module ? wasm : new WebAssembly.Module(wasm);
    const dsp = this.dsp = new WebAssembly.Instance(module).exports;
    const memory = dsp.memory.buffer;
    if (!bank.byteLength || bank.byteLength > dsp.bank_limit()) throw Error("Invalid instrument bank size");
    new Uint8Array(memory, dsp.bank_ptr(), bank.byteLength).set(new Uint8Array(bank));
    if (!dsp.init(bank.byteLength, rate)) throw Error("Unsupported bank or audio sample rate");
    this.channels = new Float32Array(memory, dsp.channels_ptr(), MAX_TRACKS * FIELDS);
    this.events = new Uint32Array(memory, dsp.events_ptr(), MAX_NOTES * EVENT);
    this.left = new Float32Array(memory, dsp.output_ptr(), BLOCK);
    this.right = new Float32Array(memory, dsp.output_ptr() + 4 * BLOCK, BLOCK);
    dsp.stop();
  }

  play(score, beat, repeat) {
    const { channels, events, length, period } = score;
    const offset = Math.max(0, Math.round(beat * period));
    this.channels.set(channels);
    this.events.set(events);
    if (!this.dsp.play(channels.length / FIELDS, events.length / EVENT,
        offset >= length ? 0 : offset, length, period, +repeat)) {
      throw Error("Invalid audio sequence");
    }
    this.score = score;
  }

  fader(index, values) {
    if (!this.dsp.running() || !Number.isInteger(index) || index < 0 ||
        index * FIELDS >= this.score.channels.length || values.length !== 4) return;
    this.channels.set(values, index * FIELDS + 1);
    this.dsp.mix(0);
  }

  // Keep live fader movements separate from score changes. Volume, pan,
  // drive and send changes use the DSP's smoothed path without retriggering.
  update(score, repeat) {
    if (!this.dsp.running()) return;
    const { channels, events, length, period } = score;
    const prev = this.score;
    let same = length === prev.length && period === prev.period &&
      channels.length === prev.channels.length && events.length === prev.events.length;
    for (let i = 0; same && i < channels.length; i += FIELDS) {
      same = channels[i] === this.channels[i];
    }
    for (let i = 0; same && i < events.length; i++) same = events[i] === this.events[i];
    if (same) {
      this.channels.set(channels);
      this.dsp.mix(0);
      for (let i = 0; i < channels.length; i += FIELDS) {
        if (!prev.channels[i + 5] && channels[i + 5]) this.dsp.restore(i / FIELDS);
      }
      this.score = score;
    } else if (this.dsp.frame() < prev.length) {
      this.play(score, this.dsp.frame() / prev.period, repeat);
    }
  }

  get beat() {
    return Math.min(this.dsp.frame(), this.score.length) / this.score.period;
  }
}

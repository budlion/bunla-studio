// SPDX-License-Identifier: Apache-2.0
// This module runs in both the audio worklet and the WAV worker.
// Keep the shape and limits in sync with engine.c.
export const BLOCK = 2048;
export const FIELDS = 6;
export const EVENT = 5;
export const STRIP = 544;
export const BUSES = 48;
export const MAX_POINTS = 250000;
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
    this.monitorChannel = new Float32Array(memory,dsp.channels_ptr()+4*MAX_TRACKS*FIELDS,FIELDS);
    this.strips = new Float32Array(memory,dsp.strips_ptr(),(MAX_TRACKS+1)*STRIP);
    this.buses = new Float32Array(memory,dsp.buses_ptr(),BUSES);
    this.peaks = new Float32Array(memory,dsp.meters_ptr(),MAX_TRACKS+2);
    this.monitorIndex = -1;
    // The instrument bank's encoded bytes are no longer needed after init.
    this.points = new Float64Array(memory,dsp.points_ptr(),MAX_POINTS*4);
    this.ends = new Uint32Array(memory,dsp.ends_ptr(),MAX_TRACKS*6);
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
    this.monitorIndex = -1;
    this.mix(score,true);
  }

  monitor({index,strip,buses}) {
    this.dsp.monitor(index<0 ? MAX_TRACKS : index);
    this.monitorIndex = index;
    this.strips.set(strip,MAX_TRACKS*STRIP);
    if (index>=0 || !this.dsp.running()) this.buses.set(buses);
  }

  mix({channels,strips,buses,automation},initial=false) {
    const count = channels.length / FIELDS;
    if (this.dsp.running() && this.score.channels.length !== channels.length) return;
    this.channels.set(channels);
    this.buses.set(buses);
    if (automation) {
      this.points.set(automation.points);
      this.ends.set(automation.ends);
    }
    this.dsp.automate(automation ? automation.points.length/4 : 0);
    for (let i=0;i<count;i++) this.strips.set(strips[i],i*STRIP);
    if (this.monitorIndex>=0 && this.monitorIndex<count) {
      const i=this.monitorIndex;
      this.strips.set(strips[i],MAX_TRACKS*STRIP);
      for (let j=1;j<5;j++) this.monitorChannel[j]=channels[i*FIELDS+j];
    }
    this.dsp.mix(+initial);
  }

  fader(index, values, strip) {
    if (!Number.isInteger(index) || index<0 || index>=MAX_TRACKS || values.length!==4) return;
    if (this.dsp.running() && index*FIELDS < this.score.channels.length) {
      this.channels.set(values,index*FIELDS+1);
      if (strip) this.strips.set(strip,index*STRIP);
    }
    if (this.monitorIndex===index) {
      this.monitorChannel.set(values,1);
      if (strip) this.strips.set(strip,MAX_TRACKS*STRIP);
    }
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
    // Sustain automation only changes note ends. Update those in place so a
    // pedal edit cannot erase the live monitor or reset the hall histories.
    let endsChanged = false, restore = 0;
    for (let i = 0; same && i < events.length; i += EVENT) {
      same = events[i] === this.events[i] && events[i+2] === this.events[i+2] &&
        events[i+3] === this.events[i+3] && events[i+4] === this.events[i+4];
      if (events[i+1] !== this.events[i+1]) {
        endsChanged = true;
        const frame = this.dsp.frame();
        if (events[i] < frame && Math.max(events[i+1],this.events[i+1]) > frame)
          restore |= 1 << events[i+2];
      }
    }
    if (same) {
      if (endsChanged) this.events.set(events);
      this.mix(score);
      for (let i=0;restore && i<MAX_TRACKS;i++) if (restore & (1<<i)) this.dsp.restore(i);
      this.score = score;
    } else if (this.dsp.frame() < prev.length) {
      this.play(score, this.dsp.frame() / prev.period, repeat);
    }
  }

  get beat() {
    return Math.min(this.dsp.frame(), this.score.length) / this.score.period;
  }
}

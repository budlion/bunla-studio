// SPDX-License-Identifier: Apache-2.0
// This module runs in both the audio worklet and the WAV worker.
// Keep the shape and limits in sync with engine.c.
import { beatAtFrame, frameAtBeat } from "./tempo.js";

export const BLOCK = 2048;
export const FIELDS = 6;
export const EVENT = 5;
export const STRIP = 24 + 16 * 40;
export const BUSES = 48;
export const MAX_POINTS = 250000;
export const MAX_TRACKS = 24;
export const MAX_NOTES = 16384;
export const MAX_CUES = 512;

export class Core {
  constructor({ wasm, bank }, rate) {
    const module = wasm instanceof WebAssembly.Module ? wasm : new WebAssembly.Module(wasm);
    const dsp = new WebAssembly.Instance(module).exports;
    this.renderSpan = dsp.render;
    this.dsp = {...dsp, render: frames => this.render(frames)};
    this.cursors = new Uint32Array(MAX_TRACKS+1);
    this.base = new Array(MAX_TRACKS);
    const memory = dsp.memory.buffer;
    if (!bank.byteLength || bank.byteLength > dsp.bank_limit()) throw Error("Invalid instrument bank size");
    new Uint8Array(memory, dsp.bank_ptr(), bank.byteLength).set(new Uint8Array(bank));
    if (!dsp.init(bank.byteLength, rate)) throw Error("Unsupported bank or audio sample rate");
    this.channels = new Float32Array(memory, dsp.channels_ptr(), MAX_TRACKS * FIELDS);
    this.monitorChannel = new Float32Array(memory,dsp.channels_ptr()+4*MAX_TRACKS*FIELDS,FIELDS);
    this.strips = new Float32Array(memory,dsp.strips_ptr(),(MAX_TRACKS+1)*STRIP);
    this.buses = new Float32Array(memory,dsp.buses_ptr(),BUSES);
    this.cue = new Float32Array(memory,dsp.cue_ptr(),STRIP);
    this.gestures = new Float32Array(memory,dsp.gestures_ptr(),MAX_NOTES*2);
    this.onsets = new Float64Array(memory,dsp.onsets_ptr(),MAX_NOTES);
    this.programs = new Float64Array(memory,dsp.programs_ptr(),MAX_TRACKS*(MAX_CUES+1)*2);
    this.counts = new Uint32Array(memory,dsp.counts_ptr(),MAX_TRACKS);
    this.peaks = new Float32Array(memory,dsp.meters_ptr(),MAX_TRACKS+2);
    this.monitorIndex = -1;
    // The instrument bank's encoded bytes are no longer needed after init.
    this.points = new Float64Array(memory,dsp.points_ptr(),MAX_POINTS*4);
    this.ends = new Uint32Array(memory,dsp.ends_ptr(),MAX_TRACKS*6);
    this.tempo = new Float64Array(memory,dsp.tempo_ptr(),3*64+1);
    this.ticks = new Uint32Array(memory,dsp.ticks_ptr(),4*64+1);
    this.events = new Uint32Array(memory, dsp.events_ptr(), MAX_NOTES * EVENT);
    this.left = new Float32Array(memory, dsp.output_ptr(), BLOCK);
    this.right = new Float32Array(memory, dsp.output_ptr() + 4 * BLOCK, BLOCK);
    dsp.stop();
  }

  play(score, beat, repeat) {
    const { channels, events, length, period } = score;
    const offset = Math.max(0, Math.round(frameAtBeat(score,beat)));
    if (score.tempo) {
      this.tempo.set(score.tempo);
      this.ticks.set(score.ticks);
    }
    this.channels.set(channels);
    this.events.set(events);
    if (score.gestures) this.gestures.set(score.gestures);
    if (!this.dsp.play(channels.length / FIELDS, events.length / EVENT,
        offset >= length ? 0 : offset, length, period, +repeat, +score.excerpt,
        score.tempo ? (score.tempo.length-1)/3 : 0, +!!score.gestures)) {
      throw Error("Invalid audio sequence");
    }
    this.score = score;
    this.monitorIndex = -1;
    this.pinnedRig = null;
    this.mix(score,true);
  }

  // Reposition each affected lane once on a seek or loop, including
  // coincident rounded frames. During playback visit only cue boundaries.
  scenesAt(frame,reset) {
    let next=this.score.length;
    frame=Math.min(frame,next-1);
    for (let i=0;i<this.scenes.length;i++) {
      const {index,frames,plans}=this.scenes[i];
      let lo=0,hi=frames.length;
      while (hi-lo>1) {
        const mid=(lo+hi)>>1;
        if (frames[mid]<=frame) lo=mid;
        else hi=mid;
      }
      if (hi<frames.length) next=Math.min(next,frames[hi]);
      if (!reset && this.cursors[index]===lo) continue;
      this.cursors[index]=lo;
      if (index===MAX_TRACKS) {
        this.buses.set(plans[lo],24); // Hall A only
      } else {
        this.cue.set(lo ? plans[lo] : this.base[index]);
        this.dsp.rig(index,+!reset);
        if (this.monitorIndex===index && !this.pinnedRig) this.dsp.rig(MAX_TRACKS,+!reset);
      }
    }
    this.nextScene=next;
  }

  // Split a quantum in place. Both clients read the same two contiguous
  // output buffers. No temporary views, graph compilation or memory growth.
  render(frames) {
    if (!this.scenes?.length || !this.dsp.running() || frames>BLOCK || frames<=0)
      return this.renderSpan(frames,0);
    let offset=0;
    while (offset<frames) {
      const frame=this.dsp.frame();
      // Loop can be re-enabled after the final beat, during the tail.
      const n=frame<this.score.length ? Math.min(frames-offset,this.nextScene-frame)
        : this.dsp.looping() ? 1 : frames-offset;
      if (!this.renderSpan(n,offset)) return 0;
      offset+=n;
      const pos=this.dsp.frame();
      if (pos<this.score.length && (pos<frame || pos>=this.nextScene)) this.scenesAt(pos,false);
    }
    return 1;
  }

  monitor({index,strip,buses,followRig=true}) {
    this.dsp.monitor(index<0 ? MAX_TRACKS : index);
    this.monitorIndex = index;
    this.pinnedRig = followRig ? null : strip;
    this.strips.set(strip,MAX_TRACKS*STRIP);
    if (!this.dsp.running()) this.buses.set(buses);
    else if (followRig && index>=0 && this.cursors[index]) {
      this.cue.set(this.scenes.find(lane=>lane.index===index).plans[this.cursors[index]]);
      this.dsp.rig(MAX_TRACKS,0);
    }
  }

  mix({channels,strips,buses,automation,scenes,onsets},initial=false) {
    const count = channels.length / FIELDS;
    if (this.dsp.running() && this.score.channels.length !== channels.length) return;
    this.channels.set(channels);
    this.buses.set(buses);
    if (automation) {
      this.points.set(automation.points);
      this.ends.set(automation.ends);
    }
    this.dsp.automate(automation ? automation.points.length/4 : 0);
    for (let i=0;i<count;i++) {
      this.base[i]=strips[i];
      this.strips.set(strips[i],i*STRIP);
    }
    if (this.monitorIndex>=0 && this.monitorIndex<count) {
      const i=this.monitorIndex;
      this.strips.set(strips[i],MAX_TRACKS*STRIP);
      if (this.pinnedRig) {
        this.cue.set(this.pinnedRig);
        this.dsp.rig(MAX_TRACKS,0);
      }
      for (let j=1;j<5;j++) this.monitorChannel[j]=channels[i*FIELDS+j];
    }
    this.scenes=this.dsp.running() ? scenes : null;
    this.cursors.fill(0);
    this.counts.fill(0);
    if (onsets) this.onsets.set(onsets);
    if (this.scenes?.length) {
      for (const {index,programs} of scenes) if (programs) {
        this.programs.set(programs,index*(MAX_CUES+1)*2);
        this.counts[index]=programs.length/2;
      }
      this.scenesAt(this.dsp.frame(),true);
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
      if (strip) this.strips.set(this.pinnedRig??strip,MAX_TRACKS*STRIP);
    }
    if (strip && this.dsp.running() && this.scenes?.length) {
      const lane=this.scenes.find(s=>s.index===index);
      if (lane) {
        this.base[index]=strip;
        if (lane.programs) this.programs[index*(MAX_CUES+1)*2+1]=strip[4];
        if (this.cursors[index]) {
          this.cue.set(lane.plans[this.cursors[index]]);
          this.dsp.rig(index,0);
          if (index===this.monitorIndex && !this.pinnedRig) this.dsp.rig(MAX_TRACKS,0);
        }
      }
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
      channels.length === prev.channels.length && events.length === prev.events.length &&
      score.tempo?.length === prev.tempo?.length && score.gestures?.length === prev.gestures?.length;
    if (score.gestures) for (let i=0;same && i<score.gestures.length;i++) {
      same = score.gestures[i] === prev.gestures[i];
    }
    // Equal total duration does not imply equal timing inside the piece.
    if (score.tempo) for (let i=0;same && i<score.tempo.length;i++) {
      same = score.tempo[i] === prev.tempo[i];
    }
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
      this.play(score, this.beat, repeat);
    }
  }

  get beat() {
    const frame=this.dsp.frame(), score=this.score;
    if (frame>=score.length) return score.stop;
    const beat=beatAtFrame(score,frame);
    // A rounded downbeat can be a fraction of a sample early. Report its
    // actual bar number when a seek or an update lands on that sample.
    const nearest=Math.round(beat);
    return score.ticks?.[nearest]===frame ? nearest : beat;
  }
}

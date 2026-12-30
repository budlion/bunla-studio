// SPDX-License-Identifier: Apache-2.0
import { Core } from "./core.js";

class StudioProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    try {
      this.core = new Core(options.processorOptions, sampleRate);
      // Never structured-clone the worklet's entire WebAssembly memory.
      this.meterFrame = new Float32Array(this.core.peaks.length);
      this.meterClock = 0;
      this.meterActive = false;
      this.port.onmessage = ({ data }) => this.command(data);
      this.port.postMessage({ type: "ready" });
    } catch (error) {
      this.port.postMessage({ type: "error", message: error.message });
    }
  }

  command(msg) {
    const { dsp } = this.core;
    switch (msg.type) {
      case "play":
        this.ticket = msg.ticket;
        this.repeat = msg.repeat;
        this.clock = 0;
        this.core.play(msg.score, msg.beat, msg.repeat);
        break;
      case "stop": dsp.stop(); break;
      case "fader": this.core.fader(msg.index, msg.values, msg.strip); break;
      case "mix": this.core.mix(msg.plan); break;
      case "update": this.core.update(msg.score, this.repeat); break;
      case "loop": this.repeat = msg.enabled; dsp.loop(+msg.enabled); break;
      case "clickSettings": {
        const { voice, division, volume, beats } = msg.settings;
        dsp.click_settings(voice, division, volume, ...beats);
        break;
      }
      case "metronome": dsp.metronome(+msg.enabled); break;
      case "down":
        this.core.monitor(msg.monitor);
        dsp.key_down(msg.key, ...msg.params);
        if (msg.released) dsp.key_up(msg.key);
        break;
      case "up": dsp.key_up(msg.key); break;
      case "audition": this.core.monitor(msg.monitor); dsp.audition(...msg.params); break;
    }
  }

  process(_, outputs) {
    if (!this.core) return false;
    const [left, right] = outputs[0];
    const { dsp } = this.core;
    const playing = dsp.running();
    const active = dsp.render(left.length);
    if (active) {
      for (let i = 0; i < left.length; ++i) {
        left[i] = this.core.left[i];
        right[i] = this.core.right[i];
      }
    }
    if ((active || this.meterActive) && ((this.meterClock-=left.length)<=0 || !active)) {
      this.meterFrame.set(this.core.peaks);
      this.port.postMessage({type:"meters",peaks:this.meterFrame});
      this.core.peaks.fill(0);
      this.meterActive = !!active;
      this.meterClock = sampleRate/20;
    }
    if (playing && ((this.clock -= left.length) <= 0 || !dsp.running())) {
      this.clock = sampleRate / 30;
      this.port.postMessage({ ticket: this.ticket, beat: this.core.beat,
        type: dsp.running() ? "beat" : "end" });
    }
    return true;
  }
}

registerProcessor("bunla-studio", StudioProcessor);

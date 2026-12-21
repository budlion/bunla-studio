// SPDX-License-Identifier: Apache-2.0
import { MAX_TRACKS, MAX_NOTES, FIELDS, EVENT } from "./core.js";

const voices = ["piano", "epiano", "guzheng", "guitar", "bass", "strings", "drums"];
const waveRate = 48000;
const asset = name => globalThis.BUNLA_ASSETS?.["engine/" + name] ?? new URL("./" + name, import.meta.url);

async function bytes(name) {
  const response = await fetch(asset(name));
  if (!response.ok) throw Error("Could not load " + name);
  return response.arrayBuffer();
}

function number(n, min, max, integer = false) {
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw RangeError("Value outside the audio engine range");
  }
  return n;
}

function channel(voice, { volume = .72, pan = 0, reverb = .16, drive = 0 }) {
  const id = voices.indexOf(voice);
  if (id < 0) throw RangeError("Unknown instrument");
  return [id, number(volume, 0, 1), number(pan, -1, 1), number(reverb, 0, 1), number(drive, 0, 1)];
}

function paramsFor(voice, pitch, velocity, track) {
  const [id, ...mix] = channel(voice, track);
  return [id, number(pitch, 0, 127, true), number(velocity, 1, 127, true), ...mix];
}

// Sort and quantize once on the page, never in the audio callback. Quantize
// absolute ends so adjacent notes meet even for non-integer frames per beat.
export function pack({ bpm, bars, tracks }, rate) {
  const beats = number(bars, 1, 64, true) * 4;
  const period = 60 * number(rate, 8000, 192000) / number(bpm, 40, 220);
  const length = Math.round(beats * period);
  const channels = new Float32Array(FIELDS * number(tracks.length, 1, MAX_TRACKS, true));
  const solo = tracks.some(t => t.solo);
  const rows = [];
  tracks.forEach((track, index) => {
    const audible = !track.mute && (!solo || track.solo);
    channels.set([...channel(track.voice, track), audible ? 1 : 0], index * FIELDS);
    if (track.notes.length + rows.length > MAX_NOTES) throw RangeError("Too many notes");
    for (const { pitch, velocity, start, duration } of track.notes) {
      const first = Math.min(length - 1, Math.round(number(start, 0, beats) * period));
      const end = number(start + number(duration, 1 / 3840, beats + 1e-6), 0, beats + 1e-6);
      rows.push([first, Math.max(first + 1, Math.round(end * period)), index,
        number(pitch, 0, 127, true), number(velocity, 1, 127, true)]);
    }
  });
  rows.sort((a, b) => a[0] - b[0]);
  const events = new Uint32Array(rows.length * EVENT);
  rows.forEach((note, i) => events.set(note, i * EVENT));
  return { channels, events, length, period };
}

export class Engine {
  constructor() {
    this.sequence = 0;
    this.click = false;
    this.repeat = false;
    this.keys = new Map();
    this.lastKey = 0;
    this.releaseAll = () => this.releaseKeys();
    this.visibility = () => { if (document.hidden) this.releaseKeys(); };
    globalThis.window?.addEventListener("blur", this.releaseAll);
    globalThis.window?.addEventListener("pagehide", this.releaseAll);
    globalThis.document?.addEventListener("visibilitychange", this.visibility);
  }

  get ready() { return !!this.assets; }

  async init() {
    if (this.closed) throw Error("Engine disposed");
    if (this.ready) return;
    if (!this.loading) {
      this.loading = Promise.all([bytes("engine.wasm"), bytes("bank.bin")])
        .then(async ([wasm, bank]) => {
          // ArrayBuffer loading also works with generic binary MIME types.
          // Keep the bytes for audio realms without module structured cloning.
          await WebAssembly.compile(wasm);
          if (this.closed) throw Error("Engine disposed");
          this.assets = { wasm, bank };
        }).finally(() => { this.loading = null; });
    }
    await this.loading;
  }

  async connect() {
    if (this.closed) throw Error("Engine disposed");
    // Unlock audio synchronously from a play or key gesture, before any fetch.
    const context = this.context ??= new AudioContext({ latencyHint: "interactive" });
    if (!context.audioWorklet) throw Error("Audio requires a secure context");
    const resume = context.state === "running" ? undefined : context.resume();
    if (!this.opening) {
      this.opening = this.open(context).catch(error => {
        this.opening = null;
        throw error;
      });
    }
    // A blocked output can leave resume() pending indefinitely. The offline
    // worker stays available even when the device cannot start live audio.
    let timer;
    const unlocked = !resume ? undefined : Promise.race([
      resume, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error("Audio output is suspended")), 4500);
      })
    ]);
    try {
      await Promise.all([unlocked, this.opening]);
    } finally {
      clearTimeout(timer);
    }
  }

  async open(context) {
    context.onstatechange = () => {
      if (context.state !== "running") this.releaseKeys();
    };
    await Promise.all([this.init(), context.audioWorklet.addModule(asset("processor.js"))]);
    if (this.closed) throw Error("Engine disposed");
    const node = new AudioWorkletNode(context, "bunla-studio", {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: this.assets
    });
    await new Promise((resolve, reject) => {
      const fail = message => {
        clearTimeout(timer);
        node.disconnect();
        node.port.close();
        if (this.node === node) {
          this.node = this.opening = null;
          const previous = this.transport;
          this.stop();
          previous?.onEnd?.();
        }
        reject(Error(message));
      };
      const timer = setTimeout(() => fail("Audio start timed out"), 15000);
      node.onprocessorerror = () => fail("Audio worklet failed");
      node.port.onmessage = ({ data }) => {
        if (data.type === "error") return fail(data.message);
        if (data.type === "ready") {
          clearTimeout(timer);
          if (this.closed) return fail("Engine disposed");
          this.node = node;
          this.metronome(this.click);
          return resolve();
        }
        const transport = this.transport;
        if (!transport || data.ticket !== this.sequence) return;
        if (data.type === "end") this.transport = null;
        transport.onBeat?.(data.beat);
        if (data.type === "end" && data.ticket === this.sequence) transport.onEnd?.();
      };
      node.connect(context.destination);
    });
  }

  async play(score, startBeat = 0, loop = false, onBeat, onEnd) {
    const ticket = ++this.sequence;
    this.repeat = !!loop;
    this.keys.clear();
    this.transport = { score, onBeat, onEnd };
    try {
      await this.connect();
      if (ticket !== this.sequence) return;
      const packed = pack(this.transport.score, this.context.sampleRate);
      this.node.port.postMessage({ type: "play", score: packed, repeat: this.repeat,
        beat: Number.isFinite(startBeat) ? startBeat : 0, ticket });
      this.transport.started = true;
    } catch (error) {
      if (ticket !== this.sequence) return;
      this.stop();
      throw error;
    }
  }

  // While dragging a fader, leave the event list in the audio worklet.
  fader(index, track) {
    if (!this.transport?.started || !this.transport.score.tracks[index]) return;
    this.node.port.postMessage({ type: "fader", index, values: channel(track.voice, track).slice(1) });
  }

  update(score) {
    if (!this.transport) return;
    this.transport.score = score;
    if (this.transport.started) {
      this.node.port.postMessage({ type: "update", score: pack(score, this.context.sampleRate) });
    }
  }

  stop() {
    this.sequence++;
    this.keys.clear();
    this.transport = null;
    this.node?.port.postMessage({ type: "stop" });
  }

  loop(enabled) {
    this.repeat = !!enabled;
    this.node?.port.postMessage({ type: "loop", enabled: this.repeat });
  }

  metronome(enabled) {
    this.click = !!enabled;
    this.node?.port.postMessage({ type: "metronome", enabled: this.click });
  }

  async audition(voice, pitch, velocity = 90, track = {}) {
    const ticket = this.sequence;
    const params = paramsFor(voice, pitch, velocity, track);
    await this.connect();
    if (ticket === this.sequence) this.node.port.postMessage({ type: "audition", params });
  }

  async keyDown(id, voice, pitch, velocity = 90, track = {}) {
    const ticket = this.sequence;
    const params = paramsFor(voice, pitch, velocity, track);
    this.keyUp(id);
    this.lastKey = (this.lastKey + 1) >>> 0 || 1;
    const press = { key: this.lastKey, released: false, sent: false };
    this.keys.set(id, press);
    try {
      await this.connect();
      if (ticket !== this.sequence) return;
      // The key may already have gone up while the worklet was loading.
      this.node.port.postMessage({ type: "down", key: press.key, released: press.released, params });
      press.sent = true;
    } catch (error) {
      if (this.keys.get(id) === press) this.keys.delete(id);
      throw error;
    }
  }

  keyUp(id) {
    const press = this.keys.get(id);
    if (!press) return;
    this.keys.delete(id);
    press.released = true;
    if (press.sent) this.node?.port.postMessage({ type: "up", key: press.key });
  }

  releaseKeys() {
    for (const id of this.keys.keys()) this.keyUp(id);
  }

  async wav(score) {
    const packed = pack(score, waveRate);
    await this.init();
    if (this.cancelExport) throw Error("A WAV export is already running");
    if (this.closed) throw Error("Engine disposed");
    const worker = new Worker(asset("export.js"), { type: "module" });
    try {
      const pcm = await new Promise((resolve, reject) => {
        this.cancelExport = () => reject(Error("Export cancelled"));
        worker.onmessage = ({ data }) => data.error ? reject(Error(data.error)) : resolve(data.wav);
        worker.onerror = event => reject(Error(event.message || "Audio export failed"));
        worker.onmessageerror = () => reject(Error("Could not read the WAV export"));
        worker.postMessage({ assets: this.assets, score: packed, rate: waveRate });
      });
      return new Blob([pcm], { type: "audio/wav" });
    } finally {
      worker.terminate();
      this.cancelExport = null;
    }
  }

  async dispose() {
    this.closed = true;
    globalThis.window?.removeEventListener("blur", this.releaseAll);
    globalThis.window?.removeEventListener("pagehide", this.releaseAll);
    globalThis.document?.removeEventListener("visibilitychange", this.visibility);
    this.stop();
    this.cancelExport?.();
    this.node?.disconnect();
    this.node?.port.close();
    this.assets = this.node = this.opening = null;
    await this.context?.close();
    this.context = null;
  }
}

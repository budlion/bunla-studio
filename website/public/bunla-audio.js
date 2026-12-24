import { initialLanguage, setLanguage, getSprite } from "./music.js?v=1";
import { navigation } from "./navigation.js?v=2";

const one = selector => document.querySelector(selector);
const deck = one(".device"), play = one("#listen-mix"), video = one("video");
const knobs = [...deck.querySelectorAll("input")];
const imageLabels = [...document.querySelectorAll("[data-alt]")].map(el => [el,el.alt,el.dataset.alt]);
let lang = initialLanguage();
const t = (zh, en) => lang === "en" ? en : zh;
const refreshMenu = navigation(t);
const copy = [...document.querySelectorAll("[data-en]")].map(el => [el,el.textContent,el.dataset.en]);
const description = one('meta[name="description"]'), zhDescription = description.content;
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let failure = false;
function feedback() {
  const loading = deck.dataset.state === "loading", playing = deck.dataset.state === "playing";
  const action = loading ? t("取消","Cancel") : playing ? t("暂停","Pause") : t("播放","Play");
  play.setAttribute("aria-label", action + t("双轨试听"," two-track demo"));
  one("#action-name").textContent = action;
  one("#demo-note").textContent = failure ? t("音色加载失败，请点播放重试。","Couldn’t load the instruments. Press play to retry.")
    : loading ? t("正在准备两轨琴声…","Loading both instruments…")
    : t("双轨试听 · 点播放，上下拖动旋钮试试。","Try the mix · Press play, then drag a dial up or down.");
}
function translate() {
  document.documentElement.lang = t("zh-CN","en");
  document.title = "Bunla Audio · " + t("Mac 音频路由与应用混音","Audio routing and app mixing for Mac");
  description.content = t(zhDescription,"Adjust the volume of each Mac app, listen to a backing track and record separate WAV files with Bunla Audio.");
  for (const [el,zh,en] of copy) el.textContent = t(zh,en);
  for (const [el,zh,en] of imageLabels) el.alt = t(zh,en);
  for (const link of document.querySelectorAll("[data-home]")) link.href = "./?lang=" + lang;
  one("#lang span").textContent = t("EN","中文");
  one("#lang").setAttribute("aria-label",t("Switch to English","切换到中文"));
  one(".overview-zoom img").alt = t("总览中的吉他录音和耳机回放连线","Guitar recording and headphone playback paths in Overview");
  one(".console-zoom img").alt = t("放大调音台截图，查看各个应用的独立推子和主控电平表","Enlarge the Console screenshot with individual app faders and a master meter");
  video.setAttribute("aria-label",t("音频路由与应用混音演示","Audio routing and App mixer demo"));
  refreshMenu();
  feedback();
}
one("#lang").onclick = () => {
  lang = t("en","zh");
  setLanguage(lang);
  translate();
};

// Render an eight-bar duet from the same one-octave samples as the practice room.
// One common clock keeps the two tracks aligned, even on a backgrounded tab.
const seconds = 16;
const chords = [[0,4,7],[7,11,2],[9,0,4],[4,7,11],[5,9,0],[0,4,7],[5,9,0],[7,11,2]];
const melody = [[12,11,9,7],[7,2,7],[9,7,4,0],[4,7,11],[9,5,4,5],[7,4,0],[5,9,7,5],[2,7,11,12]];
async function render(buffer, part) {
  const rate = buffer.sampleRate;
  const offline = new OfflineAudioContext(1, rate * seconds, rate);
  function note(pitch, when, duration, level, octave = 1) {
    const src = offline.createBufferSource(), envelope = offline.createGain();
    src.buffer = buffer;
    src.playbackRate.value = octave;
    envelope.gain.setValueAtTime(0,when);
    envelope.gain.linearRampToValueAtTime(level,when+.008);
    envelope.gain.setValueAtTime(level,when+duration*.63);
    envelope.gain.linearRampToValueAtTime(0,when+duration);
    src.connect(envelope).connect(offline.destination);
    src.start(when,pitch*2);
    src.stop(when+duration);
  }
  chords.forEach(([root,third,fifth],i) => {
    const start = i*2;
    if (part === 0) {
      const times = melody[i].length === 3 ? [0,.75,1.25] : [0,.5,1,1.5];
      melody[i].forEach((pitch,j) => note(pitch, start+times[j], (times[j+1] ?? 2)-times[j], j ? .72 : .94));
    } else {
      note(root,start,1.9,.68,.5);
      note(third,start+.5,.9,.46,third > 7 ? .5 : 1);
      note(fifth,start+1,.94,.58);
      note(third,start+1.5,.48,.36);
    }
  });
  const result = await offline.startRendering();
  const samples = result.getChannelData(0);
  let peak = .001;
  for (const sample of samples) peak = Math.max(peak,Math.abs(sample));
  for (let i=0;i<samples.length;i++) samples[i] *= .44/peak;
  return result;
}

const canvas = one("canvas"), ctx = canvas.getContext("2d");
let context, buffers, output, channels, playing = [], request = 0, start = 0, position = 0, frame = 0;
const value = i => knobs[i].valueAsNumber/100;
function paint() {
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.lineCap = "round";
  ctx.lineWidth = 5;
  for (let track = 0;track<2;track++) {
    ctx.strokeStyle = track ? "#ffda82" : "#ffacc8";
    const data = buffers?.[track].getChannelData(0);
    const center = 34 + track * 72;
    ctx.beginPath();
    for (let i=0;i<112;i++) {
      let strength = .36 + .28*Math.sin(i*.63+track) + .23*Math.sin(i*2.14) + .13*Math.sin(i*1.48);
      if (data) {
        strength = 0;
        const end = (i+1)*data.length/112;
        for (let j=Math.floor(i*data.length/112);j<end;j+=12) strength=Math.max(strength,Math.abs(data[j])/.44);
      }
      const h = Math.max(.35,30*Math.sqrt(Math.abs(strength)*value(track)*value(2)));
      ctx.moveTo(i*8+5,center-h);
      ctx.lineTo(i*8+5,center+h);
    }
    ctx.stroke();
  }
}
function clock(at) {
  one("time").textContent = "00:" + String(Math.floor(at)).padStart(2,"0");
  one(".needle").style.left = (2.3 + 59.3 * at/seconds) + "cqw";
}
function tick() {
  const at = Math.max(0,context.currentTime-start) % seconds;
  clock(motion.matches ? Math.floor(at) : at);
  frame = requestAnimationFrame(tick);
}
function pause() {
  request++;
  cancelAnimationFrame(frame);
  if (playing.length) {
    position = Math.max(0,context.currentTime-start) % seconds;
    const now = context.currentTime;
    output.gain.cancelScheduledValues(now);
    output.gain.setTargetAtTime(0,now,.005);
    for (const src of playing) src.stop(now+.03);
    const previous = output, inputs = channels;
    setTimeout(() => {
      for (const gain of inputs) gain.disconnect();
      previous.disconnect();
    },100);
    playing = [];
  }
  deck.dataset.state = "idle";
  feedback();
}
play.onclick = async () => {
  if (deck.dataset.state !== "idle") return pause();
  const token = ++request;
  video.pause();
  failure = false;
  deck.dataset.state = "loading";
  feedback();
  try {
    context ??= new AudioContext();
    const ready = context.resume();
    const rendering = buffers ?? Promise.all(["guitar","piano"].map((part,i)=>getSprite(context,part).then(b=>render(b,i))));
    const [,audio] = await Promise.all([ready,rendering]);
    if (token!==request) return;
    buffers=audio;
    paint();
    output = context.createGain();
    output.gain.value = value(2);
    output.connect(context.destination);
    channels = buffers.map((buffer,i)=>{
      const gain = context.createGain();
      gain.gain.value = value(i);
      gain.connect(output);
      const src = context.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(gain);
      playing.push(src);
      return gain;
    });
    const when = context.currentTime + .04;
    start = when - position;
    for (const src of playing) src.start(when,position);
    deck.dataset.state = "playing";
    feedback();
    tick();
  } catch {
    if (token !== request) return;
    failure = true;
    pause();
  }
};
function update(i) {
  const knob = knobs[i];
  knob.parentElement.style.setProperty("--angle", (value(i)-.5)*270+"deg");
  knob.setAttribute("aria-valuetext",knob.value+"%");
  if (playing.length) (i===2 ? output : channels[i]).gain.setTargetAtTime(value(i),context.currentTime,.015);
  paint();
}
knobs.forEach((knob,i)=>{
  let drag;
  knob.oninput = () => update(i);
  knob.onpointerdown = event => {
    if (!event.isPrimary || event.button!==0) return;
    event.preventDefault();
    knob.focus({preventScroll:true});
    knob.setPointerCapture(event.pointerId);
    drag = {id:event.pointerId,x:event.clientX,y:event.clientY,initial:knob.valueAsNumber};
  };
  knob.onpointermove = event => {
    if (drag?.id!==event.pointerId) return;
    knob.value = String(drag.initial + (drag.y-event.clientY+event.clientX-drag.x)*.72);
    update(i);
  };
  knob.onlostpointercapture = () => { drag=undefined; };
  knob.ondblclick = () => { knob.value=knob.defaultValue; update(i); };
  update(i);
});
one("#reset-mix").onclick = () => {
  knobs.forEach((knob,i)=>{knob.value=knob.defaultValue;update(i);});
  failure = false;
  feedback();
};
video.addEventListener("play",pause);
document.addEventListener("visibilitychange",()=>{ if (document.hidden) pause(); });
window.addEventListener("pagehide",pause);
translate();

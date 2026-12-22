import { initialLanguage, setLanguage, firstBar, notes, syllables, getSprite } from "./music.js?v=1";

const $ = id => document.getElementById(id);
let lang = initialLanguage();
const t = (en, zh) => lang === "zh" ? zh : en;
const voices = {
  piano: { id:0, name:() => t("Piano", "钢琴") },
  guzheng: { id:7, name:() => t("Guzheng", "古筝") },
  guitar: { id:1, name:() => t("Guitar", "电吉他") }
};

// The room supplies four fixed-do pitches and an instrument. No arbitrary
// asset paths, HTML or project content can be loaded from a shared link.
function readBar(hash) {
  const params = new URLSearchParams(hash.slice(1));
  const pitches = params.get("bar")?.split(".");
  const voice = params.get("voice");
  if (pitches?.length !== 4 || !pitches.every(n => /^(r|[0-9]|1[0-2])$/.test(n)) ||
      !Object.hasOwn(voices, voice)) return { bar:firstBar, voice:"piano" };
  return { bar:pitches.map(n => n === "r" ? null : Number(n)), voice };
}
const { bar, voice } = readBar(location.hash);
const firstReply = voice === "guzheng" ? "piano" : "guzheng";
const gap = bar[2] === null;
const keyName = n => n === undefined ? "?" : n === null ? t("Rest","停") : n === 12 ? "Do′" : syllables[n];
let state = { step:0, third:gap ? undefined : bar[2], ending:undefined, answer:firstReply };
const undo = [], redo = [];
const call = () => [bar[0], bar[1], state.third, bar[3]];
const reply = () => [7, 4, 2, state.ending];
const role = i => i ? t("Reply", "回答") : t("Call", "提问");

let context, playing = false, original = false, playback = 0, frame, loading;
let quiet = false;
const sources = new Set();

function playLabel() {
  const start = [t("Hear four beats","听四拍"), t("Replay","再听一遍"), t("Replay","再听一遍"), t("Play both","听两句")];
  $("play").textContent = playing ? t("■  Stop","■  停止") : "▶  " + start[state.step];
}

function stop() {
  ++playback;
  cancelAnimationFrame(frame);
  clearTimeout(loading);
  for (const src of sources) src.stop();
  sources.clear();
  if (original) {
    original = false;
    $("music").replaceChildren();
    row(call(), voice, 0);
  }
  for (const el of document.querySelectorAll(".hit")) el.classList.remove("hit");
  playing = false;
  playLabel();
  $("note").textContent = feedback();
}

async function play(before = false) {
  stop();
  quiet = false;
  const current = playback;
  playing = true;
  playLabel();
  $("error").textContent = "";
  if (before) {
    original = true;
    $("music").replaceChildren();
    row(bar, voice, 0);
  }
  const { step, answer } = state;
  const phrase = step === 3 ? [...call(), ...reply()] : step === 2 ? reply() : before || step === 0 ? bar : call();
  const tones = step === 3 ? [voice, answer] : [step === 2 ? answer : voice];
  try {
    context ??= new (window.AudioContext || window.webkitAudioContext)();
    loading = setTimeout(() => { $("note").textContent = t("Loading the instrument…","正在准备琴声…"); }, 350);
    const [, ...buffers] = await Promise.all([context.resume(), ...tones.map(v => getSprite(context, v))]);
    if (current !== playback) return;
    clearTimeout(loading);
    $("note").textContent = before ? t("Listen to the original four beats.","听听原来的四拍。") : feedback();
    const start = context.currentTime + .055;
    const beat = .60;
    phrase.forEach((pitch, i) => {
      if (pitch == null) return;
      const src = context.createBufferSource(), bus = context.createGain(), when = start + beat * i;
      src.buffer = buffers[Math.floor(i / 4)];
      bus.gain.setValueAtTime(.76, when);
      bus.gain.setValueAtTime(.76, when + .34);
      bus.gain.linearRampToValueAtTime(0, when + .585);
      src.connect(bus);
      bus.connect(context.destination);
      src.start(when, pitch * 2, .59);
      sources.add(src);
      src.onended = () => sources.delete(src);
    });
    const blocks = document.querySelectorAll(".step");
    let active = -1, lastBeat = performance.now();
    const tick = () => {
      if (current !== playback) return;
      const i = Math.floor((context.currentTime - start) / beat);
      if (active !== i) {
        blocks[active]?.classList.remove("hit");
        blocks[i]?.classList.add("hit");
        active = i;
        lastBeat = performance.now();
      } else if (performance.now() - lastBeat > 2000) {
        // An output device can disappear while the AudioContext still reports running.
        unavailable(current);
        return;
      }
      if (i < phrase.length) frame = requestAnimationFrame(tick);
      else {
        stop();
        if (step === 0) begin();
        if (before) $("note").textContent = t("Replay to hear your version.","点「再听一遍」听你的版本。");
      }
    };
    tick();
  } catch {
    unavailable(current);
  }
}

function unavailable(current) {
  if (current !== playback) return;
  stop();
  $("error").textContent = t("Sound unavailable. Try again or keep choosing notes in silence.",
    "暂时无法播放，请重试，或继续安静地选音。");
}

function begin() {
  stop();
  state.step = 1;
  draw(true);
}
function change(patch, listen = true) {
  stop();
  undo.push(state);
  redo.length = 0;
  state = {...state, ...patch};
  draw("step" in patch);
  if (listen && !quiet) play();
}
function move(from, to) {
  if (!from.length) return;
  stop();
  to.push(state);
  state = from.pop();
  draw(true);
}
function button(group, id, text, action, style = "", pressed = null) {
  const el = document.createElement("button");
  el.id = id;
  el.className = style;
  el.textContent = text;
  el.onclick = action;
  if (pressed !== null) el.setAttribute("aria-pressed", pressed);
  $(group).append(el);
}

function row(melody, tone, index) {
  const section = document.createElement("div");
  const strip = document.createElement("div");
  strip.className = "strip";
  const label = document.createElement("b");
  label.textContent = voices[tone].name();
  strip.append(label, role(index));
  const beats = document.createElement("div");
  beats.className = "beats";
  for (const [i,n] of melody.entries()) {
    const block = document.createElement("div");
    block.className = "step" + (index && i === 3 ? " reply" : "") + (n == null ? " empty" : "");
    block.style.setProperty("--ht", (13 + (n ?? 0) * 2.2) + "%");
    const count = document.createElement("small"), pitch = document.createElement("strong");
    count.textContent = i + 1;
    pitch.textContent = keyName(n);
    block.append(count, pitch);
    block.setAttribute("role", "img");
    const name = n === undefined ? t("your choice", "待选择") : keyName(n) + (n === null ? "" : " " + notes[n]);
    block.setAttribute("aria-label", t("Beat " + (i + 1) + ", ", "第" + (i + 1) + "拍，") + name);
    beats.append(block);
  }
  section.append(strip, beats);
  $("music").append(section);
}

function feedback() {
  const { step, third, ending } = state;
  if (step === 0) return t("Take turns on one screen. You’ll choose a note next.","共用一块屏幕，轮流来选音。");
  if (step === 3) return t("Where does the reply begin? Save your music before leaving.","第二句从哪儿开始？离开前记得保存。");
  const chosen = step === 1 ? third : ending;
  if (chosen === undefined) return step === 1 ? t("Pick a sound to hear the whole line.","选一个音，听听整句。")
    : t("Try humming the ending first.","也可以先把结尾哼出来。");
  if (chosen === null) return t("A rest gives the music a breath.","休止让音乐轻轻喘一口气。");
  if (step === 2 && ending === 7) return t("The last note jumps back up to Sol.","最后一个音跳回了高高的 Sol。");
  if (step === 1 && bar[1] === 4 && third === 5 && bar[3] === 7)
    return t("Mi, Fa, Sol climb up. Trace them with a finger.","Mi、Fa、Sol 一步步向上。用手指比划一下。");
  if (chosen === bar[0]) return t("That matches the first note of your tune.","这个音和整首曲子的第一个音一样。");
  return t("Trace the tune in the air. Did your hand move up or down?","用手比划旋律。手是抬起来了，还是落下去了？");
}

function instructions() {
  document.documentElement.lang = t("en","zh-CN");
  document.title = "Bunla Studio · " + t("A little duet", "小小二重奏");
  document.querySelector('meta[name="description"]').content = t(
    "Clap the missing beat, take turns choosing notes and save your two-bar duet as an editable Bunla Studio score.",
    "在空拍上拍手，轮流为两小节的二重奏选音，把乐谱保存为可以在 Bunla Studio 中编辑的工程。");
  $("lang").textContent = t("中文","English");
  $("lang").lang = t("zh-CN","en");
  $("lang").setAttribute("aria-label", t("切换到中文","Switch to English"));
  const room = "./?lang=" + lang;
  $("home").href = room;
  $("back").href = room + "#playground";
  $("back").textContent = t("← Back to the keyboard","← 回到四拍练习");
  $("credits").textContent = t("Music and credits","音乐与素材署名");
  $("parent").textContent = t("For families and teachers","给家长和老师");
  $("info").textContent = t(
    "At home, count to four together. Let your child choose a note or a rest. Sing the reply back to them and swap turns.",
    "在家里，一起数四拍。让孩子选一个音，或留一拍空白。把回答的旋律唱给孩子听，再互换角色。");
  $("teacher").textContent = t(
    "In class, split into two groups. One sings the call, the other answers. Change only the second instrument and ask which notes stayed the same.",
    "在课堂上，分两组轮流唱，一组提问，一组回答。只换第二句的乐器，请大家听听哪些音还一样。");
  $("example").textContent = t("Listen for three replies on harp, guzheng and guqin →","听竖琴、古筝和古琴轮流接句 →");
  $("example").href = room + "#string-film";
  const sheet = t("Family-Music.pdf", "Family-Music-zh-CN.pdf");
  $("worksheet").href = "assets/" + sheet;
  $("worksheet").download = "Bunla-" + sheet;
  $("worksheet").textContent = t("Print the four games (one-page PDF)", "打印四个音乐游戏（中文单页 PDF）");
  $("privacy").textContent = t(
    "No account or microphone needed. The address may include the opening four beats. This page remembers your language. Opening Web Studio passes the duet to the editor in this tab. The editor may open on GitHub Pages.",
    "无需账号或麦克风。网址可能包含最初的四拍。此页会记住你的语言。选择网页版编曲时，二重奏会在当前标签页中传给编辑器。编辑器可能在 GitHub Pages 上打开。");
  $("studio-fallback").href = "./studio.html?lang=" + lang;
  $("studio-fallback").textContent = t("Open Web Studio after saving →","保存后打开网页版编曲 →");
  $("open-score").textContent = t(
    "This JSON keeps both parts, including rests and instruments. With a grown-up, save other work in Bunla Studio first. Choose All tools → Open project and select Bunla-Duet.json. Playback may sound different.",
    "JSON 工程会保留两句的音符、休止和乐器。请和大人一起先在 Bunla Studio 中保存手头的工程，再点「全部工具 → 打开工程」，选择 Bunla-Duet.json。回放音色可能略有不同。");
  $("preview").href = room + "#download";
  $("preview").textContent = t("Bunla Studio for Mac · Download and installation","Bunla Studio Mac 版 · 下载与安装");
}

function draw(focus = false) {
  const main = document.querySelector("main");
  if (main.dataset.current !== String(state.step)) {
    main.dataset.current = String(state.step);
    main.classList.remove("arrive");
    requestAnimationFrame(() => main.classList.add("arrive"));
  }
  const former = document.activeElement.id;
  const { step, third, ending, answer } = state;
  for (const [id,txt,len] of [["undo",t("Undo","撤销"),undo.length], ["redo",t("Redo","重做"),redo.length]]) {
    $(id).title = txt;
    $(id).setAttribute("aria-label",txt);
    $(id).disabled = !len;
  }
  $("stage").textContent = t("A little duet   /   ","小小二重奏   ·   ") +
    [t("Listen","听一听"), t("Your turn","换你来"), t("Reply","接一句"), t("Together","合起来")][step];
  $("heading").textContent = [
    gap ? t("Can you hear the gap?","听，哪一拍空着？") : t("Can you clap beat three?","试着在第三拍拍手"),
    t("What goes on beat three?","第三拍，你来选"),
    t("How will you end it?","最后一拍，怎么收尾？"),
    t("Two lines, one little tune.","两句合成一首小曲")
  ][step];
  $("tip").textContent = [
    gap ? t("Clap once when the third beat goes quiet.","第三拍安静下来时，拍一下手。") : t("Listen to your four beats. Clap along on the third.","听听你弹的四拍，数到第三拍时拍一下手。"),
    gap ? t("Try Do, then Fa. You can keep the quiet beat, too.","听听 Do 和 Fa，也可以让这一拍安静。") : t("Keep your note, try another or leave a rest.","保留原来的音，换一个音，或留一拍空白。"),
    t("Pass it on. Let the next player choose the last beat.","换个人来。让下一位选最后一拍。"),
    t("Play both lines. Then change just the second instrument.","把两句连起来听。试着只换第二句的乐器。")
  ][step];
  for (const id of ["music","transport","choices","next","error"]) $(id).replaceChildren();
  $("music").className = step === 3 ? "pair" : "";
  if (step !== 2) row(step === 0 ? bar : call(), voice, 0);
  if (step >= 2) row(reply(), answer, 1);

  button("transport","play","",() => playing ? stop() : play(),"primary");
  playLabel();
  if (step === 0) button("next","silent",t("Choose without sound →","安静地选音 →"),() => {
    quiet = true;
    begin();
  },"quiet");
  if (step === 1 && third !== undefined) button("transport","before",t("Original","听原句"),() => play(true),"plain");
  if (step === 1 || step === 2) {
    const chosen = step === 1 ? third : ending;
    const choices = step === 1 ? new Set([0,5,bar[2],null]) : [0,7,null];
    for (const n of choices) {
      button("choices", "pick" + n, keyName(n),
        () => chosen === n ? !quiet && play() : change(step === 1 ? {third:n} : {ending:n}), "", chosen === n);
    }
    if (chosen !== undefined) {
      button("next","keep", step === 1 ? t("Add a reply  →","接下一句  →") : quiet ? t("See my duet  →","看我的小曲  →") : t("Play my duet  →","听我的小曲  →"),
        () => change({step:step+1}), "gold");
    }
  }
  $("handoff").hidden = step !== 3;
  $("studio-fallback").hidden = true;
  if (step === 3) {
    const alt = answer === "piano" ? "guzheng" : "piano";
    button("transport","voice",alt === "piano" ? t("Let piano reply","换钢琴回答") : t("Let guzheng reply","换古筝回答"),
      () => change({answer:alt}));
    button("next","open-studio",t("Edit in Web Studio →","在网页版继续编曲 →"), openStudio, "gold");
    button("next","save",t("Save duet · JSON","保存二重奏 · JSON"), save);
    button("next","retake",t("Change the ending","改结尾"), () => change({step:2},false), "quiet");
  }
  $("note").textContent = feedback();
  if (focus) $("heading").focus();
  else if (former) $(former)?.focus({preventScroll:true});
}

// Generate a fresh version 3 project locally. Unplayed beats have no note
// events. All start positions count from the beginning of the project.
function uuid() {
  const u = crypto.getRandomValues(new Uint8Array(16));
  u[6] = (u[6] & 15) | 64;
  u[8] = (u[8] & 63) | 128;
  return Array.from(u, (b,i) => ([4,6,8,10].includes(i) ? "-" : "") + b.toString(16).padStart(2,"0")).join("").toUpperCase();
}

function score() {
  const bars = [0,1].map(i => ({
    label:role(i), bpm:100, endBPM:100, n:4, d:4, keySignature:{fifths:0,mode:"major"}
  }));
  const parts = [call(),reply()].map((melody,i) => {
    const instrument = voices[i ? state.answer : voice];
    const notes = melody.flatMap((n,k) => n == null ? [] : [{
      id:uuid(), pitch:60+n, start:4*i+k, velocity:k ? 74 : 83, duration:.82, bend:0, lag:0, style:"normal"
    }]);
    return {
      id:uuid(), name:instrument.name() + " · " + bars[i].label, instrument:instrument.id, notes,
      clips:[], curves:{}, ducking:0, highDB:0, lowDB:0, midDB:0, mute:false, pan:0, piano:"concert",
      rig:{bypass:false,output:.5,pedals:[],positions:{},source:"electric"}, rigCues:[], root:60,
      sendA:.06, sendB:0, solo:false, tone:[.75,.5,.5,.15], volume:.67, zones:[]
    };
  });
  return {
    version:3, id:uuid(), title:t("A little duet","小小二重奏"), bars, parts,
    impulses:["",""], rooms:[],
    halls:[
      {damping:.51,decay:.24,enabled:true,legacy:false,mix:.36,predelay:.135},
      {damping:.64,decay:.66,enabled:true,legacy:false,mix:.43,predelay:.39}
    ],
    master:{gainDB:0,threshold:-12,ceiling:-2,highDB:0,lowDB:0,midDB:0,ratio:1.6}
  };
}

function openStudio() {
  stop();
  try {
    const music = JSON.stringify(score());
    if (location.hostname === "bunla-studio.app") {
      location.assign("./studio.html?lang=" + lang + "#duet=" + encodeURIComponent(music));
    } else {
      sessionStorage.setItem("bunla.web.handoff", music);
      location.assign("./studio.html?lang=" + lang);
    }
  } catch {
    // A private or storage-restricted browser may still allow a file download.
    $("error").textContent = t(
      "This tab couldn’t pass your duet to the editor. Choose Save duet · JSON, then open Bunla-Duet.json in Web Studio.",
      "此标签页无法直接传递乐谱。请先点「保存二重奏 · JSON」，再在网页版编曲中打开 Bunla-Duet.json。");
    $("studio-fallback").hidden = false;
  }
}

function save() {
  stop();
  const link = document.createElement("a");
  link.download = "Bunla-Duet.json";
  link.href = URL.createObjectURL(new Blob([JSON.stringify(score())], {type:"application/json"}));
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  $("note").textContent = t("Look for Bunla-Duet.json in your downloads.","请在下载目录找到 Bunla-Duet.json。");
}

$("undo").onclick = () => move(undo,redo);
$("redo").onclick = () => move(redo,undo);
$("lang").onclick = () => {
  stop();
  lang = t("zh","en");
  setLanguage(lang);
  instructions();
  draw();
};
document.addEventListener("keydown", e => {
  if (e.key === "Escape") stop();
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    $(e.shiftKey ? "redo" : "undo").click();
  }
});
document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
window.addEventListener("pagehide", stop);
instructions();
draw();

import { mountNight } from "./night.js?v=5";
import { navigation } from "./navigation.js?v=2";
import { initialLanguage, setLanguage, getSprite, notes, syllables, firstBar } from "./music.js?v=1";
import { waves } from "./waveforms.js?v=3";

const one = (selector) => document.querySelector(selector);
const all = (selector) => Array.from(document.querySelectorAll(selector));
const label = (el, text) => el.setAttribute("aria-label", text);
const press = (el, pressed) => el.setAttribute("aria-pressed", String(pressed));
let english = initialLanguage() === "en";
const t = (zh, en) => english ? en : zh;
const bilingual = all("[data-en]").map(el => [el, el.textContent, el.dataset.en]);
const translatedArt = all("[data-alt]").map(el => [el, el.alt, el.dataset.alt]);

// A single media element keeps the three performances mutually exclusive.
const tracks = [
  {
    side: "A", name: "Jiangyue", title: ["江月", "Jiangyue"], duration: 98.2575, parts: 17,
    cue: ["听古筝的快音，二胡在上方拉出长句。", "Follow the long erhu line above the rippling guzheng."],
    opening: ["记住大提琴的八个低音，听它们在每四小节回来。", "Count the eight cello notes. They return every four bars."]
  },
  {
    side: "B", name: "Twin", title: ["双弦回声", "Twin Echoes"], duration: 85.9665, parts: 17,
    cue: ["听节奏吉他突然收住，弦乐接过旋律。", "Listen for the strings when the rhythm guitars drop out."],
    opening: ["先是清音分解和弦，再是两把吉他从左右进入。", "The clean arpeggio gives way to guitars on the left and right."]
  },
  {
    side: "C", name: "Classical", title: ["三把小提琴", "Three Violins"], duration: 248.845, parts: 5,
    cue: ["听第 19 小节那串三十二分音符。哪把小提琴接了下一句？", "Bar 19 brings a rush of 32nd notes. Which violin takes it next?"],
    opening: ["大提琴与羽管键琴铺底，三把小提琴在第 3、5、7 小节依次进入。", "Over cello and harpsichord, the violins enter in bars 3, 5 and 7."]
  }
];
const song = one("#song");
const seek = one("#seek");
const toggle = one("#toggle");
const record = one("#record");
const sessionChoice = new URL(location.href).searchParams;
let side = Math.max(0, tracks.findIndex(track => track.side === sessionChoice.get("side")));
let full = sessionChoice.get("take") === "full";
const edition = one("#edition");
const duration = () => full ? tracks[side].duration : 30;
const stamp = s => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2,"0");
const recording = () => "audio/" + tracks[side].name + (full ? "-full" : "") + ".mp3";
let songRequest = 0;
let seekTo = null;

function updateTransport() {
  const playing = !song.paused && !song.ended;
  const action = (playing ? t("暂停", "Pause ") : t("播放", "Play ")) + t(...tracks[side].title);
  toggle.classList.toggle("on", playing);
  record.classList.toggle("playing", playing);
  label(toggle, action);
  label(record, action);
}

function displayTime(seconds) {
  const value = Math.max(0, Math.min(duration(), seconds));
  seek.value = value;
  const timestamp = stamp(value);
  one("#elapsed").textContent = timestamp;
  seek.setAttribute("aria-valuetext", timestamp + " / " + stamp(Math.round(duration())));
  for (const stop of all("#progress stop")) stop.setAttribute("offset", value / duration());
}

function drawTrack() {
  all("[data-track]").forEach((button, i) => press(button, i === side));
  all(".sleeve img").forEach((image, i) => {
    if (i === side && image.dataset.src && !image.hasAttribute("src")) image.src = image.dataset.src;
    image.hidden = i !== side;
  });
  requestAnimationFrame(positionIndicator);
  one("#playError a").href = recording();
  one("#score-file").href = "examples/Canon-" + tracks[side].name + ".json";
  one("#edit-score").href = "./studio.html?lang=" + t("zh","en") + "&canon=" + tracks[side].name.toLowerCase();
  label(one("#edit-score"), t("在网页版编辑","Edit in Web Studio · ") + t(...tracks[side].title));
  const title = t(...tracks[side].title);
  one("#score-intro").textContent = t("听《" + title + "》，看三个声部交织。", "Follow three voices in " + title + ".");
  const parts = tracks[side].parts;
  one("#score-file span").textContent = t("下载 " + parts + " 轨工程", parts + "-track project");
  label(one("#score-file"), t(...tracks[side].title) + " · " + t("", "Get the ") + one("#score-file span").textContent);
  seek.max = duration();
  one(".total").textContent = "/ " + stamp(Math.round(duration()));
  one("#edition span").textContent = full ? t("试听 30 秒", "30s preview") :
    t("听全曲", "Full track") + "  " + stamp(Math.round(tracks[side].duration));
  displayTime(seekTo ?? (song.ended ? 0 : song.currentTime));
  one("#peaks").setAttribute("d", waves[side + (full ? tracks.length : 0)].map((height, i) =>
    "M" + (2 + i * 4) + " " + (30 - height * .28) + "v" + (height * .56)
  ).join(""));
  one("#listen-for span").textContent = t(...(full ? tracks[side].opening : tracks[side].cue));
  updateTransport();
}

const night = mountNight(() => {
  pauseSong();
  film.pause();
  stopKeys();
});

function pauseSong() {
  ++songRequest;
  song.pause();
  updateTransport();
}

async function playSong() {
  night.pause();
  film.pause();
  stopKeys();
  const request = ++songRequest;
  one("#playError").hidden = true;
  if (song.error) song.load();
  try {
    await song.play();
  } catch (err) {
    if (request === songRequest && err.name !== "AbortError") one("#playError").hidden = false;
  }
  updateTransport();
}

for (const control of [toggle, record]) {
  control.onclick = () => song.paused ? playSong() : pauseSong();
}
function selectRecording(index, complete) {
  if (index !== side || full !== complete) {
    pauseSong();
    side = index;
    full = complete;
    seekTo = null;
    song.src = recording();
    drawTrack();
    displayTime(0);
  }
  const url = new URL(location.href);
  if (side) url.searchParams.set("side", tracks[side].side); else url.searchParams.delete("side");
  if (full) url.searchParams.set("take", "full"); else url.searchParams.delete("take");
  url.hash = "listen";
  history.replaceState(null, "", url);
  playSong();
}
if (side || full) song.src = recording();
edition.onclick = () => selectRecording(side, !full);
all("[data-track]").forEach((button, i) => {
  button.onclick = () => selectRecording(i, full);
});
seek.oninput = () => {
  const position = Number(seek.value);
  displayTime(position);
  if (song.readyState) {
    song.currentTime = position;
  } else {
    seekTo = position;
    if (song.preload === "none") {
      song.preload = "metadata";
      song.load();
    }
  }
};
song.onloadedmetadata = () => {
  if (seekTo !== null) song.currentTime = seekTo;
  seekTo = null;
};
song.ontimeupdate = () => { if (seekTo === null) displayTime(song.currentTime); };
song.onplay = song.onpause = updateTransport;
song.onended = () => { updateTransport(); displayTime(0); };
song.onerror = () => { one("#playError").hidden = false; updateTransport(); };

// Use the same film for all three entrances. Native controls also take the floor.
const film = one("#replies");
const cues = all("[data-cue]");
const filmError = one("#film-error");
function updateCue() {
  const active = film.ended || !film.readyState ? null
    : cues.filter(button => Number(button.dataset.cue) <= film.currentTime).pop();
  for (const button of cues) {
    if (button === active) button.setAttribute("aria-current", "time");
    else button.removeAttribute("aria-current");
  }
}
film.onplay = () => {
  if (film.paused) return;
  night.pause();
  pauseSong();
  stopKeys();
  filmError.hidden = true;
};
film.onloadedmetadata = film.ontimeupdate = film.onended = updateCue;
film.onerror = () => { filmError.hidden = false; };
for (const button of cues) {
  button.onclick = async () => {
    if (film.error) film.load();
    try {
      film.currentTime = Number(button.dataset.cue);
      await film.play();
    } catch (error) {
      if (error.name !== "AbortError") filmError.hidden = false;
    }
  };
}

const shortcuts = "AWSEDFTGYHUJK";
const phraseButton = one("#phrase");
const status = one("#playStatus");
const bar = firstBar.slice();
const sources = new Set();
const timers = new Set();
let voice = "piano";
let selected = 2;
let context;
let requestId = 0;
let running = false;
let audioMessage;

const keys = notes.map((name, index) => {
  const key = document.createElement("button");
  const accidental = name.includes("♯");
  key.className = accidental ? "black" : "white";
  if (accidental) {
    const before = notes.slice(0, index).filter(n => !n.includes("♯")).length;
    key.style.left = (100 * before / 8) + "%";
  } else {
    const solfege = document.createElement("b");
    solfege.textContent = syllables[index];
    key.append(solfege);
  }
  const shortcut = document.createElement("kbd");
  shortcut.textContent = shortcuts[index];
  key.append(shortcut);
  label(key, name + " · " + syllables[index] + " · " + shortcuts[index]);
  key.setAttribute("aria-keyshortcuts", shortcuts[index]);
  key.onclick = () => changeNote(index);
  one("#keys").append(key);
  return key;
});

const beats = bar.map((_, i) => {
  const beat = document.createElement("button");
  beat.innerHTML = "<small>0" + (i + 1) + "</small><span></span>";
  beat.onclick = () => {
    selected = i;
    drawBeats();
  };
  one("#beats").append(beat);
  return beat;
});

function drawBeats() {
  // Carry the notes in the fragment, never in a network request.
  const duet = "duet.html?lang=" + t("zh", "en");
  const phrase = bar.map(n => n ?? "r").join(".");
  one("#start-duet").href = duet;
  one("#continue-duet").href = duet + "#bar=" + phrase + "&voice=" + voice;
  beats.forEach((beat, i) => {
    const name = bar[i] === null ? t("休止", "Rest") : syllables[bar[i]];
    beat.querySelector("span").textContent = bar[i] === null ? "?" : name;
    beat.classList.toggle("rest", bar[i] === null);
    label(beat, t("第" + (i + 1) + "拍", "Beat " + (i + 1)) + " · " + name +
      (bar[i] === null ? "" : " " + notes[bar[i]]));
    press(beat, i === selected);
  });
  phraseButton.classList.toggle("on", running);
  one("#phrase span").textContent = running ? t("停止", "Stop") : t("听四拍", "Play four beats");
}

function message(pair) {
  audioMessage = pair;
  status.hidden = !pair;
  status.textContent = pair ? t(...pair) : "";
}

function stopKeys() {
  stopDeck();
  ++requestId;
  running = false;
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
  for (const source of sources) source.stop();
  sources.clear();
  for (const el of [...beats, ...keys]) el.classList.remove("now");
  message();
  drawBeats();
}

function later(delay, fn) {
  const timer = setTimeout(() => { timers.delete(timer); fn(); }, delay);
  timers.add(timer);
}

// Web Audio schedules sound. Timers only animate the visible keys.
async function perform(part, wholeBar) {
  night.pause();
  film.pause();
  pauseSong();
  stopKeys();
  const id = requestId;
  running = wholeBar;
  drawBeats();
  if (!wholeBar) keys[part[0]].classList.add("now");
  try {
    context ??= new AudioContext();
    later(300, () => message(["正在准备琴声…", "Loading the instrument…"]));
    const [, buffer] = await Promise.all([context.resume(), getSprite(context, voice)]);
    if (id !== requestId) return;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    message();
    const start = context.currentTime + .015;
    const interval = .60;
    part.forEach((note, i) => {
      if (note !== null) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        sources.add(source);
        source.onended = () => sources.delete(source);
        source.start(start + interval * i, note * 2, 1.65);
      }
      later(interval * i * 1000, () => {
        if (wholeBar) beats[i].classList.add("now");
        if (note !== null) keys[note].classList.add("now");
      });
      later(interval * (i + .86) * 1000, () => {
        beats[i].classList.remove("now");
        if (note !== null) keys[note].classList.remove("now");
      });
    });
    later(part.length * interval * 1000, () => { running = false; drawBeats(); });
  } catch {
    if (id !== requestId) return;
    stopKeys();
    message(["琴声暂时无法加载，请检查网络后重试。", "Couldn’t load the instrument. Check your connection and try again."]);
  }
}

function changeNote(i) {
  bar[selected] = i;
  perform([i], false);
}

phraseButton.onclick = () => running ? stopKeys() : perform(bar.slice(), true);
one("#resetBar").onclick = () => {
  selected = 2;
  bar.splice(0, 4, ...firstBar);
  stopKeys();
};
all("[data-voice]").forEach(button => {
  button.onclick = () => {
    const replay = running;
    voice = button.dataset.voice;
    all("[data-voice]").forEach(el => press(el, button === el));
    if (replay) perform(bar.slice(), true);
    else perform([bar[selected] ?? 0], false);
  };
});
document.addEventListener("keydown", event => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
      event.isComposing || event.target.matches("input, textarea, select, [contenteditable]") ||
      event.target.closest("#string-film") ||
      one("#photo").open || !/^Key[A-Z]$/.test(event.code)) return;
  const rect = one("#keys").getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > innerHeight) return;
  const index = shortcuts.indexOf(event.code.slice(3));
  if (index !== -1) {
    event.preventDefault();
    changeNote(index);
  }
});
window.addEventListener("pagehide", () => { film.pause(); pauseSong(); stopKeys(); });

// A shared figure sits beside the list on a wide display, inside the open
// chapter on a phone. Keep the same DOM node when crossing the breakpoint.
const chapters = all(".chapter h3 button");
const frame = one("#frame");
const screen = one("#screen");
const modal = one("#photo");
const narrow = matchMedia("(max-width:740px)");
let chapter = chapters[0];

function displayChapter() {
  const detail = document.getElementById(chapter.getAttribute("aria-controls"));
  if (narrow.matches) detail.append(frame);
  else one(".walk").append(frame);
  screen.src = "assets/" + chapter.dataset.image + ".webp";
  screen.alt = t(chapter.dataset.desc, chapter.dataset.english);
  if (!modal.open || paging.hidden) one("#photoTitle").textContent = screen.alt;
}

for (const button of chapters) {
  button.onclick = () => {
    chapter = button;
    for (const entry of chapters) {
      entry.setAttribute("aria-expanded", entry === chapter);
      document.getElementById(entry.getAttribute("aria-controls")).hidden = entry !== chapter;
    }
    displayChapter();
    if (narrow.matches && chapter.getBoundingClientRect().top < 0) {
      chapter.scrollIntoView({block:"start", behavior:"instant"});
    }
  };
}
narrow.addEventListener("change", displayChapter);
// The two screenshot collections share one accessible, dismissible dialog.
const shots = all("[data-shot]");
const selectors = all("[data-panel]");
const galleryButton = one("#showcase-view");
const paging = one("#gallery-paging");
const bank = one(".voice-bank");
const instrumentShot = one('[data-shot="harp"]');
const instruments = all("[data-instrument]");
let selectedInstrument = 0;
function presentInstrument() {
  const name=instruments[selectedInstrument].textContent;
  instrumentShot.alt = t(name+"演奏界面", name+" in Play instruments");
  label(bank,t("切换乐器","Choose an instrument"));
}
function selectInstrument(index) {
  selectedInstrument = (index+instruments.length)%instruments.length;
  instruments.forEach((el,i) => press(el,i===selectedInstrument));
  const id = instruments[selectedInstrument].dataset.instrument;
  instrumentShot.src = "assets/studio-"+id+".webp";
  if(!reducedMotion.matches) instrumentShot.animate([{opacity:.55,transform:"translateY(5px)"},{opacity:1,transform:"none"}],{duration:320,easing:"ease-out"});
  describeShot();
}
instruments.forEach((el,i)=>{
  el.onclick=()=>selectInstrument(i);
  el.onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
    e.preventDefault();
    selectInstrument(i+(e.key==="ArrowRight"?1:-1));
    instruments[selectedInstrument].focus({preventScroll:true});
  };
});
let touchOrigin;
galleryButton.addEventListener("touchstart",e=>{touchOrigin=e.touches.length===1?e.touches[0]:null},{passive:true});
galleryButton.addEventListener("touchend",e=>{
  if(!touchOrigin)return;
  const dx=e.changedTouches[0].clientX-touchOrigin.clientX;
  const dy=e.changedTouches[0].clientY-touchOrigin.clientY;
  touchOrigin=null;
  if(Math.abs(dx)<45||Math.abs(dy)>Math.abs(dx)*.6)return;
  if(e.cancelable)e.preventDefault();
  if(!bank.hidden)selectInstrument(selectedInstrument+(dx<0?1:-1));
  else chooseShot(currentShot+(dx<0?1:-1));
},{passive:false});
let currentShot = 0;
function describeShot() {
  const image = shots[currentShot];
  bank.hidden = image!==instrumentShot;
  galleryButton.classList.toggle("is-instrument",!bank.hidden);
  presentInstrument();
  const caption = one(".gallery-preview figcaption");
  caption.textContent = selectors[currentShot].querySelector("small").textContent;
  label(galleryButton, t("放大", "Enlarge") + " · " + image.alt);
}
function displayPhoto(image) {
  const photo = one("#photo img");
  photo.src = image.src;
  photo.alt = image.alt;
  one("#photoTitle").textContent = image.alt;
  one(".enlarged").scrollTo(0,0);
}
function chooseShot(index) {
  const next = (index + shots.length) % shots.length;
  galleryButton.style.setProperty("--shift", index < currentShot ? "-12px" : "12px");
  currentShot = next;
  shots.forEach((image,i) => { image.hidden = i !== next; press(selectors[i], i === next); });
  describeShot();
  if (modal.open && !paging.hidden) {
    displayPhoto(shots[next]);
    one("#shot-count").textContent = (next+1) + " / " + shots.length;
  }
}
selectors.forEach((button,i) => {
  button.onclick = () => chooseShot(i);
  button.onkeydown = event => {
    const direction = {ArrowRight:1, ArrowDown:1, ArrowLeft:-1, ArrowUp:-1}[event.key];
    if (!direction) return;
    event.preventDefault();
    chooseShot(i+direction);
    selectors[currentShot].focus({preventScroll:true});
  };
});
function openImage(gallery) {
  modal.classList.toggle("gallery-open", gallery);
  paging.hidden = !gallery;
  displayPhoto(gallery ? shots[currentShot] : screen);
  one("#shot-count").textContent = (currentShot+1) + " / " + shots.length;
  modal.showModal();
  one(".enlarged").scrollTo(0,0);
}
one("#zoom").onclick = () => openImage(false);
galleryButton.onclick = () => openImage(true);
one("#shot-back").onclick = () => chooseShot(currentShot-1);
one("#shot-next").onclick = () => chooseShot(currentShot+1);
modal.onkeydown = event => {
  if (paging.hidden || !["ArrowLeft","ArrowRight"].includes(event.key)) return;
  event.preventDefault();
  chooseShot(currentShot + (event.key === "ArrowRight" ? 1 : -1));
};
one("#dismiss").onclick = () => modal.close();
modal.onclick = event => { if (event.target === modal) modal.close(); };

const refreshMenu = navigation(t);

// Search both languages without throwing away the reader's place or folding preference.
const lookup = one("#lookup");
const more = one("#advanced-index");
const extraChapters = one("#advanced");
const rows = all("#features .feature").map(row => ({
  row,
  terms: allTerms(row) + " " + (row.dataset.terms || "").toLowerCase()
}));
function allTerms(row) {
  return Array.from(row.querySelectorAll("[data-en]"))
    .map(el => [el.textContent, el.dataset.en].join(" ")).join(" ").toLowerCase();
}
// Four cassettes share one melody and the practice room's original note samples.
const shelf=one("#features");
const cassette=one(".cassette");
const groups=all(".feature-family");
const tabs=all(".reel-nav button");
const snippets=[["piano"],["guitar"],["guzheng"],["piano","guitar","guzheng"]];
const captions=[["钢琴","Piano"],["吉他","Guitar"],["古筝","Guzheng"],["三件乐器合奏","All three instruments"]];
let family=0, spinning=false;
function deckLabel(){
  const text=t(...captions[family]);
  const cue=spinning?t("停止","Stop"):t("试听","Play");
  one(".cassette-listen span").textContent=cue+" · "+text;
  label(cassette,cue+" · "+text);
  one(".cassette-listen use").setAttribute("href",spinning?"#pause":"#play");
  press(cassette,spinning);
  one(".tape-header strong").textContent=text;
  one(".tape-header b").textContent="ABCD"[family];
  one(".tape-header i").textContent="BNL — 0"+(family+1);
}
function stopDeck(){
  if(spinning){spinning=false;deckLabel()}
}
cassette.onclick=async()=>{
  const wasPlaying=spinning;
  stopKeys();
  if(wasPlaying)return;
  night.pause();
  pauseSong();
  film.pause();
  spinning=true;
  deckLabel();
  one("#deck-error").textContent="";
  const id=requestId;
  try {
    context??=new AudioContext();
    await context.resume();
    const buffers=await Promise.all(snippets[family].map(v=>getSprite(context,v)));
    if(id!==requestId)return;
    const start=context.currentTime+.03;
    const gain=context.createGain();
    gain.gain.value=.78/buffers.length;
    gain.connect(context.destination);
    const phrase=[2,6,9,7,6,4,2];
    buffers.forEach((buffer,j)=>phrase.forEach((n,k)=>{
      const node=context.createBufferSource();
      node.buffer=buffer;node.connect(gain);sources.add(node);
      node.onended=()=>sources.delete(node);
      node.start(start+k*.42+j*.04,n*2,k===phrase.length-1?1.5:.76);
    }));
    later(4200,stopDeck);
  } catch {
    if(id===requestId){
      stopKeys();
      one("#deck-error").textContent=t("未能加载音色，请再试一次。","Could not load this sound. Please try again.");
    }
  }
};
function selectFamily(i){
  if(spinning)stopKeys();
  family=(i+groups.length)%groups.length;
  shelf.dataset.family=String(family);
  tabs.forEach((tab,j)=>press(tab,j===family));
  deckLabel();
  if(!reducedMotion.matches)one(".shell").animate([
    {opacity:.55,transform:"rotate(-6deg) translateY(9px)"},{opacity:1,transform:"rotate(-3deg)"}
  ],{duration:460,easing:"cubic-bezier(.19,.85,.25,1)"});
  findFeatures();
}
tabs.forEach((tab,i)=>{
  tab.onclick=()=>selectFamily(i);
  tab.onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
    e.preventDefault();selectFamily(i+(e.key==="ArrowRight"?1:-1));
    tabs[family].focus({preventScroll:true});
  };
});
function expandRow(row,expanded){
  row.querySelector("button").setAttribute("aria-expanded",String(expanded));
  row.querySelector("p").hidden=!expanded;
}
groups.forEach((group,i)=>{
  const entries=[...group.querySelectorAll(".feature")];
  entries.forEach((row,j)=>{
    const head=row.querySelector("h4"),button=document.createElement("button");
    button.type="button";
    button.append(head.querySelector("span"));
    head.append(button);
    button.setAttribute("aria-controls",row.querySelector("p").id="info-"+i+"-"+j);
    button.onclick=()=>{
      if(searching)return;
      const opening=button.getAttribute("aria-expanded")!=="true";
      entries.forEach(item=>expandRow(item,opening&&item===row));
    };
    expandRow(row,j===0);
  });
});

let beforeSearch = false;
let searching = false;
function findFeatures() {
  const query = lookup.value.trim().toLowerCase();
  if (!searching && query) beforeSearch = more.open;
  if(query&&spinning)stopKeys();
  shelf.classList.toggle("searching",!!query);
  one(".reel-nav").hidden=one(".deck").hidden=!!query;
  const words = query.split(/\s+/);
  let count = 0;
  for (const {row,terms} of rows) {
    row.hidden = !words.every(word => terms.includes(word));
    if (!row.hidden) count++;
  }
  for (const group of all(".feature-family, #advanced-index")) {
    group.hidden = !group.querySelector(".feature:not([hidden])");
  }
  groups.forEach((group,i)=>{
    if(!query)group.hidden=i!==family;
    group.querySelectorAll(".feature").forEach(row=>{
      const btn=row.querySelector("button");
      btn.disabled=!!query;
      row.querySelector("p").hidden=!query&&btn.getAttribute("aria-expanded")!=="true";
    });
  });
  if (query) more.open = !more.hidden;
  else if (searching) more.open = beforeSearch;
  searching = !!query;
  one("#matches").textContent = !query ? "" : count
    ? t("找到 " + count + " 项", count + (count === 1 ? " result" : " results"))
    : t("未找到。试试「录音」或「混响」。", "No results. Try “record” or “reverb”.");
}
lookup.oninput = findFeatures;
extraChapters.ontoggle = () => {
  if (!extraChapters.open && extraChapters.contains(chapter)) chapters[0].click();
};
for (const link of all("[data-jump]")) {
  link.onclick = event => {
    event.preventDefault();
    extraChapters.open = true;
    const item = chapters.find(button => button.dataset.image === link.dataset.jump);
    item.click();
    item.focus({preventScroll:true});
    item.scrollIntoView({block:"center"});
  };
}

function translate() {
  document.documentElement.lang = t("zh-CN", "en");
  one('meta[name="description"]').content = t(
    "听《夜航》的吉他从第九小节进来。认识 Bunla 的十款音乐工具，从记录旋律、编曲与排练，到录音、混音和分享。",
    "Hear the guitar enter at bar nine of Night Crossing. Explore ten Bunla tools for writing, rehearsal, recording and sharing."
  );
  document.title = "Bunla · " + t("编曲、混音与乐器演奏", "Arrange, mix and play");
  one("#lang span").textContent = t("EN", "中文");
  label(one("#lang"), t("Switch to English", "切换到中文"));
  for (const [element, zh, en] of bilingual) element.textContent = t(zh, en);
  for (const [image, zh, en] of translatedArt) image.alt = t(zh, en);
  for (const link of all("[data-studio]")) link.href = "./studio.html?lang=" + t("zh", "en") + (link.matches(".web-invite") ? "&stage=1" : "");
  for (const link of all("[data-desk]")) link.href = "./studio.html?lang=" + t("zh", "en") + "&" + link.dataset.desk + "=1";
  for (const link of all("[data-play-page]")) link.href = "./play/?lang=" + t("zh", "en");
  label(one(".web-link"), t("打开网页编曲", "Open Web Studio"));
  for (const link of all(".guide")) {
    link.href = t("Bunla-Studio-Guide-zh-CN.pdf", "Bunla-Studio-Guide-en.pdf");
  }
  refreshMenu();
  night.render();
  for (const link of all("[data-audio-page]")) link.href = "/products/audio.html?lang=" + t("zh", "en");
  label(lookup, t("查找功能", "Find features"));
  lookup.placeholder = t("查找功能，例如「混响」", "Search features, e.g. reverb");
  deckLabel();
  findFeatures();
  label(seek, t("播放进度", "Seek"));
  for (const button of cues) {
    const name = button.querySelector("span").textContent;
    label(button, t("从" + name + "开始播放", "Play from " + name) + " · " + button.querySelector("time").textContent);
  }
  label(one("#dismiss"), t("关闭", "Close"));
  drawTrack();
  drawBeats();
  message(audioMessage);
  displayChapter();
  describeShot();
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const trackRow = one(".sides");
function positionIndicator() {
  const selected = trackRow.querySelector('[aria-pressed="true"]');
  const bounds = selected.getBoundingClientRect();
  trackRow.style.setProperty("--bar-width", bounds.width + "px");
  trackRow.style.setProperty("--bar-x", (bounds.left - trackRow.getBoundingClientRect().left) + "px");
  trackRow.classList.add("measured");
}
new ResizeObserver(positionIndicator).observe(trackRow);
if (!reducedMotion.matches && "IntersectionObserver" in window) {
  const entries = new IntersectionObserver((rows) => {
    for (const row of rows) {
      if (!row.isIntersecting) continue;
      entries.unobserve(row.target);
      if (!reducedMotion.matches) row.target.classList.add("arrive");
    }
  }, {rootMargin:"0px 0px -3% 0px"});
  all(".web-invite, .gallery-copy, .gallery-preview, .lesson, .instrument, .film-notes, .studio > h2, .index-head, .download-card").forEach(el => entries.observe(el));
}

one("#lang").onclick = () => {
  english = !english;
  setLanguage(english ? "en" : "zh");
  translate();
};
translate();

// The file tip is a small, dismissible popover anchored to the player.
const scoreHelp = one("#open-score");
document.addEventListener("click", e => {
  if (!scoreHelp.contains(e.target)) scoreHelp.open = false;
});
document.addEventListener("keydown", e => {
  if (scoreHelp.open && e.key === "Escape" && !modal.open) {
    scoreHelp.open = false;
    scoreHelp.querySelector("summary").focus({preventScroll:true});
  }
});

function revealTarget(){
  if(location.hash==="#instruments")chooseShot(selectors.findIndex(el=>el.dataset.panel==="harp"));
  const target=document.getElementById(location.hash.slice(1));
  const group=target?.closest(".feature-family");
  if(group&&target.classList.contains("feature")){
    lookup.value="";
    selectFamily(groups.indexOf(group));
    group.querySelectorAll(".feature").forEach(row=>expandRow(row,row===target));
    target.scrollIntoView({block:"center"});
  }
}
window.addEventListener("hashchange",revealTarget);
revealTarget();

// Shared listening links still open at the selected arrangement, without autoplay.
if (!location.hash && (sessionChoice.has("side") || sessionChoice.has("take"))) {
  one("#listen").scrollIntoView({block:"start", behavior:"instant"});
}

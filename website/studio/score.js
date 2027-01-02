// One small, plain score type for editing, browser storage and audio.
// Every importer constructs new objects. Unknown fields never become commands.
export const MAX_BYTES = 8 * 1024 * 1024;
export const MAX_TRACKS = 24;
export const MAX_NOTES = 16384;
export const MAX_CUES = 512;
import {instruments as voices, VOICES} from "./engine/instruments.js";
import {normalizeRig,blankRig} from "./fx-rig.js";
import "./board.js";
export {VOICES};
export const DRUMS = Object.freeze([36,38,42,47,49,46,50,41,51,37,44]);

const messages = new Map(Object.entries({
  format:["Open a Bunla project or a web score.", "请选择 Bunla 工程或网页版乐谱。"],
  size:["Choose a file up to 8 MiB.", "请选择不超过 8 MiB 的文件。"],
  title:["Use 1 to 128 characters for titles and track names.", "曲名与音轨名限 1 到 128 个字符。"],
  tempo:["Set the tempo between 40 and 220 BPM.", "请把速度设在 40 到 220 BPM 之间。"],
  bars:["Use 1 to 64 four-beat bars.", "请使用 1 到 64 个四拍小节。"],
  tracks:["Use 1 to 24 tracks.", "请使用 1 到 24 条音轨。"],
  notes:["Use at most 16,384 notes in a score.", "每首乐谱最多容纳 16,384 个音符。"],
  voice:["Choose an instrument from this studio.", "请选择网页版支持的乐器。"],
  automation:["Check automation point order, range and curve shape.", "请检查自动化点的顺序、数值和曲线类型。"],
  rig:["Check the effect settings, cables and routing for a cycle.", "请检查效果器参数、接线和回路。"],
  board:["Check the pedalboard version, settings and connections.", "请检查效果器板版本、参数和接线。"],
  audioBoard:["Open this project in native Studio to keep its audio track and pedalboard.", "请在原生版 Studio 中打开工程，以保留音频轨和它的效果器板。"],
  mixer:["Check the track levels and pan.", "请检查各轨的音量、效果和声像。"],
  note:["Check the pitch, velocity and timing. Keep each note inside the song.", "请检查音高、力度和时值，音符不能超出乐曲范围。"],
  register:["The native instruments play keys 21 to 108. Save as MIDI or a web score to retain this range.", "原生乐器支持 21 至 108 号音高。请另存为 MIDI 或网页版乐谱以保留当前音域。"],
  substitute:["Some sounds use the closest available instrument.", "部分音色已改用最相近的乐器。"],
  percussion:["Some percussion keys use the closest available drum.", "部分打击乐音高已改用相近的鼓声。"],
  effects:["The mix uses simplified effects, articulation and automation.", "混音采用简化的效果、奏法和自动化。"],
  audio:["Recordings, custom samples and plug-ins stay in the source file.", "录音、自定义采样和插件保留在原文件中。"],
  timing:["Some timing changes were adjusted to fit 4/4 at 40–220 BPM.", "部分节拍或速度变化已调整为 4/4 拍和 40 至 220 BPM。"],
  midi:["Choose a valid type 0 or 1 MIDI file with beat-based timing.", "请选择有效的 0 或 1 型 MIDI 文件，使用按拍计时。"],
  midiControls:["Program changes and performance controls are simplified.", "音色切换和演奏控制已简化。"],
  release:["Notes without a release end at the track boundary.", "缺少松键信息的音符在音轨结尾停止。"],
  noNotes:["No playable notes found.", "未找到可以演奏的音符。"],
  pattern:["Check the Strudel syntax.", "请检查 Strudel 语法。"],
  stack:["Use a single instrument for this track or import the whole pattern.", "单轨请只用一种乐器，也可导入完整乐段。"],
  percussionExport:["This drum key has no Strudel equivalent. Save as MIDI or a web score.", "此打击乐音高无法用 Strudel 表示。请另存为 MIDI 或网页版乐谱。"],
  patternTiming:["This timing needs MIDI or a web score.", "请另存为 MIDI 或网页版乐谱以保留当前时值。"],
  patternExport:["Use 1 to 2,048 notes across nonempty tracks, or save a web score.", "请在非空音轨中使用 1 到 2,048 个音符，或另存为网页版乐谱。"]
}));

export class ScoreError extends Error {
  constructor(code, detail = "") {
    super(messages.get(code)[0] + (detail ? " " + detail : ""));
    this.code = code;
    this.detail = detail;
  }
}

export function describe(issue, lang = "en") {
  const code = typeof issue === "string" ? issue : issue?.code;
  const pair = messages.get(code);
  if (!pair) return issue?.message || String(issue);
  const zh = lang === true || /^zh/i.test(lang);
  const detail = issue?.detail || "";
  const location = /^Strudel (\d+):(\d+) /.exec(detail);
  if (zh) return pair[1] + (location ? " 第 " + location[1] + " 行第 " + location[2] + " 列。" : "");
  return pair[0] + (detail ? " " + detail : "");
}

const bad = code => { throw new ScoreError(code); };
const between = (value,lo,hi) => Number.isFinite(value) && value >= lo && value <= hi;
const integer = (value,lo,hi) => Number.isInteger(value) && value >= lo && value <= hi;
const clamp = (v,lo,hi) => Math.max(lo, Math.min(hi, v));
const sortNotes = (a,b) => a.start - b.start || a.pitch - b.pitch;
const textEncoder = new TextEncoder();
const isObject = obj => !!obj && typeof obj === "object" && !Array.isArray(obj);

function label(raw) {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 128 || /[\x00-\x1f\x7f\ud800-\udfff]/u.test(raw)) bad("title");
  return raw.trim();
}

export function makeTrack(voice = "piano") {
  if (!VOICES.includes(voice)) bad("voice");
  return { name:voices[voice][4], voice, volume:.72, pan:0, reverb:voice === "bass" ? .04 : .16,
    drive:0, mute:false, solo:false, notes:[] };
}

// Legacy projects omit the insert, secondary bus and master sections. Keep
// those paths neutral until the player actually configures them.
export const defaultHalls = () => [
  {damping:.51,decay:.24,enabled:true,legacy:false,mix:.36,predelay:.135},
  {damping:.64,decay:.66,enabled:true,legacy:false,mix:.43,predelay:.39}
];
export const defaultMaster = () =>
  ({gainDB:0,threshold:-12,ceiling:-2,highDB:0,lowDB:0,midDB:0,ratio:1.6});
const eqBands = ["lowDB","midDB","highDB"];
function validFields(raw,limits) {
  if (!isObject(raw)) bad("mixer");
  const out={};
  for (const [field,[low,high]] of Object.entries(limits)) {
    if (!between(raw[field],low,high)) bad("mixer");
    out[field]=raw[field];
  }
  return out;
}
function validHall(raw) {
  const hall=validFields(raw,{damping:[0,1],decay:[0,1],mix:[0,1],predelay:[0,1]});
  if (typeof raw.enabled!=="boolean"||typeof raw.legacy!=="boolean") bad("mixer");
  return {...hall,enabled:raw.enabled,legacy:raw.legacy};
}
function validRig(raw) {
  try { return normalizeRig(raw); }
  catch { bad("rig"); }
}
function masterBus(score) {
  const out={};
  if (score.master !== undefined) {
    out.master=validFields(score.master,{gainDB:[-60,24],threshold:[-80,0],ceiling:[-30,0],
      highDB:[-24,24],lowDB:[-24,24],midDB:[-24,24],ratio:[1,40]});
  }
  if (score.halls !== undefined) {
    if (!Array.isArray(score.halls)||score.halls.length!==2) bad("mixer");
    out.halls=Array.from(score.halls,validHall);
  }
  return out;
}
export const CURVE_LIMITS=Object.freeze({
  volume:[0,1.5],pan:[-1,1],sendA:[0,1],sendB:[0,1],expression:[0,1],pitch:[-24,24],sustain:[0,1]
});
function automation(points,beats,budget) {
  if(points===undefined)return {};
  if(!isObject(points))bad('automation');
  const curves={};
  for(const [channel,list] of Object.entries(points)) {
    if(!Object.hasOwn(CURVE_LIMITS,channel)||!Array.isArray(list)||list.length>8192)bad('automation');
    budget.count+=list.length;
    if(budget.count>250000)bad('automation');
    if(!list.length)continue;
    let last=-1;
    curves[channel]=Array.from(list,p=>{
      if(!isObject(p)||!between(p.beat,0,beats)||p.beat<=last||
        !between(p.value,...CURVE_LIMITS[channel])||!['linear','smooth','hold'].includes(p.shape))bad('automation');
      last=p.beat;
      return {beat:p.beat,value:p.value,shape:p.shape};
    });
  }
  return Object.keys(curves).length?{curves}:{};
}
export function trimCurves(track,end) {
  if(!track.curves)return;
  for(const [name,points] of Object.entries(track.curves)){
    const i=points.findIndex(p=>p.beat>end);
    if(i<0)continue;
    if(!i){track.curves[name]=[{...points[0],beat:end}];continue;}
    const a=points[i-1],b=points[i];
    points.length=i;
    if(a.beat===end)continue;
    let f=(end-a.beat)/(b.beat-a.beat);
    if(a.shape==='hold')f=0;
    if(a.shape==='smooth')f=f*f*(3-2*f);
    points.push({beat:end,value:clamp(a.value+(b.value-a.value)*f,...CURVE_LIMITS[name]),shape:a.shape});
  }
}

// A scene switches the entire insert or Room A at its beat. Unlike a
// continuous curve, a scene exactly at the end cannot affect the piece.
function checkBeat(beat,end) {
  if (!Number.isFinite(beat)||beat<0||beat>=end) bad("automation");
}
function scenes(list,end,key,read,budget) {
  if (list===undefined) return {};
  if (!Array.isArray(list)||list.length>MAX_CUES) bad("automation");
  if (!list.length) return {};
  let last=-1;
  const cues=Array.from(list,cue=>{
    if (!isObject(cue)) bad("automation");
    checkBeat(cue.beat,end);
    if (cue.beat<=last) bad("automation");
    last=cue.beat;
    return {beat:cue.beat,[key]:read(cue[key])};
  });
  // A duplicated track may contain hundreds of complete graphs. Stop
  // expanding them before building an oversized score in memory.
  budget.sceneBytes+=JSON.stringify(cues).length;
  if (budget.sceneBytes>MAX_BYTES) bad("size");
  return {[key==="rig"?"rigCues":"rooms"]:cues};
}
function editCue(list=[],end,beat,key,value) {
  checkBeat(beat,end);
  if (!Array.isArray(list)||list.length>MAX_CUES) bad("automation");
  const cues=list.slice();
  const i=cues.findIndex(c=>c?.beat>=beat);
  if (value===null) {
    if (cues[i]?.beat===beat) cues.splice(i,1);
  } else {
    cues.splice(i<0?cues.length:i,cues[i]?.beat===beat?1:0,{beat,[key]:value});
  }
  return cues;
}
export function setRigCue(score,index,beat,rig) {
  if (!integer(index,0,score.tracks.length-1)) bad("tracks");
  const tracks=score.tracks.slice(),track=tracks[index];
  tracks[index]={...track,rigCues:editCue(track.rigCues,score.bars*4,beat,"rig",rig)};
  return validate({...score,tracks});
}
export function setRoomCue(score,beat,hall) {
  return validate({...score,rooms:editCue(score.rooms,score.bars*4,beat,"hall",hall)});
}
export function trimScenes(score,end) {
  function trim(owner,key) {
    if (!owner[key]) return;
    owner[key]=owner[key].filter(c=>c.beat<end);
    if (!owner[key].length) delete owner[key];
  }
  trim(score,"rooms");
  if (score.barMarks) {
    score.barMarks=score.barMarks.filter(mark=>mark.bar*4<end);
    if (!score.barMarks.length) delete score.barMarks;
  }
  for (const track of score.tracks) trim(track,"rigCues");
}

function strip(track,index,count) {
  const out={};
  if (track.nativeInstrument!==undefined) {
    const fallback=alternateVoices.get(track.nativeInstrument);
    if (!fallback) bad("voice");
    // Choosing another web voice explicitly replaces the imported part.
    if (track.voice===fallback[0]) out.nativeInstrument=track.nativeInstrument;
  }
  for (const field of [...eqBands,"sendB","ducking"]) {
    if (track[field]===undefined) continue;
    const range=eqBands.includes(field)?[-18,18]:[0,1];
    if (!between(track[field],...range)) bad("mixer");
    if (track[field]!==0) out[field]=track[field];
  }
  if (track.sidechain!=null) {
    if (!integer(track.sidechain,0,count-1)||index===track.sidechain) bad("mixer");
    out.sidechain=track.sidechain;
  }
  if (track.rig!==undefined) out.rig=validRig(track.rig);
  if (track.board!==undefined) {
    try { out.board=globalThis.BunlaBoard.validate(track.board); }
    catch { bad("board"); }
  }
  return out;
}

// Web scores address sidechains by slot. A structural edit must follow the
// original source, even when its index changes or its track disappears.
export function duplicateTrack(score,index) {
  score.tracks.splice(index+1,0,structuredClone(score.tracks[index]));
  for (const track of score.tracks) if (track.sidechain>index) track.sidechain++;
}
export function removeTrack(score,index) {
  if (score.tracks.length<=1) return;
  score.tracks.splice(index,1);
  for (const track of score.tracks) {
    if (track.sidechain===index) { delete track.sidechain;delete track.ducking; }
    else if (track.sidechain>index) track.sidechain--;
  }
}

// Older readers ignore unfamiliar properties. Wrap board documents so those
// readers cannot open the song, silently discard the inserts and save over it.
export function webDocument(score) {
  return score.tracks.some(t=>t.board) ? {version:4,webScore:score} : score;
}

export function validate(score) {
  if (isObject(score) && "webScore" in score) {
    if (score.version!==4) bad("board");
    const parsed=normalizeScore(score.webScore);
    if (!parsed.tracks.some(t=>t.board)) bad("board");
    return parsed;
  }
  return normalizeScore(score);
}

function tempoFields({bars,bpm,tempoMap,tempoEnds}) {
  const out={};
  for (const [key,list] of Object.entries({tempoMap,tempoEnds})) {
    if (list===undefined) continue;
    if (!Array.isArray(list)||list.length!==bars) bad("tempo");
    out[key]=Array.from(list,value=>{
      if (!between(value,40,220)) bad("tempo");
      return value;
    });
  }
  if ((out.tempoMap && out.tempoMap[0]!==bpm) || (out.tempoEnds && !out.tempoMap)) bad("tempo");
  return out;
}

function marks(list,bars) {
  if (list===undefined) return {};
  if (!Array.isArray(list)||list.length>bars) bad("format");
  if (!list.length) return {};
  let last=-1;
  const barMarks=Array.from(list,mark=>{
    if (!isObject(mark)||!integer(mark.bar,last+1,bars-1)||typeof mark.label!=="string"||
        textEncoder.encode(mark.label).length>1024) bad("format");
    last=mark.bar;
    const out={bar:mark.bar,label:mark.label};
    if (mark.keySignature!==undefined) {
      const key=mark.keySignature;
      if (!isObject(key)||!integer(key.fifths,-7,7)||!["major","minor"].includes(key.mode)) bad("format");
      out.keySignature={fifths:key.fifths,mode:key.mode};
    }
    return out;
  });
  return {barMarks};
}

const styles = ["normal","legato","staccato","pizzicato","tremolo","roll","slide","vibrato","bend"];
function noteExpression({style="normal",bend=0,lag=0}) {
  if (!styles.includes(style)||!between(bend,-24,24)||!between(lag,0,.3)) bad("note");
  const out={};
  if (style!=="normal") out.style=style;
  if (bend) out.bend=bend;
  if (lag) out.lag=lag;
  return out;
}

function normalizeScore(score,nativeBeats) {
  if (!isObject(score)) bad("format");
  const { title, bars, bpm, tracks } = score;
  if (!integer(bars,1,64)) bad("bars");
  if (!between(bpm,40,220)) bad("tempo");
  const timing=tempoFields(score);
  if (!Array.isArray(tracks) || !integer(tracks.length,1,MAX_TRACKS)) bad("tracks");
  let count = 0;
  const budget={count:0,sceneBytes:0};
  const end=nativeBeats??bars*4;
  const normalized = Array.from(tracks, (track,index) => {
    if (!isObject(track) || !Array.isArray(track.notes)) bad("format");
    if ((count += track.notes.length) > MAX_NOTES) bad("notes");
    const {name, voice, volume, pan, reverb, drive, mute, solo} = track;
    if (!VOICES.includes(voice)) bad("voice");
    if (!between(volume,0,1.5) || ![reverb,drive].every(n => between(n,0,1)) || !between(pan,-1,1)
      || typeof mute !== "boolean" || typeof solo !== "boolean") bad("mixer");
    const notes = Array.from(track.notes, n => {
      if (!isObject(n)) bad("note");
      const { pitch, start, duration, velocity } = n;
      if (!integer(pitch,0,127) || !integer(velocity,1,127) || !between(start,0,bars*4)
        || !between(duration,1/3840,bars*4 + 1e-6) || start + duration > bars*4 + 1e-6) bad("note");
      return {pitch, start, duration, velocity, ...noteExpression(n)};
    }).sort(sortNotes);
    return {name:label(name), voice, volume, pan, reverb, drive, mute, solo, notes, ...strip(track,index,tracks.length),
      ...automation(track.curves,bars*4,budget),...scenes(track.rigCues,end,"rig",validRig,budget)};
  });
  const result={title:label(title), bpm, bars, ...timing, ...marks(score.barMarks,bars), tracks:normalized, ...masterBus(score),
    ...scenes(score.rooms,end,"hall",validHall,budget)};
  const timeEffects=normalized.reduce((sum,t)=>sum+(t.board?.graph.nodes
    .filter(n=>["delay","chorus","flanger","reverb"].includes(n.kind)).length??0),0);
  if (timeEffects>64) bad("board");
  const doc=webDocument(result);
  if((doc!==result||budget.count>30000||budget.sceneBytes)&&textEncoder.encode(JSON.stringify(doc)).length>MAX_BYTES)bad('size');
  return result;
}

// Native catalog entries with a related web sound. Retain the original
// register, GM program and instrument name for exchange, even after edits.
const alternateVoices=new Map([
  [33, ["strings",36,96,49,"Slow Strings"]],
  [44, ["bass",28,62,34,"Pick Bass"]],
  [93, ["flute",55,90,73,"Qudi"]],
  [105,["vibraphone",36,86,14,"Bianzhong"]]
]);

export function nativeVoice(id, piano) {
  if (id === 0) return piano === "harpsichord" ? "harpsichord" :
    piano === "tines" || piano === "fm" ? "epiano" : "piano";
  const match = VOICES.find(key => voices[key][0] === id);
  if (match) return match;
  if (alternateVoices.has(id)) return alternateVoices.get(id)[0];
  if ([1,37,38,39,40,41,42].includes(id)) return "guitar";
  if ([2,12,20,43,44,45,46].includes(id)) return "bass";
  if ([6,7,34,47,73,74,75,76].includes(id) || between(id,79,86)) return "guzheng";
  if (between(id,8,19) || between(id,32,36) || between(id,87,102)) return "strings";
  return "piano";
}

function importedLabel(raw, fallback) {
  if (typeof raw !== "string") return fallback;
  const value = raw.replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,128);
  return value.replace(/[\ud800-\udbff]$/, "") || fallback;
}

// Keep constant-tempo scores compact and leave legacy scores unchanged.
function barTempos(starts,ends) {
  const bpm=starts[0];
  const ramps=ends.some((v,i)=>v!==starts[i]);
  if (ramps) return {bpm,tempoMap:starts,tempoEnds:ends};
  return starts.some(v=>v!==bpm) ? {bpm,tempoMap:starts} : {bpm};
}

function nativeBars(bars,warnings) {
  let length=0;
  const starts=[],ends=[],barMarks=[];
  for (const b of bars) {
    if (!isObject(b) || !integer(b.n,1,32) || ![1,2,4,8,16].includes(b.d)
      || !between(b.bpm,20,320) || !between(b.endBPM,20,320)) bad("format");
    const bpm=clamp(b.bpm,40,220), end=clamp(b.endBPM,40,220);
    const beats=b.n*4/b.d;
    if (b.n!==4||b.d!==4||bpm!==b.bpm||end!==b.endBPM) warnings.add("timing");
    const aligned=length%4===0;
    if (aligned&&(b.label||b.keySignature)) {
      barMarks.push({bar:length/4,label:b.label??"",keySignature:b.keySignature});
    }
    length+=beats;
    if (length>256) bad("bars");
    // Other meters retain their beat positions. Sample the tempo at the
    // start of each web bar and keep ramps only for aligned four-beat bars.
    while (starts.length*4<length) {
      starts.push(bpm);
      ends.push(aligned&&beats===4 ? end : bpm);
    }
  }
  return {length,bars:starts.length,barMarks,...barTempos(starts,ends)};
}

function importNative(input) {
  const warnings = new Set();
  const { bars, parts } = input;
  if (!Array.isArray(bars) || !integer(bars.length,1,512) || !Array.isArray(parts)) bad("format");
  if (!integer(parts.length,1,MAX_TRACKS)) bad("tracks");
  if ((input.version===4)!==parts.some(p=>p?.board!=null)) bad("board");
  const {length,...timing}=nativeBars(bars,warnings);
  if (input.impulses !== undefined && !Array.isArray(input.impulses)) bad("format");
  if (input.impulses?.some(Boolean)) warnings.add("effects");
  let count = 0;
  const channels=parts.filter(p=>p?.instrument!==4);
  const ids=new Map();
  for (const [i,p] of channels.entries()) if (typeof p?.id==="string") {
    const id=p.id.toUpperCase();
    if (ids.has(id)) bad("mixer");
    ids.set(id,i);
  }
  const tracks = [];
  for (const p of parts) {
    if (!isObject(p) || !integer(p.instrument,0,106) || !Array.isArray(p.notes)) bad("format");
    if ((count += p.notes.length) > MAX_NOTES) bad("notes");
    if (p.clips?.length || p.zones?.length || p.sample || p.au || p.auInstrument || p.instrument === 4)
      warnings.add("audio");
    if (p.instrument === 4) {
      if (p.board!=null) bad("audioBoard");
      continue;
    }
    const voice = nativeVoice(p.instrument, p.piano);
    if (voices[voice][0] !== p.instrument || (p.instrument === 0 && !["concert","tines"].includes(p.piano)))
      warnings.add("substitute");
    if (!between(p.volume,0,1.5) || !between(p.sendA,0,1) || !between(p.sendB,0,1)) bad("mixer");
    const pedals = p.rig?.pedals ?? [];
    if (!Array.isArray(pedals) || pedals.length > 12) bad("format");
    const mix={board:p.board??undefined,curves:p.curves,rigCues:p.rigCues,lowDB:p.lowDB,midDB:p.midDB,highDB:p.highDB,sendB:p.sendB,ducking:p.ducking};
    if (alternateVoices.has(p.instrument)) mix.nativeInstrument=p.instrument;
    if (p.sidechain!=null) {
      if (typeof p.sidechain!=="string") bad("mixer");
      const slot=ids.get(p.sidechain.toUpperCase());
      if (slot===undefined) { delete mix.ducking;warnings.add("effects"); }
      else mix.sidechain=slot;
    }
    // Decode the old single overdrive dial only for its exact conversion.
    // A real node (including bypass, tone and position) remains editable.
    let drive=p.webDrive??0;
    if (p.rig!==undefined) {
      const rig=validRig(p.rig);
      const simple=!rig.links&&!rig.bypass&&rig.output===.5&&rig.source==="electric"&&!Object.keys(rig.positions).length;
      const first=rig.pedals[0];
      if (p.webQuickDrive===true&&simple&&pedals.length===1&&first.kind==="overdrive"&&first.on&&
          first.values[1]===.52&&first.values[2]===.5) drive=first.values[0];
      else if (!simple||pedals.length||p.webRig===true) mix.rig=rig;
    }
    const notes = p.notes.map(n => {
      if (!isObject(n) || (voice === "drums" && !integer(n.pitch,0,10))) bad("note");
      if ((n.style && n.style !== "normal") || n.bend || n.lag) warnings.add("effects");
      return {pitch:voice === "drums" ? DRUMS[n.pitch] : n.pitch,
        start:n.start, duration:n.duration, velocity:n.velocity,style:n.style,bend:n.bend,lag:n.lag};
    });
    tracks.push({name:importedLabel(p.name,voices[voice][4]),voice,volume:p.volume,pan:p.pan,
      reverb:p.sendA,drive,mute:p.mute,solo:p.solo,notes,...mix});
  }
  if (!tracks.length || (!count && warnings.has("audio"))) bad("noNotes");
  const bus=masterBus(input);
  // v3 always has complete master/room values. Retain a web default's
  // implicit state only if those exact values survived the exchange.
  const defaults=masterBus({master:defaultMaster(),halls:defaultHalls()});
  for(const name of ["master","halls"]) if(input.webDefaults?.[name]===true&&
      JSON.stringify(bus[name])===JSON.stringify(defaults[name]))delete bus[name];
  // Native meters may end partway through the last four-beat web bar.
  const score=normalizeScore({title:importedLabel(input.title,"Untitled"),...timing,
    tracks,...bus,rooms:input.rooms},length);
  return { score, warnings:[...warnings] };
}

export function fromJSON(text, {includeNativeID=false}={}) {
  if (typeof text !== "string") bad("format");
  if (text.length > MAX_BYTES || textEncoder.encode(text).length > MAX_BYTES) bad("size");
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/,"")); } catch { bad("format"); }
  if (!isObject(data)) bad("format");
  if ((data.version===3 || data.version===4) && Array.isArray(data.bars)) {
    const result = importNative(data);
    // File-open context only. Keep native identity out of the editable web score.
    if (includeNativeID && typeof data.id === "string") result.nativeID = data.id;
    return result;
  }
  return {score:validate(data), warnings:[]};
}

function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID().toUpperCase();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(bytes,(v,i) => ([4,6,8,10].includes(i) ? "-" : "") + v.toString(16).padStart(2,"0")).join("").toUpperCase();
}

// Match the native mapping for GM percussion outside its eleven-piece kit.
export function drumIndex(pitch) {
  const idx = DRUMS.indexOf(pitch);
  if (idx >= 0) return idx;
  return ({35:0,39:1,40:1,43:7,45:7,48:3,52:4,55:4,57:4,53:8,59:8})[pitch] ?? 2;
}

export function nativeInstrument(track, warn) {
  const [instrument,lo,hi] = voices[track.voice];
  if (instrument === 3 || track.notes.every(n => between(n.pitch,lo,hi))) return instrument;
  if (!track.notes.every(n => between(n.pitch,21,108))) bad("register");
  // Prefer keeping the written pitch over changing a musician's octave.
  warn("substitute");
  return 0;
}

export function toNative(input, warnings = []) {
  const score = validate(input);
  const warn = code => { if (!warnings.includes(code)) warnings.push(code); };
  const bars = Array.from({length:score.bars}, (_,i) => {
    const bpm=score.tempoMap?.[i]??score.bpm;
    return {bpm,endBPM:score.tempoEnds?.[i]??bpm,n:4,d:4,label:""};
  });
  for (const {bar,...mark} of score.barMarks??[]) Object.assign(bars[bar],mark);
  const partIDs=score.tracks.map(()=>uuid());
  const parts = score.tracks.map((t,i) => {
    let instrument;
    const source=alternateVoices.get(t.nativeInstrument);
    if (source && t.notes.every(n=>between(n.pitch,source[1],source[2]))) {
      instrument=t.nativeInstrument;
    } else {
      if (source) warn("substitute");
      instrument=nativeInstrument(t,warn);
    }
    const notes = t.notes.map(n => {
      if (instrument === 3 && !DRUMS.includes(n.pitch)) warn("percussion");
      return {style:"normal",bend:0,lag:0,...n,id:uuid(),pitch:instrument === 3 ? drumIndex(n.pitch) : n.pitch};
    });
    const rig=t.rig??blankRig();
    const quick=t.drive>0&&!t.rig;
    if (quick) rig.pedals.push({id:uuid(),kind:"overdrive",on:true,values:[t.drive,.52,.5]});
    if (t.drive&&(!quick||instrument!==1||t.rigCues)) warn("effects");
    return {id:partIDs[i],name:t.name,instrument,notes,clips:[],curves:t.curves??{},ducking:t.ducking??0,
      ...(t.board ? {board:t.board} : {}),
      highDB:t.highDB??0,lowDB:t.lowDB??0,midDB:t.midDB??0,
      ...(t.sidechain==null?{}:{sidechain:partIDs[t.sidechain]}),
      mute:t.mute,pan:t.pan,piano:t.voice==="epiano"?"tines":"concert",
      rig,...(quick?{webQuickDrive:true}:t.drive?{webDrive:t.drive}:{}),...(t.rig?{webRig:true}:{}),rigCues:t.rigCues??[],root:60,
      sendA:t.reverb,sendB:t.sendB??0,solo:t.solo,tone:[.75,.5,.5,.15],volume:t.volume,zones:[]};
  });
  const project={version:parts.some(p=>p.board) ? 4 : 3,id:uuid(),title:score.title,bars,parts,impulses:["",""],rooms:score.rooms??[],
    halls:score.halls??defaultHalls(),master:score.master??defaultMaster(),
    webDefaults:{master:!score.master,halls:!score.halls}};
  if (textEncoder.encode(JSON.stringify(project)).length>MAX_BYTES) bad("size");
  return project;
}

// Standard MIDI files use ticks. Keep the browser's smallest edit as one tick.
const PPQN = 3840;
const u16 = n => [n >> 8 & 255,n & 255];
const u32 = n => [...u16(n >>> 16),...u16(n)];
const preferProgram = (program, instrumentName) => {
  // GM has no dedicated pipa. Preserve it with the standard instrument name
  // event while keeping the existing default for unlabelled program 107.
  if (program === 107 && instrumentName.toLowerCase() === "pipa") return "pipa";
  const match = VOICES.find(key => voices[key][3] === program);
  if (match) return match;
  if (program >= 24 && program <= 31) return "guitar";
  if (program >= 32 && program <= 39) return "bass";
  if (program >= 40 && program <= 55) return "strings";
  if (program === 4 || program === 5) return "epiano";
  return "piano";
};

function writeDelta(bytes, value) {
  const low = value & 127;
  let out = [];
  for (value >>>= 7; value; value >>>= 7) out.push((value & 127) | 128);
  bytes.push(...out.reverse(),low);
}

function writeName(bytes, name, type = 3) {
  const data = textEncoder.encode(name);
  bytes.push(0,0xff,type);
  writeDelta(bytes,data.length);
  bytes.push(...data);
}

function finishTrack(bytes, delta) {
  writeDelta(bytes,delta);
  bytes.push(0xff,0x2f,0);
  bytes.unshift(77,84,114,107,...u32(bytes.length)); // MTrk
  return Uint8Array.from(bytes);
}

// MIDI tempo events are steps. Place each change midway between adjacent
// samples of a linear ramp so the first and last samples are both audible.
const RAMP_STEPS=32;
const micros = bpm => Math.round(60000000/bpm);
const rampTick = (step,barTicks) => (step-.5)*barTicks/RAMP_STEPS;
function tempoTrack({title,bars,bpm,tempoMap,tempoEnds}) {
  const conductor = [];
  writeName(conductor,title);
  const barTicks=4*PPQN;
  let last=0,previous=0;
  function change(tick,tempo) {
    writeDelta(conductor,tick-last);
    conductor.push(0xff,0x51,3,tempo>>>16,...u16(tempo));
    previous=tempo;
    last=tick;
  }
  for (let i=0;i<bars;i++) {
    // Interpolate from the representable endpoints. Reimport can then
    // identify even a steep ramp after proportional tempo edits.
    const start=midiBpm(micros(tempoMap?.[i]??bpm));
    const end=tempoEnds ? midiBpm(micros(tempoEnds[i])) : start;
    if (micros(start)!==previous) change(i*barTicks,micros(start));
    if (!i) conductor.push(0,0xff,0x58,4,4,2,24,8);
    if (start!==end) for (let j=1;j<=RAMP_STEPS;j++) {
      change(i*barTicks+rampTick(j,barTicks),micros(start+(end-start)*j/RAMP_STEPS));
    }
  }
  return finishTrack(conductor,bars*barTicks-last);
}

function midiBpm(value) {
  // Recover common decimal tempos when they encode to the same tick rate.
  const raw=60000000/value;
  for (const scale of [1,10,100,1000]) {
    const bpm=Math.round(raw*scale)/scale;
    if (micros(bpm)===value) return bpm;
  }
  return raw;
}

// Keep at most a bar's start, 32 expected ramp samples and its last event.
// A MIDI file can contain hundreds of thousands of other tempo messages.
function recordTempo(events,tick,value,barTicks,warnings) {
  const bar=Math.floor(tick/barTicks), offset=tick%barTicks;
  const bucket=events[bar]??={samples:[],lastOffset:-1};
  if (offset>=bucket.lastOffset) {
    bucket.lastOffset=offset;
    bucket.last=value;
  }
  const step=offset ? offset*RAMP_STEPS/barTicks+.5 : 0;
  if (!Number.isInteger(step)) {
    bucket.other=true;
    return;
  }
  const previous=bucket.samples[step];
  if (previous!==undefined&&previous!==value) warnings.add("timing");
  bucket.samples[step]=value;
}

function readTempos(events,bars,warnings) {
  const starts=[],ends=[];
  let current=500000; // Standard MIDI default until the first tempo event.
  for (let i=0;i<bars;i++) {
    const bucket=events[i];
    const start=midiBpm(bucket?.samples[0]??current);
    let end=start;
    if (bucket) {
      current=bucket.last;
      if (bucket.lastOffset>0) {
        const final=midiBpm(current);
        // Recognize our ramp only when every position and value agrees.
        let ramp=!bucket.other;
        for (let j=1;ramp && j<=RAMP_STEPS;j++) {
          const value=bucket.samples[j];
          const expected=micros(start+(final-start)*j/RAMP_STEPS);
          ramp=value===expected;
        }
        if (ramp) end=final;
        else warnings.add("timing");
      }
    }
    if (!between(start,40,220)||!between(end,40,220)) warnings.add("timing");
    starts.push(clamp(start,40,220));
    ends.push(clamp(end,40,220));
  }
  return barTempos(starts,ends);
}

// Export all parts, including muted ones. Mute/solo and DSP are session controls.
export function toMidi(input) {
  const score=validate(input);
  const {bars,tracks}=score;
  const length = bars * 4 * PPQN;
  const chunks = [
    Uint8Array.of(77,84,104,100,...u32(6),...u16(1),...u16(tracks.length+1),...u16(PPQN)),
    tempoTrack(score)
  ];
  let melody = 0, kits = 0;
  for (const track of tracks) {
    const drum = track.voice === "drums";
    // One melodic channel per part. Give each extra kit its own MIDI port.
    const port = drum ? kits++ : Math.floor(melody / 15);
    const lane = drum ? 9 : melody++ % 15;
    const channel = drum || lane < 9 ? lane : lane+1;
    const bytes = [];
    writeName(bytes,track.name);
    const sound=alternateVoices.get(track.nativeInstrument)??voices[track.voice];
    writeName(bytes,sound[4],4);
    if (port) bytes.push(0,0xff,0x21,1,port);
    bytes.push(0,0xc0|channel,sound[3],
      0,0xb0|channel,7,Math.round(Math.min(1,track.volume)*127),
      0,0xb0|channel,10,Math.round(64+track.pan*(track.pan < 0 ? 64 : 63)),
      0,0xb0|channel,91,Math.round(track.reverb*127));
    const events = [];
    for (const n of track.notes) {
      const start = Math.round(n.start*PPQN);
      const end = Math.min(length,Math.max(start+1,Math.round((n.start+n.duration)*PPQN)));
      events.push([start,0x90|channel,n.pitch,n.velocity],[end,0x80|channel,n.pitch,0]);
    }
    // Release before attacking the same key on a shared boundary.
    events.sort((a,b) => a[0]-b[0] || a[1]-b[1]);
    let tick = 0;
    for (const [at,status,key,value] of events) {
      writeDelta(bytes,at-tick);
      bytes.push(status,key,value);
      tick = at;
    }
    chunks.push(finishTrack(bytes,length-tick));
  }
  const file = new Uint8Array(chunks.reduce((size,c) => size+c.length,0));
  let offset = 0;
  for (const c of chunks) { file.set(c,offset); offset += c.length; }
  return file;
}

export function fromMidi(bytes) {
  if (!(bytes instanceof Uint8Array)) bad("midi");
  if (bytes.length > MAX_BYTES) bad("size");
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const decoder = new TextDecoder();
  let pos = 0, stop = bytes.length;
  function take(count) {
    if (pos+count > stop) bad("midi");
    const offset = pos;
    pos += count;
    return offset;
  }
  const byte = () => bytes[take(1)];
  const word = () => view.getUint16(take(2));
  const long = () => view.getUint32(take(4));
  function dataByte() {
    const v = byte();
    if (v > 127) bad("midi");
    return v;
  }
  function variable() {
    let result = 0;
    for (let i=0; i<4; i++) {
      const b = byte();
      result = result*128 + (b & 127);
      if (b < 128) return result;
    }
    bad("midi");
  }

  if (long() !== 0x4d546864) bad("midi");
  const header = long();
  if (header < 6) bad("midi");
  const format = word(), count = word(), ppqn = word();
  if (format > 1 || !ppqn || ppqn >= 32768 || !integer(count,1,128) || (!format && count !== 1)) bad("midi");
  take(header-6);
  const tracks = [], warnings = new Set();
  const tempos=[];
  let title = "", length = 0, events = 0, notes = 0;

  for (let index=0; index<count; index++) {
    if (long() !== 0x4d54726b) bad("midi");
    const size = long();
    if (pos+size > bytes.length) bad("midi");
    stop = pos+size;
    const channels = new Map();
    let tick = 0, running = 0, name = "", instrumentName = "", ended = false;
    function channelFor(number) {
      if (!channels.has(number)) channels.set(number,{program:null, notes:[], held:new Map()});
      return channels.get(number);
    }
    function release(note) {
      note.duration = Math.max(1/PPQN,tick/ppqn-note.start);
      if (note.start+note.duration > 256+1e-6) bad("bars");
      length = Math.max(length,note.start+note.duration);
    }

    while (pos < stop) {
      if (++events > 500000) bad("midi");
      tick += variable();
      if (tick > 256*ppqn) bad("bars");
      const status = bytes[pos] >= 128 ? byte() : running;
      if (status < 128) bad("midi");
      running = status < 0xf0 ? status : 0;
      if (status === 0xff) {
        const type = dataByte(), n = variable(), p = take(n);
        if (type === 0x2f) {
          if (n || pos !== stop) bad("midi");
          ended = true;
        } else if (type === 3 && !name) {
          name = importedLabel(decoder.decode(bytes.subarray(p,p+Math.min(n,512))),"");
          if (!index) title = name;
        } else if (type === 4 && !instrumentName) {
          instrumentName = decoder.decode(bytes.subarray(p,p+Math.min(n,128)));
        } else if (type === 0x51) {
          if (n !== 3) bad("midi");
          const value = bytes[p]*65536 + bytes[p+1]*256 + bytes[p+2];
          if (!value) bad("midi");
          recordTempo(tempos,tick,value,4*ppqn,warnings);
        } else if (type === 0x58) {
          if (n !== 4) bad("midi");
          if (bytes[p] !== 4 || bytes[p+1] !== 2) warnings.add("timing");
        }
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        take(variable());
        warnings.add("midiControls");
        continue;
      }
      if (status >= 0xf0) bad("midi");

      const type = status >> 4;
      const ch = channelFor(status & 15);
      const key = dataByte();
      const value = type === 12 || type === 13 ? 0 : dataByte();
      if (type === 9 && value) {
        if (++notes > MAX_NOTES) bad("notes");
        const note = {pitch:key, start:tick/ppqn, velocity:value};
        ch.notes.push(note);
        if (!ch.held.has(key)) ch.held.set(key,{queue:[],next:0});
        ch.held.get(key).queue.push(note);
      } else if (type === 8 || type === 9) {
        // MIDI permits overlapping instances of one key. Pair releases FIFO.
        const active = ch.held.get(key);
        if (active) {
          release(active.queue[active.next++]);
          if (active.next === active.queue.length) ch.held.delete(key);
        }
      } else if (type === 12 && !ch.notes.length) {
        ch.program = key;
      } else if (type === 11 && !ch.notes.length && [7,10,91].includes(key)) {
        if (key === 7) ch.volume = value/127;
        if (key === 10) ch.pan = (value-64)/(value < 64 ? 64 : 63);
        if (key === 91) ch.reverb = value/127;
      } else warnings.add("midiControls");
    }
    if (!ended) bad("midi");
    stop = bytes.length;
    length = Math.max(length,tick/ppqn);
    for (const [number,ch] of channels) {
      if (!ch.notes.length && ch.program === null) continue;
      if (tracks.length >= MAX_TRACKS) bad("tracks");
      for (const {queue,next} of ch.held.values()) {
        warnings.add("release");
        for (let i = next; i < queue.length; i++) release(queue[i]);
      }
      const program = ch.program ?? 0;
      const source = number!==9 && [...alternateVoices].find(([,sound]) =>
        sound[3]===program && sound[4]===instrumentName);
      const voice = number===9 ? "drums" : source ? source[1][0] : preferProgram(program,instrumentName);
      if (!source && voices[voice][3] !== program) warnings.add("substitute");
      const track = makeTrack(voice);
      if (source) track.nativeInstrument=source[0];
      if (name) track.name = name;
      for (const param of ["volume","pan","reverb"]) if (ch[param] !== undefined) track[param] = ch[param];
      track.notes = ch.notes;
      tracks.push(track);
    }
  }
  if (pos !== bytes.length) bad("midi");
  if (!tracks.length) bad("noNotes");
  const bars=Math.max(1,Math.ceil((length-1e-6)/4));
  const score = validate({title:title || "MIDI",bars,...readTempos(tempos,bars,warnings),tracks});
  return {score,warnings:[...warnings]};
}

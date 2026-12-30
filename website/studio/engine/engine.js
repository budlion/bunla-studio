// SPDX-License-Identifier: Apache-2.0
import { MAX_TRACKS, MAX_NOTES, FIELDS, EVENT, STRIP, BUSES, MAX_POINTS, MAX_CUES } from "./core.js";

import { beatAtFrame, clockFor, frameAtBeat } from "./tempo.js";
import { VOICES as voices } from "./instruments.js";
import "../board.js";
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

function channel(voice, { volume = .72, pan = 0, reverb = .16, drive = 0, board }) {
  const id = voices.indexOf(voice);
  if (id < 0) throw RangeError("Unknown instrument");
  return [id, number(volume, 0, 1.5), number(pan, -1, 1), number(reverb, 0, 1), board ? 0 : number(drive, 0, 1)];
}

function paramsFor(voice, pitch, velocity, track) {
  const [id, ...mix] = channel(voice, track);
  return [id, number(pitch, 0, 127, true), number(velocity, 1, 127, true), ...mix];
}


// Compile the graph and all sample-rate-dependent constants on the page.
// The worklet and the export worker consume the same packed plan. Each row
// contains a kind, eight coefficients, a state tag and up to 13 input pairs.
const kinds = ["gate","compressor","wah","overdrive","distortion","fuzz","amp",
  "eq","chorus","flanger","tremolo","delay","reverb"];
const db = d => 10 ** (d / 20);
const unit = n => number(n, 0, 1);
const tone = n => number(n ?? 0, -24, 24);

function eq(target, at, {lowDB,midDB,highDB}, rate) {
  const gains = [tone(lowDB),tone(midDB),tone(highDB)];
  if (!gains.some(Boolean)) return;
  target[at++] = 1;
  for (const [i,hz] of [160,1200,6000].entries()) {
    const w = Math.PI * 2 * Math.min(.45, hz/rate);
    const a = Math.sqrt(db(gains[i])), cos = Math.cos(w), sin = Math.sin(w);
    const c = i ? cos : -cos, k = sin / 1.6;
    const sign = i ? -2 : 2, s = Math.sqrt(2*a)*sin, m = a+1, p = a-1;
    const [a0,...terms] = i === 1
      ? [1+k/a,1+k*a,-2*cos,1-k*a,-2*cos,1-k/a]
      : [m-p*c+s,a*(m+p*c+s),sign*a*(p+m*c),a*(m+p*c-s),-sign*(p-m*c),m-p*c-s];
    for (const x of terms) target[at++] = x / a0;
  }
}

function coefficients({kind,values}, rate) {
  if (!Array.isArray(values) || values.length !== 3) throw RangeError("Expected three pedal values");
  const [a,b,c] = Array.from(values,unit);
  const coef = hz => 1 - Math.exp(-2*Math.PI*hz/rate);
  const delta = (.08 + 4*a*a) / rate;
  const speed = 44100 / rate;
  switch (kind) {
    case "gate": return [db(-72+54*a),Math.floor(b*.15*rate)+1,1/((.02+c*.55)*rate),.018*speed];
    case "compressor": return [.38*.06**a,1/((.001+b*.059)*rate),db(c*15),.96*a,.00024*speed];
    case "wah": return [delta,b,1.15-.88*c,speed];
    case "overdrive": case "distortion": case "fuzz": case "amp": {
      const cab = kind==="amp", over = kind==="overdrive", fuzz = kind==="fuzz";
      const drive = cab?1.3+13*a*a:over?2+34*a*a:fuzz?12+160*a*a:5+84*a*a;
      const bias = fuzz?1.4*(b-.5):over ? .15 : 0;
      return [drive,coef(cab?74:over?225:116),coef(cab?1800+b*4100:fuzz?3200:700+6600*b*b),
        (.06+.66*c*c)*(cab?1.22:1),bias,.004*speed];
    }
    case "eq": return [db((a-.5)*24),db((b-.5)*24),db((c-.5)*24),coef(240),coef(2350)];
    case "chorus": return [delta,b*335/speed,c,750/speed,0,1-.6*c];
    case "flanger": return [delta,106/speed,c,115/speed,b*.88,1-.6*c];
    case "tremolo": return [(.5+11*a)/rate,b*.5,1+8*c];
    case "delay": return [0,0,c,(.04+.86*a)*rate,b*.88,1-.35*c];
    case "reverb": return [.4+.54*a,.12+.83*b,c];
    default: throw RangeError("Unknown pedal");
  }
}

// Shared boards use explicit inlet order and a separate parameter contract.
// Keep the compact 40-float row layout. Only A and B can be connected,
// leaving the rest of the legacy fan-in space for a full three-band EQ.
function compileBoard(plan,raw,rate) {
  const {graph,bypass}=globalThis.BunlaBoard.validate(raw);
  plan[23]=1;
  const slots=new Map([[0,0]]);
  // The shared dependency order evaluates each source just once, A before B.
  for (const n of globalThis.BunlaBoard.inspect(graph).ordered) {
    const id=n.id, a=slots.get(n.a), b=n.kind==="blend" ? slots.get(n.b) : 0;
    const slot=slots.size, at=24+(slot-1)*40;
    slots.set(id,slot);
    plan[at+10]=1;
    plan[at+11]=a;
    plan[at+12]=1;
    plan[at]=n.kind==="blend" ? kinds.length+1 : kinds.indexOf(n.kind)+1;
    // Float32 cannot distinguish consecutive large integer IDs.
    plan[at+9]=id & 65535;
    plan[at+37]=id >>> 16;
    plan[at+38]=+(bypass||n.bypassed);
    if (n.kind==="eq") {
      const [lowDB,midDB,highDB]=n.values;
      eq(plan,at+16,{lowDB,midDB,highDB},rate);
    } else if (n.kind==="blend") {
      plan[at+1]=n.values[0];
      plan[at+13]=b;
    } else {
      plan.set(boardCoefficients(n,rate),at+1);
    }
  }
  plan[21]=slots.get(graph.output);
  return plan;
}

function boardCoefficients({kind,values:[a,b,c,d]},rate) {
  const pole=hz=>1-Math.exp(-2*Math.PI*hz/rate);
  const smooth=ms=>1-Math.exp(-1000/(ms*rate));
  const hz=.08+4*a*a;
  switch (kind) {
    case "gate": return [db(-72+54*a),Math.floor(.15*rate*b)+1,smooth(20+550*c),smooth(1)];
    case "compressor": return [db(a),smooth(c),1,1-1/b,smooth(d)];
    case "wah": return [hz/rate,b,1.5-1.26*c,Math.PI/rate];
    case "overdrive": return [1+15*a,pole(16),pole(900+9500*b),c];
    case "distortion": return [1+45*a,pole(16),pole(700+9300*b),c];
    case "fuzz": return [3+85*a,pole(16),pole(5800),c,(b-.5)*1.4];
    case "amp": return [1+9*a,pole(16),pole(7600-5600*b),c];
    case "chorus": return [hz/rate,.006*b*rate/(1+2*hz),c,.016*rate,0];
    case "flanger": return [hz/rate,.00225*rate,c,.00275*rate,.9*b];
    case "tremolo": return [(.5+11*a)/rate,b*.5,c];
    case "delay": return [0,0,c,(.04+.86*a)*rate,.95*b];
    case "reverb": {
      const w=(600+17400*b*b)*2*Math.PI/rate;
      return [.3+9.7*a*a,w/(1+w),c];
    }
    default: throw RangeError("Unknown board pedal");
  }
}

function compileTrack(track, rate, compact=false) {
  const rows = track.rig?.pedals?.length ?? 0;
  if (rows>12) throw RangeError("Too many pedals");
  const plan = new Float32Array(compact ? 24+40*(rows+1) : STRIP);
  const {sendB=0,ducking=0,sidechain,rig} = track;
  plan[0] = 1;
  plan[22] = track[sampledPitch]??0;
  plan[1] = unit(sendB);
  plan[2] = unit(ducking);
  plan[3] = sidechain == null ? 0 : number(sidechain,0,MAX_TRACKS-1,true)+1;
  if (track.voice === "guitar" && rig?.source) {
    plan[4] = number(["electric","muted","steel","nylon"].indexOf(rig.source),0,3);
  }
  eq(plan, 5, track, rate);
  if (track.board!==undefined) return compileBoard(plan,track.board,rate);
  if (!rig || rig.bypass) return plan;
  const {pedals=[],output=.5} = rig;
  plan[0] = db(24*(unit(output)-.5));
  if (!Array.isArray(pedals) || pedals.length > 12) throw RangeError("Too many pedals");
  const ids = pedals.map((p,i) => p.id ?? String(i));
  const all = ["in",...ids,"out"];
  const edges = rig.links ?? all.slice(1).map((to,i) => ({from:all[i],to}));
  if (new Set(all).size !== all.length || !Array.isArray(edges) || edges.length > 91)
    throw RangeError("Invalid effect graph");
  const incoming = new Map(all.map(id => [id,[]]));
  for (const e of edges) {
    if (!incoming.has(e.from) || !incoming.has(e.to) || e.from==="out" || e.to==="in"
        || incoming.get(e.to).some(w => w.from===e.from)) throw RangeError("Invalid cable");
    incoming.get(e.to).push(e);
  }
  const pending = [...ids], order = ["in"];
  while (pending.length) {
    const i = pending.findIndex(id => incoming.get(id).every(e => order.includes(e.from)));
    if (i < 0) throw RangeError("Effect graph has a cycle");
    order.push(...pending.splice(i,1));
  }
  order.push("out");
  plan[21] = order.length-1;
  for (let n=1;n<order.length;n++) {
    const id=order[n], pedal=pedals[ids.indexOf(id)], parents=incoming.get(id);
    const offset=24+(n-1)*40;
    if (pedal && pedal.on !== false) {
      plan[offset] = kinds.indexOf(pedal.kind)+1;
      plan.set(coefficients(pedal,rate),offset+1);
      // Preserve delay lines while tweaking controls. Reset on identity or type change.
      let tag = 0;
      for (const ch of String(id)) tag = (tag*31+ch.charCodeAt(0)) & 0xffffff;
      plan[offset+9] = tag;
    }
    plan[offset+10] = parents.length;
    parents.forEach(({from,mute,gainDB=0},i) => {
      plan[offset+11+2*i] = order.indexOf(from);
      plan[offset+12+2*i] = mute ? 0 : db(number(gainDB,-60,12))/Math.sqrt(parents.length);
    });
  }
  return plan;
}

// Keep legacy tails at 1.5 s. Allow serial echoes and hall returns to
// decay to roughly -60 dB, bounded by the native nine-second tail budget.
function pedalTail(rig) {
  let seconds=0;
  if (rig && !rig.bypass) {
    for (const {kind,on,values} of rig.pedals??[]) {
      if (on===false || !values[2]) continue;
      const [a,b]=values;
      const echoes = gain => gain>0 ? Math.ceil(Math.log(.001)/Math.log(gain)) : 1;
      if (kind==="delay") seconds += (.04+.86*a)*echoes(.88*b);
      if (kind==="reverb") seconds += .038*echoes(.4+.54*a);
    }
  }
  return seconds;
}

function boardTail(board) {
  if (board.bypass) return 0;
  let tail=0;
  for (const {kind,values:[a,b,c],bypassed} of board.graph.nodes) {
    if (bypassed || !c) continue;
    if (kind==="delay") tail+=(.04+.86*a)*(b>0 ? Math.ceil(Math.log(.001)/Math.log(.95*b)) : 1);
    if (kind==="reverb") tail+=.3+9.7*a*a;
  }
  return tail;
}

function roomTail(h) {
  return h && h.enabled!==false && h.mix!==0 ? .4+5.6*(h.decay??.38)+.12*(h.predelay??.18) : 0;
}

function releaseFrames({tracks=[],halls,rooms},rate,end) {
  let tail=1.5, roomA=roomTail(halls?.[0]);
  for (const cue of rooms??[]) if (cue.beat<end) roomA=Math.max(roomA,roomTail(cue.hall));
  for (const track of tracks) {
    let seconds=track.board ? boardTail(track.board) : pedalTail(track.rig);
    if (!track.board) for (const cue of track.rigCues??[]) if (cue.beat<end)
      seconds=Math.max(seconds,pedalTail(cue.rig));
    const wetA=track.curves?.sendA?.some(k=>k.value>0) || (track.reverb??.16);
    const wetB=track.curves?.sendB?.some(k=>k.value>0) || track.sendB;
    const room=Math.max(wetA ? roomA : 0,wetB ? roomTail(halls?.[1]) : 0);
    tail=Math.max(tail,seconds+room+.25);
  }
  return Math.floor(Math.min(9,tail)*rate);
}

function hallPlan({enabled=true,mix=.46,decay=.38,damping=.46,predelay=.18},rate) {
  const rt=.4+5.6*unit(decay);
  return new Float32Array([1,enabled?unit(mix):0,.08+.85*unit(damping),Math.round(.12*rate*unit(predelay)),
    ...[1213,1499,1723,1999,2281,2593,2837,3253].map(n => .001**(n/(44100*rt)))]);
}

function buses(score,rate,beat,end=Infinity) {
  const {master,halls,rooms}=score;
  const data = new Float32Array(BUSES);
  data[21] = releaseFrames(score,rate,end);
  if (master) {
    const {gainDB=0,threshold=-12,ratio=2,ceiling=-1} = master;
    data.set([1,db(number(gainDB,-60,24)),db(number(threshold,-80,0)),
      1-1/number(ratio,1,40),db(number(ceiling,-30,0))]);
    eq(data,5,master,rate);
  }
  const room=beat!=null && rooms?.length ? rooms[firstAfter(rooms,beat)-1]?.hall : null;
  const hallA=room??halls?.[0];
  if (hallA) data.set(hallPlan(hallA,rate),24);
  if (halls?.[1]) data.set(hallPlan(halls[1],rate),36);
  return data;
}


// Opus.swift uses the shape of the starting point of each segment.
// Sustain affects the event schedule. The other six controls run in WASM.
const sampledPitch=Symbol("cursor pitch ratio");
const controls=["volume","pan","sendA","sendB","expression","pitch"];
const shapes=["linear","hold","smooth"];
function shapeValue(a,b,t) {
  if (a.shape==="hold") return a.value;
  const x=a.shape==="smooth"?t*t*(3-2*t):t;
  return a.value+(b.value-a.value)*x;
}

// Integrate the playback speed once for each pitch segment so seeking into
// a bent note never has to replay the passage from the start.
function pitchArea(a,b,frames,read=t=>shapeValue(a,b,t)) {
  if (a.shape==="hold" || a.value===b.value) return frames*2**(a.value/12);
  if (frames<=32) {
    let samples=0;
    for (let i=0;i<frames;i++) samples+=2**(read(i/frames)/12);
    return samples;
  }
  const offsets=[.1834346425,.5255324099,.7966664774,.9602898565];
  const weights=[.3626837834,.3137066459,.2223810345,.1012285363];
  let sum=0;
  for (let i=0;i<4;i++) {
    const y=offsets[i]*.5;
    sum+=weights[i]*(2**(read(.5-y)/12)+2**(read(.5+y)/12));
  }
  // Correct the integral for the renderer's left-endpoint sample advance.
  return sum*.5*frames+.5*(2**(read(0)/12)-2**(read(1)/12));
}

// Split only the integral at tempo boundaries. The curve itself retains
// the original start and end beats, including smooth segments across bars.
function segmentArea(a,b,start,end,clock) {
  if (!clock.tempo || a.shape==="hold" || a.value===b.value)
    return pitchArea(a,b,end-start);
  let area=0;
  for (let bar=Math.floor(a.beat/4);start<end;bar++) {
    const stop=Math.min(end,Math.round(clock.tempo[3*bar+3]));
    const span=stop-start;
    area+=pitchArea(a,b,span,t=>{
      const beat=beatAtFrame(clock,start+t*span);
      return shapeValue(a,b,Math.max(0,Math.min(1,(beat-a.beat)/(b.beat-a.beat))));
    });
    start=stop;
  }
  return area;
}

function automation({tracks,bars},clock) {
  if (!tracks.some(t=>t.curves && Object.keys(t.curves).length)) return null;
  const limit=bars*4;
  let total=0,count=0;
  for (const {curves} of tracks) {
    for (const [name,list] of Object.entries(curves??{})) {
      if ((!controls.includes(name) && name!=="sustain") || !Array.isArray(list))
        throw RangeError("Invalid automation lane");
      total+=list.length;
      if (list.length>8192 || total>MAX_POINTS) throw RangeError("Too many automation points");
      const min=name==="pitch"?-24:name==="pan"?-1:0;
      const max=name==="pitch"?24:name==="volume"?1.5:1;
      let beat=-1;
      for (const point of list) {
        if (number(point.beat,0,limit)<=beat || !shapes.includes(point.shape??"linear"))
          throw RangeError("Automation points must be ordered and use a supported shape");
        number(point.value,min,max);
        beat=point.beat;
      }
      if (name!=="sustain") count+=list.length;
    }
  }
  if (!count) return null;
  const ends=new Uint32Array(MAX_TRACKS*controls.length);
  const points=new Float64Array(count*4);
  // Knot occupies the same 32 bytes for constant and changing tempos.
  const fields=new Uint32Array(points.buffer);
  let next=0,slot=0;
  for (const {curves} of tracks) {
    for (const name of controls) {
      const list=curves?.[name]??[];
      let area=0,lastFrame=0;
      for (let k=0;k<list.length;k++) {
        const point=list[k], frame=Math.round(frameAtBeat(clock,point.beat));
        if (name==="pitch") {
          area+=segmentArea(list[k-1]??point,point,lastFrame,frame,clock);
          lastFrame=frame;
        }
        fields[8*next]=frame;
        fields[8*next+1]=shapes.indexOf(point.shape??"linear");
        points[4*next+1]=point.value;
        points[4*next+2]=point.beat;
        points[4*next+3]=area;
        ++next;
      }
      ends[slot++]=next;
    }
  }
  return {points,ends};
}

function firstAfter(list,beat) {
  let low=0,high=list.length;
  while (low<high) {
    const mid=(low+high)>>1;
    if (list[mid].beat<=beat) low=mid+1;
    else high=mid;
  }
  return low;
}

function atBeat(list,beat) {
  const next=firstAfter(list,beat);
  if (next===0) return list[0].value;
  if (next===list.length) return list.at(-1).value;
  const a=list[next-1],b=list[next];
  return shapeValue(a,b,(beat-a.beat)/(b.beat-a.beat));
}

// As in Render3.swift, find each downward crossing of the pedal once.
// Restrikes are independent. Never change the editable note durations.
function sustainFor({curves,voice},end) {
  const list=curves?.sustain;
  if (!list?.length || voice==="drums" || voice==="timpani") return null;
  const releases=[];
  for (let i=1;i<list.length;i++) {
    const a=list[i-1],b=list[i];
    if (a.value<.5 || b.value>=.5) continue;
    let low=0,high=1;
    if (a.shape!=="hold") {
      for (let k=0;k<32;k++) {
        const mid=(low+high)*.5;
        if (shapeValue(a,b,mid)>=.5) low=mid;
        else high=mid;
      }
    }
    releases.push({beat:a.beat+(b.beat-a.beat)*high});
  }
  return beat=>atBeat(list,beat)<.5 ? beat : releases[firstAfter(releases,beat)]?.beat??end;
}

// A stopped preview uses the mix at the edit cursor. While running the
// monitor reads the same frame-accurate controls as its sequencer channel.
function atCursor(track,beat) {
  const curves=track.curves, cues=track.rigCues;
  if (beat==null) return track;
  if (cues?.length) track={...track,rig:cues[firstAfter(cues,beat)-1]?.rig??track.rig};
  if (!curves) return track;
  const read=(name,base)=>curves[name]?.length ? atBeat(curves[name],beat) : base;
  const pitch=number(read("pitch",0),-24,24);
  return {...track,volume:read("volume",track.volume??.72)*read("expression",1),
    pan:read("pan",track.pan),reverb:read("sendA",track.reverb),sendB:read("sendB",track.sendB),
    [sampledPitch]:2**(pitch/12)};
}

// Compile sparse cue lanes off the audio thread. Slot zero holds the
// initial setting. The last cue on a rounded frame wins, while guitar
// source selection keeps the original beats for Attack3 parity.
function scenePlans(score,rate,strips,bus,clock) {
  const scenes=[];
  function lane(index,cues,base,compile,guitar=false) {
    if (cues===undefined) return;
    if (!Array.isArray(cues) || cues.length>MAX_CUES) throw RangeError("Invalid scene count");
    if (!cues.length) return;
    const limit=4*score.bars;
    const frames=new Uint32Array(cues.length+1),plans=[base];
    const programs=guitar ? new Float64Array(frames.length*2) : null;
    if (programs) programs[1]=base[4];
    let last=-1;
    for (const cue of cues) {
      const beat=number(cue.beat,0,limit);
      const value=index===MAX_TRACKS ? cue.hall : cue.rig;
      if (beat<=last || beat>=limit || !value || typeof value!=="object" || Array.isArray(value))
        throw RangeError("Invalid scene");
      const plan=compile(value),n=plans.length;
      frames[n]=Math.round(frameAtBeat(clock,beat));
      if (programs) {
        programs[2*n]=beat;
        programs[2*n+1]=plan[4];
      }
      plans.push(plan);
      last=beat;
    }
    scenes.push({index,frames,plans,programs});
  }
  score.tracks.forEach((track,i)=>lane(i,track.rigCues,strips[i],
    rig=>compileTrack({voice:track.voice,rig},rate,true),track.voice==="guitar"));
  lane(MAX_TRACKS,score.rooms,bus.slice(24,36),hall=>hallPlan(hall,rate));
  return scenes;
}

export function mixPlan(score, rate, cursor, end, clock=clockFor(score,rate)) {
  const {tracks} = score;
  const count = number(tracks.length,1,MAX_TRACKS,true);
  const channels = new Float32Array(count*FIELDS);
  const solo = tracks.some(t => t.solo);
  const strips = tracks.map((track,index) => {
    if (cursor?.index===index) track=atCursor(track,cursor.beat);
    channels.set([...channel(track.voice,track),!track.mute&&(!solo||track.solo)?1:0],index*FIELDS);
    return compileTrack(track,rate);
  });
  const bus=buses(score,rate,cursor?.beat,end);
  return {channels,strips,buses:bus,automation:cursor ? null : automation(score,clock),
    scenes:cursor ? null : scenePlans(score,rate,strips,bus,clock)};
}

function monitor(voice,track,score,index,rate,beat) {
  return {strip:compileTrack({...track,voice},rate),buses:buses(score??{tracks:[track]},rate,beat),
    // An explicit rig without the project cues auditions the editor's
    // selected snapshot. Ordinary live keys follow edits and future cues.
    followRig:!!track.rigCues?.length || !score?.tracks?.[index]?.rigCues?.length,
    index:index==null ? -1 : number(index,0,MAX_TRACKS-1,true)};
}

// Sort and quantize once on the page, never in the audio callback. Quantize
// absolute ends so adjacent notes meet even for non-integer frames per beat.
export function pack(score, rate, endBeat) {
  const { bars, tracks } = score;
  const clock=clockFor(score,number(rate,8000,192000));
  const beats=bars*4, stop=number(endBeat??beats,0,beats);
  const length=Math.round(frameAtBeat(clock,stop));
  const ticks=clock.tempo ? Uint32Array.from({length:beats+1},(_,i)=>Math.round(frameAtBeat(clock,i))) : null;
  if (!length) throw RangeError("Empty playback range");
  const mix = mixPlan(score,rate,null,stop,clock);
  const rows = [];
  let articulated=false;
  tracks.forEach((track, index) => {
    const pedal=sustainFor(track,stop);
    if (track.notes.length + rows.length > MAX_NOTES) throw RangeError("Too many notes");
    for (const { pitch, velocity, start, duration, lag=0, style, bend=0 } of track.notes) {
      const delay=number(lag,0,.3)*rate;
      const first=Math.round(frameAtBeat(clock,number(start,0,beats))+delay);
      if (first>=length) continue;
      const end = number(start + number(duration, 1 / 3840, beats + 1e-6), 0, beats + 1e-6);
      let gate=Math.round(frameAtBeat(clock,end)+delay)-first;
      if (style==="legato") gate+=Math.round(1800*rate/44100);
      if (style==="staccato") gate=Math.min(Math.round(7800*rate/44100),Math.floor(gate*2/5));
      if (style==="pizzicato") gate=Math.min(Math.round(6300*rate/44100),gate);
      let last=first+gate;
      if (pedal) {
        const release=pedal(end);
        if (release>end) last=Math.max(last,Math.round(frameAtBeat(clock,release)));
      }
      // Keep inflection local to a note, including overlapping attacks.
      const short=style==="staccato" || style==="pizzicato";
      const kind=style==="vibrato" ? 3 : style==="slide" ? 2 : style==="bend" || bend ? 1 : 0;
      const depth=number(bend,-24,24) || (kind===3 ? .25 : kind===2 ? 3 : kind===1 ? 2 : 0);
      if (kind || short) articulated=true;
      rows.push([first, Math.max(first+1,Math.min(length,last)), index,
        number(pitch, 0, 127, true), number(velocity, 1, 127, true),start,kind+(short?4:0),depth]);
    }
  });
  rows.sort((a, b) => a[0] - b[0]);
  const events = new Uint32Array(rows.length * EVENT);
  const onsets=new Float64Array(rows.length);
  const gestures=articulated ? new Float32Array(rows.length*2) : null;
  rows.forEach((note, i) => {
    const depth=note.pop(), flags=note.pop();
    if (gestures) {
      gestures[2*i]=flags;
      gestures[2*i+1]=depth;
    }
    onsets[i]=note.pop();
    events.set(note,i*EVENT);
  });
  return { ...mix, events, onsets, gestures, length, ...clock, ticks, stop, excerpt:stop<beats, tail:mix.buses[21] };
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
          if (this.clickSettings) this.configureClick(this.clickSettings);
          this.metronome(this.click);
          return resolve();
        }
        if (data.type === "meters") {
          this.onMeters?.({tracks:data.peaks.subarray(0,MAX_TRACKS),
            left:data.peaks[MAX_TRACKS],right:data.peaks[MAX_TRACKS+1]});
          return;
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

  async play(score, startBeat = 0, loop = false, onBeat, onEnd, endBeat) {
    const ticket = ++this.sequence;
    this.repeat = !!loop;
    this.keys.clear();
    this.cursor = null;
    this.transport = { score, onBeat, onEnd, endBeat };
    try {
      await this.connect();
      if (ticket !== this.sequence) return;
      const packed = pack(this.transport.score, this.context.sampleRate, endBeat);
      // Mixer edits can arrive while the browser unlocks the audio device.
      // Keep the selected notes when a bar preview uses a project-wide mix.
      if (this.transport.pendingMix) {
        const plan=mixPlan(this.transport.pendingMix,this.context.sampleRate,null,endBeat);
        if (plan.channels.length===packed.channels.length) Object.assign(packed,plan);
        this.transport.pendingMix=null;
      }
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
    if (!this.node) return;
    if (this.cursor?.index===index) track=atCursor(track,this.cursor.beat);
    this.node.port.postMessage({ type: "fader", index, values: channel(track.voice, track).slice(1),
      strip:compileTrack(track,this.context.sampleRate) });
  }

  mix(score) {
    if (this.transport && !this.transport.started) {
      this.transport.pendingMix=score;
      return;
    }
    if (!this.node) return;
    this.node.port.postMessage({ type: "mix", plan: mixPlan(score,this.context.sampleRate,this.cursor,this.transport?.endBeat) });
  }

  update(score) {
    if (!this.transport) return this.mix(score);
    this.transport.score = score;
    this.transport.pendingMix=null;
    if (this.transport.started) {
      this.node.port.postMessage({ type: "update", score: pack(score, this.context.sampleRate, this.transport.endBeat) });
    }
  }

  stop() {
    this.sequence++;
    this.keys.clear();
    this.transport = null;
    this.cursor = null;
    this.node?.port.postMessage({ type: "stop" });
  }

  loop(enabled) {
    this.repeat = !!enabled;
    this.node?.port.postMessage({ type: "loop", enabled: this.repeat });
  }

  // Local monitor preferences survive a worklet reconnect. They never
  // enter the project, performance events, mix plan or WAV export worker.
  configureClick(settings) {
    this.clickSettings = settings;
    this.node?.port.postMessage({ type: "clickSettings", settings });
  }

  metronome(enabled) {
    this.click = !!enabled;
    this.node?.port.postMessage({ type: "metronome", enabled: this.click });
  }

  async audition(voice, pitch, velocity = 90, track = {}, score, index, beat = 0) {
    const ticket = this.sequence;
    if (!this.transport) {
      this.cursor = {index,beat:number(beat,0,256)};
      track=atCursor(track,beat);
    }
    const params = paramsFor(voice, pitch, velocity, track);
    await this.connect();
    if (ticket === this.sequence) this.node.port.postMessage({ type: "audition", params,
      monitor:monitor(voice,track,score,index,this.context.sampleRate,this.cursor?.beat) });
  }

  async keyDown(id, voice, pitch, velocity = 90, track = {}, score, index, beat = 0) {
    const ticket = this.sequence;
    if (!this.transport) {
      this.cursor = {index,beat:number(beat,0,256)};
      track=atCursor(track,beat);
    }
    const params = paramsFor(voice, pitch, velocity, track);
    this.keyUp(id);
    this.lastKey = (this.lastKey + 1) >>> 0 || 1;
    const press = { key: this.lastKey, released: false, sent: false };
    this.keys.set(id, press);
    try {
      await this.connect();
      if (ticket !== this.sequence) return;
      // The key may already have gone up while the worklet was loading.
      this.node.port.postMessage({ type: "down", key: press.key, released: press.released, params,
        monitor:monitor(voice,track,score,index,this.context.sampleRate,this.cursor?.beat) });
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

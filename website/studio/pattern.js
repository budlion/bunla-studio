// Adapted for the browser from Bunla Studio Art/strudel.js (e2272bf, Apache-2.0).
import { DRUMS, MAX_TRACKS, ScoreError, makeTrack, nativeInstrument, nativeVoice, validate } from "./score.js";

const kits = ["bd","sd","hh","mt","cr","oh","ht","lt","ride","rim","phh"];
export const PATTERNS = Object.freeze({
  melody:'note("d4 f#4 [a4 b4] ~").velocity(0.78)',
  chords:'note("<[d4,f#4,a4] [a3,c#4,e4] [b3,d4,f#4] [g3,b3,d4]>").clip(0.91)',
  drums:'stack(s("bd ~ bd ~"), s("~ sd ~ sd"), s("hh*8").velocity(0.46))'
});

// Share the native pattern vocabulary so exported patterns still open on Mac.
const voices = new Map([
  ["piano",0],["gm_piano",0],["guitar",1],["gm_acoustic_guitar_nylon",37],
  ["bass",2],["gm_acoustic_bass",2],["gm_church_organ",5],["gm_orchestral_harp",6],
  ["gm_violin",9],["gm_viola",10],["gm_cello",11],["gm_contrabass",12],["gm_flute",13],
  ["gm_oboe",14],["gm_clarinet",15],["gm_bassoon",16],["gm_french_horn",17],
  ["gm_trumpet",18],["gm_trombone",19],["gm_tuba",20],["gm_timpani",21],
  ["gm_accordion",22],["gm_harmonica",23],["gm_harpsichord",26],["gm_celesta",28],
  ["gm_overdriven_guitar",40],["gm_distortion_guitar",41],
  ["guzheng",7],["erhu",8],["guqin",79],["pipa",80]
]);

// Bunla's bounded pattern reader. Imported text is data. Never evaluate it as JavaScript.
// One cycle is four quarter notes, irrespective of the time signature.
const readPattern = (() => {
  const maxText = 256 * 1024;
  function parse(text, requested) {
    if(typeof text!=="string" || text.length > maxText || new TextEncoder().encode(text).length>maxText)
      throw Error("Strudel: limit 256 KiB");
    let i=0, steps=0, events=0, calls=0;
    function fail(message, offset=i){
      const lines=text.slice(0,offset).split("\n");
      throw Error("Strudel "+lines.length+":"+(lines[lines.length-1].length+1)+" · "+message);
    }
    function budget(){ if(++steps>160000)fail("Expansion exceeds the work limit"); }
    function skip(){
      while(i<text.length) {
        if(/\s/.test(text[i])) i++;
        else if(text.startsWith("//",i)) {while(i<text.length && text[i]!=="\n")i++;}
        else break;
      }
    }
    function take(tok){skip();if(!text.startsWith(tok,i))return false;i+=tok.length;return true;}
    function need(tok){if(!take(tok))fail("Expected "+tok);}
    function word(){
      skip();const a=i;while(i<text.length && /[A-Za-z0-9_]/.test(text[i]))i++;
      if(a===i)fail("Expected a name");return text.slice(a,i);
    }
    function number(lo,hi,whole=false){
      skip();const a=i;
      while(i<text.length && /[0-9.eE+-]/.test(text[i]))i++;
      const raw=text.slice(a,i), v=Number(raw);
      if(!/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)||!Number.isFinite(v)||
          v<lo||v>hi||(whole&&!Number.isInteger(v)))fail("Expected "+lo+"…"+hi,a);
      return v;
    }
    function literal(){
      skip();const q=text[i++],start=i;
      if(q!=="'"&&q!=='"')fail("Use a quoted literal",start-1);
      while(i<text.length && text[i]!==q){
        if(text[i]==="\\"||text[i]==="\n"||text[i]==="\r")fail("Escapes and multiline strings are unsupported");
        i++;
      }
      if(i>=text.length)fail("Unclosed string",start-1);
      return {value:text.slice(start,i++),start};
    }
    function mini(raw,drum){
      let k=0;const s=raw.value;
      const error=msg=>fail(msg,raw.start+k);
      const space=()=>{while(k<s.length && /\s/.test(s[k]))k++;};
      function count(fallback){
        const a=k;while(k<s.length&&/[0-9]/.test(s[k]))k++;
        if(k===a && fallback!==undefined)return fallback;
        const n=Number(s.slice(a,k));
        if(!Number.isInteger(n)||n<1||n>64)error("Expected 1…64");
        return n;
      }
      function group(end,depth){
        if(depth>12)error("Pattern nested too deeply");
        const branches=[];
        do {
          const seq=[];space();
          while(k<s.length && s[k]!==end && s[k]!==","){
            budget();let item={rep:1,weight:1};
            const c=s[k];
            if(c==="["||c==="<"||c==="{"){
              k++; item.children=group(c==="["?"]":c==="<"?">":"}",depth+1);
              // Alternation advances one step. Polymeter keeps each branch's own phase.
              if(c==="<")item.steps=1;
              if(c==="{"){
                item.steps=item.children[0].width;
                if(s[k]==="%"){k++;item.steps=count();}
                if(item.steps>64)error("Polymeter requires 1…64 steps per cycle");
              }
            } else {
              const a=k;while(k<s.length&&/[a-zA-Z0-9#~]/.test(s[k]))k++;
              if(k===a)error("Unsupported mini-notation "+s[k]);
              const token=s.slice(a,k).toLowerCase();
              if(token==="~")item.rest=true;
              else if(drum) {
                item.pitch=kits.indexOf(token);
                if(item.pitch<0)fail("Unknown drum "+token,raw.start+a);
              } else {
                const match=/^([a-g])([#b]?)(\d)$/.exec(token);
                if(match) item.pitch=12*(Number(match[3])+1)+({c:0,d:2,e:4,f:5,g:7,a:9,b:11})[match[1]]
                  +(match[2]==="#"?1:match[2]==="b"?-1:0);
                else if(/^\d{1,3}$/.test(token))item.pitch=Number(token);
                else fail("Unknown note "+token,raw.start+a);
                if(item.pitch>127)error("Pitch exceeds MIDI range");
              }
            }
            if(s[k]==="*"||s[k]==="@"||s[k]==="!"){
              const op=s[k++],n=count(op==="*"?undefined:2);
              if(op==="*")item.rep=n;
              else if(op==="!"){item.rep=item.weight=n;item.copy=true;}
              else item.weight=n;
            }
            // A separated underscore extends a slice without another attack.
            // A suffix like d4_ is a different token in Strudel, not a tie.
            const suffix=k;space();
            if(k>suffix && s[k]==="_"){
              if(item.rep!==1)error("Tie a group instead of a repeated slice");
              do{
                k++;item.weight+=count(2)-1;
                if(item.weight>64)error("Tied weight exceeds 64");
                const end=k;space();if(k===end)break;
              }while(s[k]==="_");
            }
            seq.push(item);
          }
          if(!seq.length)error("Empty sequence");
          branches.push({seq,width:seq.reduce((n,x)=>n+x.weight,0)});
          if(s[k]!==",")break;
          k++;
        } while(true);
        if(end){if(s[k]!==end)error("Missing "+end);k++;}
        return branches;
      }
      return group("",0);
    }
    function expr(depth){
      if(depth>6||++calls>4096)fail("Too many pattern expressions");
      skip();const at=i,name=word(),p={at,name,velocity:.9,period:1,offset:0,clip:1};
      need("(");
      if(name==="stack"){
        p.children=[];do{p.children.push(expr(depth+1));}while(take(","));
      } else if(name==="note"||name==="s"||name==="sound"){
        p.drum=name!=="note";skip();
        const arg=!p.drum && /[0-9]/.test(text[i]) ? {start:i,value:String(number(0,127,true))}:literal();
        p.pattern=mini(arg,p.drum);
      } else fail("Unsupported call "+name,at);
      need(")");
      const seen=new Set();
      while(take(".")){
        const pos=i,method=word();need("(");
        if(seen.has(method))fail("Duplicate modifier "+method,pos);
        seen.add(method);
        switch(method){
          case "s":case "sound":{
            const v=literal().value;
            if(p.drum||p.voice!==undefined||!voices.has(v))fail("Unsupported sound "+v,pos);
            p.voice=voices.get(v);break;
          }
          case "velocity":p.velocity=number(0,1);break;
          case "slow":case "fast":{
            if(seen.has("late")||seen.has(method==="slow"?"fast":"slow"))
              fail("Use one speed modifier before late",pos);
            const n=number(1,64,true);p.period=method==="slow"?n:1/n;break;
          }
          case "late":if(p.children)fail("Use late on a single pattern",pos);
            p.offset=number(0,64);break;
          case "clip":if(p.children)fail("Use clip on a single pattern",pos);
            p.clip=number(0.000001,1);break;
          default:fail("Unsupported modifier "+method,pos);
        }
        need(")");
      }
      if(p.children&&seen.has("velocity"))fail("Set velocity on individual patterns",at);
      return p;
    }
    let bpm=null;skip();
    if(take("setcpm")){need("(");bpm=4*number(5,80);need(")");take(";");}
    const root=expr(0);take(";");skip();
    if(i!==text.length)fail("Expected a single pattern or stack");
    const hint=/^[ \t]*\/\/ (?:Bunla|Bandroom) cycles (\d+)[ \t]*\r?$/m.exec(text);
    const cycles=requested??(hint?Number(hint[1]):4);
    if(!Number.isInteger(cycles)||cycles<1||cycles>64)fail("Choose 1…64 cycles");
    const parts=[];
    function expand(p,part,voice,parentPeriod=1){
      const period=parentPeriod*p.period;
      if(period<1/64||period>64)fail("Combined speed exceeds 1/64…64",p.at);
      if(p.voice!==undefined&&voice!==undefined)fail("Two instrument assignments",p.at);
      voice=p.voice??voice;
      if(p.children){for(const child of p.children)expand(child,part,voice,period);return;}
      if(p.drum && voice!==undefined)fail("Drum assigned to a melodic voice",p.at);
      const instrument=p.drum?3:voice??0;
      if(part.instrument!==undefined && part.instrument!==instrument)fail("Use one sound per nested stack",p.at);
      part.instrument=instrument;
      if (p.drum || voice!==undefined) part.assigned=true;
      // Query one local cycle. A branch may wrap mid-cycle or have a slice
      // spanning the boundary. Keep its full gate, emitting each onset once.
      function generate(groups,steps,t,d,c,lo=t,hi=t+d){
        for(const {seq,width} of groups){
          budget();
          const stride=steps??width, first=c*stride, limit=first+stride;
          if(!Number.isSafeInteger(first)||!Number.isSafeInteger(limit))fail("Pattern phase overflow",p.at);
          const unit=d/stride;
          for(let turn=Math.floor(first/width);turn*width<limit;turn++){
            let u=turn*width;
            for(const a of seq){
              budget();
              if(u>=limit)break;
              const span=a.weight*unit/a.rep;
              if(u+a.weight>first)for(let r=0;r<a.rep;r++){
                budget();
                const start=t+((u-first)+r*a.weight/a.rep)*unit;
                if(start>=hi-1e-10||start+span<=lo+1e-10)continue;
                if(a.children){
                  // ! copies a phrase, * accelerates it and advances alternations.
                  const next=a.copy?turn:turn*a.rep+r;
                  generate(a.children,a.steps,start,span,next,Math.max(lo,start),Math.min(hi,start+span));
                }else if(!a.rest&&p.velocity>0&&start>=lo-1e-10&&start>=-1e-9&&start<cycles-1e-9){
                  const duration=span*p.clip;
                  if(start+duration>cycles+1e-7)fail("Note crosses the end. Extend the selection or shorten it.",p.at);
                  if(++events>8192)fail("More than 8192 notes",p.at);
                  part.notes.push({pitch:a.pitch,start:4*Math.max(0,start),duration:4*duration,
                    velocity:Math.max(1,Math.round(p.velocity*127))});
                }
              }
              u+=a.weight;
            }
          }
        }
      }
      if(p.offset>=p.period)fail("late must be shorter than the pattern period",p.at);
      const offset=p.offset*parentPeriod;
      for(let c=offset? -1:0;c*period+offset<cycles;c++)
        generate(p.pattern,null,c*period+offset,period,c);
    }
    const tracks=root.children&&root.voice===undefined?root.children:[root];
    if(tracks.length>MAX_TRACKS)fail("Track limit exceeded");
    for(const item of tracks){
      const part={notes:[]};expand(item,part,undefined,item===root?1:root.period);
      part.notes.sort((a,b)=>a.start-b.start||a.pitch-b.pitch);
      parts.push(part);
    }
    if(!events)fail("No audible notes in this range");
    return {cycles,bpm,parts};
  }
  return parse;
})();

function read(source, bars) {
  try {
    return readPattern(source, bars);
  } catch (error) {
    throw new ScoreError("pattern", String(error.message).slice(0,128));
  }
}

function convert(part) {
  const track = makeTrack(nativeVoice(part.instrument));
  track.notes = part.instrument === 3 ? part.notes.map(n => ({...n, pitch:DRUMS[n.pitch]})) : part.notes;
  return track;
}

// Editing a selected track keeps the project's tempo and combines its layers.
// Opening a file instead preserves each outer stack layer as a separate track.
function selected(source, bars) {
  const {parts, cycles} = read(source,bars);
  if (parts.some(p => p.instrument !== parts[0].instrument)) throw new ScoreError("stack");
  const track = convert({instrument:parts[0].instrument, notes:parts.flatMap(p => p.notes)});
  const validated = validate({title:"Strudel", bpm:120, bars:cycles, tracks:[track]}).tracks[0];
  return {notes:validated.notes, voice:parts.some(p=>p.assigned) ? validated.voice : null};
}

export function parsePattern(source, bars) {
  return selected(source,bars).notes;
}

export function patternVoice(source, bars) {
  return selected(source,bars).voice;
}

export function fromPattern(source) {
  const {parts, cycles, bpm} = read(source);
  const tracks = parts.map(convert);
  const score = validate({title:"Strudel", bars:cycles, bpm:bpm ?? 120, tracks});
  return {score,warnings:[]};
}

export function toPattern(input, warnings = []) {
  return preparePattern(input,null,warnings).source;
}

// Use the same bounded read-back for the review sheet and the actual file.
export function preparePattern(input,index=null,warnings=[]) {
  const score=validate(input);
  const {bars,bpm}=score;
  if(index!==null && (!Number.isInteger(index)||!score.tracks[index]))throw new ScoreError('tracks');
  const tracks=index===null?score.tracks:[score.tracks[index]];
  const warn = code => { if (!warnings.includes(code)) warnings.push(code); };
  function soundName(track) {
    const instrument = nativeInstrument(track,warn);
    if (track.voice === "epiano" || instrument === 32) warn("substitute");
    if (instrument === 32) {
      // The native pattern dialect has individual string players.
      for (const [name,lo,hi] of [["gm_violin",55,103],["gm_viola",48,93],["gm_cello",36,84]]) {
        if (track.notes.every(n => n.pitch >= lo && n.pitch <= hi)) return name;
      }
      warn("substitute");
      return "piano";
    }
    for (const [name, id] of voices) if (id === instrument) return name;
    warn("substitute");
    return "piano";
  }
  let count = 0;
  const rows = tracks.map(track => {
    if (!track.notes.length || (count += track.notes.length) > 2048) throw new ScoreError("patternExport");
    const notes = track.notes.map(n => {
      const drum = kits[DRUMS.indexOf(n.pitch)];
      if (track.voice === "drums" && !drum) throw new ScoreError("percussionExport");
      const call = track.voice === "drums" ? 's("'+drum+'")' : "note("+n.pitch+")";
      return call+".velocity("+(n.velocity/127)+").slow("+bars+").late("+(n.start/4)+").clip("+(n.duration/(4*bars))+")";
    });
    const sound = track.voice === "drums" ? "" : '.s("'+soundName(track)+'")';
    return "stack("+notes.join(",\n  ")+")"+sound;
  });
  const source = "// Bunla cycles "+bars+"\nsetcpm("+(bpm/4)+");\nstack(\n  "+rows.join(",\n  ")+"\n)\n";
  // Reject timing the mini language cannot express. Never export a partial file.
  const round = fromPattern(source).score;
  for (const [i,track] of tracks.entries()) {
    const notes = round.tracks[i].notes;
    if (notes.length !== track.notes.length || notes.some((n,j) => {
      const orig = track.notes[j];
      return n.pitch !== orig.pitch || n.velocity !== orig.velocity ||
        Math.abs(n.start-orig.start) > 1e-7 || Math.abs(n.duration-orig.duration) > 1e-7;
    })) throw new ScoreError("patternTiming");
  }
  const tempos=[bpm,...(score.tempoMap??[]),...(score.tempoEnds??[])];
  const changes=[];
  for(const [i,track] of tracks.entries()){
    const voice=round.tracks[i].voice;
    if(track.voice!==voice || track.nativeInstrument!=null)changes.push({track,voice});
  }
  return {source,count,bpm,low:Math.min(...tempos),high:Math.max(...tempos),changes,warnings};
}

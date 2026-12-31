// SPDX-License-Identifier: Apache-2.0
import {beatAtFrame,clockFor,frameAtBeat} from './engine/tempo.js';
import {makeTrack,ScoreError,validate} from './score.js';

// Visual playhead ticks arrive at 30 Hz. Time each gesture against a single
// monotonic anchor instead, including strings crossed inside one pointer move.
export function recordClock(score,origin,free,now=performance.now()){
  const clock=clockFor(score,1),end=score.bars*4,min=1/3840;
  const seconds=frameAtBeat(clock,origin);
  let epoch=now,synced=false;
  function position(time){
    const stamp=Number.isFinite(time)?time:performance.now();
    return beatAtFrame(clock,seconds+Math.max(0,stamp-epoch)/1000);
  }
  return {
    sync(beat,time=performance.now()){
      // Only the first audio callback establishes the transport clock.
      // A tap while the device is waking must not lock in the startup delay.
      if(!synced)epoch=time-1000*(frameAtBeat(clock,beat)-seconds);
      synced=true;
    },
    attack(time,beat){
      return free?Math.max(origin,Math.min(end-2*min,position(time))):Math.max(origin,Math.min(end-.25,Math.round(beat*4)/4));
    },
    duration(start,time,beat){
      const length=free?Math.max(min,position(time)-start):Math.max(.25,Math.round((beat-start)*4)/4);
      return Math.min(end-start,length);
    }
  };
}

// Rebuild from the performed events. A backing track may already contain the
// same notes, so subtracting or copying its current note array would be unsafe.
export function takeScore(score,index,events,origin){
  if(!events.length)throw new ScoreError('noNotes');
  const source=score.tracks[index];
  const track={...makeTrack(source.voice),name:source.name};
  if(source.nativeInstrument!=null)track.nativeInstrument=source.nativeInstrument;
  track.notes=events.map(note=>({...note,start:note.start-origin}));
  const bars=Math.ceil(track.notes.reduce((end,n)=>Math.max(end,n.start+n.duration),0)/4);
  const offset=Math.floor(origin/4);
  const part={title:score.title,bars,bpm:score.tempoMap?.[offset]??score.bpm,tracks:[track]};
  // Native insertion follows destination beats. Only copy whole-bar tempo maps.
  if(origin%4===0 && score.tempoMap){
    part.tempoMap=score.tempoMap.slice(offset,offset+bars);
    if(score.tempoEnds)part.tempoEnds=score.tempoEnds.slice(offset,offset+bars);
  }
  return validate(part);
}

export function resizeTempo(next,bars){
  const lastTempo=next.tempoEnds?.at(-1)??next.tempoMap?.at(-1);
  for(const field of ['tempoMap','tempoEnds']){
    if(next[field])next[field]=Array.from({length:bars},(_,i)=>next[field][i]??lastTempo);
  }
  next.bars=bars;
}

// A Play performance is a bounded, single-input note stream. No project,
// mixer, executable source, device or practice metadata belongs to this file.
export function readPlayTake(text,required=false){
  if(!required&&!text.includes('bunla.play.take'))return null;
  let data;
  try{data=JSON.parse(text);}catch{throw new ScoreError('format');}
  if(!required && data?.kind!=='bunla.play.take')return null;
  if(new TextEncoder().encode(text).length>1048576)throw new RangeError('playTakeSize');
  function fields(obj,keys,code){
    if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).some(key=>!keys.includes(key)))
      throw new ScoreError(code);
  }
  fields(data,['kind','version','voice','bpm','notes','sustain','board'],'format');
  if(data.kind!=='bunla.play.take'||data.version!==1||typeof data.voice!=='string')throw new ScoreError('format');
  const {bpm,notes,sustain,voice}=data;
  if(!Number.isInteger(bpm)||bpm<40||bpm>220)throw new ScoreError('tempo');
  if(!Array.isArray(notes)||!notes.length)throw new ScoreError('noNotes');
  if(notes.length>4096)throw new ScoreError('notes');
  if(!Array.isArray(sustain)||sustain.length>8192)throw new ScoreError('automation');
  const track=makeTrack(voice);
  let prior=0,span=0;
  for(const n of notes){
    fields(n,['pitch','start','duration','velocity'],'note');
    if(!Number.isInteger(n.pitch)||n.pitch<0||n.pitch>127||!Number.isInteger(n.velocity)||
       n.velocity<1||n.velocity>127||!Number.isFinite(n.start)||n.start<prior||
       !Number.isFinite(n.duration)||n.duration<1/3840||n.start+n.duration>256)
      throw new ScoreError('note');
    prior=n.start;
    span=Math.max(span,n.start+n.duration);
    track.notes.push(n);
  }
  if(sustain.length){
    prior=-1;
    for(const k of sustain){
      fields(k,['beat','value','shape'],'automation');
      if(!Number.isFinite(k.beat)||k.beat<=prior||k.beat>256||k.shape!=='hold'||![0,1].includes(k.value))
        throw new ScoreError('automation');
      prior=k.beat;
    }
    if(sustain[0].beat!==0||sustain.at(-1).value!==0)throw new ScoreError('automation');
    span=Math.max(span,prior);
    track.curves={sustain};
  }
  if(data.board!==undefined){
    try{track.board=globalThis.BunlaBoard.decode(JSON.stringify(data.board));}
    catch{throw new ScoreError('board');}
  }
  return {bpm,track,span};
}
export function placePlayTake(score,{track,span},bar){
  const offset=bar*4,bars=bar+Math.ceil(span/4);
  if(!Number.isInteger(bar)||bar<0||bar>score.bars||bars>64)throw new ScoreError('bars');
  const next=structuredClone(score),part=structuredClone(track);
  if(bars>next.bars)resizeTempo(next,bars);
  for(const n of part.notes)n.start+=offset;
  for(const k of part.curves?.sustain??[])k.beat+=offset;
  next.tracks.push(part);
  return validate(next);
}

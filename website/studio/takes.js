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

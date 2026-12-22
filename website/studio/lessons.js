// Temporary playback and note capture. Only the accepted copy enters project history.
import {demo} from './presets.js';

export function study(id){
  const score=demo(id);
  if(id==='jiangyue')return {id,score,start:16,end:20,omit:{omit:14}};
  if(id==='twin')return {id,score,start:48,end:52,omit:{left:15,right:14}};
  const [index,start,end]=id==='duet'?[1,4,8]:[2,24,32];
  const keys=id==='duet'?[60,62,64,65,67]:[69,71,73,74,76,78];
  return {id,score,start,end,index,keys};
}

export function arrangementFor({score,start,end,index,omit},mode,take=[]){
  const tracks=score.tracks.slice();
  if(omit?.[mode]!==undefined){
    const i=omit[mode];
    tracks[i]={...tracks[i],mute:true};
  }else if(index!==undefined&&(mode==='turn'||mode==='take')){
    const notes=tracks[index].notes.filter(n=>n.start<start||n.start>=end);
    if(mode==='take')notes.push(...take);
    tracks[index]={...tracks[index],notes:notes.sort((a,b)=>a.start-b.start)};
  }
  return {...score,tracks};
}

export function newAnswer({start,end}){
  const held=new Map(),notes=[];
  const snap=beat=>Math.round(beat*4)/4;
  function down(id,pitch,velocity,beat){
    if(snap(beat)<start||beat>=end||held.has(id))return;
    if(notes.length>=128)return false;
    const note={pitch,velocity,start:Math.min(end-.25,snap(beat)),duration:.25};
    held.set(id,note);
    notes.push(note);
  }
  function up(id,beat){
    const note=held.get(id);
    if(!note)return;
    note.duration=Math.max(.25,Math.min(end,snap(beat))-note.start);
    held.delete(id);
  }
  function finish(beat){
    for(const id of held.keys())up(id,beat);
    return notes;
  }
  return {down,up,finish};
}

// Each instrument owns its gestures. Note lifetimes, velocity and the recorder
// stay in the workstation so every surface makes the same editable take.
import {instruments} from './engine/instruments.js';
import {noteName,t,clamp} from './ui.js';
import {mount as strings} from './stage-strings.js';
import {mount as winds} from './stage-winds.js';
import {mount as percussion} from './stage-drums.js';
import {mount as manuals} from './stage-keys.js';

const players={
  keys:manuals, guitars:strings, strings, percussion,
  woodwinds:winds, brass:winds,
  chinese:strings, erhu:strings, yangqin:percussion, sheng:winds,
  xiao:winds, suona:winds, accordion:winds
};
export function attachStage(host,voice,octave,keyDown,keyUp) {
  const [,lo,hi,,,,family]=instruments[voice];
  const mount=players[voice] || players[family];
  const sounding=new Map(), pending=new Map();
  let serial=0,previous='',closed=false;
  function down(id,pitch,scale=1,time){
    if(closed||!Number.isFinite(pitch)||!Number.isFinite(scale))return;
    if(sounding.has(id))up(id);
    const key='stage-'+(++serial);
    sounding.set(id,key);
    keyDown(key,clamp(Math.round(pitch),0,127),clamp(scale,.1,2),undefined,time);
  }
  function up(id){
    const key=sounding.get(id);
    if(!key)return;
    sounding.delete(id);keyUp(key);
  }
  function hit(pitch,scale=1,duration=400,time){
    if(closed)return;
    const id=Symbol();
    down(id,pitch,scale,time);
    pending.set(id,setTimeout(()=>{pending.delete(id);up(id);},clamp(duration,30,5000)));
  }
  function silence(){
    if(!closed)scene.reset?.();
    for(const timer of pending.values())clearTimeout(timer);
    pending.clear();
    for(const id of sounding.keys())up(id);
  }
  const scene=mount({host,voice,octave,lo,hi,t,noteName,down,up,hit});
  return {
    hint:scene.hint,
    sync(notes){
      const next=[...notes].join(',');
      if(closed||next===previous)return;
      previous=next;
      scene.sync(notes);
    },
    silence,
    destroy(){
      closed=true;scene.destroy();silence();
    }
  };
}

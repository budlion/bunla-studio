// Coordinate two editors with the same undo stack, selected part and audio
// graph. Dragging is transient. Only a completed gesture replaces a score.
import {mountAutomation} from './automation.js';
import {CURVE_LIMITS} from './score.js';
import {mountMixer} from './mixer.js';
import {mountGraph} from './fx-graph.js';
import {blankRig} from './fx-rig.js';
import {t,clamp} from './ui.js';
import {instruments} from './engine/instruments.js';

export function mixDesk({audio,state,history,change,step,select,render,release,stop,play,failure,analyze}){
  const layer=document.querySelector('#fx-layer'), host=layer.firstElementChild;
  let mode=null, mixer=null, graph=null, wide=false, index=-1, undoBase, redoBase, frame=0, hover=null;
  const timers=new Map();
  const open=()=>layer.open;
  function flush(){
    if(frame)cancelAnimationFrame(frame);
    frame=0;hover=null;
  }
  function preview(next){
    hover=next;
    if(!frame)frame=requestAnimationFrame(()=>{
      frame=0;
      try{audio.mix(hover);}catch{failure();}
    });
  }
  function apply(next,keepMixer=false){
    flush();
    if(!change(next,{keepMixer,mixOnly:true})){
      audio.mix(state.score);
      render();
      return false;
    }
    audio.mix(state.score);
    return true;
  }
  function withRig(rig){
    const tracks=state.score.tracks.slice();
    tracks[index]={...tracks[index],rig};
    return {...state.score,tracks};
  }
  function quiet(){
    for(const [id,timer] of timers){
      clearTimeout(timer);audio.keyUp(id);
    }
    timers.clear();
  }
  function test(rig){
    quiet();
    const score=withRig(rig),track=score.tracks[index],voice=track.voice;
    const [,lo,hi]=instruments[voice];
    const root=clamp(57,lo,hi-7);
    const phrase=voice==='drums'?[36,42,38,49]:[root,root+4,root+7,root+4];
    phrase.forEach((pitch,i)=>{
      const id='fx-audition-'+i;
      const strike=()=>{
        const sounding={...track,mute:false,solo:false};
        audio.keyDown(id,voice,pitch,86+i*5,sounding,score,index,state.beat).catch(failure);
        timers.set(id,setTimeout(()=>{audio.keyUp(id);timers.delete(id);},440));
      };
      // Start the worklet inside the trusted pointer/keyboard event.
      if(i===0)strike();
      else timers.set(id,setTimeout(strike,i*198));
    });
  }
  function close(){
    if(!open())return;
    quiet();flush();
    graph?.destroy();graph=null;
    host.replaceChildren();layer.close();
    index=-1;mode=null;undoBase=redoBase=null;
    audio.mix(state.score);
  }
  function canUndo(){
    return !!history.undo.length&&history.undo.at(-1)!==undoBase;
  }
  function canRedo(){
    return !!history.redo.length&&history.redo.at(-1)!==redoBase;
  }
  function move(forward){
    if(!(forward?canRedo():canUndo()))return;
    quiet();flush();step(forward);
    if(!state.score.tracks[index])close();
    else drawOverlay();
  }
  function drawOverlay(){
    graph?.destroy();graph=null;host.replaceChildren();
    const track=state.score.tracks[index];
    if(mode==='automation'){
      graph=mountAutomation({host,t,track:structuredClone(track),bars:state.score.bars,
        channels:Object.keys(CURVE_LIMITS),beat:state.beat,play,close,canUndo,canRedo,
        undo:()=>move(false),redo:()=>move(true),commit:curves=>{
          const tracks=state.score.tracks.slice();
          tracks[index]={...tracks[index],curves};
          return change({...state.score,tracks});
        }});
      update();
      return;
    }
    graph=mountGraph({host,t,play,voice:track.voice,rig:structuredClone(track.rig??blankRig()),
      test,close,canUndo,canRedo,undo:()=>move(false),redo:()=>move(true),
      commit:rig=>apply(withRig(rig)),preview:rig=>preview(withRig(rig))});
    update();
  }
  function update(){
    graph?.update?.(state.beat,state.playing);
  }
  const fx=i=>show(i,'fx');
  const automate=(i=state.sel)=>show(i,'automation');
  function show(i,kind){
    if(!state.score.tracks[i]||open())return;
    if(state.recording)stop();
    release();
    index=i;mode=kind;
    undoBase=history.undo.at(-1);redoBase=history.redo.at(-1);
    layer.setAttribute('aria-label',kind==='fx'?t('Effects blueprint','效果器蓝图'):t('Automation','自动化'));
    layer.showModal();
    try{drawOverlay();}catch(e){close();throw e;}
  }
  layer.addEventListener('cancel',e=>{e.preventDefault();close();});
  layer.addEventListener('click',e=>{if(e.target===layer)close();});
  window.addEventListener('blur',quiet);
  function key(event){
    if(!open())return false;
    const k=event.key.toLowerCase();
    if(k==='escape'){event.preventDefault();close();}
    else if((event.metaKey||event.ctrlKey)&&['z','y'].includes(k)&&!event.target.matches('textarea,input:not([type=range])')){
      event.preventDefault();if(!event.repeat)move(k==='y'||event.shiftKey);
    }
    return true;
  }
  const shortScreen=matchMedia('(orientation:landscape) and (max-height:520px)');
  shortScreen.addEventListener('change',()=>{
    if(shortScreen.matches&&mixer&&!wide){wide=true;render();}
  });
  function layout(workspace){
    if(state.tab==='mix'&&!workspace.classList.contains('mix-desk')&&shortScreen.matches)wide=true;
    workspace.classList.toggle('mix-desk',state.tab==='mix');
    workspace.classList.toggle('mix-focus',state.tab==='mix'&&wide);
  }
  function expand(){wide=!wide;render();}
  function mount(host){
    mixer=mountMixer({host,t,score:structuredClone(state.score),sel:state.sel,select,fx,expand,wide,analyze,automate,
      commit:next=>apply(next,true),preview});
  }
  audio.onMeters=levels=>mixer?.meters(levels);
  function detach(){
    if(!mixer)return;
    mixer.destroy();mixer=null;
    if(frame&&!open()){flush();audio.mix(state.score);}
  }
  return {key,fx,automate,update,layout,mount,detach,open,close,expand,isWide:()=>wide};
}

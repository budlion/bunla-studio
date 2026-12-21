// Coordinate two editors with the same undo stack, selected part and audio
// graph. Dragging is transient. Only a completed gesture replaces a score.
import {mountAutomation} from './automation.js';
import {CURVE_LIMITS,setRigCue} from './score.js';
import {sceneAt,sceneControls} from './scenes.js';
import {mountMixer} from './mixer.js';
import {mountGraph} from './fx-graph.js';
import {blankRig} from './fx-rig.js';
import {t,clamp} from './ui.js';
import {instruments} from './engine/instruments.js';

export function mixDesk({audio,state,history,change,step,select,render,release,stop,play,seek,failure,analyze}){
  const layer=document.querySelector('#fx-layer'), host=layer.firstElementChild;
  let mode=null, mixer=null, graph=null, wide=false, index=-1, undoBase, redoBase, frame=0, hover=null;
  let rigBeat=null;
  const editTargets=new WeakMap();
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
    const track=tracks[index];
    // The scene already exists. Preview just this patch while dragging,
    // leaving the full score check to the single commit on release.
    tracks[index]=rigBeat===null?{...track,rig}:
      {...track,rigCues:track.rigCues.map(c=>c.beat===rigBeat?{...c,rig}:c)};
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
    // Test plays the rig on screen, even when another scene is sounding.
    const score=state.score,track={...score.tracks[index],rig,rigCues:undefined},voice=track.voice;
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
    editTargets.set(state.score,rigBeat);
    quiet();flush();step(forward);
    if(!state.score.tracks[index])close();
    else{
      rigBeat=editTargets.has(state.score)?editTargets.get(state.score):sceneAt(state.score.tracks[index].rigCues,state.beat);
      drawOverlay();
    }
  }
  function jump(beat){
    quiet();flush();
    if(beat!==state.beat)seek(beat);
  }
  function chooseRig(beat){
    rigBeat=beat;
    if(beat===null)quiet();
    else jump(beat);
    drawOverlay();
  }
  function currentRig(){
    const track=state.score.tracks[index];
    return track.rigCues?.find(c=>c.beat===rigBeat)?.rig??track.rig??blankRig();
  }
  function writeRig(beat,remove){
    const next=setRigCue(state.score,index,beat,remove?null:currentRig());
    if(!apply(next))return;
    rigBeat=remove?sceneAt(next.tracks[index].rigCues,state.beat):beat;
    if(!remove&&!state.playing)jump(beat);
    drawOverlay();
  }
  function drawOverlay(){
    const scenesOpen=graph?.scenesOpen??!!state.score.tracks[index].rigCues?.length;
    const focus=host.contains(document.activeElement)?document.activeElement.dataset.scene:null;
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
    editTargets.set(state.score,rigBeat);
    const scenes=sceneControls({label:t('Rig scenes','轨道效果场景'),bars:state.score.bars,beat:state.beat,
      cues:track.rigCues,selected:rigBeat,select:chooseRig,write:writeRig,seek:jump,
      summary:({rig})=>rig.bypass?t('Bypass','旁通'):rig.pedals.length+t(' FX',' 个效果器')});
    graph=mountGraph({host,t,play,voice:track.voice,rig:structuredClone(currentRig()),scenes,scenesOpen,
      test,close,canUndo,canRedo,undo:()=>move(false),redo:()=>move(true),
      commit:rig=>{
        if(!apply(withRig(rig)))return drawOverlay();
        editTargets.set(state.score,rigBeat);
        if(rigBeat!==null)scenes.refresh({beat:rigBeat,rig});
      },preview:rig=>preview(withRig(rig))});
    if(focus)host.querySelector('[data-scene=edit]').focus({preventScroll:true});
    update();
  }
  function update(){
    graph?.update?.(state.beat,state.playing);
    mixer?.update(state.beat,state.playing);
  }
  const fx=i=>show(i,'fx');
  const automate=(i=state.sel)=>show(i,'automation');
  function show(i,kind){
    if(!state.score.tracks[i]||open())return;
    if(state.recording)stop();
    release();
    index=i;mode=kind;
    rigBeat=sceneAt(state.score.tracks[index].rigCues,state.beat);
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
    mixer=mountMixer({host,t,score:structuredClone(state.score),sel:state.sel,select,fx,expand,wide,analyze,automate,beat:state.beat,seek,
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

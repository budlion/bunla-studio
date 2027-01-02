import {suiteHub} from './suite-hub.js';
import {reviewLocations} from './review-notes.js';
import {btn,icon,escape as esc,t,noteName,lang,setLanguage,$,$$,clamp,color,label,groups} from './ui.js';
import {appFrame,offlineText,arrangement,editor,tabs,drumName,trackName,keyShortcut,highlight,timingButton} from './views.js';
import {analyzeMix} from './analysis.js';
import {mixDesk} from './mix-desk.js';
import './board-editor.js';
import {webDocument,trimScenes,trimCurves,removeTrack,duplicateTrack,validate,fromJSON,fromMidi,toNative,toMidi,describe,makeTrack,MAX_BYTES,MAX_TRACKS,MAX_NOTES} from './score.js';
import {PATTERNS,parsePattern,patternVoice,fromPattern,preparePattern} from './pattern.js';
import {secondsAtBeat,clockFor,frameAtBeat,beatAtFrame} from './engine/tempo.js';
import {recordClock,takeScore,readPlayTake,placePlayTake,resizeTempo} from './takes.js';
import {demo,library} from './presets.js';
import {instruments} from './engine/instruments.js';
import {Engine} from './engine/engine.js';
import {History,Library} from './library.js';
import {startOffline,installOffline} from './offline.js';

import {attachStage} from './stage.js';
import {midiInput} from './stage-midi.js';
import {rehearse} from './rehearsal.js';
import {firstSongGuide} from './first-song.js';

const audio=new Engine(), lib=new Library(), history=new History();
const modal=$('#modal'),workspace=$('#workspace');
const motion=matchMedia('(prefers-reduced-motion: no-preference)');
let playbackConfirmed=false;
motion.addEventListener('change',()=>drawPlayCue());
const state={score:demo('twin'),sel:0,bar:0,beat:0,tab:'keys',octave:4,wide:false,strength:92,midi:null,
  length:.5,velocity:92,note:-1,clipboard:null,loop:false,metro:false,playing:false,recording:false,
  code:PATTERNS.melody,save:'ready',offline:'checking'};
let recordRoom=0,overflow=false,draftUnsaved=false,mixFrame=0,captureClock,recordOrigin=0;
const tr=()=>state.score.tracks[state.sel];
let liveScore=null,lastBeatTime=null;
let tentativeBoardScore=null, applyingBoard=false;
const listeningScore=()=>tentativeBoardScore||state.score;
function openInstrumentBoard(){
  if(state.recording||preview||exporting)return toast(t('Finish the current take first.','请先完成当前录制或试听。'));
  const original=state.score,index=state.sel,track=tr();
  const current=()=>original===state.score && index===state.sel&&!state.recording&&!preview&&!exporting;
  function withBoard(board){
    const next=structuredClone(original);
    if(board)next.tracks[index].board=board;
    else delete next.tracks[index].board;
    return validate(next);
  }
  globalThis.BunlaBoardEditor.open({
    zh:lang==='zh',title:trackName(track),preset:track.board,current,
    preview(board){
      tentativeBoardScore=board?withBoard(board):null;
      audio.mix(listeningScore());
    },
    commit(board){
      if(!current())return false;
      const next=withBoard(board);
      applyingBoard=true;
      try{
        if(!change(next,{mixOnly:true}))return false;
        tentativeBoardScore=null;
        audio.mix(state.score);
        return true;
      }finally{applyingBoard=false;}
    },
    closed(){tentativeBoardScore=null;}
  });
}
const focused=()=>({score:state.score,sel:state.sel,bar:state.bar,beat:state.beat,octave:state.octave,reply:state.reply,take:state.take});
let timer,saveNo=0,turn=0,activeKeys=new Map(),recorded=[],preview=false,exporting=false;
let checkUpdates=()=>{},releaseInfo={},interacted=false;
let rollDrag=null, audioProblem=false, lastPosition=0;
let surface=null, surfaceKey='', highlights=new Set();
const desk=mixDesk({audio,state,history,change,step,seek,select:selected,render,release:releaseLive,stop,play:togglePlayback,failure,analyze});
const firstSong=firstSongGuide({state,history,seek});
const midi=midiInput({
  dialog:()=>liveScore?$('#bunla-live-score'):null,
  down:(id,pitch,velocity,time)=>keyDown(id,pitch,1,velocity,time),up:keyUp,
  drums:()=>tr().voice==='drums',
  update:count=>{
    state.midi=count;
    const badge=$('[data-act="midi"]');
    if(badge)badge.setAttribute('aria-pressed',String(count!==null));
    if(count!==null)toast(count?t('MIDI inputs · ','MIDI 输入 · ')+count:t('MIDI on · Connect a device','MIDI 已开启，请连接设备'));
  }
});
function showTouches(){
  if(!surface)return;
  const live=[...activeKeys.values()].map(note=>note.pitch);
  const notes=new Set([...live,...highlights]);
  surface.sync(notes);
  const output=$('#stage-note');
  const pitch=live.at(-1)??[...highlights].at(-1);
  const text=pitch===undefined?'—':tr().voice==='drums'?drumName(pitch):noteName(pitch);
  if(output&&output.textContent!==text)output.textContent=text;
}
function releaseLive(keepPedal=false){
  midi.reset(null,keepPedal===true);surface?.silence();
  for(const id of activeKeys.keys())keyUp(id);
}
function closeStage(){
  if(surface){const current=surface;surface=null;current.destroy();}
  surfaceKey='';highlights.clear();
}
const shortScreen=matchMedia('(orientation:landscape) and (max-height:520px)');
shortScreen.addEventListener('change',()=>{
  if(shortScreen.matches&&surface&&!state.wide)zoomStage();
});
function stageSize(){
  desk.layout(workspace);
  workspace.classList.toggle('with-stage',state.tab==='stage');
  workspace.classList.toggle('stage-focus',state.tab==='stage'&&state.wide);
}
function zoomStage(){
  state.wide=!state.wide;
  const control=$('[data-act="stage-zoom"]');
  control.innerHTML=icon(state.wide?'shrink':'expand');
  control.title=state.wide?t('Show tracks','显示音轨'):t('Expand instrument','放大乐器');
  control.setAttribute('aria-label',control.title);
  control.setAttribute('aria-pressed',String(state.wide));
  stageSize();
  if(!state.wide){renderTracks(true);updateClock();}
}
function toast(message){
  clearTimeout(timer);
  if(modal.open){
    let warning=$('.dialog-warning',modal);
    if(!warning){warning=document.createElement('p');warning.className='dialog-warning warn';modal.append(warning);}
    warning.textContent=message;
    return;
  }
  const node=$('#toast');node.textContent=message;node.hidden=false;
  timer=setTimeout(()=>node.hidden=true,state.tab==='stage'?2200:4200);
}
const explain=e=>describe(e,lang);
const status=s=>({ready:t('On device','本机工程'),saving:t('Saving…','保存中…'),done:t('Saved locally','已存于本机'),
  conflict:t('Changed in another tab · Export','其他页面已改动 · 请导出'),failed:t('Not saved · Export','未保存 · 请导出')})[s]||'';
const number=n=>String(n).padStart(2,'0');
function consumeInvitation(){
  try{
    const url=new URL(location.href);
    if(!url.searchParams.has('canon'))return;
    url.searchParams.delete('canon');
    window.history.replaceState(null,'',url);
  }catch{}
}
function save(){
  consumeInvitation();
  const serial=++saveNo;
  state.save='saving';drawStatus();
  lib.write(state.score).then(()=>{if(saveNo===serial){state.save='done';drawStatus();}})
    .catch(e=>{if(serial!==saveNo)return;state.save=e.message==='conflict'?'conflict':'failed';
      drawStatus();toast(status(state.save));});
}
let tempoMonitor, tempoHost, litTempoBeat=-1;
function mountTempoMonitor(){
  const host=$('#studio-tempo');
  if(tempoHost){
    // A language switch replaces the transport. Reuse the mounted dialog
    // and its event handlers, preserving the current monitor settings.
    host.replaceWith(tempoHost);
    tempoMonitor.refresh();
  }else if(globalThis.BunlaClick){
    tempoHost=host;
    tempoMonitor=globalThis.BunlaClick.mount(host,{
      language:()=>lang,
      onChange:settings=>audio.configureClick(settings)
    });
  }
}
function showTempoBeat(){
  if(!tempoMonitor)return;
  const active=state.playing&&state.metro&&!preview&&lastBeatTime!=null&&state.beat<state.score.bars*4;
  const index=active?Math.floor(state.beat)%4:-1;
  if(index===litTempoBeat)return;
  litTempoBeat=index;
  tempoMonitor.setBeat(index);
}
function drawStatus(){
  const title=$('#title');
  if(!title)return;
  title.textContent=state.score.title;
  document.title=state.score.title+' · Bunla Studio';
  $('#saved').textContent=status(state.save);
  $('#saved').classList.toggle('warn',['conflict','failed'].includes(state.save));
  $('[data-act="undo"]').disabled=!history.undo.length||state.recording;
  $('[data-act="redo"]').disabled=!history.redo.length||state.recording;
  $('#track-count').textContent=state.score.tracks.length+t(' tracks',' 轨');
  $('#bpm').title=state.score.tempoMap?t('Opening BPM · Scales all tempo changes','起始速度 · 按比例缩放全曲变速'):t('Beats per minute','每分钟拍数');
  if(document.activeElement!==$('#bpm'))$('#bpm').value=state.score.bpm;
  const offline=$('[data-act="offline"]');
  offline.title=offlineText(state.offline)+t(' · Offline use and updates',' · 离线使用与更新');
  offline.innerHTML=icon(state.offline==='update'?'loop':'cloud')+'<span>'+offlineText(state.offline)+'</span>';
  offline.setAttribute('aria-label',offline.title);offline.dataset.state=state.offline;
  for(const [a,on] of [['metro',state.metro],['loop',state.loop],['record',state.recording]]){
    $$('[data-act="'+a+'"]').forEach(b=>b.setAttribute('aria-pressed',String(on)));
  }
  showTempoBeat();
  const play=$('[data-act="play"]');
  const symbol=state.playing?'stop':'play';
  if(play.dataset.symbol!==symbol){
    play.dataset.symbol=symbol;
    play.firstElementChild.outerHTML=icon(symbol,22);
  }
  drawPlayCue(play);
  play.title=(state.playing?t('Stop','停止'):t('Play','播放'))+' · Space';play.setAttribute('aria-label',play.title);
  $('body').classList.toggle('playing',state.playing);
  $('body').classList.toggle('recording',state.recording);
  desk.update();
  $('#bpm').disabled=state.recording;
  $('[data-act="export"]').disabled=state.recording;
  $('[data-act="live-score"]').disabled=state.recording||preview;
  const timing=$('[data-act="timing"]');
  if(timing)timing.disabled=state.recording;
  firstSong.sync();
}
function render(full=false,center=false){
  if(full){
    desk.detach();closeStage();
    document.documentElement.lang=lang==='zh'?'zh-CN':'en';
    workspace.innerHTML=appFrame();
    mountTempoMonitor();
    suite?.mount();
    firstSong.mount();
  }
  renderTracks(center);renderEditor(center);drawStatus();updateClock();
}
function renderTracks(center=false){
  const pane=$('#arrange'),oldX=pane.scrollLeft,oldY=pane.scrollTop;
  pane.innerHTML=arrangement(state);
  pane.scrollTo(oldX,oldY);
  if(center){
    const lane=$('.lane.active');
    if(lane.offsetTop+lane.offsetHeight>pane.scrollTop+pane.clientHeight || lane.offsetTop-pane.scrollTop<32)
      pane.scrollTop=lane.offsetTop-38;
    revealBeat();
  }
}
function renderEditor(center=false){
  stageSize();
  const current=state.tab==='stage';
  if(!current)midi.close();
  const key=current?JSON.stringify([tr().voice,state.octave,state.sel,lang,state.score.tracks.map(trackName)]):'';
  if(current&&surface&&surfaceKey===key&&$('#instrument-host')){
    // Retain held notes and MIDI input when only the effect path changed.
    $('#editor [data-act="instrument-board"]')?.setAttribute('aria-pressed',String(!!tr().board));
    return;
  }
  closeStage();
  const oldY=$('.roll-scroll')?.scrollTop,oldX=$('.roll-scroll')?.scrollLeft,oldMix=$('.mix-view')?.scrollLeft;
  desk.detach();
  $('#tabs').innerHTML=tabs(state);
  $('#editor').style.setProperty('--tone',color[tr().voice]);
  if(state.tab==='mix'){
    $('#editor').replaceChildren();desk.mount($('#editor'));
  }else $('#editor').innerHTML=editor(state);
  if(current){
    surfaceKey=key;
    surface=attachStage($('#instrument-host'),tr().voice,state.octave,keyDown,keyUp);
    $('#stage-hint').textContent=surface.hint;
    showTouches();
  }
  if(state.tab==='notes'){
    const sc=$('.roll-scroll'), target=tr().notes.find(n=>Math.floor(n.start/4)===state.bar)?.pitch??tr().notes[0]?.pitch??state.octave*12;
    const cell=$('[data-pitch="'+target+'"]');
    const offset=$('.duet-reply')?$('.roll-time').offsetHeight:sc.clientHeight/2;
    sc.scrollTop=tr().voice==='drums'?0:!center&&oldY!==undefined?oldY:cell?.parentElement.offsetTop-offset||0;
    sc.scrollLeft=$('.reply-clue')?sc.scrollWidth:oldX||0;
  }
  if(oldMix && state.tab==='mix')$('.mix-view').scrollLeft=oldMix;
  if(state.tab==='code')checkPattern();
}
function revealBeat(){
  const pane=$('#arrange'),pos=$('.pos');
  if(!pane||!pos)return;
  const x=pos.offsetWidth*state.beat/(4*state.score.bars);
  const visible=pane.clientWidth-pos.offsetLeft;
  if(x<pane.scrollLeft||x>pane.scrollLeft+visible-9)pane.scrollLeft=Math.max(0,x-visible*.1);
}
function updateClock(){
  showTempoBeat();
  desk.update();
  const {beat,score,bar}=state,sec=Math.floor(secondsAtBeat(score,beat));
  const ticks=Math.min(score.bars*16-1,Math.floor(beat*4+1e-5));
  $('#clock').textContent=number(1+Math.floor(ticks/16))+'.'+(1+Math.floor(ticks%16/4))+'.'+(1+ticks%4);
  $('#elapsed').textContent=number(Math.floor(sec/60))+':'+number(sec%60);
  $('#cursor').style.left=(beat/(score.bars*4)*100)+'%';
  const roll=$('#roll-cursor');
  if(roll){
    const x=(beat-4*bar)*25;
    roll.hidden=x<0||x>100;roll.style.left=x+'%';
  }
  if(state.playing){
    if(lastPosition!==Math.floor(beat)){revealBeat();lastPosition=Math.floor(beat);}
    const notes=tr().notes;
    const lit=new Set();
    for(const n of notes){if(n.start>beat)break;if(n.start+n.duration>beat)lit.add(n.pitch);}
    if(surface){highlights=lit;showTouches();}
    $$('.keys button').forEach(el=>el.classList.toggle('sounding',lit.has(+el.dataset.key)));
  }
}
function change(next,opts={}){
  let score;
  try{score=validate(next);}catch(e){toast(explain(e));return false;}
  const before=focused();
  if(JSON.stringify(score)===JSON.stringify(before.score))return true;
  history.push(before);
  install({...before,score,...opts});
  return true;
}
function edit(fn,opts){
  if(state.recording)stop();
  const next=structuredClone(state.score);
  fn(next.tracks[state.sel],next);
  return change(next,opts);
}
function install(s,{persisted=false}={}){
  cancelSetTransfer();
  if(!applyingBoard)globalThis.BunlaBoardEditor.cancel();
  cancelAnimationFrame(mixFrame);
  const {score}=s;
  if(s.sel!==state.sel||tr().voice!==score.tracks[s.sel]?.voice)releaseLive();
  state.score=score;
  state.take=s.take;
  state.reply=s.reply;
  state.octave=s.octave;
  state.sel=clamp(s.sel,0,score.tracks.length-1);
  state.bar=clamp(s.bar,0,score.bars-1);
  state.note=-1;
  if(s.rewind||state.beat>=score.bars*4)state.beat=state.bar*4;
  if(state.playing && !preview && !s.mixOnly){
    try{audio.update(score);}catch(e){stop();toast(explain(e));}
  }
  if(preview)stop();
  if(persisted){
    consumeInvitation();
    state.save='done';
  }else save();
  if(s.keepMixer&&state.tab==='mix'){renderTracks();drawStatus();updateClock();}
  else render(false,!!s.center);
}
function step(forward){
  if(state.recording)stop();
  const item=history.step(focused(),forward);
  if(!item)return;
  firstSong.leaving(item);
  stop();
  // A scene can begin between grid lines. Restore the precise mix cursor
  // before mounting its inspector, without changing note editor navigation.
  const exact=state.tab==='mix'&&Number.isFinite(item.beat)&&item.beat<item.score.bars*4;
  if(exact)state.beat=item.beat;
  install({...item,rewind:!exact,center:true});
}
function seek(beat){
  const restart=state.playing&&!state.recording&&!preview;
  stop(false,restart);
  const end=state.score.bars*4;
  state.beat=Number.isFinite(beat)&&beat>=0&&beat<end?beat:clamp(beat,0,end-.25);
  state.bar=Math.floor(state.beat/4);state.note=-1;
  render(false,true);
  if(restart)start();
}
function tab(id){
  if(preview||state.recording)stop();
  releaseLive();state.tab=id;
  if(id==='stage'&&shortScreen.matches)state.wide=true;
  if(id==='notes' && state.playing){state.bar=clamp(Math.floor(state.beat/4),0,state.score.bars-1);renderTracks();}
  renderEditor(true);updateClock();
}
function octaveFor(voice){
  const [,lo,hi]=instruments[voice];
  return hi<=67?3:lo>=55?5:4;
}
function selected(index){
  globalThis.BunlaBoardEditor.cancel();
  if(state.recording||preview)stop();
  releaseLive();state.sel=index;state.note=-1;state.octave=octaveFor(tr().voice);
  render(false,true);
}
function failure(){
  toast(t('Check your audio output. You can still export WAV.','请检查音频输出设备。仍可导出 WAV。'));
}
function offerMix(){
  dialog(t('Live audio did not start','实时播放未启动'),
    para(t('Check the browser’s sound permission and audio output. You can also listen to a rendered copy without the live audio device.',
      '请检查浏览器的声音权限和输出设备。也可先合成一份音频，在浏览器中试听。'))+
    row(btn('close',null,t('Close','关闭')),btn('listen','wave',t('Render & listen','合成并试听'),undefined,'mint')));
}
function rememberTake(score,index,events,origin){
  state.take=takeScore(score,index,events,origin);
}
function stop(natural=false,seeking=false){
  ++turn;
  // A seek restarts the audio clock without interrupting the visual loop.
  if(!seeking)playbackConfirmed=false;
  cancelAnimationFrame(mixFrame);
  if(state.playing||preview)audio.stop();
  const wasRec=state.recording;
  const back=preview;
  highlights.clear();releaseLive();showTouches();
  state.playing=state.recording=preview=false;
  if(back)state.beat=state.bar*4;
  else if(natural){state.beat=0;state.bar=0;}
  if(wasRec){
    const events=recorded;recorded=[];
    if(!events.length){renderEditor();toast(t('No notes recorded','未录入音符'));}
    else if(edit(track=>{track.notes.push(...events);})){
      rememberTake(state.score,state.sel,events,recordOrigin);
      toast(overflow?t('Note limit reached. Kept the first ','音符达到上限，已保留前 ')+events.length+t(' notes.',' 个音符。'):
        t('Recorded ','已录入 ')+events.length+t(' notes · Export → Last take',' 个音符 · 导出 → 本次演奏'));
    }
    captureClock=null;
  }
  $$('.sounding').forEach(n=>n.classList.remove('sounding'));
  drawStatus();updateClock();
  if(natural&&!back){renderTracks(true);if(state.tab==='notes')renderEditor(true);}
}
function togglePlayback(){
  return state.playing?stop():start();
}
function drawPlayCue(play=$('[data-act="play"]')){
  if(!play)return;
  const note=play.querySelector('.play-cue');
  if(!playbackConfirmed||!motion.matches){note?.remove();return;}
  if(note)return;
  play.insertAdjacentHTML('beforeend',`<svg class="play-cue" focusable="false" viewBox="0 0 26 26" aria-hidden="true">
  <path d="M11.3 16.7V4.3c0-1.4 1.35-2.35 2.63-1.73 2.05 1.27 4.9 3.05 5.46 6.38.22 1.44-.88 2.11-1.8 1.35L14.6 8v10.4c0 4.28-7.74 6.65-9.73 3.46-1.99-3.25 2.15-6.43 6.43-5.16Z" transform="rotate(12 13 13)" fill="#ffda78" stroke="#2c254c" stroke-width="2.9" stroke-linejoin="round" paint-order="stroke fill"/>
  <path fill="#ffadc4" d="M4 4Q4.2 7.35 7.35 7.5Q4.2 7.8 4 11 3.73 7.9.5 7.5Q3.7 7.1 4 4Z"/>
 </svg>`);
}
async function start({record=false,small=null,barStart=null,endBeat}={}){
  if(state.playing)stop();
  if(audioProblem)prepareAudio();
  if(record){
    recordRoom=MAX_NOTES-state.score.tracks.reduce((sum,t)=>sum+t.notes.length,0);
    overflow=false;
    if(recordRoom<=0)return toast(explain('notes'));
  }
  const token=++turn;
  if(record||small)globalThis.BunlaBoardEditor.cancel();
  const project=small||listeningScore();
  if(!small && state.beat>=project.bars*4-.02)state.beat=0;
  let point=small?(barStart??0):state.beat;
  if(record){
    cancelSetTransfer();
    recordOrigin=point=state.beat=state.asPlayed?point:Math.floor(point*4)/4;
    captureClock=recordClock(project,point,state.asPlayed);
  }
  releaseLive(true);audio.releaseKeys();
  state.playing=true;state.recording=record;preview=!!small;lastPosition=-1;lastBeatTime=null;
  if(record&&state.tab!=='stage'){state.tab='keys';renderEditor();}
  drawStatus();audio.metronome(state.metro&&!small);
  try{
    await audio.play(project,point,state.loop&&!record&&!small,beat=>{
      if(turn!==token)return;
      if(record)captureClock.sync(beat);
      // Only a confirmed transport start gets the note, never a preview or recording.
      if(!playbackConfirmed&&!record&&!small){playbackConfirmed=true;drawPlayCue();}
      state.beat=clamp(beat,0,state.score.bars*4);
      lastBeatTime=audio.context?.currentTime;
      if(record&&state.beat>=project.bars*4){stop(true);return;}
      updateClock();
    },()=>{if(turn===token)stop(true);},endBeat??(barStart==null?undefined:barStart+4));
  }catch(e){if(token===turn){stop();if(audio.ready&&!modal.open)offerMix();else failure();}}
}
async function prepareAudio(){
  audioProblem=false;
  try{await audio.init();document.body.dataset.audio='wasm';}
  catch(e){audioProblem=true;document.body.dataset.audio='error';failure();}
}
function hear(pitch,velocity=state.velocity){
  if(audioProblem)prepareAudio();
  const channel=listeningScore().tracks[state.sel];
  audio.audition(channel.voice,pitch,velocity,{...channel,solo:false,mute:false},listeningScore(),state.sel,state.beat).catch(failure);
}
function keyDown(id,pitch,scale=1,rawVelocity,time){
  if(activeKeys.has(id))return;
  if(surface)$('#toast').hidden=true;
  const start=state.recording?captureClock.attack(time,state.beat):state.beat;
  const velocity=clamp(Math.round(rawVelocity??(state.tab==='stage'?state.strength:state.velocity)*scale),1,127);
  activeKeys.set(id,{pitch,start,velocity});showTouches();
  $$('[data-key="'+pitch+'"]').forEach(el=>el.classList.add('pressed'));
  audio.keyDown(id,tr().voice,pitch,velocity,{...listeningScore().tracks[state.sel],solo:false,mute:false},listeningScore(),state.sel,state.beat).catch(failure);
  if(liveScore&&String(id).startsWith('midi:'))liveScore.input(pitch,true);
}
function keyUp(id,time){
  const value=activeKeys.get(id);if(!value)return;
  activeKeys.delete(id);audio.keyUp(id);showTouches();
  if(liveScore&&String(id).startsWith('midi:'))liveScore.input(value.pitch,false);
  if(![...activeKeys.values()].some(v=>v.pitch===value.pitch))
    $$('[data-key="'+value.pitch+'"]').forEach(el=>el.classList.remove('pressed'));
  if(state.recording){
    if(recorded.length===recordRoom){overflow=true;return;}
    const duration=captureClock.duration(value.start,time,state.beat);
    recorded.push({...value,duration});
  }
}
function changeVoice(track,voice){
  if(track.name===makeTrack(track.voice).name)track.name=makeTrack(voice).name;
  track.voice=voice;
}


let pending=null, versions=[];
function dialog(title,body){
  releaseLive();
  delete modal.dataset.offline;
  modal.innerHTML='<header><h2 id="modal-title">'+esc(title)+'</h2>'+btn('close','close','',t('Close','关闭'))+'</header>'+body;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
  const focus=$('input:not([type=search])',modal);
  if(focus){focus.focus();focus.select();}
}
const row=(...buttons)=>'<div class="choices">'+buttons.join('')+'</div>';
const para=s=>'<p>'+esc(s)+'</p>';
const warningsHTML=items=>items.length?'<ul>'+items.map(w=>'<li>'+esc(explain(w))+'</li>').join('')+'</ul>':'';
const yes=(title,info,action,fn)=>{
  pending=fn;dialog(title,info+row(btn('close',null,t('Cancel','取消')),btn('ok','check',action,action,'mint')));
};
const hint=()=>para(t('Undo restores the current project during this session. Save a version to keep it after closing.','本次会话内可撤销并还原当前工程。要在关闭后保留，请先保存版本。'));
function loadScore({score,warnings=[],source,reply=false,nativeID},section='keys'){
  stop();
  const detail=score.tracks.length+t(' tracks · ',' 轨 · ')+score.bars+t(' bars · ',' 小节 · ')+score.bpm+' BPM';
  const hasSource=typeof source==='string';
  const replace=hasSource&&source!==state.code?'<label class="take-source"><input id="take-source" type="checkbox" '+
    (isExample()?'checked':'')+'>'+t('Replace my separate Pattern draft with this file','用此文件覆盖独立的脚本草稿')+'</label>':'';
  yes(score.title,para(detail)+warningsHTML(warnings)+hint()+replace,t('Open a copy','打开副本'),()=>{
    if(hasSource&&$('#take-source')?.checked)setCode(source);
    state.tab=section;state.clipboard=null;
    const sel=reply?1:0,bar=reply?1:0,octave=octaveFor(score.tracks[sel].voice);
    if(!change(score,{sel,bar,reply,take:null,rewind:true,center:true,octave}))return;
    // Opening an unchanged study can move the editor without creating a history entry.
    Object.assign(state,{sel,bar,beat:4*bar,note:-1,take:null,octave,reply,replyHint:false});
    render(false,true);
    firstSong.open(nativeID);
  });
}
// Both importers decode the same data. Only the Project menu calls loadScore,
// which can replace the currently open project.
async function decodeScore(file){
  if(file.size>MAX_BYTES)throw {code:'size'};
  if(/\.midi?$/i.test(file.name))return fromMidi(new Uint8Array(await file.arrayBuffer()));
  return fromJSON(await file.text());
}
async function readScoreFile(file){
  if(!/\.(?:json|midi?)$/i.test(file.name))return null;
  try{
    const {score}=await decodeScore(file);
    return score;
  }catch(e){
    // A long MIDI file can still be read in the viewer without making it
    // editable. Studio's own track and bar caps still apply on insertion.
    if(/\.midi?$/i.test(file.name)&&['bars','tracks'].includes(e.code))return null;
    throw Error(explain(e));
  }
}
function openLiveScore(studyCode){
  if(liveScore||modal.open||rollDrag||state.recording||preview||exporting)return;
  if(!globalThis.BunlaLiveScore)return toast(t('Reload to open Live score.','请刷新页面后打开灵动乐谱。'));
  releaseLive();
  let project=state.score,clock=clockFor(project,1);
  const hasNotes=project.tracks.some(track=>track.notes.length);
  if(!hasNotes&&state.playing)stop();
  // The worklet posts 30 positions per second. Interpolate in audio seconds,
  // including tempo ramps, without advancing beyond a stalled audio clock.
  function read(){
    let beat=state.beat;
    if(state.playing&&lastBeatTime!=null){
      const dt=clamp(audio.context.currentTime-lastBeatTime,0,.05);
      beat=clamp(beatAtFrame(clock,frameAtBeat(clock,beat)+dt),0,project.bars*4);
    }
    const bar=Math.min(project.bars-1,Math.floor(beat/4));
    const bpm=project.tempoMap?.[bar]??project.bpm;
    const end=project.tempoEnds?.[bar]??bpm;
    return {beat,playing:state.playing,bpm:bpm+(end-bpm)*(beat/4-bar)};
  }
  const controller=globalThis.BunlaLiveScore.open({
    product:'Studio',lang,studyCode,score:hasNotes?structuredClone(project):undefined,parseFile:readScoreFile,
    transport:hasNotes?{
      read,play:()=>{if(!state.playing)return start();},
      pause(){if(state.playing){state.beat=read().beat;stop();}},
      seek
    }:undefined,
    ready:()=>audio.connect(),
    sound(pitch,down,velocity){
    if(liveScore!==controller)return;
    const key='score:'+pitch;
    if(down)keyDown(key,pitch,1,velocity);else keyUp(key);
  },
  silence:releaseLive,
  studyPlacement({notes}){
    const length=notes.reduce((end,n)=>Math.max(end,n.start+n.duration),0);
    return {bars:project.bars,limit:64,span:Math.ceil((length-1e-6)/4),temporary:!lib.db,solo:project.tracks.some(part=>part.solo)};
  },
  addStudy({title,voice,notes},destination){
    return insertPart({name:title,voice,notes},destination);
  },
  addTrack(track,score,destination){return insertPart(track,destination);},
  onClose(){liveScore=null;releaseLive();}
});
liveScore=controller;

async function insertPart(track,destination){
    if(!Number.isInteger(destination)||destination<1||destination>Math.min(64,project.bars+1))
      throw Error(explain('bars'));
    const studyBar=destination-1;
    if(liveScore!==controller||state.score!==project||state.recording||state.playing||exporting)
      throw Error(t('Pause and reopen the current project.','请暂停并重新打开当前工程。'));
    if(!track.notes?.length)throw Error(explain('noNotes'));
    if(project.tracks.length>=MAX_TRACKS)throw Error(explain('tracks'));
    const voice=Object.hasOwn(instruments,track.voice)?track.voice:'piano';
    const next=structuredClone(project);
    const offset=studyBar*4;
    const notes=track.notes.map(n=>({...n,start:n.start+offset,velocity:n.velocity??state.velocity}));
    const last=notes.reduce((end,n)=>Math.max(end,n.start+n.duration),0);
    const bars=Math.ceil((last-1e-6)/4);
    if(bars>64)throw Error(explain('bars'));
    if(bars>next.bars)resizeTempo(next,bars);
    next.tracks.push({...makeTrack(voice),name:track.name,notes});
    let result;
    try{result=validate(next);}catch(e){throw Error(explain(e));}
    const focus={sel:result.tracks.length-1,octave:octaveFor(voice),center:true,bar:studyBar,rewind:true};
    if(lib.db){
      // Another tab may have saved while the practice sheet was open.
      // Keep the sheet, project and undo stack intact on a failed write.
      const prior=focused();
      try{await lib.write(result);}
      catch(e){
        throw Error(e.message==='conflict'
          ?t('Another tab saved this project. Reopen it before adding the track.','其他页面已保存此工程。请重新打开工程后再加入音轨。')
          :t('Could not save. Your practice is still here.','保存失败，已保留当前练习。'));
      }
      history.push(prior);
      install({...prior,score:result,...focus},{persisted:true});
    }else if(!change(result,focus))return false;
    project=state.score;clock=clockFor(project,1);
    return true;
  }
}
// Keep the existing project in place until an explicit, revision-checked
// insertion. Play takes never enter the whole-project replacement flow.
function offerPlayTake(take,original){
  const current=()=>state.score===original&&!state.recording&&!state.playing&&!exporting&&!liveScore&&!rollDrag;
  const stale=t('Project changed. Reopen the take.','工程已更改，请重新打开演奏片段。');
  if(!current()||modal.open)throw Error(stale);
  const {track,bpm,span}=take;
  const upper=Math.min(original.bars+1,65-Math.ceil(span/4));
  const summary=[label(track.voice),track.notes.length+t(' notes',' 个音符'),bpm+' BPM'];
  if(original.tracks.some(part=>part.solo))summary.push(t('Existing solo will mute the new track','已有独奏，新轨暂时无声'));
  if(track.curves)summary.push(t('Sustain','延音踏板'));
  if(track.board)summary.push(track.board.name+(track.board.bypass?t(' (bypassed)','（已旁通）'):''));
  dialog(t('Add a Play take','加入 Play 演奏片段'),
    para(summary.join(' · '))+para(t('The new track follows the project tempo. One undo removes the track and extra bars.',
      '新音轨跟随工程速度。可一步撤销新轨和增加的小节。'))+
    (!lib.db?para(t('Storage is unavailable. Export your project before leaving.','本机存储不可用，离开前请导出工程。')):'')+
    '<label class="field">'+t('Start at bar','起始小节')+'<input type="number" inputmode="numeric" id="playTakeBar" min="1" max="'+upper+
    '" value="'+Math.min(state.bar+1,upper)+'" required></label><p id="playTakeExtent" role="status"></p>'+
    row(btn('close',null,t('Cancel','取消')),'<button type="button" class="mint" id="insertPlayTake">'+
      t('Add track','加入新轨')+'</button>'));
  const field=$('#playTakeBar'),add=$('#insertPlayTake'),extent=$('#playTakeExtent');
  field.oninput=()=>{
    const extra=Math.max(0,field.valueAsNumber-1+Math.ceil(span/4)-original.bars);
    add.disabled=!field.validity.valid;
    extent.textContent=add.disabled?t('Choose a bar from 1 to ','请选择小节 1–')+upper:
      extra?t('Extra bars · ','将增加小节 · ')+extra:t('Project length stays the same.','工程长度不变。');
  };
  field.oninput();
  add.onclick=async()=>{
    if(!current())return toast(stale);
    if(add.disabled||!field.reportValidity())return;
    const bar=field.valueAsNumber-1;
    let result;
    try{result=placePlayTake(original,take,bar);}catch(e){return toast(explain(e));}
    const prior=focused();
    const focus={sel:result.tracks.length-1,bar,rewind:true,center:true,octave:octaveFor(track.voice)};
    if(lib.db){
      const block=e=>e.preventDefault();
      const controls=$$('input, button',modal);
      controls.forEach(el=>el.disabled=true);
      modal.addEventListener('cancel',block);
      try{await lib.write(result);}
      catch(e){
        return toast(e.message==='conflict'
          ?t('Another tab saved this project. Reopen it before adding your take.','其他页面已保存此工程，请重新打开后再加入演奏片段。')
          :t('Could not save. Your project and file are unchanged.','保存失败，工程和文件均未更改。'));
      }finally{
        modal.removeEventListener('cancel',block);
        controls.forEach(el=>el.disabled=false);
      }
      history.push(prior);
      install({...prior,score:result,...focus},{persisted:true});
    }else if(!change(result,focus))return;
    modal.close();
    toast(t('Play take added. Undo removes this track.','已加入 Play 演奏片段，可一步撤销。'));
  };
}
async function readFile(file){
  if(!file)return;
  try{
    if(/\.strudel$/i.test(file.name)){
      if(file.size>MAX_BYTES)throw {code:'size'};
      const source=await file.text();loadScore({...fromPattern(source),source});
    }else if(/\.midi?$/i.test(file.name)){
      loadScore(await decodeScore(file));
    }else{
      if(file.size>MAX_BYTES)throw {code:'size'};
      const original=state.score,takeFile=/\.bunla-take\.json$/i.test(file.name);
      if(takeFile&&file.size>1048576)throw new RangeError('playTakeSize');
      const source=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      const take=readPlayTake(source,takeFile);
      if(take)offerPlayTake(take,original);
      else loadScore(fromJSON(source,{includeNativeID:true}));
    }
  }catch(e){
    const message=e.message==='playTakeSize'?t('Choose a Play take up to 1 MiB.','请选择不超过 1 MiB 的 Play 演奏片段。'):explain(e);
    dialog(t('Could not open this file','无法打开文件'),para(message)+para(t('Your project is unchanged.','当前工程未更改。')));
  }
}
function canonShelf(){
  const editions={
    twin:['guitar',t('Twin Echoes','双弦回声'),t('Rock','摇滚')],
    jiangyue:['guzheng',t('Jiangyue','江月'),t('Chinese orchestra','国风交响')],
    classical:['violin',t('Three Violins','三把小提琴'),t('Classical','古典')]
  };
  return '<h3>'+t('Canon in D · Full scores','D 大调卡农 · 完整工程')+'</h3><div class="canon-shelf">'+
    library.map(({id,bars,count})=>{
      const [voice,title,genre]=editions[id];
      return '<button data-act="lesson:'+id+'" style="--tone:'+color[voice]+'">'+icon(voice,24)+
        '<span><strong>'+title+'</strong><small>'+genre+'</small></span><span>'+count+t(' tracks',' 轨')+
        '<small>'+bars+t(' bars',' 小节')+'</small></span></button>';
    }).join('')+'</div>';
}
function projects(){
  dialog(t('Projects','工程'),row(
    btn('import','folder',t('Open file','打开文件'),undefined,'mint'),
    btn('lesson:blank','plus',t('New project','新建工程')),
    btn('keep','save',t('Save a version','保存版本')),
    btn('versions','copy',t('My versions','我的版本')))+
    para(t('Open a Bunla Play take to add a track. Also supports Web and Bunla v3/v4 JSON, MIDI and .strudel files up to 8 MB.',
      '打开 Bunla Play 演奏片段可添加新轨。也支持网页版和 Bunla v3/v4 JSON、MIDI 和部分 .strudel 文件，最大 8 MB。'))+
    canonShelf()+'<h3>'+t('Short studies','小练习')+'</h3>'+row(
      btn('lesson:duet','piano',t('Your turn','轮到你了')),
      btn('lesson:canon','guzheng',t('Canon · Eight bars','卡农 · 八小节')),
      btn('lesson:parallel','blueprint',t('Parallel Canon in D','D 大调卡农 · 并联效果')),
      btn('lesson:scenes','guitar',t('Canon in D · Four guitar sounds','D 大调卡农 · 四种吉他音色')),
      btn('lesson:rock','guitar',t('After school','放学后')))+
    para(t('Versions live in this browser. Export Web JSON for a backup before clearing site data.','版本保存在此浏览器中。清理站点数据前，请导出网页版 JSON 备份。')));
}
function addTrack(){
  if(state.score.tracks.length>=MAX_TRACKS)return toast(explain('tracks'));
  const search=t('Find an instrument','搜索乐器');
  const library=groups().map(group=>
    '<section><h3>'+group.label+'</h3><div class="family-grid">'+group.keys.map(v=>
      '<div class="voice-card" data-instrument="'+v+'" style="--tone:'+color[v]+'">'+
      btn('new:'+v,v,label(v),t('Add ','添加')+label(v))+
      btn('sample:'+v,'play','',t('Hear ','试听')+label(v))+'</div>').join('')+'</div></section>').join('');
  dialog(t('Choose an instrument','选择乐器'),
    '<input id="find-voice" type="search" placeholder="'+search+'" aria-label="'+search+'" autocomplete="off">'+
    '<div class="instrument-list">'+library+'<p hidden role="status">'+t('No matching instruments','没有符合条件的乐器')+'</p></div>');
  const input=$('#find-voice');
  if(matchMedia('(pointer:fine)').matches)input.focus();
  input.onkeydown=event=>{
    if(event.key!=='Enter' || event.isComposing)return;
    const matches=$$('.voice-card:not([hidden])',modal);
    if(matches.length===1){
      event.preventDefault();event.stopPropagation();
      $('button',matches[0]).click();
    }
  };
  input.oninput=event=>{
    const query=event.target.value.trim().toLowerCase(),list=$('.instrument-list');
    for(const group of $$('section',list)){
      const name=$('h3',group).textContent;
      for(const card of $$('.voice-card',group)){
        const v=card.dataset.instrument;
        card.hidden=![v,name,...instruments[v].slice(4,6)].some(s=>s.toLowerCase().includes(query));
      }
      group.hidden=!$('.voice-card:not([hidden])',group);
    }
    $('p',list).hidden=!!$('section:not([hidden])',list);
    list.scrollTop=0;
  };
}
const nameField=(title,text)=>'<label class="field">'+title+'<input id="name" maxlength="128" value="'+esc(text)+'"></label>';
function trackSettings(i){
  const track=state.score.tracks[i];
  dialog(trackName(track),nameField(t('Track name','音轨名称'),track.name)+
    row(btn('automate:'+i,'mixer',t('Automation','自动化')),btn('fx:'+i,'blueprint',t('Effects blueprint','效果器蓝图')),btn('rename:'+i,'check',t('Rename','重命名'),undefined,'mint'),btn('duplicate:'+i,'copy',t('Duplicate','复制音轨')),
      btn('clear:'+i,'grid',t('Clear notes','清空音符')),btn('remove:'+i,'trash',t('Delete track','删除音轨'),undefined,'danger',state.score.tracks.length===1?'disabled':'')));
}
function setTempo(score,value){
  const bpm=clamp(Math.round(value),40,220);
  if(score.bpm===bpm)return;
  for(const field of ['tempoMap','tempoEnds']){
    if(score[field])score[field]=score[field].map(x=>clamp(x*bpm/score.bpm,40,220));
  }
  score.bpm=bpm;
  if(score.tempoMap)score.tempoMap[0]=bpm;
}
function resizeBars(bars){
  if(!Number.isInteger(bars)||bars<1||bars>64)return toast(explain('bars'));
  modal.close();
  const resize=()=>edit((track,next)=>{
    resizeTempo(next,bars);
    trimScenes(next,bars*4);
    for(const tr of next.tracks){
      trimCurves(tr,bars*4);
      tr.notes=tr.notes.filter(n=>n.start+1/3840<=bars*4);
      for(const n of tr.notes)n.duration=Math.min(n.duration,bars*4-n.start);
    }
  },{center:true});
  if(state.score.rooms?.at(-1)?.beat>=bars*4 || state.score.tracks.some(t=>
      t.rigCues?.at(-1)?.beat>=bars*4 || t.notes.some(n=>n.start+n.duration>bars*4)||
      Object.values(t.curves??{}).some(points=>points.at(-1)?.beat>bars*4)))
    yes(t('Trim the ending?','截短结尾？'),para(t('Notes, automation and scenes past the last bar will be trimmed. You can undo this edit.','超出最后一小节的音符、自动化曲线和场景会被截短或移除。可撤销。')),t('Trim','截短'),resize);
  else resize();
}
async function analyze(){
  if(exporting)return toast(t('A mix is already rendering','已有混音正在渲染'));
  if(state.recording||preview)stop();
  const score=state.score;
  exporting=true;
  try{
    await analyzeMix({audio,score,dialog,modal,apply:master=>{
      if(score!==state.score)return toast(t('The mix changed. Measure again.','混音已更改，请重新测量。'));
      change({...score,master});
    }});
  }finally{exporting=false;}
}
const hostedTools=/^https?:$/.test(location.protocol)&&!globalThis.BUNLA_ASSETS&&!globalThis.bunlaPlatform;
const suite=hostedTools&&window.top===window?suiteHub({
  workspace,toast,
  canLeave(){
    if(state.recording)toast(t('Stop recording before switching workspaces.','请先停止录音，再切换工作区。'));
    else if(rollDrag||exporting)toast(t('Finish the edit or export before switching workspaces.','请先完成编辑或导出，再切换工作区。'));
    else return true;
    return false;
  },
  pause(){stop();midi.close();audio.releaseKeys();},
  mix(){if(state.tab!=='mix')tab('mix');}
}):null;
let reviewSession
function inspectReview(){
  if(state.recording || preview || exporting) return toast(t('Finish recording or preview first.', '请先完成录音或试听。'))
  const source = state.score
  if(reviewSession?.score !== source) reviewSession = {score:source, items:[]}
  const active = reviewSession
  const list = active.items.map(({beat,side,author,text}, i) => {
    const where = beat == null ? t('Outside score','超出工程') : t('Bar ','第 ')+(Math.floor(beat/4)+1)+t(' · Beat ',' 小节 · 第 ')+(1 + Math.floor(beat%4))+t('',' 拍')
    const caption = [side, author, where, text].filter(Boolean).join(' · ')
    return row(btn('review-go:'+i, 'pin', caption, caption, '', beat==null?'disabled':''))
  }).join('')
  dialog(t('Bunla Review · Notes','Bunla Review · 试听批注'),
    para(t('Choose notes bound to this exact project in Review. Jump to the original mix position.','选择 Review 导出并关联到本版工程的批注。点按跳至原混音位置。')) +
    row(btn('review-open','book',t('Open notes','选择批注文件'))) +
    '<input type="file" id="reviewFile" accept=".json,.bunlareview" hidden><p id="reviewInfo" role="status"></p>' +
    '<div style="overflow-wrap:anywhere">'+list+'</div>')
  const field = $('#reviewFile')
  field.onchange = async () => {
    const file = field.files[0]
    if(!file) return
    field.value = ''
    field.disabled = true
    try{
      const items = await reviewLocations(file,source)
      if(!field.isConnected || !modal.open || state.score!==source || state.recording) return
      active.items = items
      inspectReview()
    }catch{
      if(field.isConnected) $('#reviewInfo').textContent=t('Check this project revision and comment file. Previous notes kept.', '请核对工程版本与批注文件。原批注仍保留。')
    }finally{field.disabled=false}
  }
}


function companionTools(){
  if(!hostedTools)return '';
  return '<h3>'+t('Open in a new tab','在新标签页中打开')+'</h3>'+row(
    btn('set','book',t('Bunla Set · Create a rehearsal pack','Bunla Set · 制作排练包')),
    btn('review','book',t('Bunla Review · Notes','Bunla Review · 试听批注')),
    btn('sketch','wave',t('Bunla Sketch · Choose a clip','Bunla Sketch · 挑选片段')))+
    para(t('Set uses only the title, tempo, bar count, sections and track names. In Sketch, choose a recording from your device.',
      'Set 仅读取曲名、速度、小节数、段落和轨道名。在 Sketch 中可从本机选择录音。'));
}
function setSource(score){
  const {title,bpm,bars,tracks,barMarks=[]}=score;
  let timed=false;
  try{timed=clockFor(score,1).tempo===null;}catch{} // Unsupported clocks still allow a handout.
  const sections=barMarks.filter(mark=>mark.label.trim()).map(({bar,label})=>({name:label.trim(),bar:bar+1}));
  return {type:'bunla-set-source',title,bpm,bars,roles:tracks.map(trackName),sections,timed};
}
let pendingSet=null;
function cancelSetTransfer(){
  if(!pendingSet)return;
  clearTimeout(pendingSet.timeout);
  window.removeEventListener('message',pendingSet.ready);
  pendingSet=null;
}
function openCompanion(id){
  if(!hostedTools||state.recording||!modal.open)return;
  cancelSetTransfer();
  let child;
  try{child=window.open(id==='set'?'./set.html#studio':'./sketch.html','_blank');}catch{}
  modal.close();
  if(!child||child.closed)return toast(t('Allow pop-ups for this site, then try again from Export.','请允许本站打开弹出窗口，再从“导出”重试。'));
  if(id==='sketch'){child.opener=null;return;}

  // Only the tab opened by this click can request the current song, once.
  const ready=event=>{
    if(event.origin!==location.origin||event.source!==child||event.data?.type!=='bunla-set-ready')return;
    cancelSetTransfer();
    if(!child.closed&&!state.recording)child.postMessage(setSource(state.score),location.origin);
  };
  pendingSet={ready,timeout:setTimeout(cancelSetTransfer,30000)};
  window.addEventListener('message',ready);
}
function outputs(){
  dialog(t('Export a copy','导出副本'),row(
    btn('out:wav','wave',t('Stereo WAV','立体声 WAV'),undefined,'mint',exporting?'disabled':''),
    btn('out:web','save',t('Web JSON','网页版 JSON')),
    btn('out:native','piano',state.score.tracks.some(track=>track.board)?'Bunla v4 JSON':'Bunla v3 JSON'),
    state.take?btn('out:take','record',t('Last take · v3','本次演奏 · v3')):'',
    btn('out:midi','notes','MIDI'),
    btn('out:pattern','code',t('Strudel score','Strudel 乐谱')),
    btn('out:part','code',t('Strudel · Selected track','Strudel · 当前轨')),
    btn('out:source','pencil',t('Pattern draft','脚本草稿')))+
    para(t('Web JSON preserves your mix and notes. WAV follows Mute and Solo. MIDI contains all tracks. Save the Pattern draft separately.','网页版 JSON 保留混音和音符。WAV 遵循静音与独奏设置，MIDI 包含所有轨道。脚本草稿请单独保存。'))+
    companionTools());
}
function download(title,data,type,ext){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));
  a.download=title.replace(/[\\/:*?"<>|\x00-\x1F]/g,'-').slice(0,70)+ext;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
function reviewPattern(part){
  const {score,sel}=state;
  const name=part?trackName(tr()):score.title;
  let copy;
  try{copy=preparePattern(score,part?sel:null);}
  catch(error){
    const shorter=!part&&score.tracks.length>1&&tr().notes.length>0;
    dialog(t('Strudel export','导出 Strudel'),para(explain(error))+row(
      shorter?btn('out:part','code',t('Try only ','仅导出 ')+trackName(tr()),undefined,'mint'):'',
      btn('out:web','save',t('Web JSON','网页版 JSON')),btn('out:source','pencil',t('Pattern draft','脚本草稿'))));
    return;
  }
  const bpm=n=>Number(n.toFixed(2));
  const speed=(copy.low!==copy.high?bpm(copy.low)+'–'+bpm(copy.high)+' → ':'')+bpm(copy.bpm)+' BPM';
  const sounds=copy.changes.map(({track,voice})=>trackName(track)+' → '+label(voice));
  const detail=para(name+' · '+copy.count+t(' notes',' 个音符')+' · '+score.bars+t(' bars',' 小节'))+
    para(speed+t(' throughout','，全曲固定速度'))+
    (sounds.length?para(t('Instrument changes','替换音色'))+'<ul>'+sounds.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>':warningsHTML(copy.warnings))+
    para(t('The file keeps written notes and velocities. Effects, mix, automation, bends and playback delays stay in Web JSON. Your Pattern draft is unchanged.',
      '保留谱面音符和力度。效果器、混音、自动化、弯音和演奏延迟请另存为网页版 JSON。脚本草稿会保持原样。'));
  yes(part?t('Strudel · Selected track','Strudel · 当前轨'):t('Strudel score','Strudel 乐谱'),detail,
    t('Download','下载'),()=>download(part?(sel+1)+' - '+name:name,copy.source,'text/plain','.strudel'));
}
async function exportAs(kind){
  const s=state.score, types=[], title=s.title, json='application/json';
  modal.close();
  try{
    if(kind==='take'&&state.take){
      const part=state.take,track=part.tracks[0],data=toNative(part,types);
      const detail=trackName(track)+' · '+track.notes.length+t(' notes',' 个音符');
      yes(t('Last take','本次演奏'),para(detail)+para(t(
        'Only the notes you played, including the first rest. In Studio, use Project → Insert part from JSON to play them at your project tempo.',
        '只保存刚才弹奏的音符和开头的休止。到 Studio 的「工程 → 从 JSON 插入声部」，就能按工程速度演奏。'))+
        warningsHTML(types),t('Download','下载'),()=>download(part.title,JSON.stringify(data),json,'.take.json'));
      return;
    }
    if(kind==='pattern'||kind==='part')return reviewPattern(kind==='part');
    if(kind==='wav'){
      if(exporting)return;
      exporting=true;toast(t('Mixing stereo audio…','正在渲染立体声…'));
      try {
        const blob=await audio.wav(s);
        download(title,blob,'audio/wav','.wav');
        toast(t('Stereo mix ready · 48 kHz','立体声已生成 · 48 kHz'));
      }finally{exporting=false;}
      return;
    }
    const data=kind==='midi'?[toMidi(s),'audio/midi','.mid']:
      kind==='web'?[JSON.stringify(webDocument(s)),json,'.web.json']:
      kind==='native'?[JSON.stringify(toNative(s,types)),json,'.json']:
      [state.code,'text/plain','.draft.strudel'];
    const run=()=>download(title,...data);
    if(types.length)yes(t('About this copy','关于这份副本'),warningsHTML(types),t('Download','下载'),run);
    else run();
  }catch(e){dialog(t('Could not export','无法导出'),para(explain(e))+para(t('Try Web JSON to preserve your edit.','可导出网页版 JSON 来保留编辑。')));}
}
function offlineGuide(){
  const portable=!!globalThis.BUNLA_ASSETS;
  const text=portable?t('This portable copy includes its own instruments and engine. Keep the HTML file and export your projects separately.','此便携版已内置音色和引擎。请保存好 HTML 文件，另行导出你的工程。'):
    t('Wait for “Offline ready” before disconnecting. Bookmark this address. You can also install from the browser menu or use Share → Add to Home Screen on iPad and iPhone.','联网时等到显示“已可离线”，将此页加入书签。也可通过浏览器菜单安装，iPad 和 iPhone 可点分享 → 添加到主屏幕。');
  const actions=portable||state.offline==='onlineOnly'?'':'<section id="updates">'+
    '<p id="build" role="status"></p><div id="new-build" hidden>'+
    para(t('Update this tab to use the new version. Saved music and your Pattern draft stay here. Undo history resets. Other tabs stay open.','更新将重新加载当前页面。已保存的工程和脚本草稿会保留，撤销记录会清空。其他页面不受影响。'))+
    row(btn('update','loop',t('Update now','立即更新'),undefined,'mint'),btn('close',null,t('Later','稍后')))+'</div></section>';
  dialog(offlineText(state.offline),actions+para(text)+para(t('Songs stay in this browser. Clearing site data or using private browsing can remove them. Keep a Web JSON backup.','曲目存在当前浏览器中。清理站点数据或退出隐私浏览可能丢失工程。请保留网页版 JSON 备份。'))+
    (actions?row(btn('retry','loop',t('Check for updates','检查更新')),btn('install','download',t('Install','安装'))):''));
  if(!portable&&location.protocol==='https:'){
    modal.insertAdjacentHTML('beforeend',para(t('Taking Studio to a different computer? Download a copy while online.',
      '带去另一台电脑？联网时可下载一份离线版。'))+
      '<div class="choices"><a download href="../downloads/Bunla-Studio-Web.html">'+t('Portable HTML','单文件 HTML')+
      '</a><a download href="../downloads/Bunla-Studio-Web.zip">'+t('Local server ZIP','本地服务器 ZIP')+'</a></div>');
  }
  modal.dataset.offline='true';
  showRelease();
}
function showRelease(){
  if(!modal.open||!modal.dataset.offline)return;
  $('#modal-title').textContent=offlineText(state.offline);
  if(!$('#updates'))return;
  const {version,pageVersion,result}=releaseInfo,update=state.offline==='update';
  const short=v=>v.slice(0,8);
  const id=version?t('Build ','版本 ')+short(pageVersion||version)+(update?' → '+short(version):''):'';
  const summary=state.offline==='error'?t('Reconnect and check again.','联网后请重新检查。'):
    ({checking:t('Checking for updates…','正在检查更新…'),offline:t('Offline','当前离线'),
      failed:t('Could not check or install the update. Try again later.','检查或安装更新失败，请稍后重试。'),
      current:update?t('Update ready','更新已就绪'):t('Up to date','已是最新版本')})[result];
  $('#build').textContent=[id,summary].filter(Boolean).join(' · ');
  $('#new-build').hidden=!update;
}
function busy(){
  return !!liveScore||state.playing||state.recording||activeKeys.size||exporting||rollDrag||lib.pending||state.save==='saving';
}
async function updateNow(){
  if(state.offline!=='update')return;
  if(busy())return toast(t('Finish playback, recording and saving first.','请先结束播放或录制，并等待保存完成。'));
  try{
    if(draftUnsaved||!['done','ready'].includes(state.save)||
      (localStorage.getItem('bunla.pattern')??PATTERNS.melody)!==state.code)throw Error('draft');
    const saved=await lib.run('readonly',store=>store.get('draft'));
    if((saved?.id??null)!==lib.revision)throw Error('conflict');
  }catch{
    return toast(t('This tab has unsaved or conflicting work. Export Web JSON and your Pattern draft before reloading.','当前页面有未保存的内容或版本冲突。请先导出网页版 JSON 和脚本草稿，再手动刷新。'));
  }
  if(!busy()&&modal.open&&modal.dataset.offline&&state.offline==='update')location.reload();
}
function checkPattern(){
  const output=$('#code-message');if(!output)return;
  try{
    const notes=parsePattern(state.code,state.score.bars);
    output.textContent=trackName(tr())+' · '+notes.length+t(' notes · Preview before replacing',' 个音符 · 替换前请试听');
    output.classList.remove('warn');return notes;
  }catch(e){output.classList.add('warn');output.textContent=explain(e);}
}
function pattern(previewOnly){
  const notes=checkPattern();if(!notes)return;
  const track=structuredClone(tr());track.notes=notes;
  const voice=patternVoice(state.code,state.score.bars);
  if(voice)changeVoice(track,voice);
  if(previewOnly)return previewTrack(track);
  stop();
  if(edit(row=>Object.assign(row,track),{rewind:true,bar:0,center:true}))toast(t('Track replaced · Undo to restore','音轨已替换 · 可撤销'));
}
function previewTrack(track,barStart=null){
  // Keep the full time axis so the first sample uses the correct room,
  // pedal routing and automation, even if the previous scene is bars away.
  const notes=barStart==null?track.notes:track.notes.filter(n=>n.start>=barStart&&n.start<barStart+4);
  const isolated={...track,mute:false,solo:false,sidechain:undefined,notes};
  return start({small:{...state.score,tracks:[isolated]},barStart});
}
function barNotes(){
  const head=state.bar*4;
  return tr().notes.filter(n=>n.start>=head&&n.start<head+4).map(n=>({...n,start:n.start-head,duration:Math.min(n.duration,head+4-n.start)}));
}
function noteEdit(fn){
  const note=tr().notes[state.note];
  if(!note)return;
  const next={...note};fn(next);
  next.duration=Math.min(next.duration,state.score.bars*4-next.start);
  if(edit(track=>{track.notes[state.note]=next;})){
    state.note=tr().notes.findIndex(n=>n.pitch===next.pitch&&n.start===next.start);
    renderEditor();hear(next.pitch,next.velocity);
  }
}


async function action(act){
  const [id,arg]=act.split(':'),i=Number(arg);
  if(id==='first-song')return firstSong.action(arg);
  if(id==='instrument-board')return openInstrumentBoard();
  if(!['play','stop','oct-up','oct-down','stage-zoom'].includes(id))globalThis.BunlaBoardEditor.cancel();
  if(['projects','title','export','add','track','bars','help','code-help'].includes(id))stop();
  switch(id){
    case 'automate':modal.close();desk.automate(i);break;
    case 'fx':modal.close();desk.fx(arg===undefined?state.sel:i);break;
    case 'stage-zoom':zoomStage();break;
    case 'midi':
      if(!navigator.requestMIDIAccess)return toast(t('Web MIDI unavailable. Open the HTTPS site in Chrome or Edge.','无法使用网页 MIDI，请用 Chrome 或 Edge 打开 HTTPS 官网。'));
      try{await midi.toggle();if(state.midi===null)toast(t('MIDI disconnected','MIDI 已断开'));}
      catch{toast(t('MIDI access was not granted. Check browser permissions.','没有 MIDI 访问权限，请检查浏览器设置。'));}
      break;
    case 'close':modal.close();break;
    case 'ok':modal.close();pending?.();pending=null;break;
    case 'projects':projects();break;
    case 'live-score':return openLiveScore();
    case 'import':modal.close();$('#file').click();break;
    case 'export':outputs();break;
    case 'review':return inspectReview();
    case 'review-open':$('#reviewFile')?.click();break;
    case 'review-go':{
      const item=reviewSession?.items[i];
      if(!state.recording&&!preview&&state.score===reviewSession?.score&&item?.beat!=null){
        modal.close();stop();seek(item.beat);
      }
      break;
    }
    case 'set':case 'sketch':return openCompanion(id);
    case 'out':return exportAs(arg);
    case 'listen':{
      if(exporting)return;
      exporting=true;
      const host=$('[data-act="listen"]');host.disabled=true;
      try{
        const blob=await audio.wav(state.score);
        if(!host.isConnected||!modal.open)return;
        const player=document.createElement('audio');
        player.controls=true;player.src=URL.createObjectURL(blob);player.style.width='100%';
        modal.addEventListener('close',()=>{player.pause();URL.revokeObjectURL(player.src);},{once:true});
        dialog(state.score.title,'');modal.append(player);
      }finally{exporting=false;host.disabled=false;}
      break;
    }
    case 'keep':
      await lib.keep(state.score);modal.close();toast(t('Version saved locally','版本已保存在本机'));break;
    case 'versions':
      versions=await lib.versions();
      dialog(t('My versions','我的版本'),versions.length?row(...versions.map(({date,score},i)=>
        btn('restore:'+i,'folder',score.title+' · '+new Date(date).toLocaleString(lang)))):para(t('Choose Save a version to keep a copy here.','选择“保存版本”可在此保留副本。')));
      break;
    case 'restore':loadScore(versions[i]);break;
    case 'reply':loadScore({score:demo('duet'),reply:true},'notes');break;
    case 'practice':{
      stop();
      const before=state.score;
      rehearse(arg,{audio,dialog,modal,async accept(score,index,events,startBeat){
        if(state.score!==before){
          toast(t('The project changed. Reopen the exercise.','工程已更改，请重新打开练习。'));
          return false;
        }
        const focus={sel:index,bar:startBeat/4,octave:Math.floor(events[0].pitch/12),reply:false};
        let result,take;
        try{
          result=validate(score);
          take=takeScore(result,index,events,startBeat);
        }catch(e){toast(explain(e));return false;}
        // Repeating the same answer is a navigation change, not another edit.
        if(JSON.stringify(result)===JSON.stringify(before)){
          Object.assign(state,focus,{beat:startBeat,note:-1});
          renderTracks(true);
        }else{
          const prior=focused();
          const preserve=state.save==='ready'?null:before;
          try{
            await lib.write(result,{preserve});
          }catch(e){
            toast(e.message==='conflict'
              ?t('Another tab changed the project. Your answer is still here.','其他页面已修改工程。你的演奏仍保留在这里。')
              :t('Could not save a copy. Free some space and try again.','无法保存副本。请腾出存储空间后重试。'));
            return false;
          }
          history.push(prior);
          install({...prior,score:result,...focus,rewind:true,center:true},{persisted:true});
        }
        firstSong.close();
        state.replyHint=false;
        state.clipboard=null;
        state.take=take;
        tab('notes');
        return true;
      }});
      break;
    }
    case 'hear-duet':return preview?stop():start({small:state.score,barStart:0,endBeat:8});
    case 'reply-hint':state.replyHint=!state.replyHint;renderEditor(true);updateClock();break;
    case 'lesson':loadScore({score:demo(arg)},arg==='duet'?'notes':['rock','parallel','scenes'].includes(arg)?'mix':'keys');break;
    case 'title':
      dialog(t('Rename project','重命名工程'),nameField(t('Project name','工程名称'),state.score.title)+row(btn('rename','check',t('Save','保存'),undefined,'mint')));break;
    case 'rename':{
      const name=$('#name').value.trim();if(!name)return toast(explain('title'));
      if(edit((_,s)=>{if(arg===undefined)s.title=name;else s.tracks[i].name=name;}))modal.close();
      break;
    }
    case 'bars':dialog(t('Song length','乐曲长度'),'<label class="field">'+t('Bars (1–64)','小节数（1–64）')+
      '<input id="size" type="number" min="1" max="64" value="'+state.score.bars+'"></label>'+row(btn('resize','check',t('Apply','应用'),undefined,'mint')));break;
    case 'resize':return resizeBars(Number($('#size').value));
    case 'track':trackSettings(i);break;
    case 'add':addTrack();break;
    case 'sample':{
      const [,lo,hi]=instruments[arg];
      return audio.audition(arg,arg==='drums'?38:clamp(62,lo,hi),94,{volume:.65,reverb:.13}).catch(failure);
    }
    case 'new':
      modal.close();if(!['stage','mix'].includes(state.tab))state.tab='keys';
      edit((_,s)=>s.tracks.push(makeTrack(arg)),{sel:state.score.tracks.length,center:true,octave:octaveFor(arg)});break;
    case 'duplicate':
      if(state.score.tracks.length>=MAX_TRACKS)return toast(explain('tracks'));
      modal.close();edit((_,s)=>duplicateTrack(s,i),{sel:i+1,center:true});break;
    case 'remove':case 'clear':
      modal.close();edit((_,s)=>{if(id==='clear')s.tracks[i].notes=[];else removeTrack(s,i);},
        {sel:state.sel-(id==='remove'&&state.sel>i?1:0),center:true});break;
    case 'language':$('#toast').hidden=true;releaseLive();setLanguage(lang==='en'?'zh':'en');render(true,true);break;
    case 'offline':
      if(state.recording)return toast(t('Stop recording before opening updates.','请先停止录制，再查看更新。'));
      offlineGuide();break;
    case 'retry':return checkUpdates();
    case 'update':return updateNow();
    case 'install':{
      const result=await installOffline();
      if(result==='manual')dialog(t('Install from your browser','从浏览器安装'),para(t('Look for Install app or Add to Home Screen in the browser menu. Once the indicator says Offline ready, a bookmark also works.','请在浏览器菜单中选择安装应用或添加到主屏幕。显示“已可离线”后，也可以通过书签进入。')));
      else modal.close();break;
    }
    case 'help':dialog(t('At the keyboard','键盘操作'),para(t('Space starts or stops playback. Home returns to the beginning. A S D F play white keys. W E play the black keys above.','空格开始或停止，Home 回到开头。A S D F 弹白键，W E 弹上方黑键。'))+
      para(t('Open Stage to play the instrument. Expand it for more room. Connect MIDI only when needed. Tap 1/16 to keep the timing of each key, string or MIDI note as played. Press Stop to finish, then open Notes to edit.','打开乐器页，通过右侧按钮放大演奏区。需要时连接 MIDI。点 1/16 可切换到自由节奏，保留扫弦、MIDI 或按键的原始时间。点停止完成，在音符页编辑。'))+
      para(t('MIDI keyboard · In Chrome or Edge on the HTTPS site, choose Stage → MIDI and allow access. Play with velocity and the sustain pedal. Leaving Stage disconnects MIDI.','MIDI 键盘 · 用 Chrome 或 Edge 打开 HTTPS 官网，在「乐器 → MIDI」允许访问。支持力度和延音踏板，离开乐器页会断开。'))+
      para(t('M mutes a track. S plays it solo. Use ⌘/Ctrl Z to undo and Shift ⌘/Ctrl Z to redo.','M 静音，S 独奏。⌘/Ctrl Z 撤销，Shift ⌘/Ctrl Z 重做。'))+row(btn('offline','cloud',t('Offline use','离线使用'))));break;
    case 'code-help':dialog(t('Strudel patterns','Strudel 节奏脚本'),para(t('One cycle fills a bar. ~ rests, [a4 b4] shares a beat, [c4,e4,g4] makes a chord.','每个周期占一小节。~ 表示休止，[a4 b4] 平分一拍，[c4,e4,g4] 为和弦。'))+
      '<pre>'+esc(PATTERNS.melody+'\n'+PATTERNS.drums)+'</pre>'+para(t('Preview uses the current track sound or drums. Apply replaces its notes. To open a multi-part score, use Project → Open file. Only the supported pattern subset runs.','试听使用当前音色或鼓组。替换会改写本轨音符。多声部请使用工程 → 打开文件。仅支持部分语法。')));break;
    case 'undo':case 'redo':step(id==='redo');break;
    case 'rewind':seek(0);break;
    case 'play':return togglePlayback();
    case 'record':return state.recording?stop():start({record:true});
    case 'timing':
      if(state.recording)return;
      state.asPlayed=!state.asPlayed;
      $('[data-act="timing"]').outerHTML=timingButton(state);
      $('[data-act="timing"]')?.focus({preventScroll:true});
      toast(state.asPlayed?t('Record timing as played','按实际演奏时间录入'):t('Snap recording to sixteenths','按十六分音符对齐录入'));
      break;
    case 'loop':state.loop=!state.loop;audio.loop(state.loop&&!preview&&!state.recording);drawStatus();break;
    case 'metro':state.metro=!state.metro;audio.metronome(state.metro&&!preview);drawStatus();break;
    case 'slower':case 'faster':if(!state.recording)edit((_,s)=>setTempo(s,s.bpm+(id==='slower'?-1:1)));break;
    case 'select':selected(i);break;
    case 'bar':seek(i*4);break;
    case 'mute':case 'solo':edit((_,s)=>s.tracks[i][id]=!s.tracks[i][id]);break;
    case 'tab':tab(arg);break;
    case 'oct-up':case 'oct-down':state.octave=clamp(state.octave+(id==='oct-up'?1:-1),1,8);renderEditor();break;
    case 'delete':if(state.note>=0)edit(track=>track.notes.splice(state.note,1));break;
    case 'copy':state.clipboard=barNotes();renderEditor();toast(t('Bar copied','小节已复制'));break;
    case 'paste':if(state.clipboard)edit(track=>{
      track.notes=track.notes.filter(n=>Math.floor(n.start/4)!==state.bar);
      for(const note of state.clipboard)track.notes.push({...note,start:note.start+state.bar*4});
    });break;
    case 'audition':return preview?stop():previewTrack(tr(),state.bar*4);
    case 'preview':case 'apply':return id==='preview'&&preview?stop():pattern(id==='preview');
  }
}
function request(act){
  action(act).catch(e=>{
    if(['keep','versions'].includes(act))dialog(t('Device storage unavailable','本机存储不可用'),para(t('Export Web JSON to keep a copy.','请导出网页版 JSON 保留副本。')));
    else toast(explain(e));
  });
}
const ratio=(element,x)=>{
  const rect=element.getBoundingClientRect();return clamp((x-rect.left)/rect.width,0,.999999);
};
const at=(cell,x)=>state.bar*4+Math.floor(16*ratio(cell,x))/4;
let priorHit=null;
function selectNote(i){
  const n=tr().notes[i];if(!n)return;
  state.note=i;state.velocity=n.velocity;
  if([.25,.5,1,2,4].includes(n.duration))state.length=n.duration;
  renderEditor();updateClock();hear(n.pitch,n.velocity);
}
document.addEventListener('click',e=>{
  const action=e.target.closest('[data-act]');
  if(action)return request(action.dataset.act);
  const key=e.target.closest('[data-key]');
  if(key){if(e.detail===0){keyDown('accessible',+key.dataset.key);keyUp('accessible');}return;}
  const lane=e.target.closest('[data-lane-btn]');
  if(lane){
    const i=+lane.dataset.laneBtn,bar=e.detail?Math.floor(state.score.bars*ratio(lane,e.clientX)):state.bar;
    const time=performance.now();
    selected(i);seek(bar*4);
    if(priorHit?.i===i&&priorHit.bar===bar&&time-priorHit.time<410)tab('notes');
    priorHit={i,bar,time};return;
  }
  const note=e.target.closest('[data-note]');
  if(note)return selectNote(+note.dataset.note);
  const cell=e.target.closest('.slots');
  if(cell){
    const start=at(cell,e.clientX),pitch=Number(cell.dataset.pitch);
    if(edit(track=>track.notes.push({pitch,start,velocity:state.velocity,duration:Math.min(state.length,state.score.bars*4-start)})))
      selectNote(tr().notes.findIndex(n=>n.start===start&&n.pitch===pitch));
  }
});
document.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  const key=e.target.closest('[data-key]');
  if(key){
    e.preventDefault();key.setPointerCapture(e.pointerId);keyDown('p'+e.pointerId,+key.dataset.key,1,undefined,e.timeStamp);
  }
  const note=e.target.closest('[data-note]');
  if(note&&!rollDrag){
    note.setPointerCapture(e.pointerId);
    rollDrag={el:note,id:e.pointerId,index:+note.dataset.note,x:e.clientX,y:e.clientY};
  }
});
document.addEventListener('pointermove',e=>{
  const d=rollDrag;if(!d||d.id!==e.pointerId)return;
  const x=e.clientX-d.x,y=e.clientY-d.y;
  if(Math.abs(x)+Math.abs(y)>5)d.moved=true;
  if(d.moved){
    d.el.style.pointerEvents='none';d.el.style.transform='translate('+x+'px,'+y+'px)';d.el.style.zIndex=3;
  }
});
function release(e){
  keyUp('p'+e.pointerId,e.timeStamp);
  const d=rollDrag;if(!d||d.id!==e.pointerId)return;
  rollDrag=null;if(!d.moved)return;
  const dest=document.elementFromPoint(e.clientX,e.clientY)?.closest('.slots');
  if(e.type==='pointercancel'||!dest||!d.el.isConnected){renderEditor();return;}
  const n=tr().notes[d.index],steps=Math.round(16*(e.clientX-d.x)/dest.clientWidth);
  state.note=d.index;
  noteEdit(v=>{v.pitch=+dest.dataset.pitch;v.start=clamp(n.start+steps/4,state.bar*4,state.bar*4+3.75);});
}
window.addEventListener('pointerup',release);
window.addEventListener('pointercancel',release);
window.addEventListener('blur',releaseLive);
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseLive();});
function isExample(){return !state.code.trim()||Object.values(PATTERNS).includes(state.code);}
function setCode(text){
  state.code=text;
  try{localStorage.setItem('bunla.pattern',text);draftUnsaved=false;}
  catch{draftUnsaved=true;toast(t('Draft not saved. Export the pattern before closing.','草稿未保存，请在关闭前导出脚本。'));}
  if($('#high')){$('#high').innerHTML=highlight(text);checkPattern();}
}
document.addEventListener('input',({target:el})=>{
  if(el.closest('#fx-layer,.mix-desk #editor,#studio-tempo'))return;
  if(el.id==='pattern')return setCode(el.value);
  if(el.type!=='range')return;
  if(el.id==='stage-strength')state.strength=el.valueAsNumber;
  el.style.setProperty('--pct',100*(el.valueAsNumber-Number(el.min))/(Number(el.max)-Number(el.min))+'%');
  const out=el.parentElement.querySelector('output');if(out)out.textContent=el.value;
  if(el.dataset.mix&&state.playing&&!preview){
    cancelAnimationFrame(mixFrame);
    mixFrame=requestAnimationFrame(()=>{
      if(!el.isConnected||!state.playing||preview)return;
      const i=Number(el.dataset.index);
      audio.fader(i,{...state.score.tracks[i],[el.dataset.mix]:el.valueAsNumber/100});
    });
  }
});
document.addEventListener('scroll',({target})=>{
  if(target.id==='pattern')$('#high')?.scrollTo(target.scrollLeft,target.scrollTop);
},true);
document.addEventListener('change',({target:el})=>{
  if(el.closest('#fx-layer,.mix-desk #editor'))return;
  if(el.dataset.mix){
    const field=el.dataset.mix,i=Number(el.dataset.index);
    edit((_,s)=>s.tracks[i][field]=el.valueAsNumber/100);
    $('[data-index="'+i+'"][data-mix="'+field+'"]',el.classList.contains('track-volume')?$('#arrange'):$('#editor'))?.focus({preventScroll:true});
    return;
  }
  switch(el.id){
    case 'file':readFile(el.files[0]);el.value='';break;
    case 'stage-track':selected(Number(el.value));break;
    case 'voice':edit(track=>changeVoice(track,el.value),{octave:octaveFor(el.value)});break;
    case 'bpm':if(el.value)edit((_,s)=>setTempo(s,el.valueAsNumber));el.value=state.score.bpm;break;
    case 'velocity':state.velocity=el.valueAsNumber;noteEdit(n=>n.velocity=state.velocity);break;
    case 'duration':state.length=+el.value;noteEdit(n=>n.duration=state.length);break;
    case 'preset':if(el.value){
      const text=PATTERNS[el.value];el.value='';
      const replace=()=>{$('#pattern').value=text;setCode(text);};
      if(isExample())replace();
      else yes(t('Replace the draft?','替换草稿？'),para(t('Export your draft first if you want to keep it. Your score will stay as it is.','请先导出想要保留的草稿。乐谱不会改变。')),t('Replace','替换'),replace);
    }break;
  }
});
let keyboardFocus=false;
document.addEventListener('pointerdown',()=>keyboardFocus=false);
document.addEventListener('keydown',e=>{
  if(liveScore||e.target.id==='bunla-live-score'||suite?.ownsKeys(e))return;
  if(e.key==='Tab')keyboardFocus=true;
  if(e.isComposing||e.defaultPrevented||desk.key(e))return;
  if(modal.open){
    if(e.key==='Enter'&&e.target.tagName==='INPUT')modal.querySelector('.mint')?.click();
    return;
  }
  if(e.target.matches('textarea,input:not([type=range]),select')){
    if(e.key==='Enter'&&e.target.id==='bpm')e.target.blur();
    return;
  }
  const mod=e.metaKey||e.ctrlKey,letter=e.key.toLowerCase();
  const pitch=keyShortcut(e,state);
  if(mod&&(letter==='z'||letter==='y')){e.preventDefault();step(e.shiftKey||letter==='y');}
  else if(e.code==='Space'&&e.target.matches('button:focus-visible')&&keyboardFocus)return;
  else if(e.code==='Space'){e.preventDefault();if(!e.repeat)request('play');}
  else if(e.key==='Escape'){if(state.tab==='mix'&&desk.isWide()&&!state.playing)desk.expand();else if(state.tab==='stage'&&state.wide&&!state.playing)zoomStage();else stop();}
  else if(e.key==='Home'){e.preventDefault();seek(0);}
  else if(state.tab==='notes'&&['Delete','Backspace'].includes(e.key)){e.preventDefault();request('delete');}
  else if(pitch!==undefined&&!e.repeat){e.preventDefault();keyDown('k'+e.code,pitch,1,undefined,e.timeStamp);}
});
window.addEventListener('keyup',e=>keyUp('k'+e.code,e.timeStamp));
window.addEventListener('pagehide',()=>{cancelSetTransfer();midi.close();if(state.playing)stop();else releaseLive();});
window.addEventListener('beforeunload',e=>{
  if(lib.pending||state.recording||draftUnsaved||['conflict','failed'].includes(state.save)&&history.undo.length){
    e.preventDefault();e.returnValue=true;
  }
});
for(const width of [570,960])matchMedia('(min-width:'+width+'px)').addEventListener('change',()=>{
  if(state.tab==='keys'&&$('#editor'))renderEditor();
});
// A single interaction reserves this tab for the musician, even after an
// autosave. Keep the undo stack, focus and any unfinished gestures intact.
for(const type of ['pointerdown','keydown','input','click','drop']){
  document.addEventListener(type,()=>{interacted=true;},{once:true,capture:true});
}
function observe(){
  checkUpdates=startOffline((s,details={})=>{
    state.offline=s;releaseInfo=details;
    drawStatus();showRelease();
  },()=>!interacted&&!busy()&&!saveNo&&!draftUnsaved&&state.save!=='failed'&&
    !document.querySelector('dialog[open],input:focus,textarea:focus,select:focus'));
}
async function boot(){
  try{state.code=localStorage.getItem('bunla.pattern')??state.code;}catch{}
  try{
    const draft=await lib.open();
    if(draft){state.score=validate(draft);state.save='done';}
  }catch{state.save='failed';}
  const params=new URLSearchParams(location.search);
  const scenes=params.get('scenes')==='1';
  const pick=params.get('canon');
  const requested=library.some(item=>item.id===pick)?pick:pick==='study'?'canon':null;
  if(requested){
    if(state.save==='ready')state.score=demo(requested);
    // Preserve an untouched score on reload. Existing drafts still require
    // confirmation, and subsequent reloads should never repeat that prompt.
    else consumeInvitation();
  }
  if(params.get('mix')==='1'||params.get('fx')==='1'||scenes){
    if(!requested&&(scenes||params.get('fx')==='1')&&state.save==='ready')state.score=demo(scenes?'scenes':'parallel');
    state.tab='mix';
    state.sel=Math.max(0,state.score.tracks.findIndex(track=>track.voice==='guitar'));
    state.octave=octaveFor(tr().voice);
  }else if(params.get('stage')==='1'){
    if(!requested&&state.save==='ready')state.score=demo('jiangyue');
    state.tab='stage';state.wide=shortScreen.matches;
    state.sel=Math.max(0,state.score.tracks.findIndex(track=>track.voice==='guzheng'));
    state.octave=octaveFor(tr().voice);
  }
  render(true,true);observe();prepareAudio();
  let duet;
  try{duet=sessionStorage.getItem('bunla.web.handoff');}catch{}
  try{
    if(duet){loadScore(fromJSON(duet));sessionStorage.removeItem('bunla.web.handoff');}
    else if(requested&&state.save!=='ready')loadScore({score:demo(requested)},state.tab);
    else if(params.get('fx')==='1')desk.fx(state.sel);
    else if(!requested&&!scenes&&state.tab!=='stage'&&location.hash.startsWith('#practice=')){
      const code=location.hash.slice(10,91);
      try{window.history.replaceState(null,'',location.pathname+location.search);}catch{}
      openLiveScore(code);
    }
  }catch{}
}
boot();

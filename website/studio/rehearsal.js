// A rehearsal owns the existing audio transport only while its dialog is open.
// The project, playback cursor, undo stack and local draft stay intact until Keep.
import {t,icon,noteName,$,$$} from './ui.js';
import {midiInput} from './stage-midi.js';
import {study,arrangementFor,newAnswer} from './lessons.js';

const shortcuts='ASDFGH';
function button(id,label,style='soft'){
  return '<button data-study="'+id+'" class="'+style+'">'+label+'</button>';
}
function lessonBody({id,keys}){
  const title={
    duet:t('Four beats','四拍接龙'),classical:t('Three Violins','三把小提琴'),
    twin:t('Twin Echoes · Bar 13','双弦回声 · 第 13 小节'),jiangyue:t('Jiangyue · Bar 5','江月 · 第 5 小节')
  }[id];
  const task={
    duet:t('Listen to the piano. Answer on the guzheng for four beats. One note is enough.','先听钢琴，再用古筝回应四拍。只弹一个音也可以。'),
    classical:t('Listen for the same tune in bars 3, 5 and 7. Take the third entrance. Start with F♯5.','同一段旋律在第 3、5、7 小节进入。第三次由你来弹，试试从 F♯5 开始。'),
    twin:t('Compare the rhythm guitars. Which sound fills more space in your headphones?','对比两把节奏吉他，哪一种听起来更宽广？'),
    jiangyue:t('Follow the erhu melody. What changes when the pipa drops out?','跟着二胡的旋律听。少了琵琶，声音有什么变化？')
  }[id];
  const actions=keys?button('listen',t('Listen','先听'),'mint')+button('turn',t('My turn','轮到我了'))+button('midi','MIDI'):
    id==='twin'?button('both',t('Both','两把吉他'),'mint')+button('left',t('Left','只留左边'))+button('right',t('Right','只留右边')):
    button('both',t('With pipa','有琵琶'),'mint')+button('omit',t('Without pipa','无琵琶'));
  const play=keys?`
    <div class="phrase-keys">${keys.map((pitch,i)=>'<button data-tone="'+pitch+'">'+noteName(pitch)+'<kbd>'+shortcuts[i]+'</kbd></button>').join('')}</div>
    <div class="study-compare" hidden>
      <div class="study-buttons">${button('original',t('A · Original','A · 原曲'))}${button('take',t('B · Mine','B · 我的'))}${button('keep',t('Keep a copy','保留副本'),'gold')}</div>
      <small>${t('Keep opens Notes. Find your previous draft in My versions.','保留后打开音符页，原有草稿可在「我的版本」中找回。')}</small>
    </div>`:'';
  return [title,`<section id="practice">
    <p>${task}</p>
    <div class="study-buttons">${actions}<button data-study="stop" disabled aria-label="${t('Stop','停止')}">${icon('stop')}</button></div>
    <div class="study-cue"><strong role="status"></strong><span aria-hidden="true"></span></div>
    ${play}<small class="study-feedback" role="status"></small>
  </section>`];
}

export function rehearse(id,{audio,modal,dialog,accept}){
  const lesson=study(id),{score,index,start,end,keys}=lesson;
  dialog(...lessonBody(lesson));
  const panel=$('#practice',modal),cue=$('.study-cue strong',panel),counter=$('.study-cue span',panel);
  const control=key=>$('[data-study="'+key+'"]',panel);
  const feedback=$('.study-feedback',panel),tone=pitch=>$('[data-tone="'+pitch+'"]',panel);
  const handlers=new AbortController(),options={signal:handlers.signal};
  let saving=false;
  modal.addEventListener('cancel',event=>{if(saving)event.preventDefault();},options);
  const held=new Map(),track=score.tracks[index];
  let mode='',beat=0,capture=null,take=[],run=0,lastCue=-1;
  const midi=midiInput({down,up,drums:()=>false,dialog:modal,update:count=>{
    if(!keys)return;
    control('midi').setAttribute('aria-pressed',String(count!==null));
    feedback.textContent=count===null?'':count?t('MIDI inputs · ','MIDI 输入 · ')+count:t('Connect a keyboard.','请连接键盘。');
  }});
  const error=()=>{feedback.textContent=t('Check your audio output and try again.','请检查音频输出后再试。');};

  function down(key,pitch,velocity=92){
    if(!track||held.has(key)||!modal.open||!panel.isConnected)return;
    held.set(key,pitch);
    tone(pitch)?.classList.add('pressed');
    if(capture?.down(key,pitch,velocity,beat)===false)
      feedback.textContent=t('This answer holds 128 notes. Stop to compare it.','本次回应已录满 128 个音符，按停止后可以对比。');
    audio.keyDown(key,track.voice,pitch,velocity,track,score,index,beat).catch(error);
  }
  function up(key){
    if(!held.has(key))return;
    const pitch=held.get(key);
    held.delete(key);
    audio.keyUp(key);
    capture?.up(key,beat);
    if(![...held.values()].includes(pitch))tone(pitch)?.classList.remove('pressed');
  }
  function release(){
    midi.reset();
    for(const key of held.keys())up(key);
  }
  function tick(position){
    beat=position;
    if(capture&&beat>=end)return stop();
    const whole=Math.min(end-1,Math.floor(beat));
    if(whole===lastCue)return;
    lastCue=whole;
    // Follow the entrance being demonstrated, never the countermelodies.
    if(keys){
      const part=id==='duet'?Math.floor(whole/4):Math.floor(whole/8)-1;
      const pitch=score.tracks[part]?.notes.find(note=>note.start===whole)?.pitch;
      for(const pad of $$('[data-tone]',panel))
        pad.classList.toggle('cue',mode!=='take'&&+pad.dataset.tone===pitch);
    }
    counter.textContent=t('Bar ','第 ')+(Math.floor(whole/4)+1)+t(' · ',' 小节 · ')+(whole%4+1)+'/4';
    let message;
    if(mode==='turn'&&beat>=start)message=t('Play now','现在弹');
    else if(mode==='turn'&&beat>=start-4)message=t('Get ready','准备');
    else if(id==='classical'&&beat<start)message=beat<8?t('Bass','低音'):beat<16?t('Violin I','第一小提琴'):t('Violin II','第二小提琴');
    else if(id==='duet'&&beat<start)message=t('Piano','钢琴');
    else if(mode==='listen')message=id==='duet'?t('Guzheng','古筝'):t('Violin III','第三小提琴');
    else message=control(mode).textContent;
    if(message!==cue.textContent)cue.textContent=message;
    panel.classList.toggle('answering',mode==='turn'&&beat>=start);
  }
  function stop(){
    run++;
    release();
    audio.stop();
    if(mode)control(mode).setAttribute('aria-pressed','false');
    if(capture){
      const notes=capture.finish(beat);
      if(notes.length)take=notes;
      else feedback.textContent=t('Try a note when you see “Play now”.','看到“现在弹”时，试着弹一个音。');
      capture=null;
    }
    mode='';
    lastCue=-1;
    for(const pad of $$('.cue',panel))pad.classList.remove('cue');
    panel.classList.remove('answering');
    control('stop').disabled=true;
    counter.textContent='';
    if(keys){
      $('.study-compare',panel).hidden=!take.length;
      cue.textContent=take.length?t('Compare your answer','对比你的演奏'):t('Try the keys','试试琴键');
    }else cue.textContent=t('Choose a version','选择一个版本');
  }
  async function play(next){
    if(next===mode)return stop();
    const compare=['original','take'];
    const swap=compare.includes(mode)&&compare.includes(next)&&beat<end;
    if(swap){
      control(mode).setAttribute('aria-pressed','false');
      mode=next;
      lastCue=-1;
      control(mode).setAttribute('aria-pressed','true');
      audio.update(arrangementFor(lesson,mode,take));
      tick(beat);
      return;
    }
    stop();
    feedback.textContent='';
    mode=next;
    if(mode==='turn')capture=newAnswer(lesson);
    control('stop').disabled=false;
    control(mode).setAttribute('aria-pressed','true');
    const from=mode==='listen'?0:mode==='turn'?Math.max(0,start-16):start;
    tick(from);
    const current=run;
    audio.metronome(false);
    try{
      await audio.play(arrangementFor(lesson,mode,take),from,false,
        position=>{if(run===current)tick(position);},()=>{if(run===current)stop();},end);
    }catch{if(run===current){stop();error();}}
  }
  panel.addEventListener('click',async event=>{
    if(saving)return;
    const pad=event.target.closest('[data-tone]');
    if(pad&&event.detail===0){down('tap',+pad.dataset.tone);up('tap');}
    const action=event.target.closest('[data-study]')?.dataset.study;
    if(!action)return;
    if(action==='stop')return stop();
    if(action==='midi'){
      if(!navigator.requestMIDIAccess){feedback.textContent=t('Use Chrome or Edge on HTTPS for MIDI.','请用 Chrome 或 Edge 打开 HTTPS 网页使用 MIDI。');return;}
      try{await midi.toggle();}catch{feedback.textContent=t('Allow MIDI access or play the keys here.','请允许 MIDI 访问或使用屏幕琴键。');}
      return;
    }
    if(action==='keep'){
      stop();
      const result=arrangementFor(lesson,'take',take);
      result.title+=t(' · My answer',' · 我的回应');
      if(!take.length)return;
      saving=true;
      const close=modal.querySelector('[data-act="close"]');
      close.disabled=true;
      panel.inert=true;
      try{
        if(await accept(result,index,take,start))modal.close();
      }finally{
        panel.inert=false;
        close.disabled=false;
        saving=false;
      }
      return;
    }
    await play(action);
  });
  panel.addEventListener('pointerdown',event=>{
    const pad=event.target.closest('[data-tone]');
    if(!pad||event.button!==0)return;
    event.preventDefault();pad.setPointerCapture(event.pointerId);
    down('tap'+event.pointerId,+pad.dataset.tone);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])
    panel.addEventListener(type,event=>up('tap'+event.pointerId));
  modal.addEventListener('keydown',event=>{
    if(!keys||event.isComposing||event.ctrlKey||event.metaKey||event.altKey)return;
    const pitch=keys[shortcuts.indexOf(event.key.toUpperCase())];
    if(pitch!==undefined&&!event.repeat){event.preventDefault();down(event.code,pitch);}
  },options);
  window.addEventListener('keyup',event=>up(event.code),options);
  window.addEventListener('blur',release,options);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();},options);
  modal.addEventListener('close',()=>{handlers.abort();stop();midi.close();},{once:true});
  stop();
}

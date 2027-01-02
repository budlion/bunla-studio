// SPDX-License-Identifier: Apache-2.0
import {$,btn,t} from './ui.js';

const tutorialID='82668036-AC22-4E4D-9807-0D1300612D1A';
const marker='bunla.studio.firstSong.seen';
const stores=['localStorage','sessionStorage'];

// Presentation belongs to this open copy, never to the score or its undo entries.
export function firstSongGuide({state,history,seek}){
  let card,observer,undoBoundary,redoBoundary,step,seen=false;
  const targetBar=()=>[3,7][step];
  const canJump=()=>!state.playing&&!state.recording&&targetBar()<=state.score.bars;
  function remembered(){
    if(seen)return true;
    for(const store of stores){
      try{if(window[store].getItem(marker)==='1')return true;}catch{}
    }
    return false;
  }
  function stopWatching(){
    observer?.disconnect();
    observer=null;
    document.removeEventListener('visibilitychange',watch);
  }
  function watch(){
    observer?.disconnect();
    if(!document.hidden)observer.observe(card);
  }
  function shown(entries){
    if(document.hidden||!entries.some(e=>e.target===card&&e.intersectionRatio>0))return;
    stopWatching();
    seen=true; // Keep the in-memory flag even in a storage-disabled tab.
    for(const store of stores){
      try{window[store].setItem(marker,'1');break;}catch{}
    }
  }
  function close(){
    if(!card)return;
    stopWatching();
    const focused=card.contains(document.activeElement);
    card.remove();
    card=undoBoundary=redoBoundary=null;
    if(focused)$('#tabs [aria-current]')?.focus({preventScroll:true});
  }
  function sync(){
    if(!card)return;
    const jump=$('[data-act="first-song:bar"]',card);
    if(jump)jump.disabled=!canJump();
  }
  function mount(){
    if(!card)return;
    const title=t('My first song','我的第一首歌');
    const bar=targetBar();
    const text=[
      t('Ask a question with a few notes. Tap the grid in Notes or record on Stage.',
        '在「音符」里点格子，或在「乐器」里录几个音，像在提问。'),
      t('Answer with the same rhythm. Try changing just the last note.',
        '用同样的节奏回答，试着只换最后一个音。'),
      t('Play both phrases. Pick an ending, then save via Export → Web JSON.',
        '播放这两句，选个喜欢的结尾。点「导出 → 网页版 JSON」保存。')
    ][step];
    const last=step===2;
    card.innerHTML='<h2 id="first-song-title">'+title+' <small>'+(step+1)+'/3</small></h2>'+
      (last?'':btn('first-song:bar',null,t('Bar '+bar,'第 '+bar+' 小节'),t('Go to bar '+bar,'跳至第 '+bar+' 小节'),'soft','id="first-song-bar"'))+
      '<p id="first-song-tip">'+text+'</p>'+
      btn('first-song:next',null,last?t('Done','完成'):t('Next','下一步'),undefined,'mint')+
      btn('first-song:close','close','',t('Close tips','关闭提示'));
    card.setAttribute('aria-describedby',last?'first-song-tip':'first-song-bar first-song-tip');
    if(!card.isConnected)$('#arrange').before(card);
    sync();
  }
  function open(id){
    close();
    if(typeof id!=='string'||id.toUpperCase()!==tutorialID||remembered())return;
    // Opening an identical score can retain both sides of the history.
    undoBoundary=history.undo.at(-1);
    redoBoundary=history.redo.at(-1);
    step=0;
    card=document.createElement('aside');
    card.id='first-song';
    card.tabIndex=-1;
    card.setAttribute('aria-labelledby','first-song-title');
    card.onkeydown=e=>{
      if(e.isComposing)return;
      if(e.key==='Escape'){e.preventDefault();close();}
      if(e.code==='Space'&&e.target.matches('button'))e.stopPropagation();
    };
    mount();
    card.focus();
    observer=new IntersectionObserver(shown);
    document.addEventListener('visibilitychange',watch);
    watch();
  }
  function action(id){
    if(!card)return;
    if(id==='close'||(id==='next'&&step===2))close();
    else if(id==='next'){step++;mount();card.focus();}
    else if(id==='bar'&&canJump())seek((targetBar()-1)*4);
  }
  function leaving(item){
    if(item===undoBoundary||item===redoBoundary)close();
  }
  return {open,close,mount,sync,action,leaving};
}

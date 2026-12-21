// Piano, electric piano, celesta, pipe organ and harpsichord share the
// geometry of a manual. Each manual and pointer has independent note-offs.
export function mount({host,voice,lo,hi,octave,t,noteName,down,up,hit}){
  const names={piano:'Grand',epiano:'Electric',celesta:'Celesta',organ:'Pipe organ',harpsichord:'Harpsichord'};
  const captures=new Set(),held=new Map(),deferred=new Map();
  let doubled=voice==='organ'||voice==='harpsichord',pedal=false,pressed=new Set(),layout=0;
  const id=n=>'manual:'+n;
  const keyboard=host.ownerDocument.createElement('div');
  keyboard.className='cabinet case-'+voice;
  const sustain=t('Sustain','延音'),duo=t('Two rows','双层');
  const pipes=voice==='organ'?Array.from({length:35},(_,i)=>'<b style="height:'+(97-47*Math.abs(Math.sin(i*.275)))+'%"></b>').join(''):'';
  keyboard.innerHTML='<div class="key-case-top">'+
    '<button type="button" class="duo" aria-pressed="'+doubled+'">'+duo+'</button>'+
    '<div aria-hidden="true" class="makers-mark">'+(pipes||'<i></i>BUNLA <em>'+names[voice]+'</em><i></i>')+'</div>'+
    '<button type="button" class="pedal" aria-pressed="false">'+sustain+'</button></div>'+
    '<div class="manuals"></div>';
  host.append(keyboard);
  const rows=keyboard.querySelector('.manuals');
  const controller=new AbortController(), opts={signal:controller.signal};
  const black=p=>[1,3,6,8,10].includes(p%12);
  function manual(first,count,row){
    const keys=[];
    let white=0;
    for(let pitch=first;pitch<=hi&&white<count;pitch++){
      if(pitch<lo||(!white&&black(pitch)))continue;
      const sharp=black(pitch),left=sharp?white-.305:white++;
      const note=noteName(pitch);
      keys.push('<button type="button" class="lever '+(sharp?'ebony':'ivory')+'" style="--slot:'+left+'" data-pitch="'+pitch+
        '" aria-label="'+note+'"><span>'+(pitch%12===0?note:'')+'</span></button>');
    }
    return '<div class="manual" data-row="'+row+'" style="--white:'+white+'">'+keys.join('')+'</div>';
  }
  function sync(pitches){
    pressed=pitches;
    for(const el of rows.querySelectorAll('.lever'))el.classList.toggle('held',pitches.has(+el.dataset.pitch));
  }
  function allOff(){
    for(const id of captures)if(rows.hasPointerCapture(id))rows.releasePointerCapture(id);
    captures.clear();
    for(const {token} of held.values())up(token);
    held.clear();
    for(const token of deferred.values())up(token);
    deferred.clear();
  }
  function draw(){
    const count=host.clientWidth<490?8:host.clientWidth<800?15:host.clientWidth<1290?22:29;
    if(layout===count)return;
    allOff();layout=count;
    const offset=12*Math.round((count-1)/7);
    const root=Math.max(lo,Math.min(octave*12,hi-offset));
    const low=Math.max(lo,root-offset);
    const high=low===root?Math.min(hi-12,root+offset):root;
    rows.innerHTML=doubled?manual(high,count,1)+manual(low,count,2):manual(root,count,1);
    sync(pressed);
  }
  function release(pointer){
    const key=held.get(pointer);
    if(!key)return;
    held.delete(pointer);
    if(pedal){
      if(deferred.has(key.pitch))up(deferred.get(key.pitch));
      deferred.set(key.pitch,key.token);
    }else up(key.token);
  }
  let serial=0;
  function strike(e,lever){
    const old=held.get(e.pointerId);
    if(!lever){release(e.pointerId);return;}
    const pitch=+lever.dataset.pitch,row=lever.parentElement;
    if(old?.lever===lever)return;
    const box=row.getBoundingClientRect();
    const depth=Math.max(0,Math.min(1,(e.clientY-box.top)/box.height));
    const scale=voice==='organ'?1:.57+.66*depth+(e.pointerType==='pen'?e.pressure*.32:0);
    release(e.pointerId);
    if(old&&old.row===row&&depth>.64){
      const step=Math.sign(pitch-old.pitch);
      for(let n=old.pitch+step;step&&n!==pitch;n+=step)if(!black(n))hit(n,scale*.84,116);
    }
    if(deferred.has(pitch)){up(deferred.get(pitch));deferred.delete(pitch);}
    const token=id(++serial);
    held.set(e.pointerId,{pitch,lever,row,token});
    down(token,pitch,scale);
  }
  rows.addEventListener('pointerdown',e=>{
    const lever=e.target.closest('.lever');
    if(!lever||e.button!==0)return;
    e.preventDefault();rows.setPointerCapture(e.pointerId);captures.add(e.pointerId);strike(e,lever);
  },opts);
  rows.addEventListener('pointermove',e=>{
    if(!rows.hasPointerCapture(e.pointerId))return;
    const el=host.ownerDocument.elementFromPoint(e.clientX,e.clientY)?.closest('.lever');
    strike(e,el&&rows.contains(el)?el:null);
  },opts);
  for(const event of ['lostpointercapture','pointercancel','pointerup']){
    rows.addEventListener(event,e=>{captures.delete(e.pointerId);release(e.pointerId);},opts);
  }
  rows.addEventListener('click',e=>{
    const lever=e.target.closest('.lever');
    if(e.detail===0&&lever)hit(+lever.dataset.pitch,1,380);
  },opts);
  keyboard.querySelector('.duo').addEventListener('click',e=>{
    doubled=!doubled;e.currentTarget.setAttribute('aria-pressed',String(doubled));layout=0;draw();
  },opts);
  keyboard.querySelector('.pedal').addEventListener('click',e=>{
    pedal=!pedal;e.currentTarget.setAttribute('aria-pressed',String(pedal));
    if(!pedal){for(const token of deferred.values())up(token);deferred.clear();}
  },opts);
  window.addEventListener('blur',allOff,opts);
  const observer=new ResizeObserver(draw);observer.observe(host);draw();
  return {sync,reset:allOff,hint:voice==='organ'?
    t('Try a chord above and hold a bass note below.','上层弹和弦，下层按住低音。'):
    t('Slide across the keys. Play closer to the front for a stronger attack.','横滑琴键试试刮奏。靠近琴键前端，声音更有力。'),
    destroy(){controller.abort();observer.disconnect();allOff();keyboard.remove();}};
}

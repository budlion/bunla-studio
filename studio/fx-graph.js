// SPDX-License-Identifier: Apache-2.0
import {FX_CATALOG,FX_KINDS,FX_SOURCES,MAX_PEDALS,POSITION_LIMIT,RIG_PRESETS,
  addPedal,blankRig,movePedal,normalizeRig,patchRig,removePedal,rigEdges,rigPreset} from './fx-rig.js';

const sizes=id=>id==='in'||id==='out'?[116,94]:[210,164];
const clamp=(value,lo,hi)=>Math.min(hi,Math.max(lo,value));
const transform=(p,z,x,y)=>({x:p.x*z+x,y:p.y*z+y});
const signed=dB=>(dB>0?'+':'')+dB.toFixed(1)+' dB';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=rig=>['in',...rig.pedals.map(p=>p.id),'out'];
const paths={
  scenes:'M3 19h18M5 16V4h7l-2 3 2 3H5m10 6V7h6l-2 3 2 3h-6',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  back:'M10 5l-7 7 7 7M4 12h17',undo:'M9 5l-6 6 6 6M4 11h10a6 6 0 0 1 6 6v2',
  redo:'M15 5l6 6-6 6M20 11H10a6 6 0 0 0-6 6v2',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'M5 5l14 14M19 5 5 19',
  phrase:'M9 17V5l11-2v12M9 17a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0M20 15a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0',
  play:'M6 4v16l14-8z',power:'M12 2v9M7 5a9 9 0 1 0 10 0',
  input:'M3 12h10m-4-4 4 4-4 4m3-12h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6',
  output:'M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  fit:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M9 9h6v6H9z',
  serial:'M1 12h3m5 0h6m5 0h3M4 7h5v10H4zM15 7h5v10h-5z',
  parallel:'M2 12h3c4 0 1-7 5-7h5c4 0 1 7 5 7h2M5 12c4 0 1 7 5 7h5c4 0 1-7 5-7',
  cable:'M8 4H5a2 2 0 0 0 0 4h12a4 4 0 0 1 0 8h-7m-3-2v4m-5-2h4M8 2v4m1-2h4',
  cut:'M9 8l12 12M9 16 21 4M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  arrow:'M4 12h16m-6-6 6 6-6 6',before:'M15 5l-7 7 7 7',after:'M9 5l7 7-7 7',
  reset:'M4 4v6h6M5 9a8 8 0 1 1 0 6',
  settings:'M5 3v5m0 4v9m7-18v11m0 4v3m7-18v5m0 4v9M3 10h4m3 6h4m3-6h4',
  graph:'M5 10V7a2 2 0 0 1 2-2h8m4 5v3a2 2 0 0 1-2 2H9m-4-5a4 4 0 1 0 0 8 4 4 0 1 0 0-8m14-8a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
  move:'M3 12h18m-3-3 3 3-3 3M6 9l-3 3 3 3M12 3v18m-3-3 3 3 3-3M9 6l3-3 3 3'
};
function icon(key,size=18){
  return `<svg width="${size}" height="${size}" aria-hidden="true" viewBox="0 0 24 24" fill="${key==='play'?'currentColor':'none'}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9"><path d="${paths[key]}"/></svg>`;
}
function button(action,glyph,title,show=false,cls=''){
  return `<button type="button" data-fx="${action}" class="${cls}" title="${title}" aria-label="${title}">${glyph?icon(glyph):''}${show?`<span>${title}</span>`:''}</button>`;
}
function display(kind,i,v){
  if(kind==='gate')return i===0?Math.round(-72+54*v)+' dB':Math.floor(i===1?v*150:20+v*550)+' ms';
  if(kind==='compressor'&&i===1)return Math.floor(1+v*59)+' ms';
  if(kind==='compressor'&&i===2)return signed(v*15);
  if(kind==='eq')return signed((v-.5)*24);
  if(i===0){
    if(kind==='delay')return Math.round(40+v*860)+' ms';
    if(['wah','flanger','chorus'].includes(kind))return (.08+4*v*v).toFixed(2)+' Hz';
    if(kind==='tremolo')return (.5+11*v).toFixed(1)+' Hz';
  }
  return String(Math.round(v*100));
}

function frame(points,{w,h,vertical},rig){
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const [id,p] of Object.entries(points)){
    const [a,b]=sizes(id),width=vertical?b+16:a,height=vertical?a:b;
    left=Math.min(left,p.x-width/2);right=Math.max(right,p.x+width/2);
    top=Math.min(top,p.y-height/2);bottom=Math.max(bottom,p.y+height/2);
  }
  // Include the outside radius of the return loops and space for the camera controls.
  for(const {from,to} of rigEdges(rig)){
    const a=points[from],b=points[to];
    const x=a.x+sizes(from)[0]/2,other=b.x-sizes(to)[0]/2;
    if(other-x>=38)continue;
    right=Math.max(right,x+54);left=Math.min(left,other-54);
    if(Math.abs(b.y-a.y)<=172)bottom=Math.max(bottom,a.y+120,b.y+120);
  }
  const extra=vertical?0:h>370?36:12;
  const z=clamp(Math.min((w-54)/(right-left),(h-48-extra)/(bottom-top)),.001,1.35);
  return {x:w/2-(right+left)*z/2,y:(h-extra)/2-(top+bottom)*z/2,z};
}
function layout(rig,size){
  const ids=keys(rig);
  if(Object.keys(rig.positions).length){
    const points={...rig.positions};
    ids.forEach((id,i)=>{
      if(points[id])return;
      if(id==='in')points.in={x:0,y:0};
      else if(id==='out')points.out={x:Math.max(210,rig.pedals.length*245+160),y:0};
      else points[id]={x:205+245*(i-1),y:ids.length<5?0:i%2?-90:90};
    });
    return points;
  }
  if(ids.length===2)return {in:{x:-160,y:0},out:{x:160,y:0}};
  // Maximize visible dial size. Use the widest arrangement on ties.
  let best,scale=0;
  for(let columns=ids.length;columns>=1;columns--){
    const points={};
    for(let j=0;j<ids.length;j+=columns){
      const row=ids.slice(j,j+columns);
      let left=-(row.reduce((sum,id)=>sum+sizes(id)[0]+84,0)-84)/2;
      for(const id of row){
        const width=sizes(id)[0];
        points[id]={x:left+width/2,y:j/columns*236};
        left+=width+84;
      }
    }
    const view=frame(points,size,rig);
    if(view.z>scale){best=points;scale=view.z;}
  }
  return best;
}

// Backward wires loop around the cards. Wrapped serial rows share a gutter.
function pathFor(a,b){
  const start=`M${a.x},${a.y}`, end=`${b.x},${b.y}`;
  const dx=b.x-a.x,dy=b.y-a.y;
  if(dx>=38){
    const span=clamp(dx*.58,26,168);
    return `${start} C${a.x+span},${a.y} ${b.x-span},${b.y} ${end}`;
  }
  const y=Math.abs(dy)>172?(a.y+b.y)/2:Math.max(a.y,b.y)+114;
  return `${start} C${a.x+64},${a.y} ${a.x+64},${y} ${a.x},${y} H${b.x} C${b.x-64},${y} ${b.x-64},${b.y} ${end}`;
}
function audible(rig){
  const seen=new Set(['in']),wires=rigEdges(rig);
  for(let i=0;i<=rig.pedals.length;i++){
    for(const edge of wires)if(!edge.mute&&seen.has(edge.from))seen.add(edge.to);
    if(seen.has('out'))return true;
  }
  return false;
}

export function mountGraph({host,rig,voice,t,play,commit,preview,test,close,undo,redo,canUndo,canRedo,scenes,scenesOpen=false}){
  const root=document.createElement('section');
  root.className='fxg';
  const title=t('Effects blueprint','效果器蓝图');
  root.setAttribute('aria-label',title);
  const optionsMenu=(label,id,options)=>`<select data-fx-select="${id}" aria-label="${label}" title="${label}">${options.map(([key,text])=>`<option value="${key}">${text}</option>`).join('')}</select>`;
  const pedalName=kind=>t(...FX_CATALOG[kind].slice(0,2));
  const sourceNames=[t('Electric','电吉他'),t('Palm mute · model','闷音 · 模拟'),t('Steel · model','钢弦 · 模拟'),t('Nylon','古典吉他')];
  const sourceLabel=t('Guitar source','吉他音源');
  const presetLabel=t('Presets','预设');
  const gainLabel=t('Output','输出');
  const routeLabels={in:t('Input','输入'),out:gainLabel};
  const addLabel=t('Add pedal','添加效果器');
  const closeLabel=t('Close','关闭');
  const selectCable=t('Select a cable to adjust its level or cut it.','选择连线以调节音量或断开。');
  const instructions=t('Drag a title to move. Connect ports by tapping or dragging.','拖动标题移动节点，轻点或拖动端口接线。');
  const snapshotLabel=t('Compare two settings during this session','本次编辑中对比两套设置');
  const range=(key,label,min,max,step)=>`<label class="fxg-slider"><span>${label}</span><input type="range" data-fx-range="${key}" min="${min}" max="${max}" step="${step}" aria-label="${label}"><output></output></label>`;
  const groups=[
    [t('Dynamics & wah','动态与哇音'),FX_KINDS.slice(0,3)],
    [t('Drive & amp','失真与音箱'),FX_KINDS.slice(3,7)],
    [t('EQ & modulation','均衡与调制'),FX_KINDS.slice(7,11)],
    [t('Delay & space','延迟与空间'),FX_KINDS.slice(11)]
  ];
  root.innerHTML=`
    <header class="fxg-head">
      ${button('back','back',t('Back','返回'),true,'fxg-back')}
      <h2>${icon('graph',21)}<span>${title}</span></h2>
      <span class="fxg-count"></span>
      <i class="fxg-spacer"></i>
      ${play?button('transport','play',t('Play mix','播放混音'),true,'fxg-transport'):''}
      ${button('test','phrase',t('Test','试听'),true,'fxg-test')}
      ${button('bypass','power',t('Bypass','旁通'),true,'fxg-bypass')}
      <div class="fxg-history">${button('undo','undo',t('Undo','撤销'))}${button('redo','redo',t('Redo','重做'))}</div>
    </header>
    <div class="fxg-toolbar">
      ${button('add','plus',addLabel,true,'fxg-gold')}
      ${optionsMenu(presetLabel,'preset',[['',presetLabel],...Object.entries(RIG_PRESETS).map(([k,v])=>[k,t(...v)])])}
      ${scenes?button('scenes','scenes',scenes.caption,true,'fxg-scenes'):''}
      ${button('settings','settings',t('Settings','设置'),true,'fxg-settings')}
      <div class="fxg-extra">
        ${button('parallel','parallel',t('Parallel demo','并联示例'),true)}
        ${button('serial','serial',t('Serial','串联'),true)}
        ${button('tidy','grid',t('Auto layout','自动布局'),true)}
        ${voice==='guitar'?optionsMenu(sourceLabel,'source',FX_SOURCES.map((k,i)=>[k,sourceNames[i]])):''}
        <i class="fxg-spacer"></i>
        <div class="fxg-slots" role="group" aria-label="${snapshotLabel}" title="${snapshotLabel}">
          ${button('slot:0','','A',true)}${button('slot:1','','B',true)}
          ${button('copy','arrow',t('Copy A to B','复制 A 到 B'))}
        </div>
        ${range('level',gainLabel,0,1,.005)}
      </div>
    </div>
    <div class="fxg-deck">
      <div class="fxg-view" tabindex="0" role="group" aria-label="${title}" aria-description="${instructions}">
        <svg class="fxg-wires" xmlns="http://www.w3.org/2000/svg">
          <g></g>
        </svg>
        <div class="fxg-world"></div>
      </div>
      <div class="fxg-notice" aria-live="polite" hidden></div>
      <div class="fxg-intro">
        <span>${t('Start with a preset','选择预设开始试音')}</span>
        ${['crunch','parallel','nylon'].map(k=>button('preset:'+k,'',t(...RIG_PRESETS[k]),true)).join('')}
      </div>
      <select class="fxg-nav" data-fx-select="jump" aria-label="${t('Find a node or cable','定位节点或连线')}"></select>
      <div class="fxg-tools">
        ${button('out','minus',t('Zoom out','缩小'))}
        ${button('actual','',t('Actual size','实际大小'),false,'fxg-percent')}
        ${button('in','plus',t('Zoom in','放大'))}
        ${button('fit','fit',t('Fit all','显示全部'))}
      </div>
    </div>
    <div class="fxg-foot">
      <div class="fxg-current"></div>
      <div class="fxg-actions"></div>
    </div>
    <div class="fxg-curtain" hidden>
      <section class="fxg-catalog" role="group" aria-label="${addLabel}">
        <header><strong>${addLabel}</strong>${button('dismiss','close',closeLabel)}</header>
        <div class="fxg-groups">${groups.map(([name,items])=>`<div><b>${name}</b>${items.map(k=>`<button type="button" data-fx="add:${k}" style="--fx-accent:${FX_CATALOG[k][5]}"><i></i>${pedalName(k)}</button>`).join('')}</div>`).join('')}</div>
      </section>
    </div>`;
  const $=q=>root.querySelector(q), all=q=>[...root.querySelectorAll(q)], control=k=>$(`[data-fx="${k}"]`);
  const view=$('.fxg-view'),world=$('.fxg-world'),wires=$('.fxg-wires g'),curtain=$('.fxg-curtain');
  const jump=$('.fxg-nav'),notice=$('.fxg-notice'),current=$('.fxg-current'),actions=$('.fxg-actions');
  const abort=new AbortController();
  function showScenes(open){
    scenes.root.hidden=!open;
    control('scenes').setAttribute('aria-expanded',open);
  }
  if(scenes){
    const label=t('Rig scenes','轨道效果场景')+' · '+scenes.caption;
    control('scenes').setAttribute('aria-label',label);
    control('scenes').title=label;
    $('.fxg-toolbar').after(scenes.root);
    showScenes(scenesOpen);
  }
  const on=(el,event,callback,opts={})=>el.addEventListener(event,callback,{...opts,signal:abort.signal});
  let state=normalizeRig(rig??blankRig()),slot=0,selected='',wire=-1,pending=null;
  // Portrait uses vertical signal flow. Keep authored positions in native axes
  // and apply the same projection to cards, cables, hit tests and drags.
  let vertical=false;
  const project=p=>vertical?{x:p.y,y:p.x}:p;
  let points={},camera={x:0,y:0,z:1},size={w:1,h:1},manual=false;
  let gesture=null,liveEdit=null,previewFrame=0,noticeTimer=0,dead=false;
  const slots=[state,state],touches=new Map();
  const node=id=>world.querySelector(`[data-fx-node="${id}"]`);
  const number=i=>String(i+1).padStart(2,'0');
  function name(id){
    if(routeLabels[id])return routeLabels[id];
    const i=state.pedals.findIndex(p=>p.id===id);
    return i<0?'':number(i)+' · '+pedalName(state.pedals[i].kind);
  }
  function status(message){
    clearTimeout(noticeTimer);
    notice.hidden=!message;
    notice.textContent=message;
    if(message)noticeTimer=setTimeout(()=>{notice.hidden=true;},2600);
  }
  function history(){
    control('undo').disabled=canUndo?!canUndo():!undo;
    control('redo').disabled=canRedo?!canRedo():!redo;
  }
  function slider(input,value){
    input.value=value;
    const db=signed(input.dataset.fxRange==='level'?(value-.5)*24:value);
    input.setAttribute('aria-valuetext',db);
    input.nextElementSibling.textContent=db;
    input.style.setProperty('--pct',100*(value-Number(input.min))/(Number(input.max)-Number(input.min))+'%');
  }
  function toolbar(){
    history();
    const n=state.pedals.length;
    const label=node('out')?.querySelector('small');
    if(label)label.textContent=signed((state.output-.5)*24);
    $('.fxg-count').textContent=n+' / '+MAX_PEDALS;
    $('.fxg-intro').hidden=Boolean(n||manual||pending||wire!==-1||!audible(state));
    jump.hidden=!n&&!pending&&audible(state);
    control('add').disabled=n>=MAX_PEDALS;
    control('tidy').disabled=!Object.keys(state.positions).length;
    control('serial').disabled=!state.links;
    control('bypass').setAttribute('aria-pressed',state.bypass);
    root.classList.toggle('fxg-off',state.bypass);
    if(voice==='guitar')$('[data-fx-select=source]').value=state.source;
    slider($('[data-fx-range=level]'),state.output);
    for(const i of [0,1])control('slot:'+i).setAttribute('aria-pressed',slot===i);
    const copy=slot?t('Copy B to A','复制 B 到 A'):t('Copy A to B','复制 A 到 B');
    control('copy').setAttribute('aria-label',copy);
    control('copy').title=copy;
    control('copy').classList.toggle('fxg-reverse',!!slot);
    control('copy').disabled=same(slots[0],slots[1]);
  }

  function jack(id,side){
    const send=side==='send';
    const label=(send?t('Send from ','从此输出 · '):t('Receive at ','传入此处 · '))+name(id);
    return `<button type="button" data-port="${side}" aria-label="${label}" title="${label}" aria-pressed="false"></button>`;
  }
  function dial(p,i,label){
    return `<div class="fxg-knob" data-dial="${i}" role="slider" tabindex="0" aria-label="${name(p.id)} · ${label}" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100">
      <span>${label}</span><i><b></b></i><output></output></div>`;
  }
  function setDial(el,p,i){
    const v=p.values[i],text=display(p.kind,i,v);
    el.setAttribute('aria-valuenow',Math.round(1000*v)/10);
    el.setAttribute('aria-valuetext',text);
    el.querySelector('output').textContent=text;
    el.style.setProperty('--angle',270*v+'deg');
  }
  function cards(){
    const extra=id=>id==='out'?signed((state.output-.5)*24):voice==='guitar'?sourceNames[FX_SOURCES.indexOf(state.source)].split(' · ')[0]:'';
    const terminal=id=>`<div class="fxg-node fxg-terminal" data-fx-node="${id}">
      <button type="button" data-fx="focus:${id}" class="fxg-handle" aria-label="${name(id)}">${icon(id==='in'?'input':'output')}${name(id)}${extra(id)?'<small>'+extra(id)+'</small>':''}</button>${jack(id,id==='in'?'send':'return')}</div>`;
    world.innerHTML=terminal('in')+state.pedals.map((p,i)=>{
      const [, ,en,zh,,color]=FX_CATALOG[p.kind];
      const title=name(p.id);
      const power=button('power:'+p.id,'power',t('Enable ','启用 ')+title,false,'fxg-switch');
      return `<div class="fxg-node fxg-unit" data-fx-node="${p.id}" data-kind="${p.kind}" style="--fx-accent:${color}">
        <div class="fxg-top">
          ${power}
          <button type="button" data-fx="focus:${p.id}" class="fxg-handle" title="${title}"><small>${number(i)}</small>${pedalName(p.kind)}</button>
          ${button('remove:'+p.id,'close',t('Remove ','移除 ')+title)}
        </div>
        <div class="fxg-dials">${t(en,zh).split(' ').map((s,j)=>dial(p,j,s)).join('')}</div>
        <div class="fxg-base"><small>${t('IN','输入')}</small><i></i><small>${t('OUT','输出')}</small></div>
        ${jack(p.id,'return')}${jack(p.id,'send')}</div>`;
    }).join('')+terminal('out');
    for(const p of state.pedals){
      const card=node(p.id);
      card.querySelector('.fxg-switch').setAttribute('aria-pressed',p.on);
      card.classList.toggle('fxg-disabled',!p.on);
      card.querySelectorAll('[data-dial]').forEach((el,i)=>setDial(el,p,i));
    }
  }
  const atPort=(id,side)=>({x:points[id].x+(side==='send'?1:-1)*(vertical?sizes(id)[1]/2+8:sizes(id)[0]/2),y:points[id].y});
  function renderWires(){
    wires.innerHTML=rigEdges(state).map(({from,to,mute,gainDB},i)=>{
      const a=atPort(from,'send'),b=atPort(to,'return');
      const path=pathFor(a,b);
      const title=name(from)+' → '+name(to)+' · '+signed(gainDB);
      return `<g data-cable="${i}" tabindex="0" role="button" aria-label="${title}" class="${mute?'fxg-muted ':''}${wire===i?'fxg-picked':''}">
        <title>${title}</title><defs><linearGradient id="fxg-c${i}" gradientUnits="userSpaceOnUse" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"><stop stop-color="#85e9ce"/><stop offset=".57" stop-color="#bfb4ff"/><stop offset="1" stop-color="#ff9fbd"/></linearGradient></defs>
        <path d="${path}" class="fxg-sleeve"/><path d="${path}" class="fxg-signal" style="--wire:url(#fxg-c${i})"/><path d="${path}" class="fxg-hit"/></g>`;
    }).join('');
    if(gesture?.kind==='patch'&&gesture.moved){
      const {id,side,point}=gesture;
      const a=atPort(id,side),dest=project(inverse(point));
      const d=side==='send'?pathFor(a,dest):pathFor(dest,a);
      wires.insertAdjacentHTML('beforeend',`<path class="fxg-draft" d="${d}"/>`);
    }
  }
  function destinations(){
    jump.innerHTML=`<option value="">${t('Find…','定位…')}</option><optgroup label="${t('Nodes','节点')}">${keys(state).map(id=>`<option value="${id}">${name(id)}</option>`).join('')}</optgroup>
      <optgroup label="${t('Cables','连线')}">${rigEdges(state).map((e,i)=>`<option value=":${i}">${name(e.from)} → ${name(e.to)}</option>`).join('')}</optgroup>`;
  }
  function footer(){
    const index=state.pedals.findIndex(p=>p.id===selected);
    const broken=!audible(state)&&!state.bypass;
    const cable=rigEdges(state)[wire];
    current.classList.toggle('fxg-alert',broken);
    const cancel=button('cancel','close',t('Cancel','取消'));
    if(pending){
      const text=pending.side==='send'?t('Choose an input','选择输入端口'):t('Choose an output','选择输出端口');
      current.textContent=name(pending.id)+' · '+text;
      actions.innerHTML=cancel;
    }else if(cable){
      current.textContent=name(cable.from)+' → '+name(cable.to);
      actions.innerHTML=range('gain',t('Cable','连线增益'),-60,12,.5)+
        button('mute','',t('Mute','静音'),true)+button('cut','cut',t('Cut','断开'),true)+cancel;
      slider($('[data-fx-range=gain]'),cable.gainDB);
      control('mute').setAttribute('aria-pressed',cable.mute);
    }else if(index>=0){
      current.textContent=name(selected);
      actions.innerHTML=button('earlier','before',t('Earlier','前移'),true)+button('later','after',t('Later','后移'),true)+
        button('zero','reset',t('Reset dials','重置旋钮'),true)+button('focus:'+selected,'fit',t('Focus','聚焦'))+cancel;
      control('earlier').disabled=index===0;
      control('later').disabled=index===state.pedals.length-1;
    }else{
      actions.innerHTML='';
      const text=broken?t('No sound path. Connect input to output.','尚未接通，请把输入连接到输出。'):
        state.bypass?t('Bypass is on. You are hearing the dry signal.','旁通已开启，当前播放原声。'):instructions+' '+selectCable;
      current.innerHTML=icon('cable')+`<span>${text}</span>`;
    }
    current.title=current.textContent;
    for(const el of all('[data-port]')){
      const {fxNode}=el.parentElement.dataset;
      el.setAttribute('aria-pressed',pending?.id===fxNode&&pending.side===el.dataset.port);
      el.classList.toggle('fxg-target',!!pending&&pending.side!==el.dataset.port&&pending.id!==fxNode);
    }
    for(const el of world.children)el.classList.toggle('fxg-selected',el.dataset.fxNode===selected);
    toolbar();
  }
  function place(){
    for(const el of world.children){
      const p=project(points[el.dataset.fxNode]);
      el.style.left=p.x+'px';el.style.top=p.y+'px';
    }
    renderWires();
  }
  function paintView(){
    const {x,y,z}=camera;
    world.style.transform=`translate(${x}px,${y}px) scale(${z})`;
    wires.setAttribute('transform',`translate(${x} ${y}) scale(${z})`+(vertical?' matrix(0 1 1 0 0 0)':''));
    view.style.setProperty('--fx-grid',Math.max(12,24*z)+'px');
    view.style.backgroundPosition=x+'px '+y+'px';
    view.classList.toggle('fxg-overview',z<.69);
    view.style.setProperty('--fx-handle',clamp(1/z,.7,1.55));
    control('actual').textContent=Math.round(z*100)+'%';
    control('in').disabled=z>=3;
    control('out').disabled=z<=.001;
    $('.fxg-intro').hidden=!!state.pedals.length||manual||!!pending||wire>=0||!audible(state);
  }
  function inverse(point){
    return transform(point,1/camera.z,-camera.x/camera.z,-camera.y/camera.z);
  }
  const center=()=>({x:size.w/2,y:size.h/2});
  function zoom(z,around=center(),point=inverse(around)){
    z=clamp(z,.001,3);
    camera={x:around.x-point.x*z,y:around.y-point.y*z,z};
    manual=true;paintView();
  }
  function focus(id){
    selected=id;wire=-1;
    const z=clamp(Math.min((size.w-50)/210,(size.h-52)/164),.85,1.55);
    zoom(z,center(),project(points[id]));footer();
  }
  function fit(){
    manual=false;
    const space=vertical?{w:size.h-48,h:size.w,vertical:true}:size;
    points=layout(state,space);camera=frame(points,space,state);
    if(vertical)camera={...camera,...project(camera)};
    place();paintView();
  }
  function orient(){
    const next=size.w<500&&size.h>size.w*1.16;
    if(next!==vertical){vertical=next;manual=false;view.classList.toggle('fxg-vertical',vertical);}
  }
  function resize(){
    const last=size;
    size={w:view.clientWidth,h:view.clientHeight};
    if(!size.w||!size.h)return;
    orient();
    if(manual){
      camera.x+=(size.w-last.w)/2;camera.y+=(size.h-last.h)/2;paintView();
    }else fit();
  }
  function select(id='',index=-1){
    selected=id;wire=index;pending=null;
    for(const el of wires.querySelectorAll('[data-cable]'))el.classList.toggle('fxg-picked',Number(el.dataset.cable)===wire);
    footer();
  }
  function render(reframe=true){
    if(!state.pedals.some(p=>p.id===selected))selected='';
    if(!rigEdges(state)[wire])wire=-1;
    pending=null;
    cards();destinations();
    if(reframe)fit();else place();
    footer();
  }
  function save(next,mode='render'){
    next=normalizeRig(next);
    cancelAnimationFrame(previewFrame);previewFrame=0;
    const changed=!same(next,state);
    slots[slot]=state=next;
    if(changed){status('');commit(normalizeRig(next));}
    if(dead)return;
    if(mode==='gesture')toolbar();
    else if(mode==='cable'){renderWires();destinations();footer();}
    else render(mode!=='keep');
    if(!audible(state)&&!state.bypass)status(t('Silent path · check your cables','当前线路无声，请检查连线'));
  }
  function audition(next){
    liveEdit=next;
    if(!previewFrame)previewFrame=requestAnimationFrame(()=>{
      previewFrame=0;
      if(liveEdit&&!dead)preview(normalizeRig(liveEdit));
    });
  }
  function finishEdit(cancel=false){
    const next=liveEdit;
    if(!next)return;
    liveEdit=null;
    cancelAnimationFrame(previewFrame);previewFrame=0;
    if(cancel||same(next,state)){
      preview(normalizeRig(state));
      if(cancel)render(false);
    }else{
      save(next,'gesture');
      if(wire>=0)renderWires();
    }
  }
  function patch(a,b){
    if(!a||a.side===b.side){
      pending=a?.id===b.id?null:b;
      selected='';wire=-1;footer();return;
    }
    const from=a.side==='send'?a.id:b.id,to=a.side==='send'?b.id:a.id;
    pending=null;
    if(rigEdges(state).some(w=>w.from===from&&w.to===to)){
      status(t('These ports are already connected.','这两个端口已连接。'));footer();return;
    }
    let next;
    try{next=patchRig(state,from,to);}
    catch{status(t('Feedback loop blocked.','已阻止回授环路。'));footer();return;}
    selected='';wire=next.links.length-1;
    save(next,'cable');
  }
  function changeCable(fn){
    const links=rigEdges(state);
    fn(links[wire],links);
    save({...state,links},'cable');
  }

  function options(open){
    root.classList.toggle('fxg-expanded',open);
    control('settings').setAttribute('aria-expanded',open);
  }
  function catalog(open){
    curtain.hidden=!open;
    for(const part of [...root.children])if(part!==curtain)part.inert=open;
    if(open)$('[data-fx^="add:"]').focus();
    else control('add').focus();
  }
  function switchRig(next){
    selected='';wire=-1;options(false);save(next);
  }
  function activate(action){
    const [key,arg]=action.split(':');
    switch(key){
      case 'back':close();break;
      case 'transport':play?.();break;
      case 'test':test(normalizeRig(state));break;
      case 'undo':undo();history();break;
      case 'redo':redo();history();break;
      case 'settings':options(!root.classList.contains('fxg-expanded'));break;
      case 'scenes':options(false);showScenes(scenes.root.hidden);break;
      case 'dismiss':catalog(false);break;
      case 'add':{
        if(!arg){options(false);catalog(true);return;}
        catalog(false);
        if(state.pedals.length>=MAX_PEDALS)return;
        const next=addPedal(state,arg),added=next.pedals.at(-1).id;
        if(Object.keys(state.positions).length){
          // Preserve an authored parallel layout. Make space before its output.
          const x=points.out.x,y=points.out.y;
          const dict={...points};
          let level=y;
          const overlaps=()=>Object.keys(points).some(id=>id!=='out'&&Math.abs(points[id].x-x)<254&&Math.abs(points[id].y-level)<184);
          while(overlaps())level+=210;
          if(x<=POSITION_LIMIT-274&&level<=POSITION_LIMIT){
            dict[added]={x,y:level};dict.out={x:x+274,y};next.positions=dict;
          }else next.positions={};
        }
        selected=added;wire=-1;save(next);
        if(camera.z<.69)focus(added);
        break;
      }
      case 'remove':selected='';wire=-1;save(removePedal(state,arg));break;
      case 'power':{
        const next=normalizeRig(state),p=next.pedals.find(p=>p.id===arg);
        p.on=!p.on;selected=arg;wire=-1;
        save(next,'keep');break;
      }
      case 'earlier':case 'later':save(movePedal(state,selected,key==='earlier'?-1:1));break;
      case 'zero':{
        const next=normalizeRig(state),p=next.pedals.find(p=>p.id===selected);
        p.values=[...FX_CATALOG[p.kind][4]];save(next,'keep');break;
      }
      case 'focus':focus(arg);break;
      case 'cancel':select();break;
      case 'bypass':save({...state,bypass:!state.bypass},'keep');break;
      case 'serial':switchRig({...state,links:undefined,positions:{}});break;
      case 'tidy':switchRig({...state,positions:{}});break;
      case 'preset':case 'parallel':{
        const next=rigPreset(arg||'parallel');
        if(voice!=='guitar')next.source=state.source;
        switchRig(next);break;
      }
      case 'slot':
        if(slot!==Number(arg)){slot=Number(arg);switchRig(slots[slot]);}
        break;
      case 'copy':{
        slots[1-slot]=normalizeRig(state);toolbar();
        status(slot?t('Copied B to A','已复制 B 到 A'):t('Copied A to B','已复制 A 到 B'));break;
      }
      case 'cut':changeCable((_,edges)=>{edges.splice(wire,1);wire=-1;});break;
      case 'mute':changeCable(edge=>{edge.mute=!edge.mute;});break;
      case 'fit':fit();break;
      case 'actual':zoom(1);break;
      case 'in':zoom(camera.z*1.25);break;
      case 'out':zoom(camera.z/1.25);break;
    }
  }
  const idOf=el=>el.closest('[data-fx-node]')?.dataset.fxNode;
  const jackOf=el=>({id:idOf(el),side:el.dataset.port});
  function point(e){
    const r=view.getBoundingClientRect();
    return {x:e.clientX-r.left,y:e.clientY-r.top};
  }
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  function nearest(target,side){
    let closest=null,d=29;
    for(const id of keys(state)){
      if(id===(side==='send'?'in':'out'))continue;
      const other=side==='send'?'return':'send';
      const location=transform(project(atPort(id,other)),camera.z,camera.x,camera.y);
      const v=distance(location,target);
      if(v<d){d=v;closest={id,side:other};}
    }
    return closest;
  }
  function pointerDown(e){
    if(e.button!==0||dead)return;
    options(false);
    const start=point(e),id=idOf(e.target);
    if(gesture&&gesture.kind!=='pan')return;
    if(e.isTrusted)view.setPointerCapture(e.pointerId);
    touches.set(e.pointerId,start);
    const g={pointer:e.pointerId,start,id,moved:false};
    const dial=e.target.closest('[data-dial]');
    const port=e.target.closest('[data-port]');
    if(touches.size===2){
      const [a,b]=touches.values();
      gesture={kind:'pinch',at:inverse(midpoint(a,b)),start:distance(a,b),z:camera.z};
    }else if(e.target.closest('[data-cable]')){
      const index=Number(e.target.closest('[data-cable]').dataset.cable);
      gesture={...g,kind:'cable',index};
    }else if(port){
      gesture={...g,kind:'patch',side:port.dataset.port};
    }else if(dial&&camera.z>=.69){
      const i=Number(dial.dataset.dial);
      gesture={...g,kind:'dial',el:dial,i,value:state.pedals.find(p=>p.id===id).values[i]};
      select(id);dial.focus({preventScroll:true});
    }else if(e.target.closest('.fxg-handle')){
      gesture={...g,kind:'move',at:points[id]};
    }else if(id){
      if(e.target.closest('[data-fx]')&&camera.z>=.69){
        touches.delete(e.pointerId);
        if(view.hasPointerCapture(e.pointerId))view.releasePointerCapture(e.pointerId);
        return;
      }
      gesture={...g,kind:'unit'};
    }else gesture={...g,kind:'pan',at:camera};
    e.preventDefault();
    if(gesture.kind!=='dial')view.focus({preventScroll:true});
  }
  function pointerMove(e){
    if(!touches.has(e.pointerId)||!gesture)return;
    e.preventDefault();
    const p=point(e),g=gesture;
    touches.set(e.pointerId,p);
    if(g.kind==='pinch'){
      const [a,b]=touches.values();
      if(a&&b)zoom(g.z*distance(a,b)/Math.max(4,g.start),midpoint(a,b),g.at);
      return;
    }
    if(!g.moved&&distance(g.start,p)<3)return;
    g.moved=true;
    const dx=p.x-g.start.x,dy=p.y-g.start.y;
    switch(g.kind){
      case 'dial':{
        const next=normalizeRig(state),pedal=next.pedals.find(a=>a.id===g.id);
        const value=clamp(g.value+(dx-dy)/(e.shiftKey?1100:155),0,1);
        pedal.values[g.i]=Math.round(value*1000)/1000;
        setDial(g.el,pedal,g.i);audition(next);break;
      }
      case 'move':{
        const coord=n=>clamp(Math.round(n),-POSITION_LIMIT,POSITION_LIMIT);
        const delta=project({x:dx,y:dy});
        points[g.id]={x:coord(g.at.x+delta.x/camera.z),y:coord(g.at.y+delta.y/camera.z)};
        node(g.id).classList.add('fxg-moving');place();break;
      }
      case 'patch':{
        g.point=p;g.target=nearest(p,g.side);
        for(const el of all('[data-port]'))el.classList.toggle('fxg-target',g.target?.id===idOf(el)&&g.target?.side===el.dataset.port);
        renderWires();break;
      }
      case 'pan':
        manual=true;camera={...camera,x:g.at.x+dx,y:g.at.y+dy};paintView();break;
    }
  }
  function pointerEnd(e,cancel=false){
    if(!touches.delete(e.pointerId))return;
    const g=gesture;
    if(!g)return;
    if(g.kind==='pinch'){
      if(!touches.size)gesture=null;
      return;
    }
    gesture=null;
    const {kind,id,moved}=g;
    if(kind==='dial'){finishEdit(cancel);return;}
    if(kind==='move'){
      node(id)?.classList.remove('fxg-moving');
      if(cancel){points[id]=g.at;place();return;}
      if(moved){
        selected=id;wire=-1;manual=true;
        save({...state,positions:points},'keep');
      }else if(camera.z<.69)focus(id);
      else select(id);
      return;
    }
    if(kind==='patch'){
      if(!cancel&&!moved)patch(pending,g);
      else if(!cancel&&g.target)patch(g,g.target);
      else{pending=null;footer();}
      renderWires();return;
    }
    if(cancel||moved)return;
    if(kind==='unit'){
      if(camera.z<.69)focus(id);else select(id);
    }else if(kind==='cable')select('',g.index);
    else select();
  }
  function cancelGesture(){
    for(const pointerId of [...touches.keys()]){
      pointerEnd({pointerId},true);
      if(view.hasPointerCapture(pointerId))view.releasePointerCapture(pointerId);
    }
    finishEdit(true);
  }
  function adjust(el,key){
    const id=idOf(el),i=Number(el.dataset.dial),next=normalizeRig(state);
    const p=next.pedals.find(p=>p.id===id);
    const v=p.values[i]+(key==='ArrowUp'||key==='ArrowRight'? .01:-.01);
    p.values[i]=key==='Home'?0:key==='End'?1:key==='reset'?FX_CATALOG[p.kind][4][i]:clamp(Math.round(v*100)/100,0,1);
    setDial(el,p,i);save(next,'gesture');
  }
  on(view,'pointerdown',pointerDown);
  on(view,'pointermove',pointerMove);
  on(view,'pointerup',e=>pointerEnd(e));
  on(view,'pointercancel',e=>pointerEnd(e,true));
  on(view,'lostpointercapture',e=>pointerEnd(e,true));
  on(view,'wheel',e=>{
    e.preventDefault();
    if(!gesture)zoom(camera.z*Math.exp(clamp(-e.deltaY*.002,-.4,.4)),point(e));
  },{passive:false});
  on(view,'dblclick',e=>{
    const dial=e.target.closest('[data-dial]'),id=idOf(e.target);
    if(dial)adjust(dial,'reset');
    else if(id&&e.target.closest('.fxg-handle'))focus(id);
  });
  on(root,'click',e=>{
    if(e.target===curtain){catalog(false);return;}
    const port=e.target.closest('[data-port]');
    if(port&&e.detail===0){patch(pending,jackOf(port));renderWires();return;}
    const button=e.target.closest('[data-fx]');
    if(button&&!button.disabled&&(!button.classList.contains('fxg-handle')||e.detail===0))
      activate(button.dataset.fx);
  });
  on(root,'input',e=>{
    const el=e.target,key=el.dataset.fxRange;
    if(!key)return;
    const next=normalizeRig(state);
    if(key==='level')next.output=el.valueAsNumber;
    else{next.links=rigEdges(next);next.links[wire].gainDB=el.valueAsNumber;}
    slider(el,el.valueAsNumber);audition(next);
  });
  on(root,'change',e=>{
    const el=e.target;
    if(el.dataset.fxRange)finishEdit();
    if(el===jump&&el.value){
      if(el.value.startsWith(':'))select('',Number(el.value.slice(1)));
      else focus(el.value);
      el.value='';
    }
    if(el.dataset.fxSelect==='source')save({...state,source:el.value},'keep');
    if(el.dataset.fxSelect==='preset'&&el.value){
      activate('preset:'+el.value);el.value='';
    }
  });
  on(root,'keydown',e=>{
    const el=e.target;
    if(e.key==='Escape'){
      if(gesture||liveEdit)cancelGesture();
      else if(!curtain.hidden)catalog(false);
      else if(root.classList.contains('fxg-expanded'))options(false);
      else if(pending)select();
      else return;
    }else if(el.matches('[data-dial]')&&/^(Arrow(Up|Down|Right|Left)|Home|End)$/.test(e.key)){
      adjust(el,e.key);
    }else if(el.matches('[data-cable]')&&['Enter',' '].includes(e.key)){
      select('',Number(el.dataset.cable));
    }else if(['Delete','Backspace'].includes(e.key)&&!el.matches('input,select,[data-scene]')){
      if(wire>=0)activate('cut');
      else if(state.pedals.some(p=>p.id===selected))activate('remove:'+selected);
      else return;
    }else return;
    e.preventDefault();e.stopPropagation();
  });
  on(window,'blur',cancelGesture);
  on(document,'visibilitychange',()=>{if(document.hidden)cancelGesture();});
  const resizeObserver=new ResizeObserver(resize);
  host.append(root);
  size={w:view.clientWidth,h:view.clientHeight};
  orient();render();
  resizeObserver.observe(view);
  return {
    get scenesOpen(){return !!scenes&&!scenes.root.hidden;},
    update(beat,playing){
      scenes?.update(beat);
      const el=control('transport');
      if(!el||el.getAttribute('aria-pressed')===String(playing))return;
      const text=playing?t('Stop mix','停止混音'):t('Play mix','播放混音');
      el.title=text;el.setAttribute('aria-pressed',String(playing));el.setAttribute('aria-label',text);
      el.querySelector('span').textContent=text;
      el.querySelector('path').setAttribute('d',playing?'M6 6h12v12H6z':paths.play);
    },
    destroy(){
      if(dead)return;
      dead=true;
      abort.abort();resizeObserver.disconnect();cancelAnimationFrame(previewFrame);
      clearTimeout(noticeTimer);touches.clear();root.remove();
    }
  };
}

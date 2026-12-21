// SPDX-License-Identifier: Apache-2.0
// Native Knot3 time is in quarter-note beats. Shapes govern the next segment.
const lanes={
  volume:['Volume','音量',0,1.5,'#ffda7c'],
  pan:['Pan','声像',-1,1,'#91caff'],
  sendA:['Send A','发送 A',0,1,'#81e5ca'],
  sendB:['Send B','发送 B',0,1,'#c4a7ff'],
  expression:['Expression','表情',0,1,'#ffb080'],
  pitch:['Pitch','音高',-24,24,'#ffa8c0'],
  sustain:['Sustain','延音踏板',0,1,'#cdf296']
};
const shapes=['linear','smooth','hold'];
const MAX=8192,EPS=1e-6;
const round=v=>Math.round(v*1e6)/1e6;
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const symbols={
  back:'M10 5l-7 7 7 7M4 12h17',undo:'M9 5l-6 6 6 6M4 11h10a6 6 0 0 1 6 6v2',
  redo:'M15 5l6 6-6 6M20 11H10a6 6 0 0 0-6 6v2',
  play:'M7 4v16l13-8z',stop:'M5 5h14v14H5z',
  linear:'M3 19 21 5',smooth:'M2 19C17 19 7 5 22 5',hold:'M2 19h11V5h9',
  snap:'M3 5h18v14H3zm6 0v14m6 0v14M3 12h18',
  draw:'M4 16 17 3l4 4L8 20l-6 2zM14 6l4 4',
  before:'M15 5l-7 7 7 7',after:'M9 5l7 7-7 7',
  remove:'M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7',
  add:'M5 12h14M12 5v14',
  lane:'M7 16l10-8M7 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0m15-10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0'
};
const svg=k=>`<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="${k==='play'||k==='stop'?'currentColor':'none'}"><path d="${symbols[k]}"/></svg>`;
const button=(op,label,key=op,text=true)=>`<button type="button" data-auto="${op}" title="${label}" aria-label="${label}">${key?svg(key):''}${text?`<span>${label}</span>`:''}</button>`;
function lower(list,beat){
  let left=0,right=list.length;
  while(left<right){
    const i=(left+right)>>1;
    if(list[i].beat<beat)left=i+1;else right=i;
  }
  return left;
}
function valueAt(list,beat,base){
  const i=lower(list,beat),a=list[i-1],b=list[i];
  if(!a)return b?.value??base;
  if(!b)return a.value;
  if(b.beat===beat)return b.value;
  if(a.shape==='hold')return a.value;
  const k=(beat-a.beat)/(b.beat-a.beat);
  return a.value+(b.value-a.value)*(a.shape==='smooth'?k*k*(3-2*k):k);
}
function insert(list,knot){
  const i=lower(list,knot.beat);
  if(i&&knot.beat-list[i-1].beat<EPS){list[i-1]=knot;return i-1;}
  if(i<list.length&&list[i].beat-knot.beat<EPS)list[i]=knot;
  else list.splice(i,0,knot);
  return i;
}
function format(key,v,t){
  if(key==='pitch')return (v>0?'+':'')+v.toFixed(2)+t(' st',' 半音');
  if(key==='pan')return Math.abs(v)<.005?t('C','中'):(v<0?t('L','左'):t('R','右'))+Math.round(Math.abs(v)*100);
  return Math.round(v*100)+'%';
}
function paint(canvas,p,list,base,key,selected,t,snap,drawing){
  const {w,h,x,y,left,right,top,bottom,lo,hi,start,end}=p;
  const scale=clamp(window.devicePixelRatio||1,1,2),c=canvas.getContext('2d');
  const tint=lanes[key][4];
  if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
  }
  c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,w,h);
  function line(x1,y1,x2,y2,color,width=1){
    c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.lineWidth=width;c.strokeStyle=color;c.stroke();
  }
  const width=(right-left)/(end-start),tick=snap&&width>27?0.25:width>7?1:4;
  c.textAlign='left';c.textBaseline='middle';c.font='600 12px ui-monospace,monospace';
  let last=-Infinity;
  for(let b=start;b<=end;b+=tick){
    const q=x(b),bar=b%4===0;
    if(bar&&b!==end&&Math.floor(b/4)%2===0){
      c.fillStyle='#c7b6ff08';c.fillRect(q,top,width*4,bottom-top);
    }
    line(q,top,q,bottom,bar?'#ebdfff42':b%1===0?'#ebdfff21':'#ebdfff10');
    if(bar&&q-last>38&&b!==end){
      c.fillStyle='#e0dcff';c.fillText(String(b/4+1),q,top/2);last=q;
    }
  }
  c.textAlign='right';
  const middle=key==='volume'?1:lo<0?0:.5;
  const levels=key==='volume'?[0,.5,1,1.5]:[lo,middle,hi];
  if(bottom-top>230){
    levels.push((lo+middle)/2,(middle+hi)/2);
    if(key==='volume')levels.push(.25,.75);
  }
  for(const value of new Set(levels)){
    const baseLine=value===middle;
    c.setLineDash(baseLine?[5,4]:[]);
    line(left,y(value),right,y(value),baseLine?'#d3cef888':'#d3cef82b',baseLine?1.2:1);
    c.fillStyle=baseLine?'#faf5ff':'#b7b3d2';
    const label=key==='pitch'?(value>0?'+':'')+value:format(key,value,t);
    c.fillText(label,left-9,y(value));
  }
  c.setLineDash([]);
  const curve=new Path2D();
  const first=Math.max(0,lower(list,start)-1),stop=Math.min(list.length-1,lower(list,end));
  let a=list[first];
  curve.moveTo(left,y(valueAt(list,start,base)));
  if(a){
    curve.lineTo(x(a.beat),y(a.value));
    for(let i=first+1;i<=stop;i++){
      const b=list[i],xa=x(a.beat),xb=x(b.beat);
      if(a.shape==='smooth'){
        const third=(xb-xa)/3;
        curve.bezierCurveTo(xa+third,y(a.value),xb-third,y(b.value),xb,y(b.value));
      }else{
        if(a.shape==='hold')curve.lineTo(xb,y(a.value));
        curve.lineTo(xb,y(b.value));
      }
      a=b;
    }
  }
  curve.lineTo(right,y(valueAt(list,end,base)));
  const area=new Path2D(curve);
  area.lineTo(right,y(0));area.lineTo(left,y(0));area.closePath();
  c.save();c.beginPath();c.rect(left,top-2.5,right-left,bottom-top+5);c.clip();
  const fade=c.createLinearGradient(0,top,0,bottom);
  fade.addColorStop(0,tint+'64');fade.addColorStop(1,tint+'0c');
  c.fillStyle=fade;c.fill(area);
  c.lineWidth=2.9;c.strokeStyle=tint;c.lineJoin='round';
  if(!list.length)c.setLineDash([10,5]);
  c.stroke(curve);c.restore();
  const radius=list.length>120?3.25:5.5;
  function dot(i){
    const knot=list[i];
    if(!knot||knot.beat<start||knot.beat>end)return;
    const px=x(knot.beat),py=y(knot.value),active=i===selected;
    if(active){
      c.beginPath();c.arc(px,py,12,0,2*Math.PI);
      c.fillStyle=tint+'4d';c.fill();c.lineWidth=1;c.strokeStyle=tint;c.stroke();
    }
    c.beginPath();c.arc(px,py,active?6:radius,0,2*Math.PI);
    c.fillStyle=active?'#fffdef':'#241f44';c.fill();
    c.lineWidth=2;c.strokeStyle=tint;c.stroke();
  }
  for(let i=first;i<=stop;i++)if(i!==selected)dot(i);
  if(selected>=0)dot(selected);
  if(!list.length&&h>150){
    const yMid=base>(hi+lo)/2?bottom-(bottom-top)*.24:top+(bottom-top)*.24;
    const prompt=drawing?t('Drag to draw a curve','拖动画出曲线'):t('Tap to add a point','点按添加控制点');
    c.fillStyle='#cfc9ed';c.textAlign='center';c.font='600 14px system-ui,sans-serif';
    c.fillText(prompt,(left+right)/2,yMid);
  }
}
export function mountAutomation({host,track,bars,t,commit,close,undo,redo,canUndo,canRedo,channels=Object.keys(lanes),beat=0,play}){
  const root=document.createElement('section');
  root.className='autoedit';
  const title=t('Automation','自动化'),length=bars*4;
  root.setAttribute('aria-label',title);
  const laneName=k=>t(lanes[k][0],lanes[k][1]);
  const shapeNames=[t('Linear','线性'),t('Smooth','平滑'),t('Hold','保持')];
  const help=t('Tap to add a point. Drag to move it.','点按添加控制点，拖动调整位置。');
  const choice=(key,label,items)=>`<select data-auto-select="${key}" aria-label="${label}" title="${label}">${items.map(([k,text])=>`<option value="${k}">${text}</option>`).join('')}</select>`;
  const field=(key,text)=>`<label>${text}<input type="number" step="any" data-auto-field="${key}" aria-label="${text}" inputmode="decimal"></label>`;
  const zooms=[8,4,2,1].filter(n=>n<bars);
  const presets=t('Presets','预设');
  const before=t('Previous point','上个点'),after=t('Next point','下个点');
  const playLabel=t('Play','播放'),stopLabel=t('Stop','停止');
  const clearLabel=t('Clear curve','清空曲线');
  root.innerHTML=`
    <div class="autohead">
      ${button('back',t('Back','返回'))}
      <h2>${svg('lane')}${title}</h2>
      <span class="autoname"></span>
      <output class="autoread"></output>
      ${button('play',playLabel)}
      <div class="autosegment">${button('undo',t('Undo','撤销'),'undo',false)}${button('redo',t('Redo','重做'),'redo',false)}</div>
    </div>
    <div class="autolanes">${channels.map(k=>`<button type="button" style="--lane:${lanes[k][4]}" data-lane="${k}"><i></i>${laneName(k)}<b></b></button>`).join('')}</div>
    <div class="autotools">
      ${choice('channel',t('Channel','通道'),channels.map(k=>[k,laneName(k)]))}
      ${button('draw',t('Draw','画笔'))}
      ${button('snap',t('Snap 1/16','吸附 1/16'))}
      <div class="autosegment autoshapes">${shapes.map((k,i)=>button(k,shapeNames[i])).join('')}</div>
      ${choice('shape',t('Shape','曲线形状'),shapes.map((k,i)=>[k,shapeNames[i]]))}
      <i></i>
      ${choice('preset',presets,[['',presets],['rise',t('Crescendo','渐强')],['fall',t('Diminuendo','渐弱')],
        ['flat',t('Restore default','恢复默认值')],['clear',clearLabel]])}
      <div class="autosegment autorange">
        ${button('left',t('Previous bars','前一段'),'before',false)}
        ${choice('zoom',t('Visible range','可见范围'),[[0,t('All bars','全曲')],...zooms.map(n=>[n,t(n+(n===1?' bar':' bars'),n+' 小节')])])}
        ${button('right',t('Next bars','后一段'),'after',false)}
      </div>
    </div>
    <div class="autoplot">
      <canvas tabindex="0" role="application" aria-description="${help} ${t('Use the arrow keys to select points. Enter adds a point. Delete removes it.','方向键选择控制点，回车添加，删除键移除。')}"></canvas>
      <i class="autoplayhead"></i>
      <output class="autonotice" role="status" hidden></output>
    </div>
    <div class="autofoot">
      <div class="autosegment autopoints">
        ${button('prev',before,'before',false)}<output></output>${button('next',after,'after',false)}
      </div>
      ${button('add',t('Add point','添加点'))}
      ${field('beat',t('Beat','拍位'))}${field('value',t('Value','数值'))}
      <output class="autolevel"></output>
      <i></i>
      ${button('remove',t('Remove','移除'))}
      ${button('clear',clearLabel,null)}
    </div>
    <div class="autoconfirm" hidden>
      <section role="alertdialog" aria-labelledby="auto-confirm-title">
        <strong id="auto-confirm-title"></strong>
        <div>${button('cancel',t('Cancel','取消'),null)}${button('confirm',clearLabel,null)}</div>
      </section>
    </div>`;
  const $=q=>root.querySelector(q),control=id=>$(`[data-auto="${id}"]`),picker=id=>$(`[data-auto-select="${id}"]`);
  const input=id=>$(`[data-auto-field="${id}"]`),time=input('beat'),amount=input('value');
  const canvas=$('canvas'),marker=$('.autoplayhead'),readout=$('.autoread'),level=$('.autolevel');
  const notice=$('.autonotice'),confirm=$('.autoconfirm');
  $('.autoname').textContent=track.name;
  $('.autoname').title=track.name;
  const abort=new AbortController();
  const on=(target,name,callback)=>target.addEventListener(name,callback,{signal:abort.signal});
  let key=channels[0],snap=false,drawing=false,selected=-1,shape=key==='sustain'?'hold':'linear';
  let curves=structuredClone(track.curves??{}),stroke=null,chart=null;
  let zoom=0,origin=0,playing=false,dead=false,raf=0,timeout=0;
  const points=()=>stroke?.list??curves[key]??[];
  const active=()=>points()[selected];
  const base=()=>({sendA:track.reverb??track.sendA,volume:track.volume,pan:track.pan,sendB:track.sendB,expression:1})[key]??0;
  const formatValue=v=>format(key,v,t);
  function message(text){
    clearTimeout(timeout);notice.textContent=text;notice.hidden=false;
    timeout=setTimeout(()=>notice.hidden=true,2600);
  }
  function history(){
    control('undo').disabled=canUndo?!canUndo():!undo;
    control('redo').disabled=canRedo?!canRedo():!redo;
  }
  function render(){
    if(dead||!chart)return;
    paint(canvas,chart,points(),base(),key,selected,t,snap,drawing);
  }
  function schedule(){
    if(!raf)raf=requestAnimationFrame(()=>{raf=0;render();});
  }
  function windowFor(value){
    if(!zoom)return 0;
    const bar=Math.min(Math.floor(value/4),bars-1);
    return clamp(bar-Math.floor((zoom-1)/2),0,bars-zoom)*4;
  }
  function plot(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const left=w<550?48:61,right=Math.max(left+1,w-19);
    const top=h<160?23:32,bottom=Math.max(top+1,h-(h<160?14:23));
    const start=origin,end=origin+(zoom?zoom*4:length),[, ,lo,hi]=lanes[key];
    const x=q=>left+(q-start)*(right-left)/(end-start);
    const y=v=>bottom-(v-lo)*(bottom-top)/(hi-lo);
    chart={left,right,top,bottom,start,end,x,y,w,h,lo,hi};
    marker.style.top=top+'px';marker.style.bottom=h-bottom+'px';
    control('left').disabled=!start;control('right').disabled=end>=length;
    fields();cursor();schedule();
  }
  function cursor(){
    if(!chart)return;
    marker.hidden=beat<chart.start||beat>chart.end;
    marker.style.transform='translateX('+chart.x(beat)+'px)';
    const b=Math.min(Math.floor(beat/4),bars-1);
    const value=valueAt(points(),beat,base());
    readout.textContent=String(b+1).padStart(2,'0')+' · '+(beat-b*4+1).toFixed(2);
    readout.title=t('Bar and beat','小节和拍位');
    if(!active()){
      const text=formatValue(value);
      if(level.textContent!==text)level.textContent=text;
      if(document.activeElement!==time)time.value=round(beat);
      if(document.activeElement!==amount)amount.value=round(value);
    }
  }
  function update(next,running){
    if(dead)return;
    const old=beat;
    if(Number.isFinite(next))beat=clamp(next,0,length);
    if(Boolean(running)!==playing){
      playing=Boolean(running);
      const b=control('play'),label=playing?stopLabel:playLabel;
      b.title=label;b.setAttribute('aria-label',label);
      b.innerHTML=svg(playing?'stop':'play')+`<span>${label}</span>`;
    }
    if(!stroke&&zoom&&old!==beat&&(beat>=chart.end||beat<chart.start)){
      origin=windowFor(beat);plot();
    }else cursor();
  }
  function fields(){
    const p=active(),count=points().length,mode=p?.shape??shape;
    picker('shape').value=mode;
    for(const k of shapes)control(k).setAttribute('aria-pressed',k===mode);
    control('draw').setAttribute('aria-pressed',drawing);
    control('snap').setAttribute('aria-pressed',snap);
    control('prev').disabled=count===0||selected===0;
    control('next').disabled=count===0||selected===count-1;
    control('remove').disabled=!p;
    control('clear').disabled=!count;
    picker('preset').querySelector('[value=clear]').disabled=!count;
    $('.autopoints output').textContent=(p?selected+1:'–')+' / '+count;
    time.disabled=amount.disabled=!p;
    time.min=0;time.max=length;amount.min=lanes[key][2];amount.max=lanes[key][3];
    time.title=t('Quarter-note beats from the start of the song','从乐曲开头计算的四分音符拍数');
    amount.title=amount.min+' … '+amount.max;
    if(p){
      time.value=round(p.beat);amount.value=round(p.value);
      level.textContent=formatValue(p.value);
    }
    canvas.setAttribute('aria-label',laneName(key)+' · '+(p?round(p.beat)+' · '+formatValue(p.value):help));
  }
  function controls(){
    for(const [i,k] of channels.entries()){
      const el=$(`[data-lane="${k}"]`),count=curves[k]?.length??0;
      el.setAttribute('aria-pressed',k===key);
      el.querySelector('b').textContent=count||'';
      picker('channel').options[i].text=laneName(k)+(count?' · '+count:'');
    }
    picker('channel').value=key;
    root.style.setProperty('--auto-tint',lanes[key][4]);
    history();fields();cursor();schedule();
  }
  function change(list,next=-1){
    const old=curves[key]??[];
    if(list.length>MAX){
      selected=-1;message(t('Up to 8,192 points per channel.','每个通道最多 8,192 个点。'));controls();return;
    }
    if(JSON.stringify(old)!==JSON.stringify(list)){
      const draft={...curves};
      if(list.length)draft[key]=list;else delete draft[key];
      if(commit(structuredClone(draft))===false){selected=-1;controls();return;}
      curves=draft;
    }
    if(dead)return;
    selected=next;controls();
  }
  function channel(k){
    key=k;selected=-1;shape=k==='sustain'?'hold':'linear';
    plot();controls();
  }
  function applyShape(mode){
    shape=mode;
    const p=active();
    if(!p){fields();return;}
    const list=points().slice();
    list[selected]={...p,shape:mode};
    change(list,selected);
  }
  function choose(index){
    selected=clamp(index,-1,points().length-1);
    const p=active();
    if(p){
      shape=p.shape;
      if(p.beat<chart.start||p.beat>chart.end){origin=windowFor(p.beat);plot();}
    }
    fields();cursor();schedule();
  }
  function add(){
    const list=points().slice();
    const q=clamp(beat,chart.start,chart.end);
    const at=snap?Math.round(q*4)/4:round(q);
    const existing=list.findIndex(p=>Math.abs(p.beat-at)<EPS);
    if(existing>=0){choose(existing);return;}
    const index=insert(list,{beat:at,value:valueAt(list,at,base()),shape});
    change(list,index);
  }
  function remove(){
    if(!active())return;
    const list=points().slice();
    list.splice(selected,1);change(list,Math.min(selected,list.length-1));
  }
  function clear(open){
    confirm.hidden=!open;
    for(const el of root.children)if(el!==confirm)el.inert=open;
    if(open){
      $('strong').textContent=t('Clear all '+laneName(key)+' automation on this track?','清空此音轨的全部「'+laneName(key)+'」自动化？');
      control('cancel').focus();
    }else canvas.focus({preventScroll:true});
  }
  function preset(op){
    if(!op)return;
    if(op==='clear'){clear(true);return;}
    const {lo,hi,start,end}=chart,list=points().filter(p=>p.beat<start||p.beat>end);
    const normal=base(),peak=key==='volume'?Math.max(.8,normal):hi;
    // Keep a guard point on either side of a zoomed edit, as in Automation3.swift.
    for(const at of [start-1/960,end+1/960]){
      if(at<0||at>length||list.some(p=>Math.abs(p.beat-at)<EPS))continue;
      const index=lower(points(),at);
      insert(list,{beat:at,value:valueAt(points(),at,normal),shape:points()[index-1]?.shape??'linear'});
    }
    const index=insert(list,{beat:start,value:op==='flat'?normal:op==='rise'?lo:peak,shape:'smooth'});
    insert(list,{beat:end,value:op==='flat'?normal:op==='rise'?peak:lo,shape:'linear'});
    change(list,index);
  }
  function editField(field){
    const p=active(),n=field.valueAsNumber;
    if(!p||!Number.isFinite(n)||n<Number(field.min)||n>Number(field.max)){
      message(t('Enter a number from ','数值范围 ')+field.min+' – '+field.max);fields();return;
    }
    const list=points().slice();
    if(field===time){
      list.splice(selected,1);
      if(list.some(k=>Math.abs(k.beat-n)<EPS)){
        message(t('A point already exists at this beat.','该拍位已有控制点。'));fields();return;
      }
      const index=insert(list,{...p,beat:n});
      if(n<chart.start||n>chart.end){origin=windowFor(n);plot();}
      change(list,index);
    }else{
      list[selected]={...p,value:n};change(list,selected);
    }
  }
  function pointer(e){
    const r=canvas.getBoundingClientRect();
    const x=e.clientX-r.left,y=e.clientY-r.top;
    const {left,right,top,bottom,lo,hi,start,end}=chart;
    const at=start+(x-left)*(end-start)/(right-left);
    const v=lo+(bottom-y)*(hi-lo)/(bottom-top);
    return {x,y,q:clamp(snap?Math.round(at*4)/4:round(at),start,end),v:clamp(round(v),lo,hi)};
  }
  function down(e){
    if(stroke||e.button!==0)return;
    const p=pointer(e),{left,right,top,bottom,x,y}=chart;
    if(p.x<left-13||p.x>right+13||p.y<top-13||p.y>bottom+13)return;
    e.preventDefault();canvas.focus({preventScroll:true});
    if(e.isTrusted)canvas.setPointerCapture(e.pointerId);
    const list=points().slice();
    let pick=-1,best=e.pointerType==='touch'?23:13;
    if(!drawing){
      list.forEach((k,i)=>{
        const d=Math.hypot(x(k.beat)-p.x,y(k.value)-p.y);
        if(k.beat>=chart.start&&k.beat<=chart.end&&d<best){best=d;pick=i;}
      });
    }
    stroke={id:e.pointerId,list,origin:p,previous:selected,last:null};
    if(pick<0){
      pick=insert(list,{beat:p.q,value:p.v,shape});stroke.last=p.q;
    }
    selected=pick;fields();schedule();
  }
  function move(e){
    if(!stroke||stroke.id!==e.pointerId)return;
    const {x,y,q,v}=pointer(e);
    const {origin,list,last}=stroke;
    if(last===null&&Math.hypot(origin.x-x,origin.y-y)<3)return;
    if(drawing){
      const margin=(chart.end-chart.start)*1.5/(chart.right-chart.left);
      if(!snap&&q!==last&&Math.abs(q-last)<margin)return;
      const lo=Math.min(q,last),hi=Math.max(q,last);
      const begin=lower(list,lo+EPS),end=lower(list,hi-EPS);
      if(end>begin)list.splice(begin,end-begin);
      selected=insert(list,{beat:q,value:v,shape});
    }else{
      const low=Math.max(chart.start,(list[selected-1]?.beat??-1)+EPS);
      const high=Math.min(chart.end,(list[selected+1]?.beat??length+1)-EPS);
      const at=low>high?list[selected].beat:clamp(q,low,high);
      list[selected]={...list[selected],beat:at,value:v};
    }
    stroke.last=q;fields();schedule();
  }
  function end(cancel=false){
    if(!stroke)return;
    const {list,previous,id}=stroke;stroke=null;
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    if(cancel)choose(previous);
    else change(list,selected);
  }
  on(canvas,'pointerdown',down);
  on(canvas,'pointermove',move);
  for(const event of ['pointerup','pointercancel','lostpointercapture']){
    on(canvas,event,e=>{if(e.pointerId===stroke?.id)end(event!=='pointerup');});
  }
  on(window,'blur',()=>end(true));
  on(document,'visibilitychange',()=>{if(document.hidden)end(true);});
  on(canvas,'contextmenu',e=>e.preventDefault());
  on(root,'change',e=>{
    if(stroke)end(true);
    const el=e.target;
    if(el.dataset.autoField)editField(el);
    switch(el.dataset.autoSelect){
      case 'channel':channel(el.value);break;
      case 'shape':applyShape(el.value);break;
      case 'preset':preset(el.value);el.value='';break;
      case 'zoom':zoom=Number(el.value);origin=windowFor(beat);selected=-1;plot();break;
    }
  });
  on(root,'click',e=>{
    const el=e.target.closest('button');
    if(!el||el.disabled)return;
    if(stroke)end(true);
    const {lane,auto}=el.dataset;
    if(lane){channel(lane);return;}
    if(shapes.includes(auto)){applyShape(auto);return;}
    switch(auto){
      case 'back':close();break;
      case 'play':play();break;
      case 'undo':undo();break;
      case 'redo':redo();break;
      case 'add':add();break;
      case 'remove':remove();break;
      case 'draw':drawing=!drawing;choose(-1);break;
      case 'snap':snap=!snap;fields();schedule();break;
      case 'clear':clear(true);break;
      case 'cancel':clear(false);break;
      case 'confirm':clear(false);change([]);break;
      case 'prev':choose(selected<0?points().length-1:selected-1);break;
      case 'next':choose(selected+1);break;
      case 'left':case 'right':
        origin=clamp(origin+(auto==='left'?-1:1)*zoom*4,0,length-zoom*4);
        selected=-1;plot();break;
    }
  });
  on(root,'keydown',e=>{
    if(e.key==='Escape'){
      if(stroke)end(true);
      else if(!confirm.hidden)clear(false);
      else if(e.target.dataset.autoField){fields();e.target.blur();}
      else return;
    }else if(e.key==='Enter'&&e.target.dataset.autoField)e.target.blur();
    else if(e.target===canvas&&!stroke){
      switch(e.key){
        case 'ArrowLeft':choose(selected<=0?points().length-1:selected-1);break;
        case 'ArrowRight':choose((selected+1)%Math.max(1,points().length));break;
        case 'Delete':case 'Backspace':remove();break;
        case 'Enter':add();break;
        default:return;
      }
    }else return;
    e.stopPropagation();e.preventDefault();
  });
  const observer=new ResizeObserver(()=>{
    if(dead)return;
    if(chart&&chart.w===canvas.clientWidth&&chart.h===canvas.clientHeight)return;
    end(true);plot();
  });
  host.append(root);observer.observe(canvas);
  plot();controls();update(beat,false);
  return {
    update,
    destroy(){
      if(dead)return;
      dead=true;abort.abort();observer.disconnect();cancelAnimationFrame(raf);
      clearTimeout(timeout);stroke=null;root.remove();
    }
  };
}

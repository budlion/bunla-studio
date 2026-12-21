// SPDX-License-Identifier: Apache-2.0
// The engine owns the signal and the editor owns history. The console only keeps
// view state and a transient value for the current gesture.
import {icon,escape as esc,color,clamp} from './ui.js';
import {trackName} from './views.js';
import {defaultHalls,defaultMaster,setRoomCue} from './score.js';
import {sceneAt,sceneControls} from './scenes.js';

const savedViews=new WeakMap();
const percent=n=>Math.round(n*100)+'%';
const signed=n=>(n>0?'+':'')+n.toFixed(1);
const number=i=>String(i+1).padStart(2,'0');
const db=n=>n>0?signed(20*Math.log10(n)):'−∞';
const replace=(list,i,value)=>list.map((entry,j)=>i===j?value:entry);
const spaces=[
  ['Wood room','木质琴房',.35,.09,.65,.055],
  ['Chamber','室内乐厅',.46,.24,.51,.135],
  ['Concert hall','音乐厅',.46,.38,.46,.18],
  ['Valley','山谷长响',.52,.66,.64,.39],
  ['Cathedral','穹顶教堂',.53,.91,.38,.52]
].map(([en,zh,mix,decay,damping,predelay])=>({en,zh,hall:{enabled:true,mix,decay,damping,predelay,legacy:false}}));

export function mountMixer({host,score,sel,t,commit,preview,select,fx,expand,wide,analyze,automate,beat=0,seek}){
  const names=score.tracks.map(tr=>trackName(tr));
  const tracks=score.tracks.map((tr,i)=>number(i)+' · '+names[i]);
  const rooms=[t('Room A','空间 A'),t('Room B','空间 B')];
  const master=t('Master','母带');
  const tabs=[['mix',t('Tracks','音轨')],['duck',t('Sidechain','侧链')],['rooms',t('Rooms','空间')],['master',master]];
  const eq=['highDB','midDB','lowDB'];
  const initialMaster=defaultMaster(),initialRooms=defaultHalls();
  const gain=(en,zh,min=-24,max=24)=>[t(en,zh),min,max,.1,signed,' dB'];
  const amount=(en,zh)=>[t(en,zh),0,1,.01,percent];
  const fields={
    volume:[t('Volume','音量'),0,1.5,.01,db,' dB'],
    pan:[t('Pan','声像'),-1,1,.01,v=>v===0?t('C','中'):(v<0?t('L','左'):t('R','右'))+Math.round(100*Math.abs(v))],
    highDB:gain('High','高频'),midDB:gain('Mid','中频'),lowDB:gain('Low','低频'),
    reverb:amount('Send A','发送 A'),sendB:amount('Send B','发送 B'),
    drive:amount('Drive','过载'),ducking:amount('Depth','深度'),
    mix:amount('Wet','湿声'),damping:amount('Damping','阻尼'),
    predelay:[t('Pre-delay','预延时'),0,1,.005,x=>Math.round(x*120)+' ms'],
    decay:[t('Decay','衰减'),0,1,.01,x=>(.4+x*5.6).toFixed(2)+' s'],
    gainDB:gain('Gain','增益',-60,24),threshold:gain('Threshold','阈值',-80,0),
    ceiling:gain('Ceiling','上限',-30,0),ratio:[t('Ratio','压缩比'),1,40,.1,x=>x.toFixed(1)+':1']
  };
  const brief={highDB:t('Hi','高'),midDB:t('Mid','中'),lowDB:t('Lo','低'),reverb:'A',sendB:'B'};
  const help=t('Drag up or down · Double-click to reset','上下拖动调节 · 双击复位');
  const view=savedViews.get(host)??{pane:'mix',offset:0};
  if(view.selected!==sel){view.offset=null;view.selected=sel;}
  savedViews.set(host,view);
  let current=score,gesture=null,latest=null,bank,readouts;
  let roomBeat=sceneAt(current.rooms,beat),scenePanel,playing=false;
  const controller=new AbortController();
  const on=(element,event,fn,capture=false)=>element.addEventListener(event,fn,{capture,signal:controller.signal});
  const root=document.createElement('div');
  root.className='mx-console';
  host.replaceChildren(root);
  const automation=t('Automation','自动化');
  const curve='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M2 18h3m4 0c7 0 3-12 8-12m4 0h1"/><circle cx="7" cy="18" r="2.2"/><circle cx="19" cy="6" r="2.2"/></svg>';
  const zoom=wide?t('Show timeline','显示时间线'):t('Expand mixer','放大混音台');
  root.innerHTML='<div class="mx-head"><div class="mx-pages">'+tabs.map(([id,name])=>
    `<button type="button" data-pane="${id}">${name}</button>`).join('')+
    `</div><small>${help}</small>
      <div class="mx-browse" hidden>
        ${button('previous',t('Previous channels','上一组音轨'),icon('left',16))}
        ${button('next',t('Next channels','下一组音轨'),icon('right',16))}
      </div>
      ${automate?button('automate',automation+' · '+tracks[sel],curve+'<span>'+automation+'</span>',sel):''}
      <button type="button" data-mx="expand" aria-label="${zoom}" title="${zoom}" aria-pressed="${wide}">${icon(wide?'shrink':'expand',17)}</button></div><div class="mx-body"></div>`;
  const body=root.querySelector('.mx-body');

  function adjust(track,patch){
    return {...current,tracks:replace(current.tracks,track,{...current.tracks[track],...patch})};
  }
  function room(index){
    if(index===0&&roomBeat!==null)return current.rooms.find(c=>c.beat===roomBeat).hall;
    return (current.halls??initialRooms)[index];
  }
  function changeRoom(index,patch){
    const halls=current.halls??initialRooms;
    const hall={...room(index),...patch,legacy:false};
    if(index===0&&roomBeat!==null){
      return {...current,rooms:current.rooms.map(c=>c.beat===roomBeat?{...c,hall}:c)};
    }
    return {...current,halls:replace(halls,index,hall)};
  }
  function edited(input,value){
    const {scope,mix,index}=input.dataset,patch={[mix]:value};
    if(scope==='master')return {...current,master:{...initialMaster,...current.master,...patch}};
    return scope==='room'?changeRoom(+index,patch):adjust(+index,patch);
  }
  function button(action,label,html,index='',pressed){
    return `<button type="button" data-mx="${action}" data-index="${index}" aria-label="${esc(label)}" title="${esc(label)}" ${pressed===undefined?'':'aria-pressed="'+pressed+'"'}>${html}</button>`;
  }
  function range(field,index,style='knob',scope='track',disabled=false){
    const [name,min,max,step]=fields[field];
    let value=current.tracks[index]?.[field]??0;
    let who=tracks[index],reset=field==='volume'?1:0;
    if(scope==='master'){
      who=master;reset=initialMaster[field];value=current.master?.[field]??reset;
    }else if(scope==='room'){
      who=rooms[index];reset=initialRooms[index][field];value=room(index)[field];
    }
    const limits=scope==='track'&&eq.includes(field)?[-18,18]:[min,max];
    const text=esc(who+' · '+name);
    const shows=scope==='track'?brief[field]??name:name;
    const scale=style==='fader'?'<i class="mx-rail"><b></b><i></i><em></em></i>':'<i></i>';
    return `<label class="mx-control mx-${style} mx-${field}">
      ${scale}<span>${shows}</span><output aria-hidden="true"></output>
      <input type="range" data-mix="${field}" data-index="${index}" data-scope="${scope}" data-reset="${reset}" min="${limits[0]}" max="${limits[1]}" step="${step}" value="${value}" aria-label="${text}" aria-orientation="${style==='line'?'horizontal':'vertical'}" ${disabled?'disabled':''}>
    </label>`;
  }
  function draw(input){
    const label=input.parentNode,k=input.dataset.mix,v=input.valueAsNumber;
    const [,,,,format,suffix='']=fields[k],min=+input.min,max=+input.max;
    const unit=format(v)+suffix,fraction=k==='volume'?Math.sqrt(v/max):(v-min)/(max-min);
    const zero=clamp(-min/(max-min),0,1);
    label.style.setProperty('--fill',fraction*100+'%');
    label.style.setProperty('--angle',(fraction*270-135)+'deg');
    label.style.setProperty('--from',Math.min(zero,fraction)*270+'deg');
    label.style.setProperty('--to',Math.max(zero,fraction)*270+'deg');
    label.querySelector('output').textContent=label.classList.contains('mx-fader')?unit:format(v);
    input.setAttribute('aria-valuetext',unit);
    input.title=input.getAttribute('aria-label')+' '+unit+' · '+help;
  }

  // Meter data is linear sample peak amplitude, never inferred from note events.
  function meter(id,name){
    return `<i class="mx-vu" role="meter" aria-label="${esc(name+' · '+t('Peak','峰值'))}" aria-valuemin="-60" aria-valuemax="0" aria-valuenow="-60" data-vu="${id}"><b></b></i>`;
  }
  function meters(data){
    latest=data;
    for(const node of readouts){
      const id=node.dataset.vu;
      const value=(id==='left'||id==='right'?data?.[id]:data?.tracks?.[+id])||0;
      const level=clamp(Math.round(20*Math.log10(value)),-60,0);
      if(node.getAttribute('aria-valuenow')!==String(level)){
        node.firstElementChild.style.transform='scaleY('+(-level/60)+')';
        node.setAttribute('aria-valuenow',level);
        node.setAttribute('aria-valuetext',level+' dBFS');
      }
    }
  }
  function title(i){
    const voice=current.tracks[i].voice;
    return button('select',t('Select ','选择 ')+tracks[i],
      `<b>${number(i)}</b>${icon(voice,16)}<span>${esc(names[i])}</span>`,i,sel===i);
  }
  function strip(tr,i){
    const effects=t('Effects','效果器')+' · '+tracks[i];
    return `<article class="strip-card mx-strip" aria-label="${esc(tracks[i])}" style="--tone:${color[tr.voice]}" data-channel="${i}" data-selected="${sel===i}" data-inserts="${!!tr.rig?.pedals.length&&!tr.rig.bypass}">
      <header>${title(i)}${button('fx',effects,'FX',i)}</header>
      <div class="mx-panel">
        <div class="mx-volume-rail">${range('volume',i,'fader')}${meter(i,tracks[i])}</div>
        <div class="mx-knobs">${['pan','highDB','reverb','midDB','sendB','lowDB'].map(key=>range(key,i)).join('')}</div>
      </div>
      <section class="mx-routing">${sourceControls(tr,i)}</section>
      <footer>${button('mute',t('Mute ','静音 ')+tracks[i],'M',i,tr.mute)}
      ${button('solo',t('Solo ','独奏 ')+tracks[i],'S',i,tr.solo)}${range('drive',i,'line')}</footer>
    </article>`;
  }
  function output(){
    const active=!!current.master;
    return `<article class="mx-output">
      <header>${button('open-master',t('Master settings','母带设置'),icon('mixer',15)+master)}</header>
      <div class="mx-stereo">
        ${range('gainDB',0,'fader','master')}
        <div class="mx-levels">
          ${meter('left',t('Left','左声道'))}${meter('right',t('Right','右声道'))}
          <div aria-hidden="true">${[0,6,12,24,36,48,60].map(n=>`<i style="top:${n/60*100}%">${n?'−'+n:'0'}</i>`).join('')}</div>
          <span>L R</span>
        </div>
      </div>
      <footer>${button('process',t('Master processing','母带处理'),active?t('Master on','已启用'):t('Standard','标准'),'',active)}</footer>
    </article>`;
  }
  function sourceControls(tr,i){
    const source=tr.sidechain;
    const choice=`<option value="">${t('Off','关闭')}</option>`+tracks.map((n,j)=>j===i?'':`<option value="${j}" ${source===j?'selected':''}>${esc(n)}</option>`).join('');
    return `<label>${t('Source','来源')}<select aria-label="${esc(tracks[i]+' · '+t('Sidechain source','侧链来源'))}" data-source="${i}">${choice}</select></label>
          ${range('ducking',i,'line','track',source==null)}`;
  }
  function sidechain(){
    return `<div class="mx-sheet mx-duck">
      <p>${t('Lower a track when its source plays. Choose a different track to trigger it.','来源音轨发声时，自动降低目标音轨的音量。选择另一轨触发。')}</p>
      ${current.tracks.map((tr,i)=>{
        return `<article style="--tone:${color[tr.voice]}">
          ${title(i)}${sourceControls(tr,i)}
        </article>`;
      }).join('')}
    </div>`;
  }
  function roomPanel(){
    const halls=[room(0),room(1)];
    return `<div class="mx-sheet mx-rooms">
      <div class="mx-guide"><p>${t('Send tracks to A or B. Scenes change Room A at the chosen beat.','将各轨发送至 A 或 B。空间 A 会在指定的拍位切换场景。')}</p>
        ${button('rooms',t('Custom rooms','自定义空间'),t('Custom rooms','自定义空间'),'',!!current.halls)}</div>
      <div class="mx-groups">${halls.map((hall,i)=>{
        const options=spaces.map(({en,zh,hall:settings},j)=>{
          const same=['decay','damping','predelay','mix'].every(k=>hall[k]===settings[k]);
          return `<option value="${j}" ${same?'selected':''}>${t(en,zh)}</option>`;
        }).join('');
        const preset=rooms[i]+' · '+t('Preset','预设');
        return `<article class="mx-room" style="--tone:${i?'#97ceff':'var(--mint)'}">
          <header>${button('room',rooms[i],rooms[i],i,hall.enabled)}
          <select aria-label="${preset}" data-room="${i}"><option disabled value="" selected>${t('Custom','自定')}</option>${options}</select>
          ${button('reset-room',t('Reset ','重置 ')+rooms[i],icon('undo',15),i)}</header>
          <div class="mx-rack">${['mix','decay','damping','predelay'].map(field=>range(field,i,'knob','room')).join('')}</div>
        </article>`;
      }).join('')}</div>
    </div>`;
  }
  function masterPanel(){
    const section=(name,keys)=>`<article><header>${name}</header><div class="mx-rack">${keys.map(k=>range(k,0,'knob','master')).join('')}</div></article>`;
    return `<div class="mx-sheet mx-master">
      <div class="mx-guide"><p>${t('Adjust a dial to enable processing. Switch back to Standard for the original mix.','调节旋钮即启用母带处理。切回标准模式可听原来的混音。')}</p>
      <div class="mx-master-actions">
        ${analyze?button('analyze',t('Analyze mix','分析混音'),icon('wave',15)+t('Analyze mix','分析混音')):''}
        ${button('reset-master',t('Reset master','重置母带'),icon('undo',15)+t('Reset','重置'))}
      </div></div>
      <div class="mx-groups">
        ${section(t('Equalizer · dB','均衡器 · dB'),[...eq].reverse())}
        ${section(t('Compressor & limiter','压缩器与限制器'),['threshold','ratio','ceiling'])}
      </div>
    </div>`;
  }

  // Keep complete strips in view when there is width for two or more.
  // Narrow phones intentionally show the start of the next track for swiping.
  const browse=root.querySelector('.mx-browse');
  function markEnds(){
    if(!bank)return;
    browse.firstElementChild.disabled=bank.scrollLeft<=1;
    browse.lastElementChild.disabled=bank.scrollLeft+bank.clientWidth>=bank.scrollWidth-1;
  }
  function fit(){
    if(!bank)return;
    const gap=parseFloat(getComputedStyle(bank).columnGap);
    const minimum=root.clientHeight>=420?220:188;
    const count=Math.floor((bank.clientWidth+gap)/(minimum+gap));
    if(count>=2)bank.style.setProperty('--channel-width',((bank.clientWidth+gap)/count-gap-.1)+'px');
    else bank.style.removeProperty('--channel-width');
    browse.hidden=bank.clientWidth>=bank.scrollWidth-1;
    markEnds();
  }
  const observer=new ResizeObserver(fit);
  observer.observe(root);
  on(body,'scroll',markEnds,true);
  function jump(when){
    // Seeking remounts the mixer. Keep the scene list in reach for keyboard users.
    seek(when);
    const picker=host.querySelector('[data-scene=edit]');
    picker?.focus({preventScroll:true});
    picker?.closest('.scene-strip').scrollIntoView({block:'nearest'});
  }
  function writeRoom(when,remove){
    if(gesture)return;
    const next=setRoomCue(current,when,remove?null:room(0));
    roomBeat=remove?sceneAt(next.rooms,beat):when;
    scenePanel=null;
    save(next);
    if(!remove&&!playing&&when!==beat)jump(when);
  }
  function roomScenes(){
    // Keep a manually chosen write position across dial and preset edits.
    if(scenePanel)scenePanel.refresh(current.rooms?.find(c=>c.beat===roomBeat));
    else scenePanel=sceneControls({label:t('Room A scenes','空间 A 场景'),heading:t('A · Scenes','空间 A 场景'),bars:current.bars,beat,
      cues:current.rooms,selected:roomBeat,seek:jump,write:writeRoom,
      summary:({hall})=>hall.enabled?percent(hall.mix)+' '+t('wet','湿声'):t('Off','关闭'),
      select:when=>{
        if(gesture)return;
        roomBeat=when;
        scenePanel=null;
        if(when!==null&&when!==beat)jump(when);
        else render();
      }});
    body.querySelector('.mx-room').after(scenePanel.root);
  }
  function render(){
    if(bank)view.offset=bank.scrollLeft;
    const last=body.contains(document.activeElement)?document.activeElement:null;
    const scroll=body.querySelector('.mx-sheet')?.scrollTop;
    const pane=view.pane;
    root.dataset.page=pane;
    for(const el of root.querySelectorAll('[data-pane]'))el.setAttribute('aria-pressed',el.dataset.pane===pane);
    const page=pane==='mix'?`<div class="mix-view">${current.tracks.map(strip).join('')}</div>`:
      pane==='duck'?sidechain():pane==='rooms'?roomPanel():masterPanel();
    body.innerHTML=page+output();
    if(pane==='rooms')roomScenes();
    for(const input of body.querySelectorAll('input'))draw(input);
    readouts=body.querySelectorAll('[data-vu]');
    meters(latest);
    bank=body.querySelector('.mix-view');
    browse.hidden=!bank;
    if(bank){
      fit();
      const selected=bank.children[sel];
      bank.scrollLeft=view.offset??(selected?selected.offsetLeft-(bank.clientWidth-selected.clientWidth)/2:0);
    }
    markEnds();
    if(scroll&&last)body.querySelector('.mx-sheet')?.scrollTo(0,scroll);
    if(last){
      const same=[...body.querySelectorAll('input,button,select')].find(el=>el.tagName===last.tagName
        && Object.keys(last.dataset).every(key=>el.dataset[key]===last.dataset[key]));
      if(same?.disabled&&same.dataset.scene)body.querySelector('[data-scene=edit]').focus({preventScroll:true});
      else same?.focus({preventScroll:true});
    }
  }
  function save(next,refresh=true){
    current=next;
    commit(next);
    if(refresh&&!controller.signal.aborted)render();
  }
  function switchTo(pane){
    scenePanel=null;
    if(pane==='rooms')roomBeat=sceneAt(current.rooms,beat);
    view.pane=pane;
    render();
  }
  let bypassedMaster,bypassedRooms;
  on(root,'click',e=>{
    const el=e.target.closest('button');
    if(!el||gesture)return;
    if(el.dataset.pane)return switchTo(el.dataset.pane);
    const action=el.dataset.mx,i=+el.dataset.index;
    const next={...current};
    switch(action){
      case 'previous':case 'next':{
        const direction=action==='next'?1:-1;
        const step=bank.children[1].offsetLeft-bank.children[0].offsetLeft;
        const count=Math.max(1,Math.round(bank.clientWidth/step));
        return bank.scrollBy({left:step*count*direction,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
      }
      case 'expand':return expand();
      case 'select':return select(i);
      case 'fx':return fx(i);
      case 'open-master':return switchTo('master');
      case 'analyze':return analyze();
      case 'automate':return automate(sel);
      case 'mute':case 'solo':{
        const value=!current.tracks[i][action];
        el.setAttribute('aria-pressed',value);
        return save(adjust(i,{[action]:value}),false);
      }
      case 'process':
        if(current.master){bypassedMaster=current.master;delete next.master;}
        else next.master=bypassedMaster??defaultMaster();
        return save(next);
      case 'rooms':
        if(current.halls){bypassedRooms=current.halls;delete next.halls;}
        else next.halls=bypassedRooms??defaultHalls();
        return save(next);
      case 'room':return save(changeRoom(i,{enabled:!room(i).enabled}));
      case 'reset-room':return save(changeRoom(i,initialRooms[i]));
      case 'reset-master':return save({...current,master:defaultMaster()});
    }
  });
  on(root,'change',e=>{
    e.stopPropagation();
    const el=e.target;
    if(el.dataset.source!==undefined){
      const i=+el.dataset.source;
      if(el.value===''){
        const next=adjust(i,{});
        delete next.tracks[i].sidechain;delete next.tracks[i].ducking;
        return save(next);
      }
      return save(adjust(i,{sidechain:+el.value,ducking:current.tracks[i].ducking||.4}));
    }
    if(el.dataset.room!==undefined)return save(changeRoom(+el.dataset.room,spaces[+el.value].hall));
    if(el.dataset.mix&&!gesture)finish(el,el.valueAsNumber);
  });
  function finish(input,value){
    input.value=value;
    draw(input);
    const next=edited(input,input.valueAsNumber),scope=input.dataset.scope;
    // Enabling a custom return or master changes the corresponding switch.
    save(next,(scope==='master'&&!current.master)||scope==='room');
  }
  on(root,'input',e=>{
    e.stopPropagation();
    if(!gesture&&e.target.dataset.mix)draw(e.target);
  });
  on(root,'keydown',e=>{
    const input=e.target;
    if(!input.dataset.mix||e.ctrlKey||e.metaKey||e.altKey)return;
    const delta={ArrowDown:-1,ArrowLeft:-1,ArrowUp:1,ArrowRight:1,PageDown:-10,PageUp:10}[e.key];
    const absolute={Home:input.min,End:input.max,Enter:input.dataset.reset}[e.key];
    if(delta===undefined&&absolute===undefined)return;
    e.preventDefault();
    if(!gesture)finish(input,absolute??input.valueAsNumber+delta*Number(input.step));
  });

  // Drag vertically, with a square-root taper and a unity notch matching Volume3.
  // Capturing on the actual input keeps touch releases outside the desk reliable.
  // Native range inputs also consume touchstart independently of Pointer
  // Events, which would otherwise jump to the finger's horizontal coordinate.
  root.addEventListener('touchstart',e=>{
    if(e.target.dataset.mix&&e.cancelable)e.preventDefault();
  },{passive:false,signal:controller.signal});
  on(root,'pointerdown',e=>{
    const input=e.target;
    if(!input.dataset.mix||input.disabled||e.button!==0)return;
    e.preventDefault();
    if(gesture)return;
    input.focus({preventScroll:true});
    input.setPointerCapture(e.pointerId);
    const box=input.getBoundingClientRect();
    const rail=input.parentElement.querySelector('.mx-rail');
    const travel=rail?Math.max(1,rail.clientHeight):130;
    const swipe=e.pointerType==='touch'&&input.closest('.mx-strip')&&!input.closest('.mx-line');
    gesture={id:e.pointerId,input,box,travel,x:e.clientX,y:e.clientY,start:input.valueAsNumber,
      changed:false,axis:swipe?'pending':'adjust',left:bank?.scrollLeft};
  });
  function drag(e,release){
    if(!gesture||e.pointerId!==gesture.id)return;
    const {input,box,travel,x,y,start}=gesture;
    const min=Number(input.min),max=Number(input.max);
    const line=input.parentElement.classList.contains('mx-line'),volume=input.dataset.mix==='volume';
    const delta=y-e.clientY,dx=x-e.clientX;
    // A native range input consumes horizontal pans in some mobile browsers.
    // Lock the gesture once, so crossing the bank never nudges a dial.
    if(gesture.axis==='pending'){
      if(Math.max(Math.abs(delta),Math.abs(dx))<7)return;
      gesture.axis=Math.abs(dx)>Math.abs(delta)?'pan':'adjust';
    }
    if(gesture.axis==='pan'){
      bank.classList.add('mx-panning');
      bank.scrollLeft=gesture.left+dx;
      return;
    }
    if(!gesture.changed&&Math.abs(line?x-e.clientX:delta)<2){
      if(!release||!line)return;
    }
    let value;
    if(line)value=min+clamp((e.clientX-box.left)/box.width,0,1)*(max-min);
    else if(volume){
      const level=clamp(Math.sqrt(start/max)+delta/travel,0,1);
      value=level*level*max;
      if(Math.abs(value-1)<.018)value=1;
    }else{
      value=start+delta*(max-min)/travel;
      if(min<0&&Math.abs(value)<(max-min)/160)value=0;
    }
    const prior=input.valueAsNumber;
    input.value=value;
    if(input.valueAsNumber===prior)return;
    gesture.changed=true;
    draw(input);
    if(!release)preview(edited(input,input.valueAsNumber));
  }
  on(root,'pointermove',e=>drag(e,false));
  function cancel(e){
    if(!gesture||(e?.pointerId!==undefined&&gesture.id!==e.pointerId))return;
    const {input,start,changed}=gesture;
    gesture=null;
    bank?.classList.remove('mx-panning');
    if(changed){input.value=start;draw(input);preview(current);}
  }
  let tap;
  on(root,'pointerup',e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    drag(e,true);
    const {input,start,changed,axis,x,y}=gesture;
    gesture=null;
    if(axis==='pan')bank.classList.remove('mx-panning');
    // Some touch browsers synthesize dblclick after two successive swipes.
    // Only two taps on the same unmoved control should reset its value.
    const previous=tap;
    tap=null;
    if(!changed){
      if(axis==='pan'||Math.hypot(x-e.clientX,y-e.clientY)>5)return;
      if(previous?.input===input&&e.timeStamp-previous.time<400)finish(input,input.dataset.reset);
      else tap={input,time:e.timeStamp};
      return;
    }
    if(input.valueAsNumber===start)preview(current);
    else finish(input,input.valueAsNumber);
  });
  for(const type of ['lostpointercapture','pointercancel'])on(root,type,cancel);
  on(window,'blur',cancel);
  on(document,'visibilitychange',()=>{if(document.hidden)cancel();});
  render();
  return {meters,update(cursor,running){
    beat=cursor;
    playing=running;
    scenePanel?.update(beat);
  },destroy(){
    if(bank)view.offset=bank.scrollLeft;
    cancel();
    observer.disconnect();
    controller.abort();
    root.remove();
  }};
}

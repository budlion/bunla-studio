// SPDX-License-Identifier: Apache-2.0
// GuitarRig, Pedal and Cable in Sources/Guitar.swift and Sources/Routing.swift.
// This module is also imported by non-DOM code, including score validation.
export const FX_CATALOG = Object.freeze({
  gate:       ['Gate','噪声门','Thresh Hold Release','阈值 保持 释放',[.35,.15,.38],'#9ec7eb'],
  compressor: ['Compressor','压缩','Comp Attack Gain','压缩 起音 补偿',[.46,.23,.36],'#86dbff'],
  wah:        ['Auto Wah','自动哇音','Rate Depth Q','速率 扫幅 共鸣',[.3,.8,.42],'#ffc97e'],
  overdrive:  ['Overdrive','过载','Drive Tone Level','驱动 音色 电平',[.42,.56,.52],'#ffda7b'],
  distortion: ['Distortion','失真','Gain Tone Level','增益 音色 电平',[.58,.53,.46],'#ffad80'],
  fuzz:       ['Fuzz','法兹','Fuzz Bias Level','绒度 偏置 电平',[.54,.58,.43],'#ff99a1'],
  amp:        ['Amp','音箱','Gain Cab Master','前级 箱体 主音量',[.36,.55,.55],'#ff9ebd'],
  eq:         ['EQ','均衡','Bass Mid High','低频 中频 高频',[.5,.5,.5],'#86e8cb'],
  chorus:     ['Chorus','合唱','Rate Depth Mix','速率 深度 混合',[.23,.53,.32],'#82def3'],
  flanger:    ['Flanger','镶边','Rate Regen Mix','速率 反馈 混合',[.1,.42,.42],'#c1a5ff'],
  tremolo:    ['Tremolo','颤音','Rate Depth Shape','速率 深度 波形',[.32,.54,.2],'#ffc99c'],
  delay:      ['Delay','延迟','Time Repeat Mix','时间 反馈 混合',[.32,.34,.21],'#abc5ff'],
  reverb:     ['Reverb','混响','Decay Tone Mix','时长 明暗 混合',[.52,.6,.25],'#83ebdc']
});
export const FX_KINDS=Object.freeze(Object.keys(FX_CATALOG));
export const FX_SOURCES=Object.freeze(['electric','muted','steel','nylon']);
export const MAX_PEDALS=12;
export const MAX_CABLES=91;
export const POSITION_LIMIT=100000;

function check(condition){
  if(!condition)throw new TypeError('Invalid pedal graph');
}
function object(value){
  check(value!==null&&typeof value==='object'&&!Array.isArray(value));
  return value;
}
function number(value,lo=0,hi=1){
  check(Number.isFinite(value)&&value>=lo&&value<=hi);
  return value;
}
function bool(value){
  check(typeof value==='boolean');
  return value;
}
function uuid(value){
  check(typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value));
  return value.toUpperCase();
}
function newID(){
  if(globalThis.crypto?.randomUUID)return crypto.randomUUID().toUpperCase();
  const data=crypto.getRandomValues(new Uint8Array(16));
  data[6]=(data[6]&15)|64;
  data[8]=(data[8]&63)|128;
  const hex=Array.from(data,n=>n.toString(16).padStart(2,'0')).join('');
  return uuid([hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-'));
}
function pedal(p){
  const {id,kind,on,values}=object(p);
  check(FX_KINDS.includes(kind)&&Array.isArray(values)&&values.length===3);
  return {id:uuid(id),kind,on:bool(on),values:Array.from(values,x=>number(x))};
}
export function makePedal(kind,values,on=true){
  check(FX_KINDS.includes(kind));
  return pedal({id:newID(),kind,on,values:values??FX_CATALOG[kind][4]});
}
export function blankRig(source='electric'){
  check(FX_SOURCES.includes(source));
  return {source,bypass:false,output:.5,pedals:[],positions:{}};
}

const cable=(from,to,gainDB=0,mute=false)=>({from,to,gainDB,mute});
export function rigEdges(rig){
  // An explicit empty link array means silence. An absent array is a serial path.
  if(rig.links!=null)return rig.links.map(w=>cable(w.from,w.to,w.gainDB,w.mute));
  const ids=['in',...rig.pedals.map(p=>p.id),'out'];
  return ids.slice(1).map((to,i)=>cable(ids[i],to));
}
export function rigOrder(rig){
  // Keep the same topological tie break as native, including isolated pedals
  // and muted wires. Reconnecting or unmuting must never expose a cycle.
  const todo=rig.pedals.map(p=>p.id),order=['in'],edges=rigEdges(rig);
  while(todo.length){
    const i=todo.findIndex(id=>!edges.some(w=>w.to===id&&!order.includes(w.from)));
    check(i!==-1);
    order.push(...todo.splice(i,1));
  }
  return [...order,'out'];
}
export function normalizeRig(raw){
  const {source,bypass,output,pedals,positions,links}=object(raw);
  check(Array.isArray(pedals)&&pedals.length<=MAX_PEDALS&&FX_SOURCES.includes(source));
  const rig={source,bypass:bool(bypass),output:number(output),pedals:Array.from(pedals,pedal),positions:{}};
  const ids=new Set(['in','out',...rig.pedals.map(p=>p.id)]);
  check(ids.size===pedals.length+2);
  function endpoint(id){
    const key=id==='in'||id==='out'?id:uuid(id);
    check(ids.has(key));
    return key;
  }
  const points=Object.entries(object(positions??{}));
  check(points.length<=ids.size);
  for(const [id,value] of points){
    const key=endpoint(id),{x,y}=object(value);
    check(!Object.hasOwn(rig.positions,key));
    rig.positions[key]={x:number(x,-POSITION_LIMIT,POSITION_LIMIT),y:number(y,-POSITION_LIMIT,POSITION_LIMIT)};
  }
  if(links!=null){
    check(Array.isArray(links)&&links.length<=MAX_CABLES);
    const routes=new Set();
    rig.links=Array.from(links,item=>{
      const wire=object(item),from=endpoint(wire.from),to=endpoint(wire.to);
      const pair=from+'>'+to;
      check(from!=='out'&&to!=='in'&&from!==to&&!routes.has(pair));
      routes.add(pair);
      return cable(from,to,number(wire.gainDB??0,-60,12),bool(wire.mute??false));
    });
    rigOrder(rig);
  }
  return rig;
}

// Each preset creates new IDs rather than reusing the previous pedal's delay state.
export const RIG_PRESETS=Object.freeze({
  crunch:['British Crunch','英式摇滚'],heavy:['Heavy Rhythm','重型节奏'],
  blues:['Blues Lead','布鲁斯主音'],fuzz:['Garage Fuzz','车库法兹'],
  clean:['Clean Chorus','清音合唱'],muted:['Muted Funk','闷音律动'],
  acoustic:['Acoustic','原声钢弦'],nylon:['Recital','古典琴房'],
  direct:['Direct','直通清音'],parallel:['Parallel','并联示例']
});
const recipes={
  crunch:[['overdrive',[.33,.58,.61]],['amp',[.42,.6,.63]],['eq',[.46,.56,.52]],
    ['delay',[.27,.26,.14],false],['reverb',[.24,.62,.14]]],
  heavy:[['gate'],['distortion'],['amp',[.42,.45,.6]],['eq',[.61,.35,.62]]],
  blues:[['compressor'],['overdrive',[.24,.46,.46]],['amp'],['delay',[.34,.42,.25]],['reverb']],
  fuzz:[['fuzz'],['amp',[.2,.6,.62]],['tremolo',[.38,.25,.3]]],
  clean:[['compressor'],['chorus'],['reverb']],
  muted:[['compressor'],['wah'],['amp',[.1,.75,.55]]],
  acoustic:[['compressor',[.2,.34,.13]],['reverb',[.38,.5,.2]]],
  nylon:[['eq',[.56,.48,.46]],['reverb',[.6,.51,.26]]],
  direct:[],
  parallel:[['overdrive'],['amp'],['chorus'],['delay'],['reverb']]
};
export function rigPreset(name='crunch'){
  check(Object.hasOwn(recipes,name));
  const rig=blankRig(({muted:'muted',acoustic:'steel',nylon:'nylon'})[name]??'electric');
  rig.pedals=recipes[name].map(args=>makePedal(...args));
  if(name==='parallel'){
    const [drive,amp,chorus,delay,reverb]=rig.pedals.map(p=>p.id);
    rig.links=[cable('in',drive),cable(drive,amp),cable('in',chorus),cable(chorus,delay),
      cable(amp,reverb),cable(delay,reverb),cable(reverb,'out')];
    for(const [id,x,y] of [['in',94,275],[drive,330,164],[amp,590,164],[chorus,330,386],
      [delay,590,386],[reverb,846,275],['out',1076,275]])rig.positions[id]={x,y};
  }
  return rig;
}

// Editing operations return independent validated drafts. Removing a pedal
// reconnects all its parents and children, retaining attenuation and mute.
export function addPedal(rig,kind){
  const next=normalizeRig(rig);
  check(next.pedals.length<MAX_PEDALS);
  const added=makePedal(kind);
  next.pedals.push(added);
  const last=next.links?.find(w=>w.to==='out');
  if(last){last.to=added.id;next.links.push(cable(added.id,'out'));}
  return next;
}
export function removePedal(rig,id){
  const next=normalizeRig(rig);
  check(next.pedals.some(p=>p.id===id));
  next.pedals=next.pedals.filter(p=>p.id!==id);
  delete next.positions[id];
  if(next.links){
    const wires=next.links;
    next.links=wires.filter(w=>w.from!==id&&w.to!==id);
    for(const a of wires.filter(w=>w.to===id)){
      for(const b of wires.filter(w=>w.from===id)){
        if(next.links.some(w=>w.from===a.from&&w.to===b.to))continue;
        const gain=Math.max(-60,Math.min(12,a.gainDB+b.gainDB));
        next.links.push(cable(a.from,b.to,gain,a.mute||b.mute));
      }
    }
  }
  return next;
}
export function movePedal(rig,id,delta){
  const next=normalizeRig(rig);
  const index=next.pedals.findIndex(p=>p.id===id);
  const other=next.pedals[index+delta]?.id;
  check(index>=0&&other&&Math.abs(delta)===1);
  const swap=key=>key===id?other:key===other?id:key;
  [next.pedals[index],next.pedals[index+delta]]=[next.pedals[index+delta],next.pedals[index]];
  next.positions=Object.fromEntries(Object.entries(next.positions).map(([key,p])=>[swap(key),p]));
  if(next.links)next.links=next.links.map(w=>({...w,from:swap(w.from),to:swap(w.to)}));
  return next;
}
export function patchRig(rig,from,to){
  return normalizeRig({...rig,links:[...rigEdges(rig),cable(from,to)]});
}

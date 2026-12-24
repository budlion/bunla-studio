// Web MIDI input only. A user gesture starts the session. Nothing is sent to
// MIDI outputs and no permission is requested during loading or offline setup.
import {DRUMS} from './score.js';
export function midiInput({down,up,drums,update,dialog=null}) {
  let access=null,serial=0;
  const held=new Map(),pedals=new Set(),ports=new Map();
  function release(id,time){
    if(!held.has(id))return;
    held.delete(id);up(id,time);
  }
  function reset(channel=null,keepPedal=false){
    for(const [id,key] of held)if(!channel||key.channel===channel)release(id);
    if(!keepPedal){if(channel)pedals.delete(channel);else pedals.clear();}
  }
  function read(port,data,time){
    if(document.hidden||!document.hasFocus())return;
    const allowed=typeof dialog==='function'?dialog():dialog;
    if(document.querySelector('dialog[open]')!==allowed)return;
    const [message,n,value]=data;
    if(!Number.isInteger(n)||!Number.isInteger(value)||n>127||value>127)return;
    const kind=message&240,channel=port+':'+(message&15),id='midi:'+channel+':'+n;
    if(kind===144&&value>0){
      if(drums()&&!DRUMS.includes(n))return;
      release(id,time);
      held.set(id,{channel,latched:false});down(id,n,value,time);
    }else if(kind===128||kind===144){
      if(pedals.has(channel)&&held.has(id)&&!drums())held.get(id).latched=true;
      else release(id,time);
    }else if(kind===176){
      if(n===64&&value>=64)pedals.add(channel);
      if(n===121||(n===64&&value<64)){
        pedals.delete(channel);
        for(const [id,key] of held)if(key.channel===channel&&key.latched)release(id,time);
      }
      if(n===120||n===123)reset(channel);
    }
  }
  function refresh(){
    const available=new Set([...access.inputs.values()].filter(p=>p.state!=='disconnected'));
    for(const [port,listener] of ports)if(!available.has(port)){
      port.removeEventListener('midimessage',listener);
      ports.delete(port);
      for(let ch=0;ch<16;ch++)reset(port.id+':'+ch);
    }
    for(const port of available)if(!ports.has(port)){
      const listener=event=>read(port.id,event.data,event.timeStamp);
      ports.set(port,listener);port.addEventListener('midimessage',listener);
    }
    update(ports.size);
  }
  function close(){
    serial++;reset();
    access?.removeEventListener('statechange',refresh);
    for(const [port,listener] of ports){
      port.removeEventListener('midimessage',listener);
      port.close?.()?.catch(()=>{});
    }
    ports.clear();access=null;update(null);
  }
  async function toggle(){
    if(access){close();return;}
    const attempt=++serial;
    const api=await navigator.requestMIDIAccess({sysex:false});
    if(attempt!==serial)return;
    access=api;
    access.addEventListener('statechange',refresh);refresh();
  }
  return {toggle,close,reset};
}

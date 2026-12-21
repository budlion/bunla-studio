// SPDX-License-Identifier: Apache-2.0
// Keep the edit target fixed during playback. The destination follows the
// clock until the musician chooses a different bar or beat.
import {icon,t,lang} from './ui.js';
import {describe,MAX_CUES,ScoreError} from './score.js';

export const sceneAt=(cues,beat)=>cues?.findLast(c=>c.beat<=beat)?.beat??null;
const barOf=beat=>Math.floor(beat/4)+1;
const beatOf=beat=>1+beat%4;
const number=n=>String(n).padStart(2,'0');
const format=beat=>Number.isInteger(beat*4)?
  number(barOf(beat))+'.'+(1+Math.floor(beat%4))+'.'+(1+beat%1*4):
  number(barOf(beat))+' · '+Number(beatOf(beat).toFixed(6));
const option=(value,text)=>`<option value="${value}">${text}</option>`;
const button=(id,label,symbol)=>`<button type="button" data-scene="${id}" title="${label}" aria-label="${label}">${icon(symbol,17)}</button>`;

export function sceneControls({label,heading=label,bars,beat,cues=[],selected,summary,select,seek,write}){
  const root=document.createElement('div');
  root.className='scene-strip';
  root.setAttribute('role','group');
  root.setAttribute('aria-label',label);
  const base=t('Base','基础设置');
  const caption=selected===null?(cues.length?base:t('Scenes','场景')):format(selected);
  const options=Array.from({length:16},(_,i)=>option(1+i/4,1+i/4)).join('');
  const places=new Set(cues.map(c=>c.beat));
  root.innerHTML=`
    <div class="scene-edit">
      <label>${heading}
        <select data-scene="edit" aria-label="${label} · ${t('Edit','编辑')}">
          ${option('base',base)}
          ${cues.map(c=>option(c.beat,format(c.beat)+' · '+summary(c))).join('')}
        </select>
      </label>
      ${button('jump',t('Jump to scene','跳转到场景'),'home')}
      ${button('remove',t('Remove scene','移除场景'),'trash')}
    </div>
    <div class="scene-position">
      <label>${t('Bar','小节')}<select data-scene="bar">${Array.from({length:bars},(_,i)=>option(i+1,i+1)).join('')}</select></label>
      <label>${t('Beat','拍')}<select data-scene="beat">${options}</select></label>
      <button type="button" data-scene="write"></button>
    </div>
    <div class="scene-error" role="alert" hidden></div>`;
  const control=name=>root.querySelector(`[data-scene="${name}"]`);
  const edit=control('edit'),bar=control('bar'),part=control('beat');
  const save=control('write'),error=root.querySelector('.scene-error');
  const jump=control('jump'),remove=control('remove');
  edit.value=selected??'base';
  jump.disabled=remove.disabled=selected===null;
  let target,manual=false;
  function position(time){
    if(time===target)return;
    target=time;
    bar.value=barOf(time);
    // Preserve off-grid cue times from native scores, even at the last beat.
    const within=beatOf(time);
    if(!Number.isInteger(within*4)&&![...part.options].some(o=>+o.value===within)){
      part.add(new Option(String(Number(within.toFixed(6))),String(within)));
    }
    part.value=within;
    const here=places.has(target),current=selected===target;
    const full=!here&&cues.length>=MAX_CUES;
    save.disabled=current||full;
    save.textContent=full?t('Limit reached','已达上限'):current?t('Editing','编辑中'):
      here?t('Replace','替换场景'):t('Add scene','添加场景');
    save.title=full?t('Remove a scene to add another.','请先移除一个场景。'):
      current?t('Changes apply to this scene.','更改会直接写入此场景。'):
      t('Write these settings at ','将当前设置写入 ')+format(time);
    save.classList.toggle('scene-replace',here&&!current);
  }
  function update(cursor){
    if(manual)return;
    // Use the same sixteenth-note grid as the clock when writing live.
    position(places.has(cursor)?cursor:Math.min(bars*4-.25,Math.floor(cursor*4+1e-5)/4));
  }
  function store(time,deleting){
    try{write(time,deleting);}
    catch(e){
      if(!(e instanceof ScoreError))throw e;
      error.hidden=false;error.textContent=describe(e,lang);
    }
  }
  function choose(){
    manual=true;
    position((+bar.value-1)*4+(+part.value-1));
  }
  bar.onchange=part.onchange=choose;
  edit.onchange=()=>select(edit.value==='base'?null:+edit.value);
  jump.onclick=()=>{manual=false;position(selected);seek(selected);};
  remove.onclick=()=>store(selected,true);
  save.onclick=()=>store(target,false);
  update(beat);
  return {root,caption,update,refresh(cue){
    if(cue)edit.selectedOptions[0].textContent=format(cue.beat)+' · '+summary(cue);
  }};
}

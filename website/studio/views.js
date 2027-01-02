import {t,lang,escape as esc,icon,btn,color,label,groups,noteName,clamp} from './ui.js';
import {instruments} from './engine/instruments.js';
import {DRUMS} from './score.js';

export function trackName(track){
  const n=track.name;
  return n.toLowerCase()===instruments[track.voice][4].toLowerCase() ? label(track.voice) : n;
}
export function offlineText(s) {
  if(location.protocol==='file:') return t('Portable','便携版');
  return ({ready:t('Offline ready','已可离线'),onlineOnly:t('Online only','仅在线'),checking:t('Preparing','准备中'),update:t('Update ready','有新版本'),error:t('Retry offline','重新缓存')})[s] || t('Offline','离线');
}
export function appFrame() {
  return `<header class="top strip">
    <div class="brand"><img src="./rabbit.png" alt="" width="41" height="41"><strong aria-label="Bunla Studio"><b>B</b><b>u</b><b>n</b><b>l</b><b>a</b> <span>Studio</span></strong><small>WEB</small></div>
    ${btn('projects','folder',t('Project','工程'),t('Projects & import','工程与导入'),'soft withtext')}
    <div class="project-title"><button data-act="title" id="title" title="${t('Rename project','重命名工程')}"></button><span id="saved"></span></div>
    <div class="history">${btn('undo','undo','',t('Undo','撤销')+' · ⌘ Z')}${btn('redo','redo','',t('Redo','重做')+' · ⇧ ⌘ Z')}</div>
    ${btn('offline','cloud','',t('Offline use and updates','离线使用与更新'),'online','aria-live="polite"')}
    ${btn('language','globe',t('中文','EN'),t('Switch to Chinese','切换为英文'),'language')}
    ${btn('export','upload',t('Export','导出'),undefined,'gold withtext')}
  </header>
  <section class="transport strip" aria-label="${t('Transport','播放与录音')}">
    <div class="controls">
      ${btn('rewind','home','',t('Back to start','回到开头')+' · Home')}
      ${btn('play','play','',t('Play','播放')+' · Space','mint play')}
      ${btn('record','record','',t('Record a performance on this track','把演奏录入当前轨'),'record')}
      ${btn('loop','loop','',t('Loop','循环'))}
      ${btn('metro','metro','',t('Metronome','节拍器'))}
    </div>
    <span id="studio-tempo"></span>
    <div class="readout"><output id="clock">01.1.1</output><span id="elapsed">00:00</span></div>
    <div class="speed">
      ${btn('slower','minus','',t('Slower','减速'))}<label><input aria-label="BPM" id="bpm" type="number" min="40" max="220" step="1" inputmode="numeric"><span>BPM</span></label>${btn('faster','plus','',t('Faster','加速'))}
    </div><span class="meter">4/4</span>
    <div class="flexible"></div>
    ${btn('live-score','liveScore',t('Live score','灵动乐谱'),undefined,'live-score-entry withtext','aria-haspopup="dialog"')}
    <div class="levels" aria-hidden="true"><i></i><i></i></div>
    <div id="track-count"></div>
    ${btn('add','plus',t('Add track','添加音轨'),undefined,'soft withtext')}
  </section>
  <div class="track-area"><section id="arrange" class="arrange strip" aria-label="${t('Arrangement','编曲')}"></section></div>
  <section class="desk strip"><nav id="tabs" aria-label="${t('Editors','编辑器')}"></nav><div id="editor"></div></section>
  <input type="file" id="file" accept=".json,.mid,.midi,.strudel" hidden>`;
}
export function tabs(state){
  return [['keys','piano',t('Keys','键盘')],['stage','guitar',t('Stage','乐器')],['notes','notes',t('Notes','音符')],['mix','mixer',t('Mixer','混音台')],['code','code',t('Pattern','节奏脚本')],['learn','book',t('Learn','学习')]]
    .map(([id,ic,name])=>btn('tab:'+id,ic,name,name,'tab',state.tab===id?'aria-current="page"':'')).join('')+
    '<div class="flexible"></div>'+btn('help','help','',t('Shortcuts & help','快捷键与帮助'));
}
function num(n){return String(n).padStart(2,'0');}
export function slider(field,value,index,title,cls=''){
  const min=field==='pan'?-100:0,max=field==='volume'?150:100;
  const n=Math.round(value*100);
  return `<input type="range" class="${cls}" aria-label="${esc(title)}" title="${esc(title)}" data-mix="${field}" data-index="${index}" min="${min}" max="${max}" value="${n}" style="--pct:${100*(n-min)/(max-min)}%">`;
}
function thumb(tr,bars){
  // Keep one SVG path per lane even for dense MIDI imports.
  let hi=-1,lo=128;
  for(const n of tr.notes){hi=Math.max(hi,n.pitch);lo=Math.min(lo,n.pitch);}
  const step=36/Math.max(9,hi-lo),base=25+(hi+lo)*step/2;
  const d=tr.notes.map(n=>'M'+(n.start*30+.8).toFixed(1)+' '+(base-n.pitch*step).toFixed(1)+'h'+Math.max(1.2,n.duration*30-2).toFixed(1)).join('');
  return `<svg class="map" aria-hidden="true" viewBox="0 0 ${bars*120} 50" preserveAspectRatio="none"><path d="${d}"/></svg>`;
}
export function arrangement({score,sel,bar,beat}){
  const {bars,tracks,tempoMap,tempoEnds}=score;
  function marker(n){
    const section=score.barMarks?.find(m=>m.bar===n)?.label;
    const bpm=tempoMap?.[n],end=tempoEnds?.[n]??bpm;
    const info=[t('Bar ','第 ')+(n+1)+t('',' 小节'),section,bpm&&Math.round(bpm)+(end!==bpm?' → '+Math.round(end):'')+' BPM'];
    const cue=section||(bpm&&(!n||bpm!==tempoMap[n-1]||end!==bpm)?'♩ '+Math.round(bpm):'');
    return btn('bar:'+n,null,num(n+1),info.filter(Boolean).join(' · '),'',
      'aria-pressed="'+(n===bar)+'"'+(cue?' data-cue="'+esc(cue)+'"':''));
  }
  const solo=tracks.some(tr=>tr.solo);
  const lanes=tracks.map((tr,i)=>{
    const name=esc(trackName(tr)), active=sel===i?'active':'';
    return `<div data-lane="${i}" class="lane ${active}" style="--tone:${color[tr.voice]}">
      <div class="channel">
        <button data-act="select:${i}" aria-pressed="${i===sel}" class="channel-main" title="${name}"><i class="voice">${icon(tr.voice,22)}</i><span>${name}</span></button>
        <div class="ms">
          ${btn('mute:'+i,null,'M',t('Mute ','静音 ')+name,'micro','aria-pressed="'+tr.mute+'"')}
          ${btn('solo:'+i,null,'S',t('Solo ','独奏 ')+name,'micro','aria-pressed="'+tr.solo+'"')}
        </div>
        ${slider('volume',tr.volume,i,trackName(tr)+' '+t('Volume','音量'),'track-volume')}
        ${btn('track:'+i,'more','',t('Track settings','音轨设置')+' '+name,'channel-more')}
      </div>
      <button data-lane-btn="${i}" class="sequence ${tr.mute||solo&&!tr.solo?'dim':''}" title="${esc(t('Choose a bar. Double-click to edit.','选择小节，双击编辑。'))}" aria-label="${name} · ${tr.notes.length} ${t('notes','个音符')}">
        <span class="clip">${thumb(tr,bars)}</span>
      </button>
    </div>`;
  }).join('');
  return `<div class="sheet" style="--bars:${bars};--tone:${color[tracks[sel].voice]};--tracks:${tracks.length}">
    <div class="ruler"><div class="ruler-label"><strong>${t('Tracks','音轨')}</strong>${btn('bars',null,bars+' '+t(bars===1?'bar':'bars','小节')+'  ▾',t('Change song length','更改小节数'),'bar-size')}</div>
    <div class="bar-numbers">${Array.from({length:bars},(_,n)=>marker(n)).join('')}</div></div>
    ${lanes}
    <div class="pos"><div id="focus-bar" style="left:${100*bar/bars}%"></div><div id="cursor" style="left:${100*beat/(4*bars)}%"></div></div>
  </div>`;
}
export function voiceSelect(tr){
  return `<label class="voice-select" style="--tone:${color[tr.voice]}">${icon(tr.voice)}<select id="voice" aria-label="${t('Instrument','乐器')}">${groups().map(g=>'<optgroup label="'+g.label+'">'+g.keys.map(v=>'<option value="'+v+'" '+(v===tr.voice?'selected':'')+'>'+label(v)+'</option>').join('')+'</optgroup>').join('')}</select>${icon('down',15)}</label>`;
}
const shortcuts='awsedftgyhujkolp;'.split('');
const black=n=>[1,3,6,8,10].includes(n%12);
export function drumName(n) {
  return ({36:t('Kick','底鼓'),38:t('Snare','军鼓'),42:t('Hi-hat','闭镲'),47:t('Mid tom','中鼓'),49:t('Crash','吊镲'),46:t('Open hat','开镲'),50:t('High tom','高鼓'),41:t('Low tom','低鼓'),51:t('Ride','叮叮镲'),37:t('Rim','边击'),44:t('Pedal','踏镲')})[n]||noteName(n);
}
export function keyPitches({score,sel,octave},width=window.innerWidth){
  if(score.tracks[sel].voice==='drums')return [...DRUMS];
  return Array.from({length:width<570?13:width<960?25:37},(_,n)=>octave*12+n).filter(n=>n<=127);
}
export function keyShortcut(event,state){
  if(event.metaKey||event.ctrlKey||event.altKey) return;
  return keyPitches(state)[shortcuts.indexOf(event.key.toLowerCase())];
}
function keyboard(state){
  const tr=state.score.tracks[state.sel], drums=tr.voice==='drums', keys=keyPitches(state);
  let whiteCount=0;
  const keysHtml=keys.map((n,index)=>{
    const isBlack=!drums&&black(n);
    const pos=isBlack?whiteCount-.31: whiteCount++;
    const name=drums?drumName(n):noteName(n);
    return `<button data-key="${n}" class="${drums?'drum':isBlack?'black':'white'}" style="--slot:${pos}" aria-label="${name}">
      <span>${drums?name:n%12===0?name:''}</span><kbd>${(shortcuts[index]||'').toUpperCase()}</kbd>
    </button>`;
  }).join('');
  return `<div class="keys ${drums?'drumpads':''}" style="--count:${whiteCount}">${keysHtml}</div>`;
}
function mixField(k,v,i,name) {
  const text=({volume:t('Volume','音量'),pan:t('Pan','声像'),reverb:t('Reverb','混响'),drive:t('Drive','过载')})[k];
  return `<label class="parameter"><span>${text}</span>${slider(k,v,i,name+' '+text)}<output>${Math.round(v*100)}</output></label>`;
}
export function timingButton({asPlayed,recording}){
  return btn('timing',null,asPlayed?t('As played','自由节奏'):'1/16',
    t('Record as played instead of snapping to sixteenths','保留演奏时间，不按十六分音符对齐'),
    'timing','aria-pressed="'+!!asPlayed+'" '+(recording?'disabled':''));
}
function playView(state,tr) {
  const {octave,sel,recording}=state;
  return `<div class="play-view">
    <div class="key-tools">
      ${voiceSelect(tr)}
      ${tr.voice==='drums'?'':'<div class="stepper">'+btn('oct-down','minus','',t('Octave down','降低八度'),'',''+(octave<=1?'disabled':''))+'<span>'+noteName(octave*12)+'</span>'+btn('oct-up','plus','',t('Octave up','升高八度'),'',octave>=8?'disabled':'')+'</div>'}
      ${mixField('reverb',tr.reverb,sel,trackName(tr))}
      <div class="flexible"></div>
      <div class="tip" id="key-tip">${recording?t('Recording · Play a phrase, then stop','录制中 · 弹完一句后按停止'):t('Play a key or press A S D F. Record to keep it.','点击琴键或按 A S D F，点录制保留演奏。')}</div>
      ${boardButton(tr)}
      ${timingButton(state)}
      ${btn('record','record',recording?t('Finish','完成'):t('Record','录制'),undefined,'arm','aria-pressed="'+recording+'"')}
    </div>
    ${keyboard(state)}
  </div>`;
}
function boardButton(tr){
  return btn('instrument-board',null,t('Board','效果板'),t('Instrument pedalboard','乐器效果板'),
    'soft stage-board','aria-pressed="'+!!tr.board+'"');
}
function stageView(state,tr){
  const {octave,wide,sel,score}=state;
  // Fixed tunings and fret/position menus already define their playing range.
  const register=!['drums','harmonica','guzheng','guqin','pipa','erhu'].includes(tr.voice)
    && !['strings','guitars','brass'].includes(instruments[tr.voice][6]);
  const expression=t('Touch strength','演奏力度'), enlarge=wide?t('Show tracks','显示音轨'):t('Expand instrument','放大乐器');
  return `<div class="stage-view">
    <div class="stage-tools">
      ${voiceSelect(tr)}
      <div class="stage-scroll">
        <select id="stage-track" aria-label="${t('Playing track','演奏音轨')}">${score.tracks.map((track,i)=>'<option value="'+i+'" '+(i===sel?'selected':'')+'>'+(i+1)+' · '+esc(trackName(track))+'</option>').join('')}</select>
        ${!register?'':'<div class="stepper">'+btn('oct-down','minus','',t('Lower register','降低音区'),'',''+(octave<=1?'disabled':''))+'<span>'+noteName(octave*12)+'</span>'+btn('oct-up','plus','',t('Higher register','升高音区'),'',octave>=8?'disabled':'')+'</div>'}
        <label class="stage-dynamics">${t('Touch','力度')}<input type="range" id="stage-strength" min="12" max="127" value="${state.strength}" aria-label="${expression}" style="--pct:${100*(state.strength-12)/115}%"><output>${state.strength}</output></label>
        ${btn('midi',null,'MIDI',t('Connect a MIDI keyboard or disconnect all inputs','连接 MIDI 键盘或断开所有输入'),'stage-midi','aria-pressed="'+(state.midi!==null)+'"')}
      </div>
      ${boardButton(tr)}
      ${btn('stage-zoom',wide?'shrink':'expand','',enlarge,'soft stage-zoom','aria-pressed="'+wide+'"')}
    </div>
    <div id="instrument-host" role="group" aria-label="${esc(label(tr.voice))}" aria-describedby="stage-hint" data-voice="${tr.voice}"></div>
    <div class="stage-foot"><output id="stage-note" aria-live="off">—</output><span id="stage-hint"></span>${timingButton(state)}${btn('fx','blueprint','FX',t('Effects blueprint','效果器蓝图'),'stage-fx')}</div>
  </div>`;
}
function notesView(state,tr){
  const {bar,score,note,length,velocity}=state,drums=tr.voice==='drums',n=tr.notes[note];
  const reply=state.reply&&state.sel===1&&bar===1&&tr.voice==='guzheng'&&score.tracks[0].voice==='piano';
  const clue=reply&&state.replyHint;
  const start=4*bar,end=start+4;
  const rows=new Map();
  tr.notes.forEach((item,i)=>{
    if(item.start>=end || item.start+item.duration<=start) return;
    const line=rows.get(item.pitch)||[];line.push([item,i]);rows.set(item.pitch,line);
  });
  const range=drums?[...new Set([...DRUMS,...rows.keys()])]:Array.from({length:128},(_,i)=>127-i);
  return `<div class="roll-view">
    <div class="roll-tools">
    ${reply?btn('hear-duet','play',t('Hear both','听两句'),undefined,'mint')+
      btn('reply-hint','help',t('Hint','提示'),undefined,'soft','aria-pressed="'+clue+'"'):''}
    <div class="stepper">${btn('bar:'+(bar-1),'left','',t('Previous bar','上一小节'),'',bar===0?'disabled':'')}
    <span>${t('Bar','小节')} ${bar+1}</span>
    ${btn('bar:'+(bar+1),'right','',t('Next bar','下一小节'),'',bar+1>=score.bars?'disabled':'')}</div>
    <label>${t('Length','时值')}<select id="duration">
      ${[.25,.5,1,2,4].map(d=>'<option value="'+d+'" '+(d===length?'selected':'')+'>1/'+(4/d)+'</option>').join('')}
    </select></label>
    <label>${t('Velocity','力度')} <input type="range" id="velocity" min="1" max="127" value="${velocity}" style="--pct:${velocity/1.27}%"><output>${velocity}</output></label>
    ${n?btn('delete','trash',t('Delete','删除')):''}
    <div class="flexible"></div>
    ${btn('copy','copy','',t('Copy bar','复制小节'))}${btn('paste',null,t('Paste','粘贴'),undefined,'',state.clipboard?'':'disabled')}
    ${btn('audition','play',t('Hear bar','听本小节'),undefined,'soft')}
    </div>
    <div class="roll-scroll"><div class="roll-board${reply?' duet-reply':''}${clue?' reply-clue':''}">
      <div class="roll-time"><span></span>${[1,2,3,4].map(n=>'<span>'+n+'</span>').join('')}</div>
      ${range.map(p=>`<div class="pitch-row ${!drums&&black(p)?'shade':''}"><button data-key="${p}" aria-label="${drums?drumName(p):noteName(p)}">${drums?drumName(p):noteName(p)}</button>
      <div class="slots" data-pitch="${p}">
        ${(rows.get(p)||[]).map(([item,i])=>{
          const x=Math.max(start,item.start);
          return `<button class="roll-note ${i===note?'selected':''}" aria-label="${esc((drums?drumName(p):noteName(p))+' · '+(item.start+1).toFixed(2))}" data-note="${i}" style="left:${25*(x-start)}%;width:${25*(Math.min(item.start+item.duration,end)-x)}%"></button>`;
        }).join('')}
      </div></div>`).join('')}
      <div class="roll-position"><i id="roll-cursor"></i></div>
    </div></div>
    <div class="roll-tip" role="status">${reply?(clue?t('Bar 2, beat 4. Tap the gold column, then hear both phrases.','第 2 小节的第 4 拍。点金色一列加音，再听两句。'):t('Listen to the piano and the guzheng. Tap a cell in the gap.','听钢琴和古筝，在空拍上点一个格子。')):n?esc((drums?drumName(n.pitch):noteName(n.pitch))+' · '+t('Drag to move. Use Delete to remove.','拖动可移位，按删除键移除。')):t('Tap a cell to add a note. Drag a note to move it.','点格子添加音符，拖动音符改变位置。')}</div>
  </div>`;
}
export function highlight(source){
  return source.split(/("(?:[^"\\]|\\.)*"|\b(?:note|s|stack|slow|fast|late|clip|velocity|setcpm|sound)\b|\b\d+\b)/g)
    .map((v,i)=>i%2?'<span class="'+(v[0]==='"'?'string':/^\d/.test(v)?'num':'fn')+'">'+esc(v)+'</span>':esc(v)).join('')+'\n';
}
function patternView(state,tr) {
  const html=esc(state.code);
  return `<div class="code-view"><div class="code-header">
    <strong>Strudel <span>· ${t('Subset','子集')}</span></strong>
    <select id="preset" aria-label="${t('Examples','示例')}"><option value="">${t('Examples','示例')}</option>
    <option value="melody">${t('Melody','旋律')}</option><option value="chords">${t('Chords','和弦')}</option><option value="drums">${t('Drums','鼓组')}</option></select>
    ${btn('code-help','help','',t('Syntax','语法帮助'))}
    <div class="flexible"></div>
    ${btn('preview','play',t('Preview','试听'),undefined,'soft')}${btn('apply',null,t('Replace track','替换音轨'),undefined,'mint')}
    </div><div class="code-body"><pre aria-hidden="true" id="high">${highlight(state.code)}</pre><textarea spellcheck="false" autocorrect="off" autocapitalize="none" autocomplete="off" id="pattern" aria-label="Strudel">${html}</textarea></div>
    <div id="code-message"></div></div>`;
}
function learnView(state){
  return `<div class="learn-view"><article><h2>${t('Find the missing beat','找到空着的那一拍')}</h2>
  <p>${t('Hear the piano call and the guzheng answer. Clap in the gap. Add a note, listen again and undo.','听钢琴发问、古筝回应。在空拍上拍手，试着加一个音，重听后撤销。')}</p>
  ${btn('reply','notes',t('Open the duet','打开二重奏'),undefined,'mint')}</article>
  <article><h2>${t('Play the answer','接着弹下一句')}</h2>
  <p>${t('Hear a phrase. Play it back or invent your own ending.','听一句，再用琴键模仿它，或自己编一个结尾。')}</p>
  <div class="practice-links">${btn('practice:duet',null,t('Four beats','四拍接龙'),undefined,'mint')}${btn('practice:classical',null,t('Three Violins','三把小提琴'),undefined,'soft')}</div></article>
  <article><h2>${t('Listen closer','听出变化')}</h2>
  <p>${t('Take out the pipa or try one guitar at a time. What changes?','暂时拿掉琵琶，或轮流听两把吉他。声音变了吗？')}</p>
  <div class="practice-links">${btn('practice:jiangyue',null,t('Jiangyue','江月'),undefined,'soft')}${btn('practice:twin',null,t('Twin Echoes','双弦回声'),undefined,'soft')}</div></article>
  <article><h2>${t('Who answers?','谁来接下一句？')}</h2>
  <p>${t('Solo the guzheng with S. Bring back the piano, then swap the strings for a guitar.','点 S 单听古筝，再让钢琴加入。把弦乐换成吉他听听。')}</p>
  ${btn('lesson:canon','guzheng',t('Try eight bars of Canon','试试卡农的八小节练习'),undefined,'soft')}</article>
  <article><h2>${t('A room for the band','给乐队换个房间')}</h2>
  <p>${t('In Mixer, move Reverb on the guitar. Listen to the silence after its last note.','在混音台改变吉他的混响，听听最后一个音结束后的余韵。')}</p>
  ${btn('lesson:rock','guitar',t('Mix the band','给乐队混音'),undefined,'soft')}</article></div>`;
}
export function editor(state){
  const tr=state.score.tracks[state.sel];
  return ({keys:playView,stage:stageView,notes:notesView,code:patternView,learn:learnView})[state.tab](state,tr);
}

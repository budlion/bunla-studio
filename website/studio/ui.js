import {instruments,VOICES} from "./engine/instruments.js";
const paths={
  liveScore:'M2 6h8M2 10h8M2 14h5M14 17V4l6 3v4l-6-3M14 17c0 4-8 6-8 2s8-6 8-2Z',
  blueprint:'M3 4h6v5H3zM15 15h6v5h-6zM15 4h6v5h-6zM9 6.5h6M6 9v6q0 2.5 3 2.5h6',
  expand:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  shrink:'M9 3v6H3M21 9h-6V3M15 21v-6h6M3 15h6v6',
  organ:'M4 17V7h4v10m2 0V3h4v14m2 0V7h4v10M2 17h20v4H2z',
  accordion:'M3 5h4v14H3zM17 5h4v14h-4zM7 7h10M7 17h10M10 6v12m4-12v12M3 9h2m-2 3h2m-2 3h2',
  harp:'M3 4Q8 8 14 4T21 6Q18 15 9 21H6zM5 20h6M8 6v12m4-13v10m4-11v7',
  erhu:'M10 20V3h3v2h-3m-3 3h4m-3 3h4M4 14l16 3M7 18l8-1 1 4-8 1z',
  pipa:'M16 4l3-2 2 2-3 3M15 6c-3 5-8 4-11 9s3 8 7 5 3-7 6-12zM8 16l8-10m-9 9 3 3',
  flute:'M3 18 18 3l3 3-15 15zM6 15l3 3m1-7 1 1m2-4 1 1m2-4 1 1',
  reed:'M12 3h3v3l-2 2v8l4 5H7l4-5V7zM9 11h4m-2 3h4',
  sax:'M7 4q7-4 7 3v9c0 3 4 2 4-1l-2-3 5-1v5a5 5 0 0 1-10 0V7L7 6zM9 10h4m-4 3h4',
  trumpet:'M2 9h12l7-5v15l-7-6H4M7 6v3m4-3v3M5 9v6c0 4 8 4 8 0v-2',
  horn:'M5 5h6l4 6a6 6 0 1 1-10 1l5-2q4-1 9-7l3 8-8 2M8 14q4-3 4 1t-4 1z',
  harmonica:'M2 9l18-4 2 10-18 4zM3 13l18-4M7 12l1 6m3-7 1 6m3-7 1 6',
  mallet:'M3 10h4v11H3zm7-2h4v11h-4zm7-2h4v11h-4zM3 4l8 2M17 3l-4 3',
  folder:'M3 19V5h7l2 3h9v11z M3 10h18', down:'m6 9 6 6 6-6',left:'m14 5-7 7 7 7',right:'m9 5 7 7-7 7',
  upload:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',download:'M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4',
  play:'M7 4v16l13-8z',stop:'M5 5h14v14H5z',record:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  pause:'M7 5h3v14H7zM14 5h3v14h-3z',home:'M5 5v14M19 5v14L8 12z',loop:'M3 10V8a2 2 0 0 1 2-2h15l-3-3m3 3-3 3M21 14v2a2 2 0 0 1-2 2H4l3-3m-3 3 3 3',
  metro:'M10 3h4l6 18H4zM8 17h8M12 14l7-10',
  undo:'M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6v2',
  redo:'m15 5 6 6-6 6m5-6H10a6 6 0 0 0-6 6v2',
  check:'m5 12 5 5L20 6',plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'M5 5l14 14M19 5 5 19',
  cloud:'M7 18H6a4.5 4.5 0 0 1-.5-9 7 7 0 0 1 13.2 1 4 4 0 0 1-.7 8h-1M9 15l2 2 4-5',
  save:'M5 3h12l4 4v14H3V3zM8 3v6h8V3M7 21v-7h10v7',
  piano:'M2 5h20v14H2zM6 5v8h2V5M11 5v8h2V5m3 0v8h2V5M7 13v6m5-6v6m5-6v6',
  epiano:'M2 5h20v12H2zM5 17v3m14-3v3M2 9h20M6 9v5m4-5v5m4-5v5m4-5v5',
  strings:'M3 20 20 3m-9 5q1-3 3-3c4-1 6 3 4 6 1 1-1 2-2 2-2-1-4 1-4 3 0 3-4 6-7 3s-1-7 2-7q3 0 4-4M5 9l10 10',
  guitar:'M13 8c-1-3-5-2-5 1s-2 3-3 3c-5 2-1 10 4 9 3-1 2-5 5-5s4-4 1-5m-5 3L20 4m-3 1 2-3 3 3-3 2M7 15l2 2',
  bass:'M14 10c-5 2-1-5-5-2-1 1-1 4-4 4-5 1-2 10 4 9 3 0 2-5 5-5 1 0 3-2 2-4M8 15 20 3m-3 1 4-2 1 3-4 1M6 15l3 3',
  guzheng:'M2 7l17-4 3 14-17 4zM6 7l2 11m9-12 2 10M3 10l17-4M4 14l17-4M5 17l16-4',
  drums:'M3 10c0 4 18 4 18 0S3 6 3 10v7c0 4 18 4 18 0v-7M6 12l4 7 4-6 4 6M5 3l7 6m7-7-5 7',
  grid:'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16m6-16v16',
  notes:'M10 16V5l10-2v12M10 8l10-2M10 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M20 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  mixer:'M5 4v6m0 4v6m7-16v10m0 4v2m7-16v2m0 4v10M3 10h4v4H3zM10 14h4v4h-4zM17 6h4v4h-4z',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1zm0 0v14',
  code:'m7 6-5 6 5 6m10-12 5 6-5 6M14 3l-4 18',more:'M5 12h.2m6.7 0h.2m6.7 0h.2',
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20',
  trash:'M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7',
  copy:'M9 9h11v12H9zM5 15H3V3h11v3',
  pencil:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  spark:'m12 2 2 8 8 2-8 2-2 8-2-8-8-2 8-2z',wave:'M3 9v6m4-9v12m5-16v20m5-17v14m4-10v6',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3M12 17h.01'
};
export function icon(id,size=19) {
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" stroke="currentColor" stroke-width="'+(id==='more'?3.5:1.8)+'" stroke-linejoin="round" stroke-linecap="round" fill="'+(['play','pause','record','stop'].includes(id)?'currentColor':'none')+'"><path d="'+(paths[instruments[id]?.[7]||id]||paths.notes)+'"/></svg>';
}
export const escape = value => String(value).replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
export const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export let lang = (()=> {
  const query=new URLSearchParams(location.search).get('lang');
  if(['zh','en'].includes(query)) return query;
  try {const saved=localStorage.getItem('bunla.language'); if(['zh','en'].includes(saved)) return saved;}catch{}
  return /^zh/i.test(navigator.language)?'zh':'en';
})();
export function setLanguage(next){
  lang=next;
  try {localStorage.setItem('bunla.language',lang);}catch{}
  try {const u=new URL(location.href);u.searchParams.set('lang',lang);history.replaceState(null,'',u);}catch{}
}
export const t=(en,zh)=>lang==='zh'?zh:en;
const families={
  keys:['Keys & accordion','键盘与手风琴','#ffda7b'],
  chinese:['Chinese instruments','中国乐器','#80e4c7'],
  guitars:['Guitars & bass','吉他与贝斯','#ff9ebe'],
  strings:['Strings & harp','弦乐与竖琴','#c2a6ff'],
  woodwinds:['Winds & harmonica','木管与口琴','#97ceff'],
  brass:['Brass','铜管','#ffd19b'],
  percussion:['Percussion','打击乐','#ffa889']
};
export const groups=()=>Object.entries(families).map(([key,[en,zh]])=>({
  label:t(en,zh),keys:VOICES.filter(v=>instruments[v][6]===key)
}));
export const color=Object.fromEntries(VOICES.map(v=>[v,families[instruments[v][6]][2]]));
Object.assign(color,{epiano:'#97ceff',bass:'#81c8ff',erhu:'#faadd3',harp:'#ffda7b'});
export const label=key=>t(instruments[key][4],instruments[key][5]);
export const noteName=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
export function btn(action,id,text='',title=text,cls='',extra=''){
  return '<button type="button" data-act="'+action+'" class="'+cls+'" aria-label="'+escape(title)+'" title="'+escape(title)+'" '+extra+'>'+(id?icon(id):'')+(text?'<span>'+escape(text)+'</span>':'')+'</button>';
}
export const $=(selector,root=document)=>root.querySelector(selector);
export const $$=(selector,root=document)=>[...root.querySelectorAll(selector)];

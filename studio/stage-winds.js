// SPDX-License-Identifier: Apache-2.0
// Concert-pitch practice surfaces. The sound and recording continue through the
// host's note lifecycle. Breath and bellows adjust attacks, never microphone gain.
const clamp = (n, a, b) => Math.max(a, Math.min(n, b));
const row = (n, draw) => Array.from({length:n}, (_,i)=>draw(i)).join('');
const scale = [0,2,4,5,7,9,11,12];
const brass = {
  horn:[41,48,53,57,60,65,69,72,77],
  trumpet:[58,65,70,74,77,82],
  trombone:[46,53,58,62,65,70],
  tuba:[34,41,46,50,53,58]
};
// A first piston lowers by two semitones, the second by one, the third by three.
// Reading the row left to right gives the seven descending chromatic positions.
const valves = [0,2,1,3,6,5,7];
const materials = {
  gold:['#54250e','#c77922','#ffe996','#fffad7','#edb458','#a65319','#f5bd52','#73360d'],
  silver:['#343042','#a299ac','#fff','#dde7ff','#9995a8','#5a5666','#d2d1e0','#464555'],
  ebony:['#16121c','#46424c','#77717a','#38313b','#110f18','#26202c','#12121b'],
  rose:['#401419','#9f3940','#ef946c','#aa4535','#832621','#47141a','#943628','#31111a'],
  bamboo:['#612c13','#bb6d29','#edab56','#ffd982','#dc904b','#a45b29','#723415'],
  bell:['#663310','#f6bf64','#fff3af','#ebb566','#af6027','#c58030','#ffd786','#9e531e'],
  red:['#42142b','#e77076','#b93048','#891934','#64192f','#b74957','#40132a'],
  ivory:['#a39db6','#fff8e6','#f5e8d5','#fffdeb','#ebe0d3'],
  fold:['#110f1d','#842539','#cc4652','#631d2e','#240f1c','#130e1f']
};
let serial = 0;
const css = `
.wind-stage{position:absolute;inset:0;display:flex;align-items:center;flex-direction:column;
  background:radial-gradient(ellipse at 50% 20%,#433c71,#272447 80%);isolation:isolate;
  font:600 13px/1.2 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;color:#f7f3ff;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;touch-action:none}
.wind-stage .winds-body{position:relative;flex:1;width:100%;min-width:0;min-height:0}
.wind-stage .winds-body svg{display:block;position:absolute;inset:0;margin:auto;overflow:visible;touch-action:none}
.wind-stage [data-w-zone]{cursor:pointer;outline:none}
.wind-stage .w-hot{fill:#80f0d9;opacity:0;pointer-events:none;transition:opacity .13s ease-out}
.wind-stage .w-label{fill:#e7e4ff}
.wind-stage .w-lit .w-label{fill:#9bffe4}
.wind-stage .w-lit .w-hot{opacity:.88}
.wind-stage .w-pressed{transition:transform .1s ease-out}
.wind-stage .w-lit .w-pressed{transform:translateY(7px)}
.wind-stage .w-covered{opacity:0;transition:opacity .11s}
.wind-stage .w-lit .w-covered,.wind-stage .w-closed .w-covered{opacity:1}

.wind-stage .w-stocks{transform-origin:310px 0;transition:transform .12s ease-out}
.wind-stage .w-slide{transition:transform .12s ease-out}
.wind-stage .w-bellows{transition:transform .25s ease-out}

.wind-stage [data-w-zone=pull]{cursor:ew-resize}
.wind-stage .w-flow{stroke-dasharray:3 4;opacity:.55}
.wind-stage.w-playing .w-flow{animation:winds-air .9s linear infinite;opacity:1}
@keyframes winds-air{to{stroke-dashoffset:-14}}
.wind-stage [data-w-zone]:focus-visible .w-hot{opacity:.5;stroke:white;stroke-width:5}
.wind-stage .winds-controls{display:flex;align-items:center;justify-content:center;gap:clamp(5px,1vw,14px);
  height:38px;width:100%;font:inherit;padding:2px 6px 4px;flex:none;background:#17162d50}
.wind-stage .winds-controls button{height:32px;border-radius:16px;padding:0 10px;background:#514b80;
  color:inherit;gap:5px;font:inherit;touch-action:none}
.wind-stage .winds-controls button.w-lit{color:#22203c;background:#8aefd2}
.wind-stage .winds-controls button svg{width:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
.wind-stage .winds-controls output{color:#ffdb8f;min-width:3.3em;text-align:center;font-variant-numeric:tabular-nums}
.wind-stage .winds-controls input{width:clamp(52px,25%,200px);margin:0;padding:0;min-width:0;height:30px;--accent:#8aefd2}
.wind-stage .winds-controls select{font:inherit;padding:5px;height:32px;min-width:0;background:#413a68}
.wind-stage.w-wide{flex-direction:row}
.wind-stage.w-wide .winds-controls{flex-direction:column;width:119px;height:100%;justify-content:center;gap:5px;padding:4px}
.wind-stage.w-wide input{width:88px;height:21px}
.wind-stage.w-wide output{font-size:16px}
.wind-stage.w-compact .winds-controls{font-size:12px;gap:4px}
.wind-stage.w-compact button{padding-inline:8px}
@media(hover:hover){.wind-stage [data-w-zone]:not(.w-lit):hover .w-hot{opacity:.25}}
@media(prefers-reduced-motion:reduce){.wind-stage *{transition:none!important;animation:none!important}}
`;

function defs(id){
  const gradients = Object.entries(materials).map(([name,stops])=>{
    const axis = name==='fold'?'x2="1" y2="0"':'x2="0" y2="1"';
    return `<linearGradient id="${id+name}" ${axis}>${stops.map((c,i)=>`<stop offset="${i/(stops.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  }).join('');
  return `<defs>${gradients}
    <radialGradient id="${id}rim" cx=".7" cy=".47" r=".57"><stop stop-color="#221019"/><stop offset=".6" stop-color="#803611"/><stop offset=".88" stop-color="#cf7626"/><stop offset="1" stop-color="#ffd378"/></radialGradient>
    <linearGradient id="${id}tube" x2="1" y2="0"><stop stop-color="#683311"/><stop offset=".3" stop-color="#ffe19a"/><stop offset=".42" stop-color="#fffdd4"/><stop offset=".63" stop-color="#d89236"/><stop offset=".9" stop-color="#8a4314"/><stop offset="1" stop-color="#f0a635"/></linearGradient>
    <pattern id="${id}mesh" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="4" cy="5" r="3.2" fill="#ffdde2"/><circle cx="4" cy="4" r="3.1" fill="#27142a"/></pattern>
  </defs>`;
}

// A 1,000-unit bench keeps the key spacing independent of the panel's height.
// Compensate labels for non-square units and turn them upright in portrait.
function drawing(prefix, width, height, h, portrait){
  const sx=width/1000, sy=height/h;
  const paint = name=>name.startsWith('#')||name==='none'||name==='inherit'?name:'url(#'+prefix+name+')';
  const path = (d,fill,stroke='none',sw=1)=>`<path d="${d}" fill="${paint(fill)}" stroke="${paint(stroke)}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const box = (x,y,w,b,fill,r=0,stroke='none',sw=1)=>`<rect x="${x}" y="${y}" width="${w}" height="${b}" rx="${r}" fill="${paint(fill)}" stroke="${paint(stroke)}" stroke-width="${sw}"/>`;
  const ring = (x,y,rx,ry,fill,stroke='none',sw=1)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${paint(fill)}" stroke="${paint(stroke)}" stroke-width="${sw}"/>`;
  const text = (x,y,value,color='#efeaff',px=15)=>`<text transform="translate(${x} ${y}) scale(${1/sx} ${1/sy}) rotate(${portrait?-90:0})" text-anchor="middle" dominant-baseline="central" font-size="${px}" font-weight="700" fill="${color}">${value}</text>`;
  const tube = (d,size)=>path(d,'none','#572b13',size+3)+path(d,'none','#bd792b',size)+path(d,'none','#edb45b',size*.69)+`<g transform="translate(${-size*.14} ${-size*.15})">${path(d,'none','#ffe89d',size*.22)}</g>`;
  const metal = (x,y,w,b,type='gold')=>box(x,y,w,b,type,Math.min(5,b/5),'#372035',1);
  const screw = (x,y,r=6)=>ring(x,y,r,r,'silver','#332139',1.5)+path(`M${x-r*.65} ${y+r*.35}l${r*1.3} ${-r*.7}`,'none','#53414a',1.5);
  const hot = (x,y,w,b,r=6)=>`<rect class="w-hot" x="${x}" y="${y}" width="${w}" height="${b}" rx="${r}"/>`;
  const area = (x,y,w,b)=>box(x,y,w,b,'#00000000');
  const label = (x,y,value,px)=>`<g class="w-label">${text(x,y,value,'inherit',px)}</g>`;
  return {path,box,ring,text,tube,metal,screw,hot,area,label,sx,sy,portrait};
}


// Finger reach is a simplified diatonic guide. It is not a fingering chart for
// an orchestral instrument. Moving toward the foot closes the preceding cups.
function wood(d, voice, root, noteName, zone){
  const {path,box,ring,text,metal,screw,tube,hot,area,label,sx,sy}=d;
  const sax=voice==='sax', bassoon=voice==='bassoon', flute=voice==='flute';
  const xiao=voice==='xiao', suona=voice==='suona', simple=xiao||suona;
  const y=sax?86:bassoon?141:113;
  const start=bassoon?216:sax?160:simple?115:192;
  const end=sax?665:suona?730:xiao?842:818;
  const step=(end-start)/7, r=step*.32;
  const color=sax?'gold':flute?'silver':xiao?'bamboo':suona||bassoon?'rose':'ebony';
  const brass=sax||simple?'gold':'silver';
  let s=ring(505,y+49,446,12,'#130d264a');
  const collar=(x,thick=12,height=68,kind=brass)=>metal(x,y-height/2,thick,height,kind);
  if(bassoon){
    s+=box(154,23,770,57,'rose',24,'#37181c',3)+box(843,28,92,139,'silver',31,'#26162f',3);
    s+=path('M102 9Q192 34 286 24V80Q164 71 102 93Z','rose','#46141d',2);
    s+=metal(99,9,14,85,'ivory')+metal(178,22,15,58,'silver')+metal(452,20,12,63,'silver');
    s+=path('M201 141C58 172 143 90 28 112','none','#494453',15)+path('M201 138C58 169 143 87 28 109','none','#e7ebf1',8);
    s+=path('M10 94L79 101L76 118L9 125Z','bamboo','#6f4e2d',2)+box(61,95,15,27,'#bf5258',3);
  }else if(sax){
    s+=tube('M43 53C117 32 81 86 193 86',27);
    s+=path('M21 35L100 30L106 70L26 64Z','ebony','#201b2a',2)+metal(74,26,12,46);
    s+=tube('M748 86H850C979 86 970 203 863 203H817',54);
    s+=path('M717 132Q754 175 868 179V229Q760 221 717 245Z','bell','#8e451b',3);
    s+=ring(716,188,22,58,'rim','gold',7)+path('M826 122v52','none','#ffc75d',13);
    s+=metal(839,52,12,67)+metal(854,174,11,60);
  }else if(xiao){
    s+=metal(24,80,950,66,'bamboo');
    s+=ring(25,y,11,33,'ebony','gold',3)+path('M26 80q12 8 24 0','#322135');
    s+=row(9,i=>path(`M50 ${86+i*6}q320 ${(i%3-1)*3} 912 0`,'none','#723b223b',1));
    s+=[56,282,485,706,921].map(x=>collar(x,14,72,'bamboo')+collar(x+3,3,71,'ebony')).join('');
    s+=[75,888,939].map(x=>row(5,i=>collar(x+i*4,3,68,'ebony'))).join('');
    s+=row(2,i=>ring(890+30*i,y,7,8,'#331d11'));
  }else if(suona){
    s+=path('M12 99L52 107V119L12 127Z','bamboo','#592c18',2)+metal(42,103,68,20);
    s+=ring(68,y,6,32,'gold','#6f3815',2);
    s+=path('M717 82Q846 97 930 12V214Q846 128 717 144Z','bell','#733513',3);
    s+=ring(931,y,32,103,'rim','gold',8)+collar(803,22,81);
  }else if(flute){
    s+=metal(21,86,961,54,'silver')+collar(25,19,62);
    s+=ring(112,109,45,34,'silver','#655d74',2)+ring(112,111,22,13,'ebony','#fcffff',3);
    s+=row(4,i=>collar(903+i*16,6,60,'silver'));
  }else if(voice==='clarinet'){
    s+=path('M19 103L104 85H192V141H104L19 123Q56 111 19 103Z','ebony','#130e16',2);
    s+=collar(83,28,55)+collar(126,6,60);
    s+=path('M812 81Q919 80 966 29V197Q919 146 812 145Z','ebony','#100d18',2)+collar(962,13,168);
  }else{
    s+=path('M16 100L84 107V119L16 126Z','bamboo','#a26637',2)+metal(84,103,100,20,'silver');
    s+=box(75,101,39,24,'#b64c5a',3)+collar(138,20,36);
    s+=path('M808 80Q929 80 968 51V175Q929 146 808 146Z','ebony','#120c20',2)+collar(966,9,126,'ivory');
  }
  if(suona){
    s+=row(8,i=>ring(start+step*i,y,step*.64,26+i*1.7,'rose','#3c1721',2));
    s+=row(7,i=>collar(start+step*(i+.5)-5,11,49+i*2,'gold'));
  }else if(!xiao){
    const left=flute?165:bassoon?170:sax?112:144, right=sax?843:bassoon?879:887;
    const thick=sax?22:flute?27:29;
    s+=path(`M${left} ${y-thick}L${right} ${y-36}V${y+36}L${left} ${y+thick}Z`,color,'#2b1421',2);
    s+=collar(left,15,2*thick+9)+collar((start+end)/2-6,12,72)+collar(right-12,13,76);
    s+=metal(left+20,y-42,right-left-43,8,brass);
    s+=row(8,i=>{
      const x=start+i*step;
      return box(x-5,y-38,10,36,brass,2,'#44292a')+
        metal(x-11,y-46,22,16,brass)+screw(x,y-37,4)+
        (i%2===0?metal(x-6,y+27,step*.7,8,brass)+ring(x+step*.54,y+30,11,8,brass,'#2b1d30',2):'');
    });
    if(sax)s+=row(3,i=>ring(731+38*i,y,16,17,'gold','#6e390e',3));
  }
  s+=row(8,i=>{
    const note=root+scale[7-i], x=start+step*i, ry=clamp(r*sx/sy,19,36);
    let cap=ring(x,y+3,r+2,ry+3,'#0f092b83')+ring(x,y,r,ry,brass,'#372331',2);
    cap+=ring(x,y,r*.75,ry*.75,simple||flute?'ebony':'ivory','#523f32',2);
    if(simple)cap+=ring(x,y,r*.63,ry*.63,'#24161a');
    cap+=`<g class="w-covered">${ring(x,y,r*.82,ry*.82,'#87efd2','#f2fffa',2)}</g>`;
    cap+=hot(x-r-3,y-ry-3,2*r+6,2*ry+6,r+4);
    if(!sax&&!bassoon)cap+=path(`M${x} 161v18`,'none','#c5bae56b',2);
    const ny=bassoon?211:sax?178:207;
    cap+=label(x,ny,noteName(note),clamp(step*sx*.51,10,17))+area(x-step/2,Math.max(8,y-80),step,230);
    return zone('hole'+i,[note],noteName(note),cap);
  });
  return s;
}

function sheng(d, root, noteName, zone){
  const {box,path,ring,metal,hot,area,label,sx}=d;
  // Folded ranks of bamboo reeds seated in the common wind chest.
  const heights=[59,27,76,125,147,107,49,12];
  let s=path('M25 253C146 256 152 339 314 291L322 339C137 363 145 288 25 284Z','gold','#7e381f',3)+metal(21,248,46,43);
  s+=row(13,i=>{
    const x=216+i*52, y=43+Math.abs(6-i)*22;
    return box(x,y,36,295-y,'tube',3,'#57371c',2)+ring(x+18,y,17,6,'#30161c','#ffce72',4);
  });
  s+=path('M162 249Q557 289 953 249L924 355Q564 398 193 355Z','rose','#481b33',4);
  s+=metal(163,254,790,20)+metal(187,346,743,15);
  s+=row(8,i=>{
    const x=240+i*91,y=heights[i],note=root+scale[i];
    const tube=box(x-27,y,54,250-y,'tube',6,'#713b20',3)+ring(x,y,27,8,'#2b161d','#ffce79',4)
      +box(x-7,y+16,14,43,'#422422',6)+metal(x-30,y+69,60,12)
      +box(x-21,205,42,54,'#884929',8)+metal(x-32,234,64,18)
      +ring(x,214,19,20,'ebony','gold',4)+hot(x-22,190,44,46,24)
      +label(x,307,noteName(note),clamp(sx*42,10,18))+area(x-45,5,90,358);
    return zone('pipe'+i,[note],noteName(note),tube);
  });
  return s;
}
function brassBench(d,voice,root,noteName,zone,t){
  const {box,path,ring,text,metal,screw,tube,hot,area,label,sx,sy}=d;
  const portrait=d.portrait;
  const horn=voice==='horn', tuba=voice==='tuba', slide=voice==='trombone';
  const bell=(x,y,r,left=false)=>`<g transform="translate(${x} ${y}) scale(${left?-1:1} 1)">`+
    path(`M-246 -15Q-82 -17 0 ${-r}V${r}Q-82 17 -246 15Z`,'bell','#703418',2)+
    ring(0,0,r*.3,r,'rim','gold',8)+metal(-241,-19,21,38)+'</g>';
  const mouth=(x,y)=>path(`M${x} ${y-19}q24 0 45 11h29v16h-29q-21 11 -45 11z`,'silver','#341824',2)+metal(x-4,y-22,11,44,'silver');
  const split=!slide&&!portrait&&1000*sx>=520&&1000*sx>360*sy*2.95;
  const factor=split?(horn ? .47 : tuba ? .41 : .58):1;
  const scaleY=split?1.29:1;
  let s=ring(495,255,406,11,'#190c263d');
  if(horn){
    s+=tube('M247 80Q166 35 92 75L47 86',17)+mouth(38,85);
    s+=tube('M803 172C743 275 344 249 227 206C107 151 147 19 393 22C645 11 812 49 680 169',32);
    s+=tube('M728 134C771 238 398 247 292 185C186 128 256 32 485 43C757 54 705 208 502 200',20);
    s+=tube('M348 87C245 246 721 270 651 73',25);
    s+=tube('M246 149C343 81 667 219 794 148',18);
    s+=bell(921,135,100);
  }else if(tuba){
    // The wide upward bell returns into a doubled main bow.
    s+=tube('M177 93V174Q177 229 358 229H712Q826 229 826 156Q826 66 704 66H421',36);
    s+=tube('M736 91H400Q278 91 278 152Q278 197 387 197H620Q712 197 712 152',22);
    s+=tube('M331 152H691Q771 152 771 122Q771 88 693 88',18);
    s+=tube('M693 177C816 168 711 28 910 28',17);
    s+='<g transform="translate(1000 0) scale(-1 1)">'+mouth(21,28)+'</g>';
    s+='<g transform="translate(177 26) rotate(-90) scale(.45 1.35)">'+bell(0,0,100)+'</g>';
    s+=metal(125,130,104,21)+metal(134,166,88,12);
    s+=row(3,i=>tube(`M${347+i*116} 138q0 50 34 50t34 -50`,10));
  }else if(slide){
    s+=tube('M480 86H133Q68 86 68 124Q68 159 125 159H348',24);
    s+=bell(677,85,68);
    s+=mouth(170,219)+metal(235,207,98,23);
    s+=metal(182,84,14,70)+metal(274,92,15,126);
    s+=`<g class="w-stocks">${metal(310,150,493,15,'silver')}${metal(310,212,493,15,'silver')}</g>`;
    s+=`<g class="w-slide">${tube('M314 157H448Q486 157 486 188Q486 219 448 219H314',18)}${metal(308,150,25,79,'silver')}${metal(296,164,49,48)}${screw(321,188,9)}</g>`;
    s+=metal(120,146,217,23,'silver')+metal(232,207,106,23,'silver')+metal(250,147,18,80);
    s+=metal(309,143,29,30)+metal(309,203,29,30);
  }else{
    s+=tube('M60 110H738Q855 110 853 171Q852 228 722 228H403',19);
    s+=tube('M377 86H277Q208 86 208 159Q208 217 307 217H474',25);
    s+=metal(217,74,508,31);
    s+=bell(929,112,89)+mouth(34,110);
    s+=row(4,i=>metal(151+i*54,95,13,30,'silver'))+metal(748,117,16,112);
    s+=tube('M362 147Q200 141 283 187H472M591 149Q740 150 702 194H588',14);
    s+=ring(348,80,21,17,'none','gold',9);
  }

  if(!slide){
    const start=horn?353:tuba?410:365, gap=117;
    s+=row(3,i=>{
      const x=start+i*gap;
      const capSize=horn?32:28;
      const key=horn?
        ring(x,145,45,45,'gold','#49261b',3)+ring(x,145,35,35,'bell','#8f5531',3)+screw(x,145,10)+
        box(x-11,66,22,79,'tube',5,'#6d3916',2)+metal(x-37,49,74,43,'silver'):
        box(x-28,83,56,144,'tube',10,'#643716',3)+metal(x-34,80,68,24)+metal(x-30,210,60,22)+
        box(x-11,43,22,41,'tube',3)+metal(x-39,30,78,26,'silver');
      const capY=horn?69:43;
      const pad=`<g class="w-pressed">${ring(x,capY,35,capSize,'ivory','#7e4c2c',3)}${hot(x-35,capY-capSize,70,capSize*2,capSize)}${drawing('',1000*sx*factor,360*sy*scaleY,360,portrait).text(x,capY,String(i+1),'#33213a',clamp(sx*40*factor,10,17))}</g>`;
      return zone('valve'+i,[],t('Valve ','活塞 ')+(i+1),key+pad+area(x-gap/2,2,gap,235));
    });
  }
  // The position guide is also playable with one finger. The small circles
  // indicate the exact piston combination for the selected pitch.
  if(split){
    const left=tuba?92:horn?59:19;
    s=`<g transform="translate(${left} 14) scale(${factor} ${scaleY})">${s}</g>`;
    s+=text(792,40,t('Fingerings','指法'),'#e1dafa',clamp(sy*25,12,15));
  }
  const contact=split?94:slide?113:132;
  const guide=slide?169:104;
  s+=row(7,i=>{
    const x=split?792+(i<4?i-1.5:i-5)*contact:guide+i*contact, note=root-i;
    const y=split?(i<4?128:264):303;
    const height=split?109:88;
    const marks=slide?
      text(x,y-24,String(i+1),'#ffda8c',clamp(sx*33,10,13)):
      row(3,k=>ring(x+(k-1)*21,y-23,7,clamp(7*sx/sy,6,12),valves[i]&(1<<k)?'#ffdc87':'#25203e','#ffdc87',2));
    const body=box(x-contact*.46,y-height/2,contact*.92,height,'#17162e80',14,'#827dbe',1.5)+
      hot(x-contact*.44,y+height/2-9,contact*.88,8)+marks+label(x,y+(split?15:10),noteName(note),clamp(contact*sx*.4,10,17));
    const touch=area(x-contact/2,y-height/2,contact,height);
    const handle=slide?`<rect data-w-slide="pos${i}" x="${280+i*80}" y="132" width="80" height="116" fill="transparent" cursor="ew-resize"/>`:'';
    return zone('pos'+i,[note],(slide?t('Position ','把位 '):'')+(slide?(i+1)+' · ':'')+noteName(note),body+touch)+handle;
  });
  return s;
}

function harp(d,root,noteName,zone,t){
  // G diatonic, Richter tuning. This exact layout fits G3 through G6.
  const {path,box,ring,metal,screw,text,hot,area,label,sx,sy}=d;
  const blow=[0,4,7,12,16,19,24,28,31,36];
  const draw=[2,7,11,14,17,21,23,26,29,35];
  let s=box(24,58,952,175,'ebony',29,'#151027',5);
  s+=metal(26,100,948,74)+
    path('M20 100Q40 10 97 10H901Q960 12 980 101L966 109H35Z','silver','#20182f',3)+
    path('M20 170Q39 256 93 257H907Q963 253 980 168L959 159H46Z','silver','#20182f',3);
  s+=metal(42,105,915,10)+metal(42,158,915,10);
  s+=row(2,i=>screw(58+i*884,135,17));
  if(!d.portrait&&sx>.5){
    s+=box(33,55,51,32,'#f9f6fd',8)+box(33,182,51,32,'#f9f6fd',8)+
      text(58,71,t('Blow','吹'),'#262240',clamp(sx*19,9,12))+text(58,198,t('Draw','吸'),'#262240',clamp(sx*19,9,12));
  }
  const arrow='M36 65h35m-13 -11l13 11 -13 11';
  if(d.portrait||sx<=.5){
    s+=path(arrow,'none','#302746',5)+'<g transform="translate(106 270) scale(-1 -1)">'+path(arrow,'none','#302746',5)+'</g>';
  }
  s+=row(10,i=>{
    const x=83+i*84;
    const slot=box(x+7,111,70,50,'ebony',7,'#ffc856',4)+box(x+13,116,58,40,'#181425',6);
    const reed=[blow[i],draw[i]].map((p,r)=>{
      const y=r?219:53, note=root+p;
      const accent=hot(x+4,r?175:19,76,73,15)+hot(x+10,r?149:114,64,8,4);
      const key=box(x+6,y-30,72,60,'#f4f3ffb8',11,'#62536973',1.2)+accent+
        text(x+42,y,noteName(note),'#191629',clamp(sx*37,9,16))+area(x,r?135:6,84,127);
      return zone((r?'draw':'blow')+i,[note],(r?t('Draw','吸'):t('Blow','吹'))+' '+(i+1)+' · '+noteName(note),key);
    }).join('');
    return slot+text(x+42,136,String(i+1),'#ffdf9c',clamp(sy*35,10,14))+reed;
  });
  return s;
}

function accordion(d,root,noteName,zone,t){
  const {box,path,metal,screw,ring,hot,area,text,sx,sy}=d;
  const count=470*sy<252?8:15;
  const height=430/count;
  const keyRoot=count===15?Math.min(root,60):root;
  let s=box(79,14,824,440,'ebony',18,'#180f27',4);
  s+=box(290,18,358,432,'#261121',4);
  s+=`<g class="w-bellows">`;
  s+=row(16,i=>{
    const x=282+i*23;
    return box(x,18,23,432,'fold')+box(x+5,23,4,424,'#e8756d')+box(x+5,23,5,74,'silver')+box(x+5,373,5,74,'silver');
  });
  s+=row(3,i=>box(279,119+114*i,368,6,'#150e1d91'));
  s+='</g>';
  s+=box(23,4,285,461,'red',31,'#321827',4)+box(601,4,374,461,'red',31,'#321827',4);
  s+=box(38,20,249,430,'#241231',28,'#ec9791',3)+box(44,26,237,418,'#4b1930',25);
  s+=box(623,21,75,426,'mesh',29,'gold',5)+metal(714,21,238,426,'ebony');
  s+=row(5,i=>path(`M640 ${48+i*79}l21 -13 21 13 -21 13z`,'ivory','#5b3037',3));
  s+=row(4,i=>screw(i<2?300:609,i%2?434:36,8));
  s+=row(2,i=>box(282+i*319,89,25,284,'tube',9));
  s+=row(2,i=>box(287+i*316,127,17,205,'#632839',5));
  const bases=[41,48,43,50];
  const size=clamp(Math.min(sx*35,sy*44),9,14);
  s+=row(3,c=>text(89+c*72,61,[t('Bass','低音'),'M','m'][c],'#ffde93',size));
  s+=row(4,r=>row(3,c=>{
    const x=87+c*72, y=107+r*88+(2-c)*7;
    const bass=bases[r];
    const notes=c?[bass+12,bass+(c===1?16:15),bass+19]:[bass];
    const title=noteName(bass).slice(0,-1)+['','M','m'][c];
    const face=ring(x,y+4,32,33,'#180e22')+ring(x,y,30,31,'ivory','#f9c388',2)+hot(x-29,y-29,58,58,29);
    return zone('bass'+r+c,notes,title,`<g class="w-pressed">${face+text(x,y,title,'#311726',size)}</g>`+area(x-35,y-40,70,80));
  }));
  const white = i=>keyRoot+12*Math.floor(i/7)+scale[i%7];
  const font=clamp(height*sy*.8,9,14);
  s+=row(count,i=>{
    const n=white(i), y=20+height*i;
    return zone('key'+i,[n],noteName(n),box(718,y+1,231,height-2,'ivory',4)+
      hot(720,y+1,226,height-2)+text(909,y+height/2,noteName(n),'#30213e',font));
  });
  s+=row(count-1,i=>{
    if(white(i+1)-white(i)===1)return '';
    const n=white(i)+1, y=20+(i+1)*height;
    return zone('sharp'+i,[n],noteName(n),box(716,y-height*.31+3,141,height*.65,'#16111c90',5)+
      box(716,y-height*.33,136,height*.65,'ebony',5,'#21151a',2)+hot(719,y-height*.3,127,height*.59)+
      area(716,y-height*.46,138,height*.92));
  });
  const pull=path('M374 238H540M407 210L374 238L407 266M508 210L541 238L508 266','none','#fff4d7',7)+area(312,18,286,432);
  return s+zone('pull',[],t('Drag the bellows','拖动风箱'),pull);
}

export function mount({host,voice,octave,lo,hi,t,noteName,down,up,hit}){
  const id='bunlaWind'+(++serial)+'_';
  const isBrass=Object.hasOwn(brass,voice), slide=voice==='trombone';
  const accordionMode=voice==='accordion', harpMode=voice==='harmonica', pipes=voice==='sheng';
  const woodwind=!isBrass&&!accordionMode&&!harpMode&&!pipes;
  const h=accordionMode?470:isBrass?360:harpMode?270:pipes?400:260;
  const registers=isBrass?brass[voice].filter(p=>p>=lo+6&&p<=hi):[];
  const center=octave*12;
  let root=isBrass?registers.reduce((a,b)=>Math.abs(a-center-6)<=Math.abs(b-center-6)?a:b):
    harpMode?clamp(center,lo,hi-36):
    12*clamp(octave,Math.ceil(lo/12),Math.floor((hi-12)/12));
  const stage=document.createElement('div');
  stage.className='wind-stage';
  const breath=accordionMode?t('Bellows','风箱'):t('Breath','气息');
  const action=isBrass?t('Open','空管'):breath;
  const register=isBrass?`<select aria-label="${t('Open pitch','空管音高')}">${registers.map(n=>`<option value="${n}" ${n===root?'selected':''}>${noteName(n)}</option>`).join('')}</select>`:'';
  const windIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a2.5 2.5 0 1 0-2.5-2.5M3 16h9a3 3 0 1 1-3 3"/></svg>';
  stage.innerHTML=`<style>${css}</style>
    <div class="winds-body"></div>
    <div class="winds-controls">
      <button type="button" data-w-zone="air" aria-pressed="false" title="${isBrass?t('Play the open pitch','演奏空管音'):t('Play the last note','演奏上一个音')}">${windIcon}${action}</button>
      <input type="range" min="20" max="100" value="82" aria-label="${breath}" title="${breath}">
      ${register}<output></output>
    </div>`;
  host.append(stage);
  const body=stage.querySelector('.winds-body');
  const pressure=stage.querySelector('input');
  const readout=stage.querySelector('output');
  const ctl=new AbortController();
  const on=(el,name,fn)=>el.addEventListener(name,fn,{signal:ctl.signal});
  const zoneMap=new Map(), active=new Map(), sounding=new Map();
  let external=new Set(), last=[root], count=0, destroyed=false, lastFrame='';
  let selectedMask=0, pull=null, geometry='', controls=[], moving=null;
  function zone(key,notes,name,content){
    zoneMap.set(key,notes);
    return `<g data-w-zone="${key}" role="button" tabindex="0" aria-label="${name}" aria-pressed="false">${content}</g>`;
  }
  function draw(){
    const w=stage.clientWidth, b=stage.clientHeight;
    const size=w+':'+b+':'+root;
    if(!w||!b||geometry===size||destroyed)return;
    if(geometry)stop();
    geometry=size;
    const wide=w>610&&w/b>4.2;
    stage.classList.toggle('w-wide',wide);
    stage.classList.toggle('w-compact',w<410);
    const partWidth=w-(wide?119:0), partHeight=Math.max(1,b-(wide?0:38));
    const portrait=!accordionMode&&!pipes&&partHeight>partWidth*1.1;
    const ww=portrait?partHeight:partWidth, hh=portrait?partWidth:partHeight;
    const width=Math.min(ww,hh*(woodwind?7:accordionMode?3.8:5.25));
    const height=Math.min(hh,width/(woodwind||harpMode?1.85:accordionMode ? .95 : 1.4));
    const d=drawing(id,width,height,h,portrait);
    zoneMap.clear();
    const hardware=woodwind?wood(d,voice,root,noteName,zone):
      pipes?sheng(d,root,noteName,zone):
      isBrass?brassBench(d,voice,root,noteName,zone,t):
      harpMode?harp(d,root,noteName,zone,t):accordion(d,root,noteName,zone,t);
    const view=portrait?`${h} 1000`:`1000 ${h}`;
    const transform=portrait?`translate(${h} 0) rotate(90)`:'';
    body.innerHTML=`<svg viewBox="0 0 ${view}" preserveAspectRatio="none" width="${portrait?height:width}" height="${portrait?width:height}" xmlns="http://www.w3.org/2000/svg">
      ${defs(id)}<g transform="${transform}">${hardware}</g></svg>`;
    controls=[...stage.querySelectorAll('[data-w-zone]')];
    moving=body.querySelector('.w-slide,.w-bellows');
    lastFrame='';
    paint();
  }

  function setPressure(value){
    pressure.value=String(clamp(Math.round(value),20,100));
    pressure.style.setProperty('--pct',((+pressure.value-20)*1.25)+'%');
    pressure.setAttribute('aria-valuetext',pressure.value+'%');
    if(accordionMode&&moving)moveBellows(sounding.size>0);
  }
  function moveBellows(playing){
    const width=pull!==null ? .68+.32*(+pressure.value-20)/80 : playing ? .9 : 1;
    moving.style.transform='translateX('+(601*(1-width))+'px) scaleX('+width+')';
  }
  function paint(){
    if(destroyed)return;
    const notes=new Set([...sounding.keys(),...external]);
    const pitches=sounding.size?[...sounding.keys()]:[...external];
    const pitch=pitches[0]??last[0], pos=root-pitch;
    const keys=new Set(active.values());
    const frame=[...notes].join('/')+':'+[...keys].join('/')+':'+pitch+':'+selectedMask;
    if(frame===lastFrame)return;
    lastFrame=frame;
    stage.classList.toggle('w-playing',notes.size>0);
    readout.textContent=noteName(pitch);
    const mask=selectedMask||valves[pos]||0;
    const cutoff=woodwind?scale.indexOf(pitch-root):-1;
    for(const el of controls){
      const key=el.dataset.wZone;
      const list=zoneMap.get(key);
      let lit=keys.has(key);
      if(key.startsWith('valve'))lit=notes.size>0&&!!(mask&(1<<Number(key.slice(-1))));
      else if(list?.length)lit=lit||list.every(n=>notes.has(n));
      if(el.classList.contains('w-lit')!==lit){
        el.classList.toggle('w-lit',lit);
        el.setAttribute('aria-pressed',String(lit));
      }
      if(key.startsWith('hole')){
        el.classList.toggle('w-closed',notes.size>0&&cutoff>=0&&Number(key.slice(-1))<7-cutoff);
      }
    }
    if(slide&&moving){
      const offset=clamp(pos,0,6)*80;
      moving.style.transform='translateX('+offset+'px)';
      body.querySelector('.w-stocks').style.transform='scaleX('+((offset+12)/493)+')';
    }
    if(accordionMode&&moving)moveBellows(notes.size>0);
  }

  // Do not stop a pitch still held by a second finger or shared bass chord.
  function sound(pen=1){
    const keys=[...active.values()].filter(k=>k!=='pull');
    const chord=accordionMode||pipes||harpMode;
    const desired=new Set();
    selectedMask=0;
    for(const key of keys)if(key.startsWith('valve'))selectedMask|=1<<Number(key.slice(-1));
    if(selectedMask){
      const semitones=[2,1,3].reduce((n,d,i)=>n+(selectedMask&(1<<i)?d:0),0);
      desired.add(root-semitones);
    }else{
      for(const k of (chord?keys:keys.slice(-1))){
        const pitches=k==='air'?(isBrass?[root]:last):zoneMap.get(k);
        if(pitches)for(const pitch of pitches)desired.add(pitch);
      }
    }
    if(desired.size)last=[...desired];
    for(const [pitch,token] of sounding)if(!desired.has(pitch)){
      sounding.delete(pitch);
      up(token);
    }
    for(const pitch of desired){
      if(sounding.has(pitch)||pitch<lo||pitch>hi)continue;
      const token=id+(++count);
      sounding.set(pitch,token);
      down(token,pitch,clamp((+pressure.value/82)*pen,.16,1.2));
      if(destroyed)return;
    }
    paint();
  }

  function stop(){
    const pointers=[...active.keys()];
    active.clear();pull=null;selectedMask=0;
    for(const pointer of pointers)if(typeof pointer==='number'&&stage.hasPointerCapture(pointer))stage.releasePointerCapture(pointer);
    const tokens=[...sounding.values()];
    sounding.clear();
    tokens.forEach(token=>up(token));
    paint();
  }
  const keyOf=target=>target?.closest?.('[data-w-zone]')?.dataset.wZone||target?.dataset?.wSlide;
  const strength=e=>e.pointerType==='pen'&&e.pressure>0 ? .5+e.pressure : 1;
  function movePull(e){
    const rect=body.querySelector('svg').getBoundingClientRect();
    setPressure(20+80*(e.clientX-rect.x-rect.width*.31)/(rect.width*.29));
  }
  on(stage,'pointerdown',e=>{
    if(e.button!==0)return;
    const key=keyOf(e.target);
    if(!key)return;
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    active.set(e.pointerId,key);
    if(key==='pull'){pull=e.pointerId;movePull(e);}
    sound(strength(e));
  });
  on(stage,'pointermove',e=>{
    const previous=active.get(e.pointerId);
    if(!previous||previous==='air')return;
    if(previous==='pull'){movePull(e);return;}
    const target=document.elementFromPoint(e.clientX,e.clientY);
    if(!stage.contains(target))return;
    const key=keyOf(target);
    if(!key||key===previous||key==='air'||key==='pull')return;
    active.set(e.pointerId,key);
    sound(strength(e));
  });
  function release(e){
    if(!active.delete(e.pointerId))return;
    if(e.pointerId===pull)pull=null;
    sound();
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])on(stage,name,release);
  on(stage,'contextmenu',e=>{if(keyOf(e.target))e.preventDefault();});
  on(stage,'keydown',e=>{
    const key=keyOf(e.target);
    if(!key||!['Enter',' '].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    if(e.repeat)return;
    if(key==='pull'){setPressure(82);return;}
    active.set('kbd',key);sound();
  });
  on(stage,'keyup',e=>{
    if(!['Enter',' '].includes(e.key)||!active.delete('kbd'))return;
    e.preventDefault();e.stopPropagation();
    sound();
  });
  // A screen reader can activate a button without a pointer or key sequence.
  on(stage,'click',e=>{
    if(e.detail!==0)return;
    const key=keyOf(e.target);
    if(!key)return;
    if(key==='pull'){setPressure(82);return;}
    const pitches=key==='air'?(isBrass?[root]:last):key.startsWith('valve')?
      [root-[2,1,3][Number(key.slice(-1))]]:zoneMap.get(key);
    if(pitches)for(const p of pitches)hit(p,+pressure.value/82,380);
  });
  on(stage,'focusout',()=>{if(active.delete('kbd'))sound();});
  on(pressure,'input',()=>setPressure(+pressure.value));
  if(isBrass)on(stage.querySelector('select'),'change',e=>{
    root=Number(e.target.value);last=[root];draw();
    hit(root,+pressure.value/82,280);
  });
  on(window,'blur',stop);
  on(document,'visibilitychange',()=>{if(document.hidden)stop();});
  setPressure(82);draw();
  const observer=new ResizeObserver(draw);
  observer.observe(stage);
  const hint=slide?t('Drag the slide through seven positions.','拖动拉管，试试七个把位。'):
    isBrass?t('Hold valves together, or tap a fingering.','组合按下阀键，或点下方指法。'):
    accordionMode?t('Drag the bellows, then play bass and keys.','拖风箱调力度，再弹贝斯和琴键。'):
    harpMode?t('G harp · One edge blows, the other draws.','G 调口琴 · 沿孔滑奏，换边切换吹吸。'):
    pipes?t('Hold several pipes for a chord.','同时按下多根笙管演奏和弦。'):
    t('Slide along the finger holes. Adjust breath for the next note.','沿音孔滑奏，调节下一音的气息。');
  return {hint,
    reset:stop,
    sync(notes){if(!destroyed){external=new Set(notes);paint();}},
    destroy(){
      if(destroyed)return;
      destroyed=true;observer.disconnect();ctl.abort();stop();stage.remove();
    }
  };
}

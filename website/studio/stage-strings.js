// SPDX-License-Identifier: Apache-2.0
// The still canvas holds the instrument and the clear one only its speaking strings.
// All geometry and interaction below share CSS pixels, including in a rotated portrait view.
const guitar = [64,59,55,50,45,40], bass = [43,38,33,28], cello = [57,50,43,36];
const tuning = {
  guitar, nylon:guitar, overdrive:guitar, distortion:guitar, bass, pipa:[57,52,50,45],
  strings:cello, cello, violin:[76,69,62,55], viola:[69,62,55,48], contrabass:bass, erhu:[69,62],
  guqin:[36,38,41,43,45,48,50]
};
const bowed = new Set(['violin','viola','cello','contrabass','erhu','strings']);
const hui = [1/8,1/6,1/5,1/4,1/3,2/5,1/2,3/5,2/3,3/4,4/5,5/6,7/8];
const lengths = [90,84.5,80,75,72,67.5,63,59,55,51,46.5,42.5,38,34,32,28.5,26,23,20,18,15.5];
const brass=['#5d300c','#dda050','#ffec9e','#b77721','#f8c75e','#7b3f10'];
const silver=['#292633','#9b959b','#fffff7','#83787b','#e4dedd','#3d3235'];
const ebony=['#160f10','#423036','#1f191b','#110b0e','#533a32','#190f11'];
const maple=['#6c2710','#bd6332','#edac66','#f4c677','#dc8c46','#69230e'];
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const sequence=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const curve=(c,d,fill,stroke,width=1)=>{
  const p=typeof d==='string'?new Path2D(d):d;
  if(fill){c.fillStyle=fill;c.fill(p);}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p);}
  return p;
};
function line(c,x,y,u,v,color,width=1){
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function ellipse(c,x,y,rx,ry,fill,stroke,width){
  const path=new Path2D();path.ellipse(x,y,rx,ry,0,0,Math.PI*2);
  return curve(c,path,fill,stroke,width);
}
function box(c,x,y,w,h,r,fill,stroke,width){
  const path=new Path2D();if(path.roundRect)path.roundRect(x,y,w,h,r);else path.rect(x,y,w,h);
  return curve(c,path,fill,stroke,width);
}
function ramp(gradient,colors){
  colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
  return gradient;
}
const along=(c,x,w,colors)=>ramp(c.createLinearGradient(x,0,x+w,0),colors);
const across=(c,y,h,colors)=>ramp(c.createLinearGradient(0,y,0,y+h),colors);
function pin(c,x,y,r,colors=brass){
  ellipse(c,x,y,r,r,along(c,x-r,r*2,colors),'#27140e',.7);
  ellipse(c,x-.1*r,y-.14*r,r*.43,r*.43,'#563019','#ffe6b7',.6);
}
function label(c,x,y,text,size,color='#ffe7ac'){
  c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';
  c.font='650 '+size+'px ui-rounded,system-ui,sans-serif';
  const rotate=Math.abs(c.getTransform().a)<.01;
  if(rotate){c.save();c.translate(x,y);c.rotate(-Math.PI/2);x=y=0;}
  if(color==='#fff0d8'){
    c.lineWidth=3;c.lineJoin='round';c.strokeStyle='#21101bb0';c.strokeText(text,x,y);
  }
  c.fillText(text,x,y);
  if(rotate)c.restore();
}
// Fine bookmatched grain is rendered once per resize. Do not put texture in the animation loop.
function grain(c,outline,x,y,w,h){
  c.save();c.clip(outline);
  for(let i=0;i<h;i+=1.8){
    const j=y+i, a=2*Math.sin(i*.08)+Math.cos(i*.37);
    c.beginPath();c.moveTo(x,j);c.bezierCurveTo(x+w*.3,j+a*3,x+w*.55,j-a,x+w,j+a*1.4);
    c.lineWidth=.48+Math.sin(i*.19)*.2;c.strokeStyle=Math.sin(i*4)>0?'#18080a45':'#fff4b22c';c.stroke();
  }
  c.restore();
}
function neckBody(c,v,w,h,wires,end){
  const bow=bowed.has(v), pear=v==='pipa', electric=['bass','overdrive','distortion'].includes(v);
  const bodyX=w*.47, bodyW=w-bodyX;
  c.save();c.translate(bodyX,h*.5);c.scale(bodyW/530,h/360);
  // View from the player, the outer bouts continue beyond the edge in close-up.
  const shape=pear
    ? 'M0 -89 C92 -91 113 -147 271 -167 C404 -184 526 -126 526 0 C526 126 404 184 271 167 C113 147 92 91 0 89Z'
    : bow
    ? 'M35 0 Q34 -200 160 -199 L218 -178 C166 -130 339 -114 302 -183 L393 -224 C559 -220 555 219 393 224 L302 183 C339 114 166 130 218 178 L160 199 Q34 200 35 0Z'
    : electric
    ? 'M107 0 C200 -176 -22 -123 23 -181 C78 -245 188 -128 252 -159 C547 -277 523 -117 523 0 C523 126 495 250 297 196 C117 148 141 126 73 161 C12 197 38 93 107 77Z'
    : 'M0 0 C-6 -129 6 -222 145 -168 C261 -119 311 -234 402 -215 C567 -181 560 181 402 215 C311 234 261 119 145 168 C6 222 -6 129 0 0Z';
  const finishes={
    bass:['#ebbc6b','#a04c29','#4a1821','#140d12'],
    overdrive:['#fd8445','#ad2230','#5d0e2c','#1d0818'],
    distortion:['#568591','#25455b','#111526','#020208'],
    pipa:['#fff1c4','#efca84','#c78744','#723318'],
    nylon:['#f5c583','#d7903d','#af5626','#582412'],
    violin:['#ffbb45','#df7c12','#a03e12','#3a120d'],
    viola:['#eaa43b','#a9440b','#7e2814','#26090c'],
    cello:['#ed9037','#aa3f12','#6c180e','#320b08'],
    contrabass:['#f9c170','#b15432','#5d291b','#1b0e09']
  };
  const colors=finishes[v]||(bow?['#ffa93c','#c26013','#8a280e','#36130e']:['#ffe0a5','#e5a453','#b15d23','#622313']);
  const light=ramp(c.createRadialGradient(290,-38,22,300,0,246),colors);
  const body=curve(c,shape,light,'#1a0f0d',16);
  curve(c,body,null,bow?'#d37433':'#eac892',8);
  curve(c,body,null,'#4d1c0f',3);
  if(!electric)grain(c,body,0,-231,530,462);
  c.save();c.clip(body);
  box(c,0,-222,530,445,0,across(c,-197,400,['#ffeaa437','#ffffff00','#11040210','#00000066']));
  if(pear){
    // A matched pair of crescent sound holes, with the pinwheel inlaid between them.
    for(const sign of [-1,1]){
      c.save();c.scale(1,sign);
      curve(c,'M225 115 Q286 87 344 115 Q288 47 225 115Z','#4b2310','#ffe9a6',3);
      curve(c,'M233 113 Q285 92 336 113 Q286 57 233 113Z','#23130e');
      c.restore();
    }
    c.save();c.translate(288,0);
    ellipse(c,0,0,54,54,'#71351e44','#964421',1.5);
    for(let i=0;i<8;i++){
      c.rotate(Math.PI/4);
      curve(c,'M0 5 Q-24 29 0 50 Q22 26 0 5Z','#b15b2875','#86391e',1.4);
      curve(c,'M0 14 Q-15 24 0 37 Q15 25 0 14Z','#f9d991','#8d3615',1.2);
    }
    ellipse(c,0,0,10,10,'#407468','#693112',3);
    c.restore();
  }
  if(bow){
    for(const sign of [-1,1]){
      c.save();c.scale(1,sign);
      curve(c,'M200 121 C221 147 324 110 355 121 Q368 126 367 114 C339 87 258 130 213 117Z','#251109','#f7a948',1.8);
      ellipse(c,203,119,9,8,'#1b0704','#ffb45a',2);ellipse(c,362,114,8,7,'#1b0704','#ffb45a',2);
      curve(c,'M277 108 L286 117 L281 129 L276 119Z','#200c06');
      c.restore();
    }
  }
  c.restore();c.restore();
  const cy=h/2, span=wires.at(-1).y-wires[0].y, y=cy-span/2;
  if(!electric&&!bow&&!pear){
    const x=.747*w, r=Math.min(.085*w,.43*h);
    const rings=['#eaaf6a','#1f100b','#fbd587','#682b18','#b8793a','#512115','#2c1511','#f9ce74','#34190b','#100a0d'];
    rings.forEach((color,i)=>ellipse(c,x,cy,r*(1-i*.028),r*(1-i*.028),color));
    for(let i=0;i<72;i++){
      const a=i*Math.PI/36;
      line(c,x+r*.854*Math.cos(a),cy+r*.854*Math.sin(a),x+r*.918*Math.cos(a+.028),cy+r*.918*Math.sin(a+.028),i%2?'#f3cb87':'#2f1712',r*.035);
    }
    ellipse(c,x,cy,r*.725,r*.725,across(c,cy-r*.7,1.4*r,['#0c0708','#28110c','#522417']));
  }
  if(electric){
    for(const frac of [.713,.802]){
      const x=frac*w, a=.028*w;
      box(c,x-a,y-h*.1,2*a,span+h*.2,5,'#120f14','#5d4e47',2);
      for(const row of [-1,1]){
        box(c,x+a*row*.45-a*.38,y-h*.065,a*.76,span+h*.13,3,along(c,x-a,2*a,['#181721','#555054','#16121a']),'#06040c');
        for(const wire of wires)pin(c,x+a*row*.45,wire.y,Math.min(h*.028,w*.008),silver);
      }
    }
  }
  if(bow){
    const x=end+w*.05;
    curve(c,'M'+x+' '+(y-6)+' Q'+(w*.966)+' '+(y-6)+' '+w+' '+(cy-h*.09)+' V'+(cy+h*.09)+' Q'+(w*.966)+' '+(y+span+6)+' '+x+' '+(y+span+6)+'Z',across(c,y-6,span+12,ebony),'#221011',1.8);
    box(c,end-4,y-h*.055,8,span+h*.11,2,along(c,end-4,8,maple),'#70360e',1);
    for(const wire of wires){
      line(c,end,wire.y,x+4,wire.y,'#ffe4c1',1.25);
      pin(c,x+4,wire.y,Math.min(4,h*.025));
    }
  }else{
    const x=end-w*.012, width=.069*w;
    box(c,x,y-h*.087,width,span+h*.174,5,along(c,x,width,electric?silver:ebony),'#160b08',1.6);
    box(c,end-1.5,y-2,3,span+4,1,electric?'#b8b3b1':'#ffeece');
    for(const wire of wires){
      line(c,end,wire.y,end+w*.033,wire.y,'#d3b589',1);
      pin(c,end+w*.033,wire.y,Math.min(5,h*.025),electric?silver:brass);
    }
  }
}

function erhuBody(c,w,h,wires,end){
  const cx=.812*w,cy=h*.5,ry=Math.min(.47*h,.263*w),rx=Math.min(.175*w,ry*1.4);
  // Endpin, shaft and a pair of carved pegs above the silk nut binding.
  box(c,cx,cy-h*.045,w-cx,h*.09,4,across(c,cy-h*.045,.09*h,ebony),'#42210e',.9);
  const stem=Math.min(h*.235,w*.095);
  for(const [x,sign] of [[.143*w,-1],[.225*w,1]]){
    c.save();c.translate(x,cy);c.scale(1,sign);
    const top=h*.13+stem,thick=Math.min(w*.026,h*.054);
    box(c,-thick*.3,0,thick*.6,top,.3,along(c,-thick*.3,thick*.6,ebony));
    box(c,-thick*.7,top-stem,thick*1.4,stem,thick*.5,along(c,-thick*.7,thick*1.4,ebony),'#130b08',1);
    for(const pos of [0,.12,.8,.92])
      box(c,-thick*.73,top-stem+pos*stem,thick*1.46,Math.max(1,stem*.07),1,along(c,-thick,thick*2,brass));
    c.restore();
  }
  box(c,0,cy-h*.07,cx,h*.14,0,across(c,cy-h*.07,h*.14,ebony),'#100705',1);
  for(let i=0;i<3;i++)box(c,w*.104+i*4,cy-h*.079,3,h*.158,1,'#b79965');
  c.save();c.translate(cx,cy);c.scale(rx/100,ry/100);
  const hex='M-54 -91 L54 -91 L105 0 L54 91 L-54 91 L-105 0Z';
  curve(c,hex,'#ab7046','#180b0a',17);curve(c,hex,null,'#723520',12);curve(c,hex,null,'#f7ba6e',2);
  c.clip(new Path2D(hex));
  for(let i=-10;i<=10;i++)for(let j=-8;j<=8;j++){
    const x=j*16+8*(i%2),y=i*10;
    const tone=Math.sin(j*1.4+Math.cos(i*.7))+Math.sin(i*.7);
    curve(c,'M'+x+' '+y+'l8 -5 8 5 -8 5Z',tone>.64?'#573021':tone<-.75?'#e8b46a':'#96502b','#29150f',1);
  }
  ellipse(c,0,0,115,115,ramp(c.createRadialGradient(0,-10,0,0,0,105),['#ffba5438','#31100048','#160808dc']));
  c.restore();
  box(c,end-5,wires[0].y-5,10,wires[1].y-wires[0].y+10,3,along(c,end-5,10,maple),'#371a0f');
}


function neck(c,{voice:v,w,h,notes,first,count,noteName}){
  const isBowed=bowed.has(v),erhu=v==='erhu',pipa=v==='pipa',heavy=v==='bass'||v==='contrabass';
  const nut=Math.max(38,w*.067), edge=w*(erhu? .623:.642), end=w*(erhu? .832:isBowed? .803:.878);
  const row=h*(erhu? .42:isBowed? .53:pipa? .57:.736)/notes.length;
  const top=(h-notes.length*row)*.5;
  const color=heavy?'#ebedf6':pipa?'#ffeba6':'#ebded0';
  const wires=notes.map((n,i)=>({
    a:nut,b:end,y:top+(i+.5)*row,n,
    width:Math.min(row*.18,(heavy?1.8:1.08)+i*(heavy? .57:.31)),
    color:i>=3&&!isBowed&&v==='guitar'?'#ffdd98':color
  }));
  if(erhu)erhuBody(c,w,h,wires,end);
  else neckBody(c,v,w,h,wires,end);

  const base=top-3,height=h-2*base;
  if(!erhu){
    const colors=pipa?['#723515','#d0964a','#d09851','#e6ac5a','#7c3d1d']:isBowed?['#18141a','#393338','#21191d','#141018']:['#261114','#593328','#321817','#522a24','#211012'];
    const board=box(c,nut-4,base,edge-nut+4,height,pipa?2:5,across(c,base,height,colors),'#100a0d',3);
    grain(c,board,nut-4,base,edge-nut+4,height);
    for(const y of [base+2,base+height-2])line(c,nut,y,edge-4,y,isBowed?'#fff7cf66':'#f3ce92',1.8);
  }
  box(c,0,base,nut-2,height,5,across(c,base,height,ebony),'#7c5947',1.5);
  box(c,nut-3,base,6,height,1,along(c,nut-3,6,['#674632','#ffe6ad','#ffefd7','#694933']));
  for(const wire of wires){
    if(erhu)line(c,nut,wire.y,w*.115,h*.5,'#ddc093',.8);
    label(c,nut*.48,wire.y,noteName(wire.n),Math.min(15,nut*.35,row*.68));
  }
  // Equal temperament spacing, shown as a movable section of the fingerboard.
  const frets=sequence(count+1,i=>nut+(edge-nut)*(1-2**(-i/12))/(1-2**(-count/12)));
  for(let i=1;i<=count;i++){
    const number=first+i, x=frets[i], mid=(x+frets[i-1])/2;
    if(!isBowed){
      const width=pipa?Math.min(12,w*.012):Math.min(5,w*.008);
      box(c,x-width/2,base+1,width,height-2,1,along(c,x-width/2,width,pipa?['#5e250d','#eab475','#ffeab4','#8e4714']:silver),'#0e060980',.9);
      if([0,3,5,7,9].includes(number%12)){
        const r=Math.min(row*.17,(x-frets[i-1])*.16,7);
        for(const y of number%12?[h*.5]:[h*.5-row,h*.5+row]){
          ellipse(c,mid,y,r,r,across(c,y-r,r*2,pipa?ebony:['#e5dec8','#fdf8e2','#9e9d89']),'#210d0e',.9);
        }
      }
    }else{
      line(c,x,base+3,x,base+height-3,erhu?'#ebdaf133':'#fcead423',.9);
      if([0,5,7].includes(number%12))ellipse(c,mid,h*.5,3,3,'#f6d496');
    }
    const font=Math.min(13,top*.58,(x-frets[i-1])*.51);
    if(!isBowed||number%2===1||number%12===0){
      label(c,mid,top-3-Math.min(top*.44,13),String(number),font,'#fff0d8');
    }
  }
  // The open lane and the large body on the right are separate gestures.
  const stops=frets.map((x,i)=>({offset:i?first+i:0,stop:i?x:nut,display:i?(x+frets[i-1])/2:nut*.5}));
  return {wires,row,edge,stops,locate:x=>stops.find(s=>x<=s.stop)||stops[0]};
}

function zither(c,{voice,w,h,notes,first,noteName}){
  const qin=voice==='guqin', a=w*.061,b=w*(qin? .902:.864), inset=h*(qin? .17:.075);
  const row=(h-inset*2)/notes.length;
  c.save();c.scale(w/1000,h/400);
  const shape=qin
    ? 'M14 40 Q120 50 171 45 C205 43 202 63 238 49 L553 27 Q569 47 609 40 L652 37 Q683 34 686 21 L870 10 Q907 7 918 29 L983 39 Q1008 193 983 361 L918 371 Q907 393 870 390 L686 379 Q683 366 652 363 L609 360 Q569 353 553 373 L238 351 C202 337 205 357 171 355 Q120 350 14 360 Q-6 200 14 40Z'
    : 'M12 20 Q460 4 974 12 Q1007 200 974 388 Q460 396 12 380 Q-4 200 12 20Z';
  const body=curve(c,shape,across(c,0,400,qin?['#200e10','#84352a','#270f13','#431713','#1b0b0f','#732319','#1a0809']:maple),'#130809',8);
  curve(c,body,null,'#cf8547',2);
  grain(c,body,0,0,1000,400);
  c.clip(body);
  if(!qin){
    for(const [x,width] of [[0,65],[861,145]]){
      box(c,x,0,width,400,0,along(c,x,width,['#271113','#6a2921','#3a1613','#57231c','#1c0908']));
      for(const m of [9,13,width-13,width-9])line(c,x+m,0,x+m,400,'#e2af6e',1.4);
    }
    for(const y of [23,377])line(c,63,y,861,y,'#6e321a',4);
    for(let i=0;i<10;i++){
      const x=31,y=38+i*36;
      curve(c,'M'+x+' '+y+'l10 13 -10 13 -10 -13Z',null,'#ce945a',1.3);
    }
  }
  c.restore();
  for(const x of [a,b]){
    const width=Math.min(11,w*.012);
    box(c,x-width*.5,inset*.78,width,h-inset*1.56,2,along(c,x-width*.5,width,ebony),'#2c130e',1.2);
    line(c,x,inset*.82,x,h-inset*.82,'#ddad6e',1.6);
  }
  const stops=qin?[[5,.25],[7,1/3],[12,.5],[0,.84]].map(([offset,pos])=>
    ({offset,stop:offset?a+(b-a)*pos:a,display:a+(b-a)*pos})):[{offset:0}];
  if(qin){
    hui.forEach((f,i)=>{
      const x=a+f*(b-a),r=Math.min(6,row*.16,w*.008),y=inset*.84;
      ellipse(c,x,y,r,r,across(c,y-r,r*2,['#fffff0','#e7debc','#91b4b6']),'#361518',.8);
      if([3,4,6].includes(i))label(c,x,h-inset*.99,String(13-i),Math.min(14,row*.64));
    });
  }
  const wires=notes.map((n,i)=>{
    const y=inset+(i+.5)*row, index=first+i;
    const left=qin?a:b-(b-a)*lengths[index]/114;
    const width=Math.min(row*.24,1.1+(1-index/(qin?6:20))*1.38), jade=!qin&&n%12===9;
    const color=jade?'#25d6b1':'#ffe7b6';
    if(!qin){
      line(c,a,y+1.7,left,y+1.7,'#33130975',width+.7);
      line(c,a,y,left,y,jade?'#1c6f63':'#d8c9a6',width);
      const r=Math.min(row*.6,19);
      curve(c,'M'+left+' '+(y-r*.57)+'l'+(-1.3*r)+' '+(1.19*r)+' h'+(2*r)+'Z',along(c,left-r,r*1.8,ebony),'#3e1b13',1.4);
      box(c,left-r*.26,y-r*.43,r*.47,r*.85,.8,'#ffebbd','#603319',.7);
    }
    pin(c,b+w*.015,y,Math.min(4,row*.27));
    if(qin||n%12===2||row>25){
      label(c,(b+w)*.5,y,noteName(n),Math.min(14,w*.033,Math.max(9,row*.66)),jade?'#9af5e3':'#ffe4b2');
    }
    return {n,y,a:left,b,width,color};
  });
  const locate=x=>!qin?stops[0]:stops[(x-a)/(b-a)<7/24?0:(x-a)/(b-a)<5/12?1:(x-a)/(b-a)<.61?2:3];
  return {row,wires,stops,locate,edge:qin?a+.61*(b-a):0};
}


// Aligned with the Swift concert harp. Both ends of every live wire sit on real hardware.
function harp(c,{notes,w,h,noteName}){
  const sy=Math.min(h/440,w/505), sx=w/1000, y0=(h-sy*440)/2;
  const row=sx*790/(notes.length-1),smooth=x=>x*x*(3-2*x);
  const walnut=['#241014','#934421','#e08139','#652514','#260e0c'];
  const rim='#321806';
  c.save();c.translate(0,y0);c.scale(sx,sy);
  ellipse(c,174,419,165,11,'#09060d73');
  // Soundbox, bridges and the tapered slots along the lower edge.
  curve(c,'M60 360 L946 140 Q982 149 966 181 C716 257 423 351 161 407 Q73 418 60 360Z',
    ramp(c.createLinearGradient(490,268,506,327),walnut),rim,4);
  const face=curve(c,'M71 357 L945 148 L961 176 L147 390 L95 389Z',
    ramp(c.createLinearGradient(453,264,463,307),['#763719','#c57a37','#f5cd87','#ffdda4','#e4ac60','#a55b24']),rim,2.2);
  c.save();c.clip(face);
  for(let i=0;i<18;i++)line(c,112,360+i*1.6,953,162+i*.91,i%3?'#47230b44':'#fff7bf44',.55);
  c.restore();
  for(const [y,x,width,color] of [[355,149,2,'#ffe6a3'],[362,156,8,'#6f2c0c'],[361,155,4,'#ebb568'],[395,178,5,rim],[394,177,1.6,'#ffc261']]){
    line(c,y>390?139:90,y,y>390?963:947,x,color,width);
  }
  c.lineCap='round';
  for(let i=0;i<5;i++){
    const x=267+132*i,y=368-35*i,r=23-2.6*i;
    line(c,x-r,y+r*.268,x+r,y-r*.268,'#e59945',10-i);
    line(c,x-r,y+r*.268,x+r,y-r*.268,'#271305',7.5-i);
  }
  const rail=new Path2D('M61 63 H109 C248.57 63 388.13 125 527.7 125 C651.47 125 775.23 91 899 91 H915');
  for(const [dy,width,color] of [
    [-12,52,rim],[-14,47,along(c,48,903,walnut)],[-36,2.3,'#fbd18a'],[-31,2,'#481800'],[-28,1.3,'#ffb958'],
    [-8,29,along(c,88,821,brass)],[-22,1.6,'#fff2bf'],[-13,1,'#ffefa7'],[5,2.3,'#854318'],[7.4,1.3,'#fdb856']
  ]){
    c.save();c.translate(0,dy);curve(c,rail,null,color,width);c.restore();
  }
  const shoulder=curve(c,'M899 54 C973 51 960 121 973 155 Q973 186 930 172 C896 150 956 115 914 100 L909 100Z',along(c,899,75,walnut),rim,3);
  curve(c,shoulder,null,'#e5a34a',1);
  curve(c,'M914 61 Q958 60 962 140 Q966 161 949 161 Q933 155 945 145',null,'#ffc767',4);
  pin(c,947,151,5);
  // Fluted front pillar with turned capital and plinth.
  box(c,35,36,51,342,8,along(c,35,51,brass),rim,3);
  for(let i=0;i<7;i++){
    const x=41+i*6.5;
    box(c,x,95,4.6,229,2.3,along(c,x,4.6,['#633311','#b97b23','#ffdb78']));
  }
  for(const [y,width,height] of [[13,51,19],[26,70,9],[36,66,28],[63,76,7],[71,61,13],[84,62,8],[325,59,7],[333,62,16],[349,77,11],[360,84,21],[382,154,24]]){
    const x=Math.max(14,60-width*.5);
    box(c,x,y,width,height,4,along(c,x,width,y===36||y===360?walnut:brass),rim,2);
    line(c,x+4,y+2,x+width-4,y+2,'#fff1ad',1.3);
  }
  for(const x of [42,60,78])curve(c,'M'+x+' 38 l7 11 -7 11 -7 -11Z',across(c,38,22,brass),rim);
  box(c,16,406,176,9,3,along(c,16,176,walnut),rim,1.5);
  for(let i=0;i<7;i++){
    const x=51+i*21;
    line(c,x-7,401,x+4,418,'#361c08',7);
    line(c,x-7,401,x+4,418,'#cb913e',4);
    box(c,x-4,416,17,7,3,across(c,416,7,brass),rim,1);
  }
  c.restore();
  const r=Math.min(5,sy*4.42,sx*4.55);
  // Use the same longitudinal/transverse coordinate pair as the horizontal boards.
  const wires=notes.map((n,i)=>{
    const f=i/(notes.length-1), x=sx*(109+790*f);
    const a=y0+(f<.53?63+62*smooth(f/.53):125-34*smooth((f-.53)/.47))*sy;
    const b=y0+(358-189*f)*sy, marked=n%12===0||n%12===5;
    const color=n%12===0?'#ff5458':n%12===5?'#599eff':f<.29?'#d4dce3':'#ffedc7';
    const width=Math.min(row*.29, Math.max(.86,(1.94-.89*f)*Math.min(1.35,Math.sqrt(sx*sy)))+(marked? .64:0));
    line(c,x,a-17*sy,x,a,'#482710',Math.max(.75,r*.48));
    pin(c,x,a-17*sy,r*.9);pin(c,x,a,r);pin(c,x,b,r*.83);
    if(n%12===0&&sy>.48&&w>335)label(c,x,b+sy*14,noteName(n),Math.min(14,sy*16,sx*25),'#4d220e');
    return {a,b,y:x,n,color,width};
  });
  const stops=[{offset:0}];
  return {wires,row,vertical:true,stops,locate:()=>stops[0],edge:0};
}


// The triangular initial displacement is projected onto the first four string modes.
// Slow motion preserves pitch ordering while avoiding aliasing on a 60 Hz display.
function vibration(wire,{midi,stop},x,velocity,direction,now){
  const anchor=stop??wire.a;
  const p=x>anchor?clamp((x-anchor)/(wire.b-anchor),.06,.94):.16;
  const modes=[1,2,3,4].map(k=>Math.sin(k*Math.PI*p)/(k*k));
  const norm=modes.reduce((sum,m)=>sum+Math.abs(m),0);
  return {
    anchor,midi,now,modes:modes.map(m=>m/norm*direction*Math.sqrt(Math.min(1,velocity))),
    omega:2*Math.PI*clamp(4.45+(midi-54)*.047,3.1,6.8),loss:6.4-wire.width*.52
  };
}
function drawWire(c,wire,row,active,vib,age,bowing){
  const {a,b,y,color,width}=wire;
  const path=new Path2D();path.moveTo(a,y);
  if(vib){
    const {anchor,modes,omega,loss}=vib;
    const distance=Math.min(row*.36,7+width/2);
    const level=distance*(bowing? .46+.54*Math.exp(-age*loss):Math.exp(-age*loss));
    const m=modes.map((weight,i)=>weight*level*Math.cos(omega*age*(i+1))*Math.exp(-.48*i*age));
    path.lineTo(anchor,y);
    for(let j=1;j<48;j++){
      const a=Math.PI*j/48, s=Math.sin(a), d=2*Math.cos(a), s2=s*d, s3=s2*d-s;
      const v=m[0]*s+m[1]*s2+m[2]*s3+m[3]*(s3*d-s2);
      path.lineTo(anchor+(b-anchor)*j/48,y+v);
    }
  }
  path.lineTo(b,y);
  c.save();c.translate(.35,1.55);curve(c,path,null,'#0c060680',width+1.2);c.restore();
  if(active){
    curve(c,path,null,'#ffce6466',width+Math.min(row*.46,9));
    curve(c,path,null,'#ffcd55',width+2.1);
  }
  curve(c,path,null,active?'#fffde6':color,width);
  if(width>1.5){
    c.save();c.translate(0,-width*.29);curve(c,path,null,'#ffffffe6',.48);c.restore();
    c.save();c.translate(0,width*.35);curve(c,path,null,'#341d1266',.65);c.restore();
  }
}
function drawBow(c,x,y,w,h,age){
  const distance=h*.71, thickness=clamp(w*.012,4,12);
  c.save();c.translate(x,y);c.rotate(-.09);
  c.translate(0,Math.sin(age*5.7)*distance*.22);
  box(c,-thickness*.43,-distance,thickness*.86,distance*2,2,along(c,-thickness*.43,thickness*.86,['#c7a981','#fff2cc','#e8cda3']),'#5c311b');
  const stick=new Path2D();
  stick.moveTo(thickness*2,-distance);
  stick.quadraticCurveTo(thickness*.82,0,2*thickness,distance);
  curve(c,stick,null,'#40160a',thickness*.7);
  c.translate(-.9,0);curve(c,stick,null,'#d37838',thickness*.26);
  box(c,-thickness*.52,distance*.72,2.6*thickness,distance*.28,3,across(c,distance*.72,distance*.28,ebony),'#25110d',1.5);
  pin(c,thickness*.72,distance*.86,thickness*.54,silver);
  c.restore();
}

function playingHint(v,t){
  if(v==='harp')return t('Red C, blue F · Sweep left or right.','红色 C，蓝色 F · 左右滑动刮奏。');
  if(v==='guzheng')return t('Green A · Sweep across the strings near the saddle.','绿弦 A · 在岳山附近拂弦刮奏。');
  if(v==='guqin')return t('Pluck near the saddle · Stop at hui 10, 9 or 7.','靠近岳山弹散音，在十、九、七徽处按弦。');
  return bowed.has(v)
    ?t('Hold to bow · Slide along a string to change pitch.','按住运弓，沿弦滑动改变音高。')
    :t('Tap a fret · Hold a chord and sweep across the body.','点按品位，按住和弦后在琴身上扫弦。');
}
const natural=(low,high,pcs)=>sequence(high-low+1,i=>i+low).filter(n=>pcs.includes(n%12));

export function mount({host,voice,octave,lo,hi,t,noteName,down,up,hit}){
  const isHarp=voice==='harp',zheng=voice==='guzheng',qin=voice==='guqin',bow=bowed.has(voice);
  const notes=isHarp?natural(lo,hi,[0,2,4,5,7,9,11]):zheng?natural(lo,hi,[2,4,6,9,11]):tuning[voice];
  const hint=playingHint(voice,t), name=t('String instrument','弦乐演奏');
  const keyboard=t('Arrow keys choose a note. Hold Enter to play.','方向键选音，按住回车键演奏。');
  const still=document.createElement('canvas'),playing=document.createElement('canvas');
  const menu=document.createElement('select');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)'), listener=new AbortController();
  const on=(target,event,callback)=>target.addEventListener(event,callback,{signal:listener.signal});
  const fingers=new Map(),waves=new Map(),illuminated=new Map();
  let width=0,height=0,w,h,rotated,scale,board,external=new Set(),chosen=null;
  let frame=0,fade=0,dead=false,focusWire=0,focusStop=0,keyboardFocus=false;
  for(const layer of [still,playing]){
    Object.assign(layer.style,{position:'absolute',inset:'0',width:'100%',height:'100%',display:'block'});
  }
  still.setAttribute('aria-hidden','true');
  Object.assign(playing.style,{touchAction:'none',cursor:'crosshair',userSelect:'none',
    webkitUserSelect:'none',webkitTouchCallout:'none',outlineOffset:'-3px'});
  playing.tabIndex=0;
  playing.setAttribute('role','application');
  playing.setAttribute('aria-label',name);
  playing.setAttribute('aria-description',hint+' '+keyboard);
  menu.setAttribute('aria-label',isHarp||zheng?t('String range','琴弦范围'):bow?t('Finger positions','把位'):t('Fret range','品位范围'));
  Object.assign(menu.style,{position:'absolute',zIndex:1,right:'5px',bottom:'4px',maxWidth:'50%',
    color:'#ffedc2',backgroundColor:'#241e3eea',border:'1px solid #fff1d34a',
    font:'600 12px/1.2 system-ui,sans-serif',padding:'0 5px',borderRadius:'9px',cursor:'pointer',colorScheme:'dark'});
  if(zheng)Object.assign(menu.style,{top:'4px',left:'5px',bottom:'auto',right:'auto'});
  host.append(still,playing,menu);
  const bg=still.getContext('2d'), live=playing.getContext('2d');

  // Keep all open strings available. On narrow screens offer contiguous, enlarged
  // ranges instead of shrinking the fret spacing to fit an entire neck.
  function range(){
    const options=[],start=hi<=67?3:lo>=55?5:4;
    let initial=0;
    if(isHarp||zheng){
      options.push({first:0,count:notes.length,title:t('All ','全部 ')+notes.length});
      const count=isHarp?(w<500?8:15):(h<200?6:11);
      for(let i=0;i<notes.length-1;i+=count-1){
        const first=Math.min(i,notes.length-count);
        options.push({first,count,title:noteName(notes[first])+' – '+noteName(notes[first+count-1])});
      }
      if(octave!==start){
        const target=clamp(octave*12,lo,hi);
        initial=options.findIndex(({first,count},i)=>i>0&&notes[first+count-1]>=target);
      }
    }else if(!qin){
      const limit=Math.min(voice==='pipa'?30:24,hi-Math.max(...notes));
      const capacity=clamp(Math.floor((w*.635-Math.max(38,w*.067))/41),3,15);
      const span=Math.ceil(limit/Math.ceil(limit/capacity));
      for(let i=0;i<limit;i+=span){
        const first=i,count=Math.min(limit-i,span);
        const prefix=height<190?'':bow?t('Pos. ','把位 '):t('Frets ','品位 ');
        const title=prefix+(first+1)+'–'+(first+count);
        options.push({first,count,title});
      }
      initial=clamp(octave-start,0,options.length-1);
    }
    menu.hidden=!options.length;
    menu.style.height=(height>=220?36:30)+'px';
    menu.replaceChildren(...options.map(({first,title},i)=>new Option(title,(isHarp||zheng)&&!i?'all':String(first))));
    let selected=initial;
    if(chosen==='all')selected=0;
    else if(chosen!==null){
      // Enlarged pages share their boundary string. Prefer the page starting on it.
      for(const [index,option] of options.entries()){
        if(option.first<=Number(chosen))selected=index;
      }
    }
    menu.selectedIndex=Math.max(0,selected);
    return options[menu.selectedIndex]||{first:0,count:notes.length};
  }

  function draw(){
    const d=range();
    const visible=isHarp||zheng?notes.slice(d.first,d.first+d.count):notes;
    const data={voice,w,h,notes:visible,...d,noteName};
    const backdrop=ramp(bg.createRadialGradient(w*.42,h*.48,0,w*.5,h*.5,Math.hypot(w,h)*.61),['#463965','#312951','#19172d']);
    box(bg,0,0,w,h,0,backdrop);
    board=isHarp?harp(bg,data):qin||zheng?zither(bg,data):neck(bg,data);
    focusWire=0;focusStop=qin?board.stops.length-1:0;
    updateLabel();
    waves.clear();illuminated.clear();
    sync(external);
    requestPaint();
  }

  function resize(){
    if(dead)return;
    const x=host.clientWidth,y=host.clientHeight,z=clamp(window.devicePixelRatio||1,1,2);
    if(!x||!y||x===width&&y===height&&z===scale)return;
    reset();
    width=x;height=y;scale=z;
    rotated=!isHarp&&height>width*1.22;
    w=rotated?height:width;h=rotated?width:height;
    for(const layer of [still,playing]){
      layer.width=Math.round(width*scale);layer.height=Math.round(height*scale);
      const c=layer.getContext('2d');
      c.scale(layer.width/width,layer.height/height);
      if(rotated){c.translate(width,0);c.rotate(Math.PI/2);}
    }
    draw();
  }

  function requestPaint(){
    if(!frame&&!dead)frame=requestAnimationFrame(paint);
  }
  function paint(now){
    frame=0;
    if(dead||!board)return;
    live.clearRect(0,0,w,h);
    const held=new Map();
    for(const finger of fingers.values())held.set(finger.i,finger);
    let moving=false,stroke=null,wait=Infinity;
    if(board.vertical){live.save();live.transform(0,1,1,0,0,0);}
    board.wires.forEach((wire,i)=>{
      const wave=waves.get(i),finger=held.get(i),key=illuminated.get(i);
      const age=wave?Math.max(0,(now-wave.now)*.001):0;
      const sustaining=bow&&Boolean(finger||key);
      const animated=wave&&!reduce.matches&&(sustaining||age<5.3/wave.loss);
      const shining=wave&&age<.25;
      const active=Boolean(finger||key||shining);
      if(animated)moving=true;
      else if(shining)wait=Math.min(wait,251-age*1000);
      else if(wave)waves.delete(i);
      drawWire(live,wire,board.row,active,animated?wave:null,age,sustaining);
      if(sustaining&&!stroke){
        const x=finger?.x>board.edge?clamp(finger.x,board.edge,wire.b-5):board.edge+(wire.b-board.edge)*.58;
        stroke={x,y:wire.y,age:reduce.matches?0:age};
      }
    });
    if(board.vertical)live.restore();
    if(stroke)drawBow(live,stroke.x,stroke.y,w,h,stroke.age);
    const marks=new Map(illuminated);
    for(const f of fingers.values())marks.set(f.i,f);
    if(keyboardFocus&&!marks.has(focusWire))marks.set(focusWire,cursor());
    for(const [i,f] of marks){
      const wire=board.wires[i],x=f.display??(wire.b+wire.a)*.5;
      const px=board.vertical?wire.y:x,py=board.vertical?x:wire.y;
      const idle=keyboardFocus&&!held.has(i)&&!illuminated.has(i);
      const r=clamp(board.row*.32,5,15);
      ellipse(live,px,py,r,r,idle?'#231935ee':'#ffdc79','#fff3ca',1.5);
      if(!idle&&r<9)continue;
      const text=noteName(f.midi);
      const size=clamp(r*(text.length>2? .71:.84),9,13);
      label(live,px,py,text,size,idle?'#fff8e2':'#351916');
    }
    clearTimeout(fade);
    if(moving)requestPaint();
    else if(wait<Infinity)fade=setTimeout(requestPaint,wait);
  }

  function excite(f,velocity=1,direction=1){
    const wire=board.wires[f.i];
    const wave=vibration(wire,f,f.x??wire.a+.65*(wire.b-wire.a),velocity,direction,performance.now());
    waves.set(f.i,wave);
    requestPaint();
  }

  function sync(pitches){
    if(dead)return;
    external=new Set(pitches);
    if(!board||(!external.size&&!illuminated.size))return;
    const next=new Map();
    for(const midi of pitches){
      // A pitch may be available on several strings. Prefer the player's actual
      // contact, then the lowest visible stop on an unused string.
      let best=Array.from(fingers.values()).find(f=>f.midi===midi);
      if(!best){
        for(const [i,wire] of board.wires.entries()){
          if(next.has(i))continue;
          const stop=board.stops.find(s=>s.offset===midi-wire.n);
          if(stop&&(!best||stop.offset<best.offset))best={i,midi,...stop};
        }
      }
      if(!best)continue;
      if(illuminated.get(best.i)?.midi!==midi&&waves.get(best.i)?.midi!==midi)excite(best);
      next.set(best.i,best);
    }
    let changed=next.size!==illuminated.size;
    for(const [i,f] of next)if(illuminated.get(i)?.midi!==f.midi)changed=true;
    if(changed){
      illuminated.clear();
      for(const [i,f] of next)illuminated.set(i,f);
      requestPaint();
    }
  }

  function locate(i,x,id){
    const wire=board.wires[i], body=x>board.edge;
    let stop=board.locate(x);
    if(body){
      for(const [other,finger] of fingers){
        if(other!==id&&finger.i===i&&!finger.body&&finger.offset>stop.offset)stop=finger;
      }
    }
    const {offset,stop:anchor,display}=stop;
    return {i,x,offset,stop:anchor,display:body?clamp(x,wire.a,wire.b):display,midi:wire.n+offset,body};
  }

  function press(id,f,velocity,direction,intermediate=false){
    const sustained=!intermediate&&(bow||!f.body||id==='keyboard');
    const key='string-'+id;
    if(!intermediate){
      const last=fingers.get(id);
      fingers.set(id,{...f,sustained});
      if(last?.sustained)up(key);
    }
    excite(f,velocity,direction);
    if(sustained)down(key,f.midi,velocity,f.time);
    else hit(f.midi,velocity,bow?125:isHarp?780:560,f.time);
  }

  function point(event){
    const rect=playing.getBoundingClientRect();
    const u=(event.clientX-rect.left)*width/rect.width, v=(event.clientY-rect.top)*height/rect.height;
    const x=rotated?v:u,y=rotated?width-u:v;
    return board.vertical?{x:y,y:x}:{x,y};
  }
  function touch(event){
    if(dead||!board)return;
    const id=event.pointerId,last=fingers.get(id);
    if(event.type==='pointerdown'){
      if(event.button!==0)return;
      event.preventDefault();
      keyboardFocus=false;
      if(event.isTrusted)playing.setPointerCapture(id);
    }else if(!last)return;
    const {x,y}=point(event);
    const i=clamp(Math.round((y-board.wires[0].y)/board.row),0,board.wires.length-1);
    const f={...locate(i,x,id),y,time:event.timeStamp};
    const direction=last&&last.y>y?-1:1;
    const speed=last?Math.abs(y-last.y)/Math.max(5,event.timeStamp-last.time):0;
    const pressure=event.pressure>0?event.pressure:.5;
    const velocity=clamp(.76+pressure*.42+Math.min(.24,speed*.09),.66,1.26);
    if(last){
      if(last.i===i&&last.midi===f.midi&&last.body===f.body){
        Object.assign(last,f);
        requestPaint();
        return;
      }
      // Sampling the line at every crossed row also catches fast one-event sweeps.
      if(last.i!==i){
        for(let j=last.i+direction;j!==i;j+=direction){
          const k=(board.wires[j].y-last.y)/(y-last.y);
          const time=last.time+(f.time-last.time)*k;
          press(id,{...locate(j,last.x+(x-last.x)*k,id),time},velocity,direction,true);
        }
      }
    }
    press(id,f,velocity,direction);
  }
  function release(id){
    const last=fingers.get(id);
    if(!last)return;
    fingers.delete(id);
    if(last.sustained)up('string-'+id);
    requestPaint();
  }
  function reset(){
    for(const id of [...fingers.keys()]){
      release(id);
      if(id!=='keyboard'&&playing.hasPointerCapture(id))playing.releasePointerCapture(id);
    }
    clearTimeout(fade);waves.clear();requestPaint();
  }
  function cursor(){
    const wire=board.wires[focusWire],stop=board.stops[focusStop];
    return {i:focusWire,...stop,midi:wire.n+stop.offset,x:stop.display??(wire.a+wire.b)/2};
  }
  function updateLabel(){
    playing.setAttribute('aria-label',name+' · '+noteName(cursor().midi));
  }
  function navigate(e){
    if(!board||e.metaKey||e.ctrlKey||e.altKey||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();keyboardFocus=true;
    if(e.key==='Enter'){
      if(!e.repeat)press('keyboard',cursor(),1,1);
      return;
    }
    release('keyboard');
    let x=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft');
    let y=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp');
    if(rotated)[x,y]=[y,-x];
    if(board.vertical)[x,y]=[0,x||-y];
    focusWire=clamp(focusWire+y,0,board.wires.length-1);
    focusStop=clamp(focusStop+x,0,board.stops.length-1);
    updateLabel();requestPaint();
  }

  on(playing,'pointerdown',touch);
  on(playing,'pointermove',touch);
  for(const type of ['pointercancel','pointerup','lostpointercapture'])on(playing,type,e=>release(e.pointerId));
  on(playing,'contextmenu',e=>e.preventDefault());
  on(playing,'focus',()=>{keyboardFocus=true;requestPaint();});
  on(playing,'blur',()=>{keyboardFocus=false;release('keyboard');requestPaint();});
  on(playing,'keydown',navigate);
  on(playing,'keyup',e=>{if(e.key==='Enter'){e.stopPropagation();release('keyboard');}});
  const suspend=()=>{reset();sync(new Set());};
  on(window,'blur',suspend);
  on(document,'visibilitychange',()=>{if(document.hidden)suspend();});
  on(menu,'change',()=>{
    reset();chosen=menu.value;draw();
  });
  on(reduce,'change',requestPaint);
  const observer=new ResizeObserver(resize);
  observer.observe(host);
  resize();
  return {
    hint,sync,reset,
    destroy(){
      if(dead)return;
      dead=true;listener.abort();observer.disconnect();cancelAnimationFrame(frame);reset();
      still.remove();playing.remove();menu.remove();
    }
  };
}

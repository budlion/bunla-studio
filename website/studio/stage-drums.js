// SPDX-License-Identifier: Apache-2.0
// Physical percussion surfaces. Pixels and input zones share the same coordinates,
// independent of display scale. The Web Studio transport owns every sound and note-off.
const tau=2*Math.PI;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ink='#261b30', gold='#ffda7d', mint='#83f1d3';
const chrome=['#444157','#b8bfd2','#fffef8','#82879b','#333042','#b5bbc9','#424052'];
const brass=['#7a411c','#ffc258','#fff2b4','#b66a21','#533011','#ffc566','#6c381a'];

function colors(gradient,stops){
  stops.forEach((color,i)=>gradient.addColorStop(i/(stops.length-1),color));
  return gradient;
}
function linear(c,x,y,u,v,...stops){return colors(c.createLinearGradient(x,y,u,v),stops);}
function radial(c,x,y,r,...stops){return colors(c.createRadialGradient(x,y,0,x,y,r),stops);}
function path(c,p,fill,stroke,width=1){
  if(fill){c.fillStyle=fill;c.fill(p);}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(p);}
  return p;
}
function oval(c,x,y,a,b,fill,stroke,w){
  const p=new Path2D();
  p.ellipse(x,y,Math.max(.01,a),Math.max(.01,b),0,0,tau);
  return path(c,p,fill,stroke,w);
}
function box(c,x,y,w,h,r,fill,stroke,l){
  const p=new Path2D();
  if(p.roundRect)p.roundRect(x,y,w,h,r);else p.rect(x,y,w,h);
  return path(c,p,fill,stroke,l);
}
function line(c,x,y,u,v,color,width=1){
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function rod(c,x,y,u,v,width,tone=chrome){
  const length=Math.hypot(u-x,v-y);
  if(length<.01)return;
  const dx=width*(y-v)/(2*length),dy=width*(u-x)/(2*length);
  line(c,x,y,u,v,linear(c,x-dx,y-dy,x+dx,y+dy,...tone),width);
}
function text(c,value,x,y,size,color,limit=10000,weight=750){
  c.font=weight+' '+size+'px ui-rounded,"Avenir Next",system-ui,sans-serif';
  c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;
  c.fillText(value,x,y,limit);
}
function save(c,draw){c.save();draw();c.restore();}
function screw(c,x,y,r){
  oval(c,x,y,r,r,radial(c,x-.32*r,y-.47*r,r*1.55,'#fff','#9ea4b1','#363240'),'#2a2535',.65);
  line(c,x-r*.52,y+r*.38,x+r*.52,y-r*.38,'#373541',.75);
}
function glint(c,x,y,w,alpha=.32){
  box(c,x,y,w,.9,0,linear(c,x,y,x+w,y,'#fff0','rgba(255,255,255,'+alpha+')','#fff0'));
}
function woodgrain(c,p,x,y,w,h,count){
  save(c,()=>{
    c.clip(p);
    // Fixed brush strokes keep the grain stable while the stage resizes.
    for(let i=0;i<count;i++){
      const d=h*(i+.5)/count;
      const curve=new Path2D();
      curve.moveTo(x,y+d);
      curve.bezierCurveTo(x+w*.35,y+d+Math.cos(i*.23)*h*.042,x+w*.76,y+d+Math.sin(i*.42)*h*.03,x+w,y+d);
      path(c,curve,null,i%3?'#2b090813':'#fff1bd1a',i%7===0?1.4:.65);
    }
  });
}
function rosette(c,x,y,r){
  oval(c,x,y,r,r,radial(c,x,y,r,'#19101c','#28111a','#100818'),'#e1a357',1.3);
  oval(c,x,y,r*1.14,r*1.14,null,'#572617',r*.12);
  oval(c,x,y,r*1.28,r*1.28,null,'#ffd68b',.95);
  for(let i=0;i<32;i++){
    const a=tau*i/32;
    line(c,x+r*1.09*Math.cos(a),y+r*1.09*Math.sin(a),x+r*1.2*Math.cos(a+.07),y+r*1.2*Math.sin(a+.07),'#eac789',.9);
  }
}
function floor(c,w,h){
  box(c,0,0,w,h,0,linear(c,0,0,0,h,'#302c50','#211f39','#18162f'));
  const beam=radial(c,w*.5,-h*.24,Math.max(w*.64,h*1.05),'#8274b96b','#51447a38','#211e3900');
  box(c,0,0,w,h,0,beam);
  for(let y=0;y<h;y+=4)line(c,0,y,w,y,'#ffffff06',.7);
}
function pulse(c,z,s){
  const {x,y,w,h}=z;
  const color=s.on?mint:gold;
  if(s.on||s.energy>0){
    c.globalAlpha=.18+.72*s.energy;
    oval(c,x,y,w*.47,h*.47,color+'3e',color,clamp(w*.023,1.2,3));
    c.globalAlpha=1;
    if(s.motion){
      c.clip(oval(c,x,y,w*.464,h*.464));
      const px=s.origin===z?s.px:x,py=s.origin===z?s.py:y;
      for(const lag of [0,39]){
        const spread=(s.age-lag)/235;
        if(spread<0||spread>=1)continue;
        c.globalAlpha=Math.min(1,s.energy*s.strength*(1-spread));
        oval(c,px,py,w*(.045+.82*spread),h*(.045+.82*spread),null,'#fffce4',1.55);
      }
    }
  }
}
function mallet(c,z,s,type){
  if(!s.motion||!s.blows)return;
  // Rebound about a virtual wrist. Tapered split bamboo bends more than a stick.
  const {px:x,py:y,age,strength}=s,side=s.side,bamboo=type==='bamboo';
  const spring=Math.exp(-age/112)*Math.sin(age*.043)*strength;
  const reach=clamp(z.h*.8+z.w*.34,44,144);
  const top=y-(1-Math.exp(-age/59)+spring*.28)*reach*.24;
  const hand=x+side*reach*.72,bottom=y+reach*.86;
  const r=clamp((z.w+z.h)*.048,4.5,12);
  c.globalAlpha=Math.min(1,(235-age)/90);
  const stem=new Path2D();
  stem.moveTo(hand,bottom);
  stem.quadraticCurveTo((x+hand)/2,(bottom+top)/2+spring*reach*(bamboo?.3:.06),x,top);
  path(c,stem,null,'#351824',bamboo?5:4.5);
  path(c,stem,null,'#e4ad68',bamboo?3.5:3);
  path(c,stem,null,'#ffe5b0',1.25);
  if(bamboo){
    line(c,x+side*9,top+9,x-side*2,top-2,'#7b1e2a',5);
    line(c,x+side*3,top+3,x-side*2,top-2,'#ff9384',3.5);
  }else if(type==='stick'){
    oval(c,x,top,r*.38,r*.5,'#fac689','#703e27',1);
  }else{
    oval(c,x,top,r,r,radial(c,x-r*.35,top-r*.39,r*1.35,'#fffaef',type==='felt'?'#e6d5bf':'#a0aada',type==='felt'?'#8b7564':'#443653'),'#35253c',.85);
  }
}


// Written MIDI numbers, rather than the compact native kit indices.
const kitNotes=[
  [36,'A','Kick','底鼓'],[38,'W','Snare','军鼓'],[42,'S','Hi-hat','闭镲'],
  [47,'E','Mid tom','中鼓'],[49,'D','Crash','吊镲'],[46,'F','Open hat','开镲'],
  [50,'T','High tom','高鼓'],[41,'G','Low tom','低鼓'],[51,'Y','Ride','叮叮镲'],
  [37,'H','Rim','边击'],[44,'U','Pedal','踏镲']
];
function drum(c,x,y,a,b,d,snare=false){
  const r=clamp(a*.043,1,5);
  // Paint the shell from the rear rim down to the front lip.
  const body=new Path2D();
  body.moveTo(x+a,y);body.lineTo(x+a,y+d);body.ellipse(x,y+d,a,b,0,0,Math.PI);
  body.lineTo(x-a,y);body.closePath();
  path(c,body,linear(c,x-a,y,x+a,y,...(snare?chrome:['#1b1436','#6948a0','#c39add','#623a99','#35235d','#261745','#654199','#1f1535'])),ink,1);
  save(c,()=>{
    c.clip(body);
    if(!snare)woodgrain(c,body,x-a,y,2*a,b+d,25);
    for(const t of [1,.88]){
      oval(c,x,y+d*t,a,b,null,'#231b30',r+.85);
      oval(c,x,y+d*t,a,b,null,linear(c,x-a,y,x+a,y,...chrome),r*.8);
    }
    for(let i=0;i<7;i++){
      const u=(i+.5)*Math.PI/7;
      const X=x+Math.cos(u)*a*.97,Y=y+Math.sin(u)*b*.98;
      rod(c,X,Y,X,Y+d,r*.85);
      box(c,X-r,Y+d*.33,r*2,d*.37,r*.48,linear(c,X-r,Y,X+r,Y,...chrome),'#251b2e',.7);
    }
  });
  // Hoops and a subtly worn coated head.
  oval(c,x,y,a+r*.5,b+r*.65,linear(c,x-a,y,x+a,y,...chrome),'#171525',1);
  oval(c,x,y,a-r,b-r,radial(c,x-a*.16,y-b*.28,a,'#fff8ea','#dfdce0','#acabba','#6f7189'),'#3c3746',1);
  oval(c,x,y,a-r*1.6,b-r*1.6,null,'#fffcf09e',.8);
  oval(c,x,y,a*.78,b*.77,null,'#55465b2f',.9);
  for(let i=0;i<10;i++){
    const u=i*tau/10;
    screw(c,x+(a-r*.28)*Math.cos(u),y+(b-r*.22)*Math.sin(u),r*.72);
  }
}
function kick(c,x,y,r){
  oval(c,x,y,r,r,linear(c,x-r,y,x+r,y,...chrome),ink,2);
  oval(c,x,y,r*.955,r*.955,linear(c,x-r,y,x+r,y,'#261839','#7f5096','#231439'),'#17132b',1.3);
  oval(c,x,y,r*.896,r*.896,radial(c,x-r*.23,y-r*.42,r*1.52,'#50516b','#29283f','#0b0c19'),'#ddd7e4',1.2);
  for(let i=0;i<12;i++){
    const a=(i+.5)*tau/12;
    screw(c,x+Math.cos(a)*r*.956,y+Math.sin(a)*r*.956,r*.052);
  }
  oval(c,x+r*.5,y+r*.38,r*.16,r*.16,'#0b0a14','#9692a8',1.25);
  // Small rabbit insignia on the front head.
  save(c,()=>{
    c.translate(x,y-r*.23);c.scale(r*.197,r*.197);
    for(const dir of [-1,1])save(c,()=>{
      c.translate(dir*.48,-.82);c.rotate(dir*.28);
      oval(c,0,0,.33,.89,'#fff6e3');
      oval(c,0,-.07,.18,.65,'#f59abf');
    });
    oval(c,0,.42,1,.83,'#fff6e3');
    for(const dir of [-1,1])oval(c,dir*.4,.36,.11,.14,ink);
    oval(c,0,.55,.11,.085,'#762e50');
  });
  if(r>=42)text(c,'B U N L A',x,y+r*.21,clamp(r*.13,7,14),'#f9d988',r*1.15,850);
}
function cymbal(c,x,y,a,b,hat){
  const rim=clamp(b*.085,1,4);
  oval(c,x,y+rim,a,b,'#864214','#5a3119',1);
  const flare=c.createConicGradient?.(-.9,x,y);
  const sheen=flare?colors(flare,['#aa641f','#fff4ba','#c48530','#734215','#ffdc7c','#fff5b5','#ac6319','#6a3817','#cb8b38','#ffdc89','#aa641f']):
    linear(c,x-a,y,x+a,y,...brass);
  oval(c,x,y,a,b,sheen,'#ffe7a0',1);
  for(let i=1;i<22;i++){
    const t=.22+.77*i/22;
    oval(c,x,y,a*t,b*t,null,i%3===0?'#6e310339':'#fff6c747',i%4?.55:1.25);
  }
  oval(c,x,y-b*.15,a*.26,b*.42,radial(c,x-a*.07,y-b*.34,b*.67,'#fff4bc','#f1b74a','#955020','#f3c067'),'#7b491760',1);
  oval(c,x,y-b*.3,a*.116,b*.19,'#3a2929');
  const stem=clamp(a*.054,2.5,6);
  rod(c,x,y-b*.32,x,y-b*(hat?.81:.65),stem);
  screw(c,x,y-b*.5,stem*.8);
  rod(c,x-stem*1.26,y-b*.49,x+stem*1.26,y-b*.58,stem*.7);
}
function kit(scene){
  const {c,w,h,t,add}=scene;
  // The native kit uses spare space for large rehearsal pads. Keep the real
  // kit playable too, and light both representations of each sound.
  let W=w,H=h,pads;
  if(h-w/2>127){
    H=Math.min(h*.64,w*.58);
    pads={x:6,y:H+4,w:w-12,h:h-H-10,cols:3};
  }else if(w-h*2.35>280){
    W=Math.min(w*.72,h*3.1);
    pads={x:W+4,y:4,w:w-W-10,h:h-8,cols:w-W>470||h<175?4:3};
  }
  const sx=W/1000,sy=H/430,m=Math.min(sx,sy);
  const nameOf=n=>{
    const [,key,en,zh]=kitNotes.find(hit=>hit[0]===n);
    return {name:t(en,zh),key};
  };
  function label(c,z,x,y,max,fg){
    const fs=clamp(Math.min(W/56,H/20),9,16);
    const {name,key}=z;
    const title=max>fs*(name.length*.64+2.4)?name+' · '+key:
      max>fs*Math.min(name.length*.62,3.8)?name:key;
    text(c,title,x,y,fs,fg,max,800);
  }
  function zone(p,x,y,a,b,duration,dynamics,draw=pulse){
    return add({p,x,y,w:a*2,h:b*2,...nameOf(p),round:true,duration,dynamics,draw,stick:'stick'});
  }
  oval(c,W/2,H*.82,W*.48,H*.17,radial(c,W/2,H*.8,W*.48,'#080516d8','#0e0a2033'));
  const stand=(cx,cy,bottom,spread)=>{
    const x=cx*sx,y=cy*sy,end=bottom*sy;
    rod(c,x,y,x,end,9*m);
    for(const side of [-1,1]){
      const u=x+side*spread*sx;
      rod(c,x,end-(spread*.66)*sy,u,end,7*m);
      line(c,u-7*sx,end,u+7*sx,end,'#181523',10*m);
    }
    for(const v of [.28,.55,.83]){
      const Y=y+(end-y)*v;
      rod(c,x,Y-5*m,x,Y+5*m,18*m);screw(c,x,Y,4*m);
    }
  };
  stand(160,64,343,93);stand(852,69,357,89);stand(103,183,384,62);
  stand(289,268,407,73);stand(789,257,406,86);stand(508,111,342,201);
  for(const x of [382,629])rod(c,x*sx,131*sy,502*sx,184*sy,14*m);
  for(const x of [674,893])rod(c,x*sx,250*sy,(x+(x>800?23:-19))*sx,397*sy,10*m);

  const kx=514*sx,ky=286*sy,r=Math.min(137*sx,135*sy);
  kick(c,kx,ky,r);
  const bass=zone(36,kx,ky,r,r,275,'skin');
  bass.stick=null;
  label(c,bass,kx,ky+r*.51,r*.9,'#fff4dc');

  for(const [p,X,Y,A,B,D] of [[41,789,259,126,73,69],[50,397,98,99,59,60],[47,622,101,110,62,65],[38,286,273,123,80,38]]){
    const x=X*sx,y=Y*sy,a=A*sx,b=B*sy;
    drum(c,x,y,a,b,D*sy,p===38);
    const z=zone(p,x,y,a,b,340,'skin');
    label(c,z,x,y,a*1.5,'#35283f');
    if(p===38){
      // The front stick-contact edge is a distinct hit, not a second snare.
      const rim=zone(37,x,y+b*.89,a*.72,b*.26,185,'wood');
      const width=Math.min(a*1.48,clamp(86*m,40,94)),height=clamp(H*.057,13,25);
      box(c,x-width/2,rim.y-height/2,width,height,7,'#30273d','#c1bdcc',.9);
      label(c,rim,x,rim.y,width-4,'#ffe6b0');
    }
  }
  const px=101*sx,py=334*sy,pr=36*sx;
  box(c,px-pr,py-sy*62,2*pr,132*sy,pr*.66,linear(c,px-pr,py,px+pr,py,...chrome),ink,1);
  box(c,px-pr*.8,py-sy*53,pr*1.6,112*sy,pr*.45,'#28283a','#575368',1);
  for(let i=-4;i<=4;i++)if(Math.abs(i)>1)rod(c,px-pr*.58,py+sy*i*10,px+pr*.58,py+sy*i*10,4*m);
  const pedal=zone(44,px,py,pr*1.26,69*sy,155,'wood',(ctx,z,s)=>{
    if(s.on||s.energy)box(ctx,px-pr*.92,py-sy*60,1.84*pr,126*sy,pr*.54,mint+'54',mint,1.75);
  });
  pedal.stick=null;
  label(c,pedal,px,py,pr*1.5,'#f4f2fa');

  // Separate hi-hat lips give open and closed strokes distinct playable targets.
  for(const [p,X,Y,A,B] of [[49,158,66,139,50],[51,846,71,141,53],[42,109,219,91,31],[46,109,160,95,33]]){
    const x=X*sx,y=Y*sy,a=A*sx,b=B*sy,hat=p===42||p===46;
    // Cache the lathed finish once. Only the sprung pose changes on each frame.
    const plate=document.createElement('canvas'),ratio=scene.dpr;
    plate.width=Math.ceil((a+5)*2*ratio);plate.height=Math.ceil((b+6)*2*ratio);
    const face=plate.getContext('2d');
    face.setTransform(ratio,0,0,ratio,plate.width/2,plate.height/2);
    face.lineCap='round';
    cymbal(face,0,0,a,b,hat);
    label(face,nameOf(p),0,b*.43,a*1.23,'#3f240d');
    const z=zone(p,x,y,a,b,hat?(p===46?725:195):1150,'brass',(ctx,q,s)=>{
      // A cymbal rocks about its fastening, with a direction set by the hit.
      const torque=s.motion?clamp((s.px-x)/a,-1,1):0;
      const angle=s.motion?Math.sin(s.age*.046)*s.energy*(hat?.05:.105)*s.strength*
        (Math.abs(torque)<.22?s.side*.4:torque):0;
      save(ctx,()=>{
        ctx.translate(x,y);ctx.rotate(angle);ctx.scale(1,1+angle*1.15);
        // Align the resting plate to physical pixels so the stamped key remains legible.
        const dx=Math.round(x*ratio-plate.width/2)/ratio-x;
        const dy=Math.round(y*ratio-plate.height/2)/ratio-y;
        ctx.drawImage(plate,dx,dy,plate.width/ratio,plate.height/ratio);
        if(s.on||s.energy)oval(ctx,0,0,a,b,mint+'29',mint,2);
      });
    });
    z.durationVisual=hat?(p===42?260:810):1110;
  }
  if(pads){
    const sequence=[49,51,46,50,47,41,42,38,37,44,36];
    const dw=pads.w/pads.cols,dh=pads.h/(12/pads.cols);
    sequence.forEach((p,i)=>{
      const target=scene.zones.find(zone=>zone.p===p);
      const w=dw*(p===36?2:1)-5,h=dh-5;
      const x=pads.x+i%pads.cols*dw+2.5,y=pads.y+Math.floor(i/pads.cols)*dh+2.5;
      const accent=target.dynamics==='brass'?gold:p===36||p===38?mint:'#dbb2ff';
      box(c,x,y+2,w,h,9,'#120e20');
      box(c,x,y,w,h,9,linear(c,x,y,x,y+h,'#504c75','#302c4c'),'#938cb468');
      box(c,x+w*.27,y+1,w*.46,2,1,accent);
      const small=h<47,fs=clamp(Math.min(w/7,h*.35),10,15);
      text(c,target.name+(small?' · '+target.key:''),x+w/2,y+h*.5-(small?0:8),fs,'#f4edfa',w-6);
      if(!small)text(c,target.key,x+w/2,y+h*.5+11,12,accent);
      add({p,x:x+w/2,y:y+h/2,w,h,name:target.name,duration:target.duration,pad:true,
        draw(ctx,z,s){if(s.on||s.energy)box(ctx,x,y,w,h,9,accent+'42',accent,2);}});
    });
  }
}


function timpani(scene){
  const {w,h,c,t,add,tuning,noteName}=scene;
  const rows=h>w*.62?2:1,cols=4/rows;
  const dx=w/cols,dy=h/rows;
  const controls=clamp(dy*.15,23,39);
  for(let i=0;i<4;i++){
    const room=dy-controls-10,row=Math.floor(i/cols),column=i%cols;
    const base=(row+1)*dy-controls-8;
    const x=dx*(column+.5),a=Math.min(dx*.465,room*.82)*(1-i*.042);
    const b=Math.min(a*.68,room*.277),depth=Math.min(a*.86,room*.42);
    const offset=cols===4&&(i===1||i===2)?Math.min(dy*.07,12):0;
    const r=clamp(a*.04,1.45,8);
    const y=Math.max(row*dy+b+r+2,base-b-depth-(room-b*2-depth)*.46-offset);
    oval(c,x,base-3,a*.77,Math.max(2,b*.19),'#11091b80');
    for(const sign of [-1,1]){
      const X=x+sign*a*.72;
      rod(c,X,y,X,base-6,r*1.3);
      rod(c,x,y+b+depth*.65,X,base-6,r*.93);
      oval(c,X,base-4,r*1.5,r*1.2,'#141021','#817f93',.85);
    }
    // Spun copper body with curved highlights, tension rods and pedal linkage.
    const bowl=new Path2D();
    bowl.moveTo(x-a,y);bowl.lineTo(x+a,y);
    bowl.bezierCurveTo(x+a*.95,y+(depth+b)*1.32,x-a*.95,y+(depth+b)*1.32,x-a,y);
    path(c,bowl,linear(c,x-a,y,x+a,y,'#451626','#a14a32','#ffd797','#cf6b38','#8e3522','#54202a','#b04d26','#5a231b'),ink,1);
    save(c,()=>{
      c.clip(bowl);
      oval(c,x,y+(depth+b)*.86,a,depth*.46,linear(c,x,y+b,x,base,'#71332200','#35132be0'));
      for(let j=0;j<4;j++)oval(c,x,y+depth*(.32+j*.145),a,b,null,'#ffdab732',.85);
      for(let j=0;j<8;j++){
        const u=(j+.5)*Math.PI/8;
        const X=x+a*Math.cos(u),Y=y+b*Math.sin(u);
        rod(c,X,Y,x+(X-x)*.88,Y+depth*.53,r*.9);
        screw(c,x+(X-x)*.88,Y+depth*.53,r*.7);
      }
    });
    oval(c,x,y+r*1.2,a,b,'#592522','#2f1b25');
    oval(c,x,y,a,b,linear(c,x-a,y,x+a,y,...chrome),ink,1.1);
    oval(c,x,y,a-r*1.68,b-r*1.34,radial(c,x-a*.17,y-b*.14,a,'#ffffed','#f1e6cf','#d0bba2','#8f786b'),'#76655b',.9);
    oval(c,x,y,a*.69,b*.66,null,'#b2886340',1);
    for(let j=0;j<10;j++){
      const u=j*tau/10;
      screw(c,x+(a-r*.5)*Math.cos(u),y+(b-r*.4)*Math.sin(u),r*.84);
    }
    const p=tuning[i].value;
    text(c,noteName(p),x,y,clamp(b*.56,10,23),'#643a28',a*1.24);
    // Fine-tuning indicator on the front hoop.
    const mark=(p-tuning[i].low)/(tuning[i].high-tuning[i].low);
    const gauge=Math.min(a*.97,108);
    const v=y+b+Math.min(12,depth*.265);
    rod(c,x-gauge*.5,v,x+gauge*.5,v,clamp(depth*.21,6,14),chrome);
    line(c,x-gauge*.43,v,x+gauge*.43,v,'#221627',clamp(depth*.10,3,7));
    oval(c,x+(mark-.5)*gauge*.86,v,clamp(r*.92,1.65,4),clamp(r*.92,1.65,4),gold,'#c4681e',.7);
    add({p,x,y,w:a*2,h:b*2,round:true,duration:925,stick:'felt',dynamics:'kettle',draw:pulse});
    scene.tuner(i,x,base+4,Math.min(dx-4,147),controls);
  }
}
function bars(scene){
  const {w,h,c,voice,add,octave,lo,hi,noteName}=scene;
  const metal=voice==='vibraphone';
  const W=Math.min(w,h*7),margin=(w-W)*.5;
  const span=Math.min(hi-lo,clamp(Math.floor((W/29-1)/7),1,4)*12);
  const start=clamp(octave*12,lo,hi-span);
  const sharp=p=>[1,3,6,8,10].includes(p%12);
  let count=0;
  for(let p=start;p<=start+span;p++)if(!sharp(p))count++;
  const gap=Math.max(W*.025,9),dx=(W-2*gap)/count;
  const width=dx*.896,rail=clamp(h*.032,4,13);
  const frameX=margin+gap,octaves=span/12;
  const front=h*.392;
  // Resonators are individual tubes whose lengths fall as pitch rises.
  box(c,margin+5,h*.13,W-10,h*.65,9,linear(c,0,h*.13,0,h*.79,'#463348','#130e20'));
  for(let i=0;i<count;i++){
    const x=frameX+dx*(i+.5),a=dx*.389;
    const y=h*(.967-.116*i/count),r=clamp(a*.33,1.5,h*.049);
    box(c,x-a,h*.52,a*2,y-h*.52,r,linear(c,x-a,0,x+a,0,...(metal?chrome:brass)),ink,.8);
    oval(c,x,y-r*.67,a,r,'#1a1322',metal?'#8b8592':'#905c31',1);
    glint(c,x-a,y-r*2,a*2);
  }
  for(const side of [margin+gap*.45,margin+W-gap*.45]){
    rod(c,side,h*.09,side,h*.919,gap*.65);
    for(const y of [h*.171,h*.694])screw(c,side,y,clamp(gap*.23,2,8));
    box(c,side-gap*.43,h*.88,gap*.86,h*.046,3,'#0d0c19');
  }
  for(const y of [front-rail,h*.75]){
    box(c,margin+gap*.54,y,W-gap*1.08,rail,2,linear(c,0,y,0,y+rail,'#ac8460','#5c3632','#201528'),'#16131f',.8);
  }
  // The two cords span the gaps between groups of accidentals.
  for(const fraction of [.19,.81]){
    const guide=ratio=>{
      const offset=h*(.034+.052*Math.min(1,octaves*.35)*ratio);
      return offset+(front-offset-rail*1.42)*fraction;
    };
    line(c,frameX-gap*.44,guide(0),frameX+dx*count+gap*.44,guide(1),'#171126',2.15);
    line(c,frameX-gap*.44,guide(0)-.5,frameX+dx*count+gap*.44,guide(1)-.5,'#a89da990',.7);
  }
  // Rosewood or brushed alloy, on two independent suspension cords.
  function billet(p,x,y,len,b){
    const a=b?width*.83:width;
    const X=x-a*.5,r=clamp(a*.12,1.4,5);
    const shade=metal?
      b?['#81653a','#dcb867','#b6934d','#f6d48d','#ad8243']:['#bb863d','#ffe7a0','#e6be72','#ffdf87','#b27c32']:
      b?['#50211e','#83351d','#5e2522','#86341c','#4c1f20']:['#793622','#be6937','#9c4927','#af592f','#662f20'];
    box(c,X-1,y+rail*.67,a+2,len+rail*.33,r,'#130d1dcc');
    box(c,X,y+rail*.48,a,len,r,metal?'#71472a':'#50231c','#140c18',.7);
    const pth=box(c,X,y,a,len,r,linear(c,X,y,X+a,y,...shade),metal?'#efc580':'#d99358',.69);
    if(!metal){
      save(c,()=>{
        c.clip(pth);
        for(let lineIndex=1;lineIndex<a/1.85;lineIndex++){
          const n=lineIndex*1.85+X;
          const g=new Path2D();
          g.moveTo(n,y);
          g.bezierCurveTo(n+Math.cos(p)*3,y+len*.22,n-3,y+len*.65,n+Math.sin(lineIndex)*1.5,y+len);
          path(c,g,null,lineIndex%4?'#32122a37':'#ffe3a329',.72);
        }
      });
    }
    glint(c,X,y+1,a,.91);
    for(const Y of [y+len*.19,y+len*.81]){
      for(const side of [-1,1]){
        const u=x+side*a*.41;
        line(c,u,Y,x+side*dx*.54,Y,'#231520',clamp(dx*.036,1,2.8));
        oval(c,u,Y,clamp(dx*.04,1.1,3),clamp(dx*.037,1.3,3),'#322128');
      }
    }
    const font=clamp(Math.min(a*.42,len*.39),9,17),color=metal?'#4e3017':'#ffebbf';
    text(c,noteName(p),x,y+len*.54,font,color,a*.85);
    if(p%12===0)oval(c,x,y+len*.7,clamp(a*.045,1.25,3),clamp(a*.045,1.25,3),color);
    add({p,x,y:y+len*.5,w:dx*(b?.84:.995),h:len+rail,duration:metal?960:495,dynamics:'bar',stick:'yarn',
      draw(ctx,z,s){
        if(!s.on&&!s.energy)return;
        const move=s.motion?1.5*s.energy*Math.sin(s.age*.074):0;
        ctx.globalAlpha=s.on?.8:s.energy;
        box(ctx,X,y+move,a,len,r,(s.on?mint:gold)+'94',s.on?mint:gold,1.5);
        text(ctx,noteName(p),x,y+len*.54+move,font,'#3c2631',a*.85);
      }});
  }
  let n=0;
  for(let p=start;p<=start+span;p++){
    const b=sharp(p),x=frameX+dx*(b?n:n+.5);
    const ratio=(p-start)/span;
    const fraction=Math.min(1,octaves*.35)*ratio;
    const y=b?h*(.034+.052*fraction):front;
    const length=b?front-y-rail*1.42:h*(.418-.11*fraction);
    billet(p,x,y,length,b);
    if(!b)n++;
  }
}


function kalimba(scene){
  const {c,h,w,lo,hi,octave,noteName,add}=scene;
  const W=Math.min(w*.985,h*5.36),H=Math.min(h*.965,W*1.42);
  const x=(w-W)/2,y=(h-H)/2;
  // Rounded solid koa board with two shoulders, an inset edge and carved sound port.
  const body=(inset,drop)=>{
    const p=new Path2D(),left=x+inset,right=x+W-inset;
    const a=y+inset+drop,b=y+H-inset*1.5+drop;
    const r=Math.min(H*.088,W*.102);
    p.moveTo(left+r,a);
    p.lineTo(right-r,a);p.quadraticCurveTo(right,a,right,a+r);
    p.bezierCurveTo(right,b-H*.51,right-r*.62,b-H*.42,right-r*.33,b-r);
    p.quadraticCurveTo(right-r*.28,b,right-1.62*r,b);
    p.lineTo(left+1.62*r,b);p.quadraticCurveTo(left+r*.28,b,left+r*.33,b-r);
    p.bezierCurveTo(left+r*.62,b-H*.42,left,b-H*.51,left,a+r);
    p.quadraticCurveTo(left,a,left+r,a);
    return p;
  };
  const edge=clamp(H*.018,3,9);
  path(c,body(0,edge),'#431826','#170e1c');
  const board=path(c,body(0,0),linear(c,x,y,x+W,y+H,'#5e2a25','#ad5830','#c27339','#8f3925','#642525'),'#d78947',1);
  woodgrain(c,board,x,y,W,H,Math.round(H*.42));
  path(c,body(edge,0),null,'#f2b86c',.8);
  path(c,body(edge*1.43,0),null,'#6e3127',1);
  const port=Math.min(H*.077,W*.12);
  rosette(c,w*.5,y+H*.856,port);
  for(const side of [-1,1]){
    const u=w*.5+side*W*.28,v=y+H*.854;
    glint(c,u-W*.104,v,W*.208,.74);
    for(const sign of [-1,1])save(c,()=>{
      c.translate(u+sign*port*.24,v);c.rotate(Math.PI*.25);
      box(c,-port*.16,-port*.16,port*.32,port*.32,.6,'#7f3720','#efb774',.9);
    });
  }
  const count=W<354?9:W<455?11:W<545?13:17;
  const naturals=[];
  for(let p=lo;p<=hi;p++)if([0,2,4,5,7,9,11].includes(p%12))naturals.push(p);
  const first=naturals.findIndex(p=>p>=octave*12);
  const start=clamp(first<0?naturals.length:first,0,naturals.length-count);
  const center=(count-1)/2,step=W*.816/count;
  const tine=step*.777;
  const anchor=y+H*.22,railHeight=clamp(H*.064,11,29);
  for(const v of [y+H*.094,anchor]){
    box(c,w*.5-W*.438,v-H*.028,W*.876,H*.07,3,'#30151c','#d7864c',1);
    rod(c,w*.5-W*.43,v,w*.5+W*.43,v,clamp(H*.029,3,10),brass);
  }
  for(let i=0;i<count;i++){
    const index=Math.abs(i-center)*2-(i<center?1:0),p=naturals[start+index];
    const X=w*.5+step*(i-center);
    const from=y+H*.065;
    const end=y+H*(.708-.275*index/(count-1));
    const length=end-from;
    const radius=Math.min(tine*.39,H*.032);
    const thick=clamp(tine*.13,1.6,5);
    // A pair of opposed light bands models the bent tips of the spring-steel tines.
    const metal=(ctx,delta,active)=>{
      const bottom=end+delta;
      const b=box(ctx,X-tine*.5,from,tine,bottom-from,radius,
        linear(ctx,X-tine*.5,from,X+tine*.5,from,'#797d89','#dadde1','#fef7de','#bfc3c6','#666d7d'),'#e1d4b9',.7);
      save(ctx,()=>{
        ctx.clip(b);
        box(ctx,X-tine*.5,from,tine,bottom-from,0,
          linear(ctx,X,from,X,bottom,'#7775992a','#48435799','#ffffff2e','#d1c4a12e','#47445f79','#fcf0c5bf'));
        box(ctx,X-tine*.5,bottom-thick*1.5,tine,thick*1.68,0,
          linear(ctx,X,bottom-thick*1.5,X,bottom,'#ffeead','#93887e','#4f4651'));
        if(active)box(ctx,X-tine*.5,anchor,tine,bottom-anchor,0,mint+'62');
        if(Math.abs(i-center)%3===0){
          const top=Math.max(anchor+railHeight*.62,from+length*.49);
          box(ctx,X-tine*.5,top,tine,clamp(H*.035,3,11),0,'#a22f35');
          glint(ctx,X-tine*.5,top+1,tine,.83);
        }
      });
      text(ctx,noteName(p),X,bottom-Math.min(19,Math.max(10,tine*.63)),clamp(tine*.47,9,16),'#3c3741',tine*.9);
    };
    box(c,X-tine*.46+2,from+thick,tine,length+thick,radius,'#240b14a3');
    metal(c,0,false);
    add({p,x:X,y:(anchor+end)*.5,w:step,h:end-anchor+thick*3,round:false,duration:770,
      dynamics:'tine',durationVisual:750,
      draw(ctx,z,s){
        if(!s.on&&!s.energy)return;
        const delta=s.motion?Math.cos(s.age*.087)*s.energy*Math.min(6,H*.026):0;
        save(ctx,()=>{
          const clip=new Path2D();clip.rect(X-step*.48,anchor+H*.046,step,end-anchor+thick*3);
          ctx.clip(clip);
          metal(ctx,delta,true);
          if(s.motion){
            ctx.globalAlpha=s.energy*.7;
            for(const i of [-1,1])glint(ctx,X-tine*.5,end+i*delta,tine,.98);
          }
        });
      }});
  }
  const rail=railHeight;
  box(c,w*.5-W*.45,anchor-rail*.5,W*.9,rail,rail*.32,linear(c,0,anchor-rail*.5,0,anchor+rail*.5,...chrome),'#3d2831',1);
  for(const sign of [-1,1])screw(c,w*.5+sign*W*.424,anchor,Math.min(rail*.37,W*.014));
  for(let n=-1;n<=1;n++)screw(c,w*.5+n*W*.212,anchor,rail*.31);
}
function yangqin(scene){
  const {c,w,h,octave,lo,hi,add,noteName}=scene;
  const H=Math.min(h*.98,w*1.14),W=Math.min(w*.993,H*8.9);
  const left=(w-W)/2,top=(h-H)/2;
  const edge=clamp(Math.min(W,H)*.041,4,23);
  // An arched trapezoidal soundbox. Courses fan out toward the player.
  const body=(inset,dy)=>{
    const p=new Path2D(),x=left+inset,y=top+inset+dy;
    const width=W-inset*2,height=H-inset*2-edge*.44;
    p.moveTo(x+width*.14,y);
    p.lineTo(x+width*.86,y);
    p.quadraticCurveTo(x+width*.91,y,x+width*.91,y+height*.15);
    p.bezierCurveTo(x+width*.91,y+height*.46,x+width,y+height*.67,x+width,y+height*.9);
    p.quadraticCurveTo(x+width,y+height,x+width*.95,y+height);
    p.lineTo(x+width*.05,y+height);
    p.quadraticCurveTo(x,y+height,x,y+height*.9);
    p.bezierCurveTo(x,y+height*.67,x+width*.09,y+height*.46,x+width*.09,y+height*.15);
    p.quadraticCurveTo(x+width*.09,y,x+width*.14,y);return p;
  };
  path(c,body(0,edge*.63),'#471521','#1b1019',1);
  const frame=path(c,body(0,0),linear(c,left,top,left+W,top,'#331420','#89372a','#51201c','#6c2921','#3b141c'),'#a46034',1);
  woodgrain(c,frame,left,top,W,H,Math.floor(H*.35));
  path(c,body(edge*.47,0),null,'#f1ba63',1);
  const board=path(c,body(edge*1.15,0),linear(c,left,top,left+W,top+H,
    '#844224','#d59855','#f3c686','#cc8148','#ab6637'),'#5a241b',1);
  woodgrain(c,board,left,top,W,H,Math.floor(H*.62));
  // A full column spans seven semitones. Adjacent banks then sound a fifth apart.
  const rows=clamp(Math.floor((H-edge*4)/24),4,7);
  const cols=W<415?3:W<790?4:5;
  const n=rows*cols;
  const first=clamp(octave*12,lo,hi-n+1);
  const step=(H-edge*4)/rows;
  const pos=(u,v)=>w/2+(u-.5)*W*(.649+v*.154);
  for(const side of [-1,1]){
    const x=w/2+W*.403*side,y=top+H*.558;
    const radius=Math.min(W*.021,H*.13);
    rosette(c,x,y,radius);
    save(c,()=>{
      c.translate(x,y);
      for(let j=0;j<8;j++){
        c.rotate(Math.PI/4);
        oval(c,radius*.54,0,radius*.32,radius*.15,null,'#b97c47',.82);
      }
      oval(c,0,0,radius*.18,radius*.18,'#c88f57');
    });
  }
  // Hardwood bridges with ivory saddles and narrow windows below each course.
  for(let i=0;i<=cols;i++){
    const x1=pos(i/cols,0),x2=pos(i/cols,1);
    const y1=top+edge*1.3,y2=top+H-edge*1.5;
    const width=clamp(W*.014,5,14);
    rod(c,x1,y1,x2,y2,width,['#51201c','#a14528','#4f2015','#321626']);
  }
  for(let row=0;row<rows;row++){
    const fraction=(row+.5)/rows;
    const y=top+H-edge*2-step*(row+.5),v=1-fraction;
    const count=step<17?2:3,gap=clamp(step*.1,1.1,3);
    for(let i=0;i<=cols;i++){
      const x=pos(i/cols,v);
      const width=clamp(W*.011,4.5,12);
      box(c,x-width*.55,y-step*.27,width*1.1,step*.58,2,'#441f21','#ffe4ab80',.6);
      box(c,x-width*.46,y-gap*1.6,width*.92,gap*3.2,1,'#f7e3c9','#382126',.5);
      if(i===0||i===cols)screw(c,x+(i===0?-1:1)*width*1.4,y,width*.4);
    }
    for(let i=0;i<cols;i++){
      const x=pos(i/cols,v),end=pos((i+1)/cols,v),length=end-x;
      const p=first+row+i*rows;
      const pluck=(ctx,amplitude,age)=>{
        for(let j=0;j<count;j++){
          const wire=new Path2D();
          const Y=y+(j-(count-1)*.5)*gap;
          wire.moveTo(x,Y);
          if(amplitude){
            const displacement=amplitude*Math.sin(age*.081+j*.58);
            const overtone=amplitude*.39*Math.sin(age*.137);
            wire.bezierCurveTo(x+length*.28,Y+displacement+overtone,x+length*.72,Y+displacement-overtone,end,Y);
          }else wire.lineTo(end,Y);
          path(ctx,wire,null,'#431e1787',1.75);
          path(ctx,wire,null,amplitude?'#fff4b0':i===0?'#ffce79':'#fff2d9',.85);
        }
      };
      pluck(c,0,0);
      const font=clamp(step*.5,8,13);
      const cellWidth=clamp(length*.34,Math.min(length*.66,25),40);
      const X=x+cellWidth*.5+clamp(length*.093,6,18);
      box(c,X-cellWidth/2,y-font*.72,cellWidth,font*1.44,3,p%12===0?'#f6d690':'#451925e0','#f8cd83',.65);
      text(c,noteName(p),X,y,font,p%12===0?'#562724':'#ffe6ae',cellWidth-3);
      add({p,x:(x+end)*.5,y,w:length,h:step,duration:715,dynamics:'course',stick:'bamboo',durationVisual:775,
        draw(ctx,z,s){
          if(!s.energy&&!s.on)return;
          box(ctx,x,y-step*.4,length,step*.8,4,'#fff8c345','#fff1b3',.8);
          save(ctx,()=>{
            const clip=new Path2D();clip.rect(X+cellWidth*.5+1,y-step*.45,end-X-cellWidth*.5-1,step*.9);
            ctx.clip(clip);
            pluck(ctx,s.motion?s.energy*step*.38:0,s.age);
          });
        }});
    }
  }
}


const surfaces={drums:kit,timpani,vibraphone:bars,marimba:bars,kalimba,yangqin};
const tips={
  drums:['Strike a head or cymbal. Sweep across the kit for a fill.','敲击鼓面或镲片，滑过鼓组演奏加花。'],
  timpani:['Tune each drum with − and +. Brush the edges for a roll.','用 − 和 + 给每面鼓调音，沿鼓边滑动滚奏。'],
  vibraphone:['Tap the metal bars or sweep a row with two mallets.','轻敲金属琴片，或双手沿琴片滑奏。'],
  marimba:['Strike the middle of each wooden bar. Drag for a glissando.','敲击木琴条中部，横划滑奏。'],
  kalimba:['Pluck the longest tine, then alternate left and right.','从最长的簧片开始，左右交替弹拨。'],
  yangqin:['Strike a course with each hand. Sweep up to play higher.','双手分击弦组，向上滑奏升高音调。']
};

function velocity(z,x,y,speed,pressure){
  const u=2*(x-z.x)/z.w,v=2*(y-z.y)/z.h,r=Math.min(1,Math.hypot(u,v));
  const accent=({bar:1-Math.abs(v),tine:(v+1)*.5,kettle:1-Math.abs(r-.71),
    course:1-Math.abs(Math.abs(u)-.48),brass:r})[z.dynamics]??(1-r);
  return clamp(.54+.52*accent+.2*Math.min(1,speed*.7)+.47*(pressure-.5),.4,1.3);
}

// Retain native buttons for keyboard and assistive technology. The canvas supplies
// the visual surface, while pointer capture follows the exact outline of each head.
function button(label,x,y,w,h){
  const el=document.createElement('button');
  el.type='button';el.setAttribute('aria-label',label);el.title=label;
  Object.assign(el.style,{position:'absolute',left:(x-w*.5)+'px',top:(y-h*.5)+'px',
    width:w+'px',height:h+'px',minWidth:'0',minHeight:'0',padding:'0',margin:'0',
    background:'transparent',color:'transparent',border:'none',outline:'none',
    boxShadow:'none',transform:'none',touchAction:'none',transition:'none'});
  el.addEventListener('keydown',e=>{
    if(e.key===' '||e.key==='Enter')e.stopPropagation();
  });
  return el;
}

export function mount({host,voice,octave,lo,hi,t,noteName,hit}){
  const root=document.createElement('div');
  root.setAttribute('role','group');
  root.setAttribute('aria-label',t(...tips[voice]));
  Object.assign(root.style,{position:'absolute',inset:'0',overflow:'hidden',touchAction:'none',
    userSelect:'none',webkitUserSelect:'none',webkitTouchCallout:'none',isolation:'isolate'});
  const layer=()=>{
    const el=document.createElement('canvas');
    el.setAttribute('aria-hidden','true');
    Object.assign(el.style,{position:'absolute',inset:'0',height:'100%',width:'100%',pointerEvents:'none'});
    root.append(el);
    return el.getContext('2d');
  };
  const c=layer(),fx=layer(),buttons=document.createElement('div');
  root.append(buttons);host.append(root);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const events=new AbortController();
  const pointers=new Map(),flashes=new Map();
  let zones=[],tuners=[],lit=new Set(),focused=null,hovered=null,frame=0,gone=false,scene;
  const tuning=[[38,45],[41,48],[45,52],[48,57]].map(([low,high],i)=>{
    const p=(octave>=4?[43,48,52,55]:octave===3?[38,45,50,54]:[38,43,47,50])[i];
    return {low:Math.max(lo,low),high:Math.min(hi,high),value:clamp(p,lo,hi)};
  });
  function schedule(){
    if(!frame&&!gone)frame=requestAnimationFrame(paint);
  }
  function paint(now){
    frame=0;
    if(gone||!scene)return;
    fx.clearRect(0,0,scene.w,scene.h);
    const motion=!reduced.matches,sticks=[];
    for(const z of zones){
      const strike=flashes.get(z.p);
      const age=strike?Math.max(0,now-strike.time):Infinity;
      const duration=z.durationVisual??445;
      const moving=age<(motion?duration:160);
      const s={on:lit.has(z.p),energy:moving?(motion?Math.exp(-3*age/duration):.72):0,
        age,motion:moving&&motion,blows:age<235,side:strike?.side??1,px:strike?.x,py:strike?.y,
        strength:strike?.strength??0,origin:strike?.origin};
      if(moving)schedule();
      if(z.dynamics==='brass'||moving||s.on)save(fx,()=>z.draw(fx,z,s));
      if(s.motion&&s.blows&&z.stick&&strike.origin===z)sticks.push([z,s]);
      if(z===focused||z===hovered){
        const highlight=z===focused?gold:'#ffffff91';
        if(z.round)oval(fx,z.x,z.y,z.w*.48,z.h*.48,null,highlight,2);
        else box(fx,z.x-z.w*.48,z.y-z.h*.47,z.w*.96,z.h*.94,4,null,highlight,1.6);
      }
    }
    for(const [p,stroke] of flashes)if(now-stroke.time>1200)flashes.delete(p);
    for(const [z,s] of sticks)save(fx,()=>mallet(fx,z,s,z.stick));
    for(const el of tuners)if(focused===el)box(fx,el.offsetLeft+1,el.offsetTop+1,el.offsetWidth-2,el.offsetHeight-2,6,null,gold,2);
  }
  function flash(z,x,y,strength){
    flashes.set(z.p,{x,y,time:performance.now(),side:x<scene.w*.5?-1:1,origin:z,strength});
    schedule();
  }
  function strike(z,x,y,speed,pressure){
    const v=velocity(z,x,y,speed,pressure);
    flash(z,x,y,v);
    hit(z.p,v,z.duration);
  }
  function focus(el,target){
    el.addEventListener('focus',()=>{if(el.matches(':focus-visible')){focused=target;schedule();}});
    el.addEventListener('blur',()=>{if(focused===target){focused=null;schedule();}});
    buttons.append(el);
  }
  function add(z){
    z.name??=noteName(z.p);
    zones.push(z);
    const label=z.key?z.name+' · '+z.key:z.name;
    const el=button(label,z.x,z.y,z.w*(z.round?.69:.96),z.h*(z.round?.68:.94));
    el.dataset.midi=z.p;
    if(z.key)el.setAttribute('aria-keyshortcuts',z.key);
    if(z.pad)el.setAttribute('aria-label',t('Pad','打击垫')+' · '+label);
    el.addEventListener('click',e=>{
      if(!e.detail&&!gone)strike(z,z.x,z.y,.35,.5);
    });
    focus(el,z);
    return z;
  }
  function tuner(index,x,y,w,h){
    const {low,high,value}=tuning[index],radius=h*.28;
    box(c,x-w/2,y,w,h,radius,'#252237','#9592a87a',.9);
    const size=clamp(w*.15,10,15);
    text(c,noteName(value),x,y+h*.5,size,'#fff3d9',w*.39);
    for(const change of [-1,1]){
      const enabled=value+change>=low&&value+change<=high;
      const name=t('Drum '+(index+1),'第 '+(index+1)+' 面鼓')+
        t(change<0?' down a semitone':' up a semitone',change<0?'降半音':'升半音');
      const X=x+change*w*.351;
      box(c,X-w*.145,y+2,w*.29,h-4,radius,enabled?'#504a78':'#353044');
      text(c,change<0?'−':'+',X,y+h*.49,size+3,enabled?gold:'#777088',w*.24);
      const el=button(name,X,y+h*.5,w*.3,h);
      el.disabled=!enabled;el.dataset.pedal=index+'/'+change;
      el.addEventListener('click',()=>{
        if(gone||!enabled)return;
        const keyboard=el.matches(':focus-visible');
        tuning[index].value=clamp(value+change,low,high);
        layout(true);
        if(keyboard){
          const next=tuners.find(b=>b.dataset.pedal===el.dataset.pedal&&!b.disabled)||
            tuners.find(b=>b.dataset.pedal.startsWith(index+'/')&&!b.disabled);
          next?.focus();
        }
      });
      tuners.push(el);focus(el,el);
    }
  }
  function layout(force=false){
    const w=root.clientWidth,h=root.clientHeight,dpr=clamp(devicePixelRatio||1,1,2);
    if(!w||!h||gone)return;
    if(!force&&scene&&scene.w===w&&scene.h===h&&scene.dpr===dpr)return;
    clearPointers();
    zones=[];tuners=[];flashes.clear();focused=null;buttons.replaceChildren();
    for(const ctx of [c,fx]){
      ctx.canvas.width=Math.round(w*dpr);ctx.canvas.height=Math.round(h*dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.lineCap='round';ctx.lineJoin='round';
    }
    scene={w,h,c,dpr,voice,t,octave,lo,hi,noteName,tuning,zones,add,tuner};
    floor(c,w,h);
    surfaces[voice](scene);
    if(frame)cancelAnimationFrame(frame);
    paint(performance.now());
  }
  function zone(x,y){
    for(let i=zones.length-1;i>=0;i--){
      const z=zones[i],u=Math.abs(x-z.x)*2/z.w,v=Math.abs(y-z.y)*2/z.h;
      if(z.round?u*u+v*v<=1:u<=1&&v<=1)return z;
    }
  }
  function local(event){
    const r=root.getBoundingClientRect();
    return {x:(event.clientX-r.left)*scene.w/r.width,y:(event.clientY-r.top)*scene.h/r.height};
  }
  function hover(z){
    if(hovered===z)return;
    hovered=z;root.style.cursor=z?'pointer':'';schedule();
  }
  function start(event){
    if(!scene||event.button!==0||event.target.closest('[data-pedal]'))return;
    event.preventDefault();
    const {x,y}=local(event),z=zone(x,y);
    if(root.hasPointerCapture(event.pointerId)===false){
      try{root.setPointerCapture(event.pointerId);}catch{/* Synthetic pointers lack a capture target. */}
    }
    const time=event.timeStamp;
    pointers.set(event.pointerId,{x,y,z,time,stamp:time,distance:0});
    if(z)strike(z,x,y,0,event.pressure||.5);
    hover(null);
  }
  function move(event){
    if(!scene)return;
    const {x,y}=local(event);
    const point=pointers.get(event.pointerId);
    if(!point){
      if(event.pointerType==='mouse')hover(zone(x,y));
      return;
    }
    const dx=x-point.x,dy=y-point.y,distance=Math.hypot(dx,dy);
    const dt=Math.max(1,event.timeStamp-point.time),speed=distance/dt;
    // Sample long moves so a fast sweep still visits every narrow tine and string course.
    const steps=clamp(Math.ceil(distance/5),1,96);
    for(let i=1;i<=steps;i++){
      const u=point.x+dx*i/steps,v=point.y+dy*i/steps;
      const z=zone(u,v);
      if(!z)continue;
      point.distance+=distance/steps;
      const roll=point.distance>=clamp(Math.min(z.w,z.h)*.36,13,42)&&event.timeStamp-point.stamp>55;
      if(point.z!==z||roll){
        point.z=z;point.stamp=event.timeStamp;point.distance=0;
        strike(z,u,v,speed,event.pressure||.5);
      }
    }
    point.x=x;point.y=y;point.time=event.timeStamp;
  }
  function end(e){pointers.delete(e.pointerId);}
  function clearPointers(){
    for(const id of pointers.keys())if(root.hasPointerCapture(id))root.releasePointerCapture(id);
    pointers.clear();hover(null);
  }
  const listen=(el,name,fn)=>el.addEventListener(name,fn,{signal:events.signal});
  listen(root,'pointerdown',start);
  listen(root,'pointermove',move);
  for(const name of ['pointerup','pointercancel','lostpointercapture'])listen(root,name,end);
  listen(root,'pointerleave',()=>hover(null));
  listen(root,'contextmenu',e=>e.preventDefault());
  listen(window,'blur',clearPointers);
  listen(reduced,'change',schedule);
  const resize=new ResizeObserver(()=>layout());
  resize.observe(root);layout();
  return {
    hint:t(...tips[voice]),reset:clearPointers,
    sync(pitches){
      if(gone||pitches.size===lit.size&&[...pitches].every(p=>lit.has(p)))return;
      for(const p of pitches)if(!lit.has(p)){
        const z=zones.find(z=>z.p===p);
        // A local strike already has the exact contact point.
        if(z&&performance.now()-(flashes.get(p)?.time??-Infinity)>90)flash(z,z.x,z.y,.91);
      }
      lit=new Set(pitches);schedule();
    },
    destroy(){
      gone=true;resize.disconnect();events.abort();clearPointers();
      if(frame)cancelAnimationFrame(frame);
      flashes.clear();root.remove();
    }
  };
}

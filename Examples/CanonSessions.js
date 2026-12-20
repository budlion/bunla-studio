// Bunla Studio · Canon in D, two settings for the listening room
// Start with --from blank. Set rock to true for the band arrangement.
const rock = false
if(score.parts.length!==1 || score.parts[0].notes.length || score.parts[0].clips.length) throw Error("Start with a blank score")
score.title = rock ? "Twin Echoes • Canon in D" : "Jiangyue • Canon in D"
score.parts=[]
const track=(voice,name,pan,volume,room=.16,hall=.22,lowDB=0,highDB=0)=>{
  const i=studio.add(voice,name)
  studio.mix(i,{pan,volume,sendA:room,sendB:hall,lowDB,highDB})
  return i
}
const piano=track(0,"Concert grand",-.22,.6,.19,.21,-1)
const cell=track(11,"Cellos • ground",.19,.84,.2,.21,1)
const low=track(12,"Basses • arco",-.05,rock?.44:.83,.1,.12,1.5)
const vla=track(10,"Violas • inner voice",.38,.67)
const v1=track(9,"First violins",-.51,.7,.18,.28,-2,-1)
const v2=track(9,"Second violins",-.27,.57,.17,.24,-2,-1)
const ens=track("Slow Strings","Divisi strings",.16,.68,.08,.28,-2)
const hn=track(17,"Horns",.43,.68,.23,.35,-1,-1)
const timp=track(21,"Timpani",-.23,.83,.2,.35)
const hp=track(6,"Concert harp",.58,.48,.2,.36)
const bell=track("Bianzhong","Bronze bells",.28,.51,.25,.39)
const solo=track(rock?1:8,rock?"Guitar I • melody":"Erhu • melody",-.08,rock?.78:.94,.12,.24,-1,-1)
const reply=track(rock?1:7,rock?"Guitar II • answer":"Guzheng • answer",.25,rock?.54:.69,.18,.28,-1,-1)
const drums=track(3,rock?"Kit • close":"Cymbals and low drums",0,rock?.88:.49,.13,.12,1)
let left,right,bass,pipa,qin,wind
if(rock){
  left=track(1,"Left • crunch",-.78,.39,.12,.055,-3,-1)
  right=track(1,"Right • overdrive",.76,.34,.08,.05,-3,-1)
  bass=track("Pick Bass","Electric bass",0,.98,.045,.045,1)
  studio.rig(left,0);studio.rig(right,1)
  studio.rig(solo,4);studio.rig(solo,2,32);studio.rig(solo,4,80);studio.rig(solo,2,96);studio.rig(solo,0,112);studio.rig(solo,2,128)
  studio.rig(reply,4);studio.rig(reply,2,112)
}else{
  pipa=track("Pipa","Pipa • broken chords",-.48,.6,.19,.24,-2,-1)
  qin=track("Guqin","Guqin • bass reply",.16,.79,.2,.27)
  wind=track("Qudi","Dizi • upper voice",.43,.55,.21,.36,-3,-2)
}
studio.room(0,1).mix=.36
studio.room(1,3).mix=.43
Object.assign(score.master,{ceiling:-1.8,threshold:-12,ratio:2.1,gainDB:2.1,lowDB:1.7,highDB:.45})
const bpm=rock?116:110
const tempos=rock?[94,101,110,112,114,98,bpm,bpm,bpm,82]:[78,83,88,94,100,85,bpm,bpm,bpm,72]
const sections=["Ground","First answer","In canon","Running water","Counterpoint","Breath","Reprise","Stretto","Tutti","Coda"]
for(let b=0;b<=36;b++){
  const j=Math.floor(b/4),v=tempos[j]
  studio.bar(b,v,b===23?bpm:b===35?bpm-18:v,4,4,b%4===0?sections[j]:"")
}
studio.keySignature(0,2)
const ground=[38,33,35,30,31,38,31,33]
const chords=[[50,57,62,66,69],[49,57,61,64,69],[47,54,59,62,66],[49,54,57,61,66],
              [47,55,59,62,67],[50,54,57,62,66],[47,55,59,62,67],[49,52,57,61,64]]
const A=[78,76,74,73,71,69,71,73],B=[74,73,71,69,67,66,67,64]
const C=[62,66,69,67,66,62,66,64,62,59,62,69,67,71,69,67]
const D=[66,62,64,73,74,78,81,69,71,67,69,66,62,74,74,73]
const run=[78,76,78,74,78,81,79,78,76,78,76,74,73,69,71,73,
  74,73,74,78,81,83,79,78,76,79,78,76,74,73,71,69,
  67,66,67,69,71,74,73,71,69,71,69,67,66,62,64,66,
  67,66,67,71,69,67,66,64,64,66,67,69,71,73,74,76]
const cascade=[74,69,78,76,74,69,78,76,73,69,76,74,73,69,76,73,
  71,66,74,73,71,66,74,71,69,66,73,71,69,66,73,69,
  67,62,71,69,67,62,71,69,66,62,69,67,66,62,69,67,
  67,62,71,69,67,71,74,76,76,73,81,79,78,76,74,73]
function hit(t,k,q,d,v,ms=0,style="normal",bend=0){
  const lag=(ms+((Math.floor(q*8)+t*19+k*5)%9))/1000
  const a=studio.note(t,k,q,d,Math.min(125,Math.round(v)),style,bend)
  a.lag=lag
}
function line(t,j,m,v,shift=0){
  const step=16/m.length
  m.forEach((key,i)=>{
    const sing=t===solo && step>=1 && i%3!==1
    const style=sing?"vibrato":step>=1?"legato":"normal"
    const arc=[3,-3,2,-2,4,-1,6,-3][Math.floor(i*step/2)]
    hit(t,key+shift,j*16+i*step,step*(i===m.length-1?.82:.978),v+arc+[3,-5,0,-3][i%4],t===solo?12:4,style,sing?.115:0)
  })
}
function sweep(t,at,top,v){
  const scale=[50,52,54,57,59,62,64,66,69,71,74,76,78,81,83,86].slice(0,top)
  scale.forEach((k,i)=>hit(t,k,at-1+i/scale.length,.71,v+i*1.45,2))
}
function arc(i,values){
  const points=[]
  values.forEach((value,j)=>{points.push([j*16,value*.9],[j*16+8,value],[j*16+15.75,value*.95])})
  points.push([144,.95],[147.95,.56])
  studio.curve(i,"expression",points,"smooth")
}
for(const t of [cell,low,vla,hn,ens,v1,v2])arc(t,[.64,.72,.79,.86,.96,.58,.9,.97,1])
arc(solo,[.79,.8,.85,.92,.94,.8,.98,.95,1])
studio.curve(reply,"sendB",[[0,.42],[62,.21],[80,.47],[96,.21],[140,.16],[144,.49]],"smooth")
// Each four-bar turn keeps the two-beat bass changes. The two string
// answers arrive one turn apart. Bar 21 leaves room before the last three.
for(let j=0;j<9;j++){
  const at=j*16, v=[58,67,74,83,88,61,86,91,97][j],full=j>=3&&j!==5
  if(j!==5){
    line(v1,j,[A,B,C,D,run,A,A,run,cascade][j],v-2)
    if(j>0)line(v2,j,[A,A,B,C,D,A,B,A,run][j],v-9)
  }
  if(j>0&&j!==7&&j!==8)line(solo,j,[A,A,B,D,A,A,A,D,A][j],v+5,j===5&&rock?-12:0)
  if(j>0&&j!==5)line(reply,j,[A,C,A,B,D,B,rock?C:run,rock?A:cascade,rock?B:D][j],v-4)
  if(j===7 || j===8){
    // A spare call over the moving violins, then a sixteenth-note pickup
    // into the high D. The band stretches two notes up to their targets.
    const call=[[0,74,1.37],[1.5,76,.43],[2,73,1.92],[4,71,.78],[4.8,73,.19],[5,74,.86],[6,69,1.92],
      [8,67,1.34],[9.5,69,.46],[10,66,1.59],[12,67,.91],[13,71,.95],[14,69,.46],[14.5,73,.44],[15,76,.89]]
    const crown=[[0,78,1.45],[1.5,81,.42],[2,76,.93],[3,73,.42],[3.5,76,.45],[4,74,1.85],[6,73,1.45],[7.5,69,.39],
      [8,71,.94],[9,74,.87],[10,81,1.55],[11.55,79,.41],[12,78,.46],[12.5,76,.42],[13,74,.45],[13.5,71,.46],
      [14,69,.45],[14.5,73,.42],[15,76,.21],[15.25,78,.2],[15.5,79,.21],[15.75,81,.2]]
    for(const [x,k,d] of j===7?call:crown){
      const slide=(x===0||x===10||x===6)&&d>1
      hit(solo,k,at+x,d,(x%1===0?4:-5)+v+7,8,slide?"slide":d>=.75?"vibrato":"normal",slide?(rock?1.9:.92):d>=.75?.14:0)
    }
  }
  if(!rock&&[2,4,6,8].includes(j))line(wind,j,j===6?B:A,v-13,j===8?12:0)
  if(full || j===2)line(vla,j,j===7?C.map(k=>k===59?71:k):B,v-4,-12)
  if([1,4,6,8].includes(j))sweep(rock?hp:reply,at,rock?14:16,57)
  if(j===5){
    // Keep the main line alone for the first two beats before the answer arrives.
    if(!rock)for(const [offset,k] of [[2.5,76],[3.5,73],[5,71],[6,69],[10,66],[12,67],[12.75,71],[13.5,76]])hit(wind,k,at+offset,.64,64,21)
  }
  for(let h=0;h<8;h++){
    const q=at+h*2,r=ground[h],c=chords[h],up=h%2===0
    const w=v+(up?2:-3)
    hit(cell,r+12,q,full?1.37:1.9,w+4,9,"legato")
    if(full){
      hit(cell,r+19,q+1.5,.38,w-9,5,"staccato")
      if(j===8||j===4)hit(cell,r+12,q+.76,.34,w-6,3)
    }
    if(j!==5&&(j>0||h>=4))hit(low,r,q,rock?1.14:1.84,w+7,3,"legato")
    if(h===0&&[0,2,5,6,8].includes(j))hit(bell,rock?74:81,q,2.8,w-16,18)
    if(j>=1&&j!==5){
      const sus=h===7?62:c[3]
      for(const key of [c[1],c[2],sus])hit(ens,key,q,1.97,w-12,11,"legato")
      if(full){
        hit(hn,c[1],q,up?1.95:1.35,w-4,10,"legato")
        if(j>=7 || j===4)hit(hn,c[3],q,1.82,w-8,17)
      }
    }
    if(j===0||j===5||j>=6)hit(piano,r,q,1.88,w+1)
    const order=j===5?[2,4,3]:up?[0,2,3,4]:[1,4,3,2]
    order.forEach((k,n)=>hit(piano,c[k]+(j===5?12:0),q+n*(j===5?2/3:.5),.91,w-11+[5,-4,2,-2][n],8))
    if(j===0||j===5||full&&up&&j!==7){
      for(let n=0;n<6;n++)hit(hp,c[[1,3,4,3,2,1][n]]+12,q+n/3,.52,w-19+(n===2?7:0),11)
    }
    if(!rock){
      hit(qin,r+12,q,1.67,w,5)
      if(j===0||j===5){
        hit(reply,c[4]+12,q+.5,1.15,w+12,17,"bend",.18)
        hit(reply,c[3]+12,q+1.35,.63,w+4,31)
      }
      if(j>=1 && j!==5&&j!==6){
        const roll=(j===8||j===3)&&h%4===3
        for(let n=0;n<(roll?8:4);n++){
          hit(pipa,c[roll?3:[1,3,4,2][n]]+(j===7?12:0),q+n*(roll?.25:.5),roll?.23:.46,w-12+(n%2?-4:4),5)
        }
      }
    }else{
      const kicks=up?[0,.75,1.5]:h===7?[0,.5]:[0,1.5]
      if(j!==5){
        for(const n of kicks)hit(bass,r+(n===1.5?12:0),q+n,n===0?.7:.37,w+10,4)
        if(full){
          for(const n of (h===7?[0,.75]:up?[0,.75,1.5]:[0,1,1.5])){
            const root=r+12
            for(let g=0;g<2;g++){
              const voicing=g===0?[root,root+7]:[root+7,root+12]
              voicing.forEach((k,i)=>hit(g?right:left,k,q+n,n===0?.68:.36,w-(g?9:5),4+g*14+i*6))
            }
          }
        }
      }
      if(j===0||j===5)for(let n=0;n<6;n++)hit(reply,c[[1,2,3,4,3,2][n]],q+n/3,.43,w+5-(n%2)*8,6)
      if(j>0&&j!==5){
        for(const n of kicks)hit(drums,0,q+n,.35,n===0?118:99,0)
        if(h!==7)hit(drums,1,q+1,.4,107+(h%3)*4,12)
        if(h%4===2)hit(drums,1,q+.75,.17,52,5)
        if(h===7){
          ;[1,1,6,3,7,1].forEach((k,n)=>hit(drums,k,q+.5+n*.25,.31,85+n*6,3))
        }else{
          for(let n=0;n<4;n++)hit(drums,n===3&&!up?5:j===8?8:2,q+n*.5,.26,n%2?58:79,4)
        }
      }
    }
    if(full&&up){
      hit(timp,r+12,q,1.15,w+11,5)
      if(h===0||h===4&&j===4)hit(drums,4,q,1.95,h===0?82:61,2)
      if(!rock){
        hit(drums,7,q+1.5,.48,w-12,8)
        hit(drums,0,q,.33,w-7,2)
        if(h===6)hit(drums,3,q+1.75,.24,w-5)
      }
    }
    if(h===7&&[2,5,7,8].includes(j)){
      for(let n=0;n<8;n++)hit(timp,45,q+n*.25,.24,54+7*n,1)
    }
  }
}
for(const [t,k] of [[low,38],[cell,50],[vla,57],[v1,78],[v2,69],[hn,54],[ens,62],[solo,74],[reply,66],[timp,50],[bell,86],[drums,4]]){
  hit(t,k,144,t===drums?2:3.33,90,8,"normal")
}
if(rock)for(const [t,k] of [[bass,38],[left,50],[left,57],[right,57],[right,62],[drums,0]])hit(t,k,144,2.73,94)
for(const [i,k] of [38,50,57,62,66,69,74,81].entries())hit(piano,k,144+i*.046,3.27,86-i*4,6)
for(const [i,k] of [50,57,62,66,69,74,78,81,86].entries())hit(hp,k,144+i*.14,2.35,72-i*3,8)


// Pull the rhythm section out for the pickup. Keep the air around the
// final D, let the cello speak before the rest of the chord settles.
for(const i of [cell,low,vla,hn,ens,drums,...(rock?[bass,left,right]:[qin,pipa])]){
  const p=studio.part(i)
  p.notes=p.notes.filter(n=>!(n.start>125.95&&n.start<128))
  for(const n of p.notes){
    if(n.start===144&&i!==cell&&i!==low)n.lag+=.021
    if(n.start===144&&i!==timp)n.duration-=.11*(i%6)
  }
}
if(rock){
  for(const i of [left,right]){
    const p=studio.part(i)
    for(const n of p.notes)if(n.start>=112&&n.start<124&&n.start%2===0)n.duration=.31
    studio.curve(i,"expression",[[0,.82],[80,.92],[96,.94],[112,.8],[126,.64],[128,1],[144,.91]],"smooth")
  }
  hit(drums,1,125.5,.34,113,4)
  hit(drums,7,127.75,.25,94,3)
}else{
  sweep(hp,128,16,58)
  for(const [n,k] of [71,69,67,66,64,62,59,57].entries())hit(pipa,k,125.9+n*.25,.21,80-n*2,3)
}

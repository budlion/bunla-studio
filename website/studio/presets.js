import {packed} from './canon-data.js';
import {rigPreset} from "./fx-rig.js";
import {makeTrack, validate, defaultHalls, defaultMaster} from "./score.js";

function part(voice, volume, pan, reverb, drive = 0) {
  return {...makeTrack(voice), volume, pan, reverb, drive};
}

function play(part, start, pitch, duration, velocity) {
  part.notes.push({pitch, start, duration, velocity});
}

// Two turns of the D major ground, two beats per chord. The second entrance
// takes up the piano's opening while the piano moves into shorter values.
function canon() {
  const piano = part("piano", .78, -.16, .28);
  const zither = part("guzheng", .57, .27, .33);
  const strings = part("strings", .41, -.32, .4);
  const bass = part("bass", .59, 0, .08);
  const guitar = part("guitar", .38, .42, .16);
  const roots = [38,33,35,30,31,38,31,33];
  const chords = [
    [54,57,62], [52,57,61], [54,59,62], [54,57,61],
    [55,59,62], [54,57,62], [55,59,62], [52,57,61]
  ];
  const theme = [78,76,74,73,71,69,71,73,74,73,71,69,67,66,67,64];
  const variation = [
    74,78,81,79, 78,76,73,69, 71,74,78,76, 74,73,69,66,
    67,71,74,73, 71,69,66,62, 67,71,74,79, 76,73,71,73
  ];
  theme.forEach((p,i) => play(piano, i, p, i % 4 === 3 ? .82 : .98, [95,80,89,76][i%4]));
  variation.forEach((p,i) => play(piano, 16+i/2, p, i % 4 === 0 ? .53 : .46, [97,74,86,72][i%4]));
  theme.forEach((p,i) => play(zither, 16+i, p, .86, i % 2 ? 81 : 98));
  for (let i = 0; i < 16; i++) {
    const t = i * 2, k = i % 8, chord = chords[k];
    const [low,mid,top] = chord;
    play(bass, t, roots[k], i < 8 ? 1.88 : 1.39, i % 2 ? 81 : 93);
    if (i >= 8) play(bass, t+1.5, roots[k]+12, .42, 65);
    chord.forEach((p,j) => play(strings, t, p, 1.985, (i < 8 ? 57 : 67) + 4*j));
    if (i < 8) {
      play(zither, t+.5, mid+12, .4, 67);
      play(zither, t+1, top+12, .74, 85);
    }
    play(guitar, t, low, 1.25, 68);
    play(guitar, t+.5, mid, .86, 60);
    play(guitar, t+1, top, .87, 74);
    if (i%2) play(guitar, t+1.5, mid, .42, 57);
  }
  return {title:"Canon in D", bars:8, bpm:88, tracks:[piano,zither,strings,bass,guitar]};
}

function duet() {
  const piano = part("piano", .78, -.15, .21);
  const answer = part("guzheng", .71, .18, .25);
  for (const t of [0,8]) {
    const a = t ? answer : piano, b = t ? piano : answer;
    [60,64,65,67].forEach((p,i) => play(a,t+i,p,.84,[93,79,85,98][i]));
    [67,64,62].forEach((p,i) => play(b,t+4+i,p,.84,[92,82,76][i]));
    // Leave beat eight for the player.
  }
  return {title:"Your turn", bars:4, bpm:84, tracks:[piano,answer]};
}

function rock() {
  const guitar = part("guitar",.62,-.23,.14,.56);
  const bass = part("bass",.73,0,.06);
  const drums = part("drums",.74,0,.12);
  const keys = part("epiano",.58,.31,.23);
  [40,43,38,36].forEach((root,i) => {
    const t = i * 4;
    for (const beat of [0,.5,1.5,2,3.5]) {
      const p = root < 40 ? root+12 : root, strong = Number.isInteger(beat);
      for (const pitch of [p,p+7]) play(guitar,t+beat,pitch,strong ? .47 : .3,strong ? 101 : 83);
      play(bass,t+beat,root,beat === 2 ? 1.25 : .46,strong ? 102 : 85);
    }
    for (const beat of [0,1.5,2,3.5]) play(drums,t+beat,36,.24,beat%1 ? 89 : 114);
    for (const beat of [1,3]) play(drums,t+beat,38,.22,109);
    for (let j = 0; j < 8; j++) play(drums,t+j/2,j === 7 ? 46 : 42,.16,j%2 ? 63 : 82);
    for (const pitch of [root+24,root+(i ? 28 : 27),root+31]) {
      play(keys,t+1,pitch,.41,69);
      play(keys,t+2.5,pitch,1.22,82);
    }
  });
  play(drums,0,49,.82,104);
  for (let i = 0; i < 3; i++) play(drums,15.25+i/4,[50,47,41][i],.18,87+i*10);
  return {title:"After school", bars:4, bpm:112, tracks:[guitar,bass,drums,keys]};
}

// The same eight bars exercise the browser and the packaged Mac renderer.
function parallelCanon(){
  const point=(beat,value,shape='smooth')=>({beat,value,shape});
  const guitar={...makeTrack('guitar'),name:'Split lead',rig:rigPreset('parallel'),volume:.67,
    pan:-.15,reverb:.23,sendB:.19,lowDB:-2,midDB:1.5,highDB:.7,
    curves:{
      volume:[point(0,.53),point(7,.65,'linear'),point(24,.71),point(32,.58)],
      pan:[point(0,-.22,'linear'),point(16,.15),point(32,-.17)],
      sendA:[point(0,.23,'hold'),point(12,.31),point(32,.23)],
      sendB:[point(0,.09),point(8,.18),point(28,.16),point(32,.31)],
      expression:[point(0,.76),point(14,.9),point(29,1),point(32,.63)],
      pitch:[point(0,0,'hold'),point(26,0),point(26.25,.4),point(26.5,0)]
    }};
  guitar.rig.links[4].gainDB=-3;
  guitar.rig.links[5].gainDB=-4.5;
  const piano={...makeTrack('piano'),name:'Felt piano',volume:.39,pan:.17,sendB:.13,
    curves:{sustain:[point(0,1,'hold'),point(3.9,0,'hold'),point(4,1,'hold'),point(7.9,0,'hold')]}};
  const bass={...makeTrack('bass'),name:'Bass',volume:.56,lowDB:1.2,sidechain:3,ducking:.34};
  const kit={...makeTrack('drums'),name:'Kit',volume:.37,reverb:.08};
  const note=(pitch,start,duration,velocity)=>({pitch,start,duration,velocity});
  const chords=[[50,54,57],[45,49,52],[47,50,54],[42,45,49],[43,47,50],[50,54,57],[43,47,50],[45,49,52]];
  const tune=[[78,76,74,76],[73,76,81,76],[74,73,71,74],[73,69,66,69],
    [71,74,79,78],[78,76,74,69],[71,74,79,83],[81,76,73,74]];
  chords.forEach(([root,third,fifth],i)=>{
    const beat=i*4;
    tune[i].forEach((pitch,j)=>guitar.notes.push(note(pitch,beat+[0,1,1.5,3][j],[.87,.42,1.27,.96][j],[92,69,84,78][j])));
    [root,third,fifth,root+12,third+12,root+12,fifth,third].forEach((n,j)=>
      piano.notes.push(note(n+12,beat+j*.5,.46,j%4?61:74)));
    bass.notes.push(note(root-12,beat,1.8,91),note(fifth-12,beat+2,.8,75),note(root-12,beat+3.5,.43,68));
    for(let j=0;j<4;j++){
      kit.notes.push(note(j%2?38:36,beat+j,.18,j%2?68:82),note(42,beat+j+.5,.09,49));
    }
  });
  const halls=defaultHalls();
  Object.assign(halls[0],{decay:.31,mix:.4,damping:.55,predelay:.11});
  Object.assign(halls[1],{decay:.72,mix:.48,damping:.58,predelay:.37});
  const master={...defaultMaster(),ratio:2.2,ceiling:-1.5,threshold:-13,lowDB:.6,midDB:-.3,highDB:1.2,gainDB:1};
  return validate({title:'Parallel Canon in D',bpm:108,bars:8,tracks:[guitar,piano,bass,kit],halls,master});
}

// The same tune and levels as Parallel Canon. Only the source, insert
// path and Room A change, so each two-bar phrase is easy to compare.
function sceneCanon(){
  const score=parallelCanon(),guitar=score.tracks[0];
  score.title='Canon in D · Four guitar sounds';
  guitar.rigCues=[
    {beat:8,rig:rigPreset('muted')},
    {beat:16,rig:rigPreset('crunch')},
    {beat:24,rig:guitar.rig}
  ];
  guitar.rig=rigPreset('nylon');
  score.rooms=[
    {beat:16,hall:{...score.halls[0],decay:.66,mix:.52,damping:.64,predelay:.39}},
    {beat:24,hall:{...score.halls[0]}}
  ];
  return validate(score);
}

export const library=Object.keys(packed).map(id=>{
  const {tracks,bars,title}=packed[id];
  return {id,title,bars,count:tracks.length};
});
export function demo(id = "canon") {
  if (Object.hasOwn(packed,id)) {
    const {tracks,...score}=packed[id];
    return validate({...score,tracks:tracks.map(({notes,...part})=>({...part,
      notes:notes.map(([pitch,start,duration,velocity,detail])=>({pitch,start,duration,velocity,...detail}))
    }))});
  }
  if (id === "scenes") return sceneCanon();
  if (id === "parallel") return parallelCanon();
  if (id === "duet") return validate(duet());
  if (id === "rock") return validate(rock());
  if (id === "blank") return validate({title:"Untitled", bars:4, bpm:100, tracks:[makeTrack()]});
  return validate(canon());
}

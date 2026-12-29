'use strict'
;(() => {
// SCORE_RENDERER
// Visual test contours only. No audio, score download, or remote data.
const rows=[0,1,2].map(lane=>{
  const glyphs=[]
  for(let x=0; x<=32; ){
    const spacing=lane===2 ? 1 : lane===0 || x%4 < 2 ? .5 : 1
    const y= Math.round(3*Math.cos(x*1.53+lane*1.4)+2*Math.sin(x*.72+lane*.8))
    const range=lane===2 ? [42,43,45,47,49,50,52,54,55,57,59] : [62,64,66,67,69,71,73,74,76,78,79]
    glyphs.push([range[y+5],x,spacing,.88])
    x+=spacing
  }
  return glyphs
})
const seek=$('#seek'),canvas=$('#canvas'),motion=$('#motion'),duration=16000
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let position=1840,style='jump',running=false,visible=false,last=null,frame=null
function paint(){
  drawScore(canvas,rows,Math.min(position/500,31.999),style,reduced.matches)
  const seconds=Math.floor(position/1000)
  $('#time').textContent='0:'+String(seconds).padStart(2,'0')+' / 0:16'
  seek.value=String(position)
  seek.style.setProperty('--ratio',position/duration*100+'%')
  seek.setAttribute('aria-valuetext', t(seconds+' 秒，共 16 秒',seconds+' of 16 seconds'))
}
function controls(){
  motion.setAttribute('aria-label',running?t('暂停动画','Pause motion'):t('播放动画','Play motion'))
  motion.innerHTML=icon(running?'pause':'play')
}
function tick(now){
  frame=null
  if(!running||!visible||document.hidden||$('#viewer').open){last=null;return}
  if(last!==null)position+=Math.max(0,now-last)
  last=now
  if(position>=duration){position=duration;running=false;controls()}
  paint()
  if(running)frame=requestAnimationFrame(tick)
}
function sync(){
  last=null
  if(frame!==null)cancelAnimationFrame(frame)
  frame=null
  controls()
  paint()
  if(running && visible && !document.hidden && !$('#viewer').open)frame=requestAnimationFrame(tick)
}
function setPosition(value){
  position=Math.min(duration,Math.max(0,value))
  sync()
}
function start(){
  if(position>=duration)position=0
  running=true
  sync()
}
motion.onclick=()=>{if(running){running=false;sync()}else start()}
$('#restart').onclick=()=>setPosition(0)
seek.oninput=()=>setPosition(Number(seek.value))
canvas.onclick=e=>{
 const b=canvas.getBoundingClientRect(),span=b.width<405?2:b.width<730?4:8
 const space=Math.min(12,Math.max(5,b.height/36)),edge=Math.max(6,Math.min(14,b.width*.02))
 const ratio=Math.max(0,Math.min(1,(e.clientX-b.left-edge-space*8.8)/(b.width-2*edge-space*10.2)))
 const from=Math.floor(Math.min(position,15999)/500/span)*span
 setPosition((from+span*ratio)*500)
}
all('[data-mode]').forEach(button=>button.onclick=()=>{
  style=button.dataset.mode==='arc'?'jump':'line'
  all('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
  paint()
})
$('.try').addEventListener('click', ()=>{if(!reduced.matches)start()})
new ResizeObserver(paint).observe(canvas)
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()},{threshold:0}).observe(canvas)
reduced.addEventListener('change',()=>{if(reduced.matches)running=false;sync()})
document.addEventListener('visibilitychange',sync)
window.addEventListener('languagechange',()=>{controls();paint()})
$('#viewer').addEventListener('close',sync)
sync()
})()

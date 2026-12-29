'use strict'
const $ = s => document.querySelector(s)
const all = s => Array.from(document.querySelectorAll(s))
const translations = all('[data-en]').map(el => [el, el.textContent, el.dataset.en])
const labels = all('[data-label]').map(el => [el, el.getAttribute('aria-label'), el.dataset.label])
const official = 'https://bunla-studio.app'
const tabs = all('[data-app]')
let current = 0, upcoming = 0, en = false
const t = (zh, eng) => en ? eng : zh
const icon = id => '<svg class="icon" aria-hidden="true"><use href="#' + id + '"/></svg>'
const apps = [
  {
    name:'Studio',platform:'Mac · iPhone · iPad · Web',
    heading:[['一个人，','编出整支乐队。'],['One desk.','A whole band.']],
    text:['录下吉他，再为它写一条贝斯线。把鼓点挪到副歌，让每件乐器在合适的时刻进来。','Record your guitar and write a bass line underneath it. Bring the drums in at the chorus, then shape the timing of every part.'],
    alt:['Studio 的多轨时间线、轨道推子和钢琴键盘','Studio multitrack timeline, channel controls and piano keyboard'],
    link:'/studio.html',action:['打开网页版 Studio','Open Web Studio'], wash:'#cfcbfa'
  },
  {
    name:'Audio',platform:'Mac',
    heading:[['耳机里有伴奏，','录下的只有吉他。'],['Hear the band.','Record the guitar.']],
    text:['给 Mac 上的每个应用单独调音量。在路由画布上，把伴奏送进耳机，把吉他送到录音轨。','Set each Mac app’s volume independently. Route the backing track to your headphones and send the guitar to the recording track.'],
    alt:['Audio 调音台的应用通道、输出设备和主控推子','Audio mixer showing app channels, output selectors and master fader'],
    link:'/audio.html',action:['探索 Bunla Audio','Explore Bunla Audio'], wash:'#b9e9e0'
  },
  {
    name:'Play',platform:'Mac · iPhone · iPad · Web',
    heading:[['换把吉他，','再弹一遍。'],['Pick a sound.','Play it your way.']],
    text:['从钢琴换到吉他、架子鼓或古筝。用触屏、电脑键盘或 MIDI 键盘演奏，跟着五线谱练习。','Switch between piano, guitar, drums and guzheng. Follow the score on a touchscreen, computer keyboard or MIDI keyboard.'],
    alt:['Play 的琴键、打击垫与演奏控制台','Keys, pads and controls in Play'],
    link:'/play/',action:['打开网页版 Play','Open Web Play'], wash:'#edceef'
  }
]
const tools = [
  ['Sketch','随手快录','Quick capture','用手机录下刚想到的旋律。挑出最好的一遍，裁出几秒，送进 Studio 的音轨。','Record a few takes on your phone. Trim the best phrase and bring the clip into a Studio track.','手机快录界面','Phone recorder'],
  ['Remote','录音遥控','Recording remote','在 Mac 上为这一遍录音授权。站在麦克风前，就能用手机倒数开录、打点和停止。','Arm one take on your Mac. From the microphone, start the count-in, mark a spot or stop with your phone.','录音主机和配对操作','Recorder and pairing controls'],
  ['Sessions','分轨练习','Stem practice','导入起点对齐的分轨，静音主奏，跟着其余声部反复练。也可以从内置的四小节练习开始。','Load aligned stems, mute the lead and loop a passage with the rest of the band. Or start with a four-bar exercise.','练习册和分轨练习入口','Practice book and local stem controls'],
  ['Set','排练单','Rehearsal sheets','给每位乐手标出进场的小节，发出排练单。换了版本，也能分清每条反馈对应哪一次排练。','Mark each player’s entrance and send a rehearsal sheet. Keep their replies with the right part and revision.','带进场位置的排练单','Rehearsal sheet showing an entrance cue'],
  ['Review','版本试听','Mix comparison','在同一拍切换两版混音。合并乐手的批注，点一条就能回到 Studio 里的对应位置。','Switch between mixes on the same beat. Collect notes from your bandmates and jump to the passage in Studio.','两版音频波形和批注','Two mix waveforms and notes'],
  ['Reel','演奏短片','Score video','导入 MIDI 或 Studio 工程，挑一个声部或整首曲子。让琴键或吉他指板跟着音符亮起，导出竖屏短片。','Choose a part or an entire MIDI or Studio score. Light up the keys or fretboard in time and export a vertical video.','竖屏视频与琴键预览','Vertical score video and key preview']
]
function updateLinks() {
  for (const a of all('[data-url]')) {
    const url = new URL(a.dataset.url, official)
    if (a.classList.contains('guide')) url.pathname='/Bunla-Studio-Guide-'+t('zh-CN','en')+'.pdf'
    else url.searchParams.set('lang', t('zh','en'))
    a.href=url.href
    a.target='_blank'
    a.rel='noopener noreferrer'
  }
}
function product(i) {
  current=i
  const item=apps[i], selected=tabs[i]
  tabs.forEach((tab,n)=>{
    tab.tabIndex=n===current?0:-1
    tab.setAttribute('aria-selected',String(n===current))
  })
  $('#featured').setAttribute('aria-labelledby',selected.id)
  $('#featured').style.setProperty('--wash',item.wash)
  $('#platform').textContent=item.platform
  $('#product-title').replaceChildren(...t(...item.heading).map((part,n)=>{
    const span=document.createElement('span')
    span.textContent=part+(en&&n===0?' ':'')
    return span
  }))
  $('#product-text').textContent=t(...item.text)
  const link=document.createElement('a')
  link.className='more'
  link.dataset.url=item.link
  link.textContent=t(...item.action)
  link.insertAdjacentHTML('beforeend',icon('ext'))
  $('#product-actions').replaceChildren(link)
  if(i===2) {
    const detail=document.createElement('a')
    detail.dataset.url='/play.html'
    detail.className='more'
    detail.textContent=t('了解 Play','About Play')
    $('#product-actions').append(detail)
  }
  const img=$('[data-screen]')
  img.src='../images/'+item.name+'.webp'
  img.alt=t(...item.alt)
  updateLinks()
}
tabs.forEach((tab,i)=>{
  tab.addEventListener('click',()=>product(i))
  tab.addEventListener('keydown',e=>{
    const n={ArrowRight:(i+1)%3,ArrowLeft:(i+2)%3,Home:0,End:2}[e.key]
    if(n===undefined)return
    e.preventDefault()
    product(n)
    tabs[n].focus({preventScroll:true})
  })
})
const toolbuttons=tools.map((item,i)=>{
  const b=document.createElement('button')
  b.type='button'
  b.dataset.tool=item[0]
  b.setAttribute('aria-controls','future-view')
  b.innerHTML='<span class="tool-icon">'+icon('g'+item[0])+'</span><span class="name"><span class="pref">Bunla </span>'+item[0]+'<small></small></span>'+icon('chev')
  b.onclick=()=>future(i)
  $('#toolbox').append(b)
  return b
})
function future(i) {
  upcoming=i
  $('#edit-shot').hidden=i!==0
  const [name,,,zh,eng,alt,altEn]=tools[i]
  $('#future-title').textContent='Bunla '+name
  $('#future-text').textContent=t(zh,eng)
  $('#preview').src='../images/'+name+'.png'
  $('#preview').alt=t(alt,altEn)
  toolbuttons.forEach((b,n)=>{
    b.setAttribute('aria-pressed',String(n===i))
    b.querySelector('small').textContent=t(tools[n][1],tools[n][2])
    b.setAttribute('aria-label',tools[n][0]+' · '+b.querySelector('small').textContent)
  })
}
const pan=$('#pan'),full=$('#full'),size=$('#size')
function fitViewer(actual=false,x=.5,y=.5){
  pan.classList.toggle('actual',actual)
  size.setAttribute('aria-pressed',String(actual))
  size.textContent=actual?t('适合窗口','Fit'):t('原尺寸','Actual size')
  if(!$('#viewer').open)return
  pan.scrollLeft=actual?full.clientWidth*x-pan.clientWidth/2:0
  pan.scrollTop=actual?full.clientHeight*y-pan.clientHeight/2:0
}
size.onclick=()=>fitViewer(!pan.classList.contains('actual'))
full.onclick=e=>{
  const r=full.getBoundingClientRect()
  fitViewer(!pan.classList.contains('actual'),(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)
}
function openViewer(img,label) {
  $('#full').src=img.src
  $('#full').alt=img.alt
  $('#shot-title').textContent=label
  fitViewer()
  $('#viewer').showModal()
  pan.scrollTop=pan.scrollLeft=0
}
$('#edit-shot').onclick=()=>openViewer($('#edit-shot img'),'Bunla Sketch · '+t('选段','Trim'))
$('#zoom').onclick=()=>openViewer($('[data-screen]'),'Bunla '+apps[current].name)
$('#enlarge').onclick=()=>openViewer($('#preview'),'Bunla '+tools[upcoming][0]+t(' · 开发中',' · In development'))
$('#dismiss').onclick=()=>$('#viewer').close()
$('#viewer').onclick=e=>{
  if(e.target!==$('#viewer'))return
  const b=e.target.getBoundingClientRect()
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)$('#viewer').close()
}
function menu(open) {
  $('#nav').classList.toggle('open',open)
  $('#menu').setAttribute('aria-expanded',String(open))
  $('#menu use').setAttribute('href',open?'#close':'#hamburger')
}
$('#menu').onclick=()=>menu(!$('#nav').classList.contains('open'))
document.addEventListener('click',e=>{if(!e.target.closest('#menu'))menu(false)})
document.addEventListener('focusin',e=>{if(!e.target.closest('#menu,#nav'))menu(false)})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&$('#nav').classList.contains('open')){menu(false);$('#menu').focus()}
  if($('#nav').classList.contains('open')&&e.key==='Tab'&&e.target.closest('#menu')&&!e.shiftKey){
    e.preventDefault();$('#nav a').focus()
  }
})
matchMedia('(max-width:740px)').addEventListener('change',()=>menu(false))
function translate() {
  document.documentElement.lang=t('zh-CN','en')
  document.title=t('Bunla · 音乐创作套件','Bunla · Music Suite')
  translations.forEach(([el,zh,eng])=>el.textContent=t(zh,eng))
  labels.forEach(([el,zh,eng])=>el.setAttribute('aria-label',t(zh,eng)))
  $('#lang span').textContent=t('EN','中文')
  $('#lang').setAttribute('aria-label',t('Switch to English','切换至中文'))
  product(current)
  future(upcoming)
  window.dispatchEvent(new Event('languagechange'))
}
$('#lang').onclick=()=>{en=!en;translate()}
en=new URLSearchParams(location.search).get('lang')==='en'
translate()

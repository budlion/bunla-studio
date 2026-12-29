// Standalone proof. Visual placeholders only. Production keeps its own transport.
;(() => {
  const get = s => document.querySelector(s);
  const all = s => Array.from(document.querySelectorAll(s));
  const root = document.documentElement;
  const canvas = get('#live-score');
  const seek = get('#seek');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let english = new URLSearchParams(location.search).get('lang') === 'en';
  let playing = !reduce.matches, shown = false, track = 0, mode = 'jump';
  let seconds = 1.18, previous = null, frame;
  const t = (zh,en) => english ? en : zh;
  const translate = all('[data-en]').map(node => [node,node.textContent,node.dataset.en]);
  const refreshNav = navigation(t);
  const ids = ['jiangyue','twin','classical'];
  const titles = [
    ['二胡,古筝,大提琴','Erhu,Guzheng,Cello'],
    ['吉他 I,吉他 II,大提琴','Guitar I,Guitar II,Cello'],
    ['小提琴 I,小提琴 II,小提琴 III','Violin I,Violin II,Violin III']
  ];
  const official = 'https://bunla-studio.app/';
  const links = all('a[href]').filter(a => !a.getAttribute('href').startsWith('#')).map(a => [a,a.getAttribute('href')]);
  all('[data-local]').forEach(img => img.src=assets[img.dataset.local]);
  all('[data-companion]').forEach(button => button.dataset.src=assets[button.dataset.src]);
  const previews = ids.map((_,index) => [0,1,2].map(lane=>{
    const glyphs=[];
    const axis = lane===2 && index!==2 ? [42,43,45,47,49,50,52,54,55,57,59] : [62,64,66,67,69,71,73,74,76,78,79];
    for (let x=0; x<=60; ) {
      const spacing = (lane+index)%3===2 ? 1 : (lane+index)%3===0 || x%4 < 2 ? .5 : 1;
      const y = Math.round(3*Math.cos(x*1.53+lane*1.4+index)+2*Math.sin(x*.72+lane*.8));
      glyphs.push([axis[y+5],x,spacing,.88]);
      x+=spacing;
    }
    return glyphs;
  }));
  function update() {
    drawScore(canvas,previews[track],Math.min(59.999,seconds*2),mode,reduce.matches);
    const stamp = '0:'+String(Math.floor(seconds)).padStart(2,'0');
    get('#elapsed').textContent = stamp;
    seek.value = String(seconds);
    seek.setAttribute('aria-valuetext',stamp+' / 0:30');
    for (const stop of all('#progress stop')) stop.setAttribute('offset',seconds/30);
  }
  function step(time) {
    if (previous!=null) seconds=(seconds+(time-previous)/1000)%30;
    previous=time;
    update();
    frame=requestAnimationFrame(step);
  }
  function resume() {
    cancelAnimationFrame(frame);
    previous=null;
    const caption = playing ? t('暂停预览','Pause') : t('静音预览','Preview');
    get('#preview-motion').hidden=false;
    get('#preview-motion').textContent=(playing?'Ⅱ  ':'▷  ')+caption;
    for (const b of [get('#toggle'),get('#record')]) b.setAttribute('aria-label',caption);
    get('#toggle').classList.toggle('on',playing);
    update();
    if (playing && shown && !document.hidden && !document.querySelector('dialog[open]')) frame=requestAnimationFrame(step);
  }
  function arrange() {
    const tracks = all('[data-track]');
    tracks.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===track)));
    all('.sleeve img').forEach((img,i)=>img.hidden=i!==track);
    const voices = t(...titles[track]).split(',');
    get('.voices').replaceChildren(...voices.map(v=>Object.assign(document.createElement('span'),{textContent:v})));
    canvas.setAttribute('aria-label',t('灵动乐谱 · ','Live Score · ')+voices.join(' · '));
    get('#listen-for span').textContent=t('静音预览 · 选择一张唱片，切换声部。','Silent preview · Select a record to switch parts.');
    get('#full-audio').href=official+'?lang='+t('zh','en')+'&side='+'ABC'[track]+'&take=full#listen';
    get('#edit-score').href=official+'studio.html?lang='+t('zh','en')+'&canon='+ids[track];
    get('#peaks').setAttribute('d', Array.from({length:110},(_,i)=>{
      const v=5+11*Math.abs(Math.sin(i*.78+track))+9*Math.abs(Math.cos(i*.12+track));
      return 'M'+(2+i*4)+' '+(30-v)+'v'+(2*v);
    }).join(''));
    const bounds = tracks[track].getBoundingClientRect();
    get('.sides').style.setProperty('--bar-x',(bounds.left-get('.sides').getBoundingClientRect().left)+'px');
    get('.sides').style.setProperty('--bar-width',bounds.width+'px');
    resume();
  }
  function renderLanguage(){
    root.lang=t('zh-CN','en');
    document.title=t('Bunla · 编曲、混音与乐器演奏','Bunla · Arrange, mix and play');
    translate.forEach(([el,zh,en])=>el.textContent=t(zh,en));
    all('img[data-alt]').forEach(img=>{
      img.dataset.zh ??= img.alt;
      img.alt=t(img.dataset.zh,img.dataset.alt);
    });
    get('#lang span').textContent=t('EN','中文');
    get('#lang').setAttribute('aria-label',t('Switch to English','切换到中文'));
    seek.setAttribute('aria-label',t('预览进度','Preview position'));
    for (const [link,path] of links) {
      const url=new URL(path,official);
      if (link.classList.contains('guide')) url.pathname='/Bunla-Studio-Guide-'+t('zh-CN','en')+'.pdf';
      else if (url.origin==='https://bunla-studio.app' && !url.pathname.endsWith('.txt')) url.searchParams.set('lang', t('zh','en'));
      link.href=url.href;
      link.target='_blank';
      link.rel='noopener noreferrer';
    }
    refreshNav();
    arrange();
  }
  get('#lang').onclick=()=>{english=!english;renderLanguage()};
  all('[data-track]').forEach((b,i)=>b.onclick=()=>{track=i;seconds=0;arrange()});
  all('[data-mode]').forEach(b=>b.onclick=()=>{
    mode=b.dataset.mode;
    for(const m of all('[data-mode]')) m.setAttribute('aria-pressed',String(m===b));
    update();
  });
  for(const b of [get('#toggle'),get('#record'),get('#preview-motion')]) b.onclick=()=>{playing=!playing;resume()};
  seek.oninput=()=>{seconds=Number(seek.value);resume()};
  new ResizeObserver(arrange).observe(canvas);
  new IntersectionObserver(([entry])=>{shown=entry.isIntersecting;resume()}).observe(canvas);
  reduce.addEventListener('change',()=>{if(reduce.matches)playing=false;resume()});
  document.addEventListener('visibilitychange',resume);
  if(get('#suite-view'))new MutationObserver(resume).observe(get('#suite-view'),{attributeFilter:['open']});
  renderLanguage();
})();

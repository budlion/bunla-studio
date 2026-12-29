// One audio element serves the opening and the sleeve. Scroll and focus never start sound.
;(() => {
  const find = s => document.querySelector(s);
  const many = s => Array.from(document.querySelectorAll(s));
  const viewer = find('#suite-view'), fit = find('#fit'), close = find('#dismiss'), back = find('#previous');
  const trail = [];
  let returnTo, active;
  const song = find('#song'), needle = find('#needle'), clock = find('#clock');
  const controls = many('[data-toggle]'), error = find('#audio-error');
  const t = (a,b) => document.documentElement.lang.startsWith('zh') ? a : b;
  const format = s => '0:'+String(Math.floor(s)).padStart(2,'0');
  let frame, seeking = false;

  function draw() {
    const position = song.currentTime;
    const ratio = Math.min(1,position/(song.duration || 48));
    if(!seeking) needle.value = String(position);
    clock.textContent = format(position);
    needle.setAttribute('aria-valuetext', clock.textContent+' / 0:48');
    find('.wave').style.setProperty('--progress',ratio*100+'%');
    many('#played stop').forEach(s => s.setAttribute('offset',String(ratio)));
  }
  function render() {
    document.body.classList.toggle('spinning',!song.paused);
    const label = song.paused ? t('播放《夜航》','Play Night Crossing') : t('暂停《夜航》','Pause Night Crossing');
    controls.forEach(b => b.setAttribute('aria-label',label));
    needle.setAttribute('aria-label',t('夜航 · 播放位置','Night Crossing position'));
    draw();
  }
  function tick() {
    draw();
    if(!song.paused && !document.hidden) frame=requestAnimationFrame(tick);
  }
  function refresh(){
    cancelAnimationFrame(frame);
    render();
    if(!document.hidden && !song.paused) tick();
  }
  async function play() {
    error.hidden=true;
    try {
      if(song.error) song.load();
      await song.play();
    } catch(e) {
      if(e.name!=='AbortError') error.hidden=false;
      refresh();
    }
  }
  controls.forEach(b => b.onclick = () => song.paused ? play() : song.pause());
  find('#cue').onclick = () => {song.currentTime = 24;play()};
  for(const name of ['play','pause','ended','loadedmetadata','seeked'])song.addEventListener(name,refresh);
  song.addEventListener('error',()=>{error.hidden=false;refresh()});
  needle.oninput=() => {song.currentTime = Number(needle.value); draw()};
  // macOS may map Home/End to page scrolling even inside a range control.
  needle.onkeydown = e => {
    if(e.metaKey || e.altKey || e.ctrlKey) return;
    const step=e.shiftKey ? 5 : 1;
    const at=song.currentTime, end=song.duration || 48;
    const target={Home:0,End:end,ArrowLeft:at-step,ArrowRight:at+step,
      ArrowUp:at+step,ArrowDown:at-step}[e.key];
    if(!Number.isFinite(target)) return;
    e.preventDefault();
    song.currentTime = Math.max(0,Math.min(target,end));
    draw();
  };
  needle.onpointerdown = () => {seeking=true};
  const release = () => {seeking=false;draw()};
  needle.onchange = needle.onlostpointercapture = needle.onpointercancel = release;
  window.addEventListener('pointerup',release);
  document.addEventListener('visibilitychange',refresh);
  find('#lang').addEventListener('click',render);
  render();
  function select(stage){
    const section=find('#part-'+stage);
    section.focus({preventScroll:true});
    section.scrollIntoView({block:'center'});
  }
  function zoom(on) {
    back.hidden = on || !trail.length;
    viewer.classList.toggle('expanded',on);
    fit.hidden = !on;
    const frame = active.querySelector('.full-size');
    frame.setAttribute('aria-pressed',String(on));
    frame.scrollTo(0,0);
    (on ? fit : frame).focus({preventScroll:true});
  }
  function show(b) {
    trail.length = 0;
    returnTo = b;
    const name = b.dataset.app || b.dataset.detail;
    openSheet(name);
  }
  function openSheet(name) {
    back.hidden = !trail.length;
    active = find('[data-sheet="'+name+'"]');
    many('[data-sheet]').forEach(sheet => sheet.hidden = sheet !== active);
    viewer.setAttribute('aria-labelledby','name-'+name);
    if(!viewer.open) viewer.showModal();
    viewer.scrollTop = 0;
    close.focus({preventScroll:true});
  }
  many('[data-app],[data-detail]').forEach(b => b.onclick = () => show(b));
  many('.full-size').forEach(b => b.onclick = () => zoom(!viewer.classList.contains('expanded')));
  many('[data-partner]').forEach(b => b.onclick = () => {
    trail.push({name:active.dataset.sheet,offset:viewer.scrollTop,button:b});
    openSheet(b.dataset.partner);
  });
  back.onclick = () => {
    const last = trail.pop();
    if(!last) return;
    openSheet(last.name);
    viewer.scrollTop = last.offset;
    last.button.focus({preventScroll:true});
  };
  fit.onclick = () => zoom(false);
  viewer.oncancel = event => {
    if (!fit.hidden) {event.preventDefault();zoom(false)}
  };
  function dismiss() {
    if (!fit.hidden) zoom(false);
    viewer.close();
    returnTo.focus({preventScroll:true});
  }
  close.onclick = dismiss;
  viewer.onclick = event => {
    if(event.target !== viewer) return;
    const r = viewer.getBoundingClientRect();
    if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) dismiss();
  };
  many('[data-follow]').forEach(b => b.onclick = () => {
    dismiss();
    select(Number(b.dataset.follow));
  });
})();

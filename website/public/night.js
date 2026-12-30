// One audio element serves the opening and the sleeve. Scroll and focus never start sound.
export function mountNight(stopOthers) {
  const find = s => document.querySelector(s);
  const many = s => Array.from(document.querySelectorAll(s));
  const song = find('#night-song'), needle = find('#needle'), clock = find('#clock');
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
    find('.night-wave').style.setProperty('--progress',ratio*100+'%');
    many('#night-played stop').forEach(s => s.setAttribute('offset',String(ratio)));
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
    stopOthers();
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

  render();
  window.addEventListener('pagehide', () => song.pause());
  return {pause: () => song.pause(), render};
}

// Solid links describe a musician's next step. Monitoring and remote control
// accompany the session rather than passing a project or recording to Studio.
function mountJourney() {
  const section = document.querySelector('#journey');
  const board = section.querySelector('.leg');
  const rails = board.querySelector('.wires');
  const buttons = section.querySelector('.paths');
  const nodes = new Map([...board.querySelectorAll('a[data-app]')].map(a => [a.dataset.app, a]));
  const edges = [
    ['Sketch','Studio','write'], ['Play','Studio','write'],
    ['Audio','Studio','record'], ['Remote','Studio','record'],
    ['Studio','Tempo','band'], ['Tempo','Sessions','band'], ['Sessions','Set','band'],
    ['Studio','Review','share'], ['Studio','Reel','share']
  ].map(([from,to,scene]) => {
    const path = document.createElementNS(rails.namespaceURI, 'path');
    path.dataset.edge = from+'-'+to;
    path.dataset.scene = scene;
    rails.append(path);
    return {from,to,scene,path};
  });
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function clearGlints() {
    rails.querySelectorAll('.glint').forEach(path => path.remove());
  }
  function trace(mode) {
    clearGlints();
    if (calm.matches || mode === 'all') return;
    let delay = 0;
    for (const {scene, path} of edges) {
      if (scene !== mode) continue;
      const light = document.createElementNS(rails.namespaceURI, 'path');
      light.setAttribute('d', path.getAttribute('d'));
      light.setAttribute('pathLength', '1');
      light.setAttribute('class', mode === 'record' ? 'glint control' : 'glint');
      light.style.animationDelay = delay + 'ms';
      if (mode === 'band') delay += 170;
      light.onanimationend = light.onanimationcancel = () => light.remove();
      rails.append(light);
    }
  }
  calm.addEventListener('change', clearGlints);
  function highlight(name) {
    for (const {from,to,path} of edges) path.classList.toggle('near', name === from || name === to);
  }
  for (const [name,node] of nodes) {
    node.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') highlight(name); });
    node.addEventListener('pointerleave', () => highlight(document.activeElement?.dataset.app));
    node.addEventListener('focus', () => highlight(name));
    node.addEventListener('blur', () => highlight(null));
  }
  function draw() {
    clearGlints();
    const vertical = matchMedia('(max-width:700px)').matches;
    const base = board.getBoundingClientRect();
    const ports = new Map();
    for (const [name, node] of nodes) {
      const r = node.getBoundingClientRect();
      const y = node.offsetTop + node.querySelector('img').offsetHeight/2 - node.offsetHeight/2;
      const x = node.offsetLeft;
      const pad = name === 'Studio' ? 15 : 9;
      ports.set(name, {x,y, top: r.top-base.top-pad, bottom:r.bottom-base.top+8,
        left:x-node.querySelector('img').offsetWidth/2-pad, right:x+node.querySelector('img').offsetWidth/2+pad});
    }
    for (const {from,to,scene,path} of edges) {
      const a = ports.get(from), b = ports.get(to);
      let d;
      if (scene === 'record') {
        d = vertical
          ? (a.x < b.x ? 'M'+a.right+' '+a.y+' L'+b.left+' '+b.y : 'M'+a.left+' '+a.y+' L'+b.right+' '+b.y)
          : (a.y < b.y ? 'M'+a.x+' '+a.bottom+' V'+b.top : 'M'+a.x+' '+a.top+' V'+b.bottom);
      } else if (vertical && to === 'Studio') {
        // Start from the inner side of each tile. The labels below them can wrap.
        const side = from === 'Sketch' ? 1 : -1;
        const x = side === 1 ? a.right : a.left;
        const end = b.x - side * 13;
        const mid = (a.y + b.top) / 2;
        d = 'M'+x+' '+a.y+' C'+end+' '+a.y+' '+end+' '+mid+' '+end+' '+b.top;
      } else if (vertical) {
        // Keep the Reel branch in the open space between rehearsal and review.
        const start = to === 'Reel' ? ports.get('Review').bottom + 8 : a.bottom;
        const mid = (start+b.top)/2;
        const x = a.x + (to === 'Tempo' ? -12 : to === 'Review' ? 12 : 0);
        const end = b.x;
        d = `M${x} ${a.bottom} V${start} C${x} ${mid} ${end} ${mid} ${end} ${b.top}`;
      } else {
        const mid = (a.right+b.left)/2;
        const y1 = a.y + (to === 'Tempo' ? -18 : to === 'Reel' ? 18 : 0);
        const y2 = b.y + (to==='Studio' ? Math.sign(a.y-b.y)*12 : 0);
        d = `M${a.right} ${y1} C${mid} ${y1} ${mid} ${y2} ${b.left} ${y2}`;
      }
      path.setAttribute('d', d);
    }
  }
  function choose(mode) {
    trace(mode);
    const lit = new Set();
    for (const {from,to,scene,path} of edges) {
      const active = mode === 'all' || mode === scene;
      if (active) { lit.add(from); lit.add(to); }
      path.classList.toggle('dim', !active);
      path.classList.toggle('traced', active && mode !== 'all');
    }
    for (const [name,node] of nodes) node.classList.toggle('dim', !lit.has(name));
    for (const label of section.querySelectorAll('[data-explain]')) label.hidden = label.dataset.explain !== mode;
    for (const button of buttons.children) button.setAttribute('aria-pressed',String(button.dataset.path===mode));
  }
  for (const button of buttons.children) button.onclick = () => choose(button.dataset.path);
  buttons.hidden = false;
  const resize = new ResizeObserver(draw);
  resize.observe(board);
  for (const node of nodes.values()) resize.observe(node);
  draw();
}
mountJourney();

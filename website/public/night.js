// Reading a different passage never seeks the recording.
function mountJournal() {
  const strip = document.querySelector('#story .moments');
  const buttons = [...strip.querySelectorAll('[data-moment]')];
  const pages = buttons.map(b => document.getElementById(b.getAttribute('aria-controls')));
  function select(index) {
    buttons.forEach((button, i) => {
      button.setAttribute('aria-pressed', String(index === i));
      pages[i].hidden = index !== i;
    });
  }
  function followLink() {
    const index = pages.findIndex(page => '#' + page.id === location.hash);
    if (index >= 0) {
      select(index);
      pages[index].scrollIntoView({block:'nearest', behavior:'instant'});
    }
  }
  buttons.forEach((button, i) => button.addEventListener('click', () => {
    if (pages.some(page => '#' + page.id === location.hash)) {
      history.replaceState(history.state, '', '#'+pages[i].id);
    }
    select(i);
  }));
  strip.hidden = false;
  select(0);
  followLink();
  window.addEventListener('hashchange', followLink);
}

// One audio element serves the opening and the sleeve. Scroll and focus never start sound.
export function mountNight(stopOthers) {
  mountJournal();
  const find = s => document.querySelector(s);
  const many = s => Array.from(document.querySelectorAll(s));
  const song = find('#night-song'), needle = find('#needle'), clock = find('#clock');
  const controls = many('[data-toggle]'), error = find('#audio-error');
  const t = (a,b) => document.documentElement.lang.startsWith('zh') ? a : b;
  const format = s => '0:'+String(Math.floor(s)).padStart(2,'0');
  const glow = find('.film');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const vinyl = find('.platter .disc');
  let frame, seeking = false;

  // The sleeve and the opening share one transport. Coast to a stop without
  // reversing the record or changing the audio clock.
  let brake;
  function turntable() {
    cancelAnimationFrame(brake);
    const spin = vinyl.getAnimations().find(a => a.animationName === 'night-lp');
    if (!spin || reduced.matches) return;
    if (!song.paused) {
      spin.updatePlaybackRate(1);
      spin.play();
    } else if (spin.playState === 'running') {
      const start = performance.now(), rate = spin.playbackRate;
      const slow = now => {
        const remaining = Math.max(0, 1 - (now - start) / 540);
        if (!remaining || document.hidden) return spin.pause();
        spin.updatePlaybackRate(rate * remaining * remaining);
        brake = requestAnimationFrame(slow);
      };
      brake = requestAnimationFrame(slow);
    }
  }
  song.addEventListener('playing', turntable);
  song.addEventListener('pause', turntable);
  reduced.addEventListener('change', turntable);

  function draw() {
    const position = song.currentTime;
    const ratio = Math.min(1,position/(song.duration || 48));
    if (!reduced.matches) glow.style.setProperty('--drift', (ratio-.5)*36+'%');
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
  function svg(parent, type, cls) {
    const item = document.createElementNS(rails.namespaceURI, type);
    item.setAttribute('class', cls);
    parent.append(item);
    return item;
  }
  const edges = [
    ['Sketch','Studio','write'], ['Play','Studio','write'],
    ['Audio','Studio','record'], ['Remote','Studio','record'],
    ['Studio','Tempo','band'], ['Tempo','Sessions','band'], ['Sessions','Set','band'],
    ['Studio','Review','share'], ['Studio','Reel','share']
  ].map(([from,to,scene]) => {
    const wire = svg(rails, 'g', 'wire');
    wire.dataset.scene = scene;
    const threads = scene !== 'record' && svg(wire, 'path', 'threads');
    const aura = scene !== 'record' && svg(wire, 'path', 'aura');
    const path = svg(wire, 'path', 'core');
    path.dataset.edge = from+'-'+to;
    const input = svg(wire, 'circle', 'socket');
    const output = svg(wire, 'circle', 'tip');
    return {from,to,scene,wire,threads,aura,path,input,output};
  });

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function clearGlints() {
    rails.querySelectorAll('.glint').forEach(path => path.remove());
  }
  function trace(mode) {
    clearGlints();
    if (calm.matches || mode === 'all') return;
    let delay = 0;
    for (const {scene, wire, path} of edges) {
      if (scene !== mode) continue;
      const length = path.getTotalLength();
      const duration = Math.min(600, 240 + length * 1.1);
      const light = svg(wire, 'path', mode === 'record' ? 'glint control' : 'glint');
      light.setAttribute('d', path.getAttribute('d'));
      light.setAttribute('pathLength', '1');
      light.style.animationDuration = duration + 'ms';
      light.style.animationDelay = delay + 'ms';
      if (mode === 'band') delay += duration * .84;
      light.onanimationend = light.onanimationcancel = () => light.remove();
    }
  }
  calm.addEventListener('change', clearGlints);
  let adjacent;
  function highlight(name) {
    if (adjacent === name) return;
    adjacent = name;
    for (const {from,to,wire} of edges) wire.classList.toggle('near', name === from || name === to);
  }
  for (const [name,node] of nodes) {
    // Scrolling a focused link into view can send pointerenter to a different
    // tile under a stationary cursor. Only real pointer movement takes over.
    node.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') highlight(name); });
    node.addEventListener('pointerleave', () => highlight(document.activeElement?.dataset.app));
    node.addEventListener('focus', () => highlight(name));
    node.addEventListener('blur', () => highlight(null));
  }
  // A short label or a translated second line must not move the icon's centre.
  function draw() {
    clearGlints();
    const mobile = matchMedia('(max-width:700px)').matches;
    const base = board.getBoundingClientRect();
    const ports = new Map();
    for (const [name, node] of nodes) {
      const r = node.getBoundingClientRect();
      const half = parseFloat(getComputedStyle(node.querySelector('img')).width) / 2;
      const x = r.left - base.left + r.width / 2;
      const y = r.top - base.top + half;
      const gap = name === 'Studio' ? (mobile ? 15 : 19) : (mobile ? 9 : 12);
      ports.set(name, {x, y, left:x-half-gap, right:x+half+gap,
        top:y-half-gap, bottom:r.bottom-base.top + (mobile ? 7 : 9)});
    }
    for (const edge of edges) {
      const {from, to, scene} = edge;
      const a = ports.get(from), b = ports.get(to);
      if (scene === 'record') {
        if (mobile) {
          connect(edge, [a.x < b.x ? a.right : a.left, a.y], [a.x < b.x ? b.left : b.right, a.y]);
        } else {
          connect(edge, [a.x, a.y < b.y ? a.bottom : a.top], [a.x, a.y < b.y ? b.top : b.bottom]);
        }
      } else if (!mobile) {
        const start = a.y + (to === 'Tempo' ? -21 : to === 'Reel' ? 21 : 0);
        const end = to === 'Studio' ? b.y + Math.sign(a.y-b.y) * 15 : b.y;
        const reach = (b.left - a.right) * .46;
        connect(edge, [a.right,start], [b.left,end], [a.right+reach,start], [b.left-reach,end]);
      } else if (to === 'Studio') {
        const left = a.x < b.x;
        const x = left ? a.right : a.left;
        const end = b.x + (left ? -12 : 12);
        connect(edge, [x,a.y], [end,b.top], [x + (end-x)*.78,a.y], [end,b.top - (b.top-a.y)*.62]);
      } else {
        // A longer first handle keeps Reel clear of Review without a straight
        // stem or a visible joint halfway along the curve.
        const x = a.x + (to === 'Tempo' ? -14 : to === 'Review' ? 14 : 0);
        const height = b.top - a.bottom;
        const outgoing = to === 'Reel' ? .89 : .46;
        const incoming = to === 'Reel' ? .34 : .46;
        connect(edge, [x,a.bottom], [b.x,b.top],
          [x,a.bottom+height*outgoing], [b.x,b.top-height*incoming]);
      }
    }
  }

  function port(dot, [x,y], r) {
    dot.setAttribute('cx', x);
    dot.setAttribute('cy', y);
    dot.setAttribute('r', r);
  }

  function connect(edge, start, end, c1, c2) {
    const {path, threads, aura, input, output, scene} = edge;
    const dx = end[0] - start[0], dy = end[1] - start[1];
    const distance = Math.hypot(dx,dy);
    const radius = distance < 100 ? 2.15 : 2.75;
    port(input, start, radius);
    port(output, end, radius + .6);
    if (scene === 'record') {
      const spacing = Math.max(2, distance / Math.max(2, Math.round(distance / 6)));
      path.setAttribute('d', 'M'+start+'L'+end);
      path.setAttribute('stroke-dasharray', '1.4 ' + (spacing - 1.4));
      return;
    }
    // A single stroke for short hops. On longer arcs, fan the control points
    // out across the path normal so all five lines share the same two ports.
    const spacing = Math.min(5.5, Math.max(0, (distance - 60) / 34)) / Math.max(1, distance);
    function curve(n) {
      const x = -dy * spacing * n, y = dx * spacing * n;
      return 'C'+[c1[0]+x,c1[1]+y]+' '+[c2[0]+x,c2[1]+y]+' '+end;
    }
    const d = 'M'+start + curve(0);
    path.setAttribute('d', d);
    aura.setAttribute('d', d);
    const straight = Math.abs(dx) < 1 || Math.abs(dy) < 1;
    const offsets = straight || distance < 100 ? [] : distance < 175 ? [-1.5,1.5] : [-2,-1,1,2];
    threads.setAttribute('d', offsets.map(n => 'M'+start+curve(n)).join(' '));
  }

  function choose(mode) {
    trace(mode);
    const lit = new Set();
    for (const {from,to,scene,wire} of edges) {
      const active = mode === 'all' || mode === scene;
      if (active) { lit.add(from); lit.add(to); }
      wire.classList.toggle('dim', !active);
      wire.classList.toggle('traced', active && mode !== 'all');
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

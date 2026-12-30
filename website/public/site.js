import {installDownloads} from './downloads.js?v=2';

installDownloads();
function revealSection() {
  const target = document.getElementById(location.hash.slice(1));
  const details = target?.closest('details.more');
  if (details && !details.open) {
    details.open = true;
    target.scrollIntoView({block:'start', behavior:'instant'});
  }
}
window.addEventListener('hashchange',revealSection);
document.addEventListener('click',event=>{
  const a=event.target.closest('a[href^="#"]');
  if (a && a.hash===location.hash) revealSection();
});
revealSection();

const canvas = document.querySelector('#live-score');
if (canvas) {
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    attachScore(canvas).catch(error => {
      canvas.closest('.live').hidden = true;
      console.error(error);
    });
  }, {rootMargin:'450px'});
  observer.observe(canvas);
}

async function attachScore(canvas) {
  const [{packed},{clockFor,beatAtFrame},{drawScore}] = await Promise.all([
    import('./studio/canon-data.js'),import('./studio/engine/tempo.js'),import('./score-view.js?v=2')
  ]);
  // Offsets are seconds in the complete arrangements (docs/Canon-Sessions.md).
  const parts = {
    jiangyue: [65.33, [11,12,1], ['二胡','古筝','大提琴'], ['Erhu','Guzheng','Cello']],
    twin: [54.78, [11,12,1], ['吉他 I','吉他 II','大提琴'], ['Guitar I','Guitar II','Cello']],
    classical: [76.88, [0,1,2], ['小提琴 I','小提琴 II','小提琴 III'], ['Violin I','Violin II','Violin III']]
  };
  const motion = document.querySelector('#preview-motion');
  const modes = document.querySelectorAll('[data-mode]');
  const voices = document.querySelector('.voices');
  const song = document.querySelector('#song');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let key, rows, clock, offset, style='jump', raf=0, visible=false;
  let frozen=false, preview=!reduced.matches, elapsed=0, last=0;
  const playing = () => song && !song.paused && !song.ended;
  function labels() {
    const en = document.documentElement.lang.startsWith('en');
    const titles = parts[key][en ? 3 : 2];
    voices.replaceChildren(...titles.map(name => {
      const span = document.createElement('span');
      span.textContent = name;
      return span;
    }));
    canvas.setAttribute('aria-label',(en?'Live Score · ':'灵动乐谱 · ')+titles.join(' · '));
    motion.hidden = Boolean(playing());
    motion.textContent = preview ? (en?'Ⅱ  Pause preview':'Ⅱ  暂停预览') : (en?'▷  Silent preview':'▷  静音预览');
  }
  function reset() {
    const src = song?.getAttribute('src') || 'Classical.mp3';
    const match = src.match(/(Jiangyue|Twin|Classical)(-full)?\.mp3/i);
    if (!match) return;
    key = match[1].toLowerCase();
    const score = packed[key];
    clock = clockFor(score,1);
    offset = match[2] ? 0 : parts[key][0];
    rows = parts[key][1].map(i => [...score.tracks[i].notes].sort((a,b)=>a[1]-b[1]));
    last=elapsed=0; frozen=false;
    labels();
    update();
  }
  function frame(now) {
    raf = 0;
    const active = visible && !document.hidden;
    if (last && preview && active) elapsed += (now-last)/1000;
    last = active && preview ? now : 0;
    // Preview only animates the score. When listening, always sample the actual transport.
    const seconds = preview || frozen ? .4+elapsed%16 : (song?.currentTime || 0);
    const beat = beatAtFrame(clock,offset+seconds);
    drawScore(canvas,rows,beat,style,reduced.matches && !preview);
    if (active && (preview || (playing() && !reduced.matches))) raf=requestAnimationFrame(frame);
  }
  function update() {
    cancelAnimationFrame(raf);
    frame(performance.now());
  }
  function follow() {
    preview=false;
    frozen=false;
    labels();
    update();
  }
  motion.addEventListener('click',()=>{
    if (playing()) return;
    if (!preview && !frozen) elapsed=0;
    frozen=preview;
    preview=!preview;
    last=0;
    labels(); update();
  });
  for (const button of modes) button.addEventListener('click',()=>{
    style=button.dataset.mode;
    for (const item of modes) item.setAttribute('aria-pressed',String(item===button));
    update();
  });
  if (song) {
    if (playing() || song.currentTime) preview=false;
    for (const event of ['play','pause','seeking','ended']) song.addEventListener(event,follow);
    song.addEventListener('timeupdate',()=>{if (!preview && (reduced.matches || !playing())) update();});
    new MutationObserver(reset).observe(song,{attributes:true,attributeFilter:['src']});
  }
  reset();
  reduced.addEventListener('change',follow);
  document.addEventListener('visibilitychange',update);
  new MutationObserver(labels).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  new ResizeObserver(update).observe(canvas);
  new IntersectionObserver(entries=>{
    visible=entries.at(-1).isIntersecting;
    update();
  }).observe(canvas);
}

// Keep the public URL usable while the content deployment and the Worker
// routing deployment roll out independently. Only two fixed targets are allowed.
const zh = new URLSearchParams(location.search).get('lang') === 'zh';
const modes = new URLSearchParams(location.search);
const desk = ['stage','mix','fx'].find(key=>modes.get(key)==='1');
const canon = ['twin','jiangyue','classical'].find(name=>modes.get('canon')===name);
const query = '?lang=' + (zh ? 'zh' : 'en') + (desk ? '&'+desk+'=1' : '') + (canon ? '&canon='+canon : '');
const mirror = 'https://budlion.github.io/bunla-studio/';
const message = document.querySelector('#message');
const link = document.querySelector('#continue');
const download = document.querySelector('#save');
const fragment = location.hash;
history.replaceState(null, '', location.pathname + query);
if (zh) {
  document.documentElement.lang = 'zh-CN';
  message.textContent = '正在打开网页版编曲…';
  link.textContent = '进入网页版编曲';
  download.textContent = '保存二重奏 · JSON';
}
const target = new URL('./studio/' + query, location.href);
const official = location.hostname === 'bunla-studio.app';
link.href = target.href;
const scope = new URL('./studio/', location.href);

// Never move someone's work to another origin because a network probe was slow.
// Only a positive indication of an older hosting policy calls for the mirror.
async function needsMirror() {
  if (!official) return false;
  try {
    const r = await fetch(new URL('index.html', target), {method:'HEAD', cache:'no-store', signal:AbortSignal.timeout(1200)});
    const policy = r.headers.get('content-security-policy');
    return r.status === 404 || r.status === 410 || (r.ok && !!policy && !policy.includes("'wasm-unsafe-eval'"));
  } catch { return false; }
}

// Only the original cache-first editor needs outside help. Its successor
// starts its own update after opening, even if the cloud check takes minutes.
async function prepare() {
  const reg = await navigator.serviceWorker?.getRegistration(scope.href).catch(() => null);
  if (!reg?.active || reg.scope !== scope.href) return needsMirror();
  if (await caches.has('bunla-sessions:' + encodeURIComponent(scope.href))) return false;
  if (!reg.installing && !reg.waiting) await reg.update();
  const worker = reg.waiting || reg.installing;
  if (!worker) return false;
  message.textContent = zh ? '正在准备新版。你可以先进入当前版本。' :
    'Preparing an update. You can open your current version now.';
  return new Promise(resolve => {
    // Activation can be deferred until an old tab finishes its fetches.
    const check = () => {
      if (!['activated', 'redundant'].includes(worker.state)) return;
      clearInterval(retry);
      worker.removeEventListener('statechange', check);
      resolve(false);
    };
    const retry = setInterval(() => {
      if (reg.waiting?.state === 'installed') reg.waiting.postMessage('bunla:activate');
      check();
    }, 350);
    worker.addEventListener('statechange', check);
    check();
  });
}

async function enter() {
  // Only the two-bar exercise is transferred. The fragment is never sent to
  // the web server, and the editor validates it before offering a copy.
  let text;
  if (fragment.startsWith('#duet=') && fragment.length <= 16384) {
    try {
      text = decodeURIComponent(fragment.slice(6));
      const data = JSON.parse(text);
      if (data.version !== 3 || data.bars?.length !== 2 || data.parts?.length !== 2) text = undefined;
    } catch { text = undefined; }
  }
  // The same short deadline covers storage lookup, first-visit routing and
  // the one-time legacy handover, including explicit updates and Canon links.
  let proceed;
  const local = new Promise(resolve => {
    proceed = event => {
      event?.preventDefault();
      resolve(false);
    };
    setTimeout(proceed, 2800);
    link.addEventListener('click', proceed);
  });
  const fallback = await Promise.race([prepare().catch(() => false), local]);
  link.removeEventListener('click', proceed);
  if (fallback) {
    location.replace(mirror + (text ? 'studio.html' + query + fragment : 'studio/' + query));
    return;
  }
  if (text) {
    try { sessionStorage.setItem('bunla.web.handoff', text); }
    catch {
      message.textContent = zh ? '请先保存二重奏，再从工程菜单打开文件。' :
        'Save your duet, then choose Project → Open file in the editor.';
      download.href = URL.createObjectURL(new Blob([text], {type:'application/json'}));
      download.hidden = false;
      return;
    }
  }
  location.replace(target.href);
}
enter();

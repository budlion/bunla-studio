// Keep the public URL usable while the content deployment and the Worker
// routing deployment roll out independently. Only two fixed targets are allowed.
const zh = new URLSearchParams(location.search).get('lang') === 'zh';
const modes = new URLSearchParams(location.search);
const desk = ['stage','mix','fx'].find(key=>modes.get(key)==='1');
const query = '?lang=' + (zh ? 'zh' : 'en') + (desk ? '&'+desk+'=1' : '');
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
link.href = official ? mirror + 'studio/' + query : target.href;
async function supported() {
  try {
    const r = await fetch(new URL('index.html', target), {method:'HEAD', cache:'no-store', signal:AbortSignal.timeout(3800)});
    const csp = r.headers.get('content-security-policy');
    return r.ok && !!csp?.includes("'wasm-unsafe-eval'");
  } catch { return false; }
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
  if (official) {
    const path = text ? 'studio.html' + query + fragment : 'studio/' + query;
    link.href = mirror + path;
    if (!await supported()) {
      location.replace(link.href);
      return;
    }
    link.href = target.href;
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

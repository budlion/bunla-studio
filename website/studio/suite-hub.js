// SPDX-License-Identifier: Apache-2.0
import {icon, lang, t} from './ui.js';

// Only the shipped pages belong here. Never take a frame URL from a query,
// a project, an imported file or a message sent by another window.
const tools = [
  ['Studio', 'grid', 'Arrange', '编曲'],
  ['Play', 'piano', 'Instruments', '演奏', '../play/'],
  ['Audio', 'mixer', 'Mac only', '仅限 Mac'],
  ['Sketch', 'wave', 'Capture', '录音剪辑', './sketch.html'],
  ['Set', 'book', 'Handouts', '排练单', './set.html'],
  ['Sessions', 'metro', 'Practice', '分轨练习', './sessions.html'],
  ['Reel', 'reel', 'Video', '视频制作', './reel.html'],
  ['Remote', 'remote', 'Remote control', '录音遥控', './remote.html'],
  ['Review', 'review', 'Compare', '混音对比', './review.html'],
  ['Tempo', 'metro', 'Metronome training', '节拍训练', '../tempo/index.html']
].map(([name, glyph, en, zh, path]) => ({id:name.toLowerCase(), name, glyph, en, zh, path}));

function symbol(glyph) {
  const path = {
    reel:'M3 4h18v16H3zM3 9h18M5 9l3-5m4 5 3-5m4 5 2-4M10 12l5 2.5L10 17z',
    remote:'M9 3h6q3 0 3 3v12q0 3-3 3H9q-3 0-3-3V6q0-3 3-3M11 18h2M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    review:'M3 16v-4a9 9 0 0 1 18 0v4M3 12h4v8H5q-2 0-2-2zM21 12h-4v8h2q2 0 2-2z'
  }[glyph];
  return path ? `<svg width="26" height="26" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="${path}"/></svg>` : icon(glyph, 26);
}

export function suiteHub({workspace, canLeave, pause, mix, toast}) {
  let current = tools[0];
  const frames = new Map();
  const picker = document.createElement('dialog');
  picker.id = 'suite-grid';
  picker.setAttribute('aria-labelledby', 'suite-title');
  const toggle = document.createElement('button');
  toggle.id = 'suite-toggle';
  toggle.setAttribute('aria-haspopup', 'dialog');
  toggle.setAttribute('aria-controls', picker.id);
  toggle.setAttribute('aria-expanded', 'false');
  toggle.innerHTML = '<svg width="21" height="21" viewBox="0 0 21 21" aria-hidden="true" fill="currentColor">' +
    tools.slice(0,9).map((_,i) => `<rect x="${i%3*7+1}" y="${Math.floor(i/3)*7+1}" width="5" height="5" rx="1.5"/>`).join('') + '</svg>';

  // Keep the host and its frames outside the editor tree. A full language
  // redraw replaces the editor, but must never recreate a tool or its draft.
  const host = document.createElement('section');
  host.id = 'suite-host';
  host.hidden = true;
  host.setAttribute('aria-labelledby', 'suite-current');
  host.innerHTML = `<header><h1 id="suite-current" aria-live="polite"></h1><button id="suite-back"></button></header>
    <div id="suite-content">
      <div id="suite-message" hidden><h2></h2><p role="status"></p><button class="mint" hidden></button></div>
    </div>`;
  const bar = host.querySelector('header');
  const content = host.querySelector('#suite-content');
  const message = host.querySelector('#suite-message');
  const action = message.querySelector('button');
  const back = bar.querySelector('#suite-back');
  document.body.append(host, picker);

  function mount() {
    workspace.querySelector('.top').prepend(toggle);
    toggle.title = t('Switch workspace', '切换工作区');
    toggle.setAttribute('aria-label', toggle.title);
    back.innerHTML = icon('left') + t('Back to Studio', '返回 Studio');
  }

  toggle.onclick = () => {
    picker.innerHTML = `<header><h2 id="suite-title">${t('Workspaces', '工作区')}</h2>
      <button aria-label="${t('Close', '关闭')}">${icon('close')}</button></header>
      <div>${tools.map(tool => `<button data-workspace="${tool.id}"${tool === current ? ' aria-current="page"' : ''}>
        ${symbol(tool.glyph)}<strong>${tool.name}</strong><small>${t(tool.en, tool.zh)}</small>
        ${tool === current ? icon('check', 15) : ''}
      </button>`).join('')}</div>`;
    picker.querySelector('header button').onclick = () => picker.close();
    toggle.setAttribute('aria-expanded', 'true');
    picker.showModal();
    picker.querySelector('[aria-current]').focus();
  };
  picker.onclose = () => toggle.setAttribute('aria-expanded', String(picker.open));
  picker.onclick = event => {
    const button = event.target.closest('[data-workspace]');
    if (button) show(tools.find(tool => tool.id === button.dataset.workspace));
    else if (event.target === picker) {
      const box = picker.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) picker.close();
    }
  };
  picker.onkeydown = event => {
    const items = [...picker.querySelectorAll('[data-workspace]')];
    const index = items.indexOf(event.target);
    if (index < 0 || event.isComposing) return;
    const step = {ArrowRight:1, ArrowLeft:-1, ArrowDown:3, ArrowUp:-3, Home:-index, End:items.length-1-index}[event.key];
    if (step == null) return;
    event.preventDefault();
    items[(index + step + items.length) % items.length].focus();
  };
  back.onclick = () => show(tools[0]);

  // A child may request a temporary hold, never navigation or access to a project.
  window.addEventListener('message', event => {
    const frame = frames.get(current.id);
    if (!frame || event.origin !== location.origin || event.source !== frame.contentWindow ||
        event.data?.type !== 'bunla-suite-busy' || typeof event.data.busy !== 'boolean') return;
    frame.dataset.busy = String(event.data.busy);
  });

  function notice(text, label, click) {
    message.hidden = false;
    message.querySelector('h2').textContent = 'Bunla ' + current.name;
    message.querySelector('p').textContent = text;
    action.hidden = !label;
    action.textContent = label || '';
    action.onclick = click || null;
  }
  function signal(frame, active) {
    frame.contentWindow.postMessage({type:active ? 'bunla-suite-resume' : 'bunla-suite-pause'}, location.origin);
  }
  function load(tool) {
    const url = new URL(tool.path, location.href);
    url.searchParams.set('lang', lang);
    const frame = document.createElement('iframe');
    frames.set(tool.id, frame);
    frame.title = 'Bunla ' + tool.name;
    frame.dataset.suiteFrame = tool.id;
    frame.allow = ['sketch', 'remote'].includes(tool.id) ? "microphone 'self'" : "microphone 'none'";
    frame.inert = true;
    function unavailable() {
      clearTimeout(timeout);
      if (frames.get(tool.id) !== frame) return;
      frames.delete(tool.id);
      frame.remove();
      if (current === tool) notice(
        t('This workspace could not load. Your Studio project is still open.', '工作区加载失败。Studio 工程仍然打开。'),
        t('Try again', '重试'), () => load(tool));
    }
    const timeout = setTimeout(unavailable, 20000);
    frame.onerror = unavailable;
    frame.onload = () => {
      clearTimeout(timeout);
      // An iframe also fires load for a missing page or an offline error.
      const doc = frame.contentDocument;
      if (!doc || doc.location.pathname !== url.pathname ||
          !(tool.id === 'play' ? doc.querySelector('#instruments') :
            tool.id === 'tempo' ? doc.querySelector('#transport button') : frame.contentWindow.BunlaSuiteActivity)) {
        unavailable();
        return;
      }
      frame.inert = false;
      if (current === tool) message.hidden = true;
      signal(frame, current === tool);
    };
    frame.src = url.href;
    content.append(frame);
    loading();
  }
  function loading() {
    notice(t('Opening workspace…', '正在打开工作区…'));
  }
  function show(tool) {
    picker.close();
    if (!tool || tool === current) return;
    const old = frames.get(current.id);
    if (current.id === 'studio' && !canLeave()) return;
    if (old) {
      // Check the synchronous flag too, before a queued busy message arrives.
      if (old.dataset.busy === 'true' || old.contentDocument && old.contentWindow.BunlaSuiteActivity?.busy) {
        toast(t('Finish recording or processing before switching workspaces.', '请先完成录音或处理，再切换工作区。'));
        return;
      }
      signal(old, false);
      old.hidden = true;
    }
    if (current.id === 'studio') pause();
    document.getElementById('toast').hidden = true;
    current = tool;
    const studio = tool.id === 'studio';
    host.hidden = studio;
    workspace.hidden = !studio;
    (studio ? workspace.querySelector('.top') : bar).prepend(toggle);
    toggle.focus({preventScroll:true});
    if (studio) return;
    bar.querySelector('h1').textContent = tool.id === 'tempo' ? t(tool.en, tool.zh) : 'Bunla ' + tool.name;
    if (tool.id === 'audio') {
      notice(t('Bunla Audio mixes sound from Mac apps on macOS. Use the Studio mixer here to adjust tracks in this project.',
        'Bunla Audio 仅在 macOS 上支持应用间混音。在网页中，可用 Studio 混音台调整当前工程的音轨。'),
        t('Open Studio mixer', '打开 Studio 混音台'), () => { show(tools[0]); mix(); });
      return;
    }
    const frame = frames.get(tool.id);
    if (!frame) return load(tool);
    frame.hidden = false;
    if (frame.inert) return loading();
    message.hidden = true;
    signal(frame, true);
  }

  return {
    mount,
    ownsKeys: event => picker.open || !host.hidden ||
      (event.target === toggle && ['Enter', ' '].includes(event.key))
  };
}

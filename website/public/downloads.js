function compactDownloads(dialog) {
  const make = (tag, className = '') => Object.assign(dialog.ownerDocument.createElement(tag), { className });
  const title = dialog.querySelector(':scope > h2');
  const next = title?.nextElementSibling;
  const platform = next?.matches('p') ? next : null;
  const head = make('div', 'download-head');
  const list = make('div', 'download-list');
  // The close button stays a direct child, so the existing absolute positioning and selectors still apply.
  const rest = [...dialog.children].filter((el) => el !== title && el !== platform && !el.matches('button'));
  head.append(...[title, platform].filter(Boolean));
  list.append(...rest);
  dialog.append(head, list);

  for (const row of list.querySelectorAll('.download-row[data-product-id]')) {
    const primary = row.querySelector(':scope > a.install[href$=".dmg" i]');
    if (!primary) continue; // no DMG: links untouched and visible
    const links = [...row.querySelectorAll('a')].filter((a) => a !== primary && !a.closest('.trust'));
    if (links.length) {
      const more = make('details', 'download-more');
      const summary = make('summary');
      const box = make('div', 'download-more-links');
      box.append(...links); // document order: release notes, checksums, PKG, ZIP; nodes are moved, not cloned
      more.append(summary, box);
      row.querySelectorAll('.formats').forEach((f) => f.children.length || f.remove());
      row.append(more);
    }
    row.classList.add('is-compact');
  }
  return list;
}

// Use the same download list on every product page. Older #download links still open it.
export function installDownloads() {
  const entry = document.querySelector('a[href="#download"]');
  const panel = document.getElementById('download');
  if (!entry || !panel || typeof HTMLDialogElement === 'undefined') return;
  const dialog = document.createElement('dialog');
  dialog.id = panel.id;
  dialog.className = panel.className;
  dialog.setAttribute('aria-labelledby', 'download-title');
  dialog.append(...panel.childNodes);
  panel.replaceWith(dialog);
  const close = dialog.querySelector('button');
  const list = compactDownloads(dialog);
  let source = entry;
  close.hidden = false;
  close.addEventListener('click', () => dialog.close());
  function open(trigger = entry) {
    if (dialog.open) return;
    source = trigger;
    const english = document.documentElement.lang.startsWith('en');
    close.setAttribute('aria-label', english ? 'Close' : '关闭');
    for (const more of list.querySelectorAll('.download-more')) {
      more.open = false;
      const product = more.closest('.download-row').getAttribute('aria-label');
      const label = english ? 'More' : '更多';
      const summary = more.querySelector('summary');
      summary.textContent = label;
      summary.setAttribute('aria-label', label + ' · ' + product);
    }
    dialog.showModal();
    list.scrollTop = 0;
    const product = location.pathname.match(/^\/(?:products\/)?([a-z]+)\.html$/)?.[1];
    const row = [...dialog.querySelectorAll('[data-product-id]')].find(el => el.dataset.productId === product);
    if (row) {
      row.scrollIntoView({block:'nearest'});
      row.querySelector('a[href$=".dmg"]')?.focus({preventScroll:true});
    }
  }
  for (const trigger of [entry, ...document.querySelectorAll('button[data-download]')]) {
    trigger.hidden = false;
    trigger.addEventListener('click', event => {
      if (trigger === entry && (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)) return;
      event.preventDefault();
      open(trigger);
    });
  }
  dialog.addEventListener('click', event => {
    const r = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right ||
        event.clientY < r.top || event.clientY > r.bottom)) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (location.hash === '#download') history.replaceState(history.state,'',location.pathname+location.search);
    source.focus({preventScroll:true});
  });
  function restore() {
    if (location.hash === '#download') open();
    else if (dialog.open) dialog.close();
  }
  window.addEventListener('hashchange', restore);
  restore();
}

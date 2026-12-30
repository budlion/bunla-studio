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
  close.hidden = false;
  close.addEventListener('click', () => dialog.close());
  function open() {
    if (dialog.open) return;
    close.setAttribute('aria-label',document.documentElement.lang.startsWith('en') ? 'Close' : '关闭');
    dialog.showModal();
    dialog.scrollTop = 0;
    const product = location.pathname.match(/^\/(?:products\/)?([a-z]+)\.html$/)?.[1];
    const row = [...dialog.querySelectorAll('[data-product-id]')].find(el => el.dataset.productId === product);
    if (row) {
      row.scrollIntoView({block:'nearest'});
      row.querySelector('a[href$=".dmg"]')?.focus({preventScroll:true});
    }
  }
  entry.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    open();
  });
  dialog.addEventListener('click', event => {
    const r = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right ||
        event.clientY < r.top || event.clientY > r.bottom)) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (location.hash === '#download') history.replaceState(history.state,'',location.pathname+location.search);
    entry.focus({preventScroll:true});
  });
  function restore() {
    if (location.hash === '#download') open();
    else if (dialog.open) dialog.close();
  }
  window.addEventListener('hashchange', restore);
  restore();
}

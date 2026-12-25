// One native dialog for the three landing pages. Older #download links still open it.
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

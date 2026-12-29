// Reuse room.js translation and navigation. Selection is local to this section.
(() => {
  const section = document.getElementById('suite');
  if (!section) return;
  const get = selector => section.querySelector(selector);
  const choices = [...section.querySelectorAll('[data-companion]')];
  const shot = get('#suite-img');
  const title = get('#suite-name');
  const dialog = get('#suite-view');
  const area = get('#suite-pan');
  const image = get('#suite-pan img');
  const original = get('#suite-size');
  const open = get('#suite-expand');

  function missing(failed) {
    shot.hidden = failed;
    get('[data-missing]').hidden = !failed;
    get('.suite-expand-icon').hidden = failed;
    open.setAttribute('aria-labelledby', (failed ? 'suite-retry' : 'suite-zoom') + ' suite-name');
  }
  shot.onerror = () => missing(true);
  shot.onload = () => missing(false);
  if (shot.complete && !shot.naturalWidth) missing(true);

  function choose(button) {
    const product = button.dataset.companion;
    choices.forEach(item => {
      item.setAttribute('aria-pressed', String(button === item));
      get('#suite-' + item.dataset.companion).hidden = button !== item;
    });
    title.textContent = 'Bunla ' + product;
    missing(false);
    shot.alt = title.textContent;
    shot.src = button.dataset.src;
    shot.loading = 'eager';
  }
  choices.forEach((button, i) => {
    button.onclick = () => choose(button);
    button.onkeydown = event => {
      const step = window.matchMedia('(max-width:980px)').matches ? 3 : 1;
      const target = {Home:0, End:choices.length-1, ArrowRight:i+1, ArrowLeft:i-1,
        ArrowUp:i-step, ArrowDown:i+step}[event.key];
      if (target === undefined) return;
      event.preventDefault();
      const next = choices[(target + choices.length) % choices.length];
      choose(next);
      next.focus();
    };
  });

  function zoom(active, x=.5, y=.5) {
    area.classList.toggle('actual', active);
    original.setAttribute('aria-pressed', String(active));
    original.firstElementChild.hidden = active;
    original.lastElementChild.hidden = !active;
    area.scrollLeft = active ? image.clientWidth*x - area.clientWidth/2 : 0;
    area.scrollTop = active ? image.clientHeight*y - area.clientHeight/2 : 0;
  }
  original.onclick = () => zoom(!area.classList.contains('actual'));
  image.onclick = event => {
    const r = image.getBoundingClientRect();
    zoom(!area.classList.contains('actual'), (event.clientX-r.left)/r.width, (event.clientY-r.top)/r.height);
  };
  open.onclick = () => {
    if (shot.hidden) {
      choose(get('[data-companion][aria-pressed="true"]'));
      return;
    }
    if (!shot.complete || !shot.naturalWidth) return;
    image.src = shot.src;
    image.alt = shot.alt;
    get('#suite-caption').textContent = title.textContent;
    zoom(false);
    dialog.showModal();
  };
  get('#suite-close').onclick = () => dialog.close();
  dialog.onclose = () => open.focus({preventScroll:true});
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) dialog.close();
  };
})();

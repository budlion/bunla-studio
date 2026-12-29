// Switch between chapters without navigating away or changing the live score.
;(() => {
  const find = s => document.querySelector(s);
  const many = s => Array.from(document.querySelectorAll(s));
  const viewer = find('#suite-view');
  const fit = find('#fit');
  const close = find('#dismiss');
  const stages = many('[data-stage]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const back = find('#previous');
  let returnTo, active;
  const trail = [];

  // A column has one preview area for three products. Tapping always opens the
  // chosen app, so touch devices never need a first tap to simulate hover.
  many('.ensemble').forEach(group => {
    const picture = group.querySelector('.hero-shot');
    const original = picture.dataset.detail;
    const frame = picture.querySelector('img');
    const display = name => {
      if(picture.dataset.detail === name) return;
      const source = find('[data-sheet="'+name+'"] .screen');
      frame.src = source.src;
      frame.alt = source.alt;
      picture.dataset.detail = name;
      picture.classList.toggle('other',name !== original);
      group.querySelectorAll('[data-app]').forEach(b => {
        b.classList.toggle('shown', name !== original && name === b.dataset.app);
      });
    };
    let pending;
    group.querySelectorAll('[data-app]').forEach(b => {
      b.onpointerenter = e => {
        if (e.pointerType === 'mouse') pending = setTimeout(() => display(b.dataset.app), 105);
      };
      b.onpointerleave = () => clearTimeout(pending);
      b.onfocus = () => { if(b.matches(':focus-visible')) display(b.dataset.app) };
    });
    group.onpointerleave = () => {
      clearTimeout(pending);
      const focused = group.querySelector('[data-app]:focus-visible');
      display(focused ? focused.dataset.app : original);
    };
    group.onfocusout = e => { if(!group.contains(e.relatedTarget)) display(original) };
    const action = group.querySelector('a');
    action.onfocus = action.onpointerenter = () => display(original);
  });

  function select(index, follow) {
    stages.forEach((b,i) => {
      b.setAttribute('aria-pressed', String(i === index));
      find('#scene-'+i).hidden = i !== index;
    });
    if (follow) {
      stages[index].focus({preventScroll:true});
      find('#story').scrollIntoView({behavior:reduce.matches?'instant':'smooth',block:'start'});
    }
  }
  stages.forEach((b,i) => {
    b.onclick = () => select(i,false);
    b.onkeydown = event => {
      const n = stages.length;
      const destination = {ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,Home:0,End:n-1}[event.key];
      if (destination === undefined) return;
      event.preventDefault();
      select(destination,false);
      stages[destination].focus();
    };
  });
  many('[data-go]').forEach(b => b.onclick = () => select(Number(b.dataset.go),true));

  function zoom(on) {
    back.hidden = on || !trail.length;
    viewer.classList.toggle('expanded',on);
    fit.hidden = !on;
    const frame = active.querySelector('.full-size');
    frame.setAttribute('aria-pressed',String(on));
    frame.scrollTo(0,0);
    (on ? fit : frame).focus({preventScroll:true});
  }
  function show(b) {
    trail.length = 0;
    returnTo = b;
    const name = b.dataset.app || b.dataset.detail;
    openSheet(name);
  }
  function openSheet(name) {
    back.hidden = !trail.length;
    active = find('[data-sheet="'+name+'"]');
    many('[data-sheet]').forEach(sheet => sheet.hidden = sheet !== active);
    viewer.setAttribute('aria-labelledby','name-'+name);
    if(!viewer.open) viewer.showModal();
    viewer.scrollTop = 0;
    close.focus({preventScroll:true});
  }
  many('[data-app],[data-detail]').forEach(b => b.onclick = () => show(b));
  many('.full-size').forEach(b => b.onclick = () => zoom(!viewer.classList.contains('expanded')));
  many('[data-partner]').forEach(b => b.onclick = () => {
    trail.push({name:active.dataset.sheet,offset:viewer.scrollTop,button:b});
    openSheet(b.dataset.partner);
  });
  back.onclick = () => {
    const last = trail.pop();
    if(!last) return;
    openSheet(last.name);
    viewer.scrollTop = last.offset;
    last.button.focus({preventScroll:true});
  };
  fit.onclick = () => zoom(false);
  viewer.oncancel = event => {
    if (!fit.hidden) {event.preventDefault();zoom(false)}
  };
  function dismiss() {
    if (!fit.hidden) zoom(false);
    viewer.close();
    returnTo.focus({preventScroll:true});
  }
  close.onclick = dismiss;
  viewer.onclick = event => {
    if(event.target !== viewer) return;
    const r = viewer.getBoundingClientRect();
    if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) dismiss();
  };
  many('[data-follow]').forEach(b => b.onclick = () => {
    dismiss();
    select(Number(b.dataset.follow),true);
  });
})();

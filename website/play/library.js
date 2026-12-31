// SPDX-License-Identifier: Apache-2.0
;(() => {
  'use strict'
  const $ = (id) => document.getElementById(id)
  const opener = $('libraryOpen'), dialog = $('library'), search = $('voiceSearch')
  const families = $('voiceFamilies'), list = $('voiceList'), api = window.BunlaPlay
  const voices = Object.entries(window.PlayVoices)
  const labels = {
    all: ['All', '全部'], favorites: ['★ Favorites', '★ 收藏'],
    keys: ['Keys', '键盘'], guitars: ['Guitars & bass', '吉他与贝斯'], strings: ['Strings', '弦乐'],
    chinese: ['Chinese', '民乐'], percussion: ['Percussion', '打击乐'],
    woodwinds: ['Woodwinds', '木管'], brass: ['Brass', '铜管'],
  }
  const surfaces = {
    keyboard: ['Keyboard', '键盘演奏'], guitar: ['Fretboard', '吉他指板'],
    guzheng: ['Strings', '古筝琴弦'], drums: ['Drum kit', '架子鼓'],
  }
  const text = (en, zh) => document.documentElement.lang.startsWith('zh') ? zh : en
  const name = (voice) => text(voice.en, voice.zh)
  const storage = 'bunla.play.favorites'
  const favorites = new Set()
  try {
    const ids = JSON.parse(localStorage.getItem(storage))
    if (Array.isArray(ids)) for (const id of ids)
      if (Object.hasOwn(window.PlayVoices, id)) favorites.add(id)
  } catch {}
  const touch = window.bunlaPlatform === 'ipad' || window.bunlaPlatform === 'iphone' ||
    (!window.bunlaPlatform && matchMedia('(pointer: coarse)').matches)
  const shortcut = window.bunlaPlatform === 'mac' ? ' · ⌘K' : ''
  let family = 'all'
  function label() {
    const current = name(window.PlayVoices[api.instrument])
    const title = text('Instruments', '乐器库')
    $('libraryVoice').textContent = Object.hasOwn(surfaces, api.instrument) ? title : current
    opener.title = title + ' · ' + current + shortcut
    opener.setAttribute('aria-label', opener.title)
  }
  function button(title, attr, value) {
    const b = document.createElement('button')
    b.dataset[attr] = value
    b.textContent = title
    return b
  }
  function render() {
    const query = search.value.trim().toLowerCase()
    for (const b of families.children) b.setAttribute('aria-pressed', b.dataset.family === family)
    const filtered = voices.filter(([id, v]) => {
      if (family === 'favorites' ? !favorites.has(id) : family !== 'all' && v.family !== family)
        return false
      const haystack = [id, v.en, v.zh, ...labels[v.family], id === 'drums' ? '架子鼓' : ''].join(' ').toLowerCase()
      return query.split(/\s+/).every((word) => haystack.includes(word))
    })
    $('libraryCount').textContent = filtered.length + ' / ' + voices.length
    const rows = document.createDocumentFragment()
    if (!filtered.length) {
      const empty = document.createElement('p')
      empty.textContent = family === 'favorites' && !favorites.size
        ? text('Tap a star to save an instrument here.', '点乐器旁的星标，就能在这里找到它。')
        : text('No matches. Try another name or family.', '没有匹配的乐器，试试其他名称或分类。')
      rows.append(empty)
    }
    for (const [id, v] of filtered) {
      const row = document.createElement('div')
      row.className = 'voiceRow'
      const choose = button('', 'voice', id)
      choose.setAttribute('aria-pressed', id === api.instrument)
      const glyph = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      glyph.setAttribute('viewBox', '0 0 24 24')
      glyph.setAttribute('aria-hidden', 'true')
      const path = document.createElementNS(glyph.namespaceURI, 'path')
      path.setAttribute('d', v.path)
      glyph.append(path)
      row.dataset.section = v.family
      const desc = document.createElement('span'), sub = document.createElement('small')
      desc.textContent = name(v)
      sub.textContent = text(...labels[v.family]) + ' · ' + text(...surfaces[v.layout])
      desc.append(sub)
      choose.append(glyph, desc)
      const saved = favorites.has(id)
      const star = button(saved ? '★' : '☆', 'favorite', id)
      star.setAttribute('aria-pressed', saved)
      star.title = text('Favorite', '收藏') + ' · ' + name(v)
      star.setAttribute('aria-label', star.title)
      row.append(choose, star)
      rows.append(row)
    }
    list.replaceChildren(rows)
  }
  function refresh() {
    render()
    list.scrollTop = 0
  }
  function position() {
    // Leave the touch keyboard room without resizing the playing surface.
    const vv = window.visualViewport
    const available = vv?.height || innerHeight
    dialog.classList.toggle('compact-search', touch && available < 290)
    dialog.style.setProperty('--available', available + 'px')
    dialog.style.setProperty('--safe-bottom', Math.max(0, innerHeight - (vv?.height || innerHeight) - (vv?.offsetTop || 0)) + 'px')
    const {left, bottom} = opener.getBoundingClientRect()
    dialog.style.setProperty('--anchor-x', Math.max(12, left) + 'px')
    dialog.style.setProperty('--anchor-y', Math.max(12, bottom + 6) + 'px')
  }
  function open() {
    if (opener.disabled || document.querySelector('dialog[open]')) return
    family = 'all'
    search.value = ''
    search.placeholder = text('Search by English or Chinese name', '搜索乐器中文名或英文名')
    search.setAttribute('aria-label', search.placeholder)
    families.replaceChildren(...Object.entries(labels).map(([id, words]) =>
      button(text(...words), 'family', id)))
    refresh()
    position()
    document.dispatchEvent(new Event('bunla-library-open'))
    dialog.returnValue = ''
    dialog.showModal()
    opener.setAttribute('aria-expanded', 'true')
    families.scrollLeft = 0
    list.querySelector('[data-voice][aria-pressed=true]')?.scrollIntoView({block: 'nearest'})
    if (!touch) search.focus({preventScroll: true})
  }
  function select(id) {
    dialog.close('selected')
    api.selectInstrument(id)
    // Space belongs to sustain once the performer has chosen a sound.
    document.querySelector('main').focus({preventScroll: true})
  }
  opener.onclick = open
  $('libraryClose').onclick = () => dialog.close()
  dialog.onclose = () => {
    if (dialog.open) return
    opener.setAttribute('aria-expanded', 'false')
    if (dialog.returnValue !== 'selected') opener.focus({preventScroll: true})
  }
  dialog.onclick = (e) => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close()
  }
  families.onclick = (e) => {
    if (!e.target.dataset.family) return
    family = e.target.dataset.family
    refresh()
    e.target.scrollIntoView({inline: 'nearest', block: 'nearest'})
  }
  search.oninput = refresh
  list.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.voice) return select(b.dataset.voice)
    const id = b.dataset.favorite
    if (favorites.has(id)) favorites.delete(id)
    else favorites.add(id)
    try { localStorage.setItem(storage, JSON.stringify([...favorites])) } catch {}
    const y = list.scrollTop
    render()
    list.scrollTop = y
    const next = list.querySelector('[data-favorite="' + id + '"]') || families.querySelector('[aria-pressed=true]')
    next.focus({preventScroll: true})
  }
  dialog.onkeydown = (e) => {
    if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Escape') {
      e.preventDefault()
      dialog.close()
      return
    }
    if (e.target !== search && !e.target.dataset.voice) return
    const buttons = [...list.querySelectorAll('[data-voice]')]
    if (e.key === 'Enter' && e.target === search && buttons.length) {
      e.preventDefault()
      return select(buttons[0].dataset.voice)
    }
    const i = buttons.indexOf(e.target)
    const stride = buttons.length > 1 && buttons[0].getBoundingClientRect().top ===
      buttons[1].getBoundingClientRect().top ? 2 : 1
    const move = {ArrowDown: stride, ArrowUp: -stride, ArrowLeft: -1, ArrowRight: 1}[e.key]
    if (!move || (i < 0 && ['ArrowLeft', 'ArrowRight'].includes(e.key))) return
    e.preventDefault()
    const next = i < 0 ? (move > 0 ? 0 : buttons.length - 1) : i + move
    if (next < 0) search.focus()
    else buttons[next]?.focus()
  }
  addEventListener('keydown', (e) => {
    if (!e.isComposing && e.metaKey && !e.altKey && !e.ctrlKey && e.code === 'KeyK' &&
        window.bunlaPlatform === 'mac') {
      e.preventDefault()
      open()
    }
  })
  const reposition = () => { if (dialog.open) position() }
  addEventListener('resize', reposition)
  window.visualViewport?.addEventListener('resize', reposition)
  window.visualViewport?.addEventListener('scroll', reposition)
  document.addEventListener('bunla-instrument', label)
  new MutationObserver(label).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']})
  label()

  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  // Compact layouts hide the meter. Keep note animations on the visible toolbar.
  const live = $('miniBar')
  let last = -Infinity, sequence = 0
  document.addEventListener('bunla-note', ({detail}) => {
    const now = performance.now()
    if (!detail.velocity || motion.matches || now - last < 130 || document.hidden) return
    last = now
    const glyphs = live.querySelectorAll('.note-glyph')
    if (glyphs.length >= 4) glyphs[0].remove()
    const glyph = document.createElement('span')
    glyph.className = 'note-glyph'
    glyph.setAttribute('aria-hidden', 'true')
    glyph.textContent = ++sequence % 2 ? '♪' : '♫'
    glyph.style.setProperty('--dx', sequence % 2 ? '12px' : '-7px')
    glyph.onanimationend = glyph.onanimationcancel = () => glyph.remove()
    live.append(glyph)
  })
})()

'use strict'
globalThis.TempoUI = (() => {
  const { meters, subs, sounds, order, isCompound, groups } = TempoModel
  function groupPicker(s) {
    if (!groups[s.m]) return ''
    return (
      '<div class="groupPicker mid gap"><small>分组</small>' +
      groups[s.m]
        .map((t, i) => btn(t, 'pill ' + (t === s.pattern ? 'keybg mint' : 'muted'), 0, 'pattern' + i))
        .join('') +
      '</div>'
    )
  }
  const Q = (s) => document.querySelector(s),
    seq = (n) => Array.from({ length: n }, (_, i) => i),
    modes = ['Classic', 'Quartz', 'Pocket', 'Fader', 'Chrono', 'Bunny']
  const icons = {
    x: 'M6 6l12 12M18 6 6 18',
    tick: 'M4 12l5 5L20 6',
    plus: 'M5 12h14M12 5v14',
    minus: 'M5 12h14',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    down: 'M6 9l6 6 6-6',
    clock: 'M3.5 10a9 9 0 1 1 .7 6M3 5v5h5M12 7v5l3 2',
    sliders:
      'M3 5h10m4 0h4M3 12h4m4 0h10M3 19h11m4 0h3M17 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0M11 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0M18 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
    play: 'M7 4.8q0-1.6 1.6-.7l11 7q1.5 1 0 1.9l-11 7q-1.6.9-1.6-.7Z',
    stop: 'M6 5h12q1 0 1 1v12q0 1-1 1H6q-1 0-1-1V6q0-1 1-1Z',
    sound: 'M10 5l-5 4H2v6h3l5 4zM14 9q3 3 0 6M17 6q6 6 0 12',
    lock: 'M6 10h12q1 0 1 1v9H5v-9q0-1 1-1M8 10V7a4 4 0 0 1 8 0v3M12 14v2',
    back: 'M10 5L3 12l7 7M3 12h18',
    met: 'M8 3h6l5 18H4zM11 16l8-13M14 6l5 3M4 17h14',
    trash: 'M4 6h16M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
    calendar: 'M4 5h16v15H4zM4 10h16M8 3v4m8-4v4',
    undo: 'M4 4v6h6M5 9q9-9 15 1 3 9-8 10H9',
    wave: 'M3 10v4m4-9v14m5-17v20m5-16v12m4-9v6',
    del: 'M2 12l6-8h14v16H8zm9-3 6 6m-6 0 6-6',
    info: 'M12 8v.2M12 11v5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    medal: 'M8 14l-2 7 6-2 6 2-2-7M19 9a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  }
  function I(k, w = 21) {
    return `<svg width="${w}" height="${w}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" fill="${['play', 'stop'].includes(k) ? 'currentColor' : 'none'}"><path d="${icons[k]}"/></svg>`
  }
  function notes(count, dot = false) {
    let gap = count == 4 ? 10 : 13,
      x = 22 - ((count - 1) * gap) / 2
    return `<svg width="47" height="34" viewBox="0 0 48 38" fill="currentColor">${seq(count)
      .map(
        (i) =>
          `<g transform="translate(${x + i * gap} ${count == 1 ? 0 : -(i * 2)})"><ellipse cx="0" cy="29" rx="5.2" ry="3.8" transform="rotate(-22 0 29)"/><rect x="3.2" y="${count === 3 ? 13 : 8}" width="1.8" height="${count === 3 ? 16 : 21}"/></g>`,
      )
      .join(
        '',
      )}${count > 1 ? `<path transform="translate(${x + 3.2} ${count == 3 ? 13 : 8})" d="M0 0l${(count - 1) * gap + 1.8} -${(count - 1) * 2}v4L0 4Z${count == 4 ? ' M0 7l31.8 -6v4L0 11Z' : ''}"/>` : ''}${count == 3 ? '<text x="25" y="8.5" font-size="10" font-weight="700" text-anchor="middle">3</text>' : ''}${dot ? '<circle cx="31" cy="28" r="2"/>' : ''}</svg>`
  }
  function obj(k) {
    return `<svg width="64" height="49" class="obj" viewBox="0 0 80 60"><defs>${[
      '#ffdd99 #bf6e34 #fac076 #d68743',
      '#c37338 #914421 #622915',
      '#ffe4b2 #a76833 #632711',
      '#e9e7ff #776e9a #41365a #aaa5bc',
      '#796d96 #221e3b #161329 #655c86',
      '#84799b #393155 #19162e',
    ]
      .map(
        (l, i) =>
          `<linearGradient id="c${i}" x1="10%" x2="50%" y1="0%" y2="100%">${l
            .split(' ')
            .map((c, j, a) => `<stop offset="${j / (a.length - 1)}" stop-color="${c}"/>`)
            .join('')}</linearGradient>`,
      )
      .join('')}</defs>${
      !k
        ? `<g transform="rotate(-11 40 30)"><path fill="url(#c1)" d="M5 27h66l-2 22-55 3-9-9Z"/><path fill="url(#c0)" stroke="#ffc57b" d="M5 27l56-4 10 6-56 5Z"/><path fill="url(#c2)" d="M5 27l10 7-1 18-9-9Z"/><path fill="#36190b" stroke="#e3a35d" d="M15 40l55-4v5l-55 4Z"/>${seq(
            5,
          )
            .map(
              (j) =>
                `<path d="M${16 + j * 4} ${35 + j * 3.6}l32 -2" stroke="#642411" opacity=".25" stroke-width=".8"/>`,
            )
            .join(
              '',
            )}<path d="M27 12l48 8" stroke="#a46936" stroke-width="4" stroke-linecap="round"/><path d="M27 11l48 8" stroke="#ffdfa1" stroke-width="2" stroke-linecap="round"/><circle cx="24" cy="11" r="10" fill="url(#c2)"/><ellipse cx="21" cy="7" rx="4" ry="2.4" fill="#ffe0ad" opacity=".75"/></g>`
        : `<g transform="translate(39 30)">${[27, 25, 23, 19, 17, 9, 7].map((r, i) => `<circle r="${r}" fill="url(#c${[3, 4, 3, 4, 5, 4, 3][i]})"/>`).join('')}<circle r="21" fill="none" stroke="#8af1d5" stroke-width="2" stroke-dasharray="36 6 36 6 36 13" transform="rotate(-65)"/><ellipse rx="3.4" ry="1.8" cy="-3" cx="-1" fill="#efeaff" opacity=".45"/></g>`
    }</svg>`
  }
  const btn = (inner, cls, to, action, label) =>
    `<button ${to ? `data-to="${to}"` : ''} ${action ? `data-act="${action}"` : ''} class="${cls}" ${label ? `aria-label="${label}"` : ''}>${inner}</button>`
  const light = (kind, on) => `<i class="led ${kind} ${on ? 'glow' : ''}"></i>`,
    dots = (types, i) => `<div class="mid lights">${types.map((k, j) => light(k, i === j)).join('')}</div>`
  const thumb = (i, w = 94) => `<div class="thumb" style="width:${w}px">${TempoFace.preview(i)}</div>`
  const marker = (idx, size = 80) =>
    `<div class="medal" style="width:${size}px;height:${size}px;background-position:${[3.55, 50, 96.4][idx % 3]}% ${[3.55, 50, 96.6][Math.floor(idx / 3)]}%"></div>`
  function medal(idx, size, locked = false) {
    return `<div class="medalbox ${locked ? 'locked' : ''}">${marker(idx, size)}${locked ? `<div class="miniLock mid">${I('lock', 13)}</div>` : ''}</div>`
  }
  function ruler(bpm = 96) {
    return `<svg class="ruler" viewBox="0 0 360 60">${seq(41)
      .map((i) =>
        bpm + i - 20 < 40 || bpm + i - 20 > 208
          ? ''
          : `<path d="M${i * 8 + 20} ${i % 5 ? 27 : 22}v${i % 5 ? 8 : 16}" stroke="${i === 20 ? '#9effe1' : '#dcd6fb'}" stroke-width="${i % 5 ? 1.1 : 1.8}" stroke-linecap="round" opacity="${i === 20 ? 1 : i % 5 ? 0.42 : 0.84}"/>${i % 5 ? '' : `<text x="${i * 8 + 20}" y="13" text-anchor="middle" fill="${i === 20 ? '#9effe1' : '#e1daf8'}" font-size="10.5" font-weight="650">${bpm + i - 20}</text>`}`,
      )
      .join('')}<path d="M175 49l5-7 5 7z" fill="#8af1d5" stroke="#8af1d5" stroke-linejoin="round"/></svg>`
  }
  function voice(k) {
    if (k <= 1) return obj(k)
    return `<svg viewBox="0 0 70 54" width="54" height="50" class="obj"><defs><linearGradient id="bell"><stop stop-color="#934d13"/><stop offset=".22" stop-color="#f1ad4b"/><stop offset=".4" stop-color="#fff3ac"/><stop offset=".78" stop-color="#b26628"/><stop offset="1" stop-color="#fbb749"/></linearGradient><linearGradient id="dr"><stop stop-color="#40336b"/><stop offset=".4" stop-color="#a09ad2"/><stop offset=".78" stop-color="#382961"/><stop offset="1" stop-color="#4b4075"/></linearGradient></defs>${k === 2 ? '<g transform="rotate(12 35 27)"><circle cx="35" cy="9" r="6" fill="none" stroke="#e6ab51" stroke-width="4"/><circle cx="35" cy="42" r="8" fill="url(#bell)"/><path fill="url(#bell)" stroke="#f4bb64" d="M10 42Q7 39 14 36C22 35 12 10 35 10S48 35 56 36Q63 39 60 42Z"/><path d="M16 36h38" stroke="#904f2a"/><path d="M21 27q2-12 9-13" stroke="#ffdda0" stroke-width="2" fill="none"/></g>' : '<path d="M7 25v15a28 9 0 0 0 56 0V25Z" fill="url(#dr)" stroke="#cec6f0" stroke-width="2"/><ellipse cx="35" cy="25" rx="28" ry="9" stroke="#faf2e2" stroke-width="3" fill="#d4bb9c"/><path d="M14 33v10m14-9v12m14-12v12m14-13v10" stroke="#dedbea" stroke-width="3"/><path d="M8 6l38 22M62 5L24 30" stroke="#86553b" stroke-width="5" stroke-linecap="round"/><path d="M8 5l38 22M62 4L24 29" stroke="#ffce8d" stroke-width="3" stroke-linecap="round"/>'}</svg>`
  }
  function glyph(i, eighth = false, half = false) {
    if (!eighth && !half && i < 4) return notes(i + 1)
    let cnt = i === 4 ? 2 : i + 1,
      gap = cnt === 4 ? 10 : 14,
      start = 24 - ((cnt - 1) * gap) / 2 - 1,
      b = half ? -1 : eighth ? 1 : 0
    let beams = [0, 1, 1, 2, 1][i] + b
    return `<svg width="47" height="34" viewBox="0 0 48 38" fill="currentColor">${seq(cnt)
      .map(
        (j) =>
          `<g transform="translate(${start + j * gap} ${-j * 1.5})"><ellipse cx="0" cy="29" rx="4.8" ry="3.3" fill="${beams < 0 ? 'none' : 'currentColor'}" stroke="currentColor" stroke-width="1" transform="rotate(-22 0 29)"/><rect x="3.3" y="${i === 2 ? 12 : 7}" width="1.8" height="${i === 2 ? 17 : 22}"/></g>`,
      )
      .join('')}${
      i === 0 && eighth
        ? '<path d="M26 7q12 8 7 16c1-7-6-7-7-12Z"/>'
        : seq(Math.max(0, beams))
            .map(
              (j) =>
                `<path transform="translate(${start + 3.3} ${(i === 2 ? 12 : 7) + j * 4.8})" d="M0 0l${gap * (cnt - 1) + 1.8} -${(cnt - 1) * 1.5}v3.1L0 3.1Z"/>`,
            )
            .join('')
    }${i === 2 ? '<text x="25" y="8.5" font-size="10" font-weight="700" text-anchor="middle">3</text>' : ''}${i === 4 ? `<circle cx="24" cy="27" r="1.6"/>${half ? '' : `<path d="M29 ${6 + beams * 5}l7-1v3.2l-7 1z"/>`}` : ''}</svg>`
  }
  function lane(name, idx, title, items, extra) {
    return `<div class="section lanehead"><div class="mid" style="gap:9px">${title}${extra || ''}</div><div class="mid navpair" ${items.split('button ').length <= 4 ? 'hidden' : ''}>${btn(I('left', 16), 'side', 0, name + 'prev', '向左浏览' + title)}${btn(I('right', 16), 'side', 0, name + 'next', '向右浏览' + title)}</div></div><div class="edge"><div data-lane="${name}" data-index="${idx}" class="swipe ${name}">${items}</div></div>`
  }
  function rack(s) {
    const { m, d, v, beat, playing, frame } = s,
      eighth = meters[m].endsWith('/8'),
      half = m === 11
    const g = s.pattern.split('+').map(Number),
      marks = g.map((_, i) => g.slice(0, i).reduce((a, b) => a + b, 0))
    const compound = isCompound(m),
      options = compound ? ['大拍', '三等分', '六等分'] : subs
    const buttons = beat
      .map((k, j) =>
        btn(
          `<span class="n">${j + 1}</span>${light(k, false)}`,
          `pad ${k} ${j && marks.includes(j) ? 'group' : ''} ${compound && d === 0 && j % 3 !== 0 ? 'inactive' : ''} ${playing && j === frame ? 'now' : ''}`,
          0,
          'beat' + j,
          `第 ${j + 1} 拍，${k === 'ac' ? '重拍' : k ? '静音' : '普通拍'}`,
        ),
      )
      .join('')
    const unit = half ? '二分音符' : eighth ? '八分音符' : '四分音符'
    return `<div class="sheet param"><div class="handle"></div><div class="row head"><h2>节拍设置</h2><div class="flex gap">${btn('取消', 'labelkey', 0, 'cancel')}${btn('应用', 'pri pill', 0, 'apply')}</div></div>
<div class="rack"><div class="section barhead"><span>拍点</span><div class="mid legend">${['重拍', '普通', '静音'].map((t, i) => `<span class="mid">${light(['ac', '', 'no'][i])}${t}</span>`).join('')}</div></div>
<div class="bank bank${beat.length} ${compound ? 'compound' : ''}">${buttons}</div>
${lane('meter', order.indexOf(m), '拍号', order.map((i) => btn(meters[i], 'key ' + (i === m ? 'hit' : ''), 0, 'meter' + i)).join(''), `<small>${g.length > 1 ? s.pattern.replaceAll('+', ' + ') : '每小节 ' + beat.length + ' 拍'}</small>`)}
${groupPicker(s)}
${lane('div', d, '细分', options.map((t, i) => btn((compound ? compoundIcon(i) : glyph(i, eighth, half)) + t, 'key division stack ' + (i === d ? 'hit' : ''), 0, 'div' + i)).join(''), `<div class="rail">${beat.map((k, j) => `<span class="${k} ${compound && d === 0 && j % 3 ? 'no' : ''}">${'<em></em>'.repeat(compound ? (d === 2 ? 2 : 1) : d === 4 ? 2 : d + 1)}</span>`).join('')}</div>`)}
${lane('voice', v, '音色', sounds.map((t, i) => btn(voice(i) + t + (v === i ? '<span class="check">' + I('tick', 16) + '</span>' : ''), 'key voice ' + (i === v ? 'hit' : ''), 0, 'voice' + i)).join(''), s.live ? '<small>下一小节生效</small>' : btn(I(playing ? 'stop' : 'sound', 17) + (playing ? '停止试听' : silent(s) ? '预览拍灯' : '试听一小节'), 'audition', 0, 'audition'))}
</div></div>`
  }
  function silent(s) {
    if (!s.volume) return true
    const levels = [0, s.gains[1], s.gains[0], s.gains[2]]
    return !TempoModel.wire(s).pulses.some((p) => levels[p.kind])
  }
  function topRead(s) {
    return `<div class="sheetbg"></div><div class="floating">${ruler(s.bpm)}<div class="mid summary">${btn(I('minus', 18), 'circle', 0, 'dec', '减速')}<div class="mid">${tempoGlyph(s.m)}<b>${s.bpm}</b><small>BPM</small></div>${btn(I('plus', 18), 'circle', 0, 'inc', '加速')}</div><div class="pinfo">${s.live ? btn(I('stop', 15) + ' 停止练习', 'pill liveStop', 0, 'liveStop') : silent(s) ? btn("仅拍灯　<span class='mint'>恢复声音</span>", 'pill keybg', 0, 'restore') : meters[s.m] + '　·　' + (isCompound(s.m) ? ['大拍', '三等分', '六等分'] : subs)[s.d] + '　·　' + sounds[s.v]}</div></div>`
  }
  function positionRails(old = {}) {
    for (let el of document.querySelectorAll('.swipe')) {
      let idx = +el.dataset.index,
        cur = el.children[idx],
        pos = Math.round(cur.offsetLeft - (el.clientWidth - cur.offsetWidth) / 2)
      el.scrollLeft =
        old[el.dataset.lane] ??
        (idx <= (el.dataset.lane === 'meter' ? 4 : el.dataset.lane === 'div' ? 3 : 1)
          ? 0
          : pos > 0
            ? Math.min(el.scrollWidth - el.clientWidth, pos)
            : 0)
    }
  }

  function tempoGlyph(m) {
    return isCompound(m) ? notes(1, true) : glyph(0, meters[m].endsWith('/8'), m === 11)
  }
  function compoundIcon(i) {
    if (!i) return notes(1, true)
    if (i === 1) return notes(3).replace(/<text [^>]*>3<\/text>/, '')
    return `<svg width="56" height="33" viewBox="0 0 60 37" fill="currentColor">${seq(6)
      .map(
        (i) =>
          `<g transform="translate(${i * 9 + 5} ${-i})"><ellipse rx="4.2" ry="3.1" cy="30" transform="rotate(-19 0 30)"/><path d="M2.4 30V9h1.7v21z"/></g>`,
      )
      .join('')}<path d="M7.5 9l46.6-5v3.3l-46.6 5ZM7.5 14l46.6-5v3.3l-46.6 5Z"/></svg>`
  }
  Object.assign(icons, {
    training: 'M3 19h5v-5h5V9h5V4h3M4 9l5-5M4 4h5v5',
    save: 'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z',
    gear: 'M3 7h18M3 17h18M10 4v6m5 4v6',
    keyboard: 'M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
    mute: 'M11 5l-6 4H2v6h3l6 4zM16 9l6 6m0-6-6 6',
  })
  function hydrate(root) {
    for (const image of root.querySelectorAll('.tf-preview image[data-tempo-art]')) {
      const asset = image.dataset.tempoArt
      image.setAttribute('href', globalThis.TempoArt?.[asset] || asset)
    }
  }
  return {
    hydrate,
    I,
    btn,
    light,
    medal,
    thumb,
    dots,
    modes,
    rack,
    silent,
    topRead,
    positionRails,
    tempoGlyph,
  }
})()

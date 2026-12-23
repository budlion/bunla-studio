// SPDX-License-Identifier: Apache-2.0
/* Instrument surfaces. */
;(() => {
  'use strict'
  let serial = 0
  const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
  const pitch = (n) =>
    ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][n % 12] +
    (Math.floor(n / 12) - 1)
  const path = (d, stroke, width = 1, a = '') =>
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" ${a}/>`
  const rect = (x, y, w, h, f, r = 0, a = '') =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" ${a}/>`
  const oval = (x, y, w, h, f, a = '') =>
    `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${f}" ${a}/>`
  const label = (x, y, t, size = 13, c = '#dfd8e8', a = '') =>
    `<text x="${x}" y="${y}" text-anchor="middle" font-weight="550" font-size="${size}" fill="${c}" ${a}>${t}</text>`
  const ink = (id) => 'url(#@@' + id + ')'
  function gradient(id, palette, dir = 'y') {
    const tag = dir === 'r' ? 'radialGradient' : 'linearGradient'
    return (
      `<${tag} id="@@${id}" ${dir === 'y' ? 'x2="0" y2="1"' : dir === 'r' ? 'cx=".42" cy=".32"' : ''}>` +
      palette
        .split(' ')
        .map((c, i, a) => `<stop offset="${i / (a.length - 1)}" stop-color="#${c}"/>`)
        .join('') +
      `</${tag}>`
    )
  }
  const defs = `<defs>
    ${gradient('walnut', '362018 724334 4b3028 472b24 3e211b 291613')}
    ${gradient('rosewood', '371815 833c2f 5c261f 351112')}
    ${gradient('honey', 'ce8850 edbb77 d6975f ebad6c c47b47 9e572d')}
    ${gradient('chrome', '514b49 bdc1c5 ffffff 888693 54515d 2c2730 c0c6cc 777280', 'x')}
    ${gradient('rim', 'e5e3ef 5d606a bbbbc1 39363c b7b2b7 282530 faf4ed 545259', 'x')}
    ${gradient('brass', '835429 fee5a3 b0732e eece86 fde8b2 ad6930 77512e', 'x')}
    ${gradient('nut', 'e3bd8d fff4ce f7e4bd b79b7d', 'x')}
    ${gradient('shell', '140e2e 3a3066 7662a6 312453 483770 26173c 181127', 'x')}
    ${gradient('skin', 'faf6ed e0d9d3 e7e1de b9b6b7', 'r')}
    ${gradient('kick', '463951 2f263c 181521 100e16', 'r')}
    ${gradient('cymbal', '6a3f21 b37231 fcd883 b87e3b 976032 d29648 eebf73 7f5125', 'x')}
    ${gradient('dome', 'fff3c3 e1ae5e 825423 54361a', 'r')}
    <pattern id="@@grain" width="467" height="87" patternUnits="userSpaceOnUse">
      ${times(44, (i) => path(`M0 ${i * 2} q${50 + i} ${5 * Math.sin(i * 0.44)} 140 ${3 * Math.cos(i * 0.35)} T315 ${i * 2} T467 ${i * 2}`, i % 3 ? '#3e1007' : '#fff1af', 0.6 + (i % 4) * 0.26, `opacity="${0.04 + 0.03 * (i % 4)}"`))}
    </pattern>
    <pattern id="@@wound" width="3" height="12" patternUnits="userSpaceOnUse">
      ${path('M-3 0l5 12M0 0l5 12M3 0l5 12', '#08040b', 0.75, 'opacity=".65"')}
    </pattern>
  </defs>`
  function guitar(key) {
    const frets = [12, ...Array.from({ length: 13 }, (_, i) => 78 + 1816 * (1 - 2 ** (-i / 12)))]
    const wood = [ink('walnut'), ink('grain')].map((f) => rect(20, 38, 974, 252, f, 15)).join('')
    let art =
      rect(20, 38, 974, 265, '#180f10', 15) +
      wood +
      path('M78 39H986M78 288H986', '#c98e60', 2) +
      path('M80 41H987M80 286H987', '#170c08', 2)
    for (let i = 1; i < frets.length; i++) {
      const x = frets[i],
        fret = i - 1
      art +=
        rect(x - 3, 39, 9, 249, '#110e10', 3, 'opacity=".75"') +
        rect(x - 5, 38, i === 1 ? 12 : 6, 251, ink(i === 1 ? 'nut' : 'chrome'), 2)
      if (fret) {
        const cx = (x + frets[i - 1]) / 2
        art += label(cx, 25, fret, 15, '#b7aec4')
        if ([3, 5, 7, 9, 12].includes(fret))
          for (const cy of fret === 12 ? [101, 227] : [164])
            art += oval(cx, cy, 9, 9, '#1c1412') + oval(cx, cy, 8, 8, ink('skin'), 'opacity=".85"')
      }
    }
    art += label(42, 25, '0', 15, '#b7aec4')
    const strings = [64, 59, 55, 50, 45, 40]
    for (const [i, n] of strings.entries()) {
      const y = 59 + i * 42,
        width = [1.8, 2.1, 2.5, 3.5, 4.5, 5.6][i],
        d = `M58 ${y}H993`
      art +=
        path(`M58 ${y + 3}H993`, '#130b0a', width + 1, 'opacity=".55"') +
        path(d, i < 3 ? '#b8b9c0' : '#c59e68', width) +
        path(`M58 ${y - width * 0.24}H993`, '#fff9d8', 0.8)
      if (i > 2) art += path(d, ink('wound'), width)
      art += label(42, y + 5, pitch(n), 15, '#fff0cd')
      for (let j = 0; j <= 12; j++) {
        const x0 = frets[j],
          x1 = frets[j + 1],
          cx = (x0 + x1) / 2
        const glow =
          path(
            `M${x1} ${y}Q${(x1 + 993) / 2} ${y - 10} 993 ${y}`,
            '#f0d5ff',
            2,
            'class="bsv-wave"',
          ) +
          oval(cx, y, 17, 17, 'currentColor', 'stroke="#f6ebff" stroke-width="2"') +
          label(cx, y + 5, pitch(n + j), 14, '#221629')
        art += key(
          n + j,
          i,
          j,
          `Guitar · ${i + 1} / ${j} · ${pitch(n + j)}`,
          rect(x0, y - 21, x1 - x0, 42, 'transparent', 4),
          glow,
        )
      }
    }
    return [art, 1008, 320]
  }
  function guzheng(key) {
    let art =
      rect(10, 12, 988, 476, '#280e0a', 26) +
      rect(10, 7, 988, 471, ink('rosewood'), 25) +
      rect(10, 7, 988, 471, ink('grain'), 25) +
      rect(77, 17, 857, 448, ink('honey'), 8) +
      rect(77, 17, 857, 448, ink('grain'), 8) +
      rect(79, 18, 8, 446, ink('rosewood'), 4) +
      rect(924, 18, 11, 447, ink('rosewood'), 4) +
      path('M28 17H974M29 468H975', '#c28d55', 1.6)
    for (const x of [24, 983]) {
      art += path(`M${x} 42V436`, '#d4a568', 1)
      for (const y of [35, 440]) art += path(`M${x} ${y - 7}l5 7-5 7-5-7z`, '#edc686', 1.25)
    }
    let keys = ''
    for (let i = 0; i < 21; i++) {
      const n = 38 + [0, 2, 4, 7, 9][i % 5] + 12 * Math.floor(i / 5),
        y = 32 + 21 * i
      const bx = 193 + i * 25.5 + [0, 8, 15, 24, 28][i % 5],
        w = 3.5 - i * 0.095
      const jade = i % 5 === 3
      art += `<g transform="translate(${bx} ${y})">
        ${oval(4, 7, 22, 5, '#572b1b', 'opacity=".35"')}
        <path d="M-19 9L-6 -6H6L20 9H10Q0 -2 -10 9Z" fill="#361713" stroke="#200f10" stroke-width="1.5"/>
        ${path('M-17 8L-6 -4H6L18 8', '#9c5942', 2)}
        ${rect(-6, -5, 12, 8, ink('nut'), 2)}</g>`
      art +=
        path(`M62 ${y + 3}H952`, '#603318', w + 1, 'opacity=".5"') +
        path(`M62 ${y}H952`, jade ? '#117966' : '#f2e5c2', w) +
        path(`M62 ${y - 0.5}H952`, jade ? '#8deace' : 'white', 0.65) +
        oval(61, y, 4, 4, ink('brass')) +
        oval(950, y, 4, 4, ink('brass'))
      art +=
        label(
          42,
          y + 4,
          i % 5 === 0 ? pitch(n) : [1, 2, 3, 5, 6][i % 5],
          13,
          jade ? '#96efcd' : '#ffebcb',
        ) + label(966, y + 4, 21 - i, 12, '#edc79b')
      const glow =
        path(`M61 ${y}H951`, 'currentColor', 4) +
        path(`M${bx} ${y} Q${(bx + 935) / 2} ${y - 14} 935 ${y}`, '#fff', 2.5, 'class="bsv-wave"') +
        rect(bx - 22, y - 10, 44, 20, 'currentColor', 9) +
        label(bx, y + 5, pitch(n), 13, '#221629')
      keys += key(
        n,
        i,
        0,
        `Guzheng · ${21 - i} · ${pitch(n)}`,
        rect(30, y - 10.5, 946, 21, 'transparent', 4),
        glow,
      )
    }
    return [art + keys, 1008, 498]
  }
  function drums(key) {
    let art = oval(428, 382, 390, 30, '#100c19', 'opacity=".4"')
    for (const [x, y, h] of [
      [150, 67, 300],
      [699, 85, 348],
      [80, 200, 366],
      [243, 240, 401],
      [664, 239, 396],
      [427, 64, 321],
    ]) {
      for (const end of [x - 66, x, x + 66]) {
        art +=
          path(`M${x} ${h - 69}L${end} ${h}`, '#3f3b4e', 7) +
          path(`M${x} ${h - 69}L${end} ${h}`, '#cbc9cf', 2.5) +
          rect(end - 9, h - 5, 18, 11, '#13111b', 4)
      }
      art +=
        rect(x - 5, y, 10, h - y - 28, ink('chrome'), 2) +
        rect(x - 10, h - 73, 20, 9, ink('rim'), 3)
    }
    const bell = (x, y, r, h, n, name, row, col, kick = false, metal = false) => {
      let piece = ''
      const ellipse = (dy, dr, f, a = '') => oval(x, y + dy, r - dr, h - (dr * h) / r, f, a)
      const points = (count, func) =>
        times(count, (i) =>
          func(
            x + (r - 4) * Math.cos((i * 2 * Math.PI) / count),
            y + (h - 3) * Math.sin((i * 2 * Math.PI) / count),
            i,
          ),
        )
      if (metal) {
        if (n === 42 || n === 46) piece += ellipse(n === 42 ? 7 : 16, 0, '#5e351d')
        piece +=
          ellipse(5, 0, '#78421c') +
          ellipse(0, 0, ink('cymbal'), 'stroke="#dba463" stroke-width="2"')
        piece += times(26, (i) =>
          ellipse(
            0,
            5 + (i * (r - 8)) / 30,
            'none',
            `stroke="${i % 3 ? '#4a2414' : '#ffebac'}" stroke-width=".85" opacity=".38"`,
          ),
        )
        piece += `<path d="M${x} ${y}l${-0.72 * r} ${-0.68 * h} q${r * 0.22} ${-h * 0.23} ${r * 0.53} ${-0.29 * h}Z" fill="#ffdf93" opacity=".4"/>`
        piece +=
          oval(x, y - 3, r * 0.25, h * 0.32, ink('dome')) +
          oval(x, y - 7, 10, 7, '#382726') +
          rect(x - 2.5, y - 17, 5, 11, ink('chrome'), 1)
      } else {
        const depth = kick ? 7 : 47
        piece +=
          ellipse(depth, 0, ink('rim')) +
          ellipse(depth - 6, 1, ink('shell')) +
          rect(x - r, y, r * 2, depth - 5, ink('shell')) +
          ellipse(6, 0, ink('rim')) +
          ellipse(0, 0, ink('chrome')) +
          ellipse(0, 6, '#252431') +
          ellipse(0, 9, ink(kick ? 'kick' : 'skin')) +
          ellipse(0, 14, 'none', 'stroke="#49424f" opacity=".45"')
        piece += points(
          10,
          (px, py, i) =>
            (i > 0 && i < 5 && !kick ? rect(px - 5, py + 3, 10, depth - 8, ink('chrome'), 3) : '') +
            oval(px, py, 4, 3, '#2b2a31') +
            oval(px, py - 1, 3, 2, '#dedce4'),
        )
        if (kick) {
          piece +=
            label(x, y - 42, 'B u n l a', 16, '#c9c3d5', 'font-style="italic"') +
            oval(x + 54, y + 37, 18, 18, '#0c0b13', 'stroke="#797281" stroke-width="3"') +
            rect(x - 3, y + 53, 6, 55, ink('chrome')) +
            rect(x - 10, y + 46, 20, 17, '#e7ddd6', 5)
        }
      }
      const ty = y + (metal ? h * 0.58 : 1) + 5,
        tw = name.length * 9 + 20
      piece +=
        rect(x - tw / 2, ty - 17, tw, 24, metal ? '#38200f' : '#282239', 11, 'opacity=".88"') +
        label(x, ty, name, 15, '#fff6ed')
      const hit = ellipse(0, 0, 'transparent')
      const active =
        ellipse(0, 2, 'currentColor', 'opacity=".25"') +
        ellipse(0, 3, 'none', 'stroke="currentColor" stroke-width="6"')
      return key(n, row, col, `${name} · MIDI ${n}`, hit, active, piece)
    }
    art +=
      bell(146, 77, 120, 63, 49, 'Crash', 0, 0, false, true) +
      bell(709, 88, 126, 72, 51, 'Ride', 0, 3, false, true)
    art +=
      bell(432, 286, 112, 112, 36, 'Kick', 1, 2, true) + bell(667, 260, 120, 81, 41, 'Floor', 1, 3)
    art +=
      bell(330, 108, 92, 66, 48, 'High tom', 0, 1) + bell(527, 117, 97, 71, 45, 'Low tom', 0, 2)
    art +=
      bell(237, 259, 104, 72, 38, 'Snare', 1, 1) +
      bell(87, 196, 78, 47, 42, 'Closed HH', 1, 0, false, true) +
      bell(80, 304, 71, 42, 46, 'Open HH', 2, 0, false, true)
    return [art, 848, 424]
  }
  const css = `
   .bsv-root {position:relative; width:100%; height:100%; min-width:0; isolation:isolate; font:13px -apple-system,BlinkMacSystemFont,sans-serif; user-select:none}
   .bsv-canvas {width:100%; height:100%; overflow:auto; overscroll-behavior:contain; display:flex; align-items:center; scrollbar-width:thin; scrollbar-color:#8978a1 transparent}
   .bsv-root .bsv-canvas svg {display:block; width:100%; height:100%; max-width:none; flex:none; touch-action:none; overflow:visible; cursor:crosshair; -webkit-user-select:none}
   .bsv-root .bsv-canvas svg text {font-family:-apple-system,BlinkMacSystemFont,sans-serif;letter-spacing:0;pointer-events:none}
   .bsv-root .bsv-key {outline:none;cursor:pointer;color:#88f5d7}
   .bsv-key .bsv-art,.bsv-key .bsv-light{pointer-events:none}
   .bsv-key .bsv-light{opacity:0;transition:opacity .23s}
   .bsv-root .bsv-key.bsv-lit .bsv-light,.bsv-root .bsv-key.bsv-guide .bsv-light{opacity:1;transition:none}
   .bsv-root .bsv-key.bsv-held {color:#ffca86}
   .bsv-root .bsv-key.bsv-guide:not(.bsv-lit) {color:#d2b5ff}
   .bsv-root .bsv-key:focus-visible>.bsv-hit>* {stroke:white;stroke-width:2;stroke-dasharray:5 3}
   .bsv-root .bsv-key:hover>.bsv-hit>* {fill:#ffffff18}
   .bsv-root .bsv-pan {position:absolute; z-index:1; appearance:auto; cursor:grab; accent-color:#ae95e1; margin:0; border:0; background:transparent; padding:0; width:50%; height:18px; left:25%; bottom:0}
   .bsv-guzheng .bsv-pan {writing-mode:vertical-lr; height:78%; width:18px; top:11%; left:auto; right:1px}
   .bsv-root .bsv-status {position:absolute; top:6px;right:10px;z-index:2; pointer-events:none; border-radius:16px; color:#88f5d7; background:#171320ed; font-size:14px; padding:4px 11px; font-variant-numeric:tabular-nums;box-shadow:0 2px 8px #0004}
   .bsv-root .bsv-status:empty {display:none}
   .bsv-key.bsv-lit .bsv-wave {transform-box:fill-box;transform-origin:center bottom;animation:bsv-wave .1s ease-in-out 4 alternate}
   .bsv-drums .bsv-key.bsv-lit .bsv-art {transform-box:fill-box;transform-origin:center; animation:bsv-strike .22s ease-out}
   @keyframes bsv-wave {from{transform:scaleY(-1)}to{transform:scaleY(.85)}}
   @keyframes bsv-strike {0%{transform:scale(.96,.9)}55%{transform:scale(1.02,1.025)}100%{transform:scale(1)}}
   @media(prefers-reduced-motion:reduce){.bsv-root * {transition:none!important;animation:none!important}}
  `
  const types = { guitar, drums, guzheng }
  function mount(container, instrument, onNote = () => {}) {
    const id = 'bs' + ++serial + '-',
      keys = [],
      playing = new Map(),
      external = new Map(),
      listeners = new AbortController()
    const key = (n, row, col, title, hit, light, art = '') => {
      const i = keys.push({ n, row, col, title }) - 1
      return `<g class="bsv-key" data-bs="${i}" role="button" aria-label="${title}" tabindex="${i ? -1 : 0}"><g class="bsv-art">${art}</g><g class="bsv-light">${light}</g><g class="bsv-hit">${hit}</g></g>`
    }
    const [drawing, width, height] = types[instrument](key)
    const root = document.createElement('div')
    root.className = 'bsv-root bsv-' + instrument
    root.innerHTML =
      `<style>${css}</style><div class="bsv-canvas"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="group" aria-label="${instrument}">${defs}${drawing}</svg></div><output class="bsv-status" aria-live="polite"></output>`.replaceAll(
        '@@',
        id,
      )
    container.replaceChildren(root)
    const svg = root.querySelector('svg'),
      badge = root.querySelector('output')
    root.querySelectorAll('.bsv-key').forEach((el, i) => (keys[i].el = el))
    const pan = document.createElement('input'),
      canvas = svg.parentNode
    pan.type = 'range'
    pan.min = '0'
    pan.value = '0'
    pan.className = 'bsv-pan'
    pan.hidden = true
    pan.setAttribute('aria-label', instrument === 'guitar' ? 'Scroll fretboard' : 'Scroll strings')
    root.append(pan)
    const axis = instrument === 'guitar' ? 'scrollLeft' : 'scrollTop'
    pan.oninput = () => (canvas[axis] = Number(pan.value))
    canvas.onscroll = () => (pan.value = canvas[axis])
    const resize = () => {
      const w = root.clientWidth,
        h = root.clientHeight
      svg.setAttribute('preserveAspectRatio', instrument === 'drums' ? 'xMidYMid meet' : 'none')
      if (instrument === 'guitar')
        svg.style.minWidth = Math.min(705, Math.max(530, h * 2.25)) + 'px'
      if (instrument === 'guzheng') svg.style.minHeight = Math.max(h, 365) + 'px'
      if (instrument === 'guzheng') svg.parentNode.style.alignItems = 'flex-start'
      if (instrument !== 'drums') {
        const vertical = instrument === 'guzheng'
        const overflow = vertical ? 365 > h : parseFloat(svg.style.minWidth) > w
        pan.hidden = !overflow
        canvas.style.height = overflow && !vertical ? 'calc(100% - 18px)' : '100%'
        canvas.style.width = overflow && vertical ? 'calc(100% - 20px)' : '100%'
        canvas.style.scrollbarWidth = 'none'
        pan.max = vertical
          ? canvas.scrollHeight - canvas.clientHeight
          : canvas.scrollWidth - canvas.clientWidth
        pan.value = canvas[axis]
      }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(root)
    resize()
    let target = null,
      focus = keys[0]
    const unique = (n) => {
      const matches = keys.filter((k) => k.n === n)
      return matches.length === 1 ? matches[0] : null
    }
    function paint() {
      const active = new Set(playing.values())
      let message = ''
      for (const [n, held] of external) {
        const k = unique(n)
        if (k && !held) active.add(k)
        if (!k && ![...active].some((a) => a.n === n)) message = pitch(n) + ' · ' + n
      }
      if (target !== null && !unique(target)) message = pitch(target) + ' · ' + target
      badge.textContent = message
      for (const k of keys) {
        const held = external.get(k.n) && unique(k.n) === k && !active.has(k),
          lit = active.has(k) || !!held
        if (k.lit !== lit) {
          k.el.classList.toggle('bsv-lit', lit)
          k.el.setAttribute('aria-pressed', String(lit))
          k.lit = lit
        }
        k.el.classList.toggle('bsv-held', !!held)
        k.el.classList.toggle('bsv-guide', target === k.n && unique(k.n) === k)
      }
    }
    function play(token, k, velocity = 100) {
      const old = playing.get(token)
      if (old === k) return
      if (old) {
        playing.delete(token)
        onNote(old.n, 0, token)
      }
      if (k) {
        playing.set(token, k)
        onNote(k.n, velocity, token)
      }
      paint()
    }
    function moveFocus(k, show) {
      if (!k) return
      focus.el.setAttribute('tabindex', '-1')
      k.el.setAttribute('tabindex', '0')
      focus = k
      if (show) {
        k.el.focus({ preventScroll: true })
        k.el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    const lookup = (el) => keys[el?.closest?.('[data-bs]')?.dataset.bs]
    const listen = (el, event, handler) =>
      el.addEventListener(event, handler, { signal: listeners.signal })
    const token = (e) => id + 'p' + e.pointerId
    function pointer(e) {
      const origin = playing.get(token(e)),
        point = document.elementFromPoint(e.clientX, e.clientY)
      const k = svg.contains(point) ? lookup(point) : null
      const velocity = e.pointerType === 'pen' ? Math.max(1, Math.round(e.pressure * 127)) : 100
      if (k && origin && instrument !== 'drums' && Math.abs(k.row - origin.row) > 1) {
        const step = Math.sign(k.row - origin.row)
        for (let r = origin.row + step; r !== k.row; r += step)
          play(
            token(e),
            keys.find((a) => a.row === r && a.col === k.col),
            velocity,
          )
      }
      play(token(e), k || null, velocity)
    }
    listen(svg, 'pointerdown', (e) => {
      if (e.button !== 0) return
      e.preventDefault()
      svg.setPointerCapture(e.pointerId)
      moveFocus(lookup(e.target), false)
      pointer(e)
    })
    listen(svg, 'pointermove', (e) => {
      if (svg.hasPointerCapture(e.pointerId)) pointer(e)
    })
    for (const event of ['lostpointercapture', 'pointercancel', 'pointerup'])
      listen(svg, event, (e) => play(token(e), null))
    const keyboard = id + 'key'
    listen(svg, 'keydown', (e) => {
      const k = lookup(e.target)
      if (!k || e.altKey || e.metaKey || e.ctrlKey) return
      if (['Enter', ' '].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) play(keyboard, k)
        return
      }
      const dir = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[
        e.key
      ]
      if (!dir) return
      e.preventDefault()
      e.stopPropagation()
      const row = k.row + dir[0],
        col = k.col + dir[1]
      moveFocus(
        keys.find((a) => a.row === row && a.col === col) ||
          keys
            .filter((a) => a.row === row)
            .sort((a, b) => Math.abs(a.col - col) - Math.abs(b.col - col))[0],
        true,
      )
    })
    listen(svg, 'keyup', (e) => {
      if (['Enter', ' '].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        play(keyboard, null)
      }
    })
    listen(svg, 'focusout', () => play(keyboard, null))
    function clear() {
      for (const t of [...playing.keys()]) play(t, null)
      external.clear()
      paint()
    }
    listen(window, 'blur', clear)
    paint()
    return {
      noteOn(n, velocity = 100, held = false) {
        if (velocity > 0) external.set(n, held)
        else external.delete(n)
        paint()
      },
      noteOff(n) {
        external.delete(n)
        paint()
      },
      hint(n) {
        target = n ?? null
        paint()
        const k = unique(target)
        if (k)
          k.el.querySelector('.bsv-hit').scrollIntoView({ block: 'nearest', inline: 'nearest' })
      },
      clear,
      destroy() {
        listeners.abort()
        observer.disconnect()
        clear()
        root.remove()
      },
    }
  }
  window.BunlaSurfaces = {
    mount,
    hint: (kind) =>
      ({
        guitar: 'E2 – E5 · Tap a fret or sweep across strings. MIDI shows one possible fingering.',
        guzheng: 'D2 – D6 · Pluck or sweep. Jade strings mark A.',
        drums: 'GM · Tap a drum or cymbal. Arrows move, Space strikes.',
      })[kind],
  }
})()

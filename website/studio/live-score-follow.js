// Shared practice projection. Musical time, note lifetimes and the active part belong to Live Score.
;(() => {
  'use strict'
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(v, lo))
  function followLayout(width, height, density) {
    const n = density.length
    if (!n) return []
    const maxCols = width >= 1080 ? 4 : width >= 808 ? 3 : width >= 535 ? 2 : 1
    const budget = maxCols * 9
    const rowsPerPage = Math.min(4, Math.max(1, Math.floor(height / (width < 530 ? 109 : 114))))
    const pages = []
    let page = []
    for (let i = 0; i < n; ) {
      const first = i
      let used = density[i] > 9 ? density[i] : 9
      while (++i < n) {
        const cost = density[i] > 9 ? density[i] : 9
        if (used + cost > budget) break
        used += cost
      }
      page.push({ first, count: i - first })
      if (page.length === rowsPerPage) {
        pages.push(page)
        page = []
      }
    }
    if (page.length) pages.push(page)
    return pages
  }

  // Invalid, inconsistent or string-clashing annotations are ignored and the note is re-suggested;
  // notes with an invalid pitch are dropped.

  const GUITAR_OPEN = [64, 59, 55, 50, 45, 40] // open-string MIDI for strings 1..6 (high to low)
  const MAX_FRET = 22
  const WHITE_KEYS = []
  for (let p = 0; p <= 127; p++) if ([0, 2, 4, 5, 7, 9, 11].includes(p % 12)) WHITE_KEYS.push(p)

  function isIntIn(v, lo, hi) {
    return Number.isInteger(v) && v >= lo && v <= hi
  }

  function guitarPositions(notes, anchor = 5) {
    const list = Array.isArray(notes) ? notes : []
    const near = Math.min(MAX_FRET, Math.max(0, Number.isFinite(anchor) ? anchor : 5))
    const out = new Array(list.length) // filled by input index, holes removed at the end
    const seen = new Set() // pitches already handled
    let used = 0 // bitmask of taken strings

    // 1) Explicit annotations win when valid, consistent and on a free string.
    list.forEach((n, i) => {
      if (!n || !isIntIn(n.pitch, 0, 127) || seen.has(n.pitch)) return
      if (!isIntIn(n.string, 1, 6) || !isIntIn(n.fret, 0, MAX_FRET)) return
      const bit = 1 << (n.string - 1)
      if (GUITAR_OPEN[n.string - 1] + n.fret !== n.pitch || used & bit) return
      used |= bit
      seen.add(n.pitch)
      out[i] = { pitch: n.pitch, string: n.string, fret: n.fret, explicit: true }
    })

    // 2) Everything else gets a suggestion.
    const rest = []
    list.forEach((n, i) => {
      if (!n || !isIntIn(n.pitch, 0, 127) || seen.has(n.pitch)) return
      seen.add(n.pitch)
      rest.push({ i, pitch: n.pitch })
    })

    // DP over the 64 string subsets: O(notes * 64 * 6). best[mask] is the lowest score with
    // exactly those strings taken. Each placed note scores -1000 (coverage first) plus its
    // distance from the anchor, with a small penalty for open strings (prefer fretted).
    let best = new Array(64).fill(Infinity)
    best[used] = 0
    const picks = rest.map(({ pitch }) => {
      const next = best.slice() // default: skip this note
      const pick = new Array(64).fill(-1)
      for (let mask = 0; mask < 64; mask++) {
        if (best[mask] === Infinity) continue
        for (let s = 0; s < 6; s++) {
          const fret = pitch - GUITAR_OPEN[s]
          const to = mask | (1 << s)
          if (to === mask || fret < 0 || fret > MAX_FRET) continue
          const score = best[mask] - 1000 + 2 * Math.abs(fret - near) + (fret === 0 ? 1 : 0)
          if (score < next[to]) {
            next[to] = score
            pick[to] = s
          }
        }
      }
      best = next
      return pick
    })

    // Walk the choices backwards from the best final subset.
    let mask = best.indexOf(Math.min(...best))
    for (let k = rest.length - 1; k >= 0; k--) {
      const s = picks[k][mask]
      if (s < 0) continue // note omitted: no free playable string
      mask ^= 1 << s
      const { i, pitch } = rest[k]
      out[i] = { pitch, string: s + 1, fret: pitch - GUITAR_OPEN[s], explicit: false }
    }
    return out.filter(Boolean)
  }

  function pianoRange(pitches, width) {
    const valid = (Array.isArray(pitches) ? pitches : []).filter((p) => isIntIn(p, 0, 127))
    const target = width >= 920 ? 22 : width >= 570 ? 15 : 10
    let lo = valid.length ? Math.min(...valid) : 60 // no pitches: centre on middle C
    let hi = valid.length ? Math.max(...valid) : 60
    if (!WHITE_KEYS.includes(lo)) lo -= 1 // accidental: start on the natural below
    if (!WHITE_KEYS.includes(hi)) hi += 1 // accidental: end on the natural above
    const first = WHITE_KEYS.indexOf(lo)
    const need = WHITE_KEYS.indexOf(hi) - first + 1
    const count = Math.max(target, need) // expand when the pitches span more than the target
    const centred = first - Math.floor((count - need) / 2)
    const start = Math.min(WHITE_KEYS.length - count, Math.max(0, centred))
    return WHITE_KEYS.slice(start, start + count)
  }

  function lin(c, x, y, X, Y, a) {
    let g = c.createLinearGradient(x, y, X, Y)
    a.forEach((v, i) => {
      typeof v === 'string' ? g.addColorStop(i / (a.length - 1), v) : g.addColorStop(v[0], v[1])
    })
    return g
  }
  function haze(c, x, y, a, b, color) {
    c.save()
    c.translate(x, y)
    c.scale(a, b)
    let g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, color)
    g.addColorStop(1, color.slice(0, 7) + '00')
    c.fillStyle = g
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
  function trace(c, x, y, X, Y, w, col) {
    c.beginPath()
    c.strokeStyle = col
    c.lineWidth = w
    c.moveTo(x, y)
    c.lineTo(X, Y)
    c.stroke()
  }
  function circle(c, x, y, r, col) {
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fillStyle = col
    c.fill()
  }
  function round(c, x, y, w, h, r, fill) {
    c.fillStyle = fill
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  function guitar(c, w, h, base, count) {
    const cap = w > 520 ? Math.min(49, w * 0.052) : 27,
      last = w > 550 ? 20 : 8,
      span = w - cap - last
    let xs = Array.from(
      { length: count + 1 },
      (_, i) => cap + (span * (1 - Math.pow(2, -i / 12))) / (1 - Math.pow(2, -count / 12)),
    )
    let y0 = h * 0.114,
      dY = (h - 2 * y0) / 5
    let rows = Array.from({ length: 6 }, (_, i) => y0 + dY * i)
    let seed = 403
    function rng() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const wood = c.createLinearGradient(0, 0, w, h)
    ;['#251617', '#482b24', '#33201e', '#442724', '#271719', '#3c211e', '#251719'].forEach((cl, i) =>
      wood.addColorStop(i / 6, cl),
    )
    c.save()
    c.beginPath()
    c.roundRect(0, 0, w, h, 14)
    c.clip()
    c.fillStyle = wood
    c.fillRect(0, 0, w, h)
    // Sawn rosewood, pores, worn highlights, directional grain.
    for (let i = 0; i < h * 2; i++) {
      const y = rng() * h,
        off = rng() * 7
      c.beginPath()
      c.moveTo(-10, y)
      for (let X = -10; X < w + 14; X += 8) {
        const Y =
          y +
          Math.sin(X / 144 + off * 0.4 + y * 0.046) * 1.65 +
          Math.sin(X / 44 + y * 0.032 + off * 0.1) * 0.85
        c.lineTo(X, Y + rng() * 0.6)
      }
      c.strokeStyle = (i % 2 ? 'rgba(5,6,15,' : 'rgba(238,160,94,') + (i % 2 ? 0.24 : 0.1) * rng() + ')'
      c.lineWidth = 0.15 + rng() ** 3 * 2.4
      c.stroke()
    }
    for (let i = 0; i < (h * w) / 56; i++) {
      let X = rng() * w,
        Y = rng() * h
      trace(
        c,
        X,
        Y,
        X + 1 + rng() ** 4 * 24,
        Y + rng() * 0.52 - 0.26,
        0.18 + rng() * 0.64,
        rng() < 0.5 ? '#0a03093f' : '#ffa87320',
      )
    }
    c.fillStyle = lin(c, 0, 0, 0, h, [
      [0, '#00000aa1'],
      [0.16, '#ffbd8910'],
      [0.42, '#ffc4940f'],
      [0.78, '#0e091b2e'],
      [1, '#070610a1'],
    ])
    c.fillRect(0, 0, w, h)
    function shell(x, y, r) {
      c.save()
      circle(c, x, y, r + 1.05, '#07020aa8')
      circle(
        c,
        x,
        y,
        r,
        lin(c, x - r, y - r, x + r, y + r, ['#8b796e', '#e8dcca', '#b5a396', '#dfd6ba', '#957e70']),
      )
      c.clip()
      for (let j = 0; j < 85; j++) {
        let x0 = x + (rng() * 2 - 1) * r,
          y0 = y + (rng() * 2 - 1) * r
        trace(
          c,
          x0,
          y0,
          x0 + 2 + rng() * 6,
          y0 - 3 * rng(),
          rng() * 1.3,
          rng() > 0.5 ? '#fffbd94a' : '#4942443b',
        )
      }
      c.restore()
    }
    for (let i = 0; i < count; i++) {
      let label = base + i
      if ([3, 5, 7, 9, 12, 15, 17, 19, 21].includes(label))
        for (const y of label === 12 ? [y0 + dY * 1.5, y0 + dY * 3.5] : [h * 0.5])
          shell(xs[i] + (xs[i + 1] - xs[i]) * 0.32, y, clamp(h * 0.033, 4, 9))
    }
    for (const x of xs) {
      const N = clamp(w * 0.0048, 3.6, 7.4)
      const edge = x - N * 0.5
      c.fillStyle = lin(c, edge - 3, 0, x + N * 2, 0, ['#0b040800', '#06040ac2', '#08040a70', '#09061000'])
      c.fillRect(edge - 3, 0, 2.5 * N + 3, h)
      c.fillStyle = lin(c, edge, 0, edge + N, 0, [
        [0, '#211c23'],
        [0.12, '#756e73'],
        [0.29, '#ddd5c7'],
        [0.41, '#fff7e8'],
        [0.56, '#b9b4b4'],
        [0.78, '#777078'],
        [1, '#27232b'],
      ])
      c.fillRect(edge, 2, N, h - 4)
      c.fillStyle = lin(c, 0, 0, 0, h, ['#181824cc', '#fff8ec44', '#221b2b1f', '#fffaf138', '#17111abb'])
      c.fillRect(edge, 2, N, h - 4)
    }
    c.fillStyle = lin(c, 0, 0, cap, 0, ['#0c0915b5', '#10091a50'])
    c.fillRect(0, 0, cap - 3, h)

    rows.forEach((y, i) => {
      let t = Math.max(1, (1.32 + i * 0.47 + (i > 2 ? (i - 2) * 0.49 : 0)) * clamp(h / 213, 0.76, 1.25))
      c.save()
      c.shadowColor = '#02000d'
      c.shadowBlur = 2.9
      c.shadowOffsetY = 2
      trace(c, cap * 0.84, y + 1.5, w, y + 1.5, t + 0.6, '#0e071abb')
      c.restore()
      let low = i > 2 ? '#655447' : '#585358',
        earth = i > 2 ? '#ccab83' : '#c2bac0'
      const g = lin(c, 0, y - t / 2, 0, y + t / 2, [
        [0, low],
        [0.16, earth],
        [0.33, '#fff5dc'],
        [0.5, i > 2 ? '#e2ccaa' : '#d2ccca'],
        [0.82, '#6a6265'],
        [1, '#524448'],
      ])
      trace(c, cap * 0.86, y, w, y, t, g)
      if (i > 2) {
        c.beginPath()
        for (let x = cap * 0.9; x <= w; x += 1 + (i - 2) * 0.26) {
          c.moveTo(x - 0.5, y + t / 2)
          c.lineTo(x + 0.5, y - t / 2)
        }
        c.lineWidth = 0.54
        c.strokeStyle = '#2a1c296b'
        c.stroke()
      }
    })
    for (let y of [0, h - 4]) {
      c.fillStyle = lin(c, 0, y, 0, y + 4, ['#42323b', '#d1b497', '#796562', '#2d1d23'])
      c.fillRect(0, y, w, 4)
    }
    c.lineWidth = 1.5
    c.strokeStyle = '#fff2db70'
    c.beginPath()
    c.roundRect(0.55, 0.55, w - 1.1, h - 1.1, 14)
    c.stroke()
    c.restore()
    return {
      xs,
      base,
      rows,
      count,
      centers: xs.slice(1).map((v, i) => xs[i] + (v - xs[i]) * 0.6),
      dia: clamp(dY * 0.845, 17, 35),
    }
  }
  function piano(c, w, h, whites) {
    const keys = whites.length,
      kw = w / keys,
      off = Math.min(7, h * 0.04),
      gap = w > 600 ? 2.2 : 1.3
    const zones = []
    c.save()
    c.beginPath()
    c.roundRect(0, 0, w, h, 13)
    c.clip()
    c.fillStyle = '#100c1c'
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < keys; i++) {
      let X = kw * i + gap / 2,
        L = kw - gap
      const G = lin(c, 0, 0, 0, h, [
        [0, '#9390a5'],
        [0.18, '#dbd9e7'],
        [0.62, '#f2f2f9'],
        [0.87, '#fffeff'],
        [1, '#e4e2f0'],
      ])
      round(c, X, off, L, h - off - 1, 4.5, '#afaec0')
      round(c, X, off, L, h - off * 2 - 1, 4.5, G)
      c.fillStyle = lin(c, X, 0, X + L, 0, [
        [0, '#52486653'],
        [0.19, '#57467500'],
        [0.8, '#54436e00'],
        [1, '#5e4d7647'],
      ])
      c.fillRect(X, off, L, h - off * 2 - 4)
      c.fillStyle = '#ffffffa0'
      c.fillRect(X + 3, h - off - 3, L - 6, 1)
      zones.push({ pitch: whites[i], left: kw * i, top: 0, w: kw, h })
    }
    c.fillStyle = '#982a4b'
    c.fillRect(0, off, w, 3)
    for (let i = 0; i < keys - 1; i++) {
      if (whites[i + 1] - whites[i] !== 2) continue
      let kind = [0, 2, 4, 5, 7, 9, 11].indexOf(whites[i] % 12)
      let L = kw * 0.595,
        X = kw * (i + 1) - L * 0.5 + [-0.06, 0.06, 0, -0.09, 0, 0.09][kind] * kw,
        H = h * 0.581
      zones.push({ pitch: whites[i] + 1, left: X, top: 0, w: L, h: H + off, black: true })
      c.save()
      c.shadowColor = '#0c08198a'
      c.shadowOffsetX = 1.2
      c.shadowOffsetY = 4
      c.shadowBlur = 5
      round(c, X, off, L, H, 5, '#090915')
      c.restore()
      round(
        c,
        X + 1.3,
        off,
        L - 2.6,
        H - 2.6,
        4,
        lin(c, X, 0, X + L, 0, ['#1f1c2b', '#111022', '#5d5868', '#161526', '#080911']),
      )
      round(
        c,
        X + 3.2,
        off,
        L - 6.4,
        H - 9,
        3,
        lin(c, 0, off, 0, H - 9, ['#141424', '#383547', '#252336', '#3f3b51']),
      )
      trace(c, X + 5, H + off - 9, X + L - 5, H + off - 9, 1.35, '#aaa4bd8a')
    }
    c.fillStyle = lin(c, 0, 0, 0, off * 3, ['#151322', '#1513227f', '#15132200'])
    c.fillRect(0, 0, w, off * 3)
    c.restore()
    return zones
  }
  const tau = Math.PI * 2
  function stone(c, x, y, s, current, past, upcoming, l, dpr) {
    const unit = s * (current ? 1.025 : 1)
    if (current) {
      haze(c, x, y, s * 2.44, s * 1.88, l ? '#07888132' : '#74ffe156')
      haze(c, x, y + s * 0.66, s * 0.91, s * 1.69, l ? '#00857832' : '#68ffd960')
      haze(c, x, y + s * 0.63, s * 0.36, s * 1.24, l ? '#03ab9826' : '#88ffe73b')
      haze(c, x, y, s * 2.52, s * 0.1, l ? '#149f952b' : '#abffeb50')
    }
    if (upcoming) haze(c, x, y, 1.35 * s, 1.1 * s, l ? '#6248c422' : '#bea4ff37')
    c.save()
    c.translate(x, y)
    c.rotate(-0.382)
    c.scale(unit, unit)
    const rx = 0.604,
      ry = 0.432
    const pal = l
      ? current
        ? ['#93f4e2', '#2dc8b0', '#07978f', '#036561', '#114e57']
        : upcoming
          ? ['#ede2ff', '#bca1fa', '#8f6bd7', '#5b409e', '#402876']
          : past
            ? ['#ddd7ff', '#a7a4df', '#7974b5', '#5d5494', '#494574']
            : ['#c8d7eb', '#7c97b4', '#486684', '#2e4867', '#1e3652']
      : current
        ? ['#ffffff', '#e1fff8', '#91ffe2', '#54ddc1', '#2c9f9d']
        : upcoming
          ? ['#fffaff', '#e5caff', '#bf9bff', '#a57bdb', '#8f68cd']
          : past
            ? ['#f5ecff', '#d3baff', '#c09cea', '#9b78cc', '#6e59a5']
            : ['#fffeff', '#e9e6fe', '#cdc8eb', '#a7a2c8', '#766f96']
    c.beginPath()
    c.ellipse(0, 0, rx, ry, 0, 0, tau)
    // Satin fill, fine rim and reflection follow exactly the same silhouette.
    c.shadowBlur = unit * dpr * (current ? 0.38 : 0.12)
    c.shadowColor = current ? (l ? '#00867d4a' : '#58ebc77d') : l ? '#26446c3d' : '#08042199'
    c.shadowOffsetY = unit * dpr * 0.078
    c.fillStyle = lin(c, -0.12, -0.465, 0.14, 0.465, pal)
    c.fill()
    c.shadowColor = 'transparent'
    c.lineWidth = 0.044
    c.strokeStyle = lin(
      c,
      0,
      -0.44,
      0,
      0.44,
      l ? ['#ffffffd1', '#36557938', '#16264259'] : ['#ffffffed', '#ffffff82', '#e1d6ff66'],
    )
    c.stroke()
    c.clip()
    haze(c, -0.19, -0.26, 0.34, 0.108, l ? '#ffffff7a' : '#ffffffaa')
    c.beginPath()
    c.ellipse(0.02, -0.026, 0.511, 0.36, 0, 0.12, 1.16)
    c.strokeStyle = l ? '#bdfff624' : '#fffaff5a'
    c.lineWidth = 0.032
    c.stroke()
    c.restore()
    if (current) {
      const u = x - s * 0.29,
        v = y - s * 0.26
      haze(c, u, v, s * 0.54, s * 0.46, darkColor(l))
      c.save()
      c.translate(u, v)
      c.scale(s * 0.24, s * 0.28)
      c.beginPath()
      c.moveTo(0, -1.24)
      c.bezierCurveTo(0.075, -0.22, 0.1, -0.12, 1.1, 0)
      c.bezierCurveTo(0.17, 0.1, 0.125, 0.1, 0, 1.03)
      c.bezierCurveTo(-0.14, 0.1, -0.2, 0.12, -1.12, 0)
      c.bezierCurveTo(-0.18, -0.1, -0.16, -0.2, 0, -1.24)
      c.fillStyle = l ? '#e5fffcd6' : '#ffffff'
      c.fill()
      c.restore()
    }
  }
  function darkColor(l) {
    return l ? '#ffffff42' : '#ffffffad'
  }
  // Static surfaces are redrawn only when their geometry changes. Every playable
  // location is a real button, including open strings, accidentals and unisons.
  function createBoard(root, tr, noteName) {
    const at = (id) => root.querySelector('#' + id)
    const canvas = at('face'),
      bed = at('bed'),
      keys = at('keys'),
      ruler = at('ruler')
    let cache = '',
      base = 1,
      whites = [],
      targets = [],
      last = null
    function build(width, height, ratio, kind, frets, pitches) {
      const guitarView = kind === 'guitar'
      let count = width >= 940 ? 12 : width >= 670 ? 10 : width >= 486 ? 8 : 6
      if (guitarView) {
        const sounding = frets.map((p) => p.fret).filter(Boolean)
        if (sounding.length) {
          const low = Math.min(...sounding),
            high = Math.max(...sounding)
          count = Math.max(count, high - low + 1)
          if (low < base || high >= base + count)
            base = clamp(low - Math.floor((count - 1 - high + low) / 2), 1, MAX_FRET - count + 1)
        }
        base = Math.min(base, MAX_FRET - count + 1)
      } else {
        const range = pianoRange(pitches, width)
        if (whites.length !== range.length || pitches.some((p) => p < whites[0] || p > whites.at(-1)))
          whites = range
      }
      const key = [kind, width, height, ratio, guitarView ? [base, count] : whites].join('/')
      if (key === cache) return
      cache = key
      const focus = keys.getRootNode().activeElement
      const old = keys.contains(focus) ? focus.dataset.pitch : null
      keys.replaceChildren()
      ruler.replaceChildren()
      bed.dataset.kind = kind
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      const c = canvas.getContext('2d')
      c.setTransform(ratio, 0, 0, ratio, 0, 0)
      targets = []
      function add(o) {
        const b = document.createElement('button')
        b.type = 'button'
        b.dataset.pitch = o.pitch
        const name = noteName(o.pitch)
        let label = name
        if (o.string) {
          b.dataset.string = o.string
          b.dataset.fret = o.fret
          label += ' · ' + position(o)
        }
        b.setAttribute('aria-label', label)
        b.className = 'note-pad' + (o.black ? ' accidental' : '')
        const tag = document.createElement('span')
        b.append(tag)
        const px = { left: o.left, top: o.top, width: o.w, height: o.h }
        for (const [prop, amount] of Object.entries(px)) b.style[prop] = amount + 'px'
        b.style.setProperty(
          '--spot',
          Math.max(10, Math.min(35, o.w * 0.92, o.h * (guitarView ? 0.89 : 0.22))) + 'px',
        )
        keys.append(b)
        targets.push({ ...o, b, tag, name })
      }
      if (guitarView) {
        const neck = guitar(c, width, height, base, count)
        const gap = neck.rows[1] - neck.rows[0]
        for (let col = -1; col < count; col++) {
          const fret = col < 0 ? 0 : base + col
          const left = col < 0 ? 0 : neck.xs[col],
            w = neck.xs[col + 1] - left
          const t = document.createElement('span')
          t.textContent = fret
          t.style.left = left + w / 2 + 'px'
          t.dataset.fret = fret
          ruler.append(t)
          neck.rows.forEach((y, i) =>
            add({ left, top: y - gap / 2, w, h: gap, string: i + 1, fret, pitch: GUITAR_OPEN[i] + fret }),
          )
        }
      } else piano(c, width, height, whites).forEach(add)
      if (old != null)
        (targets.find((t) => String(t.pitch) === old) || targets[0])?.b.focus({ preventScroll: true })
    }
    const position = (p) => tr(p.string + ' 弦 ' + p.fret + ' 品', 'String ' + p.string + ' · Fret ' + p.fret)
    function cue(id, group, guitarView) {
      const el = at(id)
      el.hidden = !group
      if (!group) return
      const first = group.places[0]
      const names = Array.from(group.pitches, noteName)
      const detail =
        guitarView && group.pitches.size === 1 && first
          ? (first.explicit ? '' : tr('建议 ', 'Try ')) + position(first)
          : ''
      el.querySelector('b').textContent =
        names.slice(0, 4).join(' · ') + (names.length > 4 ? ' +' + (names.length - 4) : '')
      el.querySelector('small').textContent = detail
      el.title = names.join(' · ') + ' ' + detail
    }
    function update({ kind, active, next, phrase, layer, held, received, quiet, ratio }) {
      const guitarView = kind === 'guitar'
      const { clientWidth: w, clientHeight: h } = bed
      if (!w || !h) return
      const signature = [kind, w, h, ratio, layer, quiet, ...held, '/', ...received].join(',')
      if (
        last?.signature === signature &&
        active === last.active &&
        next === last.next &&
        phrase === last.phrase
      )
        return
      last = { signature, active, next, phrase }
      const pitches = active ? [...active.pitches] : []
      const places = active?.places || []
      const upcoming = next?.places || []
      build(w, h, ratio, kind, places, pitches)
      const needsKeys = guitarView && places.length < pitches.length
      cue('actual', !quiet && active, guitarView)
      cue('later', !quiet && next, guitarView)
      at('shift').hidden = true
      if (needsKeys) {
        at('shift').textContent = tr('超出指板 · 切钢琴', 'Use piano for this chord')
        at('shift').hidden = false
      } else if (!quiet && next && guitarView) {
        const off = upcoming.find((p) => p.fret && !targets.some((t) => t.fret === p.fret))
        if (off) {
          const to = tr('换把至 ' + off.fret + ' 品', 'Shift to fret ' + off.fret)
          at('shift').textContent = off.fret > base ? to + ' →' : '← ' + to
          at('shift').hidden = false
        }
      }
      at('shift').disabled = !needsKeys
      const matches = (t, group) =>
        guitarView
          ? group?.places.some((p) => p.fret === t.fret && p.string === t.string)
          : group?.pitches.has(t.pitch)
      for (const t of targets) {
        const now = !quiet && !!matches(t, active) && !received.has(t.pitch)
        const future = !quiet && !!matches(t, next)
        const pressed = held.has(t.pitch) && (!guitarView || now || t.b.matches(':active'))
        const named =
          !quiet &&
          (layer === 3 ||
            (layer === 2 && (phrase?.has(t.pitch) || (!guitarView && t.pitch % 12 === 0))) ||
            (layer > 0 && (now || future || pressed)))
        const text = named ? t.name : !t.fret && guitarView && !now && !future ? t.name[0] : ''
        t.b.classList.toggle('want', now)
        t.b.classList.toggle('soon', future)
        t.b.classList.toggle('pressed', pressed)
        t.b.classList.toggle('named', named)
        t.b.setAttribute('aria-pressed', String(pressed))
        const compact = t.w < 27 && text.includes('♯')
        t.tag.textContent = compact ? text.slice(0, 2) : text
      }
      for (const n of ruler.children) {
        const fret = Number(n.dataset.fret)
        n.className = quiet
          ? ''
          : places.some((p) => p.fret === fret)
            ? 'now'
            : upcoming.some((p) => p.fret === fret)
              ? 'future'
              : ''
      }
    }
    return { update }
  }
  globalThis.BunlaScoreFollow = { createBoard, stone, followLayout, guitarPositions, pianoRange }
})()

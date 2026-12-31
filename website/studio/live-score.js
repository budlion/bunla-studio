// One local score surface for Play, Studio Web and the Studio WebKit shell.
// The host owns project transport and sound. The sheet never edits a source document.
;(() => {
  'use strict'
  let current, remembered, preference
  const prefKey = 'bunla.liveScore.appearance.1'
  const tempoSteps = [0.5, 0.75, 1, 1.25, 1.5]
  const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v))
  const sequence = (track) =>
    track.notes
      .map((n) => ({
        pitch: n.pitch,
        start: n.start,
        duration: n.duration,
        velocity: n.velocity ?? 96,
        ...(Number.isInteger(n.string) && Number.isInteger(n.fret) ? { string: n.string, fret: n.fret } : {}),
      }))
      .sort((a, b) => a.start - b.start || a.pitch - b.pitch)
  function normalized(raw) {
    if (!raw || !Array.isArray(raw.tracks) || raw.tracks.length > 64) throw Error()
    const bpm = Number(raw.bpm),
      beatsPerBar = Number(raw.beatsPerBar ?? 4)
    if (!(bpm > 0 && bpm <= 1000 && beatsPerBar >= 0.125 && beatsPerBar <= 64)) throw Error()
    let count = 0,
      end = 0
    const tracks = raw.tracks
      .map((t, i) => {
        if (!Array.isArray(t.notes) || (count += t.notes.length) > 16384) throw Error()
        const notes = sequence(t)
        for (const { pitch, start, duration, velocity } of notes) {
          if (
            !Number.isInteger(pitch) ||
            pitch < 0 ||
            pitch > 127 ||
            !Number.isFinite(start) ||
            start < 0 ||
            !Number.isFinite(duration) ||
            duration <= 0 ||
            start + duration > 4096.0001 ||
            !Number.isFinite(velocity) ||
            velocity < 0 ||
            velocity > 127
          )
            throw Error()
          end = Math.max(end, start + duration)
        }
        return {
          name: String(t.name || i + 1).slice(0, 128),
          voice: typeof t.voice === 'string' ? t.voice : undefined,
          notes,
        }
      })
      .filter((t) => t.notes.length)
    const bars = Math.max(1, Math.ceil(end / beatsPerBar - 1e-6), Number(raw.bars || 0))
    if (!Number.isInteger(bars) || bars * beatsPerBar > 4160 || !count) throw Error()
    const barStarts =
      Array.isArray(raw.barStarts) &&
      raw.barStarts.length > 1 &&
      raw.barStarts.length <= 32768 &&
      raw.barStarts.at(-1) + 0.0001 >= end &&
      raw.barStarts[0] === 0 &&
      raw.barStarts.every((b, i, a) => Number.isFinite(b) && b <= 4160 && (!i || b > a[i - 1]))
        ? raw.barStarts.slice()
        : null
    return {
      barStarts,
      meter:
        typeof raw.meter === 'string' && /^\d{1,2}\/\d{1,2}$/.test(raw.meter)
          ? raw.meter
          : !barStarts && beatsPerBar === 4
            ? '4/4'
            : null,
      title: String(raw.title || '').slice(0, 128),
      bpm,
      beatsPerBar,
      bars,
      tracks,
      warnings: raw.warnings,
    }
  }
  function open(opts = {}) {
    if (current) return current
    const icons = {
      spark:
        '<path d="M9 4Q9.7 12 17 12.5Q9.7 13 9 21Q8.3 13 1.5 12.5Q8.3 12 9 4ZM18 1.5Q18.5 6 22 6Q18.5 6.2 18 10Q17.5 6.2 14 6Q17.5 6 18 1.5Z"/>',
      book: '<path d="M2 4Q7 2 12 5Q17 2 22 4V20Q17 18 12 21Q7 18 2 20Z M12 5V21M5 8h4m-4 4h4m6-4h4m-4 4h4"/>',
      keys: '<rect x="2" y="4.5" width="20" height="15" rx="2.5"/><path d="M7 5v14M12 5v14M17 5v14"/><path stroke-width="3.2" d="M7 6v6M12 6v6M17 6v6"/>',
      tempo: '<path d="M3 21L9 3h6l6 18H3Z M12 15l7-12 M6 15h12 M14 9l4 2"/>',
      tune: '<path d="M3 6h8m5 0h5M3 12h3m5 0h10M3 18h10m5 0h3"/><circle cx="13.5" cy="6" r="2.4"/><circle cx="8.5" cy="12" r="2.4"/><circle cx="15.5" cy="18" r="2.4"/>',
      toggle: '<path d="M8.5 5v14m7-14v14" stroke-width="4.5"/>',
      go: '<path d="M7 4.7Q7 3.6 8.4 4.15L20 11.3Q21 12 20 12.7L8.4 19.85Q7 20.4 7 19.3Z" fill="currentColor"/>',
      next: '<path fill="currentColor" d="M4 5L15 12L4 19Z"/><path d="M19 5v14" stroke-width="2.7"/>',
      prev: '<path fill="currentColor" d="M20 5L9 12L20 19Z"/><path d="M5 5v14" stroke-width="2.7"/>',
      loop: '<path d="M18 7H8a5 5 0 0 0-5 5v2M6 17h10a5 5 0 0 0 5-5v-2M15 3l4 4-4 4M9 13l-4 4 4 4"/>',
      down: '<path d="M5 9l7 7 7-7"/>',
      check: '<path d="m4 12 5 5L20 6"/>',
      wave: '<path d="M2 10v4M6 6v12M10 3v18M14 7v10M18 5v14M22 10v4"/>',
      scope:
        '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/><path d="M2 12h4m12 0h4M12 2v4m0 12v4"/>',
    }
    const ic = (k) => '<svg aria-hidden="true" viewBox="0 0 24 24">' + icons[k] + '</svg>'
    const palettes = {
      ink: {
        colors: ['#da99ff', '#ffb26c', '#62f5d0'],
        hi: ['#fae0ff', '#fff1db', '#dffffa'],
        inks: ['#d9b8f2', '#f3c39d', '#a5dbd4'],
      },
      light: {
        colors: ['#9771df', '#e98d61', '#33c59e'],
        hi: ['#e8dcff', '#ffebd8', '#d4fff1'],
        inks: ['#655783', '#855745', '#2d6b66'],
      },
    }
    function violin(v) {
      return '<svg class="viola" aria-hidden="true" viewBox="0 0 78 84"><g transform="rotate(32,39,42)"><path d="M37 27C24 21 18 35 25 42C32 43 31 55 21 52C10 68 24 83 39 77C54 83 68 68 57 52C47 55 46 43 53 42C60 35 54 21 41 27M37 7l-1 37h6L41 7M33 55h12m-7 6 1 14 1-14M33 8h12M34 15h10"/><circle cx="39" cy="4" r="3.7"/><path d="M32 52q1-6-3-6m17 6q-1-6 3-6"/></g></svg>'
    }

    function fill(c) {
      ctx.fillStyle = c
      ctx.fill()
    }
    function pen(c, w = 1) {
      ctx.lineWidth = w
      ctx.strokeStyle = c
      ctx.stroke()
    }
    function line(x, y, x2, y2, c, w = 1) {
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x2, y2)
      pen(c, w)
    }
    function dot(x, y, r, c) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, TAU)
      fill(c)
    }
    function grad(x, y, u, v, stops) {
      const g = ctx.createLinearGradient(x, y, u, v)
      stops.forEach(([s, c]) => g.addColorStop(s, c))
      return g
    }
    function label(t, x, y, size, color, weight = 500, align = 'center') {
      ctx.font = weight + ' ' + size + 'px -apple-system, "PingFang SC", sans-serif'
      ctx.textAlign = align
      ctx.textBaseline = 'middle'
      ctx.fillStyle = color
      ctx.fillText(t, x, y)
    }
    function haze(x, y, rx, ry, col, a) {
      if (a < 0.002) return
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(rx, ry)
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
      g.addColorStop(0, A(col, a))
      g.addColorStop(0.38, A(col, a * 0.48))
      g.addColorStop(1, A(col, 0))
      ctx.fillStyle = g
      ctx.fillRect(-1, -1, 2, 2)
      ctx.restore()
    }
    function clef(x, y, u, c) {
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(u, u)
      ctx.fillStyle = c
      ctx.fill(
        new Path2D(
          'M.36 1.78C-.45 2.15 -1.55 1.54 -1.52 .39C-1.48 -1.18 .87 -2.08 .74 -3.5C.67 -4.09 -.24 -3.27 -.16 -2.26L.59 2.24C.8 3.65 -.96 3.84 -1.02 2.82C-1.07 2.15 -.21 2.08 -.21 2.72C-.21 3.01 -.51 3.17 -.71 3.11C-.29 3.61 .53 3.15 .42 2.33L-.31 -2.12C-.53 -3.31 .02 -4.16 .49 -4.51C.93 -4.08 1.12 -3.28 .78 -2.4C.32 -1.1 -1.58 -.65 -1.24 .74C-1.1 1.52 -.36 1.94 .36 1.62C1.69 1.22 .94 -.69 -.19 .07C-.76 .42 -.48 1.1 -.23 1.23C-.84 1.08 -1.02 .24 -.5 -.31C.21 -1.08 1.51 -.57 1.39 .6C1.35 1.21 .9 1.58 .36 1.78Z',
        ),
      )
      ctx.restore()
    }
    function sharp(x, y, s, c) {
      line(x - s * 0.21, y - s * 0.79, x - s * 0.21, y + s * 0.93, c, s * 0.085)
      line(x + s * 0.21, y - s * 0.93, x + s * 0.21, y + s * 0.79, c, s * 0.085)
      for (let v of [-0.33, 0.28])
        line(x - s * 0.45, y + s * (v + 0.16), x + s * 0.45, y + s * (v - 0.16), c, s * 0.22)
    }
    // Frosted ovals. The translucent internal veil softens the portion of the staff seen through each head.
    function inkFrost(x, y, s, v, lit, hit, cool, pulse) {
      const col = lit ? colors[v] : inScene() ? ['#cabce3', '#e3c6b6', '#c9e0dd'][v] : '#a8b6c9',
        fog = lit ? hi[v] : inScene() ? hi[v] : '#e4ecfa'
      const tint = lit
        ? ['#8963cb', '#d77b50', '#30aa97'][v]
        : inScene()
          ? ['#9486ae', '#b39285', '#7da49f'][v]
          : '#687d99'
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(s * headAspect, s)
      ctx.rotate(-0.363)
      const oval = (r = 1) => {
        ctx.beginPath()
        ctx.ellipse(0, 0, 0.782 * r, 0.508 * r, 0, 0, TAU)
      }
      if (!cool) {
        haze(0.05, 0.58, 1.1, 0.55, '#000000', 0.49)
        haze(-0.07, 0.58, 0.9, 0.35, col, hit ? 0.33 : lit ? 0.185 : 0.093)
        if (lit) haze(-0.08, 0.75, 1.2, 0.52, col, hit ? 0.1 : 0.052)
      }
      ctx.save()
      oval()
      ctx.clip()
      ctx.fillStyle = A('#20242d', 0.31)
      ctx.fillRect(-1, -1, 2, 2)
      ctx.fillStyle = grad(-0.27, -0.52, 0.28, 0.54, [
        [0, A(fog, 0.96)],
        [0.25, A(col, 0.9)],
        [0.63, A(col, 0.76)],
        [0.92, A(tint, 0.81)],
        [1, A(col, 0.72)],
      ])
      ctx.fillRect(-1, -1, 2, 2)
      haze(-0.28, -0.285, 0.96, 0.38, '#ffffff', 0.29)
      haze(0.16, 0.48, 1.06, 0.22, fog, 0.39)
      haze(0.32, 0.24, 0.69, 0.42, col, 0.14)
      if (hit) haze(0.08, -0.09, 1.24, 0.88, fog, 0.27 + 0.18 * pulse)
      if (s > 10 && !cool) {
        for (let i = 0; i < 128; i++) {
          const [a, b] = dust[i]
          ctx.fillStyle = i % 2 ? '#ffffff23' : '#0b162214'
          ctx.fillRect(a * 1.6 - 0.8, b - 0.5, 0.029, 0.028)
        }
      }
      ctx.restore()
      oval()
      pen(
        grad(0, -0.56, 0.07, 0.51, [
          [0, A('#ffffff', 0.95)],
          [0.42, A(fog, 0.53)],
          [0.68, A(col, 0.56)],
          [1, A(fog, 0.78)],
        ]),
        Math.max(0.05, 0.81 / s),
      )
      if (hit) {
        oval(1.2)
        pen(A(fog, 0.9), Math.max(0.064, 1 / s))
        if (!cool) {
          oval(1.24 + 0.38 * (1 - pulse))
          pen(A(col, pulse * 0.34), 0.046)
        }
      }
      ctx.restore()
    }
    function frost(x, y, s, v, lit, hit, cool, pulse) {
      if (ink) return inkFrost(x, y, s, v, lit, hit, cool, pulse)
      const color = lit ? colors[v] : inScene() ? ['#9288af', '#aa8c7b', '#709691'][v] : '#8396b4',
        depth = lit
          ? ['#6441bb', '#c35835', '#148c78'][v]
          : inScene()
            ? ['#564780', '#81533b', '#295958'][v]
            : '#465e84'
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(s * headAspect, s)
      ctx.rotate(-0.363)
      const oval = (r = 1) => {
        ctx.beginPath()
        ctx.ellipse(0, 0, 0.782 * r, 0.508 * r, 0, 0, TAU)
      }
      if (!cool) {
        haze(-0.2, 0.7, 1.24, 0.77, depth, hit ? 0.36 : lit ? 0.28 : 0.21)
        haze(-0.08, 0.45, 0.95, 0.38, depth, 0.29)
        if (hit) {
          haze(0, 0, 2.06, 1.24, color, 0.26 + 0.08 * pulse)
        }
      }
      ctx.save()
      oval()
      ctx.clip()
      ctx.fillStyle = A('#f6f9fe', 0.54)
      ctx.fillRect(-1, -1, 2, 2)
      ctx.fillStyle = grad(-0.36, -0.54, 0.31, 0.51, [
        [0, '#ffffffaa'],
        [0.24, A(color, 0.425)],
        [0.62, A(color, 0.765)],
        [0.85, A(depth, 0.72)],
        [1, A(color, 0.68)],
      ])
      ctx.fillRect(-1, -1, 2, 2)
      haze(0.18, -0.32, 0.95, 0.64, hi[v], lit ? 0.25 : 0.12)
      haze(-0.29, -0.367, 0.79, 0.33, '#ffffff', 0.39)
      haze(0.575, 0.02, 0.36, 0.6, depth, 0.14)
      haze(0.02, 0.48, 1.18, 0.31, '#ffffff', 0.53)
      if (hit) {
        haze(0, -0.12, 0.89, 0.65, '#ffffff', 0.47 * pulse + 0.02)
      }
      if (s > 10 && !cool) {
        for (let i = 0; i < 64; i++) {
          let [a, b, d] = dust[i]
          ctx.fillStyle = i % 2 ? '#ffffff21' : '#1726360a'
          ctx.fillRect(a * 1.6 - 0.8, b - 0.5, 0.028, 0.026)
        }
      }
      ctx.restore()
      oval()
      pen(
        grad(0, -0.55, 0.05, 0.52, [
          [0, '#ffffffff'],
          [0.36, '#ffffffb0'],
          [0.7, A(depth, 0.41)],
          [1, '#ffffffed'],
        ]),
        Math.max(0.047, 0.78 / s),
      )
      if (hit) {
        oval(1.19)
        pen(A(depth, 0.69), 0.064)
        if (!cool) {
          oval(1.2 + 0.43 * (1 - pulse))
          pen(A(color, pulse * 0.51), 0.046)
        }
      }
      ctx.restore()
    }
    let seed = 730
    function rand() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const dust = Array.from({ length: 550 }, () => [rand(), rand(), rand(), rand(), rand()])
    function arcLift(p, knots) {
      const n = knots.length - 1
      const x = Math.min(Math.max(p, knots[0]), knots[n])
      let i = 0
      while (i < n - 1 && x >= knots[i + 1]) i++
      const w = knots[i + 1] - knots[i],
        t = (x - knots[i]) / w
      const k = t < 0.5 ? i : i + 1 // nearest knot
      const u = t < 0.5 ? 2 * t : 2 * (1 - t) // 0 at that knot, 1 at the midpoint
      const wl = k > 0 ? knots[k] - knots[k - 1] : w,
        wr = k < n ? knots[k + 1] - knots[k] : w
      const a = 5 * (w / Math.max(wl, wr)) ** 2 // knot curvature 20/max(wl,wr)^2 in p-space, equal from both sides
      const v = 1 - u // monotone quintic: g(0)=g'(0)=0, g''(0)=a, g(1)=1, g'(1)=0, g''(1)=-5
      return u * u * u * (10 - 15 * u + 6 * u * u) + 0.5 * u * u * v * v * (a * v - 5 * u)
    }
    function softColumn(x, top, base, s, leading) {
      const c = ink ? '#c1eae7' : '#266f78',
        width = s * (leading ? 0.98 : 0.87)
      const lead = ink ? hi[0] : inks[0],
        end = ink ? hi[2] : inks[2]
      const l = grad(x, top, x, base, [
        [0, A(lead, leading ? 0.37 : 0.05)],
        [0.08, A(lead, 0.73)],
        [0.52, A(c, 0.66)],
        [0.91, A(end, 0.75)],
        [1, A(end, 0)],
      ])
      ctx.save()
      for (let v = 0; v < rows.length; v++) {
        const color = leading ? colors[v] : c
        const y = leading ? axis(v) : rows[v]
        const a = leading ? (focus === -1 || page + v === focus ? 1 : 0.21) : 0.6
        haze(x, y, width * 2, (base - top) * 0.34, color, 0.094 * a)
        haze(x, y, width * 0.9, (base - top) * 0.35, color, 0.15 * a)
      }
      line(x, top, x, base, l, clip(s * 0.073, 1.15, 1.55))
      ctx.restore()
    }

    const zh = opts.lang?.startsWith('zh') ?? navigator.language.startsWith('zh')
    const tr = (cn, en) => (zh ? cn : en)
    const nativeTitle = tr('灵动乐谱', 'Live Score')
    const dialog = document.createElement('dialog')
    dialog.id = 'bunla-live-score'
    dialog.setAttribute('aria-label', nativeTitle)
    dialog.style.cssText =
      'position:fixed;inset:0;align-self:stretch;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:none;border-radius:0;overflow:hidden;background:#211f40;color:#f8f7ff;box-shadow:none;transform:none;'
    const shell = document.createElement('div')
    const root = shell.attachShadow({ mode: 'open' })
    const sourceStyle = document.querySelector('style[data-bunla-score],link[href*="live-score.css"]')
    if (!sourceStyle) throw Error('Missing score stylesheet')
    const styleNode = sourceStyle.cloneNode(true)
    styleNode.media = 'all'
    const $ = (s) => root.querySelector(s)
    const clip = clamp,
      A = (hex, a) =>
        hex +
        Math.round(clip(a) * 255)
          .toString(16)
          .padStart(2, '0')
    const headAspect = 0.88
    const TAU = Math.PI * 2,
      reduce = matchMedia('(prefers-reduced-motion: reduce)')
    let settings = preference || opts.preference
    try {
      settings = settings || JSON.parse(localStorage.getItem(prefKey))
    } catch {}
    let ink = settings?.theme !== 'light',
      motion = settings?.motion === 'jump' ? 'jump' : 'line'
    let { colors, hi, inks } = palettesFor(ink)
    let score = null,
      original = null,
      imported = false,
      closed = false,
      playing = false,
      beat = 0,
      bpm = 72,
      end = 0,
      focus = -1,
      page = 0
    let mode = 'listen',
      waiting = true,
      loop = false,
      drag = null,
      fr = 0,
      lastTick = 0,
      noticeTimer,
      loadToken = 0,
      clipStart = 0
    let W = 0,
      H = 0,
      D = 1,
      S = 1,
      X = 0,
      R = 0,
      unit = 0,
      rows = [],
      layout = null,
      pattern = [],
      practiceIndex = 0
    const voices = new Map(),
      pointers = new Map(),
      received = new Set(),
      held = new Set()
    const clock = { beat: 0, bpm: 72, playing: false, time: performance.now(), correction: 0 }
    let nextEvent = 0,
      events = []
    function palettesFor(dark) {
      return dark ? palettes.ink : palettes.light
    }
    function inScene() {
      return mode === 'listen'
    }
    function axis(v) {
      return rows[v]
    }
    const buttons = (id, icon, name, text = '') =>
      '<button type="button" id="' +
      id +
      '" aria-label="' +
      name +
      '" title="' +
      name +
      '" class="glass ' +
      (text ? 'wide' : 'round') +
      '">' +
      (icon ? ic(icon) : '') +
      (text ? '<span>' + text + '</span>' : '') +
      '</button>'

    Object.assign(icons, {
      layers: '<path d="M2 7L12 2L22 7L12 12ZM2 12L12 17L22 12M2 17L12 22L22 17"/>',
      guitar:
        '<path d="M11.2 9.5C8.9 7.6 6.7 9.1 6.6 11.4C6.6 12.6 6 13.1 4.4 13.5C1 14.2 1.2 18.2 3.4 20.4C5.5 22.5 9.7 23 10.4 19.4C10.7 18 11.4 17.3 12.6 17.3C15 17.2 16.4 15 14.6 12.7L20.6 6.5L22 3.2L20.6 1.9L17.5 3.3ZM10.5 14.5a1.45 1.45 0 1 1-2.9 0a1.45 1.45 0 1 1 2.9 0M5 16L8 19M17 4L16 3M20 7L21 8"/>',
      hint: '<path d="M9 18H15M10 22H14M9 15C9 13 5 12 5 8A7 7 0 1 1 19 8C19 12 15 13 15 15Z"/>',

      back: '<path d="M15 4 7 12l8 8"/>',
      file: '<path d="M2 19V5h7l3 3h10v11H2Zm10-8v6m-3-3h6"/>',
      line: '<path d="M12 3v18M4 8h5m6 0h5M4 16h5m6 0h5"/><circle cx="12" cy="3.5" r="2"/>',
      jump: '<path d="M2 17Q7 -1 12 17Q16 5 20 11"/><circle cx="20" cy="11" r="2"/>',
      group: '<path d="M3 6h18M3 12h18M3 18h18"/>',
      tick: '<path d="m4 12 5 5L20 6"/>',
    })
    const labels = {
      listen: tr('欣赏', 'Listen'),
      read: tr('纯谱', 'Score'),
      play: tr('跟弹', 'Practice'),
      line: tr('匀速竖线', 'Steady line'),
      jump: tr('三声部跳跃', 'Three trails'),
    }
    const panel = document.createElement('div')
    panel.id = 'app'
    panel.className = 'cinema'
    panel.innerHTML =
      '<header><div class="hgroup">' +
      buttons('back', 'back', tr('返回', 'Back')) +
      '<div id="title"><h1></h1><small></small></div></div><nav>' +
      ['listen', 'read', 'play']
        .map((k, i) => '<button id="' + k + '">' + ic(['spark', 'book', 'keys'][i]) + labels[k] + '</button>')
        .join('') +
      '</nav><div class="cluster">' +
      buttons('library', 'book', tr('名曲练习', 'Repertoire')) +
      buttons('import', 'file', opts.addTake ? tr('导入乐谱或 Play 演奏', 'Import score or Play take') : tr('导入乐谱', 'Import score')) +
      buttons('pace', 'tempo', tr('播放速度', 'Tempo'), 'BPM') +
      buttons('settings', 'tune', tr('外观和选项', 'Options')) +
      '</div></header>' +
      '<div id="stage"><canvas id="cv"></canvas><div id="parts"></div><div id="empty">' +
      ic('book') +
      '<strong>' +
      tr('打开一份乐谱', 'Open a score') +
      '</strong><p>PDF · MusicXML · MXL · MIDI</p><button id="open-library">' +
      tr('名曲练习', 'Repertoire') + ' · ' + globalThis.BunlaRepertoire.entries.length +
      '</button><button id="browse">' +
      tr('选择本机文件', 'Choose a local file') +
      '</button></div><div id="keyboard" hidden><div id="tools">' +
      buttons('instrument', 'keys', tr('切换乐器', 'Instrument'), '…') +
      '<div id="cues"><span id="actual"><b></b><small></small></span><span id="later"><b></b><small></small></span></div>' +
      buttons('hint', 'hint', tr('预告下一音', 'Next note'), tr('下一音', 'Next')) +
      buttons('names', 'layers', tr('音名叠层', 'Note names'), '…') +
      buttons('fold', 'down', tr('收起乐器', 'Collapse instrument')) +
      '</div><div id="bed"><canvas id="face" aria-hidden="true"></canvas><div id="keys"></div>' +
      '<button id="shift" hidden></button></div><div id="ruler" aria-hidden="true"></div></div></div>' +
      '<footer><div class="rail"><span class="time" id="elapsed"></span><div class="range"><div class="line"><div class="pos"></div><div class="dot"></div></div><input type="range" min="0" max="10000" value="0" aria-label="' +
      tr('播放位置', 'Position') +
      '"></div><span class="time" id="total"></span></div>' +
      '<div class="row"><div id="caption">' +
      buttons('group', 'group', tr('声部', 'Parts')) +
      '<span id="bar"></span></div><div class="transport">' +
      buttons('prev', 'prev', tr('上一小节', 'Previous bar')) +
      buttons('toggle', 'go', tr('播放', 'Play')) +
      buttons('next', 'next', tr('下一小节', 'Next bar')) +
      '</div><div class="cluster">' +
      buttons('loop', 'loop', tr('循环', 'Repeat')) +
      buttons('detail', 'line', tr('切换动效', 'Change motion'), labels.line) +
      '</div></div></footer>' +
      '<input id="file" type="file" hidden accept=".mid,.midi,.musicxml,.mxl,.xml,.json,.pdf,application/pdf"><div id="veil" hidden></div><div id="popup" hidden></div><output id="msg" role="status" hidden></output>'
    root.append(styleNode, panel)
    dialog.append(shell)
    const cv = $('#cv'),
      stage = $('#stage'),
      range = $('.range input'),
      popup = $('#popup')
    let ctx = cv.getContext('2d')
    const heads = new Map()
    const abort = new AbortController(),
      eventOptions = { signal: abort.signal }
    function notify(text) {
      const msg = $('#msg')
      msg.textContent = text
      msg.hidden = false
      clearTimeout(noticeTimer)
      noticeTimer = setTimeout(() => (msg.hidden = true), 3200)
    }
    function fail(error) {
      notify(error?.message || tr('无法打开，请检查乐谱格式。', 'Check the score format.'))
    }
    const pdf = globalThis.BunlaScorePDF?.create({
      panel,
      stage,
      zh,
      tr,
      notify,
      normalized,
      invalidate() {
        loadToken++
      },
      beforePair: () => confirmLeaving(),
      onOpen() {
        pause()
        clearReturnPoint()
        score = null
        imported = true
        mode = 'listen'
        drag = null
        opts.onPractice?.(false)
        if (opts.product === 'Play') remembered = null
        refresh()
      },
      onPair(value) {
        pause()
        mount(value, true)
      },
      onView(name) {
        if (name === 'original' && mode === 'play') switchMode('listen')
        refresh()
      },
    })
    function save() {
      preference = { theme: ink ? 'ink' : 'light', motion }
      try {
        localStorage.setItem(prefKey, JSON.stringify(preference))
      } catch {}
      opts.onPreference?.(preference)
    }
    let returnPoint = null, closePicker = null
    // Editing is local to imported copies. Keep stable indices for chords and undo.
    const drafts = new WeakMap()
    let editing = null, discardPrompt = null
    const editBar = document.createElement('div')
    editBar.className = 'score-edit'
    editBar.hidden = true
    $('footer').prepend(editBar)
    const selection = document.createElement('output')
    selection.setAttribute('aria-live', 'polite')
    function editButton(id, text, hint, handler) {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.edit = id
      button.textContent = text
      button.title = hint
      button.setAttribute('aria-label', hint)
      button.onclick = handler
      editBar.append(button)
      return button
    }
    const earlier = editButton('earlier', '‹', tr('上一个音符', 'Previous note'), () => step(-1))
    editBar.append(selection)
    const later = editButton('later', '›', tr('下一个音符', 'Next note'), () => step(1))
    editButton('down', '−1', tr('降半音', 'Down a semitone'), () => amend('pitch', n => n.pitch - 1))
    editButton('up', '+1', tr('升半音', 'Up a semitone'), () => amend('pitch', n => n.pitch + 1))
    editButton('shorter', '½', tr('时值减半', 'Halve duration'), () => amend('duration', n => n.duration / 2))
    editButton('longer', '×2', tr('时值加倍', 'Double duration'), () => amend('duration', n => n.duration * 2))
    const rest = editButton('rest', tr('休止', 'Rest'), tr('切换休止', 'Toggle rest'), () => amend('rest', n => !n.rest))
    const undoEdit = editButton('undo', '↶', tr('撤销', 'Undo'), undoNote)
    editButton('done', tr('完成', 'Done'), tr('完成编辑', 'Finish editing'), () => { finishEdit(); refresh() })

    function startEditing() {
      pause()
      switchMode('read')
      if (focus < 0) focus = page
      const track = score.tracks[focus]
      if (!drafts.has(track)) drafts.set(track, createScoreEdits(track.notes))
      const model = drafts.get(track)
      const index = model.items.findIndex(n => n.start >= beat - 1e-6)
      editing = { track, model, index: index < 0 ? model.items.length - 1 : index, hits: [] }
      editBar.hidden = false
      refresh()
      step(0)
    }
    function finishEdit() {
      editing = null
      editBar.hidden = true
    }
    function step(delta, seek = true) {
      const { model } = editing
      const index = clip(editing.index + delta, 0, model.items.length - 1)
      editing.index = index
      const item = model.items[index]
      earlier.disabled = index === 0
      later.disabled = index === model.items.length - 1
      rest.setAttribute('aria-pressed', String(item.rest))
      undoEdit.disabled = !model.canUndo
      selection.textContent = (item.rest ? tr('休止', 'Rest') : noteName(item.pitch)) +
        ' · ' + Number(item.duration.toFixed(4)) + tr(' 拍', ' beats')
      selection.title = (index + 1) + ' / ' + model.items.length
      if (seek) locate(item.start)
      else render()
    }
    function refreshEdits() {
      // A late file read must not replace a more recent edit or undo.
      loadToken++
      pdf?.cancel()
      editing.track.notes = editing.model.notes
      fit()
      step(0)
    }
    function amend(key, value) {
      pause()
      const { model, index } = editing
      const item = model.items[index]
      const next = value(item)
      if ((key === 'duration' && item.start + next > end + 1e-6) || !model.change(index, { [key]: next })) {
        notify(tr('请保留一个音符，避免同音重叠或超出谱面。', 'Keep one note. Avoid same-pitch overlaps and out-of-range edits.'))
        return
      }
      refreshEdits()
    }
    function undoNote() {
      pause()
      const { model } = editing
      const before = model.items
      if (!model.undo()) return
      editing.index = model.items.findIndex((item, i) => item !== before[i])
      refreshEdits()
    }
    function markEdits(row, y, size, color) {
      const { index, hits } = editing
      hits.length = 0
      const from = lowerBound(row.starts, clipStart - S / unit)
      for (let k = from; k < row.notes.length; k++) {
        const note = row.notes[k], x = coordinate(note.start)
        if (x > W - R * 0.43) break
        const cy = y + note.dy * size / 2
        hits.push({ x, y: cy, index: note.editIndex })
        if (note.rest) label('𝄽', x, cy, Math.max(18, size * 2), color)
        if (note.editIndex !== index) continue
        ctx.strokeStyle = color
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(x, cy, Math.max(11, size * 0.94), 0, TAU)
        ctx.stroke()
      }
    }
    function selectHead(e) {
      const bounds = cv.getBoundingClientRect()
      const x = e.clientX - bounds.left, y = e.clientY - bounds.top
      const hits = editing.hits.map(h => ({ ...h, distance: Math.hypot(h.x - x, h.y - y) }))
        .filter(h => h.distance < Math.max(22, S)).sort((a, b) => a.distance - b.distance)
      if (!hits.length) return false
      pause()
      const nearest = hits.filter(h => h.distance === hits[0].distance)
      editing.index = nearest[(nearest.findIndex(h => h.index === editing.index) + 1) % nearest.length].index
      step(0, false)
      return true
    }
    function replacingScore(proceed) {
      // WebKit can reopen the reader in the same input turn. Retire the old
      // dialog synchronously unless an actual discard decision is pending.
      const decision = confirmLeaving()
      if (decision === true) return proceed()
      if (decision) return decision.then(accepted => { if (accepted && !closed) proceed() })
    }
    function confirmLeaving(keptTrack = null, inserting = false) {
      if (closed || discardPrompt) return false
      const pending = [score, returnPoint?.score].some(value =>
        value?.tracks.some(track => track !== keptTrack && drafts.get(track)?.dirty))
      if (!pending) return true
      pause()
      const prompt = document.createElement('dialog')
      discardPrompt = prompt
      prompt.className = 'score-discard'
      const question = document.createElement('p')
      question.textContent = inserting
        ? tr('加入新轨后将关闭乐谱，其他声部的改动不会保留。继续？',
          'Adding this track closes the score and discards edits to other parts. Continue?')
        : tr('当前改动仅用于本次预览。放弃改动并离开？', 'Discard the edits to this preview and leave?')
      prompt.append(question)
      for (const [text, result] of [[tr('继续编辑', 'Keep editing'), 'keep'], [inserting ? tr('继续加入', 'Continue') : tr('放弃改动', 'Discard edits'), 'discard']]) {
        const button = document.createElement('button')
        button.textContent = text
        button.onclick = () => prompt.close(result)
        prompt.append(button)
      }
      return new Promise(resolve => {
        prompt.onclose = () => {
          discardPrompt = null
          prompt.remove()
          const discard = prompt.returnValue === 'discard' && !closed
          if (discard && !inserting && (remembered === score || remembered === returnPoint?.score)) remembered = null
          resolve(discard)
        }
        panel.append(prompt)
        prompt.showModal()
      })
    }

    function refresh() {
      if (!score || panel.dataset.pdfView === 'original') finishEdit()
      panel.classList.toggle('ink', ink)
      panel.dataset.motion = motion
      panel.dataset.mode = mode
      ;({ colors, hi, inks } = palettesFor(ink))
      const readingPDF = panel.dataset.pdfView === 'original'
      $('nav').hidden = readingPDF
      $('#title h1').textContent = readingPDF ? pdf.file.name : score?.title || nativeTitle
      $('#title small').textContent = readingPDF
        ? tr('PDF 原谱', 'Original PDF')
        : mode === 'play'
          ? score.tracks[focus].name
          : score
            ? tr(
                '第 ' + (page + 1) + '–' + Math.min(page + 3, score.tracks.length) + ' 声部',
                'Parts ' + (page + 1) + '–' + Math.min(page + 3, score.tracks.length),
              )
            : 'Bunla ' + opts.product
      $('#empty').hidden = !!score || readingPDF
      $('#library').hidden = !score && !readingPDF
      const backLabel = returnPoint ? tr('返回原谱', 'Back to score') : tr('返回', 'Back')
      $('#back').title = backLabel
      $('#back').setAttribute('aria-label', backLabel)
      $('footer').hidden = !score
      $('#pace').hidden = !score || readingPDF
      $('#pace').disabled = usesTransport()
      $('#loop').hidden = usesTransport()
      updateLoop()
      if (mode === 'play') updateTools()
      for (const id of ['listen', 'read', 'play']) {
        $('#' + id).setAttribute('aria-pressed', id === mode)
        $('#' + id).disabled = !score
      }
      const motionName =
        mode === 'play'
          ? waiting
            ? tr('等我弹', 'Wait for me')
            : tr('跟随示范', 'Follow')
          : mode === 'read'
            ? tr('纯谱', 'Score')
            : labels[motion]
      $('#detail').hidden = mode === 'read'
      $('#detail').innerHTML = ic(mode === 'play' ? 'keys' : motion) + '<span>' + motionName + '</span>'
      $('#detail').title = motionName
      $('#detail').setAttribute('aria-label', motionName + ' · ' + tr('切换', 'Switch'))
      $('#keyboard').hidden = mode !== 'play'
      $('#group').hidden = !score || score.tracks.length <= (mode === 'play' ? 1 : 3)
      updatePlay()
      fit()
    }
    function updatePlay() {
      const toggle = $('#toggle'),
        label = playing
          ? tr('暂停', 'Pause')
          : isWaiting()
            ? tr('播放示范', 'Play demonstration')
            : tr('播放', 'Play')
      toggle.innerHTML = ic(playing ? 'toggle' : 'go')
      toggle.setAttribute('aria-label', label)
      toggle.title = label
    }
    function visible() {
      return score?.tracks.slice(page, page + 3) || []
    }
    function fit() {
      heads.clear()
      W = stage.clientWidth
      H = Math.max(1, cv.clientHeight)
      D = Math.min(devicePixelRatio || 1, 2)
      cv.width = Math.round(W * D)
      cv.height = Math.round(H * D)
      ctx.setTransform(D, 0, 0, D, 0, 0)
      cv.removeAttribute('aria-label')
      const parts = visible()
      $('#parts').replaceChildren()
      if (!score || !W) return
      if (mode === 'play') return fitPractice()
      const count = parts.length
      const spacing = Math.min(H / (count + 0.36), 320)
      rows = parts.map((_, v) => H * 0.5 + (v - (count - 1) * 0.5) * spacing)
      S = clip(Math.min((H / count) * 0.094, W * 0.027), 5, 24)
      R = clip(W * 0.045, 14, 68)
      X = clip(W * 0.088, 44, 128) + S * 3.87
      // Allow room for short values and accidentals without changing scale mid-phrase.
      const available = W - X - R
      const viewBeats = available / Math.max(36, S * 6.65)
      const measure = score.beatsPerBar
      const windowBeats =
        viewBeats >= measure ? Math.floor(viewBeats / measure) * measure : Math.max(1, Math.floor(viewBeats))
      unit = available / Math.min(end, windowBeats)
      layout = parts.map((track, v) => {
        const button = document.createElement('button')
        button.className = 'voice'
        // Keep voice targets inside the score even before ResizeObserver redraws the canvas.
        const fraction = rows[v] / H
        button.style.setProperty('--v', inks[v])
        button.style.left = 'clamp(22px, 4.4%, 64px)'
        button.style.top = fraction * 100 + '%'
        button.setAttribute('aria-label', track.name)
        button.title = track.name
        button.setAttribute('aria-pressed', focus === page + v)
        button.innerHTML = violin(v) + '<span class="roman">' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][v] + '</span>'
        button.onclick = () => choosePart(page + v)
        $('#parts').append(button)
        if (editing?.track === track) {
          const notes = editing.model.items.map((n, editIndex) => ({ ...n, editIndex }))
          return rowLayout({ notes }, v, spacing)
        }
        return rowLayout(track, v, spacing)
      })
      render()
    }
    function choosePart(index) {
      finishEdit()
      stopKeys()
      focus = focus === index && mode !== 'play' ? -1 : index
      page = Math.floor(index / 3) * 3
      if (mode === 'play') preparePractice()
      if (playing && !usesTransport()) restartSound()
      notify(focus < 0 ? tr('全部声部', 'All parts') : score.tracks[index].name)
      refresh()
    }

    // Notes remain in musical time. Both guides sample this same axis, including after a scrub.
    function lowerBound(items, value) {
      let lo = 0,
        hi = items.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (items[mid] < value) lo = mid + 1
        else hi = mid
      }
      return lo
    }
    function rowLayout(track, v, spacing, useBass) {
      const pitches = track.notes.map((n) => n.pitch).sort((a, b) => a - b)
      const bass = useBass ?? pitches[Math.floor(pitches.length / 2)] < 60
      // Middle lines are D3 (bass) and B4 (treble).
      const reference = bass ? 29 : 41
      const notes = track.notes.map((n) => {
        const p = n.pitch % 12
        const dy = reference - 7 * Math.floor(n.pitch / 12) - [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][p]
        return { ...n, dy, sharp: [1, 3, 6, 8, 10].includes(p) }
      })
      const extent = notes.reduce((m, n) => Math.max(m, Math.abs(n.dy)), 6)
      const size = Math.min(S, spacing / (extent + 3))
      const occupied = new Set()
      let lastFilled = -1
      for (const n of notes) {
        const last = barIndex(n.start + n.duration - 0.00002)
        if (last <= lastFilled) continue
        for (let i = Math.max(barIndex(n.start), lastFilled + 1); i <= last; i++) occupied.add(i)
        lastFilled = last
      }
      beamGroups(notes)
      const knots = [...new Set(notes.map((n) => n.start))]
      return {
        size,
        bass,
        notes,
        occupied,
        starts: notes.map((n) => n.start),
        knots,
        guide: rows[v] - Math.min(spacing * 0.37, Math.max(S * 3.6, size * (extent / 2 + 0.65))),
      }
    }
    // Beam adjacent, equal short values within a beat. Do not group across a
    // rest, chord, beat or bar. Durations may be slightly shortened for phrasing.
    function beamGroups(notes) {
      const level = (n) => n.rest ? 0 : (n.duration < 0.19 ? 3 : n.duration < 0.37 ? 2 : n.duration < 0.74 ? 1 : 0)
      for (let i = 0; i < notes.length; ) {
        const n = notes[i],
          flags = level(n)
        const bar = bars[barIndex(n.start)]
        const stop = bar + Math.floor(n.start - bar + 1e-5) + 1
        let j = i + 1
        if (flags && notes[i - 1]?.start !== n.start) {
          while (j < notes.length && j - i < 8) {
            const a = notes[j - 1],
              b = notes[j]
            const dt = b.start - a.start
            if (
              level(b) !== flags ||
              b.start >= stop - 1e-5 ||
              notes[j + 1]?.start === b.start ||
              dt <= 0 ||
              Math.abs(dt - a.duration) > 0.09 ||
              Math.abs(b.dy - n.dy) > 6
            )
              break
            j++
          }
        }
        if (j > i + 1) {
          const pos = notes.slice(i, j).map((n) => n.dy / 2)
          const dir = pos.reduce((x, y) => x + y, 0) < 0 ? 1 : -1
          const slope = clip((pos.at(-1) - pos[0]) * 0.33, -0.62, 0.62) / (pos.length - 1)
          const tip =
            dir * (Math.max(...pos.map((y, k) => dir * (y - k * slope))) + 2.38 + (flags - 1) * 0.29)
          for (let k = i; k < j; k++) {
            notes[k].beam = {
              dir,
              tip: tip + (k - i) * slope,
              slope,
              flags,
              until: k + 1 < j ? notes[k + 1].start : null,
            }
          }
        }
        i = j
      }
    }
    function bassClef(x, y, s, c) {
      ctx.save()
      ctx.translate(x, y - s)
      ctx.scale(s, s)
      dot(-0.9, 0.13, 0.37, c)
      dot(1.1, -0.5, 0.15, c)
      dot(1.1, 0.5, 0.15, c)
      ctx.beginPath()
      ctx.moveTo(-1.2, 0.08)
      ctx.bezierCurveTo(-1.15, -1.45, 0.78, -1.39, 0.63, 0)
      ctx.quadraticCurveTo(0.63, 1.46, -1.64, 2.31)
      ctx.bezierCurveTo(0.58, 0.92, -0.05, -1.8, -1.03, -0.27)
      fill(c)
      ctx.restore()
    }
    // Cache the costly grain, refraction and rim for the two static head
    // states of each row. Only an impacting note needs live shading.
    function glassHead(x, y, s, v, lit, hit, pulse) {
      if (hit) {
        frost(x, y, s, v, lit, true, !inScene(), pulse)
        return
      }
      const key = v * 2 + Number(lit)
      let sprite = heads.get(key)
      if (!sprite) {
        sprite = document.createElement('canvas')
        sprite.width = sprite.height = Math.ceil(5 * s * D)
        const main = ctx
        try {
          ctx = sprite.getContext('2d')
          ctx.setTransform(D, 0, 0, D, sprite.width / 2, sprite.height / 2)
          frost(0, 0, s, v, lit, false, !inScene(), 0)
        } finally {
          ctx = main
        }
        heads.set(key, sprite)
      }
      const size = sprite.width / D
      ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size)
    }
    function drawNote(n, v, x, y, s, active, practice) {
      const col = practice ? (ink ? '#e4dcff' : '#314e74') : ink ? hi[v] : inks[v]
      const stem = A(col, ink ? 0.82 : 0.84)
      const yy = y + (n.dy * s) / 2,
        dir = n.beam?.dir ?? (n.dy < 0 ? 1 : -1)
      const scale = practice ? practice.glyph : W < 500 ? 0.9 : 0.85
      const stemX = x - dir * s * 0.644 * scale * headAspect,
        tip = n.beam ? y + n.beam.tip * s : yy + dir * s * 2.58
      const age = beat - n.start
      const pulse = clip(1 - Math.abs(age) / 0.26)
      if (active && inScene() && pulse > 0)
        haze(x, yy, 2.55 * s, 2.27 * s, colors[v], pulse * (ink ? 0.33 : 0.18))
      if (n.sharp) sharp(x - 0.94 * s, yy, s * 0.62, stem)
      for (let k = 6; k <= Math.abs(n.dy); k += 2) {
        const ledger = y + (Math.sign(n.dy) * k * s) / 2
        line(x - 0.84 * s, ledger, x + 0.84 * s, ledger, stem, Math.max(0.7, s * 0.053))
      }
      if (n.duration < 3.96) {
        const width = Math.max(0.88, s * (practice ? 0.094 : 0.076))
        line(stemX, yy, stemX, tip, stem, width)
        if (n.beam?.until != null) {
          const nextX =
            (practice?.position ?? coordinate)(n.beam.until) - dir * s * 0.644 * scale * headAspect
          for (let k = 0; k < n.beam.flags; k++) {
            const a = tip - dir * s * (0.09 + 0.335 * k)
            line(
              stemX - width / 2,
              a,
              nextX + width / 2,
              a + n.beam.slope * s,
              stem,
              Math.max(1.3, (practice ? 0.316 : 0.195) * s),
            )
          }
        }
        for (let j = 0; !n.beam && j < 3 && n.duration < 0.74 / 2 ** j; j++) {
          const start = tip - dir * j * 0.47 * s
          ctx.beginPath()
          ctx.moveTo(stemX, start)
          ctx.bezierCurveTo(
            stemX + 0.32 * s,
            start - dir * 0.57 * s,
            stemX + 1.24 * s,
            start - dir * 0.79 * s,
            stemX + 0.75 * s,
            start - dir * 1.6 * s,
          )
          ctx.quadraticCurveTo(stemX + s, start - dir * 0.77 * s, stemX, start - dir * 0.45 * s)
          fill(stem)
        }
      }
      if ([0.75, 1.5, 3].some((d) => Math.abs(n.duration - d) < 0.015))
        dot(x + 0.86 * s, yy - (n.dy % 2 === 0 ? 0.35 : 0) * s, s * 0.11, stem)
      const hit = active && age >= -0.015 && age < Math.min(0.34, n.duration)
      if (practice) {
        const current = practice.state === 'current'
        const size = s * scale
        if (n.duration >= 1.96) {
          const hue = current
            ? ink
              ? '#8affdf'
              : '#018478'
            : practice.state === 'next'
              ? ink
                ? '#c5a8ff'
                : '#6c41ad'
              : stem
          if (current) haze(x, yy, s * 2.4, s * 1.6, hue, 0.36)
          ctx.beginPath()
          ctx.ellipse(x, yy, size * 0.55, size * 0.36, -0.382, 0, TAU)
          pen(hue, size * 0.148)
        } else {
          const key = practice.state + ':' + size
          if (!heads.has(key)) {
            const sprite = document.createElement('canvas')
            sprite.width = sprite.height = Math.ceil(5.6 * size * D)
            const g = sprite.getContext('2d')
            g.setTransform(D, 0, 0, D, sprite.width / 2, sprite.height / 2)
            follow.stone(
              g,
              0,
              0,
              size,
              current,
              practice.state === 'past',
              practice.state === 'next',
              !ink,
              D,
            )
            if (heads.size > 80) heads.clear()
            heads.set(key, sprite)
          }
          const sprite = heads.get(key),
            w = sprite.width / D
          ctx.drawImage(sprite, x - w / 2, yy - w / 2, w, w)
        }
        return
      }
      if (n.duration >= 1.96) {
        ctx.save()
        ctx.translate(x, yy)
        ctx.scale(headAspect, 1)
        ctx.beginPath()
        ctx.ellipse(0, 0, s * 0.66 * scale, s * 0.416 * scale, -0.34, 0, TAU)
        pen(hit ? col : stem, s * 0.165)
        ctx.restore()
      } else {
        glassHead(x, yy, s * scale, v, active && age >= -0.015, hit, pulse)
      }
    }
    function trail(row, v, x) {
      const { knots, size: s, guide: y } = row
      const last = knots[knots.length - 1]
      const at = (p) => {
        if (p <= knots[0] || p >= last || reduce.matches) return y
        const i = lowerBound(knots, p)
        const local = knots.slice(Math.max(0, i - 2), i + 2)
        return (
          y - arcLift(p, local) * Math.min(1.32 * s, (knots[i] - knots[i - 1]) * unit * 0.48, (y - 2) * 0.62)
        )
      }
      const color = ink ? colors[v] : inks[v]
      const radius = clip(s * 0.32, 2.8, 6.2)
      if (!reduce.matches) {
        const tail = Math.min(s * 6.85, unit * 1.65, x - X)
        ctx.beginPath()
        for (let j = 0; j <= 42; j++) {
          const dx = tail * (j / 42 - 1)
          ctx.lineTo(x + dx, at(beat + dx / unit))
        }
        if (tail > 0)
          pen(
            grad(x - tail, y, x, y, [
              [0, A(color, 0)],
              [0.55, A(color, 0.48)],
              [1, color],
            ]),
            clip(s * 0.095, 1.1, 2.2),
          )
      }
      const cy = at(beat)
      haze(x, cy, radius * 4, radius * 4, color, 0.42)
      dot(
        x,
        cy,
        radius,
        grad(x, cy - radius, x, cy + radius, [
          [0, '#ffffff'],
          [0.52, ink ? hi[v] : color],
          [1, color],
        ]),
      )
    }
    const span = () => (W - X - R) / unit
    const coordinate = (p) => X + (p - clipStart) * unit
    let bars = []
    function barIndex(t) {
      return clip(lowerBound(bars, t + 0.00001) - 1, 0, bars.length - 1)
    }
    function render() {
      if (!score || closed) return
      if (!W || !layout || !H) return drawProgress()
      if (mode === 'play') {
        ctx.clearRect(0, 0, W, H)
        return drawPractice()
      }
      const scene = inScene()
      // A constant camera speed keeps the cursor moving evenly, including across bar boundaries.
      clipStart = drag ? drag.origin : Math.max(0, end - span()) * (beat / end)
      const x = coordinate(beat)
      ctx.clearRect(0, 0, W, H)
      const mark = ink ? '#e4dcff' : '#475d80'
      const firstBar = barIndex(clipStart)
      const focused = focus < 0 ? -1 : focus - page
      const guide = scene ? motion : 'line'
      const top = layout[0].guide,
        base = Math.min(H, rows.at(-1) + 4.1 * S)
      if (guide === 'line') softColumn(x, top, base, S, scene)
      layout.forEach((row, v) => {
        const { size: s, notes, starts } = row
        const y = rows[v],
          active = focused < 0 || focused === v
        const glyph = ink ? hi[v] : inks[v]
        ctx.save()
        if (!active) ctx.globalAlpha = 0.46
        const left = X - 3.8 * S
        for (let j = -2; j <= 2; j++)
          line(
            left,
            y + j * s,
            W - R * 0.43,
            y + j * s,
            A(mark, scene ? 0.39 : 0.61),
            clip(s * 0.06, 0.72, 1.22),
          )
        ;(row.bass ? bassClef : clef)(X - 2.27 * S, y, Math.min(s, 0.91 * S), A(glyph, 0.93))
        ctx.beginPath()
        ctx.rect(X - S, 0, W - R * 0.43 - X + S, H)
        ctx.clip()
        for (let b = firstBar; b < bars.length && bars[b] <= clipStart + span(); b++) {
          const bx = coordinate(bars[b])
          if (bx > X + S) line(bx, y - 2 * s, bx, y + 2 * s, A(mark, 0.35), 1)
          if (!row.occupied.has(b)) {
            const center = coordinate((bars[b] + (bars[b + 1] ?? end)) / 2)
            ctx.fillStyle = A(glyph, 0.67)
            ctx.fillRect(center - 0.65 * s, y - s, s * 1.3, s * 0.47)
          }
          if (v === 0 && !scene && bx >= X)
            label(b + 1, bx, y - 3.03 * s, clip(0.68 * s, 9, 13), A(mark, 0.83))
        }
        const a = Math.max(0, lowerBound(starts, clipStart - S / unit) - 1),
          b = lowerBound(starts, clipStart + span() + (2 * S) / unit)
        for (let k = a; k < b; k++) if (!notes[k].rest) drawNote(notes[k], v, coordinate(notes[k].start), y, s, active)
        if (editing && focused === v) markEdits(row, y, s, glyph)
        if (scene && guide === 'jump') trail(row, v, x)
        ctx.restore()
      })
      if (guide === 'line') dot(x, top, S * 0.19, ink ? '#e4fbf7' : '#3d9595')
      drawProgress()
    }
    const formatTime = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
    const setText = (node, value) => {
      if (node.textContent !== value) node.textContent = value
    }
    function drawProgress() {
      const fraction = clip(beat / end)
      range.value = Math.round(fraction * 10000)
      $('.pos').style.width = $('.dot').style.left = fraction * 100 + '%'
      setText($('#elapsed'), formatTime((beat * 60) / bpm))
      setText($('#total'), formatTime((end * 60) / bpm))
      const bar = barIndex(beat) + 1
      setText($('#bar'), tr('第 ' + bar + ' / ' + bars.length + ' 小节', 'Bar ' + bar + ' / ' + bars.length))
      setText($('#pace span'), Math.round(bpm) + ' BPM')
    }

    const followsProject = () => !!opts.transport && !imported && !!original
    const usesTransport = () => followsProject() && mode !== 'play'
    const isWaiting = () => mode === 'play' && waiting
    function setPlaying(next) {
      if (playing !== next) {
        playing = next
        updatePlay()
      }
    }
    function voice(pitch, down, velocity = 96) {
      const count = voices.get(pitch) || 0
      if (down) {
        if (!count) opts.sound?.(pitch, true, velocity)
        voices.set(pitch, count + 1)
      } else if (count === 1) {
        voices.delete(pitch)
        opts.sound?.(pitch, false, 0)
      } else if (count > 1) voices.set(pitch, count - 1)
    }
    function stopKeys() {
      for (const pitch of voices.keys()) opts.sound?.(pitch, false, 0)
      voices.clear()
      pointers.clear()
      held.clear()
      received.clear()
      opts.silence?.()
    }
    function plan() {
      events = []
      for (const [i, track] of score.tracks.entries()) {
        if (focus !== -1 && i !== focus) continue
        for (const n of track.notes) {
          events.push({ at: n.start, n, down: true }, { at: n.start + n.duration, n, down: false })
        }
      }
      events.sort((a, b) => a.at - b.at || Number(a.down) - Number(b.down))
      nextEvent = 0
    }
    function catchUp() {
      while (nextEvent < events.length && events[nextEvent].at <= beat + 1e-7) {
        const { n, down } = events[nextEvent++]
        voice(n.pitch, down, n.velocity)
      }
    }
    function rewindPreview() {
      // Unwind the demo's ownership only. A player can hold a key across a loop.
      const down = new Map()
      for (const press of pointers.values())
        if (press.sounding) down.set(press.pitch, 1 + (down.get(press.pitch) || 0))
      for (const [pitch, count] of voices) {
        for (let i = down.get(pitch) || 0; i < count; i++) voice(pitch, false)
      }
      restartSound()
    }
    function restartSound() {
      plan()
      while (nextEvent < events.length && events[nextEvent].at < beat) {
        const { n, down } = events[nextEvent++]
        if (down && n.start + n.duration > beat) voice(n.pitch, true, n.velocity)
      }
      catchUp()
      lastTick = performance.now()
    }
    function sync(position, running, tempo) {
      if (closed || !Number.isFinite(position)) return
      if (clock.playing && running && position === clock.beat && tempo === clock.bpm) return
      const now = performance.now()
      // Keep small delivery jitter out of the native playhead. Large discontinuities,
      // pauses and explicit seeks must be visible immediately.
      const error = estimatedBeat(now) - position
      clock.correction = clock.playing && running && Math.abs(error) < clock.bpm / 1200 ? error : 0
      clock.beat = position
      clock.time = now
      clock.playing = !!running
      if (tempo > 0 && Number.isFinite(tempo)) clock.bpm = tempo
      if (usesTransport() && !drag) readClock(clock.time)
    }
    function estimatedBeat(now) {
      if (!clock.playing) return clock.beat
      const elapsed = clip(now - clock.time, 0, 200)
      return clock.beat + (elapsed * clock.bpm) / 60000 + clock.correction * Math.exp(-elapsed / 80)
    }
    function readClock(now) {
      const native = !opts.transport.read
      const source = native ? clock : opts.transport.read()
      const before = beat
      beat = clip(native ? estimatedBeat(now) : source.beat, 0, end)
      bpm = source.bpm || score.bpm
      setPlaying(!!source.playing)
      if (before !== beat) render()
    }
    let operation = 0
    function pause() {
      operation++
      if (playing) saveStudy()
      if (usesTransport()) {
        clock.playing = false
        opts.transport.pause()
      } else stopKeys()
      setPlaying(false)
    }
    function locate(to) {
      const position = clip(to, 0, end)
      if (practiceLoop && (position < practiceLoop.start || position >= practiceLoop.end)) {
        practiceLoop = null
        lap = 0
        updateLoop()
      }
      beat = position
      if (usesTransport()) {
        clock.beat = beat
        clock.correction = 0
        clock.time = performance.now()
        opts.transport.seek(beat)
      } else {
        stopKeys()
        if (isWaiting()) readyGroup()
        else if (playing) restartSound()
      }
      saveStudy()
      render()
    }
    async function toggle() {
      if (!score) return
      if (isWaiting()) {
        waiting = false
        received.clear()
        refresh()
      }
      if (playing) {
        pause()
        return
      }
      const ticket = ++operation
      try {
        if (beat >= end - 0.00001) locate(0)
        if (usesTransport()) {
          await opts.transport.play()
          return
        }
        await opts.ready?.()
        if (ticket !== operation || closed) return
        stopKeys()
        restartSound()
        setPlaying(true)
      } catch (error) {
        pause()
        fail(error)
      }
    }
    function tick(now) {
      if (closed) return
      if (score && !drag) {
        if (usesTransport()) {
          if (opts.transport.read || clock.playing) readClock(now)
        } else if (playing) {
          const delta = Math.max(0, now - lastTick)
          lastTick = now
          beat += (delta * bpm) / 60000
          if (practiceLoop && beat >= practiceLoop.end) {
            lap++
            beat =
              practiceLoop.start + ((beat - practiceLoop.start) % (practiceLoop.end - practiceLoop.start))
            rewindPreview()
          } else if (beat >= end) {
            if (loop && mode !== 'play') locate(beat % end)
            else {
              beat = end
              pause()
            }
          } else if (delta > 150) {
            rewindPreview()
          } else catchUp()
          render()
        }
      }
      fr = requestAnimationFrame(tick)
    }
    function mount(value, isImport) {
      finishEdit()
      practiceLoop = null
      score = value
      imported = isImport
      focus = -1
      page = 0
      beat = 0
      mode = 'listen'
      bpm = score.bpm
      drag = null
      opts.onPractice?.(false)
      if (score.barStarts?.length > 1) {
        bars = score.barStarts.slice(0, -1)
        end = score.barStarts.at(-1)
      } else {
        bars = Array.from({ length: score.bars }, (_, i) => i * score.beatsPerBar)
        end = score.bars * score.beatsPerBar
      }
      refresh()
      if (usesTransport()) {
        readClock(performance.now())
        render()
      }
      if (score.warnings?.length) notify(String(score.warnings[0]))
    }
    async function importScore(file) {
      const ticket = ++loadToken
      pdf?.cancel()
      if (pdf && /\.pdf$/i.test(file.name)) return pdf.open(file)
      if (!returnPoint && pdf?.file && /\.(mxl|xml|musicxml)$/i.test(file.name)) return pdf.pair(file, true)
      try {
        if (file.size > 8388608) throw Error(tr('请选择 8 MB 以内的乐谱。', 'Choose a score up to 8 MB.'))
        let parsed = await opts.parseFile?.(file)
        if (!parsed && /\.json$/i.test(file.name)) {
          try {
            parsed = JSON.parse(await file.text())
          } catch {
            throw Error()
          }
        }
        const raw = parsed || (await globalThis.BunlaScoreFiles.read(file, zh))
        if (raw?.kind === 'bunla.play.take' && opts.addTake) {
          if (closed || ticket !== loadToken) return
          if (file.size > 1048576) throw Error(tr('演奏文件不能超过 1 MB。', 'Choose a take up to 1 MB.'))
          pause()
          if (await opts.addTake(raw)) close()
          return
        }
        const value = normalized(raw)
        if (closed || ticket !== loadToken) return
        pause()
        clearReturnPoint()
        pdf?.close()
        if (opts.product === 'Play') remembered = value
        mount(value, true)
      } catch (error) {
        if (!closed && ticket === loadToken) fail(error)
      }
    }
    function switchMode(next) {
      if (!score || next === mode) return
      finishEdit()
      if (next === 'play' || mode === 'play') {
        pause()
        if (next === 'play') {
          if (focus < 0) focus = page
          waiting = true
          preparePractice()
        } else {
          practiceLoop = null
          if (followsProject()) opts.transport.seek(beat)
        }
        opts.onPractice?.(next === 'play')
      }
      mode = next
      refresh()
      if (usesTransport()) readClock(performance.now())
    }
    function changeMotion(next) {
      motion = next
      save()
      if (score && mode !== 'listen') switchMode('listen')
      else refresh()
    }
    // Practice is a view of one selected part. The project clock stays paused
    // until the user leaves practice, even when the local demonstration plays.
    const follow = globalThis.BunlaScoreFollow
    const noteName = (pitch) =>
      ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][pitch % 12] +
      (Math.floor(pitch / 12) - 1)
    const board = follow.createBoard(root, tr, noteName)
    let kind = null,
      layer = 2,
      expanded = true,
      hint = true,
      fade = false
    let phrases = [],
      groupStarts = [],
      practiceRows = [],
      pages = [],
      density = [],
      practiceLoop = null,
      lap = 0
    const layerNames = [
      tr('隐藏音名', 'Hide names'),
      tr('落点音名', 'Targets'),
      tr('乐句音名', 'Phrase'),
      tr('全部音名', 'All notes'),
    ]
    function setLayer(value) {
      layer = value
      updateTools()
      showKeys()
    }
    function updateTools() {
      const isG = kind === 'guitar'
      const name = isG ? tr('吉他', 'Guitar') : tr('钢琴', 'Piano')
      $('#instrument').innerHTML = ic(isG ? 'guitar' : 'keys') + '<span>' + name + '</span>' + ic('down')
      $('#instrument').setAttribute('aria-label', tr('切换乐器 · ', 'Instrument · ') + name)
      $('#names span').textContent = layerNames[layer]
      $('#names').title = layerNames[layer] + ' (N)'
      $('#names').setAttribute('aria-label', $('#names').title)
      $('#names').dataset.layer = layer
      $('#hint').setAttribute('aria-pressed', hint)
      $('#hint').hidden = $('#names').hidden = !expanded
      $('#fold').setAttribute('aria-expanded', expanded)
      $('#fold').setAttribute(
        'aria-label',
        expanded ? tr('收起乐器', 'Collapse instrument') : tr('展开乐器', 'Expand instrument'),
      )
      $('#keyboard').classList.toggle('folded', !expanded)
      $('#cues').hidden = !expanded
      $('#bed').hidden = !expanded
      $('#ruler').hidden = !expanded || !isG
    }
    function selectInstrument(value) {
      releasePointers()
      kind = value
      expanded = true
      saveStudy()
      updateTools()
      fit()
    }
    $('#fold').onclick = () => {
      releasePointers()
      expanded = !expanded
      updateTools()
      fit()
    }
    $('#shift').onclick = () => selectInstrument('piano')
    $('#hint').onclick = () => {
      hint = !hint
      updateTools()
      render()
    }
    function preparePractice() {
      const track = score.tracks[focus]
      if (!kind)
        kind =
          opts.instrument === 'guitar' ||
          ['guitar', 'nylon', 'overdrive', 'distortion'].includes(track.voice) ||
          track.notes.some((n) => n.string)
            ? 'guitar'
            : 'piano'
      const groups = new Map()
      for (const n of track.notes) {
        if (!groups.has(n.start)) groups.set(n.start, [])
        groups.get(n.start).push(n)
      }
      density = bars.map(() => 0)
      phrases = bars.map(() => new Set())
      pattern = Array.from(groups, ([start, notes]) => {
        const bar = barIndex(start)
        density[bar]++
        const pitches = new Set(notes.map((n) => n.pitch))
        for (const p of pitches) phrases[bar].add(p)
        return { start, bar, pitches, notes, until: Math.max(...notes.map((n) => start + n.duration)) }
      })
      groupStarts = pattern.map((g) => g.start)
      practiceLoop = null
      lap = 0
      readyGroup()
    }
    function readyGroup() {
      practiceIndex = lowerBound(groupStarts, beat - 1e-6)
      received.clear()
      if (!waiting) return
      if (practiceLoop && (!pattern[practiceIndex] || pattern[practiceIndex].start >= practiceLoop.end))
        practiceIndex = practiceLoop.index
      if (practiceIndex >= pattern.length) practiceIndex = 0
      beat = pattern[practiceIndex].start
    }
    function practiceFrame() {
      const index = waiting && !drag ? practiceIndex : lowerBound(groupStarts, beat + 1e-7) - 1
      const group = pattern[index]
      let active = group && beat < group.until ? group : null
      if (active && !waiting && group.pitches.size > 1) {
        const notes = group.notes.filter((n) => n.start + n.duration > beat)
        if (notes.length !== group.notes.length) {
          if (group.sounding?.notes.length !== notes.length) {
            const pitches = new Set(notes.map((n) => n.pitch))
            const places = (group.places ??= follow.guitarPositions(group.notes)).filter((p) =>
              pitches.has(p.pitch),
            )
            group.sounding = { start: group.start, notes, pitches, places }
          }
          active = group.sounding
        }
      }
      let after = pattern[index + 1]
      if (practiceLoop && (!after || after.start >= practiceLoop.end)) after = pattern[practiceLoop.index]
      const quiet = !!practiceLoop && fade && lap > 1
      const next = hint && (!practiceLoop || !fade || lap < 1) ? after : null
      return { active, next, quiet }
    }
    function showKeys() {
      if (mode !== 'play' || !expanded || !score) return
      const frame = practiceFrame()
      for (const group of [frame.active, frame.next]) {
        if (group && !group.places) group.places = follow.guitarPositions(group.notes)
      }
      board.update({ ...frame, kind, layer, phrase: phrases[barIndex(beat)], held, received, ratio: D })
    }
    function releasePointers() {
      for (const id of pointers.keys()) keyUp(id)
    }
    function loopLabel({ first, count }) {
      const span = count === 1 ? String(first + 1) : first + 1 + '–' + (first + count)
      return tr('循环第 ' + span + ' 小节', (count === 1 ? 'Loop bar ' : 'Loop bars ') + span)
    }
    function updateLoop() {
      const button = $('#loop')
      const repeating = mode === 'play' ? !!practiceLoop : loop
      button.classList.toggle('on', repeating)
      button.setAttribute('aria-pressed', repeating)
      button.title = mode === 'play' && practiceLoop ? loopLabel(practiceLoop) : tr('循环', 'Repeat')
      button.setAttribute('aria-label', button.title)
    }
    // Written bars are inclusive in the editor, but the beat at the next bar
    // belongs to the next passage. Pickups can be shorter than a full measure.
    function sectionAt(first, count) {
      if (!Number.isInteger(first) || !Number.isInteger(count) || first < 0 ||
          first >= bars.length || first + count > bars.length)
        return { error: tr('请输入 1 到 ' + bars.length + ' 之间的整数。', 'Enter whole numbers from 1 to ' + bars.length + '.') }
      if (count < 1)
        return { error: tr('结束小节不能早于起始小节。', 'The last bar must be at or after the first.') }
      const start = bars[first], stop = bars[first + count] ?? end
      const index = lowerBound(groupStarts, start)
      if (!pattern[index] || pattern[index].start >= stop)
        return { error: tr('这段没有可练习的音符', 'No notes in this passage') }
      return { first, count, start, end: stop, index }
    }
    function setSection(count, first = barIndex(beat)) {
      if (count === 0) {
        practiceLoop = null
        lap = 0
        saveStudy()
        refresh()
        return
      }
      const section = sectionAt(first, count)
      if (section.error) return notify(section.error)
      practiceLoop = section
      lap = 0
      locate(section.start)
      refresh()
    }
    function editLoop() {
      if (handoff || mode !== 'play') return
      const progress = [...received], source = score
      pause()
      // A cancelled edit must keep pitches already accepted in a chord.
      for (const pitch of progress) received.add(pitch)
      showKeys()
      const first = practiceLoop?.first ?? barIndex(beat)
      const sheet = document.createElement('dialog')
      sheet.className = 'repertoire study-share loop-range'
      sheet.setAttribute('aria-labelledby', 'loop-title')
      const row = id => '<div class="loop-endpoint"><label for="' + id + '"></label><div class="bar-step">' +
        '<button type="button">−</button><input class="rp-input" id="' + id + '" type="number" ' +
        'min="1" step="1" required inputmode="numeric" aria-describedby="loop-preview">' +
        '<button type="button">+</button></div></div>'
      sheet.innerHTML = '<div class="rp-head"><h2 class="rp-title" id="loop-title"></h2><span></span></div>' +
        '<form novalidate>' + row('loop-a') + row('loop-b') + '<p id="loop-preview" role="status"></p>' +
        '<div class="study-actions"><button type="button"></button><button type="submit"></button></div></form>'
      const get = selector => sheet.querySelector(selector)
      get('h2').textContent = tr('A–B 循环', 'A–B loop')
      get('.rp-head span').textContent = tr('第 1–' + bars.length + ' 小节', 'Bars 1–' + bars.length)
      function endpoint(id, label, bar) {
        const field = get(id), less = field.previousElementSibling, more = field.nextElementSibling
        field.max = bars.length
        field.value = bar
        get('label[for="' + field.id + '"]').textContent = label
        less.setAttribute('aria-label', label + tr('减一', ' minus one'))
        more.setAttribute('aria-label', label + tr('加一', ' plus one'))
        less.onclick = () => { field.stepDown(); preview() }
        more.onclick = () => { field.stepUp(); preview() }
        field.oninput = preview
        return () => {
          const valid = field.validity.valid && /^\d+$/.test(field.value)
          const value = field.valueAsNumber
          less.disabled = !valid || value <= 1
          more.disabled = !valid || value >= bars.length
          field.setAttribute('aria-invalid', !valid)
          return valid ? value : NaN
        }
      }
      const start = endpoint('#loop-a', tr('A 起始小节', 'A · First bar'), first + 1)
      const finish = endpoint('#loop-b', tr('B 结束小节', 'B · Last bar'), first + (practiceLoop?.count ?? 1))
      const [cancel, submit] = sheet.querySelectorAll('.study-actions button')
      cancel.textContent = tr('取消', 'Cancel')
      submit.textContent = tr('应用循环', 'Apply loop')
      function preview() {
        const a = start(), b = finish()
        const section = sectionAt(a - 1, b - a + 1)
        submit.disabled = !!section.error
        get('#loop-preview').textContent = section.error ?? loopLabel(section)
        return section
      }
      function finishEditing() {
        sheet.close()
        sheet.remove()
        handoff = null
        if (!closed) $('#loop').focus()
      }
      cancel.onclick = finishEditing
      sheet.oncancel = event => {
        event.preventDefault()
        finishEditing()
      }
      sheet.onkeydown = event => event.stopPropagation()
      get('form').onsubmit = event => {
        event.preventDefault()
        const section = preview()
        if (section.error) return
        finishEditing()
        if (!closed && mode === 'play' && score === source) setSection(section.count, section.first)
      }
      preview()
      panel.append(sheet)
      handoff = sheet
      sheet.showModal()
      if (matchMedia('(pointer: fine)').matches) {
        get('#loop-a').focus()
        get('#loop-a').select()
      }
    }
    let firstBars = []
    function fitPractice() {
      const w = W - 2 * inset()
      const track = score.tracks[focus]
      // A part spanning both hands needs a grand staff. Never force a
      // second staff for the sake of filling an empty line.
      const split = track.notes.some((n) => n.pitch < 53) && track.notes.some((n) => n.pitch >= 64)
      pages = follow.followLayout(w, H / (split ? 1.82 : 1), density)
      firstBars = pages.map((p) => p[0].first)
      const spacing = H / (split ? 2 : 1) / Math.max(1, ...pages.map((p) => p.length))
      S = clip(Math.min(spacing / 9.42, w / 20), 4, 19.5)
      layout = split
        ? [false, true].map((bass, i) =>
            rowLayout({ notes: track.notes.filter((n) => (n.pitch < 60) === bass) }, i, spacing, bass),
          )
        : [rowLayout(track, 0, spacing)]
      render()
    }
    const inset = () => clip(W * 0.025, 10, 40)
    function drawPractice() {
      const currentBar = barIndex(beat)
      const pageBar = drag?.sheetBar ?? currentBar
      const sheet = pages[lowerBound(firstBars, pageBar + 1) - 1]
      if (!sheet) return
      const first = sheet[0].first + 1,
        last = sheet.at(-1).first + sheet.at(-1).count
      const description = tr('第 ' + first + ' 至 ' + last + ' 小节', 'Bars ' + first + ' to ' + last)
      if (cv.getAttribute('aria-label') !== description) cv.setAttribute('aria-label', description)
      const { active, next, quiet } = practiceFrame()
      const spacing = H / sheet.length / layout.length
      const left = inset(),
        right = W - left
      const mark = ink ? '#e3def9' : '#355270'
      // Allocate ledger space only where it is needed. All systems on this
      // page use one staff size, even when one bar reaches deep into the bass.
      const margins = layout.map(({ notes, starts }) => {
        let above = 4.45,
          below = 4.45
        const stop = lowerBound(starts, bars[last] ?? end)
        for (let j = lowerBound(starts, bars[first - 1]); j < stop; j++) {
          above = Math.max(above, 1.05 - notes[j].dy / 2)
          below = Math.max(below, 1.05 + notes[j].dy / 2)
        }
        return { above, below }
      })
      const room = margins.reduce((sum, m) => sum + m.above + m.below, 0)
      const s = Math.min(
        S,
        (spacing * layout.length) / room,
        (right - left) / (Math.max(...sheet.map((r) => r.count)) * 16.2 + 6),
      )
      const spare = (spacing * layout.length - room * s) / layout.length
      const staffGap = layout.length === 2 ? (margins[0].below + margins[1].above) * s + spare : 0
      practiceRows = sheet.map(({ first, count }, i) => {
        const selected = currentBar >= first && currentBar < first + count
        const signature = first === 0 ? score.meter : null
        const from = left + (signature ? 6 : 4.25) * s
        const width = (right - from) / count
        const pad = Math.min(width * 0.18, 1.55 * s)
        const spanAt = (b) => (bars[b + 1] ?? end) - bars[b]
        const xAt = (b, t) =>
          from + (b - first) * width + pad + ((width - pad * 1.55) * (t - bars[b])) / spanAt(b)
        // Ease the bar margin into the final interval so the cursor crosses
        // a bar line without jumping and still lands on each onset.
        const stop = bars[currentBar + 1] ?? end
        const lastOnset = groupStarts[lowerBound(groupStarts, stop) - 1] ?? 0
        const margin = currentBar < first + count - 1 ? 1.55 * pad : 0
        const x =
          xAt(currentBar, beat) +
          margin *
            clip(
              (beat - Math.max(bars[currentBar], lastOnset)) / (stop - Math.max(bars[currentBar], lastOnset)),
            )
        const topY = spacing * i * layout.length + margins[0].above * s + spare / 2
        if (layout.length === 2) line(left, topY - 2 * s, left, topY + staffGap + 2 * s, A(mark, 0.6))
        for (const [part, { notes, starts, bass, occupied }] of layout.entries()) {
          const y = topY + part * staffGap
          if (selected) {
            const top = y - 4.12 * s
            haze(x, y, s * 1.38, s * 4.55, ink ? '#6dffe3' : '#24ac9b', 0.2)
            line(
              x,
              top,
              x,
              y + 4.1 * s,
              grad(x, top, x, y + 4.1 * s, [
                [0, ink ? '#eafffd' : '#038579'],
                [1, '#72f9e300'],
              ]),
              Math.max(0.95, s * 0.074),
            )
            dot(x, top, s * 0.16, ink ? '#dcfff9' : '#077d74')
          }
          const rails = grad(left, 0, right, 0, [
            [0, A(mark, 0.08)],
            [0.04, A(mark, selected ? 0.52 : 0.38)],
            [0.96, A(mark, selected ? 0.52 : 0.38)],
            [1, A(mark, 0.18)],
          ])
          for (let j = -2; j <= 2; j++)
            line(left, y + j * s, right, y + j * s, rails, Math.max(0.7, s * 0.058))
          ;(bass ? bassClef : clef)(left + 2.08 * s, y + (bass ? 0 : 0.49 * s), s * 0.84, A(mark, 0.94))
          if (signature) {
            const [upper, lower] = signature.split('/')
            label(upper, from - 1.4 * s, y - s, 1.98 * s, mark, 680)
            label(lower, from - 1.4 * s, y + s, 1.98 * s, mark, 680)
          }
          for (let b = first; b < first + count; b++) {
            const bx = from + (b - first) * width
            if (practiceLoop && bars[b] >= practiceLoop.start && bars[b] < practiceLoop.end)
              line(bx + 2, y + 3.45 * s, bx + width - 2, y + 3.45 * s, ink ? '#81efd7' : '#149c90', 2)
            if (b > first && part === 0)
              line(bx, topY - 2 * s, bx, topY + staffGap + 2 * s, A(mark, 0.45), 0.98)
            if (part === 0)
              label(
                String(b + 1).padStart(2, '0'),
                bx + s * 0.24,
                y - 3.15 * s,
                clip(s * 0.72, 9, 13),
                b === currentBar ? (ink ? '#8cffdf' : '#01796e') : A(mark, 0.75),
                570,
              )
            if (!occupied.has(b)) {
              ctx.fillStyle = A(mark, 0.66)
              ctx.fillRect(bx + width * 0.5 - s * 0.65, y - s, s * 1.3, s * 0.47)
            }
            const a = lowerBound(starts, bars[b]),
              z = lowerBound(starts, bars[b + 1] ?? end)
            const position = (t) => xAt(b, t)
            // Reduce only the glyphs for dense subdivisions, retaining the staff pitch grid.
            const glyph = clip((width - pad * 1.55) / Math.max(1, density[b]) / s / 1.48, 0.38, 1)
            for (let k = a; k < z; k++) {
              const n = notes[k],
                now = !quiet && n.start === active?.start && beat < n.start + n.duration
              const state = now
                ? 'current'
                : n.start === next?.start
                  ? 'next'
                  : n.start < beat
                    ? 'past'
                    : 'idle'
              drawNote(n, 0, position(n.start), y, s, true, { state, glyph, position })
            }
          }
          if (part === 0) line(right, topY - 2 * s, right, topY + staffGap + 2 * s, A(mark, 0.55))
        }
        return { first, count, from, width, pad }
      })
      showKeys()
      drawProgress()
    }
    function hitBeat(e) {
      const box = cv.getBoundingClientRect()
      const r =
        practiceRows[
          clip(Math.floor(((e.clientY - box.top) * practiceRows.length) / H), 0, practiceRows.length - 1)
        ]
      const x = e.clientX - box.left - r.from
      const n = clip(Math.floor(x / r.width), 0, r.count - 1)
      const b = r.first + n
      const t =
        bars[b] +
        clip((x - n * r.width - r.pad) / (r.width - r.pad * 1.55)) * ((bars[b + 1] ?? end) - bars[b])
      const k = lowerBound(groupStarts, t)
      const closest = groupStarts[k] === undefined || t - groupStarts[k - 1] < groupStarts[k] - t ? k - 1 : k
      return pattern[closest]?.bar === b ? groupStarts[closest] : t
    }
    function input(pitch, down = true) {
      if (closed || closePicker || handoff?.open || addingStudy || mode !== 'play') return
      if (!down) {
        held.delete(pitch)
        showKeys()
        return
      }
      if (held.has(pitch)) return
      held.add(pitch)
      if (isWaiting()) {
        const group = pattern[practiceIndex]
        if (!group) return
        if (group.pitches.has(pitch)) received.add(pitch)
        else notify(tr('请弹奏 ', 'Play ') + [...group.pitches].map(noteName).join(' · '))
        if (received.size === group.pitches.size) {
          received.clear()
          $('#msg').hidden = true
          practiceIndex++
          if (practiceLoop && (!pattern[practiceIndex] || pattern[practiceIndex].start >= practiceLoop.end)) {
            practiceIndex = practiceLoop.index
            lap++
          }
          if (practiceIndex < pattern.length) beat = pattern[practiceIndex].start
          else {
            beat = end
            notify(tr('本轮完成 · 点上一小节再练', 'Complete · Go back a bar to repeat'))
          }
          saveStudy()
          render()
        }
      }
      showKeys()
    }
    const keyboard = $('#keyboard')
    function keyDown(pitch, id) {
      if (pointers.has(id) || mode !== 'play') return
      // Reused pointer IDs must not revive a press released while audio
      // was starting or release the demo voice on the same pitch.
      const press = { pitch, sounding: false }
      pointers.set(id, press)
      input(pitch, true)
      Promise.resolve(opts.ready?.())
        .then(() => {
          if (pointers.get(id) !== press) return
          voice(pitch, true)
          press.sounding = true
        })
        .catch((error) => {
          if (pointers.get(id) === press) fail(error)
        })
    }
    function keyUp(id) {
      const press = pointers.get(id)
      if (!press) return
      pointers.delete(id)
      if (press.sounding) voice(press.pitch, false)
      if (![...pointers.values()].some((p) => p.pitch === press.pitch)) input(press.pitch, false)
    }
    keyboard.onpointerdown = (e) => {
      const k = e.target.closest('[data-pitch]')
      if (!k || e.button !== 0) return
      e.preventDefault()
      keyboard.setPointerCapture(e.pointerId)
      keyDown(+k.dataset.pitch, e.pointerId)
    }
    keyboard.onpointerup =
      keyboard.onpointercancel =
      keyboard.onlostpointercapture =
        (e) => keyUp(e.pointerId)
    keyboard.onclick = (e) => {
      if (e.detail !== 0 || !e.target.dataset.pitch) return
      const id = Symbol('keyboard')
      keyDown(+e.target.dataset.pitch, id)
      setTimeout(() => keyUp(id), 120)
    }

    function dismiss() {
      popup.hidden = $('#veil').hidden = true
    }
    function menu(anchor) {
      popup.replaceChildren()
      popup.hidden = $('#veil').hidden = false
      popup.style.top = anchor.getBoundingClientRect().bottom + 8 + 'px'
      popup.style.maxHeight = 'calc(100% - ' + (anchor.getBoundingClientRect().bottom + 24) + 'px)'
      popup.style.bottom = ''
      popup.style.left = ''
      popup.style.right = 'var(--gutter)'
      function section(text) {
        const heading = document.createElement('strong')
        heading.textContent = text
        popup.append(heading)
      }
      function item(icon, title, action, active, token) {
        const b = document.createElement('button')
        b.type = 'button'
        if (token) b.dataset.option = token
        b.innerHTML = ic(icon) + '<span></span>' + (active ? ic('tick') : '')
        b.querySelector('span').textContent = title
        if (active != null) b.setAttribute('aria-pressed', active)
        b.onclick = () => {
          dismiss()
          anchor.focus()
          action()
        }
        popup.append(b)
      }
      if (['instrument', 'names', 'loop'].includes(anchor.id)) {
        popup.style.top = 'auto'
        popup.style.bottom = '12%'
        popup.style.maxHeight = '79%'
        if (anchor.id === 'instrument') {
          popup.style.left = 'var(--gutter)'
          popup.style.right = 'auto'
          section(tr('演奏位置', 'Playing surface'))
          for (const [id, title] of [
            ['guitar', tr('吉他', 'Guitar')],
            ['piano', tr('钢琴', 'Piano')],
          ])
            item(id === 'guitar' ? 'guitar' : 'keys', title, () => selectInstrument(id), id === kind, id)
        } else if (anchor.id === 'names') {
          section(tr('音名叠层 · N', 'Note names · N'))
          layerNames.forEach((label, i) =>
            item('layers', label, () => setLayer(i), i === layer, 'layer-' + i),
          )
        } else {
          section(practiceLoop ? loopLabel(practiceLoop) : tr('循环练习', 'Practice loop'))
          for (const [i, title] of [
            tr('关闭循环', 'Off'),
            tr('本小节', 'One bar'),
            tr('两小节', 'Two bars'),
          ].entries()) {
            if (i === 2 && barIndex(beat) + 1 >= bars.length) continue
            item('loop', title, () => setSection(i), (practiceLoop?.count ?? 0) === i, 'loop-' + i)
          }
          item('loop', tr('A–B 循环…', 'A–B loop…'), editLoop, practiceLoop?.count > 2, 'loop-range')
          item(
            'hint',
            tr('逐轮减少提示', 'Fade hints each pass'),
            () => {
              fade = !fade
              lap = 0
              render()
            },
            fade,
            'fade',
          )
        }
      } else if (anchor.id === 'group') {
        popup.style.top = 'auto'
        popup.style.bottom = '12%'
        popup.style.maxHeight = '79%'
        popup.style.left = 'var(--gutter)'
        popup.style.right = 'auto'
        section(tr('选择声部', 'Choose part'))
        score.tracks.forEach((track, i) =>
          item('wave', i + 1 + ' · ' + track.name, () => choosePart(i), i === focus),
        )
      } else if (anchor.id === 'pace') {
        section(tr('播放速度', 'Tempo'))
        for (const speed of tempoSteps) {
          const target = score.bpm * speed
          item(
            'tempo',
            speed + '× · ' + Math.round(target) + ' BPM',
            () => {
              bpm = target
              saveStudy()
              render()
            },
            target === bpm,
          )
        }
      } else {
        item('book', tr('名曲练习', 'Repertoire'), openLibrary, null, 'library')
        if (returnPoint && opts.addStudy) {
          item('layers', practiceLoop ? tr('将循环乐段加入新轨', 'Add loop as new track')
            : tr('将这首练习加入新轨', 'Add study as new track'), addStudy, null, 'add-study')
        } else if (returnPoint && opts.product === 'Play') {
          item('layers', tr('带到 Studio…', 'Open in Studio…'), shareStudy, null, 'share-study')
        }
        if (returnPoint) item('back', tr('返回原谱', 'Back to score'), restoreScore, null, 'return-score')
        section(tr('播放指引', 'Playback guide'))
        for (const key of ['line', 'jump'])
          item(key, labels[key], () => changeMotion(key), key === motion, key)
        section(tr('外观', 'Appearance'))
        for (const [key, name] of [
          ['ink', tr('班拉紫', 'Candy Purple')],
          ['light', tr('雾蓝', 'Mist Blue')],
        ]) {
          item(
            'scope',
            name,
            () => {
              ink = key === 'ink'
              save()
              refresh()
            },
            ink === (key === 'ink'),
            key,
          )
        }
        if (!returnPoint && imported && score && panel.dataset.pdfView !== 'original')
          item('tune', tr('编辑导入谱', 'Edit imported score'), startEditing, null, 'edit-score')
        if (!returnPoint && imported && original)
          item('back', tr('返回当前工程', 'Current project'), () => {
            pause()
            loadToken++
            replacingScore(() => { pdf?.close(); mount(original, false) })
          })
        if (!returnPoint && imported && score && opts.addTrack)
          item('group', tr('将所选声部加入新轨', 'Add selected part as new track'), async () => {
            if (focus === -1 && score.tracks.length > 1) {
              notify(tr('请先点左侧声部图标', 'Select a part on the left first'))
              return
            }
            pause()
            try {
              // Fretboard annotations belong to the reader, not the project file.
              const track = score.tracks[Math.max(focus, 0)]
              if (!await confirmLeaving(track, true)) return
              const notes = track.notes.map(({ pitch, start, duration, velocity }) => ({
                pitch, start, duration, velocity,
              }))
              const part = { ...track, notes }
              const added = opts.studyPlacement
                ? await placeStudy(part, destination => opts.addTrack(part, score, destination))
                : await opts.addTrack(part, score)
              if (added) close()
            } catch (e) {
              fail(e)
            }
          }, null, 'add-track')
      }
      popup.querySelector('button')?.focus()
    }
    $('#veil').onclick = dismiss
    for (const id of ['settings', 'group', 'pace', 'instrument', 'names'])
      $('#' + id).onclick = (e) => menu(e.currentTarget)
    for (const id of ['listen', 'read', 'play']) $('#' + id).onclick = () => switchMode(id)
    $('#detail').onclick = () => {
      if (mode === 'play') {
        pause()
        waiting = !waiting
        readyGroup()
        refresh()
      } else changeMotion(motion === 'line' ? 'jump' : 'line')
    }
    // Store only a catalog reference. Host projects, private imports and
    // transient MIDI state must never appear in a practice bookmark.
    const studyKey = 'bunla.liveScore.study.1.' + opts.product
    function decodeStudy(value) {
      try {
        const { v, id, inst, bar, loop, speed } = value
        if (v !== 1 || !['guitar', 'piano'].includes(inst) || !tempoSteps.includes(speed) ||
            !Number.isInteger(bar) || bar < 0 || !Number.isInteger(loop) || loop < 0) return null
        const { barStarts, tracks } = globalThis.BunlaRepertoire.score(id)
        const endBar = bar + Math.max(1, loop)
        if (endBar >= barStarts.length || !tracks[0].notes.some(
          n => n.start >= barStarts[bar] && n.start < barStarts[endBar],
        )) return null
        return { v, id, inst, bar, loop, speed }
      } catch {
        return null
      }
    }
    // Most recent first, one record per work. Keep the original single-entry
    // representation until a second work needs storing, including on Apple.
    function decodeHistory(json) {
      if (typeof json !== 'string' || json.length > 49152) return []
      try {
        const value = JSON.parse(json)
        const items = value?.v === 2 ? value.items : [value]
        if (!Array.isArray(items) || items.length > 200) return []
        const unique = new Map()
        for (const item of items) {
          const entry = decodeStudy(item)
          if (entry && !unique.has(entry.id)) unique.set(entry.id, entry)
        }
        return [...unique.values()]
      } catch {
        return []
      }
    }
    let studyJSON = opts.studyResume ?? null
    let history = decodeHistory(studyJSON)
    let memoryOnly = false
    function syncHistory() {
      if (opts.onStudyResume || memoryOnly) return
      try {
        const json = localStorage.getItem(studyKey)
        if (json !== studyJSON) {
          studyJSON = json
          history = decodeHistory(json)
        }
      } catch { memoryOnly = true }
    }
    let addingStudy = false, handoff = null
    function readCode(text) {
      const data = globalThis.BunlaRepertoire.fromCode(text)
      return data && decodeStudy(data)
    }
    async function addStudy() {
      if (!returnPoint || addingStudy || !opts.addStudy) return
      pause()
      addingStudy = true
      try {
        if (!await confirmLeaving(null, true)) return
        const take = globalThis.BunlaRepertoire.studyTake(panel.dataset.repertoire, kind, zh, practiceLoop)
        // Apple presents its own sheet using the project's variable meter.
        const added = opts.studyPlacement ? await placeStudy(take) : await opts.addStudy(take)
        if (added) close()
      } catch (error) {
        if (!closed) fail(error)
      } finally {
        addingStudy = false
      }
    }
    function placeStudy(take, addPart) {
      const { bars, span, limit, temporary, solo } = opts.studyPlacement(take)
      const max = Math.min(limit, bars + 1)
      const sheet = document.createElement('dialog')
      sheet.className = 'repertoire study-share study-insert'
      sheet.setAttribute('aria-labelledby', 'study-insert-title')
      sheet.innerHTML = '<div class="rp-head"><h2 class="rp-title" id="study-insert-title"></h2></div>' +
        '<p class="source"></p><form><label for="study-bar"></label><div class="bar-step">' +
        '<button type="button">−</button><input class="rp-input" id="study-bar" type="number" ' +
        'value="1" step="1" min="1" required inputmode="numeric" aria-describedby="study-target">' +
        '<button type="button">+</button></div><p id="study-target" aria-live="polite"></p>' +
        '<div class="study-actions"><button type="button"></button><button type="submit"></button></div></form>'
      const get = selector => sheet.querySelector(selector)
      const field = get('input'), [less, more, cancel, submit] = sheet.querySelectorAll('button')
      get('h2').textContent = tr('加入新轨', 'Add as new track')
      const range = take.startBar === take.endBar ? take.startBar : take.startBar + '–' + take.endBar
      get('.source').textContent = addPart
        ? take.name + ' · ' + take.notes.length + tr(' 个音符', ' notes')
        : take.title + tr(' · 原谱第 ' + range + ' 小节',
        (take.startBar === take.endBar ? ' · Source bar ' : ' · Source bars ') + range)
      get('label').textContent = tr('工程起始小节', 'Start at project bar') + '  (1–' + max + ')'
      field.max = max
      less.setAttribute('aria-label', tr('上一小节', 'Previous bar'))
      more.setAttribute('aria-label', tr('下一小节', 'Next bar'))
      cancel.textContent = tr('取消', 'Cancel')
      submit.textContent = tr('加入音轨', 'Add track')
      if (solo) {
        const warning = document.createElement('p')
        warning.textContent = tr('已有独奏，新轨暂时无声。', 'Existing solo will mute the new track.')
        get('.source').after(warning)
      }
      if (temporary) {
        const warning = document.createElement('p')
        warning.textContent = tr('当前无法保存到本机，加入后请导出工程。', 'Local saving is unavailable. Export the project after adding.')
        get('form').insertBefore(warning, get('.study-actions'))
      }
      let pending = false, added = false, failure
      function preview() {
        const start = field.valueAsNumber, end = start + span - 1
        const extra = end - bars
        const destination = start === end ? tr('工程第 ' + start + ' 小节', 'Project bar ' + start)
          : tr('工程第 ' + start + '–' + end + ' 小节', 'Project bars ' + start + '–' + end)
        less.disabled = !field.validity.valid || start <= 1
        more.disabled = !field.validity.valid || start >= max
        submit.disabled = !field.validity.valid || end > limit
        get('#study-target').textContent = !field.validity.valid
          ? tr('请输入范围内的整数。', 'Enter a whole number in range.')
          : end > limit ? tr('乐段将超出 ' + limit + ' 小节上限。', 'Passage exceeds the ' + limit + '-bar limit.')
          : destination +
            (extra > 0 ? tr(' · 延长 ' + extra + ' 小节', ' · Extend by ' + extra + (extra === 1 ? ' bar' : ' bars')) : '') +
            tr(' · 按工程速度，可一步撤销', ' · Uses project tempo. Undo removes the track.')
      }
      field.oninput = preview
      less.onclick = () => { field.stepDown(); preview() }
      more.onclick = () => { field.stepUp(); preview() }
      cancel.onclick = () => sheet.close()
      sheet.onkeydown = event => event.stopPropagation()
      sheet.oncancel = event => { if (pending) event.preventDefault() }
      get('form').onsubmit = async event => {
        event.preventDefault()
        if (pending || submit.disabled) return
        pending = true
        for (const control of get('form').elements) control.disabled = true
        try { added = await (addPart ? addPart(field.valueAsNumber) : opts.addStudy(take, field.valueAsNumber)) }
        catch (error) { failure = error }
        finally { sheet.close() }
      }
      preview()
      return new Promise((resolve, reject) => {
        sheet.onclose = () => {
          handoff = null
          sheet.remove()
          if (!closed && !added) $('#settings').focus()
          if (failure) reject(failure)
          else resolve(added)
        }
        panel.append(sheet)
        handoff = sheet
        sheet.showModal()
      })
    }
    function shareStudy() {
      if (!returnPoint || handoff) return
      pause()
      const code = globalThis.BunlaRepertoire.practiceCode(currentStudy())
      const sheet = document.createElement('dialog')
      sheet.className = 'repertoire study-share'
      sheet.setAttribute('aria-labelledby', 'study-share-title')
      sheet.innerHTML = '<div class="rp-head"><h2 class="rp-title" id="study-share-title"></h2>' +
        '<button class="rp-icon" type="button">×</button></div><p></p>' +
        '<input readonly class="rp-input" dir="ltr"><div class="study-actions"><button type="button"></button></div>'
      const get = selector => sheet.querySelector(selector)
      get('h2').textContent = tr('带到 Studio', 'Open in Studio')
      get('.rp-icon').setAttribute('aria-label', tr('关闭', 'Close'))
      get('.rp-icon').onclick = () => sheet.close()
      get('p').textContent = tr('在 Studio 的「名曲练习」搜索框粘贴练习码，即可打开同一乐段。',
        'Paste this code into Repertoire search in Studio to open the same passage.')
      const field = get('input')
      field.value = code
      field.setAttribute('aria-label', tr('练习码', 'Practice code'))
      field.onclick = () => field.select()
      const copy = get('.study-actions button')
      copy.textContent = tr('复制练习码', 'Copy code')
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(code)
          copy.textContent = tr('已复制', 'Copied')
        } catch {
          field.focus()
          field.select()
          copy.textContent = tr('请手动复制', 'Copy manually')
        }
      }
      // File bundles and Apple shells stay offline. Web sends only a public
      // catalog reference in the fragment, never the open score or project.
      if (/^https?:$/.test(location.protocol) && /\/play\/(index\.html)?$/.test(location.pathname)) {
        const link = document.createElement('a')
        link.textContent = tr('打开 Studio', 'Open Studio')
        link.href = '../studio/?lang=' + (zh ? 'zh' : 'en') + '#practice=' + code
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        get('.study-actions').append(link)
      }
      sheet.onkeydown = event => event.stopPropagation()
      sheet.onclose = () => {
        handoff = null
        sheet.remove()
        if (!closed) $('#settings').focus()
      }
      panel.append(sheet)
      handoff = sheet
      sheet.showModal()
    }
    function currentStudy() {
      const id = panel.dataset.repertoire
      if (!returnPoint || !id || !score) return null
      const speed = tempoSteps.find(step => score.bpm * step === bpm) ?? 1
      // Resume a loop at its start. After completing a piece, start again.
      // For a silent bar, wait at the next possible onset.
      const bar = practiceLoop ? practiceLoop.first
        : beat >= end ? 0 : pattern[lowerBound(groupStarts, bars[barIndex(beat)])]?.bar ?? 0
      return { v: 1, id, inst: kind, bar, loop: practiceLoop?.count ?? 0, speed }
    }
    function updateHistory(id, entry) {
      syncHistory()
      const items = history.filter(item => item.id !== id)
      if (entry) items.unshift(entry)
      const json = !items.length ? null : JSON.stringify(items.length === 1 ? items[0] : { v: 2, items })
      if (json === studyJSON) return
      history = items
      studyJSON = json
      if (memoryOnly) return
      try {
        if (opts.onStudyResume) opts.onStudyResume(json)
        else if (json == null) localStorage.removeItem(studyKey)
        else localStorage.setItem(studyKey, json)
      } catch { memoryOnly = true }
    }
    function saveStudy() {
      if (drag || !returnPoint) return
      const study = currentStudy()
      if (!study) return
      const last = history[0]
      // MIDI events at the same written bar need no storage access.
      if (last && last.id === study.id && last.inst === study.inst && last.bar === study.bar &&
          last.loop === study.loop && last.speed === study.speed) return
      updateHistory(study.id, study)
    }
    function chooseStudy(id, instrument, resume = null) {
      const value = normalized(globalThis.BunlaRepertoire.score(id, zh))
      const progress = [...received]
      pause()
      loadToken++
      pdf?.cancel()
      // Keep the first return point even after switching studies.
      returnPoint ??= {
        score, imported, focus, page, mode, bpm, beat, waiting, loop, kind, hint,
        layer, expanded, fade, practiceLoop, practiceIndex, progress, lap, restorePDF: pdf?.suspend(),
      }
      panel.dataset.repertoire = id
      kind = instrument
      loop = false
      expanded = true
      mount(value, true)
      if (resume) {
        beat = bars[resume.bar]
        bpm = score.bpm * resume.speed
      }
      switchMode('play')
      if (resume?.loop) setSection(resume.loop, resume.bar)
      // Browsing from the beginning must not erase a previous session.
      if (resume || !history.some(item => item.id === id)) saveStudy()
      ;($('#library').offsetWidth ? $('#library') : $('#settings')).focus()
    }
    function openLibrary() {
      if (closed || closePicker) return
      const progress = [...received]
      pause()
      // Release sounding keys, but keep pitches already accepted in a chord.
      for (const pitch of progress) received.add(pitch)
      showKeys()
      syncHistory()
      closePicker = globalThis.BunlaScorePicker.open({
        panel, zh, instrument: kind || opts.instrument,
        resume: history[0] ?? null, history,
        readCode: opts.product === 'Studio' ? readCode : null,
        onForget(id) { updateHistory(id, null) },
        onClose() { closePicker = null },
        onChoose: chooseStudy,
      })
    }
    function clearReturnPoint() {
      returnPoint = null
      delete panel.dataset.repertoire
    }
    function restoreScore() {
      if (!returnPoint) return
      pause()
      loadToken++
      pdf?.cancel()
      const saved = returnPoint
      clearReturnPoint()
      if (saved.score) mount(saved.score, saved.imported)
      else {
        score = null
        opts.onPractice?.(false)
      }
      ;({ imported, focus, page, mode, bpm, beat, waiting, loop, kind, hint, layer, expanded, fade } = saved)
      saved.restorePDF?.()
      if (mode === 'play') {
        preparePractice()
        ;({ practiceLoop, practiceIndex, lap, beat } = saved)
        for (const pitch of saved.progress) received.add(pitch)
        opts.onPractice?.(true)
      }
      refresh()
    }
    $('#library').onclick = $('#open-library').onclick = openLibrary
    $('#import').onclick = $('#browse').onclick = () => $('#file').click()
    $('#file').onchange = (e) => {
      const file = e.target.files[0]
      e.target.value = ''
      if (file) replacingScore(() => importScore(file))
    }
    $('#toggle').onclick = toggle
    $('#loop').onclick = () => {
      if (mode === 'play') return menu($('#loop'))
      loop = !loop
      refresh()
    }
    $('#prev').onclick = () => locate(bars[Math.max(0, barIndex(beat) - (beat < end ? 1 : 0))])
    $('#next').onclick = () => locate(bars[barIndex(beat) + 1] ?? end)
    function beginDrag(e) {
      if (!score || drag || e.button !== 0) return
      drag = {
        origin: clipStart,
        id: e.pointerId,
        originBeat: beat,
        sheetBar: e.currentTarget === cv ? barIndex(beat) : null,
      }
      e.currentTarget.setPointerCapture(e.pointerId)
      if (!usesTransport()) stopKeys()
    }
    function moveDrag(e) {
      if (!drag || drag.id !== e.pointerId) return
      if (mode === 'play') {
        beat = hitBeat(e)
        return render()
      }
      const dx = e.clientX - cv.getBoundingClientRect().left - X
      beat = clip(drag.origin + dx / unit, 0, end)
      render()
    }
    function endDrag(e) {
      if (!drag || drag.id !== e.pointerId) return
      const next = e.type === 'pointercancel' ? drag.originBeat : beat
      drag = null
      locate(next)
    }
    cv.onpointerdown = (e) => {
      if (editing && !drag && e.button === 0 && selectHead(e)) return
      beginDrag(e)
      moveDrag(e)
    }
    cv.onpointermove = moveDrag
    range.onpointerdown = beginDrag
    range.oninput = () => {
      const to = (Number(range.value) / 10000) * end
      if (!drag) locate(to)
      else {
        beat = to
        drag.origin = (Math.max(0, end - span()) * beat) / end
        render()
      }
    }
    for (const control of [range, cv])
      control.onpointerup = control.onpointercancel = control.onlostpointercapture = endDrag
    function close() {
      if (closed) return
      if (playing) saveStudy()
      closed = true
      handoff?.close()
      discardPrompt?.close()
      closePicker?.()
      operation++
      loadToken++
      clearTimeout(noticeTimer)
      cancelAnimationFrame(fr)
      pdf?.close()
      resize.disconnect()
      abort.abort()
      stopKeys()
      if (mode === 'play') opts.onPractice?.(false)
      dialog.close()
      dialog.remove()
      current = null
      opts.onClose?.()
    }
    $('#back').onclick = () => returnPoint ? restoreScore() : replacingScore(close)
    dialog.oncancel = (e) => {
      e.preventDefault()
      if (discardPrompt) return
      if (!popup.hidden) dismiss()
      else if (returnPoint) restoreScore()
      else if (editing) { finishEdit(); refresh() }
      else replacingScore(close)
    }
    dialog.onclose = close
    root.addEventListener(
      'keydown',
      (e) => {
        if (e.defaultPrevented || e.target.closest?.('#pdf-viewer')) return
        if (discardPrompt || e.isComposing) return
        if (editing && popup.hidden && e.target !== range && !e.altKey) {
          const action = e.metaKey || e.ctrlKey
            ? (!e.shiftKey && e.code === 'KeyZ' ? 'undo' : null)
            : ({ ArrowLeft: 'earlier', ArrowRight: 'later', ArrowUp: 'up', ArrowDown: 'down' })[e.code]
          if (action) {
            e.preventDefault()
            editBar.querySelector('[data-edit="' + action + '"]').click()
            return
          }
        }
        if (e.metaKey || e.ctrlKey || e.altKey || !score || !popup.hidden) return
        if (mode === 'play' && e.code === 'KeyN' && !e.repeat && !e.isComposing) {
          e.preventDefault()
          setLayer((layer + 1) % layerNames.length)
        }
        if (e.code === 'Space' && !e.repeat && e.target.tagName !== 'BUTTON' && !isWaiting()) {
          e.preventDefault()
          toggle()
        }
        if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && e.target !== range) {
          e.preventDefault()
          locate(beat + (e.code === 'ArrowLeft' ? -1 : 1))
        }
      },
      eventOptions,
    )
    window.addEventListener('bunla-suite-pause', () => {
      if (!usesTransport()) pause()
    }, eventOptions)
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden && !usesTransport()) pause()
      },
      eventOptions,
    )
    window.addEventListener(
      'blur',
      () => {
        if (pointers.size) releasePointers()
      },
      eventOptions,
    )
    const resize = new ResizeObserver(() => {
      if (!closed) fit()
    })
    const controller = { input, close, sync }
    styleNode.onload = () => {
      if (!closed) fit()
    }
    document.body.append(dialog)
    try {
      dialog.showModal()
      current = controller
      resize.observe(stage)
      resize.observe(keyboard)
      if (opts.score) {
        original = normalized(opts.score)
        if (opts.transport?.initial) Object.assign(clock, opts.transport.initial)
        mount(original, false)
      } else if (opts.product === 'Play' && remembered) mount(remembered, true)
      else refresh()
      if (opts.product === 'Studio' && opts.studyCode) {
        const invitation = readCode(opts.studyCode)
        if (invitation) chooseStudy(invitation.id, invitation.inst, invitation)
        else notify(tr('练习码无效。', 'Invalid practice code.'))
      }
      if (!score) $('#browse').focus()
      fr = requestAnimationFrame(tick)
      return controller
    } catch (error) {
      close()
      throw error
    }
  }
  // Edits pitch, duration and rest over a fixed note list; start and velocity never change.
  // An item that returns to its original pitch regains its original string/fret, so edits
  // that land back on the source values leave the score clean. Rested items stay editable;
  // overlap is checked whenever the edited item sounds.
  function createScoreEdits(notes) {
    const UNDO_LIMIT = 64, MIN_DURATION = 1 / 3840, MAX_END = 4096;
    const build = (src, pitch, duration, rest) => {
      const item = { pitch, start: src.start, duration, velocity: src.velocity };
      if (pitch === src.pitch && src.string != null) item.string = src.string;
      if (pitch === src.pitch && src.fret != null) item.fret = src.fret;
      item.rest = rest;
      return Object.freeze(item);
    };
    const original = notes.map((note) => build(note, note.pitch, note.duration, false));
    const checks = {
      pitch: (value) => Number.isInteger(value) && value >= 0 && value <= 127,
      duration: (value, item) => Number.isFinite(value) && value >= MIN_DURATION
        && item.start + value <= MAX_END,
      rest: (value) => typeof value === 'boolean',
    };
    let items, view, history, changed, active;

    const reset = () => {
      items = original.slice();
      view = null;
      history = [];
      changed = 0;
      active = items.length;
    };
    const put = (index, next) => {
      const prev = items[index];
      changed += (next !== original[index]) - (prev !== original[index]);
      active += prev.rest - next.rest;
      items[index] = next;
      view = null;
      return prev;
    };
    const collides = (index, next) => items.some((other, i) => i !== index && !other.rest
      && other.pitch === next.pitch
      && other.start < next.start + next.duration && next.start < other.start + other.duration);
    const change = (index, patch) => {
      if (!Number.isInteger(index) || index < 0 || index >= items.length) return false;
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return false;
      const keys = Reflect.ownKeys(patch), key = keys[0];
      if (keys.length !== 1 || !Object.hasOwn(checks, key)) return false;
      const value = patch[key], current = items[index], base = original[index];
      if (!checks[key](value, current) || value === current[key]) return false;
      const { pitch, duration, rest } = { ...current, [key]: value };
      const clean = pitch === base.pitch && duration === base.duration && !rest;
      const next = clean ? base : build(base, pitch, duration, rest);
      if (key === 'rest' && value && active === 1) return false;
      if (!next.rest && collides(index, next)) return false;
      history.push([index, put(index, next)]);
      if (history.length > UNDO_LIMIT) history.shift();
      return true;
    };
    const undo = () => {
      if (!history.length) return false;
      put(...history.pop());
      return true;
    };

    reset();
    return Object.freeze({
      get items() { return view || (view = Object.freeze(items.slice())); },
      get notes() {
        return items.filter((item) => !item.rest).map(({ rest, ...note }) => note)
          .sort((a, b) => a.start - b.start || a.pitch - b.pitch);
      },
      get dirty() { return changed > 0; },
      get canUndo() { return history.length > 0; },
      change, undo, reset,
    });
  }
  globalThis.BunlaLiveScore = { open, createScoreEdits }
})()

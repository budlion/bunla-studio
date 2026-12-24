// One local score surface for Play, Studio Web and the Studio WebKit shell.
// The host owns project transport and sound. The sheet never edits a source document.
;(() => {
  'use strict'
  let current, remembered, preference
  const prefKey = 'bunla.liveScore.appearance.1'
  const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v))
  const sequence = (track) =>
    track.notes
      .map((n) => ({ pitch: n.pitch, start: n.start, duration: n.duration, velocity: n.velocity ?? 96 }))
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
      buttons('import', 'file', tr('导入乐谱', 'Import score')) +
      buttons('pace', 'tempo', tr('播放速度', 'Tempo'), 'BPM') +
      buttons('settings', 'tune', tr('外观和选项', 'Options')) +
      '</div></header>' +
      '<div id="stage"><canvas id="cv"></canvas><div id="parts"></div><div id="empty">' +
      ic('book') +
      '<strong>' +
      tr('打开一份乐谱', 'Open a score') +
      '</strong><p>PDF · MusicXML · MXL · MIDI</p><button id="browse">' +
      tr('选择本机文件', 'Choose a local file') +
      '</button></div><div id="keyboard"></div></div>' +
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
      panel, stage, zh, tr, notify, normalized,
      invalidate() { loadToken++ },
      onOpen() {
        pause()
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
      }
    })
    function save() {
      preference = { theme: ink ? 'ink' : 'light', motion }
      try {
        localStorage.setItem(prefKey, JSON.stringify(preference))
      } catch {}
      opts.onPreference?.(preference)
    }
    function refresh() {
      panel.classList.toggle('ink', ink)
      panel.dataset.motion = motion
      panel.dataset.mode = mode
      ;({ colors, hi, inks } = palettesFor(ink))
      const readingPDF = panel.dataset.pdfView === 'original'
      $('nav').hidden = readingPDF
      $('#title h1').textContent = readingPDF ? pdf.file.name : score?.title || nativeTitle
      $('#title small').textContent = readingPDF ? tr('PDF 原谱', 'Original PDF') : score
        ? tr(
            '第 ' + (page + 1) + '–' + Math.min(page + 3, score.tracks.length) + ' 声部',
            'Parts ' + (page + 1) + '–' + Math.min(page + 3, score.tracks.length),
          )
        : 'Bunla ' + opts.product
      $('#empty').hidden = !!score || readingPDF
      $('footer').hidden = !score
      $('#pace').hidden = !score || readingPDF
      $('#pace').disabled = usesTransport()
      $('#loop').hidden = usesTransport() || isWaiting()
      $('#loop').classList.toggle('on', loop)
      $('#loop').setAttribute('aria-pressed', loop)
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
      $('#toggle').hidden = isWaiting()
      $('#keyboard').hidden = mode !== 'play'
      $('#group').hidden = !score || score.tracks.length <= 3
      updatePlay()
      fit()
    }
    function updatePlay() {
      const toggle = $('#toggle'),
        label = playing ? tr('暂停', 'Pause') : tr('播放', 'Play')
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
      H = stage.clientHeight
      const keyboard = $('#keyboard')
      if (mode === 'play') H -= keyboard.offsetHeight
      H = Math.max(1, H)
      D = Math.min(devicePixelRatio || 1, 2)
      cv.width = Math.round(W * D)
      cv.height = Math.round(H * D)
      cv.style.height = H + 'px'
      ctx.setTransform(D, 0, 0, D, 0, 0)
      const parts = visible()
      $('#parts').replaceChildren()
      if (!score || !W) return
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
        const keys = mode === 'play' ? keyboard.offsetHeight : 0
        button.style.setProperty('--v', inks[v])
        button.style.left = 'clamp(22px, 4.4%, 64px)'
        button.style.top = 'calc(' + fraction * 100 + '% - ' + fraction * keys + 'px)'
        button.setAttribute('aria-label', track.name)
        button.title = track.name
        button.setAttribute('aria-pressed', focus === page + v)
        button.innerHTML = violin(v) + '<span class="roman">' + ['Ⅰ', 'Ⅱ', 'Ⅲ'][v] + '</span>'
        button.onclick = () => choosePart(page + v)
        $('#parts').append(button)
        return rowLayout(track, v, spacing)
      })
      render()
    }
    function choosePart(index) {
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
    function rowLayout(track, v, spacing) {
      const pitches = track.notes.map((n) => n.pitch).sort((a, b) => a - b)
      const bass = pitches[Math.floor(pitches.length / 2)] < 60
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
      const level = (n) => (n.duration < 0.19 ? 3 : n.duration < 0.37 ? 2 : n.duration < 0.74 ? 1 : 0)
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
    function drawNote(n, v, x, y, s, active) {
      const col = ink ? hi[v] : inks[v]
      const stem = A(col, ink ? 0.82 : 0.84)
      const yy = y + (n.dy * s) / 2,
        dir = n.beam?.dir ?? (n.dy < 0 ? 1 : -1)
      const scale = W < 500 ? 0.9 : 0.85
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
        const width = Math.max(0.88, s * 0.076)
        line(stemX, yy, stemX, tip, stem, width)
        if (n.beam?.until != null) {
          const nextX = coordinate(n.beam.until) - dir * s * 0.644 * scale * headAspect
          for (let k = 0; k < n.beam.flags; k++) {
            const a = tip - dir * s * (0.09 + 0.335 * k)
            line(
              stemX - width / 2,
              a,
              nextX + width / 2,
              a + n.beam.slope * s,
              stem,
              Math.max(1.3, 0.195 * s),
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
        for (let k = a; k < b; k++) drawNote(notes[k], v, coordinate(notes[k].start), y, s, active)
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
      if (usesTransport()) {
        clock.playing = false
        opts.transport.pause()
      } else stopKeys()
      setPlaying(false)
    }
    function locate(to) {
      const position = clip(to, 0, end)
      beat = position
      if (usesTransport()) {
        clock.beat = beat
        clock.correction = 0
        clock.time = performance.now()
        opts.transport.seek(beat)
      } else {
        stopKeys()
        if (isWaiting()) preparePractice()
        else if (playing) restartSound()
      }
      render()
    }
    async function toggle() {
      if (!score || isWaiting()) return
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
          if (beat >= end) {
            if (loop) locate(beat % end)
            else {
              beat = end
              pause()
            }
          } else if (delta > 150) {
            stopKeys()
            restartSound()
          } else catchUp()
          render()
        }
      }
      fr = requestAnimationFrame(tick)
    }
    function mount(value, isImport) {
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
      if (pdf?.file && /\.(mxl|xml|musicxml)$/i.test(file.name)) return pdf.pair(file)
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
        const value = normalized(raw)
        if (closed || ticket !== loadToken) return
        pause()
        pdf?.close()
        if (opts.product === 'Play') remembered = value
        mount(value, true)
      } catch (error) {
        if (!closed && ticket === loadToken) fail(error)
      }
    }
    function switchMode(next) {
      if (!score || next === mode) return
      if (next === 'play' || mode === 'play') {
        pause()
        if (next === 'play') {
          if (focus < 0) focus = page
          waiting = true
          preparePractice()
        } else if (followsProject()) opts.transport.seek(beat)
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
    function preparePractice() {
      const track = score.tracks[focus]
      const groups = new Map()
      for (const n of track.notes) {
        if (!groups.has(n.start)) groups.set(n.start, new Set())
        groups.get(n.start).add(n.pitch)
      }
      pattern = Array.from(groups, ([start, pitches]) => ({ start, pitches }))
      practiceIndex = lowerBound(
        pattern.map((n) => n.start),
        beat - 0.00001,
      )
      if (practiceIndex >= pattern.length) practiceIndex = 0
      received.clear()
      if (waiting) beat = pattern[practiceIndex].start
      showKeys()
    }
    const noteName = (pitch) =>
      ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][pitch % 12] +
      (Math.floor(pitch / 12) - 1)
    function showKeys() {
      const el = $('#keyboard')
      const target = pattern[practiceIndex]?.pitches
      const pitches = target ? [...target] : [60]
      const low = clip(Math.floor(Math.min(...pitches) / 12) * 12, 0, 115)
      const high = Math.min(127, Math.max(low + 12, ...pitches))
      const keys = Array.from({ length: high - low + 1 }, (_, i) => low + i)
      const list = keys.length > 25 ? [...pitches] : keys
      if (el.dataset.list !== list.join()) {
        el.dataset.list = list.join()
        el.replaceChildren(
          ...list.map((pitch) => {
            const key = document.createElement('button')
            key.dataset.pitch = pitch
            key.textContent = noteName(pitch)
            if (key.textContent.includes('♯')) key.className = 'accidental'
            return key
          }),
        )
      }
      for (const k of el.children) {
        const p = +k.dataset.pitch
        k.classList.toggle('want', waiting && !!target?.has(p) && !received.has(p))
        k.classList.toggle('pressed', held.has(p))
      }
    }
    function input(pitch, down = true) {
      if (closed || mode !== 'play') return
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
          if (++practiceIndex < pattern.length) beat = pattern[practiceIndex].start
          else {
            beat = end
            notify(tr('本轮完成 · 点上一小节再练', 'Complete · Go back a bar to repeat'))
          }
          render()
        }
      }
      showKeys()
    }
    const keyboard = $('#keyboard')
    function keyDown(pitch, id) {
      if (pointers.has(id)) return
      pointers.set(id, pitch)
      input(pitch, true)
      Promise.resolve(opts.ready?.())
        .then(() => {
          if (pointers.get(id) === pitch) voice(pitch, true)
        })
        .catch(fail)
    }
    function keyUp(id) {
      const p = pointers.get(id)
      if (p === undefined) return
      pointers.delete(id)
      voice(p, false)
      input(p, false)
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
      keyDown(+e.target.dataset.pitch, 'keyboard')
      setTimeout(() => keyUp('keyboard'), 120)
    }

    function dismiss() {
      popup.hidden = $('#veil').hidden = true
    }
    function menu(anchor) {
      popup.replaceChildren()
      popup.hidden = $('#veil').hidden = false
      popup.style.top = anchor.getBoundingClientRect().bottom + 8 + 'px'
      popup.style.maxHeight = 'calc(100% - ' + (anchor.getBoundingClientRect().bottom + 24) + 'px)'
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
      if (anchor.id === 'group') {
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
        for (const speed of [0.5, 0.75, 1, 1.25, 1.5]) {
          const target = score.bpm * speed
          item(
            'tempo',
            speed + '× · ' + Math.round(target) + ' BPM',
            () => {
              bpm = target
              render()
            },
            target === bpm,
          )
        }
      } else {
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
        if (imported && original)
          item('back', tr('返回当前工程', 'Current project'), () => {
            pause()
            loadToken++
            pdf?.close()
            mount(original, false)
          })
        if (imported && score && opts.addTrack)
          item('group', tr('将所选声部加入新轨', 'Add selected part as new track'), async () => {
            if (focus === -1 && score.tracks.length > 1) {
              notify(tr('请先点左侧声部图标', 'Select a part on the left first'))
              return
            }
            pause()
            try {
              if ((await opts.addTrack(score.tracks[Math.max(focus, 0)], score)) !== false) close()
            } catch (e) {
              fail(e)
            }
          })
      }
      popup.querySelector('button')?.focus()
    }
    $('#veil').onclick = dismiss
    for (const id of ['settings', 'group', 'pace']) $('#' + id).onclick = (e) => menu(e.currentTarget)
    for (const id of ['listen', 'read', 'play']) $('#' + id).onclick = () => switchMode(id)
    $('#detail').onclick = () => {
      if (mode === 'play') {
        pause()
        waiting = !waiting
        preparePractice()
        refresh()
      } else changeMotion(motion === 'line' ? 'jump' : 'line')
    }
    $('#import').onclick = $('#browse').onclick = () => $('#file').click()
    $('#file').onchange = (e) => {
      const file = e.target.files[0]
      e.target.value = ''
      if (file) importScore(file)
    }
    $('#toggle').onclick = toggle
    $('#loop').onclick = () => {
      loop = !loop
      refresh()
    }
    $('#prev').onclick = () => locate(bars[Math.max(0, barIndex(beat) - (beat < end ? 1 : 0))])
    $('#next').onclick = () => locate(bars[barIndex(beat) + 1] ?? end)
    function beginDrag(e) {
      if (!score || drag || e.button !== 0) return
      drag = { origin: clipStart, id: e.pointerId, originBeat: beat }
      e.currentTarget.setPointerCapture(e.pointerId)
      if (!usesTransport()) stopKeys()
    }
    function moveDrag(e) {
      if (!drag || drag.id !== e.pointerId) return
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
      closed = true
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
    $('#back').onclick = close
    dialog.oncancel = (e) => {
      e.preventDefault()
      if (!popup.hidden) dismiss()
      else close()
    }
    dialog.onclose = close
    root.addEventListener(
      'keydown',
      (e) => {
        if (e.defaultPrevented || e.target.closest?.('#pdf-viewer')) return
        if (e.metaKey || e.ctrlKey || e.altKey || !score || !popup.hidden) return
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
        if (pointers.size) stopKeys()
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
      if (opts.score) {
        original = normalized(opts.score)
        if (opts.transport?.initial) Object.assign(clock, opts.transport.initial)
        mount(original, false)
      } else if (opts.product === 'Play' && remembered) mount(remembered, true)
      else refresh()
      if (!score) $('#browse').focus()
      fr = requestAnimationFrame(tick)
      return controller
    } catch (error) {
      close()
      throw error
    }
  }
  globalThis.BunlaLiveScore = { open }
})()

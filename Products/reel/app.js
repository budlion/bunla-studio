// The preview canvas is also the video source. One clock drives the score,
// instrument, readouts and the locally synthesized demonstration.
function reel() {
  const mint = '#8af1d5',
    amber = '#ffdf8f',
    soft = '#d4caef'
  const tempos = [1, 0.75, 0.5]
  const samples = ['主歌', '间奏', '副歌'].map((name, i) => ({
    title: '雾港来信',
    name,
    bar: [1, 17, 21][i],
    bpm: 92,
    notes: Array.from({ length: 32 }, (_, k) => study[((i + 1) * 8 + k) % study.length]),
  }))
  let part = 2,
    speed = 0,
    strings = 0,
    position = 0,
    allowed = false
  let audio,
    playback,
    inFlight = false,
    movieURL,
    cancellation
  // Position is always in original seconds. Changing the speed never moves
  // the playhead in the score, including inside a ramp or a held chord.
  const codec = typeof SuiteScore !== 'undefined' ? SuiteScore : window.SuiteScore
  let imported, song
  const passage = () => song || samples[part]
  const rate = () => tempos[speed]
  const spacing = () => 30 / passage().bpm
  const duration = () => (song ? song.seconds : passage().notes.length * spacing())
  const length = () => duration() / rate()
  const rounded = (n) => +n.toFixed(2)
  function tempoAt(beat) {
    const score = song?.score
    if (!score?.tempoMap) return passage().bpm
    const bar = Math.min(score.bars - 1, Math.floor(beat / 4))
    const start = score.tempoMap[bar],
      end = score.tempoEnds?.[bar] ?? start
    return start + (end - start) * (beat / 4 - bar)
  }
  function tempoLabel(multiplier = rate()) {
    const score = song?.score
    if (!score?.tempoMap) return rounded(passage().bpm * multiplier) + ' BPM'
    const values = [...score.tempoMap, ...(score.tempoEnds || [])]
    const lo = rounded(Math.min(...values) * multiplier),
      hi = rounded(Math.max(...values) * multiplier)
    return (lo === hi ? lo : lo + '–' + hi) + ' BPM'
  }
  const span = () => {
    if (song) return '整曲 · ' + song.score.bars + ' 小节'
    const { bar, notes } = passage()
    return '第 ' + bar + (notes.length === 8 ? '' : '–' + (bar + notes.length / 8 - 1)) + ' 小节'
  }
  const section = () => passage().name + '　/　' + (strings ? '吉他指板' : '钢琴示范')
  $main.innerHTML = `<section class="reels" id="reelControls">
 <figure class="poster"><canvas id="film" width="720" height="1280" role="img"></canvas></figure>
 <div class="reelTools">
 <div class="bar"><div>${eye('reel', '9∶16　·　720p')}<h1>演奏短片</h1><p class="lead" id="rTitle"></p></div>${btn('reelCheck', '导出视频', 'send', 'pill fill')}</div>
 <div class="rblock"><div class="row apart"><h2 id="rHeading">选择乐句</h2><small id="span"></small></div>
 <div class="filmstrip well" id="cuts">${samples.map((s, i) => `<button aria-pressed="${i === part}"><b></b><svg viewBox="0 0 106 34" aria-hidden="true"></svg></button>`).join('')}</div>
 <select hidden id="rPart" aria-label="整曲演示声部"></select>
 <div class="row apart wrap rActions"><small id="rSource"></small>
 <div class="row wrap">${btn('rImport', '导入整曲', 'plus')}${btn('rEdit', '写入音符', 'note')}${btn('rSwitch', '返回乐句', 'back')}</div></div></div>
 <div class="rblock"><h2>乐器画面</h2>${chips('rInstrument', [ic('piano') + '琴键', ic('guitar') + '指板'])}</div>
 <div class="rblock"><div class="row apart"><h2>示范速度</h2><small id="rDuration"></small></div>${chips('rSpeed', ['原速', '0.75 ×', '0.5 ×'])}</div>
 <div class="previewLine row line">${btn('rPlay', '试听', 'play', 'round fill lg')}<input type="range" min="0" step="1" id="filmScrub" aria-label="短片预览位置"><b class="num" id="rTime"></b></div>
 <div class="row apart bottom"><small id="rCurrent"></small>${btn('rFullscreen', '查看画面', 'reel', 'pill glass')}</div></div></section>`
  const canvas = $('#film'),
    c = canvas.getContext('2d', { alpha: false })
  const cover = new Image()
  cover.onload = () => render()
  cover.src =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(
      harbor('film').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="840" height="664" '),
    )
  const natural = [0, 2, 4, 5, 7, 9, 11]
  const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
  const pitchName = (n) => names[n % 12] + (Math.floor(n / 12) - 1)
  const shorten = (s, limit) =>
    Array.from(s).length > limit
      ? Array.from(s)
          .slice(0, limit - 1)
          .join('') + '…'
      : s
  function gradient(top, h, ...colors) {
    const g = c.createLinearGradient(0, top, 0, top + h)
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col))
    return g
  }
  function rect(x, y, w, h, color, r = 0) {
    if (w <= 0) return
    c.fillStyle = color
    if (r && c.roundRect) {
      c.beginPath()
      c.roundRect(x, y, w, h, r)
      c.fill()
    } else c.fillRect(x, y, w, h)
  }
  function stroke(x, y, x2, y2, color, w) {
    c.strokeStyle = color
    c.lineWidth = w
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x2, y2)
    c.stroke()
  }
  function label(t, x, y, size, color = 'white', weight = 550, align = 'left', max = 636) {
    c.fillStyle = color
    c.font = weight + ' ' + size + 'px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
    c.textAlign = align
    c.fillText(t, x, y, max)
  }
  // Keep the keyboard fixed throughout a bar. All octaves in use are
  // included, even when a chord crosses the B/C boundary.
  function keys(active, low = 60, high = 71) {
    const first = Math.floor(low / 12) * 12
    const count = (Math.floor((high - first) / 12) + 1) * 7
    const w = 630 / count,
      h = 253,
      gap = Math.min(2, w * 0.05)
    c.save()
    c.translate(45, 872)
    for (let i = 0; i < count; i++) {
      const pitch = first + Math.floor(i / 7) * 12 + natural[i % 7]
      const hot = active.includes(pitch)
      const x = w * i
      rect(x + gap, 0, w - 2 * gap, h, hot ? '#54b9a9' : '#b4aec7', 9)
      rect(
        x + gap,
        0,
        w - 2 * gap,
        h - 12,
        hot ? gradient(0, h, '#4ec8c6', mint, '#dbfff6') : gradient(0, h, '#afabc5', '#eae9f3', '#fefeff'),
        9,
      )
      if (hot) rect(x + w * 0.12, h - 60, w * 0.76, 40, '#194445', 12)
      if (w >= 32 || (i % 7 === 0 && !hot))
        label(
          pitchName(pitch),
          x + w / 2,
          h - 31,
          Math.min(24, w * 0.56 + 7),
          hot ? mint : '#67647c',
          750,
          'center',
          Math.max(21, w * 0.72),
        )
    }
    for (let i = 1; i < count; i++) {
      if (i % 7 === 0 || i % 7 === 3) continue
      const pitch = first + Math.floor(i / 7) * 12 + natural[i % 7] - 1
      const hot = active.includes(pitch)
      const left = (i - 0.3) * w
      c.shadowBlur = w * 0.15
      c.shadowColor = '#181130aa'
      c.shadowOffsetY = 7
      rect(left, 0, w * 0.6, 160, '#090820', 7)
      c.shadowColor = 'transparent'
      rect(
        left + w * 0.05,
        0,
        w * 0.5,
        143,
        hot ? gradient(0, 143, '#4ec8c6', mint) : gradient(0, 143, '#17162c', '#494665', '#212036'),
        5,
      )
      rect(left + w * 0.05, 139, w * 0.5, 3, hot ? mint : '#625f77', 3)
      if (hot && w >= 60) label(pitchName(pitch), i * w, 123, 21, '#194445', 750, 'center', w * 0.47)
      else if (hot) rect(i * w - 0.15 * w, 112, 0.3 * w, 0.3 * w, '#194445', 8)
    }
    c.restore()
  }
  function board(active) {
    const tuning = [64, 59, 55, 50, 45, 40]
    const pitch = active.find((n) => n >= 40 && n <= 88)
    const string = tuning.findIndex((n) => n <= pitch)
    const fret = string < 0 ? -1 : pitch - tuning[string]
    const offset = fret <= 7 ? 0 : Math.min(fret - 4, 17)
    c.save()
    c.translate(45, 872)
    rect(0, 0, 630, 253, gradient(0, 253, '#603b34', '#805341', '#392227'), 15)
    for (let i = 0; i < 8; i++) {
      const x = 29 + i * 76,
        pos = i + offset
      label(pos, x, 29, 21, '#eed5c0', 550, 'center')
      stroke(x + 38, 37, x + 38, 240, pos ? '#be9c84' : '#ffecd8', pos ? 3 : 8)
      if ([3, 5, 7, 9, 12, 15, 17, 19, 21, 24].includes(pos)) rect(x - 8, 127, 16, 16, '#d9c9b5', 8)
    }
    for (let i = 0; i < 6; i++) stroke(5, 55 + i * 32, 625, 55 + i * 32, '#d2c0af', 1 + i * 0.7)
    if (string >= 0) {
      const x = 29 + (fret - offset) * 76,
        y = 55 + 32 * string
      c.shadowBlur = 15
      c.shadowColor = mint
      rect(x - 27, y - 19, 54, 38, mint, 15)
      c.shadowColor = 'transparent'
      label(pitchName(pitch), x, y + 8, 23, '#172338', 750, 'center', 48)
    }
    c.restore()
    if (string < 0) return active.length ? '超出标准吉他音域 · E2–E6' : ''
    return (
      (active.length > 1 ? '最高可弹音 · ' : '') + (string + 1) + ' 弦 · ' + (fret ? fret + ' 品' : '空弦')
    )
  }
  const clef = new Path2D(
    'M26 82C1 82 14 47 36 62C57 78 35 110 10 94C-20 72 42 46 32 12C29-1 14 21 21 53L34 112C37 132 10 133 14 119',
  )
  function notation(first, index, phase) {
    const x = (i) => 78 + i * 38,
      y = (i) => 108 - passage().notes[first + i] * 9
    c.save()
    c.translate(38, 662)
    c.scale(1.69, 1.69)
    for (let i = 0; i < 5; i++) stroke(4, 18 + 18 * i, 376, 18 + 18 * i, '#c6c1e8a0', 1)
    for (const a of [4, 376]) stroke(a, 18, a, 90, '#d5ceeb', 1)
    c.save()
    c.translate(16, 0)
    c.scale(0.8, 0.88)
    c.strokeStyle = '#ede8ff'
    c.lineWidth = 4.6
    c.lineCap = 'round'
    c.stroke(clef)
    rect(11, 113, 10, 10, '#ede8ff', 5)
    c.restore()
    const head = x(index + (reduced.matches ? 0 : Math.min(0.76, phase)))
    rect(head - 14, 0, 28, 124, gradient(0, 124, '#ffce9100', '#ffce9152', '#ffce9100'))
    stroke(head, 12, head, 112, amber, 1.6)
    c.fillStyle = amber
    c.beginPath()
    c.moveTo(head - 5, 4)
    c.lineTo(head, 11)
    c.lineTo(head + 5, 4)
    c.fill()
    for (let i = 0; i < 8; i++) {
      const col = i === index ? amber : i < index ? mint : soft
      if (y(i) === 108) stroke(x(i) - 14, 108, x(i) + 14, 108, soft, 1.4)
      stroke(x(i) + 8, y(i), x(i) + 8, y(i) - 40, col, 2)
      if (i % 2 === 0) stroke(x(i) + 7, y(i) - 40, x(i + 1) + 9, y(i + 1) - 40, col, 5)
      c.save()
      if (i === index) {
        c.shadowColor = amber
        c.shadowBlur = 20
      }
      c.fillStyle = i > index ? gradient(y(i) - 7, 14, 'white', '#ac9ed4', '#d9cdec') : col
      c.beginPath()
      c.ellipse(x(i), y(i), 9, 6.1, -0.33, 0, Math.PI * 2)
      c.fill()
      c.strokeStyle = col
      c.lineWidth = 1.1
      c.stroke()
      c.restore()
    }
    c.restore()
  }
  // Horizontal length is the actual duration in beats, including ties
  // across the barline. No quantization to the phrase editor's eighths.
  function roll(page, bar, beat) {
    const x = (b) => 50 + 155 * (b - 4 * bar)
    const range = Math.max(8, page.high - page.low)
    const middle = (page.low + page.high) / 2
    const h = Math.max(3, Math.min(18, 156 / range))
    rect(45, 657, 630, 182, '#17162c99', 15)
    for (let i = 1; i < 16; i++) {
      const xx = 50 + (i * 155) / 4
      stroke(xx, 662, xx, 834, i % 4 ? '#c6c1e816' : '#c6c1e865', i % 4 ? 1 : 2)
    }
    const active = []
    for (const n of page.notes) {
      const hot = n.on <= position && n.off > position
      if (hot) active.push(n)
      const y = 748 - ((n.pitch - middle) * 156) / range
      const left = Math.max(50, x(n.start))
      const width = Math.min(670, x(n.start + n.duration)) - left
      const col = hot ? amber : n.off <= position ? mint : n.drum ? '#ffadda' : soft
      rect(left, y - h / 2, Math.max(3, width - 2), h, col, 4)
      if (width >= 54 && h >= 15)
        label(
          n.drum ? '鼓' + n.pitch : pitchName(n.pitch),
          left + 5,
          y + 5,
          15,
          '#221f43',
          700,
          'left',
          width - 10,
        )
    }
    const head = x(beat)
    if (!reduced.matches) {
      rect(head - 12, 652, 24, 194, gradient(652, 194, '#ffce9100', '#ffce9152', '#ffce9100'))
      stroke(head, 657, head, 839, amber, 3)
      rect(head - 6, 646, 12, 12, amber, 6)
    }
    return active
  }
  function render() {
    const s = passage()
    const beat = song ? codec.beatAtFrame(song.clock, position) : position / spacing() / 2
    const bar = Math.min(Math.floor(beat / 4), (song ? song.score.bars : s.notes.length / 8) - 1)
    const number = (song ? 1 : s.bar) + bar
    const where = '第 ' + number + ' 小节　·　第 ' + Math.min(4, 1 + Math.floor(beat - bar * 4)) + ' 拍'
    const elapsed = position / rate()
    rect(0, 0, 720, 1280, gradient(0, 1280, '#514166', '#221f43', '#19162f'))
    if (cover.naturalWidth) c.drawImage(cover, 0, 0, 720, 569)
    label('♫  Bunla Reel', 50, 82, 27)
    label(rounded(tempoAt(beat) * rate()) + ' BPM', 670, 82, 27, 'white', 650, 'right')
    label(shorten(s.title, 18), 48, 456, 60, 'white', 750)
    label(shorten(s.name, 15) + '　/　' + (strings ? '吉他指板' : '钢琴示范'), 50, 507, 27, '#efeaff')
    label(where, 50, 620, 27)
    let notes, text, hint
    const page = song?.pages[bar]
    if (song) {
      const sounding = roll(page, bar, beat)
      notes = Array.from(new Set(sounding.filter((n) => !n.drum).map((n) => n.pitch))).sort((a, b) => b - a)
      const labels = notes.map(pitchName)
      for (const drum of new Set(sounding.filter((n) => n.drum).map((n) => n.pitch))) labels.push('鼓' + drum)
      text = labels.length
        ? labels.slice(0, 4).join(' ') + (labels.length > 4 ? ' +' + (labels.length - 4) : '')
        : '休止'
      hint = notes.length ? '跟着光标，弹亮起的琴键' : sounding.length ? '打击乐 · 按 MIDI 鼓键演示' : '休止'
    } else {
      const step = Math.min(beat * 2, s.notes.length - 0.001)
      const k = Math.floor(step)
      notes = [60 + natural[s.notes[k]]]
      text = pitchName(notes[0])
      hint = '跟着光标，弹亮起的白键'
      notation(bar * 8, k % 8, step - k)
    }
    label(text, 670, 620, 32, mint, 700, 'right', 327)
    if (strings) hint = board(notes) || hint
    else keys(notes, page?.low, page?.high)
    label(hint, 360, 1173, 26, soft, 550, 'center')
    for (const [sec, x, align] of [
      [elapsed, 50, 'left'],
      [length(), 670, 'right'],
    ])
      label(time(Math.round(sec * 10) / 10), x, 1222, 23, '#eceaf7', 550, align, 90)
    rect(147, 1210, 426, 6, '#746c89', 4)
    rect(147, 1210, (426 * position) / duration(), 6, mint, 4)
    $('#filmScrub').value = elapsed * 1000
    $('#rTime').textContent = time(elapsed)
    const current = where + ' · ' + text
    if ($('#rCurrent').textContent !== current || canvas.ariaLabel !== current + ' · ' + hint) {
      $('#rCurrent').textContent = current
      canvas.ariaLabel = current + ' · ' + hint
      $('#filmScrub').setAttribute('aria-valuetext', current)
    }
  }
  function refresh() {
    const s = passage()
    $('#span').textContent = span()
    $('#rHeading').textContent = song ? '选择声部' : '选择乐句'
    $('#rPart').hidden = !song
    $('#cuts').hidden = $('#rEdit').hidden = !!song
    $('#rSwitch').hidden = !imported
    const mode = song ? '返回乐句' : '返回整曲'
    $('#rSwitch').title = $('#rSwitch').ariaLabel = mode
    $('#rSwitch').innerHTML = ic('back') + mode
    $('#rDuration').textContent = tempoLabel() + ' · ' + length().toFixed(1) + ' 秒'
    $('#rTitle').textContent = shorten(s.title, 23) + ' · 原速 ' + tempoLabel(1)
    $('#rTitle').title = s.title
    $('#rSource').textContent =
      (song ? song.kind : s.custom ? '我的乐句' : '示例练习') + ' · ' + s.notes.length + ' 音'
    $('#filmScrub').max = Math.round(length() * 1000)
    all('#cuts button').forEach((b, j) => {
      b.querySelector('b').innerHTML = (part === j ? ic('check') : '') + samples[j].name
      const notes = samples[j].notes
      b.querySelector('svg:not(.ic)').innerHTML = notes
        .map(
          (n, k) =>
            `<rect x="${(106 * k) / notes.length}" y="${26 - 4 * n}" width="${80 / notes.length}" height="6" rx="1" fill="currentColor"/>`,
        )
        .join('')
    })
    render()
  }

  // Prepare a complete, immutable timeline before touching the current
  // selection. Every part shares the same leading and trailing rests.
  function arrange(score, kind) {
    const clock = codec.clockFor(score, 1)
    const seconds = codec.frameAtBeat(clock, score.bars * 4)
    const tracks = score.tracks
      .map((t, i) => ({
        name: i + 1 + ' · ' + t.name,
        notes: t.notes.map((n) => ({
          ...n,
          drum: t.voice === 'drums',
          on: codec.frameAtBeat(clock, n.start),
          off: Math.min(seconds, codec.frameAtBeat(clock, n.start + n.duration)),
        })),
      }))
      .filter((t) => t.notes.length)
    if (!tracks.length) throw new RangeError(codec.describe('noNotes', 'zh'))
    const allNotes = tracks.flatMap((t) => t.notes).sort((a, b) => a.on - b.on)
    const endings = allNotes.map((n) => n.off).sort((a, b) => a - b)
    let released = 0
    for (let i = 0; i < allNotes.length; i++) {
      while (endings[released] <= allNotes[i].on) released++
      if (i + 1 - released > 128)
        throw new RangeError('同一时间最多演示 128 个音，请先在 Studio 中精简声部。')
    }
    const parts = [{ name: '全部声部', notes: allNotes }, ...tracks]
    return { score, kind, parts, title: score.title, bpm: score.bpm, seconds, clock }
  }
  function selectPart(index) {
    const { name, notes } = imported.parts[index]
    const pages = Array.from({ length: imported.score.bars }, () => ({ notes: [], low: 127, high: 0 }))
    for (const n of notes) {
      for (let i = Math.floor(n.start / 4); i < pages.length && i * 4 < n.start + n.duration; i++) {
        const p = pages[i]
        p.notes.push(n)
        p.low = Math.min(p.low, n.pitch)
        p.high = Math.max(p.high, n.pitch)
      }
    }
    for (const p of pages) {
      if (!p.notes.length) {
        p.low = 60
        p.high = 71
      }
    }
    return { ...imported, name, notes, pages }
  }
  function switchSource(useSong) {
    pause()
    song = useSong ? selectPart($('#rPart').selectedIndex) : null
    allowed = false
    position = 0
    refresh()
    $(song ? '#rPart' : '#rEdit').focus({ preventScroll: true })
  }
  click('#rSwitch', () => switchSource(!song))
  $('#rPart').onchange = () => {
    pause()
    song = selectPart($('#rPart').selectedIndex)
    allowed = false
    refresh()
  }
  click('#rImport', () => {
    sheet(
      '导入整曲',
      `
      <div class="rEditor">
        <label>MIDI（0 / 1 型）或 Studio 工程 JSON
          <input id="rFile" type="file" accept=".mid,.midi,.json" aria-describedby="rLimits">
        </label>
        <small id="rLimits">上限 8 MiB、24 轨、16,384 音，同时最多 128 音。按 4/4 拍演示，最多 64 小节，40–220 BPM。</small>
        <p>可演示全部或单个声部，保留整曲时长。按音符和力度合成示范音，忽略原混音、静音、独奏、录音和效果。指板提示最高可弹音。</p>
        <small id="rFileStatus" role="status">文件只在本页读取。关闭可取消，保留当前内容。</small>
        <button id="rUse" class="pill fill" disabled>使用整曲</button>
      </div>`,
    )
    const field = $('#rFile'),
      status = $('#rFileStatus'),
      apply = $('#rUse')
    let request = 0,
      pending
    field.onchange = async () => {
      const file = field.files[0],
        id = ++request
      pending = null
      apply.disabled = true
      status.className = ''
      status.textContent = file ? '正在读取…' : '未选择文件。'
      if (!file) return
      try {
        if (file.size > 8 * 1024 * 1024) throw new RangeError(codec.describe('size', 'zh'))
        const bytes = new Uint8Array(await file.arrayBuffer())
        if (!$dlg.open || !field.isConnected || id !== request) return
        const midi = /\.midi?$/i.test(file.name) || String.fromCharCode(...bytes.slice(0, 4)) === 'MThd'
        const { score, warnings } = midi
          ? codec.fromMidi(bytes)
          : codec.fromJSON(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
        if (midi && score.title === 'MIDI') score.title = file.name.replace(/\.midi?$/i, '') || score.title
        pending = arrange(score, midi ? 'MIDI' : 'Studio')
        status.textContent = [
          score.title +
            ' · ' +
            score.bars +
            ' 小节 · ' +
            (pending.parts.length - 1) +
            ' 个声部 · 原速 ' +
            pending.seconds.toFixed(1) +
            ' 秒',
          ...warnings.map((w) => codec.describe(w, 'zh')),
        ].join(' ')
        status.className = warnings.length ? 'gold' : 'mint'
        apply.disabled = false
      } catch (error) {
        if (id !== request) return
        pending = null
        status.className = 'gold'
        status.textContent =
          (error.code
            ? codec.describe(error, 'zh')
            : error instanceof RangeError
              ? error.message
              : '读取失败，请检查文件和编码。') + ' 当前内容已保留。'
      }
    }
    click('#rUse', () => {
      if (!pending) return
      imported = pending
      const list = $('#rPart')
      list.replaceChildren(
        ...imported.parts.map((t, i) => new Option(t.name + ' · ' + t.notes.length + ' 音', i)),
      )
      list.selectedIndex = 0
      $dlg.close()
      switchSource(true)
    })
  })

  // Require explicit notes rather than inventing the rest of an incomplete bar.
  click('#rEdit', () => {
    if (song) return
    const s = passage()
    sheet(
      '写入音符',
      `<div class="rEditor">
   <p>编辑当前的${s.name}。每小节 8 个八分音符，最多 4 小节。</p>
   <label>片名<input id="rName" maxlength="18"></label>
   <label>原速 BPM<input id="rTempo" type="number" min="40" max="200" step="1" value="${s.bpm}"></label>
   <label>音名<textarea id="rInput" rows="4" spellcheck="false" placeholder="用空格分隔音名"></textarea></label>
   <small>C4 至 B4 的白键，或用 1 至 7 表示。用空格或竖线分隔。轻点下方音名可追加音符。</small>
   <div class="row wrap">${pitches.map((p, k) => `<button class="round glass" data-note="${k}">${p}</button>`).join('')}</div>
   <small role="status" id="rCount"></small>
   <div class="row apart">${btn('rClear', '清空音符', null, 'ghost')}${btn('rApply', '应用乐句', 'check', 'pill fill')}</div>
   <small>仅在本页保留。关闭此窗口会放弃未应用的改动。</small></div>`,
    )
    const input = $('#rInput'),
      name = $('#rName'),
      tempo = $('#rTempo')
    name.value = s.custom ? s.title : '我的练习'
    input.value = s.notes
      .map((n, k) => pitches[n] + (k % 8 === 7 ? '\n' : ' '))
      .join('')
      .trim()
    input.maxLength = 256
    function check() {
      const notes = input.value
        .toUpperCase()
        .trim()
        .split(/[\s|,，]+/)
        .filter(Boolean)
        .map((t) => (/^[1-7]$/.test(t) ? Number(t) - 1 : pitches.indexOf(t)))
      const bad = notes.indexOf(-1)
      let error = ''
      if (!name.value.trim()) error = '请填写片名。'
      else if (!tempo.value || !tempo.validity.valid) error = '速度需为 40 到 200 之间的整数。'
      else if (bad !== -1) error = '第 ' + (bad + 1) + ' 个音不在 C4 到 B4 白键范围内。'
      else if (notes.length > 32) error = '最多 32 个音。'
      else if (!notes.length || notes.length % 8)
        error = '再写 ' + (8 - (notes.length % 8)) + ' 个音即可补满小节。'
      $('#rCount').textContent = notes.length + ' 音 · ' + (error || notes.length / 8 + ' 小节')
      $('#rCount').className = error ? 'gold' : 'mint'
      $('#rApply').disabled = !!error
      for (const key of all('[data-note]')) key.disabled = notes.length >= 32
      return error ? null : notes
    }
    for (const el of [input, name, tempo]) el.oninput = check
    all('[data-note]').forEach(
      (b) =>
        (b.onclick = () => {
          input.value = (input.value.trim() + ' ' + pitches[+b.dataset.note]).trim()
          input.scrollTop = input.scrollHeight
          check()
        }),
    )
    click('#rClear', () => {
      input.value = ''
      check()
      input.focus()
    })
    click('#rApply', () => {
      const notes = check()
      if (!notes) return
      samples[part] = { ...s, title: name.value.trim(), custom: true, bpm: +tempo.value, notes }
      position = 0
      allowed = false
      $dlg.close()
      refresh()
    })
    check()
  })
  function playIcon() {
    const b = $('#rPlay')
    b.innerHTML = ic(playback ? 'pause' : 'play')
    b.ariaLabel = b.title = playback ? '暂停试听' : '试听'
    b.setAttribute('aria-pressed', !!playback)
  }
  async function ensureAudio() {
    if (!audio || audio.state === 'closed') audio = new AudioContext()
    if (audio.state !== 'running') await audio.resume()
    if (audio.state !== 'running') throw Error('音频引擎不可用。')
  }
  function stop() {
    if (!playback) return
    cancelAnimationFrame(playback.frame)
    playback.bus.disconnect()
    for (const voice of playback.voices) voice.stop()
    playback = null
    playIcon()
  }
  function run(out, done) {
    const start = audio.currentTime + 0.06,
      first = position,
      speed = rate(),
      total = duration()
    const notes = song
      ? song.notes
      : passage().notes.map((note, i) => ({
          pitch: 60 + natural[note],
          velocity: 100,
          on: i * spacing(),
          off: (i + 1) * spacing(),
        }))
    const voices = new Set(),
      bus = audio.createGain()
    // Limit dense chords before routing to either preview or recorder.
    const limiter = audio.createDynamicsCompressor()
    limiter.threshold.value = -9
    limiter.knee.value = 6
    limiter.ratio.value = 16
    limiter.attack.value = 0.002
    bus.connect(limiter).connect(out)
    playback = { voices, bus }
    // Schedule only a short horizon. A seek into the middle of a held
    // note plays its remaining duration without replaying earlier events.
    let next = 0
    function schedule(now) {
      while (next < notes.length) {
        const n = notes[next]
        const onset = start + (n.on - first) / speed
        if (onset > now + 0.4) break
        // During export we always begin at beat zero. A past onset means
        // that the tab stalled beyond our lookahead and lost sync.
        if (inFlight && onset < now) return false
        next++
        const t = Math.max(start, now, onset),
          end = start + (n.off - first) / speed
        if (end <= t) continue
        const osc = audio.createOscillator(),
          gain = audio.createGain()
        const attack = Math.min(0.006, (end - t) / 4)
        const level = 0.0015 * n.velocity
        if (n.drum) {
          osc.type = 'triangle'
          const hz = 60 * 2 ** ((n.pitch - 36) / 12)
          osc.frequency.setValueAtTime(hz * 2, t)
          osc.frequency.exponentialRampToValueAtTime(hz, Math.min(end, t + 0.045))
        } else {
          osc.frequency.value = 440 * 2 ** ((n.pitch - 69) / 12)
          osc.type = strings ? 'triangle' : 'sine'
        }
        gain.gain.setValueAtTime(0, t)
        gain.gain.linearRampToValueAtTime(level, t + attack)
        gain.gain.exponentialRampToValueAtTime(
          level / 15,
          n.drum ? Math.min(end - attack, t + 0.09) : end - attack,
        )
        gain.gain.linearRampToValueAtTime(0, end)
        osc.connect(gain).connect(bus)
        voices.add(osc)
        osc.onended = () => voices.delete(osc)
        osc.start(t)
        osc.stop(end)
      }
      return true
    }
    function tick() {
      const now = audio.currentTime
      if (!schedule(now)) {
        cancellation('设备未能及时处理全部音符，已取消导出。请关闭其他应用后重试。')
        return
      }
      position = Math.min(total, first + Math.max(0, now - start) * speed)
      render()
      if (inFlight && $('#rProgress')) {
        $('#rProgress').value = position / total
        $('#rPercent').textContent = Math.round((position / total) * 100) + '%'
      }
      if (audio.state !== 'running') {
        stop()
        if (cancellation) cancellation('音频中断，已取消导出。')
        else tell('音频中断，请再次试听。')
        return
      }
      if (position === total) {
        stop()
        done()
        return
      }
      playback.frame = requestAnimationFrame(tick)
    }
    playIcon()
    tick()
  }
  let intent = 0
  function pause() {
    intent++
    stop()
  }
  async function toggle() {
    if (inFlight) return
    if (playback) return pause()
    const id = ++intent
    try {
      await ensureAudio()
      if (intent !== id || document.hidden) return
      if (position >= duration()) position = 0
      run(audio.destination, () => {})
    } catch {
      pause()
      tell('当前浏览器无法试听，请允许音频播放。')
    }
  }
  click('#rPlay', toggle)
  $('#filmScrub').oninput = (e) => {
    pause()
    position = +e.target.value === +e.target.max ? duration() : (+e.target.value * rate()) / 1000
    render()
  }
  onChoice('#cuts', (i) => {
    pause()
    if (part !== i) allowed = false
    part = i
    position = 0
    refresh()
  })
  onChoice('#rInstrument', (i) => {
    pause()
    strings = i
    refresh()
  })
  onChoice('#rSpeed', (i) => {
    pause()
    speed = i
    refresh()
  })
  click('#rFullscreen', () => {
    sheet(
      '画面预览',
      '<canvas width="720" height="1280" id="cleanFilm"></canvas><small class="sub">当前位置 · 9∶16</small>',
    )
    $('#cleanFilm').getContext('2d').drawImage(canvas, 0, 0)
  })
  function videoFormat() {
    if (
      !canvas.captureStream ||
      !window.MediaRecorder?.isTypeSupported ||
      !window.AudioContext ||
      !AudioContext.prototype.createMediaStreamDestination
    )
      return ''
    return [
      'video/webm;codecs=vp8,opus',
      'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
      'video/webm',
      'video/mp4',
    ].find((t) => MediaRecorder.isTypeSupported(t))
  }
  function clearMovie() {
    if (movieURL) URL.revokeObjectURL(movieURL)
    movieURL = null
  }
  function result(blob) {
    clearMovie()
    movieURL = URL.createObjectURL(blob)
    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm'
    sheet(
      '视频已生成',
      `<video id="rVideo" controls playsinline></video>
   <small>720 × 1280 · ${ext.toUpperCase()} · ${(blob.size / 1048576).toFixed(2)} MB</small>
   <a id="rDownload" class="pill fill lg">下载视频</a>
   <small>请先下载再关闭。文件仅在当前窗口中可用。</small>`,
    )
    const video = $('#rVideo'),
      link = $('#rDownload')
    video.src = link.href = movieURL
    link.download =
      shorten(passage().title + '-' + passage().name, 60).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-') +
      '.' +
      ext
    $dlg.onclose = () => {
      video.pause()
      video.removeAttribute('src')
      video.load()
      clearMovie()
      $dlg.onclose = null
    }
  }
  async function produce(mimeType) {
    if (inFlight) return
    inFlight = true
    window.BunlaSuiteActivity?.set('export', true)
    const saved = position,
      chunks = []
    let stream,
      sink,
      recorder,
      cancelled = false,
      ended = false,
      complete = false,
      timeout
    sheet(
      '正在导出',
      `<div class="row apart"><progress max="1" id="rProgress" value="0"></progress><b class="mint" id="rPercent">0%</b></div>
     <p>约需 ${Math.ceil(length())} 秒。导出时保持窗口可见，声音只写入视频。</p>
     ${btn('rCancel', '取消导出', null, 'pill glass')}`,
    )
    function finish(error) {
      if (ended) return
      ended = true
      clearTimeout(timeout)
      stop()
      inFlight = false
      window.BunlaSuiteActivity?.set('export', false)
      cancellation = null
      $dlg.onclose = null
      if (recorder?.state === 'recording') recorder.stop()
      stream?.getTracks().forEach((t) => t.stop())
      sink?.stream.getTracks().forEach((t) => t.stop())
      position = saved
      render()
      if (cancelled || error || !complete || !chunks.length) {
        if ($dlg.open) $dlg.close()
        tell(error || (cancelled ? '已取消，乐谱和设置已保留。' : '没有生成完整视频，请重试。'))
        return
      }
      result(new Blob(chunks, { type: recorder.mimeType || mimeType }))
    }
    cancellation = (message) => {
      cancelled = true
      finish(message)
    }
    $dlg.onclose = () => cancellation?.()
    click('#rCancel', () => cancellation?.())
    timeout = setTimeout(() => finish('导出超时，请保持窗口可见并重试。'), (length() + 12) * 1000)
    try {
      await ensureAudio()
      if (!cover.complete) await cover.decode()
      if (ended) return
      if (!cover.naturalWidth) throw Error('missing art')
      position = 0
      render()
      stream = canvas.captureStream(30)
      sink = audio.createMediaStreamDestination()
      stream.addTrack(sink.stream.getAudioTracks()[0])
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3800000 })
      recorder.ondataavailable = (e) => {
        if (!ended && e.data.size) chunks.push(e.data)
      }
      recorder.onerror = () => finish('视频编码失败，可以换用其他浏览器。')
      recorder.onstop = () => finish()
      recorder.start(1000)
      run(sink, () => {
        if (recorder.state !== 'recording') return finish('视频编码意外中断，请重试。')
        complete = true
        recorder.stop()
      })
    } catch {
      finish('当前浏览器无法编码视频，请用新版 Chrome 或 Safari 重试。')
    }
  }
  click('#reelCheck', () => {
    const format = videoFormat()
    sheet(
      '导出视频',
      `<div class="well rSummary"><h2 id="rSummaryTitle"></h2><p id="rSummarySelection"></p>
     <p class="mint">720 × 1280　·　${length().toFixed(1)} 秒　·　${tempoLabel()}</p></div>
     <label class="tick"><input type="checkbox" id="allowReel" ${allowed ? 'checked' : ''}>我有权使用这段演奏和乐谱</label>
     <p id="rReason" role="status"></p>${btn('rReady', '生成视频', null, 'pill fill lg')}`,
    )
    $('#rSummaryTitle').textContent = passage().title
    $('#rSummarySelection').textContent = span() + ' · ' + section()
    function check() {
      allowed = $('#allowReel').checked
      $('#rReady').disabled = !allowed || !format
      $('#rReason').textContent = !format
        ? '此浏览器暂不支持视频导出，仍可试听和查看画面。'
        : allowed
          ? '视频只在本机生成，含演示音，不使用麦克风。'
          : '请确认素材使用权。退出后会保留选择和速度。'
    }
    $('#allowReel').onchange = check
    check()
    click('#rReady', () => {
      if (allowed && format) produce(format)
    })
  })
  dispose = () => {
    pause()
    cancellation?.()
    clearMovie()
    audio?.close()
  }
  pauseView = () => {
    pause()
    cancellation?.('窗口已切换，已取消导出。')
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pauseView()
      $('#rVideo')?.pause()
    }
  })
  addEventListener('bunla-suite-pause', pause)
  addEventListener('pagehide', (e) => {
    if (!e.persisted) dispose()
    else pauseView()
  })
  shortcut = (e) => {
    if (e.code === 'Space') {
      e.preventDefault()
      toggle()
    }
  }
  refresh()
  playIcon()
}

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
  const passage = () => samples[part]
  const bpm = () => passage().bpm * tempos[speed]
  const spacing = () => 30 / bpm()
  const length = () => passage().notes.length * spacing()
  const span = () => {
    const { bar, notes } = passage()
    return '第 ' + bar + (notes.length === 8 ? '' : '–' + (bar + notes.length / 8 - 1)) + ' 小节'
  }
  const section = () => passage().name + '　/　' + (strings ? '吉他指板' : '钢琴示范')
  $main.innerHTML = `<section class="reels" id="reelControls">
 <figure class="poster"><canvas id="film" width="720" height="1280" role="img"></canvas></figure>
 <div class="reelTools">
 <div class="bar"><div>${eye('reel', '9∶16　·　720p')}<h1>演奏短片</h1><p class="lead" id="rTitle"></p></div>${btn('reelCheck', '导出视频', 'send', 'pill fill')}</div>
 <div class="rblock"><div class="row apart"><h2>选择乐句</h2><small id="span"></small></div>
 <div class="filmstrip well" id="cuts">${samples.map((s, i) => `<button aria-pressed="${i === part}"><b></b><svg viewBox="0 0 106 34" aria-hidden="true"></svg></button>`).join('')}</div>
 <div class="row apart"><small id="rSource"></small>${btn('rEdit', '写入音符', 'note', 'pill glass')}</div></div>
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
  const frets = [1, 3, 0, 1, 3, 5, 7]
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
  function keys(current) {
    const w = 90,
      h = 253
    c.save()
    c.translate(45, 872)
    for (let i = 0; i < 7; i++) {
      const hot = i === current
      rect(w * i + 2, 0, w - 4, h, hot ? '#54b9a9' : '#b4aec7', 9)
      rect(
        w * i + 2,
        0,
        w - 4,
        h - 12,
        hot ? gradient(0, h, '#4ec8c6', mint, '#dbfff6') : gradient(0, h, '#afabc5', '#eae9f3', '#fefeff'),
        9,
      )
      if (hot) rect(w * i + 12, h - 60, w - 24, 40, '#194445', 12)
      label(pitches[i], w * i + w / 2, h - 31, 24, hot ? mint : '#67647c', 750, 'center')
    }
    for (const i of [1, 2, 4, 5, 6]) {
      const left = i * w - 27
      c.shadowBlur = 14
      c.shadowColor = '#181130aa'
      c.shadowOffsetY = 7
      rect(left, 0, 54, 160, '#090820', 7)
      c.shadowColor = 'transparent'
      rect(left + 5, 0, 44, 143, gradient(0, 143, '#17162c', '#494665', '#212036'), 5)
      rect(left + 5, 139, 44, 3, '#625f77', 3)
    }
    c.restore()
  }
  function board(note) {
    c.save()
    c.translate(45, 872)
    rect(0, 0, 630, 253, gradient(0, 253, '#603b34', '#805341', '#392227'), 15)
    for (let i = 0; i < 8; i++) {
      const x = 29 + i * 76
      label(i, x, 29, 21, '#eed5c0', 550, 'center')
      stroke(x + 38, 37, x + 38, 240, i ? '#be9c84' : '#ffecd8', i ? 3 : 8)
      if ([3, 5, 7].includes(i)) rect(x - 8, 127, 16, 16, '#d9c9b5', 8)
    }
    for (let i = 0; i < 6; i++) stroke(5, 55 + i * 32, 625, 55 + i * 32, '#d2c0af', 1 + i * 0.7)
    const x = 29 + frets[note] * 76,
      y = note < 2 ? 87 : 55
    c.shadowBlur = 15
    c.shadowColor = '#8af1d5'
    rect(x - 27, y - 19, 54, 38, mint, 15)
    c.shadowColor = 'transparent'
    label(pitches[note], x, y + 8, 23, '#172338', 750, 'center')
    c.restore()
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
  function render() {
    const s = passage(),
      step = Math.min(position, s.notes.length - 0.001)
    const k = Math.floor(step),
      i = k % 8,
      note = s.notes[k]
    const where = '第 ' + (s.bar + Math.floor(k / 8)) + ' 小节　·　第 ' + (1 + Math.floor(i / 2)) + ' 拍'
    const hint = strings
      ? (note < 2 ? 2 : 1) + ' 弦 · ' + (frets[note] ? frets[note] + ' 品' : '空弦')
      : '跟着光标，弹亮起的白键'
    const elapsed = position * spacing()
    rect(0, 0, 720, 1280, gradient(0, 1280, '#514166', '#221f43', '#19162f'))
    if (cover.naturalWidth) c.drawImage(cover, 0, 0, 720, 569)
    label('♫  Bunla Reel', 50, 82, 27)
    label(bpm() + ' BPM', 670, 82, 27, 'white', 650, 'right')
    label(s.title, 48, 456, 60, 'white', 750)
    label(section(), 50, 507, 27, '#efeaff')
    label(where, 50, 620, 27)
    label(pitches[note], 670, 620, 32, mint, 700, 'right')
    notation(k - i, i, step - k)
    if (strings) board(note)
    else keys(note)
    label(hint, 360, 1173, 26, soft, 550, 'center')
    for (const [sec, x, align] of [
      [elapsed, 50, 'left'],
      [length(), 670, 'right'],
    ])
      label(time(sec).slice(0, 5), x, 1222, 24, '#eceaf7', 550, align)
    rect(147, 1210, 426, 6, '#746c89', 4)
    rect(147, 1210, (426 * position) / s.notes.length, 6, mint, 4)
    $('#filmScrub').value = elapsed * 1000
    $('#rTime').textContent = time(elapsed)
    const current = where + ' · ' + pitches[note]
    if ($('#rCurrent').textContent !== current || canvas.ariaLabel !== current + ' · ' + hint) {
      $('#rCurrent').textContent = current
      canvas.ariaLabel = current + ' · ' + hint
      $('#filmScrub').setAttribute('aria-valuetext', current)
    }
  }
  function refresh() {
    const s = passage()
    $('#span').textContent = span()
    $('#rDuration').textContent = bpm() + ' BPM · ' + length().toFixed(1) + ' 秒'
    $('#rTitle').textContent = s.title + ' · 原速 ' + s.bpm + ' BPM'
    $('#rSource').textContent = (s.custom ? '我的乐句' : '示例练习') + ' · ' + s.notes.length + ' 音'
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

  // Require explicit notes rather than inventing the rest of an incomplete bar.
  click('#rEdit', () => {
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
      step = spacing(),
      notes = passage().notes
    const voices = [],
      bus = audio.createGain()
    bus.connect(out)
    playback = { voices, bus }
    for (let j = Math.floor(first); j < notes.length; j++) {
      const t = start + Math.max(0, j - first) * step,
        end = start + (j + 1 - first) * step
      if (end - t < 0.016) continue
      const osc = audio.createOscillator(),
        gain = audio.createGain()
      osc.frequency.value = 261.625565 * 2 ** ([0, 2, 4, 5, 7, 9, 11][notes[j]] / 12)
      osc.type = strings ? 'triangle' : 'sine'
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(0.15, t + 0.006)
      gain.gain.exponentialRampToValueAtTime(0.01, end - 0.006)
      gain.gain.linearRampToValueAtTime(0, end)
      osc.connect(gain).connect(bus)
      osc.start(t)
      osc.stop(end)
      voices.push(osc)
    }
    function tick() {
      position = Math.min(notes.length, first + Math.max(0, audio.currentTime - start) / step)
      render()
      if (inFlight && $('#rProgress')) {
        $('#rProgress').value = position / notes.length
        $('#rPercent').textContent = Math.round((position / notes.length) * 100) + '%'
      }
      if (audio.state !== 'running') {
        stop()
        if (cancellation) cancellation('音频中断，已取消导出。')
        else tell('音频中断，请再次试听。')
        return
      }
      if (position === notes.length) {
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
      if (position >= passage().notes.length) position = 0
      run(audio.destination, () => {})
    } catch {
      pause()
      tell('当前浏览器无法试听，请允许音频播放。')
    }
  }
  click('#rPlay', toggle)
  $('#filmScrub').oninput = (e) => {
    pause()
    position = +e.target.value === +e.target.max ? passage().notes.length : +e.target.value / 1000 / spacing()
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
      passage().title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-') + '-' + passage().name + '.' + ext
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
      cancellation = null
      $dlg.onclose = null
      if (recorder?.state === 'recording') recorder.stop()
      stream?.getTracks().forEach((t) => t.stop())
      sink?.stream.getTracks().forEach((t) => t.stop())
      position = saved
      render()
      if (cancelled || error || !complete || !chunks.length) {
        if ($dlg.open) $dlg.close()
        tell(error || (cancelled ? '已取消，乐句和设置已保留。' : '没有生成完整视频，请重试。'))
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
      recorder.start()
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
      `<div class="well rSummary"><h2 id="rSummaryTitle"></h2><p>${span()} · ${section()}</p>
     <p class="mint">720 × 1280　·　${length().toFixed(1)} 秒　·　${bpm()} BPM</p></div>
     <label class="tick"><input type="checkbox" id="allowReel" ${allowed ? 'checked' : ''}>我有权使用这段演奏和乐谱</label>
     <p id="rReason" role="status"></p>${btn('rReady', '生成视频', null, 'pill fill lg')}`,
    )
    $('#rSummaryTitle').textContent = passage().title
    function check() {
      allowed = $('#allowReel').checked
      $('#rReady').disabled = !allowed || !format
      $('#rReason').textContent = !format
        ? '此浏览器暂不支持视频导出，仍可试听和查看画面。'
        : allowed
          ? '视频只在本机生成，含演示音，不使用麦克风。'
          : '请确认素材使用权。退出后会保留选段和速度。'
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

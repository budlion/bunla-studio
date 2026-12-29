// Read bounded PCM directly, without opening an output or resampling on import.
// All tracks retain their original time zero, including any leading silence.
function stemWav(bytes, name) {
  const view = new DataView(bytes)
  const word = (n) => view.getUint16(n, true)
  const size = (n) => view.getUint32(n, true)
  const tag = (n) => view.getUint32(n, false)
  if (tag(0) !== 0x52494646 || tag(8) !== 0x57415645 || size(4) + 8 !== bytes.byteLength) throw Error()
  let fmt, start, length
  for (let p = 12; p < bytes.byteLength; ) {
    const n = size(p + 4)
    if (p + 8 + n > bytes.byteLength) throw Error()
    if (tag(p) === 0x666d7420) {
      if (fmt || n < 16) throw Error()
      fmt = p + 8
    }
    if (tag(p) === 0x64617461) {
      if (start) throw Error()
      start = p + 8
      length = n
    }
    p += 8 + n + (n % 2)
  }
  if (!fmt || !start || !length) throw Error()
  const encoding = word(fmt),
    channels = word(fmt + 2),
    rate = size(fmt + 4),
    bits = word(fmt + 14)
  const frameBytes = (channels * bits) / 8
  if (
    ![1, 2].includes(channels) ||
    rate < 8000 ||
    rate > 96000 ||
    !((encoding === 1 && [16, 24, 32].includes(bits)) || (encoding === 3 && bits === 32)) ||
    word(fmt + 12) !== frameBytes ||
    size(fmt + 8) !== rate * frameBytes ||
    length % frameBytes
  )
    throw Error()
  const frames = length / frameBytes
  if (frames / rate < 0.1 || frames / rate > 180) throw Error()
  const buffer = new AudioBuffer({ length: frames, sampleRate: rate, numberOfChannels: channels })
  for (let c = 0; c < channels; c++) {
    const out = buffer.getChannelData(c)
    let p = start + (c * bits) / 8
    for (let i = 0; i < frames; i++, p += frameBytes) {
      let value
      if (encoding === 3) value = view.getFloat32(p, true)
      else if (bits === 16) value = view.getInt16(p, true) / 32768
      else if (bits === 24) value = (view.getInt16(p + 1, true) * 256 + view.getUint8(p)) / 8388608
      else value = view.getInt32(p, true) / 2147483648
      if (!Number.isFinite(value) || Math.abs(value) > 1) throw Error()
      out[i] = value
    }
  }
  return { name, buffer, mute: false, solo: false, level: 80 }
}

function stemShape(buffer, length) {
  const frames = Math.floor(buffer.sampleRate * length)
  const peaks = new Float32Array(320)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < frames; i++) {
      const bucket = Math.floor((i * peaks.length) / frames)
      peaks[bucket] = Math.max(peaks[bucket], Math.abs(data[i]))
    }
  }
  return times(peaks.length, (i) => {
    const h = Math.sqrt(peaks[i]) * 23
    return h ? 'M' + i + ' ' + (24 - h).toFixed(2) + 'V' + (24 + h).toFixed(2) : ''
  })
}

function sessionStems(context, keyboard) {
  let tracks = [],
    length = 0,
    offset = 0,
    looping = false
  let active = null,
    starting = false,
    frame,
    generation = 0
  const root = $('#sesLocal')
  root.innerHTML = `<div class="row apart wrap stemHead">
    <div><div class="eyebrow">本地分轨</div><h1 id="stemTitle">和自己的乐队合练</h1></div>
    ${btn('stemOpen', '选择分轨', 'plus', 'pill fill')}
    <input type="file" id="stemFiles" accept=".wav,audio/wav" multiple hidden>
  </div>
  <div id="stemIntro" class="well">
    <div id="stemDropIcon" aria-hidden="true">${ic('review')}</div>
    <h2>拖入 2–8 份起点对齐的 WAV</h2>
    <p id="stemLimits" class="sub">单声道或立体声，每份 0.1–180 秒，共 96 MiB 以内。支持 16/24/32 位 PCM 和峰值不超过 1 的 32 位浮点，8–96 kHz。</p>
  </div>
  <p role="status" id="stemStatus">音频只在本页使用。按最短一轨的长度一起播放，刷新后请重新选择。</p>
  <div id="stemDesk" hidden>
    <div class="surface stemDeck">
      <div class="row">
        ${btn('stemPlay', '播放分轨', 'play', 'round fill lg')}${btn('stemStop', '停止并回到起点', 'stop', 'round glass')}
        ${btn('stemLoop', '循环共同片段', 'repeat', 'round glass')}
        <span class="num" id="stemClock"></span>
      </div>
      <input type="range" min="0" value="0" step="0.01" id="stemSeek" aria-label="分轨播放位置">
      <div class="row apart wrap"><span class="sub" id="stemState"></span><b id="stemMix" class="mint"></b></div>
    </div>
    <div id="stemRows"></div>
    <div class="row wrap apart"><small>静音优先于独奏。推子只调整本页音量。</small>
      ${btn('stemReset', '还原混音', 'reset')}</div>
    <div class="stemKeys well"><div><h3>跟着伴奏弹</h3><small>按白键或 A S D F G H J</small></div>${keyboard}</div>
  </div>`
  const status = (text) => ($('#stemStatus').textContent = text)
  const pressed = (el, flag) => el.setAttribute('aria-pressed', String(flag))
  function position() {
    if (!active) return offset
    const at = offset + Math.max(0, active.ctx.currentTime - active.when)
    return looping ? at % length : Math.min(length, at)
  }
  function draw() {
    const at = position()
    $('#stemClock').textContent = time(at) + ' / ' + time(length)
    $('#stemSeek').value = at
    $('#stemSeek').setAttribute('aria-valuetext', time(at))
    root.style.setProperty('--playhead', (length ? (100 * at) / length : 0) + '%')
  }
  function buttons() {
    const running = active || starting
    const play = $('#stemPlay')
    play.innerHTML = ic(running ? 'pause' : 'play')
    play.title = play.ariaLabel = running ? '暂停分轨' : '播放分轨'
    pressed($('#stemLoop'), looping)
    $('#stemState').textContent =
      (starting ? '准备播放' : active ? '播放中' : offset ? '已暂停' : '起点') +
      (looping ? ' · 循环' : ' · 单次')
    draw()
  }
  function mix() {
    const solos = tracks.some((t) => t.solo)
    let open = 0
    tracks.forEach((t, i) => {
      const row = $('#stemRow' + i)
      const enabled = !t.mute && (!solos || t.solo) && t.level > 0
      if (enabled) open++
      row.classList.toggle('quiet', !enabled)
      row.querySelector('small').textContent = t.mute
        ? '已静音'
        : !t.level
          ? '零音量'
          : !enabled
            ? '未独奏'
            : t.solo
              ? '独奏'
              : '合奏'
      pressed(row.querySelector('.mute'), t.mute)
      pressed(row.querySelector('.solo'), t.solo)
      row.querySelector('input').value = t.level
      row.querySelector('input').setAttribute('aria-valuetext', t.level + '%')
      row.querySelector('output').textContent = t.level + '%'
      if (active) {
        const gain = active.channels[i].gain.gain
        gain.setTargetAtTime(enabled ? t.level / 100 : 0, active.ctx.currentTime, 0.006)
      }
    })
    $('#stemMix').textContent = open ? '启用 ' + open + ' / ' + tracks.length + ' 轨' : '全部静音'
  }
  function renderRows() {
    $('#stemRows').innerHTML = tracks
      .map(
        (t, i) => `
      <div class="stemRow" id="stemRow${i}">
        <div class="stemName"><span class="num">${pad(i + 1)}</span><bdi></bdi><small></small></div>
        <div class="stemWave" aria-hidden="true"><svg viewBox="0 0 320 48" preserveAspectRatio="none"><path d="${stemShape(t.buffer, length)}"/></svg></div>
        <div class="row stemStrip">
          <button class="pill glass mute">静音</button>
          <button class="pill glass solo">独奏</button>
          <input class="flex" type="range" value="80" min="0" max="100" id="level${i}">
          <output for="level${i}"></output>
        </div>
      </div>`,
      )
      .join('')
    tracks.forEach((t, i) => {
      const row = $('#stemRow' + i)
      const label = '第 ' + (i + 1) + ' 轨 ' + t.name
      row.querySelector('bdi').textContent = t.name
      row.querySelector('bdi').title = t.name
      for (const type of ['mute', 'solo']) {
        const b = row.querySelector('.' + type)
        b.ariaLabel = b.textContent + label
        b.onclick = () => {
          t[type] = !t[type]
          mix()
        }
      }
      const level = row.querySelector('input')
      level.ariaLabel = label + ' 音量'
      level.oninput = () => {
        t.level = level.valueAsNumber
        mix()
      }
    })
    $('#stemSeek').max = length
    $('#stemDesk').hidden = false
    $('#stemIntro').hidden = true
    $('#stemTitle').textContent = tracks.length + ' 轨 · ' + time(length)
    status('从共同起点播放到最短轨结束。音频和混音只留在本页。')
    mix()
    buttons()
  }
  function pause() {
    generation++
    starting = false
    cancelAnimationFrame(frame)
    const run = active
    if (run) {
      offset = position()
      active = null
      const now = run.ctx.currentTime
      const fade = now >= run.when && run.ctx.state === 'running' ? 0.012 : 0
      const current = run.bus.gain.value
      run.bus.gain.cancelScheduledValues(now)
      run.bus.gain.setValueAtTime(fade ? current : 0, now)
      run.bus.gain.linearRampToValueAtTime(0, now + fade)
      for (const { src } of run.channels) {
        try {
          src.stop(now + fade)
        } catch {}
      }
      setTimeout(() => run.bus.disconnect(), 35)
    }
    buttons()
  }
  function stop() {
    pause()
    offset = 0
    buttons()
  }
  function tick() {
    if (!active) return
    if (!looping && position() >= length) return stop()
    draw()
    frame = requestAnimationFrame(tick)
  }
  async function start() {
    if (!length || active || starting || root.hidden || document.hidden) return
    const token = ++generation
    starting = true
    if (offset >= length) offset = 0
    buttons()
    try {
      const ctx = context()
      if (ctx.state !== 'running') await ctx.resume()
      if (token !== generation) return
      if (ctx.state !== 'running') throw Error()
      const bus = ctx.createGain()
      const channels = tracks.map((t) => {
        const src = ctx.createBufferSource(),
          gain = ctx.createGain()
        src.buffer = t.buffer
        src.loop = looping
        src.loopEnd = length
        src.connect(gain)
        gain.connect(bus)
        gain.gain.value = 0
        return { src, gain }
      })
      const when = ctx.currentTime + 0.035
      active = { ctx, bus, channels, when }
      starting = false
      mix()
      // Fixed headroom means solo, mute and fader changes never boost the other tracks.
      bus.gain.setValueAtTime(0, when)
      const gain = 0.85 / tracks.length
      const ramp = Math.min(0.01, (length - offset) / 2)
      bus.gain.linearRampToValueAtTime(gain, when + ramp)
      if (!looping) {
        const end = when + length - offset
        bus.gain.setValueAtTime(gain, end - ramp)
        bus.gain.linearRampToValueAtTime(0, end)
      }
      for (const { src } of channels) {
        if (looping) src.start(when, offset)
        else src.start(when, offset, length - offset)
      }
      bus.connect(ctx.destination)
      buttons()
      tick()
    } catch {
      if (token !== generation) return
      pause()
      status('无法播放。请检查音频输出或浏览器权限，分轨已保留。')
    }
  }
  click('#stemPlay', () => (active || starting ? pause() : start()))
  click('#stemStop', stop)
  click('#stemLoop', () => {
    const replay = active || starting
    pause()
    looping = !looping
    buttons()
    if (replay) start()
  })
  $('#stemSeek').oninput = (e) => {
    const value = e.target.valueAsNumber
    const replay = active || starting
    pause()
    offset = Math.min(length, value)
    buttons()
    if (replay && offset < length) start()
  }
  click('#stemReset', () => {
    for (const t of tracks) Object.assign(t, { level: 80, mute: false, solo: false })
    mix()
  })
  click('#stemOpen', () => {
    pause()
    $('#stemFiles').click()
  })
  root.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && e.target.matches('input[type=range]')) stop()
  })
  root.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    root.classList.add('dropping')
  })
  root.addEventListener('dragleave', (e) => {
    if (!root.contains(e.relatedTarget)) root.classList.remove('dropping')
  })
  root.addEventListener('drop', (e) => {
    e.preventDefault()
    root.classList.remove('dropping')
    selectFiles(Array.from(e.dataTransfer.files))
  })
  $('#stemFiles').onchange = (e) => {
    const files = Array.from(e.target.files)
    e.target.value = ''
    selectFiles(files)
  }
  async function selectFiles(files) {
    if (!files.length || $dlg.open || root.hidden) return
    pause()
    if (files.length < 2 || files.length > 8 || files.reduce((n, f) => n + f.size, 0) > 96 * 1024 * 1024) {
      $('#stemIntro').hidden = false
      status('请选择 2–8 份 WAV，合计不超过 96 MiB。原分轨已保留。')
      return
    }
    sheet(
      '核对分轨',
      `<p role="status" id="stemProgress"></p><div id="stemPreview"></div>
      <p class="sub">请确认所有音频起点对齐。关闭可取消，原有分轨和混音不会改变。</p>
      ${btn('stemConfirm', tracks.length ? '替换分轨' : '载入分轨', 'review', 'pill fill')}`,
    )
    const progress = $('#stemProgress'),
      confirm = $('#stemConfirm')
    confirm.disabled = true
    const pending = []
    // The dialog's DOM is reused by the host. Release pending buffers on every close.
    $dlg.addEventListener(
      'close',
      () => {
        confirm.onclick = null
      },
      { once: true },
    )
    for (const f of files) {
      try {
        progress.textContent = '正在读取 ' + (pending.length + 1) + ' / ' + files.length
        const bytes = await f.arrayBuffer()
        if (!$dlg.open || !progress.isConnected) return
        const track = stemWav(bytes, f.name)
        pending.push(track)
        const el = document.createElement('p')
        el.textContent = pad(pending.length) + '　' + time(track.buffer.duration) + '　' + f.name
        $('#stemPreview').append(el)
      } catch {
        if (!$dlg.open || !progress.isConnected) return
        $('#stemIntro').hidden = false
        progress.textContent = '无法读取「' + f.name + '」。请检查 WAV 格式、时长和采样率。原分轨已保留。'
        confirm.hidden = true
        return
      }
    }
    const span = Math.min(...pending.map((t) => t.buffer.duration))
    progress.textContent = files.length + ' 轨 · 共同播放 ' + time(span) + '，以最短一轨为准。'
    confirm.disabled = false
    confirm.onclick = () => {
      stop()
      looping = false
      tracks = pending
      length = span
      renderRows()
      $dlg.close()
      $('#stemPlay').focus({ preventScroll: true })
    }
  }
  return {
    pause,
    interrupt() {
      if (!active && !starting) return
      pause()
      status('播放已中断。检查声音输出后再点播放。')
    },
  }
}

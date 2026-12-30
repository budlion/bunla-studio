// SPDX-License-Identifier: Apache-2.0
;(() => {
  'use strict'
  const $ = (s) => document.querySelector(s),
    all = (s) => Array.from(document.querySelectorAll(s))
  const path = {
    left: 'm15 6-6 6 6 6',
    right: 'm9 6 6 6-6 6',
    play: 'M6 4Q6 2 8 3L21 11Q22 12 21 13L8 21Q6 22 6 20Z',
    pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
    info: 'M12 11v6m0-10v.5M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
    close: 'M6 6l12 12M18 6 6 18',
    tray: 'M3 14h5l2 3h4l2-3h5M3 14l3-10h12l3 10v6H3z',
  }
  function icon(n) {
    return (
      '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="' +
      (['play', 'pause'].includes(n) ? 'currentColor' : 'none') +
      '"><path d="' +
      path[n] +
      '"/></svg>'
    )
  }
  all('[data-icon]').forEach((e) => (e.innerHTML = icon(e.dataset.icon)))
  all('[data-logo]').forEach((e) => {
    const id = e.dataset.logo
    const mark =
      '<rect x="8" y="12" width="32" height="25" rx="6" stroke="#dfc8ff" fill="#b89ae5"/><rect x="12" y="17" width="24" height="11" rx="5.5" fill="#322855"/><circle cx="18" cy="22.5" r="3.5" fill="#8af1d5"/><circle cx="30" cy="22.5" r="3.5" fill="#ffdd80"/><path d="M17 34h14" stroke="#433761"/>'
    e.outerHTML =
      '<svg viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="' +
      id +
      'G" x2=".22" y2="1"><stop stop-color="#9274d0"/><stop offset="1" stop-color="#3b306d"/></linearGradient></defs><rect x="1" y="1" width="46" height="46" rx="14" fill="url(#' +
      id +
      'G)" stroke="#bca4ff" stroke-opacity=".54"/><g stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
      mark +
      '</g></svg>'
  })

  // Only a content fingerprint and bounds may persist within this tab. Never store audio bytes.
  let zh = (new URLSearchParams(location.search).get('lang') || navigator.language).startsWith('zh')
  const t = (cn, en) => (zh ? cn : en)
  const dialog = $('#sheet'),
    input = $('#audioFiles'),
    reduced = matchMedia('(prefers-reduced-motion:reduce)')
  const takes = []
  let active,
    serial = 0,
    rangeOnly = true,
    cursor = 0,
    playing,
    context,
    ticket = 0,
    frameId,
    busy = false
  const clock = (seconds) =>
    Math.floor(seconds / 60)
      .toString()
      .padStart(2, '0') +
    ':' +
    ((Math.floor(seconds * 10 + 1e-7) % 600) / 10).toFixed(1).padStart(4, '0')
  function number(n) {
    return t('第 ' + n + ' 遍', 'Take ' + n)
  }
  function translate() {
    const copy = {
      open: t('添加录音', 'Add audio'),
      record: t('录一遍', 'Record'),
      stopRecording: t('停止', 'Stop'),
      cancelRecording: t('取消录音', 'Cancel take'),
      captureHelp: t(
        '最多录 2 分钟。切到后台会停止录音，取消会丢弃这一遍。',
        'Up to 2 minutes. Leaving stops recording. Cancel discards this take.',
      ),
      library: t('我的录音', 'Recordings'),
      hint: t(
        '每遍单独保留选区。切换时会暂停试听，原声不变。',
        'Each take keeps its own selection. Switching pauses playback and leaves your files untouched.',
      ),
      heading: t('留下喜欢的那几秒', 'Keep the best few seconds'),
      intro: t(
        '录一遍或打开录音，拖动两端圈选一段，再送进 Studio。',
        'Record or choose a take, mark a range, then bring the clip into Studio.',
      ),
      choose: t('选择本地录音', 'Choose recordings'),
      limits: t(
        '最多 3 遍 · 每遍 2 分钟内、24 MB 以内 · 支持拖放',
        'Drop up to 3 recordings · 2 minutes and 24 MB each',
      ),
      start: t('起点', 'Start'),
      end: t('终点', 'End'),
      all: t('整遍', 'Full take'),
      range: t('选区', 'Selection'),
      preview: t('送入 Studio…', 'Send to Studio…'),
      offline: t('本机处理 · 原声不上传', 'On device · No uploads'),
      guide: t('如何入轨', 'How to insert'),
    }
    document.documentElement.lang = zh ? 'zh-CN' : 'en'
    all('[data-copy]').forEach((el) => (el.textContent = copy[el.dataset.copy]))
    $('#language').textContent = zh ? 'EN' : '中文'
    $('#close').ariaLabel = t('关闭', 'Close')
    $('#menu').ariaLabel = t('管理录音', 'Manage takes')
    $('#range').ariaLabel = t('试听范围', 'Preview mode')
    $('#in').ariaLabel = copy.start + t('，秒', ', seconds')
    $('#out').ariaLabel = copy.end + t('，秒', ', seconds')
    render()
  }
  function status(msg) {
    $('#status').textContent = msg
  }
  function panel(title, html) {
    cancelDrag()
    pause()
    $('#detail').inert = false
    $('#title').textContent = title
    $('#detail').innerHTML = html
    if (!dialog.open) dialog.showModal()
    $('#close').focus()
  }
  $('#close').onclick = () => dialog.close()
  $('#language').onclick = () => {
    if (busy) return
    cancelDrag()
    pause()
    zh = !zh
    status('')
    translate()
  }
  const instructions = () =>
    t(
      '保存 WAV 后，在新版 Mac 或 iOS 版 Studio 打开目标工程，选择「导入音频」。保留下载文件名，确认插入小节后写入新轨。可撤销一次移除。',
      'Save the WAV. In an updated Mac or iOS Studio project choose Import audio, keep the download name and confirm the insertion bar. Undo removes the new track.',
    )
  $('#info').onclick = () =>
    panel(
      t('带到 Studio', 'Bring a clip to Studio'),
      '<p>' +
        instructions() +
        '</p><p>' +
        t(
          '旧版 Studio 可手动新建音轨后导入。Web Studio 目前不接收录音轨。',
          'In older versions create a new audio track manually first. Web Studio does not accept recorded tracks.',
        ) +
        '</p><p>' +
        t(
          '关闭前请保存新录音的选区。若浏览器允许，刷新后在同一标签页重选同一文件可恢复选区。',
          'Save your new clip before closing. When supported, reselect the same file in this tab after reload to restore the selection.',
        ) +
        '</p>',
    )
  $('#add').onclick = $('#pick').onclick = () => input.click()
  input.onchange = () => {
    const files = Array.from(input.files)
    input.value = ''
    addFiles(files)
  }
  addEventListener('dragover', (e) => e.preventDefault())
  addEventListener('drop', (e) => {
    e.preventDefault()
    if (!dialog.open) addFiles(Array.from(e.dataTransfer.files))
  })

  async function selectionKey(bytes) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      return (
        'bunla-sketch-1:' +
        Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('')
      )
    } catch {
      return null
    }
  }
  function remember(row) {
    if (!row.key) return
    try {
      sessionStorage.setItem(row.key, JSON.stringify([row.a, row.b, row.bar]))
    } catch {}
  }
  function restore(row) {
    if (!row.key) return false
    try {
      const [a, b, bar] = JSON.parse(sessionStorage.getItem(row.key))
      if (
        Number.isFinite(a) &&
        Number.isFinite(b) &&
        0 <= a &&
        b <= row.length &&
        b - a >= 0.0999 &&
        b - a <= 90.00001 &&
        Number.isInteger(bar) &&
        bar >= 1 &&
        bar <= 512
      ) {
        Object.assign(row, { a, b, bar })
        return true
      }
    } catch {}
    return false
  }
  // Check duration without a live audio device before expanding compressed data.
  function probe(file) {
    return new Promise((resolve, reject) => {
      const audio = document.createElement('audio'),
        src = URL.createObjectURL(file)
      const dispose = () => {
        clearTimeout(timer)
        audio.onerror = audio.onloadedmetadata = null
        audio.removeAttribute('src')
        URL.revokeObjectURL(src)
      }
      function fail() {
        dispose()
        reject(new Error('audio metadata'))
      }
      const timer = setTimeout(fail, 12000)
      audio.preload = 'metadata'
      audio.onerror = fail
      audio.onloadedmetadata = () => {
        const d = audio.duration
        dispose()
        if (Number.isFinite(d) && d > 0 && d <= 120.05) resolve()
        else reject(new Error('duration'))
      }
      audio.src = src
    })
  }
  function hasRoom(count) {
    if (takes.length + count <= 3) return true
    status(
      t('最多同时保留 3 遍，请先从菜单移除录音。', 'Keep up to three takes. Remove one from the menu first.'),
    )
    return false
  }
  function setBusy(value) {
    busy = value
    $('.layout').inert = value
    for (const el of all('#add, #pick, #record, #info, #language')) el.disabled = value
    $('#menu').disabled = value || !active
  }
  function appendTake(audio, key, recorded = false) {
    if (audio.duration < 0.1 || audio.duration > 120 || audio.numberOfChannels > 2) throw new Error('limits')
    do {
      serial = (serial % 99) + 1
    } while (takes.some((r) => r.n === serial))
    const row = {
      key,
      recorded,
      n: serial,
      a: 0,
      b: Math.min(audio.duration, recorded ? 90 : 8),
      bar: 1,
      length: audio.duration,
      audio,
      peaks: SketchPCM.peaks(audio, 320),
      thumb: SketchPCM.peaks(audio, 64),
    }
    takes.push(row)
    return row
  }
  function selectTake(row) {
    active = row
    rangeOnly = true
    cursor = row.a
    render()
  }
  async function addFiles(files) {
    if (!files.length || busy || dialog.open || !hasRoom(files.length)) return
    cancelDrag()
    pause()
    setBusy(true)
    let rejected = 0,
      restored = false,
      last
    status(t('正在本机读取…', 'Reading on device…'))
    try {
      for (const file of files) {
        if (!file.size || file.size > 24000000) {
          rejected++
          continue
        }
        try {
          await probe(file)
          const bytes = await file.arrayBuffer(),
            key = await selectionKey(bytes)
          const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes)
          const row = appendTake(audio, key)
          if (restore(row)) restored = true
          last = row
        } catch {
          rejected++
        }
      }
    } finally {
      setBusy(false)
      if (last) selectTake(last)
      status(
        rejected
          ? t(
              rejected + ' 份未读取。请选择浏览器支持的单声道或立体声录音，0.1–120 秒，最多 24 MB。',
              rejected + ' not loaded. Choose supported mono or stereo audio, 0.1–120 seconds, up to 24 MB.',
            )
          : restored
            ? t('已恢复本标签页的选区。', 'Restored the selection for this tab.')
            : '',
      )
    }
  }

  // The iOS host records PCM in the foreground. Browsers use their own audio-only
  // MediaRecorder codec. Both paths decode locally and join the same take library.
  const native = window.webkit?.messageHandlers?.bunlaSketch
  const recorderPanel = $('#capturing')
  let capture,
    captureID = 0

  function releaseStream(stream) {
    stream?.getTracks().forEach((track) => track.stop())
  }

  function endCapture(job, message, take) {
    if (capture !== job) return
    capture = null
    window.BunlaSuiteActivity?.set('capture', false)
    clearInterval(job.clock)
    clearTimeout(job.timeout)
    releaseStream(job.stream)
    setBusy(false)
    if (take) selectTake(take)
    recorderPanel.close()
    status(message)
    $(take ? '#listen' : '#record').focus({ preventScroll: true })
  }

  function failed(job, error) {
    endCapture(
      job,
      error?.name === 'NotAllowedError' || error?.name === 'SecurityError'
        ? t(
            '未获麦克风权限。请在设置中允许麦克风后重试，或添加本地录音。',
            'Allow microphone access in settings and retry, or add a local recording.',
          )
        : t(
            '未能录下这一遍。请检查输入设备，录满 0.1 秒后再停止，或添加本地录音。',
            'No take added. Check your input and record at least 0.1 s, or add a local recording.',
          ),
    )
  }

  function cancelCapture() {
    const job = capture
    if (!job) return
    if (native) native.postMessage({ command: 'cancel', id: job.id }).catch(() => {})
    if (job.recorder?.state === 'recording') job.recorder.stop()
    endCapture(job, t('已取消录音。', 'Recording cancelled.'))
  }

  function finishing(job) {
    clearInterval(job.clock)
    clearTimeout(job.timeout)
    releaseStream(job.stream)
    job.phase = 'finishing'
    $('#stopRecording').disabled = true
    $('#captureState').textContent = t('正在读取录音…', 'Preparing take…')
    job.timeout = setTimeout(() => failed(job), 15000)
  }

  function stopCapture(reason) {
    const job = capture
    if (!job || job.phase === 'finishing') return
    if (job.phase !== 'recording') return cancelCapture()
    job.reason = reason
    if (native) {
      native.postMessage({ command: 'stop', id: job.id }).catch((error) => failed(job, error))
    } else if (job.recorder.state === 'recording') {
      job.recorder.stop()
    }
    finishing(job)
  }

  function began(job) {
    if (capture !== job || job.phase !== 'requesting') return
    job.phase = 'recording'
    $('#captureState').textContent = t('正在录音', 'Recording')
    $('#stopRecording').disabled = false
    $('#stopRecording').focus()
    const start = performance.now()
    job.clock = setInterval(() => {
      $('#captureTime').textContent = clock(Math.min(120, (performance.now() - start) / 1000))
    }, 100)
    job.timeout = setTimeout(() => stopCapture('limit'), 120000)
    if (document.hidden) stopCapture('interrupted')
  }

  async function finishTake(job, blob) {
    if (job !== capture) return
    finishing(job)
    try {
      if (!blob.size || blob.size > 24000000) throw new Error('size')
      // Some browser recordings have no finite duration metadata. Decode only
      // this bounded, locally captured blob without passing through the file probe.
      let audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await blob.arrayBuffer())
      if (capture !== job) return
      if (audio.duration > 120) {
        const cut = new AudioBuffer({
          sampleRate: audio.sampleRate,
          length: audio.sampleRate * 120,
          numberOfChannels: audio.numberOfChannels,
        })
        for (let c = 0; c < audio.numberOfChannels; c++) cut.copyToChannel(audio.getChannelData(c), c)
        audio = cut
        job.reason = 'limit'
      }
      const row = appendTake(audio, null, true)
      const message =
        job.reason === 'interrupted'
          ? t('录音中断，已保留录到的部分。', 'Interrupted. Kept the recorded portion.')
          : job.reason === 'limit'
            ? t('录满两分钟，已自动停止。', 'Stopped at the two-minute limit.')
            : t(
                '新录音仅在本次使用中保留。关闭前请保存选区。',
                'New take held in this session. Save your clip before closing.',
              )
      const selection =
        row.length > 90
          ? t(' 已选前 90 秒。可拖动两端改选。', ' First 90 s selected. Drag the handles to adjust.')
          : ''
      endCapture(job, message + selection, row)
    } catch (error) {
      failed(job, error)
    }
  }

  async function recordBrowser(job) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    if (job !== capture) return releaseStream(stream)
    job.stream = stream
    if (document.hidden) return cancelCapture()
    const track = stream.getAudioTracks()[0]
    if (!track || track.muted || track.readyState !== 'live') throw new Error('no input')
    track.onended = track.onmute = () => {
      if (job === capture) stopCapture('interrupted')
    }
    const recorder = new MediaRecorder(stream)
    job.recorder = recorder
    const parts = []
    recorder.ondataavailable = (event) => {
      if (capture === job && event.data.size) parts.push(event.data)
    }
    recorder.onerror = (event) => failed(job, event.error)
    recorder.onstop = () => {
      if (capture !== job) return
      if (!job.reason) job.reason = 'interrupted'
      finishTake(job, new Blob(parts, { type: recorder.mimeType }))
    }
    recorder.start()
    began(job)
  }

  if (native) {
    addEventListener('bunlaRecording', (event) => {
      if (capture && capture.id === event.detail) began(capture)
    })
  }
  async function recordNative(job) {
    const result = await native.postMessage({ command: 'record', id: job.id })
    if (job !== capture) return
    if (result.status === 'denied') throw new DOMException('Microphone', 'NotAllowedError')
    if (result.status === 'cancelled') return endCapture(job, t('已取消录音。', 'Recording cancelled.'))
    if (!result.wav || result.wav.length > 32000000) throw new Error('no take')
    if (result.status !== 'stopped') job.reason = result.status
    const data = atob(result.wav)
    const bytes = new Uint8Array(data.length)
    for (let i = 0; i < data.length; ++i) bytes[i] = data.charCodeAt(i)
    await finishTake(job, new Blob([bytes], { type: 'audio/wav' }))
  }

  $('#record').onclick = async () => {
    if (busy || dialog.open || document.hidden) return
    if (!hasRoom(1)) return
    if (
      !native &&
      (!navigator.mediaDevices?.getUserMedia ||
        !window.MediaRecorder ||
        document.featurePolicy?.allowsFeature('microphone') === false)
    ) {
      return status(
        t(
          '此处无法录音。请在支持录音的安全页面重试，或添加本地录音。',
          'Recording unavailable. Try a supported secure page or add a local recording.',
        ),
      )
    }
    cancelDrag()
    pause()
    setBusy(true)
    status('')
    const job = { id: ++captureID, phase: 'requesting' }
    capture = job
    window.BunlaSuiteActivity?.set('capture', true)
    $('#captureState').textContent = t('等待麦克风权限…', 'Waiting for microphone…')
    $('#captureTime').textContent = clock(0)
    $('#stopRecording').disabled = true
    recorderPanel.showModal()
    try {
      if (native) await recordNative(job)
      else await recordBrowser(job)
    } catch (error) {
      failed(job, error)
    }
  }
  $('#stopRecording').onclick = () => stopCapture('stopped')
  $('#cancelRecording').onclick = cancelCapture
  recorderPanel.oncancel = (event) => {
    event.preventDefault()
    cancelCapture()
  }

  function wave(bins) {
    return (
      '<svg viewBox="0 0 ' +
      bins.length * 4 +
      ' 100" preserveAspectRatio="none" aria-hidden="true">' +
      Array.from(bins, (v, i) => {
        const h = Math.max(0.75, v * 48)
        return (
          '<rect fill="currentColor" x="' +
          i * 4 +
          '" y="' +
          (50 - h) +
          '" width="2.6" height="' +
          h * 2 +
          '" rx="1.2"/>'
        )
      }).join('') +
      '</svg>'
    )
  }
  function render() {
    const empty = !active
    $('#empty').hidden = !empty
    $('#tools').hidden = empty
    $('#menu').disabled = empty || busy
    $('#count').textContent = takes.length + ' / 3'
    $('#takes').replaceChildren()
    for (const row of takes) {
      const button = document.createElement('button')
      button.className = 'take'
      button.setAttribute('aria-pressed', row === active)
      button.innerHTML =
        '<b>' +
        number(row.n) +
        (row === active ? ' ✓' : '') +
        '</b>' +
        wave(row.thumb) +
        '<small>' +
        clock(row.length) +
        '</small>'
      button.onclick = () => {
        if (row === active) return
        cancelDrag()
        pause()
        active = row
        cursor = rangeOnly ? row.a : 0
        render()
        $('.take[aria-pressed=true]').focus({ preventScroll: true })
      }
      $('#takes').append(button)
    }
    if (empty) {
      try {
        if (Object.keys(sessionStorage).some((key) => key.startsWith('bunla-sketch-1:'))) {
          $('[data-copy="intro"]').textContent = t(
            '重新选择本页用过的原录音，即可恢复相应选区。',
            'Reselect an original recording from this tab to recover its selection.',
          )
        }
      } catch {}
      $('#length').textContent = '00:00.0'
      $('#which').textContent = 'BUNLA / SKETCH'
      $('#bounds').textContent = 'PCM · 48 kHz'
      return
    }
    $('#which').textContent = number(active.n) + t('　/　已选', '  /  Selected')
    $('#ruler').innerHTML = [0, 1, 2, 3, 4]
      .map((i) => '<span>' + Number(((i * active.length) / 4).toFixed(1)) + 's</span>')
      .join('')
    const bars = wave(active.peaks)
    $('#shape').innerHTML = '<div class="gray">' + bars + '</div><div class="color">' + bars + '</div>'
    paint()
    showPlay()
  }
  function bounds(side) {
    const { a, b, length } = active
    return side === 'a' ? [0, Math.max(0, b - 0.1)] : [Math.min(length, a + 0.1), length]
  }
  function paint() {
    if (!active) return
    const row = active,
      span = row.b - row.a
    $('#length').textContent = clock(span)
    $('#bounds').textContent = row.a.toFixed(1) + ' – ' + row.b.toFixed(1) + ' s'
    $('#nudgeIn b').textContent = row.a.toFixed(1) + 's'
    $('#nudgeOut b').textContent = row.b.toFixed(1) + 's'
    const left = (row.a / row.length) * 100,
      right = (row.b / row.length) * 100
    $('#wave').classList.toggle('near', (right - left) * $('#wave').clientWidth < 4600)
    $('#shape .color').style.clipPath = 'inset(0 ' + (100 - right) + '% 0 ' + left + '%)'
    for (const [s, el] of [
      ['a', $('#in')],
      ['b', $('#out')],
    ]) {
      const [lo, hi] = bounds(s)
      el.style.left = (s === 'a' ? left : right) + '%'
      for (const [k, v] of Object.entries({ min: lo, max: hi, now: row[s] }))
        el.setAttribute('aria-value' + k, v.toFixed(1))
    }
    all('#range button').forEach((b, i) => b.setAttribute('aria-pressed', !!i === rangeOnly))
    $('#toStudio').disabled = span > 90.000001
    $('#limit').hidden = !$('#toStudio').disabled
    $('#limit').textContent = t('请把选区缩短至 90 秒以内。', 'Shorten your selection to 90 seconds or less.')
    showTime()
  }
  function move(side, value) {
    const [lo, hi] = bounds(side)
    active[side] = Math.max(lo, Math.min(hi, Math.round(value * 10) / 10))
    cursor = rangeOnly ? active.a : 0
    paint()
  }

  // Trim in the source time domain. A cancelled gesture never commits a partial change.
  let drag
  function cancelDrag() {
    if (!drag) return
    const { side, original, previous } = drag
    drag = null
    active[side] = original
    cursor = previous
    paint()
  }
  for (const [side, selector, nudge] of [
    ['a', '#in', '#nudgeIn'],
    ['b', '#out', '#nudgeOut'],
  ]) {
    const handle = $(selector)
    handle.onpointerdown = (e) => {
      if (drag || busy || e.button !== 0) return
      e.preventDefault()
      pause()
      handle.focus({ preventScroll: true })
      handle.setPointerCapture(e.pointerId)
      drag = {
        side,
        pointer: e.pointerId,
        origin: e.clientX,
        original: active[side],
        previous: cursor,
        width: $('#wave').getBoundingClientRect().width,
      }
    }
    handle.onpointermove = (e) => {
      if (drag?.pointer === e.pointerId)
        move(side, drag.original + ((e.clientX - drag.origin) * active.length) / drag.width)
    }
    handle.onpointerup = (e) => {
      if (drag?.pointer !== e.pointerId) return
      drag = null
      remember(active)
    }
    handle.onlostpointercapture = handle.onpointercancel = (e) => {
      if (drag?.pointer === e.pointerId) cancelDrag()
    }
    handle.onkeydown = (e) => {
      if (drag) return
      const [lo, hi] = bounds(side),
        v = active[side],
        step = e.shiftKey ? 1 : 0.1
      const next = {
        ArrowLeft: v - step,
        ArrowDown: v - step,
        ArrowUp: v + step,
        ArrowRight: v + step,
        Home: lo,
        End: hi,
      }[e.key]
      if (!Number.isFinite(next)) return
      e.preventDefault()
      pause()
      move(side, next)
      remember(active)
    }
    $(nudge).onclick = () => {
      const [lo, hi] = bounds(side)
      panel(
        side === 'a' ? t('起点', 'Start') : t('终点', 'End'),
        '<div class="stepper"><button id="minus" class="round">−</button><output id="time"></output><button class="round" id="plus">+</button></div><div class="actions"><button id="cancel" class="glass">' +
          t('取消', 'Cancel') +
          '</button><button id="apply" class="primary">' +
          t('完成', 'Done') +
          '</button></div>',
      )
      let value = active[side]
      function step(delta) {
        value = Math.max(lo, Math.min(hi, value + delta))
        $('#time').textContent = value.toFixed(1) + ' s'
        $('#minus').disabled = value <= lo
        $('#plus').disabled = value >= hi
      }
      for (const [name, delta] of [
        ['minus', -0.1],
        ['plus', 0.1],
      ]) {
        const el = $('#' + name)
        el.ariaLabel = (delta > 0 ? '+' : '') + delta + t(' 秒', ' seconds')
        el.onclick = () => step(delta)
      }
      step(0)
      $('#cancel').onclick = () => dialog.close()
      $('#apply').onclick = () => {
        move(side, value)
        remember(active)
        dialog.close()
      }
    }
  }
  all('#range button').forEach(
    (b, i) =>
      (b.onclick = () => {
        if (drag || rangeOnly === !!i) return
        pause()
        rangeOnly = !!i
        cursor = i ? active.a : 0
        paint()
      }),
  )
  $('#wave').onclick = (e) => {
    if (e.target.closest('button') || drag) return
    const rect = $('#wave').getBoundingClientRect()
    pause()
    cursor = Math.min(
      rangeOnly ? active.b : active.length,
      Math.max(rangeOnly ? active.a : 0, ((e.clientX - rect.left) / rect.width) * active.length),
    )
    showTime()
  }
  addEventListener('resize', () => {
    cancelDrag()
    paint()
  })

  // Resume can await a system dialog. Discard stale starts, including those for a previous take.
  function showTime() {
    if (!active) return
    $('#head').hidden = false
    $('#head').style.left = (cursor / active.length) * 100 + '%'
    $('#playhead').textContent = clock(cursor)
    $('#mode').textContent = rangeOnly ? t('选区试听', 'Selection') : t('整遍试听', 'Full take')
    if (!reduced.matches)
      all('.reel i').forEach((el) => (el.style.transform = 'rotate(' + cursor * 84 + 'deg)'))
  }
  function showPlay() {
    const el = $('#listen')
    el.innerHTML = icon(playing ? 'pause' : 'play')
    el.ariaLabel = playing ? t('暂停', 'Pause') : t('试听', 'Listen')
    el.setAttribute('aria-pressed', !!playing)
  }
  function pause() {
    ticket++
    cancelAnimationFrame(frameId)
    if (!playing) return
    const { source, from, to, start } = playing
    cursor = Math.min(to, from + Math.max(0, context.currentTime - start))
    playing = null
    source.onended = null
    source.stop()
    source.disconnect()
    showPlay()
    showTime()
  }
  async function listen() {
    if (!active || busy || drag || dialog.open) return
    if (playing) {
      pause()
      return
    }
    const token = ++ticket
    try {
      context ??= new AudioContext()
      if (context.state !== 'running') await context.resume()
      if (ticket !== token || document.hidden) return
      if (context.state !== 'running') throw new Error('interrupted')
      const source = context.createBufferSource(),
        lo = rangeOnly ? active.a : 0,
        to = rangeOnly ? active.b : active.length
      const from = cursor >= to || cursor < lo ? lo : cursor,
        start = context.currentTime
      source.buffer = active.audio
      source.connect(context.destination)
      source.onended = () => {
        if (token !== ticket) return
        cancelAnimationFrame(frameId)
        source.disconnect()
        playing = null
        cursor = lo
        showPlay()
        showTime()
      }
      function tick() {
        if (token !== ticket) return
        if (context.state !== 'running') {
          pause()
          return
        }
        cursor = Math.min(to, from + Math.max(0, context.currentTime - start))
        showTime()
        frameId = requestAnimationFrame(tick)
      }
      source.start(start, from, to - from)
      playing = { source, from, to, start }
      showPlay()
      tick()
    } catch {
      if (ticket === token)
        status(
          t(
            '试听中断。检查音频输出后重试，选区已保留。',
            'Check output and try again. Your selection is safe.',
          ),
        )
    }
  }
  $('#listen').onclick = listen
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drag) cancelDrag()
    if (e.code === 'Space' && e.target === document.body && !dialog.open && !e.repeat && active) {
      e.preventDefault()
      listen()
    }
  })
  function interrupt() {
    cancelDrag()
    pause()
  }
  function background() {
    interrupt()
    if (capture) stopCapture('interrupted')
  }
  addEventListener('bunla-suite-pause', pause)
  addEventListener('pagehide', background)
  addEventListener('blur', interrupt)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) background()
  })

  $('#menu').onclick = () => {
    if (!active || busy) return
    panel(
      number(active.n),
      '<p>' +
        (active.recorded
          ? t(
              '移除后无法恢复这一遍。请先保存需要的选区。',
              'This take cannot be recovered. Save your clip before removing it.',
            )
          : t(
              '只移除本页的录音和选区。原始文件不受影响。',
              'Remove this take and its selection from this page. The original stays unchanged.',
            )) +
        '</p><div class="actions"><button id="cancel" class="glass">' +
        t('取消', 'Cancel') +
        '</button><button id="remove" class="glass">' +
        t('移除这一遍', 'Remove take') +
        '</button></div>',
    )
    $('#cancel').onclick = () => dialog.close()
    $('#remove').onclick = () => {
      if (active.key)
        try {
          sessionStorage.removeItem(active.key)
        } catch {}
      const i = takes.indexOf(active)
      takes.splice(i, 1)
      active = takes[i] || takes.at(-1)
      cursor = active && rangeOnly ? active.a : 0
      dialog.close()
      status('')
      render()
      $(active ? '.take[aria-pressed=true]' : '#pick').focus()
    }
  }

  // Freeze the reviewed excerpt. The sole transferable object is regenerated from those frames.
  $('#toStudio').onclick = () => {
    if (!active || busy || drag) return
    const row = active,
      { audio, a, b, n } = row
    const canShare = !!native || (!!navigator.canShare && !!navigator.share)
    panel(
      t('送入 Studio', 'Send to Studio'),
      '<div class="strip gold"><b>' +
        number(n) +
        ' · ' +
        a.toFixed(1) +
        ' – ' +
        b.toFixed(1) +
        ' s</b>' +
        wave(SketchPCM.peaks(audio, 150, a, b)) +
        '<small>' +
        t('仅选区', 'Selection only') +
        ' · ' +
        (b - a).toFixed(1) +
        ' s · WAV</small></div>' +
        '<label for="dest">' +
        t('Studio 新轨 · 起始小节', 'New Studio track · Start bar') +
        '</label>' +
        '<div class="stepper"><button class="round" id="earlier" aria-label="' +
        t('上一小节', 'Previous bar') +
        '">−</button><input type="number" inputmode="numeric" id="dest" min="1" max="512" step="1" required><button class="round" id="later" aria-label="' +
        t('下一小节', 'Next bar') +
        '">+</button></div>' +
        '<p>' +
        instructions() +
        '</p><p id="problem" role="alert"></p><div class="actions"><button id="cancel" class="glass">' +
        t('取消', 'Cancel') +
        '</button>' +
        (canShare ? '<button id="share" class="glass">' + t('分享', 'Share') + '</button>' : '') +
        '<button id="save" class="primary">' +
        t('保存 WAV', 'Save WAV') +
        '</button></div>',
    )
    const dest = $('#dest')
    dest.value = row.bar
    function validate() {
      const bar = dest.valueAsNumber,
        valid = dest.validity.valid && Number.isInteger(bar)
      $('#earlier').disabled = !valid || bar === 1
      $('#later').disabled = !valid || bar === 512
      $('#save').disabled = !valid
      if (canShare) $('#share').disabled = !valid
      $('#problem').textContent = valid
        ? ''
        : t('请输入 1 至 512 的整数。', 'Enter a whole bar from 1 to 512.')
      return valid
    }
    dest.oninput = validate
    for (const [id, step] of [
      ['earlier', -1],
      ['later', 1],
    ]) {
      $('#' + id).onclick = () => {
        dest.value = dest.valueAsNumber + step
        validate()
      }
    }
    validate()
    $('#cancel').onclick = () => dialog.close()
    async function handoff(share) {
      if (!validate() || row !== active) return
      const bar = dest.valueAsNumber,
        detail = $('#detail')
      detail.inert = true
      try {
        const file = new File([SketchPCM.wav(audio, a, b)], 'Bunla-Sketch-T' + n + '-B' + bar + '.wav', {
          type: 'audio/wav',
        })
        if (native) {
          const wav = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(reader.result.split(',')[1])
            reader.onerror = () => reject(reader.error)
            reader.readAsDataURL(file)
          })
          if (!dialog.open || !dest.isConnected) return
          const outcome = await native.postMessage({
            command: share ? 'share' : 'save',
            name: file.name,
            wav,
          })
          if (outcome === 'cancelled') throw new DOMException('Cancelled', 'AbortError')
          if (outcome !== 'completed') throw new Error('handoff failed')
        } else if (share) {
          if (!navigator.canShare({ files: [file] })) throw new Error('unsupported')
          await navigator.share({ files: [file] })
        } else {
          const link = document.createElement('a')
          link.download = file.name
          link.href = URL.createObjectURL(file)
          document.body.append(link)
          link.click()
          link.remove()
          setTimeout(() => URL.revokeObjectURL(link.href), 30000)
        }
        if (!dialog.open || row !== active || !dest.isConnected) return
        row.bar = bar
        remember(row)
        dialog.close()
        status(
          t(
            '已请求' +
              (share ? '分享' : '保存') +
              ' ' +
              file.name +
              '。在 Studio 中选择「导入音频」完成入轨。',
            (share ? 'Share' : 'Save') +
              ' requested for ' +
              file.name +
              '. Choose Import audio in Studio to finish.',
          ),
        )
      } catch (err) {
        if (dest.isConnected)
          $('#problem').textContent =
            err.name === 'AbortError'
              ? t('已取消，选区已保留。', 'Cancelled. Selection retained.')
              : t('选区已保留。请重试或选择保存 WAV。', 'Selection retained. Try again or save a WAV.')
      } finally {
        if (dest.isConnected) detail.inert = false
      }
    }
    $('#save').onclick = () => handoff(false)
    if (canShare) $('#share').onclick = () => handoff(true)
  }
  translate()
})()

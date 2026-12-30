// Offline A/B inspection. Keep source buffers, playback and edits in the page.
function review() {
  const tracks = [null, null]
  const maxNotes = 400,
    maxBytes = 24 * 1024 * 1024,
    maxSeconds = 180
  let ctx,
    engine,
    frame,
    pending,
    resuming = false,
    playAttempt = 0
  let side = 0,
    match = true,
    blind = false,
    bpm = 92,
    base = 1
  let notes = [],
    selected = 0,
    draft = null,
    dirty = false
  const letter = (i) => (i ? 'B' : 'A')
  const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const integer = (n, start, end) => Number.isInteger(n) && n >= start && n <= end
  const point = (s, offset = 0) => {
    const beat = Math.floor((s * bpm) / 60)
    if (projectScore) {
      const start = SuiteScore.secondsAtBeat(projectScore, (base - 1) * 4)
      if (start + s >= SuiteScore.secondsAtBeat(projectScore, projectScore.bars * 4)) return '超出工程'
      const p = Math.floor(SuiteScore.beatAtSeconds(projectScore, start + s))
      return (Math.floor(p / 4) + 1 + offset) + ' 小节 · 第 ' + (p % 4 + 1) + ' 拍'
    }
    return `${base + offset + Math.floor(beat / 4)} 小节 · 第 ${(beat % 4) + 1} 拍`
  }
  const stamps = (s) => {
    const ms = Math.round(s * 1000)
    return pad(ms / 60000) + ':' + pad((ms / 1000) % 60) + '.' + String(ms % 1000).padStart(3, '0')
  }
  const dirtyPage = () => dirty || Boolean(draft?.text.trim())
  const replaceOK = () =>
    !dirtyPage() || window.confirm('当前批注或草稿还没有导出。继续将丢弃这些更改，确定替换吗？')
  $main.innerHTML = `<section class="rev">
  <div class="bar"><div>${eye('review', '双轨试听 · 4/4 拍')}<h1>版本对比</h1></div>
  <div class="row wrap">${btn('blind', '隐藏版本名', null, 'pill glass')}<button class="pill glass" id="match">等响 <i></i></button></div></div>
  <div class="surface comparison">
  <div class="row apart revLegend">
   <div class="row wrap">
    ${times(
      2,
      (i) => `<button class="pill glass revLoad" id="load${i}">${ic('plus')}导入 ${letter(i)}</button>
    <input type="file" accept="audio/*,.wav,.m4a,.mp3,.flac" id="file${i}" hidden>`,
    )}
   </div>
   <button class="ghost" id="gridOpen" title="设置小节和速度"></button>
  </div>
  <div class="row apart wrap revStatus"><small role="status" id="revStatus"></small><button id="cancelLoad" class="ghost" hidden>取消</button></div>
  <div class="compGrid">
  <div class="revLabels">${times(2, (i) => `<button class="revChoice" data-side="${i}"><b class="num">${letter(i)}</b><span><strong></strong><small></small></span></button>`)}</div>
  <div class="timeline" id="timeline">
    <div class="ruler"></div>
    ${times(
      2,
      (i) => `<div class="mixLane">
    <svg viewBox="0 0 960 116" preserveAspectRatio="none" aria-hidden="true"></svg>
    <button class="pickLane" data-pick="${i}">${ic('review')} 选择音频 ${letter(i)}</button></div>`,
    )}
    <div class="ticks"></div><div class="pins"></div><div id="vLine"></div>
    <input type="range" id="seek" aria-label="两版共同位置" min="0" step="0.001" max="1" value="0">
  </div></div>
  <div class="revActions tools">
   <div class="row">${btn('compare', '播放', 'play', 'round fill lg')}<div><b id="revPosition"></b><div><small id="revTime"></small></div></div></div>
   ${chips('abSwitch', ['A', 'B'], 0)}
   ${btn('write', '写批注', 'bubble', 'pill glass')}
  </div></div>
  <div class="row apart wrap noteRow"><h2>定位批注 <small id="noteCount"></small></h2>
    <div class="row wrap">
    <button id="moved" class="ghost"></button>
    ${btn('collectNotes', '合并批注', null, 'pill glass')}
    <input type="file" id="collectFile" multiple accept=".json,.bunlareview" hidden>
    ${btn('openNotes', '打开批注', null, 'pill glass')}
    <input type="file" id="noteFile" accept=".json,.bunlareview" hidden>
    ${btn('downloadNotes', '导出批注', 'send', 'pill glass')}
    </div>
  </div>
  <div class="row wrap revPeople">
   <button id="chooseProject" class="ghost">关联 Studio 工程</button>
   <input id="projectFile" type="file" accept=".json" hidden>
   <small class="flex" id="projectName">可选 · 使用 Studio 导出的 JSON</small>
   <label>署名 <input id="reviewAuthor" maxlength="40" placeholder="匿名"></label>
  </div>
  <div id="notes"></div>
  <small class="revFoot" id="levelHint"></small>
  </section>`

  function status(message, warning = false) {
    $('#revStatus').textContent = message
    $('#revStatus').classList.toggle('gold', warning)
  }
  function summary() {
    if (!engine) return '选择两份起点对齐的混音 · 每份最多 24 MB、3 分钟。音频仅在本机处理。'
    return (
      (tracks[0].digest === tracks[1].digest ? '两版内容一致。' : '') +
      '共同试听区间　00:00 – ' +
      time(engine.duration) +
      (Math.abs(tracks[0].buffer.duration - tracks[1].buffer.duration) > 0.001
        ? '　·　已按较短版本循环'
        : '　·　循环播放')
    )
  }
  function syncControls() {
    const ready = Boolean(engine && !pending)
    for (const el of all('#compare,#blind,#match,#write,#seek,#openNotes,#collectNotes,#abSwitch button'))
      el.disabled = !ready
    $('#seek').hidden = $('#vLine').hidden = !engine
    $('#gridOpen').disabled = Boolean(pending)
    $('#cancelLoad').hidden = !pending
    $('#downloadNotes').disabled = !ready || !notes.length
    $('#moved').hidden = !notes.length
    $('#moved').disabled = !ready
    for (const el of all('.revLoad,.pickLane,.revChoice,.noteView')) el.disabled = Boolean(pending)
  }
  function updateSelection() {
    choose('#abSwitch', side)
    all('.revChoice').forEach((el, i) => {
      const track = tracks[i],
        active = Boolean(engine) && side === i
      const gain = match && engine ? engine.trimDB[i] : 0
      el.setAttribute('aria-pressed', String(active))
      const label = blind ? '版本 ' + letter(i) : track?.name || '待导入'
      el.querySelector('strong').textContent = label
      el.title = label
      el.querySelector('small').textContent = !track
        ? '选择文件'
        : blind
          ? active
            ? '当前版本'
            : '切到此版'
          : engine
            ? gain.toFixed(1) + ' dB'
            : time(track.buffer.duration)
      const lane = all('.mixLane')[i]
      lane.classList.toggle('focus', active)
      lane.querySelector('svg').style.transform = 'scaleY(' + Math.pow(10, gain / 20) + ')'
    })
    $('#levelHint').textContent = match
      ? '等响按两版的平均能量（RMS）估算，仅衰减试听电平，最多 18 dB。原文件保持不变。'
      : '已按原始电平试听。切换前请留意两版的音量差。'
    $('#blind').setAttribute('aria-pressed', String(blind))
    $('#blind').textContent = blind ? '显示版本名' : '隐藏版本名'
    $('#match').setAttribute('aria-pressed', String(match))
    update()
  }
  function update() {
    const pos = engine?.position || 0,
      d = engine?.duration || 0
    $('#revTime').textContent = engine ? letter(side) + '　' + time(pos) + ' / ' + time(d) : '00:00.0 / --:--'
    $('#revPosition').textContent = engine ? point(pos) : '准备试听'
    $('#seek').setAttribute('aria-valuetext', point(pos))
    $('#seek').value = pos
    $('#vLine').style.left = (d ? (pos / d) * 100 : 0) + '%'
  }
  function select(i) {
    if (!engine) return
    side = i
    engine.select(i)
    updateSelection()
  }
  function playIcon(on) {
    const el = $('#compare')
    el.innerHTML = ic(on ? 'pause' : 'play')
    el.title = on ? '暂停' : '播放'
    el.setAttribute('aria-label', el.title)
  }
  function stop() {
    playAttempt++
    resuming = false
    cancelAnimationFrame(frame)
    engine?.pause()
    playIcon(false)
    update()
  }
  async function play() {
    if (!engine || pending) return
    if (engine.playing || resuming) return stop()
    resuming = true
    const t = engine,
      k = ++playAttempt
    try {
      await t.play()
      if (k !== playAttempt) return
      resuming = false
      playIcon(true)
      let last = -100
      function tick(now) {
        if (k !== playAttempt || !t.playing) return
        if (!reduced.matches || now - last >= 150) {
          update()
          last = now
        }
        frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    } catch {
      if (t === engine && k === playAttempt) {
        stop()
        status('当前浏览器无法播放，请重新点击播放。', true)
      }
    }
  }
  function waveform(buffer, duration) {
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
    const middle = 58 / channels.length,
      size = Math.min(buffer.length, Math.round(duration * buffer.sampleRate))
    return channels
      .map((ch, lane) => {
        const y = middle * (2 * lane + 1)
        let path = ''
        for (let i = 0; i < 480; i++) {
          const start = Math.floor((i * size) / 480),
            end = Math.floor(((i + 1) * size) / 480)
          let peak = 0
          for (let j = start; j < end; j++) peak = Math.max(peak, Math.abs(ch[j]))
          const h = Math.max(0.5, Math.min(1, peak) * (middle - 2))
          path += `M${2 * i + 1} ${(y - h).toFixed(2)}v${(h * 2).toFixed(2)}`
        }
        return `<path d="${path}" stroke="currentColor" stroke-width="1.5"/>`
      })
      .join('')
  }
  function draw() {
    $('#write').textContent = draft ? '继续批注' : '写批注'
    const d = engine?.duration || tracks.find(Boolean)?.buffer.duration || 0
    $('#seek').max = d || 1
    $('.ruler').innerHTML = d
      ? times(
          4,
          (i) => `<span>${d < 4 ? ((d * i) / 4).toFixed(2) + 's' : time((d * i) / 4).slice(0, 5)}</span>`,
        )
      : ''
    tracks.forEach((track, i) => {
      const lane = all('.mixLane')[i]
      lane.querySelector('svg').innerHTML = track ? waveform(track.buffer, d) : ''
      lane.querySelector('button').hidden = Boolean(track)
      $('#load' + i).innerHTML = ic(track ? 'repeat' : 'plus') + (track ? '更换 ' : '导入 ') + letter(i)
    })
    $('#gridOpen').innerHTML = ic('timer') + bpm + ' BPM　·　第 ' + base + ' 小节起'
    updateSelection()
    list()
  }
  // Probe before allocating decoded audio. Unrecognized or indefinite files are never decoded.
  async function metadata(file, signal) {
    const media = document.createElement('audio'),
      url = URL.createObjectURL(file)
    try {
      return await new Promise((resolve, reject) => {
        const fail = () => reject(new Error('无法读取时长，请使用本地 WAV、MP3 或其他受支持的音频。'))
        const timeout = setTimeout(fail, 12000)
        media.onloadedmetadata = () => {
          clearTimeout(timeout)
          resolve(media.duration)
        }
        media.onerror = () => {
          clearTimeout(timeout)
          fail()
        }
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timeout)
            fail()
          },
          { once: true },
        )
        media.preload = 'metadata'
        media.src = url
      })
    } finally {
      media.onerror = media.onloadedmetadata = null
      media.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }
  async function decode(file, signal) {
    if (!file.size || file.size > maxBytes) throw Error('文件为空或超过 24 MB。')
    if (!globalThis.crypto?.subtle) throw Error('请在支持本地文件校验的浏览器中打开 Review。')
    const seconds = await metadata(file, signal)
    if (!(seconds >= 0.1 && seconds <= maxSeconds)) throw Error('请选择 0.1 秒至 3 分钟的音频。')
    if (signal.aborted) return
    ctx ??= new AudioContext()
    const data = await file.arrayBuffer()
    const hash = await crypto.subtle.digest('SHA-256', data)
    if (signal.aborted) return
    const digest = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
    const buffer = await ctx.decodeAudioData(data).catch(() => {
      throw Error('无法解码音频，请使用可播放的本地文件。')
    })
    if (buffer.numberOfChannels > 2 || buffer.duration < 0.1 || buffer.duration > maxSeconds)
      throw Error('仅支持 0.1 秒至 3 分钟的单声道或立体声音频。')
    for (let i = 0; i < buffer.numberOfChannels; i++) {
      if (buffer.getChannelData(i).some((x) => !Number.isFinite(x) || Math.abs(x) > 4))
        throw Error('音频含无效电平，无法试听。')
    }
    return { name: file.name, buffer, digest }
  }
  async function load(file, i) {
    if (!file || pending) return
    stop()
    pending = new AbortController()
    const signal = pending.signal
    syncControls()
    status('正在校验版本 ' + letter(i) + ' …')
    try {
      const track = await decode(file, signal)
      if (signal.aborted) return
      const next = tracks.slice()
      next[i] = track
      const changed = tracks[i]?.digest !== track.digest
      if (changed && !replaceOK()) {
        status(summary())
        return
      }
      if (next.every(Boolean)) {
        const candidate = new CompareTransport(ctx)
        try {
          candidate.load(next[0].buffer, next[1].buffer)
          candidate.select(side)
          candidate.match(match)
        } catch (error) {
          candidate.dispose()
          throw error
        }
        engine?.dispose()
        engine = candidate
      }
      if (changed) {
        notes = []
        selected = 0
        draft = null
        dirty = false
      }
      tracks[i] = track
      draw()
      status(summary())
    } catch (error) {
      if (!signal.aborted) status(error.message || '导入失败，原版本已保留。', true)
    } finally {
      pending = null
      syncControls()
    }
  }
  click('#cancelLoad', () => {
    pending?.abort()
    $('#cancelLoad').hidden = true
    status('已取消，原有音频和批注保留。')
  })
  tracks.forEach((_, i) => {
    const file = $('#file' + i)
    function pick() {
      stop()
      file.click()
    }
    click('#load' + i, pick)
    click('[data-pick="' + i + '"]', pick)
    click('[data-side="' + i + '"]', () => (engine ? select(i) : pick()))
    file.onchange = () => {
      const data = file.files[0]
      file.value = ''
      load(data, i)
    }
  })

  function highlight() {
    all('.noteView').forEach((el, i) => el.setAttribute('aria-current', String(i === selected)))
    $('#moved').textContent = notes[selected]?.offset != null ? '查看新位置' : '对照改编版'
  }
  function list() {
    $('#noteCount').textContent = notes.length
    $('.pins').innerHTML = notes
      .map((n) => `<i style="left:${(100 * n.seconds) / engine.duration}%"></i>`)
      .join('')
    $('#notes').innerHTML =
      notes
        .map(
          (n, i) => `<button class="noteView" data-id="${i}"><span class="noteBadge">${letter(n.side)}</span>
      <span class="flex"><b>${esc(n.text)}</b><small>${n.author ? esc(n.author) + " · " : ""}${point(n.seconds)}　·　${stamps(n.seconds)}${n.offset != null ? '　·　改编版 ' + point(n.seconds, n.offset) : ''}</small></span>${ic('right')}</button>`,
        )
        .join('') || '<small>切换 A、B 找到差异，点「写批注」记录当前版本与拍点。</small>'
    all('.noteView').forEach(
      (el, i) =>
        (el.onclick = () => {
          stop()
          selected = i
          highlight()
          const n = notes[i]
          engine.seek(n.seconds)
          select(n.side)
          tell('已定位至 ' + letter(n.side) + ' · ' + point(n.seconds))
        }),
    )
    highlight()
    syncControls()
  }
  function reviewChanges() {
    const n = notes[selected]
    if (!n) return
    sheet(
      '核对改编版的同一处',
      `<div class="well quote"><small>原版 ${letter(n.side)} · ${point(n.seconds)}</small><p>${esc(n.text)}</p></div>
      <label class="revField">此前增加的小节数（删减填负数）<input id="offset" type="number" min="-9999" max="9999" step="1" value="${n.offset ?? 4}"></label>
      <h2 class="gold" id="suggested"></h2>
      <small>按 4/4 拍手动对照，原版批注和跳转位置始终保留。若旋律不符，请取消。</small>
      <div class="row wrap apart">${btn('keep', '取消', null, 'pill glass')}${btn('adopt', '确认新位置', 'check', 'pill fill')}</div>`,
    )
    const el = $('#offset')
    el.oninput = () => {
      const delta = el.valueAsNumber
      const valid = integer(delta, -9999, 9999) && base + Math.floor((n.seconds * bpm) / 240) + delta >= 1
      $('#adopt').disabled = !valid
      $('#suggested').textContent = valid ? '改编版 · ' + point(n.seconds, delta) : '请输入有效的整数小节差'
    }
    el.oninput()
    click('#keep', () => $dlg.close())
    click('#adopt', () => {
      n.offset = el.valueAsNumber
      dirty = true
      $dlg.close()
      list()
      tell('已保留原版位置。请导出批注以保存。')
    })
  }
  function write() {
    stop()
    if (notes.length >= maxNotes) return tell('当前批注已达 400 条，请导出保存。')
    draft ??= { side, seconds: engine.position, text: '' }
    const target = draft
    sheet(
      '给这一拍写批注',
      `<p class="mint">${letter(target.side)} · ${point(target.seconds)} · ${stamps(target.seconds)}</p>
      <textarea id="thought" maxlength="240" rows="4" placeholder="这一拍想保留什么？" aria-label="批注"></textarea>
      <small>关闭会保留本页草稿。保存后请导出文件，便于下次打开。</small>
      <div class="row apart wrap">${btn('discard', '放弃草稿', null, 'pill glass')}${btn('saveNote', '保存批注', 'pin', 'pill fill')}</div>`,
    )
    $dlg.onclose = () => {
      if (draft === target && !draft.text.trim()) draft = null
      $('#write').textContent = draft ? '继续批注' : '写批注'
      $dlg.onclose = null
    }
    const field = $('#thought')
    field.value = target.text
    field.oninput = () => {
      target.text = field.value
      $('#saveNote').disabled = !target.text.trim()
    }
    field.oninput()
    field.focus()
    click('#discard', () => {
      draft = null
      $dlg.close()
    })
    click('#saveNote', () => {
      const author = $('#reviewAuthor').value.trim()
      if (/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(author)) return tell('请检查署名。')
      notes.unshift({ ...target, author, text: target.text.trim() })
      selected = 0
      dirty = true
      draft = null
      $dlg.close()
      list()
      tell('批注已留在本页 · ' + letter(target.side) + ' 版')
    })
  }
  function grid() {
    sheet(
      '节拍与起点',
      `<label class="revField">每分钟拍数<input type="number" min="20" max="300" id="bpm" value="${bpm}"></label>
      <label class="revField">第一拍所在小节<input type="number" min="1" max="9999" id="base" value="${base}"></label>
      <p>按固定速度和 4/4 拍定位。调整后会按原时间重新计算拍点并清除改编版的对照位置，音频速度不变。</p>
      <small>速度 20–300 BPM，起始小节 1–9999，均为整数。</small>
      ${btn('applyGrid', '应用', 'check', 'pill fill')}`,
    )
    const tempo = $('#bpm'),
      bar = $('#base')
    tempo.oninput = bar.oninput = () => {
      $('#applyGrid').disabled = !integer(tempo.valueAsNumber, 20, 300) || !integer(bar.valueAsNumber, 1, projectScore?.bars ?? 9999)
    }
    if (projectScore) tempo.disabled = true
    click('#applyGrid', () => {
      if (bpm !== tempo.valueAsNumber || base !== bar.valueAsNumber) {
        bpm = tempo.valueAsNumber
        base = bar.valueAsNumber
        if (notes.length) {
          dirty = true
          for (const n of notes) delete n.offset
        }
      }
      $dlg.close()
      draw()
    })
  }
  function download() {
    stop()
    const doc = commentDoc()
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(doc)], { type: 'application/json' }))
    link.download = 'Bunla-Review.json'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    dirty = false
    tell('已请求下载保存的批注。请核对文件，音频和未保存草稿未包含。')
  }
  let project = null, projectScore = null, loading = false
  const pair = () => tracks.map(t => t.digest)
  const commentDoc = () => ({format:'bunla-review/2', pair:pair(), bpm, base, project, notes})
  click('#chooseProject', () => $('#projectFile').click())
  $('#projectFile').onchange = async e => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f || loading || pending) return
    loading = true
    stop()
    try {
      if (!f.size || f.size > 8388608) throw Error()
      const {score} = SuiteScore.fromJSON(await f.text())
      const id = await SuiteScore.reviewID(score)
      if (id === project) return
      if (notes.length || draft) {
        status('已有批注，请先导出。在新窗口关联工程后再写批注。', true)
        return
      }
      project = id
      projectScore = score
      bpm = Math.round(score.bpm)
      base = 1
      $('#projectName').textContent = score.title + ' · ' + id.slice(0, 8)
      draw()
      status('已关联 Studio 工程。请使用同一版工程、同一起始小节的混音。')
    } catch {
      status('关联失败。请选择 Studio 导出的工程 JSON，限 8 MiB。原批注未变。', true)
    } finally { loading = false }
  }
  click('#collectNotes', () => $('#collectFile').click())
  $('#collectFile').onchange = e => {
    const files = Array.from(e.target.files)
    e.target.value = ''
    if (files.length) openNotes(files, true)
  }
  async function openNotes(files, merge = false) {
    if (!files[0] || pending || !engine || loading) return
    stop()
    const source = engine
    loading = true
    try {
      if (files.length > 20 || files.some(file => file.size > 1024 * 1024)) throw Error()
      const raw = await Promise.all(files.map(async file => JSON.parse(await file.text())))
      if (source !== engine || pending) return
      const docs = raw.map(doc => ReviewMerge.read(doc, pair(), engine.duration, project))
      const context = merge && notes.length ? commentDoc() : docs[0]
      if (projectScore && context.base > projectScore.bars) throw Error()
      let next = merge ? notes : []
      for (const doc of docs) next = ReviewMerge.merge({...context, notes:next}, doc)
      if (!merge && !replaceOK()) return
      const added = next.length - notes.length
      if (merge && notes.length && !added) return status('已核对，批注全部重复。')
      stop()
      notes = merge ? next : docs[0].notes
      selected = 0
      dirty = merge
      if (!merge) draft = null
      bpm = context.bpm
      base = context.base
      draw()
      status(merge ? '新增 ' + added + ' 条批注，已去重。离开前请导出。' : '已核对音频并打开 ' + notes.length + ' 条批注。')
    } catch (err) {
      const conflict = /文件配对|这对文件|项目|基准小节/.test(err.message)
      status((conflict ? '工程、起始位置、速度或 A/B 音频不匹配。' : '批注文件无效或条数超限。') + '原批注和音频未变。', true)
    } finally { loading = false }
  }

  $('#noteFile').onchange = (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    openNotes([f])
  }
  click('#openNotes', () => {
    stop()
    $('#noteFile').click()
  })
  click('#downloadNotes', download)
  click('#gridOpen', grid)
  click('#compare', play)
  click('#write', write)
  click('#moved', reviewChanges)
  click('#match', () => {
    match = !match
    engine.match(match)
    updateSelection()
  })
  click('#blind', () => {
    blind = !blind
    updateSelection()
  })
  $('#seek').oninput = (e) => {
    const time = e.target.valueAsNumber
    stop()
    engine.seek(Math.min(engine.duration - 0.0001, time))
    update()
  }
  onChoice('#abSwitch', select)
  pauseView = stop
  dispose = () => {
    stop()
    engine?.dispose()
    ctx?.close()
  }
  shortcut = (e) => {
    if (!engine || pending) return
    if (e.code === 'Space') {
      e.preventDefault()
      play()
    }
    if (e.code === 'KeyA' || e.code === 'KeyB') select(+(e.code === 'KeyB'))
  }
  // Never let a hidden preview continue indefinitely or restart after a suspended context.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop()
  })
  addEventListener('bunla-suite-pause', stop)
  addEventListener('pagehide', stop)
  addEventListener('beforeunload', (e) => {
    if (dirtyPage()) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  draw()
  status(summary())
}

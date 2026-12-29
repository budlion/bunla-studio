// An independent recorder. The paired endpoint only receives timing and control data.
function remote() {
  const now = () => performance.now()
  const unique = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
  const tabMatch = location.hash.match(/^#control-([a-f0-9]{32})$/)
  let host = !tabMatch && location.hash !== '#control'
  const transport = {
    idle: '启用麦克风',
    asking: '取消准备',
    ready: '倒数开录',
    count: '取消倒数',
    rec: '停止',
    saving: '保存中',
  }
  const names = {
    idle: '麦克风已关闭',
    asking: '等待授权',
    ready: '已启用麦克风',
    count: '倒数准备',
    rec: '录音中',
    saving: '正在整理录音',
  }
  const labels = { flag: '标记', undo: '撤销', stop: '停止', cancel: '取消', start: '倒数准备' }
  const defaultMessage = '在录音设备上启用麦克风，倒数三秒后录制。'
  let phase = 'idle',
    take = 0,
    takeId = unique(),
    marks = [],
    started = 0,
    elapsed = 0,
    stream = null,
    recorder = null
  let phaseTimer,
    requestNo = 0,
    levelMeter = null,
    ctx = null,
    levelData = null,
    history = [],
    lastSample = -1
  let session = null,
    last = null,
    pending = null,
    unk = false,
    command = null,
    confirmTake = null
  const localConnection = '仅本机'
  const hostMessage = (msg) => ($('#remLabInfo').textContent = msg)
  const note = (msg) => ($('#remNotice').textContent = msg)
  const status = (msg) => ($('#remPairInfo').textContent = msg)
  const scope = () => (phase === 'rec' ? Math.max(0, (now() - started) / 1000) : elapsed)
  // The bundled Studio page is only a controller. No audio leaves Recorder3.
  const studio = window.webkit?.messageHandlers?.studioCapture
  let permit = '', starting = false
  const post = op => studio?.postMessage({op, permit})
  if (studio) {
    host = true
    transport.idle = '等待本机授权'
    names.idle = 'Studio 待授权'
    names.ready = 'Studio 已准备'
    names.asking = '等待 Studio'
    names.saving = '等待 Studio 确认'
    window.setStudioState = (state, id, seconds) => {
      if (state === 'ready') {
        if (!session?.approved || phase !== 'idle') return
        takeId = unique()
        permit = id
        phase = 'ready'
        note('已授权一次开录，60 秒有效。')
      } else if (state === 'rec' && id === permit && id) {
        starting = false
        if (phase !== 'rec') started = now() - seconds * 1000
        phase = 'rec'
        note('Studio 录音中 · 点旗子标记')
      } else if (state === 'idle') {
        clearTimeout(phaseTimer)
        if (phase === 'rec') elapsed = scope()
        permit = ''
        phase = 'idle'
        starting = false
        note('请在 Studio 核对录音与本机授权。')
      } else return
      updateLog()
      paint()
      broadcast()
    }
  }

  $main.innerHTML = `
 <div id="remMode" class="bar">
   <div><h1 id="remTitle"></h1><small id="remDesc"></small></div>
   ${chips('remRoles', ['录音主机', '遥控端'], +!host)}
 </div>
 <section class="rem">
   <div class="remDesk">
     <div class="surface remStudio">
       <div class="row apart wrap"><h2 class="row">${ic('review')} 本机录音</h2><span id="remHostState"></span></div>
       <div class="row apart remReadout"><strong class="num" id="remHostTime">00:00.0</strong><small id="remHostPosition">最近 30 秒</small></div>
       <div class="remTrack well">
         <canvas width="720" height="128" aria-label="本机麦克风电平历史"></canvas>
         <div id="remMarks"></div><div id="remCursor"></div>
       </div>
       <div class="row apart remLog">
         <h3 id="remCount"></h3>
         ${btn('remUndo', '撤销最近标记', 'undo', 'ghost')}
       </div>
       <div id="remHistory"></div>
       <div class="row apart wrap line remLab">
         <small id="remLabInfo" role="status"></small>
         ${btn('remCloseMic', '关闭麦克风', '', 'pill glass')}
       </div>
     </div>
   </div>
   <div class="remFrame">
     <div class="remHandset">
       <div class="row apart remHeader">
         <strong class="row" id="remStatus"></strong>
         ${btn('remLink', '配对', '', 'pill glass')}
       </div>
       <div class="remSong" id="remLocal"></div><small id="remTake"></small>
       <div class="remDisplay"><div id="remPhoneTime" class="num">00:00.0</div><div id="remPosition"></div></div>
       <div class="remBeat" aria-hidden="true">${times(4, () => '<i></i>')}</div>
       <div class="remFeedback"><div id="remNotice" role="status"></div>
         <button class="ghost" id="remQuickUndo" hidden>撤销</button>
       </div>
       <div class="remActions">
         <div>${btn('remFlag', '标记', 'flag', 'round fill')}<b>标记</b></div>
         <div>${btn('remTransport', '停止', 'stop', 'round glass')}<b id="remTransportCaption"></b></div>
       </div>
       <small class="remSim" id="remTip"></small>
     </div>
   </div>
 </section>
 <section id="remPanel" class="surface stack" hidden>
   <div class="row apart wrap"><h2>设备配对</h2>${btn('remForget', '断开并关闭', 'close', 'pill glass')}</div>
   <small>两台设备在可信局域网打开本页。在手机选「遥控端」，用可信渠道交换两段连接文本，只发给目标设备。包含临时网络信息，三分钟内有效。接收遥控前请核对两端数字相同。</small>
   <div class="row wrap" id="remPairButtons">
     ${btn('remInvite', '创建邀请', 'wifi', 'pill fill')}
     ${btn('remTab', '同浏览器配对', 'plus', 'pill glass')}
   </div>
   <div id="remInput" class="stack" hidden>
     <label id="remInputLabel" for="remSignal"></label>
     <textarea id="remSignal" rows="2" spellcheck="false" autocomplete="off" maxlength="26000"></textarea>
     ${btn('remAccept', '读取连接文本', 'arrow', 'pill fill')}
   </div>
   <div id="remOutput" class="stack" hidden>
     <label for="remShare" id="remOutputLabel"></label>
     <textarea id="remShare" readonly rows="2" spellcheck="false"></textarea>
     ${btn('remCopy', '复制连接文本', '', 'pill glass')}
   </div>
   <p id="remPairInfo" role="status"></p>
   ${btn('remAllow', '确认并允许遥控', 'check', 'pill fill')}
 </section>
 <section id="remArchive" class="surface stack" hidden>
   <h2>本次录音</h2>
   <small>只存于本页。关闭或刷新前，请分别下载需要的录音和标记。</small>
   <div id="remFiles" class="stack"></div>
 </section>`

  function showRoles() {
    choose('#remRoles', +!host)
    $('.remDesk').hidden = !host
    $('.rem').classList.toggle('controller', !host)
    $('#remTitle').textContent = host ? '录音与标记' : '录音遥控'
    $('#remDesc').textContent = host
      ? '音频留在本机，可单独录音或配对遥控。'
      : '只控制已配对的主机，无需麦克风。'
    $('#remTip').textContent = host ? '保持页面打开 · 每遍最长 30 分钟' : '音频仅保存在录音主机'
    $('#remLocal').textContent = host ? '本机控制' : '遥控器'
    $('#remInputLabel').textContent = host ? '粘贴遥控端返回的应答' : '粘贴主机发来的邀请'
    $('#remOutputLabel').textContent = host ? '邀请 · 发送给遥控端' : '应答 · 返回给主机'
    $('#remPairButtons').hidden = !host
    $('#remTab').hidden = !('BroadcastChannel' in window)
    hostMessage('录音仅保留到关闭页面。按 M 添加标记。')
    note(host ? defaultMessage : '点击配对，连接录音主机。')
    clearFields()
    updateLog()
    paint()
  }
  function clearFields() {
    $('#remOutput').hidden = $('#remAllow').hidden = true
    $('#remInput').hidden = host
    $('#remSignal').value = $('#remShare').value = ''
    $('#remAccept').disabled = $('#remInvite').disabled = false
  }
  function updateLog() {
    $('#remCount').textContent = (take ? '第 ' + take + ' 遍 · ' : '') + marks.length + ' 个标记'
    $('#remUndo').disabled = !marks.length || phase !== 'rec'
    $('#remHistory').innerHTML = marks.length
      ? marks
          .map(
            (t, i) =>
              `<div class="row"><span class="gold row">${ic('flag')}标记 ${pad(i + 1)}</span><strong class="num">${time(t)}</strong></div>`,
          )
          .reverse()
          .join('')
      : '<small>录音时轻点旗子，标记想保留的时刻。</small>'
    $('#remHistory').scrollTop = 0
  }
  function draw(t) {
    const canvas = $('.remTrack canvas'),
      g = canvas.getContext('2d')
    const origin = Math.max(0, t - 30),
      x = (t - origin) / 30
    if (phase === 'rec' && levelMeter && lastSample !== Math.floor(t * 10)) {
      lastSample = Math.floor(t * 10)
      levelMeter.getByteTimeDomainData(levelData)
      let peak = 0
      for (const v of levelData) peak = Math.max(peak, Math.abs(v - 128) / 128)
      history.push([t, peak])
      if (history.length > 302) history.shift()
    }
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.fillStyle = '#8af1d5'
    for (const [when, peak] of history) {
      const amp = 1 + peak * 60
      g.fillRect((when - origin) * 24, 64 - amp, 1.75, 2 * amp)
    }
    g.globalAlpha = 0.35
    g.fillRect(0, 63, 720, 2)
    g.globalAlpha = 1
    $('#remCursor').style.left = Math.min(99.7, x * 100) + '%'
    $('#remMarks').innerHTML = marks
      .filter((ts) => ts >= origin)
      .map((ts) => `<i style="left:${((ts - origin) / 30) * 100}%"></i>`)
      .join('')
  }
  function snapshot() {
    return {
      take,
      takeId,
      studio: Boolean(studio),
      phase,
      t: scope(),
      wait: phase === 'count' ? Math.max(1, Math.ceil((started - now()) / 1000)) : 0,
      count: marks.length,
      lastMark: marks.at(-1) ?? null,
    }
  }
  function paint() {
    const s = host ? snapshot() : last
    const linked = session?.approved === true
    const offline = !host && !linked
    const state = s?.phase || 'idle',
      recording = state === 'rec',
      counting = state === 'count'
    // A disconnected controller must not trap the player in a stale snapshot.
    window.BunlaSuiteActivity?.set('remote', (host || linked) &&
      (recording || counting || state === 'asking' || state === 'saving'))
    const stateLabel = s?.studio ? ({
      idle: 'Studio 未授权', ready:'Studio 已准备', asking:'等待 Studio', saving:'等待 Studio 确认',
    }[state] || names[state]) : names[state]
    const order = recording ? 'stop' : counting ? 'cancel' : state === 'ready' ? 'start' : null
    const canRequest = offline && s && (recording || counting)
    const button = $('#remTransport')
    const label = offline
      ? pending
        ? '未发送'
        : canRequest
          ? '请求停止'
          : '未连接'
      : !host && !order
        ? '等待主机'
        : transport[state]
    if (button.title !== label) {
      button.title = button.ariaLabel = label
      button.innerHTML = ic(order === 'start' ? 'play' : state === 'idle' ? 'note' : 'stop')
      $('#remTransportCaption').textContent = label
    }
    button.classList.toggle('remStart', !offline && state === 'idle' && host)
    button.disabled = host ? phase === 'saving' : offline ? !canRequest || !!pending : !order || !!command
    if (studio) {
      $('#remRoles').hidden = $('#remTab').hidden = true
      $('#remTitle').textContent = 'Studio · 录音主机'
      $('#remDesc').textContent = '在手机的 Bunla Remote 中选择遥控端，通过配对交换邀请与应答。'
      $('#remTip').textContent = '输入、录音和授权由 Mac Studio 管理'
      $('.remTrack canvas').setAttribute('aria-label','标记时间轴')
      if (phase === 'idle' || phase === 'asking') button.disabled = true
    }
    $('#remFlag').disabled = offline || !recording || !!command
    $('#remQuickUndo').hidden = offline || !recording || !s.count
    $('#remQuickUndo').disabled = !!command
    $('#remCloseMic').hidden = phase !== 'ready'
    $('.remHandset').classList.toggle('remOffline', offline)
    $('#remStatus').innerHTML =
      ic('wifi') +
      (linked ? '已连接' : session ? '配对中' : host ? localConnection : unk ? '连接中断' : '未配对')
    $('#remStatus').className = 'row ' + (offline ? 'gold' : 'mint')
    $('#remLink').disabled = Boolean(studio && !session && phase !== 'idle')
    $('#remLink').textContent = session ? '断开' : '配对'
    $('#remPosition').textContent = offline
      ? s
        ? '上次收到的读数'
        : '等待主机状态'
      : counting
        ? '秒后开录'
        : s.count + ' 个标记'
    $('#remPhoneTime').textContent = counting && !offline ? s.wait : time(s?.t || 0)
    $('#remTake').textContent =
      (s?.take ? '第 ' + s.take + ' 遍 · ' : '') + (offline ? '状态未知' : stateLabel)
    $('#remTake').className = recording ? 'red' : 'sub'
    all('.remBeat i').forEach((el, i) =>
      el.classList.toggle(
        'remOn',
        !offline && (counting ? i < 4 - s.wait : recording && i === Math.floor(s.t) % 4),
      ),
    )
    if (host) {
      $('#remHostTime').textContent = time(s.t)
      $('#remHostState').textContent = names[phase]
      $('#remHostState').className = recording ? 'red' : 'mint'
      draw(s.t)
    }
  }

  function release() {
    requestNo++
    clearTimeout(phaseTimer)
    if (stream)
      stream.getTracks().forEach((t) => {
        t.onended = null
        t.stop()
      })
    stream = null
    levelMeter = levelData = null
    if (ctx) {
      ctx.close().catch(() => {})
      ctx = null
    }
  }
  function safeIdle(msg) {
    release()
    phase = 'idle'
    note(msg)
    updateLog()
    broadcast()
    paint()
  }
  async function enable() {
    if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) {
      note('浏览器不支持录音。请用新版浏览器，在本机或 HTTPS 打开。')
      return
    }
    session?.recent.clear()
    const ticket = ++requestNo
    phase = 'asking'
    note('请在主机确认麦克风权限。')
    broadcast()
    paint()
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      if (requestNo !== ticket) {
        input.getTracks().forEach((t) => t.stop())
        return
      }
      stream = input
      const track = stream.getAudioTracks()[0]
      track.onended = () => (phase === 'rec' ? stop('输入设备已断开。') : safeIdle('麦克风已断开。'))
      phase = 'ready'
      try {
        ctx = new AudioContext()
        const source = ctx.createMediaStreamSource(stream)
        levelMeter = ctx.createAnalyser()
        levelData = new Uint8Array(levelMeter.fftSize)
        source.connect(levelMeter)
        ctx.resume().catch(() => {})
      } catch {
        levelMeter = null
      }
      note('麦克风已启用。请在 60 秒内点倒数开录。')
      phaseTimer = setTimeout(() => safeIdle('等待超时，已关闭麦克风。'), 60000)
    } catch {
      if (requestNo === ticket) safeIdle('未获得麦克风输入，请检查设备或浏览器权限后重试。')
    }
    broadcast()
    paint()
  }
  const download = (file, label, blob) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = file
    a.textContent = label
    a.className = 'pill glass'
    return a
  }
  function archive(blob, id, seconds, list) {
    const ext = /mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm'
    const filename = 'Bunla-Remote-' + pad(id)
    const part = document.createElement('div')
    part.className = 'row wrap line remLab'
    part.innerHTML = `<strong>第 ${id} 遍 · ${time(seconds)}</strong>`
    if (blob.size) {
      const player = document.createElement('audio')
      player.controls = true
      const link = download(filename + '.' + ext, '下载音频', blob)
      player.src = link.href
      part.append(player, link)
    } else part.insertAdjacentHTML('beforeend', '<span class="gold">录音为空</span>')
    const json = JSON.stringify({ take: id, unit: 'seconds', duration: seconds, markers: list }, null, 2)
    part.append(
      download(filename + '.json', '标记 · ' + list.length, new Blob([json], { type: 'application/json' })),
    )
    $('#remFiles').prepend(part)
    $('#remArchive').hidden = false
  }
  function countdown() {
    if ((studio ? !permit || !session?.approved : !stream?.active) || phase !== 'ready') return
    clearTimeout(phaseTimer)
    take++
    if (!studio) takeId = unique()
    marks = []
    elapsed = 0
    history = []
    lastSample = -1
    all('#remFiles audio').forEach((player) => player.pause())
    phase = 'count'
    started = now() + 3000
    note('倒数三秒后开始录音。')
    updateLog()
    broadcast()
    paint()
    phaseTimer = setTimeout(() => {
      if (phase !== 'count') return
      if (studio) {
        if (!session?.approved || now() - session.received > 1300 || now() - started > 1300) {
          post('cancel')
          return
        }
        phase = 'asking'
        starting = true
        paint()
        post('start')
        return
      }
      if (now() - started > 1300) {
        safeIdle('倒数被打断，未开始录音。')
        return
      }
      try {
        const chunks = []
        recorder = new MediaRecorder(stream)
        let error = ''
        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data)
        }
        recorder.onerror = () => {
          error = '录音中断，请核对已保存的片段。'
        }
        recorder.onstop = () => {
          if (phase === 'rec') elapsed = scope()
          const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || 'audio/webm' })
          recorder = null
          archive(blob, take, elapsed, marks)
          safeIdle(blob.size ? error || '已停止，在下方试听并下载。' : '没有收到录音，请检查麦克风后重试。')
        }
        recorder.start(1000)
        phase = 'rec'
        started = now()
        note('正在录音。想保留的地方轻点标记。')
        phaseTimer = setTimeout(() => stop('已达到 30 分钟上限。'), 1800000)
      } catch {
        recorder = null
        safeIdle('无法开始录音，已释放麦克风。请检查设备。')
      }
      broadcast()
      paint()
    }, 3000)
  }
  function stop(reason) {
    if (studio) {
      if (!permit) return
      clearTimeout(phaseTimer)
      if (phase === 'rec') {
        elapsed = scope()
        phase = 'saving'
        post('stop')
      } else if (!starting) post('cancel')
      paint()
      return
    }
    if (phase === 'rec') {
      elapsed = scope()
      phase = 'saving'
      if (recorder.state !== 'inactive') recorder.stop()
      release()
      if (reason) hostMessage(reason)
      broadcast()
      paint()
    } else if (['count', 'ready', 'asking'].includes(phase)) safeIdle('本次准备已取消。')
  }
  function operate(op) {
    if (op === 'start' && phase === 'ready') countdown()
    else if ((op === 'stop' && phase === 'rec') || (op === 'cancel' && phase === 'count')) stop()
    else if (op === 'flag' && phase === 'rec') {
      const t = scope()
      if (t - (marks.at(-1) ?? -1) < 0.4 || marks.length >= 999) return false
      marks.push(t)
      post('flag')
      note('已添加标记 ' + marks.length + ' · ' + time(t))
    } else if (op === 'undo' && phase === 'rec' && marks.length) {
      const t = marks.pop()
      post('undo')
      note('已撤销 ' + time(t) + ' 的标记。')
    } else return false
    updateLog()
    paint()
    return true
  }

  // State packets carry an ephemeral challenge. Validate its age on the host clock,
  // never by comparing clocks on two devices. A stale stop is never queued.
  function send(s, data) {
    if (!s || s !== session || !s.send) return false
    try {
      s.send(JSON.stringify(data))
      return true
    } catch {
      disconnect('连接中断。')
      return false
    }
  }
  function broadcast() {
    const s = session
    if (!host || !s?.approved) return
    const snap = snapshot(),
      id = unique()
    s.recent.set(id, { at: now(), snap })
    for (const [key, x] of s.recent) if (now() - x.at > 1400) s.recent.delete(key)
    send(s, { type: 'state', snap, id, ack: s.ack, ok: s.ok, seq: ++s.seq })
  }
  function issue(op) {
    if (host) {
      operate(op)
      broadcast()
      return
    }
    if (!session?.approved || !last || command || now() - session.received > 1800) {
      if (op === 'stop' || op === 'cancel') pending = last?.takeId
      if (session?.approved && now() - session.received > 1800) disconnect('连接超时，请重新配对。')
      note('未发送。请在主机核对录音状态。')
      paint()
      return
    }
    const seq = ++session.seq
    command = { seq, op }
    note('等待主机确认…')
    send(session, { type: 'op', op, seq, id: session.challenge })
    paint()
  }
  click('#remTransport', () => {
    if (host) {
      if (studio && phase === 'idle') return
      if (phase === 'idle') enable()
      else if (phase === 'ready') countdown()
      else stop()
    } else if (last) {
      if (!session?.approved) {
        pending = last.takeId
        note('请求未发送，主机可能仍在录音。请到主机核对。')
        paint()
      } else issue(last.phase === 'rec' ? 'stop' : last.phase === 'count' ? 'cancel' : 'start')
    }
  })
  click('#remCloseMic', () => stop())
  click('#remUndo', () => issue('undo'))
  click('#remQuickUndo', () => issue('undo'))
  click('#remFlag', () => issue('flag'))
  function reconfirm() {
    const target = pending
    pending = null
    if (target !== last.takeId) {
      note('旧请求已失效，当前录音未受影响。')
      return
    }
    if (!['rec', 'count'].includes(last.phase)) {
      note('主机已结束本次录音。')
      return
    }
    confirmTake = target
    sheet(
      '停止第 ' + last.take + ' 遍？',
      `<p>主机仍在录音或倒数。上次请求没有自动执行。</p>
     <div class="row apart">${btn('remKeep', '继续', '', 'pill glass')}${btn('remConfirm', '确认停止', 'stop', 'pill fill')}</div>`,
    )
    click('#remKeep', () => {
      confirmTake = null
      $dlg.close()
    })
    click('#remConfirm', () => {
      $dlg.close()
      if (
        session?.approved &&
        last?.takeId === target &&
        confirmTake === target &&
        ['rec', 'count'].includes(last.phase)
      )
        issue(last.phase === 'rec' ? 'stop' : 'cancel')
      confirmTake = null
    })
  }
  // The invitation number routes an answer. Compare the actual DTLS peer
  // fingerprint prefixes on both devices before granting control.
  function pairingCode(s) {
    if (!s.pc) return s.code
    const finger = (d) =>
      d?.sdp
        .match(/^a=fingerprint:sha-256 ([A-F0-9:]+)/im)?.[1]
        ?.replaceAll(':', '')
        .slice(0, 8)
    const local = finger(s.pc.localDescription),
      peer = finger(s.pc.remoteDescription)
    if (!local || !peer) return null
    return host ? local + ' · ' + peer : peer + ' · ' + local
  }
  function receive(s, raw) {
    if (s !== session || typeof raw !== 'string' || raw.length > 2048) return
    let data
    try {
      data = JSON.parse(raw)
    } catch {
      return
    }
    if (!data || typeof data !== 'object') return
    if (data.type === 'bye') {
      disconnect('对端已断开。', false)
      return
    }
    if (host && data.type === 'hello' && !s.approved) {
      if (!pairingCode(s)) {
        disconnect('无法核对配对信息。')
        return
      }
      s.seen = true
      $('#remAllow').hidden = false
      status('核对两端配对号 ' + pairingCode(s) + '，只允许你信任的设备。')
      return
    }
    if (host && !s.approved) return
    if (host && data.type === 'ping') {
      s.received = now()
      return
    }
    if (!Number.isSafeInteger(data.seq) || data.seq <= s.ack) return
    if (host && data.type === 'op') {
      const token = s.recent.get(data.id)
      s.recent.delete(data.id)
      const valid =
        token &&
        now() - token.at < 1400 &&
        token.snap.takeId === takeId &&
        token.snap.phase === phase &&
        (data.op !== 'undo' || token.snap.lastMark === marks.at(-1))
      s.ok = !!valid && operate(data.op)
      s.ack = data.seq
      broadcast()
    } else if (!host && data.type === 'state') {
      const prev = last,
        x = data.snap
      if (
        !x ||
        !Object.hasOwn(names, x.phase) ||
        !Number.isFinite(x.t) ||
        x.t < 0 ||
        !Number.isSafeInteger(x.take) ||
        !Number.isInteger(x.count) ||
        typeof x.takeId !== 'string' ||
        typeof data.id !== 'string' ||
        !Number.isSafeInteger(data.ack)
      )
        return
      if (!s.approved) {
        s.approved = true
        $('#remPanel').hidden = true
        clearFields()
        note('已连接。等待主机启用麦克风。')
        send(s, { type: 'ping' })
      }
      s.received = now()
      s.ack = data.seq
      s.challenge = data.id
      last = x
      unk = false
      if (prev?.phase !== x.phase)
        note(
          x.phase === 'rec'
            ? '录音中，轻点旗子添加标记。'
            : x.phase === 'ready'
              ? '可以开始倒数。'
              : x.studio && x.phase==='idle' ? '在 Mac 确认录音状态并授权。' : names[x.phase],
        )
      if (command && data.ack >= command.seq) {
        note(
          data.ok
            ? '主机确认 · ' + labels[command.op] + ' · ' + x.count + ' 个标记'
            : '未执行，请查看主机当前状态。',
        )
        command = null
      }
      paint()
      if (pending) reconfirm()
    }
  }

  function disconnect(message, notify = true) {
    const s = session
    session = null
    if (studio && s?.approved) {
      const localOnly = ['rec','saving','asking'].includes(phase)
      clearTimeout(phaseTimer)
      post('drop')
      permit = ''
      phase = localOnly ? 'asking' : 'idle'
      if (localOnly) note('已断开。请在 Mac 核对录音并在本机停止。')
      starting = false
    }
    if (s) {
      if (notify) {
        try {
          s.send?.(JSON.stringify({ type: 'bye' }))
        } catch {}
      }
      s.bc?.close()
      s.pc?.close()
    }
    if (!host && last) {
      unk = true
      if (command && ['stop', 'cancel'].includes(command.op)) pending = last.takeId
      if (confirmTake !== null && $('#remConfirm') && $dlg.open) $dlg.close()
      confirmTake = null
      note('状态未知。主机可能仍在录音，请到主机核对。')
    } else if (!host) note('尚未连接，请重新配对。')
    command = null
    clearFields()
    status(message)
    tell(message)
    paint()
  }
  function fresh(code) {
    if (session) disconnect('上次配对已取消。')
    session = { code, created: now(), seq: 0, ack: 0, approved: false, received: 0, recent: new Map() }
    paint()
    return session
  }
  function panel() {
    $('#remPanel').hidden = false
    $('#remPanel').scrollIntoView({ block: 'nearest' })
  }
  click('#remLink', () => {
    if (session) {
      disconnect('已断开。')
      $('#remPanel').hidden = true
    } else {
      panel()
      status(host ? '请选择配对方式。' : '请先在主机创建邀请。')
    }
  })
  click('#remForget', () => {
    disconnect('已取消配对。')
    $('#remPanel').hidden = true
  })
  click('#remAllow', () => {
    const s = session
    if (!host || !s?.seen || s.approved || now() - s.created >= 180000) return
    s.approved = true
    s.received = now()
    post('paired')
    $('#remPanel').hidden = true
    clearFields()
    broadcast()
    paint()
    tell('已允许遥控。可随时断开。')
  })
  function tabPair(id) {
    const s = fresh(id.slice(-6).toUpperCase())
    try {
      s.bc = new BroadcastChannel('Bunla-Remote-' + id)
      s.send = (text) => s.bc.postMessage(text)
      s.bc.onmessage = (e) => receive(s, e.data)
      if (host) {
        const popup = window.open(location.href.split('#')[0] + '#control-' + id, '_blank')
        if (!popup) throw new Error()
        popup.opener = null
        status('等待新窗口。若无响应，请在同一浏览器打开，或改用邀请。')
      } else {
        panel()
        status('配对号 ' + s.code + ' · 请在主机窗口确认。')
        send(s, { type: 'hello' })
      }
    } catch {
      disconnect('浏览器阻止了窗口或通信，请改用邀请配对。')
    }
  }
  click('#remTab', () => tabPair(unique()))

  // Local-only WebRTC. Both devices must finish gathering before sharing a description.
  function dataPeer(code) {
    const s = fresh(code)
    const pc = new RTCPeerConnection({ iceServers: [] })
    s.pc = pc
    pc.onconnectionstatechange = () => {
      if (s === session && ['failed', 'disconnected', 'closed'].includes(pc.connectionState))
        disconnect('直连中断。请检查网络，并使用新邀请。')
    }
    const bind = (channel) => {
      if (channel.label !== 'Bunla-Remote-1' || s.channel) {
        channel.close()
        return
      }
      s.channel = channel
      channel.onmessage = (e) => receive(s, e.data)
      channel.onclose = () => {
        if (s === session) disconnect('直连已关闭。')
      }
      channel.onopen = () => {
        if (s !== session) return
        s.send = (text) => {
          if (channel.readyState !== 'open' || channel.bufferedAmount > 16384) throw new Error()
          channel.send(text)
        }
        if (!host) {
          status('配对号 ' + pairingCode(s) + ' · 请在主机确认。')
          send(s, { type: 'hello' })
        }
      }
    }
    if (host) bind(pc.createDataChannel('Bunla-Remote-1'))
    else pc.ondatachannel = (e) => bind(e.channel)
    return s
  }
  async function gather(s) {
    const pc = s.pc
    const start = now()
    while (pc.iceGatheringState !== 'complete') {
      if (s !== session) return
      if (now() - start > 12000) throw new Error()
      await new Promise((r) => setTimeout(r, 100))
    }
    if (s !== session) return
    if (!pc.localDescription.sdp.includes('a=candidate:')) throw new Error()
    $('#remOutput').hidden = false
    $('#remShare').value = JSON.stringify({ bunla: 1, code: s.code, desc: pc.localDescription.toJSON() })
    $('#remInput').hidden = !host
    $('#remAccept').disabled = false
    status(
      '邀请编号 ' +
        s.code +
        ' · ' +
        (host ? '把邀请发给遥控端，等待应答。' : '请把应答发回主机，再核对配对号。'),
    )
  }
  function failed(s) {
    if (s === session) disconnect('未能建立连接。请检查两端网络与文本，允许本地网络后重新创建邀请。')
  }
  click('#remInvite', async () => {
    let s
    try {
      s = dataPeer(unique().slice(-6).toUpperCase())
      $('#remInvite').disabled = true
      status('正在准备本地连接…')
      await s.pc.setLocalDescription(await s.pc.createOffer())
      await gather(s)
    } catch {
      failed(s || session)
    }
  })
  click('#remAccept', async () => {
    let d
    try {
      d = JSON.parse($('#remSignal').value)
      if (
        d?.bunla !== 1 ||
        !/^[A-F0-9]{6}$/.test(d.code) ||
        d.desc?.type !== (host ? 'answer' : 'offer') ||
        typeof d.desc.sdp !== 'string' ||
        !d.desc.sdp.includes('m=application ') ||
        /m=(audio|video) /.test(d.desc.sdp) ||
        (host && session?.code !== d.code)
      )
        throw new Error()
    } catch {
      status('连接文本无效。请确认来自本次配对的另一端并完整粘贴。')
      return
    }
    let s
    try {
      s = host ? session : dataPeer(d.code)
      $('#remAccept').disabled = true
      status('正在建立本地连接…')
      await s.pc.setRemoteDescription({ type: d.desc.type, sdp: d.desc.sdp })
      if (s !== session) return
      $('#remInput').hidden = true
      if (!host) {
        await s.pc.setLocalDescription(await s.pc.createAnswer())
        await gather(s)
      }
    } catch {
      failed(s || session)
    }
  })
  click('#remCopy', async () => {
    const el = $('#remShare')
    el.select()
    try {
      await navigator.clipboard.writeText(el.value)
      tell('已复制。请只发给受信任的设备。')
    } catch {
      tell('已选中文字，请手动复制。')
    }
  })
  onChoice('#remRoles', (i) => {
    if (i === +!host) return
    if (phase !== 'idle' || session) {
      choose('#remRoles', +!host)
      tell('请先关闭麦克风或断开连接。')
      return
    }
    host = !host
    last = pending = null
    unk = false
    $('#remPanel').hidden = true
    showRoles()
  })
  showRoles()
  if (studio) {
    hostMessage('配对后在本机授权。断线不会停止正在录制的音轨。')
    note('请先配对，再在上方启用单次录音。')
    panel()
  }
  if (tabMatch && !studio) tabPair(tabMatch[1])
  const pulse = setInterval(() => {
    const s = session
    if (s?.approved) {
      if (now() - s.received > 3000) disconnect('未收到对端状态，请重新配对。')
      else if (host) broadcast()
      else send(s, { type: 'ping' })
    } else if (s && now() - s.created > 180000) disconnect('配对已过期，请重新创建。')
    if (host && (phase === 'count' || phase === 'rec')) paint()
  }, 200)
  shortcut = (e) => {
    if (e.code === 'KeyM' && !$('#remFlag').disabled) $('#remFlag').click()
    if (e.code === 'Space' && !$('#remTransport').disabled && (!host || phase !== 'idle')) {
      e.preventDefault()
      $('#remTransport').click()
    }
  }
  addEventListener('beforeunload', (e) => {
    if (phase !== 'idle' || !$('#remArchive').hidden) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  addEventListener('bunla-suite-pause', () => {
    if (host && phase === 'ready' && stream) safeIdle('已释放麦克风，再次录音前请重新准备。')
  })
  addEventListener('pagehide', () => {
    disconnect('页面已关闭。')
    if (!studio) stop()
    release()
  })
  dispose = () => clearInterval(pulse)
}

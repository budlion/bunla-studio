'use strict'
globalThis.TempoSession = function (createView, notice) {
  const M = TempoModel,
    L = TempoLibrary,
    native = window.webkit?.messageHandlers?.tempo
  let db,
    blocked = false,
    unsaved = null,
    dirty = false,
    lastWrite = 0
  const blank = () => ({
    settings: M.defaults(),
    enabled: true,
    midi: false,
    presets: [],
    records: [],
    draft: null,
  })
  try {
    db = L.load()
  } catch {
    blocked = true
    db = blank()
  }
  let s = db.settings,
    phase = 'idle',
    serial = 0,
    actual = s,
    pending = null,
    currentRevision = 0,
    requestedBPM = 0
  let stopping = false
  let time = 0,
    beat = -1,
    bar = 0,
    quiet = false,
    take = null,
    checkpoint = 0,
    undo = null,
    render = () => {}
  const running = () => phase === 'play',
    idle = () => phase === 'idle'
  let lastLocal = s
  function commit(change, discardId) {
    if (blocked) {
      notice('本机记录不可读，已保留原数据。')
      return false
    }
    let next = { ...db, ...change, settings: s }
    try {
      // Keep the local view as the diff baseline, not another tab's BPM.
      db = L.commit({ ...db, settings: lastLocal }, next, discardId)
      lastLocal = s
      blocked = false
      dirty = false
      return true
    } catch (err) {
      notice(
        err.code === 'DUPLICATE_NAME'
          ? '预设名称已存在，请换一个名称。'
          : '存储失败，未覆盖原记录。请检查可用空间。',
      )
      return false
    }
  }
  function persist() {
    dirty = true
    clearTimeout(lastWrite)
    lastWrite = setTimeout(() => {
      if (dirty && !blocked) commit({})
    }, 350)
  }
  function send(action, config) {
    if (!native) return TempoClock[action](config)
    const body = config ? { action, config } : { action }
    if (take && config) {
      const settings = action === 'update' ? s : actual
      body.practice = { settings, unit: M.unit(settings.m) }
      if (action === 'start') {
        const { id, start, offset, day } = take
        Object.assign(body.practice, { id, start, offset, day })
      }
    }
    native.postMessage(body)
  }
  function ui() {
    render({ s, actual, phase, time, beat, bar, quiet, pending: !!pending, undo: !!undo, unsaved, blocked })
  }
  function modify(partial, mode = 'adjust') {
    s = M.normalize({ ...s, ...partial })
    if (running()) {
      if (mode === 'update') {
        pending = { revision: ++serial, s }
        requestedBPM = 0
        send('update', M.wire(s, false, pending.revision))
      } else if (mode === 'adjust') {
        actual = { ...actual, bpm: s.bpm, gains: s.gains, volume: s.volume }
        if (pending) pending.s = s
        if (partial.bpm != null) requestedBPM = s.bpm
        send('adjust', M.wire(s, false, currentRevision))
      } else {
        actual = { ...actual, skin: s.skin }
        if (native && take) native.postMessage({ action: 'skin', skin: s.skin })
        if (pending) pending.s = s
      }
    } else actual = s
    persist()
    ui()
  }
  // Hold a per-take Web Lock only while playing. A second tab can then
  // distinguish an active checkpoint from a previous crash.
  const locks = !native && globalThis.navigator?.locks
  const lockName = (id) => 'bunla-tempo:' + id
  let release,
    rescues = []
  function settled(id) {
    if (native) native.postMessage({ action: 'settled', id })
  }
  function rescue(nativeRecord, held = new Set()) {
    if (blocked || take) return
    try {
      const { drafts, state } = L.readStore()
      const pendingRows = new Map()
      if (nativeRecord) drafts.push(L.sanitizeRecord(nativeRecord))
      for (const row of drafts) {
        if (held.has(lockName(row.id)) || row.seconds < 60) continue
        if (state.records.some((r) => r.id === row.id)) {
          settled(row.id)
          continue
        }
        if (!pendingRows.has(row.id) || pendingRows.get(row.id).seconds < row.seconds)
          pendingRows.set(row.id, row)
      }
      rescues = Array.from(pendingRows.values())
      unsaved = rescues.shift() ?? null
      db.draft = unsaved
      ui()
    } catch {
      notice('本机记录不可读，已保留原数据。')
    }
  }
  // A retained Studio workspace may still receive a pedal or key command.
  // Stop on departure. Merely returning never starts a new practice.
  let activeWorkspace = true
  function suiteActive(active) {
    activeWorkspace = active
    if (!active && !native) {
      events.shutdown()
      TempoClock.interrupt()
    }
  }
  window.addEventListener('bunla-suite-pause', () => suiteActive(false))
  window.addEventListener('bunla-suite-resume', () => suiteActive(true))
  if (window.parent && window.parent !== window) {
    window.addEventListener('message', event => {
      if (event.source !== window.parent || event.origin !== location.origin) return
      if (event.data?.type === 'bunla-suite-pause') suiteActive(false)
      if (event.data?.type === 'bunla-suite-resume') suiteActive(true)
    })
  }
  function start(preview) {
    if (!activeWorkspace || !idle()) return
    if (!preview && unsaved) {
      notice('请先处理上次未保存的记录。')
      return
    }
    undo = null
    time = 0
    beat = -1
    bar = 0
    quiet = false
    pending = null
    requestedBPM = 0
    actual = preview || s
    currentRevision = ++serial
    phase = preview ? 'preview' : 'play'
    if (!preview && !blocked) {
      try {
        db.enabled = L.load().enabled
      } catch {
        blocked = true
        notice('本机记录不可读，已保留原数据。')
      }
    }
    take = !preview && db.enabled && !blocked ? { ...L.record(Date.now(), 0, s), segments: [] } : null
    if (take && locks) {
      const untilStop = new Promise((resolve) => {
        release = resolve
      })
      locks.request(lockName(take.id), () => untilStop).catch(() => {})
    }
    checkpoint = 0
    ui()
    try {
      send('start', M.wire(actual, !!preview, currentRevision))
    } catch {
      finish({ reason: 'error', message: '无法启动音频，请重试。', seconds: 0 })
    }
  }
  function snapshot() {
    return L.sanitizeRecord({ ...take, seconds: Math.floor(time), settings: actual })
  }
  function writeCheckpoint() {
    const slot = Math.floor(time / 10)
    if (!take?.segments.length || slot < 6 || slot <= checkpoint) return
    checkpoint = slot
    commit({ draft: snapshot() })
  }
  function keep(record, allowUndo = true) {
    const records = [record, ...db.records.filter((x) => x.id !== record.id)]
    const old = L.awards(db.records),
      got = L.awards(records).findIndex((b, i) => b.earned && !old[i].earned)
    if (!commit({ draft: null, records })) {
      unsaved = record
      return false
    }
    settled(record.id)
    unsaved = null
    if (allowUndo) {
      undo = record.id
      setTimeout(() => {
        if (undo === record.id) {
          undo = null
          ui()
        }
      }, 8500)
    }
    notice(
      `已记录 ${M.formatSeconds(record.seconds)}` +
        (got < 0
          ? ''
          : '　·　获得「' +
            [
              '第一拍',
              '旋律成形',
              '乐在其中',
              '初露晨光',
              '星月相伴',
              '常来坐坐',
              '一刻钟',
              '时光之轮',
              '十小时',
            ][got] +
            '」'),
    )
    return true
  }
  function finish(e) {
    if (idle()) return
    let wasRunning = running()
    stopping = false
    phase = 'idle'
    time = Math.max(time, Number.isFinite(e.seconds) ? e.seconds : 0)
    if (take) {
      if (time >= 60 && take.segments.length) keep(snapshot())
      else {
        if (time >= 1 && e.reason === 'user') notice('未满 1 分钟，本次未记录')
      }
    }
    release?.()
    release = null
    if (wasRunning) persist()
    take = null
    pending = null
    beat = -1
    bar = 0
    quiet = false
    actual = s
    if (e.reason === 'interrupted') notice('音频已中断，按启动键继续')
    if (e.reason === 'error') notice(e.message || '无法播放，请检查音频输出。')
    ui()
    events.onStop?.()
  }
  function tick(e) {
    if (idle() || stopping) return
    const oldBar = bar
    if (pending?.revision === e.revision) {
      currentRevision = e.revision
      actual = pending.s
      pending = null
    }
    if (e.revision !== currentRevision) return
    time = Math.max(time, e.seconds)
    beat = e.index
    bar = e.bar
    quiet = e.quiet
    if (running()) {
      if (requestedBPM && (requestedBPM === e.bpm || oldBar !== bar)) requestedBPM = 0
      if (!requestedBPM && actual.bpm !== e.bpm) {
        actual = { ...actual, bpm: e.bpm }
        if (!pending) {
          s = actual
          persist()
        }
      }
      if (take) {
        const unit = M.unit(actual.m),
          last = take.segments.at(-1)
        if (!last || last.bpm !== e.bpm || last.unit !== unit)
          take.segments.push({ at: last ? time : 0, bpm: e.bpm, unit })
        writeCheckpoint()
      }
    }
    ui()
  }
  function stop() {
    if (!idle() && !stopping) {
      stopping = true
      send('stop')
    }
  }
  let taps = []
  function tap(now = performance.now()) {
    if (phase === 'preview') return
    const delta = now - taps.at(-1)
    if (delta < 120) return
    if (delta > 1650) taps = []
    taps.push(now)
    taps = taps.slice(-6)
    if (taps.length < 3) {
      notice('TAP　' + taps.length + ' / 3')
      return
    }
    const speed = Math.round((60000 * (taps.length - 1)) / (taps.at(-1) - taps[0]))
    modify({ bpm: speed })
    notice('TAP　' + s.bpm + ' BPM')
  }
  function command(cmd) {
    if (cmd === 'stop' || (cmd === 'toggle' && !idle())) stop()
    else if (cmd === 'toggle') start()
    else if (cmd === 'tap') tap()
    else if (phase !== 'preview' && ['up', 'down'].includes(cmd))
      modify({ bpm: s.bpm + (cmd === 'up' ? 1 : -1) })
  }
  const events = {
    native: !!native,
    ui,
    start,
    stop,
    modify,
    command,
    tap,
    running,
    idle,
    commit,
    read: () => db,
    settings: () => s,
    enable: (v) => commit({ enabled: v }),
    undo: () => {
      if (undo && commit({ records: db.records.filter((x) => x.id !== undo) })) {
        undo = null
        notice('已撤销本次记录')
        ui()
      }
    },
    recover(save) {
      if (!unsaved) return
      if (save && unsaved.seconds >= 60) {
        keep(unsaved, false)
      } else if (commit({ draft: null }, unsaved.id)) {
        settled(unsaved.id)
        unsaved = null
      }
      ui()
      if (!unsaved && rescues.length) {
        unsaved = rescues.shift()
        db.draft = unsaved
        ui()
      }
    },
    shutdown() {
      if (take?.segments.length && time >= 60) commit({ draft: snapshot() })
      else if (dirty && !blocked) commit({})
    },
  }
  window.tempoNative = (e) => {
    if (e.type === 'warning') notice(e.message)
    if (e.type === 'checkpoint' && running() && !stopping && Number.isFinite(e.seconds)) {
      time = Math.max(time, e.seconds)
      writeCheckpoint()
    }
    if (e.type === 'tick') tick(e)
    if (e.type === 'stopped') finish(e)
    if (e.type === 'midi') events.onMidi?.(e.message)
    if (e.type === 'command') events.onCommand?.(e.command)
    if (e.type === 'ready') {
      rescue(e.recovery)
      events.onReady?.()
    }
  }
  window.addEventListener('pagehide', () => {
    events.shutdown()
    if (!native) TempoClock.interrupt()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      events.shutdown()
      if (!native) TempoClock.interrupt()
    }
  })
  render = createView(events)
  ui()
  if (native) native.postMessage({ action: 'ready' })
  else if (db.draft && locks)
    locks
      .query()
      .then((info) => rescue(null, new Set(info.held.map((l) => l.name))))
      .catch(() => rescue())
  else if (db.draft) rescue()
  return events
}

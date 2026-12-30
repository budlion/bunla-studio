;(function () {
  'use strict'

  var STORAGE_KEY = 'tempo.library.v5'
  var VERSION = 5
  var DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
  var GOALS = [
    [1, 10, 50],
    [3, 7, 30],
    [15, 120, 600],
  ]
  var seq = 0

  function isObj(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v)
  }
  function isNum(v) {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0
  }
  function toInt(v) {
    return isNum(v) ? Math.round(v) : 0
  }
  function getModel() {
    var M = globalThis.TempoModel
    if (!M || typeof M.normalize !== 'function' || typeof M.defaults !== 'function')
      throw new Error('TempoModel unavailable')
    return M
  }
  function getStorage() {
    var S = globalThis.localStorage
    if (!S || typeof S.getItem !== 'function' || typeof S.setItem !== 'function')
      throw new Error('localStorage unavailable')
    return S
  }
  function normSettings(s) {
    var M = getModel()
    return M.normalize(isObj(s) ? s : M.defaults())
  }
  function localDay(ms) {
    var d = new Date(ms)
    return (
      String(d.getFullYear()).padStart(4, '0') +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    )
  }
  function nextId(prefix, ts) {
    seq += 1
    var t = isNum(ts) ? Math.trunc(ts) : Date.now()
    if (globalThis.crypto?.randomUUID)
      return prefix + '_' + t.toString(36) + '_' + globalThis.crypto.randomUUID()
    return (
      prefix + '_' + t.toString(36) + '_' + seq.toString(36) + '_' + Math.random().toString(36).slice(2, 6)
    )
  }
  function normBpm(M, base, bpm) {
    return typeof bpm === 'number' && Number.isFinite(bpm)
      ? M.normalize(Object.assign({}, base, { bpm: bpm })).bpm
      : base.bpm
  }
  function extractDay(rec) {
    if (typeof rec.day === 'string' && DAY_RE.test(rec.day)) return rec.day
    return isNum(rec.start) ? localDay(Math.trunc(rec.start)) : ''
  }

  function sanitizeSegments(segments, seconds, norm, strict) {
    var M = getModel()
    var defUnit = typeof M.unit === 'function' ? String(M.unit(norm.m)) : ''
    var fallback = [{ at: 0, bpm: norm.bpm, unit: defUnit }]
    if (segments === undefined || segments === null) return fallback
    if (!Array.isArray(segments)) {
      if (strict) throw new Error('Invalid segments')
      return fallback
    }
    var raw = []
    for (var i = 0; i < segments.length; i += 1) {
      var seg = segments[i]
      if (!isObj(seg)) continue
      var at = seconds === 0 ? 0 : toInt(seg.at)
      if (seconds > 0 && at >= seconds) continue
      var unit = typeof seg.unit === 'string' && seg.unit.trim() ? seg.unit.trim() : defUnit
      raw.push({ at: at, bpm: normBpm(M, norm, seg.bpm), unit: unit, i: i })
    }
    raw.sort(function (a, b) {
      return a.at - b.at || a.i - b.i
    })
    var out = []
    for (var j = 0; j < raw.length; j += 1) {
      var cur = { at: raw[j].at, bpm: raw[j].bpm, unit: raw[j].unit }
      if (out.length && out[out.length - 1].at === cur.at) out[out.length - 1] = cur
      else out.push(cur)
    }
    if (!out.length) return fallback
    if (out[0].at > 0) out.unshift({ at: 0, bpm: norm.bpm, unit: defUnit })
    return out
  }

  function sanitizeRecord(rec) {
    if (!isObj(rec) || !isNum(rec.start) || !isObj(rec.settings)) throw new Error('Invalid record')
    var start = Math.trunc(rec.start)
    var seconds = toInt(rec.seconds)
    var settings = normSettings(rec.settings)
    var day = typeof rec.day === 'string' && DAY_RE.test(rec.day) ? rec.day : localDay(start)
    var id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : nextId('rec', start)
    return {
      id: id,
      start: start,
      offset: Number.isFinite(rec.offset) ? rec.offset : new Date(start).getTimezoneOffset(),
      day: day,
      seconds: seconds,
      settings: settings,
      segments: sanitizeSegments(rec.segments, seconds, settings, true),
    }
  }

  function sanitizePreset(p) {
    if (!isObj(p) || !isObj(p.settings)) throw new Error('Invalid preset')
    var id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : nextId('pre', Date.now())
    var name = typeof p.name === 'string' ? p.name.trim() : ''
    return { id: id, name: name, settings: normSettings(p.settings) }
  }

  function validateState(state, strictDraft) {
    if (!isObj(state) || !isObj(state.settings)) throw new Error('Invalid library state')
    if (typeof state.enabled !== 'boolean' || typeof state.midi !== 'boolean')
      throw new Error('Invalid flags')
    if (!Array.isArray(state.presets) || !Array.isArray(state.records))
      throw new Error('Invalid collections')
    var hasDraft = state.draft !== null && (strictDraft || state.draft !== undefined)
    if (hasDraft && !isObj(state.draft)) throw new Error('Invalid draft')
    return {
      settings: normSettings(state.settings),
      enabled: state.enabled,
      midi: state.midi,
      presets: state.presets.map(sanitizePreset),
      records: state.records.map(sanitizeRecord),
      draft: hasDraft ? sanitizeRecord(state.draft) : null,
    }
  }

  function readLegacy() {
    var raw = getStorage().getItem(STORAGE_KEY)
    if (raw === null || raw === undefined)
      return {
        settings: normSettings(null),
        enabled: true,
        midi: false,
        presets: [],
        records: [],
        draft: null,
      }
    if (typeof raw !== 'string') throw new Error('Corrupt library storage')
    var parsed = JSON.parse(raw)
    if (!isObj(parsed) || parsed.version !== VERSION) throw new Error('Corrupt library storage')
    return validateState(parsed, true)
  }

  function saveLegacy(state) {
    var clean = validateState(state, false)
    getStorage().setItem(STORAGE_KEY, JSON.stringify(Object.assign({ version: VERSION }, clean)))
    return clean
  }

  function record(start, seconds, settings, segments) {
    var ts = start instanceof Date ? start.getTime() : start
    var safeStart = isNum(ts) ? Math.trunc(ts) : Date.now()
    var safeSeconds = toInt(seconds)
    var norm = normSettings(settings)
    return {
      id: nextId('rec', safeStart),
      start: safeStart,
      offset: new Date(safeStart).getTimezoneOffset(),
      day: localDay(safeStart),
      seconds: safeSeconds,
      settings: norm,
      segments: sanitizeSegments(segments, safeSeconds, norm, false),
    }
  }

  function stats(records) {
    var totalSeconds = 0,
      count = 0,
      bins = [0, 0, 0, 0],
      daily = {}
    if (!Array.isArray(records)) return { seconds: 0, count: 0, days: 0, bins: bins, daily: daily }
    for (var i = 0; i < records.length; i += 1) {
      var rec = records[i]
      var day = isObj(rec) ? extractDay(rec) : ''
      if (!day) continue
      var sec = toInt(rec.seconds)
      count += 1
      totalSeconds += sec
      daily[day] = (daily[day] || 0) + sec
      if (sec <= 0) continue
      var norm = normSettings(rec.settings)
      var segs = sanitizeSegments(rec.segments, sec, norm, false)
      for (var j = 0; j < segs.length; j += 1) {
        var nextAt = j + 1 < segs.length ? segs[j + 1].at : sec
        var dur = Math.max(0, Math.min(sec, nextAt) - segs[j].at)
        var b = segs[j].bpm
        if (dur > 0) bins[b < 80 ? 0 : b < 96 ? 1 : b < 112 ? 2 : 3] += dur
      }
    }
    return {
      seconds: totalSeconds,
      count: count,
      days: Object.keys(daily).length,
      bins: bins,
      daily: daily,
    }
  }

  function awards(records) {
    var list = []
    if (Array.isArray(records)) {
      for (var i = 0; i < records.length; i += 1) {
        var rec = records[i]
        var day = isObj(rec) ? extractDay(rec) : ''
        if (day)
          list.push({
            day: day,
            start: isNum(rec.start) ? Math.trunc(rec.start) : 0,
            seconds: toInt(rec.seconds),
          })
      }
    }
    list.sort(function (a, b) {
      return a.day < b.day ? -1 : a.day > b.day ? 1 : a.start - b.start
    })
    var sessions = 0,
      distinctDays = 0,
      totalSeconds = 0,
      seenDays = {}
    var earnedDays = [
      ['', '', ''],
      ['', '', ''],
      ['', '', ''],
    ]
    for (var k = 0; k < list.length; k += 1) {
      var item = list[k]
      sessions += 1
      if (!seenDays[item.day]) {
        seenDays[item.day] = true
        distinctDays += 1
      }
      totalSeconds += item.seconds
      var cur = [sessions, distinctDays, Math.floor(totalSeconds / 60)]
      for (var g = 0; g < 3; g += 1)
        for (var j = 0; j < 3; j += 1)
          if (!earnedDays[g][j] && cur[g] >= GOALS[g][j]) earnedDays[g][j] = item.day
    }
    var vals = [sessions, distinctDays, Math.floor(totalSeconds / 60)],
      out = []
    for (var x = 0; x < 3; x += 1)
      for (var y = 0; y < 3; y += 1)
        out.push({
          value: vals[x],
          goal: GOALS[x][y],
          earned: vals[x] >= GOALS[x][y],
          day: earnedDays[x][y],
        })
    return out
  }

  // One key per practice or preset. A heartbeat, final save and discard
  // replace/remove the SAME practice key. Unrelated tabs never write it.
  const TAKE = 'tempo.v6.take.'
  const PRESET = 'tempo.v6.preset.'
  function readStore() {
    const summary = readLegacy()
    const store = getStorage()
    if (typeof store.key !== 'function')
      return { state: summary, drafts: summary.draft ? [summary.draft] : [] }

    // Upgrade only validated metadata. Do not clear the original collections
    // until all items are present. Repeating a partial migration is idempotent.
    if (summary.records.length || summary.presets.length || summary.draft) {
      const add = (key, row) => {
        if (store.getItem(key) === null) store.setItem(key, JSON.stringify(row))
      }
      for (const row of summary.records) add(TAKE + row.id, { record: row })
      for (const row of summary.presets) add(PRESET + row.id, row)
      const row = summary.draft
      if (row?.seconds >= 60) add(TAKE + row.id, { draft: row })
      saveLegacy({ ...summary, records: [], presets: [], draft: null })
    }
    const records = [],
      presets = [],
      drafts = []
    const keys = new Set()
    for (let i = 0; i < store.length; i++) keys.add(store.key(i))
    for (const key of keys) {
      if (!key || (!key.startsWith(TAKE) && !key.startsWith(PRESET))) continue
      const raw = store.getItem(key)
      if (raw === null) continue
      const value = JSON.parse(raw)
      if (key.startsWith(PRESET)) {
        const preset = sanitizePreset(value)
        if (PRESET + preset.id !== key) throw Error('Invalid preset key')
        presets.push(preset)
      } else {
        const rec = sanitizeRecord(value.record ?? value.draft)
        if (TAKE + rec.id !== key) throw Error('Invalid practice key')
        if (value.record) records.push(rec)
        else drafts.push(rec)
      }
    }
    records.sort((a, b) => b.start - a.start || b.id.localeCompare(a.id))
    drafts.sort((a, b) => b.start - a.start)
    presets.sort((a, b) => b.id.localeCompare(a.id))
    return { state: { ...summary, records, presets, draft: drafts[0] ?? null }, drafts }
  }
  function load() {
    return readStore().state
  }
  function commit(base, local, discardId) {
    const store = getStorage()
    const fresh = load()
    const merged = validateState(globalThis.tempoReconcile(base, local, fresh), true)
    if (typeof store.key !== 'function') return saveLegacy(merged)
    const metadata = ({ settings, enabled, midi }) => ({
      settings,
      enabled,
      midi,
      presets: [],
      records: [],
      draft: null,
    })
    if (JSON.stringify(metadata(fresh)) !== JSON.stringify(metadata(merged))) saveLegacy(metadata(merged))
    const apply = (prefix, before, after, encode) => {
      const old = new Map(before.map((row) => [row.id, row]))
      for (const row of after) {
        if (JSON.stringify(old.get(row.id)) !== JSON.stringify(row))
          store.setItem(prefix + row.id, JSON.stringify(encode(row)))
        old.delete(row.id)
      }
      for (const id of old.keys()) store.removeItem(prefix + id)
    }
    apply(PRESET, fresh.presets, merged.presets, (row) => row)
    apply(TAKE, fresh.records, merged.records, (record) => ({ record }))
    const draft = merged.draft
    if (
      draft &&
      draft.seconds >= 60 &&
      !merged.records.some((r) => r.id === draft.id) &&
      JSON.stringify(draft) !== JSON.stringify(base.draft)
    ) {
      store.setItem(TAKE + draft.id, JSON.stringify({ draft }))
    }
    if (discardId) {
      const key = TAKE + discardId
      if (JSON.parse(store.getItem(key))?.draft) store.removeItem(key)
    }
    return merged
  }

  globalThis.TempoLibrary = {
    load,
    readStore,
    commit,
    nextId,
    sanitizeRecord,
    record,
    stats,
    awards,
    save: (state) => commit(load(), state),
  }
})()

// SPDX-License-Identifier: Apache-2.0
// Shared by Play (including the local Apple bundle), Studio and headless checks.
// File format mirrors FXPreset3 and FXGraph3. Only plain checked data crosses hosts.
;(() => {
  'use strict'
  const catalog = {
    gate: ['Gate', '噪声门', 'Thresh Hold Release', '阈值 保持 释放', [0.35, 0.15, 0.38]],
    compressor: [
      'Comp',
      '压缩',
      'Threshold Ratio Attack Release',
      '阈值 比率 起音 释放',
      [-18, 3, 8, 120],
    ],
    wah: ['Auto Wah', '自动哇音', 'Rate Depth Q', '频率 扫幅 共鸣', [0.3, 0.8, 0.42]],
    overdrive: ['Drive', '过载', 'Drive Tone Level', '驱动 音色 电平', [0.42, 0.56, 0.52]],
    distortion: ['Distortion', '失真', 'Gain Tone Level', '增益 音色 电平', [0.58, 0.53, 0.46]],
    fuzz: ['Fuzz', '法兹', 'Fuzz Bias Level', '绒度 偏置 电平', [0.54, 0.58, 0.43]],
    amp: ['Amp', '音箱', 'Gain Cab Master', '前级 箱体 主音量', [0.36, 0.55, 0.55]],
    eq: ['EQ', '均衡', 'Bass Mid High', '低频 中频 高频', [0, 0, 0]],
    chorus: ['Chorus', '合唱', 'Rate Depth Mix', '速率 深度 混合', [0.23, 0.53, 0.32]],
    flanger: ['Flanger', '镶边', 'Rate Regen Mix', '速率 反馈 混合', [0.1, 0.42, 0.42]],
    tremolo: ['Tremolo', '颤音', 'Rate Depth Shape', '速率 深度 波形', [0.32, 0.54, 0.2]],
    delay: ['Delay', '延迟', 'Time Repeat Mix', '时间 反馈 混合', [0.32, 0.34, 0.21]],
    reverb: ['Reverb', '混响', 'Decay Tone Mix', '衰减 明暗 混合', [0.52, 0.6, 0.25]],
    blend: ['Blend', '混合', 'A↔B', '混合比例', [0]],
  }
  const ranges = (k, i) =>
    k === 'eq'
      ? [-12, 12]
      : k === 'compressor'
        ? [
            [-60, 0],
            [1, 12],
            [1, 100],
            [20, 800],
          ][i]
        : [0, 1]
  const limit = 16,
    maxBytes = 65536
  const size = (s) => new TextEncoder().encode(s).length
  function check(ok, reason = 'invalid') {
    if (!ok) throw new Error(reason)
  }
  const inRange = (x, [a, b]) => Number.isFinite(x) && x >= a && x <= b
  function inspect(graph, partial = false) {
    const { nodes, output } = graph
    check(Array.isArray(nodes) && nodes.length <= limit, 'limit')
    const ids = new Map(),
      stack = new Set(),
      done = new Set(),
      order = []
    for (const node of nodes) {
      const { id, kind, a, b, x, y, bypassed, values } = node
      check(Number.isInteger(id) && id > 0 && id <= 2147483647 && !ids.has(id))
      check(typeof kind === 'string' && Object.hasOwn(catalog, kind) && typeof bypassed === 'boolean')
      check(kind === 'blend' ? a !== b || (partial && a === -1) : b === -1, 'duplicate')
      check(inRange(x, [0, 6000]) && inRange(y, [0, 6000]))
      check(
        Array.isArray(values) &&
          values.length === catalog[kind][4].length &&
          values.every((v, i) => inRange(v, ranges(kind, i))),
      )
      ids.set(id, { id, kind, a, b, values: [...values], bypassed, x, y })
    }
    function visit(id) {
      if (id === 0 || done.has(id) || (partial && id === -1)) return
      check(ids.has(id), 'incomplete')
      check(!stack.has(id), 'cycle')
      stack.add(id)
      const n = ids.get(id)
      visit(n.a)
      if (n.kind === 'blend') visit(n.b)
      order.push(n)
      stack.delete(id)
      done.add(id)
    }
    visit(output)
    if (partial) for (const id of ids.keys()) visit(id)
    check(done.size === nodes.length, 'orphan')
    return { ordered: order, graph: { nodes: [...ids.values()], output } }
  }
  function validate(preset) {
    const { name, graph, version, bypass } = preset
    check(version === 1, 'version')
    check(
      typeof name === 'string' &&
        name.trim() &&
        size(name) <= 256 &&
        !/[\x00-\x1f\x7f-\x9f]|[\ud800-\udfff]/u.test(name),
      'name',
    )
    check(typeof bypass === 'boolean')
    return { version, name, graph: inspect(graph).graph, bypass }
  }
  function decode(json) {
    check(typeof json === 'string' && size(json) <= maxBytes, 'size')
    return validate(JSON.parse(json))
  }
  function blank(name) {
    return { version: 1, name, bypass: false, graph: { nodes: [], output: 0 } }
  }
  function target(graph, id) {
    return id ? graph.nodes.find((n) => n.id === id) : graph
  }
  function insert(graph, kind, id = 0, key = id ? 'a' : 'output') {
    const next = structuredClone(graph),
      end = target(next, id)
    const append = (type, a, b = -1) => {
      check(next.nodes.length < limit, 'limit')
      let num = 1
      while (target(next, num)) num++
      next.nodes.push({
        id: num,
        kind: type,
        a,
        b,
        bypassed: false,
        x: 0,
        y: 0,
        values: [...catalog[type][4]],
      })
      return num
    }
    check(end && (id ? key === 'a' || (key === 'b' && end.kind === 'blend') : key === 'output'))
    const from = end[key]
    end[key] = append(kind, from, kind === 'blend' ? append('eq', from) : -1)
    inspect(next, true)
    return next
  }
  function remove(graph, id) {
    const next = structuredClone(graph)
    const n = target(next, id)
    check(id && n)
    next.nodes = next.nodes.filter((v) => v.id !== id)
    for (const other of next.nodes) {
      if (other.a === id) other.a = n.a
      if (other.b === id) other.b = n.a
      if (other.kind === 'blend' && other.a === other.b) other.b = -1
    }
    if (next.output === id) next.output = n.a
    inspect(next, true)
    return next
  }
  function wire(graph, source, id = 0, key = id ? 'a' : 'output') {
    const next = structuredClone(graph),
      end = target(next, id)
    check(end && (id ? key === 'a' || (key === 'b' && end.kind === 'blend') : key === 'output'))
    end[key] = source
    inspect(next, true)
    return next
  }

  // Rank = longest path from source (0); returns copies, inputs untouched.
  function layout(nodes, output) {
    const DX = 340,
      DY = 340,
      X0 = 220,
      Y0 = 48
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const rank = new Map([[0, 0]])
    const depth = (id) => {
      if (id === -1) return 0
      if (rank.has(id)) return rank.get(id)
      const n = byId.get(id)
      const r = 1 + Math.max(depth(n.a), n.b < 0 ? 0 : depth(n.b))
      rank.set(id, r)
      return r
    }
    // Pre-order DFS from output, a before b, fixes the order inside each rank.
    const lanes = []
    const seen = new Set([0, -1])
    const visit = (id) => {
      if (seen.has(id)) return
      seen.add(id)
      const n = byId.get(id)
      ;(lanes[depth(id)] ||= []).push(id)
      visit(n.a)
      if (n.b >= 0) visit(n.b)
    }
    visit(output)
    nodes.forEach((n) => visit(n.id)) // nodes not reachable from output go last
    const widest = Math.max(0, ...lanes.filter(Boolean).map((l) => l.length))
    const mid = Y0 + ((widest - 1) * DY) / 2
    const pos = new Map()
    lanes.forEach((lane, r) =>
      lane.forEach((id, i) =>
        pos.set(id, {
          x: X0 + (r - 1) * DX,
          y: Math.round(mid + (i - (lane.length - 1) / 2) * DY),
        }),
      ),
    )
    return nodes.map((n) => ({ ...n, ...pos.get(n.id) }))
  }

  globalThis.BunlaBoard = Object.freeze({
    catalog,
    ranges,
    validate,
    decode,
    blank,
    limit,
    maxBytes,
    inspect,
    insert,
    remove,
    wire,
    layout,
  })
})()

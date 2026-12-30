// Reconcile edits from stale views by identity. Deletions take precedence.
;(() => {
  'use strict'
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
  const eq = (a, b) => {
    if (a === b || (a !== a && b !== b)) return true
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
    if (Array.isArray(a) !== Array.isArray(b)) return false
    const ka = Object.keys(a)
    return ka.length === Object.keys(b).length && ka.every((k) => has(b, k) && eq(a[k], b[k]))
  }
  const clone = (v) =>
    Array.isArray(v)
      ? v.map(clone)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.keys(v).map((k) => [k, clone(v[k])]))
        : v
  const index = (list) => new Map(list.map((x) => [x.id, x]))

  // Entities by id. A known id (in base) missing from local or fresh was deleted, and deletion always wins.
  const mergeList = (base, local, fresh) => {
    const B = index(base),
      L = index(local),
      F = index(fresh)
    const alive = (id) => !B.has(id) || (L.has(id) && F.has(id))
    const common = (list) => list.map((x) => x.id).filter((id) => B.has(id) && L.has(id))
    // Order follows fresh unless this tab reordered; the other side's adds go after their old neighbour.
    const [spine, other] = eq(common(local), common(base)) ? [fresh, local] : [local, fresh]
    const ids = [],
      seen = new Set()
    for (const { id } of spine)
      if (alive(id) && !seen.has(id)) {
        seen.add(id)
        ids.push(id)
      }
    let prev = ids // sentinel: indexOf() gives -1, so a leading add lands at position 0
    for (const { id } of other) {
      if (!alive(id)) continue
      if (!seen.has(id)) {
        seen.add(id)
        ids.splice(ids.indexOf(prev) + 1, 0, id)
      }
      prev = id
    }
    return ids.map((id) => {
      const b = B.get(id),
        l = L.get(id),
        f = F.get(id)
      return clone(!l ? f : !f || !b || !eq(b, l) ? l : f) // local wins only if it actually changed
    })
  }

  const GROUP = ['m', 'd', 'beat', 'pattern'] // meter fields travel together
  const changed = (b, l, k) => has(b, k) !== has(l, k) || (has(l, k) && !eq(b[k], l[k]))
  const mergeSettings = (b, l, f) => {
    const bundle = GROUP.some((k) => changed(b, l, k))
    const out = []
    for (const k of new Set([...Object.keys(f), ...Object.keys(l), ...Object.keys(b)])) {
      const src = (GROUP.includes(k) ? bundle : changed(b, l, k)) ? l : f
      if (has(src, k)) out.push([k, clone(src[k])])
    }
    return Object.fromEntries(out) // defines own data properties, so a "__proto__" key stays inert
  }

  globalThis.tempoReconcile = function tempoReconcile(base, local, fresh) {
    const presets = mergeList(base.presets, local.presets, fresh.presets)
    const names = new Set()
    for (const { name } of presets) {
      if (names.has(name)) {
        throw Object.assign(new Error(`Duplicate preset name: ${name}`), { code: 'DUPLICATE_NAME' })
      }
      names.add(name)
    }
    const flag = (k) => (eq(base[k], local[k]) ? fresh[k] : local[k])
    return {
      records: mergeList(base.records, local.records, fresh.records),
      presets,
      settings: mergeSettings(base.settings, local.settings, fresh.settings),
      enabled: flag('enabled'),
      midi: flag('midi'),
      draft: local.draft, // per-tab; the caller owns it
    }
  }
})()

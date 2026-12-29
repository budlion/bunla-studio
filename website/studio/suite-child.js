// The host receives one bit of state, never the document, media or commands.
(() => {
  'use strict'
  const active = new Set()
  const embedded = parent !== window && location.origin !== 'null'
  function set(key, busy) {
    if (typeof key !== 'string' || !key || typeof busy !== 'boolean') return
    const before = active.size > 0
    if (busy) active.add(key)
    else active.delete(key)
    const after = active.size > 0
    if (after === before) return
    const handler = window.webkit?.messageHandlers?.suiteBusy
    if (handler) handler.postMessage(after)
    else if (embedded) parent.postMessage({ type: 'bunla-suite-busy', busy: after }, location.origin)
  }
  Object.defineProperty(window, 'BunlaSuiteActivity', {
    value: Object.freeze({ set, get busy() { return active.size > 0 } }),
  })
  // Resume only makes the UI available again. Never resume capture or playback.
  if (embedded) addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== parent) return
    if (event.data?.type === 'bunla-suite-pause' && !active.size)
      dispatchEvent(new Event('bunla-suite-pause'))
  })
})()

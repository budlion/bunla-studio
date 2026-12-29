// SPDX-License-Identifier: Apache-2.0
// The Apple host exposes an input-only Core MIDI port. The browser uses Web MIDI.
;(() => {
  const bridge = window.webkit?.messageHandlers?.playMidi
  if (!bridge) return
  let access,
    waiting,
    selected = '',
    timer
  function stop() {
    clearTimeout(timer)
    waiting?.reject(new Error('Disconnected'))
    waiting = access = null
    selected = ''
    bridge.postMessage({ type: 'disconnect' })
  }
  window.PlayMIDI = {
    open() {
      access = { inputs: new Map(), onstatechange: null }
      return new Promise((resolve, reject) => {
        waiting = { resolve, reject }
        timer = setTimeout(stop, 8000)
        bridge.postMessage({ type: 'list' })
      })
    },
    choose(id) {
      if (access && selected !== id) {
        selected = id
        bridge.postMessage({ type: 'connect', id })
      }
    },
    stop,
  }
  window.playMidiDevices = (rows) => {
    if (!access || !Array.isArray(rows)) return
    const ports = new Map()
    for (const { id, name } of rows) {
      if (!id || rows.filter((row) => row.id === id).length !== 1) continue
      const port = access.inputs.get(id) || { id, state: 'connected' }
      port.name = name
      ports.set(id, port)
    }
    for (const [id, old] of access.inputs) if (!ports.has(id)) old.state = 'disconnected'
    access.inputs = ports
    if (waiting) {
      clearTimeout(timer)
      waiting.resolve(access)
      waiting = null
    } else access.onstatechange?.()
  }
  window.playMidiReceive = (id, data, epoch) => {
    if (id === selected && Array.isArray(data) && data.length === 3) {
      const timeStamp = Number.isFinite(epoch) ? performance.now() - Math.max(0, Date.now() - epoch) : undefined
      access?.inputs.get(id)?.onmidimessage?.({ data, timeStamp })
    }
  }
  window.playMidiError = () => {
    if (!access) return
    if (waiting) stop()
    else document.getElementById('connect').click()
    document.getElementById('status').textContent = 'MIDI unavailable. Reconnect or use the screen.'
  }
})()

// A bundled page inlines this script and already contains the bank.
if (/^https?:$/.test(location.protocol) && document.currentScript?.src) {
  // Keep the playing instructions and MIDI errors visible while caching.
  const badge = document.querySelector('footer .stamp')
  // The decorative stamp normally disappears below 760 px.
  badge?.classList.remove('stamp')
  badge?.setAttribute('role', 'status')
  const report = (state) => {
    if (!badge || badge.dataset.offline === state) return
    badge.dataset.offline = state
    badge.textContent = {
      saving: 'Saving offline…',
      ready: 'Offline ready',
      unavailable: 'Online only',
    }[state]
  }
  async function register() {
    report('saving')
    const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    // Registration can succeed before the install promise rejects. A failed
    // upgrade leaves the previous active worker and its offline set intact.
    const watch = () => {
      const worker = reg.installing || reg.waiting || reg.active
      const refresh = () => {
        if (reg.active?.state === 'activated') report('ready')
        else if (!worker || worker.state === 'redundant') report('unavailable')
      }
      worker?.addEventListener('statechange', refresh)
      refresh()
    }
    reg.addEventListener('updatefound', watch)
    watch()
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => {})
    })
  }
  register().catch(() => report('unavailable'))
}

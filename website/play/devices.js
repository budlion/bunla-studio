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
  window.playMidiReceive = (id, data) => {
    if (id === selected && Array.isArray(data) && data.length === 3)
      access?.inputs.get(id)?.onmidimessage?.({ data })
  }
  window.playMidiError = () => {
    if (!access) return
    if (waiting) stop()
    else document.getElementById('connect').click()
    document.getElementById('status').textContent = 'MIDI unavailable. Reconnect or use the screen.'
  }
})()

// Native and file builds already contain their entire instrument bank.
if (/^https?:$/.test(location.protocol) && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) reg.update().catch(() => {})
      })
    })
    .catch(() => {
      document.getElementById('status').textContent =
        'Offline copy unavailable. Stay online to play.'
    })
}

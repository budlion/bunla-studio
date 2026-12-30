// SPDX-License-Identifier: Apache-2.0
// Monitor only. The host supplies beat positions, including its own count-in.
;(() => {
  'use strict'
  const defaults = { voice: 0, division: 0, volume: 0.7, beats: [2, 1, 1, 1] }
  // Match Tempo/Web/clock.js. Round each boundary relative to the original
  // beat so a triplet never changes the length of a bar.
  function writeBeat(out, rate, start, length, index, settings = defaults, gain = 1) {
    const { beats, division, volume, voice } = settings
    if (!beats[index] || !volume || length < 1) return
    const count = division === 4 ? 2 : division + 1
    const edge = j => Math.round(start + length * (division === 4 && j === 1 ? 0.75 : j / count))
    for (let j = 0; j < count; ++j) {
      const kind = j ? 3 : beats[index]
      const freq = [860, 1240, 1380, 610][voice] * (kind === 2 ? 1.28 : kind === 3 ? 0.81 : 1)
      const ratio = [1.52, 2, 2.71, 2.16][voice]
      const level = 0.42 * volume * gain * (kind === 2 ? 1 : kind === 3 ? 0.42 : 0.68)
      const from = edge(j)
      const frames = Math.min(edge(j + 1) - from, Math.round(rate * [0.062, 0.062, 0.17, 0.032][voice]))
      for (let i = Math.max(0, -from); i < frames && from + i < out.length; i++) {
        const t = i / rate
        const angle = 2 * Math.PI * freq * t
        const a = voice === 0 ? angle * (1 - 1.9 * t) : angle
        const env = Math.min(1, t * 1800) * Math.exp(-7 * i / frames)
        out[from + i] += level * env * (Math.sin(a) + 0.32 * Math.sin(ratio * angle))
      }
    }
  }

  function mount(root, { language, onChange }) {
    let config = { ...defaults, beats: [...defaults.beats] }
    let current = -1
    const t = (zh, en) => language().startsWith('en') ? en : zh
    const el = (parent, tag, text, cls) => {
      const node = document.createElement(tag)
      if (cls) node.className = cls
      if (text) node.textContent = text
      if (tag === 'button') node.type = 'button'
      parent.append(node)
      return node
    }
    const trigger = el(root, 'button', '', 'tempo-monitor-trigger')
    const lamp = el(trigger, 'i')
    lamp.setAttribute('aria-hidden', 'true')
    el(trigger, 'span', 'Tempo')
    trigger.setAttribute('aria-haspopup', 'dialog')
    const dialog = el(root, 'dialog', '', 'tempo-monitor-dialog')
    for (const node of [trigger, dialog]) {
      for (const event of ['click', 'keydown', 'keyup', 'pointerdown']) {
        node.addEventListener(event, e => e.stopPropagation())
      }
    }
    trigger.onclick = () => dialog.showModal()
    dialog.onclick = e => {
      if (e.target !== dialog) return
      const r = dialog.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
    }
    function setBeat(index) {
      current = index
      const kind = config.beats[index] || 0
      lamp.dataset.kind = kind
      dialog.querySelectorAll('[data-beat]').forEach((button, i) => button.classList.toggle('pulse', i === index))
    }
    function emit(patch) {
      config = { ...config, ...patch }
      onChange({ ...config, beats: [...config.beats] })
      setBeat(current)
    }
    function refresh() {
      dialog.replaceChildren()
      const label = t('Tempo 节拍设置', 'Tempo click settings')
      trigger.title = label
      trigger.setAttribute('aria-label', label)
      dialog.setAttribute('aria-label', label)
      const top = el(dialog, 'div', '', 'tm-row')
      el(top, 'strong', label)
      const close = el(top, 'button', '×', 'tm-close')
      close.setAttribute('aria-label', t('关闭', 'Close'))
      close.onclick = () => dialog.close()
      el(dialog, 'p', t('逐拍点按，切换重音、普通和静音。', 'Tap a beat for accent, normal or rest.'))
      const pads = el(dialog, 'div', '', 'tm-row tm-pads')
      const names = t(['静音','普通','重音'], ['Rest','Normal','Accent'])
      config.beats.forEach((kind, i) => {
        const b = el(pads, 'button')
        b.dataset.beat = i
        function update() {
          const n = config.beats[i]
          b.dataset.kind = n
          b.textContent = (i + 1) + ' ' + names[n]
          b.title = names[n]
        }
        b.onclick = () => {
          const beats = [...config.beats]
          beats[i] = (beats[i] + 2) % 3
          emit({ beats })
          update()
        }
        update()
      })
      function group(key, heading, choices) {
        el(dialog, 'p', heading)
        const row = el(dialog, 'div', '', 'tm-row')
        row.setAttribute('role', 'group')
        row.setAttribute('aria-label', heading)
        choices.forEach((name, i) => {
          const b = el(row, 'button', name)
          b.setAttribute('aria-pressed', config[key] === i)
          b.onclick = () => {
            emit({ [key]: i })
            for (const item of row.children) item.setAttribute('aria-pressed', item === b)
          }
        })
      }
      group('division', t('细分', 'Subdivision'), t(['整拍','二等分','三等分','四等分','长短拍'], ['Beat','2','3','4','Dotted']))
      group('voice', t('音色', 'Sound'), t(['木块','电子','铜铃','鼓边'], ['Wood','Digital','Bell','Rim']))
      const row = el(dialog, 'label', '', 'tm-row tm-volume')
      el(row, 'span', t('音量','Volume'))
      const slider = el(row, 'input')
      Object.assign(slider, { type: 'range', min: 0, max: 100, value: Math.round(config.volume * 100) })
      const number = el(row, 'output', slider.value + '%')
      slider.oninput = () => {
        number.textContent = slider.value + '%'
        emit({ volume: slider.valueAsNumber / 100 })
      }
      setBeat(current)
    }
    refresh()
    emit({})
    return { refresh, setBeat }
  }
  globalThis.BunlaClick = Object.freeze({ mount, writeBeat })
})()

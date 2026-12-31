'use strict'
;(() => {
  const $ = (sel) => document.querySelector(sel),
    M = TempoModel
  const { I, btn, light, modes, tempoGlyph } = TempoUI
  let toastTimer
  function notice(text) {
    const toast = $('#toast')
    const host = $('#overlay').open ? $('#overlay') : document.body
    if (toast.parentNode !== host) host.append(toast)
    toast.textContent = text
    toast.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toast.hidden = true), 3000)
  }
  function setupMIDI(api, panels) {
    let access,
      nonce = 0
    const pressed = new Set(),
      bound = new Set()
    const detach = () => {
      for (const input of bound) input.onmidimessage = null
      bound.clear()
      pressed.clear()
    }
    const update = () => {
      detach()
      for (const input of access.inputs.values()) {
        if (input.state !== 'connected') continue
        bound.add(input)
        input.onmidimessage = ({ data }) => {
          const [status, key, value] = data,
            kind = status >> 4
          const slot = kind === 11 ? [64, 66, 67, 80].indexOf(key) : [8, 9].includes(kind) ? key - 60 : -1
          if (slot < 0 || slot > 3) return
          const id = [input.id, status & 15, kind === 11 ? 'cc' : 'note', key].join('/')
          const down = kind === 11 ? value >= 64 : kind === 9 && value > 0
          if (!down) return pressed.delete(id)
          if (pressed.has(id)) return
          pressed.add(id)
          api.onCommand(['toggle', 'down', 'up', 'tap'][slot])
        }
      }
      panels.midi(bound.size ? `已连接 ${bound.size} 个输入端口` : '等待 MIDI 设备连接')
    }
    api.onMidi = panels.midi
    api.midi = async (enabled, restore = false) => {
      const id = ++nonce
      if (api.native) {
        if (!restore && !api.commit({ midi: enabled }) && enabled) return
        window.webkit.messageHandlers.tempo.postMessage({ action: 'midi', enabled })
        panels.midi(enabled ? '正在连接' : '已关闭')
        return
      }
      if (access) {
        access.onstatechange = null
        detach()
        access = null
      }
      if (!enabled) {
        api.commit({ midi: false })
        panels.midi('已关闭')
        return
      }
      try {
        if (!navigator.requestMIDIAccess) throw Error()
        const controller = await navigator.requestMIDIAccess({ sysex: false })
        if (id !== nonce) return
        if (!api.commit({ midi: true })) return
        access = controller
        access.onstatechange = update
        update()
      } catch {
        if (id === nonce) {
          api.commit({ midi: false })
          panels.midi('浏览器未提供 MIDI 输入，请检查授权或使用键盘模式。')
        }
      }
    }
    api.onReady = () => {
      if (api.read().midi) api.midi(true, true)
    }
    if (!api.native && api.read().midi) {
      // Avoid prompting on launch when the browser requires a new user action.
      navigator.permissions
        ?.query({ name: 'midi', sysex: false })
        .then((r) => {
          if (!nonce && r.state === 'granted') api.onReady()
          else if (!nonce) {
            api.commit({ midi: false })
            panels.midi('请重新启用 MIDI')
          }
        })
        .catch(() => {
          if (!nonce) api.commit({ midi: false })
        })
    }
  }
  // Keep direct meter changes on the same bar-boundary path as the settings sheet.
  function meterStrip(api) {
    const strip = $('#meterStrip')
    const options = (list) => list.map((n) => `<option value="${n}">${n}</option>`).join('')
    strip.innerHTML = `
      <div class="meterPresets" role="group" aria-label="常用拍号">
        ${M.order.map((id) => `<button type="button" data-meter="${id}">${M.meters[id]}</button>`).join('')}
      </div>
      <div class="customMeter" role="group" aria-label="自定义拍号">
        <label><select id="meterCount" aria-label="每小节拍数">${options(Array.from({length: 32}, (_, i) => i + 1))}</select></label>
        <span aria-hidden="true">/</span>
        <label><select id="meterUnit" aria-label="拍号分母">${options(M.denominators)}</select></label>
      </div>`
    const presets = strip.querySelector('.meterPresets')
    const count = $('#meterCount'), unit = $('#meterUnit')
    const changes = new Map()
    function choose(m) {
      const s = api.settings()
      if (m === s.m || !M.meters[m]) return
      changes.set(s.m, { d: s.d, pattern: s.pattern, beat: s.beat.slice() })
      const defaults = {
        d: M.isCompound(m) === M.isCompound(s.m) ? s.d : M.isCompound(m) ? 1 : 0,
        pattern: M.group(m),
        beat: M.defaultBeat(m),
      }
      api.modify({ m, ...(changes.get(m) || defaults) }, 'update')
    }
    presets.addEventListener('click', (e) => {
      const key = e.target.closest('[data-meter]')
      if (key) choose(Number(key.dataset.meter))
    })
    for (const select of [count, unit]) {
      select.addEventListener('change', () => choose(M.meters.indexOf(count.value + '/' + unit.value)))
    }
    presets.addEventListener('keydown', (e) => {
      const button = e.target.closest('[data-meter]')
      if (!button || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
      e.preventDefault()
      const next = { ArrowLeft: button.previousElementSibling, ArrowRight: button.nextElementSibling,
        Home: presets.firstElementChild, End: presets.lastElementChild }[e.key]
      next?.focus()
      next?.click()
    })
    presets.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.deltaX || !e.deltaY || !e.cancelable) return
      const before = presets.scrollLeft
      presets.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      if (before !== presets.scrollLeft) e.preventDefault()
    }, { passive: false })
    return (m) => {
      ;[count.value, unit.value] = M.meters[m].split('/')
      for (const key of presets.children) {
        const selected = Number(key.dataset.meter) === m
        key.setAttribute('aria-pressed', selected)
        key.tabIndex = selected || (!M.order.includes(m) && key === presets.firstElementChild) ? 0 : -1
        if (!selected) continue
        const bounds = presets.getBoundingClientRect(), rect = key.getBoundingClientRect()
        if (rect.left < bounds.left) presets.scrollLeft -= bounds.left - rect.left + 3
        if (rect.right > bounds.right) presets.scrollLeft += rect.right - bounds.right + 3
      }
      strip.classList.toggle('isCustom', !M.order.includes(m))
    }
  }

  function createView(api) {
    const showMeter = meterStrip(api)
    const button = (action, inner, label, cls = 'circle') => btn(inner, cls, 0, action, label)
    const round = (action, icon, label) => button(action, I(icon), label, 'round')
    let afterStop
    let recoveryOffered = false
    const load = (s) => {
      const apply = () => {
        api.modify(s, 'update')
        notice('已载入设置')
      }
      if (api.idle()) {
        panels.close()
        apply()
      } else
        panels.confirmAction(
          '结束并载入？',
          '将停止当前练习。满一分钟的练习按记录设置保存。',
          '停止并载入',
          () => {
            afterStop = apply
            api.stop()
          },
        )
    }
    const panels = TempoPanels(api, notice, load)
    api.onStop = () => {
      const fn = afterStop
      afterStop = null
      fn?.()
    }
    api.onCommand = (c) => {
      if (!panels.isOpen() || c === 'stop' || (c === 'toggle' && !api.idle())) api.command(c)
    }
    setupMIDI(api, panels)
    const face = TempoFace.mount($('#device'), (p) => api.modify(p))
    $('nav').innerHTML =
      button('controls', I('keyboard'), '外接控制') + button('journal', I('clock'), '练习手记')
    $('#models').innerHTML =
      button('prev', I('left', 17), '上一款', 'arrow mid') +
      button('choose', `<strong></strong>${I('down', 14)}`, '选择节拍器', 'mid gap selector') +
      button('next', I('right', 17), '下一款', 'arrow mid')
    $('#speed').innerHTML =
      round('down', 'minus', '减速') +
      button('speed', '<i></i><b>96</b><span>BPM</span>', '输入速度', 'read') +
      round('up', 'plus', '加速')
    $('#readout').innerHTML =
      `<span id="elapsed"></span><button class="rescue" id="retry" hidden>待保存练习</button>${button('restore', '恢复声音', '恢复声音', 'rescue')}${button('undo', '撤销记录', '撤销记录', 'rescue')}`
    $('#transport').innerHTML =
      button('tap', 'TAP', '点按测速', 'round') +
      button('toggle', I('play', 36), '启动', 'round pri power') +
      button('rack', I('sliders', 26), '节拍设置', 'round')
    $('#sound').innerHTML =
      button('mute', I('sound', 19), '静音', 'mid') +
      '<input type="range" min="0" max="100" step="1" aria-label="音量">'
    $('#sound input').oninput = (e) => api.modify({ volume: e.target.valueAsNumber / 100 })
    $('#footer').innerHTML =
      button('practice', I('training', 18) + '<span>训练</span>', '节奏训练', 'mid gap') +
      button('rack', '<span></span>' + I('down', 14), '拍号、细分、音色', 'mid gap') +
      button('presets', I('save', 18) + '预设', '练习预设', 'mid gap')
    for (const b of document.querySelectorAll('#app button[aria-label]')) b.title = b.ariaLabel
    let volume = 0.7
    function action(a) {
      const s = api.settings()
      switch (a) {
        case 'mute':
          if (s.volume) volume = s.volume
          api.modify({ volume: s.volume ? 0 : volume })
          break
        case 'restore': {
          let muted = TempoUI.silent({ ...s, volume: 1, gains: [1, 1, 1] })
          api.modify(
            {
              volume: s.volume || volume,
              gains: [1, 1, 1],
              beat: muted ? M.defaultBeat(s.m, s.pattern) : s.beat,
            },
            muted ? 'update' : 'adjust',
          )
          break
        }
        case 'prev':
        case 'next':
          api.modify({ skin: (s.skin + (a === 'prev' ? 5 : 1)) % 6 }, 'skin')
          break
        case 'undo':
          api.undo()
          break
        case 'toggle':
        case 'up':
        case 'down':
        case 'tap':
          api.command(a)
          break
        default:
          panels.open(a)
      }
    }
    $('#app').addEventListener('click', (e) => {
      let b = e.target.closest('[data-act]')
      if (b) action(b.dataset.act)
    })
    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || panels.isOpen())
        return
      if (e.key === 'Escape') {
        api.stop()
        return
      }
      if (e.target.matches('input, select') || (e.key === ' ' && e.target.matches('button:focus-visible'))) return
      const cmd = { ' ': 'toggle', ArrowRight: 'up', ArrowLeft: 'down', t: 'tap', T: 'tap' }[e.key]
      if (!cmd) return
      e.preventDefault()
      if (!e.repeat || cmd === 'up' || cmd === 'down') api.command(cmd)
    })
    let lastSkin, lastBPM, lastM, lastPower, lastLights, lastMute, prevInfo
    function rescue(item) {
      if (!item) return
      panels.confirmAction(
        '继续保存练习？',
        `有一段 ${M.formatSeconds(item.seconds)} 的练习尚未归档。`,
        '保存练习',
        () => {
          api.recover(true)
        },
      )
      const cancel = $('#inner [data-act=cancel]')
      cancel.textContent = '舍弃'
      cancel.ariaLabel = '舍弃'
      cancel.className = 'pill'
      cancel.onclick = (e) => {
        e.stopPropagation()
        panels.confirmAction('舍弃这段记录？', '此操作无法撤销。', '舍弃', () => api.recover(false))
      }
    }
    return (state) => {
      const { s, phase, time, quiet, bar, beat, pending, actual, undo, unsaved } = state
      const play = phase === 'play'
      face.update(play && pending ? { ...s, beat: actual.beat } : s, play, play ? beat : -1, quiet)
      if (lastSkin !== s.skin) {
        lastSkin = s.skin
        $('#models strong').textContent = modes[s.skin]
      }
      if (lastM !== s.m) {
        lastM = s.m
        showMeter(s.m)
        lastBPM = null
        $('#speed i').innerHTML = tempoGlyph(s.m)
      }
      if (lastBPM !== s.bpm) {
        lastBPM = s.bpm
        $('#speed b').textContent = s.bpm
        $('#speed .read').ariaLabel = `输入速度，当前 ${M.unit(s.m)} ${s.bpm} BPM`
        $('#speed [data-act=up]').disabled = s.bpm >= 208
        $('#speed [data-act=down]').disabled = s.bpm <= 40
      }
      if (lastPower !== phase) {
        lastPower = phase
        const b = $('.power')
        b.innerHTML = I(play ? 'stop' : 'play', 36)
        b.title = b.ariaLabel = play ? '停止' : '启动'
        b.classList.toggle('playing', play)
      }
      const display = play ? actual : s
      const pattern = [display.m, display.d, display.pattern, ...display.beat].join('|')
      if (lastLights !== pattern) {
        lastLights = pattern
        const size = display.beat.length
        $('#lights').classList.toggle('compactLights', size > 8)
        $('#lights').style.setProperty('--count', size)
        $('#lights').innerHTML = display.beat
          .map(
            (k, i) =>
              `<i class="led ${k} ${M.isCompound(display.m) && display.d === 0 && i % 3 ? 'inactive' : ''}"><span>${i + 1}</span></i>`,
          )
          .join('')
      }
      $('#lights').classList.toggle('quiet', play && quiet)
      ;[...$('#lights').children].forEach((el, i) => el.classList.toggle('glow', play && i === beat))
      const silent = TempoUI.silent(s)
      $('#readout [data-act=restore]').hidden = !silent
      $('#readout [data-act=undo]').hidden = !undo
      const info = pending
        ? '下小节生效'
        : play
          ? `${M.formatSeconds(time)}　·　第 ${bar + 1} 小节${quiet ? '　留白' : ''}`
          : state.blocked
            ? '本机存储不可用'
            : silent
              ? '仅拍灯'
              : s.ramp.every || s.gap.off
                ? [
                    s.ramp.every ? `加速至 ${s.ramp.target}` : '',
                    s.gap.off ? `响 ${s.gap.on} 静 ${s.gap.off}` : '',
                  ]
                    .filter(Boolean)
                    .join('　·　')
                : ''
      if (prevInfo !== info) {
        prevInfo = info
        $('#elapsed').textContent = info
      }
      $('#sound input').value = Math.round(100 * s.volume)
      if (lastMute !== !!s.volume) {
        lastMute = !!s.volume
        const b = $('[data-act=mute]')
        b.innerHTML = I(s.volume ? 'sound' : 'mute', 19)
        b.title = b.ariaLabel = s.volume ? '静音' : '取消静音'
      }
      const desc = TempoLocale.text(
        `${M.meters[s.m]}　·　${(M.isCompound(s.m) ? ['大拍', '三等分', '六等分'] : M.subs)[s.d]}　·　${M.sounds[s.v]}`,
      )
      const rack = $('#footer [data-act=rack]')
      if (rack.firstChild.textContent !== desc) {
        rack.firstChild.textContent = desc
        rack.ariaLabel = '节拍设置 ' + desc
      }
      $('#footer [data-act=practice]').classList.toggle('mint', !!(s.ramp.every || s.gap.off))
      panels.sync(state)
      $('#retry').hidden = !unsaved
      if (unsaved && !panels.isOpen() && !recoveryOffered) {
        recoveryOffered = true
        rescue(unsaved)
      }
      if (!unsaved) recoveryOffered = false
      $('#retry').onclick = () => rescue(unsaved)
    }
  }
  TempoSession(createView, notice)
})()

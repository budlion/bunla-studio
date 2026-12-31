'use strict'
globalThis.TempoPanels = function (api, notify, restore) {
  const { rack, topRead, positionRails, btn, I, thumb, modes } = TempoUI
  const M = TempoModel
  const root = document.getElementById('inner'),
    dialog = document.getElementById('overlay')
  const q = (selector) => root.querySelector(selector)
  const clone = (x) => JSON.parse(JSON.stringify(x))
  let panel = '',
    draft,
    refreshJournal,
    editing = '',
    drag,
    ignore = 0,
    midiText = '尚未连接',
    meterDraft
  const esc = (v) =>
    String(v)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const act = (k, body, cls = 'pill keybg', label) => btn(body, cls, 0, k, label)
  function close() {
    if (api.idle() === false && !api.running()) api.stop()
    panel = ''
    draft = null
    editing = ''
    dialog.close()
    root.replaceChildren()
  }
  function sheet(title, inside, apply = '') {
    return `<div class="subpanel"><div class="row barTitle">${act('cancel', I('x'), 'circle', '关闭')}<h2>${title}</h2>${apply ? act('apply', apply, 'pill pri') : '<div style="width:44px"></div>'}</div>${inside}</div>`
  }
  function step(key, title, value, low, high, unit) {
    return `<div class="row step"><span>${title}</span><div class="mid">${act('subtract', I('minus', 17), 'circle', '减少' + title)}
      <label><input aria-label="${title}" data-step="${key}" type="number" inputmode="numeric" min="${low}" max="${high}" value="${value}"> ${unit}</label>
      ${act('add', I('plus', 17), 'circle', '增加' + title)}</div></div>`
  }
  function toggle(k, title, on) {
    return `<button class="row switchRow" data-act="${k}" role="switch" aria-checked="${on}"><b>${title}</b><span class="toggle ${on ? '' : 'off'}"></span></button>`
  }
  function practice() {
    let { ramp: r, gap: g } = draft
    return sheet(
      '节奏训练',
      `<div class="slab practice">${toggle('ramp', '渐进加速', !!r.every)}
      ${r.every ? step('ramp.every', '每隔', r.every, 1, 64, '小节') + step('ramp.step', '加快', r.step, 1, 24, 'BPM') + step('ramp.target', '目标速度', r.target, 40, 208, 'BPM') : ''}
      <p>从当前速度开始，达到目标后保持。留白小节也参与计数。</p></div>
      <div class="slab practice">${toggle('gap', '留白训练', !!g.off)}
      ${g.off ? step('gap.on', '有声', g.on, 1, 32, '小节') + step('gap.off', '静音', g.off, 1, 32, '小节') : ''}
      <p>在静音小节继续演奏，拍灯照常前进。听声音回来时，自己是否还在拍上。</p></div>
      <p class="caption">当前 ${api.settings().bpm} BPM。${api.running() ? '应用后从下一小节重新计数。' : '按启动键开始。'}训练参数可随预设保存。</p>`,
      '应用',
    )
  }
  function presets() {
    let list = api.read().presets
    return sheet(
      '练习预设',
      `<form id="savePreset" class="row gap"><input type="text" name="name" autocomplete="off" placeholder="为当前设置命名" aria-label="预设名称" maxlength="32" required><button type="submit" class="pri pill">保存</button></form>
      <div class="presetRows">${list.length ? list.map(({ name, settings: s }, i) => `<div class="row preset">${act('load' + i, `<b>${esc(name)}</b><small>${s.bpm} BPM　${M.meters[s.m]}　${M.sounds[s.v]} ${s.ramp.every ? ' · 加速' : ''}${s.gap.off ? ' · 留白' : ''}</small>`, 'load')}${act('delete' + i, I('trash', 18), 'circle', '删除预设 ' + esc(name))}</div>`).join('') : '<p class="caption">保存拍号、速度、音色和训练设置，下次直接载入。</p>'}</div>`,
    )
  }
  function controls() {
    return sheet(
      '外接控制',
      `<div class="slab practice"><div class="row switchRow"><b>键盘与蓝牙翻页踏板</b></div>
    <div class="row map">启停 <kbd>空格</kbd></div><div class="row map">调速 <kbd>← / →</kbd></div><div class="row map">测速 <kbd>T</kbd></div><div class="row map">停止或取消 <kbd>Esc</kbd></div>
    <p>在主界面使用。将翻页踏板设成对应的键盘按键。</p></div>
    <div class="slab practice">${toggle('midi', 'MIDI 踏板', api.read().midi)}
    <p id="midistatus">${esc(midiText)}</p>
    ${['启停', '减速', '加速', '测速'].map((t, i) => `<div class="row map">${t} <small>CC ${[64, 66, 67, 80][i]}　或　音符 ${60 + i}</small></div>`).join('')}
    <p>先在系统中连接设备，再启用输入。只读取控制消息，不录音。使用延音踏板弹琴前请关闭。</p></div>`,
    )
  }
  function choose() {
    return sheet(
      '选择节拍器',
      `<div class="modelgrid">${modes.map((name, i) => act('skin' + i, `${thumb(i, 110)}<b>${name}</b><small>${['推移重锤', '转动旋钮', '按键调速', '旋钮与推子', '转动指针', '拖动领结'][i]}</small>${i === api.settings().skin ? '<span class="pick">' + I('tick', 16) + '</span>' : ''}`, 'slab stack ' + (i === api.settings().skin ? 'selected' : ''))).join('')}</div>`,
    )
  }
  function speed() {
    return sheet(
      '输入速度',
      `<form id="tempoInput"><div class="mid direct"><input aria-label="每分钟拍数" name="bpm" min="40" max="208" step="1" type="number" inputmode="numeric" value="${api.settings().bpm}" required> BPM</div><p class="mid muted">可用范围 40 至 208</p><button type="submit" class="pri pill wide">确定</button></form>`,
    )
  }
  function redraw(keep = true) {
    let pos = {},
      focus = document.activeElement?.dataset.act,
      y = dialog.scrollTop
    if (keep) for (let row of root.querySelectorAll('.swipe')) pos[row.dataset.lane] = row.scrollLeft
    if (panel === 'rack') {
      const view = { ...draft, playing: false, live: false }
      root.innerHTML = `<div class="settings">${topRead(view)}${rack(view)}</div>`
      positionRails(pos)
      for (let el of root.querySelectorAll('.swipe')) {
        const name = el.dataset.lane
        const update = () => {
          for (let d of ['prev', 'next']) {
            q(`[data-act="${name + d}"]`).disabled =
              d === 'prev' ? el.scrollLeft < 1 : el.scrollLeft >= el.scrollWidth - el.clientWidth - 1
          }
        }
        el.addEventListener('scroll', update)
        update()
        for (let b of el.children) b.setAttribute('aria-pressed', b.classList.contains('hit'))
      }
      for (let b of root.querySelectorAll('.pad.inactive')) b.disabled = true
      if (api.running()) q('.audition').hidden = true
    } else if (panel === 'journal') {
      refreshJournal = TempoJournal.mount(root, {
        read: api.read,
        close,
        tab: 0,
        load: (s) => restore(s),
        remove: (id) => api.commit({ records: api.read().records.filter((r) => r.id !== id) }),
        clear: () => api.commit({ records: [] }),
        enable: api.enable,
      })
    } else root.innerHTML = { practice, presets, controls, choose, speed }[panel]()
    if(panel==='choose') TempoUI.hydrate(root)
    if (keep && focus) q(`[data-act="${focus}"]`)?.focus({ preventScroll: true })
    dialog.scrollTop = keep ? y : 0
  }
  function open(which) {
    if (!which) return
    if (!api.idle() && !api.running()) {
      api.stop()
    }
    panel = which
    draft = clone(api.settings())
    meterDraft = {}
    editing = draft.bpm
    dialog.className = which
    dialog.setAttribute(
      'aria-label',
      {
        choose: '选择节拍器',
        rack: '节拍设置',
        controls: '外接控制',
        speed: '输入速度',
        practice: '节奏训练',
        presets: '练习预设',
        journal: '练习手记',
      }[which],
    )
    root.replaceChildren()
    if (!dialog.open) dialog.showModal()
    redraw(false)
    dialog.scrollTop = 0
    if (which === 'rack') {
      // Announce the sheet without drawing a focus ring over the localized Cancel label.
      // The first Tab from the title still reaches Cancel.
      const title = q('.param .head h2')
      title.tabIndex = -1
      title.focus({ preventScroll: true })
    } else if (which !== 'journal') q('[data-act=cancel]')?.focus({ preventScroll: true })
    if (which === 'speed') {
      q('input').focus()
      q('input').select()
    }
  }
  function confirmAction(title, text, label, action) {
    if (!dialog.open) dialog.showModal()
    panel = 'confirm'
    dialog.setAttribute('aria-label', title)
    dialog.className = panel
    dialog.scrollTop = 0
    root.innerHTML = sheet(
      title,
      `<p class="copy">${esc(text)}</p>${act('confirm', label, 'wide pill pri')}`,
    )
    q('[data-act=confirm]').onclick = () => {
      close()
      action()
    }
  }
  const stopNow = act('stop', I('stop', 15) + ' 停止练习', 'pill liveStop')
  const stop = document.createElement('div')
  stop.className = 'stopBar'
  stop.innerHTML = stopNow
  dialog.prepend(stop)
  function sync(state) {
    if (!stop.hidden && !api.running() && panel === 'journal') refreshJournal?.()
    stop.hidden = !api.running()
    if (panel !== 'rack') return
    const listen = q('.audition'),
      live = state.phase === 'preview'
    if (listen) listen.hidden = api.running()
    if (listen && listen.dataset.playing !== String(live)) {
      listen.dataset.playing = String(live)
      listen.innerHTML =
        I(live ? 'stop' : 'sound', 17) +
        (live ? '停止试听' : TempoUI.silent(draft) ? '预览拍灯' : '试听一小节')
    }
    root
      .querySelectorAll('.bank .pad')
      .forEach((b, i) => b.classList.toggle('now', live && i === state.beat))
  }
  function stepValue(input, change = 0) {
    const [key, name] = input.dataset.step.split('.')
    if (input.value === '' && change === 0) return
    input.value = Math.max(+input.min, Math.min(+input.max, Math.round(Number(input.value) + change)))
    draft[key][name] = +input.value
  }
  root.addEventListener('change', (e) => {
    if (e.target.dataset.step) stepValue(e.target)
  })
  root.addEventListener('submit', (e) => {
    e.preventDefault()
    if (e.target.id === 'tempoInput') {
      let bpm = +e.target.elements.bpm.value
      if (bpm >= 40 && bpm <= 208) {
        api.modify({ bpm })
        close()
      }
    }
    if (e.target.id === 'savePreset') {
      const name = e.target.elements.name.value.trim()
      if (!name) return notify('请输入预设名称')
      let list = api.read().presets
      if (list.some((p) => p.name === name)) return notify('这个名称已经使用')
      const p = { id: TempoLibrary.nextId('pre'), name, settings: clone(api.settings()) }
      if (api.commit({ presets: [p, ...list] })) {
        redraw()
        notify('已保存预设')
      }
    }
  })
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault()
    close()
  })
  dialog.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]')
    if (e.target === dialog && !root.contains(e.target)) {
      const r = dialog.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
      return
    }
    if (!b || (performance.now() < ignore && e.detail)) return
    let a = b.dataset.act,
      k = a.replace(/\d+$/, ''),
      i = Number(a.slice(k.length))
    let arrow = a.match(/^(meter|div|voice)(prev|next)$/)
    if (arrow) {
      const lane = q(`[data-lane="${arrow[1]}"]`)
      const step = lane.children[1].offsetLeft - lane.children[0].offsetLeft
      lane.scrollBy({
        left:
          (arrow[2] === 'next' ? 1 : -1) * Math.max(1, Math.floor((lane.clientWidth - 40) / step)) * step,
        behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
      })
      return
    }
    if (a === 'stop') {
      api.stop()
      return
    }
    if (a === 'cancel') {
      close()
      return
    }
    if (a === 'confirm' || !draft) return
    if (a === 'audition') {
      if (api.idle()) api.start(draft)
      else if (!api.running()) api.stop()
      return
    }
    if (!api.idle() && !api.running()) api.stop()
    if (a === 'apply') {
      if (panel === 'practice') {
        const incomplete =
          root.querySelector('input:invalid') ||
          Array.from(root.querySelectorAll('input')).find((input) => !input.value)
        if (incomplete) {
          incomplete.focus()
          return notify('请填写有效的训练数值')
        }
      }
      if (
        panel === 'practice' &&
        draft.ramp.every &&
        draft.ramp.target <= api.settings().bpm &&
        (!api.settings().ramp.every || draft.ramp.target !== api.settings().ramp.target)
      )
        return notify('目标速度需高于当前速度')
      if (panel === 'rack' && draft.bpm === editing) draft.bpm = api.settings().bpm
      const changes = panel === 'practice' ? { ramp: draft.ramp, gap: draft.gap } : draft
      close()
      api.modify(changes, 'update')
      if (api.running()) notify('将在下一小节生效')
      return
    }
    if (k === 'skin') {
      api.modify({ skin: i }, 'skin')
      close()
      return
    }
    if (k === 'load') {
      restore(api.read().presets[i].settings)
      return
    }
    if (k === 'delete') {
      const list = api.read().presets,
        p = list[i]
      confirmAction('删除预设？', p.name, '确认删除', () => {
        api.commit({ presets: list.filter((x) => x.id !== p.id) })
        open('presets')
      })
      return
    }
    if (a === 'midi') {
      api.midi(!api.read().midi)
      return
    }
    if (a === 'add' || a === 'subtract') {
      stepValue(b.parentElement.querySelector('input'), a === 'add' ? 1 : -1)
      return
    }
    if (a === 'ramp') {
      draft.ramp.every = draft.ramp.every ? 0 : 4
      if (draft.ramp.target <= draft.bpm) draft.ramp.target = Math.min(208, draft.bpm + 20)
    }
    if (a === 'gap') draft.gap.off = draft.gap.off ? 0 : 2
    if (a === 'inc' || a === 'dec')
      draft.bpm = Math.min(208, Math.max(40, draft.bpm + (a === 'inc' ? 1 : -1)))
    if (a === 'restore') {
      draft.volume = draft.volume || 0.7
      draft.gains = [1, 1, 1]
      if (TempoUI.silent(draft)) draft.beat = M.defaultBeat(draft.m, draft.pattern)
    }
    if (k === 'meter' && i !== draft.m) {
      meterDraft[draft.m] = clone(draft)
      const copy = meterDraft[i]
      draft = {
        ...draft,
        m: i,
        beat: copy?.beat || M.defaultBeat(i),
        pattern: copy?.pattern || M.group(i),
        d: copy?.d ?? (M.isCompound(draft.m) === M.isCompound(i) ? draft.d : M.isCompound(i) ? 1 : 0),
      }
    }
    if (k === 'pattern') {
      draft.pattern = M.groups[draft.m][i]
      draft.beat = M.defaultBeat(draft.m, draft.pattern)
    }
    if (k === 'div') draft.d = i
    if (k === 'voice') draft.v = i
    if (k === 'beat') draft.beat[i] = { ac: '', '': 'no', no: 'ac' }[draft.beat[i]]
    redraw()
    if (['div', 'voice', 'meter'].includes(k))
      q(`[data-act="${a}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
  root.addEventListener('keydown', (e) => {
    let b = e.target.closest('.swipe button')
    if (!b || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    let v = e.key === 'ArrowLeft' ? b.previousElementSibling : b.nextElementSibling
    v?.focus()
    v?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
  root.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.swipe')
    if (e.pointerType !== 'mouse' || !row || e.button !== 0) return
    drag = { row, x: e.clientX, start: row.scrollLeft, id: e.pointerId, moved: false }
  })
  root.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    let dx = e.clientX - drag.x
    if (!drag.moved && Math.abs(dx) > 5) {
      drag.moved = true
      drag.row.setPointerCapture(e.pointerId)
      drag.row.style.scrollSnapType = 'none'
    }
    if (drag.moved) drag.row.scrollLeft = drag.start - dx
  })
  function end() {
    if (drag?.moved) {
      drag.row.style.scrollSnapType = ''
      ignore = performance.now() + 130
    }
    drag = null
  }
  root.addEventListener('pointerup', end)
  root.addEventListener('pointercancel', end)
  return {
    open,
    close,
    sync,
    confirmAction,
    isOpen: () => dialog.open,
    midi: (t) => {
      midiText = t
      if (panel === 'controls') redraw()
    },
  }
}

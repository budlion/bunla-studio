// Set runs from a local folder or from the Studio web host.
;(() => {
  'use strict'
  const $ = (s) => document.querySelector(s),
    all = (s) => Array.from(document.querySelectorAll(s))
  const path = {
    keys: 'M3 5h18v14H3zM7 5v8m5-8v8m5-8v8M9 13v6m6-6v6',
    guitar: 'M16 6l2-3 3 3-3 2-6 7c1 6-5 8-9 4-3-4-1-8 3-8 1-4 4-4 5-1zm-8 8 2 2',
    drum: 'M3 11a9 3 0 1 0 18 0 9 3 0 1 0-18 0v7c2 4 16 4 18 0v-7M5 3l9 8m0-4 6-5M7 14v6m10-6v6',
    metro: 'M3 20h18M5 17 9 4h5l5 13M9 17 20 5M5 17h14',
    down: 'm6 9 6 6 6-6',
    right: 'm9 6 6 6-6 6',
    offline: 'm3 3 18 18M6 17a4 4 0 0 1 0-8m3-3a6 6 0 0 1 10 4 4 4 0 0 1 2 6M6 17h8',
    note: 'M13 4H6a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h1l-1 3 6-3h6a3 3 0 0 0 3-3v-5M10 14l1-4 8-8 3 3-8 8z',
    play: 'M6 4Q6 2 8 3L21 11Q22 12 21 13L8 21Q6 22 6 20Z',
    pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
    back: 'M5 5v14m14-14L8 12l11 7z',
    pin: 'M5 21V3l14 4-14 5',
    loop: 'm15 2 3 3-3 3M4 12V9q0-4 4-4h10M9 22l-3-3 3-3m11-4v3q0 4-4 4H6',
    close: 'M6 6l12 12M18 6 6 18',
    tray: 'M3 14h5l2 3h4l2-3h5M3 14l3-10h12l3 10v6H3z',
  }
  function icon(n) {
    return (
      '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="' +
      (['play', 'pause'].includes(n) ? 'currentColor' : 'none') +
      '"><path d="' +
      path[n] +
      '"/></svg>'
    )
  }
  all('[data-icon]').forEach((e) => (e.innerHTML = icon(e.dataset.icon)))
  all('[data-logo]').forEach((e) => {
    const id = e.dataset.logo
    const mark =
      '<path d="m9 18 15-7 15 7-15 7Z" fill="#e9d9ff"/><path d="m10 25 14 7 14-7" stroke="#a3ffe2"/><path d="m10 32 14 7 14-7" stroke="#61d8c5"/>'
    e.outerHTML =
      '<svg viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="' +
      id +
      'G" x2=".22" y2="1"><stop stop-color="#9274d0"/><stop offset="1" stop-color="#3b306d"/></linearGradient></defs><rect x="1" y="1" width="46" height="46" rx="14" fill="url(#' +
      id +
      'G)" stroke="#bca4ff" stroke-opacity=".54"/><g stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
      mark +
      '</g></svg>'
  })
  function random(seed) {
    return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  }
  function harbor() {
    const rnd = random(775)
    let art =
      '<svg viewBox="0 0 1104 238" preserveAspectRatio="xMaxYMid slice"><defs><linearGradient id="dawn" x2="0" y2="1"><stop stop-color="#65549e"/><stop offset=".47" stop-color="#d89eca"/><stop offset=".66" stop-color="#ffc9ab"/><stop offset=".67" stop-color="#bb8fb7"/><stop offset="1" stop-color="#423967"/></linearGradient><radialGradient id="haze"><stop stop-color="#ffdcae"/><stop offset="1" stop-color="#ffc59e" stop-opacity="0"/></radialGradient></defs><rect width="1104" height="238" fill="url(#dawn)"/><circle cx="900" cy="96" r="142" fill="url(#haze)"/><circle cx="900" cy="96" r="34" fill="#fff0cd"/>'
    for (let i = 0; i < 66; i++)
      art +=
        '<circle cx="' +
        rnd() * 1104 +
        '" cy="' +
        rnd() * 72 +
        '" r="' +
        rnd() +
        '" fill="#fff" opacity=".68"/>'
    for (let j = 0; j < 4; j++) {
      let points = '0,160 '
      for (let x = 0; x <= 1108; x += 4) {
        const y =
          113 +
          j * 14 +
          13 * Math.cos(x * 0.015 + j * 0.9) +
          10 * Math.sin(x * 0.022 + j * 2) -
          Math.max(0, Math.abs(x - 900) - 56) * 0.22 +
          Math.sin(x * 0.1) * 2 +
          rnd() * 3
        points += x + ',' + Math.round(Math.min(160, y)) + ' '
      }
      art +=
        '<polygon points="' +
        points +
        '1108,160" fill="' +
        ['#9475a8', '#76639d', '#51477f', '#393762'][j] +
        '"/>'
    }
    for (let i = 0; i < 240; i++) {
      const x = rnd() * 1104,
        y = 159 + rnd() * 79
      art +=
        '<path d="M' + x + ' ' + y + 'h' + rnd() * 54 + '" stroke="#c9bde9" opacity=".23" stroke-width=".8"/>'
    }
    for (let i = 0; i < 95; i++) {
      const y = rnd() * 78
      art +=
        '<path d="M' +
        (898 + (rnd() - 0.5) * (y + 25)) +
        ' ' +
        (y + 160) +
        'h' +
        rnd() * 21 +
        '" stroke="#ffe5bc" opacity="' +
        (0.63 - y * 0.007) +
        '"/>'
    }
    art +=
      '<path d="M943 177h38l-6 4h-24zM963 173v-47l-16 47zM966 173v-34l13 34z" fill="#312f56"/><path d="M961 184h11m-20 4h17m-6 5h9" stroke="#362856" opacity=".6"/><path d="M822 51q6-2 10 3 4-7 12-6m-45 16q5-2 9 2 3-5 10-5" stroke="#49426f" stroke-width="1.6" fill="none"/>'
    $('#sea').innerHTML = art + '</svg>'
  }
  harbor()

  const demo = {
    title: '雾港来信',
    revision: 4,
    change: '新增 4 小节间奏',
    bpm: 92,
    bars: 28,
    timed: true,
    sections: [
      { name: '主歌', bar: 1 },
      { name: '预副歌', bar: 9 },
      { name: '间奏', bar: 17 },
      { name: '副歌', bar: 21 },
    ],
    roles: [
      {
        name: '吉他',
        position: 21,
        old: 17,
        action: '副歌 · 强拍进入',
        prompt: '间奏休息 4 小节，等鼓手过门后进。',
      },
      {
        name: '键盘',
        position: 17,
        old: 17,
        action: '间奏 · 开始独奏',
        prompt: '独奏 4 小节，副歌第 21 小节退回伴奏。',
      },
      {
        name: '鼓手',
        position: 20,
        old: 16,
        action: '间奏 · 一小节过门',
        prompt: '先留空 3 小节，再用过门带大家进副歌。',
      },
    ],
  }
  const dialog = $('#sheet')
  const reduced = matchMedia('(prefers-reduced-motion:reduce)')
  const setText = (selector, text) => {
    $(selector).textContent = text
  }
  const element = (tag, text = '') => {
    const node = document.createElement(tag)
    node.textContent = text
    return node
  }
  const inRange = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
  const integer = (n, min, max) => Number.isInteger(n) && inRange(n, min, max)
  const validText = (s, length, optional = false) =>
    typeof s === 'string' &&
    s.length <= length &&
    (optional || !!s.trim()) &&
    !/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/u.test(s)
  function clock(n) {
    const ms = Math.round(n * 1000)
    const seconds = String(Math.floor(ms / 1000) % 60).padStart(2, '0')
    const fraction = String(ms % 1000)
      .padStart(3, '0')
      .replace(/0+$/, '')
    return Math.floor(ms / 60000) + ':' + seconds + (fraction ? '.' + fraction : '')
  }
  const label = (timed, n) => (timed ? '第 ' + n + ' 小节' : clock(n))
  const at = (sheet) => (sheet.timed ? ((sheet.role.position - 1) * 240) / sheet.bpm : sheet.role.position)
  const MAX_MIX = 32 * 1024 * 1024
  const supportedAudio = (channels, rate, size) =>
    integer(channels, 1, 2) &&
    integer(rate, 8000, 96000) &&
    size > 0 &&
    size <= MAX_MIX &&
    size % (channels * 2) === 0
  const duration = (mix) => mix.samples.byteLength / (2 * mix.channels * mix.rate)

  // Only PCM reaches the handout. Drop filenames, tags, artwork and any ancillary WAV chunks.
  async function readWav(file) {
    const fail = () => {
      throw new Error('请选择单声道或双声道的 16 位 PCM WAV（8–96 kHz）。')
    }
    if (!file || file.size < 44) fail()
    if (file.size > MAX_MIX) throw new Error('参考混音超过 32 MiB。请缩小文件或取消附带混音。')
    const bytes = new DataView(await file.arrayBuffer())
    const u16 = (i) => bytes.getUint16(i, true)
    const u32 = (i) => bytes.getUint32(i, true)
    const tag = (i) => String.fromCharCode(...new Uint8Array(bytes.buffer, i, 4))
    if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || u32(4) + 8 !== file.size) fail()
    let channels, rate
    for (let i = 12, count = 0; i + 8 <= file.size && count < 1024; count++) {
      const id = tag(i),
        size = u32(i + 4),
        start = i + 8
      if (start + size > file.size) fail()
      if (id === 'fmt ') {
        if (size < 16 || u16(start) !== 1 || u16(start + 14) !== 16) fail()
        channels = u16(start + 2)
        rate = u32(start + 4)
        if (u16(start + 12) !== channels * 2 || u32(start + 8) !== rate * channels * 2) fail()
      }
      if (id === 'data') {
        if (!supportedAudio(channels, rate, size)) fail()
        return { channels, rate, samples: new Uint8Array(bytes.buffer, start, size) }
      }
      i = start + size + (size % 2)
    }
    fail()
  }
  function encodeMix({ rate, channels, samples }) {
    const chunks = []
    for (let i = 0; i < samples.length; i += 24576)
      chunks.push(btoa(String.fromCharCode(...samples.subarray(i, i + 24576))))
    return { channels, rate, pcm: chunks.join('') }
  }
  function decodeMix({ rate, channels, pcm }) {
    if (typeof pcm !== 'string' || pcm.length % 4 || pcm.length > Math.ceil(MAX_MIX / 3) * 4)
      throw new Error()
    const size = (pcm.length / 4) * 3 - (pcm.endsWith('==') ? 2 : pcm.endsWith('=') ? 1 : 0)
    if (!supportedAudio(channels, rate, size)) throw new Error()
    const samples = new Uint8Array(size)
    let k = 0
    for (let i = 0; i < pcm.length; i += 32768) {
      const chunk = atob(pcm.slice(i, i + 32768))
      for (let j = 0; j < chunk.length; j++) samples[k++] = chunk.charCodeAt(j)
    }
    if (k !== size) throw new Error()
    return { channels, rate, samples }
  }

  // Project the same narrow schema on import and export. Neither operation accepts a project.
  function checkedSheet({ title, revision, change, timed, bpm, bars, sections, role }) {
    if (!validText(title, 128) || !integer(revision, 1, 9999) || !validText(change, 256, true))
      throw new Error('请检查曲名、版号和变化说明。')
    if (
      typeof timed !== 'boolean' ||
      (timed ? !inRange(bpm, 40, 220) || !integer(bars, 1, 999) : bpm !== null || bars !== null)
    )
      throw new Error('请检查速度和小节数。')
    if (!Array.isArray(sections) || sections.length > (timed ? 64 : 0))
      throw new Error('请检查段落表，最多支持 64 个段落。')
    const map = sections.map(({ bar, name }, i) => {
      if (!validText(name, 1024) || !integer(bar, 1, bars) || (i && bar <= sections[i - 1].bar))
        throw new Error('段落按起始小节递增排列，每行写小节和段落名，如「1 主歌」。')
      return { bar, name }
    })
    const { name, position, old, action, prompt } = role
    const validPosition = (n, max) =>
      timed ? integer(n, 1, max) : inRange(n, 0, 86400) && Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6
    if (
      !validText(name, 128) ||
      !validText(action, 128) ||
      !validText(prompt, 512, true) ||
      !validPosition(position, bars) ||
      (old !== null && !validPosition(old, 999))
    )
      throw new Error('请检查所选乐手的声部、提示和进场位置。')
    return {
      format: 'bunla-set',
      version: 1,
      title,
      revision,
      change,
      timed,
      bpm,
      bars,
      sections: map,
      role: { name, position, old, action, prompt },
    }
  }
  async function openFile(file) {
    if (file.size > 44 * 1024 * 1024) throw new Error()
    const data = JSON.parse(await file.text())
    if (
      data.format !== 'bunla-set' ||
      data.version !== 1 ||
      typeof data.savedAt !== 'string' ||
      new Date(data.savedAt).toISOString() !== data.savedAt
    )
      throw new Error()
    const sheet = checkedSheet(data)
    sheet.savedAt = data.savedAt
    if ('mix' in data) {
      sheet.mix = decodeMix(data.mix)
      if (duration(sheet.mix) <= at(sheet)) throw new Error()
    }
    return sheet
  }

  let view = demo,
    role = 0,
    notes = [],
    audioBuffer
  const part = () => (view.roles ? view.roles[role] : view.role)
  const barLabel = (n) => (n <= 0 ? '预备 ' + (1 - n) : n > view.bars ? '尾拍' : String(n))
  const preroll = () => (view.timed ? 480 / view.bpm : Math.min(5, part().position))
  const windowLength = () => (view.timed ? 960 / view.bpm : preroll() + 5)
  const songTime = () => (view.timed ? ((part().position - 1) * 240) / view.bpm : part().position) - preroll()
  function panel(id, title) {
    halt()
    setText('#title', title)
    all('#detail > *').forEach((node) => (node.hidden = node.id !== id))
    dialog.classList.toggle('wide', id === 'prep' || id === 'preview')
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    $('#close').focus({ preventScroll: true })
  }
  $('#close').onclick = () => dialog.close()
  function roleButtons(id, roles, index, onSelect) {
    $(id).replaceChildren(
      ...roles.map(({ name }, i) => {
        const button = element('button')
        button.type = 'button'
        button.dataset.role = i
        button.title = name
        button.setAttribute('aria-pressed', i === index)
        if (id === '#roles') button.innerHTML = icon(view === demo ? ['guitar', 'keys', 'drum'][i] : 'note')
        button.append(element('span', name || '声部 ' + (i + 1)))
        button.onclick = () => onSelect(i)
        return button
      }),
    )
  }
  // The user picks a separate original. Never follow URLs or PDF bytes from a handout.
  let scoreRequest = 0
  function detachScore() {
    scoreRequest++
    const link = $('#readScore')
    if (link.hasAttribute('href')) URL.revokeObjectURL(link.href)
    link.removeAttribute('href')
    link.hidden = true
    setText('#scoreStatus', '')
  }
  $('#chooseScore').onclick = () => $('#scoreFile').click()
  $('#scoreFile').onchange = async (event) => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    const ticket = ++scoreRequest
    try {
      if (file.size > 32 * 1024 * 1024 || (await file.slice(0, 5).text()) !== '%PDF-') throw new Error()
      if (scoreRequest !== ticket) return
      detachScore()
      const link = $('#readScore')
      link.href = URL.createObjectURL(file.slice(0, file.size, 'application/pdf'))
      link.hidden = false
      setText('#scoreStatus', file.name)
    } catch {
      if (ticket === scoreRequest) setText('#scoreStatus', '未替换原谱。请选择 32 MiB 以内的 PDF。')
    }
  }
  function draw(sheet, index = 0) {
    halt()
    audioBuffer = null
    if (view !== sheet) {
      detachScore()
      notes = []
      loop = false
      $('#loop').setAttribute('aria-pressed', 'false')
    }
    view = sheet
    $('#setClick').hidden = !view.timed
    role = index
    offset = 0
    const r = part()
    const sample = view === demo
    const saved = sample
      ? '示例保存时间　周五 19:40'
      : view.savedAt
        ? '保存于 ' + new Date(view.savedAt).toLocaleString('zh-CN')
        : '乐手预览 · 尚未保存'
    const revision = '第 ' + view.revision + ' 版'
    setText('#status', '')
    setText(
      '.song .label',
      sample
        ? '周六合排　 /　曲目 02　·　示例'
        : view.savedAt
          ? '只读排练单　 /　' + r.name
          : '乐手预览　 /　' + r.name,
    )
    setText('h1', view.title)
    setText(
      '#tempo',
      (view.timed ? view.bpm + ' BPM　·　4/4 拍' : '按时间练习　·　无拍点') +
        (view.mix ? '　·　参考混音' : view.timed ? '' : '　·　静音计时'),
    )
    setText('#version span', '离线 · ' + revision)
    setText('#savedAt', saved)
    setText('#fullMap', view.sections.map((s) => s.bar + ' ' + s.name).join('　'))
    $('#fullMap').hidden = !view.sections.length
    setText('#organize', view.savedAt ? (drafts ? '返回独立草稿' : '准备新排练单') : '准备排练单')
    setText('#localState', saved + '　·　离线，无法核实是否有更新')
    setText('#change b', view.change || '查看版号')
    setText(
      '#change span',
      sample
        ? '副歌 17 → 21'
        : r.old === null
          ? ''
          : label(view.timed, r.old) + ' → ' + label(view.timed, r.position),
    )
    roleButtons('#roles', view.roles || [r], role, (i) => {
      if (i === role) return
      draw(view, i)
      all('#roles button')[i].focus()
    })
    setText('#bar', view.timed ? r.position : clock(r.position))
    $('.entry').classList.toggle('elapsed', !view.timed)
    $('#units').innerHTML = view.timed ? '小节<span class="long"> · 第 1 拍</span>' : '进场时间'
    setText('#cue h2', r.action)
    setText('#cue p', r.prompt)
    $('#map').replaceChildren(
      ...view.sections.map(({ name, bar }, i) => {
        const end = (view.sections[i + 1]?.bar ?? view.bars + 1) - 1
        const hit = r.position >= bar && r.position <= end
        const segment = element('div')
        segment.title = name
        segment.className = hit ? 'hit' : sample && i === 2 ? 'change' : ''
        segment.append(
          element('span', name + (hit ? ' ◉' : '')),
          element('small', String(bar).padStart(2, '0') + '–' + String(end).padStart(2, '0')),
        )
        return segment
      }),
    )
    $('#map').hidden = !view.sections.length
    const active = $('#map .hit')
    $('#map').scrollLeft = active
      ? active.offsetLeft - $('#map').offsetLeft - ($('#map').clientWidth - active.clientWidth) / 2
      : 0
    const grid = $('#beats')
    grid.classList.toggle('elapsed', !view.timed)
    grid.replaceChildren()
    if (view.timed) {
      for (let i = -2; i < 2; i++) {
        const measure = element('div')
        measure.className = 'measure' + (i === 0 ? ' target' : '')
        measure.append(element('strong', barLabel(r.position + i)))
        if (!i) measure.append(element('b', '进场'))
        const pulses = element('div')
        pulses.className = 'pulses'
        pulses.setAttribute('aria-hidden', 'true')
        pulses.innerHTML = '<i></i><i></i><i></i><i></i>'
        measure.append(pulses)
        grid.append(measure)
      }
    } else {
      const entry = element('b', '进场 ' + clock(r.position))
      entry.style.left = (100 * preroll()) / windowLength() + '%'
      grid.append(element('small', clock(songTime())), entry, element('small', clock(r.position + 5)))
    }
    const cursor = element('div')
    cursor.id = 'cursor'
    grid.append(cursor)
    $('#loop').title = view.timed ? '循环这四小节' : '循环这段时间'
    $('#loop').setAttribute('aria-label', $('#loop').title)
    updateButton()
    cueTime()
  }
  $('#version').onclick = $('#change').onclick = () => {
    const r = part()
    panel(
      'history',
      '第 ' + view.revision + ' 版 · ' + (view === demo ? '示例' : view.savedAt ? '本机副本' : '乐手预览'),
    )
    setText('#compareRole', r.name + ' · 进场位置')
    setText(
      '#previous',
      r.old === null ? '' : (view === demo ? '第 3 版' : '旧版') + '　' + label(view.timed, r.old) + '　→　',
    )
    setText('#current', '第 ' + view.revision + ' 版　' + label(view.timed, r.position))
    setText(
      '#changeText',
      view === demo && role === 1 ? '小节没变。这里现在是独奏，副歌伴奏推迟到第 21 小节。' : view.change,
    )
    $('#history small').hidden = r.old === null
  }
  all('[data-note]').forEach(
    (button) =>
      (button.onclick = () => {
        panel('feedback', '排练反馈')
        setText('#replyHint', '')
        setText(
          '#noteTag',
          [
            view.title,
            '第 ' + view.revision + ' 版',
            part().name,
            label(view.timed, part().position) + (view.timed ? ' · 第 1 拍' : ''),
          ].join(' · '),
        )
        $('#memo').value = notes[role] || ''
        $('#memo').focus()
      }),
  )
  $('#memo').oninput = (e) => (notes[role] = e.target.value)
  // Replies travel independently of the audio, cue sheet and other players.
  const collected = new Map()
  const groupID = s => JSON.stringify([s.title, s.revision, s.timed, s.bpm, s.bars, s.change, s.sections])
  const currentCue = () => checkedSheet({ ...view, role: part() })
  const cueID = async s => {
    const data = new TextEncoder().encode(JSON.stringify(checkedSheet(s)))
    const bytes = await crypto.subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('')
  }
  function exportData(name, value) {
    const link = element('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(value)], { type: 'application/json' }))
    link.download = name
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
  $('#saveReply').onclick = async () => {
    try {
      const s = currentCue()
      const data = SetFeedback.create(s, $('#replyAuthor').value, $('#memo').value)
      data.cue = await cueID(s)
      exportData('Set-v' + s.revision + '.bunlareply', data)
      setText('#replyHint', '请将反馈文件交给编曲者。仅包含署名、留言和定位信息。')
    } catch (e) {
      setText('#replyHint', e.message || '无法生成文件。可改用文字反馈。')
    }
  }
  const replies = () => collected.get(groupID(view)) || []
  function renderInbox() {
    const rows = replies()
    setText('#replyContext', [view.title, '第 ' + view.revision + ' 版', part().name, rows.length + ' 条'].join(' · '))
    $('#saveReplies').disabled = !rows.length
    $('#replyItems').replaceChildren(...rows.map(r => {
      const node = element('div')
      node.className = 'strip'
      node.append(element('b', r.author + ' · ' + r.role + ' · ' + label(r.timed, r.position)), element('p', r.text))
      return node
    }))
  }
  $('#inbox').onclick = () => {
    panel('responses', '收集反馈')
    setText('#replyMessage', '反馈仅在本页保留。离开前可保存汇总。')
    renderInbox()
  }
  $('#readReplies').onclick = () => $('#responseFiles').click()
  $('#saveReplies').onclick = () => exportData('Set-notes-v' + view.revision + '.json', {
    format:'bunla-set-report/1', replies:replies(),
  })
  $('#responseFiles').onchange = async e => {
    const files = Array.from(e.target.files)
    e.target.value = ''
    if (!files.length) return
    const source = view, player = part()
    $('#readReplies').disabled = true
    try {
      if (files.length > 100 || files.some(f => f.size > 8192)) throw Error('一次最多 100 份，每份 8 KB。')
      const items = await Promise.all(files.map(async f => JSON.parse(await f.text())))
      const cues = await Promise.all((source.roles || [player]).map(async r => {
        const s = checkedSheet({...source, role:r})
        return [await cueID(s), s]
      }))
      if (source !== view || player !== part() || !dialog.open || $('#responses').hidden) return
      const start = replies().length
      let next = replies()
      for (const item of items) {
        const match = cues.find(([id]) => id === item?.cue)
        if (!match) throw Error('请打开对应版本、声部和进场位置的排练单。')
        next = SetFeedback.combine(match[1], next, [item])
      }
      collected.set(groupID(view), next)
      renderInbox()
      setText('#replyMessage', '新增 ' + (next.length - start) + ' 条，跳过重复 ' + (items.length + start - next.length) + ' 条。')
    } catch (err) {
      setText('#replyMessage', '未导入任何反馈。' + (err instanceof SyntaxError ? '文件格式无效。' : err.message))
    } finally {
      $('#readReplies').disabled = false
    }
  }

  $('#makeNote').onclick = () => {
    panel('reply', '反馈文字')
    $('#feedbackText').value = $('#noteTag').textContent + '\n' + $('#memo').value
    setText('#copyState', '可手动复制后交给编曲者。没有自动发送。')
    $('#feedbackText').focus()
    $('#feedbackText').select()
  }
  $('#copyNote').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('#feedbackText').value)
      setText('#copyState', '已复制。没有自动发送。')
    } catch {
      $('#feedbackText').focus()
      $('#feedbackText').select()
      setText('#copyState', '无法访问剪贴板，请手动复制选中文字。')
    }
  }

  // Use the same audio clock for the cursor and the loop. A single bounded buffer
  // contains just the practice window, including silence before the song starts.
  let context,
    running = null,
    offset = 0,
    loop = false,
    clickSettings,
    litBeat = -1
  const clickPanel = globalThis.BunlaClick.mount($('#setClick'), {
    language: () => 'zh',
    onChange(settings) {
      clickSettings = settings
      // Keep the playing loop intact. Rebuild only on the next transport start.
      audioBuffer = null
      $('#setClickHint').hidden = !running?.source
    },
  })
  function practiceBuffer() {
    const { channels = 1, rate = context.sampleRate, samples } = view.mix || {}
    const length = Math.round(windowLength() * rate)
    const buffer = context.createBuffer(channels, length, rate)
    const start = Math.round(songTime() * rate)
    let peak = 0
    for (let c = 0; c < channels; c++) {
      const out = buffer.getChannelData(c)
      if (samples) {
        const pcm = new DataView(samples.buffer, samples.byteOffset, samples.byteLength)
        const end = Math.min(length, pcm.byteLength / 2 / channels - start)
        for (let i = Math.max(0, -start); i < end; i++) {
          out[i] = pcm.getInt16(((start + i) * channels + c) * 2, true) / 40960
          peak = Math.max(peak, Math.abs(out[i]))
        }
      }
    }
    if (view.timed) {
      // Reserve headroom for Tempo's two partials and the entrance boost. Do not change the reference mix.
      const gain = Math.min(1, (1 - peak) / (0.42 * 1.32 * 1.5))
      for (let c = 0; c < channels; c++) {
        const out = buffer.getChannelData(c)
        // Two bars before and two from the entrance. Respect a muted downbeat.
        for (let j = 0; j < 16; j++) {
          const frame = Math.round((j * length) / 16)
          globalThis.BunlaClick.writeBeat(out, rate, frame, length / 16, j % 4, clickSettings, j === 8 ? gain * 1.5 : gain)
        }
      }
    }
    return buffer
  }
  function updateButton() {
    const button = $('#go')
    button.innerHTML = icon(running ? 'pause' : 'play')
    button.title = running ? '暂停' : view.mix ? '播放参考混音' : view.timed ? '开始节拍练习' : '开始静音计时'
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-pressed', !!running)
  }
  function cueTime() {
    const timed = view.timed,
      step = (offset / windowLength()) * 16
    const beat = Math.min(15, Math.floor(step))
    const lamp = timed && running?.source ? beat % 4 : -1
    if (lamp !== litBeat) {
      litBeat = lamp
      clickPanel.setBeat(litBeat)
    }
    const bar = part().position - 2 + Math.floor(beat / 4)
    const current = timed
      ? (bar > 0 && bar <= view.bars ? label(true, bar) : barLabel(bar)) + ' · ' + ((beat % 4) + 1) + ' 拍'
      : clock(Math.floor((songTime() + offset) * 10) / 10)
    const remaining = preroll() - offset
    let hint = timed ? '提前两小节起练' : '按时间练习'
    if (running) {
      if (running.pending) hint = '正在准备声音…'
      else if (remaining > 0)
        hint = '还有 ' + (timed ? 8 - beat + ' 拍' : Math.ceil(remaining) + ' 秒') + '进场'
      else if (remaining > -(timed ? 60 / view.bpm : 1)) hint = '现在进场'
      else
        hint =
          view.mix && songTime() + offset < duration(view.mix) ? '参考混音' : timed ? '节拍器' : '静音计时'
    } else if (offset > 0) hint = '从这里继续'
    if ($('#clock').textContent !== current) setText('#clock', current)
    if ($('#sceneLabel').textContent !== hint) setText('#sceneLabel', hint)
    const x = timed
      ? Math.min(15.5, (reduced.matches ? beat : step) + 0.5) / 16
      : (reduced.matches ? Math.floor(offset) : offset) / windowLength()
    $('#beats').style.setProperty('--x', x * 100 + '%')
  }
  function halt(position = offset) {
    if (running) {
      cancelAnimationFrame(running.frame)
      if (!running.pending) running.source?.stop()
      running.source?.disconnect()
      running = null
    }
    offset = position
    $('#setClickHint').hidden = true
    updateButton()
    cueTime()
  }
  async function play() {
    if (running) return halt()
    const run = (running = { pending: true })
    updateButton()
    cueTime()
    setText('#status', '')
    try {
      let now = () => performance.now() / 1000
      if (view.timed || view.mix) {
        if (!context || context.state === 'closed') {
          context = new AudioContext()
          context.onstatechange = () => {
            if (running?.source && context.state !== 'running') halt()
          }
        }
        await context.resume()
        if (run !== running) return
        audioBuffer ??= practiceBuffer()
        run.source = context.createBufferSource()
        run.source.buffer = audioBuffer
        run.source.loop = loop
        run.source.connect(context.destination)
        run.source.start(0, offset)
        now = () => context.currentTime
      }
      const period = run.source?.buffer.duration ?? windowLength()
      let start = now() - offset
      run.pending = false
      function tick() {
        if (run !== running) return
        const elapsed = Math.max(0, now() - start)
        if (elapsed >= period && !loop) return halt(0)
        offset = elapsed % period
        if (elapsed >= period) start += elapsed - offset
        cueTime()
        run.frame = requestAnimationFrame(tick)
      }
      tick()
    } catch {
      if (run !== running) return
      halt()
      setText('#status', '无法播放声音。请检查浏览器的音频设置，再点播放。')
    }
  }
  $('#go').onclick = play
  $('#start').onclick = () => halt(0)
  all('[data-jump]').forEach((button) => (button.onclick = () => halt(preroll())))
  $('#loop').onclick = () => {
    loop = !loop
    $('#loop').setAttribute('aria-pressed', loop)
    if (running?.source) running.source.loop = loop
  }
  document.addEventListener('keydown', (event) => {
    if ($('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return
    if (event.code === 'Space' && event.target === document.body) {
      event.preventDefault()
      play()
    } else if (event.key === 'Escape') halt(0)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) halt()
  })
  window.addEventListener('bunla-suite-pause', () => halt())
  window.addEventListener('pagehide', () => halt())

  // The in-memory leader draft is separate from every read-only recipient copy.
  const prep = $('#prep')
  let drafts,
    selection = 0,
    preview,
    request = 0,
    fromStudio = false
  const isTimed = () => $('#timed').checked
  function fillDraft(source) {
    $('#demoTemplate').hidden = source !== demo
    $('#songTitle').value = source.title
    $('#revision').value = source.revision
    $('#changes').value = source.change
    $('#timed').checked = source.timed
    $('#bars').value = source.bars
    $('#bpm').value = source.bpm
    $('#sections').value = source.sections.map((s) => s.bar + ' ' + s.name).join('\n')
    drafts = source.roles.map((r) => ({
      name: r.name,
      action: r.action,
      prompt: r.prompt,
      bars: source.timed ? [r.position, r.old] : [1, null],
      seconds: source.timed ? [0, null] : [r.position, r.old],
    }))
    selectDraft(0)
  }
  function updatePreview() {
    const pos = $('#partPosition').valueAsNumber
    const timed = isTimed()
    if (!$('#partPosition').validity.valid || !Number.isFinite(pos)) return setText('#cuePreview', '')
    const from = timed
      ? pos > 2
        ? '从第 ' + (pos - 2) + ' 小节练'
        : '提前两小节预备'
      : '从 ' + clock(Math.max(0, pos - 5)) + ' 练'
    setText('#cuePreview', $('#partName').value + ' · ' + label(timed, pos) + '进，' + from + '。')
  }
  function selectDraft(i) {
    request++
    $('#checkPrep').disabled = false
    selection = i
    const r = drafts[i]
    roleButtons('#sendRoles', drafts, i, (n) => {
      selectDraft(n)
      all('#sendRoles button')[n].focus()
    })
    $('#partName').value = r.name
    $('#partAction').value = r.action
    $('#partPrompt').value = r.prompt
    $('#removeRole').disabled = drafts.length <= 1
    $('#addRole').disabled = drafts.length >= 24
    const timed = isTimed()
    $('#gridFields').hidden = !timed
    all('#gridFields input, #gridFields textarea').forEach((node) => (node.disabled = !timed))
    $('#timeHint').hidden = timed
    setText('#shareLabel', timed ? '段落表与本人进场提示' : '进场时间与本人提示')
    setText('#positionLabel', timed ? '进场小节' : '进场秒数')
    setText('#oldLabel', timed ? '旧版进场小节' : '旧版进场秒数')
    const positions = timed ? r.bars : r.seconds
    ;[$('#partPosition'), $('#oldPosition')].forEach((node, index) => {
      node.min = timed ? 1 : 0
      node.max = timed ? 999 : 86400
      node.step = timed ? 1 : 0.001
      node.value = positions[index] ?? ''
    })
    setText('#prepError', '')
    updatePreview()
  }
  $('#timed').onchange = () => selectDraft(selection)
  function blankDraft() {
    fillDraft({
      title: '',
      revision: 1,
      change: '',
      timed: true,
      bars: 16,
      bpm: 120,
      sections: [],
      roles: [{ name: '', position: 1, old: null, action: '进入', prompt: '' }],
    })
  }
  $('#newSet').onclick = () => {
    blankDraft()
    $('#songTitle').focus()
  }
  $('#addRole').onclick = () => {
    $('#demoTemplate').hidden = true
    drafts.push({ name: '新声部', action: '进入', prompt: '', bars: [1, null], seconds: [0, null] })
    selectDraft(drafts.length - 1)
    $('#partName').select()
  }
  $('#removeRole').onclick = () => {
    $('#demoTemplate').hidden = true
    drafts.splice(selection, 1)
    selectDraft(Math.min(selection, drafts.length - 1))
  }
  prep.oninput = () => {
    $('#demoTemplate').hidden = true
    request++
    $('#checkPrep').disabled = false
    const r = drafts[selection]
    r.name = $('#partName').value
    r.prompt = $('#partPrompt').value
    r.action = $('#partAction').value
    setText('#sendRoles [aria-pressed="true"] span', r.name || '声部 ' + (selection + 1))
    updatePreview()
    setText('#prepError', '')
  }
  ;[$('#partPosition'), $('#oldPosition')].forEach((node, index) => {
    node.oninput = () => (drafts[selection][isTimed() ? 'bars' : 'seconds'][index] = node.value)
  })
  $('#mix').onchange = () => {
    $('#mixOptions').hidden = !$('#mix').checked
    $('#mixFile').required = $('#mix').checked
    if (!$('#mix').checked) $('#mixFile').value = ''
  }
  function prepare() {
    request++
    panel('prep', fromStudio ? 'Studio · 准备排练单' : '准备排练单')
    preview = null
    $('#checkPrep').disabled = false
  }
  $('#organize').onclick = () => {
    if (!drafts && view.savedAt) blankDraft()
    if (!drafts) {
      fillDraft(demo)
      selectDraft(role)
    }
    prepare()
  }
  $('#cancelPrep').onclick = () => dialog.close()
  dialog.onclose = () => {
    if (!dialog.open) preview = null
  }
  function projectDraft() {
    const timed = isTimed()
    const sections = timed
      ? $('#sections')
          .value.split('\n')
          .filter((line) => line.trim())
          .map((line) => {
            const [, bar, name] = line.trim().match(/^(\d+)\s+(.+)$/u) || []
            return { bar: Number(bar), name }
          })
      : []
    return checkedSheet({
      title: $('#songTitle').value.trim(),
      revision: $('#revision').valueAsNumber,
      change: $('#changes').value.trim(),
      timed,
      bpm: timed ? $('#bpm').valueAsNumber : null,
      bars: timed ? $('#bars').valueAsNumber : null,
      sections,
      role: {
        name: $('#partName').value.trim(),
        position: $('#partPosition').valueAsNumber,
        old: $('#oldPosition').value ? $('#oldPosition').valueAsNumber : null,
        action: $('#partAction').value.trim(),
        prompt: $('#partPrompt').value.trim(),
      },
    })
  }
  prep.onsubmit = async (event) => {
    event.preventDefault()
    const ticket = ++request
    $('#checkPrep').disabled = true
    try {
      const sheet = projectDraft()
      if ($('#mix').checked) {
        sheet.mix = await readWav($('#mixFile').files[0])
        if (duration(sheet.mix) <= at(sheet))
          throw new Error('混音在进场前已经结束。请调整进场位置、更换混音或取消附带。')
      }
      if (ticket !== request || !dialog.open || prep.hidden) return
      preview = sheet
      panel('preview', '分享前预览')
      const { role: r, timed } = sheet
      setText('#forRole', sheet.title + '　/　第 ' + sheet.revision + ' 版　/　' + r.name)
      setText('#previewCue', label(timed, r.position) + ' · ' + r.action)
      setText('#previewPrompt', r.prompt)
      setText('#previewChange', (r.old === null ? '' : '旧版 ' + label(timed, r.old) + '　') + sheet.change)
      setText(
        '#previewMap',
        timed
          ? [
              sheet.bpm + ' BPM · 4/4 · ' + sheet.bars + ' 小节',
              ...sheet.sections.map((s) => s.bar + ' ' + s.name),
            ].join('　')
          : '按时间定位 · 无拍点',
      )
      setText(
        '#previewAudio',
        sheet.mix
          ? '含完整参考混音 · ' + clock(Math.ceil(duration(sheet.mix))) + ' · ' + sheet.mix.channels + ' 声道'
          : '不含音频',
      )
      setText('#downloadState', '')
    } catch (error) {
      if (ticket === request) setText('#prepError', error.message || '无法读取，请检查排练单内容。')
    } finally {
      if (ticket === request) $('#checkPrep').disabled = false
    }
  }
  $('#backPrep').onclick = prepare
  $('#seePart').onclick = () => {
    draw(preview)
    dialog.close()
    window.scrollTo(0, 0)
  }
  $('#exportSet').onclick = () => {
    try {
      const sheet = checkedSheet(preview)
      sheet.savedAt = new Date().toISOString()
      if (preview.mix) sheet.mix = encodeMix(preview.mix)
      const link = element('a')
      link.href = URL.createObjectURL(new Blob([JSON.stringify(sheet)], { type: 'application/json' }))
      link.download =
        (sheet.title + '-' + sheet.role.name).replace(/[\\/:*?"<>|]/g, '_').slice(0, 64) +
        '-v' +
        sheet.revision +
        '.bunlaset'
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      setText('#downloadState', '已请求下载，请在本机确认文件。没有自动发送。')
    } catch {
      setText('#downloadState', '无法生成文件。草稿仍在，请检查可用空间或移除混音后重试。')
    }
  }
  $('#openSet').onclick = () => {
    halt()
    $('#setFile').click()
  }
  $('#setFile').onchange = async (event) => {
    const file = event.target.files[0]
    if (!file) return
    event.target.value = ''
    halt()
    const ticket = ++request
    setText('#status', '正在读取排练单…')
    try {
      const sheet = await openFile(file)
      if (ticket === request) draw(sheet)
    } catch {
      if (ticket === request)
        setText(
          '#status',
          '无法打开。请选择有效的 .bunlaset 排练单（第 1 版格式，最多 44 MiB）。当前内容已保留。',
        )
    }
  }

  draw(demo)
  if (location.hash === '#studio' && window.opener && location.origin !== 'null') {
    function receive(event) {
      if (
        event.source !== window.opener ||
        event.origin !== location.origin ||
        event.data?.type !== 'bunla-set-source'
      )
        return
      window.removeEventListener('message', receive)
      if (drafts || view !== demo || dialog.open) return
      try {
        const { title, roles, sections, bpm, bars, timed } = event.data
        if (
          typeof timed !== 'boolean' ||
          !validText(title, 128) ||
          !Array.isArray(roles) ||
          roles.length > 24 ||
          !roles.every((name) => validText(name, 128)) ||
          !Array.isArray(sections) ||
          sections.length > 64
        )
          throw new Error()
        const parts = (roles.length ? roles : ['乐手']).map((name) => ({
          name,
          action: '进入',
          prompt: '',
          position: timed ? 1 : 0,
          old: null,
        }))
        const source = checkedSheet({
          title,
          revision: 1,
          change: '',
          timed,
          bpm: timed ? bpm : null,
          bars: timed ? bars : null,
          sections: timed ? sections : [],
          role: parts[0],
        })
        fillDraft({ ...source, roles: parts, bpm: timed ? bpm : '', bars: timed ? bars : '' })
        fromStudio = true
        prepare()
      } catch {
        setText('#status', '未能读取 Studio 的排练信息。可在本页手动准备排练单。')
      }
    }
    window.addEventListener('message', receive)
    window.opener.postMessage({ type: 'bunla-set-ready' }, location.origin)
  }
})()

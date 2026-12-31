// SPDX-License-Identifier: Apache-2.0
// Keep device identifiers, pitches, MIDI input and practice state independent of labels.
;(() => {
  const zh = {
    ...Object.fromEntries(Object.values(window.PlayVoices).map((v) => [v.en, v.zh])),
    "Switch MIDI keyboard": "切换 MIDI 键盘",
    "Next MIDI keyboard": "下一台 MIDI 键盘",
    "Stop looking for keyboards": "停止查找 MIDI 键盘",
    "Disconnect MIDI": "断开 MIDI",
    "Connect MIDI": "连接 MIDI",
    "Instruments": "乐器库",
    "Score": "乐谱",
    "Set · Handout": "Set · 排练单",
    "Sketch · Recordings": "Sketch · 录音",
    "Open a rehearsal handout in Bunla Set in a new tab": "在新标签页中用 Bunla Set 打开排练单",
    "Choose a recording in Bunla Sketch in a new tab": "在新标签页中用 Bunla Sketch 选择录音",
    "Import sheet music and play along": "导入乐谱并跟弹",
    "Could not open the score. Reload and try again.": "无法打开乐谱，请重新加载后再试。",
    "Board": "效果板",
    "Pedalboard": "效果板",
    "Using the pedalboard. Restore the original rack to practice.": "正在使用效果板，切回原效果链后可继续练习。",
    "Use original rack": "使用原效果链",
    "Instrument family": "乐器分类",
    "Stop all notes": "停止发声",
    "Stop notes and sustain without disconnecting MIDI · Esc": "停止所有发声并解除延音，保留 MIDI 连接 · Esc",
    "A little longer! Hold for 0.45 s before lifting.": "再长一点！按住 0.45 秒再松开。",
    "A little quicker! Two hits within 1.5 s.": "再快一点！1.5 秒内敲两下。",
    "Add": "添加",
    "Add an effect": "添加效果",
    "Again": "再来一次",
    "All MIDI channels selected.": "已选择所有 MIDI 通道。",
    "Notes stopped. MIDI is still connected.": "已停止发声，MIDI 仍保持连接。",
    "Notes stopped and sustain released.": "已停止发声并解除延音。",
    "Stop scan": "停止查找",
    "Amount": "效果量",
    "Audio is unavailable. You can still practice.": "音频不可用，仍可继续练习。",
    "Cancel": "取消",
    "Ch": "通道",
    "Chain": "效果链",
    "Choose Try preset to start the effects exercise.": "选择“试试预设”，开始效果练习。",
    "Choose a MIDI input.": "请选择 MIDI 输入。",
    "Choose a drill": "选择练习",
    "Choose input": "选择输入",
    "Clear all practice progress": "清除全部练习进度",
    "Clear practice progress?": "清除练习进度？",
    "Clear progress": "清除进度",
    "Close": "关闭",
    "Closed HH": "闭合踩镲",
    "Compare the signal path": "比较信号路径",
    "Compressor": "压缩器",
    "Connect": "连接",
    "Controls −": "控制 −",
    "Controls ＋": "控制 ＋",
    "Correct MIDI pitch. Hand position is not checked.": "MIDI 音高正确。不检查手位。",
    "Could not clear saved progress. Please try again.": "无法清除已保存的进度，请重试。",
    "Count to fret 3 on string 6.": "在第 6 弦上数到第 3 品。",
    "Crash": "吊镲",
    "Current note": "当前音符",
    "D2 – D6 · Pluck or sweep. Jade strings mark A.": "D2 – D6 · 拨弦或刮奏。翠绿色琴弦标示 A 音。",
    "Delay": "延迟",
    "Disconnect": "断开",
    "Disconnected": "已断开",
    "Down one semitone": "降低一个半音",
    "Drag to reorder": "拖动排序",
    "Drive": "过载",
    "Drums": "架子鼓",
    "Dry": "干声",
    "Dry → Out": "干声 → 输出",
    "E2 – E5 · Tap a fret or sweep across strings. MIDI shows one possible fingering.": "E2 – E5 · 点按品格或扫过琴弦。MIDI 显示一种可行指法。",
    "Echo": "回声",
    "Effects": "效果",
    "Effects practice": "效果练习",
    "Enable": "启用",
    "Enable computer keyboard input": "启用电脑键盘输入",
    "Explore at your own pace. Return to practice anytime.": "按自己的节奏探索，随时可以回到练习。",
    "FX": "效果",
    "Find A3": "找到 A3",
    "Find D4": "找到 D4",
    "Find G2": "找到 G2",
    "Find the lit white key and let go.": "找到亮起的白键，弹一下再松开。",
    "Find the snare": "找到军鼓",
    "First key": "起始键",
    "Floor": "落地嗵鼓",
    "Free play": "自由演奏",
    "GM · Tap a drum or cymbal. Arrows move, Space strikes.": "GM · 点按鼓或镲。方向键移动，空格键敲击。",
    "Grit": "颗粒感",
    "Guitar": "吉他",
    "Guzheng": "古筝",
    "High tom": "高音嗵鼓",
    "Hit the crash twice": "敲两下吊镲",
    "Hit the kick": "敲底鼓",
    "Hold D5": "按住 D5",
    "Hold E4": "按住 E4",
    "Hold E5": "按住 E5",
    "Hold for 0.45 s, then release. Pitch shift is on.": "按住 0.45 秒后松开。音高偏移已开启。",
    "Hold the lit key for 0.45 s, then release.": "按住亮起的琴键 0.45 秒，然后松开。",
    "Input": "输入",
    "Input disconnected. Waiting for the same device or your selection.": "输入已断开。正在等待同一设备重新连接，或由你另行选择。",
    "Instrument": "乐器",
    "Instrument audio": "乐器音频",
    "Instrument licenses": "乐器采样许可",
    "Instrument samples unavailable. Use Sound to retry.": "乐器采样不可用。点按“声音”重试。",
    "Keep holding…": "继续按住…",
    "Key": "琴键",
    "Key count": "键数",
    "Keyboard": "键盘",
    "Kick": "底鼓",
    "Last note": "上一个音符",
    "Lift all keys and the pedal. Try one at a time.": "松开所有琴键和踏板，一次只试一个。",
    "Lift and try a fresh hold.": "松开，重新按住试试。",
    "Lift and try a fresh tap.": "松开，重新点一下试试。",
    "Lift to finish this tap.": "松开，完成这次点按。",
    "Listening on channel": "正在监听通道",
    "Loading…": "加载中…",
    "Look for jade green string 13.": "找找翠绿色的第 13 弦。",
    "Look for the smaller drum to the left of the kick.": "找找底鼓左边那面小一点的鼓。",
    "Look one white key to the right of C4.": "看 C4 右边的那个白键。",
    "Low tom": "低音嗵鼓",
    "MIDI channel": "MIDI 通道",
    "MIDI disconnected. On-screen controls are ready.": "MIDI 已断开。可以用屏幕上的控件演奏。",
    "MIDI input": "MIDI 输入",
    "MIDI input unavailable. Check browser permissions or keep playing on screen.": "MIDI 输入不可用。请检查浏览器权限，或继续在屏幕上演奏。",
    "MIDI input ·": "MIDI 输入 ·",
    "MIDI pedal": "MIDI 踏板",
    "MIDI unavailable. Reconnect or use the screen.": "MIDI 不可用。请重新连接，或使用屏幕演奏。",
    "Mod": "调制",
    "Modulation": "调制",
    "Move": "移动",
    "Move a slot away and back to practice changing the order.": "把一个槽位移开再移回来，练习调整顺序。",
    "Move earlier": "前移",
    "Move later": "后移",
    "Next": "下一个",
    "No MIDI input": "无 MIDI 输入",
    "No MIDI inputs found. Connect a device or keep playing on screen.": "未找到 MIDI 输入。请连接设备，或继续在屏幕上演奏。",
    "Note": "音符",
    "Now lift to finish.": "现在松开就完成了。",
    "Octave": "八度",
    "Octave down": "降八度",
    "Octave down · Z": "降八度 · Z",
    "Octave up": "升八度",
    "Octave up · X": "升八度 · X",
    "Offline ready": "可离线使用",
    "Omni": "全部",
    "One hit! Tap the crash once more.": "敲中一下！再敲一次吊镲。",
    "Online only": "仅限在线",
    "Open HH": "开放踩镲",
    "Out": "输出",
    "Outside the MIDI range. Reduce octave or transpose.": "超出 MIDI 范围。请减小八度或移调。",
    "Outside the visible keys. Show key resets the pitch and range.": "不在可见琴键范围内。“显示琴键”会重置音高和范围。",
    "Pad": "打击垫",
    "Pads": "打击垫",
    "Pedal": "踏板",
    "Pitch": "音高",
    "Pitch bend": "弯音",
    "Pitch shift is on. Follow the highlighted key.": "音高偏移已开启。请跟着高亮的琴键弹。",
    "Play and release a note on the instrument below.": "在下方乐器上弹一个音再松开。",
    "Play and release once more to compare.": "再弹一次并松开，对比一下。",
    "Playable keyboard": "可演奏键盘",
    "Pluck D3": "拨 D3",
    "Pluck E2": "拨 E2",
    "Practice": "练习",
    "Tempo": "速度",
    "Start recording": "开始录制",
    "Save take": "保存演奏",
    "Record": "录制",
    "Practice paused. Lift your fingers and try again.": "练习已暂停。抬起手指再试一次。",
    "Press A or tap a key to begin. Hold Space to sustain.": "按 A 键或点按琴键开始。按住空格键延音。",
    "Press string 1 at fret 12 for 0.45 s, then release.": "在第 12 品按住第 1 弦 0.45 秒，然后松开。",
    "Press string 6 for 0.45 s, then release.": "按住第 6 弦 0.45 秒，然后松开。",
    "Ready": "就绪",
    "Redo": "重做",
    "Redo effects edit": "重做效果编辑",
    "Release the pedal and try a fresh tap.": "松开踏板，重新点一下试试。",
    "Remove": "移除",
    "Remove all effects and return to dry": "移除所有效果，回到干声",
    "Reset": "重置",
    "Reset octave": "重置八度",
    "Reset transpose": "重置移调",
    "Retry": "重试",
    "Retry sound": "重试声音",
    "Reverb": "混响",
    "Ride": "叮叮镲",
    "Room": "房间",
    "Sample unavailable. Select another instrument.": "采样不可用。请选择其他乐器。",
    "Saving offline…": "正在保存离线内容…",
    "Scroll fretboard": "滚动指板",
    "Scroll keyboard": "滚动键盘",
    "Scroll strings": "滚动琴弦",
    "Scroll to higher keys": "滚动到更高的琴键",
    "Scroll to lower keys": "滚动到更低的琴键",
    "Select": "选择",
    "Show key": "显示琴键",
    "Show me": "给我看看",
    "Snare": "军鼓",
    "Sound off": "声音关",
    "Sound on": "声音开",
    "Start": "起点",
    "Steady hold and release!": "按得稳，松得好！",
    "Sustain": "延音",
    "Switch on": "开启",
    "Tap C4": "点按 C4",
    "Tap Sound to enable audio.": "点按“声音”开启音频。",
    "Tap a key or press A to begin.": "点按琴键或按 A 键开始。",
    "Tap string 6 at the open end, before fret 1.": "点按第 6 弦的空弦位置，在第 1 品之前。",
    "Tap the big drum at the bottom.": "点按底部的大鼓。",
    "Tap the instrument to begin. Use Controls for more options.": "点按乐器开始。更多选项在“控制”里。",
    "Tap the lit string, number 16.": "点按亮起的第 16 弦。",
    "Tap twice within 1.5 s. Try again.": "要在 1.5 秒内点两下。再试一次。",
    "Tap, lift and tap again within 1.5 s.": "点一下，抬起，1.5 秒内再点一下。",
    "This removes your badges for all instruments on this device.": "这会移除你在此设备上全部乐器的徽章。",
    "This view is still being prepared.": "此视图仍在准备中。",
    "Toggle local sustain · Hold Space": "切换本地延音 · 按住空格键",
    "Tone": "音色",
    "Touch": "触控",
    "Transpose": "移调",
    "Transpose down": "向下移调",
    "Transpose up": "向上移调",
    "Try again.": "再试一次。",
    "Try preset": "试试预设",
    "Try the instrument below or a MIDI input.": "试试下方的乐器，或使用 MIDI 输入。",
    "Try two fresh hits within 1.5 s.": "重新在 1.5 秒内敲两下试试。",
    "Two clear hits. Nicely timed!": "两下都很清晰，节奏真棒！",
    "Typing": "电脑键盘",
    "Undo": "撤销",
    "Undo effects edit": "撤销效果编辑",
    "Up one semitone": "升高一个半音",
    "Velocity": "力度",
    "Waiting for MIDI input permission…": "正在等待 MIDI 输入权限…",
    "Web MIDI is unavailable here. Use touch, a pointer or typing.": "此处无法使用 Web MIDI。请使用触控、指针或键入。",
    "You found it!": "找到啦！",
    "✓ Routing check passed. You tried both paths with the same settings.": "✓ 路由检查通过。你用相同的设置试过了两条路径。",
    "＋ Add": "＋ 添加",
    "keyboard": "键盘",
    "guitar": "吉他",
    "drums": "架子鼓",
    "guzheng": "古筝",
    "Empty": "空",
    "Completed": "已完成",
    "Passed": "已通过",
    "Held": "延音"
  }

  function initial() {
    const requested = new URL(location.href).searchParams.get('lang')
    if (['en', 'zh'].includes(requested)) return requested
    try {
      for (const key of ['bunla.language', 'bandroom.language']) {
        const saved = localStorage.getItem(key)
        if (['en', 'zh'].includes(saved)) return saved
      }
    } catch {}
    return /^zh(?:-|$)/i.test(navigator.language) ? 'zh' : 'en'
  }

  const word = (s) => Object.hasOwn(zh, s) ? zh[s] : s
  function translate(s) {
    if (Object.hasOwn(zh, s)) return zh[s]
    if (s.startsWith('MIDI input · ')) return 'MIDI 输入 · ' + s.slice(13)
    if (s.startsWith('Try again. ')) return '再试一次。' + word(s.slice(11))
    if (s.startsWith('✓ ')) return '✓ ' + translate(s.slice(2))
    if (s.includes(' → ')) return s.split(' → ').map(word).join(' → ')
    if (s.includes(' · ')) return s.split(/\s+·\s+/).map(translate).join(' · ')
    return s
      .replace(/^(\d+) keys$/, '$1 键')
      .replace(/^(\d+) active$/, '$1 个音')
      .replace(/^Listening on channel (\d+)\.$/, '正在监听通道 $1。')
      .replace(/^(Ch|Velocity|Pad|Press) (.+)$/, (_, k, v) => (k === 'Press' ? '按' : word(k)) + ' ' + v)
      .replace(/^Select (Dry|Chain), then play and release again\.$/, (_, k) => '选“' + word(k) + '”，再弹一次并松开。')
      .replace(/^Add (\w+) and (\w+) or choose Try preset\.$/, (_, a, b) =>
        '添加' + word(a) + '和' + word(b) + '，或选“试试预设”。')
      .replace(/^Switch on (\w+) and (\w+) with a value above zero\.$/, (_, a, b) =>
        '开启' + word(a) + '和' + word(b) + '，把两个值都调高到零以上。')
      .replace(/^Move (\w+) to slot 1 and (\w+) to slot 2\. Use the arrows or drag\.$/, (_, a, b) =>
        '用箭头或拖动，把' + word(a) + '移到第 1 位，' + word(b) + '移到第 2 位。')
      .replace(/^(Enable|Move earlier|Move later|Remove|EQ|Drive|Reverb|Delay|Compressor) (\w+)$/,
        (_, a, b) => word(a) + ' ' + word(b))
  }

  // Retain original labels so changing language never rebuilds the instrument or drops a key.
  const button = document.getElementById('language')
  // The standalone HTML inlines this script and has no sibling tools.
  if (!window.bunlaPlatform && /^https?:$/.test(location.protocol) && document.currentScript?.src)
    document.getElementById('playTools')?.removeAttribute('hidden')
  const originals = new WeakMap()
  let locale = initial()
  function update(node, attr) {
    const raw = attr ? node.getAttribute(attr) : node.data
    if (!raw?.trim() || !/[a-zA-Z\u4e00-\u9fff]/.test(raw)) return
    const previous = originals.get(node)?.[attr]
    const original = previous?.shown === raw ? previous.original : raw
    const shown = locale === 'zh' ? original.replace(/\S.*\S|\S/u, translate) : original
    if (shown === raw) return
    if (!originals.has(node)) originals.set(node, {})
    originals.get(node)[attr] = { original, shown }
    if (attr) node.setAttribute(attr, shown)
    else node.data = shown
  }

  function render(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.parentElement || node.parentElement.closest('script, style, pre, #language, #input option:not([value=""])')) return
      update(node)
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node === button || node.matches('script, style, pre')) return
    for (const attr of ['title', 'aria-label']) if (node.hasAttribute(attr)) update(node, attr)
    for (const child of node.childNodes) render(child)
  }
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === 'attributes') update(change.target, change.attributeName)
      else if (change.type === 'characterData') render(change.target)
      else for (const node of change.addedNodes) render(node)
    }
  })
  function apply() {
    observer.disconnect()
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
    button.lang = locale === 'zh' ? 'en' : 'zh-CN'
    button.textContent = locale === 'zh' ? 'EN' : '中文'
    button.setAttribute('aria-label', locale === 'zh' ? 'Switch to English' : '切换到中文')
    render(document.body)
    if (locale === 'zh') observer.observe(document.body, {
      subtree: true, childList: true, characterData: true, attributeFilter: ['title', 'aria-label'],
    })
  }
  button.onclick = () => {
    locale = locale === 'zh' ? 'en' : 'zh'
    try { localStorage.setItem('bunla.language', locale) } catch {}
    if (/^https?:$/.test(location.protocol)) {
      const url = new URL(location.href)
      url.searchParams.set('lang', locale)
      history.replaceState(null, '', url)
    }
    apply()
  }
  apply()
})()

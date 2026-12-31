'use strict'
;(() => {
  // Respect a bilingual site link before falling back to system preferences. The source UI is Simplified Chinese.
  const languages = navigator.languages?.length ? navigator.languages : [navigator.language]
  const requested = new URLSearchParams(globalThis.location?.search).get('lang')
  const language = [requested, globalThis.bunlaStudioLanguage, ...languages].find((tag) => /^(en|zh)(-|$)/i.test(tag))
  if (!/^en/i.test(language)) {
    globalThis.TempoLocale = { text: (s) => s }
    return
  }
  document.documentElement.lang = 'en'

  const labels = {
    节拍控制: 'Tempo controls',
    设置: 'Settings',
    外接控制: 'External controls',
    练习手记: 'Practice journal',
    上一款: 'Previous model',
    下一款: 'Next model',
    选择节拍器: 'Choose a model',
    减速: 'Slow down',
    加速: 'Speed up',
    输入速度: 'Set tempo',
    待保存练习: 'Unsaved session',
    恢复声音: 'Restore sound',
    撤销记录: 'Undo save',
    点按测速: 'Tap tempo',
    启动: 'Start',
    停止: 'Stop',
    节拍设置: 'Beat settings',
    静音: 'Mute',
    取消静音: 'Unmute',
    音量: 'Volume',
    训练: 'Practice',
    节奏训练: 'Practice',
    '拍号、细分、音色': 'Meter, subdivision and sound',
    预设: 'Presets',
    练习预设: 'Practice presets',
    下小节生效: 'Applies next bar',
    下一小节生效: 'Applies next bar',
    将在下一小节生效: 'Changes apply next bar',
    本机存储不可用: 'Local storage unavailable',
    仅拍灯: 'Lights only',
    关闭: 'Close',
    取消: 'Cancel',
    应用: 'Apply',
    确定: 'Set tempo',
    每分钟拍数: 'Beats per minute',
    '可用范围 40 至 208': 'Enter a value from 40 to 208',

    推移重锤: 'Slide the weight',
    转动旋钮: 'Turn the dial',
    按键调速: 'Press + or −',
    旋钮与推子: 'Dial and faders',
    滑动表圈: 'Slide the bezel',
    转动指针: 'Turn the hand',
    拖动领结: 'Drag the bow tie',
    推移重锤调速: 'Slide the weight to set the tempo',
    转动滚花旋钮调速: 'Turn the textured dial to set the tempo',
    '减慢 1 BPM': 'Decrease tempo by 1 BPM',
    '加快 1 BPM': 'Increase tempo by 1 BPM',
    转动金属旋钮调速: 'Turn the metal dial to set the tempo',
    重拍音量: 'Accent volume',
    普通拍音量: 'Beat volume',
    细分音量: 'Subdivision volume',
    沿表圈滑动调速: 'Slide around the bezel to set the tempo',
    转动指针调速: 'Turn the hand to set the tempo',
    上下拖动黄铜领结调速: 'Drag the brass bow tie up or down to set the tempo',

    拍点: 'Beats',
    重拍: 'Accent',
    普通: 'Normal',
    普通拍: 'Normal',
    拍号: 'Meter',
    常用拍号: 'Common meters',
    每小节拍数: 'Beats per bar',
    拍号分母: 'Note value',
    自定义拍号: 'Custom meter',
    分组: 'Grouping',
    细分: 'Subdivision',
    音色: 'Sound',
    停止试听: 'Stop preview',
    预览拍灯: 'Preview lights',
    试听一小节: 'Play one bar',
    停止练习: 'Stop practice',
    大拍: 'Main beat',
    整拍: 'Beat',
    二等分: 'Halves',
    三等分: 'Thirds',
    四等分: 'Quarters',
    六等分: 'Sixths',
    长短拍: 'Dotted',
    木块: 'Woodblock',
    电子: 'Electronic',
    铜铃: 'Bell',
    鼓边: 'Rim click',
    附点二分音符: 'Dotted half note',
    附点四分音符: 'Dotted quarter note',
    附点八分音符: 'Dotted eighth note',
    附点十六分音符: 'Dotted sixteenth note',
    全音符: 'Whole note',
    二分音符: 'Half note',
    四分音符: 'Quarter note',
    八分音符: 'Eighth note',
    十六分音符: 'Sixteenth note',
    三十二分音符: 'Thirty-second note',
    多种拍值: 'Mixed beat units',

    渐进加速: 'Tempo ramp',
    每隔: 'Every',
    加快: 'Increase',
    目标速度: 'Target',
    小节: 'bars',
    '从当前速度开始，达到目标后保持。留白小节也参与计数。':
      'Start at your current tempo and hold at the target. Silent bars count too.',
    留白训练: 'Gap training',
    留白: 'Gaps',
    有声: 'Play',
    '在静音小节继续演奏，拍灯照常前进。听声音回来时，自己是否还在拍上。':
      'Keep playing through the silent bars. The lights keep time. Are you still on the beat when the click returns?',
    请填写有效的训练数值: 'Check the practice values and try again.',
    目标速度需高于当前速度: 'Choose a target above your current tempo.',
    为当前设置命名: 'Name this preset',
    预设名称: 'Preset name',
    保存: 'Save',
    '保存拍号、速度、音色和训练设置，下次直接载入。':
      'Save your meter, tempo, sound and practice settings to load them next time.',
    请输入预设名称: 'Enter a preset name.',
    这个名称已经使用: 'That name is already in use.',
    '预设名称已存在，请换一个名称。': 'That preset name is in use. Choose another name.',
    已保存预设: 'Preset saved',
    '删除预设？': 'Delete preset?',
    确认删除: 'Delete preset',
    已载入设置: 'Settings loaded',
    '结束并载入？': 'Stop and load?',
    '将停止当前练习。满一分钟的练习按记录设置保存。':
      'This ends your practice. With automatic logging on, sessions of at least a minute will be saved.',
    停止并载入: 'Stop and load',
    '继续保存练习？': 'Save session?',
    保存练习: 'Save session',
    舍弃: 'Discard',
    '舍弃这段记录？': 'Discard session?',
    '此操作无法撤销。': 'This cannot be undone.',

    键盘与蓝牙翻页踏板: 'Keyboard and Bluetooth pedals',
    启停: 'Start or stop',
    空格: 'Space',
    调速: 'Adjust tempo',
    测速: 'Tap tempo',
    停止或取消: 'Stop or cancel',
    '在主界面使用。将翻页踏板设成对应的键盘按键。':
      'Use these keys on the main screen. Set your page turner to send the same keystrokes.',
    'MIDI 踏板': 'MIDI pedal',
    '先在系统中连接设备，再启用输入。只读取控制消息，不录音。使用延音踏板弹琴前请关闭。':
      'Connect your device in system settings, then enable input. Only control messages are read. No audio is recorded. Turn this off before using a sustain pedal to play.',
    尚未连接: 'Not connected',
    正在连接: 'Connecting…',
    已关闭: 'Off',
    'MIDI 已关闭': 'MIDI is off',
    '等待连接 MIDI 踏板': 'Waiting for a MIDI pedal',
    '等待 MIDI 设备连接': 'Waiting for a MIDI device',
    '无法打开 MIDI 输入，请重试。': 'Could not open MIDI input. Try again.',
    '浏览器未提供 MIDI 输入，请检查授权或使用键盘模式。':
      'MIDI input is unavailable. Check browser permissions or use keyboard mode.',
    '请重新启用 MIDI': 'Enable MIDI again',

    '本机记录不可读，已保留原数据。': 'Could not read local records. Your data is unchanged.',
    '无法更新练习备份，请检查本机存储空间。':
      'Could not update your practice backup. Check the space on this device.',
    '存储失败，未覆盖原记录。请检查可用空间。':
      'Save failed. Existing records are unchanged. Check your available space.',
    '请先处理上次未保存的记录。': 'Save or discard your previous session first.',
    '无法启动音频，请重试。': 'Could not start audio. Try again.',
    '未满 1 分钟，本次未记录': 'Sessions under a minute are not saved.',
    '音频已中断，按启动键继续': 'Audio interrupted. Press Start to resume.',
    '无法播放，请检查音频输出。': 'Playback failed. Check your audio output.',
    '音频处理已中断，请重新启动。': 'Audio processing stopped. Press Start to try again.',
    '音频无法启动，请检查浏览器的声音权限。': 'Could not start audio. Check browser sound permissions.',
    '节拍设置未生效，请检查参数后重试。': 'Check your beat settings and try again.',
    '无法启动音频，请检查输出设备后重试。': 'Could not start audio. Check your output device and try again.',
    已撤销本次记录: 'Session removed',

    关闭练习手记: 'Close practice journal',
    返回: 'Back',
    记录: 'History',
    统计: 'Stats',
    徽章: 'Badges',
    '第一拍，从这里开始': 'Your first beat',
    暂无练习记录: 'No sessions yet',
    '连续打拍满 1 分钟，停止后就能在这里查看速度变化。':
      'Run the metronome for at least a minute, then stop to see your tempo changes here.',
    '自动记录已关闭。重新打开后，从下一次练习开始记录。':
      'Automatic logging is off. Turn it on to save your next practice session.',
    回到节拍器: 'Back to metronome',
    打开记录设置: 'Open journal settings',
    按月查看: 'Browse by month',
    练习详情: 'Session details',
    有效播放时间: 'Playback time',
    速度变化: 'Tempo',
    结束时的设置: 'Final settings',
    载入这组设置: 'Load these settings',
    '载入后保持停止，按启动键开始新练习。': 'Press Start when you’re ready to practice.',
    本周: 'Week',
    本月: 'Month',
    全部: 'All time',
    按月份: 'By month',
    '所选时段还没有练习记录。': 'No practice sessions in this period.',
    练习时长: 'Practice time',
    常用速度: 'Tempo ranges',
    按播放时长: 'By playback time',
    '按设定的 BPM 分段计时，不评价演奏水平。轻点柱子查看记录。':
      'Times reflect the metronome’s BPM. They don’t measure your playing. Tap a bar to see sessions.',
    小时: 'hr',
    分钟: 'min',
    分: 'min',
    秒: 'sec',
    获得徽章: 'Badges earned',
    练习次数: 'Sessions',
    练习天数: 'Practice days',
    累计时长: 'Total practice time',
    徽章详情: 'Badge details',
    查看当天记录: 'View sessions that day',
    第一拍: 'First Beat',
    旋律成形: 'Melody',
    乐在其中: 'In the Groove',
    初露晨光: 'First Light',
    星月相伴: 'Starlight',
    常来坐坐: 'Regular',
    一刻钟: 'First 15',
    时光之轮: 'Timekeeper',
    十小时: 'Ten Hours',
    记录设置: 'Journal settings',
    自动记录练习: 'Log sessions automatically',
    '连续播放满 1 分钟，停止后自动保存。更改从下一次练习生效，关闭后仍可查看已有记录。':
      'Sessions of at least a minute are saved when you stop. Changes apply from your next session. You can still view past sessions.',
    本机数据: 'On this device',
    练习记录: 'Practice history',
    清空记录: 'Clear history',
    '记录保存在本机，只保存练习时间、速度和节拍设置，不录制声音。':
      'Only practice times, tempo and beat settings are saved on this device. No audio is recorded.',
    管理记录: 'Manage history',
    '删除这次练习？': 'Delete this session?',
    删除这次练习: 'Delete this session',
    '清空所有练习记录？': 'Clear all history?',
    '没有保存更改。请检查本机存储空间后重试。':
      'Changes could not be saved. Check your available space and try again.',
  }

  const month = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
  const week = { 一: 'Mon', 二: 'Tue', 三: 'Wed', 四: 'Thu', 五: 'Fri', 六: 'Sat', 日: 'Sun' }
  const count = (n, unit) => n + ' ' + unit + (Number(n) === 1 ? '' : 's')
  const fields = {
    每隔: 'bar interval',
    加快: 'tempo increment',
    目标速度: 'target tempo',
    有声: 'audible bars',
    静音: 'silent bars',
  }
  const lanes = { 拍号: 'meters', 细分: 'subdivisions', 音色: 'sounds' }
  const terms = (s) => s.replace(/[\u4e00-\u9fff]+/g, (key) => labels[key] || key)

  // Keep day keys in the session's original time zone. Only format displayed calendar components.
  function journal(s) {
    if (week[s]) return week[s]
    if (s.startsWith('统计将重新计算。')) {
      const lost = [...s.matchAll(/「([^」]+)」/g)].map(([, name]) => labels[name])
      const warning = lost.length ? ' You’ll lose ' + lost.join(', ') + '.' : ''
      return 'Stats will be recalculated.' + warning + ' This cannot be undone.'
    }
    return s
      .replace(/^按月查看，/, 'Browse by month, ')
      .replace(/^(.*)\s*获得$/, (_, day) => 'Earned ' + day.trim())
      .replace(
        /(?:(\d+) 年 )?(\d+) 月(?: (\d+(?:–\d+)?) 日)?/g,
        (_, y, m, d) => month[m - 1] + (d ? ' ' + d : '') + (y ? (d ? ', ' : ' ') + y : ''),
      )
      .replace(/^(\d+) 日$/, '$1')
      .replace(/周([一二三四五六日])/g, (_, key) => week[key])
      .replace('今天', 'Today')
      .replace('昨天', 'Yesterday')
      .replace(' 至 ', ' to ')
      .replace(/^查看 (\d+) 段速度$/, (_, n) => 'View ' + count(n, 'segment'))
      .replace(
        /^每 (\d+) 小节 \+(\d+)，目标 (\d+) BPM$/,
        (_, bars, step, target) => '+' + step + ' every ' + count(bars, 'bar') + ' to ' + target + ' BPM',
      )
      .replace(
        /^播放 (\d+) 小节，留白 (\d+) 小节$/,
        (_, on, off) => count(on, 'bar') + ' on, ' + count(off, 'bar') + ' off',
      )
      .replace(/^已获得 (\d+) \/ (\d+) 枚$/, '$1 of $2 earned')
      .replace('，未获得，', ', locked, ')
      .replace('，已获得，', ', earned, ')
      .replace(/^完成 /, 'Complete ')
      .replace(/^在 (\d+) 个不同日期练习$/, 'Practice on $1 different days')
      .replace(/^累计练习 (\d+) 分钟$/, 'Practice for $1 minutes in total')
      .replace(/^还差 (.+)$/, '$1 left')
      .replace(/^共 /, '')
      .replace(/(\d+) 次(?:练习)?/g, (_, n) => count(n, 'session'))
      .replace(/(\d+) 天/g, (_, n) => count(n, 'day'))
      .replace('，', ', ')
      .replaceAll('　', ' · ')
  }

  function translate(s) {
    if (labels[s]) return labels[s]
    if (s.startsWith('删除预设 ')) return 'Delete preset ' + s.slice('删除预设 '.length)
    if (s.startsWith('Delete preset ')) return s
    if (s.startsWith('已记录 ')) {
      return s
        .replace('已记录 ', 'Saved ')
        .replace(/　·　获得「(.+)」/, (_, name) => ' · Earned ' + labels[name])
    }
    if (s.startsWith('当前 ')) {
      const start = s.includes('按启动键') ? 'Press Start to begin.' : 'Counting restarts at the next bar.'
      return (
        s.split('。')[0].replace('当前 ', 'Current tempo ') +
        '. ' +
        start +
        ' Presets can include these settings.'
      )
    }
    if (s.startsWith('向')) {
      return s.replace(
        /^向(左|右)浏览(.+)$/,
        (_, dir, lane) => (dir === '左' ? 'Previous ' : 'More ') + lanes[lane],
      )
    }
    if (/^(增加|减少)/.test(s)) {
      return (s.startsWith('增加') ? 'Increase ' : 'Decrease ') + fields[s.slice(2)]
    }
    if (/^\d+:\d+　·　第 /.test(s)) {
      return s.replace('　·　第 ', ' · Bar ').replace(' 小节', '').replace('　留白', ' · Silent')
    }
    if (s.startsWith('响 ') || s.startsWith('加速至 ')) {
      return s
        .replace('加速至 ', 'Ramp to ')
        .replace('　·　', ' · ')
        .replace(/响 (\d+) 静 (\d+)/, '$1 on, $2 off')
    }
    if (s.includes('　·　') || s.startsWith('节拍设置 ')) {
      return terms(s.replaceAll('　·　', ' · '))
    }
    if (/^\d+ BPM　/.test(s)) {
      return terms(s.replace(' · 加速', ' · Ramp').replace(' · 留白', ' · Gaps').replaceAll('　', ' · '))
    }
    return terms(
      journal(
        s
          .replace(/^输入速度，当前 (.+) (\d+) BPM$/, 'Set tempo, $1 at $2 BPM')
          .replace(/^第 (\d+) 拍，(.+)$/, 'Beat $1, $2')
          .replace(/^每小节 (\d+) 拍$/, (_, n) => count(n, 'beat') + ' per bar')
          .replace(/^有一段 (.+) 的练习尚未归档。$/, 'Your $1 session hasn’t been saved.')
          .replace(
            /^已连接 (\d+) 个(?: MIDI 输入|输入端口)$/,
            (_, n) => count(n, 'MIDI input') + ' connected',
          )
          .replace(/　或　音符 /, ' or note '),
      ),
    )
  }

  function text(source) {
    if (!/[\u4e00-\u9fff]/.test(source)) return source
    return source.replace(
      /^(\s*)([\s\S]*?)(\s*)$/,
      (_, before, body, after) => before + translate(body) + after,
    )
  }
  globalThis.TempoLocale = { text }

  // Panels replace their contents, while playback updates individual nodes. Never re-render
  // controls, edit input values or watch style/class changes from the animation loop.
  const attributes = ['aria-label', 'title', 'placeholder']
  function localizeAttribute(el, key) {
    const value = el.getAttribute(key)
    if (!value) return
    const output = el.hasAttribute('data-step') && fields[value] ? fields[value] : text(value)
    if (output !== value) el.setAttribute(key, output)
  }
  function localize(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement
      if (!/[\u4e00-\u9fff]/.test(node.data)) {
        // The all-time chart labels are YY/MM, which is ambiguous in English.
        if (/^\d\d\/\d\d$/.test(node.data) && parent.matches('.bars small')) {
          const [year, number] = node.data.split('/')
          node.data = month[number - 1] + ' ’' + year
        }
        return
      }
      if (parent.matches('.load b')) return
      // The confirmation copy for preset deletion consists solely of the user's preset name.
      if (parent.matches('.copy')) {
        const title = parent.closest('dialog')?.getAttribute('aria-label')
        if (title === '删除预设？' || title === labels['删除预设？']) return
      }
      node.data = text(node.data)
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    for (const key of attributes) localizeAttribute(node, key)
    if (node.matches('svg, canvas, script, style')) return
    for (const child of node.childNodes) localize(child)
  }
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      if (!change.target.isConnected) continue
      if (change.attributeName) localizeAttribute(change.target, change.attributeName)
      else for (const added of change.addedNodes) if (added.isConnected) localize(added)
    }
  })
  for (const root of document.querySelectorAll('#app, #overlay, #toast')) {
    localize(root)
    observer.observe(root, { childList: true, subtree: true, attributeFilter: attributes })
  }
})()

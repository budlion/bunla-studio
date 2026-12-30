/* Local practice journal. The host owns persistence and transport. */
;(() => {
  'use strict'

  const names = [
    '第一拍',
    '旋律成形',
    '乐在其中',
    '初露晨光',
    '星月相伴',
    '常来坐坐',
    '一刻钟',
    '时光之轮',
    '十小时',
  ]
  const categories = ['练习次数', '练习天数', '累计时长']
  const units = ['次', '天', '分钟']
  const escape = (value) =>
    String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;')
  const two = (n) => String(n).padStart(2, '0')

  // Day keys represent local dates at the start of practice. Keep them stable
  // after travel, and do calendar math without 23/25-hour days.
  function today() {
    const d = new Date()
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
  }
  const midnight = (day) => new Date(day + 'T00:00:00Z')
  function shift(day, n) {
    const date = midnight(day)
    date.setUTCDate(date.getUTCDate() + n)
    return date.toISOString().slice(0, 10)
  }
  const weekday = (day) => (midnight(day).getUTCDay() + 6) % 7
  const monthName = (key) => `${+key.slice(0, 4)} 年 ${+key.slice(5, 7)} 月`
  const shortDate = (day) => `${+day.slice(5, 7)} 月 ${+day.slice(8)} 日`
  const fullDate = (day) => `${+day.slice(0, 4)} 年 ${shortDate(day)}`
  const clock = ({ start, offset = new Date(start).getTimezoneOffset() }) => {
    const local = new Date(start - offset * 60000)
    return `${two(local.getUTCHours())}:${two(local.getUTCMinutes())}`
  }
  function duration(seconds, large = false) {
    const n = Math.max(0, Math.floor(seconds))
    const parts = [
      [Math.floor(n / 3600), '小时'],
      [Math.floor(n / 60) % 60, '分'],
      [n % 60, '秒'],
    ]
    if (!parts[2][0]) parts[1][1] = '分钟'
    const join = ([value, unit]) => (large ? `${value}<span>${unit}</span>` : `${value} ${unit}`)
    return n
      ? parts
          .filter((part) => part[0])
          .map(join)
          .join(large ? '' : ' ')
      : join([0, '分钟'])
  }

  // Aggregate weeks from Monday, clipping partially completed weeks.
  function ranges(period, day, months) {
    if (period === 2) {
      return months
        .slice()
        .reverse()
        .map((month) => ({
          label: `${month.slice(2, 4)}/${month.slice(5)}`,
          title: monthName(month),
          first: month + '-01',
          last: month + '-31',
        }))
    }
    if (period === 1) {
      const result = []
      for (let first = day.slice(0, 7) + '-01'; first <= day; ) {
        const sunday = shift(first, 6 - weekday(first))
        const last = sunday > day ? day : sunday
        const label = first === last ? `${+first.slice(8)} 日` : `${+first.slice(8)}–${+last.slice(8)}`
        result.push({
          first,
          last,
          label,
          title: `${+day.slice(5, 7)} 月 ${label}${first === last ? '' : ' 日'}`,
        })
        first = shift(last, 1)
      }
      return result
    }
    return Array.from({ length: 7 }, (_, i) => {
      const date = shift(day, i - weekday(day))
      return { first: date, last: date, title: shortDate(date), label: '一二三四五六日'[i] }
    })
  }

  function speedChart(record, model) {
    const { seconds, settings } = record
    const segments = record.segments.length
      ? record.segments
      : [{ at: 0, bpm: settings.bpm, unit: model.unit(settings.m) }]
    const lo = segments.reduce((n, s) => Math.min(n, s.bpm), Infinity)
    const hi = segments.reduce((n, s) => Math.max(n, s.bpm), 0)
    const x = (t) => (46 + Math.min(1, Math.max(0, t / Math.max(1, seconds))) * 260).toFixed(2)
    const y = (bpm) => (hi === lo ? 54 : (93 - (75 * (bpm - lo)) / (hi - lo)).toFixed(2))
    const line =
      segments.map(({ at, bpm }, i) => (i ? `H${x(at)}V${y(bpm)}` : `M46 ${y(bpm)}`)).join('') + 'H306'
    const unit = segments.every((s) => s.unit === segments[0].unit) ? escape(segments[0].unit) : '多种拍值'
    const details = segments
      .map(
        ({ at, bpm, unit }) =>
          `<div class="row"><span>${escape(model.formatSeconds(at))}</span><span>${escape(unit)}　${Number(bpm)} BPM</span></div>`,
      )
      .join('')
    return `<section class="slab speedplot"><div class="section">速度变化<small>${unit} · BPM</small></div>
      <svg width="100%" viewBox="0 0 316 130" role="img" aria-label="${lo === hi ? lo : lo + ' 至 ' + hi} BPM">
        <defs><linearGradient id="btJournalFill" x2="0" y2="1"><stop stop-color="#8af1d5" stop-opacity=".3"/><stop offset="1" stop-color="#8af1d5" stop-opacity=".01"/></linearGradient></defs>
        <path d="${line}V102H46Z" fill="url(#btJournalFill)"/>
        <path d="M46 18H306 M46 54H306 M46 93H306" fill="none" stroke="#ded9ff" opacity=".22" stroke-dasharray="3 3"/>
        <path d="${line}" stroke="#8af1d5" fill="none" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
        <g fill="#8af1d5" font-size="14" font-weight="700">${(hi === lo ? [lo] : [hi, lo])
          .map((n) => `<text x="2" y="${+y(n) + 5}">${n}</text>`)
          .join('')}</g>
        <g fill="#c9c5df" font-size="13"><text x="46" y="123">0:00</text>
          <text x="306" y="123" text-anchor="end">${escape(model.formatSeconds(seconds))}</text></g>
      </svg>
      <details><summary>查看 ${segments.length} 段速度</summary><div class="j-segments">${details}</div></details>
    </section>`
  }

  function mount(host, api) {
    const {
      TempoUI: { I, thumb, medal, dots, modes: skins },
      TempoModel: model,
      TempoLibrary: library,
    } = globalThis
    const scroller = host.closest?.('dialog') || host
    const root = document.createElement('section')
    root.className = 'bt-journal'
    host.replaceChildren(root)
    const main = ['history', 'stats', 'badges']
    const stack = [{ page: main[api.tab] || 'history' }]
    let period = 0
    let month
    let handlers = []
    let state, records, months, awards, now

    // Opaque handlers keep record IDs and other stored strings out of markup.
    function button(text, cls, action, { label, pressed, role } = {}) {
      const id = handlers.push(action) - 1
      return `<button type="button" class="${cls}" data-journal="${id}"${label ? ` aria-label="${escape(label)}"` : ''}${
        pressed == null ? '' : ` aria-${role === 'switch' ? 'checked' : 'pressed'}="${!!pressed}"`
      }${role ? ` role="${role}"` : ''}${action ? '' : ' disabled'}>${text}</button>`
    }
    function open(page, data) {
      stack.at(-1).scroll = scroller.scrollTop
      stack.push({ page, data })
      render()
    }
    function back() {
      if (stack.length === 1) return api.close()
      stack.pop()
      render(stack.at(-1).scroll)
    }
    function tab(page) {
      stack.splice(0, stack.length, { page })
      render()
    }
    function commit(ok, onSuccess) {
      if (ok) return onSuccess()
      const message = root.querySelector('[role="alert"]')
      message.textContent = '没有保存更改。请检查本机存储空间后重试。'
      message.scrollIntoView({ block: 'nearest' })
    }
    function header(title, right = '', tabs = false) {
      const first = button(I(tabs ? 'x' : 'left'), 'circle', back, {
        label: tabs ? '关闭练习手记' : '返回',
      })
      return `<header class="j-top"><div class="row nav">${first}<h2 tabindex="-1">${title}</h2>
        ${right || '<span class="circle" style="visibility:hidden"></span>'}</div>
        ${
          tabs
            ? `<div class="tabs well">${['记录', '统计', '徽章']
                .map((t, i) => {
                  const active = stack[0].page === main[i]
                  return button(t, active ? 'active' : '', () => tab(main[i]), { pressed: active })
                })
                .join('')}</div>`
            : ''
        }</header>`
    }
    function recordRow(record) {
      const s = record.settings
      return button(
        `${thumb(s.skin, 42)}<div class="fill"><b>${s.bpm} <span class="bpm">BPM</span>
        <span class="dot">·</span> ${model.meters[s.m]}</b><div class="tiny">${clock(record)}　${skins[s.skin]}</div></div>
        <div class="mid gap"><span>${duration(record.seconds)}</span>${I('right', 15)}</div>`,
        'logrow row',
        () => open('detail', record.id),
      )
    }
    function groups(list) {
      const days = new Map()
      for (const r of list) {
        if (!days.has(r.day)) days.set(r.day, [])
        days.get(r.day).push(r)
      }
      return [...days]
        .map(([day, rows]) => {
          const label =
            day === now ? '今天' : day === shift(now, -1) ? '昨天' : '周' + '一二三四五六日'[weekday(day)]
          const total = rows.reduce((a, r) => a + r.seconds, 0)
          return `<div class="section dateline"><span>${shortDate(day)}　${label}</span>
          <small class="mint">${duration(total)}</small></div>
          <div class="slab">${rows.map(recordRow).join('')}</div>`
        })
        .join('')
    }
    function history() {
      if (!records.length) {
        const active = state.enabled
        return `<div class="content stack empty"><div class="mid emptyhero"><div class="staff">${[
          22, 52, 83, 114, 83, 52, 22,
        ]
          .map((h) => `<i style="height:${h}px"></i>`)
          .join('')}</div></div>
          <h2>${active ? '第一拍，从这里开始' : '暂无练习记录'}</h2>
          <p>${active ? '连续打拍满 1 分钟，停止后就能在这里查看速度变化。' : '自动记录已关闭。重新打开后，从下一次练习开始记录。'}</p>
          ${button(active ? '回到节拍器' : '打开记录设置', 'pill ' + (active ? 'pri' : 'keybg'), active ? () => api.close() : () => open('preferences'))}
        </div>`
      }
      if (!months.includes(month)) month = months[0]
      const rows = records.filter((r) => r.day.startsWith(month))
      return `<div class="content hist"><div class="section date">${button(
        monthName(month) + I('down', 15),
        'mid gap',
        () => open('months'),
        { label: '按月查看，' + monthName(month) },
      )}
        <small>${rows.length} 次 · ${duration(library.stats(rows).seconds)}</small></div>${groups(rows)}</div>`
    }
    function monthPicker() {
      const totals = new Map()
      for (const r of records) {
        const key = r.day.slice(0, 7)
        const value = totals.get(key) || { count: 0, seconds: 0 }
        value.count++
        value.seconds += r.seconds
        totals.set(key, value)
      }
      return (
        header('按月查看') +
        `<div class="content"><div class="slab mlist">${months
          .map((key) => {
            const { count, seconds } = totals.get(key)
            return button(
              `<b>${monthName(key)}</b><small>${count} 次　${duration(seconds)}</small>
          ${month === key ? '<span class="mint">' + I('tick', 18) + '</span>' : I('right', 16)}`,
              'row',
              () => {
                month = key
                tab('history')
              },
              { pressed: key === month },
            )
          })
          .join('')}</div></div>`
      )
    }
    function detail(record) {
      const s = record.settings
      const division = model.isCompound(s.m) ? ['大拍', '三等分', '六等分'][s.d] : model.subs[s.d]
      const remove = button(I('trash', 20), 'circle', () => open('remove', record.id), {
        label: '删除这次练习',
      })
      return (
        header('练习详情', remove) +
        `<div class="content detail">
        <div class="dt mid muted">${fullDate(record.day)}　${clock(record)}</div>
        <div class="bigtime mid">${duration(record.seconds, true)}</div>
        <div class="mid gap"><small>有效播放时间</small></div>${speedChart(record, model)}
        <div class="section endset">结束时的设置</div><div class="slab configSummary">
          <div class="row"><span class="flex gap">${thumb(s.skin, 43)}<b>${skins[s.skin]}</b></span><b>${s.bpm} BPM</b></div>
          <div class="row"><span>${model.meters[s.m]}　${division}　${model.sounds[s.v]}</span>${dots(s.beat, -1)}</div>
          ${s.ramp.every ? `<div class="row"><span>渐进加速</span><span>每 ${s.ramp.every} 小节 +${s.ramp.step}，目标 ${s.ramp.target} BPM</span></div>` : ''}
          ${s.gap.off ? `<div class="row"><span>留白</span><span>播放 ${s.gap.on} 小节，留白 ${s.gap.off} 小节</span></div>` : ''}
        </div>
        ${button(I('undo', 19) + '载入这组设置', 'pri pill wide', () => api.load(model.normalize(s)))}
        <small class="mid">载入后保持停止，按启动键开始新练习。</small>
      </div>`
      )
    }
    function stats() {
      const bars = ranges(period, now, months)
      const rows = period === 2 ? records : records.filter((r) => r.day >= bars[0].first && r.day <= now)
      const { seconds, count, days, bins, daily } = library.stats(rows)
      const totals = new Map()
      if (period === 2) {
        for (const [day, seconds] of Object.entries(daily)) {
          const key = day.slice(0, 7)
          totals.set(key, (totals.get(key) || 0) + seconds)
        }
      }
      const values = bars.map((b) =>
        period === 2
          ? totals.get(b.first.slice(0, 7))
          : rows.reduce((n, r) => n + (r.day >= b.first && r.day <= b.last ? r.seconds : 0), 0),
      )
      const peak = Math.max(1, ...values)
      const label = period === 2 ? '按月份' : `${shortDate(bars[0].first)} 至 ${shortDate(now)}`
      const barChart = bars
        .map((bar, i) => {
          const value = values[i]
          const size = Math.max(3, (value * 140) / peak)
          const current = period === 0 ? bar.first === now : i === bars.length - 1
          return button(
            `<b class="${current ? 'mint' : ''}">${value ? Math.floor(value / 60) : ''}</b>
          <i class="${current ? 'best' : ''}" style="height:${size}px"></i>
          <small class="${current ? 'mint' : ''}">${bar.label}</small>`,
            'stack',
            value ? () => open('drill', bar) : null,
            { label: `${bar.title}，${duration(value)}` },
          )
        })
        .join('')
      return `<div class="content stats"><div class="row period"><div class="flex">${[
        '本周',
        '本月',
        '全部',
      ]
        .map((t, i) =>
          button(
            t,
            period === i ? 'current' : '',
            () => {
              period = i
              render()
            },
            { pressed: period === i },
          ),
        )
        .join('')}</div>
        <small>${label}</small></div>
        <div class="row j-summary"><div class="bigtime">${duration(seconds, true)}</div>
        <div class="rightsum">${count} 次练习<br><span class="muted">${days} 天</span></div></div>
        ${
          !count
            ? '<p class="caption">所选时段还没有练习记录。</p>'
            : `
        <div class="slab barchart"><div class="section">练习时长<small>分钟</small></div><div class="bars">${barChart}</div></div>
        <div class="section histoTitle">常用速度<small>按播放时长</small></div>
        <div class="bins">${bins
          .map(
            (v, i) => `<div class="flex">
          <div class="bpmrange">${['&lt; 80', '80–95', '96–111', '≥ 112'][i]}</div>
          <div class="fill track"><div class="${v === Math.max(...bins) ? 'best' : ''}" style="width:${(v * 100) / Math.max(1, seconds)}%"></div></div>
          <span>${duration(v)}</span></div>`,
          )
          .join('')}</div>
        <p class="caption">按设定的 BPM 分段计时，不评价演奏水平。轻点柱子查看记录。</p>`
        }</div>`
    }
    function drill({ first, last, title }) {
      const list = records.filter((r) => r.day >= first && r.day <= last)
      const wins = awards
        .map((a, i) => {
          if (!a.earned || a.day < first || a.day > last || stack.at(-2)?.page === 'award') return ''
          return button(
            `${medal(i, 52)}<div class="fill"><b>${names[i]}</b>
          <div class="tiny">${shortDate(a.day)}获得</div></div>${I('right', 15)}`,
            'row slab win',
            () => open('award', i),
          )
        })
        .join('')
      return (
        header(title) +
        `<div class="content hist"><div class="bigtime">${duration(library.stats(list).seconds, true)}</div>
        <small>${list.length} 次练习</small>${groups(list)}${wins ? `<div class="section dateline">获得徽章</div>${wins}` : ''}</div>`
      )
    }

    function collection() {
      const completed = awards.filter((a) => a.earned).length
      return `<div class="content collection">${categories
        .map((title, group) => {
          const start = group * 3
          const medals = awards
            .slice(start, start + 3)
            .map((a, j) => {
              const index = start + j
              const progress = a.earned ? `${a.goal} ${units[group]}` : `${a.value} / ${a.goal}`
              return button(
                `${medal(index, 80, !a.earned)}<b>${names[index]}</b><small>${progress}</small>`,
                'stack badge',
                () => open('award', index),
                { label: `${names[index]}，${a.earned ? '已获得' : '未获得'}，${progress}` },
              )
            })
            .join('')
          return `<div class="section"><span>${title}</span><small>${awards[start].value} ${units[group]}</small></div>
          <div class="grid">${medals}</div>`
        })
        .join('')}<div class="mid progressline"><span aria-hidden="true">${awards
        .map((a) => `<i class="${a.earned ? 'ok' : ''}"></i>`)
        .join('')}</span>已获得 ${completed} / ${awards.length} 枚</div></div>`
    }
    function award(index) {
      const a = awards[index]
      const group = Math.floor(index / 3)
      const unit = units[group]
      const goal = [`完成 ${a.goal} 次练习`, `在 ${a.goal} 个不同日期练习`, `累计练习 ${a.goal} 分钟`][
        group
      ]
      return (
        header('徽章详情') +
        `<div class="stack award">
        <div class="mid showmedal ${a.earned ? '' : 'gray'}">${medal(index, 214, !a.earned)}</div>
        <h1>${names[index]}</h1><p>${goal}</p>
        ${
          a.earned
            ? `<b class="mint">${fullDate(a.day)} 获得</b>
          ${button('查看当天记录', 'pill keybg', () => open('drill', { first: a.day, last: a.day, title: fullDate(a.day) }))}`
            : `<div class="slab achieve"><div class="row"><b>${a.value} / ${a.goal} ${unit}</b>
          <small>还差 ${a.goal - a.value} ${unit}</small></div><div class="track">
          <div class="best" style="width:${(100 * a.value) / a.goal}%"></div></div></div>
          ${button('回到节拍器', 'pill pri', () => api.close())}`
        }
        </div>`
      )
    }
    function preferences() {
      return (
        header('记录设置') +
        `<div class="content prefs">
        <div class="slab">${button(
          `<b>自动记录练习</b><div class="toggle ${state.enabled ? '' : 'off'}"></div>`,
          'row',
          () => commit(api.enable(!state.enabled), () => render()),
          { role: 'switch', pressed: state.enabled },
        )}</div>
        <p>连续播放满 1 分钟，停止后自动保存。更改从下一次练习生效，关闭后仍可查看已有记录。</p>
        <div class="section dateline">本机数据</div>
        <div class="slab"><div class="row"><b>练习记录</b><small>${records.length} 次</small></div>
        ${button(I('trash', 18) + '清空记录', 'flex gap rose', records.length ? () => open('clear') : null)}</div>
        <p>记录保存在本机，只保存练习时间、速度和节拍设置，不录制声音。</p></div>`
      )
    }
    function confirmRemoval(record) {
      const next = library.awards(record ? records.filter((r) => r.id !== record.id) : [])
      const lost = names.filter((_, i) => awards[i].earned && !next[i].earned)
      const summary = record
        ? `${fullDate(record.day)} ${clock(record)} · ${duration(record.seconds)}`
        : `共 ${records.length} 次练习 · ${duration(library.stats(records).seconds)}`
      return (
        header('管理记录') +
        `<div class="prompt stack">
        <span class="rose">${I('trash', 36)}</span><h2>${record ? '删除这次练习？' : '清空所有练习记录？'}</h2>
        <small>${summary}</small><p>统计将重新计算。${lost.length ? `「${lost.join('」「')}」将重新锁定。` : ''}此操作无法撤销。</p>
        ${button(record ? '删除这次练习' : '清空记录', 'pill wide danger', () =>
          commit(record ? api.remove(record.id) : api.clear(), () => tab('history')),
        )}
        ${button('取消', 'labelkey', back)}</div>`
      )
    }
    function render(scroll = 0) {
      handlers = []
      state = api.read()
      records = [...state.records].sort((a, b) => b.day.localeCompare(a.day) || b.start - a.start)
      months = [...new Set(records.map((r) => r.day.slice(0, 7)))]
      now = today()
      awards = library.awards(records)
      const { page, data } = stack.at(-1)
      let html
      if (main.includes(page)) {
        const settings = button(I('sliders', 20), 'circle', () => open('preferences'), {
          label: '记录设置',
        })
        html = header('练习手记', settings, true) + { history, stats, badges: collection }[page]()
      } else if (page === 'preferences') html = preferences()
      else if (page === 'clear') html = confirmRemoval()
      else if (page === 'award') html = award(data)
      else if (page === 'months') html = monthPicker()
      else if (page === 'drill') html = drill(data)
      else {
        const record = records.find((r) => r.id === data)
        if (!record) return tab('history')
        html = page === 'remove' ? confirmRemoval(record) : detail(record)
      }
      root.innerHTML = html + '<div role="alert"></div>'
      TempoUI.hydrate(root)
      scroller.scrollTop = scroll
      root.querySelector('header h2')?.focus({ preventScroll: true })
      const bars = root.querySelector('.bars')
      if (bars && period === 2) bars.scrollLeft = bars.scrollWidth
    }
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-journal]')
      if (b && root.contains(b)) handlers[Number(b.dataset.journal)]?.()
    })
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && stack.length > 1) {
        e.stopPropagation()
        e.preventDefault()
        back()
      }
    })
    render()
    // Keep a newly finished take visible, without replacing an open confirmation.
    return () => {
      if (main.includes(stack.at(-1).page)) render(scroller.scrollTop)
    }
  }
  globalThis.TempoJournal = { mount }
})()

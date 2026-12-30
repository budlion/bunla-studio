// One study owns its own exercise, audio graph and portable practice settings.
function sessions() {
  const modes = ['跟弹', '分轨', '声像', '进场']
  const icons = ['piano', 'review', 'headset', 'flag']
  const lessons = ['跟着亮键练一遍', '给自己留出旋律', '对照立体声位置', '提前两小节准备']
  const white = [60, 62, 64, 65, 67, 69, 71],
    letters = 'ASDFGHJ'
  const bookmarks = new Map()
  let piece = sessionStudies[0],
    local = false
  let bar = 21,
    tempo = 76,
    mode = 0,
    step = 0,
    minus = false,
    spread = true
  let ctx,
    clock,
    playing = false,
    epoch = 0,
    correct = 0,
    practice = false
  const from = () => (bar - piece.first) * 8
  const phrase = () => piece.notes.slice(from(), from() + 8)
  const note = () => piece.notes[from() + step]
  const status = (text) => {
    $('#status').textContent = text
  }

  $('.brand').insertAdjacentHTML('afterend', chips('sesSource', ['练习册', '本地分轨']))
  $main.innerHTML = `<section class="ses" aria-label="成套练习">
  <div class="sesLeft">
    <div class="sesAlbum"><figure>${harbor('lesson')}<div class="sesPrint"><span>BUNLA SESSIONS</span><span><b id="sesVol"></b></span></div></figure>
    <div class="sesTitle"><h1></h1><small></small></div>
    ${btn('sesLibrary', '换练习', 'sessions')}</div>
    <div class="sesPosition"><div class="row apart"><h3 id="sesSection"></h3><small id="sesRange"></small></div>
      ${chips('sesBars', ['21', '22', '23', '24'])}</div>
    <div class="sesPace row apart"><div><h3>练习速度</h3><small>每次调整 4 BPM</small></div>
      <div class="row">${btn('sesSlower', '慢 4 BPM', 'minus', 'round glass')}<output class="num mint" id="sesBpm" aria-live="polite"></output>${btn('sesFaster', '快 4 BPM', 'plus', 'round glass')}</div>
    </div>

  </div>
  <div class="sesDesk">
   ${chips(
     'sesTools',
     modes.map((t, i) => ic(icons[i]) + t),
   )}
   <article class="surface">
    <div class="row apart sesTop">
     <div><div class="eyebrow" id="sesHere"></div><h2 id="sesLesson"></h2></div>
     ${btn('restart', '从头练习', 'repeat', 'round glass')}
    </div>
    <div id="sesStage"></div>
    <div class="row wrap" id="sesCountOptions" hidden>
      <div id="sesClick"></div><small>调整仅用于下一次预备拍</small>
    </div>
    <div class="line row apart sesBottom">
      <div class="row">${btn('sesRun', '播放本小节', 'play', 'round fill lg')}<div><b id="readout"></b><div class="beatDots" aria-hidden="true">${times(8, () => '<i></i>')}</div></div></div>
      ${btn('sesNext', '下一步', 'arrow', 'pill glass')}
    </div>
    <p class="sub" id="status" role="status"></p>
   </article>
  </div>
     <div class="row wrap book">${btn('openStudy', '打开进度', null, 'pill glass')}${btn('saveStudy', '保存进度')}${btn('sesExport', '导出', 'send')}
    <input type="file" accept=".bunlasession,.json" id="studyFile" hidden></div>
 </section>
 <section id="sesLocal" aria-label="本地分轨" hidden></section>`
  let clickSettings
  const clickPanel = globalThis.BunlaClick.mount($('#sesClick'), {
    language: () => 'zh',
    onChange(settings) {
      clickSettings = settings
    },
  })
  $('#sesSource').setAttribute('aria-label', '练习来源')
  $('#sesBars').setAttribute('aria-label', '选择小节')
  const mixer = sessionStems(() => {
    audio()
    return ctx
  }, keyboard('stemKeyboard'))
  bindKeyboard('#stemKeyboard')
  onChoice('#sesSource', (i) => {
    if (!!i === local) return
    pauseView()
    $('#msg').hidden = true
    local = !!i
    $('#sesLocal').hidden = !local
    $('.ses').hidden = local
  })
  $('#sesTools').setAttribute('aria-label', '练习方式')
  function audio() {
    if (!clock) {
      const Context = window.AudioContext || window.webkitAudioContext
      if (!Context) throw new Error('audio unavailable')
      ctx = new Context()
      clock = new SessionClock(ctx)
      ctx.onstatechange = () => {
        if (ctx.state !== 'running' && local) mixer.interrupt()
        else if (ctx.state !== 'running' && playing) {
          stop()
          status('播放已中断。检查声音输出后再点播放。')
        }
      }
    }
    return clock
  }
  function failed(err, token) {
    if (token !== epoch) return
    stop()
    if (local) tell('无法演奏。请检查浏览器音频权限。')
    else status('无法播放。请检查浏览器音频权限，也可以照谱练习。')
  }
  function indicator() {
    const transport = $('#sesRun')
    transport.innerHTML = ic(playing ? 'stop' : 'play')
    transport.title = transport.ariaLabel = playing ? '停止' : '播放本小节'
  }
  function paint() {
    $('#readout').textContent = `第 ${Math.floor(step / 2) + 1} 拍 · ${pitches[note()]}`
    all('.beatDots i').forEach((el, i) => el.classList.toggle('lit', i === step))
    if (mode === 0) {
      $('#sesScore').innerHTML = staff(from(), step, 0, piece.notes)
      const svg = $('#sesScore svg')
      phrase().forEach((n, i) => {
        if (n === 0)
          svg.insertAdjacentHTML('afterbegin', `<path d="M${65 + 38 * i} 108h26" stroke="#e2dfff"/>`)
      })
      all('#sesKeyboard button').forEach((el) =>
        el.classList.toggle('pressed', +el.dataset.midi === white[note()]),
      )
      $('#sesPitch').textContent = practice ? `跟弹 · ${correct} / 8` : '逐音练习'
    } else if (mode === 1) {
      all('.sesLane i').forEach((el, i) => el.classList.toggle('hit', playing && i % 8 === step))
    } else if (mode === 3) {
      all('.sesCount i').forEach((el, i) =>
        el.classList.toggle('hit', playing && i === 8 + Math.floor(step / 2)),
      )
    }
  }
  function stop() {
    if (playing) status('播放已停止。')
    epoch++
    playing = false
    clock?.stop()
    clickPanel.setBeat(-1)
    indicator()
    all('.hit').forEach((b) => b.classList.remove('hit'))
  }
  function resetStep() {
    practice = false
    correct = 0
    step = 0
  }
  function run() {
    if (playing) {
      stop()
      paint()
      status('播放已停止。')
      return
    }
    stop()
    resetStep()
    playing = true
    indicator()
    const token = epoch
    status(
      mode === 3
        ? '准备进场…'
        : mode === 1 && minus
          ? '鼓点伴奏 · 试着自己弹出旋律。'
          : '播放中 · 再点一次即可停止。',
    )
    try {
      audio()
        .play({
          steps: phrase().map((n) => white[n]),
          tempo,
          countIn: mode === 3 ? 2 : 0,
          clickSettings,
          melody: mode !== 1 || !minus,
          backing: mode !== 0,
          spread: mode === 2 && spread,
          onCount: (left) => {
            if (token !== epoch) return
            clickPanel.setBeat((8 - left) % 4)
            $('#readout').textContent = '还有 ' + left + ' 拍'
            all('.sesCount i').forEach((el, i) => el.classList.toggle('hit', i === 8 - left))
          },
          onStep: (i) => {
            if (token === epoch) {
              step = i
              paint()
              if (mode === 3 && i === 0) {
                clickPanel.setBeat(-1)
                status('进场 · 第 ' + bar + ' 小节。')
              }
            }
          },
          onEnd: () => {
            if (token !== epoch) return
            playing = false
            indicator()
            paint()
            status('这一小节已结束。可重播、换小节或换个练法。')
          },
        })
        .catch((err) => failed(err, token))
    } catch (err) {
      failed(err, token)
    }
  }
  function key(midi, grade) {
    if (playing && mode === 0) {
      stop()
      resetStep()
    }
    const token = epoch
    try {
      audio()
        .note(midi, !local && mode === 2 && spread)
        .catch((e) => failed(e, token))
    } catch (err) {
      failed(err, token)
      return
    }
    if (!grade) return
    if (!practice || correct === 8) {
      resetStep()
      practice = true
    }
    if (midi === white[note()]) {
      correct++
      if (correct < 8) {
        step++
        status('弹对了，接下来是 ' + pitches[note()] + '。')
      } else status('8 个音全部弹对。可以加快速度再试一遍。')
    } else status('再试一次，目标是 ' + pitches[note()] + '。')
    paint()
  }
  function keyboard(id = 'sesKeyboard') {
    return `<div class="sesKeys" id="${id}"><div class="piano" aria-label="演奏键盘">
     ${white.map((m, i) => `<button data-midi="${m}" class="white" aria-label="${pitches[i]}，按 ${letters[i]}"><b>${pitches[i]}</b></button>`).join('')}
     ${[1, 2, 4, 5, 6].map((i) => `<button data-midi="${white[i] - 1}" aria-label="升${pitches[i - 1]}" class="black" style="left:${(100 * i) / 7}%"></button>`).join('')}
    </div></div>`
  }
  function playPage() {
    $('#sesStage').innerHTML = `<div class="sesPlay well"><div id="sesScore"></div>${keyboard()}</div>
     <div class="row apart sesPlayTools"><b id="sesPitch"></b>
      <div class="row">${btn('prevNote', '前一个音', 'left', 'round glass')}${btn('nextNote', '后一个音', 'right', 'round glass')}</div>
     </div>`
    for (const [selector, delta] of [
      ['#prevNote', -1],
      ['#nextNote', 1],
    ])
      click(selector, () => {
        stop()
        practice = false
        correct = 0
        step = (step + 8 + delta) % 8
        paint()
        status('单音试听 · 跟弹从第一音开始。')
        key(white[note()], false)
      })
    status(piece.tip + ' 电脑键盘用 A S D F G H J。')
  }
  function tracks() {
    $('#sesStage').innerHTML = `<div class="sesTracks well">
    ${['旋律', '鼓点']
      .map(
        (name, i) => `<div class="sesLane"><span>${name}</span><div>
    ${times(8, (k) => `<i style="--y:${i === 0 ? 66 - piece.notes[from() + k] * 8 : k % 2 ? 54 : 26}%"></i>`)}
    </div></div>`,
      )
      .join('')}</div>
    <div class="row apart wrap"><p id="sesBand"></p><button id="sesMute" class="pill glass"></button></div>
    ${keyboard()}`
    $('.sesTracks').classList.toggle('sesMinus', minus)
    $('#sesMute').textContent = minus ? '恢复旋律' : '静音旋律'
    $('#sesMute').setAttribute('aria-pressed', String(minus))
    $('#sesBand').textContent = minus ? '自己填上主旋律' : '先听旋律与鼓点'
    click('#sesMute', () => {
      const replay = playing
      minus = !minus
      update()
      $('#sesMute').focus({ preventScroll: true })
      if (replay) run()
    })
    status('可以在伴奏上弹奏。切换旋律后从小节开头重放。')
  }
  function stereo() {
    $('#sesStage').innerHTML =
      `<div class="sesPair well"><span class="num">L</span><div><b>鼓点</b><b>琴声</b></div><span class="num">R</span></div>
    ${chips('sesMix', ['都在中央', '稍微分开'], +spread)}<p id="sesAudioTip"></p>`
    function adjust() {
      $('.sesPair').classList.toggle('sesSpread', spread)
      $('#sesAudioTip').textContent = spread ? '鼓点稍靠左，旋律稍靠右。' : '鼓点和旋律都在正中央。'
    }
    onChoice('#sesMix', (n) => {
      const replay = playing
      spread = !!n
      adjust()
      if (replay) {
        stop()
        run()
      }
    })
    adjust()
    status('建议戴耳机对比。只改变本次练习的左右位置。')
  }
  function entrance() {
    const countBar = (n) => (n > 0 ? n : '–')
    $('#sesStage').innerHTML = `<div class="sesCount well">
   ${times(3, (i) => `<div><small>${i === 2 ? '进场' : '预备'}</small><strong class="num">${countBar(bar - 2 + i)}</strong><span aria-hidden="true"><i></i><i></i><i></i><i></i></span></div>`)}
   </div><p>${bar > 2 ? '从第 ' + (bar - 2) + ' 小节数两小节' : '先数两小节'}，第 ${bar} 小节第一拍进场。</p>`
    status('点播放听 8 拍预备，然后旋律和鼓点一起进入。')
  }
  function update() {
    stop()
    $('#sesVol').textContent = 'VOL. ' + pad(sessionStudies.indexOf(piece) + 1)
    $('.sesAlbum .cover').style.filter = 'hue-rotate(' + piece.tint + 'deg)'
    $('.sesTitle h1').textContent = piece.title
    $('.sesTitle small').textContent = '原速 ' + piece.bpm + ' BPM  ·  4/4 拍'
    $('#sesSection').textContent = piece.skill
    $('#sesRange').textContent = '第 ' + piece.first + '–' + (piece.first + 3) + ' 小节'
    all('#sesBars button').forEach((el, i) => (el.textContent = piece.first + i))
    $('#sesBpm').innerHTML = tempo + '<small>BPM</small>'
    $('#sesSlower').disabled = tempo === 48
    $('#sesFaster').disabled = tempo === 120
    $('#sesHere').textContent = `第 ${bar} 小节 · ${tempo} BPM`
    $('#sesLesson').textContent = lessons[mode]
    $('#sesCountOptions').hidden = mode !== 3
    $('#sesNext').title = $('#sesNext').ariaLabel = mode === 3 ? '回到跟弹' : modes[mode + 1]
    $('#sesNext').innerHTML =
      (mode === 3 ? '回到跟弹' : modes[mode + 1]) + ic(mode === 3 ? 'repeat' : 'arrow')
    choose('#sesBars', bar - piece.first)
    choose('#sesTools', mode)
    ;[playPage, tracks, stereo, entrance][mode]()
    bindKeyboard('#sesKeyboard')
    paint()
  }
  function bindKeyboard(selector) {
    all(selector + ' button').forEach((el) => {
      const fire = () => key(+el.dataset.midi, !local && mode === 0)
      el.onpointerdown = (e) => {
        if (e.button === 0) fire()
      }
      el.onclick = (e) => {
        if (e.detail === 0) fire()
      }
    })
  }
  onChoice('#sesBars', (i) => {
    bar = piece.first + i
    resetStep()
    update()
  })
  onChoice('#sesTools', (i) => {
    mode = i
    resetStep()
    update()
  })
  click('#sesRun', run)
  click('#sesNext', () => {
    mode = (mode + 1) % 4
    resetStep()
    update()
  })
  click('#sesFaster', () => {
    tempo += 4
    update()
  })
  click('#sesSlower', () => {
    tempo -= 4
    update()
  })
  click('#restart', () => {
    resetStep()
    update()
  })
  const snapshot = () => ({ spec: piece.spec, bar, mode, tempo, minus, spread, step, correct, practice })
  function selectStudy(next, data) {
    if (piece !== next) bookmarks.set(piece.spec, snapshot())
    piece = next
    ;({ bar, mode, tempo, minus, spread, step, correct, practice } = data ||
      bookmarks.get(piece.spec) || {
        bar: piece.first,
        mode: 0,
        tempo: piece.bpm - 16,
        minus: false,
        spread: true,
        step: 0,
        correct: 0,
        practice: false,
      })
    $dlg.close()
    update()
  }
  click('#sesLibrary', () => {
    sheet(
      '选择练习',
      `<div class="sesList">${sessionStudies
        .map(
          (item, i) => `
      <button aria-pressed="${item === piece}" data-study="${item.id}">
      <span class="num">${pad(i + 1)}</span>
      <span><b>${item.title}</b><small>${item.skill} · ${item.bpm} BPM</small></span>
      <svg viewBox="0 0 78 36" aria-hidden="true">${times(8, (k) => `<rect x="${k * 10}" y="${27 - item.notes[k] * 4}" width="7" height="5" rx="2"/>`)}</svg>
      ${item === piece ? ic('check') : ''}</button>`,
        )
        .join('')}</div>
      <small>切换时保留各自的进度。关页前请分别保存。</small>`,
    )
    all('[data-study]').forEach(
      (el, i) =>
        (el.onclick = () => {
          if (piece === sessionStudies[i]) $dlg.close()
          else selectStudy(sessionStudies[i])
        }),
    )
  })
  click('#sesExport', () => sessionExports(piece, bar, tempo, white))
  click('#saveStudy', () =>
    sessionDownload(piece.title + '-' + bar + '-' + tempo + '.bunlasession', snapshot()),
  )
  click('#openStudy', () => {
    stop()
    $('#studyFile').click()
  })
  $('#studyFile').onchange = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    const id = ++epoch
    try {
      if (file.size > 4096) throw Error()
      const data = JSON.parse(await file.text())
      const next = sessionStudies.find((s) => s.spec === data.spec)
      const int = (k, a, b) => Number.isInteger(data[k]) && data[k] >= a && data[k] <= b
      if (
        !next ||
        !int('bar', next.first, next.first + 3) ||
        !int('tempo', 48, 120) ||
        data.tempo % 4 ||
        !int('mode', 0, 3) ||
        !int('step', 0, 7) ||
        !int('correct', 0, 8) ||
        ['minus', 'spread', 'practice'].some((k) => typeof data[k] !== 'boolean') ||
        (data.practice ? data.mode !== 0 || data.step !== Math.min(7, data.correct) : data.correct !== 0)
      )
        throw Error()
      if (id !== epoch) return
      sheet(
        '打开练习进度',
        `<p>${next.title} · 第 ${data.bar} 小节 · ${data.tempo} BPM · ${modes[data.mode]}</p>
       <p class="sub">将替换这首练习的进度。关闭窗口可保留当前练习。</p>${btn('restoreStudy', '从这里继续', 'play', 'pill fill')}`,
      )
      click('#restoreStudy', () => {
        selectStudy(next, data)
        status('进度已恢复。点播放可从本小节开头试听。')
      })
    } catch {
      tell('无法打开这份进度，原练习已保留。')
    }
  }
  pauseView = () => {
    stop()
    paint()
    mixer.pause()
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseView()
  })
  addEventListener('bunla-suite-pause', pauseView)
  addEventListener('pagehide', pauseView)
  shortcut = (e) => {
    if ($('dialog[open]')) return
    if (e.code === 'Space') {
      e.preventDefault()
      if (local) $('#stemPlay').click()
      else run()
    }
    if (e.code === 'Escape') {
      if (local) $('#stemStop').click()
      else pauseView()
    }
    const i = letters.indexOf(e.code.slice(3))
    if (e.code.startsWith('Key') && i >= 0 && (local ? !$('#stemDesk').hidden : mode < 2)) {
      e.preventDefault()
      key(white[i], !local && mode === 0)
    }
  }
  update()
}

// One study owns its own exercise, audio graph and portable practice settings.
function sessions() {
  const modes = ['跟弹', '分轨', '声像', '进场']
  const icons = ['piano', 'review', 'headset', 'flag']
  const lessons = ['跟着亮键练一遍', '给自己留出旋律', '对照立体声位置', '提前两小节准备']
  const white = [60, 62, 64, 65, 67, 69, 71],
    letters = 'ASDFGHJ'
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
  const from = () => ((bar - 21) * 8) % study.length
  const phrase = () => study.slice(from(), from() + 8)
  const note = () => study[from() + step]
  const status = (text) => {
    $('#status').textContent = text
  }
  const spec = 'bunla.sessions.fog.1'

  $main.innerHTML = `<section class="ses" aria-label="成套练习">
  <div class="sesLeft">
    <div class="sesAlbum"><figure>${harbor('lesson')}<div class="sesPrint"><span>BUNLA SESSIONS</span><span>VOL. 01</span></div></figure>
    <div class="sesTitle"><h1>雾港来信</h1><small>原速 92 BPM　·　4/4 拍</small></div></div>
    <div class="sesPosition"><div class="row apart"><h3>副歌</h3><small>选择小节</small></div>
      ${chips('sesBars', ['21', '22', '23', '24'])}</div>
    <div class="sesPace row apart"><div><h3>练习速度</h3><small>每次调整 4 BPM</small></div>
      <div class="row">${btn('sesSlower', '慢 4 BPM', 'minus', 'round glass')}<output class="num mint" id="sesBpm" aria-live="polite"></output>${btn('sesFaster', '快 4 BPM', 'plus', 'round glass')}</div>
    </div>
    <div class="row wrap book">${btn('openStudy', '打开进度', null, 'pill glass')}${btn('saveStudy', '保存进度', 'send', 'pill glass')}
    <input type="file" accept=".bunlasession,.json" id="studyFile" hidden></div>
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
    <div class="line row apart sesBottom">
      <div class="row">${btn('sesRun', '播放本小节', 'play', 'round fill lg')}<div><b id="readout"></b><div class="beatDots" aria-hidden="true">${times(8, () => '<i></i>')}</div></div></div>
      ${btn('sesNext', '下一步', 'arrow', 'pill glass')}
    </div>
    <p class="sub" id="status" role="status"></p>
   </article>
  </div>
 </section>`
  $('#sesBars').setAttribute('aria-label', '副歌小节')
  $('#sesTools').setAttribute('aria-label', '练习方式')
  function audio() {
    if (!clock) {
      const Context = window.AudioContext || window.webkitAudioContext
      if (!Context) throw new Error('audio unavailable')
      ctx = new Context()
      clock = new SessionClock(ctx)
      ctx.onstatechange = () => {
        if (ctx.state === 'interrupted' || (ctx.state === 'suspended' && playing)) {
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
    status('无法播放。请检查浏览器音频权限，也可以照谱练习。')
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
      $('#sesScore').innerHTML = staff(from(), step, 0)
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
    epoch++
    playing = false
    clock?.stop()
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
          melody: mode !== 1 || !minus,
          backing: mode !== 0,
          spread: mode === 2 && spread,
          onCount: (left) => {
            if (token !== epoch) return
            $('#readout').textContent = '还有 ' + left + ' 拍'
            all('.sesCount i').forEach((el, i) => el.classList.toggle('hit', i === 8 - left))
          },
          onStep: (i) => {
            if (token === epoch) {
              step = i
              paint()
              if (mode === 3 && i === 0) status('进场 · 第 ' + bar + ' 小节。')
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
        .note(midi, mode === 2 && spread)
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
  function keyboard() {
    return `<div id="sesKeyboard"><div class="piano" aria-label="演奏键盘">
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
    status('从第一个音开始，按高亮的琴键。电脑键盘用 A S D F G H J。')
  }
  function tracks() {
    $('#sesStage').innerHTML = `<div class="sesTracks well">
    ${['旋律', '鼓点']
      .map(
        (name, i) => `<div class="sesLane"><span>${name}</span><div>
    ${times(8, (k) => `<i style="--y:${i === 0 ? 66 - study[from() + k] * 8 : k % 2 ? 54 : 26}%"></i>`)}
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
    $('#sesStage').innerHTML = `<div class="sesCount well">
   ${times(3, (i) => `<div><small>${i === 2 ? '进场' : '预备'}</small><strong class="num">${bar - 2 + i}</strong><span aria-hidden="true"><i></i><i></i><i></i><i></i></span></div>`)}
   </div><p>从第 ${bar - 2} 小节数两小节，第 ${bar} 小节第一拍进场。</p>`
    status('点播放听 8 拍预备，然后旋律和鼓点一起进入。')
  }
  function update() {
    stop()
    $('#sesBpm').innerHTML = tempo + '<small>BPM</small>'
    $('#sesSlower').disabled = tempo === 48
    $('#sesFaster').disabled = tempo === 120
    $('#sesHere').textContent = `第 ${bar} 小节 · ${tempo} BPM`
    $('#sesLesson').textContent = lessons[mode]
    $('#sesNext').innerHTML = (mode === 3 ? '回到跟弹' : modes[mode + 1]) + ic(mode === 3 ? 'repeat' : 'arrow')
    choose('#sesBars', bar - 21)
    choose('#sesTools', mode)
    ;[playPage, tracks, stereo, entrance][mode]()
    all('#sesKeyboard button').forEach((el) => {
      const fire = () => key(+el.dataset.midi, mode === 0)
      el.onpointerdown = (e) => {
        if (e.button === 0) fire()
      }
      el.onclick = (e) => {
        if (e.detail === 0) fire()
      }
    })
    paint()
  }
  onChoice('#sesBars', (i) => {
    bar = 21 + i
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
  click('#saveStudy', () => {
    const data = { spec, bar, mode, tempo, minus, spread, step, correct, practice }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
    a.download = 'Sessions-' + bar + '-' + tempo + '.bunlasession'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  })
  click('#openStudy', () => {
    stop()
    $('#studyFile').click()
  })
  $('#studyFile').onchange = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    const id = epoch
    try {
      if (file.size > 4096) throw Error()
      const data = JSON.parse(await file.text())
      const int = (k, a, b) => Number.isInteger(data[k]) && data[k] >= a && data[k] <= b
      if (
        data.spec !== spec ||
        !int('bar', 21, 24) ||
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
        `<p>雾港来信 · 第 ${data.bar} 小节 · ${data.tempo} BPM · ${modes[data.mode]}</p>
       <p class="sub">将替换本页进度。关闭窗口可保留当前练习。</p>${btn('restoreStudy', '从这里继续', 'play', 'pill fill')}`,
      )
      click('#restoreStudy', () => {
        ;({ bar, mode, tempo, minus, spread, step, correct, practice } = data)
        $dlg.close()
        update()
        status('进度已恢复。点播放可从本小节开头试听。')
      })
    } catch {
      tell('无法打开这份进度，原练习已保留。')
    }
  }
  pauseView = stop
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stop()
      paint()
    }
  })
  addEventListener('pagehide', stop)
  shortcut = (e) => {
    if (e.code === 'Space') {
      e.preventDefault()
      run()
    }
    const i = letters.indexOf(e.code.slice(3))
    if (e.code.startsWith('Key') && i >= 0 && mode < 2) {
      e.preventDefault()
      key(white[i], mode === 0)
    }
  }
  update()
}

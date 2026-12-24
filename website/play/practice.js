// SPDX-License-Identifier: Apache-2.0
;(() => {
  'use strict'
  const $ = (id) => document.getElementById(id),
    api = window.BunlaPlay,
    root = $('teaching')
  const lessons = {
    keyboard: [
      [60, 'Tap C4', 'Find the lit white key and let go.'],
      [62, 'Find D4', 'Look one white key to the right of C4.'],
      [64, 'Hold E4', 'Hold the lit key for 0.45 s, then release.'],
    ],
    guitar: [
      [40, 'Pluck E2', 'Tap string 6 at the open end, before fret 1.'],
      [43, 'Find G2', 'Count to fret 3 on string 6.'],
      [76, 'Hold E5', 'Press string 1 at fret 12 for 0.45 s, then release.'],
    ],
    drums: [
      [36, 'Hit the kick', 'Tap the big drum at the bottom.'],
      [38, 'Find the snare', 'Look for the smaller drum to the left of the kick.'],
      [49, 'Hit the crash twice', 'Tap, lift and tap again within 1.5 s.'],
    ],
    guzheng: [
      [50, 'Pluck D3', 'Tap the lit string, number 16.'],
      [57, 'Find A3', 'Look for jade green string 13.'],
      [74, 'Hold D5', 'Press string 6 for 0.45 s, then release.'],
    ],
  }
  const style = document.createElement('style')
  style.textContent = `
 #teaching{display:flex;align-items:center;gap:15px;min-height:64px;border-radius:14px;margin:0 -8px 11px;padding:10px 14px;background:linear-gradient(100deg,#55517570,#29284287);box-shadow:inset 0 1px 0 #efebff10;border:1px solid #d3ceff20}
 #teaching button{height:31px;padding:0 10px;font-size:12px;border-radius:9px}
 #lessonStages,#lessonActions{display:flex;align-items:center;gap:6px}
 #lessonStages{gap:5px}#lessonStages button{border-radius:50%;width:30px;height:30px;position:relative;background:#25233d;border:1px solid #d9d3ff26;box-shadow:none;color:#d0cde6;padding:0}
 #lessonStages button.done{color:var(--mint);border-color:#7ef4d572}
 #lessonStages button[aria-pressed=true]{background:var(--mint);color:#183e39;border-color:#c6ffed;box-shadow:0 1px 5px #18252257}
 #lessonStages button.done:after{content:"✓";position:absolute;right:-4px;bottom:-4px;width:13px;height:13px;border-radius:50%;background:#202139;color:#a6f8de;font-size:10px;line-height:13px}
 #lessonStages>span{margin-right:5px;display:grid;gap:1px;color:#d6d2e9;font-size:12px;font-weight:600}
 #lessonStages small{font-size:10px;font-weight:500}
 #lessonText{min-width:0;flex:1;display:grid;gap:3px}
 #lessonTitle{font-size:14px;line-height:1.25;letter-spacing:-.05px}
 #lessonFeedback{font-size:12px;line-height:1.35;color:#d1cee6}
 #lessonFeedback[data-tone=retry]{color:#ffdab0}
 #lessonFeedback[data-tone=good],#teaching.passed #lessonTitle{color:var(--mint)}
 #teaching #lessonAction,#teaching.free #lessonFree{background:#8decd5;color:#162f32}
 #teaching #lessonFree,#teaching #lessonClear{background:none;border:0;box-shadow:none;color:#dedbee}
 #teaching #lessonClear{padding:0 6px}
 #teaching #lessonFree:hover,#teaching #lessonClear:hover{background:#ffffff14}
 #teaching.free #lessonFree:hover{background:#b2f4df}
 @media(max-width:900px){#teaching{gap:9px;padding-inline:10px}#lessonStages>span{display:none}#lessonActions{gap:3px}#teaching button{padding-inline:8px}}
 @media(max-width:730px){#teaching{display:grid;grid-template-columns:auto 1fr;gap:8px;margin-bottom:8px}#lessonText{grid-column:1/-1;grid-row:1}#lessonActions{justify-content:end;flex-wrap:wrap}#lessonStages{gap:4px}#lessonStages button{width:27px;height:27px}#teaching button{font-size:11px;padding-inline:7px}#teaching #lessonClear{padding:0 3px}#lessonTitle{font-size:13px}#lessonFeedback{font-size:11.5px}#teaching.free #lessonStages{display:none}#teaching.free #lessonActions{grid-column:1/-1;justify-content:start}}
 `
  document.head.append(style)
  root.innerHTML = `<div id="lessonStages" role="group" aria-label="Choose a drill"><span>Practice<small id="lessonCount"></small></span><button data-stage="1">1</button><button data-stage="2">2</button><button data-stage="3">3</button></div>
 <div id="lessonText" aria-live="polite" aria-atomic="true"><strong id="lessonTitle"></strong><span id="lessonFeedback"></span></div>
 <div id="lessonActions"><button id="lessonHint">Show me</button><button id="lessonAction">Next</button><button id="lessonFree">Free play</button><button id="lessonClear" aria-label="Clear all practice progress" title="Clear all practice progress"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 9a9 9 0 1 1 .7 8M3 3v6h6"/></svg></button></div>`
  root.hidden = true
  const stages = [...root.querySelectorAll('[data-stage]')],
    storage = 'bunla.play.practice.v1'
  function readProgress() {
    try {
      const p = JSON.parse(localStorage.getItem(storage))
      if (p && typeof p === 'object' && !Array.isArray(p)) return p
    } catch {}
    return {}
  }
  let progress = readProgress()
  // Keep another open Play window from restoring badges after a confirmed clear.
  window.addEventListener('storage', (event) => {
    if (event.key !== storage && event.key !== null) return
    progress = readProgress()
    if (done && !(progress[kind] & (1 << stage))) begin(0)
    else badges()
  })
  function save() {
    try {
      localStorage.setItem(storage, JSON.stringify(progress))
    } catch {}
  }
  let kind = api.instrument,
    stage = 0,
    done = false,
    free = true,
    shown = true,
    waiting = null,
    timeout = 0,
    firstHit = null
  const drill = () => lessons[window.PlayVoices[kind].layout][stage],
    feedback = (text, tone = '') => {
      $('lessonFeedback').textContent = text
      $('lessonFeedback').dataset.tone = tone
    }
  function badges() {
    const bits = Number(progress[kind]) || 0
    $('lessonCount').textContent = stages.filter((_, i) => bits & (1 << i)).length + ' / 3'
    stages.forEach((b, i) => {
      const passed = !!(bits & (1 << i))
      b.classList.toggle('done', passed)
      b.setAttribute('aria-pressed', !free && stage === i)
      b.title = i + 1 + ' · ' + lessons[window.PlayVoices[kind].layout][i][1] + (passed ? ' · Completed' : '')
      b.setAttribute('aria-label', b.title)
    })
  }
  function reset() {
    clearTimeout(timeout)
    waiting = null
    firstHit = null
  }
  function fail(reason) {
    reset()
    if (free || done) return
    feedback(reason, 'retry')
    $('lessonAction').textContent = 'Retry'
    $('lessonAction').hidden = false
  }
  const physical = () =>
    drill()[0] - 12 * Number($('octave').textContent) - Number($('transpose').textContent)
  function guide() {
    const target = window.PlayVoices[kind].layout === 'keyboard' ? physical() : drill()[0]
    const key = window.PlayVoices[kind].layout === 'keyboard' && document.querySelector('#bed [data-note="' + target + '"]')
    const missing = window.PlayVoices[kind].layout === 'keyboard' && !key && !free && !done
    api.hint(shown && !root.hidden && !done && !missing ? target : null)
    $('lessonHint').hidden = free || done || (shown && !missing)
    $('lessonHint').textContent = missing ? 'Show key' : 'Show me'
    if (free || done) return
    if (missing) {
      feedback('Outside the visible keys. Show key resets the pitch and range.', 'retry')
      return
    }
    const letter = shown && key && key.querySelector('.letter')?.textContent
    let desc = drill()[2]
    if (window.PlayVoices[kind].layout === 'keyboard' && target !== drill()[0])
      desc =
        stage === 2
          ? 'Hold for 0.45 s, then release. Pitch shift is on.'
          : 'Pitch shift is on. Follow the highlighted key.'
    feedback(desc + (letter ? '  ·  Press ' + letter : ''))
  }
  function begin(i = stage) {
    reset()
    stage = i
    done = false
    shown = stage !== 1
    root.classList.toggle('free', free)
    root.classList.remove('passed')
    $('lessonTitle').textContent = free ? 'Free play' : drill()[1]
    $('lessonAction').hidden = true
    $('lessonFree').textContent = free ? 'Practice' : 'Free play'
    if (free) feedback('Explore at your own pace. Return to practice anytime.')
    badges()
    guide()
  }
  function pass(source) {
    reset()
    done = true
    api.hint(null)
    progress[kind] = (Number(progress[kind]) || 0) | (1 << stage)
    save()
    badges()
    root.classList.add('passed')
    $('lessonTitle').textContent = '✓ ' + drill()[1] + ' · Passed'
    feedback(
      source === 'midi'
        ? 'Correct MIDI pitch. Hand position is not checked.'
        : stage === 2
          ? kind === 'drums'
            ? 'Two clear hits. Nicely timed!'
            : 'Steady hold and release!'
          : 'You found it!',
      'good',
    )
    $('lessonHint').hidden = true
    $('lessonAction').hidden = false
    $('lessonAction').textContent = stage < 2 ? 'Next' : 'Again'
  }
  stages.forEach(
    (b, i) =>
      (b.onclick = () => {
        free = false
        begin(i)
      }),
  )
  $('lessonHint').onclick = () => {
    if (window.PlayVoices[kind].layout === 'keyboard' && !document.querySelector('#bed [data-note="' + physical() + '"]')) {
      $('octave').click()
      $('transpose').click()
      if (!document.querySelector('#bed [data-note="' + drill()[0] + '"]')) {
        const a = $('anchor'),
          n = drill()[0]
        a.value = [...a.options].reverse().find((o) => +o.value <= n - 10)?.value || '0'
        a.dispatchEvent(new Event('change', { bubbles: true }))
      }
    }
    shown = true
    guide()
  }
  $('lessonAction').onclick = () => begin(done && stage < 2 ? stage + 1 : stage)
  // Practice is an explicit, session-only opt-in. Only this file reveals the
  // strip, and aria-expanded mirrors what is actually on screen.
  const toggle = $('showPractice')
  function reveal() {
    root.hidden = free || !$('rack').hidden
    toggle.setAttribute('aria-expanded', String(!root.hidden))
  }
  function setPractice(on) {
    const changed = !free !== on
    free = !on
    if (on && !$('rack').hidden) $('showFX').click()
    reveal()
    if (changed) begin()
  }
  toggle.onclick = () => setPractice(root.hidden)
  $('lessonFree').onclick = () => {
    setPractice(false)
    if ($('deck').hidden) $('showControls').click()
    toggle.focus({ preventScroll: true })
  }
  // WKWebView's default window.confirm response is Cancel. Use the same
  // accessible modal on every host, including an explicit, non-destructive default.
  const clearDialog = document.createElement('dialog')
  clearDialog.id = 'clearPractice'
  clearDialog.setAttribute('aria-labelledby', 'clearPracticeTitle')
  clearDialog.setAttribute('aria-describedby', 'clearPracticeDetail')
  clearDialog.innerHTML = `
    <h2 id="clearPracticeTitle">Clear practice progress?</h2>
    <p id="clearPracticeDetail">This removes your badges for all instruments on this device.</p>
    <p id="clearPracticeError" role="alert" hidden>Could not clear saved progress. Please try again.</p>
    <div><button id="keepProgress" autofocus>Cancel</button>
    <button id="eraseProgress">Clear progress</button></div>`
  document.body.append(clearDialog)
  $('lessonClear').setAttribute('aria-haspopup', 'dialog')
  $('lessonClear').onclick = () => {
    $('panic').click()
    $('clearPracticeError').hidden = true
    clearDialog.showModal()
  }
  $('keepProgress').onclick = () => clearDialog.close()
  $('eraseProgress').onclick = () => {
    try {
      localStorage.removeItem(storage)
    } catch {
      $('clearPracticeError').hidden = false
      return
    }
    progress = {}
    free = false
    begin(0)
    clearDialog.close()
  }
  document.addEventListener('bunla-midi-disconnect', () => {
    if (waiting?.source === 'midi' || firstHit?.source === 'midi') cancel()
  })
  document.addEventListener('bunla-rack', () => {
    cancel()
    reveal()
    if ($('rack').hidden) guide()
  })
  function cancel() {
    if (waiting || firstHit !== null) fail('Practice paused. Lift your fingers and try again.')
  }
  for (const event of ['blur', 'pagehide']) window.addEventListener(event, cancel)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel()
  })
  document.addEventListener('bunla-library-open', cancel)
  document.addEventListener('pointercancel', cancel, true)
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Escape') cancel()
    },
    true,
  )
  for (const id of ['panic', 'connect', 'typing', 'showLiveScore']) $(id).addEventListener('click', cancel, true)
  for (const id of ['channel', 'input']) $(id).addEventListener('change', cancel, true)
  for (const id of [
    'octUp',
    'octDown',
    'octave',
    'semiUp',
    'semiDown',
    'transpose',
    'count',
    'anchor',
  ]) {
    $(id).addEventListener(id === 'count' || id === 'anchor' ? 'change' : 'click', () => {
      cancel()
      if (window.PlayVoices[kind].layout === 'keyboard') guide()
    })
  }
  document.addEventListener('bunla-instrument', (e) => {
    kind = e.detail.instrument
    begin(0)
  })
  document.addEventListener('bunla-note', (e) => {
    const v = e.detail
    if (
      clearDialog.open ||
      $('library').open ||
      !$('rack').hidden ||
      free ||
      done ||
      document.hidden ||
      v.instrument !== kind
    )
      return
    const drums = kind === 'drums',
      controlled = stage === 2,
      now = performance.now()
    if (!v.velocity) {
      if (!waiting || v.id !== waiting.id) return
      const elapsed = now - waiting.start
      if (v.cancelled || v.held || api.notes.some((x) => x.id === v.id))
        return fail('Release the pedal and try a fresh tap.')
      if (controlled && !drums && elapsed < 450)
        return fail('A little longer! Hold for 0.45 s before lifting.')
      clearTimeout(timeout)
      if (controlled && drums && firstHit === null) {
        firstHit = waiting
        waiting = null
        if (now - firstHit.start >= 1500) return fail('Tap twice within 1.5 s. Try again.')
        feedback('One hit! Tap the crash once more.', 'good')
        timeout = setTimeout(
          () => fail('A little quicker! Two hits within 1.5 s.'),
          1500 - (now - firstHit.start),
        )
        return
      }
      if (controlled && drums && now - firstHit.start > 1500)
        return fail('Try two fresh hits within 1.5 s.')
      pass(v.source)
      return
    }
    if (v.source === 'pad') return fail('Try the instrument below or a MIDI input.')
    if (!['pointer', 'surface', 'typing', 'midi'].includes(v.source) || v.held || v.cancelled)
      return
    if (!api.notes.some((x) => x.id === v.id && !x.held)) return
    if (waiting || api.notes.some((x) => x.id !== v.id))
      return fail('Lift all keys and the pedal. Try one at a time.')
    if (v.midi !== drill()[0]) return fail('Try again. ' + drill()[2])
    if (firstHit !== null && now - firstHit.start > 1500)
      return fail('Try two fresh hits within 1.5 s.')
    clearTimeout(timeout)
    $('lessonAction').hidden = true
    waiting = { id: v.id, source: v.source, start: now }
    if (controlled && !drums) {
      feedback('Keep holding…')
      timeout = setTimeout(() => {
        if (waiting) {
          feedback('Now lift to finish.', 'good')
          timeout = setTimeout(() => fail('Lift and try a fresh hold.'), 6500)
        }
      }, 450)
    } else {
      feedback('Lift to finish this tap.', 'good')
      timeout = setTimeout(() => fail('Lift and try a fresh tap.'), 5000)
    }
  })
  begin(0)
  reveal()
})()

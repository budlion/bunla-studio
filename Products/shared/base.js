const $ = (s) => document.querySelector(s),
  all = (s) => Array.from(document.querySelectorAll(s))
const $main = $('main'),
  $dlg = $('dialog'),
  reduced = matchMedia('(prefers-reduced-motion: reduce)')
const paths = {
  reel: 'M3 5Q3 3 5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19Z M3 9H21 M8 3L5 9 M15 3L12 9 M21 4L19 9 M10 13L15 15.5L10 18Z',
  review: 'M2 10V14M6 5V19M10 8V16M14 3V21M18 6V18M22 10V14',
  remote: 'M9 2H15Q18 2 18 5V19Q18 22 15 22H9Q6 22 6 19V5Q6 2 9 2 M11 18H13 M10 6H14',
  sessions: 'M3 4H7Q10 4 12 6Q14 4 17 4H21V19H17Q14 19 12 21Q10 19 7 19H3Z M12 6V21',
  play: 'M6 4Q6 2 8 3L20 11Q22 12 20 13L8 21Q6 22 6 20Z',
  pause: 'M6 4h4v16H6ZM14 4h4v16h-4Z',
  close: 'M6 6l12 12M18 6 6 18',
  flag: 'M5 21V4Q8 2 13 4T21 4V14Q17 16 13 14T5 14',
  left: 'M15 6L9 12L15 18',
  right: 'M9 6L15 12L9 18',
  arrow: 'M4 12H19 M13 5L20 12L13 19',
  piano: 'M2 5H22V19H2Z M7 5V19M12 5V19M17 5V19M6 5H8V12H6Z M16 5H18V12H16Z',
  guitar: 'M2 5H22V19H2Z M2 10H22M2 14H22 M9 5V19M16 5V19M6 8h.1M13 12h.1M19 16h.1',
  stop: 'M7 5H17Q19 5 19 7V17Q19 19 17 19H7Q5 19 5 17V7Q5 5 7 5Z',
  note: 'M9 17V5L20 3V15M9 8L20 6M9 17a3 2.5 0 1 1-6 0a3 2.5 0 1 1 6 0M20 15a3 2.5 0 1 1-6 0a3 2.5 0 1 1 6 0',
  repeat: 'M17 3L21 7L17 11M21 7H8Q4 7 4 11M7 21L3 17L7 13M3 17H16Q20 17 20 13',
  timer: 'M4 20L10 3H14L20 20ZM10 16L20 6M8 16H16',
  check: 'M4 12L9 17L20 6',
  send: 'M12 15V3M7 8L12 3L17 8M5 11H3V21H21V11H19',
  info: 'M12 11V17M12 7V7.5M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0',
  wifi: 'M2 8Q12-1 22 8M5 12Q12 5 19 12M8 16Q12 12 16 16M12 20V20.3',
  undo: 'M8 4L3 9L8 14M3 9H14a6 6 0 1 1 0 12H9',
  plus: 'M12 5V19M5 12H19',
  minus: 'M5 12H19',
  reset: 'M5 10a8 8 0 1 1 2 8M5 4V10H11',
  pin: 'M6 3H18M8 3V9L5 13V15H19V13L16 9V3M12 15V22',
  star: 'M12 2L15 9L22 10L17 15L18 22L12 18L6 22L7 15L2 10L9 9Z',
  headset: 'M3 15V12a9 9 0 0 1 18 0V15M3 13H7V20H5Q3 20 3 18ZM21 13H17V20H19Q21 20 21 18Z',
  end: 'M4 7h16M4 12h12M4 17h8',
  back: 'M10 6L4 12L10 18M4 12H20',
  bubble: 'M6 4H18Q21 4 21 7V15Q21 18 18 18H10L5 21V18Q3 18 3 15V7Q3 4 6 4Z M7 9H17 M7 13H13',
}
const ic = (n) =>
  `<svg class="ic" viewBox="0 0 24 24" fill="${['play', 'pause', 'stop'].includes(n) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[n]}"/></svg>`
const btn = (id, label, icon, cls = 'pill glass') =>
  `<button id="${id}" class="${cls}" aria-label="${label}" title="${label}">${icon ? ic(icon) : ''}${cls.includes('round') ? '' : label}</button>`
const chips = (id, items, i = 0) =>
  `<div class="seg" id="${id}">${items.map((v, n) => `<button data-index="${n}" aria-pressed="${i === n}">${v}</button>`).join('')}</div>`
const click = (s, f) => ($(s).onclick = f)
const choose = (s, i) => all(s + ' button').forEach((b, n) => b.setAttribute('aria-pressed', i === n))
function onChoice(s, fn) {
  all(s + ' button').forEach(
    (b, n) =>
      (b.onclick = () => {
        choose(s, n)
        fn(n)
      }),
  )
}
const pad = (v) => String(Math.floor(v)).padStart(2, '0')
const time = (v) => pad(v / 60) + ':' + pad(v % 60) + '.' + (Math.floor(v * 10 + 1e-6) % 10)
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
let timer,
  page,
  dispose = () => {},
  shortcut = () => {},
  pauseView = () => {}
function tell(text) {
  clearTimeout(timer)
  $('#msg').hidden = false
  $('#msg').textContent = text
  timer = setTimeout(() => ($('#msg').hidden = true), 3100)
}
function sheet(title, html) {
  pauseView()
  $dlg.innerHTML = `<div class="stack"><div class="row apart"><h2 id="heading">${title}</h2>${btn('close', '关闭', 'close', 'round glass')}</div>${html}</div>`
  click('#close', () => $dlg.close())
  if (!$dlg.open) $dlg.showModal()
  $('#close').focus()
}
function eye(n, label) {
  return `<div class="eyebrow">${ic(n)}${label}</div>`
}
function seed(x) {
  return () => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 4294967296
}

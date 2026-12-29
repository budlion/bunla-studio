const tower =
  '<g><path d="M312 81L48 0H0v66L312 91Z" fill="#ffe9a6" opacity=".07"/><path d="M312 82L122 0H0v26L312 90Z" fill="#ffefba" opacity=".11"/><path d="M312 84L178 0H46L312 88Z" fill="#fff7d1" opacity=".15"/><circle cx="314" cy="86" r="25" fill="#ffe799" opacity=".09"/><circle cx="314" cy="86" r="14" fill="#fff2bd" opacity=".18"/><path d="M165 235l18-12 22-4 22-15 21-4 19-16 18-6 8-3h44l21 8 23-4 22 9 17-3v50Z" fill="#151d2d"/><path d="M183 223l22-4 11 16h-51ZM227 204l21-4 13 15-22 20h-35ZM267 184l18-6 11 18-23 39h-34ZM337 175l21 8 16 22-16 30h-26Z" fill="#243249"/><path d="M308 178l29-3 13 27-18 33h-39ZM358 183l23-4 15 23-12 33h-26Z" fill="#0d121f"/><path d="M267 184l18-6 8-3 5 5-24 10ZM227 204l21-4 5 5-21 7Z" fill="#3b4d69"/><path d="M285 178l8-3h44l10 5-13 3-43-1Z" fill="#213540"/><path d="M293 175h42l2 4h-46ZM300 96h28l-4 4h-20Z" fill="#2a364b"/><path d="M305 100h18l8 75h-34Z" fill="#f3ede3"/><path d="M303.4 115q10.6 2.5 21.2 0l1.6 15q-12.2 2.6-24.4 0ZM300.2 145q13.8 2.8 27.6 0l1.6 15q-15.4 3-30.8 0ZM305 76C305 68 309 65 314 65s9 3 9 11Z" fill="#a82648"/><path d="M305 100h10v4h-10.4ZM315 100h8l8 75h-15Z" fill="#18112e" opacity=".24"/><path d="M319 100h4l8 75h-6Z" fill="#100b21" opacity=".26"/><path d="M305 100h3l-7 75h-4Z" fill="#fff" opacity=".26"/><g fill="#ffdf7a" opacity=".24"><circle cx="311" cy="108" r="4"/><circle cx="316" cy="123" r="4"/><circle cx="311" cy="138" r="5"/></g><path d="M309 105h4v6h-4ZM314 120h4v6h-4ZM309 135h4v6h-4ZM311 175v-7a3 3 0 0 1 6 0v7ZM316 175h19l2 4h-20ZM315 96h13l-4 4h-8ZM299 93h30v3h-30ZM303 75.5h22V78h-22Z" fill="#1b2334"/><path d="M310 106h2v4h-2ZM315 121h2v4h-2ZM310 136h2v4h-2ZM312 169v-1a2 2 0 0 1 4 0v1ZM306 78h16v15h-16Z" fill="#ffdd73"/><circle cx="312.5" cy="85" r="5" fill="#fff7d1"/><path d="M319 78h3v15h-3Z" fill="#d99a38" opacity=".45"/><path d="M314 65c5 0 9 3 9 10.5h-7c0-5-1-8-2-10.5ZM305 89h18v4h-18Z" fill="#6e1732"/><circle cx="314" cy="64.5" r="1.5" fill="#a82648"/><g fill="none" stroke-linecap="round"><path d="M276 178l14-4m-13 4v3m6-5v3m6-5v3" stroke="#33435c"/><path d="M307.5 74c.5-4 2.5-6.5 5-7" stroke="#df647f"/><path d="M314 60v6M306 78v15m4-15v15m4-15v15m4-15v15m4-15v15m-16-4h16M300 88h28m-28 2.5h28M300 88v5m5-5v5m4-5v5m5-5v5m5-5v5m4-5v5m5-5v5" stroke="#1b2334"/><path d="M300 88h13" stroke="#ffe599" stroke-width=".6" opacity=".7"/><path d="M165 235h255" stroke="#c8d8e8" opacity=".45"/><path d="M168 234.4h50m34 0h58m40 0h60" stroke="#edf4fa" opacity=".55"/></g></g>'
// Vector cover for the fictional study. Use the same cove in the lesson and the share preview.
function harbor(id = 'cove') {
  const rnd = seed(3492)
  const g = (k, a, b, c) =>
    `<linearGradient id="${id + k}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset=".59" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`
  const hill = times(4, (i) => {
    const line = times(106, (j) => {
      let x = j * 4
      const y =
        161 +
        13 * i -
        15 * Math.cos(j / 8 + i * 2) -
        Math.max(0, Math.abs(x - 205) - 26) * (0.19 + i * 0.02) -
        rnd() * (i === 3 ? 6 : 2) +
        Math.sin(j / 3 + i) * 4
      return 'L' + x + ' ' + Math.round(y)
    })
    return `<path d="M0 218${line}V219H0Z" fill="${['#b18cac', '#8c71a1', '#63568d', '#3d3d72'][i]}"/>`
  })
  return `<svg class="cover" viewBox="0 0 420 332" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>
 ${g('sky', '#282553', '#976fa1', '#ffbe99') + g('water', '#846993', '#46406d', '#221f43')}
 <radialGradient id="${id}mist"><stop stop-color="#ffda9a" stop-opacity=".97"/><stop offset="1" stop-color="#efa192" stop-opacity="0"/></radialGradient>
 <linearGradient id="${id}shade" x2="0" y2="1"><stop stop-color="#221f43" stop-opacity="0"/><stop offset="1" stop-color="#221f43"/></linearGradient>
 </defs>
 <path fill="url(#${id}sky)" d="M0 0H420V216H0Z"/><ellipse fill="url(#${id}mist)" cx="166" cy="140" rx="184" ry="114"/>
 ${times(93, () => `<circle cx="${rnd() * 420}" cy="${rnd() * 120}" r="${rnd() * 0.85 + 0.2}" fill="#fff4ee" opacity=".56"/>`)}
 <circle fill="#ffe5b8" cx="164" cy="127" r="36"/>
 <g fill="#fed3b7" opacity=".38">${times(13, (n) => `<ellipse cx="${rnd() * 242}" cy="${93 + n * 5}" rx="${15 + 46 * rnd()}" ry="${rnd() * 1.9}"/>`)}</g>
 ${hill}<path d="M0 201H420V332H0Z" fill="url(#${id}water)"/>
 <g fill="#ffdfb7">${times(200, () => `<rect x="${rnd() * 419}" y="${202 + rnd() * 101}" width="${rnd() * 23 + 3}" height=".9" opacity="${rnd() * 0.29}"/>`)}
 ${times(100, (i) => `<rect x="${154 + (rnd() - 0.5) * (45 + i * 0.55)}" y="${201 + i * 0.98}" rx=".75" width="${rnd() * 28 + 2}" height="${rnd() * 1.6 + 0.55}" opacity="${rnd() * 0.6 + 0.09}"/>`)}</g>
 <path d="M0 212L51 206L76 217L97 220L109 228H0Z" fill="#2d2e54"/>
 <g stroke="#453355" stroke-linecap="round" fill="none" stroke-width="1.65"><path d="M80 109q6-1 9 4q1-6 7-7m-24 16q5-1 7 3q1-5 6-6m13-19q4-2 6 1q2-4 5-4"/></g>
 ${tower}
 <path d="M0 218H420V332H0Z" fill="url(#${id}shade)"/>
 </svg>`
}
const beat = 60 / 92,
  duration = beat * 16
// Simple, silent pitch exercise for positioning the seven white keys.
const pitches = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4']
const study = [2, 3, 4, 5, 6, 5, 4, 3, 2, 4, 3, 5, 4, 6, 5, 3, 2, 3, 5, 6, 4, 5, 3, 2]
function piano(pitch) {
  return `<div class="piano" aria-label="琴键高亮 ${pitches[pitch]}">${times(7, (i) => `<div class="white ${pitch === i ? 'pressed' : ''}"><b>${pitches[i]}</b></div>`)}${[1, 2, 4, 5, 6].map((i) => `<div class="black" style="left:${(100 * i) / 7}%"></div>`).join('')}</div>`
}
function fret(pitch) {
  const x = [1, 3, 0, 1, 3, 5, 7][pitch],
    y = pitch < 2 ? 1 : 0
  return `<div class="fret" aria-label="${y + 1} 弦 ${x} 品 ${pitches[pitch]}"><svg viewBox="0 0 368 136">
 ${times(8, (i) => `<path d="M${37 + 42 * i} 19v108" stroke="${i ? '#b69878' : '#fff4d4'}" stroke-width="${i ? 2 : 5}"/><text fill="#e3d5b6" font-size="11" x="${16 + i * 42}" y="13" text-anchor="middle">${i}</text>`)}
 ${[3, 5, 7].map((i) => `<circle cx="${16 + i * 42}" cy="75" r="5" fill="#b9b3a2"/>`).join('')}
 ${times(6, (i) => `<path d="M4 ${26 + i * 19}H364" stroke="#dfd6ca" stroke-width="${1 + i * 0.38}"/>`)}
 <rect x="${x * 42}" y="${13 + y * 19}" width="33" height="26" rx="12" fill="#8af1d5"/><text x="${16 + x * 42}" y="${31 + 19 * y}" font-weight="700" text-anchor="middle" font-size="14" fill="#171735">${pitches[pitch]}</text>
 </svg></div>`
}
function staff(from, index, phase, notes = study) {
  const x = (i) => 78 + i * 38
  const y = (i) => 108 - notes[from + i] * 9
  return `<svg class="staff" aria-hidden="true" viewBox="0 0 380 142">
 <defs><linearGradient id="frost" x1="0" x2=".4" y2="1"><stop stop-color="#fff"/><stop offset=".83" stop-color="#c9bcf3" stop-opacity=".68"/><stop offset="1" stop-color="#f2ddff"/></linearGradient><linearGradient id="halo" x2="0" y2="1"><stop stop-color="#ffce91" stop-opacity="0"/><stop offset=".5" stop-color="#ffce91" stop-opacity=".3"/><stop offset="1" stop-color="#ffce91" stop-opacity="0"/></linearGradient></defs>
 ${times(5, (i) => `<path d="M4 ${18 + 18 * i}H376" stroke="#ccc8e4" stroke-width="1.05" opacity=".62"/>`)}
 <path d="M4 18V90 M376 18V90" stroke="#d5ceeb"/>
 <g transform="translate(16,0) scale(.8,.88)" stroke="#ede8ff" stroke-linecap="round" fill="none">
 <path d="M26 82C1 82 14 47 36 62C57 78 35 110 10 94C-20 72 42 46 32 12C29-1 14 21 21 53L34 112C37 132 10 133 14 119" stroke-width="4.6"/>
 <path d="M4 77Q3 64 20 49M14 80Q10 64 26 63" stroke-width="7"/><circle fill="#ede8ff" cx="16" cy="118" r="5"/></g>
 <g class="sheet-playhead" transform="translate(${x(index + phase)},0)"><rect x="-14" width="28" height="124" fill="url(#halo)"/><path d="M0 12V112" stroke="#ffdd80" stroke-width="1.55"/><path d="M-5 4H5L0 11Z" fill="#ffdd80"/></g>
 ${times(8, (i) => `<g color="${i === index ? '#ffdf8f' : i < index ? '#99f3da' : '#d4caef'}"><path d="M${x(i) + 8} ${y(i)}V${y(i) - 40}" stroke="currentColor" stroke-width="2.1"/>${i % 2 === 0 ? `<path d="M${x(i) + 7} ${y(i) - 40}l40 ${y(i + 1) - y(i)}" stroke="currentColor" stroke-width="5"/>` : ''}<ellipse cx="${x(i)}" cy="${y(i)}" rx="9" ry="6.1" transform="rotate(-19 ${x(i)} ${y(i)})" fill="${i > index ? 'url(#frost)' : 'currentColor'}" stroke="currentColor" stroke-width="1.1" style="${i === index ? 'filter:drop-shadow(0 0 7px #ffce75)' : ''}"/></g>`)}
 </svg>`
}

// Bunla Tempo · Calibrated instruments
;(() => {
  'use strict'

  const limit = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
  const range = (n) => Array.from({ length: n }, (_, i) => i)
  const quartzScale = [
    [40, -135],
    [60, -91],
    [80, -45],
    [96, 0],
    [120, 37],
    [144, 74],
    [176, 110],
    [208, 137],
  ]
  const chronoScale = [
    [40, -135],
    [60, -92],
    [80, -47],
    [96, 0],
    [120, 33],
    [144, 71],
    [176, 99],
    [208, 135],
  ]
  const classicScale = [
    [40, 206],
    [60, 250],
    [80, 294],
    [96, 338],
    [120, 382],
    [144, 426],
    [176, 470],
    [208, 514],
  ]
  const bunnyScale = [
    [40, 355],
    [60, 385],
    [96, 459],
    [160, 547],
    [208, 586],
  ]
  const faderScale = [
    [40, -136],
    [208, 136],
  ]
  let serial = 0

  // Use the same piecewise curve for display and drag; the scales are not linear.
  function mapScale(value, points, reversed = false) {
    const from = Number(reversed),
      to = 1 - from
    const i = points.findIndex((p) => p[from] >= value)
    if (i <= 0) return points[i < 0 ? points.length - 1 : 0][to]
    const a = points[i - 1],
      b = points[i]
    return a[to] + ((value - a[from]) * (b[to] - a[to])) / (b[from] - a[from])
  }

  const faces = [
    // Isolate the hardware from the printed sample navigation and transport.
    [
      'classic.png',
      [40, 97, 432, 650],
      'M79 701L195 148Q197 133 207 130L247 112Q255 108 264 113L301 130Q310 132 313 147L402 545L420 542Q418 514 441 517Q459 521 439 548Q453 564 448 574Q437 588 425 575L408 570L437 701L415 706L411 726Q397 733 374 727L371 706H153L148 728Q125 733 108 728L106 705Z',
    ],
    [null, [0, 0, 494, 664]],
    [
      'pocket.png',
      [1065, 131, 422, 622],
      'M1104 222Q1106 157 1161 157H1389Q1448 157 1449 216L1452 663Q1450 721 1402 728H1152Q1098 726 1099 663Z',
    ],
    [
      'fader.png',
      [48, 94, 416, 654],
      'M84 151Q83 134 99 130L115 116H398L417 132Q428 134 428 150L433 685Q433 697 415 705L398 726H114L99 708Q85 705 84 690Z',
    ],
    [null, [0, 0, 560, 600]],
    [
      'bunny.png',
      [1061, 80, 436, 667],
      'M1186 228Q1137 157 1154 103Q1169 58 1212 120Q1234 149 1247 206L1276 206Q1324 113 1406 118Q1471 124 1410 184Q1374 217 1317 225Q1385 282 1320 334Q1357 371 1387 458L1393 497L1414 494Q1412 457 1448 471Q1470 481 1448 506Q1474 539 1444 542Q1421 547 1418 517L1394 520Q1398 566 1374 614Q1382 628 1380 644H1398L1417 690Q1423 706 1401 710L1386 712L1383 726H1128V712L1109 710Q1097 709 1106 688L1125 644H1144L1153 616Q1090 521 1114 463Q1144 372 1183 334Q1138 284 1186 228Z',
    ],
  ]

  // The pointer, printed graduations and interaction all use the same calibration.
  function graduations(scale, labelRadius, markRadius, size, serif = false) {
    return scale
      .map(([bpm, angle], i) => {
        const rad = (angle * Math.PI) / 180
        const x = Math.round(Math.sin(rad) * labelRadius)
        const y = Math.round(-Math.cos(rad) * labelRadius + size * 0.35)
        const next = scale[i + 1]
        const divisions = next ? (next[0] - bpm) / 4 : 1
        const marks = range(divisions)
          .map((j) => {
            const a = j ? angle + ((next[1] - angle) * j) / divisions : angle
            return `<path d="M0 -${markRadius}v${j ? 8 : 17}" transform="rotate(${a})" stroke-width="${j ? 1.8 : 3.6}"/>`
          })
          .join('')
        return `<g stroke="#39281d">${marks}</g>
        <text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="${serif ? 700 : 650}"
          font-family="${serif ? 'Georgia,serif' : 'system-ui,sans-serif'}" fill="#33271f">${bpm}</text>`
      })
      .join('')
  }

  function quartz({ css, gradient, lamp }) {
    const body =
      'M30 184Q30 33 171 27Q247 22 323 27Q464 33 464 184L475 550Q479 620 410 625Q247 635 84 625Q15 620 19 550Z'
    const sideways = 'x2="1" y2="0"'
    const grille = [-1, 1]
      .map(
        (side) => `
      <g transform="translate(${247 + 88 * side} 127) rotate(${-23 * side})">
        ${[34, 68, 93, 109, 114, 105, 87, 51]
          .map((length, i) => {
            const x = i * 14 - 49,
              y = -length / 2
            return `<path d="M${x} ${y + 2}v${length}" stroke="#fffef9" stroke-width="11"/>
            <path d="M${x} ${y}v${length}" stroke="#346357" stroke-width="10"/>
            <rect x="${x - 4}" y="${y - 2}" width="8" height="${length + 7}" rx="4" fill="${css('grille')}"/>
            <path d="M${x} ${y + 3}v${length - 5}" stroke="#214339" stroke-width="4" stroke-dasharray=".75 6.5" opacity=".78"/>`
          })
          .join('')}
      </g>`,
      )
      .join('')
    return `<defs>
      ${gradient('case', '#947359 #f5deb7 #fffada #f2deb9 #e5c9a1 #e7cda6 #fff2cc #9b7958', sideways)}
      ${gradient('enamel', '#fffef0 #fff4da #f6e9cd #f4e5c8 #f2dfbe #dfc59d', 'x2=".28" y2="1"')}
      ${gradient('grille', '#619383 #98dfc3 #7dc7af #45987d')}
      ${gradient('edge', '#948268 #feefd3 #fff8e5')}
      ${gradient('led', '#a33710 #ffb52c #ef7621')}
      ${gradient('knob', '#575450 #111115 #040308 #0f0c0d #080609', 'x2=".28" y2="1"')}
      ${gradient('knurl', '#a49e8f #4e4b48 #282523 #6c6664 #2f2924', 'x2=".6" y2=".87"')}
      ${gradient('face', '#625e55 #32302d #1c1b1c #131214', 'x2=".47" y2=".88"')}
    </defs>
    <rect x="78" y="600" width="338" height="44" rx="14" fill="${css('dark')}"/>
    <path d="${body}" transform="translate(0 9)" fill="#9f8266" stroke="#775742" stroke-width="3"/>
    <path d="${body}" fill="${css('case')}" stroke="#d4b88d" stroke-width="2"/>
    <path d="${body}" transform="translate(15 10) scale(.94 .96)" fill="${css('enamel')}" stroke="#fff8e2" stroke-width="3"/>
    <path d="M62 158Q72 62 155 53Q208 46 285 49" fill="none" stroke="#fff" stroke-width="6" opacity=".68" stroke-linecap="round"/>
    <g stroke-linecap="round">${grille}</g>
    <circle cx="247" cy="149" r="21" fill="${css('edge')}"/>
    <circle cx="247" cy="149" r="16" fill="#59281d"/>
    <circle cx="247" cy="149" r="14" fill="${css('led')}"/>
    <ellipse cx="244" cy="143" rx="7" ry="4" fill="#fffad7" opacity=".9"/>${lamp(247, 149, 12)}
    <g transform="translate(247 395)">
      ${graduations(quartzScale, 179, 145, 29)}
      <circle cy="12" r="117" fill="#5a361b" opacity=".13"/>
      <circle cy="9" r="112" fill="#4a2611" opacity=".26"/>
      <circle r="116" fill="${css('edge')}" stroke="#ac916d" stroke-width="1.5"/>
      <circle r="111" fill="${css('knob')}"/>
      <circle r="101" fill="none" stroke="${css('knurl')}" stroke-width="16" stroke-dasharray="4 4.814"/>
      <circle r="94" fill="${css('knob')}" stroke="#100d0c" stroke-width="2"/>
      <circle r="88" fill="${css('face')}" stroke="#706d66" stroke-width="1.5"/>
      <circle r="75" fill="none" stroke="#0d0b0c" stroke-width="2"/>
      <circle r="73" fill="none" stroke="#8e8980" stroke-opacity=".4"/>
      <circle r="69" fill="${css('face')}"/>
      <path d="M-55 -26Q-33 -67 9 -61" fill="none" stroke="#ece1ce" stroke-width="2" opacity=".16"/>
      <text text-anchor="middle" y="10" font-weight="700" letter-spacing="4" font-size="25" fill="#ffefd3">BPM</text>
      <path d="M-114 170H-64M64 170H114" stroke="#54856e" stroke-width="3"/>
      <text text-anchor="middle" y="181" font-size="35" fill="#396a59" font-weight="750" letter-spacing="-.8">Bunla</text>
    </g>
    <g class="tf-move">
      <path d="M247 280V339" stroke="#0e0e0f" stroke-width="16" stroke-linecap="round"/>
      <path d="M247 280V339" stroke="#b5f4d7" stroke-width="10" stroke-linecap="round"/>
      <path d="M239 277L247 264L255 277Z" fill="#285644"/>
    </g>`
  }

  function chrono({ css, gradient, lamp, screen }) {
    const base =
      'M107 342Q97 428 54 481Q22 522 59 542Q93 558 280 558Q467 558 501 542Q538 522 506 481Q463 428 453 342Z'
    const feet = [88, 390]
      .map(
        (x) => `<g transform="translate(${x} 535)">
      <rect x="5" y="27" width="72" height="16" rx="7" fill="#33242b"/>
      <rect width="82" height="36" rx="11" fill="${css('gold')}" stroke="#9d662b" stroke-width="2"/>
      <path d="M5 31H77" stroke="#684212" stroke-width="2"/></g>`,
      )
      .join('')
    return `<defs>
      ${gradient('gold', '#713916 #d99645 #ffeb9e #fff5bf #c28a4e #fdd786 #a96427 #683718', 'x2=".87" y2=".49"')}
      ${gradient('lip', '#8d531c #fee299 #b87325 #804214 #f5ba56 #fff5bc #ae671c', 'x2=".75" y2="1"')}
      ${gradient('satin', '#65558b #b9a4e4 #e5d9ff #b39edc #bda7e9 #8974b3 #645078', 'x2="1" y2=".02"')}
      ${gradient('shade', '#281b48 #726090 #d2c2ec #534274')}
      ${gradient('hand', '#163c4f #39727e #1a3f4d #102032', 'x2="1" y2="0"')}
    </defs>
    ${feet}
    <path d="${base}" transform="translate(0 9)" fill="#463456" stroke="#37213c" stroke-width="2"/>
    <path d="${base}" fill="${css('satin')}" stroke="#dfd0f4" stroke-width="2"/>
    <path d="${base}" fill="${css('shade')}" opacity=".4"/>
    <path d="M51 512Q125 536 280 536T509 512" fill="none" stroke="#f4eaff" stroke-opacity=".68" stroke-width="3"/>
    <path d="M56 529Q120 549 280 549T504 529" fill="none" stroke="#584078" stroke-width="6"/>
    <path d="M56 528Q120 548 280 548T504 528" fill="none" stroke="${css('gold')}" stroke-width="5"/>
    <g transform="translate(280 255)">
      <circle cy="14" r="234" fill="#291338" opacity=".26"/>
      <circle cy="6" r="234" fill="#764320"/>
      <circle r="234" fill="${css('gold')}" stroke="#c48b41" stroke-width="2"/>
      <circle r="225" fill="${css('lip')}" stroke="#fff1b2" stroke-width="2"/>
      <circle r="219" fill="${css('gold')}" stroke="#563318" stroke-width="3"/>
      <circle r="209" fill="${css('dial')}" stroke="#8a6137" stroke-width="3"/>
      <circle r="200" fill="none" stroke="#876342" stroke-width="1.5"/>
      ${graduations(chronoScale, 171, 140, 27, true)}
      <path d="M-64 98A117 117 0 1 1 64 98" fill="none" stroke="#a06e36" stroke-width="2"/>
      <path d="M-61 92A111 111 0 1 1 61 92" fill="none" stroke="#cbb081"/>
      <path d="M-76 -48H-25M25 -48H76" stroke="#af8d50" stroke-width="2"/>
      <path d="M-70 -43H-34M34 -43H70" stroke="#af8d50" stroke-width="1.5"/>
      <g transform="translate(0 -48)" fill="#987030">
        <ellipse cx="-8" cy="-4" rx="5" ry="13" transform="rotate(-22)"/>
        <ellipse cx="8" cy="-4" rx="5" ry="13" transform="rotate(22)"/>
      </g>
      <text y="76" font-size="19" text-anchor="middle" font-weight="650" letter-spacing="4" fill="#654115">BPM</text>
      <rect x="-56" y="88" width="112" height="61" rx="15" fill="${css('lip')}"/>
      <rect x="-51" y="93" width="102" height="51" rx="10" fill="${css('ivory')}" stroke="#4d3621" stroke-width="3"/>
      ${screen(0, 135, 46)}
      <text y="186" font-size="29" font-style="italic" text-anchor="middle" font-family="Georgia,serif" font-weight="bold" fill="#4d3318">Bunla</text>
    </g>
    <g class="tf-move">
      <path d="M272 297L275 161L280 120L285 161L288 297Z" fill="${css('hand')}" stroke="#082239" stroke-width="2"/>
      <path d="M279 228V159" stroke="#98c4c4" stroke-width="2"/>
      <circle cx="280" cy="293" r="11" fill="${css('hand')}" stroke="#102535" stroke-width="3"/>
    </g>
    <circle cx="280" cy="255" r="22" fill="${css('gold')}" stroke="#774721" stroke-width="2"/>
    <circle cx="280" cy="255" r="14" fill="${css('lip')}" stroke="#8a5719" stroke-width="2"/>
    <path d="M83 239A198 198 0 0 1 327 63Q151 95 83 239" opacity=".35" fill="#fffdf5"/>
    <path d="M471 299A199 199 0 0 1 391 418" stroke="#fffdf5" stroke-width="4" opacity=".45" fill="none"/>
    ${lamp(280, 255, 12)}`
  }

  function artwork(skin, uid) {
    const [file, bounds, clip] = faces[skin]
    const [x, y, w, h] = bounds
    const css = (id) => `url(#${uid}${id})`
    const gradient = (id, stops, direction = 'x2="0" y2="1"') =>
      `<linearGradient id="${uid}${id}" ${direction}>${stops
        .split(' ')
        .map((stop, i, a) => `<stop offset="${i / (a.length - 1)}" stop-color="${stop}"/>`)
        .join('')}</linearGradient>`
    const brass = css('brass'),
      steel = css('steel'),
      ivory = css('ivory'),
      dark = css('dark')
    const common = `<defs>
      ${
        file
          ? `<clipPath id="${uid}body"><path d="${clip}"/></clipPath>
      <image id="${uid}photo" data-tempo-art="${file}" x="${x >= 1024 ? 1024 : 0}" width="512" height="1024"/>`
          : ''
      }
      ${gradient('brass', '#754114 #e7a347 #fff4ad #ffd477 #c27d1b #ffcd5d #754013', 'x2="1" y2=".15"')}
      ${gradient('steel', '#5b5042 #ece3d9 #ffffff #aea79f #575147', 'x2="1" y2=".2"')}
      ${gradient('ivory', '#b59869 #f2e0c4 #ffeecd #f7e1c2 #e3c397 #f3dfac')}
      ${gradient('dark', '#392e28 #1f1b19 #1c1816 #151211')}
      ${gradient('lcd', '#756b50 #c9c09e #d5cbaa #aba07f')}
      ${gradient('pcb', '#211e22 #342e2e #1f1b20 #262127')}
      ${gradient('mint', '#3a6456 #8ac8a1 #e8fff0 #aadeb8 #5f977a')}
      ${gradient('white', '#90897e #eee7d8 #fffaf0 #bcb2a2 #857668')}
      <radialGradient id="${uid}dial"><stop stop-color="#fff6da"/><stop offset=".95" stop-color="#e7d8bd"/><stop offset="1" stop-color="#bdab93"/></radialGradient>
      <pattern id="${uid}lines" width="4" height="5" patternUnits="userSpaceOnUse"><path d="M0 0h4" stroke="#fcf1d9" stroke-width="1.4" opacity=".5"/><path d="M0 2h4" stroke="#1e1510" stroke-width="1.4" opacity=".6"/></pattern>
    </defs>`
    const lamp = (cx, cy, r) => `<circle class="tf-lamp" cx="${cx}" cy="${cy}" r="${r}"/>`
    const screen = (cx, cy, size) => `<g transform="translate(${cx} ${cy}) scale(.68 1)">
      <text class="tf-digit" y="0" text-anchor="middle" font-size="${size}" font-weight="600" letter-spacing="2" fill="#161509">96</text></g>`
    const controls = []
    function slider(label, area, scale, mode = 'angle', gain = -1) {
      controls.push({ label, area, scale, mode, gain })
    }
    let details
    if (skin === 0) {
      slider('推移重锤调速', [125, 157, 215, 395], classicScale, 'vertical')
      details = `
       <path d="M193 158H313L395 558H112Z" fill="#563322" stroke="#bc8554" stroke-width="3"/>
       <path d="M207 161H299L373 557H133Z" fill="${dark}" stroke="#100e11" stroke-width="8"/>
       <path d="M239 165H289L325 536H222Z" fill="${ivory}" stroke="#21170d" stroke-width="2"/>
       ${classicScale.map(([bpm, py]) => `<g fill="#2a1c11" font-size="18" font-weight="600"><path d="M242 ${py}h10" stroke="#2a1c11" stroke-width="2"/><text x="256" y="${py + 6}">${bpm}</text></g>`).join('')}
       <g class="tf-swing">
         <path d="M158 185L256 550" stroke="#19110f" stroke-width="14" stroke-linecap="round"/>
         <path d="M157 183L255 548" stroke="${steel}" stroke-width="11" stroke-linecap="round"/>
         <g class="tf-move"><g transform="rotate(-15)">
           <rect x="-22" y="-20" width="44" height="44" rx="6" fill="#26170d"/>
           <rect x="-21" y="-21" width="42" height="40" rx="5" fill="${brass}" stroke="#ffe6a2"/>
           <rect x="-20" y="-17" width="40" height="33" rx="3" fill="${css('lines')}"/>
         </g></g>
       </g>
       <circle cx="255" cy="548" r="13" fill="${brass}" stroke="#382413" stroke-width="2"/>
       <circle cx="255" cy="548" r="8" fill="#2a1a12"/>${lamp(255, 548, 7)}`
    } else if (skin === 1) {
      slider('转动滚花旋钮调速', [53, 201, 388, 388], quartzScale)
      details = quartz({ css, gradient, lamp })
    } else if (skin === 2) {
      controls.push(
        { label: '减慢 1 BPM', mode: 'step', step: -1, area: [1146, 474, 122, 98] },
        { label: '加快 1 BPM', mode: 'step', step: 1, area: [1287, 474, 122, 98] },
      )
      details = `<rect x="1155" y="262" width="243" height="143" rx="10" fill="${css('lcd')}" stroke="#352920" stroke-width="4"/>
         ${range(21)
           .map(
             (i) =>
               `<path class="tf-mark" d="M1277 272v${i % 5 ? 11 : 19}" transform="rotate(${(i - 10) * 4.7} 1277 402)" stroke="#2c2517" stroke-width="5"/>`,
           )
           .join('')}
         ${screen(1264, 390, 84)}
         <text x="1344" y="387" fill="#231f10" font-size="19" font-weight="700">BPM</text>
         ${[1225, 1278, 1330].map((cx) => `<circle cx="${cx}" cy="449" r="13" stroke="#594d49" stroke-width="1.5" fill="#271d1a"/>${lamp(cx, 449, 10)}`).join('')}`
    }
    if (skin === 3) {
      slider('转动金属旋钮调速', [272, 171, 144, 144], faderScale)
      details = `<rect x="136" y="198" width="127" height="65" rx="7" stroke="#141218" stroke-width="2" fill="${css('lcd')}"/>
        ${screen(200, 252, 55)}
        <clipPath id="${uid}knob"><circle cx="344" cy="243" r="48"/></clipPath>
        <g class="tf-move"><use href="#${uid}photo" clip-path="${css('knob')}"/></g>
        <rect x="130" y="266" width="133" height="32" rx="10" fill="${dark}"/>
        ${[151, 184, 216, 248].map((cx) => `<circle cx="${cx}" cy="281" r="7" fill="#0e0d0c"/>${lamp(cx, 281, 6)}`).join('')}
        <rect x="114" y="308" width="288" height="342" rx="15" fill="${css('pcb')}" stroke="#0f0e10" stroke-width="2"/>
        ${[161, 258, 355]
          .map((cx, i) => {
            slider(
              ['重拍音量', '普通拍音量', '细分音量'][i],
              [cx - 48, 350, 96, 294],
              [
                [0, 602],
                [1, 391],
              ],
              'gain',
              i,
            )
            return `<g transform="translate(${cx} 0)" text-anchor="middle" fill="#fff6e6" font-size="17" font-weight="650">
           <text y="333">${['ACC', 'BEAT', 'SUB'][i]}</text>
           <text class="tf-gain-text" y="352" font-size="15" fill="#dacdc0"></text>
           <path d="M0 372V620" stroke="#625b55" stroke-width="20" stroke-linecap="round"/>
           <path d="M0 372V620" stroke="#08070b" stroke-width="17" stroke-linecap="round"/>
           ${range(9)
             .map(
               (j) => `<path d="M-35 ${391 + j * 26.375}h21m28 0h21" stroke="#dbd2c4" stroke-width="2"/>`,
             )
             .join('')}
           <g class="tf-gain">
            <rect x="-27" y="-30" width="54" height="66" rx="6" fill="#110e0d"/>
            <rect x="-26" y="-33" width="52" height="65" rx="5" fill="${[brass, css('mint'), css('white')][i]}" stroke="#fff7e8" stroke-opacity=".6"/>
            <rect x="-26" y="-30" width="52" height="60" rx="4" fill="${css('lines')}"/>
            <path d="M-27 0h54" stroke="#161315" stroke-width="5"/>
           </g></g>`
          })
          .join('')}`
    }
    if (skin === 4) {
      slider('转动指针调速', [57, 32, 446, 446], chronoScale)
      details = chrono({ css, gradient, lamp, screen })
    }
    if (skin === 5) {
      slider('上下拖动黄铜领结调速', [1188, 332, 142, 280], bunnyScale, 'vertical')
      details = `
        <path d="M1221 335Q1255 325 1291 336Q1334 378 1346 517Q1346 615 1288 617H1224Q1169 614 1174 516Q1186 382 1221 335Z" fill="${css('dial')}" stroke="#95622a" stroke-opacity=".4"/>
        <rect x="1225" y="339" width="17" height="267" rx="8" fill="${brass}"/>
        <path d="M1233 347V599" stroke="#4d3016" stroke-width="7" stroke-linecap="round"/>
        ${bunnyScale
          .map(
            (
              [bpm, py],
              i,
            ) => `<text x="1280" y="${py + 5}" font-size="16" font-weight="650" fill="#41260b">${bpm}</text><path d="M1243 ${py}h31" stroke="#76491b" stroke-width="2"/>
        ${
          i === bunnyScale.length - 1
            ? ''
            : range(3)
                .map(
                  (j) =>
                    `<path d="M1243 ${py + ((j + 1) * (bunnyScale[i + 1][1] - py)) / 4}h13" stroke="#76491b" stroke-width="1.3"/>`,
                )
                .join('')
        }`,
          )
          .join('')}
        <g class="tf-move">
         <path d="M0 0Q-28-16-35-14Q-42-2-36 15Q-27 20 0 3Q26 20 36 15Q42-4 35-14Q28-17 0 0Z" fill="${brass}" stroke="#825018" stroke-width="2"/>
         <circle r="12" fill="${brass}" stroke="#663707" stroke-width="2"/>
        </g>
        <ellipse class="tf-lamp" cx="1191" cy="158" rx="13" ry="38" transform="rotate(-20 1191 158)"/>
        <ellipse class="tf-lamp" cx="1357" cy="171" rx="12" ry="39" transform="rotate(59 1357 171)"/>`
    }
    return {
      file,
      bounds,
      controls,
      svg: `<svg aria-hidden="true" class="tf-art" viewBox="${x} ${y} ${w} ${h}">
      ${common}${file ? `<use href="#${uid}photo" clip-path="${css('body')}"/>` : ''}${details}</svg>`,
    }
  }

  function paintSpeed(board, skin, artworkData, bpm) {
    const one = (s) => board.querySelector(s)
    const dial = one('.tf-move')
    if (dial) {
      const position = mapScale(bpm, artworkData.controls[0].scale)
      const transform = [
        `translate(${255 + ((position - 548) * 98) / 365} ${position})`,
        `rotate(${position} 247 395)`,
        null,
        `rotate(${position + 20} 344 243)`,
        `rotate(${position} 280 255)`,
        `translate(1233 ${position})`,
      ][skin]
      dial.setAttribute('transform', transform)
    }
    if (one('.tf-digit')) one('.tf-digit').textContent = bpm
    board
      .querySelectorAll('.tf-mark')
      .forEach((tick, i) =>
        tick.setAttribute('opacity', i <= Math.round(((bpm - 40) / 168) * 20) ? 1 : 0.15),
      )
  }

  function paintGains(board, gains) {
    board
      .querySelectorAll('.tf-gain')
      .forEach((el, i) => el.setAttribute('transform', `translate(0 ${602 - gains[i] * 211})`))
    board
      .querySelectorAll('.tf-gain-text')
      .forEach((el, i) => (el.textContent = Math.round(gains[i] * 100) + '%'))
  }

  // Build each neutral position once. Keep the image data out of the HTML parser.
  const previews = new Map()
  function preview(skin) {
    if (!previews.has(skin)) {
      const data = artwork(skin, 'tf-template-')
      const template = document.createElement('template')
      template.innerHTML = data.svg
      const root = template.content
      root.firstElementChild.classList.add('tf-preview')
      paintSpeed(root, skin, data, 96)
      paintGains(root, [1, 1, 1])
      previews.set(skin, template.innerHTML)
    }
    return previews.get(skin).replaceAll('tf-template-', `tf${++serial}-`)
  }

  function mount(host, onChange) {
    const stage = document.createElement('div'),
      board = document.createElement('div')
    stage.className = 'tf-stage'
    board.className = 'tf-board'
    stage.append(board)
    host.replaceChildren(stage)
    let skin,
      state,
      artworkData,
      lastBeat = -1,
      lastSpeed,
      lastGains,
      flash
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const one = (sel) => board.querySelector(sel)
    const all = (sel) => Array.from(board.querySelectorAll(sel))

    function control(c) {
      const [x, y, w, h] = artworkData.bounds
      const [left, top, width, height] = c.area
      const step = c.mode === 'step',
        gain = c.mode === 'gain'
      const el = document.createElement(step ? 'button' : 'div')
      el.className = `tf-hit tf-${c.mode}-hit`
      el.title = c.label
      el.setAttribute('aria-label', c.label)
      Object.assign(el.style, {
        left: ((left - x) * 100) / w + '%',
        top: ((top - y) * 100) / h + '%',
        width: (width * 100) / w + '%',
        height: (height * 100) / h + '%',
      })
      // Extend adjacent touch targets outwards on compact displays.
      if (gain || step) {
        const pitch = ((gain ? 97 : 141) * 100) / w
        const center = (((gain ? 258 : 1277.5) - x) * 100) / w
        const index = gain ? c.gain - 1.5 : c.step < 0 ? -1 : 0
        const spacing = `max(44px, ${pitch}%)`
        el.style.width = spacing
        el.style.left = `calc(${center}% + ${index} * ${spacing})`
      } else {
        el.style.width = `max(44px, ${(width * 100) / w}%)`
        el.style.left = `calc(${((left - x + width / 2) * 100) / w}% - max(22px, ${(width * 50) / w}%))`
      }
      if (step || c.mode === 'angle') {
        el.style.height = `max(44px, ${(height * 100) / h}%)`
        el.style.top = `calc(${((top - y + height / 2) * 100) / h}% - max(22px, ${(height * 50) / h}%))`
      }
      board.append(el)
      if (step) {
        el.type = 'button'
        el.onclick = () => onChange({ bpm: limit(state.bpm + c.step, 40, 208) })
        return
      }
      c.el = el
      const min = gain ? 0 : 40,
        max = gain ? 100 : 208
      const value = () => (gain ? Math.round(state.gains[c.gain] * 100) : state.bpm)
      const send = (v) => {
        v = limit(Math.round(v), min, max)
        if (v === value()) return
        if (!gain) return onChange({ bpm: v })
        const gains = state.gains.slice()
        gains[c.gain] = v / 100
        onChange({ gains })
      }
      el.tabIndex = 0
      el.setAttribute('role', 'slider')
      el.setAttribute('aria-valuemin', min)
      el.setAttribute('aria-valuemax', max)
      el.setAttribute('aria-orientation', c.mode === 'angle' ? 'horizontal' : 'vertical')
      el.onkeydown = (e) => {
        const delta = e.shiftKey ? 10 : 1
        const v = value()
        const keys = {
          ArrowLeft: v - delta,
          ArrowRight: v + delta,
          ArrowUp: v + delta,
          ArrowDown: v - delta,
          Home: min,
          End: max,
          PageUp: v + 10,
          PageDown: v - 10,
        }
        if (!Object.hasOwn(keys, e.key)) return
        e.stopPropagation()
        e.preventDefault()
        send(keys[e.key])
      }
      // Relative rotary tracking avoids the dead-angle jump at six o’clock.
      let id = null,
        offset,
        prev,
        angle
      function point(e) {
        const rect = board.getBoundingClientRect()
        return [
          x + ((e.clientX - rect.left) * w) / rect.width,
          y + ((e.clientY - rect.top) * h) / rect.height,
        ]
      }
      const hub = width * 0.09
      function radial([px, py]) {
        const dx = px - left - width / 2,
          dy = py - top - height / 2
        return Math.hypot(dx, dy) < hub ? null : { dx, dy }
      }
      function turn(a, b) {
        // Sparse samples can skip the hub. Ignore any chord that cuts through it.
        const dx = b.dx - a.dx,
          dy = b.dy - a.dy
        if (dx === 0 && dy === 0) return 0
        const t = limit(-(a.dx * dx + a.dy * dy) / (dx * dx + dy * dy), 0, 1)
        if (Math.hypot(a.dx + dx * t, a.dy + dy * t) < hub) return 0
        return (Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy) * 180) / Math.PI
      }
      function move(e) {
        if (e.pointerId !== id) return
        const p = point(e)
        if (c.mode === 'angle') {
          const next = radial(p)
          if (prev != null && next != null) {
            const delta = turn(prev, next)
            if (delta && Math.abs(delta) < 110) {
              angle = limit(angle + delta, c.scale[0][1], c.scale.at(-1)[1])
              send(mapScale(angle, c.scale, true))
            }
          }
          // Discard direction through the hub. Resume from the first point outside it.
          prev = next
        } else {
          const py = p[1] - offset
          send(gain ? ((602 - py) / 211) * 100 : mapScale(py, c.scale, true))
        }
      }
      el.onpointerdown = (e) => {
        if (e.button !== 0 || !e.isPrimary || id !== null) return
        const p = point(e)
        if (c.mode === 'angle') {
          prev = radial(p)
          if (prev == null) return
          angle = mapScale(value(), c.scale)
        }
        id = e.pointerId
        el.setPointerCapture(id)
        if (c.mode !== 'angle') {
          const diff = p[1] - mapScale(gain ? value() / 100 : value(), c.scale)
          offset = Math.abs(diff) < (gain ? 34 : 20) ? diff : 0
          move(e)
        }
      }
      el.onpointermove = move
      el.onpointercancel =
        el.onlostpointercapture =
        el.onpointerup =
          (e) => {
            if (e.pointerId === id) id = null
          }
    }

    function build(index) {
      skin = index
      lastSpeed = lastGains = undefined
      lastBeat = -1
      artworkData = artwork(index, `tf${++serial}-`)
      const { file, bounds, controls, svg } = artworkData
      board.style.setProperty('--tf-ratio', bounds[2] / bounds[3])
      board.innerHTML = svg
      if (file) one('image').setAttribute('href', globalThis.TempoArt?.[file] || file)
      controls.forEach(control)
    }

    function pulse(playing, index, quiet) {
      if (!playing || index < 0) {
        clearTimeout(flash)
        all('.tf-lamp').forEach((el) => el.classList.remove('tf-lit'))
        one('.tf-swing')?.removeAttribute('transform')
        lastBeat = -1
        return
      }
      const muted = quiet || state.beat[index] === 'no'
      const lamps = all('.tf-lamp')
      const color = muted ? '#b0a3db' : state.beat[index] === 'ac' ? '#ffb244' : '#64ffe1'
      board.style.setProperty('--tf-color', color)
      lamps.forEach((el, i) => el.classList.toggle('tf-lit', skin === 5 || index % lamps.length === i))
      clearTimeout(flash)
      flash = setTimeout(() => lamps.forEach((el) => el.classList.remove('tf-lit')), 110)
      const arm = one('.tf-swing')
      if (arm && !reduced.matches) {
        arm.style.transitionDuration = `${Math.min(500, 60000 / state.bpm)}ms`
        arm.setAttribute('transform', `rotate(${index % 2 ? -2.5 : 2.5} 255 548)`)
      }
      lastBeat = index
    }

    function update(s, playing = false, currentBeat = -1, quiet = false) {
      state = s
      if (s.skin !== skin) build(s.skin)
      const gains = s.gains.join(',')
      if (lastSpeed !== s.bpm || gains !== lastGains) {
        if (lastSpeed !== s.bpm) paintSpeed(board, skin, artworkData, s.bpm)
        if (gains !== lastGains) paintGains(board, s.gains)
        artworkData.controls.forEach(({ el, gain }) => {
          if (!el) return
          const value = gain < 0 ? s.bpm : Math.round(s.gains[gain] * 100)
          el.setAttribute('aria-valuenow', value)
          el.setAttribute('aria-valuetext', value + (gain < 0 ? ' BPM' : '%'))
        })
        lastSpeed = s.bpm
        lastGains = gains
      }
      if ((playing ? currentBeat : -1) !== lastBeat) pulse(playing, currentBeat, quiet)
    }
    return {
      update,
      destroy() {
        clearTimeout(flash)
        stage.remove()
      },
    }
  }

  globalThis.TempoFace = { mount, preview }
})()

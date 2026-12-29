// Eight even notes per bar. Keep the original study and its repeated fourth bar
// unchanged so that old progress files point to the same pitches.
const sessionStudies = [
  {
    id: 'fog',
    title: '雾港来信',
    section: '副歌',
    first: 21,
    bpm: 92,
    tint: 0,
    skill: '级进与转向',
    tip: '从 E4 起步，换方向时也保持每拍两个音。',
    notes: [...study, ...study.slice(0, 8)],
  },
  {
    id: 'echo',
    title: '屋檐雨滴',
    section: '同音',
    first: 1,
    bpm: 76,
    tint: -48,
    skill: '换指重复音',
    tip: '每对相同的音换指再弹，第二个音也要清楚。',
    bars: ['11223322', '33445533', '55442233', '33221111'],
  },
  {
    id: 'stairs',
    title: '石阶回旋',
    section: '跳进',
    first: 1,
    bpm: 84,
    tint: 42,
    skill: '三度往返',
    tip: '隔一枚白键再落指，每两拍换一个位置。',
    bars: ['13243546', '57647564', '53645342', '31425331'],
  },
  {
    id: 'anchor',
    title: '潮汐坐标',
    section: '支点',
    first: 1,
    bpm: 88,
    tint: -102,
    skill: '固定低音',
    tip: '每拍先回到同一低音，后半拍只移动高音。',
    bars: ['13141514', '24252625', '35363736', '15141312'],
  },
  {
    id: 'glass',
    title: '玻璃风铃',
    section: '分解',
    first: 1,
    bpm: 96,
    tint: 94,
    skill: '分解三和弦',
    tip: '先找到三个和弦音，再从不同位置开始弹。',
    bars: ['13531535', '24642646', '75357353', '53135131'],
  },
  {
    id: 'mirror',
    title: '双桨划水',
    section: '交替',
    first: 1,
    bpm: 104,
    tint: 156,
    skill: '两手交接',
    tip: '左手弹 C4 至 E4，右手弹 F4 至 B4，交替时保持均匀。',
    bars: ['14253625', '36251426', '27362514', '35261425'],
  },
].map((s) => ({
  ...s,
  spec: 'bunla.sessions.' + s.id + '.1',
  notes: s.notes || Array.from(s.bars.join(''), (n) => Number(n) - 1),
}))

function sessionDownload(name, data) {
  const midi = data instanceof Uint8Array
  const a = document.createElement('a')
  try {
    const blob = new Blob([midi ? data : JSON.stringify(data)], {
      type: midi ? 'audio/midi' : 'application/json',
    })
    a.href = URL.createObjectURL(blob)
    a.download = name
    document.body.append(a)
    a.click()
    tell('已请求下载，请在本机确认文件。')
  } catch {
    tell('无法下载，请检查浏览器权限或可用空间。练习仍在。')
  } finally {
    a.remove()
    if (a.href) setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
}

// A single melodic track avoids interpreting the backing kit as playable keys.
function sessionScore(piece, bpm, white) {
  return {
    title: piece.title,
    bars: 4,
    bpm,
    tracks: [
      {
        name: piece.skill,
        voice: 'piano',
        volume: 0.72,
        pan: 0,
        reverb: 0.12,
        drive: 0,
        mute: false,
        solo: false,
        notes: piece.notes.map((key, i) => ({
          start: i / 2,
          duration: 0.5,
          pitch: white[key],
          velocity: i % 2 === 0 ? 92 : 78,
        })),
      },
    ],
  }
}

function sessionMidi(score) {
  // SMF 0, 480 ticks/quarter. Each release follows its attack by 240 ticks (VLQ 81 70).
  const micros = Math.round(60000000 / score.bpm)
  const title = new TextEncoder().encode(score.title)
  const track = [
    0,
    0xff,
    3,
    title.length,
    ...title,
    0,
    0xff,
    0x51,
    3,
    micros >> 16,
    (micros >> 8) & 255,
    micros & 255,
    0,
    0xff,
    0x58,
    4,
    4,
    2,
    24,
    8,
    0,
    0xc0,
    0,
  ]
  for (const { pitch, velocity } of score.tracks[0].notes)
    track.push(0, 0x90, pitch, velocity, 0x81, 0x70, 0x80, pitch, 0)
  track.push(0, 0xff, 0x2f, 0)
  return new Uint8Array([
    77,
    84,
    104,
    100,
    0,
    0,
    0,
    6,
    0,
    0,
    0,
    1,
    1,
    224,
    77,
    84,
    114,
    107,
    0,
    0,
    track.length >> 8,
    track.length & 255,
    ...track,
  ])
}

function sessionExports(piece, bar, bpm, white) {
  const score = sessionScore(piece, bpm, white)
  const name = piece.title + '-' + bpm
  const offset = (bar - piece.first) * 8
  const cue = piece.notes
    .slice(offset, offset + 8)
    .map((n) => pitches[n])
    .join(' ')
  sheet(
    '导出练习',
    `
    <div><h3>${piece.title} · ${bpm} BPM</h3>
    <p>第 ${piece.first}–${piece.first + 3} 小节的旋律。导入后从第 1 小节起算。</p></div>
    <div class="row wrap sesExports">${btn('sesJson', 'Studio JSON', 'note')}${btn('sesMidi', 'MIDI', 'piano')}</div>
    <div class="line"><h3>第 ${bar} 小节进场</h3>
    <p>${cue}</p><p class="sub">排练单保留练习册的小节号。所有文件仅含内置练习，不含本地音频。</p></div>
    ${btn('sesHandout', 'Set 排练单', 'flag')}`,
  )
  click('#sesJson', () => sessionDownload(name + '.json', score))
  click('#sesMidi', () => sessionDownload(name + '.mid', sessionMidi(score)))
  click('#sesHandout', () =>
    sessionDownload(name + '-' + bar + '.bunlaset', {
      format: 'bunla-set',
      version: 1,
      savedAt: new Date().toISOString(),
      title: piece.title,
      revision: 1,
      change: 'Sessions · ' + piece.skill,
      timed: true,
      bpm,
      bars: piece.first + 3,
      sections: [{ name: piece.section, bar: piece.first }],
      role: {
        name: '键盘',
        position: bar,
        old: null,
        action: piece.skill + ' · 第一拍进入',
        prompt: piece.tip + ' ' + cue,
      },
    }),
  )
}

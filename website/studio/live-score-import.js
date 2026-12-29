// Shared offline score import. Timing is in quarter notes. Playback uses
// the first tempo and meter; later changes are reported as warnings.
(() => {
  'use strict';
  const MAX_BYTES = 8 * 1024 * 1024,
    MAX_NOTES = 16384,
    MAX_TRACKS = 64,
    MAX_BEATS = 4096;
  // This classic script also runs in the offline Apple reader, without the
  // web engine. Keep unique non-default GM programs from engine/instruments.js.
  // Program 107 is ambiguous (pipa/guzheng). Never infer from a track name.
  const programs = new Map([
    [4, ['epiano', 21, 108]],
    [6, ['harpsichord', 29, 89]],
    [8, ['celesta', 48, 96]],
    [11, ['vibraphone', 53, 89]],
    [12, ['marimba', 36, 96]],
    [15, ['yangqin', 40, 96]],
    [19, ['organ', 24, 108]],
    [20, ['sheng', 48, 88]],
    [21, ['accordion', 41, 93]],
    [22, ['harmonica', 55, 91]],
    [24, ['nylon', 40, 88]],
    [25, ['guqin', 36, 79]],
    [27, ['guitar', 40, 88]],
    [29, ['overdrive', 40, 88]],
    [30, ['distortion', 40, 88]],
    [33, ['bass', 28, 67]],
    [40, ['violin', 55, 103]],
    [41, ['viola', 48, 93]],
    [42, ['cello', 36, 84]],
    [43, ['contrabass', 28, 67]],
    [46, ['harp', 24, 103]],
    [47, ['timpani', 38, 57]],
    [48, ['strings', 36, 96]],
    [56, ['trumpet', 52, 82]],
    [57, ['trombone', 40, 72]],
    [58, ['tuba', 28, 58]],
    [60, ['horn', 35, 77]],
    [65, ['sax', 49, 80]],
    [68, ['oboe', 58, 91]],
    [70, ['bassoon', 34, 76]],
    [71, ['clarinet', 50, 94]],
    [73, ['flute', 60, 96]],
    [77, ['xiao', 50, 84]],
    [108, ['kalimba', 48, 86]],
    [110, ['erhu', 62, 93]],
    [111, ['suona', 55, 92]],
  ]);
  function voiceFor(program, notes) {
    if (program === 'drums') return notes.every(n => n.pitch >= 35 && n.pitch <= 81) ? { voice: 'drums' } : {};
    const spec = programs.get(program);
    return spec && notes.every(n => n.pitch >= spec[1] && n.pitch <= spec[2]) ? { voice: spec[0] } : {};
  }

  function parseMidi(bytes, filename, zh) {
    const say = (en, cn) => (zh ? cn : en);
    const fail = (en, cn) => {
      throw new Error(say(en, cn));
    };
    const warnings = [];
    const warn = (en, cn) => {
      const m = say(en, cn);
      if (!warnings.includes(m)) warnings.push(m);
    };
    const corrupt = (at, en, cn) =>
      fail(
        `Invalid MIDI data at byte ${at} (${en}). Please export the file again.`,
        `MIDI 文件第 ${at} 字节处${cn}。请重新导出。`,
      );
    const tooManyTracks = () =>
      fail(`Too many tracks (limit ${MAX_TRACKS}).`, `音轨过多(上限 ${MAX_TRACKS} 条)。`);

    if (Object.prototype.toString.call(bytes) !== '[object Uint8Array]' || bytes.length === 0) {
      fail('The MIDI file is empty or unreadable.', 'MIDI 文件为空或无法读取。');
    }
    const size = bytes.length;
    if (size > MAX_BYTES) fail('The MIDI file is too large (limit 8 MiB).', 'MIDI 文件过大(上限 8 MiB)。');
    const u16 = (p) => (bytes[p] << 8) | bytes[p + 1];
    const u32 = (p) => ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
    const tag = (p) => String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
    const decoder = new TextDecoder();
    const text = (from, to) =>
      decoder
        .decode(bytes.subarray(from, Math.min(to, from + 256)))
        .replace(/[\x00-\x1f\x7f-\x9f]/g, ' ')
        .trim();

    if (size < 14 || tag(0) !== 'MThd') {
      fail('Missing standard MIDI file header.', '缺少标准 MIDI 文件头。');
    }
    const headLen = u32(4);
    if (headLen < 6 || headLen > size - 8) corrupt(4, 'bad header length', '文件头长度错误');
    const format = u16(8),
      declared = u16(10),
      division = u16(12);
    if (format > 1) {
      fail(
        `MIDI format ${format} is unsupported. Please export as format 0 or 1.`,
        `不支持 MIDI 格式 ${format}，请导出为格式 0 或 1。`,
      );
    }
    if (division & 0x8000) {
      fail(
        'SMPTE time division is unsupported. Please export with ticks per quarter note.',
        '不支持 SMPTE 时间分辨率，请以“每四分音符 tick 数”的方式导出。',
      );
    }
    if (division === 0) corrupt(12, 'zero time division', '时间分辨率为零');
    if (declared > MAX_TRACKS) tooManyTracks();

    if (!declared || (format === 0 && declared !== 1)) corrupt(10, 'invalid track count', '音轨数量错误');
    const tracks = [],
      tempos = [],
      meters = [];
    let events = 0;
    let title = '',
      noteCount = 0,
      endTick = 0;
    const parseTrack = (start, end, index) => {
      let p = start,
        tick = 0,
        status = 0,
        name = '',
        ended = false,
        hung = 0;
      const notes = [],
        open = new Map(),
        patches = new Uint8Array(16),
        banks = new Uint16Array(16),
        used = new Set();
      const need = (n) => {
        if (p + n > end) corrupt(p, 'unexpected end of track data', '音轨数据意外结束');
      };
      const varlen = () => {
        for (let i = 0, v = 0; i < 4; i++) {
          need(1);
          const b = bytes[p++];
          v = (v << 7) | (b & 0x7f);
          if (b < 0x80) return v;
        }
        return corrupt(p - 4, 'over-long variable-length value', '可变长度数值过长');
      };
      const dataByte = () => {
        need(1);
        if (bytes[p] > 0x7f) corrupt(p, 'bad data byte', '数据字节非法');
        return bytes[p++];
      };
      const malformed = () =>
        warn('A malformed tempo or time-signature event was ignored.', '已忽略格式错误的速度或拍号事件。');
      const close = (entry, at) => {
        const stop = Math.max(at, entry.tick + 1);
        if (stop > MAX_BEATS * division) {
          fail(`The notes extend past ${MAX_BEATS} beats.`, `MIDI 音符超出 ${MAX_BEATS} 拍。`);
        }
        entry.note.duration = (stop - entry.tick) / division;
        endTick = Math.max(endTick, stop);
      };
      while (p < end && !ended) {
        if (++events > 262144) fail('Too many MIDI events.', 'MIDI 事件数量超过上限。');
        tick += varlen();
        if (tick > MAX_BEATS * division) fail('MIDI exceeds 4096 beats.', 'MIDI 超过 4096 拍。');
        need(1);
        const lead = bytes[p];
        if (lead === 0xff) {
          // meta event
          p++;
          need(1);
          const type = bytes[p++],
            len = varlen();
          need(len);
          if (type === 0x03 && !name) name = text(p, p + len);
          else if (type === 0x51) {
            const us = len === 3 ? (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2] : 0;
            if (us >= 60000) tempos.push({ tick, key: us, value: Math.round(6e10 / us) / 1000 });
            else malformed();
          } else if (type === 0x58) {
            const nn = bytes[p],
              dd = bytes[p + 1];
            if (len === 4 && nn > 0 && dd <= 6 && (nn * 4) / (1 << dd) >= 0.125 && (nn * 4) / (1 << dd) <= 64)
              meters.push({ tick, key: (nn << 8) | dd, value: (nn * 4) / (1 << dd) });
            else malformed();
          }
          ended = type === 0x2f;
          if (ended && len !== 0) corrupt(p, 'bad end marker', '音轨结束标记无效');
          p += len;
          status = 0;
        } else if (lead === 0xf0 || lead === 0xf7) {
          // sysex: skip payload
          p++;
          const len = varlen();
          need(len);
          p += len;
          status = 0;
        } else {
          // channel message, possibly with running status
          if (lead >= 0x80) {
            status = lead;
            p++;
          }
          if (status < 0x80 || status >= 0xf0)
            corrupt(p, 'missing or unknown status byte', '状态字节缺失或无法识别');
          const kind = status >> 4,
            a = dataByte(),
            b = kind === 0xc || kind === 0xd ? 0 : dataByte();
          const channel = status & 15;
          if (kind === 11 && a === 0) banks[channel] = (b << 7) | (banks[channel] & 127);
          if (kind === 11 && a === 32) banks[channel] = (banks[channel] & ~127) | b;
          if (kind === 12) patches[channel] = banks[channel] ? 0 : a;
          if (kind !== 8 && kind !== 9) continue;
          const key = ((status & 15) << 7) | a,
            queue = open.get(key) || [];
          if (kind === 9 && b > 0) {
            // Only sounding notes count. A later patch cannot relabel earlier
            // notes and a multi-instrument track is never split or transposed.
            used.add(channel === 9 ? 'drums' : patches[channel]);
            if (++noteCount > MAX_NOTES)
              fail(`Too many notes (limit ${MAX_NOTES}).`, `音符过多(上限 ${MAX_NOTES} 个)。`);
            if (queue.length) {
              warn(
                'Overlapping notes of the same pitch were paired first-on, first-off.',
                '同音高的重叠音符已按“先开先关”配对。',
              );
            }
            const note = { pitch: a, start: tick / division, duration: 0, velocity: b };
            notes.push(note);
            queue.push({ note, tick });
            open.set(key, queue);
          } else if (queue.length) close(queue.shift(), tick);
          else
            warn(
              'Note-off events without a matching note-on were ignored.',
              '已忽略没有对应音符开始的音符结束事件。',
            );
        }
      }
      open.forEach((queue) =>
        queue.forEach((entry) => {
          close(entry, tick);
          hung++;
        }),
      );
      if (hung) {
        warn(
          `${hung} notes were released at the end of track ${index}.`,
          `第 ${index} 轨有 ${hung} 个音符缺少结束事件，已在音轨末尾结束。`,
        );
      }
      if (!ended) corrupt(end, 'missing end marker', '缺少音轨结束标记');
      endTick = Math.max(endTick, tick);
      if (p < end) {
        warn(
          `Ignored extra data after the end of track ${index}.`,
          `已忽略第 ${index} 轨结束标记后的额外数据。`,
        );
      }
      if (index === 1 && name) title = name;
      if (notes.length) {
        const program = used.size === 1 ? used.values().next().value : null;
        tracks.push({ name: name || say(`Track ${index}`, `音轨 ${index}`), notes, ...voiceFor(program, notes) });
      }
    };

    let pos = 8 + headLen,
      found = 0;
    while (pos < size) {
      if (size - pos < 8) {
        warn(
          `${size - pos} trailing byte(s) after the last chunk were ignored.`,
          `已忽略最后一个数据块之后的 ${size - pos} 个多余字节。`,
        );
        break;
      }
      if (++events > 262144) fail('Too many MIDI blocks.', 'MIDI 数据块数量超过上限。');
      const id = tag(pos),
        len = u32(pos + 4),
        body = pos + 8;
      if (len > size - body) corrupt(pos, 'a chunk extends past the end of the file', '数据块超出文件末尾');
      pos = body + len;
      if (id !== 'MTrk') {
        warn('Unrecognized non-track chunks were skipped.', '已跳过无法识别的非音轨数据块。');
        continue;
      }
      if (++found > MAX_TRACKS) tooManyTracks();
      parseTrack(body, pos, found);
    }
    if (found !== declared) corrupt(10, 'missing or extra tracks', '音轨数量和声明不一致');
    if (noteCount === 0) fail('The MIDI file contains no notes.', 'MIDI 文件中没有任何音符。');

    const pick = (list, fallback, en, cn) => {
      list.sort((a, b) => a.tick - b.tick);
      const first = list[0]?.tick === 0 ? list[0] : fallback;
      if (list.some((e) => e.key !== first.key)) warn(en, cn);
      return first.value;
    };
    const bpm = pick(
      tempos,
      { tick: 0, key: 500000, value: 120 },
      'Playback uses the first tempo throughout.',
      '乐谱包含变速，播放时沿用初始速度。',
    );
    const beatsPerBar = pick(
      meters,
      { tick: 0, key: (4 << 8) | 2, value: 4 },
      'Playback uses the first time signature throughout.',
      '乐谱包含变拍，播放时沿用首个拍号。',
    );
    const bars = Math.max(1, Math.ceil(endTick / division / beatsPerBar - 1e-9));
    const base = String(filename || '')
      .split(/[\\/]/)
      .pop()
      .replace(/\.(midi?|smf|kar)$/i, '')
      .trim();
    const firstMeter = meters[0]?.tick === 0 ? meters[0].key : (4 << 8) | 2;
    const meter = (firstMeter >> 8) + '/' + 2 ** (firstMeter & 255);
    return { title: title || base || say('Untitled', '未命名'), bpm, bars, beatsPerBar, meter, tracks, warnings };
  }
  function parseMusicXML(text, filename, zh) {
    const STEP_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    const ACC_SEMI = {
      'double-flat': -2,
      'flat-flat': -2,
      flat: -1,
      natural: 0,
      sharp: 1,
      'double-sharp': 2,
      'sharp-sharp': 2,
    };
    const BEAT_UNIT = {
      whole: 4,
      half: 2,
      quarter: 1,
      eighth: 0.5,
      '16th': 0.25,
      '32nd': 0.125,
      '64th': 0.0625,
    };
    const DYN_VEL = { ppp: 24, pp: 36, p: 52, mp: 68, mf: 84, f: 100, ff: 114, fff: 124 };
    const UNSAFE_TAGS = new Set(['script', 'iframe', 'object', 'embed', 'foreignobject']);
    const fail = (en, cn) => {
      throw new Error(zh ? cn : en);
    };
    const round6 = (n) => Math.round(n * 1e6) / 1e6;
    const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
    const kids = (el, name) => {
      const out = [];
      for (let n = el && el.firstChild; n; n = n.nextSibling)
        if (n.nodeType === 1 && (!name || n.localName === name)) out.push(n);
      return out;
    };
    const kid = (el, name) => kids(el, name)[0] || null;
    const txt = (el, name) => ((name ? kid(el, name) : el)?.textContent || '').trim();
    if (typeof text !== 'string' || !text.trim())
      fail('MusicXML input is empty or not a string.', 'MusicXML 输入为空或不是文本字符串。');
    if (text.length > MAX_BYTES)
      fail('MusicXML input exceeds the 8 MiB size limit.', 'MusicXML 输入超过 8 MiB 大小限制。');

    if (text.includes('\0')) fail('Invalid binary MusicXML input.', 'MusicXML 文件含有无效字符。');
    // Bound DOM creation as well as input bytes. Short, repeated tags can
    // otherwise create millions of nodes within the byte limit.
    let tags = 0;
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 60 && ++tags > 500000)
        fail('Too many XML elements.', 'XML 元素数量超过上限。');
    }
    let xml = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    if (/^PK[\x03\x05\x07]/.test(xml))
      fail(
        'Open compressed MusicXML with its .mxl extension.',
        '请使用 .mxl 扩展名打开压缩乐谱。',
      );
    const safeDoctype =
      /<!DOCTYPE\s+score-partwise\s+(?:PUBLIC\s+(?:"[^"<>\[\]]*"|'[^'<>\[\]]*')\s+(?:"[^"<>\[\]]*"|'[^'<>\[\]]*')|SYSTEM\s+(?:"[^"<>\[\]]*"|'[^'<>\[\]]*'))\s*>/i;
    const dtMatch = safeDoctype.exec(xml),
      rootIdx = xml.search(/<score-partwise(?:\s|>|\/)/i);
    if (dtMatch && (rootIdx === -1 || dtMatch.index < rootIdx))
      xml = xml.slice(0, dtMatch.index) + xml.slice(dtMatch.index + dtMatch[0].length);
    if (/<!(?:DOCTYPE|ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i.test(xml))
      fail(
        'Disallowed XML DTD or entity declarations are not permitted.',
        '不允许使用不受支持的 XML DTD 或实体声明。',
      );
    if (/<\?(?!xml(?:\s|$))/i.test(xml))
      fail(
        'External or arbitrary XML processing instructions are not permitted.',
        '不允许使用外部或任意 XML 处理指令。',
      );
    if (/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)[A-Za-z_][\w.-]*;/.test(xml))
      fail(
        'Custom or external XML entity references are not permitted.',
        '不允许使用自定义或外部 XML 实体引用。',
      );
    if (typeof DOMParser !== 'function')
      fail('DOMParser is unavailable in this runtime.', '当前运行环境不支持 DOMParser。');
    const doc = new DOMParser().parseFromString(xml, 'application/xml'),
      root = doc && doc.documentElement;
    if (!root || root.localName === 'parsererror' || doc.getElementsByTagName('parsererror').length > 0)
      fail('Malformed MusicXML document.', 'MusicXML 文档格式错误，无法解析。');
    for (let n = doc.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 10 || (n.nodeType === 7 && n.target !== 'xml'))
        fail(
          'Disallowed XML processing instruction or DOCTYPE node.',
          '文档包含不允许的 XML 处理指令或 DOCTYPE 节点。',
        );
    }
    if (root.localName !== 'score-partwise')
      fail(
        'Choose a score-partwise MusicXML file.',
        '不支持的 MusicXML 根节点，仅支持 score-partwise 格式。',
      );
    const allEls = doc.querySelectorAll('*');
    for (let i = 0; i < allEls.length; i++) {
      const tag = allEls[i].localName.toLowerCase();
      if (
        UNSAFE_TAGS.has(tag) ||
        (tag === 'include' && allEls[i].namespaceURI === 'http://www.w3.org/2001/XInclude')
      )
        fail(
          'Disallowed script or external inclusion element in XML.',
          'XML 中包含不允许的脚本或外部引用元素。',
        );
    }
    const warnings = [],
      warned = new Set();
    const warnOnce = (key, en, cn) => {
      if (!warned.has(key)) {
        warned.add(key);
        warnings.push(zh ? cn : en);
      }
    };
    // MusicXML numbers both programs and channels from one. Ignore mixed
    // parts, non-GM banks, missing references and in-score instrument changes.
    const partNames = new Map(), partPrograms = new Map();
    const number = (el, key, max) => {
      const value = txt(el, key);
      return kids(el, key).length === 1 && /^\d+$/.test(value) && +value >= 1 && +value <= max ? +value : null;
    };
    for (const sp of kids(kid(root, 'part-list'), 'score-part')) {
      const id = sp.getAttribute('id') || '';
      if (!id) continue;
      const duplicate = partNames.has(id);
      partNames.set(id, txt(sp, 'part-name') || txt(sp, 'part-abbreviation') || id);
      const instruments = kids(sp, 'midi-instrument');
      if (duplicate || instruments.length !== 1 || kids(sp, 'score-instrument').length > 1) {
        partPrograms.delete(id);
        continue;
      }
      const instrument = instruments[0];
      const declared = kid(sp, 'score-instrument');
      if (declared && declared.getAttribute('id') !== instrument.getAttribute('id')) continue;
      const channel = number(instrument, 'midi-channel', 16);
      if (kid(instrument, 'midi-channel') && !channel) continue;
      if (kid(instrument, 'midi-bank') && number(instrument, 'midi-bank', 16384) !== 1) continue;
      const program = number(instrument, 'midi-program', 128);
      if (channel === 10 || program) partPrograms.set(id, {
        id: instrument.getAttribute('id'), program: channel === 10 ? 'drums' : program - 1,
      });
    }
    const parts = kids(root, 'part');
    if (parts.length === 0) fail('MusicXML contains no parts.', 'MusicXML 不包含任何声部（part）。');
    if (parts.length > MAX_TRACKS)
      fail('MusicXML exceeds the 64-track limit.', 'MusicXML 声部数量超过 64 轨上限。');
    let firstBpm = null,
      firstMeterKey = null,
      firstBeatsPerBar = null,
      totalNotes = 0,
      scoreEnd = 0;
    const tracks = [];
    let barStarts;
    const recordTempo = (val) => {
      if (!Number.isFinite(val) || val < 1 || val > 1000) return false;
      const t = round6(val);
      if (firstBpm === null) firstBpm = t;
      else if (Math.abs(t - firstBpm) > 0.01)
        warnOnce('tempo', 'Playback uses the first tempo throughout.', '乐谱包含变速，播放时沿用初始速度。');
      return true;
    };
    const readSound = (el, setVel) => {
      const tAttr = el.getAttribute('tempo'),
        gotTempo = tAttr !== null && tAttr.trim() !== '' && recordTempo(Number(tAttr));
      const dVal = Number(el.getAttribute('dynamics'));
      if (Number.isFinite(dVal) && dVal > 0) setVel(clamp(Math.round(dVal * 0.9), 1, 127));
      return gotTempo;
    };
    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
      const part = parts[pIdx],
        partId = part.getAttribute('id') || '';
      const trackName = partNames.get(partId) || partId || (zh ? `声部 ${pIdx + 1}` : `Part ${pIdx + 1}`);
      const notes = [],
        boundaries = [0],
        openTies = new Map();
      let divisions = 1,
        curBeatsPerBar = firstBeatsPerBar || 4,
        curVelocity = 80,
        measureStart = 0;
      for (const measure of kids(part, 'measure')) {
        const measureAcc = new Map();
        let cursor = 0,
          prevCursor = 0,
          measureMax = 0;
        for (const el of kids(measure)) {
          const tag = el.localName;
          if (tag === 'attributes') {
            const divTxt = txt(el, 'divisions');
            if (divTxt !== '') {
              const d = Number(divTxt);
              if (!Number.isFinite(d) || d <= 0)
                fail('Invalid MusicXML divisions value.', 'MusicXML 的 divisions 值无效。');
              divisions = d;
            }
            const timeEl = kid(el, 'time');
            if (timeEl) {
              const b = Number(txt(timeEl, 'beats')),
                bt = Number(txt(timeEl, 'beat-type'));
              if (Number.isFinite(b) && b > 0 && Number.isFinite(bt) && bt > 0) {
                curBeatsPerBar = round6(b * (4 / bt));
                if (!(curBeatsPerBar >= 0.125 && curBeatsPerBar <= 64))
                  fail('Invalid time signature.', '拍号超出范围。');
                const mKey = `${b}/${bt}`;
                if (firstMeterKey === null) {
                  firstMeterKey = mKey;
                  firstBeatsPerBar = curBeatsPerBar;
                } else if (mKey !== firstMeterKey)
                  warnOnce(
                    'meter',
                    'The simplified score uses the initial time signature.',
                    '乐谱包含变拍，简化视图使用首个拍号。',
                  );
              }
            }
          } else if (tag === 'sound') {
            readSound(el, (v) => {
              curVelocity = v;
            });
          } else if (tag === 'direction') {
            for (const dt of kids(el, 'direction-type')) {
              for (const dc of kids(kid(dt, 'dynamics')))
                if (Object.hasOwn(DYN_VEL, dc.localName)) curVelocity = DYN_VEL[dc.localName];
            }
            let gotTempo = false;
            for (const s of kids(el, 'sound'))
              gotTempo =
                readSound(s, (v) => {
                  curVelocity = v;
                }) || gotTempo;
            for (const dt of kids(el, 'direction-type')) {
              if (gotTempo) break;
              const met = kid(dt, 'metronome'),
                unit = met && BEAT_UNIT[txt(met, 'beat-unit')],
                pm = met ? Number(txt(met, 'per-minute')) : NaN;
              if (unit && Number.isFinite(pm) && pm > 0)
                gotTempo = recordTempo(pm * unit * (2 - Math.pow(2, -kids(met, 'beat-unit-dot').length)));
            }
          } else if (tag === 'backup' || tag === 'forward') {
            const durTxt = txt(el, 'duration'),
              d = durTxt === '' ? NaN : Number(durTxt);
            if (!Number.isFinite(d) || d < 0)
              fail('Invalid backup/forward duration in MusicXML.', 'MusicXML 中 backup/forward 时值无效。');
            cursor = tag === 'backup' ? Math.max(0, cursor - d / divisions) : cursor + d / divisions;
            prevCursor = cursor;
            if (cursor > measureMax) measureMax = cursor;
          } else if (tag === 'note' && !kid(el, 'grace')) {
            const isChord = Boolean(kid(el, 'chord')),
              restEl = kid(el, 'rest'),
              durTxt = txt(el, 'duration');
            const durBeats = durTxt === '' ? (restEl ? curBeatsPerBar : NaN) : Number(durTxt) / divisions;
            if (!Number.isFinite(durBeats) || durBeats <= 0)
              fail('Invalid note duration in MusicXML.', 'MusicXML 中音符时值无效。');
            if (!isChord) {
              prevCursor = cursor;
              cursor += durBeats;
            }
            if (prevCursor + durBeats > measureMax) measureMax = prevCursor + durBeats;
            const pitchEl = !restEl && kid(el, 'pitch');
            if (!pitchEl) continue;
            const step = txt(pitchEl, 'step').toUpperCase(),
              octTxt = txt(pitchEl, 'octave'),
              oct = octTxt === '' ? NaN : Number(octTxt);
            if (!Object.hasOwn(STEP_SEMI, step) || !Number.isInteger(oct))
              fail('Invalid pitch in MusicXML.', 'MusicXML 中音高定义无效。');
            const alterTxt = txt(pitchEl, 'alter'),
              accTxt = txt(el, 'accidental').toLowerCase(),
              pitchKey = `${step}${oct}`;
            const alter =
              alterTxt !== ''
                ? Number(alterTxt)
                : Object.hasOwn(ACC_SEMI, accTxt)
                  ? (measureAcc.set(pitchKey, ACC_SEMI[accTxt]), ACC_SEMI[accTxt])
                  : measureAcc.get(pitchKey) || 0;
            if (!Number.isFinite(alter))
              fail('Invalid pitch alteration in MusicXML.', 'MusicXML 中变音记号数值无效。');
            const pitch = Math.round((oct + 1) * 12 + STEP_SEMI[step] + alter);
            if (pitch < 0 || pitch > 127) fail('Pitch outside the MIDI range.', '音高超出 MIDI 范围。');
            const voice = txt(el, 'voice') || '1',
              start = round6(measureStart + prevCursor),
              duration = round6(durBeats),
              end = round6(start + duration);
            if (!duration) fail('MusicXML note is too short.', 'MusicXML 音符时值过短。');
            if (end > MAX_BEATS + 1e-6)
              fail('MusicXML exceeds the 4096-beat length limit.', 'MusicXML 总长度超过 4096 拍上限。');
            const tieTypes = new Set(kids(el, 'tie').map((t) => t.getAttribute('type')));
            for (const nt of kids(el, 'notations'))
              for (const t of kids(nt, 'tied')) tieTypes.add(t.getAttribute('type'));
            const staff = txt(el, 'staff') || '1';
            const tieKey = `${staff}:${voice}:${pitch}`,
              prev = tieTypes.has('stop') ? openTies.get(tieKey) : null;
            if (prev && Math.abs(prev.start + prev.duration - start) <= 1e-3) {
              prev.duration = round6(prev.duration + duration);
              if (prev.start + prev.duration > MAX_BEATS + 1e-6)
                fail('MusicXML exceeds the 4096-beat length limit.', 'MusicXML 总长度超过 4096 拍上限。');
              if (!tieTypes.has('start')) openTies.delete(tieKey);
            } else {
              if (++totalNotes > MAX_NOTES)
                fail('MusicXML exceeds the 16384-note limit.', 'MusicXML 音符总数超过 16384 上限。');
              const nDyn = Number(el.getAttribute('dynamics'));
              const velocity =
                Number.isFinite(nDyn) && nDyn > 0 ? clamp(Math.round(nDyn * 0.9), 1, 127) : curVelocity;
              const noteObj = { pitch, start, duration, velocity };
              // Optional MusicXML guitar tab. The practice surface checks concert pitch
              // against standard tuning before using a string as an explicit location.
              for (const nt of kids(el, 'notations')) {
                for (const tech of kids(nt, 'technical')) {
                  const string = txt(tech, 'string'), fret = txt(tech, 'fret');
                  if (/^[1-6]$/.test(string) && /^\d{1,2}$/.test(fret) && +fret <= 22) {
                    noteObj.string = +string;
                    noteObj.fret = +fret;
                  }
                }
              }
              notes.push(noteObj);
              if (tieTypes.has('start')) openTies.set(tieKey, noteObj);
              else openTies.delete(tieKey);
            }
            if (end > scoreEnd) scoreEnd = end;
          }
        }
        const pickup = measure.getAttribute('implicit') === 'yes' || measure.getAttribute('number') === '0';
        measureStart = round6(
          measureStart + (pickup && measureMax > 0 ? measureMax : Math.max(curBeatsPerBar, measureMax)),
        );
        if (measureStart > MAX_BEATS + 1e-6)
          fail('MusicXML exceeds the 4096-beat length limit.', 'MusicXML 总长度超过 4096 拍上限。');
        boundaries.push(measureStart);
        if (measureStart > scoreEnd) scoreEnd = measureStart;
      }
      // The viewer expects the closing boundary too. Use a shared bar map
      // only when every part agrees about pickup bars and meter changes.
      if (pIdx === 0 && boundaries.length <= 32768) barStarts = boundaries;
      else if (
        barStarts &&
        (boundaries.length !== barStarts.length || boundaries.some((beat, i) => beat !== barStarts[i]))
      )
        barStarts = undefined;
      notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
      const patch = partPrograms.get(partId);
      const single = patch && !part.getElementsByTagNameNS('*', 'midi-instrument').length &&
        Array.from(part.getElementsByTagNameNS('*', 'instrument')).every(el =>
          patch.id && el.getAttribute('id') === patch.id);
      tracks.push({ name: trackName, notes, ...(single ? voiceFor(patch.program, notes) : {}) });
    }
    if (totalNotes === 0) fail('MusicXML contains no playable notes.', 'MusicXML 不包含可播放的音符。');
    const title =
      txt(kid(root, 'work'), 'work-title') ||
      txt(root, 'movement-title') ||
      (typeof filename === 'string' && filename.trim() ? filename.trim() : zh ? '未命名乐谱' : 'Untitled');
    const beatsPerBar = firstBeatsPerBar || 4;
    return {
      title,
      barStarts: barStarts?.at(-1) === scoreEnd ? barStarts : undefined,
      bpm: firstBpm || 120,
      bars: Math.max(1, Math.ceil((scoreEnd - 1e-6) / beatsPerBar)),
      beatsPerBar,
      ...(firstMeterKey ? { meter: firstMeterKey } : {}),
      tracks,
      warnings,
    };
  }

  async function unpackMXL(bytes, zh) {
    const MAX = MAX_BYTES,
      MIME = 'application/vnd.recordare.musicxml+xml';
    const fail = (en, cn) => {
      throw new Error(zh ? cn : en);
    };
    const bad = () => fail('Corrupt ZIP structure', 'ZIP 结构损坏');
    const enc = () => fail('Encrypted ZIP is not supported', '不支持加密 ZIP');
    if (!(bytes instanceof Uint8Array) || bytes.length < 22) fail('Not a ZIP file', '不是 ZIP 文件');
    if (bytes.length > MAX) fail('File exceeds 8 MiB', '文件超过 8 MiB');

    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = (o) => dv.getUint16(o, true),
      u32 = (o) => dv.getUint32(o, true);
    const utf8 = new TextDecoder('utf-8', { fatal: true });
    const text = (b) => {
      try {
        return utf8.decode(b);
      } catch {
        return fail('Text is not UTF-8', '文本不是 UTF-8');
      }
    };
    const T = new Uint32Array(256).map((_, i) => {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c;
    });
    const crc32 = (b) => {
      let c = -1;
      for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8);
      return ~c >>> 0;
    };

    // End of central directory: its comment must end exactly at EOF, so only one candidate is valid.
    let eocd = bytes.length - 22;
    const lowest = Math.max(0, eocd - 0xffff);
    while (eocd >= lowest && !(u32(eocd) === 0x06054b50 && eocd + 22 + u16(eocd + 20) === bytes.length))
      eocd--;
    if (eocd < lowest) fail('ZIP directory not found', '找不到 ZIP 目录');
    const count = u16(eocd + 10),
      cdSize = u32(eocd + 12),
      cdOff = u32(eocd + 16);
    if (
      count === 0xffff ||
      cdSize === 0xffffffff ||
      cdOff === 0xffffffff ||
      (eocd >= 20 && u32(eocd - 20) === 0x07064b50)
    )
      fail('ZIP64 is not supported', '不支持 ZIP64');
    if (u16(eocd + 4) || u16(eocd + 6) || u16(eocd + 8) !== count || cdOff + cdSize !== eocd) bad();

    // Central directory is the only trusted source of sizes and CRCs (covers data descriptors).
    if (count > 2048) bad();
    const entries = new Map();
    let p = cdOff;
    for (let i = 0; i < count; i++) {
      if (p + 46 > eocd || u32(p) !== 0x02014b50) bad();
      const nameEnd = p + 46 + u16(p + 28),
        extraEnd = nameEnd + u16(p + 30),
        next = extraEnd + u16(p + 32);
      if (next > eocd || u16(p + 34)) bad();
      const e = {
        method: u16(p + 10),
        crc: u32(p + 16),
        csize: u32(p + 20),
        usize: u32(p + 24),
        off: u32(p + 42),
      };
      if (u16(p + 8) & 0x2041) enc();
      if (e.csize === 0xffffffff || e.usize === 0xffffffff || e.off === 0xffffffff)
        fail('ZIP64 is not supported', '不支持 ZIP64');
      for (let x = nameEnd; x + 4 <= extraEnd; x += 4 + u16(x + 2))
        if (u16(x) === 1) fail('ZIP64 is not supported', '不支持 ZIP64');
      if (e.usize > MAX) fail('Entry exceeds 8 MiB', '条目超过 8 MiB');
      e.name = text(bytes.subarray(p + 46, nameEnd));
      if (!e.name || /^\/|^[a-z]:|[\\\0]|(^|\/)\.\.(\/|$)/i.test(e.name))
        fail('Unsafe entry path', '条目路径不安全');
      if (entries.has(e.name)) fail('Duplicate entry name', '条目名称重复');
      entries.set(e.name, e);
      p = next;
    }
    if (p !== eocd) bad();

    const read = async (e) => {
      if (e.off + 30 > cdOff || u32(e.off) !== 0x04034b50) bad();
      const nameEnd = e.off + 30 + u16(e.off + 26),
        start = nameEnd + u16(e.off + 28),
        end = start + e.csize;
      if (end > cdOff || u16(e.off + 8) !== e.method || text(bytes.subarray(e.off + 30, nameEnd)) !== e.name)
        bad();
      if (u16(e.off + 6) & 0x2041) enc();
      let out;
      if (e.method === 0) {
        if (e.csize !== e.usize) bad();
        out = bytes.slice(start, end);
      } else if (e.method === 8) {
        out = new Uint8Array(e.usize); // usize <= MAX, so this is the streaming cap
        let n = 0;
        if (!globalThis.DecompressionStream)
          fail('Export uncompressed MusicXML.', '请导出未压缩的 MusicXML。');
        const reader = new Blob([bytes.subarray(start, end)])
          .stream()
          .pipeThrough(new DecompressionStream('deflate-raw'))
          .getReader();
        try {
          for (let r; !(r = await reader.read()).done; ) {
            if (n + r.value.length > e.usize) throw 0;
            out.set(r.value, n);
            n += r.value.length;
          }
          if (n !== e.usize) throw 0;
        } catch {
          reader.cancel().catch(() => {});
          fail('Bad or oversized compressed data', '压缩数据损坏或超限');
        }
      } else fail('Unsupported compression method', '不支持的压缩方式');
      if (crc32(out) !== e.crc) fail('CRC mismatch', 'CRC 校验失败');
      return out;
    };

    // Read only the manifest and its selected root. The standard score parser
    // below strips the MusicXML external doctype before any XML parsing.
    const container = entries.get('META-INF/container.xml');
    if (!container || container.usize > 65536) fail('Invalid MXL container.', 'MXL 目录缺失或过大。');
    const manifest = text(await read(container));
    if (/<!DOCTYPE|<!ENTITY|<\?(?!xml\s)/i.test(manifest)) bad();
    const doc = new DOMParser().parseFromString(manifest, 'application/xml');
    if (
      doc.documentElement.localName !== 'container' ||
      doc.getElementsByTagNameNS('*', 'parsererror').length
    )
      bad();
    const roots = [...doc.getElementsByTagNameNS('*', 'rootfile')].filter(
      (r) => [MIME, 'application/vnd.recordare.musicxml'].includes(r.getAttribute('media-type') || MIME),
    );
    if (roots.length > 1)
      fail('Export one movement at a time.', '请将多个乐章分别导出后导入。');
    const rootfile = roots[0];
    const score = entries.get(rootfile?.getAttribute('full-path'));
    if (!score || score === container) fail('MusicXML rootfile not found.', '找不到 MusicXML 乐谱。');
    return read(score);
  }

  globalThis.BunlaScoreFiles = {
    async read(file, zh = false) {
      const name = String(file?.name ?? '');
      const fail = (en, cn) => {
        throw Error(zh ? cn : en);
      };
      const oversize = () => fail('Choose a file up to 8 MiB.', '请选择不超过 8 MiB 的文件。');
      if (file?.size > MAX_BYTES) oversize();
      const midi = /\.midi?$/i.test(name);
      if (!midi && !/\.(musicxml|mxl|xml)$/i.test(name))
        fail(
          'Choose MIDI or MusicXML (.xml, .musicxml, .mxl).',
          '请选择 MIDI 或 MusicXML（.xml、.musicxml、.mxl）。',
        );
      let bytes;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        fail('Unable to read the selected file.', '无法读取所选文件。');
      }
      if (bytes.byteLength > MAX_BYTES) oversize();
      if (/\.mxl$/i.test(name)) bytes = await unpackMXL(bytes, zh);
      if (midi) return parseMidi(bytes, name, zh);
      let text;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        fail('Export MusicXML as UTF-8 text.', '请将 MusicXML 导出为 UTF-8 文本。');
      }
      return parseMusicXML(text, name, zh);
    },
  };
})();

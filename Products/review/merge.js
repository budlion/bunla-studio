// Bunla Review: validate and merge review-note documents (pure logic, no DOM).
// `author` is a self-entered display label only; it is never verified and proves no identity.
// `offset` is kept only when the source note has it, so "absent" and 0 stay distinct when deduping.
const ReviewMerge = (() => {
  'use strict';
  const V1 = 'bunla-review/1', V2 = 'bunla-review/2', MAX_NOTES = 400;
  const HEX = /^[0-9a-f]{64}$/;
  const CTRL = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
  const fail = msg => { throw new Error(msg); };
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isHex = v => typeof v === 'string' && HEX.test(v);
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const isPair = p => Array.isArray(p) && p.length === 2 && isHex(p[0]) && isHex(p[1]);
  const samePair = (a, b) => Array.isArray(a) && Array.isArray(b) &&
    a.length === 2 && b.length === 2 && a[0] === b[0] && a[1] === b[1];
  const mk = (side, seconds, text, offset, author) => {
    const n = { side, seconds, text };
    if (offset !== undefined) n.offset = offset;
    n.author = author;
    return n;
  };
  const copy = n => mk(n.side, n.seconds, n.text, n.offset, n.author || '');
  const key = n => JSON.stringify([n.side, n.seconds, n.text, n.offset ?? null, n.author || '']);

  const readNote = (raw, i, doc, v2, duration) => {
    const at = `第${i + 1}条批注`;
    if (!isObj(raw)) fail(at + '无效');
    if (raw.side !== 0 && raw.side !== 1) fail(at + '的侧别无效');
    const s = raw.seconds;
    if (typeof s !== 'number' || !Number.isFinite(s) || s < 0 || s >= duration) fail(at + '的时间超出范围');
    if (typeof raw.text !== 'string' || !raw.text.trim() || raw.text.length > 240) fail(at + '的内容为空或过长');
    const off = raw.offset ?? undefined;
    if (off !== undefined &&
        !(isInt(off, -9999, 9999) && doc.base + Math.floor(s * doc.bpm / 240) + off >= 1)) {
      fail(at + '的小节偏移无效');
    }
    let author = '';
    if (v2 && raw.author !== undefined) {
      if (typeof raw.author !== 'string' || CTRL.test(raw.author)) fail(at + '的署名无效');
      author = raw.author.trim();
      if (author.length > 40) fail(at + '的署名过长');
    }
    // "+ 0" normalizes -0 to 0 so equal notes always dedupe.
    return mk(raw.side, s + 0, raw.text, off === undefined ? undefined : off + 0, author);
  };

  const read = (doc, expectedPair, duration, project) => {
    if (!Number.isFinite(duration) || duration <= 0) fail('时长无效');
    if (!isObj(doc)) fail('批注文件无效');
    const v2 = doc.format === V2;
    if (!v2 && doc.format !== V1) fail('不支持的批注格式');
    if (!isPair(doc.pair)) fail('文件配对无效');
    if (!samePair(doc.pair, expectedPair)) fail('批注不属于当前这对文件');
    if (!isInt(doc.bpm, 20, 300)) fail('速度无效');
    if (!isInt(doc.base, 1, 9999)) fail('基准小节无效');
    const proj = v2 ? doc.project : null; // legacy v1 is implicitly project-less
    if (proj !== null && !isHex(proj)) fail('项目标识无效');
    if (proj !== (project ?? null)) fail('批注不属于当前项目');
    if (!Array.isArray(doc.notes) || !doc.notes.length || doc.notes.length > MAX_NOTES) fail('批注列表无效');
    const notes = [];
    for (let i = 0; i < doc.notes.length; i++) notes.push(readNote(doc.notes[i], i, doc, v2, duration));
    return { format: doc.format, pair: [doc.pair[0], doc.pair[1]], bpm: doc.bpm, base: doc.base, project: proj, notes };
  };

  const merge = (current, incoming) => {
    const ok = d => isObj(d) && Array.isArray(d.notes);
    if (!ok(current) || !ok(incoming)) fail('批注数据无效');
    if (!samePair(current.pair, incoming.pair)) fail('文件配对不一致');
    if ((current.project ?? null) !== (incoming.project ?? null)) fail('项目不一致');
    if (current.bpm !== incoming.bpm || current.base !== incoming.base) fail('速度或基准小节不一致');
    const out = current.notes.map(copy); // existing notes keep their order and are never dropped
    const seen = new Set(out.map(key));
    for (const n of incoming.notes) {
      const k = key(n);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(copy(n));
    }
    if (out.length > MAX_NOTES) fail('批注总数超过400条');
    return out;
  };

  return { read, merge };
})();

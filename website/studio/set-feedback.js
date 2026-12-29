const SetFeedback = (() => {
  const FMT = 'bunla-set-reply/1', CAP = 100;
  const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
  const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  const reqStr = (v, max, msg) => {
    if (typeof v !== 'string' || !v.trim() || v.length > max) throw new Error(msg);
    return v;
  };
  const trimStr = (v, max, msg) => {
    if (typeof v !== 'string') throw new Error(msg);
    const s = v.trim();
    if (!s || s.length > max) throw new Error(msg);
    return s;
  };
  const checkRev = (v, msg) => {
    if (!Number.isInteger(v) || v < 1 || v > 9999) throw new Error(msg);
    return v;
  };
  const checkPos = (timed, p, msg) => {
    const ok = timed
      ? Number.isInteger(p) && p >= 1 && p <= 999
      : typeof p === 'number' && Number.isFinite(p) && p >= 0 && p <= 86400;
    if (!ok) throw new Error(msg);
    return p === 0 ? 0 : p;
  };
  const parseSheet = (sheet) => {
    if (!isObj(sheet)) throw new Error('排练单无效');
    const title = reqStr(own(sheet, 'title'), 128, '排练单标题无效');
    const revision = checkRev(own(sheet, 'revision'), '排练单版本无效');
    const timed = own(sheet, 'timed');
    if (typeof timed !== 'boolean') throw new Error('排练单计时模式无效');
    const roleObj = own(sheet, 'role');
    if (!isObj(roleObj)) throw new Error('声部信息无效');
    const role = reqStr(own(roleObj, 'name'), 128, '声部名称无效');
    const position = checkPos(timed, own(roleObj, 'position'), '声部位置无效');
    return { title, revision, timed, role, position };
  };
  const parseReply = (item) => {
    if (!isObj(item) || own(item, 'format') !== FMT) throw new Error('反馈格式无效');
    const title = reqStr(own(item, 'title'), 128, '反馈格式无效');
    const revision = checkRev(own(item, 'revision'), '反馈格式无效');
    const timed = own(item, 'timed');
    if (typeof timed !== 'boolean') throw new Error('反馈格式无效');
    const role = reqStr(own(item, 'role'), 128, '反馈格式无效');
    const position = checkPos(timed, own(item, 'position'), '反馈格式无效');
    const author = trimStr(own(item, 'author'), 40, '作者名称无效');
    const text = trimStr(own(item, 'text'), 500, '反馈内容无效');
    return { format: FMT, title, revision, timed, role, position, author, text };
  };
  const create = (sheet, author, text) => {
    const s = parseSheet(sheet);
    const a = trimStr(author, 40, '作者名称无效');
    const t = trimStr(text, 500, '反馈内容无效');
    return { format: FMT, title: s.title, revision: s.revision, timed: s.timed, role: s.role, position: s.position, author: a, text: t };
  };
  const combine = (sheet, existing, incoming) => {
    const s = parseSheet(sheet);
    if (!Array.isArray(existing) || !Array.isArray(incoming)) throw new Error('反馈列表必须是数组');
    const all = [];
    for (let i = 0; i < existing.length; i++) {
      const r = parseReply(existing[i]);
      if (r.title !== s.title || r.revision !== s.revision || r.timed !== s.timed) throw new Error('排练单版本或声部不匹配');
      all.push(r);
    }
    for (let i = 0; i < incoming.length; i++) {
      const r = parseReply(incoming[i]);
      if (r.title !== s.title || r.revision !== s.revision || r.timed !== s.timed || r.role !== s.role || r.position !== s.position) {
        throw new Error('排练单版本或声部不匹配');
      }
      all.push(r);
    }
    const seen = new Set(), out = [];
    for (const r of all) {
      const k = JSON.stringify([r.format, r.title, r.revision, r.timed, r.role, r.position, r.author, r.text]);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(r);
      if (out.length > CAP) throw new Error('最多收集 100 条反馈，本次没有添加。');
    }
    return out;
  };
  return { create, combine };
})();

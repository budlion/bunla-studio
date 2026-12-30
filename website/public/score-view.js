// score-view.js — stateless three-staff live preview. Draws only; no listeners, RAF, timers or module state.
// The canvas must be sized by CSS; the backing store is matched to it (DPR capped at 2) only when it differs.
// Paged view: each call shows the page of beats containing `beat`, so clef and octave choices stay stable per page.
const TINT = [[203, 182, 255], [255, 198, 154], [158, 240, 206]]; // lavender, apricot, mint
const STEP = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]; // pitch class -> diatonic step (sharp spelling)
// All three site arrangements are in D major. Show the key once per line.
function sharp(ctx, x, y, sp) {
  ctx.beginPath();
  for (const o of [-0.2, 0.2]) {
    ctx.moveTo(x + o * sp, y - sp * 0.83);
    ctx.lineTo(x + o * sp, y + sp * 0.83);
    ctx.moveTo(x - sp * 0.42, y + (o * 1.7 + 0.12) * sp);
    ctx.lineTo(x + sp * 0.42, y + (o * 1.7 - 0.12) * sp);
  }
  ctx.stroke();
}
const TAU = Math.PI * 2;
// Clef outlines in staff-space units: [moveX, moveY, then cubic bezier triples]. Origin = G line / F line.
const G_CLEF = [0.05, 0.35, -0.55, 0.45, -0.65, -0.55, 0.05, -0.6, 0.75, -0.65, 1.05, 0.2, 0.75, 0.65,
  0.45, 1.1, -0.5, 1.15, -0.9, 0.55, -1.35, -0.2, -0.9, -1.3, -0.2, -2.1, 0.45, -2.85, 0.8, -3.5, 0.6, -4.2,
  0.45, -4.75, -0.05, -4.8, -0.2, -4.2, -0.3, -3.4, 0.1, -0.5, 0.3, 1.7, 0.4, 2.5, -0.3, 2.8, -0.6, 2.3];
const G_DOTS = [[-0.55, 2.15, 0.24]];
const F_CLEF = [-0.8, 0.05, -0.85, -0.85, 0.9, -1.5, 0.95, -0.05, 1, 1.3, -0.2, 2.3, -1, 2.7];
const F_DOTS = [[-0.75, 0.1, 0.3], [1.6, -0.5, 0.16], [1.6, 0.5, 0.16]];

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pitchClass = m => ((Math.round(m) % 12) + 12) % 12;
const diatonic = m => Math.floor(Math.round(m) / 12) * 7 + STEP[pitchClass(m)];
const lowerBound = (notes, b) => { // first index whose start >= b (notes sorted by start)
  let lo = 0, hi = notes.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (notes[m][1] < b) lo = m + 1; else hi = m; }
  return lo;
};

function drawClef(ctx, pts, dots, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x + pts[0] * s, y + pts[1] * s);
  for (let i = 2; i < pts.length; i += 6) {
    ctx.bezierCurveTo(x + pts[i] * s, y + pts[i + 1] * s, x + pts[i + 2] * s, y + pts[i + 3] * s,
      x + pts[i + 4] * s, y + pts[i + 5] * s);
  }
  ctx.stroke();
  ctx.beginPath();
  for (const [dx, dy, r] of dots) { ctx.moveTo(x + (dx + r) * s, y + dy * s); ctx.arc(x + dx * s, y + dy * s, r * s, 0, TAU); }
  ctx.fill();
}

export function drawScore(canvas, rows, beat, style, reduced) {
  const dpr = clamp(globalThis.devicePixelRatio || 1, 1, 2);
  const W = canvas.clientWidth || canvas.width / dpr, H = canvas.clientHeight || canvas.height / dpr;
  const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
  if (pw < 2 || ph < 2) return;
  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  beat = Number.isFinite(beat) ? beat : 0;
  const hair = 1 / dpr, px = v => Math.round(v * dpr) / dpr; // one device pixel; snap to device grid

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2d2854'); bg.addColorStop(1, '#211e42');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.shadowBlur = 0;

  const sysH = H / 3, sp = px(clamp(sysH / 12, 4.5, 8)), rx = sp * 0.62, ry = sp * 0.45;
  const left = px(clamp(W * 0.02, 6, 14)), xl = left + hair / 2, xr = px(W - left) - hair / 2;
  const x0 = left + sp * 8.8, x1 = xr - sp * 1.4;
  const span = W < 405 ? 2 : W < 730 ? 4 : 8, p0 = Math.floor(beat / span) * span, p1 = p0 + span;
  const X = b => x0 + (b - p0) / span * (x1 - x0);
  const R = Math.max(4, Math.floor((sysH / 2 - ry - 3) / (sp / 2))); // usable steps either side of the middle line
  const centers = [0, 1, 2].map(r => px(sysH * (r + 0.5)) + hair / 2);
  const staffInk = 'rgba(228,216,255,0.36)';

  for (let r = 0; r < 3; r++) {
    const row = (rows && rows[r]) || [], tint = TINT[r], cy = centers[r];
    const i0 = lowerBound(row, p0), i1 = lowerBound(row, p1);

    // Adaptive range: pick clef and octave shift from this page's notes; fold stray pitches by octave.
    let lo = Infinity, hi = -Infinity;
    for (let i = i0; i < i1; i++) { const d = diatonic(row[i][0]); if (d < lo) lo = d; if (d > hi) hi = d; }
    if (i0 === i1) { const n = row[i0 - 1] || row[i0]; lo = hi = n ? diatonic(n[0]) : 41; }
    const mean = (lo + hi) / 2, bass = mean < 35, mid = bass ? 29 : 41;
    const oct = hi - mid > R || mid - lo > R ? Math.round((mean - mid) / 7) : 0, ref = mid + oct * 7;
    const pos = m => { let p = diatonic(m) - ref; while (p > R) p -= 7; while (p < -R) p += 7; return p; };

    ctx.lineWidth = hair; ctx.strokeStyle = staffInk;
    ctx.beginPath();
    for (let j = -2; j <= 2; j++) { ctx.moveTo(xl, cy + j * sp); ctx.lineTo(xr, cy + j * sp); }
    ctx.moveTo(xr, cy - 2 * sp); ctx.lineTo(xr, cy + 2 * sp);
    ctx.stroke();

    const cx = left + sp * 2.4;
    ctx.lineWidth = Math.max(1, sp * 0.2); ctx.strokeStyle = ctx.fillStyle = 'rgba(236,226,255,0.82)';
    if (bass) drawClef(ctx, F_CLEF, F_DOTS, cx, cy - sp, sp); else drawClef(ctx, G_CLEF, G_DOTS, cx, cy + sp, sp);
    ctx.lineWidth = Math.max(hair, sp * .17);
    sharp(ctx, cx + sp * 2.45, cy - (bass ? 1 : 2) * sp, sp);
    sharp(ctx, cx + sp * 3.8, cy + (bass ? .5 : -.5) * sp, sp);
    if (oct) {
      ctx.font = `italic ${Math.max(8, sp * 1.5)}px Georgia, 'Times New Roman', serif`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = rgba(tint, 0.78);
      ctx.fillText((Math.abs(oct) > 1 ? '15m' : '8v') + (oct > 0 ? 'a' : 'b'), cx + sp * 1.3, cy - Math.sign(oct) * sp * 3.5);
    }

    // Sustain can overlap many notes. Light just the newest attack in
    // each voice and keep earlier sustained notes coloured, without bloom.
    const attack = lowerBound(row, beat + 1e-6) - 1;
    const naturals = new Set();
    for (let i = i0; i < i1; i++) {
      const n = row[i], s = n[1], dur = Math.max(n[2] || 0, 0.01), p = pos(n[0]), x = X(s), y = cy - p * sp / 2;
      const next = row[i+1];
      // At narrow widths merge layered near-unisons visually, retaining the sounding note.
      if (next && next[1] > s && X(next[1])-x < rx*1.8 && s > beat && i > i0) continue;
      const vel = Math.min(1, n[3] > 1 ? n[3] / 127 : n[3] || 0.7);
      const on = beat >= s && beat < s + dur, open = dur >= 1.86, ink = rgba(tint, on ? 0.95 : 0.48 + vel * 0.32);

      ctx.strokeStyle = 'rgba(228,216,255,0.5)'; ctx.lineWidth = hair;
      ctx.beginPath();
      for (let l = 6; l <= Math.abs(p); l += 2) {
        const ly = cy - Math.sign(p) * l * sp / 2;
        ctx.moveTo(x - rx * 1.7, ly); ctx.lineTo(x + rx * 1.7, ly);
      }
      ctx.stroke();

      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1, sp * 0.17);
      ctx.beginPath();
      if (dur < 4) { // stems point toward the staff so they never leave the system
        const dir = p < 0 ? -1 : 1, sx = x - dir * rx * 0.9, tip = y + dir * sp * 3;
        ctx.moveTo(sx, y); ctx.lineTo(sx, tip);
        if (dur < .77) ctx.quadraticCurveTo(sx + sp * 0.2, tip - dir * sp * 0.9, sx + sp * 0.95, tip - dir * sp * 1.7);
      }
      ctx.stroke();
      const accidental = Math.floor(s / 4) + '-' + Math.floor(n[0] / 12);
      if (pitchClass(n[0]) === 0 && !naturals.has(accidental)) {
        ctx.fillStyle = ink;
        ctx.font = Math.round(sp * 2.4) + 'px Georgia,serif';
        ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
        ctx.fillText('♮', x - rx - 1, y);
        naturals.add(accidental);
      } else if (pitchClass(n[0]) === 1 && naturals.delete(accidental)) {
        sharp(ctx,x - rx - sp * 0.95,y,sp);
      }
      const focus = on && i === attack;
      if (focus) {
        const halo=ctx.createRadialGradient(x,y,0,x,y,sp*3.1);
        halo.addColorStop(0,rgba(tint,.54)); halo.addColorStop(1,rgba(tint,0));
        ctx.fillStyle=halo; ctx.fillRect(x-sp*3.1,y-sp*3.1,sp*6.2,sp*6.2);
      }
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, -0.35, 0, TAU);
      if (focus) { // delicate bloom, active note only; steady when motion is reduced
        ctx.shadowColor = rgba(tint, 0.95);
        ctx.shadowBlur = sp * dpr * (reduced ? 1.6 : 1.1 + 1.7 * (1 - (beat - s) / dur));
      }
      const glass = ctx.createLinearGradient(x-rx,y-ry,x+rx*.45,y+ry);
      glass.addColorStop(0,rgba([255,255,255], on ? 1 : .88));
      // Short specular glint; reduced motion keeps the same steady finish.
      const sheen = focus && !reduced ? Math.max(0, 1 - (beat - s) / Math.min(dur, .4)) : 0;
      glass.addColorStop(.32 + .24 * (1 - sheen), focus ? '#fff' : ink);
      if (focus) glass.addColorStop(.76, rgba(tint, .52 + .32 * sheen));
      glass.addColorStop(1,rgba(tint, on ? .95 : .49));
      ctx.fillStyle = open && !on ? rgba(tint,.17) : glass; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = open ? ink : 'rgba(255,255,255,0.42)'; ctx.lineWidth = open ? Math.max(1, sp * 0.2) : hair;
      ctx.stroke();
    }

    if (style === 'jump') {
      const a = row[attack], b = row[attack + 1];
      if (a && a[1] >= p0 && beat <= a[1]+Math.max(2,a[2])) {
        const beadY = m => Math.max(cy - sysH / 2 + 3, cy - pos(m) * sp / 2 - sp * 1.1);
        const ax = Math.max(X(a[1]), x0 - sp * 2), ay = beadY(a[0]);
        let bx = ax, by = ay, t = 0;
        if (b && b[1] <= p1) { bx = X(b[1]); by = beadY(b[0]); t = reduced ? 0 : clamp((beat - a[1]) / (b[1] - a[1]), 0, 1); }
        const mx = (ax + bx) / 2, u = 1 - t;
        const my = Math.max(cy - sysH / 2 + 2, Math.min(ay, by) - Math.min(sp * 4.7, sp * 1.25 + (bx - ax) * 0.16));
        if (bx > ax) {
          ctx.strokeStyle = rgba(tint, 0.78); ctx.lineWidth = Math.max(hair, 1.4);
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(mx, my, bx, by); ctx.stroke();
        }
        ctx.shadowColor = rgba(tint,1); ctx.shadowBlur = sp * dpr * 1.7;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(u * u * ax + 2 * u * t * mx + t * t * bx, u * u * ay + 2 * u * t * my + t * t * by, Math.max(1.6, sp * 0.55), 0, TAU);
        ctx.fill(); ctx.shadowBlur = 0;
      }
    }
  }

  // System line joining the three staves.
  ctx.lineWidth = hair; ctx.strokeStyle = staffInk;
  ctx.beginPath(); ctx.moveTo(xl, centers[0] - 2 * sp); ctx.lineTo(xl, centers[2] + 2 * sp); ctx.stroke();

  if (style !== 'jump') { // one fine mint playhead; steps beat by beat when motion is reduced
    const hx = X(reduced ? Math.floor(beat) : beat), g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(158,240,206,0)'); g.addColorStop(0.12, 'rgba(158,240,206,0.85)');
    g.addColorStop(0.88, 'rgba(158,240,206,0.85)'); g.addColorStop(1, 'rgba(158,240,206,0)');
    ctx.shadowColor='#8af1d5'; ctx.shadowBlur=sp*dpr;
    ctx.strokeStyle = g; ctx.lineWidth = Math.max(1, hair * 1.5);
    ctx.beginPath(); ctx.moveTo(hx, 2); ctx.lineTo(hx, H - 2); ctx.stroke();
  }
}

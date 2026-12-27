{
const $ = id => document.getElementById(id), cv = $('cv'), g = cv.getContext('2d');
const MAX = 2400, WORK = 800, FINE = 2000, ZMAX = 12, HI = '#e2551a', LO = '#1f6fd6';
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const S = { ref: null, art: null, names: {}, sample: false, corners: null, pts: [], sel: -1,
  ui: { tab: 'values', src: 'ref', look: 'steps', n: 5, squint: 1, al: 'marks', paper: 'auto', cmp: 'slider', split: .5, knob: .85, mix: .5, dev: 'values', bal: false, tol: .5, soft: 6, cols: 6, col: 'photo', per: 3, tidy: 4, white: true, more: false } };
let probe = null, undo = [], drag = null, panes = [], cache = {};

// ---------- images ----------
const mk = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const ctxOf = c => c.getContext('2d', { willReadFrequently: true });
const pixels = c => ctxOf(c).getImageData(0, 0, c.width, c.height);
function fromData(d) { const c = mk(d.width, d.height); ctxOf(c).putImageData(new ImageData(d.data, d.width, d.height), 0, 0); return c; }
function shrink(img, w, h, max) { const k = Math.min(1, max / Math.max(w, h)), c = mk(w * k, h * k), x = ctxOf(c); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); return c; }
function readFile(blob) {
  return new Promise((ok, no) => { const u = URL.createObjectURL(blob), i = new Image();
    i.onload = () => { ok(shrink(i, i.naturalWidth, i.naturalHeight, MAX)); URL.revokeObjectURL(u); };
    i.onerror = () => { URL.revokeObjectURL(u); no(new Error('unreadable')); }; i.src = u; });
}
const memo = (name, key, fn) => { const c = cache[name]; if (c && c.key === key) return c.v; const v = fn(); cache[name] = { key, v }; return v; };
let refId = 0, artId = 0;

// ---------- geometry ----------
const RATIOS = { auto: 0, ref: 0, '1:1': 1, '4:5': 1.25, '3:4': 4 / 3, '11:14': 14 / 11, '2:3': 1.5, A4: Math.SQRT2 };
const artPx = () => S.corners.map(([x, y]) => [x * S.art.width, y * S.art.height]);
function flatSize() {
  const q = artPx(), guess = Core.quadRatio(q, S.art.width, S.art.height); let r = guess;
  if (S.ui.paper === 'ref') r = S.ref.width / S.ref.height;
  else if (RATIOS[S.ui.paper]) r = guess >= 1 ? RATIOS[S.ui.paper] : 1 / RATIOS[S.ui.paper];
  return r >= 1 ? [WORK, Math.round(WORK / r)] : [Math.round(WORK * r), WORK];
}
const geoKey = () => [artId, S.ui.paper, S.ui.paper === 'ref' ? refId : 0, S.corners.flat()].join();
const geo = () => memo('geo', geoKey(), () => { const [w, h] = flatSize(), sheet = [[0, 0], [w, 0], [w, h], [0, h]], q = artPx();
  return { w, h, to: Core.homography(q, sheet), from: Core.homography(sheet, q) }; });
const flat = () => memo('flat', geoKey(), () => { const G = geo(); return fromData(Core.warp(pixels(S.art), G.from, G.w, G.h)); });
const flatFine = () => memo('flatFine', geoKey(), () => { // sharper copy, made only once someone zooms in
  const G = geo(), k = Math.max(1, Math.min(FINE, Math.max(S.art.width, S.art.height)) / WORK), w = Math.round(G.w * k), h = Math.round(G.h * k);
  return fromData(Core.warp(pixels(S.art), Core.homography([[0, 0], [w, 0], [w, h], [0, h]], artPx()), w, h)); });
const refW = () => memo('refW', refId, () => shrink(S.ref, S.ref.width, S.ref.height, WORK));
const a2f = a => Core.project(geo().to, [a[0] * S.art.width, a[1] * S.art.height]);
const f2a = p => { const q = Core.project(geo().from, p); return [q[0] / S.art.width, q[1] / S.art.height]; };
const r2w = r => [r[0] * refW().width, r[1] * refW().height];
const good = () => S.pts.filter(p => p.ok);
function fit() {
  const p = good(), G = geo(), R = refW();
  const s = p.length > 1 && Core.robustFit(p.map(q => a2f(q.a)), p.map(q => r2w(q.r)));
  if (s && Math.hypot(s.a, s.b) > 1e-3) return s;
  const k = Math.min(R.width / G.w, R.height / G.h);
  return { a: k, b: 0, x: (R.width - G.w * k) / 2, y: (R.height - G.h * k) / 2 };
}
function invSim(s, [X, Y]) { const d = s.a ** 2 + s.b ** 2, u = X - s.x, v = Y - s.y; return [(s.a * u + s.b * v) / d, (s.a * v - s.b * u) / d]; }
const fitKey = () => geoKey() + '|' + refId + '|' + good().map(p => [p.r, p.a]).join();
const aligned = () => memo('aligned', fitKey(), () => { const R = refW(), c = mk(R.width, R.height), x = ctxOf(c), s = fit(); x.imageSmoothingQuality = 'high'; x.setTransform(s.a, s.b, -s.b, s.a, s.x, s.y); x.drawImage(flat(), 0, 0); return c; });
const labRef = () => memo('labRef', refId, () => Core.toLab(pixels(refW())));
const labArt = () => memo('labArt', fitKey(), () => Core.toLab(pixels(aligned())));
const labFlat = () => memo('labFlat', geoKey(), () => Core.toLab(pixels(flat())));

// ---------- rendered pictures ----------
const soft = (name, L, key) => memo(name, key, () => Core.blur(L.L, L.M, L.w, L.h, S.ui.squint * L.w / 500));
function valueView() {
  const u = S.ui, isRef = u.src === 'ref', key = [isRef ? 'r' + refId : geoKey(), u.look, u.n, u.squint].join('|');
  return memo('value', key, () => {
    const L = isRef ? labRef() : labFlat(), b = soft('vb', L, [isRef ? 'r' + refId : geoKey(), u.squint].join('|')), hist = new Array(u.n).fill(0);
    let total = 0;
    for (let i = 0; i < b.length; i++) if (L.M[i]) { hist[Core.step(b[i], u.n)]++; total++; }
    const share = hist.map(h => h / Math.max(1, total));
    if (u.look === 'photo') return { img: isRef ? refW() : flat(), b, L, share };
    const d = new Uint8ClampedArray(b.length * 4), tone = Array.from({ length: u.n }, (_, k) => Core.gray(Core.stepL(k, u.n)));
    for (let i = 0, o = 0; i < b.length; i++, o += 4) { d[o] = d[o + 1] = d[o + 2] = u.look === 'steps' ? tone[Core.step(b[i], u.n)] : Core.gray(b[i]); d[o + 3] = L.M[i] * 255; }
    return { img: fromData({ data: d, width: L.w, height: L.h }), b, L, share };
  });
}
function outlines() {
  return memo('lines', fitKey() + S.ui.soft, () => {
    const R = labRef(), A = labArt(), r = 1 + S.ui.soft / 5, w = R.w, h = R.h, d = new Uint8ClampedArray(w * h * 4);
    const er = Core.sobel(Core.blur(R.L, R.M, w, h, r), R.M, w, h), ea = Core.sobel(Core.blur(A.L, A.M, w, h, r), A.M, w, h);
    const cut = e => { const s = Float32Array.from(e).sort(); return Math.max(6, s[Math.floor(s.length * .93)]); }, tr = cut(er), ta = cut(ea);
    for (let i = 0, o = 0; i < er.length; i++, o += 4) {
      const p = Math.min(1, Math.max(0, er[i] / tr - .6)), q = Math.min(1, Math.max(0, ea[i] / ta - .6)), c = [255, 255, 255];
      [[p, 31, 111, 214], [q, 226, 85, 26]].forEach(([t, ...k]) => { for (let j = 0; j < 3; j++) c[j] += (k[j] - c[j]) * t * (p > .5 && q > .5 ? .7 : 1); });
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
    return fromData({ data: d, width: w, height: h });
  });
}
const NAMES = ['Upper left', 'Upper middle', 'Upper right', 'Middle left', 'Center', 'Middle right', 'Lower left', 'Lower middle', 'Lower right'];
function deviation() {
  const u = S.ui, colour = u.dev === 'colour';
  return memo('dev', [fitKey(), u.dev, u.bal, u.tol, u.soft].join('|'), () => {
    const R = labRef(), A = labArt(), { w, h } = R, n = w * h, r = u.soft * w / 500;
    const M = R.M.map((m, i) => m * A.M[i]), bl = c => Core.blur(c, M, w, h, r), bal = Core.balance(R, A);
    const use = u.bal ? bal : { gain: 1, off: 0, da: 0, db: 0 };
    const rl = bl(R.L), al = bl(A.L).map(v => Math.min(100, Math.max(0, v * use.gain + use.off))), ra = bl(R.A), aa = bl(A.A).map(v => v + use.da), rb = bl(R.B), ab = bl(A.B).map(v => v + use.db);
    const d = new Uint8ClampedArray(n * 4), tol = colour ? u.tol * 8 : u.tol * 10, span = colour ? 40 : 30;
    const cell = NAMES.map(() => ({ n: 0, d: 0, a: 0, b: 0, c: 0, m: 0 }));
    let inside = 0, count = 0, cr = 0, ca = 0;
    for (let y = 0, i = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, i++, o += 4) {
      const base = 70 + Core.gray(R.L[i]) * .45; let c = [base, base, base];
      if (M[i]) {
        const da = aa[i] - ra[i], db = ab[i] - rb[i], dv = colour ? Math.hypot(da, db) : al[i] - rl[i], m = Math.abs(dv);
        const q = cell[Math.floor(y * 3 / h) * 3 + Math.floor(x * 3 / w)], c1 = Math.hypot(ra[i], rb[i]), c2 = Math.hypot(aa[i], ab[i]);
        q.n++; q.d += dv; q.a += da; q.b += db; q.c += c2 - c1; q.m += m; count++; cr += c1; ca += c2;
        if (m <= tol) inside++;
        else { const t = .35 + .6 * Math.min(1, (m - tol) / span), k = colour ? [176, 32, 140] : dv > 0 ? [226, 85, 26] : [31, 111, 214]; c = c.map((v, j) => v + (k[j] - v) * t); }
      } else c = [base * .55, base * .55, base * .55];
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
    const areas = cell.map((q, i) => ({ name: NAMES[i], n: q.n, d: q.d / q.n, a: q.a / q.n, b: q.b / q.n, c: q.c / q.n, m: q.m / q.n })).filter(q => q.n > n / 60).sort((p, q) => q.m - p.m);
    return { img: fromData({ data: d, width: w, height: h }), rl, al, ra, aa, rb, ab, M, w, h, areas, ok: count ? inside / count : 0, count, shift: bal.shift, mono: ca / Math.max(1, count) < 5 && cr / Math.max(1, count) > 8 };
  });
}
function drift() {
  const s = fit(), H = refW().height;
  return S.pts.map((p, i) => { if (!p.ok) return null; const q = Core.applySim(s, a2f(p.a)), r = r2w(p.r); return { i, name: p.n, q, r, x: (q[0] - r[0]) / H * 100, y: (q[1] - r[1]) / H * 100 }; }).filter(Boolean);
}

// ---------- paint mixes ----------
const colorLab = () => S.ui.src === 'ref' ? labRef() : labFlat(), colorKey = () => S.ui.src === 'ref' ? 'r' + refId : geoKey();
const mains = () => memo('mains', [colorKey(), S.ui.cols].join('|'), () => Mix.mainColors(colorLab(), S.ui.cols));
const mixes = () => memo('mixes', [colorKey(), S.ui.cols, S.ui.white].join('|'), () => mains().map(c => ({ ...c, mix: Mix.recipe(c.lab, S.ui.white) })));

// Flat patches by value step. Steps and squint are shared with Values, so a step means the same in both.
const patchKey = () => [colorKey(), S.ui.squint, S.ui.n, S.ui.per, S.ui.tidy].join('|');
const patches = () => memo('patches', patchKey(), () => {
  const u = S.ui, C = colorLab(), { w, h } = C, r = u.squint * w / 500, sk = [colorKey(), u.squint].join('|');
  const L = soft('vb', C, sk), [A, B] = memo('ab', sk, () => [C.A, C.B].map(c => Core.blur(c, C.M, w, h, r)));
  const P = Mix.patches({ L, A, B, M: C.M, w, h }, u.n, u.per, u.tidy * w / 800, u.tidy ** 2 * w * h * 1e-4), d = new Uint8ClampedArray(w * h * 4), tone = P.list.map(p => Core.rgb(p.lab));
  for (let i = 0, o = 0; i < P.id.length; i++, o += 4) if (P.id[i] !== Mix.NONE) { const c = tone[P.id[i]]; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; }
  return { ...P, img: fromData({ data: d, width: w, height: h }) };
});
const patchMixes = () => memo('patchMixes', patchKey() + S.ui.white, () => patches().list.map(p => Mix.recipe(p.lab, S.ui.white)));
function patchAt() { // the selected patch, or -1
  if (!probe) return -1; const P = patches(), k = P.id[Math.min(P.h - 1, probe[1] * P.h | 0) * P.w + Math.min(P.w - 1, probe[0] * P.w | 0)]; return k === Mix.NONE ? -1 : k;
}
const patchEdge = k => memo('patchEdge', patchKey() + '|' + k, () => { // white line just inside the patch, black just outside
  const { id, w, h } = patches(), d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const own = id[i] === k; let edge = false;
    for (let s = 1; s < 3 && !edge; s++) edge = (x >= s && (id[i - s] === k) !== own) || (x < w - s && (id[i + s] === k) !== own) || (y >= s && (id[i - s * w] === k) !== own) || (y < h - s && (id[i + s * w] === k) !== own);
    if (edge) { const o = i * 4; d[o] = d[o + 1] = d[o + 2] = own ? 255 : 0; d[o + 3] = 255; }
  }
  return fromData({ data: d, width: w, height: h });
});

// ---------- drawing the stage ----------
let W = 0, H = 0;
// Each pane shows its picture through a cell of the stage. Views hold zoom z and the picture point (0–1) at the cell's centre.
let views = {};
const view = v => views[v] || (views[v] = { z: 1, x: .5, y: .5 });
function apply(p) {
  const v = view(p.v), mid = (c, size, len) => { const lo = Math.min(.5, (size / 2 - 24) / len); return Math.min(1 - lo, Math.max(lo, c)); };
  p.z = v.z; p.k = p.k0 * v.z; p.w = p.img.width * p.k; p.h = p.img.height * p.k;
  p.x = p.cx + p.cw / 2 - (v.z > 1 ? mid(v.x, p.cw, p.w) : .5) * p.w; p.y = p.cy + p.ch / 2 - (v.z > 1 ? mid(v.y, p.ch, p.h) : .5) * p.h;
  p.vx = Math.max(p.x, p.cx); p.vy = Math.max(p.y, p.cy); p.vw = Math.min(p.x + p.w, p.cx + p.cw) - p.vx; p.vh = Math.min(p.y + p.h, p.cy + p.ch) - p.vy;
  return p;
}
// Keep the picture point under `from` beneath `to` while zooming by f.
function moveView(p, from, to, f) {
  const v = view(p.v), ux = (from[0] - p.x) / p.w, uy = (from[1] - p.y) / p.h;
  v.z = Math.min(ZMAX, Math.max(1, v.z * f)); if (v.z < 1.005) v.z = 1;
  const w = p.img.width * p.k0 * v.z, h = p.img.height * p.k0 * v.z;
  v.x = ux + (p.cx + p.cw / 2 - to[0]) / w; v.y = uy + (p.cy + p.ch / 2 - to[1]) / h;
  apply(p); v.x = (p.cx + p.cw / 2 - p.x) / p.w; v.y = (p.cy + p.ch / 2 - p.y) / p.h;
  panes.forEach(q => q.v === p.v && apply(q));
}
function zoomAll(f) { new Set(panes.map(p => p.v)).forEach(k => { const p = panes.find(q => q.v === k), c = [p.cx + p.cw / 2, p.cy + p.ch / 2]; if (f) moveView(p, c, c, f); else views[k] = { z: 1, x: .5, y: .5 }; }); paint(); }
function place(list, gap = 10) { // side by side or stacked, whichever shows the pictures larger
  const n = list.length;
  const run = down => { const bw = down ? W - 2 * gap : (W - gap * (n + 1)) / n, bh = down ? (H - gap * (n + 1)) / n : H - 2 * gap; let area = 0;
    const out = list.map((p, i) => { const k0 = Math.max(.001, Math.min(bw / p.img.width, bh / p.img.height)); area += p.img.width * p.img.height * k0 * k0;
      return { v: 'main', ...p, k0, ...(n === 1 ? { cx: 0, cy: 0, cw: W, ch: H } : { cx: down ? gap : gap + i * (bw + gap), cy: down ? gap + i * (bh + gap) : gap, cw: bw, ch: bh }) }; }); return { out, area }; };
  const a = run(false), b = run(true); return (a.area >= b.area ? a : b).out.map(apply);
}
const inside = (p, fn) => { g.save(); g.beginPath(); g.rect(p.cx, p.cy, p.cw, p.ch); g.clip(); fn(); g.restore(); };
const put = p => inside(p, () => g.drawImage(p.z > 1.2 && p.fine ? p.fine() : p.img, p.x, p.y, p.w, p.h));
const putArt = p => inside(p, () => { // artwork fitted onto the photo's frame
  const s = fit(), G = geo(), im = p.z > 1.2 ? flatFine() : flat(); g.beginPath(); g.rect(p.x, p.y, p.w, p.h); g.clip();
  g.translate(p.x, p.y); g.scale(p.k, p.k); g.transform(s.a, s.b, -s.b, s.a, s.x, s.y); g.drawImage(im, 0, 0, G.w, G.h); });
const at = (p, [x, y]) => [p.x + x * p.k, p.y + y * p.k];
function dot([x, y], label, col, solid, big) {
  g.beginPath(); g.arc(x, y, big ? 13 : 10, 0, 7); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 2; g.strokeStyle = col; g.stroke();
  g.fillStyle = col; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill();
  g.font = '600 13px -apple-system,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const by = y < 34 ? y + 25 : y - 25; g.globalAlpha = solid ? 1 : .75; g.beginPath(); g.arc(x, by, 10, 0, 7); g.fill(); g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillText(solid ? label : '?', x, by + .5);
}
function tag(p, text, col, right, low) {
  const y = low ? p.vy + p.vh - 30 : p.vy + 6;
  g.font = '600 13px -apple-system,sans-serif'; const w = g.measureText(text).width + 16, x = right ? p.vx + p.vw - w - 6 : p.vx + 6;
  g.fillStyle = col; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, 24, 12) : g.rect(x, y, w, 24); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(text, x + 8, y + 12.5);
}
function loupe(p, [ix, iy], col) {
  const R = Math.min(62, W / 5), [sx, sy] = at(p, [ix, iy]), cx = sx < W / 2 ? W - R - 10 : R + 10, cy = sy < H / 2 && sy < 2 * R + 40 ? Math.min(H - R - 10, sy + 2 * R) : R + 10, z = Math.max(p.k0 * 3, p.k * 1.5), im = p.fine ? p.fine() : p.img;
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fillStyle = '#444'; g.fill(); g.clip(); g.drawImage(im, cx - ix * z, cy - iy * z, p.img.width * z, p.img.height * z);
  g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - 14, cy); g.lineTo(cx + 14, cy); g.moveTo(cx, cy - 14); g.lineTo(cx, cy + 14); g.stroke(); g.restore();
  g.beginPath(); g.arc(cx, cy, R, 0, 7); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
}
function draw() {
  if (!S.ref || !S.art) return;
  const dpr = Math.min(3, devicePixelRatio || 1), b = cv.parentNode.getBoundingClientRect(); W = b.width; H = b.height;
  if (W < 2 || H < 2) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingQuality = 'high';
  const u = S.ui; $('view').style.visibility = drag && drag.kind === 'probe' ? 'hidden' : '';
  if (u.tab === 'values') {
    const v = valueView(); panes = place([{ img: v.img, id: u.src, v: u.src === 'ref' ? 'main' : 'flat', fine: u.look === 'photo' ? (u.src === 'ref' ? () => S.ref : flatFine) : null }]); put(panes[0]);
    if (probe) { const q = at(panes[0], [probe[0] * v.L.w, probe[1] * v.L.h]); ring(q); }
  } else if (u.tab === 'color' && u.col === 'patches') {
    const P = patches(), k = patchAt(); panes = place([{ img: P.img, id: u.src, v: u.src === 'ref' ? 'main' : 'flat' }]); const p = panes[0]; put(p);
    if (k >= 0) put({ ...p, img: patchEdge(k) });
    if (probe) ring(at(p, [probe[0] * P.w, probe[1] * P.h]));
  } else if (u.tab === 'color') {
    const isRef = u.src === 'ref'; panes = place([{ img: isRef ? refW() : flat(), id: u.src, v: isRef ? 'main' : 'flat', fine: isRef ? () => S.ref : flatFine }]); const p = panes[0]; put(p);
    if (probe) { const q = [probe[0] * p.img.width, probe[1] * p.img.height]; ring(at(p, q)); if (drag && drag.kind === 'probe') loupe(p, q, '#fff'); }
  } else if (u.tab === 'align' && u.al === 'corners') {
    panes = place([{ img: S.art, id: 'raw', v: 'raw' }], 24); const p = panes[0], q = artPx().map(c => at(p, c)); put(p);
    g.fillStyle = '#0007'; g.beginPath(); g.rect(p.x, p.y, p.w, p.h); q.forEach((c, i) => i ? g.lineTo(...c) : g.moveTo(...c)); g.closePath(); g.fill('evenodd');
    g.beginPath(); q.forEach((c, i) => i ? g.lineTo(...c) : g.moveTo(...c)); g.closePath(); g.lineWidth = 2; g.strokeStyle = HI; g.stroke();
    q.forEach(c => { g.beginPath(); g.arc(...c, 11, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = HI; g.stroke(); });
    if (drag && drag.kind === 'corner') loupe(p, artPx()[drag.i], HI);
  } else if (u.tab === 'align') {
    panes = place([{ img: refW(), id: 'ref', v: 'markRef', fine: () => S.ref }, { img: flat(), id: 'art', v: 'markArt', fine: flatFine }]); panes.forEach(put);
    tag(panes[0], 'Photo', LO, false, true); tag(panes[1], 'Artwork', HI, false, true);
    inside(panes[0], () => S.pts.forEach((p, i) => dot(at(panes[0], r2w(p.r)), i + 1, LO, true, i === S.sel))); inside(panes[1], () => S.pts.forEach((p, i) => dot(at(panes[1], a2f(p.a)), i + 1, HI, p.ok, i === S.sel)));
    if (drag && drag.kind === 'mark' && S.pts[drag.i]) { const p = S.pts[drag.i], side = drag.side === 'ref' ? 0 : 1; loupe(panes[side], side ? a2f(p.a) : r2w(p.r), side ? HI : LO); }
  } else if (u.tab === 'compare') {
    if (u.cmp === 'side') { panes = place([{ img: refW(), id: 'ref', fine: () => S.ref }, { img: refW(), id: 'art' }]); put(panes[0]); const q = panes[1]; g.fillStyle = '#555'; g.fillRect(q.vx, q.vy, q.vw, q.vh); putArt(q); tag(panes[0], 'Photo', LO); tag(panes[1], 'Artwork', HI); }
    else {
      panes = place([{ img: u.cmp === 'lines' ? outlines() : refW(), id: 'cmp', fine: u.cmp === 'lines' ? null : () => S.ref }]); const p = panes[0]; put(p);
      if (u.cmp === 'overlay') { g.globalAlpha = u.mix; putArt(p); g.globalAlpha = 1; }
      if (u.cmp === 'slider') {
        const x = Math.min(p.vx + p.vw, Math.max(p.vx, p.x + p.w * u.split)), y = Math.min(p.vy + p.vh - 16, Math.max(p.vy + 16, p.vy + p.vh * u.knob));
        g.save(); g.beginPath(); g.rect(x, p.vy, p.vx + p.vw - x, p.vh); g.clip(); g.fillStyle = '#555'; g.fillRect(p.vx, p.vy, p.vw, p.vh); putArt(p); g.restore();
        g.fillStyle = '#fff'; g.fillRect(x - 1, p.vy, 2, p.vh); g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill();
        g.fillStyle = '#222'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x + s * 10, y); g.lineTo(x + s * 4, y - 5); g.lineTo(x + s * 4, y + 5); g.fill(); }
        tag(p, 'Photo', LO); tag(p, 'Artwork', HI, true);
      }
    }
  } else if (u.dev === 'shape') {
    panes = place([{ img: refW(), id: 'dev' }]); const p = panes[0]; g.fillStyle = '#fff'; g.fillRect(p.vx, p.vy, p.vw, p.vh); g.globalAlpha = .6; putArt(p); g.globalAlpha = 1;
    if (good().length > 2) drift().forEach(d => { const a = at(p, d.q), r = at(p, d.r), len = Core.dist(a, r), big = Math.hypot(d.x, d.y) > u.tol;
      if (big && len > 6) { const t = Math.atan2(r[1] - a[1], r[0] - a[0]); for (const [w, c] of [[7, '#fff'], [3.5, HI]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...a); g.lineTo(...r); for (const s of [-1, 1]) { g.moveTo(...r); g.lineTo(r[0] - 11 * Math.cos(t + s * .5), r[1] - 11 * Math.sin(t + s * .5)); } g.stroke(); } }
      dot(big ? a : r, d.i + 1, big ? HI : '#333', true); });
  } else { const d = deviation(); panes = place([{ img: d.img, id: 'dev' }]); put(panes[0]); if (probe) ring(at(panes[0], [probe[0] * d.w, probe[1] * d.h])); }
  const z = Math.max(...panes.map(p => p.z)); $('zfit').textContent = z > 1 ? `${z.toFixed(1)}×` : 'Fit'; $('zoom').classList.toggle('in', z > 1); $('zout').disabled = z <= 1; $('zin').disabled = z >= ZMAX;
}
function ring([x, y]) { g.beginPath(); g.arc(x, y, 11, 0, 7); g.lineWidth = 5; g.strokeStyle = '#000'; g.stroke(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); }

// ---------- controls ----------
const seg = (k, opts) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${S.ui[k] === v}">${t}</button>`).join('')}</div>`;
const slide = (k, t, a, b, s, fmt = '') => `<label class="r">${t}<input type="range" id="u-${k}" data-r="${k}" min="${a}" max="${b}" step="${s}" value="${S.ui[k]}"><output>${S.ui[k]}${fmt}</output></label>`;
const num = v => Math.abs(v).toFixed(1);
function valueNote() {
  const v = valueView(), n = S.ui.n;
  let t = 'Drag on the picture to read a value.';
  if (probe) { const x = Math.min(v.L.w - 1, probe[0] * v.L.w | 0), y = Math.min(v.L.h - 1, probe[1] * v.L.h | 0), i = y * v.L.w + x, L = v.b[i]; t = v.L.M[i] ? `<b>Value ${(L / 10).toFixed(1)}</b> of 10, step ${Core.step(L, n) + 1} of ${n}. 0 is black and 10 is white.` : 'That spot is outside the picture.'; }
  const bars = v.share.map((s, k) => { const L = Core.stepL(k, n), c = Math.round(Core.gray(L)); return `<div style="background:rgb(${c},${c},${c});color:${L > 52 ? '#000' : '#fff'}"><b>${k + 1}</b>${Math.round(s * 100)}%</div>`; }).join('');
  return `<div id="steps" aria-label="Share of the picture in each value step, dark to light">${bars}</div><p>${t}</p>`;
}
const css = lab => `rgb(${Core.rgb(lab)})`;
function recipeRow(lab, mix, share, btn) { // btn: attributes that make the row a button
  const all = mix.items.reduce((s, p) => s + p.parts, 0), one = mix.items.length === 1;
  const few = p => p.parts / all < .04, tint = !one && mix.items.slice(1).every(few), [, x, y] = mix.items;
  const text = tint ? `White with a touch of ${x.short}${y ? y.parts < x.parts ? ` and less ${y.short}` : ` and ${y.short}` : ''}` : one ? `${mix.items[0].name}, unmixed` : mix.items.map(p => few(p) ? `a touch of ${p.short}` : `${p.parts} ${p.short}`).join(' + ');
  const miss = () => { const t = Math.hypot(lab[1], lab[2]) - Math.hypot(mix.lab[1], mix.lab[2]), l = lab[0] - mix.lab[0]; return Math.abs(l) > Math.abs(t) / 2 ? (l > 0 ? 'lighter' : 'darker') : t > 0 ? 'more vivid' : 'duller'; };
  const el = btn ? 'button' : 'div';
  return `<${el} class="mix${share ? ' rest' : ''}" ${btn || ''}><span class="pair" aria-hidden="true"><i style="background:${css(lab)}"></i><i style="background:${css(mix.lab)}"></i></span><div><b>${text}</b>${mix.off > 6 ? `<span>Nearest mix; the picture is ${miss()}</span>` : ''}</div>${share ? `<em>${share}</em>` : ''}</${el}>`;
}
function colorNote() {
  let head = 'Selected spot', spot = '<p>Drag on the picture to get a mix.</p>';
  if (probe) { const L = colorLab(), c = Mix.average(L, Math.min(L.w - 1, probe[0] * L.w | 0), Math.min(L.h - 1, probe[1] * L.h | 0), 3);
    spot = c ? recipeRow(c, Mix.recipe(c, S.ui.white)) : '<p>That spot is outside the picture.</p>'; if (c) head += `, value ${(c[0] / 10).toFixed(1)}`; }
  return `<div class="card"><p>${head}</p>${spot}</div><h2>Main colors</h2>${mixes().map(c => recipeRow(c.lab, c.mix, `${Math.max(1, Math.round(c.share * 100))}%`)).join('')}`;
}
const pct = s => `${Math.max(1, Math.round(s * 100))}%`;
function patchNote() {
  const P = patches(), k = patchAt();
  if (k < 0) return `<div class="card"><p>${probe ? 'That spot is outside the picture.' : 'Tap a patch to get its mix and see where it goes.'}</p></div>`;
  const p = P.list[k]; return `<div class="card"><p>Selected patch, step ${p.step + 1} of ${S.ui.n}, value ${(p.lab[0] / 10).toFixed(1)}</p>${recipeRow(p.lab, patchMixes()[k])}</div>`;
}
function patchList() {
  const P = patches(), M = patchMixes(), sel = patchAt(), steps = [...new Set(P.list.map(p => p.step))];
  return steps.map(s => `<h2>Step ${s + 1}${s === steps[0] ? ', lightest' : s === steps[steps.length - 1] ? ', darkest' : ''}</h2>${P.list.map((p, k) => p.step === s ? recipeRow(p.lab, M[k], pct(p.share), `data-patch="${k}" aria-pressed="${k === sel}"`) : '').join('')}`).join('');
}
const colourWords = q => { const w = []; if (Math.abs(q.c) > 4) w.push(q.c < 0 ? 'duller' : 'more saturated'); if (Math.abs(q.a) > 4) w.push(q.a > 0 ? 'redder' : 'greener'); if (Math.abs(q.b) > 4) w.push(q.b > 0 ? 'yellower' : 'bluer'); return w.join(', ') || 'close'; };
function devNote() {
  const u = S.ui;
  if (u.dev === 'shape') {
    if (good().length < 3) return '<p>Proportions need at least three matched landmarks. Add them under Align.</p>';
    const D = drift().sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));
    return `<ul>${D.map(d => { const w = []; if (Math.abs(d.y) > u.tol) w.push(`${num(d.y)}% too ${d.y > 0 ? 'low' : 'high'}`); if (Math.abs(d.x) > u.tol) w.push(`${num(d.x)}% too far ${d.x > 0 ? 'right' : 'left'}`); if (!w.length && Math.hypot(d.x, d.y) > u.tol) w.push(`${num(Math.hypot(d.x, d.y))}% off`); return `<li><b>${d.i + 1}. ${esc(d.name)}</b><span>${w.join(', ') || 'on target'}</span></li>`; }).join('')}</ul>`;
  }
  const d = deviation(), colour = u.dev === 'colour'; if (!d.count) return '<p>The artwork and photo do not overlap. Check the landmarks under Align.</p>';
  let spot = '<p>Tap the picture to compare one spot.</p>';
  if (probe) { const i = Math.min(d.h - 1, probe[1] * d.h | 0) * d.w + Math.min(d.w - 1, probe[0] * d.w | 0);
    if (d.M[i]) { const px = c => { const q = ctxOf(c).getImageData(i % d.w, i / d.w | 0, 1, 1).data; return `rgb(${q[0]},${q[1]},${q[2]})`; }, v = (d.al[i] - d.rl[i]) / 10;
      const q = { a: d.aa[i] - d.ra[i], b: d.ab[i] - d.rb[i], c: Math.hypot(d.aa[i], d.ab[i]) - Math.hypot(d.ra[i], d.rb[i]) };
      spot = `<div class="row" style="flex-wrap:nowrap"><span class="sw" style="background:${px(refW())}"></span><span class="sw" style="background:${px(aligned())}"></span><p>Photo ${(d.rl[i] / 10).toFixed(1)}, artwork ${(d.al[i] / 10).toFixed(1)}: <b>${colour ? colourWords(q) : Math.abs(v) < .15 ? 'matching value' : `${num(v)} too ${v > 0 ? 'light' : 'dark'}`}</b></p></div>`; } else spot = '<p>The artwork does not cover that spot.</p>'; }
  const key = colour ? '<div class="key"><span>Close</span><i style="background:linear-gradient(90deg,#999,#b0208c)"></i><span>Different</span></div>' : `<div class="key"><span>Too dark</span><i style="background:linear-gradient(90deg,${LO},#999,${HI})"></i><span>Too light</span></div>`;
  return `${key}${spot}<p><b>${Math.round(d.ok * 100)}%</b> of the artwork is within your tolerance.${!colour && !u.bal && Math.abs(d.shift) > 5 ? ` Overall it reads ${num(d.shift / 10)} ${d.shift > 0 ? 'lighter' : 'darker'} than the photo.` : ''}${colour && d.mono ? ' The artwork looks nearly monochrome, so this mostly shows the photo’s own color.' : ''}</p>
  <ul>${d.areas.slice(0, 4).map(q => `<li><b>${q.name}</b><span>${colour ? colourWords(q) : Math.abs(q.d) < 3 ? (q.m < 6 ? 'close' : 'mixed, errors both ways') : `${num(q.d / 10)} too ${q.d > 0 ? 'light' : 'dark'} on average`}</span></li>`).join('')}</ul>`;
}
// Settings most people leave alone. Stays open or shut from tab to tab.
const more = h => `<details${S.ui.more ? ' open' : ''}><summary>Options</summary><div>${h}</div></details>`;
const HELP = {
  values: () => 'See the picture in a few flat values, light to dark. Raise Squint to blur away detail. Drag on the picture to read the value at any spot.',
  color: () => S.ui.col === 'patches' ? 'The picture as flat patches you could block in: first split into value steps, then into a few colors within each step. Tap a patch, or a mix in the list, to outline everywhere that color goes. Values and Squint are the same settings as Steps and Squint in the Values tab. Raise Tidy for larger, simpler shapes. In each pair of swatches, the left half is the patch and the right half is the mix.' : 'Drag on the picture to get a paint mix for any spot. In each pair of swatches, the left half is the picture and the right half is the mix. Numbers are parts by volume. Treat a mix as a starting point: paint strength varies by brand, and photos shift color.',
  align: () => S.ui.al === 'corners' ? 'Drag the four handles onto the corners of your drawing or canvas. Pick the real sheet shape if you know it, because a wrong shape shows up as false proportion errors.' : 'Tap a feature in the photo, then find the same feature in your artwork. Four or more landmarks work best. Drag a marker to correct it.',
  compare: () => 'Your artwork is straightened and scaled to match the photo. In Slider, drag to wipe between the two; the handle follows you up and down, so you can park it off the details.',
  dev: () => S.ui.dev === 'shape' ? 'Arrows point to where each landmark should be. Sizes are a share of the photo’s height.' : 'Colored areas are where your artwork departs from the photo by more than the tolerance. Tap the picture to compare one spot. Evening out the lighting corrects for a dim or tinted photo of your artwork, but also hides a drawing that is too light or dark all over.',
};
function chrome() {
  const u = S.ui, both = u.tab === 'values' || u.tab === 'color';
  $('tabs').innerHTML = [['values', 'Values'], ['color', 'Color'], ['align', 'Align'], ['compare', 'Compare'], ['dev', 'Deviations']].map(([v, t]) => `<button data-k="tab" data-v="${v}" aria-pressed="${u.tab === v}">${t}</button>`).join('');
  $('view').innerHTML = both ? seg('src', [['ref', 'Photo'], ['art', 'Artwork']]) : '';
  $('help').innerHTML = `<p>${HELP[u.tab]()}</p><p class="touch">Pinch to zoom, and move with two fingers.</p><p class="mouse">Scroll to zoom. Right-drag, or hold Space and drag, to move.</p>`;
  for (const [id, k] of [['nameRef', 'ref'], ['nameArt', 'art']]) $(id).textContent = S.sample ? 'Sample still life' : S.names[k] || 'Loaded';
  $('pics').classList.toggle('new', S.sample); $('pics').lastElementChild.textContent = S.sample ? 'Add pictures' : 'Pictures'; $('pics').setAttribute('aria-label', $('pics').textContent);
}
function panel() {
  const u = S.ui; let h = ''; chrome();
  if (u.tab === 'values') h = `<div id="note"></div>${seg('look', [['photo', 'Original'], ['gray', 'Gray'], ['steps', 'Steps']])}${slide('n', 'Steps', 2, 9, 1)}${slide('squint', 'Squint', 0, 20, 1)}`;
  if (u.tab === 'color') {
    const kind = seg('col', [['photo', 'Picture'], ['patches', 'Patches']]), white = `<label class="c"><input type="checkbox" id="white"${u.white ? ' checked' : ''}>Mix with titanium white</label>`;
    h = u.col === 'patches' ? `${kind}<div id="note" class="mixes"></div>${slide('n', 'Values', 2, 9, 1)}${slide('per', 'Colors each', 1, 4, 1)}${more(`${slide('squint', 'Squint', 0, 20, 1)}${slide('tidy', 'Tidy', 0, 10, 1)}${white}`)}<div id="list" class="mixes"></div>`
      : `${kind}<div id="note" class="mixes"></div>${more(`${slide('cols', 'Colors', 2, 12, 1)}${white}`)}`;
  }
  if (u.tab === 'align') {
    h = seg('al', [['corners', '1. Straighten'], ['marks', '2. Landmarks']]);
    if (u.al === 'corners') h += `<p>Drag the handles onto the corners of your artwork.</p><div class="row"><label for="paper">Sheet shape</label><select id="paper" style="flex:1">${[['auto', 'Estimate from photo'], ['ref', 'Same as reference photo'], ['1:1', 'Square'], ['4:5', '4:5 (8×10, 16×20)'], ['3:4', '3:4 (9×12, 18×24)'], ['11:14', '11×14'], ['2:3', '2:3'], ['A4', 'A sizes (A3, A4)']].map(([v, t]) => `<option value="${v}"${u.paper === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div><div class="row"><button id="undo">Undo</button><button id="whole">Use whole photo</button></div>`;
    else { const p = S.pts[S.sel], left = S.pts.filter(q => !q.ok).length;
      h += `<p id="hint">${left ? '<b>Now drag the “?” marker</b> to the same feature in your artwork, or tap where it belongs.' : `<b>${S.pts.length} matched.</b> Tap a feature in the photo to add ${S.pts.length ? 'another' : 'one'}${S.pts.length < 4 ? '; four or more works best' : ''}.`}</p>
      ${p ? `<div class="row"><input type="text" id="name" maxlength="30" aria-label="Landmark name" value="${esc(p.n)}"><button id="del">Delete</button></div>` : ''}<div class="row"><button id="undo">Undo</button><button id="clear"${S.pts.length ? '' : ' disabled'}>Clear all</button></div>`; }
  }
  if (u.tab === 'compare') h = seg('cmp', [['side', 'Side'], ['slider', 'Slider'], ['overlay', 'Overlay'], ['lines', 'Outlines']]) + { side: '', slider: '<p>Drag on the picture to wipe between the two.</p>', overlay: slide('mix', 'Artwork', 0, 1, .05), lines: `<p><b style="color:${LO}">Blue</b> is the photo, <b style="color:${HI}">orange</b> is your artwork.</p>${slide('soft', 'Simplify', 0, 20, 1)}` }[u.cmp];
  if (u.tab === 'dev') h = `${seg('dev', [['values', 'Values'], ['shape', 'Proportions'], ['colour', 'Color']])}<div id="note" style="display:grid;gap:10px"></div>${slide('tol', 'Tolerance', 0, 3, .25, u.dev === 'shape' ? '%' : '')}${u.dev === 'shape' ? '' : more(`${slide('soft', 'Simplify', 0, 20, 1)}<label class="c"><input type="checkbox" id="bal"${u.bal ? ' checked' : ''}>Even out overall lighting</label>`)}`;
  $('panel').innerHTML = h; note();
  if ($('undo')) $('undo').disabled = !undo.length;
}
const note = () => { const n = $('note'), l = $('list'); if (n) n.innerHTML = S.ui.tab === 'values' ? valueNote() : S.ui.tab === 'color' ? l ? patchNote() : colorNote() : devNote(); if (l) l.innerHTML = patchList(); };
let queued = false;
function paint() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; draw(); note(); }); }
function refresh() { panel(); draw(); }
const slowly = fn => { $('busy').hidden = false; requestAnimationFrame(() => setTimeout(() => { try { fn(); } finally { $('busy').hidden = true; } }, 0)); };

// ---------- edits ----------
const snap = () => JSON.stringify({ corners: S.corners, pts: S.pts });
const keep = s => { undo.push(s); if (undo.length > 60) undo.shift(); };
const doUndo = () => { if (undo.length) { Object.assign(S, JSON.parse(undo.pop())); S.sel = Math.min(S.sel, S.pts.length - 1); save(); refresh(); } };
const POPS = [['pics', 'menu'], ['helpb', 'help']];
const pop = id => POPS.forEach(([b, p]) => { const open = b === id && $(p).hidden; $(p).hidden = !open; $(b).setAttribute('aria-expanded', open); });
document.addEventListener('pointerdown', e => { if (!e.target.closest('.pop,#pics,#helpb')) pop(); });
document.addEventListener('toggle', e => { if (e.target.matches('#panel details')) { S.ui.more = e.target.open; save(); } }, true);
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'pics' || b.id === 'helpb') pop(b.id);
  if (b.dataset.k) { if (b.dataset.k === 'tab' || b.dataset.k === 'src' || b.dataset.k === 'dev') probe = b.dataset.k === 'dev' ? probe : null; S.ui[b.dataset.k] = b.dataset.v; if (b.dataset.k === 'tab') $('panel').scrollTop = 0; save(); const k = b.dataset.k, v = b.dataset.v; slowly(() => { refresh(); document.querySelector(`[data-k="${k}"][data-v="${v}"]`)?.focus({ preventScroll: true }); }); return; }
  if (b.dataset.patch) { const P = patches(), k = +b.dataset.patch, [x, y] = P.list[k].at; probe = [(x + .5) / P.w, (y + .5) / P.h]; draw(); note(); document.querySelector(`[data-patch="${k}"]`)?.focus({ preventScroll: true }); return; }
  if (b.id === 'undo') doUndo();
  if (b.id === 'del') { keep(snap()); S.pts.splice(S.sel, 1); S.sel = S.pts.length - 1; save(); refresh(); }
  if (b.id === 'clear') { keep(snap()); S.pts = []; S.sel = -1; save(); refresh(); }
  if (b.id === 'whole') { keep(snap()); S.corners = [[0, 0], [1, 0], [1, 1], [0, 1]]; save(); refresh(); }
  if (b.id === 'save') { draw(); const p = panes, x0 = Math.min(...p.map(q => q.vx)), y0 = Math.min(...p.map(q => q.vy)), x1 = Math.max(...p.map(q => q.vx + q.vw)), y1 = Math.max(...p.map(q => q.vy + q.vh)), k = cv.width / W, c = mk((x1 - x0) * k, (y1 - y0) * k), x = ctxOf(c); x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, c.width, c.height); x.drawImage(cv, -x0 * k, -y0 * k); $('shot').src = c.toDataURL('image/png'); $('dl').href = $('shot').src; $('dlg').showModal(); }
  if (b.id === 'zin') zoomAll(1.5); if (b.id === 'zout') zoomAll(1 / 1.5); if (b.id === 'zfit') zoomAll(0);
  if (b.id === 'dlgx') $('dlg').close();
});
$('panel').addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.r) { S.ui[t.dataset.r] = +t.value; t.nextElementSibling.textContent = t.value + (t.dataset.r === 'tol' && S.ui.dev === 'shape' ? '%' : ''); paint(); save(); }
  if (t.id === 'name' && S.pts[S.sel]) { S.pts[S.sel].n = t.value; save(); }
  if (t.id === 'bal') { S.ui.bal = t.checked; paint(); save(); }
  if (t.id === 'white') { S.ui.white = t.checked; paint(); save(); }
  if (t.id === 'paper') { S.ui.paper = t.value; paint(); save(); }
});
const cl01 = v => Math.min(1, Math.max(0, v));
const spot = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
const inPane = (p, [x, y]) => [Math.min(p.img.width, Math.max(0, (x - p.x) / p.k)), Math.min(p.img.height, Math.max(0, (y - p.y) / p.k))];
const hits = (p, [x, y], m = 12) => x >= p.vx - m && x <= p.vx + p.vw + m && y >= p.vy - m && y <= p.vy + p.vh + m;
const cellAt = m => panes.find(p => m[0] >= p.cx && m[0] <= p.cx + p.cw && m[1] >= p.cy && m[1] <= p.cy + p.ch) || panes[0];
const setPoint = (i, side, q) => { const p = S.pts[i]; if (side === 'ref') p.r = [q[0] / refW().width, q[1] / refW().height]; else { p.a = f2a(q); p.ok = true; } };
const ptr = new Map(); let pinch = null, space = false;
const state = () => ({ data: snap(), sel: S.sel, split: S.ui.split, knob: S.ui.knob, probe });
function cancelDrag() { if (!drag) return; const o = drag.start; Object.assign(S, JSON.parse(o.data)); S.sel = o.sel; S.ui.split = o.split; S.ui.knob = o.knob; probe = o.probe; drag = null; }
function addMark(pane, m) {
  const open = S.pts.findIndex(p => !p.ok), q = inPane(pane, m);
  if (pane.id === 'art') { if (open < 0) return -1; setPoint(open, 'art', q); return open; }
  if (open >= 0) S.pts.splice(open, 1);
  const G = geo(), t = invSim(fit(), q);
  S.pts.push({ n: `Point ${S.pts.length + 1}`, r: [q[0] / refW().width, q[1] / refW().height], a: f2a([Math.min(G.w, Math.max(0, t[0])), Math.min(G.h, Math.max(0, t[1]))]), ok: false });
  return S.pts.length - 1;
}
const grab = (list, m, pane) => { let k = -1, d = 30; list.forEach((q, i) => { const t = Core.dist(q, m); if (t < d && hits(pane, q, 24)) { d = t; k = i; } }); return k; };
cv.addEventListener('pointerdown', e => {
  if (!panes.length) return;
  const m = spot(e), u = S.ui; try { cv.setPointerCapture(e.pointerId); } catch {}
  ptr.set(e.pointerId, m);
  if (ptr.size === 2) { // a second finger turns whatever the first was doing into a pinch
    cancelDrag(); const [a, b] = [...ptr.values()], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; pinch = { mid, d: Core.dist(a, b), v: cellAt(mid) }; paint(); return;
  }
  if (ptr.size > 2) return;
  const start = state(), pan = { kind: 'pan', pane: cellAt(m), last: m, from: m };
  if (e.button > 0 || space) drag = pan;
  else if (u.tab === 'align') {
    const corners = u.al === 'corners', pane = corners ? panes[0] : panes.find(p => hits(p, m));
    if (pane) {
      const list = corners ? artPx().map(c => at(pane, c)) : S.pts.map(p => at(pane, pane.id === 'ref' ? r2w(p.r) : a2f(p.a)));
      let i = grab(list, m, pane);
      if (i >= 0) { drag = { kind: corners ? 'corner' : 'mark', i, side: pane.id, dx: list[i][0] - m[0], dy: list[i][1] - m[1] }; if (!corners) S.sel = i; }
      else if (corners) drag = pan;
      else if (pane.z > 1) drag = { ...pan, tap: true }; // zoomed in: a tap places, a drag moves the picture
      else { i = addMark(pane, m); if (i >= 0) { drag = { kind: 'mark', i, side: pane.id, dx: 0, dy: 0 }; S.sel = i; } }
    }
  } else if (u.tab === 'compare' && u.cmp === 'slider') drag = { kind: 'split' };
  else if (u.tab === 'values' || u.tab === 'color' || (u.tab === 'dev' && u.dev !== 'shape')) drag = { kind: 'probe' };
  else drag = pan;
  if (drag) { drag.id = e.pointerId; drag.start = start; if (drag.kind === 'split' || drag.kind === 'probe') move(e); cursor(m); paint(); }
});
function cursor(m) {
  const u = S.ui; let c = 'default';
  if ((drag && drag.kind === 'pan' && !drag.tap)) c = 'grabbing'; else if (space) c = 'grab';
  else if (u.tab === 'compare') c = u.cmp === 'slider' ? 'move' : 'grab';
  else if (u.tab === 'values' || u.tab === 'color' || (u.tab === 'dev' && u.dev !== 'shape')) c = 'crosshair';
  else if (u.tab === 'dev') c = 'grab';
  else if (panes.length) { const pane = u.al === 'corners' ? panes[0] : panes.find(p => hits(p, m)); if (pane) c = grab(u.al === 'corners' ? artPx().map(q => at(pane, q)) : S.pts.map(p => at(pane, pane.id === 'ref' ? r2w(p.r) : a2f(p.a))), m, pane) >= 0 ? 'move' : u.al === 'corners' ? 'grab' : 'crosshair'; }
  cv.style.cursor = c;
}
function move(e) {
  const m = spot(e);
  if (ptr.has(e.pointerId)) ptr.set(e.pointerId, m); else { if (e.pointerType === 'mouse') cursor(m); return; }
  if (pinch) { if (ptr.size < 2) return; const [a, b] = [...ptr.values()], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = Math.max(20, Core.dist(a, b)), p = panes.find(q => q.id === pinch.v.id);
    if (p) moveView(p, pinch.mid, mid, d / Math.max(20, pinch.d)); pinch.mid = mid; pinch.d = d; paint(); return; }
  if (!drag || e.pointerId !== drag.id && drag.id !== undefined) return;
  if (drag.kind === 'pan') { if (drag.tap) { if (Core.dist(m, drag.from) < 7) return; drag.tap = false; } const p = panes.find(q => q.id === drag.pane.id); if (p) moveView(p, drag.last, m, 1); drag.last = m; }
  else if (drag.kind === 'split') { const p = panes[0]; S.ui.split = cl01((m[0] - p.x) / p.w); S.ui.knob = cl01((m[1] - p.vy) / p.vh); }
  else if (drag.kind === 'probe') { const p = panes[0]; probe = [cl01((m[0] - p.x) / p.w), cl01((m[1] - p.y) / p.h)]; }
  else { const q = [m[0] + drag.dx, m[1] + drag.dy];
    if (drag.kind === 'corner') { const c = inPane(panes[0], q), next = S.corners.map(v => [...v]); next[drag.i] = [c[0] / S.art.width, c[1] / S.art.height]; if (Core.convex(next)) S.corners = next; }
    else { const pane = panes.find(p => p.id === drag.side); if (pane) setPoint(drag.i, drag.side, inPane(pane, q)); } }
  paint();
}
cv.addEventListener('pointermove', move);
const drop = e => {
  if (!ptr.delete(e.pointerId)) return;
  if (pinch) { if (!ptr.size) pinch = null; paint(); return; }
  if (!drag || e.pointerId !== drag.id) return;
  if (e.type !== 'pointerup') { cancelDrag(); refresh(); return; }
  const d = drag; drag = null;
  if (d.kind === 'mark' && d.side === 'art') S.pts[d.i].ok = true;
  if (d.kind === 'pan' && d.tap) { const p = panes.find(q => q.id === d.pane.id), i = p ? addMark(p, d.from) : -1; if (i >= 0) S.sel = i; }
  if (d.start.data !== snap()) keep(d.start.data);
  cursor(spot(e)); save(); if (S.ui.tab === 'align' && (d.kind !== 'pan' || d.tap)) refresh(); else paint();
};
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(t, drop);
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => {
  e.preventDefault(); if (!panes.length || drag || pinch) return;
  const m = spot(e), px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
  moveView(cellAt(m), m, m, Math.exp(-Math.max(-150, Math.min(150, px)) * (e.ctrlKey ? .01 : .002))); paint();
}, { passive: false });
let gs = 1; // Safari on a Mac reports trackpad pinches this way; on iPhone the pointer code above handles them
cv.addEventListener('gesturestart', e => { e.preventDefault(); gs = 1; });
cv.addEventListener('gesturechange', e => { e.preventDefault(); if (ptr.size || !panes.length) return; const m = spot(e); moveView(cellAt(m), m, m, e.scale / gs); gs = e.scale; paint(); });
addEventListener('keyup', e => { if (e.key === ' ') { space = false; cv.style.cursor = ''; } });
addEventListener('blur', () => { space = false; });
addEventListener('keydown', e => {
  if (e.key === 'Escape') { const o = POPS.find(([, p]) => !$(p).hidden); if (o) { pop(); $(o[0]).focus(); } }
  if (e.target.matches('input[type=text],select') || $('dlg').open || e.altKey) return;
  if (e.metaKey || e.ctrlKey) { if (e.key.toLowerCase() === 'z' && !e.shiftKey && S.ui.tab === 'align' && !drag) { e.preventDefault(); doUndo(); } return; }
  if (e.key === ' ' && cv.matches(':hover')) { e.preventDefault(); if (!space) { space = true; cv.style.cursor = 'grab'; } }
  else if (e.key === '+' || e.key === '=') zoomAll(1.25); else if (e.key === '-') zoomAll(.8); else if (e.key === '0') zoomAll(0);
  else if ('12345'.includes(e.key)) document.querySelectorAll('#tabs button')[e.key - 1].click();
});
cv.addEventListener('keydown', e => {
  const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k) return; e.preventDefault();
  const u = S.ui, n = e.shiftKey ? 10 : 1;
  if (u.tab === 'compare' && u.cmp === 'slider') { u.split = cl01(u.split + k[0] * .01 * n); u.knob = cl01(u.knob + k[1] * .02 * n); }
  else if (u.tab === 'align' && u.al === 'marks' && S.pts[S.sel]) { keep(snap()); const q = a2f(S.pts[S.sel].a); setPoint(S.sel, 'art', [q[0] + k[0] * n, q[1] + k[1] * n]); }
  else if (u.tab === 'values' || u.tab === 'color' || u.tab === 'dev') { probe = probe || [.5, .5]; probe = [cl01(probe[0] + k[0] * .01 * n), cl01(probe[1] + k[1] * .01 * n)]; }
  paint(); save();
});
async function load(file, k) {
  $('busy').hidden = false; pop();
  try {
    const c = await readFile(file), blank = () => { const t = mk(600, 450), x = ctxOf(t); x.fillStyle = '#b5b5b5'; x.fillRect(0, 0, 600, 450); x.fillStyle = '#222'; x.font = '600 28px -apple-system,sans-serif'; x.textAlign = 'center'; x.fillText(k === 'ref' ? 'Choose your artwork' : 'Choose a reference photo', 300, 232); return t; };
    if (S.sample) { S.ref = S.art = blank(); refId++; artId++; S.sample = false; S.names = { ref: 'Not chosen yet', art: 'Not chosen yet' }; }
    S[k] = c; S.names[k] = file.name || ''; k === 'ref' ? refId++ : artId++; S.pts = []; S.sel = -1; undo = []; probe = null; cache = {}; views = {};
    if (k === 'art' || !S.corners || S.art.width === 600) S.corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    if (k === 'art') { S.ui.paper = 'auto'; S.ui.tab = 'align'; S.ui.al = 'corners'; } else { S.ui.tab = 'values'; S.ui.src = 'ref'; }
    refresh(); saveImages();
  } catch { $('panel').insertAdjacentHTML('afterbegin', '<p role="alert"><b>That picture could not be opened.</b> Try a JPEG or PNG. Many computer browsers can’t open iPhone HEIC photos, so export those as JPEG first.</p>'); }
  $('busy').hidden = true;
}
for (const [id, k] of [['fileRef', 'ref'], ['fileArt', 'art']]) $(id).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) load(f, k); });
// Dropping a file on the left half loads the photo, on the right half the artwork.
let over = 0; const side = e => { const b = $('stage').getBoundingClientRect(); return e.clientX < b.left + b.width / 2 ? 'ref' : 'art'; };
const hasFile = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
addEventListener('dragover', e => { if (!hasFile(e)) return; e.preventDefault(); $('drop').hidden = false; $('drop').dataset.side = side(e); clearTimeout(over); over = setTimeout(() => { $('drop').hidden = true; }, 400); });
addEventListener('drop', e => { if (!hasFile(e)) return; e.preventDefault(); clearTimeout(over); $('drop').hidden = true; const f = e.dataTransfer.files[0]; if (f) load(f, side(e)); });

// ---------- keeping work between visits ----------
const store = fn => new Promise((ok, no) => { const r = indexedDB.open('art-check', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => no(r.error);
  r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'), q = fn(t.objectStore('kv')); t.oncomplete = () => { ok(q && q.result); r.result.close(); }; t.onerror = t.onabort = () => no(t.error); }; });
let timer = 0;
const save = () => { clearTimeout(timer); timer = setTimeout(() => { const v = { ui: S.ui, names: S.names, sample: S.sample, corners: S.corners, pts: S.pts }; try { store(s => s.put(v, 'state')).catch(() => {}); } catch {} }, 250); };
const blobOf = c => new Promise(r => c.toBlob(r, 'image/jpeg', .93));
async function saveImages() { try { const r = await blobOf(S.ref), a = await blobOf(S.art), rb = await r.arrayBuffer(), ab = await a.arrayBuffer(); await store(s => { s.put(rb, 'ref'); return s.put(ab, 'art'); }); save(); } catch {} }
async function start() {
  try { const v = await store(s => s.get('state'));
    if (v) { for (const k in S.ui) if (v.ui && k in v.ui) S.ui[k] = v.ui[k];
      if (!v.sample) { const [r, a] = [await store(s => s.get('ref')), await store(s => s.get('art'))]; if (r && a) { S.ref = await readFile(new Blob([r])); S.art = await readFile(new Blob([a])); S.corners = v.corners; S.pts = v.pts; S.names = v.names || {}; } } }
  } catch {}
  if (!S.ref) { const s = Sample.make(); S.ref = fromData(s.ref); S.art = fromData(s.art); S.corners = s.corners; S.pts = s.pts; S.sample = true; S.ui.paper = 'ref'; }
  refId++; artId++; $('dl').hidden = window.top !== window; refresh();
  const ro = new ResizeObserver(() => paint()); ro.observe($('stage'));
}
start();
if (window.top === window && 'serviceWorker' in navigator && location.protocol === 'https:' ) navigator.serviceWorker.register('sw.js').catch(() => {});
}

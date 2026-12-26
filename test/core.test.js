const test = require('node:test'), A = require('node:assert/strict');
const Core = global.Core = require('../core.js'), Sample = require('../sample.js');
const near = (a, b, e, m) => A.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
test('homography maps corners and inverts', () => {
  const p = [[0, 0], [9, 0], [9, 7], [0, 7]], q = [[1, 2], [8, 1], [9, 8], [0, 9]];
  const H = Core.homography(p, q), I = Core.homography(q, p);
  p.forEach((c, i) => Core.project(H, c).forEach((v, k) => near(v, q[i][k], 1e-9)));
  Core.project(I, Core.project(H, [3, 4])).forEach((v, k) => near(v, [3, 4][k], 1e-9));
});
test('lightness endpoints and gray round trip', () => {
  near(Core.lab(0, 0, 0)[0], 0, .01); near(Core.lab(255, 255, 255)[0], 100, .05);
  for (const g of [10, 60, 128, 220]) near(Core.gray(Core.lab(g, g, g)[0]), g, .6);
});
test('fit recovers scale, turn and shift', () => {
  const s = { a: 1.2, b: .3, x: 5, y: -7 }, f = [[0, 0], [10, 0], [10, 8], [2, 9]];
  const r = Core.robustFit(f, f.map(p => Core.applySim(s, p)));
  for (const k in s) near(r[k], s[k], 1e-6, k);
});
test('blur keeps flat areas flat and ignores masked pixels', () => {
  const w = 20, h = 20, L = new Float32Array(400).fill(50), M = new Float32Array(400).fill(1);
  for (let i = 0; i < 400; i += 20) { L[i] = 0; M[i] = 0; }
  const b = Core.blur(L, M, w, h, 3);
  near(b[1], 50, 1e-3); near(b[210], 50, 1e-3);
});
test('balance finds a known gain and offset', () => {
  const n = 100, M = new Float32Array(n).fill(1), z = new Float32Array(n);
  const L = Float32Array.from({ length: n }, (_, i) => i * .6 + 10), R = L.map(v => v * 1.25 - 4);
  const b = Core.balance({ L: R, A: z, B: z, M }, { L, A: z, B: z, M });
  near(b.gain, 1.25, 1e-3); near(b.off, -4, 1e-2);
});
test('sample: only the cone tip deviates, 6% too high', () => {
  const s = Sample.make(), { W, H } = Sample, sheet = [[0, 0], [W, 0], [W, H], [0, H]];
  const T = Core.homography(s.corners, sheet);
  const a = s.pts.map(p => Core.project(T, p.a)), r = s.pts.map(p => [p.r[0] * W, p.r[1] * H]);
  const fit = Core.robustFit(a, r);
  s.pts.forEach((p, i) => { const q = Core.applySim(fit, a[i]);
    near((q[0] - r[i][0]) / H * 100, 0, .6, p.n); near((q[1] - r[i][1]) / H * 100, p.n === 'Cone tip' ? -6 : 0, .6, p.n); });
});
test('sheet shape is recovered from an angled photo', () => {
  const W = 1400, H = 1050, shoot = (r, tx, ty, f) => [[-r, -1], [r, -1], [r, 1], [-r, 1]].map(([x, y]) => {
    const a = [x * Math.cos(ty), y, x * Math.sin(ty)], b = [a[0], a[1] * Math.cos(tx) - a[2] * Math.sin(tx), a[1] * Math.sin(tx) + a[2] * Math.cos(tx) + 5];
    return [W / 2 + f * W * b[0] / b[2], H / 2 + f * W * b[1] / b[2]]; });
  for (const r of [.75, 1, 1.25, 1.5]) for (const [tx, ty] of [[0, 0], [.4, 0], [0, .35], [.4, .3], [.03, .02]])
    near(Core.quadRatio(shoot(r, tx, ty, .72), W, H) / r, 1, .01, `r${r} tilt ${tx},${ty}`);
  near(Core.quadRatio(shoot(1.25, .5, .45, 1.44), W, H) / 1.25, 1, .02, 'zoomed lens');
});

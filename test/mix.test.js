const test = require('node:test'), A = require('node:assert/strict');
const Core = global.Core = require('../core.js'), Mix = require('../mix.js');
const at = s => { const i = Mix.PAINTS.findIndex(p => p.short === s); A.ok(i >= 0, s); return i; };
const mix = (...p) => Mix.mixLab(p.map(([s]) => at(s)), p.map(([, n]) => n));
const chroma = c => Math.hypot(c[1], c[2]);
test('Lab to sRGB undoes sRGB to Lab', () => {
  for (const c of [[0, 0, 0], [255, 255, 255], [200, 40, 30], [30, 60, 160], [90, 120, 70]]) Core.rgb(Core.lab(...c)).forEach((v, i) => A.ok(Math.abs(v - c[i]) <= 1, `${v} vs ${c[i]}`));
});
test('paints mix like paint', () => {
  A.ok(mix(['lemon yellow', 3], ['cerulean', 1])[1] < -15, 'yellow and blue make green');
  A.ok(chroma(mix(['ultramarine', 2], ['burnt sienna', 1])) < 12, 'ultramarine and burnt sienna make a near neutral');
  A.ok(mix(['ultramarine', 2], ['burnt sienna', 1])[0] < 30, 'and a dark one');
  A.ok(mix(['white', 4], ['ultramarine', 1])[2] < -30, 'white and ultramarine make a clear light blue');
  A.ok(mix(['white', 6], ['alizarin', 1])[1] > 20, 'alizarin and white make pink');
});
test('recipes recover a known mix and stay simple', () => {
  for (const m of [[['white', 4], ['cad red', 1]], [['burnt umber', 1]], [['white', 3], ['viridian', 1], ['burnt sienna', 2]]]) {
    const r = Mix.recipe(mix(...m)); A.ok(r.off < 2, `off by ${r.off}`); A.ok(r.items.length <= m.length);
  }
});
test('recipes can leave out white and report colors out of reach', () => {
  const pale = Core.lab(240, 225, 210), r = Mix.recipe(pale, false);
  A.ok(r.items.every(p => p.short !== 'white')); A.ok(r.off > Mix.recipe(pale).off);
  A.ok(Mix.recipe(Core.lab(255, 0, 255)).off > 10);
});
test('main colors finds flat areas, a small accent, and skips masked pixels', () => {
  const n = 1000, I = { L: new Float32Array(n), A: new Float32Array(n), B: new Float32Array(n), M: new Float32Array(n).fill(1) };
  for (let i = 0; i < n; i++) { if (i < 600) I.L[i] = 80; else if (i < 970) I.L[i] = 20; else { I.L[i] = 50; I.A[i] = 60; } }
  I.M.fill(0, 0, 100);
  const c = Mix.mainColors(I, 6);
  A.equal(c.length, 3); A.ok(Math.abs(c[0].share - 500 / 900) < .01); A.ok(Math.abs(c[2].lab[1] - 60) < 1);
});

// A picture from a function giving Lab at each pixel, or null outside it.
const pic = (w, h, fn) => { const I = { L: new Float32Array(w * h), A: new Float32Array(w * h), B: new Float32Array(w * h), M: new Float32Array(w * h), w, h };
  for (let i = 0; i < w * h; i++) { const c = fn(i % w, i / w | 0); if (c) { [I.L[i], I.A[i], I.B[i]] = c; I.M[i] = 1; } } return I; };
test('patches split by value first, then by color, lightest first', () => {
  const I = pic(80, 60, (x, y) => x < 4 ? null : y < 30 ? (x < 50 ? [85, 0, 40] : [88, 0, -30]) : [20 + x / 20, 1, 1]), P = Mix.patches(I, 4, 3);
  A.deepEqual(P.list.map(p => p.step), [3, 3, 0]);
  A.ok(P.list[0].lab[2] > 35 && P.list[1].lab[2] < -25, 'larger patch first within a step');
  A.ok(Math.abs(P.list.reduce((s, p) => s + p.share, 0) - 1) < 1e-9); A.equal(P.id[0], Mix.NONE);
  P.list.forEach((p, k) => { A.equal(P.id[p.at[1] * 80 + p.at[0]], k); A.equal(Core.step(p.lab[0], 4), p.step); });
  A.equal(Mix.patches(I, 4, 1).list.length, 2, 'one color per step');
});
test('near-identical colors share a patch', () => A.equal(Mix.patches(pic(40, 40, x => [50, x < 20 ? 0 : 4, 0]), 3, 4).list.length, 1));
test('specks and slivers are absorbed, larger patches stay', () => {
  const I = pic(100, 100, (x, y) => x === 50 || (x > 10 && x < 14 && y > 10 && y < 14) ? [90, 0, 0] : x > 70 && y > 70 ? [10, 0, 0] : [50, 0, 0]);
  A.equal(Mix.patches(I, 3, 2).list.length, 3);
  const P = Mix.patches(I, 3, 2, 3, 100); A.deepEqual(P.list.map(p => p.step), [1, 0]); A.ok(Math.abs(P.list[1].share - .0841) < .01);
});

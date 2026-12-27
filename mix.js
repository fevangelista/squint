// Paint mixing for Squint. No DOM access, so it also runs under Node for tests.
// Paints are mixed as pigments (Kubelka–Munk: light absorbed and scattered at each wavelength), not as
// RGB, so blue and yellow make green. The curves are typical shapes for each pigment, not measurements of a brand.
const Mix = (() => {
  // [name, short name, scattering (white = 1; low is transparent), reflectance in % from 400 to 700 nm in steps of 20]
  const PAINTS = [
    ['Titanium white', 'white', 1, [60, 88, 93, 95, 95, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96]],
    ['Lemon yellow', 'lemon yellow', .45, [6, 6, 6, 8, 20, 52, 76, 84, 86, 87, 88, 88, 88, 88, 88, 88]],
    ['Cadmium yellow', 'cad yellow', .5, [5, 5, 5, 5, 5, 9, 38, 68, 78, 83, 86, 87, 87, 87, 87, 87]],
    ['Orange', 'orange', .5, [5, 5, 5, 5, 5, 5, 5, 9, 30, 60, 74, 80, 82, 83, 84, 84]],
    ['Cadmium red', 'cad red', .5, [4, 4, 4, 4, 4, 4, 4, 4, 4, 7, 35, 62, 72, 76, 78, 80]],
    ['Alizarin crimson', 'alizarin', .08, [5, 4.5, 3.5, 2.5, 1.8, 1.4, 1.2, 1.2, 1.3, 2, 6, 16, 25, 30, 33, 36]],
    ['Ultramarine blue', 'ultramarine', .12, [7, 11, 14, 11, 6, 3, 1.7, 1.2, 1, .9, .9, 1, 1.2, 1.8, 3.5, 7]],
    ['Cerulean blue', 'cerulean', .45, [22, 28, 36, 42, 42, 34, 22, 13, 8, 6.5, 6, 6, 6.5, 7, 8, 12]],
    ['Viridian', 'viridian', .1, [4, 4, 6, 10, 17, 22, 19, 12, 6, 3, 2, 1.6, 1.6, 1.8, 2.5, 4]],
    ['Burnt sienna', 'burnt sienna', .35, [1.8, 1.8, 1.8, 1.8, 1.9, 2, 2.3, 2.8, 4.5, 8.5, 13, 16, 18, 19, 20, 22]],
    ['Burnt umber', 'burnt umber', .3, [1.2, 1.2, 1.2, 1.2, 1.3, 1.4, 1.6, 1.9, 2.4, 3.2, 4, 4.6, 5, 5.4, 5.8, 6.5]],
  ].map(([name, short, s, r]) => ({ name, short, s, k: r.map(v => s * (1 - v / 100) ** 2 / (2 * v / 100)) }));
  const WHITE = 0, N = 16;

  // CIE 1931 observer under D65 daylight, scaled so a perfect reflector is exactly white.
  const D65 = [82.75, 93.43, 104.86, 117.81, 115.92, 109.35, 104.79, 104.41, 100, 95.79, 90.01, 87.7, 83.7, 80.21, 78.28, 71.61];
  const [WX, WY, WZ] = [
    [.0143, .1344, .3483, .2908, .0956, .0049, .0633, .2904, .5945, .9163, 1.0622, .8544, .4479, .1649, .0468, .0114],
    [.0004, .004, .023, .06, .139, .323, .71, .954, .995, .87, .631, .381, .175, .061, .017, .0041],
    [.0679, .6456, 1.7471, 1.6692, .813, .272, .0782, .0203, .0039, .0017, .0008, .0002, 0, 0, 0, 0],
  ].map(c => { const w = c.map((v, i) => v * D65[i]), t = w.reduce((a, b) => a + b); return w.map(v => v / t); });

  // Color of a mix, as Lab. `idx` are places in PAINTS and `parts` their amounts.
  function mixLab(idx, parts) {
    let X = 0, Y = 0, Z = 0, s = 0;
    for (let j = 0; j < idx.length; j++) s += parts[j] * PAINTS[idx[j]].s;
    for (let i = 0; i < N; i++) {
      let k = 0; for (let j = 0; j < idx.length; j++) k += parts[j] * PAINTS[idx[j]].k[i];
      const q = k / s, r = 1 + q - Math.sqrt(q * q + 2 * q);
      X += r * WX[i]; Y += r * WY[i]; Z += r * WZ[i];
    }
    return Core.xyzLab(X, Y, Z);
  }
  // Perceived difference (CIE94), forgiving of small shifts in already strong colors.
  function diff(t, L, a, b) {
    const c = Math.hypot(t[1], t[2]), dc = Math.hypot(a, b) - c, dl = L - t[0], h2 = Math.max(0, (a - t[1]) ** 2 + (b - t[2]) ** 2 - dc * dc);
    return Math.sqrt(dl * dl + (dc / (1 + .045 * c)) ** 2 + h2 / (1 + .015 * c) ** 2);
  }

  // Every mix of up to three paints in amounts that are easy to measure out by eye. White goes further, for pale tints.
  const PARTS = [1, 2, 3, 4, 6, 8, 12, 16], TINT = [...PARTS, 24, 40, 80, 150], gcd = (a, b) => b ? gcd(b, a % b) : a;
  let table = null;
  function build() {
    const out = [], add = (idx, parts) => out.push({ idx, parts, lab: mixLab(idx, parts), cost: .8 * (idx.length - 1) + .25 * Math.log2(parts.reduce((a, b) => a + b)) });
    const n = PAINTS.length;
    for (let a = 0; a < n; a++) {
      add([a], [1]);
      for (let b = a + 1; b < n; b++) for (const p of a === WHITE ? TINT : PARTS) for (const q of PARTS) {
        if (p > 16 && q > 4) continue; // pale tints: only a touch of anything else
        const g = gcd(p, q);
        if (g === 1) add([a, b], [p, q]);
        for (let c = b + 1; c < n; c++) for (const r of PARTS) if (gcd(g, r) === 1 && !(p > 16 && r > 4)) add([a, b, c], [p, q, r]);
      }
    }
    return out;
  }
  // Best recipe for a Lab color. A simpler mix wins when the difference is too small to notice.
  function recipe(lab, white = true) {
    table = table || build();
    let best = null, score = Infinity;
    for (const m of table) {
      if (!white && m.idx[0] === WHITE) continue;
      const s = m.cost + diff(lab, m.lab[0], m.lab[1], m.lab[2]);
      if (s < score) { score = s; best = m; }
    }
    const items = best.idx.map((p, i) => ({ ...PAINTS[p], parts: best.parts[i] })).sort((a, b) => b.parts - a.parts);
    return { items, lab: best.lab, off: diff(lab, ...best.lab) };
  }

  // Main colors of a picture (k-means in Lab), largest share first.
  function mainColors({ L, A, B, M }, n) {
    const px = [], every = Math.max(1, Math.floor(L.length / 6000));
    for (let i = 0; i < L.length; i += every) if (M[i]) px.push([L[i], A[i], B[i]]);
    if (!px.length) return [];
    const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    const mean = list => [0, 1, 2].map(k => list.reduce((s, p) => s + p[k], 0) / list.length);
    let mid = [mean(px)], sets = [px];
    while (mid.length < n) { // start each new group at the color worst served so far, so small accents are found
      let far = 0, at = null; for (const p of px) { const d = Math.min(...mid.map(m => d2(p, m))); if (d > far) { far = d; at = p; } }
      if (far < 9) break;
      mid.push(at);
      for (let t = 0; t < (mid.length === n ? 12 : 3); t++) {
        sets = mid.map(() => []);
        for (const p of px) { let k = 0, d = Infinity; mid.forEach((m, j) => { const e = d2(p, m); if (e < d) { d = e; k = j; } }); sets[k].push(p); }
        mid = mid.map((m, j) => sets[j].length ? mean(sets[j]) : m);
      }
    }
    return mid.map((lab, i) => ({ lab, share: sets[i].length / px.length })).filter(c => c.share).sort((a, b) => b.share - a.share);
  }
  // Flat patches: the picture split into n value steps, then each step into at most `per` colors that differ in hue
  // or strength. Takes an already softened picture. `r` rounds off slivers and `min` is the smallest patch kept, in pixels.
  // Returns a patch number for each pixel (NONE outside the picture) and the patches, lightest step first.
  const NONE = 255;
  function patches({ L, A, B, M, w, h }, n, per, r = 0, min = 0) {
    const N = L.length, all = [], groups = Array.from({ length: n }, () => []);
    let id = new Uint8Array(N).fill(NONE), total = 0;
    for (let i = 0; i < N; i++) if (M[i]) { groups[Core.step(L[i], n)].push(i); total++; }
    for (let k = n - 1; k >= 0; k--) {
      const px = groups[k]; if (!px.length) continue;
      const few = px.length > 12000 ? Math.floor(px.length / 6000) : 1, m = Math.ceil(px.length / few), zero = new Float32Array(m); // value is settled, so only a and b count
      const pick = c => { const o = new Float32Array(m); for (let i = 0; i < m; i++) o[i] = c[px[i * few]]; return o; };
      const mid = mainColors({ L: zero, A: pick(A), B: pick(B), M: new Uint8Array(m).fill(1) }, per).map(c => ({ a: c.lab[1], b: c.lab[2], s: c.share }));
      for (;;) { // colors too alike to be worth two mixes become one
        let best = 6, at = null;
        for (let i = 0; i < mid.length; i++) for (let j = i + 1; j < mid.length; j++) { const d = Math.hypot(mid[i].a - mid[j].a, mid[i].b - mid[j].b); if (d < best) { best = d; at = [i, j]; } }
        if (!at) break;
        const [p, q] = at.map(i => mid[i]), s = p.s + q.s; mid.splice(at[1], 1); mid[at[0]] = { a: (p.a * p.s + q.a * q.s) / s, b: (p.b * p.s + q.b * q.s) / s, s };
      }
      const first = all.length, c = mid.length, ma = Float64Array.from(mid, q => q.a), mb = Float64Array.from(mid, q => q.b), sum = new Float64Array(c * 4);
      for (let p = 0; p < px.length; p++) {
        const i = px[p], a = A[i], b = B[i]; let j = 0, d = Infinity;
        for (let q = 0; q < c; q++) { const e = (a - ma[q]) ** 2 + (b - mb[q]) ** 2; if (e < d) { d = e; j = q; } }
        id[i] = first + j; j *= 4; sum[j]++; sum[j + 1] += L[i]; sum[j + 2] += a; sum[j + 3] += b;
      }
      // The average of pixels in one step is in that step too, so a patch never changes value.
      for (let j = 0; j < c * 4; j += 4) all.push({ step: k, lab: [1, 2, 3].map(q => sum[j + q] / Math.max(1, sum[j])) });
    }
    if (r >= 1 && all.length > 1) { // each pixel takes the patch most common around it
      const top = new Uint16Array(N), out = new Uint8Array(N).fill(NONE), R = Math.round(r), col = new Uint16Array(w);
      for (let k = 0; k < all.length; k++) {
        col.fill(0); // how many of this patch's pixels are in each column of the window
        for (let y = 0; y < Math.min(R, h); y++) for (let x = 0, i = y * w; x < w; x++, i++) if (id[i] === k) col[x]++;
        for (let y = 0; y < h; y++) {
          if (y + R < h) for (let x = 0, i = (y + R) * w; x < w; x++, i++) if (id[i] === k) col[x]++;
          if (y > R) for (let x = 0, i = (y - R - 1) * w; x < w; x++, i++) if (id[i] === k) col[x]--;
          let sum = 0; for (let x = 0; x < Math.min(R, w); x++) sum += col[x];
          for (let x = 0, i = y * w; x < w; x++, i++) {
            if (x + R < w) sum += col[x + R]; if (x > R) sum -= col[x - R - 1];
            if (sum > top[i] && M[i]) { top[i] = sum; out[i] = k; }
          }
        }
      }
      id = out;
    }
    const queue = new Int32Array(N);
    let seen = new Uint8Array(N);
    const area = start => { // fills queue with the connected area around a pixel; returns its size and its neighbours' share of the border
      const k = id[start], edge = new Map(); let head = 0, tail = 1; queue[0] = start; seen[start] = 1;
      const visit = j => { if (id[j] === k) { if (!seen[j]) { seen[j] = 1; queue[tail++] = j; } } else if (id[j] !== NONE) edge.set(id[j], (edge.get(id[j]) || 0) + 1); };
      while (head < tail) { const i = queue[head++], x = i % w; if (x) visit(i - 1); if (x < w - 1) visit(i + 1); if (i >= w) visit(i - w); if (i < N - w) visit(i + w); }
      return { size: tail, edge };
    };
    for (let pass = 0, moved = min > 1; moved && pass < 6; pass++) { // small areas join the neighbour they touch most
      moved = false; seen.fill(0);
      for (let i = 0; i < N; i++) if (id[i] !== NONE && !seen[i]) {
        const { size, edge } = area(i); if (size >= min || !edge.size) continue;
        const to = [...edge].sort((p, q) => q[1] - p[1])[0][0];
        for (let j = 0; j < size; j++) id[queue[j]] = to; moved = true;
      }
    }
    // Share of the picture, and a point well inside each patch: the middle of its longest row.
    const info = all.map(() => ({ count: 0, run: 0, at: null }));
    for (let y = 0, i = 0; y < h; y++) for (let x = 0, run = 0; x < w; x++, i++) {
      const k = id[i]; run = x && id[i - 1] === k ? run + 1 : 1; if (k === NONE) continue;
      const q = info[k]; q.count++; if (run > q.run) { q.run = run; q.at = [x - (run >> 1), y]; }
    }
    const order = all.map((_, k) => k).filter(k => info[k].count).sort((p, q) => all[q].step - all[p].step || info[q].count - info[p].count), to = new Uint8Array(256).fill(NONE);
    order.forEach((k, i) => { to[k] = i; });
    return { id: id.map(k => to[k]), w, h, list: order.map(k => ({ ...all[k], share: info[k].count / total, at: info[k].at })) };
  }
  // Average color around a point, or null outside the picture.
  function average({ L, A, B, M, w, h }, x, y, r) {
    let n = 0, l = 0, a = 0, b = 0;
    for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) {
      const k = j * w + i; if (!M[k] || (i - x) ** 2 + (j - y) ** 2 > r * r) continue;
      n++; l += L[k]; a += A[k]; b += B[k];
    }
    return n ? [l / n, a / n, b / n] : null;
  }
  return { PAINTS, mixLab, recipe, mainColors, patches, NONE, average };
})();
if (typeof module !== 'undefined') module.exports = Mix;

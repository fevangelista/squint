// Draws the still life the app opens with: a "photo" and a "painting" of it with known mistakes.
const Sample = (() => {
  const W = 900, H = 700;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const REF = { ball: [300, 455, 120], cup: [585, 330, 105, 240], cone: [735, 210, 85, 370] };
  const ART = { ball: [300, 455, 120], cup: [585, 330, 105, 240], cone: [735, 168, 85, 412] };
  const marks = g => [
    ['Ball left edge', [g.ball[0] - g.ball[2], g.ball[1]]], ['Ball top', [g.ball[0], g.ball[1] - g.ball[2]]],
    ['Cup rim left', [g.cup[0] - g.cup[2], g.cup[1]]], ['Cup base left', [g.cup[0] - g.cup[2], g.cup[1] + g.cup[3]]],
    ['Cone tip', [g.cone[0], g.cone[1]]], ['Cone base right', [g.cone[0] + g.cone[2], g.cone[1] + g.cone[3]]]];
  function render(g, paint) {
    const d = new Uint8ClampedArray(W * H * 4);
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const [bx, by, br] = g.ball, [cx, cy, cw, ch] = g.cup, [kx, ky, kw, kh] = g.cone;
    for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
      let c = y < 430 ? mix([128, 133, 130], [84, 88, 90], x / W) : mix([176, 158, 132], [120, 104, 86], cl((x - 200) / 800));
      const sh = (sx, sy, rx, ry) => { const q = Math.hypot((x - sx) / rx, (y - sy) / ry); c = mix(c, [44, 38, 38], cl((1.1 - q) * 3) * .8); };
      sh(bx + 85, by + br - 8, 165, 26); sh(cx + 90, cy + ch, 170, 30); sh(kx + 80, ky + kh, 130, 22);
      const ty = (y - ky) / kh, hw = kw * ty;
      if (ty > 0 && y < ky + kh + 18 * Math.sqrt(Math.max(0, 1 - ((x - kx) / kw) ** 2)) && Math.abs(x - kx) < Math.min(hw, kw)) {
        const u = (x - kx) / hw; c = mix([232, 212, 160], [92, 72, 50], cl(.5 + u * .62));
      }
      const e = (x - cx) / cw, rim = Math.sqrt(Math.max(0, 1 - e * e)) * 24;
      if (Math.abs(e) < 1 && y > cy - rim && y < cy + ch + rim) {
        c = mix([156, 184, 204], [24, 40, 62], cl(.42 + e * .66));
        if (Math.hypot(e, (y - cy) / 24) < 1) c = mix([30, 44, 60], [110, 136, 154], cl(.5 + e * .6));
      }
      const u = (x - bx) / br, v = (y - by) / br, q = u * u + v * v;
      if (q < 1) {
        const l = -u * .55 - v * .6 + Math.sqrt(1 - q) * .58;
        c = l > 0 ? mix([134, 44, 20], [246, 160, 66], cl(l * 1.05)) : mix([134, 44, 20], [70, 24, 22], cl(-l * 2.4));
        if (l > .975) c = mix(c, [255, 246, 226], cl((l - .975) * 40));
      }
      if (paint) { // darks too timid, colour duller, brushy grain
        const m = (c[0] + c[1] + c[2]) / 3, lift = cl(1 - m / 130) * 90;
        const stroke = Math.sin((x + y * .6) * .16 + Math.sin(y * .05) * 2) * 3;
        c = mix(c, [m, m, m], .28).map(t => t + lift + stroke + (rnd() - .5) * 12);
      } else { const n = (rnd() - .5) * 5; c = c.map(t => t + n); }
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
    return { data: d, width: W, height: H };
  }
  const corners = [[.09, .13], [.93, .08], [.96, .86], [.05, .92]];
  function make() {
    const P = 1100, Q = 900, ref = render(REF, false), flat = render(ART, true);
    const quad = corners.map(([x, y]) => [x * P, y * Q]), sheet = [[0, 0], [W, 0], [W, H], [0, H]];
    const toSheet = Core.homography(quad, sheet), toPhoto = Core.homography(sheet, quad);
    const art = Core.warp(flat, toSheet, P, Q);
    for (let y = 0, o = 0; y < Q; y++) for (let x = 0; x < P; x++, o += 4) if (art.data[o + 3] < 128) {
      const g = 60 + Math.sin(y * .09 + Math.sin(x * .008) * 3) * 6;
      art.data.set([g + 18, g + 4, g - 8, 255], o);
    } else art.data[o + 3] = 255;
    const a = marks(ART), pts = marks(REF).map(([n, r], i) => {
      const p = Core.project(toPhoto, a[i][1]);
      return { n, r: [r[0] / W, r[1] / H], a: [p[0] / P, p[1] / Q], ok: true };
    });
    return { ref, art, corners: corners.map(c => [...c]), pts };
  }
  return { make, W, H };
})();
if (typeof module !== 'undefined') module.exports = Sample;

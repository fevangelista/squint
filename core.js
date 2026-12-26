// Image maths for Squint. No DOM access, so it also runs under Node for tests.
const Core = (() => {
  // Homography taking four points to four points. Returns 9 numbers.
  function homography(from, to) {
    const A = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = from[i], [u, v] = to[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) {
        const f = A[r][c] / A[c][c];
        if (f) for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
      }
    }
    return [...A.map((row, i) => row[8] / row[i]), 1];
  }
  function project(H, [x, y]) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  }
  // Resample src ({data,width,height}) into w×h, H maps output pixels to source pixels.
  function warp(src, H, w, h) {
    const out = new Uint8ClampedArray(w * h * 4), { data: s, width: W, height: K } = src;
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
      const q = H[6] * x + H[7] * y + H[8];
      const u = (H[0] * x + H[1] * y + H[2]) / q, v = (H[3] * x + H[4] * y + H[5]) / q;
      if (!(u > -1 && v > -1 && u < W && v < K)) continue;
      const cu = Math.min(Math.max(u, 0), W - 1), cv = Math.min(Math.max(v, 0), K - 1);
      const x0 = cu | 0, y0 = cv | 0, x1 = Math.min(x0 + 1, W - 1), y1 = Math.min(y0 + 1, K - 1);
      const fx = cu - x0, fy = cv - y0;
      const a = (y0 * W + x0) * 4, b = (y0 * W + x1) * 4, c = (y1 * W + x0) * 4, d = (y1 * W + x1) * 4;
      for (let k = 0; k < 4; k++)
        out[o + k] = (s[a + k] * (1 - fx) + s[b + k] * fx) * (1 - fy) + (s[c + k] * (1 - fx) + s[d + k] * fx) * fy;
    }
    return { data: out, width: w, height: h };
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // True width/height of a rectangular sheet photographed at an angle (Zhang & He's whiteboard method).
  // The lens focal length is solved for when the corners pin it down, else taken as a phone's main camera.
  function quadRatio(c, w, h) {
    const m = ([x, y]) => [x - w / 2, y - h / 2, 1], long = Math.max(w, h);
    const [m1, m2, m4, m3] = c.map(m);
    const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], d = cross(m1, m4);
    const k2 = dot(d, m3) / dot(cross(m2, m4), m3), k3 = dot(d, m2) / dot(cross(m3, m4), m2);
    const n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]);
    let f = .72 * long;
    if (Math.min(Math.abs(n2[2]), Math.abs(n3[2])) > .08) {
      const q = Math.sqrt(-(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]));
      if (q > .5 * long && q < 4 * long) f = q;
    }
    const r = Math.hypot(n2[0] / f, n2[1] / f, n2[2]) / Math.hypot(n3[0] / f, n3[1] / f, n3[2]);
    return r > .1 && r < 10 ? r : (dist(c[0], c[1]) + dist(c[3], c[2])) / (dist(c[0], c[3]) + dist(c[1], c[2]));
  }
  function convex(c) {
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4], d = c[(i + 2) % 4];
      if ((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) <= 1e-6) return false;
    }
    return true;
  }

  // Scale + rotation + shift taking `from` to `to`, as {a,b,x,y}: X = a·x − b·y + x0, Y = b·x + a·y + y0.
  function similarity(from, to, wt) {
    let W = 0, fx = 0, fy = 0, tx = 0, ty = 0;
    from.forEach((p, i) => { const w = wt ? wt[i] : 1; W += w; fx += w * p[0]; fy += w * p[1]; tx += w * to[i][0]; ty += w * to[i][1]; });
    fx /= W; fy /= W; tx /= W; ty /= W;
    let n = 0, a = 0, b = 0;
    from.forEach((p, i) => {
      const w = wt ? wt[i] : 1, x = p[0] - fx, y = p[1] - fy, u = to[i][0] - tx, v = to[i][1] - ty;
      n += w * (x * x + y * y); a += w * (x * u + y * v); b += w * (x * v - y * u);
    });
    if (n < 1e-9) return null;
    a /= n; b /= n;
    return { a, b, x: tx - a * fx + b * fy, y: ty - b * fx - a * fy };
  }
  const applySim = (s, [x, y]) => [s.a * x - s.b * y + s.x, s.b * x + s.a * y + s.y];
  // Reweighted so that one misplaced landmark stands out instead of dragging the rest off.
  function robustFit(from, to) {
    let s = similarity(from, to);
    if (!s || from.length < 4) return s;
    const xs = to.map(p => p[0]), ys = to.map(p => p[1]);
    const eps = 0.003 * Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 1e-9;
    for (let i = 0; i < 60; i++) {
      const next = similarity(from, to, from.map((p, k) => 1 / Math.max(eps, dist(applySim(s, p), to[k]))));
      if (!next) break;
      s = next;
    }
    return s;
  }

  const lin = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  function lab(r, g, b) {
    r = lin[r]; g = lin[g]; b = lin[b];
    return xyzLab((.4124 * r + .3576 * g + .1805 * b) / .95047, .2126 * r + .7152 * g + .0722 * b, (.0193 * r + .1192 * g + .9505 * b) / 1.08883);
  }
  // X, Y and Z as shares of white.
  function xyzLab(X, Y, Z) { const x = f(X), y = f(Y), z = f(Z); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  // Nearest sRGB color, 0–255 each.
  function rgb([L, a, b]) {
    const y = (L + 16) / 116, inv = t => t > .206893 ? t ** 3 : (t - 16 / 116) / 7.787;
    const X = inv(y + a / 500) * .95047, Y = inv(y), Z = inv(y - b / 200) * 1.08883;
    return [3.2406 * X - 1.5372 * Y - .4986 * Z, -.9689 * X + 1.8758 * Y + .0415 * Z, .0557 * X - .204 * Y + 1.057 * Z]
      .map(v => Math.round(255 * Math.min(1, Math.max(0, v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055))));
  }
  // sRGB gray level for a lightness 0–100.
  function gray(L) {
    const y = L > 8 ? ((L + 16) / 116) ** 3 : L / 903.3;
    return 255 * Math.min(1, Math.max(0, y <= .0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - .055));
  }
  function toLab(img) {
    const n = img.width * img.height, d = img.data;
    const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), M = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      if (d[p + 3] < 250) continue;
      const v = lab(d[p], d[p + 1], d[p + 2]);
      L[i] = v[0]; A[i] = v[1]; B[i] = v[2]; M[i] = 1;
    }
    return { L, A, B, M, w: img.width, h: img.height };
  }
  function box(src, w, h, r) {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    const pass = (s, d, n, m, step, line) => {
      for (let j = 0; j < m; j++) {
        const o = j * line; let sum = 0, c = 0;
        for (let i = 0; i < Math.min(r, n); i++) { sum += s[o + i * step]; c++; }
        for (let i = 0; i < n; i++) {
          if (i + r < n) { sum += s[o + (i + r) * step]; c++; }
          if (i - r - 1 >= 0) { sum -= s[o + (i - r - 1) * step]; c--; }
          d[o + i * step] = sum / c;
        }
      }
    };
    pass(src, tmp, w, h, 1, w); pass(tmp, out, h, w, w, 1);
    return out;
  }
  // Near-gaussian blur that ignores pixels outside the mask.
  function blur(src, M, w, h, r) {
    r = Math.round(r);
    if (r < 1) return src;
    let v = new Float32Array(src.length), m = M;
    for (let i = 0; i < v.length; i++) v[i] = src[i] * M[i];
    for (let k = 0; k < 2; k++) { v = box(v, w, h, r); m = box(m, w, h, r); }
    for (let i = 0; i < v.length; i++) v[i] = M[i] ? v[i] / Math.max(m[i], 1e-6) : 0;
    return v;
  }
  const step = (L, n) => Math.min(n - 1, Math.max(0, Math.floor(L / 100 * n)));
  const stepL = (k, n) => n < 2 ? 50 : 8 + k / (n - 1) * 88;

  // Gain and offset that make the artwork's overall light match the reference.
  function balance(ref, art) {
    let n = 0, r = 0, a = 0, rr = 0, aa = 0, da = 0, db = 0;
    for (let i = 0; i < ref.L.length; i++) if (art.M[i] && ref.M[i]) {
      n++; r += ref.L[i]; a += art.L[i]; rr += ref.L[i] ** 2; aa += art.L[i] ** 2;
      da += ref.A[i] - art.A[i]; db += ref.B[i] - art.B[i];
    }
    if (!n) return { gain: 1, off: 0, da: 0, db: 0, shift: 0 };
    r /= n; a /= n;
    const sr = Math.sqrt(Math.max(0, rr / n - r * r)), sa = Math.sqrt(Math.max(0, aa / n - a * a));
    const gain = Math.min(2, Math.max(.5, sa > 1 ? sr / sa : 1));
    return { gain, off: r - gain * a, da: da / n, db: db / n, shift: a - r };
  }
  function sobel(L, M, w, h) {
    const o = new Float32Array(L.length);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, p = L;
      if (!(M[i - w - 1] && M[i - w + 1] && M[i + w - 1] && M[i + w + 1])) continue;
      o[i] = Math.hypot(p[i - w + 1] + 2 * p[i + 1] + p[i + w + 1] - p[i - w - 1] - 2 * p[i - 1] - p[i + w - 1],
        p[i + w - 1] + 2 * p[i + w] + p[i + w + 1] - p[i - w - 1] - 2 * p[i - w] - p[i - w + 1]);
    }
    return o;
  }
  return { homography, project, warp, dist, quadRatio, convex, similarity, applySim, robustFit, lab, xyzLab, rgb, gray, toLab, blur, step, stepL, balance, sobel };
})();
if (typeof module !== 'undefined') module.exports = Core;

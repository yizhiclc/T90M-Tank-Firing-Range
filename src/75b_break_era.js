'use strict';
/* ============================================================================
   75b_break_era.js : a reactive tile after it has fired
   ----------------------------------------------------------------------------
   The cassette is a thin steel box with the explosive between two plates.  When it goes off the cover is thrown away and the box is turned inside out:  what stays on the armour is a dished back plate with a ragged
   hole, the side walls torn down and peeled outwards (between two tiles they can only be crushed), one or two flaps of the cover still hanging on a wall, shreds of the inner plates and the stand-off posts.
   Cover, flyer plate and splinters go to the debris (75c_debris.js).  Everything is made in the unit frame of the tile: +X width, +Y height, +Z outwards, centred on the brick.
   ============================================================================ */

/** outline of a tile (counter-clockwise seen from outside) */
function brEraOutline(style, w, h) {
  const x = w / 2, y = h / 2;
  switch (style) {
    case 'tuTileClipP': return [[-x, -y], [x - 0.10, -y], [x, -y + 0.125], [x, y], [-x, y]];
    case 'tuTileClipN': return [[-x, -y + 0.125], [-x + 0.10, -y], [x, -y], [x, y], [-x, y]];
    case 'tuPanelTrapF': return [[-x, -y], [0.19, -y], [-0.165, y], [-x, y]];
    case 'tuPanelTrapB': return [[-0.19, -y], [x, -y], [x, y], [0.165, y]];
    default: return [[-x, -y], [x, -y], [x, y], [-x, y]];
  }
}
/** flat polygon (fan) as a soup: points [[x, y]...] at height z, front side = sign nz; uv(x, y) */
function brPolySoup(poly, z, nz, paint, uv) {
  const s = paint ? BR_SP : BR_ST, sp = new BrSoup(s, poly.length - 2);
  for (let i = 1; i < poly.length - 1; i++) { const t = nz > 0 ? [poly[0], poly[i], poly[i + 1]] : [poly[0], poly[i + 1], poly[i]]; let o = sp.n * sp.k; for (const p of t) { const q = uv(p[0], p[1]); sp.a.set([p[0], p[1], z, 0, 0, nz, q[0], q[1], 0, 0, 0, 1], o); if (paint) sp.a[o + 12] = 3; o += s; } sp.n++; }
  return sp;
}
const brGrid = (sp, h, cap = 4000) => brRefine(sp, () => h, cap) || sp;

function brBuildEra(st) {
  const a = st.att, S = a.era, [w, h, t] = S.eraSize, style = S.eraStyle, rng = new RNG(st.seed), mat = S.eraMesh.material, paint = !!(mat.userData && mat.userData.mtP), panel = style.startsWith('tuPanel'), louvre = style === 'hlLouvre', wedge = style.startsWith('hlWedge');
  st.flags = a.pieces.map(() => true);
  const out = brEraOutline(style, w, h), zb = -t / 2 + (panel ? 0.015 : louvre || wedge ? 0.011 : 0.006), zf = t / 2, rough = panel ? 2.2 : louvre || wedge ? 1.5 : 1, sd = () => (rng.next() * 1e9) | 0, kept = [];
  const uvB = (x, y) => [x * UVS + UVO + 0.37, y * UVS + UVO + 0.12], uvC = paint ? uvB : (x, y) => [x / w + 0.5, y / h + 0.5], uvF = paint ? uvB : () => [0.004, 0.5];
  const ex = rng.range(-0.14, 0.14) * w, ey = rng.range(-0.16, 0.16) * h, rx = w * (panel ? rng.range(0.30, 0.42) : rng.range(0.28, 0.38)), ry = h * (panel ? rng.range(0.28, 0.40) : rng.range(0.24, 0.36));              // the hole in the back plate
  // 1) back plate: dished against the armour, ragged hole, seen from outside it shows its burnt inner side
  {
    const s1 = sd(), s2 = sd(), s3 = sd(), gap = style === 'tuTile2' || style.startsWith('tuTileClip') ? 0.026 : 0.004, g = (x, y) => { const q = Math.hypot((x - ex) / rx, (y - ey) / ry); return (q - 1) * Math.min(rx, ry) - 0.5 * Math.min(rx, ry) * ((brN1(x * 24, y * 24, 0, s1) - 0.5) * 1.15 + (brN1(x * 70, y * 70, 0, s2) - 0.5) * 0.5); };
    const sp = brClip(brGrid(brPolySoup(out, zb, -1, paint, uvF), 0.021), g)[0], A = sp.a;
    for (let v = 0, o = 0; v < sp.n * 3; v++, o += sp.s) { const d = g(A[o], A[o + 1]); A[o + 8] = 0.55 + 0.45 * brN1(A[o] * 9, A[o + 1] * 9, 3, s3); A[o + 9] = 1 - smoothstep(0.001, 0.012, d); A[o + 10] = 1 - smoothstep(0, 0.03, d); A[o + 11] = 1; }
    brMap(sp, (x, y, z, o) => { const d = g(x, y), e = Math.exp(-Math.max(0, d) / 0.05); o[0] = x; o[1] = y; o[2] = z - gap * e * 0.9 + Math.exp(-Math.max(0, d) / 0.022) * (0.004 + 0.034 * brN1(x * 13, y * 13, 5, s3)) * (0.7 + 0.3 * rough); _f3[0] = _f3[1] = _f3[2] = 0; brN3(x * 12, y * 12, 1, s2, 0.0055 * rough, _f3); o[0] += _f3[0]; o[1] += _f3[1]; o[2] += Math.abs(_f3[2]); return true; });
    kept.push(sp);
  }
  // 2) side walls (and what is left of the cover on them)
  const part = S.part, others = TANK.eraSolids.filter(q => q !== S && q.part === part && !q.eraHide && q.bounds.distanceToPoint(_brV.setFromMatrixPosition(S.eraM)) < 0.7), nb = others.map(q => ({ M: q.eraM.clone().invert().multiply(S.eraM), s: q.eraSize }));
  const taken = (x, y) => nb.some(q => { _brW.set(x, y, 0).applyMatrix4(q.M); return Math.abs(_brW.x) < q.s[0] / 2 + 0.012 && Math.abs(_brW.y) < q.s[1] / 2 + 0.012 && Math.abs(_brW.z) < 0.1; });
  const edges = out.map((p, i) => { const q = out[(i + 1) % out.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), d = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], o = [d[1], -d[0]], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; return { p, L, d, o, free: !taken(m[0] + o[0] * 0.035, m[1] + o[1] * 0.035) }; });
  const freeE = edges.filter(e => e.free && e.L > 0.15), flapOn = new Set(); if (freeE.length) { flapOn.add(rng.pick(freeE)); if (rng.next() < 0.45) flapOn.add(rng.pick(freeE)); }
  for (const e of edges) {
    const flap = flapOn.has(e), s1 = sd(), s2 = sd(), top = panel && e.o[1] > 0.8, fs = rng.range(0.25, 0.75) * e.L, fw = rng.range(0.16, 0.34) * Math.max(e.L, 0.2), fl = rng.range(0.07, 0.15), bite = [rng.next() * e.L, rng.range(0.02, 0.06)], bite2 = [rng.next() * e.L, rng.range(0.02, 0.05)];
    const full = t + (flap ? fl : 0) + (top ? 0.06 : 0);
    const H = (s) => {                                           // height of the torn edge along the wall
      let v = t * clamp(0.18 + 1.0 * brN1(s * 13, 1, 2, s1) + 0.35 * (brN1(s * 47, 1, 2, s2) - 0.5), 0.05, 1.0); if (top) v = t + 0.012 + 0.05 * brN1(s * 11, 4, 2, s1);
      for (const b of [bite, bite2]) v *= smoothstep(b[1] * 0.5, b[1] * 1.6, Math.abs(s - b[0])) * 0.9 + 0.1;
      if (flap) { const q = Math.abs(s - fs) / fw; if (q < 1.1) v = Math.max(v, (t + fl * (0.55 + 0.6 * brN1(s * 19, 7, 1, s2))) * (1 - smoothstep(0.8, 1.1, q))); }
      return v;
    };
    const phi = (s) => { const n = brN1(s * 8, 3, 5, s2); if (top) return 0.10 + 0.35 * n; let v = e.free ? 0.35 + 1.5 * n : -0.10 + 0.30 * n; if (flap) v = lerp(v, 1.5 + 1.3 * n, 1 - smoothstep(0.7, 1.15, Math.abs(s - fs) / fw)); return v; };
    let sp = brPolySoup([[0, 0], [e.L, 0], [e.L, full], [0, full]], 0, 1, paint, paint ? (s, u) => uvB(e.p[0] + e.d[0] * s + u, e.p[1] + e.d[1] * s + u) : uvF);
    const g = (s, u) => H(s) - u; sp = brClip(brGrid(sp, 0.017), g)[0]; if (!sp.n) continue; const A = sp.a;
    for (let v = 0, o = 0; v < sp.n * 3; v++, o += sp.s) { const d = g(A[o], A[o + 1]); A[o + 8] = 0.35 + 0.55 * brN1(A[o] * 11, A[o + 1] * 11, 3, s1); A[o + 9] = 1 - smoothstep(0.0005, 0.009, d); A[o + 10] = 1 - smoothstep(0, 0.02, d); A[o + 11] = 1; if (!paint && A[o + 1] > t) { const q = uvC(clamp(e.p[0] + e.d[0] * A[o] - e.o[0] * (A[o + 1] - t), -w / 2, w / 2), clamp(e.p[1] + e.d[1] * A[o] - e.o[1] * (A[o + 1] - t), -h / 2, h / 2)); A[o + 6] = q[0]; A[o + 7] = q[1]; } }
    brMap(sp, (s, u, z, o) => {
      const f = phi(s), Ht = full, ka = Math.abs(f) < 1e-3 ? 1e-3 : f / Ht, an = ka * u, up = Math.sin(an) / ka - z * Math.sin(an), so = (1 - Math.cos(an)) / ka + z * Math.cos(an), bend = 0.010 * (brN1(s * 9, u * 9, 2, s1) - 0.5) * (u / t);
      o[0] = e.p[0] + e.d[0] * s + e.o[0] * (so + bend - 0.0015); o[1] = e.p[1] + e.d[1] * s + e.o[1] * (so + bend - 0.0015); o[2] = zb + up; return true;
    });
    kept.push(sp);
  }
  // 3) louvre slats / ribs that are still bolted on, bent up
  if (louvre || wedge) for (let i = 0, n = louvre ? 4 : 2; i < n; i++) {
    if (rng.next() < 0.3) continue; const y0 = lerp(-h * 0.36, h * 0.36, (i + 0.5) / n) + rng.range(-0.02, 0.02), s1 = sd(), x0 = rng.next() < 0.5 ? -w / 2 + 0.01 : rng.range(-w * 0.3, 0), x1 = x0 + w * rng.range(0.35, 0.85), L = Math.min(x1, w / 2 - 0.01) - x0, hh = 0.028; if (L < 0.05) continue;
    const g = (s, u) => hh * (0.45 + 0.7 * brN1(s * 22, 1, 0, s1)) - u, sp = brClip(brGrid(brPolySoup([[0, 0], [L, 0], [L, hh], [0, hh]], 0, 1, paint, uvB), 0.013), g)[0], A = sp.a, lean = rng.range(-0.8, 1.0);
    for (let v = 0, o = 0; v < sp.n * 3; v++, o += sp.s) { A[o + 8] = 0.75; A[o + 9] = 1 - smoothstep(0.0005, 0.008, g(A[o], A[o + 1])); A[o + 11] = 1; }
    brMap(sp, (s, u, z, o) => { const k = lean * (0.5 + brN1(s * 8, 2, 2, s1)), c = Math.cos(k), q = Math.sin(k); o[0] = x0 + s; o[1] = y0 + u * q + z * c + 0.012 * (brN1(s * 10, 5, 5, s1) - 0.5); o[2] = zb + u * c - z * q + 0.012 * brN1(s * 7, 9, 2, s1); return true; }); kept.push(sp);
  }
  // 4) shreds of the inner plates jammed in the box
  for (let i = 0, n = rng.int(2, 4); i < n; i++) {
    const r = rng.range(0.025, 0.055), m = rng.int(4, 6), ph = rng.range(0, TAU), poly = Array.from({ length: m }, (_, k) => { const q = ph + (k + rng.range(-0.25, 0.25)) / m * TAU, d = r * rng.range(0.6, 1.25); return [Math.cos(q) * d, Math.sin(q) * d * 0.7]; }), sp = brGrid(brPolySoup(poly, 0, 1, paint, uvF), 0.012), an = rng.range(0, TAU), e = edges[Math.floor(rng.next() * edges.length)], s = rng.range(0.15, 0.85) * e.L;
    const c = new Vector3(e.p[0] + e.d[0] * s - e.o[0] * rng.range(0.02, 0.07), e.p[1] + e.d[1] * s - e.o[1] * rng.range(0.02, 0.07), zb + t * rng.range(0.15, 0.5)), q = new Quaternion().setFromEuler(new Euler(rng.range(-1.1, 1.1), rng.range(-1.1, 1.1), an)), s1 = sd(), ka = rng.range(-16, 16), A = sp.a;
    for (let v = 0, o = 0; v < sp.n * 3; v++, o += sp.s) { A[o + 8] = 0.7 + 0.3 * rng.next(); A[o + 9] = 0.25; A[o + 11] = 1; }
    brMap(sp, (x, y, z, o) => { const b = ka * x * x * 0.5; _brX.set(x, y, z + b + 0.012 * (brN1(x * 30, y * 30, 0, s1) - 0.5)).applyQuaternion(q).add(c); o[0] = _brX.x; o[1] = _brX.y; o[2] = Math.max(zb + 0.002, _brX.z); return true; }); kept.push(sp);
  }
  // painted panels: studs of the cover and torn stiffeners of the explosive trays
  if (panel) {
    const inside = (x, y) => edges.every(e => (x - e.p[0]) * -e.o[0] + (y - e.p[1]) * -e.o[1] > 0.02), st0 = (x, y, r, l, lean) => { const g0 = new CylinderGeometry(r, r, l, 7); g0.rotateX(PI / 2); g0.translate(0, 0, l / 2); g0.applyMatrix4(M4(x, y, zb - 0.004, lean * 0.6, lean, 0)); const sp = brFromGeo(paintify(g0), 0, g0.index ? g0.index.count / 3 : g0.attributes.position.count / 3, null); for (let v = 0; v < sp.n * 3; v++) { sp.a[v * sp.s + 8] = 0.6; sp.a[v * sp.s + 9] = 0.3; } kept.push(sp); };
    for (const x of [-0.40, -0.13, 0.13, 0.40]) for (const y of [-0.40, 0.02, 0.38]) if (inside(x * w, y * h) && Math.hypot((x * w - ex) / rx, (y * h - ey) / ry) > 1.15) st0(x * w, y * h, 0.008, rng.range(0.012, 0.034), rng.range(-0.5, 0.5));
    for (let i = 0; i < 4; i++) {
      const vert = i % 2 === 0, q = rng.range(-0.36, 0.36), L = (vert ? h : w) * rng.range(0.35, 0.8), s0 = rng.range(-0.46, 0.46 - L / (vert ? h : w)) * (vert ? h : w), hh = 0.032, s1 = sd(), lean = rng.range(-0.9, 0.9);
      const g = (s, u) => { const x = vert ? q * w : s0 + s, y = vert ? s0 + s : q * h; return Math.min(hh * (0.25 + 1.0 * brN1(s * 19, 1, 0, s1)) - u, inside(x, y) ? 1 : -0.01, (Math.hypot((x - ex) / rx, (y - ey) / ry) - 0.8) * 0.1); }, sp = brClip(brGrid(brPolySoup([[0, 0], [L, 0], [L, hh], [0, hh]], 0, 1, paint, uvB), 0.014), g)[0], A = sp.a; if (!sp.n) continue;
      for (let v = 0, o = 0; v < sp.n * 3; v++, o += sp.s) { A[o + 8] = 0.6 + 0.3 * brN1(A[o] * 9, 2, 2, s1); A[o + 9] = 1 - smoothstep(0.0005, 0.008, g(A[o], A[o + 1])); A[o + 11] = 1; }
      brMap(sp, (s, u, z, o) => { const k = lean * (0.4 + 1.1 * brN1(s * 8, 2, 2, s1)), c = Math.cos(k), d = Math.sin(k), b = 0.014 * (brN1(s * 9, 5, 5, s1) - 0.5), a1 = s0 + s, b1 = q * (vert ? w : h) + u * d + z * c + b; o[0] = vert ? b1 : a1; o[1] = vert ? a1 : b1; o[2] = zb + u * c - z * d; return true; }); kept.push(sp);
    }
  }
  // 5) stand-off posts, springs and nuts behind the box stay where they are
  { const all = brFromGeo(S.eraMesh.geometry, 0, (S.eraMesh.geometry.index ? S.eraMesh.geometry.index.count : S.eraMesh.geometry.attributes.position.count) / 3, null), p = new BrSoup(all.s, 64); for (let i = 0, o = 0; i < all.n; i++, o += all.k) if (all.a[o + 2] < -t / 2 + 0.0008 && all.a[o + all.s + 2] < -t / 2 + 0.0008 && all.a[o + 2 * all.s + 2] < -t / 2 + 0.0008 && Math.abs(all.a[o + 5]) < 0.999) p.copy(all, i); for (let v = 0; v < p.n * 3; v++) p.a[v * p.s + 8] = 0.8; if (p.n) kept.push(p); }
  const one = kept[0]; for (let i = 1; i < kept.length; i++) one.join(kept[i]); st.soups = [{ sp: one, mat }];
  // ---- what flies: the cover (one to three sheets), the inner flyer plate, splinters
  st.debris = []; const K = Object.assign({}, BR_KIND.era, { fold: 0.022, foldL: 0.11, n: [1, 2], v: 1.2 });
  const F = { soot: 0.42, B: [{ x: ex, y: ey, z: -t * 0.9, R: 0.22 }], H: [], cut: true, kb: 0.2, kmax: 0.9 + rng.next() * 0.8, kAt: (x, y, z) => 0.22 / Math.max(0.06, Math.hypot(x - ex, y - ey, z + t * 0.9)), g: null };
  const hs = sd(), hr = rng.range(0.03, 0.055), gC = (x, y) => Math.hypot(x - ex, y - ey) - hr * (0.6 + 0.9 * brN1(x * 36, y * 36, 0, hs)); F.g = gC;
  const cover = brClip(brGrid(brPolySoup(out, zf, 1, paint, uvC), 0.026), gC)[0]; brChunks(Object.assign(Object.create(a), { K, mount: { out: new Vector3(0, 0, 1) } }), st, [{ sp: cover, mat }], F, rng);
  { const ins = out.map(p => [p[0] * 0.86, p[1] * 0.82]), fly = brClip(brGrid(brPolySoup(ins, 0, 1, false, (x, y) => [x * 2, y * 2]), 0.030), gC)[0]; F.kmax = 0.7; brChunks(Object.assign(Object.create(a), { K: Object.assign({}, K, { n: [1, 2], v: 0.9, steel: 0 }), mount: { out: new Vector3(0, 0, 1) } }), st, [{ sp: fly, mat: MAT.darkSteel }], F, rng); }
  dbChips(st, a, new Vector3(ex, ey, t * 0.3), new Vector3(0, 0, 1), 72, 0.12, 7.0, 0.058, rng, [paint ? [0.085, 0.115, 0.060] : [0.12, 0.115, 0.105], [0.03, 0.027, 0.025], [0.19, 0.185, 0.175], [0.10, 0.095, 0.09]]);
}

'use strict';
/* ============================================================================
   75d_break_build.js : builds one damage stage of an attachment (see 75_breakage.js)
     brField     the damage as functions of the position: where it is torn away (g, signed distance in m), how strong the blast is (k), how fine the mesh must be (size), where a point ends up (move)
     brSource    the triangles the stage starts from: the wreck of the stage before, plus the stock triangles that are still shown
     brBuildStage  refine -> tear -> drop what lost its mounting -> bend and shade what stays -> cut the rest into chunks that fly off
   All in the attachment frame (= part frame; reactive tiles: their own unit orientation).
   ============================================================================ */

const BR_LOCAL = 7000;                                          // attachments with more triangles than this (nets, basket) are only rebuilt around the damage
const brIsGlass = (m) => m === MAT.glass || m === MAT.mtLens || m === MAT.mtHeadGlass || m === MAT.gqGlass;
const brIsSkin = (m) => m === MAT.era || !!(m.userData && m.userData.mtP);      // painted steel skins: the back of a torn skin is bare burnt steel

function brField(a, st, rng) {
  const K = a.K, lvl = st.lvl, weak = 1 + 0.18 * (st.prev ? st.prev.lvl : 0), mt = a.mount, M = mt.M, Nn = mt.N, L = Math.max(mt.L, 0.03);
  const B = st.blasts.map(b => ({ x: b.p.x, y: b.p.y, z: b.p.z, R: K.zGone * b.w * weak })), H = st.hits.filter(h => !h.dg).map(h => ({ o: h.o, d: h.d, len: h.len, r: h.r, big: h.big, jet: h.jet, frag: !!h.frag, s: (rng.next() * 1e9) | 0 }));
  const s1 = (rng.next() * 1e9) | 0, s2 = (rng.next() * 1e9) | 0, s3 = (rng.next() * 1e9) | 0, s4 = (rng.next() * 1e9) | 0, Q = brRot(rng), kb = K.zGone / K.zBend, gone = lvl >= 3 && !st.fire, tear = lvl >= 2;
  const bar = a.kind === 'bar' || a.kind === 'whip' || a.kind === 'rope' || a.kind === 'net';
  let kmax = 0; const main = B.length ? B.reduce((m, b) => (b.R / Math.hypot(b.x - a.c.x, b.y - a.c.y, b.z - a.c.z) > m.R / Math.hypot(m.x - a.c.x, m.y - a.c.y, m.z - a.c.z) ? b : m), B[0]) : null;
  const kAt = (x, y, z) => { let k = 0; for (const b of B) { const q = b.R / Math.max(Math.hypot(x - b.x, y - b.y, z - b.z), 0.02); if (q > k) k = q; } return k; };
  for (let i = 0; i < a.nS; i++) kmax = Math.max(kmax, kAt(a.S[i * 3], a.S[i * 3 + 1], a.S[i * 3 + 2]));
  const kc = kAt(a.c.x, a.c.y, a.c.z);
  // direction the blast pushes the whole item, and the bend about its mounting
  const push = main ? new Vector3(a.c.x - main.x, a.c.y - main.y, a.c.z - main.z) : H.length ? H[0].d.clone() : new Vector3(0, 1, 0); if (push.lengthSq() < 1e-8) push.copy(mt.out); push.normalize();
  const ut = push.clone().addScaledVector(Nn, -push.dot(Nn)); if (ut.length() < 0.15) ut.copy(perpBasis(Nn)[rng.next() < 0.5 ? 0 : 1]).multiplyScalar(rng.next() < 0.5 ? 1 : -1); ut.normalize();
  ut.applyAxisAngle(Nn, rng.range(-0.35, 0.35)); const ax = new Vector3().crossVectors(Nn, ut).normalize();
  let tilt = main ? K.tilt * smoothstep(kb, 1.0, kc) * rng.range(0.75, 1.15) : 0; if (H.some(h => h.big)) tilt = Math.max(tilt, K.tilt * rng.range(0.35, 0.6)); if (a.size > 1.4) tilt *= 1.4 / a.size;
  const light = !tear && !H.length && kmax < 0.6, yaw = tilt * rng.range(-0.35, 0.35), stub = K.stub * (a.size < 0.12 ? 0.6 : 1), hd = clamp(a.size * 0.085, 0.011, 0.030), hz = clamp(L * 0.5, 0.02, 0.22);        // light: only slightly bent - no fine mesh needed
  // signed distance to the torn edge
  const g = (x, y, z) => {
    let v = 1e3;
    if (tear) for (const b of B) { const d = Math.hypot(x - b.x, y - b.y, z - b.z), w = Math.min(b.R, 0.45); let q = d - b.R; if (q < w * 0.7 && q > -w * 0.7) q -= w * ((brN1(x * 8.3, y * 8.3, z * 8.3, s1) - 0.5) * 0.62 + (brN1(x * 29, y * 29, z * 29, s2) - 0.5) * 0.2); if (q < v) v = q; }
    for (const h of H) {
      const px = x - h.o.x, py = y - h.o.y, pz = z - h.o.z, l = px * h.d.x + py * h.d.y + pz * h.d.z; if (l < -0.05 || l > h.len + 0.05) continue;
      const q0 = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - l * l)), rr = bar && !h.frag ? Math.max(h.r, 0.035) : h.r; let q = q0 - rr; if (q < rr * 1.2) { const f = 0.55 / rr; q -= rr * ((brN1(x * f, y * f, z * f, h.s) - 0.5) * 0.75 + (brN1(x * f * 2.7, y * f * 2.7, z * f * 2.7, h.s + 5) - 0.5) * 0.35); } if (q < v) v = q;
    }
    if (st.fall) return -1; if (gone) { const q = stub * (0.35 + 1.3 * brN1(x * 23, y * 23, z * 23, s3)) - brMountDist(a, x, y, z); if (q < v) v = q; }
    return v;
  };
  const size = (x, y, z) => {
    let s = 9;
    for (const b of B) { const d = Math.hypot(x - b.x, y - b.y, z - b.z); if (d > b.R / kb * 1.05) continue; const e = tear ? Math.abs(d - b.R) : d; s = Math.min(s, d < b.R && tear ? hd * 1.7 : hd * (1 + 1.9 * clamp(e / Math.max(b.R, 0.15), 0, 1.6))); }
    for (const h of H) { const px = x - h.o.x, py = y - h.o.y, pz = z - h.o.z, l = px * h.d.x + py * h.d.y + pz * h.d.z; if (l < -0.06 || l > h.len + 0.06) continue; const q = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - l * l)); s = Math.min(s, Math.max(h.r * 0.34, h.r * 0.34 + (q - h.r) * 0.55)); }
    if (gone) s = Math.min(s, hd * 1.9);
    if (tilt > 0.02) s = Math.min(s, Math.max(hd * 2.2, L * 0.16));
    return light ? Math.max(s, hd * 3) : s;
  };
  const still = !B.length && !tilt;
  const move = (x, y, z, o) => {
    let px = x, py = y, pz = z, any = false;
    if (tilt > 0.01 || tilt < -0.01) {                          // plastic hinge close to the mounting
      const rx = x - M.x, ry = y - M.y, rz = z - M.z, h = rx * Nn.x + ry * Nn.y + rz * Nn.z, w = smoothstep(0, hz, h), f = (an, k) => { const c = Math.cos(an), s = Math.sin(an), d = (k.x * _qx + k.y * _qy + k.z * _qz) * (1 - c); const X = _qx * c + (k.y * _qz - k.z * _qy) * s + k.x * d, Y = _qy * c + (k.z * _qx - k.x * _qz) * s + k.y * d, Z = _qz * c + (k.x * _qy - k.y * _qx) * s + k.z * d; _qx = X; _qy = Y; _qz = Z; };
      if (w > 0) { _qx = rx; _qy = ry; _qz = rz; f(tilt * w, ax); if (yaw) f(yaw * w, Nn); px = M.x + _qx; py = M.y + _qy; pz = M.z + _qz; any = true; }
    }
    for (const b of B) {
      const vx = x - b.x, vy = y - b.y, vz = z - b.z, d = Math.max(Math.hypot(vx, vy, vz), 1e-4), k = b.R / Math.max(d, 0.02); if (k < kb) continue; any = true;
      const e = smoothstep(kb, 1.05, k), n = brN1(x * 3.1, y * 3.1, z * 3.1, s3), am = K.push * e * (0.45 + 1.1 * n); let dx = vx / d + push.x * 0.35, dy = vy / d + push.y * 0.35, dz = vz / d + push.z * 0.35; const l = Math.hypot(dx, dy, dz) || 1;
      let ed = 0; if (tear) { ed = 1 - smoothstep(0, 0.035 + 0.22 * b.R, d - b.R); if (ed > 0) ed *= 0.4 + 1.2 * brN1(x * 14, y * 14, z * 14, s4); }
      const tot = am + K.push * 0.75 * ed; px += dx / l * tot; py += dy / l * tot; pz += dz / l * tot;
      if (K.fold) { const qx = Q[0] * x + Q[1] * y + Q[2] * z, qy = Q[3] * x + Q[4] * y + Q[5] * z, qz = Q[6] * x + Q[7] * y + Q[8] * z, f1 = 1 / K.foldL, f2 = 2.6 / K.foldL, am2 = K.fold * (0.15 * e + 0.85 * e * e + 0.5 * ed); _f3[0] = _f3[1] = _f3[2] = 0; brN3(qx * f1, qy * f1, qz * f1, s1, am2, _f3); brN3(qx * f2, qy * f2, qz * f2, s2, am2 * 0.34, _f3); px += _f3[0]; py += _f3[1]; pz += _f3[2]; }
      if (K.sag && ed > 0) { _f3[0] = 0; _f3[1] = -K.sag * ed * (0.5 + n); _f3[2] = 0; if (a.inv) { const q = a.inv.elements, w = _f3[1]; px += q[4] * w; py += q[5] * w; pz += q[6] * w; } else py += _f3[1]; }
    }
    for (const h of H) {
      const qx = x - h.o.x, qy = y - h.o.y, qz = z - h.o.z, l = qx * h.d.x + qy * h.d.y + qz * h.d.z; if (l < -0.06 || l > h.len + 0.06) continue;
      const q = Math.sqrt(Math.max(0, qx * qx + qy * qy + qz * qz - l * l)); if (q > h.r * 5) continue; any = true;
      const f = 1.6 / h.r, w = Math.exp(-Math.max(0, q - h.r) / (h.r * (h.big ? 1.2 : 0.75))) * (0.55 + 0.9 * brN1(x * f * 0.3, y * f * 0.3, z * f * 0.3, h.s + 9)), am = h.r * (h.big ? 0.95 : 0.8) * w; px += h.d.x * am; py += h.d.y * am; pz += h.d.z * am;
      if (q > 1e-4) { const c = h.r * 0.22 * w / q, rx = qx - l * h.d.x, ry = qy - l * h.d.y, rz = qz - l * h.d.z; px += rx * c; py += ry * c; pz += rz * c; }
    }
    if (!any) return false; o[0] = px; o[1] = py; o[2] = pz; return true;
  };
  const touch = (x, y, z, r) => {                               // can a triangle (bounding sphere) be affected at all?
    for (const b of B) if (Math.hypot(x - b.x, y - b.y, z - b.z) - r < b.R / kb * 1.02) return true;
    for (const h of H) { const px = x - h.o.x, py = y - h.o.y, pz = z - h.o.z, l = clamp(px * h.d.x + py * h.d.y + pz * h.d.z, 0, h.len); if (Math.hypot(px - l * h.d.x, py - l * h.d.y, pz - l * h.d.z) - r < h.r * 5) return true; }
    return false;
  };
  return { g, kAt, size, move, touch, kmax, kb, B, H, gone, tear, push, tilt, hd, cut: tear || H.length > 0, still };
}
let _qx = 0, _qy = 0, _qz = 0; const _f3 = new Float64Array(3);

/** keeps bent material out of the armour behind it: a vertex that would move into a plate slides along the plate's surface */
function brKeepOut(a) {
  const near = a.near.filter(q => !q.S.blown); if (!near.length) return null;
  return (x, y, z, p) => {
    for (let pass = 0; pass < 2; pass++) {
      const dx = p[0] - x, dy = p[1] - y, dz = p[2] - z; if (dx * dx + dy * dy + dz * dz < 1e-7) return; let hit = false;
      for (const q of near) {
        const P = q.P; let t0 = -1e9, t1 = 1, k0 = -1, ok = true;
        for (let i = 0; i < q.n; i++) {
          const nx = P[i * 4], ny = P[i * 4 + 1], nz = P[i * 4 + 2], den = nx * dx + ny * dy + nz * dz, ds = P[i * 4 + 3] - (nx * x + ny * y + nz * z);
          if (Math.abs(den) < 1e-9) { if (ds < 0) { ok = false; break; } continue; }
          const t = ds / den; if (den < 0) { if (t > t0) { t0 = t; k0 = i; } } else if (t < t1) t1 = t; if (t0 > t1) { ok = false; break; }
        }
        if (!ok || k0 < 0 || t0 < -0.02 || t0 > 1) continue;     // misses the plate, or starts inside it (a foot that is sunk into its plate)
        const nx = P[k0 * 4], ny = P[k0 * 4 + 1], nz = P[k0 * 4 + 2], dep = P[k0 * 4 + 3] + 0.0025 - (nx * p[0] + ny * p[1] + nz * p[2]);
        if (dep > 0) { p[0] += nx * dep; p[1] += ny * dep; p[2] += nz * dep; hit = true; }
      }
      if (!hit) return;
    }
  };
}

/** what this stage starts from: [{ sp, mat }] + flags (per piece: which stock triangles are replaced: true = all, or a Uint8Array) */
function brSource(a, st, F) {
  const prev = st.prev, out = [], whole = a.tris <= BR_LOCAL || a.M || st.lvl >= 3, flags = a.pieces.map((pc, i) => (whole || pc.whole || pc.inst >= 0 ? true : prev && prev.flags[i] ? (prev.flags[i] === true ? true : prev.flags[i].slice()) : new Uint8Array(pc.count / 3)));
  if (prev) for (const q of prev.soups) out.push({ sp: q.sp.clone(), mat: q.mat });
  a.pieces.forEach((pc, i) => {
    const pf = prev ? prev.flags[i] : null; if (pf === true) return;
    let g = pc.mesh.geometry, start = pc.start, count = pc.count;
    if (pc.solid && pc.whole && DG.ents.has(pc.solid.id)) { const ent = DG.ents.get(pc.solid.id); const vis = ent.patches.filter(p => p.rep !== st.rep || p.T <= st.T + 0.02); g = ent.cache.get(vis.map(p => p.id).join(',')) || dgBuild(ent, vis, false); start = 0; count = g.attributes.position.count; }      // a plate with a real hole: the hole comes along
    const stock = g._brO, at = g.attributes.position, f = flags[i], t0 = start / 3, t1 = (start + count) / 3;
    if (!pc.whole && !at.array) return;
    let geo = g; if (stock && pf) { geo = new BufferGeometry(); for (const k in g.attributes) geo.setAttribute(k, g.attributes[k]); geo.setAttribute('position', new BufferAttribute(stock, 3)); }          // (the collapsed triangles of earlier stages are skipped by their flags)
    const sp = brFromGeo(geo, t0, t1, brPieceM(a, pc), pf ? (t) => pf[t - t0] === 1 : null, f === true ? null : F.touch);
    if (f !== true && sp.used) for (const t of sp.used) f[t - t0] = 1;
    if (sp.n) out.push({ sp, mat: pc.mesh.material });
  });
  // one soup per material
  const by = new Map(); for (const q of out) { const e = by.get(q.mat); if (e) e.join(q.sp); else by.set(q.mat, q.sp); }
  return { list: [...by].map(([mat, sp]) => ({ mat, sp })), flags, whole };
}

function brBuildStage(st) {
  const t0 = performance.now(), a = st.att; if (!a.prep) brPrep(a);
  if (st.prev && !st.prev.built) brBuildStage(st.prev);
  const keep = st.debris; st.built = true; st.soups = []; st.meshes = []; st.flags = a.pieces.map(() => null); st.debris = null;
  if (st.poses) return;                                         // (a broken track only moves instances)
  BR.noDebris = !!keep;                                          // rebuilt after compaction: the debris it made the first time is still lying there
  try { if (st.fire) brBuildEra(st); else brBuildGeneric(st); } catch (err) { console.warn('brBuildStage failed', a.id, err && err.stack || err); if (st.prev) { st.soups = st.prev.soups; st.flags = st.prev.flags; } else st.flags = a.pieces.map(() => null); }
  for (const q of st.soups) { if (!q.sp.n) continue; const m = brMesh(q.sp, q.mat, 'wreck:' + a.id); if (a.M) { m.matrixAutoUpdate = false; m.matrix.copy(a.M); } m.visible = false; a.parent.add(m); st.meshes.push(m); BR.stat.tris += q.sp.n; }
  BR.noDebris = false; if (keep) st.debris = keep;
  BR.stat.built++; BR.stat.ms += performance.now() - t0;
}
function brBuildGeneric(st) {
  const a = st.att, K = a.K, rng = new RNG(st.seed), F = brField(a, st, rng), src = brSource(a, st, F), fix = brKeepOut(a); st.flags = src.flags;
  const kept = [], loose = [], cap = 7000;
  for (const { mat, sp } of src.list) {
    let f = 1, r = null; for (let i = 0; i < 5 && !r; i++, f *= 1.45) r = brRefine(sp, f === 1 ? F.size : (x, y, z) => F.size(x, y, z) * f, cap); if (!r) r = sp;
    let k = r, c = null; if (F.cut) [k, c] = brClip(r, F.g);
    if (brIsGlass(mat) && (F.kmax > 0.42 || st.hits.length)) { const s = (rng.next() * 1e9) | 0; k = brClip(brRefine(k, () => 0.011, 2500) || k, (x, y, z) => (brN1(x * 62, y * 62, z * 62, s) - (F.kmax > 0.8 || st.hits.length ? 0.74 : 0.6)) * 0.02)[0]; }                       // burst glass: a few shards stay in the frame
    if (k.n) kept.push({ sp: k, mat }); if (c && c.n) loose.push({ sp: c, mat });
  }
  if (F.cut && kept.length && (F.tear || a.kind === 'whip' || a.kind === 'rope')) brDrop(a, st, kept, loose, F);
  // bend and shade what stays
  const steel = K.steel ? 1 : 0;
  for (const q of kept) { brShade(a, q, F, steel); if (!F.still || F.H.length) brMap(q.sp, F.move, fix); }
  st.soups = kept.filter(q => q.sp.n);
  if (loose.length) brChunks(a, st, loose, F, rng);
}
/** pieces that no longer hang on the mounting (or on the part of the item that is left) fall off too */
function brDrop(a, st, kept, loose, F) {
  const cell = clamp(a.size * 0.05, 0.016, 0.034), whole = st.flags.every(f => f === true), R = Math.max(0.03, cell);
  const reach = F.B.length ? F.B.map(b => b.R / F.kb * 0.96) : null;
  const anchor = whole ? (x, y, z) => brMountDist(a, x, y, z) < R : (x, y, z) => brMountDist(a, x, y, z) < R || (reach ? F.B.every((b, i) => Math.hypot(x - b.x, y - b.y, z - b.z) > reach[i]) : F.H.every(h => Math.hypot(x - h.o.x, y - h.o.y, z - h.o.z) > h.r * 4.5));      // (partly rebuilt items: the rim of the rebuilt region hangs on the untouched rest)
  const L = brLink(kept.map(q => q.sp), cell, anchor); if (!L.anchored.size && !whole) return;
  kept.forEach((q, i) => {
    let bad = 0; for (let t = 0; t < q.sp.n; t++) if (!L.anchored.has(L.lab[i][t])) bad++; if (!bad) return;
    const k = new BrSoup(q.sp.s, q.sp.n - bad), c = new BrSoup(q.sp.s, bad); for (let t = 0; t < q.sp.n; t++) (L.anchored.has(L.lab[i][t]) ? k : c).copy(q.sp, t);
    q.sp = k; const e = loose.find(w => w.mat === q.mat); if (e) e.sp.join(c); else loose.push({ sp: c, mat: q.mat });
  });
}
/** soot, bare torn edges, glow (before the vertices move) */
function brShade(a, q, F, steel) {
  const A = q.sp.a, s = q.sp.s, skin = steel && brIsSkin(q.mat) ? 1 : 0, metal = !(q.mat === MAT.rubber || q.mat === MAT.canvas || q.mat === MAT.tuNet || q.mat === MAT.tuBead || q.mat === MAT.tuTarp || q.mat === MAT.mtRope || q.mat === MAT.grSkirtRub || q.mat === MAT.wood || q.mat === MAT.gqCap);
  const W = brWeld(q.sp), wn = new Float32Array(W.m); for (let u = 0; u < W.m; u++) wn[u] = brN1(W.P[u * 3] * 21, W.P[u * 3 + 1] * 21, W.P[u * 3 + 2] * 21, 77);
  for (let v = 0, o = 0; v < q.sp.n * 3; v++, o += s) {
    const x = A[o], y = A[o + 1], z = A[o + 2]; let so = 0;
    for (const b of F.B) { const dx = b.x - x, dy = b.y - y, dz = b.z - z, d = Math.max(Math.hypot(dx, dy, dz), 0.02), k = b.R / d; if (k < F.kb * 0.8) continue; const f = (A[o + 3] * dx + A[o + 4] * dy + A[o + 5] * dz) / d; so = Math.max(so, smoothstep(F.kb * 0.85, 1.05, k) * (0.62 + 0.38 * clamp(f * 1.4 + 0.45, 0, 1))); }
    let gg = 1; if (F.cut) { gg = A[o + 11]; for (const h of F.H) { const px = x - h.o.x, py = y - h.o.y, pz = z - h.o.z, l = px * h.d.x + py * h.d.y + pz * h.d.z; if (l < -0.05 || l > h.len + 0.05) continue; const r = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - l * l)); so = Math.max(so, (h.jet ? 0.85 : 0.42) * Math.exp(-Math.max(0, r - h.r) / (h.r * (h.jet ? 2.4 : 1.1)))); } }
    A[o + 8] = Math.max(A[o + 8], so);
    if (metal) { A[o + 9] = Math.max(A[o + 9], 1 - smoothstep(0.001, 0.017, gg), 0.5 * so * smoothstep(0.62, 0.9, wn[W.id[v]])); A[o + 10] = Math.max(A[o + 10] * 0.3, (1 - smoothstep(0, 0.03, gg)) * (F.B.length ? 1 : 0.7)); }
    A[o + 11] = skin;
  }
}
/** the torn-off material: noisy Voronoi pieces, each crumpled and curled on its own, thrown away from the explosion */
function brChunks(a, st, loose, F, rng) {
  const K = a.K, tot = loose.reduce((s, q) => { for (let t = 0; t < q.sp.n; t++) s += q.sp.area(t); return s; }, 0); if (tot < 0.0012) return;
  const C = []; for (const q of loose) for (let t = 0, o = 0; t < q.sp.n; t++, o += q.sp.k) { const A = q.sp.a, s = q.sp.s; C.push([(A[o] + A[o + s] + A[o + 2 * s]) / 3, (A[o + 1] + A[o + s + 1] + A[o + 2 * s + 1]) / 3, (A[o + 2] + A[o + s + 2] + A[o + 2 * s + 2]) / 3]); }
  // how many pieces: one when it is merely knocked off, many when the explosion was right next to it
  let n = Math.round(K.n[0] - 1 + (F.kmax - 0.75) * 2.6 + Math.sqrt(tot) * 1.1 + rng.range(-0.4, 0.7)); if (F.H.some(h => h.big)) n += 1; n = clamp(n, 1, K.n[1]); if (tot < 0.012) n = Math.min(n, 2); if (tot < 0.004 || st.fall) n = 1;
  const seeds = [C[Math.floor(rng.next() * C.length)]]; while (seeds.length < n) { let best = null, bd = -1; for (let i = 0; i < 48; i++) { const p = C[Math.floor(rng.next() * C.length)], d = Math.min(...seeds.map(s => Math.hypot(p[0] - s[0], p[1] - s[1], p[2] - s[2]))) * rng.range(0.6, 1); if (d > bd) { bd = d; best = p; } } seeds.push(best); }
  const sn = (rng.next() * 1e9) | 0, pieces = seeds.map(() => []), gap = Math.max(0.02, Math.sqrt(tot / n) * 0.35);
  for (const q of loose) {
    const parts = seeds.map(() => new BrSoup(q.sp.s, 16)), A = q.sp.a, s = q.sp.s, steel = K.steel && brIsSkin(q.mat) ? 1 : 0, metal = steel || !(q.mat === MAT.rubber || q.mat === MAT.canvas || q.mat === MAT.tuNet || q.mat === MAT.tuTarp || q.mat === MAT.mtRope || q.mat === MAT.grSkirtRub);
    for (let t = 0, o = 0; t < q.sp.n; t++, o += q.sp.k) {
      const x = (A[o] + A[o + s] + A[o + 2 * s]) / 3, y = (A[o + 1] + A[o + s + 1] + A[o + 2 * s + 1]) / 3, z = (A[o + 2] + A[o + s + 2] + A[o + 2 * s + 2]) / 3; let bi = 0, b0 = 1e9;
      for (let i = 0; i < seeds.length; i++) { const d = Math.hypot(x - seeds[i][0], y - seeds[i][1], z - seeds[i][2]) + (n > 1 ? (brN1(x * 16 + i * 7.3, y * 16, z * 16, sn) - 0.5) * gap : 0); if (d < b0) { b0 = d; bi = i; } }
      parts[bi].copy(q.sp, t);
    }
    parts.forEach((p, i) => {
      if (!p.n) return; const P = p.a, W = brWeld(p), wn = new Float32Array(W.m); for (let u = 0; u < W.m; u++) wn[u] = brN1(W.P[u * 3] * 7, W.P[u * 3 + 1] * 7, W.P[u * 3 + 2] * 7, sn + 3);
      for (let v = 0, o = 0; v < p.n * 3; v++, o += s) {
        const x = P[o], y = P[o + 1], z = P[o + 2], k = F.kAt(x, y, z); P[o + 8] = Math.max(P[o + 8], smoothstep(F.kb, 1.3, k) * (F.soot || 0.72) * (0.6 + 0.6 * wn[W.id[v]]));
        if (metal) { let d0 = 1e9, d1 = 1e9; for (const e of seeds) { const d = Math.hypot(x - e[0], y - e[1], z - e[2]); if (d < d0) { d1 = d0; d0 = d; } else if (d < d1) d1 = d; } P[o + 9] = Math.max(P[o + 9], n > 1 ? (1 - smoothstep(0, 0.02, d1 - d0)) * 0.8 : 0, F.cut ? 1 - smoothstep(0, 0.012, Math.abs(P[o + 11])) : 0); }
        P[o + 11] = steel;
      }
      pieces[i].push({ sp: p, mat: q.mat });
    });
  }
  const src = F.B.length ? F.B.reduce((m, b) => (F.kAt(b.x, b.y, b.z) > F.kAt(m.x, m.y, m.z) ? b : m), F.B[0]) : null, out = a.mount.out;
  st.debris = st.debris || [];
  for (const list of pieces.flatMap(brSplit)) {
    if (!list.length) continue; const P = brPca(list.map(q => q.sp)); if (!P || P.area < 0.0012) continue;
    const kk = F.kAt(P.com.x, P.com.y, P.com.z), hit = F.H[0] || null;
    brCrumple(list, P, K, rng, st.fall ? 0.06 : clamp(0.35 + 0.5 * kk, 0.3, 1.3) * (a.kind === 'heavy' ? 0.05 : a.kind === 'vent' ? 0.06 : a.kind === 'optic' || a.kind === 'tube' ? 0.45 : 1));
    // launch: away from the explosion, never into the armour, plus a little random (a blow-off panel goes up with the gas jet, hardly sideways)
    const v = a.kind === 'vent' ? out.clone() : src ? P.com.clone().sub(new Vector3(src.x, src.y, src.z)).normalize() : hit ? hit.d.clone() : out.clone(); const vn = v.dot(out); if (vn < 0.1) v.addScaledVector(out, 0.1 - vn + 0.35 * Math.abs(vn));
    v.multiplyScalar(0.7).addScaledVector(brOutward(a, P.com), a.kind === 'vent' ? 0.2 : 0.62).addScaledVector(randomUnit(rng), a.kind === 'vent' ? 0.22 : 0.36).normalize();
    const heavy = Math.pow(clamp(Math.sqrt(P.area) * 1.6, 0.35, 1.8), 0.6), sp = src ? K.v * (1.0 + 1.05 * clamp(kk, 0.3, 2.2)) / heavy * rng.range(0.5, 1.4) : K.v * (hit && hit.big ? 3.6 : 2.2) / heavy * rng.range(0.7, 1.2);
    if (st.fall) v.copy(brOutward(a, P.com)).multiplyScalar(0.7).addScaledVector(randomUnit(rng), 0.35);
    dbAdd(st, a, list, P, st.fall ? v : v.multiplyScalar(Math.min(sp, K.vMax || 5.2)), rng);
  }
}
/** parts of a chunk that do not touch each other fly separately (small crumbs stay with the biggest part) */
function brSplit(list) {
  if (!list.length) return []; let tot = 0; const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const q of list) for (let v = 0, o = 0; v < q.sp.n * 3; v++, o += q.sp.s) for (let k = 0; k < 3; k++) { const c = q.sp.a[o + k]; if (c < box[k]) box[k] = c; if (c > box[k + 3]) box[k + 3] = c; }
  const size = Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2]); if (size < 0.08) return [list];
  const L = brLink(list.map(q => q.sp), clamp(size * 0.06, 0.012, 0.03), null), area = new Map(); list.forEach((q, i) => { for (let t = 0; t < q.sp.n; t++) { const w = q.sp.area(t); tot += w; area.set(L.lab[i][t], (area.get(L.lab[i][t]) || 0) + w); } });
  const big = [...area].sort((p, q) => q[1] - p[1]).filter(([, w], i) => i === 0 || (i < 4 && w > tot * 0.14 && w > 0.002)); if (big.length < 2) return [list];
  const idx = new Map(big.map(([r], i) => [r, i])), out = big.map(() => []);
  for (let i = 0; i < list.length; i++) { const q = list[i], parts = big.map(() => new BrSoup(q.sp.s, 16)); for (let t = 0; t < q.sp.n; t++) { const k = idx.get(L.lab[i][t]); parts[k === undefined ? 0 : k].copy(q.sp, t); } parts.forEach((p, k) => { if (p.n) out[k].push({ sp: p, mat: q.mat }); }); }
  return out;
}
/** horizontal direction away from the vehicle's long axis at a point of an attachment (attachment frame) */
function brOutward(a, p) {
  const q = p.clone(); if (a.M) q.applyMatrix4(a.M); if (a.part !== 'hull') q.z += 0.1; const v = new Vector3(Math.sign(q.x || 1) * (0.35 + Math.abs(q.x)), 0, Math.sign(q.z || 1) * Math.max(0, Math.abs(q.z) - (a.part === 'hull' ? 1.9 : 0.4)) * 0.8 + 0.001).normalize();
  return a.inv ? v.transformDirection(a.inv) : v;
}
/** bend a chunk about its middle axis and fold its skin (amount 0..1.3) */
function brCrumple(list, P, K, rng, am) {
  const c = P.com, [e1, e2, e3] = P.e, len = P.h[0] * 2, th = am * rng.range(0.5, 1.9) * (rng.next() < 0.5 ? -1 : 1) * (P.h[2] > P.h[0] * 0.55 ? 0.15 : 1), ka = Math.abs(th) > 0.05 && len > 0.04 ? th / len : 0, tw = am * rng.range(-0.8, 0.8) / Math.max(len, 0.05), Q = brRot(rng), s1 = (rng.next() * 1e9) | 0, s2 = (rng.next() * 1e9) | 0;
  const fA = K.fold * 1.15 * am * clamp(len / 0.35, 0.3, 1.2), f1 = 1 / Math.max(0.05, K.foldL * 0.75), o3 = new Float64Array(3);
  const f = (x, y, z, o) => {
    const dx = x - c.x, dy = y - c.y, dz = z - c.z; let u = dx * e1.x + dy * e1.y + dz * e1.z, v = dx * e2.x + dy * e2.y + dz * e2.z, w = dx * e3.x + dy * e3.y + dz * e3.z;
    if (tw) { const a = tw * u, cs = Math.cos(a), sn = Math.sin(a), q = v * cs - w * sn; w = v * sn + w * cs; v = q; }
    if (ka) { const a = ka * u, r = 1 / ka; const uu = Math.sin(a) * (r - w), ww = r - Math.cos(a) * (r - w); u = uu; w = ww; }
    o[0] = c.x + e1.x * u + e2.x * v + e3.x * w; o[1] = c.y + e1.y * u + e2.y * v + e3.y * w; o[2] = c.z + e1.z * u + e2.z * v + e3.z * w;
    if (fA > 1e-4) { const qx = (Q[0] * x + Q[1] * y + Q[2] * z) * f1, qy = (Q[3] * x + Q[4] * y + Q[5] * z) * f1, qz = (Q[6] * x + Q[7] * y + Q[8] * z) * f1; o3[0] = o3[1] = o3[2] = 0; brN3(qx, qy, qz, s1, fA, o3); brN3(qx * 2.7, qy * 2.7, qz * 2.7, s2, fA * 0.35, o3); o[0] += o3[0]; o[1] += o3[1]; o[2] += o3[2]; }
    return true;
  };
  for (const q of list) brMap(q.sp, f, null);
}
BR.build = brBuildStage;                                        // (tests / profiling)

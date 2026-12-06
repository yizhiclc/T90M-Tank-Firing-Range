'use strict';
/* ============================================================================
   75a_break_geo.js : geometry engine of the destruction layer (75_breakage.js)
   ----------------------------------------------------------------------------
   Works on triangle soups taken from the stock meshes of a fitting:
     refine  edges are split until they are short enough close to the damage (the decision depends on the edge only, so neighbouring triangles never crack apart)
     clip    triangles are split along an implicit function: torn edges, holes
     map     bending / crumpling by an arbitrary function of the position; the normals follow the local stretch of the map, so soft and hard edges stay what they were
     link    which triangles still hang together (voxel flood fill): whatever lost its connection to the mounting falls off
   Soup vertex: position 3, normal 3, uv 2, wreck 4 = (soot, bare torn metal, glow, 1 = the back of this skin is bare burnt steel)  [+ aFace for the paint shader: a wreck is painted like detail
   geometry (aFace 3), so the plate-only attributes aEdgeA / aEdgeB / aArmor are left out and read as their WebGL defaults]
   ============================================================================ */

/* ------------------------------ piecewise linear noise ------------------------------ */
const BR_U32 = 1 / 4294967296;
function brH(x, y, z, s) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 974634777)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 15), 1911520717); return (h ^ (h >>> 16)) >>> 0; }
/** scalar noise 0..1, linear inside the six tetrahedra of every lattice cube (straight facets with sharp creases, like crumpled sheet metal) */
function brN1(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const a = brH(ix, iy, iz, s), d = brH(ix + 1, iy + 1, iz + 1, s); let b, c, f1, f2, f3;
  if (fx >= fy) {
    if (fy >= fz) { b = brH(ix + 1, iy, iz, s); c = brH(ix + 1, iy + 1, iz, s); f1 = fx; f2 = fy; f3 = fz; }
    else if (fx >= fz) { b = brH(ix + 1, iy, iz, s); c = brH(ix + 1, iy, iz + 1, s); f1 = fx; f2 = fz; f3 = fy; }
    else { b = brH(ix, iy, iz + 1, s); c = brH(ix + 1, iy, iz + 1, s); f1 = fz; f2 = fx; f3 = fy; }
  } else if (fx >= fz) { b = brH(ix, iy + 1, iz, s); c = brH(ix + 1, iy + 1, iz, s); f1 = fy; f2 = fx; f3 = fz; }
  else if (fy >= fz) { b = brH(ix, iy + 1, iz, s); c = brH(ix, iy + 1, iz + 1, s); f1 = fy; f2 = fz; f3 = fx; }
  else { b = brH(ix, iy, iz + 1, s); c = brH(ix, iy + 1, iz + 1, s); f1 = fz; f2 = fy; f3 = fx; }
  return (a * (1 - f1) + b * (f1 - f2) + c * (f2 - f3) + d * f3) * BR_U32;
}
/** vector noise -1..1 per component, same lattice; the result is ADDED to o[0..2] times amp */
function brN3(x, y, z, s, amp, o) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const a = brH(ix, iy, iz, s), d = brH(ix + 1, iy + 1, iz + 1, s); let b, c, f1, f2, f3;
  if (fx >= fy) {
    if (fy >= fz) { b = brH(ix + 1, iy, iz, s); c = brH(ix + 1, iy + 1, iz, s); f1 = fx; f2 = fy; f3 = fz; }
    else if (fx >= fz) { b = brH(ix + 1, iy, iz, s); c = brH(ix + 1, iy, iz + 1, s); f1 = fx; f2 = fz; f3 = fy; }
    else { b = brH(ix, iy, iz + 1, s); c = brH(ix + 1, iy, iz + 1, s); f1 = fz; f2 = fx; f3 = fy; }
  } else if (fx >= fz) { b = brH(ix, iy + 1, iz, s); c = brH(ix + 1, iy + 1, iz, s); f1 = fy; f2 = fx; f3 = fz; }
  else if (fy >= fz) { b = brH(ix, iy + 1, iz, s); c = brH(ix, iy + 1, iz + 1, s); f1 = fy; f2 = fz; f3 = fx; }
  else { b = brH(ix, iy, iz + 1, s); c = brH(ix, iy + 1, iz + 1, s); f1 = fz; f2 = fy; f3 = fx; }
  const wa = 1 - f1, wb = f1 - f2, wc = f2 - f3, q = amp / 511.5;
  o[0] += (((a & 1023) * wa + (b & 1023) * wb + (c & 1023) * wc + (d & 1023) * f3) - 511.5) * q;
  o[1] += (((a >>> 10 & 1023) * wa + (b >>> 10 & 1023) * wb + (c >>> 10 & 1023) * wc + (d >>> 10 & 1023) * f3) - 511.5) * q;
  o[2] += (((a >>> 20 & 1023) * wa + (b >>> 20 & 1023) * wb + (c >>> 20 & 1023) * wc + (d >>> 20 & 1023) * f3) - 511.5) * q;
}
/** random rotation matrix (row major, 9 numbers) */
function brRot(rng) {
  const q = new Quaternion(rng.gauss(), rng.gauss(), rng.gauss(), rng.gauss()).normalize(), m = new Matrix4().makeRotationFromQuaternion(q).elements;
  return [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
}

/* ------------------------------ triangle soup ------------------------------ */
const BR_ST = 12, BR_SP = 13;                                   // floats per vertex: plain / paint-shader soups
class BrSoup {
  constructor(stride, cap = 64) { this.s = stride; this.k = stride * 3; this.a = new Float32Array(Math.max(8, cap) * this.k); this.n = 0; }       // n = number of triangles
  room(m) { const need = (this.n + m) * this.k; if (need > this.a.length) { const b = new Float32Array(Math.max(need, this.a.length * 2)); b.set(this.a.subarray(0, this.n * this.k)); this.a = b; } }
  copy(src, t) { this.room(1); this.a.set(src.a.subarray(t * this.k, (t + 1) * this.k), this.n * this.k); this.n++; }
  join(src) { if (!src.n) return this; this.room(src.n); this.a.set(src.a.subarray(0, src.n * this.k), this.n * this.k); this.n += src.n; return this; }
  clone() { const o = new BrSoup(this.s, this.n); return o.join(this); }
  area(t) {
    const a = this.a, s = this.s, i = t * this.k, j = i + s, k = j + s, ux = a[j] - a[i], uy = a[j + 1] - a[i + 1], uz = a[j + 2] - a[i + 2], vx = a[k] - a[i], vy = a[k + 1] - a[i + 1], vz = a[k + 2] - a[i + 2];
    return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
}
/** triangles [t0, t1) of a geometry as a soup; M = optional matrix into the target frame; skip(t) = triangles to leave out; sel(cx, cy, cz, r) = only triangles whose bounding sphere passes */
function brFromGeo(g, t0, t1, M, skip, sel) {
  const A = g.attributes, ix = g.index, P = A.position, N = A.normal, UV = A.uv, EA = A.aEdgeA, EB = A.aEdgeB, FK = A.aFace, AR = A.aArmor, paint = !!(EA && EB && FK && AR);
  const s = paint ? BR_SP : BR_ST, out = new BrSoup(s, sel ? 256 : t1 - t0), e = M ? M.elements : null, used = sel ? [] : null;
  const p = new Float64Array(9);
  for (let t = t0; t < t1; t++) {
    if (skip && skip(t)) continue;
    const v = [t * 3, t * 3 + 1, t * 3 + 2]; if (ix) for (let q = 0; q < 3; q++) v[q] = ix.getX(v[q]);
    for (let q = 0; q < 3; q++) {
      const x = P.getX(v[q]), y = P.getY(v[q]), z = P.getZ(v[q]);
      if (e) { p[q * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[q * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[q * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } else { p[q * 3] = x; p[q * 3 + 1] = y; p[q * 3 + 2] = z; }
    }
    const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], wx = p[6] - p[0], wy = p[7] - p[1], wz = p[8] - p[2], cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
    if (cx * cx + cy * cy + cz * cz < 1e-16) continue;                         // degenerate (hidden or sliver) triangles carry no surface
    if (sel) {
      const mx = (p[0] + p[3] + p[6]) / 3, my = (p[1] + p[4] + p[7]) / 3, mz = (p[2] + p[5] + p[8]) / 3;
      if (!sel(mx, my, mz, Math.sqrt(Math.max((p[0] - mx) ** 2 + (p[1] - my) ** 2 + (p[2] - mz) ** 2, (p[3] - mx) ** 2 + (p[4] - my) ** 2 + (p[5] - mz) ** 2, (p[6] - mx) ** 2 + (p[7] - my) ** 2 + (p[8] - mz) ** 2)))) continue;
      used.push(t);
    }
    out.room(1); const a = out.a; let o = out.n * out.k;
    for (let q = 0; q < 3; q++) {
      a[o] = p[q * 3]; a[o + 1] = p[q * 3 + 1]; a[o + 2] = p[q * 3 + 2];
      const nx = N.getX(v[q]), ny = N.getY(v[q]), nz = N.getZ(v[q]);
      if (e) { a[o + 3] = e[0] * nx + e[4] * ny + e[8] * nz; a[o + 4] = e[1] * nx + e[5] * ny + e[9] * nz; a[o + 5] = e[2] * nx + e[6] * ny + e[10] * nz; } else { a[o + 3] = nx; a[o + 4] = ny; a[o + 5] = nz; }
      if (UV) { a[o + 6] = UV.getX(v[q]); a[o + 7] = UV.getY(v[q]); }
      if (paint) { const f = FK.getX(v[q]); a[o + 12] = f < 0.5 || f > 5.5 ? 3 : f; }                     // outer plate faces and torn hole walls become plain detail paint
      o += s;
    }
    out.n++;
  }
  out.used = used;
  return out;
}

const _brStk = new Float32Array(BR_SP * 3 * 128), _brTri = new Float32Array(BR_SP * 3);
/** split edges until every edge is shorter than size(mid point); null when more than cap triangles come out */
function brRefine(src, size, cap) {
  const s = src.s, k = src.k, out = new BrSoup(s, src.n * 2 + 32), st = _brStk, q = _brTri, s2 = s * 2;
  const long = (i, j) => {                                                          // is the edge between the vertices at offsets i, j of q too long?
    const dx = q[i] - q[j], dy = q[i + 1] - q[j + 1], dz = q[i + 2] - q[j + 2], l2 = dx * dx + dy * dy + dz * dz;
    if (l2 < 1.6e-5) return false;                                                  // never below 4 mm
    const h = size((q[i] + q[j]) * 0.5, (q[i + 1] + q[j + 1]) * 0.5, (q[i + 2] + q[j + 2]) * 0.5); return l2 > h * h;
  };
  for (let t = 0; t < src.n; t++) {
    let top = 1; for (let i = 0, o = t * k; i < k; i++) st[i] = src.a[o + i];
    while (top > 0) {
      top--; for (let i = 0, o = top * k; i < k; i++) q[i] = st[o + i];
      const ab = long(0, s), bc = long(s, s2), ca = long(s2, 0), n = (ab ? 1 : 0) + (bc ? 1 : 0) + (ca ? 1 : 0);
      if (!n || top > 120) { out.room(1); out.a.set(q.subarray(0, k), out.n * k); out.n++; if (out.n > cap) return null; continue; }
      const put = (o, i, j) => { if (j < 0) for (let w = 0; w < s; w++) st[o + w] = q[i + w]; else for (let w = 0; w < s; w++) st[o + w] = (q[i + w] + q[j + w]) * 0.5; };    // vertex or edge mid point
      const tri = (a1, a2, b1, b2, c1, c2) => { const o = top * k; put(o, a1, a2); put(o + s, b1, b2); put(o + s2, c1, c2); top++; };
      const A = 0, B = s, C = s2;
      if (n === 3) { tri(A, -1, A, B, C, A); tri(A, B, B, -1, B, C); tri(C, A, B, C, C, -1); tri(A, B, B, C, C, A); }
      else if (n === 1) {
        if (ab) { tri(A, -1, A, B, C, -1); tri(A, B, B, -1, C, -1); }
        else if (bc) { tri(B, -1, B, C, A, -1); tri(B, C, C, -1, A, -1); }
        else { tri(C, -1, C, A, B, -1); tri(C, A, A, -1, B, -1); }
      } else if (!ca) { tri(A, B, B, -1, B, C); tri(A, -1, A, B, B, C); tri(A, -1, B, C, C, -1); }
      else if (!ab) { tri(B, C, C, -1, C, A); tri(B, -1, B, C, C, A); tri(B, -1, C, A, A, -1); }
      else { tri(C, A, A, -1, A, B); tri(C, -1, C, A, A, B); tri(C, -1, A, B, B, -1); }
    }
  }
  return out;
}
/** vertices with bit-identical positions share one entry: { m, id: entry per vertex, P: positions } - the (expensive) damage functions are evaluated once per point */
function brWeld(sp) {
  const s = sp.s, N = sp.n * 3, I = new Int32Array(sp.a.buffer, sp.a.byteOffset, sp.a.length), id = new Int32Array(N); let cap = 64; while (cap < N * 1.6) cap <<= 1;
  const H = new Int32Array(cap).fill(-1), first = new Int32Array(N), mk = cap - 1; let m = 0;
  for (let v = 0, o = 0; v < N; v++, o += s) {
    const a = I[o], b = I[o + 1], c = I[o + 2]; let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)); h = (h ^ (h >>> 15)) & mk;
    for (;;) { const e = H[h]; if (e < 0) { H[h] = m; first[m] = o; id[v] = m++; break; } const q = first[e]; if (I[q] === a && I[q + 1] === b && I[q + 2] === c) { id[v] = e; break; } h = (h + 1) & mk; }
  }
  const P = new Float64Array(m * 3); for (let u = 0; u < m; u++) { const q = first[u]; P[u * 3] = sp.a[q]; P[u * 3 + 1] = sp.a[q + 1]; P[u * 3 + 2] = sp.a[q + 2]; }
  return { m, id, P };
}
/** split along g = 0: [what stays (g >= 0), what is cut away].  The value of g stays in the 4th wreck channel (index 11) of both parts, for the shading */
function brClip(src, g) {
  const s = src.s, k = src.k, keep = new BrSoup(s, src.n), cut = new BrSoup(s, 16), a = src.a, V = [0, 0, 0], W = brWeld(src), G = new Float64Array(W.m);
  for (let u = 0; u < W.m; u++) G[u] = g(W.P[u * 3], W.P[u * 3 + 1], W.P[u * 3 + 2]);
  for (let v = 0, o = 11; v < src.n * 3; v++, o += s) a[o] = G[W.id[v]];
  const mix = (o, b, i, j, t) => { for (let w = 0; w < s; w++) b[o + w] = a[i + w] + (a[j + w] - a[i + w]) * t; b[o + 11] = 0; };
  for (let t = 0; t < src.n; t++) {
    const o = t * k; for (let q = 0; q < 3; q++) V[q] = G[W.id[t * 3 + q]];
    const np = (V[0] >= 0 ? 1 : 0) + (V[1] >= 0 ? 1 : 0) + (V[2] >= 0 ? 1 : 0);
    if (np === 3) { keep.copy(src, t); continue; }
    if (np === 0) { cut.copy(src, t); continue; }
    const lone = np === 1 ? V.findIndex(v => v >= 0) : V.findIndex(v => v < 0), i = o + lone * s, j = o + ((lone + 1) % 3) * s, l = o + ((lone + 2) % 3) * s;
    const ga = V[lone], gb = V[(lone + 1) % 3], gc = V[(lone + 2) % 3], tb = clamp(ga / (ga - gb), 0.001, 0.999), tc = clamp(ga / (ga - gc), 0.001, 0.999);
    const one = np === 1 ? keep : cut, two = np === 1 ? cut : keep;
    one.room(1); { const b = one.a, p = one.n * k; for (let w = 0; w < s; w++) b[p + w] = a[i + w]; mix(p + s, b, i, j, tb); mix(p + 2 * s, b, i, l, tc); one.n++; }
    two.room(2); { const b = two.a; let p = two.n * k; mix(p, b, i, j, tb); for (let w = 0; w < s; w++) { b[p + s + w] = a[j + w]; b[p + 2 * s + w] = a[l + w]; } p += k; mix(p, b, i, j, tb); for (let w = 0; w < s; w++) b[p + s + w] = a[l + w]; mix(p + 2 * s, b, i, l, tc); two.n += 2; }
  }
  return [keep, cut];
}
const _brO0 = new Float64Array(3), _brO1 = new Float64Array(3);
/** move every vertex: f(x, y, z, out) writes the new position (and returns false where nothing moves).  The normals are carried along with the cofactor matrix of the map's Jacobian, so flat faces, hard edges and
 *  round parts keep their shading character.  fix(x, y, z, out) is applied to the position only (keeps bent parts out of the armour) */
function brMap(sp, f, fix) {
  const a = sp.a, s = sp.s, N = sp.n * 3, E = 0.0012, W = brWeld(sp), m = W.m, R = new Float64Array(m * 12), on = new Uint8Array(m), p0 = _brO0, p1 = _brO1;
  for (let u = 0; u < m; u++) {
    const x = W.P[u * 3], y = W.P[u * 3 + 1], z = W.P[u * 3 + 2]; if (f(x, y, z, p0) === false) continue; on[u] = 1; const o = u * 12, X = p0[0], Y = p0[1], Z = p0[2];
    if (f(x + E, y, z, p1) === false) { p1[0] = x + E; p1[1] = y; p1[2] = z; } const ax = p1[0] - X, ay = p1[1] - Y, az = p1[2] - Z;
    if (f(x, y + E, z, p1) === false) { p1[0] = x; p1[1] = y + E; p1[2] = z; } const bx = p1[0] - X, by = p1[1] - Y, bz = p1[2] - Z;
    if (f(x, y, z + E, p1) === false) { p1[0] = x; p1[1] = y; p1[2] = z + E; } const cx = p1[0] - X, cy = p1[1] - Y, cz = p1[2] - Z;
    R[o + 3] = by * cz - bz * cy; R[o + 4] = bz * cx - bx * cz; R[o + 5] = bx * cy - by * cx;               // b x c, c x a, a x b
    R[o + 6] = cy * az - cz * ay; R[o + 7] = cz * ax - cx * az; R[o + 8] = cx * ay - cy * ax;
    R[o + 9] = ay * bz - az * by; R[o + 10] = az * bx - ax * bz; R[o + 11] = ax * by - ay * bx;
    if (fix) { p0[0] = X; p0[1] = Y; p0[2] = Z; fix(x, y, z, p0); R[o] = p0[0]; R[o + 1] = p0[1]; R[o + 2] = p0[2]; } else { R[o] = X; R[o + 1] = Y; R[o + 2] = Z; }
  }
  for (let v = 0, o = 0; v < N; v++, o += s) {
    const u = W.id[v]; if (!on[u]) continue; const r = u * 12, nx = a[o + 3], ny = a[o + 4], nz = a[o + 5], mx = nx * R[r + 3] + ny * R[r + 6] + nz * R[r + 9], my = nx * R[r + 4] + ny * R[r + 7] + nz * R[r + 10], mz = nx * R[r + 5] + ny * R[r + 8] + nz * R[r + 11], l = Math.hypot(mx, my, mz);
    if (l > E * E * 0.03) { a[o + 3] = mx / l; a[o + 4] = my / l; a[o + 5] = mz / l; }
    a[o] = R[r]; a[o + 1] = R[r + 1]; a[o + 2] = R[r + 2];
  }
  return sp;
}

/* ------------------------------ connectivity ------------------------------ */
/** voxel flood fill over a list of soups: returns, per soup, a label per triangle (root id) and the set of roots that contain an anchor (anchor(x, y, z) -> bool) */
function brLink(list, cell, anchor) {
  let bx = 1e9, by = 1e9, bz = 1e9;
  for (const sp of list) for (let v = 0, o = 0; v < sp.n * 3; v++, o += sp.s) { if (sp.a[o] < bx) bx = sp.a[o]; if (sp.a[o + 1] < by) by = sp.a[o + 1]; if (sp.a[o + 2] < bz) bz = sp.a[o + 2]; }
  const id = new Map(), par = [], X = [], Y = [], Z = [];
  const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const vox = (x, y, z) => { const ix = Math.floor((x - bx) / cell) + 1, iy = Math.floor((y - by) / cell) + 1, iz = Math.floor((z - bz) / cell) + 1, key = ix + iy * 1024 + iz * 1048576; let i = id.get(key); if (i === undefined) { i = par.length; id.set(key, i); par.push(i); X.push(ix); Y.push(iy); Z.push(iz); } return i; };
  const lab = list.map(sp => new Int32Array(sp.n)), anch = new Set();
  list.forEach((sp, si) => {
    const a = sp.a, s = sp.s;
    for (let t = 0, o = 0; t < sp.n; t++, o += sp.k) {
      const cx = (a[o] + a[o + s] + a[o + 2 * s]) / 3, cy = (a[o + 1] + a[o + s + 1] + a[o + 2 * s + 1]) / 3, cz = (a[o + 2] + a[o + s + 2] + a[o + 2 * s + 2]) / 3, r = vox(cx, cy, cz);
      lab[si][t] = r; if (anchor && anchor(cx, cy, cz)) anch.add(r);
      for (let q = 0; q < 3; q++) {
        const i = o + q * s, j = o + ((q + 1) % 3) * s, L = Math.hypot(a[i] - a[j], a[i + 1] - a[j + 1], a[i + 2] - a[j + 2]), n = Math.min(40, Math.max(1, Math.ceil(L / (cell * 0.9))));
        for (let w = 0; w < n; w++) {
          const f = w / n, x = a[i] + (a[j] - a[i]) * f, y = a[i + 1] + (a[j + 1] - a[i + 1]) * f, z = a[i + 2] + (a[j + 2] - a[i + 2]) * f, i2 = vox(x, y, z), p = find(r), c = find(i2);
          if (p !== c) par[c] = p; if (anchor && anchor(x, y, z)) anch.add(i2);
        }
      }
    }
  });
  for (let i = 0; i < par.length; i++) for (let dz = 0; dz <= 1; dz++) for (let dy = dz ? -1 : 0; dy <= 1; dy++) for (let dx = dz || dy ? -1 : 1; dx <= 1; dx++) {
    const j = id.get(X[i] + dx + (Y[i] + dy) * 1024 + (Z[i] + dz) * 1048576); if (j === undefined) continue;
    const p = find(i), c = find(j); if (p !== c) par[c] = p;
  }
  const roots = new Set(); for (const i of anch) roots.add(find(i));
  for (const L of lab) for (let t = 0; t < L.length; t++) L[t] = find(L[t]);
  return { lab, anchored: roots };
}

/* ------------------------------ principal axes of a chunk ------------------------------ */
/** area-weighted principal frame of a list of soups: { c: centre of the oriented box, com, e: [e1, e2, e3] (Vector3, long to thin, right handed), h: [half extents], area } */
function brPca(list) {
  let W = 0, mx = 0, my = 0, mz = 0; const C = [0, 0, 0, 0, 0, 0];                    // xx xy xz yy yz zz
  const each = (fn) => { for (const sp of list) for (let t = 0, o = 0; t < sp.n; t++, o += sp.k) { const a = sp.a, s = sp.s; fn((a[o] + a[o + s] + a[o + 2 * s]) / 3, (a[o + 1] + a[o + s + 1] + a[o + 2 * s + 1]) / 3, (a[o + 2] + a[o + s + 2] + a[o + 2 * s + 2]) / 3, sp.area(t)); } };
  each((x, y, z, w) => { W += w; mx += x * w; my += y * w; mz += z * w; });
  if (W < 1e-9) return null; mx /= W; my /= W; mz /= W;
  each((x, y, z, w) => { x -= mx; y -= my; z -= mz; C[0] += x * x * w; C[1] += x * y * w; C[2] += x * z * w; C[3] += y * y * w; C[4] += y * z * w; C[5] += z * z * w; });
  // Jacobi eigenvectors of the symmetric 3 x 3 matrix
  const A = [[C[0] / W, C[1] / W, C[2] / W], [C[1] / W, C[3] / W, C[4] / W], [C[2] / W, C[4] / W, C[5] / W]], V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 12; it++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(A[p][q]) < 1e-14) continue;
    const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let k = 0; k < 3; k++) { const u = A[k][p], w = A[k][q]; A[k][p] = c * u - s * w; A[k][q] = s * u + c * w; }
    for (let k = 0; k < 3; k++) { const u = A[p][k], w = A[q][k]; A[p][k] = c * u - s * w; A[q][k] = s * u + c * w; }
    for (let k = 0; k < 3; k++) { const u = V[k][p], w = V[k][q]; V[k][p] = c * u - s * w; V[k][q] = s * u + c * w; }
  }
  const ord = [0, 1, 2].sort((i, j) => A[j][j] - A[i][i]), e = ord.map(i => new Vector3(V[0][i], V[1][i], V[2][i]).normalize());
  e[2].crossVectors(e[0], e[1]).normalize();
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const sp of list) for (let v = 0, o = 0; v < sp.n * 3; v++, o += sp.s) for (let k = 0; k < 3; k++) { const d = (sp.a[o] - mx) * e[k].x + (sp.a[o + 1] - my) * e[k].y + (sp.a[o + 2] - mz) * e[k].z; if (d < lo[k]) lo[k] = d; if (d > hi[k]) hi[k] = d; }
  const c = new Vector3(mx, my, mz); for (let k = 0; k < 3; k++) c.addScaledVector(e[k], (lo[k] + hi[k]) / 2);
  return { com: new Vector3(mx, my, mz), c, e, h: [0, 1, 2].map(k => (hi[k] - lo[k]) / 2), area: W };
}

/* ------------------------------ wreck materials ------------------------------ */
const BR_FS_PARS = /* glsl */`
varying vec4 vWk; varying vec3 vWkP; uniform float uWkHeat;
float wkH(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float wkN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wkH(i), wkH(i + vec3(1,0,0)), f.x), mix(wkH(i + vec3(0,1,0)), wkH(i + vec3(1,1,0)), f.x), f.y), mix(mix(wkH(i + vec3(0,0,1)), wkH(i + vec3(1,0,1)), f.x), mix(wkH(i + vec3(0,1,1)), wkH(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const BR_FS_BODY = /* glsl */`
{ // destruction layer (75a_break_geo.js): vWk = (soot, bare torn metal, glow, 1 = the back of the skin is bare burnt steel)
  float n1_ = wkN(vWkP * 8.0 + 3.1), n2_ = wkN(vWkP * 31.0 + 7.7), n3_ = wkN(vWkP * 120.0);
  float back_ = gl_FrontFacing ? 0.0 : vWk.w;
  vec3 in_ = mix(vec3(0.050, 0.040, 0.033), vec3(0.120, 0.104, 0.090), smoothstep(0.35, 0.8, n2_ * 0.6 + n3_ * 0.4)) * (0.65 + 0.6 * n1_);
  in_ = mix(in_, vec3(0.105, 0.060, 0.036) * (0.6 + 0.7 * n3_), smoothstep(0.55, 0.75, n1_) * 0.45);
  diffuseColor.rgb = mix(diffuseColor.rgb, in_, back_);
  roughnessFactor = mix(roughnessFactor, 0.72, back_); metalnessFactor = mix(metalnessFactor, 0.35, back_);
  float so_ = clamp(vWk.x, 0.0, 1.0), sm_ = smoothstep(0.30, 0.82, so_ * 1.22 + (n1_ - 0.5) * 0.55 + (n2_ - 0.5) * 0.25);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.54, 0.46), smoothstep(0.06, 0.45, so_) * 0.75);                         // blistered, browned paint around the soot
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.017, 0.015, 0.014) * (0.7 + 0.8 * n2_), sm_ * 0.92);
  roughnessFactor = mix(roughnessFactor, 0.94, sm_); metalnessFactor *= 1.0 - 0.8 * sm_;
  float be_ = smoothstep(0.42, 0.72, vWk.y + (n2_ - 0.5) * 0.55 + (n3_ - 0.5) * 0.3) * (1.0 - 0.45 * sm_);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.150, 0.143, 0.134) * (0.45 + 0.75 * n3_), be_);
  roughnessFactor = mix(roughnessFactor, 0.50 + 0.2 * n2_, be_); metalnessFactor = mix(metalnessFactor, 0.5, be_);
  totalEmissiveRadiance += vec3(1.0, 0.20, 0.03) * uWkHeat * vWk.z * vWk.z * smoothstep(0.25, 0.85, n2_ * 0.7 + n1_ * 0.3) * 0.5;
}`;
const BR_HEAT = { value: 0 };                                  // glow of freshly torn edges (0..1), driven by brAt()
/** the double-sided "wreck" version of a vehicle material: same look, plus soot / bare edges / burnt inside from the vertex attribute aWreck.  Compiled in the background by brWarm(). */
function brMat(src) {
  let m = BR.mats.get(src); if (m) return m;
  m = src.clone(); m.side = DoubleSide; m.userData = Object.assign({}, src.userData); m.name = 'wreck';
  const prev = src.onBeforeCompile, ck = src.customProgramCacheKey ? src.customProgramCacheKey() : '';
  m.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.uniforms.uWkHeat = BR_HEAT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aWreck; varying vec4 vWk; varying vec3 vWkP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWk = aWreck; vWkP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + BR_FS_PARS).replace('#include <lights_physical_fragment>', BR_FS_BODY + '\n#include <lights_physical_fragment>');
  };
  m.customProgramCacheKey = () => ck + 'brWk1';
  m.transparent = src.transparent; m.depthWrite = src.depthWrite;
  if (xrayMats.includes(src)) xrayMats.push(m);
  BR.mats.set(src, m); return m;
}
/** mesh that shows a soup with the wreck version of material src; the soup's array is used directly (do not change it afterwards) */
function brMesh(sp, src, name) {
  const s = sp.s, ib = new THREE.InterleavedBuffer(sp.a.length === sp.n * sp.k ? sp.a : sp.a.slice(0, sp.n * sp.k), s), g = new BufferGeometry(), at = (n, k, o) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, k, o));
  at('position', 3, 0); at('normal', 3, 3); at('uv', 2, 6); at('aWreck', 4, 8);
  if (s === BR_SP) at('aFace', 1, 12);
  g.computeBoundingSphere(); g.computeBoundingBox();
  const m = new Mesh(g, brMat(src)); m.castShadow = m.receiveShadow = true; m.name = name || 'wreck'; return m;
}

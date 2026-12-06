'use strict';
/* ============================================================================
   75c_debris.js : what is torn off the vehicle flies, tumbles and comes to rest on the floor (or on the deck)   [prefix db / DB]
     dbAdd(st, a, list, P, v, rng)   a chunk (list of soups in the attachment frame, P = its principal frame) becomes a rigid box body; the whole flight is computed once and stored as key frames,
                                     so the replay can be scrubbed: dbPose(st, on, T)
     dbChips(st, ...)                a spray of small splinters (instanced, closed-form flight)
   Frame: the turntable (it turns with the hull yaw), floor heights 0.12 on the turntable, 0 beside it.
   ============================================================================ */
const DB = { group: null, key: '', cols: [], bodies: 0, maxBodies: 240, maxShot: 80, chipGeo: null, chipMat: null };
const DB_TR = 6.8, DB_TH = 0.12, DB_FPS = 30;
const _dbM = new Matrix4(), _dbQ = new Quaternion(), _dbQ2 = new Quaternion(), _dbP = new Vector3(), _dbS = new Vector3();
function dbGroup() { if (!DB.group) { DB.group = new Group(); DB.group.name = 'debris'; GARAGE.turntable.add(DB.group); } return DB.group; }
/** floor under a point of the turntable frame: the turntable / floor / terrain with the bomb craters (62_cumulative.js) */
function dbFloor(x, z) { const a = GARAGE.turntable.rotation.y, c = Math.cos(a), s = Math.sin(a); return vsGround(x * c + z * s, -x * s + z * c); }
/** matrix of a vehicle part in the turntable frame at the pose of the shot (also while the turret is flying or lies on the floor).  DB.pose: where the
    vehicle stood when the shot was fired (it may have been thrown by an earlier blast, 62_cumulative.js) */
function dbPartM(name) {
  const P = APP.pose, M = new Matrix4().makeRotationX(P.hullPitch);
  if (DB.pose) M.premultiply(new Matrix4().compose(DB.pose.p, DB.pose.q, _dbS.set(1, 1, 1))); else M.setPosition(0, 0.12, 0);     // root (origin + orientation in the yaw frame) x hull pitch
  if (name === 'hull') return M;
  M.multiply(new Matrix4().makeRotationY(P.turretYaw).setPosition(0, TK.YR + 0.003, TK.RZ)); if (name === 'turret') return M;
  TANK.gun.updateMatrix(); return M.multiply(TANK.gun.matrix);
}
/** coarse convex shapes of the vehicle in the turntable frame: [planes], centre, radius */
function dbColliders() {
  const P = APP.pose, key = [P.hullPitch, P.turretYaw, P.gunElev].map(v => v.toFixed(3)).join() + (DB.pose ? '|' + DB.pose.p.toArray().concat(DB.pose.q.toArray()).map(v => v.toFixed(3)).join() : ''); if (key === DB.key) return DB.cols; DB.key = key; DB.cols = [];
  const add = (M, planes) => {                                  // planes: [nx, ny, nz, d] in the part frame
    const n = new Vector3(), t = new Vector3().setFromMatrixPosition(M), out = new Float64Array(planes.length * 4), w = [];
    planes.forEach((p, i) => { n.set(p[0], p[1], p[2]); const l = n.length(); n.multiplyScalar(1 / l); const d = p[3] / l; n.transformDirection(M); const D = d + n.dot(t); out.set([n.x, n.y, n.z, D], i * 4); w.push({ n: n.clone(), d: D }); });
    const pts = []; for (const f of solidFaces(w)) pts.push(...f.poly); const c = new Vector3(); for (const p of pts) c.add(p); c.multiplyScalar(1 / Math.max(1, pts.length)); let r = 0; for (const p of pts) r = Math.max(r, p.distanceTo(c));
    DB.cols.push({ P: out, n: planes.length, x: c.x, y: c.y, z: c.z, r });
  };
  const box = (x0, x1, y0, y1, z0, z1) => [[1, 0, 0, x1], [-1, 0, 0, -x0], [0, 1, 0, y1], [0, -1, 0, -y0], [0, 0, 1, z1], [0, 0, -1, -z0]];
  const H = dbPartM('hull'), Tu = dbPartM('turret'), G = dbPartM('gun');
  add(H, box(-1.12, 1.12, 0.45, 1.385, -3.36, 1.62)); add(H, box(-1.80, 1.80, 0.02, 1.335, -3.3, 1.62));
  add(H, box(-1.74, 1.74, 0.02, 1.385, 1.6, 3.3).concat([[0, 1.71, 0.50, 1.71 * 1.385 + 0.50 * 1.62]]));
  add(H, box(-0.95, 0.95, 1.22, 1.81, -3.86, -3.28));
  const era = (id) => { const S = TANK.solidById[id]; if (!S) return null; const n = new Vector3(0, 0, 1).transformDirection(S.eraM), p = new Vector3(0, 0, S.eraSize[2] / 2).applyMatrix4(S.eraM); return [n.x, n.y, n.z, n.dot(p) + 0.004]; };
  add(Tu, box(-1.74, 1.74, 0, 0.665, -2.9, 1.5).concat(['tu_era_L11', 'tu_era_R11', 'tu_era_L21', 'tu_era_R21', 'tu_erap_L2', 'tu_erap_R2'].map(era).filter(Boolean)));
  add(Tu, box(-1.08, -0.10, 0.6, 0.98, -2.2, -0.2)); add(Tu, box(-0.50, 0.04, 0.9, 1.36, -2.2, -1.4)); add(Tu, box(0.48, 0.82, 0.6, 0.93, -0.55, -0.16));
  add(G, box(-0.085, 0.085, -0.085, 0.085, 0.6, 5.1));
  return DB.cols;
}
/** rigid box: b = { h: [hx, hy, hz], p, q (Quaternion), v, w } -> { key: Float32Array(n * 7), n, t } */
function dbSim(b) {
  const DT = 1 / 120, MAX = 6.0, cols = dbColliders(), h = b.h, ii = [3 / (h[1] * h[1] + h[2] * h[2]), 3 / (h[0] * h[0] + h[2] * h[2]), 3 / (h[0] * h[0] + h[1] * h[1])], rad = Math.hypot(h[0], h[1], h[2]);
  let px = b.p.x, py = b.p.y, pz = b.p.z, qx = b.q.x, qy = b.q.y, qz = b.q.z, qw = b.q.w, vx = b.v.x, vy = b.v.y, vz = b.v.z, wx = b.w.x, wy = b.w.y, wz = b.w.z;
  let tc = 0; const key = [], armed = cols.map(() => false), R = new Float64Array(9), cx = new Float64Array(8), cy = new Float64Array(8), cz = new Float64Array(8); let quiet = 0, t = 0;
  const rot = () => { const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz, xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, ax = qw * x2, ay = qw * y2, az = qw * z2; R[0] = 1 - yy - zz; R[1] = xy - az; R[2] = xz + ay; R[3] = xy + az; R[4] = 1 - xx - zz; R[5] = yz - ax; R[6] = xz - ay; R[7] = yz + ax; R[8] = 1 - xx - yy; };
  const save = () => key.push(px, py, pz, qx, qy, qz, qw), step4 = Math.round(1 / DT / DB_FPS); save();
  for (let it = 1; t < MAX; it++) {
    t += DT; vy -= 9.81 * DT; const dr = 1 - 0.12 * DT; vx *= dr; vy *= dr; vz *= dr; px += vx * DT; py += vy * DT; pz += vz * DT;
    { const hx = wx * DT * 0.5, hy = wy * DT * 0.5, hz = wz * DT * 0.5, nx = qx + hx * qw + hy * qz - hz * qy, ny = qy + hy * qw + hz * qx - hx * qz, nz = qz + hz * qw + hx * qy - hy * qx, nw = qw - hx * qx - hy * qy - hz * qz, l = 1 / Math.hypot(nx, ny, nz, nw); qx = nx * l; qy = ny * l; qz = nz * l; qw = nw * l; }
    rot(); let nc = 0; const K = [];
    for (let c = 0; c < 8; c++) { const a = (c & 1 ? h[0] : -h[0]), e = (c & 2 ? h[1] : -h[1]), f = (c & 4 ? h[2] : -h[2]); cx[c] = R[0] * a + R[1] * e + R[2] * f; cy[c] = R[3] * a + R[4] * e + R[5] * f; cz[c] = R[6] * a + R[7] * e + R[8] * f; }
    if (py - rad < dbFloor(px, pz) + 0.6) for (let c = 0; c < 8; c++) { const x = px + cx[c], y = py + cy[c], z = pz + cz[c], fl = dbFloor(x, z), d = fl - y; if (d > 0) K.push(cx[c], cy[c], cz[c], 0, 1, 0, Math.min(d, 0.05)); }     // (the floor may hold a bomb crater)
    for (let k = 0; k < cols.length; k++) {
      const C = cols[k], far = (px - C.x) ** 2 + (py - C.y) ** 2 + (pz - C.z) ** 2 > (rad + C.r) ** 2; if (far) { armed[k] = true; continue; } let inn = 0;
      for (let c = 0; c < 8; c++) {
        const x = px + cx[c], y = py + cy[c], z = pz + cz[c]; let m = -1e9, j = 0; for (let i = 0; i < C.n; i++) { const s = C.P[i * 4] * x + C.P[i * 4 + 1] * y + C.P[i * 4 + 2] * z - C.P[i * 4 + 3]; if (s > m) { m = s; j = i; if (m > 0) break; } }
        if (m >= 0) continue; inn++; if (armed[k]) K.push(cx[c], cy[c], cz[c], C.P[j * 4], C.P[j * 4 + 1], C.P[j * 4 + 2], Math.min(-m, 0.05));
      }
      if (!inn) armed[k] = true;                                 // a piece that starts inside the coarse shape collides with it only after it has left it
    }
    nc = K.length / 7;
    if (nc) {
      for (let pass = 0; pass < 5; pass++) for (let c = 0; c < nc; c++) {
        const o = c * 7, rx = K[o], ry = K[o + 1], rz = K[o + 2], nx = K[o + 3], ny = K[o + 4], nz = K[o + 5]; const ux = vx + wy * rz - wz * ry, uy = vy + wz * rx - wx * rz, uz = vz + wx * ry - wy * rx, un = ux * nx + uy * ny + uz * nz; if (un >= 0) continue; if (!tc && un < -1.2) tc = t;
        const inv = (ax, ay, az) => { const lx = (R[0] * ax + R[3] * ay + R[6] * az) * ii[0], ly = (R[1] * ax + R[4] * ay + R[7] * az) * ii[1], lz = (R[2] * ax + R[5] * ay + R[8] * az) * ii[2]; _dbP.set(R[0] * lx + R[1] * ly + R[2] * lz, R[3] * lx + R[4] * ly + R[5] * lz, R[6] * lx + R[7] * ly + R[8] * lz); };
        const kEff = (dx, dy, dz) => { const ax = ry * dz - rz * dy, ay = rz * dx - rx * dz, az = rx * dy - ry * dx; inv(ax, ay, az); return 1 + (_dbP.y * rz - _dbP.z * ry) * dx + (_dbP.z * rx - _dbP.x * rz) * dy + (_dbP.x * ry - _dbP.y * rx) * dz; };
        const push = (jx, jy, jz) => { vx += jx; vy += jy; vz += jz; inv(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx); wx += _dbP.x; wy += _dbP.y; wz += _dbP.z; };
        const e = pass === 0 && un < -0.7 ? 0.3 : 0, jn = -(1 + e) * un / kEff(nx, ny, nz); push(nx * jn, ny * jn, nz * jn);
        let tx = ux - un * nx, ty = uy - un * ny, tz = uz - un * nz; const tl = Math.hypot(tx, ty, tz); if (tl > 1e-5) { tx /= tl; ty /= tl; tz /= tl; const jt = Math.min(tl / kEff(tx, ty, tz), 0.55 * jn); push(-tx * jt, -ty * jt, -tz * jt); }
      }
      let mx = 0, my = 0, mz = 0; for (let c = 0; c < nc; c++) { const o = c * 7, d = Math.max(0, K[o + 6] - 0.001) * 0.5; if (Math.abs(K[o + 3] * d) > Math.abs(mx)) mx = K[o + 3] * d; if (Math.abs(K[o + 4] * d) > Math.abs(my)) my = K[o + 4] * d; if (Math.abs(K[o + 5] * d) > Math.abs(mz)) mz = K[o + 5] * d; }
      px += mx; py += my; pz += mz; wx *= 0.986; wy *= 0.986; wz *= 0.986;
      quiet = vx * vx + vy * vy + vz * vz + (wx * wx + wy * wy + wz * wz) * rad * rad * 0.5 < 0.012 ? quiet + 1 : 0;
    } else quiet = 0;
    if (it % step4 === 0) save();
    if (quiet > 14) break;
  }
  save(); return { key: new Float32Array(key), n: key.length / 7, t, tc, size: rad };
}
/** list = [{ sp, mat }] in the attachment frame (already crumpled), P = its principal frame before the crumpling, v = launch velocity in the attachment frame */
function dbAdd(st, a, list, P, v, rng) {
  if (BR.noDebris) return null; const shot = st.rep; shot._dbN = shot._dbN || 0; if (shot._dbN >= DB.maxShot) return null; shot._dbN++;
  DB.pose = shot.pre && shot.pre.pose || null;                  // the pieces leave the vehicle where it stood when this shot was fired
  const e = P.e, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const q of list) for (let i = 0, o = 0; i < q.sp.n * 3; i++, o += q.sp.s) for (let k = 0; k < 3; k++) { const d = q.sp.a[o] * e[k].x + q.sp.a[o + 1] * e[k].y + q.sp.a[o + 2] * e[k].z; if (d < lo[k]) lo[k] = d; if (d > hi[k]) hi[k] = d; }
  const c = new Vector3(); for (let k = 0; k < 3; k++) c.addScaledVector(e[k], (lo[k] + hi[k]) / 2); const h = [0, 1, 2].map(k => Math.max(0.006, (hi[k] - lo[k]) / 2 * (k === 2 ? 0.8 : 0.93)));
  const M = dbPartM(a.part); if (a.M) M.multiply(a.M); const q0 = new Quaternion().setFromRotationMatrix(M), qb = new Quaternion().setFromRotationMatrix(_dbM.makeBasis(e[0], e[1], e[2]));
  const w = randomUnit(rng).multiplyScalar(rng.range(3, 13) / (0.6 + 1.4 * Math.min(1, h[0] * 2))), vel = v.clone().applyQuaternion(q0);
  const S = dbSim({ h, p: c.clone().applyMatrix4(M), q: q0.clone().multiply(qb), v: vel, w });
  const g = new Group(); g.name = 'debris:' + a.id;
  for (const q of list) { const A = q.sp.a; for (let i = 0, o = 0; i < q.sp.n * 3; i++, o += q.sp.s) { A[o] -= c.x; A[o + 1] -= c.y; A[o + 2] -= c.z; } const m = brMesh(q.sp, q.mat, 'debris'); m.castShadow = h[0] > 0.05; g.add(m); }
  g.visible = false; dbGroup().add(g); DB.bodies++;
  const body = { g, S, qi: qb.invert(), at: -1 }; (st.debris = st.debris || []).push(body); return body;
}
/** spray of splinters from around a point (attachment frame): n pieces, cone about dir, colours = [[r, g, b], ...] */
function dbChips(st, a, p, dir, n, spread, speed, size, rng, cols) {
  if (BR.noDebris) return;
  DB.pose = st.rep && st.rep.pre && st.rep.pre.pose || null;
  dbChipMat();
  if (!DB.chipGeo) {
    const s = new T.Shape(); [[-0.5, -0.32], [0.18, -0.5], [0.5, -0.05], [0.12, 0.42], [-0.34, 0.5]].forEach((q, i) => (i ? s.lineTo(q[0], q[1]) : s.moveTo(q[0], q[1]))); s.closePath();
    const g = new T.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false }); g.translate(0, 0, -0.08); g.rotateX(-PI / 2); const P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + 0.5 * P.getX(i) * P.getX(i)); g.computeVertexNormals(); DB.chipGeo = g;
  }
  const M = dbPartM(a.part); if (a.M) M.multiply(a.M); const c = p.clone().applyMatrix4(M), d = dir.clone().transformDirection(M), im = new InstancedMesh(DB.chipGeo, DB.chipMat, n), C = [], col = new Color();
  for (let i = 0; i < n; i++) {
    const u = coneDir(d, 1.25, rng, 0.9), v = u.clone().multiplyScalar(speed * rng.range(0.25, 1.15)); v.y += rng.range(0.2, 1.6); const p0 = c.clone().addScaledVector(randomUnit(rng), spread * rng.next());
    const s = size * Math.pow(rng.next(), 1.6) + 0.006, sc = new Vector3(s, s * rng.range(0.35, 1.0), s * rng.range(0.5, 1.1));
    const fl = (x, z) => (p0.y > 1.45 && Math.abs(x) < 1.6 && z > -3.2 && z < 1.5 && !DB.pose ? 1.505 : dbFloor(x, z));
    const land = (q, w) => { let f = fl(q.x, q.z), t = 0; for (let k = 0; k < 3; k++) { t = (w.y + Math.sqrt(Math.max(0, w.y * w.y + 19.62 * Math.max(0, q.y - f)))) / 9.81; f = fl(q.x + w.x * t, q.z + w.z * t); if (f > q.y) f = DB_TH; } return [t, f]; };
    const [t1, f1] = land(p0, v), p1 = new Vector3(p0.x + v.x * t1, f1 + s * 0.06, p0.z + v.z * t1), v1 = new Vector3(v.x * 0.35, Math.min(2.2, (9.81 * t1 - v.y) * 0.28), v.z * 0.35), t2 = 2 * v1.y / 9.81, p2 = p1.clone().addScaledVector(v1, t2); p2.y = fl(p2.x, p2.z) > p1.y + 0.1 ? p1.y : fl(p2.x, p2.z) + s * 0.06;
    C.push({ p0, v, t1, p1, v1, t2, p2, sc, ax: randomUnit(rng), w: rng.range(8, 34), q: new Quaternion().setFromEuler(new Euler(rng.range(-0.2, 0.2), rng.range(0, TAU), rng.range(-0.2, 0.2))) });
    const k = cols ? rng.pick(cols) : [0.10, 0.095, 0.09], b = rng.range(0.6, 1.5); col.setRGB(k[0] * b, k[1] * b, k[2] * b); im.setColorAt(i, col);
  }
  im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false; im.visible = false; im.name = 'chips'; dbGroup().add(im);
  (st.debris = st.debris || []).push({ chips: C, im, at: -1, g: im, t: Math.max(...C.map(q => q.t1 + q.t2)) });
}
function dbChipMat() { if (!DB.chipMat) DB.chipMat = registerXray(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.55, envMapIntensity: 0.6, side: DoubleSide }), 0.85); return DB.chipMat; }
/** show (or hide) the debris of a stage at replay time T */
function dbPose(st, on, T, sound) {
  const t = T - st.T;
  for (const b of st.debris) {
    if (b.baked) continue; if (b.g.visible !== on) b.g.visible = on; if (!on) { b.at = -1; continue; }
    if (b.chips) {
      const tt = Math.min(t, b.t + 0.01); if (b.at === tt) continue; b.at = tt;
      b.chips.forEach((c, i) => {
        if (tt < c.t1) { _dbP.copy(c.p0).addScaledVector(c.v, tt); _dbP.y -= 4.905 * tt * tt; _dbQ.setFromAxisAngle(c.ax, c.w * tt); }
        else if (tt < c.t1 + c.t2) { const u = tt - c.t1; _dbP.copy(c.p1).addScaledVector(c.v1, u); _dbP.y -= 4.905 * u * u; _dbQ.setFromAxisAngle(c.ax, c.w * c.t1).slerp(c.q, u / c.t2); }
        else { _dbP.copy(c.p2); _dbQ.copy(c.q); }
        b.im.setMatrixAt(i, _dbM.compose(_dbP, _dbQ, c.sc));
      });
      b.im.instanceMatrix.needsUpdate = true; continue;
    }
    const S = b.S, f = clamp(t * DB_FPS, 0, S.n - 1), i = Math.min(S.n - 1, Math.floor(f)), j = Math.min(S.n - 1, i + 1), u = f - i; if (b.at === f) continue;
    if (sound && S.tc > 0 && b.at >= 0 && b.at < S.tc * DB_FPS && f >= S.tc * DB_FPS && f - b.at < 8 && SFX.ok() && performance.now() - (DB.snd || 0) > 60) { DB.snd = performance.now(); SFX.clank(S.size); }      // it hits the floor
    b.at = f;
    const K = S.key, o = i * 7, q = j * 7; b.g.position.set(K[o] + (K[q] - K[o]) * u, K[o + 1] + (K[q + 1] - K[o + 1]) * u, K[o + 2] + (K[q + 2] - K[o + 2]) * u);
    _dbQ.set(K[o + 3], K[o + 4], K[o + 5], K[o + 6]); _dbQ2.set(K[q + 3], K[q + 4], K[q + 5], K[q + 6]); b.g.quaternion.copy(_dbQ.slerp(_dbQ2, u)).multiply(b.qi);
  }
}
function dbFree(st) {
  for (const b of st.debris) { if (b.g.parent) b.g.parent.remove(b.g); if (b.chips) b.im.dispose(); else { b.g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); DB.bodies--; } }
  st.debris = null; if (st.rep) st.rep._dbN = 0;
}
/** long sessions: the oldest wreckage is swept up */
function dbTrim(keep) {
  if (DB.bodies <= DB.maxBodies) return; const L = []; for (const a of BR.touched) for (const s of a.stages) if (s.debris && s.rep !== keep) L.push(s); L.sort((p, q) => p.seq - q.seq);
  for (const s of L) { if (DB.bodies <= DB.maxBodies) break; if (s.debris.some(b => b.baked)) brBakeClear(); dbFree(s); }
}

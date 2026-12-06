'use strict';
/* ============================================================================
   42_interior.js : T-90M crew, carousel autoloader, ammo racks, fuel, transverse V-92S2F engine,
   side gearboxes, cooling pack, 125 mm breech...  Every module has (a) a visual group (shown in X-ray)
   and (b) hit volumes used by the ballistics code (boxes / capsules / spheres / cylinders).
   Visuals are built from the module data in 40e_modules.js; fixed interior structure (floors, seats,
   sights, levers, frames) in buildInteriorStructure().                       [OWNER: interior builder]
   ============================================================================ */

/* ---------------------------- hit volumes ------------------------------------ */
function raySphereIv(o, d, c, r) {
  const oc = o.clone().sub(c), b = oc.dot(d), cc = oc.dot(oc) - r * r, hh = b * b - cc;
  if (hh < 0) return null; const s = Math.sqrt(hh); return [-b - s, -b + s];
}
function rayCylIv(o, d, a, b2, r) {
  const ba = b2.clone().sub(a), oa = o.clone().sub(a);
  const baba = ba.dot(ba), bad = ba.dot(d), baoa = ba.dot(oa);
  const k2 = baba - bad * bad, k1 = baba * oa.dot(d) - baoa * bad, k0 = baba * oa.dot(oa) - baoa * baoa - r * r * baba;
  if (Math.abs(k2) < 1e-9) return null;
  const hh = k1 * k1 - k2 * k0; if (hh < 0) return null; const s = Math.sqrt(hh);
  let t0 = (-k1 - s) / k2, t1 = (-k1 + s) / k2;
  const y0 = baoa + t0 * bad, y1 = baoa + t1 * bad;
  const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
  if (hi < 0 || lo > baba) return null;
  let tA = t0, tB = t1;
  if (Math.abs(bad) > 1e-9) { const ta = (0 - baoa) / bad, tb = (baba - baoa) / bad; const sl0 = Math.min(ta, tb), sl1 = Math.max(ta, tb); tA = Math.max(t0, sl0); tB = Math.min(t1, sl1); }
  else if (baoa < 0 || baoa > baba) return null;
  return tA <= tB ? [tA, tB] : null;
}
class Vol {
  constructor(shape, frame) { this.s = shape; this.frame = frame; this.a = new Vector3(); this.b = new Vector3(); this.inv = new Matrix4(); this.m = new Matrix4(); this.c = new Vector3(); }
  update(M) {
    const s = this.s;
    if (s.t === 'box') { this.m.copy(M); this.inv.copy(M).invert(); this.c.set(...s.c).applyMatrix4(M); }
    else if (s.t === 'cap' || s.t === 'cyl') { this.a.set(...s.a).applyMatrix4(M); this.b.set(...s.b).applyMatrix4(M); this.c.copy(this.a).add(this.b).multiplyScalar(0.5); }
    else { this.c.set(...s.c).applyMatrix4(M); }
  }
  ray(o, d) {
    const s = this.s;
    if (s.t === 'sph') return raySphereIv(o, d, this.c, s.r);
    if (s.t === 'cyl') return rayCylIv(o, d, this.a, this.b, s.r);
    if (s.t === 'cap') {
      const a = rayCylIv(o, d, this.a, this.b, s.r), p = raySphereIv(o, d, this.a, s.r), q = raySphereIv(o, d, this.b, s.r);
      let t0 = Infinity, t1 = -Infinity;
      for (const r of [a, p, q]) if (r) { t0 = Math.min(t0, r[0]); t1 = Math.max(t1, r[1]); }
      return t0 <= t1 ? [t0, t1] : null;
    }
    const ol = o.clone().applyMatrix4(this.inv), dl = d.clone().transformDirection(this.inv);
    let t0 = -Infinity, t1 = Infinity;
    for (let i = 0; i < 3; i++) {
      const c = s.c[i], hh = s.h[i], oi = ol.getComponent(i), di = dl.getComponent(i);
      if (Math.abs(di) < 1e-9) { if (oi < c - hh || oi > c + hh) return null; continue; }
      let ta = (c - hh - oi) / di, tb = (c + hh - oi) / di; if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return null;
    }
    return [t0, t1];
  }
}

/* ------------------------------ visual helpers ------------------------------- */
const Y_AXIS = new Vector3(0, 1, 0);
function limbMatrix(a, b) {
  const mid = a.clone().add(b).multiplyScalar(0.5), dir = b.clone().sub(a), len = dir.length();
  const q = new Quaternion().setFromUnitVectors(Y_AXIS, dir.normalize());
  return { m: new Matrix4().compose(mid, q, new Vector3(1, 1, 1)), len };
}
function addLimb(batch, key, a, b, r) {
  const { m, len } = limbMatrix(a, b);
  batch.add(key, new CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 4, 10), m);
}
let _modMatId = 0;
function modMat(color, opts) {
  const m = makeModuleMaterial(Object.assign({ color }, opts || {}));
  const key = 'mod' + (_modMatId++); MAT[key] = m; m.userData.key = key; return m;
}
/** cylinder (radius r, segments seg) from point a to point b (arrays or Vector3) */
function ivCyl(b, key, a, c, r, seg = 12, r2) {
  const A = a.isVector3 ? a : new Vector3(...a), B = c.isVector3 ? c : new Vector3(...c);
  const { m, len } = limbMatrix(A, B);
  b.add(key, new CylinderGeometry(r2 === undefined ? r : r2, r, len, seg), m);
}
/** box w x h x d at (x,y,z) with Euler (rx,ry,rz) in YXZ order */
function ivBox(b, key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { b.add(key, new BoxGeometry(w, h, d), M4(x, y, z, rx, ry, rz)); }
/** torus (handwheel) of radius R around axis 'x' | 'y' | 'z' */
function ivWheel(b, key, R, tube, x, y, z, axis = 'y', spokes = 3) {
  const rot = axis === 'x' ? [0, PI / 2, 0] : axis === 'z' ? [0, 0, 0] : [PI / 2, 0, 0];
  b.add(key, new TorusGeometry(R, tube, 6, 20), M4(x, y, z, ...rot));
  for (let i = 0; i < spokes; i++) {
    const a = i / spokes * TAU, g = new BoxGeometry(R * 2 - tube, tube * 0.8, tube * 0.8); g.rotateZ(a);
    b.add(key, g, M4(x, y, z, ...rot));
  }
  b.add(key, new SphereGeometry(tube * 1.6, 8, 6), M4(x, y, z));
}

/* -------------------------------- crew ------------------------------------- */
const CREW_HANDS = {
  driver: [[-0.20, 0.92, 1.58], [0.20, 0.92, 1.58]],                 // on the two steering tillers
  gunner: [[0.40, 0.10, -0.13], [0.64, 0.10, -0.15]],                 // on the gunner's control handles (pulpit)
  commander: [[-0.58, 0.30, -0.44], [-0.82, 0.30, -0.46]]            // on the PNK-6 handles
};
function buildCrewVisual(def, parent) {
  const bodyM = modMat(0x1f2a1f, { roughness: 0.85, metalness: 0.0, normalMap: nTex(Tex.weaveN, 4) });     // tanker coverall
  const skinM = modMat(0xc59a78, { roughness: 0.6, metalness: 0.0 });
  const gearM = modMat(0x101112, { roughness: 0.55, metalness: 0.1 });
  const capM = modMat(0x141a14, { roughness: 0.8, metalness: 0.0 });
  const b = new Batch();
  const [hip, chest, head, knee, ankle] = def.pose.map(p => new Vector3(...p));
  const up = chest.clone().sub(hip).normalize();
  const K = (m) => m.userData.key;
  addLimb(b, K(bodyM), hip.clone().addScaledVector(up, -0.02), chest.clone().addScaledVector(up, 0.06), 0.15);
  b.add(K(bodyM), new BoxGeometry(0.42, 0.13, 0.2), new Matrix4().compose(chest.clone().addScaledVector(up, 0.07), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up), new Vector3(1, 1, 1)));
  b.add(K(gearM), new CylinderGeometry(0.155, 0.155, 0.06, 14), new Matrix4().compose(hip.clone().lerp(chest, 0.22), new Quaternion().setFromUnitVectors(Y_AXIS, up), new Vector3(1, 1, 1)));
  addLimb(b, K(skinM), chest.clone().addScaledVector(up, 0.1), head.clone().add(new Vector3(0, -0.1, 0)), 0.05);
  b.add(K(skinM), new SphereGeometry(0.105, 18, 14), new Matrix4().compose(head, new Quaternion(), new Vector3(0.92, 1.0, 1.0)));
  // tank helmet (padded, with headset)
  b.add(K(capM), new SphereGeometry(0.125, 18, 12, 0, TAU, 0, PI * 0.62), new Matrix4().compose(head.clone().add(new Vector3(0, 0.015, -0.012)), new Quaternion(), new Vector3(0.98, 1.0, 1.06)));
  for (let i = 0; i < 3; i++) b.add(K(capM), new BoxGeometry(0.03, 0.02, 0.22), new Matrix4().compose(head.clone().add(new Vector3((i - 1) * 0.05, 0.115 - Math.abs(i - 1) * 0.012, -0.01)), new Quaternion(), new Vector3(1, 1, 1)));  // padded ribs
  b.add(K(gearM), new BoxGeometry(0.2, 0.035, 0.05), new Matrix4().compose(head.clone().add(new Vector3(0, 0.04, 0.1)), new Quaternion(), new Vector3(1, 1, 1)));
  for (const sx of [-1, 1]) b.add(K(gearM), new CylinderGeometry(0.05, 0.05, 0.045, 12), new Matrix4().compose(head.clone().add(new Vector3(sx * 0.11, 0, 0)), new Quaternion().setFromEuler(new Euler(0, 0, PI / 2)), new Vector3(1, 1, 1)));
  b.add(K(gearM), new BoxGeometry(0.02, 0.02, 0.08), new Matrix4().compose(head.clone().add(new Vector3(0.10, -0.05, 0.07)), new Quaternion(), new Vector3(1, 1, 1)));   // throat mic
  const lat = new Vector3(0.09, 0, 0);
  for (const sx of [-1, 1]) {
    const o = lat.clone().multiplyScalar(sx);
    addLimb(b, K(bodyM), hip.clone().add(o), knee.clone().add(o), 0.085);
    addLimb(b, K(bodyM), knee.clone().add(o), ankle.clone().add(o), 0.065);
    b.add(K(gearM), new BoxGeometry(0.1, 0.07, 0.26), new Matrix4().compose(ankle.clone().add(o).add(new Vector3(0, -0.04, 0.07)), new Quaternion(), new Vector3(1, 1, 1)));
  }
  (CREW_HANDS[def.id] || []).forEach(hnd => {
    const hp = new Vector3(...hnd), sx = hp.x >= chest.x ? 1 : -1;
    const shoulder = chest.clone().add(new Vector3(sx * 0.2, 0.05, 0));
    const elbow = shoulder.clone().lerp(hp, 0.5).add(new Vector3(sx * 0.07, -0.10, -0.03));
    addLimb(b, K(bodyM), shoulder, elbow, 0.058); addLimb(b, K(bodyM), elbow, hp, 0.05);
    b.add(K(gearM), new SphereGeometry(0.048, 10, 8), new Matrix4().makeTranslation(hp.x, hp.y, hp.z));    // gloves
  });
  b.build(parent, { name: 'crew_' + def.id, cast: false });
  return [bodyM, skinM, gearM, capM];
}

/* ------------------------------ ammunition ----------------------------------- */
/** one separate-loading 125 mm round drawn as a complete unit along local +Z (centred): stub case + charge, projectile, nose */
function roundGeometries(L, rad) {
  const caseL = L * 0.50, projL = L * 0.50;
  const cs = new CylinderGeometry(rad, rad * 0.92, caseL, 12); cs.rotateX(PI / 2); cs.translate(0, 0, -L / 2 + caseL / 2);
  const rim = new CylinderGeometry(rad * 1.06, rad * 1.06, 0.014, 12); rim.rotateX(PI / 2); rim.translate(0, 0, -L / 2 + 0.007);
  const body = new CylinderGeometry(rad * 0.9, rad * 0.9, projL * 0.62, 12); body.rotateX(PI / 2); body.translate(0, 0, -L / 2 + caseL + projL * 0.31);
  const nose = new ConeGeometry(rad * 0.9, projL * 0.38, 12); nose.rotateX(PI / 2); nose.translate(0, 0, -L / 2 + caseL + projL * 0.81);
  const band = new CylinderGeometry(rad * 0.96, rad * 0.96, 0.02, 12); band.rotateX(PI / 2); band.translate(0, 0, -L / 2 + caseL + 0.03);
  return { caseG: mergeKey([cs, rim]), shellG: mergeKey([body, nose]), bandG: band };
}
/** the round meshes of each rack (id -> meshes), hidden while the rack is empty (setAmmoLoad / ammoVisual) */
const AMMO_VIS = {};
/** ammunition load 'full' | 'half' | 'empty' (AMMO_LOADS, 40e_modules.js): sets the rounds of every rack (read by the simulation) and shows / hides them */
function setAmmoLoad(load) {
  APP.ammoLoad = AMMO_LOADS[load] ? load : 'full';
  for (const m of TANK.modules) if (m.type === 'ammo') m.rounds = ammoRoundsFor(APP.ammoLoad, m.def);
  ammoVisual();
}
/** rounds visible per rack: `rounds` {id: n} of a replayed shot, or the current load */
function ammoVisual(rounds) {
  for (const m of TANK.modules) if (m.type === 'ammo') { const n = rounds && rounds[m.id] !== undefined ? rounds[m.id] : m.rounds; for (const ms of AMMO_VIS[m.id] || []) ms.visible = n > 0; }
}
/** rack: rounds lie along the longest box axis, stacked from the bottom up (partially filled racks look like real stowage) */
function buildAmmoVisual(def, parent) {
  const frameM = modMat(0x4d5239, { roughness: 0.6, metalness: 0.5 });
  const caseM = modMat(0xc8a24a, { roughness: 0.35, metalness: 1.0 });
  const shellM = modMat(0x5f6468, { roughness: 0.45, metalness: 0.8 });
  const tipM = modMat(0xb2321c, { roughness: 0.5, metalness: 0.2 });
  const bc = new Batch(), fb = new Batch(), total = def.shapes.length, K = (m) => m.userData.key;
  def.shapes.forEach((sh) => {
    const c = new Vector3(...sh.c), h2 = new Vector3(...sh.h);
    const dims = [h2.x, h2.y, h2.z]; let ax = 0; for (let i = 1; i < 3; i++) if (dims[i] > dims[ax]) ax = i;
    const lat = [0, 1, 2].filter(i => i !== ax && i !== 1)[0];          // horizontal cross axis; vertical = 1 (unless rounds stand upright)
    const ver = ax === 1 ? [0, 2].filter(i => i !== lat)[0] : 1;
    const rad = 0.058, pitch = 2 * rad + 0.012;
    const L = Math.min(0.74, 2 * dims[ax] - 0.04);
    const nL = Math.max(1, Math.floor(2 * dims[lat] / pitch)), nV = Math.max(1, Math.floor(2 * dims[ver] / pitch));
    const want = Math.min(nL * nV, Math.ceil(def.rounds / total));
    const { caseG, shellG, bandG } = roundGeometries(L, rad);
    const q = new Quaternion();
    if (ax === 0) q.setFromEuler(new Euler(0, PI / 2, 0)); else if (ax === 1) q.setFromEuler(new Euler(-PI / 2, 0, 0));
    let placed = 0;
    for (let iv = 0; iv < nV && placed < want; iv++) {
      const inRow = Math.min(nL, want - placed);
      for (let il = 0; il < inRow; il++, placed++) {
        const arr = [c.x, c.y, c.z];
        arr[lat] = c.getComponent(lat) + (il - (inRow - 1) / 2) * pitch;
        arr[ver] = c.getComponent(ver) - dims[ver] + rad + 0.012 + iv * pitch;
        const flip = (il + iv) % 2 && ax !== 1 ? new Quaternion().setFromEuler(new Euler(0, PI, 0)).premultiply(q) : q;   // alternate base/nose ends
        const m = new Matrix4().compose(new Vector3(arr[0], arr[1], arr[2]), flip, new Vector3(1, 1, 1));
        bc.add(K(caseM), caseG, m); bc.add(K(shellM), shellG, m); bc.add(K(tipM), bandG, m);
      }
    }
    // rack frame: floor tray, corner posts, top/bottom rails, retaining straps
    const x0 = c.x - h2.x, x1 = c.x + h2.x, y0 = c.y - h2.y, y1 = c.y + h2.y, z0 = c.z - h2.z, z1 = c.z + h2.z, t = 0.014, F = K(frameM);
    fb.add(F, new BoxGeometry(2 * h2.x, t, 2 * h2.z), new Matrix4().makeTranslation(c.x, y0 + t / 2, c.z));
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) fb.add(F, new BoxGeometry(t, 2 * h2.y, t), new Matrix4().makeTranslation(x, c.y, z));
    for (const y of [y0, y1]) { fb.add(F, new BoxGeometry(2 * h2.x, t, t), new Matrix4().makeTranslation(c.x, y, z0)); fb.add(F, new BoxGeometry(2 * h2.x, t, t), new Matrix4().makeTranslation(c.x, y, z1)); fb.add(F, new BoxGeometry(t, t, 2 * h2.z), new Matrix4().makeTranslation(x0, y, c.z)); fb.add(F, new BoxGeometry(t, t, 2 * h2.z), new Matrix4().makeTranslation(x1, y, c.z)); }
    for (const k of [-0.55, 0.55]) {          // two straps across the rounds
      const p = [c.x, c.y, c.z]; p[ax] += k * dims[ax];
      const s = [0, 0, 0]; s[ax] = 0.03; s[lat] = 2 * dims[lat]; s[ver] = 0.006;
      p[ver] = c.getComponent(ver) - dims[ver] + Math.min(nV, Math.ceil(want / nL)) * pitch + 0.018;
      fb.add(F, new BoxGeometry(s[0] || 0.006, s[1] || 0.006, s[2] || 0.006), new Matrix4().makeTranslation(p[0], p[1], p[2]));
    }
  });
  AMMO_VIS[def.id] = bc.build(parent, { name: 'rounds_' + def.id, cast: false }); fb.build(parent, { name: 'rack_' + def.id, cast: false });
  return [frameM, caseM, shellM, tipM];
}
/* 22-cassette carousel autoloader on the hull floor: projectiles in the lower tier (noses inward), propellant charges in the upper tier */
function buildCarouselVisual(def, parent) {
  const frameM = modMat(0x4a5136, { roughness: 0.55, metalness: 0.6 });
  const shellM = modMat(0x70757a, { roughness: 0.4, metalness: 0.85 });
  const bandM = modMat(0xc7922c, { roughness: 0.4, metalness: 0.9 });
  const chargeM = modMat(0xa07a3a, { roughness: 0.55, metalness: 0.5 });
  const sh = def.shapes[0], y0 = sh.a[1], y1 = sh.b[1], cx = sh.a[0], cz = sh.a[2], R = sh.r, N = def.rounds;
  const b = new Batch(), br = new Batch(), K = (m) => m.userData.key, F = K(frameM);      // b: carousel mechanism, br: the projectiles and charges (hidden when empty)
  const yP = y0 + 0.085, yC = y0 + 0.245;                                 // tier centre heights
  b.add(F, new CylinderGeometry(R, R, 0.012, 44), M4(cx, y0 + 0.006, cz));                 // rotating base plate
  b.add(F, new CylinderGeometry(0.17, 0.19, y1 - y0, 20), M4(cx, (y0 + y1) / 2, cz));      // central column (drive + slip ring)
  b.add(F, new CylinderGeometry(0.22, 0.22, 0.03, 20), M4(cx, y1 - 0.015, cz));
  for (const [y, r] of [[y0 + 0.02, R - 0.01], [yP + 0.075, R - 0.02], [y1 - 0.025, R - 0.02]]) b.add(F, new TorusGeometry(r, 0.016, 6, 60), M4(cx, y, cz, PI / 2));
  b.add(F, new BoxGeometry(0.22, 0.14, 0.18), M4(cx + 0.30, y0 + 0.07, cz + 0.08));          // carousel drive motor
  const r0 = 0.20, r1 = R - 0.03, rm = (r0 + r1) / 2, len = r1 - r0;
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU, ca = Math.cos(a), sa = Math.sin(a);
    const q = new Quaternion().setFromEuler(new Euler(0, -a + PI / 2, 0));     // local +Z -> radial outward direction
    const P = (r, y) => new Vector3(cx + ca * r, y, cz + sa * r);
    // projectile: base at the rim, nose pointing to the centre
    const body = new CylinderGeometry(0.054, 0.054, len * 0.70, 10); body.rotateX(PI / 2); body.translate(0, 0, len * 0.15);
    const nose = new ConeGeometry(0.054, len * 0.30, 10); nose.rotateX(-PI / 2); nose.translate(0, 0, -len * 0.35);
    const band = new CylinderGeometry(0.058, 0.058, 0.026, 10); band.rotateX(PI / 2); band.translate(0, 0, len * 0.30);
    const mP = new Matrix4().compose(P(rm, yP), q, new Vector3(1, 1, 1));
    br.add(K(shellM), body, mP); br.add(K(shellM), nose, mP); br.add(K(bandM), band, mP);
    // charge (combustible case with steel stub base at the rim end)
    const ch = new CylinderGeometry(0.068, 0.068, len * 0.84, 10); ch.rotateX(PI / 2); ch.translate(0, 0, -len * 0.06);
    const stub = new CylinderGeometry(0.074, 0.074, 0.05, 10); stub.rotateX(PI / 2); stub.translate(0, 0, len * 0.42);
    const mC = new Matrix4().compose(P(rm, yC), q, new Vector3(1, 1, 1));
    br.add(K(chargeM), ch, mC); br.add(K(bandM), stub, mC);
    // cassette walls between the rounds
    const a2 = a + PI / N, q2 = new Quaternion().setFromEuler(new Euler(0, -a2 + PI / 2, 0));
    b.add(F, new BoxGeometry(0.012, y1 - y0 - 0.06, len), new Matrix4().compose(new Vector3(cx + Math.cos(a2) * rm, (y0 + y1) / 2, cz + Math.sin(a2) * rm), q2, new Vector3(1, 1, 1)));
  }
  b.build(parent, { name: 'carousel', cast: false }); AMMO_VIS[def.id] = br.build(parent, { name: 'carousel_rounds', cast: false });
  return [frameM, shellM, bandM, chargeM];
}

/* --------------------------------- fuel -------------------------------------- */
function buildFuelVisual(def, parent) {
  const sh = def.shapes[0];
  const tankM = modMat(sh.t === 'box' ? 0x6e2f20 : 0x3d4a2f, { roughness: 0.55, metalness: 0.6 });
  const liqM = modMat(0xc98a1c, { roughness: 0.2, metalness: 0.0, transparent: true, opacity: 0.55, emissive: 0x3a2200, emissiveIntensity: 0.5 });
  const capM = modMat(0x2a2c2e, { roughness: 0.5, metalness: 0.8 });
  const b = new Batch(), T = tankM.userData.key, C = capM.userData.key;
  if (sh.t === 'cap' || sh.t === 'cyl') {
    const a = new Vector3(...sh.a), bb = new Vector3(...sh.b), { m, len } = limbMatrix(a, bb), ax = bb.clone().sub(a).normalize();
    const qa = new Quaternion().setFromUnitVectors(Y_AXIS, ax);
    if (sh.t === 'cap') {
      b.add(T, new CylinderGeometry(sh.r, sh.r, len, 22), m);
      for (const e of [a, bb]) b.add(T, new SphereGeometry(sh.r, 16, 8), new Matrix4().compose(e, qa, new Vector3(1, 0.4, 1)));
    } else {                                                   // drum: open shell (the hull draws the real drum outside) + 2 rolling beads + lids
      const r = sh.r - 0.008;
      b.add(T, new CylinderGeometry(r, r, len - 0.02, 22, 1, true), m);
      for (const k of [-0.2, 0.2]) b.add(T, new TorusGeometry(r, 0.012, 5, 22), new Matrix4().compose(a.clone().lerp(bb, 0.5 + k), new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), ax), new Vector3(1, 1, 1)));
      for (const e of [0.01, 0.99]) b.add(T, new CylinderGeometry(r, r, 0.006, 22), new Matrix4().compose(a.clone().lerp(bb, e), qa, new Vector3(1, 1, 1)));
    }
    const top = a.clone().lerp(bb, 0.75); top.y += sh.r * (Math.abs(ax.y) < 0.5 ? 1 : 0) + 0.012;
    b.add(C, new CylinderGeometry(0.035, 0.035, 0.03, 12), new Matrix4().makeTranslation(top.x, top.y, top.z));
    b.build(parent, { name: 'fuel_' + def.id, cast: false });
    // liquid: lower 70 % of the cross-section (a slightly flattened, shortened cylinder)
    const liq = new Mesh(new CylinderGeometry(sh.r - 0.025, sh.r - 0.025, len - 0.05, 18), liqM);
    liq.position.copy(a.clone().add(bb).multiplyScalar(0.5)); liq.quaternion.copy(qa); parent.add(liq);
    return [tankM, liqM, capM];
  }
  const c = new Vector3(...sh.c), h2 = new Vector3(...sh.h);
  b.add(T, new BoxGeometry(2 * h2.x, 2 * h2.y, 2 * h2.z), new Matrix4().makeTranslation(c.x, c.y, c.z));
  const long = h2.x > h2.z ? 0 : 2;
  for (const k of [-0.55, 0, 0.55]) {                          // stiffening ribs around the welded tank
    if (long === 2) b.add(T, new BoxGeometry(2 * h2.x + 0.02, 0.025, 0.035), new Matrix4().makeTranslation(c.x, c.y + h2.y * 0.3, c.z + k * h2.z));
    else b.add(T, new BoxGeometry(0.035, 0.025, 2 * h2.z + 0.02), new Matrix4().makeTranslation(c.x + k * h2.x, c.y + h2.y * 0.3, c.z));
  }
  b.add(C, new CylinderGeometry(0.05, 0.05, 0.04, 14), new Matrix4().makeTranslation(c.x, c.y + h2.y + 0.02, c.z));
  ivCyl(b, C, [c.x + 0.3 * h2.x, c.y + h2.y, c.z], [c.x + 0.3 * h2.x, c.y + h2.y + 0.05, c.z - h2.z * 0.6], 0.012, 8);   // fuel line
  b.build(parent, { name: 'fuel_' + def.id, cast: false });
  const liq = new Mesh(new BoxGeometry(2 * h2.x - 0.04, 2 * h2.y * 0.78, 2 * h2.z - 0.04), liqM); liq.position.set(c.x, c.y - h2.y * 0.2, c.z); parent.add(liq);
  return [tankM, liqM, capM];
}

/* ------------------------------- engine & drive ------------------------------ */
/** V-92S2F 12-cylinder 60-degree V diesel, crankshaft along X (transverse), turbocharger + flywheel/gearbox drive at the LEFT end (+x) */
function buildEngineVisual(def, parent) {
  const blockM = modMat(0x4f565b, { roughness: 0.5, metalness: 0.8 });
  const coverM = modMat(0x3a4a3a, { roughness: 0.45, metalness: 0.6 });
  const exM = modMat(0x6a3a22, { roughness: 0.65, metalness: 0.8 });
  const accM = modMat(0xb9b9b4, { roughness: 0.3, metalness: 0.95 });
  const sh = def.shapes[0], c = new Vector3(...sh.c), H = sh.h;
  const b = new Batch(), K = (m) => m.userData.key;
  const T3 = (x, y, z, rx = 0, ry = 0, rz = 0) => M4(c.x + x, c.y + y, c.z + z, rx, ry, rz);
  const yB = -H[1];                                                       // bottom of the sump
  const L = 2 * H[0] - 0.06;                                              // block length along the crank
  b.add(K(blockM), new BoxGeometry(L, 0.14, 0.50), T3(0, yB + 0.07, 0));              // oil sump
  b.add(K(blockM), new BoxGeometry(L, 0.22, 0.62), T3(0, yB + 0.25, 0));              // crankcase
  const tilt = 30 * DEG;
  for (const sg of [1, -1]) {                                             // sg +1 = front bank (+z), -1 = rear bank
    const ry = yB + 0.50, rz = sg * 0.17;
    b.add(K(blockM), new BoxGeometry(L - 0.04, 0.34, 0.27), T3(0, ry, rz, sg * tilt));                          // cylinder bank
    const hy = ry + Math.cos(tilt) * 0.21, hz = rz + sg * Math.sin(tilt) * 0.21;
    b.add(K(coverM), new BoxGeometry(L - 0.10, 0.08, 0.25), T3(0, hy, hz, sg * tilt));                          // cylinder-head cover
    for (let i = 0; i < 6; i++) {
      const x = -L / 2 + 0.12 + i * (L - 0.24) / 5;
      b.add(K(accM), new CylinderGeometry(0.03, 0.03, 0.06, 8), T3(x, hy + 0.05 * Math.cos(tilt), hz + sg * 0.05 * Math.sin(tilt), sg * tilt));   // injector caps
      const ox = rz + sg * 0.18, oy = ry + 0.02;
      ivCyl(b, K(exM), [c.x + x, c.y + oy, c.z + ox - sg * 0.05], [c.x + x, c.y + oy - 0.04, c.z + ox + sg * 0.04], 0.03, 8);   // exhaust stubs
    }
    ivCyl(b, K(exM), [c.x - L / 2 + 0.05, c.y + ry - 0.02, c.z + rz + sg * 0.25], [c.x + L / 2 + 0.06, c.y + ry - 0.02, c.z + rz + sg * 0.25], 0.05, 10);   // exhaust manifold
  }
  ivCyl(b, K(accM), [c.x - L / 2 + 0.1, c.y + yB + 0.62, c.z], [c.x + L / 2 - 0.2, c.y + yB + 0.62, c.z], 0.07, 10);          // fuel-injection pump / camshaft drive in the V
  for (let i = 0; i < 2; i++) ivCyl(b, K(accM), [c.x - 0.3 + i * 0.4, c.y + yB + 0.62, c.z], [c.x - 0.3 + i * 0.4, c.y + yB + 0.78, c.z], 0.05, 10);      // fuel filters
  // turbocharger at the left end above the flywheel, intake ducts
  b.add(K(exM), new CylinderGeometry(0.11, 0.11, 0.16, 14), T3(H[0] - 0.08, H[1] - 0.12, -0.20, PI / 2));
  b.add(K(accM), new CylinderGeometry(0.09, 0.09, 0.12, 14), T3(H[0] - 0.08, H[1] - 0.12, -0.06, PI / 2));
  ivCyl(b, K(accM), [c.x + H[0] - 0.08, c.y + H[1] - 0.12, c.z + 0.02], [c.x - 0.2, c.y + H[1] - 0.06, c.z + 0.02], 0.055, 10);
  // flywheel / gearbox-drive housing (left end, = 2nd hit shape) and the drive casing ("guitar") down-back to the left side gearbox
  const f = def.shapes[1];
  ivCyl(b, K(blockM), f.a, f.b, f.r, 20);
  b.add(K(blockM), new BoxGeometry(0.16, 0.36, 0.62), M4(f.b[0] - 0.08, f.a[1] - 0.06, f.a[2] - 0.40, 0.08));
  // starter, generator and engine mounts
  ivCyl(b, K(accM), [c.x - H[0] + 0.02, c.y + yB + 0.22, c.z + 0.30], [c.x - H[0] + 0.30, c.y + yB + 0.22, c.z + 0.30], 0.07, 12);
  ivCyl(b, K(accM), [c.x - H[0] + 0.02, c.y + yB + 0.30, c.z - 0.33], [c.x - H[0] + 0.34, c.y + yB + 0.30, c.z - 0.33], 0.08, 12);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(K(blockM), new BoxGeometry(0.10, 0.08, 0.10), T3(sx * (H[0] - 0.15), yB + 0.12, sz * 0.36));
  b.build(parent, { name: 'engine', cast: false });
  return [blockM, coverM, exM, accM];
}
/** cooling pack at the rear: two inclined radiator cores + oil cooler over a fan in a ring duct */
function buildRadiatorVisual(def, parent) {
  const m = modMat(0x6e7a82, { roughness: 0.5, metalness: 0.8 }), m2 = modMat(0x223a49, { roughness: 0.5, metalness: 0.5 }), fanM = modMat(0x2c3134, { roughness: 0.5, metalness: 0.7 });
  const sh = def.shapes[0], c = new Vector3(...sh.c), h2 = new Vector3(...sh.h);
  const b = new Batch(), A = m.userData.key, B = m2.userData.key, F = fanM.userData.key;
  for (const sx of [-1, 1]) {                                              // two cores side by side, inclined 12 deg rearwards
    const cx = c.x + sx * h2.x * 0.5;
    b.add(B, new BoxGeometry(h2.x - 0.04, 2 * h2.y - 0.04, 2 * h2.z - 0.04), M4(cx, c.y, c.z, -0.2));
    for (let i = 0; i < 9; i++) b.add(A, new BoxGeometry(h2.x - 0.02, 0.012, 2 * h2.z - 0.02), M4(cx, c.y - h2.y + 0.03 + i * (2 * h2.y - 0.06) / 8, c.z, -0.2));
    b.add(A, new BoxGeometry(0.03, 2 * h2.y, 2 * h2.z), M4(cx + sx * (h2.x * 0.5 - 0.02), c.y, c.z, -0.2));
  }
  b.add(B, new BoxGeometry(0.36, 0.08, 0.26), M4(c.x - 0.25, c.y + h2.y - 0.05, c.z + h2.z + 0.18));     // oil cooler (front of the pack)
  // fan in its ring duct under the cores, axis along z, belt/bevel drive from the gearbox
  const fy = c.y - h2.y - 0.17, fz = c.z + 0.12;
  b.add(F, new CylinderGeometry(0.24, 0.24, 0.16, 26, 1, true), M4(c.x, fy, fz, PI / 2));
  for (let i = 0; i < 8; i++) { const g = new BoxGeometry(0.04, 0.2, 0.012); g.translate(0, 0.11, 0); g.rotateY(0.5); g.rotateZ(i / 8 * TAU); b.add(A, g, M4(c.x, fy, fz)); }
  b.add(A, new CylinderGeometry(0.05, 0.05, 0.10, 12), M4(c.x, fy, fz, PI / 2));
  b.add(F, new BoxGeometry(0.06, 0.18, 0.06), M4(c.x, fy + 0.30, fz));                        // duct frame to the cores
  b.build(parent, { name: 'rad', cast: false });
  return [m, m2, fanM];
}
/** two planetary side gearboxes at the sprocket axis + final drives through the hull sides, cross shaft between them */
function buildTransVisual(def, parent) {
  const gearM = modMat(0x5b6165, { roughness: 0.5, metalness: 0.85 }), steerM = modMat(0x3e464a, { roughness: 0.5, metalness: 0.85 }), shaftM = modMat(0xa7a7a2, { roughness: 0.3, metalness: 1 });
  const b = new Batch(), K = (m) => m.userData.key;
  const [gL, gR, box] = def.shapes;
  for (const g of [gL, gR]) {
    const sg = Math.sign(g.b[0]), y = g.a[1], z = g.a[2];
    ivCyl(b, K(gearM), g.a, g.b, g.r, 22);                                                      // gearbox (BKP) drum
    for (const k of [0.15, 0.5, 0.85]) { const x = g.a[0] + (g.b[0] - g.a[0]) * k; ivCyl(b, K(steerM), [x - 0.015, y, z], [x + 0.015, y, z], g.r + 0.015, 22); }   // bolted joint flanges
    ivCyl(b, K(steerM), [g.b[0], y, z], [sg * 1.16, y, z], 0.17, 18);                             // final-drive housing through the hull side
    ivCyl(b, K(shaftM), [sg * 1.16, y, z], [sg * 1.26, y, z], 0.07, 12);                          // output flange to the sprocket hub
    b.add(K(steerM), new BoxGeometry(0.16, 0.12, 0.12), M4(g.a[0] + sg * 0.12, y + g.r + 0.05, z + 0.04));   // hydraulic control unit
  }
  b.add(K(gearM), new BoxGeometry(2 * box.h[0], 2 * box.h[1], 2 * box.h[2]), M4(...box.c));     // cross-drive housing
  ivCyl(b, K(shaftM), [gR.a[0], box.c[1] + 0.03, box.c[2]], [gL.a[0], box.c[1] + 0.03, box.c[2]], 0.045, 12);
  b.build(parent, { name: 'trans', cast: false });
  return [gearM, steerM, shaftM];
}
/** 125 mm 2A46M-5 rear end in the gun frame (origin = trunnion): breech ring + vertical sliding wedge, recoil cylinders,
    cradle, rear tube section inside the turret, breech guard */
function buildBreechVisual(def, parent) {
  const bM = modMat(0x5a6064, { roughness: 0.4, metalness: 0.9 }), brass = modMat(0xc09a48, { roughness: 0.35, metalness: 1 }), blk = modMat(0x222426, { roughness: 0.5, metalness: 0.8 });
  const b = new Batch(), K = (m) => m.userData.key;
  const s = def.shapes[0], [hx, hy, hz] = s.h, zc = s.c[2], zr = zc - hz;
  b.add(K(bM), new BoxGeometry(2 * hx, 2 * hy, 2 * hz), M4(0, 0, zc));                            // breech ring
  b.add(K(blk), new BoxGeometry(2 * hx + 0.012, 0.20, 0.10), M4(0, 0, zr + 0.11));                 // wedge block slot
  b.add(K(blk), new BoxGeometry(0.06, 0.08, 0.12), M4(hx + 0.03, 0.04, zc - 0.05));              // breech-opening cam / lever
  b.add(K(brass), new CylinderGeometry(0.075, 0.075, 0.012, 16), M4(0, 0, zr - 0.004, PI / 2));     // stub-case base in the chamber
  ivCyl(b, K(bM), [0, 0, zc + hz], [0, 0, 0.45], 0.105, 18, 0.10);                                 // tube from breech to mantlet
  b.add(K(bM), new BoxGeometry(0.30, 0.28, 0.46), M4(0, 0, -0.60));                                 // cradle rear (the front part sits inside the gun shield)
  for (const sx of [-1, 1]) ivCyl(b, K(bM), [sx * 0.10, 0.18, -0.86], [sx * 0.10, 0.18, -0.36], 0.045, 12);   // recoil brake + recuperator
  ivCyl(b, K(blk), [0, -0.18, -0.80], [0, -0.18, -0.36], 0.04, 10);                                   // elevation drive rod
  for (const sx of [-1, 1]) {                                                                       // breech guard (deflector) plates + rails
    b.add(K(blk), new BoxGeometry(0.012, 0.30, 0.56), M4(sx * 0.30, -0.08, zc - 0.10));
    ivCyl(b, K(blk), [sx * 0.30, 0.07, zc + 0.25], [sx * 0.30, 0.07, zr - 0.06], 0.012, 6);
  }
  ivCyl(b, K(blk), [-0.30, -0.23, zr - 0.06], [0.30, -0.23, zr - 0.06], 0.012, 6);
  b.build(parent, { name: 'breech', cast: false });
  return [bM, brass, blk];
}

/* ----------------------- non-module interior structure ------------------------ */
function buildInteriorStructure(hullInt, turInt) {
  const ivM = modMat(0x8c8a80, { roughness: 0.7, metalness: 0.2 });
  const darkM = modMat(0x303336, { roughness: 0.55, metalness: 0.8 });
  const leatherM = modMat(0x24201c, { roughness: 0.8, metalness: 0.0 });
  const redM = modMat(0x8a1a14, { roughness: 0.5, metalness: 0.3 });
  const glassM = modMat(0x3a6a78, { roughness: 0.1, metalness: 0.4, emissive: 0x0a2228, emissiveIntensity: 0.6 });
  MAT.structIv = ivM; MAT.structDark = darkM; MAT.structLeather = leatherM;
  const bh = new Batch(), bt = new Batch();
  const IV = ivM.userData.key, DK = darkM.userData.key, LE = leatherM.userData.key, RD = redM.userData.key, GL = glassM.userData.key;
  const rz = ivRZ;

  /* ===== hull (hull frame) ===== */
  // floor plate of the driver's and fighting compartments, engine-compartment floor frames
  bh.add(IV, new BoxGeometry(2.0, 0.012, 3.20), M4(0, 0.506, 0.60));
  for (const z of [-0.20, 0.55, 1.40]) bh.add(DK, new BoxGeometry(2.0, 0.03, 0.05), M4(0, 0.515, z));
  // --- driver's station (centre front) ---
  bh.add(LE, new BoxGeometry(0.42, 0.08, 0.40), M4(0, 0.58, 1.26));                               // seat cushion under the hip
  bh.add(LE, new BoxGeometry(0.42, 0.46, 0.07), M4(0, 0.84, 1.07, -0.30));                         // reclined backrest
  bh.add(DK, new BoxGeometry(0.05, 0.10, 0.40), M4(0, 0.52, 1.26));                                 // seat pedestal
  for (const sx of [-0.2, 0.2]) {                                                                   // steering tillers
    ivCyl(bh, DK, [sx, 0.52, 1.48], [sx, 0.90, 1.57], 0.018, 8);
    bh.add(LE, new SphereGeometry(0.035, 10, 8), M4(sx, 0.93, 1.585));
  }
  for (const [sx, y] of [[-0.14, 0.60], [0.0, 0.58], [0.14, 0.60]]) bh.add(DK, new BoxGeometry(0.07, 0.02, 0.13), M4(sx, y, 2.12, 0.55));  // pedals (brake / clutch / fuel)
  ivCyl(bh, DK, [-0.26, 0.52, 1.30], [-0.27, 0.82, 1.36], 0.012, 6); bh.add(LE, new SphereGeometry(0.03, 8, 6), M4(-0.27, 0.84, 1.36));   // gear selector
  bh.add(DK, new BoxGeometry(0.22, 0.18, 0.08), M4(0.30, 0.98, 1.66));                               // instrument panel (left of the driver)
  for (let i = 0; i < 4; i++) bh.add(GL, new CylinderGeometry(0.024, 0.024, 0.006, 10), M4(0.245 + (i % 2) * 0.11, 1.02 - Math.floor(i / 2) * 0.075, 1.617, PI / 2));
  bh.add(DK, new BoxGeometry(0.16, 0.12, 0.12), M4(-0.26, 1.18, 1.56));                              // light switch box
  for (const [x, ry] of [[-0.22, 0.35], [0, 0], [0.22, -0.35]]) {                                     // 3 driver periscopes ahead of the hatch
    bh.add(DK, new BoxGeometry(0.17, 0.12, 0.07), M4(x, 1.25, 1.58, -0.25, ry));
    bh.add(GL, new BoxGeometry(0.13, 0.06, 0.008), M4(x, 1.22, 1.545 + Math.abs(x) * 0.15, -0.25, ry));
  }
  bh.add(DK, new TorusGeometry(0.25, 0.02, 6, 28), M4(0, 1.30, 1.40, PI / 2));                         // hatch ring underside
  bh.add(DK, new BoxGeometry(0.05, 0.03, 0.28), M4(0, 1.29, 1.40));                                    // hatch handle
  // batteries and the front-right tank-rack fittings, fire-extinguisher bottles (OPVT/PPO) against the engine bulkhead
  for (const x of [-0.16, 0, 0.16]) { ivCyl(bh, RD, [x, 0.53, -1.10], [x, 0.95, -1.10], 0.068, 12); ivCyl(bh, DK, [x, 0.95, -1.10], [x, 1.02, -1.10], 0.022, 8); }
  bh.add(DK, new BoxGeometry(0.56, 0.03, 0.06), M4(0, 0.85, -1.06));                                    // bottle strap
  // ring race underside (fixed hull part) + carousel guide rail
  bh.add(DK, new TorusGeometry(0.93, 0.022, 6, 64), M4(0, 1.315, rz, PI / 2));
  // --- engine compartment ---
  for (const sx of [-0.56, 0.56]) bh.add(DK, new BoxGeometry(0.08, 0.06, 1.10), M4(sx, 0.52, -1.85));   // engine bearers
  for (const z of [-1.40, -2.30]) bh.add(DK, new BoxGeometry(1.20, 0.05, 0.06), M4(0, 0.52, z));
  bh.add(IV, new BoxGeometry(0.24, 0.34, 0.42), M4(-0.86, 1.02, -1.70));                               // air cleaner (right of the engine)
  ivCyl(bh, IV, [-0.86, 1.19, -1.70], [-0.86, 1.28, -1.70], 0.08, 12);
  ivCyl(bh, IV, [-0.74, 1.10, -1.70], [-0.30, 1.18, -1.98], 0.06, 10);                                  // intake duct to the turbo side
  ivCyl(bh, DK, [0.70, 0.96, -2.12], [0.92, 1.06, -2.10], 0.07, 10); ivCyl(bh, DK, [0.92, 1.06, -2.10], [1.03, 1.10, -2.10], 0.07, 10);   // exhaust to the left side outlet
  ivCyl(bh, IV, [0.60, 1.10, -1.30], [0.60, 1.10, -2.75], 0.018, 6); ivCyl(bh, IV, [-0.60, 1.12, -1.30], [-0.60, 1.12, -2.75], 0.018, 6);   // fuel / oil lines
  bh.add(DK, new BoxGeometry(1.90, 0.05, 0.05), M4(0, 1.30, -2.82));                                    // deck support beam above the gearboxes

  /* ===== turret (turret frame: y 0 = ring plane; rotating floor at y -0.47) ===== */
  const yF = -0.47;
  { const fl = new RingGeometry(0.56, 0.86, 40, 1); fl.rotateX(-PI / 2); bt.add(IV, fl, M4(0, yF + 0.006, 0)); }   // rotating turret floor (annular walkway over the carousel)
  { const fl = new RingGeometry(0.56, 0.86, 40, 1); fl.rotateX(PI / 2); bt.add(IV, fl, M4(0, yF - 0.006, 0)); }
  bt.add(DK, new TorusGeometry(0.56, 0.015, 6, 40), M4(0, yF, 0, PI / 2));
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; bt.add(DK, new BoxGeometry(0.03, 0.02, 0.56), new Matrix4().compose(new Vector3(Math.cos(a) * 0.28, yF, Math.sin(a) * 0.28), new Quaternion().setFromEuler(new Euler(0, -a + PI / 2, 0)), new Vector3(1, 1, 1))); }   // radial floor bars over the opening
  bt.add(DK, new TorusGeometry(0.86, 0.02, 6, 56), M4(0, yF, 0, PI / 2));
  for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU; ivCyl(bt, DK, [Math.cos(a) * 0.86, yF, Math.sin(a) * 0.86], [Math.cos(a) * 0.88, -0.07, Math.sin(a) * 0.88], 0.016, 6); }   // floor hangers
  bt.add(DK, new TorusGeometry(0.90, 0.03, 6, 64), M4(0, -0.03, 0, PI / 2));                             // turret ring race (rotating part)
  // seats: cushions under the hips, backrests, pedestal posts to the floor
  for (const [x, z, bz] of [[0.50, -0.56, -0.76], [-0.52, -0.46, -0.70]]) {
    bt.add(LE, new BoxGeometry(0.36, 0.06, 0.34), M4(x, -0.39, z));
    bt.add(LE, new BoxGeometry(0.34, 0.36, 0.06), M4(x * 1.04, -0.12, bz, -0.12));
    ivCyl(bt, DK, [x, yF, z], [x, -0.42, z], 0.025, 8);
    ivCyl(bt, DK, [x * 1.04, -0.38, bz + 0.03], [x * 1.04, 0.05, bz - 0.02], 0.012, 6);
  }
  // gunner (left): Sosna-U eyepiece + sight body under its roof housing, control handles, handwheels, ballistic computer
  bt.add(DK, new BoxGeometry(0.20, 0.10, 0.30), M4(0.72, 0.50, -0.36));
  bt.add(DK, new BoxGeometry(0.12, 0.14, 0.14), M4(0.58, 0.40, -0.17));
  bt.add(LE, new CylinderGeometry(0.035, 0.04, 0.05, 10), M4(0.58, 0.38, -0.235, PI / 2));               // rubber brow pad
  bt.add(DK, new BoxGeometry(0.30, 0.10, 0.12), M4(0.52, 0.04, -0.12));                                 // control-handle pulpit
  for (const sx of [-0.12, 0.12]) ivCyl(bt, LE, [0.52 + sx, 0.06, -0.13], [0.52 + sx, 0.14, -0.15], 0.022, 8);
  ivWheel(bt, DK, 0.09, 0.012, 0.82, 0.05, -0.30, 'x');                                                 // manual traverse handwheel
  ivWheel(bt, DK, 0.08, 0.011, 0.34, -0.05, -0.20, 'x');                                                // manual elevation handwheel
  bt.add(DK, new BoxGeometry(0.12, 0.26, 0.32), M4(0.96, 0.18, -0.62));                                 // ballistic computer / sight electronics
  bt.add(GL, new BoxGeometry(0.15, 0.10, 0.008), M4(0.70, 0.24, -0.20, -0.3));                          // gunner's display
  // commander (right): PNK-6 eyepiece body under the cupola front rim, control panel, display, radio sets
  bt.add(DK, new BoxGeometry(0.22, 0.12, 0.20), M4(-0.70, 0.49, -0.42));
  bt.add(LE, new CylinderGeometry(0.035, 0.04, 0.05, 10), M4(-0.70, 0.42, -0.53, PI / 2));
  for (const sx of [-0.12, 0.12]) ivCyl(bt, DK, [-0.70 + sx, 0.43, -0.42], [-0.70 + sx * 1.1, 0.30, -0.46], 0.015, 6);
  bt.add(DK, new BoxGeometry(0.14, 0.24, 0.34), M4(-0.98, 0.18, -0.42));                                // commander's control panel
  bt.add(GL, new BoxGeometry(0.008, 0.12, 0.18), M4(-0.905, 0.22, -0.42));
  bt.add(DK, new BoxGeometry(0.32, 0.20, 0.26), M4(-0.80, 0.14, -1.10));                                // R-168 radio sets
  bt.add(IV, new CylinderGeometry(0.30, 0.30, 0.02, 24), M4(-0.72, 0.535, -0.70));                       // cupola hatch ring underside
  bt.add(IV, new CylinderGeometry(0.26, 0.26, 0.02, 24), M4(0.50, 0.53, -0.88));                        // gunner's hatch ring underside
  // autoloader: cassette lift (elevator rails rising from the carousel behind the gun) + chain rammer + stub-case catcher
  for (const sx of [-0.13, 0.13]) ivCyl(bt, DK, [sx, yF - 0.02, -0.74], [sx, 0.36, -0.74], 0.018, 8);
  bt.add(DK, new BoxGeometry(0.32, 0.05, 0.10), M4(0, 0.36, -0.74));
  bt.add(DK, new BoxGeometry(0.14, 0.10, 0.42), M4(0, 0.25, -0.80));                                    // rammer housing
  bt.add(IV, new BoxGeometry(0.22, 0.03, 0.50), M4(0, 0.19, -0.78));                                    // loading tray
  bt.add(DK, new BoxGeometry(0.30, 0.18, 0.22), M4(-0.30, 0.42, -0.85));                                // stub-case catcher
  // ventilation fan + filter unit at the rear of the crew space, fire-extinguisher sensors
  ivCyl(bt, IV, [0.0, 0.50, -1.02], [0.0, 0.555, -1.02], 0.10, 14);
  for (const [x, z] of [[0.36, 0.20], [-0.36, 0.20], [0.0, -1.0]]) bt.add(RD, new SphereGeometry(0.025, 8, 6), M4(x, 0.54, z));
  bt.build(turInt, { name: 'intStructTur', cast: false });
  bh.build(hullInt, { name: 'intStructHull', cast: false });
}

/* ------------------------------- orchestration -------------------------------- */
function buildInterior() {
  const hullInt = new Group(); hullInt.name = 'interior-hull'; TANK.hull.add(hullInt);
  const turInt = new Group(); turInt.name = 'interior-turret'; TANK.turret.add(turInt);
  const gunInt = new Group(); gunInt.name = 'interior-gun'; TANK.gun.add(gunInt);
  const groups = { hull: hullInt, turret: turInt, gun: gunInt };
  const frames = { hull: TANK.hull, turret: TANK.turret, gun: TANK.gun };
  buildInteriorStructure(hullInt, turInt);
  for (const def of MODULE_DEFS) {
    const parent = groups[def.frame];
    let mats = [];
    switch (def.type) {
      case 'crew': mats = buildCrewVisual(def, parent); break;
      case 'ammo': mats = def.id === 'amC' ? buildCarouselVisual(def, parent) : buildAmmoVisual(def, parent); break;
      case 'fuel': mats = buildFuelVisual(def, parent); break;
      case 'engine': mats = buildEngineVisual(def, parent); break;
      case 'radiator': mats = buildRadiatorVisual(def, parent); break;
      case 'trans': mats = buildTransVisual(def, parent); break;
      case 'breech': mats = buildBreechVisual(def, parent); break;
    }
    const mod = {
      id: def.id, def, type: def.type, cn: def.cn, en: def.en, frame: def.frame, frameObj: frames[def.frame], mats,
      maxHp: def.hp || 100, rounds: def.rounds || 0, res: def.res || 100, vols: [], center: new Vector3()
    };
    const shapes = def.shapes || crewShapes(...def.pose.map(p => p));
    for (const sh of shapes) mod.vols.push(new Vol(sh, def.frame));
    TANK.modules.push(mod); TANK.moduleById[def.id] = mod;
    mats.forEach(m => { m.userData.base = { color: m.color.clone(), emissive: m.emissive.clone(), opacity: m.opacity }; });
  }
  TANK.interiorGroups = [hullInt, turInt, gunInt];
  TANK.interior = { set visible(v) { TANK.interiorGroups.forEach(g => (g.visible = v)); }, get visible() { return TANK.interiorGroups[0].visible; } };
  TANK.interior.visible = false;
  updateModulesWorld();
}

function updateModulesWorld() {
  TANK.root.updateMatrixWorld(true);
  for (const m of TANK.modules) {
    const M = m.frameObj.matrixWorld;
    const c = new Vector3();
    for (const v of m.vols) { v.update(M); c.add(v.c); }
    m.center.copy(c).multiplyScalar(1 / m.vols.length);
  }
}

/* module look (damage visualisation, driven by replay) */
const LOOK_OK = new Color(0.10, 0.62, 0.9), LOOK_WOUND = new Color(1.0, 0.62, 0.1), LOOK_DEAD = new Color(1.0, 0.1, 0.06), LOOK_DEST = new Color(0.12, 0.06, 0.05);
function setModuleLook(mod, s) {
  const rim = s.dead ? LOOK_DEAD : s.wounded ? LOOK_WOUND : LOOK_OK;
  for (const m of mod.mats) {
    const b = m.userData.base;
    m.color.copy(b.color).lerp(LOOK_DEST, clamp(s.char || 0, 0, 0.85));
    m.emissive.copy(b.emissive).lerp(new Color(0.9, 0.26, 0.03), clamp(s.heat || 0, 0, 1));
    m.emissiveIntensity = (m.userData.emI0 === undefined ? (m.userData.emI0 = m.emissiveIntensity) : m.userData.emI0) * (1 + (s.heat || 0) * 1.6);
    const r = m.userData.rim; r.c.value.copy(rim); r.k.value = 1.0 + (s.dead ? 0.6 : 0) + (s.heat || 0) * 1.5;
  }
}
function resetModuleLooks() { for (const m of TANK.modules) setModuleLook(m, { hp01: 1 }); }

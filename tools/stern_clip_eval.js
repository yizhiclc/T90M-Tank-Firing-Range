// Stern clipping (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/stern_clip_eval.js --timeout 580)
// Triangle-triangle crossings, hull frame:
//  1. the stern fittings (fuel drums, their hoses, drum frame, filler stubs, drain hose, tow cables, slat screen) against every turret mesh
//     (basket, its rails and net, rear wall ...) at 12 turret yaws - the turret basket sweeps over the drums for |yaw| < ~35 deg;
//  2. the drums + hoses against every other hull mesh at yaw 0.
// Expected: 1 = "crossings 0" on every yaw;  2 = only the hoses' ends sitting on their filler stubs (hl_hose1* x hl_fstub*, a joint).
return (async () => {
  const A = ARMORLAB, T = A.THREE, TK = A.TANK, out = [];
  if (A.afRepair) A.afRepair();
  const frame = () => new Promise(r => requestAnimationFrame(r));
  const hull = TK.hull;
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const isUnder = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };
  const triOf = (g) => { const idx = g.index, n = idx ? idx.count / 3 : g.attributes.position.count / 3; return { n, I: (t, k) => idx ? idx.getX(3 * t + k) : 3 * t + k }; };
  const STERN = /^hl_(drum|hose|drRail|drBrk|fstub|drain|cable|sternSlat)/, DRUMS = /^hl_(drum|hose)/;
  const segTri = (P, i0, i1, Q) => {
    const px = P[i0], py = P[i0 + 1], pz = P[i0 + 2], dx = P[i1] - px, dy = P[i1 + 1] - py, dz = P[i1 + 2] - pz;
    const ax = Q[0], ay = Q[1], az = Q[2], e1x = Q[3] - ax, e1y = Q[4] - ay, e1z = Q[5] - az, e2x = Q[6] - ax, e2y = Q[7] - ay, e2z = Q[8] - az;
    const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < 1e-14) return false;
    const f = 1 / det, sx = px - ax, sy = py - ay, sz = pz - az, u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) return false;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, w = f * (dx * qx + dy * qy + dz * qz); if (w < 0 || u + w > 1) return false;
    const t = f * (e2x * qx + e2y * qy + e2z * qz); return t > 0 && t < 1;
  };
  const triTri = (P, Q) => segTri(P, 0, 3, Q) || segTri(P, 3, 6, Q) || segTri(P, 6, 0, Q) || segTri(Q, 0, 3, P) || segTri(Q, 3, 6, P) || segTri(Q, 6, 0, P);
  const collect = (pred, inBox) => {
    const L = [], v = new T.Vector3(), inv = new T.Matrix4().copy(hull.matrixWorld).invert();
    TK.root.traverse(o => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || !shown(o) || (o.material && o.material.visible === false) || o.isInstancedMesh) return;
      const pcs = o.userData.pieces || [], g = o.geometry, pos = g.attributes.position, { n, I } = triOf(g), m = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      for (let t = 0; t < n; t++) {
        const vi = I(t, 0), pc = pcs.find(q => vi >= q.start && vi < q.start + q.count), att = pc ? pc.att : (o.name || '?');
        if (!pred(o, att)) continue;
        const a = []; let any = !inBox;
        for (let j = 0; j < 3; j++) { v.fromBufferAttribute(pos, I(t, j)).applyMatrix4(m); a.push(v.x, v.y, v.z); if (inBox && inBox(v)) any = true; }
        if (any) L.push({ p: a, att });
      }
    });
    return L;
  };
  const cross = (D, C) => {
    const hits = new Map();
    for (const d of D) {
      const lo = [0, 1, 2].map(k => Math.min(d.p[k], d.p[k + 3], d.p[k + 6])), hi = [0, 1, 2].map(k => Math.max(d.p[k], d.p[k + 3], d.p[k + 6]));
      for (const c of C) {
        let skip = false; for (let k = 0; k < 3 && !skip; k++) if (Math.min(c.p[k], c.p[k + 3], c.p[k + 6]) > hi[k] || Math.max(c.p[k], c.p[k + 3], c.p[k + 6]) < lo[k]) skip = true;
        if (!skip && triTri(d.p, c.p)) { const key = d.att + ' x ' + c.att; hits.set(key, (hits.get(key) || 0) + 1); }
      }
    }
    return `crossings ${[...hits.values()].reduce((s, v) => s + v, 0)} ${[...hits.entries()].map(([k, v]) => k + ' ' + v).join(', ')}`;
  };
  const box = (D) => { const bb = new T.Box3(); for (const d of D) for (let j = 0; j < 9; j += 3) bb.expandByPoint(new T.Vector3(d.p[j], d.p[j + 1], d.p[j + 2])); return bb.expandByScalar(0.01); };
  for (const yaw of [0, 8, 16, 24, 32, 40, -8, -16, -24, -32, -40, 180]) {
    await A.inspect({ turretYaw: yaw, frames: 4 }); for (let i = 0; i < 30; i++) await frame();
    TK.root.updateMatrixWorld(true);
    const D = collect((o, att) => !isUnder(o, TK.turret) && STERN.test(att)), bb = box(D);
    out.push(`1) yaw ${yaw}: ` + cross(D, collect((o) => isUnder(o, TK.turret), (v) => bb.containsPoint(v))));
  }
  await A.inspect({ turretYaw: 0, frames: 4 }); for (let i = 0; i < 30; i++) await frame();
  TK.root.updateMatrixWorld(true);
  { const D = collect((o, att) => !isUnder(o, TK.turret) && DRUMS.test(att)), bb = box(D);
    out.push('2) drums + hoses vs hull: ' + cross(D, collect((o, att) => !isUnder(o, TK.turret) && !DRUMS.test(att), (v) => bb.containsPoint(v)))); }
  console.error('STERNCLIP\n' + out.join('\n'));
})()

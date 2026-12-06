return (async () => {
  // mesh interpenetration check: every triangle of every visible track link against every visible non-gear mesh of the tank
  // (hull frame; both sides).  Reports which meshes / attachments the links cut through and where.
  const A = ARMORLAB, T = A.THREE, TK = A.TANK, out = [];
  if (A.afRepair) A.afRepair();
  const skirts = (typeof window.__CLIP_SKIRTS === 'boolean') ? window.__CLIP_SKIRTS : true;
  if (A.setSkirts) A.setSkirts(skirts);
  await new Promise(r => setTimeout(r, 200));
  const hull = TK.hull; TK.root.updateMatrixWorld(true);
  const inv = new T.Matrix4().copy(hull.matrixWorld).invert();
  const gear = hull.getObjectByName('gear');
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  // ---- link triangles (hull frame) ----
  const L = []; const IM = new T.Matrix4(), M = new T.Matrix4(), v = new T.Vector3();
  const tracks = []; gear.traverse(o => { if (o.isInstancedMesh && /^grTrack/.test(o.name)) tracks.push(o); });
  const triOf = (g) => { const idx = g.index, n = idx ? idx.count / 3 : g.attributes.position.count / 3; return { n, I: (t, k) => idx ? idx.getX(3 * t + k) : 3 * t + k }; };
  for (const tm of tracks) {
    const g = tm.geometry, pos = g.attributes.position, { n, I } = triOf(g);
    for (let k = 0; k < tm.count; k++) {
      tm.getMatrixAt(k, IM); M.multiplyMatrices(tm.matrixWorld, IM).premultiply(inv);
      for (let t = 0; t < n; t++) {
        const a = []; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(pos, I(t, j)).applyMatrix4(M); a.push(v.x, v.y, v.z); }
        L.push({ p: a, link: k, side: tm.name.slice(-1) });
      }
    }
  }
  // ---- candidate triangles: visible meshes of the tank outside the gear group, inside the track region ----
  let lb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const t of L) for (let j = 0; j < 9; j++) { const c = j % 3; lb[c] = Math.min(lb[c], t.p[j]); lb[c + 3] = Math.max(lb[c + 3], t.p[j]); }
  const inBox = (x, y, z) => Math.abs(x) > 1.0 && Math.abs(x) < 1.9 && y > lb[1] - 0.02 && y < lb[4] + 0.02 && z > lb[2] - 0.02 && z < lb[5] + 0.02;
  const C = [];
  const isGear = (o) => { for (let p = o; p; p = p.parent) if (p === gear) return true; return false; };
  TK.root.traverse(o => {
    if (!(o.isMesh) || isGear(o) || !shown(o) || !o.geometry || !o.geometry.attributes.position) return;
    if (o.material && (o.material.visible === false)) return;
    const g = o.geometry, pos = g.attributes.position, { n, I } = triOf(g);
    const mats = [];
    if (o.isInstancedMesh) for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, IM); mats.push(new T.Matrix4().multiplyMatrices(o.matrixWorld, IM).premultiply(inv)); }
    else mats.push(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const pcs = o.userData.pieces || [];
    for (const m of mats) for (let t = 0; t < n; t++) {
      const a = []; let any = false;
      for (let j = 0; j < 3; j++) { v.fromBufferAttribute(pos, I(t, j)).applyMatrix4(m); a.push(v.x, v.y, v.z); if (inBox(v.x, v.y, v.z)) any = true; }
      if (!any) continue;
      const vi = I(t, 0), pc = pcs.find(q => vi >= q.start && vi < q.start + q.count);
      C.push({ p: a, name: o.name || o.parent && o.parent.name || '?', att: pc ? pc.att : '' });
    }
  });
  // ---- grid over the candidates ----
  const S = 0.04, key = (i, j, k) => (i + 600) + (j + 600) * 1200 + (k + 600) * 1440000, G = new Map();
  const bb = (p) => [Math.min(p[0], p[3], p[6]), Math.min(p[1], p[4], p[7]), Math.min(p[2], p[5], p[8]), Math.max(p[0], p[3], p[6]), Math.max(p[1], p[4], p[7]), Math.max(p[2], p[5], p[8])];
  C.forEach((c, ci) => { const b = bb(c.p); for (let i = Math.floor(b[0] / S); i <= Math.floor(b[3] / S); i++) for (let j = Math.floor(b[1] / S); j <= Math.floor(b[4] / S); j++) for (let k = Math.floor(b[2] / S); k <= Math.floor(b[5] / S); k++) { const K = key(i, j, k); let l = G.get(K); if (!l) G.set(K, l = []); l.push(ci); } });
  // segment (p0 -> p1) vs triangle (Moller-Trumbore), all plain numbers
  const segTri = (P, i0, i1, Q) => {
    const px = P[i0], py = P[i0 + 1], pz = P[i0 + 2], dx = P[i1] - px, dy = P[i1 + 1] - py, dz = P[i1 + 2] - pz;
    const ax = Q[0], ay = Q[1], az = Q[2], e1x = Q[3] - ax, e1y = Q[4] - ay, e1z = Q[5] - az, e2x = Q[6] - ax, e2y = Q[7] - ay, e2z = Q[8] - az;
    const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < 1e-14) return null;
    const f = 1 / det, sx = px - ax, sy = py - ay, sz = pz - az, u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) return null;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, w = f * (dx * qx + dy * qy + dz * qz); if (w < 0 || u + w > 1) return null;
    const t = f * (e2x * qx + e2y * qy + e2z * qz); if (t < 0 || t > 1) return null;
    return [px + dx * t, py + dy * t, pz + dz * t];
  };
  const hit = (A_, B_) => { for (const [i0, i1] of [[0, 3], [3, 6], [6, 0]]) { const h = segTri(A_, i0, i1, B_) || segTri(B_, i0, i1, A_); if (h) return h; } return null; };
  const R = new Map(); let pairs = 0;
  for (const l of L) {
    const b = bb(l.p), seen = new Set();
    for (let i = Math.floor(b[0] / S); i <= Math.floor(b[3] / S); i++) for (let j = Math.floor(b[1] / S); j <= Math.floor(b[4] / S); j++) for (let k = Math.floor(b[2] / S); k <= Math.floor(b[5] / S); k++) {
      const lst = G.get(key(i, j, k)); if (!lst) continue;
      for (const ci of lst) {
        if (seen.has(ci)) continue; seen.add(ci); pairs++;
        const c = C[ci], cb = bb(c.p); if (cb[0] > b[3] || cb[3] < b[0] || cb[1] > b[4] || cb[4] < b[1] || cb[2] > b[5] || cb[5] < b[2]) continue;
        const h = hit(l.p, c.p); if (!h) continue;
        const K = l.side + ' | ' + c.name + (c.att ? ' [' + c.att + ']' : '');
        let r = R.get(K); if (!r) R.set(K, r = { n: 0, links: new Set(), b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] });
        r.n++; r.links.add(l.link); for (let q = 0; q < 3; q++) { r.b[q] = Math.min(r.b[q], h[q]); r.b[q + 3] = Math.max(r.b[q + 3], h[q]); }
      }
    }
  }
  const f2 = (x) => x.toFixed(3);
  out.push('skirts ' + skirts + ' | link tris ' + L.length + ' | candidate tris ' + C.length + ' | pairs ' + pairs + ' | intersecting groups ' + R.size);
  for (const [K, r] of [...R].sort((a, b) => b[1].n - a[1].n)) out.push(K + ' : ' + r.n + ' tri hits, ' + r.links.size + ' links, x ' + f2(r.b[0]) + '..' + f2(r.b[3]) + ' y ' + f2(r.b[1]) + '..' + f2(r.b[4]) + ' z ' + f2(r.b[2]) + '..' + f2(r.b[5]));
  console.error('CLIP\n' + out.join('\n'));
})()

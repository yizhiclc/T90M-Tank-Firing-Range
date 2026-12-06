// Turret sweep clearance (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/turret_sweep_eval.js --timeout 580)
// The volume the turret sweeps through at ANY yaw is a solid of revolution: per radius from the turret axis, everything above the lowest turret surface at that
// radius is hit at some yaw.  Every turret triangle is sampled (~1 cm) for the lowest surface per 5 mm radius band - the solid parts and the hanging rope net
// separately - and every hull fitting for its highest point per band; positive = how far the fitting reaches into the sweep.
// Expected: the unditching log on the left skirts (gr_log_L) clears both by >= 50 mm.  The rest of the list is for information: the fittings that reach into the
// sweep of the bustle floor (it lies on the ring plane out to ~3.1 m) and the net's loose tails over the roof.
return (async () => {
  const A = ARMORLAB, T = A.THREE, TK = A.TANK, out = [], errs = [];
  if (A.afRepair) A.afRepair();
  const frame = () => new Promise(r => requestAnimationFrame(r));
  await A.inspect({ turretYaw: 0, frames: 4 }); for (let i = 0; i < 20; i++) await frame();
  TK.root.updateMatrixWorld(true);
  const inv = new T.Matrix4().copy(TK.hull.matrixWorld).invert();
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const isUnder = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };
  const ax = new T.Vector3().setFromMatrixPosition(TK.turret.matrixWorld).applyMatrix4(inv);
  const BIN = 0.005, R0 = 0.9, NB = 800, lowS = new Float32Array(NB).fill(9), lowN = new Float32Array(NB).fill(9), whoS = new Array(NB).fill(''), tops = new Map();
  const v = [new T.Vector3(), new T.Vector3(), new T.Vector3()], p = new T.Vector3();
  const walk = (pred, fn) => TK.root.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || !shown(o) || (o.material && o.material.visible === false) || o.isInstancedMesh || !pred(o)) return;
    const pcs = o.userData.pieces || [], g = o.geometry, pos = g.attributes.position, idx = g.index, n = idx ? idx.count / 3 : pos.count / 3, m = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let t = 0; t < n; t++) {
      for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(pos, idx ? idx.getX(3 * t + j) : 3 * t + j).applyMatrix4(m);
      const vi = idx ? idx.getX(3 * t) : 3 * t, pc = pcs.find(q => vi >= q.start && vi < q.start + q.count);
      fn(pc ? pc.att : (o.name || '?'), v);
    }
  });
  const sample = (cb) => { const e = Math.max(v[0].distanceTo(v[1]), v[1].distanceTo(v[2]), v[2].distanceTo(v[0])), n = Math.min(60, Math.ceil(e / 0.01)); for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const a = i / n, b = j / n; p.copy(v[0]).multiplyScalar(1 - a - b).addScaledVector(v[1], a).addScaledVector(v[2], b); cb(p); } };
  const band = (q) => Math.floor((Math.hypot(q.x - ax.x, q.z - ax.z) - R0) / BIN);
  walk(o => isUnder(o, TK.turret), (att) => { if (Math.min(v[0].y, v[1].y, v[2].y) > 1.9) return; const net = /^tu_net/.test(att);
    sample((q) => { const b = band(q); if (b < 0 || b >= NB) return; if (net) { if (q.y < lowN[b]) lowN[b] = q.y; } else if (q.y < lowS[b]) { lowS[b] = q.y; whoS[b] = att; } }); });
  walk(o => !isUnder(o, TK.turret), (att) => { const y0 = /^gr_log/.test(att) ? 0.9 : 1.36; if (Math.max(v[0].y, v[1].y, v[2].y) < y0) return;
    sample((q) => { if (q.y < y0) return; const b = band(q); if (b < 0 || b >= NB) return; let a = tops.get(att); if (!a) { a = new Float32Array(NB).fill(-9); tops.set(att, a); } if (q.y > a[b]) a[b] = q.y; }); });
  const res = [];
  for (const [att, a] of tops) { let wS = -9, wN = -9, atS = 0, by = '';
    for (let b = 0; b < NB; b++) { if (a[b] <= -9) continue; if (lowS[b] < 9 && a[b] - lowS[b] > wS) { wS = a[b] - lowS[b]; atS = R0 + b * BIN; by = whoS[b]; } if (lowN[b] < 9 && a[b] - lowN[b] > wN) wN = a[b] - lowN[b]; }
    res.push({ att, wS, atS, by, wN }); }
  const log = res.find(q => q.att === 'gr_log_L');
  if (!log) errs.push('no unditching log (gr_log_L) found');
  else { out.push(`gr_log_L: ${(-log.wS * 1000).toFixed(0)} mm under the solid sweep, ${(-log.wN * 1000).toFixed(0)} mm under the net`); if (log.wS > -0.05 || log.wN > -0.05) errs.push('the log is within 50 mm of the turret sweep'); }
  const into = res.filter(q => q.att !== 'gr_log_L' && (q.wS > 0.005 || q.wN > 0.005) && !/^plate:hl_(roof|deck)/.test(q.att)).sort((p, q) => Math.max(q.wS, q.wN) - Math.max(p.wS, p.wN));
  out.push('reaching into the sweep (information): ' + into.slice(0, 12).map(q => `${q.att} ${Math.round(Math.max(q.wS, 0) * 1000)}/${Math.round(Math.max(q.wN, 0) * 1000)} mm`).join(', '));
  console.error('TURRETSWEEP\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
})()

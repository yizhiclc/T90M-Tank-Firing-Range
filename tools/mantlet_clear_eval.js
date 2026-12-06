// Gun-mantlet clearance (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/mantlet_clear_eval.js --timeout 300)
// The two "<"-shaped shield halves ride on the gun (40c TU.MT, part 'gun') together with their cover plates, the muzzle-reference box, the coax
// port and the gun ring (41ec gqBuildMantlet, 41d).  For gun elevations -6 ... +15 deg this rotates the gun group and tests every vertex of
// those solids / fittings against the turret and hull armour (inside a convex solid by more than 3 mm), deepest penetration per pair.
// Expected: "clear" on every line.
return (async () => {
  const A = ARMORLAB, T3 = A.THREE, V = (x, y, z) => new T3.Vector3(x, y, z), out = [];
  await A.inspect({ hud: false, gunElev: 0, turretYaw: 0, frames: 2 });
  const G = A.TANK.gun, rot0 = G.rotation.x;
  const mant = A.TANK.solids.filter(s => s.part === 'gun' && s.id.startsWith('mantlet'));
  const atts = ['tu_shcovR', 'tu_shcovL', 'gq_beakBox', 'gq_coax', 'gq_collar'].map(id => A.BR.atts.get(id)).filter(Boolean);
  const others = A.TANK.solids.filter(s => (s.part === 'turret' || s.part === 'hull') && !s.noVisual && s.kind === 'armor' && !s.disabled);
  const vertsSolid = (s) => { const L = []; for (const f of s.faces) for (const p of f.poly) L.push(p.clone()); return L; };
  const vertsAtt = (a) => { const L = []; for (const pc of a.pieces) { if (pc.mesh.userData.decal || pc.inst >= 0) continue; const P = pc.mesh.geometry.attributes.position.array; pc.mesh.updateMatrix(); for (let v = pc.start; v < pc.start + pc.count; v++) L.push(V(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]).applyMatrix4(pc.mesh.matrix)); } return L; };
  const items = [...mant.map(s => ({ id: s.id, v: vertsSolid(s) })), ...atts.map(a => ({ id: a.id, v: vertsAtt(a) }))];
  out.push('items: ' + items.map(it => it.id).join(', '));
  for (const el of [-6, -3, 0, 5, 10, 14, 15]) {
    G.rotation.x = -el * Math.PI / 180; A.TANK.root.updateMatrixWorld(true);
    const hits = {};
    for (const it of items) for (const p0 of it.v) {
      const w = G.localToWorld(p0.clone());
      for (const S of others) {
        const p = S.partObj.worldToLocal(w.clone());
        if (S.bounds && S.bounds.distanceToPoint(p) > 0.01) continue;
        let m = -1e9; for (const pl of S.planes) { const d = pl.n.dot(p) - pl.d; if (d > m) m = d; }
        if (m < -0.003) { const k = it.id + ' x ' + S.id; hits[k] = Math.max(hits[k] || 0, -m); }
      }
    }
    const list = Object.entries(hits).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + (v * 1000).toFixed(0) + 'mm');
    out.push('elev ' + el + ': ' + (list.length ? list.slice(0, 12).join(', ') : 'clear'));
  }
  G.rotation.x = rot0; A.TANK.root.updateMatrixWorld(true);
  console.error('MANTLET\n' + out.join('\n'));
})();

return (async () => {
  // for every vertex of the checked fittings: is it inside an armour plate, inside a reactive tile, or inside the convex hull of another fitting's piece?
  const A = ARMORLAB, T3 = A.THREE, BR = A.BR, V = (x, y, z) => new T3.Vector3(x, y, z), out = [];
  const ids = window.__CLIP_IDS || ['gq_smokeL', 'gq_smokeR', 'tu_podSL', 'tu_podSR', 'tu_podFL', 'tu_podFR', 'gq_sosna', 'gq_pnk', 'tu_netL', 'tu_netR', 'gq_smokeCabL', 'gq_smokeCabR'];
  const verts = (a) => { const L = []; for (const pc of a.pieces) { if (pc.mesh.userData.decal || pc.inst >= 0) continue; const P = pc.mesh.geometry.attributes.position.array; pc.mesh.updateMatrix(); for (let v = pc.start; v < pc.start + pc.count; v++) L.push(V(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]).applyMatrix4(pc.mesh.matrix)); } return L; };
  const solids = A.TANK.solids.filter(S => S.part === 'turret' && !S.era && S.kind === 'armor' && !S.noVisual);
  const tiles = A.TANK.eraSolids.filter(S => S.part === 'turret').map(S => ({ S, inv: S.eraM.clone().invert(), s: S.eraSize }));
  for (const id of ids) {
    const a = BR.atts.get(id); if (!a) { out.push(id + ' ?'); continue; } const vs = verts(a), own = a.own;
    const hitS = {}, hitT = {}; let worstS = 0, worstT = 0;
    for (const p of vs) {
      for (const S of solids) { if (own.has(S.id)) continue; let m = -1e9; for (const pl of S.planes) { const d = pl.n.dot(p) - pl.d; if (d > m) m = d; } if (m < -0.004) { hitS[S.id] = Math.max(hitS[S.id] || 0, -m); worstS = Math.max(worstS, -m); } }
      for (const t of tiles) { const q = p.clone().applyMatrix4(t.inv), dx = t.s[0] / 2 - Math.abs(q.x), dy = t.s[1] / 2 - Math.abs(q.y), dz = t.s[2] / 2 - Math.abs(q.z), m = Math.min(dx, dy, dz); if (m > 0.004) { hitT[t.S.id] = Math.max(hitT[t.S.id] || 0, m); worstT = Math.max(worstT, m); } }
    }
    const f = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, v]) => k + ' ' + (v * 1000).toFixed(0) + 'mm').join(', ');
    out.push(id + ' (' + vs.length + ' v): plates ' + (f(hitS) || '-') + ' | tiles ' + (f(hitT) || '-'));
  }
  // fitting vs fitting: overlap of their boxes and vertices of one inside the other's box
  const box = (a) => { const b = new T3.Box3(); for (const p of verts(a)) b.expandByPoint(p); return b; };
  const L = ids.map(id => BR.atts.get(id)).filter(Boolean), pairs = [];
  for (const a of L) for (const b of BR.atts.values()) { if (a === b || b.part !== 'turret' || b.kind === 'chain' || b.era) continue; const ba = box(a), bb = box(b); if (!ba.intersectsBox(bb)) continue; const i = ba.clone().intersect(bb), s = i.getSize(V()); const vol = s.x * s.y * s.z; if (vol > 2e-6) pairs.push(a.id + ' x ' + b.id + ' ' + (s.x * 100).toFixed(1) + 'x' + (s.y * 100).toFixed(1) + 'x' + (s.z * 100).toFixed(1) + 'cm'); }
  console.error('CLIP\n' + out.join('\n') + '\nBOX OVERLAPS\n' + pairs.join('\n'));
})()

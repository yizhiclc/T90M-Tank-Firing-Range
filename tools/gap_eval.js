return (async () => {
  // smallest distance between the surfaces of two fittings (vertices of one to triangles of the other, both ways)
  const A = ARMORLAB, T3 = A.THREE, BR = A.BR, V = (x, y, z) => new T3.Vector3(x, y, z), out = [];
  const pairs = window.__PAIRS || [['gq_smokeL', 'tu_podSL'], ['gq_smokeR', 'tu_podSR'], ['gq_smokeL', 'tu_netL'], ['tu_podSL', 'tu_netL'], ['gq_sosna', 'gq_peri'], ['gq_sosna', 'gq_vent'], ['gq_sosna', 'gq_gunnerHatch'], ['gq_smokeCabL', 'gq_sosna']];
  const verts = (a) => { const L = []; for (const pc of a.pieces) { if (pc.mesh.userData.decal || pc.inst >= 0) continue; const P = pc.mesh.geometry.attributes.position.array; pc.mesh.updateMatrix(); for (let v = pc.start; v < pc.start + pc.count; v++) L.push(V(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]).applyMatrix4(pc.mesh.matrix)); } return L; };
  const tri = new T3.Triangle(), q = V();
  const gap = (ia, ib) => {
    const a = BR.atts.get(ia), b = BR.atts.get(ib); if (!a || !b) return ia + ' / ' + ib + ' ?';
    const va = verts(a), vb = verts(b), ba = new T3.Box3(), bb = new T3.Box3(); va.forEach(p => ba.expandByPoint(p)); vb.forEach(p => bb.expandByPoint(p));
    const near = (vs, box) => vs.filter(p => box.distanceToPoint(p) < 0.05);
    let best = 1e9, at = null;
    const run = (pts, vs) => { const T = []; for (let i = 0; i + 2 < vs.length; i += 3) T.push([vs[i], vs[i + 1], vs[i + 2]]); for (const p of pts) for (const [x, y, z] of T) { tri.set(x, y, z); tri.closestPointToPoint(p, q); const d = q.distanceTo(p); if (d < best) { best = d; at = p; } } };
    run(near(va, bb), vb); run(near(vb, ba), va);
    return ia + ' <-> ' + ib + ': ' + (best > 1e8 ? '> 5 cm' : (best * 1000).toFixed(1) + ' mm at ' + at.toArray().map(v => v.toFixed(3)).join(','));
  };
  for (const [x, y] of pairs) out.push(gap(x, y));
  console.error('GAPS\n' + out.join('\n'));
})()

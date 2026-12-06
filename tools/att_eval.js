// lists every tagged attachment: id, name, kind, part, triangles, size, centre, material keys + what is still untagged.  node tools/shot.mjs armor-lab.html shots/x.png --evalfile tools/att_eval.js
(async () => {
  const A = ARMORLAB, T3 = A.THREE, f = (v) => v.toFixed(2), M = new Map(), un = {}; let tot = 0, tagged = 0;
  const partOf = (o) => { for (let p = o; p; p = p.parent) if (p === A.TANK.gun) return 'gun'; else if (p === A.TANK.turret) return 'turret'; else if (p === A.TANK.hull) return 'hull'; return '?'; };
  A.TANK.root.updateMatrixWorld(true);
  const add = (id, part, key, P, a, n, mat) => {
    let e = M.get(id); if (!e) M.set(id, e = { part, tri: 0, keys: {}, box: new T3.Box3() });
    e.tri += n / 3; e.keys[key] = (e.keys[key] || 0) + n / 3; const v = new T3.Vector3();
    for (let i = a; i < a + n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mat); e.box.expandByPoint(v); }
  };
  A.TANK.root.traverse(o => {
    if (!o.isMesh || !o.geometry || o.isInstancedMesh || (o.name || '').startsWith('plate:') || /:mod\d+$/.test(o.name || '')) return;
    const n = o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count, part = partOf(o); tot += n / 3;
    const pm = { hull: A.TANK.hull, turret: A.TANK.turret, gun: A.TANK.gun }[part], rel = pm ? pm.matrixWorld.clone().invert().multiply(o.matrixWorld) : o.matrixWorld;
    let used = 0; for (const p of o.userData.pieces || []) { add(p.att, part, o.name.split(':').pop(), o.geometry.attributes.position, p.start, p.count, rel); used += p.count / 3; }
    tagged += used; if (n / 3 - used > 0.5) un[(o.parent && o.parent.name) + '/' + o.name] = Math.round(n / 3 - used);
  });
  const rows = [...M.entries()].map(([id, e]) => { const d = A.ATT.defs.get(id) || {}, s = e.box.getSize(new T3.Vector3()), c = e.box.getCenter(new T3.Vector3());
    return [id, d.cn, d.kind, e.part, Math.round(e.tri) + 'tri', 'size ' + f(s.x) + 'x' + f(s.y) + 'x' + f(s.z), 'at ' + f(c.x) + ',' + f(c.y) + ',' + f(c.z), Object.keys(e.keys).join('+'), d.solids ? 'solids ' + d.solids.join(',') : ''].join(' | '); });
  console.error('ATTACHMENTS ' + rows.length + '  tagged ' + Math.round(tagged) + ' of ' + Math.round(tot) + ' triangles\n' + rows.join('\n'));
  console.error('UNTAGGED\n' + Object.entries(un).map(([k, v]) => k + ' ' + v).join('\n'));
})()

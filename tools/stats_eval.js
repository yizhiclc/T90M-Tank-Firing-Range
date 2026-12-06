// Geometry statistics (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/stats_eval.js)
// Reports triangle counts, draw calls, the bounding boxes of hull / turret / gun in the HULL frame (metres), solid counts per part, ERA counts.
const A = ARMORLAB, T_ = A.TANK, TH_ = A.THREE;
T_.root.updateMatrixWorld(true);
const res = { tris: 0, meshes: 0, instanced: 0 };
const perPart = {};
T_.root.traverse(o => {
  if (!(o.isMesh)) return;
  const g = o.geometry; if (!g || !g.attributes.position) return;
  const n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
  res.tris += n; res.meshes++; if (o.isInstancedMesh) res.instanced++;
  let p = o; while (p && p !== T_.hull && p !== T_.turret && p !== T_.gun) p = p.parent;
  const k = p === T_.gun ? 'gun' : p === T_.turret ? 'turret' : 'hull'; perPart[k] = (perPart[k] || 0) + n;
});
res.tris = Math.round(res.tris); for (const k in perPart) perPart[k] = Math.round(perPart[k]); res.trisPerPart = perPart;
// bounding boxes in the hull frame (world coordinates minus the root offset, with the hull un-rotated)
const inv = new TH_.Matrix4().copy(T_.hull.matrixWorld).invert();
const bbOf = (obj, skip) => { const b = new TH_.Box3(); obj.traverse(o => { if (o.isMesh && !(skip && skip(o)) && o.geometry && o.geometry.attributes.position && o.visible) { o.geometry.computeBoundingBox(); const bx = o.geometry.boundingBox.clone(); if (o.isInstancedMesh) { const m = new TH_.Matrix4(), tmp = new TH_.Box3(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); tmp.copy(bx).applyMatrix4(m); tmp.applyMatrix4(o.matrixWorld); b.union(tmp); } } else b.union(bx.applyMatrix4(o.matrixWorld)); } }); return b.applyMatrix4(inv); };
const r3 = v => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
const hb = bbOf(T_.hull, o => { let p = o; while (p) { if (p === T_.turret) return true; p = p.parent; } return false; });
const tb = bbOf(T_.turret, o => { let p = o; while (p) { if (p === T_.gun) return true; p = p.parent; } return false; });
const gb = bbOf(T_.gun);
res.hullBox = { min: r3(hb.min), max: r3(hb.max) }; res.turretBox_hullFrame = { min: r3(tb.min), max: r3(tb.max) }; res.gunBox_hullFrame = { min: r3(gb.min), max: r3(gb.max) };
res.size = { hull: r3(hb.getSize(new TH_.Vector3())), turret: r3(tb.getSize(new TH_.Vector3())) };
const cnt = {}; for (const s of T_.solids) { const k = s.part + (s.era ? ':era' : s.kind === 'soft' ? ':soft' : ''); cnt[k] = (cnt[k] || 0) + 1; }
res.solids = cnt; res.TK = Object.fromEntries(Object.entries(A.TK).map(([k, v]) => [k, v && v.isVector3 ? r3(v) : v]));
return res;

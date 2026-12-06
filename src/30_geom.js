'use strict';
/* ============================================================================
   30_geom.js : convex armour solids (ray-castable AND renderable), geometry
   helpers and a merge batcher.
   A Solid is the intersection of half-spaces  n.p <= d  (n = outward normal).
   The same planes drive the ballistic ray test and the visual mesh, so the
   thickness shown on screen is exactly the thickness the simulation uses.
   ============================================================================ */

const _e = new Euler(), _q = new Quaternion(), _pv = new Vector3(), _sv = new Vector3();
function M4(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new Matrix4().compose(_pv.set(x, y, z), _q, _sv.set(sx, sy, sz));
}

/* ------------------------------ polygon helpers ------------------------------ */
function polyNormal(pts) {
  const n = new Vector3();
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y);
  }
  return n.normalize();
}
function polyCentroid(pts) { const c = new Vector3(); pts.forEach(p => c.add(p)); return c.multiplyScalar(1 / pts.length); }
function polyArea(pts) {
  const n = new Vector3(); for (let i = 0; i < pts.length; i++) n.add(new Vector3().crossVectors(pts[i], pts[(i + 1) % pts.length]));
  return n.length() * 0.5;
}
function clipPolygon(poly, n, d) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = n.dot(a) - d, db = n.dot(b) - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) out.push(a.clone().lerp(b, da / (da - db)));
  }
  return out;
}
function bigQuad(n, d, size = 400) {
  const [u, v] = perpBasis(n);
  const c = n.clone().multiplyScalar(d);
  const mk = (a, b) => c.clone().addScaledVector(u, a * size).addScaledVector(v, b * size);
  // (u, v, n) is right-handed, so this order is CCW seen from +n
  return [mk(-1, -1), mk(1, -1), mk(1, 1), mk(-1, 1)];
}
function cleanPoly(p) {
  const out = [];
  for (const q of p) { if (!out.length || out[out.length - 1].distanceToSquared(q) > 1e-10) out.push(q); }
  if (out.length > 1 && out[0].distanceToSquared(out[out.length - 1]) <= 1e-10) out.pop();
  return out;
}
function solidFaces(planes) {
  const faces = [];
  for (let i = 0; i < planes.length; i++) {
    let poly = bigQuad(planes[i].n, planes[i].d);
    for (let j = 0; j < planes.length && poly.length >= 3; j++) if (j !== i) poly = clipPolygon(poly, planes[j].n, planes[j].d + 1e-7);
    poly = cleanPoly(poly);
    if (poly.length >= 3 && polyArea(poly) > 1e-7) faces.push({ plane: i, poly });
  }
  return faces;
}

/* ---------------------------------- Solid ----------------------------------- */
class Solid {
  /** def: {id,name,cn,part,planes,outerIdx,innerIdx,tNom,q,kind,group,noVisual} */
  constructor(def) {
    Object.assign(this, { q: 1, kind: 'armor', group: 'hull', tNom: 0, outerIdx: -1, innerIdx: -1, noVisual: false, type: 'rolled' }, def);
    this.wplanes = this.planes.map(p => ({ n: new Vector3(), d: 0 }));
    this.faces = solidFaces(this.planes);
    this.partObj = null; this.mesh = null;
    this.bounds = new Box3();
    this.faces.forEach(f => f.poly.forEach(p => this.bounds.expandByPoint(p)));
    this.wbounds = new Box3();
  }
  updateWorld(matrix) {
    const t = _pv.setFromMatrixPosition(matrix);
    for (let i = 0; i < this.planes.length; i++) {
      const w = this.wplanes[i];
      w.n.copy(this.planes[i].n).transformDirection(matrix);
      w.d = this.planes[i].d + w.n.dot(t);
    }
    this.wbounds.copy(this.bounds).applyMatrix4(matrix);
  }
  /** ray (world) vs convex solid: returns {t0,t1,nIn,nOut,iIn,iOut,inside} or null.
      t0 is clamped to >= 0; nIn is the normal of the entry plane even when the ray starts exactly on / just inside it. */
  ray(o, d, tmax = Infinity) {
    if (this.disabled) return null;
    let t0 = -Infinity, t1 = tmax, nIn = null, nOut = null, iIn = -1, iOut = -1;
    const P = this.wplanes;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], denom = p.n.dot(d), dist = p.d - p.n.dot(o);
      if (Math.abs(denom) < 1e-9) { if (dist < 0) return null; continue; }
      const t = dist / denom;
      if (denom < 0) { if (t > t0) { t0 = t; nIn = p.n; iIn = i; } }
      else if (t < t1) { t1 = t; nOut = p.n; iOut = i; }
      if (t0 > t1) return null;
    }
    if (t1 <= 1e-6 || nIn === null) return null;
    return { t0: Math.max(t0, 0), t1, nIn, nOut, iIn, iOut, inside: t0 < 0 };
  }
  /** same as ray() but in the solid's OWN (part-local) frame, using the un-transformed planes. Returns {t0,t1,nIn,nOut} or null. */
  rayLocal(o, d, tmax = Infinity) {
    let t0 = -Infinity, t1 = tmax, nIn = null, nOut = null;
    const P = this.planes;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], denom = p.n.dot(d), dist = p.d - p.n.dot(o);
      if (Math.abs(denom) < 1e-9) { if (dist < 0) return null; continue; }
      const t = dist / denom;
      if (denom < 0) { if (t > t0) { t0 = t; nIn = p.n; } } else if (t < t1) { t1 = t; nOut = p.n; }
      if (t0 > t1) return null;
    }
    if (t1 <= 1e-6 || nIn === null) return null;
    return { t0: Math.max(t0, 0), t1, nIn, nOut };
  }
  outerFace() { return this.faces.find(f => f.plane === this.outerIdx); }
}
/** move a Solid by v (part frame): planes, faces, bounds, ERA cassette matrix.  For fittings that are seated after their solids were made. */
function solidShift(S, v) {
  for (const p of S.planes) p.d += p.n.dot(v);
  S.faces = solidFaces(S.planes); S.bounds.makeEmpty(); S.faces.forEach(f => f.poly.forEach(p => S.bounds.expandByPoint(p)));
  if (S.eraM) S.eraM.premultiply(new Matrix4().makeTranslation(v.x, v.y, v.z));
  return S;
}

/* ------------------------- plate / ring builders ---------------------------- */
/** Plate = outer polygon extruded inward by tMM. `pts` are 3D points on the outer face (any winding). `ref` is a
    point inside the vehicle so the outward normal can be oriented automatically. */
function makePlate(o) {
  let pts = o.pts.map(p => p.clone());
  let n = polyNormal(pts);
  const c = polyCentroid(pts);
  if (o.normal) { if (n.dot(o.normal) < 0) { pts.reverse(); n.negate(); } }
  else if (o.ref && n.dot(c.clone().sub(o.ref)) < 0) { pts.reverse(); n.negate(); }
  const t = o.t / 1000;
  const planes = [{ n: n.clone(), d: n.dot(pts[0]) }, { n: n.clone().negate(), d: -(n.dot(pts[0]) - t) }];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const e = b.clone().sub(a).normalize();
    const s = new Vector3().crossVectors(e, n).normalize();
    planes.push({ n: s, d: s.dot(a) });
  }
  if (o.floorY !== undefined) planes.push({ n: new Vector3(0, -1, 0), d: -o.floorY });     // clip: y >= floorY (keeps thick turret arrays above the ring plane)
  return new Solid({
    id: o.id, name: o.name || o.id, cn: o.cn || o.name || o.id, part: o.part || 'hull', planes, outerIdx: 0, innerIdx: 1,
    tNom: o.t, q: o.q === undefined ? 1 : o.q, qce: o.qce === undefined ? (o.q === undefined ? 1 : o.q) : o.qce, kind: o.kind || 'armor', group: o.group || 'hull', type: o.type || 'rolled', noVisual: !!o.noVisual,
    zim: o.zim !== false, era: !!o.era, noRico: !!o.noRico
  });
}

/** Convex solid from the VERTICES of a convex polyhedron (any order, >= 4 non-coplanar points, <= ~28 points).  Use it for wedges, frusta,
    sloped cheeks, fender boxes ... anything that is not "a polygon extruded straight inwards".  The face planes are found by brute force
    (a plane through 3 points is a face when no vertex lies outside it).  o: {id, cn, part, pts:[Vector3], normal: Vector3 hint = outward
    direction of the 'outer' (paint / read-out) face, t: nominal thickness in mm for the read-out (default: depth of the solid along the outer
    normal), q, qce, kind, group, type, noVisual, era, noRico, zim, floorY (clip y >= floorY)}.  Visible mesh = its faces (outer face gets the
    weld-seam paint treatment, the face most opposite to the hint is the 'inner' face, the rest are side faces). */
function makeSolidFromPoints(o) {
  const P = o.pts.map(p => p.clone()), n = P.length;
  const cen = polyCentroid(P), planes = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    const nn = new Vector3().crossVectors(P[j].clone().sub(P[i]), P[k].clone().sub(P[i]));
    const l = nn.length(); if (l < 1e-9) continue;
    nn.divideScalar(l); let d = nn.dot(P[i]);
    if (nn.dot(cen) > d) { nn.negate(); d = -d; }
    let ok = true;
    for (let m = 0; m < n; m++) if (nn.dot(P[m]) > d + 1e-6) { ok = false; break; }
    if (!ok || Math.abs(nn.dot(cen) - d) < 1e-7) continue;              // outside-vertex test failed, or a flat (degenerate) input
    if (planes.some(p => p.n.dot(nn) > 1 - 1e-7 && Math.abs(p.d - d) < 1e-5)) continue;
    planes.push({ n: nn, d });
  }
  if (planes.length < 4) throw new Error('makeSolidFromPoints(' + o.id + '): points are not a convex solid');
  if (o.floorY !== undefined) planes.push({ n: new Vector3(0, -1, 0), d: -o.floorY });
  const hint = o.normal ? o.normal.clone().normalize() : polyNormal(P.slice(0, 3));
  let oi = 0, ii = -1, best = -2, worst = 2;
  planes.forEach((p, i) => { const k = p.n.dot(hint); if (k > best) { best = k; oi = i; } });
  planes.forEach((p, i) => { const k = p.n.dot(hint); if (i !== oi && k < worst) { worst = k; ii = i; } });
  if (worst > -0.3) ii = -1;
  let tNom = o.t;
  if (tNom === undefined) { let dep = 0; for (const p of P) dep = Math.max(dep, planes[oi].d - planes[oi].n.dot(p)); tNom = dep * 1000; }
  return new Solid({
    id: o.id, name: o.name || o.id, cn: o.cn || o.name || o.id, part: o.part || 'hull', planes, outerIdx: oi, innerIdx: ii,
    tNom, q: o.q === undefined ? 1 : o.q, qce: o.qce === undefined ? (o.q === undefined ? 1 : o.q) : o.qce, kind: o.kind || 'armor', group: o.group || 'hull',
    type: o.type || 'rolled', noVisual: !!o.noVisual, zim: o.zim !== false, era: !!o.era, noRico: !!o.noRico
  });
}

/** Ring of N plates around an axis (cupola, barrel...). `c` = base centre, `axis` direction (default +Y),
    r0/r1 = circumradius at base/top, h = length along the axis, o.phase = angular offset. */
function makeRingPlates(o) {
  const out = [];
  const N = o.n || 8, r0 = o.r0, r1 = o.r1 === undefined ? o.r0 : o.r1, h = o.h, ph = o.phase || 0;
  const axis = (o.axis || new Vector3(0, 1, 0)).clone().normalize();
  const [u, v] = perpBasis(axis);
  const p = (i, rr, y) => o.c.clone().addScaledVector(u, Math.cos(i / N * TAU + ph) * rr).addScaledVector(v, Math.sin(i / N * TAU + ph) * rr).addScaledVector(axis, y);
  for (let i = 0; i < N; i++) {
    const pts = [p(i, r0, 0), p(i + 1, r0, 0), p(i + 1, r1, h), p(i, r1, h)];
    const s = makePlate(Object.assign({}, o, { id: o.id + '_' + i, name: o.name + ' ' + (i + 1), cn: (o.cn || o.name) + ' ' + (i + 1), pts, ref: o.c.clone().addScaledVector(axis, h * 0.5) }));
    // the round part these facets approximate (battle-damage marks wrap around it): r0/r1 = circumradius; o.vis 'circum' = the visible surface is the circumscribed cylinder, default 'apothem' = the facet faces
    s.ring = { c: o.c.clone(), axis: axis.clone(), r0, r1, h, n: N, vis: o.vis || 'apothem' };
    out.push(s);
  }
  return out;
}

/* --------------------- geometry generation from Solids ---------------------- */
const UVS = 0.125, UVO = 0.5;
function boxUVFor(p, n, out, k) {
  const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
  let u, v;
  if (ay >= ax && ay >= az) { u = p.x; v = p.z; if (n.y < 0) { u += 3.1; v += 1.7; } }
  else if (ax >= az) { u = p.z; v = p.y; if (n.x < 0) { u += 5.3; v += 2.9; } else { u += 0.37; v += 0.12; } }
  else { u = p.x; v = p.y; if (n.z < 0) { u += 7.7; v += 4.3; } else { u += 0.71; v += 0.55; } }
  out[k] = u * UVS + UVO; out[k + 1] = v * UVS + UVO;
}

/** non-indexed BufferGeometry with the attributes the paint shader expects */
function solidGeometry(solid) {
  const pos = [], nor = [], uv = [], ea = [], eb = [], fc = [], ar = [];
  const tmp = [0, 0];
  for (const f of solid.faces) {
    const pl = solid.planes[f.plane];
    const kind = f.plane === solid.outerIdx ? 0 : (f.plane === solid.innerIdx ? 2 : 1);
    const poly = f.poly;
    // orient CCW about the plane normal
    const nn = polyNormal(poly);
    if (nn.dot(pl.n) < 0) poly.reverse();
    const m = poly.length;
    // inward edge distances per vertex (only for paint faces)
    const dist = poly.map(() => new Array(8).fill(99));
    if (kind === 0) {
      for (let k = 0; k < m && k < 8; k++) {
        const a = poly[k], b = poly[(k + 1) % m];
        const e = b.clone().sub(a).normalize();
        const inw = new Vector3().crossVectors(pl.n, e).normalize();
        for (let j = 0; j < m; j++) dist[j][k] = Math.max(0, inw.dot(poly[j].clone().sub(a)));
      }
    }
    for (let i = 1; i < m - 1; i++) {
      for (const j of [0, i, i + 1]) {
        const p = poly[j];
        pos.push(p.x, p.y, p.z); nor.push(pl.n.x, pl.n.y, pl.n.z);
        boxUVFor(p, pl.n, tmp, 0); uv.push(tmp[0], tmp[1]);
        ea.push(dist[j][0], dist[j][1], dist[j][2], dist[j][3]);
        eb.push(dist[j][4], dist[j][5], dist[j][6], dist[j][7]);
        fc.push(kind); ar.push(kind === 0 ? solid.tNom * solid.q : 0);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('aEdgeA', new Float32BufferAttribute(ea, 4));
  g.setAttribute('aEdgeB', new Float32BufferAttribute(eb, 4));
  g.setAttribute('aFace', new Float32BufferAttribute(fc, 1));
  g.setAttribute('aArmor', new Float32BufferAttribute(ar, 1));
  return g;
}

/** give an arbitrary geometry the paint-shader attributes (detail paint, no seams) with box-projected UV */
function paintify(geo, faceKind = 3) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position, nor = g.attributes.normal, N = pos.count;
  const uv = new Float32Array(N * 2), tmp = [0, 0], p = new Vector3(), n = new Vector3();
  for (let i = 0; i < N; i += 3) {
    // face normal from triangle
    const a = new Vector3().fromBufferAttribute(pos, i), b = new Vector3().fromBufferAttribute(pos, i + 1), c = new Vector3().fromBufferAttribute(pos, i + 2);
    n.crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
    for (let k = 0; k < 3; k++) { p.fromBufferAttribute(pos, i + k); boxUVFor(p, n, tmp, 0); uv[(i + k) * 2] = tmp[0]; uv[(i + k) * 2 + 1] = tmp[1]; }
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('aEdgeA', new BufferAttribute(new Float32Array(N * 4).fill(99), 4));
  g.setAttribute('aEdgeB', new BufferAttribute(new Float32Array(N * 4).fill(99), 4));
  g.setAttribute('aFace', new BufferAttribute(new Float32Array(N).fill(faceKind), 1));
  g.setAttribute('aArmor', new BufferAttribute(new Float32Array(N), 1));
  return g;
}

/** thin line segments outlining a Solid (for X-ray) in its local frame */
function solidEdges(solid, out, seen) {
  for (const f of solid.faces) {
    const p = f.poly;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      const ka = a.x.toFixed(3) + ',' + a.y.toFixed(3) + ',' + a.z.toFixed(3), kb = b.x.toFixed(3) + ',' + b.y.toFixed(3) + ',' + b.z.toFixed(3);
      const key = ka < kb ? ka + '|' + kb : kb + '|' + ka;
      if (seen.has(key)) continue; seen.add(key);
      out.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
}

/* ------------------------------ breakable attachments: registry ------------------------------ */
/* Everything that is bolted ON the armour (lamps, boxes, side screens, nets, sights, hinges ...) is an ATTACHMENT: a named set of triangles that 75_breakage.js can bend, tear apart or blow off.
   A detail builder brackets the b.add() calls of ONE physical item with   b.tag(id, { cn, kind, ... });  ...  b.tag();   (tagging the same id again continues the item).
   Geometry that is added while no tag is active is part of the vehicle's structure and never breaks.  Fields:
     cn     Chinese name for the event log            kind   how it breaks, see BR_KIND in 75_breakage.js: sheet box tube bar lamp optic net rope fabric rubber whip heavy
     solids ids of ballistic solids that belong to the item ('*' = L / R in a mirrored batch): they are hidden / switched off together with it
     mount  optional [[x, y, z, r], ...] spheres (part frame) where it is fixed; default: wherever it touches the armour
   Meshes that do not go through a Batch are added with attMesh(id, mesh). */
const ATT = { defs: new Map(), meshes: [] };
function attDef(id, o) { let a = ATT.defs.get(id); if (!a) { a = { id, cn: id, kind: 'sheet' }; ATT.defs.set(id, a); } if (o) Object.assign(a, o); return a; }
function attMesh(id, mesh, o) { if (o) attDef(id, o); ATT.meshes.push({ id, mesh }); return mesh; }
/** vertex ranges of the tagged geometries inside their merged mesh: [{att, start, count}], neighbours with the same tag joined */
function attPieces(list) {
  const out = []; let off = 0;
  for (const g of list) {
    const n = g.attributes.position.count, last = out[out.length - 1];
    if (g._att) { if (last && last.att === g._att && last.start + last.count === off) last.count += n; else out.push({ att: g._att, start: off, count: n }); }
    off += n;
  }
  return out;
}

/* ------------------------------ merge batcher ------------------------------- */
class Batch {
  constructor() { this.map = new Map(); this.att = null; }
  /** start (id) / end (no argument) a breakable attachment, see above */
  tag(id, o) { this.att = id ? attDef(id, o).id : null; return this; }
  /** bookmark of what has been added so far; since(mark) = the geometries added after it, shift(mark, v) moves them (to seat a fitting as one piece) */
  mark() { const m = new Map(); for (const [k, l] of this.map) m.set(k, l.length); return m; }
  since(m) { const out = []; for (const [k, l] of this.map) for (let i = m.get(k) || 0; i < l.length; i++) out.push(l[i]); return out; }
  shift(m, v) { for (const g of this.since(m)) g.translate(v.x, v.y, v.z); return this; }
  /** key = material key in MAT; geometry is copied, transformed by matrix */
  add(key, geo, matrix, opts) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (key === 'paint') g = paintify(g, opts && opts.faceKind !== undefined ? opts.faceKind : 3);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aEdgeA', 'aEdgeB', 'aFace', 'aArmor'].includes(name)) g.deleteAttribute(name);
    if (!this.map.has(key)) this.map.set(key, []);
    g._att = this.att;
    this.map.get(key).push(g);
    return this;
  }
  build(parent, opts = {}) {
    const meshes = [];
    for (const [key, list] of this.map) {
      if (!list.length) continue;
      const merged = list.length === 1 ? list[0] : THREE.mergeGeometries(list, false);
      merged.computeBoundingSphere(); merged.computeBoundingBox();
      const m = new Mesh(merged, MAT[key]);
      m.castShadow = opts.cast !== false; m.receiveShadow = true; m.name = (opts.name || 'batch') + ':' + key;
      const pc = attPieces(list); if (pc.length) m.userData.pieces = pc;
      parent.add(m); meshes.push(m);
    }
    return meshes;
  }
}

/* small shape helpers used by detail builders */
function lathe(profile, seg = 24) { return new LatheGeometry(profile.map(p => new Vector2(p[0], p[1])), seg); }
function extrudeShape(points, depth, bevel = 0) {
  const s = new T.Shape(); points.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  g.translate(0, 0, -depth / 2); return g;
}
function tubeAlong(points, radius, seg = 64, radial = 6, closed = false) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)), closed, 'catmullrom', 0.5);
  return new TubeGeometry(curve, seg, radius, radial, closed);
}

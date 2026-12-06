'use strict';
/* ============================================================================
   41_tank_build.js : builds the visible T-90M (plates, ERA bricks, hatches, optics,
   running gear, tracks, gun) as a scene graph  root > hull > turret > gun
   ============================================================================ */
const TANK = {
  root: null, hull: null, turret: null, gun: null, interior: null,
  solids: [], solidById: {}, modules: [], moduleById: {}, edgeLines: [], decals: [], eraMeshes: {}, eraSolids: [],
  turretYaw: 0, gunElev: 0, hullYaw: 0, hullPitch: 0
};
const RD = (d) => d * DEG;
const ZERO_M = new Matrix4().makeScale(0, 0, 0);

/* ---- detail helpers (all add to a Batch) ---- */
const dBox = (b, key, w, h2, d, x, y, z, rx = 0, ry = 0, rz = 0) => b.add(key, new BoxGeometry(w, h2, d), M4(x, y, z, rx, ry, rz));
const dCyl = (b, key, rt, rb, h2, x, y, z, rx = 0, ry = 0, rz = 0, seg = 14) => b.add(key, new CylinderGeometry(rt, rb, h2, seg), M4(x, y, z, rx, ry, rz));
const dSph = (b, key, r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 14) => b.add(key, new SphereGeometry(r, seg, Math.max(6, seg >> 1)), M4(x, y, z, 0, 0, 0, sx, sy, sz));
const dTor = (b, key, R, r, x, y, z, rx = 0, ry = 0, rz = 0, seg = 16) => b.add(key, new TorusGeometry(R, r, 8, seg), M4(x, y, z, rx, ry, rz));
const dBolt = (b, x, y, z, rx, ry, rz, r = 0.013) => b.add('steel', new CylinderGeometry(r, r, 0.012, 6), M4(x, y, z, rx, ry, rz));

function instanced(geo, mat, matrices, parent, cast = true) {
  const im = new InstancedMesh(geo, mat, matrices.length);
  matrices.forEach((m, i) => im.setMatrixAt(i, m));
  im.instanceMatrix.needsUpdate = true; im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false;
  parent.add(im); return im;
}
function mergeKey(list) { return THREE.mergeGeometries(list.map(g => (g.index ? g.toNonIndexed() : g)), false); }

/** Visible ERA brick (unit orientation: width along +X, height along +Y, thickness along +Z = outward normal; centred on the brick).
    style 'relikt': flat cassette with a rear mounting flange, a raised cover plate and corner bolts. */
function eraBrickGeometry(w, h, t, style = 'relikt') {
  if (ERA_STYLES[style]) return ERA_STYLES[style](w, h, t);
  const parts = [];
  const bx = (sx, sy, sz, x, y, z) => { const g = new BoxGeometry(sx, sy, sz); g.translate(x, y, z); parts.push(g); };
  bx(w, h, t, 0, 0, 0);                                           // body
  bx(w + 0.016, h + 0.016, 0.008, 0, 0, -t / 2 + 0.004);          // rear flange / mounting frame
  bx(w - 0.034, h - 0.034, 0.006, 0, 0, t / 2 + 0.003);           // raised cover plate
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const g = new CylinderGeometry(0.0085, 0.0085, 0.008, 6); g.rotateX(PI / 2); g.translate(sx * (w / 2 - 0.02), sy * (h / 2 - 0.02), t / 2 + 0.006); parts.push(g);
  }
  return mergeKey(parts);
}

/* smooth extruded profile along X (gun shield) */
function extrudeProfileX(prof, x0, x1) {
  const n = prof.length, pos = [], nor = [];
  const cz = prof.reduce((s, p) => s + p[0], 0) / n, cy = prof.reduce((s, p) => s + p[1], 0) / n;
  const segN = [];
  for (let i = 0; i < n; i++) {
    const a = prof[i], b = prof[(i + 1) % n]; let dz = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dz, dy); dz /= l; dy /= l;
    let nz = dy, ny = -dz; const mz = (a[0] + b[0]) / 2 - cz, my = (a[1] + b[1]) / 2 - cy;
    if (nz * mz + ny * my < 0) { nz = -nz; ny = -ny; } segN.push([nz, ny]);
  }
  const vn = (i) => {
    if (i === 0) return segN[0]; if (i === n - 1) return segN[n - 2];
    const a = segN[i - 1], b = segN[i]; const z = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(z, y); return [z / l, y / l];
  };
  const tri = (A, B, C, nA, nB, nC, nOut) => {
    const ab = B.clone().sub(A), ac = C.clone().sub(A); const c = ab.cross(ac);
    if (nOut && c.dot(nOut) < 0) { [B, C] = [C, B]; [nB, nC] = [nC, nB]; }
    for (const [p, q] of [[A, nA], [B, nB], [C, nC]]) { pos.push(p.x, p.y, p.z); nor.push(q.x, q.y, q.z); }
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, closing = j === 0;
    const a = prof[i], b = prof[j];
    const na = closing ? v3(0, segN[i][1], segN[i][0]) : v3(0, vn(i)[1], vn(i)[0]);
    const nb = closing ? na : v3(0, vn(j)[1], vn(j)[0]);
    const A0 = v3(x0, a[1], a[0]), A1 = v3(x1, a[1], a[0]), B0 = v3(x0, b[1], b[0]), B1 = v3(x1, b[1], b[0]);
    const nOut = v3(0, segN[i][1], segN[i][0]);
    tri(A0, A1, B1, na, na, nb, nOut); tri(A0, B1, B0, na, nb, nb, nOut);
  }
  for (const [x, sgn] of [[x0, -1], [x1, 1]]) {
    const nn = v3(sgn, 0, 0);
    for (let i = 1; i < n - 1; i++) tri(v3(x, prof[0][1], prof[0][0]), v3(x, prof[i][1], prof[i][0]), v3(x, prof[i + 1][1], prof[i + 1][0]), nn, nn, nn, nn);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  return g;
}

/* ============================================================================ */
function buildTank(renderer) {
  const root = TANK.root = new Group(); root.name = 'tank';
  const hull = TANK.hull = new Group(); hull.name = 'hull'; root.add(hull);
  const turret = TANK.turret = new Group(); turret.name = 'turret'; hull.add(turret);
  turret.position.set(0, TK.YR + 0.003, TK.RZ);
  const gun = TANK.gun = new Group(); gun.name = 'gun'; turret.add(gun);
  gun.position.copy(TK.TRUN);
  const parts = { hull, turret, gun };

  /* ---- armour solids + meshes ---- */
  const solids = buildArmorSolids();
  for (const s of solids) {
    s.partObj = parts[s.part];
    TANK.solids.push(s); TANK.solidById[s.id] = s;
    if (!s.noVisual) {
      const m = new Mesh(solidGeometry(s), MAT.paint);
      m.castShadow = m.receiveShadow = true; m.name = 'plate:' + s.id;
      s.partObj.add(m); s.mesh = m; m.userData.solid = s;
    }
  }
  /* ---- reactive armour bricks: one InstancedMesh per part and per brick size/style (TANK.eraMeshes[part] is a Group holding them) ---- */
  for (const part of ['hull', 'turret']) {
    const list = solids.filter(s => s.era && s.part === part);
    if (!list.length) continue;
    const grp = new Group(); grp.name = 'era:' + part; parts[part].add(grp);
    const byKey = new Map();
    for (const s of list) { const k = s.eraStyle + '|' + s.eraSize.map(v => v.toFixed(3)).join('x'); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(s); }
    for (const [k, arr] of byKey) {
      const [w, hh, t] = arr[0].eraSize;
      const eg = eraBrickGeometry(w, hh, t, arr[0].eraStyle);       // a custom style may set eg.userData.matKey = 'paint' (+ paintify(geo)) to be drawn with another material than MAT.era
      const im = new InstancedMesh(eg, (eg.userData && eg.userData.matKey && MAT[eg.userData.matKey]) || MAT.era, arr.length);
      arr.forEach((s, i) => { im.setMatrixAt(i, s.eraM); s.eraMesh = im; s.eraIdx = i; TANK.eraSolids.push(s); });
      im.instanceMatrix.needsUpdate = true; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; im.name = 'era:' + part + ':' + k;
      grp.add(im);
    }
    TANK.eraMeshes[part] = grp;
  }

  const bH = new Batch(), bT = new Batch(), bG = new Batch();
  buildHullDetails(bH, hull);
  buildTurretDetails(bT, turret);
  buildTurretEquipment(bT, turret);
  buildGunDetails(bG, gun);
  bH.build(hull, { name: 'hullDetail' }); bT.build(turret, { name: 'turretDetail' }); bG.build(gun, { name: 'gunDetail' });
  buildRunningGear(hull);
  buildMarkings();
  /* side-screen mounting rails (the screens themselves are plates created disabled) */
  const skirtRail = TANK.skirtRail = buildSkirtRails(hull); skirtRail.visible = false;
  brRegister();                                                   // everything that can be bent, torn or blown off (75_breakage.js)
  TANK.eraOn = true; TANK.skirtsOn = true; refreshToggles();      // the real vehicle carries its side screens: default ON (UI check-box #cSkirt starts checked)

  /* ---- X-ray outline lines ---- */
  const lines = { hull: [], turret: [], gun: [] }, seen = { hull: new Set(), turret: new Set(), gun: new Set() };
  for (const s of solids) { if (s.kind === 'soft' || s.era || s.id.startsWith('barrel')) continue; solidEdges(s, lines[s.part], seen[s.part]); }
  for (const k of Object.keys(lines)) {
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(lines[k], 3));
    const ls = new LineSegments(g, MAT.edge); ls.frustumCulled = false; ls.renderOrder = 5; ls.name = 'xedges:' + k;
    parts[k].add(ls); TANK.edgeLines.push(ls);
  }
  TANK.root.updateMatrixWorld(true);
  updateSolidsWorld();
  return TANK;
}

/* Display toggles.  A solid flagged `skirt` (side-screen plates AND ERA bricks mounted on the screens) exists only while the screens are on;
   an ERA brick exists only while ERA is on.  Disabled solids are skipped by every ray test; their visuals are hidden / zero-scaled. */
function refreshToggles() {
  const eraOn = TANK.eraOn !== false, skOn = !!TANK.skirtsOn;
  const touched = new Set();
  for (const s of TANK.solids) {
    if (s.era) {
      const on = eraOn && (!s.skirt || skOn); s.disabled = !on || !!s.blown;                         // blown / eraHide: 75_breakage.js (the tile has fired or was torn off / a wreck is shown instead)
      if (s.eraMesh) { s.eraMesh.setMatrixAt(s.eraIdx, on && !s.eraHide ? s.eraM : ZERO_M); touched.add(s.eraMesh); }
    } else if (s.skirt) { s.disabled = !skOn || !!s.blown; if (s.mesh) s.mesh.visible = skOn && !s.mesh.userData.brHide; }
    else if (s.blown !== undefined) s.disabled = !!s.blown;                                          // a fitting with its own ballistic solid (fender box, smoke launchers ...) that was blown off
  }
  touched.forEach(m => (m.instanceMatrix.needsUpdate = true));
  if (TANK.skirtRail) TANK.skirtRail.visible = skOn;
  for (const d of TANK.decals) { const u = d.userData && d.userData.decal; if (u) d.position.copy(u.p0).addScaledVector(u.n, eraOn ? u.lift : 0); }   // number decal rides on top of the ERA cover panels
}
function setSkirts(on) { TANK.skirtsOn = !!on; refreshToggles(); }
function setEraEnabled(on) { TANK.eraOn = !!on; refreshToggles(); for (const k in TANK.eraMeshes) TANK.eraMeshes[k].visible = !!on; }
function setEraBlown(solid, blown) {
  if (!solid.eraMesh) return;
  solid.eraMesh.setMatrixAt(solid.eraIdx, blown || TANK.eraOn === false || (solid.skirt && !TANK.skirtsOn) ? ZERO_M : solid.eraM); solid.eraMesh.instanceMatrix.needsUpdate = true;
}
function updateSolidsWorld() {
  TANK.root.updateMatrixWorld(true);
  for (const s of TANK.solids) s.updateWorld(s.partObj.matrixWorld);
}

/* ============================================================================
   MARKINGS : tactical number decals on the turret sides (placed automatically on the largest side plates)
   ============================================================================ */
function buildMarkings() {
  const tex = makeNumberDecal('245');
  const mat = new MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const sgn of [1, -1]) {
    let best = null, bestA = 0;
    for (const s of TANK.solids) {
      if (s.part !== 'turret' || s.era || s.noVisual || s.group !== 'turretSide' || !s.faces.length) continue;
      const f = s.outerFace(); if (!f) continue;
      const n = s.planes[s.outerIdx].n; if (n.x * sgn < 0.6) continue;           // faces the requested side
      const a = polyArea(f.poly) * (1 - Math.abs(n.y)); if (a > bestA) { bestA = a; best = s; }
    }
    if (!best) continue;
    const poly = best.outerFace().poly, c = polyCentroid(poly), n = best.planes[best.outerIdx].n.clone();
    const up = new Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize();
    const right = new Vector3().crossVectors(up, n).normalize();
    const mesh = new Mesh(new PlaneGeometry(0.58, 0.29), mat);
    mesh.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, up, n));
    mesh.position.copy(c).addScaledVector(n, 0.004).add(new Vector3(0, 0.02, 0));
    mesh.userData.decal = { p0: mesh.position.clone(), n: n.clone(), lift: best.decalOffset || 0 };   // lift = extra standoff while ERA cover panels are fitted (see refreshToggles)
    mesh.renderOrder = 2; TANK.turret.add(mesh); TANK.decals.push(mesh);
  }
}

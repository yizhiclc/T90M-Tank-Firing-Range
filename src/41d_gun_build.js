'use strict';
/* ============================================================================
   41d_gun_build.js : visible GUN geometry  [OWNER: gun + equipment builder, prefix gq]
   Contract: function buildGunDetails(b, gun)   (GUN frame: origin = trunnion TK.TRUN, +Z along the bore, pitches about X)
   125 mm 2A46M-5: collar flange + gasket, thermal sleeve A/B with clamp rings, bore evacuator, exposed tube, ring, muzzle clamp
   ring + muzzle reference device, bore; fabric boot (SkinnedMesh: front ring rides on the gun, rear edge fixed to the turret).
   Profile = SPEC_TURRET B.2 (turret z - 0.90 = gun z).  Shared helpers for the equipment files (gq*) live here too.
   ============================================================================ */

/* ---------- shared helpers (gun + equipment) ---------- */
/** material key with fallback, checked at call time (materials agent may add mtSleeve / mtLens ...) */
function gqKey(want, fallback) { return MAT[want] ? want : fallback; }
/** my own materials (created lazily, registered for the X-ray hologram) */
function gqMats() {
  if (MAT.gqGlass) return;
  MAT.gqGlass = registerXray(new MeshStandardMaterial({ color: 0x34446a, roughness: 0.08, metalness: 0.35, envMapIntensity: 1.8 }), 0.85);
  MAT.gqBore = (() => { const m = new MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.6, metalness: 0.5, envMapIntensity: 0.3 }); m.onBeforeCompile = mtPatchBore; m.customProgramCacheKey = () => 'gqBoreCut'; return registerXray(m, 0.85); })();   // a shot hole through the barrel cuts the bore wall too
  MAT.gqBoreTube = (() => { const m = new MeshStandardMaterial({ color: 0x050505, roughness: 0.85, metalness: 0.15, envMapIntensity: 0.05 }); m.onBeforeCompile = mtPatchBore; m.customProgramCacheKey = () => 'gqBoreCut'; return registerXray(m, 0.85); })();   // inside of the 125 mm tube: little sky reaches in
  // rubber-cloth boot, painted over with the tank (photos 066 / 2612 / 171): preset colour, darker (a fixed #3f4434 rendered beige)
  // + rubber-cloth weave relief (Tex.weaveN; boot UVs run 3 x around, 1.5 x along) so the creases read as cloth, not as a smooth casting
  MAT.gqBoot = registerXray(tuPaintTint(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0.0, envMapIntensity: 0.18, side: DoubleSide,
    normalMap: nTex(Tex.weaveN, 5), normalScale: new Vector2(0.7, 0.7) }), 0.74), 0.85);
  // rubber caps (smoke tubes, lenses): dark slate (photos 2610 / 061: #1f2326 .. dark blue-grey); 0x2a2d45 + env 0.5 rendered lavender
  MAT.gqCap = registerXray(new MeshStandardMaterial({ color: 0x272b3a, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.22 }), 0.85);
  MAT.gqOrange = registerXray(new MeshStandardMaterial({ color: 0xd8601c, roughness: 0.6, metalness: 0.0 }), 0.85);
  MAT.gqRed = registerXray(new MeshStandardMaterial({ color: 0x9a0d0d, roughness: 0.25, metalness: 0.1, emissive: 0x200000 }), 0.85);
}
const gqGlassKey = () => gqKey('mtLens', 'gqGlass');
const gqSleeveKey = () => gqKey('mtSleeve', 'paint');
/** lathe about the Z axis from [[r, z], ...] (z increasing = forward) */
function gqLatheZ(prof, seg = 40) {
  const g = new LatheGeometry(prof.map(p => new Vector2(Math.max(p[0], 1e-4), p[1])), seg);
  g.rotateX(PI / 2);                 // lathe axis Y -> Z
  return g;
}
/** chamfered box of exact outer size w x h x d (bevel c) centred at origin */
function gqBevBox(w, h, d, c = 0.006) {
  c = Math.min(c, w * 0.3, h * 0.3, d * 0.3);
  const s = new T.Shape(), x = w / 2 - c, y = h / 2 - c;
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: d - 2 * c, bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelSegments: 1 });
  g.translate(0, 0, -(d - 2 * c) / 2); return g;
}
/** prism from a 2D outline in the (a, b) plane, extruded along the third axis.  plane 'zy' = outline (z, y), extruded along X
    (side profiles); 'xz' = plan outline (x, z), extruded along Y; 'xy' = front outline, extruded along Z.  Centred on the extrusion axis. */
function gqPrism(pts, depth, plane = 'zy', c = 0.004) {
  const s = new T.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath();
  const dd = Math.max(depth - 2 * c, 0.001);
  const g = new T.ExtrudeGeometry(s, { depth: dd, bevelEnabled: c > 0, bevelThickness: c, bevelSize: c * 0.7, bevelSegments: 1 });
  g.translate(0, 0, -dd / 2);
  if (plane === 'zy') g.applyMatrix4(new Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));      // (a,b,c) -> (x=c, y=b, z=a)
  else if (plane === 'xz') g.applyMatrix4(new Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1)); // (a,b,c) -> (x=a, y=c, z=b)
  // fix winding when the mapping mirrors (determinant -1)
  if (plane === 'zy' || plane === 'xz') gqFlip(g);
  return g;
}
function gqFlip(g) {
  if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.index.needsUpdate = true; }
  else { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k]; if (!a) continue; for (let c = 0; c < a.itemSize; c++) { const t = a.getComponent(i + 1, c); a.setComponent(i + 1, c, a.getComponent(i + 2, c)); a.setComponent(i + 2, c, t); } } }
  g.computeVertexNormals(); return g;
}
/** faceted convex hull of points [[x,y,z],...] as a flat-shaded BufferGeometry (uses the armour-solid code, never enters TANK.solids) */
function gqHullGeo(pts) {
  const s = makeSolidFromPoints({ id: 'gq_tmp', pts: pts.map(p => new Vector3(...p)), noVisual: true });
  const g = solidGeometry(s); for (const k of ['aEdgeA', 'aEdgeB', 'aFace', 'aArmor']) g.deleteAttribute(k);
  return g;
}
/** cylinder from point A to point B (arrays [x,y,z]) */
function gqCylAB(b, key, A, B, r0, r1 = r0, seg = 10) {
  const a = new Vector3(...A), c = new Vector3(...B), d = c.clone().sub(a), L = d.length();
  const g = new CylinderGeometry(r1, r0, L, seg); const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
  b.add(key, g, new Matrix4().compose(a.clone().add(c).multiplyScalar(0.5), q, new Vector3(1, 1, 1)));
}
/** hex bolt head + washer, axis = (nx,ny,nz) at point p */
const gqBoltGeo = (() => { let g = null; return () => g || (g = mergeKey([new CylinderGeometry(0.0095, 0.0095, 0.009, 6).translate(0, 0.0045, 0), new CylinderGeometry(0.013, 0.013, 0.002, 10).translate(0, 0.001, 0)])); })();
function gqBolt(b, key, p, n, s = 1) {
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...n).normalize());
  b.add(key, gqBoltGeo(), new Matrix4().compose(new Vector3(...p), q, new Vector3(s, s, s)));
}

/* ---------- gun constants (gun frame z = turret z - 0.90) ---------- */
const gqGUN = {
  zMuzzle: 4.676, rBore: 0.0625,
  // gun-ring front face: in the slot just BEHIND the mantlet halves' inner edges (photos 066 / 2612 / 171 / T-90M_23), 1.2 cm clear of their
  // back face where it overlaps the ring's rim (|x| 0.13, y -0.075 ... +0.075); both ride on the gun (2026-12-06: 0.266, was 0.445)
  zFlange: TU.mtBack(0.13, -0.075) - 0.012,
  rFlange: 0.150,                 // Ø0.30 bolted gun ring - hardly wider than the Ø0.236 sleeve (was Ø0.43, read off as twice the barrel)
  rSleeve: 0.118
};

/* revolved barrel profiles [r, z] in the gun frame (z along the bore): thermal sleeve, bore evacuator, exposed tube (+ muzzle face) - shared with the battle-damage marks (gqBarrelRadius) */
const GQ_SLEEVE = [
  [0.090, 0.30], [0.117, 0.31], [0.118, 0.786], [0.1225, 0.790], [0.1225, 0.826], [0.1135, 0.832],
  [0.1125, 1.00], [0.1115, 1.20], [0.1105, 1.40], [0.1075, 1.605],
  [0.1075, 1.655], [0.1060, 1.80], [0.1030, 2.05], [0.1010, 2.30], [0.1000, 2.425], [0.0920, 2.44]];
const GQ_EVAC = [[0.0905, 2.50], [0.100, 2.515], [0.110, 2.535], [0.116, 2.56], [0.118, 2.59], [0.118, 3.22], [0.116, 3.255], [0.110, 3.285], [0.100, 3.31], [0.093, 3.33]];
const GQ_TUBE = [[0.0890, 3.30], [0.0930, 3.32], [0.0880, 3.92], [0.0880, 3.96], [0.0860, 3.965], [0.0785, 4.46], [0.0790, 4.49], [0.0860, 4.53], [0.0860, 4.66], [0.0835, gqGUN.zMuzzle], [gqGUN.rBore + 0.004, gqGUN.zMuzzle], [gqGUN.rBore, gqGUN.zMuzzle - 0.006]];
/** visible radius (m) of the barrel at gun-frame z: sleeve, clamp ring, evacuator and exposed tube joined into one piecewise-linear profile */
const GQ_BARREL_RZ = (() => {
  const L = [];
  for (const [r, z] of GQ_SLEEVE) if (z <= 2.31) L.push([z, r]);
  L.push([2.42, 0.1055], [2.52, 0.1055]);                          // clamp ring 2 over the sleeve end
  for (const [r, z] of GQ_EVAC) if (z >= 2.535) L.push([z, r]);
  for (const [r, z] of GQ_TUBE) if (z >= 3.32 && r > 0.07) L.push([z, r]);
  return L;
})();
function gqBarrelRadius(z) {
  const L = GQ_BARREL_RZ;
  if (z <= L[0][0]) return L[0][1];
  for (let i = 1; i < L.length; i++) if (z <= L[i][0]) { const a = L[i - 1], b = L[i], k = (z - a[0]) / Math.max(1e-6, b[0] - a[0]); return a[1] + (b[1] - a[1]) * k; }
  return L[L.length - 1][1];
}

function buildGunDetails(b, gun) {
  gqMats();
  const SK = gqSleeveKey(), TB = gqKey('mtBarrel', SK);
  const Z = gqGUN;
  /* ---- thermal sleeve A + B (one revolved profile, slight taper, stepped collar at turret z 1.70) ---- */
  b.add(SK, gqLatheZ(GQ_SLEEVE, 44), null);
  /* sleeve panel joints (thin dark grooves) + fastening screw rows along the top and both sides */
  for (const z of [1.10, 1.98]) b.add('darkSteel', new TorusGeometry(z < 1.6 ? 0.1118 : 0.1022, 0.0016, 4, 44), M4(0, 0, z));
  for (let z = 0.70; z < 2.40; z += 0.30) {        // drain / fastening holes along the top line (photos 066, 2612)
    const r = z < 0.83 ? 0.118 : z < 1.6 ? 0.112 - (z - 0.83) * 0.006 : 0.106 - (z - 1.65) * 0.0078;
    if (Math.abs(z - 1.63) < 0.05 || Math.abs(z - 0.81) < 0.04) continue;
    b.add('gqBore', new CylinderGeometry(0.0075, 0.0075, 0.004, 8), M4(0, r + 0.0005, z));
  }
  /* ---- clamp ring 1 (turret 2.51-2.55) and clamp ring 2 / sleeve end (turret 3.32-3.42) with T-bolt clamps ---- */
  const ring = (z0, z1, r, key = SK) => b.add(key, gqLatheZ([[r - 0.012, z0], [r, z0 + 0.004], [r, z1 - 0.004], [r - 0.012, z1]], 40), null);
  b.tag('gq_clampB', { cn: '热护套后卡箍', kind: 'sheet' }); ring(1.605, 1.655, 0.1105);
  b.tag(); ring(2.42, 2.52, 0.1055);                                // ring 2 bridges the 6 cm gap between sleeve and evacuator = part of the tube's skin, only its lug is an attachment
  for (const [z, r] of [[1.63, 0.1105], [2.47, 0.1055]]) {          // clamp lug (split block + bolt) on the left side, ~30 deg above horizontal
    if (z < 2) b.tag('gq_clampB'); else b.tag('gq_clampF', { cn: '热护套前卡箍锁扣', kind: 'heavy' });
    const a = PI * 0.17;
    b.add(SK, gqBevBox(0.030, 0.05, 0.040, 0.004), M4(Math.cos(a) * (r + 0.012), Math.sin(a) * (r + 0.012), z, 0, 0, a - PI / 2));
    b.add('darkSteel', new CylinderGeometry(0.006, 0.006, 0.07, 6), M4(Math.cos(a) * (r + 0.02), Math.sin(a) * (r + 0.02), z, 0, 0, a));
    for (const s of [-1, 1]) b.add('darkSteel', new CylinderGeometry(0.009, 0.009, 0.008, 6), M4(Math.cos(a) * (r + 0.02) + s * Math.cos(a + PI / 2) * 0.036, Math.sin(a) * (r + 0.02) + s * Math.sin(a + PI / 2) * 0.036, z, 0, 0, a));
  }
  b.tag();
  /* ---- bore evacuator (turret 3.42-4.20; rounded ends) with end bands ---- */
  b.add(SK, gqLatheZ(GQ_EVAC, 44), null);
  for (const z of [2.615, 3.195]) { b.tag(z < 3 ? 'gq_evBandB' : 'gq_evBandF', { cn: z < 3 ? '抽气装置后箍带' : '抽气装置前箍带', kind: 'sheet' }); ring(z - 0.014, z + 0.014, 0.1205); }
  b.tag();
  for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; b.add('darkSteel', new CylinderGeometry(0.0085, 0.0085, 0.006, 6), M4(Math.cos(a) * 0.121, Math.sin(a) * 0.121, 2.90, 0, 0, a - PI / 2)); }
  /* ---- exposed tube, ring, tube taper, muzzle clamp ring, muzzle end ---- */
  b.add(TB, gqLatheZ(GQ_TUBE, 40), null);
  b.tag('gq_tubeBand', { cn: '炮管箍环', kind: 'sheet' });
  ring(3.92, 3.96, 0.0905);
  b.tag('gq_muzClamp', { cn: '炮口卡箍', kind: 'heavy' });
  b.add(SK, gqLatheZ([[0.080, 4.476], [0.108, 4.48], [0.115, 4.49], [0.115, 4.525], [0.108, 4.532], [0.086, 4.536]], 40), null);   // muzzle clamp ring
  for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + PI / 4; b.add('darkSteel', new CylinderGeometry(0.008, 0.008, 0.006, 6), M4(Math.cos(a) * 0.116, Math.sin(a) * 0.116, 4.507, 0, 0, a - PI / 2)); }
  /* muzzle reference device on the clamp ring (small block + mirror window, faces rearward to the sight) */
  b.tag('gq_mrs', { cn: '炮口校正镜', kind: 'lamp', mount: [[0, 0.112, 4.505, 0.05]] });
  b.add(SK, gqBevBox(0.05, 0.045, 0.06, 0.005), M4(0, 0.134, 4.505));
  b.add(gqGlassKey(), new BoxGeometry(0.03, 0.022, 0.003), M4(0, 0.136, 4.474));
  b.add('darkSteel', new BoxGeometry(0.012, 0.03, 0.012), M4(0, 0.118, 4.505));
  b.tag();
  /* bore (black) */
  { const z0 = 0.30, z1 = Z.zMuzzle - 0.004, g = new CylinderGeometry(Z.rBore, Z.rBore, z1 - z0, 32, 4, true);
    const ix = g.index.array, nn = g.attributes.normal; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i));       // faces and smooth normals point INTO the bore
    g.rotateX(PI / 2); g.translate(0, 0, (z0 + z1) / 2);
    b.add('gqBoreTube', g, null);                                                                // inward-facing bore wall, breech end to muzzle
    b.add('gqBoreTube', new CircleGeometry(Z.rBore + 0.002, 24), M4(0, 0, z0, 0, 0, 0)); }        // breech face (looks forward, down the bore)
  /* ---- bolted gun ring in the shield slot (ring Ø0.30 x 40 mm, 20 bolts, rubber seal lip on the sleeve) ---- */
  b.tag('gq_collar', { cn: '炮盾螺栓压环', kind: 'heavy' });
  { const zF = Z.zFlange, rF = Z.rFlange;
    b.add(SK, gqLatheZ([[0.119, zF - 0.040], [rF - 0.004, zF - 0.040], [rF, zF - 0.036], [rF, zF - 0.005], [rF - 0.005, zF], [0.127, zF], [0.123, zF + 0.010], [0.119, zF + 0.012]], 56), null, { faceKind: 5 });
    b.add('rubber', gqLatheZ([[0.1185, zF + 0.012], [0.1232, zF + 0.014], [0.1212, zF + 0.024], [0.1185, zF + 0.026]], 36), null);   // seal lip
    for (let k = 0; k < 20; k++) { const a = (k + 0.5) / 20 * TAU; gqBolt(b, 'darkSteel', [Math.cos(a) * (rF - 0.0115), Math.sin(a) * (rF - 0.0115), zF], [0, 0, 1], 0.55); } }
  b.tag();
  /* pipe behind the flange into the beak (hidden mostly) */
  b.add(SK, gqLatheZ([[0.100, -0.10], [0.117, -0.09], [0.117, 0.32]], 32), null);
  /* ---- inside the turret (seen in X-ray): cradle, recoil cylinders, breech ring + block, guard ---- */
  // cradle + recoil cylinders end behind the beak core's front face (TU.COLLAR_Z) at every elevation: since the mantlet rides on the gun the
  // core face sits 0.27 further back and they used to show in the gap between the two
  b.add('gunBlue', gqLatheZ([[0.12, -0.55], [0.15, -0.53], [0.15, -0.12], [0.12, -0.10]], 24), null);   // cradle
  for (const s of [-1, 1]) b.add('gunBlue', new CylinderGeometry(0.045, 0.045, 0.58, 12), M4(s * 0.17, 0.10, -0.41, PI / 2));
  b.add('darkSteel', gqBevBox(0.42, 0.42, 0.62, 0.03), M4(0, 0, -1.02));                              // breech ring + vertical sliding block
  b.add('gunBlue', gqLatheZ([[0.10, -0.72], [0.10, -0.56]], 20), null);
  b.add('darkSteel', new BoxGeometry(0.60, 0.04, 0.9), M4(0, -0.30, -1.0));                            // recoil guard floor
  /* ---- the mantlet halves' fittings (cover plates, muzzle-reference box, coax port): they elevate with the gun (41ec) ---- */
  gqBuildMantlet(b);
  /* ---- fabric boot ---- */
  gqBuildBoot(gun);
}

/** Fabric (rubber-cloth) boot between the gun collar and the beak opening.  A SkinnedMesh with two bones: bone 0 rides on the
    gun (front ring around the barrel), bone 1 is fixed to the turret (rear edge on the beak's lower plane / ring plane), the
    rings in between blend linearly -> plausible over -6 ... +14 deg.  Folds are deterministic. */
function gqBuildBoot(gun) {
  const turret = gun.parent; if (!turret) return;
  let top = gun; while (top.parent) top = top.parent; top.updateMatrixWorld(true);
  const TR = TK.TRUN, NA = 96, NR = 48, rng = new RNG(4711);
  const fold = []; for (let i = 0; i < 9; i++) fold.push([rng.range(0.6, 1.4), rng.range(0, TAU), Math.round(rng.range(5, 11))]);
  // creases running from the ring down / out to the hem (photos 066 / 2612 / 171 / T-90M_23: the cloth hangs in a deep bag with many
  // radial creases and a few heavy horizontal sags, not a smooth funnel); twist tw lets them wander a little along the funnel
  const crease = []; for (let i = 0; i < 9; i++) crease.push([rng.range(0.5, 1.3), rng.range(0, TAU), Math.round(rng.range(11, 27)), rng.range(-0.5, 0.5)]);
  const pos = [], skinI = [], skinW = [], idx = [], uv = [];
  for (let j = 0; j <= NR; j++) {
    const t = j / NR;                                        // 0 = front ring (gun), 1 = rear edge (turret)
    for (let i = 0; i <= NA; i++) {
      // only the lower ~250 deg are cloth: the top of the barrel passes under the beak top plate
      const a = -PI / 2 + (i / NA - 0.5) * 1.40 * PI;          // angle around the barrel, -PI/2 = straight down
      const ca = Math.cos(a), sa = Math.sin(a), lo = Math.max(0, -sa);
      // front: circle r 0.124 around the barrel just behind the collar flange (gun z 0.45 = turret z 1.35)
      const rF = Math.max(0.122, gqGUN.rFlange - 0.03), fx = ca * rF, fy = TR.y + sa * rF, fz = TR.z + gqGUN.zFlange - 0.045;   // boot front edge clamped behind the gun ring
      // rear (turret-fixed): the gun-ring cavity between the shield halves' rear blocks, just in front of the core face (TU.COLLAR_Z), opening
      // downward and outward under the halves' pointed lower ends and down to the ring plane (photos 066 / 2612 / 171)
      const sq = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
      // squared U (review O5): flat bottom on the ring plane (y 0), sides at x +-0.27 up to y ~0.25, upper part inside the cavity (|x| 0.22, hidden in the blocks)
      const rx = sq(ca, 0.22) * (0.215 + 0.075 * smoothstep(0.0, 0.45, lo));   // the hem spreads wide on the roof under the plates' tips
      const ry = sa >= 0 ? TR.y + sa * 0.20 : TR.y + sq(sa, 0.35) * 0.277;
      const rz = TU.COLLAR_Z + 0.025 - 0.04 * lo;
      const s = smoothstep(0, 1, t);
      let x = lerp(fx, rx, s), y = lerp(fy, ry, s), z = lerp(fz, rz, Math.pow(t, 0.8));
      // slack cloth: hangs down as a bag and bulges forward in its lower middle (under the ring, between the plates: photos 066 / 2612),
      // but stays behind the plates' pointed tips at the sides (T-90M_23)
      const sg = Math.sin(PI * t), mid = 1 - Math.abs(ca);
      x += ca * sg * (0.02 + 0.07 * lo); y += sa * sg * 0.02 - sg * lo * (0.05 + 0.05 * mid); z += sg * lo * (0.08 + 0.17 * mid);
      // broad soft folds around the funnel
      let f = 0; for (const [amp, ph, k] of fold) f += amp * Math.sin(k * a + ph + t * 3.1 * amp);
      f = f / fold.length * 0.045 * Math.sin(PI * Math.min(1, t * 1.1)) + 0.018 * Math.sin(t * PI * 6 + a * 2) * sg;
      x += ca * f; y += sa * f; z += 0.016 * Math.sin(a * 7 + t * 9) * sg;
      // sharp radial creases (ridges and valleys from the ring to the hem), deepest in the slack lower bag
      let cr = 0; for (const [amp, ph, k, tw] of crease) cr += amp * Math.sin(k * (a + tw * t) + ph);
      cr = cr / crease.length; cr = Math.sign(cr) * Math.pow(Math.abs(cr), 0.75);          // sharpened ridges / valleys
      cr *= (0.012 + 0.040 * lo) * Math.pow(sg, 0.6);
      x += ca * cr; y += sa * cr; z += cr * 0.6 * lo;
      // heavy horizontal sags: 4 deep ring folds, sharp at the bottom of each sag (|sin|^0.45), deeper in the lower part
      const pl = Math.pow(Math.abs(Math.sin(t * PI * 4 + 0.4 * Math.sin(a * 3))), 0.45) * sg * (0.014 + 0.036 * lo);
      x += ca * pl; y += sa * pl - pl * 0.5 * lo; z += pl * 0.5 * lo;
      x = clamp(x, -0.30, 0.30); y = Math.max(y, -0.035);                      // stay between the shield halves / above the hull roof
      pos.push(x - TR.x, y - TR.y, z - TR.z);                 // mesh is a child of the gun (bind pose: elevation 0)
      const wg = 1 - smoothstep(0.05, 0.95, t);
      skinI.push(0, 1, 0, 0); skinW.push(wg, 1 - wg, 0, 0);
      uv.push(i / NA * 3, t * 1.5);
    }
  }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, c = a + NA + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4)); g.setAttribute('skinWeight', new Float32BufferAttribute(skinW, 4));
  g.setIndex(idx); g.computeVertexNormals();
  const boneG = new THREE.Bone(), boneT = new THREE.Bone(); boneG.name = 'gqBootBoneGun'; boneT.name = 'gqBootBoneTurret';
  gun.add(boneG); turret.add(boneT); boneT.position.copy(TR);
  top.updateMatrixWorld(true);
  const m = new THREE.SkinnedMesh(g, MAT.gqBoot); m.name = 'gqBoot'; m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
  gun.add(m); top.updateMatrixWorld(true);
  m.bind(new THREE.Skeleton([boneG, boneT]));
}

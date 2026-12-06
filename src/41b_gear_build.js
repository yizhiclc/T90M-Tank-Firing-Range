'use strict';
/* ============================================================================
   41b_gear_build.js : RUNNING GEAR (road wheels, track, sprocket, idler + crank, return rollers, swing arms, dampers)
                       + SIDE-SCREEN details (hinges, latches, rubber parts, rear slat grille, inspection flap)   [OWNER: running-gear builder, prefix gr]
   Contract:
     function buildRunningGear(hull)   builds wheels/tracks/suspension into the hull Group (HULL frame).
     function buildSkirtRails(hull)    adds and returns a Group with everything that exists only while the side screens are ON.
   Everything is modelled for the LEFT side (x > 0) and mirrored (geometry mirrored + winding flipped, so no negative-determinant
   matrices) for the right side.  Datums: GR (40b_gear_data.js).
   ============================================================================ */

/** mirror a geometry x -> -x and flip the triangle winding (returns a new non-indexed geometry) */
function grMirrorGeo(g) {
  const m = g.index ? g.toNonIndexed() : g.clone();
  m.applyMatrix4(new Matrix4().makeScale(-1, 1, 1));
  for (const name in m.attributes) {
    const a = m.attributes[name], k = a.itemSize, arr = a.array;
    for (let i = 0; i + 2 < a.count; i += 3) for (let j = 0; j < k; j++) { const p = (i + 1) * k + j, q = (i + 2) * k + j, t = arr[p]; arr[p] = arr[q]; arr[q] = t; }
    a.needsUpdate = true;
  }
  return m;
}
const GR_SX = new Matrix4().makeScale(-1, 1, 1);
/** build a Batch twice: as is (left) and mirrored (right) */
function grBuildMirrored(b, parent, name, cast = true, sides = 'LR') {
  for (const [key, list] of b.map) {
    if (!list.length) continue;
    const merged = list.length === 1 ? list[0] : THREE.mergeGeometries(list, false);
    const out = []; if (sides.includes('L')) out.push([merged, 'L']); if (sides.includes('R')) out.push([grMirrorGeo(merged), 'R']);
    for (const [g, sd] of out) {
      g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new Mesh(g, MAT[key]); m.castShadow = cast; m.receiveShadow = true; m.name = name + sd + ':' + key; parent.add(m);
      const pc = attPieces(list); if (pc.length) m.userData.pieces = pc.map(p => ({ att: grAttSide(p.att, sd), start: p.start, count: p.count }));
    }
  }
}
/** breakable attachment of a mirrored batch: tag 'x' -> 'x_L' and 'x_R' ('*' in its solid ids = the side letter) */
function grAttSide(id, sd) {
  const d = ATT.defs.get(id), k = id + '_' + sd; if (ATT.defs.has(k)) return k;
  attDef(k, Object.assign({}, d, { id: k, cn: (sd === 'L' ? '左' : '右') + d.cn, solids: d.solids ? d.solids.map(s => s.replace('*', sd)) : undefined, mount: d.mount && sd === 'R' ? d.mount.map(m => [-m[0], m[1], m[2], m[3]]) : d.mount }));
  return k;
}
/** instanced on both sides: left matrices as given, right = mirrored geometry + S*M*S */
function grInst(geo, mat, mats, parent, cast = true, name = 'gr') {
  const a = instanced(geo, mat, mats, parent, cast); a.name = name + 'L';
  const b = instanced(grMirrorGeo(geo), mat, mats.map(m => GR_SX.clone().multiply(m).multiply(GR_SX)), parent, cast); b.name = name + 'R';
  return [a, b];
}
/** lathe about the X axis: profile [[r, h]...] with h along +X */
function grLatheX(profile, seg) { const g = new LatheGeometry(profile.map(p => new Vector2(p[0], p[1])), seg); g.rotateZ(-PI / 2); return g; }
const grBoxG = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => new BoxGeometry(w, h, d).applyMatrix4(M4(x, y, z, rx, ry, rz));
/** cylinder whose axis is along X */
const grCylX = (r1, r2, len, x, y, z, seg = 12, open = false) => { const g = new CylinderGeometry(r1, r2, len, seg, 1, open); g.rotateZ(-PI / 2); g.translate(x, y, z); return g; };
const grCylZ = (r, len, x, y, z, seg = 8, open = false) => { const g = new CylinderGeometry(r, r, len, seg, 1, open); g.rotateX(PI / 2); g.translate(x, y, z); return g; };
const grCylY = (r1, r2, len, x, y, z, seg = 10) => { const g = new CylinderGeometry(r1, r2, len, seg); g.translate(x, y, z); return g; };
/** annulus (r0..r1) with nHoles round holes on radius rh, extruded `depth` along X (centred on x = 0) */
function grHoledDiscX(r0, r1, depth, nHoles, rh, hr, seg = 40, phase = 0) {
  const s = new T.Shape(); s.absarc(0, 0, r1, 0, TAU, false);
  const hole0 = new T.Path(); hole0.absarc(0, 0, r0, 0, TAU, true); s.holes.push(hole0);
  for (let i = 0; i < nHoles; i++) { const a = phase + i / nHoles * TAU, h = new T.Path(); h.absarc(Math.cos(a) * rh, Math.sin(a) * rh, hr, 0, TAU, true); s.holes.push(h); }
  const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: seg / 4 | 0 });
  g.translate(0, 0, -depth / 2); g.rotateY(PI / 2); return g;
}

/* ============================================================================ */
function buildRunningGear(hull) {
  const gear = new Group(); gear.name = 'gear'; hull.add(gear);
  grBuildWheels(gear);
  grBuildTrack(gear);
  const b = new Batch();
  grBuildSprocket(b);
  grBuildIdler(b);
  grBuildRollers(b);
  grBuildSuspension(b);
  grBuildMirrored(b, gear, 'grGear');
}

/* ---------------------------- road wheels (instanced) ---------------------------- */
function grBuildWheels(gear) {
  const SEG = 40;
  // outer disc of the twin wheel (h = axial offset from the wheel centre plane, + = outboard)
  const discO = grLatheX([[0.125, 0.098], [0.245, 0.104], [0.292, 0.094], [0.322, 0.094], [0.322, 0.206], [0.301, 0.208], [0.294, 0.198], [0.284, 0.186],
    [0.270, 0.190], [0.252, 0.186], [0.240, 0.178], [0.200, 0.166], [0.150, 0.160], [0.126, 0.166], [0.118, 0.186], [0.100, 0.190], [0.0, 0.190]], SEG);
  // inner disc (seen only from below / through the gap): simpler profile, built facing outboard then turned 180 deg about Y
  const discI = grLatheX([[0.125, 0.098], [0.25, 0.104], [0.292, 0.094], [0.322, 0.094], [0.322, 0.206], [0.30, 0.208], [0.26, 0.19], [0.15, 0.175], [0.10, 0.18], [0.0, 0.18]], SEG);
  discI.rotateY(PI);
  const tyreP = [[0.322, 0.096], [0.348, 0.096], [0.360, 0.108], [0.360, 0.192], [0.348, 0.204], [0.322, 0.204]];
  const tyreO = grLatheX(tyreP, SEG), tyreI = grLatheX(tyreP, SEG); tyreI.rotateY(PI);
  const hubDrum = grCylX(0.13, 0.13, 0.20, 0, 0, 0, 20, true);
  const cast = [];
  // 8 radial ribs on the outer face (follow the dish), hub boss + octagonal cap
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU;
    // tapered rib from the hub boss (r 0.098) to the rim lip (r 0.305), foot buried in the dish, top just under the rim lip
    const rib = new BoxGeometry(1, 1, 1), pa = rib.attributes.position;
    for (let k = 0; k < pa.count; k++) {
      const t = pa.getY(k) + 0.5, top = 0.199 + 0.006 * t, w = 0.022 + 0.026 * t;
      pa.setXYZ(k, pa.getX(k) < 0 ? 0.150 : top, 0.098 + 0.207 * t, pa.getZ(k) * w);
    }
    rib.computeVertexNormals(); rib.applyMatrix4(new Matrix4().makeRotationX(a)); cast.push(rib);
  }
  cast.push(grCylX(0.098, 0.098, 0.040, 0.205, 0, 0, 24));    // hub boss
  cast.push(grCylX(0.070, 0.086, 0.022, 0.236, 0, 0, 8));     // octagonal hub cap
  const steel = [];
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; steel.push(grCylX(0.014, 0.014, 0.016, 0.172, Math.cos(a) * 0.205, Math.sin(a) * 0.205, 6)); }   // disc bolts between the ribs
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; steel.push(grCylX(0.010, 0.010, 0.014, 0.249, Math.cos(a) * 0.055, Math.sin(a) * 0.055, 6)); }     // cap bolts
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; steel.push(grCylX(0.009, 0.009, 0.012, 0.191, Math.cos(a) * 0.112, Math.sin(a) * 0.112, 6)); }   // hub flange bolts
  steel.push(grCylX(0.018, 0.018, 0.012, 0.250, 0, 0, 8));    // grease plug
  const paintG = mergeKey([paintify(mergeKey([discO, discI, hubDrum])), paintify(mergeKey(cast), 5)]);
  const rubG = mergeKey([tyreO, tyreI]), steelG = mergeKey(steel);
  const mats = GR.wheelZ.map((z, i) => M4(GR.X, GR.wheelY, z, i * 0.61 + 0.2, 0, 0));
  grInst(paintG, MAT.paintWheel, mats, gear, true, 'grWheel');
  grInst(rubG, MAT.rubber, mats, gear, true, 'grTyre');
  grInst(steelG, MAT.darkSteel, mats, gear, true, 'grWheelBolt');
}

/* ------------------------------- track (instanced) ------------------------------- */
function grTrackJoints() {
  const path = grTrackPath(), N = GR.links, p = path.len / N, J = [];
  for (let i = 0; i < N; i++) J.push(path.at(i * p + 0.03));     // small phase so a joint sits near the sprocket tooth pattern
  return { J, p, path };
}
function grLinkGeometry(p) {
  const parts = [];
  const bx = (w, h, d, x, y, z) => parts.push(grBoxG(w, h, d, x, y, z));
  // local frame: X across (symmetric), Y outward (ground side +), Z along the link; origin = link centre on the pin line
  const yIn = -GR.tIn - 0.006, H = GR.tOut - yIn, yC = (GR.tOut + yIn) / 2;   // shoe body 0.061 thick (wheels sit 6 mm into it - invisible)
  for (const sx of [-1, 1]) {
    bx(0.25, H, 0.046, sx * 0.165, yC, 0.035);                    // front transverse bar (wide: only a narrow slot stays open)
    bx(0.25, H, 0.046, sx * 0.165, yC, -0.035);                   // rear transverse bar
    bx(0.032, H, 0.040, sx * 0.056, yC, 0);                       // inner end web
    bx(0.034, H, 0.040, sx * 0.273, yC, 0);                       // outer end web  -> elongated through-slot in between
    bx(0.17, 0.014, 0.026, sx * 0.165, GR.tOut + 0.007, 0.034);   // grouser on the ground face
    parts.push(grCylX(0.020, 0.020, 0.25, sx * 0.165, 0, p / 2 - 0.019, 6, true));     // pin bosses (rubber-metal hinges)
    parts.push(grCylX(0.020, 0.020, 0.25, sx * 0.165, 0, -p / 2 + 0.019, 6, true));
    const con = new CylinderGeometry(0.040, 0.040, 0.030, 8); con.rotateZ(PI / 2); con.rotateX(PI / 8); con.scale(1, 1, 1.56);   // elongated octagonal end connector over the joint (0.08 tall x 0.125 long)
    con.translate(sx * (GR.halfW + 0.015), -0.011, p / 2); parts.push(con);
    parts.push(grCylX(0.015, 0.015, 0.012, sx * (GR.halfWC + 0.003), -0.011, p / 2, 6));   // wedge-bolt nut
  }
  bx(0.072, 0.046, 0.08, 0, 0, p / 2);                              // centre connector
  const horn = extrudeShape([[-0.044, 0], [0.044, 0], [0.026, -0.092], [-0.026, -0.092]], 0.036);   // guide horn plate, tip inward (-Y)
  horn.rotateY(PI / 2); horn.translate(0, -GR.tIn + 0.004, p / 2); parts.push(horn);
  return mergeKey(parts);
}
function grBuildTrack(gear) {
  const { J, p } = grTrackJoints(), N = J.length, mats = [];
  for (let i = 0; i < N; i++) {
    const a = J[i], b = J[(i + 1) % N];
    let dz = b.z - a.z, dy = b.y - a.y; const l = Math.hypot(dz, dy); dz /= l; dy /= l;
    const Z = new Vector3(0, dy, dz), Y = new Vector3(0, -dz, dy), X = new Vector3().crossVectors(Y, Z);
    const m = new Matrix4().makeBasis(X, Y, Z); m.setPosition(GR.X, (a.y + b.y) / 2, (a.z + b.z) / 2);
    mats.push(m);
  }
  grInst(grLinkGeometry(p), MAT.track, mats, gear, true, 'grTrack');
  GR.linkPitch = p;
}

/* ---------------------------------- sprocket ---------------------------------- */
function grSprocketPhase() {
  const { J } = grTrackJoints(), c = GR.spr;
  // a joint lying on the sprocket wrap (rear, between the upper run and the rear climb)
  let best = null;
  for (const q of J) { const d = Math.hypot(q.z - c.z, q.y - c.y); if (Math.abs(d - c.rp) < 0.01 && q.z < c.z - 0.1) { best = q; break; } }
  return best ? Math.atan2(best.y - c.y, best.z - c.z) : 0;
}
function grBuildSprocket(b) {
  const c = GR.spr, n = c.teeth, X = GR.X, ph = grSprocketPhase();
  // gear ring outline (in the local z-y plane): teeth centred on the track joints (pins seat in the roots)
  const ringShape = () => {
    const s = new T.Shape(), rr = 0.272, rt = c.rTip, pts = [];
    for (let k = 0; k < n; k++) {
      const a = ph + (k + 0.5) / n * TAU, da = TAU / n;     // tooth k between joints k and k+1
      const P = (r, ang) => [-Math.cos(ang) * r, Math.sin(ang) * r];   // shape x = -world z (rotateY(PI/2) maps shape x -> -z)
      pts.push(P(rr, a - da * 0.50), P(rr + 0.004, a - da * 0.36), P(rr + 0.030, a - da * 0.22), P(rt, a - da * 0.10), P(rt, a + da * 0.10), P(rr + 0.030, a + da * 0.22), P(rr + 0.004, a + da * 0.36));
    }
    pts.forEach((q, i) => (i ? s.lineTo(q[0], q[1]) : s.moveTo(q[0], q[1]))); s.closePath();
    const h = new T.Path(); h.absarc(0, 0, 0.214, 0, TAU, true); s.holes.push(h);
    return s;
  };
  for (const hx of [0.15, -0.15]) {
    const g = new T.ExtrudeGeometry(ringShape(), { depth: 0.062, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 6 });
    g.translate(0, 0, -0.031); g.rotateY(PI / 2); g.translate(X + hx, c.y, c.z);
    b.add('paint', g, null, { faceKind: 5 });
  }
  // cast spider webs with lightening holes, hub with 3 concentric rings and outer boss, final-drive housing behind
  b.add('paint', grHoledDiscX(0.11, 0.232, 0.024, 8, 0.172, 0.040, 48, ph), M4(X + 0.118, c.y, c.z), { faceKind: 5 });
  b.add('paint', grHoledDiscX(0.11, 0.232, 0.024, 8, 0.172, 0.040, 48, ph), M4(X - 0.118, c.y, c.z), { faceKind: 5 });
  b.add('paint', grLatheX([[0.232, -0.13], [0.236, -0.10], [0.236, 0.10], [0.232, 0.13], [0.214, 0.13], [0.214, -0.13]].reverse(), 40), M4(X, c.y, c.z), { faceKind: 5 });   // rim drum joining the rings
  b.add('paint', grLatheX([[0.0, -0.16], [0.14, -0.16], [0.14, 0.13], [0.142, 0.20], [0.128, 0.215], [0.100, 0.215], [0.100, 0.235], [0.090, 0.245], [0.060, 0.245], [0.060, 0.265],
    [0.052, 0.272], [0.030, 0.272], [0.030, 0.290], [0.0, 0.292]], 36), M4(X, c.y, c.z), { faceKind: 5 });
  for (let i = 0; i < 10; i++) { const a = ph + i / 10 * TAU; b.add('darkSteel', grCylX(0.011, 0.011, 0.016, 0, 0, 0, 6), M4(X + 0.222, c.y + Math.sin(a) * 0.118, c.z + Math.cos(a) * 0.118)); }   // hub bolts
  for (let i = 0; i < n; i++) { const a = ph + i / n * TAU; b.add('darkSteel', grCylX(0.012, 0.012, 0.014, 0, 0, 0, 6), M4(X + 0.188, c.y + Math.sin(a) * 0.243, c.z + Math.cos(a) * 0.243)); }  // ring bolts
  b.add('paint', grLatheX([[0.0, -0.17], [0.20, -0.17], [0.215, -0.15], [0.215, -0.04], [0.17, 0.0], [0.0, 0.0]], 32), M4(1.10 + 0.17, c.y, c.z), { faceKind: 5 });   // final drive housing on the hull side
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; b.add('darkSteel', grCylX(0.011, 0.011, 0.02, 0, 0, 0, 6), M4(1.26, c.y + Math.sin(a) * 0.19, c.z + Math.cos(a) * 0.19)); }
}

/* --------------------------------- idler + crank --------------------------------- */
function grBuildIdler(b) {
  const c = GR.idler, X = GR.X;
  const rim = (hx) => grLatheX([[0.20, -0.055], [0.268, -0.058], [0.275, -0.050], [0.275, 0.050], [0.268, 0.058], [0.20, 0.055]].reverse(), 40);
  for (const hx of [0.135, -0.135]) {
    b.add('paint', rim(hx), M4(X + hx, c.y, c.z));
    b.add('paint', grHoledDiscX(0.07, 0.205, 0.016, 6, 0.140, 0.034, 40, hx > 0 ? 0.3 : 0.3 + PI / 6), M4(X + hx + (hx > 0 ? 0.02 : -0.02), c.y, c.z));
  }
  b.add('paint', grLatheX([[0.0, -0.30], [0.075, -0.30], [0.075, 0.18], [0.057, 0.20], [0.057, 0.235], [0.04, 0.245], [0.0, 0.245]], 24), M4(X, c.y, c.z), { faceKind: 5 });   // hub + axle
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.add('darkSteel', grCylX(0.009, 0.009, 0.012, 0, 0, 0, 6), M4(X + 0.20, c.y + Math.sin(a) * 0.066, c.z + Math.cos(a) * 0.066)); }
  // crank: pivot housing on the hull side behind/below the idler, arm to the idler axle, track-tension screw housing
  const pv = { z: 2.63, y: 0.66 }, dz = c.z - pv.z, dy = c.y - pv.y, L = Math.hypot(dz, dy), ang = Math.atan2(dy, dz);
  b.add('paint', grCylX(0.105, 0.105, 0.11, 1.155, pv.y, pv.z, 24), null, { faceKind: 5 });
  b.add('paint', grBoxG(0.07, 0.11, L, 1.19, (pv.y + c.y) / 2, (pv.z + c.z) / 2, -ang, 0, 0), null, { faceKind: 5 });
  b.add('paint', grCylX(0.08, 0.08, 0.075, 1.19, c.y, c.z, 20), null, { faceKind: 5 });
  b.add('paint', grBoxG(0.09, 0.09, 0.26, 1.15, 0.60, 2.52, 0.25, 0, 0));                   // tension screw housing
  b.add('darkSteel', grCylZ(0.035, 0.05, 1.15, 0.632, 2.39, 6));                             // hex head of the screw
}

/* -------------------------------- return rollers -------------------------------- */
function grBuildRollers(b) {
  for (const z of GR.rollerZ) {
    const y = GR.rollerY;
    for (const hx of [0.12, -0.12]) {
      b.add('paint', grLatheX([[0.0, -0.035], [0.088, -0.035], [0.088, 0.035], [0.0, 0.035]], 24), M4(GR.X + hx, y, z));
      b.add('rubber', grLatheX([[0.086, -0.033], [0.108, -0.033], [0.11, -0.026], [0.11, 0.026], [0.108, 0.033], [0.086, 0.033]], 24), M4(GR.X + hx, y, z));
    }
    b.add('paint', grCylX(0.05, 0.05, 0.18, GR.X, y, z, 14));                      // drum between the rollers
    b.add('paint', grCylX(0.035, 0.035, 0.24, GR.X + 0.27 - 0.62 + 0.13, y, z, 10)); // axle to the hull side
    b.add('paint', grCylX(0.06, 0.06, 0.03, GR.X + 0.17, y, z, 14), null, { faceKind: 5 });   // outer cap
    b.add('paint', grBoxG(0.05, 0.16, 0.12, 1.13, y - 0.02, z), null, { faceKind: 5 });     // bracket on the hull side
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; b.add('darkSteel', grCylX(0.007, 0.007, 0.01, GR.X + 0.188, y + Math.sin(a) * 0.035, z + Math.cos(a) * 0.035, 6)); }
  }
}

/* ------------------- swing arms, torsion-bar hubs, dampers, bump stops ------------------- */
function grBuildSuspension(b) {
  const L = 0.27, ang = 20 * DEG;
  GR.wheelZ.forEach((zw, i) => {
    const yw = GR.wheelY, pz = zw + L * Math.cos(ang), py = yw + L * Math.sin(ang);
    b.add('paint', grCylX(0.085, 0.085, 0.12, 1.15, py, pz, 18), null, { faceKind: 5 });          // torsion-bar hub / bracket on the hull side
    b.add('paint', grCylX(0.11, 0.11, 0.02, 1.105, py, pz, 18), null, { faceKind: 5 });           // bolted flange
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; b.add('darkSteel', grCylX(0.008, 0.008, 0.012, 1.12, py + Math.sin(a) * 0.095, pz + Math.cos(a) * 0.095, 6)); }
    b.add('paint', grBoxG(0.10, 0.11, L, 1.19, (py + yw) / 2, (pz + zw) / 2, -ang, 0, 0), null, { faceKind: 5 });   // trailing arm
    b.add('paint', grCylX(0.075, 0.075, 0.10, 1.19, yw, zw, 16), null, { faceKind: 5 });          // axle boss
    b.add('paint', grBoxG(0.09, 0.07, 0.14, 1.155, 0.80, zw + 0.30));                               // bump stop on the hull side
    b.add('rubber', grBoxG(0.07, 0.03, 0.10, 1.155, 0.75, zw + 0.30));
    if (i === 0 || i === 1 || i === GR.wheelZ.length - 1) {
      // lever-type hydraulic damper: body on the hull side above the arm, lever + link down to the arm
      const dz = pz + 0.10, dy = 0.71;
      b.add('paint', grCylX(0.075, 0.075, 0.13, 1.165, dy, dz, 18), null, { faceKind: 5 });
      b.add('paint', grCylX(0.09, 0.09, 0.02, 1.11, dy, dz, 18), null, { faceKind: 5 });
      b.add('paint', grBoxG(0.035, 0.05, 0.20, 1.245, dy - 0.03, dz - 0.09, 0.55, 0, 0));          // lever
      const lz = dz - 0.17, ly = dy - 0.09, az = (pz + zw) / 2 - 0.02, ay = (py + yw) / 2 + 0.05;
      b.add('darkSteel', grBoxG(0.025, 0.025, Math.hypot(lz - az, ly - ay) + 0.03, 1.255, (ly + ay) / 2, (lz + az) / 2, Math.atan2(ly - ay, lz - az) * -1 + 0, 0, 0));
      b.add('darkSteel', grCylX(0.02, 0.02, 0.05, 1.255, ly, lz, 8));
    }
  });
}

/* ============================================================================
   SIDE SCREENS: details that exist only while the screens are ON
   ============================================================================ */
/** paint for the side screens: MAT.paint with the rain-streak noise sampled at a much lower frequency along the plate
    (on the long vertical skirt faces the default 3.1 / 7.3 cycles per metre read as fine vertical scratches); mud, dust, wear unchanged. */
function grSkirtPaintMat(key, k) {
  if (MAT[key]) return MAT[key];
  const src = MAT.paint, m = src.clone(), prev = src.onBeforeCompile, ck = src.customProgramCacheKey ? src.customProgramCacheKey() : '';
  m.onBeforeCompile = function (shader, r) {
    prev.call(this, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('(vOP.x + vOP.z) * 3.1', '(vOP.x + vOP.z) * 0.45').replace('(vOP.x + vOP.z) * 7.3', '(vOP.x + vOP.z) * 0.9');
  };
  m.customProgramCacheKey = () => ck + 'grSk';
  if (src.userData && src.userData.mtP) m.userData.mtP = src.userData.mtP;
  m.color.copy(src.color).multiplyScalar(k);
  if (typeof xrayMats !== 'undefined') xrayMats.push(m);
  MAT[key] = m; return m;
}
// the lower (rubber-fabric) part is painted like the steel plate: same paint, only 5 % darker (photos 2397 / a20_065: one green)
function grSkirtRubberMat() { return grSkirtPaintMat('grSkirtRub', 0.95); }
/** inner faces of the screens are seen from above through the fender gap: give them normal detail paint (aFace 3), not the interior code */
function grPaintInnerFaces(geo) { const a = geo.attributes.aFace; if (!a) return; for (let i = 0; i < a.count; i++) if (a.getX(i) === 2) a.setX(i, 3); a.needsUpdate = true; }

function buildSkirtRails(hull) {
  const g = new Group(); g.name = 'skirtRails'; hull.add(g);
  /* rubber-fabric lower parts: drawn from their ballistic solids (outer face == solid) */
  const rub = grSkirtRubberMat();
  for (const s of TANK.solids) if (s.grRubber) { const geo = solidGeometry(s); grPaintInnerFaces(geo); const m = new Mesh(geo, rub); m.castShadow = m.receiveShadow = true; m.name = 'plate:' + s.id; m.userData.solid = s; g.add(m); }
  /* steel panels, rear screens, box side, mudguards (drawn by buildTank): skirt paint + painted inner faces */
  const skMat = grSkirtPaintMat('grSkirtPaint', 1.0);
  for (const s of TANK.solids) if (s.skirt && s.mesh && s.id.startsWith('gr_')) { s.mesh.material = skMat; grPaintInnerFaces(s.mesh.geometry); }

  const b = new Batch(), X = GR.skX;
  const bolt = (bb, x, y, z, r = 0.011) => bb.add('paint', grCylX(r, r * 1.1, 0.010, x + 0.005, y, z, 6));
  const yTopAt = (i, zz) => (i === 0 ? GR.skTop0 + (GR.skTop - GR.skTop0) * (GR.skZ[0] - zz) / (GR.skZ[0] - GR.skZ[1]) : GR.skTop);
  /* ---- the six panels (breakable attachments gr_sk1 ... gr_sk6: steel + rubber plate, its two hinges, bolts, stiffener and the latch at its front edge) ---- */
  for (let i = 0; i < 6; i++) {
    const o = grPanelOutline(i), za = GR.skZ[i] - (i ? GR.skGap : 0), zb = GR.skZ[i + 1] + GR.skGap, w = za - zb, zc = (za + zb) / 2;
    const zf = i === 0 ? o.upper[3][0] : za;
    b.tag('gr_sk' + (i + 1), { cn: '侧裙板 ' + (i + 1), kind: 'sheet', solids: ['gr_skirt_*' + (i + 1), 'gr_skirtR_*' + (i + 1)],
      mount: [za - 0.12, zb + 0.12].map(z => [1.712, yTopAt(i, z) - 0.03, z, 0.10]) });                // hangs on its two hinges
    b.add('paint', grBoxG(0.010, 0.030, zf - zb, X + 0.005, GR.skSeam + 0.010, (zf + zb) / 2));     // seam stiffener
    if (i > 0) b.add('paint', grBoxG(0.008, 0.012, w, X + 0.004, GR.skTop - 0.008, zc));            // top edge lip
    for (const zz of [za - 0.05, zb + 0.05]) { bolt(b, X, yTopAt(i, zz) - 0.045, zz); bolt(b, X + 0.010, GR.skSeam + 0.010, zz); }
    // hinges (photo cc0_21): base bracket across the gap, U-clevis with a horizontal pin along z, tongue from the panel, two stepped vertical posts
    for (const zz of [za - 0.12, zb + 0.12]) {
      const yT = yTopAt(i, zz), dir = zz > zc ? -1 : 1;      // posts on the panel-centre side
      b.add('paint', grBoxG(0.125, 0.012, 0.20, 1.725, yT - 0.052, zz + dir * 0.05));                 // base bracket
      for (const s of [-1, 1]) b.add('paint', grBoxG(0.050, 0.046, 0.012, 1.712, yT - 0.023, zz + s * 0.024));   // clevis cheeks
      b.add('paint', grBoxG(0.075, 0.028, 0.030, 1.750, yT - 0.020, zz));                             // tongue welded to the panel
      b.add('darkSteel', grCylZ(0.008, 0.075, 1.712, yT - 0.016, zz, 8));                            // horizontal hinge pin
      for (const s of [-1, 1]) b.add('darkSteel', grCylZ(0.013, 0.008, 1.712, yT - 0.016, zz + s * 0.036, 6));
      for (const k of [0.072, 0.118]) {                                                                // two stepped vertical posts
        b.add('paint', grCylY(0.022, 0.022, 0.026, 1.722, yT - 0.033, zz + dir * k, 12));
        b.add('paint', grCylY(0.016, 0.016, 0.024, 1.722, yT - 0.008, zz + dir * k, 12));
      }
    }
  }
  /* latches on the dividers at the seam (hinge clip with bolt) + panel-1 front edge strip and latch */
  for (let i = 1; i < 6; i++) {
    const z = GR.skZ[i], y = 0.975;
    b.tag('gr_sk' + (i + 1));                                                                      // the latch between two panels belongs to the rear one
    b.add('paint', grBoxG(0.008, 0.055, 0.12, X + 0.004, y, z));
    for (const s of [-1, 1]) { b.add('paint', grCylZ(0.013, 0.032, X + 0.018, y + 0.012, z + s * 0.030, 10)); b.add('paint', grBoxG(0.010, 0.035, 0.03, X + 0.012, y - 0.008, z + s * 0.030)); }
    b.add('darkSteel', grCylZ(0.006, 0.11, X + 0.018, y + 0.012, z, 6));
    b.add('darkSteel', grCylX(0.012, 0.012, 0.012, X + 0.012, y - 0.02, z, 6));
  }
  b.tag('gr_sk1');
  b.add('paint', grBoxG(0.012, 0.58, 0.035, X + 0.002, 0.94, 2.565, -0.024, 0, 0));
  b.add('paint', grBoxG(0.008, 0.055, 0.06, X + 0.004, 0.975, 2.545));
  b.add('paint', grCylZ(0.013, 0.03, X + 0.018, 0.987, 2.545, 10));
  b.add('darkSteel', grCylX(0.012, 0.012, 0.012, X + 0.012, 0.955, 2.545, 6));
  b.tag();
  grBuildMirrored(b, g, 'grSkirt');

  /* ---- rear slat sections: built per side (photos 2397 left / 2401 right differ), always modelled at x > 0, right side mirrored ---- */
  for (const sd of ['L', 'R']) { const bs = new Batch(); grSlatDetails(bs, sd); grBuildMirrored(bs, g, 'grSlat' + sd, true, sd); }
  return g;
}

function grSlatDetails(b, sd) {
  const BX = GR.backX, SX = GR.slatX, zEnd = GR.barEnd[sd], fl = GR.flap;
  const bolt = (x, y, z, r = 0.011) => b.add('paint', grCylX(r, r * 1.1, 0.010, x + 0.005, y, z, 6));
  const plates = (...pre) => TANK.solids.filter(s => pre.some(p => s.id.startsWith(p + sd))).map(s => s.id);      // this side's ballistic plates of an attachment
  // the bars run through all ribs in one piece: one attachment per side (bars, ribs, rails, edge member, backing screen)
  b.tag('gr_slat', { cn: '后侧格栅装甲', kind: 'bar', solids: plates('gr_slat_', 'gr_screen_'), mount: GR.slatRibs[sd].map(z => [BX + 0.03, grSlatTop(z) - 0.02, z, 0.09]) });
  // horizontal round bars, even pitch (photo 2397: ~13 bars), clipped to the outline, continuous (the flap hood sits behind them)
  for (let k = 0; k < 13; k++) {
    const y = 1.355 - k * 0.068;
    let run = null; const runs = [];
    for (let z = -1.206; z >= zEnd - 1e-6; z -= 0.004) {
      const ok = grSlatLow(z) + 0.016 < y && grSlatTop(z) - 0.02 > y;
      if (ok && !run) run = [z, z]; else if (ok) run[1] = z; else if (run) { runs.push(run); run = null; }
    }
    if (run) runs.push(run);
    for (const [z0, z1] of runs) if (z0 - z1 > 0.05) b.add('paint', grCylZ(0.0125, z0 - z1 + 0.012, SX, y, (z0 + z1) / 2, 8, true));
  }
  // vertical flat ribs, ~0.10 deep (backing -> just outside the bars); end posts thicker; bar clamp lugs on the inner ribs
  for (const z of GR.slatRibs[sd]) {
    const end = z === -1.206 || z === zEnd, y0 = grSlatLow(z) - 0.005, y1 = grSlatTop(z) + 0.008;
    const x0 = BX, x1 = SX + (end ? 0.010 : 0.008);
    b.add('paint', grBoxG(x1 - x0, y1 - y0, end ? 0.016 : 0.010, (x0 + x1) / 2, (y0 + y1) / 2, z + (z === -1.206 ? -0.008 : end ? 0.008 : 0)));
    if (!end && y0 < 0.93) { b.add('paint', grBoxG(0.05, 0.05, 0.04, SX - 0.04, 0.95, z)); b.add('darkSteel', grCylX(0.014, 0.014, 0.02, SX - 0.012, 0.95, z + 0.028, 6)); }
    for (let y = y0 + 0.08; y < y1 - 0.05; y += 0.16) bolt(BX, y, z + 0.022, 0.012);
  }
  // lower diagonal edge member (deep flat following the lower edge) and top rails
  const chain = [[-1.206, 0.48], [-2.36, 0.85], [-3.03, 0.83], [-3.36, 0.80], [-3.64, 1.03]];
  for (let k = 0; k < chain.length - 1; k++) {
    let a = chain[k], c = chain[k + 1]; if (a[0] <= zEnd) break;
    if (c[0] < zEnd) c = [zEnd, grSlatLow(zEnd)];
    const dz = c[0] - a[0], dy = c[1] - a[1], L = Math.hypot(dz, dy), th = Math.atan2(-dy, dz);
    b.add('paint', grBoxG(SX + 0.014 - BX, 0.030, L + 0.016, (BX + SX + 0.014) / 2, (a[1] + c[1]) / 2 + 0.012 * Math.cos(th), (a[0] + c[0]) / 2 + 0.012 * Math.sin(th), th, 0, 0));
  }
  const rail = (z0, z1, y) => b.add('paint', grBoxG(SX + 0.016 - BX, 0.030, z0 - z1, (BX + SX + 0.016) / 2, y, (z0 + z1) / 2));
  rail(-1.206, Math.max(-2.50, zEnd), 1.320);
  if (zEnd < -2.50) { rail(-2.50, zEnd, 1.370); b.add('paint', grBoxG(SX + 0.016 - BX, 0.080, 0.012, (BX + SX + 0.016) / 2, 1.345, -2.50)); }
  // backing-screen bolt rows
  for (let z = -1.30; z > zEnd + 0.05; z -= 0.155) bolt(BX, grSlatTop(z) - 0.06, z, 0.010);
  if (sd === 'L') {
    /* inspection-flap hood (photos 2397, a20_065): ~0.45 wide box behind the bars, sloped lid rising above the top rail, dark intake opening under the lid */
    const z0 = fl.z0, z1 = fl.z1, fz = (z0 + z1) / 2, fw = z0 - z1;
    const hx = Math.max(SX - 0.07, BX + 0.012);                                                                         // hood front face: just outside the backing screen
    b.tag('gr_flap', { cn: '后侧检查窗盖', kind: 'sheet', mount: [[1.71, 1.44, z0, 0.05], [1.71, 1.44, z1, 0.05], [hx + 0.012, 1.085, fz + 0.16, 0.05], [hx + 0.012, 1.085, fz - 0.16, 0.05]] });   // hinge + latches
    const lidLo = [SX - 0.012, 1.265], lidHi = [1.70, 1.445], lL = Math.hypot(lidHi[0] - lidLo[0], lidHi[1] - lidLo[1]), lAng = Math.atan2(lidLo[0] - lidHi[0], lidHi[1] - lidLo[1]);
    b.add('paint', grBoxG(0.012, lL, fw, (lidLo[0] + lidHi[0]) / 2, (lidLo[1] + lidHi[1]) / 2, fz, 0, 0, lAng));          // sloped lid
    b.add('paint', grBoxG(0.012, 0.18, fw - 0.02, hx, 1.165, fz));                                                         // hood front face (behind the bars)
    b.add('darkSteel', grBoxG(0.010, 0.05, fw - 0.06, hx + 0.01, 1.235, fz));                                             // dark intake slot under the lid
    // side cheeks: inside the backing screen they start above the upper track run (y 1.17; band top ~1.14), outside it they reach down to the hood face bottom
    const cw = lidLo[0] - lidHi[0] + 0.01, cb = BX - lidHi[0];
    for (const s of [-1, 1]) b.add('paint', extrudeShape([[cb, 0], [cw, 0], [cw, lidLo[1] - 1.075], [0, lidHi[1] - 1.075], [0, 0.095], [cb, 0.095]], 0.010), M4(lidHi[0], 1.075, fz + s * (fw / 2 - 0.005)));
    b.add('paint', grBoxG(0.06, 0.012, 0.16, (lidLo[0] + lidHi[0]) / 2 - 0.01, (lidLo[1] + lidHi[1]) / 2 + 0.018, fz, 0, 0, lAng));   // handle plate
    b.add('darkSteel', grCylZ(0.012, fw, lidHi[0] + 0.01, lidHi[1] - 0.005, fz, 8));                                     // hinge at the top
    for (const s of [-1, 0, 1]) b.add('paint', grBoxG(0.03, 0.035, 0.035, hx + 0.012, 1.085, fz + s * 0.16));             // 3 latches
    /* plain box face behind the bars (z -3.10 .. -3.64) with two clamp lugs, rear closing plate */
    b.tag('gr_boxface', { cn: '后储物箱外侧板', kind: 'sheet', solids: plates('gr_boxside_'), mount: [[1.55, 1.385, -3.636, 0.08], [1.55, 1.03, -3.636, 0.08], [BX, 1.36, -3.10, 0.08]] });
    for (const zz of [-3.24, -3.50]) {
      b.add('paint', grBoxG(0.022, 0.07, 0.11, GR.plainX + 0.011, 0.985, zz));
      b.add('paint', grCylZ(0.011, 0.06, GR.plainX + 0.019, 1.005, zz, 10));
      b.add('darkSteel', grCylX(0.010, 0.010, 0.012, GR.plainX + 0.026, 0.965, zz, 6));
    }
    b.add('paint', grBoxG(GR.plainX - 1.55, 1.385 - 1.03, 0.010, (GR.plainX + 1.55) / 2, (1.385 + 1.03) / 2, -3.636));
    b.add('paint', grBoxG(GR.plainX - BX + 0.01, 1.385 - grSlatLow(-3.10), 0.010, (GR.plainX + BX) / 2, (1.385 + grSlatLow(-3.10)) / 2, -3.10));
  } else {
    /* right: solid flared mudguard over the sprocket (photo 2401) - rolled lower lip, closing plate towards the stern, bolt row */
    b.tag('gr_mud', { cn: '后外侧挡泥板', kind: 'sheet', solids: plates('gr_mudguard_'), mount: [-2.55, -3.10, -3.60].map(z => [1.69, 1.35, z, 0.12]) });
    b.add('paint', tubeAlong([[1.806, 0.846, -2.50], [1.807, 0.825, -3.0], [1.806, 0.80, -3.36], [1.79, 0.915, -3.52], [1.77, 1.03, -3.64]], 0.018, 32, 8));
    b.add('paint', grBoxG(1.806 - 1.55, 1.385 - 1.03, 0.010, (1.806 + 1.55) / 2, (1.385 + 1.03) / 2, -3.636));
    for (let z = -2.62; z > -3.55; z -= 0.16) bolt(1.700, 1.30, z, 0.010);
  }
  b.tag();
}

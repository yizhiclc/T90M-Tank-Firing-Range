'use strict';
/* ============================================================================
   41c_turret_build.js : visible TURRET SHELL detail geometry + custom Relikt cassette looks       [OWNER: turret builder, prefix tu]
   Contract: function buildTurretDetails(b, turret)
     b      = Batch (merged per material key; helpers dBox/dCyl/dSph/dTor/dBolt add primitives in the TURRET frame)
     turret = the turret Group (for InstancedMesh / unmerged objects)
   Shell plates come from 40c_turret_data.js (drawn automatically); shared numbers in TU.  Net / basket / pods: 41ch_*.js.
   Roof devices (sights, hatches, cupola, RWS, smoke launchers, antennas, stowage box) belong to 41e_equip_build.js.
   ============================================================================ */

/* --------------------------- Relikt cassette styles --------------------------- */
/* MAT.era paints the layout of its texture (grit cover, bolt pockets, groove) onto faces whose object normal is +Z, using UV 0..1.
   Parts that must look like plain painted frame get a constant UV in the frame border (tuFrameUV). */
function tuFrameUV(g, u = 0.004, v = 0.5) {
  const n = g.attributes.position.count, a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { a[i * 2] = u; a[i * 2 + 1] = v; }
  g.setAttribute('uv', new BufferAttribute(a, 2)); return g;
}
/** convex/concave 2D outline (XY, metres) extruded to thickness t along Z (centred); UV of every vertex = position / (w,h) + 0.5 */
function tuSlab(pts, t, w, h, bevel = 0) {
  const s = new T.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: t - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  g.translate(0, 0, -t / 2 + bevel);
  const P = g.attributes.position, uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) { uv[i * 2] = P.getX(i) / w + 0.5; uv[i * 2 + 1] = P.getY(i) / h + 0.5; }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g.index ? g.toNonIndexed() : g;
}
function tuMergeList(list) {
  return THREE.mergeGeometries(list.map(g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; }), false);
}
/** cheek tile: grit cover plate (texture face), raised side lips, 2 spring stand-off posts under the lower edge; clip = corner cut */
function tuTileGeo(w, h, t, clip, gap = 0.01) {
  const parts = [];
  if (!clip) { const g = new BoxGeometry(w, h, t); parts.push(g.toNonIndexed()); }
  else {
    const c = 0.10, sx = clip;   // clip the (sx*w/2, -h/2) corner
    const pts = sx > 0 ? [[-w / 2, -h / 2], [w / 2 - c, -h / 2], [w / 2, -h / 2 + c * 1.25], [w / 2, h / 2], [-w / 2, h / 2]]
                       : [[-w / 2, -h / 2 + c * 1.25], [-w / 2 + c, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
    parts.push(tuSlab(pts, t, w, h));
  }
  for (const s of [-1, 1]) {                                                     // lips along the long edges
    const lip = new BoxGeometry(0.008, h - (clip && s === clip ? 0.13 : 0.0), 0.004); lip.translate(s * (w / 2 - 0.004), clip && s === clip ? 0.065 : 0, t / 2 + 0.002);
    parts.push(tuFrameUV(lip.toNonIndexed(), 0.5, 0.5));                         // grit-coated like the cover (UV in the cover area)
  }
  const postY = gap > 0.02 ? [-h / 2 + 0.05, h / 2 - 0.05] : [-h / 2 + 0.05];
  for (const s of [-1, 1]) for (const py of postY) {                             // stand-off posts with coil springs and hex nuts (photo T-90M_05)
    const L = gap + 0.01;
    const post = new CylinderGeometry(0.009, 0.009, L, 8); post.rotateX(PI / 2); post.translate(s * w * 0.3, py, -t / 2 - L / 2);
    parts.push(tuFrameUV(post.toNonIndexed()));
    const nut = new CylinderGeometry(0.017, 0.017, 0.012, 6); nut.rotateX(PI / 2); nut.translate(s * w * 0.3, py, -t / 2 - 0.006);
    parts.push(tuFrameUV(nut.toNonIndexed()));
    if (gap > 0.02) for (let k = 0; k < 4; k++) {
      const coil = new TorusGeometry(0.016, 0.0032, 4, 10); coil.translate(s * w * 0.3, py, -t / 2 - 0.014 - k * 0.0075);
      parts.push(tuFrameUV(coil.toNonIndexed()));
    }
  }
  return tuMergeList(parts);
}
ERA_STYLES.tuTile1 = (w, h, t) => tuTileGeo(w, h, t, 0);
ERA_STYLES.tuTile2 = (w, h, t) => tuTileGeo(w, h, t, 0, 0.04);
ERA_STYLES.tuTileClipP = (w, h, t) => tuTileGeo(w, h, t, 1, 0.04);
ERA_STYLES.tuTileClipN = (w, h, t) => tuTileGeo(w, h, t, -1, 0.04);

/** side-wall cover panel: smooth painted cover plate with a chamfered edge and a bolt row along the top edge.
    trap: +1 / -1 = slanted front edge at +x / -x (front panel follows the wing rear edge) */
function tuPanelGeo(w, h, t, trap) {
  let pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const xb = TU.TRAP ? Math.min(TU.TRAP.xb, w / 2) : 0.19, xt = TU.TRAP ? Math.max(TU.TRAP.xt, -w / 2 + 0.05) : -0.165;   // slanted edge: x at the bottom / top (front panel, read off the wing's rear edge in 40c)
  if (trap > 0) pts = [[-w / 2, -h / 2], [xb, -h / 2], [xt, h / 2], [-w / 2, h / 2]];
  if (trap < 0) pts = [[-xb, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-xt, h / 2]];
  const parts = [tuFrameUV(tuSlab(pts, t, w, h, 0.004))];
  const top = pts.filter(p => p[1] > 0).map(p => p[0]); const x0 = Math.min(...top) + 0.03, x1 = Math.max(...top) - 0.03;
  const nb = Math.max(1, Math.round((x1 - x0) / 0.09));
  for (let i = 0; i <= nb; i++) {
    const x = nb ? x0 + (x1 - x0) * i / nb : (x0 + x1) / 2;
    const g = new CylinderGeometry(0.0085, 0.0085, 0.007, 6); g.rotateX(PI / 2); g.translate(x, h / 2 - 0.025, t / 2 + 0.0035);
    parts.push(tuFrameUV(g.toNonIndexed()));
  }
  for (const f of [0.3, 0.7]) {                                                  // two bent-wire handles (photo T-90M_19)
    const g = new TorusGeometry(0.022, 0.0035, 4, 8, PI); g.rotateX(PI / 2); g.translate(x0 + (x1 - x0) * f, h / 2 - 0.075, t / 2);
    parts.push(tuFrameUV(g.toNonIndexed()));
  }
  const g = paintify(tuMergeList(parts));                                        // plain 4BO body paint, not the Relikt cassette material (SPEC D.1/G)
  g.userData.matKey = 'paint';
  return g;
}
ERA_STYLES.tuPanel = (w, h, t) => tuPanelGeo(w, h, t, 0);
ERA_STYLES.tuPanelTrapF = (w, h, t) => tuPanelGeo(w, h, t, 1);
ERA_STYLES.tuPanelTrapB = (w, h, t) => tuPanelGeo(w, h, t, -1);

/* ================================ helpers ================================ */
/* ---- seating fittings on the real surface (sights, pods, smoke banks used to go through the Relikt cover panels and the walls) ---- */
/** solids a fitting must stay outside of: the visible armour plates and the reactive tiles / cover panels of a part (not the fittings' own hidden thin solids) */
function tuSurfSolids(part = 'turret', skip) { return TANK.solids.filter(S => S.part === part && (S.era || S.kind === 'armor' && !S.noVisual && S.group !== 'internal') && !(skip && skip(S))); }
/** first armour / tile surface along a ray (part frame): {t, p, n (outward normal of the face hit), S} or null */
function tuSurfHit(o, d, tmax = 2, part = 'turret', skip) {
  let best = null;
  for (const S of tuSurfSolids(part, skip)) { const r = S.rayLocal(o, d, tmax); if (r && (!best || r.t0 < best.t)) best = { t: r.t0, n: r.nIn.clone(), S }; }
  if (best) best.p = o.clone().addScaledVector(d, best.t);
  return best;
}
/** distance (m) a set of points (part frame) has to move along dir so that every one of them is at least gap in front of the armour / tile surface.
    The rays come from outside (along -dir), so points deep behind a plate (inside the vehicle) count as well as points inside it. */
function tuClearPush(pts, dir, gap = 0.006, part = 'turret', skip, L = 0.45) {
  if (!pts.length) return 0;
  const box = new Box3(); for (const p of pts) box.expandByPoint(p);
  const reach = box.clone().union(box.clone().translate(dir.clone().multiplyScalar(L + 0.6))).expandByScalar(0.02);
  const SS = tuSurfSolids(part, skip).filter(S => S.bounds.intersectsBox(reach)), back = dir.clone().negate(), o = new Vector3();
  let push = 0;                                                     // total distance from the ORIGINAL points
  for (let it = 0; it < 4; it++) {
    let need = push; const R = L + push;
    for (const p of pts) {
      o.copy(p).addScaledVector(dir, R); let t = Infinity;
      for (const S of SS) { const r = S.rayLocal(o, back, R + gap); if (r && r.t0 < t) t = r.t0; }
      if (t < Infinity) need = Math.max(need, R + gap - t);
    }
    if (need - push < 2e-4) break; push = need;
  }
  return push;
}
/** move everything added to batch b since mark (b.mark()) out of the armour / tiles along dir (+ gap) as one piece; returns the distance moved */
function tuSeat(b, mark, dir, gap = 0.006, part = 'turret', skip) {
  const pts = []; for (const g of b.since(mark)) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) pts.push(new Vector3(P.getX(i), P.getY(i), P.getZ(i))); }
  const t = tuClearPush(pts, dir, gap, part, skip);
  if (t > 0) b.shift(mark, dir.clone().multiplyScalar(t));
  (TANK.seatLog || (TANK.seatLog = [])).push([b.att, +t.toFixed(4)]);                       // debug: ARMORLAB.TANK.seatLog
  return t;
}
/** closed six-sided block from a top and a bottom quad (corners in the same order; the quads need not be planar) */
function tuHexGeo(top, bot) {
  const P = [...top, ...bot], c = P.reduce((s, p) => s.add(p), new Vector3()).multiplyScalar(1 / 8), pos = [];
  for (const f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) {
    let q = f.map(i => P[i]); const n = new Vector3().crossVectors(q[1].clone().sub(q[0]), q[2].clone().sub(q[0]));
    if (n.dot(q[0].clone().add(q[2]).multiplyScalar(0.5).sub(c)) < 0) q = q.reverse();
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) for (const v of [q[i], q[j], q[k]]) pos.push(v.x, v.y, v.z);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
const tuY = new Vector3(0, 1, 0), tuONE = new Vector3(1, 1, 1);
/** matrix placing local +Y along n at p (optional spin about n) */
function tuOrient(p, n, spin = 0) {
  const q = new Quaternion().setFromUnitVectors(tuY, n.clone().normalize());
  if (spin) q.multiply(new Quaternion().setFromAxisAngle(tuY, spin));
  return new Matrix4().compose(p, q, tuONE);
}
/** box bar from a to c (centre line), cross-section w (side) x h (along up, orthogonalised) */
function tuBar(b, key, a, c, w, h, up, opts) {
  const ex = c.clone().sub(a); const L = ex.length(); ex.divideScalar(L);
  const ey = up.clone().addScaledVector(ex, -up.dot(ex)).normalize(), ez = new Vector3().crossVectors(ex, ey);
  const m = new Matrix4().makeBasis(ex, ey, ez).setPosition(a.clone().add(c).multiplyScalar(0.5));
  b.add(key, new BoxGeometry(L, h, w), m, opts);
}
/** cylinder (rope / tube) from a to c */
function tuRod(b, key, a, c, r, seg = 6, open = true) {
  const d = c.clone().sub(a), L = d.length(); if (L < 1e-5) return;
  b.add(key, new CylinderGeometry(r, r, L, seg, 1, open), tuOrient(a.clone().add(c).multiplyScalar(0.5), d));
}
const tuBoltGeo = new CylinderGeometry(0.011, 0.011, 0.009, 6);
const tuBoltGeoS = new CylinderGeometry(0.0075, 0.0075, 0.007, 6);
/** hex bolt head standing on a surface (p on the surface, n outward) */
function tuBolt(b, p, n, small, key = 'paint') { b.add(key, small ? tuBoltGeoS : tuBoltGeo, tuOrient(p.clone().addScaledVector(n, small ? 0.0035 : 0.0045), n, 0.3)); }
/** bolts along a segment */
function tuBoltRow(b, a, c, n, pitch, inset = 0.03, small = false) {
  const L = a.distanceTo(c), k = Math.max(1, Math.round((L - 2 * inset) / pitch));
  for (let i = 0; i <= k; i++) tuBolt(b, a.clone().lerp(c, (inset + (L - 2 * inset) * i / k) / L), n, small);
}
const tuKey = (k, fb) => (MAT[k] ? k : fb);
/** b.tag() of a breakable attachment that exists left and right (hlTagS, 41ag_nose.js).  S as everywhere in the turret files: +1 = RIGHT side (x < 0), -1 = left */
const tuTagS = (b, S, id, cn, kind, solids, mount) => hlTagS(b, -S, id, cn, kind, solids, mount);

/** visible side faces of the convex turret solids (shield halves, core, wings) are real painted armour faces, not cut edges:
    set aFace to 0 (paint) / 5 (cast) on all their faces; the small wing step plates lose the edge-wear band (it covered the whole triangle). */
function tuRepaint() {
  const set = (id, kind, noEdge) => {
    const s = TANK.solidById[id]; if (!s || !s.mesh) return;
    const g = s.mesh.geometry, f = g.attributes.aFace, ea = g.attributes.aEdgeA, eb = g.attributes.aEdgeB;
    for (let i = 0; i < f.count; i++) {
      if (kind !== null && f.getX(i) !== 2) f.setX(i, kind);
      if (noEdge) { ea.setXYZW(i, 99, 99, 99, 99); eb.setXYZW(i, 99, 99, 99, 99); }
    }
    f.needsUpdate = true; ea.needsUpdate = true; eb.needsUpdate = true;
  };
  for (const sd of ['L', 'R']) {
    set('mantlet_beak_' + sd, 5, false); set('mantlet_beakB_' + sd, 5, false);
    set('tu_wing1_' + sd, 0, false); set('tu_wing2_' + sd, 0, false);
    for (const k of [1, 2, 3]) set('tu_step' + k + '_' + sd, 0, true);
    set('tu_flank_in_' + sd, 0, true);
    for (const k of ['front_', 'frontD_', 'under_', 'underD_']) set('tu_flank_' + k + sd, 0, true);   // narrow lip bands / cut-back faces: the wear band covered them whole (read as rust)
  }
  set('mantlet_core', 5, false);
}

/* ================================ shell details ================================ */
function buildTurretDetails(b, turret) {
  const P = tuV, T = TU;
  for (const S of [1, -1]) {
    const m = (v) => T.m(v, S);
    const A = m(T.A), B = m(T.B), out = m(T.NIN).negate(), up = P(0, 1, 0);

    /* ---- wing front lip (angle bar along the ledge A-B) with bolts, tile lugs, row separator, end frames ---- */
    {
      // lip band (3 plates, 40c tu_lip_*): two bolt rows per plate + a rolled lower edge with net hooks
      const nB = out.clone().multiplyScalar(T.LIP_TOP - T.LIP_Y).add(P(0, 0.005 - T.LIP_N, 0)).normalize(), eabL = m(T.EAB), L3 = 1.066 / 3, yL = T.LIP_TOP;
      const bp = (s, f) => A.clone().addScaledVector(eabL, s).addScaledVector(out, -T.LIP_N * f).setY(yL + (T.LIP_Y - yL) * f);
      for (let k = 0; k < 3; k++) {
        tuTagS(b, S, 'tu_lip' + (k + 1), '*翼前缘护板 ' + (k + 1), 'sheet', ['tu_lip_*' + k]);
        for (const f of [0.3, 0.72]) tuBoltRow(b, bp(k * L3 + 0.03, f), bp((k + 1) * L3 - 0.03, f), nB, 0.11, 0.0);
      }
      tuTagS(b, S, 'tu_lipRod', '*翼前缘挂网杆', 'bar');
      tuRod(b, 'paint', bp(0.005, 1.0).add(P(0, -0.004, 0)), bp(1.061, 1.0).add(P(0, -0.004, 0)), 0.008, 8, false);
      // mounting lugs under the lower edge of every row-1 tile + spring posts between the rows
      const n1 = m(T.N_ROW1), n2 = m(T.N_ROW2), eab = m(T.EAB);
      for (let i = 0; i < 4; i++) {
        const s0 = 0.0118 + 0.2665 * i;
        for (const f of [0.22, 0.78]) {
          const s = s0 + 0.243 * f, no = i * 2 + (f > 0.5 ? 2 : 1);
          tuTagS(b, S, 'tu_lug' + no, '*翼反应装甲挂耳 ' + no, 'heavy');
          const p = A.clone().addScaledVector(eab, s);
          const q = p.clone().addScaledVector(m(T.R1_A).sub(A).normalize(), 0.035);
          b.add('paint', new BoxGeometry(0.05, 0.03, 0.045), new Matrix4().makeBasis(eab, n1, new Vector3().crossVectors(eab, n1)).setPosition(q.addScaledVector(n1, 0.012)));
        }
      }
      // separator bar on the ramp kink (row 1 / row 2) and nuts of the row-2 stand-off posts
      tuTagS(b, S, 'tu_sep', '*翼反应装甲隔条', 'sheet');
      tuBar(b, 'paint', m(T.R1_A).addScaledVector(n1, 0.012), m(T.R1_B).addScaledVector(n1, 0.012), 0.03, 0.024, n1.clone().add(n2).normalize());
      // end frames along the wing front boundary profile
      const fA = [A, m(T.R1_A), m(T.R2_A)];
      for (let k = 0; k < 2; k++) {
        const nn = k ? n2 : n1;
        tuTagS(b, S, 'tu_end' + (k + 1), '*翼反应装甲端框 ' + (k + 1), 'sheet');
        tuBar(b, 'paint', fA[k].clone().addScaledVector(nn, 0.025).addScaledVector(eab, 0.004), fA[k + 1].clone().addScaledVector(nn, 0.025).addScaledVector(eab, 0.004), 0.008, 0.05, nn);
      }
    }

    /* ---- side ledge flange (angle bar 0.05 x 0.04) B -> rear, and along the rear wall foot ---- */
    {
      const zF = 0.25, zR = T.ZREAR, yL = T.YLEDGE;
      const pF = P(-T.ledgeX(zF) * S, yL, zF), pR = P(-0.995 * S, yL, zR);
      const d = pR.clone().sub(pF).normalize(); const o = new Vector3().crossVectors(up, d).normalize(); if (o.x * -S < 0) o.negate();
      // ledge flange: a 7 cm deep box section standing on the ledge up to T.SIDE_FL, its top closing the gap back to the sloped wall, so the
      // cover panels stand on it (photos 065 / 2610: a bolted band under the panels, the net hanging from its lower edge)
      const hF = T.SIDE_FL - yL + 0.004, yF = yL + hF / 2 - 0.002, wIn = (T.ledgeX(-1) - T.wallX(T.SIDE_FL, -1)) + 0.01, wF = 0.035 + wIn;
      tuTagS(b, S, 'tu_flange', '炮塔*侧挂网角钢', 'sheet');
      tuBar(b, 'paint', pF.clone().addScaledVector(o, 0.035 - wF / 2).setY(yF), pR.clone().addScaledVector(o, 0.035 - wF / 2).setY(yF), wF, hF, up);
      tuBoltRow(b, pF.clone().addScaledVector(o, 0.035).setY(yF), pR.clone().addScaledVector(o, 0.035).setY(yF), o, 0.2, 0.08);
      // corner piece at B joining the two flanges
      tuTagS(b, S, 'tu_corner', '*翼外角接头', 'heavy');
      b.add('paint', new BoxGeometry(0.07, hF, 0.07), M4(B.x + out.x * 0.02, yF, B.z + out.z * 0.02, 0, Math.atan2(out.x, out.z), 0));
      // weld seams between the side cover panels and the ledge (narrow strip under the panels)
      b.tag();
      const n = m(T.N_WALL);
      const wp = (y, z) => P(-T.wallX(y, z) * S, y, z);
      tuBar(b, 'paint', wp(T.SIDE_FL + 0.008, 0.19).addScaledVector(n, 0.006), wp(T.SIDE_FL + 0.008, -2.05).addScaledVector(n, 0.006), 0.02, 0.01, n);
      // upper side wall rear part (behind the panels, inside the basket): bolted lifting eye + a seam strip
      tuBar(b, 'paint', wp(T.SIDE_FL + 0.01, -2.07).addScaledVector(n, 0.004), wp(0.58, -2.07).addScaledVector(n, 0.004), 0.012, 0.008, n);
    }
    { // rear ledge flange
      const pa = P(0.995 * S, T.YLEDGE, T.ZREAR - 0.02), pc = P(0, T.YLEDGE, T.ZREAR - 0.02);
      hlTagS(b, S, 'tu_flangeB', '炮塔尾部挂网角钢(*)', 'sheet');            // not mirrored like the rest: S = +1 is the half at x > 0 = LEFT here
      tuBar(b, 'paint', pa, pc, 0.04, 0.05, up);
      b.tag();
    }

    /* ---- inner cheek block: bolted angle bar along its sharp front top edge on both lip segments (the wing's lip running on in to the
           shield, net rod under it; photos T-90M_01 / _22 / 066) and seam strips down the cut-back face at the two segment joints - the kink
           between the frontal and the diagonal face, and the joint with the wing at A (the "<" chevrons of the side drawing, photo 2610) ---- */
    {
      const sd = S > 0 ? 'R' : 'L', axK = T.FLANK_XK;
      const ax0 = Math.max(T.flankInX(S, T.FLANK_ZF) + 0.01, T.MT.OUT[sd][0][0] + 0.012), ax1 = Math.abs(A.x);   // visible edge: outboard of the mantlet half -> A
      const fp = (ax, y) => P(-ax * S, y, T.flankFront(ax));
      tuTagS(b, S, 'tu_flip', '*翼内端前缘角钢', 'sheet');
      for (const [a0, a1] of [[ax0, axK + 0.012], [axK - 0.012, ax1]]) {                            // frontal + diagonal segment (overlapping at the kink)
        const dE = fp(a1, 0).sub(fp(a0, 0)).normalize(), nF = new Vector3().crossVectors(up, dE).normalize(); if (nF.z < 0) nF.negate();   // lip band normal
        const top = (ax, dn, dy) => fp(ax, T.flankTopY(ax) + dy).addScaledVector(nF, dn);
        tuBar(b, 'paint', top(a0, 0.012, 0.004), top(a1, 0.012, 0.004), 0.05, 0.008, up);         // flat on the edge
        tuBar(b, 'paint', top(a0, 0.004, -0.022), top(a1, 0.004, -0.022), 0.045, 0.008, nF);       // flange down the lip band
        tuBoltRow(b, top(a0 + 0.012, 0.008, -0.026), top(a1 - 0.012, 0.008, -0.026), nF, 0.10, 0.03, true);
        tuRod(b, 'paint', top(a0, 0.03, -0.05), top(a1, 0.03, -0.05), 0.007, 8, false);            // net rod
      }
      const nU = (id, fb) => { const s = TANK.solidById[id]; return s ? s.planes[s.outerIdx].n.clone() : fb; };
      const nFr = nU('tu_flank_under_' + sd, P(0, -0.8, 0.6)), nDg = nU('tu_flank_underD_' + sd, P(-0.25 * S, -0.8, 0.55));
      const nWg = new Vector3().crossVectors(B.clone().sub(A), m(T.U_A).sub(A)).normalize(); if (nWg.y > 0) nWg.negate();   // the wing's own undercut
      const seams = [[P(-axK * S, T.YLEDGE - 0.004, T.FLANK_ZF), P(-T.FLANK_GK[0] * S, 0, T.FLANK_GK[1]), nFr.clone().add(nDg).normalize()],
        [A.clone().setY(T.YLEDGE - 0.004), m(T.U_A), nDg.clone().add(nWg).normalize()]];
      seams.forEach(([a, c, n], k) => {
        tuTagS(b, S, 'tu_rib' + (k + 1), '*侧前下护板接缝条 ' + (k + 1), 'sheet');
        tuBar(b, 'paint', a.clone().addScaledVector(n, 0.006), a.clone().lerp(c, 0.88).addScaledVector(n, 0.006), 0.03, 0.012, n);
      });
      b.tag();
    }
  }

  /* ---- beak core: collar seat land (ring on the core front, seen through the slot behind the gun ring).  The mantlet halves with their
         cover plates, box and coax port ride on the gun (40c TU.MT, 41ec gqBuildMantlet) ---- */
  {
    const ring = new THREE.RingGeometry(0.12, T.LAND_R, 40); b.add('paint', ring, M4(0, 0.277, T.COLLAR_Z + 0.002), { faceKind: 5 });
  }

  /* ---- roof: C13 hatch plates (bolts, grit), front grit plates, lifting lugs (C14), bosses ---- */
  {
    const Y = T.YHATCH;
    for (const S of [1, -1]) {
      const x0 = -0.015 * S, x1 = -0.27 * S;
      for (const [x, z] of [[x0, -0.005], [x1, -0.005], [x0, -0.495], [x1, -0.495], [x1, -0.25], [x0, -0.25]]) tuBolt(b, P(x, Y, z), up());
      b.add('paint', new BoxGeometry(0.22, 0.004, 0.44), M4(-0.1425 * S, Y + 0.002, -0.25), { faceKind: 4 });
      // front roof non-slip plates beside the beak (photo T-90M_01)
      tuTagS(b, S, 'tu_grit', '炮塔顶前防滑板(*)', 'sheet');
      b.add('paint', new BoxGeometry(0.30, 0.006, 0.36), M4(-0.47 * S, T.YROOF + 0.003, 0.17, 0, -0.05 * S, 0), { faceKind: 4 });
      for (const [x, z] of [[-0.335, 0.34], [-0.605, 0.32], [-0.335, 0.0], [-0.605, 0.0]]) tuBolt(b, P(x * S, T.YROOF + 0.006, z), up(), true);
      b.tag();
    }
    // bustle magazine blow-off panels (TU_VENT): the dark recess under each panel stays with the roof (it is what shows once the panel is gone); the 12 mm panel
    // with rounded corners, its two hinge knuckles, the D-handle lifting lug with the yellow loop and its round bosses (photo T-90M_16) is one attachment of
    // breakage kind 'vent' - the cook-off of the bustle rack blows it out in one piece (61_sim.js ventRack)
    if (!MAT.tuYellow) MAT.tuYellow = registerXray(new MeshStandardMaterial({ color: 0xc9a227, roughness: 0.75, metalness: 0.0 }), 0.85);
    dgInnerMat();
    const V = TU_VENT, zc = (V.z0 + V.z1) / 2, yT = T.YROOF + V.t;
    const rrect = (x0, x1, z0, z1, r) => { const s = new THREE.Shape(); s.moveTo(x0 + r, z0); s.lineTo(x1 - r, z0); s.quadraticCurveTo(x1, z0, x1, z0 + r); s.lineTo(x1, z1 - r); s.quadraticCurveTo(x1, z1, x1 - r, z1);
      s.lineTo(x0 + r, z1); s.quadraticCurveTo(x0, z1, x0, z1 - r); s.lineTo(x0, z0 + r); s.quadraticCurveTo(x0, z0, x0 + r, z0); return s; };
    const slab = (shape, top, depth, bev) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 1, curveSegments: 4 }); g.rotateX(PI / 2); g.translate(0, top, 0); return g; };   // shape (x, z) -> plan, extruded down from `top`
    for (const p of V.panels) {
      b.tag();
      b.add('dgInner', slab(rrect(p.x0 - 0.008, p.x1 + 0.008, V.z0 - 0.008, V.z1 + 0.008, 0.053), T.YROOF + 0.003, 0.003, 0), null);
      b.tag(p.id, { cn: p.cn, kind: 'vent' });
      b.add('paint', slab(rrect(p.x0, p.x1, V.z0, V.z1, 0.045), yT, V.t - 0.002, 0.002), null, { faceKind: 5 });
      for (const dx of [-0.11, 0.11]) {                                       // hinge knuckles on the front edge
        const hx = (p.x0 + p.x1) / 2 + dx;
        b.add('paint', new BoxGeometry(0.07, 0.008, 0.05), M4(hx, yT + 0.004, V.z1 - 0.035));
        b.add('darkSteel', new CylinderGeometry(0.011, 0.011, 0.075, 10), M4(hx, yT + 0.011, V.z1 - 0.014, 0, 0, PI / 2));
      }
      b.add('paint', new BoxGeometry(0.10, 0.012, 0.17), M4(p.lug, yT + 0.006, zc), { faceKind: 5 });
      b.add('paint', new TorusGeometry(0.045, 0.011, 6, 14, PI), M4(p.lug, yT + 0.012, zc, 0, PI / 2, 0));
      b.add('tuYellow', new TorusGeometry(0.035, 0.008, 6, 12), M4(p.lug, yT + 0.05, zc, 0.6, PI / 2, 0));
      for (const [x, z] of p.boss) { dCyl(b, 'paint', 0.05, 0.052, 0.025, x, yT + 0.0125, z, 0, 0, 0, 18); tuBolt(b, P(x, yT + 0.025, z), up(), true); }
    }
    // the round boss in front of the panels stays a roof fitting
    b.tag('tu_boss1', { cn: '炮塔后顶圆盖 1', kind: 'heavy' });
    dCyl(b, 'paint', 0.05, 0.052, 0.025, 0.18, T.YROOF + 0.0125, -2.2, 0, 0, 0, 18); tuBolt(b, P(0.18, T.YROOF + 0.025, -2.2), up(), true);
    b.tag();
  }

  tuRepaint();
  /* grit-coated cover plates on the sloped roof-wedge facets between the tiles and the flank plates, where the front pods sit
     (photos T-90M_01 / 066: that area is sand-coated like the tiles, not bare paint) */
  const nCov = { L: 0, R: 0 };
  for (const s of TANK.solids) {
    if (!/^tu_flank_up_/.test(s.id) || !s.mesh) continue;
    const f = s.outerFace(); if (!f) continue;
    const n = s.planes[s.outerIdx].n, c = polyCentroid(f.poly);
    const pts = f.poly.map(p => p.clone().lerp(c, 0.10).addScaledVector(n, 0.008));
    const no = ++nCov[c.x > 0 ? 'L' : 'R']; hlTagS(b, c.x, 'tu_wcov' + no, '*前楔顶防滑盖板 ' + no, 'sheet');
    try { b.add('paint', solidGeometry(makePlate({ id: 'tu_tmp', pts, normal: n, t: 8 })), null, { faceKind: 4 }); } catch (e) { /* degenerate facet */ }
  }
  b.tag();
  if (typeof tuBuildNet === 'function') tuBuildNet(b, turret);
  if (typeof tuBuildBasket === 'function') tuBuildBasket(b, turret);
  if (typeof tuBuildPods === 'function') tuBuildPods(b, turret);
  function up() { return P(0, 1, 0); }
}

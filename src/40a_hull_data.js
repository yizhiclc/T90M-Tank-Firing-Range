'use strict';
/* ============================================================================
   40a_hull_data.js : HULL armour plates + hull ERA (T-90M "Proryv-3")              [OWNER: hull builder]
   Contract: function buildHullSolids(S) pushes Solid objects (part:'hull') into S.
   Hull frame: +X vehicle LEFT, +Y up, +Z forward, y=0 ground, z=0 hull mid-length (see reference/MASTER.md).
   Sources: reference/hull/SPEC_HULL.md sections B/C/E/F + photos (photos win where they disagree).
   * The visible hull shell IS these plates (glacis, nose, roof around the ring opening, engine deck, rear plates,
     fender strips, the hollow wedge-shaped front fender boxes built from thin face plates).
   * Hull ERA = only the stepped louvre field on the upper glacis (4 column slabs) + 2 wedge plates, drawn with the
     custom cassette looks ERA_STYLES.hlLouvre / hlWedgeL / hlWedgeR registered below.
   ============================================================================ */

/* ---- hull geometry datums (hull frame, metres) ---- */
const HL = {
  GL_HW: 0.953, Z_CREST: 2.884, Y_CREST: 0.85, Z_GLT: 1.62, Y_GLT: 1.34,   // glacis
  Z_NOSE_B: 2.25,                     // lower nose plate meets the belly
  HX_LOW: 1.10, HX_ROOF: 1.49, HX_FEND: 1.66, Y_STRIP: 1.33,
  Z_RP: -3.35, Y_RP_TOP: 1.34, Y_RP_MID: 0.78, Z_BELLY_R: -3.00,
  Z_RING_F: 0.167 + 0.95 + 0.02, Z_RING_R: 0.167 - 0.95 - 0.036,           // ring-zone rectangle limits (roof opening r 0.95 inside)
  Y_DECK_F: 1.38, Y_DECK_R: 1.34,
  Z_FB_R: 2.56,                       // rear end of the front fender box / start of the rear fender piece
  Z_BULK: -1.20
};
/** glacis surface height at z (|x| <= 0.953) */
function hlGlY(z) { return HL.Y_CREST + (HL.Z_CREST - z) * 0.3877; }
/** engine-deck / roof top height at z */
function hlRoofY(z) {
  if (z >= HL.Z_RING_F) return HL.Y_GLT + (HL.Z_GLT - z) * ((1.38 - HL.Y_GLT) / (HL.Z_GLT - HL.Z_RING_F));
  if (z >= HL.Z_RING_R) return 1.38;
  return HL.Y_DECK_F + (z - HL.Z_RING_R) * ((HL.Y_DECK_F - HL.Y_DECK_R) / (HL.Z_RING_R - HL.Z_RP));
}
/** point on the glacis: d = slope distance DOWN from the top-edge centre, u = x, h = offset along the outward normal */
function hlGlP(d, u, h = 0) {
  return new Vector3(u, HL.Y_GLT - 0.3626 * d + 0.9319 * h, HL.Z_GLT + 0.9319 * d + 0.3626 * h);
}
/** left (+x) front fender box key vertices [x, y, z].  Photos win over the drawing's pointed beak (f34l_mod2020, 2396, 2397):
    near-vertical lower front face over a flared lip, a crease, a 40 deg bevel strip, flat top rising to the rear, chamfered outer top edge,
    vertical outer wall, faceted rounded front-outer corner.  Planar facets: FL front face, BV bevel, T top, CH chamfer, OW outer wall, IW inner wall. */
const HL_FB = (() => {
  // review round 2: nose lowered to the drawing (top 1.12 at z 3.13), outer wall moved out to x 1.78 and raised (1.105 .. 1.20)
  // so that it hides the track top run / idler crank (track outer face x 1.756, top 1.12)
  // the lower front-outer corner is tight (photos: near-square below the top chamfer): the track wraps the idler up INSIDE the box
  // (idler z 2.84 / y 0.79, band out to r 0.344 and x 1.766 over the end-connector nuts), and the old wide corner (K 1.70/3.20,
  // J 1.78/3.02) cut 3 cm into it.  Now >= 6 cm clear (tools: scratch fb_fit / clip_eval).
  const C = [0.953, 0.87, 3.33], L = [1.50, 0.87, 3.33], K = [1.72, 0.87, 3.29], J = [1.78, 0.865, 3.21];
  const Cc = [0.953, 0.96, 3.28], Lc = [1.50, 0.96, 3.28], Kc = [1.73, 0.98, 3.235];
  const Ct = [0.953, 1.12, 3.13], Lt = [1.58, 1.12, 3.13];
  const G = [0.953, 1.23, 2.56], E = [1.62, 1.23, 2.56], I = [1.78, 1.20, 2.56], Ib = [1.78, 0.86, 2.56];
  const v = (p, q) => [q[0] - p[0], q[1] - p[1], q[2] - p[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const n = cr(v(Lt, E), v(Lt, I)), xH = 1.78, zH = 3.12;
  const H = [xH, Lt[1] - (n[0] * (xH - Lt[0]) + n[2] * (zH - Lt[2])) / n[1], zH];
  return { C, L, K, J, Cc, Lc, Kc, Ct, Lt, G, E, I, Ib, H, glI: [0.953, 0.976, 2.56], crest: [0.953, 0.85, 2.884] };
})();
/** rear fender piece (glacis side, z 2.56 -> 1.62): top plane from (2.56, 1.23) to (1.62, 1.335) */
function hlFendTopY(z) { return 1.23 + (HL.Z_FB_R - z) * (0.105 / (HL.Z_FB_R - HL.Z_GLT)); }

/* ---------------------------------------------------------------------------- */
function buildHullSolids(S) {
  const P = (x, y, z) => new Vector3(x, y, z);
  const hullRef = TK.HULL_REF;
  const add = (o) => {
    const s = makePlate(Object.assign({ part: 'hull', ref: hullRef }, o));
    if (o.type === 'thin' && o.group !== 'internal') s.innerIdx = -1;     // external sheet metal: back face painted (no beige interior primer)
    S.push(s); return s;
  };
  const { GL_HW, Z_CREST, Y_CREST, Z_GLT, Y_GLT, HX_LOW, HX_ROOF, HX_FEND, Y_STRIP, Z_RP, Y_RP_TOP, Y_RP_MID, Z_BELLY_R } = HL;
  const ZNB = HL.Z_NOSE_B, YB_ = TK.YB;

  /* --- front --- */
  add({ id: 'hl_glacis', cn: '上前甲 · 复合装甲', t: 205, q: 1.18, qce: 1.9, type: 'composite', group: 'front', normal: TK.GL_N,
    pts: [P(-GL_HW, Y_CREST, Z_CREST), P(GL_HW, Y_CREST, Z_CREST), P(GL_HW, Y_GLT, Z_GLT), P(-GL_HW, Y_GLT, Z_GLT)] });
  // glacis cheeks x 0.953 .. 1.10 (under the front fender boxes): close the hull front corners (no open hole into the hull interior)
  for (const sg of [1, -1]) add({ id: 'hl_glcheek_' + (sg > 0 ? 'L' : 'R'), cn: (sg > 0 ? '左' : '右') + '上前甲侧缘', t: 80, group: 'front', normal: TK.GL_N,
    pts: [P(sg * GL_HW, Y_CREST, Z_CREST), P(sg * HX_LOW, Y_CREST, Z_CREST), P(sg * HX_LOW, Y_GLT - 0.005, Z_GLT), P(sg * GL_HW, Y_GLT - 0.005, Z_GLT)] });
  // lower nose: wedge solid (a straight 100 mm extrusion would poke its inner face out above the glacis at the crest = pale band)
  { const nose = makeSolidFromPoints({ id: 'hl_nose', cn: '下前甲', part: 'hull', t: 100, group: 'front', normal: P(0, -0.8577, 0.5141),
      pts: [P(-HX_LOW, Y_CREST, Z_CREST), P(HX_LOW, Y_CREST, Z_CREST), P(HX_LOW, YB_, ZNB), P(-HX_LOW, YB_, ZNB),
        P(-HX_LOW, Y_CREST - 0.01, Z_CREST - 0.2), P(HX_LOW, Y_CREST - 0.01, Z_CREST - 0.2), P(HX_LOW, YB_, ZNB - 0.2), P(-HX_LOW, YB_, ZNB - 0.2)] });
    S.push(nose); }

  /* --- roof: front strip, ring zone around the opening (r = TK.RR about z = TK.RZ), engine deck --- */
  const zF = HL.Z_RING_F, zR = HL.Z_RING_R, yF = hlRoofY(zF);
  add({ id: 'hl_roof_f', cn: '车体前顶甲 (驾驶员舱顶)', t: 40, group: 'roof', normal: P(0, 1, 0.08),
    pts: [P(-HX_ROOF, Y_GLT, Z_GLT), P(HX_ROOF, Y_GLT, Z_GLT), P(HX_ROOF, yF, zF), P(-HX_ROOF, yF, zF)] });
  {
    const N = 24, R = TK.RR, cz = TK.RZ, Y = 1.38;
    // radial projection of a ring direction onto the rectangle x +-HX_ROOF, z zR..zF
    const proj = (a) => {
      const dx = Math.cos(a), dz = Math.sin(a); let t = 1e9;
      if (dx > 1e-9) t = Math.min(t, HX_ROOF / dx); if (dx < -1e-9) t = Math.min(t, -HX_ROOF / dx);
      if (dz > 1e-9) t = Math.min(t, (zF - cz) / dz); if (dz < -1e-9) t = Math.min(t, (zR - cz) / dz);
      return [dx * t, cz + dz * t];
    };
    const corners = [[HX_ROOF, zF], [-HX_ROOF, zF], [-HX_ROOF, zR], [HX_ROOF, zR]].map(([x, z]) => ({ x, z, a: (Math.atan2(z - cz, x) + TAU) % TAU }));
    for (let i = 0; i < N; i++) {
      const a0 = i / N * TAU, a1 = (i + 1) / N * TAU;
      const pts = [P(Math.cos(a0) * R, Y, cz + Math.sin(a0) * R), P(Math.cos(a1) * R, Y, cz + Math.sin(a1) * R)];
      const b1 = proj(a1), b0 = proj(a0);
      pts.push(P(b1[0], Y, b1[1]));
      for (const c of corners.filter(c => c.a > a0 && c.a < a1).sort((p, q) => q.a - p.a)) pts.push(P(c.x, Y, c.z));
      pts.push(P(b0[0], Y, b0[1]));
      add({ id: 'hl_roof_' + i, cn: '车体顶甲 (炮塔座圈周围)', t: 40, group: 'roof', normal: P(0, 1, 0), pts });
    }
  }
  add({ id: 'hl_deck', cn: '发动机舱顶甲', t: 20, group: 'roof', normal: P(0, 1, 0),
    pts: [P(-HX_ROOF, 1.38, zR), P(HX_ROOF, 1.38, zR), P(HX_ROOF, Y_RP_TOP, Z_RP), P(-HX_ROOF, Y_RP_TOP, Z_RP)] });

  /* --- rear --- */
  add({ id: 'hl_rear_top', cn: '后上甲 (上缘)', t: 30, group: 'rear', normal: P(0, 0, -1),
    pts: [P(-HX_ROOF, Y_RP_TOP, Z_RP), P(HX_ROOF, Y_RP_TOP, Z_RP), P(HX_ROOF, 1.16, Z_RP), P(-HX_ROOF, 1.16, Z_RP)] });
  add({ id: 'hl_rear_u', cn: '后上甲', t: 30, group: 'rear', normal: P(0, 0, -1),
    pts: [P(-HX_LOW, 1.16, Z_RP), P(HX_LOW, 1.16, Z_RP), P(HX_LOW, Y_RP_MID, Z_RP), P(-HX_LOW, Y_RP_MID, Z_RP)] });
  for (const sg of [1, -1]) add({ id: 'hl_rear_sp' + (sg > 0 ? 'L' : 'R'), cn: (sg > 0 ? '左' : '右') + '后翼子板封板', t: 10, group: 'rear', type: 'thin', normal: P(0, 0, -1),
    pts: [P(sg * HX_LOW, 1.16, Z_RP), P(sg * HX_FEND, 1.16, Z_RP), P(sg * HX_FEND, 0.95, Z_RP), P(sg * HX_LOW, 0.95, Z_RP)] });
  for (const sg of [1, -1]) add({ id: 'hl_rear_sq' + (sg > 0 ? 'L' : 'R'), cn: (sg > 0 ? '左' : '右') + '后翼子板封板', t: 10, group: 'rear', type: 'thin', normal: P(0, 0, -1),
    pts: [P(sg * HX_ROOF, Y_STRIP, Z_RP), P(sg * HX_FEND, Y_STRIP, Z_RP), P(sg * HX_FEND, 1.16, Z_RP), P(sg * HX_ROOF, 1.16, Z_RP)] });
  add({ id: 'hl_rear_l', cn: '后下甲', t: 25, group: 'rear', normal: P(0, -0.6, -0.8),
    pts: [P(-HX_LOW, Y_RP_MID, Z_RP), P(HX_LOW, Y_RP_MID, Z_RP), P(HX_LOW, YB_, Z_BELLY_R), P(-HX_LOW, YB_, Z_BELLY_R)] });

  /* --- belly --- */
  add({ id: 'hl_belly_f', cn: '前底甲', t: 30, group: 'floor', normal: P(0, -1, 0), pts: [P(-HX_LOW, YB_, ZNB), P(HX_LOW, YB_, ZNB), P(HX_LOW, YB_, 0), P(-HX_LOW, YB_, 0)] });
  add({ id: 'hl_belly_r', cn: '后底甲', t: 20, group: 'floor', normal: P(0, -1, 0), pts: [P(-HX_LOW, YB_, 0), P(HX_LOW, YB_, 0), P(HX_LOW, YB_, Z_BELLY_R), P(-HX_LOW, YB_, Z_BELLY_R)] });

  /* --- sides (lower hull side plates, hidden behind tracks/skirts), upper side lips, fender strips --- */
  for (const sg of [1, -1]) {
    const id = sg > 0 ? 'L' : 'R', sn = sg > 0 ? '左' : '右';
    add({ id: 'hl_side_' + id, cn: sn + '侧装甲', t: 80, group: 'side', normal: P(sg, 0, 0),
      pts: [P(sg * HX_LOW, YB_, ZNB), P(sg * HX_LOW, Y_CREST, Z_CREST), P(sg * HX_LOW, 1.335, Z_GLT), P(sg * HX_LOW, 1.335, Z_RP), P(sg * HX_LOW, Y_RP_MID, Z_RP), P(sg * HX_LOW, YB_, Z_BELLY_R)] });
    // vertical lip of the roof edge (roof 1.38 -> fender strip 1.33)
    add({ id: 'hl_sidelip_' + id, cn: sn + '车体顶部侧缘', t: 30, group: 'side', normal: P(sg, 0, 0),
      pts: [P(sg * HX_ROOF, Y_STRIP, Z_GLT), P(sg * HX_ROOF, Y_GLT, Z_GLT), P(sg * HX_ROOF, yF, zF), P(sg * HX_ROOF, 1.38, zR), P(sg * HX_ROOF, Y_RP_TOP, Z_RP), P(sg * HX_ROOF, Y_STRIP, Z_RP)] });
    // sponson floor / track guard over the upper track run (closes the sponson from below, visible with the skirts off)
    add({ id: 'hl_spfl_' + id, cn: sn + '履带上方挡泥板', t: 6, group: 'side', type: 'thin', normal: P(0, -1, 0),
      pts: [P(sg * HX_LOW, 1.165, HL.Z_FB_R), P(sg * 1.69, 1.165, HL.Z_FB_R), P(sg * HX_FEND, 1.165, Z_RP), P(sg * HX_LOW, 1.165, Z_RP)] });
    // fender strip (skirt hinge line along x = 1.66)
    add({ id: 'hl_strip_' + id, cn: sn + '翼子板', t: 10, group: 'side', type: 'thin', normal: P(0, 1, 0),
      pts: [P(sg * HX_ROOF, Y_STRIP, Z_GLT), P(sg * HX_FEND, Y_STRIP, Z_GLT), P(sg * HX_FEND, Y_STRIP, Z_RP), P(sg * HX_ROOF, Y_STRIP, Z_RP)] });

    /* --- front fender box: hollow wedge of thin face plates, open bottom (track passes under the rolled lip) and open rear --- */
    {
      const Q = (k) => P(sg * HL_FB[k][0], HL_FB[k][1], HL_FB[k][2]);
      const fb = (suf, cnx, keys, nrm, nv) => add({ id: 'hl_fb' + suf + '_' + id, cn: sn + '前翼子板箱 · ' + cnx, t: 10, group: 'front', type: 'thin', normal: nrm, zim: false, pts: keys.map(Q), noVisual: !!nv });
      fb('f', '前立面', ['C', 'L', 'Lc', 'Cc'], P(0, 0.25, 1));
      fb('bv', '前斜面', ['Cc', 'Lc', 'Lt', 'Ct'], P(0, 0.75, 0.65));
      fb('t', '顶板', ['Ct', 'Lt', 'E', 'G'], P(0, 1, 0.12));
      fb('ch', '外侧倒角', ['Lt', 'H', 'I', 'E'], P(sg, 1, 0));
      fb('ow', '外侧壁', ['H', 'J', 'Ib', 'I'], P(sg, 0, 0.1));
      // bent front-outer corner: ballistic facets only; drawn as ONE smooth-shaded sheet in 41ah_fender.js (hlFenderCorner)
      fb('c1', '前外角', ['L', 'K', 'Kc'], P(sg * 0.15, 0.45, 0.88), 1);
      fb('c2', '前外角', ['L', 'Kc', 'Lc'], P(sg * 0.15, 0.45, 0.88), 1);
      fb('c3', '前外角', ['K', 'J', 'Kc'], P(sg * 0.8, 0.22, 0.56), 1);
      fb('c4', '前外角', ['Kc', 'J', 'H'], P(sg * 0.8, 0.22, 0.56), 1);
      fb('c5', '前外角', ['Lc', 'Kc', 'Lt'], P(sg * 0.1, 0.66, 0.75), 1);
      fb('c6', '前外角', ['Kc', 'H', 'Lt'], P(sg * 0.16, 0.7, 0.7), 1);
      fb('iw', '内壁', ['C', 'Cc', 'Ct', 'G', 'glI', 'crest'], P(-sg, 0, 0));
    }
    /* --- rear fender piece beside the glacis (z 2.56 -> 1.62) --- */
    const ztop0 = hlFendTopY(HL.Z_FB_R), ztop1 = hlFendTopY(Z_GLT);
    add({ id: 'hl_fr_top_' + id, cn: sn + '前翼子板', t: 10, group: 'side', type: 'thin', normal: P(0, 1, 0.11),
      pts: [P(sg * GL_HW, ztop0, HL.Z_FB_R), P(sg * 1.62, ztop0, HL.Z_FB_R), P(sg * 1.60, ztop1, Z_GLT), P(sg * GL_HW, ztop1, Z_GLT)] });
    add({ id: 'hl_fr_ch_' + id, cn: sn + '前翼子板倒角', t: 10, group: 'side', type: 'thin', normal: P(sg, 1, 0),
      pts: [P(sg * 1.62, ztop0, HL.Z_FB_R), P(sg * 1.78, 1.20, HL.Z_FB_R), P(sg * HX_FEND, 1.30, Z_GLT), P(sg * 1.60, ztop1, Z_GLT)] });
    add({ id: 'hl_fr_in_' + id, cn: sn + '前翼子板内壁', t: 10, group: 'side', type: 'thin', normal: P(-sg, 0, 0),
      pts: [P(sg * GL_HW, hlGlY(HL.Z_FB_R), HL.Z_FB_R), P(sg * GL_HW, ztop0, HL.Z_FB_R), P(sg * GL_HW, ztop1 + 0.002, Z_GLT)] });
    add({ id: 'hl_fr_out_' + id, cn: sn + '前翼子板外壁', t: 10, group: 'side', type: 'thin', normal: P(sg, 0, 0),
      pts: [P(sg * 1.78, 1.13, HL.Z_FB_R), P(sg * 1.78, 1.20, HL.Z_FB_R), P(sg * HX_FEND, 1.30, Z_GLT), P(sg * HX_FEND, 1.16, Z_GLT)] });
  }

  /* --- internal partitions --- */
  add({ id: 'hl_bulkhead', cn: '发动机隔板', t: 14, group: 'internal', type: 'thin', normal: P(0, 0, 1),
    pts: [P(-HX_LOW + 0.02, YB_ + 0.03, HL.Z_BULK), P(HX_LOW - 0.02, YB_ + 0.03, HL.Z_BULK), P(HX_LOW - 0.02, 1.33, HL.Z_BULK), P(-HX_LOW + 0.02, 1.33, HL.Z_BULK)] });
  // integrator: rotating turret floor sits above the carousel (carousel hull y 0.52-0.90) -> y 0.955 (interior builder request)
  const fl = []; for (let i = 0; i < 12; i++) fl.push(P(Math.cos(i / 12 * TAU) * 0.93, 0.955, TK.RZ + Math.sin(i / 12 * TAU) * 0.93));
  add({ id: 'hl_turret_floor', cn: '炮塔底板 (转盘)', t: 10, group: 'internal', type: 'thin', normal: P(0, 1, 0), pts: fl });
  // integrator: ballistic race collar (visual collar is drawn by the hull details): closes the 4.5 cm ring gap (hull y 1.38-1.425) so shots at the crew do not slip through
  makeRingPlates({ id: 'hl_collar', name: 'Race collar', cn: '炮塔座圈围板', part: 'hull', n: 20, c: P(0, TK.YROOF, TK.RZ), r0: 1.02, r1: 1.02, h: TK.YR - TK.YROOF, t: 60, group: 'roof', type: 'rolled', noVisual: true }).forEach(s => S.push(s));
  // integrator: the two stern fuel drums (drawn by 41aj_stern.js, HL_BAR: centre z -3.66, y 1.385, r 0.285) get thin ballistic shells (3 mm), so shots hit the drum before the fuel module behind it
  for (const [id, sx, cn] of [['A', -1, '右'], ['B', 1, '左']]) makeRingPlates({ id: 'hl_drum' + id, name: 'Fuel drum ' + id, cn: '尾部外挂油桶 (' + cn + ')', part: 'hull', n: 12, c: P(sx > 0 ? 0.0 : -0.94, 1.385, -3.66), axis: P(1, 0, 0), r0: 0.29, r1: 0.29, h: 0.94, t: 3, group: 'rear', type: 'thin', noVisual: true, phase: PI / 12, vis: 'circum' }).forEach(s => S.push(s));

  /* --- hull ERA: stepped louvre field on the upper glacis (one slab per column) + 2 wedge plates --- */
  const n = TK.GL_N.clone(), uy = TK.GL_S.clone(), ux = P(1, 0, 0);
  const F = HL_GLF;
  for (let i = 0; i < 4; i++) {
    const u = (i - 1.5) * F.colPitch, d = (F.d0 + F.d1) / 2;
    makeEraBrick(S, 'hl_era_g' + i, 'hull', hlGlP(d, u, F.t), ux, uy, n, F.colW, F.d1 - F.d0, F.t, { style: 'hlLouvre', cn: '上前甲 “Relikt” 反应装甲 (百叶式)' });
  }
  for (const sg of [1, -1]) {
    const W = HL_GLW, u = sg * (W.xin + W.xout) / 2, d = (W.d0 + W.d1) / 2;
    makeEraBrick(S, 'hl_era_w' + (sg > 0 ? 'L' : 'R'), 'hull', hlGlP(d, u, W.t), ux, uy, n, W.xout - W.xin, W.d1 - W.d0, W.t, { style: sg > 0 ? 'hlWedgeL' : 'hlWedgeR', cn: '上前甲 楔形反应装甲块' });
  }
}

/* ============================================================================
   ERA cassette looks of the glacis (unit orientation: X = vehicle left, Y = UP the slope (towards the turret), Z = outward normal; centred)
   ============================================================================ */
const HL_GLF = { d0: 0.07, d1: 0.50, colPitch: 0.275, colW: 0.27, t: 0.05 };          // louvre field (SPEC F, photos 2396/2612/cc0_09)
const HL_GLW = { xin: 0.565, xout: 0.86, d0: 0.0, d1: 0.56, t: 0.05 };                 // wedge plates

/** MAT.era maps one cassette face onto UV 0..1 (frame at the border, sand-coated cover inside, bolt pockets near the corners).
    Our stepped field is built from many small parts, so each part's UVs are box-projected into a sub-rectangle of that texture:
    'cover' parts -> the clean coated centre, 'frame' parts -> the painted border strip. */
function hlUvRect(g, kind) {
  const [u0, u1, v0, v1] = kind === 'frame' ? [0.004, 0.022, 0.30, 0.70] : [0.30, 0.70, 0.30, 0.70];
  const geo = g.index ? g.toNonIndexed() : g;
  geo.computeBoundingBox(); const bb = geo.boundingBox, sz = bb.getSize(new Vector3()), L = Math.max(sz.x, sz.y, sz.z, 1e-4);
  const pos = geo.attributes.position, uv = new Float32Array(pos.count * 2);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    n.crossVectors(b.clone().sub(a), c.clone().sub(a)); const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const p = [a, b, c][k]; let s, t;
      const q = p.clone().sub(bb.min).divideScalar(L);
      if (az >= ax && az >= ay) { s = q.x; t = q.y; } else if (ax >= ay) { s = q.z; t = q.y; } else { s = q.x; t = q.z; }
      uv[(i + k) * 2] = u0 + (u1 - u0) * s; uv[(i + k) * 2 + 1] = v0 + (v1 - v0) * t;
    }
  }
  geo.setAttribute('uv', new BufferAttribute(uv, 2)); return geo;
}
/** box helper for style geometry: size + centre, optional rotation about X */
function hlGBox(parts, sx, sy, sz, x, y, z, rx = 0) { const g = new BoxGeometry(sx, sy, sz); if (rx) g.rotateX(rx); g.translate(x, y, z); parts.push(g); return g; }
function hlGBolt(parts, x, y, z, r, h, seg) {
  const g = new CylinderGeometry(r, r, h, seg); g.rotateX(PI / 2); g.translate(x, y, z + h / 2); parts.push(g);
  const w = new CylinderGeometry(r * 1.45, r * 1.45, 0.003, 12); w.rotateX(PI / 2); w.translate(x, y, z + 0.0015); parts.push(w);
}
/** prism from a cross-section polygon in the (X, Z) plane, extruded along Y between y0 and y1 */
function hlPrismXZ(pts, y0, y1) {
  const s = new T.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false });
  g.rotateX(PI / 2);           // shape (x, y=z) extruded along +z  ->  (x, -z_ext, y)  : shape-y becomes Z, extrusion runs along -Y
  g.translate(0, y1, 0);
  return g;
}

/** an ERA style made of 'cover' (sand-coated) and 'frame' (painted) parts */
function hlEraMerge(C, Fr) { return mergeKey([...C.map(g => hlUvRect(g, 'cover')), ...Fr.map(g => hlUvRect(g, 'frame'))]); }

ERA_STYLES.hlLouvre = (w, h, t) => {
  // photos cc0_09 (top-down) + 2396: nose end = flat plate with 3 round bolts, 4 louvre steps rising towards the turret,
  // turret end = bolting strip with 3 big hex bolts
  const C = [], Fr = [], z0 = -t / 2;
  hlGBox(Fr, w, h, 0.012, 0, 0, z0 + 0.006);                                        // mounting plate on the glacis
  const yN0 = -h / 2, yN1 = -h / 2 + 0.085;                                          // nose end: flat plate
  hlGBox(C, w - 0.022, yN1 - yN0, 0.02, 0, (yN0 + yN1) / 2, z0 + 0.012 + 0.01);
  for (const x of [-0.085, 0, 0.085]) hlGBolt(Fr, x, yN0 + 0.03, z0 + 0.032, 0.011, 0.007, 8);
  const yT1 = h / 2, yT0 = h / 2 - 0.065;                                            // turret end: hex-bolt strip
  hlGBox(C, w - 0.022, yT1 - yT0, 0.036, 0, (yT0 + yT1) / 2, z0 + 0.012 + 0.018);
  for (const x of [-0.085, 0, 0.085]) hlGBolt(Fr, x, (yT0 + yT1) / 2, z0 + 0.048, 0.016, 0.010, 6);
  const sl = (yT0 - yN1) / 4;
  for (let k = 0; k < 4; k++) {
    const ya = yN1 + k * sl, top = 0.020 + k * 0.004;
    hlGBox(C, w - 0.022, sl - 0.006, top, 0, ya + sl / 2 + 0.003, z0 + 0.012 + top / 2);
    hlGBox(C, w - 0.022, 0.010, 0.012, 0, ya + 0.006, z0 + 0.012 + top + 0.002);    // raised lip on the nose-side edge
  }
  for (const sx of [-1, 1]) hlGBox(Fr, 0.011, h, 0.044, sx * (w / 2 - 0.0055), 0, z0 + 0.012 + 0.022);   // half-ribs
  const g = paintify(mergeKey([...C, ...Fr]), 3); g.userData.matKey = 'paint';   // Army-2022 louvre: painted hull green (photos 2396 / 2612)
  return g;
};
function hlWedgeGeo(w, h, t, sg) {
  // photos 2396 / cc0_09: thick block, flat sand-coated top, INNER edge (towards the louvre field) bevelled, tapered nose end,
  // lug with 2 big hex bolts at the turret-end outer corner
  const C = [], Fr = [], z0 = -t / 2, X = (x) => sg * x;
  const sec = [[-w / 2, z0], [w / 2, z0], [w / 2, z0 + t - 0.004], [-w / 2 + 0.05, z0 + t - 0.004], [-w / 2, z0 + 0.01]].map(p => [X(p[0]), p[1]]);
  if (sg < 0) sec.reverse();
  C.push(hlPrismXZ(sec, -h / 2 + 0.05, h / 2 - 0.005));
  const sec2 = [[-w / 2, z0], [w / 2, z0], [w / 2, z0 + 0.02], [-w / 2, z0 + 0.01]].map(p => [X(p[0]), p[1]]);
  if (sg < 0) sec2.reverse();
  C.push(hlPrismXZ(sec2, -h / 2, -h / 2 + 0.05));
  hlGBox(Fr, 0.12, 0.09, 0.024, X(w / 2 + 0.035), h / 2 - 0.07, z0 + 0.012);
  for (const dx of [-0.03, 0.03]) hlGBolt(Fr, X(w / 2 + 0.035 + dx), h / 2 - 0.07, z0 + 0.024, 0.02, 0.013, 6);
  for (const y of [-0.12, 0.08]) hlGBolt(Fr, X(0.03), y, z0 + t - 0.004, 0.011, 0.006, 8);
  // taper in plan (photo 2396 / review): ~0.22 wide at the nose end, ~0.30 at the turret end
  const body = mergeKey(C), pa = body.attributes.position;
  for (let i = 0; i < pa.count; i++) { const k = (pa.getY(i) + h / 2) / h; pa.setX(i, pa.getX(i) * (0.22 + 0.08 * k) / w); }
  body.computeVertexNormals();
  const g = mergeKey([paintify(body, 4), paintify(mergeKey(Fr), 3)]); g.userData.matKey = 'paint';   // hull green, sand-coated non-slip look
  return g;
}
ERA_STYLES.hlWedgeL = (w, h, t) => hlWedgeGeo(w, h, t, 1);
ERA_STYLES.hlWedgeR = (w, h, t) => hlWedgeGeo(w, h, t, -1);

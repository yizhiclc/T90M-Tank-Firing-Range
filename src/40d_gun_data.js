'use strict';
/* ============================================================================
   40d_gun_data.js : GUN + ROOF-EQUIPMENT armour plates   [OWNER: gun + equipment builder, prefix gq]
   Contract: function buildGunSolids(S) pushes Solid objects into S.
   * barrel (part:'gun', GUN frame: origin = trunnion TK.TRUN, +Z along the bore), ids 'barrel_*', noVisual (drawn by 41d_gun_build.js):
     sleeve zone (tube 44 mm + 6 mm sleeve), bore-evacuator zone (44 + 20 mm), bare tube 44 mm - octagonal ring plates whose faces
     lie on the visible surface (circumradius = r / cos(22.5 deg)).
   * roof equipment (part:'turret', TURRET frame), ids 'gq_*', noVisual (visible geometry in 41e*.js; the plate outer faces coincide with
     it within ~1 cm).  Housings are HOLLOW (one plate per wall) because the simulator measures the line-of-sight path inside a solid.
   ============================================================================ */
function buildGunSolids(S) {
  const P = (x, y, z) => new Vector3(x, y, z), K = 1 / Math.cos(PI / 8);
  /* ---- 125 mm barrel ---- */
  const ring = (id, cn, z0, z1, r0, r1, t, type = 'rolled') =>
    makeRingPlates({ id, name: id, cn, part: 'gun', n: 8, c: P(0, 0, z0), axis: P(0, 0, 1), r0: r0 * K, r1: r1 * K, h: z1 - z0, t, group: 'barrel', type, noVisual: true, phase: PI / 8 }).forEach(s => S.push(s));
  ring('barrel_s', '炮管 (热护套段)', 0.40, 2.47, 0.118, 0.100, 50);
  ring('barrel_e', '炮管 (抽气装置段)', 2.47, 3.32, 0.118, 0.118, 64);
  ring('barrel_t', '炮管 (炮口段)', 3.32, 4.676, 0.092, 0.084, 44);

  /* ---- roof equipment (turret frame) ---- */
  const TR = 'turret', ref = (x, y, z) => P(x, y, z);
  const plate = (id, cn, pts, inside, t, type = 'thin', group = 'optics', extra = {}) =>
    S.push(makePlate(Object.assign({ id, cn, part: TR, pts: pts.map(p => P(...p)), ref: ref(...inside), t, type, group, noVisual: true }, extra)));
  const R0 = gqR.roof;
  /* Sosna-U housing (22 mm): front, two sides, rear, top + the lens bracket front */
  {
    const [sx, sz] = gqR.sosna, hw = gqSOSNA.w / 2, hd = gqSOSNA.d / 2, yb = R0 + 0.03, yt = R0 + gqSOSNA.h, c = [sx, R0 + 0.16, sz];
    plate('gq_sosna_f', '瞄准镜 Sosna-U 前壁', [[sx - 0.08, yb, sz + hd - 0.012], [sx + 0.08, yb, sz + hd - 0.012], [sx + 0.08, yt, sz + hd - 0.012], [sx - 0.08, yt, sz + hd - 0.012]], c, 22);
    plate('gq_sosna_l', '瞄准镜 Sosna-U 侧壁', [[sx + hw, yb, sz - hd], [sx + hw, yb, sz + hd], [sx + hw, yt, sz + hd], [sx + hw, yt, sz - hd]], c, 22);
    plate('gq_sosna_r', '瞄准镜 Sosna-U 侧壁', [[sx - hw, yb, sz - hd], [sx - hw, yb, sz + hd], [sx - hw, yt, sz + hd], [sx - hw, yt, sz - hd]], c, 22);
    plate('gq_sosna_b', '瞄准镜 Sosna-U 后壁', [[sx - hw, yb, sz - hd], [sx + hw, yb, sz - hd], [sx + hw, yt, sz - hd], [sx - hw, yt, sz - hd]], c, 22);
    plate('gq_sosna_t', '瞄准镜 Sosna-U 顶盖', [[sx - hw, yt + 0.02, sz - hd], [sx + hw, yt + 0.02, sz - hd], [sx + hw, yt + 0.02, sz + hd], [sx - hw, yt + 0.02, sz + hd]], c, 22);
    const lx = sx + hw + 0.09;
    plate('gq_sosna_head', 'Sosna-U 镜头支架', [[lx - 0.085, R0 + 0.04, sz + 0.14], [lx + 0.085, R0 + 0.04, sz + 0.14], [lx + 0.085, R0 + 0.14, sz + 0.14], [lx - 0.085, R0 + 0.14, sz + 0.14]], [lx, R0 + 0.09, sz], 15);
  }
  /* commander's cupola: 8 rolled ring plates 70 mm + hatch lid 25 mm; PNK-6 front plate */
  {
    const [cx, cz] = gqR.cupola;
    makeRingPlates({ id: 'gq_cupola', name: 'cupola', cn: '车长指挥塔', part: TR, n: 8, c: P(cx, R0 + 0.028, cz), axis: P(0, 1, 0), r0: 0.366 * K, r1: 0.356 * K, h: 0.15, t: 70, group: 'roof', type: 'rolled', noVisual: true, phase: PI / 8 }).forEach(s => S.push(s));
    const lid = []; for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU; lid.push([cx + Math.cos(a) * 0.33 * K, R0 + 0.205, cz + Math.sin(a) * 0.33 * K]); }
    plate('gq_cupola_lid', '车长舱盖', lid, [cx, R0 + 0.10, cz], 25, 'rolled', 'roof');
    const [px, pz] = gqR.pnk;
    plate('gq_pnk', '车长全景镜 PNK-6', [[px - 0.215, R0 + 0.19, pz + 0.06], [px + 0.215, R0 + 0.19, pz + 0.06], [px + 0.215, R0 + 0.30, pz + 0.06], [px - 0.215, R0 + 0.30, pz + 0.06]], [px, R0 + 0.245, pz - 0.05], 15);
  }
  /* gunner's hatch lid, oval hatch lid (polygons on the lid top) */
  {
    const [hx, hz] = gqR.gunnerHatch, g = []; for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; g.push([hx + Math.cos(a) * 0.285, R0 + 0.074, hz + Math.sin(a) * 0.285]); }
    plate('gq_gunner_lid', '炮长舱盖', g, [hx, R0 - 0.1, hz], 25, 'rolled', 'roof');
    const [ox, oz] = gqR.oval, o = []; for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; o.push([ox + Math.cos(a) * 0.205 * 0.86, R0 + 0.033, oz + Math.sin(a) * 0.205]); }
    plate('gq_oval_lid', '后部椭圆舱盖', o, [ox, R0 - 0.1, oz], 20, 'rolled', 'roof');
  }
  /* RWS: pedestal ring (6 plates), housing side walls + sloped front, sensor wedge front */
  {
    const [rx, rz] = gqR.rws, yaw = RD(gqRwsYaw), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const W = (lx, ly, lz) => [rx + lx * cy + lz * sy, ly, rz - lx * sy + lz * cy];         // RWS-local -> turret
    makeRingPlates({ id: 'gq_rws_base', name: 'rws base', cn: '遥控武器站 底座', part: TR, n: 6, c: P(rx, R0, rz), axis: P(0, 1, 0), r0: 0.350 / Math.cos(PI / 6), r1: 0.343 / Math.cos(PI / 6), h: 0.25, t: 15, group: 'roof', type: 'thin', noVisual: true }).forEach(s => S.push(s));
    const c = W(0.15, 1.12, -0.05);
    plate('gq_rws_shl', '遥控武器站 机枪装甲罩', [W(0.31, 1.12, -0.36), W(0.31, 1.12, 0.30), W(0.28, 1.35, 0.20), W(0.28, 1.35, -0.36)], c, 15);
    plate('gq_rws_shr', '遥控武器站 机枪装甲罩', [W(-0.01, 1.12, -0.36), W(-0.01, 1.12, 0.30), W(0.02, 1.35, 0.20), W(0.02, 1.35, -0.36)], c, 15);
    plate('gq_rws_shf', '遥控武器站 机枪装甲罩', [W(-0.01, 1.12, 0.30), W(0.31, 1.12, 0.30), W(0.21, 1.22, 0.42), W(0.09, 1.22, 0.42)], c, 15);
    plate('gq_rws_sensor', '遥控武器站 光电模块', [W(-0.04, 1.26, -0.41), W(0.30, 1.26, -0.41), W(0.30, 1.395, -0.41), W(-0.04, 1.395, -0.41)], W(0.13, 1.34, -0.55), 12);
    plate('gq_rws_ammo', '遥控武器站 弹药箱', [W(0.48, 0.96, -0.21), W(0.48, 0.96, 0.13), W(0.48, 1.24, 0.13), W(0.48, 1.24, -0.21)], W(0.40, 1.10, -0.04), 4);
  }
  /* smoke-grenade banks: front face of each bank (thin) */
  for (const s of [1, -1]) {
    const { M } = gqSmokeFrame(s), e = gqSMOKE.pitch * 1.6, q = (x, y, z) => { const v = P(x, y, z).applyMatrix4(M); return [v.x, v.y, v.z]; };
    plate(s > 0 ? 'gq_smoke_l' : 'gq_smoke_r', '烟幕弹发射器', [q(-e, -e, 0.03), q(e, -e, 0.03), q(e, e, 0.03), q(-e, e, 0.03)], q(0, 0, -0.2), 4, 'thin', 'turretSide');
  }
  /* right-rear stowage box lid */
  {
    const [bx, bz] = gqR.box, a = RD(-10), W2 = 0.22, D2 = 0.435, y = gqR.boxY + 0.198;
    const q = (lx, lz) => [bx + lx * Math.cos(a) + lz * Math.sin(a), y, bz - lx * Math.sin(a) + lz * Math.cos(a)];
    plate('gq_box', '储物箱', [q(-W2, -D2), q(W2, -D2), q(W2, D2), q(-W2, D2)], [bx, R0 + 0.1, bz], 3, 'thin', 'roof');
  }
}

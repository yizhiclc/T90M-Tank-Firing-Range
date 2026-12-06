'use strict';
/* ============================================================================
   41ea_sights.js : Sosna-U, gunner's hatch, periscope ring, commander's cupola + vision blocks, PNK-6, oval hatch, sensor post
   [OWNER: gun + equipment builder, prefix gq]   Turret frame.  Called from buildTurretEquipment().
   ============================================================================ */
const gqSOSNA = { w: 0.30, d: 0.37, h: 0.30, base: 0.02 };      // body x/z/height (above roof); top of housing = roof + 0.32

function gqBuildSights(b, turret) {
  const GL = gqGlassKey();
  /* ===================== C1 Sosna-U gunner's sight head ===================== */
  {
    const [sx, sz] = gqR.sosna, y0 = gqSeat(sx, sz, gqR.roof), S = gqSOSNA;
    const L = gqLocal(b, M4(sx, y0, sz));
    const hw = S.w / 2, hd = S.d / 2, cf = 0.05, cr = 0.09;
    b.tag('gq_sosna', { cn: '炮长热像仪', kind: 'optic', solids: ['f', 'l', 'r', 'b', 't', 'head'].map(k => 'gq_sosna_' + k) });
    // plinth ring + bolted flange
    L.add('paint', gqLatheZ([[0.0, -0.001], [0.215, -0.001], [0.215, 0.012], [0.2, 0.026], [0.0, 0.026]], 32), M4(0, 0, 0, -PI / 2), { faceKind: 5 });
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; L.bolt([Math.cos(a) * 0.195, 0.026, Math.sin(a) * 0.195], [0, 1, 0], 0.8); }
    // armoured body: rounded front (plan radius = half width 0.15, review E4 / photos 08, armia2018, 066), rear corners lightly chamfered
    const zc = hd - hw, plan = [[-hw + 0.04, -hd], [hw - 0.04, -hd], [hw, -hd + 0.04], [hw, zc]];
    for (let k = 1; k < 16; k++) { const a = k / 16 * PI; plan.push([hw * Math.cos(a), zc + hw * Math.sin(a)]); }
    plan.push([-hw, zc], [-hw, -hd + 0.04]);
    L.add('paint', gqPrism(plan, S.h - S.base, 'xz', 0.008), M4(0, S.base + (S.h - S.base) / 2, 0));
    // top cover plate (hinged) + square cap plate + hinge knuckles
    const plan2 = plan.map(p => [p[0] * 0.96, p[1] * 0.96]);
    L.add('paint', gqPrism(plan2, 0.022, 'xz', 0.005), M4(0, S.h + 0.011, 0));
    L.bev('paint', 0.11, 0.016, 0.11, 0.004, -0.02, S.h + 0.03, 0.03);
    for (const [x, z] of [[-0.06, -0.02], [0.02, -0.02], [-0.06, 0.08], [0.02, 0.08]]) L.bolt([x, S.h + 0.038, z], [0, 1, 0], 0.55);
    for (const x of [-0.08, 0.08]) L.cyl('paint', 0.012, 0.012, 0.06, x, S.h + 0.012, -hd + 0.03, 0, 0, PI / 2, 10);
    for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; L.bolt([Math.cos(a) * 0.12, S.h + 0.022, Math.sin(a) * 0.15], [0, 1, 0], 0.5); }
    // side access doors (raised panels) held by two big vertical coil-spring latches + clamps per side (photos 07, 08)
    for (const s of [-1, 1]) {
      L.bev('paint', 0.012, 0.20, 0.13, 0.003, s * (hw + 0.006), 0.15, -0.055);
      L.box('darkSteel', 0.006, 0.18, 0.006, s * (hw + 0.013), 0.15, -0.122);                    // door hinge line
      for (const sz2 of [0.03, -0.15]) {
        if (s === 1 && sz2 > 0) continue;                                                          // (outboard front latch: under the lens bracket)
        L.add('darkSteel', gqSpringGeo(0.026, 0.0055, 0.15, 9), M4(s * (hw + 0.031), 0.075, sz2));
        L.box('paint', 0.04, 0.024, 0.045, s * (hw + 0.02), 0.068, sz2); L.box('paint', 0.04, 0.024, 0.045, s * (hw + 0.02), 0.234, sz2);
        L.box('darkSteel', 0.012, 0.17, 0.014, s * (hw + 0.06), 0.152, sz2);                     // clamp rod through the spring
        L.cyl('darkSteel', 0.01, 0.01, 0.035, s * (hw + 0.045), 0.25, sz2, 0, 0, PI / 2, 8);     // clamp lever pivot
      }
    }
    // front: armoured window hood (inboard) with coated glass
    { const xh = -0.07, zh = zc + Math.sqrt(hw * hw - xh * xh), ah = Math.atan2(xh / hw, (zh - zc) / hw);   // hood facing along the curved front
      const H = L.sub(M4(xh, 0.18, zh, 0, ah, 0));
      H.bev('paint', 0.11, 0.15, 0.05, 0.008, 0, 0, 0.012);
      H.add(GL, new PlaneGeometry(0.075, 0.105), M4(0, 0, 0.0375));
      H.box('paint', 0.12, 0.012, 0.06, 0, 0.082, 0.02); }                                         // brow
    // twin lens barrels on the outboard bracket (Ø0.11 x 0.27, ~12 deg up), with the window housing under them
    const out = 1;                                                                                  // +x = outboard on the left side
    L.bev('paint', 0.17, 0.09, 0.20, 0.008, out * (hw + 0.05), 0.105, 0.04);                      // bracket / window housing (clear of the wing tile below it)
    L.add(GL, new PlaneGeometry(0.12, 0.045), M4(out * (hw + 0.05), 0.10, 0.141));
    L.box('paint', 0.15, 0.01, 0.03, out * (hw + 0.05), 0.13, 0.15);
    L.bev('paint', 0.07, 0.06, 0.10, 0.006, out * (hw + 0.13), 0.175, 0.0);                     // riser from the housing up to the lens saddle
    const tp = RD(12);
    for (const dx of [-0.055, 0.058]) {
      const x = out * (hw + 0.13) + dx, yb = 0.255, zb = -0.08, zf = zb + 0.27 * Math.cos(tp), yf = yb + 0.27 * Math.sin(tp);
      L.cylAB('paint', [x, yb, zb], [x, yf, zf], 0.055, 0.055, 22);
      L.cylAB('paint', [x, yf - 0.012 * Math.sin(tp), zf - 0.012 * Math.cos(tp)], [x, yf + 0.004 * Math.sin(tp), zf + 0.004], 0.059, 0.059, 22);   // front rim
      L.cylAB('gqCap', [x, yf, zf], [x, yf + 0.024 * Math.sin(tp), zf + 0.024 * Math.cos(tp)], 0.058, 0.054, 22);                                  // rubber cap
      L.cylAB('darkSteel', [x, yf + 0.024 * Math.sin(tp), zf + 0.024 * Math.cos(tp)], [x, yf + 0.03 * Math.sin(tp), zf + 0.03 * Math.cos(tp)], 0.008, 0.008, 6);
      L.tube(gqKey('mtCable', 'darkSteel'), [[x, yf + 0.03 * Math.sin(tp), zf + 0.03], [x + 0.03, yf - 0.03, zf + 0.02], [x + 0.05, yf - 0.07, zf - 0.04], [x + 0.06, yf - 0.06, zf - 0.10]], 0.0018, 12, 4);   // cap lanyard
      L.cylAB('paint', [x, yb - 0.04, zb + 0.08], [x, yb - 0.01, zb + 0.08], 0.02, 0.02, 8);      // saddle post
    }
    L.box('paint', 0.22, 0.03, 0.05, out * (hw + 0.13), 0.205, 0.0);                              // tube saddle
    // third small tube below-left (laser / auxiliary channel)
    L.cylAB('paint', [-0.02 * out, 0.085, hd - 0.02], [-0.02 * out, 0.088, hd + 0.05], 0.035, 0.035, 16);
    L.cylAB('gqCap', [-0.02 * out, 0.088, hd + 0.05], [-0.02 * out, 0.089, hd + 0.065], 0.037, 0.034, 16);
    // cable conduit from the base into the roof
    L.tube('darkSteel', [[-hw - 0.01, 0.06, -0.08], [-hw - 0.05, 0.03, -0.12], [-hw - 0.07, 0.008, -0.2]], 0.012, 10, 6);
  }
  /* ===================== periscope ring in front of the Sosna (plan circle at x+0.585, z+0.11) ===================== */
  {
    const [px, pz] = gqR.periRing, y0 = gqSeat(px, pz, gqR.roof), L = gqLocal(b, M4(px, y0, pz));
    b.tag('gq_peri', { cn: '炮长潜望镜', kind: 'optic' });
    L.add('paint', gqLatheZ([[0.0, 0], [0.135, 0], [0.135, 0.018], [0.12, 0.03], [0.0, 0.03]], 28), M4(0, 0, 0, -PI / 2), { faceKind: 5 });
    L.add('paint', gqPrism([[-0.08, 0.0], [0.07, 0.0], [0.07, 0.10], [0.03, 0.125], [-0.08, 0.125]], 0.13, 'zy', 0.006), M4(0, 0.03, 0));
    L.add(GL, new PlaneGeometry(0.10, 0.04), M4(0, 0.10, 0.0715));
    L.box('paint', 0.12, 0.01, 0.03, 0, 0.135, 0.06);
    for (const s of [-1, 1]) { L.add('darkSteel', gqSpringGeo(0.012, 0.003, 0.07, 7), M4(s * 0.075, 0.045, -0.02)); L.box('darkSteel', 0.012, 0.09, 0.01, s * 0.08, 0.08, 0.02); }
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + 0.2; L.bolt([Math.cos(a) * 0.115, 0.03, Math.sin(a) * 0.115], [0, 1, 0], 0.6); }
  }
  /* ===================== C2 gunner's hatch (coaming ring = structure, lid with hinge, clamp and handle = attachment) ===================== */
  b.tag();
  {
    const [hx, hz] = gqR.gunnerHatch, y0 = gqSeat(hx, hz, gqR.roof), L = gqLocal(b, M4(hx, y0, hz));
    L.add('paint', gqLatheZ([[0.285, 0], [0.37, 0], [0.37, 0.02], [0.35, 0.05], [0.29, 0.05]], 40), M4(0, 0, 0, -PI / 2), { faceKind: 5 });   // coaming
    L.add('rubber', gqLatheZ([[0.27, 0.05], [0.29, 0.05], [0.29, 0.056], [0.27, 0.056]], 36), M4(0, 0, 0, -PI / 2));
    b.tag('gq_gunLid', { cn: '炮长舱盖', kind: 'heavy' });
    L.add('paint', gqLatheZ([[0.0, 0.054], [0.285, 0.054], [0.285, 0.074], [0.27, 0.088], [0.17, 0.09], [0.155, 0.11], [0.0, 0.112]], 40), M4(0, 0, 0, -PI / 2));   // lid + centre disc
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; L.bolt([Math.cos(a) * 0.12, 0.111, Math.sin(a) * 0.12], [0, 1, 0], 0.6); }
    // hinge (rear) : knuckles + torsion tube
    L.cylAB('paint', [-0.17, 0.07, -0.30], [0.17, 0.07, -0.30], 0.026, 0.026, 14);
    for (const x of [-0.12, 0.12]) { L.box('paint', 0.05, 0.04, 0.12, x, 0.075, -0.25); L.box('paint', 0.05, 0.07, 0.05, x, 0.035, -0.33); }
    // front clamp / spring assembly (photo 08 / plan 'H' at the front edge)
    L.box('paint', 0.20, 0.04, 0.05, 0, 0.075, 0.27);
    L.add('darkSteel', gqSpringGeo(0.014, 0.0035, 0.14, 10), M4(-0.07, 0.085, 0.30, 0, 0, -PI / 2));
    for (const x of [-0.09, 0.09]) L.box('darkSteel', 0.02, 0.05, 0.03, x, 0.085, 0.30);
    // grab handle on the lid
    L.tube('steel', [[-0.08, 0.11, 0.05], [-0.07, 0.15, 0.05], [0.07, 0.15, 0.05], [0.08, 0.11, 0.05]], 0.009, 16, 6);
    b.tag();
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; L.bolt([Math.cos(a) * 0.33, 0.032, Math.sin(a) * 0.33], [0, 1, 0], 0.6); }
  }
  /* ===================== C3 commander's cupola (8 vision blocks over the forward 270 deg) ===================== */
  {
    const [cx, cz] = gqR.cupola, y0 = gqSeat(cx, cz, gqR.roof), L = gqLocal(b, M4(cx, y0, cz));
    L.add('paint', gqLatheZ([[0.0, 0], [0.40, 0], [0.40, 0.018], [0.385, 0.028], [0.0, 0.028]], 48), M4(0, 0, 0, -PI / 2), { faceKind: 5 });   // base flange
    for (let k = 0; k < 18; k++) { const a = k / 18 * TAU; L.bolt([Math.cos(a) * 0.39, 0.028, Math.sin(a) * 0.39], [0, 1, 0], 0.8); }
    L.add('paint', gqLatheZ([[0.30, 0.028], [0.37, 0.028], [0.362, 0.10], [0.352, 0.10], [0.352, 0.152], [0.36, 0.152], [0.355, 0.178], [0.30, 0.178]], 48), M4(0, 0, 0, -PI / 2), { faceKind: 5 });
    // vision blocks: armoured frames + blue-violet glass (photo 11)
    for (let i = 0; i < 8; i++) {
      const a = RD(-118 + i * 33.7);                       // 0 = forward (+z)
      const F = L.sub(M4(Math.sin(a) * 0.352, 0.126, Math.cos(a) * 0.352, 0, a, 0));
      b.tag('gq_vis' + (i + 1), { cn: '指挥塔观察镜 ' + (i + 1), kind: 'optic' });
      F.bev('paint', 0.165, 0.078, 0.032, 0.006, 0, 0, 0.004);              // armoured frame
      F.box('gqBore', 0.140, 0.054, 0.004, 0, 0.002, 0.0195);               // dark recess
      F.add(GL, new PlaneGeometry(0.132, 0.048), M4(0, 0.002, 0.0216, RD(-8), 0, 0));
      F.box('paint', 0.17, 0.012, 0.04, 0, 0.044, 0.008, RD(12), 0, 0);    // sloped brow
    }
    // rear sector: plain armour + a lifting eye
    b.tag('gq_cupEye', { cn: '指挥塔吊环', kind: 'heavy' });
    L.tor('steel', 0.03, 0.008, 0, 0.13, -0.37, 0, 0, 0, 12);
    // hatch lid: round, two-step, slightly domed, 4 screws on a 0.27 square + small bolts (photo 11)
    b.tag('gq_cmdLid', { cn: '车长舱盖', kind: 'heavy' });
    L.add('paint', gqLatheZ([[0.0, 0.176], [0.335, 0.176], [0.335, 0.192], [0.32, 0.205], [0.26, 0.208], [0.24, 0.222], [0.12, 0.228], [0.0, 0.229]], 44), M4(0, 0, 0, -PI / 2));
    for (const [x, z] of [[-0.135, -0.135], [0.135, -0.135], [-0.135, 0.135], [0.135, 0.135]]) L.cyl('darkSteel', 0.014, 0.014, 0.01, x, 0.226, z, 0, 0, 0, 8);
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; L.bolt([Math.cos(a) * 0.29, 0.205, Math.sin(a) * 0.29], [0, 1, 0], 0.55); }
    // hinge at the rear, spring latch + handle
    L.cylAB('paint', [-0.14, 0.205, -0.33], [0.14, 0.205, -0.33], 0.028, 0.028, 14);
    for (const x of [-0.10, 0.10]) L.box('paint', 0.05, 0.05, 0.10, x, 0.195, -0.29);
    L.tube('steel', [[-0.06, 0.21, 0.22], [-0.05, 0.245, 0.22], [0.05, 0.245, 0.22], [0.06, 0.21, 0.22]], 0.008, 14, 6);
    L.box('darkSteel', 0.05, 0.03, 0.05, 0.22, 0.19, 0.18);
  }
  /* ===================== C4 PNK-6 panoramic sight head on the cupola front rim ===================== */
  {
    const [px, pz] = gqR.pnk, y0 = gqSeat(gqR.cupola[0], gqR.cupola[1], gqR.roof), L = gqLocal(b, M4(px, y0, pz));
    b.tag('gq_pnk', { cn: '车长全景瞄准镜', kind: 'optic', solids: ['gq_pnk'] });
    // PNK-6 (review E3, photos 11 / T-90M_23 / 07): horizontal cylindrical housing Ø0.12 x 0.43 along X (turret x -0.48 ... -0.91) at y 0.845,
    // carried by two upright bracket plates standing on the cupola front rim, twin-lens head at the outer (vehicle-right) end
    const yc = 0.245, xs = [-0.215, 0.215];
    L.cylAB('paint', [xs[0] + 0.03, yc, 0.0], [xs[1], yc, 0.0], 0.06, 0.06, 24);
    L.cylAB('paint', [xs[1], yc, 0], [xs[1] + 0.012, yc, 0], 0.066, 0.066, 24);                               // inner end cap
    L.add('paint', gqLatheZ([[0.0, 0.0], [0.035, 0.0], [0.035, 0.006], [0.0, 0.008]], 16), M4(xs[1] + 0.012, yc, 0, 0, PI / 2, 0));
    for (const x of [-0.12, 0.10]) for (const r of [0.0625]) L.add('darkSteel', new TorusGeometry(r, 0.004, 4, 24), M4(x, yc, 0, 0, PI / 2, 0));   // clamp bands
    // two upright bracket plates (trapezoids) from the rim (y 0.17) up to the housing, with gussets and bolts
    for (const x of [-0.11, 0.11]) {
      L.add('paint', gqPrism([[-0.23, 0.172], [-0.09, 0.172], [0.045, yc + 0.02], [-0.05, yc + 0.02]], 0.018, 'zy', 0.003), M4(x, 0, 0));
      L.box('paint', 0.06, 0.012, 0.15, x, 0.177, -0.16);
      for (const z of [-0.21, -0.11]) L.bolt([x + 0.02, 0.183, z], [0, 1, 0], 0.55);
      L.bolt([x + 0.0105, yc - 0.03, -0.02], [1, 0, 0], 0.5);
    }
    // torsion-spring bar + latch along the housing (rear side)
    L.cylAB('darkSteel', [-0.17, yc + 0.045, -0.06], [0.16, yc + 0.045, -0.06], 0.008, 0.008, 6);
    for (const x of [-0.17, 0.16]) L.box('paint', 0.02, 0.05, 0.03, x, yc + 0.03, -0.055);
    L.add('darkSteel', gqSpringGeo(0.012, 0.0028, 0.10, 8), M4(-0.02, yc + 0.045, -0.06, 0, 0, PI / 2));
    // twin-lens head at the outer end: housing block + two lens barrels tilted ~20 deg up-forward, black caps
    const hx0 = xs[0] + 0.02;
    L.add('paint', gqHullGeo([[hx0 - 0.07, yc - 0.075, -0.07], [hx0 + 0.06, yc - 0.075, -0.07], [hx0 - 0.07, yc - 0.075, 0.07], [hx0 + 0.06, yc - 0.075, 0.07],
      [hx0 - 0.07, yc + 0.085, -0.07], [hx0 + 0.06, yc + 0.085, -0.07], [hx0 - 0.07, yc + 0.06, 0.08], [hx0 + 0.06, yc + 0.06, 0.08]]), null);
    const tl = RD(20);
    for (const dx of [-0.033, 0.033]) {
      const A = [hx0 + dx - 0.005, yc + 0.015, 0.05], B = [A[0], A[1] + 0.11 * Math.sin(tl), A[2] + 0.11 * Math.cos(tl)];
      L.cylAB('paint', A, B, 0.029, 0.029, 16);
      L.cylAB('paint', [B[0], B[1] - 0.012 * Math.sin(tl), B[2] - 0.012 * Math.cos(tl)], B, 0.032, 0.032, 16);
      L.cylAB('gqCap', B, [B[0], B[1] + 0.018 * Math.sin(tl), B[2] + 0.018 * Math.cos(tl)], 0.032, 0.029, 16);
      L.tube(gqKey('mtCable', 'darkSteel'), [[B[0], B[1] + 0.02, B[2] + 0.02], [B[0] + 0.02, B[1] - 0.02, B[2] + 0.01], [B[0] + 0.03, B[1] - 0.06, B[2] - 0.04]], 0.0016, 8, 4);
    }
    L.add(GL, new PlaneGeometry(0.08, 0.035), M4(hx0 - 0.005, yc - 0.035, 0.0705));                              // lower window
  }
  /* ===================== C7 oval hatch (central; ring = structure) ===================== */
  b.tag();
  {
    const [ox, oz] = gqR.oval, y0 = gqSeat(ox, oz, gqR.roof), L = gqLocal(b, M4(ox, y0, oz));
    const E = L.sub(M4(0, 0, 0, 0, 0, 0, 0.215 / 0.25, 1, 1));         // ellipse = circle r 0.25 squeezed in x
    E.add('paint', gqLatheZ([[0.20, 0], [0.25, 0], [0.25, 0.012], [0.235, 0.022], [0.20, 0.022]], 40), M4(0, 0, 0, -PI / 2), { faceKind: 5 });
    b.tag('gq_ovalLid', { cn: '炮塔顶椭圆舱盖', kind: 'heavy' });
    E.add('paint', gqLatheZ([[0.0, 0.016], [0.205, 0.016], [0.205, 0.03], [0.19, 0.036], [0.0, 0.037]], 40), M4(0, 0, 0, -PI / 2));
    for (const z of [-0.08, 0.08]) L.tube('steel', [[0.10, 0.037, z], [0.08, 0.06, z], [-0.08, 0.06, z], [-0.10, 0.037, z]], 0.008, 14, 6);
    for (const z of [-0.12, 0.12]) { L.cylAB('paint', [0.19, 0.035, z - 0.04], [0.19, 0.035, z + 0.04], 0.018, 0.018, 10); L.box('paint', 0.07, 0.015, 0.06, 0.16, 0.036, z); }
  }
  /* ===================== C12 left-front sensor post ===================== */
  {
    const [x, z] = gqR.post, y0 = gqSeat(x, z, gqR.roof), L = gqLocal(b, M4(x, y0, z));
    b.tag('gq_post', { cn: '炮塔左侧传感器杆', kind: 'lamp' });
    L.cyl('paint', 0.055, 0.06, 0.02, 0, 0.01, 0, 0, 0, 0, 16);
    L.cyl('paint', 0.03, 0.03, 0.23, 0, 0.135, 0, 0, 0, 0, 14);
    L.cyl('paint', 0.045, 0.045, 0.02, 0, 0.25, 0, 0, 0, 0, 16);
    L.cyl('darkSteel', 0.02, 0.025, 0.02, 0, 0.27, 0, 0, 0, 0, 10);
  }
  /* small roof cap (vent / fan cover) left of the hatch plates */
  {
    const vx = 0.33, vz = -0.33, y0 = gqSeat(vx, vz, gqR.roof);                                   // x 0.33: clear of the Sosna plinth (it used to sit under its edge)
    b.tag('gq_vent', { cn: '炮塔通风口盖', kind: 'sheet' });
    b.add('paint', gqBevBox(0.16, 0.03, 0.10, 0.012), M4(vx, y0 + 0.015, vz));
    b.add('darkSteel', new BoxGeometry(0.11, 0.004, 0.05), M4(vx, y0 + 0.031, vz));
    b.tag();
  }
}

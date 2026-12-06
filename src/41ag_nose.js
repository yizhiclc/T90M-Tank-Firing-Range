'use strict';
/* ============================================================================
   41ag_nose.js : nose + glacis fittings + roof strip ahead of the turret          [OWNER: hull builder]
   (SPEC_HULL E1; photos t90m_front_pure_a22-2396, t90m_glacis_a22-2612, t90m_cc0_09_glacis, t90m_cc0_22_frontleft)
   ============================================================================ */
const HL_NOSE_N = new Vector3(0, -0.8577, 0.5141);          // outward normal of the lower nose plate (30 deg)
/** z of the lower nose plate surface at height y */
function hlNoseZ(y) { return HL.Z_NOSE_B + (y - TK.YB) / 0.599; }

/** b.tag() of a breakable attachment (30_geom.js) that exists left and right: the id gets the side letter, '*' in the name = 左 / 右, '*' in the solid ids = L / R.
    sg > 0 = vehicle LEFT (+x), < 0 = right, 0 = the middle one of three (letter C, 中).  mount only where the item does not touch any armour plate */
function hlTagS(b, sg, id, cn, kind, solids, mount) {
  const L = sg > 0 ? 'L' : sg < 0 ? 'R' : 'C', o = { cn: cn.replace('*', { L: '左', R: '右', C: '中' }[L]), kind };
  if (solids) o.solids = solids.map(s => s.replace('*', L));
  if (mount) o.mount = mount;
  return b.tag(id + L, o);
}

function hlBuildNose(b) {
  const V = (x, y, z) => new Vector3(x, y, z), ux = V(1, 0, 0), n = TK.GL_N, uS = TK.GL_S, uD = uS.clone().negate();
  const nN = HL_NOSE_N, nT = V(0, 0.5141, 0.8577);           // nose normal / nose up-slope tangent
  const zC = HL.Z_CREST, yC = HL.Y_CREST;

  /* --- nose crest strip (thick bolted edge between glacis and lower nose) + 6 bolts with big washers --- */
  const cN = V(0, 0.08, 1).normalize(), cU = V(0, 1, -0.08).normalize();
  { // crest strip: vertical front face + bevelled top running into the glacis (no flat top that catches dust / light)
    const pr = [[zC + 0.02, yC - 0.105], [zC + 0.02, yC - 0.02], [zC - 0.03, hlGlY(zC - 0.03) + 0.008], [zC - 0.17, hlGlY(zC - 0.17) + 0.005], [zC - 0.17, yC - 0.105]].map(([z, y]) => [-z, y]);
    const g = extrudeShape(pr, 1.93, 0.003); g.rotateY(PI / 2); b.add('paint', g, M4(0, 0, 0), { faceKind: 0 });   // shaded like the glacis plate
  }
  for (const x of [-0.81, -0.48, -0.16, 0.16, 0.48, 0.81]) {
    const p = V(x, yC - 0.052, zC + 0.026);
    b.add('paint', new CylinderGeometry(0.038, 0.04, 0.008, 18), hlAlign(p, cN));
    b.add('paint', new CylinderGeometry(0.026, 0.026, 0.022, 6), hlAlign(p.clone().addScaledVector(cN, 0.015), cN));
    b.add('paint', new CylinderGeometry(0.014, 0.016, 0.012, 8), hlAlign(p.clone().addScaledVector(cN, 0.031), cN));
  }
  // weld beads along the glacis side edges and top edge
  for (const sg of [1, -1]) hlTube(b, 'paint', [hlGlP(1.35, sg * 0.952, 0.004), hlGlP(0.0, sg * 0.952, 0.004)].map(p => [p.x, p.y, p.z]), 0.007, 5, 6);
  hlTube(b, 'paint', [[-0.953, HL.Y_GLT + 0.002, HL.Z_GLT - 0.004], [0.953, HL.Y_GLT + 0.002, HL.Z_GLT - 0.004]], 0.007, 5, 6);

  /* --- trim-vane (wave breaker) side lips: thin plates sticking out under the crest ends (photo 2396), sloped brackets --- */
  const yL = 0.80, zL0 = hlNoseZ(yL);
  for (const sg of [1, -1]) {
    hlTagS(b, sg, 'hl_vane', '防浪板*翼片', 'sheet');
    dBox(b, 'paint', 0.30, 0.012, 0.16, sg * 0.98, yL - 0.01, zL0 + 0.07, 0, 0, sg * 0.10);
    const g = extrudeShape([[0, 0], [0.15, 0], [0.15, -0.02], [0.03, -0.13], [0, -0.13]], 0.014); g.rotateY(-PI / 2);
    b.add('paint', g, M4(sg * 0.90, yL - 0.016, zL0));
    for (const dz of [0.04, 0.11]) hlBolt(b, V(sg * 0.98, yL - 0.002, zL0 + dz), V(0, 1, 0), 0.01, 0.008);
  }
  b.tag();

  /* --- lug carrier under the crest: ribbed hanging lugs (trim-vane hinges / plough lugs), tow hooks, small fittings (photo 2396) --- */
  const zH = zC - 0.075;                                     // lugs hang just behind the crest strip front face
  dBox(b, 'paint', 1.90, 0.035, 0.09, 0, 0.775, zH - 0.02);  // carrier flange under the crest strip
  for (const x of [-0.80, -0.36, -0.15, 0.15, 0.36, 0.80]) {
    const c = V(x, 0.705, zH), no = Math.abs(x) < 0.2 ? 1 : Math.abs(x) < 0.5 ? 2 : 3;               // counted from the centre line
    hlTagS(b, x, 'hl_lug' + no, '*前扫雷器挂耳 ' + no, 'heavy');
    dBox(b, 'paint', 0.07, 0.12, 0.03, x, 0.70, zH - 0.045);                                        // back plate
    b.add('paint', new CylinderGeometry(0.024, 0.024, 0.115, 12), M4(c.x, c.y, c.z));
    for (let k = 0; k < 4; k++) b.add('paint', new CylinderGeometry(0.031, 0.031, 0.013, 12), M4(c.x, c.y - 0.042 + k * 0.028, c.z));
    b.add('steel', new CylinderGeometry(0.008, 0.008, 0.135, 6), M4(c.x, c.y, c.z));
  }
  for (const sg of [1, -1]) {                                                                         // nose tow hooks (bigger)
    const x = sg * 0.68, y = 0.70, z = zH;
    hlTagS(b, sg, 'hl_hookF', '*前牵引钩', 'heavy');
    dBox(b, 'paint', 0.11, 0.13, 0.05, x, y + 0.01, z - 0.03);
    dBox(b, 'paint', 0.085, 0.05, 0.08, x, y - 0.03, z + 0.01);
    b.add('paint', new TorusGeometry(0.044, 0.019, 8, 14, PI * 1.35), M4(x, y - 0.06, z + 0.06, 0, PI / 2, PI * 0.95));
    b.add('steel', new CylinderGeometry(0.011, 0.011, 0.12, 8), M4(x, y - 0.03, z + 0.01, 0, 0, PI / 2));
  }
  for (const x of [-0.56, 0.57]) {                                                                   // hex bolts on lugs (photo) / pill cylinders (BP)
    hlTagS(b, x, 'hl_pinF', '*前挂架螺栓', 'heavy');
    b.add('paint', new CylinderGeometry(0.02, 0.02, 0.11, 10), M4(x, 0.70, zH));
    b.add('paint', new CylinderGeometry(0.028, 0.028, 0.03, 6), M4(x, 0.655, zH));
  }
  { const x = 0.0;                                                                                    // central U-fork lug
    b.tag('hl_fork', { cn: '车首叉形挂耳', kind: 'heavy' });
    for (const dx of [-0.024, 0.024]) dBox(b, 'paint', 0.012, 0.11, 0.07, x + dx, 0.70, zH);
    dBox(b, 'paint', 0.07, 0.03, 0.07, x, 0.745, zH);
    b.add('steel', new CylinderGeometry(0.01, 0.01, 0.075, 8), M4(x, 0.685, zH + 0.01, 0, 0, PI / 2));
    b.add('darkSteel', new BoxGeometry(0.03, 0.04, 0.03), M4(x, 0.68, zH + 0.005));
  }
  for (const x of [-0.25, 0.25, -0.98, 0.98]) {                                                       // blocks between the lugs
    const no = Math.abs(x) < 0.5 ? 1 : 2; hlTagS(b, x, 'hl_blk' + no, '*前挂架垫块 ' + no, 'heavy');
    dBox(b, 'paint', 0.07, 0.07, 0.06, x, 0.69, zH - 0.02);
  }
  b.tag();

  /* --- tow beam across the lower nose on brackets, stepped bumper plate with the central V hanging under it --- */
  {
    const yb = 0.60, zb = zC - 0.11;
    b.tag('hl_dozer', { cn: '车首推土铲', kind: 'heavy' });
    dBox(b, 'paint', 1.98, 0.07, 0.08, 0, yb, zb);
    dBox(b, 'paint', 1.98, 0.012, 0.095, 0, yb + 0.037, zb + 0.004);
    for (const x of [-0.92, -0.55, -0.25, 0.25, 0.55, 0.92]) {                                       // support brackets back to the 30 deg nose plate
      const z0 = hlNoseZ(yb), L = zb - z0;
      dBox(b, 'paint', 0.03, 0.10, L, x, yb - 0.005, (zb + z0) / 2);
    }
    b.tag();                                                                                         // bolt row on the nose plate = structure
    for (let i = 0; i < 9; i++) { const x = -0.88 + i * 0.22, y = 0.53; hlBolt(b, V(x, y, hlNoseZ(y)), nN, 0.011, 0.008); }
    b.tag('hl_dozer');
    const half = [[0.0, 0.40], [0.15, 0.50], [0.22, 0.50], [0.22, 0.48], [0.45, 0.48], [0.45, 0.51], [0.82, 0.51], [0.86, 0.45], [1.0, 0.45], [1.0, 0.575]];
    const pts = [...half, [-1.0, 0.575], ...half.slice(1, half.length - 1).reverse().map(([x, y]) => [-x, y])];
    b.add('paint', extrudeShape(pts, 0.02, 0.003), M4(0, 0, zb - 0.02));
    for (const x of [-0.78, -0.45, 0.45, 0.78]) {                                                    // 4 U-brackets under the beam
      for (const dx of [-0.026, 0.026]) dBox(b, 'paint', 0.012, 0.085, 0.05, x + dx, yb - 0.075, zb + 0.02);
      dBox(b, 'paint', 0.064, 0.014, 0.05, x, yb - 0.115, zb + 0.02);
      b.add('steel', new CylinderGeometry(0.008, 0.008, 0.08, 6), M4(x, yb - 0.09, zb + 0.02, 0, 0, PI / 2));
    }
    for (const x of [-0.62, -0.3, 0.3, 0.62]) hlBolt(b, V(x, yb, zb + 0.04), V(0, 0, 1), 0.012, 0.009);
    for (const x of [-0.12, 0.12]) dBox(b, 'paint', 0.03, 0.09, 0.05, x, 0.53, zb - 0.045);         // V-plate stiffeners
    b.add('paint', new TorusGeometry(0.03, 0.009, 6, 12, PI), M4(-0.30, yb - 0.068, zb + 0.02, 0, 0, PI));   // shackle (photo)
    b.tag();
  }

  /* --- headlights with tube guards (vehicle LEFT = flip visor, RIGHT = open lens ring) --- */
  for (const sg of [1, -1]) hlHeadlight(b, sg);

  /* --- marker lamps on posts at the glacis top corners --- */
  for (const sg of [1, -1]) {
    const x = sg * 0.90, z = 1.585, y0 = hlRoofY(z), yc = 1.405;
    hlTagS(b, sg, 'hl_mark', '*前示宽灯', 'lamp');
    dBox(b, 'paint', 0.035, yc - y0, 0.035, x, (y0 + yc) / 2 - 0.02, z - 0.02);
    dBox(b, 'paint', 0.07, 0.008, 0.07, x, y0 + 0.004, z - 0.02);
    const hm = M4(x, yc, z + 0.01, PI / 2, 0, 0);
    b.add('paint', lathe([[0, -0.05], [0.036, -0.05], [0.04, -0.03], [0.04, 0.035], [0.034, 0.045], [0, 0.045]], 14), hm);
    b.add(hlMat('mtHeadGlass', 'glass'), new CylinderGeometry(0.026, 0.026, 0.01, 14), M4(x, yc, z + 0.058, PI / 2, 0, 0));
    b.add('darkSteel', new TorusGeometry(0.03, 0.005, 5, 14), M4(x, yc, z + 0.056));
    hlTube(b, 'rubber', [[x, yc - 0.03, z - 0.04], [x + sg * 0.02, y0 + 0.02, z - 0.06], [x + sg * 0.03, y0 + 0.01, z - 0.25]], 0.006, 5, 8);
  }
  b.tag();
}

/** headlight (SPEC E1): lens centre x +-0.78, y ~1.11, lens plane z ~2.53, barrel housing d 0.19, tube guard, cable conduit */
function hlHeadlight(b, sg) {
  const V = (x, y, z) => new Vector3(x, y, z);
  const lx = sg * 0.79, ly = 1.10, lz = 2.57, gy = (z) => hlGlY(z) + 0.004;
  const hz = lz - 0.075;
  hlTagS(b, sg, 'hl_head', '*前大灯', 'lamp');
  // stand (welded bracket) on the glacis
  dBox(b, 'paint', 0.07, 0.10, 0.12, lx, gy(hz) + 0.01, hz - 0.01);
  dBox(b, 'paint', 0.12, 0.012, 0.16, lx, gy(hz) + 0.004, hz, RD(21.3));
  // barrel-shaped housing, axis +z
  const prof = [[0, -0.075], [0.07, -0.078], [0.09, -0.055], [0.096, -0.01], [0.094, 0.05], [0.088, 0.072], [0.0, 0.072]];
  b.add('paint', lathe(prof, 20), M4(lx, ly, hz, PI / 2, 0, 0));
  b.add('paint', new TorusGeometry(0.088, 0.011, 6, 22), M4(lx, ly, lz - 0.003));                    // bezel
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.add('steel', new CylinderGeometry(0.005, 0.005, 0.01, 6), M4(lx + Math.cos(a) * 0.088, ly + Math.sin(a) * 0.088, lz + 0.004, PI / 2, 0, 0)); }
  const glass = hlMat('mtHeadGlass', 'glass');
  if (sg > 0) {           // LEFT: lens with a hinged half-visor
    b.add(glass, new CylinderGeometry(0.075, 0.075, 0.01, 20), M4(lx, ly, lz - 0.008, PI / 2, 0, 0));
    const vis = new CylinderGeometry(0.093, 0.093, 0.075, 16, 1, true, -PI / 2, PI); vis.rotateX(PI / 2);
    b.add('paint', vis, M4(lx, ly, lz + 0.03, 0, 0, 0));
    dBox(b, 'paint', 0.19, 0.006, 0.075, lx, ly + 0.002, lz + 0.03, 0, 0, 0);
    b.add('steel', new CylinderGeometry(0.008, 0.008, 0.06, 8), M4(lx, ly + 0.095, lz + 0.0, 0, 0, PI / 2));   // hinge
  } else {                // RIGHT: plain round flat lens in the bezel (photo 2612)
    b.add(glass, new CylinderGeometry(0.079, 0.079, 0.01, 24), M4(lx, ly, lz - 0.002, PI / 2, 0, 0));
  }
  // tube guard: two side hoops joined by one bar behind the lamp (nothing crosses the lens), legs welded to the glacis
  const r = 0.008, P = (dx, y, z) => [lx + dx, y, z];
  for (const s of [-1, 1]) {
    const dx = s * 0.135;
    hlTube(b, 'paint', [P(dx, gy(lz - 0.17), lz - 0.17), P(dx, ly + 0.10, lz - 0.13), P(dx, ly + 0.13, lz - 0.05), P(dx, ly + 0.125, lz + 0.07),
      P(dx, ly + 0.03, lz + 0.11), P(dx, gy(lz + 0.13) + 0.01, lz + 0.12)], r, 6, 14);
  }
  hlTube(b, 'paint', [P(-0.135, ly + 0.13, lz - 0.05), P(0.135, ly + 0.13, lz - 0.05)], r, 6, 4);
  // cable conduit from the lamp up the glacis
  const cp = []; for (let i = 0; i <= 6; i++) { const z = hz - 0.08 - i * (hz - 0.08 - 1.66) / 6; cp.push([lx - sg * 0.05, gy(z) + 0.012, z]); }
  cp.unshift([lx - sg * 0.02, ly - 0.06, hz - 0.06]);
  hlTagS(b, sg, 'hl_headC', '*前大灯线管', 'rope');
  hlTube(b, 'rubber', cp, 0.009, 6, 10);
  for (let i = 1; i < 6; i += 2) { const p = cp[i + 1]; dBox(b, 'paint', 0.03, 0.012, 0.02, p[0], p[1] - 0.002, p[2], RD(21.3)); }
  b.tag();
}

/* ---------- roof strip ahead of the turret: driver's hatch, periscopes, lids ---------- */
function hlBuildRoofFront(b) {
  const V = (x, y, z) => new Vector3(x, y, z);
  const hz = 1.39, hy = hlRoofY(hz), tilt = Math.atan2(1.38 - HL.Y_GLT, HL.Z_GLT - HL.Z_RING_F);   // roof strip slopes 4.7 deg down to the glacis
  const R = (x, y, z) => M4(x, y, z, tilt, 0, 0);
  // hatch ring (hexagonal outside, photo cc0_06 shows a hexagonal opening) + domed lid
  const hex = new CylinderGeometry(0.235, 0.245, 0.03, 6); hex.rotateY(PI / 6);
  b.add('paint', hex, R(0, hy + 0.017, hz), { faceKind: 5 });
  b.tag('hl_drvLid', { cn: '驾驶员舱盖', kind: 'heavy' });
  b.add('paint', lathe([[0, 0], [0.205, 0.0], [0.205, 0.008], [0.19, 0.017], [0.12, 0.024], [0, 0.026]], 28), R(0, hy + 0.034, hz), { faceKind: 5 });
  b.tag();                                                                                                    // the dark disc stays: it is the open hatch when the lid is gone
  b.add('darkSteel', new CylinderGeometry(0.222, 0.222, 0.004, 28), R(0, hy + 0.0325, hz));                 // dark gap ring between lid and hatch ring
  b.tag('hl_drvLid');
  b.add('darkSteel', new TorusGeometry(0.207, 0.006, 5, 28), M4(0, hy + 0.036, hz, PI / 2 + tilt, 0, 0));
  // hinge + spring pivot on the LEFT edge (kept low: the gun boot hangs above, hull z 1.17-1.45, y >= 1.43)
  b.add('paint', new CylinderGeometry(0.022, 0.022, 0.16, 12), M4(0.255, hy + 0.03, hz - 0.02, PI / 2 - tilt, 0, 0));
  dBox(b, 'paint', 0.06, 0.03, 0.10, 0.27, hy + 0.015, hz - 0.02);
  b.add('darkSteel', new CylinderGeometry(0.018, 0.018, 0.12, 10), M4(0.30, hy + 0.025, hz - 0.15, PI / 2 - tilt, 0, 0));
  hlHandle(b, 'paint', V(-0.10, hy + 0.054, hz + 0.02), V(0, 0, 1), V(0, 1, 0), 0.10, 0.014, 0.006);
  // 3 periscopes on its front edge (blue-coated windows), centre one under a raised armoured lid with 2 tabs
  const lens = hlMat('mtLens', 'glass');
  for (const [x, zz, ry] of [[-0.16, hz + 0.155, 0.45], [0, hz + 0.20, 0], [0.16, hz + 0.155, -0.45]]) {
    const yy = hlRoofY(zz);
    hlTagS(b, x, 'hl_peri', '驾驶员潜望镜(*)', 'optic');
    dBox(b, 'paint', 0.13, 0.06, 0.07, x, yy + 0.03, zz, 0, ry, 0);
    const fz = zz + Math.cos(ry) * 0.036, fx = x + Math.sin(ry) * 0.036;
    dBox(b, lens, 0.105, 0.035, 0.006, fx, yy + 0.035, fz, -0.15, ry, 0);
  }
  b.tag('hl_periCov', { cn: '驾驶员潜望镜护盖', kind: 'heavy' });
  dBox(b, 'paint', 0.23, 0.04, 0.10, 0, hlRoofY(1.605) + 0.02, 1.605);
  for (const s of [-1, 1]) dBox(b, 'paint', 0.03, 0.03, 0.04, s * 0.08, hlRoofY(1.605) + 0.055, 1.62);
  // roof strip: lifting eyes, weld seam, small cover plates beside the hatch
  for (const s of [-1, 1]) {
    hlTagS(b, s, 'hl_eyeF', '*前吊环', 'heavy');
    b.add('paint', new TorusGeometry(0.03, 0.009, 6, 12), M4(s * 0.62, hlRoofY(1.45) + 0.032, 1.45, 0, PI / 2, 0));
    dBox(b, 'paint', 0.06, 0.02, 0.05, s * 0.62, hlRoofY(1.45) + 0.01, 1.45);
    b.tag();                                                                                                  // the bolted cover plates are part of the roof
    dBox(b, 'paint', 0.30, 0.012, 0.22, s * 0.48, hlRoofY(1.30) + 0.006, 1.30, tilt, 0, 0);
    for (const dx of [-0.13, 0.13]) for (const dz of [-0.09, 0.09]) hlBolt(b, V(s * 0.48 + dx, hlRoofY(1.30 + dz) + 0.012, 1.30 + dz), V(0, 1, 0), 0.009, 0.006);
  }
}

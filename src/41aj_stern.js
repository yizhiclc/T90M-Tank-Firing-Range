'use strict';
/* ============================================================================
   41aj_stern.js : stern fuel barrels (A, B transverse; C helper), hoses, support frame, hanging slat screen,
                   tow cables, rear-plate fittings                                   [OWNER: hull builder]
   (SPEC_HULL C3 / E3; photos 2401, cc0_12, cc0_13, cc0_17, 2397; BP rear + side view)
   ============================================================================ */
// barrels A/B: BP circle r 0.285 (z -3.52, y 1.57).  At y 1.52 / z -3.56 their tops stood 0.13 m above the turret basket's bottom (hull y 1.675)
// and the basket + its net cut through them (user, 2026-12-06).  Photo 2401 shows the drum axis about level with the rear deck, so they now lie
// directly on the frame's two rails, behind the rear plate: the basket and the net hanging under it clear them at every turret yaw (>= 4 cm).
const HL_BAR = { r: 0.285, len: 0.875, y: 1.395, z: -3.66 };   // len 0.875: the left drum's lid end stays clear of the stern stowage tray (x 0.92)

/** corrugated hose along points (radius modulated along the length) */
function hlCorrHose(b, pts, r = 0.017, key = 'rubber') {
  let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  const segs = Math.max(8, Math.round(L / 0.009)), rad = 6;
  const g = tubeAlong(pts, r, segs, rad, false);
  const pos = g.attributes.position, nor = g.attributes.normal;
  for (let i = 0; i <= segs; i++) {
    const k = (i % 2 ? 1 : -1) * r * 0.18;
    for (let j = 0; j <= rad; j++) { const v = i * (rad + 1) + j; pos.setXYZ(v, pos.getX(v) + nor.getX(v) * k, pos.getY(v) + nor.getY(v) * k, pos.getZ(v) + nor.getZ(v) * k); }
  }
  b.add(key, g, null);
}
/** hose clamp ring at point p around direction d */
function hlClamp(b, p, d, r = 0.022) { b.add('steel', new CylinderGeometry(r, r, 0.014, 10, 1, true), hlAlign(p, d)); }

/** ribbed fuel drum: centre c, axis direction ax (unit; the LID end is at +ax), radius r, length len
    opts: {hoseTo: Vector3 (end of the filler hose on the deck), seed, att: [id letter, name] of the two hoses (attachments of their own; the caller tags the drum)} */
function hlFuelBarrel(b, c, ax, r, len, opts = {}) {
  const h = len / 2, bd = len * 0.2;
  const prof = [[0, -h + 0.006], [r * 0.6, -h + 0.006], [r - 0.012, -h + 0.002], [r + 0.012, -h], [r + 0.013, -h + 0.022], [r, -h + 0.03],
    [r, -bd - 0.035], [r + 0.017, -bd - 0.012], [r + 0.017, -bd + 0.012], [r, -bd + 0.035],
    [r, bd - 0.035], [r + 0.017, bd - 0.012], [r + 0.017, bd + 0.012], [r, bd + 0.035],
    [r, h - 0.03], [r + 0.013, h - 0.022], [r + 0.012, h], [r - 0.012, h - 0.002], [r * 0.62, h - 0.004], [r * 0.6, h + 0.004], [r * 0.52, h + 0.004], [r * 0.5, h - 0.004], [0, h - 0.004]];
  const m = hlAlign(c, ax);
  const shell = lathe(prof, 36);
  b.add(hlMat('mtSleeve', 'paint'), shell, m);
  const A = (y, x = 0, z = 0) => new Vector3(x, y, z).applyMatrix4(m);
  const up = new Vector3(0, 1, 0), axN = ax.clone().normalize();
  const side = new Vector3().crossVectors(axN, up).normalize();
  // vertical weld seam along the shell, lid bolts
  b.add('paint', new BoxGeometry(0.008, len - 0.07, 0.006), m.clone().multiply(M4(0, 0, -r - 0.001)));
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.add('paint', new CylinderGeometry(0.008, 0.008, 0.01, 6), m.clone().multiply(M4(Math.cos(a) * r * 0.75, h + 0.002, Math.sin(a) * r * 0.75))); }
  // 2 steel straps with latch buckles - on the REAR-top quarter and the rear side (the turret basket sweeps over the drums' front-top half)
  const rear = new Vector3(0, 0, -1), fwd = new Vector3(0, 0, 1);
  const rTop = up.clone().multiplyScalar(Math.cos(0.9)).addScaledVector(rear, Math.sin(0.9)), tTop = new Vector3().crossVectors(rTop, axN).normalize();
  for (const y of [-len * 0.32, len * 0.32]) {
    b.add('paint', new TorusGeometry(r + 0.008, 0.006, 4, 36), m.clone().multiply(M4(0, y, 0, PI / 2, 0, 0)));
    const pTop = A(y).addScaledVector(rTop, r + 0.01);
    b.add('paint', new BoxGeometry(0.05, 0.03, 0.04), hlBasis(pTop, tTop, rTop, axN));
    b.add('steel', new CylinderGeometry(0.006, 0.006, 0.07, 6), hlBasis(pTop.clone().addScaledVector(rTop, 0.012), rTop, tTop.clone().negate(), axN));
    const pSide = A(y).addScaledVector(rear, r + 0.01);
    b.add('paint', new BoxGeometry(0.035, 0.06, 0.03), hlBasis(pSide, axN.clone().cross(up).normalize(), up, axN));
  }
  // filler cap with elbow fitting on top near the lid end + chain
  const fp = A(h - 0.16).addScaledVector(up, r);
  b.add('paint', new CylinderGeometry(0.04, 0.045, 0.03, 12), hlAlign(fp.clone().addScaledVector(up, 0.012), up));
  b.add('paint', new CylinderGeometry(0.03, 0.03, 0.025, 6), hlAlign(fp.clone().addScaledVector(up, 0.038), up));
  b.add('steel', new CylinderGeometry(0.012, 0.012, 0.012, 6), hlAlign(fp.clone().addScaledVector(up, 0.056), up));
  const ep = A(-h + 0.22).addScaledVector(up, r);                                                   // capped vent elbow on top
  b.add('paint', new CylinderGeometry(0.03, 0.034, 0.03, 10), hlAlign(ep.clone().addScaledVector(up, 0.012), up));
  const e2 = ep.clone().addScaledVector(up, 0.045), e3 = e2.clone().addScaledVector(rear, 0.06);
  hlTube(b, 'paint', [[ep.x, ep.y + 0.02, ep.z], [e2.x, e2.y, e2.z], [e3.x, e3.y, e3.z]], 0.018, 8, 8);
  b.add('steel', new CylinderGeometry(0.021, 0.021, 0.014, 10), hlAlign(e3, rear));
  if (opts.hoseTo) {
    /* outlet on the drum's FRONT at deck height, hoses lying on the deck to the filler stub: they stay under the net that hangs below the turret
       basket at every turret yaw (they used to arc up from the top elbow through the basket and its net) */
    const t = opts.hoseTo, rO = fwd.clone().multiplyScalar(Math.cos(0.26)).addScaledVector(up, Math.sin(0.26));        // outlet 15 deg above the drum's front line
    const o0 = A(-h + 0.22).addScaledVector(rO, r), e = o0.clone().addScaledVector(fwd, 0.03);
    b.add('paint', new CylinderGeometry(0.03, 0.034, 0.035, 10), hlAlign(o0.clone().addScaledVector(fwd, 0.015), fwd));
    const lx = (k) => e.x + (t.x - e.x) * k;                                                        // over the two tow cables on the deck edge, down to the stub
    const pts = [[e.x, e.y, e.z], [lx(0.2), Math.max(e.y - 0.025, 1.44), -3.30], [lx(0.6), Math.max(t.y + 0.085, 1.43), -3.235], [t.x, t.y + 0.075, t.z - 0.02], [t.x, t.y + 0.047, t.z]];   // ends on top of the stub
    const ends = (da, dy) => [pts[0], pts[4]].map(p => [p[0] + axN.x * da, p[1] + dy, p[2] + axN.z * da, 0.04]);                    // fixed at the outlet and at the stub on the deck
    b.tag('hl_hose1' + opts.att[0], { cn: opts.att[1] + '输油软管', kind: 'rope', mount: ends(0, 0) });
    hlCorrHose(b, pts, 0.017);
    hlClamp(b, e, fwd, 0.022);
    b.tag('hl_hose2' + opts.att[0], { cn: opts.att[1] + '回油软管', kind: 'rope', mount: ends(0.045, 0.004) });
    hlCorrHose(b, pts.map(p => [p[0] + axN.x * 0.045, p[1] + 0.004, p[2] + axN.z * 0.045]), 0.013);   // second (return) hose
  }
}

function hlBuildStern(b) {
  const V = (x, y, z) => new Vector3(x, y, z), B = HL_BAR, zR = HL.Z_RP;

  /* --- support frame for barrels A/B: 2 cantilever box-section brackets bolted to the rear plate under the drums' outer ends (short gusset
         under the root), 2 transverse rails on their arms; the drums' straps sit on the rails (the drums hang low now, HL_BAR: the old diagonal
         struts went through them) --- */
  const xBr = 0.84;
  for (const x of [-xBr, xBr]) {
    hlTagS(b, x, 'hl_drBrk', '油桶支架(*)', 'bar');
    dBox(b, 'paint', 0.05, 0.34, 0.02, x, 0.93, zR - 0.01);                                       // bolting plate
    dBox(b, 'paint', 0.05, 0.09, 0.55, x, 1.02, zR - 0.27);                                       // box-section arm (0.975 ... 1.065)
    hlTube(b, 'paint', [[x, 0.86, zR - 0.02], [x, 0.982, zR - 0.20]], 0.012, 6, 6);               // short gusset strut under the arm root
    for (const dy of [-0.11, 0.11]) hlBolt(b, V(x, 0.93 + dy, zR - 0.02), V(0, 0, -1), 0.011, 0.008);
  }
  for (const z of [B.z + 0.17, B.z - 0.17]) {
    b.tag(z > B.z ? 'hl_drRail1' : 'hl_drRail2', { cn: z > B.z ? '油桶托梁(前)' : '油桶托梁(后)', kind: 'bar', mount: [-xBr, xBr].map(x => [x, 1.065, z, 0.07]) });   // lies on the arms of the brackets
    dBox(b, 'paint', 1.96, 0.06, 0.04, 0, 1.095, z);                                                // top 1.125: the drums' straps and rib bands pass 8 mm above it
    for (const x of [-0.82, -0.47, -0.13, 0.13, 0.47, 0.82]) {                                     // saddles under the drums, between their rib bands and straps
      const dz = Math.abs(z - B.z) - 0.02, yb = B.y - Math.sqrt(B.r * B.r - dz * dz) - 0.002;       // up to the drum's lowest point over the saddle's depth
      if (yb - 1.125 > 0.01) dBox(b, 'paint', 0.07, yb - 1.125, 0.04, x, (yb + 1.125) / 2, z);
    }
  }
  /* --- barrels A (right, lid at the right end) and B (left, lid at the left end) --- */
  const dyDeck = hlRoofY(-3.25) + 0.02, skin = (k) => Array.from({ length: 12 }, (_, i) => 'hl_drum' + k + '_' + i);      // the 12 ring plates of a drum (40a)
  b.tag('hl_drumR', { cn: '尾部外挂油桶(右)', kind: 'tube', solids: skin('A'), module: 'fuXA' });            // module: the fuel module of 40e_modules.js that goes with it
  hlFuelBarrel(b, V(-0.47, B.y, B.z), V(-1, 0, 0), B.r, B.len, { hoseTo: V(-0.55, dyDeck, -3.18), att: ['R', '右油桶'] });
  b.tag('hl_drumL', { cn: '尾部外挂油桶(左)', kind: 'tube', solids: skin('B'), module: 'fuXB' });
  hlFuelBarrel(b, V(0.47, B.y, B.z), V(1, 0, 0), B.r, B.len, { hoseTo: V(0.55, dyDeck, -3.18), att: ['L', '左油桶'] });
  // filler pipes on the rear deck where the hoses end + drain hoses hanging down the rear corners (BP rear view)
  for (const sg of [1, -1]) {
    hlTagS(b, sg, 'hl_fstub', '*油桶输油接头', 'heavy');
    b.add('paint', new CylinderGeometry(0.03, 0.03, 0.06, 10), M4(sg * 0.55, dyDeck + 0.01, -3.18));
    if (sg > 0) continue;                                                                           // left rear corner: the stern stowage box sits there behind the plate (41ai), no room for the hose
    hlTagS(b, sg, 'hl_drain', '*后排油软管', 'rope');
    // thick corrugated drain hose looping down the rear corner (photo 2401: clearly thicker than the filler hoses)
    hlCorrHose(b, [[sg * 0.985, 1.36, -3.36], [sg * 1.005, 1.30, -3.395], [sg * 1.01, 1.10, -3.40], [sg * 0.985, 0.98, -3.40], [sg * 0.95, 0.93, -3.40]], 0.022);   // outboard of the drum's lid end and the tow cable
    for (const y of [1.25, 1.05]) hlClamp(b, V(sg * 1.008, y, -3.40), V(0, 1, 0), 0.027);
  }

  /* --- hanging slat screen: ONE full-width panel (x +-1.30) under both drums, 9 horizontal flat bars between 5 vertical stiles,
         hinged at its top to the barrel frame, hanging slightly outwards to y 0.55 (photo 2401) --- */
  {
    // hinged under the bracket arms, below the drums' middle (photo 2401; the drums hang low now, at zR - 0.10 the old struts went through it)
    const yT = 0.95, yB = 0.55, zT = zR - 0.35, zB = zR - 0.40, ang = Math.atan2(zT - zB, yT - yB), W = 2.60;
    const up = V(0, Math.cos(ang), Math.sin(ang)), out = V(0, -Math.sin(ang), Math.cos(ang)), L = (yT - yB) / Math.cos(ang);
    const at = (t) => V(0, yT - t * (yT - yB), zT - t * (zT - zB));
    b.tag('hl_sternSlat', { cn: '尾部格栅装甲', kind: 'bar', mount: [-1.0, -0.33, 0.33, 1.0].map(x => [x, yT + 0.015, zT, 0.05]) });     // hangs on its 4 hinge eyes
    for (const x of [-1.29, -0.645, 0, 0.645, 1.29]) hlBoxB(b, 'paint', 0.04, L, 0.012, at(0.5).setX(x), V(1, 0, 0), up, out);       // stiles
    hlBoxB(b, 'paint', W, 0.03, 0.014, at(0.02), V(1, 0, 0), up, out);                                                                  // top rail
    for (let i = 0; i < 9; i++) {                                                                                                         // flat bars, tilted like louvres
      const p = at(0.08 + i * 0.112).addScaledVector(out, -0.014);
      b.add('paint', new BoxGeometry(W - 0.02, 0.032, 0.006), hlBasis(p, V(1, 0, 0), up, out).multiply(M4(0, 0, 0, -0.35, 0, 0)));
    }
    for (const x of [-1.0, -0.33, 0.33, 1.0]) {                                                                                         // hinge eyes on the frame
      b.add('paint', new CylinderGeometry(0.014, 0.014, 0.07, 8), M4(x, yT + 0.015, zT, 0, 0, PI / 2));
      dBox(b, 'paint', 0.05, 0.05, 0.07, x, yT + 0.035, zT);                                                                             // (centred on the hinge line: clear of the left stern box's rear wall)
    }
    b.add('steel', new CylinderGeometry(0.008, 0.008, 2.6, 6), M4(0, yT + 0.015, zT, 0, 0, PI / 2));
    for (const x of [-1.2, 1.2]) hlTube(b, 'steel', [[x, yT + 0.01, zT], [x, (yT + yB) / 2 + 0.1, zT + 0.05], [x * 0.98, (yT + yB) / 2, zT - 0.03]], 0.004, 4, 6);   // retaining chains
  }

  /* --- rear-plate fittings: round 5-bolt access plate, 4 inclined slotted lugs, 2 tow hooks, rear lamps --- */
  {
    const zP = zR - 0.003, n = V(0, 0, -1);
    b.tag('hl_rearCov', { cn: '车尾圆形检修盖', kind: 'heavy' });
    b.add('paint', new CylinderGeometry(0.18, 0.18, 0.016, 32), M4(0, 0.94, zP - 0.008, PI / 2, 0, 0), { faceKind: 5 });
    for (let i = 0; i < 5; i++) { const a = PI / 2 + i / 5 * TAU; hlBolt(b, V(Math.cos(a) * 0.15, 0.94 + Math.sin(a) * 0.15, zP - 0.016), n, 0.014, 0.012); }
    b.add('paint', new CylinderGeometry(0.035, 0.035, 0.02, 12), M4(0, 0.94, zP - 0.026, PI / 2, 0, 0));
    for (const [x, rz] of [[-0.40, 0.5], [-0.22, -0.5], [0.22, 0.5], [0.40, -0.5]]) {
      const no = Math.abs(x) < 0.3 ? 1 : 2; hlTagS(b, x, 'hl_lugB' + no, '*后斜挂耳 ' + no, 'heavy');
      dBox(b, 'paint', 0.045, 0.15, 0.03, x, 0.90, zP - 0.015, 0, 0, rz);
      dBox(b, 'darkSteel', 0.016, 0.09, 0.006, x, 0.90, zP - 0.031, 0, 0, rz);
    }
    for (const sg of [1, -1]) {                                                                    // rear tow hooks (vertical shackle lugs)
      const x = sg * 0.68;
      hlTagS(b, sg, 'hl_hookB', '*后牵引钩', 'heavy');
      dBox(b, 'paint', 0.13, 0.22, 0.03, x, 0.88, zP - 0.015);
      dBox(b, 'paint', 0.07, 0.16, 0.09, x, 0.86, zP - 0.06);
      b.add('paint', new TorusGeometry(0.05, 0.02, 8, 14, PI * 1.3), M4(x, 0.74, zP - 0.12, PI / 2, 0, PI * 0.85));
      b.add('steel', new CylinderGeometry(0.012, 0.012, 0.12, 8), M4(x, 0.82, zP - 0.08, 0, 0, PI / 2));
      for (const dy of [-0.08, 0.08]) for (const dx of [-0.045, 0.045]) hlBolt(b, V(x + dx, 0.88 + dy, zP - 0.03), n, 0.01, 0.008);
    }
    for (const sg of [1, -1]) {                                                                    // rear lamps on the stowage boxes' rear ends
      const x = sg > 0 ? 1.40 : -1.575, z = sg > 0 ? -3.645 : -3.38;
      const ly = sg > 0 ? 1.32 : 1.245;
      hlTagS(b, sg, 'hl_tail', '*后尾灯', 'lamp', null, [[x, ly, z + 0.06, 0.082]]);                  // its back face
      dBox(b, 'paint', 0.12, 0.08, 0.05, x, ly, z);
      b.add(hlMat('mtHeadGlass', 'glass'), new CylinderGeometry(0.026, 0.026, 0.01, 12), M4(x - 0.025, ly, z - 0.026, PI / 2, 0, 0));
      b.add('glass', new CylinderGeometry(0.026, 0.026, 0.01, 12), M4(x + 0.025, ly, z - 0.026, PI / 2, 0, 0));
    }
  }

  /* --- rear V tooth / tow-beam edge under the lower rear plate (BP rear view: edge y 0.45, tooth to 0.33) --- */
  {
    const pts = [[-1.0, 0.50], [1.0, 0.50], [1.0, 0.45], [0.12, 0.45], [0, 0.34], [-0.12, 0.45], [-1.0, 0.45]];
    b.tag('hl_rearLip', { cn: '车尾下缘护板', kind: 'heavy' });
    b.add('paint', extrudeShape(pts, 0.02, 0.003), M4(0, 0, HL.Z_BELLY_R - 0.03));
    for (const x of [-0.6, 0.6]) hlBolt(b, V(x, 0.475, HL.Z_BELLY_R - 0.042), V(0, 0, -1), 0.01, 0.008);
  }

  /* --- tow cables (steel rope d 0.035) with eyes on the rear tow hooks; one hangs in a loop (photo 2401) --- */
  {
    const key = hlMat('mtCable', 'darkSteel'), r = 0.0175, zc = zR - 0.05;
    const eye = (x, y, z) => { b.add(key, new TorusGeometry(0.06, 0.016, 6, 16), M4(x, y, z, 0, 0, 0)); dBox(b, 'darkSteel', 0.05, 0.08, 0.05, x, y + 0.09, z); };
    b.tag('hl_cable1', { cn: '拖曳钢缆 1', kind: 'rope' });
    eye(-0.68, 0.74, zR - 0.13); eye(0.68, 0.74, zR - 0.13);
    // slung between the two hooks, sagging across the rear plate under the drums (the corners are taken by the drums' ends, the drain hose
    // and the left stern box - the old run up the corners went through them)
    hlTube(b, key, [[-0.68, 0.84, zR - 0.13], [-0.56, 0.765, zR - 0.12], [-0.28, 0.705, zR - 0.11], [0.0, 0.695, zR - 0.11], [0.28, 0.705, zR - 0.11], [0.56, 0.765, zR - 0.12], [0.68, 0.84, zR - 0.13]], r, 7, 26);
    void zc;
    // second cable: along the deck edge, then a loop hanging down the rear plate outboard of the right drum (the drums now sit right behind
    // the plate, the loop used to hang through them) in front of the slat screen
    b.tag('hl_cable2', { cn: '拖曳钢缆 2', kind: 'rope' });
    // (its loop used to hang down through the drums; both rear corners behind the plate are taken by the left stern box and the right mud flap,
    // so it now lies along the deck edge with its eyes on the deck)
    hlTube(b, key, [[0.75, 1.38, zR + 0.10], [0.40, 1.385, zR + 0.11], [-0.20, 1.385, zR + 0.11], [-0.80, 1.385, zR + 0.10]], r, 7, 26);
    for (const x of [-0.80, 0.75]) { b.add(key, new TorusGeometry(0.055, 0.015, 6, 14), M4(x + (x > 0 ? 0.06 : -0.06), 1.39, zR + 0.10, PI / 2, 0, 0)); }   // the left eye stays clear of the stern tray
    b.tag();
  }
}

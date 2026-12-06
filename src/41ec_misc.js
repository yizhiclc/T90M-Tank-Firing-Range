'use strict';
/* ============================================================================
   41ec_misc.js : smoke-grenade banks 902B "Tucha" (C6), meteo mast (C8), whip antenna (C9), second pole (C10), right-rear stowage
   box (C15) - turret frame; and gqBuildMantlet: the gun mantlet's cover plates, muzzle-reference box (B.3) and coaxial PKT port (B.1) -
   GUN frame (they elevate with the gun)   [OWNER: gun + equipment builder, prefix gq]
   ============================================================================ */
const gqSMOKE = {
  // low behind the wing's rear step, caps facing FORWARD (photos 2396 head-on: caps seen end-on just above the outer wing tops; 2610 / 061:
  // tubes ~15 deg up, slightly outward).  Was (1.46, 0.615, -0.12) at 38 deg out / 22 deg up: from the front it stuck out like antlers.
  // 2026-12-06: the seat (tuSeat below) used to push the bank 0.24 m out along the wall normal (its breeches went into the cover panels), so it
  // stood 1.65 m out and 0.70 up, beyond the wing tips' line in the head-on view (2396 overlay: caps at x ~1.2-1.5, just above the tile rows).
  // Now its tubes run almost parallel to the wall (the wall converges 13 deg in plan and leans out below, so 20 deg out / 14 deg up drove the
  // breeches into the panels), it starts further back and the seat only nudges it.
  cap: [1.37, 0.60, -0.26],           // centre of the cap cluster (left bank; right = mirror x)
  az: 14, el: 7,                       // axis: deg outward from +Z, deg up
  len: 0.26, r: 0.0475, rCap: 0.055, pitch: 0.112,
  layout: [[-1, 1], [0, 1], [1, 1], [-0.5, 0], [0.5, 0], [-0.5, -1], [0.5, -1]]   // 7 tubes: 3 + 2 + 2, staggered (photos 2610 / 061; was 3 + 3 + 2)
};

/** frame of one smoke bank: (u across, v up-ish, d along the tube axis), origin = cap cluster centre */
function gqSmokeFrame(s) {
  const S = gqSMOKE, az = RD(S.az), el = RD(S.el);
  const d = new Vector3(s * Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const u = new Vector3().crossVectors(new Vector3(0, 1, 0), d).normalize(), v = new Vector3().crossVectors(d, u);
  const M = new Matrix4().makeBasis(u, v, d); M.setPosition(s * S.cap[0], S.cap[1], S.cap[2]);
  return { M, d, u, v };
}

function gqBuildMisc(b, turret) {
  const GL = gqGlassKey();
  /* ===================== C6 smoke-grenade launcher banks (2 x 8 tubes, black caps) ===================== */
  const S = gqSMOKE;
  const tube = gqLatheZ([[0.035, -S.len], [S.r, -S.len], [S.r, -0.03], [S.r + 0.007, -0.028], [S.r + 0.007, -0.004], [S.r - 0.004, 0.0], [0.03, 0.0]], 18);
  const cap = mergeKey([gqLatheZ([[0.0, -0.012], [S.rCap, -0.012], [S.rCap, 0.018], [S.rCap - 0.004, 0.024], [S.rCap - 0.010, 0.022], [S.rCap - 0.012, 0.026], [0.0, 0.029]], 20),   // cap with a raised rim + dished centre
    new TorusGeometry(S.rCap - 0.003, 0.004, 5, 20).translate(0, 0, 0.02), new BoxGeometry(0.012, 0.012, 0.012).translate(0, 0.0, 0.033)]);
  const breech = gqLatheZ([[0.0, -S.len - 0.05], [0.032, -S.len - 0.05], [0.04, -S.len - 0.03], [0.04, -S.len + 0.01], [0.0, -S.len + 0.01]], 12);
  for (const s of [1, -1]) {
    const { M } = gqSmokeFrame(s);
    const nW = TU.m(TU.N_WALL, -s);                                                               // outward normal of the upper side wall (s = +1: left, +x)
    hlTagS(b, s, 'gq_smoke', '902B 烟幕弹发射器(*)', 'tube', [s > 0 ? 'gq_smoke_l' : 'gq_smoke_r']);
    const mk = b.mark(), L = gqLocal(b, M);
    for (const [c, r] of S.layout) {
      const m = M4(c * S.pitch, r * S.pitch, 0);
      L.add(gqSleeveKey(), tube, m); L.add('gqCap', cap, m); L.add('darkSteel', breech, m);
      L.tube(gqKey('mtCable', 'darkSteel'), [[c * S.pitch, r * S.pitch, 0.03], [c * S.pitch + 0.035, r * S.pitch - 0.035, 0.01], [c * S.pitch + 0.05, r * S.pitch - 0.05, -0.04], [c * S.pitch + 0.052, r * S.pitch - 0.045, -0.09]], 0.0016, 10, 4);   // cap lanyard
    }
    // bracket: rear clamp plate + front clamp band (two plates with the tube holes) + side cheeks
    for (const zz of [-S.len + 0.04]) L.bev('paint', S.pitch * 3 + 0.01, S.pitch * 3, 0.025, 0.006, 0, 0, zz);
    for (const cx of [-1, 1]) L.bev('paint', 0.015, S.pitch * 2.4, 0.10, 0.004, cx * (S.pitch * 1.5 + 0.02), 0, -S.len + 0.10);
    for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) L.bolt([cx * S.pitch * 1.5, cy * S.pitch * 1.45, -S.len + 0.04 + 0.013], [0, 0, 1], 0.7);
    // the bank stands off the side wall: every part of it (the breech ends first) clears the Relikt cover panels - it used to go through the
    // panels into the wall.  Its ballistic plate (40d) moves with it.
    const tS = tuSeat(b, mk, nW, 0.008);
    if (tS > 0) { const v = nW.clone().multiplyScalar(tS); M.premultiply(new Matrix4().makeTranslation(v.x, v.y, v.z)); const sol = TANK.solidById[s > 0 ? 'gq_smoke_l' : 'gq_smoke_r']; if (sol) solidShift(sol, v); }
    // mounting: one flat blade bracket from the bottom of the rear clamp plate through the cover panel into the wall (photos T-90M_19 / 061:
    // the bank stands on a wide plate bracket; two thin posts read as a stray bar); hidden in the panel, it shows when the panel is shot away
    const down = nW.clone().negate();
    { const a = new Vector3(0, -S.pitch * 1.25, -S.len + 0.04).applyMatrix4(M);
      const wall = tuSurfHit(a, down, 0.8, 'turret', q => q.era);
      if (wall) {
        const uW = new Vector3(1, 0, 0).transformDirection(M), dir = a.clone().sub(wall.p).normalize(), upB = new Vector3().crossVectors(dir, uW).normalize();
        tuBar(b, 'paint', wall.p.clone().addScaledVector(nW, -0.005), a, S.pitch * 2.6, 0.014, upB);
      } }
    const ys = (x, z) => { const y = gqShellY(x, z); return y === null ? gqR.roof : y; };
    // firing cable bundle from behind the breeches over the roof edge into a gland on the roof (it used to cut through the wall / roof corner)
    hlTagS(b, s, 'gq_smokeCab', '烟幕弹发射器电缆(*)', 'rope');
    { const c0 = new Vector3(0, -S.pitch * 0.3, -S.len - 0.04).applyMatrix4(M), zc = c0.z - 0.06, xe = TU.roofX(zc), z2 = zc - 0.03, z3 = zc - 0.05, x2 = s * (xe - 0.09), x3 = s * (xe - 0.20);
      b.add('darkSteel', tubeAlong([[c0.x, c0.y, c0.z], [s * (xe + 0.035), gqR.roof + 0.055, zc], [x2, ys(x2, z2) + 0.014, z2], [x3, ys(x3, z3) + 0.013, z3]], 0.012, 24, 6));
      b.add('darkSteel', gqBevBox(0.06, 0.035, 0.07, 0.006), M4(x3 - s * 0.03, ys(x3 - s * 0.03, z3) + 0.0175, z3 - 0.01)); }
  }
  /* ===================== C8 meteorological / wind-sensor mast ===================== */
  {
    const [mx, mz] = gqR.mast, y0 = gqSeat(mx, mz, gqR.roof), L = gqLocal(b, M4(mx, y0, mz));
    b.tag('gq_mast', { cn: '气象传感器桅杆', kind: 'whip' });
    const Y = a => a - gqR.roof;
    L.add('paint', gqLatheZ([[0.0, 0], [0.17, 0], [0.17, 0.016], [0.155, 0.026], [0.0, 0.026]], 36), M4(0, 0, 0, -PI / 2), { faceKind: 5 });   // base plate Ø0.34
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; L.bolt([Math.cos(a) * 0.15, 0.026, Math.sin(a) * 0.15], [0, 1, 0], 0.7); }
    L.cyl('paint', 0.05, 0.06, 0.12, 0, 0.085, 0, 0, 0, 0, 18);                                  // mast foot
    L.cyl('paint', 0.065, 0.065, 0.02, 0, 0.15, 0, 0, 0, 0, 18);
    L.cyl('paint', 0.028, 0.028, Y(1.36) - 0.15, 0, (Y(1.36) + 0.15) / 2, 0, 0, 0, 0, 14);     // mast tube Ø0.056
    // louvred electronics box on the mast (photo 067)
    L.bev('paint', 0.07, 0.20, 0.08, 0.006, -0.06, Y(0.86), 0.0);
    for (let i = 0; i < 7; i++) L.box('darkSteel', 0.072, 0.006, 0.07, -0.06, Y(0.79) + i * 0.024, 0.0);
    L.tube('darkSteel', [[-0.06, Y(0.75), 0.0], [-0.08, Y(0.70), 0.03], [-0.05, Y(0.65), 0.06], [0.0, 0.03, 0.08]], 0.008, 12, 6);
    // red lamp on an arm + spherical sensor on an arm (photos 067, 07, 066)
    L.cylAB('paint', [0, Y(1.00), 0], [-0.10, Y(1.00), 0.02], 0.012, 0.012, 8);
    L.cyl('paint', 0.035, 0.035, 0.05, -0.12, Y(1.00), 0.03, PI / 2, 0, 0, 14);
    L.add('gqRed', new CircleGeometry(0.028, 14), M4(-0.12, Y(1.00), 0.056));
    L.cylAB('paint', [0, Y(0.92), 0], [0.12, Y(0.92), 0.02], 0.012, 0.012, 8);
    L.add('paint', new SphereGeometry(0.065, 16, 12), M4(0.17, Y(0.93), 0.03));
    L.cyl('paint', 0.03, 0.03, 0.03, 0.17, Y(0.865), 0.03, 0, 0, 0, 12);
    // cross-arm with two sensor heads (lenses facing outward) at y ~1.12
    L.box('paint', 0.30, 0.025, 0.04, 0, Y(1.12), 0);
    L.cyl('paint', 0.04, 0.04, 0.05, 0, Y(1.12), 0, 0, 0, 0, 14);
    for (const s of [-1, 1]) {
      L.bev('paint', 0.07, 0.06, 0.09, 0.006, s * 0.17, Y(1.13), 0.0);
      L.add(GL, new CircleGeometry(0.018, 12), M4(s * 0.2055, Y(1.13), 0.0, 0, s * PI / 2, 0));
    }
    // stepped sensor head on top: block, collar, cone, knob with cross (photo 2398)
    L.bev('paint', 0.075, 0.12, 0.075, 0.006, 0, Y(1.42), 0);
    L.cyl('paint', 0.05, 0.05, 0.03, 0, Y(1.495), 0, 0, 0, 0, 16);
    L.cyl('paint', 0.022, 0.045, 0.06, 0, Y(1.54), 0, 0, 0, 0, 16);
    L.cyl('paint', 0.016, 0.016, 0.04, 0, Y(1.59), 0, 0, 0, 0, 10);
    L.box('paint', 0.07, 0.015, 0.015, 0, Y(1.615), 0); L.box('paint', 0.015, 0.015, 0.07, 0, Y(1.615), 0);
  }
  /* ===================== C9 whip antenna (spring base) ===================== */
  {
    const [wx, wz] = gqR.whip, y0 = gqSeat(wx, wz, gqR.roof), L = gqLocal(b, M4(wx, y0, wz));
    b.tag('gq_whip', { cn: '电台鞭状天线', kind: 'whip' });
    L.add('paint', gqLatheZ([[0.0, 0], [0.09, 0], [0.09, 0.018], [0.075, 0.03], [0.0, 0.03]], 24), M4(0, 0, 0, -PI / 2), { faceKind: 5 });
    L.cyl('paint', 0.06, 0.06, 0.12, 0, 0.09, 0, 0, 0, 0, 18);                  // base housing Ø0.12
    L.cyl('paint', 0.068, 0.068, 0.02, 0, 0.12, 0, 0, 0, 0, 18);
    L.cyl('gqCap', 0.032, 0.05, 0.05, 0, 0.175, 0, 0, 0, 0, 16);                 // black insulator cone (photo 2398)
    L.add('gqCap', gqSpringGeo(0.022, 0.006, 0.15, 11), M4(0, 0.20, 0));         // black spring
    L.cyl('gqCap', 0.016, 0.016, 0.03, 0, 0.36, 0, 0, 0, 0, 10);
    L.cyl('darkSteel', 0.012, 0.016, 0.9, 0, 0.82, 0, 0, 0, 0, 8);               // whip, sections tapering
    L.cyl('darkSteel', 0.008, 0.011, 1.2, 0, 1.87, 0, 0, 0, 0, 6);
    L.cyl('darkSteel', 0.004, 0.0075, 1.0, 0, 2.97, 0, 0, 0, 0, 6);
    L.add('steel', new BoxGeometry(0.04, 0.04, 0.04), M4(0.0, 0.42, 0.0, 0, PI / 4, 0));
    L.box('paint', 0.03, 0.06, 0.03, 0.07, 0.06, 0.0);                           // feeder socket
  }
  /* ===================== C10 second antenna (thick grey pole) at the right-rear roof corner ===================== */
  {
    const [px, pz] = gqR.pole, y0 = gqSeat(px, pz, gqR.roof), L = gqLocal(b, M4(px, y0, pz));
    b.tag('gq_pole', { cn: '炮塔右后杆式天线', kind: 'whip' });
    L.add('paint', gqLatheZ([[0.0, 0], [0.08, 0], [0.08, 0.02], [0.065, 0.03], [0.0, 0.03]], 20), M4(0, 0, 0, -PI / 2), { faceKind: 5 });
    L.cyl('paint', 0.045, 0.05, 0.16, 0, 0.11, 0, 0, 0, 0, 16);
    L.cyl('paint', 0.03, 0.045, 0.10, 0, 0.24, 0, 0, 0, 0, 14);
    L.cyl('darkSteel', 0.022, 0.026, 0.30, 0, 0.44, 0, 0, 0, 0, 12);
    L.cyl('steel', 0.018, 0.021, 1.3, 0, 1.24, 0, 0, 0, 0, 10);
    L.cyl('steel', 0.026, 0.026, 0.28, 0, 2.03, 0, 0, 0, 0, 10);                 // thicker upper section (photo 064)
    L.cyl('steel', 0.016, 0.022, 0.08, 0, 2.21, 0, 0, 0, 0, 10);
  }
  /* ===================== C15 right-rear stowage box (sloped front, hinged lid, tilted ~10 deg; overhangs the side wall) ===================== */
  {
    const [bx, bz] = gqR.box, y0 = gqR.boxY, L = gqLocal(b, M4(bx, y0, bz, 0, RD(-10), 0));   // sits ON the basket side-tray rails (top rail y 0.68)
    const W = 0.42, D = 0.86, H = 0.18;
    b.tag('gq_boxR', { cn: '炮塔右后储物箱', kind: 'box', solids: ['gq_box'], mount: [-0.28, 0.28].map(z => [...new Vector3(W / 2 - 0.03, gqR.roof - y0, z).applyMatrix4(L.M).toArray(), 0.06]) });   // its two support angles on the roof
    L.add('paint', gqPrism([[-D / 2, 0.0], [D / 2 - 0.10, 0.0], [D / 2, 0.08], [D / 2, H], [-D / 2, H]], W, 'zy', 0.008), M4(0, 0, 0));
    L.bev('paint', W + 0.02, 0.02, D + 0.01, 0.005, 0, H + 0.008, 0.0);                           // lid
    L.cylAB('paint', [-W / 2 + 0.03, H + 0.005, -D / 2 - 0.006], [W / 2 - 0.03, H + 0.005, -D / 2 - 0.006], 0.012, 0.012, 10);   // hinge pin
    for (const z of [-0.25, 0.0, 0.25]) L.box('paint', W + 0.022, 0.012, 0.03, 0, H + 0.024, z);   // stiffener ribs
    for (const s of [-1, 1]) { L.box('darkSteel', 0.02, 0.06, 0.02, s * (W / 2 + 0.012), H - 0.03, D / 2 - 0.12); L.box('steel', 0.012, 0.02, 0.05, s * (W / 2 + 0.02), H - 0.06, D / 2 - 0.12); }
    for (const z of [-0.3, 0.3]) L.tube('steel', [[W / 2 + 0.002, 0.07, z - 0.06], [W / 2 + 0.03, 0.07, z - 0.05], [W / 2 + 0.03, 0.07, z + 0.05], [W / 2 + 0.002, 0.07, z + 0.06]], 0.007, 10, 6);
    // brackets down to the sloped side wall (outboard half overhangs)
    // two hold-down straps with buckles over the lid + support angles to the roof on the inboard edge
    for (const z of [-0.28, 0.28]) {
      L.box('canvas', W + 0.03, 0.006, 0.045, 0, H + 0.035, z); for (const s of [-1, 1]) L.box('canvas', 0.006, H + 0.03, 0.045, s * (W / 2 + 0.014), H / 2 + 0.01, z);
      L.box('steel', 0.02, 0.035, 0.05, -W / 2 - 0.02, 0.10, z);
      L.box('paint', 0.04, y0 - gqR.roof + 0.01, 0.05, W / 2 - 0.03, -(y0 - gqR.roof) / 2, z);
      L.box('paint', 0.05, 0.012, 0.08, W / 2 - 0.03, -(y0 - gqR.roof) + 0.006, z);
    }
  }
}

/** fittings on the gun mantlet (GUN frame, called from buildGunDetails - they elevate with the gun, 40c TU.MT): bolted top cover plates, the
    muzzle-reference transceiver box on the left half (B.3) and the coaxial PKT port in the right half (B.1) */
function gqBuildMantlet(b) {
  const M = TU.MT, up = new Vector3(0, 1, 0);
  /* bolted top cover plate (12 mm) of each half, flat on its top plate: front lip overhanging the upper facet by 1.5 cm, inner edge reaching over
     the gun-ring cavity up to the barrel slot (photos T-90M_23 / _20), back to the rear blocks' end */
  {
    const tC = 0.012, xIn = 0.125, zB = M.ZB + 0.004;
    for (const S of [1, -1]) {
      const sd = S > 0 ? 'R' : 'L', xo = M.OUT[sd][0][0] + 0.004, zf = (ax) => TU.mtFront(ax, M.HT) + 0.015;
      const zq = TU.mtFront(xo, M.HT) - M.T, xb = Math.min(xo, TU.mtXLim(S, zB));
      const out = [[xIn, zf(xIn)], [xo, zf(xo)], [Math.min(xo, TU.mtXLim(S, zq)), zq], [xb, zB], [xIn, zB]];   // [|x|, z] plan outline (the right one narrows to its back)
      const shp = new THREE.Shape(); out.forEach(([ax, z], i) => (i ? shp.lineTo(-ax * S, z) : shp.moveTo(-ax * S, z))); shp.closePath();
      const g = new THREE.ExtrudeGeometry(shp, { depth: tC, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.003, bevelSegments: 1 });
      g.rotateX(PI / 2); g.translate(0, M.HT + tC + 0.002, 0);                               // shape (x, z) -> plan, extruded down onto the top plate
      tuTagS(b, S, 'tu_shcov', '*炮盾顶盖板', 'sheet');
      b.add('paint', g, null, { faceKind: 5 });
      const yB = M.HT + tC + 0.004;
      tuBoltRow(b, new Vector3(-(xIn + 0.03) * S, yB, zB + 0.035), new Vector3(-(Math.min(xo, xb) - 0.03) * S, yB, zB + 0.035), up, 0.07, 0.0, true);
      if (sd === 'R') {                                                                     // round plug (photo T-90M_20); the left half carries the box
        const hp = new Vector3(-0.235 * S, M.HT + tC + 0.003, (zf(xIn) + zB) / 2 + 0.02);
        b.add('darkSteel', new CylinderGeometry(0.018, 0.018, 0.004, 14), tuOrient(hp, up));
        b.add('paint', new TorusGeometry(0.021, 0.004, 5, 14), tuOrient(hp.clone().addScaledVector(up, 0.001), up).multiply(M4(0, 0, 0, PI / 2)), { faceKind: 5 });
      }
      b.tag();
    }
  }
  /* ===================== B.3 muzzle-reference transceiver box on the LEFT half's top (sits in a cut-out of the cover, flat on it) ===================== */
  {
    // beside the barrel slot, front end at the top edge of the upper facet (review G2, photos T-90M_03 / _10 / _20; 065: it tilts with the raised
    // gun), back to the mantlet's rear end; round plug on its lid, hinge at its front end, square access plate (B.1) on the upper facet below it
    const xb = 0.195, hl = 0.165, zc = TU.mtFront(xb, M.HT) - hl - 0.012, yPlate = M.HT + 0.014, k = hl / 0.20;
    const L = gqLocal(b, M4(xb, yPlate, zc));                                                    // local z forward, y up (top plate normal)
    b.tag('gq_beakBox', { cn: '炮口校正器收发盒', kind: 'optic' });
    L.add('paint', gqPrism([[-hl, -0.03], [hl - 0.03, -0.03], [hl, 0.0], [hl, 0.035], [hl - 0.03, 0.06], [-hl, 0.06]], 0.13, 'zy', 0.005), M4(0, 0, 0));
    for (const z of [-0.17, -0.10, -0.03, 0.04, 0.11, 0.165]) for (const s of [-1, 1]) L.cyl('paint', 0.008, 0.008, 0.075, s * 0.067, 0.02, z * k, PI / 2, 0, 0, 6);   // edge ribs / screw bosses
    for (const [x, z] of [[-0.05, -0.18], [0.05, -0.18], [-0.05, 0.16], [0.05, 0.16], [-0.058, -0.01], [0.058, -0.01]]) L.bolt([x, 0.06, z * k], [0, 1, 0], 0.5);
    L.cyl('paint', 0.026, 0.026, 0.008, 0, 0.064, -0.05 * k, 0, 0, 0, 16);             // round plug with slot
    L.box('darkSteel', 0.032, 0.002, 0.004, 0, 0.069, -0.05 * k);
    L.cylAB('paint', [-0.05, -0.005, hl + 0.005], [0.05, -0.005, hl + 0.005], 0.013, 0.013, 10);  // front hinge
    L.bolt([0.08, 0.005, 0.14 * k], [1, 0, 0], 1.0);
    // access plate + boss lying on the upper facet just below its top edge (the facet leans back MT.UP from vertical)
    const a = Math.atan(M.UP), d = 0.065, y0 = -0.014, z0 = hl + 0.012;
    L.bev('paint', 0.13, 0.11, 0.012, 0.004, 0, y0 - d * Math.cos(a) + 0.006 * Math.sin(a), z0 + d * Math.sin(a) + 0.006 * Math.cos(a), -a, 0, 0);
    L.cyl('paint', 0.015, 0.015, 0.012, 0, y0 - d * Math.cos(a) + 0.014 * Math.sin(a), z0 + d * Math.sin(a) + 0.014 * Math.cos(a), PI / 2 - a, 0, 0, 10);
    b.tag();
  }
  /* ===================== B.1 coaxial PKT port in the wide RIGHT half's lower facet (review G3, photos 066 / 171 / 2396 / T-90M_23) ===================== */
  {
    // the coax MG is laid parallel to the gun: a forward-facing boss (r 0.05) growing out of the facet (swept back 15 deg, leaning back 25 deg):
    // flush at its upper inner edge, ~7 cm proud at its lower outer edge (oval raised rim on the face)
    const xp = -0.31, yp = -0.115, zf = TU.mtFront(Math.abs(xp), yp) + 0.036, L = gqLocal(b, M4(xp, yp, zf));
    b.tag('gq_coax', { cn: '并列机枪护套', kind: 'heavy' });
    L.add('paint', gqLatheZ([[0.035, -0.16], [0.050, -0.16], [0.050, -0.006], [0.046, 0.0], [0.035, 0.0]], 24), null, { faceKind: 5 });     // bezel boss r 0.05
    L.add('paint', gqLatheZ([[0.035, -0.004], [0.041, -0.004], [0.041, 0.022], [0.038, 0.028], [0.035, 0.028]], 22), null);                 // short muzzle tube
    L.add('gqBore', new CylinderGeometry(0.035, 0.035, 0.10, 18, 1, true), M4(0, 0, -0.03, PI / 2));
    L.add('gqBore', new CircleGeometry(0.035, 18), M4(0, 0, -0.06));
    L.cylAB('gunBlue', [0, 0, -0.06], [0, 0, 0.005], 0.012, 0.011, 10);
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.5; L.bolt([Math.cos(a) * 0.0435, Math.sin(a) * 0.0435, 0.006], [0, 0, 1], 0.45); }
    b.tag();
  }
}

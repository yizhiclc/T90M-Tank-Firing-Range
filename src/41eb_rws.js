'use strict';
/* ============================================================================
   41eb_rws.js : remote weapon station UDP T05BV-1 with the 12.7 mm Kord (SPEC C11; review E1)   [OWNER: gun + equipment builder, prefix gq]
   Fixed part: smooth armoured cylindrical base housing Ø0.70 x 0.25 (y 0.60-0.85) with its box extension, at [-0.45, -1.80].
   Rotating part (yaw gqRwsYaw): turntable, outboard drum, large sloped yoke plate (y 0.85-1.30), faceted armoured SHROUD enclosing the Kord
   (only barrel + flash hider show; top ~1.35), continuous top arm from the shroud to the rear sensor box (day / thermal windows, top 1.44),
   ammo box on the inboard side with the feed chute.  Gun axis 1.26.  Photos 11, 067, 2398, 064, 2610.
   Local frame: origin on the roof at the base centre, x > 0 = inboard (vehicle left) for the station that stands on the vehicle's right.
   ============================================================================ */
const gqRWS = { axisY: 1.26, top: 1.44, gunX: 0.15, noseZ: 0.42 };

/** shroud hull points (local, y measured from the roof); shared with the armour plates in 40d */
function gqRwsShroudPts() {
  const Y = a => a - gqR.roof;
  return [
    [0.06, Y(0.90), -0.22], [0.24, Y(0.90), -0.22], [0.06, Y(0.90), 0.08], [0.24, Y(0.90), 0.08],          // narrow bottom (V seen from the rear)
    [-0.01, Y(1.12), -0.36], [0.31, Y(1.12), -0.36], [-0.01, Y(1.12), 0.30], [0.31, Y(1.12), 0.30],       // widest facet line
    [0.02, Y(1.35), -0.36], [0.28, Y(1.35), -0.36], [0.02, Y(1.35), 0.20], [0.28, Y(1.35), 0.20],         // top
    [0.09, Y(1.29), gqRWS.noseZ], [0.21, Y(1.29), gqRWS.noseZ], [0.09, Y(1.22), gqRWS.noseZ], [0.21, Y(1.22), gqRWS.noseZ]   // pointed nose (barrel exit)
  ];
}

function gqBuildRws(b, turret) {
  const [rx, rz] = gqR.rws, y0 = gqSeat(rx, rz, gqR.roof), GL = gqGlassKey();
  const Y = (abs) => abs - gqR.roof;                          // absolute spec height -> local
  const F = gqLocal(b, M4(rx, y0, rz));                       // fixed part
  /* ---- smooth armoured base housing Ø0.70 x 0.25 (cast look), seam band, bolt circle ---- */
  F.add('paint', gqLatheZ([[0.0, 0], [0.355, 0], [0.355, 0.018], [0.347, 0.03], [0.347, 0.232], [0.336, 0.25], [0.0, 0.25]], 56), M4(0, 0, 0, -PI / 2), { faceKind: 5 });
  F.add('darkSteel', new TorusGeometry(0.348, 0.0025, 4, 56), M4(0, 0.12, 0, PI / 2, 0, 0));
  for (let k = 0; k < 20; k++) { const a = k / 20 * TAU + 0.1; F.bolt([Math.cos(a) * 0.343, 0.018, Math.sin(a) * 0.343], [0, 1, 0], 0.8); }
  // box extension on the rear-outboard side (photos 067 / 11) with an access lid
  b.tag('gq_rwsBox', { cn: '遥控武器站电气箱', kind: 'box' });
  F.add('paint', gqHullGeo([[-0.20, 0, -0.10], [-0.20, 0, -0.48], [-0.42, 0, -0.10], [-0.42, 0, -0.42], [-0.20, 0.23, -0.10], [-0.20, 0.23, -0.48], [-0.40, 0.23, -0.10], [-0.40, 0.23, -0.40]]), null);
  F.bev('paint', 0.012, 0.14, 0.22, 0.003, -0.418, 0.12, -0.26, 0, RD(-7), 0);
  for (const z of [-0.33, -0.19]) F.box('steel', 0.01, 0.045, 0.012, -0.43, 0.18, z);
  F.tube('darkSteel', [[-0.30, 0.02, -0.46], [-0.31, 0.05, -0.52], [-0.36, 0.02, -0.55], [-0.42, 0.004, -0.58]], 0.014, 12, 6);
  /* ---- rotating part ---- */
  const R = F.sub(M4(0, 0, 0, 0, RD(gqRwsYaw), 0));
  const fix = (x, y, z, r) => [...new Vector3(x, y, z).applyMatrix4(R.M).toArray(), r];            // mounting point of an attachment, RWS frame -> turret frame
  b.tag('gq_rwsMount', { cn: '遥控武器站枪架', kind: 'optic', solids: ['gq_rws_shl', 'gq_rws_shr', 'gq_rws_shf'], mount: [0, 1, 2, 3, 4, 5].map(k => fix(Math.cos(k * PI / 3) * 0.29, 0.26, Math.sin(k * PI / 3) * 0.29, 0.06)) });   // turntable rim on the fixed base
  R.add('paint', gqLatheZ([[0.0, 0.25], [0.31, 0.25], [0.31, 0.275], [0.295, 0.29], [0.0, 0.29]], 48), M4(0, 0, 0, -PI / 2), { faceKind: 5 });   // turntable
  for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; R.bolt([Math.cos(a) * 0.29, 0.29, Math.sin(a) * 0.29], [0, 1, 0], 0.7); }
  // outboard drum (Ø0.34) with lid, clamps, inspection cover and carry handle; top 1.24 (front drawing)
  const dx = -0.11, dz = -0.04;
  R.cyl('paint', 0.17, 0.17, Y(1.23) - Y(0.89), dx, (Y(1.23) + Y(0.89)) / 2, dz, 0, 0, 0, 36);
  R.add('paint', gqLatheZ([[0.0, Y(1.225)], [0.176, Y(1.225)], [0.176, Y(1.242)], [0.16, Y(1.25)], [0.0, Y(1.25)]], 36), M4(dx, 0, dz, -PI / 2));
  R.cyl('paint', 0.177, 0.177, 0.02, dx, Y(0.97), dz, 0, 0, 0, 36);
  R.tube('steel', [[dx - 0.06, Y(1.25), dz - 0.03], [dx - 0.05, Y(1.29), dz - 0.03], [dx + 0.05, Y(1.29), dz - 0.03], [dx + 0.06, Y(1.25), dz - 0.03]], 0.008, 14, 6);
  for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.4; R.box('paint', 0.03, 0.06, 0.012, dx + Math.cos(a) * 0.172, Y(1.12), dz + Math.sin(a) * 0.172, 0, -a + PI / 2, 0); }
  R.bev('paint', 0.012, 0.16, 0.12, 0.003, dx - 0.172, Y(1.08), dz + 0.02);
  R.tube('steel', [[dx - 0.178, Y(1.14), dz - 0.04], [dx - 0.196, Y(1.14), dz - 0.03], [dx - 0.196, Y(1.14), dz + 0.07], [dx - 0.178, Y(1.14), dz + 0.08]], 0.006, 10, 6);
  // large sloped yoke plate between the drum and the shroud (y 0.85-1.30, photo 2398: the big flat side plate)
  R.add('paint', gqHullGeo([[0.05, Y(0.89), -0.20], [0.05, Y(0.89), 0.12], [0.08, Y(0.89), -0.20], [0.08, Y(0.89), 0.12],
    [0.0, Y(1.30), -0.40], [0.0, Y(1.30), 0.30], [0.03, Y(1.30), -0.40], [0.03, Y(1.30), 0.30]]), null);
  // faceted armoured shroud enclosing the Kord (pointed nose; V-bottom seen from the rear, photos 11 / 064 / 067)
  R.add('paint', gqHullGeo(gqRwsShroudPts()), null);
  for (const s of [-1, 1]) for (const z of [-0.28, -0.08, 0.12]) R.bolt([0.15 + s * 0.158, Y(1.12), z], [s, 0, 0], 0.6);   // cover bolts on the widest facet line
  R.box('darkSteel', 0.004, 0.16, 0.30, 0.312, Y(1.20), -0.05, 0, 0, RD(-7));                                              // cover-plate seam
  // sight / camera window on the shroud front facet beside the barrel exit
  R.bev('paint', 0.07, 0.07, 0.05, 0.006, 0.255, Y(1.235), 0.31);
  R.add(GL, new PlaneGeometry(0.045, 0.045), M4(0.255, Y(1.235), 0.3355));
  // continuous top arm from the shroud to the rear sensor box (photo 2398)
  R.add('paint', gqHullGeo([[0.08, Y(1.35), 0.16], [0.22, Y(1.35), 0.16], [0.08, Y(1.35), -0.62], [0.22, Y(1.35), -0.62],
    [0.10, Y(1.39), 0.10], [0.20, Y(1.39), 0.10], [0.10, Y(1.39), -0.62], [0.20, Y(1.39), -0.62]]), null);
  // sensor wedge (day + thermal cameras) at the rear-top, windows facing forward over the shroud; top 1.44
  b.tag('gq_rwsSight', { cn: '遥控武器站光电头', kind: 'optic', solids: ['gq_rws_sensor'], mount: [fix(0.13, Y(1.25), -0.50, 0.20)] });
  const sw = R.sub(M4(0.13, Y(1.345), -0.53));
  sw.add('paint', gqHullGeo([[-0.17, -0.085, -0.13], [0.17, -0.085, -0.13], [-0.17, -0.085, 0.10], [0.17, -0.085, 0.10],
    [-0.17, 0.095, -0.13], [0.17, 0.095, -0.13], [-0.17, 0.095, 0.06], [0.17, 0.095, 0.06], [-0.17, 0.05, 0.13], [0.17, 0.05, 0.13]]), null);
  sw.box('gqBore', 0.26, 0.07, 0.008, 0.0, 0.0, 0.121, RD(12), 0, 0);
  sw.add(GL, new CircleGeometry(0.026, 18), M4(-0.07, 0.0, 0.1265, RD(12), 0, 0));
  sw.add(GL, new PlaneGeometry(0.06, 0.045), M4(0.06, 0.0, 0.1265, RD(12), 0, 0));
  for (const s of [-1, 1]) sw.bev('paint', 0.012, 0.15, 0.20, 0.003, s * 0.176, 0.0, -0.01);
  sw.add('steel', new TorusGeometry(0.025, 0.006, 6, 12, PI), M4(0, 0.095, -0.06, 0, PI / 2, 0));
  // ammo box on the inboard side of the shroud (photo 11) with lid, latch, handle and the feed chute into the shroud
  const ax = 0.40, az = -0.04;
  b.tag('gq_rwsAmmo', { cn: '遥控武器站弹药箱', kind: 'box', solids: ['gq_rws_ammo'], mount: [fix(0.31, Y(0.98), -0.06, 0.08), fix(0.31, Y(1.215), 0.04, 0.09)] });
  R.bev('paint', 0.16, 0.28, 0.34, 0.012, ax, Y(1.10), az);
  R.bev('paint', 0.17, 0.02, 0.35, 0.006, ax, Y(1.25), az);
  R.box('steel', 0.012, 0.09, 0.012, ax + 0.086, Y(1.10), az + 0.10);
  R.tube('steel', [[ax + 0.082, Y(1.18), az - 0.07], [ax + 0.10, Y(1.18), az - 0.05], [ax + 0.10, Y(1.18), az + 0.03], [ax + 0.082, Y(1.18), az + 0.05]], 0.007, 10, 6);
  R.add('paint', gqHullGeo([[0.30, Y(1.18), -0.02], [0.30, Y(1.18), 0.10], [0.33, Y(1.18), -0.02], [0.33, Y(1.18), 0.10], [0.30, Y(1.25), -0.02], [0.30, Y(1.25), 0.10], [0.33, Y(1.25), -0.02], [0.33, Y(1.25), 0.10]]), null);
  R.box('paint', 0.03, 0.07, 0.10, 0.31, Y(0.98), -0.06);                                                                   // bracket to the turntable
  /* ---- 12.7 mm Kord: only barrel (with jacket rings), front sight and the slotted flash hider protrude from the shroud nose ---- */
  b.tag('gq_rwsGun', { cn: '12.7 mm 机枪枪管', kind: 'heavy', mount: [fix(gqRWS.gunX, Y(gqRWS.axisY), gqRWS.noseZ, 0.05)] });
  const K = R.sub(M4(gqRWS.gunX, Y(gqRWS.axisY), gqRWS.noseZ));
  K.cylAB('gunBlue', [0, 0, -0.02], [0, 0, 0.06], 0.026, 0.024, 14);                  // barrel collar in the nose
  K.cylAB('gunBlue', [0, 0, 0.06], [0, 0, 0.70], 0.0135, 0.0125, 12);
  for (const z of [0.16, 0.36]) K.cylAB('gunBlue', [0, 0, z], [0, 0, z + 0.02], 0.018, 0.018, 12);
  K.box('gunBlue', 0.012, 0.08, 0.012, 0, 0.05, 0.34);                                 // front sight post
  const fh = K.sub(M4(0, 0, 0.76));                                                     // slotted flash hider / muzzle brake
  fh.box('gunBlue', 0.06, 0.012, 0.12, 0, 0.026, 0); fh.box('gunBlue', 0.06, 0.012, 0.12, 0, -0.026, 0);
  for (const z of [-0.055, -0.02, 0.015, 0.05]) fh.box('gunBlue', 0.06, 0.05, 0.012, 0, 0, z);
  b.tag('gq_rwsMount');
  K.box('gqOrange', 0.04, 0.03, 0.04, 0.0, -0.035, 0.03);                              // orange ejection guard under the nose
  // cable loops from the base to the shroud and to the sensor
  R.tube('darkSteel', [[0.05, Y(0.91), -0.24], [0.08, Y(0.97), -0.33], [0.14, Y(1.04), -0.33], [0.17, Y(1.06), -0.30]], 0.011, 14, 6);
  b.tag('gq_rwsSight');
  R.tube('darkSteel', [[0.25, Y(1.32), -0.34], [0.30, Y(1.33), -0.40], [0.29, Y(1.30), -0.47]], 0.009, 12, 6);
  b.tag();
}

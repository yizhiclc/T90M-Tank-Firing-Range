'use strict';
/* ============================================================================
   41ai_deck.js : engine deck, left-rear perforated tray/box + barrel C, right-rear lidded frame   [OWNER: hull builder]
   (SPEC_HULL C3 / E3; photos cc0_14 basket, cc0_15/16 deck lids, cc0_12/13 barrels, 2397, 2401, a20_065; BP top view)
   ============================================================================ */

/** perforated-sheet material (round holes, alpha-tested), created on first use */
function hlPerfMat() {
  if (MAT.hlPerf) return MAT.hlPerf;
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const r = Math.hypot(i + 0.5 - N / 2, j + 0.5 - N / 2) / (N / 2);
    const v = r < 0.62 ? 0 : 255, k = (j * N + i) * 4; d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255;
  }
  const tex = new DataTexture(d, N, N, T.RGBAFormat, T.UnsignedByteType);
  tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.magFilter = T.LinearFilter; tex.minFilter = T.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  const m = new MeshStandardMaterial({ color: new Color().setRGB(0.165, 0.2, 0.13), roughness: 0.78, metalness: 0.05, alphaMap: tex, alphaTest: 0.5, side: DoubleSide });
  MAT.hlPerf = registerXray(m, 0.85);
  return m;
}
/** flat panel (w x h) with metre-scaled UVs (hole pitch 0.022 m) */
function hlPerfPanel(w, h) {
  const g = new PlaneGeometry(w, h); const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 0.022, uv.getY(i) * h / 0.022);
  return g;
}
/** triangular D-ring (lifting / tow eye) lying on a surface, with its welded clip */
function hlDRing(b, p, along, key = 'paint') {
  const ang = Math.atan2(along.x, along.z);
  b.add(key, new TorusGeometry(0.045, 0.009, 6, 3), M4(p.x, p.y + 0.011, p.z, PI / 2, ang, PI / 6));
  b.add('paint', new BoxGeometry(0.05, 0.022, 0.035), M4(p.x, p.y + 0.011, p.z, 0, ang, 0));
}
/** pill-shaped recessed handle: raised rim + dark recess */
function hlPillHandle(b, x, y, z, ry = 0) {
  b.add('paint', hlPill(0.14, 0.06, 0.008), M4(x, y + 0.004, z, 0, ry, 0));
  b.add('darkSteel', hlPill(0.12, 0.04, 0.002), M4(x, y + 0.0085, z, 0, ry, 0));
  b.add('paint', new CylinderGeometry(0.006, 0.006, 0.09, 6), M4(x, y + 0.012, z, 0, ry, PI / 2));
}
/** hinge with 2 knuckles on a deck plate edge (axis along x) */
function hlHinge(b, x, y, z, len = 0.12) {
  b.add('paint', new BoxGeometry(len * 0.8, 0.012, 0.07), M4(x, y + 0.006, z));
  b.add('paint', new CylinderGeometry(0.016, 0.016, len, 10), M4(x, y + 0.016, z, 0, 0, PI / 2));
  b.add('steel', new CylinderGeometry(0.006, 0.006, len + 0.02, 6), M4(x, y + 0.016, z, 0, 0, PI / 2));
}
/** rounded deck lid plate (x0..x1, z0..z1) at surface height function yf, thickness t */
function hlDeckLid(b, x0, x1, z0, z1, r, yf, t = 0.022) {
  const w = x1 - x0, l = z0 - z1, cz = (z0 + z1) / 2, cx = (x0 + x1) / 2, y = yf(cz);
  const tilt = Math.atan2(yf(z1) - yf(z0), l);
  const g = hlRBox(w, l, t, r, 0.004, 3); g.rotateX(-PI / 2);
  b.add('paint', g, M4(cx, y + t / 2, cz, -tilt, 0, 0));
  return y + t;
}

function hlBuildDeck(b, hull) {
  const V = (x, y, z) => new Vector3(x, y, z), yD = (z) => hlRoofY(z);

  /* --- engine-deck access panel just behind the ring (under the bustle) --- */
  {
    const top = hlDeckLid(b, -0.92, 0.92, -0.93, -1.62, 0.05, yD, 0.016);
    for (let i = 0; i < 10; i++) for (const z of [-0.965, -1.585]) hlBolt(b, V(-0.84 + i * 0.187, yD(z) + 0.016, z), V(0, 1, 0), 0.009, 0.006);
    for (const x of [-0.88, 0.88]) for (let k = 0; k < 3; k++) hlBolt(b, V(x, yD(-1.1) + 0.016, -1.1 - k * 0.17), V(0, 1, 0), 0.009, 0.006);
    for (const x of [-0.45, 0.45]) { hlTagS(b, x, 'hl_acGrip', '发动机舱前盖提手(*)', 'bar'); hlHandle(b, 'paint', V(x, top, -1.27), V(1, 0, 0), V(0, 1, 0), 0.13, 0.03, 0.007); }
    b.tag();
  }
  /* --- main cover (x -0.75..0.78, z -1.79..-2.76) with 2 pill handles, central rounded hatch (z -2.76..-3.17) --- */
  {
    const top = hlDeckLid(b, -0.75, 0.78, -1.79, -2.755, 0.07, yD, 0.022);
    for (const x of [-0.30, 0.30]) hlPillHandle(b, x, yD(-2.45) + 0.022, -2.45);
    for (const x of [-0.5, 0.0, 0.5]) { hlTagS(b, x, 'hl_mcHinge', '发动机舱主盖铰链(*)', 'heavy'); hlHinge(b, x + 0.015, yD(-1.80) + 0.01, -1.80, 0.13); }
    b.tag();
    const top2 = hlDeckLid(b, -0.82, 0.80, -2.765, -3.17, 0.08, yD, 0.022);
    for (const x of [-0.42, 0.42]) { hlTagS(b, x, 'hl_rcGrip', '发动机舱后盖提手(*)', 'bar', null, [-0.075, 0.075].map(d => [x + d, yD(-2.86) + 0.022, -2.86, 0.02])); hlHandle(b, 'paint', V(x, yD(-2.86) + 0.022, -2.86), V(1, 0, 0), V(0, 1, 0), 0.15, 0.035, 0.008); }
    for (const x of [-0.45, 0.45]) { hlTagS(b, x, 'hl_rcHinge', '发动机舱后盖铰链(*)', 'heavy'); hlHinge(b, x, yD(-3.16) + 0.012, -3.16, 0.14); }
    for (const [x, z] of [[-0.90, -2.72], [0.88, -2.72], [-0.90, -3.20], [0.88, -3.20]]) { hlTagS(b, x, z > -3 ? 'hl_dring1' : 'hl_dring2', z > -3 ? '发动机舱吊环(*前)' : '发动机舱吊环(*后)', 'heavy'); hlDRing(b, V(x, yD(z), z), V(1, 0, 0)); }
    for (const [x, z] of [[-0.70, -2.90], [0.68, -2.90]]) { hlTagS(b, x, 'hl_rcLock', '发动机舱后盖锁销(*)', 'heavy', null, [[x, yD(z) + 0.002, z, 0.03]]); b.add('paint', new CylinderGeometry(0.022, 0.022, 0.02, 10), M4(x, yD(z) + 0.032, z)); b.add('darkSteel', new CylinderGeometry(0.01, 0.01, 0.022, 6), M4(x, yD(z) + 0.034, z)); }
  }
  /* --- filler caps + plug right of the central hatch (cc0_16) --- */
  let nFill = 0;
  for (const [x, z, big] of [[-0.95, -2.88, 1], [-1.07, -2.98, 1], [-0.95, -3.08, 1], [-1.10, -2.80, 0]]) {
    const y = yD(z);
    nFill++; b.tag('hl_fill' + nFill, { cn: big ? '加注口盖 ' + nFill : '加注口螺塞', kind: 'heavy' });
    if (big) {
      b.add('paint', new CylinderGeometry(0.05, 0.052, 0.02, 16), M4(x, y + 0.01, z), { faceKind: 5 });
      b.add('paint', new CylinderGeometry(0.036, 0.04, 0.035, 8), M4(x, y + 0.037, z));
      b.add('paint', new BoxGeometry(0.06, 0.012, 0.014), M4(x, y + 0.058, z));
    } else { b.add('paint', new CylinderGeometry(0.025, 0.025, 0.03, 6), M4(x, y + 0.015, z)); }
  }
  b.tag();
  /* --- air-intake louvre grille on the rear-left deck --- */
  {
    const x0 = 0.80, x1 = 1.30, z0 = -1.56, z1 = -2.22,   // spec 0.45-0.95 would overlap the main deck cover (x <= 0.78): placed right beside it
    cx = (x0 + x1) / 2, w = x1 - x0;
    b.tag('hl_grille', { cn: '发动机进气格栅', kind: 'bar' });
    dBox(b, 'paint', w + 0.04, 0.03, z0 - z1 + 0.04, cx, yD((z0 + z1) / 2) + 0.012, (z0 + z1) / 2);
    b.tag();                                                                                    // the dark plate stays: it is the opening in the deck when the grille is gone
    dBox(b, 'darkSteel', w - 0.02, 0.012, z0 - z1 - 0.02, cx, yD((z0 + z1) / 2) + 0.025, (z0 + z1) / 2);
    b.tag('hl_grille');
    for (let i = 0; i < 14; i++) { const z = z0 - 0.03 - i * (z0 - z1 - 0.06) / 13; b.add('paint', new BoxGeometry(w - 0.03, 0.006, 0.035), M4(cx, yD(z) + 0.034, z, -0.6, 0, 0)); }
    for (const x of [x0 + 0.01, x1 - 0.01]) for (const z of [z0 + 0.0, z1 - 0.0]) hlBolt(b, V(x, yD(z) + 0.027, z), V(0, 1, 0), 0.009, 0.006);
    b.tag();
  }
  /* --- antenna base (black rubber, spring mount) on the rear-left deck --- */
  {
    const x = 1.40, z = -2.18, y = yD(z);      // low stub only: it sits under the turret bustle (ring plane 1.425)
    b.tag('hl_antB', { cn: '车体天线座', kind: 'rubber' });
    b.add('paint', new CylinderGeometry(0.06, 0.065, 0.025, 16), M4(x, y + 0.012, z), { faceKind: 5 });
    b.add('rubber', lathe([[0, 0], [0.045, 0], [0.045, 0.03], [0.038, 0.04], [0.042, 0.05], [0.03, 0.06], [0, 0.06]], 16), M4(x, y + 0.025, z));
    b.tag();
  }
  /* --- deck lifting eyes / weld bead at the rear edge --- */
  hlTube(b, 'paint', [[-1.48, HL.Y_RP_TOP + 0.002, HL.Z_RP + 0.004], [1.48, HL.Y_RP_TOP + 0.002, HL.Z_RP + 0.004]], 0.008, 5, 6);

  /* --- LEFT rear: stowage box with perforated tray on top (cc0_14, cc0_18, a20_065, BP rear view) --- */
  {
    const x0 = 0.92, x1 = 1.70, z0 = -2.30, z1 = -3.62,   // drawing x 0.94-1.70; spec 0.35 would cover the deck hatches + D-rings
    yb = 1.16, yr = 1.46, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = z0 - z1, W = x1 - x0;
    // solid lower box: outer wall with 3 round bosses, rear wall, front wall
    b.tag('hl_boxRL', { cn: '左后储物箱', kind: 'box' });
    dBox(b, 'paint', 0.012, yr - 0.05 - yb, L, x1 - 0.006, (yb + yr - 0.05) / 2, cz);
    dBox(b, 'paint', W, yr - 0.05 - yb, 0.012, cx, (yb + yr - 0.05) / 2, z1 + 0.006);
    dBox(b, 'paint', W, yr - 0.05 - yb, 0.012, cx, (yb + yr - 0.05) / 2, z0 - 0.006);
    dBox(b, 'paint', W, 0.012, L, cx, yb + 0.006, cz);
    // rear section behind the sprocket hangs lower (BP rear view: box bottom y 0.95)
    dBox(b, 'paint', 0.012, yb - 0.95, 0.66, x1 - 0.006, (yb + 0.95) / 2, z1 + 0.33);
    dBox(b, 'paint', W, yb - 0.95, 0.012, cx, (yb + 0.95) / 2, z1 + 0.006);
    dBox(b, 'paint', W, 0.012, 0.66, cx, 0.956, z1 + 0.33);
    dBox(b, 'paint', W, yb - 0.95, 0.012, cx, (yb + 0.95) / 2, z1 + 0.654);
    for (const z of [-2.62, -2.96, -3.30]) {
      b.add('paint', new CylinderGeometry(0.045, 0.05, 0.03, 16), M4(x1 + 0.015, 1.30, z, 0, 0, PI / 2), { faceKind: 5 });
      b.add('paint', new CylinderGeometry(0.02, 0.02, 0.012, 6), M4(x1 + 0.035, 1.30, z, 0, 0, PI / 2));
    }
    for (const z of [-2.5, -3.45]) dBox(b, 'paint', 0.04, 0.06, 0.08, x1 + 0.01, yb + 0.03, z);              // latch brackets
    // perforated tray: floor 1.25 + walls to the rim 1.40, tube rim and ribs
    b.tag('hl_trayRL', { cn: '左后网孔储物篮', kind: 'bar' });
    const pm = hlPerfMat(), grp = new Group(); grp.name = 'hlPerfTray';
    const add = (g, m) => { const me = new Mesh(g, pm); me.applyMatrix4(m); me.castShadow = true; me.receiveShadow = true; grp.add(me); attMesh('hl_trayRL', me); };
    add(hlPerfPanel(W - 0.04, L - 0.04), M4(cx, 1.30, cz, -PI / 2, 0, 0));
    add(hlPerfPanel(L - 0.04, yr - 1.30), M4(x1 - 0.02, (yr + 1.30) / 2, cz, 0, PI / 2, 0));
    add(hlPerfPanel(L - 0.04, yr - 1.30), M4(x0 + 0.02, (yr + 1.30) / 2, cz, 0, PI / 2, 0));
    add(hlPerfPanel(W - 0.04, yr - 1.30), M4(cx, (yr + 1.30) / 2, z1 + 0.02, 0, 0, 0));
    add(hlPerfPanel(W - 0.04, yr - 1.30), M4(cx, (yr + 1.30) / 2, z0 - 0.02, 0, 0, 0));
    hull.add(grp);
    const R = 0.017, rim0 = [[x0 + 0.02, yr, z0 - 0.06], [x0 + 0.02, yr, z1 + 0.06], [x0 + 0.06, yr, z1 + 0.02], [x1 - 0.06, yr, z1 + 0.02], [x1 - 0.02, yr, z1 + 0.06],
      [x1 - 0.02, yr, z0 - 0.06], [x1 - 0.06, yr, z0 - 0.02], [x0 + 0.06, yr, z0 - 0.02], [x0 + 0.02, yr, z0 - 0.06]];
    // extra points 2 cm from every corner keep the spline tight (it bulged ~6 cm out at the chamfered corners and touched the stern drum)
    const rim = []; for (let i = 0; i < rim0.length - 1; i++) { const a = rim0[i], c = rim0[i + 1], L = Math.hypot(c[0] - a[0], c[2] - a[2]), k = Math.min(0.3, 0.02 / L);
      rim.push(a, a.map((v, j) => v + (c[j] - v) * k), a.map((v, j) => v + (c[j] - v) * (1 - k))); }
    rim.push(rim0[rim0.length - 1]);
    hlTube(b, 'paint', rim, R, 8, 40, false);
    for (const z of [z0 - 0.35, cz, z1 + 0.35]) {
      hlTube(b, 'paint', [[x0 + 0.02, yr, z], [x0 + 0.05, 1.32, z], [x1 - 0.05, 1.32, z], [x1 - 0.02, yr, z]], 0.014, 6, 12);
    }
    hlTube(b, 'paint', [[cx, 1.315, z0 - 0.04], [cx, 1.315, z1 + 0.04]], 0.014, 6, 12);
    b.tag('hl_railRL', { cn: '左后护栏', kind: 'bar', mount: [z0 - 0.05, z1 + 0.05].map(z => [x1 + 0.03, yr - 0.05, z, 0.05]) });
    for (const z of [z0 - 0.05, z1 + 0.05]) {                                                                    // posts for the tube guard rail
      b.add('paint', new CylinderGeometry(0.018, 0.018, 0.22, 8), M4(x1 + 0.03, yr + 0.06, z));
      b.add('paint', new CylinderGeometry(0.026, 0.026, 0.04, 8), M4(x1 + 0.03, yr + 0.17, z));
    }
    hlTube(b, 'paint', [[x1 + 0.03, yr + 0.17, z0 - 0.05], [x1 + 0.03, yr + 0.17, z1 + 0.05]], 0.016, 8, 10);
    // pin + chain at the guard-rail sockets (cc0_14)
    for (const z of [z0 - 0.05, z1 + 0.05]) hlTube(b, 'steel', [[x1 + 0.05, yr + 0.18, z], [x1 + 0.06, yr + 0.10, z - 0.03], [x1 + 0.04, yr + 0.05, z - 0.06]], 0.003, 4, 6);
    b.tag();

    /* barrel C (optional, longitudinal, lid to the rear) on 2 U-brackets across the tray */
    if (hlBarrelC) {
      const bx = 1.13, by = 1.78, bz = -2.86, r = 0.30, len = 1.04;
      b.tag('hl_drumC', { cn: '左后纵置油桶', kind: 'tube' });
      hlFuelBarrel(b, V(bx, by, bz), V(0, 0, -1), r, len, { hoseTo: V(0.85, yD(-2.27) + 0.03, -2.27), seed: 3, att: ['C', '纵置油桶'] });
      for (const z of [bz + 0.33, bz - 0.33]) {
        b.tag(z > bz ? 'hl_drumC1' : 'hl_drumC2', { cn: z > bz ? '纵置油桶托架(前)' : '纵置油桶托架(后)', kind: 'bar' });
        hlTube(b, 'paint', [[bx - 0.30, yr, z], [bx - 0.29, by - 0.12, z], [bx - 0.18, by - 0.25, z], [bx, by - 0.305, z], [bx + 0.18, by - 0.25, z], [bx + 0.29, by - 0.12, z], [bx + 0.30, yr, z]], 0.02, 8, 16);
        dBox(b, 'paint', 0.62, 0.02, 0.06, bx, yr + 0.01, z);
      }
      b.tag();
    }
  }

  /* --- RIGHT rear: lidded stowage frame flush with the deck (3 rectangular lids, pill handles), outer tube rail --- */
  {
    const x0 = -1.13, x1 = -1.68, z0 = -1.50, z1 = -3.12, cx = (x0 + x1) / 2, W = x0 - x1, L = z0 - z1;
    // box body with a bevelled front end (photo 2401)
    b.tag('hl_boxRR', { cn: '右后储物箱', kind: 'box' });
    { const g = extrudeShape([[-z0, 1.16], [-z1, 1.16], [-z1, 1.48], [-(z0 - 0.15), 1.48], [-z0, 1.33]], W, 0.004); g.rotateY(PI / 2); b.add('paint', g, M4(cx, 0, 0)); }
    for (const sx of [x0, x1]) for (let k = 0; k < 4; k++) dBox(b, 'paint', 0.006, 0.16, (L - 0.15) / 4 - 0.08, sx + (sx < -1.4 ? -0.003 : 0.003), 1.32, z0 - 0.15 - (k + 0.5) * (L - 0.15) / 4);
    const seg = (L - 0.15) / 3;
    for (let i = 0; i < 3; i++) {
      const za = z0 - 0.15 - i * seg - 0.01, zb = za - seg + 0.02, zc = (za + zb) / 2;
      const g = hlRBox(W - 0.03, za - zb, 0.02, 0.04, 0.004, 3); g.rotateX(-PI / 2);
      b.add('paint', g, M4(cx, 1.49, zc));
      hlPillHandle(b, cx - 0.03, 1.50, zc, PI / 2);
      for (const dz of [-seg * 0.3, seg * 0.3]) { b.add('paint', new CylinderGeometry(0.014, 0.014, 0.08, 8), M4(x0 - 0.02, 1.50, zc + dz, PI / 2, 0, 0)); }
      b.add('paint', new BoxGeometry(0.02, 0.04, 0.05), M4(x1 - 0.005, 1.46, zc));
    }
    for (const [z] of [[-1.62], [-1.86]]) { const x = -1.42; b.add('paint', new CylinderGeometry(0.045, 0.047, 0.02, 16), M4(x, 1.51, z), { faceKind: 5 }); b.add('paint', new CylinderGeometry(0.032, 0.036, 0.03, 8), M4(x, 1.535, z)); }
    b.tag('hl_railRR', { cn: '右后护栏', kind: 'bar', mount: [z0 - 0.04, (z0 + z1) / 2, z1 + 0.04].map(z => [-1.69, 1.44, z, 0.04]) });
    hlTube(b, 'paint', [[-1.86, 1.53, z0 - 0.04], [-1.86, 1.53, z1 + 0.04]], 0.017, 8, 10);
    for (const z of [z0 - 0.04, (z0 + z1) / 2, z1 + 0.04]) hlTube(b, 'paint', [[-1.86, 1.46, z], [-1.69, 1.44, z]], 0.014, 6, 4);
    b.tag('hl_boxRR');
    hlDRing(b, V(-1.40, 1.48, -3.10), V(1, 0, 0));
    // curved rear mudguard behind the box: drops from 1.33 (z -3.12) to ~1.0 at z -3.62 (photo 2401)
    b.tag('hl_mudRR', { cn: '右后弧形挡泥板', kind: 'sheet' });
    {
      const outer = [], inner = []; for (let k = 0; k <= 12; k++) { const t = k / 12 * PI / 2; outer.push([3.12 + 0.50 * Math.sin(t), 1.0 + 0.33 * Math.cos(t)]); inner.push([3.12 + 0.492 * Math.sin(t), 1.0 + 0.322 * Math.cos(t)]); }
      const shp = [...outer, ...inner.reverse()];
      const g = extrudeShape(shp, 0.66, 0); g.rotateY(PI / 2); b.add('paint', g, M4(-1.45, 0, 0));
      for (const sx of [-1.12, -1.78]) { const e = extrudeShape([[3.12, 1.33], ...outer.slice(1), [3.62, 0.96], [3.30, 0.96], [3.12, 1.16]], 0.008, 0); e.rotateY(PI / 2); b.add('paint', e, M4(sx, 0, 0)); }
      hlTube(b, 'paint', outer.map(([z, y]) => [-1.785, y, -z]), 0.012, 6, 16);
      for (let k = 2; k < 12; k += 3) hlBolt(b, V(-1.45, outer[k][1] + 0.004, -outer[k][0]), V(0, Math.cos(k / 12 * PI / 2), -Math.sin(k / 12 * PI / 2)), 0.01, 0.007);
    }
    b.tag();
  }
}

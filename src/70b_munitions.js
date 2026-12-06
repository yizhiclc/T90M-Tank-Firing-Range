'use strict';
/* ============================================================================
   70b_munitions.js : replay bodies of the missiles, rockets, the bomb and the iron lump (the gun rounds stay in makeShellModel, 70_replay.js)
   ----------------------------------------------------------------------------
   Every model points along +Z (nose forward), real dimensions x sh.sc.  userData: tip (z of the nose = the point that sits on the penetration track,
   poseShell), len, spin (roll rad/s), tumble (rad/s about x, the iron lump), flames [{mesh, base}] (motor flames, flickered by muFrame), halo (glow sprite).
   ============================================================================ */

const _muQ = new Quaternion();

function muModel(sh) {
  const g = new Group(), sc = sh.sc || 1, R = sh.cal / 2000 * sc, L = sh.len * sc;
  const M = (color, rough = 0.55, metal = 0.3, extra = {}) => new MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal, envMapIntensity: 0.9, side: DoubleSide }, extra));
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  /** body of revolution: profile [[r, z], ...] from the tail to the nose (metres, before sc) */
  const lathe = (prof, m, seg = 32) => { const geo = new LatheGeometry(prof.map(([r, z]) => new Vector2(Math.max(r * sc, 1e-4), z * sc)), seg); geo.rotateX(PI / 2); return add(geo, m); };
  /** n fins: radial span (beyond the body radius rb), chord, thickness, centre z, swept by `sweep` (m of the tip chord shifted back) */
  const fins = (n, rb, span, chord, thick, z, m, phase = 0, sweep = 0, tipChord = chord) => {
    const s = new T.Shape(); s.moveTo(0, -chord / 2); s.lineTo(span, -chord / 2 - sweep); s.lineTo(span, -chord / 2 - sweep + tipChord); s.lineTo(0, chord / 2); s.closePath();
    for (let i = 0; i < n; i++) {
      const geo = new T.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }); geo.translate(0, 0, -thick / 2);
      geo.rotateX(PI / 2);                                            // shape x -> radial (+x), shape y -> +z (along the body), thickness -> y
      const a = phase + i / n * TAU, o = add(geo, m, 0, 0, z); o.rotation.set(0, 0, a); o.position.set(Math.cos(a) * rb, Math.sin(a) * rb, z);
    }
  };
  const ring = (r, w, z, m) => { const geo = new CylinderGeometry(r, r, w, 32); geo.rotateX(PI / 2); return add(geo, m, 0, 0, z); };
  const flames = [];
  const flame = (x, y, z, r, len, dir) => {                           // motor flame: two nested additive cones pointing backwards along dir, + glow
    const mk = (rr, ll, col) => {
      const geo = new ConeGeometry(rr, ll, 16, 1, true); geo.translate(0, ll / 2, 0);        // wide base at the nozzle (y 0), apex ll out along +y
      const m = new Mesh(geo, new MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false }));
      m.position.set(x, y, z); m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir); g.add(m); return m;      // +y = the exhaust direction
    };
    const outer = mk(r, len, new Color(2.6, 1.0, 0.25)), core = mk(r * 0.55, len * 0.55, new Color(3.2, 2.6, 1.6));
    flames.push({ mesh: outer, len }, { mesh: core, len: len * 0.55 });
  };
  const back = new Vector3(0, 0, -1);

  switch (sh.model) {
    case 'kornet': {                                                  // 9M133: Ø152, 1.2 m - precursor probe, warhead, motor with two inclined side nozzles, 4 rear wings, laser-receiver tail
      const olive = M(0x4c5634, 0.62, 0.15), dark = M(0x2c2f2a, 0.5, 0.4), steel = M(0x8a8d90, 0.35, 0.9);
      lathe([[0, -0.60], [0.060, -0.60], [0.072, -0.58], [0.076, -0.54], [0.076, 0.30], [0.066, 0.36], [0.048, 0.40], [0.024, 0.42], [0.022, 0.55], [0.013, 0.60], [0, 0.615]], olive);
      ring(0.0775 * sc, 0.03 * sc, 0.30 * sc, dark); ring(0.0775 * sc, 0.02 * sc, -0.05 * sc, dark);
      for (const s of [-1, 1]) {                                      // side nozzles, inclined 30 deg backwards
        const geo = new CylinderGeometry(0.022 * sc, 0.03 * sc, 0.09 * sc, 14); const o = add(geo, steel, s * 0.085 * sc, 0, -0.02 * sc); o.rotation.set(0, 0, s * PI / 2); o.rotateX(-0.5 * s);
        flame(s * 0.12 * sc, 0, -0.06 * sc, 0.028 * sc, 0.55 * sc, new Vector3(s * 0.45, 0, -0.9).normalize());
      }
      fins(4, 0.074 * sc, 0.16 * sc, 0.18 * sc, 0.006 * sc, -0.47 * sc, olive, PI / 4, 0.02 * sc, 0.14 * sc);
      add(new SphereGeometry(0.03 * sc, 12, 8), M(0x101418, 0.15, 0.2), 0, 0, -0.60 * sc);   // laser receiver window
      break;
    }
    case 'javelin': {                                                 // FGM-148: Ø127, 1.08 m - IR dome, 4 mid-body wings, 4 tail control fins
      const olive = M(0x5a5f3c, 0.6, 0.15), dark = M(0x2a2c28, 0.5, 0.4);
      lathe([[0, -0.54], [0.05, -0.54], [0.0635, -0.52], [0.0635, 0.43], [0.06, 0.47], [0.05, 0.50], [0, 0.51]], olive);
      add(new SphereGeometry(0.052 * sc, 18, 12, 0, TAU, 0, PI / 2), M(0x0b0f14, 0.08, 0.3, { emissive: 0x05101a }), 0, 0, 0.465 * sc, PI / 2, 0, 0);   // seeker dome
      ring(0.065 * sc, 0.025 * sc, 0.38 * sc, dark);
      fins(4, 0.062 * sc, 0.085 * sc, 0.22 * sc, 0.004 * sc, 0.04 * sc, olive, PI / 4, 0.05 * sc, 0.12 * sc);
      fins(4, 0.062 * sc, 0.075 * sc, 0.10 * sc, 0.004 * sc, -0.48 * sc, olive, PI / 4, 0.02 * sc, 0.07 * sc);
      flame(0, 0, -0.55 * sc, 0.035 * sc, 0.45 * sc, back);
      break;
    }
    case 'rpg': {                                                     // PG-7VR: 64 mm precursor on a probe, 105 mm main warhead, thin motor tube, folding tail fins
      const olive = M(0x4a5236, 0.6, 0.15), black = M(0x1e1f1e, 0.55, 0.4), steel = M(0x7c7f82, 0.4, 0.85);
      lathe([[0, -0.20], [0.022, -0.20], [0.022, 0.05], [0.040, 0.09], [0.0525, 0.16], [0.0525, 0.27], [0.044, 0.33], [0.024, 0.36], [0.016, 0.40], [0.016, 0.44], [0.030, 0.47], [0.032, 0.53], [0.022, 0.58], [0, 0.60]], olive);
      lathe([[0, -0.52], [0.012, -0.52], [0.02, -0.50], [0.020, -0.20], [0.0, -0.20]], black, 20);       // sustainer motor tube
      fins(4, 0.02 * sc, 0.05 * sc, 0.09 * sc, 0.003 * sc, -0.46 * sc, steel, 0, 0.01 * sc, 0.07 * sc);
      flame(0, 0, -0.52 * sc, 0.02 * sc, 0.35 * sc, back);
      break;
    }
    case 'grad': {                                                    // 9M22U: Ø122, 2.87 m - ogive nose, long motor body, 4 curved wrap-around tail fins (motor burnt out)
      const grey = M(0x5b6248, 0.6, 0.2), black = M(0x1c1d1b, 0.55, 0.35), steel = M(0x6f7275, 0.45, 0.8);
      lathe([[0, -1.435], [0.045, -1.435], [0.061, -1.40], [0.061, 0.98], [0.054, 1.12], [0.040, 1.26], [0.020, 1.38], [0, 1.435]], grey, 28);
      ring(0.0615, 0.08, 0.86, black); ring(0.0615, 0.05, -1.30, black);
      lathe([[0, -1.47], [0.03, -1.47], [0.038, -1.435], [0, -1.435]], steel, 18);                    // nozzle
      fins(4, 0.061, 0.075, 0.20, 0.004, -1.32, steel, PI / 4, 0.0, 0.18);
      break;
    }
    case 'bomb': {                                                    // FAB-250 M-62: Ø325, 1.59 m - blunt ogive nose, cylindrical body, tapering tail, 4 fins in a ring, suspension lugs (FAB-1000: the same shape x sc 1.94 -> Ø630, 3.1 m)
      const olive = M(0x555b48, 0.62, 0.25), red = M(0x8a2a1c, 0.6, 0.2), steel = M(0x6c6f70, 0.45, 0.75), s = sc;
      lathe([[0, -0.80], [0.075, -0.80], [0.10, -0.62], [0.150, -0.30], [0.1625, -0.10], [0.1625, 0.40], [0.150, 0.55], [0.115, 0.68], [0.065, 0.76], [0.035, 0.79], [0, 0.795]], olive, 36);
      ring(0.164 * s, 0.05 * s, 0.50 * s, red);                                                       // filling band
      if (sh.fill > 300) ring(0.164 * s, 0.03 * s, 0.36 * s, red);                                   // (the big one: two bands)
      add(new CylinderGeometry(0.025 * s, 0.025 * s, 0.03 * s, 12), steel, 0, 0, 0.80 * s, PI / 2, 0, 0);       // nose fuze
      fins(4, 0.085 * s, 0.13 * s, 0.36 * s, 0.006 * s, -0.62 * s, olive, PI / 4, 0.0, 0.36 * s);
      { const geo = new CylinderGeometry(0.215 * s, 0.215 * s, 0.20 * s, 36, 1, true); geo.rotateX(PI / 2); const o = add(geo, olive, 0, 0, -0.66 * s); o.material = M(0x555b48, 0.62, 0.25, { side: DoubleSide }); }   // stabiliser ring
      for (const z of [-0.05, 0.30]) add(new TorusGeometry(0.02 * s, 0.006 * s, 6, 12, PI), steel, 0, 0.165 * s, z * s, 0, PI / 2, 0);   // suspension lugs
      break;
    }
    case 'iron': {                                                    // a rough cast-iron block, ~0.62 x 0.46 x 0.48 m (300 kg): chamfered, lumpy, rusty
      const geo = new BoxGeometry(0.46, 0.48, 0.62, 6, 6, 8), P = geo.attributes.position, rng = new RNG(31337), v = new Vector3();
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i);
        const k = Math.pow(Math.pow(Math.abs(v.x) / 0.23, 6) + Math.pow(Math.abs(v.y) / 0.24, 6) + Math.pow(Math.abs(v.z) / 0.31, 6), 1 / 6);   // box surface -> rounded superellipsoid
        const n = 1 + 0.035 * Math.sin(v.x * 23 + v.y * 17) * Math.cos(v.z * 19 - v.x * 7) + (rng.next() - 0.5) * 0.02;                        // lumpy casting
        P.setXYZ(i, v.x * n / k, v.y * n / k, v.z * n / k);
      }
      geo.computeVertexNormals();
      add(geo, M(0x4d4038, 0.88, 0.55, { emissive: 0x050302 }));
      for (let i = 0; i < 6; i++) add(new SphereGeometry(rng.range(0.03, 0.07), 7, 5), M(0x6a4a34, 0.95, 0.3), rng.range(-0.2, 0.2), rng.range(-0.22, 0.22) * (i % 2 ? 1 : -1), rng.range(-0.28, 0.28));   // rust scabs
      break;
    }
    case 'fpv': {                                                     // a 7-inch FPV racer with an RPG-7 PG-7VL warhead strapped under it, nose first; the frame pitched forward like a fast quad
      const olive = M(0x4c5234, 0.6, 0.15), carbon = M(0x1b1c1e, 0.5, 0.3), motor = M(0xb8402a, 0.35, 0.8), batt = M(0x2b2f36, 0.6, 0.1), wrap = M(0xd8b020, 0.5, 0.1), glassM = M(0x0c1016, 0.1, 0.4);
      lathe([[0, -0.06], [0.0465, -0.06], [0.0465, 0.02], [0.044, 0.08], [0.036, 0.16], [0.023, 0.24], [0.012, 0.30], [0.008, 0.33], [0, 0.335]], olive, 28);
      add(new CylinderGeometry(0.006, 0.006, 0.02, 10), carbon, 0, 0, 0.343, PI / 2, 0, 0);                                   // piezo fuze tip
      const fg = new Group(); fg.position.set(0, 0.07, -0.13); fg.rotation.x = 0.95; g.add(fg);                              // frame: plane = local XZ, thrust = local +Y (tilted forward)
      const put = (geo, m, x, y, z, ry = 0) => { const o = new Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; fg.add(o); return o; };
      put(new BoxGeometry(0.07, 0.012, 0.1), carbon, 0, 0, 0); put(new BoxGeometry(0.036, 0.032, 0.095), batt, 0, 0.022, -0.005); put(new BoxGeometry(0.037, 0.008, 0.06), wrap, 0, 0.039, -0.005);
      put(new BoxGeometry(0.022, 0.022, 0.02), batt, 0, 0.008, 0.06); put(new CylinderGeometry(0.007, 0.007, 0.012, 10), glassM, 0, 0.008, 0.072).rotation.x = PI / 2;   // FPV camera
      const props = [];
      for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const ax = sx * 0.107, az = sz * 0.107;
        put(new BoxGeometry(0.018, 0.007, 0.16), carbon, ax / 2, 0, az / 2, Math.atan2(sx, sz));                                  // arm
        put(new CylinderGeometry(0.014, 0.014, 0.017, 14), motor, ax, 0.012, az);
        const pr = put(new BoxGeometry(0.17, 0.002, 0.016), M(0x2a2c30, 0.45, 0.2), ax, 0.024, az); pr.userData.rate = sx * sz > 0 ? 70 : -70; props.push(pr);
        const disc = put(new CylinderGeometry(0.085, 0.085, 0.001, 24), new MeshBasicMaterial({ color: 0x9aa0a6, transparent: true, opacity: 0.12, depthWrite: false }), ax, 0.024, az);    // the blur of the spinning blades
        disc.userData.noBB = true;
      }
      g.userData.props = props;
      break;
    }
    case 'rkg3': {                                                    // RKG-3M anti-tank hand grenade: the charge head, the handle, the stabilising drogue behind it
      const green = M(0x4a5233, 0.6, 0.25), handle = M(0x5a5f44, 0.7, 0.1), cloth = M(0xb7aa82, 0.9, 0.0);
      lathe([[0, 0.05], [0.034, 0.05], [0.036, 0.07], [0.036, 0.2], [0.03, 0.235], [0.012, 0.252], [0, 0.255]], green, 24);
      lathe([[0, -0.12], [0.018, -0.12], [0.018, 0.05], [0, 0.05]], handle, 16);
      const dg = new ConeGeometry(0.075 * sc, 0.12 * sc, 16, 1, true); dg.rotateX(-PI / 2); add(dg, cloth, 0, 0, -0.21 * sc);           // drogue (opens backwards)
      for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + PI / 4, l = new CylinderGeometry(0.0012 * sc, 0.0012 * sc, 0.1 * sc, 4); l.rotateX(PI / 2); const o = add(l, cloth, Math.cos(a) * 0.04 * sc, Math.sin(a) * 0.04 * sc, -0.16 * sc); o.lookAt(0, 0, -0.1 * sc); }
      break;
    }
    case 'lancet': {                                                  // ZALA Lancet-3: slim body, two sets of X wings, a pusher propeller, the optical seeker in the nose
      const grey = M(0xb8bfc5, 0.55, 0.2), dark = M(0x2a2d31, 0.5, 0.3), glassM = M(0x0a0e14, 0.08, 0.3, { emissive: 0x05080c });
      lathe([[0, -0.82], [0.03, -0.81], [0.055, -0.7], [0.07, -0.5], [0.075, -0.2], [0.075, 0.55], [0.068, 0.68], [0.05, 0.78], [0.028, 0.815], [0, 0.825]], grey, 28);
      add(new SphereGeometry(0.03, 14, 10, 0, TAU, 0, PI / 2), glassM, 0, 0, 0.8, PI / 2, 0, 0);
      fins(4, 0.07, 0.36, 0.13, 0.006, 0.22, grey, PI / 4, 0.03, 0.09);
      fins(4, 0.066, 0.4, 0.14, 0.006, -0.55, grey, PI / 4, 0.04, 0.1);
      add(new CylinderGeometry(0.018, 0.024, 0.05, 12), dark, 0, 0, -0.84, PI / 2, 0, 0);
      const pr = add(new BoxGeometry(0.36, 0.03, 0.008), dark, 0, 0, -0.87); pr.userData.rate = 60; pr.userData.axis = 'z'; g.userData.props = [pr];
      break;
    }
    case 'efp': {                                                     // the SMArt 155 penetrator: a tantalum slug forged by the charge, flared tail with folded petals, still hot from forming
      const ta = M(0x8a5e40, 0.32, 0.9, { emissive: 0x3a0e02 });
      lathe([[0, -0.06], [0.03, -0.056], [0.034, -0.042], [0.027, -0.02], [0.025, 0.02], [0.022, 0.048], [0.013, 0.063], [0, 0.068]], ta, 24);
      fins(6, 0.026, 0.012, 0.03, 0.004, -0.045, ta, 0, 0.004, 0.02);
      break;
    }
    case 'krasnopol': {                                               // 3OF39 Krasnopol: 152 mm guided shell, laser seeker window in the nose, 4 canards forward, 4 tail fins (deployed)
      const olive = M(0x56603f, 0.6, 0.25), steel = M(0x707478, 0.45, 0.8), red = M(0x8a2a1c, 0.6, 0.2), glassM = M(0x0a0f14, 0.08, 0.3, { emissive: 0x060a10 });
      lathe([[0, -0.65], [0.06, -0.65], [0.074, -0.62], [0.076, -0.5], [0.076, 0.35], [0.07, 0.45], [0.055, 0.55], [0.035, 0.62], [0.02, 0.645], [0, 0.65]], olive, 32);
      add(new SphereGeometry(0.022, 14, 10, 0, TAU, 0, PI / 2), glassM, 0, 0, 0.635, PI / 2, 0, 0);
      ring(0.0765, 0.04, 0.1, red); ring(0.0765, 0.03, -0.45, steel);
      fins(4, 0.068, 0.06, 0.075, 0.004, 0.42, steel, PI / 4, 0.012, 0.05);
      fins(4, 0.076, 0.13, 0.16, 0.005, -0.52, olive, PI / 4, 0.03, 0.1);
      break;
    }
    case 'mine': {                                                    // TM-62M: a squat steel case (Ø320, 128 mm with the fuze), lying flat - its axis is the model's +Z (up)
      const olive = M(0x55613f, 0.62, 0.35), dark = M(0x2f3426, 0.6, 0.3), band = M(0xb9b48c, 0.7, 0.1);
      lathe([[0, 0], [0.155, 0], [0.16, 0.01], [0.16, 0.085], [0.15, 0.1], [0.06, 0.104], [0, 0.104]], olive, 40);
      lathe([[0, 0.1], [0.046, 0.1], [0.046, 0.12], [0.04, 0.128], [0, 0.128]], dark, 24);
      ring(0.161, 0.012, 0.06, band);
      break;
    }
    case 'molotov': {                                                 // a glass bottle of petrol and oil, a burning rag in its neck; the neck trails (the rag's flame streams behind it)
      const glassM = M(0x6f8a3a, 0.08, 0.0, { transparent: true, opacity: 0.42, depthWrite: false }), fuel = M(0xb07a26, 0.3, 0.0, { transparent: true, opacity: 0.7 }), rag = M(0xc9bc9c, 0.95, 0.0);
      lathe([[0, 0.14], [0.036, 0.14], [0.038, 0.13], [0.038, -0.03], [0.03, -0.07], [0.014, -0.1], [0.013, -0.14], [0.015, -0.145], [0, -0.145]], glassM, 24);
      lathe([[0, 0.135], [0.033, 0.135], [0.033, 0.0], [0, 0.0]], fuel, 20);
      const rg0 = new T.IcosahedronGeometry(0.022, 1); rg0.scale(1, 1, 1.4); add(rg0, rag, 0, 0, -0.16);
      flame(0, 0, -0.17, 0.02, 0.16, back);
      break;
    }
    case 'ball': {                                                    // a 12-pounder round shot: cast iron, Ø117 mm, mould seam
      const geo = new SphereGeometry(0.0585, 28, 18), P = geo.attributes.position, v = new Vector3(), rng = new RNG(12);
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const n = 1 + 0.012 * Math.sin(v.x * 140 + v.y * 90) * Math.cos(v.z * 120) + (rng.next() - 0.5) * 0.008 - 0.01 * Math.exp(-Math.pow(v.y / 0.004, 2)); P.setXYZ(i, v.x * n, v.y * n, v.z * n); }
      geo.computeVertexNormals(); add(geo, M(0x3c3834, 0.72, 0.6, { emissive: 0x050302 }));
      break;
    }
    case 'stone': {                                                   // a 90 kg granite ball, roughly worked: lumpy, speckled
      const geo = new T.IcosahedronGeometry(0.2, 3), P = geo.attributes.position, v = new Vector3(), rng = new RNG(77), cols = [], c = new Color();
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i); const k = 1 + 0.05 * Math.sin(v.x * 21 + v.y * 13) * Math.cos(v.z * 17 - v.x * 9) + 0.035 * Math.sin(v.y * 37 + v.z * 29) + (rng.next() - 0.5) * 0.025;
        P.setXYZ(i, v.x * k, v.y * k * 0.94, v.z * k);
        const r = rng.next(), base = r < 0.12 ? [0.18, 0.17, 0.17] : r < 0.25 ? [0.62, 0.5, 0.46] : [0.5 + 0.08 * rng.next(), 0.48 + 0.06 * rng.next(), 0.45 + 0.06 * rng.next()];   // black mica, pink feldspar, grey
        c.setRGB(base[0], base[1], base[2], T.SRGBColorSpace); cols.push(c.r, c.g, c.b);
      }
      geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3)); geo.computeVertexNormals(); add(geo, M(0xffffff, 0.92, 0.0, { vertexColors: true }));
      break;
    }
    case 'pig': {                                                     // a 300 kg pig, 1.85 m snout to rump, nose first: pink skin (darker back, paler belly, mottled), jowls, the flat snout disc with
      // nostrils, ears and legs swept back by the airflow (2.4 MPa of ram pressure at Mach 6), a curly tail - and the glowing shock cap round its snout (~2000 K)
      const RG = [                                                    // rings: z, half width, half height, centre height
        [-0.90, 0.02, 0.02, 0.03], [-0.87, 0.11, 0.12, 0.03], [-0.80, 0.18, 0.21, 0.025], [-0.68, 0.225, 0.26, 0.02], [-0.48, 0.25, 0.285, 0.005], [-0.22, 0.255, 0.29, -0.005],
        [0.04, 0.25, 0.285, -0.005], [0.24, 0.245, 0.28, 0.0], [0.38, 0.215, 0.245, -0.012], [0.48, 0.185, 0.21, -0.026], [0.56, 0.16, 0.18, -0.04], [0.64, 0.135, 0.148, -0.055],
        [0.72, 0.108, 0.114, -0.07], [0.775, 0.086, 0.088, -0.082], [0.80, 0.074, 0.07, -0.09], [0.86, 0.073, 0.069, -0.095], [0.90, 0.075, 0.071, -0.097], [0.915, 0.075, 0.071, -0.097]];     // (the snout: a short cylinder)
      const NA = 40, pos = [], col = [], idx = [], c = new Color(), rng = new RNG(4242), skin = (k, d = 0) => c.setRGB((0.88 - 0.25 * d) * k, (0.66 - 0.22 * d) * k, (0.60 - 0.22 * d) * k, T.SRGBColorSpace);     // pale pink, d: dirt
      for (let i = 0; i < RG.length; i++) {
        const [z, rx, ry, yc] = RG[i];
        for (let j = 0; j <= NA; j++) {
          const a = j / NA * TAU, ca = Math.cos(a), sa = Math.sin(a), e = 2.4, sx = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / e), sy = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / e);     // a slightly boxy section
          const jowl = z > 0.42 && z < 0.78 && sa < 0 ? 1 + 0.16 * (-sa) * Math.sin((z - 0.42) / 0.36 * PI) : 1;
          const ham = 1 + 0.07 * Math.exp(-Math.pow((z + 0.62) / 0.13, 2)) * Math.max(0, -sa + 0.3) + 0.04 * Math.exp(-Math.pow((z - 0.22) / 0.12, 2)) * Math.max(0, -sa + 0.2);   // hams, shoulders
          const wob = 1 + 0.012 * Math.sin(a * 5 + z * 9) + 0.008 * Math.sin(a * 11 - z * 23);
          pos.push(rx * sx * jowl * ham * wob, yc + ry * sy * wob, z);
          const k = (0.86 + 0.16 * (-sa * 0.5 + 0.5)) * (0.94 + 0.08 * rng.next()) * (1 + 0.05 * Math.sin(z * 31 + a * 3) * Math.sin(a * 7));   // paler belly, mottled
          const dirt = clamp(0.5 * Math.max(0, -sa - 0.4) + 0.35 * Math.max(0, Math.sin(z * 7.3 + a * 2.1) * Math.sin(z * 3.1 - a) - 0.55), 0, 0.6);   // mud on the belly, patches
          skin(k, dirt); col.push(c.r, c.g, c.b);
        }
      }
      for (let i = 0; i < RG.length - 1; i++) for (let j = 0; j < NA; j++) { const a0 = i * (NA + 1) + j, b0 = a0 + NA + 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
      const bodyG = new BufferGeometry(); bodyG.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); bodyG.setAttribute('color', new T.Float32BufferAttribute(col, 3)); bodyG.setIndex(idx); bodyG.computeVertexNormals();
      const skinM = M(0xffffff, 0.74, 0.0, { vertexColors: true }), pinkM = M(0xc98a82, 0.66, 0.0), darkM = M(0x2a1f1d, 0.45, 0.05), hoofM = M(0x3b302b, 0.5, 0.05);
      add(bodyG, skinM);
      { const geo = new CircleGeometry(1, 28); geo.scale(0.073, 0.068, 1); add(geo, pinkM, 0, -0.1, 0.9155); }                         // the snout disc
      for (const s of [-1, 1]) {
        const no = new CylinderGeometry(0.011, 0.009, 0.02, 12); no.rotateX(PI / 2); no.scale(1, 1.6, 1); add(no, darkM, s * 0.026, -0.097, 0.912);   // nostrils
        add(new SphereGeometry(0.016, 10, 8), darkM, s * 0.104, -0.012, 0.69);                                                       // eyes
        // ears: rounded leaves at the top of the head, pressed back along the neck by the airflow
        const sh2 = new T.Shape(); sh2.moveTo(-0.075, 0); sh2.quadraticCurveTo(-0.085, 0.16, 0, 0.21); sh2.quadraticCurveTo(0.085, 0.16, 0.075, 0); sh2.closePath();
        const eg = new T.ExtrudeGeometry(sh2, { depth: 0.012, bevelEnabled: false }); eg.translate(0, 0, -0.006);
        add(eg, pinkM, s * 0.08, 0.1, 0.6, -0.85, 0, -s * 0.45);                                                                     // (length axis -> back and up, a little out: blown back but still standing)
        // legs, swept back under the belly; split hooves
        for (const [lz, lx] of [[0.27, 0.125], [-0.56, 0.135]]) {
          const lg = new Group(); lg.position.set(s * lx, -0.22, lz); lg.rotation.set(0.85, 0, s * 0.08); g.add(lg);                // (leg axis -y -> back and down: swept back by the air, still legs)
          const up = new Mesh(new CylinderGeometry(0.062, 0.042, 0.2, 14), skinM.clone()); up.material.vertexColors = false; up.material.color.copy(skin(0.9)); up.position.y = -0.1; lg.add(up);
          const lo = new Mesh(new CylinderGeometry(0.042, 0.034, 0.16, 12), up.material); lo.position.y = -0.27; lg.add(lo);
          for (const hx of [-0.016, 0.016]) { const hf = new Mesh(new BoxGeometry(0.03, 0.06, 0.05), hoofM); hf.position.set(hx, -0.375, 0.004); lg.add(hf); }
        }
      }
      { // the curly tail
        const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * 2.3 * TAU; pts.push(new Vector3(Math.cos(a) * 0.034 * (1 - 0.3 * t), 0.07 + Math.sin(a) * 0.034 * (1 - 0.3 * t), -0.875 - t * 0.13)); }
        const tg = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 60, 0.011, 8, false); add(tg, pinkM);
      }
      // the shock cap: the air in front of the snout compressed to ~2000 K glows orange-white, the envelope fades along the body (not part of the solid outline: noBB)
      const capP = []; for (let i = 0; i <= 18; i++) { const u = i / 18, z = 0.965 - u * u * 1.5; capP.push(new Vector2(Math.max(1e-3, Math.sqrt(0.105 * (0.965 - z))), z)); }
      const capG = new LatheGeometry(capP, 36); capG.rotateX(PI / 2); { const P = capG.attributes.position, cc = []; for (let i = 0; i < P.count; i++) { const f = clamp((P.getZ(i) - 0.1) / 0.85, 0, 1); cc.push(1.7 * f * f, 0.9 * f * f, 0.45 * f * f); } capG.setAttribute('color', new T.Float32BufferAttribute(cc, 3)); }
      const cap = add(capG, new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false })); cap.userData.noBB = true;
      if (!REPLAY.glowTex) REPLAY.glowTex = makeSoftSprite();
      const hal = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: REPLAY.glowTex, color: new Color(2.6, 1.35, 0.6), transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
      hal.scale.setScalar(0.7); hal.position.set(0, -0.1, 0.99); hal.material.opacity = 0.55; hal.userData.noBB = true; g.add(hal); g.userData.halo = hal;
      break;
    }
  }
  // nose tip / length of the solid parts (before the flames and the glow are added on top of them)
  const bb = new Box3(); g.traverse(o => { if (o.isMesh && !flames.some(f => f.mesh === o) && !o.userData.noBB) bb.expandByObject(o); });
  g.userData.tip = bb.max.z; g.userData.len = bb.max.z - bb.min.z;
  g.userData.spin = sh.spin !== undefined ? sh.spin : 9; g.userData.tumble = sh.model === 'iron' ? 0.7 : sh.model === 'stone' ? 0.6 : 0;
  g.userData.flip = sh.model === 'molotov' ? 7 : sh.model === 'ball' ? 3 : 0;                 // end over end (a thrown bottle, a round shot)
  g.userData.flames = flames;
  if (flames.length) {                                                // glow of the motor (billboard)
    if (!REPLAY.glowTex) REPLAY.glowTex = makeSoftSprite();
    const halo = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: REPLAY.glowTex, color: new Color(2.6, 1.2, 0.4), transparent: true, opacity: 0.7, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
    halo.scale.setScalar(Math.max(R, 0.03) * 10); halo.position.set(0, 0, bb.min.z - R * 1.5); g.add(halo); g.userData.halo = halo;
  }
  return g;
}

/** per frame: motor flames flicker (and go out once the body has hit), the glow sprite faces the camera */
function muFrame(mdl, T, flying) {
  for (const p of mdl.userData.props || []) p.rotation[p.userData.axis || 'y'] = T * (p.userData.rate || 60);      // rotor blades / pusher propeller
  for (const f of mdl.userData.flames || []) {
    f.mesh.visible = flying;
    if (flying) { const k = 0.82 + 0.3 * Math.sin(T * 61 + f.len * 40) * Math.sin(T * 23.7); f.mesh.scale.set(1 + 0.15 * Math.sin(T * 47), k, 1 + 0.15 * Math.sin(T * 47)); }
  }
  const h = mdl.userData.halo;
  if (h) { h.visible = flying || !mdl.userData.flames.length; mdl.updateMatrixWorld(); mdl.getWorldQuaternion(_muQ).invert(); h.quaternion.copy(_muQ.multiply(APP.camera.quaternion)); }
}

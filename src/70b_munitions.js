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
  }
  // nose tip / length of the solid parts (before the flames and the glow are added on top of them)
  const bb = new Box3(); g.traverse(o => { if (o.isMesh && !flames.some(f => f.mesh === o)) bb.expandByObject(o); });
  g.userData.tip = bb.max.z; g.userData.len = bb.max.z - bb.min.z;
  g.userData.spin = sh.spin !== undefined ? sh.spin : 9; g.userData.tumble = sh.model === 'iron' ? 0.7 : 0;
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
  for (const f of mdl.userData.flames || []) {
    f.mesh.visible = flying;
    if (flying) { const k = 0.82 + 0.3 * Math.sin(T * 61 + f.len * 40) * Math.sin(T * 23.7); f.mesh.scale.set(1 + 0.15 * Math.sin(T * 47), k, 1 + 0.15 * Math.sin(T * 47)); }
  }
  const h = mdl.userData.halo;
  if (h) { h.visible = flying || !mdl.userData.flames.length; mdl.updateMatrixWorld(); mdl.getWorldQuaternion(_muQ).invert(); h.quaternion.copy(_muQ.multiply(APP.camera.quaternion)); }
}

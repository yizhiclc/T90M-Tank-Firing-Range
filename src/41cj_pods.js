'use strict';
/* ============================================================================
   41cj_pods.js : front sensor pods (SPEC B.5, at the inner end of the wings) and side twin-lens pods (C5, on the side walls behind
   the wings).  Black rubber caps with lanyards, painted housings, coated glass.        [OWNER: turret builder, prefix tu]
   The side pods are SEATED after they are built (tuSeat, 41c): they stand on a post clear of the Relikt cover panels (they used to sink
   into the panels and the wall).  The front pods stand upright in the sloped wedge top like the real ones, a skirt carries their outboard
   side down to the grit cover plate.
   ============================================================================ */

/** housing box with chamfered top edges: w (x) x h (y) x d (z), local origin at the bottom centre, front = +z */
function tuPodBody(w, h, d) {
  const c = 0.025;
  return tuSlab([[-d / 2, 0], [d / 2, 0], [d / 2, h - c], [d / 2 - c, h], [-d / 2 + c, h], [-d / 2, h - c]], w, d, h).rotateY(PI / 2);
}

function tuBuildPods(b, turret) {
  const T = TU, P = tuV, lens = tuKey('mtLens', 'glass');
  /* ---- front pods: box 0.20 x 0.17 x 0.16 at (+-0.76, ~0.36, 1.12), lens bezel 0.12 facing forward 10 deg up, cap + lanyard ---- */
  for (const S of [1, -1]) {
    const x = -0.76 * S, z = 1.10;
    const s = surfaceAt('turret', x, z); const y0 = s ? s.y : 0.30;
    const yaw = -0.30 * S;                                         // looks forward and a little outward
    const base = M4(x, y0 - 0.02, z, 0, yaw, 0);
    tuTagS(b, S, 'tu_podF', '*前光电探头', 'optic');
    b.add('paint', tuPodBody(0.20, 0.19, 0.16), base);
    b.add('paint', new BoxGeometry(0.24, 0.02, 0.20), base.clone().multiply(M4(0, 0.01, 0)));            // mounting plate
    for (const [bx, bz] of [[-0.1, -0.08], [0.1, -0.08], [-0.1, 0.08], [0.1, 0.08]]) b.add('paint', tuBoltGeo, base.clone().multiply(M4(bx, 0.024, bz)));
    const head = base.clone().multiply(M4(0, 0.11, 0.08, -10 * DEG, 0, 0));
    b.add('darkSteel', new CylinderGeometry(0.062, 0.066, 0.035, 20), head.clone().multiply(M4(0, 0, 0.012, PI / 2, 0, 0)));
    b.add(lens, new CylinderGeometry(0.05, 0.05, 0.004, 20), head.clone().multiply(M4(0, 0, 0.031, PI / 2, 0, 0)));
    // hinged rubber cap, closed over the lens (photos T-90M_01/_22/066), hinge at the top
    const cap = head.clone().multiply(M4(0, 0, 0.046));
    b.add('darkSteel', new BoxGeometry(0.03, 0.014, 0.02), head.clone().multiply(M4(0, 0.068, 0.03)));
    b.add('rubber', new CylinderGeometry(0.066, 0.066, 0.022, 20), cap.clone().multiply(M4(0, 0, 0, PI / 2, 0, 0)));
    b.add('rubber', new CylinderGeometry(0.02, 0.02, 0.012, 10), cap.clone().multiply(M4(0, 0, 0.016, PI / 2, 0, 0)));
    // lanyard from the cap to the housing side
    const pA = new Vector3(0.06, 0.15, 0.09).applyMatrix4(base), pB = new Vector3(0.10, 0.05, 0.02).applyMatrix4(base);
    b.add(tuKey('mtRope', 'rubber'), tubeAlong([[pA.x, pA.y, pA.z], [(pA.x + pB.x) / 2 + 0.01 * S, Math.min(pA.y, pB.y) - 0.03, (pA.z + pB.z) / 2 + 0.03], [pB.x, pB.y, pB.z]], 0.0025, 10, 4));
    // upright like the real one (photo 066): the inboard side stands in the 31 deg wedge-top slope; outboard, where the slope falls away, the
    // housing is carried down to the grit cover plate by a skirt (it used to float there)
    if (s) {
      const ny = Math.max(0.2, s.ny), top = [[-0.12, -0.10], [0.12, -0.10], [0.12, 0.10], [-0.12, 0.10]].map(([px, pz]) => new Vector3(px, 0.001, pz).applyMatrix4(base));
      const bot = top.map(p => new Vector3(p.x, Math.min(p.y, y0 - (s.nx * (p.x - x) + s.nz * (p.z - z)) / ny + 0.006), p.z));
      if (bot.some((q, i) => top[i].y - q.y > 0.01)) b.add('paint', tuHexGeo(top, bot));
    }
  }
  /* ---- side sensor pods (C5; photos 2610 / 061 / T-90M_19): a compact angular housing just behind the smoke bank, at the height of the
         bank's lowest tubes; ONE big lens on the front face (looking forward-outward) and one on the outer side face, both under closed
         rubber caps with lanyards and a small hinge lug on top.  (It used to be a 0.30 m box with two front lenses and two caps hanging
         below - four "eyes" that the real pod does not have.) ---- */
  for (const S of [1, -1]) {
    const z = -0.72, x = -1.36 * S, y0 = 0.42;                    // behind the smoke bank's breeches (photos 061 / 2610: the pod sits aft of and below the bank)
    const yaw = -38 * DEG * S;                                     // front face looks forward and ~38 deg outward
    let base = M4(x, y0, z, 0, yaw, 0);
    const wn = T.m(T.N_WALL, S), cap = tuKey('gqCap', 'rubber');
    tuTagS(b, S, 'tu_podS', '*侧光电探头', 'optic');
    const mk = b.mark();
    b.add('paint', new BoxGeometry(0.17, 0.012, 0.17), base.clone().multiply(M4(0, -0.006, 0)));          // mounting plate under the housing
    b.add('paint', tuPodBody(0.18, 0.16, 0.17), base);
    // lens 1 on the front face, lens 2 on the outer side face (local -x is outboard for S = +1 after the yaw sign above)
    const lensAt = (M) => {
      b.add('darkSteel', new CylinderGeometry(0.058, 0.061, 0.030, 22), M.clone().multiply(M4(0, 0, 0.010, PI / 2, 0, 0)));   // bezel
      b.add(lens, new CylinderGeometry(0.046, 0.046, 0.004, 22), M.clone().multiply(M4(0, 0, 0.026, PI / 2, 0, 0)));
      const c = M.clone().multiply(M4(0, 0, 0.038));                                                                           // closed cap
      b.add(cap, new CylinderGeometry(0.064, 0.064, 0.022, 24), c.clone().multiply(M4(0, 0, 0, PI / 2, 0, 0)));
      b.add(cap, new CylinderGeometry(0.018, 0.018, 0.010, 10), c.clone().multiply(M4(0, 0, 0.015, PI / 2, 0, 0)));
      b.add('darkSteel', new BoxGeometry(0.03, 0.014, 0.02), M.clone().multiply(M4(0, 0.066, 0.022)));                        // hinge lug
      const a = new Vector3(0.0, 0.0, 0.052).applyMatrix4(M), q = new Vector3(0.05, -0.07, 0.01).applyMatrix4(M);
      b.add(tuKey('mtRope', 'rubber'), tubeAlong([[a.x, a.y, a.z], [(a.x + q.x) / 2, Math.min(a.y, q.y) - 0.02, (a.z + q.z) / 2], [q.x, q.y, q.z]], 0.0022, 8, 4));   // lanyard
    };
    lensAt(base.clone().multiply(M4(0, 0.085, 0.085)));
    lensAt(base.clone().multiply(M4(-0.09 * S, 0.085, -0.005, 0, -PI / 2 * S, 0)));
    // seat it clear of the Relikt cover panels (it used to sink into them and into the wall), then a stand-off post from the mounting plate
    // through the panel to a foot plate on the wall (the post shows when the panel is shot away)
    const t = tuSeat(b, mk, wn, 0.008);
    base = new Matrix4().makeTranslation(wn.x * t, wn.y * t, wn.z * t).multiply(base);
    const pb = new Vector3(0, -0.012, 0).applyMatrix4(base), wall = tuSurfHit(pb, wn.clone().negate(), 0.8, 'turret', q => q.era);
    if (wall) {
      tuBar(b, 'paint', wall.p.clone().addScaledVector(wn, -0.005), pb.clone().addScaledVector(wn, 0.006), 0.07, 0.07, new Vector3().crossVectors(tuY, wn).normalize());
      b.add('paint', new BoxGeometry(0.15, 0.012, 0.13), tuOrient(wall.p.clone().addScaledVector(wall.n, 0.006), wall.n));
    }
  }
  b.tag();
}

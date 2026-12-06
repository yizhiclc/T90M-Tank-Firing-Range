'use strict';
/* ============================================================================
   41ch_net.js : the hanging rope net with hexagonal beads (SPEC D.2)                    [OWNER: turret builder, prefix tu]
   Square lattice, pitch ~0.087 m, braided rope dia 0.006, hex beads 0.028 AF x 0.02 at every node.  It hangs from the ledge
   flange (wings: front lip; flank plates: lower lip; sides: side ledge) and from the basket bottom rail, down to the ring plane,
   standing 0.03-0.05 off the shell; over the wing undercut it is pulled back onto the lower face, at the sides it hangs loose.
   Called from buildTurretDetails (41c).
   ============================================================================ */
// pitch 0.076: 5 bead rows from the wing lip down to the hull roof and the same square cells along the sides (photos 2396 / 2610 / 065, counted
// against the 0.243 m tiles; the old 0.086 gave a short 4-row fringe)
const TU_NET = { pitch: 0.076, rows: 7, rope: 0.003, beadR: 0.0158, beadT: 0.019 };

/** top attachment polyline (built as the right side, x < 0; S = +1 right / -1 left) + per-vertex pull-in (m at the bottom row) and drop (extra length) */
function tuNetPath(S = 1) {
  const T = TU, P = tuV, pts = [];
  const push = (x, z, y, pull, drop, rows = 99) => pts.push({ p: P(x, y, z), pull, drop, rows });
  // inner cheek blocks: hangs from the net rod under their lip down to the hull roof - starting just outboard of the shield half (the
  // shield plates themselves carry no net; the right half is the wide one), so the top line of the net runs level from the shield to the
  // wing tip (photos 2396 / T-90M_22); round the kink between the frontal and the diagonal lip segment 3.5 cm off both.  Under the lips the
  // faces are cut back: the net hangs in front of them and tucks in 10 cm at the bottom (photos 2610 / T-90M_22 / _23)
  const x0 = Math.max(T.flankInX(S, T.FLANK_ZF) + 0.02, T.MT.OUT[S > 0 ? 'R' : 'L'][0][0] + 0.015), PULL = 0.10;
  push(-x0, T.flankFront(x0) + 0.035, T.flankTopY(x0) - 0.05, PULL, 0.0);
  { const ox = -T.FLANK_N2[0], oz = 1 - T.FLANK_N2[1], L = Math.hypot(ox, oz), k = 0.035 / (oz / L);
    push(-(T.FLANK_XK + k * ox / L), T.FLANK_ZF + k * oz / L, T.flankTopY(T.FLANK_XK) - 0.05, PULL, 0.0); }
  // over the diagonal face to the wing front lip; along the lip band A -> B (net hooked on the band's top edge, covers band + undercut)
  const out = T.NIN.clone().negate();
  const a = T.A.clone().addScaledVector(out, -T.LIP_N + 0.015), bq = T.B.clone().addScaledVector(out, -T.LIP_N + 0.015);
  push(a.x, a.z, T.LIP_Y - 0.004, PULL, 0.0);
  push(bq.x, bq.z, T.LIP_Y - 0.004, PULL, 0.0);
  // side ledge -> basket front (hooked under the ledge flange)
  for (const z of [-0.6, -1.4, T.BASKET_ZF]) push(-(T.ledgeX(z) + 0.05), z, T.YLEDGE - 0.005, 0.10, 0.0);
  // under the basket (hangs from the bottom rail y 0.25); round the rear it is 3 rows deep and tucked in, so it clears the stern fuel drums and
  // their hoses at every turret yaw (41aj)
  push(-(T.ledgeX(-2.6) + 0.06), -2.6, 0.24, 0.10, 0.0, 4);
  push(-(T.ledgeX(-3.25) + 0.06), -3.25, 0.24, 0.10, 0.0, 4);
  push(-0.70, T.BASKET_ZR + 0.01, 0.24, 0.10, 0.0, 3);
  push(0.0, T.BASKET_ZR - 0.01, 0.24, 0.10, 0.0, 3);
  return pts;
}

/** plain matte material whose colour follows the camouflage preset's base colour x k (the net is painted with the tank: photos 2610 / 061 / 066;
    a fixed olive-grey rendered almost cream next to the textured paint) */
function tuPaintTint(m, k) {
  m.userData.tintK = { value: k };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPaintCol = U.mtPaintCol; sh.uniforms.uTintK = m.userData.tintK;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPaintCol; uniform float uTintK;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = uPaintCol * uTintK;');
  };
  m.customProgramCacheKey = () => 'tuTint';
  return m;
}

function tuBuildNet(b, turret) {
  const N = TU_NET, P = tuV, rng = new RNG(9071);
  if (!MAT.tuNet) {   // net cord: painted olive like the turret, a shade darker (photos 063 / 2610); braided normal map of the materials pack if present
    const o = { color: 0xffffff, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.18 };
    if (Tex.ropeN) { o.normalMap = Tex.ropeN; o.normalScale = new Vector2(0.8, 0.8); }
    MAT.tuNet = registerXray(tuPaintTint(new MeshStandardMaterial(o), 0.86), 0.85);
  }
  if (!MAT.tuBead) MAT.tuBead = registerXray(tuPaintTint(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.16 }), 0.72), 0.85);
  const ropeKey = 'tuNet';
  const beadGeo = new CylinderGeometry(N.beadR, N.beadR, N.beadT, 6);
  const plates = TANK.solids.filter(q => q.part === 'turret' && !q.era && !q.noVisual && q.kind === 'armor');
  const clear = (p) => {                                            // push a node out of / off the turret armour along the nearest face's normal
    for (let it = 0; it < 4; it++) {
      let worst = null, wd = 0.02;
      for (const q of plates) {
        if (q.bounds.distanceToPoint(p) > 0.03) continue;
        let m = -1e9, k = null; for (const pl of q.planes) { const s = pl.n.dot(p) - pl.d; if (s > m) { m = s; k = pl; } }
        if (m < wd) { wd = m; worst = k; }
      }
      if (!worst) return p; p.addScaledVector(worst.n, 0.02 - wd + 1e-4);
    }
    return p;
  };
  for (const S of [1, -1]) {
    // arc-length resampling of this side's path (built as the right side, mirrored below)
    const path = tuNetPath(S);
    const L = [0]; for (let i = 1; i < path.length; i++) L.push(L[i - 1] + path[i].p.distanceTo(path[i - 1].p));
    const total = L[L.length - 1], nCol = Math.round(total / N.pitch);
    const at = (s) => {
      let i = 1; while (i < L.length - 1 && L[i] < s) i++;
      const f = (s - L[i - 1]) / (L[i] - L[i - 1]), A = path[i - 1], B = path[i];
      const p = A.p.clone().lerp(B.p, f), t = B.p.clone().sub(A.p).setY(0).normalize();
      return { p, t, pull: A.pull + (B.pull - A.pull) * f, drop: A.drop + (B.drop - A.drop) * f, rows: Math.round(A.rows + (B.rows - A.rows) * f) };
    };
    const grid = [];
    for (let c = 0; c <= nCol; c++) {
      const s = c / nCol * total, q = at(s);
      const o = new Vector3(q.t.z, 0, -q.t.x);                      // outward (path runs front -> rear round the right side)
      const col = [], rows = Math.min(N.rows, q.rows, Math.floor((q.p.y + 0.06) / N.pitch) + 1);   // as many rows as fit down to the hull deck (the last one is clamped just above it)
      for (let r = 0; r < rows; r++) {
        const f = rows > 1 ? r / (rows - 1) : 0;
        const y = q.p.y - r * N.pitch - f * q.drop;
        const pull = q.pull * f * f;                                   // the net bellies out and tucks in at the bottom
        const p = q.p.clone().addScaledVector(o, -pull).setY(Math.max(-0.035, y));   // square grid: straight horizontal / vertical ropes
        p.x *= S; col.push(clear(p));
      }
      const oo = o.clone(); oo.x *= S;
      grid.push({ col, o: oo, t: q.t });
    }
    tuTagS(b, S, 'tu_net', '炮塔*侧防护网', 'net', null, grid.filter((g, c) => c % 4 === 0).map(g => [g.col[0].x, g.col[0].y + 0.01, g.col[0].z, 0.04]));   // hangs on its hooks (every 2nd one listed)
    // ropes (horizontal rows + vertical columns), beads, hooks
    for (let c = 0; c <= nCol; c++) {
      const g = grid[c];
      for (let r = 0; r < g.col.length; r++) {
        const p = g.col[r];
        if (r < g.col.length - 1) tuRod(b, ropeKey, p, g.col[r + 1], N.rope, 4);
        else tuRod(b, ropeKey, p, p.clone().add(P(0, -0.025, 0)).addScaledVector(g.o, -0.01), N.rope, 4);   // loose tail
        if (c < nCol && grid[c + 1].col[r]) tuRod(b, ropeKey, p, grid[c + 1].col[r], N.rope, 4);
        b.add('tuBead', beadGeo, tuOrient(p, g.o, PI / 6));
      }
      // hook under the ledge flange for every other column
      if (c % 2 === 0) { const h = g.col[0].clone().add(P(0, 0.02, 0)); b.add('darkSteel', new TorusGeometry(0.011, 0.003, 4, 8, PI * 1.3), tuOrient(h, g.t.clone().set(g.t.x * S, 0, g.t.z))); }
    }
  }
  b.tag();
}

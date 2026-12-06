'use strict';
/* ============================================================================
   40_tank_core.js : T-90M master constants + shared helpers + armour-solid assembly   [OWNER: integrator]
   -----------------------------------------------------------------------------
   Hull frame:   +X = vehicle LEFT, +Y up, +Z forward; x=0 centre line, y=0 ground, z=0 hull mid-length.
   Turret frame: origin = turret-ring centre on the hull-roof plane (hull y=YR, z=RZ); +Z = gun direction.
   Gun frame:    origin = trunnion (TRUN, in turret coordinates); +Z = along the bore.

   The armour model is assembled from per-part files, each owned by one builder:
     40a_hull_data.js    buildHullSolids(S)     hull plates, hull ERA
     40b_gear_data.js    buildGearSolids(S)     track/wheel soft layers, side screens (+ their ERA)
     40c_turret_data.js  buildTurretSolids(S)   turret shell plates, turret ERA
     40d_gun_data.js     buildGunSolids(S)      barrel, mantlet (part:'gun')
     40e_modules.js      MODULE_DEFS            interior modules (crew / ammo / fuel / engine ...)
   Each push()es Solid objects (see 30_geom.js makePlate / makeRingPlates / makeEraBrick below) into S.
   ============================================================================ */
const TK = {
  /* ---- MASTER DATUMS (reconciled from reference/hull/SPEC_HULL.md + reference/turret/SPEC_TURRET.md; see reference/MASTER.md) ---- */
  ZF: 3.35, ZR: -3.35,            // hull nose tip (front fender beak) / hull rear plate (hull frame z); stern fittings reach z = -3.84
  YB: 0.47,                       // belly (ground clearance)
  YROOF: 1.38,                    // flat hull roof / engine deck plane
  YR: 1.425,                      // turret-ring plane = turret group origin height (a 0.045 m race collar on the hull bridges YROOF -> YR)
  RZ: 0.167,                      // turret-ring centre z (hull frame)
  RR: 0.95,                       // radius of the hull-roof opening / collar centre line (ring race 1.80 m)
  TRUN: new Vector3(0, 0.277, 0.90),   // gun trunnion in TURRET coordinates (gun axis 0.277 above the ring plane)
  GL_N: new Vector3(0, 0.9319, 0.3626), GL_S: new Vector3(0, 0.3626, -0.9319),   // glacis outward normal / up-slope direction (21.3 deg slope)
  HULL_REF: new Vector3(0, 0.95, 0.2),   // a point INSIDE the hull volume (orients plate normals)
  TUR_REF: new Vector3(0, 0.30, -0.80)   // a point INSIDE the turret volume (turret frame)
};

/** Custom ERA cassette looks.  Any part file may register one at top level:  ERA_STYLES.tuTile = (w, h, t) => BufferGeometry
    (unit orientation: width along X, height along Y, thickness / outward normal along +Z, centred; attributes position, normal, uv)
    and then pass {style:'tuTile'} to makeEraBrick().  eraBrickGeometry() in 41_tank_build.js consults this table first. */
const ERA_STYLES = {};

function pointInPoly2(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}

/** Add a thin ERA (Relikt-type) brick as a ray-castable solid.  centerOuter = centre of the OUTER face, (ux, uy, n) = right-handed
    orthonormal basis (n = outward normal), w x h = face size, t = thickness (m).  The visible brick is drawn by buildTank() from
    s.eraM (position+rotation only) and s.eraSize = [w,h,t] (an InstancedMesh per part and per size, see eraBrickGeometry()).
    opts.style selects the brick look ('relikt' default). */
function makeEraBrick(S, id, part, centerOuter, ux, uy, n, w, h, t = 0.04, opts = {}) {
  const pts = [centerOuter.clone().addScaledVector(ux, -w / 2).addScaledVector(uy, -h / 2), centerOuter.clone().addScaledVector(ux, w / 2).addScaledVector(uy, -h / 2),
    centerOuter.clone().addScaledVector(ux, w / 2).addScaledVector(uy, h / 2), centerOuter.clone().addScaledVector(ux, -w / 2).addScaledVector(uy, h / 2)];
  const s = makePlate({ id, cn: opts.cn || 'Relikt 反应装甲', part, pts, normal: n, t: t * 1000, q: 0.32, qce: 0.32, kind: 'era', type: 'era', group: 'era', noVisual: true, era: true, noRico: true, zim: false });
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(ux, uy, n));
  s.eraM = new Matrix4().compose(centerOuter.clone().addScaledVector(n, -t / 2), q, new Vector3(1, 1, 1));
  s.eraSize = [w, h, t]; s.eraStyle = opts.style || 'relikt';
  S.push(s); return s;
}

/** Armour-solid assembly: every part file contributes its solids. */
function buildArmorSolids() {
  const S = [];
  buildHullSolids(S);
  buildGearSolids(S);
  buildTurretSolids(S);
  buildGunSolids(S);
  return S;
}

/** Height of the visible outer surface of a part seen from above, at (x, z) in that part's own frame.
    part: 'hull' | 'turret' | 'gun'.  Returns {y, nx, ny, nz} or null.  Use it so that devices sit exactly ON the real shell
    instead of hard-coded heights.  Works while the tank is being built (uses the local planes of TANK.solids). */
function surfaceAt(part, x, z, yTop = 4.0) {
  const o = new Vector3(x, yTop, z), d = new Vector3(0, -1, 0);
  let best = null;
  for (const s of TANK.solids) {
    if (s.part !== part || s.era || s.kind === 'soft' || s.skirt || s.group === 'internal') continue;
    const r = s.rayLocal(o, d); if (!r) continue;
    if (!best || r.t0 < best.t0) best = r;
  }
  return best ? { y: yTop - best.t0, nx: best.nIn.x, ny: best.nIn.y, nz: best.nIn.z } : null;
}

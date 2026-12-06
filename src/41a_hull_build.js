'use strict';
/* ============================================================================
   41a_hull_build.js : visible HULL detail geometry (T-90M)                          [OWNER: hull builder]
   Contract: function buildHullDetails(b, hull)
     b    = hull Batch (b.add(materialKey, geometry, matrix)); hull = hull Group.
   The shell itself = plates of 40a_hull_data.js.  Sub-assemblies live in
     41a_hull_build.js  helpers, nose + glacis fittings, headlights, race collar, driver's hatch
     41ah_fender.js     front fender box details, fender strips, snorkel tube, front stowage boxes
     41ai_deck.js       engine deck, rear stowage box / tray (L), lidded frame (R)
     41aj_stern.js      stern barrels, hoses, hanging slat screen, tow cables, rear plate fittings
   ============================================================================ */
const hlBarrelC = false;           // optional 3rd (longitudinal) fuel barrel on the left rear deck (Army-2022 fit).  OFF: it sits inside the turret basket's sweep (rotating the turret hits it)

/* ---------- small geometry helpers (all in the HULL frame) ---------- */
const hlMat = (k, fb) => (MAT[k] ? k : fb);
/** matrix placing local +Y along direction d (unit) at point p, with an extra spin about that axis */
function hlAlign(p, d, spin = 0) {
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize());
  if (spin) q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), spin));
  return new Matrix4().compose(p, q, new Vector3(1, 1, 1));
}
/** matrix from basis vectors (columns ux, uy, uz) and origin */
function hlBasis(o, ux, uy, uz) { return new Matrix4().makeBasis(ux, uy, uz).setPosition(o); }
/** cylinder between two points */
function hlCylAB(b, key, a, c, r, seg = 10, r2 = r) {
  const d = c.clone().sub(a), L = d.length();
  b.add(key, new CylinderGeometry(r2, r, L, seg), hlAlign(a.clone().addScaledVector(d, 0.5), d));
}
/** tube through points [x,y,z][] */
function hlTube(b, key, pts, r, radial = 8, segPer = 12, closed = false) {
  let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  const g = tubeAlong(pts, r, Math.max(4, Math.round(segPer * L / 0.3)), radial, closed);
  b.add(key, g, null);
}
/** bolt head (hex, with washer) standing on a surface at p with outward normal n */
function hlBolt(b, p, n, r = 0.012, h = 0.010, seg = 6, key = 'steel') {
  const m = hlAlign(p.clone().addScaledVector(n, h / 2 + 0.002), n);
  b.add(key, new CylinderGeometry(r, r, h, seg), m);
  b.add(key, new CylinderGeometry(r * 1.5, r * 1.5, 0.004, 10), hlAlign(p.clone().addScaledVector(n, 0.002), n));
}
/** box with its local frame given by basis vectors at centre o (sizes along ux, uy, uz) */
function hlBoxB(b, key, sx, sy, sz, o, ux, uy, uz, opts) { b.add(key, new BoxGeometry(sx, sy, sz), hlBasis(o, ux, uy, uz), opts); }
/** rounded-corner box (chamfered by r) via ExtrudeGeometry of a rounded rectangle (w along X, h along Y) extruded d along Z, centred */
function hlRBox(w, h, d, r, bevel = 0, seg = 3) {
  const s = new T.Shape(), x0 = -w / 2, y0 = -h / 2, x1 = w / 2, y1 = h / 2;
  s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r); s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  const g = new T.ExtrudeGeometry(s, { depth: d - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: seg });
  g.translate(0, 0, -(d - 2 * bevel) / 2); return g;
}
/** pill (stadium) prism: length l along X, width w along Z, height h along Y (centred) */
function hlPill(l, w, h, seg = 6) {
  const s = new T.Shape(), r = w / 2, a = l / 2 - r;
  s.moveTo(-a, -r); s.lineTo(a, -r); s.absarc(a, 0, r, -PI / 2, PI / 2, false); s.lineTo(-a, r); s.absarc(-a, 0, r, PI / 2, PI * 1.5, false);
  const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: seg }); g.rotateX(PI / 2); g.translate(0, h / 2, 0); return g;
}
/** U-shaped grab handle / D-ring standing on a surface: points along local X with the legs down along -n */
function hlHandle(b, key, p, along, n, len = 0.14, hgt = 0.05, r = 0.007) {
  const a = along.clone().normalize(), u = n.clone().normalize(), P = (s, t) => p.clone().addScaledVector(a, s).addScaledVector(u, t);
  const pts = [P(-len / 2, 0), P(-len / 2, hgt * 0.8), P(-len / 2 + hgt * 0.25, hgt), P(len / 2 - hgt * 0.25, hgt), P(len / 2, hgt * 0.8), P(len / 2, 0)].map(v => [v.x, v.y, v.z]);
  hlTube(b, key, pts, r, 6, 10);
}

/* ============================================================================ */
function buildHullDetails(b, hull) {
  hlBuildNose(b, hull);
  hlBuildRoofFront(b, hull);
  hlBuildCollar(b, hull);
  if (typeof hlBuildFenders === 'function') hlBuildFenders(b, hull);
  if (typeof hlBuildDeck === 'function') hlBuildDeck(b, hull);
  if (typeof hlBuildStern === 'function') hlBuildStern(b, hull);
}

/* ---------- race collar: closes the 0.045 step from the roof (1.38) to the ring plane (1.425) ---------- */
function hlBuildCollar(b) {
  const cz = TK.RZ, y0 = TK.YROOF, y1 = TK.YR;
  const prof = [[0.93, y0 - 0.002], [1.075, y0 - 0.002], [1.075, y0 + 0.008], [1.05, y0 + 0.010], [1.05, y1 - 0.004], [1.044, y1], [0.936, y1], [0.93, y1 - 0.004]];
  const g = lathe(prof.map(([r, y]) => [r, y]), 96); g.translate(0, 0, cz);
  b.add('paint', g, null, { faceKind: 5 });
  // bolt ring on the collar flange (48 bolts) + lifting eyes
  for (let i = 0; i < 48; i++) {
    const a = (i + 0.5) / 48 * TAU, r = 1.063;
    hlBolt(b, new Vector3(Math.cos(a) * r, y0 + 0.008, cz + Math.sin(a) * r), new Vector3(0, 1, 0), 0.0075, 0.006, 6);
  }
}


'use strict';
/* ============================================================================
   40c_turret_data.js : T-90M TURRET SHELL armour (beak, flank blocks, wings, side walls, roof, rear wall, basket skin) + turret ERA
                                                                                      [OWNER: turret builder, prefix tu]
   Contract: function buildTurretSolids(S) pushes Solid objects (part:'turret') into S.
   TURRET FRAME: origin = ring centre on the ring plane (hull (0, TK.YR, TK.RZ)), +X = vehicle LEFT, +Y up, +Z = gun direction.
   Geometry source: reference/turret/SPEC_TURRET.md A.2/A.3/B.3/D.1 (+ MASTER.md).  All tables below are written for the RIGHT side
   (x < 0) exactly as in the spec; the left side is the mirror (x -> -x).
   Shell structure (welded "flat-iron" turret, roof only 0.60 above the ring plane):
     * 2 wings  = composite arrays, each 2 convex solids (row-1 ramp + undercut / row-2 ramp), 4+4 Relikt tiles on top
     * 2 flank blocks (roof wedge between the beak and the wings) built as hollow plate boxes (front plate 150 mm, top, diagonal face)
     * beak = gun mantlet: 2 "<"-shaped halves (front plate + rear block, slot for the barrel, the right half wider) that ride on the GUN
       (part 'gun', TU.MT) + the recessed turret core behind them with the collar seat land (z = TU.COLLAR_Z)
     * side walls (upper 49 deg from vertical, lower 40 deg) + 5 Relikt cover panels per side, wing rear step plates
     * roof plateau plates (front, middle, 2 hatch plates C13 raised to 0.63, 4 rear plates), rear wall, bustle floor
     * basket skin (thin, invisible ballistic sheets; the perforated basket itself is drawn in 41c/41ch files)
   Shared numbers for the detail builders live in TU (below).
   ============================================================================ */

const tuV = (x, y, z) => new Vector3(x, y, z);

/* blow-off panels of the bustle magazine (turret plan drawing + photo T-90M_15: three panels side by side over the central section of the rear module, behind the
   RWS, each with a lifting handle).  The front edge is moved back to z -2.24 to clear this model's RWS base, the right panel is narrowed to clear the pole
   antenna.  Built in 41c (attachments tu_vent*, breakage kind 'vent'); the cook-off of the bustle rack blows them out (61_sim.js ventRack). */
const TU_VENT = { z0: -2.90, z1: -2.24, t: 0.012, panels: [
  { id: 'tu_ventL', cn: '尾舱泄压板(左)', x0: 0.25, x1: 0.64, lug: 0.53, boss: [[0.35, -2.72]] },
  { id: 'tu_ventC', cn: '尾舱泄压板(中)', x0: -0.21, x1: 0.23, lug: -0.15, boss: [[-0.05, -2.75]] },
  { id: 'tu_ventR', cn: '尾舱泄压板(右)', x0: -0.52, x1: -0.235, lug: -0.378, boss: [] }] };

/* ---------------------------- shared shell geometry ---------------------------- */
const TU = (() => {
  /* armour ledge height above the ring plane (drawing 0.22-0.23).  What the photos read as the "lip" at 0.30-0.32 (065 long-lens side scaled by
     the 0.46 m panel pitch, 2610, 2396 with a camera solved on the headlights + muzzle; 2026-12-06 overlays) is the bolted lip band / side
     flange standing on that ledge up to the tile tops: the net hangs from its lower edge, the side cover panels start above it (LIP_*, PANEL_Y0). */
  const YL = 0.23;
  const A = tuV(-1.089, YL, 1.072), B = tuV(-1.766, YL, 0.248);            // wing ledge front corner A, outer corner B (right side)
  const NIN = tuV(0.7727, 0, -0.6348), EAB = tuV(-0.6348, 0, -0.7727);     // wing inward normal (plan), ledge edge direction A->B
  const wp = (E, n, y) => tuV(E.x + NIN.x * n, y, E.z + NIN.z * n);        // point of the wing profile (n inward from the ledge line, height y)
  /* wing profile in the plane normal to the ledge edge (SPEC A.3 + photos): the armour ramp rises only to 0.515, so that the tiles standing on it
     (row 1 0.09, row 2 0.085 proud) end flush with the roof; a low step face closes the gap to the roof plateau behind row 2 (photo T-90M_06 "tiles
     on a framed step", 2396 head-on: the tile rows end UNDER the cupola base, the roof edge stands above them).  Both rows ~16.5 deg. */
  const PROF = [[0.34, 0.0], [0.0, YL], [0.47, 0.37], [0.97, 0.515]];
  const T = {
    A, B, NIN, EAB, wp, PROF,
    YROOF: 0.60, YLEDGE: YL, YHATCH: 0.63,
    LIP_TOP: 0.322, PANEL_Y0: 0.30, SIDE_FL: 0.30,   // lip band top (= row-1 tile tops), bottom of the side cover panels, top of the side ledge flange
    COLLAR_Z: 0.85, CORE_YT: 0.48,        // front face (collar seat land) of the recessed beak core behind the gun mantlet (clear of it over -6 ... +14 deg) and its top front edge; barrel passage centre (0, 0.277)
    BEAK_HALF_IN: 0.150,                  // inner face of each shield half (slot for the barrel / collar between the halves)
    // the five wing points per end (right side)
    U_A: wp(A, 0.34, 0), R1_A: wp(A, 0.47, PROF[2][1]), R2_A: wp(A, 0.97, PROF[3][1]), I_A: wp(A, 0.97, 0), R2T_A: wp(A, 0.97, 0.60),
    U_B: wp(B, 0.34, 0), R1_B: wp(B, 0.47, PROF[2][1]), R2_B: wp(B, 0.97, PROF[3][1]), I_B: wp(B, 0.97, 0), R2T_B: wp(B, 0.97, 0.60),   // R2T = top of the step face
    ROOF_PT: tuV(-1.236, 0.60, -0.188),   // where the roof edge meets the wing rear plane
    ZREAR_ROOF: -2.93, ZREAR: -3.03,      // roof rear edge / rear wall foot (ledge + ring plane)
    /* inner cheek block ("flank box") between the shield and the wing's ledge corner A (2026-12-06 review + photos T-90M_22 / _23 / 066 /
       2612 / T-90MS 171 / 172 / 177, drawing turret_side / turret_plan): in plan a frontal box beside the shield (z FLANK_ZF out to |x|
       FLANK_XK) and a diagonal face on to A - the two inner lip segments; its front is a "<" in side view like the wing's: a short bolted lip
       band (FLANK_Y down to the ledge height YL) and below it a face cut back down to the ring plane (FLANK_D behind the lip, the wing's own
       undercut), so nothing under the lip stands vertical.  The right block starts outboard of the wide right shield half (FLANK_XIR at the
       lip, its inner face slanting in to FLANK_XI at the rear corner z 0.57, where the roof junction stays); the left one at FLANK_XI. */
    FLANK_XI: 0.29, FLANK_XIR: 0.395, FLANK_Y: 0.31, FLANK_ZF: 1.31, FLANK_XK: 0.56, FLANK_ERA: { l: 0.40, t: 0.06 },   // + one narrow Relikt cassette on the frontal part of the ramp
    LIP_N: -0.06, LIP_Y: 0.268,          // wing front lip band: from the row-1 tile fronts (n 0.005, y LIP_TOP) down/forward to (n -0.06, y 0.268); the net hangs from its lower edge
    RING_R: 0.15, LAND_R: 0.165,         // gun builder's bolted gun ring (dia 0.30, in the slot behind the mantlet halves) / collar-seat land on the core face
    /* gun MANTLET = the two "shield halves" either side of the barrel (photos 066 / 2612 / 2396 / 065 / T-90MS 171 / T-90M_23, 2026-12-06
       review): each half is ONE "<"-shaped piece and it RIDES ON THE GUN - the coax MG port and the muzzle-reference box sit on it, and in the
       long side photo 065 that box tilts with the raised gun.  GUN frame (origin = trunnion TK.TRUN, +Z along the bore), 0 deg elevation:
         nose line (the most forward edge) Y0 above the bore axis, z Z0 at the slot, swept back SW outward;
         upper facet from the nose up and back (UP from vertical) to the flat top plate HT above the bore;
         lower facet from the nose down and back (LO from vertical) to the pointed lower end;
         back face a plane (T thick at the top edge, leaning back KB toward the bottom); rear blocks behind it outboard of the gun-ring
         cavity (|x| >= XCAV), back to the plane ZB, down to YB.
       Matched on photo 2396 (gun raised ~15 deg: the lit band above the fold = the upper facet, the darker face below it = the lower facet,
       the fold at 0.42 above the ring plane, the band 0.08 tall); at 0 deg the nose sits at 0.30 / 1.36 forward - flush with the inner
       cheek blocks' lips at the outer edges, 5 cm ahead at the slot (drawing: beak tip at the gun axis, y 0.30).  The vehicle-RIGHT half
       (coax port) is much wider than the left one; its back clears the right block's slanted inner face (XBR).  Outlines [|x|, y]: top outer,
       top inner, lower inner corner, tip, outer lower corner; the lower ends clear the hull roof at -6 deg. */
    MT: { Z0: 0.46, Y0: 0.025, XI: 0.118, SW: Math.tan(15 * DEG), UP: Math.tan(40 * DEG), LO: Math.tan(25 * DEG), HT: 0.133, T: 0.075, KB: 0.072, ZB: 0.0, YB: -0.175, XCAV: 0.162, XBR: 0.36,
          OUT: { R: [[0.37, 0.133], [0.118, 0.133], [0.150, -0.201], [0.235, -0.255], [0.37, -0.205]],
                 L: [[0.27, 0.133], [0.118, 0.133], [0.150, -0.201], [0.19, -0.245], [0.27, -0.19]] } },
    // basket (SPEC E.1 + photos: U-shaped, side trays from z = -2.05)
    BASKET_ZF: -2.05, BASKET_ZR: -3.50, BASKET_Y0: 0.25, BASKET_Y1: 0.60,
    SIDE_PANEL_Z: [-1.82, -1.36, -0.90, -0.44],   // rectangular cover panels (centres along the wall); the 5th (front) one is trapezoidal
  };
  // plan outlines (absolute half widths, right side = negative x)
  T.ledgeX = (z) => 1.769 - (0.251 - z) * (0.774 / 3.281);     // ledge line (y YLEDGE)
  T.roofX = (z) => 1.28 + 0.236 * z;                           // roof edge (y 0.60)
  T.ringX = (z) => 1.533 - (0.057 - z) * (0.728 / 3.087);      // lower wall foot (y 0)
  /** x (absolute) of the upper side wall at height y (YLEDGE ... 0.60) and z */
  T.wallX = (y, z) => T.ledgeX(z) + (y - YL) / (0.60 - YL) * (T.roofX(z) - T.ledgeX(z));
  /** x (absolute) of the lower side wall at height y (0 ... YLEDGE) and z */
  T.lowX = (y, z) => T.ringX(z) + y / YL * (T.ledgeX(z) - T.ringX(z));
  /** GUN-frame z of the mantlet's front at |x| and height y above the bore: nose line at y Y0, upper facet above, lower facet below */
  T.mtFront = (ax, y) => { const d = y - T.MT.Y0; return T.MT.Z0 - (ax - T.MT.XI) * T.MT.SW - (d > 0 ? d * T.MT.UP : -d * T.MT.LO); };
  /** GUN-frame z of the mantlet half's back face (a plane: T behind the top front edge, leaning back KB toward the bottom) */
  T.mtBack = (ax, y) => T.mtFront(ax, T.MT.HT) - T.MT.T - (T.MT.HT - y) * T.MT.KB;
  /** outer |x| limit of the mantlet half's back parts at GUN-frame z: on the right they stay 1.2 cm inside the right inner cheek block's slanted
      inner face at every elevation (the rotation moves them < 3 cm along z); the left half is narrower than the left block's face */
  T.mtXLim = (S, zg) => (S > 0 ? T.flankInX(1, TK.TRUN.z + zg) - 0.012 : 9);
  /** height of the beak core's top at z (turret frame): CORE_YT at its front face, rising 25 deg back to the roof */
  T.coreTopY = (z) => Math.min(T.YROOF, T.CORE_YT + Math.max(0, T.COLLAR_Z - z) * Math.tan(25 * DEG));
  T.CORE_Z60 = T.COLLAR_Z - (T.YROOF - T.CORE_YT) / Math.tan(25 * DEG);
  /** [|x|, y] polygon clipped to f(p) >= v */
  T.cutPoly = (P, f, v) => { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], fa = f(a) - v, fb = f(b) - v;
    if (fa >= 0) o.push(a); if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return o; };
  /** z of the inner cheek block's lip line at |x| (y is ignored): frontal out to FLANK_XK, then the diagonal face on to the ledge corner A */
  T.flankFront = (x, y) => (x <= T.FLANK_XK ? T.FLANK_ZF : T.FLANK_ZF + (x - T.FLANK_XK) * (A.z - T.FLANK_ZF) / (-A.x - T.FLANK_XK));
  /** height of the inner block's front top edge at |x|: level with the wing's lip band all the way out to A (photos 066 / 2612: one lip line) */
  T.flankTopY = (x) => T.FLANK_Y;
  /** |x| of the inner block's inner face at z (S = +1 right, -1 left): the left face is the plane x = FLANK_XI, the right one slants out from
      FLANK_XI at the rear corner (z 0.57) to FLANK_XIR at the lip, clear of the wide right shield half (the beak core follows it) */
  T.flankInX = (S, z) => (S > 0 ? T.FLANK_XI + Math.max(0, z - 0.57) * (T.FLANK_XIR - T.FLANK_XI) / (T.FLANK_ZF - 0.57) : T.FLANK_XI);
  /* the cut-back face under the lip: the diagonal part's inward normal (plan, [|x|, z]), its depth FLANK_D at the ring plane (chosen so that
     its bottom line ends exactly on the wing's own undercut foot U_A) and the foot of the kink line between the frontal and diagonal faces */
  {
    const dx = -A.x - T.FLANK_XK, dz = A.z - T.FLANK_ZF, L = Math.hypot(dx, dz), d2 = [dx / L, dz / L], n2 = [dz / L, -dx / L];
    T.FLANK_N2 = n2;
    T.FLANK_D = (Math.abs(T.U_A.x) - Math.abs(A.x)) * n2[0] + (T.U_A.z - A.z) * n2[1];
    const s = -T.FLANK_D * (1 + n2[1]) / d2[1];
    T.FLANK_GK = [T.FLANK_XK + T.FLANK_D * n2[0] + s * d2[0], T.FLANK_ZF - T.FLANK_D];
  }
  /** mirror helper: S = +1 right side (spec values), -1 left side */
  T.m = (v, S) => tuV(v.x * S, v.y, v.z);
  // wing ramp normals (right side, outward / up)
  const nrm = (a, b, c) => { const n = new Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize(); return n.y < 0 ? n.negate() : n; };
  T.N_ROW1 = nrm(A, B, T.R1_A); T.N_ROW2 = nrm(T.R1_A, T.R1_B, T.R2_A);
  // upper side wall outward normal (right side)
  T.N_WALL = new Vector3().crossVectors(tuV(-0.995, YL, -3.03).sub(B), T.ROOF_PT.clone().sub(B)).normalize();
  if (T.N_WALL.x > 0) T.N_WALL.negate();
  T.N_LOW = new Vector3().crossVectors(tuV(-0.805, 0, -3.03).sub(B), tuV(-0.995, YL, -3.03).sub(B)).normalize();
  if (T.N_LOW.x > 0) T.N_LOW.negate();
  return T;
})();

/* ERA tile table (SPEC D.1, right wing): centre on the ramp, w along the ledge, l down-slope, t thickness */
const TU_TILES_R = [
  { row: 1, i: 0, c: [-0.992, 0.350, 0.820], l: 0.456 }, { row: 1, i: 1, c: [-1.161, 0.350, 0.614], l: 0.456 },
  { row: 1, i: 2, c: [-1.331, 0.350, 0.408], l: 0.456 }, { row: 1, i: 3, c: [-1.500, 0.350, 0.202], l: 0.456 },
  { row: 2, i: 0, c: [-0.612, 0.538, 0.507], l: 0.481 }, { row: 2, i: 1, c: [-0.781, 0.538, 0.301], l: 0.481 },
  { row: 2, i: 2, c: [-0.950, 0.538, 0.095], l: 0.481 }, { row: 2, i: 3, c: [-1.119, 0.538, -0.111], l: 0.481 }
];
const TU_TILE_W = 0.253,   // 0.0135 gaps (photos T-90M_01/_05)
     TU_TILE_T = [0, 0.080, 0.045], TU_TILE_GAP = [0, 0.010, 0.040];   // per row: cassette thickness (row 1 thick boxes, row 2 plates) / gap (row 2 on visible spring posts)

/* ------------------------------ helpers ------------------------------ */
/** plates on every outward face of a convex hull (hollow welded box).  faceSpec(n, poly) -> null (skip) or {id, cn, t, ...} */
const tuBasketArmour = false;   // integrator: the stowage basket (perforated 3 mm sheet + rope) is NOT armour: with these thin skins HE "penetrated" it and blew up the engine room (QA finding F3)
function tuHullPlates(S, pts, faceSpec, base) {
  const hull = makeSolidFromPoints({ id: 'tu_tmp', pts, noVisual: true });
  for (const f of hull.faces) {
    const n = hull.planes[f.plane].n;
    const o = faceSpec(n, f.poly); if (!o) continue;
    S.push(makePlate(Object.assign({ part: 'turret', normal: n.clone(), pts: f.poly.map(p => p.clone()) }, base, o)));
  }
}

function buildTurretSolids(S) {
  const P = tuV, T = TU;
  const add = (o) => { const s = makePlate(Object.assign({ part: 'turret', ref: TK.TUR_REF }, o)); S.push(s); return s; };
  const addPts = (o) => { const s = makeSolidFromPoints(Object.assign({ part: 'turret' }, o)); S.push(s); return s; };

  for (const S_ of [1, -1]) {
    const m = (v) => T.m(v, S_), sd = S_ > 0 ? 'R' : 'L', side = S_ > 0 ? '右' : '左';
    const A = m(T.A), B = m(T.B);
    const wpm = (E, n, y) => m(T.wp(E, n, y));

    /* ---- wing (cheek array): two convex composite solids.  q is low because the geometric depth (0.97 m) includes the cassette
           and air gaps of the array; LOS x q gives ~0.9-1.1 m RHA KE / ~1.5 m CE for a frontal hit (SPEC F). ---- */
    const yK = T.PROF[2][1];                                    // height of the row-1 / row-2 kink
    addPts({ id: 'tu_wing1_' + sd, cn: side + '翼复合装甲 (前坡)', type: 'composite', group: 'turretFront', t: 500, q: 0.9, qce: 1.35, floorY: 0,
      normal: m(T.N_ROW1), pts: [T.A, T.B].flatMap(E => [wpm(E, 0.34, 0), wpm(E, 0, T.YLEDGE), wpm(E, 0.47, yK), wpm(E, 0.47, 0)]) });
    addPts({ id: 'tu_wing2_' + sd, cn: side + '翼复合装甲 (后坡)', type: 'composite', group: 'turretFront', t: 500, q: 0.9, qce: 1.35, floorY: 0,
      normal: m(T.N_ROW2), pts: [T.A, T.B].flatMap(E => [wpm(E, 0.47, 0), wpm(E, 0.47, yK), wpm(E, 0.97, T.PROF[3][1]), wpm(E, 0.97, 0)]) });
    /* step face from the top of the tile ramp up to the roof plateau, along the wing's rear-inner boundary R2_A -> R2_B (photo T-90M_06) */
    add({ id: 'tu_wstep_' + sd, cn: side + '翼后台阶板', t: 30, group: 'turretFront', normal: m(T.NIN).negate(),
      pts: [m(T.R2_A), m(T.R2_B), m(T.R2T_B), m(T.R2T_A)] });

    /* ---- inner cheek block (between the shield and the wing's ledge corner A): hollow plate box on the convex hull.  Front = the two
           inner lip segments (frontal beside the shield, diagonal on to A): a short vertical lip band carrying the wing's lip line in to the
           shield, below it a face cut back to the ring plane like the wing's undercut (2026-12-06 review: "<" in side view, nothing vertical
           under the lip); top = ramp rising back to the roof; one narrow Relikt cassette on its frontal part (below), pod on the diagonal. ---- */
    {
      const X = (ax) => -ax * S_, ZF = T.FLANK_ZF, XK = T.FLANK_XK, FY = T.FLANK_Y, YB = T.YLEDGE;
      const xiF = T.flankInX(S_, ZF), zG = ZF - T.FLANK_D, xiG = T.flankInX(S_, zG);
      const pts = [P(X(xiF), FY, ZF), P(X(xiF), YB, ZF), P(X(XK), FY, ZF), P(X(XK), YB, ZF), P(A.x, FY, A.z), A.clone(),   // lip band
        P(X(xiG), 0, zG), P(X(T.FLANK_GK[0]), 0, T.FLANK_GK[1]), m(T.U_A),                                                   // foot of the cut-back face
        m(T.R1_A), m(T.R2T_A), m(T.I_A), P(X(T.FLANK_XI), 0, 0.57), P(X(T.FLANK_XI), 0.60, 0.57)];
      const wingN = m(T.EAB);                                  // hull face lying on the wing's end plane (points into the wing)
      tuHullPlates(S, pts, (n, poly) => {
        if (n.dot(wingN) > 0.99) return { id: 'tu_flank_end_' + sd, cn: side + '翼内端板', t: 20, group: 'turretFront' };   // against the wing's end
        if (n.x * -S_ < -0.98) return { id: 'tu_flank_in_' + sd, cn: side + '炮盾侧内板', t: 40, group: 'turretFront' };   // shield / core side (the right one slants 8 deg)
        if (n.y < -0.9) return null;                          // ring plane
        if (n.z < -0.3 && Math.abs(n.y) < 0.5) return null;   // rear (interior)
        const dg = Math.abs(n.x) > 0.2, D = dg ? 'D_' : '_';  // frontal / diagonal segment
        if (n.z > 0.7 && Math.abs(n.y) < 0.3) return { id: 'tu_flank_front' + D + sd, cn: side + (dg ? '侧前斜护板' : '侧前护板'), t: 150, q: 1.2, qce: 1.5, type: 'composite', group: 'turretFront' };
        if (n.y < -0.3 && n.z > 0.3) return { id: 'tu_flank_under' + D + sd, cn: side + (dg ? '侧前斜下护板' : '侧前下护板'), t: 100, q: 1.2, qce: 1.5, type: 'composite', group: 'turretFront' };   // cut back ~53 deg: ~165 mm LOS
        const k = n.y > 0 ? 'up' : 'lo';
        return { id: 'tu_flank_' + k + '_' + sd + '_' + Math.round((n.x + 2) * 100) + '_' + Math.round((n.z + 2) * 100), cn: side + (n.y > 0 ? '前楔顶板' : '前楔下板'), t: n.y > 0 ? 60 : 80, group: 'turretFront' };
      }, {});
      /* narrow Relikt cassette on the frontal part of the ramp beside the shield (photos T-90M_01 / 2612: the grit box on the inner lip
         segment, wider on the left where the shield half is narrow) */
      const E = T.FLANK_ERA, ax = (xiF + XK) / 2, w = XK - xiF - 0.03, zf = T.flankFront(ax), along = P(-S_, 0, 0);
      const ramp = S.filter(q => q.id.startsWith('tu_flank_up_' + sd));
      const hitAt = (dz) => { let best = null; const o = P(X(ax), 3, zf - dz);
        for (const q of ramp) { const r = q.rayLocal(o, P(0, -1, 0), 5); if (r && (!best || r.t0 < best.t0)) best = r; }
        return best ? o.clone().setY(3 - best.t0) : null; };
      const p0 = hitAt(0.035), p1 = hitAt(0.035 + E.l * 0.8);
      if (p0 && p1) {
        const uy = p1.clone().sub(p0).normalize(), n = new Vector3().crossVectors(along, uy).normalize(); if (n.y < 0) n.negate();
        const ux = new Vector3().crossVectors(uy, n).normalize();
        const c = p0.clone().addScaledVector(uy, E.l / 2).addScaledVector(n, E.t + 0.008);       // outer face centre (the brick is extruded inwards by t)
        makeEraBrick(S, 'tu_era_' + sd + '0f', 'turret', c, ux, uy, n, w, E.l, E.t, { style: 'tuTile1', cn: side + '翼内端 Relikt 反应装甲' });
      }
    }

    /* ---- gun mantlet half (part 'gun', GUN frame - it elevates with the gun): front plate = the "<" (upper facet + lower facet, nose line at
           bore height) with a plane back face, + rear block behind it outboard of the gun-ring cavity, back to MT.ZB.  The right half's back /
           block stop at MT.XBR, clear of the right inner cheek block's slanted inner face at every elevation (-6 ... +14 deg). ---- */
    {
      const M = T.MT, ol = M.OUT[sd], X = (ax) => -ax * S_, xo = ol[0][0], xb = S_ > 0 ? M.XBR : xo;
      const xn = M.XI + (M.HT - M.Y0) / (M.HT - ol[2][1]) * (ol[2][0] - M.XI);        // the inner edge's |x| at the nose (y Y0)
      const plate = [];
      for (const [ax, y] of [...ol, [xo, M.Y0], [xn, M.Y0]]) plate.push(P(X(ax), y, T.mtFront(ax, y)));
      for (const [ax, y] of ol) { const a = Math.min(ax, xb, T.mtXLim(S_, T.mtBack(ax, y))); plate.push(P(X(a), y, T.mtBack(a, y))); }
      const nF = P(-M.SW * S_, 0, 1).normalize();                                        // looks forward and a little outward
      S.push(makeSolidFromPoints({ id: 'mantlet_beak_' + sd, cn: side + '炮盾', part: 'gun', type: 'composite', group: 'turretFront', t: 75, q: 1.0, qce: 1.3, normal: nF, pts: plate }));
      const blk = [];
      for (const [ax, y] of T.cutPoly(T.cutPoly(T.cutPoly(ol, p => p[0], M.XCAV), p => -p[0], -(xb - 0.005)), p => p[1], M.YB)) {
        const zb = T.mtBack(ax, y) - 0.002;
        blk.push(P(X(Math.min(ax, T.mtXLim(S_, M.ZB))), y, M.ZB));                       // the right block's outer face slants with the inner block's
        if (zb > M.ZB + 0.01) blk.push(P(X(Math.min(ax, T.mtXLim(S_, zb))), y, zb));
      }
      S.push(makeSolidFromPoints({ id: 'mantlet_beakB_' + sd, cn: side + '炮盾 (后部楔块)', part: 'gun', type: 'composite', group: 'turretFront', t: 250, q: 0.55, qce: 0.85, normal: nF, pts: blk }));
    }

    /* ---- wing front lip band: 3 bolted plates per wing, from the row-1 tile fronts (flush with their tops) sloping ~40 deg down / forward
           (photos T-90M_01 / _22 / _23, 061, 2610, 066); the net hangs from its lower edge ---- */
    {
      const eab = m(T.EAB), nin = m(T.NIN), L = 1.066, gap = 0.006;
      const q = (s, n, y) => A.clone().addScaledVector(eab, s).addScaledVector(nin, n).setY(y);
      const nrmB = nin.clone().multiplyScalar(-(T.LIP_TOP - T.LIP_Y)).add(P(0, 0.005 - T.LIP_N, 0)).normalize();   // faces forward-outward and up
      for (let k = 0; k < 3; k++) {
        const s0 = k * L / 3 + (k ? gap : 0), s1 = (k + 1) * L / 3 - (k < 2 ? gap : 0);
        add({ id: 'tu_lip_' + sd + k, cn: side + '翼前缘护板', t: 15, group: 'turretFront', normal: nrmB,
          pts: [q(s0, 0.005, T.LIP_TOP), q(s1, 0.005, T.LIP_TOP), q(s1, T.LIP_N, T.LIP_Y), q(s0, T.LIP_N, T.LIP_Y)] });
      }
    }

    /* ---- side walls ---- */
    const ROOF_PT = m(T.ROOF_PT), LR = P(-0.995 * S_, T.YLEDGE, T.ZREAR), RR = P(-0.589 * S_, 0.60, T.ZREAR_ROOF), FR = P(-0.805 * S_, 0, T.ZREAR);
    add({ id: 'tu_wall_up_' + sd, cn: side + '侧装甲 (上)', t: 80, group: 'turretSide', normal: m(T.N_WALL), pts: [B, ROOF_PT, RR, LR] }).decalOffset = 0.046;   // tactical-number decal sits on the ERA cover panels while ERA is on (see buildMarkings / refreshToggles)
    add({ id: 'tu_wall_lo_' + sd, cn: side + '侧装甲 (下)', t: 70, group: 'turretSide', normal: m(T.N_LOW), pts: [B, LR, FR, P(-1.533 * S_, 0, 0.057)] });
    // wing rear step (vertical, faces forward along -EAB) between the tiles and the side wall top, + sliver below the ledge
    const nStep = m(T.EAB).negate();
    add({ id: 'tu_step1_' + sd, cn: side + '翼后端板', t: 80, group: 'turretSide', normal: nStep, pts: [B, ROOF_PT, m(T.R1_B)] });
    add({ id: 'tu_step2_' + sd, cn: side + '翼后端板', t: 80, group: 'turretSide', normal: nStep, pts: [ROOF_PT, m(T.R2T_B), m(T.R2_B), m(T.R1_B)] });
    add({ id: 'tu_step3_' + sd, cn: side + '翼后端板', t: 20, group: 'turretSide', normal: nStep, pts: [B, P(-1.533 * S_, 0, 0.057), m(T.U_B)] });

    /* ---- roof side triangle behind the wing notch ---- */
    add({ id: 'tu_roof_tri_' + sd, cn: side + '炮塔顶甲 (翼后)', t: 45, group: 'roof', normal: P(0, 1, 0),
      pts: [m(T.R2T_B), ROOF_PT, P(-T.roofX(-0.368) * S_, 0.60, -0.368)] });

    /* ---- Relikt tiles (4 + 4 per wing) ---- */
    for (const tl of TU_TILES_R) {
      const n = m(tl.row === 1 ? T.N_ROW1 : T.N_ROW2);
      const E0 = tl.row === 1 ? A : m(T.R1_A), E1 = tl.row === 1 ? m(T.R1_A) : m(T.R2_A);
      const uy = E1.clone().sub(E0).normalize();
      const ux = new Vector3().crossVectors(uy, n).normalize();
      let c = m(P(tl.c[0], tl.c[1], tl.c[2]));
      c.addScaledVector(n, -c.clone().sub(E0).dot(n));                // exactly on the ramp
      const cO = c.clone().addScaledVector(n, TU_TILE_T[tl.row] + TU_TILE_GAP[tl.row]);
      // style: clipped front-inner corner on the innermost row-2 tile (photos T-90M_01/_05); the clip side depends on the handedness of ux
      let style = 'tuTile' + tl.row;
      if (tl.row === 2 && tl.i === 0) style = ux.dot(A.clone().sub(c)) > 0 ? 'tuTileClipP' : 'tuTileClipN';
      makeEraBrick(S, 'tu_era_' + sd + tl.row + tl.i, 'turret', cO, ux, uy, n, TU_TILE_W, tl.l, TU_TILE_T[tl.row], { style, cn: side + '翼 Relikt 反应装甲' });
    }

    /* ---- side-wall Relikt cover panels (5 per side): 4 rectangles + the trapezoid at the front ---- */
    {
      const n = m(T.N_WALL);
      const along = P(-(T.ledgeX(-1) - T.ledgeX(0)) * S_, 0, -1).normalize().negate();   // horizontal, pointing forward along the wall
      const ux = along.clone(), uy = new Vector3().crossVectors(n, ux).normalize();
      if (uy.y < 0) { ux.negate(); uy.negate(); }
      // the panels fill the upper wall from the top of the ledge flange to just under the roof edge (photos 065 / 2610 / T-90M_19)
      const PT = 0.04, y0p = T.PANEL_Y0 + 0.004, y1p = T.YROOF - 0.012, yc = (y0p + y1p) / 2, H = (y1p - y0p) / uy.y;
      const wallPt = (y, z) => P(-T.wallX(y, z) * S_, y, z);
      T.SIDE_PANEL_Z.forEach((zc, i) => {
        const c = wallPt(yc, zc).addScaledVector(n, PT);
        makeEraBrick(S, 'tu_erap_' + sd + i, 'turret', c, ux, uy, n, 0.45, H, PT, { style: 'tuPanel', cn: side + '侧 Relikt 盖板' });
      });
      // front trapezoid: from z -0.215 (behind the 4th panel) forward to the slanted wall front edge B -> ROOF_PT; the slanted edge is read off
      // that line in the panel's own frame (T.TRAP, used by tuPanelGeo in 41c)
      const zc = -0.013, c0 = wallPt(yc, zc), c = c0.clone().addScaledVector(n, PT);
      const loc = (p) => { const d = p.clone().sub(c0); return [d.dot(ux), d.dot(uy)]; };
      const [bu, bv] = loc(B), [ru, rv] = loc(ROOF_PT), sg = ux.z > 0 ? 1 : -1;
      const uAt = (v) => sg * (bu + (ru - bu) * (v - bv) / (rv - bv)) - 0.012;
      T.TRAP = { xb: uAt(-H / 2), xt: uAt(H / 2) };
      makeEraBrick(S, 'tu_erap_' + sd + '4', 'turret', c, ux, uy, n, 0.40, H, PT, { style: ux.z > 0 ? 'tuPanelTrapF' : 'tuPanelTrapB', cn: side + '侧 Relikt 盖板' });
    }

    /* ---- basket skin (thin, not drawn: the perforated sheet is a detail) ---- */
    {
      const zf = T.BASKET_ZF, zr = -2.93, y0 = T.BASKET_Y0, y1 = T.BASKET_Y1;
      const xo = (z) => T.ledgeX(z) + 0.02;
      if (tuBasketArmour) add({ id: 'tu_basket_side_' + sd, cn: side + '侧储物筐', t: 3, type: 'thin', group: 'turretSide', noVisual: true, normal: P(-S_, 0, 0),
        pts: [P(-xo(zf) * S_, y0, zf), P(-xo(zr) * S_, y0, zr), P(-xo(zr) * S_, y1, zr), P(-xo(zf) * S_, y1, zf)] });
    }
  }

  /* ---- beak core (the embrasure's back wall between the inner cheek blocks, x +-0.29 - the right side follows the right block's slanted
         inner face): front face = collar seat land at z = COLLAR_Z, y 0.03 ... CORE_YT, far enough back that the gun mantlet's rear blocks
         clear it over the whole elevation range; top rising 25 deg back to the roof (T.coreTopY) ---- */
  {
    const zc = T.COLLAR_Z, pts = [];
    for (const S_ of [1, -1]) {
      const sx = (z) => -T.flankInX(S_, z) * S_;
      pts.push(P(sx(0.57), 0.60, 0.57), P(sx(0.57), 0.03, 0.57), P(sx(T.CORE_Z60), 0.60, T.CORE_Z60), P(sx(zc), T.coreTopY(zc), zc), P(sx(zc), 0.03, zc));
    }
    addPts({ id: 'mantlet_core', cn: '炮盾 (炮管通道)', type: 'composite', group: 'turretFront', t: 200, q: 0.35, qce: 0.5, floorY: 0, normal: P(0, 0, 1), pts });
  }

  /* ---- roof plateau (y 0.60): front, middle, hatch plates C13, rear plates ---- */
  const Y = T.YROOF;
  const wingInX = (z) => 0.34 + (0.456 - z) * (0.677 / 0.824);     // inner top edge of the wing (row 2), absolute x
  const sym = (list) => list.concat(list.slice().reverse().map(([x, z]) => [-x, z]));
  const roof = (id, cn, t, half) => add({ id, cn, t, group: 'roof', normal: P(0, 1, 0), pts: sym(half).map(([x, z]) => P(x, Y, z)) });
  roof('tu_roof_front', '炮塔顶甲 (前)', 60, [[-0.29, 0.57], [-0.34, 0.456], [-0.34, 0.01]]);   // convex centre part (the old hexagon was concave at x +-0.34 -> holes)
  for (const S_ of [1, -1]) add({ id: 'tu_roof_fs' + (S_ > 0 ? 'R' : 'L'), cn: '炮塔顶甲 (前侧)', t: 60, group: 'roof', normal: P(0, 1, 0),
    pts: [P(-0.34 * S_, Y, 0.456), P(-wingInX(0.01) * S_, Y, 0.01), P(-0.34 * S_, Y, 0.01)] });
  roof('tu_roof_mid', '炮塔顶甲 (中)', 45, [[-wingInX(0.01), 0.01], [-1.017, -0.368]]);
  const rx = (z) => T.roofX(z);
  roof('tu_roof_a', '炮塔顶甲 (舱口区)', 45, [[-rx(-0.368), -0.368], [-rx(-1.05), -1.05]]);
  roof('tu_roof_b', '炮塔顶甲 (中后)', 40, [[-rx(-1.05), -1.05], [-rx(-1.60), -1.60]]);
  for (const S_ of [1, -1]) {
    const sd = S_ > 0 ? 'R' : 'L';
    add({ id: 'tu_roof_c' + sd, cn: '炮塔顶甲 (后)', t: 40, group: 'roof', normal: P(0, 1, 0),
      pts: [P(0, Y, -1.60), P(-rx(-1.60) * S_, Y, -1.60), P(-rx(-2.93) * S_, Y, -2.93), P(0, Y, -2.93)] });
    // C13 hatch plates (raised, bolted), x 0 ... 0.29, z 0.01 ... -0.51
    add({ id: 'tu_hatchplate_' + sd, cn: '前顶装填口盖板', t: 30, group: 'roof', normal: P(0, 1, 0),
      pts: [P(0, T.YHATCH, 0.01), P(-0.285 * S_, T.YHATCH, 0.01), P(-0.285 * S_, T.YHATCH, -0.51), P(0, T.YHATCH, -0.51)] });
  }

  /* ---- rear wall + bustle floor ---- */
  add({ id: 'tu_rear_up', cn: '炮塔尾甲 (上)', t: 50, group: 'rear', normal: P(0, 0.26, -1),
    pts: [P(0.589, Y, -2.93), P(-0.589, Y, -2.93), P(-0.995, T.YLEDGE, -3.03), P(0.995, T.YLEDGE, -3.03)] });
  add({ id: 'tu_rear_lo', cn: '炮塔尾甲 (下)', t: 50, group: 'rear', normal: P(0, 0, -1),
    pts: [P(0.995, T.YLEDGE, -3.03), P(-0.995, T.YLEDGE, -3.03), P(-0.805, 0, -3.03), P(0.805, 0, -3.03)] });
  add({ id: 'tu_floor', cn: '炮塔尾舱底板', t: 20, group: 'floor', normal: P(0, -1, 0),
    pts: [P(T.ringX(-0.95), 0, -0.95), P(-T.ringX(-0.95), 0, -0.95), P(-0.805, 0, -3.03), P(0.805, 0, -3.03)].map(p => p.setY(0.0)) });

  /* ---- basket rear skin ---- */
  if (tuBasketArmour) add({ id: 'tu_basket_rear', cn: '尾部储物筐', t: 3, type: 'thin', group: 'rear', noVisual: true, normal: P(0, 0, -1),
    pts: [P(1.0, T.BASKET_Y0, T.BASKET_ZR), P(-1.0, T.BASKET_Y0, T.BASKET_ZR), P(-0.9, T.BASKET_Y1, T.BASKET_ZR), P(0.9, T.BASKET_Y1, T.BASKET_ZR)] });
}

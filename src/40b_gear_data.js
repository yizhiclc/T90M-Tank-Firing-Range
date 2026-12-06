'use strict';
/* ============================================================================
   40b_gear_data.js : RUNNING-GEAR datums, track path, ballistic layers + SIDE SCREENS   [OWNER: running-gear builder, prefix gr]
   Contract: function buildGearSolids(S) pushes Solid objects (part:'hull') into S.
   * track/wheel layer: a thin 'soft' plate per side (noVisual) on the outer face of the track envelope.
   * side screens: 6 panels per side, each = rigid steel upper plate (y 1.01 .. 1.335, drawn by buildTank with the paint shader)
     + rubber-fabric lower plate (V lower edge; noVisual here, drawn darker by buildSkirtRails from the same solid) ;
     rear section z -1.206 .. -3.64 = solid backing screen (visible plate) + horizontal-bar slat grille (noVisual plate, bars drawn
     in buildSkirtRails).  All flagged s.skirt = true, s.disabled = true (setSkirts() toggles them).
   Numbers: reference/MASTER.md + reference/hull/SPEC_HULL.md section D / D1 (hull frame, left side x > 0, right side mirrored).
   ============================================================================ */
const GR = {
  X: 1.437,                                   // track / wheel centre plane
  wheelZ: [2.092, 1.320, 0.539, -0.248, -1.030, -1.806], wheelY: 0.413, wheelR: 0.36,
  idler: { z: 2.84, y: 0.79, r: 0.275 },
  spr: { z: -2.569, y: 0.767, rp: 0.308, rTip: 0.335, teeth: 14 },
  rollerZ: [1.32, -0.25, -1.81], rollerY: 0.96, rollerR: 0.11,
  // track: pin line offsets (outer = ground face, inner = wheel face); half width of the shoe plates / over the end connectors
  tOut: 0.030, tIn: 0.025, halfW: 0.29, halfWC: 0.32, links: 97,
  // side screens
  skX: 1.80, skZ: [2.574, 1.949, 1.311, 0.672, 0.024, -0.620, -1.206], skTop: 1.335, skTop0: 1.225, skSeam: 1.01,
  skLowDiv: 0.48, skLowMid: 0.38, skP1Low: [[2.588, 0.653], [1.949, 0.496]], skGap: 0.003,
  rubX: 1.786,                                // outer face of the rubber lower part (slightly behind the steel plate)
  // rear slat (bar armour) section: outline [z, y] (SPEC D1), bar plane x, backing screen outer face x
  slat: [[-1.206, 1.335], [-2.50, 1.335], [-2.50, 1.385], [-3.64, 1.385], [-3.64, 1.03], [-3.36, 0.80], [-3.03, 0.83], [-2.36, 0.85], [-1.206, 0.48]],
  // backX: outer face of the backing screen (10 mm plate inwards) - clear of the track's end-connector nuts (x 1.766), was 1.762 (cut through them)
  slatX: 1.84, backX: 1.785, flap: { z0: -1.53, z1: -1.98, y0: 0.98, y1: 1.30 },
  // photos 2397 / 2401: LEFT bars end at z -3.10 (then a plain box face with 2 clamp lugs); RIGHT bars end at z -2.50 (then a solid flared mudguard over the sprocket, no flap)
  barEnd: { L: -3.10, R: -2.50 }, plainX: 1.82,
  slatRibs: { L: [-1.206, -1.50, -1.99, -2.50, -3.10], R: [-1.206, -1.85, -2.50] },
  mudProf: [[1.680, 1.385], [1.705, 1.24], [1.766, 1.13], [1.795, 0.98], [1.806, 0.80]],   // right mudguard cross-section [x, y] (flares out at the bottom)
  frontLeave: { z: 2.27 },                 // track leaves the ground here and climbs straight (~35 deg) to the idler (SPEC D)
  sag: 0.016
};

/** skirt panel i (0..5): outline polygons [z,y] of the steel upper part and the rubber lower part (gap-trimmed). */
function grPanelOutline(i) {
  const za = GR.skZ[i] - (i === 0 ? 0 : GR.skGap), zb = GR.skZ[i + 1] + GR.skGap, ys = GR.skSeam;
  if (i === 0) {
    // front edge leans: (2.574,1.225) -> (2.588,0.653); top follows the sloping fender up to 1.335 at z 1.949
    const fz = (y) => 2.574 + (2.588 - 2.574) * (1.225 - y) / (1.225 - 0.653);
    const upper = [[GR.skZ[0], GR.skTop0], [zb, GR.skTop], [zb, ys], [fz(ys), ys]];
    const lower = [[fz(ys), ys], [zb, ys], [zb, 0.496 + (0.653 - 0.496) * (zb - 1.949) / (2.588 - 1.949)], [2.588, 0.653]];
    return { upper, lower };
  }
  const zm = (GR.skZ[i] + GR.skZ[i + 1]) / 2;
  const low = (z) => { const k = Math.abs(z - zm) / ((GR.skZ[i] - GR.skZ[i + 1]) / 2); return GR.skLowMid + (GR.skLowDiv - GR.skLowMid) * k; };
  return { upper: [[za, GR.skTop], [zb, GR.skTop], [zb, ys], [za, ys]], lower: [[za, ys], [zb, ys], [zb, low(zb)], [zm, GR.skLowMid], [za, low(za)]] };
}

/** y of the slat-section lower edge at z (piecewise linear along GR.slat lower chain). */
function grSlatLow(z) {
  const ch = [[-1.206, 0.48], [-2.36, 0.85], [-3.03, 0.83], [-3.36, 0.80], [-3.64, 1.03]];
  for (let i = 0; i < ch.length - 1; i++) { const a = ch[i], b = ch[i + 1]; if (z <= a[0] + 1e-9 && z >= b[0] - 1e-9) return a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]); }
  return z > -1.206 ? 0.48 : 1.03;
}
const grSlatTop = (z) => (z > -2.50 ? 1.335 : 1.385);

/** Track belt (pin line) around wheels, idler, return rollers and sprocket, counter-clockwise in the (z right, y up) plane
    (lower run runs forward).  Returns {len, at(s) -> {z, y, tz, ty}, segs}.  Pure geometry, shared by data + build files. */
function grTrackPath() {
  if (GR._path) return GR._path;
  const C = [];
  C.push({ z: GR.spr.z, y: GR.spr.y, r: GR.spr.rp });                                             // sprocket (rear)
  for (let i = GR.wheelZ.length - 1; i >= 0; i--) C.push({ z: GR.wheelZ[i], y: GR.wheelY, r: GR.wheelY - GR.tOut });   // wheels 6 .. 1
  C.push({ z: GR.frontLeave.z, y: GR.tOut, r: 0 });                                                // ground leave point (front climb ~35 deg)
  const iIdler = C.length;
  C.push({ z: GR.idler.z, y: GR.idler.y, r: GR.idler.r + GR.tIn });                               // idler (front)
  for (const z of GR.rollerZ) C.push({ z, y: GR.rollerY, r: GR.rollerR + GR.tIn });                // return rollers front -> rear
  const n = C.length, tan = [];
  for (let i = 0; i < n; i++) {
    const a = C[i], b = C[(i + 1) % n], dz = b.z - a.z, dy = b.y - a.y, L = Math.hypot(dz, dy);
    const th = Math.atan2(dy, dz), al = th - Math.acos((a.r - b.r) / L);
    const nz = Math.cos(al), ny = Math.sin(al);
    tan.push({ p0: [a.z + a.r * nz, a.y + a.r * ny], p1: [b.z + b.r * nz, b.y + b.r * ny], al });
  }
  const segs = [];
  for (let i = 0; i < n; i++) {
    const t = tan[i], next = tan[(i + 1) % n], c = C[(i + 1) % n];
    const sl = Math.hypot(t.p1[0] - t.p0[0], t.p1[1] - t.p0[1]);
    const sag = i >= iIdler ? GR.sag * Math.min(1, sl / 1.5) : 0;      // slight sag of the upper run between rollers
    segs.push({ type: 'L', a: t.p0, b: t.p1, len: sl, sag });
    let a0 = t.al, a1 = next.al; while (a1 < a0 - 1e-9) a1 += TAU;
    segs.push({ type: 'A', c, a0, a1, len: c.r * (a1 - a0) });
  }
  let len = 0; for (const s of segs) { s.s0 = len; len += s.len; }
  const at = (s) => {
    s = ((s % len) + len) % len;
    let k = 0; while (k < segs.length - 1 && s > segs[k].s0 + segs[k].len) k++;
    const g = segs[k], u = g.len > 0 ? (s - g.s0) / g.len : 0;
    if (g.type === 'L') { const tz = (g.b[0] - g.a[0]) / (g.len || 1), ty = (g.b[1] - g.a[1]) / (g.len || 1); return { z: g.a[0] + (g.b[0] - g.a[0]) * u, y: g.a[1] + (g.b[1] - g.a[1]) * u - g.sag * Math.sin(PI * u), tz, ty }; }
    const a = g.a0 + (g.a1 - g.a0) * u;
    return { z: g.c.z + g.c.r * Math.cos(a), y: g.c.y + g.c.r * Math.sin(a), tz: -Math.sin(a), ty: Math.cos(a) };
  };
  GR._path = { len, at, segs, circles: C };
  return GR._path;
}

function buildGearSolids(S) {
  const P = (x, y, z) => new Vector3(x, y, z);
  const path = grTrackPath();
  /* --- running gear as METAL (it used to be one thin rubber-like sheet over the whole track loop, which every round went through as if it were not there):
         twin road wheels = two cast light-alloy discs + the steel hub drum between them, idler and sprocket = steel discs / gear rings + hub, track belt = one slab per
         straight run and a few chords around the idler, sprocket and wheels (steel links: a lattice, low quality factor along its thickness, but 0.58 m of it seen from
         the side).  All 'soft' (no armour hole of 74_damage_geo.js - the breakage of 75_breakage.js shows what happens to the wheel / link) but with the resistance of
         the metal.  Each wheel's solids belong to its attachment (gr_wheel_*, 75_breakage.js brRegisterGear): a wheel that is torn off no longer stops anything. --- */
  const gear = (o) => makePlate(Object.assign({ part: 'hull', kind: 'soft', group: 'gear', type: 'soft', noVisual: true, zim: false, noRico: true }, o));
  const disc = (sg, id, cn, z, y, r, hOut, t, q, qce, n = 16) => {      // polygon disc, axis X, outer face at axial offset hOut from the wheel plane (+ = outboard), t mm thick inwards
    const x = sg * (GR.X + hOut), pts = []; for (let k = 0; k < n; k++) { const a = (k + 0.5) / n * TAU; pts.push(P(x, y + Math.cos(a) * r, z + Math.sin(a) * r)); }
    return gear({ id, cn, t, q, qce, normal: P(sg, 0, 0), pts });
  };
  for (const sg of [1, -1]) {
    const id = sg > 0 ? 'L' : 'R', sn = sg > 0 ? '左' : '右';
    GR.wheelZ.forEach((z, i) => {
      const w = 'gr_wheel_' + id + (i + 1), cn = sn + ' ' + (i + 1) + ' 号负重轮', y = GR.wheelY;
      S.push(disc(sg, w + '_o', cn + ' (外轮盘)', z, y, 0.322, 0.200, 22, 0.40, 0.45));
      S.push(disc(sg, w + '_i', cn + ' (内轮盘)', z, y, 0.322, -0.178, 22, 0.40, 0.45));
      S.push(disc(sg, w + '_h', cn + ' (轮毂)', z, y, 0.120, 0.095, 190, 0.45, 0.50, 12));
    });
    const I = GR.idler, Sp = GR.spr;
    S.push(disc(sg, 'gr_idler_' + id + '_o', sn + '诱导轮 (外轮盘)', I.z, I.y, 0.275, 0.193, 30, 0.85, 0.85));
    S.push(disc(sg, 'gr_idler_' + id + '_i', sn + '诱导轮 (内轮盘)', I.z, I.y, 0.275, -0.077, 30, 0.85, 0.85));
    S.push(disc(sg, 'gr_idler_' + id + '_h', sn + '诱导轮 (轮毂)', I.z, I.y, 0.080, 0.245, 450, 0.80, 0.80, 12));
    S.push(disc(sg, 'gr_spr_' + id + '_o', sn + '主动轮 (外齿圈)', Sp.z, Sp.y, Sp.rTip, 0.181, 40, 0.75, 0.75));
    S.push(disc(sg, 'gr_spr_' + id + '_i', sn + '主动轮 (内齿圈)', Sp.z, Sp.y, Sp.rTip, -0.119, 40, 0.75, 0.75));
    S.push(disc(sg, 'gr_spr_' + id + '_h', sn + '主动轮 (轮毂)', Sp.z, Sp.y, 0.120, 0.150, 300, 0.60, 0.60, 12));
    // the belt: straight runs as slabs, arcs as chords (outer face = ground face of the links, 55 mm of link inwards)
    const runs = [];
    for (const g of path.segs) {
      if (g.type === 'L') { if (g.len > 0.02) runs.push([g.a, g.b]); continue; }
      const da = g.a1 - g.a0; if (g.len < 0.02) continue; const nC = Math.max(1, Math.ceil(da / 0.45));
      for (let k = 0; k < nC; k++) { const a0 = g.a0 + da * k / nC, a1 = g.a0 + da * (k + 1) / nC; runs.push([[g.c.z + g.c.r * Math.cos(a0), g.c.y + g.c.r * Math.sin(a0)], [g.c.z + g.c.r * Math.cos(a1), g.c.y + g.c.r * Math.sin(a1)]]); }
    }
    runs.forEach(([a, b], k) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), tz = (b[0] - a[0]) / L, ty = (b[1] - a[1]) / L, nz = ty, ny = -tz;        // outward normal of the CCW loop, (z, y)
      const o = GR.tOut, x0 = sg * (GR.X - GR.halfW), x1 = sg * (GR.X + GR.halfW);
      const A = [a[0] + nz * o, a[1] + ny * o], B = [b[0] + nz * o, b[1] + ny * o];
      S.push(gear({ id: 'gr_belt_' + id + k, cn: sn + '履带', t: (GR.tOut + GR.tIn) * 1000, q: 0.35, qce: 0.30, normal: P(0, ny, nz),
        pts: [P(x0, A[1], A[0]), P(x1, A[1], A[0]), P(x1, B[1], B[0]), P(x0, B[1], B[0])] }));
    });
  }

  /* --- side screens: 6 panels per side, steel upper + rubber-fabric lower part --- */
  for (const sg of [1, -1]) {
    const sd = sg > 0 ? 'L' : 'R', sn = sg > 0 ? '左' : '右';
    for (let i = 0; i < 6; i++) {
      const o = grPanelOutline(i);
      const up = makePlate({ id: 'gr_skirt_' + sd + (i + 1), cn: sn + '侧裙板 ' + (i + 1) + ' (钢)', t: 12, q: 1.0, group: 'skirt', part: 'hull', type: 'thin', kind: 'soft', normal: P(sg, 0, 0), zim: false,
        pts: o.upper.map(p => P(sg * GR.skX, p[1], p[0])) });
      up.skirt = true; up.disabled = true; S.push(up);
      const lo = makePlate({ id: 'gr_skirtR_' + sd + (i + 1), cn: sn + '侧裙板 ' + (i + 1) + ' (橡胶布)', t: 20, q: 0.25, qce: 0.4, group: 'skirt', part: 'hull', type: 'thin', kind: 'soft', normal: P(sg, 0, 0), zim: false, noVisual: true,
        pts: o.lower.map(p => P(sg * GR.rubX, p[1], p[0])) });
      lo.skirt = true; lo.disabled = true; lo.grRubber = true; S.push(lo);
    }
    /* rear section.  Zone A (bulkhead .. bar end): backing screen (visible) + bar grille (noVisual) in convex strips.
       LEFT zone B (-3.10 .. -3.64): plain box face flush with the bars.  RIGHT zone B (-2.50 .. -3.64): faceted flared mudguard. */
    const zEnd = GR.barEnd[sd];
    const cuts = [-1.206, -1.80, -2.36, -2.50, -3.03, -3.36, -3.64].filter(z => z > zEnd + 1e-6).concat([zEnd]);
    if (sd === 'L') {
      const cz = [-3.10, -3.36, -3.64];
      for (let k = 0; k < 2; k++) {
        const za = cz[k], zb = cz[k + 1], yt = 1.385;
        const pf = makePlate({ id: 'gr_boxside_L' + (k + 1), cn: '左后侧板 (储物箱侧)', t: 8, group: 'skirt', part: 'hull', type: 'thin', kind: 'soft', normal: P(1, 0, 0), zim: false,
          pts: [P(GR.plainX, yt, za), P(GR.plainX, yt, zb), P(GR.plainX, grSlatLow(zb), zb), P(GR.plainX, grSlatLow(za), za)] });
        pf.skirt = true; pf.disabled = true; S.push(pf);
      }
    } else {
      const mp = GR.mudProf;
      for (let k = 0; k < mp.length - 1; k++) {
        const [xa, ya] = mp[k], [xb, yb] = mp[k + 1];
        let poly2 = [[-2.50, ya], [-3.64, ya], [-3.64, yb], [-2.50, yb]];
        poly2 = grClip2(poly2, [-2.50, 0.846], [-3.36, 0.80]); poly2 = grClip2(poly2, [-3.36, 0.80], [-3.64, 1.03]);
        if (poly2.length < 3) continue;
        const xOf = (y) => xa + (xb - xa) * (y - ya) / (yb - ya);
        const mg = makePlate({ id: 'gr_mudguard_R' + (k + 1), cn: '右后挡泥板', t: 8, group: 'skirt', part: 'hull', type: 'thin', kind: 'soft', normal: P(-1, 0, 0), zim: false,
          pts: poly2.map(q => P(-xOf(q[1]), q[1], q[0])) });
        mg.skirt = true; mg.disabled = true; S.push(mg);
      }
    }
    for (let k = 0; k < cuts.length - 1; k++) {
      const za = cuts[k] - (k === 0 ? GR.skGap : 0), zb = cuts[k + 1], yt = grSlatTop((za + zb) / 2);
      const poly = (x) => [P(x, yt, za), P(x, yt, zb), P(x, grSlatLow(zb), zb), P(x, grSlatLow(za), za)];
      const bk = makePlate({ id: 'gr_screen_' + sd + (k + 1), cn: sn + '后侧防护板', t: 10, q: 1.0, group: 'skirt', part: 'hull', type: 'thin', kind: 'soft', normal: P(sg, 0, 0), zim: false, pts: poly(sg * GR.backX) });
      bk.skirt = true; bk.disabled = true; S.push(bk);
      const bars = makePlate({ id: 'gr_slat_' + sd + (k + 1), cn: sn + '格栅装甲 (栅条)', t: 25, q: 0.12, qce: 0.6, group: 'skirt', part: 'hull', type: 'thin', kind: 'soft', normal: P(sg, 0, 0), zim: false, noVisual: true, pts: poly(sg * (GR.slatX + 0.0125)) });
      bars.skirt = true; bars.disabled = true; S.push(bars);
    }
  }
}

/** clip polygon [[z,y]] to the region above the directed segment a->b (z decreasing): keep cross(b-a, p-a) <= 0 */
function grClip2(poly, a, b) {
  const out = [], f = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q);
    if (fp <= 1e-9) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}

/** 2D convex hull (monotone chain), points [a,b]; returns CCW list. */
function grConvexHull2(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  up.pop(); lo.pop(); return lo.concat(up);
}

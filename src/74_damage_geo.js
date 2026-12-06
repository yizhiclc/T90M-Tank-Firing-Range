'use strict';
/* ============================================================================
   74_damage_geo.js : REAL battle damage in the armour.            prefix dg / DG
   Two kinds of real hole, both see-through, lit, shadowed and X-rayed with the rest of the hull (the ballistic solids are untouched: the analysis still uses the intact plates):
     'mesh' - the plate that was hit gets a rebuilt mesh: a funnel and raised lip at the entrance, a torn bore through the whole thickness, bent-out petals at the exit (thin plates also get
              petals at the entrance); blind hits become real craters and ricochets real grooves.  Needs the rim of the hole to lie on the face (it may be slid a few cm to make it).
     'cut'  - everything else (the hole crosses a seam between plates, the part is round - barrel, fuel drums, cupola, remote-weapon-station base -, the face is too small ...): the hole is a
              straight, ragged cylinder (a "bore") through the vehicle.  Every patched material (paint, metal family, decals: 20_materials.js BORE_GLSL) discards the fragments inside the
              active bores, so the cylinder is cut through whatever surface it crosses, and a torn liner mesh (aFace 6) follows the walls of the material (plates: the first surface to the end of
              the slabs; round parts: between the outer and the inner surface).  Hollow round parts get a dark inner shell so you do not look straight through them.
   The decals of 72_damage_marks.js are draped over the new triangles (dmDrape) so paint flaking, soot and heat glow follow the real relief; on 'cut' holes the flat decals stay and are cut by the bore.
   Steep (grazing) hits: the bore is flattened across the plane of incidence (dgSquash), so its opening on the face stays a few radii long instead of radius / cos(obliquity); every liner
   line looks for its wall where it crosses the face.  Fittings (hatch lids, sights, boxes: plates without a mesh of their own): marks are moved onto and draped over their DRAWN triangles
   (dgVis grid, dgDrapeVisual, 73_aftermath.js afOnDrawn; no fake 3-D lips there) and the liner follows the drawn shape where it is one coherent body along the bore (dgVisAxis /
   dgVisWall; lines that disagree are dropped, below 60 % agreement the plate walls are used - several tubes side by side); when 75_breakage.js replaces a fitting by its wreck, the wreck
   carries the hole and that fitting's bore, liner and marks switch off (b.att / m.att vs BR.wreckedAtt).  Check: tools/graze_eval.js.
   Data flow:  simulateShot -> rep.dmg  ->  dgPlanShot(rep)  (per record: 'mesh' if it fits, else 'cut'; a through hole nobody can see from outside is skipped)  ->  dgAt(rep, T) swaps the plate
   geometry and opens the bores while the replay runs (and leaves them in place afterwards)  ->  dgFrame() uploads the active bores in world space every frame  ->  dgClear().
   ============================================================================ */
const DG = { ents: new Map(), seq: 0, maxPatches: 28, why: {}, hidden: [], bores: [], inner: new Map(), gone: [], goneNow: new Set() };     // gone: plates a blast blew away (hidden from their replay time on, disabled for later shots)
const _dgA = new Vector3(), _dgB = new Vector3(), _dgC = new Vector3(), _dgD = new Vector3();

/* ------------------------------ helpers ------------------------------ */
/** random periodic function of an angle: sum of cosines.  spec = [[harmonic, amplitude], ...] */
function dgHarm(rng, spec) {
  const H = spec.map(([k, a]) => [k, a * rng.range(0.55, 1.15), rng.range(0, TAU)]);
  return (th) => { let s = 0; for (const h of H) s += h[1] * Math.cos(h[0] * th + h[2]); return s; };
}
/** smooth curve through control points [[x, y], ...] (ascending x, Catmull-Rom tangents, clamped outside) */
function dgSpline(P, x) {
  const n = P.length; if (x <= P[0][0]) return P[0][1]; if (x >= P[n - 1][0]) return P[n - 1][1];
  let i = 0; while (i < n - 2 && x > P[i + 1][0]) i++;
  const x0 = P[i][0], x1 = P[i + 1][0], y0 = P[i][1], y1 = P[i + 1][1], h = x1 - x0, t = (x - x0) / h;
  const m0 = i > 0 ? (P[i + 1][1] - P[i - 1][1]) / (P[i + 1][0] - P[i - 1][0]) : (y1 - y0) / h;
  const m1 = i < n - 2 ? (P[i + 2][1] - P[i][1]) / (P[i + 2][0] - P[i][0]) : (y1 - y0) / h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m1;
}

/** vertex / triangle collector.  Triangles are re-oriented from the vertex normals, so builders do not have to care about winding. */
class DgMesh {
  constructor() { this.P = []; this.N = []; this.U = []; this.EA = []; this.EB = []; this.FK = []; this.AR = []; this.T = []; this.tag = []; }
  vert(p, n, uv, fk, ar, ea, eb) {
    const i = this.FK.length;
    this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.U.push(uv[0], uv[1]);
    this.EA.push(ea[0], ea[1], ea[2], ea[3]); this.EB.push(eb[0], eb[1], eb[2], eb[3]); this.FK.push(fk); this.AR.push(ar);
    return i;
  }
  tri(a, b, c, tag) { this.T.push(a, b, c); this.tag.push(tag === undefined ? -1 : tag); }
  /** snapshot / rollback: a patch whose builder throws leaves no half-built triangles behind */
  snap() { return [this.FK.length, this.T.length, this.tag.length]; }
  rollback(m) { const nv = m[0]; this.P.length = nv * 3; this.N.length = nv * 3; this.U.length = nv * 2; this.EA.length = nv * 4; this.EB.length = nv * 4; this.FK.length = nv; this.AR.length = nv; this.T.length = m[1]; this.tag.length = m[2]; }
  /** vertex of a plate face: same paint attributes as solidGeometry (edge distances for the weld seams, box-projected uv from the UNdisplaced point p0) */
  paint(F, p, n, p0, exempt) {
    const e = F.edgeD(p0), uv = [0, 0]; boxUVFor(p0, F.n, uv, 0);
    if (exempt) { e[1] = e[1].slice(); e[1][3] = -1; }                         // edge channel B.w = -1: the paint shader does not cut this vertex's surface with the shot bores (petals bend INTO the hole)
    return this.vert(p, n, uv, F.fk, F.ar, e[0], e[1]);
  }
  /** vertex of torn steel (bore wall, petal back, fracture edge): aFace 6 - depth in m, angle 0..1 and a seed travel in the edge channels */
  torn(p, n, depth, th01, seed) {
    const uv = [0, 0]; boxUVFor(p, n, uv, 0);
    return this.vert(p, n, uv, 6, clamp(depth / 0.25, 0, 1), [depth, th01, seed, 0], [99, 99, 99, 99]);
  }
}

/* ------------------------------ plate entities ------------------------------ */
/** per damaged solid: the pristine geometry (and where each face sits in it), all patches ever put on the plate, built geometries by patch set */
function dgEnt(S) {
  let e = DG.ents.get(S.id); if (e) return e;
  if (!S.mesh || !S.mesh.geometry) return null;
  const g = S.mesh.geometry, A = g.attributes;
  if (!A.position || !A.aFace || !A.aArmor || !A.aEdgeA) return null;
  const ranges = []; let off = 0;
  for (const f of S.faces) { const c = Math.max(0, f.poly.length - 2) * 3; ranges.push({ plane: f.plane, start: off, count: c }); off += c; }
  if (off !== A.position.count) return null;                       // not the stock geometry of this solid
  e = { S, orig: g, ranges, patches: [], cache: new Map(), key: '', fi: new Map(), faceTris: new Map() };
  DG.ents.set(S.id, e);
  return e;
}
/** face data needed to rebuild it: outward normal, CCW polygon, inward edge normals, the paint kind / armour value stored in the stock geometry, in-plane basis */
function dgFace(ent, plane) {
  let F = ent.fi.get(plane); if (F) return F;
  const S = ent.S, face = S.faces.find(f => f.plane === plane), rg = ent.ranges.find(r => r.plane === plane);
  if (!face || !rg || rg.count === 0) return null;
  const n = S.planes[plane].n.clone().normalize();
  let poly = face.poly; if (polyNormal(poly).dot(n) < 0) poly = poly.slice().reverse();
  const m = poly.length, inw = [], a = [];
  for (let k = 0; k < m; k++) { const p = poly[k], q = poly[(k + 1) % m]; inw.push(new Vector3().crossVectors(n, q.clone().sub(p)).normalize()); a.push(p); }
  const A = ent.orig.attributes;
  const ex = new Vector3().subVectors(poly[1], poly[0]).normalize(), ey = new Vector3().crossVectors(n, ex).normalize();
  F = { plane, n, poly, m, inw, a, range: rg, fk: A.aFace.getX(rg.start), ar: A.aArmor.getX(rg.start), ex, ey, o: poly[0].clone() };
  F.edgeD = (p) => {
    const ea = [99, 99, 99, 99], eb = [99, 99, 99, 99];
    if (F.fk === 0) for (let k = 0; k < F.m && k < 8; k++) { const d = Math.max(0, F.inw[k].dot(_dgA.copy(p).sub(F.a[k]))); if (k < 4) ea[k] = d; else eb[k - 4] = d; }
    return [ea, eb];
  };
  F.fit = (p) => { let r = 1e9; for (let k = 0; k < F.m; k++) r = Math.min(r, F.inw[k].dot(_dgA.copy(p).sub(F.a[k]))); return r; };      // distance from p to the nearest edge of the face
  ent.fi.set(plane, F);
  return F;
}

/* ------------------------------ patch planning ------------------------------ */
/** hole radius (m) at the entrance / the torn exit; mirrors the decal sizes of 72_damage_marks.js (dmHoleDia, dmExitK).  A thin sheet tears a little wider around the penetrator
 *  (petals: x1.1 for a full-calibre body, x1.15 for a rod or core); a shaped charge or a shell goes off against it and blows a much wider hole (x1.7). */
function dgRadii(type, bore, core, thin) {
  const dia = dmHoleDia(type, bore, core), he = type === 'he';
  const kThin = !thin ? 1 : type === 'ap' ? 1.1 : type === 'heat' || he ? 1.7 : 1.15;
  const rin = dia / 2 * kThin * 1.14, rex = dia / 2 * dmExitK(type, core) * (thin ? 1.15 : 1);
  return { rin: clamp(rin, 0.006, he ? 0.10 : 0.32), rex: clamp(rex, 0.01, he ? 0.15 : 0.36) };      // (0.32: the pig's plug, Ø0.56 m)
}
/** the radius of a shot bore at angle th about its axis: base * (1 + h2 cos(2 th + p2) + h3 cos(3 th + p3) + h5 cos(5 th + p5)) - the SAME function runs in the shader (BORE_GLSL),
 *  so the cut through a neighbouring plate and the rim of the real hole in the plate that was hit are one outline.  th is measured from perpBasis(d)[0] towards perpBasis(d)[1]. */
function dgBoreShape(seed) { const r = new RNG((seed ^ 0x5bd1e995) >>> 0); return { h: [r.range(0.03, 0.08), r.range(0.03, 0.07), r.range(0.02, 0.05)], p: [r.range(0, TAU), r.range(0, TAU), r.range(0, TAU)] }; }
function dgBoreRho(base, sh, th) { return base * (1 + sh.h[0] * Math.cos(2 * th + sh.p[0]) + sh.h[1] * Math.cos(3 * th + sh.p[1]) + sh.h[2] * Math.cos(5 * th + sh.p[2])); }
/** grazing shots: a round cylinder through a face hit at obliquity a opens a hole radius / cos(a) long - at 84 deg a 6 cm bore would cut a slot over a metre long through the face and
 *  everything standing near it (that is what made models look transparent after steep hits).  The bore is flattened across the plane of incidence instead: P.qa = the face normal seen
 *  along the shot (unit, perpendicular to d), P.sq = factor on the radius along qa, so the opening on the face is at most DG_GRAZE radii long.  P.qb = d x qa.  The same squash runs in the
 *  shader (BORE_GLSL, C.w) and shapes the rim / liner of the hole, so cut and geometry stay one outline. */
const DG_GRAZE = 2.6, DG_SQ_MIN = 0.2;
function dgSquash(P) {
  const d = P.d, nP = P.nIn.clone().addScaledVector(d, -P.nIn.dot(d));
  P.cosIn = Math.max(1e-4, -d.dot(P.nIn));
  if (nP.lengthSq() > 1e-8) { P.qa = nP.normalize(); P.sq = DG.round ? 1 : clamp(DG_GRAZE * P.cosIn, DG_SQ_MIN, 1); } else { P.qa = perpBasis(d)[0]; P.sq = 1; }      // DG.round: the old round bores (comparisons)
  P.qb = new Vector3().crossVectors(d, P.qa).normalize();
  return P;
}
/** offset from the bore axis to its wall at angle th (rho = the ragged radius at that angle, dgBoreRho) */
function dgBorePerp(P, rho, th, out) { return (out || new Vector3()).copy(P.qa).multiplyScalar(Math.cos(th) * rho * P.sq).addScaledVector(P.qb, Math.sin(th) * rho); }

/** round parts that have no mesh of their own (the barrel, the stern fuel drums, the commander's cupola ...): the revolved outline the marks are wrapped around, the inside radius of its wall
 *  and the axial range.  null for everything else. */
function dgRound(S) {
  if (S._dgRound !== undefined) return S._dgRound;
  let r = null;
  if (S.part === 'gun' && S.id.startsWith('barrel')) r = { key: 'barrel', surf: AF_BARREL_SURF, innerAt: () => gqGUN.rBore, z0: 0.30, z1: gqGUN.zMuzzle };
  else if (S.ring) { const surf = afSurface(S), t = Math.max(0.002, (S.tNom || 3) / 1000); r = { key: S.id.replace(/_\d+$/, ''), surf, innerAt: (s) => Math.max(0.012, surf.rAt(s) - t), z0: 0, z1: S.ring.h }; }
  S._dgRound = r; return r;
}

/** convert the simulator's records (world frame) into holes and craters in the part frame of each plate.  Returns { ents, patches, bores, dec } and caches it on the replay.
 *  A hole is built in one of two ways:  'mesh' - the plate's own mesh is rebuilt (rim lip, funnel, bore wall, petals; needs the rim to fit on the face), or 'cut' - everything else (the hole
 *  crosses a seam, the part is round, the face is too small ...): a shot bore is cut through whatever surfaces it crosses (shader) and a torn liner follows the walls.
 *  dec: decal index -> { ent, plane } for the decals that now sit on real geometry (they are draped over it). */
function dgPlanShot(rep) {
  if (rep._dg) return rep._dg;
  const out = rep._dg = { ents: new Set(), patches: [], dec: new Map(), bores: [] };
  if (DG.off) return out;                                  // switch for comparisons: flat decals only
  const sh = rep.shell, bore = (typeof AF_BORE !== 'undefined' && AF_BORE[sh.id]) || sh.cal, core = afCore(sh);
  const ty = typeof shLook === 'function' ? shLook(sh) : sh.type;          // the look of the holes (the iron lump punches full-bore AP-like holes)
  const plan = typeof afPlan === 'function' ? afPlan(rep) : null;
  const ext = (i) => { const dd = rep.decals[i]; return !!(plan && dd && plan.ext.get(dd)); };       // is that decal visible from outside the vehicle?
  let seq = 0;
  for (const d of rep.dmg || []) {
    const S = d.S; if (!S || S.era) continue;
    if (d.kind === 'gone') {                                   // blown away as a whole (61_sim.js blastBreach): hidden from its replay time on (dgAt), the next shots pass through it
      if (S.mesh && !DG.gone.some(g => g.S === S)) { DG.gone.push({ S, T: d.T, rep }); S.blown = true; if (typeof refreshToggles === 'function') refreshToggles(); }
      continue;
    }
    if (S.disabled) continue;
    if (d.kind !== 'pen' && d.kind !== 'stop' && d.kind !== 'rico' && d.kind !== 'dish') continue;      // dish: a plate pressed in by a blast (61_sim.js blastDeform / blastBulge)
    if (S.kind === 'soft' && d.kind !== 'stop') continue;      // tracks, rubber skirts, grilles: no holes
    const rd = dgRound(S), plate = !!S.mesh && !rd;
    if (!plate && !rd && !S.noVisual) continue;
    if (!plate && d.kind !== 'pen') continue;               // round parts and plates that are drawn elsewhere: only through holes
    const ent = plate ? dgEnt(S) : null; if (plate && !ent) continue;
    const part = S.partObj; part.updateWorldMatrix(true, false);
    const inv = part.matrixWorld.clone().invert();
    const snap = (p, plane) => { const pl = S.planes[plane]; p.addScaledVector(pl.n, pl.d - pl.n.dot(p)); return p; };
    const dir = d.dirIn.clone().transformDirection(inv);
    const planeIn = d.iIn; if (planeIn === undefined || planeIn < 0 || !S.planes[planeIn]) continue;
    const pIn = snap(d.pIn.clone().applyMatrix4(inv), planeIn);
    const thin = S.type === 'thin' || S.kind === 'soft' || !!S.skirt || (S.tNom > 0 && S.tNom <= 28);
    const seed = ((rep.seed >>> 0) + (++seq) * 7919 + DG.seq * 104729) >>> 0;
    const P = dgSquash({ id: ++DG.seq, rep, T: d.T, kind: d.kind, S, ent, rd, planeIn, c: pIn, nIn: S.planes[planeIn].n.clone(), d: dir, thin, type: ty, seed, shape: dgBoreShape(seed), Tn: d.Tn, partial: !!d.partial, jet: !!d.jet });
    // the breakable attachment this hole is in (its own plate, or - for a fitting plate nobody owns, like the hatch lids - the attachment drawn there): when 75_breakage.js replaces
    // it by a wreck, the wreck shows the hole and this bore / liner switch off (dgFrame), instead of cutting the wreck in the wrong spot and floating where the lid used to be
    { const own = typeof BR !== 'undefined' && BR.ownS && BR.ownS.get(S.id);
      P.att = own ? own.id : (S.noVisual && !S.mesh && !rd ? (dgVisHit(S.part, pIn.clone().addScaledVector(dir, -0.25), dir, 0.5) || {}).att || null : null); }
    if (d.kind === 'rico') {                                   // ricochet: a gouge along the surface, laid out like the decal's groove (72_damage_marks.js, mode 3)
      const dt = d.dirT.clone().transformDirection(inv); dt.addScaledVector(P.nIn, -dt.dot(P.nIn)); if (dt.lengthSq() < 1e-6) continue; dt.normalize();
      const size = rep.decals[d.dGouge] ? rep.decals[d.dGouge].size : 0.6, half = size * 1.18 / 2;
      P.kind = 'gouge'; P.dirT = dt; P.gx0 = -0.76 * half; P.gx1 = 0.70 * half; P.gw = clamp(size * 0.028, 0.012, 0.03); P.gd = clamp(0.006 + sh.cal * 0.00009, 0.006, 0.016);
    } else if (d.kind === 'dish' || d.dish) {                 // a blast dent (for the plate the round stopped on: its crater is the middle of the dent, the marks drape over it)
      const q = d.kind === 'dish' ? d : d.dish; P.kind = 'dish'; P.rc = q.R; P.depth = q.D; P.d = P.nIn.clone().negate();
    } else if (d.kind === 'pen') {
      const planeOut = d.iOut; if (planeOut === undefined || planeOut < 0 || !S.planes[planeOut]) continue;
      P.planeOut = planeOut; P.cOut = snap(d.pOut.clone().applyMatrix4(inv), planeOut); P.nOut = S.planes[planeOut].n.clone(); P.path = P.cOut.distanceTo(P.c);
      Object.assign(P, dgRadii(ty, bore, core, thin));
      if (d.rHole) { P.rin = Math.max(P.rin, d.rHole); P.rex = Math.max(P.rex, d.rHole * 1.1); P.blastHole = true; }      // torn by a blast: as large as it tore (61 breachRadius)
    } else {
      const r = dgRadii(ty, bore, core, false), frac = clamp(d.Pw / Math.max(d.req, 1), 0, 1);
      if (d.crater) { P.rc = d.crater.rc; P.depth = d.crater.depth; P.lip = 0.07; P.pit = 0.05; P.pig = true; }       // the pig's wide, shallow splash dish (61 pigStop: Cour-Palais depth)
      else switch (ty) {
        case 'apfsds': case 'apds': P.rc = r.rin * 2.0; P.depth = clamp(P.rc * (0.45 + 0.7 * frac), 0.01, 0.06); P.lip = 0.16; P.pit = 0.5; break;      // a defeated rod: a crater ~3 rod diameters wide
        case 'heat': P.rc = r.rin * 2.2; P.depth = clamp(P.rc * (0.2 + 0.3 * frac), 0.008, 0.035); P.lip = 0.12; P.pit = 0.25; break;
        case 'he': P.rc = clamp(dmHoleDia('he', bore) * 0.62, 0.05, 0.1); P.depth = P.rc * 0.14; P.lip = 0.1; P.pit = 0; break;
        default: P.rc = r.rin * (core > 0 ? 1.1 : 1.55); P.depth = clamp(P.rc * (0.14 + 0.16 * frac), 0.008, 0.03); P.lip = 0.12; P.pit = 0.15; break;      // (core: the blunt lump's contact patch)
      }
    }
    // 1) the plate's own mesh, when the hole fits on its face
    const c0 = P.c.clone(), cO0 = P.cOut ? P.cOut.clone() : null, path0 = P.path;
    let mode = null;
    if (plate && ent.patches.length < DG.maxPatches && dgFit(ent, P)) {
      if (ent.patches.some(q => q.planeIn === planeIn && q.c.distanceTo(P.c) < (q.rOuter + P.rOuter) * 0.75)) DG.why['overlap'] = (DG.why['overlap'] || 0) + 1;
      else if (!dgCompose(ent, ent.patches.concat([P])).ok) DG.why['invalid'] = (DG.why['invalid'] || 0) + 1;      // never let a bad triangulation open a gap in a plate
      else mode = 'mesh';
    }
    // 2) otherwise a through hole is cut with a bore (everything that is not a hole stays a flat decal)
    if (!mode) {
      if (d.kind !== 'pen') continue;
      P.c.copy(c0); if (cO0) { P.cOut.copy(cO0); P.path = path0; }                       // dgFit may have slid the hole
      if (!(ext(d.dHole) || ext(d.dExit))) continue;                                     // a hole nobody can see from outside
      mode = 'cut';
    }
    P.mode = mode; (out.dbg = out.dbg || []).push(d.S.id + ':' + d.kind + ':' + mode + ':ext' + (ext(d.dHole) ? 1 : 0) + (ext(d.dExit) ? 1 : 0));
    if (mode === 'mesh') {
      ent.patches.push(P); out.patches.push(P); out.ents.add(ent);
      if (d.kind === 'rico') out.dec.set(d.dGouge, { ent, plane: planeIn, c: null });
      else if (d.kind === 'pen') { out.dec.set(d.dHole, { ent, plane: planeIn, c: P.c }); out.dec.set(d.dExit, { ent, plane: P.planeOut, c: P.cOut }); }
      else { if (d.dDent !== undefined) out.dec.set(d.dDent, { ent, plane: planeIn, c: P.c }); if (d.dScorch !== undefined) out.dec.set(d.dScorch, { ent, plane: planeIn, c: P.c }); }
    }
    if (d.kind === 'pen' && (mode === 'cut' || ext(d.dHole) || ext(d.dExit))) { try { dgBoreAdd(out, P); } catch (err) { console.warn('dgBoreAdd failed', S.id, err && err.message); } }
  }
  // the tactical number on the turret would float over a hole that lands on it: it is hidden until the plates are repaired
  for (const P of out.patches.concat(out.bores.map(b => b.P))) for (const dm of TANK.decals) {
    const u = dm.userData && dm.userData.decal; if (!u || P.S.part !== 'turret' || !dm.visible) continue;
    if (P.c.distanceTo(dm.position) < 0.5 && P.nIn.dot(u.n) > 0.9) { dm.visible = false; DG.hidden.push(dm); }
  }
  // the heat the new holes start with (replay time -> glow)
  out.T0 = out.patches.length ? Math.min(...out.patches.map(p => p.T)) : 0;
  if (out.patches.length) for (const ent of out.ents) { dgBuild(ent, ent.patches, true); }                 // the full state: faceTris for the decals to be draped
  return out;
}
/** how many times can an ellipse (semi-axes rMaj along the in-plane projection of the shot, rMin across) be scaled about c on its face before it touches an edge of the face? */
function dgFitRing(F, c, n, d, rMaj, rMin, margin) {
  const ex = d.clone().addScaledVector(n, -d.dot(n)); if (ex.lengthSq() < 1e-8) ex.copy(F.ex); ex.normalize();
  const ey = new Vector3().crossVectors(n, ex), h = F.inw.map((w, k) => w.dot(_dgA.copy(c).sub(F.a[k])));
  let tMax = 1e9;
  for (let q = 0; q < 24; q++) {
    const a = q / 24 * TAU, ux = Math.cos(a) * rMaj, uy = Math.sin(a) * rMin, r = Math.hypot(ux, uy);
    const u = _dgC.copy(ex).multiplyScalar(ux / r).addScaledVector(ey, uy / r);
    let smax = 1e9;
    for (let k = 0; k < F.m; k++) { const wu = F.inw[k].dot(u); if (wu < -1e-6) smax = Math.min(smax, (h[k] - margin) / -wu); }
    tMax = Math.min(tMax, smax / r);
  }
  return tMax;
}
/** other plates that show a coplanar face under the ellipse (the hull is built of overlapping slabs): the hole would let their surface show through.  Returns [{ S, plane }]. */
function dgCoplanar(P, plane, c, d, rMaj, rMin) {
  const S = P.S, pl = S.planes[plane], out = [];
  const ex = d.clone().addScaledVector(pl.n, -d.dot(pl.n)); if (ex.lengthSq() < 1e-8) ex.set(1, 0, 0).addScaledVector(pl.n, -pl.n.x); ex.normalize();
  const ey = new Vector3().crossVectors(pl.n, ex), pts = [c.clone()];
  for (let q = 0; q < 20; q++) { const a = q / 20 * TAU; pts.push(c.clone().addScaledVector(ex, Math.cos(a) * rMaj).addScaledVector(ey, Math.sin(a) * rMin)); }
  for (const Q of TANK.solids) {
    if (Q === S || Q.part !== S.part || !Q.mesh || Q.era || Q.disabled) continue;
    for (const f of Q.faces) {
      const q = Q.planes[f.plane]; if (q.n.dot(pl.n) < 0.9995 || Math.abs(q.d - pl.d) > 0.004) continue;
      const poly = f.poly, m = poly.length;
      const inside = (p) => { for (let k = 0; k < m; k++) { const a = poly[k], b = poly[(k + 1) % m]; if (new Vector3().crossVectors(pl.n, _dgA.copy(b).sub(a)).dot(_dgB.copy(p).sub(a)) < 0) return false; } return true; };
      let hit = pts.some(inside);
      if (!hit) { for (const v of poly) { const dv = _dgC.copy(v).sub(c), x = dv.dot(ex) / rMaj, y = dv.dot(ey) / rMin; if (x * x + y * y < 1) { hit = true; break; } } }
      if (hit) { out.push({ S: Q, plane: f.plane }); break; }
    }
  }
  return out;
}
/** a hole that would cross the edge of its face is moved inwards (at most `cap` metres): the smallest in-plane move that keeps an ellipse with semi-axes a (along the projected shot) and b
 *  at `slack` x its size away from every edge.  null when that is not possible within the cap. */
function dgShift(F, c, n, d, a, b, slack, margin, cap) {
  const ex = d.clone().addScaledVector(n, -d.dot(n)); if (ex.lengthSq() < 1e-8) ex.copy(F.ex); ex.normalize();
  const ey = new Vector3().crossVectors(n, ex), need = F.inw.map(w => Math.hypot(a * w.dot(ex), b * w.dot(ey)) * slack + margin);
  const q = c.clone();
  for (let it = 0; it < 40; it++) {
    let worst = 0;
    for (let k = 0; k < F.m; k++) { const v = need[k] - F.inw[k].dot(_dgA.copy(q).sub(F.a[k])); if (v > 1e-6) { q.addScaledVector(F.inw[k], v); worst = Math.max(worst, v); } }
    if (worst < 1e-5) break;
  }
  for (let k = 0; k < F.m; k++) if (need[k] - F.inw[k].dot(_dgA.copy(q).sub(F.a[k])) > 1e-3) return null;
  return q.distanceTo(c) <= cap ? q : null;
}
/** does the patch fit on its face(s)?  Sets the radii that survive (crater scale at the entrance and the exit); may move the hole a little to make it fit */
function dgFit(ent, P) {
  const why = (r) => { const k = r + ':' + P.S.id; DG.why[k] = (DG.why[k] || 0) + 1; return false; };      // DG.why: why patches were dropped (debugging aid)
  const FI = dgFace(ent, P.planeIn); if (!FI) return why('noface');
  if (P.kind === 'dish') {
    // a blast dent lies ON its plate.  The point a burst beside the hull loads first is often the plate's edge, but the plate dishes between its welded edges:
    // the dent is the largest (up to rc; its rim wobbles by up to ~18 %) that fits on the face within reach of the load point - slid inwards, else smaller
    const R0 = P.rc * 1.2; let s = 1, q = null;
    for (; s >= 0.12; s *= 0.8) {
      if (dgFitRing(FI, P.c, P.nIn, P.d, R0 * s, R0 * s, 0.01) >= 1) { q = P.c.clone(); break; }
      q = dgShift(FI, P.c, P.nIn, P.d, R0 * s, R0 * s, 1.0, 0.01, Math.max(0.25, R0 * (0.45 + s))); if (q) break;
    }
    if (!q) return why('edgeDish');
    P.c.copy(q); if (s < 1) { P.rc *= s * 0.97; P.depth *= Math.sqrt(Math.max(s, 0.35)); }      // a narrow plate: a narrower dent (it keeps most of its depth)
    P.kIn = 1; P.tMaxIn = 1; P.hkIn = 1; P.rOuter = P.rc * 1.2;
    // another slab flush with this face would show flat through the dent: shrink it until none is under it
    for (let k = 0; k < 6 && dgCoplanar(P, P.planeIn, P.c, P.d, P.rOuter, P.rOuter).length; k++) { P.rc *= 0.75; P.rOuter = P.rc * 1.2; if (P.rc < 0.06) return why('neighbour'); }
    if (dgCoplanar(P, P.planeIn, P.c, P.d, P.rOuter, P.rOuter).length) return why('neighbour');
    P.depth = Math.sign(P.depth) * Math.min(Math.abs(P.depth), P.rc * 0.35);                                     // (a dent cannot be much deeper than it is wide; negative: bulged outward)
    return true;
  }
  const cosIn = Math.max(0.0001, -P.d.dot(P.nIn));
  if (cosIn < (P.pig ? 0.07 : 0.2) && P.kind !== 'gouge') return why('graze');      // (the pig's dish: a splash smeared along a steep slope still dents it)
  if (P.kind === 'gouge') {                                // a long narrow cut: the rectangle (half length ga, half width gb) must lie on the face; it is shortened when needed
    const a = (P.gx1 - P.gx0) / 2 * 1.08 + 0.03, b = Math.max(0.06, P.gw * 3.2), xc = (P.gx0 + P.gx1) / 2;
    P.gC = P.c.clone().addScaledVector(P.dirT, xc);
    let sc = 1, t = dgFitRing(FI, P.gC, P.nIn, P.dirT, a * 1.42, b * 1.42, 0.004);
    if (t < 1) { sc = t * 0.92; if (sc < 0.3) return why('edgeGouge'); }
    P.ga = a * sc; P.gb = b * Math.min(1, 0.5 + sc * 0.5); P.rOuter = Math.hypot(P.ga, P.gb);
    if (dgCoplanar(P, P.planeIn, P.gC, P.dirT, P.ga * 1.1, P.gb * 1.1).length) return why('neighbour');
    return true;
  }
  let r0 = (P.kind === 'stop' ? P.rc : P.rin) * 1.3; const kIn = clamp(1 / cosIn, 1, P.pig ? 1.35 : 2.6);      // (the pig's splash dish stays nearly round on a slope: it is the footprint of a 0.56 m body, not a drilled crater)
  P.kIn = kIn;
  let t = dgFitRing(FI, P.c, P.nIn, P.d, r0 * kIn, r0, 0.004);
  if (t < 1.25) {                                          // close to an edge: slide the hole inwards a little (the marks follow it)
    const q = dgShift(FI, P.c, P.nIn, P.d, r0 * kIn, r0, 1.3, 0.004, 0.07);
    if (q) {
      P.c.copy(q);
      if (P.kind === 'pen') { const lam = (P.S.planes[P.planeOut].d - P.nOut.dot(q)) / P.nOut.dot(P.d); P.cOut.copy(q).addScaledVector(P.d, lam); P.path = Math.abs(lam); }
      t = dgFitRing(FI, P.c, P.nIn, P.d, r0 * kIn, r0, 0.004);
    }
  }
  if (t < 1.05 && P.kind === 'stop' && t > (P.pig ? 0.25 : 0.4)) {      // close to an edge: a smaller crater (down to ~45 %, the pig's wide dish ~30 %) instead of none
    const f = clamp(t / 1.12, P.pig ? 0.3 : 0.45, 1); P.rc *= f; P.depth *= Math.sqrt(f); r0 = P.rc * 1.3;
    t = dgFitRing(FI, P.c, P.nIn, P.d, r0 * kIn, r0, 0.004);
  }
  if (t < 1.05) return why(P.kind === 'stop' ? 'edgeStop' : 'edgeIn');
  P.tMaxIn = Math.min(P.kind === 'stop' ? 3.3 : 3.6, t); P.hkIn = clamp((P.tMaxIn - 1) / 0.9, 0.35, 1);
  P.rOuter = r0 * kIn * P.tMaxIn;
  if (P.kind === 'stop' && dgCoplanar(P, P.planeIn, P.c, P.d, r0 * kIn * 1.15, r0 * 1.15).length) return why('neighbour');       // (a through hole cuts the plates beside it with its bore)
  if (P.kind === 'stop') return true;
  // the exit: when it does not fit on its face (or another plate covers it) the bore simply ends at the exit plane (the inner face is culled seen from the bore, so it still looks open)
  const FO = dgFace(ent, P.planeOut), cosOut = P.d.dot(P.nOut);
  P.noExit = true;
  if (FO && cosOut >= 0.2) {
    const kOut = clamp(1 / cosOut, 1, 2.6), rO = P.rex * 1.2, tO = dgFitRing(FO, P.cOut, P.nOut, P.d, rO * kOut, rO, 0.004);
    P.kOut = kOut;
    if (tO >= 1.05) { P.noExit = false; P.tMaxOut = Math.min(2.3, tO); P.hkOut = clamp((P.tMaxOut - 1) / 0.6, 0.35, 1); }
  }
  return true;
}

/* ------------------------------ geometry of one patch ------------------------------ */
/** per ring vertex: how many times the vector (pt - c) can be scaled before the point leaves the face (convex polygon with inward edge normals) */
function dgRayLimit(F, c, pts, margin) {
  const h = F.inw.map((w, k) => w.dot(_dgA.copy(c).sub(F.a[k])));
  return pts.map(p => {
    const v = _dgC.copy(p).sub(c), r = v.length(); if (r < 1e-9) return 1e9;
    let smax = 1e9;
    for (let k = 0; k < F.m; k++) { const wu = F.inw[k].dot(v) / r; if (wu < -1e-6) smax = Math.min(smax, (h[k] - margin) / -wu); }
    return smax / r;
  });
}
/** polar grid on a plane.  rim = Vector3[M] (flat points on the plane, the inner boundary), c = centre, tb = nominal ring radii relative to the rim (tb[0] = 1 -> the rim itself),
 *  lim[i] = how far the patch may reach at ring vertex i (relative to the rim; it is squeezed to stay on the face).  H(i, j, tb, k) = height along n (k = squeeze 0..1 at that angle).
 *  Returns { V: [ring][i] -> vertex index, pos, flat, out: flat outer ring }.  opt.center: ring 0 is the single vertex at c (crater) */
function dgPolar(mesh, F, c, n, rim, tb, lim, H, tag, opt = {}) {
  const M = rim.length, J = tb.length, pos = [], flat = [], span = tb[J - 1] - 1;
  for (let j = 0; j < J; j++) {
    pos.push([]); flat.push([]);
    for (let i = 0; i < M; i++) {
      const k = span > 0 ? clamp((Math.min(lim[i], 1 + span) - 1) / span, 0, 1) : 1;           // squeeze factor of this angle
      const t = tb[j] <= 1 ? tb[j] : 1 + (tb[j] - 1) * k;
      const f = c.clone().addScaledVector(_dgA.copy(rim[i]).sub(c), t);
      flat[j].push(f); pos[j].push(f.clone().addScaledVector(n, H(i, j, tb[j], k)));
    }
  }
  // normals from the displaced grid (central differences); the outermost ring is flat
  const nor = pos.map((row, j) => row.map((p, i) => {
    if (j === J - 1) return n.clone();
    const a = row[(i + 1) % M], b = row[(i + M - 1) % M], r1 = pos[Math.min(j + 1, J - 1)][i], r0 = pos[Math.max(j - 1, 0)][i];
    const tt = _dgA.copy(a).sub(b), rr = _dgB.copy(r1).sub(r0);
    const nn = new Vector3().crossVectors(rr, tt); if (nn.lengthSq() < 1e-14) return n.clone();
    nn.normalize(); if (nn.dot(n) < 0) nn.negate(); return nn;
  }));
  const V = pos.map((row, j) => row.map((p, i) => mesh.paint(F, p, nor[j][i], flat[j][i])));
  const cen = opt.center ? mesh.paint(F, pos[0][0], nor[0][0], flat[0][0]) : -1;
  if (opt.center) for (let i = 0; i < M; i++) mesh.tri(cen, V[1][i], V[1][(i + 1) % M], tag);
  for (let j = opt.center ? 1 : 0; j < J - 1; j++) for (let i = 0; i < M; i++) {
    const i1 = (i + 1) % M;
    mesh.tri(V[j][i], V[j][i1], V[j + 1][i1], tag); mesh.tri(V[j][i], V[j + 1][i1], V[j + 1][i], tag);
  }
  return { V, pos, flat, nor, out: flat[J - 1] };
}

/** the through hole: oblique cylinder cut into the entrance plane, a torn bore, a ragged exit with petals */
function dgGenPen(ent, P, mesh, ops) {
  const rng = new RNG(P.seed), S = P.S, d = P.d;
  const FI = dgFace(ent, P.planeIn), FO = dgFace(ent, P.planeOut);
  const a = P.qa, b = P.qb, sq = P.sq;                      // the bore's frame (flattened for grazing hits, dgSquash)
  const ndot = (n) => n.dot(d);
  const ringPt = (c, n, rho, th) => {                       // point of the (flattened) cylinder of radius rho about the shot line, cut by the plane (n, c)
    const ca = Math.cos(th) * rho * sq, sa = Math.sin(th) * rho;
    _dgA.copy(a).multiplyScalar(ca).addScaledVector(b, sa);
    const lam = -_dgA.dot(n) / ndot(n);
    return c.clone().add(_dgA).addScaledVector(d, lam);
  };
  const thin = P.thin, heat = P.type === 'heat';
  const N = thin ? rng.int(5, 7) : heat ? rng.int(4, 5) : rng.int(6, 8), m = Math.ceil(36 / N), M = N * m;
  // ---- rings (same angles at the entrance and the exit, so the bore is not twisted): the exit ring is the hinge of the petals
  const a0 = rng.range(0, TAU), ringTh = [];
  for (let i = 0; i < M; i++) ringTh.push(a0 + i / M * TAU);
  const exHarm = dgHarm(rng, [[2, 0.10], [3, 0.09], [4, 0.07], [6, 0.05], [9, 0.04]]);
  const exitRim = ringTh.map(th => ringPt(P.cOut, P.nOut, P.rex * (1 + 0.04 + exHarm(th)), th));
  const entryRho = (th) => dgBoreRho(P.rin * 1.04, P.shape, th) + (thin ? P.rin * 0.07 * Math.cos(N * th) : 0);       // same ragged radius as the bore cut in the shader (+ torn teeth on thin plates)
  const entryRim = ringTh.map(th => ringPt(P.c, P.nIn, entryRho(th), th));
  // ---- entrance patch (funnel + lip, or dished with petals on a thin plate)
  const baseIn = [1, 1.06, 1.14, 1.25, 1.38, 1.55, 1.78, 2.08, 2.5, 3.0, 3.6];
  const limIn = dgRayLimit(FI, P.c, entryRim, 0.004);
  const lipK = (P.type === 'ap' ? 0.85 : heat ? 0.7 : 1) * (0.8 + 0.4 * rng.next());
  const profIn = thin ? [[1.0, -0.40], [1.4, -0.30], [2.2, -0.12], [3.6, 0]] : [[1.0, -0.26], [1.14, -0.10], [1.38, 0.32], [1.78, 0.25], [2.5, 0.07], [3.6, 0]];
  const hv = dgHarm(rng, [[2, 0.18], [3, 0.2], [5, 0.15], [7, 0.1]]);
  const Hin = (i, j, tb, k) => (0.25 + 0.75 * k) * P.rin * (thin ? 1 : lipK) * dgSpline(profIn, tb) * (1 + hv(ringTh[i])) * (j === 0 ? 1 : (0.9 + 0.2 * hash2(i * 3 + 1, j * 5 + P.seed % 97)));
  const gIn = dgPolar(mesh, FI, P.c, P.nIn, entryRim, baseIn, limIn, Hin, P.planeIn);
  ops.push({ plane: P.planeIn, ring: gIn.out });
  // ---- exit patch: bulge around the hinge ring, petals hinged on it  (when it does not fit, the bore just ends at the exit plane)
  let XX = exitRim, gOut = null;
  if (!P.noExit) {
    const baseOut = [1, 1.1, 1.24, 1.42, 1.66, 1.95, 2.3], limOut = dgRayLimit(FO, P.cOut, exitRim, 0.004);
    const bulge = thin ? 0.30 : 0.14, profOut = [[1.0, bulge], [1.3, bulge * 0.85], [1.7, bulge * 0.4], [2.3, 0]];
    const hv2 = dgHarm(rng, [[2, 0.2], [4, 0.22], [7, 0.15]]);
    const Hout = (i, j, tb, k) => (0.25 + 0.75 * k) * P.rex * dgSpline(profOut, tb) * (1 + hv2(ringTh[i])) * (0.85 + 0.3 * hash2(i * 7 + 2, j * 3 + P.seed % 89));
    gOut = dgPolar(mesh, FO, P.cOut, P.nOut, exitRim, baseOut, limOut, Hout, P.planeOut);
    XX = gOut.pos[0]; ops.push({ plane: P.planeOut, ring: gOut.out });
  }
  // ---- the bore
  dgTube(mesh, { E: gIn.pos[0], X: XX, K: clamp(Math.round(P.path / 0.03), 3, 12), path: P.path, rng, M, seed: P.seed });
  // ---- petals at the exit (bent out, along the shot) and, on thin plates, at the entrance (bent in)
  const tp = clamp((P.S.tNom || 10) / 1000 * 0.5, 0.003, 0.012);
  if (gOut) dgPetals(mesh, { F: FO, flat: gOut.flat[0], root: gOut.pos[0], c: P.cOut, n: P.nOut, bend: +1, N, m, tip: thin ? 0.16 : heat ? 0.5 : 0.42, beta: (thin ? 1.65 : heat ? 0.75 : 0.95) * (0.5 + 0.5 * P.hkOut), tp, rng, tag: -1, seed: P.seed });
  if (thin) dgPetals(mesh, { F: FI, flat: gIn.flat[0], root: gIn.pos[0], c: P.c, n: P.nIn, bend: -1, N, m, tip: 0.3, beta: 1.2 * (0.5 + 0.5 * P.hkIn), tp, rng, tag: -1, seed: P.seed + 1 });
}

/** straight bore between the two rims: torn steel with a wobbling radius, normals pointing at the axis */
function dgTube(mesh, o) {
  const { E, X, K, M, rng } = o, rings = [];
  const cE = new Vector3(), cX = new Vector3(); E.forEach(p => cE.add(p)); X.forEach(p => cX.add(p)); cE.multiplyScalar(1 / M); cX.multiplyScalar(1 / M);
  const ax = cX.clone().sub(cE); const len = ax.length(); if (len > 1e-6) ax.multiplyScalar(1 / len); else ax.set(0, 0, 1);
  for (let k = 0; k <= K; k++) {
    const s = k / K, A = cE.clone().lerp(cX, s), row = [];
    for (let i = 0; i < M; i++) {
      let p = E[i].clone().lerp(X[i], s);
      const wob = (k === 0 || k === K) ? 0 : 0.14 * (hash2(i * 3 + o.seed % 101, k * 7 + 5) - 0.5) * 2 * Math.sin(Math.PI * s);
      p = A.clone().add(_dgA.copy(p).sub(A).multiplyScalar(1 + wob));
      const r = _dgB.copy(A).sub(p); r.addScaledVector(ax, -r.dot(ax)); if (r.lengthSq() < 1e-12) r.set(0, 1, 0);
      row.push(mesh.torn(p, r.clone().normalize(), s * o.path, i / M, (o.seed % 997) / 997));
    }
    rings.push(row);
  }
  for (let k = 0; k < K; k++) for (let i = 0; i < M; i++) {
    const i1 = (i + 1) % M;
    mesh.tri(rings[k][i], rings[k][i1], rings[k + 1][i1]); mesh.tri(rings[k][i], rings[k + 1][i1], rings[k + 1][i]);
  }
}

/** N petals hinged on the ring (each covers m ring segments).  A petal is a tapering sector that bends outward about the ring in its own radial planes (a blooming flower); the slits between
 *  the petals open as they taper.  Two-sided sheet: top = the face's own paint, back / fracture edges = torn steel.
 *  o = { F: face info, flat: the ring on the plane, root: the same ring as it sits on the (displaced) patch, c: centre, n: face normal, bend: +1 away from the plate / -1 into it,
 *        N, m, tip: tip radius relative to the ring (0..1), beta: bend angle at the tip (rad), tp: sheet thickness, rng, tag, seed } */
function dgPetals(mesh, o) {
  const { F, flat, root, c, n, bend, N, m, tip, beta, tp, rng, tag } = o, M = N * m, nv = 7, taper = o.taper === undefined ? 0.62 : o.taper;
  const bd = n.clone().multiplyScalar(bend), W = flat.map(p => p.clone().sub(c)), Rr = W.map(w => w.length());
  for (let k = 0; k < N; k++) {
    const ic = (k + 0.5) * m, wc = new Vector3().addScaledVector(W[Math.floor(ic) % M], 1 - (ic % 1)).addScaledVector(W[(Math.floor(ic) + 1) % M], ic % 1).normalize();
    const bk = beta * rng.range(0.78, 1.22), tw = rng.range(-0.35, 0.35), lean = rng.range(-0.25, 0.25);
    const G = [];                                            // G[u][v] = bent mid-surface position, Q = the flat point (paint attributes)
    for (let u = 0; u <= m; u++) {
      const i = (k * m + u) % M, w = W[i], R = Rr[i], wn = w.clone().multiplyScalar(1 / R), du = (u / m) * 2 - 1;
      const tipU = clamp(tip * (1 + 0.34 * (hash2(k * 31 + u, o.seed % 211) - 0.5)), 0.08, 0.9);
      const lmax = R * (1 - tipU), kap = bk * (1 + tw * du) / Math.max(lmax, 1e-3), dRoot = root[i].clone().sub(flat[i]), col = [];
      for (let v = 0; v <= nv; v++) {
        const vv = v / nv, l = lmax * vv;
        const X = Math.abs(kap) < 1e-5 ? l : Math.sin(kap * l) / kap, Y = Math.abs(kap) < 1e-5 ? 0 : (1 - Math.cos(kap * l)) / kap;
        const dir = wn.clone().lerp(wc, taper * vv * (0.8 + 0.4 * Math.abs(du))).normalize();            // the sector narrows towards the tip: the slits open
        dir.addScaledVector(new Vector3().crossVectors(n, dir), lean * vv * 0.35);                         // a little twist
        const rad = R - X;
        const B = c.clone().addScaledVector(dir, rad).addScaledVector(bd, Y).addScaledVector(dRoot, 1 - vv);
        const Q = c.clone().addScaledVector(wn, R - l);
        col.push({ B, Q });
      }
      G.push(col);
    }
    const sg = (() => { const e1 = G[1][0].B.clone().sub(G[0][0].B), e2 = G[0][1].B.clone().sub(G[0][0].B); return Math.sign(new Vector3().crossVectors(e1, e2).dot(n)) || 1; })();
    const nrm = (u, v) => {
      const ua = G[Math.min(u + 1, m)][v].B, ub = G[Math.max(u - 1, 0)][v].B, va = G[u][Math.min(v + 1, nv)].B, vb = G[u][Math.max(v - 1, 0)].B;
      const r = new Vector3().crossVectors(_dgA.copy(ua).sub(ub), _dgB.copy(va).sub(vb)).multiplyScalar(sg);
      return r.lengthSq() < 1e-14 ? n.clone() : r.normalize();
    };
    const top = [], bot = [], N0 = [];
    for (let u = 0; u <= m; u++) { top.push([]); bot.push([]); N0.push([]); for (let v = 0; v <= nv; v++) {
      const nn = nrm(u, v), B = G[u][v].B; N0[u].push(nn);
      top[u].push(mesh.paint(F, B.clone().addScaledVector(nn, tp / 2), nn, G[u][v].Q, true));
      bot[u].push(mesh.torn(B.clone().addScaledVector(nn, -tp / 2), nn.clone().negate(), 0.05 + 0.1 * v / nv, (k + u / m) / N, (o.seed % 991) / 991));
    } }
    for (let u = 0; u < m; u++) for (let v = 0; v < nv; v++) {
      mesh.tri(top[u][v], top[u + 1][v], top[u + 1][v + 1], tag); mesh.tri(top[u][v], top[u + 1][v + 1], top[u][v + 1], tag);
      mesh.tri(bot[u][v], bot[u + 1][v], bot[u + 1][v + 1]); mesh.tri(bot[u][v], bot[u + 1][v + 1], bot[u][v + 1]);
    }
    // fracture edges: the two sides and the tip
    const edge = (list, outN) => {
      const a = [], b = [];
      list.forEach(([u, v]) => { const B = G[u][v].B, nn = N0[u][v], en = outN(u, v); a.push(mesh.torn(B.clone().addScaledVector(nn, tp / 2), en, 0.04, 0.1, (o.seed % 983) / 983)); b.push(mesh.torn(B.clone().addScaledVector(nn, -tp / 2), en, 0.04, 0.1, (o.seed % 983) / 983)); });
      for (let q = 0; q < a.length - 1; q++) { mesh.tri(a[q], a[q + 1], b[q + 1]); mesh.tri(a[q], b[q + 1], b[q]); }
    };
    const side = (u, sgn) => (uu, v) => new Vector3().subVectors(G[Math.min(u + 1, m)][v].B, G[Math.max(u - 1, 0)][v].B).normalize().multiplyScalar(sgn);
    edge(Array.from({ length: nv + 1 }, (_, v) => [0, v]), side(0, -1));
    edge(Array.from({ length: nv + 1 }, (_, v) => [m, v]), side(m, 1));
    edge(Array.from({ length: m + 1 }, (_, u) => [u, nv]), (u, v) => new Vector3().subVectors(G[u][nv].B, G[u][nv - 1].B).normalize());
  }
}

/** a ricochet gouge: a long shallow groove with raised side lips, a gouged dent where the round struck and a pile of displaced steel at the far end.  Rectangular grid (nx x ny)
 *  centred on P.gC, groove axis = P.dirT, impact at x = 0 of the groove frame (the decal's groove runs from gx0 to gx1 around it). */
function dgGenGouge(ent, P, mesh, ops) {
  const rng = new RNG(P.seed), F = dgFace(ent, P.planeIn), n = P.nIn, ex = P.dirT, ey = new Vector3().crossVectors(n, ex).normalize();
  const a = P.ga, b = P.gb, nx = clamp(Math.round(2 * a / 0.012), 18, 70), ny = clamp(Math.round(2 * b / 0.01), 8, 22), xc = (P.gx0 + P.gx1) / 2;
  const L = P.gx1 - P.gx0, wob = dgHarm(rng, [[1, 0.012], [2, 0.01], [3, 0.006]]), wid = dgHarm(rng, [[2, 0.2], [3, 0.15], [5, 0.1]]);
  const flat = [], pos = [];
  for (let j = 0; j <= ny; j++) { flat.push([]); pos.push([]); for (let i = 0; i <= nx; i++) {
    const xl = -a + 2 * a * i / nx, y = -b + 2 * b * j / ny, x = xl + xc;                       // x measured from the impact point
    const u = clamp((x - P.gx0) / L, 0, 1), inx = smoothstep(P.gx0 - 0.02, P.gx0 + 0.03, x) * smoothstep(P.gx1 + 0.03, P.gx1 - 0.10, x);
    const lat = y - 0.5 * P.gw * wob(u * TAU) * (0.3 + u), w = P.gw * (0.40 + 0.60 * smoothstep(0, 0.14, u)) * (1 - 0.7 * Math.pow(u, 1.5)) * (1 + wid(u * TAU)), az = Math.abs(lat) / Math.max(w, 1e-3);
    const groove = Math.exp(-Math.pow(az, 2.4)) * inx, lip = Math.exp(-Math.pow((az - 1.5) / 0.55, 2)) * inx * (0.35 + 0.65 * u);
    const dimple = Math.exp(-(Math.pow((x - (P.gx0 + 0.07)) / (w * 2.2), 2) + Math.pow(y / (w * 2.2), 2)));
    const pile = Math.exp(-(Math.pow((x - P.gx1) / (w * 2.4), 2) + Math.pow(lat / (w * 1.8), 2)));
    let h = -P.gd * (groove * (1 - 0.55 * u) + 0.9 * dimple) + P.gd * (0.34 * lip + 0.75 * pile) * (0.8 + 0.4 * hash2(i * 3 + 1, j * 7 + P.seed % 61));
    const edge = smoothstep(0, 0.16, Math.min(i / nx, 1 - i / nx)) * smoothstep(0, 0.2, Math.min(j / ny, 1 - j / ny));       // flat at the border of the rectangle
    const f = C3(P.gC, ex, ey, xl, y); flat[j].push(f); pos[j].push(f.clone().addScaledVector(n, h * edge));
  } }
  const nor = pos.map((row, j) => row.map((p, i) => {
    if (i === 0 || j === 0 || i === nx || j === ny) return n.clone();
    const tx = _dgA.copy(row[i + 1]).sub(row[i - 1]), ty = _dgB.copy(pos[j + 1][i]).sub(pos[j - 1][i]), nn = new Vector3().crossVectors(tx, ty);
    if (nn.lengthSq() < 1e-14) return n.clone(); nn.normalize(); if (nn.dot(n) < 0) nn.negate(); return nn;
  }));
  const V = pos.map((row, j) => row.map((p, i) => mesh.paint(F, p, nor[j][i], flat[j][i])));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { mesh.tri(V[j][i], V[j][i + 1], V[j + 1][i + 1], P.planeIn); mesh.tri(V[j][i], V[j + 1][i + 1], V[j + 1][i], P.planeIn); }
  const ring = [];                                               // the rectangle's border, in order
  for (let i = 0; i < nx; i++) ring.push(flat[0][i]);
  for (let j = 0; j < ny; j++) ring.push(flat[j][nx]);
  for (let i = nx; i > 0; i--) ring.push(flat[ny][i]);
  for (let j = ny; j > 0; j--) ring.push(flat[j][0]);
  ops.push({ plane: P.planeIn, ring });
}
function C3(c, ex, ey, x, y) { return c.clone().addScaledVector(ex, x).addScaledVector(ey, y); }

/** a blind crater: bowl with a raised lip, a narrow pit for rods and shaped charges */
function dgGenCrater(ent, P, mesh, ops) {
  const rng = new RNG(P.seed), F = dgFace(ent, P.planeIn), n = P.nIn, d = P.d;
  const M = 40, k = P.kIn, ex = d.clone().addScaledVector(n, -d.dot(n)); if (ex.lengthSq() < 1e-8) ex.copy(F.ex); ex.normalize();
  const ey = new Vector3().crossVectors(n, ex).normalize();
  const rim = [], th = []; const hv = dgHarm(rng, [[2, 0.1], [3, 0.12], [5, 0.1], [8, 0.06]]), hl = dgHarm(rng, [[2, 0.25], [3, 0.3], [5, 0.2], [7, 0.15]]);
  for (let i = 0; i < M; i++) { const a = i / M * TAU; th.push(a); const r = P.rc * (1 + hv(a)); rim.push(P.c.clone().addScaledVector(ex, Math.cos(a) * r * k).addScaledVector(ey, Math.sin(a) * r)); }
  const base = [0, 0.18, 0.36, 0.55, 0.75, 0.92, 1.0, 1.1, 1.24, 1.45, 1.75, 2.15, 2.7, 3.3], lim = dgRayLimit(F, P.c, rim, 0.004);
  const D = P.depth, L = P.rc * P.lip, pit = P.pit;
  const prof = [[0, -D], [0.18, -D * (0.88 + 0.1 * pit)], [0.36, -D * (0.5 + 0.35 * pit)], [0.55, -D * (0.3 + 0.1 * pit)], [0.8, -D * 0.12], [1.0, L * 0.05], [1.18, L * 1.0], [1.5, L * 0.62], [2.2, L * 0.2], [3.3, 0]];
  const H = (i, j, tb, kk) => (0.35 + 0.65 * kk) * dgSpline(prof, tb) * (tb > 1 ? (1 + hl(th[i]) * 0.6) : 1) * (0.92 + 0.16 * hash2(i * 5 + 3, j * 11 + P.seed % 71));
  const g = dgPolar(mesh, F, P.c, n, rim, base, lim, H, P.planeIn, { center: true });
  ops.push({ plane: P.planeIn, ring: g.out });
}

/** a blast dent: a wide, shallow, slightly lopsided bowl pressed into the face - the plate is stretched, not cratered, so there is no lip */
function dgGenDish(ent, P, mesh, ops) {
  const rng = new RNG(P.seed), F = dgFace(ent, P.planeIn), n = P.nIn;
  const ex = F.ex.clone().addScaledVector(n, -F.ex.dot(n)).normalize(), ey = new Vector3().crossVectors(n, ex).normalize();
  const M = 36, rim = [], th = [], hv = dgHarm(rng, [[2, 0.08], [3, 0.06], [5, 0.04]]), sk = dgHarm(rng, [[1, 0.3], [2, 0.12]]);
  for (let i = 0; i < M; i++) { const a = i / M * TAU; th.push(a); const r = P.rc * (1 + hv(a)); rim.push(P.c.clone().addScaledVector(ex, Math.cos(a) * r).addScaledVector(ey, Math.sin(a) * r)); }
  // profile.  Sheet (<= 28 mm: fenders, deck, roof): a nearly flat floor, a steep wall that buckles into creases, a slight shoulder of pushed-out steel.
  // Armour plate: it dishes as a whole between its welded edges - a smooth dome, deepest in the middle, no creases (a blast-loaded clamped plate).
  const base = [0, 0.12, 0.25, 0.35, 0.45, 0.54, 0.62, 0.7, 0.78, 0.85, 0.9, 0.95, 1.0], lim = dgRayLimit(F, P.c, rim, 0.004), D = P.depth, thin = !!P.thin;
  const prof = thin ? [[0, -D], [0.25, -D * 0.97], [0.45, -D * 0.82], [0.62, -D * 0.47], [0.78, -D * 0.13], [0.9, D * 0.045], [1.0, 0]]
    : [[0, -D], [0.2, -D * 0.95], [0.4, -D * 0.8], [0.6, -D * 0.53], [0.78, -D * 0.25], [0.9, -D * 0.08], [1.0, 0]], ph = rng.range(0, TAU);
  const H = (i, j, tb) => {
    const wall = thin ? smoothstep(0.38, 0.6, tb) * (1 - smoothstep(0.84, 0.98, tb)) : 0;
    return dgSpline(prof, Math.min(tb, 1)) * (1 + sk(th[i]) * (1 - tb) * (thin ? 1 : 0.35)) * (1 + 0.16 * wall * Math.sin(th[i] * 7 + ph) * Math.sin(th[i] * 3 + 1.7 * ph)) * (tb > 0 && tb < 1 ? (thin ? 0.97 + 0.06 * hash2(i * 7 + 1, j * 13 + P.seed % 53) : 0.995 + 0.01 * hash2(i * 7 + 1, j * 13 + P.seed % 53)) : 1);
  };
  const g = dgPolar(mesh, F, P.c, n, rim, base, lim, H, P.planeIn, { center: true });
  ops.push({ plane: P.planeIn, ring: g.out });
}

/* ------------------------------ building a plate ------------------------------ */
/** the new triangles of the plate for the given patches: every patch + the flat remainder of each face that carries a hole (polygon minus the outer rings of its patches).
 *  ok = false when a face could not be triangulated cleanly (its area is not polygon - holes: overlapping holes, a ring outside the face ...) - such a set of patches is never used. */
function dgCompose(ent, patches) {
  const mesh = new DgMesh(), ops = [];
  for (const P of patches) {
    const m0 = mesh.snap(), o0 = ops.length;
    try { P.kind === 'pen' ? dgGenPen(ent, P, mesh, ops) : P.kind === 'gouge' ? dgGenGouge(ent, P, mesh, ops) : P.kind === 'dish' ? dgGenDish(ent, P, mesh, ops) : dgGenCrater(ent, P, mesh, ops); }
    catch (err) { console.warn('dgBuild failed', ent.S.id, err && err.message); mesh.rollback(m0); ops.length = o0; }
  }
  const byPlane = new Map(); for (const o of ops) { if (!byPlane.has(o.plane)) byPlane.set(o.plane, []); byPlane.get(o.plane).push(o.ring); }
  let ok = true;
  for (const [plane, rings] of byPlane) {
    const F = dgFace(ent, plane); if (!F) { ok = false; continue; }
    const to2 = (p) => new Vector2(_dgA.copy(p).sub(F.o).dot(F.ex), _dgA.copy(p).sub(F.o).dot(F.ey));
    const contour = F.poly.map(to2), holes = rings.map(r => r.map(to2));
    const all = F.poly.concat(...rings), tris = THREE.ShapeUtils.triangulateShape(contour, holes);
    const vi = all.map(p => mesh.paint(F, p, F.n, p));
    let area = 0;
    for (const t of tris) { mesh.tri(vi[t[0]], vi[t[1]], vi[t[2]], plane); area += _dgC.crossVectors(_dgA.copy(all[t[1]]).sub(all[t[0]]), _dgB.copy(all[t[2]]).sub(all[t[0]])).length() / 2; }
    let want = polyArea(F.poly); for (const r of rings) want -= polyArea(r);
    if (!(want > 0) || Math.abs(area - want) > 0.004 * polyArea(F.poly) + 2e-6) ok = false;
  }
  return { mesh, byPlane, ok };
}
/** geometry of the plate with the given patches (all of them ent.patches, or the subset that is already visible during a replay).  [] -> the stock geometry */
function dgBuild(ent, patches, remember) {
  if (!patches.length) return ent.orig;
  const { mesh, byPlane } = dgCompose(ent, patches);
  const g = dgFlatten(ent, mesh, byPlane);
  if (remember) dgRememberTris(ent, mesh);
  ent.cache.set(patches.map(p => p.id).join(','), g);
  return g;
}
/** the original triangles of the untouched faces + the new ones; non-indexed, with the paint attributes of solidGeometry */
function dgFlatten(ent, mesh, holeFaces) {
  const A = ent.orig.attributes;
  // faces that carry a patch are rebuilt completely: their stock triangles are dropped
  const kept = ent.ranges.filter(r => !holeFaces.has(r.plane));
  let nk = 0; for (const r of kept) nk += r.count;
  // triangles with the winding the vertex normals ask for, degenerate ones removed
  const tri = [];
  for (let q = 0; q < mesh.T.length; q += 3) {
    const a = mesh.T[q], b = mesh.T[q + 1], c = mesh.T[q + 2], P = mesh.P, N = mesh.N;
    _dgA.set(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]); _dgB.set(P[b * 3], P[b * 3 + 1], P[b * 3 + 2]); _dgC.set(P[c * 3], P[c * 3 + 1], P[c * 3 + 2]);
    const gn = new Vector3().crossVectors(_dgD.copy(_dgB).sub(_dgA), _dgC.clone().sub(_dgA)); if (gn.lengthSq() < 1e-16) continue;
    const sn = N[a * 3] + N[b * 3] + N[c * 3], sy = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], sz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2];
    if (gn.x * sn + gn.y * sy + gn.z * sz < 0) tri.push(a, c, b, mesh.tag[q / 3]); else tri.push(a, b, c, mesh.tag[q / 3]);
  }
  mesh._tri = tri;
  const nt = tri.length / 4, total = nk + nt * 3;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), ea = new Float32Array(total * 4), eb = new Float32Array(total * 4), fc = new Float32Array(total), ar = new Float32Array(total);
  let o = 0;
  for (const r of kept) {
    pos.set(A.position.array.subarray(r.start * 3, (r.start + r.count) * 3), o * 3); nor.set(A.normal.array.subarray(r.start * 3, (r.start + r.count) * 3), o * 3);
    uv.set(A.uv.array.subarray(r.start * 2, (r.start + r.count) * 2), o * 2); ea.set(A.aEdgeA.array.subarray(r.start * 4, (r.start + r.count) * 4), o * 4); eb.set(A.aEdgeB.array.subarray(r.start * 4, (r.start + r.count) * 4), o * 4);
    fc.set(A.aFace.array.subarray(r.start, r.start + r.count), o); ar.set(A.aArmor.array.subarray(r.start, r.start + r.count), o); o += r.count;
  }
  for (let q = 0; q < tri.length; q += 4) for (let k = 0; k < 3; k++) {
    const v = tri[q + k];
    pos[o * 3] = mesh.P[v * 3]; pos[o * 3 + 1] = mesh.P[v * 3 + 1]; pos[o * 3 + 2] = mesh.P[v * 3 + 2];
    nor[o * 3] = mesh.N[v * 3]; nor[o * 3 + 1] = mesh.N[v * 3 + 1]; nor[o * 3 + 2] = mesh.N[v * 3 + 2];
    uv[o * 2] = mesh.U[v * 2]; uv[o * 2 + 1] = mesh.U[v * 2 + 1];
    for (let e = 0; e < 4; e++) { ea[o * 4 + e] = mesh.EA[v * 4 + e]; eb[o * 4 + e] = mesh.EB[v * 4 + e]; }
    fc[o] = mesh.FK[v]; ar[o] = mesh.AR[v]; o++;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('aEdgeA', new BufferAttribute(ea, 4)); g.setAttribute('aEdgeB', new BufferAttribute(eb, 4)); g.setAttribute('aFace', new BufferAttribute(fc, 1)); g.setAttribute('aArmor', new BufferAttribute(ar, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
/** triangles (position + normal, part frame) of every rebuilt face, for draping decals over them */
function dgRememberTris(ent, mesh) {
  const per = new Map(), tri = mesh._tri || [];
  for (let q = 0; q < tri.length; q += 4) {
    const tag = tri[q + 3]; if (tag < 0) continue;
    if (!per.has(tag)) per.set(tag, []);
    const L = per.get(tag);
    for (let k = 0; k < 3; k++) { const v = tri[q + k]; L.push(mesh.P[v * 3], mesh.P[v * 3 + 1], mesh.P[v * 3 + 2], mesh.N[v * 3], mesh.N[v * 3 + 1], mesh.N[v * 3 + 2]); }
  }
  ent.faceTris.clear(); for (const [k, L] of per) ent.faceTris.set(k, new Float32Array(L));
}
/** triangles a decal is draped over for one face of a damaged plate: the rebuilt face itself, plus the flat faces of the plates beside it that lie in the same plane (the hull is made of
 *  overlapping slabs; the soot and scorch of a hit do not stop at their hairline seams).  Float32Array of (x,y,z, nx,ny,nz) x 3 per triangle, part frame. */
/** the outer plate triangles of one vehicle part that a mark at c (part frame, normal n, radius r) can lie on: faces that look roughly the same way and are not far behind or in front of the hit
 *  (so a mark next to an edge or a corner folds over onto the neighbouring face instead of sticking out into the air).  Holes cut by earlier shots come along.  { tris (6 floats per vertex), ids } or null */
function dgDrapeAround(partName, c, n, r) {
  const L = [], ids = new Set(), A = new Vector3(), B = new Vector3(), C = new Vector3(), U = new Vector3(), W = new Vector3();
  for (const S of TANK.solids) {
    if (S.part !== partName || !S.mesh || S.era || S.disabled || S.group === 'internal' || S.bounds.distanceToPoint(c) > r) continue;
    const ent = DG.ents.get(S.id); let g = S.mesh.geometry; if (ent && ent.patches.length) g = ent.cache.get(ent.patches.map(p => p.id).join(',')) || dgBuild(ent, ent.patches, false);
    const P = g.attributes.position, N = g.attributes.normal, F = g.attributes.aFace; let any = false;
    for (let t = 0; t + 2 < P.count; t += 3) {
      const fk = F ? F.getX(t) : 0; if (fk > 1.5 && fk < 2.5) continue;                              // inner faces
      A.fromBufferAttribute(P, t); B.fromBufferAttribute(P, t + 1); C.fromBufferAttribute(P, t + 2);
      U.subVectors(B, A); W.subVectors(C, A); U.cross(W); const l = U.length(); if (l < 1e-9) continue; U.multiplyScalar(1 / l); if (U.dot(n) < 0.25) continue;      // looks the other way / edge-on
      const mx = (A.x + B.x + C.x) / 3, my = (A.y + B.y + C.y) / 3, mz = (A.z + B.z + C.z) / 3, rad = Math.sqrt(Math.max(A.distanceToSquared(_dgA.set(mx, my, mz)), B.distanceToSquared(_dgA), C.distanceToSquared(_dgA)));
      if (_dgA.distanceTo(c) - rad > r) continue;
      const h = U.dot(_dgB.copy(A).sub(c)) / Math.max(0.25, U.dot(n)); if (h < -0.16 || h > 0.07) continue;     // a face well behind (another layer) or in front (an overhang) of the hit surface
      for (const [p, k] of [[A, t], [B, t + 1], [C, t + 2]]) L.push(p.x, p.y, p.z, N.getX(k), N.getY(k), N.getZ(k));
      any = true;
    }
    if (any) ids.add(S.id);
  }
  return L.length ? { tris: new Float32Array(L), ids } : null;
}
function dgDrapeFor(ent, plane) {
  const base = ent.faceTris.get(plane); if (!base) return null;
  ent.extra = ent.extra || new Map();
  let ex = ent.extra.get(plane);
  if (!ex) {
    const S = ent.S, pl = S.planes[plane], L = [];
    for (const Q of TANK.solids) {
      if (Q === S || Q.part !== S.part || !Q.mesh || Q.era || Q.disabled) continue;
      for (const f of Q.faces) {
        const q = Q.planes[f.plane]; if (q.n.dot(pl.n) < 0.9995 || Math.abs(q.d - pl.d) > 0.004) continue;
        const poly = polyNormal(f.poly).dot(pl.n) < 0 ? f.poly.slice().reverse() : f.poly;
        for (let i = 1; i < poly.length - 1; i++) for (const v of [poly[0], poly[i], poly[i + 1]]) L.push(v.x, v.y, v.z, pl.n.x, pl.n.y, pl.n.z);
      }
    }
    ex = new Float32Array(L); ent.extra.set(plane, ex);
  }
  if (!ex.length) return base;
  const out = new Float32Array(base.length + ex.length); out.set(base, 0); out.set(ex, base.length);
  return out;
}

/* ------------------------------ shot bores (see-through holes cut through whatever is in the way) ------------------------------ */
/** a hole through the vehicle as a straight, ragged cylinder: the shader discards every surface fragment inside it (U.bore, BORE_GLSL in 20_materials.js) and a torn liner follows the walls.
 *  b = { part, c, d, a (part frame), rho, h, p (outline), lam0, lam1 (range along d), rep, T (replay time of the hit), on, liner, inner } */
function dgBoreAdd(out, P) {
  const rd = P.rd;
  const b = { id: P.id, P, part: P.S.part, key: rd ? rd.key : null, att: P.att || null, c: P.c.clone(), d: P.d.clone(), a: P.qa.clone(), sq: P.sq, h: P.shape.h, p: P.shape.p, rep: P.rep, T: P.T, on: false, rho: 0, lam0: -0.03, lam1: 0.1, liner: null };
  if (P.mode === 'mesh') {                                  // the plate's own mesh has the hole: the bore only has to cut the neighbours and the plates inside
    const base = P.rin * 1.04;
    const cI = Math.max(0.2, -P.d.dot(P.nIn)), cO = Math.max(0.2, P.d.dot(P.nOut));
    b.rho = base * 0.985;
    b.lam0 = -(base * 1.25 * Math.min(3, P.sq * Math.sqrt(1 - cI * cI) / cI) + 0.012); b.lam1 = P.path + P.rex * 1.3 * Math.min(3, P.sq * Math.sqrt(1 - cO * cO) / cO) + 0.02;
  } else {
    let r = P.rin;                                          // about the size of the hole a plate's own mesh would get (1.04 rin): a body never passes a hole smaller than itself
    if (rd) { const s = clamp(P.c.clone().sub(rd.surf.c).dot(rd.surf.u), rd.z0, rd.z1); r = Math.min(P.rin * 0.85, 0.38 * rd.surf.rAt(s)); }
    b.rho = r;
    const w = dgBuildLiner(P, b);
    if (!w) {
      DG.why['noLiner:' + P.S.id] = (DG.why['noLiner:' + P.S.id] || 0) + 1;
      if (!P.blastHole) return null;
      b.lam0 = -0.03; b.lam1 = P.path + 0.03; DG.bores.push(b); out.bores.push(b); return b;      // a blast hole wider than the plates around it: the plate is cut through anyway
    }
    b.lam0 = w.lam0 - 0.012; b.lam1 = w.lam1 + 0.02; b.cover = w.cover; b.gaps = w.gaps;          // (debugging aids: share of the liner lines that found a wall / that cross a surface with no wall)
    b.liner = new Mesh(w.geo, MAT.paint); b.liner.castShadow = false; b.liner.receiveShadow = true; b.liner.frustumCulled = false; b.liner.visible = false; b.liner.name = 'dgLiner';
    P.S.partObj.add(b.liner);
    if (rd) dgInnerShell(rd, P.S.part);
  }
  DG.bores.push(b); out.bores.push(b);
  return b;
}
/** along the line base + lam d: where it enters the plates near the hole (first surface) and where it leaves them (the same solids' exit) - { ls, le } in lam, or null.
 *  lamE = where this line crosses the plane of the face that was hit: the search window sits there (a fixed window around base missed the lines above and below the axis of a grazing
 *  shot, which cross the face far before / behind the hit point - the liner had holes and the hole looked transparent). */
function dgPlateWall(P, base, d, lamE = 0) {
  const O = base.clone().addScaledVector(d, lamE - 0.3), hits = [];
  for (const Q of TANK.solids) {
    if (Q.part !== P.S.part || Q.era || Q.disabled || Q.kind === 'soft') continue;
    const r = Q.rayLocal(O, d, 2.0); if (!r || r.t0 < 0.15 || r.t0 > 0.45) continue;      // only the slabs whose surface is within ~0.15 m of the plane where the hole was made
    hits.push(r);
  }
  if (!hits.length) return null;
  let t0 = Infinity; for (const r of hits) t0 = Math.min(t0, r.t0);
  let t1 = -Infinity; for (const r of hits) if (r.t0 <= t0 + 0.12) t1 = Math.max(t1, r.t1);
  t1 = Math.min(t1, t0 + Math.max(0.12, P.path * 1.6 + 0.06));
  return t1 - t0 > 0.0015 ? { ls: lamE + t0 - 0.3, le: lamE + t1 - 0.3 } : null;
}

/* ------------------------------ the drawn surface of the fittings ------------------------------ */
/** A fitting (hatch lid, sight housing, box ...) has a ballistic plate that only approximates its drawn shape (the gunner's lid is drawn up to 4 cm above its plate).  Marks on a fitting are
 *  draped over its DRAWN triangles and the liner of a hole through it follows them.  dgVis(part) = the merged detail meshes of the part with a coarse grid of their triangles, built on first use
 *  (or by dgVisWarm after boot).  Grid positions come from the stock geometry (75_breakage.js keeps it in _brO while it collapses wrecked pieces); the tests read the current positions, so
 *  collapsed triangles drop out by themselves.  DG_VIS_KEYS: 2 = solid enough to line a hole, 1 = marks only (glass, nets, ropes, cables: neither). */
const DG_VIS_KEYS = { paint: 2, steel: 2, darkSteel: 2, gunBlue: 2, mtSleeve: 2, rubber: 1, gqCap: 1, canvas: 1, tuTarp: 1, tuYellow: 1 };
const DG_VIS_CELL = 0.1;
const dgCellKey = (x, y, z) => ((x + 1024) * 2048 + (y + 1024)) * 2048 + (z + 1024);
function dgVis(partName) {
  if (!DG.vis) DG.vis = new Map();
  let V = DG.vis.get(partName); if (V) return V;
  V = []; const C = DG_VIS_CELL;
  for (const m of afPart(partName).children) {
    if (!m.isMesh || m.isInstancedMesh || !/^(hullDetail|turretDetail|gunDetail|gqEquip):/.test(m.name)) continue;
    const g = m.geometry, lvl = DG_VIS_KEYS[m.name.slice(m.name.indexOf(':') + 1)]; if (!lvl || g.index) continue;
    const P = g._brO || g.attributes.position.array, nt = Math.floor(P.length / 9), cells = new Map();
    for (let t = 0; t < nt; t++) {
      const o = t * 9;
      const x0 = Math.floor(Math.min(P[o], P[o + 3], P[o + 6]) / C), x1 = Math.floor(Math.max(P[o], P[o + 3], P[o + 6]) / C);
      const y0 = Math.floor(Math.min(P[o + 1], P[o + 4], P[o + 7]) / C), y1 = Math.floor(Math.max(P[o + 1], P[o + 4], P[o + 7]) / C);
      const z0 = Math.floor(Math.min(P[o + 2], P[o + 5], P[o + 8]) / C), z1 = Math.floor(Math.max(P[o + 2], P[o + 5], P[o + 8]) / C);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 400) continue;
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = dgCellKey(x, y, z); let L = cells.get(k); if (!L) cells.set(k, L = []); L.push(t); }
    }
    V.push({ mesh: m, lvl, cells, stamp: new Uint32Array(nt), q: 0 });
  }
  DG.vis.set(partName, V); return V;
}
function dgVisWarm() { for (const k of ['turret', 'hull', 'gun']) dgVis(k); }
/** f(entry, t) once for every triangle t of the part's detail meshes (level >= lvl) whose grid cells touch the box lo..hi (part frame) */
function dgVisEach(partName, lo, hi, lvl, f) {
  const C = DG_VIS_CELL, x0 = Math.floor(lo.x / C), x1 = Math.floor(hi.x / C), y0 = Math.floor(lo.y / C), y1 = Math.floor(hi.y / C), z0 = Math.floor(lo.z / C), z1 = Math.floor(hi.z / C);
  for (const e of dgVis(partName)) {
    if (e.lvl < lvl) continue;
    if (++e.q >= 0xfffffff0) { e.stamp.fill(0); e.q = 1; }
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const L = e.cells.get(dgCellKey(x, y, z)); if (!L) continue;
      for (const t of L) { if (e.stamp[t] === e.q) continue; e.stamp[t] = e.q; f(e, t); }
    }
  }
}
/** crossings of the segment o + t dir (0 <= t <= len, part frame) with the drawn surface, sorted: [{ t, front (the surface faces the ray, by its vertex normals), n }] */
function dgVisRay(partName, o, dir, len, lvl) {
  const lo = new Vector3(Math.min(o.x, o.x + dir.x * len), Math.min(o.y, o.y + dir.y * len), Math.min(o.z, o.z + dir.z * len)), hi = new Vector3(Math.max(o.x, o.x + dir.x * len), Math.max(o.y, o.y + dir.y * len), Math.max(o.z, o.z + dir.z * len));
  const out = [], A = new Vector3(), e1 = new Vector3(), e2 = new Vector3(), pv = new Vector3(), tv = new Vector3(), qv = new Vector3();
  dgVisEach(partName, lo, hi, lvl, (e, t) => {
    const P = e.mesh.geometry.attributes.position.array, o9 = t * 9;
    A.set(P[o9], P[o9 + 1], P[o9 + 2]); e1.set(P[o9 + 3] - A.x, P[o9 + 4] - A.y, P[o9 + 5] - A.z); e2.set(P[o9 + 6] - A.x, P[o9 + 7] - A.y, P[o9 + 8] - A.z);
    pv.crossVectors(dir, e2); const det = e1.dot(pv); if (Math.abs(det) < 1e-12) return;
    const inv = 1 / det, eps = 1e-6; tv.subVectors(o, A); const u = tv.dot(pv) * inv; if (u < -eps || u > 1 + eps) return;          // (inclusive: a line through a shared edge or the
    qv.crossVectors(tv, e1); const v = dir.dot(qv) * inv; if (v < -eps || u + v > 1 + eps) return;                                    //  centre vertex of a lathe must not slip through)
    const tt = e2.dot(qv) * inv; if (tt < 0 || tt > len) return;
    const N = e.mesh.geometry.attributes.normal.array, n = new Vector3(N[o9] + N[o9 + 3] + N[o9 + 6], N[o9 + 1] + N[o9 + 4] + N[o9 + 7], N[o9 + 2] + N[o9 + 5] + N[o9 + 8]).normalize();
    out.push({ t: tt, front: n.dot(dir) < 0, n, e, tri: t });
  });
  out.sort((a, b) => a.t - b.t);
  return out.filter((h, i) => !i || h.t - out[i - 1].t > 1e-5 || h.front !== out[i - 1].front);                                   // the same crossing found in several triangles
}
/** the breakable attachment (30_geom.js ATT) a triangle of a merged detail mesh belongs to, or null (structure) */
function dgTriAtt(mesh, t) {
  const pcs = mesh.userData.pieces; if (!pcs) return null;
  const v = t * 3; let lo = 0, hi = pcs.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1, p = pcs[m]; if (v < p.start) hi = m - 1; else if (v >= p.start + p.count) lo = m + 1; else return p.att; }
  return null;
}
/** the first drawn surface along the segment that faces the ray: { p, n, t, att } or null */
function dgVisHit(partName, o, dir, len) {
  const h = dgVisRay(partName, o, dir, len, 1).find(x => x.front);
  return h ? { p: o.clone().addScaledVector(dir, h.t), n: h.n, t: h.t, att: dgTriAtt(h.e.mesh, h.tri) } : null;
}
/** the stretches of the line o + t d (0..len) that lie inside the drawn shapes (closed shapes merged, touching stretches joined): [[t0, t1], ...] */
function dgVisInside(partName, o, d, len) {
  const H = dgVisRay(partName, o, d, len, 2), iv = [];
  let dep = 0, s0 = 0;
  for (const h of H) {
    if (h.front) { if (dep === 0) s0 = h.t; dep++; }
    else if (dep > 0) { dep--; if (dep === 0) iv.push([s0, h.t]); }
  }
  if (dep > 0) iv.push([s0, len]);                                    // an open shape: the line never leaves it
  const M = []; for (const v of iv) { const l = M[M.length - 1]; if (l && v[0] - l[1] < 0.004) l[1] = Math.max(l[1], v[1]); else M.push(v.slice()); }
  return M;
}
/** the stretch [a, b] of an interval list that overlaps [a0, b0] the most; null when the nearest one is more than tol away */
function dgPickIv(M, a0, b0, tol) { let best = null, bo = -1e9; for (const v of M) { const ov = Math.min(v[1], b0) - Math.max(v[0], a0); if (ov > bo) { bo = ov; best = v; } } return best && bo >= -tol ? best : null; }
/** a fitting's drawn shape along the bore AXIS: the stretch (lam) that holds its ballistic plate (the drawn shape may sit cm above / below the plate, which a grazing shot stretches
 *  to a decimetre along the line).  { a0, a1 } or null when nothing is drawn there */
function dgVisAxis(P) {
  const pre = Math.min(0.35, 0.06 / Math.max(P.cosIn, 0.12)), span = 2 * pre + Math.max(0.32, P.path * 1.6 + 0.12);
  const v = dgPickIv(dgVisInside(P.S.part, P.c.clone().addScaledVector(P.d, -pre), P.d, span), pre, pre + Math.max(P.path, 0.004), pre);
  return v ? { a0: v[0] - pre, a1: Math.min(v[1], v[0] + Math.max(0.2, P.path * 1.6 + 0.06)) - pre } : null;
}
/** a liner line through a fitting: the stretch of the line inside its drawn shape that matches the axis stretch ax (moved by lamE, the line's own crossing of the plate's plane) -
 *  { ls, le } in lam, or null.  A hollow housing drawn as a closed box is lined right through (a tunnel instead of a view into an empty shell). */
function dgVisWall(P, base, d, lamE, ax) {
  if (!ax) return null;
  const lo = lamE + ax.a0, hi = lamE + ax.a1, L0 = lo - 0.12, span = hi - lo + 0.24;
  const v = dgPickIv(dgVisInside(P.S.part, base.clone().addScaledVector(d, L0), d, span), 0.12, 0.12 + hi - lo, 0.05); if (!v) return null;
  const le = Math.min(v[1], v[0] + Math.max(0.2, P.path * 1.6 + 0.06));
  return le - v[0] > 0.0015 ? { ls: L0 + v[0], le: L0 + le } : null;
}
/** the triangles a mark on a FITTING lies on: the drawn triangles around it that look roughly the same way (plus the plates, dgDrapeAround), so the mark follows the real shape of the
 *  fitting, folds down onto the armour beside it and never floats in the air or paints over the parts that stand up from it.  { tris, ids } or null */
function dgDrapeVisual(partName, c, n, r) {
  const base = dgDrapeAround(partName, c, n, r), L = base ? Array.from(base.tris) : [], ids = base ? base.ids : new Set();
  const A = new Vector3(), B = new Vector3(), C = new Vector3(), U = new Vector3(), W = new Vector3(), M = new Vector3();
  dgVisEach(partName, c.clone().subScalar(r), c.clone().addScalar(r), 1, (e, t) => {
    const g = e.mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, o = t * 9;
    A.set(P[o], P[o + 1], P[o + 2]); B.set(P[o + 3], P[o + 4], P[o + 5]); C.set(P[o + 6], P[o + 7], P[o + 8]);
    U.subVectors(B, A); W.subVectors(C, A); U.cross(W); const l = U.length(); if (l < 1e-9) return; U.multiplyScalar(1 / l);
    if (U.x * (N[o] + N[o + 3] + N[o + 6]) + U.y * (N[o + 1] + N[o + 4] + N[o + 7]) + U.z * (N[o + 2] + N[o + 5] + N[o + 8]) < 0) U.negate();
    if (U.dot(n) < 0.25) return;                                                                    // looks the other way / edge-on
    M.set((A.x + B.x + C.x) / 3, (A.y + B.y + C.y) / 3, (A.z + B.z + C.z) / 3);
    const rad = Math.sqrt(Math.max(A.distanceToSquared(M), B.distanceToSquared(M), C.distanceToSquared(M))); if (M.distanceTo(c) - rad > r) return;
    const h = U.dot(_dgB.copy(A).sub(c)) / Math.max(0.25, U.dot(n)); if (h < -0.16 || h > 0.07) return;
    for (const k of [0, 3, 6]) L.push(P[o + k], P[o + k + 1], P[o + k + 2], N[o + k], N[o + k + 1], N[o + k + 2]);
  });
  return L.length ? { tris: new Float32Array(L), ids } : null;
}
/** the same for a round part (barrel, drum, cupola): the stretch of the line that lies in the material - inside the outer surface and outside the inner one (the bore of the barrel, the inside
 *  of a shell).  A shot that only grazes the part crosses the outer surface twice and never reaches the inside: that chord is the wall.  Picks the first stretch that overlaps [lamA + 0.03, lamB - 0.03]. */
function dgRoundWall(rd, base, d, lamA, lamB) {
  const S0 = rd.surf, step = 0.0007, v = new Vector3(), p = new Vector3();
  const solid = (lam) => {                                 // > 0 inside the material (how deep, signed), <= 0 in the air
    p.copy(base).addScaledVector(d, lam); v.copy(p).sub(S0.c); const s = v.dot(S0.u); v.addScaledVector(S0.u, -s);
    if (s < rd.z0 || s > rd.z1) return -1;
    const dist = v.length(); return Math.min(S0.rAt(s) - dist, dist - rd.innerAt(s));
  };
  const refine = (a, b) => { let fa = solid(a); for (let i = 0; i < 10; i++) { const m = (a + b) / 2, fm = solid(m); if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m; } return (a + b) / 2; };
  let start = null, prev = lamA, ps = solid(lamA) > 0;
  if (ps) start = lamA;
  for (let lam = lamA + step; lam <= lamB + 1e-9; lam += step) {
    const sd = solid(lam) > 0;
    if (sd && !ps) start = refine(prev, lam);
    if (!sd && ps) { const end = refine(prev, lam); if (end > lamA + 0.03 && start < lamB - 0.03 && end - start > 0.0015) return { ls: start, le: end }; start = null; }
    ps = sd; prev = lam;
  }
  if (ps && start !== null && lamB - start > 0.0015) return { ls: start, le: lamB };
  return null;
}
/** the torn liner of a cut-mode hole: one ruled wall per angle between the first surface and the last one, normals pointing at the axis.  Returns { geo, lam0, lam1 } or null. */
function dgBuildLiner(P, b) {
  const d = P.d, M = 40, K = 5, rd = P.rd, lines = [], mesh = new DgMesh(), dn = d.dot(P.nIn), fit = !rd && P.S.noVisual && !P.S.mesh && !DG.win0, ax = fit ? dgVisAxis(P) : null;
  let lmin = 1e9, lmax = -1e9;
  for (let i = 0; i < M; i++) {
    const th = i / M * TAU, rho = dgBoreRho(b.rho, P.shape, th);
    const base = P.c.clone().add(dgBorePerp(P, rho, th));
    const lamE = DG.win0 ? 0 : Math.abs(dn) > 1e-4 ? _dgB.copy(P.c).sub(base).dot(P.nIn) / dn : 0;          // where this line crosses the plane of the face that was hit (DG.win0: old fixed window)
    const w = rd ? dgRoundWall(rd, base, d, Math.min(0, lamE) - 0.06, Math.max(0, lamE) + P.path * 1.8 + 0.12)      // round part: the curved wall can be crossed anywhere between its facet's plane and the hit
      : ax ? dgVisWall(P, base, d, lamE, ax) : dgPlateWall(P, base, d, lamE);                                       // a fitting: its drawn shape
    lines.push(w ? { base, lamE, ls: w.ls, le: w.le } : { base, lamE, ls: 0, le: 0, none: true });
  }
  if (ax) {
    // the drawn shape must be ONE coherent body along the bore: lines that found another part of it (the next tube of a smoke bank, the end cap of a sight) are dropped, and when too few
    // lines agree the plate walls are used instead - a liner bridging two tubes would float in the air as a ribbon
    const ok = lines.filter(L => !L.none), med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    if (ok.length) {
      const s0 = med(ok.map(L => L.ls - L.lamE)), e0 = med(ok.map(L => L.le - L.lamE)), tol = 0.025 + 0.012 / Math.max(P.cosIn, 0.15);
      for (const L of ok) if (Math.abs(L.ls - L.lamE - s0) > tol || Math.abs(L.le - L.lamE - e0) > Math.max(tol, 0.2 * (e0 - s0))) L.none = true;
    }
    if (lines.filter(L => !L.none).length < M * 0.6) for (const L of lines) { const w = dgPlateWall(P, L.base, d, L.lamE); if (w) { L.ls = w.ls; L.le = w.le; L.none = false; } else L.none = true; }
  }
  for (let i = 0; i < M; i++) { const L = lines[i]; if (L.none) lines[i] = null; else { lmin = Math.min(lmin, L.ls); lmax = Math.max(lmax, L.le); } }
  if (lmin > lmax) return null;
  const rows = [], seed = (P.seed % 997) / 997;
  for (let k = 0; k <= K; k++) {
    const row = [];
    for (let i = 0; i < M; i++) {
      const L = lines[i]; if (!L) { row.push(-1); continue; }
      const s = k / K, lam = L.ls + (L.le - L.ls) * s, wob = (k === 0 || k === K) ? 0 : 0.10 * (hash2(i * 3 + P.seed % 101, k * 7 + 5) - 0.5) * 2 * Math.sin(Math.PI * s);
      const rad = _dgA.copy(L.base).sub(P.c); rad.addScaledVector(d, -rad.dot(d));                      // from the axis to the wall point
      const p = P.c.clone().addScaledVector(d, lam).add(rad.multiplyScalar(1 + wob));
      const nrm = new Vector3().copy(P.c).addScaledVector(d, lam).sub(p);                                  // towards the axis
      if (nrm.lengthSq() < 1e-12) nrm.set(0, 1, 0);
      row.push(mesh.torn(p, nrm.normalize(), s * (L.le - L.ls), i / M, seed));
    }
    rows.push(row);
  }
  let any = false;
  const jump = (A, B) => Math.abs(A.ls - A.lamE - B.ls + B.lamE) > 0.025 || Math.abs(A.le - A.lamE - B.le + B.lamE) > 0.025 + 0.15 * (A.le - A.ls);     // (fittings: neighbours on different surfaces are not joined)
  for (let k = 0; k < K; k++) for (let i = 0; i < M; i++) {
    const i1 = (i + 1) % M, a = rows[k][i], c = rows[k][i1], e = rows[k + 1][i1], g = rows[k + 1][i];
    if (a < 0 || c < 0 || e < 0 || g < 0) continue;
    if (ax && jump(lines[i], lines[i1])) continue;
    mesh.tri(a, c, e); mesh.tri(a, e, g); any = true;
  }
  if (!any) return null;
  // debugging aid: lines without a wall that still cross a surface inside the bore's range (the cut opens it and nothing lines it -> a see-through gap)
  let gaps = 0;
  if (DG.audit) for (let i = 0; i < M; i++) {
    if (lines[i]) continue;
    const th = i / M * TAU, base = P.c.clone().add(dgBorePerp(P, dgBoreRho(b.rho, P.shape, th), th)), o = base.clone().addScaledVector(d, lmin - 0.012), len = lmax - lmin + 0.032;
    const hit = rd ? !!dgRoundWall(rd, base, d, lmin - 0.012, lmax + 0.02) : ax ? dgVisRay(P.S.part, o, d, len, 2).length > 0
      : TANK.solids.some(Q => Q.part === P.S.part && !Q.era && !Q.disabled && Q.kind !== 'soft' && (() => { const r = Q.rayLocal(o, d, len); return r && r.t1 > 0 && r.t0 < len; })());
    if (hit) gaps++;
  }
  return { geo: dgMeshGeometry(mesh), lam0: lmin, lam1: lmax, cover: lines.filter(Boolean).length / M, gaps: gaps / M };
}
/** a plain BufferGeometry from the triangles of a DgMesh (paint-shader attributes, triangles oriented from the vertex normals) */
function dgMeshGeometry(mesh) {
  const nt = mesh.T.length / 3, total = nt * 3;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), ea = new Float32Array(total * 4), eb = new Float32Array(total * 4), fc = new Float32Array(total), ar = new Float32Array(total);
  let o = 0;
  for (let q = 0; q < mesh.T.length; q += 3) {
    let a = mesh.T[q], b = mesh.T[q + 1], c = mesh.T[q + 2];
    const P = mesh.P, N = mesh.N;
    _dgA.set(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]); _dgB.set(P[b * 3], P[b * 3 + 1], P[b * 3 + 2]); _dgC.set(P[c * 3], P[c * 3 + 1], P[c * 3 + 2]);
    const gn = new Vector3().crossVectors(_dgD.copy(_dgB).sub(_dgA), _dgC.clone().sub(_dgA));
    if (gn.x * (N[a * 3] + N[b * 3] + N[c * 3]) + gn.y * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + gn.z * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]) < 0) { const t = b; b = c; c = t; }
    for (const v of [a, b, c]) {
      pos[o * 3] = mesh.P[v * 3]; pos[o * 3 + 1] = mesh.P[v * 3 + 1]; pos[o * 3 + 2] = mesh.P[v * 3 + 2];
      nor[o * 3] = mesh.N[v * 3]; nor[o * 3 + 1] = mesh.N[v * 3 + 1]; nor[o * 3 + 2] = mesh.N[v * 3 + 2];
      uv[o * 2] = mesh.U[v * 2]; uv[o * 2 + 1] = mesh.U[v * 2 + 1];
      for (let e = 0; e < 4; e++) { ea[o * 4 + e] = mesh.EA[v * 4 + e]; eb[o * 4 + e] = mesh.EB[v * 4 + e]; }
      fc[o] = mesh.FK[v]; ar[o] = mesh.AR[v]; o++;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('aEdgeA', new BufferAttribute(ea, 4)); g.setAttribute('aEdgeB', new BufferAttribute(eb, 4)); g.setAttribute('aFace', new BufferAttribute(fc, 1)); g.setAttribute('aArmor', new BufferAttribute(ar, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
function dgInnerMat() {
  if (!MAT.dgInner) {
    const mm = new MeshStandardMaterial({ color: 0x191a19, roughness: 0.78, metalness: 0.5, envMapIntensity: 0.25 });
    mm.onBeforeCompile = mtPatchBore; mm.customProgramCacheKey = () => 'dmBore1';
    MAT.dgInner = registerXray(mm, 0.85);
  }
  return MAT.dgInner;
}
/** the inside of a hollow round part (the bore of the barrel, the empty shell of a fuel drum): a dark surface of revolution facing inwards.  Without it you would look straight through the part. */
function dgInnerShell(rd, partName) {
  let m = DG.inner.get(rd.key); if (m) return m;
  dgInnerMat();
  const surf = rd.surf, [e1, e2] = perpBasis(surf.u), NS = 28, NA = 40, pos = [], nor = [], idx = [];
  for (let j = 0; j <= NS; j++) {
    const s = lerp(rd.z0, rd.z1, j / NS), r = rd.innerAt(s);
    for (let i = 0; i <= NA; i++) {
      const a = i / NA * TAU, rad = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
      const p = surf.c.clone().addScaledVector(surf.u, s).addScaledVector(rad, r);
      pos.push(p.x, p.y, p.z); nor.push(-rad.x, -rad.y, -rad.z);
    }
  }
  for (let j = 0; j < NS; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, c = a + NA + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
  // the winding must make the faces look inwards: test one triangle against its normal and flip every triangle when it is the wrong way round
  { const P = g.attributes.position, N = g.attributes.normal, i0 = idx[0], i1 = idx[1], i2 = idx[2];
    const gn = new Vector3().crossVectors(new Vector3().fromBufferAttribute(P, i1).sub(new Vector3().fromBufferAttribute(P, i0)), new Vector3().fromBufferAttribute(P, i2).sub(new Vector3().fromBufferAttribute(P, i0)));
    if (gn.dot(new Vector3().fromBufferAttribute(N, i0)) < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.index.needsUpdate = true; } }
  g.computeBoundingSphere();
  m = new Mesh(g, MAT.dgInner); m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; m.visible = false; m.name = 'dgInner:' + rd.key;
  afPart(partName).add(m); DG.inner.set(rd.key, m);
  return m;
}
/** every frame: the active bores in WORLD space for the shaders (the vehicle may have been turned, the turret may lie on the floor ...) */
function dgFrame() {
  // a hole in a fitting that 75_breakage.js has replaced by its wreck (bent, holed, torn, gone) is shown by the wreck: its bore, liner and inner shell are off
  const W = typeof BR !== 'undefined' ? BR.wreckedAtt : null, live = (b) => b.on && !(b.att && W && W.has(b.att));
  for (const b of DG.bores) if (b.liner) { const v = live(b); if (b.liner.visible !== v) b.liner.visible = v; }
  for (const [key, m] of DG.inner) { const v = DG.bores.some(b => b.key === key && live(b)); if (m.visible !== v) m.visible = v; }
  const act = DG.bores.filter(live).slice(-16);
  U.boreN.value = act.length;
  const V = U.bore.value;
  for (let k = 0; k < act.length; k++) {
    const b = act[k], part = afPart(b.part); part.updateWorldMatrix(true, false);
    const M = part.matrixWorld, c = _dgA.copy(b.c).applyMatrix4(M), d = _dgB.copy(b.d).transformDirection(M), a = _dgC.copy(b.a).transformDirection(M);
    V[k * 5].set(c.x, c.y, c.z, b.lam0); V[k * 5 + 1].set(d.x, d.y, d.z, b.lam1); V[k * 5 + 2].set(a.x, a.y, a.z, b.sq || 1);
    V[k * 5 + 3].set(b.rho, b.h[0], b.h[1], b.h[2]); V[k * 5 + 4].set(b.p[0], b.p[1], b.p[2], 0);
  }
}

/* ------------------------------ replay / lifetime ------------------------------ */
/** the plates show the patches that exist at replay time T (older shots always, this shot once its hit has happened) */
function dgAt(rep, T) {
  const dg = rep._dg; if (!dg) return;
  for (const ent of dg.ents) {
    const vis = ent.patches.filter(p => p.rep !== rep || p.T <= T);
    const key = vis.map(p => p.id).join(',');
    if (key === ent.key) continue;
    ent.key = key;
    let g = ent.cache.get(key); if (!g) g = dgBuild(ent, vis, false);
    if (ent.S.mesh.geometry !== g) ent.S.mesh.geometry = g;
    if (ent.cache.size > 10) for (const [k, v] of ent.cache) if (v !== g && k !== key) { v.dispose(); ent.cache.delete(k); }       // keep the memory of long sessions bounded
  }
  // bores: the holes of this shot open when the round gets there, the holes of older shots are open
  if (DG.bores.length) {
    const W = typeof BR !== 'undefined' ? BR.wreckedAtt : null, live = (b) => b.on && !(b.att && W && W.has(b.att));      // (same rule as dgFrame)
    for (const b of DG.bores) { b.on = b.rep !== rep || T >= b.T; if (b.liner) b.liner.visible = live(b); }
    for (const [key, m] of DG.inner) m.visible = DG.bores.some(b => b.key === key && live(b));
  }
  // plates blown away: gone from the moment of the blast (their marks with them, 75_breakage.js brHideMarks)
  if (DG.gone.length) {
    DG.goneNow.clear();
    for (const g of DG.gone) { const off = g.rep !== rep || T >= g.T; if (off) DG.goneNow.add(g.S.id); if (g.S.mesh && g.S.mesh.visible === off) g.S.mesh.visible = !off; }
    if (typeof brHideMarks === 'function') brHideMarks();
  }
  // glowing metal: the holes of this shot are hot
  let h = 0; for (const p of dg.patches.concat(dg.bores.map(b => b.P))) if (T >= p.T) h = Math.max(h, Math.exp(-(T - p.T) / 9));
  U.dgHeat.value = h;
}
/** back to intact plates */
function dgClear() {
  for (const ent of DG.ents.values()) {
    if (ent.S.mesh) ent.S.mesh.geometry = ent.orig;
    for (const g of ent.cache.values()) if (g !== ent.orig) g.dispose();
    ent.cache.clear(); ent.patches.length = 0; ent.key = '';
  }
  DG.ents.clear(); U.dgHeat.value = 0;
  for (const b of DG.bores) if (b.liner) { if (b.liner.parent) b.liner.parent.remove(b.liner); b.liner.geometry.dispose(); }
  DG.bores.length = 0; U.boreN.value = 0;
  for (const m of DG.inner.values()) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); }
  DG.inner.clear();
  for (const dm of DG.hidden) dm.visible = true; DG.hidden.length = 0;
  if (DG.gone.length) { for (const g of DG.gone) { if (g.S.mesh) g.S.mesh.visible = true; g.S.blown = false; } DG.gone.length = 0; DG.goneNow.clear(); if (typeof refreshToggles === 'function') refreshToggles(); }
  for (const r of REPLAY.history) r._dg = null;
  if (REPLAY.rep) REPLAY.rep._dg = null;
}
if (typeof window !== 'undefined') window.DGLAB = { DG, dgPlanShot, dgBuild, dgAt, dgClear, dgVisWarm, dgVisHit };

'use strict';
/* ============================================================================
   73_aftermath.js : the vehicle AFTER a shot - what you see with X-ray OFF.

   * Persistent surface damage: afBuildMarks(rep) turns the replay's decal list (+ reactive tiles that fired + fire soot) into long-lived marks built by makeDamageMark()
     (72_damage_marks.js).  They are children of the hull / turret / gun, so they ride along with the vehicle and stay until "repair" (the oldest are dropped past AF_MAX_MARKS).
   * The wreck itself (turret on the floor, reactive tiles gone, burnt module looks) is simply the replay's FINAL state, applyReplay(T_total); closing the replay KEEPS it
     (closeReplay(false)); firing again / repairing puts the intact vehicle back (closeReplay(true), afRepair()).
   * Live fire, smoke and embers come out of the openings of the wreck (engine-deck louvres, hatches, turret ring, stern drums, shot holes) and a flickering light plays on the hull.
     Particles use the replay's GPU particle shaders in two ring buffers (AfBuf): spawn on the CPU, move on the GPU.
   * afEnterView(): when the replay has finished (or on request) X-ray eases off and the camera glides to a free viewpoint on the damage.
   ============================================================================ */
const AF_MAX_MARKS = 72;
const AF_KIND = { hole: 'entry', exit: 'exit', dent: 'dent', gouge: 'gouge', scorch: 'scorch', splat: 'splat' };      // simulator decal kind -> mark kind ('bulge' = inner face, never drawn; splat: what the pig left on the armour)
const AF_BORE = { apcbc: 100, apds: 105, apfsds120: 120, apfsds125: 125, heat: 120, tandem: 152, he: 125, ac30: 30, javelin: 127, rpg7: 105, grad: 122, fab250: 325, iron: 380, pig: 560 };   // body diameter (mm) per round id; SHELLS[].cal is the penetrator for the sub-calibre rounds
/** the kind of round the marks / real holes are drawn for: the iron lump makes the jagged full-bore holes and dents of a blunt AP shot */
function shLook(sh) { return sh.look || sh.type; }
/** diameter (mm) of the body that actually goes through the plate, when it is not the round's calibre: the rod / core of the sub-calibre rounds, the contact diameter of the blunt lump */
function afCore(sh) { return sh.type === 'apfsds' || sh.type === 'apds' || sh.type === 'pig' ? sh.cal : sh.type === 'blunt' ? sh.blunt.D * 1000 : 0; }      // (the pig punches out a disc of its own diameter)
const AFTER = { active: false, rep: null, clock: 0, emitters: [], marks: [], fx: null, rng: new RNG(20261202), wind: new Vector3(0.30, 0, 0.10), lightI: 0, burn: 0, cardT: 0 };
const _afP = new Vector3(), _afN = new Vector3(), _afA = new Vector3(), _afC = new Vector3(), _afV = new Vector3();

/* ------------- live particle ring buffers (same shaders as the replay particles) -------------- */
class AfBuf extends PBuf {
  /** noisy: additive sprites with the turbulent smoke pattern in their alpha (flames lick instead of being round blobs) */
  constructor(cap, smoke, noisy) { super(cap, smoke); this.w = 0; this.dirty = false; this.geo.instanceCount = cap; if (noisy) { this.mat.fragmentShader = PART_FS(true); this.mat.needsUpdate = true; } }
  put(p) {
    const i = this.w; this.w = (i + 1) % this.cap; const A = this.a;
    A.aP0.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
    const v = p.vel || ZERO3; A.aVL.setXYZW(i, v.x, v.y, v.z, p.life);
    A.aTS.setXYZW(i, p.T, p.size[0], p.size[1], p.drag || 0);
    A.aG.setXYZW(i, p.grav || 0, p.rot || 0, p.spin || 0, p.seed || 0);
    A.aC0.setXYZW(i, p.c0[0], p.c0[1], p.c0[2], p.c0[3]); A.aC1.setXYZW(i, p.c1[0], p.c1[1], p.c1[2], p.c1[3]);
    this.dirty = true;
  }
  flush() { if (!this.dirty) return; for (const k in this.a) this.a[k].needsUpdate = true; this.dirty = false; }
  wipe() { this.a.aVL.array.fill(0); this.a.aVL.needsUpdate = true; this.w = 0; this.dirty = false; }
}
function initAftermath() {
  const R = REPLAY;
  AFTER.fx = { add: new AfBuf(2200, false, true), smoke: new AfBuf(1500, true) };
  R.group.add(AFTER.fx.add.mesh); R.group.add(AFTER.fx.smoke.mesh);
  APP.onFrame.push(afUpdate);
  APP.onFrame.push(dgFrame);                                    // the active shot bores go to the shaders (74_damage_geo.js)
  // prebuild the shared textures of the damage marks shortly after boot, so the first shot does not hitch
  if (typeof dmWarm === 'function') setTimeout(() => { try { dmWarm(); } catch (err) { console.warn('dmWarm failed:', err && err.message); } }, 1500);
  setTimeout(() => { try { dgVisWarm(); } catch (err) { console.warn('dgVisWarm failed:', err && err.message); } }, 2600);      // triangle grid of the drawn fittings (marks / hole liners on fittings)
}
const afPart = (name) => name === 'turret' ? TANK.turret : name === 'gun' ? TANK.gun : TANK.hull;
function afToLocal(part, pos, normal, dirW) {
  part.updateWorldMatrix(true, false);
  const inv = part.matrixWorld.clone().invert();
  const p = pos.clone().applyMatrix4(inv), n = normal.clone().transformDirection(inv).normalize();
  let dir = null;
  if (dirW) { dir = dirW.clone().transformDirection(inv); dir.addScaledVector(n, -dir.dot(n)); dir = dir.lengthSq() > 1e-6 ? dir.normalize() : null; }
  return { p, n, dir };
}

/* ------------------------------------ marks ------------------------------------ */
/** round parts a flat mark must be wrapped around: the barrel (its real revolved profile, 41d_gun_build.js) and every ring of facets (stern drums, cupola, RWS base ...);
    { c, u, rAt(s) } = axis point, unit axis and visible radius at axial coordinate s, in the part frame (see dmBend in 72_damage_marks.js) */
const AF_BARREL_SURF = { c: new Vector3(0, 0, 0), u: new Vector3(0, 0, 1), rAt: (z) => gqBarrelRadius(z) };
function afSurface(S) {
  if (!S) return null;
  if (S.part === 'gun' && S.id.startsWith('barrel')) return AF_BARREL_SURF;
  const r = S.ring; if (!r) return null;
  return { c: r.c, u: r.axis, rAt: (s) => { const k = clamp(s / r.h, 0, 1), rc = r.r0 + (r.r1 - r.r0) * k; return r.vis === 'circum' ? rc : rc * Math.cos(PI / r.n); } };
}
/** is this surface point visible from outside the vehicle?  (clear along the normal or along a few directions around it; skirts / thin plates do not hide it) */
function afExterior(d) {
  const o = d.pos.clone().addScaledVector(d.normal, 0.03), n = d.normal.clone();
  const t = new Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).normalize();
  for (const [k, s] of [[0, 0], [0.7, 1], [0.7, -1], [1.4, 1], [1.4, -1]]) {
    const dir = n.clone().addScaledVector(t, k * s).normalize();
    if (!collectHits(o, dir, 20, true).some(h => h.solid && !h.solid.disabled && h.solid.kind !== 'soft' && h.solid.type !== 'thin' && !h.solid.era)) return true;
  }
  return false;
}
function afNewMark(rep, partName, spec, T, hot = true, dd = null) {
  let obj = null;
  try { obj = makeDamageMark(spec); } catch (err) { console.warn('makeDamageMark failed:', spec.kind, err && err.message); }
  if (!obj) return null;
  obj.visible = false; afPart(partName).add(obj);
  const m = { obj, part: partName, T, hot, rep, kind: spec.kind, h0: 0, dead: false, spec, ent: dd ? dd.ent : null, plane: dd ? dd.plane : -1 };
  rep._marks.push(m); AFTER.marks.push(m);
  return m;
}
/** a plate got a new hole: the older marks on it are rebuilt so that they follow the new triangles (and do not paint over the new opening) */
function afRedrape(ents, except) {
  const ids = new Set([...ents].map(e => e.S.id));
  for (const m of AFTER.marks) {
    if (m.dead || m.rep === except || !m.spec.drape) continue;
    let spec = null;
    if (m.ent && ents.has(m.ent)) spec = Object.assign({}, m.spec, { drape: dgDrapeFor(m.ent, m.plane) });
    else if (m.around && [...m.around.ids].some(id => ids.has(id))) { const ar = (m.around.vis ? dgDrapeVisual : dgDrapeAround)(m.part, m.around.c, m.around.n, m.around.r); if (ar) { m.around.ids = ar.ids; spec = Object.assign({}, m.spec, { drape: ar.tris }); } }
    if (!spec || !spec.drape) continue;
    let obj = null; try { obj = makeDamageMark(spec); } catch (err) { continue; }
    if (!obj) continue;
    const vis = m.obj.visible, par = m.obj.parent; m.obj.userData.dispose && m.obj.userData.dispose();
    obj.visible = vis; (par || afPart(m.part)).add(obj); m.obj = obj; m.spec = spec;
  }
}
function afBuildMarks(rep) {
  if (rep._marks) return rep._marks;
  rep._marks = [];
  if (typeof makeDamageMark !== 'function') return rep._marks;
  const plan = afPlan(rep), sh = rep.shell;
  let seq = 0;
  const seed = () => ((rep.seed >>> 0) + (++seq) * 7919) >>> 0;
  // 0) real holes and craters in the plates (74_damage_geo.js); the decals on those plates are draped over the new triangles
  let dg = null; try { dg = dgPlanShot(rep); } catch (err) { console.warn('dgPlanShot failed:', err && err.message); }
  // 1) the simulator's surface marks (entry / exit holes, dents, gouges, scorch)
  const bore = AF_BORE[sh.id] || sh.cal, core = afCore(sh);     // caliber = gun bore, core = penetrator diameter of the sub-calibre rounds / the blunt lump
  for (let di = 0; di < rep.decals.length; di++) {
    const d = rep.decals[di];
    const kind = AF_KIND[d.kind]; if (!kind || d.inner) continue;
    if (d.plate && d.plate.group === 'internal') continue;
    if (!plan.ext.get(d)) continue;
    const S = d.plate ? TANK.solidById[d.plate.id] : null;
    if (S && ((S.kind === 'soft' && S.group === 'gear') || /^gr_(slat|screen)_/.test(S.id))) continue;     // tracks and see-through grilles: a flat mark would float in their gaps
    if (kind === 'scorch' && sh.type !== 'he' && rep.decals.some(x => x.kind === 'dent' && x.pos.distanceTo(d.pos) < 0.03)) continue;     // a dent carries its own soot bloom
    const L = afToLocal(afPart(d.part), d.pos, d.normal, d.dirAlong || rep.d);
    const surf = afSurface(S);                                                // round part (barrel, drum, cupola ...): the mark is wrapped around it, and kept smaller than the part
    const size = surf ? Math.min(d.size, 2.9 * surf.rAt(L.p.clone().sub(surf.c).dot(surf.u))) : d.size;
    const dd = dg && dg.dec.get(di); let drape = dd ? dgDrapeFor(dd.ent, dd.plane) : null, around = null, onFit = false;      // on a plate with real geometry: the decal lies on the new triangles
    if (drape && dd.c) L.p.copy(dd.c);                                                      // (the hole may have been slid a little to fit on its plate)
    if (!drape && !surf && S && S.mesh) { around = dgDrapeAround(d.part, L.p, L.n, size * 0.74); if (around) drape = around.tris; }      // plain plates: draped too, so a big mark next to an edge or a corner folds over it
    else if (!drape && !surf && S && S.noVisual) {                                          // a fitting (hatch lid, sight, box ...): its plate only approximates the drawn shape, so the mark is moved onto
      afOnDrawn(rep, di, d, L);                                                             // the DRAWN surface and draped over it - a flat mark (stretched by a steep hit) floated over the lid and hazed
      around = dgDrapeVisual(d.part, L.p, L.n, size * 0.74); if (around) { drape = around.tris; onFit = true; }      // everything around it, or sank under the drawn surface and vanished
    }
    // real: no fake 3-D lip / petals - on a fitting the hole is cut for real (bore) or shown by the wreck, and the small flat petal meshes stuck out of curved shapes (smoke-grenade tubes)
    const m = afNewMark(rep, d.part, { kind, pos: L.p, normal: L.n, dir: L.dir, size, seed: seed(), shell: shLook(sh), caliber: bore, core, inc: d.inc || 0, plate: d.plate || null, brick: null, surf, drape, real: !!(drape && (dd || onFit)) }, d.T, sh.type !== 'pig', dd && !around ? dd : null);      // (the pig leaves no hot steel: its marks do not glow)
    if (m && around) m.around = { ids: around.ids, c: L.p.clone(), n: L.n.clone(), r: size * 0.74, vis: !S.mesh };
    if (m && L.att) m.att = L.att;
  }
  if (dg && dg.ents.size) afRedrape(dg.ents, rep);
  // 2) reactive tiles that fired leave a scorched, torn mounting
  for (const x of rep.era || []) {
    const sl = TANK.solidById[x.id]; if (!sl || !sl.eraM || !sl.eraSize) continue;
    const p = new Vector3(), q = new Quaternion(), s = new Vector3(); sl.eraM.decompose(p, q, s);
    const n = new Vector3(0, 0, 1).applyQuaternion(q), ux = new Vector3(1, 0, 0).applyQuaternion(q);
    p.addScaledVector(n, -sl.eraSize[2] / 2);                                  // eraM sits mid-thickness: the scar lies on the base plate, under the tile's back face
    // with the real wreck of the cassette on top (75b_break_era.js) the armour below only needs the blast soot; without it the flat scar shows the torn mounting
    if (!BR.off && rep.brk && rep.brk.stages.length) {
      const u = brUnder(sl, p.clone().addScaledVector(n, sl.eraSize[2] / 2), n); if (u) { p.copy(u.p); n.copy(u.n); ux.addScaledVector(n, -ux.dot(n)).normalize(); }                        // on the armour itself, under the cassette
      const sz = Math.max(sl.eraSize[0], sl.eraSize[1]) * 2.1, ar = dgDrapeAround(sl.part, p, n, sz * 0.74);
      const m = afNewMark(rep, sl.part, { kind: 'scorch', pos: p, normal: n, dir: ux, size: sz, seed: seed(), shell: 'he', caliber: 100, core: 0, inc: 0, plate: null, brick: null, drape: ar ? ar.tris : null, real: false }, x.T, false); if (m && ar) m.around = { ids: ar.ids, c: p.clone(), n: n.clone(), r: sz * 0.74 }; continue;
    }
    afNewMark(rep, sl.part, { kind: 'eraScar', pos: p, normal: n, dir: ux, size: Math.max(sl.eraSize[0], sl.eraSize[1]) * 1.8, seed: seed(), shell: shLook(sh), caliber: bore, core, inc: 0, plate: null, brick: [sl.eraSize[0], sl.eraSize[1]] }, x.T, true);
  }
  // 3) fire soot above the vents that burn
  for (const s of plan.soot) { const ar = dgDrapeAround(s.part, s.lp, s.ln, s.size * 0.74), m = afNewMark(rep, s.part, { kind: 'soot', pos: s.lp.clone(), normal: s.ln.clone(), dir: s.dir.clone(), size: s.size, seed: seed(), shell: shLook(sh), caliber: bore, core, inc: 0, plate: null, brick: null, drape: ar ? ar.tris : null, real: false }, s.T, false); if (m && ar) m.around = { ids: ar.ids, c: s.lp.clone(), n: s.ln.clone(), r: s.size * 0.74 }; }
  afTrim();
  return rep._marks;
}
/** moves a mark on a fitting (L = { p, n, dir } in the part frame) onto the drawn surface: holes along the round's line (that is where the shot bore crosses the drawn shape), other marks
 *  along the plate normal.  Leaves L alone when nothing is drawn close by. */
function afOnDrawn(rep, di, d, L) {
  const rec = (rep.dmg || []).find(q => q.dHole === di || q.dExit === di), part = afPart(d.part);
  let o, dir, len;
  if (rec && rec.dirIn && (d.kind === 'hole' || d.kind === 'exit')) {
    part.updateWorldMatrix(true, false);
    const u = rec.dirIn.clone().transformDirection(part.matrixWorld.clone().invert()).normalize(), back = d.kind === 'exit';
    dir = back ? u.negate() : u; o = L.p.clone().addScaledVector(dir, -0.25); len = 0.5;
  } else { dir = L.n.clone().negate(); o = L.p.clone().addScaledVector(L.n, 0.12); len = 0.24; }
  const h = dgVisHit(d.part, o, dir, len); if (!h || h.p.distanceTo(L.p) > 0.2) return;
  L.p.copy(h.p); L.att = h.att;                                                             // the attachment drawn there: the mark goes when it is wrecked (brHideMarks)
  if (h.n.dot(L.n) > 0.5) { L.n.copy(h.n); if (L.dir) { L.dir.addScaledVector(L.n, -L.dir.dot(L.n)); if (L.dir.lengthSq() > 1e-6) L.dir.normalize(); else L.dir = null; } }
}
function afDisposeMark(m) { m.dead = true; const u = m.obj.userData; u.dispose && u.dispose(); m.obj.parent && m.obj.parent.remove(m.obj); }
function afTrim() {
  while (AFTER.marks.length > AF_MAX_MARKS) {
    const i = AFTER.marks.findIndex(m => m.rep !== AFTER.rep && m.rep !== REPLAY.rep);
    if (i < 0) break;
    afDisposeMark(AFTER.marks.splice(i, 1)[0]);
  }
}
/** marks of the shot being replayed appear when their event happens and glow while hot */
function afMarksAt(rep, T) {
  dgAt(rep, T);                                         // the plates show the holes that exist at this replay time
  const L = rep._marks; if (!L) return;
  for (const m of L) {
    if (m.dead) continue;
    const on = T >= m.T && !m.brHid; if (m.obj.visible !== on) m.obj.visible = on;         // brHid: its plate is bent, torn or gone (75_breakage.js)
    if (on && m.hot) m.obj.userData.setHeat(Math.exp(-(T - m.T) / 9));
  }
}
/** X-ray fades the marks out (they are surface paint) */
function afXray(ik) { for (const m of AFTER.marks) if (!m.dead) m.obj.userData.setXray(ik); }
function afClearMarks() {
  for (const m of AFTER.marks) { if (!m.dead) afDisposeMark(m); }
  AFTER.marks.length = 0;
  dgClear();                                            // the plates are whole again
  brClear();                                            // and so is everything that is mounted on them
  for (const r of REPLAY.history) r._marks = null;
  if (REPLAY.rep) REPLAY.rep._marks = null;
}

/* ------------------------------ fire / smoke planning ------------------------------ */
/** where does a burning vehicle breathe fire?  Returns { emitters, soot, ext } and caches it on the replay */
function afPlan(rep) {
  if (rep._plan) return rep._plan;
  const E = [], soot = [], ext = new Map(), fin = rep.fin;
  const V = (x, y, z) => new Vector3(x, y, z), UP = V(0, 1, 0), BACK = V(0, 0, -1);
  const sy = (part, x, z, dy) => { const s = surfaceAt(part, x, z); return (s ? s.y : (part === 'hull' ? 1.38 : 0.6)) + dy; };
  for (const d of rep.decals) ext.set(d, !d.inner && !(d.plate && d.plate.group === 'internal') && !!AF_KIND[d.kind] && afExterior(d));
  const VENT = {
    engA: { part: 'hull', lp: V(0.0, sy('hull', 0.0, -2.62, 0.03), -2.62), size: 1.0, radius: 0.30 },        // main engine-deck cover
    engB: { part: 'hull', lp: V(1.05, sy('hull', 1.05, -1.89, 0.03), -1.89), size: 0.9, radius: 0.20 },       // air-intake louvres, rear left deck
    hatchG: { part: 'turret', lp: V(0.48, sy('turret', 0.48, -0.83, 0.05), -0.83), size: 0.7, radius: 0.16 },  // gunner's hatch
    hatchC: { part: 'turret', lp: V(-0.71, sy('turret', -0.71, -0.68, 0.10), -0.68), size: 0.8, radius: 0.18 },// commander's cupola
    drumA: { part: 'hull', lp: V(-0.46, 1.465, -3.66), size: 0.8, radius: 0.22 },                             // stern fuel drums (41aj HL_BAR)
    drumB: { part: 'hull', lp: V(0.46, 1.465, -3.66), size: 0.8, radius: 0.22 },
    ring: { part: 'hull', lp: V(0, TK.YR + 0.02, TK.RZ), size: 1.5, radius: 0.5 }                            // empty turret ring after a blow-off
  };
  const used = {}, use = (k, p) => { used[k] = (used[k] || 0) + p; };
  const burning = TANK.modules.filter(m => fin[m.id] && (fin[m.id].fire || fin[m.id].det));
  for (const m of burning) {
    const f = fin[m.id], p = f.det ? 1.7 : m.type === 'fuel' ? 1.15 : m.type === 'ammo' ? 0.9 : 0.8;
    if (m.id === 'fuXA' || m.id === 'fuXB') { if (!m.gone) use(m.id === 'fuXA' ? 'drumA' : 'drumB', 1.3); continue; }
    if (rep.turretBlow && (m.frame !== 'hull' || m.type === 'ammo' || m.type === 'crew' || m.id === 'fuF')) { use('ring', p * 0.8); continue; }
    if (m.frame === 'hull' && (m.type === 'engine' || m.type === 'radiator' || m.type === 'trans' || m.id === 'fuS')) { use('engA', p * 0.7); use('engB', p * 0.5); continue; }
    use('hatchC', p * 0.55); use('hatchG', p * 0.45);                       // front / centre compartment and turret: out through the crew hatches
  }
  const Tfire = rep.fires.length ? Math.min(...rep.fires.map(f => f.T0)) : rep.T_total;
  for (const k in used) {
    const v = VENT[k], pw = Math.min(2.4, used[k]);
    E.push({ part: v.part, lp: v.lp.clone(), ln: UP.clone(), flame: true, smoke: true, power: pw, t0: 0, dur: 0, size: v.size, radius: v.radius, tag: k });
    soot.push({ part: v.part, lp: V(v.lp.x, v.lp.y - 0.02, v.lp.z), ln: UP.clone(), dir: BACK.clone(), size: v.size * (k === 'ring' ? 1.5 : 1.3), T: k === 'ring' && rep.turretBlow ? rep.turretBlow.T : Tfire + 0.6 });
  }
  if (rep.turretBlow) E.push({ part: 'turret', lp: V(0.1, 0.35, -0.6), ln: V(0, 1, 0), flame: true, smoke: true, power: 0.95, t0: 0.4, dur: 0, size: 1.1, radius: 0.5, tag: 'wreck' });
  // shot holes breathe: smoke (and a little fire when something burns close behind them)
  let nHole = 0;
  for (const d of rep.decals) {
    if (!ext.get(d) || nHole >= 6) continue;
    const pen = d.kind === 'hole' || d.kind === 'exit', scorch = d.kind === 'scorch' && d.size > 0.45;
    if (!pen && !scorch) continue;
    const part = afPart(d.part), L = afToLocal(part, d.pos, d.normal, null);
    const near = burning.some(m => m.center.distanceTo(d.pos) < 1.4);
    E.push({ part: d.part, lp: L.p.clone().addScaledVector(L.n, 0.03), ln: L.n, flame: pen && near, smoke: true, steam: !near && !!(rep.pig && rep.pig.steam), power: pen ? (near ? 0.4 : 0.2) : 0.12, t0: 0, dur: pen && near ? 0 : (pen ? 16 : 8), size: pen ? (near ? 0.25 : 0.3) : 0.3, radius: 0.03, tag: 'hole' });
    nHole++;
  }
  if (rep.extFire && rep.extFire.part !== 'ground') {                     // a Molotov's petrol burns on where it splashed for half a minute
    const xf = rep.extFire, Lx = afToLocal(afPart(xf.part), xf.pos, xf.n, null);
    E.push({ part: xf.part, lp: Lx.p.clone(), ln: Lx.n.clone(), flame: true, smoke: true, power: 0.7, t0: 0, dur: 32, size: 0.8, radius: 0.3, tag: 'molotov' });
  }
  if (rep.pig && rep.pig.steam) for (const k of rep.pig.steam.bay ? ['engA', 'engB'] : rep.turretBlow ? ['ring'] : ['hatchG', 'hatchC']) {      // the pig's steam still pours out of the openings for a while
    const v = VENT[k]; E.push({ part: v.part, lp: v.lp.clone(), ln: UP.clone(), flame: false, smoke: true, steam: true, power: 0.55, t0: 0, dur: 12, size: v.size, radius: v.radius, tag: 'steam' });
  }
  for (const x of (rep.era || []).slice(0, 4)) {
    const sl = TANK.solidById[x.id]; if (!sl || !sl.eraM) continue;
    const p = new Vector3(); p.setFromMatrixPosition(sl.eraM);
    E.push({ part: sl.part, lp: p.addScaledVector(UP, 0.05), ln: UP.clone(), flame: false, smoke: true, power: 0.12, t0: 0, dur: 6, size: 0.3, radius: 0.05, tag: 'era' });
  }
  brSmoulder(rep, E);
  // how scorched is the paint of the whole vehicle? (shader uniform U.burn)
  const burn = rep.turretBlow ? 0.88 : rep.dets.length ? 0.7 : !burning.length ? 0 : (used.engA || used.engB || used.drumA || used.drumB) ? 0.5 : 0.36;
  return (rep._plan = { emitters: E, soot, ext, burn });
}

/* --------------------------------- state transitions --------------------------------- */
/** the replay's end state becomes the lasting state: fires keep burning, marks stay (called when the view enters the aftermath or when the replay is closed with the wreck kept) */
function afCommit(rep) {
  if (AFTER.active && AFTER.rep === rep) return;
  afStop();
  const plan = afPlan(rep);
  AFTER.active = true; AFTER.rep = rep; AFTER.clock = 0; AFTER.burn = plan.burn;
  AFTER.dgH0 = 0; if (rep._dg) for (const p of rep._dg.patches) AFTER.dgH0 = Math.max(AFTER.dgH0, Math.exp(-(rep.T_total - p.T) / 9));      // heat of the newest shot holes when the aftermath starts
  AFTER.emitters = plan.emitters.map(e => Object.assign({}, e, { aF: 0, aS: 0, aE: 0 }));
  REPLAY.group.visible = true;
  for (const m of rep._marks || []) { if (m.dead) continue; m.obj.visible = !m.brHid; m.h0 = m.hot ? Math.exp(-(rep.T_total - m.T) / 9) : 0; }
  afBanner(true);
}
/** stop the live effects (the marks stay) */
function afStop() {
  AFTER.active = false; AFTER.rep = null; AFTER.emitters = []; AFTER.lightI = 0; AFTER.burn = 0; U.burn.value = 0; if (REPLAY.light && !REPLAY.active) REPLAY.light.intensity = 0;
  if (AFTER.fx) { AFTER.fx.add.wipe(); AFTER.fx.smoke.wipe(); AFTER.fx.add.mat.uniforms.uT.value = -1; AFTER.fx.smoke.mat.uniforms.uT.value = -1; }
  afBanner(false); afDimCard(false); AFTER.cardT = 0;
  SFX.fireStop();
}
/** put the intact vehicle back and remove every mark.  When the replay screen is open (e.g. "repair" in its damage view) it closes too: back to the firing view.
 *  (closeReplay(true) alone left the replay UI on screen with no replay behind it, and its exit button then did nothing.) */
function afRepair() {
  const R = REPLAY, wasOpen = R.active;
  vsReset();                                          // cumulative damage: crew, modules, ammunition, scars, craters, the turret (62_cumulative.js)
  closeReplay(true);
  afClearMarks();
  if (wasOpen) { APP.xrayGoal = R.prevXray; RIG.gTarget.copy(RIG.target); Bus.emit('replay:close'); }
  if (typeof toast === 'function') toast('车辆已修复 · 弹痕已清除');
}
function afBanner(on) { const b = document.getElementById('wreck'); if (b) b.classList.toggle('on', !!on); }

/** end of the replay: X-ray eases off, the camera leaves the cinematic track and glides to a free view of the damage */
function afEnterView() {
  const R = REPLAY, rep = R.rep; if (!R.active || !rep || R.aftermath) return;
  R.aftermath = true; R.holdEnd = 0; R.autoRestore = R.auto;      // the cinematic camera is only suspended: it comes back with the next replay
  afCommit(rep);
  setMode('exterior');                                         // "after the shot: back to the plain view" - X (or the top buttons) brings the X-ray back at will
  if (R.auto) toggleCamMode(false);
  afGlideCamera(rep);
  AFTER.cardT = 4.5;                                           // the verdict card steps aside after a few seconds
}
/** the user scrubs / replays again: back to the replay (the lasting effects stop, the replay brings its own) */
function afLeaveView() {
  const R = REPLAY; if (!R.aftermath) return;
  R.aftermath = false; R.holdEnd = 0;
  afStop();
  if (R.autoRestore) { R.autoRestore = false; toggleCamMode(true); }
}
function afDimCard(on) { const c = document.getElementById('rp-result'); if (c) c.classList.toggle('dim', !!on); }
function afGlideCamera(rep) {
  const G = RIG, hull = TANK.hull; hull.updateWorldMatrix(true, false);
  const hc = new Vector3(0, 1.1, 0.2).applyMatrix4(hull.matrixWorld);
  let tgt = hc.clone(), dist = 8, el = 0.26, az;
  if (rep.turretBlow) {
    const tp = TANK.turret.getWorldPosition(new Vector3()), v = tp.clone().sub(hc); v.y = 0;
    const L = v.length(); tgt.addScaledVector(v, 0.45); tgt.y = 0.9;
    dist = clamp(11 + L * 0.8, 12, 22); el = 0.40;
    const side = new Vector3(-v.z, 0, v.x).normalize(), now = new Vector3(Math.sin(G.az), 0, Math.cos(G.az));
    if (side.dot(now) < 0) side.negate();
    az = Math.atan2(side.x, side.z);
  } else {
    const fh = rep.out && rep.out.firstHit, P = rep.approach.to.clone();
    tgt.copy(P); tgt.y = Math.max(0.7, P.y);
    const n = fh && Math.abs(fh.normal.y) < 0.8 ? fh.normal : rep.d.clone().negate();
    az = Math.atan2(n.x, n.z);
    dist = rep._dg && (rep._dg.patches.length || rep._dg.bores.length) ? 5.6 : 7.5;                    // a real hole is a few cm wide: come a little closer
  }
  G.gAz += ((az - G.gAz + PI) % TAU + TAU) % TAU - PI; G.gEl = el; G.gDist = clamp(dist, G.minD, G.maxD); G.gTarget.copy(tgt);
}

/* --------------------------------- per-frame --------------------------------- */
function afEmitFlame(e, pw, n, wp, wn) {
  const F = AFTER.fx.add, rng = AFTER.rng, T0 = AFTER.clock, [u, w] = perpBasis(wn);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, TAU), r = e.radius * Math.sqrt(rng.next());
    _afA.copy(wp).addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r);
    _afV.copy(wn).multiplyScalar(rng.range(0.2, 0.7)); _afV.y += rng.range(0.7, 1.4) * (0.65 + 0.35 * pw); _afV.x += (rng.next() - 0.5) * 0.5 + AFTER.wind.x * 0.5; _afV.z += (rng.next() - 0.5) * 0.5 + AFTER.wind.z * 0.5;
    const s0 = e.size * (0.26 + 0.08 * pw) * rng.range(0.8, 1.2);          // licks start broad at the opening and taper as they rise and cool
    F.put({ pos: _afA, vel: _afV, T: T0, life: rng.range(0.3, 0.58), size: [s0, s0 * 0.25], drag: 1.2, grav: -0.7, rot: rng.range(0, TAU), spin: rng.range(-2, 2), c0: [2.3, 1.0, 0.25, 0.5], c1: [0.55, 0.05, 0.0, 0.0], seed: rng.next() });
  }
}
function afEmitEmber(e, n, wp, wn) {
  const F = AFTER.fx.add, rng = AFTER.rng, T0 = AFTER.clock;
  for (let i = 0; i < n; i++) {
    _afA.copy(wp); _afV.set((rng.next() - 0.5) * 1.8 + wn.x, rng.range(1.0, 3.2), (rng.next() - 0.5) * 1.8 + wn.z);
    F.put({ pos: _afA, vel: _afV, T: T0, life: rng.range(0.7, 1.5), size: [rng.range(0.010, 0.022), 0.0], drag: 0.6, grav: 2.4, c0: [1.5, 0.75, 0.22, 1.0], c1: [0.6, 0.12, 0.02, 0.0], seed: rng.next() });
  }
}
function afEmitSmoke(e, pw, n, wp, wn, thin) {
  const S = AFTER.fx.smoke, rng = AFTER.rng, T0 = AFTER.clock, [u, w] = perpBasis(wn);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, TAU), r = e.radius * Math.sqrt(rng.next());
    _afA.copy(wp).addScaledVector(wn, 0.08).addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r);
    _afV.copy(wn).multiplyScalar(rng.range(0.1, 0.5)); _afV.y += rng.range(1.0, 1.9) * (thin ? 0.7 : 1); _afV.x += (rng.next() - 0.5) * 0.7 + AFTER.wind.x; _afV.z += (rng.next() - 0.5) * 0.7 + AFTER.wind.z;
    const a0 = thin ? 0.22 : clamp(0.34 + 0.22 * pw, 0.34, 0.66);
    S.put({ pos: _afA, vel: _afV, T: T0, life: rng.range(4.5, 7.5) * (thin ? 0.55 : 1), size: [e.size * 0.28, e.size * rng.range(1.1, 1.7) * (thin ? 0.6 : 1)], drag: 0.3, grav: -0.15, rot: rng.range(0, TAU), spin: rng.range(-0.4, 0.4),
      c0: e.steam ? [0.80, 0.78, 0.76, a0 * 0.7] : [0.21, 0.16, 0.12, a0], c1: e.steam ? [0.86, 0.86, 0.86, 0.0] : [0.15, 0.15, 0.15, 0.0], seed: rng.next() });      // (steam: what is left of the pig's steam inside, white)
  }
}
function afUpdate(dt) {
  const F = AFTER.fx; if (!F) return;
  dt = Math.min(dt, 0.05);
  if (AFTER.cardT > 0 && REPLAY.aftermath) { AFTER.cardT -= dt; if (AFTER.cardT <= 0) afDimCard(true); }
  if (AFTER.active) {
    AFTER.clock += dt;
    let lw = 0; _afC.set(0, 0, 0);
    for (const e of AFTER.emitters) {
      const t = AFTER.clock - e.t0; if (t < 0) continue;
      const ramp = smoothstep(0, 2.2, t), decay = e.dur ? 1 - smoothstep(e.dur * 0.65, e.dur, t) : 0.5 + 0.5 * Math.exp(-t / 90);
      const pw = e.power * ramp * decay; if (pw < 0.02) continue;
      const part = afPart(e.part); part.updateWorldMatrix(true, false);
      _afP.copy(e.lp).applyMatrix4(part.matrixWorld); _afN.copy(e.ln).transformDirection(part.matrixWorld);
      if (e.flame) {
        e.aF += dt * 70 * pw; let n = Math.floor(e.aF); e.aF -= n; if (n) afEmitFlame(e, pw, Math.min(n, 10), _afP, _afN);
        e.aE += dt * 6 * pw; n = Math.floor(e.aE); e.aE -= n; if (n) afEmitEmber(e, Math.min(n, 3), _afP, _afN);
        lw += pw; _afC.addScaledVector(_afP, pw);
      }
      if (e.smoke) { e.aS += dt * 12 * pw; const n = Math.floor(e.aS); e.aS -= n; if (n) afEmitSmoke(e, pw, Math.min(n, 4), _afP, _afN, !e.flame); }
    }
    // fire light on the hull
    const R = REPLAY;
    if (lw > 0) {
      _afC.multiplyScalar(1 / lw); _afC.y += 1.0;
      const fl = 0.78 + 0.16 * Math.sin(AFTER.clock * 17.0) + 0.08 * Math.sin(AFTER.clock * 41.0 + 1.3) + 0.06 * Math.sin(AFTER.clock * 7.3);
      AFTER.lightI = clamp(lw, 0, 2.4) * 4.5 * fl;
      R.light.position.copy(_afC); R.light.color.setHex(0xff9648); R.light.intensity = AFTER.lightI;
    } else { R.light.intensity = 0; }
    if (AFTER.clock > 25 && SFX.fireNode) SFX.fireStop();                  // the crackle fades after a while (the fire itself burns on)
    U.burn.value += (AFTER.burn * smoothstep(0, 10, AFTER.clock) - U.burn.value) * Math.min(1, dt * 2.5);   // paint scorches while it burns
    // glowing metal cools
    const rep = AFTER.rep;
    if (rep && rep._marks) { const k = Math.exp(-AFTER.clock / 16); for (const m of rep._marks) if (!m.dead && m.hot) m.obj.userData.setHeat(m.h0 * k); }
    U.dgHeat.value = (AFTER.dgH0 || 0) * Math.exp(-AFTER.clock / 16);
  }
  F.add.mat.uniforms.uT.value = AFTER.active ? AFTER.clock : -1; F.smoke.mat.uniforms.uT.value = AFTER.active ? AFTER.clock : -1;
  F.add.flush(); F.smoke.flush();
}

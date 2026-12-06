'use strict';
/* ============================================================================
   62_cumulative.js : cumulative damage - the vehicle keeps what earlier shots did to it   [prefix vs / VS]
   ----------------------------------------------------------------------------
   With 累积毁伤 on (left panel, default) every new shot starts from the state the previous ones left, until the vehicle is repaired:
     - crew keep their wounds (hp carries over: a wounded man dies of less), the dead stay dead; machines keep hp / damaged / destroyed
     - a fuel or engine fire keeps burning (the next replay shows it from its first frame)
     - an ammunition rack that cooked off, vented or burned out is EMPTY afterwards (module.rounds = 0: no second cook-off, nothing left to stop a round)
     - a blown-off turret stays where it landed (TANK.blown): later rounds only meet the hull
     - armour scars: every hole, crater and gouge weakens its plate around the hit point (vsScarAt, read by evalPlateHit for the simulation AND the hover
       analysis).  A round through an existing hole meets almost nothing, the cracked ring around a hole and the floor of a crater are thinner - two
       rounds that each fail on a plate can get through it on the same spot
     - near misses: a round that lands on the floor / terrain within VS_NEAR_MAX of the hull bursts there (61_sim.js); its fragments and blast hurt
       what they reach and its scorched crater stays on the ground
   The shot's own effect is what the result headline says; the vehicle's state after it is the '车况' line (result card, left panel).
   ERA, fittings and tracks (75_breakage.js), marks and real holes (72-74) already persisted.  Shift+R / 修复车辆 resets everything (vsReset).
   simulateShot only READS this state (smoke tests that call it directly stay independent); fireShot commits each new shot (vsCommit).
   ============================================================================ */
const VS = { on: true, shots: 0, mod: null, look: null, scars: [], turret: null, dead: false, log: [], craters: [], group: null, mat: null, geo: null,
  pits: [],            // real craters of big charges: { p (world centre on the ground), R, D, soft, mesh, rep }
  pose: null,          // the vehicle as a blast left it, in the yaw frame (the turntable's): { p: root origin, q } - null = standing where it was built
  live: null };        // the pose shown right now (a replay animates it), null = VS.pose
const VS_NEAR_MAX = 40;                    // m from the hull: a ground impact closer than that is a near miss whose burst is played out against the vehicle

/* ------------------------------ the ground and near misses ------------------------------ */
/** the untouched floor under world (x, z): the turntable / firing pad (0.12 m), the hangar floor or the outdoor terrain (flat within 16 m) */
function vsGroundBase(x, z) { const r2 = x * x + z * z; if (r2 < 6.85 * 6.85) return 0.12; return APP.venue !== 'range' || r2 <= 256 ? 0 : RANGE.field ? rgFieldHeight(x, z) : rgHeight(x, z); }     // (RANGE.field: the open plain of the firing mode, 51_range.js)
/** ... with the craters dug into it */
function vsGround(x, z) { let h = vsGroundBase(x, z); for (const c of VS.pits) { const d = Math.hypot(x - c.w.x, z - c.w.z); if (d < c.R * 1.45) h += vsPitProfile(c, d / c.R); } return h; }
/** where the line (o, d) first meets the ground: { t, p } or null (it climbs away) */
function vsGroundHit(o, d, tMax = 420) {
  const below = (s) => o.y + d.y * s <= vsGround(o.x + d.x * s, o.z + d.z * s);
  if (below(0)) return { t: 0, p: new Vector3(o.x, vsGround(o.x, o.z), o.z) };
  let a = 0, t = 0, step = 0.2;
  while (t < tMax) {
    a = t; t = Math.min(tMax, t + step); step = Math.min(step * 1.12, 1.5);
    if (below(t)) {
      let lo = a, hi = t; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (below(m)) hi = m; else lo = m; }
      const p = o.clone().addScaledVector(d, hi); p.y = vsGround(p.x, p.z); return { t: hi, p };
    }
    if (d.y >= 0 && o.y + d.y * t > 60) return null;
  }
  return null;
}
/** distance (m) of a world point from the vehicle's hull + turret box */
function vsHullDist(p) {
  const l = TANK.root.worldToLocal(p.clone());
  return Math.hypot(Math.max(Math.abs(l.x) - 1.9, 0), Math.max(l.y - 2.3, -l.y, 0), Math.max(Math.abs(l.z) - 3.45, 0));
}
/** a round that meets no armour plate: does it come down on the ground near the vehicle, with no fitting in the way?  { p, t, dist } or null */
function vsNearMiss(o, d) {
  const g = vsGroundHit(o, d); if (!g) return null;
  const dist = vsHullDist(g.p); if (dist > VS_NEAR_MAX) return null;
  if (typeof brAttFirst === 'function') { const f = brAttFirst(o, d, g.t); if (f && f.t >= 2 && f.t < g.t - 0.05) return null; }      // it clips a track, an antenna, a net first: a hit on that fitting (75_breakage.js brGlance)
  return { p: g.p, t: g.t, dist };
}

/* ------------------------------ state carried into a shot ------------------------------ */
/** the state a module starts the next shot with (null = intact) */
function vsSeedFor(m) { return VS.on && VS.mod ? VS.mod[m.id] || null : null; }
/** the first entry of a module's replay timeline: intact, or as the earlier shots left it */
function vsTimeline0(m) {
  const s = vsSeedFor(m), lk = VS.look && VS.look[m.id];
  if (!s) return { T: 0, hp01: 1, wounded: false, dead: false, heat: 0, fire: false, char: 0, rounds: m.rounds };
  return { T: 0, hp01: m.maxHp > 0 ? clamp(s.hp / m.maxHp, 0, 1) : 1, wounded: !!(s.wounded || s.damaged), dead: !!(s.dead || s.destroyed || s.det), heat: s.fire ? 0.6 : 0, fire: !!s.fire,
    char: lk ? lk.char || 0 : 0, rounds: m.rounds, vent: !!(lk && lk.vent) };
}
/** the vehicle was already knocked out before this shot */
function vsWasDestroyed() { return VS.on && !!VS.mod && VS.dead; }

/* ------------------------------ armour scars ------------------------------ */
/** radius (m) of the hole a round of this kind leaves: the same rule as the breakage system's thick ray (75_breakage.js brPath) and the real holes (74) */
function vsHoleR(sh) {
  if (sh.breach || sh.type === 'he') return 0.06 + 0.07 * Math.cbrt(Math.max(sh.fill, 0.1));        // a contact explosion tears the plate open
  if (sh.type === 'blunt') return sh.blunt.D / 2;
  if (sh.type === 'pig') return dgRadii('ap', sh.cal, sh.cal, false).rin;                            // the disc it punches out is its own diameter
  const bore = (typeof AF_BORE !== 'undefined' && AF_BORE[sh.id]) || sh.cal;
  if (sh.type === 'heat') return dgRadii('heat', bore, 0, false).rin;
  const core = sh.type === 'apfsds' || sh.type === 'apds' ? sh.cal : 0;
  return core ? dgRadii(sh.type, bore, core, true).rin : bore / 2000 * 1.08;
}
/** one damage record of a shot (rep.dmg, 61_sim.js) -> a scar in the plate's own frame (it turns with the turret, rises with the gun) */
function vsAddScar(rep, d) {
  const S = d.S; if (!S || S.era || !S.partObj || S.kind === 'soft' || !d.pIn || d.back || d.kind === 'gone') return;      // (the inner face of a dent is the same dent; a plate blown away is disabled)
  const sh = rep.shell, r = vsHoleR(sh); let sc = null;
  if (d.kind === 'pen') sc = { kind: 'hole', r: d.rHole || r, f: 0.03 };                                                  // (a blast tears holes as large as it can: rHole)
  else if (d.kind === 'stop') {
    // the part of the plate's resistance the round used up stays used up: a crater as deep as its penetration got (a contact burst spalls, a lump dents)
    const used = clamp((d.Pw || 0) / Math.max(d.req || 1, 1), 0, 0.92) * (sh.type === 'he' ? 0.45 : sh.type === 'blunt' || sh.type === 'pig' ? 0.4 : d.jet || sh.type === 'heat' ? 0.85 : 0.9);
    sc = { kind: 'crater', r: r * (sh.type === 'heat' ? 1.6 : 2.2), f: 1 - used };
  } else if (d.kind === 'rico') sc = { kind: 'gouge', r: r * 1.6, f: 0.88 };
  S.partObj.updateWorldMatrix(true, false);
  const p = S.partObj.worldToLocal(d.pIn.clone()), dish = d.kind === 'dish' ? d : d.dish;
  if (sc) VS.scars.push(Object.assign(sc, { sid: S.id, cn: S.cn, p, shot: VS.shots }));
  if (dish) VS.scars.push({ kind: 'dish', r: dish.R, f: 1 - 0.4 * smoothstep(0.3, 1.2, dish.sev), sid: S.id, cn: S.cn, p: p.clone(), shot: VS.shots });   // a dished plate is stretched thin and cracked
  while (VS.scars.length > 240) VS.scars.shift();
}
/** how much an earlier hit weakened solid S at world point pw: { f (multiplier of its effective thickness), hole, kind } or null.
    Inside a hole the round meets ~nothing (3 %), the ring of cracked steel around it up to 3 hole radii is down to 55-100 %, a crater floor has what
    the round that made it left; overlapping scars multiply. */
function vsScarAt(S, pw) {
  if (!VS.on || !VS.scars.length || !S || !S.partObj || !pw) return null;
  let f = 1, hole = false, kind = null, lp = null;
  for (const s of VS.scars) {
    if (s.sid !== S.id) continue;
    if (!lp) lp = S.partObj.worldToLocal(pw.clone());
    const d = lp.distanceTo(s.p); let k;
    if (s.kind === 'hole') { if (d < s.r * 0.9) { k = s.f; hole = true; } else k = lerp(0.55, 1, smoothstep(s.r * 0.9, s.r * 3, d)); }
    else k = lerp(s.f, 1, smoothstep(s.r * 0.55, s.r, d));
    if (k < 0.999) { f *= k; kind = hole ? 'hole' : kind || s.kind; }
  }
  return f < 0.999 ? { f: Math.max(f, 0.03), hole, kind } : null;
}
const VS_SCAR_CN = { hole: '旧弹孔', crater: '旧弹坑', gouge: '旧刮痕', dish: '凹陷' };

/* ------------------------------ commit / reset ------------------------------ */
/** fireShot: what this shot did becomes the vehicle's state for the next one */
function vsCommit(rep) {
  if (!VS.on || rep._vs) return; rep._vs = true;
  VS.shots++;
  const mod = {}, look = {};
  for (const m of TANK.modules) {
    const f = rep.fin[m.id], tl = rep.timelines[m.id], last = tl[tl.length - 1] || {};
    const s = { hp: f.hp, wounded: !!f.wounded, dead: !!f.dead, destroyed: !!f.destroyed, damaged: !!f.damaged, fire: !!f.fire, det: !!f.det };
    if (m.type === 'ammo' && (f.det || f.fire)) { s.det = true; s.dead = true; s.fire = false; if (m.rounds > 0) m.rounds = 0; }      // cooked off, vented or burned out: the rack is empty from now on
    mod[m.id] = s; look[m.id] = { char: Math.max(last.char || 0, s.det ? 0.9 : 0), vent: !!last.vent };
  }
  VS.mod = mod; VS.look = look;
  if (rep.turretBlow && !VS.turret) VS.turret = { tb: rep.turretBlow, H0: rep.pre && rep.pre.hull ? rep.pre.hull.clone() : null };
  if (rep.throw && rep.throw.kind !== 'rock') VS.pose = { p: rep.throw.end.p.clone(), q: rep.throw.end.q.clone() };     // where the blast left the vehicle (the next shot meets it there; a swing on the suspension leaves it where it stood)
  for (const d of rep.dmg || []) vsAddScar(rep, d);
  if (rep.near && rep.near.W > 0) vsAddCrater(rep);
  vsAddPits(rep);
  VS.dead = VS.dead || !!rep.result.destroyed; VS.immobile = VS.immobile || !!rep.result.immobile; VS.noFire = VS.noFire || !!rep.result.noFire;
  VS.log.push({ i: rep.index, label: rep.label, headline: rep.result.headline, tone: rep.result.tone });
  rep.cum = vsSummary();
  vsUI();
}
/** repair: intact vehicle, full load again, no scars, no craters */
function vsReset() {
  VS.shots = 0; VS.mod = null; VS.look = null; VS.scars = []; VS.dead = false; VS.immobile = false; VS.noFire = false; VS.log = []; VS.turret = null;
  for (const c of VS.craters) { if (c.parent) c.parent.remove(c); c.geometry.dispose(); }
  VS.craters = [];
  for (const c of VS.pits) if (c.mesh) { if (c.mesh.parent) c.mesh.parent.remove(c.mesh); c.mesh.geometry.dispose(); }
  VS.pits = []; VS.pose = null; VS.live = null; VS_PIT_U.uPitN.value = 0;
  for (const m of TANK.modules) { if (m.type === 'ammo') m.rounds = ammoRoundsFor(APP.ammoLoad || 'full', m.def); m.gone = false; }      // (m.gone: a stern drum torn off - brClear left it set)
  if (typeof ammoVisual === 'function') ammoVisual();
  vsUI();
}
/** left panel switch */
function setCumulative(on) {
  VS.on = !!on; vsReset();
  if (!REPLAY.active) { resetTankAfterReplay(); updateSolidsWorld(); updateModulesWorld(); }
}

/* ------------------------------ what is drawn between shots ------------------------------ */
/** a turret blown off by an earlier shot lies where it landed (the end pose of its blow-off, 70_replay.js applyReplay).  Its pose is in the frame of the
    hull AT THAT SHOT (t.H0, yaw frame): when a later blast has moved the hull, it is converted so that the turret stays where it lies. */
function vsPlaceTurret(t) {
  const T_ = t || VS.turret, tb = T_.tb, tl = tb.tl, qr = new Quaternion().setFromEuler(new Euler(0, tb.rest.yaw, tb.rest.roll, 'YXZ'));
  TANK.blown = true;
  if (tb.Fm) { vsTurretWorld(tb.Fm.clone().multiply(new Matrix4().compose(new Vector3(tb.vLat.x * tl, tb.land, tb.vLat.z * tl), qr, _vsOne))); return; }     // launched from a thrown hull (vsLaunchFrame)
  const Lr = new Matrix4().compose(new Vector3(tb.vLat.x * tl, TK.YR + 0.003 + tb.land, TK.RZ + tb.vLat.z * tl), qr, _vsOne);
  vsTurretToNow(Lr, T_.H0);
}
/** turret matrix given in the turntable frame -> the hull frame of now; written into TANK.turret */
function vsTurretWorld(Lw) { Lw.premultiply(vsHullYaw().invert()); Lw.decompose(TANK.turret.position, TANK.turret.quaternion, _vsS); }
/** turret matrix given in the hull frame of the shot (H0) -> the hull frame of now; written into TANK.turret */
function vsTurretToNow(Lr, H0) {
  if (H0) { const Hn = vsHullYaw(); if (!vsSameM(Hn, H0)) Lr.premultiply(H0).premultiply(Hn.invert()); }
  Lr.decompose(TANK.turret.position, TANK.turret.quaternion, _vsS);
}
const _vsOne = new Vector3(1, 1, 1), _vsS = new Vector3(), _vsY = new Vector3(0, 1, 0), _vsQ1 = new Quaternion();
function vsSameM(a, b) { const e = a.elements, f = b.elements; for (let i = 0; i < 16; i++) if (Math.abs(e[i] - f[i]) > 1e-5) return false; return true; }
/** the hull's matrix in the yaw (turntable) frame */
function vsHullYaw() { TANK.root.updateWorldMatrix(true, true); GARAGE.turntable.updateWorldMatrix(true, false); return GARAGE.turntable.matrixWorld.clone().invert().multiply(TANK.hull.matrixWorld); }
/** the vehicle's root: hull yaw about the turntable centre, then the pose a blast left it in (VS.live during a replay, VS.pose after) */
function vsApplyRoot(yaw) {
  const pose = VS.live || (VS.on ? VS.pose : null), qy = _vsQ1.setFromAxisAngle(_vsY, yaw);
  if (!pose) { TANK.root.position.set(0, 0.12, 0); TANK.root.quaternion.copy(qy); }
  else { TANK.root.position.copy(pose.p).applyQuaternion(qy); TANK.root.quaternion.copy(qy).multiply(pose.q); }
  if (GARAGE.contactShadow) GARAGE.contactShadow.visible = !pose || !!pose.stand;     // (the soft blob under the tracks only fits the vehicle standing where it was built)
}
/** interior looks of the damage carried over (X-ray between shots) */
function vsApplyLooks() {
  if (!VS.on || !VS.mod) return;
  for (const m of TANK.modules) {
    const s = VS.mod[m.id], lk = VS.look[m.id]; if (!s) continue;
    const dead = s.dead || s.destroyed || s.det;
    if (!dead && !s.wounded && !s.damaged && !s.fire && !(lk && lk.char)) continue;
    setModuleLook(m, { hp01: m.maxHp > 0 ? s.hp / m.maxHp : 1, dead, wounded: s.wounded || s.damaged, heat: s.fire ? 0.6 : 0, char: (lk ? lk.char || 0 : 0) + (dead && m.type === 'crew' ? 0.25 : 0) });
  }
}

/* ------------------------------ near-miss craters ------------------------------ */
/** scorched craters on the floor: a soot texture MULTIPLIED onto the ground (dark core, radial streaks, fading to 1 = untouched at the rim) */
function vsCraterInit(scene) {
  const N = 256, c = makeCanvas(N, N), g = c.getContext('2d'), im = g.createImageData(N, N), rng = new RNG(4711);
  const ph = Array.from({ length: 5 }, () => rng.range(0, TAU));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (x - N / 2 + 0.5) / (N / 2), dy = (y - N / 2 + 0.5) / (N / 2), r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const st = 0.5 + 0.5 * Math.sin(a * 17 + ph[0] + 1.6 * Math.sin(a * 5 + ph[1])) * Math.sin(a * 9 + ph[2]);
    const rr = r * (1 + 0.12 * Math.sin(a * 7 + ph[3]) + 0.06 * Math.sin(a * 13 + ph[4]));
    let v = 1 - 0.9 * (1 - smoothstep(0.05, 0.45, rr));                        // charred, churned core
    v *= 1 - 0.68 * st * (1 - smoothstep(0.3, 1.0, rr));                       // soot streaks thrown outwards
    v *= 1 - 0.18 * (1 - smoothstep(0.38, 0.5, Math.abs(rr - 0.44) + 0.38));   // the lip of thrown-out soil
    v = clamp(v + (rng.next() - 0.5) * 0.06 * (1 - smoothstep(0.7, 1, rr)), 0, 1);
    if (rr > 0.98) v = 1;
    const i = (y * N + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = Math.round(v * 255); im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const tex = new CanvasTexture(c); tex.colorSpace = T.NoColorSpace;                // linear multipliers, not colours
  VS.mat = new MeshBasicMaterial({ map: tex, blending: T.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  VS.group = new Group(); VS.group.name = 'craters'; scene.add(VS.group);
  const warm = new Mesh(new PlaneGeometry(1, 1), VS.mat); warm.visible = false; warm.name = 'craterWarm'; VS.group.add(warm);     // its program is compiled by the warm-up (90_main.js)
  const pw = new Mesh(new PlaneGeometry(1, 1), vsPitMats().soil); pw.visible = false; pw.name = 'pitWarm'; VS.group.add(pw);      // ... and the one of the bomb craters
  APP.onFrame.push(vsPitFrame);
}
function vsAddCrater(rep) {
  if (!VS.mat) return;
  const n = rep.near, r = 0.3 + 0.55 * Math.cbrt(n.W), onTT = Math.hypot(n.p.x, n.p.z) < 6.85 - r * 0.2;
  const geo = new PlaneGeometry(2 * r, 2 * r, 10, 10); geo.rotateX(-PI / 2); geo.rotateY((rep.seed % 628) / 100);
  const P = geo.attributes.position;
  if (!onTT) for (let i = 0; i < P.count; i++) P.setY(i, vsGround(n.p.x + P.getX(i), n.p.z + P.getZ(i)) - n.p.y + 0.015);      // draped over the terrain
  else for (let i = 0; i < P.count; i++) P.setY(i, 0.012);
  geo.computeBoundingSphere();
  const m = new Mesh(geo, VS.mat); m.name = 'crater'; m.renderOrder = 2; m.userData.rep = rep;
  if (onTT) { GARAGE.turntable.updateWorldMatrix(true, false); m.position.copy(GARAGE.turntable.worldToLocal(n.p.clone())); GARAGE.turntable.add(m); }     // on the turntable / pad: turns with the vehicle like the debris
  else { m.position.copy(n.p); VS.group.add(m); }
  VS.craters.push(m);
}
/** during a replay the crater of that shot appears at the burst */
function vsCratersAt(rep, T) {
  for (const c of VS.craters) c.visible = !rep || c.userData.rep !== rep || T >= rep.T_imp;
  for (const c of VS.pits) if (c.mesh) c.mesh.visible = !rep || c.rep !== rep || T >= c.T;
}

/* ------------------------------ real craters (bombs, rockets) ------------------------------ */
// A big charge bursting at (or a little above) the ground digs a bowl: in soil radius 0.62 W^1/3 and depth 0.28 W^1/3 (FAB-1000 ~4.8 m / 2.2 m,
// FAB-250 2.9 m / 1.3 m), in concrete (pad, turntable, hangar floor) only 0.36 / 0.09 W^1/3 - the slab cracks and spalls.  A burst higher up digs less,
// above 0.5 W^1/3 nothing.  The crater mesh (bowl, thrown-up lip, apron) replaces the ground there: the floor and terrain materials drop their
// fragments inside the bowl (vsPatchGround, uniforms VS_PIT_U, updated every frame - a crater on the turntable turns with it).
const VS_PIT_MAX = 8;
const VS_PIT_U = { uPit: { value: Array.from({ length: VS_PIT_MAX }, () => new Vector4(0, 0, 0, -1e3)) }, uPitN: { value: 0 } };
const _vsW = new Vector3();
/** crater surface relative to the old ground at u = distance / R: the bowl below u 0.92, the lip up to 1.08, the apron down to the ground at 1.45 */
function vsPitProfile(c, u) {
  if (u < 0.92) return -c.D * Math.pow(1 - (u / 0.92) * (u / 0.92), 0.85);
  const L = c.D * (c.soft ? 0.14 : 0.08);
  return u < 1.08 ? L * smoothstep(0.92, 1.08, u) : u < 1.45 ? L * (1 - smoothstep(1.08, 1.45, u)) : 0;
}
/** the crater a burst of W kg at height h above the ground point P digs (null: none) - soil outdoors beyond the pad, concrete everywhere else */
/** a concrete slab (pad, turntable, hangar floor) lies on soil: a small charge only cracks it, a big bomb blows through it and craters the ground below */
function vsSlab(W) { const s = smoothstep(50, 400, W); return { r: lerp(0.58, 0.9, s), d: lerp(0.32, 0.75, s), heave: lerp(0.4, 0.9, s) }; }
function vsPitFor(P, W, h) {
  const k = Math.cbrt(W), hMax = 0.5 * k; if (W < 20 || h > hMax) return null;
  const soft = APP.venue === 'range' && Math.hypot(P.x, P.z) > 6.85, f = 1 - Math.max(0, h) / hMax, sl = soft ? { r: 1, d: 1 } : vsSlab(W);
  const R = 0.62 * sl.r * k * (0.45 + 0.55 * f), D = 0.28 * sl.d * k * f;
  return R < 0.6 || D < 0.05 ? null : { p: new Vector3(P.x, vsGroundBase(P.x, P.z), P.z), w: new Vector3(P.x, 0, P.z), R, D, soft };
}
/** ground with extra (not yet committed) craters: the simulation of a shot sees the crater it digs itself */
function vsGroundWith(x, z, extra) { let h = vsGround(x, z); for (const c of extra || []) { const d = Math.hypot(x - c.p.x, z - c.p.z); if (d < c.R * 1.45) h += vsPitProfile(c, d / c.R); } return h; }
/** the floor / terrain / pad materials: no surface inside a crater bowl (installed at boot, before anything is compiled) */
function vsPatchGround(mat) {
  if (!mat || mat.userData.vsPit) return; mat.userData.vsPit = true;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.uniforms.uPit = VS_PIT_U.uPit; sh.uniforms.uPitN = VS_PIT_U.uPitN;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPitW;').replace('#include <project_vertex>', '#include <project_vertex>\n  vPitW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPitW; uniform vec4 uPit[' + VS_PIT_MAX + ']; uniform int uPitN;')
      .replace('void main() {', 'void main() {\n  for (int i = 0; i < ' + VS_PIT_MAX + '; i++) { if (i >= uPitN) break; vec4 c = uPit[i]; if (vPitW.y < c.w && distance(vPitW.xz, c.xy) < c.z) discard; }');
  };
  mat.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|pit'; };
  mat.needsUpdate = true;
}
function vsPatchGrounds() { for (const m of [MAT.floor, MAT.floorDecal, MAT.tread, MAT.lampOrange, MAT.lampEmissive, MAT.rgPad, VS.mat]) vsPatchGround(m); }   // (VS.mat: the soot of a near miss lies flat on the old ground - inside a bowl it floated over it; the bowl has its own soot)
/** every frame: the visible craters -> the discard uniforms */
function vsPitFrame() {
  const U = VS_PIT_U; let n = 0;
  for (const c of VS.pits) {
    if (!c.mesh || n >= VS_PIT_MAX) continue; let vis = true; for (let o = c.mesh; o; o = o.parent) if (!o.visible) { vis = false; break; } if (!vis) continue;
    // open out to 1.06 R: the bowl's rim wobbles between 0.79 and 1.05 R (vsPitMesh), a circle at 0.92 R left slivers of floor / seams over it; the
    // crater's own lip and apron reach at least 1.25 R, so nothing opens beyond them
    c.mesh.getWorldPosition(_vsW); c.w.copy(_vsW); U.uPit.value[n++].set(c.w.x, c.w.z, c.R * 1.06, vsGroundBase(c.w.x, c.w.z) + 0.4);
  }
  U.uPitN.value = n;
}
/** materials of the crater mesh: churned soil (the range's dirt), concrete (the pad's or the hangar's) - one program, compiled by the warm-up */
function vsPitMats() {
  if (VS.pitMats) return VS.pitMats;
  const mk = (src) => new MeshStandardMaterial({ map: src && src.map, normalMap: src && src.normalMap, vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.45 });
  return (VS.pitMats = { soil: mk(MAT.rgDirt || MAT.concrete), pad: mk(MAT.rgPad || MAT.concrete), hall: mk(MAT.concrete) });
}
/** the crater mesh: a polar grid draped over the old ground (bowl, lip, apron), darker and sooty inside; parented to the turntable on it (turns with it) */
function vsPitMesh(c, seed) {
  const NR = 24, NS = 56, rng = new RNG((seed >>> 0) || 1), ph = [rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU)], P = c.p, pos = [], col = [], uv = [], idx = [];
  for (let j = 0; j <= NR; j++) {
    const u = 0.02 + 1.43 * Math.pow(j / NR, 0.85);
    for (let i = 0; i < NS; i++) {
      const a = i / NS * TAU, wob = 1 + 0.07 * Math.sin(3 * a + ph[0]) + 0.045 * Math.sin(7 * a + ph[1]) + 0.025 * Math.sin(13 * a + ph[2]);
      const r = u * c.R * wob, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
      const y = vsGroundBase(x, z) + vsPitProfile(c, u) * (1 + (rng.next() - 0.5) * (u < 0.92 ? 0.16 : 0.3)) - (j === NR ? 0.03 : 0);
      pos.push(x - P.x, y - P.y, z - P.z); uv.push(x / 4, z / 4);
      const churn = u < 0.92 ? 0.36 + 0.16 * rng.next() + 0.26 * smoothstep(0.3, 0.92, u) : u < 1.15 ? 0.72 + 0.14 * rng.next() : lerp(0.8, 1.0, smoothstep(1.15, 1.45, u));
      const v = churn * (1 - 0.5 * (1 - smoothstep(0.0, 0.75, u))); col.push(v, v * 0.96, v * 0.91);
    }
  }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NS; i++) { const a = j * NS + i, b = j * NS + (i + 1) % NS; idx.push(a, b, a + NS, b, b + NS, a + NS); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('color', new Float32BufferAttribute(col, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const M = vsPitMats(), m = new Mesh(g, c.soft ? M.soil : APP.venue === 'range' ? M.pad : M.hall); m.name = 'crater'; m.receiveShadow = true;
  if (Math.hypot(P.x, P.z) < 6.85 + c.R) { const tt = GARAGE.turntable; tt.updateWorldMatrix(true, false); m.position.copy(tt.worldToLocal(P.clone())); m.quaternion.copy(tt.getWorldQuaternion(new Quaternion()).invert()); tt.add(m); }
  else { m.position.copy(P); VS.group.add(m); }
  return m;
}
function vsAddPits(rep) {
  for (const c of rep.pits || []) { if (VS.pits.length >= VS_PIT_MAX) { const o = VS.pits.shift(); if (o.mesh) { if (o.mesh.parent) o.mesh.parent.remove(o.mesh); o.mesh.geometry.dispose(); } }
    const q = Object.assign({}, c, { p: c.p.clone(), w: c.p.clone(), rep }); q.mesh = vsPitMesh(q, rep.seed + VS.pits.length * 977); VS.pits.push(q); }
}

/* ------------------------------ the vehicle thrown by a blast ------------------------------ */
// Every face of the hull box that sees a burst takes its reflected impulse (surface-burst fit to Kingery-Bulmash: i = 620 W^1/3 Z^-1.2 Pa s, Z = R / W^1/3
// m/kg^1/3, x cos^1.5 of the incidence; the belly only from bursts below it, screened by the tracks from bursts beside it).  The sum J and its moment L
// about the centre of gravity start a rigid-body motion of the 46.5 t box (contact points on tracks, hull edges and turret roof against the ground and the
// crater, friction, a little bounce) until it rests: shoved, rocked onto its side, or rolled onto its roof.  A Tiger tank flipped by a near miss in 1944
// is the real-world reference; a T-90M is lighter.  The turret block has its own impulse: enough of it and the turret is torn off its ring.
const VS_M = 46500, VS_MT = 12000, VS_CG = new Vector3(0, 1.05, -0.2);
const VS_I = new Vector3(VS_M / 12 * (2.3 * 2.3 + 6.9 * 6.9), VS_M / 12 * (3.8 * 3.8 + 6.9 * 6.9), VS_M / 12 * (3.8 * 3.8 + 2.3 * 2.3));
const VS_PTS = (() => {
  const p = [];
  for (const x of [-1.75, 1.75]) for (const z of [-3.3, -2.2, -1.1, 0, 1.1, 2.2, 3.3]) p.push(new Vector3(x, 0, z));       // track ground runs
  for (const x of [-1.9, 1.9]) for (const z of [-3.4, -1.2, 1.2, 3.4]) p.push(new Vector3(x, 1.4, z));                   // hull deck edges
  for (const x of [-1.6, 1.6]) for (const z of [-2.6, 1.3]) p.push(new Vector3(x, 2.3, z));                               // turret roof
  for (const x of [-1.7, 1.7]) { p.push(new Vector3(x, 0.5, 3.45)); p.push(new Vector3(x, 0.6, -3.45)); }                  // bow, stern
  return p;
})();
// the body that flies: the whole tank, or the hull alone (34.5 t, centre of gravity lower) when the turret has left it - an overturned hull then lies on its deck
const VS_BODY = {
  full: { M: VS_M, cg: VS_CG, I: VS_I, pts: VS_PTS },
  hull: { M: VS_M - VS_MT, cg: new Vector3(0, 0.76, -0.03), I: new Vector3((VS_M - VS_MT) / 12 * (1.45 * 1.45 + 6.9 * 6.9), (VS_M - VS_MT) / 12 * (3.8 * 3.8 + 6.9 * 6.9), (VS_M - VS_MT) / 12 * (3.8 * 3.8 + 1.45 * 1.45)), pts: VS_PTS.filter(p => p.y < 2) }
};
// The coupling of the blast to the hull (tuned against the record: heavy bombs bursting within a few metres overturned 45-57 t tanks in 1944, a 100 kg charge
// beside one rocks it).  gear: the running-gear band of the side (road wheels, track, gaps) lets most of the blast through; chan: a burst at the ground beside
// the vehicle drives its shock under the hull, where it is trapped between belly and ground; heave: the soil thrown up by the forming crater, heaveH W^1/3
// (1 - u^2) (1 - u)^heaveN Pa s at u = distance / crater radius (the ejected depth times its speed: most of it near ground zero; in all ~0.65 heaveH W^1/3 Rc^2,
// proportional to W); aMin: a charge touching a face loads it as if it stood off by aMin W^1/3 (the detonation products are no point source).
const VS_TUNE = { gear: 0.5, gearY: 0.62, chan: 0.3, heaveH: 14000, heaveN: 0.8, heaveOut: 0.25, aMin: 0.12 };
function vsHullSamples() {
  if (VS._smp) return VS._smp; const S = [], G = 0.5, X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
  const face = (n, c, u, v, su, sv, tur, run) => { const nu = Math.max(1, Math.round(su / G)), nv = Math.max(1, Math.round(sv / G)), a = su * sv / (nu * nv); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) S.push({ p: c.clone().addScaledVector(u, (i + 0.5) / nu * su - su / 2).addScaledVector(v, (j + 0.5) / nv * sv - sv / 2), n, a, tur: !!tur, run: !!run }); };
  face(X, new Vector3(1.9, 0.78, 0), Z, Y, 6.9, 1.35); face(X.clone().negate(), new Vector3(-1.9, 0.78, 0), Z, Y, 6.9, 1.35);        // hull sides (with the running gear)
  face(Z, new Vector3(0, 0.9, 3.45), X, Y, 3.6, 1.1); face(Z.clone().negate(), new Vector3(0, 0.9, -3.45), X, Y, 3.6, 1.1);          // bow, stern
  face(Y, new Vector3(0, 1.45, 0), X, Z, 3.6, 6.9); face(Y.clone().negate(), new Vector3(0, 0.45, 0), X, Z, 2.6, 6.6);              // deck, belly
  for (const sx of [-1, 1]) face(Y.clone().negate(), new Vector3(sx * 1.6, 0.05, 0), X, Z, 0.6, 6.6, false, true);                   // the track runs on the ground
  face(X, new Vector3(1.75, 1.88, -0.7), Z, Y, 4.4, 0.85, 1); face(X.clone().negate(), new Vector3(-1.75, 1.88, -0.7), Z, Y, 4.4, 0.85, 1);   // turret block
  face(Z, new Vector3(0, 1.88, 1.5), X, Y, 3.5, 0.85, 1); face(Z.clone().negate(), new Vector3(0, 1.88, -2.9), X, Y, 3.5, 0.85, 1); face(Y, new Vector3(0, 2.3, -0.7), X, Z, 3.5, 4.4, 1);
  return (VS._smp = S);
}
/** blasts [{ pos (world), W, h (height above the ground) }] on the vehicle whose root has world matrix rootM: { J, L (about the CG), Jt (on the turret block), cg }.
    Besides the air blast on the faces, a burst at the ground HEAVES what stands within its crater: the soil and the gas driven under the hull lift that part
    of the vehicle (the mechanism of a mine; the main reason big bombs overturn tanks).  i_heave = 3200 W^2/3 / (d^2 + (0.3 W^1/3)^2), d = horizontal distance,
    fading out from 0.7 to 1.2 crater radii; concrete heaves at 40 %. */
function vsBlastLoad(blasts, rootM, noTur) {
  const U = VS_TUNE, B = noTur ? VS_BODY.hull : VS_BODY.full, S = vsHullSamples(), J = new Vector3(), L = new Vector3(), Jt = new Vector3(), Jh = new Vector3(), cg = B.cg.clone().applyMatrix4(rootM), nm = new Matrix3().getNormalMatrix(rootM), inv = rootM.clone().invert();
  const p = new Vector3(), n = new Vector3(), r = new Vector3(), d = new Vector3(), arm = new Vector3();
  for (const b of blasts) {
    const k = Math.cbrt(b.W), bl = b.pos.clone().applyMatrix4(inv), beside = Math.abs(bl.x) > 1.9 || Math.abs(bl.z) > 3.45, h = b.h !== undefined ? b.h : 9;
    const soft = APP.venue === 'range' && Math.hypot(b.pos.x, b.pos.z) > 6.85, sl = soft ? { r: 1, heave: 1 } : vsSlab(b.W), fh = 1 - Math.max(0, h) / (0.5 * k);
    const heave = b.W >= 20 && fh > 0 ? sl.heave * fh * fh : 0, Rc = 0.62 * sl.r * k * (0.45 + 0.55 * Math.max(0, fh));          // (the crater of vsPitFor)
    const chan = beside && h < 0.3 * k ? U.chan * (1 - Math.max(0, h) / (0.3 * k)) : 0;      // the shock running along the ground gets under the hull and is trapped there
    const aMin = U.aMin * k;                                                               // the detonation products are no point source: a charge touching a face loads it as if it stood off by this much
    for (const s of S) {
      if (noTur && s.tur) continue;
      p.copy(s.p).applyMatrix4(rootM); n.copy(s.n).applyMatrix3(nm).normalize(); r.subVectors(p, b.pos); const R = r.length(); if (R < 1e-3) continue;
      let a = -n.dot(r), Rf = R; if (a > 0 && a < aMin) { Rf = Math.sqrt(Math.max(0, R * R - a * a) + aMin * aMin); a = aMin; }
      const cos = a / Rf, iR = 620 * k * Math.pow(Math.max(Rf, 0.35) / k, -1.2);
      let i = 0;
      if (s.n.y < -0.5) { if (!s.run) i = beside ? chan * iR : cos > 0 ? iR * Math.pow(cos, 1.5) : 0; }      // belly (the track runs sit on the ground: no air under them)
      else if (cos > 0) i = iR * Math.pow(cos, 1.5) * (!s.tur && Math.abs(s.n.x) > 0.5 && s.p.y < U.gearY ? U.gear : 1);
      if (i > 0) { d.copy(n).multiplyScalar(-i * s.a); if (s.tur) Jt.add(d); J.add(d); L.add(arm.subVectors(p, cg).cross(d)); }
      if (heave && s.n.y < -0.5) {                                                        // the ground heaving under the belly and the tracks
        const dh = Math.hypot(p.x - b.pos.x, p.z - b.pos.z), u = dh / Rc; if (u >= 1) continue;
        const ih = U.heaveH * k * (1 - u * u) * Math.pow(1 - u, U.heaveN) * heave * s.a;
        d.set(p.x - b.pos.x, 0, p.z - b.pos.z); if (d.lengthSq() > 1e-6) d.normalize().multiplyScalar(U.heaveOut); d.y = 1; d.normalize().multiplyScalar(ih);
        J.add(d); Jh.add(d); L.add(arm.subVectors(p, cg).cross(d));
      }
    }
  }
  return { J, L, Jt, Jh, cg, noTur: !!noTur };
}
/** rigid-body flight / roll of the vehicle from the load until it rests.  ground(x, z): world height.  Returns { keys: [{p, q}] at 60 Hz (root origin and
    orientation in the yaw frame), t1, end, airborne, tilt (deg), shift (m), vmax, impact (m/s of the hardest landing) } or null when nothing visible happens */
function vsThrowSim(load, rootM0, yaw, ground, seed, sep) {
  // sep { t, vUp }: the ammunition throws the turret off t s into the throw - from then on the hull flies alone, pushed down by the same charge
  let B = load.noTur ? VS_BODY.hull : VS_BODY.full, M = B.M, Ib = B.I, sepAt = -1, sepFail = false; const DT = 1 / 480, MAXT = 6, rng = new RNG(seed >>> 0);
  const q = new Quaternion().setFromRotationMatrix(rootM0), x = load.cg.clone(), v = load.J.clone().multiplyScalar(1 / M);
  if (v.y < 0) v.y = 0;                                                                          // pressed into the ground: the running gear takes it
  const Iinv = (vec) => { const l = vec.clone().applyQuaternion(_vsQ2.copy(q).invert()); l.x /= Ib.x; l.y /= Ib.y; l.z /= Ib.z; return l.applyQuaternion(q); };
  const w = Iinv(load.L), w0 = w.clone(), q0 = q.clone();
  let cgL = B.cg; const rw = new Vector3(), Pw = new Vector3(), vp = new Vector3(), tmp = new Vector3(), keys = [], qy = new Quaternion().setFromAxisAngle(_vsY, -yaw);
  const rootOf = () => ({ p: x.clone().sub(cgL.clone().applyQuaternion(q)).applyQuaternion(qy), q: qy.clone().multiply(q) });
  const start = rootOf(); keys.push(start);
  let t = 0, quiet = 0, air = false, impact = 0, tImpact = 0, vmax = v.length(), next = 1 / 60, rise = 0; const y0 = x.y;
  const e = 0.05, gradN = (X, Z) => { const hx = ground(X + e, Z) - ground(X - e, Z), hz = ground(X, Z + e) - ground(X, Z - e); return new Vector3(-hx / (2 * e), 1, -hz / (2 * e)).normalize(); };
  while (t < MAXT) {
    if (sep && sepAt < 0 && !sepFail && t >= sep.t && B === VS_BODY.full) {
      const upw = _vsY.clone().applyQuaternion(q);
      if (upw.y < 0.45) sepFail = true;                                                    // on its side / roof by then: the turret stays on, pinned
      else {
        const H = VS_BODY.hull, dc = H.cg.clone().sub(B.cg).applyQuaternion(q);
        x.add(dc); v.add(w.clone().cross(dc)); B = H; M = H.M; Ib = H.I; cgL = H.cg;
        v.addScaledVector(upw, -VS_MT * sep.vUp * 0.6 / M); sepAt = t; quiet = 0;
      }
    }
    t += DT; v.y -= 9.81 * DT; x.addScaledVector(v, DT);
    { const hx = w.x * DT * 0.5, hy = w.y * DT * 0.5, hz = w.z * DT * 0.5, qx = q.x, qyy = q.y, qz = q.z, qw = q.w; q.set(qx + hx * qw + hy * qz - hz * qyy, qyy + hy * qw + hz * qx - hx * qz, qz + hz * qw + hx * qyy - hy * qx, qw - hx * qx - hy * qyy - hz * qz).normalize(); }
    const C = [];
    for (const pl of B.pts) {
      rw.copy(pl).sub(cgL).applyQuaternion(q); Pw.copy(x).add(rw); const h = ground(Pw.x, Pw.z), pen = h - Pw.y;
      if (pen > 0) C.push({ r: rw.clone(), n: gradN(Pw.x, Pw.z), pen });
    }
    if (!C.length) { if (t > 0.05) air = true; quiet = 0; }
    else {
      for (let it = 0; it < 6; it++) for (const c of C) {
        vp.copy(w).cross(c.r).add(v); const vn = vp.dot(c.n); if (vn >= 0) continue;
        if (it === 0 && -vn > impact) { impact = -vn; tImpact = t; }
        const kN = 1 / M + c.n.dot(tmp.copy(Iinv(c.r.clone().cross(c.n))).cross(c.r)), jn = -(1 + (it === 0 && vn < -1.5 ? 0.15 : 0)) * vn / kN;
        v.addScaledVector(c.n, jn / M); w.add(Iinv(c.r.clone().cross(c.n).multiplyScalar(jn)));
        vp.copy(w).cross(c.r).add(v); const vt = vp.addScaledVector(c.n, -vp.dot(c.n)), tl = vt.length();
        if (tl > 1e-4) { const tv = vt.multiplyScalar(1 / tl), kT = 1 / M + tv.dot(tmp.copy(Iinv(c.r.clone().cross(tv))).cross(c.r)), jt = Math.min(tl / kT, 0.65 * jn); v.addScaledVector(tv, -jt / M); w.add(Iinv(c.r.clone().cross(tv).multiplyScalar(-jt))); }
      }
      let deep = null; for (const c of C) if (!deep || c.pen > deep.pen) deep = c; x.addScaledVector(deep.n, Math.max(0, deep.pen - 0.004) * 0.45);
      v.multiplyScalar(1 - 0.9 * DT); w.multiplyScalar(1 - 1.4 * DT);                              // the tracks plough, the hull grinds: it comes to rest
      quiet = v.length() < 0.05 && w.length() < 0.05 ? quiet + DT : 0;
    }
    if (t >= next) { keys.push(rootOf()); next += 1 / 60; }
    rise = Math.max(rise, x.y - y0);
    if (quiet > 0.3) break;
  }
  const end = rootOf(); keys.push(end);
  if (![end.p.x, end.p.y, end.p.z, end.q.w].every(Number.isFinite)) return null;               // (never: a broken load must not break the replay)
  const up = _vsY.clone().applyQuaternion(end.q), tilt = Math.acos(clamp(up.y, -1, 1)) / DEG, shift = end.p.distanceTo(start.p), turn = start.q.angleTo(end.q) / DEG;
  let kind = tilt > 125 ? 'roof' : tilt > 55 ? 'side' : tilt > 12 ? 'tilt' : 'shove', rock = 0;
  const moved = shift >= 0.12 || turn >= 2 || air;
  // what the rigid contacts cannot show: the vehicle swings on its torsion bars - the roll / pitch rate the blast gave it as a damped oscillation
  // (roll ~1.5 Hz, pitch ~1.2 Hz, damping 0.3 of critical; about a point half a metre above the track contact)
  if (kind === 'shove' && rise < 0.15) {
    const wl = w0.applyQuaternion(q0.invert()), aR = clamp(wl.z / 9.4, -0.07, 0.07), aP = clamp(wl.x / 7.5, -0.05, 0.05);
    rock = Math.max(Math.abs(aR), Math.abs(aP)) / DEG;
    if (rock > 0.5) {
      while (keys.length < 2.4 * 60) keys.splice(keys.length - 1, 0, { p: end.p.clone(), q: end.q.clone() });
      const c = new Vector3(0, 0.5, cgL.z), qr = new Quaternion(), e0 = new Euler(), z = 0.3;
      for (let i = 1; i < keys.length - 1; i++) {
        const tt = i / 60, k = keys[i], th = (a, wn) => a * Math.exp(-z * wn * tt) * Math.sin(wn * Math.sqrt(1 - z * z) * tt);
        qr.setFromEuler(e0.set(th(aP, 7.5), 0, th(aR, 9.4), 'XYZ'));
        const q1 = k.q.clone().multiply(qr); k.p.add(c.clone().applyQuaternion(k.q)).sub(c.clone().applyQuaternion(q1)); k.q.copy(q1);
      }
      t = Math.max(t, (keys.length - 1) / 60); if (!moved) kind = 'rock';
    }
  }
  if (!moved && kind !== 'rock') return null;
  return { keys, t1: t, end, start, airborne: air, tilt, shift, turn, vmax, rise, rock, impact, tImpact, noTur: B === VS_BODY.hull, sepAt, sepFail, kind };
}
const _vsQ2 = new Quaternion();
/** world matrix of the root for a pose in the yaw frame */
function vsRootMatrix(pose, yaw) { const qy = new Quaternion().setFromAxisAngle(_vsY, yaw); return new Matrix4().compose(pose.p.clone().applyQuaternion(qy), qy.clone().multiply(pose.q), _vsOne); }
/** pose of a throw at t seconds after it started (keys at 60 Hz) */
function vsThrowPose(th, t) {
  const k = th.keys, f = clamp(t * 60, 0, k.length - 1.001), i = Math.floor(f), u = f - i, a = k[i], b = k[i + 1] || a;
  return { p: a.p.clone().lerp(b.p, u), q: a.q.clone().slerp(b.q, u) };
}
/** a turret leaving a hull that the blast is throwing: its flight starts from the ring where the hull is at that moment (the throw's pose at tb.T) and runs in a
    yaw-aligned launch frame tb.Fm (turntable frame, tb.q0 = its attitude in it at launch); it comes down on the ground (craters included) clear of where the
    hull comes to rest.  False: the hull lies on its side or roof by then - the turret stays on, pinned under it. */
function vsLaunchFrame(tb, th, ground) {
  const pose = vsThrowPose(th, Math.max(0, tb.T - th.T0));
  if (th.sepFail || _vsY.clone().applyQuaternion(pose.q).y < 0.45) return false;
  TANK.hull.updateMatrix();
  const seat = new Matrix4().compose(new Vector3(0, TK.YR + 0.003, TK.RZ), new Quaternion().setFromAxisAngle(_vsY, APP.pose.turretYaw), _vsOne);
  const Tw = new Matrix4().compose(pose.p, pose.q, _vsOne).multiply(TANK.hull.matrix).multiply(seat), p0 = new Vector3(), q0 = new Quaternion(); Tw.decompose(p0, q0, _vsS);
  const fw = new Vector3(0, 0, 1).applyQuaternion(pose.q), qF = new Quaternion().setFromAxisAngle(_vsY, Math.atan2(fw.x, fw.z));
  tb.Fm = new Matrix4().compose(p0, qF, _vsOne); tb.q0 = qF.clone().invert().multiply(q0);
  // the hull at rest (turntable frame): box 3.8 x (1.5 hull / 2.3 with turret) x 6.9 in any attitude - the turret (about 3.4 m about its ring) lands clear of it
  const eq = th.end.q, hc = new Vector3(0, 0.9, 0).applyQuaternion(eq).add(th.end.p), ax = [[new Vector3(1, 0, 0).applyQuaternion(eq), 1.9], [new Vector3(0, 1, 0).applyQuaternion(eq), th.noTur ? 0.75 : 1.15], [new Vector3(0, 0, 1).applyQuaternion(eq), 3.45]];
  const ang = Math.atan2(tb.vLat.z, tb.vLat.x), dl = new Vector3(Math.cos(ang), 0, Math.sin(ang)), dir = dl.clone().applyQuaternion(qF), low = turretLowest(tb.rest.roll);
  let dist = Math.hypot(tb.vLat.x, tb.vLat.z) * tb.tl, P = new Vector3();
  for (let it = 0; it < 60; it++) {
    P.copy(p0).addScaledVector(dir, dist); const u = new Vector3(P.x - hc.x, 0, P.z - hc.z), du = u.length(); if (du > 1e-3) u.multiplyScalar(1 / du);
    let e = 3.4; for (const [a, hl] of ax) e += hl * Math.abs(a.x * u.x + a.z * u.z);
    if (du >= e) break; dist += 0.35;
  }
  let land = ground(P.x, P.z) - low - p0.y; if (tb.vUp * tb.vUp < 19.6 * land + 1) tb.vUp = Math.sqrt(19.6 * Math.max(0, land)) + 2.5;
  const tl = (tb.vUp + Math.sqrt(tb.vUp * tb.vUp - 19.6 * land)) / 9.8;
  tb.land = land; tb.tl = tl; tb.vLat = dl.multiplyScalar(dist / tl);
  return true;
}

/* ------------------------------ summary (result card, left panel) ------------------------------ */
function vsSummary() {
  const M = VS.mod || {}, crew = TANK.modules.filter(m => m.type === 'crew');
  const st = (m) => M[m.id] || {};
  return {
    shots: VS.shots, total: crew.length, alive: crew.filter(m => !st(m).dead).length, wnd: crew.filter(m => !st(m).dead && st(m).wounded).length,
    lost: TANK.modules.filter(m => m.type !== 'crew' && m.type !== 'ammo' && st(m).destroyed).map(m => m.cn),
    hurt: TANK.modules.filter(m => m.type !== 'crew' && m.type !== 'ammo' && !st(m).destroyed && st(m).damaged).map(m => m.cn),
    burning: TANK.modules.filter(m => st(m).fire).map(m => m.cn), cooked: TANK.modules.filter(m => m.type === 'ammo' && st(m).det).length,
    turretOff: !!VS.turret, dead: VS.dead, immobile: !!VS.immobile, noFire: !!VS.noFire, holes: VS.scars.filter(s => s.kind === 'hole').length, dents: VS.scars.filter(s => s.kind === 'dish').length, craters: VS.craters.length
  };
}
/** one line: '第 3 发后 · 乘员 2/3 (1 重伤) · 损毁 发动机 · 起火 ... · 已击毁' */
function vsText(s) {
  const p = ['第 ' + s.shots + ' 发后', '乘员 ' + s.alive + '/' + s.total + (s.wnd ? ' (' + s.wnd + ' 重伤)' : '')];
  if (s.lost.length) p.push('损毁 ' + s.lost.join('、')); if (s.hurt.length) p.push('受损 ' + s.hurt.join('、'));
  if (s.burning.length) p.push('起火 ' + s.burning.join('、')); if (s.cooked) p.push('弹架殉爆/烧光 ' + s.cooked);
  if (s.turretOff) p.push('炮塔已飞出'); if (s.immobile && !s.dead) p.push('无法机动'); if (s.noFire && !s.dead) p.push('火炮失效');
  if (s.holes) p.push('弹孔 ' + s.holes); if (s.dents) p.push('凹陷 ' + s.dents);
  p.push(s.dead ? '已击毁' : s.immobile || s.noFire || s.wnd || s.alive < s.total || s.lost.length ? '战斗力受损' : '战斗力完好');
  return p.join(' · ');
}
function vsUI() {
  const e = document.getElementById('vsStat'); if (!e) return;
  if (!VS.on) { e.textContent = '每发都打完好的车辆'; e.className = ''; return; }
  if (!VS.shots) { e.textContent = '车况完好 · 尚未中弹'; e.className = ''; return; }
  const s = vsSummary(); e.textContent = vsText(s); e.className = s.dead ? 'dead' : 'hurt';
}

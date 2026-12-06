'use strict';
/* ============================================================================
   61_sim.js : terminal-ballistics simulation  ->  Replay object
   Phase 1  : physical simulation in physical time tau (seconds after first impact):
              plate impact (ricochet / stop / pen), residual energy, normalisation,
              plug, spall, fuze delay, burst, fragment tracing, module damage.
   Phase 2  : slow-motion time warp tau->T, aftermath (ammo cook-off, fire,
              turret blow-off), module timelines, final verdict.
   Everything is deterministic for a given seed, so the replay can be scrubbed.
   ============================================================================ */

const T_IMP = 1.25;                       // display time of first impact (approach phase before it)

/* blown-off turret: possible resting rolls about the gun axis (upright twice as likely, upside-down, on its left / right side) and the points that can touch the floor
   (x, y in the turret frame: shell corners + the barrel); turretLowest(roll) = lowest y of those points after the roll, so the turret rests ON the floor */
const TB_ROLLS = [0, 0, PI, 0.95, -0.95];
const TB_PTS = [[-1.78, -0.04], [1.78, -0.04], [-1.78, 1.45], [1.78, 1.45], [0, 0.157], [0, 0.397]];
function turretLowest(roll) { const s = Math.sin(roll), c = Math.cos(roll); let m = 1e9; for (const [x, y] of TB_PTS) m = Math.min(m, x * s + y * c); return m; }

/** does a shell go off inside the hull?  (most directions from the point are closed by armour) */
function burstInside(p) {
  let shut = 0;
  for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (collectHits(p, new Vector3(d[0], d[1], d[2]), 4, true).some(h => h.solid.tNom > 25 && !h.solid.era && h.solid.kind !== 'soft' && !h.solid.id.startsWith('barrel'))) shut++;     // (the bore of the gun is not the inside of the vehicle)
  return shut >= 5;
}

/* ------------------------------ how plates deform and tear under a blast ------------------------------ */
/** the free span of a plate face (its welded edges are the supports): radius min(sqrt(A / pi), 2 A / perimeter) - a long plate dishes across its short side */
function plateSpan(S, plane) {
  S._span = S._span || {}; if (S._span[plane] !== undefined) return S._span[plane];
  const f = S.faces && S.faces.find(q => q.plane === plane); let r = 0.5;
  if (f && f.poly.length >= 3 && S.planes[plane]) {
    const n = S.planes[plane].n, c = new Vector3(), p = f.poly; let A = 0, L = 0;
    for (let k = 0; k < p.length; k++) { const a = p[k], b = p[(k + 1) % p.length]; A += c.crossVectors(a, b).dot(n) / 2; L += a.distanceTo(b); }
    A = Math.abs(A); r = clamp(Math.min(Math.sqrt(A / Math.PI), 2 * A / Math.max(L, 1e-3)), 0.15, 1.6);
  }
  return (S._span[plane] = r);
}
/** the steel that resists bending: a composite array bends on its steel faces (~45 % of it, at most 120 mm) */
function plateBendT(S) { return (S.type === 'composite' ? Math.min(0.45 * S.tNom, 120) : S.tNom) / 1000; }
/** permanent dishing of a welded (clamped) plate under an impulse (Nurick & Martin's damage number for localised blast loads):
      phi = I (1 + ln(Rp / R0)) / (pi Rp T^2 sqrt(rho sigma)),  delta / T = 0.425 phi + 0.277   (RHA: rho 7850 kg/m3, sigma ~1.1 GPa dynamic -> sqrt 2.94e6)
    below phi ~0.65 the plate springs mostly back (the dent fades out to nothing at phi 0.15); beyond delta / T ~2.2 the welds along its edges crack.
    I = impulse on the plate (N s), R0 = radius it is spread over, Rp = the plate's free span (plateSpan). */
function plateDishFromImpulse(I, R0, S, plane) {
  const Rp = plateSpan(S, plane), Tb = plateBendT(S);
  const phi = I * (1 + Math.log(Math.max(1, Rp / R0))) / (Math.PI * Rp * Tb * Tb * 2.94e6);
  const dT = phi >= 0.65 ? 0.425 * phi + 0.277 : 0.553 * smoothstep(0.15, 0.65, phi);
  return { phi, D: Math.min(dT, 3) * Tb, dT, R: clamp(0.35 * R0 + 0.75 * Rp, 0.15, 1.3), Rp, R0, I, tear: dT > 2.2 };
}
/** ... under a blast of W kg TNT whose nearest point on the plate is r away: the Kingery-Bulmash reflected impulse there (i0 = 620 W^1/3 Z^-1.2 Pa s, a charge
    touching the plate acts from no closer than 0.12 W^1/3), spread like a point source over the plate (R0 = 0.82 a), integrated over its free span */
function plateDish(W, r, S, plane) {
  const k = Math.cbrt(W), a = Math.max(r, 0.12 * k), i0 = 620 * k * Math.pow(Math.max(a, 0.35) / k, -1.2), Rp = plateSpan(S, plane);
  const I = i0 * (Math.PI / 0.35) * a * a * (1 - Math.pow(1 + (Rp / a) * (Rp / a), -0.35));
  return plateDishFromImpulse(I, 0.82 * a, S, plane);
}
/** radius of the hole a contact / close burst tears into a plate of effective thickness Teq (mm) whose nearest point is r away: inside r_b the burst can
    still breach it (breachAt(W, r_b) = Teq  ->  r_b = 0.12 W^1/3 (Tc / Teq - 1)^(2/3)), on the plate sqrt(r_b^2 - r^2); 0 when it cannot */
function breachRadius(W, Teq, r) {
  const Tc = contactBreachT(W); if (Tc <= Teq) return 0;
  const rb = 0.12 * Math.cbrt(W) * Math.pow(Tc / Teq - 1, 2 / 3);
  return Math.sqrt(Math.max(0, rb * rb - r * r));
}
/** share of a convex face (world-space polygon) that lies within rho of c: 7 sample points per fan triangle, area-weighted */
const FACE_SMP = [[1 / 3, 1 / 3], [0.5, 0], [0, 0.5], [0.5, 0.5], [0.8, 0.1], [0.1, 0.8], [0.1, 0.1]];
function faceShareWithin(poly, c, rho) {
  let A = 0, In = 0; const a = poly[0], e1 = new Vector3(), e2 = new Vector3(), p = new Vector3();
  for (let k = 1; k + 1 < poly.length; k++) {
    e1.subVectors(poly[k], a); e2.subVectors(poly[k + 1], a); const ar = p.crossVectors(e1, e2).length() / 2; if (ar < 1e-9) continue;
    let n = 0; for (const [u, v] of FACE_SMP) { p.copy(a).addScaledVector(e1, u).addScaledVector(e2, v); if (p.distanceTo(c) <= rho) n++; }
    A += ar; In += ar * n / FACE_SMP.length;
  }
  return A > 0 ? In / A : 0;
}
function simulateShot(P) {
  const rng = new RNG(P.seed), sh = P.shell, rg = shellAtRange(sh, P.range), bluntName = sh.id === 'iron' ? '铁坨' : sh.short;
  updateSolidsWorld(); updateModulesWorld();
  const L = { ev: [], keys: [], fr: [], fx: [], dec: [], dmg: [], cross: [], marks: [], ign: [], fires: [], era: [], blast: [], barrel: false };
  const blast = (tau, pos, W, ext) => { if (W > 0.02) L.blast.push({ tau, pos: pos.clone(), W, ext }); };          // explosions (kg TNT) for the destruction of the fittings, 75_breakage.js
  const MS = {}; const crewIds = [];
  for (const m of TANK.modules) {
    const s0 = vsSeedFor(m);                       // cumulative damage (62_cumulative.js): the state earlier shots left, or intact
    MS[m.id] = { hp: s0 ? s0.hp : m.maxHp, hp0: m.maxHp, rounds: m.rounds, wounded: !!(s0 && s0.wounded), dead: !!(s0 && s0.dead), destroyed: !!(s0 && s0.destroyed), fire: !!(s0 && s0.fire), det: !!(s0 && s0.det), hit: false, damaged: !!(s0 && s0.damaged) };
    if (m.type === 'crew') crewIds.push(m.id);
  }
  const S0 = {}; for (const id in MS) S0[id] = Object.assign({}, MS[id]);          // ... kept: the verdict tells what THIS shot did
  const wasDestroyed = vsWasDestroyed();
  let fragMarks = 0;                                                               // near miss: fragment pockmarks left on the armour (a few of the heaviest)
  const ev = (tau, kind, text, extra) => { const e = Object.assign({ tau, kind, text, cls: 'info' }, extra); L.ev.push(e); return e; };
  const mark = (tau, id, patch) => L.marks.push({ tau, id, patch });
  const fx = (tau, kind, o) => L.fx.push(Object.assign({ tau, kind }, o));
  let curPart = 'hull', curPlate = null, curInc = 0;
  // surface marks for the replay / battle-damage layer: besides where and how big, record WHICH plate (type, thickness, group) and the incidence angle of the hit
  const decal = (tau, kind, pos, normal, size, extra) => L.dec.push(Object.assign({ tau, kind, pos: pos.clone(), normal: normal.clone(), size, part: curPart, inc: curInc,
    plate: curPlate ? { id: curPlate.id, type: curPlate.type, t: curPlate.tNom, kind: curPlate.kind, group: curPlate.group, skirt: !!curPlate.skirt } : null }, extra)) - 1;     // returns the index of the new decal
  // real damage of a plate (74_damage_geo.js): where the round entered / left the solid, along which line, how hard it hit
  const dmgRec = (o) => L.dmg.push(Object.assign({ S: curPlate, part: curPart, inc: curInc }, o));

  /* ------------------------------ module damage ------------------------------- */
  function hurtCrew(m, dmg, tau, pos) {
    const s = MS[m.id]; if (s.dead) return; s.hit = true;
    s.hp = Math.max(0, s.hp - dmg);
    if (s.hp <= 0) { s.dead = true; mark(tau, m.id, { dead: true, hp01: 0 }); ev(tau, 'crewKO', m.cn + ' 阵亡', { cls: 'kill', mod: m.id, pos: pos.clone() }); fx(tau, 'bloodFlash', { pos: m.center.clone() }); }
    else if (s.hp < 62 && !s.wounded) { s.wounded = true; mark(tau, m.id, { wounded: true, hp01: s.hp / s.hp0 }); ev(tau, 'crewWound', m.cn + ' 重伤', { cls: 'warn', mod: m.id, pos: pos.clone() }); }
    else mark(tau, m.id, { hp01: s.hp / s.hp0 });
  }
  function hurtMachine(m, dmg, tau, pos, label) {
    const s = MS[m.id]; if (s.destroyed) return; s.hit = true;
    s.hp = Math.max(0, s.hp - dmg);
    if (s.hp <= 0) { s.destroyed = true; s.damaged = true; mark(tau, m.id, { dead: true, hp01: 0, heat: 0.25 }); ev(tau, 'modDead', m.cn + ' 损毁', { cls: 'kill', mod: m.id, pos: pos.clone() }); }
    else if (s.hp < s.hp0 * 0.6 && !s.damaged) { s.damaged = true; mark(tau, m.id, { wounded: true, hp01: s.hp / s.hp0 }); ev(tau, 'modDmg', m.cn + ' 受损', { cls: 'warn', mod: m.id, pos: pos.clone() }); }
    else mark(tau, m.id, { hp01: s.hp / s.hp0 });
  }
  function ignite(m, tau, pos, kind) {
    const s = MS[m.id]; if (s.fire) return; s.fire = true; s.hit = true;
    mark(tau, m.id, { fire: true, heat: 0.7 });
    ev(tau, 'fire', m.cn + (m.type === 'ammo' ? ' 起火' : m.type === 'fuel' ? ' 起火' : ' 起火'), { cls: 'fire', mod: m.id, pos: m.center.clone() });
    L.fires.push({ tau, mod: m, pos: m.center.clone() });
    if (m.type === 'ammo') L.ign.push({ tau, mod: m, kind });
  }
  function ammoHit(m, tau, pos, kind, E) {
    const s = MS[m.id]; if (s.det || s.rounds <= 0) return; s.hit = true;
    const p = kind === 'direct' ? 0.82 : kind === 'jet' ? 0.8 : kind === 'blast' ? 0.38 : sh.du ? clamp(E / 1500, 0.1, 0.6) : clamp(E / 3000, 0.03, 0.4);      // (DU splinters burn in the air: ~3000 C)
    if (rng.next() < p) ignite(m, tau, pos, kind);
    else mark(tau, m.id, { heat: 0.12 });
  }
  function fuelHit(m, tau, pos, kind, E) {
    const p = kind === 'direct' ? 0.82 : kind === 'jet' ? 0.8 : kind === 'blast' ? 0.3 : sh.du ? clamp(E / 2500, 0.1, 0.5) : clamp(E / 5000, 0.03, 0.25);         // diesel: a splinter punctures the tank far more often than it lights it
    MS[m.id].hit = true;
    if (rng.next() < p) ignite(m, tau, pos, kind);
    else mark(tau, m.id, { wounded: true, hp01: 0.6 });
  }
  function moduleFragHit(m, E, tau, pos) {
    switch (m.type) {
      case 'crew': hurtCrew(m, clamp(E / 18, 0, 100), tau, pos); break;
      case 'ammo': ammoHit(m, tau, pos, 'frag', E); break;
      case 'fuel': fuelHit(m, tau, pos, 'frag', E); break;
      case 'engine': hurtMachine(m, E / 9, tau, pos); if (E > (sh.du ? 1200 : 2200) && rng.chance(sh.du ? 0.35 : 0.18)) ignite(m, tau, pos, 'frag'); break;
      case 'radiator': hurtMachine(m, E / 6, tau, pos); break;
      case 'trans': hurtMachine(m, E / 12, tau, pos); break;
      case 'breech': hurtMachine(m, E / 10, tau, pos); break;
    }
  }
  function moduleDirectHit(m, tau, pos, pathLen, jet) {
    const kind = jet ? 'jet' : 'direct';
    switch (m.type) {
      case 'crew': hurtCrew(m, pathLen > 0.03 ? 100 : 55, tau, pos); break;
      case 'ammo': ammoHit(m, tau, pos, kind, 9e3); break;
      case 'fuel': fuelHit(m, tau, pos, kind, 9e3); break;
      case 'engine': hurtMachine(m, jet ? 150 : 230 + pathLen * 150, tau, pos); if (rng.chance(0.4)) ignite(m, tau, pos, kind); break;
      case 'radiator': hurtMachine(m, 120, tau, pos); break;
      case 'trans': hurtMachine(m, jet ? 160 : 260, tau, pos); break;
      case 'breech': hurtMachine(m, jet ? 160 : 320, tau, pos); break;
    }
  }

  /* --------------------------------- fragments --------------------------------- */
  const fragCap = 420;
  function traceFrag(p0, d, v, m, tau0, kind, size) {
    if (L.fr.length >= fragCap) return null;
    let pos = p0.clone().addScaledVector(d, 0.004), E = 0.5 * m * v * v, dist = 0.004, end = 'air', endPos = null, modId = null, plate = null;
    for (let it = 0; it < 3; it++) {
      const hits = collectHits(pos, d, 60, false); const h = hits[0];
      if (!h) { dist += 14; endPos = pos.clone().addScaledVector(d, 14); break; }
      if (h.type === 'armor') {
        const S = h.solid, nIn = h.nIn || d.clone().negate(), cosT = clamp(Math.abs(d.dot(nIn)), 0.15, 1);
        const Tlos = (h.t1 - h.t0) * 1000 * S.q;
        if (kind === 'jet') {                                   // particles of a shaped-charge jet
          const crit = Tlos * Tlos * 0.25;
          if (E > crit && it < 2) { E = Math.max(0, E - crit * 0.75); v = Math.sqrt(2 * E / m); dist += h.t1 + 1e-3; pos.addScaledVector(d, h.t1 + 1e-3); if (v < 20) { end = 'plate'; endPos = pos.clone(); break; } continue; }
        } else {
          // steel splinter / spall / plug: armour thickness (mm) it can perforate, fitted to fragment-simulating-projectile ballistic limits (20 mm FSP 54 g: ~13 mm at 650 m/s, ~25 mm at 1100 m/s);
          // rough shell splinters do a bit worse.  A 3OF26 splinter (20 - 120 g, ~1 km/s) goes through skirts, fender boxes, sights and fuel drums, never through the main armour.
          const hp = 7.5e-4 * Math.cbrt(m * 1000) * Math.pow(v, 1.3) * (kind === 'frag' ? 0.85 : 1), Tm = Tlos * (S.kind === 'soft' || S.type === 'soft' ? 0.5 : 1);
          if (hp > Tm && it < 2) { v *= Math.pow(1 - Tm / hp, 0.75); E = 0.5 * m * v * v; dist += h.t1 + 1e-3; pos.addScaledVector(d, h.t1 + 1e-3); if (v < 20) { end = 'plate'; endPos = pos.clone(); break; } continue; }
        }
        dist += h.t0; endPos = pos.clone().addScaledVector(d, h.t0); end = 'plate'; plate = S;
        if (fragMarks > 0 && kind === 'frag' && E > 900 && !S.era) {               // near miss: the heavy splinters leave pockmarks on the plate they strike
          fragMarks--; const sv = [curPart, curPlate, curInc]; curPart = S.part; curPlate = S; curInc = Math.acos(clamp(Math.abs(d.dot(nIn)), 0, 1)) / DEG;
          decal(tau0 + dist / Math.max(v, 30), 'dent', endPos, nIn, clamp(0.08 + Math.sqrt(E) / 900, 0.1, 0.24)); [curPart, curPlate, curInc] = sv;
        }
        break;
      } else {
        dist += h.t0; endPos = pos.clone().addScaledVector(d, h.t0); end = 'module'; modId = h.mod.id;
        const tauHit = tau0 + dist / v;
        if (kind === 'jet') moduleDirectHit(h.mod, tauHit, endPos, 0.05, true); else moduleFragHit(h.mod, E, tauHit, endPos);
        break;
      }
    }
    if (!endPos) endPos = pos.clone().addScaledVector(d, 3);
    const rec = { p0: p0.clone(), dir: d.clone(), v, v0: v, tau0, dist, tau1: tau0 + dist / Math.max(v, 30), kind, size: size || 1, end, endPos, modId, E0: 0.5 * m * v * v, m };
    L.fr.push(rec);
    if (end === 'plate' || end === 'module') fx(rec.tau1, end === 'plate' ? 'fragSpark' : 'fragFlash', { pos: endPos.clone(), n: end === 'plate' ? 5 : 3 });
    return rec;
  }
  function emitSpall(pos, dir, n, coneDeg, vBase, tau, spreadR, massScale, kind) {
    for (let i = 0; i < n; i++) {
      const d = coneDir(dir, coneDeg * DEG, rng, 0.8);
      const [u, w] = perpBasis(dir); const a = rng.range(0, TAU), r = spreadR * Math.sqrt(rng.next());
      const p = pos.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r);
      const m = Math.exp(rng.range(Math.log(0.0008), Math.log(0.028))) * massScale;
      traceFrag(p, d, vBase * rng.range(0.3, 1.0), m, tau, kind || 'spall', 0.6 + 0.8 * Math.min(1, m / 0.02));
    }
  }
  /** the plates around a burst, each at its point nearest to it: rays in every direction (Fibonacci sphere), the first plate on each (skirts, wheels, track and
      reactive tiles hardly screen a blast from the plate behind them, nor do the housings of the roof equipment - cupola, sights, RWS: their solids have no
      mesh of their own, and a bomb going off on the cupola used to reach no roof plate at all).  keep(S) filters.  [{ S, h, d }] nearest first */
  function plateFan(pos, Rmax, n, keep) {
    const near = new Map();
    for (let i = 0; i < n; i++) {
      const y = 1 - 2 * (i + 0.5) / n, rr = Math.sqrt(1 - y * y), a = i * 2.39996323, d = new Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
      const h = collectHits(pos, d, Rmax, true).find(q => !q.solid.era && q.solid.kind !== 'soft' && !q.solid.noVisual && !q.solid.disabled); if (!h) continue;
      const S = h.solid; if (S.disabled || !S.mesh || !keep(S)) continue;
      const cur = near.get(S.id); if (!cur || h.t0 < cur.h.t0) near.set(S.id, { S, h, d });
    }
    return [...near.values()].sort((p, q) => p.h.t0 - q.h.t0);
  }
  /** distance from a point to the nearest main armour of the hull / turret (skirts, tiles and fittings left out): per convex plate the larger of its
      box distance and its farthest face plane - both lower bounds, close to exact beside the big flat plates (a ray fan missed the hull from 8 m away) */
  const nearestArmour = (pos) => {
    const loc = {}; let best = 1e9;
    for (const S of TANK.solids) {
      if (S.disabled || S.era || S.kind !== 'armor' || S.noVisual || S.tNom < 20 || (S.part !== 'hull' && S.part !== 'turret')) continue;
      const db = S.wbounds ? S.wbounds.distanceToPoint(pos) : 0; if (db >= best) continue;
      const p = loc[S.part] || (loc[S.part] = S.partObj.worldToLocal(pos.clone()));
      let m = -1e9; for (const pl of S.planes) { const d = pl.n.dot(p) - pl.d; if (d > m) m = d; }
      best = Math.min(best, Math.max(m, db, 0));
    }
    return best;
  };
  const gonePlate = (S) => L.dmg.some(x => x.S === S && x.kind === 'gone');
  const tornAt = (S, p, R) => L.dmg.some(x => x.S === S && x.kind === 'pen' && x.pIn.distanceTo(p) < Math.max(R, (x.rHole || 0) + 0.05));
  /** a burst on / close to the armour (outside or inside) tears open every plate it can breach, where the plate is nearest to it.  The hole is as large as the
      region in which the blast still breaches that plate (breachRadius: a FAB-1000 against the 80 mm side ~2.3 m across, a 125 mm HE shell in a 10 mm fender
      ~30 cm); a plate that lies inside that region as a whole is blown away ('gone' record: 74 hides it from then on and the next shots pass through it).
      What lies behind a hole is reached through it (the module loop of burstShell opens each line).  torn: ids of the plates done here. */
  function blastBreach(pos, W, tau, torn, inside) {
    const Tc = contactBreachT(W); if (Tc < 6) return;
    const rMax = 0.12 * Math.cbrt(W) * Math.pow(Tc / 6 - 1, 2 / 3) + 0.05;
    for (const { S, h, d } of plateFan(pos, rMax, 180, (S) => S.tNom >= 4 && S.blown === undefined && !S.id.startsWith('barrel'))) {       // (fittings with their own solids break in 75_breakage.js)
      const r = Math.max(h.t0, 0.01), Teq = S.tNom * (S.q || 1), rb = breachRadius(W, Teq, r); if (rb < 0.025) continue;
      const pIn = pos.clone().addScaledVector(d, h.t0), nIn = h.nIn ? h.nIn.clone() : d.clone().negate(), pOut = pos.clone().addScaledVector(d, h.t1), nOut = h.nOut ? h.nOut.clone() : d.clone();
      torn.add(S.id);
      // most of the plate inside the torn region: it is blown away as a whole (a long narrow fender can be torn off along its whole length although its far corners
      // lie outside the circle); otherwise a hole, never much wider than the plate itself (beyond it the circle would only cut its neighbours)
      const f = S.faces.find(q => q.plane === h.iIn); let far = 0, share = 0;
      if (f) { S.partObj.updateWorldMatrix(true, false); const wp = f.poly.map(v => v.clone().applyMatrix4(S.partObj.matrixWorld)); for (const v of wp) far = Math.max(far, v.distanceTo(pIn)); share = faceShareWithin(wp, pIn, rb); }
      const gone = !!f && share >= 0.6, rho = Math.min(rb, 2 * plateSpan(S, h.iIn), 1.6), tb = tau + 2e-4, sz = (x) => x >= 0.5 ? x.toFixed(1) + ' m' : Math.round(100 * x) + ' cm';
      const own = L.dmg.find(x => x.S === S && x.kind === 'pen' && x.pIn.distanceTo(pIn) < rho + 0.35);     // the round's own breach of the plate it struck: the same hole, torn wider
      const sv = [curPart, curPlate, curInc]; curPart = S.part; curPlate = S; curInc = Math.acos(clamp(Math.abs(d.dot(nIn)), 0, 1)) / DEG;
      if (gone) {
        dmgRec({ kind: 'gone', tau: tb, pIn: pIn.clone(), nIn, iIn: h.iIn, dirIn: d.clone(), size: far });
        ev(tb, 'breach', (inside ? '车内的爆炸把 ' : '冲击波把 ') + S.cn + ' (' + Math.round(S.tNom) + ' mm) 整块掀掉', { cls: 'pen', pos: pIn.clone(), plate: S.id, lab: '整块掀掉' });
        fx(tb, 'plateDebris', { pos: pIn.clone(), dir: d.clone(), size: Math.min(far, 2.2), n: Math.round(clamp(6 + far * 8, 6, 26)) });
      } else if (own) {
        own.rHole = Math.max(own.rHole || 0, rho); own.blast = true;
        ev(tb, 'breach', '爆炸把 ' + S.cn + ' 上的破口撕大到约 ' + sz(2 * rho), { cls: 'pen', pos: pIn.clone(), plate: S.id });
      } else {
        const iHole = decal(tb, 'hole', pIn, nIn, Math.max(0.3, 2.3 * rho)), iExit = decal(tb, 'exit', pOut, nOut, Math.max(0.42, 2.6 * rho));
        dmgRec({ kind: 'pen', tau: tb, pIn: pIn.clone(), nIn, iIn: h.iIn, dirIn: nIn.clone().negate(), pOut, nOut, iOut: h.iOut, path: h.t1 - h.t0, th: curInc, Tn: S.tNom, req: Teq, Pw: breachAt(W, r), jet: false, dHole: iHole, dExit: iExit, rHole: rho, blast: true });
        ev(tb, 'breach', (inside ? '车内的爆炸撕开 ' : '近距爆炸撕开 ') + S.cn + ' (' + Math.round(S.tNom) + ' mm)，破口约 ' + sz(2 * rho), { cls: 'pen', pos: pIn.clone(), plate: S.id, lab: '撕开 ' + sz(2 * rho) });
      }
      [curPart, curPlate, curInc] = sv;
      emitSpall(pOut.clone(), d.clone(), Math.round(clamp(10 + 30 * rho, 10, 60)), 45, 260, tb + 1e-4, 0.12 + 0.3 * Math.min(rho, 1), 1.4, 'spall');      // the torn steel flies on into what lies behind
    }
  }
  /** a big charge going off OUTSIDE the armour (on it, beside it, on the ground next to it) dishes the plates it loads hard enough (plateDish: the impulse on the
      plate against its thickness and free span) - the whole plate moves, so the inner face bulges into the compartment by as much; beyond ~2.2 plate
      thicknesses the welds crack; above ~45 % of what it could breach it also knocks a scab of steel off the inner face (Hopkinson spall).  One dent per plate,
      where it is nearest to the burst: 'dish' damage records (74_damage_geo.js builds both faces, 62_cumulative.js keeps the plate weaker there), events, spall. */
  function blastDeform(pos, W, tau) {
    if (W < 1.5) return;
    let nDish = 0;
    for (const { S, h, d } of plateFan(pos, 1.2 * Math.cbrt(W) + 1.0, 140, (S) => S.tNom >= 8)) {
      if (nDish >= 6) break;
      if (gonePlate(S)) continue;
      const r = Math.max(h.t0, 0.05), T = S.tNom, sBr = breachAt(W, r) / (T * S.q), ds = plateDish(W, r, S, h.iIn), D = ds.D, R = ds.R;
      if (D < 0.004) continue;
      const nIn = h.nIn ? h.nIn.clone() : d.clone().negate(), pIn = pos.clone().addScaledVector(d, h.t0);
      if (tornAt(S, pIn, R)) continue;                                // torn open here already
      const st = L.dmg.find(x => x.S === S && x.kind === 'stop' && x.pIn.distanceTo(pIn) < R);
      const sv = [curPart, curPlate, curInc]; curPart = S.part; curPlate = S; curInc = 0;
      if (st) st.dish = { R, D, sev: ds.phi };                        // the plate the round stopped on: its crater becomes the middle of the dent
      else dmgRec({ kind: 'dish', tau, pIn, nIn, iIn: h.iIn, dirIn: nIn.clone().negate(), R, D, sev: ds.phi, tear: ds.tear });
      if (h.iOut !== undefined && h.iOut >= 0 && h.t1 - h.t0 < 0.45)  // the inner face goes with it (seen from inside, in X-ray)
        dmgRec({ kind: 'dish', back: true, tau, pIn: pos.clone().addScaledVector(d, h.t1), nIn: h.nOut ? h.nOut.clone() : d.clone(), iIn: h.iOut, dirIn: d.clone().negate(), R: R * 0.92, D: -D * 0.95, sev: ds.phi });
      [curPart, curPlate, curInc] = sv;
      const scab = sBr >= 0.45 && sBr < 1; nDish++;
      ev(tau + 1e-4, 'dish', S.cn + ' (' + Math.round(T) + ' mm) 被冲击波压凹约 ' + Math.round(D * 1000) + ' mm' + (ds.tear ? '，焊缝开裂' : '') + (scab ? '，内壁钢板崩落' : ''), { cls: 'warn', pos: pIn.clone(), plate: S.id, lab: '凹陷 ' + Math.round(D * 1000) + ' mm' });
      if (scab) emitSpall(pos.clone().addScaledVector(d, h.t1 + 0.004), d.clone(), Math.round(10 + 46 * (sBr - 0.45) / 0.55), 55, 140 + 260 * sBr, tau + 2e-4, 0.22, 1.3, 'spall');
    }
  }
  /** a big charge going off INSIDE the hull: the walls take the reflected shock AND the confined gas (the hull holds ~11 m3: x2.5 on the free-air impulse) -
      the plates it did not tear bulge OUTWARD (plateDishFromImpulse): the outer face rises, the inner face follows ('dish' records with negative / positive depth) */
  function blastBulge(pos, W, tau) {
    let nB = 0; const told = new Set();
    for (const { S, h, d } of plateFan(pos, 3.2, 140, (S) => S.tNom >= 8 && S.part === 'hull')) {        // (the turret goes as a whole)
      if (nB >= 8) break;
      if (h.iOut === undefined || h.iOut < 0 || gonePlate(S)) continue;
      const r = Math.max(h.t0, 0.3), k = Math.cbrt(W), a = Math.max(r, 0.12 * k), i0 = 620 * k * Math.pow(Math.max(a, 0.35) / k, -1.2), Rp = plateSpan(S, h.iOut);
      const ds = plateDishFromImpulse(2.5 * i0 * (Math.PI / 0.35) * a * a * (1 - Math.pow(1 + (Rp / a) * (Rp / a), -0.35)), 0.82 * a, S, h.iOut), D = ds.D, R = ds.R;
      if (D < 0.006) continue;
      const pOut = pos.clone().addScaledVector(d, h.t1), nOut = h.nOut ? h.nOut.clone() : d.clone();
      if (tornAt(S, pOut, R) || tornAt(S, pos.clone().addScaledVector(d, h.t0), R)) continue;
      const sv = [curPart, curPlate, curInc]; curPart = S.part; curPlate = S; curInc = 0;
      dmgRec({ kind: 'dish', tau, pIn: pOut, nIn: nOut, iIn: h.iOut, dirIn: nOut.clone().negate(), R, D: -D, sev: ds.phi, tear: ds.tear });
      if (h.t1 - h.t0 < 0.45) dmgRec({ kind: 'dish', back: true, tau, pIn: pos.clone().addScaledVector(d, h.t0), nIn: h.nIn ? h.nIn.clone() : d.clone().negate(), iIn: h.iIn, dirIn: d.clone(), R: R * 0.92, D: D * 0.95, sev: ds.phi });
      [curPart, curPlate, curInc] = sv;
      if (!told.has(S.cn)) { told.add(S.cn); ev(tau + 1e-4, 'dish', S.cn + ' (' + Math.round(S.tNom) + ' mm) 被车内的爆炸向外鼓起约 ' + Math.round(D * 1000) + ' mm' + (ds.tear ? '，焊缝开裂' : ''), { cls: 'warn', pos: pOut.clone(), plate: S.id, lab: '鼓起 ' + Math.round(D * 1000) + ' mm' }); }     // (one line per plate name: the roof is several slabs)
      nB++;
    }
  }
  function burstShell(pos, dir, tau, tag, ground) {               // ground: it went off on the floor / terrain (near miss) - splinters into the soil are lost
    if (sh.fill <= 0 && sh.type !== 'he') return;
    const fillKg = sh.fill; blast(tau, pos, fillKg, !L.cross.length);
    ev(tau, 'burst', tag || '弹体起爆', { cls: 'burst', pos: pos.clone(), lab: '起爆!' });
    if (fillKg < 50) {                                            // (a heavy bomb has its own look: 'megaBlast' below - scaled up, these would fill the screen with glare)
      fx(tau, 'fireball', { pos: pos.clone(), scale: 0.32 * Math.cbrt(fillKg / 0.145) + 0.1 });
      fx(tau, 'shock', { pos: pos.clone(), scale: 0.6 + 0.7 * Math.cbrt(fillKg) });
      fx(tau, 'flash', { pos: pos.clone(), scale: 0.5 + 0.9 * Math.cbrt(fillKg) });
      if (fillKg >= 5) fx(tau + 0.002, 'bigExplosion', { pos: pos.clone(), scale: 0.5 + 0.38 * Math.cbrt(fillKg) });      // rocket / bomb: a real column of fire, debris and smoke
    }
    // fragment cloud (Gurney-ish): mostly radial, plus forward component
    const M = sh.mass * 0.7, CM = fillKg / M, Vg = 2400 * Math.sqrt(CM / (1 + 0.5 * CM));
    const N = Math.round(clamp(46 + 70 * Math.sqrt(fillKg), 60, 170));
    for (let i = 0; i < N; i++) {
      let rad = randomUnit(rng); rad.addScaledVector(dir, -rad.dot(dir) * 0.6).normalize();
      const vel = dir.clone().multiplyScalar(st_v * 0.85).addScaledVector(rad, Vg * rng.range(0.55, 1.1));
      let sp = vel.length(); const d = vel.clone().normalize();
      const m = ((sh.fragMass !== undefined ? sh.fragMass : sh.mass * 0.4) / N) * rng.range(0.4, 2.2);      // (fragMass: the case that breaks up, when it is not ~40 % of the round)
      if (ground) { if (d.y < -0.12) continue; if (d.y < 0.03) { d.y = 0.03 + Math.abs(d.y) * 0.5; d.normalize(); sp *= 0.7; } }     // into the ground: lost; grazing: skips off it
      traceFrag(pos.clone().addScaledVector(d, 0.01), d, sp, m, tau, 'frag', 1.1);
    }
    // blast overpressure
    const Rl = 2.4 * Math.cbrt(fillKg) + 0.5, inside = burstInside(pos), torn = new Set();
    blastBreach(pos, fillKg, tau, torn, inside);                   // the plates it tears open where they are nearest (as large as it tears them)
    for (const m of TANK.modules) {
      if (m.gone) continue;                                        // a stern drum that was torn off is no longer there
      const dist = pos.distanceTo(m.center); if (dist > Rl) continue;
      // blocked by plates?  Outside the hull every armour plate on the way shields the module; inside, plates closer than 0.3 m to the module count as its own wall
      const dd = m.center.clone().sub(pos).normalize(); const hs = collectHits(pos, dd, dist, true);
      const shield = hs.filter(h => h.solid.tNom > (sh.attack === 'mine' ? 15 : 30) && !h.solid.era && h.solid.kind !== 'soft' && h.t0 < dist - (inside ? 0.3 : 0.02));      // (a mine: the 20 mm belly over it is a wall its blast must breach first)
      let k = Math.pow(1 - dist / Rl, 1.1), open = false;
      if (shield.length) {
        if (inside || fillKg < 5) continue;
        // a rocket or bomb bursting close outside tears open the plates that are thin for it at their stand-off: the blast and the plate fragments go through
        open = shield.every(h => breachAt(fillKg, h.t0) >= h.solid.tNom * h.solid.q);
        if (open) {
          k *= 0.75;
          for (const h of shield) if (!torn.has(h.solid.id)) {
            // once per plate: the event, a real hole (decals + damage record of 74_damage_geo.js) and the plate fragments thrown into the compartment
            const S = h.solid; torn.add(S.id);
            const pIn = pos.clone().addScaledVector(dd, h.t0), pOut = pos.clone().addScaledVector(dd, h.t1), nIn = h.nIn ? h.nIn.clone() : dd.clone().negate(), nOut = h.nOut ? h.nOut.clone() : dd.clone();
            const th = Math.acos(clamp(Math.abs(dd.dot(nIn)), 0, 1)) / DEG, tb = tau + 2e-4;
            ev(tb, 'breach', '近距爆炸撕开 ' + S.cn + ' (' + Math.round(S.tNom) + ' mm) — 冲击波和钢板碎片冲进车内', { cls: 'pen', pos: pIn.clone(), plate: S.id });
            const sv = [curPart, curPlate, curInc]; curPart = S.part; curPlate = S; curInc = th;
            const iHole = decal(tb, 'hole', pIn, nIn, 0.3 + sh.cal / 330), iExit = decal(tb, 'exit', pOut, nOut, 0.42 + sh.cal / 260);
            dmgRec({ kind: 'pen', tau: tb, pIn, nIn, iIn: h.iIn, dirIn: dd.clone(), pOut, nOut, iOut: h.iOut, path: h.t1 - h.t0, th, Tn: S.tNom, req: S.tNom * S.q, Pw: breachAt(fillKg, h.t0), jet: false, dHole: iHole, dExit: iExit });
            [curPart, curPlate, curInc] = sv;
            emitSpall(pOut, dd, 16, 45, 260, tb + 1e-4, 0.12, 1.4, 'spall');
          }
        } else {
          // ... otherwise it still hurts through walls that are thin for it (spall off the inner face, the shock through the hull)
          if (fillKg < 20) continue;
          const Tw = shield.reduce((s, h) => s + h.solid.tNom * h.solid.q, 0), Tb = contactBreachT(fillKg) * Math.max(0, 1 - dist / (0.5 * Rl));
          if (Tw >= Tb * 2.2) continue;
          k *= 0.55 * (1 - Tw / (Tb * 2.2));
        }
      }
      if (m.type === 'crew') hurtCrew(m, 130 * k, tau + 1e-6, pos);
      else if (m.type === 'ammo' && dist < Rl * 0.4 && (!shield.length || open)) ammoHit(m, tau + 1e-6, pos, 'blast', 0);           // (behind intact walls the blast does not light charges)
      else if (m.type === 'fuel' && dist < Rl * 0.6 && (!shield.length || open)) fuelHit(m, tau + 1e-6, pos, 'blast', 0);
      else if (m.type === 'engine' || m.type === 'trans' || m.type === 'breech' || m.type === 'radiator') hurtMachine(m, 90 * k, tau + 1e-6, pos);
    }
    if (!inside && fillKg >= 5) {
      // a rocket or a bomb close outside: the shock rings through the whole hull - concussion for the crew even behind armour that holds
      // (1) by the man's own scaled distance Z = r / W^1/3: up to 75 hp - a bad concussion - inside Z 0.45, nothing beyond Z 1.4; the longer pulse of a heavier
      //     charge does more at the same Z: x(1 + 0.6 log10(W/100)) above 100 kg;
      // (2) a heavy charge (from ~50 kg) close to the vehicle loads a whole hull side / the roof at once: the hull is slammed sideways or down within
      //     milliseconds and the walls flex in, so EVERY man inside takes the blow (whole-body acceleration, head and chest against the fittings) - by the
      //     scaled distance of the burst from the NEAREST ARMOUR, not from the man, and growing with the side-on impulse (~W^1/3 at the same Z).
      //     476 kg (FAB-1000): the crew is put out of action up to ~6 m (Z 0.77), badly hurt to ~8 m; 100 kg (FAB-250): ~66 hp up to ~3.5 m - badly hurt.
      const k = Math.cbrt(fillKg), kc = 75 * (1 + 0.6 * Math.max(0, Math.log10(fillKg / 100)));
      const kh = fillKg >= 30 ? 112 * Math.cbrt(fillKg / 476) * smoothstep(30, 90, fillKg) * (1 - smoothstep(0.65, 1.4, nearestArmour(pos) / k)) : 0;
      for (const m of TANK.modules) if (m.type === 'crew' && !m.gone) { const c = Math.max(kc * (1 - smoothstep(0.45, 1.4, pos.distanceTo(m.center) / k)), kh); if (c > 4) hurtCrew(m, c, tau + 2e-6, pos); }
    }
    if (!inside && fillKg >= 50) {
      // the fireball of a heavy charge blackens everything it washes over, not only the plate it went off on (each mark is drawn on its own plate)
      let nS = 0; const k = Math.cbrt(fillKg);
      for (const { S, h, d } of plateFan(pos, 0.5 * k, 140, (S) => S.part !== 'gun' && S.tNom >= 4)) {
        if (nS >= 9 || h.t0 < 0.15) continue;
        const f = 1 - h.t0 / (0.5 * k), pS = pos.clone().addScaledVector(d, h.t0), nS0 = h.nIn ? h.nIn.clone() : d.clone().negate();
        const sv = [curPart, curPlate, curInc]; curPart = S.part; curPlate = S; curInc = 0;
        decal(tau + 2e-6 + nS * 1e-7, 'scorch', pS, nS0, clamp(0.6 * k * f, 0.5, 3.2)); nS++;
        [curPart, curPlate, curInc] = sv;
      }
    }
    if (!inside && fillKg >= 1.5) blastDeform(pos, fillKg, tau);      // (plate mechanics decide: a 125 mm HE shell dents a 40 mm roof ~1 cm, does nothing to 80 mm)
    if (inside && fillKg >= 20) blastBulge(pos, fillKg, tau);
    if (fillKg >= 50) fx(tau + 0.001, 'megaBlast', { pos: pos.clone(), scale: Math.cbrt(fillKg), gy: vsGround(pos.x, pos.z), inside: !!inside });   // a heavy bomb: short flash, dirty cloud, earth column, ground shock, mushroom (70_replay.js)
  }

  /* ---------------------------------- the pig ---------------------------------- */
  // 300 kg of water-like tissue at 2 km/s (60_ballistics.js pigPunch): it splashes on what it cannot punch, punches a disc of its own diameter out of what it
  // can, and either way leaves its momentum in the vehicle.  pigS collects what phase 2 needs: where it struck, the impulse, the steam inside.
  const pigS = sh.type === 'pig' ? { era: new Set(), swept: new Set(), first: null, stop: null, enter: null, exit: null, steam: null, splash: [], barrel: false } : null;
  /** every reactive tile under its footprint is crushed (several GPa on the cassette) and fires - not only the one the centre line crosses.  Square on the footprint
      is its 0.56 m section; on a slope it runs out downstream to D / cos(theta) (the whole pig lands on the plate as it slides along it) */
  function pigFootprint(p, n, tau) {
    let nF = 0; const c = new Vector3(), q = new Vector3(), cosT = Math.max(Math.abs(dir.dot(n)), 0.25);
    let tdir = dir.clone().addScaledVector(n, -dir.dot(n)); tdir = tdir.lengthSq() > 1e-6 ? tdir.normalize() : perpBasis(n)[0];
    const a = Math.min(PIG.D * 0.6 / cosT, 1.4), b = PIG.D * 0.6, sh0 = a - PIG.D * 0.6;      // ellipse in the plate's plane, shifted downstream by what the slide adds
    for (const S of TANK.solids) {
      if (!S.era || S.disabled || pigS.era.has(S.id) || !S.wbounds || S.wbounds.distanceToPoint(p) > a + sh0 + 0.1) continue;
      S.wbounds.getCenter(c); q.subVectors(c, p); const off = q.dot(n); if (off < -0.35 || off > 0.4) continue;      // (a tile round an edge, behind the plate)
      const u = q.dot(tdir) - sh0, w = q.clone().addScaledVector(n, -off).addScaledVector(tdir, -q.dot(tdir)).length();
      if ((u / (a + 0.08)) * (u / (a + 0.08)) + (w / (b + 0.08)) * (w / (b + 0.08)) > 1) continue;
      pigS.era.add(S.id); L.era.push({ tau: tau + 1e-6 * nF, id: S.id }); fx(tau + 1e-6 * nF, 'eraBlast', { pos: c.clone(), normal: n.clone(), scale: 0.95 }); nF++;
    }
    if (nF) ev(tau + 2e-6, 'era', '猪的冲击面约 0.56 m 宽、压力达数 GPa — 压爆 ' + nF + ' 块反应装甲', { cls: 'warn', pos: p.clone(), lab: '压爆反应装甲 ×' + nF });
  }
  /** the pig on armour it cannot punch: it flows out sideways as a sheet at ~1.5-2 km/s (a blood-red mist, steam where it was shock-heated), splashes a wide
      shallow dish into the face (Cour-Palais: pigCrater), the region under it moves in by xMax (the plate bulges, and scabs off its inner face when the pig came
      close to punching it), and the sheet sweeps the fittings round the impact (75_breakage.js, as a 30 kg surface burst) */
  function pigStop(h, S, e, th, partial, tau) {
    const p = pos.clone(), n = h.nIn ? h.nIn.clone() : dir.clone().negate(), cosT = Math.max(Math.cos(th * DEG), 0.02), vn = st.v * cosT, vt = st.v * Math.sqrt(Math.max(0, 1 - cosT * cosT));
    let tdir = dir.clone().addScaledVector(n, -dir.dot(n)); tdir = tdir.lengthSq() > 1e-6 ? tdir.normalize() : perpBasis(n)[0];
    const T = e.Teq / 1000, pp = pigPunch(T, vn), dc = Math.min(pigCrater(vn), 0.42 * e.Tn / 1000), rc = PIG.D * 0.62, inner = h.t1 - h.t0;
    if (pigS.enter) {                                                 // what is left of it inside, against a wall it cannot punch: it ends there (its momentum is in the vehicle already)
      const iD = decal(tau, 'dent', p, n, 0.7);
      dmgRec({ kind: 'stop', tau, pIn: p.clone(), nIn: n.clone(), iIn: h.iIn, dirIn: dir.clone(), th, Tn: e.Tn, req: e.req, Pw: st.P, jet: false, partial: !!partial, dDent: iD, crater: { rc: rc * 0.8, depth: dc * 0.6 } });
      ev(tau, 'noPen', '钢塞和猪的残余撞在 ' + S.cn + ' 上停下 (需 ' + Math.round(e.req) + ' / 只剩 ' + Math.round(st.P) + ' mm)', { cls: 'info', pos: p.clone(), lab: '停下' });
      fx(tau, 'pigSpray', { pos: p.clone(), dir: n.clone(), scale: 0.6 });
      return;
    }
    const iDent = decal(tau, 'dent', p, n, 0.95);
    decal(tau + 1e-6, 'splat', p, n, clamp(2.5 + 1.1 * vt / Math.max(st.v, 1), 2.5, 3.6), { dirAlong: tdir.clone() });
    dmgRec({ kind: 'stop', tau, pIn: p.clone(), nIn: n.clone(), iIn: h.iIn, dirIn: dir.clone(), th, Tn: e.Tn, req: e.req, Pw: st.P, jet: false, partial: !!partial, dDent: iDent, crater: { rc, depth: dc } });
    const bulge = pp.xMax > 0.006 && S.kind !== 'soft' && !!S.mesh;
    if (bulge) {
      const R = clamp(0.5 * PIG.D + 0.6 * plateSpan(S, h.iIn), 0.4, 1.1), sev = clamp(4 * pp.xMax / Math.max(T, 0.02), 0, 2);
      L.dmg[L.dmg.length - 1].dish = { R, D: pp.xMax, sev };
      if (h.iOut !== undefined && h.iOut >= 0 && inner < 0.45) dmgRec({ kind: 'dish', back: true, tau, pIn: p.clone().addScaledVector(dir, inner), nIn: h.nOut ? h.nOut.clone() : dir.clone(), iIn: h.iOut, dirIn: dir.clone().negate(), R: R * 0.9, D: -pp.xMax * 0.95, sev });
    }
    const scab = st.P >= 0.62 * e.req && S.kind !== 'soft' && inner < 0.6;
    ev(tau, 'noPen', '猪撞在 ' + S.cn + ' 上溅成一片血雾 — 冲不穿 (法向速度 ' + Math.round(vn) + ' m/s，需 ' + Math.round(e.req) + ' mm / 只够 ' + Math.round(st.P) + ' mm)', { cls: 'bad', pos: p.clone(), lab: '溅开' });
    ev(tau + 1e-4, 'dish', S.cn + ' 被砸出直径约 ' + (2 * rc).toFixed(1) + ' m、深约 ' + Math.round(dc * 100) + ' cm 的浅坑' + (bulge ? '，受冲击的一块整体向内压进约 ' + Math.round(pp.xMax * 1000) + ' mm' : '') + (scab ? '，内壁钢板崩落' : ''), { cls: 'warn', pos: p.clone(), plate: S.id, lab: '浅坑 ' + Math.round(dc * 100) + ' cm' });
    if (scab) {
      const inP = p.clone().addScaledVector(dir, inner * 0.98), k = clamp((st.P / e.req - 0.62) / 0.38, 0, 1);
      emitSpall(inP, dir.clone(), Math.round(14 + 40 * k), 55, 160 + 260 * k, tau + 2e-5, 0.22, 1.3, 'spall');
      decal(tau + 2e-5, 'bulge', inP, h.nOut ? h.nOut.clone() : dir.clone(), 0.9, { inner: true });
    }
    fx(tau, 'pigSplash', { pos: p.clone(), normal: n.clone(), dir: dir.clone(), tang: tdir.clone(), slide: vt / Math.max(st.v, 1), scale: 1.0 });
    pigS.splash.push({ tau, pos: p.clone().addScaledVector(n, 0.18), W: 30 });
    pigS.stop = { pos: p.clone(), n: n.clone(), vn, vt, tdir: tdir.clone(), S, tau, dc, xMax: pp.xMax };
  }
  /** inside, the pig and its plug are 0.56 m wide: every module within ~0.3 m of the line up to the next wall is hit head-on, not only those the centre line crosses */
  function pigSweep(p, d, tau, v) {
    const wall = collectHits(p.clone().addScaledVector(d, 0.02), d, 6, true).find(q => !q.solid.era && q.solid.kind !== 'soft');
    const len = wall ? Math.min(wall.t0 + 0.02, 5) : 3.5, [u, w] = perpBasis(d), rays = [[0, 0]];
    for (let k = 0; k < 6; k++) rays.push([Math.cos(k * PI / 3) * 0.24, Math.sin(k * PI / 3) * 0.24]);
    for (const m of TANK.modules) {
      if (m.gone || pigS.swept.has(m.id) || (m.type === 'ammo' && m.rounds <= 0)) continue;
      let best = 1e9;
      for (const [a, b] of rays) { const o = p.clone().addScaledVector(u, a).addScaledVector(w, b); for (const vol of m.vols) { const r = vol.ray(o, d); if (r && r[1] > 1e-5 && r[0] < len && r[0] < best) best = Math.max(r[0], 0); } }
      if (best > len) continue;
      pigS.swept.add(m.id); moduleDirectHit(m, tau + best / Math.max(v, 50), p.clone().addScaledVector(d, best), 0.4, false);
    }
  }
  /** what got in carries most of the 600 MJ: within a millisecond it is shredded on everything inside and a good part of it flashes to superheated steam - the
      compartment (~11 m3) goes to 10+ bar: the crew dies, the walls bulge out, hatches blow open and the turret is lifted off its ring (phase 2).  Behind the
      engine-bay bulkhead the crew takes a hard blow only. */
  const PIG_BULK_Z = -1.3, PIG_BUSTLE_Z = -1.75;                       // engine-bay bulkhead (hull frame), bustle bulkhead (turret frame)
  /** inside the hull box (below the deck) or the turret (crew compartment, bustle)?  (burstInside's ray test counts the 20 mm engine deck and grilles as open) */
  const pigInside = (p) => {
    const lh = TANK.hull.worldToLocal(p.clone()); if (Math.abs(lh.x) < 1.72 && lh.y > 0.32 && lh.y < 1.37 && lh.z > -3.35 && lh.z < 3.1) return true;
    if (TANK.blown) return false; const lt = TANK.turret.worldToLocal(p.clone()); return Math.abs(lt.x) < 1.45 && lt.y > -0.25 && lt.y < 0.58 && lt.z > -2.85 && lt.z < 1.1;
  };
  function pigSteam(p, S, tau, Ein) {
    const engine = S.part === 'hull' && TANK.hull.worldToLocal(p.clone()).z < PIG_BULK_Z, bustle = S.part !== 'hull' && TANK.turret.worldToLocal(p.clone()).z < PIG_BUSTLE_Z, bay = engine || bustle;
    const W = clamp(0.05 * Ein / 4.6e6, 1.5, 12), where = engine ? '发动机舱' : bustle ? '炮塔尾舱' : '战斗室';      // W: TNT giving the same quasi-static pressure (~5 % of what came in ends up as pressure)
    pigS.steam = { tau, pos: p.clone(), W, E: Ein, bay, where };
    ev(tau + 1e-4, 'burst', '约 ' + Math.round(Ein / 1e6) + ' MJ 冲进' + where + ' — 猪和钢塞在 1 ms 内撞碎成雾，一部分化成过热蒸汽，' + (bay ? '舱内' : '车内') + '压力骤升到十几个大气压', { cls: 'burst', pos: p.clone(), lab: '车内蒸汽爆炸!' });
    for (const m of TANK.modules) {
      if (m.gone) continue;
      if (m.type === 'crew') hurtCrew(m, bay ? 34 : 150, tau + 2e-4, p);
      else if (engine && (m.type === 'engine' || m.type === 'radiator' || m.type === 'trans')) hurtMachine(m, m.type === 'trans' ? 120 : 180, tau + 2e-4, p);
      else if (!bay && m.type === 'breech') hurtMachine(m, 60, tau + 2e-4, p);
    }
    if (!bustle) blastBulge(p, engine ? 0.8 * W : W, tau + 3e-4);       // (the bustle's blow-off panels let it out)
    fx(tau + 2e-4, 'pigSteam', { pos: p.clone(), bay: engine, bustle, scale: clamp(Ein / 3e8, 0.45, 1.5) });
  }

  /* ------------------------------ HESH, the Molotov ------------------------------ */
  /** a squash head on the plate it meets: the thin shell flattens into a pat of plastic explosive and goes off.  On homogeneous steel within its scab limit
      (requiredPen: ~1.25 calibres, less on a slope) the shock reflects off the inner face as tension and tears a scab off it (Hopkinson): a disc of steel and a
      spray of spall fly into the compartment, the plate itself is not holed.  On composite armour (the layers scatter the wave), on a skirt, a wheel or the
      track (it goes off on them) and on too thick a plate only the outside burst is left. */
  function heshHit(h, S, e, th, tau, outer) {
    const p = pos.clone(), n = h.nIn ? h.nIn.clone() : dir.clone().negate(), inner = h.t1 - h.t0;
    const steel = S.type !== 'composite' && !S.era && !outer && S.kind !== 'soft';
    const scab = steel && e.req <= st.P && inner < 0.4 && h.iOut !== undefined && h.iOut >= 0;
    const iD = decal(tau, 'dent', p, n, 0.75);
    dmgRec({ kind: 'stop', tau, pIn: p.clone(), nIn: n.clone(), iIn: h.iIn, dirIn: dir.clone(), th, Tn: e.Tn, req: e.req, Pw: st.P, jet: false, partial: scab, dDent: iD, crater: { rc: 0.13, depth: 0.007 } });
    st_v = 40; burstShell(p.clone().addScaledVector(n, 0.04), dir, tau + 2e-5, '碎甲弹在 ' + S.cn + ' 上压扁起爆');
    if (scab) {
      const pOut = p.clone().addScaledVector(dir, inner), nOut = h.nOut ? h.nOut.clone() : dir.clone(), Tm = e.Tn / 1000;
      const rS = clamp(0.9 * sh.cal / 1000 + 0.3 * Tm, 0.08, 0.15), tS = clamp(0.2 * Tm, 0.008, 0.03), mS = 7850 * PI * rS * rS * tS, tb = tau + 3e-5;      // scab ~ the pat (2 calibres across), a fifth of the plate thick
      dmgRec({ kind: 'stop', tau: tb, pIn: pOut.clone(), nIn: nOut.clone(), iIn: h.iOut, dirIn: nOut.clone().negate(), th: 0, Tn: e.Tn, req: e.req, Pw: st.P, jet: false, scab: true, crater: { rc: rS, depth: tS } });     // the scab's crater in the inner face
      traceFrag(pOut.clone().addScaledVector(dir, 0.02), dir.clone(), 170, mS, tb, 'plug', 3.5);
      emitSpall(pOut, dir.clone(), 46, 60, 260, tb, rS * 0.8, 2.6, 'spall');
      decal(tb, 'bulge', pOut, nOut, rS * 2.4, { inner: true });
      ev(tb, 'scab', '碎甲! ' + S.cn + ' 内壁崩下一块约 ' + mS.toFixed(1) + ' kg、直径约 ' + Math.round(rS * 200) + ' cm 的钢片，以约 170 m/s 飞进车内', { cls: 'pen', pos: pOut.clone(), lab: '内壁崩落!' });
      out.outcome = 'partial'; out.scab = { cn: S.cn, m: mS };
    } else {
      ev(tau + 3e-5, 'noPen', S.type === 'composite' ? S.cn + ' 是复合装甲，各层阻抗不同，应力波被打散 — 内壁没有崩落' : outer ? '在 ' + S.cn + ' 上提前起爆 — 主装甲只受到冲击' : S.cn + ' 太厚 (' + Math.round(e.Teq) + ' mm，碎甲上限约 ' + Math.round(st.P) + ' mm) — 内壁没有崩落', { cls: 'bad', pos: p.clone(), lab: '无碎甲' });
      out.outcome = 'noPen'; if (outer) out.stopBy = S.cn;
    }
  }
  /** a Molotov: the bottle breaks on whatever it meets first and ~0.7 L of petrol burns there for ~40 s - it gets through nothing.  On the engine deck the burning
      petrol runs through the grilles into the engine bay (the old way to kill a tank, much less sure with a modern one) */
  function molotov(S, n, tau) {
    const p = pos.clone();
    ev(tau, 'impact', '燃烧瓶砸在 ' + S.cn + ' 上碎开', { cls: 'info', pos: p.clone(), plate: S.id, lab: '燃烧瓶' });
    ev(tau + 1e-4, 'fire', '约 0.7 L 汽油泼开燃烧 — 车外起火', { cls: 'fire', pos: p.clone(), lab: '起火' });
    fx(tau, 'glassShatter', { pos: p.clone(), normal: n.clone() }); fx(tau + 1e-4, 'fireWhoosh', { pos: p.clone(), normal: n.clone(), scale: 1 });
    decal(tau + 2e-4, 'scorch', p, n, 1.5);
    L.extFire = { tau: tau + 2e-4, pos: p.clone().addScaledVector(n, 0.04), n: n.clone(), part: S.part };
    out.outcome = 'noPen';
    const lh = TANK.hull.worldToLocal(p.clone()), deck = S.part === 'hull' && lh.z < -1.3 && lh.y > 1.2 && Math.abs(lh.x) < 1.6;
    if (deck) {
      ev(tau + 0.02, 'info', '燃烧的汽油顺着散热格栅流进发动机舱', { cls: 'warn', pos: p.clone() });
      if (rng.chance(0.3)) ignite(TANK.moduleById.engine, tau + 0.5, p, 'frag'); else hurtMachine(TANK.moduleById.radiator, 30, tau + 0.4, p);
    }
  }

  /* --------------------------------- main body --------------------------------- */
  let st_v = rg.v;
  const st = { v: rg.v, P: rg.pen, alive: true, fuzeAt: null };
  let pos = P.o.clone(), dir = P.d.clone();
  const mine = sh.attack === 'mine', first = mine ? null : collectHits(pos, dir, 400, true)[0];
  const out = { outcome: 'miss', plates: 0 };
  const near = mine ? (() => { const G = new Vector3(P.o.x, vsGround(P.o.x, P.o.z), P.o.z); return { p: G, dist: vsHullDist(G), t: 0 }; })() : first ? null : vsNearMiss(P.o, P.d);      // (a mine goes off on the ground under the aimed point: shotRay)
  if (near) {
    /* ------------------- NEAR MISS: it comes down on the ground beside the vehicle ------------------- */
    // an explosive round bursts there: splinters skim over the ground into the running gear, the fittings and the thin plates, the blast reaches the
    // fittings, the tracks and - a big charge close by - the crew through the thin roof and belly.  A kinetic round just ploughs into the soil.
    const G = near.p, up = new Vector3(0, 1, 0), boom = sh.fill > 0;
    out.outcome = 'near'; out.near = { p: G.clone(), dist: near.dist, t: near.t };
    curPart = 'ground'; curPlate = null; curInc = 0;
    L.keys.push({ tau: 0, pos: G.clone(), dir: dir.clone(), alive: false, burst: boom, ground: true, kind: sh.type === 'heat' ? 'warhead' : 'shell' });
    if (mine) ev(0, 'impact', '地雷在车下被压发', { cls: 'burst', pos: G.clone(), lab: '地雷!' });
    else ev(0, 'impact', (boom ? '近失弹落地爆炸' : pigS ? '猪砸进地面' : sh.type === 'fire' ? '燃烧瓶落地' : '近失弹落地') + ' · 距车体 ' + near.dist.toFixed(1) + ' m', { cls: boom || pigS ? 'burst' : 'info', pos: G.clone(), lab: '近失 ' + near.dist.toFixed(1) + ' m' });
    fx(0, 'dust', { pos: G.clone(), n: boom ? 46 : pigS ? 50 : 20, size: boom ? 0.9 + 0.35 * Math.cbrt(sh.fill) : pigS ? 1.7 : 0.55 });
    if (pigS) {
      // 600 MJ into the ground digs a crater and throws a curtain of soil and pig at the vehicle: played as a 40 kg burst at the surface (the crater, the soil
      // heaved under the vehicle and its throw in phase 2, the fittings in 75_breakage.js) - no splinters, no fireball
      let tdir = dir.clone().addScaledVector(up, -dir.dot(up)); tdir = tdir.lengthSq() > 1e-6 ? tdir.normalize() : new Vector3(1, 0, 0);
      blast(0, G.clone().addScaledVector(up, 0.05), 40, true); L.blast[L.blast.length - 1].pig = true;      // (the crater and the heave only: the fittings get the spray below)
      pigS.splash.push({ tau: 0, pos: G.clone().addScaledVector(up, 0.3), W: 12 });
      fx(0, 'pigSplash', { pos: G.clone(), normal: up.clone(), dir: dir.clone(), tang: tdir, slide: Math.sqrt(Math.max(0, 1 - dir.y * dir.y)), scale: 1.15, ground: true });
      ev(1e-4, 'burst', '600 MJ 砸进地面 — 砸出一个坑，泥土和碎肉泼向车辆', { cls: 'burst', pos: G.clone(), lab: '砸进地面' });
    } else if (boom) { st_v = 60; fragMarks = 12; burstShell(G.clone().addScaledVector(up, mine ? 0.06 : 0.15), dir, 0, mine ? '地雷在车下爆炸 · ' + sh.fill + ' kg TNT' : '近失弹落地爆炸 · 距车体 ' + near.dist.toFixed(1) + ' m', true); fragMarks = 0; out.burst = true; }
    else if (sh.type === 'fire') {             // a Molotov on the ground: it burns there
      fx(0, 'glassShatter', { pos: G.clone(), normal: up.clone() }); fx(1e-4, 'fireWhoosh', { pos: G.clone(), normal: up.clone(), scale: 1 });
      L.extFire = { tau: 2e-4, pos: G.clone().addScaledVector(up, 0.03), n: up.clone(), part: 'ground' }; ev(1e-4, 'fire', '燃烧瓶在地上碎开燃烧', { cls: 'fire', pos: G.clone(), lab: '起火' });
    }
    else { fx(0, 'sparks', { pos: G.clone(), dir: up, n: 26, speed: 4, spread: 0.9 }); fx(0, 'shock', { pos: G.clone(), normal: up, scale: 0.4 }); }
    out.endTau = 0;
  } else if (!first) {
    L.keys.push({ tau: 0, pos: pos.clone().addScaledVector(dir, 60), dir: dir.clone(), alive: true });
  } else {
    const d0 = first.t0; pos.addScaledVector(dir, d0);
    let tau = 0, plateCount = 0, mainCount = 0, guard = 0, contact = 0;           // mainCount: armour plates that are not 'soft' outer parts (side skirts, running gear) - the first one decides the outcome
    const bodyKind = sh.type === 'heat' ? 'warhead' : sh.type === 'apfsds' ? 'rod' : sh.type === 'apds' ? 'core' : 'shell';
    const key = (extra) => L.keys.push(Object.assign({ tau, pos: pos.clone(), dir: dir.clone(), alive: true, kind: bodyKind, P: st.P }, extra));
    key({});
    let jet = false;                                   // HEAT: after detonation the body is a jet
    const startImpact = pos.clone();

    while (st.alive && guard++ < 18) {
      const hits = collectHits(pos, dir, 100, false);
      const h = hits[0];
      const speed = jet ? 8200 : Math.max(st.v, 25);
      if (!h) { const far = pos.clone().addScaledVector(dir, 25); tau += 25 / speed; pos.copy(far); key({ fly: true }); out.exit = true; break; }
      // fuze countdown
      const tReach = tau + h.t0 / speed;
      if (st.fuzeAt !== null && st.fuzeAt <= tReach) {
        const sBurst = Math.max(0, (st.fuzeAt - tau) * speed);
        pos.addScaledVector(dir, sBurst); tau = st.fuzeAt; st_v = st.v; key({ alive: false, burst: true });
        burstShell(pos, dir, tau, '引信起爆 · 弹体在车内爆炸'); st.alive = false; out.burst = true; break;
      }
      pos.addScaledVector(dir, h.t0); tau = tReach; key({});

      if (h.type === 'armor') {
        const S = h.solid, nIn = h.nIn ? h.nIn.clone() : dir.clone().negate();
        curPart = S.part; curPlate = S;
        if (sh.type === 'fire') {                          // a Molotov breaks on the first thing it meets
          if (plateCount === 0) out.firstHit = { plate: S, th: 0, Tn: 0, los: 0, req: 0, P: 0, pr: 0, roll: 0, point: pos.clone(), normal: nIn.clone(), outcome: 'noPen' };
          molotov(S, nIn, tau); st.alive = false; key({ alive: false, shatter: true }); break;
        }
        if (S.era && pigS) {                               // the pig: every tile under its footprint fires at once (pigFootprint), it ploughs on through them
          if (contact++ === 0) { ev(tau, 'impact', '命中 Relikt 反应装甲', { cls: 'info', pos: pos.clone(), plate: S.id, lab: '反应装甲' }); pigFootprint(pos, nIn, tau); pigS.first = pigS.first || { pos: pos.clone(), n: nIn.clone(), S, tau }; }
          if (!pigS.era.has(S.id)) { pigS.era.add(S.id); L.era.push({ tau, id: S.id }); fx(tau, 'eraBlast', { pos: pos.clone(), normal: nIn.clone(), scale: 0.95 }); }
          st.P *= eraEffect(sh).mult;
          const pathE = h.t1 - h.t0; pos.addScaledVector(dir, pathE + 0.001); tau += pathE / Math.max(st.v, 100); key({});
          continue;
        }
        if (S.era) {                                       // reactive-armour brick: fires, weakens the threat, is consumed
          const ef = eraEffect(sh), fired = rng.next() < ef.trig, pathE = h.t1 - h.t0;
          if (contact++ === 0) {
            ev(tau, 'impact', '命中 Relikt 反应装甲', { cls: 'info', pos: pos.clone(), plate: S.id, lab: '反应装甲' });
            fx(tau, 'impactFlash', { pos: pos.clone(), normal: nIn.clone(), scale: 0.45 * Math.sqrt(sh.cal / 90) + 0.2 });
          }
          if (fired) {
            st.P *= ef.mult; L.era.push({ tau, id: S.id });
            ev(tau, 'era', ef.note, { cls: 'warn', pos: pos.clone(), lab: '反应装甲起爆!' });
            fx(tau, 'eraBlast', { pos: pos.clone(), normal: nIn.clone(), scale: 1.0 });
            if (sh.fuze > 0 && st.fuzeAt === null) st.fuzeAt = tau + sh.fuze;
            if (sh.type === 'he' && !sh.breach) {                 // (a big charge - rocket, bomb - drives on through the brick and goes off against the armour behind it: contact breach below)
              st.alive = false; key({ alive: false, burst: true }); st_v = 40; out.burst = true; if (out.outcome === 'miss') out.outcome = 'noPen';
              decal(tau, 'scorch', pos, nIn, 0.9);
              burstShell(pos.clone().addScaledVector(nIn, 0.12), dir, tau, 'HE 引爆反应装甲 — 装甲表面爆炸'); break;
            }
            if (sh.type === 'heat' && !jet) { jet = true; blast(tau, pos.clone().addScaledVector(nIn, 0.08), sh.fill * 0.75, true); ev(tau, 'jet', '聚能射流形成 (已被反应装甲削弱)', { cls: 'burst', pos: pos.clone() }); fx(tau, 'flash', { pos: pos.clone(), scale: 0.9 }); }
          } else ev(tau, 'era', '反应装甲未起爆 (哑火)', { cls: 'info', pos: pos.clone() });
          if (sh.type === 'hesh') {                        // the squash head goes off on the cassette: its pat never touches the armour behind
            st.alive = false; key({ alive: false, burst: true }); st_v = 40; out.burst = true; if (out.outcome === 'miss') out.outcome = 'noPen';
            decal(tau, 'scorch', pos, nIn, 0.9); burstShell(pos.clone().addScaledVector(nIn, 0.08), dir, tau, '碎甲弹在反应装甲上压扁起爆 — 主装甲只受到冲击'); break;
          }
          pos.addScaledVector(dir, pathE + 0.001); tau += pathE / Math.max(jet ? 8200 : st.v, 100); key({});
          continue;
        }
        if (jet && plateCount > 0 && h.t0 > 0.4) st.P *= Math.exp(-(h.t0 - 0.4) / 1.8);          // jet stretches / disperses over long air gaps
        const e = evalPlateHit(sh, rg, h, dir, st.P, pos);              // pos: the entry point - earlier holes / craters there weaken the plate (62_cumulative.js)
        const th = e.th, cosT = Math.cos(th * DEG), req = e.req, pr = jet ? 0 : e.pr;
        if (e.scar) ev(tau, 'scar', (e.scar.hole ? '正好穿过 ' + S.cn + ' 上的旧弹孔' : '命中 ' + S.cn + ' 的' + VS_SCAR_CN[e.scar.kind] + '区') + ' — 装甲只剩 ' + Math.round(e.scar.f * 100) + '%', { cls: 'warn', pos: pos.clone(), lab: e.scar.hole ? '旧弹孔!' : '已削弱 ' + Math.round(e.scar.f * 100) + '%' });
        curInc = th;
        const roll = rng.next();
        let outcome;
        if (sh.type !== 'he' && roll < pr) outcome = 'ricochet';
        else if (st.P >= req) outcome = 'pen';
        else if (st.P >= req * 0.86 && sh.type !== 'he') outcome = 'partial';
        else outcome = 'stop';
        if (plateCount === 0) {
          out.firstHit = { plate: S, th, Tn: e.Tn, los: e.los, req, P: st.P, pr, roll, point: pos.clone(), normal: nIn.clone(), outcome };
          ev(tau, 'impact', '命中 ' + S.cn + ' · ' + Math.round(e.Tn) + ' mm · 入射角 ' + Math.round(th) + '° · 需' + (pigS ? '冲穿 ' : '穿深 ') + Math.round(req) + ' mm', { cls: 'info', pos: pos.clone(), plate: S.id, lab: Math.round(e.Tn) + ' mm · ' + Math.round(th) + '°' });
          if (pigS) { if (contact++ === 0) pigFootprint(pos, nIn, tau); pigS.first = pigS.first || { pos: pos.clone(), n: nIn.clone(), S, tau }; }      // (no hot steel flash: the pig's own look is its splash)
          else fx(tau, 'impactFlash', { pos: pos.clone(), normal: nIn.clone(), scale: 0.5 * Math.sqrt(sh.cal / 88) + 0.2 });
        }
        plateCount++;
        const outerPart = S.kind === 'soft' || S.id.startsWith('barrel'); if (!outerPart) mainCount++;        // (through the gun barrel is not into the vehicle)
        const decides = outerPart ? mainCount === 0 : mainCount === 1;       // a skirt or a road wheel only decides when the round ends there (it stops / bounces off before any armour)
        if (S.id.startsWith('barrel') || S.id.startsWith('mantlet')) { if (S.id.startsWith('barrel') && !L.barrel) { L.barrel = true; ev(tau, 'barrel', pigS ? '炮管被 300 kg 的猪拦腰砸中 — 当场折弯，炮架被扯坏' : '炮管 被击中', { cls: 'warn', pos: pos.clone() }); if (pigS) { pigS.barrel = true; if (TANK.moduleById.breech) hurtMachine(TANK.moduleById.breech, 260, tau + 1e-5, pos); } } }

        if (sh.type === 'hesh' && outcome !== 'ricochet') { heshHit(h, S, e, th, tau, outerPart); st.alive = false; key({ alive: false, burst: true }); out.burst = true; break; }
        if (outcome === 'ricochet') {
          if (decides) out.outcome = 'ricochet';
          const Dt = dir.clone().addScaledVector(nIn, -dir.dot(nIn));            // tangential part
          const e0 = rng.range(0.08, 0.28);
          let nd = Dt.normalize().multiplyScalar(1).addScaledVector(nIn, Math.abs(dir.dot(nIn)) * e0 * 2.5).normalize();
          nd = coneDir(nd, 0.035, rng, 1);
          const ratio = rng.range(0.55, 0.8);
          st.v *= ratio; st.P *= Math.pow(ratio, 1.43);
          ev(tau, 'ricochet', '跳弹! 入射角 ' + Math.round(th) + '° (跳弹概率 ' + Math.round(pr * 100) + '%)', { cls: 'warn', pos: pos.clone(), lab: '跳弹!' });
          fx(tau, 'sparks', { pos: pos.clone(), dir: nd.clone(), n: 90, speed: 7, spread: 0.55 });
          fx(tau, 'dust', { pos: pos.clone(), n: 10, size: 0.35 });
          fx(tau, 'shock', { pos: pos.clone(), normal: nIn.clone(), scale: 0.5 });
          const iGouge = decal(tau, 'gouge', pos, nIn, 0.38 + sh.cal / 400, { dirAlong: Dt.clone().normalize() });
          dmgRec({ kind: 'rico', tau, pIn: pos.clone(), nIn: nIn.clone(), iIn: h.iIn, dirIn: dir.clone(), dirT: Dt.clone().normalize(), th, dGouge: iGouge });
          if (sh.fuze > 0 && st.fuzeAt === null && rng.chance(0.35)) st.fuzeAt = tau + sh.fuze;
          if (sh.type === 'heat') { /* dud: warhead glances off */ }
          const dirIn = dir.clone();                     // heading before the bounce: the replay lets the body tumble about its centre, which trailed the nose along this axis
          dir = nd; pos.addScaledVector(dir, 0.004); key({ spin: true, ricochet: true, dirIn });
          continue;
        }

        if (outcome === 'stop' || outcome === 'partial') {
          if (decides) { out.outcome = outcome === 'partial' ? 'partial' : 'noPen'; if (outerPart) out.stopBy = S.cn; }
          if (pigS) { pigStop(h, S, e, th, outcome === 'partial', tau); st.alive = false; key({ alive: false, shatter: true }); break; }
          ev(tau, 'noPen', jet ? '射流在 ' + S.cn + ' 处耗尽 — 未能贯穿' : outcome === 'partial' ? (sh.type === 'blunt' ? bluntName + '把 ' + S.cn + ' 砸凹、内壁崩落 — 未砸穿' : '未击穿 — 装甲内壁崩落(部分贯穿)')
            : sh.type === 'blunt' ? bluntName + '砸在 ' + S.cn + ' 上碎成几大块 — 未砸穿' : '未击穿 — ' + (sh.breach ? '接触爆炸炸不穿 ' + Math.round(e.Teq) + ' mm 装甲' : sh.type === 'he' ? '表面爆炸' : sh.type === 'heat' ? '射流侵彻深度不足' : '弹体碎裂'), { cls: 'bad', pos: pos.clone(), lab: jet ? '射流耗尽' : sh.type === 'blunt' ? '砸碎' : '未击穿' });
          const iDent = decal(tau, 'dent', pos, nIn, 0.3 + sh.cal / 380);
          const iScorch = decal(tau + 1e-6, 'scorch', pos, nIn, 0.5 + sh.cal / 250);
          dmgRec({ kind: 'stop', tau, pIn: pos.clone(), nIn: nIn.clone(), iIn: h.iIn, dirIn: dir.clone(), th, Tn: e.Tn, req, Pw: st.P, jet, partial: outcome === 'partial', dDent: iDent, dScorch: iScorch });
          if (sh.type === 'blunt' && !S.era && S.kind !== 'soft' && S.mesh) {
            // the lump does not cut a crater, it dishes the whole plate: its momentum (x1.2, it rebounds a little) over its contact patch, against the plate's span
            const ds = plateDishFromImpulse(1.2 * sh.mass * st.v * Math.max(0.3, Math.cos(th * DEG)), sh.blunt.D / 2, S, h.iIn);
            if (ds.D > 0.004) { L.dmg[L.dmg.length - 1].dish = { R: Math.max(ds.R, sh.blunt.D * 0.8), D: ds.D, sev: ds.phi }; ev(tau + 1e-4, 'dish', S.cn + ' 被砸凹约 ' + Math.round(ds.D * 1000) + ' mm' + (ds.tear ? '，焊缝开裂' : ''), { cls: 'warn', pos: pos.clone(), plate: S.id, lab: '凹陷 ' + Math.round(ds.D * 1000) + ' mm' }); }
          }
          fx(tau, 'sparks', { pos: pos.clone(), dir: nIn.clone(), n: 80, speed: 6, spread: 0.9 });
          fx(tau, 'dust', { pos: pos.clone(), n: 16, size: 0.5 });
          fx(tau, 'shock', { pos: pos.clone(), normal: nIn.clone(), scale: 0.6 + sh.cal / 300 });
          st.alive = false; key({ alive: false, shatter: true });
          // body shatters into bouncing chunks
          const nCh = sh.type === 'apfsds' ? 4 : sh.type === 'heat' ? 0 : 9;
          for (let i = 0; i < nCh; i++) {
            const d = coneDir(nIn.clone(), 70 * DEG, rng, 0.8); const sp = st.v * rng.range(0.08, 0.3);
            L.fr.push({ p0: pos.clone().addScaledVector(nIn, 0.01), dir: d, v: sp, v0: sp, tau0: tau, dist: rng.range(0.6, 2.4), tau1: tau + 2 / sp, kind: 'chunk', size: rng.range(1, 2), end: 'air', endPos: pos.clone(), modId: null, E0: 0, m: 0.05 });
          }
          if (sh.type === 'heat' && !jet) {
            fx(tau, 'fireball', { pos: pos.clone().addScaledVector(nIn, 0.04), scale: 0.35 }); fx(tau, 'flash', { pos: pos.clone(), scale: 0.9 }); blast(tau, pos.clone().addScaledVector(nIn, 0.08), sh.fill * 0.75, true);
            ev(tau, 'burst', '破甲弹引爆 (战斗部在外部起爆)', { cls: 'burst', pos: pos.clone() });
          } else if (jet) { fx(tau, 'sparks', { pos: pos.clone(), dir: nIn.clone().negate(), n: 40, speed: 5, spread: 0.6 }); } else if (sh.type === 'he' && sh.fill >= 5) {
            // rocket / bomb against armour it cannot breach: the full burst on the surface (fireball, fragments, blast on the fittings and through the hull)
            st_v = 40; burstShell(pos.clone().addScaledVector(nIn, 0.12), dir, tau, (sh.cat === '航弹' ? '航弹' : sh.cat === '炮兵' ? '炮弹' : '火箭弹') + '在 ' + S.cn + ' 表面爆炸'); out.burst = true;
          } else if (sh.type === 'he') {
            fx(tau, 'fireball', { pos: pos.clone().addScaledVector(nIn, 0.15), scale: 0.65 }); fx(tau, 'flash', { pos: pos.clone(), scale: 1.6 }); blast(tau, pos.clone().addScaledVector(nIn, 0.15), sh.fill, true);
            ev(tau, 'burst', 'HE 在装甲表面爆炸', { cls: 'burst', pos: pos.clone() });
          } else if (sh.fill > 0 && rng.chance(sh.fill > 1 ? 0.55 : 0.3)) {
            fx(tau, 'fireball', { pos: pos.clone().addScaledVector(nIn, 0.06), scale: 0.3 }); fx(tau, 'flash', { pos: pos.clone(), scale: 0.7 }); blast(tau, pos.clone().addScaledVector(nIn, 0.06), sh.fill * 0.8, true);
            ev(tau, 'burst', '炸药在装甲外侧引爆', { cls: 'burst', pos: pos.clone() });
          }
          if (outcome === 'partial' || (sh.type === 'heat' && st.P >= req * 0.7)) {
            // inner-face scabbing
            const inPos = pos.clone().addScaledVector(dir, (h.t1 - h.t0) * 0.96);
            emitSpall(inPos, dir.clone().multiplyScalar(1), Math.round(sh.spallN * 0.35), 50, 160, tau + 1e-5, 0.07, 0.7, 'spall');
            decal(tau + 1e-5, 'bulge', inPos, h.nOut ? h.nOut.clone() : dir.clone(), 0.5, { inner: true });
          }
          break;
        }

        /* ---------------------------- PENETRATION ---------------------------- */
        if (!outerPart && mainCount === 1) out.outcome = 'pen';
        else if (outerPart) (out.outerHit = out.outerHit || []).push(S.cn);         // through a skirt / wheel / the track: not a penetration of the vehicle yet
        if (sh.type === 'heat' && !jet && S.type === 'thin') { st.P *= 0.78; ev(tau, 'standoff', '裙板使破甲弹提前起爆 — 射流发育不全 (-22%)', { cls: 'warn', pos: pos.clone(), lab: '裙板提前引爆' }); }
        if (sh.type === 'heat') jet = true;
        const res = residualAfter(sh, st, req);
        const path = h.t1 - h.t0;
        const vIn = jet ? 8200 : sh.breach ? 3000 : st.v, vOut = jet ? 8200 * Math.max(0.3, res.P / Math.max(st.P, 1)) : sh.breach ? 3000 : Math.max(res.v, sh.type === 'he' ? 1 : 25);   // a contact explosion breaches at detonation speed
        const tCross = path / Math.max(0.5 * (vIn + vOut), 20);
        const exitPos = pos.clone().addScaledVector(dir, path);
        const nOut = h.nOut ? h.nOut.clone() : dir.clone();
        L.cross.push({ tauIn: tau, tauOut: tau + tCross, plate: S, first: plateCount === 1, fast: !!sh.breach || !!pigS });     // fast: a contact explosion, no slow-motion window - it goes off as it touches (the pig: the whole blow lasts a millisecond)
        const penTxt = sh.breach ? '接触爆炸炸穿 ' + S.cn + ' (' + Math.round(e.Teq) + ' mm / 可炸穿约 ' + Math.round(st.P) + ' mm)'
          : sh.type === 'blunt' ? bluntName + '砸穿 ' + S.cn + ' · 冲塞 ' + Math.round(req) + ' mm / 剩余 ' + Math.round(res.P) + ' mm'
          : pigS ? '猪把 ' + S.cn + (outerPart ? ' 撞开' : ' 整块冲塞穿透') + ' · 需 ' + Math.round(req) + ' / 剩余 ' + Math.round(res.P) + ' mm'
          : '击穿 ' + S.cn + (plateCount === 1 ? '! 需穿深 ' + Math.round(req) + ' / 剩余 ' + Math.round(res.P) + ' mm' : ' (剩余 ' + Math.round(res.P) + ' mm)');
        ev(tau, 'pen', penTxt, { cls: 'pen', pos: pos.clone(), lab: sh.breach ? '炸穿!' : sh.type === 'blunt' ? '砸穿!' : pigS ? (outerPart ? '撞开' : '冲穿!') : plateCount === 1 ? '击穿!' : '击穿 ' + S.cn });
        const tauIn = tau, pEnter = pos.clone(), Pw0 = st.P, iHole = decal(tau, 'hole', pos, nIn, 0.3 + sh.cal / 330);
        fx(tau, 'sparks', { pos: pos.clone(), dir: nIn.clone(), n: pigS ? 30 : 60, speed: 5, spread: 0.8 });
        if (sh.du && !outerPart) { fx(tau, 'duFlash', { pos: pos.clone(), normal: nIn.clone(), scale: 1 }); decal(tau + 1e-6, 'scorch', pos, nIn, 0.55); }      // the uranium flashes as it erodes: a burnt ring round the hole
        if (!pigS) {
          fx(tau, 'shock', { pos: pos.clone(), normal: nIn.clone(), scale: 0.5 + sh.cal / 400 });
          fx(tau, 'impactFlash', { pos: pos.clone(), normal: nIn.clone(), scale: 0.45 + sh.cal / 300 });
        }
        if (sh.type === 'heat' && plateCount === 1) {
          ev(tau, 'jet', '聚能射流形成 · 射流穿深 ' + Math.round(st.P) + ' mm', { cls: 'burst', pos: pos.clone() });
          fx(tau, 'fireball', { pos: pos.clone().addScaledVector(nIn, 0.05), scale: 0.4 }); fx(tau, 'flash', { pos: pos.clone(), scale: 1.2 }); blast(tau, pos.clone().addScaledVector(nIn, 0.08), sh.fill * 0.75, true);
        }
        // normalisation of the trajectory
        let ndir = dir.clone();
        if (!jet && sh.norm > 0) ndir = rotateToward(dir, nIn.clone().negate(), Math.min(th * 0.55, sh.norm * (1 + (S.tNom > 40 ? 0.4 : 0))) * DEG);
        ndir = coneDir(ndir, (jet ? 0.002 : sh.type === 'apfsds' ? 0.01 : 0.025), rng, 1);
        tau += tCross; pos.copy(exitPos); st.P = res.P; st.v = res.v || st.v;
        // fuze starts on first hard impact
        if (sh.fuze > 0 && st.fuzeAt === null) { st.fuzeAt = tau - tCross + sh.fuze; ev(tau - tCross, 'fuze', '引信被触发 · 延时 ' + (sh.fuze * 1000).toFixed(1) + ' ms 后起爆', { cls: 'burst', pos: pos.clone().addScaledVector(dir, -path), lab: '引信延时 ' + (sh.fuze * 1000).toFixed(1) + ' ms' }); }
        // exit effects: plug, spall / behind-armour debris
        const ratio = clamp(req / Math.max(e.pen, 1), 0.05, 1);
        const Tn = e.Tn;
        const iExit = decal(tau, 'exit', exitPos, nOut, 0.42 + sh.cal / 260);
        dmgRec({ kind: 'pen', tau: tauIn, pIn: pEnter, nIn: nIn.clone(), iIn: h.iIn, dirIn: dir.clone(), pOut: exitPos.clone(), nOut: nOut.clone(), iOut: h.iOut, path, th, Tn: e.Tn, req, Pw: Pw0, jet, dHole: iHole, dExit: iExit });
        if (pigS) {
          // the share of the pig that arrived before the plug tore free splashes back out of the hole; the plug (a disc of its diameter) and the rest go in.
          // Through a skirt, a wheel or the track it barely slows: it tears the part open on its way.
          const vn0 = vIn * Math.max(cosT, 0.02), pp = pigPunch(e.Teq / 1000, vn0), back = outerPart ? 0.05 : clamp(1 - pp.frac, 0.04, 0.7);
          let tdir = dir.clone().addScaledVector(nIn, -dir.dot(nIn)); tdir = tdir.lengthSq() > 1e-6 ? tdir.normalize() : perpBasis(nIn)[0];
          fx(tauIn, 'pigSplash', { pos: pEnter.clone(), normal: nIn.clone(), dir: dir.clone(), tang: tdir.clone(), slide: Math.sqrt(Math.max(0, 1 - cosT * cosT)), scale: outerPart ? 0.25 : 0.4 + 1.3 * back, pen: true });
          if (!(S.kind === 'soft' && S.group === 'gear')) decal(tauIn + 1e-6, 'splat', pEnter, nIn, 1.3 + 2.0 * back, { dirAlong: tdir.clone() });
          pigS.splash.push({ tau: tauIn, pos: pEnter.clone().addScaledVector(nIn, 0.15), W: outerPart ? 3 : 6 + 22 * back });
          fx(tau, 'pigSpray', { pos: exitPos.clone(), dir: ndir.clone(), scale: outerPart ? 0.5 : 1.0 });
          if (!outerPart) {
            if (!pigS.enter) {
              const Ein = 0.5 * sh.mass * vIn * vIn * (1 - back) * Math.pow(clamp(res.P / Math.max(Pw0, 1), 0, 1), 2);      // (the plug's energy is the pig's: what came in, less the shear work)
              pigS.enter = { pos: pEnter.clone(), exit: exitPos.clone(), n: nIn.clone(), S, tau: tauIn, vn: vn0, back, mPlug: pp.mp, E: Ein };
              ev(tau + 1e-5, 'plug', '冲下一块 Ø0.56 m、约 ' + Math.round(pp.mp) + ' kg 的钢塞 — 被身后约 ' + Math.round(sh.mass * (1 - back)) + ' kg 的猪推着以约 ' + Math.round(clamp(pp.uEnd, 300, 2000) / 10) * 10 + ' m/s 冲进车内', { cls: 'pen', pos: exitPos.clone(), lab: '钢塞 ' + Math.round(pp.mp) + ' kg' });
              if (pigInside(exitPos.clone().addScaledVector(ndir, 0.3))) pigSteam(exitPos.clone().addScaledVector(ndir, 0.3), S, tau + 1e-5, Ein);
            }
            pigSweep(exitPos, ndir, tau, Math.max(st.v, 50));
          }
        }
        if (!pigS) fx(tau, 'exitFlash', { pos: exitPos.clone(), dir: ndir.clone(), scale: 0.4 + sh.cal / 300 });
        if (sh.du && !outerPart && !L.duIn) { L.duIn = true; fx(tau, 'duBurn', { pos: exitPos.clone(), dir: ndir.clone() }); ev(tau + 1e-5, 'du', '贫铀碎屑在车内自燃 — 一团约 3000 °C 的白热火花', { cls: 'fire', pos: exitPos.clone(), lab: '贫铀燃烧' }); }
        const thinF = clamp(Tn / 60, 0.25, 1.4);
        if (jet) {
          const nBAD = Math.round(sh.spallN * thinF), vJ = 2600;
          emitSpall(exitPos, ndir, Math.round(nBAD * 0.45), 7, vJ, tau, 0.015, 0.06, 'jetfrag');
          emitSpall(exitPos, ndir, Math.round(nBAD * 0.55), 30, 800, tau, 0.05, 0.9, 'spall');
        } else {
          const nSp = Math.round(sh.spallN * thinF * (0.55 + 0.9 * ratio));
          const vRef = Math.max(st.v, 120) * sh.spallV;
          emitSpall(exitPos, ndir, nSp, sh.spallCone, vRef * 1.4, tau, Math.min(0.12, 0.02 + sh.cal / 900), 1.0 * thinF, 'spall');
          if (sh.type !== 'he' && !pigS && Tn > 25 && ratio > 0.45) {   // plug (the pig's plug goes on with it as the body itself)
            const dPlug = Math.min(sh.cal * 0.9, Tn * 1.3) / 1000, mPlug = clamp(7850 * PI * Math.pow(dPlug / 2, 2) * (Tn / 1000) * 0.8, 0.05, 3.5);
            traceFrag(exitPos.clone().addScaledVector(ndir, 0.03), ndir.clone(), Math.max(st.v, 60) * 0.9, mPlug, tau, 'plug', 2.2);
          }
        }
        // HE shell that perforated a thin plate: explode right behind it
        if (sh.type === 'he') {
          st.alive = false; key({ alive: false, burst: true, pos: exitPos.clone() });
          st_v = 120; burstShell(exitPos.clone().addScaledVector(ndir, 0.18), ndir, tau + 3e-5, sh.breach ? (sh.cat === '航弹' ? '航弹' : sh.cat === '炮兵' ? '炮弹' : '火箭弹') + '炸开 ' + S.cn + ' · 冲击波在车内爆开' : 'HE 炸穿薄装甲 · 车内爆炸');
          out.burst = true; break;
        }
        dir = ndir; pos.addScaledVector(dir, 0.002);
        if (st.P < 3 || st.v < 30) { // spent: shell tumbles inside
          st.v = Math.max(st.v, 45);
        }
        key({ exit: true });
        // APDS / rod breaks up when almost spent
        if ((sh.type === 'apds' || sh.type === 'apfsds') && res.P < e.pen * 0.28) {
          for (let i = 0; i < 5; i++) { const d = coneDir(dir, 10 * DEG, rng, 1); traceFrag(pos.clone(), d, st.v * rng.range(0.5, 0.95), 0.05, tau, 'frag', 1.4); }
          st.alive = false; key({ alive: false, shatter: true }); ev(tau, 'breakup', '弹芯断裂碎成数块', { cls: 'warn', pos: pos.clone() }); break;
        }
        continue;
      }

      /* ---------------------------- MODULE passage ---------------------------- */
      {
        const m = h.mod, path = h.t1 - h.t0;
        const wasHit = MS[m.id].hit;
        if (!(pigS && pigS.swept.has(m.id))) moduleDirectHit(m, tau, pos, path, jet);      // (the pig's sweep hit it already)
        const loss = m.res * path * (jet ? 0.55 : 1);
        const Pbefore = st.P;
        if (loss >= Pbefore && Pbefore > 0 && !(jet && m.type === 'crew')) {
          // stopped inside the module
          const f = Pbefore / Math.max(loss, 1e-6);
          const sStop = path * f; const tStop = sStop / speed;
          tau += tStop; pos.addScaledVector(dir, sStop); st.P = 0; st.v = 0;
          key({ alive: false, embedded: true });
          ev(tau, 'stuck', pigS ? '钢塞和猪的残余停在 ' + m.cn + ' 里' : '弹体停留于 ' + m.cn + ' 内', { cls: 'info', pos: pos.clone() });
          if (st.fuzeAt !== null && sh.fill > 0) { st_v = 30; tau = Math.max(tau, st.fuzeAt); burstShell(pos.clone(), dir, tau, '弹体在 ' + m.cn + ' 内起爆'); out.burst = true; }
          else if (jet) { /* jet consumed */ }
          st.alive = false; break;
        }
        const f = Math.max(0, 1 - loss / Math.max(Pbefore, 1));
        st.P = Math.max(0, Pbefore - loss);
        if (!jet) st.v *= Math.pow(Math.max(f, 0.02), 0.7);
        const sp2 = jet ? 8200 : Math.max(st.v, 25);
        tau += path / sp2; pos.addScaledVector(dir, path + 0.001); key({});
        if (st.P <= 0) { st.alive = false; key({ alive: false }); break; }
      }
    }
    // unresolved burst if the shell is still alive with a running fuze
    if (st.alive && st.fuzeAt !== null && sh.fill > 0) { const sB = Math.max(0, (st.fuzeAt - tau) * Math.max(st.v, 25)); pos.addScaledVector(dir, sB); tau = st.fuzeAt; st_v = st.v; key({ alive: false, burst: true }); burstShell(pos, dir, tau, '引信起爆'); out.burst = true; st.alive = false; }
    else if (st.alive) {
      const fp = pos.clone().addScaledVector(dir, 12); key({ fly: true, pos: fp, tau: tau + 12 / Math.max(st.v, 25) });
      if (pigS && pigS.enter) pigS.exit = { dir: dir.clone(), p: 0.55 * sh.mass * st.v * clamp(st.P / Math.max(rg.pen, 1), 0, 1) };     // what flies out of the far side takes its momentum with it
    }
    out.endTau = tau;
  }

  /* ============================== PHASE 2 : compose ============================ */
  const KB = sh.kb;
  const crossings = L.cross.slice().sort((a, b) => a.tauIn - b.tauIn);
  const bp = [{ tau: 0, T: T_IMP }];
  { let Tc = T_IMP, tp = 0;
    crossings.forEach((c, i) => {
      Tc += (c.tauIn - tp) * KB; bp.push({ tau: c.tauIn, T: Tc });
      Tc += c.fast ? 0.05 : i === 0 ? 0.75 : 0.42; bp.push({ tau: c.tauOut, T: Tc }); tp = c.tauOut;
    });
    bp.push({ tau: tp + 1, T: Tc + KB });                       // far end
  }
  const TofTau = (tau) => {
    if (tau <= 0) return T_IMP + tau * KB;
    for (let i = 0; i < bp.length - 1; i++) if (tau <= bp[i + 1].tau) { const a = bp[i], b = bp[i + 1]; return a.T + (b.T - a.T) * (tau - a.tau) / Math.max(1e-12, b.tau - a.tau); }
    const l = bp[bp.length - 1]; return l.T + (tau - l.tau) * KB;
  };
  const tauOfT = (T) => {
    if (T <= T_IMP) return (T - T_IMP) / KB;
    for (let i = 0; i < bp.length - 1; i++) if (T <= bp[i + 1].T) { const a = bp[i], b = bp[i + 1]; return a.tau + (b.tau - a.tau) * (T - a.T) / Math.max(1e-12, b.T - a.T); }
    const l = bp[bp.length - 1]; return l.tau + (T - l.T) / KB;
  };

  const events = L.ev.map(e => Object.assign({}, e, { T: TofTau(e.tau) }));
  const fxs = L.fx.map(f => Object.assign({}, f, { T: TofTau(f.tau) }));
  const decals = L.dec.map(d => Object.assign({}, d, { T: TofTau(d.tau) }));
  const dmg = L.dmg.map(d => Object.assign({}, d, { T: TofTau(d.tau) }));
  const keys = L.keys.map(k => Object.assign({}, k, { T: TofTau(k.tau) }));
  // keep body keys monotonic in time
  keys.sort((a, b) => a.T - b.T);
  let T_ball = T_IMP + 0.8;
  for (const f of L.fr) T_ball = Math.max(T_ball, Math.min(f.end === 'air' ? TofTau(f.tau0) + 2.2 : TofTau(f.tau1), TofTau(f.tau0) + 3.5));
  for (const k of keys) if (!k.fly) T_ball = Math.max(T_ball, Math.min(k.T, T_IMP + 30));
  for (const e of events) T_ball = Math.max(T_ball, e.T);

  // module timelines (state patches ordered by time)
  const mk = L.marks.map(m => ({ T: TofTau(m.tau), id: m.id, patch: m.patch })).sort((a, b) => a.T - b.T);
  const addMark = (T, id, patch) => { mk.push({ T, id, patch }); };
  const addEv = (T, kind, text, extra) => { const e = Object.assign({ T, kind, text, cls: 'info' }, extra); events.push(e); return e; };
  const addFx = (T, kind, o) => fxs.push(Object.assign({ T, kind }, o));
  const fires = [];
  const fin = {}; for (const m of TANK.modules) fin[m.id] = Object.assign({}, MS[m.id]);

  /* ------------------------------ aftermath -------------------------------- */
  const dets = [], vents = [];                        // detonated racks {mod,T}; vented racks (the bustle magazine) {mod, T, pos, panels, up}
  let Tlast = T_ball;
  /** the bustle magazine cooks off: the charges burn, the pressure throws the blow-off panels out and a column of flame roars out of the roof for a few
      seconds.  The bulkhead keeps it out of the fighting compartment: no chain to the hull racks, no turret toss, the crew is not killed by it. */
  function ventRack(mod, Tv) {
    if (fin[mod.id].det || mod.rounds <= 0) return; const s = fin[mod.id]; s.det = true; s.destroyed = true; s.fire = true;
    const M = TANK.turret.matrixWorld, zc = (TU_VENT.z0 + TU_VENT.z1) / 2, up = new Vector3(0, 1, 0).transformDirection(M);
    const panels = TU_VENT.panels.map(p => new Vector3((p.x0 + p.x1) / 2, TU.YROOF + TU_VENT.t * 0.5, zc).applyMatrix4(M));
    const pos = panels.reduce((a, p) => a.add(p), new Vector3()).multiplyScalar(1 / panels.length);
    vents.push({ mod, T: Tv, pos, panels, up });
    addMark(Tv, mod.id, { dead: true, heat: 1, char: 0.8, hp01: 0, fire: true, vent: true });
    addEv(Tv, 'vent', mod.cn + ' 殉爆 — 泄压板被冲开，火焰从炮塔顶向上喷出', { cls: 'boom', mod: mod.id, pos: pos.clone(), lab: '尾舱泄爆!' });
    Tlast = Math.max(Tlast, Tv + 4);              // (the flame jet, the fire on the roof, the scorch and the panels follow below, once it is known whether the turret is still there)
  }
  function detonateRack(mod, Td, cause) {
    if (mod.def.vent) { ventRack(mod, Td); return; }
    if (fin[mod.id].det || mod.rounds <= 0) return; const s = fin[mod.id]; s.det = true; s.destroyed = true; s.fire = true;      // (an empty rack has nothing to cook off)
    dets.push({ mod, T: Td });
    addMark(Td, mod.id, { dead: true, heat: 1, char: 1, hp01: 0, fire: true });
    addEv(Td, 'detonate', mod.cn + (cause === 'cook' ? ' 殉爆! (持续燃烧后爆炸)' : ' 殉爆!'), { cls: 'boom', mod: mod.id, pos: mod.center.clone() });
    const sc = 0.55 + Math.cbrt(mod.rounds) * 0.55;
    addFx(Td, 'bigExplosion', { pos: mod.center.clone(), scale: sc });
    Tlast = Math.max(Tlast, Td + 3);
    // chain reaction to neighbouring racks
    for (const o of TANK.modules) if (o.type === 'ammo' && o.rounds > 0 && !fin[o.id].det && o.center.distanceTo(mod.center) < 2.0 && rng.chance(0.4)) detonateRack(o, Td + rng.range(0.06, 0.45), 'chain');
  }
  // 1) ammunition ignitions
  const ignList = L.ign.map(i => Object.assign({}, i, { T: TofTau(i.tau) })).sort((a, b) => a.T - b.T);
  for (const ig of ignList) {
    const s = fin[ig.mod.id]; if (s.det) continue;
    if (ig.mod.def.vent) { ventRack(ig.mod, ig.T + rng.range(0.25, 0.8)); continue; }        // the burning charges build up pressure until the panels give
    const pImmediate = ig.kind === 'direct' || ig.kind === 'jet' ? 0.5 : ig.kind === 'blast' ? 0.3 : 0.2;
    if (rng.next() < pImmediate) detonateRack(ig.mod, ig.T + rng.range(0.03, 0.22), 'direct');
    else {
      addEv(ig.T + 0.05, 'burn', ig.mod.cn + ' 弹药燃烧中…', { cls: 'fire', mod: ig.mod.id, pos: ig.mod.center.clone() });
      if (rng.chance(0.7)) detonateRack(ig.mod, ig.T + rng.range(1.5, 3.4), 'cook');
    }
  }
  const detRounds = dets.reduce((s, d) => s + d.mod.rounds, 0);
  // 2) fuel fire spreads to the engine bay
  const fuelFire = TANK.modules.filter(m => m.type === 'fuel' && fin[m.id].fire && !S0[m.id].fire), inner = fuelFire.some(m => !m.id.startsWith('fuX'));       // fuX*: the drums outside on the stern; (a fire carried over from an earlier shot already had its chance to spread)
  if (fuelFire.length) {
    const T0 = Math.min(...mk.filter(x => x.patch.fire && TANK.moduleById[x.id].type === 'fuel').map(x => x.T));
    if (!fin.engine.fire && rng.chance(inner ? 0.8 : 0.12)) { fin.engine.fire = true; addMark(T0 + rng.range(1.2, 2.2), 'engine', { fire: true, heat: 0.8 }); addEv(T0 + 1.6, 'fire', '发动机舱 起火蔓延', { cls: 'fire', mod: 'engine', pos: TANK.moduleById.engine.center.clone() }); }
    Tlast = Math.max(Tlast, T0 + 5);
  }
  // 3) crew killed by the cook-off / blast
  if (dets.length) {
    const Tfirst = Math.min(...dets.map(d => d.T));
    for (const m of TANK.modules) if (m.type === 'crew' && !fin[m.id].dead) {
      const near = dets.some(d => m.center.distanceTo(d.mod.center) < 3.2 + Math.cbrt(d.mod.rounds));
      if (near || detRounds >= 14) { fin[m.id].dead = true; addMark(Tfirst + 0.02, m.id, { dead: true, hp01: 0, char: 0.6 }); addEv(Tfirst + 0.02, 'crewKO', m.cn + ' 阵亡', { cls: 'kill', mod: m.id, pos: m.center.clone() }); }
    }
    for (const m of TANK.modules) if (m.type !== 'crew' && m.type !== 'ammo') { addMark(Tfirst + 0.1, m.id, { char: 0.7, heat: 0.5 }); }
  }
  const finHurt = (m, dmg, T) => {
    const s = fin[m.id]; if (s.dead) return; s.hp = Math.max(0, s.hp - dmg); s.hit = true;
    if (s.hp <= 0) { s.dead = true; addMark(T, m.id, { dead: true, hp01: 0 }); addEv(T, 'crewKO', m.cn + ' 阵亡', { cls: 'kill', mod: m.id, pos: m.center.clone() }); }
    else if (s.hp < 62 && !s.wounded) { s.wounded = true; addMark(T, m.id, { wounded: true, hp01: s.hp / s.hp0 }); addEv(T, 'crewWound', m.cn + ' 重伤', { cls: 'warn', mod: m.id, pos: m.center.clone() }); }
  };
  // 4) turret blow-off
  let turretBlow = null;
  // 4a) the pig: the momentum it leaves (a splash flows out a little backwards: x1.2 on the normal part, the sheet drags 12 % of the sliding part; what got in
  //     stays in, less what flew out of the far side).  On the turret it is ~1 GN for 0.6 ms - hundreds of times what the ring is made for: the basket and the
  //     lower race ram the hull's ring edge (40 % of it goes into the hull there) and the turret is torn off and thrown with the rest - before any cook-off.
  //     In the crew compartment its steam lifts the turret off instead (10+ bar on the 3.7 m2 ring opening: ~4 MN against 12 t).
  let pigLoad = null;
  const pigRoom = (p, d) => { if (APP.venue === 'range') return 60; let t = 1e9; if (Math.abs(d.x) > 1e-4) t = Math.min(t, ((d.x > 0 ? 27 : -27) - p.x) / d.x); if (Math.abs(d.z) > 1e-4) t = Math.min(t, ((d.z > 0 ? 31 : -31) - p.z) / d.z); return Math.max(4, t); };   // (the hangar walls stop it)
  if (pigS && (pigS.stop || pigS.enter)) {
    const s = pigS.stop, en = pigS.enter, J = new Vector3(), at = new Vector3();
    if (s) { J.copy(s.n).multiplyScalar(-sh.mass * s.vn * 1.2).addScaledVector(s.tdir, sh.mass * s.vt * 0.12); at.copy(s.pos); }
    else { J.copy(P.d).multiplyScalar(sh.mass * rg.v * 1.05); if (pigS.exit) J.addScaledVector(pigS.exit.dir, -pigS.exit.p); at.copy(en.pos).lerp(pos, 0.4); }
    const struck = (s || en).S, Tp = TofTau((s || en).tau);
    pigLoad = { J, J0: J.clone(), at, T: Tp, turret: false };
    // the ring gives way to a sideways blow (it is made to carry the turret's weight and the recoil), or to a downward one on the overhang (bustle / front: the turret
    // pivots over the ring's edge); a blow straight down onto the ring itself is taken by the hull and the suspension
    const ringC = TANK.hull.localToWorld(new Vector3(0, TK.YR, TK.RZ)), lever = Math.hypot(at.x - ringC.x, at.z - ringC.z), Jh = new Vector3(J.x, 0, J.z), Jv = J.y;
    if (struck && struck.part !== 'hull' && !TANK.blown && (Jh.length() > 1e5 || (Jv < -1.5e5 && lever > 0.9))) {
      const Jt = Jh.clone().multiplyScalar(0.6), at0 = at.clone(); pigLoad.J = Jh.clone().multiplyScalar(0.4).setY(Jv < 0 ? Jv : 0.4 * Jv); pigLoad.at = ringC; pigLoad.turret = true;
      Jt.y = Jv > 0 ? 0.6 * Jv : 0;
      const qh = TANK.hull.getWorldQuaternion(new Quaternion()).invert(), vh = new Vector3(Jt.x, 0, Jt.z).multiplyScalar(1 / VS_MT).applyQuaternion(qh); vh.y = 0;
      const pivot = Jv < 0 ? Math.min(4, 0.125 * -Jv * Math.min(lever, 2.5) / VS_MT) : 0;
      const vUp = clamp(Jt.y / VS_MT + 3 + 0.2 * vh.length() + pivot, 5, 13), roll = TB_ROLLS[Math.floor(rng.next() * TB_ROLLS.length) % TB_ROLLS.length], land = -0.12 - turretLowest(roll) - (TK.YR + 0.003);
      const tlf = (vUp + Math.sqrt(vUp * vUp + 4 * 4.9 * (-land))) / 9.8, ang = vh.lengthSq() > 1e-6 ? Math.atan2(vh.z, vh.x) : rng.range(0, TAU);
      const tw = TANK.turret.getWorldPosition(new Vector3()), room = pigRoom(tw, new Vector3(Jt.x, 0, Jt.z).normalize());
      const dist = Math.max(1.9 * Math.abs(Math.cos(ang)) + 3.4 * Math.abs(Math.sin(ang)) + 3.9, Math.min(vh.length() * tlf, room));
      // it spins about its own centre of mass with the angular impulse of an off-centre blow (I ~ 24 / 36 / 24 t m2; rates capped for the eye)
      const Lt = new Vector3().subVectors(at0, TANK.turret.localToWorld(new Vector3(0, 0.3, -0.4))).cross(Jt).applyQuaternion(qh);
      turretBlow = { T: Tp + 0.01, vUp, land, tl: tlf, vLat: new Vector3(Math.cos(ang) * dist / tlf, 0, Math.sin(ang) * dist / tlf), spin: new Vector3(clamp(Lt.x / 24000, -5, 5), clamp(Lt.y / 36000, -6, 6), clamp(Lt.z / 24000, -5, 5)),
        rest: { roll, yaw: Math.atan2(Math.cos(ang), Math.sin(ang)) + rng.range(-1.6, 1.6) }, blast: true, pig: true, v0: Math.hypot(vh.length(), vUp) };
      addEv(turretBlow.T, 'turretBlow', '猪的冲量把炮塔从座圈上撞飞! (约 ' + Math.round(turretBlow.v0) + ' m/s)', { cls: 'boom', pos: tw.clone() });
      for (const m of TANK.modules) if (m.type === 'crew' && m.frame === 'turret') finHurt(m, 160, turretBlow.T + 0.02);                   // the men in the turret go with it
      Tlast = Math.max(Tlast, turretBlow.T + tlf + 2);
    }
  }
  if (pigS && pigS.steam && !pigS.steam.bay && !turretBlow && !TANK.blown && pigS.steam.E > 4e7) {
    const sm = pigS.steam, Tb = TofTau(sm.tau) + 0.03, vUp = clamp(5 + sm.E / 1.2e8, 6, 11), ang = rng.range(0, TAU);
    const roll = TB_ROLLS[Math.floor(rng.next() * TB_ROLLS.length) % TB_ROLLS.length], land = -0.12 - turretLowest(roll) - (TK.YR + 0.003), tlf = (vUp + Math.sqrt(vUp * vUp + 4 * 4.9 * (-land))) / 9.8;
    const dist = 1.9 * Math.abs(Math.cos(ang)) + 3.4 * Math.abs(Math.sin(ang)) + 3.6 + rng.range(0.5, 3);
    turretBlow = { T: Tb, vUp, land, tl: tlf, vLat: new Vector3(Math.cos(ang) * dist / tlf, 0, Math.sin(ang) * dist / tlf), spin: new Vector3(rng.range(-1.4, 1.4), rng.range(-1, 1), rng.range(-1.8, 1.8)), rest: { roll, yaw: Math.atan2(Math.cos(ang), Math.sin(ang)) + rng.range(-1.6, 1.6) }, blast: true, steam: true };
    addEv(Tb, 'turretBlow', '车内的蒸汽压力把炮塔掀离座圈!', { cls: 'boom', pos: TANK.turret.getWorldPosition(new Vector3()) });
    Tlast = Math.max(Tlast, Tb + tlf + 2);
  }
  if (!turretBlow && !TANK.blown && (detRounds >= 14 || dets.some(d => d.mod.id === 'amC'))) {             // (a turret an earlier shot blew off lies on the ground already)
    const Tb = Math.min(...dets.map(d => d.T)) + 0.12 + rng.range(0, 0.12);
    // Everything is random (flight direction over 360°, launch speed, distance, tumble, and the RESTING pose: upright / upside-down / on its side, gun heading).
    // Only the landing physics is constrained: the 4.9 m long turret (≈ 3.6 m radius about the ring centre) comes down CLEAR of the hull footprint (half extents 1.9 x 3.4 m)
    // and rests ON the floor (its lowest point touches it) instead of sinking into it.
    const vUp = rng.range(8.5, 14), ang = rng.range(0, TAU);
    const roll = TB_ROLLS[Math.floor(rng.next() * TB_ROLLS.length) % TB_ROLLS.length];
    const land = -0.12 - turretLowest(roll) - (TK.YR + 0.003);                 // drop of the turret origin from the launch plane to resting contact (< 0)
    const tlf = (vUp + Math.sqrt(vUp * vUp + 4 * 4.9 * (-land))) / 9.8;
    const dMin = 1.9 * Math.abs(Math.cos(ang)) + 3.4 * Math.abs(Math.sin(ang)) + 3.6, dist = dMin + rng.range(0.4, 3.0);
    const yawOut = Math.atan2(Math.cos(ang), Math.sin(ang));                    // heading that points the gun straight away from the hull
    turretBlow = { T: Tb, vUp, land, tl: tlf, vLat: new Vector3(Math.cos(ang) * dist / tlf, 0, Math.sin(ang) * dist / tlf),
      spin: new Vector3(rng.range(-1.1, 1.1), rng.range(-0.8, 0.8), rng.range(-1.4, 1.4)), rest: { roll, yaw: yawOut + rng.range(-1.6, 1.6) } };
    addEv(Tb, 'turretBlow', '炮塔被炸飞!', { cls: 'boom', pos: TANK.turret.getWorldPosition(new Vector3()) });
    Tlast = Math.max(Tlast, Tb + 4);
  }
  // 4b) bombs and rockets bursting outside (62_cumulative.js): the crater they dig, the turret torn off its ring by the blast alone, the whole vehicle thrown
  const big = L.blast.filter(b => b.W >= 20).map(b => Object.assign({}, b, { in: burstInside(b.pos) }));
  // a bomb that got INTO the hull: the pressure throws the turret off its ring (no cook-off needed) - the hull plates bulge outward (blastBulge)
  const inB = big.filter(b => b.in);
  if (inB.length && !turretBlow && !TANK.blown) {
    const W = Math.max(...inB.map(b => b.W)), Tb = TofTau(Math.min(...inB.map(b => b.tau))) + 0.03, vUp = clamp(5 + 2.0 * Math.cbrt(W), 8, 17), ang = rng.range(0, TAU);
    const roll = TB_ROLLS[Math.floor(rng.next() * TB_ROLLS.length) % TB_ROLLS.length], land = -0.12 - turretLowest(roll) - (TK.YR + 0.003), tlf = (vUp + Math.sqrt(vUp * vUp + 4 * 4.9 * (-land))) / 9.8;
    const dist = 1.9 * Math.abs(Math.cos(ang)) + 3.4 * Math.abs(Math.sin(ang)) + 3.6 + rng.range(0.5, 2.5 + Math.cbrt(W));
    turretBlow = { T: Tb, vUp, land, tl: tlf, vLat: new Vector3(Math.cos(ang) * dist / tlf, 0, Math.sin(ang) * dist / tlf), spin: new Vector3(rng.range(-1.4, 1.4), rng.range(-1, 1), rng.range(-1.8, 1.8)), rest: { roll, yaw: Math.atan2(Math.cos(ang), Math.sin(ang)) + rng.range(-1.6, 1.6) }, blast: true };
    addEv(Tb, 'turretBlow', '车内的爆炸把炮塔掀飞!', { cls: 'boom', pos: TANK.turret.getWorldPosition(new Vector3()) });
    Tlast = Math.max(Tlast, Tb + tlf + 2);
  }
  const bigB = big.filter(b => !b.in).map(b => { const gy = vsGround(b.pos.x, b.pos.z); return { pos: b.pos, W: b.W, h: b.pos.y - gy, gy, T: TofTau(b.tau) }; });     // outside (on the armour, behind a skirt, on the ground)
  const pits = []; for (const b of bigB) { const c = vsPitFor(new Vector3(b.pos.x, b.gy, b.pos.z), b.W, b.h); if (c) { c.T = b.T; pits.push(c); } }
  let thrown = null; const preHull = vsHullYaw();
  /** after vsThrowSim: a turret leaving the thrown hull flies from where the hull is then (or stays pinned under it), the crew is thrown about, the event */
  const finishThrow = (T0, gnd) => {
    if (thrown && turretBlow && !TANK.blown) {
      thrown.T0 = T0;
      if (vsLaunchFrame(turretBlow, thrown, gnd)) Tlast = Math.max(Tlast, turretBlow.T + turretBlow.tl + 2);
      else { const e = events.find(q => q.kind === 'turretBlow'); if (e) { e.kind = 'info'; e.cls = 'warn'; e.text = '弹药在翻滚的车体内殉爆 — 炮塔没能飞出，被压在车下'; } turretBlow = null; }    // its ammunition went off with the hull already on its side / roof
    }
    if (thrown) {
      thrown.T0 = T0; const Tl = T0 + Math.min(thrown.t1, Math.max(0.35, thrown.tImpact || 0.6)), vb = pigS ? '撞' : '炸', by = pigS ? '猪的冲量' : '冲击波';
      const sev = thrown.kind === 'roof' ? [55, 105] : thrown.kind === 'side' ? [40, 85] : thrown.impact > 4 ? [20, 55] : thrown.vmax > 3 ? [10, 30] : null;
      if (sev) for (const m of TANK.modules) if (m.type === 'crew') finHurt(m, rng.range(sev[0], sev[1]), Tl + rng.range(0, 0.1));       // thrown about inside a tumbling hull
      const lift = thrown.rise >= 0.25 ? '被掀离地面约 ' + thrown.rise.toFixed(1) + ' m，' : '';
      const txt = thrown.kind === 'roof' ? '车辆' + lift + '被' + vb + '翻 — 底朝天' : thrown.kind === 'side' ? '车辆' + lift + '被掀翻 — 侧翻' : thrown.kind === 'tilt' ? '车辆被掀起，斜卡在地上 (倾斜 ' + Math.round(thrown.tilt) + '°)'
        : thrown.kind === 'rock' ? '车辆被' + by + '震得在悬挂上剧烈摇晃 (约 ' + Math.round(thrown.rock) + '°)' : lift ? '车辆一侧' + lift + '又摔回地面，被推开 ' + thrown.shift.toFixed(1) + ' m' : '车辆被' + by + '推开 ' + thrown.shift.toFixed(1) + ' m';
      addEv(Tl, 'throw', txt, { thud: thrown.kind !== 'rock', cls: thrown.kind === 'shove' || thrown.kind === 'rock' ? 'warn' : 'boom', pos: TANK.root.getWorldPosition(new Vector3()).add(new Vector3(0, 1, 0)), lab: thrown.kind === 'roof' ? '翻车!' : thrown.kind === 'side' ? '侧翻!' : thrown.kind === 'tilt' ? '掀起!' : thrown.kind === 'rock' ? '剧烈摇晃' : '推开 ' + thrown.shift.toFixed(1) + ' m' });
      thrown.text = txt; Tlast = Math.max(Tlast, T0 + thrown.t1 + 1.2);
    }
  };
  if (bigB.length) {
    const rootM = TANK.root.matrixWorld.clone(), T0 = Math.min(...bigB.map(b => b.T)) + 0.02; let load = vsBlastLoad(bigB, rootM, TANK.blown);
    // the turret is held on its ring by its own weight: an impulse that gives its 12 t more than ~4.5 m/s (and lifts it) tears it off - no cook-off needed
    const vT = load.Jt.length() / VS_MT;
    if (!turretBlow && !TANK.blown && vT > 4.5 && load.Jt.y / VS_MT > 1.2) {
      const qh = TANK.hull.getWorldQuaternion(new Quaternion()).invert(), vh = new Vector3(load.Jt.x, 0, load.Jt.z).multiplyScalar(1 / VS_MT).applyQuaternion(qh); vh.y = 0;
      const vUp = clamp(load.Jt.y / VS_MT + 2.5, 4, 15), roll = TB_ROLLS[Math.floor(rng.next() * TB_ROLLS.length) % TB_ROLLS.length], land = -0.12 - turretLowest(roll) - (TK.YR + 0.003);
      const tlf = (vUp + Math.sqrt(vUp * vUp + 4 * 4.9 * (-land))) / 9.8, ang = vh.lengthSq() > 1e-6 ? Math.atan2(vh.z, vh.x) : rng.range(0, TAU);
      const dist = Math.max(1.9 * Math.abs(Math.cos(ang)) + 3.4 * Math.abs(Math.sin(ang)) + 3.9, Math.min(vh.length() * tlf, 30)), Tb = T0 + 0.01;
      turretBlow = { T: Tb, vUp, land, tl: tlf, vLat: new Vector3(Math.cos(ang) * dist / tlf, 0, Math.sin(ang) * dist / tlf), spin: new Vector3(rng.range(-1.6, 1.6), rng.range(-1.2, 1.2), rng.range(-2, 2)), rest: { roll, yaw: Math.atan2(Math.cos(ang), Math.sin(ang)) + rng.range(-1.6, 1.6) }, blast: true };
      addEv(Tb, 'turretBlow', '冲击波把炮塔从座圈上掀飞!', { cls: 'boom', pos: TANK.turret.getWorldPosition(new Vector3()) });
      for (const m of TANK.modules) if (m.type === 'crew' && m.frame === 'turret') finHurt(m, 160, Tb + 0.02);                   // the men in the turret go with it
      Tlast = Math.max(Tlast, Tb + tlf + 2);
    }
    // a turret torn off by the blast itself takes its share of the impulse away: the hull is thrown alone.  One the ammunition throws off (a few tenths
    // of a second later, or seconds) first flies with the hull - the separation happens inside the throw, the same charge pushing the hull down.
    if (!load.noTur && turretBlow && turretBlow.blast) load = vsBlastLoad(bigB, rootM, true);
    const gnd = (x, z) => vsGroundWith(x, z, pits), sep = turretBlow && !turretBlow.blast && !load.noTur ? { t: Math.max(0, turretBlow.T - T0), vUp: turretBlow.vUp } : null;
    thrown = vsThrowSim(load, rootM, APP.pose.hullYaw, gnd, (P.seed ^ 0x2545f491) >>> 0, sep);
    finishThrow(T0, gnd);
  }
  // 4c) the pig's momentum on the hull (all of it, or what the turret's ring passed on before it broke): shoved, rocked, rolled
  if (pigLoad && !thrown) {
    const rootM = TANK.root.matrixWorld.clone(), noTur = !!(turretBlow && turretBlow.blast) || TANK.blown, B = noTur ? VS_BODY.hull : VS_BODY.full, cg = B.cg.clone().applyMatrix4(rootM), J = pigLoad.J.clone();
    if (J.y < 0) J.y *= 0.15;                                          // a blow downwards goes into the ground through the suspension (vsThrowSim's rigid contacts would bounce the hull up instead)
    const load = { J, L: new Vector3().subVectors(pigLoad.at, cg).cross(J), Jt: new Vector3(), Jh: new Vector3(), cg, noTur }, T0 = pigLoad.T + 0.02;
    const gnd = (x, z) => vsGroundWith(x, z, pits), sep = turretBlow && !turretBlow.blast ? { t: Math.max(0, turretBlow.T - T0), vUp: turretBlow.vUp } : null;
    thrown = vsThrowSim(load, rootM, APP.pose.hullYaw, gnd, (P.seed ^ 0x2545f491) >>> 0, sep);
    finishThrow(T0, gnd);
  }
  // 5) fire effects
  if (L.extFire) fires.push({ T0: TofTau(L.extFire.tau), pos: L.extFire.pos.clone(), mod: 'ext', size: 0.75, ext: true });      // the Molotov's petrol, outside
  for (const f of L.fires) fires.push({ T0: TofTau(f.tau), pos: f.pos.clone(), mod: f.mod.id, size: f.mod.type === 'ammo' ? 0.9 : f.mod.type === 'fuel' ? 1.0 : 0.8 });
  for (const m of TANK.modules) if (S0[m.id].fire && m.type !== 'ammo' && !m.gone) fires.push({ T0: 0, pos: m.center.clone(), mod: m.id, size: m.type === 'fuel' ? 1.0 : 0.9, carried: true });     // still burning from an earlier shot
  if (thrown) {                                          // (the replay's flames are world-fixed: the ones that burn after the throw burn where the hull came to rest)
    const Mx = vsRootMatrix(thrown.end, APP.pose.hullYaw).multiply(TANK.root.matrixWorld.clone().invert());
    for (const f of fires) if (f.T0 >= thrown.T0 - 0.05 || f.carried) f.pos.applyMatrix4(Mx);
  }
  if (fin.engine.fire && !L.fires.some(f => f.mod.id === 'engine')) { const t = mk.find(x => x.id === 'engine' && x.patch.fire); if (t) fires.push({ T0: t.T, pos: TANK.moduleById.engine.center.clone(), mod: 'engine', size: 1.1 }); }
  for (const d of dets) fires.push({ T0: d.T + 0.3, pos: d.mod.center.clone(), mod: d.mod.id, size: 1.3 });
  for (const v of vents) {
    if (turretBlow && v.T > turretBlow.T - 0.05) { v.late = true; continue; }                           // the turret is already in the air: no vent of its own
    addFx(v.T, 'ventJet', { pos: v.pos.clone(), pts: v.panels.map(p => p.clone()), up: v.up.clone(), scale: 0.6 + 0.4 * Math.cbrt(Math.max(v.mod.rounds, 1)), dur: 2.4 });
    fires.push({ T0: v.T + 0.05, pos: v.pos.clone(), mod: v.mod.id, size: 1.25 });                       // flames out of the open panels, on the roof
    for (const p of v.panels) decals.push({ T: v.T + 0.03, tau: 0, kind: 'scorch', pos: p.clone().addScaledVector(v.up, -TU_VENT.t * 0.5 + 0.002), normal: v.up.clone(), size: 0.62, part: 'turret', inc: 0, plate: null });
  }

  /* ------------------------------- verdict --------------------------------- */
  // fin includes what earlier shots did (cumulative damage, 62_cumulative.js): headline and lines tell what THIS shot did (S0 = the state before it),
  // the vehicle's state after it is rep.cum (set by vsCommit).  With an intact start S0 is all clear and this is the plain per-shot verdict.
  const was = (id, k) => !!S0[id][k];
  const crewAlive = crewIds.filter(id => !fin[id].dead).length;
  const crewWound = crewIds.filter(id => !fin[id].dead && fin[id].wounded).length;
  const anyFire = TANK.modules.some(m => fin[m.id].fire);
  const overturned = !!(thrown && (thrown.kind === 'roof' || thrown.kind === 'side'));
  const destroyed = dets.length > 0 || crewAlive <= 1 || wasDestroyed || overturned;             // the vehicle is knocked out (now) - an overturned tank fights no more
  const killNow = destroyed && !wasDestroyed;                                      // ... by this shot
  const immobile = fin.engine.destroyed || fin.trans.destroyed || overturned || !!(thrown && thrown.tilt > 22);   // (or stuck at a steep angle in a crater)
  const noFire = fin.breech.destroyed || fin.amC.det || (fin.gunner.dead && fin.commander.dead);
  const newly = (m) => fin[m.id].hit || (fin[m.id].dead && !was(m.id, 'dead')) || (fin[m.id].fire && !was(m.id, 'fire')) || (fin[m.id].destroyed && !was(m.id, 'destroyed'));
  const lines = [];
  let headline, tone;
  if (out.outcome === 'miss' && out.outerHit) out.outcome = 'outer';               // it went through outer parts only (and stopped / broke up / flew on behind them)
  if (out.outcome === 'ricochet') { headline = '跳弹'; tone = 'rico'; lines.push('炮弹被弹开 — 装甲未受实质损伤'); }
  else if (out.outcome === 'noPen' || out.outcome === 'partial') {
    // the armour held - but a big charge on it can still concuss the crew and knock spall off the inner face, a deep partial penetration scabs
    const any = TANK.modules.some(newly);
    headline = killNow ? '击毁' : any ? '未击穿 · 有毁伤' : '未击穿'; tone = killNow ? 'kill' : any ? 'pen' : 'bad';
    lines.push(pigS ? (any ? '装甲没被冲穿，但这一下的冲量伤到了车里的人和设备' : '装甲挡住了这头猪') : out.stopBy ? '炮弹被 ' + out.stopBy + ' 挡住' : out.outcome === 'partial' ? '装甲被侵彻但未贯穿，内壁崩落' : any ? '装甲没有被炸穿，但冲击和内壁崩落伤到了车内' : '装甲抵挡了这发炮弹');
  }
  else if (out.outcome === 'miss') { headline = '未命中'; tone = 'bad'; lines.push('射线未接触车体'); }
  else if (out.outcome === 'near') {
    const any = TANK.modules.some(newly), nd = out.near.dist.toFixed(1);
    if (sh.fill > 0) { headline = killNow ? '击毁' : any ? (mine ? '地雷 · 有毁伤' : '近失弹 · 有毁伤') : (mine ? '地雷 · 无毁伤' : '近失弹 · 无毁伤'); tone = killNow ? 'kill' : any ? 'pen' : 'bad'; lines.push(mine ? '地雷在车下爆炸 (' + sh.fill + ' kg TNT) — 冲击和破片从下面打在履带、负重轮和车底上' : '落在距车体 ' + nd + ' m 处爆炸 (' + (sh.fill >= 10 ? Math.round(sh.fill) : sh.fill.toFixed(1)) + ' kg TNT) — 破片和冲击波打向车辆'); }
    else if (pigS) { headline = killNow ? '击毁' : any ? '近失弹 · 有毁伤' : '近失弹 · 无毁伤'; tone = killNow ? 'kill' : any ? 'pen' : 'bad'; lines.push('猪砸进距车体 ' + nd + ' m 处的地面 — 600 MJ 砸出一个坑，泥土和碎肉泼向车辆'); }
    else { headline = '未命中'; tone = 'bad'; lines.push('落在距车体 ' + nd + ' m 处 — 动能弹钻进地面，没有造成毁伤'); }
  }
  else if (out.outcome === 'outer') {
    const any = TANK.modules.some(newly);
    headline = killNow ? '击毁' : any ? '外部爆炸 · 有毁伤' : '未击穿车体'; tone = killNow ? 'kill' : any ? 'pen' : 'bad';
    lines.push('只击穿了外部件 (' + [...new Set(out.outerHit)].slice(0, 3).join('、') + ')，没有击穿车体装甲');
  }
  else {
    const any = TANK.modules.some(newly);
    if (killNow) { headline = '击毁'; tone = 'kill'; }
    else if (any) { headline = '击穿 · 有毁伤'; tone = 'pen'; }
    else { headline = '击穿 · 无毁伤'; tone = 'pen'; lines.push('炮弹击穿装甲但未命中关键模块'); }
  }
  if (sh.type === 'fire') {                       // the Molotov: what burns where
    const engFire = !!(fin.engine.fire && !S0.engine.fire);
    headline = engFire ? '发动机舱起火' : out.near ? '燃烧瓶落地' : '车外起火'; tone = engFire ? 'pen' : 'bad'; lines.length = 0;
    lines.push(out.near ? '燃烧瓶在距车体 ' + out.near.dist.toFixed(1) + ' m 的地上碎开燃烧，没有碰到车辆' : '燃烧瓶在 ' + (out.firstHit ? out.firstHit.plate.cn : '车体') + ' 上碎开，汽油烧了几十秒 — 车体密闭，火烧不进车内' + (engFire ? '；但汽油顺着散热格栅流进发动机舱，发动机起火' : ''));
  }
  if (out.scab) lines.push('碎甲弹没有打穿装甲，但 ' + out.scab.cn + ' 的内壁崩下约 ' + out.scab.m.toFixed(1) + ' kg 钢片打进车内');
  if (pigS && !out.near && (pigS.stop || pigS.enter)) {
    const E = 0.5 * sh.mass * rg.v * rg.v, J = pigLoad ? pigLoad.J0.length() : 0;
    lines.push('300 kg 的猪以 ' + Math.round(rg.v) + ' m/s 撞上来：动能 ' + Math.round(E / 1e6) + ' MJ (约 ' + Math.round(E / 4.184e6) + ' kg TNT)，留给车辆约 ' + (J / 1e5).toFixed(1) + '×10⁵ N·s 的冲量');
    if (pigS.stop) lines.push('在 ' + pigS.stop.S.cn + ' 上溅成一片血雾 — 法向速度 ' + Math.round(pigS.stop.vn) + ' m/s 冲不穿，砸出深约 ' + Math.round(pigS.stop.dc * 100) + ' cm 的浅坑' + (pigS.stop.xMax > 0.006 ? '，装甲被整块压进约 ' + Math.round(pigS.stop.xMax * 1000) + ' mm' : ''));
    if (pigS.enter) lines.push('冲塞穿透 ' + pigS.enter.S.cn + ' — 约 ' + Math.round(pigS.enter.mPlug) + ' kg 的钢塞和猪一起冲进车内' + (pigS.exit ? '，又从另一侧冲了出去' : ''));
    if (pigS.steam) lines.push(pigS.steam.where + '里约 ' + Math.round(pigS.steam.E / 1e6) + ' MJ 的碎肉和过热蒸汽炸开');
    if (pigS.era.size) lines.push('压爆 ' + pigS.era.size + ' 块反应装甲');
    if (pigS.barrel) lines.push('炮管被砸弯，火炮报废');
    if (turretBlow && turretBlow.pig) lines.push('炮塔被撞离座圈，以约 ' + Math.round(turretBlow.v0) + ' m/s 飞出 ' + Math.round(Math.hypot(turretBlow.vLat.x, turretBlow.vLat.z) * turretBlow.tl) + ' m');
  }
  if (wasDestroyed) lines.push('车辆此前已被击毁 — 这一发打在残骸上');
  if (thrown) lines.push(thrown.text + (pits.length ? '，地上炸出直径约 ' + Math.round(pits[0].R * 2) + ' m 的弹坑' : ''));
  else if (pits.length) lines.push('地上炸出直径约 ' + Math.round(pits[0].R * 2) + ' m、深约 ' + pits[0].D.toFixed(1) + ' m 的弹坑');
  if (out.outcome === 'pen' || out.outcome === 'outer' || out.outcome === 'near' || ((out.outcome === 'noPen' || out.outcome === 'partial') && TANK.modules.some(newly))) {
    if (dets.length) lines.push('弹药殉爆 — ' + dets.map(d => d.mod.cn).join('、') + (turretBlow ? ' · 炮塔被炸飞' : ''));
    if (vents.length) lines.push(vents.map(v => v.mod.cn).join('、') + '殉爆 — 泄压板冲开，火焰从炮塔顶泄出' + (dets.length ? '' : '；隔舱挡住了冲击，战斗室和其余弹药未被波及'));
    const dead = crewIds.filter(id => fin[id].dead && !was(id, 'dead')).map(id => TANK.moduleById[id].cn), wnd = crewIds.filter(id => !fin[id].dead && fin[id].wounded && !was(id, 'wounded')).map(id => TANK.moduleById[id].cn);
    if (dead.length) lines.push('乘员阵亡 ' + dead.length + '/' + crewIds.length + ': ' + dead.join('、'));
    if (wnd.length) lines.push('乘员重伤: ' + wnd.join('、'));
    const dm = TANK.modules.filter(m => m.type !== 'crew' && m.type !== 'ammo' && ((fin[m.id].destroyed && !was(m.id, 'destroyed')) || (fin[m.id].damaged && !was(m.id, 'damaged')))).map(m => m.cn + (fin[m.id].destroyed ? '(损毁)' : '(受损)'));
    if (dm.length) lines.push('模块: ' + dm.join('、'));
    const fl = TANK.modules.filter(m => fin[m.id].fire && !was(m.id, 'fire')).map(m => m.cn);
    if (fl.length && !dets.length) lines.push('车内起火 — ' + fl.join('、'));
    if (immobile && !destroyed && !(was('engine', 'destroyed') || was('trans', 'destroyed'))) lines.push('动力系统瘫痪 — 无法机动');
    if (noFire && !destroyed && !(was('breech', 'destroyed') || was('amC', 'det') || (was('gunner', 'dead') && was('commander', 'dead')))) lines.push('火炮无法继续射击');
    if (crewAlive <= 1 && !dets.length && killNow) lines.push('剩余乘员 ≤ 1 — 车辆失去战斗力');
    const load = APP.ammoLoad || 'full';
    if (load !== 'full') lines.push('车内弹药' + AMMO_LOADS[load].cn + ' — ' + AMMO_LOADS[load].note);
  }

  // compile module timelines
  const timelines = {};
  mk.sort((a, b) => a.T - b.T);
  for (const m of TANK.modules) {
    const cur = vsTimeline0(m);                     // intact, or as earlier shots left it (cumulative damage); rounds: the load of the rack for this shot (module panel '空')
    const arr = [Object.assign({}, cur)];
    for (const x of mk) if (x.id === m.id) { Object.assign(cur, x.patch, { T: x.T }); arr.push(Object.assign({}, cur)); }
    timelines[m.id] = arr;
  }
  events.sort((a, b) => a.T - b.T);
  T_ball = Math.min(T_ball, T_IMP + 14);
  const T_total = Math.min(T_IMP + 24, Math.max(T_ball + 2.2, Tlast + 1.5, fires.length ? Math.max(...fires.map(f => f.T0)) + 4 : 0, T_IMP + 4));

  // approach geometry
  // first contact of the shell: the first armour plate hit, or - when the round dies on a reactive tile before reaching any plate (HE) - that tile
  const impactPoint = out.firstHit ? out.firstHit.point.clone() : out.near ? out.near.p.clone() : P.o.clone().addScaledVector(P.d, first ? first.t0 : 30);
  let D0 = first ? clamp(first.t0, 10, 26) : out.near ? clamp(out.near.t, 10, 26) : 20;
  if (mine) { D0 = 0.001; impactPoint.y += 0.12; }                       // a mine lies there all along (its top 12 cm above the ground)
  if (P.d.y < -0.3 && APP.venue !== 'range') D0 = Math.max(6, Math.min(D0, (15.5 - impactPoint.y) / -P.d.y));     // coming down from above: start under the hangar roof (50_garage.js, 18 m)
  const rep = {
    seed: P.seed, shell: sh, range: P.range, rg, o: P.o.clone(), d: P.d.clone(), out, outcome: out.outcome,
    era: L.era.map(x => ({ T: TofTau(x.tau), id: x.id })), KB, bp, TofTau, tauOfT, T_imp: T_IMP, T_ball, T_total, events, fx: fxs, decals, keys, frags: L.fr, timelines, fires, turretBlow, dets, dmg,
    approach: { from: impactPoint.clone().addScaledVector(P.d, -D0), to: impactPoint.clone(), D0, vS: Math.max(sh.v0 / KB, 1.2) },
    result: { headline, tone, lines, crewAlive, crewWound, crewTotal: crewIds.length, destroyed, killNow, wasDestroyed, anyFire, immobile, noFire, detRounds },
    near: out.near ? { p: out.near.p.clone(), dist: out.near.dist, W: sh.fill } : null,                      // a ground burst beside the vehicle (62_cumulative.js)
    pre: { turret: VS.on && VS.turret ? VS.turret : null, shots: VS.on ? VS.shots : 0, pose: VS.on && VS.pose ? { p: VS.pose.p.clone(), q: VS.pose.q.clone() } : null, hull: preHull },   // the vehicle as this shot found it: where it stood, a turret already on the ground
    throw: thrown, pits,                                                                                       // the whole vehicle thrown / the craters dug (62_cumulative.js)
    ammoLoad: APP.ammoLoad || 'full', rounds: Object.fromEntries(TANK.modules.filter(m => m.type === 'ammo').map(m => [m.id, m.rounds])),      // the load this shot was simulated with (replays of older shots show it)
    bodyKind: sh.type === 'heat' ? 'warhead' : sh.type === 'apfsds' ? 'rod' : sh.type === 'apds' ? 'core' : 'shell',
    // the pig: no X-ray (what matters is outside: the splash, the turret, the vehicle thrown); its body is hidden once it is inside the vehicle (a slurry and a plug by then)
    pig: pigS ? { stop: !!pigS.stop, pen: !!pigS.enter, steam: pigS.steam ? { T: TofTau(pigS.steam.tau), pos: pigS.steam.pos.clone(), bay: pigS.steam.bay, E: pigS.steam.E } : null, J: pigLoad ? pigLoad.J0.length() : 0,
      hideT: pigS.first ? TofTau(pigS.first.tau) + 0.03 : null, era: pigS.era.size, turret: !!(turretBlow && turretBlow.pig) } : null,
    mega: pigS || sh.type === 'fire' || mine ? true : undefined,      // (no X-ray for the pig, a Molotov, a mine: what matters is outside)
    extFire: L.extFire ? { T: TofTau(L.extFire.tau), pos: L.extFire.pos.clone(), n: L.extFire.n.clone(), part: L.extFire.part } : null,
    fin
  };
  // what breaks on the outside (75_breakage.js): adds events, result lines, debris time.  A vented bustle cook-off adds its gas under each blow-off panel.
  const ventBlasts = vents.filter(v => !v.late).flatMap(v => v.panels.map(p => ({ T: v.T, pos: p.clone().addScaledVector(v.up, -0.16), W: 1.0, ext: true, vent: true })));     // (a jet going up: little side effect)
  // the pig's splash sheet sweeps the fittings round where it struck (as surface bursts), its steam blows out of the crew compartment / engine bay
  const pigBlasts = (pigS ? pigS.splash.map(b => ({ T: TofTau(b.tau), pos: b.pos, W: b.W, ext: true })).concat(pigS.steam ? [{ T: TofTau(pigS.steam.tau), pos: pigS.steam.pos, W: pigS.steam.W, ext: false }] : []) : [])
    .concat(L.extFire && L.extFire.part !== 'ground' ? [{ T: TofTau(L.extFire.tau) + 0.6, pos: L.extFire.pos, W: 0.05, ext: true, burn: true }] : []);      // (the Molotov's flames hole and char the rubber, canvas and netting right round them)
  brPlanShot(rep, L.blast.filter(b => !b.pig).map(b => ({ T: TofTau(b.tau), pos: b.pos, W: b.W, ext: b.ext })).concat(ventBlasts, pigBlasts));
  rep.vents = vents.map(v => ({ T: v.T, id: v.mod.id, pos: v.pos.clone() }));
  if (rep.near && rep.result.headline === '近失弹 · 无毁伤' && rep.brk && rep.brk.stages.length) { rep.result.headline = '近失弹 · 有毁伤'; rep.result.tone = 'pen'; }    // what the blast and the splinters did to the fittings and the tracks counts
  return rep;
}

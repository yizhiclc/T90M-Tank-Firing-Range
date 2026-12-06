// Cumulative damage + near misses (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/cumulative_eval.js --timeout 580)
// 1. two rounds on the same spot: the first fails on the plate, its crater lets the second through (and the hover analysis shows the weakened plate)
// 2. a round through an existing hole: HE-FRAG cannot penetrate the turret side alone, through the hole an APFSDS left it bursts inside
// 3. crew / modules / ammunition carry over: the next shot's timelines start from the last shot's end state, a rack that cooked off is empty
// 4. a turret blown off stays on the ground: the next shot is simulated against the hull only and its replay keeps the turret where it lies
// 5. near misses: FAB-250 dropped beside the hull at increasing distances (damage falls off), HE-FRAG close by, an APFSDS into the ground (no damage)
// 6. repair resets everything; with 累积毁伤 off two identical rounds do the same; no shader program is compiled by any of it after the warm-up
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, r = A.APP.renderer, V3 = A.THREE.Vector3, out = [], errs = [];
  const frame = () => new Promise(res => requestAnimationFrame(res));
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  for (let i = 0; i < 120 && !A.APP.warmMs; i++) await new Promise(res => setTimeout(res, 250));
  await frames(6);
  const known = new Set(r.info.programs.map(q => q.cacheKey));
  const newProgs = (label) => { let n = 0; for (const q of r.info.programs) if (!known.has(q.cacheKey)) { known.add(q.cacheKey); n++; } if (n) { errs.push(label + ': ' + n + ' new shader programs'); out.push('   ' + label + ': ' + n + ' NEW programs'); } };
  const aim = (solid, off, from) => { const s = A.TANK.solidById[solid], f = s.part === 'turret' ? A.TANK.turret : A.TANK.hull; const at = f.localToWorld(s.bounds.getCenter(new V3()).add(new V3(...off))), o = new V3(...from); return { o, d: at.sub(o).normalize() }; };
  const fire = async (idx, a, seed, range = 500) => { A.selectShell(idx); A.APP.range = range; A.fireShot(a.o.clone(), a.d.clone(), { seed }); R.playing = true; await frames(24); return R.rep; };
  const fresh = async () => { A.closeReplay(); A.afRepair(); await frames(3); };
  const crewOf = (rep) => A.TANK.modules.filter(m => m.type === 'crew').map(m => (rep.fin[m.id].dead ? 'D' : rep.fin[m.id].wounded ? 'w' : 'o')).join('');
  const sum = (rep) => `${rep.result.headline}${rep.outcome === 'near' ? ' @' + rep.near.dist.toFixed(1) + 'm' : ''} · crew ${crewOf(rep)} · fittings ${(rep.brk && rep.brk.stages.length) || 0} · marks ${rep.decals.length}`;
  A.setCumulative(true); await fresh();

  /* 1) same spot: search (fixed seed) for a line, a kinetic round and a range where it fails on a main plate with 62-84 % of the needed penetration */
  {
    let pick = null, a = null, s0 = 777;
    const rnd = () => (s0 = (s0 * 1664525 + 1013904223) >>> 0) / 4294967296;
    A.TANK.root.updateMatrixWorld(true); const bb = new A.THREE.Box3().setFromObject(A.TANK.hull), c = bb.getCenter(new V3());
    for (let k = 0; k < 2500 && !pick; k++) {   // 400 used to be enough: the first hit was the old vertical flank-box face (gone since the 2026-12-06 "<" fronts)
      const az = rnd() * Math.PI * 2, el = rnd() * 0.5 - 0.05, o = new V3(c.x + 14 * Math.sin(az) * Math.cos(el), c.y + 14 * Math.sin(el), c.z + 14 * Math.cos(az) * Math.cos(el));
      const tg = new V3(bb.min.x + rnd() * (bb.max.x - bb.min.x), bb.min.y + rnd() * (bb.max.y - bb.min.y), bb.min.z + rnd() * (bb.max.z - bb.min.z)), d = tg.sub(o).normalize();
      for (const idx of [0, 1, 2, 3]) for (let rg = 0; rg <= 3000 && !pick; rg += 250) {
        const e = A.analyzeRay(o, d, A.SHELLS[idx], rg);
        if (e && !e.era && e.pr < 0.05 && e.solid.kind !== 'soft' && e.solid.type !== 'thin' && e.dist < 15 && e.pen / e.req > 0.62 && e.pen / e.req < 0.84) { pick = { idx, rg, ratio: e.pen / e.req, req: e.req, cn: e.solid.cn }; a = { o, d }; }
      }
    }
    if (!pick) { out.push('1) no line found where a kinetic round fails with 62-84 % - skipped'); errs.push('1) no test line found'); }
    else {
      const r1 = await fire(pick.idx, a, 101, pick.rg);
      const e2 = A.analyzeRay(a.o, a.d, A.SHELLS[pick.idx], pick.rg);
      const r2 = await fire(pick.idx, a, 102, pick.rg);
      out.push(`1) ${A.SHELLS[pick.idx].short} @ ${pick.rg} m on ${pick.cn} (pen/req ${pick.ratio.toFixed(2)}): first ${r1.outcome}, hover after it req ${Math.round(pick.req)} -> ${Math.round(e2.req)} mm (${e2.scar ? e2.scar.kind : 'no scar'}), second ${r2.outcome} (${r2.events.some(e => e.kind === 'scar') ? 'scar event' : 'no scar event'})`);
      if (r1.outcome !== 'noPen' && r1.outcome !== 'partial') errs.push('1) the first round was meant to fail: ' + r1.outcome);
      else { if (!e2.scar || e2.req >= pick.req * 0.9) errs.push('1) hover does not show the crater'); if (r2.outcome !== 'pen') errs.push('1) the second round on the crater did not penetrate: ' + r2.outcome); }
    }
  }
  newProgs('same spot');

  /* 2) HE-FRAG through the hole of an APFSDS */
  await fresh();
  {
    const a = aim('tu_wall_up_L', [0, -0.05, 0.25], [14, 2.1, 0.4]);
    const he0 = A.analyzeRay(a.o, a.d, A.SHELLS[6], 500);
    const r1 = await fire(3, a, 31);
    const r2 = await fire(6, a, 32);
    const sc = r2.events.find(e => e.kind === 'scar');
    out.push(`2) APFSDS then HE-FRAG on the same line: ${r1.outcome} / ${r2.outcome}; HE alone would need ${he0 ? Math.round(he0.req) : '?'} mm, has ${he0 ? Math.round(he0.pen) : '?'}; ${sc ? sc.text : 'no scar event'}; ${sum(r2)}`);
    if (r1.outcome === 'pen' && r2.outcome !== 'pen') errs.push('2) HE did not go through the existing hole: ' + r2.outcome);
  }
  newProgs('through the hole');

  /* 3) crew / modules / ammunition carry over (hull side, a few rounds) */
  await fresh();
  {
    const a = aim('hl_side_L', [0, 0.1, 0.4], [16, 1.3, 0.6]), b = aim('hl_side_L', [0, 0.25, -0.6], [16, 1.6, -1.0]);
    const reps = [await fire(3, a, 12), await fire(4, b, 6), await fire(3, b, 14)];
    let ok = true;
    for (let i = 1; i < reps.length; i++) for (const m of A.TANK.modules) {
      const t0 = reps[i].timelines[m.id][0], f = reps[i - 1].fin[m.id];
      const deadBefore = !!(f.dead || f.destroyed || f.det || (m.type === 'ammo' && f.fire));
      if (!!t0.dead !== deadBefore) { ok = false; errs.push(`3) shot ${i + 1}: ${m.id} starts ${t0.dead ? 'dead' : 'alive'} but ended ${deadBefore ? 'dead' : 'alive'}`); }
      if (m.type === 'ammo' && deadBefore && reps[i].rounds[m.id] !== 0) { ok = false; errs.push('3) ' + m.id + ' cooked off but still has rounds'); }
    }
    const last = reps[reps.length - 1];
    out.push(`3) three rounds on the hull side: ${reps.map(sum).join(' | ')}; carried over ${ok ? 'OK' : 'WRONG'}; state: ${A.vsText(A.vsSummary())}`);
    if (last.result.wasDestroyed && /击毁/.test(last.result.headline) && last.result.killNow) errs.push('3) a destroyed vehicle was destroyed again');
  }
  newProgs('carry over');

  /* 4) turret blown off stays off */
  await fresh();
  {
    const a = aim('hl_side_L', [0, 0.1, 0.4], [12, 7, 1.5]);
    const r1 = await fire(3, a, 9);
    if (!r1.turretBlow) out.push('4) the reference shot did not toss the turret this time (' + r1.result.headline + ') - skipped');
    else {
      const r2 = await fire(3, aim('hl_side_L', [0, 0.25, -0.6], [16, 1.6, -1.0]), 14);
      const tp = A.TANK.turret.position.clone(), tb = r1.turretBlow, want = new V3(tb.vLat.x * tb.tl, 0, tb.vLat.z * tb.tl);
      const off = Math.hypot(tp.x - want.x, (tp.z - A.TK.RZ) - want.z);
      const turretHit = r2.dmg.some(d => d.S && d.S.part !== 'hull');
      out.push(`4) turret tossed by shot 1; shot 2: ${sum(r2)} · pre.turret ${!!r2.pre.turret} · TANK.blown ${A.TANK.blown} · turret ${off.toFixed(2)} m from where it landed · turret plates hit ${turretHit}`);
      if (!r2.pre.turret || !A.TANK.blown || off > 0.05 || turretHit || r2.turretBlow) errs.push('4) the blown-off turret did not stay where it landed');
    }
  }
  newProgs('turret');

  /* 5) near misses */
  const nearShot = async (idx, x, z, seed, label) => {
    await fresh();
    const tgt = new V3(x, A.vsGroundHit(new V3(x, 20, z), new V3(0, -1, 0)).p.y, z);
    const o = new V3(x + Math.sign(x) * 5, 9, z + 7), d = tgt.clone().sub(o).normalize();
    const c0 = A.VS.craters.length, rep = await fire(idx, { o, d }, seed);
    out.push(`5) ${label}: ${rep.outcome === 'near' ? sum(rep) : 'NOT a near miss: ' + rep.outcome + ' ' + rep.result.headline}; craters +${A.VS.craters.length - c0}`);
    return rep;
  };
  {
    const fab = [];
    for (const dx of [2.5, 6, 12, 25]) fab.push(await nearShot(11, 1.9 + dx, 0.4, 7, 'FAB-250 ' + dx + ' m beside the hull'));
    const score = (rep) => (rep.brk ? rep.brk.stages.length : 0) + 6 * A.TANK.modules.filter(m => m.type === 'crew' && (rep.fin[m.id].dead || rep.fin[m.id].wounded)).length;
    if (fab.some(rp => rp.outcome !== 'near')) errs.push('5) a FAB-250 beside the hull was not a near miss');
    else if (!(score(fab[0]) > score(fab[3]) && score(fab[0]) > 0)) errs.push('5) FAB-250 near-miss damage does not fall off with distance');
    const he = await nearShot(6, 1.9 + 2, 0.6, 3, 'HE-FRAG 2 m beside the hull');
    const ke = await nearShot(3, 1.9 + 3, 0.6, 3, 'APFSDS 3 m beside the hull');
    if (he.outcome !== 'near' || ke.outcome !== 'near') errs.push('5) HE / APFSDS beside the hull were not near misses');
    if (ke.outcome === 'near' && ((ke.brk && ke.brk.stages.length) || A.TANK.modules.some(m => ke.fin[m.id].hit))) errs.push('5) a kinetic round in the ground did damage');
    if (A.VS.craters.length !== 0) errs.push('5) a kinetic round left a crater');
  }
  newProgs('near misses');

  /* 6) repair, cumulative off */
  {
    const a = aim('hl_side_L', [0, 0.1, 0.4], [16, 1.3, 0.6]);
    await fresh(); await fire(3, a, 12); await fire(11, aim('tu_roof_b', [0.5, 0, 0], [6, 9, 6]), 7);
    A.closeReplay(); await frames(2);
    const before = A.vsSummary(); A.afRepair(); await frames(3); const after = A.vsSummary();
    const rounds = A.TANK.modules.filter(m => m.type === 'ammo').every(m => m.rounds > 0 || A.APP.ammoLoad !== 'full');
    out.push(`6) repair: ${A.vsText(before)} -> shots ${after.shots}, crew ${after.alive}/${after.total}, scars ${A.VS.scars.length}, craters ${A.VS.craters.length}, turret ${A.TANK.blown ? 'off' : 'on'}, racks ${rounds ? 'full' : 'EMPTY'}`);
    if (after.shots || A.VS.scars.length || A.VS.craters.length || A.TANK.blown || !rounds || after.alive !== after.total) errs.push('6) repair left damage behind');
    // off: nothing of the crew / module / scar state carries (ERA and fittings still do - that was always so)
    A.setCumulative(false); await frames(2);
    const x1 = await fire(3, a, 12), x2 = await fire(3, a, 12);
    const crewT0 = A.TANK.modules.filter(m => m.type === 'crew').map(m => x2.timelines[m.id][0].dead ? 'D' : 'o').join('');
    out.push(`6) 累积毁伤 off: APFSDS twice on the same spot -> ${sum(x1)} | ${sum(x2)}; 2nd starts with crew ${crewT0}, scar events ${x2.events.filter(e => e.kind === 'scar').length}, VS.shots ${A.VS.shots}`);
    if (crewT0.includes('D') || x2.events.some(e => e.kind === 'scar') || A.VS.shots) errs.push('6) with cumulative damage off the damage still carried over');
    A.setCumulative(true); A.closeReplay(); A.afRepair();
  }
  newProgs('repair / off');
  console.error('CUMULATIVE\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
})()

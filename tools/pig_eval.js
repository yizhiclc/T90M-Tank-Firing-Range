// The pig (SHELLS index 14: 300 kg at 2 km/s; run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/pig_eval.js --timeout 580)
// Fires it at the turret cheek, the glacis, the hull side behind the skirts, the turret side, the hull roof, the engine deck, the hull rear and the ground beside
// the vehicle, and prints what happened (outcome, the impulse it left, the reactive tiles it set off, the steam inside, the turret, the throw, the crew, the hole / dish
// built in the plate).
// Expected (60_ballistics.js pigPunch: ~325 mm square on, ~103 mm at the 68 deg glacis):
//   cheek / glacis: not punched (outcome noPen / partial), a dish crater 3-17 cm deep, reactive tiles fired, the vehicle shoved; the cheek hit tears the turret off
//   its ring (~30 m/s) - the turret crew dies with it;
//   hull side / turret side / roof / deck / rear: punched (pen), a hole >= 0.95 x the pig's 0.56 m where the plate has one built, steam inside: every crew member
//   dies when it gets into the crew compartment, the engine is wrecked when it gets into the engine bay;
//   ground: a near miss with a crater; no errors, no new shader program after the first shot.
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, r = A.APP.renderer, V3 = A.THREE.Vector3, out = [], errs = [];
  const frame = () => new Promise(res => requestAnimationFrame(res));
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  for (let i = 0; i < 120 && !A.APP.warmMs; i++) await new Promise(res => setTimeout(res, 250));
  for (let i = 0; i < 40; i++) await frame();
  const known = new Set(r.info.programs.map(q => q.cacheKey));
  const PIG = A.SHELLS.findIndex(s => s.id === 'pig');
  if (PIG !== 14) errs.push('the pig is at index ' + PIG + ' (expected 14: 0-13 keep their indices)');
  const aimAt = (solid, off, from) => { const s = A.TANK.solidById[solid]; if (!s) { errs.push('no solid ' + solid); return null; } const f = s.part === 'turret' ? A.TANK.turret : s.part === 'gun' ? A.TANK.gun : A.TANK.hull; const at = f.localToWorld(s.bounds.getCenter(new V3()).add(new V3(...off))), o = at.clone().add(new V3(...from)); return { o, d: at.clone().sub(o).normalize() }; };
  const fire = async (tk, seed) => {
    A.closeReplay(); A.afRepair(); await frames(3); A.selectShell(PIG); A.APP.range = 500;
    const a = aimAt(...tk); if (!a) return null;                       // (aimed after the repair: the turret of the last shot may lie on the floor)
    A.fireShot(a.o.clone(), a.d.clone(), { seed, raw: true }); R.playing = false; await frames(2);
    for (const T of [0.6, 1.1, R.rep.T_imp + 0.05, R.rep.T_imp + 0.6, R.rep.T_imp + 2]) { A.seekReplay(Math.min(T, R.rep.T_total)); await frames(2); }      // (the flying pig, the splash, the aftermath: everything that may compile something)
    A.seekReplay(R.rep.T_total); await frames(3); return R.rep;
  };
  const T = {
    cheek: ['tu_wing1_L', [0, 0, 0], [3.5, 0.4, 18]], glacis: ['hl_glacis', [0.3, 0, 0], [0.6, 0.5, 18]], side: ['hl_side_L', [0, 0.1, 0.4], [16, 0.25, 0]],
    tside: ['tu_wall_up_L', [0, 0, 0], [16, 0.4, -0.8]], roof: ['hl_roof_f', [1.15, 0, 0.12], [1.5, 9, 3.0]], deck: ['hl_deck', [0.55, 0, -0.3], [1.0, 9, -2.0]],
    rear: ['hl_rear_u', [0.3, 0, 0], [0.6, 0.4, -16]]
  };
  const crewIds = A.TANK.modules.filter(m => m.type === 'crew').map(m => m.id);
  let first = true, nPen = 0;
  for (const k of Object.keys(T)) {
    let rep; try { rep = await fire(T[k], 77); } catch (e) { errs.push(k + ': ' + (e && e.stack || e)); continue; }
    if (!rep) continue;
    if (first) { first = false; const np = r.info.programs.filter(q => !known.has(q.cacheKey)).length; if (np) errs.push('first pig shot compiled ' + np + ' programs'); }
    const p = rep.pig || {}, th = rep.throw, tb = rep.turretBlow, fin = rep.fin, dead = crewIds.filter(id => fin[id] && fin[id].dead).length, dg = rep._dg || {};
    const hole = (dg.patches || []).find(q => q.kind === 'pen') || ((dg.bores || [])[0] || {}).P, crat = (dg.patches || []).find(q => q.kind === 'stop' || q.kind === 'crater' || q.kind === 'dish'), kinds = (dg.patches || []).map(q => q.kind + (q.mode === 'cut' ? '/cut' : '')).join(',') || '-';
    const holeD = hole ? Math.round(2080 * (hole.rin || 0)) || Math.round(2000 * (hole.rho || 0)) : 0;
    out.push(`${k}: ${rep.outcome} / ${rep.result.headline} | J ${(p.J / 1e5).toFixed(1)}e5 N s | patches ${kinds} | era ${p.era} | steam ${p.steam ? Math.round(p.steam.E / 1e6) + ' MJ' + (p.steam.bay ? ' (bay)' : '') : '-'}`
      + ` | turret ${tb ? (tb.pig ? 'knocked off ' + (tb.v0 || 0).toFixed(0) + ' m/s' : tb.steam ? 'lifted by steam' : 'blown') + ' ' + Math.hypot(tb.vLat.x, tb.vLat.z).toFixed(1) + ' m/s x ' + tb.tl.toFixed(2) + ' s' : '-'}`
      + ` | throw ${th ? th.kind + ' shift ' + th.shift.toFixed(1) + ' m tilt ' + Math.round(th.tilt) + ' rise ' + th.rise.toFixed(2) : '-'} | crew dead ${dead}/${crewIds.length}`
      + ` | hole ${holeD ? holeD + ' mm' : '-'} | dish ${crat ? Math.round((crat.depth || 0) * 1000) + ' mm r ' + (crat.rc || 0).toFixed(2) : '-'} | T ${rep.T_total.toFixed(1)}`);
    out.push('   ' + rep.events.filter(e => ['impact', 'era', 'noPen', 'pen', 'plug', 'burst', 'dish', 'turretBlow', 'throw', 'detonate', 'barrel'].includes(e.kind)).map(e => e.T.toFixed(2) + ' ' + e.text).slice(0, 9).join('\n   '));
    out.push('   result: ' + rep.result.lines.join(' / '));
    if (k === 'cheek' || k === 'glacis') {
      if (rep.outcome === 'pen') errs.push(k + ': the pig punched through (' + rep.result.lines[0] + ')');
      if (!p.era) errs.push(k + ': no reactive tile fired');
      if (!th && !(tb && tb.pig)) errs.push(k + ': the vehicle did not move');
    } else {
      if (rep.outcome !== 'pen') errs.push(k + ': not punched (' + rep.outcome + ')');
      else nPen++;
      if (hole && holeD < 0.95 * 560) errs.push(k + ': hole ' + holeD + ' mm < 0.95 x 560');
      if (p.steam && !p.steam.bay && dead < crewIds.length) errs.push(k + ': steam in the crew compartment, but ' + (crewIds.length - dead) + ' crew alive');
      if (p.steam && p.steam.bay && !(fin.engine && (fin.engine.destroyed || fin.engine.damaged))) errs.push(k + ': steam in the engine bay, engine intact');
    }
    if (k === 'cheek' && !(tb && tb.pig)) errs.push('cheek: the turret stayed on its ring');
  }
  // the ground 4 m beside the vehicle
  { A.closeReplay(); A.afRepair(); await frames(3); A.selectShell(PIG);
    const g = A.TANK.hull.localToWorld(new V3(5.6, 0, 0.5)); g.y = 0.12; const o = g.clone().add(new V3(14, 5, 2)), d = g.clone().sub(o).normalize();
    A.fireShot(o, d, { seed: 9, raw: true }); R.playing = false; A.seekReplay(R.rep.T_total); await frames(3); const rep = R.rep;
    out.push(`ground: ${rep.outcome} / ${rep.result.headline} | pits ${(rep.pits || []).map(c => 'R ' + c.R.toFixed(1) + ' D ' + c.D.toFixed(2)).join(', ') || '-'} | throw ${rep.throw ? rep.throw.kind + ' ' + rep.throw.shift.toFixed(1) + ' m' : '-'} | broken ${(rep.brk && rep.brk.stages.length) || 0}`);
    if (rep.outcome !== 'near') errs.push('ground: outcome ' + rep.outcome); if (!(rep.pits || []).length) errs.push('ground: no crater');
  }
  if (nPen < 4) errs.push('only ' + nPen + ' of the thin-armour shots punched through');
  const np = r.info.programs.filter(q => !known.has(q.cacheKey)).length; if (np) errs.push(np + ' new shader programs in all');
  A.closeReplay(); A.afRepair();
  console.error('PIG\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
  return { errors: errs };
})();

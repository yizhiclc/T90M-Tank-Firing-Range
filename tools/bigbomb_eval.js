// Heavy bombs (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/bigbomb_eval.js --timeout 580)
// 1. FAB-1000 against the hull side and 1.5 m beside it: the vehicle is overturned (side / roof), a crater is dug, the crew dies
// 2. FAB-1000 6 m beside: shoved / rocked, not overturned; 25 m: not moved;  FAB-250 1 m beside: not overturned;  6 m beside on the range: a soil crater
// 3. FAB-1000 through the turret roof: the internal blast throws the turret off, hull plates bulge outward (dish records with a negative depth)
// 4. a turret thrown off by its ammunition after the blast moved the hull: it leaves from where the hull is (launch frame), lands clear of it and stays there
// 5. the overturned wreck persists (VS.pose), the next shot is simulated against it; repair stands it up again; no shader program is compiled by any of it
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, r = A.APP.renderer, V3 = A.THREE.Vector3, out = [], errs = [];
  const frame = () => new Promise(res => requestAnimationFrame(res));
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  for (let i = 0; i < 120 && !A.APP.warmMs; i++) await new Promise(res => setTimeout(res, 250));
  const known = new Set(r.info.programs.map(q => q.cacheKey));
  const newProgs = (tag) => { const n = r.info.programs.filter(q => !known.has(q.cacheKey)).length; if (n) { errs.push(tag + ': ' + n + ' new shader programs'); for (const q of r.info.programs) known.add(q.cacheKey); } };
  const aim = (solid, off, from) => { const s = A.TANK.solidById[solid], f = s.part === 'turret' ? A.TANK.turret : A.TANK.hull; const at = f.localToWorld(s.bounds.getCenter(new V3()).add(new V3(...off))), o = new V3(...from); return { o, d: at.sub(o).normalize() }; };
  const ground = (x, z, from) => { const tgt = new V3(x, A.vsGroundHit(new V3(x, 20, z), new V3(0, -1, 0)).p.y, z), o = new V3(...from); return { o, d: tgt.clone().sub(o).normalize() }; };
  const crew = (rep) => A.TANK.modules.filter(m => m.type === 'crew').map(m => (rep.fin[m.id].dead ? 'D' : rep.fin[m.id].wounded ? 'w' : 'o')).join('');
  const fire = async (shell, a, seed, raw, fresh = true) => {
    if (fresh) { A.closeReplay(); A.afRepair(); await frames(3); }
    A.selectShell(shell); A.APP.range = 500; A.fireShot(a.o.clone(), a.d.clone(), { seed, raw: !!raw }); R.playing = false; await frames(3);
    return R.rep;
  };
  const desc = (rep) => { const th = rep.throw; return `${rep.outcome} · ${rep.result.headline} | crew ${crew(rep)} | ${th ? th.kind + ' tilt ' + Math.round(th.tilt) + '° shift ' + th.shift.toFixed(1) + ' m rise ' + th.rise.toFixed(1) + ' m' : 'not moved'} | pits ${(rep.pits || []).map(p => 'R' + p.R.toFixed(1) + ' D' + p.D.toFixed(1) + (p.soft ? ' soil' : ' conc')).join(',') || '-'} | turret ${rep.turretBlow ? (rep.turretBlow.blast ? 'blown off by the blast' : 'cook-off') : 'on'}`; };
  const over = (rep) => !!(rep.throw && (rep.throw.kind === 'side' || rep.throw.kind === 'roof'));

  // 1) overturned
  { const rep = await fire(13, aim('hl_side_L', [0, 0.25, 0.4], [10, 3.5, 0.6]), 7, true); out.push('1) FAB-1000 on the hull side: ' + desc(rep));
    if (!over(rep)) errs.push('1) a FAB-1000 against the hull side did not overturn the vehicle'); if (!(rep.pits || []).length) errs.push('1) no crater'); if (crew(rep) !== 'DDD') errs.push('1) crew survived a FAB-1000 contact burst'); }
  { const rep = await fire(13, ground(3.4, 0.4, [8.4, 9, 7]), 7); out.push('1) FAB-1000 1.5 m beside: ' + desc(rep));
    // (when the ammunition goes off before the hull is over, the turret leaves and the same charge pushes the hull back down: lifted and shoved, not overturned)
    if (!over(rep) && !(rep.throw && rep.throw.rise >= 0.5 && rep.turretBlow)) errs.push('1) a FAB-1000 1.5 m beside neither overturned the vehicle nor threw it up and its turret off'); }
  newProgs('1');
  // 2) falls off with distance
  { const rep = await fire(13, ground(7.9, 0.4, [12.9, 9, 7]), 7); out.push('2) FAB-1000 6 m beside: ' + desc(rep)); if (over(rep)) errs.push('2) overturned by a FAB-1000 6 m away'); }
  { const rep = await fire(13, ground(26.9, 0.4, [31.9, 9, 7]), 7); out.push('2) FAB-1000 25 m beside: ' + desc(rep)); if (rep.throw && rep.throw.kind !== 'rock') errs.push('2) moved by a FAB-1000 25 m away'); }
  { const rep = await fire(11, ground(2.9, 0.4, [7.9, 9, 7]), 7); out.push('2) FAB-250 1 m beside: ' + desc(rep)); if (over(rep)) errs.push('2) overturned by a FAB-250'); }
  { await A.inspect({ venue: 'range', frames: 3 }); const rep = await fire(13, ground(7.9, 0.4, [12.9, 9, 7]), 7); out.push('2) range, FAB-1000 6 m beside: ' + desc(rep));
    const p = (rep.pits || [])[0]; if (!p || !p.soft || p.R < 4) errs.push('2) no soil crater of ~4.8 m radius on the range');
    A.closeReplay(); A.afRepair(); await A.inspect({ venue: 'hangar', frames: 3 }); }
  newProgs('2');
  // 3) through the roof
  { const rep = await fire(13, aim('tu_roof_b', [0.5, 0, 0], [6, 9, 6]), 7); const bul = rep.dmg.filter(d => d.kind === 'dish' && d.D < 0 && !d.back).length, gone = rep.dmg.filter(d => d.kind === 'gone').length;
    out.push('3) FAB-1000 through the turret roof: ' + desc(rep) + ' | ' + bul + ' plates bulged outward, ' + gone + ' blown away');
    if (!rep.turretBlow || !rep.turretBlow.blast) errs.push('3) the internal blast did not throw the turret off'); if (bul < 2 || bul + gone < 5) errs.push('3) the internal blast bulged ' + bul + ' / blew away ' + gone + ' plates'); }
  newProgs('3');
  // 4) turret launched from a moved hull
  { const rep = await fire(13, ground(4.4, 0.4, [9.4, 9, 7]), 16), tb = rep.turretBlow; out.push('4) FAB-1000 2.5 m beside (seed 16): ' + desc(rep) + (tb ? ' | launch frame ' + !!tb.Fm + ', flies ' + (tb.vLat.length() * tb.tl).toFixed(1) + ' m' : ''));
    if (!tb || !tb.Fm) errs.push('4) no turret launched from the moved hull (seed 16 at 2.5 m)');
    else {
      const at = (T) => { A.seekReplay(T); A.TANK.turret.updateWorldMatrix(true, false); return A.TANK.turret.getWorldPosition(new V3()); };
      const p0 = at(tb.T - 0.02), p1 = at(tb.T + 0.02), pe = at(rep.T_total); A.TANK.root.updateWorldMatrix(true, true); const hc = new V3(0, 0.9, 0).applyMatrix4(A.TANK.root.matrixWorld);
      if (p0.distanceTo(p1) > 0.6) errs.push('4) the turret jumps ' + p0.distanceTo(p1).toFixed(2) + ' m when it leaves the ring');
      if (Math.hypot(pe.x - hc.x, pe.z - hc.z) < 4) errs.push('4) the turret came down on the hull');
      A.closeReplay(); await frames(3); A.TANK.turret.updateWorldMatrix(true, false); const pc = A.TANK.turret.getWorldPosition(new V3());
      const r2 = await fire(3, (() => { const c = new V3(0, 1, 0).applyMatrix4(A.TANK.root.matrixWorld), o = c.clone().add(new V3(12, 2, 3)); return { o, d: c.clone().sub(o).normalize() }; })(), 3, true, false);
      const q = at(r2.T_total); A.closeReplay(); await frames(3);
      out.push(`4) turret lies ${Math.hypot(pe.x - hc.x, pe.z - hc.z).toFixed(1)} m from the hull; moved ${pc.distanceTo(pe).toFixed(3)} m on closing, ${pc.distanceTo(q).toFixed(3)} m during the next shot`);
      if (pc.distanceTo(pe) > 0.01 || pc.distanceTo(q) > 0.01) errs.push('4) the turret does not stay where it landed');
    } }
  newProgs('4');
  // 5) the wreck persists, repair
  { const rep = await fire(13, aim('hl_side_L', [0, 0.25, 0.4], [10, 3.5, 0.6]), 7, true); A.closeReplay(); await frames(3);
    A.TANK.root.updateWorldMatrix(true, false); const up = new V3(0, 1, 0).applyQuaternion(A.TANK.root.getWorldQuaternion(new A.THREE.Quaternion()));
    const c = new V3(0, 1, 0).applyMatrix4(A.TANK.root.matrixWorld), o = c.clone().add(new V3(12, 2, 3)); const r2 = await fire(3, { o, d: c.clone().sub(o).normalize() }, 3, true, false);
    out.push(`5) after the overturning shot: root up.y ${up.y.toFixed(2)} (VS.pose ${!!A.VS.pose}); APFSDS at the wreck: ${r2.outcome} · ${r2.result.headline}${r2.out.firstHit ? ' on ' + r2.out.firstHit.plate.cn : ''}`);
    if (rep.throw && rep.throw.kind === 'roof' && up.y > -0.5) errs.push('5) the wreck does not stay on its roof after the replay');
    A.closeReplay(); A.afRepair(); await frames(3); A.TANK.root.updateWorldMatrix(true, false);
    const up2 = new V3(0, 1, 0).applyQuaternion(A.TANK.root.getWorldQuaternion(new A.THREE.Quaternion())), y2 = A.TANK.root.position.y;
    out.push(`5) after repair: root up.y ${up2.y.toFixed(2)} y ${y2.toFixed(2)} · VS.pose ${A.VS.pose} · craters ${A.VS.pits.length}`);
    if (up2.y < 0.999 || Math.abs(y2 - 0.12) > 1e-3 || A.VS.pose || A.VS.pits.length) errs.push('5) repair does not stand the vehicle up again / clear the craters'); }
  newProgs('5');
  console.error('BIGBOMB\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
})()

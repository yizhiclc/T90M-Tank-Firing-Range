// Blast holes, plates blown away, plate dents (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/damage_eval.js --timeout 580)
// 1. FAB-1000 against the hull side: the 80 mm side is torn open 1.5-2.6 m across (61 breachRadius), thin plates around it are blown away (hidden from the blast on, 74 DG.gone)
// 2. FAB-1000 through the turret roof: >= 5 plates blown away (roofs, turret floor), a hull side bulges outward > 5 cm, the dented plates are rebuilt on both faces
// 3. FAB-250 on the glacis: not breached, a dent of 3-9 cm (Nurick-Martin, the composite bends on its steel faces);  1 m beside: the 80 mm side dents < 3 cm, the 20 mm belly more
// 4. a blown-away plate is disabled: a round along a line through it does not hit it;  repair brings every plate back (visible, enabled, DG.gone empty)
// 5. an iron lump that does not plug through dents the plate (no crater);  APFSDS-125 entry hole ~1.7 rod diameters (tools/holes_eval.js covers every round);  no shader program compiled by any of it
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, r = A.APP.renderer, V3 = A.THREE.Vector3, out = [], errs = [];
  const frame = () => new Promise(res => requestAnimationFrame(res));
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  for (let i = 0; i < 120 && !A.APP.warmMs; i++) await new Promise(res => setTimeout(res, 250));
  const known = new Set(r.info.programs.map(q => q.cacheKey));
  const newProgs = (tag) => { const n = r.info.programs.filter(q => !known.has(q.cacheKey)).length; if (n) { errs.push(tag + ': ' + n + ' new shader programs'); for (const q of r.info.programs) known.add(q.cacheKey); } };
  const aim = (solid, off, from) => { const s = A.TANK.solidById[solid], f = s.part === 'turret' ? A.TANK.turret : A.TANK.hull; const at = f.localToWorld(s.bounds.getCenter(new V3()).add(new V3(...off))), o = new V3(...from); return { o, d: at.sub(o).normalize() }; };
  const ground = (x, z, from) => { const tgt = new V3(x, A.vsGroundHit(new V3(x, 20, z), new V3(0, -1, 0)).p.y, z), o = new V3(...from); return { o, d: tgt.clone().sub(o).normalize() }; };
  const fire = async (shell, af, seed, raw, fresh = true) => {
    if (fresh) { A.closeReplay(); A.afRepair(); await frames(3); }
    const a = af(); A.selectShell(shell); A.APP.range = 500; A.fireShot(a.o.clone(), a.d.clone(), { seed, raw: !!raw }); R.playing = false; await frames(3);
    A.seekReplay(R.rep.T_total); await frames(3); return R.rep;
  };
  const dents = (rep, id) => rep.dmg.filter(d => d.S && d.S.id === id && ((d.kind === 'dish' && !d.back) || d.dish)).map(d => (d.kind === 'dish' ? d : d.dish).D);
  const goneOf = (rep) => rep.dmg.filter(d => d.kind === 'gone').map(d => d.S);

  // 1) FAB-1000 against the hull side
  { const rep = await fire(13, () => aim('hl_side_L', [0, 0.25, 0.4], [10, 3.5, 0.6]), 7, true), hole = rep.dmg.find(d => d.S && d.S.id === 'hl_side_L' && d.kind === 'pen'), gone = goneOf(rep);
    out.push(`1) FAB-1000 on the hull side: side hole ${hole && hole.rHole ? (2 * hole.rHole).toFixed(2) + ' m' : 'none'}, blown away ${gone.map(S => S.id).join(', ')} (hidden ${gone.filter(S => !S.mesh.visible).length})`);
    if (!hole || !hole.rHole || hole.rHole < 0.75 || hole.rHole > 1.3) errs.push('1) the 80 mm side is not torn open 1.5-2.6 m across');
    if (gone.length < 2) errs.push('1) no thin plate blown away'); if (gone.some(S => S.mesh.visible)) errs.push('1) a blown-away plate is still drawn');
    // 4) the hole in the vehicle: a round through a blown-away plate meets what is behind it; then repair
    A.closeReplay(); await frames(3);
    const G = gone.find(S => S.id.startsWith('hl_roof')) || gone[0];
    if (G) {
      G.partObj.updateWorldMatrix(true, false); const c = G.bounds.getCenter(new V3()).applyMatrix4(G.partObj.matrixWorld), n = G.planes[G.faces[0].plane].n.clone().transformDirection(G.partObj.matrixWorld);
      const hits = A.collectHits(c.clone().addScaledVector(n, 3), n.clone().negate(), 6, true);
      out.push(`4) along a line through ${G.id} (disabled ${G.disabled}): first hit ${hits.length ? hits[0].solid.id : 'nothing'}`);
      if (!G.disabled || hits.some(h => h.solid === G)) errs.push('4) the blown-away plate still stops rounds');
    }
    A.afRepair(); await frames(3);
    const back = gone.filter(S => S.mesh.visible && !S.disabled).length; out.push(`4) after repair: ${back}/${gone.length} plates back, DG.gone ${A.DG.gone.length}`);
    if (back !== gone.length || A.DG.gone.length) errs.push('4) repair does not bring the blown-away plates back'); }
  newProgs('1');
  // 2) FAB-1000 through the turret roof
  { const rep = await fire(13, () => aim('tu_roof_b', [0.5, 0, 0], [6, 9, 6]), 7), gone = goneOf(rep), bul = rep.dmg.filter(d => d.kind === 'dish' && !d.back && d.D < -0.05 && /hl_side/.test(d.S.id)), pd = (rep._dg && rep._dg.patches || []).filter(p => p.kind === 'dish').length;
    out.push(`2) FAB-1000 through the turret roof: ${gone.length} plates blown away, side bulges ${bul.map(d => d.S.id + ' +' + Math.round(-d.D * 1000) + ' mm').join(', ') || 'none'}, dish patches ${pd}`);
    if (gone.length < 5) errs.push('2) the internal blast blew away only ' + gone.length + ' plates'); if (!bul.length) errs.push('2) no hull side bulged outward > 5 cm'); if (pd < 2) errs.push('2) the bulges were not built'); }
  newProgs('2');
  // 3) FAB-250 on the glacis, beside the hull
  { const rep = await fire(11, () => aim('hl_glacis', [0.25, 0, 0], [1.3, 2.4, 10]), 7, true), d = dents(rep, 'hl_glacis'), pen = rep.dmg.some(x => x.S && x.S.id === 'hl_glacis' && x.kind === 'pen');
    out.push(`3) FAB-250 on the glacis: ${pen ? 'BREACHED' : 'held'}, dent ${d.map(x => Math.round(x * 1000) + ' mm').join(', ') || 'none'}`);
    if (pen) errs.push('3) a FAB-250 breached the 205 mm glacis'); if (!d.length || d[0] < 0.03 || d[0] > 0.09) errs.push('3) glacis dent not 3-9 cm'); }
  { const rep = await fire(11, () => ground(2.9, 0.4, [7.9, 9, 7]), 7), ds = dents(rep, 'hl_side_L'), db = dents(rep, 'hl_belly_r');
    out.push(`3) FAB-250 1 m beside: 80 mm side ${ds.map(x => Math.round(x * 1000) + ' mm').join(', ') || 'no dent'}, 20 mm belly ${db.map(x => Math.round(x * 1000) + ' mm').join(', ') || 'no dent'}`);
    if (ds.some(x => x > 0.03)) errs.push('3) the 80 mm side dented > 3 cm by a FAB-250 1 m away'); if (db.length && ds.length && db[0] <= ds[0]) errs.push('3) the thin belly dents less than the 80 mm side'); }
  newProgs('3');
  // 5) iron lump, APFSDS hole
  { const rep = await fire(12, () => aim('hl_side_L', [0, 0.25, 0.4], [10, 3.5, 0.6]), 7, true), st = rep.dmg.find(d => d.kind === 'stop' && d.dish);
    out.push(`5) iron lump that does not get through: ${rep.outcome}, ${st ? st.S.id + ' dented ' + Math.round(st.dish.D * 1000) + ' mm (R ' + st.dish.R.toFixed(2) + ')' : 'no dent'}`);
    if (rep.outcome === 'noPen' && !st) errs.push('5) the iron lump left no dent'); }
  { const rep = await fire(3, () => aim('hl_side_L', [0, 0.1, 0.4], [16, 1.3, 0.6]), 12, true), P = (rep._dg && rep._dg.patches || []).find(p => p.kind === 'pen'), rod = A.SHELLS[3].cal;
    out.push(`5) APFSDS-125 entry hole ${P ? (2080 * P.rin).toFixed(0) + ' mm = ' + (2080 * P.rin / rod).toFixed(2) + ' rod diameters' : 'not built as mesh'}`);
    if (P && (2080 * P.rin / rod < 1.5 || 2080 * P.rin / rod > 1.9)) errs.push('5) APFSDS entry hole not ~1.7 rod diameters'); }
  newProgs('5');
  A.closeReplay(); A.afRepair();
  console.error('DAMAGE\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
})()

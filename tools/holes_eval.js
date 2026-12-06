// Shot-hole size per round (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/holes_eval.js --timeout 580)
// Every armour-piercing round against the 80 mm hull side (square on), the iron lump onto the 40 mm hull roof / 20 mm engine deck / 6 mm track guard / turret roof,
// a rod, AP and the HEAT round into the 20 mm deck and the 6 mm guard: the hole really cut in the plate (74_damage_geo.js: mesh = the plate's own mesh has it, cut = a bore
// through it), its mean entrance / exit diameter against the diameter of the body that goes through (rod / core / full calibre / the lump's contact diameter; the charge
// diameter for a shaped charge).
// Expected: a body never leaves a hole smaller than itself - entrance >= 0.97 x its diameter everywhere; long rod / APDS core <= 1.9 x on thick plates and <= 2.2 x on
// thin ones (~1.7 / 1.5: the eroding head opens a crater wider than the rod); full-calibre AP and the iron lump <= 1.3 x (they plug out a disc of their own size);
// a shaped-charge jet 0.35-0.65 x the charge diameter (thick plate); the exit never smaller than the entrance (kinetic rounds); no shader program compiled.
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, r = A.APP.renderer, V3 = A.THREE.Vector3, out = [], errs = [];
  const frame = () => new Promise(res => requestAnimationFrame(res));
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  for (let i = 0; i < 120 && !A.APP.warmMs; i++) await new Promise(res => setTimeout(res, 250));
  const known = new Set(r.info.programs.map(q => q.cacheKey));
  const aimAt = (solid, off, from) => { const s = A.TANK.solidById[solid], f = s.part === 'turret' ? A.TANK.turret : A.TANK.hull; const at = f.localToWorld(s.bounds.getCenter(new V3()).add(new V3(...off))), o = at.clone().add(new V3(...from)); return { o, d: at.sub(o).normalize() }; };
  const fire = async (shell, a, seed) => { A.closeReplay(); A.afRepair(); await frames(3); A.selectShell(shell); A.APP.range = 500; A.fireShot(a.o.clone(), a.d.clone(), { seed, raw: true }); R.playing = false; await frames(3); A.seekReplay(R.rep.T_total); await frames(3); return R.rep; };
  const penD = (sh) => sh.type === 'blunt' ? sh.blunt.D * 1000 : sh.cal;
  const T = { side: ['hl_side_L', [0, 0.1, 0.4], [16, 0.25, 0]], roof: ['hl_roof_f', [1.15, 0, 0.12], [1.5, 9, 3.0]], deck: ['hl_deck', [0.55, 0, -0.3], [1.0, 9, -2.0]],
    fender: ['hl_spfl_L', [0.08, 0, -1.2], [1.2, 9, -0.6]], troof: ['tu_roof_b', [0.3, 0, 0], [1.0, 9, 1.2]] };
  const plan = [[0, 'side'], [1, 'side'], [2, 'side'], [3, 'side'], [7, 'side'], [4, 'side'], [5, 'side'], [9, 'side'], [8, 'side'],
    [12, 'roof'], [12, 'deck'], [12, 'fender'], [12, 'troof'], [0, 'deck'], [3, 'deck'], [4, 'deck'], [3, 'fender'], [3, 'troof']];
  let n = 0;
  for (const [si, tk] of plan) {
    const [id, off, from] = T[tk], sh = A.SHELLS[si], rep = await fire(si, aimAt(id, off, from), 11), dg = rep._dg || {};
    const P = (dg.patches || []).find(p => p.kind === 'pen' && p.S.id === id), B = (dg.bores || []).find(b => b.P.S.id === id), Q = P || (B && B.P), D = penD(sh);
    const lab = `${sh.short} -> ${id} (${tk})`;
    if (!Q) { out.push(`${lab}: no hole (${rep.outcome})`); continue; }
    n++;
    const ent = P ? 2080 * P.rin : 2000 * B.rho, ex = !Q.noExit ? 2000 * Q.rex : 0, k = ent / D, thin = !!Q.thin;
    out.push(`${lab}: ${P ? 'mesh' : 'cut'}${thin ? ' thin' : ''} entrance ${Math.round(ent)} mm = ${k.toFixed(2)} x ${D}${ex ? ', exit ' + Math.round(ex) + ' mm = ' + (ex / D).toFixed(2) + ' x' : ''}`);
    if (sh.type === 'heat') { if (!thin && (k < 0.35 || k > 0.65)) errs.push(lab + ': jet hole ' + k.toFixed(2) + ' x the charge'); }
    else {
      if (k < 0.97) errs.push(lab + ': hole smaller than the body (' + k.toFixed(2) + ' x)');
      const hi = sh.type === 'apfsds' || sh.type === 'apds' ? (thin ? 2.2 : 1.9) : 1.3; if (k > hi) errs.push(lab + ': hole ' + k.toFixed(2) + ' x the body (> ' + hi + ')');
    }
    if (ex && ex < ent * 0.99 && sh.type !== 'heat') errs.push(lab + ': exit smaller than the entrance');      // (a shaped charge going off on a thin plate blows a wider entrance than its jet's exit)
  }
  if (n < 14) errs.push('only ' + n + ' holes built');
  const np = r.info.programs.filter(q => !known.has(q.cacheKey)).length; if (np) errs.push(np + ' new shader programs');
  A.closeReplay(); A.afRepair();
  console.error('HOLES\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
})();

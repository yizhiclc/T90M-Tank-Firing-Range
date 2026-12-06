// The rounds of the second batch (SHELLS 15-25: M829A4 DU, HESH, FPV, RKG-3 drop, Lancet-3, SMArt 155, Krasnopol, TM-62M, Molotov, 12-pounder, trebuchet stone)
// at the spots they are meant for and the ones that stop them, each along its own line of fire (fireShot: shotRay - direct, top attack, lob, drop, mine), aimed
// after each repair.  Run:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/munitions2_eval.js --timeout 580
// Expected (errors []): DU through the turret side with its burning splinters; HESH scabs the 80 mm turret side wall, not the composite glacis, goes off on
// the skirts; FPV / Lancet / RKG-3 / SMArt / Krasnopol get through the thin roof / deck / rear, the single-stage charges die on the turret-front ERA; the mine
// under the left track breaks it; the Molotov sets the outside on fire (the engine deck may catch); the cannonball breaks a skirt and bounces off the hull;
// the stone breaks fittings and nothing else; no new shader program on the first shot of any of them.
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, r = A.APP.renderer, V3 = A.THREE.Vector3, out = [], errs = [];
  const frame = () => new Promise(res => requestAnimationFrame(res));
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  for (let i = 0; i < 120 && !A.APP.warmMs; i++) await new Promise(res => setTimeout(res, 250));
  for (let i = 0; i < 40; i++) await frame();
  const known = new Set(r.info.programs.map(q => q.cacheKey)), firstDone = new Set();
  const idx = (id) => A.SHELLS.findIndex(s => s.id === id);
  if (A.SHELLS.length !== 26 || idx('pig') !== 14 || idx('du120') !== 15 || idx('stone') !== 25) errs.push('indices moved: ' + A.SHELLS.map(s => s.id).join(','));
  const aimAt = (solid, off, from) => { const s = A.TANK.solidById[solid]; if (!s) { errs.push('no solid ' + solid); return null; } const f = s.part === 'turret' ? A.TANK.turret : s.part === 'gun' ? A.TANK.gun : A.TANK.hull; const at = f.localToWorld(s.bounds.getCenter(new V3()).add(new V3(...off))), o = at.clone().add(new V3(...from)); return { o, d: at.clone().sub(o).normalize() }; };
  const fire = async (id, tk, seed) => {
    A.closeReplay(); A.afRepair(); await frames(3); const i = idx(id); A.selectShell(i); A.APP.range = 300;
    const a = aimAt(...tk); if (!a) return null;
    const p0 = r.info.programs.length; A.fireShot(a.o, a.d, { seed }); if (!R.active) return null; R.playing = false; await frames(2);
    for (const T of [0.6, 1.1, R.rep.T_imp + 0.05, R.rep.T_imp + 0.6, R.rep.T_imp + 2]) { A.seekReplay(Math.min(T, R.rep.T_total)); await frames(2); }
    A.seekReplay(R.rep.T_total); await frames(3);
    if (!firstDone.has(id)) { firstDone.add(id); const np = r.info.programs.filter(q => !known.has(q.cacheKey)).length; if (np) errs.push(id + ' first shot: ' + np + ' new programs'); }
    return R.rep;
  };
  const crewIds = A.TANK.modules.filter(m => m.type === 'crew').map(m => m.id);
  const has = (rep, kind, re) => rep.events.some(e => e.kind === kind && (!re || re.test(e.text)));
  const summary = (rep) => { const f = rep.fin, dead = crewIds.filter(c => f[c].dead).length, wnd = crewIds.filter(c => !f[c].dead && f[c].wounded).length, br = rep.brk ? rep.brk.stages : [];
    return `${rep.outcome} / ${rep.result.headline} | crew dead ${dead} wounded ${wnd} | fires ${rep.fires.length}${rep.extFire ? ' (outside)' : ''} | ERA ${(rep.era || []).length} | fittings ${br.length}${br.some(s => s.att.kind === 'chain') ? ' + track broken' : ''} | dmg ${rep.dmg.map(d => d.kind + ':' + (d.S ? d.S.id : '-')).slice(0, 5).join(',')}`; };
  const T = {
    tside: ['tu_wall_up_L', [0, 0, 0], [16, 0.4, -0.8]], glacis: ['hl_glacis', [0.3, 0, 0], [0.6, 0.5, 18]], side: ['hl_side_L', [0, 0.1, 0.4], [16, 0.25, 0]],
    rear: ['hl_rear_u', [0.3, 0, 0], [0.6, 0.4, -16]], cheek: ['tu_wing1_L', [0, 0.25, 0.2], [4, 0.8, 14]], troof: ['tu_roof_b', [0.3, 0, 0], [1.0, 9, 1.2]],
    deck: ['hl_deck', [0.55, 0, -0.3], [1.0, 9, -2.0]], deckR: ['hl_deck', [0.2, 0, -0.7], [0.6, 5, -7]], tsideR: ['tu_wall_up_L', [0, -0.05, -0.9], [16, 0.3, -0.9]], fender: ['hl_spfl_L', [0.08, 0, -1.2], [12, 1.2, -0.6]], wheel: ['hl_side_L', [0, -0.55, 0.5], [12, 0.3, 0]]
  };
  const plan = [
    ['du120', 'tside', (rep) => { if (rep.outcome !== 'pen') return 'not through'; if (!has(rep, 'du')) return 'no burning uranium event'; }],
    ['du120', 'glacis', (rep) => { if (rep.outcome !== 'pen') return 'did not get through the glacis'; }],
    ['hesh', 'tsideR', (rep) => { if (!has(rep, 'scab')) return 'no scab on the 80 mm steel side wall'; if (rep.outcome === 'pen') return 'holed the plate'; }],
    ['hesh', 'tside', (rep) => { if (has(rep, 'scab')) return 'scabbed through the side ERA'; }],
    ['hesh', 'glacis', (rep) => { if (has(rep, 'scab')) return 'scabbed the composite glacis'; }],
    ['hesh', 'side', (rep) => { if (has(rep, 'scab')) return 'scabbed the hull side through the skirts'; }],
    ['fpv', 'rear', (rep) => { if (rep.outcome !== 'pen') return 'not through the rear'; }],
    ['fpv', 'cheek', (rep) => { if (/击毁/.test(rep.result.headline) || crewIds.some(c => rep.fin[c].dead)) return 'killed through the ERA-covered turret front'; }],
    ['rkg3', 'deck', (rep) => { if (rep.outcome !== 'pen') return 'not through the engine deck'; }],
    ['rkg3', 'troof', (rep) => { if (rep.outcome !== 'pen' && rep.outcome !== 'outer') return 'not through the turret roof (' + rep.outcome + ')'; }],
    ['lancet', 'troof', (rep) => { if (rep.outcome !== 'pen') return 'not through the turret roof'; }],
    ['lancet', 'cheek', null],
    ['smart155', 'troof', (rep) => { if (rep.outcome !== 'pen') return 'not through the turret roof'; }],
    ['smart155', 'deck', (rep) => { if (rep.outcome !== 'pen') return 'not through the engine deck'; }],
    ['krasnopol', 'troof', (rep) => { if (rep.outcome !== 'pen') return 'did not breach the roof'; }],
    ['krasnopol', 'glacis', (rep) => { if (rep.outcome === 'pen') return 'breached the glacis'; }],
    ['mine', 'wheel', (rep) => { if (rep.outcome !== 'near') return 'not a ground burst under the vehicle (' + rep.outcome + ')'; if (!(rep.brk && rep.brk.stages.some(s => s.att.kind === 'chain' || (s.att.kind === 'link' && s.lvl >= 3)))) return 'the track held'; }],
    ['molotov', 'deckR', (rep) => { if (!rep.extFire) return 'no fire'; if (rep.outcome === 'pen') return 'got through'; }],
    ['molotov', 'cheek', (rep) => { if (!rep.extFire) return 'no fire'; if (rep.fin.engine.fire) return 'set the engine on fire from the turret front'; }],
    ['ball12', 'fender', (rep) => { if (rep.outcome !== 'outer' && rep.outcome !== 'pen' && !rep.dmg.some(d => d.kind === 'pen')) return 'did not break the fender (' + rep.outcome + ')'; }],
    ['ball12', 'side', (rep) => { if (rep.outcome === 'pen') return 'got through the 80 mm side'; }],
    ['stone', 'troof', (rep) => { if (rep.outcome === 'pen') return 'got through the roof'; }]
  ];
  for (const [id, tk, check] of plan) {
    let rep; try { rep = await fire(id, T[tk], 31); } catch (e) { errs.push(id + ' ' + tk + ': ' + (e && e.stack || e)); continue; }
    if (!rep) { errs.push(id + ' ' + tk + ': no shot'); continue; }
    out.push(`${id} -> ${tk}: ${summary(rep)}`);
    out.push('   ' + rep.events.filter(e => ['impact', 'era', 'noPen', 'pen', 'burst', 'scab', 'du', 'fire', 'breach', 'detonate', 'crewKO'].includes(e.kind)).slice(0, 6).map(e => e.T.toFixed(2) + ' ' + e.text).join('\n   '));
    const bad = check && check(rep); if (bad) errs.push(id + ' -> ' + tk + ': ' + bad);
  }
  const np = r.info.programs.filter(q => !known.has(q.cacheKey)).length; if (np) errs.push(np + ' new shader programs in all');
  A.closeReplay(); A.afRepair();
  console.error('MUNITIONS2\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
  return { errors: errs };
})();

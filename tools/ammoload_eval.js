// Ammunition load test (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/ammoload_eval.js)
// For each load (full 43 / half = carousel 22 only / empty) fires the same shots (fixed seeds) at every rack - carousel, turret bustle, hull front-right,
// hull rear-left - plus a HEAT-MP into the carousel and a FAB-250 on the roof, and counts ammunition fires, cook-offs, turret blow-offs and surviving crew.
// Also checks: rounds per rack, empty racks skipped by collectHits, '空' in the module timelines, the result note, the round meshes shown / hidden, the
// left-panel selector, and one shot per load through the whole UI path.  Expected: half = only carousel hits blow up; empty = no ammunition event at all.
const A = ARMORLAB, V3 = A.THREE.Vector3, out = { racks: {}, perLoad: {}, lines: [], checks: [], errors: [] };
A.afRepair(); A.TANK.root.updateMatrixWorld(true); A.updateSolidsWorld();
const T = (o, at) => { const a = new V3(...o), d = new V3(...at).sub(a).normalize(); return { o: a, d }; };
// world frame: tank at (0, 0.12, 0) facing +Z, vehicle left = +X; turret ring plane = hull y 1.425 (world 1.545), ring centre z 0.167
const AIMS = {
  carousel: T([16, 1.0, 0.3], [0, 0.98, 0.17]),
  bustle: T([16, 1.9, -1.4], [0.4, 1.70, -1.38]),
  frontR: T([-16, 0.95, 1.62], [-0.62, 0.87, 1.62]),
  rearL: T([16, 0.98, -1.0], [0.58, 0.92, -0.99]),
};
const SHOTS = [['apfsds125', 'carousel'], ['apfsds125', 'bustle'], ['apfsds125', 'frontR'], ['apfsds125', 'rearL'], ['heat', 'carousel'], ['fab250', 'roof']];
const roofAim = () => { const s = A.TANK.solidById.tu_roof_b, at = A.TANK.turret.localToWorld(s.bounds.getCenter(new V3()).add(new V3(0.5, 0, 0))), o = new V3(6, 9, 6); return { o, d: at.sub(o).normalize() }; };
const roundMeshes = () => { const L = {}; A.APP.scene.traverse(o => { const m = /^(rounds_(am\w)|carousel_rounds):/.exec(o.name || ''); if (m) { const id = m[2] || 'amC'; (L[id] = L[id] || []).push(o.visible); } }); return L; };
for (const load of ['full', 'half', 'empty']) {
  A.setAmmoLoad(load);
  out.racks[load] = A.TANK.modules.filter(m => m.type === 'ammo').map(m => m.id + ':' + m.rounds).join(' ');
  const vis = roundMeshes(); out.checks.push(load + ' round meshes visible: ' + Object.entries(vis).map(([k, v]) => k + '=' + v.every(Boolean) + '/' + v.some(Boolean)).join(' '));
  { const r = AIMS.carousel, hs = A.collectHits(r.o, r.d, 60, false).filter(h => h.type === 'module').map(h => h.mod.id); out.checks.push(load + ' carousel ray modules: ' + [...new Set(hs)].join(',')); }
  const S = { shots: 0, ammoFires: 0, dets: 0, turretBlows: 0, crewAlive: 0, crewTotal: 0, shotsWithAmmoEvent: 0, kills: 0, notes: 0, emptyStatus: 0 };
  let seed = 4000;
  for (const [id, k] of SHOTS) for (let n = 0; n < 4; n++) {
    const sh = A.SHELLS.find(s => s.id === id), base = k === 'roof' ? roofAim() : AIMS[k], r = A.shotRay(base.o, base.d, sh);
    try {
      const rep = A.simulateShot({ o: r.o, d: r.d, shell: sh, range: 500, seed: seed++ });
      const af = rep.events.filter(e => e.kind === 'fire' && e.mod && A.TANK.moduleById[e.mod].type === 'ammo').length, dt = rep.events.filter(e => e.kind === 'detonate').length;
      S.shots++; S.ammoFires += af; S.dets += dt; S.turretBlows += rep.turretBlow ? 1 : 0; S.crewAlive += rep.result.crewAlive; S.crewTotal += rep.result.crewTotal; S.kills += rep.result.tone === 'kill' ? 1 : 0;
      if (af || dt) S.shotsWithAmmoEvent++;
      if (rep.result.lines.some(l => l.startsWith('车内弹药'))) S.notes++;
      for (const m of A.TANK.modules) if (m.type === 'ammo' && rep.timelines[m.id][0].rounds === 0) S.emptyStatus++;
      if (n === 0) out.lines.push(load + ' ' + id + '/' + k + ': ' + rep.result.headline + ' | ammo fires ' + af + ' dets ' + dt + (rep.turretBlow ? ' turret off' : '') + ' | crew ' + rep.result.crewAlive + '/' + rep.result.crewTotal + ' | ' + rep.result.lines.filter(l => /弹药|殉爆/.test(l)).join(' / '));
    } catch (e) { out.errors.push(load + ' ' + id + '/' + k + ': ' + String(e && e.stack || e).slice(0, 400)); }
  }
  out.perLoad[load] = S;
  // the whole UI path once: fire, replay seeks (module panel status), aftermath, close
  try {
    A.selectShell(3); const r = AIMS.carousel; A.fireShot(r.o, r.d, { seed: 77 }); const R = A.REPLAY, rep = R.rep; R.playing = false;
    for (const t of [0.5, rep.T_imp + 0.05, rep.T_ball, rep.T_total - 0.05]) A.seekReplay(t);
    const st = [...document.querySelectorAll('#rp-mods-body .mrow')].filter(x => /弹/.test(x.textContent)).map(x => x.textContent.replace(/\s+/g, ''));
    out.checks.push(load + ' UI panel ammo rows: ' + st.join(' | ') + ' | rep.ammoLoad ' + rep.ammoLoad);
    A.showAftermath(); for (let q = 0; q < 4; q++) A.afUpdate(0.05); A.closeReplay(); A.afRepair();
  } catch (e) { out.errors.push('ui ' + load + ': ' + String(e && e.stack || e).slice(0, 400)); try { A.closeReplay(); } catch (e2) {} }
}
// the left-panel selector drives the same setter
{ const s = document.getElementById('selAmmo'); s.value = 'half'; s.dispatchEvent(new Event('change')); out.checks.push('selector -> ' + A.APP.ammoLoad + ' ' + A.TANK.modules.filter(m => m.type === 'ammo').map(m => m.rounds).join('/'));
  s.value = 'full'; s.dispatchEvent(new Event('change')); out.checks.push('selector back -> ' + A.APP.ammoLoad + ' ' + A.TANK.modules.filter(m => m.type === 'ammo').map(m => m.rounds).join('/')); }
A.afRepair();
return out;

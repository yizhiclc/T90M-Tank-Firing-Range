// Munitions test (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/munitions_eval.js)
// Fires the Kornet, Javelin, RPG-7, Grad rocket, FAB-250 bomb and the iron lump at fixed aim points, each along ITS OWN line of fire (shotRay: direct for the
// Kornet / RPG, coming down onto the aimed point for the others), through simulateShot(), then once through the whole UI path (fireShot -> replay seek ->
// aftermath -> close).  Reports per shot: the aimed plate, the plate the munition really meets first, the outcome, the event kinds; plus any exception.
const A = ARMORLAB, V3 = A.THREE.Vector3;
if (A.afRepair) A.afRepair();
A.TANK.root.updateMatrixWorld(true); A.updateSolidsWorld();
// world frame: the tank stands at (0, 0.12, 0) facing +Z, vehicle left = +X.  The camera ray of an aim goes from `from` (world) to the centre of `solid`
// shifted by `off` (in that solid's own hull / turret / gun frame).
const AIMS = {
  glacis: { from: [6, 3.4, 16], solid: 'hl_glacis', off: [0.55, 0, 0] },
  turretFront: { from: [4, 2.8, 15], solid: 'tu_wing1_L', off: [0, 0.1, 0.05] },
  turretRoof: { from: [6, 9, 6], solid: 'tu_roof_b', off: [0.5, 0, 0] },
  engineDeck: { from: [-3, 8, -13], solid: 'hl_deck', off: [-0.45, 0, -0.1], yaw: 90 },        // turret turned to the left: the bustle no longer covers the deck
  hullSide: { from: [16, 1.3, 0.6], solid: 'hl_side_L', off: [0, 0.1, 0.4] },
  turretSide: { from: [16, 2.3, -1.0], solid: 'tu_wall_up_L', off: [0, 0, 0.3] },
  rear: { from: [1.5, 2.0, -16], solid: 'hl_rear_u', off: [0.3, 0, 0] },
};
const PLAN = {
  tandem: ['glacis', 'turretFront', 'hullSide', 'turretSide'],
  javelin: ['turretRoof', 'engineDeck', 'glacis', 'turretFront'],
  rpg7: ['glacis', 'hullSide', 'rear', 'turretSide'],
  grad: ['turretRoof', 'engineDeck', 'glacis', 'turretFront'],
  fab250: ['turretRoof', 'engineDeck', 'glacis', 'hullSide'],
  iron: ['turretRoof', 'engineDeck', 'glacis', 'turretFront'],
};
const out = { shots: [], errors: [], ui: [] };
const frameOf = (s) => s.part === 'turret' ? A.TANK.turret : s.part === 'gun' ? A.TANK.gun : A.TANK.hull;
const pose = async (yaw) => { await A.inspect({ turretYaw: yaw || 0, frames: 2 }); A.TANK.root.updateMatrixWorld(true); A.updateSolidsWorld(); };
const ray = (k) => {
  const a = AIMS[k], s = A.TANK.solidById[a.solid], c = s.bounds.getCenter(new V3()).add(new V3(...a.off));
  const at = frameOf(s).localToWorld(c), o = new V3(...a.from), d = at.sub(o).normalize(); return { o, d };
};
const firstSolid = (o, d) => { const h = A.collectHits(o, d, 400, true)[0]; return h ? h.solid.id : '-'; };
let seed = 101;
for (const id in PLAN) {
  const sh = A.SHELLS.find(s => s.id === id); A.APP.shell = sh; A.APP.range = 300;
  for (const k of PLAN[id]) {
    await pose(AIMS[k].yaw);
    const { o, d } = ray(k), r = A.shotRay(o, d, sh);
    if (!r) { out.errors.push(id + '/' + k + ': no aim'); continue; }
    try {
      const rep = A.simulateShot({ o: r.o, d: r.d, shell: sh, range: A.APP.range, seed: seed++ });
      const kinds = {}; for (const e of rep.events) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
      const pen = rep.events.filter(e => e.kind === 'pen').length, noPen = rep.events.filter(e => e.kind === 'noPen').length;
      out.shots.push(`${id}/${k}: aim ${firstSolid(o, d)} -> hit ${firstSolid(r.o, r.d)} dive ${Math.round(Math.asin(-r.d.y) / Math.PI * 180)}° | ${rep.outcome} · ${rep.result.tone} · ${rep.result.headline} | crew ${rep.result.crewAlive}/${rep.result.crewTotal} | pen ${pen} noPen ${noPen} burst ${kinds.burst || 0} era ${kinds.era || 0} attach ${kinds.attach || 0} det ${kinds.detonate || 0} fire ${kinds.fire || 0} | T ${rep.T_total.toFixed(1)}`);
      if (!isFinite(rep.T_total) || rep.T_total <= 0) out.errors.push(id + '/' + k + ': bad T_total');
    } catch (e) { out.errors.push(id + '/' + k + ': ' + String(e && e.stack || e).slice(0, 500)); }
  }
}
// the whole UI path for each munition: hover analysis, fireShot (shotRay inside), replay frames, aftermath, close
for (const id in PLAN) {
  const i = A.SHELLS.findIndex(s => s.id === id), k = PLAN[id][0];
  try {
    A.afRepair(); await pose(AIMS[k].yaw);                                 // the previous shot may have left a wreck (turret blown off)
    A.selectShell(i); const { o, d } = ray(k); const r = A.shotRay(o, d, A.SHELLS[i]);
    const e = A.analyzeRay(r.o, r.d, A.SHELLS[i], 300);
    A.fireShot(o, d, { seed: 900 + i }); const R = A.REPLAY, rep = R.rep; R.playing = false;
    for (const t of [0.3, rep.T_imp * 0.8, rep.T_imp + 0.02, rep.T_imp + 0.3, rep.T_ball + 0.3, rep.T_total - 0.05]) A.seekReplay(t);
    A.showAftermath(); for (let q = 0; q < 6; q++) A.afUpdate(0.05);
    out.ui.push(`${id}: hover ${e ? e.solid.id + ' ' + e.verdict + ' req ' + Math.round(e.req) + ' pen ' + Math.round(e.pen) : 'null'} | fired ${rep.shell.id} d.y ${rep.d.y.toFixed(2)} | ${rep.result.headline}`);
    A.closeReplay();
  } catch (err) { out.errors.push('ui ' + id + ': ' + String(err && err.stack || err).slice(0, 500)); try { A.closeReplay(); } catch (e2) {} }
}
if (A.afRepair) A.afRepair();
await pose(0);
return out;

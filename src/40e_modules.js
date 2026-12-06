'use strict';
/* ============================================================================
   40e_modules.js : interior MODULES used by the damage simulation (crew, ammo, fuel, engine ...)   [OWNER: interior builder]
   Positions are in the frame named by `frame` ('hull' | 'turret' | 'gun').  Shapes: {t:'cap',a,b,r} | {t:'sph',c,r} | {t:'box',c,h} | {t:'cyl',a,b,r}
   Refitted to the T-90M shells (reference/MASTER.md):
     hull  : belly inner y 0.50, roof inner 1.34, side plates inner x +-1.02 (below the sponson floor y 1.16), glacis 205 mm (inner face ~0.22 m
             below the outer surface), engine bulkhead z -1.20, rear plate z -3.35, ring opening r 0.95 around z 0.167.
     turret: ring plane y 0 (= hull 1.425), roof inner y ~0.555, rotating turret floor y -0.47 (= hull 0.955), bustle floor y 0.02 behind z -0.95.
     gun   : trunnion = origin (turret z 0.90, y 0.277); bore rear end (breech face) gun z -1.32.
   Hard-coded ids read by 61_sim.js: engine, trans, breech, amC, gunner, commander (keep them).
   ============================================================================ */
/* -------------------------------- modules ----------------------------------- */
/* shapes: {t:'cap',a,b,r} | {t:'sph',c,r} | {t:'box',c,h} | {t:'cyl',a,b,r} */
function crewShapes(hip, chest, head, knee, ankle) {
  return [
    { t: 'cap', a: hip, b: chest, r: 0.17 }, { t: 'sph', c: head, r: 0.115 },
    { t: 'cap', a: hip, b: knee, r: 0.09 }, { t: 'cap', a: knee, b: ankle, r: 0.07 }
  ];
}
const ivRZ = 0.167;                                  // turret-ring centre z (= TK.RZ; TK is defined in 40_tank_core.js, repeated here for the data tables)
const ivBAR = { r: 0.285, y: 1.385, z: -3.66 };      // stern drums A/B as drawn by the hull (41aj_stern.js HL_BAR)
const MODULE_DEFS = [
  /* ---- crew (pose = [hip, chest, head, knee, ankle]) ---- */
  // driver: hull front centre, reclined seat in front of the carousel, head under the round hatch (z 1.40), legs under the glacis
  { id: 'driver', cn: '驾驶员', en: 'Driver', type: 'crew', frame: 'hull', hp: 100, res: 150, pose: [[0, 0.72, 1.22], [0, 1.00, 1.29], [0, 1.18, 1.36], [0, 0.84, 1.68], [0, 0.64, 2.02]] },
  // gunner: turret LEFT (+x), eyes at the Sosna-U eyepiece (head x +0.68, z -0.355), seat inside the ring, feet on the rotating floor
  { id: 'gunner', cn: '炮手', en: 'Gunner', type: 'crew', frame: 'turret', hp: 100, res: 150, pose: [[0.50, -0.20, -0.55], [0.52, 0.10, -0.45], [0.55, 0.36, -0.32], [0.50, -0.17, -0.12], [0.50, -0.38, 0.00]] },
  // commander: turret RIGHT (-x), head in the cupola (-0.72, -0.70) behind the PNK-6
  { id: 'commander', cn: '车长', en: 'Commander', type: 'crew', frame: 'turret', hp: 100, res: 150, pose: [[-0.52, -0.18, -0.45], [-0.60, 0.12, -0.57], [-0.69, 0.40, -0.68], [-0.50, -0.15, -0.04], [-0.48, -0.38, 0.08]] },

  /* ---- ammunition: 22 + 8 + 6 + 7 = 43 rounds ---- */
  { id: 'amC', cn: '转盘弹仓 (自动装弹机)', en: 'Carousel autoloader', type: 'ammo', frame: 'hull', rounds: 22, res: 420, shapes: [{ t: 'cyl', a: [0, 0.52, ivRZ], b: [0, 0.90, ivRZ], r: 0.82 }] },
  { id: 'amH', cn: '车体前右油箱弹架', en: 'Hull tank-rack (front R)', type: 'ammo', frame: 'hull', rounds: 8, res: 380, shapes: [{ t: 'box', c: [-0.62, 0.75, 1.62], h: [0.27, 0.22, 0.30] }] },
  { id: 'amS', cn: '战斗室后左弹药架', en: 'Hull rack (rear L)', type: 'ammo', frame: 'hull', rounds: 6, res: 380, shapes: [{ t: 'box', c: [0.58, 0.80, -0.99], h: [0.36, 0.25, 0.13] }] },
  // vent: the bustle magazine is an armoured box behind a bulkhead with blow-off panels in its roof (TU_VENT) - a cook-off there vents upward instead of
  // detonating the vehicle: no chain to the hull racks, no turret toss, the crew is not killed by it (61_sim.js ventRack)
  { id: 'amB', cn: '炮塔尾舱弹药', en: 'Turret niche rounds', type: 'ammo', frame: 'turret', rounds: 7, res: 380, vent: true, shapes: [{ t: 'box', c: [0, 0.15, -1.55], h: [0.62, 0.12, 0.48] }] },

  /* ---- fuel: internal tanks + the external stern drums (no fender tanks on the T-90M) ---- */
  { id: 'fuF', cn: '车体前左油箱', en: 'Front fuel tank (L)', type: 'fuel', frame: 'hull', res: 60, shapes: [{ t: 'box', c: [0.62, 0.75, 1.62], h: [0.27, 0.22, 0.30] }] },
  { id: 'fuS', cn: '战斗室后右油箱', en: 'Rear fuel tank (R)', type: 'fuel', frame: 'hull', res: 60, shapes: [{ t: 'box', c: [-0.58, 0.80, -0.99], h: [0.36, 0.25, 0.13] }] },
  { id: 'fuXA', cn: '尾部外挂油桶 A', en: 'Stern drum A (R)', type: 'fuel', frame: 'hull', res: 70, shapes: [{ t: 'cyl', a: [-0.915, ivBAR.y, ivBAR.z], b: [-0.025, ivBAR.y, ivBAR.z], r: ivBAR.r }] },
  { id: 'fuXB', cn: '尾部外挂油桶 B', en: 'Stern drum B (L)', type: 'fuel', frame: 'hull', res: 70, shapes: [{ t: 'cyl', a: [0.025, ivBAR.y, ivBAR.z], b: [0.915, ivBAR.y, ivBAR.z], r: ivBAR.r }] },

  /* ---- power pack: V-92S2F mounted transversely, side gearboxes at the sprocket axis (z -2.569, y 0.767), cooling pack at the rear ---- */
  { id: 'engine', cn: '发动机 (V-92S2F)', en: 'Engine', type: 'engine', frame: 'hull', hp: 300, res: 720, shapes: [{ t: 'box', c: [0, 0.86, -1.85], h: [0.72, 0.34, 0.45] }, { t: 'cyl', a: [0.72, 0.80, -1.85], b: [0.95, 0.80, -1.85], r: 0.23 }] },
  { id: 'radiator', cn: '散热器 / 风扇', en: 'Cooling pack', type: 'radiator', frame: 'hull', hp: 90, res: 120, shapes: [{ t: 'box', c: [0, 1.12, -3.03], h: [0.85, 0.15, 0.22] }] },
  { id: 'trans', cn: '变速箱/侧减速器', en: 'Transmission', type: 'trans', frame: 'hull', hp: 250, res: 1100, shapes: [{ t: 'cyl', a: [0.58, 0.767, -2.569], b: [1.01, 0.767, -2.569], r: 0.24 }, { t: 'cyl', a: [-0.58, 0.767, -2.569], b: [-1.01, 0.767, -2.569], r: 0.24 }, { t: 'box', c: [0, 0.70, -2.57], h: [0.58, 0.12, 0.14] }] },
  // 2A46M-5 breech ring + wedge block: gun z -0.90 ... -1.40 (bore ends at -1.32)
  { id: 'breech', cn: '炮闩 / 125mm 炮尾', en: 'Breech', type: 'breech', frame: 'gun', hp: 220, res: 1800, shapes: [{ t: 'box', c: [0, 0.0, -1.15], h: [0.17, 0.15, 0.25] }] }
];
const AMMO_DEF_TOTAL = MODULE_DEFS.filter(m => m.type === 'ammo').reduce((s, m) => s + m.rounds, 0);
/* ammunition load (left panel, setAmmoLoad in 42_interior.js): 'full' = every rack; 'half' = only the 22-round carousel autoloader - the usual reduced combat
   load: the racks outside the protected carousel stay empty, which cuts the cook-off risk; 'empty' = no rounds aboard.  An empty rack cannot ignite or cook
   off and does not stop fragments (collectHits skips it). */
const AMMO_LOADS = {
  full: { cn: '满载', note: '43 发：转盘 22 + 车体前右 8 + 战斗室后左 6 + 炮塔尾舱 7' },
  half: { cn: '半载', note: '22 发：只装自动装弹机转盘，转盘外的弹架空着 (减少殉爆风险的常见做法)' },
  empty: { cn: '空载', note: '车内没有弹药' }
};
function ammoRoundsFor(load, def) { return load === 'empty' ? 0 : load === 'half' ? (def.id === 'amC' ? def.rounds : 0) : def.rounds; }

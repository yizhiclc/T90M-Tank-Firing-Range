// Scenes for tools/record.mjs: a full set of video material of ARMOR LAB (showcase orbits, details, modes, every munition fired, special outcomes, the UI).
// World frame: the vehicle origin is at (0, 0.12, 0), it faces +Z, its LEFT is +X.  cam(): az 0 = in front, 90 = on the vehicle's left, angles in degrees.
const D = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t, ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const cam = (A, az, el, dist, target, fov) => { const R = A.RIG; R.az = R.gAz = az * D; R.el = R.gEl = el * D; R.dist = R.gDist = dist; if (fov) R.fov = R.gFov = fov; if (target) { R.target.set(...target); R.gTarget.set(...target); } R.blend = null; R.override = null; };
const reset = async (A, o = {}) => {
  A.closeReplay(); A.afRepair(); if (A.applyPaint) A.applyPaint('green');
  await A.inspect(Object.assign({ hud: false, studio: false, venue: 'hangar', mode: 'exterior', quality: 'high', turretYaw: 0, gunElev: 0, era: true, skirts: true, frames: 8 }, o));
};
const V3 = (A, ...a) => new A.THREE.Vector3(...a);
/** line of fire: { solid, off, from, abs } = at the solid's centre + off, from a world point (abs) or from an offset to that point; { ground: [x, z], from } = a spot on the floor */
function aimOf(A, f) {
  let at;
  if (f.point) at = V3(A, ...f.point);
  else if (f.ground) { const [x, z] = f.ground; at = V3(A, x, A.vsGroundHit(V3(A, x, 20, z), V3(A, 0, -1, 0)).p.y, z); }
  else { const s = A.TANK.solidById[f.solid], part = s.part === 'turret' ? A.TANK.turret : A.TANK.hull; at = part.localToWorld(s.bounds.getCenter(V3(A)).add(V3(A, ...(f.off || [0, 0, 0])))); }
  const o = f.abs ? V3(A, ...f.from) : at.clone().add(V3(A, ...f.from));
  return { o, d: at.clone().sub(o).normalize(), at };
}
function fireNow(A, f) { const a = aimOf(A, f); A.selectShell(f.shell); A.APP.range = f.range || 500; A.fireShot(a.o, a.d, { seed: f.seed, raw: !!f.raw }); return A.REPLAY.rep; }
/** a shot clip: the replay's own cinematic camera, then the damage view (it orbits slowly once the camera has settled on the damage) */
function shotScene(name, title, desc, f, o = {}) {
  return { name, title, desc, dur: 16, fire: f,
    setup: async (A) => { await reset(A, { venue: o.venue || 'hangar', hud: !!o.hud }); cam(A, o.az ?? 55, 10, 12, [0, 1.5, 0.3], 34); },
    tick: (A, t, k) => {
      const R = A.REPLAY;
      if (k === 0) { const rep = fireNow(A, f); window.__recDur = rep.T_total + (o.tail || 7.5); window.__recInfo = rep.outcome + ' · ' + rep.result.headline + (rep.throw ? ' · ' + rep.throw.kind : '') + (rep.turretBlow ? ' · turret' : ''); }
      if (R.aftermath) A.RIG.gAz += (o.orbit ?? 0.1) * D;
    } };
}
window.REC_FIRE = [];      // the shots, for a dry run (outcome check) without recording
const S = [];
/* ------------------------------ showcase ------------------------------ */
S.push({ name: 'showcase_hangar_orbit', title: '机库 360° 环绕', desc: 'T-90M 在机库转台上，镜头缓慢环绕一整圈（中景，略俯视）', dur: 20,
  setup: async (A) => { await reset(A); cam(A, 25, 12, 12.5, [0, 1.3, 0.4], 34); },
  tick: (A, t) => cam(A, 25 + 360 * ease(t / 20) , 12, 12.5, [0, 1.3, 0.4], 34) });
S.push({ name: 'showcase_low_orbit', title: '低角度环绕', desc: '贴近地面的低机位，从左后方绕到左前方，突出车体轮廓', dur: 14,
  setup: async (A) => { await reset(A); cam(A, 210, 2.5, 8.5, [0, 1.1, 0], 42); },
  tick: (A, t) => cam(A, lerp(210, 105, ease(t / 14)), 2.5 + 2 * Math.sin(t / 14 * Math.PI), 8.5, [0, 1.1, 0], 42) });
S.push({ name: 'detail_turret_front', title: '炮塔正面特写', desc: '炮塔正面推近：内收成"<"形的炮塔前脸、随炮管一起的"<"形炮盾、防护网与反应装甲块', dur: 12,
  setup: async (A) => { await reset(A); cam(A, -30, 8, 4.6, [0, 1.95, 1.4], 34); },
  tick: (A, t) => { const u = ease(t / 12); cam(A, lerp(-30, 30, u), lerp(8, 14, u), lerp(4.6, 3.6, u), [0, 1.95, 1.4], 34); } });
S.push({ name: 'detail_turret_roof', title: '炮塔顶部', desc: '俯瞰炮塔顶：遥控武器站、车长全景镜、烟幕弹发射器、尾舱储物篮', dur: 12,
  setup: async (A) => { await reset(A); cam(A, 140, 58, 5.4, [0, 2.1, -0.3], 34); },
  tick: (A, t) => { const u = ease(t / 12); cam(A, lerp(140, 220, u), lerp(58, 40, u), 5.4, [0, 2.1, -0.3], 34); } });
S.push({ name: 'detail_left_side_log', title: '左侧推移：裙板与自救木', desc: '沿车体左侧从前往后平移：侧裙板、挂在裙板外侧的刷漆自救圆木、后部格栅装甲', dur: 12,
  setup: async (A) => { await reset(A); cam(A, 72, 7, 4.2, [1.7, 1.15, 2.4], 36); },
  tick: (A, t) => { const u = ease(t / 12); cam(A, lerp(72, 108, u), 7, 4.2, [1.7, 1.15, lerp(2.4, -2.6, u)], 36); } });
S.push({ name: 'detail_rear', title: '车尾', desc: '车尾：两个横置外挂油桶、悬挂格栅、炮塔尾舱储物篮', dur: 10,
  setup: async (A) => { await reset(A); cam(A, 155, 16, 6.5, [0, 1.5, -2.8], 36); },
  tick: (A, t) => { const u = ease(t / 10); cam(A, lerp(155, 205, u), lerp(16, 10, u), 6.5, [0, 1.5, -2.8], 36); } });
S.push({ name: 'detail_running_gear', title: '行走机构', desc: '贴地平移拍负重轮、履带和主动轮', dur: 10,
  setup: async (A) => { await reset(A, { skirts: false }); cam(A, 70, 3, 3.0, [1.75, 0.55, 2.0], 40); },
  tick: (A, t) => { const u = ease(t / 10); cam(A, lerp(70, 95, u), 3, 3.0, [1.75, 0.55, lerp(2.0, -2.6, u)], 40); } });
S.push({ name: 'turret_traverse', title: '炮塔旋转一周', desc: '炮塔转一整圈、炮管俯仰；炮塔扫过的范围碰不到车体附件', dur: 18,
  setup: async (A) => { await reset(A); cam(A, 40, 20, 11.5, [0, 1.5, 0.6], 34); },
  tick: (A, t) => { const P = A.APP.pose, y = 360 * ease(t / 16) * D, e = (4 + 8 * Math.sin(t / 18 * 2 * Math.PI)) * D; P.turretYaw = P.g.turretYaw = y; P.gunElev = P.g.gunElev = e; P.dirty = true; } });
S.push({ name: 'skirts_era_toggle', title: '侧裙板与反应装甲开关', desc: '依次卸下侧裙板、关闭反应装甲，再装回去：看清下面的车体', dur: 12,
  setup: async (A) => { await reset(A); cam(A, 60, 10, 10, [0, 1.3, 0.3], 34); },
  tick: (A, t, k) => {
    const f = 30, at = (s) => k === Math.round(s * f);
    if (at(2)) A.setSkirts(false); if (at(5)) A.setEraEnabled(false); if (at(8)) A.setSkirts(true); if (at(10)) A.setEraEnabled(true);
    cam(A, 60 + 2.5 * t, 10, 10, [0, 1.3, 0.3], 34);
  },
  done: async (A) => { A.setSkirts(true); A.setEraEnabled(true); } });
S.push({ name: 'paint_schemes', title: '涂装切换', desc: '每 2 秒换一种涂装：4BO 保护绿、三色迷彩、双色迷彩、点状迷彩、沙漠三色、冬季白、深灰阅兵', dur: 16,
  setup: async (A) => { await reset(A); cam(A, 35, 12, 11, [0, 1.3, 0.3], 34); },
  tick: (A, t, k) => { const L = ['green', 'camo3', 'camo2', 'ambush', 'desert', 'winter', 'grey', 'green']; if (k % 60 === 0) A.applyPaint(L[Math.min(L.length - 1, k / 60)]); cam(A, 35 + 3 * t, 12, 11, [0, 1.3, 0.3], 34); },
  done: async (A) => A.applyPaint('green') });
S.push({ name: 'xray_orbit', title: 'X-Ray 透视', desc: '透视模式环绕：装甲板线框、车内乘员、弹药架、发动机等模块', dur: 14,
  setup: async (A) => { await reset(A); A.setMode('xray'); cam(A, 30, 18, 11, [0, 1.3, 0.2], 34); await A.settle(40); },
  tick: (A, t) => cam(A, lerp(30, 150, ease(t / 14)), 18, 11, [0, 1.3, 0.2], 34),
  done: async (A) => A.setMode('exterior') });
S.push({ name: 'armor_map_orbit', title: '装甲分析图', desc: '装甲厚度着色模式环绕（颜色 = 等效厚度）', dur: 12,
  setup: async (A) => { await reset(A); A.setMode('armor'); cam(A, -30, 15, 11, [0, 1.3, 0.3], 34); await A.settle(20); },
  tick: (A, t) => cam(A, lerp(-30, 90, ease(t / 12)), 15, 11, [0, 1.3, 0.3], 34),
  done: async (A) => A.setMode('exterior') });
S.push({ name: 'range_orbit', title: '室外靶场环绕', desc: '室外靶场场景，镜头环绕一整圈', dur: 20,
  setup: async (A) => { await reset(A, { venue: 'range' }); cam(A, 25, 10, 13, [0, 1.3, 0.4], 34); },
  tick: (A, t) => cam(A, 25 + 360 * ease(t / 20), 10, 13, [0, 1.3, 0.4], 34) });
S.push({ name: 'range_low_angle', title: '靶场低角度', desc: '室外靶场贴地低机位横移', dur: 12,
  setup: async (A) => { await reset(A, { venue: 'range' }); cam(A, 320, 3, 9, [0, 1.1, 0], 42); },
  tick: (A, t) => cam(A, lerp(320, 250, ease(t / 12)), 3, 9, [0, 1.1, 0], 42) });
/* ------------------------------ every munition ------------------------------ */
const F = {
  apfsds125: { shell: 3, solid: 'tu_wall_up_L', off: [0, 0, 0], from: [14, 1.0, 6], seed: 21 },
  apfsds120: { shell: 2, solid: 'hl_glacis', off: [0.3, 0.1, 0], from: [1.0, 1.6, 15], abs: true, seed: 5 },
  apcbcGlacis: { shell: 0, solid: 'hl_glacis', off: [0.3, 0.1, 0], from: [1.0, 1.6, 15], abs: true, seed: 5 },
  apds: { shell: 1, solid: 'hl_side_L', off: [0, 0.1, 0.4], from: [16, 1.3, 0.6], abs: true, seed: 12 },
  apcbc: { shell: 0, solid: 'hl_side_L', off: [0, 0.1, -1.9], from: [16, 1.5, -2.6], abs: true, seed: 8 },
  heat: { shell: 4, solid: 'tu_wing1_L', off: [0, 0.25, 0.2], from: [4, 0.8, 14], seed: 3 },
  kornet: { shell: 5, solid: 'tu_wing1_L', off: [0, 0.25, 0.2], from: [4, 0.8, 14], seed: 3 },
  he: { shell: 6, solid: 'hl_glacis', off: [0.35, 0, 0], from: [3, 2.0, 15], abs: true, seed: 4 },
  ac30: { shell: 7, solid: 'hl_rear_u', off: [0.4, 0, 0], from: [5, 1.8, -14], abs: true, seed: 6 },
  ricochet: { shell: 7, solid: 'hl_glacis', off: [0, 0, 0], from: [0.6, 1.4, 14], abs: true, seed: 2 },
  javelin: { shell: 8, solid: 'tu_roof_b', off: [0.3, 0, 0], from: [5, 3, 12], seed: 4 },
  rpg7: { shell: 9, solid: 'hl_side_L', off: [0, 0.15, 0.2], from: [11, 1.2, 2.5], abs: true, seed: 5 },
  grad: { shell: 10, solid: 'hl_deck', off: [0.3, 0, -0.3], from: [6, 4, 10], seed: 3 },
  fab250: { shell: 11, ground: [4.4, 0.4], from: [1.2, 20, 2.5], seed: 7 },
  iron: { shell: 12, solid: 'tu_roof_b', off: [0.3, 0, 0], from: [3, 6, 8], seed: 11 },
  fab1000near: { shell: 13, ground: [6.7, 0.4], from: [1.2, 20, 2.5], seed: 7 },
  fab1000roof: { shell: 13, solid: 'tu_roof_a', off: [-0.45, 0.1, 0.1], from: [-0.6, 20, 2.4], seed: 7 },
  fab1000flip: { shell: 13, solid: 'hl_side_L', off: [0, 0.25, 0.4], from: [10, 3.5, 0.6], abs: true, raw: true, seed: 7 },
  toss: { shell: 3, solid: 'hl_side_L', off: [0, 0.1, 0.4], from: [12, 7, 1.5], abs: true, seed: 9 },
  fab1000launch: { shell: 13, ground: [4.4, 0.4], from: [9.4, 9, 7], abs: true, seed: 16 },
  cum1: { shell: 3, solid: 'tu_wall_up_L', off: [0, -0.05, 0.25], from: [14, 2.1, 0.4], abs: true, seed: 31 },
  cum2: { shell: 6, solid: 'tu_wall_up_L', off: [0, -0.05, 0.25], from: [14, 2.1, 0.4], abs: true, seed: 32 },
  rangeKill: { shell: 3, solid: 'hl_side_L', off: [0, 0.1, 0.4], from: [16, 1.3, 0.6], abs: true, seed: 12 },
  rangeFab: { shell: 13, ground: [7.9, 0.4], from: [12.9, 9, 7], abs: true, seed: 7 }
};
const shot = (name, title, desc, key, o) => { const sc = shotScene(name, title, desc, F[key], o); S.push(sc); window.REC_FIRE.push({ name, key, venue: (o && o.venue) || 'hangar', f: F[key] }); };
shot('fire_apfsds125_turret_side', '125 mm 尾翼稳定脱壳穿甲弹 → 炮塔侧面', '3BM60 钨合金长杆弹从左前方击穿炮塔侧面：慢动作透视、崩落破片、车内起火，之后切到毁伤外观', 'apfsds125');
shot('fire_apfsds120_glacis', '120 mm DM53 → 上前甲', '北约 120 mm 长杆弹从正面击穿上前甲，车内弹药殉爆', 'apfsds120', { tail: 9 });
shot('fire_apcbc_glacis_ricochet', '100 mm 老式穿甲弹 → 上前甲（跳飞）', '上世纪的全口径穿甲弹打在 T-90M 大倾角的上前甲上直接跳飞，撞上炮盾也没打穿', 'apcbcGlacis');
shot('fire_apds_hull_side', '105 mm 脱壳穿甲弹 → 车体侧面', 'L28 APDS 钨芯穿过侧裙板打进车体侧面', 'apds');
shot('fire_apcbc_engine', '100 mm 被帽穿甲爆破弹 → 发动机舱侧面', '老式全口径穿甲弹打穿车体侧后方，弹底引信延时在车内起爆', 'apcbc');
shot('fire_heat_vs_era', '120 mm 单级破甲弹 → 反应装甲', 'HEAT-MP 打在炮塔前方反应装甲上：Relikt 起爆，射流被大幅削弱', 'heat');
shot('fire_kornet_front', '9M133 短号反坦克导弹 → 炮塔正面', '串联战斗部：前置装药引爆反应装甲，主装药射流穿透正面', 'kornet');
shot('fire_he_glacis', '125 mm 杀爆榴弹 → 上前甲', '榴弹在前甲表面爆炸：打不穿主装甲，但炸坏表面附件', 'he');
shot('fire_30mm_rear', '30 mm 机炮脱壳弹 → 车尾', '步战车机炮弹从后方打穿车尾装甲：小口径、17 mm 左右的小弹孔', 'ac30');
shot('fire_30mm_ricochet', '30 mm 跳弹', '机炮弹以大入射角打在上前甲上跳飞，留下刮痕', 'ricochet');
shot('fire_javelin_top', 'FGM-148 标枪 → 攻顶', '发射后爬升再俯冲砸向炮塔顶，串联战斗部击穿最薄的顶甲', 'javelin');
shot('fire_rpg7_side', 'RPG-7 · PG-7VR → 车体侧面', '串联火箭弹穿过侧裙板打进车体侧面', 'rpg7');
shot('fire_grad_deck', '冰雹 122 mm 火箭弹 → 发动机舱盖', '火箭弹以约 48° 落在发动机舱盖上，接触爆炸炸穿舱盖', 'grad');
shot('fire_fab250_near', 'FAB-250 航弹 · 车旁 2.5 m', '250 kg 航弹落在车旁：弹坑、扫光附件与反应装甲、炸断履带', 'fab250');
shot('fire_iron_lump_roof', '300 kg 铁坨 → 炮塔顶', '高空坠落的实心铸铁块砸穿炮塔顶，留下约 0.4 m 的大洞', 'iron');
shot('fire_fab1000_near', 'FAB-1000 航弹 · 车旁 5 m', '1000 kg 航弹（476 kg TNT）在车旁约 5 m 爆炸：击毁坦克、推动车体、炸出大坑', 'fab1000near', { tail: 9 });
shot('fire_fab1000_roof', 'FAB-1000 航弹 → 炮塔顶', '航弹直接命中炮塔顶：炸穿进入炮塔，弹药殉爆', 'fab1000roof', { tail: 9 });
shot('fire_fab1000_flip', 'FAB-1000 航弹 → 车体侧面（翻车）', '贴着车体侧面爆炸的冲量把 46 吨的坦克掀翻过来', 'fab1000flip', { tail: 10 });
shot('fire_turret_toss', '弹药殉爆 · 炮塔飞出', '长杆弹从高处击穿车体侧面，弹药殉爆把炮塔掀飞，之后持续燃烧', 'toss', { tail: 11 });
shot('fire_fab1000_turret_launch', 'FAB-1000 · 车旁 2.5 m · 炮塔抛飞', '车旁 2.5 m 的 FAB-1000 引发殉爆，炮塔被抛出约 9 m', 'fab1000launch', { tail: 10 });
S.push({ name: 'cumulative_then_repair', title: '累积毁伤与修复', desc: '同一位置先打一发长杆弹、再打一发榴弹（第二发正好钻进旧弹孔，装甲只剩 3%），最后一键修复车辆', dur: 30,
  setup: async (A) => { await reset(A); A.setCumulative && A.setCumulative(true); cam(A, 60, 10, 12, [0, 1.5, 0.3], 34); },
  tick: (A, t, k) => {
    const R = A.REPLAY, st = window.__cum = k === 0 ? { phase: 0, t2: 0, tr: 0 } : window.__cum;
    if (k === 0) { const rep = fireNow(A, F.cum1); st.t2 = rep.T_total + 5.0; window.__recDur = st.t2 + 30; }
    if (st.phase === 0 && t >= st.t2) { st.phase = 1; const rep = fireNow(A, F.cum2); st.tr = t + rep.T_total + 5.0; window.__recDur = st.tr + 4.5; }
    if (st.phase === 1 && t >= st.tr) { st.phase = 2; A.closeReplay(); A.afRepair(); cam(A, A.RIG.az / D, 12, 11, [0, 1.4, 0.3], 34); }
    if (R.aftermath || st.phase === 2) A.RIG.gAz += 0.1 * D;
  } });
window.REC_FIRE.push({ name: 'cumulative_then_repair', key: 'cum1', venue: 'hangar', f: F.cum1 });
shot('range_fab1000_6m', '靶场 · FAB-1000 车旁 6 m', '室外靶场的 FAB-1000 近失弹：土地上炸出直径约 10 m 的弹坑，车体被推动', 'rangeFab', { venue: 'range', tail: 9 });
shot('range_javelin_top', '靶场 · 标枪攻顶', '室外靶场的标枪导弹攻顶', 'javelin', { venue: 'range' });
shot('range_apfsds_kill', '靶场 · 长杆弹击毁', '室外靶场：长杆弹击穿车体侧面并击毁坦克', 'rangeKill', { venue: 'range' });
/* ------------------------------ the user interface ------------------------------ */
const hoverAt = (x, y) => { const c = document.getElementById('gl'); c.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true })); };
S.push({ name: 'ui_overview_hover', title: '界面 · 悬停装甲分析', desc: '完整界面：左侧设置面板、右侧弹药面板；鼠标划过炮塔和车体时实时显示装甲厚度、入射角和能否击穿', dur: 14,
  setup: async (A) => { await reset(A, { hud: true }); A.selectShell(3); cam(A, 40, 10, 11.5, [0, 1.4, 0.4], 34); },
  tick: (A, t) => { cam(A, 40 + 1.5 * t, 10, 11.5, [0, 1.4, 0.4], 34); const u = t / 14, W = innerWidth, H = innerHeight; hoverAt(W * lerp(0.36, 0.64, u), H * (0.40 + 0.12 * Math.sin(u * Math.PI * 2))); } });
S.push({ name: 'ui_munition_cards', title: '界面 · 14 种弹药', desc: '依次选中全部 14 种弹药，右侧面板显示各自的名称、型号和说明', dur: 15,
  setup: async (A) => { await reset(A, { hud: true }); cam(A, 35, 10, 11.5, [0, 1.4, 0.4], 34); },
  tick: (A, t, k) => { if (k % 30 === 0 && k / 30 < 14) A.selectShell(k / 30); cam(A, 35 + 1.2 * t, 10, 11.5, [0, 1.4, 0.4], 34); } });
shot('ui_fire_replay', '界面 · 开火回放全过程', '带完整界面的一次射击：TERMINAL BALLISTICS 回放标题、事件日志、车辆毁伤状态面板、结果卡片和时间轴', 'apfsds125', { hud: true });
S.push({ name: 'ui_armor_map', title: '界面 · 装甲分析图', desc: '界面下的装甲厚度着色模式（带图例），鼠标悬停显示数值', dur: 10,
  setup: async (A) => { await reset(A, { hud: true }); A.setMode('armor'); cam(A, 20, 14, 11, [0, 1.4, 0.4], 34); await A.settle(20); },
  tick: (A, t) => { cam(A, 20 + 3 * t, 14, 11, [0, 1.4, 0.4], 34); const u = t / 10; hoverAt(innerWidth * lerp(0.42, 0.6, u), innerHeight * 0.45); },
  done: async (A) => A.setMode('exterior') });

/* ------------------------------ extra set (Gemini's list): punchy close hits, fast macro moves, a lights-on reveal, daylight catastrophes, a hero repair ------------------------------ */
/** a hit filmed from a fixed close camera in the OUTSIDE view (no X-ray, no cinematic camera), compressed to about real pace: the round arrives within ~0.35 s,
 *  the strike plays a little fast, the big events (fire balls, a turret flying off) at their own pace.  o.cam = { az0, az1, el0, el1, d0, d1, off, fov } around the
 *  point of impact (or o.around = a fixed world point); o.key 'turret' = time the clip so that the turret goes up after o.lead seconds. */
function closeHit(name, title, desc, f, o) {
  return { name, title, desc, dur: o.dur || 5, fire: f,
    setup: async (A) => { await reset(A, { venue: o.venue || 'hangar' }); A.REPLAY.auto = false; window.__hitAt = o.around ? V3(A, ...o.around) : aimOf(A, f).at.add(V3(A, ...(o.cam.off || [0, 0, 0]))); camAt(A, o, 0); },
    tick: (A, t, k) => {
      const R = A.REPLAY;
      if (k === 0) { const rep = fireNow(A, f); rep.mega = true; window.__recInfo = rep.outcome + ' · ' + rep.result.headline + (rep.turretBlow ? ' · turret' : '') + ' · 外观视角 · 接近实速';
        window.__hit = { rep, Tkey: o.key === 'turret' && rep.turretBlow ? rep.turretBlow.T : rep.T_imp }; }
      const h = window.__hit, rep = h.rep, T = R.T;
      R.speed = T < rep.T_imp ? rep.T_imp / 0.35 : T < h.Tkey - 0.02 ? Math.max(1, (h.Tkey - rep.T_imp) / (o.lead || 2.2)) : T < rep.T_imp + 0.8 ? 1.6 : 1.0;
      R.holdEnd = -1e9;                                                  // never hand over to the damage view (it would take the camera)
      camAt(A, o, t / (o.dur || 5));
    },
    done: async (A) => { A.REPLAY.auto = true; A.REPLAY.speed = 1; } };
}
function camAt(A, o, u) { const c = o.cam, e = ease(u), p = window.__hitAt; cam(A, lerp(c.az0, c.az1 ?? c.az0, e), lerp(c.el0, c.el1 ?? c.el0, e), lerp(c.d0, c.d1 ?? c.d0, e), [p.x, p.y, p.z], c.fov || 38); }
S.push(closeHit('hit_close_era_burst', '近景实速 · 反应装甲炸裂', '贴近炮塔左前方的低机位：破甲弹打在反应装甲块上瞬间炸开（外观视角、接近真实速度、无 X 光）', F.heat,
  { cam: { az0: 36, az1: 31, el0: 3, el1: 4, d0: 2.8, d1: 2.4, off: [0, -0.05, 0] }, dur: 4.5 }));
S.push(closeHit('hit_close_rod_sparks', '近景实速 · 长杆弹火花四溅', '贴近炮塔左侧：125 mm 长杆弹击穿侧面，撞击火花四溅、车内起火（外观视角、接近真实速度）', F.apfsds125,
  { cam: { az0: 118, az1: 108, el0: -6, el1: -4, d0: 3.1, d1: 2.6 }, dur: 4.5 }));
S.push(closeHit('hit_close_kornet', '近景实速 · 串联导弹击穿正面', '短号导弹从镜头旁掠过撞上炮塔前方：反应装甲炸开、主射流击穿、火球翻滚（外观视角）', F.kornet,
  { cam: { az0: 48, az1: 40, el0: -8, el1: -6, d0: 3.6, d1: 3.0, off: [0, -0.05, 0] }, dur: 5 }));
S.push(closeHit('hit_close_turret_toss', '近景实速 · 炮塔被炸飞出画', '左侧低机位仰拍炮塔：弹药殉爆把整个炮塔掀上天、飞出画面（外观视角、接近真实速度）', F.toss,
  { around: [0, 2.0, 0.1], cam: { az0: 76, az1: 70, el0: -7, el1: -5, d0: 6.0, d1: 5.4 }, key: 'turret', lead: 2.2, dur: 5.5, fov: 40 }));
S.push({ name: 'macro_muzzle_push', title: '快推 · 125 mm 炮口', desc: '正对炮口沿炮膛轴线快速推近，黑洞洞的 125 mm 炮膛填满画面', dur: 3.5,
  setup: async (A) => { await reset(A); const black = new A.THREE.MeshBasicMaterial({ color: 0x000000 }); window.__bore = []; A.TANK.gun.traverse(o => { if (o.isMesh && o.material === A.MAT.gqBoreTube) { window.__bore.push([o, o.material]); o.material = black; } }); cam(A, 0, 0, 3.2, [0, 1.825, 5.74], 34); },      // (the bore wall is near-black but shines grey at grazing angles: black for the push-in)
  tick: (A, t) => { const u = Math.pow(Math.min(1, t / 3.3), 0.7); cam(A, 0, 0, lerp(3.2, 0.30, u), [0, 1.825, 5.74], 34); },
  done: async (A) => { for (const [o, m] of window.__bore || []) o.material = m; } });
S.push({ name: 'macro_rws_sweep', title: '快扫 · 遥控武器站与炮塔顶', desc: '高速掠过炮塔右后方：遥控武器站光电头和 12.7 mm 机枪、车长舱盖', dur: 3.5,
  setup: async (A) => { await reset(A); cam(A, -150, 22, 2.4, [-0.4, 2.62, -1.6], 38); },
  tick: (A, t) => { const u = ease(t / 3.5); cam(A, lerp(-150, -45, u), lerp(22, 14, u), lerp(2.4, 2.0, u), [-0.4, 2.62, lerp(-1.6, -1.3, u)], 38); } });
S.push({ name: 'macro_wheels_fast', title: '快摇 · 负重轮与履带', desc: '贴地高速横移掠过负重轮、履带和主动轮（卸下侧裙板）', dur: 3,
  setup: async (A) => { await reset(A, { skirts: false }); cam(A, 82, 2, 2.2, [1.75, 0.55, 2.3], 40); },
  tick: (A, t) => { const u = ease(t / 3); cam(A, lerp(82, 98, u), 2, 2.2, [1.75, 0.55, lerp(2.3, -2.5, u)], 40); } });
S.push({ name: 'macro_turret_front_whip', title: '快甩 · 炮塔正面', desc: '近距离快速甩过炮塔正面：内收的炮塔前脸、炮盾、防护网与反应装甲', dur: 3,
  setup: async (A) => { await reset(A); cam(A, -60, 8, 3.2, [0, 2.0, 1.3], 36); },
  tick: (A, t) => { const u = ease(t / 3); cam(A, lerp(-60, 60, u), 8, 3.2, [0, 2.0, 1.3], 36); } });
S.push({ name: 'reveal_lights_on', title: '暗场开灯登场', desc: '机库从只剩背光勾边和地面光圈的暗场开始，顶灯闪两下亮起，T-90M 现身；炮塔随即转向正对镜头、炮管压低锁定', dur: 6,
  setup: async (A) => {
    await reset(A, { turretYaw: 75, gunElev: 8 });
    const G = A.GARAGE, sc = A.APP.scene, Lt = G.lights, M = A.MAT;
    const main = [Lt.key, Lt.fill, Lt.hemi, Lt.bounce, ...(G.fillLights || [])].filter(Boolean), rims = [Lt.rimA, Lt.rimB].filter(Boolean);
    const wins = []; G.group.traverse(m => { if (m.isMesh && m.material && m.material.isMeshBasicMaterial && m.material.toneMapped === false && ![M.lampEmissive, M.lampBlue, M.lampOrange].includes(m.material)) wins.push(m.material); });
    window.__L = { main: main.map(l => [l, l.intensity]), rims: rims.map(l => [l, l.intensity]), env: sc.environmentIntensity, lamp: M.lampEmissive.color.clone(), wins: wins.map(m => [m, m.color.clone()]), cones: (G.cones || []).map(c => [c, c.visible]) };
    window.__lv = (lv) => { const L = window.__L; for (const [l, i] of L.main) l.intensity = i * lv; for (const [l, i] of L.rims) l.intensity = i * (1 + 0.8 * (1 - lv)); sc.environmentIntensity = L.env * Math.max(lv, 0.03);
      for (const [l, i] of L.rims) l.intensity = i * (0.35 + 0.65 * lv); sc.environmentIntensity = L.env * Math.max(lv, 0.01);
      M.lampEmissive.color.copy(L.lamp).multiplyScalar(lv); for (const [m, c] of L.wins) m.color.copy(c).multiplyScalar(Math.max(lv, 0.12)); for (const [c, v] of L.cones) c.visible = v && lv > 0.5; };
    window.__lv(0); cam(A, 24, 4, 10.5, [0, 1.4, 0.4], 36);
  },
  tick: (A, t) => {
    const lv = t < 1.6 ? 0 : t < 1.7 ? 1 : t < 1.85 ? 0.12 : t < 1.95 ? 1 : t < 2.1 ? 0.3 : t < 2.4 ? lerp(0.6, 1, (t - 2.1) / 0.3) : 1; window.__lv(lv);
    const P = A.APP.pose, u = ease((t - 2.8) / 1.6); P.turretYaw = P.g.turretYaw = lerp(75, 0, u) * D; P.gunElev = P.g.gunElev = lerp(8, 0, ease((t - 3.6) / 1.0)) * D; P.dirty = true;
    const w = ease(t / 6); cam(A, lerp(24, 14, w), 4, lerp(10.5, 8.6, w), [0, 1.4, 0.4], 36);
  },
  done: async (A) => { window.__lv(1); const L = window.__L; for (const [l, i] of L.main) l.intensity = i; for (const [l, i] of L.rims) l.intensity = i; A.APP.scene.environmentIntensity = L.env; } });
shot('range_fab1000_flip', '靶场 · FAB-1000 翻车', '白天室外靶场：贴着车体侧面爆炸的 FAB-1000 把坦克掀翻过来，落进自己炸出的土坑', 'fab1000flip', { venue: 'range', tail: 10 });
S.push(closeHit('range_turret_toss_real', '靶场 · 炮塔飞出（外观实速）', '白天室外靶场的中景：长杆弹击穿后弹药殉爆，炮塔被掀上天再砸落在地上燃烧（外观视角、接近真实速度）', F.toss,
  { venue: 'range', around: [0, 1.6, 0.3], cam: { az0: 52, az1: 46, el0: 7, el1: 6, d0: 11.5, d1: 10.5, fov: 36 }, key: 'turret', lead: 2.6, dur: 10 }));
S.push({ name: 'hero_repair', title: '英雄视角 · 一键修复（炮塔被炸飞）', desc: '正面 3/4 英雄角度：炮塔已被殉爆炸飞、车体焦黑冒火的残骸停留 3 秒，一键修复后瞬间变回完好的 T-90M，镜头微微拉远、炮管微扬定格', dur: 8,
  setup: async (A) => {
    await reset(A); const R = A.REPLAY, frames = async (n) => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
    let rep = fireNow(A, { shell: 11, solid: 'tu_wing1_R', off: [0, 0.3, 0], from: [-1.2, 20, 3.5], seed: 7 }); A.seekReplay(rep.T_total); await frames(6); A.closeReplay();
    rep = fireNow(A, F.javelin); A.seekReplay(rep.T_total); await frames(90); A.closeReplay(); await frames(150);
    cam(A, -32, 5, 8.6, [0, 1.5, 0.5], 34);
  },
  tick: (A, t, k) => {
    if (k === 105) A.afRepair();
    const P = A.APP.pose;
    if (t < 3.5) cam(A, lerp(-32, -29, t / 3.5), 5, lerp(8.6, 8.0, ease(t / 3.5)), [0, 1.5, 0.5], 34);
    else { const u = ease((t - 3.6) / 3.6); cam(A, lerp(-29, -27, u), lerp(5, 6.5, u), lerp(8.0, 9.4, u), [0, 1.5, 0.5], 34); P.gunElev = P.g.gunElev = lerp(0, 5, ease((t - 4.2) / 2.4)) * D; P.dirty = true; }
  } });
S.push({ name: 'hero_repair_turret_on', title: '英雄视角 · 一键修复（炮塔仍在 · 战损）', desc: '正面 3/4 英雄角度：右翼反应装甲被航弹炸开、侧面附件被扫掉、车尾冒烟的战损 T-90M 停留 3 秒，一键修复后瞬间完好如新，镜头微微拉远、炮管微扬定格（火焰在车尾，正面看不到明火）', dur: 8,
  setup: async (A) => {
    await reset(A); const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
    let rep = fireNow(A, { shell: 11, solid: 'tu_wing1_R', off: [0, 0.3, 0], from: [-1.2, 20, 3.5], seed: 7 }); A.seekReplay(rep.T_total); await frames(6); A.closeReplay();
    rep = fireNow(A, { shell: 6, point: [-0.47, 1.505, -3.66], from: [-6, 2.5, -14], abs: true, seed: 3 }); A.seekReplay(rep.T_total); await frames(90); A.closeReplay();
    rep = fireNow(A, { shell: 6, point: [0.47, 1.505, -3.66], from: [6, 2.5, -14], abs: true, seed: 4 }); A.seekReplay(rep.T_total); await frames(90); A.closeReplay(); await frames(150);
    window.__recInfo = rep.outcome + ' · ' + rep.result.headline + (A.TANK.blown ? ' · turret gone' : ' · turret on');
    cam(A, -32, 5, 8.6, [0, 1.5, 0.5], 34);
  },
  tick: (A, t, k) => {
    if (k === 105) A.afRepair();
    const P = A.APP.pose;
    if (t < 3.5) cam(A, lerp(-32, -29, t / 3.5), 5, lerp(8.6, 8.0, ease(t / 3.5)), [0, 1.5, 0.5], 34);
    else { const u = ease((t - 3.6) / 3.6); cam(A, lerp(-29, -27, u), lerp(5, 6.5, u), lerp(8.0, 9.4, u), [0, 1.5, 0.5], 34); P.gunElev = P.g.gunElev = lerp(0, 5, ease((t - 4.2) / 2.4)) * D; P.dirty = true; }
  } });
window.REC_SCENES = S;

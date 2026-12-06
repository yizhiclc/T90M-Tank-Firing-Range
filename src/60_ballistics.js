'use strict';
/* ============================================================================
   60_ballistics.js : shell database, penetration / ricochet model and the
   hover "armour analysis" (first hit + straight-line preview of what is behind)
   ----------------------------------------------------------------------------
   Model summary
     LOS thickness      : path length of the ray inside the convex armour volume
     required pen       : Tn / cos(theta_eff)^expo , theta_eff = theta - normalisation,
                          reduced by overmatch (cal / Tn > 1)
     residual (AP)      : v_r = v sqrt(1-(req/P)^1.4)  ,  P_r = P (v_r/v)^1.43   (De Marre scaling)
     residual (rod/jet) : P_r = P - req   (erosion)
     ricochet           : smoothstep(a0,a1,theta) with overmatch suppression
   ============================================================================ */

const SHELLS = [
  { id: 'apcbc', icon: 'AP', cn: '被帽穿甲爆破弹 (老式)', short: 'APCBC-HE', gun: '10 cm D-10T · BR-412D', type: 'ap', cal: 100, mass: 15.9, v0: 895, pen0: 215, kv: 0.00014, fill: 0.65, fuze: 0.0016,
    norm: 5, rico: [55, 72], expo: 1.0, spallN: 30, spallCone: 40, spallV: 0.55, kb: 400, color: '#f2b84a', len: 0.42,
    desc: '上世纪中叶的带被帽穿爆弹，弹底引信延时起爆。对 T-90M 正面几乎无效，但足以打穿顶甲、尾甲与侧甲，适合观察延时引爆轨迹。' },
  { id: 'apds', icon: 'SC', cn: '脱壳穿甲弹', short: 'APDS', gun: '10.5 cm L7 · L28 APDS', type: 'apds', cal: 38, mass: 5.8, v0: 1475, pen0: 335, kv: 0.00022, fill: 0, fuze: 0,
    norm: 2, rico: [62, 76], expo: 1.04, spallN: 40, spallCone: 22, spallV: 0.6, kb: 520, color: '#9fe3ff', len: 0.36,
    desc: '钨芯次口径脱壳弹，初速高、跳弹角大，无炸药。遇到反应装甲时弹芯容易受扰，距离增加后穿深衰减较快。' },
  { id: 'apfsds120', icon: 'FS', cn: '尾翼稳定脱壳穿甲弹 (120 mm)', short: 'APFSDS-120', gun: '120 mm Rh-120 · DM53', type: 'apfsds', cal: 26, mass: 8.35, v0: 1670, pen0: 700, kv: 0.00005, fill: 0, fuze: 0,
    norm: 0, rico: [64, 78], expo: 1.05, spallN: 70, spallCone: 15, spallV: 0.75, kb: 650, color: '#d6f0ff', len: 0.75,
    desc: '北约 120 mm 长杆动能弹，穿透力极强。击穿后产生高速窄锥形崩落破片，弹杆本身可连续贯穿多层装甲；对反应装甲敏感。' },
  { id: 'apfsds125', icon: 'FS', cn: '尾翼稳定脱壳穿甲弹 (125 mm)', short: 'APFSDS-125', gun: '125 mm 2A46M · 3BM60 Svinets-2', type: 'apfsds', cal: 22, mass: 4.85, v0: 1750, pen0: 800, kv: 0.00005, fill: 0, fuze: 0,
    norm: 0, rico: [64, 78], expo: 1.05, spallN: 76, spallCone: 14, spallV: 0.8, kb: 680, color: '#cfe8ff', len: 0.72,
    desc: '125 mm 钨合金/贫铀类长杆弹，对 T-90M 正面复合装甲也能构成威胁，但要躲开反应装甲与大入射角。' },
  { id: 'heat', icon: 'HT', cn: '多用途破甲弹 (HEAT-MP)', short: 'HEAT-MP', gun: '120 mm M256 · M830A1', type: 'heat', cal: 120, mass: 11.4, v0: 1140, pen0: 480, kv: 0.00032, fill: 1.7, fuze: 0,
    norm: 0, rico: [66, 76], expo: 1.0, spallN: 36, spallCone: 10, spallV: 1.0, kb: 700, color: '#ffd24a', len: 0.55,
    desc: '聚能装药破甲弹，穿深与射程无关。单级战斗部会被反应装甲大幅削弱 (约 -70%)，但对侧甲/尾甲/顶甲依然致命。' },
  { id: 'tandem', icon: 'TD', cn: '9M133 短号 反坦克导弹 (串联破甲)', short: 'KORNET', gun: '9M133 "Kornet" · Ø152 mm 串联聚能 · 激光驾束', cat: '导弹', type: 'heat', tandem: true, cal: 152, mass: 26, v0: 250, pen0: 1150, kv: 0, fill: 3.0, fuze: 0,
    norm: 0, rico: [70, 80], expo: 1.0, spallN: 44, spallCone: 10, spallV: 1.0, kb: 150, color: '#ff9a4a', len: 1.2, model: 'kornet', launch: 'rocket', trail: true, sc: 1.15, spin: 1.5,
    desc: '激光驾束反坦克导弹，Ø152 mm 串联战斗部：前置装药先引爆反应装甲，主装药射流几乎不受影响 (反应装甲后约 1100-1300 mm)，能从正面贯穿 T-90M 的复合装甲。飞行速度只有约 250 m/s，沿视线直射。' },
  { id: 'he', icon: 'HE', cn: '杀爆榴弹', short: 'HE-FRAG', gun: '125 mm 2A46 · 3OF26', type: 'he', cal: 125, mass: 23.1, v0: 850, pen0: 40, kv: 0.00018, fill: 3.4, fuze: 0,
    norm: 0, rico: [88, 90], expo: 1.0, spallN: 0, spallCone: 90, spallV: 0.5, kb: 300, color: '#ff6a3a', len: 0.62,
    desc: '高爆榴弹，无法击穿主装甲，会引爆反应装甲并在表面爆炸；可炸穿格栅、光学器材等薄弱部位，对外挂油箱威胁大。' },
  { id: 'ac30', icon: 'FS', cn: '30 mm 尾翼稳定脱壳弹 (机炮)', short: '30mm APFSDS', gun: '30 mm 2A42 · 3UBR8', type: 'apfsds', cal: 10, mass: 0.33, v0: 1400, pen0: 130, kv: 0.00012, fill: 0, fuze: 0,
    norm: 0, rico: [62, 76], expo: 1.04, spallN: 14, spallCone: 12, spallV: 0.7, kb: 600, color: '#bfe6ff', len: 0.3,
    desc: '步战车机炮脱壳弹，正面无效，但可以打穿侧裙板、顶甲、尾甲、外挂油箱与光学窗口，是检验薄弱点的好工具。' },
  /* ---- missiles, rockets, bombs, the iron lump (appended: the regression tools select rounds by index 0-7).
     attack: 'direct' along the line of sight; 'top' / 'lob' / 'drop' come down onto the aimed point at `dive` deg below the horizon (shotRay).
     model / launch / trail / sc / spin: the replay body (70b_munitions.js), launch sound, smoke trail, model scale, roll rate.
     breach: contact explosion breaches up to contactBreachT(fill) mm of steel (pen0 = that thickness, compared with the normal thickness). ---- */
  { id: 'javelin', icon: 'TA', cn: 'FGM-148 标枪 反坦克导弹 (攻顶)', short: 'JAVELIN', gun: 'FGM-148 "Javelin" · Ø127 mm 串联聚能 · 红外成像 · 攻顶', cat: '导弹', type: 'heat', tandem: true, cal: 127, mass: 11.8, v0: 190, pen0: 800, kv: 0, fill: 2.2, fuze: 0,
    norm: 0, rico: [72, 82], expo: 1.0, spallN: 40, spallCone: 10, spallV: 1.0, kb: 120, color: '#ffb35a', len: 1.08, model: 'javelin', launch: 'rocket', trail: true, sc: 1.2, spin: 0.8, attack: 'top', dive: 55,
    desc: '发射后不管的攻顶导弹：先爬升到约 150 m，再以约 55° 俯冲砸向炮塔顶或发动机舱这些最薄的部位。串联战斗部 (反应装甲后约 750-800 mm)，瞄准点就是它俯冲落下的位置。' },
  { id: 'rpg7', icon: 'RG', cn: 'RPG-7 · PG-7VR 串联火箭弹', short: 'PG-7VR', gun: 'RPG-7V · PG-7VR "Resume" · 105 + 64 mm 串联', cat: '火箭弹', type: 'heat', tandem: true, cal: 105, mass: 4.5, v0: 280, pen0: 650, kv: 0.0006, fill: 1.0, fuze: 0,
    norm: 0, rico: [70, 80], expo: 1.0, spallN: 34, spallCone: 11, spallV: 1.0, kb: 140, color: '#ffc95a', len: 1.0, model: 'rpg', launch: 'rocket', trail: true, sc: 1.4, spin: 8,
    desc: '单兵火箭筒的串联破甲火箭弹：64 mm 前置装药引爆反应装甲，105 mm 主装药约 600-650 mm。打不穿 T-90M 正面，但侧面、尾部和顶部都扛不住；有效射程短，速度约 280 m/s。' },
  { id: 'grad', icon: 'RK', cn: '9M22U 冰雹 122 mm 杀爆火箭弹', short: '9M22U GRAD', gun: 'BM-21 "Grad" · 122 mm · 弹头 18.4 kg / 6.4 kg TNT', cat: '火箭弹', type: 'he', breach: true, cal: 122, mass: 45, v0: 420, pen0: 45, kv: 0, fill: 6.4, fuze: 0,
    norm: 0, rico: [88, 90], expo: 1.0, spallN: 0, spallCone: 90, spallV: 0.5, kb: 200, color: '#ff7a3a', len: 2.87, model: 'grad', launch: 'rocket', trail: false, sc: 1.0, spin: 2.5, attack: 'lob', dive: 48,
    desc: '火箭炮齐射的 122 mm 杀爆火箭弹，弹道末段约 48° 落下。接触爆炸能炸穿约 45 mm 钢板：直接命中发动机舱盖或炮塔顶会在车内爆炸；落在厚装甲上只能炸坏外部附件、反应装甲和行走机构。' },
  { id: 'fab250', icon: 'BM', cn: 'FAB-250 M-62 航空炸弹', short: 'FAB-250', gun: 'FAB-250 M-62 · 227 kg · 100 kg TNT · 自由落体', cat: '航弹', type: 'he', breach: true, cal: 325, mass: 227, v0: 280, pen0: 111, kv: 0, fill: 100, fuze: 0,
    norm: 0, rico: [88, 90], expo: 1.0, spallN: 0, spallCone: 90, spallV: 0.5, kb: 130, color: '#ff4a2a', len: 1.59, model: 'bomb', launch: 'drop', trail: false, sc: 1.0, spin: 0.25, attack: 'drop', dive: 82,
    desc: '250 kg 级通用航弹，100 kg TNT。几乎垂直砸下，接触爆炸能炸穿约 110 mm 钢板：顶甲、发动机舱盖和侧甲都会被炸开，冲击波在车内爆开；外面的附件、反应装甲、裙板和履带在几米内被扫光。' },
  { id: 'iron', icon: 'FE', cn: '高空坠落的 300 kg 实心铸铁块', short: '铁坨', gun: '铸铁 · 无炸药 · 无尖头 · 落速约 150 m/s · 3.4 MJ', cat: '其他', type: 'blunt', look: 'ap', cal: 380, mass: 300, v0: 150, pen0: 0, kv: 0, fill: 0, fuze: 0,
    blunt: { D: 0.38, eta: 0.55 }, norm: 0, rico: [52, 70], expo: 1.0, spallN: 46, spallCone: 55, spallV: 0.5, kb: 70, color: '#c2b8aa', len: 0.62, model: 'iron', launch: 'drop', trail: false, sc: 1.0, spin: 0.9, attack: 'drop', dive: 84,
    desc: '一块 300 kg 的实心铸铁从高空掉下来 (约 150 m/s，3.4 MJ)。没有炸药，也没有尖头：靠整块冲塞剪切钢板 (钝头冲塞模型)，能砸穿 40-60 mm 的炮塔顶和 20 mm 的发动机舱盖，砸碎反应装甲和外部附件；碰上厚装甲就自己碎成几大块弹开。' },
  // index 13 (appended: 0-12 keep their indices).  FAB-1000: 1042 kg, 476 kg TNT (WWII-era FAB-1000 data; the 1000-kg class carries ~46-50 % explosive)
  { id: 'fab1000', icon: 'BM', cn: 'FAB-1000 航空炸弹', short: 'FAB-1000', gun: 'FAB-1000 · 1042 kg · 476 kg TNT · 自由落体', cat: '航弹', type: 'he', breach: true, cal: 630, mass: 1042, v0: 290, pen0: 187, kv: 0, fill: 476, fuze: 0,
    norm: 0, rico: [88, 90], expo: 1.0, spallN: 0, spallCone: 90, spallV: 0.5, kb: 130, color: '#ff3018', len: 3.09, model: 'bomb', launch: 'drop', trail: false, sc: 1.94, spin: 0.15, attack: 'drop', dive: 80,
    desc: '1000 kg 级航弹，476 kg TNT，是 FAB-250 的近 5 倍。接触爆炸能炸穿约 190 mm 钢板；冲击的冲量能把 46 t 的坦克推开、掀翻甚至翻过来，在地上炸出直径约 10 m、深 2 m 多的弹坑，车辆会滑进坑里。几米内的近失弹就足以掀翻坦克，十米内炸断履带、扫光附件。' }
];
/* blunt heavy body (the iron lump): plugging energy of a plate E = tau * PI * D * T^2 / 2 (shear of a plug of the contact diameter D), a cast-iron body that shatters
   puts only eta of its energy into it.  Expressed as the steel thickness it can plug at normal incidence: P = sqrt(2 eta E / (tau PI D)) (mm); P is proportional to v. */
const BLUNT_TAU = 4.5e8;
function bluntPen(sh, v) { const b = sh.blunt, E = 0.5 * sh.mass * v * v; return Math.sqrt(2 * b.eta * E / (BLUNT_TAU * PI * b.D)) * 1000; }
for (const s of SHELLS) if (s.type === 'blunt') s.pen0 = Math.round(bluntPen(s, s.v0));
/** steel a charge of W kg TNT breaches in contact (mm): ~24 mm for 1 kg, 45 mm for the 6.4 kg of a Grad, 111 mm for the 100 kg of a FAB-250 */
function contactBreachT(W) { return 24 * Math.cbrt(Math.max(W, 0)); }
/** ... and at a stand-off of r metres: falls off with the scaled distance, to half at r0 = 0.12 W^1/3 (0.56 m for 100 kg, 0.22 m for 6.4 kg) */
function breachAt(W, r) { return contactBreachT(W) / (1 + Math.pow(Math.max(r, 0) / (0.12 * Math.cbrt(Math.max(W, 1e-3))), 1.5)); }
/** attack profile in words (UI) */
function attackText(sh) { return ({ top: '攻顶 · 俯冲 ' + sh.dive + '°', lob: '弧线落下 · ' + sh.dive + '°', drop: '自由落体 · ' + sh.dive + '°' })[sh.attack] || '直射 (沿视线)'; }
/** the munition's own line of fire for an aim along the camera ray (o, d): direct fire IS the camera ray; top attack / lobbed rocket / bomb / iron lump come down
    onto the aimed point (the first armour the camera ray meets) along the camera's azimuth, sh.dive degrees below the horizon.  null when nothing is aimed at. */
function shotRay(o, d, sh) {
  if (!sh.attack || sh.attack === 'direct') return { o, d };
  const h = collectHits(o, d, 400, true)[0];
  let p;
  if (h) p = o.clone().addScaledVector(d, h.t0);
  else { const g = vsGroundHit(o, d); if (!g || vsHullDist(g.p) > VS_NEAR_MAX) return null; p = g.p; }      // aimed at the ground beside the vehicle: it comes down there (a near miss, unless its dive meets the vehicle on the way)
  const az = new Vector3(d.x, 0, d.z); if (az.lengthSq() < 1e-6) az.set(0, 0, -1); az.normalize();
  const dv = sh.dive * DEG, D = new Vector3(az.x * Math.cos(dv), -Math.sin(dv), az.z * Math.cos(dv)).normalize();
  return { o: p.clone().addScaledVector(D, -80), d: D, aim: p };
}
const SHELL_BY_ID = Object.fromEntries(SHELLS.map(s => [s.id, s]));

function shellAtRange(sh, R) {
  const v = sh.v0 * Math.exp(-sh.kv * R);
  const pen = sh.type === 'heat' || sh.breach ? sh.pen0 : sh.type === 'blunt' ? bluntPen(sh, v) : sh.pen0 * Math.pow(v / sh.v0, 1.43);
  return { v, pen };
}

/* effective required penetration for a plate of normal thickness Tn (mm, quality-weighted) hit at theta (deg) */
function requiredPen(sh, Tn, th) {
  if (sh.breach) return Tn;                                                           // contact explosion: breaches the plate's normal thickness, whatever the angle
  if (sh.type === 'blunt') return Tn / Math.max(Math.cos(Math.min(th, 78) * DEG), 0.2);   // a plug along the line of sight, no normalisation of a blunt body
  if (sh.type === 'heat' || sh.type === 'he') return Tn / Math.max(Math.cos(Math.min(th, 80) * DEG), 0.17);
  let eff = Math.max(0, th - sh.norm);
  const om = sh.cal / Math.max(Tn, 1);
  if (om > 1) eff *= Math.max(0.35, 1 - 0.18 * (om - 1));
  return Tn / Math.pow(Math.max(Math.cos(eff * DEG), 0.1), sh.expo);
}
function ricoProb(sh, th, Tn) {
  if (sh.type === 'he') return 0;
  let p = smoothstep(sh.rico[0], sh.rico[1], th);
  const om = sh.cal / Math.max(Tn, 1);
  if (sh.type !== 'heat' && sh.type !== 'blunt') { if (om > 3) p = 0; else if (om > 2) p *= 0.5; }      // a blunt lump glances off a slope whatever its size
  return p;
}
/* residual state after perforating a plate that required `req` mm */
function residualAfter(sh, st, req) {
  if (sh.type === 'he') return { P: 0, v: 0 };
  if (sh.type === 'blunt') { const P2 = Math.sqrt(Math.max(0, st.P * st.P - req * req)); return { P: P2, v: st.v * P2 / Math.max(st.P, 1) }; }   // the plug took E ~ req^2 out of E ~ P^2
  if (sh.type === 'heat') return { P: Math.max(0, st.P - req), v: st.v };
  if (sh.type === 'apfsds') { const P2 = Math.max(0, st.P - req); return { P: P2, v: st.v * (0.62 + 0.38 * P2 / Math.max(st.P, 1)) }; }
  const r = Math.min(req / Math.max(st.P, 1), 0.9995), f = Math.sqrt(1 - Math.pow(r, 1.4));
  return { P: st.P * Math.pow(f, 1.43), v: st.v * f };
}

/* reactive armour: multiplier applied to the penetration capacity when a brick fires */
function eraEffect(sh) {
  switch (sh.type) {
    case 'heat': return sh.tandem ? { mult: 0.90, trig: 0.97, note: '串联前级引爆反应装甲 (-10%)' } : { mult: 0.27, trig: 0.97, note: '反应装甲起爆 — 射流被扰动 (-73%)' };
    case 'apfsds': return { mult: 0.78, trig: 0.85, note: '反应装甲冲击 — 弹杆偏转/断裂 (-22%)' };
    case 'apds': return { mult: 0.68, trig: 0.75, note: '反应装甲冲击 — 弹芯受扰 (-32%)' };
    case 'ap': return { mult: 0.92, trig: 0.40, note: '反应装甲起爆 (-8%)' };
    case 'blunt': return { mult: 0.93, trig: 0.30, note: '铁坨砸中反应装甲 — 盒子被压瘪引爆 (-7%)' };
    default: return { mult: 1.0, trig: 0.9, note: '反应装甲被引爆' };
  }
}

/* -------------------------- ray collection ---------------------------------- */
const _hitsCache = [];
function collectHits(o, d, maxT = 120, armorOnly = false) {
  const hits = [], gone = TANK.blown;                        // a blown-off turret (and gun) no longer sits where its armour solids are: ignore them
  for (const s of TANK.solids) {
    if (gone && s.part !== 'hull') continue;
    const r = s.ray(o, d, maxT);
    if (r) hits.push({ type: 'armor', solid: s, t0: r.t0, t1: r.t1, nIn: r.nIn, nOut: r.nOut, iIn: r.iIn, iOut: r.iOut });      // iIn / iOut: indices of the entry / exit planes of the solid (real battle damage, 74_damage_geo.js)
  }
  if (!armorOnly) for (const m of TANK.modules) {
    if (m.gone || gone && m.frame !== 'hull' || m.type === 'ammo' && m.rounds <= 0) continue;      // m.gone: an external fuel drum that was torn off (75_breakage.js); an empty rack stops nothing
    for (const v of m.vols) {
      const r = v.ray(o, d);
      if (r && r[1] > 1e-5 && r[0] < maxT) hits.push({ type: 'module', mod: m, vol: v, t0: Math.max(r[0], 0), t1: r[1] });
    }
  }
  hits.sort((a, b) => a.t0 - b.t0);
  return hits;
}

/* ---------------------- hover analysis (armour viewer) ----------------------- */
/** at (optional): the world entry point - an earlier hole, crater or gouge there weakens the plate (cumulative damage, 62_cumulative.js vsScarAt) */
function evalPlateHit(sh, rg, h, dir, P0, at) {
  const nIn = h.nIn || dir.clone().negate();
  const cosT = clamp(Math.abs(dir.dot(nIn)), 0.02, 1), th = Math.acos(cosT) / DEG;
  const los = (h.t1 - h.t0) * 1000;                // mm along the line of sight inside the volume
  const Tn = los * cosT;                           // normal thickness
  const qf = (sh.type === 'heat' || sh.type === 'he') ? h.solid.qce : h.solid.q;       // composite armour resists chemical energy better
  const scar = at ? vsScarAt(h.solid, at) : null;
  const Teq = Tn * qf * (scar ? scar.f : 1);
  const req = requiredPen(sh, Teq, th), pr = scar && scar.hole ? 0 : ricoProb(sh, th, Teq);      // (nothing to glance off inside a hole)
  const pen = P0 === undefined ? rg.pen : P0;
  return { solid: h.solid, nIn, th, los, Tn, Teq, req, pr: h.solid.noRico ? 0 : pr, pen, losEq: los * qf, qf, margin: pen - req, scar };
}

/** analyse a ray against the vehicle. Returns null if nothing is hit. */
function analyzeRay(o, d, sh, range) {
  const rg = shellAtRange(sh, range);
  const hits = collectHits(o, d, 120, false);
  const first = hits.find(h => h.type === 'armor');
  if (!first) return null;
  let capP = rg.pen, eraInfo = null, main = first;
  if (first.solid.era) {                                   // reactive armour first: report the real armour behind it
    const ef = eraEffect(sh);
    const m2 = hits.find(h => h.type === 'armor' && !h.solid.era && h.t0 >= first.t1 - 2e-3);
    if (m2) { eraInfo = { solid: first.solid, mult: ef.mult, trig: ef.trig, note: ef.note, P0: capP }; capP = capP * ef.mult; main = m2; }
  }
  const e = evalPlateHit(sh, rg, main, d, capP, o.clone().addScaledVector(d, main.t0));
  e.era = eraInfo; e.pen0 = rg.pen;
  e.point = o.clone().addScaledVector(d, first.t0);
  e.dist = first.t0;
  e.rg = rg;
  if (sh.type === 'he') e.verdict = e.pen >= e.req ? 'pen' : 'nopen';
  else if (e.pr >= 0.85) e.verdict = 'rico';
  else e.verdict = e.pen >= e.req ? (e.pr > 0.25 ? 'pen_rico' : 'pen') : (e.pr > 0.25 ? 'nopen_rico' : 'nopen');
  // straight-line preview of everything behind (ignores deflection and energy loss)
  e.behind = [];
  let capB = capP;
  const seen = new Set([main.solid.id]);
  for (const h of hits) {
    if (h === first || h === main || h.t0 < main.t1 - 1e-4) continue;
    if (h.type === 'armor') {
      if (h.solid.era || seen.has(h.solid.id)) continue; seen.add(h.solid.id);
      const ev2 = evalPlateHit(sh, rg, h, d, capB, o.clone().addScaledVector(d, h.t0));
      capB = Math.max(0, residualAfter(sh, { P: capB, v: rg.v }, ev2.req).P);
      e.behind.push({ kind: 'plate', cn: h.solid.cn, t: ev2.Tn, th: ev2.th, req: ev2.req, leftover: capB, t0: h.t0 });
    } else if (!e.behind.some(x => x.kind === 'mod' && x.id === h.mod.id)) e.behind.push({ kind: 'mod', id: h.mod.id, cn: h.mod.cn, type: h.mod.type, t0: h.t0 });
    if (e.behind.length > 12) break;
  }
  e.behind.sort((a, b) => a.t0 - b.t0);
  e.segs = hits.filter(h => h !== first && h !== main && h.t0 >= main.t1 - 1e-4 && !(h.solid && h.solid.era)).slice(0, 16).map(h => ({ kind: h.type === 'armor' ? 'plate' : 'mod', t0: h.t0, t1: h.t1, mod: h.mod ? h.mod.type : null }));
  e.first = { t0: first.t0, t1: main.t1 };
  return e;
}

function verdictText(v) {
  return ({ pen: '可击穿', nopen: '无法击穿', rico: '极可能跳弹', pen_rico: '可击穿 · 有跳弹风险', nopen_rico: '无法击穿 · 易跳弹' })[v] || v;
}
function verdictClass(v) { return ({ pen: 'ok', pen_rico: 'warn', nopen: 'bad', nopen_rico: 'bad', rico: 'rico' })[v] || 'bad'; }

/* penetration table as shown in War Thunder style card */
const RANGES = [0, 100, 500, 1000, 1500, 2000];
function penTable(sh) { return RANGES.map(r => ({ r, pen: shellAtRange(sh, r).pen, v: shellAtRange(sh, r).v })); }

function initBallistics() { APP.shell = SHELLS[2]; APP.range = 1000; }

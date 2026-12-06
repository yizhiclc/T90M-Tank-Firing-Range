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
    desc: '1000 kg 级航弹，476 kg TNT，是 FAB-250 的近 5 倍。接触爆炸能炸穿约 190 mm 钢板；冲击的冲量能把 46 t 的坦克推开、掀翻甚至翻过来，在地上炸出直径约 10 m、深 2 m 多的弹坑，车辆会滑进坑里。几米内的近失弹就足以掀翻坦克，十米内炸断履带、扫光附件。' },
  // index 14 (appended: 0-13 keep their indices).  The pig: 300 kg at 2 km/s - 600 MJ, the momentum of a 14-inch battleship shell - in a body of water-like tissue
  // with no strength: it splashes instead of drilling, and punches out what cannot hold it (pigPunch below; impact, splash, throw and steam in 61_sim.js)
  { id: 'pig', icon: 'PG', cn: '以 2 km/s 飞来的 300 kg 猪', short: '猪', gun: '活猪 · 300 kg · 撞击速度 2000 m/s (约 6 马赫) · 600 MJ ≈ 143 kg TNT', cat: '其他', type: 'pig', look: 'ap', cal: 560, mass: 300, v0: 2000, pen0: 0, kv: 0, fill: 0, fuze: 0,
    norm: 0, rico: [88, 90], expo: 1.0, spallN: 60, spallCone: 60, spallV: 0.45, kb: 400, color: '#ff9fb4', len: 1.9, model: 'pig', trail: 'pig', sc: 1.0, spin: 0.25,
    desc: '一头 300 kg 的猪以 2 km/s (约 6 马赫) 撞上来：动能 600 MJ，约等于 143 kg TNT，动量和一发 14 英寸战列舰炮弹相当。猪和水差不多重、几乎没有强度，钻不进厚装甲，会像高速水柱一样溅开；但它在约 0.6 ms 内把约 1000 MN 压在 0.25 m² 上，能把正面约 32 cm 以内的钢板整块冲塞出去 (68° 的上前甲上只剩约 10 cm)。打不穿也会砸出宽浅的坑、压爆一片反应装甲、扫掉附件，冲量能把整车推开甚至掀翻，打中炮塔会把它从座圈上撞飞；冲进车内的碎肉和过热蒸汽会在车里炸开。' },
  /* ---- indices 15-25 (appended: 0-14 keep theirs).  New mechanics: du (pyrophoric spall, 61), hesh (squash head: scabbing, 61 heshHit), eraMult (an EFP is only
     weakened by reactive armour), attack 'mine' (it goes off on the ground under the aimed point, 61 near-miss path), type 'fire' (a Molotov: no penetration,
     an outside fire, 61 molotov), launch 'drone' / 'throw' / 'none' (sounds). ---- */
  { id: 'du120', icon: 'DU', cn: '贫铀尾翼稳定脱壳穿甲弹 (120 mm)', short: 'M829A4', gun: '120 mm M256 · M829A4 · 贫铀长杆', type: 'apfsds', du: true, cal: 25, mass: 10, v0: 1650, pen0: 880, kv: 0.00005, fill: 0, fuze: 0,
    norm: 0, rico: [64, 78], expo: 1.05, spallN: 80, spallCone: 15, spallV: 0.8, kb: 660, color: '#c8d0a0', len: 0.78,
    desc: '美军第五代 120 mm 贫铀长杆弹 (约 1650 m/s)，穿深与 3BM60 相当或略强。贫铀在侵彻时会“自锐” (绝热剪切让弹头一直保持尖锐)，碎屑在空气中自燃 (约 3000 °C)：击穿后车内的碎片更容易点燃弹药和燃油，弹孔周围也被烧黑。' },
  { id: 'hesh', icon: 'HS', cn: '碎甲弹 (HESH，120 mm 线膛炮)', short: 'HESH', gun: '120 mm L30A1 线膛炮 (挑战者 2) · L31A7 · 4 kg 塑性炸药', type: 'hesh', look: 'he', cal: 120, mass: 17.1, v0: 670, pen0: 150, kv: 0.00018, fill: 4.0, fuze: 0,
    norm: 0, rico: [72, 84], expo: 1.0, spallN: 0, spallCone: 60, spallV: 0.5, kb: 300, color: '#e6d36a', len: 0.6,
    desc: '塑性炸药的碎甲弹：薄壁弹体撞上装甲后压扁成一块“炸药饼”再起爆，冲击波穿过钢板，在内壁反射成拉伸波，把一大块钢片崩下来打进车内——钢板本身不会被打穿。对均质钢板约在 1.25 倍口径 (约 150 mm) 以内有效；复合装甲 (各层阻抗不同)、裙板、间隔装甲和反应装甲都能让它失效，只剩表面爆炸。' },
  { id: 'fpv', icon: 'FP', cn: 'FPV 自杀无人机 (PG-7VL 弹头)', short: 'FPV', gun: 'FPV 穿越机 · PG-7VL 93 mm 单级聚能 · 约 40 m/s', cat: '无人机', type: 'heat', cal: 93, mass: 4.2, v0: 40, pen0: 500, kv: 0, fill: 0.73, fuze: 0,
    norm: 0, rico: [72, 82], expo: 1.0, spallN: 32, spallCone: 11, spallV: 1.0, kb: 22, color: '#ff8f6a', len: 0.75, model: 'fpv', launch: 'drone', trail: false, sc: 1.0, spin: 0, attack: 'top', dive: 30,
    desc: '乌克兰战场上大量使用的第一人称视角穿越机，挂一枚 RPG-7 的 PG-7VL 单级破甲弹头 (93 mm，约 500 mm)，以约 40 m/s 撞向操作员选中的薄弱处。单级装药会被反应装甲大幅削弱，所以它专挑车尾、发动机舱盖、炮塔尾舱和顶部。瞄准点就是撞击点，从视线方向约 30° 俯冲撞来。' },
  { id: 'rkg3', icon: 'RK', cn: '无人机投掷的 RKG-3 反坦克手雷', short: 'RKG-3', gun: '多旋翼无人机悬停投掷 · RKG-3M · 聚能约 160 mm · 稳定伞', cat: '无人机', type: 'heat', cal: 70, mass: 1.07, v0: 24, pen0: 160, kv: 0, fill: 0.5, fuze: 0,
    norm: 0, rico: [74, 84], expo: 1.0, spallN: 18, spallCone: 12, spallV: 1.0, kb: 14, color: '#d9c27a', len: 0.36, model: 'rkg3', launch: 'drop', trail: false, sc: 1.4, spin: 0.6, attack: 'drop', dive: 87,
    desc: '无人机悬停在约 30 m 高处，把一枚老式 RKG-3M 反坦克手雷扔下来，稳定伞让它头朝下落下 (约 24 m/s)。小口径聚能装药只能打穿约 160 mm：顶甲 (40 mm)、发动机舱盖 (20 mm) 和炮塔顶扛不住，但射流细、后效小；砸在反应装甲上基本无效。' },
  { id: 'lancet', icon: 'LC', cn: '柳叶刀-3 巡飞弹', short: 'LANCET-3', gun: 'ZALA Lancet-3 · 3 kg 聚能-破片战斗部 · 俯冲约 80 m/s', cat: '无人机', type: 'heat', cal: 115, mass: 12, v0: 80, pen0: 300, kv: 0, fill: 1.4, fuze: 0,
    norm: 0, rico: [70, 80], expo: 1.0, spallN: 36, spallCone: 12, spallV: 1.0, kb: 40, color: '#c7cfd6', len: 1.65, model: 'lancet', launch: 'drone', trail: false, sc: 1.0, spin: 0.2, attack: 'top', dive: 65,
    desc: '前后两组 X 形翼的巡飞弹：在目标上空盘旋，光电导引头锁定后以约 80 m/s 大角度俯冲撞下。3 kg 聚能-破片战斗部约能打穿 300 mm：顶甲、发动机舱和车尾都扛不住，单级装药碰上反应装甲会被大幅削弱。' },
  { id: 'smart155', icon: 'EF', cn: 'SMArt 155 末敏弹 (自锻破片)', short: 'SMArt 155', gun: '155 mm 炮射末敏子弹药 · 毫米波 / 红外扫描 · 钽 EFP 约 2000 m/s', cat: '炮兵', type: 'ap', look: 'ap', efp: true, eraMult: 0.65, cal: 60, mass: 1.0, v0: 2000, pen0: 140, kv: 0, fill: 0, fuze: 0,
    norm: 0, rico: [62, 76], expo: 1.0, spallN: 50, spallCone: 32, spallV: 0.6, kb: 520, color: '#e0a060', len: 0.13, model: 'efp', trail: false, sc: 2.0, spin: 6, attack: 'top', dive: 62,
    desc: '155 mm 炮弹在目标区上空抛出两枚子弹药，挂着减速伞边转边落，用毫米波雷达和红外扫描地面，发现坦克就在约 100 m 高处起爆，把钽药型罩锻成一颗约 2000 m/s 的弹丸从斜上方射下来。约 140 mm 的穿深足以打穿顶甲和发动机舱盖，弹孔大、崩落多；反应装甲只能削弱它约三分之一。' },
  { id: 'krasnopol', icon: 'KP', cn: '9K25 红土地 152 mm 激光制导炮弹', short: 'KRASNOPOL', gun: '152 mm 榴弹炮 · 3OF39 · 50 kg · 6.5 kg 装药 · 激光半主动末制导', cat: '炮兵', type: 'he', breach: true, cal: 152, mass: 50, v0: 320, pen0: 45, kv: 0, fill: 6.5, fuze: 0,
    norm: 0, rico: [88, 90], expo: 1.0, spallN: 0, spallCone: 90, spallV: 0.5, kb: 160, color: '#ff8a4a', len: 1.3, model: 'krasnopol', launch: 'drop', trail: false, sc: 1.0, spin: 0.4, attack: 'lob', dive: 45,
    desc: '前沿观察员 (或无人机) 用激光照着目标，炮弹在弹道末段展开舵翼滑翔，朝反射的激光点以约 45° 落下。6.5 kg 装药接触爆炸能炸穿约 45 mm 钢板：打在顶甲或发动机舱盖上就在车内爆炸；打在正面只能炸掉附件和反应装甲。' },
  { id: 'mine', icon: 'MN', cn: 'TM-62M 反坦克地雷', short: 'TM-62M', gun: '反坦克地雷 · 7.5 kg TNT · 压发引信 · 在车下起爆', cat: '地雷', type: 'he', breach: true, cal: 320, mass: 9.5, fragMass: 1.2, v0: 0, pen0: 47, kv: 0, fill: 7.5, fuze: 0,
    norm: 0, rico: [88, 90], expo: 1.0, spallN: 0, spallCone: 90, spallV: 0.5, kb: 100, color: '#8fa36a', len: 0.13, model: 'mine', launch: 'none', trail: false, sc: 1.0, spin: 0, attack: 'mine', dive: 90,
    desc: '经典的苏式反坦克地雷 (7.5 kg TNT)。点击车体或履带，地雷就在那一点正下方被压发：炸断履带、掀掉负重轮、把车底压凹，驾驶员常被震伤，车辆当场瘫痪；车底和侧甲一般不会被炸穿。' },
  { id: 'molotov', icon: 'FB', cn: '燃烧瓶', short: '燃烧瓶', gun: '玻璃瓶 · 约 0.7 L 汽油 + 机油 · 布条引燃 · 手投', cat: '其他', type: 'fire', cal: 80, mass: 1.0, v0: 15, pen0: 0, kv: 0, fill: 0, fuze: 0,
    norm: 0, rico: [89, 90], expo: 1.0, spallN: 0, spallCone: 90, spallV: 0.5, kb: 6, color: '#ffb347', len: 0.3, model: 'molotov', launch: 'throw', trail: false, sc: 1.0, spin: 3, attack: 'lob', dive: 40,
    desc: '二战时对付坦克的老办法：瓶子砸碎，汽油泼开烧几十秒。现代坦克车体密闭，火烧不进去，只会烧黑漆面、熏黑观瞄窗、烧坏帆布和橡胶件；只有落在发动机舱的散热格栅上时，汽油才可能顺着格栅流进发动机舱引起火情。' },
  { id: 'ball12', icon: 'CB', cn: '拿破仑时代 12 磅实心炮弹', short: '12 磅炮弹', gun: '12 磅野战炮 (约 1800 年) · 5.4 kg 铸铁实心球 · Ø117 mm · 初速约 450 m/s', cat: '其他', type: 'blunt', look: 'ap', cal: 117, mass: 5.4, v0: 450, pen0: 0, kv: 0.0007, fill: 0, fuze: 0,
    blunt: { D: 0.117, eta: 0.18 }, norm: 0, rico: [45, 62], expo: 1.0, spallN: 16, spallCone: 50, spallV: 0.4, kb: 160, color: '#a0968c', len: 0.117, model: 'ball', trail: false, sc: 1.0, spin: 4,
    desc: '两百多年前的野战炮实心铸铁弹 (约 0.5 MJ)，在木头和土墙面前很可怕，在现代装甲面前只是一个会碎的铁球：能砸穿约 35 mm 以内的薄钢板 (翼子板、侧裙板)，砸坏观瞄、天线和储物箱；碰上主装甲就碎成几块弹开，斜面上直接跳走。' },
  { id: 'stone', icon: 'ST', cn: '投石机发射的 90 kg 石弹', short: '投石', gun: '中世纪配重投石机 · 90 kg 花岗岩球 · Ø400 mm · 落速约 45 m/s', cat: '其他', type: 'blunt', look: 'ap', cal: 400, mass: 90, v0: 45, pen0: 0, kv: 0, fill: 0, fuze: 0,
    blunt: { D: 0.4, eta: 0.3 }, norm: 0, rico: [40, 60], expo: 1.0, spallN: 0, spallCone: 60, spallV: 0.3, kb: 18, color: '#b5ab9b', len: 0.4, model: 'stone', launch: 'drop', trail: false, sc: 1.0, spin: 1.2, attack: 'lob', dive: 48,
    desc: '攻城用的配重投石机能把 90 kg 的石球抛出几百米，以约 45 m/s 砸下来 (约 0.09 MJ)。这点能量打不穿任何装甲 (约 10 mm)，但足以砸烂天线、潜望镜、灯具、储物箱和炮塔顶上的设备，石球自己碎成几块。' }
];
/* blunt heavy body (the iron lump): plugging energy of a plate E = tau * PI * D * T^2 / 2 (shear of a plug of the contact diameter D), a cast-iron body that shatters
   puts only eta of its energy into it.  Expressed as the steel thickness it can plug at normal incidence: P = sqrt(2 eta E / (tau PI D)) (mm); P is proportional to v. */
const BLUNT_TAU = 4.5e8;
function bluntPen(sh, v) { const b = sh.blunt, E = 0.5 * sh.mass * v * v; return Math.sqrt(2 * b.eta * E / (BLUNT_TAU * PI * b.D)) * 1000; }
for (const s of SHELLS) if (s.type === 'blunt') s.pen0 = Math.round(bluntPen(s, s.v0));
/* the pig: 300 kg of water-like tissue (1050 kg/m3, no strength), Ø0.56 m.  It cannot drill into armour like a rod: its stagnation pressure 1/2 rho v^2 = 2.1 GPa is
   far below the ~5-6 GPa a steel target resists a penetrator with, so it flows out sideways like a jet of water hitting a wall.  But it does so with ~1 GN on its
   0.25 m2 for ~0.6 ms, after the ~8.7 GPa water-hammer spike of the first ~80 us: a plate that cannot carry that in shear round the footprint loses a disc of
   the pig's diameter (plugging).  pigPunch(T, vn): the plate (T m) under the column arriving at the normal speed vn (the tangential part slides along it):
     m_p du/dt = A P(t) - F_s,  P = rho (vn - u)^2 + the decaying hammer spike (half: the snout arrives first),  F_s = tau pi D T (1 - x / x_sep),
     separated at x = 0.5 T + 4 mm; the column (L = m / (rho A) = 1.16 m) is used up once it has all arrived.
   tau 0.85 GPa (armour steel in dynamic shear) gives 325 mm at 2000 m/s square on - between the plug model with the full spike (365) and Cour-Palais' hypervelocity
   crater depth (170 mm) x 1.8 for a plate's ballistic limit (306) - 164 mm at 60 deg, 103 mm on the 68 deg glacis. */
const PIG = { rho: 1050, D: 0.56, tau: 8.5e8, hk: 0.5, rhoS: 7850, cw: 3500 };
PIG.A = PI * PIG.D * PIG.D / 4;
/** pressure at the pig / steel interface in the first instant (water and steel Hugoniots, Pa) */
function pigHammer(vn) {
  let lo = 0, hi = vn;
  for (let i = 0; i < 40; i++) { const u = (lo + hi) / 2, w = vn - u; if (PIG.rho * (1483 + 1.79 * w) * w > PIG.rhoS * (4570 + 1.49 * u) * u) lo = u; else hi = u; }
  return PIG.rhoS * (4570 + 1.49 * lo) * lo;
}
/** { sep: punched through, uSep / uEnd: speed of the plug when it tears free / when the column has all arrived, frac: share of the pig still to come when it tore
    free (it streams in behind the plug), xMax: how far the plug moved (m: the plate bulges in by that much when it holds), mp: plug mass (kg) } */
function pigPunch(T, vn, mass = 300) {
  const A = PIG.A, L = mass / (PIG.rho * A), mp = PIG.rhoS * A * Math.max(T, 1e-4), Fs0 = PIG.tau * PI * PIG.D * T, xs = 0.5 * T + 0.004, th = PIG.D / 2 / PIG.cw, Ph = PIG.hk * pigHammer(vn);
  let t = 0, x = 0, u = 0, s = 0, sep = false, uSep = 0, sSep = 0, xMax = 0; const dt = Math.min(1e-6, L / Math.max(vn, 50) / 400);
  while (s < L && t < 0.02) {
    const vr = Math.max(vn - u, 0), Pst = PIG.rho * vr * vr, P = Pst + Math.max(0, Ph * vr / Math.max(vn, 1) - Pst) * Math.max(0, 1 - t / th);
    const Fs = sep ? 0 : Fs0 * Math.max(0, 1 - x / xs); let a = (P * A - Fs) / mp; if (!sep && u <= 0 && a < 0) a = 0;
    u = Math.max(0, u + a * dt); x += u * dt; s += vr * dt; t += dt; if (x > xMax) xMax = x;
    if (!sep && x >= xs) { sep = true; uSep = u; sSep = s; }
    if (!sep && u <= 0 && t > 2 * th) break;                                          // the plate holds: the rest of the pig flows away sideways
  }
  return { sep, uSep, uEnd: u, frac: sep ? Math.max(0, 1 - sSep / L) : 0, xMax: sep ? T : xMax, mp };
}
/** steel (mm) the pig punches through square on at the normal speed vn: tabulated once (100 m/s steps, ~20 ms) */
const PIG_CAP = (() => { const out = []; for (let v = 0; v <= 2600; v += 100) { if (v < 100) { out.push(0); continue; } let lo = 0, hi = 0.9; for (let i = 0; i < 22; i++) { const T = (lo + hi) / 2; if (pigPunch(T, v).sep) lo = T; else hi = T; } out.push(lo * 1000); } return out; })();
function pigCap(vn) { const f = clamp(vn, 0, 2599.9) / 100, i = Math.floor(f), u = f - i; return PIG_CAP[i] + (PIG_CAP[i + 1] - PIG_CAP[i]) * u; }
/** depth (m) of the dish it splashes into armour it cannot punch: Cour-Palais' hypervelocity crater in steel, ~(vn)^2/3 (170 mm at 2 km/s square on) */
function pigCrater(vn) { return 0.17 * Math.pow(Math.max(vn, 0) / 2000, 2 / 3); }
for (const s of SHELLS) if (s.type === 'pig') s.pen0 = Math.round(pigCap(s.v0));
U.pigCap.value = PIG_CAP.slice();                                      // (the armour overlay's copy, 20_materials.js)
/** steel a charge of W kg TNT breaches in contact (mm): ~24 mm for 1 kg, 45 mm for the 6.4 kg of a Grad, 111 mm for the 100 kg of a FAB-250 */
function contactBreachT(W) { return 24 * Math.cbrt(Math.max(W, 0)); }
/** ... and at a stand-off of r metres: falls off with the scaled distance, to half at r0 = 0.12 W^1/3 (0.56 m for 100 kg, 0.22 m for 6.4 kg) */
function breachAt(W, r) { return contactBreachT(W) / (1 + Math.pow(Math.max(r, 0) / (0.12 * Math.cbrt(Math.max(W, 1e-3))), 1.5)); }
/** attack profile in words (UI) */
function attackText(sh) { return ({ top: '攻顶 · 俯冲 ' + sh.dive + '°', lob: '弧线落下 · ' + sh.dive + '°', drop: '自由落体 · ' + sh.dive + '°', mine: '埋设 · 在瞄准点正下方起爆' })[sh.attack] || '直射 (沿视线)'; }
/** the munition's own line of fire for an aim along the camera ray (o, d): direct fire IS the camera ray; top attack / lobbed rocket / bomb / iron lump come down
    onto the aimed point (the first armour the camera ray meets) along the camera's azimuth, sh.dive degrees below the horizon.  null when nothing is aimed at. */
function shotRay(o, d, sh) {
  if (!sh.attack || sh.attack === 'direct') return { o, d };
  if (sh.attack === 'mine') {                     // a mine: it lies on the ground right under the aimed point (a track, a road wheel, the belly) and goes off there
    const h0 = collectHits(o, d, 400, true)[0]; let p0;
    if (h0) p0 = o.clone().addScaledVector(d, h0.t0);
    else { const g = vsGroundHit(o, d); if (!g || vsHullDist(g.p) > VS_NEAR_MAX) return null; p0 = g.p; }
    const G = new Vector3(p0.x, vsGround(p0.x, p0.z), p0.z);
    return { o: G.clone().add(new Vector3(0, 0.04, 0)), d: new Vector3(0, 1, 0), aim: G, mine: true };
  }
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
  const pen = sh.type === 'heat' || sh.breach || sh.type === 'hesh' ? sh.pen0 : sh.type === 'fire' ? 0 : sh.type === 'blunt' ? bluntPen(sh, v) : sh.type === 'pig' ? pigCap(v) : sh.pen0 * Math.pow(v / sh.v0, 1.43);
  return { v, pen };
}
/** the pig against a slope: only the normal part of its speed loads the plate (the rest slides along it) - the factor on the normal thickness that says the same */
function pigSlopeK(sh, th) { return pigCap(sh.v0) / Math.max(pigCap(sh.v0 * Math.cos(Math.min(th, 86) * DEG)), 4); }

/* effective required penetration for a plate of normal thickness Tn (mm, quality-weighted) hit at theta (deg); S: the plate (HESH needs to know what it is) */
function requiredPen(sh, Tn, th, S) {
  if (sh.type === 'fire') return 1e5;                                                 // a Molotov gets through nothing
  if (sh.type === 'hesh') return S && (S.type === 'composite' || S.era) ? 1e4 : Tn * (1 + 0.45 * (1 - Math.cos(Math.min(th, 80) * DEG)));   // the scab limit of homogeneous steel (composite: the layers scatter the wave)
  if (sh.breach) return Tn;                                                           // contact explosion: breaches the plate's normal thickness, whatever the angle
  if (sh.type === 'blunt') return Tn / Math.max(Math.cos(Math.min(th, 78) * DEG), 0.2);   // a plug along the line of sight, no normalisation of a blunt body
  if (sh.type === 'pig') return Tn * pigSlopeK(sh, th);                                // a plug of the normal thickness, loaded by the normal part of the speed only
  if (sh.type === 'heat' || sh.type === 'he') return Tn / Math.max(Math.cos(Math.min(th, 80) * DEG), 0.17);
  let eff = Math.max(0, th - sh.norm);
  const om = sh.cal / Math.max(Tn, 1);
  if (om > 1) eff *= Math.max(0.35, 1 - 0.18 * (om - 1));
  return Tn / Math.pow(Math.max(Math.cos(eff * DEG), 0.1), sh.expo);
}
function ricoProb(sh, th, Tn) {
  if (sh.type === 'he' || sh.type === 'pig' || sh.type === 'fire') return 0;                              // (a body of no strength does not bounce: on a slope it smears along it)
  let p = smoothstep(sh.rico[0], sh.rico[1], th);
  const om = sh.cal / Math.max(Tn, 1);
  if (sh.type !== 'heat' && sh.type !== 'blunt') { if (om > 3) p = 0; else if (om > 2) p *= 0.5; }      // a blunt lump glances off a slope whatever its size
  return p;
}
/* residual state after perforating a plate that required `req` mm */
function residualAfter(sh, st, req) {
  if (sh.type === 'he' || sh.type === 'hesh' || sh.type === 'fire') return { P: 0, v: 0 };
  if (sh.type === 'blunt' || sh.type === 'pig') { const P2 = Math.sqrt(Math.max(0, st.P * st.P - req * req)); return { P: P2, v: st.v * P2 / Math.max(st.P, 1) }; }   // the plug took E ~ req^2 out of E ~ P^2
  if (sh.type === 'heat') return { P: Math.max(0, st.P - req), v: st.v };
  if (sh.type === 'apfsds') { const P2 = Math.max(0, st.P - req); return { P: P2, v: st.v * (0.62 + 0.38 * P2 / Math.max(st.P, 1)) }; }
  const r = Math.min(req / Math.max(st.P, 1), 0.9995), f = Math.sqrt(1 - Math.pow(r, 1.4));
  return { P: st.P * Math.pow(f, 1.43), v: st.v * f };
}

/* reactive armour: multiplier applied to the penetration capacity when a brick fires */
function eraEffect(sh) {
  if (sh.eraMult) return { mult: sh.eraMult, trig: 0.9, note: '反应装甲起爆 — 自锻弹丸被削弱 (-' + Math.round((1 - sh.eraMult) * 100) + '%)' };     // an EFP: short and fat, the flyer plates only bend it
  switch (sh.type) {
    case 'heat': return sh.tandem ? { mult: 0.90, trig: 0.97, note: '串联前级引爆反应装甲 (-10%)' } : { mult: 0.27, trig: 0.97, note: '反应装甲起爆 — 射流被扰动 (-73%)' };
    case 'apfsds': return { mult: 0.78, trig: 0.85, note: '反应装甲冲击 — 弹杆偏转/断裂 (-22%)' };
    case 'apds': return { mult: 0.68, trig: 0.75, note: '反应装甲冲击 — 弹芯受扰 (-32%)' };
    case 'ap': return { mult: 0.92, trig: 0.40, note: '反应装甲起爆 (-8%)' };
    case 'blunt': return { mult: 0.93, trig: clamp(0.5 * sh.mass * sh.v0 * sh.v0 / 1e7, 0.03, 0.3), note: (sh.id === 'iron' ? '铁坨' : sh.short) + '砸中反应装甲 — 盒子被压瘪引爆 (-7%)' };      // (the lump's 3.4 MJ: 30 %; a cannonball's 0.5 MJ, a stone's 0.09: hardly)
    case 'hesh': return { mult: 0, trig: 0.95, note: '碎甲弹压爆反应装甲盒' };
    case 'fire': return { mult: 1, trig: 0, note: '燃烧瓶砸在反应装甲盒上' };
    case 'pig': return { mult: 0.97, trig: 1.0, note: '猪撞上反应装甲 — 数 GPa 的冲击直接引爆炸药，飞板挡不住 300 kg 的猪 (-3%)' };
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
  const req = requiredPen(sh, Teq, th, h.solid), pr = scar && scar.hole ? 0 : ricoProb(sh, th, Teq);      // (nothing to glance off inside a hole)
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

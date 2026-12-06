'use strict';
/* ============================================================================
   75_breakage.js : real destruction of everything that is mounted ON the armour   [prefix br / BR]
   ----------------------------------------------------------------------------
   Attachments (lamps, stowage boxes, side screens, nets, sights, hinges, reactive tiles ...) are named sets of triangles of the stock meshes (registry ATT in 30_geom.js).
     brPlanShot(rep, blasts)  called at the end of simulateShot(): which attachments are hit by the round or caught by an explosion, how badly, when.  Pure data, deterministic for the seed, its own random
                              generator (the ballistic outcome of a shot does not change).  rep.brk.stages = [{ att, T, lvl, blasts, hits }]   lvl 1 bent / holed, 2 torn, 3 blown off
     brBegin(rep)             startReplay(): the stages join the attachment's history; ballistics see the new state from the next shot on (Solid.blown -> disabled)
     brAt(rep, T)             every frame of a replay: each attachment shows the newest stage that exists at replay time T; debris flies by T, so everything can be scrubbed
     brClear()                repair: the stock geometry is back
   A stage is built when it is needed (brBuildStage): the stock triangles of the attachment are collapsed in their merged mesh and a bent / torn copy of them is shown instead;
   whatever lost its mounting becomes debris (75c_debris.js).  Reactive tiles that fired have their own builder (75b_break_era.js).
   ============================================================================ */

/* How a kind of fitting breaks.  zGone / zBend: scaled distance R / W^(1/3) (m, kg TNT) inside which it is torn apart / still visibly bent;  push: largest dent (m);  fold, foldL: crumpling (amplitude, wavelength, m);
   tilt: largest bend about its mounting (rad);  sag: torn ends hang down (m);  steel: the back of its skin is bare steel;  hole: factor on the radius of a shot hole;  n: number of pieces it breaks into;  v: launch speed;  stub: what stays at the mounting (m) */
const BR_KIND = {
  sheet:  { zGone: 0.58, zBend: 1.85, push: 0.085, fold: 0.024, foldL: 0.14, tilt: 0.80, sag: 0,    steel: 1, hole: 1.15, n: [2, 5], v: 1.0, stub: 0.030 },
  box:    { zGone: 0.56, zBend: 1.85, push: 0.100, fold: 0.030, foldL: 0.19, tilt: 0.42, sag: 0,    steel: 1, hole: 1.15, n: [3, 7], v: 0.9, stub: 0.030 },
  tube:   { zGone: 0.46, zBend: 1.50, push: 0.060, fold: 0.015, foldL: 0.16, tilt: 0.42, sag: 0,    steel: 1, hole: 1.10, n: [1, 4], v: 0.8, stub: 0.030 },
  bar:    { zGone: 0.44, zBend: 1.60, push: 0.090, fold: 0.012, foldL: 0.22, tilt: 0.60, sag: 0.02, steel: 0, hole: 1.70, n: [2, 5], v: 0.9, stub: 0.030 },
  lamp:   { zGone: 0.95, zBend: 2.20, push: 0.028, fold: 0.009, foldL: 0.07, tilt: 1.15, sag: 0,    steel: 1, hole: 1.60, n: [2, 5], v: 1.1, stub: 0.025 },
  optic:  { zGone: 0.42, zBend: 1.60, push: 0.022, fold: 0.007, foldL: 0.10, tilt: 0.22, sag: 0,    steel: 1, hole: 1.20, n: [2, 5], v: 0.6, stub: 0.050 },
  net:    { zGone: 0.78, zBend: 1.60, push: 0.060, fold: 0.030, foldL: 0.13, tilt: 0,    sag: 0.11, steel: 0, hole: 2.60, n: [1, 3], v: 0.6, stub: 0.050 },
  rope:   { zGone: 0.42, zBend: 1.30, push: 0.080, fold: 0.012, foldL: 0.26, tilt: 0,    sag: 0.09, steel: 0, hole: 1.80, n: [1, 2], v: 0.6, stub: 0.050 },
  fabric: { zGone: 0.78, zBend: 1.80, push: 0.070, fold: 0.036, foldL: 0.11, tilt: 0.20, sag: 0.06, steel: 0, hole: 1.60, n: [1, 4], v: 0.6, stub: 0.040 },
  rubber: { zGone: 0.58, zBend: 1.70, push: 0.095, fold: 0.018, foldL: 0.22, tilt: 0.70, sag: 0.02, steel: 0, hole: 1.15, n: [2, 4], v: 0.8, stub: 0.030 },
  whip:   { zGone: 0.80, zBend: 2.40, push: 0.050, fold: 0.010, foldL: 0.30, tilt: 1.20, sag: 0,    steel: 0, hole: 2.50, n: [1, 2], v: 0.9, stub: 0.060 },
  heavy:  { zGone: 0.19, zBend: 0.75, push: 0.010, fold: 0.000, foldL: 0.20, tilt: 0.16, sag: 0,    steel: 0, hole: 1.00, n: [1, 2], v: 0.5, stub: 0.015 },
  vent:   { zGone: 1.00, zBend: 1.60, push: 0.015, fold: 0.004, foldL: 0.30, tilt: 0.30, sag: 0,    steel: 1, hole: 1.10, n: [1, 1], v: 4.0, vMax: 9, stub: 0 },      // blow-off panels of the bustle magazine: pop out in one piece, straight up off the roof (75d brChunks)
  era:    { zGone: 0.24, zBend: 1.10, push: 0.034, fold: 0.011, foldL: 0.09, tilt: 0.24, sag: 0,    steel: 1, hole: 1.15, n: [2, 4], v: 0.8, stub: 0.020 },
  link:   { zGone: 0.17, zBend: 0.40, push: 0.010, fold: 0.000, foldL: 0.20, tilt: 0,    sag: 0,    steel: 0, hole: 1.10, n: [1, 2], v: 0.7, stub: 0 },        // track links
  wheel:  { zGone: 0.15, zBend: 0.62, push: 0.034, fold: 0.008, foldL: 0.17, tilt: 0,    sag: 0,    steel: 0, hole: 1.10, n: [2, 4], v: 0.5, stub: 0.090 },    // road wheels (their rubber tyres are separate 'rubber' items)
  chain:  { zGone: 0, zBend: 1, push: 0, fold: 0, foldL: 1, tilt: 0, sag: 0, steel: 0, hole: 1, n: [1, 1], v: 0, stub: 0 }                                      // the track as a whole: free ends hang down
};
const BR_FRAG = { sheet: 1, box: 1, tube: 0.8, rubber: 0.7, fabric: 1, era: 0.5 };                                        // kinds whose skin is riddled by the splinters of an exploding shell
const BR_BURN = { rubber: 1, fabric: 1, net: 1, rope: 1 };                     // what a petrol fire chars and holes (the Molotov: 'burn' blasts); steel it leaves alone
const BR_ERA_KG = 0.45;                                         // explosive effect of one reactive tile on its surroundings (kg TNT)
const BR_MERGE = 0.15;                                          // events on one attachment closer than this (display s) are one stage
const BR = { atts: new Map(), mats: new Map(), bk: { groups: new Map(), todo: [], dirty: false, except: null }, seq: 0, off: false, hooked: false, touched: new Set(), wrecked: new Set(), wreckedAtt: new Set(), reps: new Set(), stat: { built: 0, ms: 0, tris: 0 } };
const _brV = new Vector3(), _brW = new Vector3(), _brX = new Vector3();

/* ------------------------------ registry ------------------------------ */
/** collects the tagged pieces of every mesh, the plates and the reactive tiles into attachments (end of buildTank) */
function brRegister() {
  const A = BR.atts; A.clear();
  const partOf = (o) => { for (let p = o; p; p = p.parent) { if (p === TANK.gun) return 'gun'; if (p === TANK.turret) return 'turret'; if (p === TANK.hull) return 'hull'; } return null; };
  const get = (id, part) => {
    let a = A.get(id); if (a) return a;
    const d = ATT.defs.get(id) || { cn: id, kind: 'sheet' }, kind = BR_KIND[d.kind] ? d.kind : 'sheet';
    a = { id, cn: d.cn || id, kind, K: BR_KIND[kind], part, def: d, pieces: [], solids: [], own: new Set(), era: null, M: null, inv: null, parent: afPart(part), stages: [], cur: null, lvl: 0, prep: false };
    A.set(id, a); return a;
  };
  const add = (id, o, start, count, whole, solid) => {
    const part = partOf(o); if (!part) return; const a = get(id, part); if (a.part !== part) { console.warn('attachment on two parts', id); return; }
    a.pieces.push({ mesh: o, start, count, whole: !!whole, solid: solid || null, inst: -1, flags: null });
    for (let p = o; p; p = p.parent) if (TANK.skirtRail && p === TANK.skirtRail) a.parent = TANK.skirtRail;
  };
  const cnt = (o) => { const g = o.geometry; return g.index ? g.index.count : g.attributes.position.count; };
  const byName = new Map();
  TANK.root.traverse(o => { if (!o.isMesh) return; if (o.userData.pieces) for (const p of o.userData.pieces) add(p.att, o, p.start, p.count); if (o.name && o.name.startsWith('plate:') && !o.userData.pieces) byName.set(o.name.slice(6), o); });
  for (const m of ATT.meshes) add(m.id, m.mesh, 0, cnt(m.mesh), true);
  for (const d of ATT.defs.values()) for (const sid of !A.has(d.id) && (ATT.defs.has(d.id + '_L') || ATT.defs.has(d.id + '_R')) ? [] : d.solids || []) {          // (the side-less template of a mirrored item has no existence of its own)
    const S = TANK.solidById[sid]; if (!S) { if (A.has(d.id)) console.warn('attachment', d.id, ': unknown solid', sid); continue; }
    const o = S.mesh || byName.get(sid);
    if (o) add(d.id, o, 0, cnt(o), true, S); else if (!A.has(d.id)) continue;
    const a = A.get(d.id); if (!a) continue; a.solids.push(S); a.own.add(S.id); if (S.skirt && TANK.skirtRail) a.parent = TANK.skirtRail;
  }
  for (const S of TANK.eraSolids) {
    const a = get(S.id, S.part); a.cn = S.cn; a.kind = 'era'; a.K = BR_KIND.era; a.era = S; a.solids.push(S); a.own.add(S.id); a.M = S.eraM.clone(); a.inv = S.eraM.clone().invert(); a.parent = TANK.eraMeshes[S.part];
    a.pieces.push({ mesh: S.eraMesh, start: 0, count: cnt(S.eraMesh), whole: false, solid: S, inst: S.eraIdx, flags: null });
  }
  BR.ownS = new Map(); for (const a of A.values()) if (!a.era) for (const S of a.solids) BR.ownS.set(S.id, a);                       // plates that are fittings themselves (fender plates, sight housings ...)
  brRegisterGear(get, cnt);
  brSplitNumbers();
  if (!BR.hooked && typeof APP !== 'undefined') { BR.hooked = true; APP.onFrame.push(brFrame); setTimeout(brWarm, 2600); }
}
/** track links, road wheels and their tyres are instances: one attachment per instance, in the instance's own frame */
function brRegisterGear(get, cnt) {
  const inst = {}; TANK.root.traverse(o => { if (o.isInstancedMesh && /^gr(Track|Wheel|Tyre|WheelBolt)[LR]$/.test(o.name)) inst[o.name] = o; });
  for (const sd of ['L', 'R']) {
    const side = sd === 'L' ? '左' : '右', one = (id, cn, kind, names, i, mount) => {
      const a = get(id, 'hull'), M = new Matrix4(); a.cn = cn; a.kind = kind; a.K = BR_KIND[kind]; inst[names[0]].getMatrixAt(i, M); a.M = M; a.inv = M.clone().invert(); a.parent = inst[names[0]].parent; a.side = sd; a.idx = i;
      const p = new Vector3(mount[0] * (sd === 'L' ? 1 : -1), mount[1], mount[2]).applyMatrix4(M); a.def = Object.assign({}, a.def, { mount: [[p.x, p.y, p.z]] });
      for (const n of names) if (inst[n]) a.pieces.push({ mesh: inst[n], start: 0, count: cnt(inst[n]), whole: false, solid: null, inst: i, flags: null });
    };
    const tr = inst['grTrack' + sd]; if (tr) { for (let i = 0; i < tr.count; i++) one('gr_link_' + sd + i, side + '履带板', 'link', ['grTrack' + sd], i, [0, 0, 0]); const c = get('gr_chain_' + sd, 'hull'); c.kind = 'chain'; c.K = BR_KIND.chain; c.cn = side + '履带'; c.side = sd; c.prep = true; c.nS = 0; c.tris = 0; }
    const wh = inst['grWheel' + sd]; if (wh) for (let i = 0; i < wh.count; i++) {
      const wid = 'gr_wheel_' + sd + (i + 1); one(wid, side + ' ' + (i + 1) + ' 号负重轮', 'wheel', ['grWheel' + sd, 'grWheelBolt' + sd], i, [0.02, 0, 0]); one('gr_tyre_' + sd + (i + 1), side + ' ' + (i + 1) + ' 号负重轮胶胎', 'rubber', ['grTyre' + sd], i, [0.15, 0.335, 0]);
      const a = BR.atts.get(wid); for (const k of ['_o', '_i', '_h']) { const S = TANK.solidById[wid + k]; if (S && a) { a.solids.push(S); a.own.add(S.id); BR.ownS.set(S.id, a); } }   // its discs and hub (40b_gear_data.js): gone with the wheel
    }
  }
  // the tyre is vulcanised on the whole rim, not at one point
  const KT = Object.assign({}, BR_KIND.rubber, { zGone: 0.36, zBend: 1.25, tilt: 0, push: 0.03, stub: 0, n: [2, 3] });
  for (const a of BR.atts.values()) if (a.id.startsWith('gr_tyre_')) { a.K = KT; const s = a.side === 'L' ? 1 : -1, m = []; for (let k = 0; k < 12; k++) for (const x of [0.15, -0.15]) m.push(new Vector3(x * s, Math.cos(k * 0.5236) * 0.325, Math.sin(k * 0.5236) * 0.325).applyMatrix4(a.M).toArray()); a.def.mount = m; }
}
/** a broken track: the links next to the gap are no longer held, the free ends hang down (a stage of the 'chain' attachment carries the new instance matrices) */
function brTrackGap(rep, list) {
  for (const sd of ['L', 'R']) {
    const tr = [...BR.atts.values()].filter(a => a.kind === 'link' && a.side === sd), N = tr.length, chain = BR.atts.get('gr_chain_' + sd); if (!N || !chain) continue;
    const nw = list.filter(s => s.att.kind === 'link' && s.att.side === sd && s.lvl >= 3); if (!nw.length) continue;
    const T0 = Math.min(...nw.map(s => s.T)) + 0.03, gone = new Set(tr.filter(a => a.lvl >= 3 || nw.some(s => s.att === a)).map(a => a.idx)), poses = new Map(), X = new Vector3(), Y = new Vector3(), Z = new Vector3(), dn = new Vector3(0, -1, 0);
    for (let i = 0; i < N; i++) {                                // a short run of links between two gaps is held by nothing: it falls
      if (!gone.has(i) || gone.has((i + 1) % N)) continue; const run = []; for (let k = 1; k < 12; k++) { const j = (i + k) % N; if (gone.has(j)) break; run.push(j); } if (run.length >= 9 || run.some(j => tr[j].M.elements[13] < 0.17)) continue;
      for (const j of run) { gone.add(j); const e = list.find(s => s.att === tr[j] && s.T > T0 - BR_MERGE - 0.05); if (e) e.lvl = 3; else list.push({ att: tr[j], rep, T: T0 + 0.02, blasts: [], hits: [], fire: false, fall: true, seed: 0, lvl: 3, kmax: 0 }); }
    }
    const M = (i) => tr[(i % N + N) % N].M, p = M(1).elements[13] !== undefined ? new Vector3().setFromMatrixPosition(M(10)).distanceTo(new Vector3().setFromMatrixPosition(M(11))) : 0.137;
    for (const g of gone) for (const dir of [1, -1]) {
      if (gone.has(((g + dir) % N + N) % N)) continue; const ch = []; for (let k = 1; k <= 6; k++) { const i = ((g + dir * k) % N + N) % N, c = new Vector3().setFromMatrixPosition(M(i)); if (gone.has(i) || c.y < 0.17) break; ch.push(i); }                    // links lying on the ground stay where they are
      if (ch.length < 2) continue; const m = ch.length, far = M(ch[m - 1]), J = new Vector3().setFromMatrixPosition(far); far.extractBasis(X, Y, Z); J.addScaledVector(Z, dir * p / 2);                         // joint at the end that is still held
      for (let k = m - 1; k >= 0; k--) {
        const B = M(ch[k]), w = smoothstep(0, 1, (m - k) / m) * 0.86; B.extractBasis(X, Y, Z); const d = Z.clone().multiplyScalar(-dir).lerp(dn, w).normalize(), Z2 = d.clone().multiplyScalar(-dir); Z2.addScaledVector(X, -Z2.dot(X)).normalize(); const Y2 = new Vector3().crossVectors(Z2, X).normalize();
        const c = J.clone().addScaledVector(d, p / 2); if (c.y < 0.06) c.y = 0.06; J.addScaledVector(d, p); if (J.y < 0.05) J.y = 0.05; poses.set(ch[k], new Matrix4().makeBasis(X, Y2, Z2).setPosition(c));
      }
    }
    list.push({ att: chain, rep, T: T0, blasts: [], hits: [], fire: false, seed: 0, lvl: 1, kmax: 0, poses, lost: gone.size });
  }
}
/** matrix mesh -> attachment frame of a piece */
function brPieceM(a, pc) {
  if (pc.inst >= 0) return null;                                // reactive tile: its own unit orientation is the attachment frame
  const part = afPart(a.part), M = new Matrix4(); let o = pc.mesh, any = false;
  for (; o && o !== part; o = o.parent) { if (o.matrixAutoUpdate) o.updateMatrix(); M.premultiply(o.matrix); any = true; }
  if (a.inv) M.premultiply(a.inv);
  const e = M.elements; for (let i = 0; i < 16; i++) if (Math.abs(e[i] - (i % 5 === 0 ? 1 : 0)) > 1e-7) return M;
  return null;
}
/** the tactical number is painted on the cover panels: the part of the decal that lies over a tile belongs to that tile (it bends and flies away with it) */
function brSplitNumbers() {
  for (const dm of TANK.decals) {
    const u = dm.userData.decal; if (!u || !u.lift) continue; dm.updateMatrix();
    const W = dm.geometry.parameters ? dm.geometry.parameters.width : 0.58, H = dm.geometry.parameters ? dm.geometry.parameters.height : 0.29, at = dm.position.clone().addScaledVector(u.n, 0);
    const base = new Matrix4().compose(u.p0.clone().addScaledVector(u.n, u.lift), dm.quaternion, new Vector3(1, 1, 1));
    let rest = [[[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]]]; const pos = [], uv = [], pcs = [];
    const emit = (poly) => { const v0 = pos.length / 3; for (let i = 1; i < poly.length - 1; i++) for (const p of [poly[0], poly[i], poly[i + 1]]) { pos.push(p[0], p[1], 0); uv.push(p[0] / W + 0.5, p[1] / H + 0.5); } return [v0, pos.length / 3 - v0]; };
    for (const S of TANK.eraSolids) {
      if (S.part !== 'turret') continue; const zt = new Vector3(0, 0, 1).transformDirection(S.eraM); if (zt.dot(u.n) < 0.98) continue;
      const rel = S.eraM.clone().invert().multiply(base), c = new Vector3().applyMatrix4(rel); if (Math.abs(c.z) > 0.08) continue;
      const [w, h] = S.eraSize, hp = [[1, 0, w / 2], [-1, 0, w / 2], [0, 1, h / 2], [0, -1, h / 2]].map(q => {                    // half planes of the tile in decal coordinates: A x + B y <= C
        const n = new Vector3(q[0], q[1], 0), ex = new Vector3(1, 0, 0).transformDirection(rel), ey = new Vector3(0, 1, 0).transformDirection(rel); return [n.dot(ex), n.dot(ey), q[2] + 0.002 - n.dot(c)]; });
      const cut = (poly, A, B, C) => { const inn = []; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], a = A * p[0] + B * p[1] - C, b = A * q[0] + B * q[1] - C; if (a <= 0) inn.push(p); if ((a < 0 && b > 0) || (a > 0 && b < 0)) { const t = a / (a - b); inn.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } return inn; };
      const next = [];
      for (let poly of rest) { for (const [A, B, C] of hp) { const o = cut(poly, -A, -B, -C); if (o.length > 2) next.push(o); poly = cut(poly, A, B, C); if (poly.length < 3) break; } if (poly.length > 2) { const [s, n] = emit(poly); pcs.push({ att: S.id, start: s, count: n }); } }
      rest = next;
    }
    if (!pcs.length) continue;
    for (const poly of rest) emit(poly);
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    const nn = new Float32Array(pos.length); for (let i = 2; i < nn.length; i += 3) nn[i] = 1; g.setAttribute('normal', new BufferAttribute(nn, 3)); g.computeBoundingSphere(); g.computeBoundingBox();
    dm.geometry = g; dm.position.copy(at);
    for (const p of pcs) BR.atts.get(p.att).pieces.push({ mesh: dm, start: p.start, count: p.count, whole: false, solid: null, inst: -1, flags: null });
  }
}
/** everything the planner needs to know about an attachment (computed once, when it is first near a shot): samples on its surface, size, armour next to it, where it is mounted.  Attachment frame. */
function brPrep(a) {
  if (a.prep) return a; a.prep = true;
  const T3 = [], W = []; let tot = 0; a.tris = 0; a.box = new Box3();
  for (const pc of a.pieces) {
    if (pc.mesh.userData.decal) continue;
    const sp = brFromGeo(pc.mesh.geometry, pc.start / 3, (pc.start + pc.count) / 3, brPieceM(a, pc)); a.tris += sp.n;
    for (let t = 0; t < sp.n; t++) { const w = sp.area(t); tot += w; W.push(tot); T3.push(sp, t); for (let q = 0, o = t * sp.k; q < 3; q++, o += sp.s) a.box.expandByPoint(_brV.set(sp.a[o], sp.a[o + 1], sp.a[o + 2])); }
  }
  const N = clamp(Math.round(tot / 0.0016), 24, 110), S = a.S = new Float32Array(N * 3), c = a.c = new Vector3(); a.area = tot; a.nS = tot > 0 ? N : 0;
  for (let i = 0, k = 0; i < a.nS; i++) {
    const r = (i + 0.5) / N * tot; while (k < W.length - 1 && W[k] < r) k++;
    const sp = T3[k * 2], o = T3[k * 2 + 1] * sp.k, s = sp.s; let u = (0.5 + i * 0.7548776662) % 1, v = (0.5 + i * 0.5698402910) % 1; if (u + v > 1) { u = 1 - u; v = 1 - v; }
    for (let q = 0; q < 3; q++) S[i * 3 + q] = sp.a[o + q] * (1 - u - v) + sp.a[o + s + q] * u + sp.a[o + 2 * s + q] * v;
    c.x += S[i * 3] / N; c.y += S[i * 3 + 1] / N; c.z += S[i * 3 + 2] / N;
  }
  const sz = a.box.getSize(new Vector3()); a.size = Math.max(sz.x, sz.y, sz.z, 0.02); a.R = a.box.getCenter(_brV).distanceTo(a.box.max);
  // armour next to it, as plane lists in the attachment frame
  const pb = a.box.clone(); if (a.M) pb.applyMatrix4(a.M); pb.expandByScalar(0.17); a.near = [];
  for (const q of TANK.solids) {
    if (q.part !== a.part || q.era || q.kind !== 'armor' || a.own.has(q.id) || q.group === 'internal' || !q.bounds.intersectsBox(pb)) continue;
    const P = new Float64Array(q.planes.length * 4);
    q.planes.forEach((p, i) => { let n = p.n, d = p.d; if (a.M) { _brW.setFromMatrixPosition(a.M); d -= n.dot(_brW); n = _brX.copy(p.n).transformDirection(a.inv); } P[i * 4] = n.x; P[i * 4 + 1] = n.y; P[i * 4 + 2] = n.z; P[i * 4 + 3] = d; });
    a.near.push({ P, id: q.id, n: q.planes.length, S: q, own: BR.ownS.get(q.id) || null });
  }
  // the mounting: samples that touch the armour
  const sd = (x, y, z) => { let m = 1e9, bi = null; for (const q of a.near) { if (q.own) continue; let s = -1e9, k = 0; for (let i = 0; i < q.n; i++) { const v = q.P[i * 4] * x + q.P[i * 4 + 1] * y + q.P[i * 4 + 2] * z - q.P[i * 4 + 3]; if (v > s) { s = v; k = i; } } if (s < m) { m = s; bi = q.P.subarray(k * 4, k * 4 + 3); } } return [m, bi]; };
  const D = []; for (let i = 0; i < a.nS; i++) D.push(sd(S[i * 3], S[i * 3 + 1], S[i * 3 + 2]));
  let pts = [], nn = new Vector3(); a.on = null; const touch = D.filter(d => d[0] <= 0.032).length;
  const fixed = !!a.def.mount && a.def.mount.some(m => { const p = new Vector3(m[0], m[1], m[2]); if (a.inv) p.applyMatrix4(a.inv); return sd(p.x, p.y, p.z)[0] < (m[3] || 0.03) + 0.03; });          // its declared mounting sits on bare armour
  if (!a.M && a.nS && !fixed && touch < Math.max(1, a.nS * 0.02)) { const on = brContacts(a); if (on.length) { a.on = on; if (!a.def.mount) for (const q of on) for (const p of q.pts) pts.push(p); } }          // it stands on another fitting
  if (pts.length) { /* mounted on its neighbours */ } else if (a.def.mount) for (const m of a.def.mount) { const p = new Vector3(m[0], m[1], m[2]); if (a.inv) p.applyMatrix4(a.inv); pts.push([p.x, p.y, p.z]); }
  else {
    let lim = 0.032; const ds = D.map(d => d[0]).sort((x, y) => x - y); if (ds.length && ds[Math.min(2, ds.length - 1)] > lim) lim = ds[Math.min(Math.ceil(ds.length * 0.08), ds.length - 1)] + 0.004;
    D.forEach((d, i) => { if (d[0] <= lim) { pts.push([S[i * 3], S[i * 3 + 1], S[i * 3 + 2]]); if (d[1]) nn.add(_brV.set(d[1][0], d[1][1], d[1][2])); } });
  }
  if (!pts.length && a.nS) pts.push([c.x, c.y, c.z]);
  if (pts.length > 28) { const st = pts.length / 28; pts = Array.from({ length: 28 }, (_, i) => pts[Math.floor(i * st)]); }
  const M = new Vector3(); for (const p of pts) M.add(_brV.set(p[0], p[1], p[2])); M.multiplyScalar(1 / Math.max(1, pts.length));
  const out = c.clone().sub(M); let Nn = nn.lengthSq() > 1e-6 ? nn.normalize() : new Vector3(0, 1, 0);
  if (out.length() > a.size * 0.22) Nn = out.clone().normalize();
  let L = 0.02; for (let i = 0; i < a.nS; i++) L = Math.max(L, (S[i * 3] - M.x) * Nn.x + (S[i * 3 + 1] - M.y) * Nn.y + (S[i * 3 + 2] - M.z) * Nn.z);
  a.mount = { pts, M, N: Nn, L, out: nn.lengthSq() > 0.5 ? nn.clone() : Nn.clone() };
  a.mountS = a.on || a.def.mount && !a.M ? D.map((d, i) => pts.some(p => Math.hypot(p[0] - S[i * 3], p[1] - S[i * 3 + 1], p[2] - S[i * 3 + 2]) < (a.def.mount ? 0.07 : 0.04))) : D.map(d => d[0] <= 0.035);
  return a;
}
/** what carries an attachment that does not touch the bare armour?  Contacts with other attachments: [{ b, pts: contact points in the part frame }] (their plates count through the solids they own) */
function brContacts(a) {
  const box = a.box.clone().expandByScalar(0.05), P = new Vector3(), by = new Map(), put = (b, p) => { let e = by.get(b); if (!e) by.set(b, e = { b, pts: [] }); if (e.pts.length < 80) e.pts.push(p); };
  for (const q of a.near) if (q.own) for (let i = 0; i < a.nS; i++) { const x = a.S[i * 3], y = a.S[i * 3 + 1], z = a.S[i * 3 + 2]; let m = -1e9; for (let k = 0; k < q.n; k++) { const v = q.P[k * 4] * x + q.P[k * 4 + 1] * y + q.P[k * 4 + 2] * z - q.P[k * 4 + 3]; if (v > m) m = v; } if (m < 0.032) put(q.own, [x, y, z]); }
  const G = 0.034, key = (x, y, z) => Math.floor(x / G) + 4096 * Math.floor(y / G) + 16777216 * Math.floor(z / G), own = new Map(), each = (b, f) => { for (const pc of b.pieces) { if (pc.mesh.userData.decal) continue; const g = pc.mesh.geometry, O = g._brO || g.attributes.position.array, M = brPieceM(b, pc); for (let v = pc.start; v < pc.start + pc.count; v++) { P.set(O[v * 3], O[v * 3 + 1], O[v * 3 + 2]); if (M) P.applyMatrix4(M); if (f() === false) return; } } };
  each(a, () => { own.set(key(P.x, P.y, P.z), [P.x, P.y, P.z]); }); for (let i = 0; i < a.nS; i++) own.set(key(a.S[i * 3], a.S[i * 3 + 1], a.S[i * 3 + 2]), [a.S[i * 3], a.S[i * 3 + 1], a.S[i * 3 + 2]]);
  for (const b of BR.atts.values()) {
    if (b === a || b.part !== a.part || b.M || b.kind === 'chain' || b.parent === TANK.skirtRail && a.parent !== TANK.skirtRail) continue; if (!brBoxOf(b).intersectsBox(box)) continue; let n = 0;
    each(b, () => { if (!box.containsPoint(P)) return; let near = null; for (let i = -1; i <= 1 && !near; i++) for (let j = -1; j <= 1 && !near; j++) for (let k = -1; k <= 1 && !near; k++) near = own.get(key(P.x + i * G, P.y + j * G, P.z + k * G)); if (near) { put(b, near); if (++n > 80) return false; } });
  }
  return [...by.values()].filter(e => e.pts.length > 1 || by.size === 1);
}
function brBoxOf(a) { if (a.box0) return a.box0; const B = a.box0 = new Box3(), P = new Vector3(); for (const pc of a.pieces) { if (pc.mesh.userData.decal) continue; const g = pc.mesh.geometry, O = g._brO || g.attributes.position.array, M = brPieceM(a, pc); for (let v = pc.start; v < pc.start + pc.count; v++) { P.set(O[v * 3], O[v * 3 + 1], O[v * 3 + 2]); if (M) P.applyMatrix4(M); B.expandByPoint(P); } } return B; }
/** fittings whose support has been shot away fall down: whatever is no longer connected to the armour through other fittings that still exist (ropes, nets, antennas and canvas carry nothing) */
const BR_WEAK = { rope: 1, net: 1, whip: 1, fabric: 1, lamp: 1, link: 1, chain: 1 };
function brHeld(last) {
  const lvl = (b) => { const s = last && last.get(b); return s ? s.lvl : last ? b.lvl : 0; }, ok = new Set();
  const lost = (q) => { const s = last && last.get(q.b), l = lvl(q.b); if (l >= 3) return 1; if (!s || s.lvl < 2 || !s.blasts.length) return 0; let n = 0; for (const p of q.pts) { let k = 0; for (const w of s.blasts) k = Math.max(k, q.b.K.zGone * w.w / Math.max(0.02, Math.hypot(p[0] - w.p.x, p[1] - w.p.y, p[2] - w.p.z))); if (k > 1) n++; } return n / q.pts.length; };
  for (const a of BR.atts.values()) if (!a.on && lvl(a) < 3) ok.add(a);
  for (let ch = true; ch;) { ch = false; for (const a of BR.atts.values()) if (a.on && !ok.has(a) && lvl(a) < 3 && a.on.some(q => ok.has(q.b) && !BR_WEAK[q.b.kind] && lost(q) < 0.7)) { ok.add(a); ch = true; } }
  return ok;
}
function brFalling(rep, list) {
  if (!BR.held0) BR.held0 = brHeld(null); const last = new Map(); for (const s of list) { const e = last.get(s.att); if (!e || s.T >= e.T) last.set(s.att, s); }
  const ok = brHeld(last);
  for (const a of BR.atts.values()) {
    const e = last.get(a); if (!a.on || ok.has(a) || !BR.held0.has(a) || (e ? e.lvl : a.lvl) >= 3 || a.solids.length && a.solids.every(S => S.disabled) || a.parent === TANK.skirtRail && !TANK.skirtsOn) continue;
    let T = 0; for (const q of a.on) { const s = last.get(q.b); if (s && s.lvl >= 2) T = Math.max(T, s.T); } if (!T) { for (const s of list) if (s.lvl >= 3) T = Math.max(T, s.T); if (!T) continue; }
    if (e && Math.abs(T - e.T) < BR_MERGE) e.lvl = 3; else list.push({ att: a, rep, T: Math.max(T, e ? e.T : 0) + 0.04, blasts: [], hits: [], fire: false, fall: true, seed: 0, lvl: 3, kmax: 0 });
  }
}
const brMountDist = (a, x, y, z) => { let m = 1e9; for (const p of a.mount.pts) { const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y) + (p[2] - z) * (p[2] - z); if (d < m) m = d; } return Math.sqrt(m); };

/** the armour surface under a point of a tile (part frame, looking along -n): { p, n, S } or null */
function brUnder(S, p, n) {
  const d = n.clone().negate(); let best = null, t = 0.45;
  for (const q of TANK.solids) { if (q === S || q.part !== S.part || q.era || q.kind !== 'armor' || q.group === 'internal') continue; const r = q.rayLocal(p, d, t); if (r && r.t0 > 1e-4 && r.t0 < t) { t = r.t0; best = { p: p.clone().addScaledVector(d, r.t0), n: r.nIn.clone(), S: q }; } }
  return best;
}

/* ------------------------------ planning: what does this shot break? ------------------------------ */
/** is the straight line from the explosion to a point of the attachment blocked by armour? */
function brBlocked(o, p, a) {
  const d = _brX.copy(p).sub(o), L = d.length(); if (L < 0.07) return false; d.multiplyScalar(1 / L);
  const x0 = Math.min(o.x, p.x), x1 = Math.max(o.x, p.x), y0 = Math.min(o.y, p.y), y1 = Math.max(o.y, p.y), z0 = Math.min(o.z, p.z), z1 = Math.max(o.z, p.z);
  for (const S of TANK.solids) {
    if (S.disabled || S.era || S.kind !== 'armor' || S.tNom < 8 || a.own.has(S.id)) continue; const b = S.wbounds;
    if (b.min.x > x1 || b.max.x < x0 || b.min.y > y1 || b.max.y < y0 || b.min.z > z1 || b.max.z < z0) continue;
    const r = S.ray(o, d, L - 0.045); if (r && r.t1 > 0.03 && r.t0 < L - 0.045 && r.t1 - r.t0 > 0.004) return true;
  }
  return false;
}
/** the gas of a vented bustle cook-off is a jet going UP out of the roof: full effect on what is above it, falling off quickly to the sides, nothing below */
function brVentF(o, p) {
  const dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z, L = Math.hypot(dx, dy, dz); if (L < 1e-4) return 1;
  const u = dy / L; return u <= 0 ? 0 : 0.15 + 0.85 * smoothstep(0.1, 0.75, u);
}
/** display time at which the nose of the approaching round is still s metres away from its first contact (inverse of the approach curve in bodyStateAt()) */
function brApproachT(rep, s) {
  const A = rep.approach, c = Math.max(0, (A.D0 - A.vS * 1.2) / 1.728); let r = Math.min(s / A.vS, Math.cbrt(s / Math.max(c, 1e-6))); for (let i = 0; i < 24; i++) r = Math.max(0, r - (A.vS * r + c * r * r * r - s) / (A.vS + 3 * c * r * r)); return Math.max(0, rep.T_imp - r);
}
/** the straight pieces of the round's path outside (and through) the vehicle, with display times */
function brPath(rep) {
  const out = [], ks = rep.keys, sh = rep.shell; if (!ks.length) return out;
  const bore = AF_BORE[sh.id] || sh.cal, core = sh.type === 'apfsds' || sh.type === 'apds' ? sh.cal : 0, big = !core && bore >= 90;
  const r0 = core ? dgRadii(sh.type, bore, core, true).rin : bore / 2000 * 1.08, rJet = dgRadii('heat', bore, 0, false).rin;                // a full-calibre body punches a hole of its own diameter
  const A = rep.approach, miss = !rep.out.firstHit && !(rep.era || []).length, P0 = miss ? A.to : ks[0].pos, len = Math.min(A.D0, miss ? 20 : 13), ta = (l) => brApproachT(rep, len - l);
  out.push({ a: P0.clone().addScaledVector(rep.d, -len), d: rep.d.clone(), len, T: ta, r: r0, big, jet: false, first: true });
  if (miss && ks[0].alive === false) return out;                // it went off on the fitting
  if (miss) { out.push({ a: P0.clone(), d: rep.d.clone(), len: 25, T: (l) => rep.T_imp + l / A.vS, r: r0, big, jet: false, first: false }); return out; }            // (it flies past every armour plate, but may still cut an antenna, a net, a track)
  for (let i = 0; i + 1 < ks.length; i++) {
    const a = ks[i], b = ks[i + 1]; if (a.alive === false) break;
    const d = b.pos.clone().sub(a.pos), l = d.length(); if (l < 0.004) continue;
    const jet = sh.type === 'heat'; out.push({ a: a.pos.clone(), d: d.multiplyScalar(1 / l), len: l, T: (q) => a.T + (b.T - a.T) * q / l, r: jet ? rJet : r0, big: big && !jet, jet, first: false });
  }
  return out;
}
/** does a thick ray (radius r) cross the attachment?  Attachment frame; returns { t0, t1, n } along the line or null */
function brRayAtt(a, o, d, len, r) {
  const box = a.box, mn = box.min, mx = box.max; let t0 = 0, t1 = len;
  for (const k of ['x', 'y', 'z']) { const lo = mn[k] - r, hi = mx[k] + r; if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo || o[k] > hi) return null; continue; } let p = (lo - o[k]) / d[k], q = (hi - o[k]) / d[k]; if (p > q) { const s = p; p = q; q = s; } if (p > t0) t0 = p; if (q < t1) t1 = q; if (t0 > t1) return null; }
  const [u, w] = perpBasis(d), R = []; R.push([o.x, o.y, o.z]); for (let k = 0; k < 6; k++) { const c = Math.cos(k * 1.0472) * r * 0.75, s = Math.sin(k * 1.0472) * r * 0.75; R.push([o.x + u.x * c + w.x * s, o.y + u.y * c + w.y * s, o.z + u.z * c + w.z * s]); }
  let m0 = 1e9, m1 = -1e9, n = 0; const cur = a.cur && a.cur.soups ? a.cur.soups.map(q => q.sp) : null;
  const list = cur || a.pieces.filter(pc => !pc.mesh.userData.decal).map(pc => (pc.soup = pc.soup || brFromGeo(pc.mesh.geometry, pc.start / 3, (pc.start + pc.count) / 3, brPieceM(a, pc))));
  for (const sp of list) {
    const A = sp.a, s = sp.s;
    for (let t = 0, i = 0; t < sp.n; t++, i += sp.k) {
      const j = i + s, k = j + s, ex = A[j] - A[i], ey = A[j + 1] - A[i + 1], ez = A[j + 2] - A[i + 2], fx = A[k] - A[i], fy = A[k + 1] - A[i + 1], fz = A[k + 2] - A[i + 2];
      const px = d.y * fz - d.z * fy, py = d.z * fx - d.x * fz, pz = d.x * fy - d.y * fx, det = ex * px + ey * py + ez * pz; if (Math.abs(det) < 1e-12) continue;
      for (const q of R) {
        const sx = q[0] - A[i], sy = q[1] - A[i + 1], sz = q[2] - A[i + 2], bu = (sx * px + sy * py + sz * pz) / det; if (bu < 0 || bu > 1) continue;
        const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, bv = (d.x * qx + d.y * qy + d.z * qz) / det; if (bv < 0 || bu + bv > 1) continue;
        const tt = (fx * qx + fy * qy + fz * qz) / det; if (tt < -r || tt > len + r) continue; n++; if (tt < m0) m0 = tt; if (tt > m1) m1 = tt;
      }
    }
  }
  for (const pc of a.pieces) pc.soup = null;
  return n ? { t0: m0, t1: m1, n } : null;
}
/** how bad is it?  0 nothing, 1 bent / holed, 2 torn, 3 blown off.  Also the strongest blast field on it (1 = torn apart there) */
function brLevel(a, blasts, hits, lvl0) {
  const K = a.K, S = a.S, weak = 1 + 0.18 * lvl0; let gone = 0, mg = 0, mn = 0, kmax = 0;
  for (let i = 0; i < a.nS; i++) {
    let k = 0; for (const b of blasts) { const d = Math.hypot(S[i * 3] - b.p.x, S[i * 3 + 1] - b.p.y, S[i * 3 + 2] - b.p.z), q = K.zGone * b.w * weak / Math.max(d, 0.02); if (q > k) k = q; }
    if (k > kmax) kmax = k; if (k > 1) gone++; if (a.mountS[i]) { mn++; if (k > 1) mg++; }
  }
  const f = gone / Math.max(1, a.nS); let lvl = 0;
  if (kmax > K.zGone / K.zBend * 1.12) lvl = 1;
  if (f > (a.kind === 'era' ? 0.14 : 0.03) || kmax > 1.35 && a.kind !== 'era') lvl = 2;
  if (f > 0.55 || (mn > 1 && mg / mn > 0.8 && f > 0.15)) lvl = 3;
  for (const h of hits) {
    if (h.frag) { lvl = Math.max(lvl, 1); continue; }
    if (a.kind === 'lamp') lvl = Math.max(lvl, a.size > 0.5 && !h.big ? 2 : 3);
    else if (a.kind === 'optic') lvl = Math.max(lvl, h.big ? 3 : 2);
    else if (a.kind === 'whip' || a.kind === 'rope' || a.kind === 'net') lvl = Math.max(lvl, 2);
    else if (a.kind === 'heavy') lvl = Math.max(lvl, h.big ? 2 : 1);
    // steel running gear: a round goes through a link or a wheel and leaves a hole; the track parts only when the hit happens to cut a pin (h.lucky), a road wheel is
    // torn open only by a big shell (h.tear) - blasts close by still bend, tear and throw them (zGone / zBend in BR_KIND)
    else if (a.kind === 'link') lvl = Math.max(lvl, h.lucky ? 3 : h.big ? 2 : 1);
    else if (a.kind === 'wheel') lvl = Math.max(lvl, h.tear ? 2 : 1);
    else if (a.id.startsWith('gr_tyre_')) lvl = Math.max(lvl, 1);
    else lvl = Math.max(lvl, h.big ? (a.size < 0.35 ? 3 : 2) : a.size < 0.16 ? 2 : 1);
  }
  if (a.def.maxLvl) lvl = Math.min(lvl, a.def.maxLvl);
  if (a.size > 2.4 && a.kind !== 'net') lvl = Math.min(lvl, 2);                          // a 5 m fender strip is torn and bent where it was hit, it does not fly off as a whole
  return { lvl: Math.max(lvl, lvl0), raw: lvl, kmax, f };
}
/** the round passes every armour plate but meets a fitting (track, net, antenna ...): the replay is centred on that contact, and shells with an impact fuze go off there */
/** the first fitting a line meets within tMax: { a, t } or null (also asked by 62_cumulative.js: a near miss that clips a fitting first is a hit on it) */
function brAttFirst(o, d, tMax = 60) {
  if (BR.off || !BR.atts.size) return null;
  let best = null, t = tMax;
  for (const a of BR.atts.values()) {
    if (a.lvl >= 3 || a.kind === 'chain' || a.parent === TANK.skirtRail && !TANK.skirtsOn) continue; brPrep(a); if (!a.nS) continue; const M = afPart(a.part).matrixWorld.clone(); if (a.M) M.multiply(a.M); M.invert();
    const h = brRayAtt(a, o.clone().applyMatrix4(M), d.clone().transformDirection(M), tMax, 0.02); if (h && h.t0 < t) { t = h.t0; best = a; }
  }
  return best ? { a: best, t } : null;
}
function brGlance(rep, blasts) {
  const o = rep.o, d = rep.d, f = brAttFirst(o, d, 60), best = f && f.a, t = f ? f.t : 60;
  if (!best || t < 2) return false;
  const p = o.clone().addScaledVector(d, t), A = rep.approach, sh = rep.shell, T = rep.T_imp, D0 = clamp(t, 10, 26), k = rep.keys[0] || {}, V = sh.type === 'he' ? 1 : 0.75, boom = (sh.type === 'he' || sh.type === 'heat') && best.kind !== 'whip' && best.kind !== 'net';
  A.to = p.clone(); A.from = p.clone().addScaledVector(d, -D0); A.D0 = D0;
  rep.keys.length = 0; rep.keys.push(Object.assign({}, k, { tau: 0, T, pos: p.clone(), dir: d.clone(), alive: !boom }), Object.assign({}, k, { tau: 12 / Math.max(rep.rg.v, 50), T: T + 12 / A.vS, pos: p.clone().addScaledVector(d, 12), dir: d.clone(), alive: !boom, fly: true }));
  rep.events.push({ T, kind: 'impact', text: '命中 ' + best.cn + ' — 弹道上没有装甲', cls: 'info', pos: p.clone(), lab: best.cn }); rep.fx.push({ T, kind: 'impactFlash', pos: p.clone(), normal: d.clone().negate(), scale: 0.5 });
  if (boom) {
    const q = p.clone().addScaledVector(d, -0.08); blasts.push({ T, pos: q, W: sh.fill * V, ext: true }); rep.events.push({ T, kind: 'burst', text: (sh.type === 'he' ? '榴弹' : '破甲弹') + '在外部附件上起爆', cls: 'burst', pos: q.clone(), lab: '起爆!' });
    rep.fx.push({ T, kind: 'fireball', pos: q.clone(), scale: sh.type === 'he' ? 0.6 : 0.35 }, { T, kind: 'flash', pos: q.clone(), scale: 1.2 }, { T, kind: 'shock', pos: q.clone(), scale: 0.6 + 0.7 * Math.cbrt(sh.fill) });
  }
  rep.result.headline = '仅命中附件'; rep.result.lines = ['炮弹没有接触装甲，只打中了外部附件: ' + best.cn]; return true;
}
/** called at the end of simulateShot(): blasts = [{ T, pos (world), W (kg), ext }], the fired reactive tiles are in rep.era */
function brPlanShot(rep, blasts) {
  const out = rep.brk = { stages: [], T1: 0, eraLeft: 0 }; if (BR.off || !BR.atts.size) return out;
  if (!rep.out.firstHit && !(rep.era || []).length && !rep.near) brGlance(rep, blasts || (blasts = []));          // (a near miss already knows it reached the ground with nothing in the way)
  const rng = new RNG((rep.seed ^ 0x51ed270b) >>> 0), ops = [], fired = new Map();
  for (const b of blasts || []) if (b.W > 0.02) ops.push({ T: b.T, p: b.pos.clone(), w: Math.cbrt(b.W), W: b.W, ext: b.ext !== false, era: null, vent: !!b.vent, burn: !!b.burn, frag: !b.vent && (rep.shell.type === 'he' || rep.shell.type === 'ap' || rep.shell.type === 'hesh') && b.ext !== false && b.W > 0.3 });     // vent: the gas of the bustle cook-off, under the blow-off panels (no splinters, not screened by the roof it escapes through)
  for (const x of rep.era || []) {
    const S = TANK.solidById[x.id]; if (!S || !S.eraM) continue; S.partObj.updateWorldMatrix(true, false);
    const p = new Vector3(0, 0, S.eraSize[2] * 0.4).applyMatrix4(S.eraM).applyMatrix4(S.partObj.matrixWorld);
    fired.set(x.id, x.T); ops.push({ T: x.T, p, w: Math.cbrt(BR_ERA_KG * clamp(S.eraSize[0] * S.eraSize[1] / 0.115, 0.6, 1.8)), ext: true, era: x.id });
  }
  const path = brPath(rep), invP = {}; for (const k of ['hull', 'turret', 'gun']) { const o = afPart(k); o.updateWorldMatrix(true, false); invP[k] = o.matrixWorld.clone().invert(); }
  const pl = path.map(s => s); let list = [], nFrag = 0;
  for (const a of BR.atts.values()) {
    if (a.lvl >= 3 || a.solids.length && a.solids.every(S => S.disabled) || a.parent === TANK.skirtRail && !TANK.skirtsOn) continue;                  // already gone, or not fitted at the moment
    const inv = a.inv ? a.inv.clone().multiply(invP[a.part]) : invP[a.part], ev = [];
    if (!a.prep) brPrep(a); if (!a.nS) continue;
    const fit = fired.get(a.id); let lastH = null;
    // heavy steel (track links, road wheels and their tyres, heavy fittings) answers the IMPULSE of a blast, which grows ~W^2/3 close in, not its peak pressure (W^1/3):
    // a rocket or a bomb wrecks the running gear from much farther than the cube-root rule says (a FAB-250 breaks the track ~3 m away, a 125 mm HE shell at ~0.3 m)
    const heavyK = a.kind === 'link' || a.kind === 'wheel' || a.kind === 'heavy' || a.id.startsWith('gr_tyre_');
    for (const op of ops) {
      // A heavy charge's pulse is many times longer than a shell's at the same scaled distance, so it wrecks things from further out than the cube-root rule:
      // - reactive cassettes (bolted steel boxes) are ripped off from ~0.8 W^1/3 (FAB-1000 ~6.4 m, FAB-250 ~3.6 m) instead of the 0.24 W^1/3 a shell needs;
      // - the other fittings (sights, boxes, lamps, antennas, the net ...) from up to twice their shell distance (FAB-1000 x2, FAB-250 x1.5);
      // - heavy steel (see heavyK) levels off above ~200 kg at x5 - a FAB-1000 used to "blow away" every track link within 10 m.  Shells keep x1 (below ~5 kg).
      if (op.era === a.id || (op.burn && !BR_BURN[a.kind])) continue; const opw = heavyK && op.W > 5 ? op.w * Math.min(5, Math.pow(op.W / 5, 0.45)) : a.kind === 'era' && op.W > 5 ? op.w * (1 + 2.4 * smoothstep(5, 120, op.W)) : op.W > 5 ? op.w * (1 + smoothstep(5, 200, op.W)) : op.w;
      const c = op.p.clone().applyMatrix4(inv), reach = a.K.zBend * opw * (1 + 0.1 * a.lvl); if (a.box.distanceToPoint(c) > Math.max(reach, op.frag && BR_FRAG[a.kind] ? 2.4 : 0)) continue;
      let dm = 1e9, im = 0; for (let i = 0; i < a.nS; i++) { const d = Math.hypot(a.S[i * 3] - c.x, a.S[i * 3 + 1] - c.y, a.S[i * 3 + 2] - c.z); if (d < dm) { dm = d; im = i; } }
      const fragR = op.frag && BR_FRAG[a.kind] ? 2.4 : 0; if (dm > Math.max(reach, fragR)) continue;
      const M = afPart(a.part).matrixWorld, at = (i) => { const p = new Vector3(a.S[i * 3], a.S[i * 3 + 1], a.S[i * 3 + 2]); if (a.M) p.applyMatrix4(a.M); return p.applyMatrix4(M); };
      let bl = 0; if (!op.vent) for (const i of [im, (im + (a.nS >> 1)) % a.nS, Math.floor(a.nS * 0.27)]) if (brBlocked(op.p, at(i), a)) bl++;
      if (fragR && bl < 2) {                                      // shell splinters riddle thin skins that can see the explosion
        const n = Math.min(Math.round(BR_FRAG[a.kind] * a.area * rng.range(3, 9) / Math.max(0.35, dm * dm)), 7, 72 - nFrag); nFrag += Math.max(0, n);
        for (let q = 0; q < n; q++) { const i = Math.floor(rng.next() * a.nS), p = new Vector3(a.S[i * 3], a.S[i * 3 + 1], a.S[i * 3 + 2]), d = p.clone().sub(c).normalize(); if (p.distanceTo(c) < reach * 0.3) continue; ev.push({ T: op.T + 0.01, h: { o: p.addScaledVector(d, -0.03), d, len: 0.06, r: rng.range(0.0045, 0.010), big: false, jet: false, dg: false, frag: true } }); }
      }
      // the hull's shadow: a shell's blast is screened by the armour between it and the fitting; the wave of a heavy charge is metres long and wraps round
      // the whole vehicle, so the shadow fades out from ~30 to ~400 kg (a FAB-1000 on the turret front used to leave everything behind the turret untouched)
      const sB = smoothstep(30, 400, op.W || 0);
      const f = op.vent ? brVentF(op.p, at(im)) : bl === 3 ? (op.ext ? lerp(0.36, 0.8, sB) : 0) : bl === 2 ? lerp(0.66, 0.9, sB) : bl === 1 ? lerp(0.86, 0.96, sB) : 1; if (dm > reach * f || !f) continue;
      ev.push({ T: op.T + dm * 0.02, b: { p: c, w: opw * f * rng.range(0.92, 1.08), W: op.W || 0 } });
    }
    for (const s of pl) {
      const o = s.a.clone().applyMatrix4(inv), d = s.d.clone().transformDirection(inv), h = brRayAtt(a, o, d, s.len, s.r); if (!h) continue;
      const p0 = o.clone().addScaledVector(d, h.t0); if (lastH && lastH.distanceTo(p0) < 0.12 + s.r) continue; lastH = o.clone().addScaledVector(d, h.t1);               // (the path is cut into pieces at every plate: the same hole again)
      const dgHole = !a.lvl && a.solids.length && a.solids.some(S => S.kind === 'armor' && !S.era && (rep.dmg || []).some(q => q.S === S && q.kind !== 'rico' && q.kind !== 'dish'));       // an armour-type plate gets its hole from 74_damage_geo.js
      ev.push({ T: s.T(clamp(h.t0, 0, s.len)), h: { o: o.addScaledVector(d, h.t0), d, len: h.t1 - h.t0, r: s.r * a.K.hole, big: s.big, jet: s.jet, dg: !!dgHole,
        lucky: a.kind === 'link' && s.r > 0.015 && rng.next() < (s.big ? 0.5 : 0.16),             // lucky: the pin of a track link is cut (a rod or a small shell rarely does it, a big shell often)
        tear: a.kind === 'wheel' && s.big && rng.next() < 0.3 } });                                // a big shell tears the light-alloy wheel open now and then
    }
    if (fit !== undefined) ev.push({ T: fit, fire: true });
    if (!ev.length) continue;
    ev.sort((x, y) => x.T - y.T);
    let lvl = a.lvl, st = null;
    const close = () => {
      if (!st) return;
      if (st.fire) { st.lvl = 3; st.kmax = 3; } else { const q = brLevel(a, st.blasts, st.hits.filter(h => !h.dg || a.kind === 'optic'), lvl); st.lvl = q.lvl; st.kmax = q.kmax; if (!q.raw || (q.raw < lvl && !st.hits.length && q.kmax < 0.75)) { st = null; return; } if (a.kind !== 'optic' && st.hits.length && st.hits.every(h => h.dg) && q.kmax < 0.45) { st = null; return; }
        // right at a heavy charge (from 50 kg) the detonation shock itself sets the cassette's explosive off: it explodes instead of just tearing away
        if (a.era && q.kmax > 2.5 && st.blasts.some(b => b.W >= 50)) { st.fire = true; st.lvl = 3; st.kmax = 3; } }
      for (const h of st.hits) h.dg = false;                    // the wreck replaces the drawn fitting, so it carries the shot holes itself (the bores of 74_damage_geo.js switch off with it)
      list.push(st); lvl = st.lvl; st = null;
    };
    for (const e of ev) {
      if (lvl >= 3) break;
      if (st && e.T - st.T > BR_MERGE) { close(); if (lvl >= 3) break; }
      if (!st) st = { att: a, rep, T: e.T, blasts: [], hits: [], fire: false, seed: 0, lvl: 0, kmax: 0 };
      if (e.b) st.blasts.push(e.b); if (e.h) st.hits.push(e.h); if (e.fire) { st.fire = true; st.T = Math.min(st.T, e.T); }
    }
    if (lvl < 3) close();
  }
  for (const s of list.slice()) {                               // a tyre cannot stay where its wheel has been torn away
    if (s.att.kind !== 'wheel' || s.lvl < 2) continue; const t = BR.atts.get(s.att.id.replace('wheel', 'tyre')); if (!t || t.lvl >= 3) continue; const e = list.find(q => q.att === t && q.T > s.T - BR_MERGE);
    if (e) { e.lvl = 3; e.kmax = Math.max(e.kmax, 0.9); e.T = Math.min(e.T, s.T); list = list.filter(q => q.att !== t || q.T <= e.T); } else if (!list.some(q => q.att === t && q.lvl >= 3)) list.push({ att: t, rep, T: s.T + 0.005, blasts: s.blasts, hits: s.hits, fire: false, seed: 0, lvl: 3, kmax: Math.max(0.9, s.kmax) });
  }
  if (rep.turretBlow) brShake(rep, list, rng);
  brGone(rep, list, invP);
  brFalling(rep, list);
  // a heavy charge beside the running gear tears the track open over a few metres, it does not blow every link away: the 16 links nearest to the
  // burst per side go (the gap), the rest are bent and stay on - otherwise ~190 link stages crowded every fitting out of the cap below
  for (const sd of ['L', 'R']) {
    const gone = list.filter(s => s.att.kind === 'link' && s.att.side === sd && s.lvl >= 3 && !s.fall).sort((p, q) => (q.kmax || 0) - (p.kmax || 0));
    for (const s of gone.slice(16)) { s.lvl = 2; }
  }
  brTrackGap(rep, list);
  const CAP = (rep.shell.fill || 0) >= 200 ? 150 : 64;           // a 1000-kg bomb sweeps the whole vehicle
  if (list.length > CAP) {                                      // too much at once: keep what matters most - a broken track (its gap links and hanging ends) always
    const imp = (s) => s.att.kind === 'chain' ? 1e9 : s.lvl * 2 + (s.fire ? 9 : 0) + (s.kmax || 0) + (s.att.size || 0) + (s.att.kind === 'link' && s.lvl >= 3 ? 6 : 0);
    list = list.sort((p, q) => imp(q) - imp(p)).slice(0, CAP);
  }
  list.sort((p, q) => p.T - q.T || (p.att.id < q.att.id ? -1 : 1)); for (const s of list) s.seed = (rng.next() * 4294967296) >>> 0;
  out.stages = list; brReport(rep, list);
  return out;
}
/** a hull / turret plate that a blast blew away as a whole (61_sim.js blastBreach, 'gone' records): whatever was bolted onto it goes with it (level 3, torn off,
    launched by the same blast) - and what stood on those falls (brFalling) */
function brGone(rep, list, invP) {
  const gone = (rep.dmg || []).filter(d => d.kind === 'gone' && d.S && d.S.partObj); if (!gone.length) return;
  for (const g of gone) { g.S.partObj.updateWorldMatrix(true, false); g.inv = g.S.partObj.matrixWorld.clone().invert(); }
  const w = new Vector3();
  for (const a of BR.atts.values()) {
    if (a.lvl >= 3 || !a.mount || !a.mount.pts.length || list.some(q => q.att === a && q.lvl >= 3)) continue;
    if (!a.prep) brPrep(a); if (!a.nS) continue;
    const M = afPart(a.part).matrixWorld; let hit = null;
    for (const g of gone) {
      if (g.S.part !== a.part) continue;
      for (const p of a.mount.pts) {
        w.set(p[0], p[1], p[2]); if (a.M) w.applyMatrix4(a.M); w.applyMatrix4(M).applyMatrix4(g.inv);           // mount point in the plate's part frame
        let dist = -1e9; for (const pl of g.S.planes) dist = Math.max(dist, pl.n.dot(w) - pl.d);                   // distance outside the convex plate
        if (dist < 0.06) { hit = g; break; }
      }
      if (hit) break;
    }
    if (!hit) continue;
    const inv = a.inv ? a.inv.clone().multiply(invP[a.part]) : invP[a.part], c = hit.pIn.clone().applyMatrix4(inv);
    list.push({ att: a, rep, T: hit.T + 0.004, blasts: [{ p: c, w: 1.2 }], hits: [], fire: false, seed: 0, lvl: 3, kmax: 0.95 });
    (rep.brGone = rep.brGone || []).push(a.id + '@' + hit.S.id);                              // (debugging aid)
  }
}
/** the turret is blown off: part of what is mounted on it (and next to the ring) is torn away by the launch and the landing */
function brShake(rep, list, rng) {
  const T0 = rep.turretBlow.T, P = { lamp: 0.5, whip: 0.8, net: 0.45, rope: 0.5, fabric: 0.6, box: 0.5, sheet: 0.3, tube: 0.35, bar: 0.3, optic: 0.25, rubber: 0.3, heavy: 0.03, era: 0.22, vent: 0.15 };
  const c = new Vector3(0, TK.YR + 0.05, TK.RZ);
  for (const a of BR.atts.values()) {
    if (a.kind === 'link' || a.kind === 'wheel' || a.kind === 'chain' || a.id.startsWith('gr_tyre_')) continue;
    if (a.lvl >= 3 || list.some(s => s.att === a && s.lvl >= 3) || a.solids.length && a.solids.every(S => S.disabled)) continue; brPrep(a); if (!a.nS) continue;
    let w = 0; const p = new Vector3();
    if (a.part === 'hull') { p.copy(c); if (a.inv) p.applyMatrix4(a.inv); if (a.box.distanceToPoint(p) < a.K.zBend * 1.45) w = 1.45; }
    else if (rng.next() < P[a.kind] * 1.5) { const u = randomUnit(rng); p.copy(a.c).addScaledVector(u, a.size * 0.5 + 0.1); w = (rng.next() < 0.5 ? 1.25 : 0.75) * a.c.distanceTo(p) / a.K.zGone; }
    if (!w) continue;
    const prev = list.filter(s => s.att === a).pop(), l0 = prev ? prev.lvl : a.lvl, b = { p, w }, q = brLevel(a, [b], [], l0); if (!q.raw || q.raw < l0) continue;
    list.push({ att: a, rep, T: T0 + 0.02 + rng.range(0, 0.1), blasts: [b], hits: [], fire: false, seed: 0, lvl: q.lvl, kmax: q.kmax });
  }
}
/** event-log lines, result-card lines and a few sparks for what broke */
function brReport(rep, list) {
  const era = (s) => !!s.att.era, total = TANK.eraSolids.filter(S => !S.disabled || S.blown).length, gone0 = TANK.eraSolids.filter(S => S.blown).length;
  const by = new Map(); for (const s of list) { if (s.fire) continue; const k = Math.round(s.T / 0.35); let e = by.get(k); if (!e) by.set(k, e = { T: s.T, L: [] }); e.L.push(s); e.T = Math.max(e.T, s.T); }
  const names = (L, n) => L.slice(0, n).map(s => s.att.cn).join('、') + (L.length > n ? ' 等 ' + L.length + ' 件' : ''), rank = (p, q) => q.att.size * (q.lvl + 1) - p.att.size * (p.lvl + 1);
  for (const e of by.values()) {
    const TR = e.L.filter(s => s.att.kind === 'chain' || s.att.kind === 'link'), A = e.L.filter(s => !era(s) && !TR.includes(s)).sort(rank), off = A.filter(s => s.lvl === 3), torn = A.filter(s => s.lvl === 2), fell = off.filter(s => s.fall), holed = A.filter(s => s.lvl === 1 && s.hits.some(h => !h.frag)), rid = A.filter(s => s.lvl === 1 && s.hits.length && s.hits.every(h => h.frag)), E = e.L.filter(era); let big = e.L.reduce((m, s) => ((s.att.size || 0) * s.lvl > (m.att.size || 0) * m.lvl ? s : m), e.L[0]);
    if (!big.att.c) { big = e.L.find(s => s.att.c) || null; if (!big) continue; }
    const pos = big.att.c.clone(); if (big.att.M) pos.applyMatrix4(big.att.M); pos.applyMatrix4(afPart(big.att.part).matrixWorld);
    const ev = (text, cls, lab) => rep.events.push({ T: e.T + 0.04, kind: 'attach', text, cls, pos: pos.clone(), lab });
    const blown = off.filter(s => !s.fall), shot = blown.length && blown.every(s => !s.blasts.length); if (blown.length) ev((shot ? '外部附件被打掉: ' : '外部附件被炸飞: ') + names(blown, 3), 'warn', blown.length > 1 ? '附件' + (shot ? '打掉' : '炸飞') + ' ×' + blown.length : blown[0].att.cn + (shot ? ' 被打掉' : ' 炸飞'));
    if (fell.length) ev('失去支撑掉落: ' + names(fell, 3), 'info');
    if (torn.length) ev('外部附件撕裂: ' + names(torn, 3), 'warn');
    if (holed.length) ev('外部附件被贯穿: ' + names(holed, 3), 'info');
    if (rid.length) ev('被破片打穿: ' + names(rid, 3), 'info');
    for (const s of TR) if (s.att.kind === 'chain') rep.events.push({ T: s.T + 0.05, kind: 'attach', text: s.att.cn + '断裂 — 失去 ' + s.lost + ' 块履带板', cls: 'warn', pos: pos.clone(), lab: s.att.cn + '断裂!' });
    if (TR.length && !TR.some(s => s.att.kind === 'chain')) ev(TR[0].att.cn + ' 被击伤 ×' + TR.length, 'info');
    const eo = E.filter(s => s.lvl === 3).length; if (E.length) ev('相邻反应装甲块受冲击: ' + (E.length - eo ? (E.length - eo) + ' 块变形' : '') + (eo ? (E.length - eo ? '、' : '') + eo + ' 块脱落' : ''), 'info');
  }
  const last = new Map(); for (const s of list) last.set(s.att, s);
  const fin = [...last.values()], F = fin.filter(s => s.fire).length, O = fin.filter(s => s.att.era && !s.fire && s.lvl === 3).length, at = fin.filter(s => !s.att.era && s.att.kind !== 'link' && s.att.kind !== 'chain'), n = (l) => at.filter(s => s.lvl === l).length;
  rep.brk.eraLeft = total - gone0 - F - O; rep.brk.eraTotal = total;
  if (F || O) rep.result.lines.push('反应装甲: ' + [F ? '起爆 ' + F + ' 块' : '', O ? '震脱 ' + O + ' 块' : ''].filter(Boolean).join(' · ') + ' · 剩余 ' + rep.brk.eraLeft + ' / ' + total);
  if (at.length) rep.result.lines.push('外部附件: ' + [n(3) ? '炸飞 ' + n(3) + ' 件' : '', n(2) ? '撕裂 ' + n(2) + ' 件' : '', n(1) ? '受损 ' + n(1) + ' 件' : ''].filter(Boolean).join(' · '));
  const cut = fin.filter(s => s.att.kind === 'chain').map(s => s.att.side === 'L' ? '左' : '右'); if (cut.length) { rep.result.immobile = true; rep.result.lines.push('行走机构: ' + cut.join('、') + '侧履带断裂 — 车辆无法机动'); }
  let k = 0; for (const s of list) {
    if (s.lvl < 2 || s.fire || k++ > 12) continue; const p = s.att.c.clone(); if (s.att.M) p.applyMatrix4(s.att.M); p.applyMatrix4(afPart(s.att.part).matrixWorld);
    rep.fx.push({ T: s.T, kind: 'sparks', pos: p.clone(), dir: new Vector3(0, 0.6, 0), n: 8 + Math.round(14 * Math.min(1, s.att.size)), speed: 4, spread: 1.1 }, { T: s.T + 0.02, kind: 'dust', pos: p, n: 3, size: clamp(s.att.size * 0.6, 0.15, 0.5) });
  }
  rep.events.sort((p, q) => p.T - q.T);
  // debris needs time to come to rest before the aftermath view takes over
  const T1 = list.reduce((m, s) => (s.lvl >= 2 || s.fire ? Math.max(m, s.T) : m), 0); rep.brk.T1 = T1; if (T1) rep.T_total = Math.min(rep.T_imp + 24, Math.max(rep.T_total, T1 + 3.4));
}

/* ------------------------------ lifetime ------------------------------ */
/** the shot's damage joins the history of the attachments (once per shot; again after a repair) */
function brBegin(rep) {
  if (!rep.brk || BR.reps.has(rep)) return; BR.reps.add(rep); rep._brSeq = ++BR.seq;
  for (const s of rep.brk.stages) { const a = s.att; s.prev = a.stages[a.stages.length - 1] || null; s.built = false; s.soups = null; s.meshes = null; s.flags = null; s.debris = null; s.seq = rep._brSeq; a.stages.push(s); BR.touched.add(a); }
  brCompact(rep); dbTrim(rep);
  brCommit();
}
/** older stages give their meshes back; only the newest stage of every attachment is kept (an old stage is rebuilt if its replay is watched again; its debris stays where it fell) */
function brCompact(keep) {
  for (const a of BR.touched) for (let i = 0; i < a.stages.length - 1; i++) {
    const s = a.stages[i]; if (!s.built || s.rep === keep || a.cur === s || s.poses) continue;
    if (s.meshes) for (const m of s.meshes) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); }
    s.meshes = null; s.soups = null; s.built = false;
  }
}
/* ---- draw calls: the wrecks of earlier shots are merged into a few meshes per parent and material (the debris lying on the floor too).  Incremental and spread over frames:
        a group is rebuilt only when its members changed; until then its members are drawn one by one, so the picture is right at every moment. ---- */
/** ask for merging everything that will not change during the replay of `except` (null: everything) */
function brBake(except) { BR.bk.except = except; BR.bk.dirty = true; }
/** a stage of an attachment, or the debris of a stage, as merge members: { id, parent, mat, geo, M, show(on) } */
function brBakeMembers(except) {
  const out = [];
  for (const a of BR.touched) {
    const s = a.cur; if (!s || !s.meshes || !s.meshes.length || except && a.stages.some(q => q.rep === except)) continue;
    for (const m of s.meshes) out.push({ id: a.id + ':' + s.seq + ':' + m.material.uuid, parent: m.parent, mat: m.material, geo: m.geometry, M: a.M, obj: m, att: a });
  }
  for (const a of BR.touched) for (const s of a.stages) {
    if (!s.debris || s.rep === except || !s.debris.every(b => b.chips || b.at >= b.S.n - 1)) continue;          // only debris that has come to rest
    s.debris.forEach((b, i) => { if (b.chips) return; b.g.updateMatrix(); for (const m of b.g.children) { m.updateMatrix(); out.push({ id: 'db:' + a.id + ':' + s.seq + ':' + i + ':' + m.material.uuid, parent: b.g.parent, mat: m.material, geo: m.geometry, M: b.g.matrix.clone().multiply(m.matrix), obj: m, body: b }); } });
  }
  return out;
}
/** called from brFrame: plan once, then build one group at a time */
function brBakeStep(budget) {
  const bk = BR.bk, t0 = performance.now();
  if (bk.dirty) {
    bk.dirty = false; const want = new Map();
    for (const m of brBakeMembers(bk.except)) { const k = m.parent.uuid + '|' + m.mat.uuid; let e = want.get(k); if (!e) want.set(k, e = { k, parent: m.parent, mat: m.mat, list: [] }); e.list.push(m); }
    for (const e of want.values()) { e.list.sort((p, q) => (p.id < q.id ? -1 : 1)); e.key = e.list.map(m => m.id).join(','); }
    bk.todo = [];
    for (const [k, g] of bk.groups) { const e = want.get(k); if (e && e.key === g.key && e.list.length > 1) { g.mesh.visible = true; for (const m of g.list) brBakeHide(m, true); continue; } brBakeDrop(k); }       // unchanged groups come back at once
    for (const [k, e] of want) if (!bk.groups.has(k) && e.list.length > 1) bk.todo.push(e);
    bk.todo.sort((p, q) => q.list.length - p.list.length);
  }
  while (bk.todo.length && performance.now() - t0 < budget) brBakeGroup(bk.todo.shift());
}
function brBakeHide(m, hide) {
  if (m.body) { m.body.g.visible = !hide; m.body.baked = hide; return; }
  m.obj.userData.brBaked = hide; m.obj.visible = !hide && !!(m.att.cur && m.att.cur.meshes && m.att.cur.meshes.includes(m.obj));          // drawn alone only while it is still the attachment's current state
}
function brBakeDrop(k) { const g = BR.bk.groups.get(k); if (!g) return; for (const m of g.list) brBakeHide(m, false); if (g.mesh.parent) g.mesh.parent.remove(g.mesh); g.mesh.geometry.dispose(); BR.bk.groups.delete(k); }
function brBakeGroup(e) {
  if (e.list.some(m => !m.geo.attributes.position || (!m.body && (!m.obj.parent || !e.parent)))) return;                                              // (freed in the meantime)
  const s = e.list[0].geo.attributes.aFace ? BR_SP : BR_ST; let n = 0; for (const m of e.list) n += m.geo.attributes.position.count;
  const out = new Float32Array(n * s), nm = new Matrix3(); let o = 0;
  for (const m of e.list) {
    const src = m.geo.attributes.position.data.array, c = m.geo.attributes.position.count; out.set(src.subarray(0, c * s), o * s);
    if (m.M) { nm.getNormalMatrix(m.M); const me = m.M.elements, ne = nm.elements; for (let v = 0, q = o * s; v < c; v++, q += s) { const x = out[q], y = out[q + 1], z = out[q + 2], nx = out[q + 3], ny = out[q + 4], nz = out[q + 5]; out[q] = me[0] * x + me[4] * y + me[8] * z + me[12]; out[q + 1] = me[1] * x + me[5] * y + me[9] * z + me[13]; out[q + 2] = me[2] * x + me[6] * y + me[10] * z + me[14]; out[q + 3] = ne[0] * nx + ne[3] * ny + ne[6] * nz; out[q + 4] = ne[1] * nx + ne[4] * ny + ne[7] * nz; out[q + 5] = ne[2] * nx + ne[5] * ny + ne[8] * nz; } }
    o += c;
  }
  const sp = new BrSoup(s, 1); sp.a = out; sp.n = n / 3; const mesh = brMesh(sp, e.mat, 'wreck:merged'); mesh.material = e.mat; mesh.castShadow = mesh.receiveShadow = true; e.parent.add(mesh);
  for (const m of e.list) { brBakeHide(m, true); if (!m.body) m.geo.dispose(); }                                                                       // (the single mesh gives its GPU copy back; it is uploaded again if it is ever drawn alone)
  BR.bk.groups.set(e.k, { mesh, key: e.key, list: e.list });
}
/** everything is drawn one by one again (something that is merged changes during a replay); the merged meshes are kept for when it comes back */
function brUnbake() {
  const bk = BR.bk; bk.todo = []; bk.dirty = false;
  for (const g of bk.groups.values()) { g.mesh.visible = false; for (const m of g.list) brBakeHide(m, false); }
}
function brBakeClear() { for (const k of [...BR.bk.groups.keys()]) brBakeDrop(k); BR.bk.todo = []; BR.bk.dirty = false; }
/** ballistics see the vehicle as it is after the last shot: what was blown off no longer stops, triggers or disturbs a round */
function brCommit() {
  for (const a of BR.touched) { const s = a.stages[a.stages.length - 1]; a.lvl = s ? s.lvl : 0; for (const S of a.solids) S.blown = a.lvl >= 3; const m = a.def.module && TANK.moduleById[a.def.module]; if (m) m.gone = a.lvl >= 3; }
  refreshToggles(); brStateUI();
}
/** left panel: how many reactive tiles are left, how many fittings are damaged / gone */
function brStateUI() {
  const e = document.getElementById('dsEra'), b = document.getElementById('dsAtt'); if (!e || !b) return;
  const tot = TANK.eraSolids.length, gone = TANK.eraSolids.filter(S => S.blown).length; let off = 0, hurt = 0; for (const a of BR.touched) { if (a.era || !a.lvl || a.kind === 'link') continue; if (a.kind === 'chain') { hurt++; continue; } if (a.lvl >= 3) off++; else hurt++; }
  e.textContent = '反应装甲 ' + (tot - gone) + '/' + tot; e.className = gone ? 'hurt' : ''; b.textContent = off || hurt ? '附件 ' + [off ? '损失 ' + off : '', hurt ? '受损 ' + hurt : ''].filter(Boolean).join(' · ') : '附件完好'; b.className = off || hurt ? 'hurt' : '';
}
/** every attachment shows the newest stage that exists: all of them (rep = null), or the state at replay time T of rep (damage of earlier shots yes, of later ones no) */
function brAt(rep, T) {
  if (!BR.touched.size) return;
  const on = (s) => !rep || (s.rep === rep ? T >= s.T : s.seq < rep._brSeq); let ch = false;
  for (const a of BR.touched) { let cur = null; for (const s of a.stages) if (on(s)) cur = s; if (cur !== a.cur) { if (BR.bk.groups.size && a.cur && a.cur.meshes && a.cur.meshes.some(m => m.userData.brBaked)) brUnbake(); if (cur && !cur.built) brBuildStage(cur); brShow(a, cur); ch = true; } }
  let heat = 0;
  for (const a of BR.touched) for (const s of a.stages) { const o = on(s); if (o && s.rep === rep) heat = Math.max(heat, Math.exp(-(T - s.T) / 1.3)); if (s.debris) { if (!o && s.debris.some(b => b.baked)) brUnbake(); if (!s.debris.some(b => b.baked)) dbPose(s, o, rep && s.rep === rep ? T : 1e9, rep === s.rep && REPLAY.playing); } }
  BR_HEAT.value = rep ? heat : BR_HEAT.value;
  if (ch) { BR.wrecked.clear(); BR.wreckedAtt.clear(); for (const a of BR.touched) if (a.cur) { BR.wreckedAtt.add(a.id); for (const S of a.solids) BR.wrecked.add(S.id); } brHideMarks(); }
}
/** marks painted on a plate that is now bent, torn or gone are hidden (the wreck has real holes and soot of its own); m.att = the fitting a mark was put on (73_aftermath.js afOnDrawn) */
function brHideMarks() { for (const m of AFTER.marks) { if (m.dead) continue; const id = m.spec && m.spec.plate && m.spec.plate.id, h = !!(id && BR.wrecked.has(id)) || !!(m.att && BR.wreckedAtt.has(m.att)) || !!(id && typeof DG !== 'undefined' && DG.goneNow.has(id)) /* a hull plate a blast blew away (74) */; if (h !== !!m.brHid) { m.brHid = h; m.obj.visible = !h && (m.rep !== REPLAY.rep || !REPLAY.active || REPLAY.T >= m.T); } } }
/** swap what is drawn for one attachment: the stock triangles replaced by stage s are collapsed, the meshes of s are shown (s = null: stock) */
function brShow(a, s) {
  if (a.kind === 'chain') {                                     // hanging ends of a broken track
    const set = (i, M) => { const q = BR.atts.get('gr_link_' + a.side + i); if (!q) return; q.sagM = M; const pc = q.pieces[0]; pc.mesh.setMatrixAt(pc.inst, pc.flags ? ZERO_M : M || q.M); pc.mesh.instanceMatrix.needsUpdate = true; };
    if (a.cur) for (const i of a.cur.poses.keys()) set(i, null); if (s) for (const [i, M] of s.poses) set(i, M); a.cur = s; return;
  }
  if (a.cur && a.cur.meshes && a.cur.meshes.some(m => m.userData.brBaked)) brUnbake();
  if (a.cur && a.cur.meshes) for (const m of a.cur.meshes) m.visible = false;
  for (let i = 0; i < a.pieces.length; i++) {
    const pc = a.pieces[i], want = s ? s.flags[i] : null, have = pc.flags; if (want === have) continue; pc.flags = want;
    if (pc.inst >= 0 && !a.era) { pc.mesh.setMatrixAt(pc.inst, want ? ZERO_M : a.sagM || a.M); pc.mesh.instanceMatrix.needsUpdate = true; continue; }
    if (pc.inst >= 0) { a.era.eraHide = !!want; setEraBlown(a.era, !!want); continue; }
    if (pc.whole) { pc.mesh.userData.brHide = !!want; pc.mesh.visible = !want && (!pc.solid || !pc.solid.skirt || !pc.solid.mesh || TANK.skirtsOn !== false); continue; }
    const g = pc.mesh.geometry, P = g.attributes.position; let O = g._brO; if (!O) O = g._brO = P.array.slice();
    const t0 = pc.start / 3, n = pc.count / 3, hid = (f, t) => f === true || (!!f && f[t] === 1);
    let lo = 1e9, hi = -1; for (let t = 0; t < n; t++) { const w = hid(want, t); if (w === hid(have, t)) continue; const o = (t0 + t) * 9; if (w) for (let q = 0; q < 9; q++) P.array[o + q] = O[o + q % 3]; else for (let q = 0; q < 9; q++) P.array[o + q] = O[o + q]; if (t < lo) lo = t; if (t > hi) hi = t; }
    if (hi >= lo) { P.addUpdateRange((t0 + lo) * 9, (hi - lo + 1) * 9); P.needsUpdate = true; }
  }
  a.cur = s; if (s && s.meshes) for (const m of s.meshes) m.visible = !m.userData.brBaked;
  if (a.def.module) { if (a.modObj === undefined) { a.modObj = []; if (TANK.interior) TANK.root.traverse(o => { if (o.name === 'fuel_' + a.def.module || (o.name || '').startsWith('fuel_' + a.def.module + ':')) a.modObj.push(o); }); } for (const o of a.modObj) o.visible = !(s && s.lvl >= 3); }
}
/** rope nets, canvas and rubber smoulder for a while where the blast tore them: emitters for 73_aftermath.js */
function brSmoulder(rep, E) {
  let n = 0;
  for (const s of (rep.brk && rep.brk.stages) || []) {
    const a = s.att; if (n >= 4 || s.fire || s.lvl < 2 || !s.blasts.length || !(a.kind === 'net' || a.kind === 'fabric' || a.kind === 'rubber' || a.kind === 'rope')) continue;
    let bi = -1, bd = 1e9; for (let i = 0; i < a.nS; i++) for (const b of s.blasts) { const k = a.K.zGone * b.w / Math.max(0.02, Math.hypot(a.S[i * 3] - b.p.x, a.S[i * 3 + 1] - b.p.y, a.S[i * 3 + 2] - b.p.z)), d = Math.abs(k - 0.85); if (d < bd) { bd = d; bi = i; } }
    if (bi < 0 || bd > 0.35) continue; const p = new Vector3(a.S[bi * 3], a.S[bi * 3 + 1], a.S[bi * 3 + 2]); if (a.M) p.applyMatrix4(a.M);
    E.push({ part: a.part, lp: p, ln: new Vector3(0, 1, 0), flame: true, smoke: true, power: a.kind === 'fabric' ? 0.42 : 0.24, t0: n * 0.4, dur: a.kind === 'fabric' ? 34 : 20, size: 0.2, radius: 0.07, tag: 'smoulder' }); n++;
  }
}
/** build everything that is still missing (the replay was closed early, or the end state is wanted at once) */
function brFlush() { for (const a of BR.touched) for (const s of a.stages) if (!s.built) brBuildStage(s); }
/** between frames: one stage of the running shot is prepared at a time, so nothing hitches when the round arrives */
function brFrame() {
  if (!BR.touched.size) return; const t0 = performance.now(); let next = null; if (!REPLAY.active && BR_HEAT.value > 0) BR_HEAT.value = BR_HEAT.value > 0.004 ? BR_HEAT.value * 0.97 : 0;
  for (const a of BR.touched) for (const s of a.stages) if (!s.built && (!next || s.T < next.T)) next = s;
  while (next) { brBuildStage(next); if (performance.now() - t0 > 7) break; next = null; for (const a of BR.touched) for (const s of a.stages) if (!s.built && (!next || s.T < next.T)) next = s; }
  if (!next && (BR.bk.dirty || BR.bk.todo.length)) brBakeStep(Math.max(2, 8 - (performance.now() - t0)));
}
/** repair: the stock vehicle is back, the debris is swept up */
function brClear() {
  brBakeClear();
  for (const a of BR.touched) if (a.kind === 'chain') brShow(a, null);                  // (the hanging links first, so that the links get their own matrices back)
  for (const a of BR.atts.values()) if (a.sagM) a.sagM = null;
  for (const a of BR.touched) {
    brShow(a, null);
    for (const s of a.stages) { if (s.meshes) for (const m of s.meshes) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); } if (s.debris) dbFree(s); s.meshes = null; s.soups = null; s.flags = null; s.debris = null; s.built = false; s.prev = null; }
    a.stages.length = 0; a.cur = null; a.lvl = 0; for (const S of a.solids) S.blown = false;
  }
  BR.touched.clear(); BR.reps.clear(); BR.wrecked.clear(); BR.wreckedAtt.clear(); BR_HEAT.value = 0;
  refreshToggles(); brStateUI();
}
/** the source materials of everything that can become a wreck or debris (warmShaders() in 90_main.js compiles their wreck variants before the first shot) */
function brWarmSources() { const set = new Set([MAT.darkSteel]); for (const a of BR.atts.values()) for (const pc of a.pieces) set.add(pc.mesh.material); return [...set]; }
/** prepare the attachments in the background (samples, mountings, supports) */
function brWarm() {
  const L = [...BR.atts.values()]; let k = 0; const prep = () => { const t0 = performance.now(); while (k < L.length && performance.now() - t0 < 5) { const a = L[k++]; if (a.kind !== 'link') try { brPrep(a); } catch (err) { /* prepared again on demand */ } } if (k < L.length) setTimeout(prep, 40); }; setTimeout(prep, 800);      // samples, mountings and supports of the fittings
}

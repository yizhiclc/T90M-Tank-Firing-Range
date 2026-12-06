'use strict';
/* ============================================================================
   81_scifi_hud.js : the tactical HUD of the replay                                       prefix hd / HD
   * telemetry panel   : round, speed, residual penetration (bar coloured like the trajectory), plates defeated, armour crossed, physical time, state
   * penetration graph : residual penetration over the path of the round, every plate a hatched band with its line-of-sight thickness, cursor on the round
   * lock-on bracket   : four corners that follow the round on screen, with speed and residual penetration
   * plate callouts    : for every plate the round meets, a holographic label on a leader line - plate, line-of-sight thickness, obliquity, required vs. available
   Styles in template.html ("sci-fi replay HUD").  Driven by replay:start / replay:tick (80_ui.js) and every frame (positions).
   ============================================================================ */
const HD = { rep: null, prof: null, calls: [], tele: null, cv: null, bg: null, svg: null, lock: null, lockTag: null, frame: null, x: 0, lastKey: '' };
const HD_NS = 'http://www.w3.org/2000/svg';
const hdSvg = (tag, attrs) => { const e = document.createElementNS(HD_NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

function hdInit() {
  const root = $('#replay'); if (!root) return;
  HD.frame = h('div', { class: 'hd-frame' }, h('i'), h('i'), h('i'), h('i'), h('div', { class: 'hd-scan' })); root.prepend(HD.frame);
  // telemetry + graph
  const row = (k, id) => h('div', { class: 'rw' }, h('span', { class: 'k' }, k), h('span', { class: 'v', id }));
  HD.tele = h('aside', { id: 'hd-tele', class: 'hd-panel' },
    h('div', { class: 'hh' }, h('span', null, 'PROJECTILE TELEMETRY'), h('span', { class: 'live' }, '● LIVE')),
    h('div', { class: 'nm', id: 'hd-name' }),
    row('速度 VEL', 'hd-vel'), row('剩余穿深', 'hd-pen'),
    h('div', { class: 'bar' }, h('i', { id: 'hd-bar' }), h('em', { id: 'hd-barReq' })),
    row('已击穿', 'hd-plates'), row('物理时间', 'hd-time'),
    h('div', { class: 'st', id: 'hd-state' }),
    h('div', { class: 'hh sub' }, h('span', null, 'PENETRATION PROFILE'), h('span', { id: 'hd-gx' })),
    HD.cv = h('canvas', { id: 'hd-graph', width: 600, height: 250 }));
  root.appendChild(HD.tele);
  // leader lines, lock-on bracket
  HD.svg = hdSvg('svg', { id: 'hd-svg' }); root.appendChild(HD.svg);
  HD.lock = hdSvg('g', { class: 'hd-lock' });
  for (let i = 0; i < 4; i++) HD.lock.appendChild(hdSvg('path', { d: '' }));
  HD.lock.appendChild(hdSvg('circle', { r: 2.2 }));
  HD.svg.appendChild(HD.lock);
  HD.lockTag = h('div', { id: 'hd-lockTag' }); root.appendChild(HD.lockTag);
  APP.onFrame.push(hdFrame);
}

/* ------------------------------------ per shot ------------------------------------ */
function hdBuild(rep) {
  HD.rep = rep; HD.lastKey = '';
  const ks = rep.keys, P0 = Math.max(1, rep.rg.pen);
  // path profile: distance from the first contact, residual penetration and speed per key frame
  const X = [0], V = [];
  for (let i = 1; i < ks.length; i++) X.push(X[i - 1] + ks[i].pos.distanceTo(ks[i - 1].pos));
  for (let i = 0; i + 1 < ks.length; i++) { const dt = ks[i + 1].tau - ks[i].tau; V.push(dt > 1e-9 ? ks[i + 1].pos.distanceTo(ks[i].pos) / dt : rep.rg.v); }
  let last = ks.length - 1; while (last > 0 && ks[last].fly) last--;
  const xEnd = Math.max(0.6, X[last] + (last < ks.length - 1 ? 0.5 : 0.25));
  // plates on the path (armour records), their span on the profile
  const spans = [];
  for (const d of rep.dmg || []) {
    if (!d.S || d.S.era || d.kind === 'dish') continue;                             // (a blast dent is not on the round's path)
    const i = ks.findIndex(k => Math.abs(k.T - d.T) < 1e-5); if (i < 0) continue;
    let j = i; if (d.kind === 'pen') { j = i + 1; while (j < ks.length - 1 && !ks[j].exit) j++; }
    const Pout = ks[j] && ks[j].P !== undefined ? ks[j].P : 0;
    spans.push({ d, i, j, x0: X[i], x1: X[j], Pin: d.Pw !== undefined ? d.Pw : (ks[i].P || 0), Pout, los: Math.round((d.path || (d.Tn ? d.Tn / 1000 : 0)) * 1000), th: Math.round(d.th || 0), req: Math.round(d.req || 0) });
  }
  HD.prof = { X, V, last, xEnd, P0, spans };
  // callouts
  HD.calls.forEach(c => { c.el.remove(); c.line.remove(); c.dot.remove(); }); HD.calls = [];
  spans.forEach((s, k) => {
    const d = s.d, cn = (d.S.cn || d.S.id).replace(/\s+/g, '');
    const title = d.kind === 'pen' ? '▲ 击穿 · ' + cn : d.kind === 'stop' ? '■ 未击穿 · ' + cn : '◆ 跳弹 · ' + cn;
    const l2 = d.kind === 'rico' ? '入射角 ' + s.th + '° · 偏转' : 'LOS ' + s.los + ' mm · θ ' + s.th + '°';
    const l3 = d.kind === 'pen' ? '需 ' + s.req + ' / 余 ' + Math.round(s.Pin) + ' → ' + Math.round(s.Pout) + ' mm' : d.kind === 'stop' ? '需 ' + s.req + ' > 余 ' + Math.round(s.Pin) + ' mm' : '剩余 ' + Math.round(s.Pin) + ' mm';
    const el = h('div', { class: 'hd-call ' + d.kind }, h('b', null, title), h('span', null, l2), h('span', null, l3));
    $('#replay').appendChild(el);
    const line = hdSvg('polyline', { class: 'hd-lead ' + d.kind, points: '' }), dot = hdSvg('circle', { class: 'hd-dot ' + d.kind, r: 3.5 });
    HD.svg.appendChild(line); HD.svg.appendChild(dot);
    HD.calls.push({ el, line, dot, T: d.T, p: d.pIn.clone(), side: k % 2 ? -1 : 1, lift: k % 3, txt: [title, l2, l3] });
  });
  $('#hd-name').textContent = rep.shell.short + ' · ' + rep.shell.gun;
  $('#hd-gx').textContent = '0 – ' + xEnd.toFixed(2) + ' m';
  hdDrawBg();
}
/** the static part of the graph: grid, plate bands, the curve (drawn once per shot) */
function hdDrawBg() {
  const pr = HD.prof, cv = HD.cv, W = cv.width, Hh = cv.height, c = HD.bg || (HD.bg = document.createElement('canvas')); c.width = W; c.height = Hh;
  const g = c.getContext('2d'), L = 46, R = 10, Tp = 16, B = 30, gx = (x) => L + (W - L - R) * x / pr.xEnd, gy = (p) => Tp + (Hh - Tp - B) * (1 - p / pr.P0);
  g.clearRect(0, 0, W, Hh);
  g.strokeStyle = 'rgba(86,220,255,0.12)'; g.lineWidth = 1;
  for (let k = 0; k <= 4; k++) { const y = Tp + (Hh - Tp - B) * k / 4; g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); }
  const step = pr.xEnd > 3 ? 1 : pr.xEnd > 1.2 ? 0.5 : 0.2;
  g.fillStyle = 'rgba(159,240,255,0.55)'; g.font = '18px Consolas, monospace'; g.textAlign = 'center';
  for (let x = 0; x <= pr.xEnd + 1e-6; x += step) { g.beginPath(); g.moveTo(gx(x), Tp); g.lineTo(gx(x), Hh - B); g.stroke(); g.fillText(x.toFixed(step < 1 ? 1 : 0), gx(x), Hh - 8); }
  g.textAlign = 'right'; for (let k = 0; k <= 2; k++) g.fillText(Math.round(pr.P0 * (1 - k / 2)), L - 6, Tp + (Hh - Tp - B) * k / 2 + 6);
  // plate bands
  for (const s of pr.spans) {
    const x0 = gx(s.x0), x1 = Math.max(gx(s.x1), x0 + 3), col = s.d.kind === 'pen' ? '86,220,255' : s.d.kind === 'stop' ? '255,80,60' : '180,140,255';
    g.fillStyle = 'rgba(' + col + ',0.16)'; g.fillRect(x0, Tp, x1 - x0, Hh - Tp - B);
    g.save(); g.beginPath(); g.rect(x0, Tp, x1 - x0, Hh - Tp - B); g.clip(); g.strokeStyle = 'rgba(' + col + ',0.35)';
    for (let k = -Hh; k < x1 - x0 + Hh; k += 7) { g.beginPath(); g.moveTo(x0 + k, Tp); g.lineTo(x0 + k - (Hh - Tp - B), Hh - B); g.stroke(); }
    g.restore();
    if (s.d.kind !== 'rico' && s.req > 0) { g.strokeStyle = 'rgba(255,255,255,0.55)'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(x0 - 4, gy(Math.min(pr.P0, s.req))); g.lineTo(x1 + 4, gy(Math.min(pr.P0, s.req))); g.stroke(); g.setLineDash([]); }
  }
  // the residual penetration curve, coloured by the energy left
  const X = pr.X, ks = HD.rep.keys; g.lineWidth = 3.2; g.lineCap = 'round';
  for (let i = 0; i < Math.min(pr.last, X.length - 1); i++) {
    const p0 = ks[i].P !== undefined ? ks[i].P : pr.P0, p1 = ks[i + 1].P !== undefined ? ks[i + 1].P : p0;
    g.strokeStyle = sfEnergyCss(p1 / pr.P0); g.shadowColor = g.strokeStyle; g.shadowBlur = 8;
    g.beginPath(); g.moveTo(gx(X[i]), gy(p0)); g.lineTo(gx(X[i + 1]), gy(p1)); g.stroke();
  }
  g.shadowBlur = 0;
  HD.gx = gx; HD.gy = gy;
}

/* --------------------------------- replay state --------------------------------- */
/** where the round is: distance along the profile, residual penetration, speed, key index */
function hdState(rep, T) {
  const pr = HD.prof, b = bodyStateAt(rep, T), ks = rep.keys;
  if (b.approach || T < rep.T_imp) return { x: -b.pos.distanceTo(ks.length ? ks[0].pos : rep.approach.to), P: pr.P0, v: rep.rg.v, i: -1, b };
  const i = Math.max(0, ks.indexOf(b.key)), u = b.last ? 0 : (b.u || 0), j = Math.min(i + 1, ks.length - 1);
  const Pa = ks[i].P !== undefined ? ks[i].P : pr.P0, Pb = ks[j].P !== undefined ? ks[j].P : Pa;
  return { x: pr.X[i] + u * (pr.X[j] - pr.X[i]), P: b.last ? Pa : Pa + (Pb - Pa) * u, v: pr.V[Math.min(i, pr.V.length - 1)] || 0, i, b };
}
function hdTick(T, rep) {
  if (!HD.prof || HD.rep !== rep) return;
  const pr = HD.prof, s = hdState(rep, T), ks = rep.keys, lastK = ks[ks.length - 1], P = Math.max(0, s.P);
  const done = pr.spans.filter(x => x.d.T <= T + 1e-6), pens = done.filter(x => x.d.kind === 'pen'), los = pens.reduce((a, x) => a + x.los, 0);
  const dead = !s.b.alive && !s.b.approach, cur = pr.spans.find(x => x.d.kind === 'pen' && s.x >= x.x0 - 1e-4 && s.x <= x.x1 + 1e-4 && T >= x.d.T && s.i >= 0);
  let st, cls = 'ok';
  if (s.i < 0) { st = '来袭 INBOUND · 距命中 ' + Math.max(0, -s.x).toFixed(1) + ' m'; cls = 'in'; }
  else if (cur) { st = '穿透中 · ' + (cur.d.S.cn || '').replace(/\s+/g, ''); cls = 'pen'; }
  else if (dead && lastK) { st = lastK.burst ? '弹体引爆 DETONATION' : lastK.shatter ? '弹体碎裂 / 被阻挡' : lastK.embedded ? '弹体嵌入 EMBEDDED' : '动能耗尽 SPENT'; cls = 'bad'; }
  else if (s.b.key && s.b.key.spin) { st = '跳弹 RICOCHET'; cls = 'rico'; }
  else if (s.b.key && s.b.next && s.b.next.fly) { st = '已穿出车体 EXIT'; cls = 'ok'; }
  else { st = done.length ? '车内飞行 · 破片扩散' : '飞行中'; cls = 'ok'; }
  const key = st + '|' + Math.round(P) + '|' + Math.round(s.v) + '|' + pens.length;
  const tau = rep.tauOfT(T);
  $('#hd-time').textContent = (tau >= 0 ? '+' : '') + (Math.abs(tau) < 0.01 ? (tau * 1e6).toFixed(0) + ' μs' : (tau * 1e3).toFixed(1) + ' ms');
  if (key !== HD.lastKey) {
    HD.lastKey = key;
    $('#hd-vel').textContent = Math.round(s.v) + ' m/s';
    $('#hd-pen').textContent = Math.round(P) + ' / ' + Math.round(pr.P0) + ' mm';
    const bar = $('#hd-bar'), f = P / pr.P0; bar.style.width = (f * 100).toFixed(1) + '%'; bar.style.background = sfEnergyCss(f); bar.style.boxShadow = '0 0 10px ' + sfEnergyCss(f);
    const nx = pr.spans.find(x => x.d.T > T && x.d.kind !== 'rico'), rq = $('#hd-barReq');
    if (nx && nx.req > 0) { rq.style.display = 'block'; rq.style.left = Math.min(100, nx.req / pr.P0 * 100).toFixed(1) + '%'; rq.title = '下一块需 ' + nx.req + ' mm'; } else rq.style.display = 'none';
    $('#hd-plates').textContent = pens.length + ' 块 · LOS ' + los + ' mm';
    const se = $('#hd-state'); se.textContent = st; se.className = 'st ' + cls;
  }
  // graph cursor
  const cv = HD.cv, g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(HD.bg, 0, 0);
  if (s.i >= 0) {
    const x = HD.gx(clamp(s.x, 0, pr.xEnd)), y = HD.gy(P);
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 16); g.lineTo(x, cv.height - 30); g.stroke();
    g.fillStyle = sfEnergyCss(P / pr.P0); g.shadowColor = g.fillStyle; g.shadowBlur = 14; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); g.shadowBlur = 0;
  }
}

/* ---------------------------------- every frame ---------------------------------- */
const _hdV = new Vector3();
function hdProject(p) { _hdV.copy(p).project(APP.camera); return { x: (_hdV.x + 1) / 2 * APP.width, y: (1 - _hdV.y) / 2 * APP.height, ok: _hdV.z < 1 && _hdV.z > -1 }; }
function hdFrame() {
  const R = REPLAY, on = R.active && !!HD.prof && HD.rep === R.rep && !R.aftermath && APP.xray > 0.3;
  HD.svg.style.display = HD.tele.style.display = on ? '' : 'none';
  if (!on) { HD.lockTag.style.display = 'none'; HD.calls.forEach(c => { c.el.style.display = 'none'; }); return; }
  HD.svg.setAttribute('viewBox', '0 0 ' + APP.width + ' ' + APP.height); HD.svg.setAttribute('width', APP.width); HD.svg.setAttribute('height', APP.height);
  const T = R.T, rep = R.rep;
  // lock-on bracket on the round (while it is visible)
  const m = R.shellModel, s = hdState(rep, T), alive = m && m.visible && s.b.alive && !s.b.last;
  const q = alive || (rep.shell.type === 'heat' && T >= rep.T_imp && s.b.alive) ? hdProject(s.b.pos) : { ok: false };
  if (q.ok) {
    const k = 16 + 6 * Math.sin(performance.now() / 160), a = 9, P = HD.lock.children;
    const corner = (sx, sy) => `M${q.x + sx * k} ${q.y + sy * (k - a)} L${q.x + sx * k} ${q.y + sy * k} L${q.x + sx * (k - a)} ${q.y + sy * k}`;
    P[0].setAttribute('d', corner(-1, -1)); P[1].setAttribute('d', corner(1, -1)); P[2].setAttribute('d', corner(1, 1)); P[3].setAttribute('d', corner(-1, 1));
    P[4].setAttribute('cx', q.x); P[4].setAttribute('cy', q.y);
    HD.lock.style.display = ''; HD.lockTag.style.display = 'block';
    HD.lockTag.style.left = (q.x + 26) + 'px'; HD.lockTag.style.top = (q.y - 30) + 'px';
    const tag = 'RD-' + (rep.index || 1) + ' · ' + Math.round(s.v) + ' m/s · ' + Math.round(Math.max(0, s.P)) + ' mm'; if (HD.lockTag.textContent !== tag) HD.lockTag.textContent = tag;
  } else { HD.lock.style.display = 'none'; HD.lockTag.style.display = 'none'; }
  // plate callouts: the four latest within 5.5 s of their hit
  const live = HD.calls.filter(c => T >= c.T && T - c.T < 5.5).slice(-4);
  const keepOut = [HD.tele, $('#rp-mods')].map(e => e && e.offsetParent ? e.getBoundingClientRect() : null).filter(Boolean);
  const hits = (x0, y0, x1, y1) => keepOut.some(r => x0 < r.right + 6 && x1 > r.left - 6 && y0 < r.bottom + 6 && y1 > r.top - 6);
  for (const c of HD.calls) {
    const show = live.includes(c), p = show ? hdProject(c.p) : null;
    if (!show || !p.ok) { c.el.style.display = 'none'; c.line.setAttribute('points', ''); c.dot.style.display = 'none'; continue; }
    const age = T - c.T, k = live.indexOf(c), ey = p.y - 64 - 34 * k;
    const op = Math.min(1, age * 5) * (1 - smoothstep(4.6, 5.5, age));
    c.el.style.display = 'block'; c.el.style.opacity = op.toFixed(3);
    const w = c.el.offsetWidth || 160, boxAt = (sd) => { const x = p.x + sd * (70 + 26 * c.lift); return sd > 0 ? x : x - w; };
    let side = c.side; if (hits(boxAt(side), ey - 14, boxAt(side) + w, ey + 46) && !hits(boxAt(-side), ey - 14, boxAt(-side) + w, ey + 46)) side = -side;     // keep clear of the panels
    const ex = p.x + side * (70 + 26 * c.lift), bx = boxAt(side);
    c.el.style.left = bx + 'px'; c.el.style.top = (ey - 14) + 'px';
    const grow = Math.min(1, age * 4); c.el.style.clipPath = 'inset(0 ' + ((1 - grow) * 100).toFixed(1) + '% 0 0)';
    c.line.setAttribute('points', p.x + ',' + p.y + ' ' + (p.x + side * 26) + ',' + (ey + 4) + ' ' + ex + ',' + (ey + 4)); c.line.style.opacity = op;
    c.dot.style.display = ''; c.dot.setAttribute('cx', p.x); c.dot.setAttribute('cy', p.y); c.dot.style.opacity = op;
    // decrypt effect: the numbers settle in the first 0.35 s
    const spans = c.el.children;
    if (age < 0.35) { const sc = (t) => t.replace(/[0-9]/g, () => String(Math.floor(Math.random() * 10))); spans[1].textContent = sc(c.txt[1]); spans[2].textContent = sc(c.txt[2]); c.scr = true; }
    else if (c.scr) { spans[1].textContent = c.txt[1]; spans[2].textContent = c.txt[2]; c.scr = false; }
  }
}

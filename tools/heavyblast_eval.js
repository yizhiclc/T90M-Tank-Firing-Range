// Heavy charges against the vehicle (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/heavyblast_eval.js --timeout 580)
// FAB-1000 (476 kg TNT) on the ground 4.8 / 6 / 8 / 10 m beside the hull, FAB-250 (100 kg) 2.5 / 4 m beside, and direct hits on the right wing's
// reactive tiles and on the roof beside the cupola: verdict, crew (D dead, w badly hurt, o fine), reactive tiles set off / torn off, fittings blown off /
// torn / hurt, tracks broken, plates torn / blown away / dished, scorch marks, how the hull moved.
// Expected: FAB-1000 4.8 m and both FAB-1000 direct hits '击毁'; 4.8 m with >= 40 fittings blown off; the hit on the wing with >= 10 tiles set off and
// >= 40 fittings off; FAB-1000 10 m and FAB-250 4 m not destroyed; no shader program compiled.
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, r = A.APP.renderer, V3 = A.THREE.Vector3, out = [], errs = [];
  const frame = () => new Promise(res => requestAnimationFrame(res));
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  for (let i = 0; i < 120 && !A.APP.warmMs; i++) await new Promise(res => setTimeout(res, 250));
  const known = new Set(r.info.programs.map(q => q.cacheKey));
  const aim = (solid, off, from) => { const s = A.TANK.solidById[solid], f = s.part === 'turret' ? A.TANK.turret : A.TANK.hull; const at = f.localToWorld(s.bounds.getCenter(new V3()).add(new V3(...off))), o = at.clone().add(new V3(...from)); return { o, d: at.sub(o).normalize() }; };
  const ground = (x, z) => { const tgt = new V3(x, A.vsGroundHit(new V3(x, 20, z), new V3(0, -1, 0)).p.y, z), o = tgt.clone().add(new V3(1.2, 20, 2.5)); return { o, d: tgt.clone().sub(o).normalize() }; };
  const crew = (rep) => A.TANK.modules.filter(m => m.type === 'crew').map(m => (rep.fin[m.id].dead ? 'D' : rep.fin[m.id].wounded ? 'w' : 'o')).join('');
  const fire = async (shell, a, seed) => { A.closeReplay(); A.afRepair(); await frames(3); A.selectShell(shell); A.APP.range = 500; A.fireShot(a.o.clone(), a.d.clone(), { seed }); R.playing = false; await frames(3); return R.rep; };
  const stats = (rep) => {
    const st = (rep.brk && rep.brk.stages) || [], last = new Map(); for (const s of st) last.set(s.att, s);
    const fin = [...last.values()], era = fin.filter(s => s.att.era), fit = fin.filter(s => !s.att.era && s.att.kind !== 'link' && s.att.kind !== 'chain');
    return { eraDet: era.filter(s => s.fire).length, eraOff: era.filter(s => !s.fire && s.lvl >= 3).length, off: fit.filter(s => s.lvl >= 3).length, torn: fit.filter(s => s.lvl === 2).length, hurt: fit.filter(s => s.lvl === 1).length,
      tracks: fin.filter(s => s.att.kind === 'chain').length, pTorn: (rep.dmg || []).filter(d => d.kind === 'pen' && d.blast).length, pGone: (rep.dmg || []).filter(d => d.kind === 'gone').length,
      dish: (rep.dmg || []).filter(d => d.kind === 'dish' && !d.back).length, scorch: (rep.decals || []).filter(d => d.kind === 'scorch').length };
  };
  const desc = (rep, s) => { const th = rep.throw; return `${rep.outcome}${rep.near ? ' @' + rep.near.dist.toFixed(1) + 'm' : ''} · ${rep.result.headline} | crew ${crew(rep)} | ERA set off ${s.eraDet} torn off ${s.eraOff} | fittings off ${s.off} torn ${s.torn} hurt ${s.hurt} | tracks ${s.tracks} | plates torn ${s.pTorn} gone ${s.pGone} dished ${s.dish} | scorch ${s.scorch} | ${th ? th.kind + ' ' + (th.kind === 'rock' ? Math.round(th.rock) + '°' : th.shift.toFixed(1) + ' m') : 'not moved'} | turret ${rep.turretBlow ? (rep.turretBlow.blast ? 'blown off' : 'cook-off') : 'on'}`; };
  const cases = [
    ['FAB-1000 4.8 m beside', 13, ground(6.7, 0.4), (rep, s) => { if (!rep.result.killNow) errs.push('FAB-1000 4.8 m: not destroyed'); if (s.off < 40) errs.push('FAB-1000 4.8 m: only ' + s.off + ' fittings blown off'); }],
    ['FAB-1000 6 m beside', 13, ground(7.9, 0.4), null],
    ['FAB-1000 8 m beside', 13, ground(9.9, 0.4), null],
    ['FAB-1000 10 m beside', 13, ground(11.9, 0.4), (rep) => { if (rep.result.killNow) errs.push('FAB-1000 10 m: destroyed'); }],
    ['FAB-250 2.5 m beside', 11, ground(4.4, 0.4), null],
    ['FAB-250 4 m beside', 11, ground(5.9, 0.4), (rep) => { if (rep.result.killNow) errs.push('FAB-250 4 m: destroyed'); }],
    ['FAB-1000 on the right wing ERA', 13, aim('tu_wing1_R', [0, 0.3, 0], [-1.2, 20, 3.5]), (rep, s) => { if (!rep.result.killNow) errs.push('FAB-1000 on the wing: not destroyed'); if (s.eraDet < 10) errs.push('FAB-1000 on the wing: only ' + s.eraDet + ' tiles set off'); if (s.off < 40) errs.push('FAB-1000 on the wing: only ' + s.off + ' fittings off'); }],
    ['FAB-1000 on the roof by the cupola', 13, aim('tu_roof_a', [-0.45, 0.1, 0.1], [-0.6, 20, 2.4]), (rep) => { if (!rep.result.killNow) errs.push('FAB-1000 on the roof: not destroyed'); }],
    ['FAB-250 on the right wing ERA', 11, aim('tu_wing1_R', [0, 0.3, 0], [-1.2, 20, 3.5]), null]];
  for (const [lab, sh, a, chk] of cases) { const rep = await fire(sh, a, 7), s = stats(rep); out.push(lab + ': ' + desc(rep, s)); if (chk) chk(rep, s); }
  const n = r.info.programs.filter(q => !known.has(q.cacheKey)).length; if (n) errs.push(n + ' new shader programs');
  A.closeReplay(); A.afRepair();
  console.error('HEAVYBLAST\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
})();

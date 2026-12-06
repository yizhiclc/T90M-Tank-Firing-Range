// Auto-camera check (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/camera_eval.js --timeout 580)
// Fires rounds that leave the vehicle again (through-and-through from the side and from above, ricochets) and samples the replay's cinematic camera track
// (REPLAY.camTrack): after the impact the camera target must stay on the vehicle - it used to chase the exiting round 12-25 m away and down to the ground.
// Per shot: whether the round left the vehicle, how far the target strays from the vehicle centre (max after impact / max in the last part), lowest camera height.
// A turret blow-off is followed on purpose (the turret flies ~10 m): those shots are reported but not judged.
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, V3 = A.THREE.Vector3, out = [], errs = [];
  const frame = () => new Promise(res => requestAnimationFrame(res));
  for (let i = 0; i < 120 && !A.APP.warmMs; i++) await new Promise(res => setTimeout(res, 250));
  const C = new V3(0, 1.3, 0); A.TANK.root.localToWorld(C);
  const aim = (solid, off, from) => { const s = A.TANK.solidById[solid], f = s.part === 'turret' ? A.TANK.turret : A.TANK.hull; const at = f.localToWorld(s.bounds.getCenter(new V3()).add(new V3(...off))), o = new V3(...from); return { o, d: at.sub(o).normalize() }; };
  const run = async (label, idx, a, seed) => {
    A.afRepair(); A.selectShell(idx); A.APP.range = 500; A.fireShot(a.o, a.d, { seed }); R.playing = true;
    for (let k = 0; k < 4; k++) await frame();
    const rep = R.rep, tr = R.camTrack;
    if (!rep || !tr) { errs.push(label + ': no replay'); return; }
    const last = rep.keys[rep.keys.length - 1], left = !!(last && last.fly && last.pos && last.pos.distanceTo(C) > 6);
    let maxT = 0, maxLate = 0, minY = 1e9;
    const lateFrom = rep.T_total - Math.min(2.5, rep.T_total * 0.35);
    tr.samples.forEach((s, i) => { const T = i * tr.dt; if (T < rep.T_imp + 0.2) return; const d = s.tgt.distanceTo(C); maxT = Math.max(maxT, d); minY = Math.min(minY, s.pos.y); if (T >= lateFrom) maxLate = Math.max(maxLate, d); });
    const blow = !!rep.turretBlow;
    out.push(`${label} (${rep.result.headline}${blow ? ', turret tossed' : ''}): round ${left ? 'left the vehicle' : 'stayed in / stopped'}, target off-centre max ${maxT.toFixed(1)} m, at the end ${maxLate.toFixed(1)} m, lowest camera ${minY.toFixed(2)} m`);
    if (!blow && (maxT > 5.5 || maxLate > 4.0)) errs.push(label + ': camera target strays ' + maxT.toFixed(1) + ' m');
    if (minY < 0.6) errs.push(label + ': camera down to ' + minY.toFixed(2) + ' m');
    for (let k = 0; k < 30; k++) await frame();
  };
  const tside = aim('tu_wall_up_L', [0, 0, 0.3], [16, 2.3, -1.0]), hside = aim('hl_side_L', [0, 0.1, 0.4], [16, 1.3, 0.6]);
  const hsideHigh = aim('hl_side_L', [0, 0.1, 0.4], [12, 7, 1.5]), roof = aim('tu_roof_b', [0.5, 0, 0], [6, 9, 6]), glacis = aim('hl_glacis', [0, 0, 0], [0.6, 1.4, 14]);
  await run('APFSDS-125 turret side', 3, tside, 31);
  await run('APFSDS-125 hull side', 3, hside, 12);
  await run('APFSDS-125 hull side from above', 3, hsideHigh, 9);
  await run('APFSDS-125 turret roof from above', 3, roof, 4);
  await run('APDS hull side', 1, hside, 21);
  await run('30 mm on the glacis (ricochet)', 7, glacis, 2);
  await run('HEAT-MP hull side', 4, hside, 6);
  A.closeReplay(); A.afRepair();
  console.error('CAMERA\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
})()

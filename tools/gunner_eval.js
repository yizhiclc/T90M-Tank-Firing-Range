// Firing mode (82_gunner.js): the gun sight at the firing position, the open field (51_range.js rgField), firing from it - the tracer seen through the
// sight, the round followed in and handed over to the replay, a designated top-attack round, a miss -, walking the range in and out, leaving the mode.
// Run:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/gunner_eval.js --w 1600 --h 900 --timeout 580
// Expected (errors []): entered from the hangar on the orbit's bearing, the shooter 2.2 m up exactly the range away, the field up (range props hidden,
// haze 0.00018, the sun 20 km out), the camera's field = the sight's for the magnification, the near plane pushed out (> 10 m at 12x / 1 km), the laser
// range = the range minus half the vehicle; a long rod from 1000 m at the turret cheek hits the turret (tracer mode, the replay closed at once); from
// 2500 m at the hull side the round is followed in and the replay starts at the chase camera's pose (36 deg), ~29 m behind the impact, and comes back to
// the sight in the aftermath; a Javelin is designated and comes down at once; a shot into the sky is a miss (no replay, no shot); the range slider moves
// the shooter and keeps the reticle on the vehicle; leaving restores the hangar, the range props, the near plane, the sun; no new shader program.
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, G = A.GUN, r = A.APP.renderer, V3 = A.THREE.Vector3, out = [], errs = [];
  const sleep = ms => new Promise(res => setTimeout(res, ms)), frame = () => new Promise(res => requestAnimationFrame(res));
  const frames = async n => { for (let i = 0; i < n; i++) await frame(); };
  const until = async (fn, ms) => { const t0 = performance.now(); while (!fn() && performance.now() - t0 < ms) await frame(); return fn(); };
  for (let i = 0; i < 160 && !A.APP.warmMs; i++) await sleep(250);
  await frames(30);
  const known = new Set(r.info.programs.map(q => q.cacheKey)), newProgs = () => r.info.programs.filter(q => !known.has(q.cacheKey)).length;
  const setRange = (m) => { const s = document.getElementById('sRange'); s.value = m; s.dispatchEvent(new Event('input')); };
  const solidAt = (id) => { const s = A.TANK.solidById[id], f = s.part === 'turret' ? A.TANK.turret : s.part === 'gun' ? A.TANK.gun : A.TANK.hull; return f.localToWorld(s.bounds.getCenter(new V3())); };
  const terrain = A.RANGE.group.getObjectByName('terrain'), key = A.GARAGE.lights.key;
  try {
    // 1) in from the hangar, the orbit camera at the front left
    A.closeReplay(); A.afRepair(); A.inspect({ hud: true, venue: 'hangar' }); await frames(5);
    A.RIG.az = A.RIG.gAz = 0.8; setRange(1000); A.selectShell(3); G.replay = true; R.auto = true;
    A.gunEnter(); A.gunSetMag(12); await frames(45);
    const cam = A.APP.camera, d0 = Math.hypot(G.pos.x, G.pos.z), brg = Math.atan2(G.pos.x, G.pos.z) * 180 / Math.PI;
    const sf = 2 * Math.atan(Math.tan(G.fov1 * Math.PI / 360) / G.mag), fovExp = 2 * Math.atan(Math.tan(sf / 2) * A.APP.height / G.D) * 180 / Math.PI;
    const L0 = A.gunLase();
    out.push(`enter: venue ${A.APP.venue}, field ${A.RANGE.field}, shooter ${d0.toFixed(1)} m @ ${brg.toFixed(1)} deg, h ${G.pos.y}, fog ${A.APP.scene.fog.density}, sun ${Math.round(key.position.length())} m, cam fov ${cam.fov.toFixed(3)} (sight ${(sf * 180 / Math.PI).toFixed(2)} deg -> ${fovExp.toFixed(3)}), near ${cam.near.toFixed(1)}, far ${Math.round(cam.far)}, laser ${L0 && L0.toFixed(1)} m`);
    if (!G.on || A.APP.venue !== 'range' || !A.RANGE.field) errs.push('not in the open field');
    if (Math.abs(d0 - 1000) > 0.5 || Math.abs(brg - 0.8 * 180 / Math.PI) > 0.5 || G.pos.y !== 2.2) errs.push('shooter misplaced');
    if (terrain.visible || !A.RANGE.group.getObjectByName('field').visible) errs.push('range terrain still shown / field hidden');
    if (Math.abs(A.APP.scene.fog.density - 0.00018) > 1e-9) errs.push('haze not thinned: ' + A.APP.scene.fog.density);
    if (Math.abs(key.position.length() - 20000) > 50) errs.push('sun not moved out: ' + key.position.length());
    if (Math.abs(cam.fov - fovExp) > 0.01) errs.push('camera field ' + cam.fov + ' != sight ' + fovExp);
    if (cam.near < 10) errs.push('near plane not pushed out: ' + cam.near);
    if (!(L0 > 990 && L0 < 1000)) errs.push('laser range ' + L0);
    if (!document.getElementById('gun').classList.contains('show')) errs.push('sight overlay hidden');

    // 2) tracer through the sight (follow off): a long rod at the turret cheek from 1000 m - the replay is closed at once, the wreck stays
    G.replay = false; A.gunAimAt(solidAt('tu_wing1_L')); await frames(4);
    const n1 = R.history.length; A.gunFire();
    if (!G.busy || G.busy.mode !== 'tracer') errs.push('no tracer in flight');
    await until(() => !G.busy, 6000); await frames(4);
    const rep1 = R.history[R.history.length - 1];
    out.push(`tracer 1000 m cheek: ${R.history.length > n1 ? rep1.outcome + ' / ' + rep1.result.headline + ' | first ' + (rep1.dmg[0] && rep1.dmg[0].S ? rep1.dmg[0].S.id : '-') : 'no shot'} | replay open ${R.active}`);
    if (R.history.length !== n1 + 1) errs.push('tracer shot not made');
    else if (!rep1.dmg.some(x => x.S && x.S.part === 'turret') && !(rep1.era || []).length) errs.push('the cheek shot did not hit the turret');
    if (R.active) errs.push('replay left open with the follow / replay option off');

    // 3) followed in from 2500 m at the hull side, handed over to the replay
    A.afRepair(); await frames(3); G.replay = true; R.auto = true; setRange(2500); A.gunSetMag(24); await frames(20);
    A.gunAimAt(solidAt('hl_side_L').add(new V3(0, 0.15, 0.6))); await frames(4);
    const n2 = R.history.length; A.gunFire();
    const fly = G.busy && G.busy.mode === 'fly', flyT = fly ? G.busy.Tf : 0;
    await until(() => R.active, 7000);
    const cs = R.camStart, rep2 = R.rep, sH = rep2 ? cs.target.distanceTo(rep2.approach.to) : -1, back = rep2 ? cs.pos.distanceTo(rep2.approach.to) : -1;
    out.push(`followed 2500 m side: fly ${fly} (${flyT.toFixed(2)} s) -> replay ${R.active} ${rep2 ? rep2.outcome + ' / ' + rep2.result.headline : ''} | camStart fov ${cs && cs.fov} ${back.toFixed(1)} m from the impact, looking at it (${sH.toFixed(2)} m) | override ${!!A.RIG.override}`);
    if (!fly) errs.push('the round was not followed');
    if (!R.active || R.history.length !== n2 + 1) errs.push('no replay after the flight');
    else { if (cs.fov !== 36 || back < 25 || back > 45 || sH > 0.5) errs.push('replay did not start at the chase camera'); if (!A.RIG.override) errs.push('cinematic camera not running'); }
    const ok = await until(() => R.aftermath, 26000); await frames(10);
    out.push(`aftermath ${ok}: sight back ${!A.RIG.override && document.getElementById('gun').classList.contains('show')}`);
    if (!ok || A.RIG.override || !document.getElementById('gun').classList.contains('show')) errs.push('the sight did not come back in the aftermath');

    // 3b) firing again straight from that end view must follow the round too (the end view suspends the cinematic camera), and so must a shot after
    // the replay was switched to the sight by a drag during it (the switch used to stick: every later shot came as a tracer instead)
    A.gunAimAt(solidAt('hl_side_L').add(new V3(0, 0.15, 0.6))); await frames(3);
    A.gunFire(); const again = G.busy && G.busy.mode, hudClean = !R.active && !document.getElementById('hud').classList.contains('rp');
    await until(() => R.active && !G.busy, 7000); await frames(20);
    R.auto = false; A.RIG.override = null; await frames(3);                         // = 80_ui.js camuser -> toggleCamMode(false)
    await until(() => R.aftermath, 26000); A.closeReplay(); await frames(4);
    A.gunAimAt(A.gunCentre()); await frames(2); A.gunFire(); const afterDrag = G.busy && G.busy.mode;
    await until(() => R.active && !G.busy, 7000); await frames(5);
    out.push(`again from the end view: ${again} (replay screen gone ${hudClean}) | after a drag during the replay: ${afterDrag}, cinematic ${!!A.RIG.override}`);
    if (again !== 'fly' || !hudClean) errs.push('a shot from the end view was not followed (' + again + ')');
    if (afterDrag !== 'fly' || !A.RIG.override) errs.push('after a drag during a replay the round was not followed (' + afterDrag + ')');

    // 4) a Javelin designated: it comes down at once (no flight from the sight)
    A.closeReplay(); A.afRepair(); await frames(3); setRange(1500); A.selectShell(8); A.gunAimAt(A.gunCentre()); await frames(4);
    const n3 = R.history.length; A.gunFire(); await frames(2);
    out.push(`javelin designated: replay ${R.active} ${R.rep ? R.rep.shell.id + ' ' + R.rep.outcome : ''} busy ${!!G.busy}`);
    if (!R.active || R.history.length !== n3 + 1 || R.rep.shell.id !== 'javelin' || G.busy) errs.push('designation failed');

    // 5) a shot into the sky: a miss, no replay
    A.closeReplay(); await frames(3); A.selectShell(3); G.replay = true; A.gunAimAt(A.gunCentre()); G.pitch += 0.08; await frames(3);
    const n4 = R.history.length; A.gunFire(); const mode5 = G.busy && G.busy.mode;
    await until(() => !G.busy, 6000); await frames(3);
    out.push(`sky: mode ${mode5}, shots ${R.history.length - n4}, replay ${R.active}`);
    if (mode5 !== 'tracer' || R.history.length !== n4 || R.active) errs.push('a miss made a shot / a replay');

    // 6) walking in: the shooter moves, the reticle stays on the vehicle
    A.gunAimAt(A.gunCentre()); setRange(400); await frames(10);
    const d6 = Math.hypot(G.pos.x, G.pos.z), L6 = A.gunLase();
    out.push(`range 400: shooter ${d6.toFixed(1)} m, laser ${L6 && L6.toFixed(1)} m, near ${A.APP.camera.near.toFixed(1)}`);
    if (Math.abs(d6 - 400) > 0.5 || !(L6 > 390 && L6 < 400)) errs.push('walking in lost the vehicle');

    // 7) out again: hangar, range props, near plane, sun
    A.gunExit(); await frames(10);
    A.setVenue('range'); await frames(5); const terrBack = terrain.visible, fieldGone = !A.RANGE.group.getObjectByName('field').visible, sunBack = Math.round(key.position.length()), fogBack = A.APP.scene.fog.density;
    A.setVenue('hangar'); await frames(3);
    out.push(`left: on ${G.on}, near ${A.APP.camera.near}, range props back ${terrBack}, field hidden ${fieldGone}, sun ${sunBack} m, haze ${fogBack}`);
    if (G.on || A.RANGE.field || A.APP.camera.near !== 0.08 || !terrBack || !fieldGone || Math.abs(sunBack - 300) > 2 || fogBack !== 0.003) errs.push('not restored on leaving');
  } catch (e) { errs.push('EXCEPTION ' + (e && e.stack || e)); }
  const np = newProgs(); if (np) errs.push(np + ' new shader programs');
  try { A.gunExit(); A.closeReplay(); A.afRepair(); } catch (e) { }
  console.error('GUNNER\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
  return { errors: errs };
})();

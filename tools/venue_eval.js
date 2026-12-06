// Venue check (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/venue_eval.js --timeout 580)
// After the background shader warm-up: X-ray in the hangar, the switch to the outdoor range (51_range.js), X-ray outdoors, real shots outdoors
// (APFSDS kill, HE, a top-attack missile and the FAB-250 that now falls from altitude), back to the hangar.  Every step lists the shader programs it
// had to compile (expected: "0 new" everywhere) and the round trip must restore every hangar light / environment / fog / exposure value exactly.
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, r = A.APP.renderer, sc = A.APP.scene, V3 = A.THREE.Vector3, out = [], errs = [];
  const frame = () => new Promise(res => requestAnimationFrame(res));
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  for (let i = 0; i < 120 && !A.APP.warmMs; i++) await new Promise(res => setTimeout(res, 250));
  await frames(10);
  const known = new Set(r.info.programs.map(q => q.cacheKey));
  out.push('warm-up ' + A.APP.warmMs + ' ms, programs ' + r.info.programs.length);
  const fresh = (label) => { let n = 0; for (const q of r.info.programs) if (!known.has(q.cacheKey)) { known.add(q.cacheKey); n++; const x = (q.cacheKey || '').split(','); out.push('   NEW ' + x[0] + ' (' + x.slice(-4).join(',') + ')'); } out.push(label + ': ' + n + ' new'); if (n) errs.push(label + ' compiled ' + n); };
  const v3 = (v) => v ? [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)] : null;
  const fp = () => {
    const o = {}; let li = 0;
    const inReplay = (x) => { if (x === R.light) return true; for (let p = x; p; p = p.parent) if (p === R.group) return true; return false; };     // the replay's own flash light moves with every shot
    sc.traverse(x => { if (x.isLight && !inReplay(x)) o['L' + (li++)] = [x.type, +x.intensity.toFixed(4), x.color.getHexString(), v3(x.position), x.target ? v3(x.target.position) : null, x.angle, x.penumbra, x.decay, x.distance, x.groundColor ? x.groundColor.getHexString() : null, x.castShadow, x.shadow ? [x.shadow.camera.near, x.shadow.camera.far, x.shadow.focus, x.shadow.bias, x.shadow.normalBias] : null]; });
    o.env = sc.environment && sc.environment.uuid; o.envI = sc.environmentIntensity; o.fog = [sc.fog.color.getHexString(), sc.fog.density];
    o.bg = sc.background ? (sc.background.isColor ? sc.background.getHexString() : sc.background.uuid) : null; o.exp = r.toneMappingExposure; o.far = A.APP.camera.far; o.maxD = A.RIG.maxD;
    let vis = 0; sc.traverseVisible(x => { if (x.isMesh || x.isLine || x.isPoints || x.isSprite) vis++; }); o.vis = vis;
    return o;
  };
  const xray = async (label) => { A.setMode('xray'); await frames(90); A.setMode('exterior'); await frames(90); fresh(label); };
  const aim = (solid, off, from) => { const s = A.TANK.solidById[solid], f = s.part === 'turret' ? A.TANK.turret : A.TANK.hull; const at = f.localToWorld(s.bounds.getCenter(new V3()).add(new V3(...off))), o = new V3(...from); return { o, d: at.sub(o).normalize() }; };
  const shot = async (label, idx, a, seed) => {
    A.afRepair(); A.selectShell(idx); A.APP.range = 500; A.fireShot(a.o, a.d, { seed }); R.playing = true;
    for (let k = 0; k < 300; k++) await frame();
    fresh(label + ' (' + R.rep.result.headline + ')');
    return R.rep;
  };
  const base = fp();
  await xray('hangar X-ray');
  A.setVenue('range'); await frames(20); fresh('switch to the range');
  if (A.APP.venue !== 'range' || !A.RANGE.group.visible) errs.push('range not shown');
  await xray('range X-ray');
  const tside = aim('tu_wall_up_L', [0, 0, 0.3], [16, 2.3, -1.0]), side = aim('hl_side_L', [0, 0.1, 0.4], [16, 1.3, 0.6]), roof = aim('tu_roof_b', [0.5, 0, 0], [6, 9, 6]);
  await shot('range APFSDS-125 turret side', 3, tside, 31);
  await shot('range HE-FRAG hull side', 6, side, 5);
  await shot('range Javelin', 8, roof, 3);
  const fab = await shot('range FAB-250', 11, roof, 7);
  // outdoors there is no hangar roof to start under: the bomb's replay approach starts higher than the 15.5 m indoor clamp
  const ap = fab && fab.approach; out.push('FAB-250 approach: D0 ' + (ap ? ap.D0.toFixed(1) : '?') + ' m, starts at y ' + (ap ? ap.from.y.toFixed(1) : '?') + ' m');
  if (!ap || ap.from.y < 16) errs.push('FAB-250 approach still starts under the hangar roof');
  A.closeReplay(); A.afRepair(); A.setMode('exterior');
  for (let i = 0; i < 400 && A.APP.xray > 0.0005; i++) await frame();                                         // the replay leaves X-ray on: let it fade out
  await frames(10);
  A.setVenue('hangar'); await frames(20); fresh('back to the hangar');
  const after = fp(), diff = [];
  for (const k of new Set([...Object.keys(base), ...Object.keys(after)])) if (JSON.stringify(base[k]) !== JSON.stringify(after[k])) diff.push(k + ': ' + JSON.stringify(base[k]) + ' -> ' + JSON.stringify(after[k]));
  out.push('round trip differences: ' + (diff.length ? diff.join(' | ') : 'none'));
  if (diff.length) errs.push('round trip changed ' + diff.length + ' values');
  console.error('VENUE\n' + out.join('\n') + '\nerrors ' + JSON.stringify(errs));
})()

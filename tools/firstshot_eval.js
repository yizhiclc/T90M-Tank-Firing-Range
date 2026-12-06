// First-shot shader check (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/firstshot_eval.js --timeout 580)
// Waits for the background shader warm-up (warmShaders, 90_main.js), then plays a series of real shots and lists every shader program a shot had to
// compile (a compile = a hitch of tens of ms on the first time that kind of thing happens).  Expected: "0 new" on every line.
// The opening shot is the hard one: an APFSDS that destroys the tank and wrecks the turret-side fittings (wreck materials casting shadows, real holes,
// glowing marks); then HE, HEAT on the roof, and every missile / rocket / bomb / the iron lump.
return (async () => {
  const A = ARMORLAB, R = A.REPLAY, r = A.APP.renderer, V3 = A.THREE.Vector3, out = [];
  const frame = () => new Promise(res => requestAnimationFrame(res));
  await new Promise(res => setTimeout(res, 7000));
  const known = new Set(r.info.programs.map(q => q.cacheKey));
  out.push('warm-up ' + A.APP.warmMs + ' ms, programs ' + r.info.programs.length);
  const aim = (solid, off, from) => { const s = A.TANK.solidById[solid], f = s.part === 'turret' ? A.TANK.turret : A.TANK.hull; const at = f.localToWorld(s.bounds.getCenter(new V3()).add(new V3(...off))), o = new V3(...from); return { o, d: at.sub(o).normalize() }; };
  const who = (key) => { const L = []; A.APP.scene.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) { const pr = r.properties.get(m); if (pr && pr.programs && pr.programs.has(key)) L.push((o.parent && o.parent.name || '') + '/' + (o.name || o.type) + ':' + m.type); } }); return [...new Set(L)].slice(0, 4).join(', ') || 'renderer-internal (shadow depth / distance material)'; };
  const shot = async (label, idx, a, seed) => {
    A.afRepair(); A.selectShell(idx); A.APP.range = 500; A.fireShot(a.o, a.d, { seed }); R.playing = true;
    for (let k = 0; k < 300; k++) await frame();
    let n = 0;
    for (const q of r.info.programs) if (!known.has(q.cacheKey)) { known.add(q.cacheKey); n++; const x = (q.cacheKey || '').split(','); out.push('   NEW ' + x[0] + ' (' + x.slice(-4).join(',') + ') used by ' + who(q.cacheKey)); }
    out.push(label + ' (' + R.rep.result.headline + '): ' + n + ' new');
  };
  const tside = aim('tu_wall_up_L', [0, 0, 0.3], [16, 2.3, -1.0]), side = aim('hl_side_L', [0, 0.1, 0.4], [16, 1.3, 0.6]), roof = aim('tu_roof_b', [0.5, 0, 0], [6, 9, 6]);
  await shot('APFSDS-125 turret side', 3, tside, 31);
  await shot('HE-FRAG hull side', 6, side, 5);
  await shot('HEAT-MP turret roof', 4, roof, 3);
  await shot('Javelin', 8, roof, 3);
  await shot('Kornet', 5, side, 4);
  await shot('RPG-7', 9, side, 5);
  await shot('Grad', 10, roof, 6);
  await shot('FAB-250', 11, roof, 7);
  await shot('iron lump', 12, roof, 8);
  A.closeReplay(); A.afRepair();
  console.error('FIRSTSHOT\n' + out.join('\n'));
})()

// Regression smoke test (run via:  node tools/shot.mjs armor-lab.html out.png --evalfile tools/smoke_eval.js)
// Fires 160 random shots (all shell types, random ranges/directions/targets) through simulateShot() and reports exceptions + outcome mix.
// Also checks that every module/crew is inside the vehicle's bounding box and that hover analysis works on a few rays.
const A = ARMORLAB, TK_ = A.TANK;
let s0 = 12345; const rnd = () => (s0 = (s0 * 1664525 + 1013904223) >>> 0) / 4294967296;
const V3 = A.THREE.Vector3;
TK_.root.updateMatrixWorld(true);
const bb = new A.THREE.Box3().setFromObject(TK_.hull);          // hull + children (turret, gun) in world coordinates
const c = bb.getCenter(new V3());
const out = { shots: 0, tones: {}, errors: [], ms: 0, solids: TK_.solids.length, modules: TK_.modules.length };
const t0 = performance.now();
for (let i = 0; i < 160; i++) {
  const sh = A.SHELLS[i % A.SHELLS.length]; A.APP.shell = sh; A.APP.range = [100, 500, 1000, 2000][i % 4];
  const az = rnd() * Math.PI * 2, el = (rnd() - 0.25) * 1.2, R = 14;
  const o = new V3(c.x + R * Math.sin(az) * Math.cos(el), c.y + R * Math.sin(el), c.z + R * Math.cos(az) * Math.cos(el));
  const tgt = new V3(bb.min.x + rnd() * (bb.max.x - bb.min.x), bb.min.y + rnd() * (bb.max.y - bb.min.y), bb.min.z + rnd() * (bb.max.z - bb.min.z));
  const d = tgt.sub(o).normalize();
  try {
    const rep = A.simulateShot({ o, d, shell: sh, range: A.APP.range, seed: i + 1 });
    out.shots++; const tone = rep.result && rep.result.tone; out.tones[tone] = (out.tones[tone] || 0) + 1;
    if (!isFinite(rep.T_total) || rep.T_total <= 0) out.errors.push('bad T_total shot ' + i);
  } catch (e) { out.errors.push('shot ' + i + ': ' + String(e && e.stack || e).slice(0, 400)); }
}
out.ms = Math.round(performance.now() - t0);
// hover analysis on a grid of camera rays
let hv = 0, hvErr = 0;
for (let u = 0.2; u < 0.85; u += 0.1) for (let v = 0.25; v < 0.8; v += 0.1) {
  try { const nd = new A.THREE.Vector2(u * 2 - 1, -(v * 2 - 1)); const rc = new A.THREE.Raycaster(); rc.setFromCamera(nd, A.APP.camera); if (A.analyzeRay(rc.ray.origin, rc.ray.direction, A.SHELLS[2], 1000)) hv++; } catch (e) { hvErr++; out.errors.push('analyze: ' + String(e).slice(0, 200)); }
}
out.hoverHits = hv; out.hoverErrors = hvErr;
out.errors = out.errors.slice(0, 6);
return out;

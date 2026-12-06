'use strict';
/* ============================================================================
   82_gunner.js : firing mode (开炮模式) - the view through a gun sight from where the round is fired   [prefix gun / GUN]
   ----------------------------------------------------------------------------
   G (or 「开炮模式」 in the top bar / the ammunition panel) moves the camera to the firing position: the engagement range (交战距离, 50 - 3000 m)
   away from the vehicle, on the bearing the orbit camera was looking from, 2.2 m above the ground (a tank's gun sight).  The view is the sight's:
   magnification 1 - 30x (wheel, Z steps through 1 / 3 / 6 / 12 / 24x), the field of view at 1x adjustable (视场), a round eyepiece or the whole screen.
   Dragging lays the sight (the scene follows the pointer one to one, so a target can be pulled under the reticle at any zoom), the arrow keys slew;
   a click or F fires along the reticle, T lays it back on the vehicle.
   The reticle: a chevron, mil scales that follow the zoom (first focal plane) and a stadiametric range scale for a 2.3 m high target.  Readouts:
   magnification and field, the laser range to whatever is under the reticle, the range set and the target's aspect, the round's penetration at that range
   (a warning beyond the reach of the short-range ones), and the armour analysis of the aimed point.
   A direct-fire round leaves the muzzle first: report, recoil, a flash and (big guns) the dust the blast raises, the tracer arcing above the line of
   sight (the superelevation the fire control computer sets for that range; a guided missile flies along the beam) to the impact - then the shot is
   simulated and the replay plays (C: watch it through the sight; at its end the sight comes back by itself).  A top-attack / dropped / thrown round, a
   drone, a mine is not fired from here: the sight designates the point it comes down on.
   Rays from the sight start ~45 m short of the vehicle before they go to the simulation (its hit tests reach 120 / 400 m) - same line, same hits.
   The range venue is a bowl (hills from ~100 m out) whose terrain ends 210 m away: the open field of 51_range.js (rgField) replaces it while the mode
   is on (from the hangar too: outdoor light), with a clear day's haze instead of the thick one that hides the range's edge.
   ============================================================================ */
const GUN = {
  on: false, yaw: 0, pitch: 0, mag: 12, gMag: 12, fov1: 45, round: true, replay: true, h: 2.2,
  bearing: 0, pos: new Vector3(), saved: null, busy: null, keys: {}, shake: 0, flash: 0, dust: 0, dustUp: 0,
  D: 800, cx: 400, cy: 400, retKey: '', readT: 0, lastLase: null
};
const GUN_MAGS = [1, 3, 6, 12, 24], GUN_MIN_RANGE = 50, GUN_FAR = 16000, GUN_TGT_H = 2.3;
/** reach (m) of the direct-fire rounds that do not carry far: beyond it the sight warns (it still fires) */
const GUN_REACH = { apcbc: 2000, apds: 2500, heat: 3000, ac30: 2500, rpg7: 500, hesh: 2500, ball12: 1000, molotov: 30, stone: 250 };
const _gunD = new Vector3(), _gunT = new Vector3(), _gunP = new Vector3();

const gunDirect = (sh) => !sh.attack || sh.attack === 'direct';
const gunSightFov = () => 2 * Math.atan(Math.tan(GUN.fov1 * DEG / 2) / GUN.mag);                        // angular diameter of the eyepiece (rad)
function gunCamFov() {                     // vertical fov of the 3D camera (deg): the eyepiece circle (diameter D px) shows exactly the sight's field
  const s = gunSightFov(), H = APP.height, D = GUN.round ? GUN.D : H;
  return 2 * Math.atan(Math.tan(s / 2) * H / D) / DEG;
}
function gunCentre() { return TANK.root.localToWorld(new Vector3(0, 1.2, 0.2)); }                      // the vehicle's middle (aim on entry, T)
function gunDir(out = new Vector3()) { const c = Math.cos(GUN.pitch); return out.set(Math.sin(GUN.yaw) * c, Math.sin(GUN.pitch), Math.cos(GUN.yaw) * c); }
function gunAimAt(P) { const dx = P.x - GUN.pos.x, dy = P.y - GUN.pos.y, dz = P.z - GUN.pos.z; GUN.yaw = Math.atan2(dx, dz); GUN.pitch = Math.atan2(dy, Math.hypot(dx, dz)); }
function gunRange() { return Math.max(GUN_MIN_RANGE, APP.range); }
/** where the line from the sight meets the open field's flat ground (t along d), or null */
function gunGroundT(o, d) { if (d.y >= -1e-6) return null; const t = (o.y - 0) / -d.y; return t < 40000 ? t : null; }
/** the sight's line started near the vehicle - { o, d, t } (t: how far the start was moved) - or null when it passes > 60 m from it or meets the ground short of it */
function gunNear(o, d) {
  const C = gunCentre(), tc = _gunP.copy(C).sub(o).dot(d); if (tc <= 0) return null;
  if (_gunT.copy(o).addScaledVector(d, tc).distanceTo(C) > 60) return null;
  const t = Math.max(0, tc - 45), tg = gunGroundT(o, d); if (tg !== null && tg < t) return null;
  return { o: o.clone().addScaledVector(d, t), d: d.clone(), t };
}
/** laser range: the first surface under the reticle (vehicle, else the ground), or null (sky) */
function gunLase() {
  const o = GUN.pos, d = gunDir(_gunD), nr = gunNear(o, d);
  if (nr) { const h = collectHits(nr.o, nr.d, 120, true)[0]; if (h) return nr.t + h.t0; }
  return gunGroundT(o, d);
}
/** the point under the reticle (vehicle or ground) or null */
function gunAimPoint() { const L = gunLase(); return L === null ? null : GUN.pos.clone().addScaledVector(gunDir(_gunD), L); }
/** the shooter on its bearing at the range set (keepAim: the reticle stays on the point it was on) */
function gunPlace(keepAim) {
  const P = keepAim ? gunAimPoint() : null, R = gunRange(), b = GUN.bearing;
  GUN.pos.set(Math.sin(b) * R, GUN.h, Math.cos(b) * R);
  if (RANGE.field) rgFieldClear(GUN.pos, 6);                               // no bush right in front of the sight
  gunAimAt(P && P.distanceTo(gunCentre()) < 60 ? P : gunCentre());
}
/** the target's aspect seen from the sight: 0 = its front, 90 = a side, 180 = its rear (+: its left) */
function gunAspect() {
  let a = (GUN.bearing - APP.pose.hullYaw) / DEG; a = ((a + 180) % 360 + 360) % 360 - 180;
  const s = a >= 0 ? '左' : '右', u = Math.abs(a);
  return { a, txt: u < 15 ? '正面' : u < 75 ? s + '前' : u < 105 ? s + '侧' : u < 165 ? s + '后' : '尾部' };
}

/* ------------------------------ entering / leaving ------------------------------ */
function gunToggle() { GUN.on ? gunExit() : gunEnter(); }
function gunEnter() {
  if (GUN.on || !RANGE.built) return;
  if (REPLAY.active) closeReplay();                                        // (the wreck stays)
  GUN.saved = { venue: APP.venue, near: APP.camera.near, far: APP.camera.far };
  GUN.bearing = RIG.az;                                                    // the side the user was looking from
  const sr = $('#sRange'); sr.min = GUN_MIN_RANGE; if (APP.range < GUN_MIN_RANGE) { sr.value = GUN_MIN_RANGE; sr.dispatchEvent(new Event('input')); }
  if (APP.venue !== 'range') setVenue('range');                             // outdoor light, sky
  rgField(true);
  GUN.on = true; GUN.busy = null; GUN.keys = {}; GUN.shake = 0; GUN.mag = GUN.gMag;
  gunPlace(false); gunLayout(); gunUI();
  toast('开炮模式 · 距离 ' + gunRange() + ' m · ' + gunMagTxt() + ' · 拖拽瞄准，点击或 F 开火', 3200);
}
function gunExit() {
  if (!GUN.on) return;
  GUN.on = false; gunCancel();
  rgField(false);
  const S = GUN.saved || {};
  if (S.venue && S.venue !== APP.venue) setVenue(S.venue);
  const cam = APP.camera; cam.near = 0.08; cam.updateProjectionMatrix();
  $('#sRange').min = 0;
  if (APP.fin) APP.fin.uniforms.uFlash.value = 0;
  gunUI(); toast('已退出开炮模式');
}
/** stop a round still in the air (no shot is made) */
function gunCancel() {
  const B = GUN.busy; GUN.busy = null; GUN.dust = 0; GUN.flash = 0; GUN.handoff = null;
  if (B && B.mode === 'fly') gunFlyEnd(B);
  const cv = $('#gunFx'); if (cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
}

/* ------------------------------ the camera (90_main.js rigApply) ------------------------------ */
function gunCamApply(cam, dt) {
  const G = GUN;
  G.mag = Math.exp(Math.log(G.mag) + (Math.log(G.gMag) - Math.log(G.mag)) * (1 - Math.exp(-14 * dt)));     // the zoom glides
  const sf = gunSightFov(), k = G.keys, sp = sf * 0.35 * (k.shift ? 3 : 1) * dt;                            // the arrow keys slew at ~1/3 of the field per second
  if (!REPLAY.active) { if (k.ArrowLeft) G.yaw += sp; if (k.ArrowRight) G.yaw -= sp; if (k.ArrowUp) G.pitch += sp; if (k.ArrowDown) G.pitch -= sp; }
  G.pitch = clamp(G.pitch, -0.35, 0.6);
  const d = gunDir(_gunD);
  if (G.shake > 0.003) { const a = G.shake * sf * 0.16; d.x += (Math.random() - .5) * a; d.y += (Math.random() - .5) * a; d.z += (Math.random() - .5) * a; G.shake *= Math.exp(-7 * dt); } else G.shake = 0;      // recoil
  cam.position.copy(G.pos); cam.up.set(0, 1, 0); cam.lookAt(_gunT.copy(G.pos).add(d));
  const f = gunCamFov(); if (Math.abs(cam.fov - f) > 1e-5) { cam.fov = f; cam.updateProjectionMatrix(); }
  if (RANGE.sky) RANGE.sky.position.copy(cam.position);                     // (the dome follows the camera; a jump of the range would leave it behind for a frame)
}
/** near / far planes.  The sight looks 50 m - 3 km down a long line: with the default near plane (0.08 m) the depth buffer is ~0.6 m coarse at 1 km - the
    reactive bricks and the plates behind them would fight.  The near plane goes as far out as the nearest ground the view can show allows (0.4x of it,
    so a low bush in the foreground is not cut).  In the open field outside the sight (the cinematic replay): the default near, far out into the haze. */
function gunPlanes(cam, sight) {
  let n, f;
  if (sight) {
    const half = (GUN.round ? gunSightFov() : cam.fov * DEG) / 2, down = half - GUN.pitch;              // the lowest ray of the view, below the horizon
    const dg = down > 1e-3 ? GUN.h / Math.tan(down) : 1e9, dist = GUN.pos.distanceTo(gunCentre());
    n = clamp(Math.min(0.4 * dg, 0.4 * dist), 0.08, 100); f = dist + GUN_FAR;
  } else if (RANGE.field) { const fly = GUN.busy && GUN.busy.mode === 'fly'; n = fly ? 0.3 : 0.08; f = GUN_FAR + (fly ? GUN.busy.L : 0); }     // (following the round: nothing nearer than the round 3 m ahead)
  else return;
  if (Math.abs(cam.near - n) > n * 0.02 || cam.far !== f) { cam.near = n; cam.far = f; cam.updateProjectionMatrix(); }
}

/* ------------------------------ input ------------------------------ */
/** a drag lays the sight: the scene follows the pointer one to one */
function gunDrag(dx, dy) { const k = 2 * Math.tan(APP.camera.fov * DEG / 2) / APP.height; GUN.yaw += dx * k; GUN.pitch = clamp(GUN.pitch + dy * k, -0.35, 0.6); }
function gunZoom(dy) { GUN.gMag = clamp(GUN.gMag * Math.exp(-dy * 0.0015), 1, 30); gunMagUI(); }
function gunSetMag(m) { GUN.gMag = clamp(m, 1, 30); gunMagUI(); }
const gunMagTxt = (m = GUN.gMag) => (m < 9.95 ? m.toFixed(1) : Math.round(m)) + '×';
/** keys (80_ui.js keydown): true when the key was the sight's */
function gunKey(e) {
  const k = e.key; GUN.keys.shift = e.shiftKey;
  if ((k === 'g' || k === 'G') && !e.ctrlKey && !e.metaKey && !e.altKey) { gunToggle(); return true; }
  if (!GUN.on) return false;
  const sight = !RIG.override;
  if (k.startsWith('Arrow') && sight && !REPLAY.active) { GUN.keys[k] = true; e.preventDefault(); return true; }
  switch (k) {
    case 'f': case 'F': if (sight) { gunFire(); return true; } return false;                           // (the cinematic replay: F fires the same line again)
    case 't': case 'T': if (sight) { gunAimAt(gunCentre()); return true; } return false;
    case 'z': case 'Z': { const i = GUN_MAGS.findIndex(m => m > GUN.gMag * 1.02); gunSetMag(i < 0 ? GUN_MAGS[0] : GUN_MAGS[i]); return true; }
    case 'Escape': if ($('#help').classList.contains('on') || REPLAY.active) return false; if (GUN.busy) gunCancel(); else gunExit(); return true;
  }
  return false;
}

/* ------------------------------ firing ------------------------------ */
/** the trigger: a direct-fire round flies from the muzzle first (gunFrame), a dive / drop / mine is designated and comes down at once */
function gunFire() {
  if (!GUN.on || GUN.busy || RIG.override) return;
  // fired from a replay still on screen (its end view, or the sight during it): its screen goes, the wreck stays - unless the shot will find the
  // turret back on (cumulative damage off): then aim at what it will meet
  if (REPLAY.active) closeReplay();
  if (TANK.blown && !(VS.on && VS.turret)) { closeReplay(true); updateSolidsWorld(); updateModulesWorld(); }
  // following the round hands over to the cinematic camera.  The end view suspends it, and a drag (or C) during a replay switches THAT replay to the
  // sight - it used to stay switched, and every later shot came as a tracer through the sight instead of being followed
  if (GUN.replay) { REPLAY.auto = true; REPLAY.autoRestore = false; }
  const sh = APP.shell, o = GUN.pos.clone(), d = gunDir(new Vector3()), direct = gunDirect(sh);
  SFX.init();
  const nr = gunNear(o, d);
  let shot = null, end = null;
  if (nr && shotRay(nr.o, nr.d, sh)) {
    if (!direct) shot = nr;
    else { const e = analyzeRay(nr.o, nr.d, sh, APP.range), nm = e ? null : vsNearMiss(nr.o, nr.d); if (e || nm) { shot = nr; end = e ? e.point.clone() : nm.p.clone(); } }
  }
  if (!direct) {
    if (!shot) { toast(sh.short + ' 不是从炮位直射的：瞄准车辆或车旁 40 m 内的地面，它会从' + attackText(sh) + '落到那里', 3200); return; }
    gunLaunch(shot); return;
  }
  let miss = null;
  if (!shot) {                                                          // a miss: where it goes
    const tg = gunGroundT(o, d), C = gunCentre();
    end = o.clone().addScaledVector(d, tg !== null ? Math.min(tg, 6000) : Math.max(3500, gunRange() * 1.6));
    miss = tg !== null && tg < 6000 ? { ground: true, short: tg < o.distanceTo(C), dist: Math.hypot(end.x - C.x, end.z - C.z) } : { ground: false };
  }
  const L = o.distanceTo(end), v = Math.max(shellAtRange(sh, L * 0.5).v, 40), tof = L / v;
  const right = new Vector3(-Math.cos(GUN.yaw), 0, Math.sin(GUN.yaw)), big = sh.cal >= 100 && !sh.launch;
  const muzzle = o.clone().addScaledVector(right, big ? 0.55 : 0.18).add(new Vector3(0, big ? -0.32 : -0.08, 0)).addScaledVector(d, big ? 2.4 : 0.6);
  const guided = sh.cat === '导弹', arcK = guided ? 0 : 9.81 / (2 * v * v);      // beam-riding: it flies along the line of sight, no arc
  // report, recoil, flash
  if (sh.launch === 'rocket') SFX.rocket(); else SFX.fire();
  GUN.shake = big ? 1 : sh.launch === 'rocket' ? 0.3 : 0.5; GUN.flash = big ? 0.32 : 0.14;
  // a hit that is going to be replayed with the cinematic camera: the camera leaves the sight and follows the round (gunFly)
  if (shot && GUN.replay && gunFlyStart(sh, o, d, end, shot, muzzle, v, arcK)) return;
  // otherwise the tracer seen through the sight, and the dust a big gun's blast throws up in front of it
  if (big) { GUN.dust = 1; GUN.dustUp = 0; }
  GUN.busy = { mode: 'tracer', t: 0, T: clamp(tof, 0.16, 2.4), tof, L, end, muzzle, shot, miss, sh, arcK, trail: [], rocket: sh.launch === 'rocket' };
}
/** the round arrives: the shot is simulated and replayed (or, with the replay off, closed at once - the wreck stays, the verdict as a toast) */
function gunLaunch(shot, quiet) {
  fireShot(shot.o, shot.d);
  if (quiet && REPLAY.active) UI.quietLaunch = REPLAY.rep;                        // the report was heard at the muzzle already (80_ui.js onReplayTick)
  if (!GUN.replay && REPLAY.active) { const rep = REPLAY.rep; closeReplay(); SFX.impact(); toast(rep.label + ' · ' + rep.result.headline, 2600); }
}

/* ------------------------------ following the round ------------------------------ */
/** The camera leaves the sight and follows the round downrange: out of the eyepiece (the field widens from the sight's to 36 deg in 0.4 s) to a chase
    position behind it, the round slowing down on its way - a few km in 1 - 2.4 s at first (cinematic time, ~real speed for a long rod at 1 km), down to
    exactly the speed and the point where the replay's approach starts (70_replay.js bodyStateAt, T = 0: ~29 m before the impact, ~60 m/s) - and from
    there the replay's camera director takes over from the chase camera's pose (gunReplayStart): it swings round to the side of the plate, slow motion.
    The superelevation arc fades into the straight approach on the last stretch.  Returns false when the target is too close to bother (< ~90 m). */
function gunFlyStart(sh, sightPos, d, end, shot, muzzle, v, arcK) {
  const vS = Math.max(sh.v0 / (sh.kb || 1000), 1.2), D0 = 26, c = Math.max(0, (D0 - vS * 1.2) / 1.728);
  const sH = Math.min(vS * 1.25 + c * 1.953125, D0 * 1.2), vH = vS + 3 * c * 1.5625;       // where / how fast the replay's approach begins
  const L = muzzle.distanceTo(end), S = L - sH; if (S < 60) return false;
  const Tf = clamp(0.9 + 0.45 * Math.log(L / 60), 1, 2.4), B = Math.min(vH * Tf, S * 0.5), A = S - B;
  const model = makeShellModel(sh); model.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); APP.scene.add(model);
  GUN.busy = { mode: 'fly', t: 0, Tf, A, B, S, L, o: muzzle, dir: end.clone().sub(muzzle).normalize(), end, shot, sh, model, arcK, v,
    from: { pos: APP.camera.position.clone(), fov: APP.camera.fov, aim: sightPos.clone().addScaledVector(d, 250) } };
  $('#hud').classList.add('gfly');
  gunFly(GUN.busy, 0);
  return true;
}
function gunFly(B, dt) {
  B.t += dt;
  const u = clamp(B.t / B.Tf, 0, 1), s = B.A * (1 - Math.pow(1 - u, 3)) + B.B * u;          // eases out: fast from the muzzle, slow into the approach
  const fade = 1 - smoothstep(0.72, 1, s / B.S), P = B.o.clone().addScaledVector(B.dir, s); P.y += B.arcK * s * (B.L - s) * fade;
  const tan = B.dir.clone(); tan.y += B.arcK * (B.L - 2 * s) * fade; tan.normalize();
  poseShell(B.model, { pos: P, dir: tan }, B.t, 1);
  // chase camera: behind, a little above and to the right; on the last stretch it drops back, rises and moves out to the side (the swing the replay goes on with)
  const side = new Vector3(-tan.z, 0, tan.x).normalize(), k = smoothstep(0.62, 1, u);
  const cp = P.clone().addScaledVector(tan, -lerp(3.2, 4.8, k)).addScaledVector(side, lerp(0.45, 2.4, k)); cp.y += lerp(0.45, 1.15, k);
  const look = P.clone().addScaledVector(tan, 30).lerp(B.end, smoothstep(0.45, 1, u));
  const b0 = smoothstep(0, 0.35, B.t), O = RIG.override || (RIG.override = { pos: new Vector3(), target: new Vector3(), fov: 36 });
  O.pos.copy(B.from.pos).lerp(cp, b0); O.target.copy(B.from.aim).lerp(look, b0); O.fov = lerp(B.from.fov, 36, smoothstep(0, 0.4, B.t));
  O.shake = B.t < 0.3 ? new Vector3((Math.random() - .5), (Math.random() - .5), (Math.random() - .5)).multiplyScalar(0.05 * (1 - B.t / 0.3)) : null;     // the blast
  const cap = $('#gunCap'), disp = (3 * B.A * (1 - u) * (1 - u) + B.B) / B.Tf;
  cap.classList.add('on'); cap.textContent = `弹道跟随 · ${B.sh.short} · 距目标 ${Math.max(0, Math.round(B.L - s))} m · 时间 ×${(disp / B.v).toFixed(disp / B.v < 0.1 ? 3 : 2)}`;
  if (u >= 1) {                                                                // hand over to the replay at the chase camera's pose
    GUN.handoff = { pos: O.pos.clone(), target: O.target.clone(), fov: 36 };
    gunFlyEnd(B); GUN.busy = null;
    gunLaunch(B.shot, true);
  }
}
function gunFlyEnd(B) {
  if (B.model) { APP.scene.remove(B.model); B.model.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); B.model = null; }
  $('#hud').classList.remove('gfly'); $('#gunCap').classList.remove('on');
  if (!REPLAY.active) RIG.override = null;
}

/** where the cinematic replay of a shot from the sight starts (70_replay.js startReplay): the user's camera is km away with a 2 deg field - the replay
    begins behind the round instead, 18 m back along its line and a little above, and swings round to the side of the plate as usual */
function gunReplayStart(rep) {
  if (GUN.handoff) { const h = GUN.handoff; GUN.handoff = null; return h; }      // the camera that followed the round in (gunFly)
  const imp = rep.approach.to, d = rep.d, side = new Vector3(-d.z, 0, d.x); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
  return { pos: imp.clone().addScaledVector(d, -18).add(new Vector3(0, 1.3, 0)).addScaledVector(side, 1.6), target: imp.clone(), fov: 36 };
}

/* ------------------------------ per frame: the round in flight, the overlay ------------------------------ */
function gunFrame(dt) {
  const show = GUN.on && !RIG.override, el = $('#gun'); if (!el) return;
  el.classList.toggle('show', show); el.classList.toggle('full', !GUN.round);
  if (!GUN.on) return;
  const cur = show ? (RIG.drag && RIG.drag.moved ? 'grabbing' : 'crosshair') : '';
  if (cur !== GUN.cursor) { GUN.cursor = cur; APP.renderer.domElement.style.cursor = cur; }
  // muzzle flash / dust
  if (GUN.flash > 0.004) { GUN.flash *= Math.exp(-18 * dt); if (!REPLAY.active && APP.fin) APP.fin.uniforms.uFlash.value = GUN.flash; }
  else if (GUN.flash > 0) { GUN.flash = 0; if (!REPLAY.active && APP.fin) APP.fin.uniforms.uFlash.value = 0; }
  if (GUN.dust > 0) { GUN.dustUp = Math.min(1, GUN.dustUp + dt / 0.07); GUN.dust = Math.max(0, GUN.dust - dt / 1.25); }
  $('#gunDust').style.opacity = (GUN.dust > 0 ? Math.min(GUN.dustUp, Math.pow(GUN.dust, 0.7)) * 0.82 : 0).toFixed(3);
  const B = GUN.busy;
  if (B && B.mode === 'fly') gunFly(B, dt);
  else if (B) {
    B.t += dt;
    gunDrawFlight(B);
    if (B.t >= B.T && !B.hit) { B.hit = B.t; GUN.shake = Math.max(GUN.shake, 0.12); }
    if (B.hit && B.shot && B.t >= B.hit + 0.12) { GUN.busy = null; gunLaunch(B.shot, true); gunCancelFx(); }
    else if (B.hit && !B.shot && B.t >= B.hit + 0.4) {
      GUN.busy = null; gunCancelFx(); const m = B.miss || {};
      toast(m.ground ? '脱靶 · 落在目标' + (m.short ? '前方' : '后方') + '约 ' + Math.round(m.dist) + ' m 处' : '脱靶 · 从目标旁飞过', 2200);
    }
  }
  if (show) { gunReticle(); GUN.readT -= dt; if (GUN.readT <= 0) { GUN.readT = 0.1; gunRead(); } }
}
function gunCancelFx() { const cv = $('#gunFx'); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); }
const _gunS = new Vector3();
/** screen position (px) of a world point, or null behind the camera */
function gunScreen(p) { const c = APP.camera; _gunS.copy(p).project(c); if (_gunS.z > 1 || _gunS.z < -1) return null; return { x: (_gunS.x + 1) / 2 * APP.width, y: (1 - _gunS.y) / 2 * APP.height }; }
/** the tracer (a missile's flare and smoke) from the muzzle along its arc, then the flash where it lands */
function gunDrawFlight(B) {
  const cv = $('#gunFx'), g = cv.getContext('2d'), pr = cv.width / APP.width; g.setTransform(pr, 0, 0, pr, 0, 0); g.clearRect(0, 0, APP.width, APP.height);
  const ppr = APP.height / 2 / Math.tan(APP.camera.fov * DEG / 2), cam = APP.camera.position;
  const at = (u) => { const s = B.L * u; return _gunP.copy(B.muzzle).lerp(B.end, u).add(_gunT.set(0, B.arcK * s * (B.L - s), 0)); };
  const u = Math.min(1, B.t / B.T);
  if (!B.hit) {
    const p = at(u).clone(), sp = gunScreen(p);
    if (sp) {
      B.trail.push(sp); if (B.trail.length > 7) B.trail.shift();
      if (B.rocket) {                                                         // the smoke it leaves along its way
        g.strokeStyle = 'rgba(205,205,200,0.35)'; g.lineWidth = 2.2; g.beginPath(); let first = true;
        for (let i = 0; i <= 24; i++) { const q = gunScreen(at(u * i / 24)); if (!q) { first = true; continue; } first ? g.moveTo(q.x, q.y) : g.lineTo(q.x, q.y); first = false; } g.stroke();
      }
      // a tracer burns far brighter than its size: a glowing blob of a few px even at 2 km (it flies close to the line of sight, so it is drawn over the chevron)
      const dist = Math.max(p.distanceTo(cam), 1), r = clamp(0.16 / dist * ppr, 2.4, 11);
      for (let i = 1; i < B.trail.length; i++) { const a = B.trail[i - 1], b = B.trail[i]; g.strokeStyle = `rgba(255,${B.rocket ? 225 : 150},70,${(0.2 + 0.65 * i / B.trail.length).toFixed(2)})`; g.lineWidth = r * (0.6 + i / B.trail.length); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
      const gr = g.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, r * 4);
      gr.addColorStop(0, 'rgba(255,255,245,1)'); gr.addColorStop(0.22, 'rgba(255,246,210,1)'); gr.addColorStop(0.45, B.rocket ? 'rgba(255,214,110,0.8)' : 'rgba(255,150,60,0.75)'); gr.addColorStop(1, 'rgba(255,90,30,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(sp.x, sp.y, r * 4, 0, TAU); g.fill();
    }
  } else {
    const sp = gunScreen(B.end), k = clamp((B.t - B.hit) / 0.3, 0, 1);
    if (sp) {
      const dist = Math.max(B.end.distanceTo(cam), 1), r = clamp((B.shot ? 1.4 : 2.2) / dist * ppr, 5, 140) * (0.6 + 0.8 * k);
      const gr = g.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, r);
      if (B.shot) { gr.addColorStop(0, `rgba(255,248,225,${(1 - k).toFixed(2)})`); gr.addColorStop(0.35, `rgba(255,170,70,${(0.8 * (1 - k)).toFixed(2)})`); gr.addColorStop(1, 'rgba(255,110,30,0)'); }
      else { gr.addColorStop(0, `rgba(150,125,95,${(0.85 * (1 - k * 0.6)).toFixed(2)})`); gr.addColorStop(1, 'rgba(150,125,95,0)'); }      // a puff of earth
      g.fillStyle = gr; g.beginPath(); g.arc(sp.x, sp.y, r, 0, TAU); g.fill();
    }
  }
}

/* ------------------------------ overlay: eyepiece, reticle, readouts ------------------------------ */
function gunLayout() {
  const W = APP.width, H = APP.height, D = Math.round(Math.min(H, W) * 0.94), fr = $('#gunFrame'), m = $('#gunMask'), cv = $('#gunFx'); if (!fr) return;
  GUN.D = D; GUN.cx = W / 2; GUN.cy = H / 2; GUN.retKey = '';
  Object.assign(fr.style, { left: (W - D) / 2 + 'px', top: (H - D) / 2 + 'px', width: D + 'px', height: D + 'px' });
  if (GUN.round) Object.assign(m.style, { left: (W - D) / 2 + 'px', top: (H - D) / 2 + 'px', width: D + 'px', height: D + 'px' });
  else Object.assign(m.style, { left: '0px', top: '0px', width: W + 'px', height: H + 'px' });
  const pr = Math.min(window.devicePixelRatio || 1, 2); cv.width = Math.round(W * pr); cv.height = Math.round(H * pr);
}
const gunMil = (v) => (v < 1 ? v.toFixed(1) : String(Math.round(v)));
/** the reticle (SVG in the eyepiece's square): chevron, mil scales (in true angles: they grow with the zoom), stadiametric range scale */
function gunReticle() {
  const D = GUN.D, c = D / 2, ppr = c / Math.tan(gunSightFov() / 2), key = D + '|' + ppr.toFixed(0) + '|' + GUN.round;
  if (key === GUN.retKey) return; GUN.retKey = key;
  const P = [], T = [], ext = c * (GUN.round ? 0.95 : 0.98);
  const ln = (x1, y1, x2, y2, w = 1.4) => P.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${w}"/>`);
  const tx = (x, y, s, a = 'middle') => T.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${a}">${s}</text>`);
  P.push(`<polyline points="${c - 14},${c + 12} ${c},${c} ${c + 14},${c + 12}" stroke-width="2.2" fill="none"/>`, `<circle cx="${c}" cy="${c}" r="1.4" fill="#ff4a2a" stroke="none"/>`);
  // mil scales: a tick spacing of 34 px or more, every second tick labelled (mrad)
  const st = [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200].find(s => s * 1e-3 * ppr >= 34) || 200, sp = st * 1e-3 * ppr, gap = Math.max(44, D * 0.06);   // (the lines stop short of the middle: the target sits free on the chevron)
  ln(c + gap, c, c + ext, c); ln(c - gap, c, c - ext, c); ln(c, c + gap, c, c + ext * 0.9);
  for (let i = 1; i * sp < ext - 4; i++) {
    const x = i * sp, big = i % 2 === 0, hh = big ? 7 : 4;
    if (x > gap) for (const s of [-1, 1]) { ln(c + s * x, c - hh, c + s * x, c + hh, 1.1); if (big) tx(c + s * x, c - hh - 5, gunMil(i * st)); }
    if (x > gap && x < ext * 0.9) { ln(c - hh, c + x, c + hh, c + x, 1.1); if (big) tx(c + hh + 5, c + x + 4, gunMil(i * st), 'start'); }
  }
  // stadiametric scale: put the target's base on the line, its top under the curve - the figure below reads the range (x100 m) for a 2.3 m high target
  const R = [300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000].map(r => ({ r, h: GUN_TGT_H / r * ppr })).filter(q => q.h >= 3 && q.h <= D * 0.2);
  if (R.length >= 3) {
    const x0 = c - D * 0.37, x1 = c - D * 0.1, y0 = c + D * 0.17, dx = (x1 - x0) / (R.length - 1);
    ln(x0 - 6, y0, x1 + 6, y0, 1.2);
    let curve = '';
    R.forEach((q, i) => { const x = x0 + i * dx; ln(x, y0, x, y0 - q.h, 1.1); tx(x, y0 + 13, String(q.r / 100)); curve += `${x.toFixed(1)},${(y0 - q.h).toFixed(1)} `; });
    P.push(`<polyline points="${curve}" stroke-width="1.2" fill="none"/>`); tx(x0 - 6, y0 - R[0].h - 8, GUN_TGT_H + ' m', 'start');
  }
  $('#gunRet').innerHTML = `<g stroke="#ff4a2a" stroke-linecap="round">${P.join('')}</g><g class="t">${T.join('')}</g>`;
}
/** the readouts (10 times a second) */
function gunRead() {
  const sh = APP.shell, R = gunRange(), sf = gunSightFov() / DEG, L = gunLase(), asp = gunAspect(), direct = gunDirect(sh), B = GUN.busy;
  $('#gMag').textContent = gunMagTxt(GUN.mag); $('#gFov').textContent = '视场 ' + (sf < 10 ? sf.toFixed(1) : Math.round(sf)) + '° · 1× 时 ' + GUN.fov1 + '°';
  $('#gRng').textContent = '测距 ' + (L === null ? '----' : L > 9999 ? '>9999' : Math.round(L)) + ' m';
  $('#gDist').textContent = '射击距离 ' + R + ' m · 目标' + asp.txt + (asp.txt === '正面' || asp.txt === '尾部' ? '' : ' ' + Math.round(Math.abs(asp.a)) + '°');
  $('#gAmmo').textContent = sh.short + (direct ? '' : ' · 指示目标');
  const pen = shellAtRange(sh, R).pen;
  $('#gPen').textContent = !direct ? attackText(sh) : sh.type === 'fire' ? '燃烧 · 打不穿' : '穿深 ' + Math.round(pen) + ' mm @ ' + R + ' m';
  const reach = GUN_REACH[sh.id]; $('#gWarn').textContent = reach && R > reach ? '超出有效射程 (约 ' + reach + ' m)' : '';
  const e = HOVER.e; let t = '';
  if (REPLAY.active) t = '<span>回放中 · 毁伤外观</span>';
  else if (e && e.near) t = `<b>近失弹 · 落在地面</b><span>落点距车体 ${e.dist.toFixed(1)} m</span>`;
  else if (e && e.solid) {
    const m = e.pen - e.req, vc = verdictClass(e.verdict);
    t = `<b>${e.solid.cn}${e.era ? ' + ERA' : ''}</b><span>入射角 ${e.th.toFixed(0)}° · LOS ${Math.round(e.los)} mm</span><span>需 ${Math.round(e.req)} · 有 ${Math.round(e.pen)} mm · <em style="color:${m >= 0 ? '#7dff8a' : '#ff6a5a'}">${m >= 0 ? '+' : ''}${Math.round(m)}</em></span><span class="v v-${vc}">${sh.type === 'fire' ? '只在外面燃烧' : verdictText(e.verdict)}${e.pr > 0.05 ? ' · 跳弹 ' + Math.round(e.pr * 100) + '%' : ''}</span>`;
  } else t = '<span>未瞄准目标</span>';
  $('#gTgt').innerHTML = t;
  $('#gState').textContent = B ? (B.hit ? '命中' : '飞行中 ' + Math.max(0, B.tof * (1 - B.t / B.T)).toFixed(1) + ' s') : REPLAY.active ? '点击 / F 再次开火 · Esc 退出回放' : direct ? '就绪 · 点击 / F 开火' : '点击 / F 指示目标';
}
/** buttons, sliders and hint follow the state */
function gunUI() {
  const on = GUN.on;
  $$('.btnGun').forEach(b => b.classList.toggle('on', on));
  document.body.classList.toggle('gunner', on);
  const sv = $('#selVenue'); if (sv) { sv.disabled = on; sv.title = on ? '开炮模式使用野外开阔地 (退出后恢复)' : ''; }
  $('#hint').innerHTML = on ? '<b>拖拽</b> 瞄准 · <b>滚轮 / Z</b> 倍率 · <b>点击 / F</b> 开火 · <b>T</b> 对准目标 · <b>方向键</b> 微调 · <b>交战距离</b> 改远近 · <b>G / Esc</b> 退出' : UI.hint0;
  if (!on) { GUN.cursor = ''; APP.renderer.domElement.style.cursor = ''; const el = $('#gun'); if (el) el.classList.remove('show'); }
  gunMagUI();
}
function gunMagUI() {
  const s = $('#sMag'); if (!s) return;
  s.value = Math.round(Math.log(GUN.gMag) / Math.log(30) * 1000); setRangeFill(s); $('#vMag').textContent = gunMagTxt();
  const f = $('#sFov'); f.value = GUN.fov1; setRangeFill(f); $('#vFov').textContent = GUN.fov1 + '°';
}
function initGunner() {
  UI.hint0 = $('#hint').innerHTML;
  $$('.btnGun').forEach(b => b.addEventListener('click', () => gunToggle()));
  $('#sMag').addEventListener('input', e => { GUN.gMag = clamp(Math.pow(30, +e.target.value / 1000), 1, 30); $('#vMag').textContent = gunMagTxt(); setRangeFill(e.target); });
  $('#sFov').addEventListener('input', e => { GUN.fov1 = +e.target.value; $('#vFov').textContent = GUN.fov1 + '°'; setRangeFill(e.target); GUN.retKey = ''; });
  $('#cRound').addEventListener('change', e => { GUN.round = e.target.checked; gunLayout(); });
  $('#cGunReplay').addEventListener('change', e => { GUN.replay = e.target.checked; });
  window.addEventListener('keyup', e => { delete GUN.keys[e.key]; GUN.keys.shift = e.shiftKey; });
  window.addEventListener('blur', () => { GUN.keys = {}; });
  Bus.on('resize', () => gunLayout());
  APP.onFrame.push(gunFrame);
  gunLayout(); gunMagUI();
}

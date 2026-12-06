'use strict';
/* ============================================================================
   90_main.js : renderer, post-processing, camera rig, pose control, main loop
   ============================================================================ */
const APP = {
  renderer: null, scene: null, camera: null, composer: null, bloom: null, fin: null, outputPass: null,
  width: 1, height: 1, pr: 1, quality: 'high', time: 0, frames: 0, fps: 60,
  pose: { hullYaw: 0, hullPitch: 0, turretYaw: 0, gunElev: 0, g: { hullYaw: 0, hullPitch: 0, turretYaw: 0, gunElev: 0 }, dirty: true },
  autoRotate: false, mode: 'exterior', xrayGoal: 0, xray: 0, xrayForced: false, ammoLoad: 'full', venue: 'hangar',
  flash: 0, shake: 0, ready: false, onFrame: []
};
const RIG = {
  target: new Vector3(0, 1.3, 0.5), gTarget: new Vector3(0, 1.3, 0.5),
  az: 0.80, el: 0.15, dist: 14.0, gAz: 0.80, gEl: 0.15, gDist: 14.0,
  minD: 3.4, maxD: 28, fov: 38, gFov: 38, override: null, drag: null, lastInput: 0
};
const nextFrame = () => new Promise(r => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 40); });

function setLoad(msg, p) {
  const m = $('#loadmsg'), b = $('#loadbar'); if (m) m.textContent = msg; if (b) b.style.width = Math.round(p * 100) + '%';
}

/* ---------------------------- post-processing -------------------------------- */
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.55 }, uGrain: { value: 0.035 }, uCA: { value: 0.0 }, uFlash: { value: 0 }, uFlashCol: { value: new Color(1, .8, .5) }, uRes: { value: new Vector2(1, 1) }, uSat: { value: 1.06 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime,uVig,uGrain,uCA,uFlash,uSat; uniform vec3 uFlashCol; uniform vec2 uRes; varying vec2 vUv;
    float hash(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x); }
    void main(){
      vec2 d=vUv-.5; float r2=dot(d,d);
      vec2 off=d*(uCA*(0.4+r2*6.));
      vec3 c=vec3(texture2D(tDiffuse,vUv+off).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-off).b);
      float l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,uSat);
      c*=1.-uVig*smoothstep(.18,.85,length(d*vec2(1.,.82))*1.15);
      c+=uFlashCol*uFlash;
      c+=(hash(vUv*uRes+fract(uTime)*91.7)-.5)*uGrain;
      gl_FragColor=vec4(c,1.);
    }`
};

function setupComposer() {
  const A = APP, r = A.renderer;
  const w = Math.max(64, A.width), hh = Math.max(64, A.height);
  const rt = new WebGLRenderTarget(w * A.pr, hh * A.pr, { type: T.HalfFloatType, samples: 0 });
  A.composer = new THREE.EffectComposer(r, rt);
  A.composer.setPixelRatio(A.pr); A.composer.setSize(w, hh);
  A.composer.addPass(new THREE.RenderPass(A.scene, A.camera));
  A.bloom = new THREE.UnrealBloomPass(new Vector2(w, hh), 0.2, 0.5, 1.35);
  A.composer.addPass(A.bloom);
  A.outputPass = new THREE.OutputPass(); A.composer.addPass(A.outputPass);
  A.smaa = new THREE.SMAAPass(w * A.pr, hh * A.pr); A.smaa.enabled = A.quality !== 'low'; A.composer.addPass(A.smaa);
  A.fin = new THREE.ShaderPass(FinalShader); A.fin.renderToScreen = true; A.composer.addPass(A.fin);
}

function resize() {
  const A = APP; if (!A.renderer) return;
  A.width = Math.max(64, window.innerWidth); A.height = Math.max(64, window.innerHeight);
  A.renderer.setPixelRatio(A.pr); A.renderer.setSize(A.width, A.height, false);
  A.camera.aspect = A.width / A.height; A.camera.updateProjectionMatrix();
  if (A.composer) { A.composer.setPixelRatio(A.pr); A.composer.setSize(A.width, A.height); }
  A.fin && A.fin.uniforms.uRes.value.set(A.width * A.pr, A.height * A.pr);
  Bus.emit('resize', A.width, A.height);
}

function setQuality(q) {
  const A = APP; A.quality = q;
  A.pr = q === 'low' ? Math.min(window.devicePixelRatio, 1) : q === 'medium' ? Math.min(window.devicePixelRatio, 1.25) : Math.min(window.devicePixelRatio, 1.75);
  const key = GARAGE.lights && GARAGE.lights.key;
  if (key) { const s = q === 'low' ? 1024 : q === 'medium' ? 1536 : 2048; key.shadow.mapSize.set(s, s); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } }
  A.renderer.shadowMap.enabled = q !== 'low';
  if (A.composer) {
    A.composer.dispose && A.composer.dispose();
    setupComposer();
  }
  if (A.bloom) A.bloom.enabled = q !== 'low';
  resize();
  scene_materials_refresh();
}
function scene_materials_refresh() { APP.scene.traverse(o => { if (o.material) { const m = Array.isArray(o.material) ? o.material : [o.material]; m.forEach(x => x.needsUpdate = true); } }); }

/* ------------------------------- camera rig ---------------------------------- */
function rigApply(dt) {
  const R = RIG, cam = APP.camera;
  const k = 1 - Math.exp(-9 * dt);
  R.az += (R.gAz - R.az) * k; R.el += (R.gEl - R.el) * k; R.dist += (R.gDist - R.dist) * k;
  R.target.lerp(R.gTarget, k); R.fov += (R.gFov - R.fov) * k;
  if (R.override) {
    cam.position.copy(R.override.pos);
    if (R.override.shake) cam.position.add(R.override.shake);
    rgCamFloor(cam.position);
    cam.lookAt(R.override.target);
    if (cam.isPerspectiveCamera && Math.abs(cam.fov - R.override.fov) > 0.01) { cam.fov = R.override.fov; cam.updateProjectionMatrix(); }
  } else if (GUN.on && cam.isPerspectiveCamera) {
    gunCamApply(cam, dt);                                                           // the firing mode: the gun sight at the firing position (82_gunner.js)
  } else {
    const ce = Math.cos(R.el);
    cam.position.set(R.target.x + R.dist * Math.sin(R.az) * ce, R.target.y + R.dist * Math.sin(R.el), R.target.z + R.dist * Math.cos(R.az) * ce);
    if (APP.shake > 0.001) cam.position.add(new Vector3((Math.random() - .5) * APP.shake, (Math.random() - .5) * APP.shake, (Math.random() - .5) * APP.shake));
    rgCamFloor(cam.position);
    let lookAt = R.target;
    if (R.blend) { R.blend.t += dt; const u = easeInOut(clamp(R.blend.t / 0.9, 0, 1)); cam.position.lerpVectors(R.blend.pos, cam.position.clone(), u); lookAt = R.blend.tgt.clone().lerp(R.target, u); if (u >= 1) R.blend = null; }
    cam.lookAt(lookAt);
    if (cam.isOrthographicCamera) {
      const hh = R.orthoH || 2, as = APP.width / APP.height;
      if (cam.top !== hh || Math.abs(cam.right - hh * as) > 1e-5) { cam.top = hh; cam.bottom = -hh; cam.right = hh * as; cam.left = -hh * as; cam.updateProjectionMatrix(); }
    } else if (Math.abs(cam.fov - R.fov) > 0.01) { cam.fov = R.fov; cam.updateProjectionMatrix(); }
  }
  if (cam.isPerspectiveCamera) gunPlanes(cam, GUN.on && !R.override);              // near / far for a sight looking km down the range, and the open field's haze
  APP.shake *= Math.exp(-6 * dt);
  cam.updateMatrixWorld();
}

function setupInput(canvas) {
  const R = RIG; const ptrs = new Map();
  let pinch0 = 0, dist0 = 0;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    R.drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, btn: e.button, t: performance.now(), moved: false, shift: e.shiftKey };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = GUN.on ? GUN.gMag : R.gDist; R.drag.moved = true; }
    Bus.emit('pointerdown', e);
  });
  canvas.addEventListener('pointermove', e => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    Bus.emit('pointermove', e);
    const d = R.drag; if (!d) return;
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const nd = Math.hypot(a.x - b.x, a.y - b.y); if (GUN.on) gunSetMag(dist0 * Math.max(nd, 1) / Math.max(pinch0, 1)); else R.gDist = clamp(dist0 * pinch0 / Math.max(nd, 1), R.minD, R.maxD); return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 5) d.moved = true;
    if (!d.moved) return;
    R.lastInput = performance.now(); Bus.emit('camuser');
    if (GUN.on && !R.override) { gunDrag(dx, dy); return; }                       // the firing mode: a drag lays the sight (82_gunner.js)
    if (d.btn === 2 || d.btn === 1 || d.shift) {
      const cam = APP.camera, s = R.dist * 0.0014;
      const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
      R.gTarget.addScaledVector(right, -dx * s).addScaledVector(up, dy * s);
      R.gTarget.x = clamp(R.gTarget.x, -4, 4); R.gTarget.z = clamp(R.gTarget.z, -4, 4); R.gTarget.y = clamp(R.gTarget.y, 0.3, 4.5);
    } else {
      R.gAz -= dx * 0.0055; R.gEl = clamp(R.gEl + dy * 0.0045, -0.05, 1.45);
    }
  });
  const up = e => {
    const d = R.drag; ptrs.delete(e.pointerId);
    if (d && !d.moved && e.button === 0 && ptrs.size === 0 && performance.now() - d.t < 600) Bus.emit('click', e);
    if (ptrs.size === 0) R.drag = null;
    Bus.emit('pointerup', e);
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', e => Bus.emit('pointerleave', e));
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (GUN.on && !R.override) { gunZoom(e.deltaY); return; } R.lastInput = performance.now(); Bus.emit('camuser'); R.gDist = clamp(R.gDist * Math.exp(e.deltaY * 0.0011), R.minD, R.maxD); }, { passive: false });
}

/* ---------------------------- pose / x-ray control ----------------------------- */
/** Gun depression limit: with the turret turned towards the rear the barrel would pass through the stern fuel barrels / slat screen,
    so (like the real stabiliser's rear-arc limit) the minimum elevation rises from -6° (turret within 100° of forward) to +3.5° (beyond 140°). */
function gunMinElev(yaw) {
  const w = ((yaw + PI) % TAU + TAU) % TAU - PI, a = Math.abs(w);
  const ss = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const rear = ss((a - 100 * DEG) / (40 * DEG));                                            // aft: stern drums, slat screen
  // over either side (yaw 50°…130°): the stowage box on the front fender (the unditching log on the left skirts lies below the barrel's sweep)
  const side = lerp(-6 * DEG, -2.5 * DEG, Math.min(ss((a - 30 * DEG) / (20 * DEG)), ss((150 * DEG - a) / (20 * DEG))));
  return Math.max(lerp(-6 * DEG, 3.5 * DEG, rear), side);
}
function applyPose(dt) {
  const P = APP.pose, k = 1 - Math.exp(-8 * dt);
  let ch = false;
  for (const key of ['hullYaw', 'hullPitch', 'turretYaw', 'gunElev']) { const d = P.g[key] - P[key]; if (Math.abs(d) > 1e-5) { P[key] += d * k; ch = true; if (Math.abs(d) < 1e-4) P[key] = P.g[key]; } }
  if (ch || P.dirty) {
    GARAGE.turntable.rotation.y = P.hullYaw; vsApplyRoot(P.hullYaw);              // (+ the pose a blast threw the vehicle into, 62_cumulative.js)
    TANK.hull.rotation.x = P.hullPitch;
    if (!TANK.blown) TANK.turret.rotation.y = P.turretYaw;          // a blown-off turret lies where it landed
    TANK.gun.rotation.x = -Math.max(P.gunElev, gunMinElev(P.turretYaw));
    if (!TANK.blown) { updateSolidsWorld(); updateModulesWorld(); }
    P.dirty = false; Bus.emit('pose');
  }
}
function setXrayGoal(v) { APP.xrayGoal = v; }

/* ------------------------------------------------------------------------------
   Shader warm-up.  The first shot used to stutter for seconds: every shader program that a shot needs - the replay particles, the shell model, the X-ray (transparent)
   variant of every exterior material, the interior modules, the wreck materials, the debris - was compiled the moment it was first drawn (D3D / ANGLE: 0.1 - 0.3 s each).
   Shortly after boot all of them are compiled in the background (KHR_parallel_shader_compile through renderer.compileAsync), in the light setup the replay will have.
   ------------------------------------------------------------------------------ */
async function warmShaders() {
  const A = APP, r = A.renderer; if (A.warmedShaders || !r.compileAsync) return; A.warmedShaders = true; const t0 = performance.now(), p0 = r.info.programs.length;
  const g = new Group(); g.name = 'shaderWarm'; g.visible = false; A.scene.add(g);
  const rt = A.composer && (A.composer.readBuffer || A.composer.renderTarget1), compile = (scene) => { const prev = r.getRenderTarget(); if (rt) r.setRenderTarget(rt); try { return r.compileAsync(scene, A.camera); } finally { r.setRenderTarget(prev); } };   // the scene is drawn into the composer's HDR target: no tone mapping, linear output -> other programs than for the canvas
  const geo = new BoxGeometry(0.004, 0.004, 0.004), mats = [];
  const add = (m, inst) => { if (!m) return; const o = inst ? new InstancedMesh(geo, m, 1) : new Mesh(geo, m); if (inst) o.setColorAt(0, new Color(1, 1, 1)); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; g.add(o); mats.push(m); };
  try {
    if (typeof brWarmSources === 'function') for (const src of brWarmSources()) add(brMat(src));                         // wreck variants (75a_break_geo.js)
    if (typeof dbChipMat === 'function') add(dbChipMat(), true);                                                          // debris splinters (instanced, coloured)
    if (typeof dgInnerMat === 'function') add(dgInnerMat());                                                              // inside of a holed barrel / drum    const shell = makeShellModel(SHELLS[2]); shell.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); g.add(shell);   // shell model + halo (all shell types share these materials' programs)
    for (const s of SHELLS) if (s.model) { const mm = makeShellModel(s); mm.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); g.add(mm); }   // missiles, rockets, bomb, iron lump: double-sided bodies, motor flames (70b_munitions.js)
    // shadow-depth variants: three.js re-picks the program of its shared shadow depth material only when instancing / skinning changes between two casters
    // (not when side or map change), so the object drawn right after such a change decides which variant is compiled - a wrecked fitting (double sided,
    // textured) after the crew figures compiled one on the first kill.  Step 4 draws an instanced caster before each side x map state, in this order.
    const sqMats = [], sqTex = makeSoftSprite(), sqTrig = new MeshStandardMaterial({ color: 0x808080 }); sqMats.push(sqTrig);
    { const sq = new Group(); sq.name = 'shadowVariants';
      for (const side of [FrontSide, BackSide, DoubleSide]) for (const map of [null, sqTex]) {
        const ti = new InstancedMesh(geo, sqTrig, 1); ti.castShadow = true; ti.frustumCulled = false; sq.add(ti);
        const m = new MeshStandardMaterial({ color: 0x808080, side, map }), o = new Mesh(geo, m); o.castShadow = true; o.frustumCulled = false; sq.add(o); sqMats.push(m);
      }
      const tc = new InstancedMesh(geo, sqTrig, 1); tc.setColorAt(0, new Color(1, 1, 1)); tc.castShadow = true; tc.frustumCulled = false; sq.add(tc);   // instanced + coloured, front side: the outdoor range's bushes (51_range.js)
      g.add(sq); }
    // 1) everything as it is now (opaque exterior), including the hidden replay group, the interior modules and the warm-up meshes
    await compile(A.scene);
    // 2) the other transparency state of every exterior material (X-ray hologram): 'transparent' is part of the program
    const st = xrayMats.map(m => [m.transparent, m.depthWrite]);
    for (const m of xrayMats) { m.transparent = !m.transparent; m.depthWrite = !m.transparent; }
    let p; try { p = compile(A.scene); } finally { xrayMats.forEach((m, i) => { m.transparent = st[i][0]; m.depthWrite = st[i][1]; }); }
    await p;
    // 3) battle-damage marks (their material has variants with / without a glow map): wait for 72_damage_marks.js to have baked its common textures, then build one mark of each kind
    for (let i = 0; i < 60 && typeof DM !== 'undefined' && !DM.warmDone; i++) await new Promise(res => setTimeout(res, 250));
    const marks = [];
    const tri = new Float32Array([-1, -1, 0, 0, 0, 1, 1, -1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1]);                                   // (a draped mark: the 'real' texture sets of a mark lying on a real hole)
    if (typeof makeDamageMark === 'function') for (const [kind, shell] of [['entry', 'apfsds'], ['entry', 'heat'], ['entry', 'ap'], ['exit', 'apfsds'], ['exit', 'ap'], ['dent', 'ap'], ['dent', 'apfsds'], ['gouge', 'apfsds'], ['scorch', 'he'], ['soot', 'he']]) for (const drape of [null, tri]) {
      try { const mk = makeDamageMark({ kind, pos: new Vector3(), normal: new Vector3(0, 0, 1), dir: null, size: 0.4, seed: 7, shell, caliber: 125, core: shell === 'apfsds' ? 22 : 0, inc: 0, plate: null, brick: null, drape }); if (mk) { mk.traverse(o => { o.frustumCulled = false; }); mk.userData.setHeat && mk.userData.setHeat(1); g.add(mk); marks.push(mk); } } catch (err) { /* warm-up only */ }
    }
    if (marks.length) await compile(A.scene);
    // 4) what only exists while a replay runs (path line) and the shadow-map programs of the new kinds of objects: draw it all once, hidden inside the hull
    const R = REPLAY, pg = R.pathLine.geometry, wl = new BufferGeometry(); wl.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 0.001, 0], 3)); wl.setAttribute('color', new Float32BufferAttribute([1, 1, 1, 1, 1, 1], 3));
    const rv = R.group.visible, lv = R.pathLine.visible; R.pathLine.geometry = wl; R.pathLine.visible = true; R.pathLine.position.set(0, 0.9, 0); if (!R.active) R.group.visible = true;
    g.position.set(0, 0.9, 0); g.visible = true; await settle(2); g.visible = false;
    R.pathLine.geometry = pg; R.pathLine.visible = lv; R.pathLine.position.set(0, 0, 0); if (!R.active) R.group.visible = rv; wl.dispose();
    for (const mk of marks) { g.remove(mk); mk.userData.dispose && mk.userData.dispose(true); }          // keep the marks' materials: their programs stay for the first real mark
    for (const m of sqMats) m.dispose(); sqTex.dispose();                                                  // (the depth variants belong to the shadow map's own material)
  } catch (err) { console.warn('warmShaders:', err && err.message); }
  A.scene.remove(g); geo.dispose(); g.traverse(o => { if (o.isMesh && o.geometry !== geo) o.geometry.dispose(); });
  A.warmMs = Math.round(performance.now() - t0); A.warmPrograms = r.info.programs.length - p0;
}
function updateXray(dt) {
  const A = APP; const d = A.xrayGoal - A.xray;
  if (Math.abs(d) > 0.0005) {
    A.xray += Math.sign(d) * Math.min(Math.abs(d), dt * 2.2);
    setXrayAmount(easeInOut(A.xray));
    applyXrayVisibility(A.xray);
  }
}
function applyXrayVisibility(a) {
  const on = a > 0.02;
  if (TANK.interior) TANK.interior.visible = on;
  const G = GARAGE.lights;
  const ik = easeInOut(a);
  if (G.xray) { G.xray.intensity = 16 * ik; G.xray2.intensity = 12 * ik; G.xray3.intensity = 10 * ik; }
  if (typeof rgXray === 'function') rgXray(ik);                    // outdoors: the daylight dims while the hologram is up
  afXray(ik);                                                       // battle-damage marks are surface paint: they fade out in X-ray
  // exterior plates stop casting shadows once ghosted so the interior is lit
  const cast = a < 0.15;
  for (const s of TANK.solids) if (s.mesh) s.mesh.castShadow = cast;
}

/* adaptive quality: step down when the frame rate stays low */
const AQ = { acc: 0, n: 0, cool: 6 };
function autoQuality(raw) {
  if (raw > 0.25) return;                       // tab was hidden / stalled
  AQ.acc += raw; AQ.n++;
  if (AQ.acc < 2.5) return;
  const fps = AQ.n / AQ.acc; AQ.acc = 0; AQ.n = 0; AQ.cool -= 2.5;
  if (fps < 27 && AQ.cool <= 0 && APP.quality !== 'low') {
    const next = APP.quality === 'high' ? 'medium' : 'low'; AQ.cool = 6; setQuality(next);
    const sel = $('#selQ'); if (sel) sel.value = next; if (typeof toast === 'function') toast('帧率偏低，已自动降低画质: ' + next, 2600);
  }
}
/* ------------------- inspection / screenshot API (tools/shot.mjs) ------------------ */
const INSPECT = { persp: null, ortho: null, saved: null, floor: null };
const settle = (n = 3) => new Promise(res => { let c = 0; const f = () => { if (++c >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(res, 8000); });
function setStudio(on, bg) {
  const A = APP, G = GARAGE;
  if (on) {
    if (!INSPECT.saved) {
      INSPECT.saved = { bg: A.scene.background, fog: A.scene.fog, vis: [] };
      for (const grp of [G.group, RANGE.group, VS.group]) if (grp) grp.traverse(o => { if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && o.visible) { INSPECT.saved.vis.push(o); o.visible = false; } });
      if (!INSPECT.floor) {
        INSPECT.floor = new Mesh(new CircleGeometry(60, 64), new MeshStandardMaterial({ color: 0x70767c, roughness: 0.95, metalness: 0 }));
        INSPECT.floor.rotation.x = -PI / 2; INSPECT.floor.position.y = 0.118; INSPECT.floor.receiveShadow = true; A.scene.add(INSPECT.floor);
      }
      INSPECT.floor.visible = true; A.scene.fog = null;
    }
    A.scene.background = new Color(bg !== undefined ? bg : 0x8d949b);
  } else if (INSPECT.saved) {
    A.scene.background = INSPECT.saved.bg; A.scene.fog = INSPECT.saved.fog; INSPECT.saved.vis.forEach(o => (o.visible = true)); INSPECT.saved = null;
    if (INSPECT.floor) INSPECT.floor.visible = false;
  }
}
/** Deterministic camera / pose / display control for screenshots.  Angles in DEGREES, lengths in metres (WORLD coordinates:
    the vehicle origin is at world (0, 0.12, 0) and it faces world +Z, vehicle LEFT = world +X).
    o = { view:'front|rear|left|right|top|fl|fr|rl|rr', az, el, dist, target:[x,y,z], fov, ortho:bool, orthoH (half height in m),
          studio:bool, bg:0xRRGGBB, hud:bool, hullYaw, hullPitch, turretYaw, gunElev, era, skirts, mode:'exterior|xray|armor', quality, frames }
    returns a Promise that resolves after `frames` rendered frames (default 3). */
function inspect(o = {}) {
  const A = APP, R = RIG;
  if (GUN.on && !o.gun) gunExit();                                    // a scripted view (shot tools, recorder) leaves the firing mode
  const hud = $('#hud'); if (o.hud !== undefined && hud) hud.style.display = o.hud ? '' : 'none';
  if (o.venue) setVenue(o.venue);
  if (o.studio !== undefined) setStudio(!!o.studio, o.bg);
  else if (o.bg !== undefined && INSPECT.saved) A.scene.background = new Color(o.bg);
  const P = A.pose;
  for (const k of ['hullYaw', 'hullPitch', 'turretYaw', 'gunElev']) if (o[k] !== undefined) { P[k] = P.g[k] = o[k] * DEG; P.dirty = true; }
  A.autoRotate = false;
  if (o.era !== undefined) { setEraEnabled(!!o.era); const c = $('#cEra'); if (c) c.checked = !!o.era; }
  if (o.skirts !== undefined) { setSkirts(!!o.skirts); const c = $('#cSkirt'); if (c) c.checked = !!o.skirts; }
  if (o.quality) setQuality(o.quality);
  if (o.mode) setMode(o.mode);
  if (o.ortho !== undefined) {
    if (o.ortho) { if (!INSPECT.ortho) INSPECT.ortho = new OrthographicCamera(-1, 1, 1, -1, -400, 400); if (!INSPECT.persp) INSPECT.persp = A.camera; A.camera = INSPECT.ortho; }
    else if (INSPECT.persp) A.camera = INSPECT.persp;
    if (A.composer) A.composer.passes[0].camera = A.camera;
  }
  const V = { front: [0, 8], rear: [180, 8], left: [90, 8], right: [-90, 8], top: [180, 89.9], fl: [40, 14], fr: [-40, 14], rl: [140, 16], rr: [-140, 16] };
  if (o.view && V[o.view]) { if (o.az === undefined) o.az = V[o.view][0]; if (o.el === undefined) o.el = V[o.view][1]; }
  if (o.az !== undefined) R.az = R.gAz = o.az * DEG;
  if (o.el !== undefined) R.el = R.gEl = o.el * DEG;
  if (o.dist !== undefined) R.dist = R.gDist = o.dist;
  if (o.fov !== undefined) R.fov = R.gFov = o.fov;
  if (o.orthoH !== undefined) R.orthoH = o.orthoH;
  if (o.target) { R.target.set(...o.target); R.gTarget.set(...o.target); }
  R.blend = null; R.override = null;
  A.camera.near = o.near || (A.camera.isOrthographicCamera ? -400 : 0.05); A.camera.far = o.far || 400;
  if (A.camera.isPerspectiveCamera) A.camera.aspect = A.width / A.height;
  A.camera.updateProjectionMatrix();
  return settle(o.frames || 3);
}

/* --------------------------------- main loop ----------------------------------- */
let _last = performance.now(), _fpsAcc = 0, _fpsN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const A = APP; if (!A.ready) return;
  const raw = (now - _last) / 1000; let dt = Math.min(0.05, raw); _last = now;
  if (dt <= 0) return;
  autoQuality(raw);
  A.time += dt; A.frames++;
  _fpsAcc += dt; _fpsN++; if (_fpsAcc > 0.5) { A.fps = _fpsN / _fpsAcc; _fpsAcc = 0; _fpsN = 0; }
  updateGarage(dt, A.time);
  if (A.autoRotate && !(window.REPLAY && REPLAY.active)) { A.pose.g.hullYaw += dt * 0.12; A.pose.hullYaw = A.pose.g.hullYaw; A.pose.dirty = true; }
  applyPose(dt);
  updateXray(dt);
  for (const f of A.onFrame) f(dt, A.time);
  rigApply(dt);
  A.fin.uniforms.uTime.value = A.time;
  A.fin.uniforms.uFlash.value = A.flash; A.flash *= Math.exp(-7 * dt);
  A.composer.render(dt);
}

async function boot() {
  try {
    setLoad('创建渲染器…', 0.02);
    const canvas = $('#gl');
    const A = APP;
    const renderer = A.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, alpha: false });
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
    renderer.outputColorSpace = T.SRGBColorSpace;
    A.width = Math.max(64, window.innerWidth); A.height = Math.max(64, window.innerHeight); A.pr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(A.pr); renderer.setSize(A.width, A.height, false);
    A.scene = new Scene();
    A.camera = new PerspectiveCamera(38, A.width / A.height, 0.08, 220);
    A.camera.position.set(8, 3, 9); A.scene.add(A.camera);
    await nextFrame();

    setLoad('烘焙程序化贴图 (GPU)…', 0.08);
    await nextFrame();
    bakeAllTextures(renderer, m => {});
    createMaterials(renderer);
    setLoad('构建机库场景…', 0.4); await nextFrame();
    buildGarage(A.scene, renderer);
    if (typeof buildRange === 'function') buildRange(A.scene, renderer);        // the outdoor range (51_range.js), hidden until chosen
    vsCraterInit(A.scene); vsPatchGrounds();                                    // near-miss craters on the floor; floors / terrain open where a bomb dug a crater (62_cumulative.js)
    setLoad('建模车辆 · 装甲板与行走机构…', 0.55); await nextFrame();
    buildTank(renderer);
    TANK.root.position.y = 0.12; A.scene.add(TANK.root);
    TANK.root.updateMatrixWorld(true); updateSolidsWorld();
    if (typeof buildInterior === 'function') { setLoad('构建内部模块 · 乘员/弹药/发动机…', 0.7); await nextFrame(); buildInterior(); }
    setupComposer();
    setupInput(canvas);
    window.addEventListener('resize', resize);
    resize();
    if (typeof initBallistics === 'function') initBallistics();
    if (typeof initReplay === 'function') initReplay();
    if (typeof initUI === 'function') { setLoad('初始化界面…', 0.92); await nextFrame(); initUI(); }
    setLoad('就绪', 1);
    A.ready = true;
    setTimeout(warmShaders, 900);                                    // compile what the first shot needs, in the background
    // small scripting / debugging API
    window.ARMORLAB = { APP, RIG, TANK, ATT, inspect, settle, INSPECT, GARAGE, MAT, TK, REPLAY, SFX, GUN, gunEnter, gunExit, gunFire, gunAimAt, gunSetMag, gunLase, gunCentre, SHELLS, THREE, simulateShot, analyzeRay, fireShot, shotRay, collectHits, attackText, contactBreachT, bluntPen, pigCap, pigPunch, pigCrater, PIG, setAmmoLoad, AMMO_LOADS, setVenue, RANGE, VS, vsReset, setCumulative, vsScarAt, vsNearMiss, vsGroundHit, vsHullDist, vsSummary, vsText, VS_TUNE, vsBlastLoad, vsThrowSim, vsPitFor, vsGroundWith, startReplay, closeReplay, seekReplay, restartReplay, toggleReplay, setMode, selectShell, setSkirts, setEraEnabled, applyPaint, setQuality,
      Solid, makePlate, makeSolidFromPoints, surfaceAt, solidGeometry, refreshToggles, updateSolidsWorld, PAINTS, U, bodyStateAt, AFTER, afEnterView, afRepair, showAftermath, afUpdate, afPlan, makeDamageMark, BR, DB, brPlanShot, brBegin, brAt, brFlush, brClear, brPrep, brBake, brUnbake, brBakeStep, DG, dgPlanShot, dgBuild, dgAt, dgClear, dgCoplanar, dgFrame,   // geometry / paint / replay / aftermath helpers for --eval debugging
      /** one-line report of a solid: ARMORLAB.describe('glacis') */
      describe(id) { const s = TANK.solidById[id]; if (!s) return null; return { id: s.id, cn: s.cn, part: s.part, group: s.group, type: s.type, kind: s.kind, t: s.tNom, q: s.q, faces: s.faces.length, bounds: [s.bounds.min.toArray().map(v => +v.toFixed(3)), s.bounds.max.toArray().map(v => +v.toFixed(3))] }; },
      /** fire at normalised screen coordinates (0..1) with the current shell/range */
      fireAtScreen(u, v, seed) { const nd = new Vector2(u * 2 - 1, -(v * 2 - 1)); const rc = new Raycaster(); rc.setFromCamera(nd, A.camera); fireShot(rc.ray.origin.clone(), rc.ray.direction.clone(), { seed }); } };
    requestAnimationFrame(frame);
    const ld = $('#loading'); if (ld) { ld.style.opacity = 0; setTimeout(() => ld.remove(), 700); }
  } catch (err) {
    console.error(err);
    setLoad('初始化失败: ' + (err && err.message), 1);
    const m = $('#loadmsg'); if (m) m.style.color = '#ff6b5a';
  }
}
window.addEventListener('DOMContentLoaded', boot);
if (document.readyState !== 'loading') boot();

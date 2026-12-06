'use strict';
/* ============================================================================
   70_replay.js : plays a Replay object (from 61_sim.js) back at any time T.
   Everything is a pure function of T, so the replay can be scrubbed, stepped,
   slowed down and restarted.  GPU particles are stateless (position = f(T)).
   ============================================================================ */
const REPLAY = {
  active: false, rep: null, T: 0, playing: false, speed: 1, auto: true, finished: false,
  group: null, add: null, alpha: null, streak: null, rings: [], light: null, bodyGroup: null, pathLine: null, channels: [],
  camTrack: null, camStart: null, history: [], prevXray: 0, prevMode: 'exterior', modHud: {}, tickAcc: 0, shellModel: null,
  aftermath: false, holdEnd: 0, autoRestore: false          // aftermath view (73_aftermath.js): the replay has ended, X-ray is off and the camera is free (autoRestore: the cinematic camera was only suspended)
};

/* ------------------------------- shaders ------------------------------------ */
const PART_VS = `
attribute vec3 aP0; attribute vec4 aVL; attribute vec4 aTS; attribute vec4 aG; attribute vec4 aC0; attribute vec4 aC1;
uniform float uT; uniform float uGround; varying vec2 vUv; varying vec4 vCol; varying float vSeed;
void main(){
  float age = uT - aTS.x; float life = aVL.w;
  if (age < 0.0 || age > life || life <= 0.0) { gl_Position = vec4(2.0,2.0,2.0,1.0); vCol = vec4(0.0); vUv = vec2(0.0); vSeed = 0.0; return; }
  float u = age / life; float k = aTS.w;
  float dm = k > 1e-4 ? (1.0 - exp(-k * age)) / k : age;
  vec3 p = aP0 + aVL.xyz * dm + vec3(0.0, -0.5 * aG.x * age * age, 0.0);
  if (p.y < uGround) p.y = uGround + (uGround - p.y) * 0.3;            // falling sparks and droplets bounce off the floor (one damped bounce)
  float size = mix(aTS.y, aTS.z, pow(u, 0.65));
  float rot = aG.y + aG.z * age;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec2 c = position.xy; float cs = cos(rot), sn = sin(rot);
  mv.xy += vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) * size;
  gl_Position = projectionMatrix * mv;
  vCol = mix(aC0, aC1, smoothstep(0.0, 1.0, u)); vUv = c + 0.5; vSeed = aG.w;
}`;
const PART_FS = (smoke) => `
varying vec2 vUv; varying vec4 vCol; varying float vSeed;
float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
void main(){
  if (vCol.a <= 0.0) discard;
  float d = length(vUv - 0.5) * 2.0;
  float a = 1.0 - smoothstep(0.0, 1.0, d); a *= a;
  ${smoke ? 'float nn = n2(vUv * 3.5 + vSeed * 17.0) * 0.6 + n2(vUv * 8.0 - vSeed * 9.0) * 0.4; a *= 0.35 + 1.1 * nn; a = clamp(a, 0.0, 1.0);' : ''}
  gl_FragColor = vec4(vCol.rgb, vCol.a * a);
}`;
const STREAK_VS = `
attribute vec3 aHead; attribute vec3 aTail; attribute vec4 aCol; attribute float aW;
varying float vS; varying vec4 vCol; varying float vX;
void main(){
  vec4 h = viewMatrix * vec4(aHead, 1.0); vec4 t = viewMatrix * vec4(aTail, 1.0);
  vec2 d2 = h.xy - t.xy; float l = length(d2); d2 = l > 1e-6 ? d2 / l : vec2(0.0, 1.0);
  vec2 nrm = vec2(-d2.y, d2.x);
  float s = position.y + 0.5;
  vec4 pv = mix(t, h, s);
  float w = aW * (0.25 + 0.75 * s);
  pv.xy += nrm * position.x * w * 2.0 + d2 * (s - 0.5) * 0.0;
  // extend by a billboard pad so very short streaks stay visible as dots
  pv.xy += d2 * (s > 0.5 ? 1.0 : -1.0) * aW * 0.8;
  gl_Position = projectionMatrix * pv;
  vS = s; vCol = aCol; vX = position.x * 2.0;
}`;
const STREAK_FS = `
varying float vS; varying vec4 vCol; varying float vX;
void main(){
  float a = pow(vS, 1.3) * (1.0 - vX * vX); a = clamp(a, 0.0, 1.0);
  vec3 col = vCol.rgb * (0.6 + 1.2 * pow(vS, 4.0));
  gl_FragColor = vec4(col, a * vCol.a);
}`;

/* --------------------------- particle buffer helper --------------------------- */
class PBuf {
  constructor(cap, smoke) {
    this.cap = cap; this.n = 0;
    const geo = this.geo = new InstancedBufferGeometry();
    const pl = new PlaneGeometry(1, 1);
    geo.setIndex(pl.index); geo.setAttribute('position', pl.attributes.position); geo.setAttribute('uv', pl.attributes.uv);
    const mk = (k) => { const a = new InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(T.DynamicDrawUsage); return a; };
    this.a = { aP0: mk(3), aVL: mk(4), aTS: mk(4), aG: mk(4), aC0: mk(4), aC1: mk(4) };
    for (const k in this.a) geo.setAttribute(k, this.a[k]);
    geo.instanceCount = 0;
    const mat = this.mat = new ShaderMaterial({
      uniforms: { uT: { value: -1 }, uGround: { value: 0.125 } }, vertexShader: PART_VS, fragmentShader: PART_FS(smoke), transparent: true, depthWrite: false,
      blending: smoke ? NormalBlending : AdditiveBlending, fog: false
    });
    this.mesh = new Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = smoke ? 3 : 4;
  }
  clear() { this.n = 0; this.geo.instanceCount = 0; }
  /** p: {pos,vel,T,life,size:[a,b],drag,grav,rot,spin,seed,c0,c1} */
  add(p) {
    if (this.n >= this.cap) return;
    const i = this.n++, A = this.a;
    A.aP0.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
    const v = p.vel || ZERO3; A.aVL.setXYZW(i, v.x, v.y, v.z, p.life);
    A.aTS.setXYZW(i, p.T, p.size[0], p.size[1], p.drag || 0);
    A.aG.setXYZW(i, p.grav || 0, p.rot || 0, p.spin || 0, p.seed === undefined ? Math.random() : p.seed);
    A.aC0.setXYZW(i, ...p.c0); A.aC1.setXYZW(i, ...p.c1);
  }
  commit() { for (const k in this.a) { this.a[k].needsUpdate = true; this.a[k].clearUpdateRanges && this.a[k].clearUpdateRanges(); } this.geo.instanceCount = this.n; }
}
const ZERO3 = new Vector3();

/* ------------------------------- effect recipes ------------------------------- */
function buildParticles(rep) {
  const R = REPLAY, rng = new RNG(rep.seed * 7 + 3), A = R.add, S = R.alpha;
  A.clear(); S.clear();
  const V = (x, y, z) => new Vector3(x, y, z);
  const rv = (s) => randomUnit(rng).multiplyScalar(s);
  const hot0 = [3.0, 2.0, 0.9, 1.0], hot1 = [1.0, 0.22, 0.04, 0.0];
  const spark = (pos, dir, n, speed, spread, T0, size = 0.035, life = 0.9, grav = 5) => {
    for (let i = 0; i < n; i++) {
      const v = dir.clone().multiplyScalar(speed * rng.range(0.35, 1.2)).add(rv(speed * spread * rng.range(0.2, 1.0)));
      A.add({ pos, vel: v, T: T0 + rng.range(0, 0.03), life: life * rng.range(0.5, 1.2), size: [size * rng.range(0.7, 1.5), 0.0], drag: 0.7, grav, c0: hot0, c1: hot1, seed: rng.next() });
    }
  };
  const smokePuff = (pos, T0, n, size, life, col, rise = 0.6, spread = 0.6) => {
    for (let i = 0; i < n; i++) S.add({ pos: pos.clone().add(rv(size * 0.2)), vel: V((rng.next() - .5) * spread, rise * rng.range(0.4, 1.3), (rng.next() - .5) * spread), T: T0 + rng.range(0, 0.2), life: life * rng.range(0.7, 1.2), size: [size * rng.range(0.3, 0.6), size * rng.range(1.2, 2.2)], drag: 0.4, grav: -0.12, rot: rng.range(0, TAU), spin: rng.range(-0.6, 0.6), c0: [col[0], col[1], col[2], col[3]], c1: [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7, 0.0] });
  };
  const fireball = (pos, T0, sc, nBlob, nSmoke) => {
    A.add({ pos, T: T0, life: 0.3, size: [2.4 * sc, 0.3 * sc], c0: [3.2, 2.5, 1.6, 1.0], c1: [1.2, 0.5, 0.15, 0.0] });
    for (let i = 0; i < nBlob; i++) A.add({ pos: pos.clone().add(rv(0.12 * sc)), vel: rv(sc * rng.range(1.2, 3.4)), T: T0 + rng.range(0, 0.1), life: rng.range(0.6, 1.3), size: [0.5 * sc, rng.range(1.3, 2.2) * sc], drag: 2.0, grav: -1.5, rot: rng.range(0, TAU), spin: rng.range(-1.2, 1.2), c0: [2.8, 1.5, 0.5, 0.95], c1: [0.7, 0.1, 0.02, 0.0], seed: rng.next() });
    smokePuff(pos, T0 + 0.25, nSmoke, 1.1 * sc, 3.6, [0.13, 0.12, 0.11, 0.6], 0.9, 0.8);
  };

  // molten droplets (white-hot steel thrown out of a hole: heavy, slow to cool, they fall and bounce) and embers (glowing flakes drifting up for a few seconds)
  const molten = (pos, dir, n, speed, T0, sc) => {
    for (let i = 0; i < n; i++) A.add({ pos: pos.clone(), vel: coneDir(dir, 0.75, rng, 0.85).multiplyScalar(speed * rng.range(0.3, 1.0)), T: T0 + rng.range(0, 0.05), life: rng.range(1.1, 2.2), size: [0.028 * sc * rng.range(0.7, 1.4), 0.008], drag: 0.35, grav: 9.8, c0: [3.4, 1.9, 0.7, 1], c1: [0.7, 0.09, 0.02, 0.0], seed: rng.next() });
  };
  const embers = (pos, n, T0, spread) => {
    for (let i = 0; i < n; i++) A.add({ pos: pos.clone().add(rv(spread * 0.4)), vel: V((rng.next() - 0.5) * 0.5, rng.range(0.2, 0.7), (rng.next() - 0.5) * 0.5), T: T0 + rng.range(0.05, 0.6), life: rng.range(1.8, 3.4), size: [0.014 * rng.range(0.7, 1.4), 0.004], drag: 1.6, grav: -0.25, c0: [2.6, 1.0, 0.25, 0.95], c1: [0.5, 0.05, 0.01, 0.0], seed: rng.next() });
  };
  for (const f of rep.fx) {
    const p = f.pos, T0 = f.T;
    switch (f.kind) {
      case 'impactFlash': {
        A.add({ pos: p, T: T0, life: 0.20, size: [1.2 * f.scale, 0.1 * f.scale], c0: [3.4, 2.4, 1.2, 1], c1: [1.4, 0.4, 0.1, 0] });
        spark(p, f.normal, 14, 3.0, 0.7, T0, 0.03, 0.6);
        molten(p, f.normal, 6, 2.2, T0, 0.8); embers(p, 8, T0, 0.12);
        break;
      }
      case 'flash': A.add({ pos: p, T: T0, life: 0.3, size: [2.0 * f.scale, 0.2 * f.scale], c0: [3.0, 2.4, 1.6, 1], c1: [1.0, 0.4, 0.1, 0] }); break;
      case 'sparks': spark(p, f.dir || f.normal || V(0, 1, 0), f.n, f.speed, f.spread, T0); break;
      case 'dust': smokePuff(p, T0, f.n, f.size, 1.8, [0.34, 0.31, 0.27, 0.45], 0.35, 1.2); break;
      case 'fireball': fireball(p, T0, f.scale, 12, 10); break;
      case 'exitFlash': {
        for (let i = 0; i < 14; i++) A.add({ pos: p, vel: coneDir(f.dir, 0.4, rng, 0.9).multiplyScalar(rng.range(2, 6) * f.scale * 2), T: T0, life: rng.range(0.2, 0.5), size: [0.3 * f.scale, 0.05], drag: 1.5, c0: [3.0, 1.8, 0.6, 1], c1: [1.0, 0.2, 0.03, 0], seed: rng.next() });
        spark(p, f.dir, 40, 4, 0.6, T0, 0.03, 0.8);
        molten(p, f.dir, 18, 3.6, T0, 1.1); embers(p, 12, T0, 0.18);
        break;
      }
      case 'fragSpark': spark(p, V(0, 1, 0), f.n, 1.4, 1.0, T0, 0.025, 0.4, 3); break;
      case 'fragFlash': A.add({ pos: p, T: T0, life: 0.16, size: [0.18, 0.03], c0: [2.6, 1.9, 1.0, 1], c1: [1.0, 0.3, 0.05, 0] }); break;
      case 'eraBlast': {
        A.add({ pos: p, T: T0, life: 0.26, size: [1.7 * f.scale, 0.15], c0: [3.6, 2.3, 1.0, 1], c1: [1.4, 0.45, 0.1, 0] });
        spark(p, f.normal, 52, 6.5, 0.9, T0, 0.04, 0.9, 6);
        smokePuff(p, T0 + 0.05, 8, 0.7, 2.0, [0.22, 0.2, 0.18, 0.55], 0.6, 1.0);
        for (let i = 0; i < 5; i++) A.add({ pos: p, vel: coneDir(f.normal, 0.9, rng, 0.9).multiplyScalar(rng.range(3, 8)), T: T0, life: rng.range(0.9, 1.5), size: [0.09, 0.06], drag: 0.25, grav: 7, rot: rng.range(0, TAU), spin: rng.range(-9, 9), c0: [2.0, 1.5, 0.9, 1], c1: [0.5, 0.18, 0.04, 0], seed: rng.next() });
        break;
      }
      case 'bloodFlash': A.add({ pos: p, T: T0 + 0.02, life: 1.0, size: [0.45, 0.8], c0: [2.2, 0.16, 0.1, 0.9], c1: [0.5, 0.02, 0.02, 0] }); break;
      case 'ventJet': {                       // bustle magazine cook-off: the pop, then a roaring column of flame out of the blow-off panel openings for f.dur seconds, sparks, smoke
        const up = f.up || V(0, 1, 0), sc = f.scale, pts = f.pts && f.pts.length ? f.pts : [p];
        A.add({ pos: p.clone().addScaledVector(up, 0.35), T: T0, life: 0.35, size: [3.2 * sc, 0.4], c0: [3.4, 2.6, 1.6, 1], c1: [1.4, 0.5, 0.12, 0] });
        for (let t = 0; t < f.dur; t += 0.03) {
          const k = Math.exp(-t * 0.85);
          for (const q of pts) {
            if (rng.next() > 0.45 + 0.55 * k) continue;
            const v = coneDir(up, 0.14 + 0.1 * (1 - k), rng, 0.9).multiplyScalar(rng.range(7, 14) * (0.4 + 0.6 * k) * sc);
            A.add({ pos: q.clone().add(V((rng.next() - .5) * 0.22, 0, (rng.next() - .5) * 0.4)), vel: v, T: T0 + t + rng.range(0, 0.03), life: rng.range(0.45, 0.85), size: [0.26 * sc, rng.range(0.9, 1.5) * sc * (0.55 + 0.45 * k)], drag: 1.3, grav: -2.2, rot: rng.range(0, TAU), spin: rng.range(-2, 2), c0: k > 0.6 ? [3.2, 2.1, 0.9, 0.95] : [2.8, 1.4, 0.4, 0.9], c1: [0.8, 0.12, 0.02, 0.0], seed: rng.next() });
          }
          if (rng.chance(0.55 * k + 0.1)) spark(pts[Math.floor(rng.next() * pts.length)], up, 4, 10 * sc, 0.35, T0 + t, 0.035, 1.3, 6);
        }
        smokePuff(p.clone().addScaledVector(up, 1.4), T0 + 0.5, 26, 1.3 * sc, 4.6, [0.12, 0.11, 0.10, 0.6], 1.5, 0.7);
        embers(p, 34, T0 + 0.2, 0.7);
        break;
      }
      case 'megaBlast': {                       // a 1000-kg bomb at the ground: a blinding flash, a fireball that glows for a fraction of a second only and turns into a dirty
        const k = f.scale, gy = f.gy !== undefined ? f.gy : 0.12, base = f.inside ? p.clone() : V(p.x, gy + 0.25, p.z);       // brown-black cloud of soil and soot, the column of earth and the clods raining
        const col = f.inside ? [0.1, 0.095, 0.09, 0.9] : [0.17, 0.13, 0.095, 0.9];         // (inside the hull: the column is smoke and torn steel, not earth)
        // back, the shock running out along the ground as a ring of dust, the mushroom (a ground burst is dark, not a fireball film)
        A.add({ pos: base.clone().add(V(0, 0.5 * k, 0)), T: T0, life: 0.14, size: [2.2 * k, 1.0 * k], c0: [4.0, 3.5, 2.8, 1], c1: [2.0, 1.0, 0.4, 0] });
        for (let i = 0; i < 26; i++) { const u = rv(1).normalize(); u.y = Math.abs(u.y) * 0.7 + 0.3; A.add({ pos: base.clone().addScaledVector(u, 0.2 * k * rng.next()), vel: u.multiplyScalar(k * rng.range(1.6, 3.4)), T: T0 + rng.range(0, 0.05), life: rng.range(0.22, 0.5), size: [0.5 * k, rng.range(0.9, 1.4) * k], drag: 3.0, grav: -1.0, rot: rng.range(0, TAU), spin: rng.range(-1, 1), c0: [3.0, 1.8, 0.6, 0.9], c1: [0.5, 0.1, 0.02, 0.0], seed: rng.next() }); }
        for (let i = 0; i < 46; i++) { const u = rv(1).normalize(); u.x *= 0.6; u.z *= 0.6; u.y = Math.abs(u.y) * 0.5 + 0.55; S.add({ pos: base.clone().addScaledVector(u, 0.3 * k * rng.next()), vel: u.multiplyScalar(k * rng.range(0.9, 2.2)), T: T0 + rng.range(0.08, 0.3), life: rng.range(3.5, 6.5), size: [0.5 * k, rng.range(1.1, 1.8) * k], drag: 1.4, grav: -0.5, rot: rng.range(0, TAU), spin: rng.range(-0.5, 0.5), c0: [0.26, 0.17, 0.1, 0.8], c1: [0.14, 0.13, 0.12, 0.0], seed: rng.next() }); }   // (it rises: the vehicle beside it shows through below)
        for (let i = 0; i < 160; i++) A.add({ pos: base, vel: rv(rng.range(16, 48)).add(V(0, rng.range(4, 18), 0)), T: T0, life: rng.range(0.8, 2.2), size: [0.07 * (1 + k * 0.08), 0.0], drag: 0.18, grav: 9.8, c0: hot0, c1: hot1, seed: rng.next() });
        for (let i = 0; i < 240; i++) {               // the column of earth: most of it nearly straight up, the rest thrown out low
          const low = rng.next() < 0.25, a = rng.range(0, TAU), el = low ? rng.range(0.25, 0.55) : rng.range(1.0, 1.5), sp = k * (low ? rng.range(1.4, 3.0) : rng.range(2.2, 5.6));
          S.add({ pos: base.clone().add(V((rng.next() - .5) * 0.5 * k, rng.next() * 0.3 * k, (rng.next() - .5) * 0.5 * k)), vel: V(Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(a) * Math.cos(el) * sp), T: T0 + rng.range(0.02, 0.25), life: rng.range(2.4, 4.4), size: [rng.range(0.12, 0.4) * k, rng.range(0.45, 1.1) * k], drag: 0.32, grav: 9.8, rot: rng.range(0, TAU), spin: rng.range(-0.8, 0.8), c0: col, c1: [0.24, 0.2, 0.16, 0.0], seed: rng.next() });
        }
        for (let i = 0; i < 70; i++) { const a = rng.range(0, TAU), el = rng.range(0.5, 1.4), sp = k * rng.range(1.5, 4.2);   // clods
          S.add({ pos: base.clone(), vel: V(Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(a) * Math.cos(el) * sp), T: T0 + rng.range(0.05, 0.3), life: rng.range(2.6, 4.2), size: [rng.range(0.05, 0.12) * k, rng.range(0.05, 0.12) * k], drag: 0.05, grav: 9.8, rot: rng.range(0, TAU), spin: rng.range(-4, 4), c0: [0.1, 0.08, 0.06, 1], c1: [0.12, 0.1, 0.08, 0.9], seed: rng.next() }); }
        for (let i = 0; i < 150; i++) { const a = i / 150 * TAU + rng.range(-0.02, 0.02), d = V(Math.cos(a), 0, Math.sin(a));   // the ground shock: a ring of dust running out
          S.add({ pos: base.clone().addScaledVector(d, 0.3 * k).add(V(0, -0.1, 0)), vel: d.clone().multiplyScalar(k * rng.range(4.5, 7.5)).add(V(0, rng.range(0.5, 2.0), 0)), T: T0 + rng.range(0.03, 0.12), life: rng.range(1.5, 2.6), size: [0.18 * k, rng.range(0.6, 1.0) * k], drag: 1.35, grav: 0.3, rot: rng.range(0, TAU), spin: rng.range(-0.5, 0.5), c0: [0.56, 0.5, 0.42, 0.42], c1: [0.5, 0.46, 0.4, 0.0], seed: rng.next() }); }
        for (let i = 0; i < 70; i++) S.add({ pos: base.clone().add(V((rng.next() - .5) * k, rng.range(0.6, 2.6) * k, (rng.next() - .5) * k)), vel: V((rng.next() - .5) * 2.5, rng.range(4, 11), (rng.next() - .5) * 2.5), T: T0 + rng.range(0.3, 1.3), life: rng.range(5.5, 9.5), size: [0.6 * k, rng.range(1.6, 2.4) * k], drag: 0.55, grav: -0.25, rot: rng.range(0, TAU), spin: rng.range(-0.3, 0.3), c0: [0.13, 0.12, 0.11, 0.62], c1: [0.1, 0.1, 0.1, 0.0], seed: rng.next() });   // the mushroom
        break;
      }
      case 'pigSplash': {                       // the pig on armour (61 pigStop) / backsplash at a hole it punched (pen) / into the ground: a flash of shock-heated air, the sheet of
        // blood and tissue running out along the plate at ~1.5-2 km/s while the column arrives (0.6 ms = ~0.25 s here), a red mist that thins to a pink haze and hangs,
        // droplets and scraps that fall and bounce, steam where it was shock-heated; soil and clods for a ground hit
        const n = f.normal || V(0, 1, 0), sc = f.scale || 1, sl = f.slide || 0, [bu, bw] = perpBasis(n), tg = (f.tang || bu).clone();
        const pen = !!f.pen, gnd = !!f.ground, k = pen ? 0.6 : 1, dur = 0.24;
        A.add({ pos: p.clone().addScaledVector(n, 0.3), T: T0, life: 0.09, size: [2.4 * sc, 0.7 * sc], c0: [3.0, 2.8, 2.6, 1], c1: [1.2, 0.5, 0.45, 0] });          // the air trapped in front of the pig, shocked to ~2000 K
        A.add({ pos: p.clone().addScaledVector(n, 0.12), T: T0, life: 0.045, size: [1.1 * sc, 1.8 * sc], c0: [3.4, 3.2, 3.0, 1], c1: [1.8, 1.1, 0.9, 0] });
        const radial = () => { const a = rng.range(0, TAU); return bu.clone().multiplyScalar(Math.cos(a)).addScaledVector(bw, Math.sin(a)); };
        const sheet = (lo, hi, lift) => {      // a velocity in the sheet: radial along the plate, a little off it, carried downstream by the sliding part of the speed
          const r = radial(), down = Math.max(0, r.dot(tg)), s = (lo + (hi - lo) * Math.pow(rng.next(), 0.6)) * (1 + 1.4 * sl * down) * (0.6 + 0.4 * sc);
          return r.multiplyScalar(s).addScaledVector(n, s * (gnd ? rng.range(0.3, 1.0) : pen ? rng.range(0.25, 0.8) : rng.range(lift[0], lift[1]))).addScaledVector(tg, s * sl * 0.6);
        };
        const at = (rad) => { const r = radial().multiplyScalar(rad * Math.sqrt(rng.next())); return p.clone().add(r).addScaledVector(n, 0.04); };
        for (let i = 0; i < Math.round(520 * sc * k); i++) {        // the sheet's mist: dense red close to the plate, thinning to pink as it spreads and mixes with steam
          const t = T0 + dur * Math.pow(rng.next(), 1.6);
          S.add({ pos: at(0.3 * sc), vel: sheet(2.5, 10, [0.03, 0.25]), T: t, life: rng.range(1.4, 3.0), size: [rng.range(0.18, 0.32) * sc, rng.range(0.6, 1.2) * sc], drag: 2.6, grav: 0.25, rot: rng.range(0, TAU), spin: rng.range(-0.8, 0.8),
            c0: [0.36 + 0.1 * rng.next(), 0.035, 0.03, 0.42], c1: [0.62, 0.36, 0.34, 0.0], seed: rng.next() });
        }
        for (let i = 0; i < Math.round(70 * sc * k); i++) {         // the pink haze that hangs and drifts for seconds
          S.add({ pos: at(0.9 * sc).addScaledVector(n, rng.range(0.1, 0.6) * sc), vel: sheet(0.4, 2.2, [0.1, 0.5]).add(V(0, rng.range(0, 0.3), 0)), T: T0 + rng.range(0.05, 0.5), life: rng.range(3.8, 6.5), size: [0.7 * sc, rng.range(1.6, 2.8) * sc], drag: 0.9, grav: -0.04, rot: rng.range(0, TAU), spin: rng.range(-0.25, 0.25),
            c0: [0.55, 0.22, 0.21, 0.20], c1: [0.66, 0.50, 0.49, 0.0], seed: rng.next() });
        }
        for (let i = 0; i < Math.round(260 * sc * k); i++) {        // droplets: thrown fast, fall and bounce off the floor
          S.add({ pos: at(0.25 * sc), vel: sheet(4, 15, [0.05, 0.45]).add(V(0, rng.range(0, 2.5), 0)), T: T0 + dur * rng.next(), life: rng.range(1.1, 2.4), size: [rng.range(0.016, 0.04), rng.range(0.012, 0.028)], drag: 0.5, grav: 9.8, rot: rng.range(0, TAU),
            c0: [0.24, 0.010, 0.008, 1], c1: [0.16, 0.008, 0.006, 0.9], seed: rng.next() });
        }
        for (let i = 0; i < Math.round(22 * sc * k); i++) {         // scraps of meat and bone
          S.add({ pos: at(0.2 * sc), vel: sheet(2, 7, [0.2, 0.7]).add(V(0, rng.range(1, 4), 0)), T: T0 + dur * rng.next(), life: rng.range(1.6, 3.0), size: [rng.range(0.05, 0.1), rng.range(0.04, 0.08)], drag: 0.12, grav: 9.8, rot: rng.range(0, TAU), spin: rng.range(-8, 8),
            c0: [0.20, 0.028, 0.022, 1], c1: [0.15, 0.03, 0.026, 0.95], seed: rng.next() });
        }
        for (let i = 0; i < Math.round(28 * sc * k); i++) S.add({ pos: p.clone().addScaledVector(n, 0.2).add(rv(0.25 * sc)), vel: n.clone().multiplyScalar(rng.range(0.4, 1.6)).add(V((rng.next() - .5) * 0.8, rng.range(0.3, 1.2), (rng.next() - .5) * 0.8)),     // steam
          T: T0 + rng.range(0.03, 0.4), life: rng.range(2.2, 4.0), size: [0.35 * sc, rng.range(1.2, 2.0) * sc], drag: 0.9, grav: -0.35, rot: rng.range(0, TAU), spin: rng.range(-0.4, 0.4), c0: [0.78, 0.70, 0.68, 0.36], c1: [0.86, 0.84, 0.83, 0.0], seed: rng.next() });
        if (gnd) {                              // a ground hit: the crater's soil, thrown out in a curtain, clods raining back, a dust ring
          for (let i = 0; i < 170; i++) { const a = rng.range(0, TAU), el = rng.range(0.45, 1.35), s = rng.range(4, 11); S.add({ pos: p.clone().add(V((rng.next() - .5) * 0.6, 0.1, (rng.next() - .5) * 0.6)), vel: V(Math.cos(a) * Math.cos(el) * s, Math.sin(el) * s, Math.sin(a) * Math.cos(el) * s).addScaledVector(tg, s * sl * 0.5), T: T0 + rng.range(0, 0.15), life: rng.range(2.2, 3.8), size: [rng.range(0.15, 0.4), rng.range(0.6, 1.3)], drag: 0.45, grav: 9.8, rot: rng.range(0, TAU), spin: rng.range(-0.8, 0.8), c0: [0.17, 0.13, 0.10, 0.9], c1: [0.24, 0.20, 0.16, 0.0], seed: rng.next() }); }
          for (let i = 0; i < 50; i++) { const a = rng.range(0, TAU), el = rng.range(0.4, 1.3), s = rng.range(3, 9); S.add({ pos: p.clone(), vel: V(Math.cos(a) * Math.cos(el) * s, Math.sin(el) * s, Math.sin(a) * Math.cos(el) * s), T: T0 + rng.range(0.02, 0.2), life: rng.range(2, 3.4), size: [rng.range(0.06, 0.14), rng.range(0.06, 0.14)], drag: 0.05, grav: 9.8, rot: rng.range(0, TAU), spin: rng.range(-4, 4), c0: [0.1, 0.08, 0.06, 1], c1: [0.12, 0.1, 0.08, 0.9], seed: rng.next() }); }
          for (let i = 0; i < 90; i++) { const a = i / 90 * TAU, d = V(Math.cos(a), 0, Math.sin(a)); S.add({ pos: p.clone().addScaledVector(d, 0.4), vel: d.multiplyScalar(rng.range(5, 9)).add(V(0, rng.range(0.4, 1.6), 0)), T: T0 + rng.range(0.02, 0.1), life: rng.range(1.4, 2.4), size: [0.2, rng.range(0.7, 1.1)], drag: 1.4, grav: 0.3, rot: rng.range(0, TAU), spin: rng.range(-0.5, 0.5), c0: [0.5, 0.45, 0.38, 0.4], c1: [0.48, 0.44, 0.38, 0.0], seed: rng.next() }); }
        }
        break;
      }
      case 'pigSpray': {                        // the plug and the rest of the pig bursting through: a cone of red mist and droplets, sparks off the sheared steel
        const d = f.dir || V(0, 0, 1), sc = f.scale || 1;
        for (let i = 0; i < Math.round(110 * sc); i++) S.add({ pos: p.clone(), vel: coneDir(d, 0.55, rng, 0.8).multiplyScalar(rng.range(3, 12) * sc), T: T0 + rng.range(0, 0.04), life: rng.range(1.2, 2.6), size: [0.1, rng.range(0.4, 0.9) * sc], drag: 2.0, grav: 0.4, rot: rng.range(0, TAU), spin: rng.range(-0.6, 0.6), c0: [0.48, 0.07, 0.06, 0.8], c1: [0.62, 0.38, 0.36, 0.0], seed: rng.next() });
        for (let i = 0; i < Math.round(90 * sc); i++) S.add({ pos: p.clone(), vel: coneDir(d, 0.7, rng, 0.8).multiplyScalar(rng.range(3, 14)), T: T0 + rng.range(0, 0.03), life: rng.range(1.0, 2.2), size: [rng.range(0.018, 0.04), 0.015], drag: 0.4, grav: 9.8, rot: rng.range(0, TAU), c0: [0.30, 0.012, 0.01, 1], c1: [0.2, 0.01, 0.008, 0.9], seed: rng.next() });
        spark(p, d, Math.round(40 * sc), 6, 0.7, T0, 0.035, 0.8);
        break;
      }
      case 'pigSteam': {                        // the steam explosion inside (61 pigSteam): jets of steam and pink mist out of the hatches and the turret ring, or the engine deck, for a few seconds
        const sc = f.scale || 1, up = V(0, 1, 0), pts = [];
        const tw = (x, y, z) => TANK.turret.localToWorld(new Vector3(x, y, z)), hw = (x, y, z) => TANK.hull.localToWorld(new Vector3(x, y, z));
        if (f.bay) pts.push([hw(0.55, 1.42, -2.0), up], [hw(-0.55, 1.42, -2.0), up], [hw(0, 1.42, -2.75), up]);
        else if (f.bustle) for (const z of [-2.35, -2.6, -2.8]) pts.push([tw(0.25, 0.64, z), up], [tw(-0.25, 0.64, z), up]);
        else {
          pts.push([tw(0.48, 0.70, -0.83), up], [tw(-0.71, 0.82, -0.68), up], [hw(0, 1.42, 1.45), up]);
          for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3, r = V(Math.cos(a), 0, Math.sin(a)); pts.push([hw(Math.cos(a) * 1.08, TK.YR, TK.RZ + Math.sin(a) * 1.08), r.add(V(0, 0.35, 0)).normalize()]); }
        }
        A.add({ pos: p.clone(), T: T0, life: 0.1, size: [2.2 * sc, 0.4], c0: [1.8, 1.4, 1.3, 0.6], c1: [0.6, 0.3, 0.3, 0] });
        for (const [q, dq] of pts) {
          for (let t = 0; t < 2.6; t += 0.05) {
            const kk = Math.exp(-t * 1.1); if (rng.next() > 0.35 + 0.65 * kk) continue;
            S.add({ pos: q.clone(), vel: coneDir(dq, 0.22, rng, 0.9).multiplyScalar(rng.range(3, 8) * (0.35 + 0.65 * kk) * sc), T: T0 + t + rng.range(0, 0.04), life: rng.range(1.4, 2.6), size: [0.12 * sc, rng.range(0.6, 1.2) * sc], drag: 1.2, grav: -0.5, rot: rng.range(0, TAU), spin: rng.range(-0.6, 0.6),
              c0: t < 0.4 ? [0.70, 0.36, 0.34, 0.6] : [0.82, 0.78, 0.76, 0.5], c1: [0.88, 0.86, 0.85, 0.0], seed: rng.next() });
          }
        }
        break;
      }
      case 'duFlash': {                         // depleted uranium flashing as it erodes: a white flash, burning particles that keep glowing as they fall, black-brown oxide smoke
        const n = f.normal || V(0, 1, 0), sc = f.scale || 1;
        A.add({ pos: p.clone().addScaledVector(n, 0.05), T: T0, life: 0.18, size: [1.4 * sc, 0.2], c0: [3.6, 3.5, 3.2, 1], c1: [1.6, 1.2, 0.8, 0] });
        for (let i = 0; i < 70; i++) A.add({ pos: p, vel: coneDir(n, 1.0, rng, 0.8).multiplyScalar(rng.range(2, 8)), T: T0 + rng.range(0, 0.05), life: rng.range(0.9, 2.0), size: [rng.range(0.02, 0.045), 0.006], drag: 0.6, grav: 6, c0: [3.4, 3.0, 2.2, 1], c1: [1.6, 0.6, 0.15, 0.0], seed: rng.next() });
        smokePuff(p.clone().addScaledVector(n, 0.1), T0 + 0.05, 10, 0.6, 2.4, [0.12, 0.1, 0.07, 0.55], 0.6, 0.9);
        break;
      }
      case 'duBurn': {                          // inside: the cloud of burning uranium dust and splinters the rod drags in (seen in X-ray)
        const d = f.dir || V(0, 0, 1);
        for (let i = 0; i < 90; i++) A.add({ pos: p, vel: coneDir(d, 0.6, rng, 0.8).multiplyScalar(rng.range(2, 9)), T: T0 + rng.range(0, 0.06), life: rng.range(0.7, 1.8), size: [rng.range(0.025, 0.05), 0.008], drag: 1.2, grav: 3, c0: [3.4, 3.1, 2.4, 1], c1: [1.4, 0.5, 0.1, 0], seed: rng.next() });
        A.add({ pos: p, T: T0, life: 0.25, size: [1.1, 0.3], c0: [3.2, 3.0, 2.6, 0.9], c1: [1.2, 0.6, 0.2, 0] });
        break;
      }
      case 'glassShatter': {                    // a bottle breaking: glinting shards
        const n = f.normal || V(0, 1, 0);
        for (let i = 0; i < 40; i++) A.add({ pos: p, vel: coneDir(n, 1.2, rng, 0.8).multiplyScalar(rng.range(1, 4)), T: T0, life: rng.range(0.4, 0.9), size: [rng.range(0.01, 0.025), 0.004], drag: 0.8, grav: 9.8, c0: [1.6, 1.7, 1.5, 0.9], c1: [0.4, 0.5, 0.4, 0], seed: rng.next() });
        break;
      }
      case 'fireWhoosh': {                      // petrol flashing alight: a low, wide rolling fireball, then the flames settle into the puddle (rep.fires keeps them burning)
        const n = f.normal || V(0, 1, 0), sc = f.scale || 1;
        for (let i = 0; i < 26; i++) { const r = coneDir(n, 1.3, rng, 0.6); A.add({ pos: p.clone().add(rv(0.15)), vel: r.multiplyScalar(rng.range(0.8, 2.4)).add(V(0, rng.range(0.5, 1.6), 0)), T: T0 + rng.range(0, 0.12), life: rng.range(0.5, 1.1), size: [0.3 * sc, rng.range(0.7, 1.2) * sc], drag: 1.6, grav: -1.8, rot: rng.range(0, TAU), spin: rng.range(-1.5, 1.5), c0: [2.8, 1.4, 0.4, 0.85], c1: [0.6, 0.1, 0.02, 0], seed: rng.next() }); }
        smokePuff(p.clone().addScaledVector(n, 0.4), T0 + 0.3, 10, 0.8, 3.4, [0.08, 0.075, 0.07, 0.6], 0.9, 0.6);
        break;
      }
      case 'plateDebris': {                     // a plate a blast tore off: its pieces tumbling away, a puff of dust and paint
        const nn = f.n || 10, sc = f.size || 1, dir = f.dir || V(0, 1, 0);
        for (let i = 0; i < nn; i++) S.add({ pos: p.clone().add(rv(0.25 * sc)), vel: coneDir(dir, 0.7, rng, 0.9).multiplyScalar(rng.range(6, 22)).add(V(0, rng.range(2, 8), 0)), T: T0 + rng.range(0, 0.04), life: rng.range(1.4, 2.6), size: [rng.range(0.1, 0.3) * sc, rng.range(0.1, 0.3) * sc], drag: 0.08, grav: 9.8, rot: rng.range(0, TAU), spin: rng.range(-9, 9), c0: [0.09, 0.09, 0.085, 1], c1: [0.08, 0.08, 0.075, 0.85], seed: rng.next() });
        smokePuff(p, T0 + 0.02, 6, 0.6 * sc, 2.2, [0.2, 0.18, 0.16, 0.5], 0.8, 1.2);
        break;
      }
      case 'bigExplosion': {
        const sc = f.scale;
        fireball(p, T0, sc * 1.3, 38, 26);
        for (let i = 0; i < 60; i++) A.add({ pos: p, vel: rv(rng.range(5, 16) * (0.6 + 0.4 * sc)), T: T0, life: rng.range(1.0, 2.4), size: [0.05 * (1 + sc * 0.4), 0.0], drag: 0.25, grav: 9.0, c0: hot0, c1: hot1, seed: rng.next() });
        for (let i = 0; i < 14; i++) A.add({ pos: p.clone().add(V((rng.next() - .5) * 0.8, 0.3, (rng.next() - .5) * 0.8)), vel: V((rng.next() - .5) * 1.6, rng.range(5, 12), (rng.next() - .5) * 1.6), T: T0 + rng.range(0, 0.15), life: rng.range(0.7, 1.4), size: [0.5, 1.7], drag: 0.7, grav: -0.5, c0: [2.8, 1.4, 0.4, 0.9], c1: [0.6, 0.08, 0.02, 0], rot: rng.range(0, TAU), spin: rng.range(-1, 1), seed: rng.next() });
        break;
      }
    }
  }
  // smoke trail of a missile / rocket with a burning motor: puffs left behind the nozzle along the approach (and a stretch already hanging in the air behind
  // where the replay picks it up), plus the hot exhaust core
  if (rep.shell.trail === 'pig') {              // the pig at Mach 6: its skin scorches in the ~2000 K shock layer round its snout - a glowing cap, a trail of smoke and steam
    const tail = rep.shell.len * (rep.shell.sc || 1), A0 = bodyStateAt(rep, 0), dir = A0.dir.clone(), vS = rep.approach.vS;
    for (let i = 1; i <= 60; i++) { const s = i * 0.2, q = A0.pos.clone().addScaledVector(dir, -(tail + s)); S.add({ pos: q.add(rv(0.05)), vel: rv(0.1), T: -s / vS, life: rng.range(2.6, 4.0), size: [0.32, rng.range(0.7, 1.1)], drag: 0.6, grav: -0.08, rot: rng.range(0, TAU), spin: rng.range(-0.4, 0.4), c0: [0.55, 0.52, 0.5, 0.3], c1: [0.62, 0.6, 0.58, 0.0], seed: rng.next() }); }
    let last = null;                              // (puffs every ~12 cm of the path: the approach is fast far out and slow at the end)
    for (let T = 0; T < rep.T_imp; T += 0.004) {
      const b = bodyStateAt(rep, T), q = b.pos.clone().addScaledVector(b.dir, -tail); if (last && last.distanceTo(q) < 0.12) continue; last = q.clone();
      S.add({ pos: q.clone().add(rv(0.05)), vel: b.dir.clone().multiplyScalar(-0.3).add(rv(0.12)), T, life: rng.range(2.4, 3.8), size: [0.3, rng.range(0.6, 1.0)], drag: 0.6, grav: -0.08, rot: rng.range(0, TAU), spin: rng.range(-0.4, 0.4), c0: [0.5, 0.47, 0.45, 0.34], c1: [0.6, 0.58, 0.56, 0.0], seed: rng.next() });
      A.add({ pos: b.pos.clone().addScaledVector(b.dir, -0.08).add(rv(0.04)), vel: b.dir.clone().multiplyScalar(-0.8).add(rv(0.2)), T, life: 0.12, size: [0.5, 0.28], drag: 1.0, c0: [2.2, 1.25, 0.7, 0.45], c1: [0.8, 0.25, 0.08, 0.0], seed: rng.next() });
    }
  }
  if (rep.shell.trail === true && rep.out.firstHit) {
    const tail = rep.shell.len * (rep.shell.sc || 1) * 1.02, A0 = bodyStateAt(rep, 0), dir = A0.dir.clone(), vS = rep.approach.vS;
    for (let i = 1; i <= 28; i++) {                                             // older smoke further back
      const s = i * 0.45, p = A0.pos.clone().addScaledVector(dir, -(tail + s));
      S.add({ pos: p.add(rv(0.03)), vel: rv(0.08), T: -s / vS, life: rng.range(3.2, 4.6), size: [0.10, rng.range(0.55, 0.85)], drag: 0.6, grav: -0.05, rot: rng.range(0, TAU), spin: rng.range(-0.4, 0.4), c0: [0.62, 0.60, 0.57, 0.5], c1: [0.42, 0.41, 0.4, 0.0], seed: rng.next() });
    }
    for (let T = 0; T < rep.T_imp; T += 0.022) {
      const b = bodyStateAt(rep, T), p = b.pos.clone().addScaledVector(b.dir, -tail);
      S.add({ pos: p.clone().add(rv(0.015)), vel: b.dir.clone().multiplyScalar(-0.25).add(rv(0.06)), T, life: rng.range(3.0, 4.4), size: [0.06, rng.range(0.5, 0.8)], drag: 0.6, grav: -0.05, rot: rng.range(0, TAU), spin: rng.range(-0.4, 0.4), c0: [0.66, 0.64, 0.6, 0.55], c1: [0.44, 0.43, 0.42, 0.0], seed: rng.next() });
      A.add({ pos: p, vel: b.dir.clone().multiplyScalar(-1.2), T, life: 0.12, size: [0.16, 0.05], drag: 1.0, c0: [3.0, 1.6, 0.5, 0.9], c1: [1.0, 0.25, 0.05, 0.0], seed: rng.next() });
    }
  }
  // sustained fires + smoke columns
  for (const fr of rep.fires) {
    const T1 = rep.T_total + 1.5, step = 0.05;
    for (let t = fr.T0; t < T1; t += step) {
      const k = Math.min(1, (t - fr.T0) / 1.0);
      A.add({ pos: fr.pos.clone().add(V((rng.next() - .5) * 0.5 * fr.size, rng.next() * 0.25, (rng.next() - .5) * 0.5 * fr.size)), vel: V((rng.next() - .5) * 0.4, rng.range(1.4, 2.6), (rng.next() - .5) * 0.4), T: t, life: rng.range(0.55, 1.0), size: [0.3 * fr.size * k + 0.05, 0.75 * fr.size * k + 0.1], drag: 0.6, grav: -0.2, rot: rng.range(0, TAU), spin: rng.range(-1.5, 1.5), c0: [2.4, 1.15, 0.28, 0.8], c1: [0.55, 0.06, 0.01, 0], seed: rng.next() });
    }
    for (let t = fr.T0 + 0.2; t < T1; t += 0.13) {
      const k = Math.min(1, (t - fr.T0) / 1.5);
      S.add({ pos: fr.pos.clone().add(V((rng.next() - .5) * 0.5, 0.2, (rng.next() - .5) * 0.5)), vel: V(0.22 + (rng.next() - .5) * 0.3, rng.range(1.0, 1.8), (rng.next() - .5) * 0.3), T: t, life: rng.range(3.2, 5.0), size: [0.3 * fr.size, 2.0 * fr.size * (0.5 + 0.5 * k)], drag: 0.25, grav: -0.12, rot: rng.range(0, TAU), spin: rng.range(-0.4, 0.4), c0: [0.1, 0.095, 0.09, 0.42 * k + 0.1], c1: [0.05, 0.05, 0.05, 0.0], seed: rng.next() });
    }
  }
  A.commit(); S.commit();
}

/* --------------------------------- shell models --------------------------------- */
function makeShellModel(sh) {
  if (sh.model) return muModel(sh);                 // missiles, rockets, the bomb, the iron lump (70b_munitions.js)
  const g = new Group();
  const metal = new MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.32, metalness: 1.0, emissive: 0x2a1204, emissiveIntensity: 1.0, envMapIntensity: 1.4 });
  const dark = new MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.4, metalness: 1.0, emissive: 0x1a0a02, envMapIntensity: 1.2 });
  const cop = new MeshStandardMaterial({ color: 0xb06a38, roughness: 0.35, metalness: 1.0, emissive: 0x301204 });
  const red = new MeshStandardMaterial({ color: 0xc23a1f, roughness: 0.5, metalness: 0.4 });
  const yel = new MeshStandardMaterial({ color: 0xd9b11f, roughness: 0.5, metalness: 0.4 });
  const sc = 1.7;                                   // cinematic exaggeration
  const r = sh.cal / 2000 * sc, L = sh.len * sc;
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = false; g.add(m); return m; };
  const cylZ = (rt, rb, len, mat, z) => { const geo = new CylinderGeometry(rt, rb, len, 24); geo.rotateX(PI / 2); return add(geo, mat, 0, 0, z); };
  const coneZ = (rr, len, mat, z) => { const geo = new ConeGeometry(rr, len, 24); geo.rotateX(PI / 2); return add(geo, mat, 0, 0, z); };
  if (sh.type === 'ap' || sh.type === 'he') {
    const he = sh.type === 'he';
    cylZ(r, r, L * 0.55, he ? yel : metal, -L * 0.18);
    cylZ(r * 1.04, r * 1.04, L * 0.07, cop, -L * 0.38);
    coneZ(r, L * 0.3, he ? yel : metal, L * 0.27 + L * 0.1 - L * 0.1 + L * 0.0);
    if (!he) { coneZ(r * 0.55, L * 0.12, dark, L * 0.46); add(new SphereGeometry(r * 0.22, 12, 8), dark, 0, 0, L * 0.53); }
    cylZ(r * 0.92, r * 0.92, L * 0.04, dark, -L * 0.47);
    if (sh.fill > 0.5 && !he) cylZ(r * 1.01, r * 1.01, L * 0.04, red, -L * 0.02);
  } else if (sh.type === 'apds') {
    cylZ(r * 0.55, r * 0.55, L * 0.7, dark, -L * 0.1); coneZ(r * 0.55, L * 0.32, dark, L * 0.41); coneZ(r * 0.5, L * 0.28, metal, -L * 0.58).rotation.x = PI;      // boat-tail: apex pointing backwards (it used to stand sideways, detached from the core)
    cylZ(r * 0.62, r * 0.62, L * 0.06, cop, -L * 0.42);
  } else if (sh.type === 'hesh') {                // squash head: thin-walled body, a big rounded nose (the plastic filling flattens on the plate), copper driving band (rifled gun), base fuze
    const olive = new MeshStandardMaterial({ color: 0x5d6b45, roughness: 0.55, metalness: 0.35 });
    cylZ(r, r, L * 0.6, olive, -L * 0.12);
    const nose = new SphereGeometry(r, 22, 12, 0, TAU, 0, PI / 2); nose.scale(1, 1.25, 1); nose.rotateX(PI / 2); add(nose, olive, 0, 0, L * 0.18);
    cylZ(r * 1.01, r * 1.01, L * 0.04, red, L * 0.06); cylZ(r * 1.04, r * 1.04, L * 0.05, cop, -L * 0.32); cylZ(r * 0.9, r * 0.9, L * 0.05, dark, -L * 0.44);
  } else if (sh.type === 'apfsds') {
    const rod = sh.du ? new MeshStandardMaterial({ color: 0x24272a, roughness: 0.5, metalness: 0.85, emissive: 0x1a0c04, envMapIntensity: 1.1 }) : dark;      // depleted uranium: dull black-grey
    cylZ(r * 0.6, r * 0.6, L * 0.85, rod, 0); coneZ(r * 0.6, L * 0.12, sh.du ? rod : metal, L * 0.48);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; const fin = new BoxGeometry(r * 0.12, r * 2.8, L * 0.18); const m = add(fin, metal, Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, -L * 0.44); m.rotation.z = a - PI / 2; m.rotation.set(0, 0, a + PI / 2); }
    cylZ(r * 0.95, r * 0.95, L * 0.05, cop, -L * 0.5);
  } else if (sh.type === 'heat') {
    cylZ(r, r, L * 0.44, metal, -L * 0.18); coneZ(r, L * 0.26, metal, L * 0.17); cylZ(r * 0.08, r * 0.08, L * 0.34, dark, L * 0.47);
    cylZ(r * 1.03, r * 1.03, L * 0.05, cop, -L * 0.34); cylZ(r * 0.6, r * 0.6, L * 0.18, dark, -L * 0.5);
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + PI / 4; const fin = new BoxGeometry(r * 0.1, r * 1.6, L * 0.2); const m = add(fin, metal, Math.cos(a) * r * 1.1, Math.sin(a) * r * 1.1, -L * 0.56); m.rotation.set(0, 0, a + PI / 2); }
  }
  // nose tip = frontmost point of the solid parts (measured before the halo sprite is added); poseShell() puts exactly this point on the penetration track
  const bb = new Box3().setFromObject(g); g.userData.tip = bb.max.z; g.userData.len = bb.max.z - bb.min.z;
  // incandescent halo
  if (!REPLAY.glowTex) REPLAY.glowTex = makeSoftSprite();
  const halo = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: REPLAY.glowTex, color: new Color(2.4, 1.1, 0.35), transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
  halo.scale.setScalar(r * 9); halo.userData.billboard = true; g.add(halo); g.userData.halo = halo;
  return g;
}

/* --------------------------------- init -------------------------------------- */
function initReplay() {
  const R = REPLAY, scene = APP.scene;
  R.group = new Group(); R.group.name = 'replay'; scene.add(R.group); R.group.visible = false;
  R.add = new PBuf(16000, false); R.alpha = new PBuf(7000, true);
  R.group.add(R.add.mesh); R.group.add(R.alpha.mesh);
  // streak system
  const cap = 560, geo = new InstancedBufferGeometry(), pl = new PlaneGeometry(1, 1);
  geo.setIndex(pl.index); geo.setAttribute('position', pl.attributes.position);
  const mk = (k) => { const a = new InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(T.DynamicDrawUsage); return a; };
  R.streak = { cap, geo, aHead: mk(3), aTail: mk(3), aCol: mk(4), aW: mk(1) };
  geo.setAttribute('aHead', R.streak.aHead); geo.setAttribute('aTail', R.streak.aTail); geo.setAttribute('aCol', R.streak.aCol); geo.setAttribute('aW', R.streak.aW);
  geo.instanceCount = 0;
  R.streak.mesh = new Mesh(geo, new ShaderMaterial({ vertexShader: STREAK_VS, fragmentShader: STREAK_FS, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, side: DoubleSide }));
  R.streak.mesh.frustumCulled = false; R.streak.mesh.renderOrder = 6; R.group.add(R.streak.mesh);
  // shock rings (holographic: a hexagonal grid swept up by the expanding front, 71_scifi_fx.js)
  for (let i = 0; i < 12; i++) {
    const m = new Mesh(new CircleGeometry(1, 48), new ShaderMaterial({
      uniforms: { uP: { value: 0 }, uCol: { value: new Color(0.42, 0.86, 1.15) } }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: SF_SHOCK_FS
    }));
    m.visible = false; m.renderOrder = 5; m.frustumCulled = false; R.group.add(m); R.rings.push(m);
  }
  R.light = new T.PointLight(0xffb070, 0, 14, 1.6); scene.add(R.light);      // NOT in R.group: a light that appears changes the light count of every shader program -> the whole scene recompiles (the stutter of the first shot)
  // path line + channels
  R.pathLine = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
  R.pathLine.frustumCulled = false; R.pathLine.renderOrder = 7; R.group.add(R.pathLine);
  for (let i = 0; i < 6; i++) {
    const m = new Mesh(new CylinderGeometry(1, 1, 1, 14, 1, true), sfChannelMat());           // plasma rod with a running current, coloured by the residual penetration (71_scifi_fx.js)
    m.visible = false; m.renderOrder = 6; R.group.add(m); R.channels.push(m);
  }
  R.bodyGroup = new Group(); R.group.add(R.bodyGroup);
  sfInit();                                                                                    // trajectory ribbon, plate markers, spall cones (71_scifi_fx.js)
  // jet beam as a streak is handled in updateStreaks
  APP.onFrame.push(updateReplay);
  initAftermath();
}

/* --------------------------------- control ------------------------------------ */
function startReplay(rep, opts = {}) {
  const R = REPLAY; closeReplay(true);
  R.rep = rep; R.active = true; R.T = 0; R.playing = true; R.finished = false; R.speed = opts.speed || R.speed || 1;
  R.prevMode = APP.mode; R.prevXray = APP.xrayGoal;
  R.group.visible = true;
  R.camStart = GUN.on ? gunReplayStart(rep) : { pos: APP.camera.position.clone(), target: RIG.target.clone(), fov: APP.camera.fov };      // (from the gun sight, km away: start behind the round, 82_gunner.js)
  buildParticles(rep);
  // shell model
  if (R.shellModel) { R.bodyGroup.remove(R.shellModel); R.shellModel.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  R.shellModel = makeShellModel(rep.shell); R.bodyGroup.add(R.shellModel);
  R.aftermath = false; R.holdEnd = 0;
  brBegin(rep); brBake(rep); brAt(rep, 0);            // what this shot bends, tears or blows off (75_breakage.js); intact until its moment comes
  // the marks are laid out in the frames of the vehicle AS THIS SHOT FOUND IT: fireShot commits the shot first (vsCommit), so closeReplay above has already put a
  // turret this very shot blows off where it lands (and the hull where it is thrown) - the marks on the turret then hung in the air where it had been
  { VS.live = (rep.pre && rep.pre.pose) || VS_STAND; vsApplyRoot(APP.pose.hullYaw);
    if (rep.pre && rep.pre.turret) vsPlaceTurret(rep.pre.turret); else { TANK.turret.position.set(0, TK.YR + 0.003, TK.RZ); TANK.turret.rotation.set(0, APP.pose.turretYaw, 0); TANK.blown = false; }
    TANK.root.updateMatrixWorld(true); }
  afBuildMarks(rep);                                  // surface marks appear at their event time and stay after the replay (73_aftermath.js)
  buildPathLine(rep); sfBuild(rep);
  R.camTrack = buildCameraTrack(rep);
  R.modLast = {};
  RIG.override = R.auto ? { pos: APP.camera.position.clone(), target: RIG.target.clone(), fov: APP.camera.fov } : null;
  Bus.emit('replay:start', rep);
  applyReplay(0);
}
/** silent = true (new shot, repair): the intact vehicle comes back.  silent = false (the user closes the replay): the WRECK STAYS - final state of the shot, burning, marks on it (73_aftermath.js) */
function closeReplay(silent) {
  const R = REPLAY;
  if (!R.active && !silent) { if ($('#hud').classList.contains('rp')) Bus.emit('replay:close'); return; }      // (a replay screen left without a replay behind it still closes)
  const keep = !silent && R.active && !!R.rep;
  if (R.autoRestore) { R.auto = true; R.autoRestore = false; }                  // the aftermath view had suspended the cinematic camera: it is the default again
  if (R.active && RIG.override) RIG.blend = { pos: APP.camera.position.clone(), tgt: RIG.override.target.clone(), t: 0 };
  if (keep) { R.T = R.rep.T_total; applyReplay(R.T); afCommit(R.rep); }
  R.active = false; R.playing = false; R.aftermath = false; R.holdEnd = 0; R.group.visible = keep;
  RIG.override = null;
  R.add.mesh.material.uniforms.uT.value = -1; R.alpha.mesh.material.uniforms.uT.value = -1;
  R.pathLine.visible = false; R.channels.forEach(c => { c.visible = false; }); R.rings.forEach(r => { r.visible = false; }); R.streak.geo.instanceCount = 0; if (R.shellModel) R.shellModel.visible = false; sfClear();
  brAt(null, 1e9); brBake(null);                      // attachments: the state after the last shot (merged into a few meshes)
  vsCratersAt(null); VS.live = null; APP.pose.dirty = true;                       // the vehicle where the last committed shot left it
  if (!keep) { resetTankAfterReplay(); afStop(); R.light.intensity = 0; }
  if (!silent) { APP.xrayGoal = R.prevXray; RIG.gTarget.copy(RIG.target); Bus.emit('replay:close'); }
}
function resetTankAfterReplay() {
  if (VS.on && VS.turret) vsPlaceTurret();                          // cumulative damage: a turret an earlier shot blew off stays where it landed (62_cumulative.js)
  else { TANK.turret.position.set(0, TK.YR + 0.003, TK.RZ); TANK.turret.rotation.set(0, APP.pose.turretYaw, 0); TANK.blown = false; }
  resetModuleLooks(); vsApplyLooks();                                // ... and the interior shows the damage carried over
  vsCratersAt(null);
  APP.pose.dirty = true;
}
function seekReplay(T) { const R = REPLAY; if (!R.active) return; if (R.aftermath) afLeaveView(); R.T = clamp(T, 0, R.rep.T_total); R.finished = false; R.holdEnd = 0; applyReplay(R.T); }
function toggleReplay() { const R = REPLAY; if (!R.active) return; if (R.finished || R.T >= R.rep.T_total - 1e-3) { seekReplay(0); R.playing = true; return; } R.playing = !R.playing; }
function restartReplay() { const R = REPLAY; if (!R.active) return; seekReplay(0); R.playing = true; }
function stepReplay(frames) { const R = REPLAY; if (!R.active) return; R.playing = false; seekReplay(R.T + frames / 60 * Math.max(0.02, R.speed)); }

/* ------------------------------- shot path line -------------------------------- */
/* (the surface marks of a shot - holes, dents, gouges, scorch, torn-off reactive tiles - are built by 73_aftermath.js / 72_damage_marks.js) */
function buildPathLine(rep) {
  const R = REPLAY, pts = [], cols = [];
  const ks = rep.keys.filter(k => !k.fly || true);
  let prev = null;
  for (const k of ks) {
    if (prev) {
      const inPlate = rep.bp && false;
      pts.push(prev.pos.x, prev.pos.y, prev.pos.z, k.pos.x, k.pos.y, k.pos.z);
      const c = prev.exit === false ? [1, 0.2, 0.1] : [1.0, 0.7, 0.25];
      cols.push(...c, ...c);
    }
    prev = k;
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pts, 3)); g.setAttribute('color', new Float32BufferAttribute(cols, 3));
  R.pathLine.geometry.dispose(); R.pathLine.geometry = g; R.pathKeys = ks;
}

/* ------------------------------ camera director ------------------------------- */
function bodyStateAt(rep, T) {
  // returns {pos, dir, alive, key, next, u}; pos is the track of the shell's NOSE (the penetration front), see poseShell()
  if (T < rep.T_imp) {
    const r = rep.T_imp - T, A = rep.approach, c = (A.D0 - A.vS * 1.2) / 1.728;
    const s = A.vS * r + Math.max(0, c) * r * r * r;
    // the approach ends exactly where the nose first touches the target (a reactive-armour brick in front of the first plate counts)
    const to = rep.out.firstHit && rep.keys.length ? rep.keys[0].pos : A.to;
    return { pos: to.clone().addScaledVector(rep.d, -Math.min(s, A.D0 * 1.2)), dir: rep.d, alive: true, approach: true };
  }
  const ks = rep.keys;
  if (!ks.length) return { pos: rep.approach.to.clone(), dir: rep.d, alive: false };
  let i = 0; while (i < ks.length - 1 && ks[i + 1].T <= T) i++;
  const a = ks[i], b = ks[i + 1];
  if (!b) return { pos: a.pos.clone(), dir: a.dir, alive: a.alive !== false && !!a.fly, last: true, key: a };
  const u = clamp((T - a.T) / Math.max(1e-6, b.T - a.T), 0, 1);
  const pos = a.pos.clone().lerp(b.pos, u);
  let dir = b.pos.clone().sub(a.pos); if (dir.lengthSq() < 1e-8) dir = a.dir.clone(); else dir.normalize();
  const alive = a.alive !== false;
  return { pos, dir, alive, key: a, next: b, u };
}
function buildCameraTrack(rep) {
  const dt = 1 / 30, n = Math.ceil(rep.T_total / dt) + 2, samples = [];
  const center = new Vector3(0, 1.3, 0); TANK.root.localToWorld(center);
  const imp = rep.approach.to.clone(), D = rep.d.clone();
  // camera looks along the plate surface, perpendicular to the plane of incidence -> true cross-section view
  const N0 = rep.out.firstHit ? rep.out.firstHit.normal.clone() : new Vector3(0, 1, 0);
  let side = new Vector3().crossVectors(D, new Vector3(0, 1, 0)); if (side.length() < 0.35) side = new Vector3().crossVectors(D, N0); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
  if (imp.clone().addScaledVector(side, -3.2).distanceTo(center) > imp.clone().addScaledVector(side, 3.2).distanceTo(center)) side.negate();
  const start = REPLAY.camStart;
  const dive = !!(rep.shell.attack && rep.shell.attack !== 'direct');            // top attack / rocket / bomb / iron lump: the camera follows it down during the approach
  let impPos = imp.clone().addScaledVector(side, dive ? 6.4 : 5.4).add(new Vector3(0, dive ? 1.2 : 0.8, 0)).addScaledVector(D, -0.2);
  const firstCross = rep.bp.length > 2 ? rep.bp[2].T : rep.T_imp + 0.75;
  // interest events
  const heavy = rep.events.filter(e => e.pos && ['pen', 'burst', 'crewKO', 'modDead', 'fire', 'detonate', 'turretBlow', 'ricochet', 'noPen', 'jet', 'era', 'vent'].includes(e.kind));
  let focus = imp.clone(), dist = 4, az0 = Math.atan2(impPos.x - imp.x, impPos.z - imp.z), el = 0.22;
  let camPos = start.pos.clone(), camTgt = start.target.clone();
  const turretStart = TANK.turret.getWorldPosition(new Vector3());
  // A round that leaves the vehicle (through-and-through, ricochet) flies on for 12-25 m, often down into the ground.  The camera used to chase it there: once the
  // events had faded, the body was the only thing in the weighted focus.  Now it only counts while it is in or near the vehicle's box, and the last point
  // where it was inside (exit hole / ricochet point) holds the focus on the damage.
  // a 1000-kg bomb: the camera pulls far back to take in the fireball, the earth column and the vehicle; a thrown vehicle is followed where it goes
  const mega = rep.fx.find(f => f.kind === 'megaBlast'), th = rep.throw, cTmp = new Vector3();
  const centerAt = (T) => !th || T < th.T0 ? center : cTmp.set(0, 1.3, 0).applyMatrix4(vsRootMatrix(vsThrowPose(th, T - th.T0), APP.pose.hullYaw)).clone();
  // ... and swings round to look ACROSS the line burst -> vehicle, a little from the side the vehicle is thrown to: the vehicle tumbles in the foreground,
  // the column of earth stands behind it (seen along that line, one would hide the other)
  let azM = 0;
  if (mega) {
    const u = new Vector3(mega.pos.x - center.x, 0, mega.pos.z - center.z); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); u.normalize();
    const p = new Vector3(-u.z, 0, u.x); if (p.dot(new Vector3(Math.sin(az0), 0, Math.cos(az0))) < 0) p.negate();
    const c = p.multiplyScalar(0.85).addScaledVector(u, -0.5).normalize(); azM = Math.atan2(c.x, c.z);
    // the bomb comes down in the wide shot already: a camera a few metres from a heavy bomb would sit inside its fireball
    const r0 = 2 * mega.scale + 7; impPos = imp.clone().addScaledVector(c, r0).add(new Vector3(0, 0.3 * r0, 0)); dist = r0; el = 0.29; az0 = azM;
  }
  const toLocal = new Matrix4().copy(TANK.root.matrixWorld).invert(), _lp = new Vector3();
  const outside = (p) => { _lp.copy(p).applyMatrix4(toLocal); return Math.max(Math.abs(_lp.x) - 1.9, Math.abs(_lp.z) - 3.6, _lp.y - 2.7, -0.15 - _lp.y, 0); };   // metres outside the hull + turret box
  const lastIn = imp.clone();
  for (let i = 0; i < n; i++) {
    const T = i * dt;
    let wsum = 0, f = new Vector3();
    const add = (p, w) => { if (w > 1e-3) { f.addScaledVector(p, w); wsum += w; } };
    const body = bodyStateAt(rep, T);
    const bodyEnd = rep.keys.length ? rep.keys.filter(k => !k.fly).slice(-1)[0].T : rep.T_imp;
    const tb = T > bodyEnd + 0.6 ? 0 : 1;
    if (T < rep.T_imp) add(body.pos.clone().lerp(imp, smoothstep(0.2, 1.0, T / rep.T_imp)), 1.2);
    else {
      const ob = outside(body.pos); if (ob < 0.25) lastIn.copy(body.pos);
      add(body.pos.clone().addScaledVector(body.dir, 0.25), tb * (1 - smoothstep(0.2, 1.6, ob)));                 // fades out within ~1.5 m of leaving the vehicle
      add(lastIn, 0.35);
    }
    let ew = 0;
    for (const e of heavy) {
      const dtE = T - e.T; const w = (e.kind === 'detonate' || e.kind === 'turretBlow' ? 3.4 : e.kind === 'crewKO' || e.kind === 'modDead' ? 1.6 : e.kind === 'burst' || e.kind === 'vent' ? 2.6 : e.kind === 'pen' ? 1.0 : 1.2) * (dtE > -0.25 && dtE < 1.4 ? Math.exp(-Math.max(0, dtE) * 1.6) * smoothstep(-0.25, 0.0, dtE) : 0);
      add(e.pos, w); ew += w;
    }
    if (rep.turretBlow && T > rep.turretBlow.T) { const tp = turretPosAt(rep, T, turretStart); add(tp, 2.2); ew += 1.5; }
    const cNow = centerAt(T);
    let fl = wsum > 0 ? f.multiplyScalar(1 / wsum) : cNow.clone();
    if (T >= rep.T_imp + 0.9) fl = cNow.clone().lerp(fl, 0.62);
    if (rep.near && T >= rep.T_imp) fl = cNow.clone().lerp(rep.near.p, 0.45).lerp(fl, 0.25);       // near miss: the burst and the vehicle in one frame
    const wideM = mega ? smoothstep(Math.min(mega.T, rep.T_imp) - 0.25, Math.min(mega.T, rep.T_imp), T) : 0;     // (wide from the moment it touches: no push-in before the fuze fires)
    if (wideM > 0) fl.lerp(cNow.clone().lerp(new Vector3(mega.pos.x, mega.gy + 0.25 * mega.scale, mega.pos.z), 0.3), wideM * 0.8);
    // phases
    let dDes, elDes, azDes;
    const spread = wsum > 0 ? 1 : 0;
    const blowT = rep.turretBlow ? (rep.pig ? Math.max(rep.turretBlow.T, rep.T_imp + 1.5) : rep.turretBlow.T) : (rep.dets.length ? rep.dets[0].T : 1e9);     // (the pig knocks the turret off as it hits: no pull-back during its approach)
    const wide = smoothstep(blowT - 1.5, blowT - 0.15, T), wideP = rep.pig ? smoothstep(rep.T_imp - 0.05, rep.T_imp + 0.55, T) : 0;     // the pig: pull back as it splashes - a 4 m wide sheet, the vehicle thrown
    if (T < rep.T_imp) { dDes = lerp(6.4, 5.4, smoothstep(0, 1, T / rep.T_imp)); elDes = 0.17; azDes = az0; }
    else if (T < firstCross + 0.6) { dDes = 5.4 - 0.6 * smoothstep(rep.T_imp, firstCross, T); elDes = 0.17; azDes = az0; }
    else { dDes = 8.8 - 1.2 * Math.min(ew, 2); elDes = 0.34; azDes = az0 + 0.14 * (T - firstCross); }
    dDes = lerp(dDes, 12.5, wide); elDes = lerp(elDes, 0.42, wide);
    if (wideP > 0) { dDes = Math.max(dDes, lerp(dDes, 10.5, wideP)); elDes = lerp(elDes, 0.26, wideP); }
    if (rep.near && T >= rep.T_imp) { dDes = Math.max(dDes, 0.9 * rep.near.p.distanceTo(center) + 5.5); elDes = Math.max(elDes, 0.36); }
    if (wideM > 0) { dDes = lerp(dDes, 2.6 * mega.scale + 8, wideM); elDes = lerp(elDes, 0.2, wideM); let da = azM - azDes; da = Math.atan2(Math.sin(da), Math.cos(da)); azDes += da * wideM; }
    const kf = 1 - Math.exp(-6 * dt), kd = 1 - Math.exp(-(3.6 + 7 * wideM * (1 - smoothstep(0.4, 1.5, T - (mega ? mega.T : 0)))) * dt);     // (the camera is thrown back by a big blast: fast)
    focus.lerp(fl, T === 0 ? 1 : kf); dist += (dDes - dist) * (T === 0 ? 1 : kd); el += (elDes - el) * kd; az0 += 0;
    const azUse = azDes;
    const off = new Vector3(Math.sin(azUse) * Math.cos(el), Math.sin(el), Math.cos(azUse) * Math.cos(el)).multiplyScalar(dist);
    // before impact blend from the user's camera to the cinematic position
    let desPos = focus.clone().add(off), desTgt = focus.clone();
    // keep the camera on the outside side of the plate during the approach
    if (T < rep.T_imp) { const b = smoothstep(0.0, 0.92, clamp(T / (rep.T_imp - 0.1), 0, 1)); desPos = start.pos.clone().lerp(impPos, b); desTgt = start.target.clone().lerp(dive ? body.pos.clone().lerp(imp, smoothstep(0.4, 0.96, T / rep.T_imp)) : imp, b); }
    if (T === 0) { camPos.copy(desPos); camTgt.copy(desTgt); }
    else { const kp = 1 - Math.exp(-(T < rep.T_imp ? 12 : 5) * dt); camPos.lerp(desPos, kp); camTgt.lerp(desTgt, kp); }
    samples.push({ pos: camPos.clone(), tgt: camTgt.clone(), fov: lerp(36, 33, smoothstep(0, rep.T_imp, T)) + 6 * wide });
  }
  return { dt, samples };
}
const _tbQ1 = new Quaternion(), _tbQ2 = new Quaternion(), _tbQ3 = new Quaternion(), _tbE = new Euler(), _tbOne = new Vector3(1, 1, 1), _tbM = new Matrix4(), _tbP = new Vector3();      // scratch objects of the turret blow-off pose
const VS_STAND = { p: new Vector3(0, 0.12, 0), q: new Quaternion(), stand: true };  // the vehicle standing where it was built (a replay of a shot before any throw)
function turretPosAt(rep, T, base) {
  const b = rep.turretBlow; if (!b || T < b.T) return base.clone();
  const t = Math.min(T - b.T, b.tl); const p = base.clone();
  const y = b.vUp * t - 4.9 * t * t;
  if (b.Fm) { GARAGE.turntable.updateWorldMatrix(true, false); return new Vector3(b.vLat.x * t, Math.max(b.land, y), b.vLat.z * t).applyMatrix4(b.Fm).applyMatrix4(GARAGE.turntable.matrixWorld); }
  p.x += b.vLat.x * t; p.z += b.vLat.z * t; p.y += Math.max(b.land, y);
  return p;
}
function sampleCamera(track, T) {
  const f = clamp(T / track.dt, 0, track.samples.length - 1.001), i = Math.floor(f), u = f - i;
  const a = track.samples[i], b = track.samples[i + 1] || a;
  return { pos: a.pos.clone().lerp(b.pos, u), tgt: a.tgt.clone().lerp(b.tgt, u), fov: lerp(a.fov, b.fov, u) };
}

/* ------------------------------ shell pose ----------------------------------- */
const _spQa = new Quaternion(), _spQb = new Quaternion(), _spQc = new Quaternion(), _spC = new Vector3(), _spV = new Vector3(), _spZ = new Vector3(0, 0, 1), _spX = new Vector3(1, 0, 0);
/** Places the shell model so that its NOSE TIP is on the penetration track (bodyStateAt().pos) with the body trailing behind it: the tip is what touches the plate at the
    moment of impact and what drills through it.  `f` is the length scale of an eroding rod (the tip stays on the track, the tail catches up).
    After a ricochet the body tumbles about its own centre, which keeps the offset it had at the bounce (so the pose is continuous), and straightens out again
    just before it meets the next plate. */
function poseShell(mdl, b, T, f) {
  const tip = mdl.userData.tip * f, a = b.key;
  _spQa.setFromUnitVectors(_spZ, b.dir);
  _spC.copy(b.pos).addScaledVector(b.dir, -tip);                       // centre of the body, nose on the track
  if (a && a.spin && a.dirIn) {
    const t = T - a.T;
    const w = b.next && !b.next.fly ? 1 - smoothstep(b.next.T - 0.35, b.next.T, T) : 1;
    if (w > 0) {
      _spQb.setFromUnitVectors(_spZ, a.dirIn).slerp(_spQc.setFromUnitVectors(_spZ, b.dir), smoothstep(0, 0.2, t));   // incoming -> outgoing heading
      _spQb.multiply(_spQc.setFromAxisAngle(_spX, t * 4));                                                           // end-over-end tumble
      _spV.copy(b.pos).addScaledVector(a.dirIn, -tip);
      _spC.lerp(_spV, w); _spQa.slerp(_spQb, w);
    }
  }
  mdl.position.copy(_spC); mdl.quaternion.copy(_spQa);
  mdl.rotateZ(T * (mdl.userData.spin !== undefined ? mdl.userData.spin : 9));      // roll about its own axis (a missile rolls slowly, a bomb hardly)
  if (mdl.userData.tumble) mdl.rotateX(Math.sin(T * mdl.userData.tumble) * 0.35);  // the iron lump wobbles as it falls
  if (mdl.userData.flip) mdl.rotateX(T * mdl.userData.flip);                       // a thrown bottle turns end over end
}
/** a long rod erodes from the nose while it drills through plates: its length follows the residual penetration, interpolated between the key frames */
function rodScale(rep, b) {
  const pen = Math.max(rep.rg.pen, 1), fa = clamp(b.key.P / pen, 0.3, 1);
  const fb = b.next && b.next.P !== undefined ? clamp(b.next.P / pen, 0.3, 1) : fa;
  return fa + (fb - fa) * (b.u || 0);
}

/* -------------------------------- per-frame ----------------------------------- */
const _tmpV = new Vector3();
function applyReplay(T) {
  const R = REPLAY, rep = R.rep; if (!rep) return;
  const tau = rep.tauOfT(T);
  const A = R.add.mesh.material.uniforms; A.uT.value = T; R.alpha.mesh.material.uniforms.uT.value = T;
  /* x-ray ramps in as the shell approaches (not in the aftermath view: there X-ray is the user's choice again) */
  if (!R.aftermath) {
    if (rep.mega === undefined) rep.mega = rep.fx.some(f => f.kind === 'megaBlast');
    if (rep.mega || (GUN.on && !R.auto)) { if (APP.xrayGoal > 0) setXrayGoal(0); }        // a heavy bomb: what matters is outside (the vehicle thrown, the turret flying, the crater) - no X-ray; nor through the gun sight
    else {
      if (T > 0.25 && APP.xrayGoal < 1) setXrayGoal(1);
      if (T < 0.15 && R.prevXray < 0.5) setXrayGoal(0);
    }
  }
  /* body */
  const b = bodyStateAt(rep, T), mdl = R.shellModel;
  const vis = b.alive && !(T < 0.04) && !(rep.pig && rep.pig.hideT !== null && T > rep.pig.hideT);      // (the pig is a slurry and a plug once it is through the armour)
  mdl.visible = vis;
  const jetPhase = rep.shell.type === 'heat' && T >= rep.T_imp;
  if (vis) {
    const f = rep.shell.type === 'apfsds' && b.key && b.key.P !== undefined && T >= rep.T_imp ? rodScale(rep, b) : 1;
    mdl.scale.set(1, 1, f);
    poseShell(mdl, b, T, f);                          // nose tip on the penetration track, body trailing behind it
    if (mdl.userData.flames) muFrame(mdl, T, T < rep.T_imp + 0.02);       // motor flames burn until the hit (70b_munitions.js)
    else mdl.userData.halo && mdl.userData.halo.quaternion.copy(APP.camera.quaternion);
    if (jetPhase) mdl.visible = false;
  }
  /* fragments / jets */
  updateStreaks(T, tau, b, jetPhase);
  /* decals */
  afMarksAt(rep, T);
  /* path line (revealed progressively) */
  const pk = R.pathKeys || []; let nseg = 0; for (let i = 1; i < pk.length; i++) if (pk[i].T <= T + 0.0001 && !pk[i].fly) nseg = i; else if (pk[i - 1].T <= T) { nseg = i; break; }
  R.pathLine.geometry.setDrawRange(0, Math.max(0, nseg) * 2);
  R.pathLine.visible = false;                                    // (replaced by the energy-coded trajectory ribbon of 71_scifi_fx.js)
  sfAt(rep, T);
  /* hot channels in plates */
  const cross = rep.bp;
  for (let i = 0; i < R.channels.length; i++) {
    const ch = R.channels[i], i0 = 1 + i * 2, a = cross[i0], bb = cross[i0 + 1];
    const k = rep.keys; const kin = k.find(x => Math.abs(x.T - (a ? a.T : -9)) < 1e-6), kout = k.find(x => Math.abs(x.T - (bb ? bb.T : -9)) < 1e-6);
    if (!a || !bb || !kin || !kout || bb.T <= a.T || a.tau < 0) { ch.visible = false; continue; }
    const p0 = kin.pos, p1 = kout.pos, len = p0.distanceTo(p1);
    if (len < 1e-3 || T < a.T) { ch.visible = false; continue; }
    const frac = clamp((T - a.T) / (bb.T - a.T), 0, 1);
    ch.visible = true; ch.position.copy(p0).lerp(p1, frac * 0.5);
    ch.scale.set(rep.shell.cal / 2000 * 1.6 + 0.005, Math.max(0.001, len * frac), rep.shell.cal / 2000 * 1.6 + 0.005);
    ch.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    const cu = ch.material.uniforms, fr = clamp(lerp(kin.P !== undefined ? kin.P : SF.P0, kout.P !== undefined ? kout.P : SF.P0, frac) / SF.P0, 0, 1);
    cu.uOp.value = 0.85 * Math.max(0, 1 - Math.max(0, T - bb.T) / 1.8) * (0.25 + 0.75 * smoothstep(0.2, 0.7, APP.xray));
    const ec = sfEnergyRGB(fr); cu.uCol.value.setRGB(ec[0] * 2.2, ec[1] * 2.2, ec[2] * 2.2);       // the rod cools from white-cyan to red as the round loses its penetration
  }
  /* shock rings */
  let ri = 0;
  for (const f of rep.fx) if (f.kind === 'shock' && T >= f.T && T < f.T + 0.9 && ri < R.rings.length) {
    const m = R.rings[ri++], p = (T - f.T) / 0.9; m.visible = true; m.position.copy(f.pos);
    if (f.normal) { m.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), f.normal); m.position.addScaledVector(f.normal, 0.02); } else m.quaternion.copy(APP.camera.quaternion);
    m.scale.setScalar(f.scale * (f.normal ? 1.0 : 1.6)); m.material.uniforms.uP.value = p;
  }
  for (; ri < R.rings.length; ri++) R.rings[ri].visible = false;
  /* flash light */
  let li = 0;
  for (const f of rep.fx) if ((f.kind === 'flash' || f.kind === 'impactFlash' || f.kind === 'bigExplosion' || f.kind === 'fireball') && T >= f.T && T < f.T + 0.6) {
    const a = (T - f.T), w = (f.kind === 'bigExplosion' ? 3.4 : f.kind === 'flash' ? 1.5 : f.kind === 'fireball' ? 1.0 : 0.8) * f.scale;
    const v = w * Math.exp(-a * 6); if (v > li) { li = v; R.light.position.copy(f.pos); }
  }
  for (const f of rep.fx) if (f.kind === 'megaBlast' && T >= f.T && T < f.T + 1.6) { const s = T - f.T, v = 2.6 * f.scale * (0.7 * Math.exp(-s * 10) + 0.3 * Math.exp(-s * 2.5)); if (v > li) { li = v; R.light.position.copy(f.pos).add(new Vector3(0, 0.8 * f.scale, 0)); } }   // the flash, then the fireball's glow dying in the dust
  for (const f of rep.fx) if ((f.kind === 'duFlash' || f.kind === 'fireWhoosh') && T >= f.T && T < f.T + 0.8) { const v = (f.kind === 'duFlash' ? 1.6 : 1.1) * Math.exp(-(T - f.T) * (f.kind === 'duFlash' ? 9 : 3)); if (v > li) { li = v; R.light.position.copy(f.pos).addScaledVector(f.normal || new Vector3(0, 1, 0), 0.4); } }
  for (const f of rep.fx) if (f.kind === 'pigSplash' && T >= f.T && T < f.T + 0.5) { const v = 2.4 * f.scale * Math.exp(-(T - f.T) * 14); if (v > li) { li = v; R.light.position.copy(f.pos).addScaledVector(f.normal, 0.6); } }   // the shocked air flashes white for a few ms
  if (rep.fires.length) for (const fr of rep.fires) if (T > fr.T0) { const v = (0.55 + 0.3 * Math.sin(T * 23 + fr.pos.x * 7) + 0.15 * Math.sin(T * 41)) * Math.min(1, (T - fr.T0) * 2); if (v > li * 0.9 && li < 0.4) { li = Math.max(li, v * 0.7); R.light.position.copy(fr.pos); } }
  R.light.intensity = li * 70; R.light.color.setHex(0xffa860);
  /* module looks */
  for (const m of TANK.modules) {
    const tl = rep.timelines[m.id]; let s = tl[0]; for (let i = 1; i < tl.length; i++) { if (tl[i].T <= T) s = tl[i]; else break; }
    let heat = s.heat || 0;
    if (s.fire) heat = Math.max(heat, 0.55) + 0.18 * Math.sin(T * 19 + m.center.x * 5) + 0.1 * Math.sin(T * 47 + m.center.z * 3);
    else if (heat > 0) heat *= Math.exp(-0.5 * Math.max(0, T - s.T));
    const key = s.T + '|' + s.hp01 + '|' + s.dead + '|' + s.wounded + '|' + s.fire + '|' + s.char;
    if (s.fire || R.modLast[m.id] !== key + '|' + Math.round(heat * 10)) { setModuleLook(m, { hp01: s.hp01, dead: s.dead, wounded: s.wounded, heat, char: (s.char || 0) + (s.dead && m.type === 'crew' ? 0.25 : 0) }); R.modLast[m.id] = key + '|' + Math.round(heat * 10); }
  }
  /* reactive tiles and fittings break, debris flies */
  brAt(rep, T);
  /* the whole vehicle thrown by the blast (62_cumulative.js): the hull follows the key frames; before the throw it stands where this shot found it */
  const th = rep.throw, moved = !!(th && T >= th.T0);
  { const want = moved ? vsThrowPose(th, T - th.T0) : (rep.pre && rep.pre.pose) || VS_STAND; if (th || VS.live !== want) { VS.live = want; vsApplyRoot(APP.pose.hullYaw); TANK.root.updateMatrixWorld(true); } }
  /* turret blow-off */
  const tb = rep.turretBlow;
  if (tb && T >= tb.T && tb.Fm) {                         // launched from a hull the blast is throwing (vsLaunchFrame): its flight runs in the turntable frame
    const t = T - tb.T, tl = tb.tl, tt = Math.min(t, tl), yy = Math.max(tb.land, tb.vUp * tt - 4.9 * tt * tt);
    TANK.blown = true;
    _tbQ1.copy(tb.q0).multiply(_tbQ3.setFromEuler(_tbE.set(tb.spin.x * 0.8 * t, tb.spin.y * t, tb.spin.z * 0.8 * t, 'XYZ')));
    _tbQ2.setFromEuler(_tbE.set(0, tb.rest.yaw, tb.rest.roll, 'YXZ'));
    _tbQ1.slerp(_tbQ2, smoothstep(0.45 * tl, tl, t));
    vsTurretWorld(tb.Fm.clone().multiply(_tbM.compose(_tbP.set(tb.vLat.x * tt, yy, tb.vLat.z * tt), _tbQ1, _tbOne)));
  } else if (tb && T >= tb.T) {
    const t = T - tb.T, ty = TK.YR + 0.003, tl = tb.tl;
    const tt = Math.min(t, tl);
    const yy = Math.max(tb.land, tb.vUp * tt - 4.9 * tt * tt);
    TANK.blown = true;
    TANK.turret.position.set(tb.vLat.x * tt, ty + yy, TK.RZ + tb.vLat.z * tt);
    // random tumble in the air (spin rates are random per shot), blending into a random RESTING pose (upright / upside-down / on its side, random heading)
    // exactly at touch-down; the resting height was computed from the lowest point of the turret, so it lies on the floor instead of sinking into it
    _tbQ1.setFromEuler(_tbE.set(tb.spin.x * 0.8 * t, APP.pose.turretYaw + tb.spin.y * t, tb.spin.z * 0.8 * t, 'XYZ'));
    _tbQ2.setFromEuler(_tbE.set(0, tb.rest.yaw, tb.rest.roll, 'YXZ'));
    TANK.turret.quaternion.copy(_tbQ1).slerp(_tbQ2, smoothstep(0.45 * tl, tl, t));
    if (moved && rep.pre && rep.pre.hull) vsTurretToNow(new Matrix4().compose(TANK.turret.position, TANK.turret.quaternion, _tbOne), rep.pre.hull);   // its flight is in the frame of the hull before the throw
  } else if (rep.pre && rep.pre.turret) { if (!TANK.blown || T < 0.05 || moved) { vsPlaceTurret(rep.pre.turret); if (!moved) updateSolidsWorld(); } }     // blown off by an earlier shot: it lies there all along
  else if (TANK.blown) { TANK.turret.position.set(0, TK.YR + 0.003, TK.RZ); TANK.turret.rotation.set(0, APP.pose.turretYaw, 0); TANK.blown = false; updateSolidsWorld(); }
  vsCratersAt(rep, T);
  /* camera */
  if (R.auto && R.camTrack) {
    const c = sampleCamera(R.camTrack, T);
    RIG.override = RIG.override || { pos: new Vector3(), target: new Vector3(), fov: 36 };
    RIG.override.pos.copy(c.pos); RIG.override.target.copy(c.tgt); RIG.override.fov = c.fov;
    RIG.override.shake = null;
    // impact shake
    for (const f of rep.fx) if ((f.kind === 'bigExplosion') && T >= f.T && T < f.T + 0.9) { const a = Math.exp(-(T - f.T) * 4) * 0.12 * f.scale; RIG.override.shake = new Vector3((Math.random() - .5) * a, (Math.random() - .5) * a, (Math.random() - .5) * a); }
    for (const f of rep.fx) if (f.kind === 'megaBlast' && T >= f.T && T < f.T + 2.4) { const a = Math.exp(-(T - f.T) * 2.2) * 0.07 * f.scale; RIG.override.shake = (RIG.override.shake || new Vector3()).add(new Vector3((Math.random() - .5) * a, (Math.random() - .5) * a, (Math.random() - .5) * a)); }   // the ground rolls
    for (const f of rep.fx) if (f.kind === 'pigSplash' && !f.pen && T >= f.T && T < f.T + 1.2) { const a = Math.exp(-(T - f.T) * 3.5) * 0.11 * f.scale; RIG.override.shake = (RIG.override.shake || new Vector3()).add(new Vector3((Math.random() - .5) * a, (Math.random() - .5) * a, (Math.random() - .5) * a)); }   // 600 MJ arriving in a millisecond
  }
  /* post: chromatic flash on impacts */
  let flash = 0, ca = 0;
  for (const f of rep.fx) if ((f.kind === 'impactFlash' || f.kind === 'bigExplosion' || f.kind === 'flash' || f.kind === 'megaBlast') && T >= f.T && T < f.T + 0.5) { const a = Math.exp(-(T - f.T) * (f.kind === 'megaBlast' ? 9 : 14)); flash = Math.max(flash, a * (f.kind === 'megaBlast' ? 0.62 : f.kind === 'bigExplosion' ? 0.35 : 0.12)); ca = Math.max(ca, a * (f.kind === 'megaBlast' ? 0.008 : 0.004)); }
  for (const f of rep.fx) if (f.kind === 'pigSplash' && !f.pen && T >= f.T && T < f.T + 0.4) { const a = Math.exp(-(T - f.T) * 16); flash = Math.max(flash, a * 0.3 * f.scale); ca = Math.max(ca, a * 0.005); }
  APP.fin.uniforms.uFlash.value = flash; APP.fin.uniforms.uCA.value = ca + (R.slowmo ? 0.0007 : 0);
}

function updateStreaks(T, tau, body, jetPhase) {
  const R = REPLAY, rep = R.rep, S = R.streak; let n = 0;
  const KB = rep.KB;
  const setS = (head, tail, col, w) => { if (n >= S.cap) return; S.aHead.setXYZ(n, head.x, head.y, head.z); S.aTail.setXYZ(n, tail.x, tail.y, tail.z); S.aCol.setXYZW(n, col[0], col[1], col[2], col[3]); S.aW.setX(n, w); n++; };
  const colFor = { spall: [2.4, 1.2, 0.35, 1], frag: [2.6, 2.0, 1.1, 1], plug: [2.0, 0.55, 0.15, 1], chunk: [1.8, 1.0, 0.4, 1], jet: [3.2, 2.8, 2.0, 1], jetfrag: [3.0, 2.2, 1.2, 1] };
  const wFor = { spall: 0.011, frag: 0.016, plug: 0.05, chunk: 0.03, jet: 0.02, jetfrag: 0.008 };
  const T0imp = rep.T_imp;
  for (const f of rep.frags) {
    if (tau < f.tau0) continue;
    const s = Math.min(f.dist, f.v * (tau - f.tau0));
    const Ts = rep.TofTau(f.tau0), Te = rep.TofTau(f.tau1);
    const ended = s >= f.dist - 1e-6;
    let fade = 1;
    if (f.end === 'air') { fade = 1 - smoothstep(Ts + 1.2, Ts + 2.4, T); if (fade <= 0) continue; }
    else if (ended) { fade = 1 - smoothstep(Te + 0.2, Te + 1.1, T); if (fade <= 0) continue; }
    const head = f.p0.clone().addScaledVector(f.dir, s);
    // trail length in metres: displayed speed * 0.10 s (display-time domain), min 0.05
    const trail = clamp((f.v / KB) * 0.14, 0.06, f.kind === 'jet' ? 1.2 : 0.7) * (ended ? 0.6 : 1);
    const tail = head.clone().addScaledVector(f.dir, -Math.min(s, trail));
    const c = colFor[f.kind] || colFor.spall;
    setS(head, tail, [c[0], c[1], c[2], fade * (ended ? 0.55 : 1)], (wFor[f.kind] || 0.011) * f.size);
  }
  // jet beam (HEAT): from impact to the current tip
  if (jetPhase && body && !body.approach && (body.alive || body.last)) {
    const tip = body.pos, k0 = rep.keys[0], tail = k0.pos;
    const len = Math.min(tip.distanceTo(tail), 0.9);
    if (len > 0.005) setS(tip, tip.clone().addScaledVector(body.dir, -len), [4.0, 3.2, 1.8, 1], 0.014);
  }
  // rod / core glow streak while flying through the vehicle
  if (body && !body.approach && body.alive && (rep.shell.type === 'apfsds' || rep.shell.type === 'apds' || rep.shell.type === 'ap')) {
    // body.pos is the nose: the glow hugs the body behind it (never longer than the body itself)
    const mdl = R.shellModel, bl = mdl ? mdl.userData.len * mdl.scale.z : 0.6;
    setS(body.pos.clone().addScaledVector(body.dir, 0.02), body.pos.clone().addScaledVector(body.dir, -Math.min(0.5, bl * 0.8)), [2.2, 1.0, 0.3, 0.8], 0.016);
  }
  S.geo.instanceCount = n;
  for (const a of [S.aHead, S.aTail, S.aCol, S.aW]) a.needsUpdate = true;
}

function updateReplay(dt) {
  const R = REPLAY; if (!R.active) return;
  if (R.playing) {
    R.T += dt * R.speed;
    if (R.T >= R.rep.T_total) { R.T = R.rep.T_total; R.playing = false; R.finished = true; Bus.emit('replay:end', R.rep); }
    applyReplay(R.T);
  } else applyReplay(R.T);
  // the replay has ended: after a short beat the damage takes over (X-ray off, free camera), see 73_aftermath.js
  if (R.finished && !R.playing && !R.aftermath) { R.holdEnd += dt; if (R.holdEnd > 1.4) afEnterView(); }
  R.tickAcc += dt; if (R.tickAcc > 0.05) { R.tickAcc = 0; Bus.emit('replay:tick', R.T, R.rep); }
}

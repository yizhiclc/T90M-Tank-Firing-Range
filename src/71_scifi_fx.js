'use strict';
/* ============================================================================
   71_scifi_fx.js : the analysis overlay of the replay - holographic and energy-coded        prefix sf / SF
   * trajectory ribbon : a screen-space ribbon along the whole path of the round (approach, every plate, the way out), revealed with the nose.  Its colour is the
                         residual penetration (white-cyan = full, amber = about half, red = spent), energy pulses run along it, a comet glows at the nose and the path
                         that is still ahead is a faint dashed line
   * plate markers     : a holographic ring on every face the round enters or leaves (entry cyan, exit amber, stopped red, ricochet violet), born with the hit
   * spall cones       : a faint wire cone of the behind-armour debris where the round leaves real hull / turret armour (not out of fittings, wheels or skirts)
   * penetration channels and shock rings get holographic shaders (70_replay.js keeps placing them)
   * impact wave       : when the round strikes, a ring of light spreads from the point of impact over the whole X-ray hologram (20_materials.js XRAY_SNIPPET, U.xrScan / U.xrC)
   Everything lives in REPLAY.group, is created once at start-up (so the shader warm-up of 90_main.js compiles it) and is only shown in X-ray: the physical fire,
   sparks and smoke of 70_replay.js stay warm and real, the analysis is cold light.
   ============================================================================ */
const SF = { ribbon: null, rings: null, cones: null, s: [], f: [], segN: 0, keyBase: 0, P0: 1, nRings: 0, nCones: 0 };

/** residual penetration fraction -> colour (same ramp in GLSL and for the HUD) */
const SF_ENERGY_GLSL = /* glsl */`
vec3 sfEnergy(float f) {
  f = clamp(f, 0.0, 1.0);
  vec3 c0 = vec3(1.0, 0.16, 0.08), c1 = vec3(1.0, 0.58, 0.10), c2 = vec3(0.18, 0.80, 1.0), c3 = vec3(0.50, 0.96, 1.0);
  return f < 0.35 ? mix(c0, c1, f / 0.35) : f < 0.78 ? mix(c1, c2, (f - 0.35) / 0.43) : mix(c2, c3, (f - 0.78) / 0.22);
}`;
function sfEnergyRGB(f) {
  f = clamp(f, 0, 1);
  const c = [[1.0, 0.16, 0.08], [1.0, 0.58, 0.10], [0.18, 0.80, 1.0], [0.50, 0.96, 1.0]], m = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  return f < 0.35 ? m(c[0], c[1], f / 0.35) : f < 0.78 ? m(c[1], c[2], (f - 0.35) / 0.43) : m(c[2], c[3], (f - 0.78) / 0.22);
}
function sfEnergyCss(f) { return 'rgb(' + sfEnergyRGB(f).map(x => Math.round(x * 255)).join(',') + ')'; }

/* ---------------------------------- shaders ---------------------------------- */
const SF_RIBBON_VS = /* glsl */`
attribute vec3 aA; attribute vec3 aB; attribute vec2 aT; attribute vec2 aS; attribute vec2 aF;
uniform vec2 uRes; uniform float uPx;
varying float vS; varying float vF; varying float vX;
void main() {
  vec4 ca = projectionMatrix * modelViewMatrix * vec4(aA, 1.0), cb = projectionMatrix * modelViewMatrix * vec4(aB, 1.0);
  if (ca.w < 0.03 || cb.w < 0.03) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vS = 0.0; vF = 0.0; vX = 0.0; return; }     // a piece that reaches behind the camera
  vec2 sa = ca.xy / ca.w * uRes * 0.5, sb = cb.xy / cb.w * uRes * 0.5, dr = sb - sa;
  float L = length(dr); dr = L > 1e-3 ? dr / L : vec2(1.0, 0.0);
  vec2 nr = vec2(-dr.y, dr.x);
  bool e = aT.x > 0.5; vec4 c = e ? cb : ca;
  c.xy += (nr * aT.y * uPx + dr * (e ? 0.5 : -0.5) * uPx) / (uRes * 0.5) * c.w;                                         // width in screen pixels, ends overlap at the joints
  gl_Position = c;
  vS = e ? aS.y : aS.x; vF = e ? aF.y : aF.x; vX = aT.y;
}`;
const SF_RIBBON_FS = /* glsl */`
uniform float uHead, uTime, uAlpha;
varying float vS; varying float vF; varying float vX;
${SF_ENERGY_GLSL}
void main() {
  float d = abs(vX), core = exp(-d * d * 22.0), halo = exp(-d * d * 3.2), ah = vS - uHead, a;
  float head = 0.0;
  if (ah > 0.0) {                                                                         // still ahead of the round: a dashed prediction
    float dash = step(0.5, fract(vS * 4.0 - uTime * 0.9));
    a = (core * 0.85 + halo * 0.18) * dash * 0.55 * exp(-ah * 0.12);
  } else {
    float pulse = pow(fract((vS - uTime * 2.4) * 1.25), 7.0), tail = exp(ah * 0.06); head = exp(ah * 4.0);
    a = (core * (0.6 + 0.9 * pulse + 1.6 * head) + halo * (0.16 + 0.5 * head)) * (0.45 + 0.55 * tail);
  }
  gl_FragColor = vec4(sfEnergy(vF) * (0.75 + 1.25 * core) + vec3(0.9, 0.95, 1.0) * head * core * 1.4, clamp(a, 0.0, 1.0) * uAlpha);
}`;
const SF_RING_VS = /* glsl */`
attribute vec3 aC; attribute vec3 aN; attribute vec2 aT; attribute vec4 aCol; attribute float aSz;
uniform float uT;
varying vec2 vUv; varying vec4 vCol; varying float vAge;
void main() {
  float age = uT - aT.x; vAge = age; vCol = aCol; vUv = position.xy * 2.0;
  if (age < 0.0 || uT > aT.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 n = normalize(aN), t = normalize(abs(n.y) < 0.95 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0))), b = cross(n, t);
  float k = min(1.0, age / 0.18), sc = aSz * (0.45 + 0.55 * k) * (1.0 + 0.22 * sin(k * 3.14159));
  vec3 p = aC + n * 0.005 + (t * position.x + b * position.y) * sc;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const SF_RING_FS = /* glsl */`
uniform float uAlpha;
varying vec2 vUv; varying vec4 vCol; varying float vAge;
void main() {
  float r = length(vUv); if (r > 1.0) discard;
  float a0 = atan(vUv.y, vUv.x), age = vAge, spin = age * (vCol.a > 0.5 ? -1.3 : 1.0);
  float arcs = smoothstep(0.04, 0.0, abs(r - 0.9)) * step(0.42, fract((a0 + spin) / 6.2832 * 3.0));                      // three turning arcs
  float inner = smoothstep(0.022, 0.0, abs(r - 0.57));
  float ticks = step(0.63, r) * step(r, 0.73) * step(0.78, fract(a0 / 6.2832 * 24.0 - spin * 0.4));
  float cross_ = (smoothstep(0.018, 0.0, abs(vUv.x)) + smoothstep(0.018, 0.0, abs(vUv.y))) * step(0.2, r) * step(r, 0.45);
  float flash = exp(-age * 5.0), wave = smoothstep(0.07, 0.0, abs(r - min(1.0, age * 3.2))) * (1.0 - smoothstep(0.18, 0.4, age));
  float a = (arcs * 0.95 + inner * 0.7 + ticks * 0.55 + cross_ * 0.6) * (0.55 + 0.6 * flash) + wave * 1.3;
  a *= mix(1.0, 0.42, smoothstep(1.2, 2.6, age));
  gl_FragColor = vec4(vCol.rgb * (1.3 + 2.2 * flash), clamp(a, 0.0, 1.0) * uAlpha);
}`;
const SF_CONE_VS = /* glsl */`
attribute vec3 aApex; attribute vec3 aDir; attribute vec4 aP;          // aP = (birth time, length, tan of the half angle, -)
uniform float uT;
varying float vV; varying float vAge; varying float vFr; varying float vAng;
void main() {
  float age = uT - aP.x; vAge = age; vV = position.y; vAng = atan(position.z, position.x);
  if (age < 0.0 || age > 1.6) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vFr = 0.0; return; }
  float L = aP.y * (1.0 - pow(1.0 - min(1.0, age / 0.45), 3.0)), R = L * aP.z;
  vec3 d = normalize(aDir), t = normalize(abs(d.y) < 0.95 ? cross(d, vec3(0.0, 1.0, 0.0)) : cross(d, vec3(1.0, 0.0, 0.0))), b = cross(d, t);
  vec3 p = aApex + d * (position.y * L) + (t * position.x + b * position.z) * R;
  float rl = length(position.xz); vec3 rh = rl > 1e-4 ? (t * position.x + b * position.z) / rl : t;
  vec3 nl = normalize(rh - d * aP.z);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vFr = 1.0 - abs(dot(nl, normalize(cameraPosition - wp.xyz)));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const SF_CONE_FS = /* glsl */`
uniform float uAlpha; uniform vec3 uCol;
varying float vV; varying float vAge; varying float vFr; varying float vAng;
void main() {
  // a wire cone, not a solid volume: 12 lines along the spray, thin rings running outwards, a faint rim
  float lines = smoothstep(0.93, 1.0, cos(vAng * 12.0)), rings = pow(0.5 + 0.5 * sin(vV * 30.0 - vAge * 16.0), 14.0), edge = pow(vFr, 3.0);
  float fade = smoothstep(0.0, 0.06, vAge) * (1.0 - smoothstep(0.6, 1.4, vAge));
  gl_FragColor = vec4(uCol * (1.0 + 1.2 * rings), (lines * 0.38 + rings * 0.3 + edge * 0.14) * (1.0 - vV * 0.8) * fade * uAlpha);
}`;
/** shock rings (70_replay.js): a hexagonal holo grid swept up by an expanding front */
const SF_SHOCK_FS = /* glsl */`
varying vec2 vP; uniform float uP; uniform vec3 uCol;
void main() {
  float d = length(vP), r = 0.15 + 0.85 * (1.0 - pow(1.0 - uP, 2.5));
  float front = smoothstep(r - 0.04 - 0.16 * (1.0 - uP), r, d) * smoothstep(r + 0.012, r - 0.012, d);
  vec2 g = vP * 7.0, rr = vec2(1.0, 1.732), hh = rr * 0.5, a = mod(g, rr) - hh, b = mod(g - hh, rr) - hh, gv = dot(a, a) < dot(b, b) ? a : b;
  vec2 q = abs(gv); float edge = 0.5 - max(dot(q, vec2(0.5, 0.866)), q.x);
  float hex = smoothstep(0.06, 0.0, edge) * step(d, r) * smoothstep(r - 0.55, r, d);
  float al = (front * 0.85 + hex * 0.38) * pow(1.0 - uP, 1.3);
  gl_FragColor = vec4(uCol * 1.5, al * 0.85);
}`;
/** penetration channel inside a plate (70_replay.js places one per crossing): a glowing plasma rod with a current running along it */
function sfChannelMat() {
  return new ShaderMaterial({
    uniforms: { uCol: { value: new Color(2.4, 1.1, 0.3) }, uOp: { value: 0 }, uTime: U.time }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false,
    vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uCol; uniform float uOp, uTime; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float c = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float flow = 0.5 + 0.5 * sin(vY * 34.0 - uTime * 18.0); gl_FragColor = vec4(uCol * (0.8 + 1.4 * c + 0.6 * flow), (0.2 + 0.8 * c) * (0.75 + 0.25 * flow) * uOp); }'
  });
}

/** the aiming reticle on the armour under the cursor (80_ui.js updateGizmo): turning arcs, ticks, a centre cross and a slow pulse, in the colour of the verdict */
function sfAimReticle() {
  const m = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
    uniforms: { uCol: { value: new Color(0.35, 0.84, 0.42) }, uTime: U.time }, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, side: DoubleSide, fog: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`uniform vec3 uCol; uniform float uTime; varying vec2 vUv;
      void main(){ float r = length(vUv); if (r > 1.0) discard; float a0 = atan(vUv.y, vUv.x), t = uTime;
        float arcs = smoothstep(0.045, 0.0, abs(r - 0.9)) * step(0.35, fract((a0 + t * 1.3) / 6.2832 * 4.0));
        float arcs2 = smoothstep(0.03, 0.0, abs(r - 0.74)) * step(0.6, fract((a0 - t * 0.8) / 6.2832 * 2.0));
        float ticks = step(0.5, r) * step(r, 0.6) * step(0.75, fract(a0 / 6.2832 * 16.0));
        float cr = (smoothstep(0.02, 0.0, abs(vUv.x)) + smoothstep(0.02, 0.0, abs(vUv.y))) * step(0.12, r) * step(r, 0.42);
        float pulse = smoothstep(0.05, 0.0, abs(r - fract(t * 0.7))) * (1.0 - fract(t * 0.7));
        gl_FragColor = vec4(uCol * 1.6, clamp(arcs * 0.95 + arcs2 * 0.6 + ticks * 0.55 + cr * 0.7 + pulse * 0.6, 0.0, 1.0)); }`
  }));
  m.renderOrder = 21; m.frustumCulled = false; m.name = 'sfAim';
  return m;
}

/* ------------------------------------ init ------------------------------------ */
function sfInit() {
  const R = REPLAY;
  // ribbon (rebuilt per shot)
  SF.ribbon = new Mesh(new BufferGeometry(), new ShaderMaterial({
    uniforms: { uRes: { value: new Vector2(1280, 720) }, uPx: { value: 8 }, uHead: { value: 0 }, uTime: U.time, uAlpha: { value: 0 } },
    vertexShader: SF_RIBBON_VS, fragmentShader: SF_RIBBON_FS, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false
  }));
  SF.ribbon.frustumCulled = false; SF.ribbon.renderOrder = 8; SF.ribbon.visible = false; SF.ribbon.name = 'sfRibbon'; R.group.add(SF.ribbon);
  sfRibbonGeo([{ p: new Vector3(), f: 1 }, { p: new Vector3(0, 0.001, 0), f: 1 }]);           // (something to compile at start-up)
  // plate markers
  { const cap = 32, g = new InstancedBufferGeometry(), pl = new PlaneGeometry(1, 1);
    g.setIndex(pl.index); g.setAttribute('position', pl.attributes.position);
    const mk = (k) => { const a = new InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(T.DynamicDrawUsage); return a; };
    SF.ringA = { cap, aC: mk(3), aN: mk(3), aT: mk(2), aCol: mk(4), aSz: mk(1) };
    for (const k of ['aC', 'aN', 'aT', 'aCol', 'aSz']) g.setAttribute(k, SF.ringA[k]);
    g.instanceCount = 0;
    SF.rings = new Mesh(g, new ShaderMaterial({ uniforms: { uT: { value: 0 }, uAlpha: { value: 0 } }, vertexShader: SF_RING_VS, fragmentShader: SF_RING_FS, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false }));
    SF.rings.frustumCulled = false; SF.rings.renderOrder = 9; SF.rings.visible = false; SF.rings.name = 'sfRings'; R.group.add(SF.rings); }
  // spall cones
  { const cap = 8, base = new CylinderGeometry(1, 0, 1, 28, 8, true); base.translate(0, 0.5, 0);
    const g = new InstancedBufferGeometry(); g.setIndex(base.index); g.setAttribute('position', base.attributes.position);
    const mk = (k) => { const a = new InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(T.DynamicDrawUsage); return a; };
    SF.coneA = { cap, aApex: mk(3), aDir: mk(3), aP: mk(4) };
    for (const k of ['aApex', 'aDir', 'aP']) g.setAttribute(k, SF.coneA[k]);
    g.instanceCount = 0;
    SF.cones = new Mesh(g, new ShaderMaterial({ uniforms: { uT: { value: 0 }, uAlpha: { value: 0 }, uCol: { value: new Color(1.0, 0.52, 0.16) } }, vertexShader: SF_CONE_VS, fragmentShader: SF_CONE_FS, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false }));
    SF.cones.frustumCulled = false; SF.cones.renderOrder = 7; SF.cones.visible = false; SF.cones.name = 'sfCones'; R.group.add(SF.cones); }
  APP.onFrame.push(sfFrame);
}
/** ribbon geometry for the points [{ p, f }]: one quad per piece, 4 vertices with both ends, cumulative length and residual fraction */
function sfRibbonGeo(pts) {
  const n = pts.length - 1, A = [], B = [], Tt = [], S = [], F = [], idx = []; let s = 0; SF.s = [0];
  for (let i = 0; i < n; i++) {
    const a = pts[i].p, b = pts[i + 1].p, s1 = s + a.distanceTo(b);
    for (const [e, side] of [[0, -1], [0, 1], [1, 1], [1, -1]]) { A.push(a.x, a.y, a.z); B.push(b.x, b.y, b.z); Tt.push(e, side); S.push(s, s1); F.push(pts[i].f, pts[i + 1].f); }
    const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    s = s1; SF.s.push(s);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(A, 3));                    // (three.js wants a position attribute; the shader uses aA / aB)
  g.setAttribute('aA', new Float32BufferAttribute(A, 3)); g.setAttribute('aB', new Float32BufferAttribute(B, 3)); g.setAttribute('aT', new Float32BufferAttribute(Tt, 2));
  g.setAttribute('aS', new Float32BufferAttribute(S, 2)); g.setAttribute('aF', new Float32BufferAttribute(F, 2)); g.setIndex(idx);
  if (SF.ribbon.geometry) SF.ribbon.geometry.dispose(); SF.ribbon.geometry = g;
}

/* --------------------------------- per shot ---------------------------------- */
const SF_KIND_COL = { entry: [0.35, 0.9, 1.25], exit: [1.25, 0.62, 0.18], stop: [1.3, 0.22, 0.14], rico: [0.72, 0.5, 1.3] };
function sfBuild(rep) {
  const ks = rep.keys, A = rep.approach, P0 = SF.P0 = Math.max(1, rep.rg.pen);
  // the path: the approach in pieces (so a piece that passes behind the camera drops out alone), then every key frame of the body
  const to = rep.out.firstHit && ks.length ? ks[0].pos : A.to, from = to.clone().addScaledVector(rep.d, -A.D0 * 1.2), pts = [];
  const NA = 8; for (let i = 0; i < NA; i++) pts.push({ p: from.clone().lerp(to, i / NA), f: 1 });
  SF.keyBase = NA;
  for (const k of ks) pts.push({ p: k.pos.clone(), f: clamp((k.P !== undefined ? k.P : P0) / P0, 0, 1) });
  if (pts.length < 2) pts.push({ p: to.clone().addScaledVector(rep.d, 0.01), f: 1 });
  sfRibbonGeo(pts); SF.pts = pts;
  // plate markers: entry (and exit) of every armour record
  const RA = SF.ringA; let n = 0;
  const put = (c, nrm, T0, T1, col, kind, sz) => { if (n >= RA.cap) return; RA.aC.setXYZ(n, c.x, c.y, c.z); RA.aN.setXYZ(n, nrm.x, nrm.y, nrm.z); RA.aT.setXY(n, T0, T1); RA.aCol.setXYZW(n, col[0], col[1], col[2], kind); RA.aSz.setX(n, sz); n++; };
  const sz = clamp(rep.shell.cal / 1000 * 2 + 0.12, 0.14, 0.26), blowT = rep.turretBlow ? rep.turretBlow.T : 1e9;
  for (const d of rep.dmg || []) {
    if (!d.S || d.S.era) continue;
    const T1 = d.S.part !== 'hull' ? blowT : 1e9;                                   // markers on the turret / gun go when the turret is blown off
    if (d.kind === 'pen') { put(d.pIn, d.nIn, d.T, T1, SF_KIND_COL.entry, 0, sz); put(d.pOut, d.nOut, d.T + 0.06, T1, SF_KIND_COL.exit, 1, sz * 0.85); }
    else if (d.kind === 'stop') put(d.pIn, d.nIn, d.T, T1, SF_KIND_COL.stop, 0, sz * 1.15);
    else if (d.kind === 'rico') put(d.pIn, d.nIn, d.T, T1, SF_KIND_COL.rico, 1, sz * 1.1);
  }
  SF.nRings = n; SF.rings.geometry.instanceCount = n; for (const k of ['aC', 'aN', 'aT', 'aCol', 'aSz']) RA[k].needsUpdate = true;
  // spall cones: only behind real armour of the hull / turret (the debris that flies into the vehicle) - not out of a fender box, a wheel, a skirt or a sight into the air
  const CA = SF.coneA; let m = 0; const half = (rep.shell.type === 'heat' ? 18 : rep.shell.spallCone || 20) * DEG;
  for (const f of rep.fx) {
    if (f.kind !== 'exitFlash' || m >= CA.cap) continue;
    const d = (rep.dmg || []).find(q => q.kind === 'pen' && q.pOut && q.pOut.distanceTo(f.pos) < 0.03), S = d && d.S;
    if (!S || S.kind !== 'armor' || S.type === 'thin' || S.noVisual || S.era || S.group === 'internal') continue;
    const dir = (f.dir || rep.d).clone().normalize();
    CA.aApex.setXYZ(m, f.pos.x, f.pos.y, f.pos.z); CA.aDir.setXYZ(m, dir.x, dir.y, dir.z); CA.aP.setXYZW(m, f.T, clamp(0.45 + rep.shell.cal / 300, 0.55, 0.95), Math.tan(Math.min(half, 40 * DEG)), 0); m++;
  }
  SF.nCones = m; SF.cones.geometry.instanceCount = m; for (const k of ['aApex', 'aDir', 'aP']) CA[k].needsUpdate = true;
}
/** distance of the nose along the ribbon at replay time T */
function sfHeadAt(rep, T) {
  const b = bodyStateAt(rep, T), s = SF.s, kb = SF.keyBase;
  if (b.approach || T < rep.T_imp) return Math.max(0, s[kb] - b.pos.distanceTo(SF.pts[kb].p));
  const i = rep.keys.indexOf(b.key); if (i < 0) return s[s.length - 1];
  const j = kb + i; if (b.last || j + 1 >= s.length) return s[Math.min(j, s.length - 1)];
  return s[j] + (b.u || 0) * (s[j + 1] - s[j]);
}
/** the overlay at replay time T (called by applyReplay) */
function sfAt(rep, T) {
  const xa = smoothstep(0.3, 0.85, APP.xray), on = xa > 0.01;
  SF.ribbon.visible = on && T > 0.05; SF.rings.visible = on && SF.nRings > 0; SF.cones.visible = on && SF.nCones > 0;
  if (!on) return;
  const u = SF.ribbon.material.uniforms; u.uHead.value = sfHeadAt(rep, T); u.uAlpha.value = xa; u.uRes.value.set(APP.width, APP.height); u.uPx.value = 3 + APP.height / 300;
  SF.rings.material.uniforms.uT.value = T; SF.rings.material.uniforms.uAlpha.value = xa;
  SF.cones.material.uniforms.uT.value = T; SF.cones.material.uniforms.uAlpha.value = xa * 0.9;
}
function sfClear() { if (!SF.ribbon) return; SF.ribbon.visible = false; SF.rings.visible = false; SF.cones.visible = false; }
/** every frame: the impact wave - when the round strikes, a ring of light spreads from the point of impact over the whole X-ray hologram (a function of replay time, so it
 *  replays and scrubs with the rest).  U.xrScan = (radius, strength), U.xrC = the impact point in view space. */
const _sfC = new Vector3();
function sfFrame() {
  const R = REPLAY, rep = R.rep, sc = U.xrScan.value;
  const age = R.active && rep && !R.aftermath && rep.out && rep.out.firstHit && rep.keys.length ? R.T - rep.T_imp : -1;
  if (age < 0 || age > 1.9) { sc.y = 0; return; }
  sc.set(0.05 + age * 3.4, 1 - smoothstep(1.1, 1.9, age));
  APP.camera.updateMatrixWorld(); _sfC.copy(rep.keys[0].pos).applyMatrix4(APP.camera.matrixWorldInverse); U.xrC.value.copy(_sfC);
}

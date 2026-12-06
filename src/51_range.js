'use strict';
/* ============================================================================
   51_range.js : outdoor firing range - the second venue (left panel "场地")   [prefix rg / RANGE]
   ----------------------------------------------------------------------------
   Daylight on a dirt-and-grass range, downrange = +Z (the way the vehicle faces):
     - terrain 420 m square, flat around the firing point and in the lanes, rolling hills at the edges, a 10 m backstop berm at z 182-198, low lane
       berms at x +-22 / +-66; baked dirt and grass textures blended by vertex masks (worn dirt around the pad, in the centre lane and on the road)
     - sky dome that follows the camera (gradient, sun disc, clouds, a far ridge line) and a PMREM environment of the same size as the hangar's
     - the concrete firing pad under the vehicle: radius 6.85 m, 0.12 m high = the hangar turntable's footprint, so debris lands as in the hangar
       (75c_debris.js: 0.12 within 6.8 m, 0 beside it); the turntable group itself stays (debris, contact shadow), only its visuals are hidden
     - silhouette targets with earth mounds, distance boards, striped lane posts, track ruts, sandbag walls, a range tower with the red flag,
       containers, ammunition crates, a windsock, bushes, trees, rocks
   setVenue('range' | 'hangar') re-aims the hangar's OWN lights (the key spot becomes the sun: 300 m away, no falloff, a cone over the whole field,
   its shadow camera focused on the vehicle), swaps the environment map, the fog colour / density (same FogExp2) and the exposure.  The light
   count, the fog type and the environment size are part of every shader program, so switching recompiles nothing that the warm-up compiled.
   ============================================================================ */
const RANGE = { group: null, env: null, sky: null, soft: null, built: false, snap: null, base: null };
const RG_SUN = new Vector3(0.52, 0.66, 0.54).normalize();      // from the front-left, ~41 deg up: the default camera (front-left) sees the lit side, shadows fall back-right
const RG_TARGETS = [[-5, 55], [6, 96], [-3, 138], [4, 168]];   // centre-lane silhouettes (x, z)
const RG_PANELS = [[-46, 72], [44, 84], [-40, 128], [47, 140]]; // side-lane square panels

/* ------------------------------ noise (CPU) ------------------------------ */
function rgHash(ix, iz) { let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function rgNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = rgHash(ix, iz), b = rgHash(ix + 1, iz), c = rgHash(ix, iz + 1), d = rgHash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function rgFbm(x, z, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * rgNoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s; }

/** terrain height (m) at world (x, z): 0 around the firing point (the debris floor), gentle swells, lane berms, the backstop, hills far out */
function rgHeight(x, z) {
  const r = Math.hypot(x, z);
  let h = (rgFbm(x * 0.035 + 7, z * 0.035 + 3) - 0.47) * 2.4;
  const flat = Math.max(1 - smoothstep(16, 34, r), (1 - smoothstep(60, 74, Math.abs(x))) * smoothstep(-44, -28, z) * (1 - smoothstep(176, 186, z)) * 0.85);
  h *= 1 - flat;
  if (z > 26 && z < 180) for (const bx of [-66, -22, 22, 66]) { const d = (x - bx) / 3.4; if (Math.abs(d) < 1) h += 1.6 * (1 - d * d) * smoothstep(26, 40, z) * (1 - smoothstep(168, 180, z)); }
  { const t = 1 - Math.abs(z - 190) / 9.5; if (t > 0) h += 10 * smoothstep(0, 1, Math.min(1, t * 1.6)) * (1 - smoothstep(74, 96, Math.abs(x))); }
  const out = smoothstep(95, 170, Math.max(Math.abs(x) * 1.15, Math.abs(z - 60) * 1.05));
  h += out * (rgFbm(x * 0.011 + 11, z * 0.011 - 5) * 30 - 5);
  return r < 9 ? 0 : h;
}
/** vertex masks: r = grass cover, g = damp / dark soil, b = gravel (road) */
function rgMask(x, z) {
  const n = rgFbm(x * 0.09 + 1.3, z * 0.09 + 4.1), n2 = rgFbm(x * 0.32 - 3, z * 0.32 + 8, 3);
  let grass = 1;
  const r = Math.hypot(x, z);
  grass = Math.min(grass, smoothstep(13, 24, r + (n - 0.5) * 9));                                                        // worn ground around the firing point
  if (z > -6 && z < 182) grass = Math.min(grass, smoothstep(6, 13, Math.abs(x) + (n - 0.5) * 7));                     // the centre lane, driven bare
  for (const [tx, tz] of RG_TARGETS.concat(RG_PANELS)) grass = Math.min(grass, smoothstep(3, 8, Math.hypot(x - tx, (z - tz) * 0.7) + (n2 - 0.5) * 3));
  const road = 1 - smoothstep(2.6, 4.2, Math.abs(z + 14 + Math.sin(x * 0.02) * 1.5) + (n2 - 0.5) * 1.2);
  grass = Math.min(grass, 1 - road);
  if (z > 178) grass = Math.min(grass, 0.25 + 0.5 * n);                                                                // the backstop: scarred earth
  grass = Math.min(1, grass * (0.75 + 0.5 * n));
  return [grass, clamp((n2 - 0.45) * 1.4, 0, 0.35) * (1 - grass * 0.6), road];
}

/* ------------------------------ textures ------------------------------ */
function rgTextures() {
  const D = {};
  D.dirt = bake(1024, `void main(){ vec2 uv=vUv; float n=fbm(uv*6.,6.,6,.55), n2=fbm(uv*28.,28.,4,.55), n3=fbm(uv*90.,90.,3,.5);
    vec2 w=worley2(uv*22.,22.); float peb=smoothstep(.22,.05,w.x);
    vec3 soil=mix(vec3(.27,.21,.15),vec3(.40,.33,.24),n)*(.85+.3*n2);
    soil=mix(soil,vec3(.50,.47,.42)*(.8+.4*n3),peb*.55); soil*=.9+.2*n3;
    gl_FragColor=vec4(soil,1.); }`, {}, { srgb: true });
  D.dirtN = bake(1024, normalFrag(`float H(vec2 uv){ vec2 w=worley2(uv*22.,22.); float peb=smoothstep(.22,.05,w.x); return fbm(uv*30.,30.,4,.55)*.5+peb*.6+fbm(uv*100.,100.,2,.5)*.25; }`, 3.0));
  D.grass = bake(1024, `void main(){ vec2 uv=vUv; float n=fbm(uv*5.,5.,5,.55), n2=fbm(uv*40.,40.,4,.55);
    float bl=fbm(vec2(uv.x*170.,uv.y*64.),vec2(170.,64.),3,.6);
    vec3 g=mix(vec3(.13,.18,.06),vec3(.27,.30,.10),n)*(.7+.55*bl);
    g=mix(g,vec3(.42,.38,.21),smoothstep(.6,.85,n2)*.55);
    float soil=smoothstep(.63,.82,fbm(uv*9.+3.,9.,4,.55)); g=mix(g,vec3(.28,.23,.16),soil*.55);
    gl_FragColor=vec4(g,n); }`, {}, { srgb: true });
  // weathered outdoor concrete (the firing pad, rocks): one repeat = 4 m, saw-cut joints on the tile edges, aggregate, hairline cracks, track scuffs
  D.conc = bake(1024, `void main(){ vec2 uv=vUv; float n=fbm(uv*5.,5.,5,.55), n2=fbm(uv*40.,40.,4,.55), n3=fbm(uv*160.,160.,3,.5);
    float spk=h21(floor(uv*700.)), spk2=h21(floor(uv*350.)+7.);
    vec3 c=vec3(.52,.51,.48)*(.86+.22*n)*(.94+.1*n2)*(.96+.06*n3);
    c=mix(c,vec3(.71,.69,.65),smoothstep(.86,1.,spk)*.5); c*=1.-smoothstep(.1,.0,spk2)*.22;
    float e=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)); c*=1.-smoothstep(.0035,.0,e)*.62; c*=1.-smoothstep(.02,.0,e)*.08;
    vec2 wv=worley2(uv*3.,3.); c*=1.-smoothstep(.016,.0,wv.y-wv.x)*smoothstep(.55,.75,fbm(uv*4.+2.,4.,3,.5))*.45;
    float sc=smoothstep(.64,.88,fbm(vec2(uv.x*2.,uv.y*14.),vec2(2.,14.),4,.55)); c=mix(c,c*vec3(.62,.60,.57),sc*.32);
    float st=smoothstep(.58,.85,fbm(uv*2.+vec2(5.,1.),2.,5,.55)); c=mix(c,c*vec3(.84,.79,.70),st*.65);
    gl_FragColor=vec4(c,1.); }`, {}, { srgb: true });
  D.concN = bake(1024, normalFrag(`float H(vec2 uv){ float e=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)); vec2 wv=worley2(uv*3.,3.);
    float cr=smoothstep(.02,.0,wv.y-wv.x)*smoothstep(.55,.75,fbm(uv*4.+2.,4.,3,.5));
    return fbm(uv*60.,60.,4,.55)*.35+fbm(uv*240.,240.,2,.5)*.22-smoothstep(.005,.0,e)*.9-cr*.5; }`, 3.0));
  // painted steel weathering (containers, the tower cabin): near-white so the material colour shows, rust streaks running down, scratches
  D.paint = bake(512, `void main(){ vec2 uv=vUv; float n=fbm(uv*4.,4.,5,.55), n2=fbm(uv*24.,24.,4,.5);
    vec3 c=vec3(.93)*(.88+.16*n)*(.95+.08*n2);
    float sk=smoothstep(.6,.88,fbm(vec2(uv.x*18.,uv.y*1.5),vec2(18.,1.5),4,.5)); c=mix(c,vec3(.55,.36,.24),sk*.4);
    float ru=smoothstep(.72,.86,fbm(uv*7.+vec2(3.,9.),7.,5,.55)); c=mix(c,vec3(.46,.26,.15),ru*.55);
    c=mix(c,vec3(.62,.57,.52),smoothstep(.975,1.,h21(floor(uv*vec2(260.,40.))))*.35);
    gl_FragColor=vec4(c,1.); }`, {}, { srgb: true });
  return D;
}
function rgLabel(text, w = 256, h = 160) {
  const c = makeCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#e8e6df'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1a1a1a'; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = '#151515'; g.font = 'bold ' + Math.round(h * 0.56) + 'px "Arial Narrow",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4);
  const t = new CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
function rgStripes(cols, n, w = 32, h = 256, vertical = true) {
  const c = makeCanvas(w, h), g = c.getContext('2d');
  for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; if (vertical) g.fillRect(0, i * h / n, w, h / n + 1); else g.fillRect(i * w / n, 0, w / n + 1, h); }
  const t = new CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
/** track print of the T-90M (chevron pads) for the ruts in the lanes: alpha fades out at both ends */
function rgRutTexture() {
  const c = makeCanvas(64, 512), g = c.getContext('2d'); g.clearRect(0, 0, 64, 512);
  for (let y = 0; y < 512; y += 16) { g.fillStyle = 'rgba(20,14,8,0.55)'; g.fillRect(4, y, 56, 9); g.fillStyle = 'rgba(30,22,14,0.35)'; g.fillRect(26, y + 9, 12, 7); }
  const t = new CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t;
}

/* ------------------------------ sky ------------------------------ */
const RG_SKY_GLSL = /* glsl */`
  uniform vec3 uSun; uniform float uDim;
  float rh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float rn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rh(i), rh(i + vec2(1., 0.)), f.x), mix(rh(i + vec2(0., 1.)), rh(i + vec2(1., 1.)), f.x), f.y); }
  float rf(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * rn(p); p *= 2.03; a *= .5; } return s; }
  vec3 rgSky(vec3 d, bool clouds){
    float y = d.y;
    vec3 zen = vec3(.10, .25, .62), hor = vec3(.55, .66, .80), gnd = vec3(.30, .28, .24);
    vec3 c = mix(hor, zen, pow(clamp(y, 0., 1.), .5));
    if (y < 0.) c = mix(hor, gnd, clamp(-y * 5., 0., 1.));
    float sd = max(dot(d, uSun), 0.);
    c += vec3(1., .86, .62) * (pow(sd, 6.) * .22 + pow(sd, 60.) * .55) + vec3(7., 6.3, 5.2) * smoothstep(.99945, .9997, sd);
    if (clouds && y > .015) {
      vec2 p = d.xz / (y + .1) * 1.4;
      float cl = smoothstep(.62, .84, rf(p * .85 + vec2(3., 1.)) + .12 * rf(p * 3.1));                     // fair-weather cumulus, ~1/5 of the sky
      vec3 cc = mix(vec3(.92, .94, .98), vec3(1.15, 1.08, .98), pow(sd, 2.5)) * (.78 + .22 * rf(p * 6.));
      c = mix(c, cc, cl * smoothstep(.015, .16, y) * .92);
    }
    float az = atan(d.x, d.z), ridge = .010 + .032 * rf(vec2(az * 3., 1.7)) + .016 * rf(vec2(az * 11., 4.2));
    if (y < ridge && y > -.03) c = mix(c, mix(vec3(.40, .46, .50), hor, .30), smoothstep(ridge, ridge - .004, y));
    return c;
  }`;

function rgSkyMaterial(clouds) {
  return new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: RG_SUN.clone() }, uDim: { value: 1 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: RG_SKY_GLSL + `varying vec3 vDir; void main(){ gl_FragColor = vec4(rgSky(normalize(vDir), ${clouds ? 'true' : 'false'}) * uDim, 1.); }`
  });
}

/* ------------------------------ build ------------------------------ */
function buildRange(scene, renderer) {
  const G = RANGE.group = new Group(); G.name = 'range'; G.visible = false; scene.add(G);
  const rng = new RNG(1907), TX = rgTextures();
  const reg = (k, m) => (MAT[k] = m);
  reg('rgDirt', new MeshStandardMaterial({ map: nTex(TX.dirt, 1), normalMap: nTex(TX.dirtN, 1), roughness: 1, metalness: 0, envMapIntensity: 0.5 }));
  reg('rgWood', new MeshStandardMaterial({ color: 0x9a8a72, map: nTex(Tex.woodMap, 1), normalMap: nTex(Tex.woodN, 1), roughness: 0.85, metalness: 0, envMapIntensity: 0.5 }));
  reg('rgOlive', new MeshStandardMaterial({ color: 0x59603c, map: nTex(Tex.woodMap, 1), roughness: 0.9, metalness: 0, envMapIntensity: 0.5 }));
  reg('rgWhite', new MeshStandardMaterial({ color: 0xd9d6cc, map: nTex(TX.paint, 1), roughness: 0.7, metalness: 0, envMapIntensity: 0.6 }));
  reg('rgPad', new MeshStandardMaterial({ map: nTex(TX.conc, 1), normalMap: nTex(TX.concN, 1), roughness: 0.93, metalness: 0, envMapIntensity: 0.5 }));
  reg('rgGlass', new MeshStandardMaterial({ color: 0x1b2a33, roughness: 0.12, metalness: 0.3, envMapIntensity: 1.3 }));
  reg('rgRed', new MeshStandardMaterial({ color: 0xa3261c, roughness: 0.7, metalness: 0.1, envMapIntensity: 0.5 }));
  reg('rgCanvas', new MeshStandardMaterial({ color: 0xc2b28a, map: nTex(Tex.canvasMap, 1), normalMap: nTex(Tex.weaveN, 3), roughness: 0.95, metalness: 0, envMapIntensity: 0.4 }));
  const corr = (c) => new MeshStandardMaterial({ color: c, map: nTex(TX.paint, 1), normalMap: nTex(Tex.corrN, 1), roughness: 0.55, metalness: 0.1, envMapIntensity: 0.7 });   // painted corrugated steel
  reg('rgContR', corr(0x9a4128)); reg('rgContG', corr(0x4d5c3a)); reg('rgRoof', corr(0x50555a));

  /* ---- terrain ---- */
  {
    const S = 420, N = 210, geo = new PlaneGeometry(S, S, N, N); geo.rotateX(-PI / 2); geo.translate(0, 0, 50);
    const P = geo.attributes.position, uv = geo.attributes.uv, col = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i); P.setY(i, rgHeight(x, z)); uv.setXY(i, x / 4, z / 4);
      const m = rgMask(x, z); col[i * 3] = m[0]; col[i * 3 + 1] = m[1]; col[i * 3 + 2] = m[2];
    }
    geo.setAttribute('color', new BufferAttribute(col, 3)); geo.computeVertexNormals();
    const m = new MeshStandardMaterial({ map: nTex(TX.dirt, 1), normalMap: nTex(TX.dirtN, 1), normalScale: new Vector2(1.1, 1.1), roughness: 1, metalness: 0, vertexColors: true, envMapIntensity: 0.5 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.rgGrass = { value: nTex(TX.grass, 1) };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D rgGrass;')
        .replace('#include <color_fragment>', '')                                                   // the vertex colour is a set of masks, not a tint
        .replace('#include <map_fragment>', `
          vec4 rgD = texture2D(map, vMapUv), rgG = texture2D(rgGrass, vMapUv * 0.83), rgM = texture2D(rgGrass, vMapUv * 0.067);
          float rgK = smoothstep(0.36, 0.64, clamp(vColor.r + (rgM.a - 0.5) * 0.9, 0.0, 1.0));
          vec3 rgC = mix(rgD.rgb, rgG.rgb, rgK);
          rgC = mix(rgC, rgD.rgb * vec3(1.12, 1.10, 1.06) + 0.03, vColor.b * 0.6);                  // gravel road: lighter, dustier
          diffuseColor.rgb *= rgC * (1.0 - 0.5 * vColor.g);`);
    };
    m.customProgramCacheKey = () => 'rgTerrain1';
    vsPatchGround(m);                                                                             // open where a bomb dug a crater (62_cumulative.js)
    const t = new Mesh(geo, m); t.receiveShadow = true; t.name = 'terrain'; G.add(t);
  }

  /* ---- the firing pad (= the turntable footprint) ---- */
  {
    const R = 6.85, top = new Mesh(new CircleGeometry(R, 72), MAT.rgPad); top.rotation.x = -PI / 2; top.position.y = 0.12;
    { const u = top.geometry.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) - 0.5) * 2 * R / 4 + 0.5, (u.getY(i) - 0.5) * 2 * R / 4 + 0.5); }   // 4 m joint grid, centred
    top.receiveShadow = true; top.userData.rgKeep = true; G.add(top);                              // (rgKeep: stays in the open field of the firing mode)
    const side = new Mesh(new CylinderGeometry(R, R + 0.12, 0.12, 72, 1, true), MAT.rgPad); side.position.y = 0.06; side.receiveShadow = true; side.userData.rgKeep = true; G.add(side);
    const paint = new MeshStandardMaterial({ color: 0xd8d2bf, roughness: 0.8, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); vsPatchGround(paint);   // painted marks open in a crater too
    const ring = new Mesh(new RingGeometry(R - 0.42, R - 0.3, 96), paint); ring.rotation.x = -PI / 2; ring.position.y = 0.121; ring.userData.rgKeep = true; G.add(ring);
    const yel = new MeshStandardMaterial({ color: 0xc89a22, roughness: 0.8, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); vsPatchGround(yel);
    for (const s of [-1, 1]) { const ch = new Mesh(new PlaneGeometry(0.18, 1.3), yel); ch.rotation.set(-PI / 2, 0, s * 0.55); ch.position.set(s * 0.42, 0.121, R - 1.05); ch.userData.rgKeep = true; G.add(ch); }   // chevron: downrange
  }

  /* ---- statics merged per material ---- */
  const b = new Batch();
  // lane posts (red / white), every 25 m on the lane edges
  reg('rgPost', new MeshStandardMaterial({ map: rgStripes(['#b8261a', '#e9e6dc'], 8), roughness: 0.7, metalness: 0 }));
  for (const x of [-22, 22]) for (let z = 15; z <= 175; z += 20) b.add('rgPost', new CylinderGeometry(0.06, 0.07, 1.7, 10), M4(x, rgHeight(x, z) + 0.85, z));
  // distance boards facing the firing line
  for (const [d, x] of [[50, 19.5], [100, -19.5], [150, 19.5]]) {
    reg('rgBoard' + d, new MeshStandardMaterial({ map: rgLabel(String(d)), roughness: 0.8, metalness: 0 }));
    const y0 = rgHeight(x, d);
    b.add('rgWood', new BoxGeometry(0.1, 2.0, 0.1), M4(x - 0.45, y0 + 1.0, d)); b.add('rgWood', new BoxGeometry(0.1, 2.0, 0.1), M4(x + 0.45, y0 + 1.0, d));
    b.add('rgBoard' + d, new PlaneGeometry(1.3, 0.8), M4(x, y0 + 1.75, d - 0.06, 0, PI, 0));
  }
  // silhouette targets (side view of a tank, plywood, olive) behind earth mounds; square panels in the side lanes
  {
    const shp = new THREE.Shape(), pts = [[0, 0.2], [0.15, 0], [3.75, 0], [4.05, 0.35], [4.25, 0.62], [3.9, 0.82], [2.9, 0.84], [2.75, 1.25], [2.3, 1.38], [1.4, 1.36], [1.1, 1.12], [0.2, 0.92], [0, 0.78]];
    pts.forEach(([x, y], i) => (i ? shp.lineTo(x, y) : shp.moveTo(x, y))); shp.closePath();
    const sil = new THREE.ExtrudeGeometry(shp, { depth: 0.04, bevelEnabled: false }); sil.translate(-2.4, 0, 0); sil.scale(0.95, 0.95, 1);
    for (const [x, z] of RG_TARGETS) {
      const y0 = rgHeight(x, z), base = y0 + 0.55;
      b.add('rgOlive', sil.clone(), M4(x, base, z));
      b.add('rgOlive', new BoxGeometry(2.3, 0.08, 0.05), M4(x + 1.45, base + 1.0, z + 0.02));                  // the gun, out of the turret front
      for (const dx of [-1.2, 1.2]) b.add('rgWood', new BoxGeometry(0.1, 1.6, 0.1), M4(x + dx, y0 + 0.5, z + 0.1));
      b.add('rgDirt', new CylinderGeometry(1.0, 1.0, 6.4, 14, 1, false, 0, PI), M4(x, y0 - 0.25, z - 2.6, 0, 0, PI / 2));   // mound in front (the target lifter behind it)
    }
    for (const [x, z] of RG_PANELS) {
      const y0 = rgHeight(x, z);
      b.add('rgOlive', new BoxGeometry(2.3, 2.3, 0.04), M4(x, y0 + 1.75, z));
      b.add('rgWhite', new BoxGeometry(0.5, 0.5, 0.045), M4(x, y0 + 1.75, z - 0.005));
      for (const dx of [-1.0, 1.0]) b.add('rgWood', new BoxGeometry(0.1, 1.2, 0.1), M4(x + dx, y0 + 0.3, z + 0.1));
      b.add('rgDirt', new CylinderGeometry(0.8, 0.8, 4.6, 12, 1, false, 0, PI), M4(x, y0 - 0.2, z - 2.2, 0, 0, PI / 2));
    }
  }
  // range tower (behind the firing line, left): steel legs, platform with railing, cabin with windows, roof, stairs, flag pole
  {
    const ox = -16, oz = -21, ty = rgHeight(ox, oz) - 0.03, L = (x, y, z, ry = 0) => M4(ox + x, ty + y, oz + z, 0, ry, 0);
    for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) b.add('hangarSteel', new BoxGeometry(0.16, 3.3, 0.16), L(x, 1.65, z));
    for (const z of [-1.5, 1.5]) b.add('hangarSteel', new BoxGeometry(3.16, 0.1, 0.1), L(0, 1.2, z));
    b.add('rgWood', new BoxGeometry(3.6, 0.14, 3.6), L(0, 3.35, 0));
    b.add('rgWhite', new BoxGeometry(3.0, 2.3, 2.6), L(0, 4.6, -0.3));
    b.add('rgGlass', new BoxGeometry(2.7, 0.8, 0.04), L(0, 4.95, 1.0)); b.add('rgGlass', new BoxGeometry(0.04, 0.8, 2.0), L(-1.52, 4.95, -0.3)); b.add('rgGlass', new BoxGeometry(0.04, 0.8, 2.0), L(1.52, 4.95, -0.3));
    b.add('rgRoof', new BoxGeometry(3.6, 0.08, 3.4), L(0, 5.8, -0.2));
    for (const [x, z, w, d] of [[0, 1.75, 3.6, 0.05], [-1.78, 0.9, 0.05, 1.7], [1.78, 0.9, 0.05, 1.7]]) { b.add('hangarSteel', new BoxGeometry(w, 0.05, d), L(x, 4.35, z)); b.add('hangarSteel', new BoxGeometry(w, 0.05, d), L(x, 3.85, z)); }
    for (const x of [-1.75, -0.6, 0.6, 1.75]) b.add('hangarSteel', new BoxGeometry(0.05, 1.0, 0.05), L(x, 3.9, 1.75));
    for (let i = 0; i < 12; i++) b.add('rgWood', new BoxGeometry(0.9, 0.05, 0.26), L(2.25, 0.25 + i * 0.26, 1.2 - i * 0.2));          // stairs
    for (const sx of [-0.48, 0.48]) b.add('hangarSteel', new BoxGeometry(0.05, 4.2, 0.16), M4(ox + 2.25 + sx, ty + 1.62, oz + 0.12, -0.648, 0, 0));   // the stringers carrying the treads
    b.add('hangarSteel', new BoxGeometry(0.045, 4.2, 0.045), M4(ox + 2.73, ty + 2.52, oz + 0.12, -0.648, 0, 0));                     // handrail over the outer stringer
    for (const f of [-0.42, 0, 0.42]) b.add('hangarSteel', new BoxGeometry(0.04, 0.9, 0.04), M4(ox + 2.73, ty + 1.62 + f * 4.2 * 0.797 + 0.45, oz + 0.12 - f * 4.2 * 0.604));
    b.add('hangarSteel', new CylinderGeometry(0.035, 0.035, 3.2, 8), L(1.3, 7.4, -1.3));
    RANGE.flagAt = [new Vector3(ox + 1.3, ty + 8.6, oz - 1.3)];
  }
  // shipping containers (20 ft) and stacked ammunition crates
  {
    const box = (key, x, z, ry, w = 6.06, h = 2.59, d = 2.44) => b.add(key, scaledBox(w, h, d, 2.4), M4(x, rgHeight(x, z) - 0.04 + h / 2, z, 0, ry, 0));
    box('rgContR', 16.5, -24, 0.12); box('rgContG', 22.5, -18.5, -0.5);
    b.add('rgContG', scaledBox(6.06, 2.59, 2.44, 2.4), M4(16.6, rgHeight(16.5, -24) - 0.04 + 2.59 + 1.295, -24.1, 0, 0.2, 0));             // a second one stacked on the first
    for (const [x, z, n] of [[-9.5, -9.8, 3], [-10.8, -8.9, 2], [-8.4, -11.2, 2]]) for (let i = 0; i < n; i++) b.add('rgWood', scaledBox(1.2, 0.42, 0.62, 0.7), M4(x, 0.21 + i * 0.43, z, 0, rng.range(-0.15, 0.15), 0));
  }
  // windsock pole
  b.add('hangarSteel', new CylinderGeometry(0.05, 0.07, 5.2, 10), M4(11, rgHeight(11, -13) + 2.55, -13));
  b.build(G, { name: 'range-static', cast: true });

  /* ---- track ruts in the centre lane ---- */
  {
    const m = new MeshBasicMaterial({ map: rgRutTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: true });
    m.map.repeat.set(1, 52 / 6);
    for (const [x0, z0, len, ry] of [[0, 7.4, 52, 0], [3.5, 30, 46, 0.12], [-3.2, 24, 50, -0.08]]) for (const s of [-1.44, 1.44]) {
      const g = new PlaneGeometry(0.62, len, 1, 26); g.rotateX(-PI / 2); g.translate(0, 0, len / 2);
      const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const lx = P.getX(i) + s, lz = P.getZ(i), wx = x0 + lx * Math.cos(ry) + lz * Math.sin(ry), wz = z0 - lx * Math.sin(ry) + lz * Math.cos(ry); P.setXYZ(i, wx, rgHeight(wx, wz) + 0.02, wz); }
      g.computeVertexNormals(); const r = new Mesh(g, m); r.renderOrder = 1; G.add(r);
    }
  }

  /* ---- sandbag walls on both sides of the pad (instanced pillows) ---- */
  {
    const g = new BoxGeometry(0.62, 0.17, 0.34, 6, 2, 4), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const fx = P.getX(i) / 0.31, fz = P.getZ(i) / 0.17; P.setY(i, P.getY(i) * (1 - 0.5 * Math.max(fx * fx, fz * fz) ** 1.5)); P.setX(i, P.getX(i) * (1 - 0.06 * Math.abs(P.getY(i) / 0.085))); }
    g.computeVertexNormals();
    const xf = []; for (const side of [-1, 1]) for (let row = 0; row < 3; row++) for (let a = 52; a <= 112; a += 3.9) {
      const ang = (a + (row % 2) * 1.95) * DEG, r = 9.8 - row * 0.05;
      xf.push(M4(side * Math.sin(ang) * r, 0.085 + row * 0.16, Math.cos(ang) * r, rng.range(-0.04, 0.04), side * ang + rng.range(-0.06, 0.06), rng.range(-0.03, 0.03)));      // long side along the wall
    }
    const im = new InstancedMesh(g, MAT.rgCanvas, xf.length); xf.forEach((M, i) => im.setMatrixAt(i, M)); im.castShadow = true; im.receiveShadow = true; im.name = 'sandbags'; G.add(im);
  }

  /* ---- vegetation and rocks (instanced, on the terrain) ---- */
  const veg = {};
  {
    const jit = (geo, amp, sc) => { const P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1 + (rgNoise(x * sc + 5, z * sc + y * 3.7) - 0.5) * amp; P.setXYZ(i, x * k, y * k, z * k); } geo.computeVertexNormals(); return geo; };
    const free = (x, z) => Math.hypot(x, z) > 22 && !(Math.abs(x) < 26 && z > -8 && z < 182) && Math.abs(z + 14) > 5 && !(x > 10 && x < 27 && z > -30 && z < -12) && !(x > -21 && x < -11 && z > -27 && z < -15);
    const scatter = (n, rMin, rMax, fn) => { const out = []; let k = 0; while (out.length < n && k++ < n * 40) { const a = rng.range(0, TAU), r = rng.range(rMin, rMax), x = Math.sin(a) * r, z = 50 + Math.cos(a) * r * 1.1; if (free(x, z)) out.push(fn(x, z)); } return out; };
    // bushes
    // foliage is Lambert: GGX specular on dark, faceted leaves read as a pale sheen in full sun
    const bush = jit(new THREE.IcosahedronGeometry(1, 2), 0.55, 1.7), bm = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const B = scatter(70, 30, 165, (x, z) => ({ x, z, s: rng.range(0.7, 1.6), h: rng.range(0.55, 0.9) }));
    const ib = new InstancedMesh(bush, bm, B.length), cB = new Color();
    B.forEach((q, i) => { ib.setMatrixAt(i, M4(q.x, rgHeight(q.x, q.z) + q.s * q.h * 0.55, q.z, 0, rng.range(0, TAU), 0, q.s * 1.2, q.s * q.h, q.s)); ib.setColorAt(i, cB.setHSL(0.25 + rng.range(-0.03, 0.03), 0.55, rng.range(0.04, 0.075))); });   // linear: foliage albedo is low (inner leaves in shade)
    ib.castShadow = true; ib.receiveShadow = true; ib.name = 'bushes'; G.add(ib);
    // trees: trunk + three foliage blobs (vertex colours)
    const trunk = new CylinderGeometry(0.13, 0.2, 2.6, 7).toNonIndexed(); trunk.translate(0, 1.3, 0);
    const parts = [trunk]; for (const [y, r, dx] of [[3.0, 1.5, 0], [4.2, 1.2, 0.3], [3.6, 1.1, -0.6]]) { const f = jit(new THREE.IcosahedronGeometry(r, 1), 0.5, 1.3); f.translate(dx, y, rng.range(-0.3, 0.3)); parts.push(f); }
    for (const p of parts) { p.deleteAttribute('uv'); const c = new Float32Array(p.attributes.position.count * 3); const tr = p === trunk; for (let i = 0; i < c.length; i += 3) { c[i] = tr ? 0.11 : 0.065; c[i + 1] = tr ? 0.08 : 0.11; c[i + 2] = tr ? 0.052 : 0.036; } p.setAttribute('color', new BufferAttribute(c, 3)); }
    const tree = THREE.mergeGeometries(parts, false), tm = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const TR = scatter(34, 60, 185, (x, z) => ({ x, z, s: rng.range(0.9, 1.5) }));
    const it = new InstancedMesh(tree, tm, TR.length); TR.forEach((q, i) => it.setMatrixAt(i, M4(q.x, rgHeight(q.x, q.z) - 0.1, q.z, 0, rng.range(0, TAU), 0, q.s))); it.castShadow = true; it.receiveShadow = true; G.add(it);
    veg.bush = B; veg.tree = TR;
    // rocks
    const rock = jit(new THREE.IcosahedronGeometry(1, 1), 0.6, 2.3), rm = new MeshStandardMaterial({ color: 0x9c978c, map: nTex(TX.conc, 1), roughness: 0.92, metalness: 0, flatShading: true, envMapIntensity: 0.5 });
    const RK = scatter(46, 24, 170, (x, z) => ({ x, z, s: rng.range(0.15, 0.6) }));
    const ir = new InstancedMesh(rock, rm, RK.length); RK.forEach((q, i) => ir.setMatrixAt(i, M4(q.x, rgHeight(q.x, q.z) + q.s * 0.15, q.z, rng.range(0, TAU), rng.range(0, TAU), 0, q.s * 1.3, q.s * 0.7, q.s))); ir.castShadow = true; ir.receiveShadow = true; ir.name = 'rocks'; G.add(ir);
  }

  /* ---- flags and the windsock: waving in the wind (vertex shader on the shared clock) ---- */
  {
    const wave = (mat, amp, key) => { mat.onBeforeCompile = (sh) => { sh.uniforms.uT = U.time; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float rgW = max(position.x, 0.0); transformed.z += sin(uT * 7.0 - position.x * 5.0) * ${amp.toFixed(3)} * rgW + sin(uT * 11.0 - position.x * 9.0 + position.y * 4.0) * ${(amp * 0.4).toFixed(3)} * rgW;`); }; mat.customProgramCacheKey = () => key; return mat; };
    const fm = wave(new MeshStandardMaterial({ color: 0xc0281c, roughness: 0.8, metalness: 0, side: DoubleSide }), 0.12, 'rgFlag1');
    const fg = new PlaneGeometry(1.3, 0.85, 14, 6); fg.translate(0.65, 0, 0);
    const flags = RANGE.flagAt.concat([new Vector3(-22, rgHeight(-22, 2) + 2.9, 2), new Vector3(22, rgHeight(22, 2) + 2.9, 2)]);
    flags.forEach((p, i) => { const f = new Mesh(fg, fm); f.position.copy(p); f.position.y -= 0.42; f.rotation.y = -0.2; f.castShadow = true; G.add(f); if (i) { const pole = new Mesh(new CylinderGeometry(0.03, 0.03, 3.2, 8), MAT.hangarSteel); pole.position.set(p.x, p.y - 1.3, p.z); G.add(pole); } });
    const sm = wave(new MeshStandardMaterial({ map: rgStripes(['#e2611c', '#ece8dc'], 5), roughness: 0.8, metalness: 0, side: DoubleSide }), 0.05, 'rgSock1');
    const sg = new CylinderGeometry(0.32, 0.18, 1.5, 14, 6, true); sg.rotateZ(PI / 2); sg.translate(0.85, 0, 0);          // wide mouth at the pole, narrowing downwind
    const sock = new Mesh(sg, sm); sock.position.set(11.05, rgHeight(11, -13) + 5.0, -13); sock.rotation.set(0, -0.35, -0.12); sock.castShadow = true; G.add(sock);
  }

  G.add(rgSoftShadows(veg));

  /* ---- sky dome (follows the camera) and the outdoor environment map ---- */
  {
    const sky = RANGE.sky = new Mesh(new SphereGeometry(160, 48, 24), rgSkyMaterial(true)); sky.frustumCulled = false; sky.renderOrder = -10; sky.name = 'sky'; G.add(sky);
    APP.onFrame.push(() => { if (G.visible) sky.position.copy(APP.camera.position); });
    const envScene = new Scene(), dome = new Mesh(new SphereGeometry(50, 32, 16), rgSkyMaterial(false)); envScene.add(dome);
    const ground = new Mesh(new CircleGeometry(48, 32), new MeshBasicMaterial({ color: new Color(0.20, 0.18, 0.13) })); ground.rotation.x = -PI / 2; ground.position.y = -1.2; envScene.add(ground);
    const pm = new T.PMREMGenerator(renderer); RANGE.env = pm.fromScene(envScene, 0.035, 0.1, 100).texture; pm.dispose();
  }
  RANGE.built = true;
  return G;
}

/* ------------------------------ soft sun shadows beyond the shadow map ------------------------------ */
/** The sun's shadow map covers only ~13 m around the vehicle (crisp tank shadows).  Everything farther out gets its shadow here: the silhouette of each
    static (its box corners pushed along the sun onto the ground, convex hull) and stretched blobs under trees and bushes, all in one mesh whose vertex
    colour (core 0.3 - 0.6 .. 1 at the soft rim) is multiplied onto whatever lies below it (opacity = strength, lowered while the X-ray dims the sun). */
function rgSoftShadows(veg) {
  const S = RG_SUN, tgt = new Vector3(0, 1.2, 0.2), shx = -S.x / S.y, shz = -S.z / S.y, P = [], C = [], I = [];
  const inMap = (x, y, z) => { const v = new Vector3(x - tgt.x, y - tgt.y, z - tgt.z); return v.addScaledVector(S, -v.dot(S)).length() < 13.5; };
  const hull2 = (pts) => {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    lo.pop(); up.pop(); return lo.concat(up);
  };
  // convex polygon -> fan at the core value + a rim fading to 1; thin shapes (poles) get a narrower core and a lighter shade (their penumbra eats the umbra)
  const soft = (H, core, rim) => {
    const n = H.length; if (n < 3) return;
    let cx = 0, cz = 0, inr = Infinity; for (const p of H) { cx += p[0] / n; cz += p[1] / n; }
    const en = [];
    for (let i = 0; i < n; i++) { const a = H[i], b = H[(i + 1) % n]; let nx = b[1] - a[1], nz = a[0] - b[0]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; let dd = (a[0] - cx) * nx + (a[1] - cz) * nz; if (dd < 0) { nx = -nx; nz = -nz; dd = -dd; } en.push([nx, nz]); inr = Math.min(inr, dd); }
    const kIn = Math.min(rim * 0.5, inr * 0.8), kOut = rim * 0.5, c = 1 - (1 - core) * Math.min(1, 2 * inr / rim + 0.35);
    const v0 = P.length / 3, put = (x, z, v) => { P.push(x, rgHeight(x, z) + 0.05, z); C.push(v, v, v); };
    put(cx, cz, c);
    for (let i = 0; i < n; i++) {
      const n1 = en[(i + n - 1) % n], n2 = en[i]; let dx = n1[0] + n2[0], dz = n1[1] + n2[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const m = 1 / Math.max(0.35, dx * n2[0] + dz * n2[1]), p = H[i];
      put(p[0] - dx * kIn * m, p[1] - dz * kIn * m, c); put(p[0] + dx * kOut * m, p[1] + dz * kOut * m, 1);
    }
    for (let i = 0; i < n; i++) { const a = v0 + 1 + i * 2, b = v0 + 1 + ((i + 1) % n) * 2; I.push(v0, a, b, a, a + 1, b + 1, a, b + 1, b); }
  };
  // [cx, cy, cz, w, h, d, yaw, ground] boxes -> one hull of all their corners pushed along the sun
  const boxes = (list, core = 0.34, rim = 0.4) => {
    const q0 = list[0]; if (inMap(q0[0], q0[1], q0[2])) return;
    const pts = [];
    for (const [cx, cy, cz, w, h, d, ry = 0, gy = rgHeight(cx, cz)] of list) {
      const c = Math.cos(ry), s = Math.sin(ry);
      for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) {
        const lx = sx * w, lz = sz * d, x = cx + lx * c + lz * s, z = cz - lx * s + lz * c, t = Math.max(0, cy + sy * h - gy);
        pts.push([x + shx * t, z + shz * t]);
      }
    }
    soft(hull2(pts), core, rim);
  };
  // a round canopy of radius r at height hgt: an ellipse stretched along the sun's azimuth
  const blob = (x, z, hgt, r, core, rim) => {
    if (inMap(x, rgHeight(x, z) + hgt, z)) return;
    const ox = x + shx * hgt, oz = z + shz * hgt, L = Math.hypot(shx, shz), ux = shx / L, uz = shz / L, rb = r / S.y, H = [];
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, u = Math.cos(a) * rb, v = Math.sin(a) * r; H.push([ox + ux * u - uz * v, oz + uz * u + ux * v]); }
    soft(H, core, rim);
  };
  // the statics, as built in buildRange
  for (const x of [-22, 22]) for (let z = 15; z <= 175; z += 20) boxes([[x, rgHeight(x, z) + 0.85, z, 0.13, 1.7, 0.13]], 0.5, 0.18);
  for (const [d, x] of [[50, 19.5], [100, -19.5], [150, 19.5]]) { const y0 = rgHeight(x, d); boxes([[x, y0 + 1.75, d - 0.06, 1.3, 0.8, 0.03]], 0.42, 0.3); for (const dx of [-0.45, 0.45]) boxes([[x + dx, y0 + 1.0, d, 0.1, 2.0, 0.1]], 0.5, 0.15); }
  for (const [x, z] of RG_TARGETS) { const y0 = rgHeight(x, z); boxes([[x - 0.26, y0 + 1.2, z, 4.0, 1.3, 0.04]], 0.4, 0.35); boxes([[x, y0 + 0.2, z - 2.6, 6.4, 0.9, 1.8]], 0.5, 0.5); }
  for (const [x, z] of RG_PANELS) { const y0 = rgHeight(x, z); boxes([[x, y0 + 1.75, z, 2.3, 2.3, 0.04]], 0.4, 0.35); boxes([[x, y0 + 0.15, z - 2.2, 4.6, 0.7, 1.4]], 0.5, 0.45); }
  { const ox = -16, oz = -21, ty = rgHeight(ox, oz) - 0.03;
    for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) boxes([[ox + x, ty + 1.65, oz + z, 0.16, 3.3, 0.16, 0, ty]], 0.45, 0.25);
    boxes([[ox, ty + 3.35, oz, 3.6, 0.14, 3.6, 0, ty], [ox, ty + 4.6, oz - 0.3, 3.0, 2.3, 2.6, 0, ty], [ox, ty + 5.8, oz - 0.2, 3.6, 0.08, 3.4, 0, ty]], 0.34, 0.5);
    boxes([[ox + 2.25, ty + 1.7, oz + 0.1, 0.9, 3.2, 2.4, 0, ty]], 0.62, 0.4);                                   // open stair treads: a light shade
    boxes([[ox + 1.3, ty + 7.4, oz - 1.3, 0.07, 3.2, 0.07, 0, ty]], 0.55, 0.15);
    boxes([[ox + 1.3 + 0.65 * Math.cos(0.2), ty + 8.18, oz - 1.3 + 0.65 * Math.sin(0.2), 1.3, 0.85, 0.02, -0.2, ty]], 0.5, 0.3); }
  { const g0 = rgHeight(16.5, -24) - 0.04; boxes([[16.5, g0 + 1.295, -24, 6.06, 2.59, 2.44, 0.12, g0], [16.6, g0 + 3.885, -24.1, 6.06, 2.59, 2.44, 0.2, g0]], 0.32, 0.5); }
  { const g1 = rgHeight(22.5, -18.5) - 0.04; boxes([[22.5, g1 + 1.295, -18.5, 6.06, 2.59, 2.44, -0.5, g1]], 0.32, 0.45); }
  { const gy = rgHeight(11, -13); boxes([[11, gy + 2.55, -13, 0.12, 5.1, 0.12]], 0.5, 0.18); boxes([[11.05 + 0.85 * Math.cos(0.35), gy + 5.0, -13 + 0.85 * Math.sin(0.35), 1.5, 0.5, 0.5, -0.35, gy]], 0.55, 0.35); }
  for (const x of [-22, 22]) { const gy = rgHeight(x, 2); boxes([[x, gy + 1.6, 2, 0.06, 3.2, 0.06]], 0.55, 0.15); boxes([[x + 0.65 * Math.cos(0.2), gy + 2.48, 2 + 0.65 * Math.sin(0.2), 1.3, 0.85, 0.02, -0.2, gy]], 0.5, 0.3); }
  // trees (canopy + trunk) and bushes
  for (const q of veg.tree || []) { const s = q.s, gy = rgHeight(q.x, q.z) - 0.1; blob(q.x, q.z, 3.5 * s, 1.75 * s, 0.5, 1.1 * s); boxes([[q.x, gy + 1.3 * s, q.z, 0.3 * s, 2.6 * s, 0.3 * s, 0, gy]], 0.5, 0.2); }
  for (const q of veg.bush || []) blob(q.x, q.z, 0.55 * q.s * q.h, 1.1 * q.s, 0.45, 0.6 * q.s);
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(P, 3)); g.setAttribute('color', new Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeBoundingSphere();
  const m = new MeshBasicMaterial({ vertexColors: true, blending: T.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, side: DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const mesh = RANGE.soft = new Mesh(g, m); mesh.name = 'soft-shadows'; mesh.renderOrder = 1;
  return mesh;
}

/* ------------------------------ venue switch ------------------------------ */
/** the scene's fog - or, while inspect()'s studio backdrop is up (fog off, grey background: 90_main.js setStudio), the fog and background it will put back */
function rgFogBg() { const st = typeof INSPECT !== 'undefined' && INSPECT.saved ? INSPECT.saved : null; return { fog: APP.scene.fog || (st ? st.fog : null), st }; }
function rgSnapshot() {
  const L = GARAGE.lights, s = {};
  for (const k of ['key', 'rimA', 'rimB', 'fill', 'hemi', 'bounce']) { const l = L[k]; s[k] = { i: l.intensity, c: l.color.clone(), p: l.position.clone(), t: l.target ? l.target.position.clone() : null, a: l.angle, pen: l.penumbra, dec: l.decay, dist: l.distance, gc: l.groundColor ? l.groundColor.clone() : null }; }
  const sh = L.key.shadow; s.shadow = { near: sh.camera.near, far: sh.camera.far, focus: sh.focus, bias: sh.bias, nb: sh.normalBias };
  s.fill2 = GARAGE.fillLights.map(l => l.intensity);
  const sc = APP.scene, { fog, st } = rgFogBg();
  s.env = sc.environment; s.envI = sc.environmentIntensity; s.fogC = fog ? fog.color.clone() : null; s.fogD = fog ? fog.density : 0; s.bg = st ? st.bg : sc.background;
  s.exp = APP.renderer.toneMappingExposure; s.maxD = RIG.maxD; s.far = APP.camera.far;
  return s;
}
/** 'hangar' (default) or 'range' */
function setVenue(v) {
  if (!RANGE.built) return;
  if (typeof GUN !== 'undefined' && GUN.on) gunExit();                 // switched from elsewhere (ARMORLAB.setVenue / inspect) while the firing mode had its open field up
  const out = v === 'range', A = APP, L = GARAGE.lights, key = L.key, sc = A.scene;
  if (!RANGE.snap) RANGE.snap = rgSnapshot();
  A.venue = out ? 'range' : 'hangar';
  // what is drawn: the turntable group stays (debris and the contact shadow live in it), its own visuals and the hall go
  for (const c of GARAGE.group.children) {
    if (c !== GARAGE.turntable) { c.visible = !out; continue; }
    for (const q of c.children) if (q !== GARAGE.contactShadow && q.name !== 'debris' && q.name !== 'crater') q.visible = !out;     // (near-miss craters on the pad: 62_cumulative.js)
  }
  RANGE.group.visible = out;
  const S = RANGE.snap, { fog, st } = rgFogBg(), setBg = (b) => { if (st) st.bg = b; else sc.background = b; };
  if (out) {
    const tgt = new Vector3(0, 1.2, 0.2);
    key.color.set(0xfff1dd); key.intensity = 7.8; key.position.copy(tgt).addScaledVector(RG_SUN, 300); key.target.position.copy(tgt); key.angle = 0.95; key.penumbra = 0.25; key.decay = 0; key.distance = 0;
    key.shadow.camera.near = 255; key.shadow.camera.far = 345; key.shadow.focus = 0.046; key.shadow.bias = -0.0002; key.shadow.normalBias = 0.025;
    for (const k of ['rimA', 'rimB', 'fill']) L[k].intensity = 0;
    L.hemi.color.set(0xa9c4e6); L.hemi.groundColor.set(0x7d6a4e); L.hemi.intensity = 1.2;
    L.bounce.color.set(0xb39a76); L.bounce.intensity = 1.4;
    for (const l of GARAGE.fillLights) l.intensity = 0;
    sc.environment = RANGE.env; sc.environmentIntensity = 0.75; if (fog) { fog.color.set(0xc4d5e7); fog.density = 0.003; } setBg(new Color(0xa9b8c6));   // fog = the sky's horizon colour
    A.renderer.toneMappingExposure = 0.9; RIG.maxD = 40; A.camera.far = 480;                                    // the far hills (220 m indoors)
    RANGE.base = { sun: key.intensity, hemi: L.hemi.intensity, bounce: L.bounce.intensity, env: sc.environmentIntensity, fog: new Color(0xc4d5e7) };
  } else {
    for (const k of ['key', 'rimA', 'rimB', 'fill', 'hemi', 'bounce']) { const l = L[k], s = S[k]; l.intensity = s.i; l.color.copy(s.c); l.position.copy(s.p); if (s.t) l.target.position.copy(s.t); if (s.a !== undefined) l.angle = s.a; if (s.pen !== undefined) l.penumbra = s.pen; if (s.dec !== undefined) l.decay = s.dec; if (s.dist !== undefined) l.distance = s.dist; if (s.gc) l.groundColor.copy(s.gc); }
    Object.assign(key.shadow, { focus: S.shadow.focus, bias: S.shadow.bias, normalBias: S.shadow.nb }); key.shadow.camera.near = S.shadow.near; key.shadow.camera.far = S.shadow.far;
    GARAGE.fillLights.forEach((l, i) => (l.intensity = S.fill2[i]));
    sc.environment = S.env; sc.environmentIntensity = S.envI; if (fog && S.fogC) { fog.color.copy(S.fogC); fog.density = S.fogD; } setBg(S.bg); A.renderer.toneMappingExposure = S.exp; RIG.maxD = S.maxD; A.camera.far = S.far;
    RANGE.base = null;
  }
  key.shadow.camera.updateProjectionMatrix(); key.target.updateMatrixWorld(); key.updateMatrixWorld(); A.camera.updateProjectionMatrix();
  RIG.gDist = Math.min(RIG.gDist, RIG.maxD);
  if (out) rgXray(easeInOut(A.xray));
  Bus.emit('venue', A.venue);
}
/** X-ray outdoors: dim the daylight so the hologram and the lit interior read as in the dark hall */
function rgXray(ik) {
  const B = RANGE.base; if (!B || APP.venue !== 'range') return;
  const L = GARAGE.lights, sc = APP.scene;
  L.key.intensity = B.sun * (1 - 0.62 * ik); L.hemi.intensity = B.hemi * (1 - 0.55 * ik); L.bounce.intensity = B.bounce * (1 - 0.5 * ik);
  const { fog } = rgFogBg(); sc.environmentIntensity = B.env * (1 - 0.6 * ik); if (fog) fog.color.copy(B.fog).multiplyScalar(1 - 0.6 * ik);
  if (RANGE.sky) RANGE.sky.material.uniforms.uDim.value = 1 - 0.6 * ik;
  if (RANGE.soft) RANGE.soft.material.opacity = 1 - 0.55 * ik;                    // less sun, weaker shadows
}
/** outdoors the camera stays above the ground (the orbit can dip below the target; the terrain is not flat beyond 16 m) */
function rgCamFloor(p) { if (APP.venue !== 'range') return; const g = (RANGE.field ? rgFieldHeight(p.x, p.z) : rgHeight(p.x, p.z)) + 0.35; if (p.y < g) p.y = g; }

/* ------------------------------ the open field (firing mode, 82_gunner.js) ------------------------------ */
/** The firing mode puts the shooter 50 m - 3 km from the vehicle.  The range is a bowl - hills from ~100 m out, the backstop berm downrange - and its
    420 m terrain ends in mid-air 210 m away, so while that mode is on the field around the pad becomes an open plain: a 15 km disc of the SAME ground
    material (same shader program; bomb craters open in it as in the terrain), flat for 4 km around the vehicle and rising into low, hazy hills beyond,
    with low bushes and rocks scattered over it (the range's own instanced geometry and materials: no new programs either), none within 45 m of the
    vehicle.  Only the firing pad and the sky stay; the haze thins from the range's 0.003 (it hides the terrain's edge) to a clear day's: a vehicle
    3 km away is ~25 % veiled, the plain's rim at 15 km is gone in it. */
const RG_FIELD = { mesh: null, veg: [], fog: 0.00018 };
function rgFieldHeight(x, z) { const r = Math.hypot(x, z); if (r < 4000) return 0; return smoothstep(4000, 9000, r) * Math.max(0, rgFbm(x * 0.00045 + 3.1, z * 0.00045 - 7.4, 4) * 130 - 52); }
/** vertex masks as rgMask: r = grass cover, g = dark soil, b = gravel */
function rgFieldMask(x, z) {
  const r = Math.hypot(x, z), n = rgFbm(x * 0.012 + 3.7, z * 0.012 - 1.9), n2 = rgFbm(x * 0.0021 - 7, z * 0.0021 + 5, 3);
  let grass = smoothstep(9, 24, r + (n - 0.5) * 9);                                                    // worn ground around the pad
  grass = Math.min(grass, 0.3 + 0.7 * smoothstep(0.34, 0.6, n2 * 0.65 + n * 0.35));                   // dry, bare patches across the plain
  grass = Math.min(1, grass * (0.78 + 0.4 * n));
  return [grass, clamp((n - 0.48) * 1.2, 0, 0.32) * (1 - grass * 0.6), 0];
}
function rgFieldBuild() {
  const G = RANGE.group, terr = G.getObjectByName('terrain'); if (RG_FIELD.mesh || !terr) return;
  // a polar grid: rings close together at the vehicle, far apart out in the haze
  const NR = 80, NS = 160, R0 = 5.5, R1 = 15000, pos = [], uv = [], col = [], idx = [];
  for (let i = 0; i <= NR; i++) {
    const r = R0 * Math.pow(R1 / R0, i / NR);
    for (let j = 0; j <= NS; j++) { const a = j / NS * TAU, x = Math.sin(a) * r, z = Math.cos(a) * r, m = rgFieldMask(x, z); pos.push(x, rgFieldHeight(x, z), z); uv.push(x / 4, z / 4); col.push(m[0], m[1], m[2]); }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) { const a = i * (NS + 1) + j, b = a + NS + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setAttribute('color', new Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const f = RG_FIELD.mesh = new Mesh(g, terr.material); f.receiveShadow = true; f.name = 'field'; f.userData.rgField = true; f.visible = false; G.add(f);
  const rng = new RNG(4711), bush = G.getObjectByName('bushes'), rock = G.getObjectByName('rocks'), c = new Color();
  const at = (rMin, rMax) => { const a = rng.range(0, TAU), r = rMin * Math.pow(rMax / rMin, rng.next()); return [Math.sin(a) * r, Math.cos(a) * r]; };      // denser near the vehicle (uniform in log r)
  const add = (im) => { im.castShadow = true; im.receiveShadow = true; im.userData.rgField = true; im.visible = false; im.userData.m0 = im.instanceMatrix.array.slice(); G.add(im); RG_FIELD.veg.push(im); };
  if (bush) {                                                                                         // low: their tops stay under a 2.2 m sight line
    const n = 900, ib = new InstancedMesh(bush.geometry, bush.material, n);
    for (let i = 0; i < n; i++) { const [x, z] = at(45, 4200), s = rng.range(0.45, 0.9), h = rng.range(0.55, 0.9); ib.setMatrixAt(i, M4(x, rgFieldHeight(x, z) + s * h * 0.55, z, 0, rng.range(0, TAU), 0, s * 1.2, s * h, s)); ib.setColorAt(i, c.setHSL(0.25 + rng.range(-0.04, 0.03), 0.5, rng.range(0.04, 0.075))); }
    add(ib);
  }
  if (rock) {
    const n = 360, ir = new InstancedMesh(rock.geometry, rock.material, n);
    for (let i = 0; i < n; i++) { const [x, z] = at(40, 3000), s = rng.range(0.12, 0.45); ir.setMatrixAt(i, M4(x, rgFieldHeight(x, z) + s * 0.15, z, rng.range(0, TAU), rng.range(0, TAU), 0, s * 1.3, s * 0.7, s)); }
    add(ir);
  }
}
/** nothing grows where the shooter stands: the bushes / rocks within r of p (horizontally) are folded away, the rest put back */
function rgFieldClear(p, r) {
  const m = new Matrix4(), q = new Vector3();
  for (const im of RG_FIELD.veg) {
    im.instanceMatrix.array.set(im.userData.m0);
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); q.setFromMatrixPosition(m); if (Math.hypot(q.x - p.x, q.z - p.z) < r) im.setMatrixAt(i, m.makeScale(0, 0, 0)); }
    im.instanceMatrix.needsUpdate = true;
  }
}
/** on: the open field instead of the range (the firing pad and the sky stay); off: the range again */
function rgField(on) {
  if (!RANGE.built) return;
  if (on) rgFieldBuild();
  RANGE.field = !!on;
  for (const c of RANGE.group.children) { if (c === RANGE.sky || c.userData.rgKeep) continue; c.visible = c.userData.rgField ? !!on : !on; }
  const { fog } = rgFogBg(); if (fog && APP.venue === 'range') fog.density = on ? RG_FIELD.fog : 0.003;
  if (APP.venue === 'range') {
    APP.camera.far = on ? 16000 : 480; APP.camera.updateProjectionMatrix();
    // the sun is the hangar's key SPOT light 300 m out (the light count and kind are part of every shader program): its cone lights the range, but on a
    // plain km wide it leaves everything on the sun's side beyond ~250 m in the blue sky light alone.  Out in the field it moves 20 km away - near-parallel
    // rays over the whole plain; its shadow camera keeps the same +-13 m around the vehicle and the same +-45 m depth span (focus and near / far scaled).
    const key = GARAGE.lights.key, tgt = new Vector3(0, 1.2, 0.2), D = on ? 20000 : 300;
    key.position.copy(tgt).addScaledVector(RG_SUN, D); key.target.position.copy(tgt);
    key.shadow.camera.near = D - 45; key.shadow.camera.far = D + 45; key.shadow.focus = 0.046 * 300 / D;
    key.shadow.camera.updateProjectionMatrix(); key.target.updateMatrixWorld(); key.updateMatrixWorld();
  }
}

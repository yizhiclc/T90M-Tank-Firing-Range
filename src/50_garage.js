'use strict';
/* ============================================================================
   50_garage.js : dark industrial vehicle hangar (turntable, trusses, lamps,
   props, volumetric light cones, dust) + PMREM environment + lights     [OWNER: materials specialist]
   Light rig: soft key from the upper left front (shadow casting), cool blue rim from behind-right, pale warm rim from behind-left,
   weak cool fill from the front-right, hemisphere + procedural PMREM room.  All numbers live in mtLight.
   ============================================================================ */
const mtLight = {
  key:  { color: 0xfffcf6, intensity: 700, pos: [12.5, 14.5, 4.0], target: [0, 1.2, 0.2], angle: 0.5, penumbra: 0.80, decay: 1.7, radius: 3.0 },
  rimA: { color: 0xeaf0ff, intensity: 170, pos: [-9, 10, -12], target: [0, 1.4, 0], angle: 0.6, penumbra: 0.8, decay: 1.5 },
  rimB: { color: 0xffeedd, intensity: 130, pos: [13, 7, -11], target: [0, 1.4, 0], angle: 0.6, penumbra: 0.8, decay: 1.5 },
  fill: { color: 0xfff0dc, intensity: 190, pos: [-10, 8, 10], target: [0, 1, 0], angle: 0.9, penumbra: 1.0, decay: 1.5 },
  hemi: { sky: 0x8f908a, ground: 0x1b1713, intensity: 0.28 },
  point: { color: 0xf2f5ff, intensity: 22 },
  env: { intensity: 0.32 }
};
const GARAGE = { group: null, turntable: null, lights: {}, cones: [], dust: null, lampMeshes: [], fillLights: [] };

function scaledPlane(w, h2, tile, ox = 0, oy = 0) {
  const g = new PlaneGeometry(w, h2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile + ox, uv.getY(i) * h2 / tile + oy);
  return g;
}
function scaledBox(w, h2, d, tile) {
  const g = new BoxGeometry(w, h2, d);
  const uv = g.attributes.uv, pos = g.attributes.position, nor = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
    let u, v;
    if (nx > .5) { u = pos.getZ(i); v = pos.getY(i); } else if (ny > .5) { u = pos.getX(i); v = pos.getZ(i); } else { u = pos.getX(i); v = pos.getY(i); }
    uv.setXY(i, u / tile, v / tile);
  }
  return g;
}

function makeLightCone(rTop, rBot, height, color, opacity) {
  const geo = new CylinderGeometry(rTop, rBot, height, 40, 1, true);
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false,
    uniforms: { uColor: { value: new Color(color) }, uOp: { value: opacity }, uH: { value: height } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY; uniform float uH;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vV=-mv.xyz; vN=normalize(normalMatrix*normal); vY=(position.y/uH+.5); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; varying float vY; uniform vec3 uColor; uniform float uOp;
      void main(){ float f=abs(dot(normalize(vN),normalize(vV))); float a=pow(f,2.2)*pow(vY,1.4)*uOp; gl_FragColor=vec4(uColor*a,a); }`
  });
  return new Mesh(geo, mat);
}

function makeSoftSprite() {
  const c = makeCanvas(64, 64), g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.4, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

function bannerTexture(text, sub) {
  const c = makeCanvas(256, 768), g = c.getContext('2d');
  g.fillStyle = '#14171b'; g.fillRect(0, 0, 256, 768);
  const gr = g.createLinearGradient(0, 0, 0, 768); gr.addColorStop(0, 'rgba(255,255,255,.07)'); gr.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 768);
  g.fillStyle = '#d67a1d'; g.fillRect(0, 0, 256, 18); g.fillRect(0, 750, 256, 18);
  g.fillStyle = '#b8651a'; g.beginPath(); g.moveTo(28, 120); g.lineTo(128, 60); g.lineTo(228, 120); g.lineTo(228, 220); g.lineTo(128, 160); g.lineTo(28, 220); g.closePath(); g.fill();
  g.fillStyle = '#e9e2d0'; g.beginPath(); g.moveTo(28, 250); g.lineTo(128, 190); g.lineTo(228, 250); g.lineTo(228, 280); g.lineTo(128, 220); g.lineTo(28, 280); g.closePath(); g.fill();
  g.save(); g.translate(128, 520); g.rotate(-PI / 2); g.fillStyle = '#e9e2d0'; g.font = 'bold 92px "Arial Narrow",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, 0);
  g.font = '28px Arial'; g.fillStyle = '#c9772a'; g.fillText(sub, 0, 70); g.restore();
  const t = new CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}


/** soft contact-shadow / ambient-occlusion decal drawn under the vehicle footprint (tracks darker, belly darker).  x across (4.6 m), z along (9.0 m) */
function mtContactShadowTexture() {
  const W = 256, H = 512, c = makeCanvas(W, H), g = c.getContext('2d');
  const mx = 4.6, mz = 9.0, px = W / mx, pz = H / mz;           // px per metre
  g.clearRect(0, 0, W, H);
  const soft = (x0, x1, z0, z1, a, blur) => {                    // blurred dark rounded rectangle (metres, centred)
    const n = 14;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), grow = blur * (1 - t);
      const xa = (x0 - grow) * px + W / 2, xb = (x1 + grow) * px + W / 2, za = (z0 - grow) * pz + H / 2, zb = (z1 + grow) * pz + H / 2;
      g.fillStyle = `rgba(0,0,0,${(a / n * 1.6).toFixed(4)})`;
      const r = Math.min(40, (xb - xa) * 0.3, (zb - za) * 0.3);
      g.beginPath(); g.moveTo(xa + r, za); g.arcTo(xb, za, xb, zb, r); g.arcTo(xb, zb, xa, zb, r); g.arcTo(xa, zb, xa, za, r); g.arcTo(xa, za, xb, za, r); g.closePath(); g.fill();
    }
  };
  soft(-1.62, 1.62, -3.55, 3.55, 0.50, 0.55);                    // whole footprint (belly in the shade)
  soft(-1.70, -1.08, -3.45, 3.45, 0.42, 0.25); soft(1.08, 1.70, -3.45, 3.45, 0.42, 0.25);   // darker under each track
  const t = new CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

function buildGarage(scene, renderer) {
  const G = GARAGE; G.group = new Group(); G.group.name = 'garage'; scene.add(G.group);
  const rng = new RNG(77);
  const RW = 30, RL = 34, RHT = 18;                     // half width, half length, height

  /* --------------------------- floor and turntable --------------------------- */
  const floor = new Mesh(scaledPlane(2 * RW, 2 * RL, 3.2), MAT.floor); floor.rotation.x = -PI / 2; floor.receiveShadow = true; G.group.add(floor);
  const decal = new Mesh(new PlaneGeometry(44, 44), MAT.floorDecal); decal.rotation.x = -PI / 2; decal.position.y = 0.003; decal.receiveShadow = true; G.group.add(decal);

  const tt = G.turntable = new Group(); G.group.add(tt);
  const TR = 6.8, TH2 = 0.12;
  const ttTop = new Mesh(new CircleGeometry(TR, 96), MAT.tread); ttTop.rotation.x = -PI / 2; ttTop.position.y = TH2;
  { const uv = ttTop.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - .5) * 2 * TR / 1.4, (uv.getY(i) - .5) * 2 * TR / 1.4); }
  ttTop.receiveShadow = true; tt.add(ttTop);
  const ttSideMat = new MeshStandardMaterial({ color: 0x3e423a, roughness: 0.7, metalness: 0.45 }); vsPatchGround(ttSideMat);   // (its own material: the turntable's rim opens in a crater, the tank's dark steel must not)
  const ttSide = new Mesh(new CylinderGeometry(TR, TR + 0.03, TH2, 96, 1, true), ttSideMat); ttSide.position.y = TH2 / 2; tt.add(ttSide);
  const ring = new Mesh(new RingGeometry(TR - 0.28, TR - 0.18, 128), MAT.lampOrange); ring.rotation.x = -PI / 2; ring.position.y = TH2 + 0.004; tt.add(ring);
  const ring2 = new Mesh(new RingGeometry(TR - 0.10, TR - 0.08, 128), MAT.lampEmissive); ring2.rotation.x = -PI / 2; ring2.position.y = TH2 + 0.004; tt.add(ring2);
  // contact shadow under the tracks (child of the turntable so it follows the hull yaw)
  // (every flat overlay on the turntable / floor opens where a bomb dug a crater, like the floor itself: vsPatchGround, 62_cumulative.js - the seams
  //  and the contact shadow used to float over the bowl)
  { const csMat = new MeshBasicMaterial({ map: mtContactShadowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: false }); vsPatchGround(csMat);
    const cs = new Mesh(new PlaneGeometry(4.6, 9.0), csMat);
    cs.rotation.x = -PI / 2; cs.position.set(0, TH2 + 0.005, 0); cs.renderOrder = 1; tt.add(cs); G.contactShadow = cs; }
  // radial seams + inner rings (thin dark strips)
  const seamMat = new MeshBasicMaterial({ color: 0x050505 }); vsPatchGround(seamMat);
  for (let i = 0; i < 24; i++) { const s = new Mesh(new PlaneGeometry(0.035, TR - 0.4), seamMat); s.rotation.x = -PI / 2; s.rotation.z = i / 24 * TAU; s.position.set(0, TH2 + 0.002, 0); s.geometry.translate(0, (TR - 0.4) / 2, 0); s.rotation.set(-PI / 2, 0, i / 24 * TAU); tt.add(s); }
  for (const r of [2.4, 4.4, 6.2]) { const rr = new Mesh(new RingGeometry(r - 0.02, r + 0.02, 96), seamMat); rr.rotation.x = -PI / 2; rr.position.y = TH2 + 0.002; tt.add(rr); }
  // floor skirt ring (concrete lip)
  const lipMat = new MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.9, metalness: 0.2 }); vsPatchGround(lipMat);
  const lip = new Mesh(new RingGeometry(TR + 0.03, TR + 0.35, 96), lipMat); lip.rotation.x = -PI / 2; lip.position.y = 0.006; G.group.add(lip);

  /* ------------------------------- walls ------------------------------------ */
  const wallH = RHT;
  const mkWall = (w, x, z, ry) => {
    const g = new Group(); g.position.set(x, 0, z); g.rotation.y = ry; G.group.add(g);
    // concrete lower band (2.2 m) + corrugated upper
    const low = new Mesh(scaledPlane(w, 2.4, 2.4), MAT.concrete); low.position.y = 1.2; low.receiveShadow = true; g.add(low);
    const up = new Mesh(scaledPlane(w, wallH - 2.4, 4), MAT.wall); up.position.y = 2.4 + (wallH - 2.4) / 2; up.receiveShadow = true; g.add(up);
    // hazard strip
    const hz = new Mesh(new PlaneGeometry(w, 0.28), new MeshStandardMaterial({ color: 0x8a6a10, roughness: 0.8, metalness: 0.1 })); hz.position.set(0, 2.55, 0.01); g.add(hz);
    const hz2 = new Mesh(new PlaneGeometry(w, 0.1), new MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.8 })); hz2.position.set(0, 2.55, 0.015); g.add(hz2);
    // horizontal wall girts
    for (const y of [5.5, 10.0, 14.5]) { const gr = new Mesh(new BoxGeometry(w, 0.28, 0.2), MAT.hangarSteel); gr.position.set(0, y, 0.1); g.add(gr); }
    return g;
  };
  const back = mkWall(2 * RW, 0, -RL, 0);                   // behind the tank
  const front = mkWall(2 * RW, 0, RL, PI);
  const left = mkWall(2 * RL, -RW, 0, PI / 2);               // facing +x
  const right = mkWall(2 * RL, RW, 0, -PI / 2);
  // ceiling
  const ceil = new Mesh(scaledPlane(2 * RW, 2 * RL, 4), new MeshStandardMaterial({ color: 0x15171a, roughness: 0.9, metalness: 0.5 })); ceil.rotation.x = PI / 2; ceil.position.y = RHT; G.group.add(ceil);

  /* ------------------------- structure: columns & trusses -------------------- */
  const bs = new Batch();
  for (const x of [-RW + 0.5, RW - 0.5]) for (let z = -RL + 4; z <= RL - 3; z += 14) {
    bs.add('hangarSteel', new BoxGeometry(0.7, RHT, 0.7), M4(x, RHT / 2, z));
    bs.add('hangarSteel', new BoxGeometry(1.2, 0.18, 1.2), M4(x, 0.09, z));
    bs.add('hangarSteel', new BoxGeometry(0.25, RHT - 3, 0.1), M4(x * 0.98, RHT / 2 + 1, z + 0.45));
    for (let y = 3; y < RHT; y += 4.5) bs.add('hangarSteel', new BoxGeometry(0.2, 0.2, 1.2), M4(x, y, z));
  }
  // main trusses across the room (x direction) every 14 m
  for (let z = -RL + 4; z <= RL - 3; z += 14) {
    const y0 = RHT - 2.2, y1 = RHT - 0.3;
    bs.add('hangarSteel', new BoxGeometry(2 * RW, 0.28, 0.4), M4(0, y0, z));
    bs.add('hangarSteel', new BoxGeometry(2 * RW, 0.28, 0.4), M4(0, y1, z));
    const nseg = 20, dx = 2 * RW / nseg;
    for (let i = 0; i < nseg; i++) {
      const x = -RW + dx * (i + 0.5), len = Math.hypot(dx, y1 - y0);
      bs.add('hangarSteel', new BoxGeometry(0.14, len, 0.14), M4(x, (y0 + y1) / 2, z, 0, 0, (i % 2 ? 1 : -1) * Math.atan2(dx, (y1 - y0))));
    }
  }
  // purlins along z
  for (let x = -RW + 3; x <= RW - 2; x += 6) bs.add('hangarSteel', new BoxGeometry(0.25, 0.3, 2 * RL), M4(x, RHT - 0.5, 0));
  // crane rail (x direction at z=-6) and hoist with chain over the turntable
  bs.add('hangarSteel', new BoxGeometry(0.4, 0.5, 2 * RW - 1), M4(0, 14.2, -9));
  bs.add('hangarSteel', new BoxGeometry(0.9, 0.5, 0.9), M4(2.5, 13.7, -9));
  bs.add('hangarSteel', new BoxGeometry(0.35, 0.28, 18), M4(2.5, 14.0, 0));
  bs.add('darkSteel', new BoxGeometry(1.2, 0.8, 1.0), M4(2.5, 13.1, 0));
  for (let i = 0; i < 20; i++) { const g = new TorusGeometry(0.06, 0.016, 6, 10); bs.add('darkSteel', g, M4(2.5, 12.6 - i * 0.1, 0, i % 2 ? PI / 2 : 0, 0, 0)); }
  bs.add('darkSteel', new BoxGeometry(0.28, 0.4, 0.2), M4(2.5, 10.45, 0)); bs.add('rustSteel', new TorusGeometry(0.16, 0.05, 8, 18, PI * 1.4), M4(2.5, 10.2, 0, PI / 2));
  // pipes along walls
  for (const y of [8.4, 8.9]) bs.add('hangarSteel', new CylinderGeometry(0.1, 0.1, 2 * RW - 2, 12), M4(0, y, -RL + 0.4, 0, 0, PI / 2));
  bs.add('hangarSteel', new CylinderGeometry(0.16, 0.16, 2 * RL - 2, 14), M4(-RW + 0.35, 12.4, 0, PI / 2, 0, 0));
  bs.add('hangarSteel', new CylinderGeometry(0.12, 0.12, 2 * RL - 2, 14), M4(RW - 0.35, 11.6, 0, PI / 2, 0, 0));
  // cable trays
  bs.add('darkSteel', new BoxGeometry(0.5, 0.08, 2 * RL - 4), M4(-RW + 0.6, 6.3, 0));
  bs.build(G.group, { name: 'structure', cast: false });

  /* ----------------------------- big shutter door ---------------------------- */
  {
    const door = new Mesh(scaledPlane(12, 12, 1.2), new MeshStandardMaterial({ color: 0x2c3036, map: nTex(Tex.corrMap, 1), normalMap: nTex(Tex.corrN, 1), roughness: 0.5, metalness: 0.8, envMapIntensity: 0.7 }));
    door.position.set(-12, 6.2, -RL + 0.06); G.group.add(door);
    const frame = new Mesh(new BoxGeometry(12.6, 12.6, 0.16), MAT.hangarSteel); frame.position.set(-12, 6.2, -RL + 0.02); G.group.add(frame);
    door.position.z = -RL + 0.14;
  }

  /* ------------------------------- banners ----------------------------------- */
  const bt = bannerTexture('ARMOR LAB', 'TERMINAL BALLISTICS');
  for (const x of [-4.5, 4.5]) {
    const b2 = new Mesh(new PlaneGeometry(2.4, 7.2), new MeshStandardMaterial({ map: bt, roughness: 0.9, metalness: 0, emissive: 0x201004, emissiveMap: bt, emissiveIntensity: 0.35 }));
    b2.position.set(x, 8.2, -RL + 0.12); G.group.add(b2);
    const rod = new Mesh(new CylinderGeometry(0.04, 0.04, 2.8, 8), MAT.darkSteel); rod.rotation.z = PI / 2; rod.position.set(x, 11.9, -RL + 0.14); G.group.add(rod);
  }

  /* --------------------------------- props ----------------------------------- */
  const colorMetal = (c) => new MeshStandardMaterial({ color: c, map: nTex(Tex.steelMap, 1), normalMap: nTex(Tex.steelN, 2), roughnessMap: nTex(Tex.steelORM, 1), metalnessMap: nTex(Tex.steelORM, 1), roughness: 1, metalness: 0.9, envMapIntensity: 0.8 });
  const barrelCols = [colorMetal(0x8a2a1f), colorMetal(0x25456a), colorMetal(0x505a33), colorMetal(0x6b6b6b)];
  const drum = (x, z, i) => {
    const m = barrelCols[i % barrelCols.length]; const g = new Group(); g.position.set(x, 0, z);
    const body = new Mesh(new CylinderGeometry(0.29, 0.29, 0.88, 22), m); body.position.y = 0.44; body.castShadow = true; body.receiveShadow = true; g.add(body);
    for (const y of [0.18, 0.44, 0.7]) { const r = new Mesh(new TorusGeometry(0.292, 0.012, 6, 28), MAT.darkSteel); r.rotation.x = PI / 2; r.position.y = y; g.add(r); }
    const lid = new Mesh(new CylinderGeometry(0.27, 0.27, 0.02, 20), MAT.darkSteel); lid.position.y = 0.885; g.add(lid);
    G.group.add(g);
  };
  [[-16, -22], [-15.2, -22.5], [-16.5, -21], [14, -23], [15, -22.3], [13.4, -22.2], [-19, 12], [-19.5, 13], [18, 15], [18.6, 14.2]].forEach((p, i) => drum(p[0], p[1], i));
  // crates / pallets
  const woodM = new MeshStandardMaterial({ map: nTex(Tex.woodMap, 1), normalMap: nTex(Tex.woodN, 1), roughness: 0.85, metalness: 0 });
  const crate = (x, y, z, w, hh, d, ry) => {
    const g = new Group(); g.position.set(x, y, z); g.rotation.y = ry;
    const body = new Mesh(scaledBox(w, hh, d, 0.7), woodM); body.position.y = hh / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
    for (const dx of [-w / 2 + 0.05, w / 2 - 0.05]) { const bd = new Mesh(new BoxGeometry(0.06, hh + 0.02, d + 0.02), MAT.darkSteel); bd.position.set(dx, hh / 2, 0); g.add(bd); }
    G.group.add(g);
  };
  crate(-21, 0, -18, 1.4, 0.9, 0.8, 0.3); crate(-21.2, 0.9, -17.9, 1.4, 0.9, 0.8, 0.45); crate(-19.6, 0, -19.4, 1.2, 0.8, 0.8, -0.2);
  crate(21, 0, -16, 1.6, 1.0, 0.9, -0.6); crate(21.2, 1.0, -16, 1.4, 0.8, 0.9, -0.4); crate(19.5, 0, -17.5, 1.3, 0.7, 0.8, 0.5);
  crate(-20, 0, 20, 1.5, 0.9, 0.9, 0.2); crate(20, 0, 22, 1.5, 0.9, 0.9, -0.3);
  // tyre stack
  for (let i = 0; i < 4; i++) { const t = new Mesh(new TorusGeometry(0.46, 0.2, 12, 28), MAT.rubber); t.rotation.x = PI / 2; t.position.set(-23, 0.2 + i * 0.4, -12); t.castShadow = true; G.group.add(t); }
  // workbench with vice and tools
  { const g = new Group(); g.position.set(24, 0, -4); g.rotation.y = -PI / 2;
    const top = new Mesh(new BoxGeometry(3.2, 0.1, 1.0), MAT.wood); top.position.y = 0.95; top.castShadow = true; g.add(top);
    for (const [x, z] of [[-1.5, -0.4], [1.5, -0.4], [-1.5, 0.4], [1.5, 0.4]]) { const l = new Mesh(new BoxGeometry(0.08, 0.95, 0.08), MAT.darkSteel); l.position.set(x, 0.47, z); g.add(l); }
    const shelf = new Mesh(new BoxGeometry(3.0, 0.05, 0.9), MAT.darkSteel); shelf.position.y = 0.3; g.add(shelf);
    const vice = new Mesh(new BoxGeometry(0.3, 0.22, 0.28), colorMetal(0x2b4a30)); vice.position.set(1.0, 1.1, 0); g.add(vice);
    for (let i = 0; i < 6; i++) { const t = new Mesh(new CylinderGeometry(0.014, 0.014, 0.32 + rng.next() * 0.1, 6), MAT.steel); t.rotation.z = PI / 2; t.rotation.y = rng.next() * PI; t.position.set(-1.2 + i * 0.3, 1.01, rng.range(-0.3, 0.3)); g.add(t); }
    G.group.add(g); }
  // tool cabinets
  for (let i = 0; i < 3; i++) { const c = new Mesh(new BoxGeometry(1.0, 1.9, 0.6), colorMetal(0x7a1f1a)); c.position.set(-26.5, 0.95, 4 + i * 1.1); c.castShadow = true; c.receiveShadow = true; G.group.add(c);
    const hdl = new Mesh(new BoxGeometry(0.02, 0.5, 0.04), MAT.steel); hdl.position.set(-26.0, 1.1, 4 + i * 1.1); G.group.add(hdl); }
  // jerrycans / ammo boxes in a row
  for (let i = 0; i < 6; i++) { const j = new Mesh(new BoxGeometry(0.34, 0.5, 0.17), colorMetal(i % 2 ? 0x56602f : 0x5a4a28)); j.position.set(16 + (i % 3) * 0.4, 0.25 + Math.floor(i / 3) * 0.5, 21.5); j.castShadow = true; G.group.add(j); }
  // vehicle jacks & stands near the turntable
  for (const [x, z, r] of [[8.8, 6.8, 0.2], [-8.6, -5.6, 0.8]]) { const s = new Mesh(new BoxGeometry(0.5, 0.7, 0.5), colorMetal(0xb8860b)); s.position.set(x, 0.35, z); s.rotation.y = r; s.castShadow = true; G.group.add(s); const sc = new Mesh(new CylinderGeometry(0.05, 0.05, 0.4, 8), MAT.steel); sc.position.set(x, 0.85, z); G.group.add(sc); }
  // floor cables
  { const pts = [[-9, 0.03, -25], [-9.5, 0.03, -18], [-8, 0.03, -14], [-6.5, 0.03, -9], [-6, 0.03, -7.5]];
    const cab = new Mesh(tubeAlong(pts, 0.035, 40, 6), new MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.6, metalness: 0.2 })); cab.castShadow = false; G.group.add(cab); }
  // wall mounted floodlight housings
  const flood = (x, y, z, ry) => { const g = new Group(); g.position.set(x, y, z); g.rotation.y = ry; const hs = new Mesh(new BoxGeometry(1.2, 0.8, 0.5), MAT.darkSteel); g.add(hs); const lens = new Mesh(new PlaneGeometry(1.0, 0.6), MAT.lampEmissive); lens.position.z = 0.26; g.add(lens); G.group.add(g); };

  /* ------------------------------- lamps & lights ---------------------------- */
  const lamps = [[-7, -7], [7, -7], [-7, 7], [7, 7], [0, -16], [0, 16], [-17, 0], [17, 0]];
  for (const [x, z] of lamps) {
    const y = RHT - 3.2;
    const hood = new Mesh(new CylinderGeometry(0.2, 0.75, 0.55, 28, 1, true), MAT.darkSteel); hood.position.set(x, y + 0.05, z); G.group.add(hood);
    const disc = new Mesh(new CircleGeometry(0.62, 28), MAT.lampEmissive); disc.rotation.x = PI / 2; disc.position.set(x, y - 0.22, z); G.group.add(disc);
    const stem = new Mesh(new CylinderGeometry(0.03, 0.03, 3.0, 6), MAT.darkSteel); stem.position.set(x, y + 1.5, z); G.group.add(stem);
    const cone = makeLightCone(0.5, 5.2, 12.5, 0xffe6bf, 0.2); cone.position.set(x, y - 6.3, z); G.group.add(cone); G.cones.push(cone);
  }
  // blue accent strips along the back wall + orange work lights
  for (let i = 0; i < 3; i++) { const s = new Mesh(new BoxGeometry(14, 0.08, 0.08), MAT.lampBlue); s.position.set(-8 + i * 8, 9.3, -RL + 0.25); G.group.add(s); }
  for (const x of [-RW + 0.4, RW - 0.4]) for (let z = -20; z <= 20; z += 10) { const s = new Mesh(new BoxGeometry(0.1, 0.1, 1.2), MAT.lampOrange); s.position.set(x, 7.4, z); G.group.add(s); }
  // high clerestory windows (emissive cool light)
  for (let i = -2; i <= 2; i++) { const w = new Mesh(new PlaneGeometry(4.5, 1.6), new MeshBasicMaterial({ color: new Color(0.5, 0.75, 1.35), toneMapped: false })); w.position.set(i * 9, 15.6, -RL + 0.13); G.group.add(w); }

  /* real lights */
  const L = mtLight;
  const key = G.lights.key = new T.SpotLight(L.key.color, L.key.intensity, 80, L.key.angle, L.key.penumbra, L.key.decay);
  key.position.set(...L.key.pos); key.target.position.set(...L.key.target); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.00025; key.shadow.normalBias = 0.03; key.shadow.camera.near = 6; key.shadow.camera.far = 40; key.shadow.radius = L.key.radius;
  scene.add(key); scene.add(key.target);
  const mkSpot = (c) => { const sp = new T.SpotLight(c.color, c.intensity, 60, c.angle, c.penumbra, c.decay); sp.position.set(...c.pos); sp.target.position.set(...c.target); scene.add(sp); scene.add(sp.target); return sp; };
  const rimA = G.lights.rimA = mkSpot(L.rimA);
  const rimB = G.lights.rimB = mkSpot(L.rimB);
  const fill = G.lights.fill = mkSpot(L.fill);
  const hemi = G.lights.hemi = new T.HemisphereLight(L.hemi.sky, L.hemi.ground, L.hemi.intensity); scene.add(hemi);
  /* weak warm "ground bounce" from below (no shadows): lights only down-facing surfaces (wing undercuts, skirt/fender undersides, wheel arches) so they read as steel, not black holes */
  const bounce = G.lights.bounce = new T.DirectionalLight(0xa39682, 6); bounce.position.set(0, -8, 0.6); bounce.target.position.set(0, 1.2, 0.2); scene.add(bounce); scene.add(bounce.target);   // straight up, intensity tuned so the under-ledge wall behind the net reads mid-green (photos)
  for (const [x, z] of [[-7, -7], [7, 7]]) { const pl = new T.PointLight(L.point.color, L.point.intensity, 30, 1.6); pl.position.set(x, RHT - 4.5, z); scene.add(pl); G.fillLights.push(pl); }

  /* interior X-ray lights (enabled only in X-ray) */
  const xl = G.lights.xray = new T.PointLight(0x8fd8ff, 0, 8, 1.6); xl.position.set(0, 2.4, 0); scene.add(xl);
  const xl2 = G.lights.xray2 = new T.PointLight(0x6ab4ff, 0, 7, 1.6); xl2.position.set(0, 1.4, 2.0); scene.add(xl2);
  const xl3 = G.lights.xray3 = new T.PointLight(0xffc890, 0, 7, 1.6); xl3.position.set(0, 1.4, -2.0); scene.add(xl3);

  /* ------------------------------- dust motes -------------------------------- */
  {
    const N = 900, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = rng.range(-20, 20); pos[i * 3 + 1] = rng.range(0.2, 14); pos[i * 3 + 2] = rng.range(-22, 22); seed[i] = rng.next(); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('aSeed', new BufferAttribute(seed, 1));
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false,
      uniforms: { uTime: U.time, uTex: { value: makeSoftSprite() }, uScale: { value: 600 } },
      vertexShader: `attribute float aSeed; uniform float uTime; uniform float uScale; varying float vA;
        void main(){ vec3 p=position; p.x+=sin(uTime*.07+aSeed*40.)*1.8+sin(uTime*.19+aSeed*13.)*.4; p.y+=sin(uTime*.05+aSeed*20.)*1.2; p.z+=cos(uTime*.06+aSeed*31.)*1.8;
          vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=clamp((.03+aSeed*.05)*uScale/-mv.z,1.,6.);
          vA=(.25+.75*fract(aSeed*17.))*(.5+.5*sin(uTime*.6+aSeed*50.)); }`,
      fragmentShader: `uniform sampler2D uTex; varying float vA; void main(){ vec4 t=texture2D(uTex,gl_PointCoord); gl_FragColor=vec4(vec3(1.,.93,.8)*t.a*vA*.5,t.a*vA*.5); }`
    });
    const dust = new Points(g, m); dust.frustumCulled = false; G.group.add(dust); G.dust = dust;
  }

  /* ------------------------------ environment map ---------------------------- */
  const envScene = new Scene();
  const room = new Mesh(new BoxGeometry(60, 30, 60), new MeshBasicMaterial({ color: 0x0b0d10, side: BackSide })); room.position.y = 12; envScene.add(room);
  const soft = (w, h2, x, y, z, col, rx, ry) => { const m = new Mesh(new PlaneGeometry(w, h2), new MeshBasicMaterial({ color: col, side: DoubleSide, toneMapped: false })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); envScene.add(m); };
  soft(16, 10, 9, 20, 10, new Color(4.2, 4.1, 3.9), PI / 2 + 0.5, 0.3);
  soft(14, 4, -14, 10, -18, new Color(1.0, 1.7, 3.0), 0, 0.6);
  soft(10, 4, 18, 8, -12, new Color(2.8, 2.2, 1.7), 0, -0.9);
  soft(24, 3, 0, 24, -10, new Color(3, 3.2, 3.6), PI / 2, 0);
  soft(8, 6, -16, 6, 12, new Color(2.2, 2.4, 2.7), 0, PI / 2.5);
  const pm = new T.PMREMGenerator(renderer);
  const envRT = pm.fromScene(envScene, 0.035, 0.1, 100);
  scene.environment = envRT.texture; scene.environmentIntensity = L.env.intensity;
  pm.dispose();
  scene.fog = new T.FogExp2(0x0c0f13, 0.016);
  scene.background = new Color(0x07090b);
  return G;
}

function updateGarage(dt, t) {
  U.time.value = t;
  // shader detail follows the quality tier (APP lives in 90_main.js; same scope)
  const q = APP.quality; U.mtQ.value = q === 'low' ? 0 : q === 'medium' ? 0.5 : 1;
}

'use strict';
/* ============================================================================
   41ci_basket.js : perforated stowage basket (U-shaped: side trays from z -2.05 + rear box to z -3.50), 5 tubular rails,
   posts, brackets with chains, perforated tray floor, tarpaulin / camouflage-net roll lashed on top.        [OWNER: turret builder, prefix tu]
   SPEC E.1 + photos 065 / 2401 / 174 / T-90M_14 / T-90M_18.  Called from buildTurretDetails (41c).
   ============================================================================ */

/** perforated-sheet material (alpha-tested staggered round holes, procedural DataTexture) */
function tuMeshMaterial() {
  if (MAT.tuMesh) return 'tuMesh';
  const N = 64, data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N;
    let d = 9; for (const [cx, cy] of [[0.25, 0.25], [0.75, 0.75], [0.25, 1.25], [1.25, 0.25], [-0.25, 0.75], [0.75, -0.25], [1.25, 1.25], [-0.25, -0.25], [0.75, 1.75]]) d = Math.min(d, Math.hypot(u - cx, v - cy));
    const a = d < 0.2 ? 0 : 255, k = (j * N + i) * 4;
    data[k] = data[k + 1] = data[k + 2] = a; data[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  MAT.tuMesh = registerXray(new MeshStandardMaterial({ color: 0x464e3a, roughness: 0.9, metalness: 0.05, alphaMap: tex, alphaTest: 0.5, side: THREE.DoubleSide }), 0.85);
  return 'tuMesh';
}
function tuTarpMaterial() {
  if (MAT.tuTarp) return 'tuTarp';
  const o = { color: 0x5a5842, roughness: 0.97, metalness: 0.0 };
  if (Tex.weaveN) { o.normalMap = Tex.weaveN; o.normalScale = new Vector2(0.8, 0.8); }
  MAT.tuTarp = registerXray(new MeshStandardMaterial(o), 0.85);
  return 'tuTarp';
}

/** basket outline (plan, full loop left front -> rear -> right front), offset outward by d */
function tuBasketOutline(d = 0) {
  const T = TU, P = tuV, half = [];
  for (const z of [T.BASKET_ZF, -2.5, -2.93, -3.20]) half.push(P(-(T.ledgeX(z) + 0.03 + d), 0, z));
  const R = 0.22 + d, cz = -3.28, cx = -0.756;
  for (let k = 0; k <= 6; k++) { const a = PI + k / 6 * PI / 2; half.push(P(cx + Math.cos(a) * R, 0, cz + Math.sin(a) * R)); }
  half.push(P(0, 0, T.BASKET_ZR - d));
  return half.concat(half.slice(0, -1).reverse().map(p => P(-p.x, 0, p.z)));
}

function tuBuildBasket(b, turret) {
  const T = TU, P = tuV, mk = tuMeshMaterial(), tk = tuTarpMaterial();
  const OL = tuBasketOutline(0);
  const y0 = T.BASKET_Y0, y1 = T.BASKET_Y1, cell = 0.034;
  b.tag('tu_basket', { cn: '炮塔尾部储物篮', kind: 'bar',                // wall strip + rail frame; carried by the stays below and by the ledge flange at its front ends
    mount: [1, -1].flatMap(s => [[s * (T.ledgeX(T.BASKET_ZF) + 0.03), y0 + 0.02, T.BASKET_ZF, 0.08], [s * (T.ledgeX(-2.25) + 0.03), y1 - 0.01, -2.25, 0.08], [s * (T.ledgeX(-2.75) + 0.03), y1 - 0.01, -2.75, 0.08], [s * 0.5, y1 - 0.01, T.BASKET_ZR, 0.08]]) });
  /* ---- perforated wall strip ---- */
  {
    const pos = [], nor = [], uv = []; let s = 0;
    for (let i = 0; i < OL.length - 1; i++) {
      const a = OL[i], c = OL[i + 1], L = a.distanceTo(c);
      const n = new Vector3(c.z - a.z, 0, -(c.x - a.x)).normalize();
      const q = [[a, s, y0 + 0.02], [c, s + L, y0 + 0.02], [c, s + L, y1 - 0.015], [a, s, y1 - 0.015]];
      for (const k of [0, 1, 2, 0, 2, 3]) { const [p, u, y] = q[k]; pos.push(p.x, y, p.z); nor.push(n.x, n.y, n.z); uv.push(u / cell, y / cell); }
      s += L;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    b.add(mk, g);
  }
  /* ---- perforated tray floor of the rear box ---- */
  b.tag('tu_bfloor', { cn: '储物篮网孔底板', kind: 'sheet' });
  {
    const sh = tuShape(OL.filter(p => p.z < -2.95).map(p => [p.x, p.z]).concat([[0.98, -2.98], [-0.98, -2.98]]));
    const g = new THREE.ShapeGeometry(sh); g.rotateX(PI / 2);   // shape (x, z) -> plane y = 0
    const P_ = g.attributes.position, uv = new Float32Array(P_.count * 2);
    for (let i = 0; i < P_.count; i++) { uv[i * 2] = P_.getX(i) / cell; uv[i * 2 + 1] = P_.getZ(i) / cell; }
    g.setAttribute('uv', new BufferAttribute(uv, 2)); g.translate(0, y0 + 0.02, 0);
    b.add(mk, g);
  }
  /* ---- frame: rim tubes at the sheet edges + 5 rails outside + posts ---- */
  b.tag('tu_basket');
  const rail = (d, y, r) => { const pts = tuBasketOutline(d).map(p => [p.x, y, p.z]); b.add('paint', tubeAlong(pts, r, pts.length * 4, 8)); };
  rail(0.0, y1, 0.016); rail(0.0, y0 + 0.02, 0.014);
  for (const y of [0.68, 0.57, 0.46, 0.35, 0.25]) rail(0.11, y, 0.011);   // rail frame on pinned brackets 0.11 outboard (photos T-90M_14, 174)
  {
    const OO = tuBasketOutline(0.11); let acc = 0;
    for (let i = 0; i < OO.length; i++) {
      if (i) acc += OO[i].distanceTo(OO[i - 1]);
      if (i === 0 || i === OO.length - 1 || acc > 0.42) {
        acc = 0; const p = OO[i];
        tuRod(b, 'paint', P(p.x, 0.235, p.z), P(p.x, 0.69, p.z), 0.011, 8, false);
        const q = OL[Math.min(i, OL.length - 1)];
        for (const y of [0.30, 0.56]) {   // pinned stand-off brackets to the sheet frame
          tuRod(b, 'paint', P(q.x, y, q.z), P(p.x, y, p.z), 0.009, 6, false);
          dCyl(b, 'darkSteel', 0.004, 0.004, 0.05, (q.x + p.x) / 2, y, (q.z + p.z) / 2, 0, 0, 0, 6);
        }
      }
    }
  }
  /* ---- brackets from the shell to the top rim, with pins + short chains (photo T-90M_14) ---- */
  for (const S of [1, -1]) {
    for (const z of [-2.25, -2.75]) {
      const no = z > -2.5 ? 1 : 2; tuTagS(b, S, 'tu_bstay' + no, '储物篮*侧撑杆 ' + no, 'bar');
      const xw = T.wallX(0.52, z), xr = T.ledgeX(z) + 0.03;
      tuRod(b, 'paint', P(-xw * S, 0.52, z), P(-xr * S, 0.585, z), 0.014, 8, false);
      b.add('paint', new BoxGeometry(0.05, 0.06, 0.012), M4(-(xw + 0.01) * S, 0.52, z, 0, 0, -0.85 * S));
      dCyl(b, 'darkSteel', 0.022, 0.022, 0.05, -(xr - 0.02) * S, 0.585, z, 0, 0, 0, 10);
      for (let k = 0; k < 5; k++) b.add('darkSteel', new TorusGeometry(0.009, 0.0025, 4, 8), M4(-(xr - 0.045) * S, 0.57 - k * 0.014, z + 0.02, 0, (k % 2) * PI / 2, 0));
    }
    const xr = 0.5 * S;
    hlTagS(b, xr, 'tu_bstayB', '储物篮后撑杆(*)', 'bar', null, [[xr, 0.50, -2.955, 0.05]]);
    tuRod(b, 'paint', P(xr, 0.50, -2.955), P(xr, 0.585, T.BASKET_ZR + 0.02), 0.014, 8, false);
  }
  /* ---- tarpaulin / camouflage-net roll on top of the rear box, lashed with two straps ---- */
  b.tag('tu_tarp', { cn: '伪装篷布卷', kind: 'fabric', mount: [-0.42, 0.42].map(x => [x, y1 - 0.01, -3.17, 0.12]) });                 // lashed down by the two straps
  {
    const rng = new RNG(3301), len = 1.38, R = 0.17;   // large flat tarp bundle ~1.4 x 0.75 x 0.32 covering most of the basket top (photos 2401, T-90M_14)
    const g = new CylinderGeometry(R, R, len, 20, 10, false);
    const pp = g.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      let x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i);
      const e = Math.abs(y) / (len / 2); const taper = 1 - 0.35 * Math.pow(e, 6);
      const w = 1 + 0.06 * Math.sin(y * 9 + Math.atan2(z, x) * 3) + (rng.next() - 0.5) * 0.04;
      pp.setXYZ(i, x * taper * w * 2.2, y + (rng.next() - 0.5) * 0.01, z * taper * w * 0.95 * (z < 0 ? 0.7 : 1.0));
    }
    g.computeVertexNormals();
    const rot = new Matrix4().set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1);   // (x,y,z) -> (y, z, x): axis Y -> X, x -> z, z -> y
    b.add(tk, g, new Matrix4().makeTranslation(0.0, y1 + 0.135, -3.17).multiply(rot));
    const strapKey = tuKey('mtRope', 'rubber');
    for (const x of [-0.42, 0.42]) {
      const st = new TorusGeometry(0.175, 0.009, 4, 24); st.scale(1.0, 0.92, 2.2);
      b.add(strapKey, st, new Matrix4().makeTranslation(x, y1 + 0.135, -3.17).multiply(new Matrix4().makeRotationY(PI / 2)).multiply(new Matrix4().makeScale(2.22, 0.93, 1)));
    }
  }
  b.tag();
}
function tuShape(pts) { const s = new T.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath(); return s; }

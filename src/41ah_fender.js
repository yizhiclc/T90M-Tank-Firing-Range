'use strict';
/* ============================================================================
   41ah_fender.js : front fender boxes (detail), fender strips, left snorkel tube, front stowage boxes   [OWNER: hull builder]
   (SPEC_HULL B3 / E2; photos 2396, 2397, 2610, 2612, f34l_mod2020, a20_065)
   ============================================================================ */

/** stowage box with rounded vertical corners.  c = centre of the base, size w (x) x l (z) x h (y), tilt about x (base follows the fender slope),
    opts: {lids: n, handles: true, straps: n, panels: true, latch: 'inner'|'outer'} */
function hlStowBox(b, c, w, l, h, tilt, opts = {}) {
  const base = M4(c.x, c.y, c.z, tilt, 0, 0);
  const at = (x, y, z) => new Vector3(x, y, z).applyMatrix4(base);
  const put = (key, g, x, y, z, rx = 0, ry = 0, rz = 0, o) => b.add(key, g, base.clone().multiply(M4(x, y, z, rx, ry, rz)), o);
  const body = hlRBox(w, l, h - 0.03, 0.045, 0.006, 3); body.rotateX(-PI / 2);
  put('paint', body, 0, (h - 0.03) / 2, 0);
  const lidH = 0.035, lid = hlRBox(w + 0.012, l + 0.012, lidH, 0.05, 0.008, 3); lid.rotateX(-PI / 2);
  const nL = opts.lids || 1;
  if (nL === 1) put('paint', lid, 0, h - lidH / 2 + 0.002, 0);
  else {
    const seg = (l + 0.012) / nL;
    for (let i = 0; i < nL; i++) {
      const g = hlRBox(w + 0.012, seg - 0.008, lidH, 0.03, 0.006, 2); g.rotateX(-PI / 2);
      put('paint', g, 0, h - lidH / 2 + 0.002, -l / 2 - 0.006 + seg * (i + 0.5));
    }
  }
  // hinge knuckles along the inner top edge, latches on the outer side
  const sIn = opts.innerSign || -1;
  for (let i = 0; i < Math.max(2, nL * 2); i++) {
    const zz = -l / 2 + (i + 0.5) * l / Math.max(2, nL * 2);
    put('paint', new CylinderGeometry(0.012, 0.012, 0.07, 8), sIn * (w / 2 + 0.008), h - 0.012, zz, PI / 2, 0, 0);
    put('paint', new BoxGeometry(0.016, 0.05, 0.05), -sIn * (w / 2 + 0.006), h - 0.045, zz);         // latch clasp
    put('steel', new CylinderGeometry(0.005, 0.005, 0.04, 6), -sIn * (w / 2 + 0.016), h - 0.04, zz, PI / 2, 0, 0);
  }
  if (opts.handles !== false) for (let i = 0; i < nL; i++) {
    const zz = -l / 2 + (i + 0.5) * l / nL;
    const p = at(-sIn * (w / 2 - 0.09), h + 0.006, zz);
    hlHandle(b, 'paint', p, new Vector3(0, 0, 1).applyAxisAngle(new Vector3(1, 0, 0), tilt), new Vector3(0, 1, 0).applyAxisAngle(new Vector3(1, 0, 0), tilt), 0.12, 0.028, 0.006);
  }
  // embossed (pressed) stiffening panels on the long side walls
  if (opts.panels !== false) for (const sx of [-1, 1]) {
    const np = Math.max(1, Math.round(l / 0.45));
    for (let i = 0; i < np; i++) {
      const zz = -l / 2 + (i + 0.5) * l / np;
      put('paint', new BoxGeometry(0.008, h * 0.55, l / np - 0.09), sx * (w / 2 + 0.002), h * 0.45, zz);
    }
  }
  for (let i = 0; i < (opts.straps || 0); i++) {      // steel lashing straps over the box
    const zz = -l / 2 + (i + 1) * l / ((opts.straps || 0) + 1);
    put('paint', new BoxGeometry(w + 0.03, 0.006, 0.04), 0, h + 0.006, zz);
    for (const sx of [-1, 1]) put('paint', new BoxGeometry(0.006, h + 0.01, 0.04), sx * (w / 2 + 0.013), h / 2, zz);
    put('darkSteel', new BoxGeometry(0.02, 0.05, 0.05), -sIn * (w / 2 + 0.02), h * 0.55, zz);       // buckle
  }
}

function hlBuildFenders(b) {
  const V = (x, y, z) => new Vector3(x, y, z);
  for (const sg of [1, -1]) {
    const F = HL_FB, Q = (k, dx = 0, dy = 0, dz = 0) => V(sg * (F[k][0] + dx), F[k][1] + dy, F[k][2] + dz), sd = sg > 0 ? 'L' : 'R';

    /* breakable attachment "front fender corner": its walls are the hl_fb* plates, everything added here (lip, corner sheet, ribs, rivets, covers, hooks) sits on them */
    hlTagS(b, sg, 'hl_fendC', '*前翼子板(前角)', 'sheet', ['f', 'bv', 't', 'ch', 'ow', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'iw'].map(k => 'hl_fb' + k + '_*'),
      ['crest', 'glI', 'G', 'E', 'I'].map(k => [...Q(k).toArray(), 0.05]));                     // welded along the glacis edge, bolted to the rear fender piece
    /* --- rolled lip: the face plate curls under along the bottom edge (r 0.06, underside y ~0.81; photos 2396 / cc0_19).
           Full curl along the front face only: past x 1.50 it tapers to a thin bead, because the track wraps the idler up inside
           the box right behind the corner and the outer wall (x 1.78) is only 1.4 cm outside the end-connector nuts. --- */
    {
      const path = [[0.955, 0.87, 3.33], [1.20, 0.87, 3.33], [1.50, 0.87, 3.33], [1.62, 0.87, 3.308], [1.72, 0.87, 3.29], [1.755, 0.867, 3.243], [1.78, 0.865, 3.21],
        [1.78, 0.864, 3.05], [1.78, 0.862, 2.80], [1.78, 0.86, 2.57]].map(([x, y, z]) => V(sg * x, y, z));
      const prof = []; for (let k = 0; k <= 10; k++) { const a = RD(90 - k * 22); prof.push([-0.05 + 0.058 * Math.cos(a), 0.058 * Math.sin(a) - 0.004]); }
      const taper = (f, p) => { const t = Math.min(1, Math.max(0, (Math.abs(p.x) - 1.50) / 0.20)); return 1 - 0.9 * t * t * (3 - 2 * t); };
      b.add('paint', hlSweep(path, prof, V(sg * 1.25, 0.87, 2.86), 64, taper), null);
    }
    /* --- bent front-outer corner (smooth sheet over the ballistic facets c1..c6) --- */
    b.add('paint', hlFenderCorner(sg), null, { faceKind: 0 });
    // crease rib (front face / bevel), rib along the top-front edge
    hlTube(b, 'paint', [Q('Cc', 0.004, 0, 0.006), Q('Lc', 0, 0, 0.006)].map(p => [p.x, p.y, p.z]), 0.009, 6, 8);
    hlTube(b, 'paint', [Q('Ct', 0.004, 0.005, 0.003), Q('Lt', -0.02, 0.005, 0.003)].map(p => [p.x, p.y, p.z]), 0.008, 6, 6);
    const bN = V(0, 0.68, 0.73).normalize();
    for (let i = 0; i < 5; i++) { const t = (i + 0.5) / 5; const p = Q('Ct').lerp(Q('Lt'), t).lerp(Q('Cc').lerp(Q('Lc'), t), 0.5); hlBolt(b, p, bN, 0.011, 0.008); }

    /* --- box top: transverse stiffener ribs, square access plate with 4 bolts --- */
    const tA = 0.19, topN = V(0, Math.cos(tA), Math.sin(tA)), topY = (z) => 1.12 + (3.13 - z) * (0.11 / 0.57);
    for (const z of [2.98, 2.74]) dBox(b, 'paint', 0.50, 0.018, 0.03, sg * 1.23, topY(z) + 0.009, z, -tA, 0, 0);
    dBox(b, 'paint', 0.20, 0.012, 0.18, sg * 1.20, topY(2.86) + 0.006, 2.86, -tA, 0, 0);
    for (const dx of [-0.08, 0.08]) for (const dz of [-0.07, 0.07]) hlBolt(b, V(sg * (1.20 + dx), topY(2.86 + dz) + 0.012, 2.86 + dz), topN, 0.009, 0.006);
    for (const x of [1.02, 1.12, 1.33, 1.42]) hlBolt(b, V(sg * x, topY(2.62) + 0.002, 2.62), topN, 0.011, 0.008);
    b.tag();                                                                                     // weld bead on the glacis
    hlTube(b, 'paint', [[sg * 0.958, hlGlY(2.56) + 0.004, 2.56], [sg * 0.958, 0.855, 2.884]], 0.008, 5, 4);
    b.tag('hl_fendC' + sd);

    /* --- outer wall (x 1.78): two rivet rows + small square access plate (photos 2396 / f34l_mod2020) --- */
    const owX = () => 1.78, owTop = (z) => 1.105 + (3.02 - z) * (0.095 / 0.46);
    const owN = V(sg, 0, 0);
    for (const y of [0.93, 1.05]) for (let i = 0; i < 6; i++) {
      const z = 2.61 + i * 0.075; if (y > owTop(z) - 0.03) continue;
      b.add('paint', new SphereGeometry(0.009, 6, 4), M4(sg * (owX(z) + 0.004), y, z));
    }
    dBox(b, 'paint', 0.01, 0.10, 0.13, sg * (owX(2.70) + 0.005), 0.99, 2.70);
    for (const dy of [-0.035, 0.035]) for (const dz of [-0.05, 0.05]) hlBolt(b, V(sg * (owX(2.70 + dz) + 0.01), 0.99 + dy, 2.70 + dz), owN, 0.007, 0.005);
    for (const z of [2.66, 2.80, 2.94]) {                                                        // net / tarp hooks along the chamfer edge
      const p = V(sg * (owX(z) + 0.004), owTop(z) + 0.01, z);
      hlHandle(b, 'paint', p, V(0, 0, 1), V(sg, 0.3, 0), 0.05, 0.03, 0.005);
    }

    /* --- rear fender piece (z 2.56 -> 1.62): bolt line along the glacis edge --- */
    hlTagS(b, sg, 'hl_fendB', '*前翼子板(后段)', 'sheet', ['hl_fr_top_*', 'hl_fr_ch_*', 'hl_fr_in_*', 'hl_fr_out_*']);
    for (let i = 0; i < 5; i++) { const z = 2.45 - i * 0.18; hlBolt(b, V(sg * 1.0, hlFendTopY(z) + 0.004, z), V(0, 1, 0.11).normalize(), 0.009, 0.006); }

    /* --- fender strips: paired hinge bolts every 0.5 m, edge bead --- */
    hlTagS(b, sg, 'hl_strip', '*侧翼子板', 'sheet', ['hl_strip_*']);
    for (let z = 1.45; z > -3.30; z -= 0.5) for (const dz of [-0.035, 0.035]) hlBolt(b, V(sg * 1.625, HL.Y_STRIP, z + dz), V(0, 1, 0), 0.011, 0.008);
    hlTube(b, 'paint', [[sg * 1.662, HL.Y_STRIP - 0.004, 1.60], [sg * 1.662, HL.Y_STRIP - 0.004, -3.34]], 0.008, 5, 4);
    // grab handles on the roof edge
    for (const z of [0.95, -0.55]) {
      const no = z > 0 ? 1 : 2; hlTagS(b, sg, 'hl_grip' + no, '*侧车体扶手 ' + no, 'bar');
      hlHandle(b, 'paint', V(sg * 1.455, 1.38, z), V(0, 0, 1), V(0, 1, 0), 0.20, 0.05, 0.009);
    }
    b.tag();
    /* attachments that are nothing but plates: track guard under the sponson, closing plates at the rear end of the sponson */
    attDef('hl_spfl' + sd, { cn: (sg > 0 ? '左' : '右') + '履带上方挡泥板', kind: 'sheet', solids: ['hl_spfl_' + sd] });
    attDef('hl_rcap' + sd, { cn: (sg > 0 ? '左' : '右') + '后翼子板封板', kind: 'sheet', solids: ['hl_rear_sp' + sd, 'hl_rear_sq' + sd] });
  }

  /* --- LEFT fender: long OPVT snorkel / fording-pipe case, 2 sections + 3 clamps (photo 2397) --- */
  {
    const x = 1.565, y = 1.47, r = 0.135;            // 0.03 inboard (turret net clearance, review O8)
    const sec = (z0, z1, cap0, cap1) => {
      const L = z0 - z1, g = new CylinderGeometry(r, r, L, 28, 1, true);
      b.add(hlMat('mtSleeve', 'paint'), g, M4(x, y, (z0 + z1) / 2, PI / 2, 0, 0));
      for (const [z, sgn, cap] of [[z0, 1, cap0], [z1, -1, cap1]]) {
        b.add('paint', new CylinderGeometry(r + 0.012, r + 0.012, 0.03, 28), M4(x, y, z - sgn * 0.015, PI / 2, 0, 0));
        if (cap) b.add('paint', lathe([[0, 0], [r + 0.004, 0.0], [r - 0.01, 0.012], [r * 0.6, 0.022], [0, 0.025]], 28), M4(x, y, z, sgn * PI / 2, 0, 0));
      }
    };
    b.tag('hl_snork1', { cn: '潜渡通气管箱(前段)', kind: 'tube' }); sec(2.36, 1.11, true, false);
    b.tag('hl_snork2', { cn: '潜渡通气管箱(后段)', kind: 'tube' }); sec(1.09, -0.76, false, true);                      // the coupling stays on the rear section and closes its front end
    b.add('paint', new CylinderGeometry(r + 0.02, r + 0.02, 0.05, 28), M4(x, y, 1.10, PI / 2, 0, 0));                 // joint coupling
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; hlBolt(b, V(x + Math.cos(a) * (r + 0.02), y + Math.sin(a) * (r + 0.02), 1.10), V(Math.cos(a), Math.sin(a), 0), 0.007, 0.006); }
    for (const z of [2.10, 0.55, -0.50]) {                                                                              // clamp straps + cradles
      const no = z > 1 ? 1 : z > 0 ? 2 : 3; b.tag('hl_snorkC' + no, { cn: '通气管箱卡箍 ' + no, kind: 'sheet', mount: [[x, z > 1.62 ? hlFendTopY(z) : HL.Y_STRIP, z, 0.14]] });
      b.add('paint', new TorusGeometry(r + 0.006, 0.008, 5, 28), M4(x, y, z));
      const yb = z > 1.62 ? hlFendTopY(z) : HL.Y_STRIP;
      dBox(b, 'paint', 0.20, y - r - yb + 0.02, 0.05, x, (y - r + yb) / 2, z);
      dBox(b, 'paint', 0.24, 0.012, 0.09, x, yb + 0.006, z);
      dBox(b, 'darkSteel', 0.03, 0.04, 0.03, x - r - 0.012, y, z);
    }
    b.tag();
  }

  /* --- front stowage boxes beside the glacis (L: 2-strap lidded box, R: 3-lid box), base follows the fender slope --- */
  const tilt = Math.atan2(hlFendTopY(1.62) - hlFendTopY(2.56), 2.56 - 1.62);
  b.tag('hl_boxFL', { cn: '左前储物箱', kind: 'box' });
  { const zc = 1.785, yb = hlFendTopY(zc) + 0.012; hlStowBox(b, V(1.245, yb, zc), 0.36, 0.95, 0.20, tilt, { lids: 1, straps: 2, innerSign: -1 }); }
  b.tag('hl_boxFR', { cn: '右前储物箱', kind: 'box' });
  { const zc = 1.69, yb = hlFendTopY(zc) + 0.012; hlStowBox(b, V(-1.355, yb, zc), 0.44, 1.14, 0.21, tilt, { lids: 3, straps: 0, innerSign: 1 }); }
  b.tag();
}

/** sweep a 2D profile [[u (outward), v (up)]] along a path of Vector3 (smoothed); 'centre' decides which side is outward;
    optional scale(f, p) -> size factor of the profile at path fraction f / point p */
function hlSweep(path, prof, centre, n = 40, scale = null) {
  const pts = new CatmullRomCurve3(path, false, 'catmullrom', 0.3).getSpacedPoints(n), up = new Vector3(0, 1, 0);
  const pos = [], idx = [], m = prof.length;
  pts.forEach((p, i) => {
    const t = pts[Math.min(n, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
    const o = new Vector3().crossVectors(t, up).normalize();
    if (o.dot(p.clone().sub(centre)) < 0) o.negate();
    const s = scale ? scale(i / n, p) : 1;
    for (const [u, v] of prof) { const q = p.clone().addScaledVector(o, u * s).addScaledVector(up, v * s); pos.push(q.x, q.y, q.z); }
  });
  for (let i = 0; i < n; i++) for (let k = 0; k < m - 1; k++) { const a = i * m + k, b2 = a + m; idx.push(a, b2, a + 1, a + 1, b2, b2 + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // make the outward side face out: test the middle vertex of the profile
  const k = (n >> 1) * m + (m >> 1), nr = new Vector3().fromBufferAttribute(g.attributes.normal, k), pv = new Vector3().fromBufferAttribute(g.attributes.position, k);
  const pc = pts[n >> 1];
  if (nr.dot(pv.clone().sub(pc)) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  return g;
}
/** smooth-shaded sheet over the 6 ballistic corner facets of the front fender box (no weld-seam streaks) */
function hlFenderCorner(sg) {
  const F = HL_FB, keys = ['L', 'K', 'Kc', 'J', 'H', 'Lc', 'Lt'], ix = {};
  const pos = []; keys.forEach((k, i) => { ix[k] = i; pos.push(sg * F[k][0], F[k][1], F[k][2]); });
  const tris = [['L', 'K', 'Kc'], ['L', 'Kc', 'Lc'], ['K', 'J', 'Kc'], ['Kc', 'J', 'H'], ['Lc', 'Kc', 'Lt'], ['Kc', 'H', 'Lt']];
  const P = (k) => new Vector3(sg * F[k][0], F[k][1], F[k][2]), cen = new Vector3(sg * 1.3, 0.9, 2.85), idx = [];
  for (const [a, b2, c] of tris) {
    const n = new Vector3().crossVectors(P(b2).clone().sub(P(a)), P(c).clone().sub(P(a)));
    if (n.dot(P(a).clone().sub(cen)) < 0) idx.push(ix[a], ix[c], ix[b2]); else idx.push(ix[a], ix[b2], ix[c]);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  return g;
}

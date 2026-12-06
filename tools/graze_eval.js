return (async () => {
  // random steep (55-86 deg obliquity) shots at random outer faces of hull / turret plates and fittings; statistics of the shot bores
  const A = ARMORLAB, T3 = A.THREE, R = A.REPLAY, N = window.__N || 150; A.DG.audit = true; Object.assign(A.DG, window.__FLAGS || {});
  let s = window.__SEED || 12345; const rng = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const perp = (n) => { const a = Math.abs(n.y) < 0.9 ? new T3.Vector3(0, 1, 0) : new T3.Vector3(1, 0, 0); const u = new T3.Vector3().crossVectors(a, n).normalize(); return [u, new T3.Vector3().crossVectors(n, u).normalize()]; };
  const sols = A.TANK.solids.filter(S => (S.part === 'turret' || S.part === 'hull') && S.kind === 'armor' && !S.era && S.group !== 'internal' && S.faces.length && !S.skirt);
  const out = { shots: 0, pen: 0, bores: 0, cut: 0, mesh: 0, fitCut: 0, liner0: 0, lowCover: [], cover: [], foot: [], errs: [], warn: [], gaps: [], gapList: [] };
  const W = []; const ow = console.warn; console.warn = (...a) => { W.push(a.join(' ').slice(0, 200)); };
  const t0 = performance.now();
  for (let i = 0; i < N; i++) {
    A.afRepair();
    const S = sols[Math.floor(rng() * sols.length)], part = S.partObj; part.updateWorldMatrix(true, false);
    const f = S.faces[Math.floor(rng() * S.faces.length)], pl = S.planes[f.plane], P = f.poly; if (P.length < 3) { i--; continue; }
    const k = 1 + Math.floor(rng() * (P.length - 2)); let a = rng(), b = rng(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
    const pl0 = P[0].clone().multiplyScalar(1 - a - b).addScaledVector(P[k], a).addScaledVector(P[k + 1], b);
    const pw = pl0.clone().applyMatrix4(part.matrixWorld), nw = pl.n.clone().transformDirection(part.matrixWorld).normalize();
    const th = (55 + rng() * 31) * Math.PI / 180, ph = rng() * Math.PI * 2, [u, v] = perp(nw), t = u.clone().multiplyScalar(Math.cos(ph)).addScaledVector(v, Math.sin(ph));
    const d = nw.clone().multiplyScalar(-Math.cos(th)).addScaledVector(t, Math.sin(th)).normalize();
    if (d.y > 0.25) { i--; continue; }                                   // (from under the floor)
    const o = pw.clone().addScaledVector(d, -14);
    A.selectShell([0, 2, 3, 4, 7][Math.floor(rng() * 5)]); A.APP.range = 500;
    try { A.fireShot(o, d, { seed: 1000 + i }); R.playing = false; A.showAftermath(); for (let q = 0; q < 6; q++) A.afUpdate(0.05); } catch (e) { out.errs.push(i + ': ' + (e && e.message)); try { A.closeReplay(); } catch (e2) {} continue; }
    out.shots++;
    const rep = R.rep, dg = rep && rep._dg; if (rep && /pen|kill/.test(rep.outcome)) out.pen++;
    if (dg) for (const B of dg.bores) {
      out.bores++; const Q = B.P; if (Q.mode === 'cut') out.cut++; else out.mesh++;
      out.foot.push(B.sq / Math.max(Q.cosIn, 1e-3)); if (Q.mode === 'mesh' && Q.cosIn < 0.36) (out.ml = out.ml || []).push(Q.S.id + ' cos' + Q.cosIn.toFixed(2) + ' #' + i);
      if (Q.mode === 'cut' && !(B.att && A.BR.wreckedAtt && A.BR.wreckedAtt.has(B.att))) {      // (only bores that are drawn: a wrecked fitting shows its hole itself)
        if (Q.S.noVisual && !Q.S.mesh && !Q.rd) out.fitCut++;
        if (!B.liner) out.liner0++;
        out.cover.push(B.cover || 0); out.gaps.push(B.gaps || 0); if ((B.gaps || 0) > 0.05) out.gapList.push(Q.S.id + ' cos' + Q.cosIn.toFixed(2) + ' gap' + (B.gaps || 0).toFixed(2) + ' #' + i);
        if ((B.cover || 0) < 0.85) out.lowCover.push(Q.S.id + ' cos' + Q.cosIn.toFixed(2) + ' sq' + B.sq.toFixed(2) + ' cov' + (B.cover || 0).toFixed(2) + ' #' + i);
      }
    }
    try { A.closeReplay(); } catch (e) { out.errs.push('close ' + i + ': ' + e.message); }
  }
  console.warn = ow;
  const q = (arr, p) => { if (!arr.length) return '-'; const a = arr.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(2); };
  console.error('SWEEP ' + JSON.stringify({ shots: out.shots, pen: out.pen, bores: out.bores, cut: out.cut, mesh: out.mesh, fitCut: out.fitCut, liner0: out.liner0,
    footP50: q(out.foot, 0.5), footP95: q(out.foot, 0.95), footMax: q(out.foot, 1), coverP10: q(out.cover, 0.1), coverP50: q(out.cover, 0.5), gapP50: q(out.gaps, 0.5), gapP90: q(out.gaps, 0.9), gapMax: q(out.gaps, 1), gapBores: out.gapList.length, flags: window.__FLAGS || {}, low: out.lowCover.length, errs: out.errs, warns: W.length, s: ((performance.now() - t0) / 1000).toFixed(1) }) +
    '\nMESHLOW ' + (out.ml || []).join(' | ') + '\nGAP ' + out.gapList.slice(0, 40).join(' | ') +'\nWARN ' + W.slice(0, 8).join(' | ') + '\nWHY ' + JSON.stringify(A.DG.why));
})()

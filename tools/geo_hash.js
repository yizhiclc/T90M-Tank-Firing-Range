// prints one line per exterior mesh: name, vertex count, hash of its positions.  Compare two builds to prove that a refactoring did not change the model.
(() => {
  const out = [];
  ARMORLAB.TANK.root.traverse(o => {
    if (!o.isMesh || !o.geometry) return; const a = o.geometry.attributes.position; if (!a) return; let h = 2166136261 >>> 0; const P = a.array;
    const I = new Int32Array(P.length); for (let i = 0; i < P.length; i++) I[i] = Math.round(P[i] * 1e5);
    for (let i = 0; i < I.length; i++) { h ^= I[i] & 0xffff; h = Math.imul(h, 16777619) >>> 0; h ^= I[i] >>> 16; h = Math.imul(h, 16777619) >>> 0; }
    out.push(((o.parent && o.parent.name) || '') + '/' + (o.name || '') + ' n' + a.count + ' #' + h.toString(16));
  });
  console.error('GEOHASH ' + out.length + '\n' + out.join('\n'));
})()

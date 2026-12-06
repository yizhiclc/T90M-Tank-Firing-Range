'use strict';
/* ============================================================================
   41e_equip_build.js : TURRET ROOF EQUIPMENT (dispatcher + shared constants)   [OWNER: gun + equipment builder, prefix gq]
   Contract: function buildTurretEquipment(b, turret)   (TURRET frame: origin = ring centre on the ring plane, +X = vehicle LEFT, +Z = gun)
   Items (SPEC_TURRET C1...C18, MASTER scope 'gunequip'):
     41ea_sights.js : Sosna-U (C1), gunner's hatch (C2), periscope ring, commander cupola + vision blocks (C3), PNK-6 (C4), oval hatch (C7),
                      left-front sensor post (C12), small roof caps
     41eb_rws.js    : remote weapon station UDP T05BV-1 with 12.7 mm Kord (C11)
     41ec_misc.js   : smoke-grenade banks 902B (C6), meteo mast (C8), whip antenna (C9), second pole (C10), stowage box (C15),
                      beak-top lid box (B.3), coax PKT port (B.1)
   Heights are NOMINAL (spec) values; gqSeat() refines them with the real shell only when the shell agrees within +-0.08 m.
   ============================================================================ */
const gqRwsYaw = 0;                 // RWS slew (deg), 0 = Kord pointing forward
const gqR = {                       // nominal datums (turret frame, metres)
  roof: 0.60, roofFront: 0.57,
  sosna: [0.65, -0.275], gunnerHatch: [0.48, -0.83], periRing: [0.585, 0.11], cupola: [-0.71, -0.68], pnk: [-0.70, -0.25],
  oval: [0.0, -1.22], post: [0.93, -0.92], mast: [0.35, -1.43], whip: [0.58, -1.94], pole: [-0.60, -2.70],
  rws: [-0.45, -1.80], box: [-0.92, -2.41], boxY: 0.69, smoke: 1.0
};

/** top of the real turret shell at (x, z), ignoring my own equipment solids; null when unknown */
function gqShellY(x, z) {
  if (typeof TANK === 'undefined' || !TANK.solids) return null;
  const o = new Vector3(x, 4, z), d = new Vector3(0, -1, 0); let best = null;
  for (const s of TANK.solids) {
    if (s.part !== 'turret' || s.era || s.kind === 'soft' || s.group === 'internal' || (s.id && s.id.startsWith('gq'))) continue;
    const r = s.rayLocal(o, d); if (r && (!best || r.t0 < best)) best = r.t0;
  }
  return best === null ? null : 4 - best;
}
/** seat height: nominal unless the real shell is within +-0.08 m of it (then the shell wins) */
function gqSeat(x, z, nominal) {
  const y = gqShellY(x, z);
  return (y !== null && Math.abs(y - nominal) <= 0.08) ? y : nominal;
}
/** batch wrapper that places everything in a local frame M (Matrix4) */
function gqLocal(b, M) {
  const I = new Matrix4();
  const L = {
    M,
    add: (key, geo, m, opts) => { b.add(key, geo, M.clone().multiply(m || I), opts); return L; },
    box: (key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, opts) => L.add(key, new BoxGeometry(w, h, d), M4(x, y, z, rx, ry, rz), opts),
    bev: (key, w, h, d, c, x, y, z, rx = 0, ry = 0, rz = 0, opts) => L.add(key, gqBevBox(w, h, d, c), M4(x, y, z, rx, ry, rz), opts),
    cyl: (key, rt, rb, h, x, y, z, rx = 0, ry = 0, rz = 0, seg = 16, opts) => L.add(key, new CylinderGeometry(rt, rb, h, seg), M4(x, y, z, rx, ry, rz), opts),
    tor: (key, R, r, x, y, z, rx = 0, ry = 0, rz = 0, seg = 24, rs = 6) => L.add(key, new TorusGeometry(R, r, rs, seg), M4(x, y, z, rx, ry, rz)),
    bolt: (p, n, s = 1, key = 'darkSteel') => { const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...n).normalize()); return L.add(key, gqBoltGeo(), new Matrix4().compose(new Vector3(...p), q, new Vector3(s, s, s))); },
    cylAB: (key, A, B, r0, r1 = r0, seg = 10) => {
      const a = new Vector3(...A), c = new Vector3(...B), dd = c.clone().sub(a), Ln = dd.length();
      const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dd.normalize());
      return L.add(key, new CylinderGeometry(r1, r0, Ln, seg), new Matrix4().compose(a.clone().add(c).multiplyScalar(0.5), q, new Vector3(1, 1, 1)));
    },
    tube: (key, pts, r, seg = 24, rs = 6) => L.add(key, tubeAlong(pts, r, seg, rs), null),
    sub: (m) => gqLocal(b, M.clone().multiply(m))
  };
  return L;
}
/** coil spring (helix tube) between two heights along local Y */
function gqSpringGeo(R, r, h, turns = 8) {
  const pts = []; const n = turns * 10;
  for (let i = 0; i <= n; i++) { const a = i / 10 * TAU; pts.push([Math.cos(a) * R, i / n * h, Math.sin(a) * R]); }
  return tubeAlong(pts, r, n, 4);
}

function buildTurretEquipment(b, turret) {
  gqMats();
  const bq = new Batch();                      // own batch -> separate meshes 'gqEquip:*' (triangle accounting, debugging)
  gqBuildSights(bq, turret);
  gqBuildRws(bq, turret);
  gqBuildMisc(bq, turret);
  bq.build(turret, { name: 'gqEquip' });
}

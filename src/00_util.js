'use strict';
/* ============================================================================
   ARMOR LAB  -  00_util.js : shared aliases, math helpers, RNG, DOM helpers
   ============================================================================ */
const T = THREE;
const {
  Vector3, Vector2, Vector4, Matrix4, Matrix3, Quaternion, Euler, Color, Object3D, Group, Mesh, InstancedMesh,
  Points, Line, LineSegments, BufferGeometry, BufferAttribute, Float32BufferAttribute,
  InstancedBufferGeometry, InstancedBufferAttribute,
  BoxGeometry, CylinderGeometry, SphereGeometry, PlaneGeometry, TorusGeometry, ConeGeometry, LatheGeometry,
  RingGeometry, CircleGeometry, TubeGeometry, CapsuleGeometry,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShaderMaterial, LineBasicMaterial,
  DataTexture, CanvasTexture, CatmullRomCurve3, Box3, Ray, Raycaster, MathUtils,
  Scene, PerspectiveCamera, OrthographicCamera, WebGLRenderer, WebGLRenderTarget,
  AdditiveBlending, NormalBlending, DoubleSide, FrontSide, BackSide
} = THREE;

const PI = Math.PI, TAU = PI * 2, DEG = PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const saturate = x => clamp(x, 0, 1);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeInOut = t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const easeInCubic = t => t * t * t;
const fmt = (x, d = 0) => (isFinite(x) ? x.toFixed(d) : '—');
const v3 = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

/* ---- seeded RNG ---- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
class RNG {
  constructor(seed = 1) { this.seed = seed >>> 0; this.f = mulberry32(this.seed); }
  next() { return this.f(); }
  range(a, b) { return a + (b - a) * this.f(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.f() * arr.length) % arr.length]; }
  gauss() { let u = 0; while (u === 0) u = this.f(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * this.f()); }
  chance(p) { return this.f() < p; }
}

/* ---- vector helpers ---- */
function perpBasis(dir) {
  const a = Math.abs(dir.y) < 0.99 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u = new Vector3().crossVectors(a, dir).normalize();
  const v = new Vector3().crossVectors(dir, u).normalize();
  return [u, v];
}
/** random unit vector in a cone around dir (half angle in radians); power<1 biases toward the rim, >1 toward the axis */
function coneDir(dir, halfAngle, rng, power = 1) {
  const [u, v] = perpBasis(dir);
  const ang = halfAngle * Math.pow(rng.next(), 0.5 * power);
  const az = rng.range(0, TAU);
  return dir.clone().multiplyScalar(Math.cos(ang))
    .addScaledVector(u, Math.sin(ang) * Math.cos(az))
    .addScaledVector(v, Math.sin(ang) * Math.sin(az)).normalize();
}
function randomUnit(rng) {
  const z = rng.range(-1, 1), a = rng.range(0, TAU), r = Math.sqrt(1 - z * z);
  return new Vector3(r * Math.cos(a), z, r * Math.sin(a));
}
function reflectVec(d, n) { return d.clone().addScaledVector(n, -2 * d.dot(n)); }
function rotateToward(dir, target, ang) {
  const axis = new Vector3().crossVectors(dir, target);
  if (axis.lengthSq() < 1e-12) return dir.clone();
  axis.normalize();
  return dir.clone().applyAxisAngle(axis, ang).normalize();
}
function quatFromDir(dir, up = new Vector3(0, 1, 0)) {
  // Quaternion that maps +Z to dir
  const q = new Quaternion();
  q.setFromUnitVectors(new Vector3(0, 0, 1), dir.clone().normalize());
  return q;
}
function dampAngle(cur, target, lambda, dt) { return lerp(cur, target, 1 - Math.exp(-lambda * dt)); }

/* ---- CPU value noise (for placement jitter etc.) ---- */
function hash2(x, y) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}
function fbm2(x, y, oct = 4) { let s = 0, a = .5, n = 0; for (let i = 0; i < oct; i++) { s += a * vnoise2(x, y); n += a; x *= 2; y *= 2; a *= .5; } return s / n; }

/* ---- DOM helpers ---- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
function makeCanvas(w, h2) { const c = document.createElement('canvas'); c.width = w; c.height = h2 || w; return c; }

/* ---- tiny event bus ---- */
const Bus = {
  _m: {},
  on(n, f) { (this._m[n] = this._m[n] || []).push(f); return f; },
  emit(n, ...a) { (this._m[n] || []).forEach(f => f(...a)); }
};

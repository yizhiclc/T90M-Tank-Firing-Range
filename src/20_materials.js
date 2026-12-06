'use strict';
/* ============================================================================
   20_materials.js : PBR materials + shader patches                      [OWNER: materials specialist]
     - paint material : box-projected paint albedo, edge wear, weld seams, zimmerit, anti-skid grit,
                        dust / mud / rain streaks, fake AO, armor analysis overlay, X-ray
     - metal family   : steel / darkSteel / track / gunBlue / rustSteel / mtSleeve / rubber with world-space
                        mud, dust, rust, polish and a procedural micro-bump (works on instanced meshes)
     - Relikt ERA     : sand-coated dark-grey cover plates, painted frames
     - coated glass   : MAT.glass / MAT.mtLens / MAT.mtHeadGlass (view-dependent anti-reflection coating)
     - module materials with rim-light (internal modules in X-ray mode)
   New MAT keys (see report):  mtSleeve mtLens mtHeadGlass mtCable mtRope   (+ aFace codes 4 = non-slip patch, 5 = cast paint, see PAINT_FS_MAP)
   ============================================================================ */
const U = {
  xray: { value: 0 }, time: { value: 0 }, xrScan: { value: new Vector2(1e4, 0) }, xrC: { value: new Vector3() },     // impact wave through the X-ray hologram (71_scifi_fx.js): xrScan = (radius m, strength), xrC = its centre, the first impact, in VIEW space
  ovMode: { value: 0 }, ovPen: { value: 150 }, ovCal: { value: 88 }, ovNorm: { value: 5 },
  ovR0: { value: 55 }, ovR1: { value: 72 }, ovType: { value: 0 }, ovDive: { value: 0 }, pigCap: { value: new Array(27).fill(0) },     // pigCap: 60_ballistics.js PIG_CAP (mm per 100 m/s of normal speed)
  zim: { value: 0 }, wear: { value: 1 }, dirt: { value: 1 }, bump: { value: 1 },
  burn: { value: 0 },                                     // 0..1 scorched paint (soot / char) on the whole vehicle; raised by 73_aftermath.js while it burns
  dgHeat: { value: 0 },                                   // 0..1 glow of the torn steel inside fresh shot holes (aFace 6, 74_damage_geo.js)
  bore: { value: Array.from({ length: 80 }, () => new Vector4()) },     // shot bores cut through every surface (5 vec4 per bore, see BORE_GLSL); filled by 74_damage_geo.js (world space)
  boreN: { value: 0 },
  noise: { value: null },
  // --- materials specialist: preset dependent shading parameters (set by applyPaint) ---
  mtDust: { value: new Vector3(0.27, 0.235, 0.17) },     // linear colour of the dust layer
  mtRough: { value: 0 },                                  // paint roughness offset (chalky + / glossy -)
  mtEraCover: { value: 0 },                               // 0 = grey sand coating, 1 = cover painted in the camouflage colour
  mtSnow: { value: 0 },                                   // snow cover on up-facing surfaces
  mtPaintCol: { value: new Vector3(0.08, 0.10, 0.05) },  // linear base colour of the preset (for parts that are not box mapped)
  mtGrit: { value: null },                                // anti-skid grain normal map (Tex.gritN)
  mtQ: { value: 1 }                                       // shader detail level 0 (low) .. 1 (high), driven by APP.quality in updateGarage()
};
const MAT = {};
const xrayMats = [];           // exterior materials that fade to hologram in X-ray mode
const moduleMats = [];         // internal module materials

function nTex(tex, rep) { const t = tex.clone(); t.repeat.set(rep, rep); t.wrapS = t.wrapT = T.RepeatWrapping; t.needsUpdate = true; return t; }

const GL_SSTEP = `float sstep(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}`;

/* hologram: fresnel rim, screen scanlines that crawl slowly, a faint flicker, and the impact wave (a bright spherical shell of radius uXrScan.x around the first impact, uXrC in view
   space, that sweeps over the whole vehicle when the round strikes) */
const XRAY_SNIPPET = /* glsl */`
  if (uXray > 0.001) {
    vec3 xv_ = normalize(vViewPosition);
    float xf_ = pow(1.0 - clamp(abs(dot(normal, xv_)), 0.0, 1.0), 2.2);
    float sl_ = 0.80 + 0.20 * sin(gl_FragCoord.y * 1.3 - uXrT * 7.0) * (0.85 + 0.15 * sin(uXrT * 37.0));
    float sw_ = uXrScan.y > 0.001 ? exp(-pow((length(-vViewPosition - uXrC) - uXrScan.x) * 4.2, 2.0)) * uXrScan.y : 0.0;
    vec3 xh_ = mix(vec3(0.020,0.115,0.170), vec3(0.20,0.85,1.15), xf_) * sl_ + vec3(0.30,0.85,1.30) * sw_ * 1.3;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, xh_, uXray * XMIX_);
    gl_FragColor.a *= mix(1.0, (0.070 + 0.55 * xf_) * sl_ + 0.32 * sw_, uXray);      // solid faces a little more opaque (was 0.030 + 0.50 fresnel)
  }
`;

function patchXray(shader, mixAmt) {
  shader.uniforms.uXray = U.xray; shader.uniforms.uXrT = U.time; shader.uniforms.uXrScan = U.xrScan; shader.uniforms.uXrC = U.xrC;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uXray; uniform float uXrT; uniform vec2 uXrScan; uniform vec3 uXrC;')
    .replace('#include <tonemapping_fragment>', XRAY_SNIPPET.replace('XMIX_', mixAmt.toFixed(2)) + '\n#include <tonemapping_fragment>');
}

function registerXray(mat, mixAmt, extra) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = function (shader, r) { if (prev) prev.call(this, shader, r); patchXray(shader, mixAmt); };
  const key = (mat.customProgramCacheKey ? mat.customProgramCacheKey() : '') + 'x' + mixAmt.toFixed(2) + (extra || '');
  mat.customProgramCacheKey = () => key;
  xrayMats.push(mat);
  return mat;
}

/* ------------------------------ shared GLSL ------------------------------- */
/* tri-planar sample of the tileable noise atlas (R soft, G medium, B ridged, A fine) in OBJECT space -> patterns stay glued to the part */
const mtGlsl = /* glsl */`
${GL_SSTEP}
vec4 mtTri(sampler2D t, vec3 p, vec3 n, float s){
  vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-4);
  return texture2D(t, p.yz * s) * w.x + texture2D(t, p.zx * s + 0.37) * w.y + texture2D(t, p.xy * s + 0.71) * w.z;
}
vec3 plPerturb(vec3 sp, vec3 sn, vec2 dh, float fd){
  vec3 sx=dFdx(sp), sy=dFdy(sp); vec3 R1=cross(sy,sn), R2=cross(sn,sx);
  float det=dot(sx,R1)*fd;
  vec3 g=sign(det)*(dh.x*R1+dh.y*R2);
  return normalize(abs(det)*sn-g);
}`;

/* vertex part shared by all patched materials: object / world position + normal, instancing aware, per-instance noise offset */
const mtVsVars = (p) => `varying vec3 ${p}OP; varying vec3 ${p}ON; varying vec3 ${p}WP; varying vec3 ${p}WN;`;
const mtVsBody = (p) => `
{
  vec3 mtOff_ = vec3(0.0); vec3 mtN_ = normal; vec4 mtP_ = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    mtOff_ = instanceMatrix[3].xyz; mtP_ = instanceMatrix * mtP_; mtN_ = normalize(mat3(instanceMatrix) * mtN_);
  #endif
  ${p}OP = position + mtOff_ * 0.713;
  ${p}ON = normal;
  ${p}WP = (modelMatrix * mtP_).xyz;
  ${p}WN = normalize(mat3(modelMatrix) * mtN_);
}`;

/* ------------------------- shot bores (74_damage_geo.js) ------------------------- */
/* A shot hole is a (ragged) cylinder through the vehicle.  Every patched material discards the fragments that lie inside an active bore, so the hole is cut through whatever surface it
   crosses - plates that meet at a seam, a plate behind another, the barrel, a fuel drum - without any mesh surgery.  Per bore (world space), 5 x vec4:
     A = (axis point c, lam0)   B = (unit direction d, lam1)   C = (unit vector a perpendicular to d, squash s)   D = (radius, h2, h3, h5)   E = (p2, p3, p5, -)
   a point P is inside when lam0 <= (P-c).d <= lam1 and its distance from the axis is below  D.x * (1 + h2 cos(2 th + p2) + h3 cos(3 th + p3) + h5 cos(5 th + p5)),  th = angle about d measured from a,
   after the component along a has been divided by s: a grazing shot gets a flat bore (s < 1, a = the plate normal seen along the shot), so the hole on the surface stays a few radii long
   instead of 1 / cos(obliquity) times the radius (74_damage_geo.js dgSquash). */
const BORE_GLSL = /* glsl */`
uniform vec4 uBore[80]; uniform int uBoreN;
bool boreCut(vec3 P) {
  for (int k = 0; k < 16; k++) {
    if (k >= uBoreN) break;
    vec4 A = uBore[k * 5], B = uBore[k * 5 + 1], C = uBore[k * 5 + 2], D = uBore[k * 5 + 3], E = uBore[k * 5 + 4];
    vec3 q = P - A.xyz; float lam = dot(q, B.xyz);
    if (lam < A.w || lam > B.w) continue;
    vec3 perp = q - lam * B.xyz;
    if (C.w > 0.0 && C.w < 1.0) perp += (1.0 / C.w - 1.0) * dot(perp, C.xyz) * C.xyz;
    float r2 = dot(perp, perp), rm = D.x * 1.5;
    if (r2 > rm * rm) continue;
    vec3 bv = cross(B.xyz, C.xyz);
    float th = r2 > 1e-10 ? atan(dot(perp, bv), dot(perp, C.xyz)) : 0.0;
    float rho = D.x * (1.0 + D.y * cos(2.0 * th + E.x) + D.z * cos(3.0 * th + E.y) + D.w * cos(5.0 * th + E.z));
    if (r2 < rho * rho) return true;
  }
  return false;
}`;
/** plain materials (shot-mark decals, bore liners ...): world position varying + discard inside the bores */
function mtPatchBore(shader) {
  shader.uniforms.uBore = U.bore; shader.uniforms.uBoreN = U.boreN;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vBoreWP;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoreWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vBoreWP;\n' + BORE_GLSL)
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uBoreN > 0 && boreCut(vBoreWP)) discard;');
}

/* ------------------------------- paint shader ------------------------------- */
const PAINT_VS_PARS = `
attribute vec4 aEdgeA; attribute vec4 aEdgeB; attribute float aFace; attribute float aArmor;
varying vec4 vEdgeA; varying vec4 vEdgeB; varying float vFace; varying float vArmor;
varying vec3 vOP; varying vec3 vONrm; varying vec3 vWP; varying vec3 vWN;`;
const PAINT_VS_BODY = `
vEdgeA = aEdgeA; vEdgeB = aEdgeB; vFace = aFace; vArmor = aArmor;
{
  vec3 mtOff_ = vec3(0.0); vec3 mtN_ = normal; vec4 mtP_ = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    mtOff_ = instanceMatrix[3].xyz; mtP_ = instanceMatrix * mtP_; mtN_ = normalize(mat3(instanceMatrix) * mtN_);
  #endif
  vOP = position + mtOff_ * 0.713;
  vONrm = normal;
  vWP = (modelMatrix * mtP_).xyz;
  vWN = normalize(mat3(modelMatrix) * mtN_);
}`;

const PAINT_FS_PARS = `
uniform sampler2D uNoise; uniform sampler2D uGrit; uniform float uTime, uZim, uWear, uDirt, uBump, uBurn, uDgHeat;
uniform float uOvMode, uOvPen, uOvCal, uOvNorm, uOvR0, uOvR1, uOvType, uOvDive;
uniform float uPigCap[27];
float pigCapG(float vn){ float f = clamp(vn, 0.0, 2599.9) / 100.0; int i = int(f); return mix(uPigCap[i], uPigCap[i + 1], f - float(i)); }
uniform vec3 uDust; uniform float uPRough, uSnow, uMtQ; uniform vec4 uMtP;
varying vec4 vEdgeA; varying vec4 vEdgeB; varying float vFace; varying float vArmor;
varying vec3 vOP; varying vec3 vONrm; varying vec3 vWP; varying vec3 vWN;
${mtGlsl}
${BORE_GLSL}
float edgeMin_(){ vec4 a=vEdgeA, b=vEdgeB; return min(min(min(a.x,a.y),min(a.z,a.w)),min(min(b.x,b.y),min(b.z,b.w))); }`;

/* uMtP = (mud, dust, grime, gritForce) multipliers per material (running-gear paint is dirtier than the hull) */
const PAINT_FS_MAP = `
float edM = edgeMin_();
float isPlate = 1.0 - step(0.5, vFace);                         // outer paint face of an armour plate
float isCut = step(0.5, vFace) * (1.0 - step(1.5, vFace));      // plate side (cut edge) face
float isInner = step(1.5, vFace) * (1.0 - step(2.5, vFace));    // interior face
float isTorn = step(5.5, vFace);                                // aFace 6: torn / burnt steel - the wall of a shot hole, the back of bent petals (74_damage_geo.js)
if (uBoreN > 0 && isTorn < 0.5 && vEdgeB.w > -0.5 && boreCut(vWP)) discard;                 // inside a shot bore (the torn walls of the bore itself are exempt)
float isDet = step(2.5, vFace) * (1.0 - isTorn);                // detail geometry (hatches, boxes, wheels ...)
float isGritF = step(3.5, vFace) * (1.0 - step(4.5, vFace));    // aFace 4: non-slip (sand coated) detail  -> b.add('paint', geo, m, {faceKind: 4})
float isCastF = step(4.5, vFace) * (1.0 - isTorn);              // aFace 5: rough cast / pitted paint       -> b.add('paint', geo, m, {faceKind: 5})
float isPaint = isPlate + isDet;
vec3 on_ = normalize(vONrm), wn_ = normalize(vWN);
float wy_ = vWP.y;
vec2 nUV_ = vMapUv;
vec4 nz1 = texture2D(uNoise, nUV_ * 7.0);
vec4 nz2 = texture2D(uNoise, nUV_ * 29.0 + 0.37);
vec4 t1 = mtTri(uNoise, vOP, on_, 0.45);
vec4 t2 = mtTri(uNoise, vOP, on_, 2.6);
vec4 t3 = t2;
if (uMtQ > 0.25) t3 = mtTri(uNoise, vOP, on_, 11.0);
float upF = sstep(0.40, 0.95, wn_.y);
float vertF = 1.0 - abs(wn_.y);
float plateId = fract(sin(vArmor * 12.9898 + 4.1) * 43758.5453);      // armour value is constant per plate -> cheap plate id

// under-sides (fender undersides, bustle floor, ERA brackets): darker, greasier
diffuseColor.rgb *= 1.0 - 0.28 * sstep(0.15, -0.65, wn_.y) * isPaint;

// plate-to-plate tonal drift + large sun-fade blotches
diffuseColor.rgb *= (1.0 + (plateId - 0.5) * 0.06 * isPlate) * (0.95 + 0.10 * t1.r);
diffuseColor.rgb *= 1.0 - uMtP.z * 0.13 * sstep(0.45, 0.8, t2.g) * uDirt * isPaint;

// anti-skid (non-slip) coating: nearly horizontal low surfaces (fenders, deck) -> lighter, speckled, rough
float gritSel = mix(1.0, step(0.30, plateId), isPlate);
float grit = max(max(sstep(0.955, 0.985, wn_.y) * (1.0 - sstep(1.62, 1.85, wy_)) * gritSel, uMtP.w), isGritF) * isPaint;
diffuseColor.rgb *= 1.0 - isCastF * (0.10 + 0.16 * t3.g);
diffuseColor.rgb *= 1.0 + grit * (0.05 + 0.50 * (nz2.a - 0.5) + 0.25 * (t3.a - 0.5));

// weld seam / plate border: slightly darker, rougher paint along the bead
float seamM = exp(-pow(edM / 0.010, 2.0)) * isPlate;
diffuseColor.rgb *= 1.0 - 0.12 * seamM * (0.45 + 0.9 * nz2.g);

// paint wear: faded edge band, primer chips, bare steel flecks (plates: along the borders; fittings: scattered)
float edW = (1.0 - sstep(0.0, 0.05, edM + (nz2.g - 0.5) * 0.02)) * isPlate * uWear;
float chipN = sstep(0.30, 0.52, nz1.b + 0.25 * (t2.r - 0.5));
float chip = (1.0 - sstep(0.0, 0.010, edM + (nz2.g - 0.5) * 0.010)) * chipN * isPlate * uWear * 0.55;
chip += isDet * sstep(0.83, 0.90, t2.b * 0.55 + t3.g * 0.55) * uWear * 0.6;
float bare = chip * sstep(0.45, 0.70, t3.r + (nz2.r - 0.5) * 0.4);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.18 + vec3(0.012), edW * 0.35 * sstep(0.35, 0.7, nz1.g));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.062, 0.055) * (0.8 + 0.7 * nz2.r), chip * (1.0 - bare));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.145, 0.14) * (0.7 + 0.6 * nz2.b), bare);   // reviewer: edge chips were bright white dashes

// mud: big soft smears + scattered droplets, heavier near the ground; plus a pale road-dust film on the lower hull / running gear
float lowF = 1.0 - sstep(0.25, 1.10, wy_);          // 1 at the ground, 0 above ~1.1 m
float lowD = 1.0 - sstep(0.12, 0.75, wy_);
float smear = t1.r * 0.55 + t2.r * 0.45 + (nz1.r - 0.5) * 0.20;
float spots = t3.r * 0.55 + t2.r * 0.45;
float mudThr = mix(0.80, 0.44, lowD);
float mudMask = max(sstep(mudThr, mudThr + 0.22, smear), sstep(0.66 - 0.10 * lowD, 0.80 - 0.10 * lowD, spots) * lowF * 0.8);
float mudAmt = clamp(mudMask * lowF * uDirt * uMtP.x, 0.0, 1.0);
vec3 mudCol = mix(vec3(0.036, 0.030, 0.024), vec3(0.100, 0.082, 0.062), sstep(0.25, 0.85, t2.r * 0.7 + t1.g * 0.5 + 0.25 * (1.0 - lowD)));
diffuseColor.rgb = mix(diffuseColor.rgb, mudCol * (0.85 + 0.3 * t2.b), mudAmt * 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, uDust * 0.75, lowF * 0.22 * uDirt * uMtP.y * isPaint * (0.35 + 0.65 * vertF) * (0.5 + 0.9 * t2.g));

// dust on up-facing surfaces (patchy, pale khaki) + faint film on the vertical faces
float dustVar = 0.5 + 1.0 * (t1.g - 0.5) + 0.6 * (t3.r - 0.5);
float dustAmt = clamp(upF * (0.18 + dustVar * 0.85) * uDirt * uMtP.y, 0.0, 0.95) * isPaint;
dustAmt += (1.0 - upF) * vertF * 0.07 * uDirt * uMtP.y * isPaint * sstep(0.35, 0.75, t2.g);
diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.8 + 0.5 * t3.g), clamp(dustAmt, 0.0, 1.0) * 0.55);

// rain streaks on vertical faces: dark grime runs and pale clean-dust runs; rusty runs under plate edges
float stk = texture2D(uNoise, vec2((vOP.x + vOP.z) * 1.2 + plateId, vOP.y * 0.33)).r;      // integrator: 3.1 -> 1.2 (hairline vertical scratches on long flat plates)
float stk2 = texture2D(uNoise, vec2((vOP.x + vOP.z) * 2.6 + 0.37, vOP.y * 0.21)).g;       //             7.3 -> 2.6
float streak = sstep(0.52, 0.80, stk) * vertF;
diffuseColor.rgb *= 1.0 - 0.24 * streak * uDirt * uMtP.z * isPaint;
diffuseColor.rgb = mix(diffuseColor.rgb, uDust * 0.9, 0.16 * sstep(0.6, 0.85, stk2) * vertF * uDirt * isPaint);
float rustS = sstep(0.12, 0.0, edM) * sstep(0.60, 0.85, stk2) * uWear * 0.38 * isPlate;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.075, 0.052) * (0.7 + 0.6 * nz2.r), rustS);
float oilS = sstep(0.64, 0.86, t2.r) * uDirt * 0.40 * isPaint * (1.0 - upF * 0.5);
diffuseColor.rgb *= 1.0 - oilS * 0.40;

// winter preset: snow on up-facing surfaces
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.64, 0.66), uSnow * upF * (0.35 + 0.5 * t1.g) * isPaint);

// battle damage: scorched paint (uBurn is raised while the wreck burns) - soot with the grain of the dirt noise, thickest on top, brown-grey char where it is densest
float burnN = t1.g * 0.65 + t1.r * 0.35;                                                  // low-frequency noise only: broad soft smoke stains, no camouflage-like cells
float burnMask = clamp(uBurn * (0.55 + 0.85 * smoothstep(0.15, 0.95, burnN + 0.25 * upF + 0.12 * sstep(0.6, 1.8, wy_) + 0.25 * streak)), 0.0, 1.0) * isPaint;   // streak: soot runs down the vertical faces
vec3 charCol = vec3(0.020, 0.018, 0.017) * (0.8 + 0.5 * t3.g) + vec3(0.040, 0.016, 0.004) * sstep(0.62, 0.95, t2.b) * 0.5;       // soot black, a little rusty heat tint where it is thinner
diffuseColor.rgb = mix(diffuseColor.rgb, charCol, burnMask * 0.92);

// interior ivory paint / cut edges (painted steel, heavily worn)
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.74 + 0.1 * nz1.r), isInner);   // integrator: open thin boxes show their inner face from outside: dark paint, not ivory
diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 0.66, vec3(0.26, 0.26, 0.27) * (0.8 + 0.4 * nz2.r), 0.30), isCut);

// torn / burnt steel (aFace 6: wall of a shot hole, back of the bent petals): vEdgeA.x = depth into the hole in m, .y = angle 0..1, .z = seed
float tDepth = clamp(vEdgeA.x / 0.22, 0.0, 1.0);
vec3 tSteel = vec3(0.112, 0.108, 0.102) * (0.50 + 0.9 * t3.a) * (0.8 + 0.4 * nz2.g);
vec3 tTemper = mix(vec3(0.14, 0.100, 0.052), vec3(0.036, 0.046, 0.095), sstep(0.02, 0.16, vEdgeA.x * 6.0));
vec3 tSoot = vec3(0.022, 0.019, 0.016) * (0.7 + 0.6 * t2.g);
float tSootAmt = sstep(0.0, 0.62, tDepth * 1.5 + 0.14 + (t2.g - 0.5) * 0.7 + (nz1.g - 0.5) * 0.4);
vec3 tornC = mix(tSteel, tSoot, tSootAmt);
tornC = mix(tornC, tTemper * (0.7 + 0.6 * t3.g), (1.0 - sstep(0.0, 0.07, vEdgeA.x)) * 0.6 * (1.0 - tSootAmt * 0.5));
tornC = mix(tornC, vec3(0.085, 0.052, 0.034) * (0.6 + 0.8 * t3.b), sstep(0.35, 0.8, tDepth) * 0.35 * sstep(0.45, 0.7, t2.r));
diffuseColor.rgb = mix(diffuseColor.rgb, tornC, isTorn);
diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.004));
`;

const PAINT_FS_ROUGH = `
roughnessFactor = clamp(roughnessFactor + uPRough + 0.10 * isCastF, 0.12, 1.0);
roughnessFactor = mix(roughnessFactor, 0.93, clamp(dustAmt * 0.8 + mudAmt + grit * 0.9, 0.0, 1.0));
roughnessFactor = mix(roughnessFactor, 0.88, seamM * 0.6);
roughnessFactor = mix(roughnessFactor, 0.48, chip * 0.7);
roughnessFactor = mix(roughnessFactor, 0.36, oilS * 0.8);
roughnessFactor = mix(roughnessFactor, 0.95, burnMask * 0.9);
roughnessFactor = mix(roughnessFactor, 0.52 + 0.38 * tSootAmt, isTorn);
`;
const mtPaintFsMetal = `
metalnessFactor = mix(metalnessFactor, 0.65, bare * (1.0 - clamp(dustAmt + mudAmt, 0.0, 1.0)));
metalnessFactor = mix(metalnessFactor, 0.72 * (1.0 - 0.6 * tSootAmt), isTorn);
`;
const PAINT_FS_EMIS = `
{ float hg_ = uDgHeat * isTorn * exp(-vEdgeA.x * 22.0);
  totalEmissiveRadiance += vec3(1.0, 0.22, 0.04) * hg_ * (0.6 + 0.9 * t2.g) * 0.7; }
`;

const PAINT_FS_NORMAL = `
float hb = 0.0;
{
  float px_ = length(fwidth(vOP));
  float lod_ = 1.0 - sstep(0.0035, 0.010, px_);                     // fade the weld ripple out before it can alias
  float seam = exp(-pow(edM / 0.011, 2.0)) * isPlate;
  float rip = 0.5 + 0.5 * sin(vOP.x * 310.0 + vOP.y * 337.0 + vOP.z * 361.0 + nz2.g * 7.0 + t3.b * 4.0);
  float rip2 = 0.5 + 0.5 * sin(vOP.x * 120.0 + vOP.y * 131.0 + vOP.z * 149.0 + t2.g * 5.0);
  hb += 0.0045 * seam * (0.50 + 0.50 * nz2.g + 0.55 * rip * rip2) * lod_;
  float zmask = step(0.5, uZim) * (1.0 - step(0.93, abs(vONrm.y))) * isPlate * (1.0 - seam);
  float yy = vOP.y / 0.0165;
  float ridge = 1.0 - abs(fract(yy) - 0.5) * 2.0;
  float crossg = 1.0 - abs(fract((vOP.x + vOP.z) / 0.052 + floor(yy) * 0.5) - 0.5) * 2.0;
  hb += 0.0009 * zmask * ridge * (0.55 + 0.45 * sstep(0.12, 0.5, crossg)) * (0.7 + 0.5 * nz1.b) * lod_;
  hb += 0.0030 * isTorn * ((t3.g - 0.5) + 0.7 * (nz2.a - 0.5));
}
vec2 dh_ = vec2(dFdx(hb), dFdy(hb)) * uBump;
normal = plPerturb(-vViewPosition, normal, dh_, gl_FrontFacing ? 1.0 : -1.0);
#ifdef USE_NORMALMAP_TANGENTSPACE
if (uMtQ > 0.75) {
  // second / third octave of the paint micro-relief at irrational scales: breaks the 0.5 m tiling on big flat plates; fittings get a coarser cast-like grain
  vec3 m2_ = texture2D(normalMap, vNormalMapUv * 0.37 + 0.13).xyz * 2.0 - 1.0;
  vec3 m3_ = texture2D(normalMap, vNormalMapUv * 2.71 + 0.51).xyz * 2.0 - 1.0;
  vec2 mm_ = m2_.xy * 1.2 + m3_.xy * 0.5 * (1.0 + isDet + 1.5 * isCastF);
  normal = normalize(normal + (tbn[0] * mm_.x + tbn[1] * mm_.y) * normalScale.x * 0.5);
  vec3 g_ = texture2D(uGrit, vMapUv * 36.0).xyz * 2.0 - 1.0;
  normal = normalize(normal + (tbn[0] * g_.x + tbn[1] * g_.y) * grit * 2.8);
}
#endif
`;

/* cheap fake ambient occlusion on the indirect light: dark close to the ground / underneath, slightly dark facing down */
const mtPaintFsAo = `
{
  float aoH_ = mix(0.50, 1.0, sstep(0.10, 1.00, wy_));
  float aoN_ = mix(0.72, 1.0, sstep(-0.9, 0.1, wn_.y));
  float ao_ = aoH_ * aoN_ * (1.0 - 0.25 * isInner) * (1.0 - isTorn * (0.62 + 0.3 * tDepth));      // the inside of a shot hole gets little sky light
  reflectedLight.indirectDiffuse *= ao_;
  reflectedLight.indirectSpecular *= mix(1.0, ao_, 0.7 + 0.3 * isTorn);
}
`;

const PAINT_FS_FINAL = `
if (uOvMode > 0.5 && vArmor > 0.5 && isPlate > 0.5) {
  vec3 vd_ = normalize(vWP - cameraPosition);
  if (uOvDive > 0.5) { vec2 hz_ = vd_.xz / max(length(vd_.xz), 1e-4); float dv_ = radians(uOvDive); vd_ = vec3(hz_.x * cos(dv_), -sin(dv_), hz_.y * cos(dv_)); }   // top attack / rocket / bomb: its own line down, along the view azimuth (shotRay)
  float cs_ = abs(dot(normalize(vWN), vd_));
  float th_ = degrees(acos(clamp(cs_, 0.0, 1.0)));
  float req_, rico_ = 0.0;
  if (uOvType < 0.5) {
    float thE = max(0.0, th_ - uOvNorm);
    float om = uOvCal / vArmor;
    if (om > 1.0) thE *= max(0.35, 1.0 - 0.18 * (om - 1.0));
    req_ = vArmor / max(cos(radians(thE)), 0.12);
    rico_ = sstep(uOvR0, uOvR1, th_) * (om > 3.0 ? 0.0 : (om > 2.0 ? 0.5 : 1.0));
  } else if (uOvType > 6.5) {                       // a Molotov: nothing it can get through
    req_ = 1e5;
  } else if (uOvType > 5.5) {                       // HESH: scabs homogeneous steel up to its limit, less on a slope (composite and spaced armour defeat it - not known here)
    req_ = vArmor * (1.0 + 0.45 * (1.0 - cs_));
  } else if (uOvType > 4.5) {                       // the pig (60_ballistics.js pigCap / pigSlopeK): a plug of the normal thickness, loaded by the normal part of its speed only
    req_ = vArmor * uOvPen / max(pigCapG(2000.0 * cs_), 4.0);
  } else if (uOvType > 3.5) {                       // blunt (the iron lump): a plug along the line of sight, glances off slopes
    req_ = vArmor / max(cos(radians(min(th_, 78.0))), 0.2);
    rico_ = sstep(uOvR0, uOvR1, th_);
  } else if (uOvType > 2.5) {                       // contact explosion: the normal thickness, whatever the angle
    req_ = vArmor;
  } else {
    req_ = vArmor / max(cs_, 0.12);
    rico_ = (uOvType > 1.5) ? 0.0 : sstep(uOvR0, uOvR1, th_);
  }
  vec3 oc_;
  if (uOvMode < 1.5) {
    float ratio = req_ / max(uOvPen, 1.0);
    oc_ = ratio < 0.8 ? mix(vec3(0.05, 0.80, 0.22), vec3(0.62, 0.88, 0.08), sstep(0.40, 0.80, ratio))
        : ratio < 1.0 ? mix(vec3(0.95, 0.80, 0.06), vec3(1.0, 0.45, 0.04), sstep(0.80, 1.0, ratio))
        : mix(vec3(0.95, 0.14, 0.08), vec3(0.45, 0.03, 0.08), sstep(1.0, 1.9, ratio));
    oc_ = mix(oc_, vec3(0.42, 0.36, 1.0), rico_ * 0.65);
  } else {
    float t_ = clamp(req_ / 320.0, 0.0, 1.0);
    oc_ = t_ < 0.5 ? mix(vec3(0.10, 0.45, 1.0), vec3(0.15, 0.95, 0.35), t_ * 2.0) : mix(vec3(0.15, 0.95, 0.35), vec3(1.0, 0.18, 0.08), (t_ - 0.5) * 2.0);
  }
  float lum_ = dot(gl_FragColor.rgb, vec3(0.3, 0.55, 0.15));
  float grid_ = 0.88 + 0.12 * sin(vWP.x * 38.0) * sin(vWP.y * 38.0) * sin(vWP.z * 38.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, oc_ * (0.30 + 1.15 * lum_) * grid_, 0.80);
}
`;

function patchPaint(shader, mat) {
  Object.assign(shader.uniforms, {
    uNoise: U.noise, uGrit: U.mtGrit, uTime: U.time, uZim: U.zim, uWear: U.wear, uDirt: U.dirt, uBump: U.bump, uBurn: U.burn, uDgHeat: U.dgHeat, uBore: U.bore, uBoreN: U.boreN,
    uOvMode: U.ovMode, uOvPen: U.ovPen, uOvCal: U.ovCal, uOvNorm: U.ovNorm, uOvR0: U.ovR0, uOvR1: U.ovR1, uOvType: U.ovType, uOvDive: U.ovDive, uPigCap: U.pigCap,
    uDust: U.mtDust, uPRough: U.mtRough, uSnow: U.mtSnow, uMtQ: U.mtQ, uMtP: { value: mat.userData.mtP }
  });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + PAINT_VS_PARS)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + PAINT_VS_BODY);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + PAINT_FS_PARS)
    .replace('#include <map_fragment>', '#include <map_fragment>\n' + PAINT_FS_MAP)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + PAINT_FS_ROUGH)
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + mtPaintFsMetal)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + PAINT_FS_NORMAL)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + PAINT_FS_EMIS)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + mtPaintFsAo)
    .replace('#include <tonemapping_fragment>', PAINT_FS_FINAL + '\n#include <tonemapping_fragment>');
}

/* ------------------------------- metal / rubber family ------------------------------- */
/* uMtA = (rust, mud, dust, 0)   uMtB = (greasy darkening, polish of +Y contact faces, micro-bump height m, paint-colour flag)
   Everything is evaluated in object / world space so it also works on InstancedMesh (tracks, wheels, bolts). */
const mtMetalFsPars = `
uniform sampler2D uNoise; uniform float uWear, uDirt; uniform vec3 uDust, uPaintCol; uniform vec4 uMtA, uMtB;
${mtGlsl}
${BORE_GLSL}`;
const mtMetalFsMap = `
if (uBoreN > 0 && boreCut(vMtWP)) discard;                                       // inside a shot bore
vec3 on_ = normalize(vMtON), wn_ = normalize(vMtWN); float wy_ = vMtWP.y;
vec4 t1 = mtTri(uNoise, vMtOP, on_, 0.8), t2 = mtTri(uNoise, vMtOP, on_, 3.7), t3 = mtTri(uNoise, vMtOP, on_, 15.0);
float upF = sstep(0.25, 0.95, wn_.y);
if (uMtB.w > 0.5) diffuseColor.rgb = uPaintCol * (0.92 + 0.16 * t2.r);
diffuseColor.rgb *= 1.0 - uMtB.x * (0.45 + 0.55 * t2.g);
float polish = sstep(0.55, 0.9, on_.y) * uMtB.y;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.11, 0.105) * (0.7 + 0.6 * t3.r), polish * (0.35 + 0.5 * t2.b) * uWear);
float rust = sstep(0.50, 0.78, t1.b * 0.6 + t2.r * 0.5) * uMtA.x;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.155, 0.085, 0.052) * (0.6 + 0.9 * t3.g), rust * 0.65);
float lowF = 1.0 - sstep(0.22, 0.90, wy_);
float mudM = lowF * sstep(0.38, 0.80, t1.r * 0.55 + t2.r * 0.5) * uMtA.y * uDirt;
vec3 mudC = mix(vec3(0.034, 0.029, 0.024), vec3(0.090, 0.074, 0.058), sstep(0.25, 0.85, t2.r * 0.8 + (1.0 - lowF) * 0.3));
diffuseColor.rgb = mix(diffuseColor.rgb, mudC * (0.85 + 0.3 * t2.b), mudM * 0.75);
float dustM = upF * (0.25 + 0.75 * t1.g) * uMtA.z * uDirt;
diffuseColor.rgb = mix(diffuseColor.rgb, uDust * (0.8 + 0.5 * t3.g), dustM * 0.30);
`;
const mtMetalFsRough = `
float mtCover_ = clamp(mudM + dustM * 0.7, 0.0, 1.0);
roughnessFactor = mix(roughnessFactor, 0.95, mtCover_);
roughnessFactor = mix(roughnessFactor, max(roughnessFactor * 0.55, 0.18), polish);
metalnessFactor = mix(metalnessFactor, 0.0, clamp(mtCover_ + rust * 0.4, 0.0, 1.0));
`;
const mtMetalFsNormal = `
{
  float lodm_ = 1.0 - sstep(0.0015, 0.0055, length(fwidth(vMtOP)));                 // fade the procedural micro bump before it can alias
  float hbm_ = ((mtTri(uNoise, vMtOP, on_, 1.3).a - 0.5) * uMtB.z + (mtTri(uNoise, vMtOP, on_, 0.5).g - 0.5) * uMtB.z * 2.5) * lodm_;
  normal = plPerturb(-vViewPosition, normal, vec2(dFdx(hbm_), dFdy(hbm_)), gl_FrontFacing ? 1.0 : -1.0);
}
`;
function mtPatchMetal(shader, m) {
  Object.assign(shader.uniforms, { uNoise: U.noise, uWear: U.wear, uDirt: U.dirt, uDust: U.mtDust, uPaintCol: U.mtPaintCol, uMtA: { value: m.userData.mtA }, uMtB: { value: m.userData.mtB }, uBore: U.bore, uBoreN: U.boreN });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + mtVsVars('vMt'))
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + mtVsBody('vMt'));
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + mtVsVars('vMt') + mtMetalFsPars)
    .replace('#include <map_fragment>', '#include <map_fragment>\n' + mtMetalFsMap)
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + mtMetalFsRough)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + mtMetalFsNormal);
}

/* ------------------------------- Relikt ERA cassettes ------------------------------- */
/* The brick geometry (eraBrickGeometry) maps the same 0..1 UV onto every box face.  Only the +Z (outer) faces get the face layout of
   Tex.eraMap / Tex.eraN (cover plate, pockets); everything else is plain painted frame.  The sand coating gets a physical-size grain. */
const mtEraFsPars = `
uniform sampler2D uNoise; uniform sampler2D uGrit; uniform float uWear, uDirt, uEraCover; uniform vec3 uDust, uPaintCol;
${mtGlsl}`;
const mtEraFsMap = `
float cm_ = texture2D(normalMap, vNormalMapUv).a;
float front_ = sstep(0.55, 0.85, normalize(vEaON).z);
cm_ *= front_;
vec3 wn_ = normalize(vEaWN); float upF = sstep(0.3, 0.95, wn_.y);
vec4 g1 = texture2D(uNoise, vEaOP.xy * 17.0 + 0.3);
vec4 g2 = texture2D(uNoise, vEaOP.xy * 4.3 + 0.7);
vec4 g3 = texture2D(uNoise, vEaOP.yz * 14.1 + vEaOP.x * 3.0);
vec4 g4 = texture2D(uNoise, vEaOP.xz * 5.3 + vEaOP.y * 2.0);
float texL = mix(0.0765, dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)), front_);   // side faces: plain frame paint, the texture layout only exists on the front face
vec3 frameC = uPaintCol * (texL / 0.0765) * (0.86 + 0.24 * g2.r);                 // painted frame / housing follows the camouflage preset
// grit coating of the cover: a grey-green LIGHTER than the body paint (SPEC_TURRET G: #6f786b over #626b52; photos T-90M_01/_05/2610),
// derived from the preset colour; the texture only gives its variation (pockets, flecks, drips) around the cover mean (~0.027 linear)
float covV_ = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)) / 0.027;
vec3 coatB_ = mix(uPaintCol, vec3(dot(uPaintCol, vec3(0.3, 0.55, 0.15))), 0.55) * 1.32;
vec3 coatC = mix(coatB_ * covV_, frameC * 0.9, uEraCover);                         // cover coating (grit) or repainted
diffuseColor.rgb = mix(frameC, coatC, cm_);
diffuseColor.rgb *= mix(1.0, 0.62 + 0.85 * g1.a, cm_);                              // physical-size sand speckle
float frost_ = sstep(0.70, 0.95, g2.g) * 0.07 + upF * (0.02 + 0.14 * g3.r) * uDirt;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.195, 0.18), frost_ * cm_);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.19, 0.18), sstep(0.80, 0.92, g1.b) * 0.40 * (1.0 - cm_) * uWear);   // chipped frame paint
diffuseColor.rgb *= 1.0 - 0.18 * sstep(0.5, 0.8, g4.g) * uDirt * (1.0 - upF);     // grime streaks on the sides of the cassettes
`;
const mtEraFsRough = `
roughnessFactor = mix(0.62, 0.96, cm_);
metalnessFactor = 0.0;
`;
const mtEraFsNormal = `
#ifdef USE_NORMALMAP_TANGENTSPACE
{
  vec3 ge_ = texture2D(uGrit, vEaOP.xy * 9.0).xyz * 2.0 - 1.0;
  normal = normalize(normal + (tbn[0] * ge_.x + tbn[1] * ge_.y) * cm_ * 1.2);
}
#endif
`;
function mtPatchEra(shader, m) {
  Object.assign(shader.uniforms, { uNoise: U.noise, uGrit: U.mtGrit, uWear: U.wear, uDirt: U.dirt, uDust: U.mtDust, uPaintCol: U.mtPaintCol, uEraCover: U.mtEraCover });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + mtVsVars('vEa'))
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + mtVsBody('vEa'));
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + mtVsVars('vEa') + mtEraFsPars)
    .replace('#include <map_fragment>', '#include <map_fragment>\n' + mtEraFsMap)
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + mtEraFsRough)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + mtEraFsNormal);
}

/* ------------------------------- coated optics ------------------------------- */
function mtPatchCoat(shader, m) {
  shader.uniforms.uCoatA = { value: m.userData.coatA }; shader.uniforms.uCoatB = { value: m.userData.coatB }; shader.uniforms.uCoatK = { value: m.userData.coatK };
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uCoatA, uCoatB; uniform float uCoatK;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 vv_ = normalize(vViewPosition);
        float nv_ = clamp(abs(dot(normal, vv_)), 0.0, 1.0);
        float f_ = pow(1.0 - nv_, 2.4);
        vec3 coat_ = mix(uCoatA, uCoatB, f_ * f_ * (3.0 - 2.0 * f_));
        totalEmissiveRadiance += coat_ * (uCoatK * (0.12 + 1.5 * f_)); }`);
}

/* --------------------------- rim-lit module material --------------------------- */
function patchRim(shader, rim) {
  shader.uniforms.uRimC = rim.c; shader.uniforms.uRimK = rim.k;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uRimC; uniform float uRimK;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float rf_ = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.0);
        totalEmissiveRadiance += uRimC * rf_ * uRimK; }`);
}

/** Internal module material (crew, ammo, engine...). Colors are animated from the replay. */
function makeModuleMaterial(opts) {
  const m = new MeshStandardMaterial(Object.assign({ roughness: 0.6, metalness: 0.2, envMapIntensity: 0.7 }, opts));
  const rim = { c: { value: new Color(0.1, 0.5, 0.7) }, k: { value: 1.0 } };
  m.userData.rim = rim;
  m.userData.base = { color: m.color.clone(), emissive: m.emissive.clone() };
  m.onBeforeCompile = (shader) => patchRim(shader, rim);
  m.customProgramCacheKey = () => 'rim1';
  moduleMats.push(m);
  return m;
}

/* ----------------------------- material library ----------------------------- */
function createMaterials(renderer) {
  U.noise.value = Tex.noise;
  U.mtGrit.value = Tex.gritN;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  Tex.camo.anisotropy = aniso;
  MAT.mtBakeMs = Tex.bakeMs; MAT.mtBakeLaps = Tex.bakeLaps;   // diagnostics: GPU bake time at boot (ms, per texture group)
  mtApplyPaintUniforms(mtBootPaint);             // preset dependent uniforms (dust colour, paint colour for non-box-mapped parts ...)

  /* painted armour: main hull/turret paint and a dirtier variant for the road-wheel discs.
     cfg = { mud, dust, grime multipliers, grit: force the anti-skid coating everywhere } */
  const mkPaint = (color, cfg) => {
    cfg = cfg || {};
    const m = new MeshStandardMaterial({
      color, map: Tex.camo, normalMap: nTex(Tex.paintN, 16), normalScale: new Vector2(0.85, 0.85),
      roughnessMap: nTex(Tex.paintORM, 8), roughness: 1.0, metalness: 0.0, envMapIntensity: 0.55
    });
    m.userData.mtP = new Vector4(cfg.mud !== undefined ? cfg.mud : 1, cfg.dust !== undefined ? cfg.dust : 1, cfg.grime !== undefined ? cfg.grime : 1, cfg.grit || 0);
    m.onBeforeCompile = (shader) => patchPaint(shader, m);
    m.customProgramCacheKey = () => 'paint3';
    return registerXray(m, 1.0);
  };
  MAT.paint = mkPaint(0xffffff, { mud: 0.5, dust: 0.5 });                                  // integrator: halved mud / dust (the default garage view read khaki-beige)
  MAT.paintWheel = mkPaint(0xb4b8aa, { mud: 0.7, dust: 0.5, grime: 1.3 });

  /* metal family: neutral steel map * colour, with world-space weathering.  cfg: rust, mud, dust, grease, polish, bump, paint */
  const mkMetal = (color, rep, cfg, extra) => {
    cfg = cfg || {};
    const m = new MeshStandardMaterial(Object.assign({
      color, map: nTex(Tex.steelMap, rep), normalMap: nTex(Tex.steelN, rep * 2), normalScale: new Vector2(0.8, 0.8),
      roughnessMap: nTex(Tex.steelORM, rep), metalnessMap: nTex(Tex.steelORM, rep), roughness: 1.0, metalness: 1.0, envMapIntensity: cfg.env !== undefined ? cfg.env : 1.0
    }, extra || {}));
    m.userData.mtA = new Vector4(cfg.rust || 0, cfg.mud || 0, cfg.dust || 0, 0);
    m.userData.mtB = new Vector4(cfg.grease || 0, cfg.polish || 0, cfg.bump !== undefined ? cfg.bump : 0.0004, cfg.paint ? 1 : 0);
    m.onBeforeCompile = (shader) => mtPatchMetal(shader, m);
    m.customProgramCacheKey = () => 'mtMetal1';
    return registerXray(m, 0.85);
  };
  MAT.steel = mkMetal(0xc9cbcc, 1.5, { rust: 0.22, mud: 0.45, dust: 0.45, grease: 0.05 });
  MAT.darkSteel = mkMetal(0x5b6054, 2.0, { rust: 0.06, mud: 0.55, dust: 0.60, grease: 0.30 }, { metalness: 0.45 });
  MAT.track = mkMetal(0x2f2d2b, 2.5, { rust: 0.03, mud: 0.35, dust: 0.28, grease: 0.30, polish: 0.22, bump: 0.0006, env: 0.42 }, { metalness: 0.80 });   // reviewer: black-brown oiled steel, not rusty brown   // integrator: polish 0.7 -> 0.22, env 0.65 -> 0.42 (upward faces of the upper run read white under the garage top light)
  MAT.gunBlue = mkMetal(0x464b43, 2.0, { rust: 0.02, mud: 0.1, dust: 0.45, grease: 0.15 }, { metalness: 0.85 });
  MAT.rustSteel = mkMetal(0x6e5f52, 1.5, { rust: 0.85, mud: 0.4, dust: 0.5, grease: 0.25 }, { metalness: 0.7 });   // exhaust / old iron: soot-dark brown-grey with dull rust
  // painted thermal sleeve of the gun barrel: matte olive (follows the camouflage preset), fine rough grain, lightly dusty
  MAT.mtSleeve = (() => {
    const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.5, normalMap: nTex(Tex.grainN, 6), normalScale: new Vector2(0.5, 0.5) });
    m.userData.mtA = new Vector4(0, 0.15, 1.0, 0); m.userData.mtB = new Vector4(0, 0, 0.0009, 1);
    m.onBeforeCompile = (shader) => mtPatchMetal(shader, m);
    m.customProgramCacheKey = () => 'mtMetal1';
    return registerXray(m, 0.85);
  })();

  // Relikt ERA cassette (see mtPatchEra): grey sand-coated cover, painted frame
  MAT.era = (() => {
    const m = new MeshStandardMaterial({ color: 0xffffff, map: Tex.eraMap, normalMap: Tex.eraN, normalScale: new Vector2(0.9, 0.9), roughness: 0.8, metalness: 0.0, envMapIntensity: 0.38 });
    m.onBeforeCompile = (shader) => mtPatchEra(shader, m);
    m.customProgramCacheKey = () => 'mtEra1';
    return registerXray(m, 0.9);
  })();

  // road-wheel rubber and generic rubber: black, dusty, cracked micro relief
  MAT.rubber = (() => {
    const m = new MeshStandardMaterial({
      color: 0x1f201f, normalMap: nTex(Tex.rubN, 4), normalScale: new Vector2(0.8, 0.8), roughnessMap: nTex(Tex.rubORM, 4), roughness: 1.0, metalness: 0.0, envMapIntensity: 0.5
    });
    m.userData.mtA = new Vector4(0, 0.42, 0.30, 0); m.userData.mtB = new Vector4(0, 0, 0.0003, 0);   // reviewer: tyres clearly black (was mud 1.2 / dust 0.9 -> brown-grey)
    m.onBeforeCompile = (shader) => mtPatchMetal(shader, m);
    m.customProgramCacheKey = () => 'mtMetal1';
    return registerXray(m, 0.85);
  })();

  // steel wire rope (tow cables) and fibre rope (anti-ATGM net / lashing).  Tube UV: u along the rope, v around it; `repeat` sets the lay length.
  const ropeTex = (rx, ry) => { const t = Tex.ropeN.clone(); t.repeat.set(rx, ry); t.wrapS = t.wrapT = T.RepeatWrapping; t.needsUpdate = true; return t; };
  MAT.mtCable = registerXray(new MeshStandardMaterial({ color: 0x5a5852, normalMap: ropeTex(5, 1), normalScale: new Vector2(1.4, 1.4), roughness: 0.62, metalness: 0.75, envMapIntensity: 0.7 }), 0.85);
  MAT.mtRope = registerXray(new MeshStandardMaterial({ color: 0x3d4333, normalMap: ropeTex(3, 1), normalScale: new Vector2(1.7, 1.7), roughness: 0.95, metalness: 0.0, envMapIntensity: 0.35 }), 0.85);

  MAT.wood = registerXray(new MeshStandardMaterial({
    color: 0xe6e2da, map: nTex(Tex.woodMap, 1), normalMap: nTex(Tex.woodN, 1), roughness: 0.9, metalness: 0.0
  }), 0.85);
  MAT.canvas = registerXray(new MeshStandardMaterial({
    color: 0xffffff, map: nTex(Tex.canvasMap, 2), normalMap: nTex(Tex.weaveN, 6), normalScale: new Vector2(0.9, 0.9), roughness: 0.95, metalness: 0.0
  }), 0.85);

  // optics: dark coated glass; strong Fresnel + view dependent anti-reflection coating colour
  const mkGlass = (base, coatA, coatB, coatK, physical) => {
    const P = physical ? MeshPhysicalMaterial : MeshStandardMaterial;
    const m = new P(Object.assign({ color: base, roughness: 0.06, metalness: 0.0, envMapIntensity: 2.2, normalMap: nTex(Tex.lensN, 1), normalScale: new Vector2(0.35, 0.35) }, physical || {}));
    m.userData.coatA = new Vector3(...coatA); m.userData.coatB = new Vector3(...coatB); m.userData.coatK = coatK;
    m.onBeforeCompile = (shader) => mtPatchCoat(shader, m);
    m.customProgramCacheKey = () => 'mtCoat' + (physical ? 'P' : 'S');
    return registerXray(m, 0.85);
  };
  MAT.glass = mkGlass(0x070d0c, [0.020, 0.060, 0.090], [0.12, 0.04, 0.18], 0.55);
  MAT.mtLens = mkGlass(0x04070a, [0.020, 0.050, 0.150], [0.06, 0.09, 0.30], 0.65, { clearcoat: 1.0, clearcoatRoughness: 0.04, ior: 1.5, iridescence: 0.18, iridescenceIOR: 1.3, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 300 });   // integrator: blue-violet (photos #3a4a67), iridescence 0.85 -> 0.18 (magenta glints)
  MAT.mtHeadGlass = mkGlass(0x1b1d1c, [0.060, 0.065, 0.060], [0.16, 0.14, 0.10], 0.40, { clearcoat: 0.6, clearcoatRoughness: 0.08, ior: 1.5 });

  MAT.brass = registerXray(new MeshStandardMaterial({ color: 0xc89a4a, roughness: 0.38, metalness: 1.0, envMapIntensity: 1.2 }), 0.85);
  MAT.copper = registerXray(new MeshStandardMaterial({ color: 0xb4703c, roughness: 0.45, metalness: 1.0, envMapIntensity: 1.2 }), 0.85);

  // garage materials (never X-rayed); UVs are scaled in metres by the garage geometry (1 uv unit = 1 tile)
  const tile = (t) => nTex(t, 1);
  MAT.floor = new MeshStandardMaterial({
    map: tile(Tex.concMap), normalMap: tile(Tex.concN), roughnessMap: tile(Tex.concORM), normalScale: new Vector2(0.9, 0.9),
    roughness: 1.0, metalness: 0.0, envMapIntensity: 0.9
  });
  MAT.floorDecal = new MeshStandardMaterial({ map: Tex.floorDecal, transparent: true, roughness: 0.5, metalness: 0.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: 0.9 });
  MAT.tread = new MeshStandardMaterial({
    color: 0xc4cad4, map: tile(Tex.treadMap), normalMap: tile(Tex.treadN), roughnessMap: tile(Tex.treadORM), metalnessMap: tile(Tex.treadORM),
    normalScale: new Vector2(1.3, 1.3), roughness: 1.0, metalness: 1.0, envMapIntensity: 0.8
  });
  MAT.wall = new MeshStandardMaterial({
    map: tile(Tex.corrMap), normalMap: tile(Tex.corrN), normalScale: new Vector2(1.0, 1.0), roughness: 0.62, metalness: 0.65, envMapIntensity: 0.8
  });
  MAT.concrete = new MeshStandardMaterial({
    map: tile(Tex.concMap), normalMap: tile(Tex.concN), roughnessMap: tile(Tex.concORM), roughness: 1.0, metalness: 0.0, envMapIntensity: 0.6
  });
  MAT.hangarSteel = new MeshStandardMaterial({
    color: 0x7d8186, map: nTex(Tex.steelMap, 3), normalMap: nTex(Tex.steelN, 6), roughnessMap: nTex(Tex.steelORM, 3), metalnessMap: nTex(Tex.steelORM, 3), roughness: 1.0, metalness: 1.0, envMapIntensity: 0.9
  });
  MAT.lampEmissive = new MeshBasicMaterial({ color: new Color(6, 5.4, 4.2), toneMapped: false });
  MAT.lampBlue = new MeshBasicMaterial({ color: new Color(1.2, 3.0, 5.0), toneMapped: false });
  MAT.lampOrange = new MeshBasicMaterial({ color: new Color(6.0, 2.4, 0.5), toneMapped: false });
  MAT.edge = new LineBasicMaterial({ color: 0x45d8ff, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
}

/** global X-ray amount 0..1 : exterior fades to hologram, internal modules become visible */
function setXrayAmount(a) {
  U.xray.value = a;
  const tr = a > 0.003, dw = a < 0.35;
  for (const m of xrayMats) { m.transparent = tr; m.depthWrite = dw; }
  MAT.edge.opacity = Math.min(1, a * 1.3) * 0.75;
}

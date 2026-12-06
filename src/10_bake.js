'use strict';
/* ============================================================================
   10_bake.js : GPU texture baking. Every texture in the app is procedurally
   generated at load time by fragment shaders (tileable fbm / worley noise),
   read back and wrapped as ordinary mip-mapped DataTextures.
   [OWNER: materials specialist]  paint palettes (PAINTS), albedo/normal/ORM bakes,
   Relikt ERA face, anti-skid grit, rubber, steel, wood, canvas ...
   Boot-time paint = PAINTS.green (Russian protective green 4BO).
   ============================================================================ */
const Tex = {};
const BAKE = { renderer: null, scene: null, cam: null, quad: null };
const mtBootPaint = 'green';

const GLSL_LIB = /* glsl */`
precision highp float;
varying vec2 vUv;
#define PI 3.14159265359
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec2 h22(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
float vn(vec2 p,vec2 per){
  vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);
  vec2 a=mod(i,per),b=mod(i+1.,per);
  return mix(mix(h21(a),h21(vec2(b.x,a.y)),u.x),mix(h21(vec2(a.x,b.y)),h21(b),u.x),u.y);
}
float vn(vec2 p,float per){ return vn(p,vec2(per)); }
float fbm(vec2 p,vec2 per,int oct,float gain){
  float s=0.,a=.5,n=0.;
  for(int i=0;i<8;i++){ if(i>=oct)break; s+=a*vn(p,per); n+=a; p*=2.; per*=2.; a*=gain; }
  return s/n;
}
float fbm(vec2 p,float per,int oct,float gain){ return fbm(p,vec2(per),oct,gain); }
float ridgeN(vec2 p,float per,int oct){
  float s=0.,a=.5,n=0.;
  for(int i=0;i<8;i++){ if(i>=oct)break; float v=1.-abs(2.*vn(p,per)-1.); s+=a*v*v; n+=a; p*=2.; per*=2.; a*=.5; }
  return s/n;
}
// returns vec2(F1, F2) of periodic cellular noise
vec2 worley2(vec2 p,float per){
  vec2 i=floor(p),f=fract(p); float d1=9.,d2=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y)); vec2 o=h22(mod(i+g,per));
    float d=length(g+o-f); if(d<d1){d2=d1;d1=d;} else if(d<d2){d2=d;}
  }
  return vec2(d1,d2);
}
float worley(vec2 p,float per){ return worley2(p,per).x; }
// cellular noise that also returns a random id of the nearest cell: vec3(F1,F2,id)
vec3 worleyId(vec2 p,float per){
  vec2 i=floor(p),f=fract(p); float d1=9.,d2=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y)); vec2 c=mod(i+g,per); vec2 o=h22(c);
    float d=length(g+o-f); if(d<d1){d2=d1;d1=d;id=h21(c+7.3);} else if(d<d2){d2=d;}
  }
  return vec3(d1,d2,id);
}
float sdRBox(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float sstep(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
#define smoothstep sstep
`;

const BAKE_VS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

function bakeInit(renderer) {
  BAKE.renderer = renderer;
  BAKE.scene = new Scene();
  BAKE.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  BAKE.quad = new Mesh(new PlaneGeometry(2, 2), null);
  BAKE.quad.frustumCulled = false;
  BAKE.scene.add(BAKE.quad);
}

/** Render a fragment shader into an RGBA8 buffer and return a mip-mapped DataTexture. */
function bake(size, fragBody, uniforms = {}, opts = {}) {
  const w = Array.isArray(size) ? size[0] : size, hgt = Array.isArray(size) ? size[1] : size;
  const r = BAKE.renderer;
  const rt = new WebGLRenderTarget(w, hgt, { type: T.UnsignedByteType, format: T.RGBAFormat, depthBuffer: false, stencilBuffer: false });
  rt.texture.colorSpace = T.NoColorSpace;
  uniforms = Object.assign({ uRes: { value: w } }, uniforms);
  const mat = new ShaderMaterial({ uniforms, vertexShader: BAKE_VS, fragmentShader: GLSL_LIB + 'uniform float uRes;\n' + fragBody, depthTest: false, depthWrite: false });
  BAKE.quad.material = mat;
  const prevRT = r.getRenderTarget();
  r.setRenderTarget(rt);
  r.render(BAKE.scene, BAKE.cam);
  const buf = new Uint8Array(w * hgt * 4);
  r.readRenderTargetPixels(rt, 0, 0, w, hgt, buf);
  r.setRenderTarget(prevRT);
  rt.dispose(); mat.dispose();
  if (opts.into) { opts.into.image.data.set(buf); opts.into.needsUpdate = true; return opts.into; }
  const tex = new DataTexture(buf, w, hgt, T.RGBAFormat, T.UnsignedByteType);
  tex.colorSpace = opts.srgb ? T.SRGBColorSpace : T.NoColorSpace;
  tex.wrapS = tex.wrapT = opts.clamp ? T.ClampToEdgeWrapping : T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

/** Build a normal-map bake shader from a height function body `float H(vec2 uv){...}` */
function normalFrag(heightFn, strength) {
  return heightFn + `
void main(){
  float e=1./uRes; float c=H(vUv), r=H(vUv+vec2(e,0.)), u=H(vUv+vec2(0.,e));
  vec3 n=normalize(vec3((c-r)*${strength.toFixed(2)},(c-u)*${strength.toFixed(2)},1.));
  gl_FragColor=vec4(n*.5+.5,1.);
}`;
}
/** same, but the alpha channel carries a mask `float M(vec2 uv)` (unused by three's normal-map sampling, read by the ERA patch) */
function mtNormalFragA(heightFn, maskFn, strength) {
  return heightFn + maskFn + `
void main(){
  float e=1./uRes; float c=H(vUv), r=H(vUv+vec2(e,0.)), u=H(vUv+vec2(0.,e));
  vec3 n=normalize(vec3((c-r)*${strength.toFixed(2)},(c-u)*${strength.toFixed(2)},1.));
  gl_FragColor=vec4(n*.5+.5,M(vUv));
}`;
}

/* ------------------------------ palettes ------------------------------- */
/* base / c1 / c2 are sRGB-coded (0..1) because the bake writes bytes that are tagged sRGB afterwards.
   dust  = linear colour of the dust layer on up-facing surfaces      rough = roughness offset of the paint (+ = chalkier)
   eraCover = 0 grey sand coating on the ERA covers .. 1 covers repainted in the camouflage colour     snow = 0..1 snow on up faces */
const PAINTS = {
  /* 4BO "protective green": desaturated grey-olive, matte-satin (aggregate hue / saturation / tone matched to Army-2020/2022/2023 photographs) */
  /* integrator retune (garage-view colour check against the photos: deck/glacis median was (143,139,120) = khaki; target green-dominant like 2396 (110,119,97)) */
  green:  { cn: '俄式 4BO 保护绿 (T-90M 标准)', style: 2, base: [0.216, 0.273, 0.204], c1: [0.24, 0.30, 0.20], c2: [0.30, 0.36, 0.25], dust: [0.125, 0.13, 0.112], rough: 0.00, eraCover: 0.0 },
  camo3:  { cn: '三色迷彩 · 绿/棕/沙', style: 0, base: [0.255, 0.292, 0.205], c1: [0.185, 0.130, 0.088], c2: [0.420, 0.365, 0.255], dust: [0.16, 0.15, 0.12], rough: 0.02, eraCover: 0.0 },
  camo2:  { cn: '双色迷彩 · 绿/褐', style: 0, cov: 0.035, base: [0.262, 0.300, 0.215], c1: [0.170, 0.125, 0.085], c2: [0.262, 0.300, 0.215], dust: [0.15, 0.14, 0.115], rough: 0.02, eraCover: 0.0 },
  ambush: { cn: '点状迷彩 (绿/黑/沙)', style: 1, base: [0.262, 0.300, 0.212], c1: [0.085, 0.100, 0.070], c2: [0.400, 0.350, 0.250], dust: [0.15, 0.14, 0.115], rough: 0.02, eraCover: 0.0 },
  desert: { cn: '沙漠三色 (T-90MS 展示涂装)', style: 4, base: [0.700, 0.595, 0.425], c1: [0.540, 0.420, 0.285], c2: [0.330, 0.265, 0.205], dust: [0.30, 0.245, 0.175], rough: 0.05, eraCover: 0.85 },
  winter: { cn: '冬季白涂装', style: 3, base: [0.242, 0.288, 0.236], c1: [0.27, 0.19, 0.125], c2: [0.50, 0.44, 0.31], dust: [0.30, 0.29, 0.28], rough: 0.08, eraCover: 0.7, snow: 1 },
  grey:   { cn: '深灰 / 阅兵', style: 2, base: [0.190, 0.205, 0.222], c1: [0.2, 0.2, 0.2], c2: [0.2, 0.2, 0.2], dust: [0.075, 0.075, 0.078], rough: -0.06, eraCover: 0.35 }
};
{ // PAINTS is iterated by the UI in key order: make the boot paint the first option so the drop-down shows what is actually on the tank
  const first = {}; first[mtBootPaint] = PAINTS[mtBootPaint];
  for (const k in PAINTS) if (k !== mtBootPaint) first[k] = PAINTS[k];
  for (const k of Object.keys(PAINTS)) delete PAINTS[k];
  Object.assign(PAINTS, first);
}

const CAMO_FRAG = /* glsl */`
uniform vec3 uBase,uC1,uC2; uniform float uStyle, uCov;
void main(){
  vec2 uv=vUv;
  vec2 w=vec2(fbm(uv*3.,3.,4,.5),fbm(uv*3.+vec2(5.2,1.3),3.,4,.5))-.5;
  vec2 q=uv+w*.2;
  float n1=fbm(q*5.,5.,6,.52), n2=fbm(q*5.+vec2(2.7,9.1),5.,6,.52);
  vec3 col=uBase;
  if(uStyle<.5){                         // blotch camouflage (3 or 2 colours)
    float a=smoothstep(.585-uCov,.605-uCov,n1), b=smoothstep(.60-uCov,.62-uCov,n2);
    col=mix(col,uC1,a); col=mix(col,uC2,b*(1.-.55*a));
  } else if(uStyle<1.5){                 // ambush: blotches + dots
    float a=smoothstep(.58,.60,n1)*.92, b=smoothstep(.59,.61,n2)*.92;
    col=mix(col,uC1,a); col=mix(col,uC2,b*(1.-a));
    vec2 p=q*64.; vec2 cell=floor(p); float rnd=h21(mod(cell,64.)); float d=worley(p,64.);
    float dm=smoothstep(.34,.28,d)*step(.42,rnd);
    col=mix(col,rnd>.72?uC2:uC1,dm);
  } else if(uStyle<2.5){                 // single colour: faint tonal drift only
    col*=.975+.05*n1;
  } else if(uStyle<3.5){                 // winter white wash over the green, worn through in places
    vec3 snow=vec3(.66,.68,.70)*(.94+.1*fbm(uv*40.,40.,4,.5));
    float m=smoothstep(.535,.61,n1)*.62+smoothstep(.60,.68,fbm(q*14.,14.,4,.5))*.24;
    col=mix(snow,uBase*.85,m);
  } else {                               // desert: large angular patches (voronoi), warped, three tones
    vec2 pp=(q+(vec2(fbm(uv*7.+3.1,7.,4,.5),fbm(uv*7.+8.3,7.,4,.5))-.5)*.10)*3.;
    vec3 wi=worleyId(pp,3.);
    float sel=wi.z;
    col=sel<.38?uBase:(sel<.70?uC1:uC2);
    float edge=smoothstep(.0,.035,wi.y-wi.x);
    col=mix(col*.88,col,edge);           // thin darker rim between patches (paint overspray edge)
  }
  // sun fading / repaint drift / fine paint grain
  float fade=fbm(uv*2.+vec2(1.7,4.1),2.,4,.5);
  col=mix(col,col*1.07+vec3(.010,.009,.005),smoothstep(.6,.85,fade)*.30);
  float tone=vn(uv*vec2(9.,7.)+3.3,vec2(9.,7.));
  col*=.975+.05*tone;
  col*=.955+.09*fbm(uv*256.,256.,3,.55);
  col*=1.-smoothstep(.64,.9,fbm(uv*4.+vec2(8.,2.),4.,5,.5))*.14;       // faint grime blotches
  gl_FragColor=vec4(col,1.);
}`;

/** update the preset-dependent shading uniforms (dust colour, roughness offset, ERA cover repaint, snow, linear base colour) */
function mtApplyPaintUniforms(name) {
  const p = PAINTS[name] || PAINTS[mtBootPaint];
  if (typeof U === 'undefined' || !U.mtDust) return;
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  U.mtDust.value.set(p.dust[0], p.dust[1], p.dust[2]);
  U.mtRough.value = p.rough || 0;
  U.mtEraCover.value = p.eraCover || 0;
  U.mtSnow.value = p.snow || 0;
  U.mtPaintCol.value.set(lin(p.base[0]), lin(p.base[1]), lin(p.base[2]));
}

/** (re-)bake the paint albedo for a preset and update the preset-dependent shading uniforms */
function applyPaint(name) {
  const p = PAINTS[name] || PAINTS[mtBootPaint];
  const u = {
    uBase: { value: new Vector3(...p.base) }, uC1: { value: new Vector3(...p.c1) }, uC2: { value: new Vector3(...p.c2) }, uStyle: { value: p.style }, uCov: { value: p.cov || 0 }
  };
  Tex.camo = bake(2048, CAMO_FRAG, u, { srgb: true, into: Tex.camo || undefined });
  mtApplyPaintUniforms(name);
  return Tex.camo;
}

/* ------------------------------ texture set ----------------------------- */
function bakeAllTextures(renderer, progress) {
  const mtT0 = performance.now();
  bakeInit(renderer);
  Tex.bakeLaps = {};
  let mtLapName = null, mtLapT = mtT0;
  const P = (m) => { const now = performance.now(); if (mtLapName) Tex.bakeLaps[mtLapName] = Math.round(now - mtLapT); mtLapName = m; mtLapT = now; progress && progress(m); };

  // tileable noise atlas (R: soft 6, G: 24, B: ridged, A: fine)
  P('noise');
  Tex.noise = bake(512, `void main(){
    vec2 uv=vUv;
    gl_FragColor=vec4(fbm(uv*6.,6.,6,.55),fbm(uv*24.+3.7,24.,5,.55),ridgeN(uv*10.+1.3,10.,5),fbm(uv*96.+9.1,96.,3,.6));
  }`);

  // paint albedo (2048, sRGB) -- first baking creates the texture, later re-bakes (applyPaint) reuse it
  P('paint albedo');
  Tex.camo = null;
  applyPaint(mtBootPaint);

  // painted steel detail: normal (orange peel + undulation + sparse pits + brush marks) and ORM (G = roughness variation)
  P('paint');
  Tex.paintN = bake(1024, normalFrag(`
    float H(vec2 uv){
      float peel=fbm(uv*110.,110.,3,.55)*.55+fbm(uv*48.,48.,3,.55)*.45;             // orange peel, 4-10 mm wavelength
      float und=fbm(uv*7.,7.,3,.5)*1.4+fbm(uv*20.,20.,3,.5)*.7;                      // plate waviness 3-7 cm (rolled / welded sheet)
      vec3 wid=worleyId(uv*16.,16.); float pit=smoothstep(.10,.0,wid.x)*step(.86,wid.z);   // sparse pits and dings
      float brush=fbm(vec2(uv.x*220.,uv.y*9.),vec2(220.,9.),3,.5)*.35;               // roller / brush marks
      return peel*.55+und*.50-pit*.9+brush*.25;
    }`, 1.9));
  Tex.paintORM = bake(1024, `void main(){
    vec2 uv=vUv;
    float n=fbm(uv*12.,12.,5,.55), m=fbm(uv*50.+4.,50.,3,.55);
    gl_FragColor=vec4(1.-.12*n, .70+.12*n+.08*m, 0., 1.);
  }`);

  // anti-skid / sand coating: tileable coarse grain normal (4 repeats per metre)
  P('grit');
  Tex.gritN = bake(1024, normalFrag(`
    float H(vec2 uv){
      float g=1.-smoothstep(0.,.62,worley(uv*150.,150.));
      float g2=1.-smoothstep(0.,.55,worley(uv*260.+3.1,260.));
      return g*.65+g2*.45+fbm(uv*40.,40.,3,.5)*.18;
    }`, 4.6));

  // bare / dark steel (tracks, wheels, barrel, internals): neutral steel, sparse rust, scratches
  P('steel');
  Tex.steelMap = bake(1024, `void main(){
    vec2 uv=vUv;
    float n=fbm(uv*10.,10.,6,.55), n2=fbm(uv*40.,40.,4,.5);
    float rust=smoothstep(.64,.86,fbm(uv*6.+vec2(3.,1.),6.,5,.55));
    float scr=smoothstep(.9,1.,fbm(vec2(uv.x*120.,uv.y*3.),vec2(120.,3.),3,.5));
    vec3 steel=vec3(.40,.41,.42)*(.72+.5*n)*(.9+.2*n2);
    vec3 rustc=vec3(.30,.17,.10)*(.55+.9*n2);
    vec3 col=mix(steel,rustc,rust*.18);
    col=mix(col,vec3(.62,.63,.65),scr*.30);
    gl_FragColor=vec4(col,1.);
  }`, {}, { srgb: true });
  Tex.steelN = bake(1024, normalFrag(`
    float H(vec2 uv){
      float g=fbm(vec2(uv.x*200.,uv.y*8.),vec2(200.,8.),3,.6);
      float pit=smoothstep(.24,.02,worley(uv*55.,55.));
      float rust=smoothstep(.64,.86,fbm(uv*6.+vec2(3.,1.),6.,5,.55))*fbm(uv*90.,90.,3,.6);
      return g*.25+fbm(uv*30.,30.,4,.55)*.35-pit*.5+rust*.7;
    }`, 4.0));
  Tex.steelORM = bake(1024, `void main(){
    vec2 uv=vUv;
    float rust=smoothstep(.64,.86,fbm(uv*6.+vec2(3.,1.),6.,5,.55));
    float n=fbm(uv*20.,20.,4,.55);
    gl_FragColor=vec4(1.-.3*rust, .54+.30*n+.16*rust, mix(.94,.18,rust), 1.);
  }`);

  // concrete floor
  P('concrete');
  Tex.concMap = bake(1024, `void main(){
    vec2 uv=vUv;
    float n=fbm(uv*8.,8.,6,.55), n2=fbm(uv*60.,60.,4,.6);
    vec2 wv=worley2(uv*7.,7.); float crack=smoothstep(.035,.0,wv.y-wv.x);
    float spk=h21(floor(uv*512.));
    vec3 col=vec3(.30,.30,.31)*(.7+.6*n)*(.85+.3*n2);
    col*=1.-crack*.5; col+=(spk-.5)*.05;
    float oil=smoothstep(.62,.8,fbm(uv*3.+vec2(4.,7.),3.,5,.55)); col*=1.-oil*.45;
    gl_FragColor=vec4(col,1.);
  }`, {}, { srgb: true });
  Tex.concN = bake(1024, normalFrag(`
    float H(vec2 uv){
      vec2 wv=worley2(uv*7.,7.); float crack=smoothstep(.04,.0,wv.y-wv.x);
      return fbm(uv*40.,40.,5,.6)*.6+fbm(uv*160.,160.,2,.5)*.3-crack*.8;
    }`, 4.0));
  Tex.concORM = bake(1024, `void main(){
    vec2 uv=vUv; float n=fbm(uv*10.,10.,5,.55);
    float oil=smoothstep(.62,.8,fbm(uv*3.+vec2(4.,7.),3.,5,.55));
    gl_FragColor=vec4(.8+.2*n, mix(.55+.35*n,.25,oil), 0.0, 1.);
  }`);

  // floor decal (non tiling, covers 44 x 44 m): markings, oil, tyre/track marks
  P('floor decal');
  Tex.floorDecal = bake(2048, `
  float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float t=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*t); }
  void main(){
    vec2 p=(vUv-.5)*44.; float r=length(p);
    vec4 col=vec4(0.);
    // turntable ring hazard stripes
    float ring=smoothstep(7.15,7.2,r)*smoothstep(7.95,7.9,r);
    float stripe=step(.5,fract((p.x+p.y)*.9));
    vec3 haz=mix(vec3(.04),vec3(.78,.58,.05),stripe);
    float wear=fbm(vUv*40.,40.,4,.5);
    haz*=.55+.55*wear;
    col=mix(col,vec4(haz,.92),ring*step(.25,wear+.2));
    // thin white lines
    float ln=smoothstep(.09,.05,abs(r-8.2)); col=mix(col,vec4(.7,.7,.66,.75*(.4+.6*wear)),ln);
    // rectangular work-area border
    float b=max(abs(p.x)-15.,abs(p.y)-17.); float bl=smoothstep(.1,.06,abs(b));
    col=mix(col,vec4(.78,.58,.05,.8*(.3+.7*wear)),bl);
    // track marks coming in from the rear (+z is rear in the world)
    for(int i=0;i<2;i++){
      float sx=(float(i)-.5)*3.3;
      float cx=sx+sin(p.y*.12+float(i))*1.3*(1.-smoothstep(-8.,18.,p.y)*.0);
      float d=abs(p.x-cx-0.0); float m=smoothstep(.45,.2,d)*smoothstep(-6.,-10.,-p.y)*step(6.,p.y)*smoothstep(21.,17.,p.y);
      float tr=fbm(vUv*vec2(60.,24.),vec2(60.,24.),3,.5);
      col=mix(col,vec4(.02,.02,.025,.55),m*smoothstep(.35,.7,tr)*.9);
    }
    // oil stains
    float oil=smoothstep(.74,.84,fbm(vUv*6.+vec2(2.,9.),6.,5,.55)); col=mix(col,vec4(.01,.01,.012,.7),oil*step(7.4,r));
    float oil2=smoothstep(.7,.8,fbm(vUv*9.+vec2(11.,3.),9.,5,.55)); col=mix(col,vec4(.03,.02,.01,.5),oil2*step(7.4,r)*.7);
    gl_FragColor=col;
  }`, {}, { srgb: true, clamp: true });

  // tread plate (diamond) used on the turntable
  P('tread plate');
  const treadH = `
    float H(vec2 uv){
      vec2 p=uv*14.; vec2 cell=floor(p); vec2 f=fract(p)-.5;
      float alt=mod(cell.x+cell.y,2.); float ang=alt<.5?.785398:-.785398;
      f=rot(ang)*f; float d=length(vec2(f.x/.40,f.y/.11));
      float lug=smoothstep(1.,.65,d);
      return lug*.9+fbm(uv*50.,50.,3,.5)*.12;
    }`;
  Tex.treadN = bake(1024, normalFrag(treadH, 7.0));
  Tex.treadMap = bake(512, `void main(){ vec2 uv=vUv; float n=fbm(uv*9.,9.,5,.5); float n2=fbm(uv*50.,50.,3,.5);
    vec3 c=vec3(.20,.215,.235)*(.7+.6*n)*(.9+.2*n2); float rust=smoothstep(.68,.82,fbm(uv*5.+vec2(1.,6.),5.,5,.55)); c=mix(c,vec3(.24,.15,.10),rust*.26);
    gl_FragColor=vec4(c,1.); }`, {}, { srgb: true });
  Tex.treadORM = bake(512, `void main(){ vec2 uv=vUv; float n=fbm(uv*14.,14.,4,.55); gl_FragColor=vec4(1.,.56+.28*n,.85,1.); }`);

  /* ---- Relikt reactive-armour cassette face (UV 0..1 = one cassette face).
     Real blocks (see photos): a flat cover plate with a dark-grey sand-textured coating, four recessed round bolt pockets near the corners,
     a thin gap/groove around the cover and a green painted frame / mounting flange.  eraN.a = cover mask (read by the ERA patch). ---- */
  P('era');
  Tex.eraMap = bake(1024, `void main(){
    vec2 uv=vUv, p=uv-.5;
    float rr=sdRBox(p,vec2(.462),.03);
    float cover=smoothstep(.004,-.004,rr);
    float n=fbm(uv*10.,10.,4,.55), n2=fbm(uv*64.,64.,3,.5), n3=fbm(uv*300.,300.,2,.55);
    // green painted frame (flange / housing) with soft dirt
    vec3 green=vec3(.285,.315,.225)*(.80+.40*n)*(.93+.14*n2);
    green=mix(green,vec3(.20,.19,.15),smoothstep(.55,.85,fbm(uv*5.+vec2(7.,1.),5.,4,.55))*.35);
    // sand-textured dark-grey coating with bright flecks, pits and frosty dust haze
    float sp=h21(floor(uv*700.));
    vec3 coat=vec3(.178,.184,.186)*(.84+.32*n)*(.66+.68*n3);
    coat=mix(coat,vec3(.66,.66,.64),smoothstep(.90,1.,sp)*.80);
    coat*=1.-smoothstep(.12,.0,sp)*.5;
    float haze=smoothstep(.55,.9,fbm(uv*6.+vec2(2.,7.),6.,5,.55));
    coat=mix(coat,vec3(.22,.22,.21),haze*.16);
    vec3 col=mix(green,coat,cover);
    // groove around the cover plate and the shadow it throws on the frame
    col*=1.-smoothstep(.012,.002,abs(rr-.006))*.65;
    col*=1.-smoothstep(.0,.03,rr)*smoothstep(.05,.0,rr)*(1.-cover)*.35;
    // bolt pockets (4) with painted bolt heads
    vec2 pq=abs(p)-vec2(.372); float pd=length(pq);
    col=mix(col,vec3(.03,.032,.03),smoothstep(.066,.058,pd)*.88*cover);
    col=mix(col,green*.62,smoothstep(.036,.030,pd)*cover);
    col+=vec3(.02)*smoothstep(.070,.066,pd)*(1.-smoothstep(.066,.060,pd))*cover;     // lit rim of the pocket
    // thin dirt / rust drips running down (-v) from every bolt pocket
    for(int i=0;i<4;i++){
      float fi=float(i); vec2 c=vec2(mod(fi,2.)*2.-1.,floor(fi/2.)*2.-1.)*.372; vec2 d=p-c;
      float len=.10+.16*h21(c+fi*3.1);
      float wob=(fbm(vec2(d.y*40.,fi*1.7),vec2(40.,4.),2,.5)-.5)*.014;
      float dr=smoothstep(.014+.006*h21(c*7.),.0,abs(d.x+wob))*smoothstep(.012,-.01,d.y)*smoothstep(-len,-len*.35,d.y);
      col=mix(col,col*vec3(.50,.40,.33),dr*.42*cover);
    }
    gl_FragColor=vec4(col,1.); }`, {}, { srgb: true });
  Tex.eraN = bake(1024, mtNormalFragA(`
    float H(vec2 uv){ vec2 p=uv-.5; float rr=sdRBox(p,vec2(.462),.03);
      float cover=smoothstep(.004,-.004,rr);
      float bevel=smoothstep(.0,-.025,rr);
      float h=cover*(.55+.45*bevel);
      h-=smoothstep(.014,.002,abs(rr-.006))*.9;
      vec2 pq=abs(p)-vec2(.372); float pd=length(pq);
      h-=smoothstep(.066,.058,pd)*1.1; h+=smoothstep(.036,.030,pd)*.8;
      float g=1.-smoothstep(0.,.62,worley(uv*330.,330.));
      h+=cover*(g*.20+fbm(uv*160.,160.,2,.5)*.10);
      return h; }`, `
    float M(vec2 uv){ vec2 p=uv-.5; return smoothstep(.004,-.004,sdRBox(p,vec2(.462),.03)); }`, 5.0));

  // corrugated wall panels
  P('wall');
  Tex.corrN = bake(1024, normalFrag(`
    float H(vec2 uv){
      float s=sin(uv.x*PI*2.*24.); s=sign(s)*pow(abs(s),.6);
      return s*.5+fbm(uv*30.,30.,4,.5)*.12;
    }`, 6.0));
  Tex.corrMap = bake(1024, `void main(){ vec2 uv=vUv;
    float n=fbm(uv*6.,6.,5,.55); float n2=fbm(uv*30.,30.,4,.5);
    vec3 c=vec3(.16,.18,.20)*(.6+.8*n)*(.9+.2*n2);
    float streak=smoothstep(.55,.85,fbm(vec2(uv.x*40.,uv.y*2.),vec2(40.,2.),4,.5)); c=mix(c,vec3(.22,.12,.07),streak*.5*(1.-uv.y));
    c*=.75+.25*smoothstep(0.,.35,uv.y);
    gl_FragColor=vec4(c,1.); }`, {}, { srgb: true });

  // weathered wood (unditching log, crates, tool handles): silver-grey with grain running along V
  P('wood');
  Tex.woodMap = bake(512, `void main(){ vec2 uv=vUv;
    float g=fbm(vec2(uv.x*40.,uv.y*3.),vec2(40.,3.),5,.55);
    float rings=sin((uv.x*5.+g*1.6)*PI*8.)*.5+.5;
    vec3 c=mix(vec3(.158,.142,.122),vec3(.330,.310,.280),rings*.55+g*.45);
    c*=.78+.34*fbm(uv*vec2(80.,6.),vec2(80.,6.),3,.5);
    float crack=smoothstep(.015,.0,abs(fbm(vec2(uv.x*7.,uv.y*1.),vec2(7.,1.),3,.5)-.5)-.0)*.45; c*=1.-crack*.65;
    c=mix(c,vec3(.37,.365,.35),smoothstep(.40,.78,fbm(uv*4.+vec2(1.,3.),4.,4,.5))*.55);   // sun-bleached silver-grey
    c=mix(c,vec3(.10,.085,.07),smoothstep(.62,.85,fbm(uv*vec2(14.,3.)+vec2(5.,1.),vec2(14.,3.),4,.55))*.5);   // damp / oil dark patches
    gl_FragColor=vec4(c,1.); }`, {}, { srgb: true });
  Tex.woodN = bake(512, normalFrag(`
    float H(vec2 uv){ float g=fbm(vec2(uv.x*50.,uv.y*4.),vec2(50.,4.),4,.6); float ring=sin(uv.x*PI*2.*20.+g*4.)*.5+.5; return g*.55+ring*.25+fbm(uv*vec2(120.,10.),vec2(120.,10.),3,.5)*.2; }`, 2.4));

  // fabric / canvas weave
  P('weave');
  Tex.weaveN = bake(512, normalFrag(`
    float H(vec2 uv){ vec2 p=uv*64.; float a=sin(p.x*PI*2.)*.5+.5, b=sin(p.y*PI*2.)*.5+.5; float chk=mod(floor(p.x)+floor(p.y),2.);
      return mix(a,b,chk)*.6+fbm(uv*128.,128.,2,.5)*.2; }`, 3.0));

  // rubber / generic grain
  Tex.grainN = bake(512, normalFrag(`
    float H(vec2 uv){ return fbm(uv*80.,80.,4,.6)*.7+fbm(uv*240.,240.,2,.5)*.3; }`, 4.0));
  Tex.grainORM = bake(256, `void main(){ vec2 uv=vUv; float n=fbm(uv*20.,20.,4,.5); gl_FragColor=vec4(1.,.75+.2*n,0.,1.); }`);

  // road-wheel rubber: fine grain + micro cracks (worley ridges) + mould flash line
  P('rubber');
  Tex.rubN = bake(1024, normalFrag(`
    float H(vec2 uv){
      vec2 wv=worley2(uv*22.,22.); float crack=smoothstep(.07,.0,wv.y-wv.x)*step(.55,fbm(uv*9.,9.,3,.5));
      float grain=fbm(uv*220.,220.,3,.6)*.5+fbm(uv*60.,60.,3,.55)*.5;
      float flash=smoothstep(.006,.0,abs(fract(uv.y*2.)-.5)-.0)*.4;
      return grain*.7-crack*.9+flash;
    }`, 3.2));
  Tex.rubORM = bake(512, `void main(){ vec2 uv=vUv; float n=fbm(uv*18.,18.,4,.55); float cr=smoothstep(.45,.8,fbm(uv*7.+vec2(3.,5.),7.,4,.55));
    gl_FragColor=vec4(1., .66+.2*n+.12*cr, 0., 1.); }`);

  // canvas / tarpaulin colour variation (olive-khaki) used with MAT.canvas
  Tex.canvasMap = bake(512, `void main(){ vec2 uv=vUv; float n=fbm(uv*5.,5.,4,.55); float n2=fbm(uv*40.,40.,3,.5);
    vec3 c=vec3(.30,.29,.20)*(.78+.4*n)*(.9+.2*n2);
    float fold=smoothstep(.0,.04,abs(fbm(uv*3.+vec2(2.,2.),3.,4,.5)-.5)); c*=.82+.18*fold;
    gl_FragColor=vec4(c,1.); }`, {}, { srgb: true });

  // twisted rope / wire rope strands: diagonal strand ridges (integer coefficients -> seamless), fine fibre noise
  P('rope');
  Tex.ropeN = bake(512, normalFrag(`
    float H(vec2 uv){
      float ph=uv.x*6.+uv.y*6.;                                   // 6 strands around, one twist every 1/6 of the tile
      float strand=pow(.5+.5*sin(ph*PI*2.),1.6);
      float wires=.5+.5*sin((uv.x*36.+uv.y*6.)*PI*2.);            // fine wires inside every strand
      return strand*.8+wires*.18*strand+fbm(uv*vec2(60.,12.),vec2(60.,12.),3,.5)*.16;
    }`, 3.4));

  // lens smudge (fine dust film / fingerprints) for optics
  Tex.lensN = bake(512, normalFrag(`
    float H(vec2 uv){ float smudge=smoothstep(.55,.8,fbm(uv*4.+vec2(2.,6.),4.,5,.55)); return fbm(uv*60.,60.,3,.5)*.12+smudge*.5; }`, 1.5));
  if (mtLapName) Tex.bakeLaps[mtLapName] = Math.round(performance.now() - mtLapT);
  Tex.bakeMs = Math.round(performance.now() - mtT0);          // boot-time cost of all GPU bakes (ms), for diagnostics
}

/* --------------- canvas-drawn decals (tactical numbers; the battle-damage marks live in 72_damage_marks.js) --------------- */
function makeNumberDecal(text) {
  const c = makeCanvas(512, 256), g = c.getContext('2d');
  g.clearRect(0, 0, 512, 256);
  g.font = 'bold 190px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 16; g.strokeStyle = 'rgba(15,15,15,.92)'; g.strokeText(text, 256, 132);
  g.fillStyle = 'rgba(235,232,222,.93)'; g.fillText(text, 256, 132);
  // wear
  const id = g.getImageData(0, 0, 512, 256), d = id.data, rng = new RNG(5);
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 0 && rng.next() < .12) d[i + 3] *= rng.range(0, .55); }
  g.putImageData(id, 0, 0);
  const t = new CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

'use strict';
/* ============================================================================
   72_damage_marks.js : persistent battle-damage marks for the exterior view.
   [OWNER: marks specialist]   prefix dm / DM
   contract:  makeDamageMark(spec) -> THREE.Group      dmWarm()
   Every mark = 1..2 transparent MeshStandardMaterial quads (albedo+alpha, normal,
   roughness/metalness, emissive maps baked on the GPU, cached per look+variant)
   + small real 3-D bare-steel meshes (lips, exit petals, shavings, bolt stubs).
   Texture bakes: one fragment program per family (A radial impacts, B blotches /
   ERA scar / gouge) + one "derive" program (height -> normal, ORM, emissive).
   Nothing is built at boot; everything is lazy (or pre-built by dmWarm()).
   ============================================================================ */
const DM = { ready: false, scene: null, cam: null, quad: null, matA: null, matB: null, matD: null, scratch: null, sets: new Map(), plane: null, warmMs: 0, bakes: 0, VAR: 4, SIZE: 512 };

const DM_GLSL = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D uNoise;
uniform vec4 uSeed;
uniform float uOut;
float dmS(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
float dmH1(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec2 dmH2(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
vec4 dmN(vec2 q,float l){ return textureLod(uNoise,q+uSeed.xy,l); }
float dmLod(float k,float r){ return max(0.,log2(2.*k/max(r,.03))); }
float dmBox(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
// scattered round / elongated spots on a jittered grid; rnd = random id of the spot
float dmSpots(vec2 p,float dens,float size,float keep,vec2 ax,float elong,out float rnd){
  vec2 g=p*dens+uSeed.zw*7.; vec2 id=floor(g), f=fract(g);
  vec2 o=dmH2(id+uSeed.xy*31.); rnd=dmH1(id+17.3+uSeed.zw);
  vec2 v=f-(.27+.46*o);
  float vr=dot(v,ax), vt=dot(v,vec2(-ax.y,ax.x));
  float dd=length(vec2(vr/elong,vt));
  float rad=size*(.35+.65*fract(rnd*7.13));
  return dmS(rad,rad*.5,dd)*step(1.-keep,fract(rnd*3.77+.19));
}
vec3 dmTemper(float t){   // oxide colours of heated steel: 0 = hottest (grey-black scale) .. 1 = untouched
  vec3 c=mix(vec3(.034,.034,.038),vec3(.050,.072,.135),dmS(.10,.36,t));
  c=mix(c,vec3(.105,.070,.085),dmS(.36,.54,t));
  c=mix(c,vec3(.215,.160,.085),dmS(.54,.74,t));
  return c;
}
`;

/* ---------------- family A : radial impacts (entry / exit / dent / HE crater) ---------------- */
const DM_FRAG_A = DM_GLSL + /* glsl */`
uniform vec4 uHole,uShape,uLip,uBowl,uBare,uTint,uSoot,uStreak,uSplash,uPits,uMisc,uObl;
uniform vec4 uHarm[6];
uniform vec4 uCrk[8];
void main(){
  vec2 p=(vUv-.5)*2.; float r=length(p); vec2 dv=p/max(r,1e-4); float a=atan(p.y,p.x);
  float an1=textureLod(uNoise,uSeed.zw+dv*.11,0.).r;
  float an2=textureLod(uNoise,uSeed.zw+vec2(.31,.17)+dv*.42,dmLod(.42,r)).r;
  float an3=textureLod(uNoise,uSeed.wz+vec2(.57,.23)+dv*.9,dmLod(.9,r)).g;
  vec4 n1=dmN(p*.25,0.), n2=dmN(p*.61+vec2(.37,.11),.3), n3=dmN(p*1.7+vec2(.71,.53),1.6);
  // ---- outline of the hole
  float R0=uHole.x, hs=0.;
  for(int i=0;i<6;i++) hs+=uHarm[i].y*cos(uHarm[i].x*a+uHarm[i].z);
  float R=R0*(1.+hs+uHole.y*(an2-.5)*2.+uHole.z*(an3-.5)*2.);
  float d=r-R, hasHole=step(1e-4,R0);
  float cav=dmS(.004,-.004,d)*hasHole;
  // ---- bowl of a dent / crater
  float hasBowl=step(1e-4,uBowl.x);
  float bR=uBowl.x*(1.+.6*hs+.16*(an2-.5)); float rb=r/max(bR,1e-4);
  float bowl=hasBowl*pow(max(0.,1.-rb*rb),1.3);
  float inB=hasBowl*dmS(1.04,.96,rb);
  float rim=hasBowl*exp(-pow((r-bR*1.07)/uBowl.w,2.))*(.45+1.1*an2);
  float td=mix(d,r-bR*(1.+.5*(an2-.5)+.4*(n2.g-.5)),hasBowl*(1.-hasHole));                 // distance from the hot zone
  // ---- oblique hit: scoop on the incoming (-x) side
  float ob=uObl.x; float Rr=max(R0,uBowl.x);
  float sc=ob*dmS(Rr*1.0,Rr*.35,abs(p.y)*(1.+.9*dmS(0.,-Rr*4.,p.x)))*dmS(-Rr*4.4,-Rr*1.6,p.x)*step(p.x,0.)*(1.-cav);
  // ---- paint stripped: primer rim, then bare steel
  float hR=uBare.x*(1.+uMisc.x*(an1-.5)*2.+.35*(an2-.5));
  hR*=1.-ob*.35*dv.x;
  float bf=(hR-r)/max(uBare.x,1e-4);
  float f=bf+uBare.y*((n1.g-.5)*1.6+(n2.g-.5)*.9+(n3.g-.5)*.4);
  float bare=dmS(-.02,.02,f), core=dmS(.025,.075,f);
  float isl=dmS(0.,.035,n2.g*.6+n3.g*.4-mix(.86,.585,clamp(1.-bf*1.5,0.,1.)))*uBare.w*dmS(.02,.10,td);
  bare*=1.-isl; core*=1.-isl;
  float cf=n2.g*.5+n3.g*.5-mix(.61,.86,clamp(-bf*uBare.z,0.,1.));
  float cg=step(bf,.05)*dmS(1.0,.75,r);
  bare=max(max(bare,dmS(0.,.03,cf)*cg),sc); core=max(max(core,dmS(.03,.075,cf)*cg),sc);
  // ---- steel colour with temper tint
  float t=clamp(td/max(uTint.x,1e-3)+(an2-.5)*.45+(n2.g-.5)*.45,0.,1.);
  float fib=.80+.40*an3;
  vec3 steel=vec3(.205,.200,.190)*uTint.z*(.86+.28*n3.g)*mix(1.,fib,dmS(uBare.x,0.,r));
  vec3 st=mix(steel,dmTemper(t)*(.8+.4*n3.g),uTint.y*(1.-dmS(.55,1.,t)));
  float filmS=dmS(uTint.x*3.6,uTint.x*.4,td)*(.3+.9*n2.g)*.72;                 // smoky film on the steel near the hole
  st=mix(st,vec3(.050,.043,.036),filmS);
  // dent bowl: dark worked metal, bright mushroom ring near the shoulder, radial scuffs
  float ringB=exp(-pow((rb-.78)/.2,2.))*(.4+1.2*an3)*(1.-uShape.z);
  vec3 bw=mix(steel*.30,dmTemper(.22+.5*n2.g)*.8,.5*uTint.y)*(.7+.5*n3.g);
  bw=mix(bw,steel*1.0,clamp(ringB,0.,1.)*.7);
  bw=mix(bw,vec3(.04,.038,.036),dmS(.5,.0,rb)*.55*(.5+n2.g));
  bw=mix(bw,vec3(.045,.04,.035)*(.6+.8*n3.g),uShape.z*.8);
  st=mix(st,bw,inB);
  st=mix(st,steel*1.35,sc*.7);
  // ---- soot
  vec2 sp=p-vec2(uSoot.z,0.); sp.x/=uSoot.w; float sr=length(sp)/max(uSoot.x,1e-3);
  float soot=uSoot.y*dmS(1.,.22,sr+(n1.r-.5)*.9+(n1.g-.5)*.4+(n2.g-.5)*.14);
  float burn=dmS(-.26,0.,bf)*(1.-bare)*.72*(.6+.8*n2.g);
  // ---- radial splash streaks (rod residue / burnt-paint star): a few long + many short
  float rv=textureLod(uNoise,uSeed.zw+vec2(.77,.41)+dv*uStreak.x,dmLod(uStreak.x,r)+.5).g;
  float sl=uStreak.y*(.28+1.4*dmS(.42,.80,rv))*(.75+.5*an1);
  float stk=dmS(sl,sl*.18,r)*dmS(.50,.62,rv);
  float sl2=uStreak.y*.52*(.5+an2);
  stk=max(stk,dmS(sl2,sl2*.25,r)*dmS(.54,.66,an3)*.7*dmS(.35,.6,an2+rv*.4));
  stk*=uStreak.z*(1.-cav)*dmS(Rr*.9,Rr*1.25,r)*(.55+.9*n2.g);
  // ---- splash droplets, fragment pits
  float rn1,rn2,rn3,rn4;
  float ann=dmS(uSplash.x,uSplash.x*1.3,r)*dmS(uSplash.y,uSplash.y*.5,r);
  float drop=0.;
  if(uSplash.z>0.){ float d1=dmSpots(p,uSplash.z,.25,uSplash.w*ann,dv,1.9,rn1), d2=dmSpots(p*1.13+3.3,uSplash.z*2.6,.24,uSplash.w*ann*.9,dv,1.5,rn2), d3=dmSpots(p*.91+5.9,uSplash.z*.55,.2,uSplash.w*ann*.5,dv,1.4,rn3);
    drop=max(max(d1,d2),d3); rn1=d1>.01?rn1:(d2>.01?rn2:rn3); }
  float pann=dmS(uPits.x,uPits.x*1.2,r)*dmS(uPits.y,uPits.y*.35,r);
  float pit=0.;
  if(uPits.z>0.){ pit=max(dmSpots(p+7.1,uPits.z,.22,uPits.w*pann,dv,1.6,rn3),dmSpots(p*1.21+1.7,uPits.z*2.3,.21,uPits.w*pann*.9,dv,1.2,rn4)); }
  float pitD=dmS(.45,.8,pit), pitR=pit*(1.-pitD);
  // ---- cracks / tears
  float crk=0.;
  for(int i=0;i<8;i++){ vec4 c=uCrk[i]; float da=a-c.x; float cs=cos(da), sn=sin(da);
    float wig=(textureLod(uNoise,vec2(r*.33+c.x*.13,c.x*.29)+uSeed.xy,0.).g-.5)*c.w*dmS(0.,.25,r-Rr);
    float w=c.z*(1.08-r/max(c.y,1e-3));
    crk=max(crk,dmS(w,w*.3,abs(r*sn+wig))*step(0.,cs)*step(r,c.y)*step(0.,w)); }
  crk*=(1.-cav)*step(Rr*.97,r);
  // ---- height field (units of the quad half-span)
  float lipA=1.+ob*dv.x*.9;
  float lipG=exp(-pow(max(d,0.)/max(uLip.y,1e-3),2.))*hasHole;
  float h=uLip.x*lipG*(.45+1.1*an2)*lipA*(.85+.3*an3);
  h-=uLip.z*exp(-max(d,0.)/max(uLip.w,1e-3))*hasHole;
  h+=uMisc.y*exp(-pow((r-uMisc.z*(1.+.22*(an1-.5)+hs))/max(uMisc.w,1e-3),2.))*(.5+1.0*an2);
  h-=uHole.w*dmS(0.,-uShape.x,d)*hasHole;
  h-=uBowl.y*bowl*(.75+.5*n2.g); h+=uBowl.z*rim*lipA;
  h+=(uShape.y*(n2.g-.5+.6*(n3.g-.5))+uBowl.y*(.16*(an3-.5)+.5*(n2.g-.5)+.3*(n3.g-.5))*(1.-uShape.z))*inB;
  h-=uObl.y*sc*dmS(-Rr*4.4,-Rr*1.0,p.x);
  h+=.0035*(1.-bare)+.0018*bare*(1.-core)+.0010*(n3.a-.5)*core;
  h-=.012*pitD; h+=.006*pitR; h+=.011*drop; h-=.008*crk; h+=.0025*stk*uStreak.w;
  // ---- composition
  vec3 sootC=vec3(.020,.016,.012);
  vec3 col=mix(vec3(.050,.036,.024),sootC,dmS(.2,.7,max(soot,burn)));
  float al=clamp(max(soot,burn),0.,1.)*(1.-bare);
  vec3 prim=vec3(.110,.050,.033)*(.65+.7*n3.g);
  vec3 mc=mix(prim,st,core);
  mc=mix(mc,sootC,clamp(soot*.45*dmS(.0,.12,td),0.,.8));
  col=mix(col,mc,bare); al=max(al,bare);
  float metal=core*.84, rough=mix(.95,mix(.82,.47+.2*n3.g+.2*(1.-dmS(.3,.9,t))*uTint.y+.3*filmS,core),bare);
  rough=mix(rough,.90-.3*clamp(ringB,0.,1.),inB); metal=mix(metal,.3+.45*clamp(ringB,0.,1.),inB);
  vec3 stC=mix(sootC,vec3(.15,.15,.16)*(.7+.6*n3.g),uStreak.w);
  col=mix(col,stC,stk*.85); al=max(al,stk*.75); metal=mix(metal,.55*uStreak.w,stk); rough=mix(rough,mix(.96,.62,uStreak.w),stk);
  vec3 dropC=mix(vec3(.34,.33,.31),vec3(.42,.20,.085),step(1.-uTint.w,fract(rn1*5.7)))*(.6+.7*fract(rn1*9.1));
  col=mix(col,dropC,drop); al=max(al,drop); metal=mix(metal,.92,drop); rough=mix(rough,.34,drop);
  col=mix(col,vec3(.30,.295,.28),pitR); col=mix(col,vec3(.022),pitD); al=max(al,max(pitR,pitD)); metal=mix(metal,.85,pitR); rough=mix(rough,.45,pitR);
  col=mix(col,vec3(.010),crk); al=max(al,crk); rough=mix(rough,1.,crk); metal*=1.-crk;
  float lipM=exp(-pow(d/max(uLip.y*.8,1e-3),2.))*hasHole*(1.-cav);
  col=mix(col,steel*1.5+.02,lipM*.5*step(1e-4,uLip.x)*(.4+an3));
  float wallT=dmS(-uShape.x*1.5,0.,d);
  vec3 cavC=mix(vec3(.0035),vec3(.115,.108,.10)*(.6+.8*an3),wallT*wallT);
  col=mix(col,cavC,cav); al=max(al,cav); rough=mix(rough,mix(1.,.5,wallT),cav); metal=mix(metal,.75*wallT,cav);
  al*=dmS(1.,.86,r);
  float em=hasHole*(exp(-pow(d/(R0*.20+.007),2.))*(1.-.5*cav*(1.-wallT))+.30*cav*wallT+.10*cav)
          +crk*.6*dmS(.6,.12,r)+drop*.4*dmS(uSplash.y,uSplash.x,r)+inB*(.16+.5*bowl*bowl+.5*clamp(ringB,0.,1.))*(.5+n2.g)+rim*.2+.10*core*dmS(uTint.x,0.,td)+pitD*.25+stk*.12;
  if(uOut<.5) gl_FragColor=vec4(col,al); else gl_FragColor=vec4(h,rough,metal,clamp(em,0.,1.));
}`;

/* ---------------- family B : scorch (0), fire soot (1), ERA scar (2), ricochet gouge (3) ---------------- */
const DM_FRAG_B = DM_GLSL + /* glsl */`
uniform float uMode;
uniform vec4 uP0,uP1;
uniform vec4 uStub[6];
void main(){
  vec2 p=(vUv-.5)*2.; float r=length(p); vec2 dv=p/max(r,1e-4);
  vec4 n1=dmN(p*.25,0.), n2=dmN(p*.61+vec2(.37,.11),.3), n3=dmN(p*1.7+vec2(.71,.53),1.6);
  vec3 sootC=vec3(.018,.014,.011), brownC=vec3(.052,.037,.025);
  vec3 col=sootC; float al=0., h=0., rough=.96, metal=0., em=0., rn;
  if(uMode<.5){                                   // ---------- scorch / blast bloom
    vec2 q=p; q.x/=uP0.x; float rr=length(q);
    float e=rr+(n1.r-.5)*.85+(n1.g-.5)*.38+(n2.g-.5)*.15;
    float dark=dmS(.95,.12,e);
    al=min(1.,dark*1.25)*(.78+.22*dmS(.33,.6,n2.g))*uP0.y;
    col=mix(brownC,sootC,dmS(.80,.36,e));
    float ash=dmS(.50,.66,e)*dmS(.90,.74,e)*dmS(.50,.72,n2.g*.5+n3.g*.5)*uP0.z;
    col=mix(col,vec3(.21,.20,.18),ash*.5); al=max(al,ash*.34);
    float band=dmS(.18,.40,e)*dmS(.80,.56,e);
    float bl=dmSpots(p*1.07,19.,.25,.3*band,vec2(1.,0.),1.,rn)*uP0.w;
    float burst=step(.60,fract(rn*5.3))*dmS(.5,.9,bl);
    col=mix(col,vec3(.070,.046,.028),bl*.85); col=mix(col,vec3(.105,.085,.07),burst*.8);
    al=max(al,bl*.9); h+=.012*bl-.014*burst; rough=mix(rough,.5,bl*(1.-burst)); metal=burst*.4;
    float fl=dmS(0.,.03,(n2.g*.55+n3.g*.45)-mix(.60,.92,dmS(.08,.62,e)))*uP1.x;
    float flc=dmS(.03,.07,(n2.g*.55+n3.g*.45)-mix(.60,.92,dmS(.08,.62,e)))*uP1.x;
    col=mix(col,mix(vec3(.075,.036,.025),vec3(.090,.085,.08)*(.65+.7*n3.a),flc),fl); al=max(al,fl); metal=max(metal,flc*.6); rough=mix(rough,.6,flc);
    h+=.004*(1.-fl)*dark+(n3.g-.5)*.004*dark;
    em=flc*.3*dmS(.5,.1,e)+burst*.12;
    al*=dmS(1.,.84,r);
  } else if(uMode<1.5){                           // ---------- fire / vent soot, plume along +x from the source at x=-.84
    float u=clamp((p.x+.84)/1.70,0.,1.);
    float w=mix(.22,.86,pow(u,.75))*uP0.x;
    float wob=(dmN(vec2(p.x*.12,.3),0.).r-.5)*.55*u;
    float lat=(p.y-wob)/w;
    float sn=dmN(vec2(p.x*.05,p.y*.42),.5).g*.55+dmN(vec2(p.x*.13,p.y*1.1)+.3,1.).g*.45;
    float dens=pow(1.-u,1.1)*exp(-lat*lat*1.7)*(.40+1.3*sn)*dmS(-.95,-.70,p.x)*1.25;
    vec2 ps=(p-vec2(-.70,0.))*vec2(.6,1.); dens=max(dens,exp(-dot(ps,ps)/.045)*(.6+.6*n2.g));
    dens*=.75+.6*n1.g;
    al=(1.-exp(-dens*2.4))*uP0.y*.95;
    col=mix(brownC*1.15,sootC*.85,dmS(.12,.6,dens));
    float oil=dmS(.56,.62,n1.r*.55+n2.r*.45)*dmS(.35,.7,dens)*uP0.z;
    rough=mix(.96,.62,oil); col*=1.-.25*oil;
    h=(n3.g-.5)*.004*al+.003*oil;
    al*=dmS(1.,.80,abs(p.y))*dmS(1.,.84,p.x)*dmS(-1.,-.9,p.x);
  } else if(uMode<2.5){                           // ---------- torn-off ERA tile: footprint |p| < uP0.xy
    float sd=dmBox(p,uP0.xy,.014);
    float ins=dmS(.004,-.004,sd);
    float e=max(sd,0.)/(1.-uP0.x);
    float rv=textureLod(uNoise,uSeed.zw+dv*1.1,dmLod(1.1,r)).g; float ray=dmS(.44,.74,rv);
    float sv=dmS(.98,.08,e*(1.45-.85*ray)+(n1.r-.5)*.6+(n1.g-.5)*.3);
    col=mix(brownC,sootC,dmS(.15,.6,sv)); al=sv*.94;
    vec3 pl=vec3(.050,.046,.042)*(.55+1.0*n2.g);
    pl=mix(pl,vec3(.062,.036,.024)*(.7+.6*n3.g),dmS(.50,.66,n1.g*.5+n2.r*.5)*.55);         // scorched primer
    float cl=dmS(.61,.69,n3.g*.45+n2.g*.55)*uP1.x;
    pl=mix(pl,vec3(.17,.165,.155)*(.8+.4*n3.a),cl*.8);                                      // scuffed steel
    float scr=dmS(.72,.80,dmN(vec2(p.x*.04+p.y*.6,p.y*.05-p.x*.7),.5).g); pl=mix(pl,vec3(.22,.215,.20),scr*.6);
    float edgeD=dmS(-.2,0.,sd); pl*=1.-.6*edgeD*(.5+n2.g);
    col=mix(col,pl,ins); al=max(al,ins); metal=ins*(.35+.5*max(cl,scr)); rough=mix(.96,mix(.8,.45,max(cl,scr)),ins);
    float bead=exp(-pow((sd-.010)/.016,2.))*(.45+1.1*n2.g)*dmS(.3,.5,n1.g+.25);
    col=mix(col,vec3(.026,.020,.015),bead*.92); al=max(al,bead); h+=.014*bead; rough=mix(rough,.32,bead);
    h-=.008*ins; h+=(n3.g-.5)*.004;
    for(int i=0;i<6;i++){ vec4 s=uStub[i]; float ds=length(p-s.xy);
      float ring=exp(-pow((ds-s.z*1.25)/(s.z*.45),2.))*step(1e-4,s.z); float top=dmS(s.z,s.z*.8,ds)*step(1e-4,s.z);
      col=mix(col,vec3(.012),ring*.85); col=mix(col,vec3(.26,.255,.24),top); metal=mix(metal,.85,top); rough=mix(rough,.42,top); h+=.02*top; al=max(al,max(ring*.8,top)); em+=top*.6; }
    em=em*.5+ins*.05*n2.g+bead*.4*dmS(.5,.7,n2.g+n1.g*.4);
    al*=dmS(1.,.86,max(abs(p.x),abs(p.y)))*dmS(1.12,.9,r);
  } else if(uMode>3.5){                           // ---------- what the pig left: a cooked crust at the crater rim, the radial smears of the sheet, droplets; +x = downstream
    float sl=uP0.y;                                // 0 square on .. 1 grazing: the sheet ran mostly downstream
    vec2 q=p; float xs=q.x-sl*.2; q.x=xs/(1.+.6*sl*step(0.,xs)+.0001)-sl*.05; q.y/=(1.-.3*sl);
    float rr=length(q); vec2 dq=q/max(rr,1e-4); float ang=atan(dq.y,dq.x);
    float wob=(n1.r-.5)*.28+(n2.g-.5)*.12;
    float ry1=textureLod(uNoise,vec2(ang*.15915+uSeed.x,.37+uSeed.y),0.).g, ry2=textureLod(uNoise,vec2(ang*.47746+uSeed.z,.71),0.).g;   // (whole turns of the noise: no seam at +-pi)
    float rays=ry1*.55+ry2*.45, reach=mix(.40,1.0,pow(rays,1.7));                  // how far each ray of the sheet carried
    float rayL=dmS(.56,.84,textureLod(uNoise,vec2(ang*2.38732+uSeed.w,.13),0.).g);
    float streak=dmS(reach+.03,reach-.14,rr+wob*.35)*dmS(.05,.15,rr)*(.55+.45*rayL);
    float body=dmS(.60,.28,rr+wob);                                                 // the thick smear round the impact
    float crust=dmS(.30,.15,rr+wob*.6)*dmS(.035,.11,rr);                            // cooked by the shock at the crater rim
    float drops=dmSpots(q,14.,.32,.55*dmS(.32,.58,rr)*dmS(1.05,.82,rr),dq,2.6,rn);
    float drops2=dmSpots(q*1.9+.3,22.,.26,.42*dmS(.48,.74,rr)*dmS(1.,.86,rr),dq,3.4,rn);
    float wet=max(max(body,streak*.8),max(drops,drops2));
    al=clamp(max(wet,crust)*1.05,0.,1.)*dmS(1.,.9,max(abs(p.x),abs(p.y)))*dmS(.02,.07,rr);
    vec3 blood=mix(vec3(.042,.004,.003),vec3(.072,.008,.006),n2.g);                // dark: blood on steel, half dried (the hangar lights make it read red enough)
    blood=mix(blood,vec3(.095,.024,.02),rayL*streak*(1.-body)*.7);                    // thin film along the rays: lighter
    vec3 crustC=mix(vec3(.032,.015,.009),vec3(.052,.028,.016),n3.g);
    float fat=dmS(.63,.71,n3.g*.5+n2.r*.5)*body;                                    // flecks of fat and tissue
    col=mix(blood,crustC,crust); col=mix(col,vec3(.16,.095,.075),fat*.4);
    rough=mix(mix(.42,.6,n2.g),.78,crust); metal=0.;
    h=.004*max(max(drops,drops2),body*.6)+.006*fat+.003*crust*(n3.g-.5); em=0.;
  } else {                                        // ---------- ricochet gouge along +x
    float x0=-.76, x1=.70; float u=clamp((p.x-x0)/(x1-x0),0.,1.);
    float wob=(dmN(vec2(p.x*.1,.7),0.).r-.5)*.07*u;
    float lat=p.y-wob;
    float w=uP0.x*(.40+.60*dmS(0.,.14,u))*(1.-.80*pow(u,1.5))*(.85+.3*dmN(vec2(p.x*.3,.2),0.).g);
    float inx=dmS(x0-.02,x0+.03,p.x)*dmS(x1+.03,x1-.10,p.x);
    float g=dmS(w,w*.72,abs(lat))*inx;
    float prof=1.-clamp(abs(lat)/max(w,1e-3),0.,1.);
    h=-uP0.y*g*sqrt(prof)*mix(1.,.22,u);
    float lipv=exp(-pow((abs(lat)-w*1.2)/(w*.30+.006),2.))*inx*(.35+1.2*n2.g);
    h+=uP0.z*lipv*(.35+.75*u);
    vec2 ps=p-vec2(x0+.07,0.); float dm=dmS(uP0.x*1.35,uP0.x*.45,length(ps*vec2(.8,1.)));
    h-=uP0.y*.9*dm; g=max(g,dm);
    vec2 pe=(p-vec2(x1,wob))*vec2(1.,1.5); float pile=exp(-dot(pe,pe)/.0028);
    h+=uP0.z*2.2*pile*(.6+.8*n3.g);
    float scr=dmN(vec2(p.x*.045,p.y*2.6),1.).g, scr2=dmN(vec2(p.x*.02,p.y*6.)+.4,2.).g;
    vec3 steel=vec3(.155,.15,.142)*(.45+.6*scr+.5*scr2);
    float te=dmS(.40,1.,abs(lat)/max(w,1e-3));
    steel=mix(steel,vec3(.24,.165,.07),te*.55*dmS(.1,.5,u));
    steel=mix(steel,vec3(.06,.085,.17),te*dmS(.35,.9,u)*.5);
    steel=mix(steel,vec3(.05,.05,.055),dm*.55);
    h+=uP0.y*.12*(scr2-.5)*g;
    // paint stripped around the groove (primer rim), chips sprayed to both sides and beyond the end
    float bw=w*2.3+.035+.04*u;
    float bf=(bw-abs(lat))/.08;
    float gx=dmS(x0-.07,x0+.0,p.x)*dmS(x1+.10,x1-.02,p.x);
    float f=bf*.35+uP1.x*((n2.g-.5)*.9+(n3.g-.5)*.5);
    float bare=dmS(-.02,.02,f)*gx, core=dmS(.03,.08,f)*gx;
    float sf=(n2.g*.45+n3.g*.55)-mix(.60,.90,clamp((abs(lat)-bw)/(.10+.30*u),0.,1.));
    float sg=dmS(x0-.05,x0+.25,p.x)*dmS(.98,.7,p.x)*step(bw*.8,abs(lat)+.02)*uP1.y;
    bare=max(bare,dmS(.0,.03,sf)*sg); core=max(core,dmS(.03,.075,sf)*sg);
    vec2 sp=(p-vec2(x0+.10,0.))*vec2(.75,1.9);
    float soot=uP0.w*dmS(.62,.1,length(sp)+(n1.g-.5)*.4+(n2.g-.5)*.15);
    float burn=dmS(-.6,0.,bf)*(1.-bare)*.55*(.5+n2.g)*inx;
    col=mix(brownC,sootC,dmS(.2,.6,max(soot,burn))); al=clamp(max(soot,burn),0.,1.)*(1.-bare);
    vec3 bs=vec3(.19,.185,.175)*(.8+.4*n3.g); bs=mix(vec3(.110,.050,.033)*(.65+.7*n3.g),bs,core); bs=mix(bs,sootC,soot*.5);
    col=mix(col,bs,bare); al=max(al,bare); metal=core*.84; rough=mix(.95,mix(.82,.5+.2*n3.g,core),bare);
    col=mix(col,steel,g); al=max(al,g); metal=mix(metal,.78,g); rough=mix(rough,.46+.3*scr,g);
    col=mix(col,vec3(.19,.185,.175),pile*.8); al=max(al,pile); metal=mix(metal,.8,pile);
    h+=.0035*(1.-max(bare,g))+.0018*bare*(1.-core);
    em=g*(.15+.5*u)*(.4+scr)+dm*.4+pile*.8;
    al*=dmS(1.,.88,abs(p.x))*dmS(1.,.86,abs(p.y));
  }
  if(uOut<.5) gl_FragColor=vec4(col,al); else gl_FragColor=vec4(h,rough,metal,clamp(em,0.,1.));
}`;

/* ---------------- derive: height/rough/metal/emis field -> normal map, ORM, emissive ---------------- */
const DM_FRAG_D = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D uField; uniform float uMode, uStr, uTexel;
void main(){
  vec4 f=texture2D(uField,vUv);
  if(uMode<.5){
    float e=uTexel;
    float hx=texture2D(uField,vUv+vec2(e,0.)).r-texture2D(uField,vUv-vec2(e,0.)).r;
    float hy=texture2D(uField,vUv+vec2(0.,e)).r-texture2D(uField,vUv-vec2(0.,e)).r;
    vec3 n=normalize(vec3(-hx*uStr/(4.*e),-hy*uStr/(4.*e),1.));
    gl_FragColor=vec4(n*.5+.5,1.);
  } else if(uMode<1.5){
    gl_FragColor=vec4(1.,f.g,f.b,1.);
  } else {
    float e=f.a*f.a*(1.6-.6*f.a); gl_FragColor=vec4(e,pow(e,1.6)*.9,pow(e,3.)*.8,1.);
  }
}`;

function dmV4(a) { return new Vector4(a[0] || 0, a[1] || 0, a[2] || 0, a[3] || 0); }
function dmInit() {
  if (DM.ready) return;
  DM.scene = new Scene(); DM.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  DM.quad = new Mesh(new PlaneGeometry(2, 2), null); DM.quad.frustumCulled = false; DM.scene.add(DM.quad);
  const z4 = () => new Vector4(), arr = (n) => { const a = []; for (let i = 0; i < n; i++) a.push(new Vector4()); return a; };
  const base = () => ({ uNoise: { value: Tex.noise }, uSeed: { value: z4() }, uOut: { value: 0 } });
  const mk = (frag, u) => new ShaderMaterial({ uniforms: u, vertexShader: BAKE_VS, fragmentShader: frag, depthTest: false, depthWrite: false });
  const ua = base(); for (const k of ['uHole', 'uShape', 'uLip', 'uBowl', 'uBare', 'uTint', 'uSoot', 'uStreak', 'uSplash', 'uPits', 'uMisc', 'uObl']) ua[k] = { value: z4() };
  ua.uHarm = { value: arr(6) }; ua.uCrk = { value: arr(8) };
  DM.matA = mk(DM_FRAG_A, ua);
  const ub = base(); ub.uMode = { value: 0 }; ub.uP0 = { value: z4() }; ub.uP1 = { value: z4() }; ub.uStub = { value: arr(6) };
  DM.matB = mk(DM_FRAG_B, ub);
  DM.matD = mk(DM_FRAG_D, { uField: { value: null }, uMode: { value: 0 }, uStr: { value: 1 }, uTexel: { value: 1 / DM.SIZE } });
  DM.scratch = dmRT(DM.SIZE, 'hf');
  DM.plane = new PlaneGeometry(1, 1);
  DM.ready = true;
}
function dmRT(size, kind) {
  const hf = kind === 'hf';
  const rt = new WebGLRenderTarget(size, size, { type: hf ? T.HalfFloatType : T.UnsignedByteType, format: T.RGBAFormat, depthBuffer: false, stencilBuffer: false,
    generateMipmaps: !hf, minFilter: hf ? T.LinearFilter : T.LinearMipmapLinearFilter, magFilter: T.LinearFilter });
  rt.texture.colorSpace = kind === 'srgb' ? T.SRGBColorSpace : T.NoColorSpace;
  rt.texture.generateMipmaps = !hf;
  if (!hf) rt.texture.anisotropy = Math.min(8, BAKE.renderer.capabilities.getMaxAnisotropy());
  return rt;
}
/** bake one texture set: fam 'A'|'B', U = uniform values {name: array | Vector4[] | number}; nStr = normal strength */
function dmBakeSet(fam, U, nStr) {
  dmInit();
  const r = BAKE.renderer, prev = r.getRenderTarget();
  const mat = fam === 'A' ? DM.matA : DM.matB, u = mat.uniforms;
  for (const k in U) {
    const v = U[k], dst = u[k]; if (!dst) continue;
    if (typeof v === 'number') dst.value = v;
    else if (Array.isArray(dst.value)) { for (let i = 0; i < dst.value.length; i++) { const s = v[i]; if (s) dst.value[i].set(s[0] || 0, s[1] || 0, s[2] || 0, s[3] || 0); else dst.value[i].set(0, 0, 0, 0); } }
    else dst.value.set(v[0] || 0, v[1] || 0, v[2] || 0, v[3] || 0);
  }
  u.uNoise.value = Tex.noise;
  const S = DM.SIZE, set = { rts: [dmRT(S, 'srgb'), dmRT(S, 'lin'), dmRT(S / 2, 'lin'), dmRT(S / 2, 'srgb')] };
  const draw = (m, rt) => { DM.quad.material = m; r.setRenderTarget(rt); r.render(DM.scene, DM.cam); };
  u.uOut.value = 0; draw(mat, set.rts[0]);
  u.uOut.value = 1; draw(mat, DM.scratch);
  const d = DM.matD.uniforms; d.uField.value = DM.scratch.texture; d.uStr.value = nStr || 1;
  d.uMode.value = 0; draw(DM.matD, set.rts[1]);
  d.uMode.value = 1; draw(DM.matD, set.rts[2]);
  d.uMode.value = 2; draw(DM.matD, set.rts[3]);
  r.setRenderTarget(prev);
  set.map = set.rts[0].texture; set.normalMap = set.rts[1].texture; set.orm = set.rts[2].texture; set.emis = set.rts[3].texture;
  DM.bakes++;
  return set;
}

/* ------------------------------ look tables ------------------------------ */
/* family A parameters (see the shader):  hole [R0, ragLow, ragFine, depth]   shape [wallW, craterRough, matteBowl]   lip [H, W, funnel, funnelW]
   bowl [R, depth, rimH, rimW]   bare [haloR, ragged, chipFalloff, paintIslands]   tint [width, strength, steelBrightness, copper]
   soot [R, strength, offsetX, elongX]   streak [angFreq, length, strength, metallic]   splash/pits [rIn, rOut, density, keep]
   misc [haloLobes, ringH, ringR, ringW]   obl [scoop, scoopDepth] */
function dmLookA(look, variant, obl, real) {
  const g = new RNG(977 + variant * 7919 + look.length * 131 + look.charCodeAt(2) * 17 + (obl ? 5 : 0));
  const R = (a, b) => g.range(a, b);
  const U = { uSeed: [g.next(), g.next(), g.next(), g.next()], uHole: [0, 0, 0, 0], uShape: [.03, 0, 0, 0], uLip: [0, .02, 0, .05], uBowl: [0, 0, 0, .03], uBare: [.4, .25, 1.6, 1], uTint: [.15, 1, 1, 0],
    uSoot: [.7, .8, .1, 1.2], uStreak: [1.5, .5, 0, 0], uSplash: [.15, .5, 0, 0], uPits: [.15, .6, 0, 0], uMisc: [.3, 0, .3, .03], uObl: [obl ? 1 : 0, obl ? .05 : 0, 0, 0], uHarm: [], uCrk: [] };
  const harm = (ks, amp) => { for (const k of ks) U.uHarm.push([k, amp * R(.55, 1.2) / Math.sqrt(k / 2), R(0, TAU), 0]); };
  const cracks = (n, l0, l1, w, wig, lead) => { let a = R(0, TAU); for (let i = 0; i < n && U.uCrk.length < 8; i++) { a += TAU / n * R(.6, 1.4); U.uCrk.push([((a + PI) % TAU) - PI, R(l0, l1), w * R(.7, 1.3), wig]); } };
  let nStr = 1.5;
  switch (look) {
    case 'enRod': {                                  // APFSDS / APDS entry: crisp small hole, faint fin lobes, thin metallic smear
      const fins = g.pick([5, 6]);
      U.uHole = [.112, .035, .02, .13]; harm([2, 3], .05); U.uHarm.push([fins, .045, R(0, TAU), 0]); harm([9], .03);
      U.uShape = [.028, 0, 0, 0]; U.uLip = [.017, .022, 0, .05];
      U.uBare = [R(.34, .42), .24, 1.5, 1]; U.uTint = [.10, .7, 1, 0]; U.uMisc = [.32, 0, .3, .03];
      U.uSoot = [.74, .6, .14, 1.25]; U.uStreak = [1.7, .50, .6, 1]; U.uPits = [.16, .5, 13, .07];
      cracks(g.int(1, 3), .30, .58, .0065, .035);
      break; }
    case 'enAp': {                                   // full-calibre AP: big hole, thick lip, big scorch
      U.uHole = [.17, .05, .025, .17]; harm([2, 3, 4, 6], .07); harm([11], .03);
      U.uShape = [.04, 0, 0, 0]; U.uLip = [.030, .040, 0, .05];
      U.uBare = [R(.46, .54), .28, 1.4, 1]; U.uTint = [.13, .7, .95, 0]; U.uMisc = [.35, 0, .3, .03];
      U.uSoot = [.93, .85, .10, 1.2]; U.uStreak = [1.3, .6, .35, 0]; U.uPits = [.22, .65, 12, .09];
      cracks(g.int(2, 3), .40, .70, .009, .04);
      break; }
    case 'enHeat': {                                 // shaped charge: round pinhole, splash droplet ring, burnt star
      U.uHole = [.072, .012, .01, .14]; harm([2], .015);
      U.uShape = [.022, 0, 0, 0]; U.uLip = [.013, .014, 0, .05];
      U.uBare = [R(.20, .25), .22, 2.2, .6]; U.uTint = [.12, .8, .9, .5]; U.uMisc = [.2, 0, .3, .03];
      U.uSoot = [.95, .95, .0, 1.]; U.uStreak = [R(.55, .8), .86, .92, 0];
      U.uSplash = [.085, .40, 21, .55]; U.uPits = [.3, .75, 15, .06];
      cracks(g.int(0, 2), .2, .34, .005, .03);
      break; }
    case 'enHe': {                                   // HE burst: shallow crater, big stripped ellipse, fragment pits, heavy soot
      U.uBowl = [.19, .050, .013, .034]; harm([2, 3, 4, 5], .12);
      U.uShape = [.03, .034, .8, 0];
      U.uBare = [R(.56, .64), .36, 1.2, 1]; U.uTint = [.16, .8, .8, 0]; U.uMisc = [.4, 0, .3, .03];
      U.uSoot = [.97, .95, .0, 1.]; U.uStreak = [.9, .92, .6, 0]; U.uPits = [.22, .95, 12, .26];
      cracks(g.int(3, 4), .5, .85, .007, .05);
      nStr = 1.3;
      break; }
    case 'enThin': {                                 // thin sheet / skirt: bigger hole, edge torn and dished inward, crumple ring
      const nt = g.int(5, 7);
      U.uHole = [.20, .05, .03, .16]; U.uHarm.push([nt, .13, R(0, TAU), 0]); harm([2, 3], .07); U.uHarm.push([nt * 2 + 1, .04, R(0, TAU), 0]);
      U.uShape = [.03, 0, 0, 0]; U.uLip = [.004, .02, .050, .11];
      U.uBare = [R(.36, .42), .22, 1.8, 1]; U.uTint = [.10, .8, 1.05, 0]; U.uMisc = [.3, .014, .43, .05];
      U.uSoot = [.72, .5, .10, 1.2]; U.uPits = [.24, .5, 12, .08];
      { let a = U.uHarm[0][2]; for (let i = 0; i < Math.min(nt, 5); i++) U.uCrk.push([(((PI - a) / nt + i * TAU / nt + PI) % TAU + TAU) % TAU - PI, R(.36, .62), .011, .03]); }   // tears start in the notches between the teeth
      break; }
    case 'exRod': case 'exAp': {                     // exit: ragged crater with raised lip, spall pits, long tears, soot corona
      const big = look === 'exAp';
      U.uHole = [big ? .175 : .155, .06, .035, .16]; harm([2, 3, 4], .09); harm([7, 10], .05);
      U.uShape = [.036, 0, 0, 0]; U.uLip = [big ? .042 : .034, big ? .055 : .046, 0, .05];
      U.uBare = [R(.47, .55), .34, 1.3, 1]; U.uTint = [.15, .75, 1, 0]; U.uMisc = [.4, 0, .3, .03];
      U.uSoot = [.9, .8, .0, 1.]; U.uStreak = [1.1, .8, .35, 0]; U.uPits = [.22, .9, 14, .2];
      cracks(g.int(3, 4), .5, .86, .013, .05);
      nStr = 1.6;
      break; }
    case 'exHeat': {                                 // HEAT exit: small hole, conical spray of fine streaks and droplets
      U.uHole = [.085, .03, .02, .14]; harm([2, 3, 5], .05);
      U.uShape = [.024, 0, 0, 0]; U.uLip = [.02, .022, 0, .05];
      U.uBare = [R(.24, .3), .3, 1.8, .8]; U.uTint = [.14, 1, .9, .5]; U.uMisc = [.3, 0, .3, .03];
      U.uSoot = [.9, .85, .0, 1.]; U.uStreak = [2.3, .82, .85, 0]; U.uSplash = [.10, .62, 22, .55]; U.uPits = [.14, .7, 22, .3];
      cracks(g.int(1, 2), .25, .4, .006, .03);
      break; }
    case 'deRod': {                                  // long-rod that failed: bowl + rim, polished ring, grey rod-fragment streaks, pits
      U.uBowl = [.165, .036, .017, .034]; harm([2, 3, 5], .06);
      U.uBare = [R(.33, .39), .24, 1.5, 1]; U.uTint = [.09, .55, 1.0, 0]; U.uMisc = [.3, 0, .3, .03];
      U.uSoot = [.72, .78, -.20, 1.15]; U.uStreak = [1.25, .52, .4, 1]; U.uPits = [.2, .62, 12, .16];
      cracks(g.int(3, 5), .5, .82, .0055, .05);
      nStr = 1.7;
      break; }
    case 'deAp': {                                   // full-calibre shot that bounced off / stuck: wide bowl, heavy rim
      U.uBowl = [.24, .046, .022, .045]; harm([2, 3, 4], .06);
      U.uBare = [R(.44, .5), .26, 1.4, 1]; U.uTint = [.10, .5, 1.0, 0]; U.uMisc = [.3, 0, .3, .03];
      U.uSoot = [.85, .8, -.16, 1.15]; U.uStreak = [1.0, .6, .25, 1]; U.uPits = [.28, .7, 12, .18];
      cracks(g.int(3, 5), .55, .88, .006, .05);
      nStr = 1.7;
      break; }
    case 'deHeat': {                                 // HEAT that failed: shallow melted crater + splash ring + star
      U.uBowl = [.125, .032, .010, .024]; harm([2, 3], .05);
      U.uShape = [.03, .020, .5, 0];
      U.uBare = [R(.2, .25), .22, 2., .6]; U.uTint = [.14, 1, .9, .55]; U.uMisc = [.2, 0, .3, .03];
      U.uSoot = [.95, .95, .0, 1.]; U.uStreak = [R(.55, .8), .86, .9, 0]; U.uSplash = [.13, .4, 26, .8];
      cracks(g.int(1, 3), .3, .5, .005, .04);
      break; }
  }
  if (real) {                                        // the relief of the hole, lip and bowl is real geometry now (74_damage_geo.js): the texture keeps paint, metal, soot, cracks, pits
    U.uLip[0] *= .2; U.uLip[2] *= .2; U.uHole[3] *= .25; U.uBowl[1] *= .35; U.uBowl[2] *= .3; U.uMisc[1] *= .5; nStr *= .85;
  }
  return { U, nStr, info: { R0: U.uHole[0] || U.uBowl[0], hole: U.uHole[0] > 0, harm: U.uHarm.map(h => h.slice()), lipK: U.uBowl[0] > 0 ? .6 : 1 } };
}
function dmLookB(look, variant, obl) {
  const g = new RNG(4421 + variant * 6151 + look.charCodeAt(0) * 29 + look.length * 7);
  const R = (a, b) => g.range(a, b);
  const U = { uSeed: [g.next(), g.next(), g.next(), g.next()], uMode: 0, uP0: [1, 1, 1, 1], uP1: [1, 1, 0, 0], uStub: [] };
  let nStr = 1.3; const info = {};
  if (look === 'scorch') { U.uMode = 0; U.uP0 = [R(1., 1.25), 1, .6, 1]; U.uP1 = [1, 0, 0, 0]; }
  else if (look === 'under') { U.uMode = 0; U.uP0 = [R(1.05, 1.3), 1, .3, .3]; U.uP1 = [.18, 0, 0, 0]; }          // soot bloom drawn under entry / exit / dent cores: no big flakes
  else if (look === 'soot') { U.uMode = 1; U.uP0 = [R(.85, 1.1), 1, 1, 0]; }
  else if (look === 'era') {
    U.uMode = 2; U.uP0 = [.54, .54, 0, 0]; U.uP1 = [R(.6, 1), 0, 0, 0];
    const n = g.int(4, 6), b = .54; info.stubs = [];
    const cand = [[-.78, -.74], [.78, -.74], [.78, .74], [-.78, .74], [0, -.8], [0, .8]];
    for (let i = 0; i < n; i++) { const c = cand[i]; const s = [c[0] * b + R(-.02, .02), c[1] * b + R(-.02, .02), R(.026, .036), 0]; U.uStub.push(s); info.stubs.push(s); }
    info.b = b; nStr = 1.5;
  } else if (look === 'gouge') { U.uMode = 3; U.uP0 = [R(.075, .095), R(.05, .07), R(.016, .022), R(.55, .8)]; U.uP1 = [R(.3, .42), 1, 0, 0]; nStr = 1.7; info.w = U.uP0[0]; }
  else if (look === 'splat') { U.uMode = 4; U.uP0 = [1, obl ? .75 : 0, 0, 0]; nStr = 1.4; }                // the pig's splash (obl: it slid along a slope)
  return { U, nStr, info };
}
function dmSet(look, variant, obl, real) {
  const fam = (look === 'scorch' || look === 'under' || look === 'soot' || look === 'era' || look === 'gouge' || look === 'splat') ? 'B' : 'A';
  if (fam === 'B') real = false;
  const key = look + ':' + variant + (obl ? 'o' : '') + (real ? 'r' : '');
  let s = DM.sets.get(key);
  if (!s) {
    const L = fam === 'A' ? dmLookA(look, variant, obl, real) : dmLookB(look, variant, obl);
    s = dmBakeSet(fam, L.U, L.nStr); s.info = L.info; s.key = key;
    DM.sets.set(key, s);
  }
  return s;
}
/** outline radius factor of a family-A hole at texture angle a (same harmonics as the shader) */
function dmEdge(info, a) { let s = 1; for (const h of info.harm) s += h[1] * Math.cos(h[0] * a + h[2]); return s; }

/* ------------------------------ small geometry builder ------------------------------ */
class dmGeoB {
  constructor() { this.p = []; this.c = []; this.t = []; this.i = []; }
  /** indexed grid; fn(u,v) -> [x,y,z, r,g,b, tu,tv] */
  grid(nu, nv, fn, flip) {
    const b = this.p.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = fn(i / nu, j / nv, i, j); this.p.push(q[0], q[1], q[2]); this.c.push(q[3], q[4], q[5]); this.t.push(q[6] || 0, q[7] || 0); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i, c = a + nu + 1; if (flip) this.i.push(a, c, a + 1, a + 1, c, c + 1); else this.i.push(a, a + 1, c, a + 1, c + 1, c); }
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new Float32BufferAttribute(this.t, 2)); g.setIndex(this.i);
    g.computeVertexNormals(); return g;
  }
}
const DM_Z0 = -0.004;        // surface level in group coordinates (the group floats 4 mm above the surface)
const dmSteelC = [.21, .205, .195], dmBlueC = [.045, .052, .075], dmDarkC = [.035, .033, .03], dmStrawC = [.22, .165, .085];
function dmMix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
/** raised crater lip: triangular section swept around the outline.  Rm = hole radius (m), H = crest height (m) */
function dmLipGeo(B, info, Rm, H, rng, oblK, wide) {
  const n = 48, ph = rng.range(0, 9), hs = [], es = [];
  for (let i = 0; i <= n; i++) { const a = i / n * TAU; es.push(dmEdge(info, a)); hs.push(.40 + .6 * fbm2(Math.cos(a) * 2.6 + ph, Math.sin(a) * 2.6 + ph * .7, 3) + .35 * (hash2(i % n * 7 + 3, ph * 100) - .5)); }
  hs[n] = hs[0];
  const RR = [.90, 1.02, 1.0 + wide * .45, 1.0 + wide], ZZ = [-.4, .55, 1, 0];
  B.grid(n, 3, (u, v, i, j) => {
    const a = u * TAU, e = es[i];
    const k = oblK ? 1 + .8 * Math.cos(a) : 1;
    const hh = H * hs[i] * Math.max(.12, k);
    const r = Rm * e * (1 + (RR[j] - 1) * (.75 + .5 * hs[i]));
    const sh = .8 + .4 * hash2(i * 3 + 1, j * 5 + ph * 50);
    let c = j === 0 ? dmDarkC : j === 1 ? dmMix3(dmBlueC, dmSteelC, .3) : j === 2 ? dmMix3(dmSteelC, dmStrawC, .3 * hs[i]) : dmMix3(dmSteelC, dmDarkC, .45);
    return [r * Math.cos(a), r * Math.sin(a), DM_Z0 + ZZ[j] * hh, c[0] * sh, c[1] * sh, c[2] * sh, u * 9, j * .35];
  }, false);
}
/** outward-bent exit petals (torn plate tongues) around the hole outline */
function dmPetalGeo(B, info, Rm, rng, count, lenK, thick, lean) {
  let a0 = rng.range(0, TAU);
  const gaps = []; let tot = 0; for (let i = 0; i < count; i++) { const w = rng.range(.55, 1.45); gaps.push(w); tot += w; }
  for (let i = 0; i < count; i++) {
    const span = gaps[i] / tot * TAU, ac = a0 + span / 2; a0 += span;
    const half = span * .5 * rng.range(.8, .99);
    const L = Rm * lenK * rng.range(.5, 1.0) * Math.min(1.2, .6 + span / (TAU / count) * .45);
    const th0 = rng.range(.95, 1.35), th1 = th0 + lean * rng.range(.5, 1.1), tw = rng.range(-.5, .5), th = thick * rng.range(.8, 1.25);
    const tipW = rng.range(.5, .9), cut = rng.range(-.45, .45), hsd = rng.int(1, 9999);
    const nu = 4, nv = 6, cr = Math.cos(ac), sr = Math.sin(ac);
    const C = (t) => { let x = 0, z = 0, th_ = th0; const m = 10; for (let k = 0; k < m; k++) { const tt = (k + .5) / m * t; th_ = th0 + (th1 - th0) * Math.pow(Math.min(tt, 1.2), .75); x -= Math.cos(th_) * L * t / m; z += Math.sin(th_) * L * t / m; } return [x, z, th0 + (th1 - th0) * Math.pow(Math.min(t, 1.2), .75)]; };
    const pt = (u, v, side, iu, jv) => {
      const s = u * 2 - 1;
      const tt = v * (1 + cut * s) * (1 + (v > .8 ? .5 * (hash2(iu + hsd, 77) - .5) : 0));
      const wv = 1 - (1 - tipW) * Math.pow(v, 1.1);
      const as = ac + s * half * wv;
      const e = dmEdge(info, as) * 1.02, x0 = Rm * e * Math.cos(as), y0 = Rm * e * Math.sin(as);
      const c3 = C(tt), tA = c3[2] + tw * s * v;
      const nr = Math.sin(tA), nz = Math.cos(tA);
      const bump = (hash2(iu * 5 + hsd, jv * 3 + 11) - .5) * th * .5 * Math.min(1, v * 3);
      const off = th * (1 - .45 * v) * .5 * side + bump;
      const dr = c3[0] + nr * off, dz = c3[1] + nz * off;
      const edge = Math.max(Math.abs(s), v * v), sh = .7 + .6 * hash2(iu * 7 + hsd, jv * 13 + (side > 0 ? 5 : 9));
      let c = side > 0 ? dmMix3([.03, .028, .025], [.065, .062, .058], smoothstep(.3, 1, v) * .7) : dmMix3([.07, .068, .065], [.125, .12, .112], v);
      c = dmMix3(c, dmBlueC, smoothstep(.5, 1, edge) * .7); if (v < .25) c = dmMix3(c, dmDarkC, .7 * (1 - v * 4));
      return [x0 + cr * dr, y0 + sr * dr, DM_Z0 + dz - .001, c[0] * sh, c[1] * sh, c[2] * sh, s * half * Rm * wv / .05 + hsd * .13, tt * L / .05];
    };
    B.grid(nu, nv, (u, v, iu, jv) => pt(u, v, 1, iu, jv), false);         // outer (was the painted face)
    B.grid(nu, nv, (u, v, iu, jv) => pt(u, v, -1, iu, jv), true);         // inner (fracture face, towards the hole axis)
    B.grid(nv, 1, (u, v, iu, jv) => pt(0, u, v * 2 - 1, 0, iu), true);    // side edges
    B.grid(nv, 1, (u, v, iu, jv) => pt(1, u, v * 2 - 1, nu, iu), false);
    B.grid(nu, 1, (u, v, iu, jv) => pt(u, 1, v * 2 - 1, iu, nv), true);   // tip
  }
}
/** curled swarf at the far end of a ricochet gouge */
function dmCurlGeo(B, x, y, rad, width, turns, rng, yaw) {
  const n = 14, cy = Math.cos(yaw), sy = Math.sin(yaw), r0 = rad, tilt = rng.range(-.3, .3);
  B.grid(n, 1, (u, v) => {
    const ph = -PI / 2 + u * turns * TAU, rr = r0 * (1 - .45 * u);
    const lx = Math.cos(ph) * rr, lz = r0 + Math.sin(ph) * rr, ly = (v - .5) * width * (1 - .5 * u) + tilt * lx;
    const c = dmMix3(dmSteelC, u > .5 ? dmBlueC : dmStrawC, .25 + .5 * u);
    return [x + lx * cy - ly * sy, y + lx * sy + ly * cy, DM_Z0 + lz * .9 + .0005, c[0], c[1], c[2], u * 3, v];
  }, false);
}
/** sheared bolt / bracket stub */
function dmStubGeo(B, x, y, r, hgt, rng) {
  const n = 8, tl = rng.range(0, TAU), tk = rng.range(.15, .5) * r;
  const RR = [1.12, 1, 1, 0], CC = [dmDarkC, [.11, .105, .10], [.27, .265, .25], [.30, .295, .28]];
  B.grid(n, 3, (u, v, i, j) => {
    const a = u * TAU, rr = r * RR[j], top = hgt + tk * Math.cos(a - tl);
    const z = j === 0 ? 0 : top, c = CC[j];
    return [x + Math.cos(a) * rr, y + Math.sin(a) * rr, DM_Z0 + z, c[0], c[1], c[2], u * 2, j * .3];
  }, false);
}

/* ------------------------------ mark assembly ------------------------------ */
function dmHeatColor(hh, out) {            // orange -> dull red -> off
  const k = Math.pow(hh, 2.1) * 2.3;
  return out.setRGB(1.0 * k, (.09 + .36 * hh * hh) * k, (.012 + .10 * hh * hh * hh) * k);
}
function dmLayerMat(set, order, nScale, env) {
  const m = new MeshStandardMaterial({ map: set.map, normalMap: set.normalMap, normalScale: new Vector2(nScale, nScale), roughnessMap: set.orm, metalnessMap: set.orm, roughness: 1, metalness: 1,
    emissiveMap: set.emis, emissive: new Color(0, 0, 0), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 - order, polygonOffsetUnits: -3 - order, envMapIntensity: env === undefined ? 1 : env });
  m.onBeforeCompile = mtPatchBore; m.customProgramCacheKey = () => 'dmBore1';        // the decal does not paint over a real shot hole (74_damage_geo.js)
  return m;
}
/** the entrance hole as painted on a flat mark (metres); the real hole in a plate (74 dgRadii) is 1.19 x this.  Sized from the PENETRATOR (core = its diameter in mm: the rod / core
 *  of the sub-calibre rounds, the contact diameter of the iron lump; cal = body / charge diameter).  Real hole on a thick plate: long rod 1.7 rod diameters (the eroding head flows out
 *  sideways and opens a crater wider than the rod at 1.4-1.75 km/s), APDS core 1.5 d, full-calibre AP and the blunt lump 1.07 d (they plug out a disc of their own diameter - a body
 *  never goes through a hole smaller than itself), shaped-charge jet ~0.5 of the charge diameter. */
function dmHoleDia(shell, cal, core) {
  if (core > 0 && shell === 'apfsds') return clamp(core * .00143, .012, .095);
  if (core > 0 && shell === 'apds') return clamp(core * .00127, .02, .11);
  switch (shell) {
    case 'apfsds': return clamp(cal * .00062, .03, .095);
    case 'apds': return clamp(cal * .00075, .04, .11);
    case 'heat': return clamp(cal * .00042, .034, .062);
    case 'he': return clamp(cal * .0011, .09, .17);
    default: return clamp((core || cal) * .0009, .045, .56);         // (up to the pig's Ø0.56 m plug)
  }
}
/** exit hole / painted entrance hole of a perforation (thick plate): the rod's rear-face breakout 1.45 x its entrance, full-calibre AP's petals 1.3 x, the blunt lump's sheared-out plug
 *  1.12 x (core > 0), the jet 1.26 x */
function dmExitK(shell, core) { return shell === 'heat' ? 1.5 : shell === 'ap' ? (core > 0 ? 1.33 : 1.54) : shell === 'he' ? 2.1 : 1.72; }
/** Bend a finished (flat) mark onto a surface of revolution (gun barrel, fuel drum, cupola ...).  spec.surf = { c, u, rAt } in the part frame: a point on the axis, the unit axis and the
 *  radius as a function of the axial coordinate s (metres from c along u).  The mark touches the surface at spec.pos; every vertex keeps its circumferential offset (as arc length), its
 *  axial offset and its height above the surface, so halos and soot wrap around the tube instead of hanging in the air, the 3-D lips and petals follow the curvature and a mark on
 *  the underside stays on the underside.  The shared unit quads are replaced by this mark's own subdivided grids (disposed with the mark). */
function dmBend(grp, spec, geos) {
  const S = spec.surf, u = S.u.clone().normalize();
  const s0 = spec.pos.clone().sub(S.c).dot(u), A0 = S.c.clone().addScaledVector(u, s0);
  const r0 = spec.pos.clone().sub(A0); if (r0.lengthSq() < 1e-8) r0.copy(spec.normal); r0.normalize();
  const t0 = new Vector3().crossVectors(u, r0).normalize(), R0 = Math.max(S.rAt(s0), .02);
  grp.updateMatrix();
  const M = grp.matrix.clone(), Mi = M.clone().invert();
  const list = [];
  const walk = (node, pm) => { node.updateMatrix(); const m = pm.clone().multiply(node.matrix); if (node.isMesh) list.push([node, m]); for (const ch of node.children) walk(ch, m); };
  for (const ch of grp.children.slice()) walk(ch, new Matrix4());
  const v = new Vector3(), d = new Vector3();
  for (const [mesh, Mrel] of list) {
    let geo = mesh.geometry;
    if (geo === DM.plane) {
      const e = Mrel.elements, sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]);
      geo = new PlaneGeometry(1, 1, clamp(Math.ceil(sx / .018), 4, 40), clamp(Math.ceil(sy / .018), 4, 40)); geos.push(geo); mesh.geometry = geo;
    }
    const pos = geo.attributes.position, flip = Mrel.determinant() < 0;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(Mrel).applyMatrix4(M);                       // group-local -> part frame
      d.copy(v).sub(spec.pos);
      const a = d.dot(t0), b = d.dot(u), h = d.dot(r0), s = s0 + b, phi = a / R0, rad = S.rAt(s) + h;
      v.copy(S.c).addScaledVector(u, s).addScaledVector(r0, Math.cos(phi) * rad).addScaledVector(t0, Math.sin(phi) * rad).applyMatrix4(Mi);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    if (flip && geo.index) { const ix = geo.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } geo.index.needsUpdate = true; }
    pos.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
    if (mesh.parent !== grp) grp.add(mesh);
    mesh.position.set(0, 0, 0); mesh.quaternion.identity(); mesh.scale.set(1, 1, 1); mesh.updateMatrix();
  }
}
/** Drape a finished (flat) mark over the REAL triangles of the plate (74_damage_geo.js).  spec.drape = Float32Array, 6 floats per vertex (part-frame position, normal), 3 vertices per triangle.
 *  Every flat decal layer is replaced by the part of those triangles that lies inside the layer's footprint, with exactly the uv the flat quad would have had: the paint flaking, soot and
 *  heat glow follow the crater and the lip, vanish where the plate has a hole and stop at the plate's own edge. */
function dmDrape(grp, spec, geos) {
  const D = spec.drape, nV = D.length / 6;
  grp.updateMatrix();
  const M = grp.matrix.clone(), Mi = M.clone().invert();
  const list = [];
  const walk = (node, pm) => { node.updateMatrix(); const m = pm.clone().multiply(node.matrix); if (node.isMesh) list.push([node, m]); for (const ch of node.children) walk(ch, m); };
  for (const ch of grp.children.slice()) walk(ch, new Matrix4());
  const gz = new Vector3(0, 0, 1).transformDirection(M);                       // the mark's normal in the part frame
  for (const [mesh, Mrel] of list) {
    if (mesh.geometry !== DM.plane) continue;
    const Mfi = M.clone().multiply(Mrel).invert(), zOff = mesh.position.z;
    const P = [], N = [], UV = [];
    for (let t = 0; t < nV; t += 3) {
      let poly = [];
      let steep = true;
      for (let k = 0; k < 3; k++) {
        const o = (t + k) * 6, p = new Vector3(D[o], D[o + 1], D[o + 2]), nn = new Vector3(D[o + 3], D[o + 4], D[o + 5]);
        if (nn.dot(gz) > 0.3) steep = false;
        const q = p.clone().applyMatrix4(Mfi);
        poly.push({ x: q.x, y: q.y, p, n: nn });
      }
      if (steep) continue;
      for (const [ax, lim, sgn] of [['x', -.5, 1], ['x', .5, -1], ['y', -.5, 1], ['y', .5, -1]]) {          // Sutherland-Hodgman against the quad's four sides
        const out = [];
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length], da = (a[ax] - lim) * sgn, db = (b[ax] - lim) * sgn;
          if (da >= 0) out.push(a);
          if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const f = da / (da - db); out.push({ x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), p: a.p.clone().lerp(b.p, f), n: a.n.clone().lerp(b.n, f) }); }
        }
        poly = out; if (poly.length < 3) break;
      }
      if (poly.length < 3) continue;
      for (const v of poly) {
        const g = v.p.clone().applyMatrix4(Mi); g.z += 0.004 + zOff;               // 4 mm above the plate (like the flat layer), plus the layer's own offset
        v.g = g; v.gn = v.n.clone().normalize().transformDirection(Mi);
      }
      for (let i = 1; i < poly.length - 1; i++) for (const v of [poly[0], poly[i], poly[i + 1]]) { P.push(v.g.x, v.g.y, v.g.z); N.push(v.gn.x, v.gn.y, v.gn.z); UV.push(v.x + .5, v.y + .5); }
    }
    if (!P.length) { mesh.visible = false; continue; }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new Float32BufferAttribute(N, 3)); geo.setAttribute('uv', new Float32BufferAttribute(UV, 2));
    geo.computeBoundingSphere(); geos.push(geo); mesh.geometry = geo;
    if (mesh.parent !== grp) grp.add(mesh);
    mesh.position.set(0, 0, 0); mesh.quaternion.identity(); mesh.scale.set(1, 1, 1); mesh.updateMatrix();
  }
}
function makeDamageMark(spec) {
  dmInit();
  const seed = (spec.seed | 0) >>> 0, rng = new RNG(seed * 2654435761 + 97);
  const kind = spec.kind, shell = spec.shell || 'apfsds', cal = spec.caliber || 125, size = Math.max(.08, spec.size || .5), inc = spec.inc || 0, plate = spec.plate || null, pen = spec.core || 0;
  let n = spec.normal.clone().normalize();
  if (spec.surf) {                                       // on a round part the mark is drawn in the tangent plane at the hit and wrapped by dmBend() at the end
    const su = spec.surf.u.clone().normalize(), rr = spec.pos.clone().sub(spec.surf.c); rr.addScaledVector(su, -rr.dot(su));
    if (rr.lengthSq() > 1e-8) n = rr.normalize();
  }
  let x = null;
  if (spec.dir) { x = spec.dir.clone().addScaledVector(n, -spec.dir.dot(n)); if (x.lengthSq() < 1e-8) x = null; }
  const hadDir = !!x;
  if (!x) {
    if (kind === 'soot' && Math.abs(n.y) < .9) x = new Vector3(0, 1, 0).addScaledVector(n, -n.y);       // fire soot rises
    else { const b = perpBasis(n), a = rng.range(0, TAU); x = b[0].multiplyScalar(Math.cos(a)).addScaledVector(b[1], Math.sin(a)); }
  }
  x.normalize(); const y = new Vector3().crossVectors(n, x);
  const real = (spec.real !== undefined ? !!spec.real : !!spec.drape) && !spec.surf;   // sits on real hole / crater geometry (74_damage_geo.js): no fake relief, no fake 3-D lips.  spec.real = false: draped over plain plates (across edges and corners) with the normal relief
  const grp = new Group();
  grp.position.copy(spec.pos).addScaledVector(n, 0.004);
  grp.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, n));
  const mats = [], solids = [], geos = [], heatK = [];
  const variant = seed % DM.VAR;
  const layer = (set, sx, sy, order, opt = {}) => {
    const m = dmLayerMat(set, order, opt.nScale === undefined ? 1 : opt.nScale, opt.env);
    m.opacity = opt.opacity === undefined ? 1 : opt.opacity; m.userData.op = m.opacity;
    const mesh = new Mesh(DM.plane, m); mesh.scale.set(sx * (opt.flipX ? -1 : 1), sy * (opt.flipY ? -1 : 1), 1);
    mesh.position.set(opt.x || 0, opt.y || 0, (opt.z || 0)); mesh.rotation.z = opt.rot || 0;
    mesh.renderOrder = order; mesh.castShadow = false; mesh.receiveShadow = true;
    (opt.parent || grp).add(mesh); mats.push(m); heatK.push(opt.heat === undefined ? 1 : opt.heat);
    return mesh;
  };
  const solid = (B, parent, heat) => {
    if (!B.i.length) return null;
    const geo = B.build(); geos.push(geo);
    const m = new MeshStandardMaterial({ vertexColors: true, metalness: .4, roughness: .78, normalMap: Tex.steelN, normalScale: new Vector2(1.6, 1.6), emissive: new Color(0, 0, 0), envMapIntensity: .7 });
    const mesh = new Mesh(geo, m); mesh.castShadow = false; mesh.receiveShadow = true; mesh.renderOrder = 9;
    (parent || grp).add(mesh); mats.push(m); heatK.push(heat === undefined ? .22 : heat); solids.push(mesh);
    return mesh;
  };
  const thin = !!plate && (plate.type === 'thin' || plate.type === 'soft' || plate.type === 'era' || plate.kind === 'soft' || !!plate.skirt || plate.group === 'skirt' || (plate.t > 0 && plate.t <= 16));
  const oblique = inc > 55, stretch = oblique ? clamp(.56 / Math.max(.2, Math.cos(inc * DEG)), 1, 2.3) : 1;
  const under = (span, opacity, offX, elong, heat) => {
    const s = dmSet('under', (seed >>> 3) % DM.VAR);
    layer(s, span * elong * stretch, span, 1, { opacity, x: offX, z: -.0012, rot: hadDir ? rng.range(-.25, .25) : rng.range(0, TAU), flipY: rng.chance(.5), heat: heat === undefined ? .15 : heat, env: .5 });
  };
  // sub-group for the core: free rotation about the normal for square-on hits, aligned with dir for oblique ones
  const core = new Group(); grp.add(core);
  core.rotation.z = (oblique || (hadDir && inc > 30)) ? 0 : rng.range(0, TAU);
  if (stretch > 1) core.scale.set(stretch, 1, 1);

  if (kind === 'entry' || kind === 'exit' || kind === 'dent') {
    let look, dia, lipH = 0, wide = .4, petals = 0, thinExit = false;
    const he = shell === 'he';
    if (kind === 'entry' && !he) {
      dia = dmHoleDia(shell, cal, pen);
      if (shell === 'heat') { look = 'enHeat'; lipH = .10; }
      else if (thin) { look = 'enThin'; dia *= (shell === 'ap' ? 1.1 : 1.15); lipH = 0; }
      else if (shell === 'ap') { look = 'enAp'; lipH = .17; wide = .5; }
      else { look = 'enRod'; lipH = .15; wide = .42; }
    } else if (kind === 'exit' && !he) {
      dia = dmHoleDia(shell, cal, pen) * dmExitK(shell, pen);
      look = shell === 'heat' ? 'exHeat' : shell === 'ap' ? 'exAp' : 'exRod'; lipH = shell === 'heat' ? .14 : .2; wide = .6;
      petals = shell === 'heat' ? rng.int(4, 6) : rng.int(6, 9); thinExit = thin;
    } else {                                             // dent, or anything HE
      if (he) { look = 'enHe'; dia = dmHoleDia('he', cal); lipH = .07; wide = .5; }
      else if (shell === 'heat') { look = 'deHeat'; dia = dmHoleDia('heat', cal) * 1.9; lipH = .05; }
      else if (shell === 'ap') { look = 'deAp'; dia = cal * .0013; lipH = .12; wide = .5; }
      else { look = 'deRod'; dia = dmHoleDia(shell, cal, pen) * 2.3; lipH = .14; wide = .5; }      // a defeated rod splashes out a crater ~3 rod diameters wide
    }
    const set = dmSet(look, variant, oblique, real), info = set.info;
    let span = dia / (2 * info.R0) * 2 / 2;              // quad span so that the hole has diameter dia  (R0 is in half-span units)
    span = dia / info.R0;
    const maxSpan = size * (kind === 'exit' ? 1.12 : 1.08) / Math.max(1, stretch * .8);
    if (span > maxSpan) { dia *= maxSpan / span; span = maxSpan; }
    if (real && info.hole) span *= (kind === 'exit' ? .78 : .88);      // real hole in the plate: the painted cavity stays inside it, the geometry draws the rim
    const Rm = dia / 2;
    // soot bloom underneath, out to the footprint
    const uo = { enRod: .55, enAp: .85, enHeat: .95, enHe: 1, enThin: .5, exRod: .8, exAp: .85, exHeat: .9, deRod: .7, deAp: .75, deHeat: .9 }[look];
    const fwd = kind === 'dent' ? -.10 : kind === 'exit' ? 0 : .09;
    if (size > span * .8) under(Math.max(size * 1.12, span * .9), uo, hadDir ? fwd * size : 0, hadDir && kind !== 'exit' ? 1.22 : 1.05);
    layer(set, span, span, kind === 'dent' ? 2 : 3, { parent: core, nScale: 1.25 });
    if (!real) {                                         // flat decal: the lip and the petals are small separate meshes (real plates have them as geometry)
      const B = new dmGeoB();
      if (lipH > 0) dmLipGeo(B, info, Rm * (info.hole ? 1 : 1.0), Rm * lipH * 1.0 + .0045, rng, oblique, wide);
      if (petals) dmPetalGeo(B, info, Rm, rng, petals, shell === 'heat' ? .5 : thinExit ? .7 : .8, thinExit ? clamp(Rm * .08, .003, .006) : clamp(Rm * .15, .004, .014), shell === 'heat' ? .8 : thinExit ? 1.5 : 1.0);
      solid(B, core, kind === 'exit' ? .3 : .25);
    }
  } else if (kind === 'gouge') {
    const set = dmSet('gouge', variant);
    const len = size * 1.18, wid = size * .62;
    layer(set, len, wid, 2, { flipY: rng.chance(.5), nScale: 1.3 });
    under(size * .8, .5, -size * .16, 1.3, .1);
    const B = new dmGeoB(), xe = .70 * len / 2, wv = set.info.w * wid / 2;
    const nc = rng.int(2, 3);
    for (let i = 0; i < nc; i++) dmCurlGeo(B, xe + rng.range(-.02, .012) * size, rng.range(-.6, .6) * wv, rng.range(.5, .95) * wv + .004, rng.range(.5, 1.1) * wv + .003, rng.range(.7, 1.25), rng, rng.range(-.5, .5));
    solid(B, grp, .5);
  } else if (kind === 'scorch') {
    const set = dmSet('scorch', variant);
    layer(set, size * 1.1 * stretch, size * 1.1, 1, { rot: hadDir ? 0 : rng.range(0, TAU), flipY: rng.chance(.5), flipX: !hadDir && rng.chance(.5), heat: .5, env: .6 });
  } else if (kind === 'soot') {
    const set = dmSet('soot', variant);
    layer(set, size * 1.16, size * .8, 1, { x: size * .40, flipY: rng.chance(.5), heat: 0, env: .7 });
  } else if (kind === 'splat') {                         // what the pig left (61 pigStop): over the crater and the plates round it, +x = downstream (dir)
    const obl = inc > 50, set = dmSet('splat', variant, obl);
    layer(set, size * (obl ? 1.3 : 1.0), size, 4, { rot: hadDir ? 0 : rng.range(0, TAU), flipY: rng.chance(.5), heat: 0, env: .6, nScale: 1.1 });
  } else if (kind === 'eraScar') {
    const set = dmSet('era', variant), b = set.info.b;
    let bw = (spec.brick && spec.brick[0]) || .25, bh = (spec.brick && spec.brick[1]) || .15;
    if (!hadDir && bh > bw) { const t = bw; bw = bh; bh = t; }
    const sx = bw / b, sy = bh / b;
    under(Math.max(bw, bh) * 2.1, .85, 0, 1.1, .2);
    const fx = rng.chance(.5), fy = rng.chance(.5);
    layer(set, sx, sy, 4, { flipX: fx, flipY: fy, nScale: 1.2 });
    const B = new dmGeoB();
    for (const s of set.info.stubs) { const r = s[2] * Math.min(sx, sy) / 2 * .8; dmStubGeo(B, s[0] * sx / 2 * (fx ? -1 : 1), s[1] * sy / 2 * (fy ? -1 : 1), clamp(r, .004, .012), rng.range(.006, .018), rng); }
    solid(B, grp, .35);
  }

  if (spec.surf) dmBend(grp, spec, geos);
  else if (spec.drape) dmDrape(grp, spec, geos);
  let heat = 0, xr = 0;
  const tmpC = new Color();
  grp.userData.kind = kind;
  grp.userData.setHeat = (h01) => {
    heat = clamp(h01 || 0, 0, 1); dmHeatColor(heat, tmpC);
    for (let i = 0; i < mats.length; i++) mats[i].emissive.copy(tmpC).multiplyScalar(heatK[i]);
  };
  grp.userData.setXray = (ik) => {
    xr = clamp(ik || 0, 0, 1);
    for (const m of mats) if (m.transparent) m.opacity = m.userData.op * (1 - .88 * xr);
    for (const s of solids) s.visible = xr <= .35;
  };
  // keepMats (the shader warm-up): free the geometry but keep the materials - the renderer drops a program when its last material is disposed, and the
  // first real mark would compile it again.  They only reference the shared texture sets.
  grp.userData.dispose = (keepMats) => { for (const g of geos) g.dispose(); if (keepMats) (DM.keep || (DM.keep = [])).push(...mats); else for (const m of mats) m.dispose(); geos.length = 0; mats.length = 0; if (grp.parent) grp.parent.remove(grp); };
  return grp;
}

/** optional: call once after boot.  Returns immediately (a few ms): the bake programs and the mark materials are compiled in the background
 *  (KHR_parallel_shader_compile through renderer.compileAsync), then the common texture sets are baked in small slices between frames.
 *  dmWarm(true) does everything synchronously instead (blocks for the shader compile, ~0.2-0.5 s on ANGLE/D3D11). */
function dmWarm(sync) {
  const t0 = performance.now();
  dmInit();
  if (DM.warmed) return 0;
  DM.warmed = true;
  const r = BAKE.renderer;
  const order = [['under', 0], ['enRod', 0], ['gouge', 0], ['exRod', 0], ['deRod', 0], ['scorch', 0], ['enThin', 0], ['enHeat', 0], ['under', 1], ['enRod', 1], ['exRod', 1], ['deRod', 1], ['era', 0], ['enHe', 0], ['enAp', 0], ['exAp', 0], ['soot', 0], ['deHeat', 0], ['exHeat', 0], ['deAp', 0],
    ['under', 2], ['under', 3], ['enRod', 2], ['enRod', 3], ['exRod', 2], ['exRod', 3], ['deRod', 2], ['deRod', 3], ['gouge', 1], ['scorch', 1], ['enThin', 1], ['enHeat', 1],
    // the textures of marks that sit on real holes (3rd entry = real: relief left to the geometry)
    ['enRod', 0, 1], ['exRod', 0, 1], ['deRod', 0, 1], ['enThin', 0, 1], ['enHeat', 0, 1], ['exHeat', 0, 1], ['enAp', 0, 1], ['exAp', 0, 1], ['deAp', 0, 1], ['deHeat', 0, 1], ['enHe', 0, 1],
    ['enRod', 1, 1], ['exRod', 1, 1], ['deRod', 1, 1], ['enRod', 2, 1], ['enRod', 3, 1], ['splat', 0], ['splat', 1]];
  const markMats = () => {               // compile the MeshStandardMaterial variants used by the marks against the real scene (lights / env / shadows)
    try {
      if (typeof APP === 'undefined' || !APP.scene || !r.compileAsync) return;
      const m = makeDamageMark({ kind: 'exit', pos: new Vector3(), normal: new Vector3(0, 0, 1), dir: null, size: .6, seed: 1, shell: 'apfsds', caliber: 125, inc: 0, plate: null });
      const prev = r.getRenderTarget(); r.setRenderTarget(DM.scratch);
      const p = r.compileAsync(m, APP.camera, APP.scene); r.setRenderTarget(prev);
      p.then(() => m.userData.dispose(), () => m.userData.dispose());
    } catch (e) { /* warm-up only */ }
  };
  const slice = (i) => {
    const t1 = performance.now();
    while (i < order.length && performance.now() - t1 < 6) { dmSet(order[i][0], order[i][1], false, !!order[i][2]); i++; }
    if (i === 2) markMats();
    if (i < order.length) setTimeout(() => slice(i), 30); else DM.warmDone = true;
  };
  if (sync || !r.compileAsync) { for (const o of order) { dmSet(o[0], o[1], false, !!o[2]); if (performance.now() - t0 > 400) break; } DM.warmDone = true; }
  else {
    const sc = new Scene();
    for (const m of [DM.matA, DM.matB, DM.matD]) { const q = new Mesh(DM.quad.geometry, m); q.frustumCulled = false; sc.add(q); }
    const prev = r.getRenderTarget(); r.setRenderTarget(DM.scratch);
    let p; try { p = r.compileAsync(sc, DM.cam); } catch (e) { p = Promise.resolve(); }
    r.setRenderTarget(prev);
    p.then(() => slice(0), () => slice(0));
  }
  DM.warmMs = performance.now() - t0;
  return DM.warmMs;
}
if (typeof window !== 'undefined') window.DMLAB = { makeDamageMark, dmWarm, DM };

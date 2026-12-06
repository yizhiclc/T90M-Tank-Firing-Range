# T-90M "Proryv-3" - HULL / RUNNING GEAR / OVERALL DIMENSIONS - measured specification

Hull frame (CONTEXT.md section 3): metres, **+X = vehicle LEFT, +Y up, +Z forward, y = 0 ground, x = 0 centre line, z = 0 = hull mid-length**.
Every number below is in this frame. Left-side items are given for +x; **mirror (x -> -x) for the right side unless the text says "left only / right only"**.

Confidence: **A** = measured on the calibrated orthographic drawing (`blueprints/`, 209.8 px/m, see `blueprints/README.md`), typical error +-0.02 m, scale uncertainty +-1 %;
**B** = reliable published figure or several photos agree; **C** = estimate / typical T-72-family value / single photo, +-0.05..0.15 m.
Photo names refer to `img/` (see `img/INDEX.md`). "BP" = the blueprint sheet (`blueprints/t90m_*`).

Where the drawing and a published figure disagree, both are given and a **recommended value** (bold) is chosen. All recommended values are mutually consistent
(checked against the grid overlays `blueprints/*_grid.png`).

---------------------------------------------------------------------------------------------------------------------------------

## A. Overall dimensions and master datum values

### A1. Dimension table

| quantity | recommended | conf | source / remark |
|---|---|---|---|
| overall length, gun forward (muzzle to end of rear screen) | **9.63 m** | B | published T-90 family (9.53 m also quoted); BP scale is anchored to 9.63 |
| hull length, nose tip (front-fender beak) to hull rear plate | **6.70 m** (z +3.35 ... -3.35) | A | BP; published "hull 6.86 m" probably includes tow fittings / rear screen |
| hull length incl. stern barrels / fittings | 7.19 m (z +3.35 ... -3.84) | A | BP (barrel tops at z -3.83) |
| gun overhang beyond nose tip | 2.44 m (muzzle z = +5.79) | A | BP; gun axis height at the muzzle y = 1.67, at the mantlet 1.71 (the drawing's barrel is depressed ~0.4 deg) |
| overall width (over the rear slat-section frames) | **3.80 m** (x +-1.90 in the BP front/rear views; the plan view has +-1.795 left / +-1.895 right, see section I item 7) | A | BP front/rear view silhouette; published 3.78 m |
| width over side screens (skirts), outer faces | **3.60 m** (x +-1.80) | A | BP top view mid-hull |
| width over track outer faces | **3.51 m** (x +-1.756) | A | BP front view (published for T-72B: 3.37-3.46 m) |
| track gauge (centre to centre) | **2.87 m** (track centre x = +-1.437) | A | BP; published ~2.79 m (T-72B) |
| track overall width (plates + end connectors) | **0.64 m** (inner face x = +-1.118, outer +-1.756) | A | BP front view; plate width alone 0.58 m (B) |
| lower hull side plates / belly width | x = +-1.10 (inner track faces) | A | BP front view; old code HX = 1.12 is right |
| ground clearance (belly) | **0.47 m** | B | published 0.47-0.49 m |
| height of the flat hull roof / deck plates | **1.38 m** | A- | BP front view (line y_px 820) and side silhouette (1.37-1.38 at z = 1.6) |
| turret-ring plane = turret group origin (bottom edge of the turret skirt, a raised race collar 0.045 high bridges it to the 1.38 roof) | **1.425 m** | A (turret researcher, BP side view) | SPEC_TURRET.md section 0 |
| height of side-screen top edge / mid fender top | 1.335 m | A | BP side view |
| height of engine deck | 1.34-1.36 m | A- / C | BP rear lids; flat |
| height of turret roof (front) / (rear hatch zone) | 2.05 m / 2.21-2.28 m | A | BP side silhouette (turret researcher), published overall height 2.23 m = hatch zone |
| height RWS top / sight mast top / antenna tip | 3.0 m / 3.04 m / 5.2 m | A | BP |
| road-wheel outer diameter (tyre) | **0.72 m** (r = 0.36) | A/B | BP 0.711 m, photos agree on pitch/diameter = 0.91-0.94; published 0.75 m |
| road-wheel centre height above ground | **0.413 m** | A | BP |
| road-wheel pitch | **0.780 m** (5 x 0.780 = 3.90 m wheel base) | A | BP: 0.772, 0.782, 0.786, 0.782, 0.777 |
| drive sprocket: teeth / pitch diameter / tooth-tip radius | 14 / 0.616 m / **0.33 m** | B / B / B- | 14 teeth at 0.137 pitch -> pitch radius 0.308; photo 2397: sprocket d = 0.93 x wheel d = 0.67 m; the BP draws only 0.29-0.30 |
| front idler (guide wheel) radius incl. rim | 0.27 m (+0.055 track) | A- | BP |
| track pitch / links per side | **0.137 m / 97** | B | |
| mass / engine / crew | 48 t / V-92S2F 12-cyl. diesel 1130 hp (831 kW) / 3 | B | UVZ / Wikipedia T-90M |

### A2. Datum values for the integrator (master constants) and the turret researcher

```js
// ---- T-90M hull datum (hull frame, metres) -------------------------------------------------------------
const H = {
  PPM: 209.8,                 // blueprint pixels per metre (all four views)
  ZF: 3.35,                   // nose tip = front of the front fender boxes (beak)            A
  Z_CREST: 2.884, Y_CREST: 0.85,   // nose crest = glacis lower edge / lower-nose-plate top edge  A
  Z_GL_TOP: 1.62, Y_GL_TOP: 1.34,  // glacis upper edge (meets the roof ahead of the turret)    A   -> slope 21.3 deg = 68.7 deg from vertical
  GL_HW: 0.953,                    // glacis half width                                           A
  ZRP: -3.35,                 // hull rear plate                                             A-
  Z_REAR_SCREEN: -3.84,       // rearmost point of the stern fittings (the two transverse barrels)   A
  RZ: 0.167,                  // turret-ring CENTRE z  (C+, +-0.2; = SPEC_TURRET value, see A3)
  RR: 0.95,                   // radius of the roof opening / ring collar (ring race 1.80 m B + collar)
  YR: 1.425,                  // turret-ring plane = turret group origin (SPEC_TURRET A)
  Y_ROOF: 1.38,               // flat hull roof / deck plates around and ahead of/behind the ring        A-
  Z_BULKHEAD: -1.20,          // engine bulkhead = end of the solid skirts / start of slat section   A-
  Y_BELLY: 0.47,              // ground clearance                                            B
  HX_LOW: 1.10,               // lower hull side plates (inner track faces +-1.118)          A
  HX_ROOF: 1.49,              // half width of the flat hull top between the fender strips   A-
  HX_FENDER: 1.66,            // outer edge of the fender strips (skirt hinge line)          A-
  HX_SKIRT: 1.80,             // outer face of the side screens                              A
  TRACK: { cx: 1.437, w: 0.64, plateW: 0.58, inner: 1.118, outer: 1.756, pitch: 0.137, thick: 0.055, hornH: 0.09 },
  Y_FENDER_FRONT: [[3.35,0.89],[3.09,1.115],[2.60,1.22],[2.12,1.273],[1.45,1.32],[1.17,1.344]], // front-fender top, [z,y]  A
  Y_SKIRT_TOP: 1.335,
};
```

### A3. Turret-ring centre RZ = +0.167 (+-0.2) - agreed with SPEC_TURRET.md; NOT 0.30 as in the old code
The ring centre cannot be seen on any drawing/photo (the turret hides it), so it is bracketed by independent constraints (all on the BP, hull frame):
1. the engine bulkhead is at z = -1.20 (end of the solid skirts, start of the cooling-air slat section): the ring's rear edge (RZ - 0.95) cannot be behind it -> **RZ >= -0.25**;
2. the glacis top edge is at z = +1.62 and the driver's hatch (d 0.5) needs ~0.4 m of roof between the glacis edge and the ring's front edge (RZ + 0.95) -> **RZ <= +0.3**;
3. gun geometry: muzzle z = +5.79 (BP); gun 6.0 m (bore) to 6.3 m (with breech block) long, breech face ~0.42 m behind the ring centre (T-72 family) -> RZ = 5.79 - 5.58 ... 5.79 - 6.30 + 0.42 = **-0.09 ... +0.21**;
4. the turret researcher puts the ring centre over the gap between road wheels 3 and 4 (z = +0.146) and the turret front tip at z = 1.58 (BP) = 1.43 ahead of the ring centre -> **+0.15**;
5. the two hatch rings on the BP top view are at (x = -0.70, z = -0.48) [commander] and (x = +0.50, z = -0.73) [gunner]; with the turret-frame hatch positions of SPEC_TURRET (-0.75 / -0.85 behind the centre) this gives +0.12 ... +0.27.
**Recommendation: RZ = +0.167** (the same value as SPEC_TURRET.md, so the turret numbers need no shift). The hull-side consequences (roof opening, collar, driver's hatch position) are all given relative to RZ below.
Overlay check: `blueprints/t90m_side_left.png` with the turret outline (front tip z +1.58, solid rear wall z -2.72, rear cage end z -3.34, roof 2.05 m).

---------------------------------------------------------------------------------------------------------------------------------

## B. Hull side profile (z-y plane)

The T-90M hull is a long, low, flat box: **the fenders are at roof level** (y 1.33-1.38) over the whole mid and rear body; only the front is narrower (glacis +-0.953 m) with big wedge fender boxes beside it.
The centre-line profile is hidden behind the fender boxes on every side photo and on the BP side view, so it is reconstructed from the BP top view (z positions of edges) and front view (heights).

### B1. Centre-line (x = 0) profile of the hull body, closed polygon, [z, y]

```js
// hull body centre-line outline, starting at the rear-bottom and running clockwise in the (z right, y up) plane
const HULL_CL = [
  [-3.00, 0.47],   // rear end of the belly                         C   (lower rear plate foot)
  [-3.35, 0.95],   // lower rear plate top = upper rear plate foot  C   (lower rear plate ~54 deg from horizontal)
  [-3.35, 1.34],   // rear top edge of the engine deck / upper rear plate (vertical)    A-   (BP rear plate at sheet x=1948)
  [-1.20, 1.36],   // engine deck (flat, +0.02 towards the turret)                     A-
  [-0.78, 1.38],   // rear edge of the ring opening (RZ - 0.95)
  [ 1.12, 1.38],   // front edge of the ring opening (RZ + 0.95); the roof is flat at 1.38 around the ring, a race collar (+0.045) belongs to the turret group   A-
  [ 1.62, 1.34],   // roof ahead of the turret: driver's roof strip, falls 0.04 to the glacis top edge   A-
  [ 2.884, 0.85],  // glacis: 21.3 deg from horizontal (68.7 deg from vertical)         A
  [ 2.25, 0.47],   // lower nose plate: ~30 deg from horizontal (60 deg from vertical), reaches the belly 0.63 m behind the crest   C (T-72 value)
];
// visible parts: belly y=0.47 from z=-3.00 to z=+2.25 (flat, Y_BELLY)                              B
```

| segment | from -> to ([z,y]) | angle | conf |
|---|---|---|---|
| belly | (-3.00,0.47) -> (+2.25,0.47) | 0 | B |
| lower nose plate | (+2.25,0.47) -> (+2.884,0.85) | 30 deg above horizontal (60 deg from vertical) | C |
| nose crest | (+2.884, 0.85) | row of 6 bolt heads + 8 ribbed brackets, see E1 | A |
| glacis (upper front plate) | (+2.884,0.85) -> (+1.62,1.34) | 21.3 deg (= 68.7 from vertical) | A |
| roof ahead of turret | (+1.62,1.34) -> (+1.12,1.38) | ~4.5 deg | A- |
| ring zone | z +1.12 ... -0.78, y 1.38 (ring centre z +0.167) | flat | A- |
| engine deck | (-0.78,1.38) -> (-3.35,1.34) | flat, slight fall | A-/C |
| upper rear plate | (-3.35,1.34) -> (-3.35,0.95) | vertical | A-/C |
| lower rear plate | (-3.35,0.95) -> (-3.00,0.47) | ~54 deg from horizontal | C |
| rear bottom edge | a V-shaped bumper/tow beam edge at y 0.45 (centre tooth down to 0.33) | | A (BP rear view y_px 1880 / 1905) |

### B2. Hull flank and how it meets the fender
* Lower hull side plates: vertical planes at **x = +-1.10**, same z-y outline as B1 below y = 1.30; they are completely hidden by the tracks and by the skirts (only the belly strip between the tracks is visible from the front).
* The upper structure is a flat deck at y = 1.34-1.38 spanning **x = +-1.49** (roof) plus fender strips x = 1.49 ... 1.66 (0.17 m wide, with a row of paired hinge bolts along the edge, BP top view); from the fender edge hang the skirts whose outer faces are at x = +-1.80.
* From z = +1.62 forward the deck narrows to the glacis (+-0.953): the transition is formed by the **front fender boxes** (wedge shaped, B3) that run from the glacis edge (x = 0.953) out to x = 1.62-1.77.
* Rear deck: left rear = stowage box + mesh tray with slat wall (E3), right rear = lidded stowage frame with slat wall; both reach x = +-1.63..1.68 but have outer slat/tube rails to +-1.795 (left) / +-1.895 (right). The front/rear-view silhouettes (+-1.905 at y 0.6-1.3) are wider than the plan-view skirts (+-1.80) because of the rear slat-section frames/posts (z about -1.2), see section I.

### B3. Front fender box (left; right is the mirror) - silhouette polylines

```js
// side silhouette of the front fender box, [z, y]  (A, BP side view)
const FENDER_FRONT_TOP    = [[3.35,0.89],[3.09,1.115],[2.60,1.22],[2.12,1.273],[1.45,1.32],[1.17,1.344]];  // sloped top, rises 12 deg then 5 deg
const FENDER_FRONT_BOTTOM = [[3.35,0.89],[3.29,0.858],[3.08,0.835],[2.60,0.797]];                          // bull-nose lower lip, nearly horizontal, tracks visible under it
// plan outline of the front fender box (left, +x) [x, z], A-:
const FENDER_FRONT_PLAN = [[0.953,2.884],[0.99,3.25],[1.15,3.33],[1.45,3.28],[1.70,3.12],[1.77,3.00],[1.62,2.75],[1.60,2.62]];
// behind z = 2.60 the fender merges into the skirt zone (skirt outer face x = 1.80 starts at z = 2.574)
```
The fender box is a hollow wedge: sloped front face (40 deg), sloped faceted top (flat plates with raised stiffener lines, 4 bolts), vertical outer wall with a small square access plate near the top (photos 2396/2612/f34l_mod2020), a rolled lower lip over the track. Width 0.65-0.8 m, height 0.45-0.5 m at the rear end.

---------------------------------------------------------------------------------------------------------------------------------

## C. Plan view and front/rear cross-sections

### C1. Half-widths of the hull by z station (x for the LEFT side; envelope = widest solid part at that z; A from the BP top view silhouette, glacis/roof rows A-/C where marked)

| z | glacis / hull top half-width | fender / skirt outer | note |
|---|---|---|---|
| +3.35 | tip (barrel only) | 1.0-1.07 (front lip of the fender boxes) | |
| +3.10 | 0.953 | 1.70 | |
| +3.00 | 0.953 | 1.77 (widest point of the front fender) | |
| +2.88 | 0.953 (nose crest) | 1.77 -> 1.62 | |
| +2.75..2.62 | 0.953 | 1.60 (fender side wall tapers) | |
| +2.574 | 0.953 | 1.80 (skirt front edge begins) | |
| +2.25 | 0.953 | 1.80 | |
| +1.62 (glacis top) | 0.953 -> 1.49 (roof widens within ~0.3 m behind it; the exact shoulder shape is hidden under the turret cheeks, C) | 1.80 | |
| +1.0 .. -1.2 | 1.49 (deck) | 1.66 fender strip / 1.80 skirt | turret covers the deck |
| -1.2 .. -3.35 | 1.49 | left 1.795, right 1.895 (slat boxes) | |
| -3.35 .. -3.84 | stern fittings only (2 transverse barrels, cables, optional slat screen): x +-0.94 | | |

### C2. Front-view cross-section at the nose (x half-width, y), A from BP front view
* glacis rectangle: x +-0.953, y 0.85 (crest) ... 1.33 (top edge)
* front fender boxes: x 0.953 ... 1.62 (1.77 at the lip), y 0.80 (lip) ... 1.32 (top rear edge); front face slanted forward 40 deg
* tracks (visible below the lips): x 1.118 ... 1.756, y 0 ... 0.80; track top where it passes under the fender lip y = 0.80-0.85
* nose features: bolt row y 0.81 (z 2.884), lugs/hooks y 0.62-0.75, lower bumper plate edge y 0.30-0.40 with centre V down to 0.27 (BP; photo suggests ~0.35), lower rear bumper edge y 0.45 / V 0.33
* skirts: outer face x +-1.80, y 0.38-1.335 (lower edge zig-zag, B/D)
* turret front starts above y 1.34 (turret researcher).

### C2b. Cross-sections at z stations (half profile, x >= 0 = vehicle left; mirror for the right) - top surface polylines [x, y] and outer faces

```js
// glacis surface height: y(z) = 0.85 + (2.884 - z) * 0.3877   for |x| <= 0.953, z in [1.62, 2.884]
const SECTIONS = {
  "z=+3.20 (fender tips only)":  { top: [[1.00,1.02],[1.70,1.02]],  bottom: 0.85, outer: 1.70, note: "front slope of the fender box, no hull behind" },
  "z=+2.884 (nose crest)":       { top: [[0,0.85],[0.953,0.85]],    fender: { x:[0.953,1.70], yTop: 1.16, yLip: 0.835 }, track: [1.118,1.756], note: "glacis crest edge; fender box beside it; track visible under the lip (y<0.83)" },
  "z=+2.25 (mid glacis)":        { top: [[0,1.096],[0.953,1.096]],  fender: { x:[0.953,1.66], yTop: 1.265, yLip: 0.80 }, skirt: { x: 1.80, y:[0.50,1.265] }, note: "skirt panel 1 hides the track" },
  "z=+1.62 (glacis top edge)":   { top: [[0,1.34],[0.953,1.34],[1.49,1.34]], strip: { x:[1.49,1.66], y: 1.33 }, skirt: { x: 1.80, y:[0.38,1.335] }, note: "shoulder from 0.953 to 1.49 within ~0.3 m behind the edge (C)" },
  "z=+1.30 (roof ahead of turret)": { top: [[0,1.37],[1.49,1.37]],   strip: { x:[1.49,1.66], y: 1.33 }, skirt: { x: 1.80, y:[0.38,1.335] } },
  "z=+0.167 (ring centre)":      { top: [[0,1.38],[1.49,1.38]],     strip: { x:[1.49,1.66], y: 1.33 }, skirt: { x: 1.80, y:[0.38,1.335] }, note: "race collar +0.045 at r 0.95..1.05 belongs to the turret (ring plane 1.425), turret above" },
  "z=-2.50 (engine deck)":       { top: [[-0.75,1.36],[0.35,1.36]], leftBoxTray: { x:[0.35,1.63], yFloor: 1.25, yRim: 1.385, outerFace: 1.795, yLow: 0.82 }, rightLids: { x:[-1.68,-1.13], y: 1.38, outerRail: -1.895 } },
  "z=-3.30 (rear plate)":        { top: [[-1.49,1.34],[1.49,1.34]], plate: { yTop: 1.34, yBottom: 0.95, halfWidth: 1.49 }, lowerPlate: { yTop: 0.95, yBottom: 0.47, halfWidth: 1.10 }, note: "tracks x 1.118..1.756 visible below y 0.8 on both sides" },
};
```

### C3. Rear/engine-deck plan layout (nose-up top view, [x,z] boxes, A- from BP)

| item | x range | z range | remark |
|---|---|---|---|
| engine-deck central rounded hatch (corner r 0.08) | -0.82 ... +0.80 | -2.76 ... -3.17 | pill handles, hinge at rear |
| main engine-deck cover behind the turret | -0.75 ... +0.78 | -1.79 ... -2.76 | two pill-shaped recessed handles at x +-0.30, z -2.45 |
| left-rear stowage box / mesh tray (slat wall outside, tube rail) | +0.35 ... +1.63 (rails to 1.795) | -2.26 ... -3.65 | top rim y 1.385-1.40; photos t90m_cc0_14/18, 2397 |
| right-rear stowage / slat-walled frame (3 rectangular lids, pill handles) | -1.68 ... -1.13 | -1.50 ... -3.12 | right wider (to 1.895): tube rail and slat wall on the outside |
| 2 stern barrels A, B (transverse, see E3) = the two frames with a central circle in the BP top view | -0.94 ... +0.94 (each 0.92 long) | -3.25 ... -3.83 | centre z -3.54, y 1.45, d 0.58 |
| towing cables | -0.95 ... +0.95 | -3.12 ... -3.22 | black bundle in BP; eyes hang down at x +-0.83 |
| round access plate (5 bolts) on the lower rear plate | x 0, y 0.94, d 0.36 | z -3.35 | bolt circle d 0.32 |
| 4 inclined slotted lugs flanking it | x +-0.22, +-0.40, y 0.84-0.96 | | C |
| rear tow hooks (vertical shackle lugs) | x +-0.68 | y 0.70-1.0 | A- (BP rear view) |

---------------------------------------------------------------------------------------------------------------------------------

## D. Running gear (per side, mirror for the other side)

```js
const GEAR = {
  // road wheels: 6 per side, twin-disc wheels with rubber tyres
  wheelZ: [2.092, 1.320, 0.539, -0.248, -1.030, -1.806],   // A  (pitch 0.78)
  wheelY: 0.413, wheelR: 0.36, wheelRimR: 0.295, hubCapR: 0.098, boltCircleR: 0.18, boltCount: 6, ribCount: 6,   // ribs: BP draws 6 (between the 6 bolts), the T-90SM photo shows 8 -> use 6-8     // A (BP: tyre r 0.355, rim 0.295, hub cap 0.098)
  wheelDiscW: 0.115, wheelDiscGap: 0.185,                  // C+ : two discs, centre-to-centre 0.30, guide horn runs between them
  wheelX: 1.437,                                           // wheel centre-plane = track centre (A)
  // idler (guide wheel) and sprocket
  idler:    { z: 2.84,   y: 0.79,  r: 0.275, rTrack: 0.33, x: 1.437 },         // A  (BP: hub centre y 0.78, rim-arc fit y 0.815, r 0.28)
  sprocket: { z: -2.569, y: 0.767, r: 0.33,  rTrack: 0.35, teeth: 14, pitchR: 0.308, x: 1.437, hubR: 0.14 },   // A (centre), B (teeth, radii)
  // return rollers (3 per side, hidden behind the skirts on every photo -> C)
  rollerZ: [1.32, -0.25, -1.81], rollerY: 0.96, rollerR: 0.11, rollerW: 0.14,    // C: above road wheels 2, 4, 6 (even spacing 1.56 m)
};
```

* **Track.** Steel link track, pitch 0.137 m, 97 links per side (B), plate width 0.58 m, overall width over the end connectors 0.64 m (A), thickness (shoe + pin) 0.055 m, a central **guide horn** per link 0.09 m high
  (it is the central ridge seen on the front view: BP front view shows two bands of link rows 0.29 m wide each with a 0.05 m horn column between them). Each shoe has two elongated through-slots (visible as dark ovals on the front view and in photo 2396) and two raised end connectors on the outer/inner edges.
  No rubber pads and no road-wheel-width track "bridge" are visible on the T-90M; **the track appears black-brown (oiled/painted) with lighter worn edges** (G).
* **Track path (outer surface of the shoes, plane x = +-1.437)**, measured on the BP silhouette (A):
  lower run on the ground (y = 0) from **z = -2.06 to z = +2.27** (contact length 4.33 m); **front climb at 35 deg** from (z +2.27, y 0) straight up to the idler's lower front tangent at about (z 2.96, y 0.49), wrapping the idler (outer radius 0.33 incl. shoes, centre (2.84, 0.79));
  upper run almost straight and taut from the idler top (y 1.13) to the sprocket top (y 1.12), passing over the 3 return rollers (sag only 0.01-0.02 m between rollers - draw it straight; it is hidden behind the skirts anyway);
  **rear climb at 30 deg** from (z -2.06, y 0) to about (z -2.93, y 0.50) where it wraps the sprocket (pitch radius 0.308, outer track radius 0.35, centre (-2.57, 0.77)).
  The wheels roll on the inner surface of the lower run (wheel bottom 0.053 m above the ground = shoe thickness); wheel 1 sits 0.18 m behind the point where the track leaves the ground.
* **Road wheel detail (A)**: tyre outer r 0.36 (two thin black rubber rings on the outer rim of each disc, 0.03 m thick), steel/aluminium disc with **6-8 radial stiffening ribs** (BP: 6; photo t90ms_right_rae2013-05: 8), central hub boss with cap r 0.098, **6 bolts** (d 0.03) on a bolt circle r 0.18, lightening ring grooves at r 0.295 and r 0.25. Painted body colour.
* **Sprocket (A)**: two toothed rings (each 0.07 m wide, centre-to-centre 0.30), 14 teeth, large flat hub with 3 concentric rings (r 0.03/0.06/0.10 + outer boss r 0.14), 8 lightening holes between hub and rim.
* **Idler (A)**: smooth double wheel r 0.275, mounted on a crank arm with the track-tension screw (hidden behind the first skirt panel/fender box); hub boss r 0.057.
* **Swing arms / torsion bars / shock absorbers**: hidden behind the skirts (C). Arms trail backwards (wheel behind pivot); hydraulic shock absorbers at wheel stations 1, 2 and 6 (T-72 layout). Only needed in the "skirts off" mode: arm length 0.27 m, section 0.12 x 0.10.
* **Mud flaps / aprons**: **none** - the front fender box has a steel rolled lip; no rubber aprons are visible on any T-90M photo.

### D1. Side screens (skirts) - toggle group "skirts"

```js
const SKIRT = {
  x: 1.80, t: 0.04,
  // dividers (z) between the 6 solid panels, front edge first, last = end of solid section / start of slat section   A
  Z: [2.574, 1.949, 1.311, 0.672, 0.024, -0.620, -1.206],
  yTopFrontEdge: 1.225,           // first panel top at its front edge (follows the sloping fender); then rises to 1.335 at z = 1.949 and stays flat
  ySeam: 1.01,                    // horizontal seam between the rigid upper plate and the rubber-fabric lower part     A
  yLowAtDivider: 0.48, yLowAtMid: 0.38,   // lower edge is a shallow V per panel: peaks 0.48 at the dividers, valley 0.38 at mid panel (depth 0.10)   A
  firstPanelLowerEdge: [[2.588,0.653],[1.949,0.496]],   // panel 1 lower edge: straight diagonal (clears idler/wheel 1)
  frontEdgeVertical: [[2.574,1.225],[2.588,0.653]],
};
```
* **Panels:** 6 solid panels per side (each ~0.64 m wide; first 0.625, last 0.586), 4-5 thin vertical joints between them, each panel hinged at the top to the fender edge by 2 hinge brackets
  (round bolt heads + vertical pin, photo t90m_cc0_21_skirthinge.jpg) and held down by one latch bolt near the lower third (small circle at y 0.97 visible on the BP at each divider).
  The **upper 0.32 m (y 1.01-1.335) is a rigid steel plate**, the lower part (y 0.38-1.01) is **rubber-fabric** (flexes when moving, photos a23-02/a23-16). No Relikt blocks on the T-90M skirts (A, photos); the Army-2023 moving photos show skirts wobbling.
* **Rear slat (bar-armour) section** (covers engine-compartment cooling-air openings): from z = -1.206 to -3.64 on each side. Outline, [z, y]:
  `SLAT = [[-1.206,1.335],[-2.50,1.335],[-2.50,1.385],[-3.64,1.385],[-3.64,1.03],[-3.36,0.80],[-3.03,0.83],[-2.36,0.85],[-1.206,0.48]]` (A; lower edge = straight diagonal from the bulkhead up to the sprocket top, then horizontal over the sprocket).
  Made of **9-10 horizontal round bars (d 0.025, pitch 0.11 m at the top, closing to 0.05 at the bottom)** between 4 vertical flat ribs (z = -1.206, -1.8, -2.35, -3.0) and an upper solid rail; photo 2397/2401.
  A small hinged inspection flap/hatch (0.29 wide x 0.32 high, handle plate on top, 3 latches) sits in it at **z -1.69 ... -1.98, y 0.98 ... 1.30** (BP side view, photo a20_065); its lid pops up above the top rail.
  At the rear the left side carries the stowage box/tray on top (z -2.26 ... -3.64, y 1.335-1.40), with a vertical tubular guard rail at z = -3.2 and a bracket at z = -3.62.
* The skirt group = 6 panels + slat section, **both sides**. Everything under it (track upper run, rollers, swing arms) becomes visible when switched off.

---------------------------------------------------------------------------------------------------------------------------------

## E. Hull top / front / rear detail inventory

Positions are for the left side; (L only) / (R only) mark asymmetry. y = height of the item centre unless stated.

### E1. Nose and glacis
| item | position / size / shape | conf | source |
|---|---|---|---|
| **Glacis plate** | x +-0.953, from (z 2.884, y 0.85) to (z 1.62, y 1.34); 21.3 deg. Bolted/riveted seams: a bolt row (6 big bolts) along the nose crest and bolt rows on the louvre field (below); the glacis itself is a plain plate with welded-on brackets | A | BP, 2612, 2396 |
| **Glacis ERA/louvre field ("stepped plate field")** | ONE structure, seen in two finishes: bare painted louvre (Army-2022: 2396/2612) or with sand-textured covers (Army-2021: cc0_09, T-90M_01). Lies on the **upper part of the glacis**: along-slope 0.07-0.50 m below the glacis top edge = **z 1.70 ... 2.10, y 1.31 ... 1.155**, centred x = 0, **width 1.10 m (x +-0.55)**. 4 columns (each 0.275 wide, separated by 3 raised vertical ribs 0.02 wide), each column = 1 flat top plate (0.12 along the slope, 3 bolt heads on its upper edge) + **4 steps** (each ~0.075 along the slope, the lower edge of every step is a raised lip 0.02 high, so seen from the front they read as horizontal slots) + a row of 3 big hex bolts (d 0.04) on the lower edge (z 1.70). Overall field thickness 0.05-0.07 above the glacis. **Left empty (plain plate): the lower glacis from z 2.10 to the crest 2.884 (0.8 m of slope) except the headlights, brackets and bolt row; also the 0.07 m strip under the roof edge** | A- (position from the 2396 elevation scale, +-0.05; width from 2396/2612) | 2396, 2612, cc0_09, BP top view |
| **2 wedge plates** flanking the field | one each side, **x 0.55 ... 0.86**, z 1.62 ... 2.15: a flat plate raised 0.05 above the glacis whose outer edge is bevelled (slopes down to the glacis surface toward the headlight); sand-textured; two large hex bolts (d 0.05) on a lug at the lower (rear) outer corner; pill-shaped top | A- | 2396, 2612, cc0_09 |
| **Headlights** (2) | lens centres at x = +-0.78, y = 1.06 ... 1.10, lens plane z = 2.50 (just ahead of the field's lower end), on a short stand (0.12) over the glacis surface. Barrel-shaped housing d 0.19 x 0.18 long, axis along +z, **U-shaped tube guard** (tube d 0.016, 0.28 x 0.28 loop projecting 0.10 in front of the lens, 3 legs welded to the glacis). Vehicle RIGHT (x -0.78): open dark lens ring; vehicle LEFT (x +0.78): lens with a hinged half-visor/flip cover plate. Small black cable conduits run from each lamp up to the roof | A- (x, y); C (z) | 2396, 2612, cc0_09; BP front view (x -0.73/+0.87, y 1.10-1.13), BP top view (housing z 2.55-2.79) |
| **Marker lamps** (2) | small round lenses d 0.07 on short posts at **x = +-0.90, y = 1.37, z = 1.58** (just above the glacis top corners, beside the wedge plates, facing forward), conduit down the glacis edge | A- | 2396 (y from the 385 px/m elevation scale), 2612 |
| **Nose-crest bolt row** | **6** round bolt heads with big washers (d 0.055) on the crest strip at y 0.81, z 2.884, x = +-0.16, +-0.48, +-0.81 (BP front view; photo 2396 shows the same row, partly hidden by the sign) | A | BP front zoom, 2396 |
| **Ribbed hinge/tow brackets row** | **8** ribbed brackets hanging under the crest strip (each 0.06 w x 0.11 h, 4 transverse ribs / stacked rings): x = +-0.10, +-0.34, +-0.77, +-0.99, y 0.62-0.72. The outer pair (+-0.99) are the **tow hooks** (a bit bigger, 0.08 w); the inner ones carry the trim-vane hinges / mine-plough lugs | A | BP front zoom, 2396 |
| **Small nose fittings** | 2 vertical pill cylinders d 0.04 x 0.12 at x = -0.67, +0.69 (y 0.69); 2 round tow eyes (ring d 0.05 on a bracket) at x = +-0.45, y 0.62; 1 small **U-fork lug at x = -0.21 only**, y 0.50-0.60 | A | BP front zoom |
| **Trim vane (wave breaker)** | stowed as a thin flat lip plate 1.80 m wide x 0.10 protruding in front of the crest at y 0.80 with 2 sloped side brackets at x +-0.95 (angled 40 deg); erected state is not shown on any photo (a 1.8 x 0.35 plate hinged on the lip, swings up 45 deg) | C | 2396, BP side view (beak/vane tip (3.09,1.115)) |
| **Lower nose plate** | 30 deg slope (B1), width +-0.95, carries 2 vertical angled brackets at x +-0.35 (y 0.50-0.70) | C | 2396 |
| **Lower bumper plate / tow beam (lower nose plate bottom edge)** | thin stepped plate across x +-1.0: bottom edge y 0.40 for 0.45 < |x| < 0.82, y 0.36 for 0.22 < |x| < 0.45, **central V pointing down from y 0.39 at x +-0.15 to 0.27 at x 0**, outer ends drop to 0.30 at |x| > 0.85; **4 upright U-brackets** (0.06 w x 0.10 h) on its top edge at x = +-0.45, +-0.78 | A | BP front zoom; photo suggests the whole plate is ~0.05-0.1 higher (V tip ~0.35) |
| **Driver's hatch + 3 periscopes** | round hatch d 0.50 at x 0 (+-0.05), z ~ 1.40, y 1.38 on the roof strip ahead of the turret ring, **hidden under the turret front overhang and the barrel on every front photo**; periscopes (3, each 0.12 x 0.05 blue-coated windows) on its front edge x = -0.18, 0, +0.18, y 1.42; hatch lid hinged on its rear/left with a spring pivot (T-90M_05/06 show the hinge and an empty hexagon-shaped opening). **Visible instead from the front: a small raised rectangular lid 0.23 x 0.10 x 0.04 at x = 0, z 1.63 on the roof strip, 2 tabs** | C (hatch) / A- (lid) | 2612, 2396, cc0_06 |
| **Gun-travel / barrel rest** | none on the hull (the gun is shown unsupported); barrel root rests over the glacis centre | | |
| tow cable | none at the front | | |

### E2. Fenders and sides
| item | position / size | conf | source |
|---|---|---|---|
| **Front fender boxes** | B3 (wedge). Tops carry 3 flat plates with raised stiffener ribs, 4-5 bolts each, and a square access plate near the outer top corner; outer wall vertical with 2 rows of rivets | A- | 2396, f34l_mod2020, BP |
| **Fender lip over the track** | rolled steel lip, curved, at y 0.80-0.85, from z 3.35 to z 2.60 | A | BP side |
| **Unditching log on the LEFT skirts (L only)** | the long "tube" of photo 2397 is a **painted timber** (uneven thickness, knots, drying checks; steel cap on each end, 3 steel straps): the T-90M's self-recovery log, moved here from the rear plate (the stern carries the fuel barrels). Measured against the upper skirt panels (0.325 m tall) at the same depth: it covers ~3/4 of their height, top 0.065 below the panel top, underside on the steel/rubber seam -> **d ~0.24, axis y 1.15**, carried on 3 brackets on the panels' outer face (axis **x ~1.95**), from panel 1 (z ~+2.2) back to the slat section's front post (z ~-1.19). Its top (1.27) is under everything the turret sweeps at any yaw (net 1.37, bustle floor 1.425). (Earlier read as an OPVT snorkel case lying on the fender at y 1.47 - that put it 0.33 m too high, into the turret net and the bustle's sweep.) | B | 2397 (clear: panel seams line up above and below it), not drawn on the BP |
| **Left front fender strapped box (BP)** | x +1.08 ... +1.51, z +1.31 ... +2.26, 2 straps | A- | BP top view; corresponds to the lidded box in 2610 (0.43 x 0.95 x 0.25, lid with 2 pill handles) |
| **Right front fender box (R only)** | x -1.13 ... -1.58, z +1.12 ... +2.26, height 0.25 with rounded top edges: stowage box with 3 hinged lids (BP shows 3 long slots = lid seams/handle recesses 0.04 x 0.35); right-rear 3/4 photo 2401 shows it next to the turret front | A-/B | BP top view, 2401 |
| **Fender strips along the hull** | x 1.49 ... 1.66, z +1.6 ... -3.35, with paired bolt heads every 0.5 m, grab rail brackets | A- | BP top |
| **Left inspection flap on the slat section** | see D1 (z -1.69 ... -1.98) | A | BP side view, a20_065 |
| **External fuel tanks on the fenders** | **none** (T-72B/T-90A carry cylinders on the right fender; the T-90M keeps its external fuel in the 2-3 barrels at the stern, E3) | B | 2397, 2401, BP top view |
| **Skirts, slat section, inspection flap** | D1 | A | |
| **Left-rear stowage box / tray, barrels** | E3 | | |

### E3. Rear deck and rear plate
| item | position / size | conf | source |
|---|---|---|---|
| engine deck central hatch, main cover, pill handles, D-rings | C3. Pill-shaped recessed handles 0.12 x 0.05, D-ring/lifting eyes (triangular, d 0.09) at the four corners of the central hatch; antenna base (black rubber/plastic, d 0.10) on the deck near the turret rear, side uncertain (left, x +0.9, z -2.2 per photo 2397) | A-/B | BP, cc0_15, cc0_16 |
| **air-intake / exhaust louvres** | fine horizontal-slot grille on the engine-deck rear-left (x +0.45 ... +0.95, z -1.6 ... -2.2, visible in cc0_13 lower left); the T-72/T-90 exhaust leaves through the **left rear** of the deck (muffler outlet under the tray) | C | cc0_13, T-72 layout |
| **filler caps** | 3 screw caps d 0.07 + 1 plug on the rear deck right of the central hatch (x -0.6 ... -0.9, z -2.9) and 2 on the right-rear stowage frame | B | cc0_16 |
| **left-rear stowage box + mesh tray (L)** | solid steel box (lids, 3 round bosses on its outer wall, 2 latch brackets at the bottom) x 0.95 ... 1.62, z -2.55 ... -3.30, y 1.00 ... 1.40, top rim 1.40; BP/cc0_14/cc0_18 show an open perforated-sheet tray (floor y 1.25) with a tube rail and slat guard rail forward of it at x 0.35 ... 1.63, z -2.26 ... -3.65 | B- (box, 2397) / A- (tray, BP) | 2397, BP, cc0_14, cc0_18 |
| **STERN FUEL BARRELS A, B (Army-2022 fit)** | **two barrels lying TRANSVERSELY (axis along x) across the stern**, in line: A on the right x -0.94 ... 0.0, B on the left x 0.0 ... +0.94; d 0.58-0.60, length 0.92 each, **centre z -3.54, y 1.45** (BP side view: circle r 0.29; they hang 0.2 m behind the rear plate, the lower half is hidden behind the rear fittings); ribbed drum shells (2 rolling beads), flat lids with an embossed circle at the right end of A and left end of B, **2 steel straps each** with latch buckles, black corrugated hoses (d 0.025) with metal clamps running to filler pipes on the rear deck, a small filler cap (d 0.07, nut + chain) on top of each | A- (position/size, BP side+top view) / B (arrangement, photos 2401, cc0_12/13) | BP, 2401, cc0_12, cc0_13 |
| **LEFT-REAR BARREL C (optional)** | one barrel with its axis ALONG z, lid facing rearwards, d 0.62, length 1.05, resting on 2 U-brackets on top of the left-rear stowage box: centre **x +1.05, y 1.70, z -2.85** (top at the turret-cage top level 2.0); 2 straps, hoses to the deck | C+ | 2397 (clear), 2401 |
| **rear slat screen (optional, Army-2022 fit)** | hanging slat panel of 3 sections (each 0.62 wide, 0.60 tall, 8 horizontal flat bars + 2 vertical stiles), spans x -0.95 ... +0.95, hinged under the barrel supports at y 1.15 and swinging out so that its lower edge is 0.15 m behind the rear plate (y 0.55); not drawn on the BP | B- | 2401 |
| **towing cables** | two steel ropes (d 0.035, light-grey twisted steel), coiled/looped on the stern: loop bundle hangs at x -0.55 ... -0.40 from the barrel support down to y 0.90 (2401); a coil lies along the rear deck edge under the barrels (cc0_13); eyes ring d 0.12 at the rear tow hooks (x +-0.83, y 0.84) | B- | 2401, cc0_13, BP rear view |
| tow hooks (rear) | x +-0.68, y 0.70-1.0, vertical lug with eye | A- | BP rear |
| round 5-bolt access plate | x 0, y 0.94, d 0.36 | A | BP rear view |
| mud flaps | none | | |
| **unditching log** | on the **left skirts** (see the row above), not across the rear (the T-90A has it across the rear; the T-90M's stern carries the fuel barrels) | B | 2397, 2401, BP |
| spare track links | none visible on the T-90M hull; (T-72B3 carries some on the glacis - do not add) | B | |
| tools | shovel/axe/crowbar on the left fender or skirts are not visible on photos; leave out (or 1 shovel on the right fender, C) | C | |
| smoke provision (TDA, engine smoke) | no external fittings visible; smoke grenade launchers are on the turret | B | |
| hull antennas | 1 black whip antenna base on the rear deck with a flexible spring mount (C: left rear, x +0.9, z -2.2); further whips on the turret | C | cc0_15, 2397 |
| lifting/tow eyes | D-rings (triangular, d 0.09) at the corners of the central rear hatch, 2 on the glacis bottom corners (tow hooks) | B | cc0_15, cc0_17 |

---------------------------------------------------------------------------------------------------------------------------------

## F. Hull ERA (Relikt) layout - code-ready description

**The only hull-mounted ERA on the T-90M is the stepped "louvre" field on the upper glacis plus its two wedge plates** (E1). Hull sides, fender boxes, skirts, rear: no external blocks (all the visible Relikt blocks sit on the turret: cheek arrays, roof, sides -> turret researcher).
Evidence: photo T-90M_09 (Army-2021) shows the field with sand-textured covers; the Army-2022 photos (2396/2612) show the same structure painted.
The field is *not* a set of loose boxes: model it as one stepped panel (below). Russian sources add that ERA modules are also hidden inside the upper skirt plates and the fender boxes - draw nothing there.

```js
// Glacis frame: u = +x ; going DOWN the glacis from the top edge centre G0 = (0, 1.34, 1.62):  P(d,u) = G0 + d*(0, -0.3626, +0.9319) + u*(1,0,0)   (d = slope distance in metres)
// outward normal n = (0, 0.9319, 0.3626)
const GL_FIELD = {                // A-  (+-0.05)
  d0: 0.07, d1: 0.50,             // along-slope extent below the top edge (z 1.69 ... 2.09, y 1.315 ... 1.16)
  halfW: 0.55,                    // x +-0.55
  cols: 4, colPitch: 0.275, ribW: 0.02, ribH: 0.02,
  topPlate: { d: [0.07, 0.19], bolts: 3 },                  // flat plate, 3 bolt heads d 0.03 on its upper edge
  steps: 4, stepLen: 0.075, stepLip: 0.02, stepRise: 0.012, // 4 steps, each rising 0.012 above the previous one towards the TURRET (stepped like roof tiles), lip 0.02 tall facing the nose
  lowerBolts: { d: 0.50, x: [-0.40, -0.13, 0.13, 0.40], n: 3, headD: 0.04 },
  thickness: 0.06,                // total standoff over the glacis
  finish: "sand-textured ERA covers (#6A6E64) in Army-2021 photos, plain hull green in Army-2022 photos"
};
const GL_WEDGE = [ // mirror for x < 0
  { xin: 0.55, xout: 0.86, d0: 0.0, d1: 0.55, raise: 0.05, outerBevel: 45, boltLug: { x: 0.80, d: 0.50, headD: 0.05, n: 2 } } ];
// suggestion for ballistic ERA solids (makeEraBrick): 4 slabs, one per column: centre (colX = -0.4125, -0.1375, +0.1375, +0.4125 ; y 1.235 ; z 1.90), size 0.265 (u) x 0.40 (along slope) x 0.04, normal = glacis normal   (C)
```
* Block/tile size in the louvre field: 0.265 x 0.075-0.12 x 0.02 per step (ballistic slab: 0.265 x 0.40 x 0.04).
* Colour: sand-textured dark grey-green, rougher and slightly lighter than the hull paint (G); the wedge plates in 2396/2612 are the lightest, dust-coated items on the glacis.
* The old model's 7 x 3 brick glacis, the 6 hull-side bricks and the skirt bricks must be removed.
* The simulator's "ERA" toggle should therefore switch: turret ERA + this glacis field (4 slabs + 2 wedges); nothing else on the hull.

---------------------------------------------------------------------------------------------------------------------------------

## G. Surface and colours (sRGB, albedo in neutral daylight; photos are tinted by the weather)

| surface | colour | remark |
|---|---|---|
| 4BO protective green (hull, skirts, fenders, wheels) | **#5C6648** (92,102,72); shadow side #46503A, lit #727C5E | matte, slightly chalky; measured 111-118/118-124/95-103 on lit areas of 2396/2612, 75/82/63 on wet skirts (2397) |
| ERA / cover-plate finish (sand-textured anti-IR coating) | #6A6E64 (106,110,100), rough, no gloss | looks lighter than the hull under sun (up to 146,148,139) |
| road wheels / sprocket / idler discs | hull green #5C6648 (slightly darker #54603F), tyre rubber #1E1E1C, hub cap steel #3A3D36 | |
| tracks | links dark brown-black #2A2824, worn pad faces / end connectors #5A564E, horn tops #6B665C | wet, oily; mud variant #6B5A45 |
| skirt rubber part | #3F4634 slightly darker than the steel upper plate | |
| fuel barrels, boxes | #5C6648 (barrels slightly more yellowish #68724F) | |
| nets (turret researcher) | rope #5F6650, knots #4A5240 | |
| towing cables | grey steel #6E6F68 | |
| bolts / hinge pins | #3A3D36 | |
| markings | white tactical number on the skirts/turret; star-and-flag sticker "FORUM ARMY" is an event decal - not needed; typical combat vehicles carry white "Z"/"V" symbols - optional | |

Typical wear: dust/chalk film on horizontal surfaces (fender tops, deck: lighter by 15 %), mud splash on the lower third of skirts and on tracks, darker oily streaks below the hinges and around the barrels, paint chipping at the fender lips and hatch rims, rust-orange on D-ring eyes and hinge pins (cc0_15/17). Track pads shiny at the ground-contact edges.

---------------------------------------------------------------------------------------------------------------------------------

## H. Recognition cues and common mistakes

### H1. The 12 hull features that make it a T-90M (and not T-72/T-80/Leopard/Abrams)
1. **Low, very long, flat deck**: fenders at roof level (1.34-1.38 m) over the whole body, 6 evenly spaced road wheels (pitch 0.78 m, no gaps, no pairs), front idler and rear sprocket raised (0.78 m), track climbing at ~35 deg in front. (T-80: 6 smaller wheels, gas-turbine louvres at the rear; Abrams/Leopard: 7 wheels, much taller hull.)
2. **Wedge-shaped front fender boxes** with sloped, faceted tops and rolled lower lip, flanking a narrow glacis (1.9 m).
3. **Glacis with a stepped louvre field (4 columns x 4 steps, upper glacis) flanked by two raised wedge plates** and two **headlights with tubular loop guards**, plus the **row of 6 big bolt heads + 8 ribbed hanging brackets** along the nose crest and a **V-shaped lower bumper plate**.
4. **Six solid skirt panels with sawtooth (shallow V) lower edges** and a **rear horizontal-bar slat section** with a sloped bottom edge above the sprocket.
5. Skirts hinged at the top on visible brackets; upper steel plate + lower rubber part (flexes).
6. **Long tube/case on the left fender**, strapped boxes on the front fenders.
7. **Rear: stowage box + mesh tray on the left, lidded stowage frame with slat wall on the right, central rounded engine hatch with pill handles, cables looped on the stern.**
8. **Two ribbed fuel barrels lying across the stern (+ a third on the left rear deck on some vehicles) with straps and black corrugated hoses**, and a hanging slat screen below them (Army-2022 fit; optional but very characteristic).
9. **Track with a central guide ridge** and slotted shoes; **sprocket with a big hub and 14 teeth** at the rear.
10. **No spare tracks on the glacis**, no side fuel drums on the fenders (barrels are at the stern only); the unditching log is carried on the LEFT skirts (not the rear, not on the fender).
11. The turret sits **centrally (ring centre z ~ +0.15, above the gap between road wheels 3 and 4)** and its bustle/cage extends almost to the hull rear plate (turret researcher).
12. Hull proportions: length 6.7 m (+0.3-0.5 m of stern fittings) x width 3.6 m (skirts) x roof 1.38 m: the hull is 1.9 x wider than high; the roof/ring plane is the same height as the skirt top.

### H2. Mistakes a builder is likely to make (all present in the old model)
* wheel count/size: 6 wheels, d 0.72, **tyres visible (black rubber) on a green disc with ribs**, not brown/orange discs.
* glacis angle 21.3 deg (68.7 from vertical) - and a glacis only **1.9 m wide** with the **fender boxes wider than the glacis** (not a full-width glacis).
* **fender boxes missing / skirts as flat rectangles**: skirts need the 6-panel rhythm, V lower edges, and the slat section.
* putting ERA blocks on the hull sides/skirts/fenders or a 7 x 3 brick wall over the whole glacis (the T-90M has only the small stepped field on the upper glacis): the old model's 21 glacis bricks, 6 hull-side bricks and skirt ERA must go.
* hull roof too high (old 1.42; correct 1.38 for the flat roof, 1.425 for the turret ring plane) and too short a glacis; belly/clearance 0.47 m.
* turret ring too far forward (old RZ 0.30 -> 0.167) and ring plane 1.425 (turret) vs hull roof 1.38.
* tracks narrower than real (plate 0.58, over connectors 0.64) and at the wrong x (centre +-1.437, not +-1.67).
* the wheels are not "double wheels side by side" in the front view: each road wheel is a twin-disc unit with the guide horn between the discs; the track has one central ridge.
* forgetting: sprocket teeth, idler crank, headlight guard loops, towing cables, rear screen, filler caps, pill handles, D-rings, antenna base, hinge brackets, bolt rows.
* the long unditching log of the T-90A, the shovel on the glacis, side-mounted fuel drums on the fenders: do not add. The barrels belong at the STERN (two transverse + optional one longitudinal on the left rear deck).

---------------------------------------------------------------------------------------------------------------------------------

## I. Notes for the integrator / turret researcher: values to double-check

1. **RZ (turret-ring centre z)** - recommended +0.167 (+-0.2) = the turret researcher's value (A3); the old 0.30 is too far forward. Check by overlaying the turret outline on `blueprints/t90m_side_left.png`.
   **YR**: the flat hull roof is 1.38 m, the turret group origin (ring plane) 1.425 m (SPEC_TURRET). If the integrator wants a single TK.YR use 1.425 for the turret origin and keep the hull roof plates at 1.38 (a 0.045 m collar ring hides the step); do not move the roof to 1.425, it would lift the fenders and skirts' top edge (1.335) relationship.
2. Hull length: the BP gives 6.70 m (nose tip to rear plate) vs published 6.86 m; I used the BP (self-consistent). If ZF = 3.43 is kept, the whole hull must be stretched by +2.4 % in z - not recommended.
3. Turret extents on the BP (hull frame; cross-check with SPEC_TURRET): front cheek tip z +1.58, solid turret rear wall z -2.72, cage end z -3.34, roof 2.05 m (front) / 2.21-2.28 m (hatch zone), gunner hatch ring centre (x +0.50, z -0.73, d 0.72), commander hatch ring (x -0.70, z -0.48, d 0.77), gun axis at the muzzle y = 1.67 and at the mantlet y = 1.71 (SPEC_TURRET: 1.70-1.71).
4. Road wheel diameter 0.72 (BP/photos) vs 0.75 (published): visual match with photos is better with 0.72.
5. Glacis field: the louvre (Army-2022) and the sand-textured stepped plates (Army-2021) are the SAME structure with / without covers; the BP's plain 2 x 6 plate rows differ from both (the BP is probably a pre-series drawing). Position (z 1.70-2.10) derived from the elevation scale of photo 2396, +-0.05 m.
6. Return roller positions are class C (never visible on a T-90M photo).
7. **Width asymmetry / rear widths.** BP plan view: skirts +-1.80 for z > -1.2; behind the bulkhead the right side is 1.895 and the left 1.795 (right slat-walled frame is wider). BP front and rear views show +-1.905 at heights 0.6-1.3 on BOTH sides: these silhouettes include the slat-section frames, so the real vehicle is about 3.80 m wide over the rear slat frames and 3.60 m over the front skirts. I modelled skirts at +-1.80 and the rear frames at +-1.80 (left) / +-1.895 (right); if the integrator prefers symmetry use +-1.85 for the rear frames.
8. **Stern barrels.** Two transverse barrels (A, B) are consistent between the BP (side-view circle r 0.29 at z -3.54, y 1.45; top-view frames 0.92 x 0.58) and photo 2401; barrel C (longitudinal, left rear deck) is only on photos 2397/2401 and is optional. Barrel diameter 0.58 (BP) vs ~0.65 estimated from photo 2397 - take 0.60.
9. The BP is a 2D drawing from a hobby source (see blueprints/README.md): where a photo of a real T-90M contradicts it (glacis field, front-fender box tops, rear fittings) the photo wins and the spec says so.
10. The camouflage/anti-ATGM net, cheek arrays, RWS and all items above y 1.38 are the turret researcher's domain; the hull side only provides the flat roof (1.38), the ring opening radius 0.95 around (0, RZ = 0.167) and the 0.045 collar.

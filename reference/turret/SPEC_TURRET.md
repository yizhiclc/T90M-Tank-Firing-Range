# SPEC_TURRET.md - T-90M "Proryv-3" turret, gun, turret ERA, optics and equipment

All numbers in **metres**, OUR frames (CONTEXT.md): **turret frame** = origin at the turret-ring centre on the hull-roof plane, `+X` = vehicle LEFT, `+Y` up, `+Z` = gun direction at zero yaw;
**gun frame** = origin at the trunnion, `+Z` along the bore.  "Right" / "left" = the vehicle's.  Every table is for the RIGHT side (`x < 0`) unless it says otherwise; the left side is the mirror (`x -> -x`) except where stated.

**Confidence:** **A** = measured on the calibrated orthographic drawing (`blueprints/`, 209.8 px/m, +-0.01-0.05 m) and cross-checked on photos; **B** = published figure; **C** = estimate / interpretation / photo-only.
**Sources:** (1) the 4-view T-90M drawing `blueprints/t90_4view_sheet_getoutlines_2930x2010.png` (see `blueprints/README.md`); (2) 46 photos in `img/` (see `img/INDEX.md`, referred to below by short names such as *2610*, *061*, *066*, *T-90M_05*); (3) public data (Wikipedia, UVZ, army-recognition, war-thunder wiki - only used for the B-items).

---------------------------------------------------------------------------------------------------------------------------------

## 0. READ FIRST - datum, headline numbers, what is wrong in the current model

### 0.1 Datum (and where my numbers may disagree with the hull spec)
| item | my value | provisional value in the brief | note |
|---|---|---|---|
| ring plane height above ground | **1.42-1.435** (drawing; use **1.425**) | 1.40 | provisional is 2-3 cm low (A).  `SPEC_HULL.md` adopted 1.425 as the turret origin (flat hull roof 1.38 + 0.045 race collar) |
| ring diameter | 1.80 (B, not visible in any view) | 1.8 | ok |
| ring centre, hull z | **+0.167** (C+; `SPEC_HULL.md` A3 independently brackets it to -0.09...+0.21 and **adopted +0.167**, so no shift is needed; I could not see the ring; it is the position that puts the 6.0 m tube's breech face 0.42 m behind the centre and lies over the gap of road wheels 3-4) | +0.30 | if the hull spec keeps `RZ = +0.30`, every `z` in this file must be reduced by **0.133** (`z' = z + 0.167 - RZ`). Simplest: put the turret group at hull `z = +0.167`. |
| hull mid-length / rear plate | hull-frame `z = (1245 - Xsheet)/209.8` | 0 / -3.43 | the hull researcher's datum (rear plate at -3.35 in the drawing) - not my business |

All other numbers are relative to the ring centre / ring plane, so only the two datum numbers above can shift them.

**Cross-check with `reference/hull/SPEC_HULL.md` (read at the end):** same datum (RZ 0.167, YR 1.425); their independent readings on the same drawing agree with mine within 0.05-0.1 m: turret front tip z_hull +1.58 (mine +1.60), turret solid rear wall z_hull -2.72 (mine -2.76), cage end -3.34 (mine -3.33), turret roof 2.05 m above ground (mine 2.03-2.05), hatch-zone top 2.21-2.28 (mine 2.21-2.35), gun axis 1.70-1.71 m above ground (identical), gunner hatch centre x +0.50 (identical).  Wing tips x = +-1.77 lie 0.03 m inside the hull skirt faces (+-1.80) and 0.01 outside the track outer faces (+-1.756).

### 0.2 Headline turret dimensions (A unless noted)
| quantity | value |
|---|---|
| turret length, beak tip to basket rear rail (without barrel) | **4.93** (z = +1.43 ... -3.50) ; armoured shell only (beak tip to roof rear edge): 4.36 (z +1.43 ... -2.93) |
| turret width, over the cheek ledge corners (the widest point) | **3.54** (x = +-1.77, z = +0.25, y = 0.23) |
| roof (plateau) width | at the wing rear corner (z = -0.19): 2.47 (x +-1.236) ; roof-edge line x = +-(1.28 + 0.236 z) ; at the rear edge z = -2.93: 1.18 (+-0.59) ; basket width 2.0 (+-1.0) |
| roof plateau height above the ring plane | **0.60** (= 2.02-2.03 m above ground) ; local steps 0.57 (front) / 0.62-0.69 (hatch plates at z 0-0.22) |
| top of commander's cupola ring | 0.78 (-> 2.21 m above ground; published vehicle height 2.23 m, B - agrees) |
| top of Sosna-U housing / RWS body / meteo mast / whip antenna | 0.92 / 1.43 / 1.62 / >= 3.7 (above ring plane) |
| gun axis height above the ring plane | **0.277** (A; drawing 0.276, front view 0.277) -> 1.70-1.71 m above ground |
| muzzle position | z = +5.576 (A) (5.79 m ahead of hull mid-length with ring at +0.167 -> 2.44 m ahead of the nose tip) |
| plan shape | arrowhead / flat-iron: widest (3.54 m at the ledge) at the front wings, tapering (13.3 deg per side) to 1.18 m (roof) / 2.0 m (ledge flange) at the rear + a wider (2.0 m) basket |
| plan area proportion | width/length = 0.72 ; ledge-level plan area 11.8 m2 (roof plateau 5.9 m2) with its centroid at **z = -0.78 (roof: -1.14)**, i.e. most of the turret lies BEHIND the ring centre; the front overhang beyond the ring (r = 0.9) is only 0.5 m, the rear overhang 2.6 m |

### 0.2b Photo-overlay corrections (2026-12-06, supersede the drawing where they differ)
A pinhole camera was solved for the head-on photo 2396 (headlights, muzzle at ~15 deg elevation; eye height ~1.63 m above ground, pitched up ~2.3 deg) and the model rendered with it on top of the photo; 065 (long lens, scaled by the 0.46 m side-panel pitch) and 2610 cross-checked the heights.
* Armour ledge stays at 0.23, but what reads as the lip in every photo is the bolted **lip band** standing on it, flush with the row-1 tile tops (~0.32), sloping ~40 deg down/forward to ~0.27; the net (5 rows at 0.076 m) hangs from its lower edge down to the hull roof.  Side: a 7 cm box-section ledge flange up to 0.30, the 5 cover panels from 0.30 up to the roof edge (no bare wall strip).
* Wing ramps are flatter than A.3: armour profile (n, y) = (0, 0.23) -> (0.47, 0.37) -> (0.97, 0.515); with the tiles standing 0.085-0.09 proud their tops end flush with the roof, and a 0.085 m step face rises from the ramp to the roof along the wing's rear-inner boundary (photo T-90M_06; in 2396 the tile rows end under the cupola base).  With the old profile the row-2 tiles stuck 8 cm above the roof.
* ~~Gun-shield halves: front-face top edge 0.40 at the slot; one big flat top plate rising ~20 deg to the roof.~~ Superseded by 0.2c.
* Stern drums: axis about level with the rear deck (2401), i.e. y 1.395 / z -3.66 hull, so the basket (bottom 1.675) and its net clear them at every turret yaw.

### 0.2c User review of the turret front (2026-12-06): "<" profiles, gun-mounted mantlet
* **Inner cheek blocks** (between the shield and the wing corner A): in plan a frontal face beside the shield (z 1.31, out to |x| 0.56, the plan drawing's 1.31-1.32) and a diagonal face on to A - the two inner lip segments of the photos.  Under the bolted lip band (0.31 down to 0.23) the face is NOT vertical: it is cut back to the ring plane 0.30 behind the lip, like the wing's undercut, so every segment is a "<" in side view (the drawing's chevron lines) and the outer ends read "<" / ">" head-on (T-90MS 171 / 172 / 177, T-90M_22 / _23, 2610).  The right block starts outboard of the wide right shield half (0.395 at the lip, its inner face slanting in to 0.29 at z 0.57).
* **Gun mantlet**: the two shield halves are one "<"-shaped piece each and RIDE ON THE GUN (the coax port and the muzzle-reference box sit on them; in 065 the box tilts with the raised gun).  Gun frame at 0 deg: nose line 0.025 above the bore axis (turret y 0.30, z 1.36 at the slot, swept back 15 deg), upper facet leaning back 40 deg up to a flat top plate 0.133 above the bore, lower facet leaning back 25 deg to the pointed lower ends.  In 2396 (gun raised ~15 deg) the lit band above the fold is the upper facet (0.08 tall), the darker face below it the lower facet.  At 0 deg the halves are flush with the inner blocks' lips at their outer edges and only 5 cm ahead at the slot (the drawing's beak tip at the gun axis, 1.43 / 0.30).  The turret core (embrasure back wall) is set back to z 0.85 so the mantlet clears it over -6 ... +15 deg; the muzzle-reference box (~0.33 m) lies flat on the left half's top plate.

### 0.3 The current model (src/40c_turret_data.js, TK) versus reality - fix list
| current | real | |
|---|---|---|
| turret 2.6 m wide x 3.3 m long (polygon half-width 1.30, z -1.66...+1.62), rounded 14-gon | 3.54 x 4.93 m arrowhead, wings at the front | far too small / wrong plan |
| shell height TH = 0.84 m, tall sloped prism | roof only **0.60** m above the ring plane (flat plateau), cheeks lower, ledge at 0.23 | the model is a "tall narrow box" |
| gun axis y = 0.44 (`TK.TRUN`) | **0.277** | 0.16 m too high |
| 3 x 2 ERA bricks 0.20 x 0.27 on the cheek facets + roof wedge of 2x9 bricks | 2 x (4+4) large grit-finish tiles per wing (0.243 x 0.46-0.48), 20 deg slope; no tiles on the roof plateau | see section D |
| round cupola at (-0.62, -0.28), Sosna-U window box at (0.40-0.86, +0.76-1.12) | cupola at (-0.72, -0.70); Sosna-U at (+0.52...+0.84, -0.17...-0.54) i.e. BEHIND the ring centre | positions wrong by 0.4-1.6 m |
| no RWS, no basket, no net, no smoke banks, no pods | all present (sections C-E) | |

---------------------------------------------------------------------------------------------------------------------------------

## A. TURRET SHELL GEOMETRY

### A.1 Construction in words (A)
The T-90M turret is a **welded, very low, long, wedge-shaped ("flat-iron") structure**:
1. **Central gun-shield "beak"**: a pointed wedge (width 0.58, length 0.86) in front of the roof; side profile = diamond: tip at the gun axis (z = 1.43, y = 0.30), upper plane rising 25 deg to the roof (reaches y = 0.58 at z = 0.85), lower plane falling 26 deg to y = 0.03 at z = 0.88 (see B.3).
2. Two **flank plates** beside the beak (vertical front faces at z = 1.30, x = 0.29...0.56, y = 0...0.55) carrying the front sensor pods; behind them the beak's top plate is flush with the roof.
3. Two big **wings (cheek arrays)**, one each side, swept back: the front edge (ledge line) runs from A = (-1.089, 1.072) to B = (-1.766, 0.248) at y = 0.23 (length 1.066 m, **39.4 deg from the gun axis in plan; face normal 50.6 deg off the bore axis**). The upper surface of each wing is a two-step ramp of ERA tiles rising inward from the ledge (y 0.23) to the roof plateau (y 0.60), 0.97 m inward (measured along the face normal), slopes **23.1 deg (row 1) and 18.8 deg (row 2) above horizontal**. Underneath, the wing is **undercut**: the lower face runs from the ledge back/inward 0.34 m to the ring plane (34 deg from horizontal), hidden behind a hanging rope net (no armour face is visible there).
4. A **flat roof plateau** at y = 0.60 behind the wings, tapering to the rear (roof-edge half-width `1.28 + 0.236 z`), with the hatches, sights, RWS.  Local steps: the front roof between the beak and the hatch plates sits at y ~ 0.57; the two plates with bolt rows at z 0.0...0.22 (x +-0.39) are 0.62-0.65 high, max 0.69 at x -0.09...+0.17.
5. **Side walls** made of 5 flat cover panels per side, **sloped ~49 deg from vertical** (front-view silhouette = straight line from (+-1.78, 0.22) to (+-1.31, 0.60); in plan the ledge outline runs parallel to the roof edge, 0.43 m outside it), ending in a **horizontal ledge flange** at y = 0.23 (0.05 thick) from which the rope net hangs; below the ledge the lower wall tucks in again (40 deg from vertical) but is still 0.24 m outside the roof-edge line at y = 0.
6. At the rear the shell ends at z = -2.93 and carries the **perforated stowage basket** (z -2.93...-3.50, 2.0 m wide, 5 rails, top y 0.60, bottom y 0.25), see E.
Roof, hatch, sight and equipment positions: section C.  The shell is symmetric about x = 0 (all differences are equipment).

### A.2 Loft sections (A) - full outlines, planar facets between consecutive levels
Vertices of each polygon: right half from the front centre to the rear (x < 0), then the mirrored left half back to the front; z forward.  Winding: counter-clockwise in an (x right, z up) plot, i.e. clockwise seen from above because +X is the vehicle's LEFT.  Heights above the ring plane.
The front-centre part contains the beak (x +-0.29) and flank plates (x +-0.29...0.56, z 1.30); "ring plane" level is the bottom of the net-covered skirt.

```js
// TURRET_SECTIONS: levels = ring plane, 15 %, ledge, 50 %, 85 %, roof (y = 0, .09, .23, .30, .51, .60 m)
const TURRET_SECTIONS = [
  { name:'ring plane', y:0.00, xz:[[-0.290,1.100],[-0.290,1.300],[-0.560,1.300],[-0.826,0.856],[-1.503,0.032],[-1.533,0.057],[-0.805,-3.030],[0.805,-3.030],[1.533,0.057],[1.503,0.032],[0.826,0.856],[0.560,1.300],[0.290,1.300],[0.290,1.100]] },
  { name:'15 %', y:0.09, xz:[[-0.290,1.199],[-0.290,1.300],[-0.560,1.300],[-0.929,0.941],[-1.606,0.117],[-1.626,0.133],[-0.879,-3.030],[0.879,-3.030],[1.626,0.133],[1.606,0.117],[0.929,0.941],[0.560,1.300],[0.290,1.300],[0.290,1.199]] },
  { name:'ledge', y:0.23, xz:[[-0.290,1.353],[-0.290,1.300],[-0.560,1.300],[-1.089,1.072],[-1.766,0.248],[-1.769,0.251],[-0.995,-3.030],[0.995,-3.030],[1.769,0.251],[1.766,0.248],[1.089,1.072],[0.560,1.300],[0.290,1.300],[0.290,1.353]] },
  { name:'50 %', y:0.30, xz:[[-0.290,1.430],[-0.290,1.300],[-0.560,1.300],[-0.962,0.968],[-1.639,0.144],[-1.668,0.168],[-0.918,-3.011],[0.918,-3.011],[1.668,0.168],[1.639,0.144],[0.962,0.968],[0.560,1.300],[0.290,1.300],[0.290,1.430]] },
  { name:'85 %', y:0.51, xz:[[-0.290,0.995],[-0.290,1.300],[-0.560,1.300],[-0.544,0.624],[-1.221,-0.200],[-1.365,-0.081],[-0.687,-2.954],[0.687,-2.954],[1.365,-0.081],[1.221,-0.200],[0.544,0.624],[0.560,1.300],[0.290,1.300],[0.290,0.995]] },
  { name:'roof', y:0.60, xz:[[-0.290,0.809],[-0.290,0.570],[-0.340,0.456],[-1.017,-0.368],[-1.236,-0.188],[-0.589,-2.930],[0.589,-2.930],[1.236,-0.188],[1.017,-0.368],[0.340,0.456],[0.290,0.570],[0.290,0.809]] },
];
```
Notes: (i) at 85 % and roof the polygon is concave on purpose - the wing array (tile ramp) is *below* that level inside the notch (-0.34,0.456)...(-1.017,-0.368).  (ii) Between levels the surfaces are planar (side wall 49 deg from vertical above the ledge, 40 deg below it; wing ramps as in A.3).  (iii) the "ledge" polygon is the widest outline (3.54 m).  (iv) The rear edge is intentionally z = -2.93...-3.05; the basket (E) is a separate object behind it.  (v) The beak points (x +-0.29, z 0.81...1.43) are the diamond of B.3 - the builder may replace them by the B.3 solid.
Overlay check: `blueprints/turret_plan_sections_overlay.png` (red/green/blue).

### A.3 Wing (cheek) facets, right wing (A); left = mirror x
```js
// quad = [front-outer, rear-outer, rear-inner, front-inner]; [x,y,z]
const WING_R = {
  lowerFace_undercut: [[-0.826,0.00,0.856],[-1.503,0.00,0.032],[-1.766,0.23,0.248],[-1.089,0.23,1.072]],   // hidden behind the net, 34.1 deg from horizontal
  row1_plane:         [[-1.089,0.23,1.072],[-1.766,0.23,0.248],[-1.403,0.43,-0.050],[-0.726,0.43,0.774]],  // 23.1 deg, true length 0.511
  row2_plane:         [[-0.726,0.43,0.774],[-1.403,0.43,-0.050],[-1.017,0.60,-0.368],[-0.340,0.60,0.456]], // 18.8 deg, true length 0.528
  // rear boundary of the wing = plane through B along the inward normal N_IN = (0.773, 0, -0.635); front boundary = plane through A along N_IN
  N_IN: [0.7727, 0, -0.6348], edge_dir_AB: [-0.6348, 0, -0.7727], L_AB: 1.066
};
```
Wing profile in the plane normal to the edge (n = inward distance from the ledge line): `(n,y) = (0.34,0) -> (0,0.23) -> (0.47,0.43) -> (0.97,0.60)`.  Ledge flange: 0.05 thick x 0.04 proud.

### A.4 Side profile (y vs z) (A)
| z | roof / top surface y at the centre line | what |
|---|---|---|
| +1.43 | 0.30 | beak tip (gun axis height) |
| +1.30 | 0.00-0.55 | flank plate front faces (x 0.29...0.56) |
| +1.10 | 0.59 | wing front corner / roof-wedge top (the side-view silhouette jumps from 0.42 to 0.59 between z 1.17 and 1.10) |
| +1.10 ... +0.85 | beak top plane | reaches 0.58 at z = 0.85 |
| +0.85 ... +0.60 | 0.59-0.60 | front roof / wing top edge |
| +0.55 ... +0.25 | 0.54-0.58 | front roof between beak and hatch plates |
| +0.22 ... 0.0 | 0.62-0.65 (0.69 at x -0.09...+0.17) | two hatch plates |
| 0.0 ... -2.93 | 0.60 (+-0.01) | roof plateau (4 big plates, 3 lifting lugs at z = -2.56) |
| -2.93 ... -3.50 | 0.60 / 0.25 | basket top rail / basket bottom |
| side silhouette ledge | 0.23 (flange 0.185-0.24) | |
Lower rear: below the basket the turret's lower rear edge sits at y = 0.07-0.09 and is nearly vertical (z = -3.00...-3.05); the ring skirt is covered by the net.

### A.5 Front face / angles (A)
* Beak front: wedge, tip radius ~0.08 at the barrel collar; upper plane 25 deg, lower plane 26 deg from horizontal; side faces vertical in the rear 0.6 m, chamfered 35 deg to the tip in the last 0.22 m.
* Flank plates: vertical front faces at z = 1.30, 0.27 wide, 0.55 high, flat top sloping up-rearward ~10 deg.
* Wing front edge (ledge line): 39.4 deg from the gun axis in plan (= face normal 50.6 deg off the bore axis); tile faces tilted 18.8-23.1 deg from horizontal (i.e. 67-71 deg from vertical); **there is no vertical armour face on the wing front** - frontal protection = beak + flanks + the composite wing body behind the tiles; seen head-on the wing is the net-covered lip with the undercut below.
* Diagonal front edge of the roof wedge between the flank plate corner (-0.56, 1.30) and A (-1.089, 1.072): faces forward-outward 24 deg off the lateral axis; carries the pods; height 0.20-0.55 (C).
* Side walls: slope ~49-51 deg from vertical, i.e. only 39-41 deg above horizontal (A: straight silhouette line in the front view, and the plan ledge outline parallel to the roof edge 0.43-0.46 m outside it); the roof edges converge rearward by 13.3 deg per side (A: Hough fit of the drawn lines, slope 0.23-0.24 m/m).

### A.6 Comparison with T-72B / T-90A (orientation only; B/C - sizes of the older turrets are my estimates)
| | T-72B / T-72B3 | T-90A ("Vladimir") | **T-90M** |
|---|---|---|---|
| turret | cast, rounded "bell/egg" plan, ~2.4-2.5 m wide, ~3.0-3.3 m long (C) | welded, faceted boxy front built from large Kontakt-5 boxes, ~2.8-3.0 m wide incl. ERA (C) | welded, **3.54 m wide arrowhead, 4.9 m long incl. basket, roof only 0.6 m above the ring** (A) |
| front | cast "helmet" with composite insert, Kontakt-1 bricks (or Relikt blocks on the B3 upgrade) | flat faceted front, columns of K-5 boxes | beak + two flank plates + two 4+4-tile wings with hanging net |
| roof gear | commander's cupola with 12.7 mm NSVT, gunner's sight box on the left | same layout, ESSA thermal housing | Sosna-U (left, behind the ring centre), PNK-6 + 8-block cupola, RWS UDP T05BV-1 on the right rear |
| rear | small cast bustle | small welded bustle | long tapered bustle + large perforated basket |
| other | no net, no side pods | no net | rope net, front + side sensor pods, two 7-8 tube smoke banks, no Shtora lamps |

---------------------------------------------------------------------------------------------------------------------------------

## B. GUN AND MANTLET

### B.1 Gun data
| item | value | conf. |
|---|---|---|
| gun | 125 mm smoothbore **2A46M-5**, tube length 6.00 m (48 cal.) | B |
| gun axis (horizontal gun) | y = 0.277, x = 0 (drawing axis offset 0.012 m is noise) | A |
| muzzle (tip) | z = +5.576 | A |
| breech face (horizontal gun) | z = -0.42 (= muzzle - 6.0) | C |
| **trunnion axis** | **z = +0.90, y = 0.277** (about 0.55 m behind the beak tip; the gun root passes the shield at z 1.1-1.43) | C |
| elevation range | -6 deg ... +14 deg (sources give -5/+15 or -6/+14; the T-90SM photo with the raised barrel shows ~13 deg) | B/C |
| barrel length trunnion -> muzzle | 4.68 m | A/C |
| coaxial MG | 7.62 mm PKT, round port **Ø0.06 at x = -0.25 (vehicle RIGHT of the gun), y = 0.20, at the right flank-plate / beak junction, z ~ 1.25**; short bezel tube protruding 0.03 (photos 066, T-90M_23) | A (position), B (calibre) |
| front rangefinder / sight windows | **none on the front** (Sosna-U is a roof sight); the only front items are a square access plate (0.13 x 0.11, Ø0.03 boss) on the beak's front face above the barrel at y ~ 0.46-0.57 (= the front end of the hinged lid box of B.3) and two round-lens pods (B.5) | A |

### B.2 Barrel profile (A; side view, 10-px column windows; diameters +-0.005 m).  Gun-frame z = `z_turret - 0.90`.
| segment | z (turret) from -> to | outer diameter | details |
|---|---|---|---|
| collar / boot flange (bolted ring on the beak) | 1.30 -> 1.50 | 0.29 flange (ring of ~20-24 bolts, C), 0.234 pipe | fabric boot (rubber-cloth funnel, ~0.4 m long, gathers/pleats) from the ring down to the hull roof, colour = hull paint |
| sleeve (thermal insulation) A | 1.43 -> 2.53 | 0.236 at 1.4-1.7, 0.224 at 1.9-2.3, 0.214 at 2.55 (smooth slight taper) | olive; stepped end collar at z = 1.70 (band 1.686-1.729) |
| clamp ring 1 | 2.51 -> 2.55 | 0.22 | |
| sleeve B | 2.55 -> 3.37 | 0.214 -> 0.205 -> 0.200 | |
| clamp ring 2 (sleeve end) | 3.32 -> 3.42 | 0.21 | |
| **bore evacuator** (cylindrical reservoir) | 3.42 -> 4.20 | **0.234-0.238**, ends rounded 4.16-4.23 | length 0.78 |
| exposed tube | 4.20 -> 4.84 | 0.186 -> 0.176 | |
| ring | 4.82 -> 4.86 | 0.18 | thin band |
| tube | 4.86 -> 5.36 | 0.172 -> 0.157 (taper) | |
| muzzle clamp ring | 5.38 -> 5.43 | 0.23 | thick ring (muzzle reference collar) |
| muzzle end | 5.43 -> 5.576 | 0.172, **bore 0.125** | flat end face; photos show a plain muzzle (no brake) |
Barrel is straight (no droop).  Colour: see G.

### B.3 Gun shield ("beak") and flank plates (A)
```js
// side profile of the central beak (y vs z) - extrude +-0.29 m and chamfer the tip
const BEAK_SIDE = [[1.43,0.30],[0.85,0.58],[0.57,0.60],[0.57,0.03],[0.88,0.03]];   // [z,y]  (tip, upper plane, roof, ring plane, lower plane)
// plan outline of the beak (x,z) at mid height:
const BEAK_PLAN = [[-0.29,0.57],[-0.29,1.18],[-0.17,1.40],[0.0,1.43],[0.17,1.40],[0.29,1.18],[0.29,0.57]];
// flank plates (each side): front face z = 1.30, x from 0.29..0.56, y 0..0.55, top sloped to roof; mirror for left
const FLANK_R = [[-0.29,0.00,1.30],[-0.56,0.00,1.30],[-0.56,0.55,1.30],[-0.29,0.55,1.30]];
// barrel ring (collar) centre on the beak tip: (0,0.277,1.43..1.50), flange outer R 0.145
```
* Top of the beak: a flat pentagonal ("arrow") plate with 2 round plugs (Ø0.03) and a hinged rectangular lid box (0.10 x 0.30 x 0.04) beside the barrel root (photos T-90M_03, T-90M_10, T-90M_20) (A).
* Below the beak: the **fabric boot** closes the gap to the hull roof (soft, wrinkled; photo 066).  It is not armour.
* There is **no large mantlet block** like on the T-72 - the model must not use a big rectangular mantlet.
* Width of the whole front assembly beak + flanks = 1.12 m.  Net hangs from the flank plates' lower lip too (E.4).

### B.4 Gun frame summary for the integrator
```js
const GUN = { trunnion:[0,0.277,0.90], elevMin:-6, elevMax:14, muzzleZ_turret:5.576, tube:6.0, breechZ_turret:-0.42 };
```

### B.5 Front sensor pods (A position, C function: laser-warning/optical sensors; black rubber caps with lanyards)
Two pods, one each side of the beak: box 0.20 w x 0.17 h x 0.16 d at `(x = +-0.76, y = 0.36, z = 1.12)`; round lens bezel Ø0.12 + a hinged black cap with a lanyard (photos 061, 066, T-90M_01, _22); axis forward, ~10 deg up (C).  (Also see C5 side pods.)

---------------------------------------------------------------------------------------------------------------------------------

## C. ROOF EQUIPMENT AND OPTICS (turret frame, centre [x,z], y = bottom -> top above ring plane; accuracy +-0.05 m unless noted)

Layout in words: **GUNNER (left)**: Sosna-U head at the front-left, gunner's hatch behind it.  **COMMANDER (right)**: cupola with PNK-6 at the front rim, behind/right of the beak.  **Centre rear**: oval hatch, meteo mast, whip antenna.  **Right rear**: RWS UDP T05BV-1.  Hatches/lifting lugs on the rear plates.  See `blueprints/turret_plan_metric_grid.png` to read the positions.

| # | item | position [x, z] | y range | size / shape / orientation | conf. |
|---|---|---|---|---|---|
| C1 | **Sosna-U gunner's sight head** | **[+0.68, -0.355]** (box x 0.52...0.84, z -0.17...-0.54) | 0.60 -> **0.92** | armoured box 0.32 (x) x 0.37 (z) x 0.32, with a round-fronted fairing (plan radius ~0.15) at its front; **two cylindrical lens tubes Ø0.11 x 0.27 side by side on top, pointing forward, ~12 deg up, protruding 0.13 m beyond the front face; a third small tube Ø0.07 below-left**; black caps; the drawing's front view shows two rounded-rectangle windows/hoods 0.08 x 0.14 at y 0.64-0.85, the photos (065, 066) show two round-ended barrels - draw barrels inside rounded-rect armoured hoods; a small square cap plate 0.10 on the top; hinged roof cover | A (box), C (tubes) |
| C2 | gunner's hatch | [+0.50, -0.88] | 0.60 -> 0.70 | kidney-shaped raised coaming 0.72 x 0.55, hinged round lid Ø0.55 with a central raised disc Ø0.30, clamp/spring assembly at the front edge (z = -0.45) | A/C |
| C3 | **commander's cupola + hatch** | **[-0.72, -0.70]** (hull spec reads -0.65) | 0.60 -> **0.78** | low round cupola ring Ø0.72 (0.17 high) with **8 vision blocks** (blue-violet coated windows, each ~0.08 x 0.05) on the forward 270 deg, octagonal domed hatch lid 0.65 across flats with four screws on a 0.27 square, hinge at the rear, spring latches | A (position), C (blocks) |
| C4 | **PNK-6 panoramic sight head** | [-0.70, -0.24] | 0.78 -> 0.91 | horizontal cylinder housing Ø0.12 x 0.43 along X (x -0.48...-0.91) on the cupola front rim, with torsion-spring/latch bars; twin lens barrels tilted ~20 deg up and forward at its right end (photo 2610); black caps | C |
| C5 | side twin-lens pods (x2) | [+-1.38, -0.52] | 0.40 -> 0.56 | box 0.26 x 0.16 x 0.25 on the roof edge behind the wing, two round lenses Ø0.09, facing outward-forward 50 deg off +Z (front view shows the tips at x = +-1.52, y = 0.51) | A (position) |
| C6 | **smoke-grenade launcher banks 902B Tucha (x2)** | base [+-1.14, -0.80] | 0.45 -> 0.82 | **7-8 81 mm tubes per bank (3+3+2)**, tube Ø0.095 with black Ø0.11 caps, length ~0.45, bundled on a bracket at the roof edge; axes pointing forward-outward (azimuth ~35 deg off +Z toward the outside) and 25-30 deg up, caps at roughly x = +-1.2...+-1.4, z = -0.45...-0.6 (published total for the T-90M: 12; photos 061/2610 show 7 caps per bank + 1 possibly hidden -> use 8, i.e. 16 total) | A (position), C (count) |
| C7 | oval hatch (central) | [0.0, -1.23] | 0.60 -> 0.63 | oval ring 0.43 x 0.50, hinged lid with two strap handles | A |
| C8 | meteorological / wind-sensor mast | [+0.35, -1.43] | 0.60 -> **1.62** | round base plate Ø0.34 + square cap 0.07; mast Ø0.05-0.06 with two cross-arms and a sensor head (photos 2610, 065); top 1.4-1.62 | A (base), C (shape) |
| C9 | whip antenna (R-168 type) | [+0.59, -1.96] | 0.60 -> **>= 3.7** | spring base housing Ø0.12 x 0.25 + whip Ø0.02 (the sheet clips it at 3.76; photos show it about 3-4 m above the roof) | A (base) |
| C10 | second antenna (thick grey pole) | [-0.65, -2.75] | 0.60 -> ~3 | photo-only (064, 065, 2610): thick grey pole Ø0.04-0.05, seen right of the RWS in the rear view (064), i.e. on the vehicle's RIGHT at the roof/basket joint; not drawn on the sheet | C |
| C11 | **RWS UDP T05BV-1 with 12.7 mm Kord** | **base [-0.45, -1.82]** | 0.60 -> **1.43** (sensor wedge), **gun axis ~1.26** | gear-ring base Ø0.60 (0.12 high) -> cylindrical pedestal Ø0.50 (y 0.72-0.88) -> tower (cylinder Ø0.46 + box) to y 1.15 -> gun cradle; **ammo box 0.24 x 0.30 x 0.35 beside the gun (inboard side, C)**; armoured **sensor wedge** (day/thermal camera, 0.35 x 0.30 x 0.25) on top/right; **Kord (gun axis y ~ 1.26) with ~0.75 m barrel + large flash hider beyond the cradle; fixed footprint = base ring Ø0.60 at (-0.45,-1.82); the sheet shows the weapon slewed to the rear so its envelope reaches z = -2.43** (photos 2398, T-90M_11, 065) | A (footprint/height), C (details) |
| C12 | left-front sensor post | [+0.93, -0.92] | 0.60 -> 0.86 | small post Ø0.06 with flange cap (seen at x = +0.94 in the front view) | A/C |
| C13 | front-centre hatch plates (autoloader/loading access?) | [0.0, -0.25] | 0.62 -> 0.65 | two flat plates 0.28 x 0.52 side by side (x +-0.29, z 0.01...-0.51) with corner bolts | A (geometry), C (function) |
| C14 | rear roof plates + lifting lugs | z = -1.6 ... -2.9 | 0.60 | 4 large flat plates; **3 oval lifting lugs (D-handles) at [+0.53, -2.56], [-0.17, -2.56], [-0.53, -2.56]**, each 0.10 x 0.17; yellow lifting loops (photo T-90M_15) | A |
| C15 | right-rear stowage box | [-0.92, -2.43] | 0.60 -> 0.80 | box 0.42 x 0.86, sloped front, hinged lid, tilted ~10 deg; sits partly outside the roof edge (photo 2610 far left) | A/C |
| C16 | commander's/gunner's periscopes | in C2/C3 | | gunner: periscope in the hatch lid; commander: the 8 vision blocks | C |
| C16b | GPS / navigation antenna | not identifiable in the photos (probably inside the mast head or a small puck behind the RWS) | | omit or a 0.08 puck at [+0.15, -2.2] | C |
| C17 | laser-warning / dazzler / searchlight | **none** (no Shtora lamps, no IR searchlight on the T-90M); the pods of B.5/C5 are the only front/side sensors | | | A |
| C18 | grab rails | none on the roof; the basket carries 5 tubular rails (E.1); hull has handrails | | | A |

Orientation: all roof items face forward (+Z) except the RWS (slewable; draw it pointing forward, or rear-right at +-180 deg for variety) and hatches (hinge at the rear).

---------------------------------------------------------------------------------------------------------------------------------

## D. TURRET ERA (Relikt) AND THE NET

### D.1 Where there is ERA (A for layout, C for the internal interpretation)
| zone | surface | count | tile / cassette size (visible cover plate) | notes |
|---|---|---|---|---|
| **right wing row 1** | ramp 23.1 deg, outer | **4** | 0.243 (along the ledge) x 0.456 (down-slope) x 0.045 thick; pitch 0.2665 | plate with a **raised lip frame**, 4 counter-bored bolts (Ø0.03) near the corners, 2 spring-loaded stand-off posts at the lower edge; grit-textured top (anti-IR/anti-slip) |
| **right wing row 2** | ramp 18.8 deg, inner | **4** | 0.243 x 0.481 x 0.045; pitch 0.2665; the nearest-to-gun tile is clipped diagonally by the roof-wedge edge | same; rows are separated by a 0.03 m frame bar |
| left wing | mirror | 4 + 4 | same | |
| side wall panels (x2 sides) | the 5 flat cover panels (z 0.25...-2.05) | **5 per side** | 0.45 x 0.40 (down the slope) x ~0.04, sloped 49 deg from vertical | plain flat painted panels with a small bolt row at the top edge; **interpretation (C): Relikt cassettes under covers** - draw them smooth, not tiled |
| roof plateau, beak, flank plates, rear plates | - | **0** | - | **no ERA** (plain steel plates); the roof wedge in front of the hatches is the inner part of the wing ramps |
| mantlet beak, lower skirt, basket | - | 0 | | net only |
**Totals: 16 tiles on the cheeks + 10 side panels = 26 ERA units on the turret.**

```js
// right-wing tile centres [x,y,z], width (along ledge), length (down slope), thickness; surfaces tilt 23.1 deg (row1) / 18.8 deg (row2); LEFT = mirror x
const ERA_TILES_R = [
  {row:1,i:0,c:[-0.992,0.350,0.820],w:0.243,l:0.456,t:0.045},{row:1,i:1,c:[-1.161,0.350,0.614],w:0.243,l:0.456,t:0.045},
  {row:1,i:2,c:[-1.331,0.350,0.408],w:0.243,l:0.456,t:0.045},{row:1,i:3,c:[-1.500,0.350,0.202],w:0.243,l:0.456,t:0.045},
  {row:2,i:0,c:[-0.612,0.538,0.507],w:0.243,l:0.481,t:0.045},{row:2,i:1,c:[-0.781,0.538,0.301],w:0.243,l:0.481,t:0.045},
  {row:2,i:2,c:[-0.950,0.538,0.095],w:0.243,l:0.481,t:0.045},{row:2,i:3,c:[-1.119,0.538,-0.111],w:0.243,l:0.481,t:0.045}
]; // tile long axis = direction of the inward normal N_IN=(0.773,.,-0.635) tilted up; tile width axis = edge_dir_AB=(-0.635,.,-0.773)
// side panels (right side; mirror x for left): centre z, centre x on the sloped wall at y = 0.43 (x = -(1.28 + 0.236 z + d(y)), d(0.43) = 0.198); each w 0.45 (along z), y 0.28..0.58 (down-slope length 0.47), surface sloped 49 deg from vertical (normal tilted 41 deg above horizontal, pointing outward)
const ERA_SIDE_R = [ {zc:0.02,xc:-1.482}, {zc:-0.44,xc:-1.374}, {zc:-0.90,xc:-1.265}, {zc:-1.36,xc:-1.157}, {zc:-1.82,xc:-1.048} ];
```
Neighbours: **no ERA "eyebrows" over the sights or around the mantlet** (unlike T-72B3/T-90A); the left wing's rear tile (row 2, i=3, centre x=+1.12, z=-0.11) ends ~0.2 m outboard of the Sosna-U housing (x +0.52...+0.84) and the commander's cupola is clear of the right wing (cupola at x=-0.72, z=-0.70).
Frame detail: each wing has a continuous ledge flange (angle bar) at y = 0.23, bolted every ~0.2 m, with net hooks; a clipped "end tile" frame at the rear end of each row; wing rear boundary is a vertical plate along N_IN.

### D.2 Rope net (the "anti-ATGM / anti-drone net") (A/C)
Hangs from the ledge flange (wings: from the front lip; sides: from the side ledge) down to the ring plane (height ~0.30), around the wings, both sides, the rear basket (E) and the flank plates' lower lips; square lattice, **pitch 0.085-0.09 m**, nodes = **hexagonal beads 0.028 across flats x 0.02 thick**, braided rope Ø0.006, olive (macro photo 063: bead pitch ~8-9 cm); stands off 0.03-0.05 m from the hull; draped (slightly curved) corners; at the wing front the net ends in a loose lower edge. Not solid: model as thin lines + beads or an alpha-tested texture; it hides the undercut.

---------------------------------------------------------------------------------------------------------------------------------

## E. REAR / SIDES STOWAGE AND PROTECTION

### E.1 Rear basket (A; photos 174, 2401, T-90M_14, _18)
* Plan: z = -2.93 ... -3.50 (0.57 deep); **width 1.6 at the top (x +-0.80), flaring to 2.0 (x +-1.0) at the bottom**; height y 0.25 ... 0.60 (0.35).
* Walls: perforated sheet (Ø0.012 holes, hex pattern, 3 mm) on the sides and rear, tubular steel frame Ø0.03; **5 horizontal tubular rails** on the rear and side faces at y = 0.60, 0.52, 0.43, 0.35, 0.25 (plus a top rail); top: perforated tray (rounded rectangle x +-0.80, z -2.88...-3.32) with a mesh strip at the rear/side edges.
* Contents (variable): a large **tarpaulin / camouflage-net roll** (beige or green, 0.9 x 0.5 x 0.35) lashed on top, spare track links / tool packs (C).
* The basket is attached with pinned brackets and short chains (photo T-90M_14).
* Rope net hangs below the basket (y 0.25 -> 0.0), z -3.0...-3.5, around the three outer sides.

### E.2 Side stowage (C)
No side boxes; only the 5 cover panels per side (D.1).  Tow-cable brackets / spare parts are on the HULL (hull researcher).  No grab handles on the turret sides.

### E.3 Rear overhang
The basket rear rail (z = -3.50) lies over the hull rear plate (`z_hull = -3.33` vs rear plate -3.35 in the hull drawing): the turret reaches exactly to the end of the engine deck; the rear external fuel drums (hull) sit behind/below it (photos 2401, T-90M_12).  At 90 deg yaw the basket end reaches 3.50 m from the ring axis, i.e. ~1.75 m beyond the track outer face (+-1.756) on that side; the beak tip reaches 1.43 m.

### E.4 Net, again: see D.2.

---------------------------------------------------------------------------------------------------------------------------------

## F. ARMOUR STRUCTURE (estimates for the simulator - C everywhere; public data are contradictory and partly propaganda)

Normal thickness of the *armour body* (without ERA and without net), outside -> inside, with the plausible layering:
| zone | construction | est. normal thickness | note |
|---|---|---|---|
| **wing / cheek body** (behind the tile ramps; area A-B-roof edge) | welded steel box: 30-45 mm face plate + **composite filling** (ceramic/steel/rubber "NERA"-type pack, ~350-450 mm) + 60-80 mm back plate | **440-580 mm** along the face normal; horizontal line of sight at 0 deg azimuth through the wing = thickness / cos(50.6 deg) -> **700-900 mm LOS** | the 0.97 m array depth is mostly composite + air gaps for the cassettes |
| Relikt tile (per tile) | cover plate 15-20 mm + two ERA plates (~10 mm each) + explosive layer | 45 mm total at 19-23 deg from horizontal | works mainly against top-attack/plunging and against the wing's flat ramp; **claimed** effect: strong reduction of HEAT and a smaller reduction of long-rod KE (manufacturer / press claims, unverified and mutually contradictory) |
| **gun-shield beak** | cast/welded steel 100-180 mm outer shell with a composite/steel inner pack | **250-400 mm** along the horizontal line (gun axis height), sloped 25 deg upper/lower faces | the barrel passage is a weak point (fabric boot = no armour) |
| flank plates | 40-60 mm steel over composite | 120-200 mm | |
| roof plateau | 40-45 mm steel (front 60-80 mm over the loading hatches, 30 mm at the rear) | 40-80 mm | |
| side wall (cover panels + ERA cassette + wall) | 5-8 mm cover, Relikt cassette ~45 mm, 70-85 mm steel wall (sloped 49 deg from vertical) | 120-140 mm normal, **~185-215 mm LOS for a horizontal shot** (t / cos 49 deg) | |
| rear wall / bustle | 40-60 mm steel with blow-out panels for the bustle ammunition (C) | 40-60 mm | |
| basket | 3-5 mm perforated sheet, rope net | **no armour value** (non-structural) | |
| barrel / sleeve | tube steel wall ~0.044 (0.235 sleeve diam.) | 44 mm tube | |

Mapping hint: front plates (beak, flanks, wing lower face) -> `type:'composite'` with `t` 450-550 mm for wings, 300 mm for the beak; sides `rolled` 80 mm; roof `rolled` 40-45 mm; ERA tiles `era` (45 mm); net/basket `thin` or non-ray-castable.

---------------------------------------------------------------------------------------------------------------------------------

## G. SURFACE / PAINT

All colours as seen in daylight photos (sRGB medians over patches, overcast light unless noted); use them as the *apparent* colour; the right-hand column is the suggested albedo (already darkened ~20 % to leave room for lighting).
| surface | apparent sRGB | recommended base albedo (sRGB) | finish |
|---|---|---|---|
| turret vertical walls, side panels, shield | (125,133,117) #7d8575 sunlit-overcast; (107,117,100) #6b7564 in shade | **#626b52** (4BO protective green, matte, slightly blue-grey) | matte, roughness 0.85-0.9, slight light-dust wear on edges, rubbed paint along the bolt lines |
| horizontal roof plates | (115,124,100) #737c64 | #626b52 | same, slightly lighter and dustier on top |
| **ERA tile cover plates** | (132,141,130) #848d82 overcast / (164,167,162) #a4a7a2 sun | **#6f786b** (greyer, lighter than the body) | **grit / sand-textured** (anti-slip, anti-IR) -> roughness 0.95, strong micro-noise, no specular |
| hull side boxes/ drums for comparison | (106,110,88) #6a6e58; (94,104,82) | | |
| barrel / sleeves | (65,63,55) #413f37 in shade; slightly lighter in sun | #4f5742 | semi-gloss 0.45-0.55 roughness, clamp bands slightly darker |
| rope net + beads | olive-grey | rope #6b705f, beads #5b6350 | matte |
| optics glass (commander's blocks, windows) | blue-violet coating (58,74,103) #3a4a67 | #3a4a67, very dark reflections | glossy |
| lens caps / smoke tube caps / rubber | (31,35,38) | #1f2326 | matte rubber |
| mantlet boot | (77,76,64) #4d4c40 | #4d4c40 | cloth, wrinkled, roughness 0.9 |
| RWS body | same 4BO as the turret | #626b52 | matte; darker (#3d4134) base cylinder |
Markings: the Army-2020/2022 show vehicles carry a small white tactical number (e.g. "01" on the mast base plate) and event decals only; in service white/red-edged tactical numbers and white "Z"/"V" signs on the turret sides are field-dependent (C).  Typical wear: dust and paint scuffs on ledge edges, hatches, and tile bolts; slightly darker sills.

---------------------------------------------------------------------------------------------------------------------------------

## H. RECOGNITION CUES AND COMMON MISTAKES

### H.1 The 12 features that make it a T-90M turret
1. **Flat-iron / arrowhead plan**: 3.5 m wide at the front corners, narrowing to the rear; long (4.9 m) and very low (roof 0.6 m above the hull roof). Not an egg or a box.
2. **Two big wings with two rows of 4 grit-textured tile plates each, ramped ~20 deg**, with a bolted ledge flange.
3. **Hanging rope net with hex beads** along the wings, sides and rear - the "chain-mail skirt" look.
4. **Pointed beak-shaped gun shield** between two angled flank plates; fabric boot; no big rectangular mantlet.
5. **Round-lens sensor pods** at the front corners (and twin-lens pods behind the wings).
6. **Two banks of 7-8 black-capped smoke tubes** pointing forward-outward from the shoulders behind the wings.
7. **Sosna-U** at the left-front roof: tall box with twin lens barrels, behind the ring centre (not on the front).
8. **Commander's low cupola with blue vision blocks** on the right + PNK-6 head at its front rim.
9. **RWS UDP T05BV-1** with 12.7 mm Kord at the right rear, high tower with sensor wedge (top 1.43 m above the ring plane).
10. **Large perforated 5-rail basket** at the rear with a tarp roll, and tall whip antenna + mast with cross-bar.
11. **Barrel with 2-3 clamp bands on the sleeves and a fat bore evacuator at ~2/3 length**, muzzle ring; gun axis only 0.28 m above the hull roof.
12. **Smooth flat cover panels (5 per side) over a ledge**, all hard-edged, no rounded cast surfaces anywhere.

### H.2 Comparison cues
* vs **T-72B3**: cast rounded turret, cupola with a 12.7 mm NSVT, no wings, no net, no RWS, small bustle.
* vs **T-90A**: welded but short, faceted turret with big square Kontakt-5 boxes forming the front, no net, no RWS.
* vs **T-80BVM**: cast turret with ERA blocks on a rounded front arc; gas-turbine hull with rubber-tyred road wheels.
* vs **Leopard 2A6**: flat wedge-faced composite modules and a rear bustle box; no ERA tiles, no net.
* vs **M1 Abrams**: wide angular turret with a large rectangular bustle; no tiles, no net.

### H.3 Mistakes a builder is likely to make
* Making the turret a **narrow tall box** (current model!) or a centred **round dome**; the roof must be 0.60 m, the length 4.9 m, with 3/4 of the area behind the ring.
* Wrong **width/length ratio** (real 0.72); wings must be at the FRONT and reach beyond the hull roof edge (hull roof half-width ~1.5; wings 1.77).
* Putting the **Sosna-U on the front slope** (it is on the LEFT, 0.17-0.54 m BEHIND the ring centre) or the commander on the left.
* **Missing RWS** / basket / net; drawing the net as a solid or omitting the hex beads.
* **ERA bricks on the roof / on the wing's front face**; tiles are only the two ramps on the wings (+ the flat cover panels on the sides).
* Making a **uniform tube** barrel; real: sleeve with taper + 2 bands + evacuator bulge + thin muzzle section.
* Gun axis 0.16 m too high (0.44 vs 0.277).
* Wing lower face as a vertical armour wall - it is an undercut hidden by the net.
* Flipping left/right: **RWS and commander on the right, gunner on the left**; coax port on the right of the gun.

---------------------------------------------------------------------------------------------------------------------------------

## I. DOUBLE-CHECK LIST FOR THE INTEGRATOR
1. Ring centre z (hull) +0.167 and ring plane y 1.425 are now agreed with `SPEC_HULL.md` (the brief's provisional 0.30 / 1.40 were wrong); if either is ever changed, **all my z / y values shift with it** (rule in 0.1).
2. Hull-roof half-width at the turret: flat hull top +-1.49, fender strips to +-1.66, skirts +-1.80 (SPEC_HULL); the wing tips (+-1.77) therefore overhang the hull roof and fenders and end level with the skirts - model the wings ABOVE the fenders (wing underside at y = 0 relative to the ring plane = 1.425 above ground, fender top 1.32-1.34) so there is a 0.08-0.1 m clearance gap under the net.
3. Beak tip at `z_hull = +1.60` is 1.75 m behind the nose tip (+3.35); the fabric boot ends on the hull roof in front of the ring (ring front edge z_hull +1.07).
4. Trunnion position (z 0.90) and elevation limits (-6/+14) are C/B - confirm if a cutaway of the cradle exists.
5. Tube count of the smoke banks (7-8 per bank vs published 12 total).
6. Count of side cover panels (5 per side) and whether they are ERA cassettes (C).
7. Rear antenna positions and heights (photo-only).

## J. SOURCE LIST
* Drawing: getoutlines.com/blueprints/18247 (the-blueprints.com origin), licence "Creative Commons" (private reference only).
* Photos (all in `img/`, index with licences): Wikimedia Commons categories T-90M (Army-2020 CC0 series by Nickel nitride, Army-2022 CC BY-SA by Mike1979 Russia, MoD CC BY 4.0), T-90MS/T-90SM (Army-2016 CC BY-SA by VitalyKuzmin, RAE-2013 CC BY-SA 3.0).
* Public data used only for B items: Wikipedia (2A46 125 mm gun: 6,000 mm barrel, L/48), UVZ/army-recognition (vehicle dimensions 9.53-9.63 x 3.78 x 2.23 m), warthunder wiki (qualitative).
* Reproduction: `_work/model/final.py` + `emit.py` generate the section arrays, wing facets and tile centres of this file from ~15 measured parameters; `_work/tools/*.py` make the metric crops of `blueprints/`; `_work/meta/info_*.json` keep the Commons licence/author metadata of the photo candidates.

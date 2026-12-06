# Turret blueprints - calibration notes

Private measuring reference only (never embed or ship).  Companion of `reference/hull/blueprints/README.md` (same sheet, same scale; this file adds the TURRET frame).

## 1. What is here

| file | what | size (px) |
|---|---|---|
| `t90_4view_sheet_getoutlines_2930x2010.png` | the complete original sheet (side + top + front + rear of a **T-90M "Proryv-3"**), untouched copy of the file that the hull researcher also saved (`reference/hull/blueprints/t90m_sheet_full.png`) | 2930 x 2010 |
| `turret_plan_metric_grid.png` | TOP view resampled to the **turret frame**, **nose UP, vehicle LEFT = picture LEFT**, 0.25 m grid (red = x lines, blue = z lines, labels in metres, bold every 0.5 m) | 1145 x 1600 (1 m = 293.7 px) |
| `turret_plan_sections_overlay.png` | same + the three section outlines of `SPEC_TURRET.md` section A (red = ring plane y=0, green = ledge y=0.23, blue = roof y=0.60) - use it to check the shell polygons | 1145 x 1600 |
| `turret_side_metric_grid.png` | LEFT side view (nose on the LEFT, as on the sheet), turret frame, y measured from the ring plane, z from the ring centre; 0.25 m grid | 1542 x 377 (1 m = 157.4 px) |
| `turret_front_metric_grid.png` | FRONT view, x = vehicle-left positive = picture RIGHT (as on the sheet), y from the ring plane; 0.25 m grid | 1007 x 566 (1 m = 251.8 px) |
| `turret_rear_metric_grid.png` | REAR view **mirrored horizontally w.r.t. the sheet** so that +x (vehicle left) is on the picture RIGHT like in the front crop (on the sheet the rear view has vehicle-left on the left) | 1007 x 566 |

**Source / licence.**  `https://getoutlines.com/blueprints/18247/t-90-blueprints` ("T-90 blueprints free", raster PNG 2930 x 2010, page says "License: Creative Commons", file `https://getoutlines.com/blueprints/tank/t-90.png`, watermark www.the-blueprints.com).  Licence uncertain -> private reference only.  Although labelled "T-90" the drawing is a **T-90M** (welded wedge turret, angled 4+4 Relikt cheek arrays, RWS, Sosna-U/PNK-6 style sights, rear basket) - I compared the drawing against ~25 photos that I looked at in detail (Army-2020/2022 vehicles, T-90MS 2016): cheek tile layout (4+4), shield beak, pods, hatches, RWS and basket all agree qualitatively.

**Other drawings looked for and NOT usable:** the-blueprints.com "T-90M" vector (4 views 1:25, paid; free preview max 500 px), "OT-90M" (different vehicle), Commons `T-90 tank.svg` (clip-art), Commons/Wikipedia `T-90 Burlak.png` (500 px side silhouette), Wikipedia en/ru/zh pages (photos only), Chinese/Russian sites and modelling forums (no T-90M/T-90MS/T-72B3 scale plans found).  No turret-only drawing and no T-90A/T-90MS plan was found.

## 2. Scale and datum (all taken over from / consistent with the hull researcher)

* **ppm = 209.8 px per metre** on all four views (muzzle-to-rear-screen length 2020 px = 9.63 m; overall width 792 px = 3.78 m).  Absolute uncertainty +-1 % (published overall lengths differ: 9.53 m vs 9.63 m), relative proportions better.   (The hull researcher cross-checked the proportions against a long-lens photo; I did NOT do an independent photographic scale check - the pure-front photo was too perspective-distorted to give a usable width ratio.)
* Sheet-pixel to hull frame (hull researcher): side/top `z_hull = (1245 - X)/209.8` (z = 0 is the midpoint between nose tip X=542 and hull rear plate X=1948);  ground line side view **Y = 1112**;  top-view vehicle centre line **Y = 1576.5**, `x = (Y - 1576.5)/209.8` (vehicle LEFT = larger Y = DOWN in the sheet);  front view centre line X = 2510.5, ground Y = 1108.5;  rear view centre X = 2507.5, ground Y = 1973.5.
* **Turret frame used in this folder:**  `z_t = (1210 - X)/209.8` (side/top), `x_t = (Y - 1576.5)/209.8` (top), `y_t = (811 - Y)/209.8` (side; 811 = ring plane, 1.435 m above the ground line, front view: 1108.5 - 1.42*209.8 = 810.6).
  **The ring-centre column X = 1210 is MY estimate (confidence C)**: it is `z_hull = +0.167 m`, i.e. 0.167 m ahead of the hull mid-length.  Reasons: it lies over the gap between road wheels 3 and 4 (wheel centres z_hull = +0.539 / -0.248, gap middle +0.146), and it puts the 6.0 m gun tube's breech face 0.42 m behind the ring centre (plausible for a T-72-family gun whose breech sits above the carousel).  It could not be read directly because the ring is hidden under the turret in every view.  If the hull spec fixes the ring centre elsewhere (provisional RZ = +0.30 -> sheet X = 1182.1) use `z_t' = z_t + (0.167 - RZ)` for every z in SPEC_TURRET.md (RZ = 0.30 -> subtract 0.133).
* Ring plane height: 1.42-1.435 m above ground (side view: the bolt row of the hull-roof/skirt edge under the turret at Y = 808-812).  The provisional 1.40 m is ~2-3 cm too low.
* Landmarks on the sheet (side view): muzzle tip X = 39 -> z_t = +5.58;  gun axis Y = 753 -> y_t = +0.277 m;  roof plateau Y = 686 -> +0.60 m;  ledge flange Y = 765 -> +0.22 m;  RWS top Y = 518 -> +1.40 m;  Sosna-U housing top Y = 628 -> +0.87 m;  turret rear (basket rail) X = 1946 -> z_t = -3.50.
* Mirroring: the sheet's side and top views have the **nose / gun on the LEFT** (same as the hull researcher's crops); the plan crop here is rotated (nose up).  No view is mirrored w.r.t. our +X-left convention except the rear crop, which I mirrored on purpose (see table).

## 3. How the measurements were taken
* Crops made with a small Pillow/numpy script (nearest-neighbour resampling of the sheet into metric grids), then features read by eye at 1.6-3.4x zoom and edges verified numerically on the 1-bit raster (row/column run analysis for barrel diameters, silhouette tops, wing corners).
* Reading accuracy on the sheet: +-2-3 px (= +-0.01-0.015 m) for crisp outlines (barrel, wing corners, hatch rings), +-5-8 px (= +-0.03 m) for hand-traced polygons, +-0.05-0.1 m for the overall shell-wall lean (the sheet is an illustration, and the lean of the side walls is inferred from the rear-view silhouette of the wings).
* Perspective error: none (orthographic drawing).  The drawing's own error (artist) is ~1.5 % (hull README).  Photos were used only for qualitative checks and for items the drawing does not show (net, tile texture, smoke tubes, paint).

## 4. Reproduction
`../_work/tools/metric_plan.py | metric_side.py | metric_front.py` resample the sheet into the metric crops above (usage in the first comment line of each script; python + Pillow + numpy, run on a copy of the sheet, constants S = 209.8, X0 = 1210 (turret ring centre column), centre line 1576.5).  `../_work/model/final.py` holds the shell model (wing edge A-B, ledge height, side-wall slope, roof-edge line) that generates the section polygons of `SPEC_TURRET.md` section A (`emit.py` prints them as JS); `front_overlay.py` draws its front silhouette over the front crop for checking.
Measured checks that validated the model: front-view silhouette (max |x| per height, 0.02 m steps) = ledge tip +-1.78 at y 0.20-0.22, straight 51 deg line to +-1.31 at y 0.60, undercut to +-1.575 at y 0; plan-view Hough fit of the drawn side lines: roof edge x = 0.88 + 0.23 (z + 1.5), ledge outline x = 1.33 + 0.24 (z + 1.5).

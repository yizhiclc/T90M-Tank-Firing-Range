# Hull blueprints - calibration notes

## 1. What is here

| file | what | size (px) |
|---|---|---|
| `t90m_sheet_full.png` | the complete original sheet (side + top + front + rear of a **T-90M "Proryv-3"**), untouched | 2930 x 2010 |
| `t90m_side_left.png` | side view, **LEFT side of the vehicle, nose to the image-left** (= `overlay.py --bp-view left`) | 2055 x 1110 |
| `t90m_top_noseup.png` | top view **rotated 90 deg clockwise so that the NOSE POINTS UP**, vehicle left = picture left (= `overlay.py --bp-view top`) | 820 x 2040 |
| `t90m_front.png` | front view (vehicle left = picture right, = `--bp-view front`) | 820 x 1100 |
| `t90m_rear.png` | rear view (vehicle left = picture left, = `--bp-view rear`) | 820 x 865 |
| `t90m_spec_check_side.png` / `_top.png` / `_front.png` | **verification overlays**: the polylines/circles/boxes written in SPEC_HULL.md (wheel circles, skirt dividers + V edges, slat polygon, hull centre-line, front-fender plan, glacis, headlights, nose brackets, bumper plate...) drawn on the drawing. If you re-implement a number and it does not look like this overlay, the implementation is wrong | |
| `*_grid.png` | the same crops with a **0.5 m hull-frame grid** drawn on (red = vertical lines of the horizontal axis, blue = horizontal lines; labels in metres in OUR hull frame; green cross = origin) - use them to read coordinates by eye and to verify the calibration | |

**Source / licence.** `https://getoutlines.com/blueprints/18247/t-90-blueprints` ("T-90 blueprints free", raster, 2930 x 2010 PNG, page says "License: Creative Commons", file
`https://getoutlines.com/blueprints/tank/t-90.png`). The watermark at the bottom of the sheet reads *www.the-blueprints.com*, i.e. the drawing originates from the-blueprints.com
(their vector drawing of the T-90M). The licence is therefore uncertain: **use as a private measuring reference only, never embed/ship** (this is anyway the project rule).
Although the file is called "t90", the drawing shows a T-90M (new welded turret with angled Relikt cheek arrays, remote weapon station, Sosna-U/PNK-6 type sights, rear cage, 125 mm gun with thermal sleeve),
and it is the only free multi-view orthographic drawing found. What was searched: Commons file search (several queries), the image lists of the en/ru/de/fr/uk Wikipedia T-90 articles (no drawings), and web searches in English, Russian and Chinese
(the-blueprints.com lists T-90/T-90A/T-90S/T-90M drawings but their free previews are capped at 500 px and the full vector files are paid; Commons only has a 500 px side silhouette "T-90 Burlak.png" and clip-art). No other T-90M/T-90MS/T-72B3 orthographic drawing was found; the Chinese/Russian sites were only reached through web-search results, not browsed.

## 2. Scale (pixels per metre) - how it was derived

All four views are on one sheet and share one scale (checked, see below). **ppm = 209.8 px/m (+-0.7 %)**.

| derivation | pixels | published value | ppm |
|---|---|---|---|
| muzzle tip (x = 30) to the rear-most stern fitting (top of the stern barrels, x = 2050), side view | 2020 | 9.63 m overall length, gun forward (T-90/T-90A/T-90S family; Wikipedia / UVZ) | **209.8** |
| overall width in front view (x 2114..2906) and rear view (2113..2904) | 792 / 791 | 3.78 m overall width (same sources) | **209.5** |
| (cross-check) same length with 9.53 m | 2020 | 9.53 m (older T-72B/T-90 figure) | 212.0 |
| (cross-check, unverified) 5 road-wheel pitches 5 x 163.6 px | 818 | a pitch of ~0.78 m is my recollection of the T-72 family, not verified | 210 |

The ratio length/width of the drawing (2.55) equals 9.63/3.78 (2.55); 9.53/3.78 would be 2.52. Internal consistency: top-view half-width of the rear fittings (1.895 m) = front-view
(1.904 m) = rear-view (1.899 m) -> the three views have the same scale. The side view and the top view share the horizontal axis (same x pixel = same z), verified on the skirt dividers and wheel centres.
**Absolute uncertainty** +-1 % on the scale (published overall figures differ between 9.53 and 9.63 m), i.e. +-0.07 m at the muzzle, +-0.03 m at the hull ends, +-0.01 m near the hull centre. **Relative proportions are better than that.**
The photo `img/t90ms_right_rae2013-05.jpg` (long lens, almost orthographic) gives wheel-pitch / hull-length = 0.110 versus 0.1085 in the drawing -> the drawing's proportions are right (to ~1.5 %).

### Known drawing-vs-published differences (the drawing is a hobby/illustration source)
* road wheel outer diameter in the drawing 0.711 m (r = 74.5 px) vs published 0.75 m. The photos (wheel/pitch = 0.91-0.94) agree with the drawing, so **use 0.72 m**.
* track overall width over the end connectors 0.64-0.67 m in the drawing (published plate width 0.58 m); track gauge 2.87 m (published ~2.79 m for T-72B); overall width over the track faces 3.51 m.
* link / guide-horn rhythm in the drawing is 37.2 px = 0.177 m (published track pitch 0.137 m): the drawn track links are *not* to scale, use 0.137 m.
* the glacis is drawn as two plain rows of 6 plates; real vehicles carry a 4-column stepped louvre field on the UPPER glacis (z 1.70-2.10) flanked by two wedge plates - see SPEC_HULL.md sections E1/F. The drawing also omits the hanging slat screen below the stern barrels.
* the stern of the drawing (side-view circle r 0.29 at z -3.54, y 1.45; top-view frames 0.92 x 0.58) is the pair of TRANSVERSE fuel barrels that photo 2401 confirms.
* the lower V-shaped nose bumper plate is drawn 0.27 m above the ground, photos suggest 0.35-0.40 m.

## 3. Hull-frame origin in the images (use with `tools/overlay.py`)

Hull frame: +X vehicle left, +Y up, +Z forward, y = 0 ground, **z = 0 = midpoint between the nose tip (fender/beak tip, original sheet x = 542) and the hull rear plate (sheet x = 1948)** -> hull body length 6.70 m
(+0.48 m of stern barrels behind it). Centre line of the vehicle: sheet y = 1576.5 in the top view; sheet x = 2510.5 (front view) and 2507.5 (rear view).

| image | `--bp-view` | `--bp-ppm` | `--bp-origin` (pixel of the hull-frame origin of that view) | mirrored w.r.t. our convention? |
|---|---|---|---|---|
| `t90m_side_left.png` | `left` | 209.8 | `1225,1097`  (z = 0, y = 0 ground) | no: nose to the image-left, +z to the left, +y up |
| `t90m_top_noseup.png` | `top` | 209.8 | `412.5,1225`  (x = 0 centre line, z = 0) | no: nose up (+z up), vehicle left (+x) = picture left |
| `t90m_front.png` | `front` | 209.8 | `410.5,1093.5`  (x = 0, y = 0 ground) | no: +x (vehicle left) = picture right |
| `t90m_rear.png` | `rear` | 209.8 | `407.5,848.5`  (x = 0, y = 0 ground) | no: +x (vehicle left) = picture left |

Example (side): `python -I tools/overlay.py --render shots/side.png --bp reference/hull/blueprints/t90m_side_left.png --out shots/side_overlay.png --view left --target 0,1.7,0 --orthoH 2.9 --bp-view left --bp-ppm 209.8 --bp-origin 1225,1097`
(top: `--bp .../t90m_top_noseup.png --bp-view top --bp-origin 412.5,1225`; front: `--bp-origin 410.5,1093.5`; rear: `--bp-origin 407.5,848.5`.)

Pixel <-> metre in the crops: side: `z = (1225 - px)/209.8`, `y = (1097 - py)/209.8`; top (nose-up): `x = (412.5 - px)/209.8`, `z = (1225 - py)/209.8`;
front: `x = (px - 410.5)/209.8`, `y = (1093.5 - py)/209.8`; rear: `x = (407.5 - px)/209.8`, `y = (848.5 - py)/209.8`.
In sheet coordinates (`t90m_sheet_full.png`): side `z = (1245 - X)/209.8`, `y = (1112 - Y)/209.8`; top `x = (Y - 1576.5)/209.8`, `z = (1245 - X)/209.8`.

## 4. Landmarks measured on the sheet (sheet pixels -> hull frame metres) - for quick re-checking of the calibration

| landmark | sheet px (side view) | z [m] | y [m] |
|---|---|---|---|
| muzzle tip | (30, 761) | +5.79 | 1.67 |
| nose tip (front-fender beak) | (542, 925) | +3.35 | 0.89 |
| road wheel 1..6 centres | x = 806, 968, 1132, 1297, 1461, 1624; y = 1025..1027 | +2.092, +1.320, +0.539, -0.248, -1.030, -1.806 | 0.41 |
| idler centre (hub; the rim arc fits y 0.815) | (650, 948) | +2.84 | 0.78-0.80 |
| sprocket centre | (1784, 951) | -2.57 | 0.77 |
| ground (lowest track pixel row) | y = 1112 (1109..1115) | | 0 |
| skirt top edge (mid hull) | y = 832 | | 1.335 |
| rear plate | x = 1948 | -3.35 | |
| rear end of the stern barrels | x = 2050 | -3.84 | |

Ground line in the other views: front y = 1108.5, rear y = 1973.5. Track faces in the front view: x = 2142..2276 and 2745..2879 (outer +-1.756 m, inner +-1.118 m).

## 5. How to use the drawing safely
* Trust: overall outline, wheel/skirt/fender positions, plan layout of the deck, glacis outline, relative sizes. Do **not** trust: tiny details (bolts), the glacis plate subdivision, the track link rhythm, the rear-fender box contents (they differ between photos).
* The side view shows only silhouettes of the skirts - the hull centre-line profile (glacis, roof) is hidden behind the fender boxes; the glacis profile was reconstructed from the top view (z positions) and the front view (heights), see SPEC_HULL.md section B.
* Perspective error: none (orthographic). Drawing error (artist) is about +-1.5 % in proportions.

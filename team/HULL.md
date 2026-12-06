# PART BRIEF — HULL BODY  (working copy `team/hull/`, prefix `hl`)

Read first, in this order: `team/COMMON.md` (rules, toolbox, verification protocol, report format), `reference/MASTER.md` (**final datums and who-models-what — it overrides the specs**),
`reference/CONTEXT.md`, `tools/README.md` (all paths there are relative to the working copy root; the reference folder is `../../reference/` from `team/hull/`),
then your spec **`reference/hull/SPEC_HULL.md`** (read every section — it is code-ready: polylines, tables, confidence grades) and `reference/hull/blueprints/README.md` (calibration: 209.8 px/m,
`--bp-origin` values for `tools/overlay.py`, grid overlays `*_grid.png`, spec-check overlays `t90m_spec_check_*.png`).

## Mission
Replace the old, wrong hull with a **measurably correct T-90M hull**: the low, long, flat-decked body (roof 1.38 m, 6.70 m long), the narrow 21.3° glacis (1.906 m wide) with the stepped louvre field and wedge plates,
the big wedge-shaped front fender boxes with their rolled lips, the headlights with tubular guards, the nose-crest bolt row and ribbed hanging brackets, the V-shaped bumper plate, fender strips with hinge-bolt pairs,
the snorkel tube and lidded boxes on the fenders, the engine deck with hatches/pill handles/D-rings/filler caps, the rear stowage box + mesh tray (left) and slat-walled frame (right),
the two transverse **stern fuel barrels** with straps and hoses, the hanging slat screen, tow cables and rear-plate fittings — plus the correct **ballistic hull plates** behind it all.
When someone looks at the hull alone (turret removed) from the side, front, rear and top they must say "T-90M".

## Files you own
`src/40a_hull_data.js` → `buildHullSolids(S)` (all `part:'hull'` plates, the glacis ERA field, internal partitions)  and  `src/41a_hull_build.js` → `buildHullDetails(b, hull)` (all visible detail; `b` is the hull `Batch`, `hull` the hull Group).
You may add files named `41ah_*.js`, `41ai_*.js` … (same letter `a`, extra letters) for big sub-assemblies (e.g. `41ah_stern.js`) — remember the shared scope: every top-level name starts with `hl`.
You do **not** model tracks, wheels, sprocket, idler, skirts, the side slat section (gear builder) nor anything in the turret frame.  The old `buildRunningGear` etc. in your copy belong to others — leave them.

## What to build — checklist (SPEC_HULL sections in brackets)
**Ballistic plates (`buildHullSolids`)** — visible shell = plates; they must reproduce the hull silhouette of B1/B3/C2b:
1. Glacis (composite, 205 mm, q 1.18, qce 1.9; x ±0.953, (z 2.884, y 0.85) → (1.62, 1.34)); lower nose plate (30° slope, 100 mm); roof plates around the circular ring opening (r `TK.RR` about (0, `TK.RZ`), leave the opening empty — convex pieces: front strip with the shoulders widening from ±0.953 to ±1.49, left/right strips, rear engine deck); fender strips; belly (front/rear); lower and upper rear plate; lower hull side plates at x = ±1.10 (hidden, but keep them for the X-ray/armour view); internal `bulkhead` (engine bulkhead z ≈ −1.2) and `turret_floor` (thin 12-gon under the ring) like the old file.
2. Front fender boxes (hollow wedges, faceted sloped tops, 40° front face, vertical outer wall, rolled lip y 0.80–0.86): thin plates (`type:'thin'`, 8–15 mm) built with `makeSolidFromPoints` / `makePlate`; stowage boxes on the fenders (thin).
3. Glacis louvre field: **4 `makeEraBrick` slabs** (one per column, size per F: 0.265 × 0.40 × 0.04, outward normal = glacis normal) + the 2 wedge plates (as ERA bricks too).  Register your own cassette looks (`ERA_STYLES.hlLouvre`, `ERA_STYLES.hlWedge`) so that the *visible* instanced geometry is the real thing: 4 steps with raised lips, 3 bolt heads on the upper edge, 3 hex bolts on the lower edge, ribs between columns (F / E1).  ERA toggle off ⇒ plain glacis.  All plates `cn` in Chinese, unique ids `hl_*`.
**Visible detail (`buildHullDetails`)** — everything in E1 (nose, glacis fittings, headlights with U-guards and the flip-visor lamp on the left, marker lamps on posts, 6 crest bolts + 8 ribbed brackets, tow hooks, small nose fittings, trim-vane lip, bumper plate with 4 U-brackets and V centre), E2 (fenders, strips with bolt pairs, left fender snorkel tube 2 sections + 3 clamps, left strapped box, right front 3-lid box, hinges, C-hooks, access plates), E3 (engine-deck hatches with pill handles/D-rings/antenna base/filler caps/louvre grille; left-rear box + mesh tray with tube rail; right-rear lidded frame; **2 transverse stern barrels** with ribbed shells/lids/straps/buckles/caps/black hoses + clamps; optional 3rd barrel on the left deck — build it, make it a `hlBarrelC` toggle constant defaulting to **on**; hanging slat screen; 2 tow cables with eyes; round 5-bolt access plate + 4 slotted lugs + tow hooks on the rear plate), driver's hatch (round, d 0.50, hinge/spring, 3 periscopes, hexagonal opening) and roof lids ahead of the turret, **race collar** (r 0.95–1.05, y 1.38 → 1.425, with bolt ring), weld seams and bolt rows that are visible in photos (plate borders are drawn by the paint shader already — add *real* beads/ribs where photos show them: glacis/fender joints, roof stiffener ribs).
Rich micro-detail for 2–3 m close-ups: bolt heads with washers, hinge pins, chamfers, cable ties, chains, lugs, rivets on fender walls.

## Interfaces you must honour
* Skirts hang from the fender-strip edge: strips x 1.49 … 1.66, top y ≈ 1.33, paired hinge bolts every ~0.5 m; skirt top line 1.335.  The gear builder owns the skirt panels, rails and the slat section along the hull side; your left-rear tray/box and right-rear frame sit on top of them (y ≥ 1.335).
* The front fender box must leave room for the idler/track wrap (idler centre z 2.84, y 0.79, r 0.275 + track 0.055); first skirt panel starts at z = 2.574, x 1.80.
* Turret ring plane 1.425; do not put anything inside the turret's swept volume above y ≈ 1.43 except the stern barrels/cables (they pass under the basket) and the front lids/driver hatch hidden under the beak.  Roof opening is covered by the turret; the collar must look right with the turret at any yaw.
* Interior modules (crew, ammo, engine, fuel …) live inside your hull later; keep an interior of roughly x ±1.10, y 0.50 … 1.36 empty (no solid plates inside except bulkhead/turret_floor).

## Verification (what "done" looks like)
1. Orthographic overlays against the four blueprint views with `tools/overlay.py` (`--bp-view left|top|front|rear`, calibration in `reference/hull/blueprints/README.md`): silhouette of the hull body, glacis, fenders, deck boxes within ±2 cm of the drawing; save the overlays in `shots/`.
2. For every item of the checklist compare a close render with the best photo (`reference/hull/img/INDEX.md` lists the best photo per area; `tools/sheet.py` puts photo + render side by side).  Fix every difference you can name.  The photos win over the drawing where they disagree (glacis field, fender box tops, rear fittings).
3. Views to render at the end (put in `shots/`): the 9 standard views, plus close-ups: glacis + headlights, front-left fender box top, nose crest from below, left fender tube/box, engine deck from above, rear 3/4 right (barrels, hoses, slat screen, tow cables), rear plate head-on, driver's hatch area.  Also `era:false`, `mode:'xray'`, `mode:'armor'` sanity shots.
4. Budget ≤ 140k triangles for the hull part (`tools/stats_eval.js`), lint clean, smoke test `errors: []`.
Report per COMMON.md §4 (≤ 300 words): files, feature checklist with anything not done, seam numbers, requests, screenshot folder.

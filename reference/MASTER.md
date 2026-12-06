# MASTER — final datums, ownership and agreements for the T-90M rebuild

This file **overrides** `reference/hull/SPEC_HULL.md` and `reference/turret/SPEC_TURRET.md` wherever they differ.  Both specs were reconciled; the numbers below are final.
All code constants live in `TK` (`src/40_tank_core.js`, integrator-owned — you cannot edit it; ask in `REQUESTS.md`).

## 1. Frames and master datums  (metres)
* **Hull frame**: +X vehicle LEFT, +Y up, +Z forward, x = 0 centre line, y = 0 ground, z = 0 hull mid-length.  Nose tip (front-fender beak) `TK.ZF = +3.35`, hull rear plate `TK.ZR = -3.35` (hull body 6.70 m; stern fittings reach -3.84; gun muzzle ≈ +5.74).
* **Turret frame**: origin = ring centre on the **ring plane** = hull `(0, TK.YR = 1.425, TK.RZ = 0.167)`; +X left, +Y up (heights are *above the ring plane*), +Z = gun direction.  Turret yaws about the vertical through that origin.
* **Gun frame**: origin = trunnion `TK.TRUN = (0, 0.277, 0.90)` in turret coordinates; +Z along the bore; the gun pitches about X (−6° … +14°).  Gun axis height 0.277 above the ring plane (= 1.70 m above ground).
* Hull flat roof / engine-deck plane `TK.YROOF = 1.38`; the ring plane is 0.045 above it: the **hull** builds a race collar (ring r = 0.95 … 1.05, y 1.38 … 1.425) that closes the step; the turret's lowest outline sits exactly on the ring plane.  Roof opening radius `TK.RR = 0.95` around (0, RZ).
* Belly (ground clearance) `TK.YB = 0.47`.  Glacis 21.3° from horizontal: `TK.GL_N = (0, 0.9319, 0.3626)` (outward normal), `TK.GL_S = (0, 0.3626, -0.9319)` (up-slope).
* World: the tank stands on a turntable, **world y = hull y + 0.12**, faces world +Z, vehicle LEFT = world +X (only matters for `tools/shot.mjs` camera targets).
* `TK.HULL_REF` / `TK.TUR_REF` are points inside the hull / turret volume for plate-normal orientation.

## 2. Resolved disagreements between the two specs
| topic | decision |
|---|---|
| ring centre | z = **+0.167**, ring plane **1.425**, flat hull roof **1.38** (collar bridges) — both specs agree |
| hull length | 6.70 m between nose tip and rear plate (z ±3.35).  Published 6.86 m ignored |
| beak tip | turret z = +1.43 → hull z = +1.597, i.e. ~0.03 m ahead of the glacis top edge (z = 1.62 sits just under it) |
| skirts / slat section | both outer faces at **x = ±1.80** (plan view of the drawing says R 1.895 / L 1.795 — use symmetric ±1.80 for the bar panel plane; end posts / frames may stand 0.05 proud; the right deck frame's tube rail may reach 1.88) |
| wing width | turret ledge corners x = ±1.766 at hull y = 1.655; they overhang the hull roof (±1.49) and fender strips (±1.66) and nearly line up with the skirt outer face (±1.80) |
| beak | **fixed part of the TURRET shell** (the barrel passes through its tip; a fabric boot closes the gap and moves with the gun) |
| ERA | hull: only the stepped louvre field on the upper glacis (+2 wedge plates); turret: 4+4 Relikt tiles per wing (16) and the 5 flat cover panels per side (10, treated as Relikt cassettes under covers).  **No ERA on hull sides, fenders or skirts, none on the turret roof.** |
| external fuel | none on fenders; 2 transverse barrels across the stern (+1 optional longitudinal barrel on the left rear deck) |
| defaults the integrator will set | paint = 4BO green, **skirts ON**, ERA ON |

## 3. Ownership (who writes which file) — one writer per file, no exceptions
| part | working copy | prefix | files (you may add new ones with the same letter: `41a2…` is NOT allowed, use `41ah_name.js`) | contract functions (exact names) |
|---|---|---|---|---|
| **hull** | `team/hull/` | `hl` | `40a_hull_data.js`, `41a_hull_build.js` | `buildHullSolids(S)`, `buildHullDetails(b, hull)` |
| **running gear + side screens** | `team/gear/` | `gr` | `40b_gear_data.js`, `41b_gear_build.js` | `buildGearSolids(S)`, `buildRunningGear(hull)`, `buildSkirtRails(hull)` (returns the Group toggled with the screens) |
| **turret shell, ERA, net, basket, pods** | `team/turret/` | `tu` | `40c_turret_data.js`, `41c_turret_build.js` | `buildTurretSolids(S)`, `buildTurretDetails(b, turret)` |
| **gun, mantlet boot, roof equipment** | `team/gunequip/` | `gq` | `40d_gun_data.js`, `41d_gun_build.js`, `41e_equip_build.js` | `buildGunSolids(S)`, `buildGunDetails(b, gun)`, `buildTurretEquipment(b, turret)` |
| materials / paint / light | `team/materials/` | `mt` | `10_bake.js`, `20_materials.js`, `50_garage.js`, `20a_*.js` | (already running) |
| interior modules (later) | `team/interior/` | `iv` | `40e_modules.js`, `42_interior.js` | later, after the shells exist |
| battle-damage marks (done) | `team/marks/` (removed after merge; brief: `team/MARKS.md`) | `dm` | `72_damage_marks.js` | `makeDamageMark(spec) -> Group` (+ `setHeat`, `setXray`, `dispose`), `dmWarm()` |
| integrator (me) | main tree | `af` / `AFTER`, `dg` / `DG`, `br` / `BR`, `db` / `DB` | `00,30,40_tank_core,41_tank_build,60,61,70,73_aftermath,74_damage_geo,75*_break*/debris,80,90, template.html, tools/` | – |
| attachment tags (done) | `team/tags/` (brief: `team/TAGS.md`) | – | `b.tag(id, {cn, kind, solids, mount, module})` calls in `41ag 41ah 41ai 41aj 41b 41c 41ch 41ci 41cj 41d 41ea 41eb 41ec` | every external fitting is a named breakable attachment (registry `ATT` in `30_geom.js`) |

### Scope boundaries (who models what)
* **hull**: hull plates; glacis louvre field + wedge plates; nose crest bolts, brackets, tow hooks, trim-vane lip, V bumper plate; headlights + guards, marker lamps; front fender boxes (wedge) incl. rolled lip; fender strips with bolt pairs; unditching log on the left skirts (painted timber, 2397), front stowage boxes; driver's hatch + periscopes + roof lids; the race collar; engine deck (hatches, pill handles, D-rings, grilles, filler caps, antenna base); left-rear stowage box/mesh tray, right-rear lidded frame; stern fuel barrels + straps + hoses, hanging slat screen, tow cables, rear plate details, tow hooks.  Everything **above the skirt top line (y ≥ 1.335)** and everything at the nose/stern *except* the items below.
* **gear**: tracks (97 links/side with guide horns, pins, slots, end connectors), 6 road wheels/side, sprocket, idler + crank, return rollers, swing arms/shock absorbers (visible with skirts off), the **6 side-screen panels per side**, the **rear slat (bar-armour) section** along the hull side (z −1.206 … −3.64, up to its top rail y 1.335/1.385) with its inspection flap, hinge brackets, latch bolts, rails (`buildSkirtRails`).  Mud flaps: none.
* **turret**: all armour plates of the turret shell (wings, beak, flank plates, side walls, roof plates, rear wall/bustle, lower skirt, basket), ERA tiles/panels, ledge flanges, bolt rows, lifting lugs, roof-plate details (C13/C14), **rope net with hex beads**, perforated **rear basket + 5 rails + tarp roll**, front sensor pods and side twin-lens pods (B.5, C5).
* **gunequip**: barrel (tube, thermal sleeve segments, clamp rings, bore evacuator, muzzle ring), collar flange + fabric boot at the beak tip, coax port, beak-top lid box; **all roof equipment**: Sosna-U, gunner's hatch, commander cupola + PNK-6, oval hatch, met mast, whip antennas (+ second pole), RWS UDP T05BV-1 with Kord, 2×8 smoke-grenade tubes (Tucha), right-rear stowage box, front-left sensor post; armour plates (`part:'turret'`, group `optics`/`roof`) for the housings via `buildGunSolids`.

### Numbers at the seams (every part must honour them)
* Hull deck top plane y = 1.38 (engine deck 1.36–1.38).  Fender strips x 1.49…1.66 at y ≈ 1.33.  Skirt top line y = 1.335; **skirt hinge line x = 1.66, skirt outer face x = 1.80**.
* Front fender box: plan x 0.953…1.77, z 2.6…3.35; lower lip y ≈ 0.80–0.86; tracks pass under/inside it (idler centre (z 2.84, y 0.79)).  First skirt panel front edge z = 2.574.
* Track: centre plane x = ±1.437, plate width 0.58 (0.64 over connectors) → x 1.118…1.756.  Lower hull side plates x = ±1.10 (hidden).
* Turret wing ledge: hull y = 1.425 + 0.23 = 1.655.  Turret roof plateau y = +0.60 (hull 2.025).  Net hangs from the ledge down to the ring plane.
* Basket: turret z −2.93…−3.50 (hull z −2.76…−3.33), y +0.25…+0.60; stern barrels top at hull y ≈ 1.75, z −3.25…−3.83: they touch under the basket at yaw 0 (like the real tank).

## 4. Armour-simulation conventions (the simulator reads these — keep them)
* Every `makePlate` / `makeSolidFromPoints` solid needs a **unique `id`** (prefix it with your part prefix, e.g. `hl_glacis`; barrel solids must start with `barrel`) and a short **Chinese display name `cn`** (shown in the hover read-out).
* `type`: `'rolled'` (homogeneous steel), `'cast'`, `'composite'` (arrays), `'thin'` (screens, partitions, light boxes; HEAT fuzes early on `thin`), `'soft'` (tracks), `'era'`.  `kind`: `'armor'` | `'soft'` (penetrated without ricochet/spall) | `'era'`.  `group`: `'front','side','roof','rear','floor','internal','gear','skirt','turretFront','turretSide','optics','barrel','era'`.
* `t` = nominal normal thickness in mm; `q` / `qce` = kinetic / chemical-energy multipliers of composite arrays (steel 1).  Reasonable starting values: hull glacis `t 205, q 1.18, qce 1.9` (composite); lower nose 100; hull sides 80; roof 30; deck 20; rear 20–30; belly 20–30; turret wings 450–550 mm composite (q ≈ 1.4–1.5, qce ≈ 2.0–2.4); beak 300 composite (q 1.15–1.3, qce 1.4–1.8); flank plates 120–200; turret roof 40–80; side wall 80 (+ ERA panel); rear wall 50; basket / net / sensor pods: none or `thin` ≤ 6 mm.
* The visible shell **is** the plates: a plate's outer face must coincide (≤ 1 cm) with what is drawn.  Details on top are visual only.
* `makePlate` extrudes a polygon *perpendicular* inward; for wedges/frusta/sloped cheeks use **`makeSolidFromPoints({id, cn, part, pts, normal, t, …})`** (convex polyhedron from its vertices; see `src/30_geom.js`).  Convex means: split concave outlines into several solids.
* ERA: `makeEraBrick(S, id, part, centerOuter, ux, uy, n, w, h, t, {style})` creates the ballistic brick + an instanced visible cassette.  Register your own cassette look with `ERA_STYLES.<yourPrefix>Name = (w, h, t) => BufferGeometry` (unit orientation: width along X, height along Y, thickness/outward normal along +Z, centred; needs `position, normal, uv`), then pass `{style:'<yourPrefix>Name'}`.
* Debug helpers in page `--eval`: `ARMORLAB.describe(id)`, `ARMORLAB.TANK.solids`, `ARMORLAB.makeSolidFromPoints`, `ARMORLAB.surfaceAt`.

## 5. Visual conventions
* Use the paint shader for everything painted (`b.add('paint', geo, matrix)` → auto-given its attributes); other keys: `steel, darkSteel, rustSteel, track, rubber, gunBlue, era, wood, canvas, glass, brass, copper, paintWheel`.  The materials agent will add (use with fallbacks `MAT.mtX ? 'mtX' : 'glass'` — **check existence at call time**): `mtSleeve` (painted thermal sleeve), `mtLens` (coated optics glass), maybe more.  New materials of your own: `MAT.<prefix>Name = new MeshStandardMaterial(...)` + `registerXray(mat, 0.85)`.
* Smooth shading on round things (use enough segments: barrel 32–48 radial, wheels 48, small parts 8–12), flat shading for welded plates.  Bevel/chamfer visible plate edges where the real part has them (a 4–8 mm chamfer catches light and makes steel look like steel).
* Repeated parts (bolts, links, tubes, mesh holes) → instancing or merged batches.  Triangle budget per part: hull ≤ 140k, gear ≤ 160k, turret ≤ 110k, gun+equipment ≤ 130k.
* Deterministic: no `Math.random()`; use `new RNG(seed)`.

## 6. Integration plan (so you know what happens to your work)
1. You finish in your working copy and report.  2. I copy your owned files into the main tree, rebuild, run lint/smoke/stats, render all standard views.  3. Fresh reviewers compare renders with the reference photos and send findings back to you (via SendMessage) — keep your working copy intact until told it is final.  4. Interior modules are refitted to the final shells.

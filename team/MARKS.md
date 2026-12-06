# PART BRIEF — BATTLE-DAMAGE MARKS  (working copy `team/marks/`, prefix `dm` / `DM`)

> STATUS: delivered and merged (`src/72_damage_marks.js`).  Wired by `src/73_aftermath.js` (`afBuildMarks`), which adds to the contract below: `caliber` = gun bore (`AF_BORE`), `core` = penetrator
> diameter for APFSDS / APDS (`SHELLS[].cal`), marks on tracks / slat grilles are not created, a `scorch` that sits under a `dent` is dropped (the dent has its own soot bloom), an `eraScar` sits on the BASE plate
> (`eraM` position − n·t/2).  Known limits (specialist report): marks are flat quads (near plate edges they can overhang, e.g. skirt scallops), cavities have no real depth, soot / scorch are the weakest looks.
> `team/MARKS_gallery.jpg` = the specialist's final contact sheet.
> Later addition (integrator): `spec.surf = { c, u, rAt(s) }` (part frame: axis point, unit axis, visible radius along the axis) makes `makeDamageMark` build the mark in the tangent plane at the hit and `dmBend()` wrap it
> around the surface of revolution (barrel: `gqBarrelRadius`, ring facets: `Solid.ring` set by `makeRingPlates`, see `afSurface` in 73_aftermath.js); the mark `size` is capped to 2.9 × the part radius there.
> Later addition (integrator, real battle damage): `spec.drape = Float32Array` (6 floats per vertex - part-frame position and normal - 3 vertices per triangle: the REAL triangles of the plate, rebuilt with a hole / crater by `74_damage_geo.js`)
> switches a mark to *real* mode: `dmSet(look, variant, obl, real)` bakes the family-A looks with the hole / lip / bowl relief turned down (geometry owns it), the painted cavity is kept inside the real hole
> (`span *= .88 / .78`), the small 3-D lips and petals are not built, and `dmDrape()` replaces every flat quad layer by the part of those triangles that lies inside the layer's footprint (uv = the quad's uv),
> 4 mm above the surface: the decal follows the crater, has no triangles over the hole and ends at the plate's edge.  Every mark material (`dmLayerMat`) is patched with `mtPatchBore` (20_materials.js): the fragments inside an active shot bore are discarded, so a flat decal never paints over a real see-through hole.  `dgDrapeFor(ent, plane)` also appends the flat faces of coplanar neighbour plates so soot / scorch halos cross hairline seams.

Read `team/COMMON.md` §0 (paths, hygiene), §1 rules 2–4 (shared global scope + name prefix, procedural only, don't break the simulation), §2 (toolbox) and `tools/README.md`
(build / lint / headless screenshots).  **Ignore everything in COMMON.md about modelling the T-90M** — that work is finished.  Your job is a different one:

## The problem
After a shot the user wants to switch X-ray OFF and see **realistic battle damage on the tank's outside**: holes where the shell went in and came out, torn metal, craters,
scraped and burnt paint, blown-off reactive-armour tiles.  Today's marks are `makeImpactDecal()` in `src/10_bake.js` (used by `buildReplayDecals()` in `src/70_replay.js`):
flat canvas stickers — a spiky outline "comic star" with a soft dark halo.  That is the thing to replace.  Look at it first (see "Seeing what exists" below), then make
something a ground-vehicle enthusiast would accept as *photographic*: think of penetration-test plates, Kubinka / Aberdeen test photos, knocked-out tanks in the news.

## You own
`src/72_damage_marks.js` (new — you may split into `src/72a_….js`, `72b_….js`).  Nothing else.  Every top-level name starts with `dm` / `DM`.  (You may *read* any file; if you need a
change elsewhere, write it to `team/marks/REQUESTS.md`.)  The integrator (me) wires your function into the replay and the persistent "aftermath" view; you only provide the marks.

## Contract  (exact names)
```js
/** Build ONE persistent damage mark for the exterior view.  Everything in the PART-LOCAL frame of the part the mark will be attached to (hull / turret / gun group).
 *  spec = {
 *    kind: 'entry' | 'exit' | 'dent' | 'gouge' | 'scorch' | 'eraScar' | 'soot',
 *    pos: Vector3,            // point on the surface (part-local)
 *    normal: Vector3,         // OUTWARD unit surface normal at pos (part-local)
 *    dir: Vector3 | null,     // unit vector in the surface tangent plane: direction of travel of the projectile projected onto the surface
 *                             //   (gouge streak, elongation of oblique hits, flow direction of soot streaks).  null -> choose from seed
 *    size: number,            // metres: footprint diameter of the whole mark INCLUDING its burn / paint-loss halo (the simulator's decal size; 0.4 – 1.0 m for
 *                             //   120-125 mm shells, 0.3 – 0.45 m for 30 mm).  The hole itself is much smaller — derive it from shell + caliber (see below).
 *    seed: number,            // deterministic variation
 *    shell: 'ap' | 'apds' | 'apfsds' | 'heat' | 'he',    // projectile family (APCBC = 'ap')
 *    caliber: number,         // mm  (125, 120, 30, ...)
 *    inc: number,             // incidence angle of the hit in degrees from the surface normal (0 = square-on; > 60 = glancing -> elongate along dir)
 *    plate: { id, type, t, kind, group, skirt } | null,  // type 'rolled'|'cast'|'composite'|'thin'|'soft'|'era', t = nominal thickness mm, group 'front'|'side'|'roof'|'rear'|'turretFront'|…|'skirt'
 *    brick: [w, h] | null,    // eraScar only: footprint (m) of the tile that was torn off (w along `dir`, or along the longer side if dir is null)
 *  }
 *  returns THREE.Group, ALREADY positioned and oriented in part-local space (group.position ≈ pos + normal*0.004; group.quaternion maps +Z -> normal, +X -> the in-plane
 *  axis you choose).  The caller only does `part.add(group)` and group.visible = true/false.
 *  group.userData.setHeat(h01)   // 0..1 hot-metal / ember glow (emissive, orange->dull red) — the caller animates h from 1 to 0 over ~25 s after the shot
 *  group.userData.setXray(ik01)  // 0 = normal exterior view .. 1 = full X-ray: fade transparent materials towards ~12 % opacity, hide opaque geometry (petals, lips) above ik 0.35
 *  group.userData.dispose()      // free geometries + per-mark materials (cached shared textures stay)
 */
function makeDamageMark(spec) { … }
```
Also export `function dmWarm()` — optional: pre-builds the shared texture variants (the caller invokes it once after boot; it must be ≤ 250 ms total).  Creating one mark afterwards
must take ≤ 25 ms (≤ 15 marks are created per shot).

## What each kind must look like (physical reference — use it, do not draw a cartoon)
Real hole sizes are small (a 125 mm APFSDS rod is Ø 25–30 mm; a HEAT jet leaves a 25–40 mm pinhole) but the model is viewed from 10–15 m, so exaggerate the *readability* 1.5–2× (like
the cinematic shell model, ×1.7) and keep the physical *character*.  A mark must read from 12 m as "burnt hole with stripped paint" and survive a 1.5 m close-up.
* **entry** (penetration, entry side).  Near-circular but irregularly chipped hole, not a star: dark cavity (near black; faint lit inner wall on the side away from the key light), a
  slightly raised, work-hardened lip (normal map + a thin bright rim highlight), 1–3 radial hairline cracks, then a ragged 3–6× larger halo where the paint was flaked off to bright bare steel
  with heat tint (straw → blue → grey) at the hole edge, scattered green paint flakes, and a soot smear that is longer in the direction of travel.
  - `apfsds`/`apds`: hole ≈ 1.5–2× the rod, crisp, small halo, thin metallic-grey smear (tungsten/steel residue) on the sides.   - `ap` (APCBC): hole ≈ caliber, thick lip, petal-like torn edge on thin plates, bigger scorch.
  - `heat`: tiny perfectly round pinhole + a **ring of solidified splash droplets** (speckled bright metal flecks) out to ≈ 4× hole radius + black burnt-paint star pattern, scorch to `size`.
  - `he`: **no through hole** — shallow irregular crater (Ø 60–120 mm), paint stripped by the blast in a ~0.5 m ellipse, radial fragment pits and chips, heavy soot bloom.
  - `plate.type==='thin'|plate.skirt|kind==='soft'` (side skirts, fenders, covers): the hole is bigger and the plate around it bulges / petals inward (visible lip bent in, torn edge, a small crumple ring).
  - `inc` > 55°: stretch the whole mark along `dir` (tear-drop), the entry side gets a scoop-shaped gouge.
* **exit** (back face of a plate; visible on the opposite side of a through-and-through shot).  2–3× the entry; **ragged, with petals bent OUTWARD** — build 5–9 real 3-D petals
  (small bent, tapering quads/strips of bright bare metal with blue-black heat tint on the edges) around a dark hole, plus a spray of spall pits and flaked paint, a dark soot corona
  and 2–4 long radial tears.  `heat`: small exit hole with a conical spray pattern.  `he`: not used.
* **dent** (non-penetrating hit, `bulge` is not drawn).  Concave bowl with a raised ring/rim, polished bright ring where the penetrator mushroomed, radial paint cracks, soot arc on the
  side the shot came from, for `apfsds` also 6–10 thin grey metallic streaks radiating (rod fragments) and a few gouged pits.  `heat`: shallow melted crater + splash ring.
* **gouge** (ricochet).  Elongated groove along `dir` (length ≈ size·0.9): dimple at the start, bright steel streak tapering with small curled shavings at the far end, paint-flake spray on both
  sides, thin soot behind.  Must have clear direction (start vs end).
* **scorch** (soot / blast bloom drawn UNDER a dent or entry, also for HE and HEAT spray).  Soft irregular dark blotch with fractal edge, whitish ash fringe, brown paint blistering,
  paint-lifting flakes.  `size` = footprint.
* **eraScar** (a reactive-armour tile was ripped off): the tile footprint (`brick`) shows bare, blackened plate with a crisp outline where the tile sat, 4–6 sheared bolt/bracket stubs
  (small 3-D bumps), fused paint at the edges, bigger sooty halo (~1.8× brick) with a few radial blast streaks.
* **soot** (fire / vent stain): large soft stain with streaks along `dir`, dense at the source (pos) and tapering to nothing; some wet-looking oily patches; `size` 0.6–2 m.
* Heat: `setHeat(1)` makes hole rims, fresh metal edges and cracks glow orange (emissive, additive-looking but physically-plausible, brightest at the edge of the cavity); decays
  smoothly through dull red to nothing at 0.  With heat 0 the mark looks cold.

## Rendering rules
* Plain `MeshStandardMaterial` per mark (maps shared via a texture cache keyed by kind + variant; ≥ 4 variants per kind selected by `seed`; flips / rotation for more variety), albedo + alpha
  + **normal map** (the relief is what makes holes look real — build height fields in canvas/JS or with the GPU bake helpers in `src/10_bake.js` (`bake`, `normalFrag`, `fbm`, `worley2`)),
  optional roughness/metalness (bare steel is metallic 0.8 / rough 0.35; soot is rough 0.95 / metal 0).  `transparent: true`, `depthWrite: false`, `polygonOffset`, `renderOrder` by kind
  (scorch/soot < dent/gouge < entry/exit < eraScar-bits), `castShadow = false`.  3-D extras (petals, lip rings, stubs) are small real meshes with a bare-steel material.
* Do NOT add lights, do not touch global materials, no Math.random() (use `RNG(seed)`), no external assets, no DOM except an offscreen canvas.
* The mark floats 3–6 mm above the surface; alpha must reach 0 well before the quad edge (no visible rectangles); sizes are small (≤ 1 m) so a flat quad is fine on the hull/turret.
* The shipped file must work with the shared texture helpers at boot-time cost ≈ 0 (everything lazy / `dmWarm`).
* Quality bar for the colours: the vehicle paint is dark olive green (≈ #3a4a34 under garage light), steel bare metal is mid-grey with warm highlights, soot is brown-black not pure black.

## Seeing what exists and testing  (from `team/marks/`)
1. `node build.mjs && node tools/lint_names.mjs`.  Screenshots: `node tools/shot.mjs armor-lab.html shots/x.png --shots my.json` (see `tools/README.md`; `ARMORLAB.inspect({...})` camera options).
2. Current stickers: run any shot in the page (`ARMORLAB.selectShell(3); ARMORLAB.fireShot(o, d, {seed})`), seek to the end `ARMORLAB.REPLAY.auto=false; ARMORLAB.seekReplay(ARMORLAB.REPLAY.rep.T_total)`
   then `ARMORLAB.closeReplay()` (X-ray goes off; decals stay) and take close views with `inspect`.
3. Realistic test data: `const rep = ARMORLAB.simulateShot({o, d, shell: ARMORLAB.SHELLS[i], range: 500, seed})`; `rep.decals[]` = `{kind, pos, normal (WORLD), size, part:'hull'|'turret'|'gun', inc, plate, dirAlong?, inner?, T}`.
   Convert: `const part = ARMORLAB.TANK[d.part]; part.updateWorldMatrix(true, false); const inv = part.matrixWorld.clone().invert(); lp = d.pos.clone().applyMatrix4(inv); ln = d.normal.clone().transformDirection(inv)` (same for `dirAlong`).
   Sim kinds map to yours: `hole`→entry, `exit`→exit, `dent`→dent, `gouge`→gouge, `scorch`→scorch; `bulge` (inner face) is never drawn.  Shell table: `ARMORLAB.SHELLS[i].type` (0 APCBC `ap`, 1 APDS, 2/3 APFSDS-120/125, 4 HEAT-MP, 5 tandem HEAT, 6 HE, 7 30 mm `apfsds`).
   World frame: the tank faces +Z, vehicle left = +X, world y = hull y + 0.12.  Shell side shots: from `(14, 1.15, 0.3)` towards `(0, 1.0, 0.2)` pass skirt → hull side → interior → other side.
4. Build a **gallery** first (a studio view `inspect({studio:true})` with each kind × shell on a big flat green-painted test plate lit like the garage) to iterate quickly, then verify on the real vehicle:
   side hull, skirt panel, turret cheek, glacis, roof — at 1.5 m, 4 m and 12 m, from facing-the-light and from a grazing angle.  Look at EVERY picture (Read tool), compare against your mental picture of real
   photographs, and list what is still wrong before each next round.  Save the final contact sheet under `team/marks/shots/` (e.g. `sheet_final.jpg`).
5. Keep `team/marks/PROGRESS.md` (done / doing / gaps).  Regression: `node tools/shot.mjs armor-lab.html shots/s.png --evalfile tools/smoke_eval.js` must still end with `"errors":[]` (you don't change the sim, but the file must load).

## Report (≤ 250 words, last message)
Files, the kinds/shell/plate variants you implemented, creation + warm timings, anything you could not do, the exact `spec` fields you rely on that the integrator must provide, and the path of the contact sheet.

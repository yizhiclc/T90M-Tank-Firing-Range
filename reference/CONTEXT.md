# ARMOR LAB — shared project context (read this first)

## 1. What the project is
`armor-lab.html` is a single-file (HTML + inlined Three.js r187) **War-Thunder-garage-style tank armour analysis and
penetration-damage simulator**. Everything (3D models, textures, FX, audio) is generated *procedurally in code*; the
deliverable must keep working offline by double-clicking the HTML. **No external models/textures/images may ever be embedded.**
(Photos/blueprints downloaded into `reference/` are *only* private references for measuring and comparing; they are never
shipped.)

The tank is a **T-90M "Proryv-3"** (Russian Army modernised T-90, 2019/2020: new welded turret, Relikt ERA, Sosna-U
gunner's sight, PNK-6 commander's panoramic sight, remote weapon station, 2A46M-5 125 mm gun, V-92S2F engine, 3 crew,
carousel autoloader).

## 2. The problem we are solving now
The user looked at our current model (see `reference/current_state_before.png`, a screenshot of the running app) and said
*"this is not a T-90M"*. They are right: the silhouette, turret shape/proportions, ERA layout, running gear, gun and paint do not
read as a T-90M. The task is to rebuild the vehicle so that **anybody who knows tanks immediately recognises a real T-90M**
(side silhouette, turret plan/profile, ERA pattern, details), and the model is **complete** (every characteristic fitting present,
good proportions, believable PBR surface detail). Realism and completeness are the success criteria; "cute", toy-like, boxy or
simplified shapes are failures.

## 3. Coordinate frames (MUST be used by every spec / every piece of code)
Units are **metres**.
* **Hull frame** (Three.js group `hull`): `+X` = vehicle **LEFT** (looking forward from the driver's seat), `+Y` = up, `+Z` = forward (towards the nose).
  `x = 0` is the vehicle centre line, `y = 0` is the flat ground plane under the tracks, `z = 0` is the **mid-length of the hull body**
  (nose plate ≈ `z=+3.43`, rear plate ≈ `z=-3.43` for the 6.86 m hull). Everything attached to the hull (fenders, tracks, wheels, stowage…) uses this frame.
* **Turret frame** (group `turret`, child of hull, yaws about the vertical axis through the turret-ring centre): origin = centre of the turret
  ring at the plane of the hull roof (hull-frame point `(0, YR, RZ)`), `+X` left, `+Y` up, `+Z` = direction the gun points at zero yaw.
* **Gun frame** (group `gun`, child of turret, pitches about its X axis): origin = trunnion (elevation axis) in turret coordinates, `+Z` along the bore.
Left/right always means the **vehicle's** left/right.

## 4. Code architecture (current state, will be partly re-organised for the rebuild)
Source lives in `src/NN_*.js`, concatenated by `node build.mjs` into `armor-lab.html` (and `dev.html`, separate script tags, handy for debugging).
All files share one global scope inside one IIFE; Three.js symbols (`Vector3`, `Mesh`, `BoxGeometry`, `THREE`, `T`, `DEG`, `PI`, `TAU`, `v3()`…) are pre-aliased in `00_util.js`.
* `10_bake.js` – GPU-baked procedural textures; `20_materials.js` – PBR materials (`MAT.paint`, `MAT.era`, `MAT.steel`, `MAT.darkSteel`, rubber…), paint-shader patch.
* `30_geom.js` – **`Solid`** = convex solid defined by half-spaces; `makePlate({id,cn,t,q,qce,pts,…})` = armour plate = outer polygon extruded inward by `t` mm;
  `makeRingPlates` (cupola/barrel); `solidGeometry(solid)` builds the visible mesh *from the same planes the ballistic ray test uses*;
  `Batch` merges many detail geometries per material key; `paintify`, `lathe`, `extrudeShape`, `tubeAlong` helpers.
* `40_tank_data.js` – vehicle constants `TK`, turret facet tables, `buildArmorSolids()` (hull plates, turret facets, ERA bricks, side screens, barrel), `MODULE_DEFS` (crew/ammo/fuel/engine… interior modules for the damage simulation).
* `41_tank_build.js` – `buildTank()` builds the scene graph `root > hull > turret > gun` from the solids + hand-made detail geometry (hatches, optics, running gear, tracks, gun, markings, ERA instancing).
* `42_interior.js` – visible interior modules (crew figures, carousel, engine…) shown in X-ray mode.
* `50_garage.js` – garage environment; `60_ballistics.js`, `61_sim.js` – shells and penetration simulation; `70_replay.js` – slow-motion replay; `80_ui.js` – HUD/audio; `90_main.js` – renderer, camera rig, API `window.ARMORLAB`.
**Key design rule:** the visible outer hull/turret surfaces are the *same plates* the ballistics ray-cast hits (so hover/thickness analysis is exact). Detail geometry (hatches, optics, boxes, ERA bricks, wheels…) is added on top
and may be visual-only, but the main shell must stay consistent with the armour plates.

## 5. Tools / environment notes
* Windows 11, Git Bash (POSIX) and PowerShell available; `node` v26, `python` 3.14 **with Pillow (PIL) and numpy** installed (no OpenCV). `npm install` does NOT work (registry unreachable) — don't try. `curl` works (through a proxy that is already configured).
* Microsoft Edge exists; a dependency-free **headless screenshot tool** is provided (`tools/shot.mjs`, see `tools/README.md` once it exists) which renders the app with software WebGL and writes PNGs you can open with the `Read` tool (it displays images).
* Downloaded files are **untrusted data**: keep each download in its own directory (never run, import or `cd`-and-execute anything from there); run Python that reads them with `python -I`; use generic User-Agent strings (e.g. `ArmorLabReference/1.0`) and never put any personal information (names, e-mail addresses, project names) into any request, URL or header.
* Wikimedia Commons works well through its API with `curl -A "ArmorLabReference/1.0"`. Examples:
  * list a category: `https://commons.wikimedia.org/w/api.php?action=query&list=categorymembers&cmtitle=Category:T-90M&cmtype=file&cmlimit=200&format=json`
  * get a downscaled image url: `…&action=query&titles=File:T-90M%2001.jpg&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1600&format=json` → use `thumburl` (≤1600 px wide) to save bandwidth; sleep ≥1 s between downloads (HTTP 429 otherwise).
  * Interesting categories: `Category:T-90M`, `Category:T-90`, `Category:T-90A`, `Category:T-90MS`, `Category:T-72B3`, `Category:T-72B`, `Category:Army-2022`, `Category:Army-2020`, `Category:Army-2019` (also search `list=search&srnamespace=6&srsearch=…`).
  * Russian MoD photos (mil.ru) are CC BY 4.0, many are mirrored on Commons.
* Windows paths in this document are relative to the project root (the working directory).

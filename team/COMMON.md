# COMMON BRIEF FOR ALL BUILDERS (read completely before touching code)

You are one of several specialists rebuilding the **T-90M "Proryv-3"** model of ARMOR LAB (a procedural-Three.js tank armour / penetration simulator).
The user looked at the previous model and said: **"this is not a T-90M"** and demanded a *realistic and complete* one. Your part must therefore
be **recognisably, measurably a T-90M**: right proportions, right silhouette, right fittings, convincing surface detail. "Plausible tank-like boxes" are a failure.
Read `reference/CONTEXT.md` first (frames, architecture, tools, download/security rules) and `tools/README.md` (how to build, lint, take pictures).

## 0. Paths, hygiene, time
* Project root = the folder that contains `reference/`, `team/`, `tools/`, `src/`.  **Your working copy root is `team/<yourname>/`; run every command from there** (`cd` explicitly in every Bash call — the shell does not keep your cwd).
  From there the shared reference material is `../../reference/…` (specs, photos, blueprints; read-only for you).  `shots/` (inside your copy) is where your screenshots go.
* **`reference/MASTER.md` is the final word** on datums, ownership and conventions; it overrides the two specs where they differ.  Then your part brief `team/<PART>.md`, then this file.
* Write files with the Write/Edit tools (heredocs through Bash mangle backslashes and quotes — avoid them; patch scripts: write the `.py`/`.mjs` file first, then run it).  PowerShell and Git-Bash are both available; Python is run with `python -I`.
* Windows MAX_PATH: the project root is already ~170 characters long.  Keep every file name you create SHORT (≤ 28 chars) and nesting shallow.
* Source files you may create: `NN<letters>_name.js` where NN and the first letter are your part's (hull `40a/41a`, gear `40b/41b`, turret `40c/41c`, gun `40d/41d`, equipment `41e`) and extra letters may follow (`41ah_stern.js`).  They sort between your neighbours and are concatenated automatically.
  A custom ERA cassette look is registered at top level of any of your files: `ERA_STYLES.<prefix>Name = (w,h,t) => geometry` (table lives in `40_tank_core.js`).
* Several agents run Edge/GPU screenshot jobs at the same time; `tools/shot.mjs` is safe for that, just don't launch more than 2 of your own at once.
* Work in rounds: build → lint → render → LOOK at the PNGs (Read tool) → compare with the reference photo of the same angle → fix.  A build that you did not look at does not count.
* Keep `PROGRESS.md` (a few lines: done / doing / known gaps) in your working copy root up to date — the coordinator reads it while you work.  When the coordinator sends you review findings later, fix them in the same working copy.

## 1. Ground rules
1. **Work only in your own working copy** `team/<yourname>/` (already created: `src/`, `vendor/`, `build.mjs`, `tools/`). Edit **only the files you own** (listed in your part brief).
   Everything else in your copy is a snapshot of the *old* model so that the app still boots; other specialists are rebuilding the other parts at the same time,
   so at the seams (e.g. your part meets a part that is still old) small mismatches are expected and will be fixed in the integration round — don't "fix" other files.
   Need something changed in a file you don't own (core, constants, another part)? Append a precise request to `team/<yourname>/REQUESTS.md` and continue with a workaround.
2. **Shared scope, shared names.** All `src/*.js` are concatenated into one script. Every new top-level `const/let/function/class` in your files MUST start with your prefix
   (hull `hl`, running gear `gr`, turret `tu`, gun+equipment `gq`, materials `mt`, interior `iv`) — e.g. `const hlGlacis = ...`, `function grBuildTrack()`.
   The *contract functions/constants named in your file header keep their exact names.* Run `node tools/lint_names.mjs` after every build (it also catches syntax errors per file).
3. **Procedural only.** No external images/models/fonts/URLs in the shipped code. No `Math.random()` at build time (use `new RNG(seed)`), so the model is deterministic.
4. **Do not break the simulation.** Armour plates you create feed the ballistic ray tests. `node tools/shot.mjs armor-lab.html shots/smoke.png --evalfile tools/smoke_eval.js` must end with `"errors":[]`.
   Keep plate semantics (fields below). The visible outer surface of the hull/turret shell MUST be the plates themselves (or coincide with them to within ~1 cm) so hit points, thickness read-outs and visuals agree.
5. **Compare against reality, repeatedly.** Before modelling, open ≥10 reference photos relevant to your part (`Read` tool shows images; see `reference/*/img/INDEX.md`, specs in `reference/hull/SPEC_HULL.md`,
   `reference/turret/SPEC_TURRET.md`, calibrated drawings in `reference/*/blueprints/`). After each significant step render the *same view angle* as a reference photo and look at both. Use orthographic studio
   renders + `tools/overlay.py` with calibrated drawings for dimensions. Fix what differs: proportions first, then major features, then details.
6. Quality target: a tank expert should name it "T-90M" at a glance from any of: pure side, front 3/4, rear 3/4, top. Details expected by a *complete* model: every hatch, lamp, hook, cable, bolt row, weld seam, grille, hinge,
   handle, bracket and stowage item that is visible in the photos at 5–15 m viewing distance, plus rich micro-detail (bolt heads, chamfers, rubber, chain links…) for close-ups at 2–3 m.
7. Budget (triangles in your part, as reported by `tools/stats_eval.js`): hull ≤ 140k, running gear ≤ 160k, turret shell ≤ 110k, gun + equipment ≤ 130k. Prefer instancing for repeated parts; merge static detail with `Batch`.
8. Use your time well: first get the *big shapes and proportions right* (a first complete pass within the first third of your effort), then iterate on detail, then do a full self-review against photos before reporting.

## 2. Toolbox (all global; see the files for details)
* `Batch` (30_geom.js): `b.add('materialKey', geometry, matrix)` merges detail geometry per material; `b.build(parent)` is called by `buildTank`. Material keys (`MAT.*`): `paint` (the T-90M paint shader: wear, dust, weld seams, ERA/armour analysis overlay — geometry added under this key
  is automatically given the attributes it needs), `paintWheel`, `steel`, `darkSteel`, `track`, `gunBlue`, `rustSteel`, `era`, `rubber`, `wood`, `canvas`, `glass`, `brass`, `copper`. If you need another material, create it in your own file
  (prefix the key, e.g. `MAT.hlLamp = ...`) with `registerXray(material, 0.85)` (so it takes part in the X-ray hologram mode) — never mutate existing materials.
  `Mesh` with `MAT.paint` outside a Batch needs `paintify(geometry)` first (adds the attributes the shader reads).
* Primitive helpers (41_tank_build.js): `dBox(b,key,w,h,d,x,y,z,rx,ry,rz)`, `dCyl(b,key,rTop,rBot,h,x,y,z,rx,ry,rz,seg)`, `dSph`, `dTor`, `dBolt`; `M4(x,y,z,rx,ry,rz,sx,sy,sz)` matrix builder (Euler order YXZ);
  `lathe(profile,seg)`, `extrudeShape(points2d,depth,bevel)`, `tubeAlong(points,radius,seg,radial)`, `extrudeProfileX`, `mergeKey(geoList)`, `instanced(geo,mat,matrices,parent)`, `eraBrickGeometry(w,h,t)`.
  Three.js is fully available through `THREE`/`T` (ExtrudeGeometry, Shape, CatmullRomCurve3, BufferGeometry, mergeGeometries via `THREE.mergeGeometries` …).
* Armour plates: `makePlate({id, cn, t(mm), q, qce, pts:[Vector3…outer polygon…], ref|normal, part, group, type, kind, noVisual, floorY, era, skirt…})` — a plate is the outer polygon extruded inward by `t` mm and is drawn with the paint shader unless `noVisual`.
  `makeRingPlates` for round parts, `makeEraBrick(S,id,part,centerOuter,ux,uy,n,w,h,t)` for ERA bricks (drawn as instanced `eraBrickGeometry`). Look at the existing `40a/40b/40c/40d` files for working examples of every field.
  `group` values used by the simulator/UI: 'front','side','roof','rear','floor','internal','gear','skirt','turretFront','turretSide','optics','barrel','era'. `type`: 'rolled','cast','composite','thin','soft','era'.
  `q` / `qce` = kinetic / chemical-energy effectiveness multipliers of composite arrays (1 = steel). `kind:'soft'` plates (tracks, skirts) are penetrated with no ricochet/spall.
* Query the real shell: `surfaceAt('turret'|'hull'|'gun', x, z)` → `{y, nx, ny, nz}` of the top surface in that part's frame. Use it to seat devices instead of hard-coding heights.
* `RNG(seed)` seeded random; `v3()`, `clamp`, `lerp`, `smoothstep`, `DEG`, `PI`, `TAU`.
* The tank root is raised 0.12 m on the turntable in the *world* (world y = hull y + 0.12) — irrelevant inside the part files, relevant for `tools/shot.mjs` targets.

## 3. Verification protocol (do all of it before you report)
1. `node build.mjs && node tools/lint_names.mjs` clean. No console errors in `tools/shot.mjs` output.
2. `tools/smoke_eval.js`: `errors: []`. `tools/stats_eval.js`: triangle budget respected, bounding box matches the spec numbers.
3. Standard views (`tools/views_std.json`) + your own close-up views, saved under `team/<yourname>/shots/`. Compare them *with the reference photos of the same angle*, write down every difference you can find (proportion, missing item, wrong position, wrong shape), fix them, repeat until you can't find substantive differences.
4. Check from the viewpoints of the game: the default garage 3/4 view (`view:'fl'`, dist 12–15), a 6–8 m close view, the X-ray mode (`mode:'xray'`) and the armour-analysis mode (`mode:'armor'`) still look right (armour plates visible, nothing weirdly floating or z-fighting).
5. Toggle checks relevant to you (`era:false`, `skirts:true`, `turretYaw`, `gunElev`).

## 4. Final report (≤ 300 words, your last message)
List: files changed; what you built (feature checklist, with anything you could NOT do or are unsure about); the numbers other parts must agree with (e.g. positions where your part meets another);
requests for the integrator (also in `REQUESTS.md`); path of your best verification screenshots. Do not paste code.

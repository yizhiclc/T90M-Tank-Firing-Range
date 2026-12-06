# TAGS: split the vehicle's fittings into breakable ATTACHMENTS

The simulator is getting real destruction: whatever is mounted in front of / on the armour can be bent, torn and blown off one item at a time.
For that every physical fitting needs a name: a builder brackets the `b.add(...)` calls of ONE item with

```js
b.tag('hl_headL', { cn: '左前大灯', kind: 'lamp' });   // everything added from here on belongs to this item
...
b.tag();                                                // end: what follows is structure again
```

Read the comment block "breakable attachments: registry" in `src/30_geom.js` first (API), and `grBuildMirrored` in `src/41b_gear_build.js` (mirrored batches: tag without side, the L / R copies become `id_L` / `id_R`
and get the prefix 左 / 右 in `cn`; in `solids` a `*` stands for the side letter).

## Rules
* **Geometry must not change**: do not add, remove, reorder or alter any `add` call. Only insert `tag` calls (and pass tag names into helper functions when one helper builds several items).
  Splitting a loop so that its iterations can be tagged differently is fine as long as the order of the `add` calls stays the same.
* `gqLocal(b, M)` wrappers forward to the underlying batch, so call `tag` on the real batch `b` (the wrapper has no `tag`).
* Ids: prefix of the file's part (`hl_`, `gr_`, `tu_`, `gq_`) + a short name + `L` / `R` where there is a left and a right one. Vehicle LEFT is +X. Never reuse an id for two separate physical items.
* An attachment = one thing a mechanic would unbolt as a unit and that would be found on the ground in one piece (or a few pieces): a lamp WITH its guard and bracket, a stowage box WITH its lid, straps and latches,
  one clamp, one tow cable, one antenna, one tow hook, one periscope, one separator frame between two ERA tiles ... Size guide: 0.05 to about 1.2 m. A long continuous item (tow cable, snorkel case section, net of one turret side, basket)
  stays one item. Long strips made of separate segments get one tag per segment.
* Tag **everything that is fitted on the outside** of hull, turret and running-gear skirts, including small hardware rows when they belong to a fitting. Leave untagged only real structure: armour-like body shells, welds, deck plates and covers that are part of the hull roof,
  wheels / tracks / suspension, the gun tube itself, rivet rows on structural plates.
* `kind` (decides how it breaks):
  `sheet` thin sheet-metal strip, fender lip, bracket, separator, cover panel · `box` hollow sheet-metal container (stowage / ammunition box) · `tube` hollow pipe or drum (snorkel case, smoke-launcher bank, fuel drum) ·
  `bar` frame of rods, grille, slat screen, guard, basket frame · `lamp` small lamp / mirror / sensor on a bracket · `optic` armoured sight, periscope, camera head · `net` rope net · `rope` steel rope, hose, cable ·
  `fabric` tarpaulin, canvas · `rubber` flap, rubber skirt · `whip` antenna, thin mast · `heavy` thick forged / cast part, hatch lid, tow hook, lug, hinge block.
  If one item mixes materials take the kind of its main body.
* `solids`: ids (full ids) of the ballistic solids that represent this very item, if there are any (`40a_hull_data.js`, `40b_gear_data.js`, `40c_turret_data.js`, `40d_gun_data.js`; e.g. `hl_drumA_0` ... `hl_drumA_11`, `gq_smoke_l`, `gq_box`, `gq_rws_base_*`, `gr_skirt_*1` + `gr_skirtR_*1`).
  Write them out as an array expression (a small helper that builds the list is fine). Main-armour solids are never listed. Cupola ring, hatch lids and RWS base count as armour: do NOT list them.
* Plates that are drawn from their own solid (fender box plates `hl_fb*`, `hl_fr_*`, `hl_spfl_*`, `hl_strip_*`, mudguards, skirts, slat screens) are not in a batch. For the side skirts: one attachment per panel (tag `gr_sk1` ... `gr_sk6`, `solids: ['gr_skirt_*1', 'gr_skirtR_*1']`, hinges / bolts / latches / stiffener of that panel inside the tag;
  a latch that sits on the divider between panel i and i+1 goes to panel i+1); for the rear slat sections one attachment per section between two ribs if the bars can be separated without changing the geometry, otherwise one per side, with the `gr_slat_*n` / `gr_screen_*n` solids; right mudguard with its `gr_mudguard_*` solids; `gr_boxside_*` with the left rear box face.
  For the fenders define attachments that consist of solids (+ the loose lips / strips / rivets added in the batch that sit on them): front fender corner left / right (`hl_fbf_* hl_fbbv_* hl_fbt_* hl_fbch_* hl_fbow_* hl_fbc1..6_* hl_fbiw_*`), front fender box left / right (`hl_fr_top_* hl_fr_ch_* hl_fr_in_* hl_fr_out_*`).
  An attachment without any batch geometry can be declared with `attDef('hl_fendL', { cn, kind, solids: [...] })` at the end of the builder function.
* Meshes that are added to the scene without a batch (perforated tray planes `hlPerfTray` in `41ai_deck.js`) are registered with `attMesh(id, mesh)`.

## Files to tag (all of them, in `team/tags/src/`)
`41ag_nose.js 41ah_fender.js 41ai_deck.js 41aj_stern.js 41b_gear_build.js` (only the side-screen part, `buildSkirtRails` / `grSlatDetails`) `41c_turret_build.js` (`buildTurretDetails`: wing front lip, tile lugs, separators, end frames, ledge flange, collar hardware, roof lugs ...)
`41ch_net.js` (one item per side) `41ci_basket.js` (wall + frame, tray, tarpaulin roll + straps, loose brackets / chains) `41cj_pods.js 41ea_sights.js 41eb_rws.js` (base = structure; rotating mount, gun barrel, ammunition box, sensor head as separate items) `41ec_misc.js 41d_gun_build.js` (only what is clamped to the OUTSIDE of the tube or mantlet: muzzle reference unit, clamps, cable boxes; not the tube, not the sleeve, not the boot)

## Check (run from `team/tags/`)
1. `node build.mjs && node tools/lint_names.mjs` clean.
2. `node tools/shot.mjs ref-before.html shots/a.png --evalfile tools/geo_hash.js` and the same for `armor-lab.html`: the GEOHASH lists must be identical (ref-before.html is the build before your change).
3. `node tools/shot.mjs armor-lab.html shots/x.png --evalfile tools/att_eval.js` lists all attachments with size, centre and triangle count. Look at every row: a size that does not fit the item (a lamp 2 m wide, left and right merged) means a wrong bracket. Look at the UNTAGGED list too and go on until only structure is left.
4. `node tools/shot.mjs armor-lab.html shots/smoke.png --evalfile tools/smoke_eval.js` ends with `"errors":[]`.

## Report (last message, ≤ 350 words)
Number of attachments, tagged / total triangles, anything you left untagged on purpose and why, doubtful cases. Do not paste the table (the integrator runs `att_eval.js` again).

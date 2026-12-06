// Integrator tool: copy the files owned by a builder's working copy into the main tree.
//   node tools/merge.mjs <part> [<part> ...] [--dry]       parts: hull gear turret gunequip materials interior
// Ownership is by file-name prefix (see reference/MASTER.md):  hull 40a/41a  gear 40b/41b  turret 40c/41c  gunequip 40d/41d/41e
//   materials 10_, 20_, 20a.., 50_   interior 40e, 42
// Files of that ownership that exist in main src/ but not in the working copy are removed (a builder deleted them).
import fs from 'node:fs';
import path from 'node:path';

const OWN = {
  hull: [/^40a[a-z]*_.*\.js$/, /^41a[a-z]*_.*\.js$/],
  gear: [/^40b[a-z]*_.*\.js$/, /^41b[a-z]*_.*\.js$/],
  turret: [/^40c[a-z]*_.*\.js$/, /^41c[a-z]*_.*\.js$/],
  gunequip: [/^40d[a-z]*_.*\.js$/, /^41d[a-z]*_.*\.js$/, /^41e[a-z]*_.*\.js$/],
  materials: [/^10[a-z]*_.*\.js$/, /^20[a-z]*_.*\.js$/, /^50[a-z]*_.*\.js$/],
  interior: [/^40e[a-z]*_.*\.js$/, /^42[a-z]*_.*\.js$/],
  marks: [/^72[a-z]*_.*\.js$/]                    // battle-damage marks (72_damage_marks.js); the aftermath/replay integration is 73_*.js and is NOT merged from a working copy
};
const args = process.argv.slice(2), dry = args.includes('--dry'), parts = args.filter(a => !a.startsWith('--'));
if (!parts.length || parts.some(p => !OWN[p])) { console.log('usage: node tools/merge.mjs <' + Object.keys(OWN).join('|') + '> ... [--dry]'); process.exit(2); }
const root = path.resolve('.'), main = path.join(root, 'src');
for (const part of parts) {
  const from = path.join(root, 'team', part, 'src');
  if (!fs.existsSync(from)) { console.log('missing working copy', from); continue; }
  const mine = (f) => OWN[part].some(re => re.test(f));
  const src = fs.readdirSync(from).filter(mine), dst = fs.readdirSync(main).filter(mine);
  for (const f of src) {
    const a = fs.readFileSync(path.join(from, f)), p = path.join(main, f);
    const same = fs.existsSync(p) && Buffer.compare(a, fs.readFileSync(p)) === 0;
    console.log((same ? '  same   ' : dry ? '  WOULD  ' : '  copy   ') + part + '/' + f + '  (' + (a.length / 1024).toFixed(1) + ' kB)');
    if (!same && !dry) fs.writeFileSync(p, a);
  }
  for (const f of dst) if (!src.includes(f)) { console.log((dry ? '  WOULD remove ' : '  remove ') + f); if (!dry) fs.unlinkSync(path.join(main, f)); }
}
console.log(dry ? 'dry run - nothing written' : 'done - now: node build.mjs && node tools/lint_names.mjs');

// Creates (or refreshes) a builder working copy:  node tools/mkcopy.mjs <name> [--refresh-others-only]
// team/<name>/ gets src/, vendor/, build.mjs, tools/ (a snapshot of the integrated tree).  Existing files are overwritten, so only
// run it on a fresh name, or with --keep "<comma separated owned files>" to preserve files the builder owns.
import fs from 'node:fs';
import path from 'node:path';
const name = process.argv[2]; if (!name) { console.log('usage: node tools/mkcopy.mjs <name> [--keep a.js,b.js]'); process.exit(2); }
const keepIdx = process.argv.indexOf('--keep'); const keep = new Set(keepIdx > 0 ? process.argv[keepIdx + 1].split(',') : []);
const root = path.resolve('.'), dst = path.join(root, 'team', name);
fs.mkdirSync(dst, { recursive: true });
const saved = {}; for (const f of keep) { const p = path.join(dst, 'src', f); if (fs.existsSync(p)) saved[f] = fs.readFileSync(p); }
for (const d of ['src', 'vendor', 'tools']) fs.cpSync(path.join(root, d), path.join(dst, d), { recursive: true });
fs.copyFileSync(path.join(root, 'build.mjs'), path.join(dst, 'build.mjs'));
for (const f in saved) fs.writeFileSync(path.join(dst, 'src', f), saved[f]);
fs.mkdirSync(path.join(dst, 'shots'), { recursive: true });
console.log('working copy ready:', path.relative(root, dst), keep.size ? '(kept: ' + [...keep].join(', ') + ')' : '');

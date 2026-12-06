// Coordinator tool: one-screen status of every builder working copy.   node tools/progress.mjs
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve('.'), team = path.join(root, 'team');
const OWN = { hull: [/^40a/, /^41a/], gear: [/^40b/, /^41b/], turret: [/^40c/, /^41c/], gunequip: [/^40d/, /^41d/, /^41e/], materials: [/^10/, /^20/, /^50/], interior: [/^40e/, /^42/] };
const now = Date.now(), ago = (t) => { const m = Math.round((now - t) / 60000); return m < 1 ? 'now' : m < 90 ? m + ' min ago' : (m / 60).toFixed(1) + ' h ago'; };
for (const name of fs.readdirSync(team)) {
  const dir = path.join(team, name); if (!fs.statSync(dir).isDirectory()) continue;
  console.log('=== ' + name + ' ===');
  const src = path.join(dir, 'src'), mine = OWN[name] || [];
  if (fs.existsSync(src)) {
    const base = path.join(root, 'src');
    for (const f of fs.readdirSync(src).sort()) {
      if (!mine.some(re => re.test(f))) continue;
      const a = fs.statSync(path.join(src, f)), p = path.join(base, f);
      const changed = !fs.existsSync(p) || Buffer.compare(fs.readFileSync(path.join(src, f)), fs.readFileSync(p)) !== 0;
      console.log('  ' + f.padEnd(26) + (a.size / 1024).toFixed(1).padStart(7) + ' kB  edited ' + ago(a.mtimeMs) + (changed ? '  [differs from main]' : ''));
    }
  }
  const shots = path.join(dir, 'shots');
  if (fs.existsSync(shots)) { const n = fs.readdirSync(shots).length; console.log('  shots: ' + n + (n ? ' (latest ' + ago(Math.max(...fs.readdirSync(shots).map(f => fs.statSync(path.join(shots, f)).mtimeMs))) + ')' : '')); }
  for (const f of ['PROGRESS.md', 'REQUESTS.md']) {
    const p = path.join(dir, f); if (!fs.existsSync(p)) continue;
    console.log('  --- ' + f + ' (' + ago(fs.statSync(p).mtimeMs) + ')');
    console.log(fs.readFileSync(p, 'utf8').split('\n').slice(0, 14).map(l => '  | ' + l.slice(0, 200)).join('\n'));
  }
  if (fs.existsSync(path.join(dir, 'FIRSTPASS'))) console.log('  FIRSTPASS folder exists');
}

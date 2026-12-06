// Build script: concatenates src/*.js (numeric prefix order) + vendor/three.bundle.js into a single self-contained HTML.
//   node build.mjs          -> armor-lab.html (single file, offline) + dev.html (multi-file, for debugging)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(ROOT, 'src');
const files = fs.readdirSync(srcDir).filter(f => /^\d+[a-z]*_.*\.js$/.test(f)).sort();
const tpl = fs.readFileSync(path.join(srcDir, 'template.html'), 'utf8');
let vendor = fs.readFileSync(path.join(ROOT, 'vendor', 'three.bundle.js'), 'utf8');
if (vendor.includes('</script')) vendor = vendor.replace(/<\/script/gi, '<\\/script');

const app = files.map(f => `/* ===== ${f} ===== */\n` + fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n');
if (app.includes('</script')) console.warn('WARNING: app code contains "</script" - escape it');

const single = tpl
  .replace('<!--VENDOR-->', () => `<script>${vendor}</script>`)
  .replace('<!--APP-->', () => `<script>(function(){\n${app}\n})();</script>`);
fs.writeFileSync(path.join(ROOT, 'armor-lab.html'), single);

const dev = tpl
  .replace('<!--VENDOR-->', () => '<script src="vendor/three.bundle.js"></script>')
  .replace('<!--APP-->', () => files.map(f => `<script src="src/${f}?v=${Date.now()}"></script>`).join('\n'));
fs.writeFileSync(path.join(ROOT, 'dev.html'), dev);

console.log('built armor-lab.html', (single.length / 1024).toFixed(0) + ' KB;', files.length, 'source files:', files.join(', '));

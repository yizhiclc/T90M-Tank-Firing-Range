// Checks src/*.js for problems that only show up at runtime in the single-scope build:
//   1. duplicate top-level declarations (const/let/function/class) across files        -> SyntaxError / silent override
//   2. each file parses on its own (node --check semantics via new Function)           -> syntax errors with file name + line
// usage: node tools/lint_names.mjs [srcDir]      (default: ./src)    exit code 1 on any problem
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const dir = path.resolve(process.argv[2] || 'src');
const files = fs.readdirSync(dir).filter(f => /^\d+[a-z]*_.*\.js$/.test(f)).sort();
const seen = new Map(); let bad = 0;
for (const f of files) {
  const text = fs.readFileSync(path.join(dir, f), 'utf8');
  try { new vm.Script(text, { filename: f }); } catch (e) { console.log(`SYNTAX ${f}: ${e.message}`); const m = /:(\d+)/.exec(e.stack || ''); if (m) console.log('   near line', m[1]); bad++; }
  // top-level (column 0) declarations only
  const re = /^(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/gm; let m;
  while ((m = re.exec(text))) {
    const name = m[1];
    if (seen.has(name)) { console.log(`DUPLICATE top-level name '${name}': ${seen.get(name)} and ${f}`); bad++; } else seen.set(name, f);
  }
  const re2 = /^(?:const|let|var)\s+\{([^}]*)\}\s*=/gm;          // destructuring declarations
  while ((m = re2.exec(text))) for (const part of m[1].split(',')) { const name = part.split(':').pop().split('=')[0].trim(); if (!name) continue; if (seen.has(name)) { console.log(`DUPLICATE top-level name '${name}': ${seen.get(name)} and ${f}`); bad++; } else seen.set(name, f); }
}
console.log(bad ? `lint: ${bad} problem(s)` : `lint ok (${files.length} files, ${seen.size} top-level names)`);
process.exit(bad ? 1 : 0);

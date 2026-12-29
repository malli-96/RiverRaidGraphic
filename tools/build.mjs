// Složí src/*.js a three.js do obyčejných skriptů, aby hra šla spustit i dvojklikem na index.html.
// Použití: node tools/build.mjs [cesta ke složce s three.core.js a three.module.js]
import { readFileSync as R, writeFileSync as W, existsSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => path.join(root, ...p);
const names = (s) => s.split(',').map((q) => q.trim()).filter(Boolean).map((q) => q.split(/\s+as\s+/));
const out = (s) => names(s).map(([a, b]) => (b ? `${b}: ${a}` : a)).join(', '), inn = (s) => names(s).map(([a, b]) => (b ? `${a}: ${b}` : a)).join(', ');
const three = process.argv[2];
if (three) {
  const core = R(path.join(three, 'three.core.js'), 'utf8').replace(/^export \{([^}]*)\};?/m, (_, s) => `return { ${out(s)} };`);
  const mod = R(path.join(three, 'three.module.js'), 'utf8').replace(/^import \{([^}]*)\} from '\.\/three\.core\.js';/m, (_, s) => `const { ${inn(s)} } = CORE;`)
    .replace(/^export \{[^}]*\} from '\.\/three\.core\.js';/m, '').replace(/^export \{([^}]*)\};?/m, (_, s) => `return { ...CORE, ${out(s)} };`);
  W(at('vendor/three.js'), `window.THREE = (() => { 'use strict';\nconst CORE = (() => {\n${core}\n})();\n${mod}\n})();\n`);
}
const seen = [], body = [];
function add(f) {
  if (seen.includes(f)) return; seen.push(f); let s = R(at('src', f), 'utf8'); const ex = [];
  for (const m of s.matchAll(/^import .* from '\.\/(.+?)';/gm)) add(m[1]);
  s = s.replace(/^import \* as (\w+) from '\.\/(.+?)\.js';/gm, 'const $1 = $$$2;');
  s = s.replace(/^import \* as THREE from 'three';\r?\n/m, '').replace(/^import \{([^}]*)\} from '\.\/(.+?)\.js';/gm, (_, a, b) => `const { ${inn(a)} } = $${b};`);
  s = s.replace(/\bexport ((?:const|let|function|class) (\w+))/g, (_, a, n) => (ex.push(n), a));
  if (/^\s*(import|export)\b/m.test(s)) throw new Error('Nepřevedený import/export v ' + f);
  body.push(`const $${f.replace('.js', '')} = (() => {\n${s}\nreturn { ${ex.join(', ')} };\n})();`);
}
add('gfx.js');
W(at('grafika.js'), `/* Vygenerováno z src/ příkazem node tools/build.mjs, neupravovat ručně. */\nwindow.GFX = (() => { 'use strict'; const THREE = window.THREE;\n${body.join('\n\n')}\nreturn $gfx;\n})();\n`);
console.log('grafika.js:', seen.join(', '));

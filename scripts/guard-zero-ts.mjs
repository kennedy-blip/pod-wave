// POD-WAVE zero-TypeScript guard.
// Fails (exit 1) if ANY TypeScript artifact exists anywhere in the repo:
//   *.ts, *.tsx, *.mts, *.cts, tsconfig.json, jsconfig.json is REQUIRED (not TS).
// This mirrors the CI guard step in .github/workflows/build-and-bundle-apk.yml.
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', 'out', 'target', 'coverage',
  '.venv', '__pycache__', '.cache', '.local', '.next', '.turbo', '.vite',
  '.svelte-kit', '.parcel-cache', '.playwright-cli', '.nox', '.tox',
  'android/app/build', 'android/.gradle'
]);
const TS_EXTS = ['.ts', '.tsx', '.mts', '.cts', '.d.ts'];
const violations = [];

function walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    const full = join(dir, name);
    const rel = relative(ROOT, full);
    if (SKIP_DIRS.has(rel) || SKIP_DIRS.has(name)) continue;
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walk(full);
    } else {
      const lower = name.toLowerCase();
      if (TS_EXTS.some((e) => lower.endsWith(e)) || lower === 'tsconfig.json') {
        violations.push(rel);
      }
    }
  }
}

walk(ROOT);

if (violations.length > 0) {
  console.error('ZERO-TYPESCRIPT GUARD FAILED — TypeScript artifacts found:');
  for (const v of violations) console.error('  ✖ ' + v);
  console.error('POD-WAVE is 0.0% TypeScript. Remove the files above and use pure ES2024 .js.');
  process.exit(1);
}

console.log('✔ zero-TypeScript guard passed — 0.0% TypeScript (no .ts/.tsx/tsconfig.json).');

/**
 * Builds dist/, the site GitHub Pages serves: node scripts/assemble.mjs [outDir]
 *
 * There is ONE list of what ships: PRECACHE in sw.js, the files the app keeps for offline use. This
 * script copies exactly those plus UNCACHED below, checks that every script parses, and then runs
 * verify-deploy-assets.mjs. A new root script goes into PRECACHE (tests/pwa.test.mjs fails if one is
 * missing) and needs no other list.
 */
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Served, but never kept by the worker: its own script (a worker that caches itself can block its own
 *  update) and the Android launcher icon, which the browser fetches when the app is installed. */
export const UNCACHED = ['sw.js', 'icon-maskable-512.png'];

/** Every file the site is made of, from sw.js's PRECACHE. */
export function siteFiles() {
  const ctx = vm.createContext({ self: { addEventListener() {}, location: { origin: '' } }, URL });
  const list = vm.runInContext(readFileSync(join(root, 'sw.js'), 'utf8') + '\n;PRECACHE;', ctx);
  const files = Array.from(list, (u) => u.replace(/^\.\//, '')).filter(Boolean);
  return [...new Set([...files, ...UNCACHED])];
}

function assemble(outDir) {
  const out = resolve(outDir);
  if (out === root || !out.startsWith(root)) throw new Error(`refusing to build into ${out}`);
  const files = siteFiles();
  for (const f of files)
    if (/\.m?js$/.test(f))
      execFileSync(process.execPath, ['--check', join(root, f)], { stdio: 'inherit' });
  rmSync(out, { recursive: true, force: true });
  for (const f of files) {
    mkdirSync(dirname(join(out, f)), { recursive: true });
    cpSync(join(root, f), join(out, f));
  }
  execFileSync(process.execPath, [join(root, 'scripts/verify-deploy-assets.mjs'), out], {
    stdio: 'inherit',
  });
  console.log(`assembled ${files.length} files into ${outDir}/`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  assemble(process.argv[2] || 'dist');

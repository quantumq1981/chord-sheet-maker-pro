/**
 * Check every CDN file Pro loads against the npm package it claims to be.
 *
 * WHY: the app runs these files with full access to the user's charts. cdnLibs.js and
 * importGuitarPro.js pin an exact version and its SHA-384; this proves the hash is that of
 * the published npm package, and prints the right one after a version change.
 *
 * Needs a network, so it isn't part of `npm test`.   Usage: node scripts/check-cdn-hashes.mjs
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { gunzipSync } from 'node:zlib';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

const ctx = vm.createContext({});
ctx.window = ctx;
vm.runInContext(read('cdnLibs.js'), ctx);
const files = [];
for (const lib of Object.values(ctx.CdnLibs.LIBS)) files.push(lib, ...(lib.worker ? [lib.worker] : []));

const gp = read('importGuitarPro.js');
files.push({
  path: gp.match(/cdn\.jsdelivr\.net\/npm\/([^'"]+)/)[1],
  integrity: gp.match(/_GP_AT_SRI = '([^']+)'/)[1],
});

/** One file out of an npm tarball (plain ustar: 512-byte headers, then the data). */
function fromTar(tar, name) {
  for (let at = 0; at + 512 <= tar.length; ) {
    const field = (from, len) => tar.toString('latin1', at + from, at + from + len).replace(/\0.*$/s, '');
    const path = (field(345, 155) ? field(345, 155) + '/' : '') + field(0, 100);
    if (!path) break;
    const size = parseInt(field(124, 12).trim(), 8) || 0;
    if (path === name) return tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}

let bad = 0;
for (const { path, integrity } of files) {
  const [, pkg, version, inside] = path.match(/^((?:@[^/]+\/)?[^@/]+)@([^/]+)\/(.+)$/);
  const url = `https://registry.npmjs.org/${pkg}/-/${pkg.split('/').pop()}-${version}.tgz`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const file = fromTar(gunzipSync(Buffer.from(await res.arrayBuffer())), 'package/' + inside);
  if (!file) throw new Error(`${inside} is not in ${pkg}@${version}`);
  const real = 'sha384-' + createHash('sha384').update(file).digest('base64');
  if (real !== integrity) bad++;
  console.log(real === integrity ? 'ok   ' : 'WRONG', path, real === integrity ? '' : `\n      should be ${real}`);
}
process.exitCode = bad ? 1 : 0;

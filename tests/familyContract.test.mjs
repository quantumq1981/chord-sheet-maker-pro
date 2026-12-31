/*
 * familyContract.test.mjs — family-contract.js, family-inbox.js and band-notes.js in vendor/ are byte-for-byte copies of the files
 * chord-sheet-maker generates (node scripts/build-family-contract.mjs there). Never edit them here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const FILES = ['vendor/family-contract.js', 'vendor/family-inbox.js', 'vendor/band-notes.js'];

test('the vendored files are unedited and of one version', () => {
  const versions = FILES.map((f) => {
    const src = read(f);
    const m = src.match(
      /family-contract-stamp: version=([^;]+); src-sha256=([0-9a-f]{64}); body-sha256=([0-9a-f]{64})/
    );
    assert.ok(m, f + ': stamp missing');
    const body = src.slice(src.indexOf("'use strict';\n") + "'use strict';\n".length);
    assert.equal(createHash('sha256').update(body).digest('hex'), m[3], f + ' was edited by hand');
    return m[1];
  });
  assert.equal(new Set(versions).size, 1);
});

test('the page loads them in order, before the scripts that use them', () => {
  const html = read('index.html');
  const at = [...FILES, 'hubSong.js', 'chartPdf.js'].map((f) => html.indexOf(`src="${f}"`));
  assert.ok(
    at.every((n, i) => n > 0 && (!i || n > at[i - 1])),
    at.join()
  );
  assert.ok(at[4] < html.indexOf("getElementById('btnSaveToHub')"));
});

test('this app is where the contract says it is', () => {
  const ctx = vm.createContext({});
  vm.runInContext(read(FILES[0]), ctx);
  assert.equal(ctx.FamilyContract.APP_PATHS['chord-sheet-maker-pro'], '/chord-sheet-maker-pro/');
  assert.equal(ctx.FamilyContract.CHANNELS.chart.app, 'chord-sheet-maker-pro');
});

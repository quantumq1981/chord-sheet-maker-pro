/*
 * icons.test.mjs — the family icon set (icons.js), UI redesign Phase 6.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = vm.createContext({ console });
vm.runInContext(readFileSync(new URL('../icons.js', import.meta.url), 'utf8'), ctx);
const I = ctx.Icons;

test('the FAMILY-DESIGN core set is all there', () => {
  assert.deepEqual(Array.from(I.CORE), [
    'open',
    'chart',
    'listen',
    'perform',
    'library',
    'share',
    'settings',
    'tuner',
    'play',
    'loop',
    'close',
    'tools',
    'write',
  ]);
  for (const name of I.CORE) assert.ok(I.PATHS[name], name);
});

test('every icon is path data only, in the 24 px box', () => {
  for (const [name, d] of Object.entries(I.PATHS)) {
    assert.match(d, /^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+$/, name);
    const nums = (d.match(/-?\d*\.?\d+/g) || []).map(Number);
    // absolute coordinates stay inside the box (relative arcs use small numbers)
    assert.ok(
      nums.every((n) => n >= -24 && n <= 24),
      name
    );
  }
});

test('svg(): decorative, sized, styled by CSS; unknown name gives nothing', () => {
  const s = I.svg('print');
  assert.match(
    s,
    /^<svg class="btnIcon" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="[^"]+"\/><\/svg>$/
  );
  assert.doesNotMatch(s, /fill=|stroke=/, 'stroke style comes from .btnIcon');
  assert.match(I.svg('close', 16), /width="16" height="16"/);
  assert.equal(I.svg('nope'), '');
});

test('decorate() puts an icon in front of the label once', () => {
  const inserted = [];
  const el = {
    getAttribute: () => 'print',
    querySelector: () => (inserted.length ? {} : null),
    textContent: 'Print',
    insertAdjacentHTML: (where, html) => inserted.push([where, html]),
  };
  const scope = { querySelectorAll: () => [el, el] };
  assert.equal(I.decorate(scope), 1);
  assert.equal(inserted[0][0], 'afterbegin');
  assert.match(inserted[0][1], /^<svg[\s\S]*<\/svg> $/);
  assert.equal(I.decorate(null), 0);
});

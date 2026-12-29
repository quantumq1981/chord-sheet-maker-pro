/* chartPdf.test.mjs — where a chart's PDF pages end, and how large the sheet is drawn (chartPdf.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('../chartPdf.js', import.meta.url), 'utf8'), ctx);
const { pageBreaks, pictureScale } = ctx.ChartPdf;
const breaks = (...a) => JSON.parse(JSON.stringify(pageBreaks(...a)));

test('a chart that fits is one page', () => {
  assert.deepEqual(breaks(900, 1000, [0, 300, 600]), [[0, 900]]);
  assert.deepEqual(breaks(1000, 1000, [0, 300]), [[0, 1000]]);
});

test('a page ends where a row begins, never inside one', () => {
  const rows = Array.from({ length: 30 }, (_, i) => i * 90);
  const pages = breaks(2700, 1000, rows);
  assert.deepEqual(pages, [
    [0, 990],
    [990, 1980],
    [1980, 2700],
  ]);
});

test('the pages cover everything, whatever the rows are', () => {
  for (const rows of [[], [0], [5000], [0, 10, 20, 1500, 1501, 2990]]) {
    const pages = breaks(3000, 700, rows);
    assert.equal(pages[0][0], 0);
    assert.equal(pages.at(-1)[1], 3000);
    pages.forEach(([a, b], i) => {
      assert.ok(b > a && b - a <= 700, JSON.stringify(pages));
      if (i) assert.equal(a, pages[i - 1][1]);
    });
  }
});

test('a block taller than a page is cut rather than skipped', () => {
  assert.deepEqual(breaks(2500, 1000, [0, 100, 2400]), [
    [0, 100],
    [100, 1100],
    [1100, 2100],
    [2100, 2500],
  ]);
});

test('the picture is sharp from a phone and stays inside the iOS canvas limit', () => {
  assert.ok(357 * pictureScale(357, 800) >= 1590);
  assert.equal(pictureScale(900, 1200), 2);
  for (const [w, h] of [
    [357, 2700],
    [357, 12000],
    [1100, 30000],
  ]) {
    const k = pictureScale(w, h);
    assert.ok(w * k * h * k <= 16_700_000 || k === 0.5, `${w}×${h} at ${k}`);
  }
});

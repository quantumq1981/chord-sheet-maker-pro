// Print size: bigger type on paper only, rows never split across pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const settings = readFileSync(new URL('../settings.js', import.meta.url), 'utf8');

test('print size map and default', () => {
  assert.match(settings, /PRINT_SCALE_MAP = \{ normal: 1, large: 1\.3, stage: 1\.6 \}/);
  assert.match(settings, /printSize: 'normal'/);
  assert.match(settings, /--fb-print-scale/);
});

test('print CSS scales the sheet, except while Fit on one page runs', () => {
  assert.match(
    html,
    /body:not\(\.printFitting\) \.sheet\{ --fb-font-scale:calc\(var\(--fb-font-scale-base, 1\) \* var\(--fb-print-scale, 1\)\)/
  );
  assert.match(html, /document\.body\.classList\.add\('printFitting'\)/);
});

test('a row of bars is inline-level in print, so WebKit never splits it', () => {
  assert.match(
    html,
    /\.barlineRow\{ break-inside:avoid; page-break-inside:avoid; display:inline-grid !important;/
  );
});

test('both pickers exist and stay in step', () => {
  for (const id of ['setPrintSize', 'sharePrintSize']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /fbSettings\.printSize = size\.value;/);
  assert.match(html, /fbSettings\.printSize = e\.target\.value;/);
});

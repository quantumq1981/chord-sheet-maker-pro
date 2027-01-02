/*
 * barGrid.test.mjs — fake-book bar column widths.
 *
 * The bug these guard: every bar got `minmax(0, 1fr)`, so a bar holding three
 * chords was allotted exactly as much room as a bar holding one — and because
 * bar content is `white-space:nowrap`, the extra chords did not wrap or shrink,
 * they printed on top of the next bar. On a real Steely Dan "Peg" chart the bar
 * `D7#9_C6/9_G7sus4` ran into the following `E7#9`, rendering as `G7sus4E7#9`.
 *
 * Three properties fix it, and all are tested here:
 *   1. a min-content floor, so a bar can never be narrower than its chords
 *   2. weights, so a dense bar claims more of the row's free space
 *   3. groups of two bars, so a row too dense for the page breaks 2 + 2
 *      instead of running off the right edge (33 of 46 rows of "Room 335" did
 *      on a phone)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8');

/*
 * renderer.js touches browser globals at load, so evaluate just the pure
 * row helpers alongside the real bar parser — the point is to drive genuine
 * `parseBarStructures` output, not a hand-built stand-in of it.
 */
function load() {
  const ctx = {
    window: {},
    console,
    module: { exports: {} },
    fbSettings: { barsPerRow: 4, chordAlign: 'left', includeLyrics: true },
  };
  vm.createContext(ctx);
  for (const f of [
    'chordGrammar.js',
    'utils.js',
    'chordTheory.js',
    'chordProcessing.js',
    'csmpnParser.js',
  ]) {
    vm.runInContext(read(f), ctx);
  }
  const src = read('renderer.js');
  const from = src.indexOf('function barGridWeight');
  const to = src.indexOf('// ── Hybrid Rhythm Guitar Chart');
  assert.ok(from > -1 && to > from, 'row helpers not found in renderer.js');
  vm.runInContext('let _rbPendingTimeSig = null;', ctx);
  vm.runInContext(src.slice(from, to), ctx);
  return ctx;
}

const ctx = load();
const { barGridWeight, groupRowBars, groupFlexStyle, renderBars } = ctx;
const { tokenizeBars, parseBarStructures } = ctx;
const barsOf = (csmpn) => Array.from(parseBarStructures(tokenizeBars(csmpn)));

// ── Weights ──────────────────────────────────────────────────────────────────

test('a bar claims space in proportion to the chords it holds', () => {
  assert.equal(barGridWeight({ token: 'C9' }), 1);
  assert.equal(barGridWeight({ token: 'D7_D7#9' }), 2);
  assert.equal(barGridWeight({ token: 'D7#9_C6/9_G7sus4' }), 3);
});

test('weight is capped so one dense bar cannot starve the rest of the row', () => {
  // The min-content floor already guarantees it cannot collide, so there is no
  // need to let a six-chord bar take six times its neighbours' width.
  assert.equal(barGridWeight({ token: 'A_B_C_D_E_F' }), 4);
});

test('padding bars and empty tokens still occupy a full share', () => {
  // renderBars pads short rows with `{ token: '' }`; a 0 or NaN weight there
  // would make the flex shorthand invalid.
  for (const empty of [{ token: '' }, { token: '   ' }, {}, null, undefined, '']) {
    assert.equal(barGridWeight(empty), 1);
  }
});

test('weight accepts a plain string bar, as renderMeasure does', () => {
  assert.equal(barGridWeight('D7_D7#9'), 2);
  assert.equal(barGridWeight('C9'), 1);
});

test('a bracketed group counts its chords, not the brackets', () => {
  // chordsheet.com `[A B_C]` is ONE bar holding three chords.
  assert.equal(barGridWeight({ token: '[A B_C]' }), 3);
});

// ── Where a row may break ────────────────────────────────────────────────────

const shape = (bars) => Array.from(groupRowBars(bars), (g) => g.bars.length).join('+');
const pad = { token: '', pad: true };

test('a four-bar row can break in the middle, never after one bar', () => {
  assert.equal(shape(barsOf('C | G | Am | F')), '2+2');
  assert.equal(shape(barsOf('C | G | Am')), '2+1');
  assert.equal(shape(barsOf('C | G | Am | F | C | G')), '2+2+2');
});

test('groups cover the row in order, whatever is in it', () => {
  const row = barsOf('C | A_B_C_D_E_F | G | Am | F');
  const groups = Array.from(groupRowBars(row));
  assert.deepEqual(
    groups.flatMap((g) => Array.from(g.bars)),
    row
  );
  let at = 0;
  for (const g of groups) {
    assert.equal(g.start, at);
    at += g.bars.length;
  }
});

test('a bar with more chords than a phone line holds stands alone and may wrap', () => {
  const row = barsOf('Dm9_C/E_F_F#dim7 | Gsus4 | G#m11_C#13_F#m11_B13_Em11_A13 | G7');
  const groups = Array.from(groupRowBars(row));
  assert.deepEqual(
    groups.map((g) => [g.bars.length, g.crowded]),
    [
      [2, false],
      [1, true],
      [1, false],
    ]
  );
  assert.match(groupFlexStyle(groups[1], row, false), /^flex:4 1 max-content$/);
});

test('only a group of nothing but padding counts as padding', () => {
  const pads = (row) => Array.from(groupRowBars(row), (g) => g.pad);
  assert.deepEqual(pads([...barsOf('C | G'), pad, pad]), [false, true]);
  assert.deepEqual(pads([...barsOf('C | G | Am'), pad]), [false, false]);
});

// ── How the groups share a row ───────────────────────────────────────────────

test('the real colliding row from the Peg chart gets proportional groups and bars', () => {
  const row = barsOf('D7#9_C6/9_G7sus4 | E7#9 | C9 | D7_D7#9');
  const css = Array.from(groupRowBars(row), (g) => groupFlexStyle(g, row, false));
  assert.deepEqual(css, ['flex:4 1 42px', 'flex:3 1 42px']);
  const html = renderBars(tokenizeBars('D7#9_C6/9_G7sus4 | E7#9 | C9 | D7_D7#9'), 0, false);
  assert.deepEqual(
    [...html.matchAll(/class="measure" style="flex:(\d) 1 0px"/g)].map((m) => m[1]),
    ['3', '1', '1', '2'],
    'the three-chord bar must claim three shares, the two-chord bar two'
  );
});

test('padding takes no room of its own, and the real bars keep their share', () => {
  const row = [...barsOf('C | G'), pad, pad];
  const [real, empty] = Array.from(groupRowBars(row), (g) => groupFlexStyle(g, row, true));
  // 14px of basis against the group's -14px margin: it can never cause a break.
  assert.equal(empty, 'flex:2 1 14px');
  assert.equal(real, 'flex:2 1 42px;max-width:calc(42px + (100% - 56px) * 0.5)');
});

test('every group opens with a barline, drawn only where it can lie unseen on the last', () => {
  const lines = (csmpn) =>
    [...renderBars(tokenizeBars(csmpn), 0, false).matchAll(/class="barline ([\w-]+)"/g)].map(
      (m) => m[1]
    );
  // 4 bars: 5 barlines + the second group's own opening one.
  assert.deepEqual(lines('C | G | Am | F'), Array(6).fill('single'));
  // After a double barline a single one would show as a third stroke.
  assert.deepEqual(lines('C | G || Am | F'), [
    'single',
    'single',
    'double',
    'hidden',
    'single',
    'single',
  ]);
});

test('an ending bracket carries over a break: one label, no gap, open at the end', () => {
  const html = renderBars(tokenizeBars('|: C | 1. G | Am | F :|'), 0, false);
  assert.deepEqual(
    [...html.matchAll(/class="(endingBracket[^"]*)"/g)].map((m) => m[1]),
    ['endingBracket continues', 'endingBracket continued continues', 'endingBracket continued']
  );
  assert.equal((html.match(/class="endingLabel"/g) || []).length, 1);
});

// ── The CSS that has to agree with it ────────────────────────────────────────

const rule = (html, sel) => {
  const at = html.indexOf(`\n  ${sel}{`);
  assert.ok(at > -1, `no rule for ${sel}`);
  return html.slice(at, html.indexOf('}', at));
};

test('rows wrap, and bars and groups are never narrower than their chords', () => {
  const html = read('index.html');
  assert.match(rule(html, '.barlineRow'), /flex-wrap:wrap/);
  assert.match(rule(html, '.barGroup'), /min-width:min-content/);
  assert.match(rule(html, '.measure'), /min-width:min-content/);
  assert.match(rule(html, '.barGroup.isCrowded .beats'), /flex-wrap:wrap/);
});

test('only wide screens hold a row on one line, never a phone, tablet, export or print', () => {
  const html = read('index.html');
  const at = html.indexOf('.barlineRow{ flex-wrap:nowrap; }');
  assert.ok(at > -1);
  assert.equal(html.indexOf('flex-wrap:nowrap', at + 40), -1);
  assert.match(
    html.slice(at - 120, at),
    /@media screen and \(min-width: 980px\)\{\s*body:not\(\.exporting\) $/
  );
  assert.ok(!/\.barlineRow[^{}]*\{[^}]*grid-template-columns/.test(html));
});

test('small-screen chart scaling yields to export so the PDF keeps full-size type', () => {
  const html = read('index.html');
  const scaled =
    html.match(/body:not\(\.exporting\) \.sheet,\s*\.sheet\.realbook\{[^}]*--fb-font-scale/g) || [];
  assert.equal(
    scaled.length,
    2,
    'expected the tablet and phone scale rules, scoped to :not(.exporting)'
  );
});

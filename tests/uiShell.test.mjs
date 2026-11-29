/*
 * uiShell.test.mjs — contract guards for the workflow shell: the family's four
 * places Open · Chart · Perform · Library (internal ids capture / prepare /
 * perform / library — docs/FAMILY-DESIGN.md).
 *
 * The shell is browser-only glue (visibility + a router), so it cannot be
 * behaviourally tested here. What CAN be checked is the contract the glue
 * depends on, and every item below is a way it has silently broken before or
 * could:
 *
 *   - a data-stage-item naming a stage the router doesn't know → the element
 *     disappears from every stage, because the CSS rule only ever hides
 *   - the nav rendered after the inline <script> that wires it → zero listeners
 *   - a reference left behind to the removed User/Power switch → TypeError on
 *     load, which on this app means a blank page
 *   - ui.css missing from the deploy copy list → 404 in production only
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');

const html = read('index.html');
const css = read('ui.css');
const ci = read('.github/workflows/ci.yml');

const STAGES = ['capture', 'prepare', 'perform', 'library'];
// Library has no Advanced tools: Setlists is reachable from it directly.
const ADVANCED_STAGES = ['capture', 'prepare', 'perform'];

// ── Nav ──────────────────────────────────────────────────────────────────────

test('stage nav renders exactly the four known places', () => {
  const navStages = [...html.matchAll(/<button[^>]*\bdata-stage="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(navStages, STAGES);
});

test('stage nav precedes the inline script that wires it', () => {
  const navAt = html.indexOf('class="stageNav"');
  // The inline app script is the first <script> with no src attribute.
  const scriptAt = html.search(/<script>\s*\n\/\* =+\s*\n\s*Core constants/);
  assert.ok(navAt > 0, 'nav markup present');
  assert.ok(scriptAt > 0, 'inline app script found');
  assert.ok(
    navAt < scriptAt,
    'nav must be parsed before the script that queries it, or it gets no listeners'
  );
});

// ── Stage membership ─────────────────────────────────────────────────────────

test('every data-stage-item names only known stages', () => {
  const values = [...html.matchAll(/data-stage-item="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(values.length > 0, 'at least one element is stage-scoped');
  for (const v of values) {
    for (const s of v.trim().split(/\s+/)) {
      assert.ok(STAGES.includes(s), `unknown stage "${s}" in data-stage-item="${v}"`);
    }
  }
});

test('each stage owns at least one element', () => {
  const values = [...html.matchAll(/data-stage-item="([^"]+)"/g)].map((m) => m[1]).join(' ');
  for (const s of STAGES) {
    assert.ok(values.includes(s), `no element assigned to "${s}"`);
  }
});

test('the chart itself is never stage-scoped', () => {
  // .grid holds the source textarea + preview. Hiding it in any stage would make
  // the app look broken, so it must stay chrome.
  const grid = html.match(/<div class="grid"[^>]*>/);
  assert.ok(grid, '.grid present');
  assert.ok(!grid[0].includes('data-stage-item'), '.grid must remain visible in every stage');
});

// ── CSS contract ─────────────────────────────────────────────────────────────

test('stage rules only hide — they never assign a display value', () => {
  // Forcing a display value on show would flatten flex/grid/inline-flex elements
  // back to block. So every `display` inside a [data-stage-item] rule must be none.
  const rules = [...css.matchAll(/\[data-stage-item[^{]*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(rules.length > 0, 'found stage-item rules');
  for (const body of rules) {
    for (const [, value] of body.matchAll(/display:\s*([a-z-]+)/g)) {
      assert.ok(
        value === 'none' || value === 'revert',
        `stage rule sets display:${value} — only none (hide) and revert (print) are allowed`
      );
    }
  }
});

test('every stage has a hide rule', () => {
  for (const s of STAGES) {
    assert.ok(
      css.includes(`body[data-stage='${s}'] [data-stage-item]:not([data-stage-item~='${s}'])`),
      `missing hide rule for ${s}`
    );
  }
});

test('print media un-hides stage content so printing is never stage-dependent', () => {
  const print = css.slice(css.indexOf('@media print'));
  assert.ok(print.includes('display: revert !important'), 'print restores hidden stage items');
  assert.ok(print.includes('.stageNav'), 'nav is hidden in print');
});

// ── The retired User/Power switch ────────────────────────────────────────────

test('no reference survives to the removed mode switch', () => {
  for (const dead of ['modeSwitch', 'labelUser', 'labelPower', 'mode-knob', 'mode-toggle-label']) {
    assert.ok(!html.includes(dead), `stale reference to ${dead}`);
  }
});

test('the Advanced control exists and applyAppMode drives it', () => {
  assert.ok(html.includes('id="btnAdvanced"'), 'Advanced button present');
  assert.ok(html.includes('id="advLabel"'), 'Advanced label present');
  const fn = html.slice(
    html.indexOf('function applyAppMode'),
    html.indexOf('function loadAppMode')
  );
  assert.ok(fn.includes("getElementById('btnAdvanced')"), 'applyAppMode updates the new control');
  assert.ok(fn.includes('power-mode'), 'still drives the body class the .power-only rules use');
});

// ── Per-stage disclosure ─────────────────────────────────────────────────────

test('the Advanced choice is stored per stage, and applyStage re-reads it', () => {
  const apply = html.slice(
    html.indexOf('function applyAppMode'),
    html.indexOf('function loadAppMode')
  );
  assert.ok(
    apply.includes('modeKey(currentStage())'),
    'applyAppMode must write the stage-scoped key, not one global mode'
  );

  const stage = html.slice(html.indexOf('function applyStage'), html.indexOf('function loadStage'));
  assert.ok(
    stage.includes('applyAppMode(loadAppMode())'),
    'switching stage must re-apply that stage’s Advanced state'
  );
  // The lookup keys off data-stage, so the attribute has to be set first.
  assert.ok(
    stage.indexOf("setAttribute('data-stage'") < stage.indexOf('applyAppMode'),
    'data-stage must be set before the mode is re-read'
  );
});

test('a pre-split saved mode still applies', () => {
  const fn = html.slice(
    html.indexOf('function loadAppMode'),
    html.indexOf('function switchToMode')
  );
  assert.ok(fn.includes('MODE_KEY_LEGACY'), 'loadAppMode falls back to the legacy global key');
});

test('the per-stage mode keys are backed up', () => {
  const backup = read('backupRestore.js');
  for (const s of STAGES) {
    assert.ok(backup.includes(`'csmpn_appMode:${s}'`), `csmpn_appMode:${s} missing from backup`);
  }
  assert.ok(backup.includes("'csmpn_stage'"), 'the active stage is backed up too');
});

// ── Advanced tools are split across the stages ───────────────────────────────

test('the advanced tools row is chrome, and each of its groups picks a stage', () => {
  const row = html.slice(
    html.indexOf('toolbar-row toolbar-row--tools'),
    html.indexOf('<div class="tips">')
  );
  const rowTag = row.slice(0, row.indexOf('>'));
  assert.ok(
    !rowTag.includes('data-stage-item'),
    'the row must not be stage-scoped — its groups are, so every stage keeps a tools row'
  );

  const groups = [...row.matchAll(/<div class="toolbar-group"([^>]*)>/g)].map((m) => m[1]);
  assert.ok(groups.length >= ADVANCED_STAGES.length, 'one advanced group per stage');
  for (const g of groups) {
    assert.ok(g.includes('data-stage-item'), 'every advanced group declares its stage');
  }
  const owned = groups.join(' ');
  for (const s of ADVANCED_STAGES) {
    assert.ok(owned.includes(s), `no advanced tools assigned to "${s}"`);
  }
});

test('pure fake book export is a first-stage output, not an advanced one', () => {
  // Fake book is the app's headline output: it sits in the Share sheet's
  // "For notation apps" group, never behind Advanced or the folded section.
  const row = html.slice(
    html.indexOf('toolbar-row toolbar-row--tools'),
    html.indexOf('<div class="shareTargets"')
  );
  assert.ok(!row.includes('btnExportFakeBook'), 'fake book export must not sit behind Advanced');
  const folded = html.slice(
    html.indexOf('<details class="shareGroup shareAdvanced">'),
    html.indexOf('</details>', html.indexOf('<details class="shareGroup shareAdvanced">'))
  );
  assert.ok(!folded.includes('btnExportFakeBook'), 'not in the folded Advanced rows either');
  assert.match(html, /data-share="btnExportFakeBook"/);
  assert.ok(html.includes('id="btnExportFakeBook"'), 'the button still exists');
});

// ── Stage headings ───────────────────────────────────────────────────────────

test('every stage has a heading, and only its own', () => {
  const heads = [...html.matchAll(/<div class="stageHead" data-stage-item="([a-z]+)">/g)].map(
    (m) => m[1]
  );
  assert.deepEqual(heads, STAGES, 'one heading per stage, in workflow order');
});

test('body.power-mode remains the gate for existing .power-only elements', () => {
  assert.ok(html.includes('body.user-mode .power-only'), 'the power-only rule is untouched');
  assert.ok(html.match(/class="[^"]*power-only/), 'power-only elements still exist');
});

// ── Deploy ───────────────────────────────────────────────────────────────────

test('ui.css ships — it is in the deploy copy list', () => {
  assert.ok(/cp [^\n]*\bui\.css\b/s.test(ci.replace(/\\\n/g, ' ')), 'ui.css in the cp step');
});

// ── Notation from an import ──────────────────────────────────────────────────

// A call is file-backed when its argument is a bare variable — `importMXL(buf)`,
// `importMusicXML(text)`. The two that are not: the handoff path reads a field off
// an envelope (`f.musicxml`) and the self-test passes a literal, and neither has a
// file's bytes to keep.
const FILE_BACKED_IMPORT =
  /\b(?:await\s+)?(?:importMusicXML|importMXL)\(\s*([A-Za-z_$][\w$]*)\s*\)/g;

test('every file-backed MusicXML import remembers its bytes', () => {
  // A counting invariant, not a style rule. The stashing used to be written out
  // per branch, and the third MusicXML handler was missed — so a file imported
  // from the Import menu got a chart with no notation while the same file on the
  // main input worked. Any new importer added without the call trips this.
  const importers = [...html.matchAll(FILE_BACKED_IMPORT)];
  const remembers = (html.match(/\brememberScoreBytes\(/g) || []).length - 1; // −1: the definition
  assert.ok(importers.length > 0, 'file-backed MusicXML importers found');
  assert.equal(
    remembers,
    importers.length,
    `${importers.length} file-backed MusicXML import(s) but ${remembers} remember bytes`
  );
});

test('the bytes are remembered in the same import branch as the import itself', () => {
  // Counting alone would pass if a handler stashed twice and another not at all.
  // Every import branch closes with updateDiagnosticsPanel(), so that bounds it.
  for (const m of html.matchAll(FILE_BACKED_IMPORT)) {
    const end = html.indexOf('updateDiagnosticsPanel();', m.index);
    const branch = html.slice(Math.max(0, m.index - 400), end < 0 ? m.index + 400 : end);
    assert.ok(
      branch.includes('rememberScoreBytes('),
      `${m[0]} has no rememberScoreBytes() in its branch`
    );
  }
});

test('rememberScoreBytes is defined before the handlers that call it', () => {
  const def = html.indexOf('function rememberScoreBytes');
  assert.ok(def > 0, 'the helper exists');
  const firstCall = html.indexOf('rememberScoreBytes(', def + 40);
  assert.ok(firstCall > def, 'every call comes after the definition');
});

test('Tab View offers itself for MusicXML, not just Guitar Pro and Power Tab', () => {
  assert.match(html, /Import a Guitar Pro, Power Tab or MusicXML file first/);
  assert.match(html, /title="View Guitar Pro, Power Tab or MusicXML notation"/);
});

// ── Phase 2: chart first, the family's four places ───────────────────────────

const inlineScriptAt = () => html.search(/<script>\s*\n\/\* =+\s*\n\s*Core constants/);
const uiCssScreenSmall = () => css.slice(css.indexOf('@media screen and (max-width: 999px)'));

test('the places read Open · Chart · Perform · Library', () => {
  const nav = html.slice(html.indexOf('class="stageNav"'), html.indexOf('</nav>'));
  const labels = [...nav.matchAll(/class="stageLabel">([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(labels, ['Open', 'Chart', 'Perform', 'Library']);
  assert.ok(!/&#\d+;<\/span><span class="stageLabel"/.test(nav), 'nav icons are SVG, not glyphs');
});

test('Library holds Save, Load and a Setlists button that needs no Advanced', () => {
  const lib = html.slice(html.indexOf('data-stage-item="library">\n          <button'));
  const group = lib.slice(0, lib.indexOf('</div>'));
  for (const id of ['btnSave', 'btnLoad', 'btnLibrarySetlists']) {
    assert.ok(group.includes(`id="${id}"`), `${id} sits in the Library group`);
  }
  assert.ok(
    !/id="setlistPanel"[^>]*power-only/.test(html),
    'the setlist panel opens without Advanced'
  );
  assert.match(
    html,
    /btnLibrarySetlists'\)\.addEventListener\('click'[\s\S]{0,120}btnSetlist'\)\.click\(\)/
  );
});

test('the Edit ⇄ Chart switch sits above the chart and opens on Chart', () => {
  const sw = html.indexOf('class="viewSwitch"');
  assert.ok(sw > 0 && sw < html.indexOf('<div class="grid">'), 'switch precedes the grid');
  const markup = html.slice(sw, html.indexOf('</div>', sw));
  assert.match(markup, /data-view="chart" aria-selected="true"/);
  assert.match(markup, /data-view="edit" aria-selected="false"/);
  assert.match(html, /applyView\('chart'\);/);
});

test('the Edit view can never hide the chart from a PDF/PNG capture or print', () => {
  const small = uiCssScreenSmall();
  assert.ok(
    css.includes('@media screen and (max-width: 999px)'),
    'the switch rules are screen-only'
  );
  assert.match(
    small,
    /body\[data-stage='prepare'\]\[data-view='edit'\]:not\(\.exporting\) \.previewWrap/
  );
});

test('the switch and its hiding rules apply only in the Chart place', () => {
  const small = uiCssScreenSmall();
  assert.match(
    small,
    /body:not\(\[data-stage='prepare'\]\) \.viewSwitch \{\s*display: none !important;/
  );
  assert.doesNotMatch(
    small,
    /(^|[^\]])\s*body\[data-view=/m,
    'every data-view rule is scoped to the Chart place'
  );
  assert.match(
    small,
    /\.viewSwitch \{\s*position: sticky;/,
    'the switch stays reachable while scrolling'
  );
});

test('the switch stays under the finger and a new place opens at its top', () => {
  assert.match(
    html,
    /applyView\(b\.dataset\.view\);\s*var shift = sw\.getBoundingClientRect\(\)\.top - before;\s*if \(shift\) window\.scrollBy\(0, shift\);/
  );
  assert.match(
    html,
    /applyStage\(b\.dataset\.stage\);\s*\/\/[^\n]*\n\s*if \(changed\) window\.scrollTo\(0, 0\);/
  );
});

test('closed pop-ups are hidden from VoiceOver and the keyboard, not only the eye', () => {
  for (const id of ['feature-modal', 'pin-modal']) {
    const at = html.indexOf('  #' + id + '{');
    assert.ok(at > 0, id);
    const block = html.slice(at, html.indexOf('}', html.indexOf('.visible{', at)));
    assert.match(block, /visibility:hidden;/, id + ' closed');
    assert.match(block, /\.visible\{[\s\S]*visibility:visible;/, id + ' open');
  }
});

test('the mini player is a Chart-place control wired to the toolbar buttons', () => {
  const at = html.indexOf('id="miniPlayer"');
  assert.ok(at > 0 && at < inlineScriptAt(), 'mini player markup is parsed before its wiring');
  assert.match(html, /class="miniPlayer" id="miniPlayer" data-stage-item="prepare"/);
  const wiring = html.slice(
    html.indexOf('// ── Mini player'),
    html.indexOf('// ── Mini player') + 2200
  );
  for (const id of ['btnTransposeDown', 'btnTransposeUp']) {
    assert.ok(
      wiring.includes(`getElementById('${id}').click()`),
      `mini ${id} clicks the toolbar button`
    );
  }
  assert.ok(wiring.includes('btnPlay.click()'), 'mini Play clicks the toolbar Play');
  assert.ok(wiring.includes('MutationObserver(syncPlay)'), 'mini Play mirrors the toolbar state');
});

test('the toolbar copies of transpose and Play hide only where the mini player shows', () => {
  assert.equal((html.match(/class="toolbar-group mini-dup"/g) || []).length, 2);
  assert.ok(uiCssScreenSmall().includes('.toolbar-group.mini-dup'), 'hidden only under 1000px');
  const before = css.slice(0, css.indexOf('@media screen and (max-width: 999px)'));
  assert.ok(!before.includes('mini-dup'), 'no rule hides them on wide screens');
});

test('the mini player and the switch never print', () => {
  const print = css.slice(css.indexOf('@media print'));
  assert.ok(print.includes('#miniPlayer'), 'the id outranks the print revert rule');
  assert.ok(
    html.includes(
      '#btnPrintFloat, #shareSheet, .viewSwitch, .miniPlayer, .songChips { display:none !important; }'
    )
  );
});

test('a chart handed over from another family app lands on Chart', () => {
  const fn = html.slice(
    html.indexOf('(function consumeCsmHandoff'),
    html.indexOf("localStorage.getItem('csm:handoff:v1')")
  );
  assert.ok(fn.includes("applyStage('prepare')"));
});

// ── Share sheet (phase 4) ────────────────────────────────────────────────────

test('one Share button, in the Chart and Perform places', () => {
  assert.match(
    html,
    /<div class="toolbar-group" data-stage-item="prepare perform">\s*<button class="accent cta" id="btnShare" aria-haspopup="dialog"/
  );
  assert.equal((html.match(/id="btnShare"/g) || []).length, 1);
});

test('the Share sheet keeps the family row order', () => {
  const sheet = html.slice(html.indexOf('<dialog class="shareSheet"'), html.indexOf('</dialog>'));
  const order = [...sheet.matchAll(/data-share="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, [
    'btnPrint',
    'btnDownloadPdf',
    'btnPng',
    'btnCopy',
    'btnSetlistAdd',
    'btnExportMusicXml',
    'btnExportFakeBook',
    'btnExportChordPro',
    'btnExportSvg',
  ]);
  const heads = [...sheet.matchAll(/<h3[^>]*>([^<]+)<\/h3>|<summary>([^<]+)<\/summary>/g)].map(
    (m) => m[1] || m[2]
  );
  assert.deepEqual(heads, ['Quick', 'For notation apps', 'As text', 'Advanced']);
  assert.match(sheet, /class="shareRow shareMain" data-share="btnPrint"/);
  assert.match(sheet, /id="shareFitPage"/);
});

test('every Share row drives an existing export button, unchanged', () => {
  const sheet = html.slice(html.indexOf('<dialog class="shareSheet"'), html.indexOf('</dialog>'));
  const targets = html.slice(html.indexOf('<div class="shareTargets" hidden>'));
  for (const [, id] of sheet.matchAll(/data-share="([^"]+)"/g)) {
    assert.ok(html.includes('id="' + id + '"'), id + ' exists');
    if (id !== 'btnSetlistAdd')
      assert.ok(
        targets.slice(0, targets.indexOf('</div>')).includes('id="' + id + '"'),
        id + ' kept in .shareTargets'
      );
  }
  for (const id of [
    'btnPrint',
    'btnDownloadPdf',
    'btnPng',
    'btnCopy',
    'btnExportFakeBook',
    'btnExportChordPro',
    'btnExportMusicXml',
    'btnExportSvg',
  ])
    assert.match(html, new RegExp("getElementById\\('" + id + "'\\)\\.addEventListener\\('click'"));
});

test('a Share row closes the sheet, then fires its export in the same tap', () => {
  assert.match(
    html,
    /const target = document\.getElementById\(row\.dataset\.share\);\s*closeSheet\(\);\s*if \(target\) target\.click\(\);/
  );
  assert.match(
    html,
    /fbSettings\.printFit = fit\.checked \? 'onepage' : 'off';\s*saveFBSettings\(\);/
  );
});

test('the floating button opens the Share sheet and follows the Share button', () => {
  const fn = html.slice(
    html.indexOf('// Floating Share button'),
    html.indexOf('// Floating Share button') + 900
  );
  assert.match(fn, /getElementById\('btnShare'\)/);
  assert.match(fn, /window\.openShareSheet\(\)/);
  assert.match(
    html,
    /id="btnPrintFloat" data-stage-item="perform" title="Share" aria-label="Share"/
  );
});

// ── Song details as chips (Phase 3) ─────────────────────────────────────────

test('the song-details form is gone: the chart text is the only copy', () => {
  assert.doesNotMatch(
    html,
    /id="hdr(Title|Composer|Key|Time|Tempo|Style)"/,
    'no header form inputs'
  );
  assert.doesNotMatch(
    html,
    /\bhdr\.(title|composer|key|time|tempo|style)\b/,
    'no reader of the old form'
  );
  assert.doesNotMatch(html, /function applyHeaderToText/, 'no form → text mirror');
  const pipe = read('importPipeline.js');
  assert.doesNotMatch(pipe, /getElementById\('hdr/, 'importPipeline writes no form fields');
  assert.doesNotMatch(
    pipe,
    /readHeaderInputs\(\)/,
    'importPipeline must use extractHeaderFromText’s return value: readHeaderInputs reads the previous chart'
  );
});

test('song-detail chips sit above the chart and load before the app script', () => {
  const chipsAt = html.indexOf('id="songChips"');
  const previewAt = html.indexOf('id="preview"');
  const wrapAt = html.indexOf('class="previewWrap"');
  assert.ok(chipsAt > wrapAt && chipsAt < previewAt, 'chips inside .previewWrap, before #preview');
  const modAt = html.indexOf('<script src="songDetails.js"></script>');
  const scriptAt = html.search(/<script>\s*\n\/\* =+\s*\n\s*Core constants/);
  assert.ok(modAt > 0 && modAt < scriptAt, 'songDetails.js loads before the inline script');
  assert.match(
    html,
    /SD\.setSongDetail\(sourceEl\.value, field, input\.value\)/,
    'an edit writes the chart text'
  );
  assert.match(
    html,
    /dispatchEvent\(new Event\('input'/,
    'an edit fires the same input event as typing'
  );
});

test('song-detail chips are screen-only and shipped', () => {
  const printBlock = css.slice(css.indexOf('@media print'));
  assert.match(printBlock, /\.songChips\s*\{/, 'hidden in print');
  assert.match(
    css,
    /body\.exporting \.songChips\s*\{\s*display:\s*none !important/,
    'hidden during PDF/PNG capture'
  );
  assert.match(read('sw.js'), /'\.\/songDetails\.js'/, 'precached for offline');
  assert.match(ci, /songDetails\.js/, 'checked + copied by CI');
});

test('chips update in place, so a pressed chip survives the open one saving', () => {
  const glue = html.slice(html.indexOf('// Song-detail chips (UI redesign Phase 3)'));
  const end = glue.indexOf('})();');
  const iife = glue.slice(0, end);
  assert.doesNotMatch(iife, /box\.innerHTML\s*=/, 'never replace every chip at once');
  assert.match(
    iife,
    /addEventListener\('mousedown', function\(e\)\{\s*if \(editing && e\.target\.closest\('button\[data-field\]'\)\) e\.preventDefault\(\);/,
    'a press on another chip keeps focus in the open field until the click'
  );
  assert.match(iife, /if \(commitEditing\) commitEditing\(\);\s*start\(b\.dataset\.field\);/);
});

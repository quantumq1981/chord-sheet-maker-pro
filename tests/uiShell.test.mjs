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
 *   - ui.css missing from the site list → 404 in production only
 */
import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { siteFiles } from '../scripts/assemble.mjs';

const root = new URL('..', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');

const html = read('index.html');
const css = read('ui.css');
const ships = (f) => assert.ok(siteFiles().includes(f), f + ' ships');

const STAGES = ['capture', 'prepare', 'perform', 'library'];

// ── Nav ──────────────────────────────────────────────────────────────────────

test('stage nav renders exactly the four known places', () => {
  const navStages = [...html.matchAll(/<button[^>]*\bdata-stage="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(navStages, STAGES);
});

test('stage nav precedes the inline script that wires it', () => {
  const navAt = html.indexOf('class="stageNav bmp-nav"');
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

// ── Phase 5: Advanced and the PIN are retired; everything is in Tools ────────

test('Advanced, the power-mode PIN and power-only are gone', () => {
  for (const dead of [
    'id="btnAdvanced"',
    'id="advLabel"',
    'function applyAppMode',
    'function loadAppMode',
    'function switchToMode',
    'id="pin-modal"',
    'function loadPowerPin',
    'function openPinModal',
    'id="btnSetPin"',
    'power-only',
    'body.user-mode',
    'toolbar-row--tools',
  ]) {
    assert.ok(!html.includes(dead), `stale: ${dead}`);
  }
  assert.ok(!css.includes('.advToggle'), 'no Advanced styles left in ui.css');
  const stage = html.slice(html.indexOf('function applyStage'), html.indexOf('function loadStage'));
  assert.ok(!stage.includes('AppMode'), 'changing place no longer re-reads a mode');
});

test('the leftover PIN and mode keys are cleared once, and no longer backed up', () => {
  const clear = html.slice(html.indexOf('Advanced and the power-mode PIN were retired'));
  for (const k of ['csmpn_powerPin', 'csmpn_appMode', 'csmpn_appMode:prepare']) {
    assert.ok(clear.slice(0, 900).includes(`'${k}'`), `${k} cleared on load`);
  }
  for (const f of ['backupRestore.js', 'offlineStore.js']) {
    assert.ok(!read(f).includes("'csmpn_appMode"), `${f} no longer lists the mode keys`);
  }
  assert.ok(
    read('backupRestore.js').includes("'csmpn_stage'"),
    'the active place is still backed up'
  );
});

// The approved grouping (owner, 2026-11-29). Each row: [data-tool, visible name].
const TOOL_GROUPS = [
  [
    'Practice',
    [
      ['btnPerfLyrics', 'Perform Lyrics'],
      ['btnRefAudio', 'Play-Along'],
      ['btnRoadMap', 'Road Map'],
      ['btnTuner', 'Tuner'],
      ['btnAbcEditor', 'Tune Trainer'],
    ],
  ],
  [
    'Notation editors',
    [
      ['btnCsmlEditor', 'ChordSlashML'],
      ['btnAbcEditor', 'ABC notation'],
      ['btnGpNotation', 'Tab View'],
    ],
  ],
  [
    'Arrange &amp; convert',
    [
      ['btnBrassSection', 'Brass Section'],
      ['btnRealBookLayout', 'Real Book layout'],
      ['btnSettings', 'Scaffold rhythm'],
      ['btnConvertChordMark', 'ChordMark to chart'],
    ],
  ],
  [
    'In the other apps',
    [
      ['btnDecodeTab', 'Read a tab with Tab Translator Pro ↗'],
      ['btnLinkRecording', 'Link a recording with Tab Translator Pro ↗'],
      ['btnEditInLab', 'Edit a tab in Chord Sheet Maker ↗'],
    ],
  ],
  ['Last import', [['btnDiagnostics', 'Import Details']]],
  [
    'App',
    [
      ['btnTheme', 'Stage theme'],
      ['btnAbout', 'About'],
    ],
  ],
];

test('the Tools sheet holds the approved groups, in order', () => {
  const sheet = html.slice(
    html.indexOf('id="toolsSheet"'),
    html.indexOf('</dialog>', html.indexOf('id="toolsSheet"'))
  );
  const groups = [
    ...sheet.matchAll(/<section class="shareGroup toolsGroup"[\s\S]*?<\/section>/g),
  ].map((m) => m[0]);
  assert.deepEqual(
    groups.map((g) => g.match(/<h3[^>]*>([^<]+)<\/h3>/)[1]),
    TOOL_GROUPS.map((g) => g[0])
  );
  groups.forEach((g, i) => {
    const rows = [
      ...g.matchAll(/data-tool="([^"]+)"[^>]*><span class="shareRowName">([^<]+)</g),
    ].map((m) => [m[1], m[2]]);
    assert.deepEqual(rows, TOOL_GROUPS[i][1], TOOL_GROUPS[i][0]);
  });
  assert.match(sheet, /id="toolsSearch"[^>]*type="search"/, 'searchable');
});

test('every Tools row drives a button that exists and keeps its handler', () => {
  const ids = new Set(TOOL_GROUPS.flatMap((g) => g[1].map((r) => r[0])));
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `${id} exists`);
    assert.match(html, new RegExp("getElementById\\('" + id + "'\\)"), `${id} is wired`);
  }
  const targets = html.slice(
    html.indexOf('<div class="toolTargets" hidden>'),
    html.indexOf('</div>', html.indexOf('<div class="toolTargets" hidden>'))
  );
  for (const id of [
    'btnTuner',
    'btnRefAudio',
    'btnCsmlEditor',
    'btnCsmlHelp',
    'btnCsmlGuide',
    'btnAbcEditor',
    'btnGpNotation',
    'btnBrassSection',
    'btnDiagnostics',
    'btnSetlist',
    'btnConvertChordMark',
  ]) {
    assert.ok(targets.includes(`id="${id}"`), `${id} kept, hidden, in .toolTargets`);
  }
});

test('a Tools row closes the sheet, then runs its tool in the same tap', () => {
  const fn = html.slice(
    html.indexOf('// ── Tools sheet (UI redesign phase 5)'),
    html.indexOf('// Floating Share button')
  );
  assert.match(fn, /closeSheet\(\);\s*if \(!target\) return;/);
  assert.match(
    fn,
    /if \(!\(panel && panel\.classList\.contains\('open'\)\)\) target\.click\(\);/,
    'an open panel is not toggled shut'
  );
  assert.match(fn, /\(e\.metaKey \|\| e\.ctrlKey\)[^\n]*e\.key === 'k'/, 'Ctrl/⌘ K opens it');
  assert.match(
    fn,
    /if \(focusSearch\) search\.focus\(\);/,
    'search is focused only from the keyboard'
  );
  assert.match(html, /id="btnTools"[^>]*aria-haspopup="dialog"/);
  assert.match(
    css,
    /\.toolsSheet \[hidden\]\s*\{\s*display: none !important;/,
    'filtered rows really hide'
  );
});

test('ChordSlashML is one editor with Editor · Help · Quick Start tabs', () => {
  const tabsAt = html.indexOf('id="csmlTabs"');
  const order = ['csmlEditorPanel', 'csmlHelpPanel', 'csmlGuidePanel'].map((id) =>
    html.indexOf(`id="${id}"`)
  );
  assert.ok(tabsAt > 0 && tabsAt < order[0], 'the tab bar sits above the editor');
  assert.deepEqual(
    [...order].sort((x, y) => x - y),
    order,
    'the three panels are next to each other'
  );
  const tabs = [
    ...html
      .slice(tabsAt, html.indexOf('</div>', tabsAt))
      .matchAll(/data-csml="([^"]+)"[^>]*>([^<]+)</g),
  ].map((m) => [m[1], m[2]]);
  assert.deepEqual(tabs, [
    ['csmlEditorPanel', 'Editor'],
    ['csmlHelpPanel', 'Help'],
    ['csmlGuidePanel', 'Quick Start'],
  ]);
  const fn = html.slice(
    html.indexOf('// ── ChordSlashML tabs'),
    html.indexOf('// ── ABC Notation Panel')
  );
  assert.match(
    fn,
    /if \(p !== opened\) p\.classList\.remove\('open'\)/,
    'one panel open at a time'
  );
  assert.match(html, /\.csmlTabs\{ display:none !important; \}/, 'tabs never print');
});

test('Settings is called Chart settings, the family name', () => {
  assert.match(html, /id="btnSettings"[^>]*>(<svg[\s\S]*?<\/svg>)? Chart settings<\/button>/);
  assert.match(html, /<h3>Chart settings <button/);
  assert.ok(!html.includes('⚙ Settings'), 'no old label');
  assert.ok(!html.includes('Fake Book Settings'), 'no old panel name');
});

test('the guide points to Tools, not Advanced', () => {
  const guide = html.slice(
    html.indexOf('Getting Started &amp; Syntax Guide'),
    html.indexOf('<div id="status"')
  );
  assert.ok(
    !/Advanced/.test(guide.replace('under Advanced <strong>SVG', '')),
    'no route through Advanced'
  );
  assert.match(guide, /<strong>Tools<\/strong> \(top right, or Ctrl\/⌘&nbsp;K\)/);
});

test('pure fake book export is a first-stage output, not an advanced one', () => {
  // Fake book is the app's headline output: it sits in the Share sheet's
  // "For notation apps" group, never behind Advanced or the folded section.
  const row = html.slice(
    html.indexOf('<div class="toolTargets" hidden>'),
    html.indexOf('<div class="shareTargets"')
  );
  assert.ok(!row.includes('btnExportFakeBook'), 'fake book export is not a Tools item');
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

// ── Deploy ───────────────────────────────────────────────────────────────────

test('ui.css ships', () => {
  ships('ui.css');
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
  assert.match(html, /See a Guitar Pro, Power Tab or MusicXML file as notation and tab\./);
});

// ── Phase 2: chart first, the family's four places ───────────────────────────

const inlineScriptAt = () => html.search(/<script>\s*\n\/\* =+\s*\n\s*Core constants/);
const uiCssScreenSmall = () => css.slice(css.indexOf('@media screen and (max-width: 999px)'));

test('the places read Open · Chart · Perform · Library', () => {
  const nav = html.slice(html.indexOf('class="stageNav bmp-nav"'), html.indexOf('</nav>'));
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
  for (const id of ['feature-modal']) {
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
      '#btnPrintFloat, #shareSheet, #toolsSheet, #roadMapDialog, .viewSwitch, .miniPlayer, .songChips, #toastHost { display:none !important; }'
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
    'btnSaveToHub',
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
  assert.match(printBlock, /\.songChips[\s,]/, 'hidden in print');
  assert.match(
    css,
    /body\.exporting \.songChips\s*\{\s*display:\s*none !important/,
    'hidden during PDF/PNG capture'
  );
  assert.match(read('sw.js'), /'\.\/songDetails\.js'/, 'precached for offline');
  ships('songDetails.js');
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

test('Library lists the saved songs; the Load prompt() is gone', () => {
  const load = html.slice(html.indexOf("getElementById('btnLoad').addEventListener"));
  assert.ok(
    !/prompt\(/.test(load.slice(0, load.indexOf('});'))),
    'Load no longer asks for a number'
  );
  const list = html.slice(html.indexOf('id="songList"') - 40, html.indexOf('id="songList"') + 120);
  assert.match(list, /data-stage-item="library"/, 'the list belongs to the Library place');
  assert.match(html, /window\.LibraryList\.listSongs\(all, find\.value, _songsDeleting\)/);
  assert.match(html, /<script src="libraryList\.js"><\/script>/);
  const stage = html.slice(html.indexOf('function applyStage'), html.indexOf('function loadStage'));
  assert.match(
    stage,
    /stage === 'library'[^\n]*renderSongList\(\)/,
    'the list refreshes when Library opens'
  );
  assert.match(read('sw.js'), /'\.\/libraryList\.js'/);
  ships('libraryList.js');
  const printBlock = css.slice(css.indexOf('@media print'));
  assert.match(printBlock, /#songList/, 'never printed');
});

// ── Phase 6: toasts with Undo ────────────────────────────────────────────────

test('Phase 6: no alert / confirm / prompt anywhere — toasts with Undo instead', () => {
  const files = ['index.html', ...readdirSync(new URL('.', root)).filter((f) => f.endsWith('.js'))];
  for (const f of files) {
    const code = read(f)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/<!--[\s\S]*?-->/g, '');
    assert.doesNotMatch(code, /(?<![\w.])(window\.)?(alert|confirm|prompt)\(/, f);
  }
});

test('Phase 6: the toast host is a live region, loaded before the app script and never printed', () => {
  const host = html.indexOf('id="toastHost"');
  assert.ok(host > 0);
  assert.match(html.slice(host - 60, host + 60), /aria-live="polite"/);
  const tag = html.indexOf('<script src="toast.js"></script>');
  assert.ok(tag > 0 && tag < html.indexOf('<script>', tag), 'toast.js before the inline script');
  assert.match(read('sw.js'), /'\.\/toast\.js'/);
  ships('toast.js');
  assert.match(css.slice(css.indexOf('@media print')), /\.toastHost/);
  assert.match(css, /prefers-reduced-motion[\s\S]*\.toast\s*\{\s*animation: none/);
});

test('Phase 6: every former confirm() is an action with Undo', () => {
  const rb = html.slice(html.indexOf("getElementById('btnRealBookLayout')"));
  assert.match(rb.slice(0, 2000), /showToast\(\{[\s\S]*label: 'Undo'/);
  const clear = html.slice(html.indexOf('if (btnClear) btnClear.addEventListener'));
  assert.match(
    clear.slice(0, 900),
    /saveSetlist\(\[\]\)[\s\S]*label: 'Undo'[\s\S]*saveSetlist\(prev\)/
  );
  const restore = html.slice(html.indexOf('function doRestoreFile'));
  assert.match(
    restore.slice(0, 3000),
    /sessionStorage\.setItem\(PRE_RESTORE_KEY/,
    'a snapshot survives the reload'
  );
  assert.match(
    html,
    /revertToSnapshot\(pending\.snapshot, localStorage\)/,
    'Undo after the reload'
  );
});

test('Phase 6: Library delete hides the row now and deletes when the toast ends', () => {
  const fn = html.slice(html.indexOf('function deleteLibrarySong'));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  assert.match(body, /_songsDeleting\.push\(key\)/);
  assert.match(body, /onCommit: function\(\)\{[\s\S]*removeSong\(getSongLibrary\(\), key\)/);
  assert.doesNotMatch(
    body.slice(0, body.indexOf('onCommit')),
    /saveSongLibrary/,
    'nothing is deleted before the toast ends'
  );
  assert.match(html, /class="songDelete" data-song-delete="[^"]*" aria-label="Delete /);
});

test('Phase 6: a chip edit offers Undo', () => {
  const chips = html.slice(html.indexOf('// Song-detail chips'));
  assert.match(
    chips.slice(0, 6000),
    /showToast\(\{[\s\S]*label: 'Undo'[\s\S]*setSongDetail\(sourceEl\.value, field, was\)/
  );
});

// ── Phase 6: Stage theme, icons, polish ──────────────────────────────────────

test('Phase 6: Stage theme is the FAMILY-DESIGN Stage column, applied before first paint, never printed', () => {
  const stage = html.slice(html.indexOf("html[data-theme='stage']{"));
  const block = stage.slice(0, stage.indexOf('}'));
  for (const [k, v] of [
    ['--bg', '#0b0b0f'],
    ['--card', '#17171d'],
    ['--paper', '#22222b'],
    ['--border', '#33333d'],
    ['--ink', '#efe9dc'],
    ['--muted', '#9aa0a6'],
    ['--accent', '#ff6f1a'],
    ['--chord-ink', '#ffd9c7'],
  ])
    assert.match(block, new RegExp(k + ':' + v + ';'), k);
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(head, /<script src="theme\.js"><\/script>\s*<script src="icons\.js"><\/script>/);
  assert.match(head, /Theme\.applyTheme\(document, Theme\.readTheme\(localStorage\)\)/);
  const print = html.slice(html.indexOf('@media print{\n    body{'));
  assert.match(
    print.slice(0, 600),
    /--paper:#ffffff;[\s\S]*--paper-ink:#111111;/,
    'print puts Desk back'
  );
  assert.match(html, /body\.exporting\{ --bg:#e8e4d8;/, 'image/PDF exports too');
  assert.match(read('settings.js'), /themedSheetColor\('chord', fbSettings\.chordColor/);
  for (const f of ['theme.js', 'icons.js']) {
    assert.match(read('sw.js'), new RegExp("'\\./" + f.replace('.', '\\.') + "'"));
    ships(f);
  }
});

test('Phase 6: Tools → App has the theme switch and About; the version chip is gone from the header', () => {
  assert.match(html, /id="toolsThemeRow" role="switch" aria-checked="false"/);
  assert.match(html, /about: \{\s*title: "About",\s*body: "Chord Sheet Maker Pro v1\.10\.0/);
  assert.match(
    html,
    /<div class="title bmp-title"><span>Chord Sheet Maker <span class="bmp-pro">Pro<\/span><\/span><\/div>/
  );
});

test('Phase 6: no emoji used as an icon on a button, heading or summary', () => {
  const body = html.slice(html.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g, '');
  const emoji =
    /[\u{1F300}-\u{1FAFF}\u2699\u2605\u2630\u2669\u{1D11E}\u2399\u238E\u2B06\u2B07]|&#(127908|127930|9776|9733|x2399|x2B06|x2B07);/u;
  for (const m of body.matchAll(/<(button|h3|summary)\b[^>]*>[\s\S]*?<\/\1>/g)) {
    assert.doesNotMatch(m[0], emoji, m[0].slice(0, 100));
  }
  assert.doesNotMatch(
    read('performanceLyrics.js'),
    /'(✕ Close|⬆ Load current chart|🥁 Tap tempo|✎ Edit)'/
  );
  assert.match(
    html,
    /\.btnIcon\{[^}]*fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round;/
  );
});

test('Phase 6: Play lights the sounding bar only when the page and the schedule agree', () => {
  const fn = html.slice(html.indexOf('function startBarHighlight'));
  assert.match(fn.slice(0, 800), /measures\.length !== schedule\.barStarts\.length\) return;/);
  assert.match(read('renderer.js'), /bar\.pad \? ' isPad' : ''/);
  assert.match(html, /@media print\{ \.measure\.isNow\{ background:none !important; \} \}/);
});

test('Phase 6: motion is 120 ms, transform/opacity only, off under reduced motion', () => {
  const style = html.slice(0, html.indexOf('</style>'));
  for (const m of style.matchAll(/transition:([^;]+);/g)) {
    if (/none/.test(m[1])) continue;
    assert.doesNotMatch(m[1], /background|color|max-height|padding/, m[0]);
  }
  assert.match(style, /@media \(prefers-reduced-motion: reduce\)\{\s*button\{ transition:none; \}/);
});

// ── Phase 6 review fixes (Codex on #394) ────────────────────────────────────

test('Phase 6: print / export chord colour comes back to Desk (resolved on <body>, not <html>)', () => {
  assert.match(
    html,
    /body\{\s*\/\*[\s\S]*?\*\/\s*--fb-chord-color: var\(--fb-chord-custom, var\(--chord-ink, #20201c\)\);/
  );
  const settings = read('settings.js');
  assert.match(settings, /root\.style\.removeProperty\('--fb-chord-color'\);/);
  assert.match(settings, /root\.style\.setProperty\('--fb-chord-custom', chordCss\);/);
  assert.doesNotMatch(settings, /setProperty\('--fb-chord-color'/);
});

test('Phase 6: setlist row actions read the clicked button (its icon may be the target)', () => {
  const fn = html.slice(html.indexOf('function handleItemClick'));
  const body = fn.slice(0, fn.indexOf('\n  }\n'));
  assert.match(body, /const btn = e\.target\.closest\('button'\);/);
  assert.doesNotMatch(body, /e\.target\.classList\.contains/);
});

test('Phase 6: chip-edit Undo only applies to the chart that was edited', () => {
  const chips = html.slice(html.indexOf('// Song-detail chips'));
  assert.match(
    chips.slice(0, 7000),
    /const edited = sourceEl\.value;[\s\S]*if \(sourceEl\.value !== edited\)\{[^}]*return; \}/
  );
});

// ── Phase 7: the chord sheet ────────────────────────────────────────────────

test('Phase 7: chordSheet.js loads after toast.js and before the inline script, and ships', () => {
  const tag = html.indexOf('<script src="chordSheet.js"></script>');
  assert.ok(tag > html.indexOf('<script src="toast.js"></script>'), 'after toast.js');
  assert.ok(tag < html.indexOf('<script>', tag), 'before the inline script');
  ships('chordSheet.js');
  assert.match(read('sw.js'), /'\.\/chordSheet\.js'/);
});

test('Phase 7: the chord sheet is a <dialog> with the family parts, hidden in print', () => {
  const dlg = html.slice(html.indexOf('<dialog class="shareSheet chordSheet" id="chordSheet"'));
  const body = dlg.slice(0, dlg.indexOf('</dialog>'));
  for (const id of [
    'chordSheetNotes',
    'chordSheetHear',
    'chordSheetChips',
    'chordSheetInput',
    'chordSheetOne',
    'chordSheetEvery',
  ])
    assert.match(body, new RegExp(`id="${id}"`), id);
  assert.match(css, /@media print \{ #chordSheet \{ display: none !important; \} \}/);
  assert.match(css, /\.chordSheetChange input \{ font-size: 16px;/); // no iOS zoom on focus
});

test('Phase 7 follow-up: the chord sheet also opens on Slash-Rhythm (SVG) chords', () => {
  const js = html.slice(html.indexOf('// ── Chord sheet (UI redesign Phase 7)'));
  const body = js.slice(0, js.indexOf('// ── Share sheet'));
  assert.match(
    body,
    /closest\('\.chord\[data-chord\], \.hrChord\[data-chord\], \.hrChordHit\[data-chord\]'\)/
  );
  assert.match(body, /hit\.classList\.contains\('hrChordHit'\) \? hit\.nextElementSibling : hit/);
  assert.match(
    body,
    /querySelectorAll\('\.chord\[data-chord\], \.hrChord\[data-chord\]:not\(\[data-hsrc\]\)'\)/
  );
  // a {hybrid} event chord is found by its address, and only if the text still has that chord there
  assert.match(
    body,
    /const h = CS\.hybridOccurrenceAt\(text, hsrc\);\s*occ = h && h\.token === token \? h : null;/
  );
  assert.match(read('renderer.js'), /class="hrChordHit"\$\{dc\}/);
  const ui = read('ui.css');
  assert.match(ui, /#preview \.hrChordHit \{ cursor: pointer; \}/);
  // .chordSheetAlso is display:flex: without this an empty "Could also be" heading shows.
  assert.match(ui, /\.chordSheet \[hidden\] \{ display: none !important; \}/);
  // Slash-Rhythm page cards fit a phone on screen; print keeps Letter size.
  assert.match(
    html,
    /body:not\(\.exporting\) \.print-page-container\{ width:min\(8\.5in, 100%\); height:auto; aspect-ratio:8\.5 \/ 11; \}/
  );
});

test('Phase 7: chords on the chart carry data-chord; a change goes through the chart text with a guarded Undo', () => {
  assert.match(
    read('chordProcessing.js'),
    /<span class="chord" data-chord="\$\{escapeHtml\(token\)\}">/
  );
  const js = html.slice(html.indexOf('// ── Chord sheet (UI redesign Phase 7)'));
  const body = js.slice(0, js.indexOf('// ── Share sheet'));
  assert.match(body, /CS\.isAligned\(text, drawn\)/);
  assert.match(body, /sourceEl\.dispatchEvent\(new Event\('input', \{ bubbles: true \}\)\)/);
  assert.match(body, /if \(sourceEl\.value !== after\)/);
  assert.match(body, /bridge\.loadEngine\(\)/);
  assert.match(body, /const to = CS\.chartToken\(typed\);/); // spaces out before writing
  assert.doesNotMatch(body, /\b(alert|confirm|prompt)\(/);
});

// ── One Key control (family design rule K, 2026-12-18) ──────────────────────
// The Key chip renamed the "Key:" header while ▲▼ moved the chords — a chart in
// A♭ set to "G" kept A♭ chords under a G header. Now the Key chip, − / +, ↺ and the
// shortcuts all MOVE the chart through one function; "Written in" only renames.

test('Key control: keyControl.js loads before the inline script and ships', () => {
  const tag = html.indexOf('<script src="keyControl.js"></script>');
  assert.ok(tag > 0 && tag < html.indexOf('<script>', tag), 'before the inline script');
  ships('keyControl.js');
  assert.match(read('sw.js'), /'\.\/keyControl\.js'/);
});

test('Key control: the Key chip is a picker that moves the chords, and offers the rename separately', () => {
  const chip = html.slice(html.indexOf('function keyChip(){'));
  const body = chip.slice(0, chip.indexOf('function openWrittenIn('));
  assert.match(
    body,
    /document\.createElement\('span'\)/,
    'a span, so the text editor never opens for Key'
  );
  assert.match(body, /<select class="songChipSelect">/);
  assert.match(body, /moveChartKey\(step, \{ toast: true \}\)/, 'a choice moves the chart');
  assert.match(
    body,
    /v === 'rename'[\s\S]*openWrittenIn\(\)/,
    'the rename is a separate, labelled choice'
  );
  assert.doesNotMatch(body, /setSongDetail/, 'the chip never renames the Key line itself');
  assert.match(css, /\.songChipSelect \{[\s\S]*?font-size: 16px/, '16px: no iOS zoom on focus');
});

test('Key control: − / +, ↺ and the shortcuts go through moveChartKey; the old counter is gone', () => {
  assert.doesNotMatch(html, /currentTranspose/);
  const dt = html.slice(html.indexOf('function doTranspose(delta){'));
  assert.match(dt.slice(0, 120), /moveChartKey\(chartKeyState\(\)\.shift \+ delta\)/);
  const reset = html.slice(html.indexOf("getElementById('btnTransposeReset').addEventListener"));
  assert.match(
    reset.slice(0, 300),
    /moveChartKey\(0, \{ toast: true \}\)/,
    '↺ goes back to the written key'
  );
  assert.match(html, /resetBtn\.disabled = !st\.shift/, '↺ is off when the chart is as written');
});

test('Key control: undoing a rename also brings back the key the chart was moved from', () => {
  const h = html.slice(html.indexOf("const sel = document.getElementById('setWrittenIn');"));
  const change = h.slice(
    h.indexOf("sel.addEventListener('change'"),
    h.indexOf("sourceEl.addEventListener('input', sync)")
  );
  assert.match(change, /beforeAnchor = keyAnchor/);
  const undo = change.slice(change.indexOf("label: 'Undo'"));
  assert.ok(
    undo.indexOf('keyAnchor = beforeAnchor') > -1 &&
      undo.indexOf('keyAnchor = beforeAnchor') < undo.indexOf('_applyChartText(before)'),
    'the anchor is back before the chart redraws'
  );
});

test('Key control: another chart ends the anchor, and undoing an edit brings it back', () => {
  const state = html.slice(html.indexOf('function chartKeyState(){'));
  assert.match(
    state.slice(0, 700),
    /keyAnchor = window\.KeyControl\.keepAnchor\(keyAnchor, sourceEl\.value\);[\s\S]*keyState\(/,
    'every redraw drops an anchor that no longer holds'
  );
  // The three edits with an Undo toast: Real Book layout, a song-detail chip, Change chord.
  for (const [name, from, to] of [
    [
      'Real Book layout',
      "getElementById('btnRealBookLayout').addEventListener",
      'Real Book layout undone.',
    ],
    [
      'song details',
      'const next = SD.setSongDetail(sourceEl.value, field, input.value);',
      'render();',
    ],
    [
      'Change chord',
      "const typed = $('chordSheetInput').value.trim();",
      "preview.addEventListener('click'",
    ],
  ]) {
    const at = html.indexOf(from);
    const body = html.slice(at, html.indexOf(to, at));
    assert.ok(at > 0 && body.length > 0, name);
    assert.match(body, /beforeAnchor = keyAnchor/, name + ' remembers the anchor');
    assert.match(
      body.slice(body.indexOf("label: 'Undo'")),
      /keyAnchor = beforeAnchor;/,
      name + ' puts it back'
    );
  }
});

test('Key control: "Written in" (Chart settings) renames only, and says so', () => {
  const f = html.slice(html.indexOf('<label for="setWrittenIn">'));
  assert.match(f.slice(0, 600), /renames it only[\s\S]*the chords stay/);
  const h = html.slice(html.indexOf("const sel = document.getElementById('setWrittenIn');"));
  const body = h.slice(0, 3000);
  assert.match(body, /setSongDetail\(before, 'key', sel\.value\)/);
  assert.match(body, /keyAnchor = null/, 'a renamed chart has nothing to go back to');
  assert.match(body, /renamed only, the chords stayed/);
  assert.match(body, /label: 'Undo'/);
});

test('Key control: the state the chips read is declared before the chips render on load', () => {
  const decl = html.indexOf("const _keyDetect = { text: null, key: '' };");
  const anchor = html.indexOf('let keyAnchor = null;');
  const chips = html.indexOf('// Song-detail chips (UI redesign Phase 3)');
  assert.ok(
    decl > 0 && anchor > 0 && decl < chips && anchor < chips,
    'no temporal-dead-zone crash on load'
  );
});

// ── Suite look (family-brand.css), 2026-12-29 ────────────────────────────────

test('family-brand.css is the file FAMILY-DESIGN.md pins, and the page uses it', () => {
  const sha = createHash('sha256').update(read('family-brand.css')).digest('hex');
  assert.ok(read('docs/FAMILY-DESIGN.md').includes(sha), 'the same bytes in every app');
  assert.match(html, /<html lang="en" class="bmp-paper">/);
  assert.match(html, /<nav class="stageNav bmp-nav"/);
  assert.ok(read('sw.js').includes("'./family-brand.css'"));
  assert.ok(!/b8350f|ff6b35/i.test(html + css), 'the old oranges are gone');
});

test('Chart settings: every field sits under one of the six headings', () => {
  const panel = html.slice(
    html.indexOf('<div class="settingsGrid">'),
    html.indexOf('class="viewSwitch"')
  );
  const groups = [...panel.matchAll(/<h4 class="settingsGroup">([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(groups, [
    'Key and look',
    'Layout',
    'Print',
    'Typography',
    'Chord names',
    'Rhythm',
  ]);
  assert.ok(panel.indexOf('<div class="field"') > panel.indexOf('<h4 class="settingsGroup">'));
});

test('About lists the family, and the Perform shortcuts run rows of the Tools sheet', () => {
  for (const id of [
    'bandleaderhq',
    'tab-translator-pro',
    'chord-sheet-maker',
    'chord-sheet-maker-pro',
  ])
    assert.match(html, new RegExp(`\\['${id}', '[^']+'\\]`));
  for (const [, id] of html.matchAll(/data-tool-shortcut="([^"]+)"/g))
    assert.ok(html.includes(`data-tool="${id}"`), id);
});

test('song-detail chips: the text sits in the middle of the chip, not on its top edge', () => {
  const css = readFileSync(new URL('../ui.css', import.meta.url), 'utf8');
  const chip = css.match(/\n\.songChip \{([^}]*)\}/)[1];
  assert.match(chip, /align-items: center/);
});

// ── Road Map (docs/ROAD-MAP.md) ──────────────────────────────────────────────

test('Road Map: its scripts ship, in an order that works, and its controls exist', () => {
  const files = [
    'roadMap.js',
    'musicXmlForm.js',
    'arrangement.js',
    'arrangeCommands.js',
    'mediaSync.js',
    'roadMapStore.js',
    'roadMapSheet.js',
    'roadMapPlayers.js',
    'roadMapView.js',
  ];
  const inline = html.indexOf('window.RoadMapView.init(');
  files.forEach((f) => {
    ships(f);
    const at = html.indexOf(`<script src="${f}"></script>`);
    assert.ok(at > 0 && at < inline, f + ' loads before the page uses it');
  });
  const ids = new Set([...html.matchAll(/\bid="(rm\w+)"/g)].map((m) => m[1]));
  for (const [, id] of read('roadMapView.js').matchAll(/\$\('(rm\w+)'\)/g)) {
    assert.ok(ids.has(id) || read('roadMapView.js').includes(`id: '${id}'`), '#' + id + ' exists');
  }
});

test('Road Map: videos run in a frame, never as a script here; Claude is the only other host', () => {
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const part = (name) => csp.split('; ').find((x) => x.startsWith(name + ' '));
  assert.equal(
    part('frame-src'),
    "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com"
  );
  assert.doesNotMatch(part('script-src'), /youtube|vimeo|anthropic/);
  assert.match(part('connect-src'), /https:\/\/api\.anthropic\.com/);
});

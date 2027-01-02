# Places, Share, Tools, toasts, themes, backup, libraries on first use

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

## ▶ UI redesign — where it stands (read first if you're doing UI work)
**Full handoff: `docs/UI-REDESIGN-HANDOFF.md` → "Start here".** As of 2026-11-30:
- **Merged:** quick fixes (#387), **Phase 2** chart-first phone/iPad + four places Open · Chart · Perform ·
  Library (#388), simulator fixes (#389), **Phase 4** one Share sheet (#390), **Phase 3** song-detail
  chips (#392), **Phase 5** Tools sheet + Advanced/PIN retired + Library song list (#393).
- **Built (branch `claude/keen-hopper-wwytmq`):** **Phase 6** — toasts with Undo (`toast.js`; no
  alert/confirm/prompt left), Stage theme (`theme.js`, Tools → App), current-bar highlight during Play,
  button tiers, paper sheet, icon set (`icons.js`), 44 px targets, version → About.
- **Next:** Phase 7 (chord sheet; re-vendor `recognitionEngine.mjs` first).
- **Pending on a real iPhone/iPad:** print / save as PDF from the Share sheet; Tuner + Play-Along from a
  Tools row (mic / file picker in the same tap); chip editing (Done/blur saves, no zoom); 44 px targets;
  Stage theme in a dark room; restore-backup Undo after the reload.
- Gates now: **1146 + 486** (2026-12-18, after the one Key control — last section). Audio changes: also run the
  `audio-render-measure` skill (`.claude/skills/audio-render-measure/`, see the end of this file). Family rules: `docs/FAMILY-DESIGN.md` (same file in all three repos).

---

### Enhancement — Whole-library Backup & Restore (data safety)

**Why:** the app keeps everything (song library `csmpn_library`, setlists `csmp_setlist_v1`,
Fake Book settings, CSML editor style, UI mode, current draft) in localStorage, which iOS
Safari silently evicts (7-day inactivity), clears ("Clear Website Data"), or loses on a
device change — with no escape hatch. A gigging musician could lose their whole book.

**`backupRestore.js`** (new root module, `window.BackupRestore`): pure, unit-tested
functions that take a `storage` interface so they test without a real localStorage.
- `buildBackup` / `serializeBackup` — read a whitelist of user-data keys into a versioned
  envelope `{ app, version, exportedAt, data }`. Excludes the power-mode PIN and the
  transient handoff key.
- `parseBackup` — validates the envelope (`app === 'chord-sheet-maker-pro'`).
- `applyBackup` — writes back **only whitelisted keys** (injection guard: an imported file
  can't inject arbitrary localStorage entries, and can't restore the PIN).
- `backupSummary` (song/setlist counts for the confirm dialog), `backupFilename` (date-stamped).

**`index.html`** — Setlist/Songbook panel gains **⬇ Backup** and **⬆ Restore** buttons +
a hidden `.json` file input. Backup downloads `chord-sheet-backup-YYYY-MM-DD.json`; Restore
parses, shows a confirm with counts + save date, applies, and reloads. Loaded via
`<script src="backupRestore.js">` before the inline script.

**CI** — `backupRestore.js` added to the root-JS `node --check` list and the deploy `cp`
(verify-deploy-assets confirms it's served).

**`tests/backupRestore.test.mjs`** (new, 6 tests): whitelist capture, summary counts,
parse validation (rejects non-JSON / foreign files), serialize→restore round-trip, the
injection guard (arbitrary + PIN keys ignored), date-stamped filename. npm tests 413 → 419.

## UI cleanup — quick fixes from the design review (2026-11-29)

Design review canvas (audit + proposed desktop / iPad / phone layouts + low-cost
visual refinements): https://claude.ai/artifact/5rGqwUibb4sHQ81qMrzKJ9 (private to
the owner). **Full handoff + remaining phases: `docs/UI-REDESIGN-HANDOFF.md`.**
Target devices are **iPad and iPhone first**. These are the low-risk
fixes from its "looks unfinished / broken" list; the larger IA change (one
workspace, Import / Export / Tools, chart-first phone layout) is NOT done yet.

- **Orphan toolbar dividers removed.** The 5 `.toolbar-sep` divs (+ CSS) rendered
  as stray vertical lines because stage filtering hides the groups between them.
  Groups already space with `gap`.
- **Status bar.** Stale release-notes text ("Ready. v1.10.0 — iReal Pro…") → "Ready.";
  off-palette blue box → card/border palette with a state dot (green / amber /
  accent for err); `role="status" aria-live="polite"`.
- **Help guide** rewritten where stale: no more Slash Notation panel (removed Sprint
  16) or "Transpose (▲▼)"; quick start now follows Capture / Prepare / Perform +
  Advanced; exports listed where they actually live.
- **Tuner icon** — 🎤 was shared with Perform Lyrics; Tuner now uses an inline stroke
  SVG (`.btnIcon`), first of the planned emoji → SVG icon set.
- **"CSMPN Source (ChordSheet-compatible)" → "Chart text"** (`<label for="source">`).
- **Touch targets** — `@media (pointer:coarse)`: Import ▾ and import-menu items ≥44px,
  ⓘ buttons get an invisible 44px hit area (`::after`).
- **iPad-portrait / phone bar-row bug fixed.** Tablet (481–979px) and phone (≤480px)
  CSS forced a 3- / 2-bar `grid-template-columns … !important` over the renderer's
  per-row template, but rows still contained N bars + N+1 barlines, so the leftover
  cells wrapped onto a second grid line as stray barline stubs. Now the chart keeps
  its bars-per-row and the type scales instead (`--fb-font-scale` = base × 0.85
  tablet, × 0.66 phone), scoped `body:not(.exporting) .sheet, .sheet.realbook` so
  PDF/PNG export keeps full-size type (Real Book unchanged). `tests/barGrid.test.mjs`
  now guards that no `.barlineRow` rule forces columns with `!important`.

Gates: lint · format:check · build · test:all (969 npm + 486 parsers, 0 failures).
Rendered in Chromium at 390 / 820 / 1366px; **iOS Safari device check pending.**

## UI redesign Phase 2 — chart first + the family's four places (2026-11-29, PR #388)

Plan + status: `docs/UI-REDESIGN-HANDOFF.md`; family rules: `docs/FAMILY-DESIGN.md`.
- **Places:** Open · Chart · Perform · Library (owner decision). Stage ids stay
  `capture` / `prepare` / `perform` + new `library` — never rename them (saved stage,
  per-stage Advanced keys and backups key off them). `tests/uiShell.test.mjs` guards it.
- **Library:** Save, Load, ☰ Setlists (`#btnLibrarySetlists` clicks `#btnSetlist`; the setlist
  panel is no longer `.power-only`). Perform Lyrics is in Perform.
- **Under 1000 px:** `.viewSwitch` Edit ⇄ Chart (`body[data-view]`, opens on Chart, not
  persisted); `#miniPlayer` (Chart place) proxies transpose + Play and mirrors Play's state;
  `.mini-dup` toolbar groups hide there. All rules in `ui.css` are screen-only and exclude
  `body.exporting`; print hides `#miniPlayer` by id (the print revert rule for
  `[data-stage-item]` would otherwise show it).
- A handed-off chart (`?import=handoff`) lands on Chart.
- Gates: lint · format · build · test:all (977 + 486). Rendered at 390 / 820 / 1366 px; first
  chart row on iPhone 345 px (was ~900). Simulator pass (iPhone, iOS 26 Safari, live site, 2026-11-29): mini player transpose + Play,
  Edit ⇄ Chart, last row clears the mini player, Library + Setlists all work.
- **Follow-up fixes from that pass:** the Chart/Edit switch and its hiding rules apply only in the
  Chart place (`body[data-stage='prepare'][data-view=…]`); the switch is sticky and stays under the
  finger when Edit adds the song details above it (iOS Safari has no scroll anchoring); a new place
  opens at its top; closed `#pin-modal` / `#feature-modal` are `visibility:hidden` (they were only
  `opacity:0`, so VoiceOver read the PIN dialog on every screen). Print-to-PDF still needs a real device.

## UI redesign Phase 4 — one Share sheet (2026-11-29)
Plan + details: `docs/UI-REDESIGN-HANDOFF.md` Phase 4; row order is the family's (`docs/FAMILY-DESIGN.md` §3).
- **Share** (`#btnShare`, Chart + Perform) opens `<dialog id="shareSheet">`: Print or save as PDF (+ Fit on one
  page → `fbSettings.printFit`) → Quick (PDF file, Image, Copy text, Add to a setlist) → For notation apps
  (MusicXML, Fake book) → As text (ChordPro) → Advanced, folded (SVG).
- The export buttons are kept, hidden, in `.shareTargets` with their old ids and handlers; a row is
  `data-share="<button id>"` and closes the sheet before clicking it (same tap → iOS print/clipboard work).
  **A new export = a hidden button with its handler + one `data-share` row in the right group.**
- `#btnPrintFloat` is the floating Share button. Print CSS hides `#shareSheet`.
- Gates: 985 + 486. Chromium 390 / 820 / 1366 px. **iOS Safari device check pending** (dialog + print from it).

## UI redesign Phase 3 — song details as chips (2026-11-29)
Plan + details: `docs/UI-REDESIGN-HANDOFF.md` Phase 3.
- The header form (`#hdrTitle` …), the `hdr` map and `applyHeaderToText` are gone: **the chart text is the
  only copy of the song details.** `#songChips` (above `#preview`) renders from it; a chip edit rewrites
  one header line via `SongDetails.setSongDetail` and fires the textarea's `input` event.
- Read song details with `songDetails()` (index.html) / `SongDetails.readSongDetails(text)`, never from a
  DOM field. `extractHeaderFromText(text, false)` stays the sanitiser for importer metadata (use its return
  value — `readHeaderInputs()` reads the CURRENT chart text).
- Guards: `tests/songDetails.test.mjs` (line rules, first-line titles, injection, round trip, parseCSMPN)
  and `tests/uiShell.test.mjs` (no form/readers left, placement, print/export hiding, shipped).
- Gates: 1003 + 486. Chromium 390 / 820 / 1366 px. **iOS Safari device check pending.**

## UI redesign Phase 5 — Tools sheet; Advanced and the PIN retired (2026-11-29)
Plan + details: `docs/UI-REDESIGN-HANDOFF.md` Phase 5 (grouping approved by the owner).
- **⋯ Tools** (`#btnTools`, top right) / **Ctrl/⌘ K** opens `<dialog id="toolsSheet">`: Practice · Notation
  editors · Arrange & convert · Last import, with search. **A new tool = its button hidden in `.toolTargets`
  (with its handler) + one `data-tool` row** (`data-panel` = the panel it toggles, `data-focus` = where to scroll).
- **Gone:** Advanced (`btnAdvanced`, `applyAppMode`, `csmpn_appMode*` keys), every `power-only` class and its
  CSS, the second toolbar row, the PIN (`#pin-modal`, `loadPowerPin`, `csmpn_powerPin`). Old keys are cleared
  once on load and are out of the backup/offline whitelists. Don't reintroduce a mode class: a tool that
  should be out of the way goes into Tools.
- ChordSlashML = one editor with Editor · Help · Quick Start tabs (`#csmlTabs`, one panel open at a time).
- "Chart settings" (family name) replaces "⚙ Settings" / "Fake Book Settings".
- Library place lists the saved songs (`libraryList.js`); the Load `prompt()` is gone.
- Guards: `tests/uiShell.test.mjs` (groups + order, rows drive real handlers, close-then-run, ⌘K, CSML tabs,
  no Advanced/PIN left, Library list), `tests/libraryList.test.mjs`, `tests/backupRestore.test.mjs`.
- Gates: 1014 + 486. Chromium 390 / 820 / 1366 px. **iOS Safari device check pending.**

## UI redesign Phase 6 — polish (2026-11-30)
Plan + details: `docs/UI-REDESIGN-HANDOFF.md` Phase 6; rules: `docs/FAMILY-DESIGN.md` §1–§2.
- **Toasts with Undo** (`toast.js`): Real Book layout, setlist Clear All, restore a backup (snapshot in
  `sessionStorage` → Undo after the reload, `BackupRestore.revertToSnapshot`), Library song Delete (hidden
  now, deleted in `onCommit`; `LibraryList.songKey`/`removeSong`), chip edits, handoff arrival. **No
  `alert`/`confirm`/`prompt` anywhere** (guarded over index.html + every root .js).
- **Stage theme** (`theme.js`): `<html data-theme="stage">` swaps the tokens in index.html (`--paper`,
  `--paper-ink`, `--chord-ink`, `--hover`, `--section-bg`, `--on-accent`, `--on-ink`, `--danger`, … plus the
  Family ones). **Use tokens, never colour literals, in new CSS.** Print and `body.exporting` reset to Desk.
  Sheet colours left at their defaults follow the theme (`themedSheetColor` in settings.js).
- **Current bar during Play**: `buildSchedule().barStarts` + `barAt` + `player.elapsed()`; highlighted only
  when the real `.measure` count (padding = `.isPad`) equals the schedule's bars.
- **Tiers** (`.accent` Primary, `.secondary` Transport pill, `.outline` Quiet), system-ui interface font,
  paper sheet (no card around the chart), 120 ms transform/opacity motion only, 44 px on touch, icons via
  `data-icon` / `Icons.svg()`, version in Tools → App → About.
- Guards: `tests/toast.test.mjs`, `tests/theme.test.mjs`, `tests/icons.test.mjs`, `tests/uiShell.test.mjs`
  (Phase 6 block), `tests/libraryList.test.mjs`, `tests/backupRestore.test.mjs`, `tests/audioPlayback.test.mjs`.
- Gates: 1044 + 486. Chromium 390 / 820 / 1366 px, Desk + Stage. **iOS Safari device check pending.**

## Write place icons (2026-12-02)

Chord Sheet Maker's Write place (Phase W2a) added `undo`, `redo`, `left`, `right` to `icons.js` extras (copied verbatim to
the lab's `src/shell/icons.ts`). `docs/FAMILY-DESIGN.md` §5 now has W2a ✅ and W2b rows. No behaviour change here.

## FAMILY-DESIGN: W4 Library row (2026-12-12)

Chord Sheet Maker shipped its **Library** place (W4: every piece of Write work is a song that saves itself, setlists
with Play set, Back up / Restore; opened files don't join). `docs/FAMILY-DESIGN.md` §5 gained the W4 row and §1's
Library line now says Chord Sheet Maker has Backup too — the same file in all three repos. No behaviour change here.

## FAMILY-DESIGN: row K — one Key control (2026-12-18)

Tab Translator Pro fused its key controls after an owner report ("why would you change the key but not transpose the
chords"): choosing a key in the chart toolbar TRANSPOSES; renaming the written key is a separate, labelled correction; an
edited chord is marked ✎, never "*". `docs/FAMILY-DESIGN.md` §5 gained row **K** (byte-identical in all three repos again —
this copy also gained the W5 / W6 rows it was missing). Pro's side: next section.

## Third-party libraries on first use, PDF safety, `{vt}` notation (2026-12-28)

- **`cdnLibs.js`** (`window.CdnLibs`): pdf.js, html2canvas, jsPDF, abcjs, JSZip and VexFlow no longer load at start (608 KB gzipped; pdf.js held up the
  first paint). `load(name)` → Promise of the library's global; a failure is a sentence and the next try starts over. `preload([...])` = the
  same, failures ignored: the Share sheet does it when it opens, so PDF and Image still save on their own tap (iOS). `warm()` puts all seven files in the
  offline cache 5 s after the page has loaded, without running them, so a feature never opened online still works on stage; a file that
  fails is skipped, the others still go in. **Never make an import wait for an optional library:** `importABCToSongModel` reads the text
  first, asks for abcjs only when that gave < 4 bars, and goes on without it after 4 s.
- **Every file is one exact npm version with its SHA-384** (AlphaTab in `importGuitarPro.js` too). After changing a version run
  `node scripts/check-cdn-hashes.mjs` (compares with the npm package; needs a network). pdf.js's worker is fetched with its hash and handed
  over as a blob, because browsers don't check a worker URL. cdnjs is gone from the CSP.
- **`isEvalSupported: false` on every `getDocument`** (CVE-2024-4367: pdf.js before 4.2.67 runs code hidden in a PDF's font). All four family apps share
  one origin, so that code would reach every app's data. `tests/cdnLibs.test.mjs` fails on a call without it.
- **`sw.js` never stores a CDN error page.** jsDelivr sometimes answers with a bot check (403); cache-first served it from then on.
- **`{vt}` notation works.** Its parser was requested from `/src/utils/…` = the domain root, a 404 on the live site since it was added; it is
  `vexflowNotation.js` in the root now. The drawing code behind it was written for VexFlow 4 and threw on every accidental, chord name, lyric and
  articulation with the 3.0.9 in use (`addModifier(index, modifier)`); fixed, `tests/vtDrawing.test.mjs`. A guard fails on any script path from the
  domain root.
- Checked in Chromium at 390 / 820 / 1366 px: PDF (both views), PNG, `.mxl`, `.abc`, two PDFs, the ABC editor, `{vt}`, and an offline start
  after one visit. Checked on the live site in Safari on a simulated iPhone 2026-12-29: PDF, Image, `.mxl`, `.abc`, a PDF import, `{vt}`.

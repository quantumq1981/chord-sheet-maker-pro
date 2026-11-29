# UI Redesign — Handoff

> Status as of **2026-11-29 (end of session)**. Target devices: **iPad and iPhone first**
> (iOS Safari), desktop second. Primary track is `index.html` (see `CLAUDE.md` →
> Architectural Principles).

## ▶ Start here (next agent)

**Done and merged to `main`:** quick fixes (PR #387) · **Phase 2** chart-first layout +
four places Open · Chart · Perform · Library (PR #388) · simulator fixes (PR #389) ·
**Phase 4** Share sheet (PR #390). Details of each are in §3 below.

**Next, in this order:**
1. **Phase 3 — song details as chips** (§3). Ready to start; no owner decision needed.
2. **Phase 5 — Tools menu, retire Advanced + the PIN** (§3). The owner has already decided
   to drop the PIN and to keep the four places; confirm the Tools grouping with them
   before deleting the Advanced disclosure.
3. **Phase 6 — polish** (tiers, paper sheet, Stage theme, toasts instead of
   `confirm()`/`prompt()`, icon set).
4. **Phase 7 — chord sheet** (re-vendor `recognitionEngine.mjs` first).

**Before any UI change, read `docs/FAMILY-DESIGN.md`** (identical in all three repos) and
check the change against Tab Translator Pro and Chord Sheet Maker. Family names: Open,
Chart, Edit, Perform, Library, **Share** (never "Export"), **Chart settings**, chord sheet,
toasts with Undo.

**Pending real-device checks (iPhone + iPad Safari) — nobody has done these yet:**
- Share sheet: print / save as PDF from the sheet (each row clicks its export inside the
  same tap; only real Safari can confirm print + clipboard still work).
- Print-to-PDF of a chart in general, and the Real Book "Fit on one page" path.
- 44 px touch targets under `pointer: coarse`.

**How the last session tested on iOS without a device:** the Limrun MCP server
(`mcp__Limrun__create-ios-simulator`, `ios-open-url`, `ios-use`,
`ios-screenshot-and-element-tree`) runs a cloud iPhone simulator (iOS 26 Safari) against the
live site `https://quantumq1981.github.io/chord-sheet-maker-pro/`. Creating an instance
needs the owner's OK (it runs on their account). Read the **element tree**, not only the
screenshot: it is how the hidden-but-announced PIN dialog was found. The simulator cannot
show the print dialog.

**Every PR:** branch from `origin/main`, run all four gates
(`npm run lint && npm run format:check && npm run build && npm run test:all`, currently
**985 + 486**), render at 390×844 / 820×1180 / 1366×900 with Playwright, add guards to
`tests/uiShell.test.mjs`, update this file + `CLAUDE.md`.

**Patterns to reuse (don't reinvent):**
- *Re-trigger, don't rewrite:* a new control that does an existing job clicks the original
  button (mini player → toolbar buttons; Share rows → `.shareTargets`). One code path.
- *Stage visibility:* `data-stage-item="prepare perform"` etc. (`ui.css` top). Stage rules
  only hide. Print reverts them (`ui.css` `@media print`), so any new screen-only control
  needs an id-level `display:none` in print (see `#miniPlayer`, `#shareSheet`).
- *Phone rules* live in `ui.css` `@media screen and (max-width: 999px)` and must not touch
  `body.exporting` (PDF/PNG capture).
- *Pop-ups:* native `<dialog>` + `showModal()` (the Share sheet). An old-style overlay must
  also set `visibility:hidden` when closed, or VoiceOver still reads it.

**Design canvas (audit + mockups):** https://claude.ai/artifact/5rGqwUibb4sHQ81qMrzKJ9
(private to the repo owner; share it from the canvas's Share menu if someone else needs it)

| Artboard | What it shows |
|---|---|
| 1 · Design review | The audit: redundancies, unfinished items, tablet/phone problems, proposed model |
| 2 · Desktop / iPad landscape | One workspace: editor left, chart right, chart bar on top |
| 3 · iPad portrait | Chart first, Edit ⇄ Chart toggle, fixed bottom action bar |
| 4a · Phone — chart | Chart on open, detail chips, floating Play/transpose, 4-tab bar |
| 4b · Phone — Export | All export options in one sheet |
| 4c · Phone — Tools | Advanced tools grouped by job, searchable |
| 6 · Visual refinements | Button tiers, paper sheet, stage (dark) theme, icon set, cost budget |

> **Family alignment (2026-11-29) — read before Phase 2.** Tab Translator Pro finished its
> redesign first (Open · Chart · Listen · Library, Share sheet, chord sheet, toasts). The
> phases below now follow the shared rules in `docs/FAMILY-DESIGN.md` (same file in all three
> repos; family canvas https://claude.ai/artifact/V6cspD2hdxLg4nRr7UEy3Q). Changes to this plan:
> - **Phase 2:** the phone/iPad bottom places become **Open · Chart · Perform · Library**
>   (not Chart · Edit · Library · Tools). Edit is the Edit ⇄ Chart toggle on the chart; Tools
>   sits behind ⋯ in the header. **Decided by the owner, 2026-11-29.**
> - **Phase 4:** the sheet is called **Share** (not Export), in the family row order.
> - **Phase 5:** "⚙ Settings" becomes **Chart settings** (not "Chart style"), the same words
>   as Tab Translator.
> - **Phase 6:** the Stage theme reuses Tab Translator's dark tokens exactly; replace the 3
>   `confirm()` and 1 `prompt()` in `index.html` with toasts / inline fields.
> - **New Phase 7:** a chord sheet on tap, after re-vendoring `recognitionEngine.mjs`
>   (`readChord` is newer than the vendored copy).

---

## 1. Diagnosis (why this work exists)

The feature set is complete. **Navigation is the problem.** To reach a tool, a user
goes through four layers:

1. Stage tab (Capture / Prepare / Perform)
2. Stage heading
3. The per-stage **Advanced** toggle
4. The button itself

**Examples:**
- **Setlist:** Perform → Advanced → Setlist.
- **Song details:** edited in two places, the header form and the `Title:`/`Key:`
  lines in the chart text.
- **Export:** 8 buttons spread over two rows.
- **iPhone:** about 900 px of scrolling before the chart appears.

---

## 2. Done

### PR #387 — quick fixes (`claude/gifted-hamilton-2cl499`)
Merged 2026-11-29.

| # | Fix | Where |
|---|---|---|
| 1 | **Bar rows on iPad portrait and phone.** The CSS forced a 3- or 2-column grid (`!important`) over the renderer's per-row template. Rows still held N bars + N+1 barlines, so leftover cells wrapped onto a second grid line as stray barline stubs. Now the chart keeps its bars-per-row and the type scales instead (×0.85 tablet, ×0.66 phone). Scoped to `body:not(.exporting) .sheet, .sheet.realbook`, so PDF/PNG exports keep full-size type. | `index.html` tablet + phone media queries |
| 2 | **Orphan toolbar dividers removed.** Stage filtering hid the groups between the 5 `.toolbar-sep` divs, leaving stray vertical lines. The divs and their CSS are deleted; groups already space with `gap`. | `index.html` toolbar |
| 3 | **Status bar.** "Ready. v1.10.0 — iReal Pro…" becomes "Ready.". The off-palette blue box now uses the app palette with a state dot. Added `role="status" aria-live="polite"`. | `.status` CSS, `#status`, boot `setStatus` |
| 4 | **Help guide.** Removed references to the retired Slash Notation panel and to "Transpose (▲▼)". The quick start now follows Capture / Prepare / Perform + Advanced, and exports are listed where they actually live. | Getting Started guide |
| 5 | **Tuner icon.** The Tuner gets an inline stroke SVG (`.btnIcon`); it used to share 🎤 with Perform Lyrics. This is the first icon of the planned set. | `#btnTuner` |
| 6 | **Editor label.** "CSMPN Source (ChordSheet-compatible)" becomes "Chart text" (`<label for="source">`). | editor card |
| 7 | **Touch targets.** On touch screens (`@media (pointer:coarse)`): Import ▾ and the import-menu items are at least 44 px, and the ⓘ buttons get an invisible 44 px hit area (`::after`). | import CSS |

**Tests:** `tests/barGrid.test.mjs` now guards two things:
- no `.barlineRow` rule forces grid columns with `!important`;
- the small-screen type scaling does not apply during export.

**Merged** (2026-11-29). Simulator check on the live site: rows hold their bars on iPhone,
no stubs. Real iPad check still pending.

---

## 3. Remaining — in recommended order

Each phase ships as its own PR, under the same rules: business logic in `.js`
modules, not inline in `index.html`; all four gates green before every commit; touch
targets of at least 44 px.

### Phase 2 — Chart-first phone + iPad portrait layout ✅ built (2026-11-29, PR #388; simulator fixes in the follow-up PR)
Artboards 3, 4a; family layout on https://claude.ai/artifact/V6cspD2hdxLg4nRr7UEy3Q (3a).
- [x] **Four places** Open · Chart · Perform · Library replace Capture / Prepare / Perform
  (owner decision 2026-11-29). Internal ids stay `capture`/`prepare`/`perform` + new
  `library`, so `csmpn_stage`, the per-stage Advanced keys and backups keep working
  (`csmpn_appMode:library` added to `backupRestore.js` + `offlineStore.js`). Nav icons are
  the family stroke SVGs. The existing `.stageNav` *is* the bar (bottom < 1000 px, rail ≥ 1000 px).
- [x] **Library** holds Save, Load and **☰ Setlists** (opens the setlist panel, which is no
  longer `.power-only`; Backup/Restore/Stage Sheets live in it). Perform Lyrics moved to Perform.
- [x] **Edit ⇄ Chart** switch (`.viewSwitch`, < 1000 px) opens on Chart every load. Chart view
  hides the chart text and the song-details form; Edit hides the chart. Screen-only, and
  never during `body.exporting`.
- [x] **Mini player** (`#miniPlayer`, Chart place, < 1000 px): − Key + and ▶/■ above the bar,
  `env(safe-area-inset-bottom)`, extra bottom padding so the last row clears it. It clicks the
  toolbar's own buttons (one code path) and mirrors Play's state; the toolbar copies
  (`.mini-dup`) hide only where it shows. Hidden in print and `body.exporting`.
- [x] A `csm:handoff:v1` arrival lands on Chart (FAMILY-DESIGN.md §4).
- Measured (headless Chromium): first chart row on iPhone 390×844 at **345 px** (was ~900),
  iPad 820×1180 at 380 px; no horizontal overflow; desktop layout unchanged apart from the nav.
- Not done here: Tools behind ⋯ (Phase 5), song-detail chips (Phase 3), toast on arrival
  (Phase 6). **iOS Safari device check pending.**

### Phase 3 — Remove the duplicate song-details form
Artboard 2 (chips above the chart).
- [ ] Replace the `#hdrTitle/Composer/Key/Time/Tempo/Style` form with **tappable
  chips** above the chart. Tapping a chip edits that field, and the edit writes
  straight to the header line in the chart text. The chart text becomes the single
  source of truth.
- [ ] ⚠ **The `hdr` object is used outside the UI.** Find every reader with
  `grep -n "hdr\." index.html importPipeline.js renderer.js` (2026-11-29: ~25 uses in
  `index.html`, 6 in `importPipeline.js`, 3 in `renderer.js`). They include:
  - the header fill on import (`importPipeline.js`);
  - `applyHeaderToText()` / `readHeaderInputs()` (`index.html`);
  - export filenames (`hdr.title.value` in the PDF / ChordPro / Fake book / MusicXML
    downloads, which the Share sheet now triggers).
- [ ] On phones the form already hides in Chart view and shows in Edit (Phase 2), where it
  pushes the Chart/Edit switch down; the chips remove that problem too.

  Replace these with a parsed-header read (`parseCSMPN(sourceEl.value)`), and put
  the chip ↔ header-line sync in a pure, tested module.

### Phase 4 — One Share sheet (family name; was "Export") ✅ built (2026-11-29)
Artboard 4b. One **Share** button (Chart and Perform places, brand primary) opens a native
`<dialog id="shareSheet">`: bottom sheet under 1000 px, centred panel above.
- Row order = Tab Translator's (`docs/FAMILY-DESIGN.md` §3): **Print or save as PDF** with a
  **Fit on one page** toggle (writes `fbSettings.printFit`, synced with Chart settings) →
  Quick: PDF file · Image (PNG) · Copy text · Add to a setlist → For notation apps: MusicXML ·
  Fake book → As text: ChordPro → Advanced (folded): SVG.
- **Handlers unchanged.** The old buttons live in a hidden `.shareTargets` holder with the
  same ids; each row (`data-share="<id>"`) closes the sheet and clicks its button in the same
  tap (iOS needs that for print and clipboard). ChordPro, MusicXML and SVG left Advanced.
- `#btnPrintFloat` is now the floating **Share** button (follows `#btnShare`, opens the sheet).
- Brass Section stays a Perform tool (it is a generator, not an export).
- Guards: `tests/uiShell.test.mjs` (order, groups, every row drives an existing handler,
  close-then-click, float). Checked in Chromium at 390 / 820 / 1366 px.

### Phase 5 — Tools menu replaces stages + Advanced
Artboard 4c. **This is a structural decision: confirm it with the owner first.**
The stages and Advanced were added deliberately; the canvas gives the reasoning
for replacing them.
- [ ] Replace the Advanced disclosure with one **Tools** menu grouped by job, with
  search (⌘K on desktop):

  | Group | Tools |
  |---|---|
  | Practice | Perform Lyrics · Play-Along · Tuner · Tune Trainer |
  | Notation editors | ChordSlashML · ABC · Tab View |
  | Arrange & convert | Brass Section · Real Book layout · Scaffold rhythm · Decode / Link → Tab Translator Pro |
  | Last import | Import Details |

- [ ] **Merge the 3 ChordSlashML buttons** (Help / Editor / Quick Start) into one
  editor with Help and Quick Start as tabs.
- [x] ~~Library switcher~~ — done differently in Phase 2: the **Library place** holds Save,
  Load and ☰ Setlists (Setlists panel = setlist, Stage Sheets, Backup & Restore). Left: give
  the Library place its own song list instead of the `prompt()` in `btnLoad`.
- [ ] Rename "⚙ Settings" to **Chart settings** (family name, sliders icon) and attach it
  to the chart. Move app-level preferences into a ⋯ menu.
- Already out of Advanced: ChordPro, MusicXML and SVG exports (Share sheet, Phase 4).
- [ ] **Retire the power-mode PIN** (owner, 2026-11-29: "never even useful"). Remove
  `loadPowerPin`, `#pin-modal` and the PIN's storage key (also from the backup whitelist if
  listed); the Tools menu needs no PIN.
- [ ] ⚠ The `body.power-mode` / `.power-only` classes and `data-stage-item`
  (`ui.css`) drive visibility everywhere. Remove them only after every control has
  a new home. Grep for `power-only` and `data-stage-item` first.
- [ ] Update the Getting Started guide again to match.

### Phase 6 — Visual refinements (low cost)
Artboard 6. About 6 KB of CSS + SVG in total, no new web fonts, no extra JavaScript,
nothing under `@media print`.
- [ ] **Button tiers:**
  - Primary: accent fill, one per screen (**Share** — already styled `accent cta`).
  - Secondary: ink outline (Import).
  - Quiet: regular weight (everything else).
  - Transport: ink pill, playback only.
- [ ] **Paper sheet:** remove the card-inside-a-card frame around `#preview`. Use
  one white sheet with a two-layer shadow.
- [ ] **Stage theme:** a dark, high-contrast theme for dim stages, done as a
  CSS-variable swap. Print always stays black on white. Highlight the current bar
  during Play / Play-Along.
- [ ] **Icon set:** replace the remaining emoji with about 12 inline stroke SVG icons
  (`.btnIcon`, already added). Emoji still in the UI:
  - 🎤 (Perform Lyrics, Stage Sheets)
  - 🎧 (Play-Along)
  - 🎺 (Brass)
  - 🎸 (Tab View)
  - ⊞ ★ ♩ 📖 ⬇ ⎙ ⚙
- [ ] **Motion:** 120 ms on interface elements only, none on the chart, and off under
  `prefers-reduced-motion`. No `backdrop-filter` and no animated gradients (both are
  costly on older iPads).
- [ ] **Version chip:** remove the duplicate `v1.10.0` from the title bar and move it
  to an About entry.
- [ ] **Toasts instead of blocking dialogs:** `grep -n "confirm(\|prompt(" index.html`
  (2026-11-29: `prompt` in Load, `confirm` in setlist remove / Clear All, plus the Real Book
  layout confirm). Use a toast with **Undo** for destructive actions (family rule).
- [ ] Small: the setlist panel's ✕ close is below 44 px; Edit view shows the song-details
  form above the "Chart" heading (goes away with Phase 3).

---

## 4. Known open items / checks
- **iOS Safari device checks** — see "Start here" above.
- **`docs/FAMILY-DESIGN.md` §5** (order of work) has no ✅ marks yet for Pro's steps 2 and 4.
  It must stay identical in all three repos, so tick them in all three in one session.
- **Real Book:** its existing phone scale (×0.66) and tablet scale (×0.85) now match
  the standard chart. Check that Real Book print-fit (`realBook.js`
  `printWithAutoFit`) is unaffected. It writes `--fb-font-scale` on `<html>`, and
  the screen rules override it on `.sheet`, but only on screen, so print is safe.
- **Wide bars-per-row on phone:** a user with 6 or 8 bars/row now gets horizontal
  scroll on a phone, where the old CSS forced 2 columns (and broke rows). Consider
  capping bars-per-row on phone inside the renderer, as a re-chunk rather than CSS,
  if this comes up.

## 5. How to verify a phase
```bash
npm ci
npm run lint && npm run format:check && npm run build && npm run test:all
```
Render at 390×844 (iPhone), 820×1180 (iPad portrait), 1366×900 (desktop) with
Chromium/Playwright. Screenshot each of the four places, with Advanced both open
and closed, and open the Share sheet. Final sign-off happens on a real iPhone/iPad in Safari, because
print-to-PDF is the primary export path.

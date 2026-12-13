# UI Redesign — Handoff

> Status as of **2026-11-30 (Phase 6 built)**. Target devices: **iPad and iPhone first**
> (iOS Safari), desktop second. Primary track is `index.html` (see `CLAUDE.md` →
> Architectural Principles).

## ▶ Start here (next agent)

**Done and merged to `main`:** quick fixes (PR #387) · **Phase 2** chart-first layout +
four places Open · Chart · Perform · Library (PR #388) · simulator fixes (PR #389) ·
**Phase 4** Share sheet (PR #390) · **Phase 3** song details as chips (PR #392) · **Phase 5** Tools
sheet, Advanced + PIN retired, ChordSlashML tabs, Chart settings, Library song list (PR #393).
**Built on branch `claude/keen-hopper-wwytmq`:** **Phase 6** polish — toasts with Undo (no
`alert`/`confirm`/`prompt` left), Stage theme, current-bar highlight during Play, button tiers,
paper sheet, icon set, 44 px targets (see §3). Details of each are in §3 below.

**Phase 7 — chord sheet: built (2026-12-13, branch `claude/brave-turing-cmttg0`).** `recognitionEngine.mjs`
re-vendored from Tab-Translator-Pro main (provenance updated; all tests unchanged). Tap a chord on the fake-book
chart → `<dialog id="chordSheet">` (Share-sheet classes, bottom sheet on phones): notes + intervals (from the family
chord grammar), the slash bass, **Hear it** (`AudioPlayback` one strike), diagram when one is known
(`renderChordDiagramHtml`), **Could also be** (the engine's `readChord` on the chord's voicing — exact fits only, e.g.
C6 → Am7/C; loaded on first tap via `RecognitionBridge.loadEngine`), **Change chord**: *this one* (the tapped
occurrence, only when the text's chords line up with the drawn ones — `ChordSheet.isAligned`; a `(A B)x2` repeat is
drawn twice, so then only *every*) or *every copy* (same chord name by the grammar). A change rewrites the chart text
+ fires its input event; Undo toast (reverts only if the text hasn't changed since). Pure core `chordSheet.js`
(`tests/chordSheet.test.mjs`, 11 tests, mutation-checked); chords carry `data-chord` (`renderChordToken`); guards in
`tests/uiShell.test.mjs`. Checked in Chromium at 390 / 820 / 1366 (no overflow, no console errors).
**Slash-Rhythm chords: tappable (2026-12-13, branch `claude/nice-goodall-o6x4xq`).** `hrChordText` tags each named
chord with `data-chord` = the core the sheet reads (`ChordSheet.chordCore`: marks and "annotations" off, so the drawn
list lines up with the text and *Change this one* works) on the `<text>` and on a transparent `.hrChordHit` rect
(≥ 44 × 34 user units, clipped to the room before the next chord in a split bar); `data-ci` stays on the text only.
`{hybrid}` event chords are drawn but **not** tappable (the sheet edits bar lines, not `(chord)` tokens in `{hybrid}`
blocks — teaching chordSheet.js those is the next step). Also fixed: the Slash-Rhythm page card overflowed a phone
(816 px on 390; iPad portrait too) → it scales to the screen under 900 px (screen only, not `body.exporting`/print);
an empty **Could also be** showed under every chord with no other name (`display:flex` beat `hidden` →
`.chordSheet [hidden]`); fake-book chords get a ±10 px vertical touch area on `pointer: coarse`. Checked at 390 / 820 /
1366 (tap F → sheet → Change this one → `Am_Fmaj7`; no overflow; no console errors). Tests in
`tests/hybridRenderer.test.mjs` + `tests/uiShell.test.mjs` (mutation-checked).
**Not yet:** tapping `{hybrid}` event chords; match % is not shown (a written chord always fits its own voicing);
**device check** (tap targets on a real phone, Hear it with the silent switch).

**Before any UI change, read `docs/FAMILY-DESIGN.md`** (identical in all three repos) and
check the change against Tab Translator Pro and Chord Sheet Maker. Family names: Open,
Chart, Edit, Perform, Library, **Share** (never "Export"), **Chart settings**, chord sheet,
toasts with Undo.

**Pending real-device checks (iPhone + iPad Safari) — nobody has done these yet:**
- Tools sheet: Tuner (microphone) and Play-Along (file picker) opened from a Tools row — both run
  inside the same tap after the sheet closes; only real Safari can confirm the permission prompts.
- Song-detail chips: tap a chip, type, tap Done on the iOS keyboard (Enter) or tap away
  (blur) — both must save; the field must not zoom the page (it is 16 px for that reason).
- Share sheet: print / save as PDF from the sheet (each row clicks its export inside the
  same tap; only real Safari can confirm print + clipboard still work).
- Print-to-PDF of a chart in general, and the Real Book "Fit on one page" path.
- 44 px touch targets under `pointer: coarse`.
- Phase 6: the Stage theme in a dark room (contrast, the chart colours); a toast's Undo under
  VoiceOver; the bar highlight following Play on a long chart (it scrolls the bar into view);
  Undo of a backup restore after the reload (the snapshot is in `sessionStorage`).

**How the last session tested on iOS without a device:** the Limrun MCP server
(`mcp__Limrun__create-ios-simulator`, `ios-open-url`, `ios-use`,
`ios-screenshot-and-element-tree`) runs a cloud iPhone simulator (iOS 26 Safari) against the
live site `https://quantumq1981.github.io/chord-sheet-maker-pro/`. Creating an instance
needs the owner's OK (it runs on their account). Read the **element tree**, not only the
screenshot: it is how the hidden-but-announced PIN dialog was found. The simulator cannot
show the print dialog.

**Every PR:** branch from `origin/main`, run all four gates
(`npm run lint && npm run format:check && npm run build && npm run test:all`, currently
**1044 + 486**), render at 390×844 / 820×1180 / 1366×900 with Playwright, add guards to
`tests/uiShell.test.mjs`, update this file + `CLAUDE.md`.

**Patterns to reuse (don't reinvent):**
- *Re-trigger, don't rewrite:* a new control that does an existing job clicks the original
  button (mini player → toolbar buttons; Share rows → `.shareTargets`). One code path.
- *Stage visibility:* `data-stage-item="prepare perform"` etc. (`ui.css` top). Stage rules
  only hide. Print reverts them (`ui.css` `@media print`), so any new screen-only control
  needs an id-level `display:none` in print (see `#miniPlayer`, `#shareSheet`).
- *Phone rules* live in `ui.css` `@media screen and (max-width: 999px)` and must not touch
  `body.exporting` (PDF/PNG capture).
- *Tools:* a new tool = its button (hidden in `.toolTargets`, with its handler) + one
  `data-tool` row in the right `#toolsSheet` group. `data-panel` = the panel its button toggles
  (an open panel is only scrolled to); `data-focus` = an element to scroll to.
- *Messages:* `showToast({ text, tone, action:{label, fn}, onCommit, ms })` (toast.js). A destructive
  action happens (or hides) now and commits in `onCommit`; Undo is the action. Never `alert` /
  `confirm` / `prompt` (guarded).
- *Colours:* use the tokens (`--paper`, `--paper-ink`, `--chord-ink`, `--hover`, `--on-accent`,
  `--danger`, …), never a literal — the Stage theme swaps them. A new screen colour also goes in the
  print / `body.exporting` reset if it can reach the chart.
- *Icons:* `data-icon="print"` on a button (icons.js decorates it), or `Icons.svg('print')` in code.
- *Pop-ups:* native `<dialog>` + `showModal()` (the Share and Tools sheets). An old-style overlay must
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

### Phase 3 — Song details as chips ✅ built (2026-11-29, branch `claude/keen-hopper-wwytmq`)
Artboard 2 (chips above the chart).
- [x] The `#hdrTitle/Composer/Key/Time/Tempo/Style` form, the `hdr` map and its two-way
  mirror (`applyHeaderToText` + the per-field listeners) are gone. **The chart text is the
  only copy.** `#songChips` (first child of `.previewWrap`, above `#preview`) shows
  Title · Composer · Key · Time · Tempo · Style; an empty field is a dashed "+ Key" chip.
- [x] **`songDetails.js`** (`window.SongDetails`, pure, `tests/songDetails.test.mjs`):
  `readSongDetails(text)` and `setSongDetail(text, field, value)`. An edit changes exactly
  one line: in place (an `Artist:` line keeps its label); a cleared field's line is removed;
  a new line goes inside the header block in the order Title · Composer · Style · Tempo ·
  Time · Key; a title read from the first line (no `Title:` line) is replaced by a `Title:`
  line, and header lines typed under such a title are part of the header block (a browser
  run caught this case). Line breaks in a value are flattened, so a chip can't inject lines.
  `Tempo Map:` is never read as the tempo. Every other line is left as it was.
- [x] Readers moved to the text: `songDetails()` (index.html) feeds the export filenames
  (PDF / PNG / ChordPro / CSMPN / MusicXML / SVG) and Brass; `readHeaderInputs()` stays as a
  thin wrapper over it. **`importPipeline.js` PDF import** used the form as a sanitiser
  (`extractHeaderFromText(hdrText, true)` then `readHeaderInputs()`); with no form that
  would read the PREVIOUS chart, so it now uses `extractHeaderFromText(hdrText, false)`'s
  return value. `extractHeaderFromText` no longer writes DOM fields (the param stays).
- [x] Glue: a chip tap swaps in an `<input>` (16 px — no iOS zoom; `enterkeyhint="done"`;
  numeric keypad for Tempo). Enter / blur save, Escape cancels, focus returns to the chip.
  A save sets `sourceEl.value` and fires the same `input` event as typing (preview, draft
  save, mini player key, Play stop all follow). Chips re-render from a `MutationObserver` on
  `#preview` (the mini player's pattern) and never while a field is being edited.
- [x] Phone/iPad (< 1000 px): one sideways-scrolling row; 44 px under `pointer: coarse`.
  Hidden in print (`ui.css` print block + index.html print list) and during `body.exporting`.
  The dead `.row` CSS (4 rules) is removed. Shipped in `sw.js` PRECACHE + CI check/copy lists.
- Measured (headless Chromium, Amazing Grace test chart): no console errors, no horizontal
  overflow at 390 / 820 / 1366 px; the chip row costs ~56 px above the chart on a phone
  (first chart row ≈ 520 px at 390×844 with a 4-line header). A ChordPro download from the
  Share sheet is named from the chip-set title (`Blue Sky.chopro`).
- Not done: Key chip as a picker (plain text now). (Chip-edit Undo: done in Phase 6.)
  **iOS Safari device check pending.**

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

### Phase 5 — Tools sheet; Advanced and the PIN retired ✅ built (2026-11-29, branch `claude/keen-hopper-wwytmq`)
Artboard 4c. Grouping approved by the owner (2026-11-29).
- [x] **Tools sheet** (`<dialog id="toolsSheet">`, the Share sheet's classes; bottom sheet < 1000 px):
  opened by **⋯ Tools** (top right, `#btnTools`) or **Ctrl/⌘ K**; search field (focused only from
  the keyboard; Enter runs the first match).

  | Group | Rows |
  |---|---|
  | Practice | Perform Lyrics · Play-Along · Tuner · Tune Trainer (opens ABC, scrolls to the trainer) |
  | Notation editors | ChordSlashML · ABC notation · Tab View |
  | Arrange & convert | Brass Section · Real Book layout · Scaffold rhythm (opens Chart settings at the scaffold) · ChordMark to chart · Read a tab / Link a recording with Tab Translator Pro ↗ |
  | Last import | Import Details (greyed out until a file is imported) |

  *ChordMark to chart* had no group in the brief; it went into Arrange & convert.
  Rows click the original buttons, now hidden in `.toolTargets` with their ids and handlers;
  a row closes the sheet first, in the same tap (mic + file pickers on iOS). A row whose panel
  is already open only scrolls to it (the button would toggle it shut).
- [x] **Advanced, `power-only` and the PIN are gone:** `btnAdvanced`, `applyAppMode` & co., the
  per-stage `csmpn_appMode:*` keys (also out of the backup + offline whitelists), the second
  toolbar row, `#pin-modal`, `loadPowerPin` & co., the PIN field in settings, the
  `body.user-mode .power-only` rule and all 28 `power-only` classes. The old keys
  (`csmpn_powerPin`, `csmpn_appMode*`) are removed from storage once on load. The extra Import
  items and the former Advanced-only Chart settings fields are now always shown.
- [x] **ChordSlashML is one editor** with **Editor · Help · Quick Start** tabs (`#csmlTabs`): the
  three panels sit together, only one is open at a time (a MutationObserver closes the others
  whatever opened the panel — a tab, a Tools row, a "Try this →" example, a `.csml` import).
- [x] **Chart settings** (family name, sliders icon) replaces "⚙ Settings" / "Fake Book Settings".
- [x] **Library song list** (`libraryList.js`, `window.LibraryList`, pure + tested) replaces the
  Load `prompt()`: newest first, composer · key · saved date, a find field past six songs; a tap
  loads the song and opens Chart. Load scrolls to the list.
- [x] Getting Started guide updated (Tools, Chart settings, Library list, ⌘K).
- Not done: app-level preferences in a ⋯ menu (there are none left once the PIN is gone; About /
  version: done in Phase 6, Tools → App → About); deleting a song: done in Phase 6 (Delete + Undo).
- Measured (headless Chromium, 390 / 820 / 1366 px): no horizontal overflow, no console errors
  (the ABC soundfont CDN is blocked in the sandbox); 44 px Tools button under touch.
  **iOS Safari device check pending.**

### Phase 6 — Polish ✅ built (2026-11-30, branch `claude/keen-hopper-wwytmq`)
- [x] **Toasts with Undo** (`toast.js`, `window.Toast` / `showToast`, pure queue + tested; same contract
  as Tab Translator's): an action ends a toast without committing, a timeout or ✕ commits; at most 3.
  `#toastHost` is an `aria-live` region above the stage nav and mini player; never printed.
  - Real Book layout: applied at once, Undo puts the old chart text back.
  - Setlist Clear All: cleared at once, Undo puts the charts back.
  - Restore a backup: a snapshot of what is on the device goes to `sessionStorage`, the backup is
    applied and the page reloads; the toast after the reload offers Undo
    (`BackupRestore.revertToSnapshot`, tested — it also removes keys the restore added). If the
    snapshot can't be kept, nothing changes until the toast's **Restore** is tapped.
  - Library: each saved song has a Delete (trash icon); the row hides now, the song is deleted when
    the toast ends (`LibraryList.songKey` / `removeSong`, tested). Undo brings it back.
  - Song-detail chips: every edit offers Undo (puts the old value back).
  - Handoff arrival (`?import=handoff`, FAMILY-DESIGN §4): "Opened from Tab Translator Pro — …" with
    Undo (back to the chart, and library, that was there).
  - No `alert` / `confirm` / `prompt` anywhere (guarded across index.html and every root .js).
- [x] **Stage theme** (`theme.js`, tested): `<html data-theme="stage">` swaps the tokens — the Stage
  column of FAMILY-DESIGN §2 exactly; `--stamp-tint` is a dark brand tint there (it sits behind
  light text). Applied in `<head>` before first paint; Tools → App → **Stage theme** (a switch, with
  Undo). The chart sheet's colours follow the theme only while left at their defaults
  (`Theme.sheetColor`); a colour picked in Chart settings is kept. **Print and image/PDF exports put
  the Desk tokens back** (`@media print` and `body.exporting`). Slash-Rhythm View's SVG pages stay
  white paper (they are what exports).
- [x] **Current bar during Play**: the schedule carries `barStarts` (`AudioPlayback.barAt`, tested);
  the player exposes `elapsed()`; the sounding `.measure` gets `.isNow` and is scrolled into view.
  Only when the page's real bars (padding cells are `.isPad`) and the schedule's bars agree in number —
  otherwise nothing is highlighted. Not on Slash-Rhythm View (SVG); Play-Along already lights chords.
- [x] **Button tiers**: Primary `.accent` (Share; Import in Open), Transport `.secondary` (ink pill —
  Play, Perform Lyrics, Setlists), Quiet `.outline` / plain (regular weight, hairline). Interface font
  is now `system-ui`.
- [x] **Paper sheet**: the card around the chart is gone; `.sheet` is the one page with a two-layer
  shadow (`--paper-edge` hairline; on Stage the line colour).
- [x] **Icon set** (`icons.js`, tested): the FAMILY core set (Open, Chart, Listen, Perform, Library, Share,
  Chart settings, Tuner, Play, Loop, Close, Tools) + print, book, mic, download, upload, trash, up, down,
  stop, reset. `.btnIcon` carries the stroke style. Emoji removed from buttons, headings and the guide;
  ♭/♯ and arrows in text stay (they are text).
- [x] **Motion**: 120 ms, transform/opacity only (a press scale on buttons, the toast rise); the old
  background / max-height transitions are gone; all off under `prefers-reduced-motion`.
- [x] **Version → About** (Tools → App → About); the header shows the name only.
- [x] **44 px** on touch: toolbar buttons (were 35–42 px on phones), every panel's Close, the setlist
  panel's buttons and row buttons (the row wraps so titles stay readable).
- Measured (headless Chromium, 390 / 820 / 1366 px, Desk and Stage): no overflow, no console errors;
  Stage computed colours = the tokens; print computed colours = black on white.
  **iOS Safari device check pending.**

---

## 4. Known open items / checks
- **iOS Safari device checks** — see "Start here" above.
- **`docs/FAMILY-DESIGN.md` §5:** Pro's steps 2, 4, 3 and 5 are ticked ✅ 2026-11-29 and step 6
  ✅ 2026-11-30 in all three repos (files identical). Tick 7 the same way.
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

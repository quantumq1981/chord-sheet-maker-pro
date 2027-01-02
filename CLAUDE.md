# SESSION START — PRIORITY REFERENCE
> Read this section first every session. Full roadmap: `docs/archive/OPP_ROADMAP.md`

---

## 🎸 The Chord Sheet Maker Pro App Family

These three repositories are **one product family** — a music-chart pipeline that
shares a common GitHub Pages origin (`quantumq1981.github.io`), a versioned
same-origin `localStorage` handoff contract, and **CSMPN** as its lingua franca.
The family is **recognize → write → finish** (was "normalize" until 2026-12-02):

| Repo | Role in the family | Stage |
|------|--------------------|-------|
| **Tab-Translator-Pro** | Recognition front-end — decodes tab / PDF / Guitar Pro (3–8 / GPX) / Power Tab / MusicXML into chord charts; exports CSMPN, CSML, ChordPro, ABC, MusicXML. | **Recognize** |
| **chord-sheet-maker** | The family's **score & tab editor** (since 2026-12-02; was the converter workbench) — opens MusicXML / MXL / Guitar Pro / Power Tab / ChordPro, draws notation + tab with AlphaTab, plays it, edits tab by hand (Write: cursor, fret keypad, lengths, bars, undo), shares Guitar Pro / MIDI / MusicXML / AlphaTex / ChordPro / CSMPN; Write extras and MIDI input next. | **Write** |
| **chord-sheet-maker-pro** | The finishing app — fake-book layout, Slash-Rhythm View, audio playback, print/PDF, setlists; native CSMPN + ChordSlashML authoring. The stage. | **Finish** |

**Shared rails:**
- **CSMPN** (Chord Sheet Maker Pro Notation) is the canonical interchange text; ChordPro / MusicXML / CSML ride alongside.
- **Same-origin localStorage handoff** — forward `csm:handoff:v1` (→ Pro, `?import=handoff`), reverse `ttp:decode:v1` (→ Tab Translator, `?import=decode`, optional `intent: "link"` = open the score ready to link a recording) and edit `csm:edit:v1` (→ Chord Sheet Maker's Write, `?import=edit`). Versioned; any same-origin sender interoperable. Canonical spec: `chord-sheet-maker/docs/HANDOFF-CONTRACT.md` (up to date as of 2026-10-26: `parts[]`, `Tempo Map:`, `csm:lyrics:v1`).
- All three are **client-side, iOS-Safari-first, zero-server** static web apps on GitHub Pages.
- **Shared design rules — `docs/FAMILY-DESIGN.md`** (the same file in all three repos; change all three together). One name per thing (Open · Chart · Listen/Write/Perform · Library, Share, Chart settings, chord sheet, toasts), two themes with one brand orange (Desk `#b8350f` / Stage `#ff6b35`), Share-sheet order, the cross-repo order of work and a checklist for every UI change. Family design canvas: https://claude.ai/artifact/V6cspD2hdxLg4nRr7UEy3Q (private). **Before any UI work in this repo, read it and check the change against the other two apps.**

**This repo is the family's finishing app (the "stage").**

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

## Project Identity
- **App:** Chord Sheet Maker Pro — music finishing app (not a primary converter)
- **Developer:** iOS 16+ (iPhone/iPad) — no local console. GitHub Actions = the CI console.
- **Branch:** each session works on its own `claude/…` branch cut from `origin/main` (one PR per phase)
- **Optimization persona:** Opp the CoderOptimizer — prioritize clean architecture, performance, correctness

## Sprint 1 — Foundation Hardening ✅ COMPLETE
| # | Task | Status |
|---|------|--------|
| 1.1 | GitHub Actions CI/CD (`.github/workflows/ci.yml`) | ✅ DONE |
| 1.2 | ESLint + Prettier setup | ✅ DONE |
| 1.3 | Parse cache audit | ✅ N/A — already correct |
| 1.4 | Source maps in `vite.config.ts` | ✅ DONE |
| 1.5 | `tsconfig.test.json` covering `src/` + `tests/` | ✅ DONE |

## Sprint 2 — Mobile & Performance ✅ COMPLETE
| # | Task | Status |
|---|------|--------|
| 4.4 | Font loading fix (`preconnect` + `swap`) | ✅ DONE |
| 4.5 | Lazy-load CDN libs (abcjs, VexFlow) | ✅ DONE |
| 4.1 | Responsive breakpoints (`ug-pro-importer.html`, `validate.html`) | ✅ DONE |
| 4.2 | Print stylesheet hardening (slash notation SVG, section orphans) | ✅ DONE |
| 4.3 | iOS Safari SVG export fix (replace html2canvas for slash notation) | ✅ DONE |

## Current State (2026-07-15)
- **MusicXML chart import (2026-09-28):** `importMusicXML`/`importMXL` select one
  score part (written harmony first, then the part with simultaneous notes).
  Explicit `<harmony>` takes priority in each bar; bars without harmony use
  `ChordTheory` on simultaneous pitched notes and leave single-note melody
  onsets unguessed. Multi-part measures no longer concatenate. The vendored
  Tab Translator engine is pinned by `recognitionEngine.provenance.json` and
  regression-tested for the current key analysis and true MusicXML timing.
- **1,427 tests passing** (`npm run test:all`, 2026-10-25) — 941 npm-test + 486 test:parsers; latest work: tempo map + parts[] handoff (see the end of this file); earlier: Sprint 19 import-quality arc (PRs #339/#340/#341 — UG Pro PDF recovery, cross-track harmony recovery, bass-priority chord analysis + key-aware spelling; see "SPRINT 19 CHANGES" below)
- `chordTheory.js` is now the family's **harmonic analysis engine**, not just data: `inferKeyFromChords`, `recognizeChordFromPcs` (bass-priority + tritone bias + inversion slashes), `keyFifths`, `spellPcForKey`
- `tests/gpCsmpnConverter.test.mjs` — 53 tests for GP→CSMPN pure helpers (flat names, new patterns, slash chords, tuplets, repeats, voltas)
- `tests/musicXmlExport.test.ts` — 8 new repeat/volta tests (51 total); `musicXmlExporter.ts` now emits repeat barlines + ending brackets
- `tests/chordProcessingUtils.test.mjs` — 4 new `parseBarStructures` volta tests
- `tests/abcParser.test.ts` added — 21 new tests for modal key conversion + multi-voice extraction
- **CI now syntax-checks root JS files** (`node --check`) — catches browser SyntaxErrors before GitHub Pages deploy
- **The app is `index.html` and the root scripts.** The React track (`app.html`, `src/`) and three standalone importer pages were retired 2026-12-28 (last section); older sections still describe them.
- **iOS-only usage:** All features must work in Mobile Safari (iPhone/iPad). Primary export path is iOS Safari print-to-PDF.

## Architectural Principles (enforce on every change)
1. `importUGProPDF` in `importPipeline.js` is the one PDF importer. **What ships is one list: `PRECACHE` in `sw.js`** (`scripts/assemble.mjs` copies it; tests fail on a root script that isn't in it)
2. **`index.html` is the canonical location for all slash notation + MusicXML export work** — the developer uses iOS/iPad only; feature logic lives in `settings.js`, `renderer.js`, or `importPipeline.js` — not inline in `index.html`.
3. All dynamic HTML in `index.html` must pass through `escapeHtml()` — no raw interpolation
4. Tests before features — every new exported function gets a corresponding test
5. iOS Safari is the **primary browser** — always verify `.xml` (not `.musicxml`) download extension and `text/xml` MIME type so iOS opens the file in notation apps
6. Third-party libraries load on first use through `cdnLibs.js` (`await window.CdnLibs.load('jspdf')`), never from a `<script>` tag in index.html, and every
   `getDocument` call keeps `isEvalSupported: false` (see the 2026-12-28 section at the end)
7. **Before every commit run all four:** `npm run lint` · `npm run format:check` · `npm run build` · `npm test` — GitHub Actions is the only CI console (no local terminal on iOS)

## Quick Reference: Key Files
| File | Purpose |
|------|---------|
| `index.html` | Legacy monolith — fake-book shell, event wiring, slash notation IIFE, self-tests |
| `settings.js` | Fake Book Settings state: `fbSettings`, font maps, `applyFBSettings`, `setStatus`, `filterLyricsLines` |
| `renderer.js` | CSMPN HTML renderer: `renderDoc`, `updatePreview`, VexFlow notation helpers |
| `libraryList.js` | The Library place's song list (`window.LibraryList.listSongs`, pure): newest first, header-derived meta, find |
| `toast.js` | Toasts with Undo (`window.Toast`, `showToast`): pure queue (max 3; action = no commit, timeout/✕ = `onCommit`) + the `#toastHost` glue |
| `theme.js` | Desk / Stage theme (`window.Theme`): stored choice, `applyTheme` (`<html data-theme>`), `sheetColor` (a default sheet colour follows the theme) |
| `icons.js` | The family icon set (`window.Icons`): path data, `svg(name)`, `decorate()` for `[data-icon]` |
| `songDetails.js` | Song details (Title/Composer/Key/Time/Tempo/Style) read from + written to the chart text's header lines (`window.SongDetails`, pure) — the chips above the chart |
| `roadMap*.js`, `arrangement.js`, `arrangeCommands.js`, `mediaSync.js`, `musicXmlForm.js` | Road Map (Perform): the song's form, versions for a gig, recordings by section. `docs/ROAD-MAP.md` |
| `importPipeline.js` | All format importers: `SongModel`, `extractHeaderFromText`, `importUGText`, `importChordPro`, `importMusicXML`, `importIRealPro`, `importUGProPDF`, etc. |
| `chordSlashMLRenderer.js` | Browser IIFE bundle: ChordSlashML parser + SVG renderer + LilyPond + MusicXML + CSMPN transpiler; exposes `window.csml` |
| `scripts/assemble.mjs` | Builds `dist/` from the one list in `sw.js`; checks every script parses |
| `importGuitarPro.js` | Guitar Pro binary importer (browser module): lazy AlphaTab CDN load, GP→CSMPN with {tab} + {hybrid} blocks |
| `tests/` | Node.js native test runner (`npm test` runs every `tests/*.test.mjs`) |
| `docs/archive/OPP_ROADMAP.md` | Full 7-phase optimization roadmap with sprint tracker — update it as work completes |

## Sprint 3 — index.html Decomposition (Part 1) ✅ COMPLETE
| # | Task | Status |
|---|------|--------|
| 2.1A | Extract utils.js (debounce, escapeHtml, SongModel, etc.) | ✅ DONE — 6 pure fns, index.html −60 lines |
| 2.1B | Extract chordProcessing.js (~800 lines) | ✅ DONE — 18 fns, index.html −659 lines total |
| — | Fix 2 react-hooks/exhaustive-deps warnings in App.tsx | ✅ DONE |
| 5.1 | Add error-path + edge-case tests for parsers | ✅ DONE — 21 new edge-case tests (51 total) |

## Sprint 4 — React App Optimization ✅ COMPLETE
| # | Task | Status |
|---|------|--------|
| 2.1C | Extract csmpnParser.js from index.html | ✅ DONE — index.html 7,299 lines (−74) |
| 3.1 | App.tsx decomposition → hooks + views | ✅ DONE — 1,145 lines (was 1,598 after merge); `useOsmdRenderer` + `useExportActions` + `osmdHelpers` + `appTypes` extracted |
| 3.3 | React error boundaries (ImportErrorBoundary, SlashNotationBoundary) | ✅ DONE |

## Sprint 8 — Guitar TAB Staff ✅ COMPLETE (tasks 8.1–8.5)
| # | Task | Status |
|---|------|--------|
| 8.1 | `csmpnParser.js`: `parseTabVoicings()` + `{tab}` block parsing (single-line and multi-line) | ✅ DONE — 2026-04-21; emits `{type:'tab', voicings}` blocks |
| 8.2 | `buildSnSections()`: `pendingTabVoicings` state; `{type:'tab'}` forwarded to section objects | ✅ DONE — 2026-04-21 |
| 8.3 | New SVG primitives: `tabStaffLines`, `tabClefLabel`, `tabFretNum`, `tabSlashMark`, `lookupTabVoicing`; TAB layout constants | ✅ DONE — 2026-04-21; TAB_GAP=10px, TAB_STAFF_H=50px, TAB_SEP=14px |
| 8.4 | `renderRow()`: `tabVoicings` param; `barH` extends barlines through TAB staff; TAB staff renders below slash staff | ✅ DONE — 2026-04-21 |
| 8.5 | `renderSlashNotationHtml()`: `rawChords` + `tabVoicings` in row objects; variable row heights | ✅ DONE — 2026-04-21 |
| 8.6 | Capo marker on TAB nut line | ✅ DONE — 2026-04-21; `toRoman()` + `tabCapoMarker()` in IIFE; `Capo` meta field parsed in `csmpnParser.js` (int + Roman numeral); `renderRow` 12th param `capoNum`; `renderSlashNotationHtml` tracks `firstTabRowDone` |
| 8.7 | Chord diagram grids above first system | ✅ DONE — 2026-04-21; `chordDiagramSvg()` renders 6-string fingering boxes (nut/fret-shift, open/muted indicators, finger dots); `allVoicings` Map collects unique voicings; `diagAreaH` computed dynamically; diagrams flow across the top of the SVG |
| 8.8 | MusicXML export extended with TAB frame data | ✅ DONE — 2026-04-21; `buildFrameXml(voicing)` generates `<frame>` elements (6 strings, 4 frets, `<first-fret>` when not at nut); `buildMusicXml()` extracts `rawTokens` per bar and injects `<frame>` inside each `<harmony>` when a voicing is available |

### Sprint 8 TAB Syntax
Add a `{tab}` block directly after (or before) any section's bar content:
```
- Verse
| G | G | C | D |
{tab
  G: 3,2,0,0,0,3
  C: x,3,2,0,1,0
  D: x,x,0,2,3,2
}
```
Strings ordered high-e (string 1, top line) → low-E (string 6, bottom line).
Values: integer fret, `x` (muted), `-` (not played/skip).
Sections without a `{tab}` block render as normal slash notation.

## Sprint 6 — Standalone Pages, Repeat Expansion & Security ✅ COMPLETE
| # | Task | Status |
|---|------|--------|
| 6.1 | `ug-txt-importer.html` — standalone UG text → CSMPN converter page | ✅ DONE — 2026-04-21; dark UI, Convert/Copy/Download, loads `utils.js`/`chordProcessing.js`/`importPipeline.js` |
| 6.2 | D.C./D.S./Coda repeat expansion in `csmpnParser.js` + `src/parsers/csmpnParser.ts` | ✅ DONE — 2026-04-21; `expandCSMPNRepeats` / `expandCsmpnRepeats` + 8 new tests (176 total) |
| 6.3 | `scripts/oemer_helper.py` security hardening | ✅ DONE — 2026-04-21; rate limiting (10 req/min), image count (max 20), file size (max 10 MB), CORS after_request hook, path sanitization |

## Sprint 5 — Converter Decomposition & Unification (In Progress)
| # | Task | Status |
|---|------|--------|
| 5.1 | Split `musicXMLtochordpro.ts` (1,309 lines → 5 modules) | ✅ DONE — `types` · `chordExtractor` · `xmlParser` · `formatter` · `pipeline`; barrel re-export preserves all importers |
| 5.2A | Port HTML v1.2 algorithm improvements to `ugProPdfImporter.ts` | ✅ DONE — PR #145 (2026-04-20) |
| 5.2B | Create Vite build artifact: `ug-pro-importer.html` root shell + `src/pages/ugProImporterPage.tsx` entry | ✅ DONE — 2026-04-20 |
| 5.2C | Update `vite.config.ts` multi-page input; remove `public/ug-pro-importer.html` | ✅ DONE — 2026-04-20 |
| 5.3 | Remaining `index.html` extractions (renderer, importPipeline, settings) — items 2.1D–F | ✅ DONE — 2026-04-20; index.html 7,764 → 4,601 lines (−3,163) |

## ugProPdfImporter.ts v1.3 Changes (2026-04-20, PR #145)
- **`extractPageSpans()`** — viewport-transform matrix multiply (`mul2d`) for accurate span coords on rotated pages; font-size via `Math.hypot` of transformed matrix columns
- **`classifyPageSpans()`** — replaces `isChordCandidate`/`isRehearsalMarker`; adds header exclusion (`headerExclusionRatio=0.13`, top N% of page), `HEADER_KW_PAT` keyword filter, median font-size filter (2.5× cap)
- **`filterDensestSystems()`** — drops span groups with < 50% of densest group's span count (for multi-track PDFs)
- **`longestDarkRun()`** — continuous dark-pixel run check; rejects false barline peaks from dense chord text
- **`computeStemDensity()`** — overall dark-pixel density of band; drives auto preset selection
- **`detectBarlinesInBand()`** — now takes `BarlinePresetConfig` (`stemRunRatio`, `minSpacingPx`, `minHeightRatio`); uses `longestDarkRun` to filter false positives
- **`BARLINE_PRESETS`** — `sparse` (stemRunRatio=0.65, spacing=18px, heightRatio=0.55) and `tab-heavy` (0.80, 28px, 0.65)
- **Stable staff envelope** — `staffLeft = pageW * 0.05`, `staffRight = pageW * 0.95` instead of deriving from span extents
- **Two-pass tab-heavy** — if auto-detected as tab-heavy, expands vertical band from 80 → 280 pts below chord Y and re-runs barline detection
- **`MIN_TOTAL_CHORD_SPANS = 6`** — hard fail-safe; throws clear error for vector-only PDFs
- **Section deduplication** — `seen` Set with `label@measOffset` key prevents duplicate section markers
- **`normalizeChordSymbol`** — adds `M7` → `maj7`, strips internal whitespace (handles PDF-split spans like `"C maj7"`)
- **`barToken`** — returns `'N.C.'` for empty measures when no prior chord is known (vs. `'%'`)
- **`UGProImporterConfig`** — new fields: `headerExclusionRatio: number` (default 0.13), `barlinePreset: 'auto'|'sparse'|'tab-heavy'` (default `'auto'`)
- **`SystemDebug`** — new optional fields: `preset?: string`, `stemDensity?: number`

---

# CSMPN Builder — Slash Notation Feature Guide

**File:** `index.html` (CSMPN Builder, Power Mode only)  
**Engine:** Pure SVG, inline IIFE at end of `<script>` block (~line 7410)  
**Entry point:** `window.updateSlashNotationIfOpen` — called by `updatePreview()` on every source change

---

## Activation

The **𝄞 Slash Notation** button appears in Power Mode only (`class="power-only"`). Clicking it opens a collapsible panel (`#slashNotationPanel`) below the main button row. The panel auto-refreshes whenever the source chart changes or any panel control is adjusted.

---

## How It Works

The engine reads the current CSMPN source from `sourceEl.value` (already transposed by `doTranspose()`), parses it with the global `parseCSMPN()` function, then renders a **Real Book–style SVG** showing slash noteheads on a 5-line staff with chord symbols above.

**Rendering pipeline:**
1. `getSnRenderSettings()` — snapshots `fbSettings` + all panel controls into `_snCfg`
2. `parseCSMPN(text)` — produces `doc` with `blocks`, `key`, `time`, `tempo`, `title`, `composer`
3. `buildSnSections(doc)` — groups bars under section markers, captures nav text
4. `chordsFromToken(bar.token)` — formats chords via `parseChordToken()` (respects all style settings)
5. `renderRow(...)` — generates SVG `<g>` for one staff row
6. Rows are assembled into a single `<svg id="snSvgOutput">` with a background `<rect>`

---

## Panel Controls

| Control | ID | Description |
|---|---|---|
| **Measures / row** | `snMeasuresPerRow` | Global default rows per line (2–8) |
| **Section overrides** | `snSectionOverrides` | Per-section MPR: `Intro:5, Chorus:2` |
| **Strum** | `snStrumArrows` | None / ↓↑ Alternating / ↓↓ All down / Custom… |
| **Custom pattern** | `snStrumPattern` | e.g. `D U D U` — only visible when Strum = Custom |
| **Stems** | `snStems` | Adds quarter-note stems above slash noteheads |
| **P.M.** | `snPalmMute` | Adds `P.M. ------` dashed-line marking above staff |
| **Key sig** | `snKeySig` | Auto (from chart key) or manual override (C through G♭) |
| **↓ SVG** | `btnSnSvg` | Downloads the SVG file |
| **↓ PNG** | `btnSnPng` | Renders to canvas @ 2× and downloads PNG |
| **↓ MusicXML** | `btnSnXml` | Exports MusicXML 4.0 (.xml) with chords + section rehearsal marks |
| **⎙ Print** | `btnSnPrint` | Opens print-ready popup with auto-print |

---

## Feature Reference

### Fake Book Style Sync

All visual settings from the Fake Book Style panel carry through to slash notation automatically. Whenever `applyFBSettings()` runs it clears the chord cache and calls `updateSlashNotationIfOpen()`.

| Setting | Effect on slash notation |
|---|---|
| **Chord Color** | Fill color for all chord symbols above staff |
| **Background Color** | SVG `<rect>` fill; also used in PNG/print background |
| **Foreground Color** | Staff lines, barlines, clef, time sig, section labels, strum arrows |
| **Font Size** (M/S/XS) | Scales SN chord font: M=14px, S≈11.9px, XS≈10.1px (updated for stage readability) |
| **Chord Alignment** | Center = `text-anchor="middle"`, Left = `text-anchor="start"` |
| **Music/Chord Font Pack** | Sets Fake Book chord stack + Slash chord + Slash notation/staff text families together. For non-ASC packs, `--fb-chord-font` is wired to the Body/Chord Font selector so free font choices take effect. |
| **Bar Lines** | Hidden = suppress regular single barlines (repeat/double/final always shown) |
| **Maj7 / Minor / Dim / Half-dim style** | Applied via `parseChordToken()` in `chordsFromToken()` |

---

### Compound Meter (12/8, 9/8, 6/8)

`visualBeats(timeSig)` converts compound meters to the correct number of visual beat groups per bar, following Real Book convention:

| Time Sig | Slashes per Bar |
|---|---|
| 12/8 | 4 (one per dotted quarter) |
| 9/8  | 3 |
| 6/8  | 2 |
| 4/4  | 4 |
| 3/4  | 3 |

This prevents the "solid black bar" artifact caused by 12 packed noteheads merging.

---

### Bar / Simile Repeat (`%`)

When a bar token is `%`, `%%`, or `%N` (CSMPN repeat syntax), the measure renders a **`%` symbol** above the staff instead of repeating the previous chord label. Slash noteheads still appear (time continues). This matches the standard "simile" notation used in Real Books.

---

### Strum Direction Arrows

Rendered below the staff at `staffY + STAFF_H + 12`.

| Mode | Behavior |
|---|---|
| **None** | No arrows |
| **↓↑ Alternating** | Beat 0 = ↓, beat 1 = ↑, alternating |
| **↓↓ All down** | All beats show ↓ |
| **Custom…** | Text field accepts a pattern string |

**Custom pattern syntax:** Uppercase or lowercase characters, spaces ignored.
- `D` = downstroke ↓
- `U` = upstroke ↑
- `X` or `V` = muted strum ×
- `-` = rest (no arrow for that beat)

Example: `D U D U` for a basic 4/4 strum; `D D U U D U` for a common 6-feel pattern. The pattern cycles if shorter than the number of beats.

---

### Angled Slash Chords (ASC/ASL Support)

Slash chords (for example `D/F#`) can render with a diagonal slash when compatible ASC/ASL fonts are installed.

- **In-app selector:** `Fake Book Settings → Music/Chord Font Pack` (Power Mode) routes font stacks to:
  - Fake Book chord rendering (`--fb-chord-font`)
  - Slash chord symbols (`window.__SLASH_FONT_FAMILY`)
  - Slash notation/staff labels (`window.__SN_NOTATION_FONT_FAMILY`)
- **Pack options:** Default, Pori ASC/ASL, Norfolk ASC/ASL, Norfolk Sans ASC/ASL.

- **Default syntax:** Standard `Chord/Bass` (e.g., `Ebm7/F`) enables angled slash features.
- **Legacy syntax:** `?` can be used as the slash separator (e.g., `Ebm7?F#`) and is normalized to `/` at render time.
- **Advanced suffixes (legacy mode):**
  - `z` → flatter slash angle (`ss02`)
  - `` ` `` → small-caps bass rendering (`smcp`)
  - `~` → end-of-chord slash position (`ss03`)
- **Accent compatibility:** trailing `!` / `^` remains reserved for chord accents in Slash Notation.
- **Font requirement:** install licensed fonts on the device/profile for the selected pack. If unavailable, output falls back to system families automatically.

---

### Rhythmic Stems

When **Stems** is checked, a vertical line is drawn above each slash notehead (`cx+5.5, cy-7` to `cy-26`, stroke-width 1.5), giving a quarter-note appearance common in professional guitar rhythm charts.

---

### Palm Muting (P.M.)

When **P.M.** is checked, every staff row renders:
- `P.M.` 10px bold italic text at the top of the chord area (just below the system top)
- A dashed line (`stroke-dasharray="4,2"`, stroke-width 1px) extending across the full row width

This indicates palm muting for the entire chart. For section-specific P.M., mark the section label accordingly in the source and toggle the control manually.

---

### Key Signature

Displayed to the right of the treble clef on every row that shows a clef.

**Auto mode** (default): The key is detected from `doc.key` in the parsed CSMPN header (`t: Title`, `k: Key` fields or first key-like token). Uses `keySigFromKey()` which normalises common formats (`"G major"`, `"F#m"`, `"Bb"`, etc.).

**Manual override**: The dropdown lists all major/relative minor keys from C (0 accidentals) through F# (6♯) and Gb (6♭).

**Staff positions**: Treble clef canonical positions are used:
- Sharps: F C G D A E B (y-offsets `[0, 12, -4, 8, 20, 4, 16]` from staff top)
- Flats:  B E A D G C F (y-offsets `[16, 4, 20, 8, 24, 12, 28]` from staff top)

---

### Accent Marks

Append `!` or `^` to any chord token in the CSMPN source to mark it as accented.

**Example:** `G! Am! F C` → G and Am get a `>` accent symbol above their chord label.

The accent mark is drawn at `staffY - 10 - chordFontSize - 2` (above the chord symbol, auto-adjusting for font size). The chord symbol baseline is at `staffY - 10`. The chord symbol itself renders normally with the `!`/`^` stripped.

---

### Navigation Markers (D.C., D.S., Fine, Coda)

Navigation text is detected and rendered at the **bottom-right of the last measure** in a section, below the closing barline.

**Auto-detection:** The regex `/\b(D\.C\.|D\.S\.|FINE|CODA|AL FINE|AL CODA|DAL SEGNO|DA CAPO|TO CODA|SEGNO)\b/i` matches common navigation markers in section labels. Two cases are handled:

1. **Section label is a nav marker** (e.g., `= D.C. al Fine` with no following bars) — attached to the previous section's last row
2. **Section label contains nav text** with its own bars — nav text is extracted and shown at the last row of that section

**Render position:** `text-anchor="end"` at `x = staffX + totalW`, `y = staffY + STAFF_H + 18`, font-size 12px bold italic.

---

### 1st / 2nd Ending Brackets

Sections whose label matches an ending pattern automatically receive a bracket above their first row. No extra markup needed in the source.

**Detected patterns:**
- `1.` `2.` — period after number
- `[1]` `[2]` — square brackets
- `(1)` `(2)` — round brackets
- `1st` `2nd` — word form

**Rendering:**
- Both endings: left-side drop + top line + number label (`1.` or `2.`)
- **1st ending**: open on right (top line extends 4px past last barline)
- **2nd ending**: closed on right (right-side drop added)

Ending sections suppress the italic section-label text (the bracket serves as the label). The treble clef is shown at the start of each ending section.

---

### Per-Section Measures Per Row

The **Section overrides** field accepts a comma- or semicolon-separated list:

```
Intro:5, Verse:4, Chorus:2, Bridge:3
```

Matching is case-insensitive and partial (so `chorus` matches `Chorus 1`, `Pre-Chorus`, etc.). The default MPR is used for any unmatched section.

---

## Export

| Format | Function | Implementation |
|---|---|---|
| **SVG** | `downloadSvg()` | `XMLSerializer.serializeToString(svg)` → Blob → `<a download>` |
| **PNG** | `downloadPng()` | Canvas 2× scale, SVG data-URL → `canvas.toDataURL('image/png')` (data-URL avoids iOS canvas taint) |
| **MusicXML** | `downloadMusicXml()` → `buildMusicXml()` | MusicXML 4.0 Partwise; `.xml` + `text/xml` MIME type (iOS Safari won't open `.musicxml`) |
| **Print** | `printSlashNotation()` | `window.open` popup with `svg.outerHTML` + `window.print()` on load |

All exports use `_snCfg.bgColor` as the background and `safeFilename(doc.title)` for the file name.

### MusicXML Export Detail (`buildMusicXml()`)

Generates a complete MusicXML 4.0 score from the current CSMPN source:

1. Reads `sourceEl.value` (already transposed), runs `parseCSMPN()` + `buildSnSections()`
2. First measure: `<attributes>` (key sig via `keySigFromKey()`, time sig, treble clef, slash measure-style) + optional tempo `<direction>`
3. **Each section's first measure:** `<rehearsal>` direction — enclosure is `"square"` for `:` and `=` CSMPN markers (boxed rehearsal marks), `"none"` for `-` markers (plain text); `buildSnSections()` stores `markerType` for this purpose
4. Each measure: `<harmony>` elements (one per chord, with root/kind/bass) then slash `<note>` elements (one per visual beat)
5. Navigation labels (D.C., D.S., Fine, Coda) detected via `NAV_RE` — suppressed from rehearsal marks
6. Chord qualities mapped via `chordKind()` — covers all MusicXML 4.0 kinds including half-diminished, augmented-seventh, suspended, major-sixth, and all minor/major-7th extended forms
7. Download as `{title}.xml` with `text/xml;charset=utf-8`

---

## Layout Constants (IIFE top — update here when changing geometry)

| Constant | Value | Notes |
|---|---|---|
| `STAFF_LINES` | 5 | |
| `LINE_GAP` | 8px | Space between staff lines |
| `STAFF_H` | 32px | `(STAFF_LINES-1) * LINE_GAP` |
| `CHORD_AREA_H` | 36px | Space above staff for chord labels |
| `SYSTEM_PAD_BOT` | 36px | Space below staff between systems |
| `SYSTEM_ROW_H` | 104px | `CHORD_AREA_H + STAFF_H + SYSTEM_PAD_BOT` |
| `SECTION_LABEL_H` | 20px | Extra height when a section label is present |
| `PAGE_W` | 760px | |
| `MARGIN_H` | 36px | Left/right margin |
| `CLEF_W` | 46px | Width reserved for treble clef + key sig |
| `USABLE_W` | 642px | `PAGE_W - 2*MARGIN_H - CLEF_W` |

**Slash notehead** (`slashHead`): parallelogram w=9, h=5.5, lean=5, filled with `fgColor`.  
**Stem** (`stemSvg`): x=cx+5.5, y1=cy-7, y2=cy-26, stroke-width=1.5.  
**Staff lines**: stroke-width=1.0px.  
**Chord baseline**: `staffY - 10`.  
**Opening barline**: stroke-width=2.

---

## Architecture Notes

- **`_snCfg`**: Module-level config object, rebuilt on every render by `getSnRenderSettings()`. Never mutated between `getSnRenderSettings()` and end of `renderSlashNotationHtml()`.
- **`ACCENT_FLAG` (`\x01`)**: Internal SOH character prefixed to chord strings that carry an accent mark. Stripped before `escapeHtml()` renders the text.
- **`window.updateSlashNotationIfOpen`**: Hook exposed to the outer `updatePreview()` function. Only re-renders if the panel is open, keeping idle cost zero.
- **DOM references** (`snStrumEl`, `snStrumPatEl`, `snStemsEl`, `snPalmMuteEl`, `snKeySigEl`) are captured once at IIFE execution time and reused across all renders.
- **`debounce()`** (global utility) is used for the section-overrides text field and custom strum pattern field to avoid re-rendering on every keystroke.

---

## What Remains (Planned Features)

| Feature | Notes |
|---|---|
| ~~Guitar TAB staff~~ | ✅ Done — `{tab}` voicing blocks + 6-line SVG staff in slash notation engine (2026-04-21, Sprint 8) |
| ~~Capo marker on TAB nut line~~ | ✅ Done — `tabCapoMarker()` in IIFE; `Capo:` meta field in `csmpnParser.js` (2026-04-21, Sprint 8.6) |
| ~~Chord diagram grids~~ | ✅ Done — `chordDiagramSvg()` renders above first system when `{tab}` blocks present (2026-04-21, Sprint 8.7) |
| ~~MusicXML with TAB frames~~ | ✅ Done — `buildFrameXml()` + `<frame>` injection in `buildMusicXml()` (2026-04-21, Sprint 8.8) |
| ~~Guitar Pro import (.gp/.gp3/.gp4/.gp5/.gpx)~~ | ✅ Done — `importGuitarPro.js` lazy-loads AlphaTab CDN; emits CSMPN + `{tab}` + `{hybrid}` blocks for all three render modes (2026-05-06, Sprint 12, PR #204) |
| Ghost notes / muted noteheads | Needs per-beat token syntax extension in CSMPN parser |
| Hammer-on / Pull-off slurs | Requires note-pair coordinates — needs richer data model |
| VexFlow integration | Full renderer rewrite; deferred pending need |
| ~~Dedicated TXT importer page~~ | ✅ Done — `ug-txt-importer.html` at repo root (2026-04-21, Sprint 6.1) |
| ~~CI/CD pipeline~~ | ✅ Done — `.github/workflows/ci.yml` (Sprint 1) |
| ~~Importer fixture tests~~ | ✅ Done — `tests/sniffFormat.test.ts`, `tests/chordProParser.test.ts`, `tests/csmpnParser.test.ts` (2026-04-09) |
| ~~MusicXML export~~ | ✅ Done — `btnSnXml` + `buildMusicXml()` in `index.html` IIFE (2026-04-16 PRs #135/#136) |
| ~~MusicXML section rehearsal marks~~ | ✅ Done — `buildMusicXml()` per-section loop + `<rehearsal>` directions (2026-04-18 PR #137) |
| ~~MusicXML key mode (major/minor)~~ | ✅ Done — `buildMusicXml()` detects minor keys; emits `<mode>minor</mode>` correctly (2026-04-19 PR #143) |
| ~~MusicXML rehearsal enclosure~~ | ✅ Done — `buildSnSections()` stores `markerType`; `:` / `=` → `enclosure="square"`, `-` → `enclosure="none"` (2026-04-19 PR #143) |
| ~~Fake Book chord font selector~~ | ✅ Done — `applyFBSettings()` wires `--fb-chord-font` to Body/Chord Font for non-ASC packs; free font options now active (2026-04-19 PR #143) |

## SPRINT 4 PROGRESS NOTES

**2026-04-10 (CI stabilization update):**
- Resolved 4 failing CI checks reported on PR #120 (`Lint & Format` + `Type-check & Build` on both push and pull_request).
- Fixed `react-hooks/exhaustive-deps` warnings in `src/App.tsx`.
- Verified locally: `npm run lint`, `npm run format:check`, `npm run build`, and `npm run test:all` all pass.

## SLASH NOTATION RECENT CHANGES (2026-04-16 to 2026-04-19)

**PR #135 — `fix(musicxml): correct chordKind mapping and export extension for iOS`**
- Added `chordKind()` function covering full MusicXML 4.0 quality set (letter-o dim, aug7, maj7 variants, minus-style minor, major-sixth, 7♯5)
- Changed MusicXML download to `.xml` + `text/xml` MIME type — iOS Safari won't open `.musicxml`
- Added `btnSnXml` (↓ MusicXML) export button to the slash notation panel
- Added `buildMusicXml()` and `downloadMusicXml()` functions to the slash notation IIFE

**PR #136 — `fix(musicxml): full kind round-trip + stage-ready slash notation visuals`**
- Extended `harmonyToChord()` with full MusicXML 4.0 → CSMPN reverse quality map (fixes round-trip export)
- Stage-readability visual upgrades: notehead w→9/h→5.5/lean→5, stem top cy-26, staff lines 1.0px, chord font 14px base, `CHORD_AREA_H` 36px

**PR #137 — `feat: MusicXML export with section rehearsal marks`**
- `buildMusicXml()` refactored from flat `allBars[]` loop to per-section iteration
- First measure of each named CSMPN section emits `<direction placement="above"><rehearsal enclosure="none">Label</rehearsal></direction>`
- Navigation labels (D.C., D.S., Fine, Coda) suppressed from rehearsal marks via `NAV_RE`
- `src/export/musicXmlExporter.ts` — standalone TypeScript module (test coverage only; not imported by the app)
- `tests/musicXmlExport.test.ts` — 43 unit tests; total now 168 (4 VexFlow + 164 parser/exporter)

**PR #143 — `fix: MusicXML key mode, rehearsal enclosure, and Fake Book chord font`**
- `buildMusicXml()`: detects minor keys from `doc.key`; emits `<mode>minor</mode>` (was hardcoded `major`) — fixes Gm/Am/Bbm etc. mapping to wrong key in MuseScore/Dorico/Sibelius
- `buildMusicXml()`: chord root regex upgraded to handle both unicode (♭/♯) and ASCII (b/#) accidentals — flat/sharp chords now export correctly
- `buildSnSections()`: stores `markerType` (`-`/`:`/`=`) on each section object
- `buildMusicXml()`: uses `markerType` to set `enclosure="square"` for `:` and `=` sections, `enclosure="none"` for `-` sections
- `applyFBSettings()`: `--fb-chord-font` now wired to Body/Chord Font selector for non-ASC packs; free font options reactivated
- `musicXmlExporter.ts`: added `keyModeStr()` function; `buildFirstMeasureAttributes()` accepts `mode` param
- `tests/musicXmlExport.test.ts`: 4 new minor-key tests + 2 existing tests updated to assert `<mode>major</mode>`

## SPRINT 6 CHANGES (2026-04-21)

**Sprint 6.1 — `ug-txt-importer.html` standalone page**
- New file at repo root: dark-background UI matching the app aesthetic
- Input textarea for raw UG/plain-text chord sheets; Convert button calls `importUGText()`
- Read-only output textarea; Copy (with clipboard API + `execCommand` fallback) and Download `.csmpn` buttons
- Script load order: `utils.js` → `chordProcessing.js` → `csmpnParser.js` → `settings.js` → `importPipeline.js`
- Inline stubs: `let importDiagnostics = null;` and `const fbSettings = { barsPerRow: 4, includeLyrics: true };` before the script tags — makes `importPipeline.js` safe outside `index.html`
- Back link to `index.html`; responsive layout via `max-width: 860px`; status messages styled `.ok`/`.err`

**Sprint 6.2 — CSMPN repeat expansion**
- `csmpnParser.js`: added `expandCSMPNRepeats(text, opts)` + `_expandBarRepeatLine(line)` — plain-JS versions for `index.html` ecosystem
- `src/parsers/csmpnParser.ts`: added exported `expandCsmpnRepeats(text, opts)` + private `expandBarRepeatLine(line)` — TypeScript module versions
- Regex: `\|:\s*((?:[^|]|\|(?!:))*?)\s*:\|(?:\s+x(\d+))?` — preserves inner `|` bar separators; clamps repeat count 1–16; defaults to 2 plays
- `tests/csmpnParser.test.ts`: 8 new tests for `expandCsmpnRepeats`; total now 176 (was 168)

**Sprint 6.3 — `oemer_helper.py` security hardening**
- Rate limiting: in-memory sliding-window bucket per IP, 10 req/min, returns HTTP 429
- Image count: rejects requests with >20 images (HTTP 400)
- File size: rejects individual images >10 MB (HTTP 400) using seek/tell rather than reading into memory
- Path sanitization: `Path(filename).name` strips any directory traversal component
- CORS: `_add_cors()` after_request hook allows only `127.0.0.1`, `localhost`, and `file://` origins

## SPRINT 8 CHANGES (2026-04-21)

**Sprint 8.6 — Capo marker on first TAB row**
- `csmpnParser.js`: added `_parseRoman(str)` helper (Roman numeral → integer, supports `Capo: II` format)
- `csmpnParser.js`: `doc.capo` field + `Capo` in `metaRE`; accepts integer (`Capo: 2`) or Roman numeral (`Capo: II`)
- `index.html` IIFE: `toRoman(n)` converts integer 1–15 to Roman numeral string
- `index.html` IIFE: `tabCapoMarker(capoNum, tabY)` renders `cap.II` italic bold text below T/A/B label in the clef area
- `renderRow()` gains 12th param `capoNum` (integer, 0 = no marker); marker renders inside `if (tabVoicings)` block
- `renderSlashNotationHtml()`: reads `doc.capo`; `firstTabRowDone` flag ensures capo appears exactly once per chart

**Sprint 8.7 — Chord diagram grids above first system**
- New layout constants: `DIAG_STRING_GAP=9`, `DIAG_FRET_GAP=10`, `DIAG_STRINGS=6`, `DIAG_FRETS=4`, `DIAG_W=45`, `DIAG_H=40`, `DIAG_OUTER_W=67`, `DIAG_OUTER_H=86`
- New function `chordDiagramSvg(name, voicing, ox, oy)`: 6-string fingering box with nut/fret-shift detection, ×/○ above-nut indicators, filled finger dots on correct string+fret cells; diagram orientation follows standard guitar convention (low-E left, high-e right)
- `renderSlashNotationHtml()`: builds `allVoicings` Map (first-appearance order across all sections); computes `diagAreaH` dynamically based on chord count and page width; adds diagram band above first row; `svgH` and `curY` adjusted accordingly

**Sprint 8.8 — MusicXML `<frame>` TAB data**
- New function `buildFrameXml(voicing)`: generates MusicXML 4.0 `<frame>` element; muted strings use `<fingering>0</fingering>`; `<first-fret>` emitted when diagram window is above fret 1; skips `-` (not-played) strings entirely
- `buildMusicXml()`: extracts `rawTokens` from each bar token for voicing lookup; calls `lookupTabVoicing(sec.tabVoicings, rawChord)` per chord; injects `${frameXml}` inside `<harmony>` elements when voicing is found

## Sprint 9 — Hybrid Rhythm Guitar Chart v1 ✅ COMPLETE (2026-04-24, PR #154)
| # | Task | Status |
|---|------|--------|
| 9.1 | `importPipeline.js`: `parseHybridChartFromCSMPN()` + beat/duration helpers | ✅ DONE |
| 9.2 | `renderer.js`: `renderHybridDoc()` + `renderHybridBar()` mode-gated render path | ✅ DONE |
| 9.3 | `settings.js` + `index.html`: `hybridRhythmMode` / `hybridPreset` UI + persistence | ✅ DONE |
| 9.4 | Hybrid CSS in `index.html` (layout, print-safe `break-inside` guards) | ✅ DONE |
| 9.5 | `tests/hybridParser.test.mjs` — 4 parser unit tests | ✅ DONE |
| 9.6 | Demo fixtures: `hybrid-pop-strum.csmpn`, `hybrid-muted-funk.csmpn`, `hybrid-guitar-cue.csmpn` | ✅ DONE |
| 9.7 | `docs/hybrid-rhythm-v1-spec.md` — syntax spec document | ✅ DONE |
| 9.8 | `Codex.md` — codex agent session log | ✅ DONE |
| 9.fix | Prettier format fix on `tests/hybridParser.test.mjs` (CI was red) | ✅ DONE |
| 9.r | SVG renderer rework: replace HTML/CSS glyphs with inline SVG (iOS print-to-PDF stable) | ✅ DONE |
| 9.p3 | Phase 3 parser hardening: true overlap detection, doc metadata, warning context, 10 tests | ✅ DONE |
| 9.p4 | Phase 4 renderer hardening: chord at beat 1, empty-bar rest, span-level PM, accent offset | ✅ DONE |
| 9.p6 | Phase 6 print/iOS hardening: safe stroke widths, SVG height attr, hybridModeChip, print CSS | ✅ DONE — 2026-04-25, PR #159 |
| 9.p7 | Phase 7: muted `x` notehead + chord diagram grids above first system | ✅ DONE — 2026-04-25, PR #160 |

## SPRINT 9 CHANGES (2026-04-24)

**Hybrid Rhythm Guitar Chart v1 — `{hybrid ...}` block syntax**

Adds a musician-first beat-positioned rendering mode that sits alongside (not replacing) the existing fake-book/slash-notation paths. Hybrid mode activates only when `Hybrid Rhythm Guitar Mode` is ON **and** the source contains at least one valid `{hybrid ...}` block.

### `importPipeline.js` additions
- `HYBRID_DURATION_MAP` — `{ w:4, h:2, q:1, e:0.5, s:0.25 }` — beat values per duration glyph
- `parseHybridBeatPosition(rawPos, barTime)` — parses `"3"` or `"3&"` into a float beat value; range-checks against time signature numerator
- `countBarsInDocBlock(block)` — counts bars in a parsed CSMPN bar block (uses `parseBarStructures` when available)
- `buildDocSectionMap(text)` — maps sections → bar arrays from the CSMPN parse tree; feeds section ordering to the hybrid parser
- `parseHybridBarLine(raw, barTime, warnings)` — tokenises a `barN:` line into events; handles `pm`/`pm_start`/`pm_end`, canonical `beat:dur(chord)flag` form, and compact mobile shorthand `beatdur(chord)flag`; emits validation warnings for bad beats, unknown durations, overlapping events
- `parseHybridChartFromCSMPN(text)` — top-level entry; returns `{ mode, active, sections[], warnings[] }`; `active=false` when no valid hybrid content survives parsing
- `window.parseHybridChartFromCSMPN` + `window.HYBRID_SYNTAX_SPEC` exposed for `renderer.js`

**Block syntax quick reference:**
```
{hybrid
  sectionCue: / sc:  — section-level cue text
  barN: / bN:        — rhythmic events for bar N
  tabN: / tN:        — tab shape for bar N  (shape @ beat)
  cueN: / cN:        — bar-level cue text
}
```
Event token: `beat:duration(chord)flag` or compact `beatduration(chord)flag`
- Durations: `w h q e s` (slash) · `r rw rh rq re rs` (rest)
- Flags: `!` accent · `~` sustain

### `renderer.js` additions
- `hybridBeatToPercent(beat, timeSig)` — maps a beat float to a 0–100% horizontal position within a bar
- `renderHybridBar(bar)` — returns HTML string for one hybrid bar: stacked chord lane, 3-line staff with beat-positioned glyphs, optional tab lane, P.M. dashed indicator, bar cue; uses `escapeHtml()` throughout
- `renderHybridDoc(sourceText)` — builds full hybrid preview HTML; falls back to `renderDoc()` when `active=false`; integrates with `validationWarnings` and `setStatus()`
- `updatePreview()` — gated branch: `fbSettings.hybridRhythmMode && /\{hybrid\b/i.test(text)` routes to `renderHybridDoc`; otherwise legacy path unchanged

### `settings.js` additions
- `fbSettings.hybridRhythmMode` (default `false`) — master on/off
- `fbSettings.hybridPreset` (default `'default'`) — `'v1'` preset auto-enables hybrid mode and caps `barsPerRow` at 4
- `loadFBSettings()` updated to restore both fields

### `index.html` additions
- CSS classes: `.hybridDoc`, `.hybridSystem`, `.hybridBar`, `.hybridBarRow`, `.hybridCue`, `.hybridChordLane`, `.hybridChord`, `.hybridStaff`, `.hybridEvent`, `.hybridRest`, `.hybridAccent`, `.hybridPmLine`, `.hybridTab`, `.hybridTabEvent`
- Print media: `break-inside: avoid` / `page-break-inside: avoid` on `.hybridSystem` and `.hybridBar`; tighter spacing in `@media print`
- Settings UI: `#setHybridRhythmMode` select + `#setHybridPreset` select in Fake Book Settings panel; `'v1'` preset listener auto-sets `barsPerRow` to 4

### v1 Known Limitations (deferred to future sprints)
- PM spans parsed but rendered as bar-level dashed indicator only (no per-span start/end marks)
- No engraved beaming engine for 16th-note grouping
- Hybrid parser maps `{hybrid}` blocks to sections in source order; non-linear references need future section IDs
- MusicXML export parity for hybrid events deferred

### Sprint 9 Refinement — SVG Renderer Rework (2026-04-24)

**Root cause:** The codex-agent v1 rendered hybrid bars as HTML `<div>` trees with CSS `linear-gradient` staff lines, Unicode music glyphs (`𝅗𝅥╱`, `𝄻`), and percentage-positioned `<span>` elements. This approach fails under iOS Safari print-to-PDF: CSS gradients don't print reliably, Unicode glyph fonts aren't guaranteed, and `position:absolute` percentage layout collapses inside flex containers at print scale.

**Fix:** Complete SVG-based renderer replacing all three old functions:

#### `renderer.js` — SVG atom helpers (new)
- `HR_*` layout constants: `HR_PAGE_W=760`, `HR_MARGIN=20`, `HR_CLEF_W=30`, `HR_BAR_PAD=7`, `HR_CHORD_H=28`, `HR_PM_H=14`, `HR_LG=8` (staff line gap), `HR_STAFF_H=32`, `HR_MID=16`, `HR_STEM_TY=-14`, `HR_TAB_SEP=12`, `HR_TAB_LG=8`, `HR_TAB_H=40`, `HR_SYS_BOT=22`, `HR_SLBL_H=20`, `HR_CUE_H=14`
- `hrL(x1,y1,x2,y2,col,w)` — SVG `<line>` fragment
- `hrHead(cx,cy,dur,col)` — slash notehead parallelogram: filled (q/e/s), hollow outline (h), double-hollow (w); pure SVG `<polygon>`/`<path>` — no Unicode
- `hrStem(cx,cy,col)` — quarter-note stem above notehead
- `hrFlags(cx,cy,dur,col)` — eighth/sixteenth flags as SVG paths (unused when beamed)
- `hrBeam(x1,x2,y,col)` — horizontal beam rectangle for beamed e/s groups
- `hrRest(cx,cy,dur,col)` — SVG-drawn rests (whole=rectangle, half=hat, quarter=zigzag line, eighth=hook); replaces Unicode rest glyphs
- `hrStaff(x,y,w,fg)` — 5 staff lines via `hrL()`
- `hrClef(x,y,fg)` — treble clef as italic `𝄞` text element (readable at all sizes)
- `hrTabStaff(x,y,w,fg)` — 6 TAB staff lines
- `hrTabLabel(x,y,fg)` — stacked `T A B` text
- `hrFret(cx,cy,fret,fg)` — fret number label on TAB staff
- `hrBeatX(beat,timeSig,barLeft,barUsableW)` — exact pixel position for a beat float; replaces CSS `%`

#### `renderer.js` — bar and doc renderer (new)
- `hrBar(bar,barLeft,staffY,barW,fg,cc,bg)` — renders one bar: chord label at beat 0, beamed e/s groups, per-event noteheads + stems + flags + rests, accent `>` marks, PM dashed line, optional TAB lane, bar cue text; all output is SVG string fragments
- `renderHybridDoc(sourceText)` — assembles full inline SVG; groups bars into rows by section; title + composer/key/tempo metadata above first row; section labels before each new section; returns `<div class="hybridSvgWrap"><svg …>…</svg></div>`

#### `importPipeline.js` — chordToken propagation (new)
- `buildDocSectionMap(text)` extracts per-bar chord text by scanning `block.tokens` with `isBarlineToken()`, buffering non-barline tokens per bar slot; stored as `bar.chordToken`
- `parseHybridChartFromCSMPN` spreads `chordToken` when initialising section bar models and restores it after `parseHybridBarLine` replaces a bar's event structure — ensures unannotated (chord-only) bars still display the source chord name

#### `index.html` — CSS cleanup
- Removed ~57 lines of HTML-layout hybrid CSS (`.hybridDoc`, `.hybridSystem`, `.hybridBar`, `.hybridBarRow`, `.hybridCue`, `.hybridChordLane`, `.hybridChord`, `.hybridStaff`, `.hybridEvent`, `.hybridRest`, `.hybridAccent`, `.hybridPmLine`, `.hybridTab`, `.hybridTabEvent`) — all layout now handled by SVG geometry
- Added `.hybridSvgWrap { display:block; overflow:visible; }` + `@media print { break-inside:avoid; page-break-inside:avoid; }`

#### `tests/hybridParser.test.mjs` — extended coverage
- 2 new tests: `chordToken is captured from CSMPN source for unannotated bars` and `chordToken is preserved on bars that have hybrid events`
- `package.json`: added `tests/hybridParser.test.mjs` to the `test` script so all 6 hybrid tests run in `npm run test:all`
- Total tests: 186 (10 `npm test` + 176 `test:parsers`)

### Sprint 9 Phase 3 — Parser Hardening (2026-04-25)

#### `importPipeline.js` improvements
- `buildDocSectionMap(text, _doc)` — accepts pre-parsed doc to avoid redundant `parseCSMPN` call
- `parseHybridBarLine` — true duration-span overlap detection: checks `event.beat < prev.beat + prev.beats` (not just same-beat equality); overlapping events are dropped with a warning; `pm_end` without a matching `pm_start` now emits a warning instead of silently discarding
- `parseHybridChartFromCSMPN` — calls `parseCSMPN` once and passes result to `buildDocSectionMap`; prefixes all `parseHybridBarLine` warnings with `[SectionLabel bar N]` context; return value now includes `title`, `key`, `time`, `tempo`, `composer`, `style` from the parsed doc

#### `renderer.js` improvement
- `renderHybridDoc` — removed redundant second `parseCSMPN` call; metadata now read directly from `hybrid.title/key/time/tempo/composer/style`; fallback path (`!hybrid.active`) still calls `parseCSMPN` for `renderDoc`

#### `tests/hybridParser.test.mjs` — 4 new tests (10 total)
- `drops overlapping events and emits a duration-span overlap warning`
- `warns on pm_end without a matching pm_start`
- `returns doc metadata (title, key, time, composer) in parse result`
- `prefixes validation warnings with section and bar context`
- Mock updated to include `title`, `composer`, `key`, `tempo`, `style` fields
- Total: 190 tests (14 `npm test` + 176 `test:parsers`)

### Sprint 9 Phase 4 — Renderer Hardening (2026-04-25)

#### `renderer.js` — `hrBar()` improvements
- **Chord-only bars**: chord label now at beat-1 X-position (`text-anchor="start"`) instead of centered; consistent with event-based chord placement
- **Empty measures** (no events, no chordToken): renders an SVG whole rest centred in the bar instead of plain quarter slashes
- **Span-level P.M.**: `bar.pm.spans[]` now rendered as individual dashed lines scoped from `xs[span.startIndex]` to `xs[span.endIndex] + duration_width`, with a closing end-tick; previously all PM was forced to bar-width
- **Accent offset**: `>` glyph moved from `staffY - 22` to `staffY - 28` to clear chord symbol cap-height and avoid visual collision

#### `tests/hybridParser.test.mjs` — 2 new tests (12 total)
- `span-level PM spans store startIndex and endIndex into event array` — verifies `pm.spans[0].startIndex/endIndex` and `pm.bar === false`
- `empty bar (no events, no chordToken) is marked active=false for the chart` — confirms graceful fallback
- Total: 192 tests (16 `npm test` + 176 `test:parsers`)

### Sprint 9 Phase 6 — Print & iOS Safari Hardening + UX Integration (2026-04-25, PR #159)

#### `renderer.js` — stroke-width safety
- `hrRest` whole/half hat lines: `0.8` → `1` — prevents hairline loss in iOS PDF
- `hrStaff` 5-line staff: `0.8` → `1`
- `hrTabStaff` 6-line TAB staff: `0.7` → `0.8`
- Bar-level P.M. dash: `stroke-width="0.8"` → `"1"`
- Span-level P.M. dash + end-tick: `0.8` → `1`

#### `renderer.js` — SVG geometry + UX chip
- SVG element gains explicit `height="${svgH}"` attribute — required for correct iOS Safari pre-print layout
- `renderHybridDoc` return now wraps the SVG in `<div class="hybridModeChip">Hybrid Rhythm Guitar v1</div>` + SVG; chip is screen-only

#### `index.html` — CSS
- New `.hybridModeChip` screen style: blue pill badge (`#0044cc`, border-radius 12px, 11px bold sans-serif)
- `@media print` additions: `.hybridSvgWrap svg { width:100% !important; height:auto !important; }` (letter-size scaling) + `.hybridModeChip { display:none !important; }` (suppressed in print/PDF)

### Sprint 9 Phase 7 — Muted Noteheads + Chord Diagram Grids (2026-04-25, PR #160)

Answers "How should I articulate it?" and "Where do I play it?" from the 5 performance questions.

#### `importPipeline.js` — muted `x` flag
- Event token regex tightened: duration group changed from `([A-Za-z]+)` to `(r[whqes]?|[whqes])` — prevents `x` flag from being absorbed into the duration string
- Flags group expanded from `([!~]?)` to `([!~x]*)` — supports multiple combined flags
- `ev.muted` set when flags string includes `'x'`; works in both canonical (`1:q(G)x`) and compact (`1qx`) syntax
- Combined flags work: `1:q(G)!x` = accented muted strum

#### `renderer.js` — muted X notehead
- `hrHead(cx, cy, dur, col, muted)` gains `muted` param; when true renders `×` (two SVG lines crossing at 45°, stroke-width 1.8, round caps) instead of slash parallelogram

#### `renderer.js` — chord diagram grids
- New constants: `HR_DIAG_STRING_GAP=9`, `HR_DIAG_FRET_GAP=10`, `HR_DIAG_W=45`, `HR_DIAG_H=40`, `HR_DIAG_OUTER_W=67`, `HR_DIAG_OUTER_H=86`
- `hrParseVoicing(shapeStr)` — splits comma-separated tab shape into typed voicing array (`number | 'x' | '-'`)
- `hrChordDiagram(name, voicing, ox, oy, fg)` — port of slash notation `chordDiagramSvg()`; nut/fret-shift detection, ×/○ open/muted string indicators, filled finger dots
- `renderHybridDoc()` — collects `allVoicings` Map (chordToken → first tab shape) from all bars; computes `diagAreaH`; offsets `curY`/`hy` by diagram band height; renders grids before title/meta text

#### `tests/hybridParser.test.mjs` — 2 new tests (18 total)
- `muted flag (x) sets muted:true on the event`
- `compact muted token (1qx) is parsed correctly`
- Total: 194 tests (18 `npm test` + 176 `test:parsers`)

## Sprint 10 — PDF Importer Hardening ✅ COMPLETE (2026-04-29, PRs #180, #182, #183)
| # | Task | Status |
|---|------|--------|
| 10.1 | `mergeFragmentSpans()` — reconstruct chord names split across PDF text runs | ✅ DONE — PR #180 |
| 10.2 | Normalizer: `sus2/4`→`sus2`, `7dim`→`7`, `N.C` (no period) direction detection | ✅ DONE — PR #180 |
| 10.3 | SMuFL time-sig backfill into `metadata.time` when header text has none | ✅ DONE — PR #180 |
| 10.4 | `detectKeySig()` — count SMuFL flat/sharp glyphs → major key name | ✅ DONE — PR #182 |
| 10.5 | `metadata.key` backfill from SMuFL key-sig detection | ✅ DONE — PR #182 |
| 10.6 | Repeat barline emission — SMuFL U+E044/E045/E046 → `\|:` / `:\|` in CSMPN | ✅ DONE — PR #182 |
| 10.7 | Extract `ugProPdfUtils.ts` — zero-dep module for pure span utilities | ✅ DONE — PR #183 |
| 10.8 | `tests/ugProPdfUtils.test.ts` — 33 unit tests for `detectTimeSigSpans`, `detectKeySig`, `mergeFragmentSpans` | ✅ DONE — PR #183 |

## SPRINT 10 CHANGES (2026-04-29)

**PR #180 — `feat(importer): merge split chord fragments + fix N.C/sus2-4/7dim edge cases`**
- `mergeFragmentSpans()` — new pre-classification pass; reconstructs chord symbols split across multiple PDF text runs. Greedy left-to-right: merges consecutive same-Y spans when right span does not start with `[A-G]` and combined text passes `CHORD_REGEX` after normalisation. Fixes "I Ain't Got Nothin' But The Blues" PDF where `D9/F`, `Bb7/A`, `Edim7`, `Gm11` were dropped.
- `normalizeChordSymbol`: `sus2/4`→`sus2` (combined sus notation); `(\d)dim`→`\1` strips non-standard dim suffix after digit (`E7dim`→`E7`); `N.C` (without trailing period) added to `DIRECTION_TEXTS`.
- `metadata.time` backfill from first SMuFL `detectTimeSigSpans` result when header text has no time sig.

**PR #182 — `feat(importer): key-sig from SMuFL + repeat barline emission`**
- `detectKeySig(spans, pageW)` — counts SMuFL flat (U+E260) and sharp (U+E262) glyphs in the left 25% of the page; maps count to major key name via `KEY_FROM_SHARPS`/`KEY_FROM_FLATS` tables; returns `KeySigRecord | null`.
- `metadata.key` backfill from SMuFL detection when header text has no key.
- Repeat barlines: `SMUFL_REPEAT_START` (U+E044), `SMUFL_REPEAT_END` (U+E045), `SMUFL_REPEAT_BOTH` (U+E046) detected in text layer → `repeat-start`/`repeat-end` `Marker` objects → `repeatStart`/`repeatEnd` on `MeasureDebug` → `\|: … :\|` emitted in CSMPN on clean line breaks in both fakebook and barlines-style modes.
- `MeasureDebug` and `DebugJson.linear` gain optional `repeatStart?`/`repeatEnd?` fields.

**PR #183 — `feat(importer): extract ugProPdfUtils + SMuFL detector tests`**
- New `src/ingest/ugProPdfUtils.ts` — zero-dependency module exporting `TextSpan`, `TimeSigRecord`, `KeySigRecord`, all `SMUFL_*` constants, `detectTimeSigSpans`, `detectKeySig`, `mergeFragmentSpans`.
- `ugProPdfImporter.ts` now imports from `ugProPdfUtils.js` (no duplication); re-exports for backward compat.
- `tests/ugProPdfUtils.test.ts` — 33 tests: 9 `detectTimeSigSpans` + 12 `detectKeySig` + 12 `mergeFragmentSpans`.
- Total: **264 tests** (18 `npm test` + 246 `test:parsers`)

## Sprint 11 — Parser Quality Hardening ✅ COMPLETE (2026-05-04)
| # | Task | Status |
|---|------|--------|
| 11.1 (T2.7) | Per-page adaptive header exclusion: 0.02 for pages 2+ in `ugProPdfImporter.ts` | ✅ DONE |
| 11.2 (T4.5) | Sparse-page median font-size fallback: use 7pt when `sizes.length < 3` | ✅ DONE |
| 11.3 (T1.2) | Cross-page chord fragment stitching: carry last span across page turns | ✅ DONE |
| 11.4 (T3.3) | GP chord-track selection: density-score all tracks (+2 chord, +1 multi-note) | ✅ DONE |
| 11.5 (T2.3) | ABC modal key → relative major: Dor/Phr/Lyd/Mix/Loc → correct key sig | ✅ DONE |
| 11.6 (T3.5) | ABC multi-voice: `[V:N]` voice-priority extraction (richest chord voice wins) | ✅ DONE |
| 11.7 | `tests/abcParser.test.ts` — 21 new tests; total now 291 | ✅ DONE |

## SPRINT 11 CHANGES (2026-05-04)

**`src/ingest/ugProPdfImporter.ts`**
- **T2.7 Per-page header exclusion**: pages 2+ use `headerRatio=0.02` (vs 0.13 for page 1). Prevents the first chord row from being clipped on continuation pages where there is no title/header area.
- **T4.5 Sparse median guard**: `medianFontSize` falls back to `7` when fewer than 3 `[A-G]`-starting multi-char spans exist (was `12`). Keeps font-size filtering correct on sparse pages.
- **T1.2 Cross-page fragment stitching**: `crossPageCarry` variable threads the last merged span across page turns. If the first span of page N+1 doesn't start with `[A-G]` and combining with the carry produces a valid chord, a synthetic merged span replaces the first span, reconstructing chords split at a physical page boundary.

**`src/parsers/gpParser.ts`**
- **T3.3 Chord-track selection**: new `findChordTrack(tracks)` function replaces the old `tracks.find((t) => !t.isPercussion)` call. Scores every non-percussion track by harmonic content (+2 per explicit `beat.chord.name`, +1 per beat with ≥3 sounding notes) and picks the highest-scoring track. Falls back to the old heuristic if no track scores > 0.

**`src/parsers/abcParser.ts`**
- **T2.3 Modal key → relative major**: `parseAbcKey()` now computes the relative major key for modal ABC keys instead of appending display suffixes like " Dor", " Mix". Adds `ROOT_TO_SEMI`, `SEMI_TO_NOTE`, and `MODE_TO_REL_MAJOR_OFFSET` lookup tables. Examples: `K:DDor → C`, `K:GMix → C`, `K:FLyd → C`, `K:AMix → D`, `K:BbDor → Ab`. Aeolian/Ionian handled as minor/major respectively (unchanged semantics, cleaner code path).
- **T3.5 Multi-voice chord extraction**: new `extractRichestVoice(bodyText)` function. When body contains `[V:N]` inline voice markers, segments the body by voice, scores each by chord count, and returns the richest voice's text. `extractBarChords` calls this before processing, preventing doubled bar counts from interleaved melody+comping voices.

**`tests/abcParser.test.ts`** (new file, 21 tests)
- Modal key tests: D/E/F/G/B Dorian-through-Locrian → correct relative major
- Multi-voice tests: richest-voice selection, single-voice fallback, tie-breaking
- Metadata: title, composer, time signature, M:C/M:C| conversion
- Chord extraction: slash chord `%` → `/`, fingering annotation filtering

Total: **291 tests** (18 `npm test` + 273 `test:parsers`)

## Sprint 12 — Guitar Pro Format Support ✅ COMPLETE (2026-05-06, PR #204)
| # | Task | Status |
|---|------|--------|
| 12.1 | `importGuitarPro.js` — lazy AlphaTab CDN load + GP→CSMPN conversion | ✅ DONE |
| 12.2 | `{tab}` voicing blocks from `beat.chord.strings` fingering frames | ✅ DONE |
| 12.3 | `{hybrid}` blocks with beat-level duration + chord events (all positions) | ✅ DONE |
| 12.4 | `index.html` wiring — button, file input, handler, auto-detect in main importer | ✅ DONE |
| 12.5 | `tests/gpCsmpnConverter.test.mjs` — 42 new pure-function tests via vm.runInContext | ✅ DONE |

## SPRINT 12 CHANGES (2026-05-06)

**`importGuitarPro.js`** (new file, browser module)
- Lazy CDN load: `https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.8.1/dist/alphaTab.min.js` — 0 cost until first GP file opened. Defensive API probe supports both CDN UMD (`window.alphaTab.Settings` / `window.alphaTab.importer.ScoreLoader`) and variant builds.
- `_findChordTrack(tracks)` — scores all non-percussion tracks (+2 per `beat.chord.name`, +1 per beat with ≥3 sounding notes); identical algorithm to `src/parsers/gpParser.ts` T3.3 update.
- `_extractChord(beat, openMidi)` — explicit annotation → fret-to-chord fallback. Fret-to-chord uses the same `_CHORD_PATTERNS` table as `src/utils/fretToChord.ts`, inlined for browser-global compatibility.
- `_extractVoicing(beat, nStrings)` — reads `beat.chord.strings[]` for fingering frames; negative/null entries → `'x'`; returns `null` when all strings muted.
- `_buildCsmpnFromScore(score, opts)` — emits `Title:/Composer:/Key:/Time:/Tempo:` header + section markers from `masterBar.section.text`, bar lines (`| chord1 | chord2 | … |`), optional `{tab}` voicing block per section (unique chords only, first-seen voicing wins), optional `{hybrid}` block per section with beat-level events at correct beat positions (`1`, `1&`, `2`, …) using `_cumQToHybridPos(cumQ)`.
- `_gpKeyToStr(keySig, keyType)` — maps AlphaTab keySignature (−7…+7) + keySignatureType (0=Major, 1=Minor) to CSMPN key string (Eb, F#m, etc.).
- `window.importGuitarProToCSMPN(bytes, opts)` — public async entry; calls `_loadAlphaTab()` then `_buildCsmpnFromScore()`.
- `_GP_TEST_EXPORTS` object exposes all pure helpers to `vm.runInContext` tests.

**`index.html` changes**
- `<script defer src="importGuitarPro.js">` after VexFlow CDN script
- `<input id="fileInputGuitarPro" type="file" accept=".gp,.gp3,.gp4,.gp5,.gpx" style="display:none">`
- "Import Guitar Pro" button (`power-only`) in the button row after iReal Pro button
- GP extension detection (`['.gp','.gp3','.gp4','.gp5','.gpx'].some(ext => name.endsWith(ext))`) inserted before PDF check in the main `fileInput` change handler — reads `arrayBuffer()`, calls `importGuitarProToCSMPN(buf, {barsPerRow})`, pipes through `parseCSMPN` for diagnostics, sets `sourceEl.value`, calls `updatePreview()`
- Dedicated `fileInputGuitarPro.change` handler mirrors the main handler with explicit error messaging
- General `fileInput` accept extended to include GP extensions

**`tests/gpCsmpnConverter.test.mjs`** (new, 42 tests)
- 8 key-signature mapping tests (major/minor, sharps/flats)
- 5 fret-to-chord recognition tests (E, Am, G major; edge cases)
- 4 duration-to-quarters tests (w/h/q/dotted-q)
- 4 duration-to-letter tests
- 5 hybrid beat-position tests (0→"1", 0.5→"1&", 2.5→"3&", etc.)
- 5 voicing-extraction tests (null guards, negative-fret→x, all-muted→null)
- 11 full CSMPN generation tests (header content, section labels, {tab}, {hybrid}, %, percussion skip, empty score, barsPerRow)

Total: **333 tests** (103 `npm test` + 196 `test:parsers`; +42 vs Sprint 11 baseline)

## Sprint 13 — GP Format Optimization (In Progress)
| # | Task | Status |
|---|------|--------|
| 13.P1 | Tuplet-aware cumQ, repeat barlines, volta brackets + 3 new tests | ✅ DONE — 2026-05-06, PR #211 |
| 13.P2 | Hybrid renderer visual quality (beat-boundary beaming, tuplet brackets, tN flag) | ✅ DONE — 2026-05-06, PR #213 |
| 13.P3 | Chord recognition quality improvements | ✅ DONE — 2026-05-08, PR #215 |
| 13.P4 | Fake book polish (slash notation from GP output) | ✅ DONE — 2026-05-08, PR #216 |
| 13.P5 | Round-trip export (GP→CSMPN→MusicXML) | ✅ DONE — 2026-05-08, PR #219 |

## SPRINT 13 CHANGES (2026-05-06, PR #211)

**Phase 1 — Tuplet cumQ, repeat barlines, volta brackets**

**`importGuitarPro.js`**
- `_gpDurToQuarters(durVal, dots, tupletNum, tupletDen)` — new optional `tupletNum`/`tupletDen` params; applies `× (tupletDen / tupletNum)` factor. Quarter-note triplets (3:2) produce 0.667 beats instead of 1.0; six of them fill exactly one 4/4 bar (cumQ=4.0), eliminating hybrid beat-overflow on shuffle/triplet-feel GP files.
- Beat loop: reads `beat.tupletNumerator`/`beat.tupletDenominator` from AlphaTab model; `> 0` guard safely handles AlphaTab's -1 default (no tuplet) and 0 (invalid).
- `measures.push` — now records `repeatStart: !!(mb && mb.isRepeatStart)`, `repeatEnd: !!(mb && mb.isRepeatEnd)`, `alternateEndings: (mb && mb.alternateEndings) || 0` from each `MasterBar`.
- **Repeat-aware row generation** — replaced simple `barsPerRow` loop with a two-pass grouping strategy: rows break at `repeatStart` boundaries (avoids `:|:` which CSMPN doesn't support) and close after `repeatEnd` bars; left barline `|:` / right barline `:|` emitted accordingly.
- **Volta prefixes** — `alternateEndings` bitmask: bit 0 → `1. ` prefix, bit 1 → `2. ` prefix, placed before chord content token.

**`tests/gpCsmpnConverter.test.mjs`** — 3 new tests (45 total)
- `_buildCsmpnFromScore: emits |: for repeat-start bar and :| for repeat-end bar`
- `_buildCsmpnFromScore: emits 1. and 2. volta prefixes for alternate endings`
- `_buildCsmpnFromScore: six quarter-note triplets fill one bar without beat overflow`

Total: **657 tests** (294 `npm test` + 363 `test:parsers`)

## SPRINT 13 CHANGES — Phase 2 (2026-05-06, PR #213)

**Phase 2 — Tuplet brackets, beat-boundary beaming, tN flag**

**`importGuitarPro.js`**
- Hybrid event tokens carry `tN` suffix (e.g. `t3`) when `beat.tupletNumerator > 1`, passing tuplet group membership through the CSMPN text format to the renderer.

**`importPipeline.js`**
- Flags regex expanded from `([!~x]*)` to `([!~xt0-9]*)` — captures `tN` annotations alongside `!` accent, `~` sustain, `x` muted.
- `ev.tuplet` field added to every parsed hybrid event (0 = no tuplet, N = member of N-tuplet group).
- Overlap check now bypasses same-tuplet consecutive events — prevents valid triplet/quintuplet sub-beat positions from being incorrectly dropped.

**`renderer.js`**
- `HR_TUPLET_H = 14` — extra vertical space allocated per row when any bar has tuplet events; `renderHybridDoc` extends `staffY` and row `h` accordingly.
- `hrTupletBracket(x1, x2, topY, n, col)` — renders `⌐ N ¬` bracket (number + horizontal bar + left/right drops) above each tuplet sub-group at `staffY - 38`.
- Beam grouping is **beat-boundary-aware**: consecutive 8th/16th notes beam within the same integer beat; separate beams for each beat pair (1-1&, 2-2&, etc.). Tuplet 8th/16th notes beam across beat boundaries within their own tuplet group.
- `hrBar` groups consecutive same-tuplet events into sets of N and renders a bracket above each set.

**`tests/hybridParser.test.mjs`** — 2 new tests
- `tN flag on events sets ev.tuplet to the tuplet group size`
- `tN flag combines correctly with accent and muted flags`

**`tests/gpCsmpnConverter.test.mjs`** — 2 new tests
- `_buildCsmpnFromScore: triplet beats emit t3 annotation in hybrid events`
- `_buildCsmpnFromScore: non-tuplet beats do not emit tN annotation`

Total: **657 tests** (294 `npm test` + 363 `test:parsers`)

## SPRINT 13 CHANGES — Phase 3 (2026-05-08, PR #215)

**Phase 3 — Chord recognition quality improvements**

**`importGuitarPro.js`** and **`src/utils/fretToChord.ts`** (synced changes in both files)
- **Flat note names**: `_NOTE_NAMES` / `NOTE_NAMES` updated — index 3: `D#`→`Eb`, index 8: `G#`→`Ab`, index 10: `A#`→`Bb`. Guitar musicians read Bb/Eb/Ab; sharps only for C#/F#/G# which are common in guitar keys.
- **9 new chord patterns** appended to `_CHORD_PATTERNS` / `CHORD_PATTERNS`:
  - `7sus4` [0,5,7,10], `aug7` [0,4,8,10], `7b5` [0,4,6,10]
  - `7#9` [0,3,4,7,10] (Hendrix chord), `7b9` [0,1,4,7,10]
  - `maj9` [0,2,4,7,11], `m9` [0,2,3,7,10], `9sus4` [0,2,5,7,10], `6add9` [0,2,4,7,9]
  - Note: `6add9` not `6/9` — avoids CSMPN slash-chord parse ambiguity
- **Slash chord detection**: `_fretsToChordName` / `fretsToChordName` tracks `lowestMidi`/`lowestPc` while building the pitch-class set. After match: if `lowestPc !== root`, appends `'/' + NOTE_NAMES[lowestPc]` (e.g. `D/F#`, `G/B`). Root = bass → unchanged output.

**`tests/gpCsmpnConverter.test.mjs`** — 8 new tests (53 total in that file)
- Flat names: `Bb`, `Eb`, `Ab` — verify correct enharmonic output
- New patterns: `G7sus4`, `Caug7`
- Slash chords: `D/F#`, `G/B`
- No-slash baseline: `C` (root in bass)

Total: **665 tests** (302 `npm test` + 363 `test:parsers`)

## SPRINT 13 CHANGES — Phase 4 (2026-05-08, PR #216)

**Phase 4 — Fake book polish: slash notation from GP output**

**Root cause:** GP-imported CSMPN uses `bar.endingLabel` (e.g. `'1.'`, `'2.'`) on individual bars for volta endings. The slash notation renderer only checked `endingNumber(sec.label)` (the section-level label) for ending bracket detection — so GP volta endings were never rendered as 1st/2nd ending brackets.

**`index.html`** (slash notation IIFE)
- `processedSections` mapping (line ~4591): adds `endingLabel: bar.endingLabel || null` to each measure object, propagating the per-bar ending info into the render pipeline.
- Row-building loop (~line 4600): replaced simple `i += mpr` chunking with an **ending-group-splitting** pass. For each section, measures are partitioned into consecutive groups on `endingLabel` transitions; each group with `ending !== null` gets a 1st/2nd bracket on its first row. Backward-compatible: the `sec.ending` (section-label) path is unchanged.

**`tests/chordProcessingUtils.test.mjs`** — 4 new tests (`parseBarStructures — volta endingLabel` suite)
- `1. prefix sets endingLabel on the bar and token on the chord`
- `2. prefix sets endingLabel on the bar`
- `volta prefix only affects its own bar, not subsequent bars`
- `volta prefix with repeat barlines preserves leftBar/rightBar`

Total: **669 tests** (306 `npm test` + 363 `test:parsers`)

## SPRINT 13 CHANGES — Phase 5 (2026-05-08, PR #219)

**Phase 5 — Round-trip export: GP→CSMPN→MusicXML repeat barlines and volta brackets**

**`index.html`** (`buildMusicXml()`)
- **Step 5** added to measure loop: `prevBarEndingLabel` state tracker threads volta state across bars
- `<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>` emitted when `bar.leftBar === 'repeat-start'` (`|:` barlines from GP importer output)
- `<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>` emitted when `bar.rightBar === 'repeat-end'` (`:|`)
- `<ending number="N" type="start"/>` on the left barline when a new volta label begins; `<ending number="N" type="stop"/>` on the right barline when the volta label group ends — same detection logic as slash notation renderer's ending-group-splitting (Phase 4)
- Combined repeat-end + volta-stop merges `<bar-style>`, `<ending type="stop">`, and `<repeat direction="backward">` into a single `<barline location="right">` element

**`src/export/musicXmlExporter.ts`**
- `Bar` interface extended: `leftBar: string`, `rightBar: string`, `endingLabel: string | null`
- New helpers: `endingNumber()`, `rightBarKind()`, `nextLeftBarKind()`, `ENDING_LABEL_RE`
- `extractBars()` refactored: `pendingLeftBar` tracks the left barline type for the next bar; updated in the main loop (not inside `closeBar`) so the very first `|:` barline correctly sets `leftBar='repeat-start'` on bar 1; lyric tokens matching `ENDING_LABEL_RE` (`1.`, `2.`, `1st`, `2nd`, `[1]`, `[2]`) become `endingLabel`
- `generateMusicXml()`: `prevBarEndingLabel` tracker + step-5 repeat/volta block mirrors `buildMusicXml()` exactly

**`tests/musicXmlExport.test.ts`** — 8 new tests (51 total)
- `|:` emits `<repeat direction="forward"/>` on left barline
- `:|` emits `<repeat direction="backward"/>` on right barline
- Both repeat barlines together in one chart
- Plain `|` separators produce no `<barline>` elements
- `1.` prefix emits `<ending number="1" type="start"/>` and `type="stop"`
- `2.` prefix emits ending-2 brackets
- Full 4-measure repeat+volta round-trip (`|: 1. C | Am :| 2. F | G |`)
- Consecutive same-label bars emit exactly one `type="start"/>` bracket

Total: **677 tests** (306 `npm test` + 371 `test:parsers`)

## Sprint 14 — ChordSlashML Authoring Suite ✅ COMPLETE (2026-05-11)
| # | Task | Status |
|---|------|--------|
| 14.0 | ChordSlashML syntax help panel (collapsible reference, Power Mode) | ✅ DONE — PR #227 |
| 14.UI | Toolbar redesign: two-row layout, import dropdown, `.btn-pill`, `.toolbar-sep` | ✅ DONE — PR #229 |
| 14.A | ChordSlashML Live Editor: two-pane panel, debounced SVG preview, `chordSlashMLRenderer.js` | ✅ DONE — PR #231 |
| 14.B | MusicXML export from Live Editor (`↓ MusicXML`, `text/xml`, iOS-compatible) | ✅ DONE — PR #232 |
| 14.C | `.csml` file import (dropdown + auto-detect) + `↓ Save .csml` export | ✅ DONE — PR #234 |
| 14.D | ChordSlashML → CSMPN transpiler; `← Convert & Load` button transpiles before loading | ✅ DONE — PR #235 |

## SPRINT 14 CHANGES (2026-05-11)

### Sprint 14.0 — ChordSlashML Syntax Help Panel (PR #227)
- `#btnCsmlHelp` (Power Mode) opens collapsible `#csmlHelpPanel` with full syntax reference tables: header fields, beat tokens, barlines, section labels, example, supported chord qualities
- JS IIFE toggle + smooth scroll into view

### Sprint 14.UI — Toolbar Redesign (PR #229)
- Two-row `.toolbar` layout: Row 1 = primary workflow (all users), Row 2 = power tools (`toolbar-row--tools power-only`)
- Import consolidated into `⬇ Import` + `▾` dropdown (`#importMenu`) — all 9 format buttons inside, power-only ones hidden in user mode
- `.btn-pill` grouping for transpose controls; `.toolbar-sep` dividers between groups
- `button.cta` accent class for Print/PDF; `.outline` for Save/Load/Settings
- Import dropdown closes on outside-click, item-click, and scroll (IIFE)
- Title updated to include `v1.10.0` version chip

### Sprint 14.A — ChordSlashML Live Editor (PR #231)

**`chordSlashMLRenderer.js`** (new, ~680 lines — browser IIFE)
- Translates `src/parsers/chordSlashMLParser.ts` → `csmlParse(text)` → `CSMLDocument`
- Translates `src/renderers/chordSlashMLSvgRenderer.ts` → `csmlToSvg(text, opts)` / `csmlToSvgDoc(doc, opts)`
- Translates `src/converters/chordSlashMLToLilypond.ts` → `csmlToLilypond(text)`
- Exposes `window.csml = { parse, toSvg, toSvgDoc, toLilypond, warnings }` — `warnings` updated after every `toSvg()` call from `doc.warnings`

**`index.html`** — new panel and script tag
- `<script defer src="chordSlashMLRenderer.js">` in `<head>`
- `.csmlEditorPanel` CSS: two-column grid (textarea + preview), monospace editor, warning strip, action buttons; responsive stack on mobile < 700 px
- `#btnCsmlEditor` in power-tools row; toggles panel open/closed
- Panel pre-seeded with a starter example; renders immediately on open
- Controls: Rows/line select (2–6), Stems checkbox
- 300 ms debounced re-render on every keypress via `debounce()` (global util)
- Parse warnings displayed below the textarea
- Export: `↓ SVG` (SVG Blob download), `↓ LilyPond (.ly)` (text/plain)
- `↓ Save .csml` (text/plain, `.csml` extension — added in 14.C)
- `← Convert & Load` transpiles to CSMPN then loads (updated in 14.D)

### Sprint 14.B — MusicXML Export from Live Editor (PR #232)

**`chordSlashMLRenderer.js`** additions
- `csmlChordKind(quality)` — MusicXML 4.0 chord kind mapping (mirrors `chordKind()` in CSMPN engine)
- `csmlKeySigFifths(keyStr)` — maps key string to MusicXML `<fifths>` (includes minor → relative major lookup)
- `csmlKeyMode(keyStr)` — `'major'` | `'minor'` detection
- `csmlBeatsPerMeasure(timeSig)` — compound meter support (12/8→4, 9/8→3, 6/8→2)
- `csmlBeatChordText(beat)` — extracts first chord text from any beat kind
- `csmlHarmonyXml(chordText, offset, bpm)` — full `<harmony>` element with root, alter, kind, bass
- `csmlToMusicXmlDoc(doc)` — complete MusicXML 4.0 Partwise generator: attributes, tempo, section rehearsal marks (`enclosure="square"`), harmonies per chord-change, slash noteheads, repeat barlines
- `csmlToMusicXml(text)` — parse + export entry point; exposed as `window.csml.toMusicXml` / `window.csml.toMusicXmlDoc`

**`index.html`** — `↓ MusicXML` button + download handler (`.xml` + `text/xml` MIME, iOS-compatible)

### Sprint 14.C — `.csml` File Import & Save (PR #234)

**`index.html`** changes
- `"ChordSlashML (.csml)"` entry added to Import dropdown (power-only, after Guitar Pro)
- `<input id="fileInputCsml" type="file" accept=".csml,.csm,text/plain">` hidden input
- `.csml` / `.csm` added to main `fileInput` accept list
- Auto-detect in main `fileInput` change handler: `.csml`/`.csm` files bypass CSMPN pipeline, open directly in Live Editor panel
- `window._openCsmlEditor(text, filename)` shared helper (IIFE-scoped, exposed on window) used by both handlers
- `↓ Save .csml` button downloads current editor content as `{title}.csml` (`text/plain`, UTF-8)

### Sprint 14.D — ChordSlashML → CSMPN Transpiler (PR #235)

**`chordSlashMLRenderer.js`** additions
- `csmlFirstChordOfBeat(beat)` — extracts first chord from any beat kind (chord / compound / tuplet)
- `csmlMeasureToBarToken(meas)` — derives CSMPN bar token: single chord, `chord1_chord2` split, or `%` (all-continuation / rest)
- `csmlToCsmpnDoc(doc)` — full transpiler: CSMPN header lines, `- Section` markers, bar tokens grouped into plain runs or `|: … :|` repeat groups, final barlines respected
- `csmlToCsmpn(text)` — entry point; exposed as `window.csml.toCsmpn` / `window.csml.toCsmpnDoc`

**`index.html`** — `← Convert & Load` button now calls `window.csml.toCsmpn(text)` before setting `sourceEl.value`, so fake-book / slash notation / hybrid mode all render the converted chart correctly. Button label and tooltip updated.

### `window.csml` API Summary (after Sprint 15)
| Method | Description |
|--------|-------------|
| `csml.parse(text)` | Parse ChordSlashML → `CSMLDocument` |
| `csml.toSvg(text, opts)` | Render → SVG string; stores warnings in `csml.warnings` |
| `csml.toSvgDoc(text)` | Parse only, returns `CSMLDocument` (for title/metadata) |
| `csml.toLilypond(text)` | Export → LilyPond `.ly` string |
| `csml.toMusicXml(text)` | Export → MusicXML 4.0 string (`.xml`, `text/xml`) |
| `csml.toMusicXmlDoc(doc)` | Same but accepts pre-parsed doc |
| `csml.toCsmpn(text)` | Transpile ChordSlashML → CSMPN string |
| `csml.toCsmpnDoc(doc)` | Same but accepts pre-parsed doc |
| `csml.toHybridText(text)` | Transpile ChordSlashML → CSMPN + `{hybrid}` blocks (beat-exact positions) |
| `csml.toHybridTextDoc(doc)` | Same but accepts pre-parsed doc |
| `csml.warnings` | Last parse warning array (updated by `toSvg`) |

## Sprint 15 — CSML Authoring Completion ✅ COMPLETE (2026-05-17)
| # | Task | Status |
|---|------|--------|
| 15.1 | `csmpnToCsml()` reverse transpiler — CSMPN → ChordSlashML (beat-slotted measures, repeat barlines, section labels) | ✅ DONE — PR #241 |
| 15.2 | `⬆ From Source` button — loads current CSMPN chart into CSML editor in one click | ✅ DONE — PR #241 |
| 15.3 | `★ CSML Quick Start` guide panel — 5 progressive steps with "Try this →" buttons that load examples into the live editor | ✅ DONE — PR #241 |
| 15.4 | `⎙ Print` button in CSML editor — popup + `window.print()` for iOS print-to-PDF | ✅ DONE — PR #243 |
| 15.5 | `csmlToHybridText()` — CSML → CSMPN + `{hybrid}` blocks preserving beat positions; `← Convert & Load` auto-routes when Hybrid mode ON | ✅ DONE — PR #245 |

## Post-Sprint 15 Bug Fixes (2026-05-17, PR #247 + PR #250)

**PR #247 — `fix(csml): live preview never renders + dangerous load fallback + UX clarity`**
- `chordSlashMLRenderer.js`: dispatches `csmlready` custom event after `window.csml` is set — editor IIFE listens and retriggers `renderPreview()` when panel is open (race-condition fix for `defer` timing)
- `index.html`: `← Load into Chart` fallback removed — now shows error status if `window.csml` not ready; prevents raw ChordSlashML being loaded into CSMPN source
- Workflow hint bar added above action buttons; button renamed `← Load into Chart`

**PR #250 — `fix: split multi-chord bar tokens + CSML preview always renders`**
- `renderer.js` `hrBar()`: splits `bar.chordToken` on `_` and distributes each chord at evenly-spaced beat positions — `Bb_Bb7` now renders `Bb` at beat 1 and `Bb7` at beat 3 instead of the literal string; fix in both no-events path and `anyEvChord` fallback
- `index.html`: moved `chordSlashMLRenderer.js` from `<head defer>` to end of `<body>` — guarantees synchronous execution after all other scripts; added 250ms auto-retry loop (up to 20 attempts / 5 seconds) in `renderPreview()` for iOS Safari edge cases

## SPRINT 15 CHANGES (2026-05-17)

### PR #241 — CSMPN→ChordSlashML reverse transpiler + Quick Start guide

**`index.html`** additions:
- `csmpnToCsml(csmpnText)` global function: reads `parseCSMPN()` + `parseBarStructures()`, emits ChordSlashML with header fields, `[Section]` labels, beat-slotted measures (`C _ _ _`, `Am _ G _`), `|: :|` repeat groups, `%`/`N.C.` handling, bpr-aware row grouping
- `⬆ From Source` button in CSML editor: calls `csmpnToCsml(sourceEl.value)` → populates editor → triggers live preview
- `★ CSML Quick Start` guide panel: 5 numbered steps from bare header to full Autumn Leaves chart; each step has a "Try this →" button calling `window._openCsmlEditor(example, 'guide-example.csml')`
- CSS: `.csmlGuidePanel`, `.guide-hdr`, `.guide-steps`, `.guide-step`, `.step-num` (blue circle 26×26px), `.step-body`, `.step-example` (monospace pre), `.try-it-btn` (outlined accent button)

### PR #243 — Print button for CSML editor

**`index.html`** — `⎙ Print` button + handler:
- Uses `lastSvg` from the IIFE closure (already rendered SVG)
- `window.open()` popup with the SVG + `window.print()` on load
- Chart title from `csml.parse(text).title` used as popup window title
- Graceful error for pop-up blocked + empty-preview states

### PR #245 — CSML → Hybrid direct-render

**`chordSlashMLRenderer.js`** additions:
- `_SPAN_DUR` map: `{1:'q', 2:'h', 4:'w'}` — slot span → duration letter
- `csmlMeasureToHybridEvents(meas)` — converts `meas.beats[]` to hybrid event strings: each chord beat gets `beatNum:dur(chord)` based on how many `slash` beats follow it; all-empty measures → `['1:rq']`
- `csmlToHybridTextDoc(doc)` — emits CSMPN bar lines (same repeat-group logic as `csmlToCsmpnDoc`) followed by a `{hybrid}…}` block per section; bar numbers are 1-based and match the section's measure count
- `csmlToHybridText(text)` — parse + export entry point; exposed as `window.csml.toHybridText` / `window.csml.toHybridTextDoc`

**`index.html`** — `← Convert & Load` handler updated:
- Detects `fbSettings.hybridRhythmMode && window.csml.toHybridText`
- When hybrid mode ON: calls `toHybridText()` → CSMPN with beat-positioned `{hybrid}` blocks
- When hybrid mode OFF: existing `toCsmpn()` path unchanged
- Status message distinguishes the two paths

## Sprint 16 — Slash / Hybrid Engine Unification (In Progress)

**Goal:** collapse the two overlapping SVG slash renderers — the slash-notation panel
engine (`index.html` IIFE) and the hybrid rhythm engine (`renderer.js`) — into a
single engine where **plain even slashes are the zero-rhythm case of the hybrid model**.

| # | Task | Status |
|---|------|--------|
| 16.1 | Unified render routing: plain charts render through the hybrid SVG engine | ✅ DONE |
| 16.2 | Port slash-panel-only features into the unified engine | 🚧 IN PROGRESS |
| 16.2a | `visualBeats` compound-meter slash count (6/8→2, 9/8→3, 12/8→4) | ✅ DONE |
| 16.2b | Treble clef + key signature on the unified staff | ✅ DONE |
| 16.2c | Nav markers (D.C./D.S./Fine/Coda) + capo on the unified staff | ✅ DONE |
| 16.2c-2 | Ending brackets + bar-model refactor (`endingLabel`/`leftBar`/`rightBar`) | ✅ DONE |
| 16.2c-3 | Strum arrows (Fake Book Settings UI config) | ✅ DONE |
| 16.2d | MusicXML export from the unified engine (generic slash) | ✅ DONE |
| 16.2d-2 | MusicXML export of hybrid rhythm durations | ✅ DONE |
| 16.3a | SVG download parity on the main toolbar (export gap before retiring panel) | ✅ DONE |
| 16.3b | Reimplement `renderCsmpnToSvg` on the unified engine + delete the slash-panel IIFE | ✅ DONE |

### Hybrid Scaffolder (previously undocumented — added ~PR #215)
- `importPipeline.js` → `toHybridCSMPN(text, preset)` + `HYBRID_PRESET_PATTERNS`
  (7 presets: `quarter`, `eighth`, `swing`, `funk-16`, `bossa`, `waltz`, `slow-blues`;
  each maps `4/4 3/4 2/4 12/8 6/8 9/8` → an event pattern string).
- Wired in `index.html`: `#setHybridScaffoldPreset` selector + `#btnToHybrid`
  ("→ Scaffold Hybrid Blocks") — injects a `{hybrid}` block per section using the
  chosen preset, then auto-enables rhythm mode.
- Tested by `tests/hybridScaffolder.test.mjs` (uses `parseCSMPN`/`buildDocSectionMap`
  for exact bar counts; never double-inserts when a `{hybrid}` block already exists).

### SPRINT 16 CHANGES — Phase 1 (Unified render routing)

**Root cause of "hybrid does nothing":** `renderHybridDoc()` bailed to the fake-book
HTML renderer whenever `parseHybridChartFromCSMPN().active` was false (i.e. no
`{hybrid}` blocks), and `updatePreview()` only routed to it when the source already
contained `{hybrid}`. So toggling **Hybrid Rhythm Guitar Mode** on a plain chart did
nothing visible, and the scaffolder's default `quarter` preset produced output
indistinguishable from the older slash-notation panel.

**Key insight:** `parseHybridChartFromCSMPN()` *already* builds a full section model
(bars carry `chordToken`, with empty `events[]`) for plain charts, and `hrBar()`
*already* renders an empty-events bar as even slash noteheads. The engine was already
a superset — only the routing prevented it from rendering plain charts.

**`renderer.js`**
- `renderHybridDoc()` — fallback condition changed from `!hybrid.active` to
  `!hybrid.sections.length`. Plain charts now render through the SVG slash/rhythm
  engine (even slashes per beat + chord labels); fake-book fallback only fires when
  there is no chart content at all.
- `updatePreview()` — routing gate relaxed from
  `fbSettings.hybridRhythmMode && /\{hybrid\b/i.test(text)` to just
  `fbSettings.hybridRhythmMode`. Rhythm mode now renders every chart through one
  engine; `{hybrid}` blocks add notated rhythm on top of the slash baseline.

**`index.html`** — rhythm-mode hint updated to reflect that the chart renders
immediately (scaffolding/`bN:` editing now *adds* rhythm rather than being required).

**`tests/hybridRenderer.test.mjs`** (new, 4 tests; added to `npm test`)
- plain chart (no `{hybrid}`) renders `<svg>` + slash noteheads + chord labels
- `{hybrid}` chart still renders notated rhythm through the same engine
- empty source falls back to the fake-book renderer (no `<svg>`)
- simple (space-separated) chart produces exactly one `<svg>` document

Known follow-up (16.2): `hrBar()`'s no-events path draws one slash per time-sig
numerator beat; compound meters (6/8, 9/8, 12/8) need the slash-panel's `visualBeats()`
grouping ported over to avoid over-dense bars.

### SPRINT 16 CHANGES — Phase 2a (Compound-meter slash count)

**`renderer.js`**
- New `hrVisualBeats(timeSig)` helper — mirrors `visualBeats()` in the slash-notation
  panel: compound meters collapse to dotted-quarter pulses (6/8→2, 9/8→3, 12/8→4);
  simple meters use the numerator. Prevents the "solid black bar" artifact where a
  12/8 bar rendered 12 packed slash noteheads.
- `hrBar()` no-events (zero-rhythm) path now draws `hrVisualBeats(timeSig)` slashes,
  evenly spaced across the bar (`ul + ((b-1)/vb) * uw`), instead of one per numerator
  beat. Multi-chord token labels are positioned by even fraction (`pi/parts.length`),
  unchanged in effect for simple meters.

**`tests/hybridRenderer.test.mjs`** — 4 new tests (8 total)
- 4/4 → 4 slashes (regression), 12/8 → 4 (not 12), 6/8 → 2, 9/8 → 3, 3/4 → 3

### SPRINT 16 CHANGES — Phase 2b (Treble clef + key signature)

**`renderer.js`**
- `HR_CLEF_W` 30 → 48 — reserves room for clef glyph + key-signature accidentals
  (staffX/staffW recompute from it automatically).
- `hrClef()` rewritten: crude two-line mark → real treble-clef glyph (U+1D11E) in a
  single-quoted `font-family='Noto Serif, …'` attribute, matching the slash-notation
  panel for visual parity.
- New key-signature port from the slash panel (identical staff geometry, so offsets
  transfer directly): `HR_KEY_SIG_DATA`, `HR_SHARP_Y` `[0,12,-4,8,20,4,16]`,
  `HR_FLAT_Y` `[16,4,20,8,24,12,28]`, `hrKeySigFromKey(keyStr)` (handles ♭/♯, worded
  major/minor, minor keys), `hrKeySig(staffY, count, col)` (draws ♯/♭ accidentals
  right of the clef).
- `renderHybridDoc()`: computes `keySigCount = hrKeySigFromKey(key)` once; draws the
  clef **and** key signature on each section's first row (where the clef already showed).

**`tests/hybridRenderer.test.mjs`** — 6 new tests (14 total)
- treble clef glyph present; G→1♯, D→2♯, F→1♭, Eb→3♭, C/none→0; Em & "G major"
  normalize to 1♯; key sig appears once per section first row (not every row).

### SPRINT 16 CHANGES — Phase 2c (Nav markers + capo)

**`renderer.js`**
- Ported nav helpers: `HR_NAV_RE`, `hrExtractNavText(label)`, `hrFormatNavText(text)`
  (substitutes Segno/Coda/D.S. words → Unicode musical symbols 𝄋 𝄌 before escaping).
- `hrToRoman(n)` + `hrCapoMarker(capoNum, tabY, col)` — capo indicator below the
  T/A/B label on the first TAB row.
- `renderHybridDoc()`: systems gain a `lastRow` flag; nav text (from
  `hrExtractNavText(sec.label) || sec.navText`) renders bottom-right of each section's
  last row; capo (from `hybrid.capo`) renders once on the first row that has a tab lane.

**`importPipeline.js`**
- `buildDocSectionMap()`: standalone navigation markers (a `- D.C. al Fine` line with
  no bars, dropped by the bars>0 filter) now carry their text onto the previous
  bar-bearing section as `navText` (additive field; counts unchanged).
- `parseHybridChartFromCSMPN()`: section models carry `navText`; return object adds
  `capo: doc.capo || 0`.

**`tests/hybridRenderer.test.mjs`** — 6 new tests (20 total): standalone nav carry,
nav-in-label detection, Coda→𝄌 substitution, no-nav charts stay clean, capo Roman
numeral on tab lane, capo suppressed without a tab lane.

Deferred: ending brackets (16.2c-2) need a `buildDocSectionMap` refactor to source bars
from `parseBarStructures` (captures `endingLabel`/`leftBar`/`rightBar` and fixes the
volta-prefix-in-chord leak + multi-token bar mis-split). Strum arrows (16.2c-3) need a
config source decision (no panel controls exist in the main-preview context).

### SPRINT 16 CHANGES — Phase 2c-2 (Ending brackets + bar-model refactor)

**`importPipeline.js` — `buildDocSectionMap()` refactor**
- Per-block bars are now sourced from `parseBarStructures(tokens)` (with a legacy
  token-scan fallback when it is unavailable). Each bar carries `chordToken`,
  `endingLabel`, `leftBar`, `rightBar`. Bar counts are unchanged (`countBarsInDocBlock`
  already used `parseBarStructures`).
- Fixes two latent bugs: the `1.`/`2.` volta prefix leaking into the chord label, and
  multiple tokens between barlines (`| C Am |`) being mis-joined into one bar.

**`renderer.js`**
- `hrEndingNumber(label)` — "1."/"[2]"/"1st"/"2nd" → "1"|"2"|null.
- `HR_END_H = 16` — reserved band above the chord area when a row has endings;
  added to row height and `staffY`.
- `renderHybridDoc()`: systems gain a `hasEnding` flag; each run of consecutive bars
  sharing the same volta `endingLabel` gets a bracket (left drop + top line + number;
  right drop closed for 2nd endings, open for 1st).

**`tests/hybridParser.test.mjs`** — mock `parseBarStructures` now returns token-bearing
bars to match the new contract (`chordToken` is sourced from `bar.token`).

**`tests/hybridRenderer.test.mjs`** — 3 new tests (23 total): 1st/2nd ending brackets
render; volta prefix no longer leaks into the chord (refactor regression); non-volta
charts render no brackets.

### SPRINT 16 CHANGES — Phase 2c-3 (Strum arrows via Fake Book Settings)

Config home: **Fake Book Settings** (not a CSMPN source field) — mirrors the slash
panel's strum UX, persists via `saveFBSettings()`, and is a global toggle for the
main-preview unified engine.

**`settings.js`**
- `fbSettings.strumMode` (`'none'|'down'|'alt'|'custom'`, default `'none'`) +
  `fbSettings.strumPattern` (custom pattern string). `loadFBSettings()` syncs both
  controls (restored automatically by the existing `Object.keys(fbSettings)` loop).

**`index.html`**
- Fake Book Settings panel: `#setStrumMode` select (None / ↓↓ All down / ↓↑ Alternating
  / Custom…) + `#setStrumPattern` text field (`#strumPatternField`, shown only for
  Custom). Change/`input` listeners update fbSettings, save, and re-render;
  `_syncStrumPatternVis()` toggles the custom field.

**`renderer.js`**
- `hrStrumChar(beat, mode, pattern)` — mirrors the slash panel's `strumChar`
  (`D→↓`, `U→↑`, `X`/`V→×`, `-`→none; alt = ↓↑ by beat parity).
- `renderHybridDoc()`: reads `fbSettings.strumMode`/`strumPattern` (custom parsed to a
  `DUXV-` char array); draws arrows below the staff at `hrVisualBeats()` positions,
  skipped on rows with a tab lane.

**`tests/hybridRenderer.test.mjs`** — 5 new tests (28 total): down = 4 arrows/4-4 bar,
alt = 2↓/2↑, custom `D U` cycles, none = 0, tab rows suppress strum.

With 16.2c-3 done, the unified engine has parity for slash count, clef, key sig, nav,
capo, endings, and strum. Remaining for retiring the slash panel: 16.2d (MusicXML
export from the unified engine) and 16.3 (remove the panel IIFE).

### SPRINT 16 CHANGES — Phase 2d (MusicXML export from the unified model)

A self-contained MusicXML exporter that does **not** depend on the slash-notation
panel IIFE, so the panel can be retired (16.3). Driven by `parseHybridChartFromCSMPN`.

**`importPipeline.js`**
- `buildDocSectionMap()` stores `markerType` (`-`/`:`/`=`) on each section;
  `parseHybridChartFromCSMPN()` carries it into section models (for rehearsal-mark
  enclosure: `:`/`=` → square, `-` → none).

**`renderer.js`**
- `hrChordKind(quality)` — quality → MusicXML `<kind>` (mirrors the panel's `chordKind`).
- `hrKeyMode(keyStr)` — major/minor detection.
- `hrHarmonyXml(chordToken, beats, divisions)` — `<harmony>` per chord (splits `_`,
  parses root/alter/quality/bass, spaces multiple chords with `<offset>`).
- `hrBuildMusicXml(sourceText)` — full MusicXML 4.0 Partwise: attributes (divisions,
  key fifths+mode, time, G clef, slash measure-style), tempo, per-section rehearsal
  marks (nav-suppressed), harmonies, one slash notehead per `hrVisualBeats()` beat,
  repeat barlines + volta endings (from `leftBar`/`rightBar`/`endingLabel`).

**`index.html`**
- `#btnExportMusicXml` ("↓ MusicXML") in the power-tools toolbar row; handler calls
  `hrBuildMusicXml()` and downloads `{title}.xml` as `text/xml` (iOS-friendly).

**`tests/hybridRenderer.test.mjs`** — 7 new tests (35 total): score-partwise + title,
empty→null, key fifths+mode (G→1 major, Am→minor), harmony root/kind/slash-bass, slash
note count per visual beat (4/4→4, 12/8→4), repeat+volta round-trip, rehearsal
enclosure (= square / - none) with nav suppressed.

Note (16.2d-2): this emits the generic one-slash-per-beat chart (parity with the panel's
`buildMusicXml`). The panel additionally has `buildHybridMusicXml` which encodes hybrid
event durations; porting that is the remaining step before the panel's `↓ MusicXML` can
be removed in 16.3.

### SPRINT 16 CHANGES — Phase 2d-2 (Hybrid rhythm durations in MusicXML)

**`renderer.js`**
- `hrBuildMusicXml()` is now a dispatcher: `hybrid.active` → `hrBuildHybridMusicXml`
  (duration-aware), else `hrBuildSlashMusicXml` (the generic one-slash-per-beat path).
- Shared helpers factored out: `hrHarmonyOne(text, offsetDivs)` (single `<harmony>`),
  `hrMusicXmlDoc(title, composer, measureXml)` (score wrapper), `hrBarlineXml(bar,
  prevEnding, nextEl)` (repeat barlines + voltas).
- `hrBuildHybridMusicXml()` — divisions=4 (16th resolution); maps `w/h/q/e/s` + rests to
  `<type>`/`<duration>`; muted → `x` notehead; accents → `<accent/>`; harmony placed at
  each event's beat offset; section + bar cue text → `<words>`; rest-fills gaps and the
  measure tail; includes repeat barlines + voltas (which the panel's hybrid export omitted).
- **Fixes the slash panel's `buildHybridMusicXml` bug**: it read a non-existent
  `ev.durCode` field (the model uses `ev.duration` + `ev.type==='rest'`), so it emitted
  every event as a plain quarter slash and never encoded rests. The unified exporter uses
  the real fields, so it is strictly more correct.

**`importPipeline.js`**
- `parseHybridChartFromCSMPN()` now preserves `endingLabel`/`leftBar`/`rightBar` (not just
  `chordToken`) when a `bN:` event line replaces a bar's structure — so repeat barlines
  and voltas survive on bars that also carry hybrid rhythm.

**`tests/hybridRenderer.test.mjs`** — 6 new tests (41 total): divisions=4 + stemmed
slashes; duration→type mapping (q/e/h); rests as `<rest>`; muted `x` + `<accent/>`;
harmony at event-beat offset; repeats + voltas survive in the hybrid path.

The unified engine now matches (and exceeds) the slash panel's MusicXML export — the last
functional dependency. **16.3** (audit `↓ SVG`/`↓ PNG`/`⎙ Print` parity, then remove the
slash-panel IIFE) is now unblocked.

### SPRINT 16 CHANGES — Phase 3a (SVG download parity)

Pre-work for retiring the slash-notation panel. Audit of the panel's exports vs the main
toolbar found that **PNG, PDF, Print, and MusicXML already have main-toolbar equivalents**
that capture the unified preview (`previewEl`), but **raw SVG download existed only in the
panel** (`btnSnSvg`). This PR closes that gap so nothing is lost when the panel is removed.

**`index.html`**
- `#btnExportSvg` ("↓ SVG") in the power-tools toolbar row, next to MusicXML.
- Handler serializes the unified preview's `<svg>` (Rhythm mode) via `XMLSerializer` and
  downloads `{title}.svg`; if no SVG is present (Rhythm mode off), shows a hint.

Remaining (16.3b): the **Setlist** feature still calls `window.renderCsmpnToSvg` (defined
inside the panel IIFE). 16.3b reimplements that on `renderHybridDoc` (extracting the
`<svg>`), removes the now-dead `updateSlashNotationIfOpen` call in renderer.js, and deletes
the panel IIFE (index.html ~5343–6852), its HTML (~2186–2287), the `btnSlashNotation`
button, and the `.slashNotationPanel` CSS. The panel's `window.__*` font globals are
already set independently by `applyFBSettings()` in settings.js, so they survive.

### SPRINT 16 CHANGES — Phase 3b (Retire the slash-notation panel) ✅ SPRINT 16 COMPLETE

The unified engine (`renderer.js`) now fully supersedes the legacy slash-notation panel,
so the panel is removed. **index.html shrank by 1,773 lines.**

**`renderer.js`**
- `window.renderCsmpnToSvg(csmpnText)` reimplemented on the unified engine: calls
  `renderHybridDoc()` and returns just the `<svg>…</svg>` (strips the screen-only mode
  chip / wrapper). The Setlist printer (`printAll`) consumes this unchanged.
- Removed the now-dead `updateSlashNotationIfOpen()` call at the end of `updatePreview()`.

**`index.html`** — deleted:
- The slash-notation panel IIFE (~1,516 lines): `renderSlashNotationHtml`, `renderRow`,
  `buildSnSections`, `buildMusicXml`, `buildHybridMusicXml`, `download{Svg,Png,MusicXml}`,
  `printSlashNotation`, `getSnRenderSettings`, `_snCfg`, all `sn*`/slash helpers, and the
  panel's control + export event listeners.
- The `#slashNotationPanel` HTML markup, the `𝄞 Slash Notation` toolbar button, and the
  `.slashNotationPanel` / `.sn-*` / `#slashNotationOutput` CSS (incl. the print rule).

**Preserved (verified):**
- `window.__SLASH_FONT_FAMILY` / `__SN_NOTATION_FONT_FAMILY` / `__SLASH_FONT_PACK_ID` are
  set independently by `applyFBSettings()` in settings.js (renderer.js reads the notation
  font global), so font behavior is unchanged.
- `parseChordToken` lives in chordProcessing.js (shared), not the panel.
- Setlist still works via the new `renderCsmpnToSvg`.

**Verification:** `npm run lint` · `npm run format:check` · `npm run build` (vite parses the
inline script) · `npm run test:all` (380 + 484, 0 failures) all green; grep confirms zero
orphaned references to panel ids/functions; a vm probe confirms `renderCsmpnToSvg` returns a
bare `<svg>`.

**Sprint 16 outcome:** one SVG slash/rhythm engine. Plain charts render as even slashes
(zero-rhythm case); `{hybrid}` blocks add notated rhythm; full feature set (compound-meter
slash count, clef, key sig, nav markers, capo, ending brackets, strum arrows) and all
exports (SVG/PNG/PDF/Print/MusicXML, generic + hybrid-duration) live on the unified engine.

### SPRINT 16 — Post-unification polish (Slash-Rhythm View)

**UI rename:** "Hybrid Rhythm Guitar Mode" → **Slash-Rhythm View** across all user-facing
strings (labels, mode chip, status messages, help/tooltips). Internal identifiers
(`fbSettings.hybridRhythmMode`, `renderHybridDoc`, the `{hybrid}` block syntax, CSS
classes, localStorage key) are unchanged — preserves the documented `{hybrid}` format that
GP/CSML import emit and existing users' saved settings.

**Polish (#1 + #2):**
- **Retired the vestigial `hybridPreset` "Slash-Rhythm Preset" (Default/v1) control.** Post-
  unification the `v1` option only re-enabled the view + capped bars/row (already covered by
  the on/off toggle). Removed the field, listener, and `fbSettings.hybridPreset` plumbing in
  `index.html` + `settings.js`.
- **Augmentation dots on compound-meter slashes.** `hrIsCompoundMeter(timeSig)` +
  `hrAugDot(cx, cy, col)` in renderer.js; the zero-rhythm slash loop now draws a dot per
  slash in 6/8, 9/8, 12/8 (each visual beat is a dotted quarter). Simple meters unchanged.
- `tests/hybridRenderer.test.mjs` — 2 new tests (43 total): compound meters add one dot per
  slash (12/8→4, 6/8→2); simple meters add none.

**Remaining recommendations (next):** #3 proper tuplets in MusicXML (`<time-modification>`);
#4 collapse the three MusicXML emitters (`renderer.js` `hr*`, `chordSlashMLRenderer.js`
`csml*`, `src/export/musicXmlExporter.ts`) into a shared core. Bigger bet: audio playback.

### SPRINT 16 — #3: Tuplets in MusicXML export (time-modification)

`hrBuildHybridMusicXml` previously emitted tuplet events at their base duration with no
`<time-modification>`, so triplets didn't round-trip into notation apps. Fixed:

**`renderer.js`**
- Export resolution raised to **divisions=12** (1 quarter = 12 divs) so triplet/sextuplet
  durations are integer-exact (triplet eighth = 6 × 2/3 = 4 divs). All duration/rest/offset
  math rescaled via a `Q` constant.
- `hrTupletNormal(n)` — normal-notes for an N-tuplet (largest power of 2 ≤ N: 3→2, 5→4, 9→8).
- Tuplet events now emit `<time-modification><actual-notes>N</actual-notes><normal-notes>M
  </normal-notes></time-modification>` plus `<tuplet type="start"/>` on the first and
  `type="stop"` on the last note of each group.
- Mid-tuplet notes are placed **contiguously** (their `1 1& 2` beat slots don't represent
  true triplet timing — they're authored in regular slots + tagged `tN`); only the group's
  first note aligns to its beat slot. This eliminates spurious inter-note rests and makes the
  measure fill exactly (verified: a triplet + quarter-rest + half = 48 divs in 4/4).

**`tests/hybridRenderer.test.mjs`** — updated 4 existing tests for divisions=12 (12/6/24 +
offset 24); 3 new tuplet tests (46 total): 3:2 time-modification on all three triplet notes,
start/stop brackets, integer-exact durations filling the bar, and no time-modification on
straight rhythms.

**Limitation:** non-3-based tuplets (5,7) at divisions=12 round their per-note duration
(rare; triplets/sextuplets are exact). Remaining: #4 — collapse the three MusicXML emitters
into a shared core.

### SPRINT 16 — #4 (step 1): shared MusicXML core + renderer.js migration

First step of consolidating the browser MusicXML emitters (which had begun to drift — e.g.
`hrChordKind` matched `o7` by prefix while `csmlChordKind` matched it exactly).

**New `musicXmlCore.js`** (browser global + `window.MusicXmlCore`): single source of truth for
the low-level primitives — `mxEsc`, `mxChordKind` (merged superset of the hr/csml maps),
`mxKeyFifths` (major+minor table), `mxKeyMode`, `mxHarmony` (one `<harmony>`), `mxScoreDoc`
(score-partwise wrapper). Plain function declarations so it works in classic scripts and the
Node `vm` test context.

**`renderer.js`** — `hrChordKind`/`hrKeyMode`/`hrHarmonyOne`/`hrMusicXmlDoc`/`hrKeySigFromKey`
are now thin delegations to the core; `hrHarmonyXml` calls `mxHarmony`. Removed the duplicated
`HR_KEY_SIG_DATA` table and chord/harmony/score bodies (the visual `HR_SHARP_Y`/`HR_FLAT_Y`
offset tables stay).

**`index.html`** — loads `musicXmlCore.js` before `renderer.js`.
**`.github/workflows/ci.yml`** — `musicXmlCore.js` added to the root-JS `node --check` list and
the static-file deploy `cp` (so GitHub Pages serves it; `verify-deploy-assets.mjs` confirms).
**Tests** — new `tests/musicXmlCore.test.mjs` (6 tests, direct unit coverage); `hybridRenderer`
test harness loads the core; total npm tests 385 → 391.

Step 2 (next): migrate `chordSlashMLRenderer.js`'s `csml*` MusicXML functions to the core (with a
new vm test for `csmlToMusicXml`), removing the last duplication.

### SPRINT 16 — #4 (step 2): migrate chordSlashMLRenderer.js to the shared core ✅ #4 COMPLETE

Second/final step of consolidating the browser MusicXML emitters.

**`chordSlashMLRenderer.js`**
- Deleted the duplicated `csmlChordKind`, `csmlKeySigFifths`, `csmlKeyMode`, and
  `csmlHarmonyXml`; their call sites now use the shared core (`mxChordKind` indirectly via
  `mxHarmony`, plus `mxKeyFifths` / `mxKeyMode` / `mxHarmony`).
- The score-partwise return delegates to `mxScoreDoc(doc.title, doc.composer, measureXml)`
  (passes raw title/composer — the core escapes once, no double-escape). The local
  pre-escaped `title`/`composer` vars were removed; `xmlEsc` stays for section-label/tempo.
- musicXmlCore.js loads before chordSlashMLRenderer.js in index.html (verified).

**Verification:** captured `csml.toMusicXml(sample)` output **before and after** the migration
and diffed — **byte-identical**. So the refactor is provably behavior-preserving.

**Tests** — new `tests/csmlMusicXml.test.mjs` (4 tests) loads the core + CSML bundle in a vm
and asserts score-partwise, key fifths/mode, chord kinds, harmony count, and repeat barlines —
the browser CSML exporter had **no** prior test. `chordSlashMLRenderer.js` added to CI
`node --check`. Total npm tests 391 → 395.

**#4 outcome:** both live browser MusicXML emitters (`renderer.js` `hr*`,
`chordSlashMLRenderer.js` `csml*`) now share one core (`musicXmlCore.js`) — the chord-kind /
key-sig / harmony / score logic exists once, ending the drift. (The tests-only
`src/export/musicXmlExporter.ts` was intentionally left out of scope.)

### Post-Sprint 16 — ChordSlashML 12/8 compound-meter augmentation dots

**Bug:** the ChordSlashML editor rendered compound meters (6/8, 9/8, 12/8) as plain
slashes — `beatsPerMeasure('12/8')`=4 dotted-quarter pulses, but with no augmentation
dot, so a 12/8 bar looked identical to 4/4. (The Slash-Rhythm View already got dots in
SPRINT 16 #2; the CSML editor was the inconsistent one.)

**`chordSlashMLRenderer.js`**
- `csmlIsCompound(time)` (den===8 && num%3===0 && num>=6) + `augDot(cx, cy, col)`
  (small filled circle right of the slash notehead).
- `renderBeatNoteheads()` gains a `dotted` param; chord/slash beats draw a dot when set.
  Sub-noteheads inside compound/tuplet groups are not dotted (only the top-level pulse).
- Both `csmlToSvgDoc()` and `csmlToSvgPages()` compute `dotted = csmlIsCompound(doc.time)`
  and pass it through the explicit-beat path and the padding-slash loop.

**`tests/csmlMusicXml.test.mjs`** — 3 new tests (7 total): 12/8→4 dots, 6/8→2 / 9/8→3 /
padded→4, simple meters→0.

Known follow-up (not in this change): the CSML beat-slot model needs the slot count to
match the meter's pulse count (12/8→4 slots, 6/8→2, 9/8→3); writing more slots than the
pulse count overflows the measure. A future change could clamp `beatSpacing` to
`max(bpm, beats.length)` so over-filled measures don't run past the barline.

### Post-Sprint 16 — Embedded music-glyph font (notation renders on iOS)

**Bug:** the SVG renderers emit Unicode music glyphs — treble clef (U+1D11E),
sharp/flat (U+266F/266D), segno/coda (U+1D10B/1D10C), double accidentals
(U+1D12A/1D12B), note heads (U+2669/266A) — but the only text font the app loads
is EB Garamond, which contains **none** of them. On iOS Safari they fell back to
system fonts with spotty coverage (tofu / wrong glyphs). The clef/accidentals
named `Noto Music`/`FreeSerif` in the font stacks were never actually loaded.

**Fix — embed a real music font (`musicFont.js`, new root module):**
- A 3.8 KB subset of **Noto Music** (SIL OFL 1.1), covering exactly the 11 glyphs
  above, inlined as a `data:font/woff2;base64,…` URI — no binary asset, no CSP
  change (`font-src` already allows `data:`), no Vite/base-path risk.
- On load it injects an `@font-face` (`family: 'CSMPN Music'`) into `document.head`
  (for the live preview) and exposes `window.MUSIC_FONT_FACE` (raw CSS) +
  `window.MUSIC_FONT_FAMILY`.
- **Each generated `<svg>` carries the `@font-face` inside a `<defs><style>`** so the
  font travels with SVG downloads and the iOS **print-to-PDF** popup (a fresh
  document that does not inherit the page stylesheet) — the primary export path.

**`renderer.js`** — `_hrMusicFont()` (leads the family stack with `"CSMPN Music"`) +
`_hrMusicFontStyle()` (the embedded `<defs><style>`, empty if the module isn't
loaded → graceful degradation). Clef, key-sig accidentals, and nav (segno/coda)
text now use the music family; the SVG embeds the face. `renderCsmpnToSvg` (Setlist
printer) keeps it (it's inside the `<svg>`).

**`chordSlashMLRenderer.js`** — `musicFontFamily()` + `musicFontDefs()`; the clef and
key-sig sharps/flats use the music family; both `csmlToSvgDoc` and `csmlToSvgPages`
inject the face into the `<svg>`.

**`index.html`** — loads `musicFont.js` before `musicXmlCore.js`/`renderer.js`.
**`.github/workflows/ci.yml`** — `musicFont.js` added to the root-JS `node --check`
list and the static-file deploy `cp` (`verify-deploy-assets` confirms it's served).

**`tests/musicFont.test.mjs`** (new, 4 tests): module exposes family/faceCss/woff2
data URI (real `wOF2` signature) + single head injection; both render engines embed
the `@font-face` and lead the clef/accidental font-family with `CSMPN Music`.

Total npm tests 398 → 402.

Font: Noto Music © The Noto Project Authors (github.com/notofonts/music), SIL OFL 1.1.

### Post-Sprint 16 — Font packs made reliable + honest (finishing the font work)

**Problem:** the `CHORD_FONT_PACK_MAP` packs led with commercial fonts (Pori/Norfolk
"ASC", and a `FreeSerif`/`Segoe UI Symbol`/`Noto Music` chain) that the app never
loads. So every pack silently collapsed to the same system fallback — the packs were
indistinguishable, the advertised angled-slash-chord feature never worked, and there
was no guarantee the ♭/♯ accidentals in chord symbols (`B♭`, `F♯m`, `7♭9`) rendered.

**Key finding:** the Pori & Norfolk ASC/ASL fonts are **SIL Open Font License** (free
to install/embed) but are distributed through Notation Central's store, not a stable
CDN/GitHub URL — so they can't be bundled. The fix instead makes the packs *honest and
reliable* without depending on them.

**`settings.js` — rebuilt `CHORD_FONT_PACK_MAP`:**
- Every stack now ends in a guaranteed font: `"EB Garamond"` (loaded via Google Fonts,
  engraved serif) or system Helvetica/Arial (sans), plus `"CSMPN Music"` (the embedded
  music-glyph font from `musicFont.js`) appended **last** so per-glyph CSS fallback
  always renders ♭/♯ even when the text font lacks them.
- The commercial font names stay **first** (honoured when a user installs them on-device
  → real angled slash chords via `ss01`), harmlessly skipped otherwise.
- Result: `default` follows the Body Font selector; `pori`/`norfolk` are reliable
  EB Garamond serif that upgrade to angled slash chords if the font is installed;
  `norfolksans` is a reliable Helvetica sans. No pack can collapse to an undefined font.
- `applyFBSettings()` now appends `"CSMPN Music"` to `--fb-chord-font` on **both** paths
  (ASC packs and the body-font default), so accidentals are covered everywhere.

**`index.html`** — `--fb-chord-font` CSS default changed from the phantom
`FreeSerif`/`Segoe UI Symbol`/`Noto Music` chain to `"EB Garamond", Georgia,
"Times New Roman", "CSMPN Music", serif`. Font-pack `<select>` options relabelled to be
honest (`Default (follows Body Font)`, `Serif + Pori slash chords*`, `… Norfolk …*`,
`Sans-serif*`) with a tooltip explaining the `*` = install the free SIL-OFL font for
angled slash chords.

**`renderer.js`** — `_hrFont()` fallback gains `"CSMPN Music"` so SVG notation chord
labels render accidentals even before `applyFBSettings` sets the pack global.

**Note:** `window.__SLASH_FONT_FAMILY` is set by `applyFBSettings` but **never read**
(only `__SN_NOTATION_FONT_FAMILY` and `--fb-chord-font`/`--fb-chord-features` are live);
left in place for backward-compat.

**`tests/chordFontPacks.test.mjs`** (new, 6 tests): every stack ends with the music
font; no phantom-font references remain; every stack has a real EB Garamond/Helvetica
base; Pori/Norfolk packs lead with their installable font; sans vs serif classification;
`applyFBSettings` appends the music font to `--fb-chord-font`.

Total npm tests 402 → 408.

### Post-Sprint 16 — Remove the dead `__SLASH_FONT_FAMILY` global

Follow-up cleanup to the font-pack work. `window.__SLASH_FONT_FAMILY` was set by
`applyFBSettings()` but never read anywhere (only `__SN_NOTATION_FONT_FAMILY` and the
`--fb-chord-font`/`--fb-chord-features` CSS vars are live). Removed the assignment in
`settings.js` and the now-orphaned `slashChordFont` field from all four packs in
`CHORD_FONT_PACK_MAP` (it existed solely to populate that global). `tests/chordFontPacks.test.mjs`
`FIELDS` updated to `['fakeBookChordFont', 'notationFont']`. No behavior change — the
two live outputs (`fakeBookChordFont` → `--fb-chord-font`, `notationFont` →
`__SN_NOTATION_FONT_FAMILY`) are untouched. (`__SLASH_FONT_PACK_ID` is likewise set and
never read, but left in place as it is a pack-id string, not a font family.)

### Post-Sprint 16 — Remove the dead `__SLASH_FONT_PACK_ID` global

Final font-global cleanup. `window.__SLASH_FONT_PACK_ID` was set by `applyFBSettings()`
but never read anywhere — removed the assignment in `settings.js`. With this and the
earlier `__SLASH_FONT_FAMILY` removal, the only live font outputs of `applyFBSettings`
are `--fb-chord-font`, `--fb-chord-features`, and `__SN_NOTATION_FONT_FAMILY`. No
behavior change.

### Post-Sprint 16 — Fix Slash-Rhythm scaffold for compound meters (12/8 etc.)

**Bug (user report, "Sin City Blues" default — 12/8):** "Scaffold Rhythm Blocks" with a
dense preset produced an unreadable mess — overlapping noteheads beaming into black
blobs and chord labels colliding into mush. Three root causes:

1. **Compound-meter preset patterns overflowed the bar.** A 12/8 bar holds 12 eighths
   (6 quarter-units), but `eighth`/`funk-16` patterns summed to 8 (12/8), 4 (6/8), 6
   (9/8) quarter-units — 33%+ overflow — so events piled up. (`quarter`/`slow-blues`
   happened to *under*-fill, which is why they looked fine.)
2. **Scaffold inserted the `{hybrid}` block mid-section.** The bar-line detector in
   `toHybridCSMPN` excluded any line containing a colon, so a closing `… :|` bar line
   (which contains `:`) was missed and the block landed before it.
3. **No layout headroom for compound meters** — 4 bars/row crammed 12/8's subdivisions.

**Fixes:**
- **`importPipeline.js` `HYBRID_PRESET_PATTERNS`:** `eighth` and `funk-16` compound-meter
  cells (12/8, 9/8, 6/8) rewritten to bar-filling even eighths (`eighth` = plain,
  `funk-16` = pulse-accented). Every preset×meter now fits its bar exactly (verified by
  a new exhaustive overflow test).
- **`importPipeline.js` `toHybridCSMPN`:** bar-line detection now excludes only
  `Field: value` metadata lines (`/^[A-Za-z][A-Za-z ]*:\s/`), not lines that merely
  contain a `:` — so `… :|` closing bars are recognized and the block lands after the
  section's last bar.
- **`renderer.js` `renderHybridDoc`:** auto-caps bars-per-row for compound meters
  (12/8 & 9/8 → 2, 6/8 → 3) so dense rhythms get breathing room (auto-roomier layout).

**Tests:** `tests/hybridScaffolder.test.mjs` +3 (exhaustive no-overflow guard across all
preset×meter cells; eighth-12/8 = 12 even eighths; `{hybrid}` lands after a `:|` bar).
`tests/hybridRenderer.test.mjs` +2 (compound meters render taller / fewer bars-per-row;
dense 12/8 eighth scaffold renders without overlap warnings). npm tests 408 → 413.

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

### Enhancement — Audio playback ("hear your chart")

**Why:** the app could only ever be *seen*, never *heard* — no way to verify chord
changes or a rhythm by ear. A ▶ Play button now sounds the chart.

**`audioPlayback.js`** (new root module, `window.AudioPlayback`):
- Built-in **Web Audio synth** (triangle-osc + gain envelope, ~14 ms strum stagger) —
  100% offline, zero downloads, no CSP/network changes (iOS/stage-safe).
- Pure, unit-tested core: `chordToMidi(token)` parses raw qualities (own regex, NOT the
  display-formatted `parseChordToken`) → MIDI voicing (bass + triad/7th/6th/ext, slash
  bass at the bottom; `%`/`N.C.` → silent); `buildSchedule(source)` uses the SAME
  `parseHybridChartFromCSMPN` model as the renderer, so audio matches the page.
- **Plays chord changes in time AND follows the notated `{hybrid}` rhythm**: bars with
  events strike the chord on each hit (q/e/h durations at tempo, accents louder); plain
  bars play the chord changes (multi-chord `A_B` split evenly); `%` holds the previous
  chord; compound-meter bar length honored (12/8 → 6 quarter-units/bar).
- `createPlayer()` — browser-only runtime; `play()` resumes the AudioContext from the
  click gesture (iOS requirement); `stop()` kills all voices.

**`index.html`** — ▶ Play button on the **primary** toolbar row (all users), toggles to
■ Stop; builds the schedule from `sourceEl.value`, plays, and stops on chart edits.
Loaded via `<script src="audioPlayback.js">` before the inline script.

**CI** — added to root-JS `node --check` + deploy `cp` (verify-deploy-assets confirms).

**`tests/audioPlayback.test.mjs`** (new, 7 tests): chord voicings (maj/min/7/maj7/half-dim,
slash bass, non-pitched → empty), chord-changes timing, hybrid-rhythm timing, `%` hold,
compound-meter bar length. (Cross-realm arrays normalized via `Array.from`.) npm 419 → 426.

**Deferred (v2 ideas):** moving playhead over the SVG; per-event chords in multi-chord
rhythm bars; optional richer/sampled instrument toggle; count-in + loop.

### Enhancement — Audio playback default groove (rhythm flow)

**Feedback:** playback "sounds fine but it's stiff / not really doing anything" — on a
plain chart (no `{hybrid}` block) it held one chord per bar (a dead pad). It only
grooved when the user had manually scaffolded rhythm.

**`audioPlayback.js` — `buildSchedule` no-event branch reworked into a default groove:**
- Each bar without notated rhythm now comps the chord on every **beat pulse**
  (meter-aware: `pulseCount` = compound 12/8→4, 9/8→3, 6/8→2; simple = numerator) plus a
  softer **off-beat** → a gentle eighth-strum that flows instead of a held chord.
- **Dynamics** via a new per-strike `vel` field: downbeat 1.0, other beats 0.8, off-beats
  0.5 (groove, not a metronome). The synth `voice()` now scales gain by `vel`.
- **Swing/shuffle**: off-beats are pushed to ~0.66 of the beat (triplet feel) when the
  meter is compound **or** the chart `Style` matches `swing|shuffle|blues|jazz|boogie`;
  straight (0.5) otherwise. So a 12/8 slow-blues plays a real shuffle.
- Multi-chord bars: each pulse picks up the chord active at that fraction of the bar.
- Event (`{hybrid}`) bars are unchanged — they keep their notated rhythm (now also carry
  `vel`: accents 1.0 else 0.82).

**`tests/audioPlayback.test.mjs`** — 3 existing tests updated for the groove (downbeat =
`vel===1` markers), +2 new: straight 4/4 groove (8 strikes, even eighths, softer
off-beats) and swing/compound shuffle (off-beat near 0.66s). npm tests 426 → 428.

### Integration — Tab Translator Pro is now a handoff sender (2026-06-11)

**Context.** Tab Translator Pro (separate repo, same GitHub Pages origin) is the
recognition front-end: it turns tab/PDF/Guitar Pro/MusicXML/Power Tab files into
chord charts. It now exports **CSMPN** (Pro's native source) and pushes a chart
straight into Pro with one tap, reusing **the receiver Pro already ships**
(`consumeCsmHandoff` in `index.html`; contract in
`chord-sheet-maker/docs/HANDOFF-CONTRACT.md`).

**What changed in this repo (additive, 1 line of logic):**
- `index.html` `consumeCsmHandoff` — the success `setStatus` is now **`source`-aware**:
  `env.source === 'tab-translator-pro'` → "Imported from Tab Translator Pro — …",
  else "Imported from Chord Sheet Maker". No behaviour change to the load path; the
  receiver still keys off `formats` (priority `csmpn → chordpro → musicxml`) and is
  inert unless opened with `?import=handoff`. PowerTab/slash/hybrid/fake-book/the
  existing `chord-sheet-maker` sender are all unaffected.

**Why no more was needed here.** The receiver, the `csm:handoff:v1` envelope, and
the backup exclusion of that transient key were already in place (PR #288). Adding
a new sender is a pure sender-side change in the other repo — the contract is
explicitly designed so any same-origin app can write a v1 envelope and open Pro
with `?import=handoff`. New senders just pick a unique `source` string.

**Future ideas** (analysis in `Tab-Translator-Pro/docs/INTEGRATION-IDEAS.md`):
round-tripping Tab Translator's exact `{tab}` voicings and decoded `{hybrid}`
rhythm into Pro (it knows the real fingering + real onset timing), `Capo:`/tuning
in the CSMPN header, and a reverse "Decode this tab" link from Pro back to Tab
Translator.

### Integration — "Decode tab → Tab Translator Pro" reverse handoff (2026-06-11)

The handoff is now **bidirectional**. Beyond receiving charts from Tab Translator Pro,
CSMP can send a raw tab file BACK to it for recognition with Tab Translator's stronger
fret→chord + key engine (CSMP's own GP import uses a weaker inline table).

**`index.html` (additive, isolated):**
- Import menu: new `#btnDecodeTab` ("Decode tab → Tab Translator Pro ↗", power-only) +
  hidden `#fileInputDecode` (accepts `.gp/.gp3/.gp4/.gp5/.gpx/.ptb/.xml/.musicxml/.pdf`).
- Handler: reads the file, **chunked**-base64 (avoids the `String.fromCharCode(...whole)`
  stack overflow), guards the localStorage quota (~3 MB), writes the
  `ttp:decode:v1` envelope `{ v:1, source:'chord-sheet-maker-pro', createdAt, filename,
  b64 }`, and same-tab-navigates to `${origin}/Tab-Translator-Pro/?import=decode`.
- Mirror of the forward `csm:handoff:v1` contract; Tab Translator detects the format from
  magic bytes, so no format field is sent. Touches no existing importer/feature.

Validated by a headless byte-identical round-trip in the Tab Translator repo
(`blue-sky.gp` → base64 → decode → `parseGuitarProOrXML` → 165 bars). CSMP gates green
(lint · format · build · 484 tests). Contract documented in
`chord-sheet-maker/docs/HANDOFF-CONTRACT.md`.

## Sprint 17 — ABC Notation Suite (2026-06-14)

Brings comprehensive **ABC notation** (render · edit · playback · export · round-trip)
to the app, built on **abcjs** (already loaded, CSP-allowed) in the canonical
`index.html` track. Full analysis + the RiffScore evaluation:
`docs/ABC-NOTATION-INTEGRATION-EVALUATION.md`.

| # | Phase | Status |
|---|-------|--------|
| 17.0 | App-family framing (3 repos) + ABC integration evaluation doc | ✅ PR #322 / CSM #235 / TTP #33 |
| 17.A+B | ABC render (abcjs → SVG) + playback (ABCJS.synth transport) | ✅ PR #323 |
| 17.C | CSMPN ⇄ ABC round-trip (`csmpnToAbc` + Load into Chart / From Source) | ✅ PR #324 |
| 17.T2 | Tier-2: transpose, guitar tablature, playback instrument picker | ✅ (this entry) |

**`abcSuite.js`** (new root module, `window.ABCSuite`) — pure, unit-tested core +
browser runtime. Loaded via classic `<script>` after `audioPlayback.js`; lazy (zero
idle cost until the ABC panel is first opened). Added to CI `node --check` + deploy
`cp`; `verify-deploy-assets` confirms it ships.

- **Pure core** (no DOM/abcjs, tested in `tests/abcSuite.test.mjs`):
  - `ensureAbcHeaders(abc)` — guarantees a renderable `X:/M:/L:/K:` header (K: last)
    so a bare body or partial paste never chokes abcjs; no-op on well-formed input.
  - `extractAbcTitle`, `abcTempoBpm` (parses `Q:1/4=120` and `Q:120`), `sniffIsAbc`,
    `defaultAbcExample`.
  - `csmpnToAbc(csmpn, opts)` — reuses the SAME `parseHybridChartFromCSMPN` section/bar
    model the renderer + audio use, so the ABC matches the page. Header from chart meta;
    each bar → chord-annotated whole-bar rests (`"C"z8`) that abcjs renders as a chord
    chart AND plays as accompaniment. Carries repeat barlines (`|: :|`), 1st/2nd voltas
    (`[1`/`[2`), section labels (`"^Verse"`), multi-chord splits (`Bb_C7` → `"Bb"z4 "C7"z4`),
    `%` simile (sustains prev chord), ASCII-normalized accidentals, final barline.
  - `clampSemitones(n)` (±24), `buildRenderOptions({transpose, guitarTab})` → abcjs
    `renderAbc` options (`visualTranspose`, `tablature:[{instrument:'guitar'}]`),
    `MELODY_INSTRUMENTS` (GM picker list).
- **Browser runtime**: `ensureAbcjs()` (await the deferred CDN script), `render()` →
  SVG visualObj, `synthSupported()`, `createSynthController()` → `ABCJS.synth` transport
  (play/loop/seek/tempo-warp, iOS audio-unlock on tap). `soundFontUrl` points at
  **jsdelivr** (already CSP-allowed) → playback needs **no CSP change**.

**`index.html` — "𝄞 ABC Notation" Power-Mode panel** (next to the CSML editor):
ABC textarea + live notation (350 ms debounced) + transport + controls row
(Transpose ▼/▲ with readout, playback instrument `<select>`, Guitar-tab checkbox) +
actions (← Load into Chart, ⬆ From Source, Open/Save `.abc`, ↓ SVG, ↓ MIDI, ⎙ Print).
Transpose/tab are abcjs render options (transpose also re-voices playback via the
re-rendered visualObj); `← Load into Chart` reuses the existing `mineABCToSongModel`
pipeline; `⬆ From Source` calls `csmpnToAbc(sourceEl.value)`.

**Tests** — `tests/abcSuite.test.mjs` (22): pure-core coverage incl. a **real-stack
integration test** that drives the live `parseHybridChartFromCSMPN` (verifies the
`sections[].bars[].chordToken/leftBar/rightBar/endingLabel` contract end-to-end).
npm test 428 → 450. The abcjs render/synth DOM glue is browser-only (smoke-test on iOS,
same category as the OSMD/Web-Audio glue).

**Remaining (optional Tier-2/3 from the eval doc):** MIDI import (needs a MIDI parser —
abcjs doesn't import MIDI), Tune Trainer (slow→fast loop over the synth), soundfont
selection, multi-instrument tab tunings; PDF tunebooks / website export are out of scope.

### Post-Sprint 17 — own ABC transport (drop SynthController) + family enharmonic default

**ABC playback CSS warning fixed.** abcjs's `SynthController` inline widget demands
`abcjs-audio.css`, which our CSP `style-src` won't load from the CDN — so it printed a
red **"CSS required: load abcjs-audio.css"** box. Replaced it with our **own** transport
built on the low-level `ABCJS.synth.CreateSynth`: `abcSuite.createPlayer(visualObj, opts)`
returns `{ ready, play, pause, resume, stop, durationMs }` (play() resumes the
AudioContext from the click for iOS), and the panel renders a single styled **▶ Play / ⏹
Stop** button (`#btnAbcPlay`) — no abcjs-audio.css, no warning. `createSynthController`
removed from the API.

**Family enharmonic default — ALWAYS Bb · C# · Eb · F# · Ab** (never A#/Db/D#/Gb/G#).
`chordProcessing.js` gains `NOTES_DEFAULT = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B']`
(the same canonical table already in `fretToChord.ts` / `importGuitarPro.js`). `transposeNote`
uses it whenever no explicit `'flat'`/`'sharp'` override is passed; `transposeWholeText` now
passes the canonical default (no longer key-derived flat/sharp), so the ▲▼ transpose always
spells chords + key with the family default. Explicit `'flat'`/`'sharp'` still force pure
spelling for any caller that asks. Tests: +4 in `tests/chordProcessingUtils.test.mjs`
(canonical default for the 5 black keys + a `transposeWholeText` no-Db/G#/A#/Gb assertion).
Sibling repos (chord-sheet-maker `auto` map, Tab-Translator-Pro `NOTE_SHARP`) get the same
default in their own PRs on this branch.

### Post-Sprint 17 — ABC Tune Trainer (slow→fast practice loop)

Builds on the `createPlayer` transport. A **🐌 Tune Trainer** row in the ABC panel
(Start % / End % / Step % / Loops + Start/Stop + progress readout) loops the tune,
ramping tempo from start→end.

- **`abcSuite.js` pure (tested):** `clampPercent(n)` (10–400, 0→100) and
  `buildTrainerSteps({startPercent,endPercent,incrementPercent,loopsPerStep})` →
  flat list of tempo %s (each repeated `loops`; walks start→end by `inc`, always ends
  exactly on `end`; `inc:0` just loops the start tempo; capped at 200 entries).
- **`abcSuite.js` runtime:** `createPlayer` gains `opts.tempoPercent` → scales playback
  via abcjs's `millisecondsPerMeasure` init override (no re-render) + scaled `durationMs`.
  `createTrainer(visualObj, opts)` chains `createPlayer` through the steps on one shared
  AudioContext, advancing on each step's duration; `onStep(i,total,pct)` / `onDone()`
  callbacks; `{ steps, start(), stop() }`. Browser-only.
- `index.html`: trainer row + wiring; rebuild/close/Play all stop the trainer.
- `tests/abcSuite.test.mjs` +6 (clampPercent, step schedules incl. runaway cap + end<start).
  npm test 453 → 459.

### Post-Sprint 17 — ABC soundfont selection

A **Font** picker in the ABC panel chooses the playback soundfont. `abcSuite.SOUNDFONTS`
lists three (all jsdelivr-hosted → CSP-clean): `Default (compact)` = the abcjs set,
`FluidR3 (fuller)`, `MusyngKite (richest)`. The panel `curSoundfont()` feeds
`soundFontUrl` into `createPlayer`/`createTrainer`; changing it rebuilds the player.
`tests/abcSuite.test.mjs` +1 (list shape, all-jsdelivr, default = first = `SOUNDFONT_URL`).
npm test 459 → 460.

### Post-Sprint 17 — MIDI import (.mid/.midi → CSMPN)

abcjs (and the other importers) can't read MIDI, so **`midiImport.js`** (new root
module, `window.MidiImport`) is a zero-dep Standard MIDI File parser + a tolerant
chord-per-bar recogniser. All pure (DOM-free) and unit-tested.

- `readVLQ`, `parseMidi(bytes)` → `{ ppq, format, tempoBpm, timeSig, keySig, notes:[]}`
  (absolute-tick note-on/off pairing, running status, meta tempo `FF51` / time-sig
  `FF58` / key-sig `FF59`, sysex skip; **channel 10 / index 9 percussion dropped**;
  SMPTE division → 480 ppq fallback).
- `notesToBars(notes, ppq, timeSig)` slices into bars (`barTicks = num·ppq·4/den`),
  keeps duration-weighted strong pitch classes (≥10% of the bar), bass = lowest
  structural note; capped at 256 bars.
- `recognizeChord(pcs, bassPc)` — tolerant scoring `inter − 0.8·extra − 1.2·missing`
  over the shared chord-pattern table (same intervals as `importGuitarPro`), **family
  spelling** (Bb C# Eb F# Ab), slash bass when bass≠root, one pc → bare note name,
  weak match → `null`.
- `midiToCsmpn(bytes|parsed, opts)` — header (Title/Key/Time/Tempo) + one chord per
  bar, consecutive identical → `%`, empty → `N.C.`, `barsPerRow` per line.
- `index.html`: Import-menu **MIDI (.mid)** item + `.mid`/`.midi` in the main file
  input accept + a binary branch (reads `arrayBuffer()` → `midiToCsmpn` → `parseCSMPN`
  for diagnostics → source). CI `node --check` + deploy `cp` updated; `verify-deploy-assets`
  passes (20 refs).
- `tests/midiImport.test.mjs` (11): VLQ, a hand-built minimal SMF round-trip
  (header/tempo/4-4/notes), chord recognition (triads/7ths, flat roots, slash, single
  note), `notesToBars`, `keyName`, and `midiToCsmpn` (full chart + `%` collapse).
  npm test 460 → 471.

**Honest limit (documented):** MIDI is raw polyphony with no chord symbols, so
chord-per-bar is an approximation (passing tones / dense arrangements won't always match
a lead sheet) — a starting chart to clean up, same spirit as the GP/PDF importers.

### Post-Sprint 17 — abcjs-API verification pass + instrument-picker fix

Verified the ABC suite's abcjs 6.2.2 API assumptions against the abcjs source/types
(the browser-only glue had only its pure logic tested). Confirmed correct:
`renderAbc` options `visualTranspose` + `tablature:[{instrument:'guitar'}]`;
`CreateSynth.init` reads `soundFontUrl` from a **nested** `options` object but
`millisecondsPerMeasure` from the **top level** (our `createPlayer` matches);
`getMidiFile(abc,{midiOutputType:'encoded'})`, `synth.supportsAudio()`,
`visualObj.getTotalTime()` / `millisecondsPerMeasure()` all exist.

**Bug found + fixed — the instrument picker was a silent no-op.** abcjs's `CreateSynth`
reads the melody instrument **only from the tune's `%%MIDI program` directive**, never
from a synth `options.program`. So `abcSuite.render` now injects `%%MIDI program N`
(via new pure `withMidiProgram(abc, program)`, no-op if the tune already has one, clamps
0–127) when a program is chosen, and the instrument `<select>` change now triggers a
**re-render** (instrument is a visualObj concern), not just a player rebuild. The
soundfont `<select>` still only rebuilds the player (it *is* a synth init param).
Also hardened `createPlayer.durationMs` to refine from `prime()`'s returned `duration`
(reliable Play/Stop auto-reset). `tests/abcSuite.test.mjs` +3 (withMidiProgram inject /
no-op / clamp; `buildRenderOptions` no longer leaks `program`). npm test 471 → 474.

**Still needs a real-device pass:** the abcjs render/synth DOM glue is browser-only —
smoke-test on iOS Safari (render, ▶ Play, transpose/tab redraw, soundfont + instrument
change, Tune Trainer ramp, ↓ MIDI/SVG/Print, `.mid` import). **(Smoke-tested OK on iOS
Safari, 2026-06-16.)**

### Post-Sprint 17 — chordTheory.js: single source for chord-recognition data

The canonical note spelling (`NOTE_NAMES`) and chord-template table (`CHORD_PATTERNS`)
were copied into **three** files — `importGuitarPro.js`, `midiImport.js` (a divergent
20-pattern subset), and `src/utils/fretToChord.ts` — a drift risk on every pattern add or
spelling change. Consolidated into **`chordTheory.js`** (new root module,
`window.ChordTheory`), following the `musicXmlCore.js` shared-browser-global precedent.

- **`chordTheory.js`** exports `NOTE_NAMES` (family default Bb·C#·Eb·F#·Ab) + the full
  26-entry `CHORD_PATTERNS` (fretToChord order; order is significant for exact-match +
  tolerant-scorer tie-breaks). Loaded as a classic `<script>` after `utils.js` (before
  `midiImport.js`, and before the deferred `importGuitarPro.js`).
- `importGuitarPro.js` (`_CHORD_PATTERNS`/`_NOTE_NAMES`) and `midiImport.js`
  (`CHORD_PATTERNS`/`NOTE_NAMES`) now read `window.ChordTheory` — local copies deleted.
  midiImport's recogniser gains the full table (better coverage; clean triads still win
  by score). The vm test harnesses load `chordTheory.js` into the context first.
- `src/utils/fretToChord.ts` (the TS/React-track twin, can't consume a browser global at
  runtime) keeps its literal table but now **`export`s** `NOTE_NAMES`/`CHORD_PATTERNS`
  and is **pinned equal** to `chordTheory.js` by `tests/chordTheoryParity.test.ts` (a
  drift guard — CI fails if either side is edited without the other).
- New `tests/chordTheory.test.mjs` (data shape/spelling) + `tests/chordTheoryParity.test.ts`
  (TS twin == browser source). CI `node --check` + deploy `cp` updated;
  `verify-deploy-assets` passes (21 refs). npm test 474 → 477; test:parsers +2.

### Post-Sprint 17 — ABC voiced chords (real staff notation + guitar tab)

**Problem:** `csmpnToAbc` emitted `"Bb7"z8` — the chord *name* over a whole-bar **rest**,
so the rendered ABC showed chord symbols above empty bars (no noteheads, no tab). The
ask: render each chord as actual notation **and** tablature, using the chord database.

**Fix — voiced mode in `abcSuite.js` (pure, unit-tested):**
- `chordTokenToMidis(token, patterns)` — parses a chord token (root + quality + slash
  bass), looks the quality up in the shared `chordTheory.js` `CHORD_PATTERNS`, and
  stacks MIDI pitches (root from C3; slash bass an octave below). Robust suffix
  resolution (Δ/°/ø + aliases; unknown → major/minor triad fallback) so any chord voices.
- `midiToAbcPitch(midi, names)` — MIDI → ABC pitch with an **explicit accidental**
  (`^`/`_`/`=`) so the pitch is exact in any key; spelling uses the family `NOTE_NAMES`.
- `chordToAbcChord(token)` → an ABC chord `[..]` (defaults to `window.ChordTheory`).
- `csmpnToAbc(csmpn, { voiced:true })` emits `"Bb7"[_B,=D=F_A]8` instead of a rest —
  abcjs renders stacked noteheads on the staff AND guitar tab (with the tablature
  option). `%` sustains the previous chord's notes; `N.C.`/empty stay rests; default
  (`voiced:false`) keeps the chord-symbol-over-rest chart unchanged.
- `index.html`: **Voice chords** checkbox (default on) in the ABC panel; `⬆ From Source`
  passes `voiced` and auto-enables Guitar tab so staff + tab show together.

**Honest limit:** voicings are **pitch-correct** but use the family enharmonic spelling
(e.g. Emaj7's 3rd/7th show as Ab/Eb, not G#/D#) — playback + tab (fret-based) are exact;
per-chord *ideal* diatonic spelling is a separate, larger problem. **(Confirmed correct
for guitar by the user — flat-leaning spelling is the desired rendering, not a defect.)**

**Polish:** slash-chord basses are clamped on/above the guitar low E (MIDI 40) —
`Am/C`/`F/C` were voicing the bass at C2 (36), below the fretboard, so the tab couldn't
place it; now `bassMidi += 12` when `< 40`, keeping it pitch-correct and renderable.
(12/8 whole-bar chords emit `[..]12`, same duration as the rest version that already
prints — no issue.) `tests/abcSuite.test.mjs` +9 total (voicing pitch classes, slash-bass
range, voiced/`%`/N.C. emission, default unchanged). npm test 477 → 485.

### Post-Sprint 17 — chordsheet.com fakebook PDF import

**Problem:** a chordsheet.com PDF export is **not** plain-text "barline ASCII" as it
looks — its PDF text layer uses a **private-use-area (PUA) music font** where
accidentals, chord-quality superscripts, barlines, similes and the time signature are
custom glyphs (e.g. `U+E10D`=♭, `U+E197`=⁷, `U+E190`=°, `U+E180`=MA/maj, `U+E030`=barline,
`U+E500`=simile, `U+F587`=12/8). The UG-Pro PDF importer mangled them.

**`chordsheetPdf.js`** (new root module, `window.ChordsheetPdf`) — zero-dep, all pure +
unit-tested (codepoints via `String.fromCharCode` so the source stays ASCII):
- `decodeChordsheetGlyphs(text)` — PUA glyph → text (`B♭⁷` → `Bb7`, `E°⁷` → `Eo7`,
  `E♭ᴹᴬ⁷` → `Ebmaj7`).
- `detectMeter` (time-sig glyph → `12/8`, default `4/4`), `isChordsheetText` (URL or the
  barline glyph).
- `groupItemsIntoText(items)` — reconstruct lines from pdfjs text items **gap-aware**, so
  a chord split into `B`+`♭`+`7` runs re-joins into `Bb7` while real spaces stay spaces.
- `chordsheetTextToCsmpn(text, opts)` — header (Title/Style/Time/Tempo) + per-section bars;
  collapses barline-glyph runs to one `|`, joins multi-chord bars with `_`, similes → `%`,
  section labels (Verse/Pre-Chorus/Chorus/Bridge/1st·2nd Ending/CODA), drops the bare
  AABA rehearsal letters.
- **`importPipeline.js`** `importUGProPDF`: a detection pass runs first — extracts pdfjs
  items, groups to text, and if `isChordsheetText` returns CSMPN directly; otherwise falls
  through to the UG-Pro geometry path (try/catch-guarded, zero risk to existing imports).
- `tests/chordsheetPdf.test.mjs` (7) — glyph decode, meter, gap-aware item grouping, and a
  **real-export fixture** (`tests/fixtures/chordsheet-sincityblues.txt`, "Got it wrong
  blues") → asserts sections/bars/similes/endings and that the CSMPN parses cleanly through
  `parseCSMPN` (14 sections, 83 tokens). CI `node --check` + deploy `cp`; verify-deploy
  passes (22 refs). npm test 485 → 492.

**Validated** end-to-end against the real 4-page PDF (Verse-1 similes, the bridge passing
runs `B7 C7 Db7 D7` / `Eo7 Go7 Bbo7`, 1st/2nd endings, CODA `Bb B13`). The pdfjs
item-grouping glue is browser-only → **iOS smoke-test pending** (upload the .pdf, confirm
the chart loads).

## Sprint 18 — chordsheet.com native-syntax parity (2026-06-23)

**Goal:** make the main fake-book editor's authoring language an **exact superset of
chordsheet.com's native chart syntax** — every construct in the chordsheet.com cheat
sheet (v04) and in real `chordsheet.com/song/source` exports parses and renders
correctly. Kept fully **backward-compatible** (the whole app family — GP/MIDI/ABC/PDF
importers, the handoff contract, setlists — emits CSMPN, so this is additive, never a
breaking replace). Audit found ~70% already supported; this sprint closed the gaps.

### Gaps closed
| Feature | chordsheet.com | Where |
|---------|----------------|-------|
| `§` Segno (kept `$` as legacy alias) | `§ Segno` | `chordProcessing.js` `renderBeatContent` symbolMap |
| `r8` eighth-note rest (had r1/r2/r4) | `r8` | `renderBeatContent` restMap + `/^r[1248]$/` |
| Optional chord → parentheses | `A?` / `B_C?` | `renderBeatContent` `optional` flag + `.optionalChord` CSS |
| Square-bracket group → one bar | `[A B_C]` | `tokenizeBars` bracket-awareness + `parseBarStructures` |
| Number-before-x repeat | `(A B)3x` | `parseBarStructures` `readTimes` + close-detection regex |
| Per-bar time signature | `2:4 A` `3:4 B` | `parseBarStructures` `pendingTimeSig`/`makeBar` → `renderMeasure` `.measureTimeSig` |
| Three-column section text | `- lc`/`- cc`/`- rc`, two-space cols | `csmpnParser.js` `parseColumnText` → `renderSectionMarker` `.sectionColumns` |
| Chord diagrams (def + triggers) | `// C7 x32310[fingers]`, `B7.`, `. A B` | `csmpnParser.js` `parseDiagramDefinition`; `chordProcessing.js` diagram engine |
| `==` double-equals section (endings) | `== 1st Ending` | `csmpnParser.js` marker pre-check |

### `chordProcessing.js`
- `renderBeatContent`: `§` Segno alias; `r8` eighth rest (`𝄾`); trailing `?` → `.optionalChord`
  wrap; trailing `.` (chord-like only, guarded against `N.C.`/`D.C.`/`D.S.`) → inline chord
  diagram. Diagram prepend honours `_csDiagramThroughout` (a `.`-leading line) or the
  per-chord trigger.
- `tokenizeBars`: bracket-aware (`inBracket`) so `[A B_C]` stays one token.
- `parseBarStructures`: new `makeBar(token, extra)` helper consumes `pendingLeft` +
  `pendingTimeSig`; handles `[A B_C]` (inner spaces → `_` beats, one bar), `N:D` time-sig
  tokens (attach to next bar), and `(…)3x`/`(…)x3` repeats. All push sites refactored
  through `makeBar`.
- `transposeChordToken`: passes `N:D` time-sig tokens through; transposes chords **inside**
  `[ ]` groups (preserving brackets + spacing); trailing `?`/`.` survive transpose.
- New chord-diagram engine: `_csDiagramDefs` (from `doc.diagrams`), `_csDiagramThroughout`,
  `_CS_DIAGRAM_BUILTIN` (24 common open-chord shapes, low-E→high-e), `lookupDiagramVoicing`,
  `chordDiagramSvgHtml` (compact inline SVG fretbox; nut/fret-shift, ×/○ indicators,
  finger dots; `currentColor`), `renderChordDiagramHtml`.

### `csmpnParser.js`
- `parseColumnText(text)` — `lc`/`cc`/`rc` keyword or two-or-more-space split → `[l,c,r]`;
  plain single label → `null` (back-compat).
- `parseDiagramDefinition(str)` — `Name frets[fingers]` → `{name, frets, fingers}`
  (6 strings low-E→high-e; optional 6 finger digits).
- `parseCSMPN`: `//` lines collect `doc.diagrams`; leading `.` lines set `block.diagrams=true`
  (dot stripped); `-`/`:`/`=` markers parse `block.columns`; new `==` pre-check → boxed `=`
  section (strips both `=`, e.g. `== 1st Ending`).

### `renderer.js`
- `renderDoc` publishes `_csDiagramDefs = doc.diagrams`; `renderBars(tokens, indent, diagrams)`
  sets `_csDiagramThroughout`.
- `renderMeasure(bar, alignClass)` now takes the bar object (string still accepted) and
  renders a per-bar time signature via `renderInlineTimeSig`.
- `renderSectionMarker` renders `block.columns` as a 3-column flex row (no rehearsal letter).

### `index.html`
- CSS: `.optionalChord` (parentheses via ::before/::after), `.measureTimeSig`/`.tsNum`/`.tsDen`,
  `.sectionColumns`/`.colL`/`.colC`/`.colR`, `.chordDiag`/`.diagSvg`.
- In-app **Editing syntax** help rewritten as the full chordsheet.com reference.

### Validation — real "Sin City Blues" chordsheet.com source
Parsed + rendered the exact native `chordsheet.com/song/source/339639` export verbatim
(provided by the user as the reference chart): header meta, `=`/`==`/`"quoted"` section
labels, multi-chord split bars (`Bb7_B7_C7_Db7_D7`), parenthesised extensions (`F7(13)`),
`F♯9`, `%` similes, 1st/2nd endings, CODA — **zero warnings**.

### Tests
- `tests/chordProcessingUtils.test.mjs` — +5 suites: beat tokens (§/$/r8/optional/N.C.),
  bar structures (`[ ]`/time-sig/`3x`/`x3`), transpose preservation, chord-diagram
  lookup+render.
- `tests/csmpnParserChordsheet.test.mjs` — **new** (loads `chordProcessing.js` +
  `csmpnParser.js` in one vm): `parseColumnText`, `parseDiagramDefinition`, `parseCSMPN`
  (diagrams / leading-`.` / columns / `==`), and the real Sin City Blues source as a
  regression fixture. Added to the `npm test` script.
- Gates green: `npm run lint` · `npm run format:check` · `npm run build` ·
  `npm run test:all` (**528 npm-test + 486 test:parsers = 1014, 0 failures**;
  npm-test 524→528, +new file).

## Sprint 19 — Import Quality Arc: PDF recovery, N.C. elimination, harmonic analysis ✅ COMPLETE (2026-07-15, PRs #339/#340/#341)

Diagnosed against a real matched pair of files (Dire Straits "Sultans Of Swing"):
the UG Pro PDF printout and the identical native `.gp` — the user's converted
outputs showed the PDF path producing garbled, structureless charts and the GP
path missing key/tempo polish.

| # | Task | Status |
|---|------|--------|
| 19.1 | `inferKeyFromChords()` in chordTheory.js — chord-based key inference | ✅ PR #339 |
| 19.2 | UG Pro PDF importer: flats, sections, artist, tempo, time sig, key, scale-aware clustering | ✅ PR #339 |
| 19.3 | GP importer polish: tempo rounding, `[bracket]` strip, default-key inference | ✅ PR #339 |
| 19.4 | `sniffBinaryMusicExt()` — magic-byte format routing for extensionless uploads | ✅ PR #339 |
| 19.5 | Floating ⎙ Print button (visible when toolbar Print scrolled off-screen) | ✅ PR #339 |
| 19.6 | Cross-track harmony recovery for N.C./% bars in GP import | ✅ PR #340 |
| 19.7 | Bass-priority chord analysis engine + key-aware enharmonic spelling | ✅ PR #341 |

### PR #339 — UG Pro PDF structure/metadata recovery + GP polish

**Root causes found in the UG Pro (Guitar Pro–rendered, MuseScore-engraved) PDF text layer:**
- Chord-symbol flats are the SMuFL **csym** glyph **U+ED60** (a separate text run
  ~4pt after the root letter) — the importer dropped it, so every Bb imported as B.
  (Naturals U+ED61, sharps U+ED62 likewise. STAFF accidentals are U+E260-range and
  must be left alone.)
- Section markers are bracketed single items (`[Intro]`, `[Verse 1]`) sharing a
  y-band with the first chords of their system — line-level section detection
  can never catch them.
- Title/artist are the two largest-font lines on page 1; tempo is a metronome
  mark (`U+ECA5` glyph + `= 149` span); time sig is stacked SMuFL digits
  (U+E080–E089). All present, all previously ignored.
- The fixed 20pt y-cluster threshold scrambled chord order — UG Pro engraves at a
  large user-unit scale (chord font ≈ 40) where in-system collision-avoidance
  offsets exceed 20pt.

**`importPipeline.js` — `importUGProPDF` + new pure helpers (all unit-tested):**
- `translateChordSymbolGlyphs(s)` — U+ED60–ED64 → `b`/``/`#`/`##`/`bb` at item ingestion
- `extractPdfSectionLabel(s)` — `[Verse 1]`-style items pulled pre-clustering into
  `pageSectionMarks`, interleaved by y-position via `flushSectionMarksAbove()` →
  `- Verse 1` CSMPN markers (guard: `[A7]` bracket chords rejected)
- `pdfTempoFromText(s)` — `♩= 149` marks → `Tempo:` header; tempo items filtered from chord lines
- `detectSmuflTimeSigFromItems(items)` — stacked SMuFL digit rows → `Time:` (multi-digit, e.g. 12/8)
- Title→artist capture: first no-chord line = title, next qualifying line on page 1 =
  Composer; plus `Words and Music by …` credit lines
- `CHORD_Y_THRESHOLD = max(20, medianChordFontSize × 1.25)` — scale-aware clustering
- Key backfill via `inferKeyFromChords` when the text layer has no key
- Rendered-tab detection (SMuFL clef/notehead glyphs) → diagnostics + status tip
  "importing the original Guitar Pro file gives an exact conversion"

**`chordTheory.js`** — `inferKeyFromChords(chords)`: 24-key diatonic scoring
(major + harmonic-minor V), tonic first/last-chord bonuses, coherence floor.
`Dm C Bb A7 → Dm` (not C or F).

**`importGuitarPro.js`** — fractional AlphaTab tempos rounded (148.999 → 149);
`[brackets]` stripped from GP section labels; key inference when the GP key sig is
the untouched editor default (0 accidentals/major) — an explicitly authored key
signature is always trusted.

**`index.html`** — `sniffBinaryMusicExt(bytes)` (in importPipeline.js) routes
extensionless/misnamed uploads by signature: GP3–5 (`FICHIER GUITAR PRO` length-
prefixed string), GPX (`BCFZ`/`BCFS`), GP7/8 (zip containing `score.gpif`), Power
Tab (`ptab`), MIDI (`MThd`), PDF, MXL (zip + `container.xml`), bare XML. Wired into
the main `fileInput` handler (sniffs first 64KB when no known extension). Plus
`#btnPrintFloat`: fixed bottom-right ⎙ mirror of toolbar Print, shown via
IntersectionObserver only while the toolbar button is off-screen; hidden in print media.

### PR #340 — Cross-track harmony recovery (the "N.C. problem")

The converter read harmony from ONE selected chord track; when that track went
melodic (intros, solos), bars collapsed to `N.C.`/`%` even though the harmony was
in the other tracks. Now, when the chord track yields nothing for a bar:
- `_harvestBarPcs(allTrackData, mi)` — duration-weighted pitch classes sounding in
  that bar across **every non-percussion track**, plus the bar's lowest-note pc
- `_recognizeChordFromPcs(weights, bassPc, opts)` — tolerant recognition (delegates
  to chordTheory since PR #341); guardrails: ≥2 structural pcs (≥10% of bar weight)
  + confidence floor, so lone melody notes / true silence stay honest `N.C.`/`%`
- Recovered chord equal to the previous bar still collapses to `%` (simile)

Sultans intro went from `Dm | % | % | % | % | % | % | %` to real recovered harmony;
verses/solos now carry the full progression; exactly one honest N.C. remains (the
silent pickup bar).

### PR #341 — Bass-priority chord analysis + key-aware enharmonic spelling

`chordTheory.js` is now the family's shared harmonic analysis engine implementing
the functional-analysis sequence *isolate bass → intervals from candidate roots
(bass-rooted reading preferred) → tritone check → contextual label*:

- **`recognizeChordFromPcs(pcWeights, bassPc, opts)`** — Bass-Priority Rule: the
  bass-rooted reading wins ties/near-ties (margin 1.5), so `[C,E,G,A]`/C = **C6**,
  /A = **Am7**; `[Bb,D,F,G]`/Bb = **Bb6**, /G = **Gm7**. Hybrid upper-structures
  fall out of the same rule (Bb triad over C bass → **C9sus4**, G triad over E →
  **Em7**) — no hardcoded table. Tritone rule: +0.4 bias to dominant-family
  patterns when root+3rd+b7 all sound (`{C,E,Bb}` → **C7**). Inversion labeling:
  structural chord-tone bass ≠ root → slash (`C/E`); `opts.slash:false` disables.
  A non-structural (passing) bass never steers naming.
- **`keyFifths(keyStr)`** (−7…7, majors+minors+worded forms) and
  **`spellPcForKey(pc, keyStr)`** — sharp keys spell sharpward (pc 8 in E = G#),
  flat keys flatward (pc 8 in Fm = Ab), unknown/0-fifths → family default
  (Bb C# Eb F# Ab). **The family NOTE_NAMES default is unchanged**; key-aware
  spelling applies only where a key is actually known (`opts.key`).
- `importGuitarPro.js` `_recognizeChordFromPcs` is now a thin delegation; the
  declared GP key is computed **before** the measure loop and passed as
  `recoveryOpts.key` (untouched-default key → null → family spelling).

### Testing & verification pattern used (repeat this)
- Every fix was diagnosed against the real file pair, then verified end-to-end by
  running the REAL `importUGProPDF` in a Node vm (pdfjs-dist from node_modules +
  DOM stubs; see the harness pattern in tests/importPipelineUtils.test.mjs) and the
  real `_buildCsmpnFromScore` against the real `.gp` parsed by
  `npm i --no-save @coderline/alphatab` in Node.
- **Fixture-loop principle:** when a real file converts badly, that file becomes a
  fixture + regression test. Ask the user for the file + Import Details panel output.

### Known follow-ups (not yet done)
- `midiImport.js` still has its own `recognizeChord` — consolidate onto
  `ChordTheory.recognizeChordFromPcs` (behavior-diff carefully; midiImport's tests pin it)
- Re-harmonization/analysis assistant (secondary dominants V/V, tritone subs,
  modal-mixture bVI/iv/bVII borrowing flags) — an analysis layer over finished
  charts, built on the tritone + bass data the engine now exposes
- Scale-degree-exact enharmonic spelling (D# vs Eb by degree, not just key direction)
- MusicXML deep-read: analyze actual bass-clef notes on piano lead sheets instead of
  trusting only printed chord symbols
- Optional "prefer simple chord names" toggle (recovered voicing names like Dsus4/Gsus2
  are note-accurate but verbose for fake books)

## Feature — Performance Lyrics Mode (auto-scrolling stage lyric sheets, 2026-08-18)

The inverse of the app's chord-centric pipeline: instead of turning a source into a
chord chart, **Performance Lyrics Mode** ingests a RAW external lyric page and turns it
into a clean, structured, **BPM/duration-timed auto-scrolling** lyric sheet for the
stage. Distinct from the existing `LyricsView` (which strips chords from the app's OWN
CSMPN chart and scrolls by a manual speed slider) — this reads pages the app never
authored (chord-over-lyrics sheets, AZLyrics-style plain pages, Genius-style pages with
`[Section]` headers), **infers sections** when the page has none, and times the scroll
to the song.

**`performanceLyrics.js`** (new root module, `window.PerformanceLyrics`) — a pure,
headless-tested core + a browser-only stage-view runtime, following the
`lyricsView.js`/`backupRestore.js` precedent. Loaded as a classic `<script>` after
`chordsheetPdf.js`.

- **Pure core** (no DOM, tested in `tests/performanceLyrics.test.mjs`):
  - `normalizeText(raw)` — CRLF→LF, strip zero-width chars, decode HTML entities
    (`&amp;`/`&#39;`/…), trim whitespace per line.
  - `isChordOnlyLine` (>60% chord tokens AND no lyric words) + `stripInlineChords`
    (removes bracketed `[Am7]`/`{C#m}` always; unbracketed chord tokens only when
    whitespace-delimited, so "Amazing" keeps its "Am").
  - `isBoilerplate`/`stripBoilerplate` — drops AZLyrics/Genius junk ("You might also
    like", "Submit Corrections", "Embed"/"5Embed", "N Contributors", ©/writer credits,
    ad placeholders).
  - `detectMetadata` — title/artist/BPM/time-sig, but title/artist consumed ONLY on a
    strong signal (`Title:`/`Artist:`/`By:` label, a quoted or "… lyrics" page title, a
    `by <name>` line). A plain content line is NEVER grabbed as a title, so an untitled
    raw paste keeps its first verse.
  - `detectExplicitSections` (Genius `[Verse]`/`[Chorus]` markers) + `detectInferredSections`
    (AZLyrics: blank-line blocks → fingerprint + exact-map/`≥0.85` Levenshtein clustering →
    most-repeated block = Chorus, distinct blocks numbered Verse 1..n, best-effort
    Pre-Chorus/Bridge/Outro only on an unambiguous signature). Fuzzy matching is skipped
    past 120 blocks (a document, not a song) to keep the pass O(n) — a 10k-line paste
    parses in <500ms.
  - `countSyllables`/`lineSyllables` (vowel-group heuristic w/ silent-e + `-le` handling).
  - `parseLyrics(raw)` → `{ title, artist, bpm, timeSignature, sections:[{label, lines}] }`.
  - `buildTimingPlan(model, {bpm, duration|durationSeconds, timeSignature, syllablesPerBeat})`
    — `total_beats = BPM/60·duration`; per-line beats = `ceil(syllables/spb)`; scaled to
    fill (never overshoot) the requested duration; each line/section gets
    `startTimeSeconds`/`durationSeconds`. `flattenPlan` for the scroller.
  - `interpolatePosition(t, keyframes, easing)` — monotonic, end-clamped, linear/smoothstep;
    drives the rAF scroll so it never jumps between lines. `parseDuration` (`mm:ss`/`m.ss`/sec).
- **Browser runtime** `openPerformanceLyrics()` — a full-screen modal: a setup pane
  (paste/`.txt`/`.md` upload, BPM, duration, syllables-per-beat, **tap tempo**, editable
  section-label preview) → a stage pane (high-contrast dark theme, adjustable font 20–80px
  with `+`/`-` shortcuts, sticky current-section header, centered highlighted current line +
  dimmed next line, timed rAF auto-scroll, Play/Pause/Restart/jump-to-section, **reduced-
  motion** step mode, `Esc`/space keys). Persists the last paste + timing settings to
  `localStorage["csmpn_perfLyrics_v1"]`.

**`index.html`** — `🎤 Perform Lyrics` button beside the existing Lyrics button (prepare
stage); `<script src="performanceLyrics.js">` after `chordsheetPdf.js`; click handler opens
the modal.

**Integration plumbing:** `csmpn_perfLyrics_v1` added to `backupRestore.js` BACKUP_KEYS +
the `offlineStore.js` FALLBACK_KEYS mirror; `performanceLyrics.js` added to `sw.js` PRECACHE,
the CI `node --check` list, and the deploy `cp` list (`verify-deploy-assets` confirms — 31
refs). `tests/performanceLyrics.test.mjs` (39 tests) added to `npm test`; 4 fixtures under
`tests/fixtures/perf-lyrics/` (Genius / AZLyrics / chord-over-lyrics / inline-chords).

**Design note (assumption, in the module header):** rather than add a new top-level mode
tab to the 318 KB index.html monolith, this ships as a modal launched from a button —
self-contained, zero risk to the chord-chart workflows, matching how `LyricsView`/
`StageSheets` already work. Offline after first load; no server-side parsing.

**Gates green:** `npm run lint` · `npm run format:check` · `npm run build` ·
`npm run test:all` (**889 npm-test + 486 test:parsers = 1375, 0 failures**) ·
`npm run verify:deploy`. The stage-view DOM glue (rAF scroll, modal) is browser-only —
smoke-test on iOS Safari (paste a page, Build, ▶ Play, tap-tempo, font +/-, jump-to-section).

**Honest limits (documented):** the syllable heuristic is English-tuned (non-English lyrics
still time, less precisely — never crash); section inference targets common pop V/C/V/C
structures (Verse+Chorus are the reliable calls, Bridge/Pre-Chorus/Outro best-effort);
title/artist need a strong signal or stay empty ("Untitled").

## Performance Lyrics follow-up — Print/PDF, font options, + import-lyrics fix (2026-08-18)

Three user-requested follow-ups after the initial Performance Lyrics Mode ship (PR #371).

**1. Print / PDF export.** `performanceLyrics.js` gains a pure `buildPrintHtml(model, opts)`
that emits a clean, paginated, self-contained lyric sheet (title/artist + section labels +
lyric lines, escaped, with a `@media print` stylesheet). The stage view's new **⎙ PDF**
button opens it in a popup and auto-prints — desktop "Save as PDF" / iOS share-sheet PDF.
Pop-up blocked → falls back to `window.print()` (the modal's print CSS already renders the
scroller statically black-on-white).

**2. Font options.** `FONT_STACKS` (7 system-safe stacks incl. the app's EB Garamond) +
`fontCssById`. A **Font** `<select>` in the stage toolbar changes the scroller face live and
persists (`fontId` in `csmpn_perfLyrics_v1`); the print output honours it. Font size already
had A+/A−/keyboard `+`/`-` (20–80px). Font-face change recomputes the scroll keyframes (line
heights shift). Tests: +5 in `tests/performanceLyrics.test.mjs` (FONT_STACKS shape, fontCssById
fallback, buildPrintHtml title/sections/lines/font/escaping/empty-line). 39 → 44.

**3. Fix — the *other* Lyrics view (`LyricsView`) said "No lyrics found" on imported sheets.**
Root cause: `fbSettings.includeLyrics` defaults to **false**, and every importer wrapped its
CSMPN in `filterLyricsLines()` **before storing to `sourceEl.value`** — permanently discarding
the `; <lyric>` lines importPipeline emits (importPipeline.js:53). `LyricsView` then read an
already-stripped source and correctly found nothing. But `updatePreview()` (renderer.js:1535)
**re-filters at render time**, so stripping at import was pure data loss.

Fix — *store the full source, hide lyrics at presentation*:
- The 25 `const finalCsmpn = filterLyricsLines(csmpn)` import store-sites (+ the `loadCsmpn`
  handoff loader and the ABC "Load into Chart" path) now store the **unfiltered** CSMPN, so the
  `;` lyric lines survive into the chart and `LyricsView` / Stage Sheets / Perform Lyrics can
  read them.
- The fake-book chart still renders chords-only (updatePreview re-filters per `includeLyrics`).
- Verified-safe consumers of the raw source: **Fake Book export** uses `toPureFakeBook` (strips
  independently), **MusicXML export** re-filters (index.html:5584), `;` lines are CSMPN comments
  the parser ignores. **Copy** now filters when `includeLyrics===false` so its output stays
  chords-only (unchanged behavior). Save-to-library / draft now keep lyrics (strictly better).

Gates green: lint · format:check · build (parses the inline script) · test:all (894 npm + 486
parser = 1380, 0 failures) · verify:deploy. The stage-view + popup-print DOM glue is browser-only
— smoke-test on iOS (⎙ PDF from the stage view, Font picker, and: import a chord-over-lyrics /
ChordPro sheet then open **Lyrics** → the words now show).

## Performance Lyrics — editable Title/Artist in the setup pane (2026-08-18)

User feedback: an untitled lyric page showed "Untitled" in the stage view with no way
to name it. The setup pane displayed the *detected* title/artist as read-only text only.

`performanceLyrics.js` (browser runtime, `buildSetup`): added editable **Song title** +
**Artist** fields (`#plm-title`/`#plm-artist`) above the BPM row. They auto-fill from
detection *only when empty* (so a suggestion appears but a user edit sticks), and on
**Build** the entered values override `state.model.title/artist` → flow onto the timing
plan (the stage header) and into `buildPrintHtml` (the PDF header). Persisted in
`csmpn_perfLyrics_v1` (`title`/`artist`/`fontId`) so re-open / Edit keeps them.

Pure contract used: `buildTimingPlan` already copies `model.title/artist` onto the plan;
+1 test in `tests/performanceLyrics.test.mjs` pins that a user-set title/artist reach the
plan and the PDF header (44 → 45). Gates green: lint · format:check · test:all
(895 npm + 486 parser). Setup-pane DOM glue is browser-only — smoke-test on iOS.

## ChordPro import — dropped lyrics + iOS file-picker greyout (2026-09-16, bug fix)

Two reported defects importing a ChordPro / chords-over-lyrics file:

**1. `importChordPro` rendered ONLY section headers.** For any content line the old
code emitted output *only if it contained bracketed `[chords]`* — so a **bare chord
line** (chords-over-lyrics layout: chords on their own line above the words) and a
**plain lyric line** both fell through and were **silently dropped**. A chords-over-lyrics
sheet came out as `: Intro : Verse 1 : Pre-Chorus …` with nothing between (empty bars,
no words). Fix (`importPipeline.js`): the no-bracket branch now (a) emits bars for a bare
chord line detected by the existing `isLikelyUGChordLine`, and (b) **preserves every
other lyric line as a `; lyric` CSMPN comment** (so the words survive into the chart /
Lyrics extraction / Perform Lyrics) instead of dropping it. Also added an `inTab` guard
that skips `{sot}…{eot}` / `{start_of_tab}…{end_of_tab}` ASCII-tab blocks. New
`tests/importChordPro.test.mjs` (5) — `importChordPro` had **zero** prior coverage:
chords-over-lyrics keeps lyrics + chords, bracketed ChordPro unregressed, the
`{comment}`-lyric + `[chord]`-only "Billy Joel" structure, tab-block skip, empty input.

**2. iOS greyed out `.chordpro`/`.chopro`/`.cho`/`.pro` in the file picker.** The
format-specific `<input type=file>` elements carried `accept` lists of extensions iOS
can't map to UTIs, so iOS made the very file unselectable (only `.txt` showed). Removed
`accept` from every text/binary import input whose formats have no iOS UTI — ChordPro,
ChordMark, UG, OnSong, iReal Pro, Guitar Pro, Decode, CSML (XML-based inputs keep
`accept` — iOS maps those). Format is detected by content in the change handlers, so the
filter was unnecessary — same lesson as the audio/Guitar-Pro uploads. Full `npm test`
green (923).

## Lyrics view CONSOLIDATED into Perform Lyrics (2026-09-16)

**Why.** The standalone **Lyrics** button (`LyricsView` modal) and **🎤 Perform Lyrics**
(`PerformanceLyrics`) were two stage lyric views. The trigger was a real bug: the Lyrics
modal's **⎙ Print** was a bare `window.print()` that relied on `@media print` CSS to isolate
the modal — but that restyle **never suppressed the underlying chart preview**, so printing a
lyrics-only chart emitted the app's **fake-book grid** (each lyric word parsed as a bar token
→ `|| word ||`, capital-first words mis-read as chords `Cₐₙ'ₜ`/`Fₘ`, "Page N of 11" footer).
Rather than patch a redundant feature, we consolidated: Perform Lyrics is the single, superior
stage view (BPM/duration timing, section inference, correct popup-based PDF), so the Lyrics
modal was retired and its one salient capability — *perform the CURRENT chart's lyrics* —
folded into Perform Lyrics.

**What changed:**
- **`performanceLyrics.js`** — `openPerformanceLyrics(initialText, initialTitle, initialArtist,
  opts)` gained `opts.getChartSource`/`getChartTitle`. When present, the setup pane shows a
  **⬆ Load current chart** button that runs `window.LyricsView.extractLyrics(source)` →
  `sheetToText` → the same parse/preview pipeline a paste uses. New pure `sheetToText(sheet)`
  flattens a LyricsView sheet (`{title, sections:[{header,lines}]}`) to a plain body (headers +
  blank-line stanzas, **no title line** — the title rides in the field, exactly like the TTP
  handoff body); exported + unit-tested (round-trips through `parseLyrics`).
- **`index.html`** — removed the `btnLyrics` button + its `openLyricsView` handler; the
  `btnPerfLyrics` (and the `consumeLyricsHandoff` receiver) now pass `_perfLyricsChartOpts()`
  (the `sourceEl.value` / `parseCSMPN` title getters) so ⬆ Load current chart is available.
- **`lyricsView.js`** is now a **pure DOM-free extraction library** — the ~290-line modal
  runtime (`openLyricsView` + scroll/print/`ensureModalStyle`/`buildLyricsHtml`/`escapeHtml`)
  was deleted. It keeps ONLY the extractors (`extractLyrics` etc.), which **Setlist → Stage
  Sheets** (`stageSheets.js`) and the new Perform Lyrics load path both depend on. `api` no
  longer exports `openLyricsView`/`buildLyricsHtml`.
- **Tests:** the 3 `buildLyricsHtml` tests were replaced by a guard that the retired modal
  surface is no longer exported (extractor library stays); `+1` `sheetToText` test in
  `tests/performanceLyrics.test.mjs`. Full `npm test` green (918).

Browser-only glue (the ⬆ button, the modal) — device smoke-test: load a chart with lyrics →
🎤 Perform Lyrics → ⬆ Load current chart → the words populate; Build & Perform / PDF work.

## Performance Lyrics — Tab Translator Pro handoff RECEIVER (2026-09-16)

Tab Translator Pro's **Lyrics Import** (chords-over-lyrics / ChordPro → clean lyrics-only
sheet) now hands the extracted words straight into **Perform Lyrics** — the two apps in
tandem (strip/recognize there → perform here). Same GitHub Pages origin → shared
`localStorage`, a **new channel** alongside `csm:handoff:v1` (chart) and `ttp:decode:v1`
(reverse decode).

- **`index.html` `consumeLyricsHandoff`** (additive IIFE right after `consumeCsmHandoff`):
  inert unless opened with `?import=lyrics`; reads `csm:lyrics:v1`
  `{ v:1, source, createdAt, title, artist, lyrics }` **once**, clears it, strips the
  query param, then opens the Perform Lyrics modal pre-seeded —
  `PerformanceLyrics.openPerformanceLyrics(env.lyrics, env.title, env.artist)`. Guarded +
  short retry (performanceLyrics.js is a non-deferred `<script>` loaded above the inline
  block, so it's normally ready; the retry covers slow-parse on device). try/catch so a
  bad payload can't break boot. `csm:lyrics:v1` is transient (written→nav→consumed→cleared)
  and, like `csm:handoff:v1`, is naturally excluded from backup (BACKUP_KEYS is a whitelist).
- **`performanceLyrics.js`** — `openPerformanceLyrics(initialText, initialTitle, initialArtist)`
  gained the third arg; the setup pane's Song title / Artist fields now seed from
  `initialTitle || saved.title` / `initialArtist || saved.artist`, so a handoff's
  title/artist win over a previous session's saved values. Backward-compatible (the
  existing `btnPerfLyrics` caller passes only text). Browser-only glue — smoke-test on iOS
  (from Tab Translator: strip a chord-over-lyrics sheet → 🎤 Perform on Chord Sheet Maker
  Pro → this app opens the stage view seeded with the words + title).

## Muscriptor v0.4.0 review (2026-10-25) — what lands in the finish stage

Full review + measurements live in `Tab-Translator-Pro/docs/MUSCRIPTOR-REVIEW.md`. This repo's
part is in **`docs/MUSCRIPTOR-REVIEW.md`**. Decisions that bind here:
- Muscriptor has **no stem splitter**. Its per-instrument zip is a multi-instrument transcription
  engraved by MuseScore 4 on their server. Weights are **CC BY-NC 4.0** → never shipped in the
  family; the code (MIT) may be ported. Beat/downbeat tracking and quantisation belong in Tab
  Translator Pro, not here.
- To do here: (1) read Muscriptor's `.mid` (`midiImport.js` should already work: bars are cut in
  ticks, so a tempo map is harmless and drums are dropped; it reports only the first tempo and
  assumes 4/4 when no time signature is written; **needs a real Muscriptor `.mid` as a fixture**)
  and its `_sheets.zip` (→ `importMusicXML` / `midiImport`); (2) an optional versioned `parts[]` in
  `csm:handoff:v1` for Tab Translator's coming "All parts" export (spec change in
  `chord-sheet-maker/docs/HANDOFF-CONTRACT.md` first); (3) carry a tempo map when one arrives.

## Muscriptor zip + MIDI through the recognition engine (2026-10-25)

Built against the owner's real Muscriptor v0.4 file (`tests/fixtures/muscriptor-saddle-up_sheets.zip`:
score.mid + score.musicxml, STORED; 5 parts, no chord symbols, no meter/key metas in the MIDI).

- **Re-vendored `recognitionEngine.mjs`** from Tab-Translator-Pro `12effe4` (a month of upstream
  changes: chord vocabularies, m11, zip + MIDI import, Harmony, key spelling). All 930 + 486 existing
  tests passed unchanged on the new copy.
- **`.zip` and `.mid` go through the engine first** (`importViaRecognitionEngine`): a zip is sniffed as
  `.zip` when it holds a `.musicxml`/`.mid`/`.xml` and is neither `.gp` nor `.mxl`
  (`sniffBinaryMusicExt`); `.zip` added to the main file input's `accept`. MIDI falls back to
  `midiImport.js` if the engine can't read it.
- **Bridge Harmony** (`recognitionBridge.importBinary`): for MusicXML/MIDI with several parts the part
  list offers "Harmony (all pitched parts)" (`partIndex = engine.HARMONY_PART`, −1); a zip or MIDI lands
  on it by default (a plain MusicXML/GP keeps `pickChordPart`). Harmony is simplified, named with the
  Pro vocabulary (`respellScore(…, 'chart')`) and skips `recoverEmptyBars` (it already reads every
  part). `notationBytes` hands a zip's MusicXML to the Tab View (AlphaTab reads MusicXML, not the zip).
- **Key-aware spelling for every bridge import** (owner's decision): `engine.spellScoreForKey` +
  `scoreToCSMPN({ spellKey: true })` — Dbmaj7 and `Key: Db`-style names in flat keys. The family
  `NOTE_NAMES` default in this repo's own modules is unchanged.
- **`midiImport.js` fallback**: tracks carry names/programs (`parsed.tracks`, `note.track`); voice
  tracks are left out (`isVoiceTrack`: name or GM 52–54); with no key signature the key is inferred
  (`ChordTheory.inferKeyFromChords`) and every token spelled for it (`spellTokenForKey`).
- Result (both paths' engine route, real browser): `Key: Fm`, `Fm9 | Bbm9 | Fm7 | Bbm7 | Eb/F | Bbm7 |
  Db | Bb7/Ab | …` — identical to Tab Translator Pro's chart of the same file.
- Tests: `@xmldom/xmldom` added as a **test-only** devDependency (the engine reads MusicXML with
  `DOMParser`, which Node lacks); new bridge/midiImport/sniffer tests on the fixture.

## Tempo map + multi-part (`parts[]`) handoff (2026-10-25)

Items 2 and 3 of `docs/MUSCRIPTOR-REVIEW.md`, matching Tab Translator Pro's beat-grid / "All parts" work.

- **`Tempo Map:` header** — `Tempo Map: 1=117.6 9=119.2 17=118.4` (bar=♩, floats). `parseTempoMap` in
  `csmpnParser.js` (+ `src/parsers/csmpnParser.ts` regex) → `doc.tempoMap` `[{bar, bpm}]` sorted, last
  entry per bar wins, junk ignored; never read as a bar. `parseHybridChartFromCSMPN` returns it.
  - **Playback** (`audioPlayback.js`): `tempoAtBar` → seconds-per-quarter per bar, clamped 30–300 bpm
    as a FLOAT (the old `parseInt` clamp truncated 90.5 → 90).
  - **MusicXML** (`renderer.js`): `hrTempoAt` / `hrTempoChangeXml` write a `<sound tempo>` direction at
    each bar where the map changes, in both the slash and hybrid exporters.
  - No `Tempo Map:` line → identical output to before.
- **`parts[]` in `csm:handoff:v1`** (`handoffParts.js`, `window.HandoffParts`, pure):
  `env.parts = [{ name, role, formats: { csmpn } }]`, ≤ 16, parts without CSMPN skipped. Still `v:1`;
  `formats` stays the primary chart, so older receivers ignore `parts`. `normalizeParts(env)` →
  `[{name, role, csmpn, title}]` (title = the part's `Title:` line, else `<song> — <name>`);
  `mergePartsIntoLibrary(library, parts)` upserts by title without mutating. The receiver in
  `consumeCsmHandoff` runs it only after the primary chart loaded and appends "N parts saved to the
  library (…) — open them with Load." to the status line.
- Shipped in `sw.js` PRECACHE + CI check/copy lists. Tests: `tests/tempoMapHandoff.test.mjs` (5).
- **Not done here:** the canonical contract note in `chord-sheet-maker/docs/HANDOFF-CONTRACT.md` (third
  repo, not in this session); a part switcher UI (parts land as separate library songs).

## "Link a score to a recording → Tab Translator Pro" (2026-11-06)

New import-menu item (power-only) beside **Decode tab**: the same file input and `ttp:decode:v1`
envelope, plus `intent: "link"` (optional, additive — `chord-sheet-maker/docs/HANDOFF-CONTRACT.md`).
Tab Translator Pro opens the score, then its Audio panel with the score attached: the user adds the
recording and the chords are read from the audio WITH the score as evidence, on the score's bars and
the recording's tempo map, every disagreement listed for review (Tab-Translator-Pro
`docs/SCORE-AUDIO-LINK.md`: held-out 75.3 → 83.0 % root with an exact score; a real record vs its own
GP file 60 → 92 %). The linked chart comes back here through the normal `csm:handoff:v1` (CSMPN with
the score's sections and a `Tempo Map:` header). index.html only (`decodeIntent` flag in the
`fileInputDecode` handler).

## Real Book (iGigBook) chart style (2026-11-17)

Staff-free Real Book / iGigBook look for the fake-book renderer, plus a source
transform and one-page print fit. Reference charts: iGigBook screenshots (Cherokee,
Some Enchanted Evening, Devil May Care, The Christmas Song).

**`realBook.js`** (new root module, `window.RealBook`, pure core + browser glue):
- `REAL_BOOK_PRESET` + `applyPreset(settings)` — Δ7 · − · ° · ø, 4 bars/row, left
  align, Slash-Rhythm off, lyrics hidden, strum none, Patrick Hand SC title, **Kalam**
  chords, **chordFontPack `default`** (Pori/Norfolk REPLACE the chord font with an
  engraved serif, so they cannot be combined with a handwritten chord font), line
  spacing 12, footer hidden, `chartStyle:'realbook'`, `printFit:'onepage'`.
- `toRealBookCSMPN(text, opts)` → `{csmpn, stats}` — explicit, user-invoked (NOT an
  import step: lyric lines stay in the source for Perform Lyrics / Stage Sheets).
  Drops `;` lyric lines and `---`/`===` divider lines, hoists meta + `//` diagram
  defs, `-`/`:`/`==` markers → `= Label`, folds a section whose second half repeats
  its first into `|: … :|`, or into `|: body 1. tail1 :| 2. tail2 |` when only the
  tail differs (`foldRepeats`; similes resolved for comparison; a 2nd ending starting
  with `%` is spelled out), lays plain sections out 4 bars/line. Sections with
  repeats/endings/per-bar meters/`{tab}`/`{hybrid}`/`X`/`.` lines, or a `(…)xN`
  group that does not fold, are kept as written.
- `buildFitLevels` / `chooseFitLevel` / `printableHeightPx` / `printWithAutoFit` —
  steps (font, spacing) M12→M8→M4→S4→S2→XS2→XS0 (never above the user's setting)
  until the sheet fits one Letter page. Only CSS vars change during the print
  (`--fb-font-scale`, `--fb-font-scale-base`, `--fb-line-spacing`); restored on
  `afterprint`, never saved. Measured at print width with `body.exporting`.
  Skipped in Slash-Rhythm View and when the chart has `+` page breaks.

**Correction to the original spec:** `(A B C D)x2` is EXPANDED by
`parseBarStructures` (it prints all 8 bars); Real Book compression needs `|: :|`
barlines, which is what the transform emits. `-`/`:`/`=` section markers render
identically in the fake book; the box comes from the renderer, not the marker.
Auto-parenthesising "turnaround" bars was not implemented: the last bars of a tune
are usually played, so marking them optional would change the chart.

**`settings.js`** — `fbSettings.chartStyle` ('standard'|'realbook') +
`printFit` ('off'|'onepage'); `BODY_FONT_MAP.permanent` (Permanent Marker);
`syncSettingsUI()` (extracted; now runs on first visit too — Lyrics Lines used to
show "Include" while the setting was false); `applyRealBookPreset()`;
`applyFBSettings` toggles `.realbook` on `.sheet` and sets `--fb-font-scale-base`.

**`renderer.js`** — Real Book header (composer left · title · style/tempo right, no
key line); opening time sig in the left gutter (`.rbTimeSig`, child of
`.barsBlock`); `rehearsalLetterFromLabel` — a label that IS a letter (`= A`, `A2`,
`A'`) is the rehearsal letter (no more "A [A]" double box, both styles); Real Book
sections = boxed letter in the gutter + small name for named sections; ending
brackets stop at the last real bar of a padded row; rows with a bracket get
`.hasEnding`.

**`chordProcessing.js`** — `renderChordToken` puts the root accidental in
`<span class="chord-acc">` (text content unchanged) so Real Book can raise it.

**`index.html`** — settings panel: ★ Apply Real Book preset, → Real Book layout
(confirm() when lyric lines would be removed), Chart Style, Print Fit; body font
Permanent Marker; `printChart()` for both ⎙ buttons; `.sheet.realbook` CSS
(subscript quality, raised accidental, lowered slash bass, gutter, phone/tablet keep
4 bars/row by scaling `--fb-font-scale` from `--fb-font-scale-base`).
**Pre-existing fake-book bugs fixed:** every single barline drew a second line
(`.barline.single::after` was never hidden); 1st/2nd ending rows broke apart (the
explicitly placed bracket took grid row 1 and pushed the bars onto a new row — bars
now go on row 2 in `.hasEnding` rows); the bracket was clipped by the row's
overflow box (negative margin → 2px).

Registered in `sw.js` PRECACHE + CI `node --check` + deploy `cp`. Tests:
`tests/realBook.test.mjs` (27). Gates: lint · format · build · test:all
(968 npm + 486 parsers) · verify:deploy. Checked in Chromium (desktop + 390px phone);
**iOS Safari device check still pending** (print fit relies on `afterprint`).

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

## ▶ Play rebuilt + Play-Along resampler + {hybrid} units (2026-12-01)

**Report:** "▶ Play just gives a sort of humming and never follows a MIDI pattern." Measured before
changing anything (offline render of the real `createPlayer` in Chromium; analysis = spectrum, onset
rise, and a phone-speaker model = 4th-order high-pass at 400 Hz). Old synth on a 4/4 chart: **RMS
−35 dBFS, peak −17 dBFS, 92 % of the energy below 300 Hz** (triangle waves, comp C3–B3, bass C2–B2) →
≈ −51 dBFS through the phone model: a faint hum. Separately, every voice was created up front against
a clock read before the loop: 7,680 nodes for a 120-bar chart, 0.55–0.84 s at 4–6× CPU throttle, so the
first strikes were scheduled in the past.

**`audioPlayback.js` now:**
- `voiceChord(token)` (pure) → `{ comp, bass, fifth }`: comp root in F3..E4 (≤ 4 notes; a 5+-tone chord
  drops the root, then a perfect 5th — rootless), bass E2..Eb3. `chordToMidi` is unchanged (theory view,
  its tests pin it).
- `buildSchedule` adds `bass` (root on 1, the chord's own fifth on 3 when a chord lasts ≥ 4 pulses; root
  at each chord change; hybrid bars: first hit + each change; an N.C./rest bar ends the bass at its bar
  line) and `hats` (every pulse + off-beat, swung like the comp). Strike `midi` is the comp voicing; an
  unnamed hybrid hit keeps the chord a hit named since the bar's chord last changed (it used to fall back
  to the bar's first chord). Hybrid `x` → `muted` strike.
- Runtime: band-limited sawtooth → low-pass closing after the attack (pluck), filtered-saw bass, noise
  hi-hat, per-part buses → DynamicsCompressor (peak catcher) → master; **lookahead scheduler** (1 s ahead,
  200 ms tick, a note reached > 50 ms late is dropped); `navigator.audioSession.type = 'playback'` while
  playing (Safari's default `ambient` is muted by the silent switch), restored on stop.
  `createPlayer({ lookahead: Infinity })` schedules everything (offline render); `liveCount()` for tests.
- **Measured after:** 4/4 RMS −19.2 dBFS, peak −2.8 dBFS, energy > 300 Hz 8 → 43 %, phone-model level
  +25 dB vs before, onset rise 8.5 dB (12.3 through the phone model); 12/8 and hybrid charts −20/−21 dBFS.
  First pump 4.2 ms (135 ms before) and 31.5 ms at 6× throttle (840 ms); ≤ 24 sources alive.
- Device check remaining: iPhone speaker + silent switch; the levels are a model, not a phone.

**Play-Along (`audioCapture.js`):** `resample` was plain decimation at 48→16 kHz (a 15 kHz tone came out
at 0 dB, folded to 1 kHz into the chroma band). Now an 8th-order Butterworth anti-alias low-pass (4 fused
biquads at 0.45 × target rate) runs first: 12 kHz −46 dB, 15 kHz −60 dB, 6 kHz −0.2 dB; 4-min stereo in
0.83 s (Node). `decodeToPcm` filters L and R once and averages them for mono (linear). `alignReference`
now asks the engine for HPSS chroma by default (`hpss: false` opts out). Synthetic A/B (chords + loud
hi-hat): match confidence 86.3 → 95.2 % from the filter, 87.9 → 94.9 % from HPSS on a drum-heavy 4-min
take (+0.17 s); timing unchanged (50 ms median, bounded by the 0.25 s hop).

**`{hybrid}` position units:** the spec says positions are "meter-dependent up to numerator" (eighths in
12/8, halves in 2/2) and the parser/renderer/scaffolder/audio read them that way, but CSMP's Guitar Pro
importer and TTP's exporter wrote QUARTER positions: 6/8 · 12/8 rhythm squeezed into the first half of
each bar, 2/2 positions 3–4 rejected. Fixed at both writers (`_cumQToHybridPos(cumQ, den)`), and the
parser's overlap check + the P.M. line now convert `beats` (quarters) to position units (2/2 used to drop
a quarter on "1&"; 12/8 let overlapping quarters through). Spec line added to
`docs/hybrid-rhythm-v1-spec.md`. Existing 12/8 charts imported from GP before this fix keep their
squeezed positions until re-imported.

Tests: `tests/audioPlayback.test.mjs` (+15: register, bass line, meters, N.C., hybrid carry, 2/2 + 12/8
units, lookahead window, late drop, audio session, offline), `tests/audioCapture.test.mjs` (+4: alias
suppression, flat passband, HPSS default; the old test that pinned exact decimation values was the bug),
`tests/gpCsmpnConverter.test.mjs` (+2). Mutation-tested.

## Audio render & measure skill (2026-12-01)

`.claude/skills/audio-render-measure/` — the measurement harness behind the ▶ Play rebuild, committed so it
survives container resets. **Run it before and after any change to `audioPlayback.js`, `audioCapture.js`,
mix gains, the compressor, voicing, scheduler constants or audio-session handling** (and TTP's
`playScore` / `synthVoice` / `synthBus`):
`scripts/run.sh <scratch dir> --ttp <Tab-Translator-Pro root>` (~70 s, exit 1 = a gate failed). SKILL.md has
the workflow, the sidecar/result formats and the gates; `references/baselines.json` is the source of truth.
- Renders go through Chromium's real Web Audio (`OfflineAudioContext`, the player with `lookahead: Infinity`),
  analysed in Python/NumPy; a live-AudioContext probe at 1×/4×/6× CDP throttle (median of 5 cold tabs);
  the Play-Along checks run the app's scripts in Node `vm` with seeded takes (exact repeats).
- **Negative control:** the same run on the pre-#395 code fails 22 gates (−33.7 to −35.1 dBFS, 7.5–25 % above
  300 Hz, 894 ms first pass at 6×, resampler 0 dB stopband, Play-Along 86.7 / 87.9 %); current code passes all 42.
- Findings worth keeping: onset rise is **relative** (the near-silent old player scored 43 dB), so audibility is
  gated on `onsetPeakPhoneMedianDbfs` (≥ −30; new −16.9…−21.2, old −39…−44); Chromium's DynamicsCompressor
  delays output ~6 ms, so t0 is read from the player / the first scheduled source, never from the first audible
  sample; a 4-min resample took 830–1,084 ms for the same code, so runtimes are reported, not gated.
- Baselines are golden: propose changes with `report.py --write-candidate` and update only with the owner's OK.
- Proxy caveat (Chromium, a 400 Hz high-pass for the phone speaker; not Safari, a real speaker or the silent
  switch) goes in every report.

## Contract + iOS device-check skills (2026-12-01)

- **`.claude/skills/ttp-csmp-contract/`** — `node scripts/contract.mjs --ttp <TTP root> [--corpus]`: TTP's real
  `parseMusicXML` → `scoreToCSMPN` into CSMP's real `parseCSMPN` / `parseHybridChartFromCSMPN` / `buildSchedule` /
  `voiceChord`, across 4/4, 3/4, 6/8, 12/8, 2/2, a meter change and sections (timing within 1 ms). **Run it before
  finishing any change on either side of the CSMPN hand-off.** Known gaps (registered, still to fix):
  ~~**A**~~ fixed 2026-12-01 (TTP #181: one `{hybrid}` block per section; section warnings 82 → 0 of 217 corpus parts); **B** meter changes lost (one `Time:` per chart; CSMP bars and
  scheduler use one meter); ~~**C**~~ fixed 2026-12-01 (TTP #182: one event per ½-unit slot). ~~**B**~~ fixed 2026-12-01: TTP writes `3:4` before the bar where the meter changes; CSMP keeps it sticky from there in
  `buildDocSectionMap` (`bar.timeSig`, `meterChange`), and `buildSchedule`, both MusicXML exporters (`<time>`) and the slash-rhythm
  SVG (`.hrMeter` mark) follow it. Contract corpus: **0 of 217 parts fail**; no known gaps left. Negative control: TTP
  before the 2026-12-01 meter fix fails 20 checks.
- **`.claude/skills/ios-audio-device-check/`** — the real-iPhone checklist to put at the end of every audio PR.
  Tab-Translator-Pro did not set `navigator.audioSession` (silent with the switch on); fixed in TTP #181 — every TTP
  output player now claims "playback". TTP's own side is gated by its `ttp-export-and-session-guard` skill.
- `audio-render-measure/report.py`: missing gated metrics under wildcard gates now fail; `--write-candidate` keeps
  baselines a partial run didn't measure (Codex review of #396).

## Chord Sheet Maker becomes the family's writer (2026-12-02)

The lab (`chord-sheet-maker`) is now the family's **score & tab editor** ("Write" place; `docs/FAMILY-DESIGN.md` §1, §5 rows W1–W3).
`icons.js` gained `write` (CORE) plus `pause`, `zoomIn`, `zoomOut`, `expand` (extras); the lab's `src/shell/icons.ts`
is a verbatim copy of `PATHS` — change both together. No behaviour change in this app.

## Write place icons (2026-12-02)

Chord Sheet Maker's Write place (Phase W2a) added `undo`, `redo`, `left`, `right` to `icons.js` extras (copied verbatim to
the lab's `src/shell/icons.ts`). `docs/FAMILY-DESIGN.md` §5 now has W2a ✅ and W2b rows. No behaviour change here.

## One chord-name grammar for the family (2026-12-02)

**Read `docs/CHORD-GRAMMAR.md` (the same file in all three repos: TTP, CSMP, chord-sheet-maker) before touching how a chord NAME is read or written.**
Before this, the apps read names differently: a probe of 142 spellings found 53 disagreements (CSMP played `CM13` as a
minor 9th and `C7#5` / `C7(b9)` / `Cadd11` as plain 7ths and 9ths; TTP rejected `C^`, `Cm6/9`, `C7alt` in its prose
detector; MusicXML export wrote `CM7` as minor-seventh).

- **One block of code**, byte-identical: between `/* >>> CHORD-NAME GRAMMAR v1 >>>` and `/* <<< CHORD-NAME GRAMMAR v1 <<< */`
  in TTP `engine.tsx` (exported) and in CSMP `chordGrammar.js` (generated by `scripts/sync-chord-grammar.mjs --ttp <TTP>`,
  `window.ChordGrammar` / `globalThis.ChordGrammar`, loaded before `chordTheory.js`). SHA-256 of the block and of
  `chord-grammar-cases.json` (167 hand-written cases, also identical in both repos) are pinned in the doc.
- API: `parseChordName` (root, written, canonical `suffix`, bass, `formula {tones, required, requireAny, core4}`,
  `intervals`, `pcs`), `splitChordName`, `chordSuffixFormula`, `canonicalChordSuffix`, `isChordName`
  (`{strict:true}` for prose: A–G roots, no whitespace, no bare `o`), `formatChordName` (`{unicode}`), `sameChordName`.
- **Readers routed through it.** TTP: `parseChordSymbolForVoicings` (= `parseChordName`), `voicingFormula`,
  `CHORD_SUFFIX_ALIASES`, `isChordToken` (strict), `_parseSym` (key analysis), chord diagrams. CSMP:
  `chordTheory.splitChordToken` / `intervalsForSuffix` / new `soundingIntervalsForSuffix` (a 6+ tone chord sounds its
  required tones: 13 = R 3 b7 13), ▶ Play, ABC voicings, `mxHarmony` / `mxChordKind` (kind from the TONES:
  `mxKindFromIntervals`), `parseChordToken`, `transposeChordSimple`, `isChordLikeToken`, lyric-page detectors (strict).
- **Writers use the family spelling**: CSMP's recognisers now write `m(maj7)`, `6/9`, `7#5` (were `mM7`, `6add9`,
  `aug7`), as TTP does. Fixed on the way: iReal `^` imported as a triad (is maj7); MusicXML `<degree>` dropped on import;
  OCR read `C6-9` as `C6b9`; `13b9` / `13#11` kept the natural 9 / 11 (23 entries of `data/chords.json` regenerated).
- Decisions (table in the doc): `C2` = Cadd9, `C4` = Csus4, `C6-9` = C6/9, `Cmajadd9` = Cadd9, capital M = major,
  `^`/`Δ` = maj7, lowercase root = minor (chordsheet.com rule; strict mode rejects it).
- **Guards:** TTP `tests/chord-grammar.mjs` (pins, cases, every reader, 576 engine-written names round-trip, transpose,
  OCR; checks the sibling checkout when present) · CSMP `tests/chordGrammar.test.mjs` (pins, wrapper, cases, every
  reader on the real page script order, every recogniser name) · the ttp-csmp-contract skill (block / cases / doc
  identity across checkouts, 864 TTP-written names through CSMP's detect / play / MusicXML). Mutation-tested.
- **Third copy — chord-sheet-maker (2026-12-02):** `src/chordGrammar/chordGrammar.js` (ES-module wrapper, types in
  `chordGrammar.d.ts`) generated by its own `scripts/sync-chord-grammar.mjs --ttp <TTP>`; guard
  `src/chordGrammar/__tests__/chordGrammar.test.ts` (pins, wrapper, cases). No reader is routed through it yet; the
  first is Write's chord-symbol editor (W2b). Each repo's grammar test also checks sibling checkouts of the other two
  when present; the contract skill takes `--csm <chord-sheet-maker root>`.
- **Change it** in TTP first, then sync CSMP and chord-sheet-maker, re-pin the doc, copy the doc + cases to both,
  run all three suites and the contract skill with `--csm`.
- Not routed: CSMP's TypeScript React track (`src/`: `chordNormalizer.ts`, `musicXmlExporter.ts`) — test-only/secondary;
  `recognitionEngine.mjs` (vendored older engine) until the next re-vendor; prose detectors keep their own line-level rules.

## Print size — stage-readable printing (2026-12-09)

Report (iPhone, a Tab Translator Pro handoff of *Lido Shuffle*): printed type too small, a row cut at the bottom of page 1,
and Fit on one page only makes it smaller. Reference: a chordsheet.com A4 chart (big chords, several pages).
- `fbSettings.printSize` 'normal' | 'large' | 'stage' → `--fb-print-scale` 1 / 1.3 / 1.6 (`PRINT_SCALE_MAP`, settings.js).
  Paper only: `@media print` sets `.sheet{ --fb-font-scale: base × print-scale }`; the screen is unchanged.
  Pickers: Chart settings "Print Size" and the Share sheet (kept in step). Not applied while Fit on one page runs
  (`body.printFitting`, removed on `afterprint`).
- Rows split across pages: WebKit ignores `break-inside:avoid` on a grid box, so in print `.barlineRow` is
  `display:inline-grid; width:100%` (a line box is never split). Section labels also avoid breaking.
- Checked in Chromium print-to-PDF (Letter): 24 rows, normal 2 pages, stage 3 pages, no split rows.
  Guard: `tests/printSize.test.mjs`. **Device check remaining:** iOS Safari print / save as PDF.

## "Edit a tab or score in Chord Sheet Maker ↗" — `csm:edit:v1` sender (2026-12-12, family W3 part 3)

Contract: `chord-sheet-maker/docs/HANDOFF-CONTRACT.md` → "Edit in Chord Sheet Maker". Import menu `#btnEditInLab` and a
Tools row (Arrange & convert, after Link a recording) open the **same** `fileInputDecode` picker as *Decode tab* with
`decodeIntent = 'edit'`; the change handler then writes `csm:edit:v1` `{v:1, source:'chord-sheet-maker-pro', createdAt,
title, filename, b64, open:'write'}` (same chunked base64 and ~3 MB guard) and navigates to
`/chord-sheet-maker/?import=edit` — returning before the `ttp:decode:v1` write. Messages name the right app (`appName`).
Pro's own charts have no strings to edit, so Pro sends a picked file, not its chart. Guard: `tests/editHandoff.test.mjs`;
`tests/uiShell.test.mjs` lists the new Tools row. Gates: 1091 + 486.


## FAMILY-DESIGN: W4 Library row (2026-12-12)

Chord Sheet Maker shipped its **Library** place (W4: every piece of Write work is a song that saves itself, setlists
with Play set, Back up / Restore; opened files don't join). `docs/FAMILY-DESIGN.md` §5 gained the W4 row and §1's
Library line now says Chord Sheet Maker has Backup too — the same file in all three repos. No behaviour change here.

## UI redesign Phase 7 — the chord sheet (2026-12-13)

Plan + status: `docs/UI-REDESIGN-HANDOFF.md` (top). `recognitionEngine.mjs` re-vendored from Tab-Translator-Pro main
(for `readChord`). Tap a chord on the fake-book chart → `#chordSheet`: notes + intervals, bass, Hear it, diagram,
Could also be (engine, exact fits only), Change chord — this one (`ChordSheet.isAligned` must hold) or every copy;
the chart text changes + Undo toast. Pure core `chordSheet.js` (`window.ChordSheet`); chords carry `data-chord`.
Tests `tests/chordSheet.test.mjs` + `tests/uiShell.test.mjs` Phase 7 block. Gates: 1105 + 486.
**Follow-up (2026-12-13):** Slash-Rhythm (SVG) chords open the sheet too — `hrChordText` tags `data-chord` with
`ChordSheet.chordCore(token)` on the text + a transparent `.hrChordHit` rect (clipped before the next chord);
`{hybrid}` event chords stay untagged (the sheet doesn't edit `{hybrid}` blocks yet). The Slash-Rhythm page card fits
the screen under 900 px (screen only); `.chordSheet [hidden]` (an empty "Could also be" showed); a vertical touch
area on fake-book chords. Gates: 1114 + 486. Not yet: event chords, device check.

## FAMILY-DESIGN: row K — one Key control (2026-12-18)

Tab Translator Pro fused its key controls after an owner report ("why would you change the key but not transpose the
chords"): choosing a key in the chart toolbar TRANSPOSES; renaming the written key is a separate, labelled correction; an
edited chord is marked ✎, never "*". `docs/FAMILY-DESIGN.md` §5 gained row **K** (byte-identical in all three repos again —
this copy also gained the W5 / W6 rows it was missing). Pro's side: next section.

## One Key control — the Key chip moves the chart (2026-12-18, row K done here)

The Key chip renamed the `Key:` header while ▲▼ transposed, so a chart in A♭ set to "G" kept A♭ chords under a G header.
- **Key chip** = a native `<select>` laid over the chip (`.songChipSelect`, opacity 0, 16 px: a tap opens the iPhone
  wheel). Options: the written key and its neighbours with the step ("G (−1)", "A♭ · as written", "A (+1)" … −5…+6,
  plus the current shift if further) — choosing one **moves the chart** (`moveChartKey`, toast with Undo). Last option
  "Rename the key only (chords stay)…" opens **Chart settings → Written in**. The chip shows "Key G −1" (accent border
  when moved); with no `Key:` line it shows the key read from the chords ("Key G detected",
  `ChordTheory.inferKeyFromChords`) and moves from that — no Key line is invented.
- **Written in** (Chart settings, `#setWrittenIn`): renames the `Key:` line only (`SongDetails.setSongDetail`), says so
  under the field and in its toast (Undo). 24 keys in the family spelling + the chart's own value if unlisted.
- **− / +, ↺, Ctrl/⌘ ↑↓** all go through `moveChartKey`. ↺ = back to the key the chart is written in (disabled when
  there); the old ↺ only zeroed a counter and left the chords. `currentTranspose` is gone.
- **Pure core `keyControl.js`** (`window.KeyControl`, `tests/keyControl.test.mjs`): `keyState` (current / written /
  shift / options) and `moveTo`. Pro transposes the chart TEXT, so the written key is an **anchor**
  `{ original, writtenKey, shift, text }` that holds only while the chart text is exactly the moved text — any other
  change (typing, a load, a rename) makes the current key the written key **for good** (`chartKeyState` drops the anchor
  with `keepAnchor` on every redraw, so a moved chart saved and reopened later doesn't wake the old one; an edit's Undo
  puts `keyAnchor` back itself — a new Undo that restores chart text must do the same). Step 0 restores `original` exactly (a chart
  written with D♭ gets D♭ back, not the family C♯ a round trip spells). Every later move starts from `original` too, so a diagram one key had
  no room for comes back in a key that has it (Codex on #413); an empty `Key:` line is no key, not the row under it. Every option's name = the `Key:` line the
  chart gets there (tested for all 11 steps).
- **The transpose moved the whole chart wrongly** (`transposeWholeText`, chordProcessing.js — ▲▼ had these bugs too):
  `Capo: 2` → `Bapo: 2`, `Tuning: Drop D` → `C#rop C#` (every header line but Title/Composer/Style/Tempo/Time was read
  as chords); `{hybrid}` `bar1:` → `bbar1:` (rhythm charts broken) and its event chords never moved; `{tab}` voicings
  renamed with the old frets; indentation lost; `C G :|` was safe only by luck. Now: only `Key:` moves among header
  lines (label words must not be chords, colon followed by a space — so `C G :|` is a bar line); `{hybrid}` chords in
  `(…)` move, labels / cues / flags stay; `{tab}`, `tabN:` and `// Name x32010` frets shift with the chord (the other
  octave when the shift leaves the neck, an open G down a semitone → 14,11,11,11,13,14; dropped when neither fits, never
  left wrong; a fingering kept only when no open string becomes fretted); indentation kept; `{vt}` untouched.
  Header fields count as headers with no space after the colon too (`Key:C`, `Capo:2`: `_TR_FIELD` = the parser's
  `metaRE` list; keep the two in step), and `;`-separated voicings on one `{tab}` line each move
  (`_transposeTabEntries`) — both were Codex findings on #413.
- `_keyDetect` and `keyAnchor` are declared above the song-detail chips script (it renders on load: a later `const` is
  a TDZ crash). The Key chip helpers sit at the END of the chips IIFE so the Phase 6 position guards still find the
  chip-edit code.
- Checked in Chromium at 390 / 820 / 1366 (choose G → chords, Key line, `{hybrid}` move, Capo kept; Undo exact; + + →
  B♭ +2, ↺ back to A♭ exactly and disabled; Rename opens Written in, renames only; no Key line → "detected"; no
  overflow, no console errors). Tests: `keyControl.test.mjs` (12), `chordProcessingUtils.test.mjs` (+13 transpose),
  `uiShell.test.mjs` (+5 guards). **Device check pending:** the native picker on iPhone/iPad Safari.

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

## Audio import uses the engine's current chord decoder (2026-12-28)

- `pcmToChart` (audioCapture.js) calls `analyzeAudioChords` in the family's **chart vocabulary** (`simple: true` = `basic`); it used the
  engine's old sliding-window decoder. TTP's held-out songs (14, one rendered instrument, truth in chart names), old → new: root 54.9 → **73.0**,
  major/minor 51.3 → **74.7**, sevenths 47.5 → **68.2**, bass 46.5 → **71.6** (with drums and bass bleeding in: major/minor 51.2 → 73.2).
- **Tempo comes from the recording** (`Tempo:` + `Tempo Map:`, bar 1 = the bar the first chord sounds in); `opts.bpm` still wins when a caller
  has the player's own. The import screen no longer passes 120. The tracker reads about half of the bench songs at half or double speed.
- Chords and `Key:` are spelled for the key, as every other import is.
- It runs on the page's thread like before: ~0.7 s per minute of audio on a desktop, about 5× the old decoder (45 s clip at 4× CPU slowdown:
  4.3 → 6.7 s in all).
- Tests: `tests/audioCapture.test.mjs` (the real engine on strummed chords).

## Four old pages retired, one list of what ships, lint over the shipped code (2026-12-28)

Owner's decision. Nothing linked to `app.html`, the UG Pro PDF importer, the UG text importer or the sheet OCR page.
- **Gone:** those pages, all TypeScript in `src/` (~16,000 lines), `sheetOcr.js`, `ug_ascii_parser.js`, the OEMER helper, Vite, React and `tsc`, and
  the tests that covered only them: `*.test.ts` (11 files, 486 tests), `sheetOcr`, `ugAsciiParser`, `validate.html/.js`. Git history has everything.
  PDF charts are read by `importUGProPDF`, UG text by `importUGText`, photos and scans by Tab Translator Pro's Scan.
- **The 16 PDF charts stay** (in `tests/fixtures/ug-pdfs/` since 2027-01-02; they were in `src/`): they are the owner's files and the material the PDF importer was checked on.
- **One list:** `PRECACHE` in `sw.js` says what ships. `npm run build` = `scripts/assemble.mjs`: copies those files (plus the worker and the Android icon),
  `node --check`s each script, runs `verify-deploy-assets`. There were three hand-kept lists; `tests/pwa.test.mjs` fails on a root script missing here.
- **ESLint now covers the code that runs** (it only covered `src/`): every shipped script and `index.html`'s own `<script>`s. `no-undef` knows the names the
  scripts share, so a renamed or removed function is an error at its caller. A name a script publishes some other way than `function` / `var` / `window.X =` /
  `root.X =` at the top level has to be added in `eslint.config.js`.
- **CI** runs once per pull request (it ran twice), in one job; main runs it again and deploys the site that job built.
- Dead functions removed: `expandCSMPNRepeats`, `countBarsInDocBlock`, `_hybridBarsInLine`, `_ptbMidiToTexNote`, `hrChordKind`, and unused variables.
- Gates: `npm run lint` · `npm run format:check` · `npm run build` · `npm test`.

## Save to Band Maverick Pro, and the PDF export (2026-12-28)

- **Share → Save to Band Maverick Pro** sends the chart text (`.csmpn`, opens here again) and its PDF (what Band Maverick Pro's Stage Mode shows) to the
  family's shared inbox; Band Maverick Pro asks which song it belongs to. If one of its tabs is open the work appears there, otherwise this tab goes there.
- **`vendor/family-contract.js` and `vendor/family-inbox.js`** are generated in chord-sheet-maker (`node scripts/build-family-contract.mjs`) and copied
  byte for byte. Never edit them here. Every hand-off in and out goes through them now (readers, builders, app names, addresses).
- **`hubSong.js`: which song the open chart belongs to.** The reference is tied to the chart's **title** (`hubTie`, `csmpn_hubSong_v1`; saved
  songs carry `hub`), because about 25 places load a chart and none of them knows about it: another title means another chart. Typing a new
  title keeps it, pasting a whole chart doesn't. Don't add "clear the song" calls to importers; the title check covers them.
  A chart that arrives (`csm:handoff:v1`) or is opened from the library goes through `HubSong.arrived`: the same title without a reference is
  another chart. A nameless chart never holds a song (every other one would match), so an arriving text without a title takes the sender's.
  `window.onChartDrawn` (end of `updatePreview`) is how it learns the title of a chart loaded by code.
- **`chartPdf.js`** builds the PDF for both Share rows. Pages end between rows, and never right under a section name (they used to end wherever the
  paper did, through a row). Drawn about 1600 px wide even on a phone, within iOS's canvas limit; JPEG, because jsPDF stores PNG uncompressed
  (the same two-page chart on a phone: 26 MB in 3.2 s before, 0.3 MB in 1.4 s now).
- Charts from Band Maverick Pro are credited to Band Maverick Pro (it said Chord Sheet Maker).
- Tests: `hubSong`, `chartPdf`, `familyContract`, and `editHandoff` now runs the sender instead of matching its source text. Real round trip:
  Band Maverick Pro's `tools/ui-audit/hub-e2e.js`.

## Two addresses: bandmaverickpro.com and GitHub's own (2026-12-29)

The family gets its own site from the `bandmaverickpro.com` repo (a home page + `/app/` Band Maverick Pro, `/tabs/` Tab Translator Pro,
`/write/` Chord Sheet Maker, `/charts/` Chord Sheet Maker Pro). The github.io addresses keep working. One build runs at both: contract 1.2.0
`FamilyContract.channelUrl(channel, location.origin)` picks the path from the host. **Never write another app's path by hand**, and never
give an app's repo its own domain or `CNAME`. Browser storage is separate per address.

## Suite look (2026-12-29)

From the owner's design fix list (checklist: `bandmaverickpro.com/docs/DESIGN-FIX-LIST-2026-12-29.md`; rules: `docs/FAMILY-DESIGN.md` §2, §4, row S).
- **`family-brand.css`**: the same bytes in all three chart apps, SHA-256 pinned in FAMILY-DESIGN.md (`tests/uiShell.test.mjs` checks it). Holds the orange, the
  app name + PRO pill and how the bar looks (`.bmp-nav`; `ui.css` only positions it). `<html class="bmp-paper">` = the light surface.
- **Two orange tokens:** `--accent` = orange text, icons and rings (`#ad4000` on Desk, `#ff6f1a` on Stage); `--fill` = main buttons (`#ff6f1a`), always with
  `--on-accent` (near-black) text. Never white on orange.
- **Chart settings** has six headings: Key and look · Layout · Print · Typography · Chord names · Rhythm. A new field goes under one; keep option names short
  enough for half a phone's width.
- **Tools** has a group *In the other apps* for rows that leave the app. Play-Along and Brass Section also sit on Perform (`data-tool-shortcut` clicks the Tools row).
- **Tab View ink (2026-12-30):** AlphaTab has fixed colours, so on Stage the tab was black on near-black, and its string lines were too pale on Desk. `tabInk(theme)`
  in importGuitarPro.js sets them; the view draws again on `csmp-theme`; **printing always passes the Desk ink** (`printCurrent`), because
  AlphaTab's own print copies the colours on screen. A new AlphaTab view needs the same.
- **Song chips** centre their text (`align-items: center`); on baseline it sat 7 px high in a 44 px chip.
- **About** lists the suite (names and paths from the family contract). `icons.js` is the family's full icon table (TTP's extras added).

## Ultimate Guitar and other score PDFs: read by the engine (2026-12-31)

`importUGProPDF` guessed at chords from loose words: titles like "X X 7 7", tuning letters as chords, 54 sections that weren't there.
- **Order now:** chordsheet.com → **`RecognitionBridge.importScorePdf`** (staves, bar lines and printed chords, the engine's `pdfChordPages`) →
  tab fret numbers (`importTabPdf`) → the old text reader. Each answers null or throws for what isn't its kind, so the next one runs.
- Chords stay as printed. A chord-like word it can't read is named in Import Details; so is the number of bars with no chord over them
  (shown `%`). Tempo = the first mark; `Tuning:` only when the page prints one.
- Against the Guitar Pro files: Revelation 56/56, Pretzel Logic 79/79, Ain't Got Nothin' 165/167 chords. All 15: the test pins how many chords each prints.
- **`tests/scorePdf.test.mjs`** imports the 15 real PDFs in `tests/fixtures/ug-pdfs/` with pdf.js 2.16.105, the version the app loads (`pdfjs-dist` is pinned to it;
  change it with `cdnLibs.js`). A new PDF there must be listed there.
- A wrong reading is fixed in Tab-Translator-Pro's `engine.tsx`, then re-vendored; never in `recognitionEngine.mjs`.
- Busy rows used to be cut off on a phone; next section.

## Dense rows break 2 + 2 instead of running off the page (2026-12-31)

On a 390 px phone 83 rows of the test charts ran past the right edge ("Room 335": 33 of 46). Fitting them by shrinking would have taken type up to 45 % smaller.
- **`.barlineRow` is a wrapping flex line of `.barGroup`s** (`groupRowBars`, renderer.js: two bars each; a bar with 5+ chords stands alone and its chords may
  wrap). CSS decides the break, so phone, tablet, print and PDF each break only what doesn't fit; no script measures anything.
- **Flex, not grid:** a grid with `fr` tracks reports a wider min-content than its bars need. Side room in `.measure` is `::before` / `::after`, not padding, for the
  same reason (padding counts towards the flex basis). Rows that fitted keep their places to 1–3 px, except where a dense bar takes more than its share.
- Each group opens with a barline laid 14 px left, over the last one; after any barline that isn't single it is hidden. All-padding groups take no room.
- Ending brackets are drawn bar by bar (`renderBarEnding`), so they carry over a break.
- From 980 px the row stays on one line and a dense chart widens its own column, as before. In print such charts used to run past the paper; they break now.
- Open: a section name can still be stranded at the bottom of a PDF page ("Ain't Got Nothin'", Solo chorus 2; older than this change, see `blockStarts` in chartPdf.js).
- Checked in Chromium at 320 (two rows miss by 1 %, they still scroll) to 1366 px, print and the PDF layout, and in Safari on a simulated iPhone (iOS 26.2).

## Road Map: the song's form, versions for a gig, recordings by section (2026-12-31)

**Read `docs/ROAD-MAP.md` first** (data flow, rules, edge cases, limits, what differs from the owner's brief). Perform → **Road Map**.
- **The chart text stays the one source.** `RoadMap.read` makes the song object, `RoadMap.write` a chart again; reading back must change nothing (tested).
- **A version is an RFC 6902 patch over the master** plus a full copy for when the master changes under it. Kept in `csmp_roadmaps_v1` (in the backup);
  recordings in IndexedDB `csmp-media` (**not** in the backup, not in the link).
- **Every change is one function in `Arrangement.ops`**: buttons, typed sentences and Claude all go through it. Claude (key and model shared with Chord Sheet
  Maker's Ask, `csm:ai:v1`) returns commands, never a chart, and is only asked on a tap. No lyrics are sent.
- **Section times belong to the master**; a version's come from each section's `origin`. Don't store times on a version.
- Videos are frames driven by `postMessage`. Never load YouTube's or Vimeo's script.
- **Fixed on the way:** MusicXML import kept no sections, repeats or endings (everything became "Main"); a `"note"` on a bar was drawn inside the chord name
  in Slash-Rhythm View, and a `%` with a note played silence; `§C` / `oC` didn't move when transposing; `createFilePlayer` gained `seek`, `setLoop` and
  the iOS "playback" session (Play-Along uses it too, so it no longer depends on the silent switch).
- Checked in Chromium at 390 / 820 / 1366 px: commands, badges, a synthetic take whose sections were found within 0.6 s, jump, loop, undo, link, print, MIDI
  mute / solo / loop. **Not checked:** a real iPhone / iPad, a video actually playing, Ask Claude against the real service.
- Tests: `roadMap`, `arrangement`, `arrangeCommands`, `mediaSync`, `roadMapStore`, plus guards in `uiShell` and `audioCapture`. Gate: `npm test` (1,278).

## Road Map ⇄ Band Maverick Pro's arrangement notes (2026-12-31, contract 1.3.0)

Read `docs/ROAD-MAP.md` → "With Band Maverick Pro's arrangement notes" and chord-sheet-maker `docs/HANDOFF-CONTRACT.md` → "Live stores".
- **One writer per store, read live.** Band Maverick Pro writes the notes, this app writes the form (`csmp_forms_v1`, `RoadMapStore.publish` on every
  save). Never copy notes into a record and never write a hub store. A new place that saves or deletes a Road Map must publish / unpublish.
- `vendor/band-notes.js` is the third generated file, after the contract and the inbox. Fix a wrong reading in chord-sheet-maker, regenerate, copy to every app.
- A chart envelope with `view: 'roadmap'` opens Road Map instead of the chart (`RoadMapView.openSong`).
- Tests: `tests/roadMapNotes.test.mjs`. Gate: `npm test` (1,286).

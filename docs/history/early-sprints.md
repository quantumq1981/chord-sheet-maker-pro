# The first sprints, the old file table and what was retired

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

# SESSION START — PRIORITY REFERENCE
> Read this section first every session. Full roadmap: `docs/archive/OPP_ROADMAP.md`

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

## SPRINT 4 PROGRESS NOTES

**2026-04-10 (CI stabilization update):**
- Resolved 4 failing CI checks reported on PR #120 (`Lint & Format` + `Type-check & Build` on both push and pull_request).
- Fixed `react-hooks/exhaustive-deps` warnings in `src/App.tsx`.
- Verified locally: `npm run lint`, `npm run format:check`, `npm run build`, and `npm run test:all` all pass.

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

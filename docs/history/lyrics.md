# Perform Lyrics

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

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

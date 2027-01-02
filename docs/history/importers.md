# Importers

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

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

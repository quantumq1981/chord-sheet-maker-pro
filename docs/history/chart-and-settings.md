# The chart: syntax, look, Key control, chord sheet, print size

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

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

# ChordSlashML and ABC notation

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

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

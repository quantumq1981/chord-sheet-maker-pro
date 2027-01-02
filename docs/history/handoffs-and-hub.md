# Hand-offs and Save to Band Maverick Pro

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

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

## Chord Sheet Maker becomes the family's writer (2026-12-02)

The lab (`chord-sheet-maker`) is now the family's **score & tab editor** ("Write" place; `docs/FAMILY-DESIGN.md` §1, §5 rows W1–W3).
`icons.js` gained `write` (CORE) plus `pause`, `zoomIn`, `zoomOut`, `expand` (extras); the lab's `src/shell/icons.ts`
is a verbatim copy of `PATHS` — change both together. No behaviour change in this app.

## "Edit a tab or score in Chord Sheet Maker ↗" — `csm:edit:v1` sender (2026-12-12, family W3 part 3)

Contract: `chord-sheet-maker/docs/HANDOFF-CONTRACT.md` → "Edit in Chord Sheet Maker". Import menu `#btnEditInLab` and a
Tools row (Arrange & convert, after Link a recording) open the **same** `fileInputDecode` picker as *Decode tab* with
`decodeIntent = 'edit'`; the change handler then writes `csm:edit:v1` `{v:1, source:'chord-sheet-maker-pro', createdAt,
title, filename, b64, open:'write'}` (same chunked base64 and ~3 MB guard) and navigates to
`/chord-sheet-maker/?import=edit` — returning before the `ttp:decode:v1` write. Messages name the right app (`appName`).
Pro's own charts have no strings to edit, so Pro sends a picked file, not its chart. Guard: `tests/editHandoff.test.mjs`;
`tests/uiShell.test.mjs` lists the new Tools row. Gates: 1091 + 486.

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

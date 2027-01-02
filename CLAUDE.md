# CLAUDE.md: chord-sheet-maker-pro

Last updated: 2027-01-02 (split: what you need every session is here, the detail is in [`docs/history/`](docs/history/README.md)).

The family's finishing app: fake-book charts, Slash-Rhythm View, playback, print and PDF, setlists, Road Map. A static web app: no server, no framework,
iPhone and iPad Safari first. Live at `https://bandmaverickpro.com/charts/` and `https://quantumq1981.github.io/chord-sheet-maker-pro/`.

## Commands

```bash
npm ci
npm test               # Node's own test runner, every tests/*.test.mjs
npm run lint           # ESLint over every script that ships and index.html's own
npm run format:check   # Prettier, tests only (npm run format fixes)
npm run build          # copies the files sw.js lists into dist/, checks that each script parses
node scripts/sync-chord-grammar.mjs --ttp <path>   # copy the chord grammar from Tab-Translator-Pro
node scripts/check-cdn-hashes.mjs                  # after changing a library version (needs a network)
node .claude/skills/ttp-csmp-contract/scripts/contract.mjs --ttp <path> --csm <path>   # before finishing a change to CSMPN or chord names
```

Run the first four checks before every commit. Pull requests run them (`ci.yml`); a merge to `main` runs them again and publishes.

## The parts

| Where | What |
|---|---|
| `index.html` | The page: markup, styles, event wiring. Feature code belongs in the scripts |
| `sw.js` | `PRECACHE` is the **one list of what ships**. A new script goes there and into `index.html`; tests fail if one is missing |
| `importPipeline.js`, `import*.js`, `midiImport.js`, `chordsheetPdf.js`, `recognitionBridge.js` | Every way in |
| `csmpnParser.js`, `chordProcessing.js`, `chordTheory.js`, `chordGrammar.js` | Chart text, bars, chords, transpose, chord names |
| `renderer.js`, `realBook.js`, `settings.js` | The fake-book chart and Slash-Rhythm View |
| `musicXmlCore.js`, `chordSlashMLRenderer.js`, `abcSuite.js`, `chartPdf.js` | MusicXML, ChordSlashML, ABC, PDF |
| `audioPlayback.js`, `audioCapture.js` | Play and Play-Along |
| `recognitionEngine.mjs` | Tab Translator Pro's engine, a fixed copy (`recognitionEngine.provenance.json`). Never edit it here |
| `vendor/` | Generated in chord-sheet-maker. Never edit it here |
| `tests/fixtures/` | Real songs and PDFs the tests read (`gp/`, `ug-pdfs/`) |
| `docs/archive/` | Old reports and plans, for the record only |

## Where the detail is

Code comments and docs name sections of this file ("UI redesign Phase 5", "Sprint 16"). Those not below are in `docs/history/` under the same headings;
[its index](docs/history/README.md) lists them all. **Read the file for an area before you change it:** they hold what was measured and what was tried and dropped.

| File | Read it before changing |
|---|---|
| [`chart-and-settings.md`](docs/history/chart-and-settings.md) | `chordProcessing.js`, `csmpnParser.js`, `renderer.js`'s fake-book chart, `realBook.js`, `keyControl.js`, `chordSheet.js`, `chordTheory.js`, `settings.js` |
| [`slash-rhythm-and-musicxml.md`](docs/history/slash-rhythm-and-musicxml.md) | `renderer.js`'s `hr*` functions, `{hybrid}` and `{tab}` blocks, `musicXmlCore.js`, `musicFont.js`, the font packs |
| [`importers.md`](docs/history/importers.md) | `importPipeline.js`, `importGuitarPro.js`, `midiImport.js`, `chordsheetPdf.js`, `recognitionBridge.js`, `audioCapture.js`'s chart import |
| [`chordslashml-and-abc.md`](docs/history/chordslashml-and-abc.md) | `chordSlashMLRenderer.js`, `abcSuite.js` and their panels |
| [`playback-and-audio.md`](docs/history/playback-and-audio.md) | `audioPlayback.js`, `audioCapture.js`, the audio and contract skills |
| [`lyrics.md`](docs/history/lyrics.md) | `performanceLyrics.js`, `lyricsView.js`, `stageSheets.js`, anything with `;` lyric lines |
| [`screens-and-backup.md`](docs/history/screens-and-backup.md) | `index.html`'s screens, `ui.css`, `theme.js`, `toast.js`, `icons.js`, `libraryList.js`, `songDetails.js`, `backupRestore.js`, `cdnLibs.js`, `sw.js` |
| [`handoffs-and-hub.md`](docs/history/handoffs-and-hub.md) | Anything sent to or received from the other apps, `handoffParts.js`, `hubSong.js`, `chartPdf.js` |
| [`road-map.md`](docs/history/road-map.md) | `roadMap*.js`, `arrangement.js`, `arrangeCommands.js`, `mediaSync.js`, `musicXmlForm.js` (read `docs/ROAD-MAP.md` first) |
| [`early-sprints.md`](docs/history/early-sprints.md) | You meet a name that is no longer in the code (the React track, `app.html`, the slash-notation panel, the importer pages) |

**When you finish something:** put the dated note in the matching `docs/history/` file (and its heading in the index). Add to this file only a command, a rule or an open item.

Also: `docs/FAMILY-DESIGN.md` before any UI work, `docs/ROAD-MAP.md` before Road Map, `docs/UI-REDESIGN-HANDOFF.md` for how the screens got their shape,
`docs/hybrid-rhythm-v1-spec.md` for `{hybrid}`. Before changing sound, run the `audio-render-measure` skill; put the `ios-audio-device-check` list at the end of an audio pull request.

## Rules

**Chart text**
- The chart text is the only copy of the song. Read its details with `songDetails()`, never from a form field. Changing the key moves the chart; renaming it is a separate, labelled action.
- Lyrics stay in the source as `;` lines and are only hidden when the chart is drawn. Never strip them on import.
- Chord names are read and written by the shared grammar only. It changes in Tab Translator Pro first.

**Page and libraries**
- No inline feature code in `index.html`; all dynamic HTML goes through `escapeHtml()`.
- Outside libraries load on first use through `cdnLibs.js`, as exact versions with a hash. An import never waits for an optional one.
- Every `getDocument` call keeps `isEvalSupported: false`: code hidden in a PDF would reach all the apps' data.
- No script path from the domain root (`/src/…`): the app lives in a folder.

**Screens**
- No `alert`, `confirm` or `prompt`: toasts with Undo. Use the colour tokens, never colour literals. No "advanced" mode: a tool out of the way goes into Tools.
- Never rename the stage ids `capture`, `prepare`, `perform`, `library`: saved state uses them.
- A new export = a hidden button with its handler + one `data-share` row. A new tool = a hidden button + one `data-tool` row.
- A busy row breaks two bars and two bars. Keep `.barlineRow` a wrapping flex line, not a grid.

**iPhone and iPad**
- File inputs for music files have **no** `accept`: iOS greys out types it doesn't know. MusicXML downloads as `.xml` with `text/xml`.
- Share fetches its libraries when it opens, so a file still saves on its own tap. Start sound and open windows inside the tap.

**Family**
- Every hand-off goes through `vendor/family-contract.js`. Never write another app's path by hand.
- This app writes Road Map's form and never the arrangement notes. A place that saves or deletes a Road Map must publish or unpublish it.
- A PDF or tab that is read wrongly is fixed in Tab Translator Pro's `engine.tsx`, then copied here.
- The Claude key (`csm:ai:v1`) never enters a backup or a link. No lyrics are sent to it.

## Still open

- **Real iPhone and iPad:** print and save as PDF from Share, the Tuner and Play-Along from a Tools row, the Key wheel, Play with the silent switch on, Road Map, a video in Road Map.
- Road Map's Ask Claude against the real service.
- A section name can be left alone at the bottom of a PDF page (`blockStarts` in `chartPdf.js`).
- `midiImport.js` still has its own chord recogniser.
- Recordings in Road Map are in neither the backup nor the link.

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

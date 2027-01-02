# History: how each part was built, measured and decided

These files hold the detail that used to sit in `CLAUDE.md`. Read the one for the area you are about to change.

## [The chart: syntax, look, Key control, chord sheet, print size](chart-and-settings.md)

`chordProcessing.js`, `csmpnParser.js`, `renderer.js`'s fake-book chart, `realBook.js`, `keyControl.js`, `chordSheet.js`, `chordTheory.js`, `settings.js`

- Post-Sprint 17 — chordTheory.js: single source for chord-recognition data
- Sprint 18 — chordsheet.com native-syntax parity (2026-06-23)
- Gaps closed
- `chordProcessing.js`
- `csmpnParser.js`
- `renderer.js`
- `index.html`
- Validation — real "Sin City Blues" chordsheet.com source
- Tests
- Real Book (iGigBook) chart style (2026-11-17)
- Print size — stage-readable printing (2026-12-09)
- UI redesign Phase 7 — the chord sheet (2026-12-13)
- One Key control — the Key chip moves the chart (2026-12-18, row K done here)
- Dense rows break 2 + 2 instead of running off the page (2026-12-31)

## [Slash-Rhythm View, {hybrid}, {tab}, fonts and MusicXML export](slash-rhythm-and-musicxml.md)

`renderer.js`'s `hr*` functions, `{hybrid}` and `{tab}` blocks, `musicXmlCore.js`, `musicFont.js`, the font packs

- Sprint 8 — Guitar TAB Staff ✅ COMPLETE (tasks 8.1–8.5)
- Sprint 8 TAB Syntax
- CSMPN Builder — Slash Notation Feature Guide
- Activation
- How It Works
- Panel Controls
- Feature Reference
- Fake Book Style Sync
- Compound Meter (12/8, 9/8, 6/8)
- Bar / Simile Repeat (`%`)
- Strum Direction Arrows
- Angled Slash Chords (ASC/ASL Support)
- Rhythmic Stems
- Palm Muting (P.M.)
- Key Signature
- Accent Marks
- Navigation Markers (D.C., D.S., Fine, Coda)
- 1st / 2nd Ending Brackets
- Per-Section Measures Per Row
- Export
- MusicXML Export Detail (`buildMusicXml()`)
- Layout Constants (IIFE top — update here when changing geometry)
- Architecture Notes
- What Remains (Planned Features)
- SLASH NOTATION RECENT CHANGES (2026-04-16 to 2026-04-19)
- SPRINT 8 CHANGES (2026-04-21)
- Sprint 9 — Hybrid Rhythm Guitar Chart v1 ✅ COMPLETE (2026-04-24, PR #154)
- SPRINT 9 CHANGES (2026-04-24)
- `importPipeline.js` additions
- `renderer.js` additions
- `settings.js` additions
- `index.html` additions
- v1 Known Limitations (deferred to future sprints)
- Sprint 9 Refinement — SVG Renderer Rework (2026-04-24)
- Sprint 9 Phase 3 — Parser Hardening (2026-04-25)
- Sprint 9 Phase 4 — Renderer Hardening (2026-04-25)
- Sprint 9 Phase 6 — Print & iOS Safari Hardening + UX Integration (2026-04-25, PR #159)
- Sprint 9 Phase 7 — Muted Noteheads + Chord Diagram Grids (2026-04-25, PR #160)
- Sprint 16 — Slash / Hybrid Engine Unification (In Progress)
- Hybrid Scaffolder (previously undocumented — added ~PR #215)
- SPRINT 16 CHANGES — Phase 1 (Unified render routing)
- SPRINT 16 CHANGES — Phase 2a (Compound-meter slash count)
- SPRINT 16 CHANGES — Phase 2b (Treble clef + key signature)
- SPRINT 16 CHANGES — Phase 2c (Nav markers + capo)
- SPRINT 16 CHANGES — Phase 2c-2 (Ending brackets + bar-model refactor)
- SPRINT 16 CHANGES — Phase 2c-3 (Strum arrows via Fake Book Settings)
- SPRINT 16 CHANGES — Phase 2d (MusicXML export from the unified model)
- SPRINT 16 CHANGES — Phase 2d-2 (Hybrid rhythm durations in MusicXML)
- SPRINT 16 CHANGES — Phase 3a (SVG download parity)
- SPRINT 16 CHANGES — Phase 3b (Retire the slash-notation panel) ✅ SPRINT 16 COMPLETE
- SPRINT 16 — Post-unification polish (Slash-Rhythm View)
- SPRINT 16 — #3: Tuplets in MusicXML export (time-modification)
- SPRINT 16 — #4 (step 1): shared MusicXML core + renderer.js migration
- SPRINT 16 — #4 (step 2): migrate chordSlashMLRenderer.js to the shared core ✅ #4 COMPLETE
- Post-Sprint 16 — ChordSlashML 12/8 compound-meter augmentation dots
- Post-Sprint 16 — Embedded music-glyph font (notation renders on iOS)
- Post-Sprint 16 — Font packs made reliable + honest (finishing the font work)
- Post-Sprint 16 — Remove the dead `__SLASH_FONT_FAMILY` global
- Post-Sprint 16 — Remove the dead `__SLASH_FONT_PACK_ID` global
- Post-Sprint 16 — Fix Slash-Rhythm scaffold for compound meters (12/8 etc.)

## [Importers](importers.md)

`importPipeline.js`, `importGuitarPro.js`, `midiImport.js`, `chordsheetPdf.js`, `recognitionBridge.js`, `audioCapture.js`'s chart import

- ugProPdfImporter.ts v1.3 Changes (2026-04-20, PR #145)
- Sprint 10 — PDF Importer Hardening ✅ COMPLETE (2026-04-29, PRs #180, #182, #183)
- SPRINT 10 CHANGES (2026-04-29)
- Sprint 11 — Parser Quality Hardening ✅ COMPLETE (2026-05-04)
- SPRINT 11 CHANGES (2026-05-04)
- Sprint 12 — Guitar Pro Format Support ✅ COMPLETE (2026-05-06, PR #204)
- SPRINT 12 CHANGES (2026-05-06)
- Sprint 13 — GP Format Optimization (In Progress)
- SPRINT 13 CHANGES (2026-05-06, PR #211)
- SPRINT 13 CHANGES — Phase 2 (2026-05-06, PR #213)
- SPRINT 13 CHANGES — Phase 3 (2026-05-08, PR #215)
- SPRINT 13 CHANGES — Phase 4 (2026-05-08, PR #216)
- SPRINT 13 CHANGES — Phase 5 (2026-05-08, PR #219)
- Post-Sprint 17 — MIDI import (.mid/.midi → CSMPN)
- Post-Sprint 17 — chordsheet.com fakebook PDF import
- Sprint 19 — Import Quality Arc: PDF recovery, N.C. elimination, harmonic analysis ✅ COMPLETE (2026-07-15, PRs #339/#340/#341)
- PR #339 — UG Pro PDF structure/metadata recovery + GP polish
- PR #340 — Cross-track harmony recovery (the "N.C. problem")
- PR #341 — Bass-priority chord analysis + key-aware enharmonic spelling
- Testing & verification pattern used (repeat this)
- Known follow-ups (not yet done)
- ChordPro import — dropped lyrics + iOS file-picker greyout (2026-09-16, bug fix)
- Muscriptor zip + MIDI through the recognition engine (2026-10-25)
- Audio import uses the engine's current chord decoder (2026-12-28)
- Ultimate Guitar and other score PDFs: read by the engine (2026-12-31)

## [ChordSlashML and ABC notation](chordslashml-and-abc.md)

`chordSlashMLRenderer.js`, `abcSuite.js` and their panels

- Sprint 14 — ChordSlashML Authoring Suite ✅ COMPLETE (2026-05-11)
- SPRINT 14 CHANGES (2026-05-11)
- Sprint 14.0 — ChordSlashML Syntax Help Panel (PR #227)
- Sprint 14.UI — Toolbar Redesign (PR #229)
- Sprint 14.A — ChordSlashML Live Editor (PR #231)
- Sprint 14.B — MusicXML Export from Live Editor (PR #232)
- Sprint 14.C — `.csml` File Import & Save (PR #234)
- Sprint 14.D — ChordSlashML → CSMPN Transpiler (PR #235)
- `window.csml` API Summary (after Sprint 15)
- Sprint 15 — CSML Authoring Completion ✅ COMPLETE (2026-05-17)
- Post-Sprint 15 Bug Fixes (2026-05-17, PR #247 + PR #250)
- SPRINT 15 CHANGES (2026-05-17)
- PR #241 — CSMPN→ChordSlashML reverse transpiler + Quick Start guide
- PR #243 — Print button for CSML editor
- PR #245 — CSML → Hybrid direct-render
- Sprint 17 — ABC Notation Suite (2026-06-14)
- Post-Sprint 17 — own ABC transport (drop SynthController) + family enharmonic default
- Post-Sprint 17 — ABC Tune Trainer (slow→fast practice loop)
- Post-Sprint 17 — ABC soundfont selection
- Post-Sprint 17 — abcjs-API verification pass + instrument-picker fix
- Post-Sprint 17 — ABC voiced chords (real staff notation + guitar tab)

## [Play, Play-Along and measuring sound](playback-and-audio.md)

`audioPlayback.js`, `audioCapture.js`, the audio and contract skills

- Enhancement — Audio playback ("hear your chart")
- Enhancement — Audio playback default groove (rhythm flow)
- ▶ Play rebuilt + Play-Along resampler + {hybrid} units (2026-12-01)
- Audio render & measure skill (2026-12-01)
- Contract + iOS device-check skills (2026-12-01)

## [Perform Lyrics](lyrics.md)

`performanceLyrics.js`, `lyricsView.js`, `stageSheets.js`, anything with `;` lyric lines

- Feature — Performance Lyrics Mode (auto-scrolling stage lyric sheets, 2026-08-18)
- Performance Lyrics follow-up — Print/PDF, font options, + import-lyrics fix (2026-08-18)
- Performance Lyrics — editable Title/Artist in the setup pane (2026-08-18)
- Lyrics view CONSOLIDATED into Perform Lyrics (2026-09-16)
- Performance Lyrics — Tab Translator Pro handoff RECEIVER (2026-09-16)

## [Places, Share, Tools, toasts, themes, backup, libraries on first use](screens-and-backup.md)

`index.html`'s screens, `ui.css`, `theme.js`, `toast.js`, `icons.js`, `libraryList.js`, `songDetails.js`, `backupRestore.js`, `cdnLibs.js`, `sw.js`

- ▶ UI redesign — where it stands (read first if you're doing UI work)
- Enhancement — Whole-library Backup & Restore (data safety)
- UI cleanup — quick fixes from the design review (2026-11-29)
- UI redesign Phase 2 — chart first + the family's four places (2026-11-29, PR #388)
- UI redesign Phase 4 — one Share sheet (2026-11-29)
- UI redesign Phase 3 — song details as chips (2026-11-29)
- UI redesign Phase 5 — Tools sheet; Advanced and the PIN retired (2026-11-29)
- UI redesign Phase 6 — polish (2026-11-30)
- Write place icons (2026-12-02)
- FAMILY-DESIGN: W4 Library row (2026-12-12)
- FAMILY-DESIGN: row K — one Key control (2026-12-18)
- Third-party libraries on first use, PDF safety, `{vt}` notation (2026-12-28)

## [Hand-offs and Save to Band Maverick Pro](handoffs-and-hub.md)

Anything sent to or received from the other apps, `handoffParts.js`, `hubSong.js`, `chartPdf.js`

- Integration — Tab Translator Pro is now a handoff sender (2026-06-11)
- Integration — "Decode tab → Tab Translator Pro" reverse handoff (2026-06-11)
- Muscriptor v0.4.0 review (2026-10-25) — what lands in the finish stage
- Tempo map + multi-part (`parts[]`) handoff (2026-10-25)
- "Link a score to a recording → Tab Translator Pro" (2026-11-06)
- Chord Sheet Maker becomes the family's writer (2026-12-02)
- "Edit a tab or score in Chord Sheet Maker ↗" — `csm:edit:v1` sender (2026-12-12, family W3 part 3)
- Save to Band Maverick Pro, and the PDF export (2026-12-28)

## [Road Map](road-map.md)

`roadMap*.js`, `arrangement.js`, `arrangeCommands.js`, `mediaSync.js`, `musicXmlForm.js` (read `docs/ROAD-MAP.md` first)

- Road Map: the song's form, versions for a gig, recordings by section (2026-12-31)
- Road Map ⇄ Band Maverick Pro's arrangement notes (2026-12-31, contract 1.3.0)

## [The first sprints, the old file table and what was retired](early-sprints.md)

You meet a name that is no longer in the code (the React track, `app.html`, the slash-notation panel, the importer pages)

- SESSION START — PRIORITY REFERENCE
- Project Identity
- Sprint 1 — Foundation Hardening ✅ COMPLETE
- Sprint 2 — Mobile & Performance ✅ COMPLETE
- Current State (2026-07-15)
- Architectural Principles (enforce on every change)
- Quick Reference: Key Files
- Sprint 3 — index.html Decomposition (Part 1) ✅ COMPLETE
- Sprint 4 — React App Optimization ✅ COMPLETE
- Sprint 6 — Standalone Pages, Repeat Expansion & Security ✅ COMPLETE
- Sprint 5 — Converter Decomposition & Unification (In Progress)
- SPRINT 4 PROGRESS NOTES
- SPRINT 6 CHANGES (2026-04-21)
- Four old pages retired, one list of what ships, lint over the shipped code (2026-12-28)

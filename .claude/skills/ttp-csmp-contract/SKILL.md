---
name: ttp-csmp-contract
description: Cross-repo contract test between Tab-Translator-Pro's chart export (scoreToCSMPN) and Chord Sheet Maker Pro's parser and player — real producer code into real consumer code, across 4/4, 3/4, 6/8, 12/8 and 2/2 plus meter changes and sections, with an optional sweep over TTP's whole score corpus. Use before finishing any change to TTP's CSMPN/{hybrid} export, tempo/meter/key/tuning/capo headers, chord-symbol spelling or the chord-name grammar block, or to CSMP's chordGrammar.js, parseCSMPN, parseBarStructures, parseHybridChartFromCSMPN, AudioPlayback.buildSchedule or voiceChord.
---

# TTP → CSMP contract test

Each repo's unit tests can pass while the hand-off between them is broken: last night's `{hybrid}`
meter-unit bug (TTP wrote quarter positions, CSMP read eighths in 12/8) passed both suites. This skill
pipes **TTP's real export into CSMP's real parser and scheduler** and compares what was sent with what
was read, bar by bar.

## Run

```bash
node .claude/skills/ttp-csmp-contract/scripts/contract.mjs --ttp /home/user/Tab-Translator-Pro            # ~1 s
node .claude/skills/ttp-csmp-contract/scripts/contract.mjs --ttp /home/user/Tab-Translator-Pro --corpus   # ~30 s
```

Options: `--csmp <root>` (default: this checkout), `--csm <chord-sheet-maker root>` (adds the third grammar copy to check 7), `--json <file>` (full results incl. each CSMPN text).
Exit code 1 if a canonical chart fails a check that is not a registered known gap. Both checkouts must
exist — it stops rather than fall back to cached data. `@xmldom/xmldom` (a test-only dependency) is
taken from `Tab-Translator-Pro/tests` or the CSMP root.

## What the contract actually is (check the code before adding a field)

TTP hands CSMP **CSMPN text** (`scoreToCSMPN` → `formats.csmpn` in the `csm:handoff:v1` envelope):

| Part | Written by TTP | Read by CSMP |
|---|---|---|
| Headers | `Title`, `Composer`, `Key`, `Time` (one per chart), `Tempo` (♩ per minute), `Tempo Map` (bar=♩, audio charts), `Tuning`, `Capo` | `parseCSMPN` → `doc.title/key/time/tempo/tempoMap/tuning/capo` |
| Bars | `\|`-delimited cells; several chords in a bar joined by `_`; `%` = previous bar; `N.C.` = no chord; `\|:` `:\|` `1.` `2.`; `- Section` lines | `parseBarStructures` (inside `parseHybridChartFromCSMPN` sections) |
| Rhythm | one `{hybrid}` block: `barN: pos:dur(chord)tN` — **position in the meter's unit** (eighths in 6/8 and 12/8, halves in 2/2), on a ½-unit grid; durations `w h q e s` in quarters; `r` = rest | `parseHybridChartFromCSMPN` → events `{beat, duration, chord, tuplet}` |
| Fingering | one `{tab}` block | the slash-notation TAB staff (not checked here) |

The envelope fields (`v: 1`, `source`, `title`, `transposeSemitones`, `enharmonic`, `formats`, `parts[]`)
are browser-only (localStorage + navigation); Tab-Translator-Pro's `tests/bench/parts-e2e.mjs` drives
both apps on one origin for that layer. There is **no** `meter.numerator`, `barStarts`, `pickupBeats`,
`style`/`feel` or schema-`version` field in the hand-off — don't assert fields the code doesn't have;
if one is added, add its check here in the same change. Neither format models a pickup bar (anacrusis):
a short first bar becomes a full one on both sides.

## Checks (per chart)

1. **Headers** — Time, Tempo, Key (spelled as TTP names it), Capo, Tuning read back as written.
2. **No CSMP warnings** — grouped by type: rhythm for a bar outside its section, overlapping rhythm
   events dropped, other.
3. **Bars and chords** — same bar count; each bar's chords equal TTP's symbols (`%` resolved, empty = `N.C.`).
4. **Rhythm** — same number of `{hybrid}` events per bar, each at the position TTP intended; `tN` tuplet
   flags read back.
5. **Timing** — every bar starts where TTP's clock says (per-bar meter × ♩) within **1 ms**, the chart
   length matches, and every TTP onset has a CSMP strike within 1 ms. Off-grid onsets (triplets) may move
   up to 0.4 of the meter's unit on the ½-unit grid: reported as **info**, not failure.
6. **Voicing downstream** — `voiceChord` gives every chord a comp in MIDI 53–80 (≤ 4 notes) and a bass in 40–51.

Canonical charts are written as MusicXML and parsed by **TTP's own `parseMusicXML`** (so the score is
what TTP's parser makes, not a hand-built object): `meter-4-4` (syncopation, split bar, a quarter-note
triplet, an N.C. bar), `meter-3-4`, `meter-6-8`, `meter-12-8`, `meter-2-2`, `meter-change`, `sections`.
`--corpus` runs every score file in the TTP root (first 4 pitched parts each; a melodic part is
simplified to one chord per bar first, as the app does) and summarises failures by check — report-only.

7. **Chord-name grammar** (docs/CHORD-GRAMMAR.md, once per run) — the grammar block in TTP's
   `engine.tsx` and CSMP's `chordGrammar.js` are the same bytes, and `chord-grammar-cases.json` and
   `docs/CHORD-GRAMMAR.md` are identical in both checkouts (with `--csm`, chord-sheet-maker's
   `src/chordGrammar/chordGrammar.js`, cases and doc too); both sides read every conformance case
   to the same result; every name TTP's engine writes (QUALITIES × 12 roots, plain and over two
   basses — 864 names) is detected by `isChordLikeToken`, played by `chordToMidi` (root, bass, only
   chord tones, every required tone) and exported by `mxHarmony` (root, bass) as the same chord.
   Negative control: TTP from before the grammar (`git archive 5f7e623`) fails 4 identity checks.

## Known gaps (registered in `contract.mjs`, each with the checks it may fail)

No known gaps remain (2026-12-01): the canonical charts pass with no `knownGap` entries and the corpus run has 0 of 217 parts failing.

**B (fixed 2026-12-01, TTP + CSMP):** TTP wrote one `Time:` per chart and CSMP's bars and player used one meter, so a mid-song change drifted every later bar (Blue Sky +5.2 s). TTP now writes `3:4` before the bar; CSMP keeps the meter sticky from there (bar model, player, `{hybrid}` positions, MusicXML `<time>`, slash-rhythm view). Corpus: 52 failing parts → 0. Each side alone still fails the `meter-change` chart (3 checks).

**C (fixed 2026-12-01, TTP #183):** two onsets rounded to the same ½-unit slot were both written and CSMP dropped the later one (29 corpus parts). TTP now writes one event per slot (the chord sounding longest, durations capped at the next slot; a tuplet run keeps its shared slots); the contract's expected rhythm follows the same rule. Overlap drops 29 parts → 1 (Schism, a meter-change part).

**A (fixed 2026-12-01, TTP #181):** TTP wrote one `{hybrid}` block numbered over the whole song while CSMP maps block *k* to section *k* — rhythm was lost after the first section (82 of 217 corpus parts). The `sections` chart now passes with no known gap; corpus parts failing any check 129 → 73 (more parts show C, because later sections' rhythm is now parsed).

A failure in a known-gap chart outside its listed checks still fails the run. When a gap is fixed the
report says the chart now passes: remove its `knownGap` entry in the same change.

**Negative control:** run against Tab-Translator-Pro from before the 2026-12-01 meter fix (`git archive
d978f17`), the 6/8, 12/8 and 2/2 charts fail with 20 failures — the bug both repos' suites missed.

## Reporting

Give the summary table, then for each failure: **TTP sent** vs **CSMP read**, the bar, and the **owner**
(TTP export, CSMP parser/player, or both). Name the known gaps that fired and the corpus numbers if
`--corpus` ran. Don't call a change done while it adds a failure beyond the known gaps.

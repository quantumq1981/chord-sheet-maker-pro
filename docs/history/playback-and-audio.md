# Play, Play-Along and measuring sound

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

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

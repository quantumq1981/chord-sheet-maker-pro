---
name: audio-render-measure
description: Render, measure and gate the apps' audio with numbers instead of listening — Chord Sheet Maker Pro's ▶ Play synth and scheduler, Tab-Translator-Pro's ▶ Play / 🎧 Check by ear voice, and the Play-Along resampler, HPSS and aligner. Use before and after changing audioPlayback.js, audioCapture.js, TTP's playScore / synthVoice / synthBus, mix gains, the compressor, voicing, scheduler constants or audio-session handling, and whenever someone asks whether playback is loud, clear or on time.
---

# Audio render & measure

Offline renders through Chromium's real Web Audio, an analyzer, a real-time scheduling probe and the
Play-Along checks, all gated against `references/baselines.json`. One command runs everything and
prints a pass/fail table. Built from the measurements behind PR #395 (CSMP ▶ Play rebuild) and
Tab-Translator-Pro #179 (synth voice).

## Quick start

```bash
OUT=<your scratchpad>/arm        # renders are 10–15 MB each: never inside the repo
.claude/skills/audio-render-measure/scripts/run.sh "$OUT" --ttp /home/user/Tab-Translator-Pro
```

About 70 s. Exit code 1 means a gate failed. `--only render|probe|playalong` runs one group,
`--quick` uses 1 probe repeat instead of 5 and skips the 4× probe. Without `--ttp` the
Tab-Translator-Pro render is skipped (listed as "Not run", not a failure).

Needs Node 22, the pre-installed Playwright + Chromium (don't install another), Python 3 + NumPy
(no SciPy needed).

## Workflow

1. **Unit tests first** (seconds): `node --test tests/audioPlayback.test.mjs tests/audioCapture.test.mjs`.
   They hold the hard invariants: voicing ranges, the scheduler window, the 50 ms late-note drop, the
   iOS audio session, the resampler's stopband and passband. Before any commit the repo rule still
   applies: `npm run lint && npm run format:check && npm run build && npm run test:all`.
2. **Run the skill** on the change (`run.sh`).
3. **Read the report.** Every gated row must pass. Look at the Δ on the `info` rows too: a large shift
   on an ungated metric needs an explanation.
4. **A/B against the base** when the change is meant to alter the sound:
   ```bash
   git archive origin/main | tar -x -C <scratch>/base        # untouched copy of the base
   scripts/run.sh <scratch>/out-base --csmp <scratch>/base --ttp <TTP root>
   scripts/run.sh <scratch>/out-change --ttp <TTP root>
   ```
   Then compare the two reports. `align.mjs --old <base>/audioCapture.js` runs both resamplers on
   the same takes in one go.
5. **Baselines are golden — never overwrite them on your own.** After an intentional change, write a
   candidate (`python3 scripts/report.py "$OUT" --write-candidate <scratch>/candidate.json`), show the
   user the differences, and replace `references/baselines.json` only once they agree. Commit it with
   the change that caused it.
6. **Report to the user**: the table (or its failing and notable rows) and the proxy caveat below,
   word for word or close to it. It is mandatory.

## Proxy caveat (include in every report)

> These numbers come from headless Chromium's Web Audio (`OfflineAudioContext` for renders, a live
> `AudioContext` with CDP main-thread throttling for timing) and a 400 Hz 4th-order Butterworth
> high-pass standing in for a phone speaker. They do not capture Safari/iOS `DynamicsCompressor` and
> oscillator behaviour, real iPhone speaker acoustics, or the physical silent switch:
> `navigator.audioSession.type = "playback"` still needs a check on a real iPhone/iPad.

## Scripts (`scripts/`)

| Script | Measures | Writes |
|---|---|---|
| `render.mjs --chart <f> --out <f.f32> [--id] [--repo] [--sr]` | CSMP ▶ Play rendered offline (`lookahead: Infinity`, so the player schedules the whole song) | raw float32 mono `.f32` + `.f32.json` sidecar |
| `ttp-render.mjs --ttp <root> --file <score> --part <n> --out <f.f32> [--bars 16]` | TTP `playScore` rendered offline | same |
| `analyze.py <f.f32>… [--json] [--write]` | level, band balance, phone model, onsets | `--write` → `<f>.result.json` |
| `lag.mjs --chart <f> --cpu 1\|4\|6 [--repeat 5] [--out]` | first scheduling pass, live sources, leftovers after stop, on a live AudioContext | result JSON |
| `alias.mjs [--capture <file>] [--out]` | resampler stopband (12/15 kHz), passband, 4-min stereo speed | result JSON |
| `align.mjs [--old <file>] [--out]` | Play-Along confidence and chord-start error, hi-hat −60/0/+6 dB | result JSON |
| `hpss.mjs [--out]` | 4-min drum-heavy take, HPSS off vs on | result JSON |
| `report.py <dir> [--json] [--write-candidate <f>]` | applies the gates, prints Metric · Baseline · Current · Δ · Gate · Status | exit 1 on a failed or missing gated metric |
| `run.sh <out> [--ttp] [--csmp] [--only] [--quick]` | all of the above with the fixtures below | |

All browser scripts serve the checkout on 127.0.0.1 and refuse every other request (`blockedRequests`
counts them; 8 for CSMP is normal — fonts and CDNs the page asks for). The Play-Along scripts run the
app's scripts in a Node `vm` (no browser) and use seeded noise, so their numbers are exact repeats.

**Fixtures** (`fixtures/`): `chart-4-4` (C Am F G ×2, 100 bpm), `chart-12-8-blues` (slow blues, 72),
`chart-rhythm-block` (a `{hybrid}` bar set incl. muted hits and accents, 110), `chart-120-bars`
(the probe's long chart). The TTP render uses `Blue Sky ver.02.gp`, part 1, first 16 bars.

## Sidecar (`<render>.f32.json`) and result files

Sidecar: `id, kind, sampleRate, channels, t0, t0Source, firstSoundSec, outputDelayMs, tempo, duration,
scheduleMs, strikes, strikeT[], bassNotes, hats, barStarts, chart|score, repo {root, commit},
chromium, machine, blockedRequests, pageErrors`. `analyze.py` refuses a sidecar without `sampleRate`,
`t0` or `strikeT` — nothing is guessed.

Result file (`*.result.json`, what `report.py` reads): `{ id, kind, metrics: {…}, context: {…}, warnings: [] }`.
Ids: `csmp:<chart>`, `ttp:<name>`, `probe:<chart>@<n>x`, `playalong:resampler|align|hpss`.

## Metrics and gates

`references/baselines.json` is the source of truth (gates with a reason each, baselines, the design
constants, and `history` = the same skill run on the pre-rebuild code). At the time of writing:

| Area | Gated metric | Gate | Baseline (new) | Pre-rebuild |
|---|---|---|---|---|
| CSMP + TTP renders | `rmsDbfs` | ≥ −24 | −17.8 … −21.0 | −25.0 … −35.1 |
| | `samplePeakDbfs` / `clippedSamples` | ≤ −1.0 / 0 | −1.8 … −3.0 / 0 | |
| | `energyAbove300Pct` | ≥ 35 | 43 … 55 | 7.5 … 30 |
| | `onsetPeakPhoneMedianDbfs` (is each strike audible) | ≥ −30 | −16.9 … −21.2 | −39 … −44 |
| | `onsetRisePhoneMedianDb` (does each strike have an attack) | ≥ 8 | 11.3 … 20.0 | 14.7 … 43.9 |
| Probe, 120 bars | `firstPassMs` at 6× (median of 5 cold tabs) | ≤ 50 | 30 | 894 |
| | `maxLiveSources` / `liveAfterStop` | ≤ 48 / 0 | 24 / 0 | not exposed |
| Play-Along | `stopband12kDb` / `stopband15kDb` / `passbandMaxDevDb` | ≤ −40 / ≤ −50 / ≤ 0.5 | −46.9 / −74.9 / 0.16 | 0 / 0 |
| | align `*ConfidencePct` (3 hi-hat levels) / chords found | ≥ 94 / 8 | 95.6 … 96.3 / 8 | 86.7 … 96.0 |
| | `hpssOnConfidencePct` | ≥ 94 | 94.9 | 87.9 |

Not gated, on purpose: `resample4minStereoMs` and `hpssOnRunMs` (machine-dependent: 830–1,084 ms for
the same code on one container), `firstPassMs` at 1× and 4× (context for the 6× gate).

Metric definitions are in `analyze.py`'s docstring. Changing a definition means new baselines.

## Things that will bite you

- **t0 is read, never assumed.** CSMP: `-player.elapsed()` right after `play()` (0.1 s now, 0.08 s
  before #395), cross-checked against the earliest scheduled source start. TTP's `playScore` exposes
  nothing, so t0 = earliest scheduled source start − first event time. The 1-sample iOS unlock buffer
  started at 0 is ignored. Don't use the first audible sample instead:
- **Chromium's DynamicsCompressor delays its output by ~6 ms** (`outputDelayMs`), so the first sound
  lands 6 ms after t0. Onset windows use scheduled times, consistent with the baselines.
- **Onset rise is relative.** A faint strike after near-silence scores high: the near-inaudible
  pre-rebuild player read 43 dB, far above the new one. It only proves an attack exists; audibility
  is `onsetPeakPhoneMedianDbfs`.
- **CDP CPU throttling slows the main thread, not the audio thread**, and single runs are noisy
  (26–55 ms at 6× for the same code): gate on the median, never one sample.
- **A partial run only gates what ran.** Ids in the baselines that didn't run are listed as "Not run".
- **The analyzer's high-pass is a plain Python loop** (no SciPy): about 0.5 s per 20 s of audio.
- **Adding a chart**: put it in `fixtures/`, add its render to `run.sh`, run, then propose the new
  baseline through `--write-candidate` like any other baseline change.

---
name: ios-audio-device-check
description: Produce a short, PR-specific checklist for testing audio on a real iPhone/iPad — silent switch and audio session, speaker clarity, lock/background/interruptions, rapid Play/Stop, memory on long charts and long recordings. Use at the end of any PR that touches audio synthesis or scheduling, AudioContext lifecycle, the compressor or mix gains, Play-Along, the tuner or microphone features, in Chord Sheet Maker Pro or Tab-Translator-Pro.
---

# iOS real-device audio checklist

Headless Chromium and the iOS Simulator can't hear a phone speaker, flip the silent switch, or hit
WebKit's memory limits. The `audio-render-measure` skill measures everything a browser can; this skill
writes the short list of what only a real iPhone/iPad can confirm.

## How to use it

At the end of an audio PR, output the checklist below **tailored to the change**: keep all five
sections, mark the steps the PR's changed files affect with **(this PR)**, and put the paste-back
block in the PR description. Name the device model and iOS version to test on when known — small
speakers (SE, mini) are the hardest case.

## What each app actually does (check the code before changing these lines)

| | Chord Sheet Maker Pro | Tab-Translator-Pro |
|---|---|---|
| Audio session | ▶ Play sets `navigator.audioSession.type = "playback"` and restores it on stop and at the natural end (`audioPlayback.js`) | every output player (▶ Play, 🎧 Check by ear, recording / stem / practice players, the tab view) claims `"playback"` through `openPlaybackContext()` / `claimPlaybackSession()` (engine) and gives it back when the last one stops (TTP #181) |
| AudioContext | one context per player, reused across plays | a new context per play (`playScore`), closed at the end or on stop |
| Scheduling | lookahead (1 s ahead, 200 ms passes); a note more than 50 ms late is dropped | everything scheduled up front |
| Microphone | Tuner | Live chords, Tuner, lyrics capture |
| Recordings | Play-Along **decodes a file** you pick (resampled to 16 kHz, HPSS) | Audio mode, stem split, Guitar → Tab, Check by ear |

Live playback runs at the device's own AudioContext rate (usually 48 kHz on iPhone); the synths compute
pitch from MIDI, so the rate doesn't change pitch. 44.1 kHz is only the offline render rate in
`audio-render-measure`.

## The checklist

### 1. Silent switch and audio session
- [ ] Silent switch ON (or Action Button silent mode), media volume ~50 %.
- [ ] CSMP: tap ▶ Play → it plays through the speaker. Tap ■ → stops. Let a short chart reach its end, then
      open another app that plays a sound: it behaves normally (the session was given back).
- [ ] TTP: with the switch ON, ▶ Play, 🎧 Check by ear, a recording in Audio mode and the tab view's ▶ all play
      through the speaker. Then open the Tuner: it still hears the microphone (the session was given back).

### 2. Speaker clarity
- [ ] Built-in speaker first (no AirPods): a 4/4 chart and a 12/8 or `{hybrid}` chart at ~100 bpm.
- [ ] Each strike is audible and clearly attacked; the bass line (E2–E♭3) is heard through its upper
      harmonics; no crackle or obvious pumping from the compressor.
- [ ] Pitch and tempo sound right (compare with a tuner app or a reference recording).

### 3. Lock, background, interruptions
- [ ] Start ▶ Play, lock the screen 5 s, unlock: playback either continues or stops cleanly — no burst of
      piled-up notes (CSMP drops notes > 50 ms late).
- [ ] Switch to another app and back; tap ▶ Play again: it plays (context resumes from the tap), the
      playhead/bar highlight is in sync.
- [ ] An interruption (Siri, a timer alarm, a call banner) during playback, then dismiss: the Play/Stop
      button state matches what you hear.

### 4. Rapid Play / Stop
- [ ] Play → Stop 10 times within ~5 s, then switch between a few charts and play each.
- [ ] No error toast, no silent "playing" state, nothing still sounding after ■. (TTP opens a new context
      per play: this is where a context that failed to close would show.)

### 5. Memory
- [ ] CSMP: a 120-bar chart plays to the end with a few other Safari tabs open; a 4-minute Play-Along
      recording decodes and aligns.
- [ ] TTP (if the PR touches it): a 4-minute recording through Audio mode; a stem split (Low-memory on).
- [ ] The page does not reload with "A problem repeatedly occurred" (WebKit memory kill).

## Paste-back block

```text
iOS device check: [model] / iOS [version] / Safari [version]
1. Silent switch + session (CSMP / TTP):  [PASS/FAIL] / [PASS/FAIL]
2. Speaker clarity, pitch, tempo:         [PASS/FAIL]
3. Lock / background / interruption:      [PASS/FAIL]
4. Rapid Play/Stop:                       [PASS/FAIL]
5. Long chart / long recording memory:    [PASS/FAIL]
Notes:
```

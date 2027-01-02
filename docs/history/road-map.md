# Road Map

> Moved word for word out of `CLAUDE.md` on 2027-01-02. It records what was true when each section was written;
> where it differs from `CLAUDE.md` or the code, those win. File paths are from the top of the repo.

## Road Map: the song's form, versions for a gig, recordings by section (2026-12-31)

**Read `docs/ROAD-MAP.md` first** (data flow, rules, edge cases, limits, what differs from the owner's brief). Perform → **Road Map**.
- **The chart text stays the one source.** `RoadMap.read` makes the song object, `RoadMap.write` a chart again; reading back must change nothing (tested).
- **A version is an RFC 6902 patch over the master** plus a full copy for when the master changes under it. Kept in `csmp_roadmaps_v1` (in the backup);
  recordings in IndexedDB `csmp-media` (**not** in the backup, not in the link).
- **Every change is one function in `Arrangement.ops`**: buttons, typed sentences and Claude all go through it. Claude (key and model shared with Chord Sheet
  Maker's Ask, `csm:ai:v1`) returns commands, never a chart, and is only asked on a tap. No lyrics are sent.
- **Section times belong to the master**; a version's come from each section's `origin`. Don't store times on a version.
- Videos are frames driven by `postMessage`. Never load YouTube's or Vimeo's script.
- **Fixed on the way:** MusicXML import kept no sections, repeats or endings (everything became "Main"); a `"note"` on a bar was drawn inside the chord name
  in Slash-Rhythm View, and a `%` with a note played silence; `§C` / `oC` didn't move when transposing; `createFilePlayer` gained `seek`, `setLoop` and
  the iOS "playback" session (Play-Along uses it too, so it no longer depends on the silent switch).
- Checked in Chromium at 390 / 820 / 1366 px: commands, badges, a synthetic take whose sections were found within 0.6 s, jump, loop, undo, link, print, MIDI
  mute / solo / loop. **Not checked:** a real iPhone / iPad, a video actually playing, Ask Claude against the real service.
- Tests: `roadMap`, `arrangement`, `arrangeCommands`, `mediaSync`, `roadMapStore`, plus guards in `uiShell` and `audioCapture`. Gate: `npm test` (1,278).

## Road Map ⇄ Band Maverick Pro's arrangement notes (2026-12-31, contract 1.3.0)

Read `docs/ROAD-MAP.md` → "With Band Maverick Pro's arrangement notes" and chord-sheet-maker `docs/HANDOFF-CONTRACT.md` → "Live stores".
- **One writer per store, read live.** Band Maverick Pro writes the notes, this app writes the form (`csmp_forms_v1`, `RoadMapStore.publish` on every
  save). Never copy notes into a record and never write a hub store. A new place that saves or deletes a Road Map must publish / unpublish.
- `vendor/band-notes.js` is the third generated file, after the contract and the inbox. Fix a wrong reading in chord-sheet-maker, regenerate, copy to every app.
- A chart envelope with `view: 'roadmap'` opens Road Map instead of the chart (`RoadMapView.openSong`).
- Tests: `tests/roadMapNotes.test.mjs`. Gate: `npm test` (1,286).

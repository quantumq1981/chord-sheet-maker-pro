# Road Map

The form of a song on one page: sections in the order they are played, how long each is, what happens in it, a version of it for one gig, and
a recording that jumps and loops by section. **Perform → Road Map** (also in Tools → Practice). Built 2026-12-31 from the owner's
"BandChartOS Engine" brief; the last table says where the build differs from the brief and why.

## Data flow

```
 Guitar Pro · MusicXML · MIDI · PDF · ChordPro · Ultimate Guitar · iReal …          recording · MIDI · video link
        │  the importers this app already has                                                │
        ▼                                                                                    ▼
   chart text (CSMPN) ──► RoadMap.read ──► SONG ◄──────────────── MediaSync ◄── AudioCapture.alignReference
        ▲                                   │  sections, played bars,   section → start, end     (the engine's DTW)
        │                                   │  confidence, cues, time
        │                                   ▼
        │        typed words ──► ArrangeCommands.parse ──► Arrangement.run ──► new SONG
        │               └─(only if asked) Claude ──► same commands ──┘              │
        │                                                                          ▼
        └────────────── RoadMap.write ◄── Arrangement.resolveVersion ◄── version = JSON Patch over the master
                                            │
                       Road Map screen · one-page sheet · Markdown · .json · link for the band · Open in Chart
```

The chart text stays the one source. A version is turned back into a chart, so every view, player and export of the app works on it.

| File (all pure but the last three rows) | Job |
|---|---|
| `roadMap.js` | chart → song → chart; repeats, endings, D.C. / D.S., Fine, Coda; running time |
| `musicXmlForm.js` | sections, repeats, endings, jumps, meter and tempo changes of a MusicXML score |
| `arrangement.js` | the 15 changes, RFC 6902 patches, versions, badges, undo |
| `arrangeCommands.js` | typed English → changes; the optional Claude call and its checks |
| `mediaSync.js` | when each section starts, for the master and for a version |
| `roadMapSheet.js` | the one-page sheet (HTML with print CSS) and Markdown |
| `roadMapStore.js` | what is kept, the link, the exported song object |
| `roadMapPlayers.js` | MIDI player (mute / solo per part) and YouTube / Vimeo frames; recordings use `AudioCapture.createFilePlayer` |
| `roadMapView.js` | the screen |

## Rules
- **Say what the chart says.** What it doesn't say is `null` and listed under "things to check". A guessed bar count is MEDIUM or LOW.
- **The master is never changed here.** The first change makes a version. A version is saved as a patch **and** as a full copy: if the
  master chart changes later, the patch is applied to the new one; if it no longer fits, or a section's id now means other music, the saved copy is shown with a notice. Section times follow the music.
- **A change is made completely or not at all**, and an unreadable request changes nothing and says which words it couldn't read.
- **Section times belong to the master.** Every section remembers which master bars it came from (`origin`), and a version's times are worked out
  from that. A shortened verse loops only the bars that are left; a duplicated chorus plays the same chorus; an added section has no time.
- `bar_count` counts bars as played (a repeat counts twice); a cue's `bar_offset` is 1 for the first bar.
- New change = an entry in `Arrangement.ops` + a sentence in `arrangeCommands.js` + the schema there. `tests/arrangement.test.mjs` fails until the new one is covered there.

## With Band Maverick Pro's arrangement notes

A song opened from Band Maverick Pro has two halves: the band's **notes** (prose, by topic, kept there) and its **form** (kept here). Each half has
one writer; the other app reads it live. Nothing is copied, so nothing can go out of date or needs merging.

| Browser store | Written by | Read by |
|---|---|---|
| `setlist_band_songs_v3_<band>` (`arrangement`, key, BPM, style) | Band Maverick Pro only | Road Map, through `FamilyContract.readHubSong` |
| `csmp_forms_v1` (sections, bars, cues, time, every version) | Road Map only (`RoadMapStore.publish`, on each save) | Band Maverick Pro, through `FamilyContract.readSongForms` |

- `vendor/band-notes.js` (made in chord-sheet-maker, the same file in both apps) reads the prose: which section each idea belongs to, and the form
  itself where the notes spell it out ("Intro: 4 bars / Verse: 12-bar blues …"). **An idea it can't place is listed under "Whole song", never dropped.**
- `RoadMapView.openSong` finds the song's Road Map by its hub reference; with none it starts one from the attached chart, else from the form in the
  notes, else it asks for the form in one line ("Intro 4, Verse 16, Chorus 8 x2"). A chart started that way has bars and no chords.
- **A difference is shown, never settled:** "The notes say 119 BPM; the song is set to 112." The song's own details win until someone changes them.
- `gig` on the hand-off names a new version after the gig and shows the songs before and after.
- A link for the band carries the notes as they are at that moment, and no reference to the sender's library.
- Limit: the two apps share a browser's storage. On an iPhone's Home Screen each installed app has its own, so there the halves don't meet.

## Edge cases

| Case | What happens |
|---|---|
| Repeats, 1st / 2nd endings | counted as played; a repeat over several sections, or with one ending for several passes ("1, 2."), is written out |
| D.S. al Coda, D.C. al Fine | written out in played order; repeats aren't taken again after the jump. A jump whose sign is missing is reported and ignored |
| Half-time, double-time | a cue. Tempo, bars and running time stay: the same bars pass, the drummer plays them differently |
| No section names | phrases that repeat become A, A (2), B …, marked LOW; too little to compare stays one section |
| Chords over words | bars are MEDIUM (one chord, one bar); LOW when a section has more sung lines than bars |
| A section with words and no chords | the changes of the last section of its kind, else a marked guess |
| Missing key, tempo, title, artist | `null` + listed; no tempo means no running time |
| Version and recording differ | orange notice, a badge per changed section, `FORM_MODIFIED_WARNING` in the file. Splitting or joining sections is not a different form |
| Transposing | slash basses, extensions, `{hybrid}` rhythm, `{tab}` frets and the key move; words in cues don't. Black keys are spelled Bb C# Eb F# Ab, as everywhere in the family. Major to minor is refused: that is another song |
| Borrowed chords | move by the same interval as the rest; nothing is "corrected" to the key |

## Limits
- **Not checked on a real iPhone or iPad**, and Ask Claude not against the real service (its reply was simulated).
- Videos: YouTube's connection, play command, seek and length work against the real site, but no video data played in the test container, so a
  playing video and its loop are unchecked. Vimeo refused every test video there.
- Video times are set by hand (Set times → Starts here): a page can't listen to another site's video.
- Recordings, MIDI files and an `.mp4`'s sound stay on the device they were added on. The link carries the chart, versions, section times and videos.
- Section times from a recording need chords that can be heard. When the match is weak the times are a guess from the chart and the screen says so.
- Stops and solos aren't detected in the audio, words aren't transcribed from it, and MIDI drum parts aren't played.
- A very long, busy song (20+ sections with cues) prints on two or three pages.

## The brief and the build

| Brief | Built | Why |
|---|---|---|
| FastAPI, Celery, Redis, Postgres, Next.js | plain scripts in this app | the family runs in the browser with no server; nothing to host, and it works offline on stage |
| Demucs, allin1, madmom | the engine's chord alignment against the chart | Demucs' weights are research-only and madmom's models non-commercial; the chart is already known, so it is aligned, not re-guessed |
| faster-whisper for first words | first words from the chart's own lyrics | measured in Tab Translator Pro (`docs/WHISPER-BENCH.md`) and not shipped there |
| music21 | the app's importers + `musicXmlForm.js` | Python; the importers were already here |
| Gemini / GPT, model writes the JSON Patch | a grammar first; Claude only when tapped, with the player's own key, and it returns commands | a model that writes patches can break a chart. Commands go through the same rules as the buttons; the patch is computed |
| LLM recovery for messy charts | not built | guesses are marked LOW and can be corrected in the chart |
| Tone.js, YouTube IFrame API script | Web Audio; messages to the video's frame | no other site's script runs in a page that holds the band's songs |
| "Half-time: bar count doubles" | bar count stays | see Edge cases |
| `tempo_bpm` integer; type and dynamics always set | fractions kept; `null` when the chart doesn't say | 117.6 is a real tempo; an invented dynamic is worse than none |
| "for client" in every badge | the version's name is on the page once | shorter badges, readable at arm's length |
| ⌘K for cues | inside the Road Map; elsewhere it still opens Tools | it already had a job |

## What it is for
- **A first dance cut to two minutes.** Type "Delete Verse 2 and Guitar Solo, jump straight from Chorus 1 to Bridge". The chart, the running time and
  the badges change, the band's own chart doesn't, and everyone sees that the recording still has the long form.
- **A sub who gets the call at noon.** One link: the form, the cues, the version for tonight, the video, each section a tap away.
- **Rehearsal.** Loop the bridge, or the four bars that are left of the verse, instead of hunting for them.

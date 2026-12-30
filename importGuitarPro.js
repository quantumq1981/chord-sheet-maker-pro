/* ============================================================
   importGuitarPro.js
   Guitar Pro (.gp, .gp3, .gp4, .gp5, .gpx) → CSMPN converter
   for Chord Sheet Maker Pro (index.html ecosystem).

   Architecture
   ─────────────
   • AlphaTab is loaded lazily from CDN on first call — 0 cost
     until the user actually opens a GP file.
   • All conversion logic is pure (no DOM, no globals beyond
     window.alphaTab after CDN load) so it can be tested with
     Node.js vm.runInContext and mocked AlphaTab stubs.
   • Exposes window.importGuitarProToCSMPN(bytes, opts) →
     Promise<string> and the inner pure helpers for testing.
============================================================ */

// ── AlphaTab CDN ──────────────────────────────────────────────────────────────

const _GP_AT_CDN =
  'https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.8.1/dist/alphaTab.min.js';
const _GP_AT_SRI = 'sha384-Qd9u736yofeMLjjxsrRPg8/jrR6bj9oqUY1oKH7XnmWWIVRChTGnHd+9oxa4kMkX';
const _GP_FONT_CDN = 'https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.8.1/dist/font/';

let _gpAtInstance = null;
let _gpAtLoadPromise = null;

/**
 * Monkey-patch Voice._chain to guard against bars with mismatched voice counts.
 * AlphaTab's _chain assumes nextBar.voices[this.index] exists, but GP7/8 files
 * with heterogeneous track layouts can have bars with fewer voices than the
 * current voice index, causing a "Cannot read properties of undefined" crash
 * during Score.finish().
 */
function _patchVoiceChain(at) {
  var Voice =
    (at.model && at.model.Voice) || at.Voice || null;
  if (!Voice || !Voice.prototype || typeof Voice.prototype._chain !== 'function') return;
  var orig = Voice.prototype._chain;
  Voice.prototype._chain = function (beat, sharedDataBag) {
    try {
      return orig.call(this, beat, sharedDataBag);
    } catch (_e) {
      // Swallow the crash — the beat simply won't be chained to the next bar's
      // voice, which is harmless (it only affects cross-bar beaming/ties).
      if (beat && typeof beat.chain === 'function') beat.chain(sharedDataBag);
    }
  };
}

/**
 * Lazily load AlphaTab from CDN and return the namespace object.
 * Subsequent calls return the cached instance immediately.
 */
function _loadAlphaTab() {
  if (_gpAtInstance) return Promise.resolve(_gpAtInstance);
  if (_gpAtLoadPromise) return _gpAtLoadPromise;

  _gpAtLoadPromise = new Promise(function (resolve, reject) {
    // Already on window (e.g., another page loaded it)
    if (
      typeof window !== 'undefined' &&
      window.alphaTab &&
      (window.alphaTab.Settings || window.alphaTab.importer)
    ) {
      _gpAtInstance = window.alphaTab;
      _patchVoiceChain(_gpAtInstance);
      resolve(_gpAtInstance);
      return;
    }

    var script = document.createElement('script');
    script.src = _GP_AT_CDN;
    script.integrity = _GP_AT_SRI;
    script.crossOrigin = 'anonymous';
    script.onload = function () {
      var at = (typeof window !== 'undefined' && window.alphaTab) || null;
      if (!at) {
        reject(new Error('AlphaTab loaded but window.alphaTab not found. Try refreshing.'));
        return;
      }
      _gpAtInstance = at;
      _patchVoiceChain(at);
      resolve(at);
    };
    script.onerror = function () {
      _gpAtLoadPromise = null; // allow retry
      reject(
        new Error(
          'Failed to load Guitar Pro parser library from CDN. ' +
            'Check your internet connection and try again.'
        )
      );
    };
    document.head.appendChild(script);
  });

  return _gpAtLoadPromise;
}

/**
 * Attempt to parse a GP binary with AlphaTab, trying multiple known API shapes
 * across AlphaTab versions (1.x CDN UMD vs ESM-built bundle).
 */
function _loadScoreFromBytes(at, bytes) {
  var settings = null;
  // Settings constructor location varies across builds
  if (at.Settings) settings = new at.Settings();
  else if (at.model && at.model.Settings) settings = new at.model.Settings();
  else settings = {};

  // ScoreLoader location varies across builds
  if (at.importer && at.importer.ScoreLoader) {
    return at.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
  }
  if (at.ScoreLoader) {
    return at.ScoreLoader.loadScoreFromBytes(bytes, settings);
  }
  throw new Error(
    'Guitar Pro parser library loaded but ScoreLoader API not found. ' +
      'The CDN version may be incompatible — please report this issue.'
  );
}

/**
 * Identify what the bytes actually are, for accurate error messages.
 * The extension is ignored on purpose: GP files circulate misnamed (e.g. a
 * Guitar Pro 7/8 zip renamed ".gp5"), and AlphaTab detects format by content —
 * so error messages must be based on content too.
 */
function _describeGpFormat(bytes) {
  if (!bytes || bytes.length === 0) return { kind: 'empty', label: 'empty file' };
  var ascii = function (start, len) {
    var s = '';
    var end = Math.min(start + len, bytes.length);
    for (var i = start; i < end; i++) s += String.fromCharCode(bytes[i]);
    return s;
  };
  // GP3/4/5: length-prefixed "FICHIER GUITAR PRO vX.XX" version string
  if (ascii(1, 18) === 'FICHIER GUITAR PRO') return { kind: 'gp3-5', label: 'Guitar Pro 3–5' };
  var head4 = ascii(0, 4);
  if (head4 === 'BCFZ' || head4 === 'BCFS') return { kind: 'gpx', label: 'Guitar Pro 6 (GPX)' };
  if (head4.slice(0, 2) === 'PK') {
    // ZIP container: GP7/8 stores Content/score.gpif after the stylesheet
    // streams — scan the same 64 KB window sniffBinaryMusicExt uses.
    if (ascii(0, 65536).indexOf('score.gpif') !== -1) return { kind: 'gp7-8', label: 'Guitar Pro 7/8' };
    return { kind: 'zip', label: 'zip archive' };
  }
  return { kind: 'unknown', label: 'unrecognized data' };
}

// ── Tuning / chord helpers ────────────────────────────────────────────────────

/** Standard 6-string guitar open-string MIDI notes (index 0 = high-e). */
var _STANDARD_TUNING = [64, 59, 55, 50, 45, 40];

// Chord templates + canonical note spelling come from the shared chordTheory.js
// (window.ChordTheory) — single source of truth, loaded before this module.
var _CHORD_PATTERNS = window.ChordTheory.CHORD_PATTERNS;

var _NOTE_NAMES = window.ChordTheory.NOTE_NAMES;

/**
 * Attempt to identify a chord name from fret/string positions.
 * @param {number[]} openMidi  Open-string MIDI notes (index 0 = highest string).
 * @param {{stringIndex:number, fret:number}[]} notes  Sounding notes.
 * @returns {string|null}
 */
function _fretsToChordName(openMidi, notes) {
  if (!notes || notes.length < 2) return null;
  var pcsSet = Object.create(null);
  var lowestMidi = Infinity;
  var lowestPc = 0;
  for (var i = 0; i < notes.length; i++) {
    var open = openMidi[notes[i].stringIndex];
    if (open !== undefined) {
      var midi = open + notes[i].fret;
      var pc = midi % 12;
      pcsSet[pc] = true;
      if (midi < lowestMidi) {
        lowestMidi = midi;
        lowestPc = pc;
      }
    }
  }
  var pcs = Object.keys(pcsSet).map(Number);
  if (pcs.length < 2) return null;

  for (var root = 0; root < 12; root++) {
    var intervals = pcs
      .map(function (pc) {
        return (pc - root + 12) % 12;
      })
      .sort(function (a, b) {
        return a - b;
      });

    for (var pi = 0; pi < _CHORD_PATTERNS.length; pi++) {
      var pat = _CHORD_PATTERNS[pi];
      var ps = pat.intervals.slice().sort(function (a, b) {
        return a - b;
      });
      if (
        intervals.length === ps.length &&
        intervals.every(function (v, idx) {
          return v === ps[idx];
        })
      ) {
        var name = _NOTE_NAMES[root] + pat.suffix;
        if (lowestPc !== root) name += '/' + _NOTE_NAMES[lowestPc];
        return name;
      }
    }
  }
  return null;
}

// ── Cross-track harmony recovery ──────────────────────────────────────────────
// The chord track goes melodic during intros and solos (< 3 sounding notes per
// beat), which used to leave those bars as N.C. / %. The harmony is almost
// always still in the file — in the rhythm guitar, keys, or bass track — so
// when the chord track yields nothing for a bar, we harvest duration-weighted
// pitch classes from EVERY non-percussion track and run tolerant recognition.

/**
 * Collect duration-weighted pitch classes sounding in bar `mi` across tracks.
 * @param {{bars:object[], openMidi:number[]}[]} allTrackData
 * @param {number} mi  Measure index
 * @returns {{weights:Object<number,number>, bassPc:number|null}}
 */
function _harvestBarPcs(allTrackData, mi) {
  var weights = Object.create(null);
  var lowestMidi = Infinity;
  for (var t = 0; t < allTrackData.length; t++) {
    var td = allTrackData[t];
    var bar = td.bars[mi];
    if (!bar) continue;
    var beats = _beatsFromBar(bar);
    for (var bi = 0; bi < beats.length; bi++) {
      var beat = beats[bi];
      if (!beat || beat.isRest) continue;
      var q = _gpDurToQuarters((beat.duration || 4), (beat.dots || 0));
      var notes = beat.notes
        ? (Array.from ? Array.from(beat.notes) : [].slice.call(beat.notes))
        : [];
      for (var ni = 0; ni < notes.length; ni++) {
        var n = notes[ni];
        if (n.isMute || n.isDead || typeof n.fret !== 'number') continue;
        var open = td.openMidi[n.string - 1];
        if (open === undefined) continue;
        var midi = open + n.fret;
        var pc = midi % 12;
        weights[pc] = (weights[pc] || 0) + Math.max(q, 0.25);
        if (midi < lowestMidi) lowestMidi = midi;
      }
    }
  }
  return { weights: weights, bassPc: lowestMidi === Infinity ? null : lowestMidi % 12 };
}

/**
 * Tolerant chord recognition over weighted pitch classes — delegates to the
 * shared bass-priority engine in chordTheory.js, which implements the full
 * analysis sequence: isolate the bass -> intervals from candidate roots with
 * the bass-rooted reading preferred ([C,E,G,A]/C = C6, /A = Am7; Bb-triad/C =
 * C9sus4) -> tritone dominant bias -> inversion slash labels -> key-aware
 * enharmonic spelling. Same guardrails (>= 2 structural pitch classes +
 * confidence floor) so lone melody notes and true silence never fabricate
 * harmony.
 * @returns {string|null}
 */
function _recognizeChordFromPcs(pcWeights, bassPc, opts) {
  return window.ChordTheory.recognizeChordFromPcs(pcWeights, bassPc, opts);
}

// ── Chord name normalization ──────────────────────────────────────────────────

/**
 * Normalize AlphaTab chord names to CSMPN-safe strings.
 * 1. Strips outer parentheses: "(Gm7)" → "Gm7"
 *    (prevents CSMPN repeat-group false-positive when the name appears in bar lines)
 * 2. Collapses parenthesized numeric-only extensions: "C7M(8)" → "C7M8"
 *    (prevents the hybrid token regex from failing on nested parens)
 */
function _normalizeGpChordName(name) {
  if (!name) return name;
  name = name.trim();
  // Strip outer parens: "(Gm7)" → "Gm7"
  name = name.replace(/^\(([^)]+)\)$/, '$1');
  // Collapse parenthesized numeric extensions: "C7M(8)" → "C7M8"
  name = name.replace(/\((\d+)\)/g, '$1');
  return name.trim();
}

// ── Key-signature mapping ─────────────────────────────────────────────────────

/** Maps AlphaTab keySignature integer (−7…+7) and keySignatureType (0=Maj,1=Min) to a key string. */
function _gpKeyToStr(keySig, keyType) {
  var isMinor = keyType === 1;
  var sharps = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
  var flats = ['C', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb'];
  var sharpMin = ['Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'A#m'];
  var flatMin = ['Am', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm', 'Abm'];
  var idx = Math.abs(keySig || 0);
  if ((keySig || 0) >= 0) {
    return isMinor ? (sharpMin[idx] || 'Am') : (sharps[idx] || 'C');
  }
  return isMinor ? (flatMin[idx] || 'Am') : (flats[idx] || 'C');
}

// ── Duration helpers ──────────────────────────────────────────────────────────

/**
 * AlphaTab Duration enum numeric values:
 *   Whole=1, Half=2, Quarter=4, Eighth=8, Sixteenth=16, ThirtySecond=32, SixtyFourth=64
 * Quarter-note count: 4 / durValue, adjusted for dots and optional tuplet ratio.
 * @param {number} durVal        AlphaTab duration integer
 * @param {number} dots          Dot count (0, 1, or 2)
 * @param {number} [tupletNum]   Tuplet numerator (e.g. 3 for triplet); omit or 1 = no tuplet
 * @param {number} [tupletDen]   Tuplet denominator (e.g. 2 for triplet)
 */
function _gpDurToQuarters(durVal, dots, tupletNum, tupletDen) {
  var base = 4 / (durVal > 0 ? durVal : 4);
  if (dots === 1) base *= 1.5;
  else if (dots === 2) base *= 1.75;
  if (typeof tupletNum === 'number' && tupletNum > 1 &&
      typeof tupletDen === 'number' && tupletDen > 0) {
    base *= (tupletDen / tupletNum);
  }
  return base;
}

function _gpDurToLetter(durVal) {
  if (durVal <= 1) return 'w';
  if (durVal <= 2) return 'h';
  if (durVal <= 4) return 'q';
  if (durVal <= 8) return 'e';
  return 's'; // 16th and shorter → smallest supported
}

/**
 * Convert a cumulative quarter-note offset within a measure to a
 * hybrid beat-position string: "1", "2", "1&", "3&", etc.
 *
 * Positions count the chart meter's own unit (docs/hybrid-rhythm-v1-spec.md:
 * "meter-dependent up to numerator") — eighths in 6/8 and 12/8, halves in 2/2 —
 * which is how the parser, renderer and playback read them. `den` is the meter's
 * denominator (default 4: positions = quarters, the old behaviour). Writing
 * quarters in 12/8 squeezed every bar's rhythm into its first half, and in 2/2
 * positions 3 and 4 were rejected as past the bar.
 */
function _cumQToHybridPos(cumQ, den) {
  cumQ = cumQ * ((den || 4) / 4) + 1e-9;
  var whole = Math.floor(cumQ);
  var frac = cumQ - whole;
  var beatNum = whole + 1;
  return frac >= 0.4 ? beatNum + '&' : String(beatNum);
}

// ── AlphaTab model accessors ──────────────────────────────────────────────────

function _beatsFromBar(bar) {
  if (!bar || !bar.voices) return [];
  var voices = Array.from ? Array.from(bar.voices) : [].slice.call(bar.voices);
  for (var i = 0; i < voices.length; i++) {
    var v = voices[i];
    if (!v.isEmpty && v.beats && v.beats.length > 0) {
      return Array.from ? Array.from(v.beats) : [].slice.call(v.beats);
    }
  }
  return [];
}

function _barsFromTrack(track) {
  var staff = track && track.staves && track.staves[0];
  if (!staff || !staff.bars) return [];
  return Array.from ? Array.from(staff.bars) : [].slice.call(staff.bars);
}

function _staffTuning(track) {
  var t = track && track.staves && track.staves[0] && track.staves[0].tuning;
  if (t && t.length > 0) return Array.from ? Array.from(t) : [].slice.call(t);
  return _STANDARD_TUNING.slice();
}

/** Select the track with the richest harmonic content (explicit chord annotations preferred). */
function _findChordTrack(tracks) {
  var best = null;
  var bestScore = -1;
  for (var i = 0; i < tracks.length; i++) {
    var track = tracks[i];
    if (track.isPercussion) continue;
    var score = 0;
    var bars = _barsFromTrack(track);
    for (var b = 0; b < bars.length; b++) {
      var beats = _beatsFromBar(bars[b]);
      for (var bt = 0; bt < beats.length; bt++) {
        var beat = beats[bt];
        if (beat && beat.chord && beat.chord.name) score += 2;
        var notes = beat && beat.notes ? (Array.from ? Array.from(beat.notes) : [].slice.call(beat.notes)) : [];
        var sounding = notes.filter(function (n) {
          return !n.isMute && !n.isDead && typeof n.fret === 'number';
        });
        if (sounding.length >= 3) score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = track;
    }
  }
  return best || tracks.find(function (t) { return !t.isPercussion; }) || tracks[0];
}

/**
 * Extract a chord name from a single beat.
 * Priority: explicit annotation > fret-to-chord recognition.
 */
function _extractChord(beat, openMidi) {
  var explicit = beat && beat.chord && beat.chord.name;
  if (explicit) return _normalizeGpChordName(explicit) || null;

  var notes = beat && beat.notes ? (Array.from ? Array.from(beat.notes) : [].slice.call(beat.notes)) : [];
  var sounding = notes
    .filter(function (n) {
      return !n.isMute && !n.isDead && typeof n.fret === 'number';
    })
    .map(function (n) {
      return { stringIndex: n.string - 1, fret: n.fret };
    });

  if (sounding.length < 3) return null;
  return _fretsToChordName(openMidi, sounding);
}

/**
 * Extract a voicing string from a beat's chord frame.
 * Returns "fret1,fret2,fret3,fret4,fret5,fret6" (high-e first) or null.
 * Uses -1 / negative fret numbers to mean muted → rendered as "x".
 */
function _extractVoicing(beat, stringCount) {
  var chord = beat && beat.chord;
  if (!chord) return null;

  // AlphaTab Chord.strings: array indexed by string (0 = string 1 = high-e)
  var strings = chord.strings;
  if (!strings || !strings.length) return null;

  var n = Math.min(strings.length, stringCount || 6);
  var parts = [];
  var hasPlayable = false;
  for (var i = 0; i < n; i++) {
    var fret = strings[i];
    if (fret === null || fret === undefined || fret < 0) {
      parts.push('x');
    } else {
      parts.push(String(fret));
      hasPlayable = true;
    }
  }
  // Pad to 6 strings if short
  while (parts.length < 6) parts.push('x');
  return hasPlayable ? parts.join(',') : null;
}

// ── Lyrics extraction from AlphaTab score model ─────────────────────────────

/**
 * Find a track that has beat-level lyrics. Returns the first staff of that
 * track, or null if no lyrics are found in any track.
 */
function _findLyricsStaff(tracks) {
  for (var ti = 0; ti < tracks.length; ti++) {
    var t = tracks[ti];
    if (t.isPercussion) continue;
    var staves = t.staves ? (Array.from ? Array.from(t.staves) : [].slice.call(t.staves)) : [];
    for (var si = 0; si < staves.length; si++) {
      var staff = staves[si];
      var bars = staff.bars ? (Array.from ? Array.from(staff.bars) : [].slice.call(staff.bars)) : [];
      for (var bi = 0; bi < bars.length; bi++) {
        var voices = bars[bi].voices ? (Array.from ? Array.from(bars[bi].voices) : [].slice.call(bars[bi].voices)) : [];
        for (var vi = 0; vi < voices.length; vi++) {
          var beats = voices[vi].beats ? (Array.from ? Array.from(voices[vi].beats) : [].slice.call(voices[vi].beats)) : [];
          for (var bei = 0; bei < beats.length; bei++) {
            if (beats[bei].lyrics && beats[bei].lyrics.length > 0) {
              var txt = beats[bei].lyrics[0];
              if (txt && txt.trim()) return staff;
            }
          }
        }
      }
    }
  }
  return null;
}

/**
 * Collect lyrics from a single bar (staff bar object). Returns a string with
 * the syllables joined into readable text, or '' if no lyrics in this bar.
 * GP lyrics use dashes for syllable continuation; we join with '' when a
 * syllable ends with '-' and with ' ' otherwise.
 */
function _collectBarLyrics(bar) {
  if (!bar) return '';
  var voices = bar.voices ? (Array.from ? Array.from(bar.voices) : [].slice.call(bar.voices)) : [];
  var parts = [];
  for (var vi = 0; vi < voices.length; vi++) {
    var beats = voices[vi].beats ? (Array.from ? Array.from(voices[vi].beats) : [].slice.call(voices[vi].beats)) : [];
    for (var bi = 0; bi < beats.length; bi++) {
      var beat = beats[bi];
      if (beat.lyrics && beat.lyrics.length > 0) {
        var syl = beat.lyrics[0];
        if (syl && syl.trim()) {
          var trimmed = syl.replace(/^\s+/, '');
          if (trimmed.charAt(trimmed.length - 1) !== '-') trimmed = trimmed.replace(/\s+$/, '');
          parts.push(trimmed);
        }
      }
    }
  }
  if (!parts.length) return '';
  var out = parts[0];
  for (var i = 1; i < parts.length; i++) {
    if (out.charAt(out.length - 1) === '-') {
      out = out.slice(0, -1) + parts[i];
    } else {
      out += ' ' + parts[i];
    }
  }
  return out.trim();
}

// ── CSMPN builder ─────────────────────────────────────────────────────────────

/**
 * Main conversion: AlphaTab score object → CSMPN text string.
 *
 * @param {object} score  Decoded AlphaTab score
 * @param {object} opts
 *   barsPerRow  {number}  Bars per row (default 4)
 *   includeTab  {boolean} Emit {tab} voicing blocks (default true)
 *   includeHybrid {boolean} Emit {hybrid} rhythm blocks (default true)
 * @returns {string}  CSMPN text
 */
function _buildCsmpnFromScore(score, opts) {
  opts = opts || {};
  var barsPerRow = (opts.barsPerRow > 0 ? Math.floor(opts.barsPerRow) : 4);
  var includeTab = opts.includeTab !== false;
  var includeHybrid = opts.includeHybrid !== false;

  var tracks = score.tracks ? (Array.from ? Array.from(score.tracks) : [].slice.call(score.tracks)) : [];
  var masterBars = score.masterBars ? (Array.from ? Array.from(score.masterBars) : [].slice.call(score.masterBars)) : [];

  if (!tracks.length || !masterBars.length) return '';

  var chordTrack = _findChordTrack(tracks);
  var openMidi = _staffTuning(chordTrack);
  var stringCount = openMidi.length;
  var chordBars = _barsFromTrack(chordTrack);

  // Find the lyrics track (any track with beat.lyrics data).
  var lyricsStaff = _findLyricsStaff(tracks);
  var lyricsBars = lyricsStaff
    ? (lyricsStaff.bars ? (Array.from ? Array.from(lyricsStaff.bars) : [].slice.call(lyricsStaff.bars)) : [])
    : [];

  // All non-percussion tracks, for cross-track harmony recovery on bars where
  // the chord track has no recognizable harmony (melodic intros, solos).
  var allTrackData = [];
  for (var ati = 0; ati < tracks.length; ati++) {
    if (tracks[ati].isPercussion) continue;
    allTrackData.push({
      bars: _barsFromTrack(tracks[ati]),
      openMidi: _staffTuning(tracks[ati]),
    });
  }

  // Declared key signature (needed up front: recovered chord names spell
  // enharmonics for the chart key — G# in E major, Ab in flat keys). The
  // untouched GP default (0 accidentals / major) means "unknown", so recovery
  // falls back to the family spelling and the header key gets inferred later.
  var keySigRaw = 0;
  var keyTypeRaw = 0;
  if (typeof masterBars[0].keySignature === 'number') {
    keySigRaw = masterBars[0].keySignature;
    keyTypeRaw = masterBars[0].keySignatureType || 0;
  }
  var declaredKeyStr = _gpKeyToStr(keySigRaw, keyTypeRaw);
  var recoveryOpts = {
    key: keySigRaw === 0 && keyTypeRaw === 0 ? null : declaredKeyStr,
  };

  // ── Per-measure data collection ──────────────────────────────────────────

  // voicings: Map<chordName → voicingString> (first seen wins)
  var voicings = Object.create(null);

  var measures = []; // [{barContent, hybridLines, sectionText, timeSigNum}]

  var prevChordGlobal = null;
  // {hybrid} positions are read in the chart meter's unit (the header's Time:,
  // taken from the first bar below), so they are written in it too.
  var docDen = (masterBars[0] && masterBars[0].timeSignatureDenominator) || 4;

  for (var mi = 0; mi < chordBars.length && mi < masterBars.length; mi++) {
    var mb = masterBars[mi];
    var beats = _beatsFromBar(chordBars[mi]);

    var timeSigNum = (mb && mb.timeSignatureNumerator) || 4;
    // GP authors bracket their markers ("[Verse 1]") — strip for clean labels.
    var sectionText = mb && mb.section && mb.section.text
      ? mb.section.text.trim().replace(/^\[(.*)\]$/, '$1').trim()
      : null;
    if (sectionText === '') sectionText = null;

    // Collect chord changes within this bar
    var barChords = [];
    var lastChordInBar = prevChordGlobal;

    // Collect hybrid events
    var hybridParts = [];
    var cumQ = 0;
    var hybridChordActive = null;
    // Track emitted half-beat positions so 16th notes don't generate duplicates.
    // The hybrid system has 8th-note (half-beat) resolution; finer durations
    // from GP files collapse onto the same slot and must be deduplicated.
    var seenHybridPos = Object.create(null);

    for (var bi = 0; bi < beats.length; bi++) {
      var beat = beats[bi];
      var chord = _extractChord(beat, openMidi);
      var durVal = (beat && beat.duration) || 4;
      var dots = (beat && beat.dots) || 0;
      // AlphaTab tupletNumerator/tupletDenominator default to -1 when not a tuplet.
      // > 0 check safely handles both -1 (no tuplet) and 0 (invalid) cases.
      var tupletNum = (beat && beat.tupletNumerator > 0) ? beat.tupletNumerator : 1;
      var tupletDen = (beat && beat.tupletDenominator > 0) ? beat.tupletDenominator : 1;
      var quarters = _gpDurToQuarters(durVal, dots, tupletNum, tupletDen);
      var isRest = !!(beat && beat.isRest);

      // Collect voicing
      if (chord && !voicings[chord]) {
        var v = _extractVoicing(beat, stringCount);
        if (v) voicings[chord] = v;
      }

      // Bar chord-change tracking (for CSMPN bar content)
      if (chord && chord !== lastChordInBar) {
        barChords.push(chord);
        lastChordInBar = chord;
      }

      // Hybrid event generation
      var pos = _cumQToHybridPos(cumQ, docDen);
      var durLetter = _gpDurToLetter(durVal);
      // Append tN flag so the renderer can draw tuplet brackets (e.g. t3 for triplet).
      var tupletFlag = (tupletNum > 1) ? 't' + tupletNum : '';

      if (!seenHybridPos[pos]) {
        if (isRest) {
          hybridParts.push(pos + ':r' + durLetter + tupletFlag);
          seenHybridPos[pos] = true;
        } else {
          var chordChanged = chord && chord !== hybridChordActive;
          if (chordChanged) {
            hybridParts.push(pos + ':' + durLetter + '(' + chord + ')' + tupletFlag);
            hybridChordActive = chord;
            seenHybridPos[pos] = true;
          } else if (chord) {
            hybridParts.push(pos + ':' + durLetter + tupletFlag);
            seenHybridPos[pos] = true;
          }
        }
      }

      cumQ += quarters;
    }

    // Bar content: chord symbols for this bar
    var barContent;
    if (barChords.length === 0) {
      // Chord track went melodic — recover the harmony from all tracks.
      var harvested = _harvestBarPcs(allTrackData, mi);
      var recovered = _recognizeChordFromPcs(harvested.weights, harvested.bassPc, recoveryOpts);
      if (recovered && recovered !== prevChordGlobal) {
        barContent = recovered;
        prevChordGlobal = recovered;
      } else if (recovered) {
        barContent = '%'; // same harmony as the previous bar → simile
      } else {
        barContent = prevChordGlobal ? '%' : 'N.C.';
      }
    } else {
      barContent = barChords.join(' ');
      prevChordGlobal = barChords[barChords.length - 1];
    }

    // Lyrics from the lyrics track for this bar
    var lyricText = (mi < lyricsBars.length) ? _collectBarLyrics(lyricsBars[mi]) : '';

    measures.push({
      barContent: barContent,
      hybridLine: hybridParts.length > 0 ? hybridParts.join(' ') : '',
      sectionText: sectionText,
      timeSigNum: timeSigNum,
      repeatStart: !!(mb && mb.isRepeatStart),
      repeatEnd: !!(mb && mb.isRepeatEnd),
      // alternateEndings bitmask: bit 0 = 1st volta, bit 1 = 2nd volta, etc.
      alternateEndings: (mb && mb.alternateEndings) || 0,
      lyricText: lyricText,
    });
  }

  // ── Section grouping ──────────────────────────────────────────────────────

  // Build section boundary map
  var sectionStarts = Object.create(null); // mi → sectionLabel
  for (var si = 0; si < measures.length; si++) {
    if (measures[si].sectionText) sectionStarts[si] = measures[si].sectionText;
  }
  if (!sectionStarts[0]) sectionStarts[0] = 'Main';

  // Group measures into sections
  var sections = []; // [{label, measures[]}]
  var curSection = null;

  for (var mi2 = 0; mi2 < measures.length; mi2++) {
    if (sectionStarts[mi2] !== undefined) {
      if (curSection) sections.push(curSection);
      curSection = { label: sectionStarts[mi2], measures: [] };
    }
    if (curSection) curSection.measures.push(measures[mi2]);
  }
  if (curSection && curSection.measures.length) sections.push(curSection);

  // ── Header ────────────────────────────────────────────────────────────────

  var lines = [];
  var title = ((score.title || '').trim());
  var artist = ((score.artist || score.composer || '').trim());
  var tempo = (typeof score.tempo === 'number' ? score.tempo : 0);

  // Key from first masterBar (keySigRaw/keyTypeRaw/declaredKeyStr computed
  // before the measure loop so recovery could spell for the declared key)
  var keyStr = declaredKeyStr;
  var timeStr = '4/4';
  var mb0 = masterBars[0];
  if (mb0.timeSignatureNumerator && mb0.timeSignatureDenominator) {
    timeStr = mb0.timeSignatureNumerator + '/' + mb0.timeSignatureDenominator;
  }

  // GP files routinely ship with the key signature left at the editor default
  // (0 accidentals / major = "C") regardless of the actual song key. When we
  // see that untouched default, infer the key from the chart's chords instead
  // (e.g. Sultans of Swing: Dm C Bb A7 → Dm, not C).
  if (keySigRaw === 0 && keyTypeRaw === 0 &&
      typeof window !== 'undefined' && window.ChordTheory &&
      typeof window.ChordTheory.inferKeyFromChords === 'function') {
    var keyChords = [];
    for (var kmi = 0; kmi < measures.length; kmi++) {
      var kbc = measures[kmi].barContent;
      if (!kbc || kbc === '%' || kbc === 'N.C.') continue;
      var kparts = kbc.split(/\s+/);
      for (var kpi = 0; kpi < kparts.length; kpi++) {
        if (/^[A-G]/.test(kparts[kpi])) keyChords.push(kparts[kpi]);
      }
    }
    if (keyChords.length >= 4) {
      var inferredKey = window.ChordTheory.inferKeyFromChords(keyChords);
      if (inferredKey) keyStr = inferredKey;
    }
  }

  if (title) lines.push('Title: ' + title);
  if (artist) lines.push('Composer: ' + artist);
  lines.push('Key: ' + keyStr);
  lines.push('Time: ' + timeStr);
  // AlphaTab reports fractional BPMs for some GP8 files (148.999) — round.
  if (tempo > 0) lines.push('Tempo: ' + Math.round(tempo));
  lines.push('');

  // ── Per-section output ────────────────────────────────────────────────────

  for (var secIdx = 0; secIdx < sections.length; secIdx++) {
    var sec = sections[secIdx];
    lines.push(': ' + sec.label);

    // ── Repeat-aware bar-content rows ──────────────────────────────────────
    // Rows break at barsPerRow, at repeat-start boundaries, and after repeat-end
    // bars so that |: and :| never share a line ambiguously.
    var secMeasures = sec.measures;
    var rowGroups = [];
    var curRowGrp = [];
    for (var rmi = 0; rmi < secMeasures.length; rmi++) {
      var rm = secMeasures[rmi];
      if (rm.repeatStart && curRowGrp.length > 0) {
        rowGroups.push(curRowGrp);
        curRowGrp = [];
      }
      curRowGrp.push(rm);
      if (rm.repeatEnd || curRowGrp.length >= barsPerRow) {
        rowGroups.push(curRowGrp);
        curRowGrp = [];
      }
    }
    if (curRowGrp.length > 0) rowGroups.push(curRowGrp);

    for (var rgi = 0; rgi < rowGroups.length; rgi++) {
      var rg = rowGroups[rgi];
      var rowParts = [];
      for (var rpi = 0; rpi < rg.length; rpi++) {
        var rm2 = rg[rpi];
        var leftBar = rm2.repeatStart ? '|:' : '|';
        // Volta ending prefix: "1. " or "2. " (CSMPN token before the chord)
        var voltaPfx = (rm2.alternateEndings & 1) ? '1. ' :
                       (rm2.alternateEndings & 2) ? '2. ' : '';
        rowParts.push(leftBar + ' ' + voltaPfx + rm2.barContent);
      }
      var lastRM = rg[rg.length - 1];
      var trailingBar = lastRM.repeatEnd ? ' :|' : ' |';
      lines.push(rowParts.join(' ') + trailingBar);
    }

    // Lyric lines — collect from each bar, emit as '; text' CSMPN lines.
    // Join consecutive non-empty bar lyrics into flowing lines (one ; line
    // per phrase), breaking on empty-lyric bars.
    var lyricPhrase = '';
    for (var lmi = 0; lmi < secMeasures.length; lmi++) {
      var lt = secMeasures[lmi].lyricText;
      if (lt) {
        if (lyricPhrase) {
          if (lyricPhrase.charAt(lyricPhrase.length - 1) === '-') {
            lyricPhrase = lyricPhrase.slice(0, -1) + lt;
          } else {
            lyricPhrase += ' ' + lt;
          }
        } else {
          lyricPhrase = lt;
        }
      } else if (lyricPhrase) {
        lines.push('; ' + lyricPhrase);
        lyricPhrase = '';
      }
    }
    if (lyricPhrase) lines.push('; ' + lyricPhrase);

    // {tab} voicing block — collect unique chords used in this section
    if (includeTab) {
      var tabLines = [];
      var seenInSec = Object.create(null);
      for (var mi3 = 0; mi3 < secMeasures.length; mi3++) {
        var bc = secMeasures[mi3].barContent;
        if (bc === '%' || bc === 'N.C.') continue;
        var chords = bc.split(/\s+/);
        for (var ci = 0; ci < chords.length; ci++) {
          var ch = chords[ci];
          if (ch && voicings[ch] && !seenInSec[ch]) {
            seenInSec[ch] = true;
            tabLines.push('  ' + ch + ': ' + voicings[ch]);
          }
        }
      }
      if (tabLines.length > 0) {
        lines.push('{tab');
        for (var ti = 0; ti < tabLines.length; ti++) lines.push(tabLines[ti]);
        lines.push('}');
      }
    }

    // {hybrid} block — one barN: entry per measure
    if (includeHybrid) {
      var hybridBodyLines = [];
      for (var mi4 = 0; mi4 < secMeasures.length; mi4++) {
        var hl = secMeasures[mi4].hybridLine;
        if (hl) {
          hybridBodyLines.push('  bar' + (mi4 + 1) + ': ' + hl);
        }
      }
      if (hybridBodyLines.length > 0) {
        lines.push('{hybrid');
        for (var hi = 0; hi < hybridBodyLines.length; hi++) lines.push(hybridBodyLines[hi]);
        lines.push('}');
      }
    }

    lines.push('');
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ── Tab view ink ──────────────────────────────────────────────────────────────

/* AlphaTab has fixed colours: black notes, pale grey string lines (2.5:1 on white),
   red bar numbers. On the Stage theme's dark paper the notes vanished, and red means
   an error in this family. Desk = on --paper white, Stage = on --paper #22222b.
   Paper is always Desk: api.print() copies the settings on screen, so pass it these. */
var _TAB_INK = {
  desk: {
    staffLineColor: '#857f70',
    barSeparatorColor: '#20201c',
    barNumberColor: '#6c6656',
    mainGlyphColor: '#000000',
    secondaryGlyphColor: '#5c574b',
    scoreInfoColor: '#000000',
  },
  stage: {
    staffLineColor: '#83838f',
    barSeparatorColor: '#c9c3b6',
    barNumberColor: '#9aa0a6',
    mainGlyphColor: '#efe9dc',
    secondaryGlyphColor: '#b5afa2',
    scoreInfoColor: '#efe9dc',
  },
};

/** The tab view's colours for a theme ('stage', anything else = Desk). */
function tabInk(theme) {
  return Object.assign({}, theme === 'stage' ? _TAB_INK.stage : _TAB_INK.desk);
}

/** Put a theme's ink on AlphaTab settings. A build without Color keeps its own colours. */
function _applyTabInk(at, settings, theme) {
  var Color = at && at.model && at.model.Color;
  var res = settings && settings.display && settings.display.resources;
  if (!res || !Color || typeof Color.fromJson !== 'function') return;
  var ink = tabInk(theme);
  Object.keys(ink).forEach(function (k) {
    res[k] = Color.fromJson(ink[k]);
  });
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Convert Guitar Pro file bytes to CSMPN text.
 * Lazily loads AlphaTab from CDN on first call.
 *
 * @param {Uint8Array|ArrayBuffer} input   Raw GP file bytes
 * @param {object}                 [opts]  Options passed to _buildCsmpnFromScore
 * @returns {Promise<string>}              CSMPN text
 */
async function importGuitarProToCSMPN(input, opts) {
  var bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  var fmt = _describeGpFormat(bytes);
  if (fmt.kind === 'empty') {
    throw new Error(
      'The selected file arrived empty (0 bytes), so there is nothing to import. ' +
        'The file has probably not downloaded to this device yet — if it is in ' +
        'iCloud Drive, open it in the Files app first, then import it again.'
    );
  }
  var at = await _loadAlphaTab();
  var score;
  try {
    score = _loadScoreFromBytes(at, bytes);
  } catch (parseErr) {
    var reason = (parseErr && parseErr.message) || String(parseErr);
    if (fmt.kind === 'unknown' || fmt.kind === 'zip') {
      throw new Error(
        'This does not look like a Guitar Pro file (' +
          fmt.label +
          ', ' +
          bytes.length +
          ' bytes). It may be a partial download or a renamed non-GP file — ' +
          're-download it, or export it from Guitar Pro again as .gp or .gp5. [' +
          reason +
          ']'
      );
    }
    throw new Error(
      'This ' +
        fmt.label +
        ' file could not be read — the data may be incomplete (' +
        bytes.length +
        ' bytes received). If it is stored in iCloud Drive, open it in the Files app ' +
        'so it fully downloads, then import it again. [' +
        reason +
        ']'
    );
  }
  return _buildCsmpnFromScore(score, opts || {});
}

// Expose on window for index.html
if (typeof window !== 'undefined') {
  window.importGuitarProToCSMPN = importGuitarProToCSMPN;
  window.tabInk = tabInk;

  /**
   * Render GP / Power Tab notation into a DOM container using AlphaTab's
   * native rendering engine.  Returns a Promise<AlphaTabApi>.
   *
   * opts:
   *   staveProfile  1=ScoreTab (default), 2=Score, 3=Tab
   *   layoutMode    0=Page (default), 1=Horizontal
   *   theme         'stage' = light ink for the dark paper, else black on white
   */
  // Toggle AlphaTab's section-marker (rehearsal) engraving. Defensive across builds:
  // `notation.elements` is a Map keyed by the NotationElement enum, and the enum member
  // name is stable (EffectMarker). No-op if either is unavailable.
  function _setMarkerVisibility(at, settings, visible) {
    try {
      var el = settings && settings.notation && settings.notation.elements;
      var NE = at && (at.NotationElement || (at.model && at.model.NotationElement));
      if (!el || !NE || NE.EffectMarker === undefined || typeof el.set !== 'function') return;
      el.set(NE.EffectMarker, !!visible);
    } catch (_e) { /* leave AlphaTab defaults in place */ }
  }

  // Build a wired AlphaTabApi (shared by the GP-bytes and AlphaTex render paths).
  async function _buildGpApi(container, o) {
    var at = await _loadAlphaTab();

    // Build settings — handle varied API shapes across AlphaTab builds
    var settings;
    if      (at.Settings)               settings = new at.Settings();
    else if (at.model && at.model.Settings) settings = new at.model.Settings();
    else                                settings = {};

    if (settings.core) {
      // Disable workers — required for inline use without a separate worker file
      settings.core.useWorkers = false;
      // Point font + script to the CDN so SMuFL fonts load correctly on iOS
      settings.core.fontDirectory =
        'https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.8.1/dist/font/';
      settings.core.scriptFile = _GP_AT_CDN;
    }

    _applyTabInk(at, settings, o.theme);

    if (settings.display) {
      settings.display.staveProfile = o.staveProfile !== undefined ? o.staveProfile : 1;
      settings.display.layoutMode   = o.layoutMode   !== undefined ? o.layoutMode   : 0;
    }

    // AlphaTab draws section markers (Intro / Verse / Chorus …) at the top-left of
    // each system, directly over the first bar's chord symbol and bar number — so a
    // section start hides its own first chord. Hide the markers unless the caller
    // explicitly asks for them (the section structure is always shown in the main
    // editor / slash view). `notation.elements` is a Map keyed by NotationElement.
    _setMarkerVisibility(at, settings, !!o.showSections);

    var Api = at.AlphaTabApi || (at.model && at.model.AlphaTabApi);
    if (!Api) throw new Error('AlphaTabApi not found in this AlphaTab build — try refreshing.');

    var api  = new Api(container, settings);

    // AlphaTab reports load/parse failures through its `error` event rather than
    // by throwing — without this wiring an unsupported file (or a render glitch)
    // shows as a silent blank box. Surface those events to the caller.
    function _wire(evt, cb) { if (evt && typeof evt.on === 'function') evt.on(cb); }
    if (typeof o.onError === 'function') {
      _wire(api.error, function (e) {
        o.onError((e && (e.message || e.reason || e)) || 'Unknown notation error');
      });
    }
    _wire(api.scoreLoaded, function (score) {
      // Collect every track name so the caller can offer an instrument picker.
      var trackList = [];
      if (score && score.tracks) {
        for (var i = 0; i < score.tracks.length; i++) {
          var t = score.tracks[i];
          trackList.push(t && t.name ? t.name : 'Track ' + (i + 1));
        }
      }
      if (trackList.length === 0 && typeof o.onError === 'function') {
        o.onError('The file parsed but contains no playable tracks.');
      } else if (typeof o.onInfo === 'function') {
        o.onInfo('loaded', {
          tracks: trackList.length,
          trackList: trackList,
          title: score && score.title,
        });
      }
      // Render a non-default track when one was requested (e.g. restoring the
      // selected instrument after a stave-profile change).
      if (
        typeof o.trackIndex === 'number' &&
        o.trackIndex > 0 &&
        score &&
        score.tracks &&
        score.tracks[o.trackIndex] &&
        typeof api.renderTracks === 'function'
      ) {
        try { api.renderTracks([score.tracks[o.trackIndex]]); } catch (_e) {}
      }
    });
    if (typeof o.onInfo === 'function') {
      _wire(api.renderFinished, function () { o.onInfo('rendered', {}); });
    }
    return api;
  }

  // Defeat the display:none -> display:block width race: when the panel was
  // just made visible, AlphaTab's initial layout can measure width 0 and draw
  // nothing. Re-render once after layout settles (a no-op if the first worked).
  function _nudgeRender(api) {
    if (typeof api.render === 'function') {
      setTimeout(function () { try { api.render(); } catch (_e) {} }, 200);
    }
  }

  window.renderGpNotation = async function renderGpNotation(container, bytes, opts) {
    var o = opts || {};
    var api = await _buildGpApi(container, o);
    var data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    api.load(data);
    _nudgeRender(api);
    return api;
  };

  /**
   * Render an AlphaTex string into a container via AlphaTab's native engine.
   * Used by the Power Tab importer, which converts .ptb → AlphaTex (AlphaTab has
   * no Power Tab importer of its own). Same options/event wiring as
   * renderGpNotation. Returns a Promise<AlphaTabApi>.
   */
  window.renderAlphaTex = async function renderAlphaTex(container, tex, opts) {
    var o = opts || {};
    var api = await _buildGpApi(container, o);
    if (typeof api.tex !== 'function') {
      throw new Error('This AlphaTab build does not expose tex() — cannot render Power Tab.');
    }
    api.tex(String(tex || ''));
    _nudgeRender(api);
    return api;
  };

  /**
   * Print selected instrument tracks from an already-rendered score, without
   * disturbing the on-screen view. Modeled on AlphaTab's own print() (a print
   * popup + fresh AlphaTabApi), extended to choose tracks and layout:
   *   mode 'combined' → one render with all selected tracks (stacked score)
   *   mode 'separate' → one render per track, page-break between (parts)
   *
   * @param {object} api          the live AlphaTabApi (has .score)
   * @param {number[]} trackIndices indices into api.score.tracks
   * @param {'combined'|'separate'} mode
   * @param {{staveProfile?:number}} [opts]
   * @returns {boolean} false if it could not start (no score / popup blocked)
   */
  window.printGpTracks = function printGpTracks(api, trackIndices, mode, opts) {
    var o = opts || {};
    var at = window.alphaTab;
    if (!at || !api || !api.score) return false;
    var score = api.score;
    var tracks = score.tracks || [];
    var indices = (trackIndices || []).filter(function (i) {
      return tracks[i];
    });
    if (indices.length === 0) return false;

    // Match the engraving width to the chosen sheet so it prints 1:1 (no OS
    // downscaling) and the print dialog pre-selects the right paper size.
    var PAPER = {
      A3: { width: '297mm', css: 'A3' },
      A4: { width: '210mm', css: 'A4' },
      Letter: { width: '216mm', css: 'letter' },
    };
    var paper = PAPER[o.paperSize] || PAPER.A3;

    var preview = window.open('', '', 'width=0,height=0');
    if (!preview) return false; // popup blocked

    preview.document.write(
      '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
        '@page{size:' + paper.css + ';margin:10mm;}' +
        'body{margin:0;}' +
        '.at-surface{width:auto !important;height:auto !important;}' +
        '.at-surface > div{position:relative !important;left:auto !important;top:auto !important;break-inside:avoid;}' +
        '.gptrk{break-after:page;page-break-after:always;}' +
        '.gptrk:last-child{break-after:auto;page-break-after:auto;}' +
        '.gptrk-title{font:bold 15px sans-serif;margin:6px 0 2px;}' +
        '</style></head><body></body></html>'
    );
    preview.document.title =
      score.title && score.artist
        ? score.title + ' - ' + score.artist
        : score.title || 'Score';

    function makeSettings() {
      var s = at.Settings ? new at.Settings() : new at.model.Settings();
      if (s.core) {
        s.core.useWorkers = false;
        s.core.enableLazyLoading = false;
        s.core.fontDirectory = _GP_FONT_CDN;
        s.core.scriptFile = _GP_AT_CDN;
      }
      if (s.display) {
        s.display.staveProfile = o.staveProfile !== undefined ? o.staveProfile : 1;
        s.display.layoutMode = 0;
        s.display.scale = 0.8;
        s.display.stretchForce = 0.8;
      }
      _applyTabInk(at, s, 'desk'); // paper is white in every theme
      // Mirror the on-screen setting: hide overlapping section markers unless asked.
      _setMarkerVisibility(at, s, !!o.showSections);
      if (s.player) {
        try {
          s.player.enablePlayer = false;
          s.player.enableCursor = false;
        } catch (_e) {}
      }
      return s;
    }

    var Api = at.AlphaTabApi || (at.model && at.model.AlphaTabApi);
    if (!Api) {
      try { preview.close(); } catch (_e) {}
      return false;
    }

    var apis = [];
    var pending = 0;
    var printed = false;
    function maybePrint() {
      if (printed) return;
      printed = true;
      try { preview.focus(); preview.print(); } catch (_e) {}
    }
    function onOneDone() {
      pending--;
      if (pending <= 0) setTimeout(maybePrint, 150);
    }
    function wireDone(a) {
      if (a.renderer && a.renderer.postRenderFinished && typeof a.renderer.postRenderFinished.on === 'function') {
        a.renderer.postRenderFinished.on(onOneDone);
      } else if (a.renderFinished && typeof a.renderFinished.on === 'function') {
        a.renderFinished.on(onOneDone);
      }
    }

    if (mode === 'combined') {
      pending = 1;
      var div = preview.document.createElement('div');
      div.style.width = paper.width;
      preview.document.body.appendChild(div);
      var a = new Api(div, makeSettings());
      apis.push(a);
      wireDone(a);
      a.renderScore(score, indices);
    } else {
      pending = indices.length;
      indices.forEach(function (idx) {
        var track = tracks[idx];
        var wrap = preview.document.createElement('div');
        wrap.className = 'gptrk';
        var title = preview.document.createElement('div');
        title.className = 'gptrk-title';
        title.textContent = track && track.name ? track.name : 'Track ' + (idx + 1);
        var d = preview.document.createElement('div');
        d.style.width = paper.width;
        wrap.appendChild(title);
        wrap.appendChild(d);
        preview.document.body.appendChild(wrap);
        var ai = new Api(d, makeSettings());
        apis.push(ai);
        wireDone(ai);
        ai.renderScore(score, [idx]);
      });
    }

    // Safety net: if a render event never fires, print anyway after a delay.
    setTimeout(maybePrint, 6000);
    preview.onunload = function () {
      apis.forEach(function (a) {
        try { a.destroy(); } catch (_e) {}
      });
    };
    return true;
  };
}

// Expose pure helpers for Node.js vm.runInContext tests
// (The vm context will see these as globals since the script runs in context scope)
var _GP_TEST_EXPORTS = {
  tabInk: tabInk,
  _applyTabInk: _applyTabInk,
  _describeGpFormat: _describeGpFormat,
  importGuitarProToCSMPN: importGuitarProToCSMPN,
  _gpKeyToStr: _gpKeyToStr,
  _fretsToChordName: _fretsToChordName,
  _harvestBarPcs: _harvestBarPcs,
  _recognizeChordFromPcs: _recognizeChordFromPcs,
  _buildCsmpnFromScore: _buildCsmpnFromScore,
  _extractVoicing: _extractVoicing,
  _cumQToHybridPos: _cumQToHybridPos,
  _gpDurToQuarters: _gpDurToQuarters,
  _gpDurToLetter: _gpDurToLetter,
  _normalizeGpChordName: _normalizeGpChordName,
  _findLyricsStaff: _findLyricsStaff,
  _collectBarLyrics: _collectBarLyrics,
};

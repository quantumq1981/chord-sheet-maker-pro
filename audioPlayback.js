/**
 * audioPlayback.js — "hear your chart" (browser global + window.AudioPlayback).
 *
 * Turns the current chart into sound using the SAME parsed model the renderer uses
 * (parseHybridChartFromCSMPN), so audio matches the page: it plays the chord changes
 * in time, and where a {hybrid} rhythm block exists it plays the notated hits.
 *
 * Sound is a built-in Web Audio synth — 100% offline, zero downloads, no CSP/network
 * changes (works in iOS Safari / stage use).
 *
 * The pure functions (chordToMidi, buildSchedule) take no DOM/audio and are unit-tested;
 * the AudioPlayer runtime is the only browser-only part.
 */
(function () {
  // ── Chord → pitches ───────────────────────────────────────────────────────
  var LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  function noteNameToPc(name) {
    if (!name) return null;
    var m = /^([A-Ga-g])([b#♭♯]?)/.exec(name.trim());
    if (!m) return null;
    var pc = LETTER_PC[m[1].toUpperCase()];
    if (pc === undefined) return null;
    var acc = m[2];
    if (acc === '#' || acc === '♯') pc += 1;
    else if (acc === 'b' || acc === '♭') pc -= 1;
    return ((pc % 12) + 12) % 12;
  }

  // Raw quality string → semitone intervals above the root (always includes a fifth).
  // Good-enough voicings for hearing the harmony, not a theory engine.
  function qualityIntervals(qRaw) {
    /*
     * The shared table first. chordTheory.js already holds correct intervals
     * for the whole common palette — 6/9, add9, 7sus4, 7b9, 7#9 — and this
     * function's own structural parser got every one of them wrong (add9 and
     * 6/9 gained a ♭7 they do not have; the sus and the altered 9ths were
     * flattened to a plain dominant 9). Reading the table means a chord added
     * there improves playback for free, instead of drifting from it.
     *
     * The structural parser below still runs for anything the table lacks
     * (11ths, 13ths, odd spellings), so nothing that used to sound goes quiet.
     */
    var ct = typeof window !== 'undefined' && window.ChordTheory;
    if (ct && typeof ct.soundingIntervalsForSuffix === 'function') {
      var heard = ct.soundingIntervalsForSuffix(qRaw);
      if (heard) return heard;
    }
    if (ct && typeof ct.intervalsForSuffix === 'function') {
      var known = ct.intervalsForSuffix(qRaw);
      if (known) return known;
    }

    var q = String(qRaw || '')
      .replace(/[♭]/g, 'b')
      .replace(/[♯]/g, '#')
      .replace(/△|Δ|△/g, 'maj7')
      .replace(/°|º/g, 'dim')
      .replace(/ø|Ø/g, 'm7b5')
      .toLowerCase()
      .trim();

    // Half-diminished
    if (/^m7b5|^min7b5|^m7-5|^-7b5/.test(q)) return [0, 3, 6, 10];

    var third, fifth;
    var seventh = null;
    var extra = [];

    if (/^dim|^o(?!ne)/.test(q)) {
      third = 3;
      fifth = 6;
      if (/dim7|o7/.test(q))
        seventh = 9; // diminished 7th
      else if (/7/.test(q)) seventh = 10;
    } else if (/^aug|^\+/.test(q)) {
      third = 4;
      fifth = 8;
      if (/7/.test(q)) seventh = 10;
    } else if (/^sus2/.test(q)) {
      third = 2;
      fifth = 7;
    } else if (/^sus/.test(q)) {
      third = 5; // sus4
      fifth = 7;
    } else if (/^(m|min|-)(?!a)/.test(q)) {
      third = 3; // minor (but not "maj")
      fifth = 7;
    } else {
      third = 4; // major triad default
      fifth = 7;
    }

    if (seventh === null) {
      if (
        /maj7|maj9|maj11|maj13|ma7|m7\b/.test(q) === false &&
        /(^|[^a-z])maj/.test(q) &&
        /7|9|11|13/.test(q)
      )
        seventh = 11;
      else if (/maj7|ma7|maj9|maj13/.test(q)) seventh = 11;
      else if (/7|9|11|13/.test(q)) seventh = 10;
    }

    // 6th chords (C6, m6) — but not when it's really a 7/9/11/13
    if (/(^|[^0-9])6/.test(q) && !/7|9|11|13/.test(q)) extra.push(9);
    // A touch of color for extended chords
    if (/9|11|13/.test(q)) extra.push(14);

    var ivals = [0, third, fifth];
    if (seventh !== null) ivals.push(seventh);
    for (var i = 0; i < extra.length; i++) ivals.push(extra[i]);
    // unique + sorted
    var seen = {};
    var out = [];
    for (var j = 0; j < ivals.length; j++) {
      if (!seen[ivals[j]]) {
        seen[ivals[j]] = 1;
        out.push(ivals[j]);
      }
    }
    out.sort(function (a, b) {
      return a - b;
    });
    return out;
  }

  // Chord token → array of MIDI note numbers (a bass note + the voicing). Returns
  // [] for tokens with no playable root (e.g. "%", "N.C.", rests).
  function chordToMidi(token, rootMidiBase) {
    /*
     * Splitting is shared with the notation path (chordTheory.splitChordToken)
     * because the hard case is the same in both: a `/` can mean a slash bass OR
     * be part of the quality, as in 6/9. Treating `/9` as a bass made the whole
     * token fail to parse, so every 6/9 chord played silence.
     */
    var ct = typeof window !== 'undefined' && window.ChordTheory;
    var parts = ct && typeof ct.splitChordToken === 'function' ? ct.splitChordToken(token) : null;
    if (!parts) {
      // Fallback for a page that somehow loaded without chordTheory.js: the
      // old shape, minus the 6/9 case it could never handle anyway.
      var raw = String(token || '')
        .replace(/[!~]+$/, '')
        .trim();
      if (!raw || raw === '%' || /^n\.?c\.?$/i.test(raw)) return [];
      var mm = /^([A-G][b#♭♯]?)([^/]*?)(?:\/([A-G][b#♭♯]?))?$/.exec(raw);
      if (!mm) return [];
      parts = { root: mm[1], suffix: mm[2], bass: mm[3] || null };
    }
    var rootPc = noteNameToPc(parts.root);
    if (rootPc === null) return [];
    var intervals = qualityIntervals(parts.suffix);
    var base = (rootMidiBase || 48) + rootPc; // root near C3..B3
    var notes = intervals.map(function (iv) {
      return base + iv;
    });
    // Bass: slash bass an octave below, else the root an octave below the voicing.
    var bassPc = parts.bass ? noteNameToPc(parts.bass) : rootPc;
    var bassMidi = 36 + (bassPc === null ? rootPc : bassPc);
    notes.unshift(bassMidi);
    return notes;
  }

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  /*
   * PLAYBACK REGISTER. chordToMidi above is the theory view (bass an octave
   * under a root-position voicing in C2..B3) and its tests pin that. It is the
   * wrong register to PLAY on a phone: measured on the old synth, 92 % of the
   * output's energy sat below 300 Hz, which a phone speaker barely reproduces,
   * so a chart came out as a quiet hum with no audible attack. voiceChord moves
   * the same pitch classes to where a guitar or keys player comps:
   *   comp — root placed in F3..E4 (MIDI 53..64), so the voicing spans roughly
   *          175 Hz..1 kHz fundamentals, the band small speakers do reproduce;
   *          with 5+ tones the root is dropped (the bass already plays it) and
   *          then a perfect 5th, keeping at most four notes — a rootless comp
   *          voicing instead of a cluster.
   *   bass — the slash bass, else the root, in E2..Eb3 (MIDI 40..51), the
   *          bottom octave of a bass guitar's practical range.
   * Returns null for tokens with no playable root ("%", "N.C.", rests).
   */
  var COMP_LOW = 53; // F3
  var BASS_LOW = 40; // E2
  function voiceChord(token) {
    var full = chordToMidi(token);
    if (!full.length) return null;
    var bassPc = ((full[0] % 12) + 12) % 12;
    var rootMidi = full[1];
    var rootPc = ((rootMidi % 12) + 12) % 12;
    var intervals = [];
    for (var i = 1; i < full.length; i++) intervals.push(full[i] - rootMidi);
    if (intervals.length >= 5)
      intervals = intervals.filter(function (iv) {
        return iv !== 0;
      });
    if (intervals.length >= 5)
      intervals = intervals.filter(function (iv) {
        return iv !== 7;
      });
    var root = COMP_LOW + ((rootPc - (COMP_LOW % 12) + 12) % 12);
    var comp = intervals.map(function (iv) {
      return root + iv;
    });
    var bass = BASS_LOW + ((bassPc - (BASS_LOW % 12) + 12) % 12);
    // The chord's own fifth (b5 in dim/m7b5, #5 in aug), for a root–fifth bass line.
    var fifthIv = 7;
    for (var j = 0; j < intervals.length; j++) {
      var iv = ((intervals[j] % 12) + 12) % 12;
      if (iv === 6 || iv === 7 || iv === 8) {
        fifthIv = iv;
        if (iv === 7) break;
      }
    }
    var fifthPc = (rootPc + fifthIv) % 12;
    var fifth = BASS_LOW + ((fifthPc - (BASS_LOW % 12) + 12) % 12);
    return { comp: comp, bass: bass, fifth: fifth, rootPc: rootPc, bassPc: bassPc };
  }

  // ── Timing ────────────────────────────────────────────────────────────────
  // Quarter-units per bar: simple = num*(4/den); compound (×/8) stays num*4/den
  // too (12/8 → 6, 6/8 → 3, 9/8 → 4.5), matching the renderer's bar capacity.
  function meterQuarterUnits(time) {
    var mm = /^(\d+)\/(\d+)$/.exec(time || '4/4');
    if (!mm) return 4;
    return (parseInt(mm[1], 10) * 4) / parseInt(mm[2], 10);
  }
  function meterNumerator(time) {
    var mm = /^(\d+)\/(\d+)$/.exec(time || '4/4');
    return mm ? parseInt(mm[1], 10) : 4;
  }
  // Felt pulses per bar (Real-Book convention): compound meters collapse to
  // dotted-quarter beats (12/8→4, 9/8→3, 6/8→2), simple meters use the numerator.
  // A tuplet note sounds normal/N of its written value (triplet half = 2/3 of a half).
  function soundingBeats(e) {
    var b = e && e.beats ? e.beats : 0;
    var n = e && e.tuplet > 1 ? e.tuplet : 0;
    if (!n) return b;
    var normal = 1;
    while (normal * 2 <= n) normal *= 2;
    return (b * normal) / n;
  }
  function pulseCount(time) {
    var mm = /^(\d+)\/(\d+)$/.exec(time || '4/4');
    if (!mm) return 4;
    var num = parseInt(mm[1], 10);
    var den = parseInt(mm[2], 10);
    if (den === 8 && num % 3 === 0 && num >= 6) return num / 3;
    return num;
  }
  function isCompound(time) {
    var mm = /^(\d+)\/(\d+)$/.exec(time || '');
    return (
      !!mm && parseInt(mm[2], 10) === 8 && parseInt(mm[1], 10) % 3 === 0 && parseInt(mm[1], 10) >= 6
    );
  }

  function clampTempo(t) {
    t = parseInt(t, 10);
    if (!t || isNaN(t)) return 100;
    return Math.max(30, Math.min(300, t));
  }

  // The tempo in force at a 1-based bar of a tempo map ([{ bar, bpm }], sorted): the last entry at
  // or before it; before the first entry, the first entry's tempo; no map → `fallback`.
  function tempoAtBar(map, bar, fallback) {
    if (!map || !map.length) return fallback;
    var t = map[0].bpm;
    for (var i = 0; i < map.length && map[i].bar <= bar; i++) t = map[i].bpm;
    return t;
  }

  // Build a flat playback schedule from chart source. Uses the global
  // parseHybridChartFromCSMPN (same model as the renderer); a parse fn can be
  // injected via opts.parse for tests. Returns { tempo, duration, strikes }.
  function buildSchedule(source, opts) {
    opts = opts || {};
    var parse =
      opts.parse ||
      (typeof window !== 'undefined' && window.parseHybridChartFromCSMPN) ||
      (typeof parseHybridChartFromCSMPN !== 'undefined' ? parseHybridChartFromCSMPN : null);
    var hy = parse ? parse(source || '') : null;
    if (!hy || !Array.isArray(hy.sections)) return { tempo: 100, duration: 0, strikes: [] };

    var bpm = clampTempo(hy.tempo);
    var spq = 60 / bpm; // seconds per quarter-unit
    // A chart decoded from a recording can carry a tempo map (`Tempo Map:` header → hy.tempoMap,
    // [{ bar, bpm }]): the bar lines follow the performance, so each bar plays at its own tempo.
    var tmap = Array.isArray(hy.tempoMap) && hy.tempoMap.length ? hy.tempoMap : null;
    var barNo = 0;
    var time = hy.time || '4/4';
    var quPerBar = meterQuarterUnits(time);
    var quPerPos = quPerBar / meterNumerator(time);
    var barDur = quPerBar * spq;

    // Default-groove feel: comp the chord on each beat pulse + a softer swung
    // off-beat, so a plain chart flows instead of holding one chord per bar.
    var pulses = pulseCount(time);
    var pulseQu = quPerBar / pulses;
    var compound = isCompound(time);
    var styleSwing = /swing|shuffle|blues|jazz|boogie/i.test(hy.style || '');
    var swing = compound || styleSwing;
    var offFrac = swing ? 0.66 : 0.5; // where the off-beat lands within the beat

    var strikes = [];
    var bass = []; // { t, dur, midi, vel } — one bass note at a time (root, fifth, slash bass)
    var hats = []; // { t, vel } — the pulse, so the groove is heard even under sustained chords
    var barStarts = []; // seconds at which each bar starts, in chart order (Phase 6 bar highlight)
    var t = 0;
    var lastChords = [];

    // A bass note lasts until the next one starts (legato, a hair short so
    // repeated notes re-articulate); the last one rings to the end of its bar.
    function pushBass(at, midi, vel) {
      if (bass.length) {
        var prev = bass[bass.length - 1];
        if (!prev.dur) prev.dur = Math.max(0.08, (at - prev.t) * 0.92); // kept if a rest bar already ended it
      }
      bass.push({ t: at, dur: 0, midi: midi, vel: vel });
    }
    function closeBass(at) {
      if (!bass.length) return;
      var prev = bass[bass.length - 1];
      if (!prev.dur) prev.dur = Math.max(0.08, (at - prev.t) * 0.92);
    }

    function splitChords(token) {
      return String(token || '')
        .replace(/[!~x]+$/, '')
        .split('_')
        .map(function (s) {
          return s.trim();
        })
        .filter(Boolean);
    }

    for (var si = 0; si < hy.sections.length; si++) {
      var bars = hy.sections[si].bars || [];
      for (var bi = 0; bi < bars.length; bi++) {
        var bar = bars[bi];
        barNo++;
        // Each bar in its own meter (a mid-song change: the bar model carries bar.timeSig, sticky).
        var bt = bar.timeSig || time;
        quPerBar = meterQuarterUnits(bt);
        quPerPos = quPerBar / meterNumerator(bt);
        pulses = pulseCount(bt);
        pulseQu = quPerBar / pulses;
        compound = isCompound(bt);
        swing = compound || styleSwing;
        offFrac = swing ? 0.66 : 0.5;
        barDur = quPerBar * spq;
        if (tmap) {
          // fractional on purpose: a tempo map's 117.6 rounded to 117 drifts off the recording
          spq = 60 / Math.max(30, Math.min(300, +tempoAtBar(tmap, barNo, bpm) || bpm));
          barDur = quPerBar * spq;
        }
        barStarts.push(t);
        var chords = splitChords(bar.chordToken);
        if ((!chords.length || (chords.length === 1 && chords[0] === '%')) && lastChords.length)
          chords = lastChords; // repeat-bar / blank → hold the previous chord
        if (chords.length && chords[0] !== '%') lastChords = chords;

        var events = (bar.events || []).filter(function (e) {
          return e && e.type !== 'rest';
        });

        var bassAtBarStart = bass.length;
        // The pulse runs through every bar (rests and N.C. included: time keeps going).
        for (var hp = 0; hp < pulses; hp++) {
          hats.push({ t: t + hp * pulseQu * spq, vel: hp === 0 ? 0.8 : 0.6 });
          hats.push({ t: t + (hp + offFrac) * pulseQu * spq, vel: 0.35 });
        }

        if (events.length) {
          var lastBassTok = null;
          var named = null; // the last hit in this bar that named its chord: { tok, frac }
          for (var ei = 0; ei < events.length; ei++) {
            var e = events[ei];
            var offsetQu = (e.beat - 1) * quPerPos;
            var frac = quPerBar ? offsetQu / quPerBar : 0;
            // An unnamed hit keeps the chord a hit named since the bar's chord last
            // changed (`3:q(F) 4:q` → the 4 is F, not the bar's first chord).
            var segIdx = Math.min(chords.length - 1, Math.floor(frac * chords.length));
            var segStart = chords.length ? segIdx / chords.length : 0;
            var chTok =
              e.chord ||
              (named && named.frac >= segStart - 1e-9 ? named.tok : null) ||
              chords[segIdx] ||
              chords[0];
            if (e.chord) named = { tok: e.chord, frac: frac };
            var v = voiceChord(chTok);
            var at = t + offsetQu * spq;
            if (!v) {
              // A hit on N.C. (or anything unplayable) silences the bass there; the
              // next playable hit re-attacks it even if it is the same chord.
              closeBass(at);
              lastBassTok = null;
              continue;
            }
            strikes.push({
              t: at,
              dur: Math.max(0.09, (soundingBeats(e) || quPerPos) * spq),
              midi: v.comp,
              chord: chTok,
              accent: !!e.accent,
              muted: !!e.muted,
              vel: e.accent ? 1 : 0.82,
            });
            // Bass on the bar's first hit and on every chord change after it.
            if (ei === 0 || chTok !== lastBassTok)
              pushBass(at, v.bass, e.accent || ei === 0 ? 1 : 0.85);
            lastBassTok = chTok;
          }
        } else if (chords.length) {
          // No notated rhythm → default groove: a strum on each beat pulse plus a
          // softer, swung off-beat, picking up the chord active at that point.
          var chordAtFrac = function (frac) {
            return chords[Math.min(chords.length - 1, Math.floor(frac * chords.length))];
          };
          for (var p = 0; p < pulses; p++) {
            var beatQu = p * pulseQu;
            var onCh = chordAtFrac(quPerBar ? beatQu / quPerBar : 0);
            var onV = voiceChord(onCh);
            if (onV)
              strikes.push({
                t: t + beatQu * spq,
                dur: Math.max(0.12, pulseQu * offFrac * spq * 0.95),
                midi: onV.comp,
                chord: onCh,
                vel: p === 0 ? 1 : 0.8, // downbeat accent
              });
            var offQu = beatQu + pulseQu * offFrac;
            var offCh = chordAtFrac(quPerBar ? offQu / quPerBar : 0);
            var offV = voiceChord(offCh);
            if (offV)
              strikes.push({
                t: t + offQu * spq,
                dur: Math.max(0.1, pulseQu * (1 - offFrac) * spq * 0.95),
                midi: offV.comp,
                chord: offCh,
                vel: 0.5, // softer off-beat → groove, not a metronome
              });
          }
          // Bass: the root (or slash bass) where each chord starts; a chord that
          // lasts four pulses or more also gets its fifth halfway — the two-feel
          // a bass player defaults to (1 and 3 in 4/4, pulses 1 and 3 in 12/8).
          var segPulses = pulses / chords.length;
          for (var ci = 0; ci < chords.length; ci++) {
            var bv = voiceChord(chords[ci]);
            var segStartQu = (ci * quPerBar) / chords.length;
            if (!bv) {
              closeBass(t + segStartQu * spq); // an N.C. segment (`C_N.C.`) ends the bass where it starts
              continue;
            }
            pushBass(t + segStartQu * spq, bv.bass, ci === 0 ? 1 : 0.9);
            if (segPulses >= 4)
              pushBass(t + (segStartQu + (segPulses / 2) * pulseQu) * spq, bv.fifth, 0.8);
          }
        }
        // A bar with nothing playable (N.C., a rest bar) silences the bass at its bar line.
        if (bass.length === bassAtBarStart) closeBass(t);
        t += barDur;
      }
    }
    closeBass(t);
    return {
      tempo: bpm,
      duration: t,
      strikes: strikes,
      bass: bass,
      hats: hats,
      barStarts: barStarts,
    };
  }

  /** Index of the bar sounding at `sec` (the last bar start <= sec); -1 before
   *  the first bar or with no bars. Binary search: called every frame. */
  function barAt(barStarts, sec) {
    if (!Array.isArray(barStarts) || !barStarts.length || !(sec >= barStarts[0])) return -1;
    var lo = 0;
    var hi = barStarts.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (barStarts[mid] <= sec) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  // ── Web Audio runtime (browser only) ──────────────────────────────────────
  /*
   * How this is built, and why (measured against the player it replaced):
   *
   *  - LOOKAHEAD SCHEDULING. Nothing here is live, so latency is relaxed: a pump
   *    creates, every TICK ms, the notes due within the next LOOKAHEAD seconds
   *    on the audio clock ("A Tale of Two Clocks"). The old player created every
   *    voice up front against a clock read BEFORE that loop: 7,680 nodes for a
   *    120-bar chart, 0.55–0.84 s of main-thread work at 4–6× CPU throttling, so
   *    the first strikes were scheduled in the past and sounded together. Now at
   *    most ~1 s of notes exist at once, and a note the pump reaches too late
   *    (a throttled background tab) is skipped instead of piling up.
   *  - TIMBRE + REGISTER. The old voice was a triangle wave (harmonics fall at
   *    1/n²) in C2..B3: 92 % of its energy was below 300 Hz and its RMS was
   *    −35 dBFS, which a phone speaker plays as a faint hum with no attack. The
   *    comp is now a sawtooth (all harmonics) through a low-pass whose cutoff
   *    falls after the attack — a pluck — voiced in F3..F#5 (voiceChord); the
   *    bass is a filtered sawtooth in E2..Eb3 whose upper harmonics carry its
   *    pitch on speakers that cannot reproduce the fundamental; a noise hi-hat
   *    marks the pulse. Native OscillatorNodes are band-limited in Chromium and
   *    WebKit, and nothing here is nonlinear, so there is nothing to oversample.
   *  - GAIN STAGING. Per-part buses → a DynamicsCompressor used as a peak
   *    catcher → master. Target (measured with the offline render): peaks near
   *    −3 dBFS, RMS near −18 dBFS — the level of other audio on the device.
   *  - iOS SILENT SWITCH. Safari's default audio session type is "ambient",
   *    which the ring/silent switch mutes; playing sets navigator.audioSession
   *    .type = "playback" (where the API exists) and stop() restores it, so the
   *    tuner's microphone session is not left changed.
   */
  var MIX = { comp: 0.6, bass: 0.5, hat: 0.16, master: 1.5 };

  function createPlayer(opts) {
    opts = opts || {};
    var LOOKAHEAD = opts.lookahead != null ? opts.lookahead : 1.0; // seconds scheduled ahead
    var TICK = 200; // ms between pumps
    var LATE = 0.05; // a note this far past due is dropped, not started late
    var ctx = null;
    var buses = null;
    var noise = null;
    var live = []; // sources scheduled or sounding
    var pumpTimer = null;
    var endTimer = null;
    var playToken = 0; // bumped by stop()/new play() to cancel pending work
    var startedAt = null; // ctx time of the schedule's 0 s, once playing
    var prevSession = null;

    function claimSession() {
      try {
        var as = typeof navigator !== 'undefined' && navigator.audioSession;
        if (as && as.type !== 'playback') {
          prevSession = as.type;
          as.type = 'playback';
        }
      } catch (_e) {
        /* best effort */
      }
    }
    function releaseSession() {
      try {
        var as = typeof navigator !== 'undefined' && navigator.audioSession;
        if (as && prevSession != null) as.type = prevSession;
      } catch (_e) {
        /* best effort */
      }
      prevSession = null;
    }

    function ensureCtx() {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        var master = ctx.createGain();
        master.gain.value = MIX.master;
        var limit = ctx.createDynamicsCompressor();
        limit.threshold.value = -9;
        limit.knee.value = 6;
        limit.ratio.value = 10;
        limit.attack.value = 0.003;
        limit.release.value = 0.15;
        limit.connect(master);
        master.connect(ctx.destination);
        buses = {};
        ['comp', 'bass', 'hat'].forEach(function (k) {
          var g = ctx.createGain();
          g.gain.value = MIX[k];
          g.connect(limit);
          buses[k] = g;
        });
        // One second of white noise, shared by every hi-hat hit.
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var nd = noise.getChannelData(0);
        var seed = 22222;
        for (var i = 0; i < nd.length; i++) {
          seed = (seed * 1103515245 + 12345) & 0x7fffffff; // deterministic LCG: the same hats every play
          nd[i] = seed / 0x3fffffff - 1;
        }
        // iOS Safari unlock: starting a 1-sample silent buffer from inside the
        // user gesture is what actually lets the context produce output —
        // resume() on its own is unreliable on iOS.
        try {
          var b = ctx.createBuffer(1, 1, 22050);
          var s = ctx.createBufferSource();
          s.buffer = b;
          s.connect(ctx.destination);
          if (s.start) s.start(0);
          else if (s.noteOn) s.noteOn(0);
        } catch (_e) {
          /* unlock best-effort */
        }
      }
      if (ctx.state === 'suspended' && ctx.resume) {
        try {
          ctx.resume();
        } catch (_e) {}
      }
      return ctx;
    }

    function track(src) {
      live.push(src);
      src.onended = function () {
        var i = live.indexOf(src);
        if (i >= 0) live.splice(i, 1);
      };
    }

    // Comp note: sawtooth → low-pass that closes after the attack (a pluck).
    function pluck(midi, at, dur, vel, muted) {
      var f = midiToFreq(midi);
      var osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 0.8;
      var top = Math.min(9000, f * (muted ? 4 : 14));
      var floor = Math.min(top, Math.max(600, f * 3));
      lp.frequency.setValueAtTime(top, at);
      lp.frequency.setTargetAtTime(floor, at + 0.004, muted ? 0.02 : 0.08);
      var g = ctx.createGain();
      var peak = 0.2 * vel;
      var len = muted ? Math.min(dur, 0.07) : dur;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(peak, at + 0.004);
      g.gain.setTargetAtTime(0, at + 0.004, 0.16); // the pluck's decay: −27 dB after 0.5 s
      g.gain.setTargetAtTime(0, at + len, 0.03); // release at the note's end
      osc.connect(lp);
      lp.connect(g);
      g.connect(buses.comp);
      osc.start(at);
      osc.stop(at + len + 0.25);
      track(osc);
    }

    // Bass note: sawtooth → low-pass. Its harmonics (2f..8f) carry the pitch on
    // a phone speaker that cannot play an 82 Hz fundamental.
    function bassNote(midi, at, dur, vel) {
      var f = midiToFreq(midi);
      var osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.1;
      lp.frequency.setValueAtTime(Math.min(2400, f * 16), at);
      lp.frequency.setTargetAtTime(Math.max(420, f * 6), at + 0.005, 0.12);
      var g = ctx.createGain();
      var peak = 0.32 * vel;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(peak, at + 0.006);
      g.gain.setTargetAtTime(peak * 0.25, at + 0.006, 0.3);
      g.gain.setTargetAtTime(0, at + dur, 0.04);
      osc.connect(lp);
      lp.connect(g);
      g.connect(buses.bass);
      osc.start(at);
      osc.stop(at + dur + 0.3);
      track(osc);
    }

    var hatN = 0;
    function hat(at, vel) {
      var src = ctx.createBufferSource();
      src.buffer = noise;
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7000;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.9 * vel, at);
      g.gain.setTargetAtTime(0, at + 0.002, 0.016);
      src.connect(hp);
      hp.connect(g);
      g.connect(buses.hat);
      var off = (hatN++ * 0.137) % 0.8;
      src.start(at, off, 0.15);
      track(src);
    }

    function fire(ev, t0) {
      var at = t0 + ev.t;
      if (at < ctx.currentTime - LATE) return; // reached too late: drop it
      if (ev.kind === 'hat') hat(at, ev.vel);
      else if (ev.kind === 'bass') bassNote(ev.midi, at, ev.dur, ev.vel);
      else {
        var strumStep = 0.012; // a downstroke: low string first
        for (var i = 0; i < ev.midi.length; i++)
          pluck(ev.midi[i], at + i * strumStep, ev.dur, ev.vel, ev.muted);
      }
    }

    function eventsOf(schedule) {
      var evs = [];
      (schedule.strikes || []).forEach(function (s) {
        evs.push({
          t: s.t,
          kind: 'comp',
          midi: s.midi,
          dur: s.dur,
          vel: s.vel == null ? (s.accent ? 1 : 0.8) : s.vel,
          muted: !!s.muted,
        });
      });
      (schedule.bass || []).forEach(function (b) {
        evs.push({ t: b.t, kind: 'bass', midi: b.midi, dur: b.dur, vel: b.vel });
      });
      if (opts.hats !== false)
        (schedule.hats || []).forEach(function (h) {
          evs.push({ t: h.t, kind: 'hat', vel: h.vel });
        });
      evs.sort(function (a, b) {
        return a.t - b.t;
      });
      return evs;
    }

    function play(schedule, onEnd) {
      if (!ensureCtx()) return false;
      stop();
      claimSession();
      var myToken = ++playToken;
      var started = false;
      var evs = eventsOf(schedule);

      function startAll() {
        if (started || myToken !== playToken) return; // superseded by stop()/replay
        started = true;
        // Compute t0 from the clock only once it is actually running — on iOS
        // ctx.currentTime stays 0 while suspended, which would mis-time/drop notes.
        var t0 = ctx.currentTime + 0.1;
        startedAt = t0;
        var i = 0;
        (function pump() {
          if (myToken !== playToken) return;
          var horizon = ctx.currentTime - t0 + LOOKAHEAD;
          while (i < evs.length && evs[i].t <= horizon) fire(evs[i++], t0);
          pumpTimer = i < evs.length ? setTimeout(pump, TICK) : null;
        })();
        // The end of the song releases what play() claimed, as stop() does, whether
        // or not the caller wants to hear about it.
        endTimer = setTimeout(
          function () {
            endTimer = null;
            if (myToken !== playToken) return;
            startedAt = null;
            releaseSession();
            if (onEnd) onEnd();
          },
          (schedule.duration + 0.5) * 1000
        );
      }

      if (ctx.state !== 'running' && ctx.resume) {
        ctx.resume().then(startAll, startAll);
        // Safety net if resume() never settles (some iOS builds): start anyway.
        setTimeout(startAll, 350);
      } else {
        startAll();
      }
      return true;
    }

    /** Seconds into the schedule now; -1 when not playing (drives the bar highlight). */
    function elapsed() {
      return ctx && startedAt != null ? ctx.currentTime - startedAt : -1;
    }

    function stop() {
      playToken++; // invalidate any pending start or pump
      startedAt = null;
      if (pumpTimer) {
        clearTimeout(pumpTimer);
        pumpTimer = null;
      }
      if (endTimer) {
        clearTimeout(endTimer);
        endTimer = null;
      }
      live.forEach(function (n) {
        try {
          n.onended = null;
          n.stop();
        } catch (_) {
          /* already stopped */
        }
      });
      live = [];
      releaseSession();
    }

    /** Sources currently scheduled or sounding (tests: the lookahead bounds this). */
    function liveCount() {
      return live.length;
    }

    return { play: play, stop: stop, ensureCtx: ensureCtx, elapsed: elapsed, liveCount: liveCount };
  }

  var api = {
    noteNameToPc: noteNameToPc,
    qualityIntervals: qualityIntervals,
    chordToMidi: chordToMidi,
    midiToFreq: midiToFreq,
    voiceChord: voiceChord,
    meterQuarterUnits: meterQuarterUnits,
    buildSchedule: buildSchedule,
    barAt: barAt,
    createPlayer: createPlayer,
  };
  if (typeof window !== 'undefined') window.AudioPlayback = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

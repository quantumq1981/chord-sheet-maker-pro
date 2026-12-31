/**
 * audioCapture.js — the browser seam for the recognition engine's audio DSP
 * (browser global + `window.AudioCapture`).
 *
 * The analysis itself is already pure and headless-tested inside
 * `recognitionEngine.mjs` — `transcribeChords`, `detectPitch`, `extractCenter`,
 * `harmonicClarity`, `audioEventsToScore`. None of it can run without samples,
 * and getting samples is the one thing only a browser can do. So this file holds
 * exactly three impure things and nothing else:
 *
 *   1. `decodeAudioData` — a file (or the audio track of a video) → PCM
 *   2. `getUserMedia` + an AnalyserNode — the microphone, for the tuner
 *   3. an rAF loop — the tuner's polling clock
 *
 * Everything else here is pure and unit-tested: choosing an analysis sample
 * rate, turning stereo into the mono the DSP wants, and the cents/În-tune maths
 * the tuner displays.
 *
 * HONEST LIMIT, carried from the engine: a clean isolated stem gives an editable
 * sketch; a dense full mix mislabels. The UI says so rather than implying the
 * chart is authoritative.
 */
(function () {
  // The DSP works on a downsampled signal — chroma needs frequency resolution,
  // not fidelity, and 16 kHz keeps an iPhone's main thread responsive on a
  // four-minute song. Well above twice the highest pitch class that matters.
  var ANALYSIS_RATE = 16000;

  // ── Pure helpers ──────────────────────────────────────────────────────────

  /**
   * Average channels into the single track the analysers take.
   *
   * Kept separate from `decodeToPcm` because stereo is worth holding on to: the
   * engine's `extractCenter` needs both channels to isolate a centred vocal, and
   * re-decoding a file to change one toggle is a visible pause on a phone.
   */
  function downmix(channels, length) {
    var out = new Float32Array(length);
    var n = channels.length;
    if (!n) return out;
    for (var c = 0; c < n; c++) {
      var ch = channels[c];
      for (var i = 0; i < length; i++) out[i] += ch[i] / n;
    }
    return out;
  }

  /*
   * Anti-alias low-pass for downsampling: an 8th-order Butterworth (four
   * cascaded RBJ biquads, Q = 1 / (2 sin((2k−1)π/16))) with its −3 dB point at
   * 0.45 × the target rate.
   *
   * WHY. Linear interpolation alone does no anti-aliasing: at 48 kHz → 16 kHz
   * (3:1) it is plain decimation, and a 15 kHz hi-hat folded to 1 kHz at 0 dB —
   * measured — straight into the chroma band the Play-Along aligner reads.
   * Through this filter it folds back at about −50 dB. An IIR rather than a
   * windowed sinc because the decode runs on the main thread of a phone: four
   * biquads per input sample, ~0.2 s for a 4-minute song on desktop. Its phase
   * shift (a fraction of a millisecond of group delay in the chroma band) is
   * irrelevant to chroma and to alignment at 10 ms frames.
   */
  var AA_Q = [2.5629154477, 0.8999762231, 0.6013448869, 0.5097955791];
  function antiAlias(samples, fromRate, toRate) {
    var w = (2 * Math.PI * 0.45 * toRate) / fromRate;
    var cw = Math.cos(w);
    var sw = Math.sin(w);
    // RBJ low-pass coefficients for the four sections (b1 = 2·b0, b2 = b0).
    var c = [];
    for (var k = 0; k < 4; k++) {
      var alpha = sw / (2 * AA_Q[k]);
      var a0 = 1 + alpha;
      c.push((1 - cw) / 2 / a0, (-2 * cw) / a0, (1 - alpha) / a0);
    }
    var b0a = c[0], a1a = c[1], a2a = c[2], b0b = c[3], a1b = c[4], a2b = c[5];
    var b0c = c[6], a1c = c[7], a2c = c[8], b0d = c[9], a1d = c[10], a2d = c[11];
    // One pass, the four sections in cascade (direct form I, state in locals).
    var xa1 = 0, xa2 = 0, ya1 = 0, ya2 = 0, yb1 = 0, yb2 = 0, yc1 = 0, yc2 = 0, yd1 = 0, yd2 = 0;
    var n = samples.length;
    var y = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var x0 = samples[i];
      var a = b0a * (x0 + 2 * xa1 + xa2) - a1a * ya1 - a2a * ya2;
      xa2 = xa1; xa1 = x0;
      var b = b0b * (a + 2 * ya1 + ya2) - a1b * yb1 - a2b * yb2;
      ya2 = ya1; ya1 = a;
      var cc = b0c * (b + 2 * yb1 + yb2) - a1c * yc1 - a2c * yc2;
      yb2 = yb1; yb1 = b;
      var d = b0d * (cc + 2 * yc1 + yc2) - a1d * yd1 - a2d * yd2;
      yc2 = yc1; yc1 = cc;
      yd2 = yd1; yd1 = d;
      y[i] = d;
    }
    return y;
  }

  /**
   * Resample for analysis (chroma, pitch, alignment). Downsampling low-passes
   * first (antiAlias above), then interpolates linearly; upsampling only
   * interpolates. Not a windowed sinc: the consumers read magnitude spectra, and
   * the interpolation error sits far below the noise a real recording carries.
   */
  function resample(samples, fromRate, toRate) {
    if (!samples || !samples.length) return new Float32Array(0);
    if (!fromRate || fromRate === toRate) return samples;
    if (toRate < fromRate) samples = antiAlias(samples, fromRate, toRate);
    var ratio = fromRate / toRate;
    var outLen = Math.max(1, Math.floor(samples.length / ratio));
    var out = new Float32Array(outLen);
    for (var i = 0; i < outLen; i++) {
      var pos = i * ratio;
      var i0 = Math.floor(pos);
      var frac = pos - i0;
      var a = samples[i0];
      var b = i0 + 1 < samples.length ? samples[i0 + 1] : a;
      out[i] = a + (b - a) * frac;
    }
    return out;
  }

  /**
   * Cents away from the nearest equal-tempered semitone, and the note it is
   * nearest to. This is the whole readout of a tuner: −50..+50 with 0 in tune.
   */
  function centsOff(freq, refA) {
    refA = refA || 440;
    if (!freq || freq <= 0) return null;
    var midiExact = 69 + 12 * (Math.log(freq / refA) / Math.LN2);
    var midi = Math.round(midiExact);
    return { midi: midi, cents: Math.round((midiExact - midi) * 100) };
  }

  /**
   * How a tuner should behave, not just what it reads: ±5 cents reads as in
   * tune (tighter than a player can hear on a plucked string), ±25 as close.
   */
  function tuningVerdict(cents) {
    if (cents == null) return 'none';
    var a = Math.abs(cents);
    if (a <= 5) return 'in-tune';
    if (a <= 25) return 'close';
    return 'off';
  }

  /**
   * Beats per bar, from the chart's own meter, for quantising audio onsets.
   * Compound meters pulse in dotted quarters — 12/8 is four, not twelve.
   */
  function pulsesPerBar(timeSig) {
    var m = /^(\d+)\s*\/\s*(\d+)$/.exec(String(timeSig || '4/4'));
    if (!m) return 4;
    var num = parseInt(m[1], 10);
    var den = parseInt(m[2], 10);
    if (den === 8 && num % 3 === 0 && num >= 6) return num / 3;
    return num || 4;
  }

  /**
   * The A/B gate for centre-channel vocal isolation: given the harmonic clarity
   * of the raw mix and of the isolated centre, decide whether isolation actually
   * helped *this* file. Clarity is a relative gauge — spectral leakage sets a
   * floor, so the honest read is the delta, not the absolute. Isolation "helps"
   * only when it raises clarity by more than a small margin, so noise in the
   * measurement can't flip the decision.
   */
  function clarityDelta(raw, isolated, marginPct) {
    raw = +raw || 0;
    isolated = +isolated || 0;
    var margin = marginPct != null ? marginPct : 3;
    var deltaPct = raw > 0 ? Math.round(((isolated - raw) / raw) * 100) : isolated > 0 ? 100 : 0;
    return {
      raw: raw,
      isolated: isolated,
      deltaPct: deltaPct,
      helps: isolated > raw && deltaPct >= margin,
    };
  }

  /**
   * The chords one bar renders, in the exact order `renderer.js` `hrBar()` draws
   * them. This is the ONE thing the reference-audio sync couples to: the engine
   * score built below and the `data-ci` indices the renderer stamps must agree on
   * chord ORDER (not beats), so the Nth chord here is `[data-ci="N"]` on the page.
   * Mirror of hrBar: events carrying a chord win; otherwise the `_`-split token.
   */
  function chartChordList(bar) {
    var events = bar && Array.isArray(bar.events) ? bar.events : [];
    var withChord = [];
    for (var i = 0; i < events.length; i++) {
      if (events[i] && events[i].chord)
        withChord.push(String(events[i].chord).replace(/[!~]$/, '').trim());
    }
    if (withChord.length) return withChord;
    if (bar && bar.chordToken) {
      return String(bar.chordToken)
        .replace(/[!~]$/, '')
        .trim()
        .split('_')
        .map(function (p) {
          return p.trim();
        })
        .filter(Boolean);
    }
    return [];
  }

  function parseTimeSig(ts) {
    var m = /^(\d+)\s*\/\s*(\d+)$/.exec(String(ts || '4/4'));
    return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : [4, 4];
  }

  /**
   * Turn the current CSMPN chart into the engine's score shape (the one
   * `scoreChromaSequence`/`scoreEventTimes`/`alignPcmToScore` consume) plus a
   * `keyToCi` map from each event's `${bar}.${beat}` key back to the running
   * chord index the renderer stamped. Walks `parseHybridChartFromCSMPN` sections
   * → bars in the same order the renderer does, so indices line up.
   *
   * `chordToMidi` is injected (the app passes `AudioPlayback.chordToMidi`) so this
   * stays pure and unit-testable with a stub. Beats are assigned by even split
   * within the bar — the alignment keys are internal and mapped back to `ci`, so
   * the beat values only need to be self-consistent, not match the renderer's.
   */
  function csmpnChartToScore(source, chordToMidi) {
    var parse = typeof window !== 'undefined' && window.parseHybridChartFromCSMPN;
    if (!parse) return null;
    var hybrid = parse(source || '');
    if (!hybrid || !hybrid.sections || !hybrid.sections.length) return null;
    var docTs = parseTimeSig(hybrid.time || '4/4');
    var bars = [];
    var keyToCi = {};
    var ci = 0;
    var barNum = 0;
    for (var si = 0; si < hybrid.sections.length; si++) {
      var secBars = hybrid.sections[si].bars || [];
      for (var bi = 0; bi < secBars.length; bi++) {
        var bar = secBars[bi];
        barNum++;
        var ts = bar && bar.timeSig ? parseTimeSig(bar.timeSig) : docTs;
        var pulses = ts[0] || 4;
        var chords = chartChordList(bar);
        var n = chords.length;
        var events = [];
        for (var k = 0; k < n; k++) {
          var dur = pulses / n;
          var beat = k * dur;
          var midis = chordToMidi ? chordToMidi(chords[k]) || [] : [];
          events.push({
            symbol: chords[k],
            midis: Array.from(midis),
            beat: beat,
            durBeats: dur,
            qbeat: beat,
            qdur: dur,
          });
          keyToCi[barNum + '.' + beat] = ci;
          ci++;
        }
        bars.push({ number: barNum, timeSig: ts, events: events });
      }
    }
    if (!ci) return null;
    return { score: { timeSig: docTs, bars: bars }, keyToCi: keyToCi, chordCount: ci };
  }

  /**
   * Map DTW/linear segment keys onto chord indices. Pure helper split out so the
   * key→ci translation is unit-testable without the engine.
   */
  function segmentsToCi(segments, keyToCi) {
    return (segments || []).map(function (seg) {
      var ci = seg.key != null && keyToCi[seg.key] != null ? keyToCi[seg.key] : -1;
      return { sec: seg.sec, ci: ci };
    });
  }

  /*
   * Notation and score formats a musician plausibly reaches for when a control
   * says "attach a file" — none of which `decodeAudioData` can touch. A .mid is
   * note events and a .musicxml is engraving instructions; neither contains a
   * waveform, so the browser rejects them with a bare "Unable to decode audio
   * data" that tells the player nothing about what to do instead.
   */
  var SCORE_EXTS = {
    mid: 'MIDI',
    midi: 'MIDI',
    xml: 'MusicXML',
    musicxml: 'MusicXML',
    mxl: 'MusicXML',
    gp: 'Guitar Pro',
    gp3: 'Guitar Pro',
    gp4: 'Guitar Pro',
    gp5: 'Guitar Pro',
    gpx: 'Guitar Pro',
    ptb: 'Power Tab',
    abc: 'ABC notation',
    csmpn: 'a chart',
    csml: 'a chart',
    cho: 'a chart',
    pro: 'a chart',
    crd: 'a chart',
    pdf: 'a PDF',
    txt: 'a text chart',
  };

  /**
   * What to tell the player when a file will not decode. The distinction that
   * matters: a score file is not a failure to explain, it is the wrong door —
   * those formats already have importers that build a chart. Anything else is a
   * genuine decode failure, so name the formats that do work.
   */
  function decodeFailureMessage(filename, purpose) {
    var m = /\.([A-Za-z0-9]{1,8})$/.exec(String(filename || ''));
    var kind = m ? SCORE_EXTS[m[1].toLowerCase()] : null;
    var what = purpose || 'This';
    if (kind) {
      return (
        what +
        ' needs a recording — an audio file with sound in it. ' +
        m[0] +
        ' is ' +
        kind +
        ', which describes notes rather than storing sound. ' +
        'Use Import to turn that into a chart instead.'
      );
    }
    return (
      what +
      ' could not read that file as audio. MP3, M4A, WAV and AAC all work, ' +
      'as does the audio track of an MP4 or MOV.'
    );
  }

  // ── Browser-only ──────────────────────────────────────────────────────────

  function audioContextClass() {
    return typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  }

  function supported() {
    return !!audioContextClass();
  }

  /**
   * `decodeAudioData`, with the failure flagged. Callers can then tell "this
   * file is not audio" apart from a failure later in the pipeline, and say
   * something useful about it via `decodeFailureMessage`.
   */
  async function decodeOrExplain(ctx, arrayBuffer) {
    try {
      // `decodeAudioData` detaches the buffer it is given, so hand it a copy —
      // the caller's bytes stay usable (playback decodes them a second time).
      return await ctx.decodeAudioData(arrayBuffer.slice(0));
    } catch (e) {
      var err = new Error('Could not decode that file as audio.');
      err.decodeFailed = true;
      err.cause = e;
      throw err;
    }
  }

  /**
   * A file's bytes → analysis-rate PCM. Handles audio files and video
   * containers alike, because `decodeAudioData` pulls the audio track out of an
   * .mp4/.mov for free.
   *
   * Both channels are kept at the analysis rate so a later "isolate vocals"
   * toggle does not force a re-decode.
   */
  async function decodeToPcm(arrayBuffer) {
    var Ctx = audioContextClass();
    if (!Ctx) throw new Error('This browser has no Web Audio support.');
    var ctx = new Ctx();
    try {
      var buf = await decodeOrExplain(ctx, arrayBuffer);
      var chans = [];
      for (var c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
      // Resample each channel once and average them for mono: the anti-alias
      // filter and the interpolation are linear, so this equals resampling the
      // downmix, at two filter passes instead of three.
      var left = resample(chans[0], buf.sampleRate, ANALYSIS_RATE);
      var right = chans[1] ? resample(chans[1], buf.sampleRate, ANALYSIS_RATE) : left;
      var mono =
        chans.length > 2 // surround: every channel goes into the mono analysis track
          ? resample(downmix(chans, buf.length), buf.sampleRate, ANALYSIS_RATE)
          : chans[1]
            ? downmix([left, right], Math.min(left.length, right.length))
            : left;
      return {
        mono: mono,
        left: left,
        right: right,
        stereo: buf.numberOfChannels > 1,
        sampleRate: ANALYSIS_RATE,
        durationSec: buf.duration,
      };
    } finally {
      // Safari caps how many AudioContexts a page may hold; a decode context
      // that is never closed will eventually refuse to open another.
      if (ctx.close) {
        try {
          await ctx.close();
        } catch (_e) {
          /* already closed */
        }
      }
    }
  }

  /**
   * A file's bytes → a transport that plays them, built on Web Audio rather
   * than an `<audio>` element.
   *
   * WHY NOT `<audio>`. The obvious implementation — `new Audio(URL.createObjectURL(file))`
   * — fails on iOS Safari with `NotSupportedError: The operation is not supported`,
   * even for a file the same browser has just decoded successfully. Safari's media
   * element loads a `blob:` URL through its streaming path, which wants range
   * requests and a MIME type the picker does not always supply; `decodeAudioData`
   * reads the bytes directly and has no such requirement. So the element is the
   * one part that can fail, and it is the part worth dropping: this decodes the
   * same bytes the analysis already proved decodable, then plays the buffer.
   *
   * The playhead reads from `ctx.currentTime`, which is sample-accurate and does
   * not stall the way `audioEl.currentTime` can while a media element buffers.
   *
   * The context stays open for the life of the transport — a paused player must
   * resume without another user gesture — so `close()` matters and every caller
   * must reach it on teardown.
   */
  async function createFilePlayer(arrayBuffer) {
    var Ctx = audioContextClass();
    if (!Ctx) throw new Error('This browser has no Web Audio support.');
    var ctx = new Ctx();
    var buffer;
    try {
      buffer = await decodeOrExplain(ctx, arrayBuffer);
    } catch (e) {
      try {
        if (ctx.close) ctx.close();
      } catch (_e) {
        /* nothing to release */
      }
      throw e;
    }

    var src = null;
    var startedAt = 0; // ctx.currentTime when the current source started
    var offset = 0; // where in the buffer that source started
    var playing = false;
    var handlers = { ended: null };
    var loop = null; // { a, b } in seconds: play() starts inside it and never leaves it
    var session = null; // the iOS audio session type to give back

    function currentTime() {
      if (!playing) return offset;
      var t = offset + (ctx.currentTime - startedAt);
      if (loop && t >= loop.b) return loop.a + ((t - loop.a) % (loop.b - loop.a));
      return Math.min(buffer.duration, t);
    }

    // Safari's default session is muted by the ring/silent switch (see audioPlayback.js).
    function holdSession(on) {
      try {
        var as = typeof navigator !== 'undefined' && navigator.audioSession;
        if (!as) return;
        if (on && as.type !== 'playback') {
          session = as.type;
          as.type = 'playback';
        } else if (!on && session != null) {
          as.type = session;
          session = null;
        }
      } catch (_e) {
        /* best effort */
      }
    }

    function stopSource() {
      if (!src) return;
      // Detach first: stopping a source fires `onended`, and that is our own
      // doing, not the recording reaching its end.
      src.onended = null;
      try {
        src.stop();
      } catch (_e) {
        /* already stopped */
      }
      src = null;
    }

    async function play() {
      if (playing) return;
      // iOS starts every context suspended and only honours resume() inside the
      // gesture that asked for it, so this must be called straight from the tap.
      if (ctx.state === 'suspended' && ctx.resume) {
        try {
          await ctx.resume();
        } catch (_e) {
          /* play() below will surface anything fatal */
        }
      }
      if (playing) return; // a second tap while the context was waking up
      if (offset >= buffer.duration) offset = 0; // replay after reaching the end
      if (loop && (offset < loop.a || offset >= loop.b)) offset = loop.a;
      holdSession(true);
      src = ctx.createBufferSource();
      src.buffer = buffer;
      if (loop) {
        src.loop = true;
        src.loopStart = loop.a;
        src.loopEnd = loop.b;
      }
      src.connect(ctx.destination);
      src.onended = function () {
        playing = false;
        offset = buffer.duration;
        src = null;
        holdSession(false);
        if (handlers.ended) handlers.ended();
      };
      src.start(0, offset);
      startedAt = ctx.currentTime;
      playing = true;
    }

    function pause() {
      if (!playing) return;
      offset = currentTime();
      playing = false;
      stopSource();
      holdSession(false);
    }

    /** Go to `sec`, playing on if it was playing. */
    async function seek(sec) {
      var on = playing;
      if (on) pause();
      offset = Math.max(0, Math.min(buffer.duration, sec || 0));
      if (on) await play();
    }

    /** Loop a..b (sample-exact, by the source node itself), or null for the whole recording. */
    async function setLoop(a, b) {
      var on = playing;
      if (on) pause();
      loop = a != null && b > a ? { a: Math.max(0, a), b: Math.min(buffer.duration, b) } : null;
      if (loop && !(loop.b - loop.a >= 0.05)) loop = null;
      if (on) await play();
    }

    return {
      seek: seek,
      setLoop: setLoop,
      durationSec: buffer.duration,
      isPlaying: function () {
        return playing;
      },
      currentTime: currentTime,
      play: play,
      pause: pause,
      onEnded: function (fn) {
        handlers.ended = fn;
      },
      close: function () {
        playing = false;
        stopSource();
        holdSession(false);
        buffer = null;
        try {
          if (ctx.close) ctx.close();
        } catch (_e) {
          /* already closed */
        }
      },
    };
  }

  /**
   * PCM → CSMPN with the engine's current chord decoder (`analyzeAudioChords`: note
   * transcription + an HMM over root, quality and bass), laid on the beats it heard.
   *
   * Names follow the family's chart vocabulary (sevenths, m7b5, sus4 …; a 6/9 is written
   * maj9); `opts.simple` keeps triads and plain sevenths, never a slash. `opts.bpm` is the
   * player's own tempo and wins; without one the tempo, and where it drifts, comes from the
   * recording. Bar 1 is the bar the first chord sounds in: the decoder hears beats, not
   * which beat is "one", so bar lines can sit a beat or two off.
   */
  async function pcmToChart(pcm, opts) {
    opts = opts || {};
    if (!window.RecognitionBridge) throw new Error('Recognition engine not available.');
    var engine = await window.RecognitionBridge.loadEngine();
    var beatsPerBar = pulsesPerBar(opts.timeSig || '4/4');

    var heard = engine.analyzeAudioChords(pcm.mono, pcm.sampleRate, {
      vocabulary: opts.simple ? 'basic' : 'chart',
      beatsPerBar: beatsPerBar,
    });
    var events = heard && heard.events;
    if (!events || !events.length) return null;

    var typed = opts.bpm > 0 ? opts.bpm : 0;
    // 50 ms: this beat tracker's own jitter must not read as tempo changes.
    var grid = typed
      ? null
      : engine.audioBeatTimeline(heard.beats, {}, {
          beatsPerBar: beatsPerBar,
          firstSound: events[0].startSec,
          tolerance: 0.05,
        });
    var score = engine.audioEventsToScore(
      events,
      grid
        ? { timeline: grid.timeline, beatsPerBar: beatsPerBar, quantize: { step: 0.5 } }
        : { bpm: typed || heard.bpm || 120, beatsPerBar: beatsPerBar }
    );
    if (!score || !score.bars || !score.bars.length) return null;

    // Spelled for the key (Db in Ab, not C#), as every other import is.
    var key = heard.key || engine.analyzeKey(score);
    var charted = key ? engine.spellScoreForKey(score, key) : score;
    var bpm = Math.round(score.tempo * 10) / 10;
    return {
      csmpn: engine.scoreToCSMPN(charted, {
        title: opts.title || 'Audio import',
        key: key,
        tempo: bpm,
        useSharp: true,
        spellKey: !!key,
        // Audio carries no fingering, and onsets are estimates rather than
        // notated rhythm — claiming either would be dressing up a guess.
        tab: false,
        hybrid: false,
      }),
      score: charted,
      events: events,
      key: key ? engine.keyNameForKey(key) : '',
      bars: score.bars.length,
      bpm: bpm,
      bpmHeard: !!grid,
    };
  }

  /**
   * Centre-channel vocal isolation, gated on whether it measurably helps.
   *
   * Lead and backing vocals are almost always mixed to the centre while
   * instruments are panned to the sides, so isolating the centre pulls a usable
   * vocal stem — the engine's `extractCenter` does the STFT work. But it is an
   * approximation (centred kick/bass leaks in, a mono file is a passthrough), so
   * the decision is not made blind: `harmonicClarity` scores the raw mix and the
   * isolated centre, and the centred signal is used ONLY when it reads cleaner.
   *
   * Returns the mono signal to analyse (`center` when it helps, else the raw
   * downmix), the A/B numbers for the UI to report, and whether isolation was
   * applied. A mono file skips the whole thing — there is no centre to extract.
   */
  async function isolateAndGate(pcm, opts) {
    opts = opts || {};
    if (!pcm || !pcm.stereo) {
      return { mono: pcm ? pcm.mono : null, ab: null, applied: false, stereo: false };
    }
    if (!window.RecognitionBridge) throw new Error('Recognition engine not available.');
    var engine = await window.RecognitionBridge.loadEngine();
    // A mild high-pass trims centred kick/bass leak so it can't fake a bass note
    // under the vocal; the vocal fundamental sits well above it.
    var center = engine.extractCenter(pcm.left, pcm.right, pcm.sampleRate, {
      minFreq: opts.minFreq != null ? opts.minFreq : 120,
    });
    var rawClarity = engine.harmonicClarity(pcm.mono, pcm.sampleRate);
    var isoClarity = engine.harmonicClarity(center, pcm.sampleRate);
    var ab = clarityDelta(rawClarity, isoClarity, opts.marginPct);
    return { mono: ab.helps ? center : pcm.mono, ab: ab, applied: ab.helps, stereo: true };
  }

  /**
   * Align a reference recording to the current chart for a synced playhead.
   *
   * Builds the engine score from the chart, runs the engine's DTW aligner
   * (`alignPcmToScore` — already vendored + tested) to get audio-time → chord
   * segments, plus the linear `scoreEventTimes` map as a confidence fallback.
   * Both are returned with keys already translated to chord indices (`ci`), so
   * the rAF playhead just highlights `[data-ci]`. DTW is adopted only when its
   * confidence clears `minConfidence`; otherwise the caller stretches the linear
   * map across the recording (the honest "no reliable tempo" fallback).
   */
  async function alignReference(pcm, source, opts) {
    opts = opts || {};
    if (!window.RecognitionBridge) throw new Error('Recognition engine not available.');
    var chordToMidi = (window.AudioPlayback && window.AudioPlayback.chordToMidi) || null;
    var built = csmpnChartToScore(source, chordToMidi);
    if (!built || !built.chordCount) return null;
    var engine = await window.RecognitionBridge.loadEngine();
    var bpm = opts.bpm || 120;

    var linearRaw = engine.scoreEventTimes(built.score, bpm);
    var linear = (linearRaw.events || [])
      .map(function (e) {
        return {
          start: e.start,
          dur: e.dur,
          ci: built.keyToCi[e.key] != null ? built.keyToCi[e.key] : -1,
        };
      })
      .filter(function (e) {
        return e.ci >= 0;
      });

    var out = {
      chordCount: built.chordCount,
      chartDurationSec: linearRaw.duration || 0,
      linear: linear,
      dtw: null,
      confidence: 0,
      useDtw: false,
    };
    try {
      var al = engine.alignPcmToScore(pcm.mono, pcm.sampleRate, built.score, {
        hopSec: opts.hopSec || 0.25,
        // Drum-suppressed chroma (the engine's HPSS): measured on a drum-heavy
        // 4-min test, match confidence 87.9 → 94.9 % for +0.17 s of work; TTP's
        // Play-Along runs it too (wider margin on a real recording, 0.103 → 0.137).
        hpss: opts.hpss !== false,
      });
      if (al && al.segments) {
        out.confidence = al.confidence || 0;
        out.dtw = segmentsToCi(al.segments, built.keyToCi);
        out.useDtw = out.confidence >= (opts.minConfidence != null ? opts.minConfidence : 0.35);
      }
    } catch (_e) {
      /* DTW failed → the linear map carries the sync */
    }
    return out;
  }

  /**
   * Live pitch from the microphone. Returns a handle with `stop()`; `onNote`
   * fires with `{ freq, midi, note, cents, verdict, clarity }` or null when
   * nothing steady is being played.
   *
   * Feature-detected and try/catch'd throughout: a denied permission or a
   * device with no input must produce a clear message, never a dead UI.
   */
  async function createTuner(opts) {
    opts = opts || {};
    var Ctx = audioContextClass();
    if (!Ctx || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('This browser cannot access the microphone.');
    }
    if (!window.RecognitionBridge) throw new Error('Recognition engine not available.');
    var engine = await window.RecognitionBridge.loadEngine();

    var stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    var ctx = new Ctx();
    if (ctx.state === 'suspended' && ctx.resume) await ctx.resume(); // iOS
    var src = ctx.createMediaStreamSource(stream);
    var analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    src.connect(analyser);

    var buf = new Float32Array(analyser.fftSize);
    var raf = null;
    var stopped = false;
    var lastAt = 0;

    function tick(ts) {
      if (stopped) return;
      // ~70ms between reads: faster than a player can react, slow enough to
      // leave the phone's main thread alone.
      if (ts - lastAt >= 70) {
        lastAt = ts;
        analyser.getFloatTimeDomainData(buf);
        var got = null;
        try {
          got = engine.detectPitch(buf, ctx.sampleRate, { minClarity: opts.minClarity || 0.9 });
        } catch (_e) {
          got = null;
        }
        if (got && got.freq) {
          var off = centsOff(got.freq, opts.refA);
          opts.onNote &&
            opts.onNote({
              freq: got.freq,
              midi: off ? off.midi : got.midi,
              note: engine.midiToNoteName(off ? off.midi : got.midi, true),
              cents: off ? off.cents : 0,
              verdict: tuningVerdict(off ? off.cents : null),
              clarity: got.clarity,
            });
        } else {
          opts.onNote && opts.onNote(null);
        }
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);

    return {
      stop: function () {
        stopped = true;
        if (raf) cancelAnimationFrame(raf);
        // Release the mic indicator, then the context — leaving either open
        // keeps the recording dot lit on iOS long after the panel closes.
        try {
          stream.getTracks().forEach(function (t) {
            t.stop();
          });
        } catch (_e) {
          /* already stopped */
        }
        try {
          if (ctx.close) ctx.close();
        } catch (_e) {
          /* already closed */
        }
      },
    };
  }

  var api = {
    ANALYSIS_RATE: ANALYSIS_RATE,
    downmix: downmix,
    resample: resample,
    centsOff: centsOff,
    tuningVerdict: tuningVerdict,
    pulsesPerBar: pulsesPerBar,
    SCORE_EXTS: SCORE_EXTS,
    decodeFailureMessage: decodeFailureMessage,
    clarityDelta: clarityDelta,
    chartChordList: chartChordList,
    csmpnChartToScore: csmpnChartToScore,
    segmentsToCi: segmentsToCi,
    supported: supported,
    decodeToPcm: decodeToPcm,
    createFilePlayer: createFilePlayer,
    pcmToChart: pcmToChart,
    isolateAndGate: isolateAndGate,
    alignReference: alignReference,
    createTuner: createTuner,
  };
  if (typeof window !== 'undefined') window.AudioCapture = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

/*
 * audioCapture.test.mjs — the browser seam for the engine's audio DSP.
 *
 * The analysis lives in recognitionEngine.mjs and is tested there. What this
 * file owns is everything BETWEEN a file and that analysis: choosing an
 * analysis rate, downmixing, resampling, and the cents maths a tuner shows.
 * All of it is pure, so all of it is tested here — `decodeToPcm` and
 * `createTuner` are the two functions that genuinely need a
 * browser, and they are the only ones left uncovered.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import vm from 'node:vm';
import { siteFiles } from '../scripts/assemble.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function load() {
  const ctx = { window: {}, module: { exports: {} }, console };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(root, 'audioCapture.js'), 'utf8'), ctx);
  return ctx.window.AudioCapture;
}

// A variant that lets a test seed the window (e.g. a stub parseHybridChartFromCSMPN)
// before the module reads it. csmpnChartToScore reads window.* at call time.
function loadWith(win) {
  const ctx = { window: win, module: { exports: {} }, console };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(root, 'audioCapture.js'), 'utf8'), ctx);
  return ctx.window.AudioCapture;
}

const ac = load();

// ── Downmix ──────────────────────────────────────────────────────────────────

test('downmix averages channels rather than summing them', () => {
  // Summing would clip a loud stereo file the moment both channels agree.
  const l = Float32Array.from([1, 0.5, -1]);
  const r = Float32Array.from([1, -0.5, -1]);
  const out = ac.downmix([l, r], 3);
  assert.deepEqual(Array.from(out), [1, 0, -1]);
});

test('downmix passes a mono track through, and survives no channels at all', () => {
  const mono = Float32Array.from([0.25, -0.75]);
  assert.deepEqual(Array.from(ac.downmix([mono], 2)), [0.25, -0.75]);
  assert.deepEqual(Array.from(ac.downmix([], 3)), [0, 0, 0]);
});

// ── Resample ─────────────────────────────────────────────────────────────────

test('resample halves the sample count when halving the rate, and keeps DC', () => {
  const out = ac.resample(new Float32Array(3200).fill(0.5), 32000, 16000);
  assert.equal(out.length, 1600);
  assert.ok(Math.abs(out[1500] - 0.5) < 1e-4, `DC passes the anti-alias filter, got ${out[1500]}`);
});

// Downsampling used to be plain decimation (48 k → 16 k is exactly 3:1): a 15 kHz
// hi-hat folded to 1 kHz at 0 dB, into the chroma band the Play-Along aligner reads.
const toneRms = (f, from, to) => {
  const x = new Float32Array(from * 2);
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * f * i) / from);
  const y = ac.resample(x, from, to);
  let s = 0,
    n = 0;
  for (let i = Math.floor(y.length / 4); i < y.length; i++, n++) s += y[i] * y[i]; // skip the filter's settling
  return 20 * Math.log10(Math.sqrt(s / n) / (0.5 / Math.SQRT2));
};

test('downsampling to 16 kHz suppresses what would alias into the chroma band', () => {
  for (const from of [48000, 44100]) {
    assert.ok(
      toneRms(12000, from, 16000) < -40,
      `12 kHz from ${from} folds to 4 kHz: must be < −40 dB`
    );
    assert.ok(
      toneRms(15000, from, 16000) < -50,
      `15 kHz from ${from} folds to ~1 kHz: must be < −50 dB`
    );
  }
});

test('the anti-alias filter leaves the analysis band flat', () => {
  for (const f of [100, 1000, 4000, 6000]) {
    const db = toneRms(f, 48000, 16000);
    assert.ok(Math.abs(db) < 0.5, `${f} Hz should pass within ±0.5 dB, got ${db.toFixed(2)}`);
  }
});

test('upsampling only interpolates (no filter)', () => {
  const out = ac.resample(Float32Array.from([0, 1, 0, -1]), 8000, 16000);
  assert.equal(out[2], 1);
});

test('resample interpolates rather than dropping samples', () => {
  // A naive nearest-neighbour would give 0 here; linear gives the midpoint.
  const out = ac.resample(Float32Array.from([0, 10]), 2, 4);
  assert.ok(Math.abs(out[1] - 5) < 1e-6, `expected ~5, got ${out[1]}`);
});

test('resample is a passthrough at the same rate, and safe on empty input', () => {
  const src = Float32Array.from([1, 2, 3]);
  assert.equal(ac.resample(src, 16000, 16000), src, 'same rate returns the input');
  assert.equal(ac.resample(new Float32Array(0), 44100, 16000).length, 0);
  assert.equal(ac.resample(null, 44100, 16000).length, 0);
});

test('the analysis rate is well above twice the highest pitch class that matters', () => {
  // Chroma needs frequency resolution, not fidelity. 16 kHz keeps a phone
  // responsive on a four-minute song while clearing Nyquist for guitar range.
  assert.equal(ac.ANALYSIS_RATE, 16000);
});

// ── The tuner readout ────────────────────────────────────────────────────────

test('centsOff reads concert A as exactly in tune', () => {
  const a = ac.centsOff(440);
  assert.equal(a.midi, 69);
  assert.equal(a.cents, 0);
});

test('centsOff reports which way a string is out, and by how much', () => {
  const sharp = ac.centsOff(440 * Math.pow(2, 49 / 1200));
  assert.equal(sharp.midi, 69);
  assert.equal(sharp.cents, 49);

  const flat = ac.centsOff(440 * Math.pow(2, -20 / 1200));
  assert.equal(flat.midi, 69);
  assert.equal(flat.cents, -20);
});

test('exactly half a semitone flips to the neighbour, which is the honest read', () => {
  // A quarter-tone is genuinely ambiguous; reporting Bb -50 rather than A +50
  // is what a hardware tuner does, and it keeps |cents| <= 50 always.
  const quarter = ac.centsOff(440 * Math.pow(2, 50 / 1200));
  assert.equal(quarter.midi, 70);
  assert.equal(quarter.cents, -50);
});

test('centsOff finds the right note across the guitar range', () => {
  assert.equal(ac.centsOff(82.41).midi, 40, 'low E');
  assert.equal(ac.centsOff(329.63).midi, 64, 'high e');
});

test('centsOff honours a non-440 reference, and rejects silence', () => {
  assert.equal(ac.centsOff(432, 432).cents, 0, 'A=432 tuning');
  assert.equal(ac.centsOff(0), null);
  assert.equal(ac.centsOff(-5), null);
  assert.equal(ac.centsOff(null), null);
});

test('tuningVerdict is tighter than a player can hear, but not absurdly so', () => {
  assert.equal(ac.tuningVerdict(0), 'in-tune');
  assert.equal(ac.tuningVerdict(5), 'in-tune');
  assert.equal(ac.tuningVerdict(-5), 'in-tune');
  assert.equal(ac.tuningVerdict(6), 'close');
  assert.equal(ac.tuningVerdict(-25), 'close');
  assert.equal(ac.tuningVerdict(26), 'off');
  assert.equal(ac.tuningVerdict(null), 'none', 'nothing playing is not "off"');
});

// ── Meter ────────────────────────────────────────────────────────────────────

test('pulsesPerBar counts compound meters in dotted quarters, not eighths', () => {
  assert.equal(ac.pulsesPerBar('4/4'), 4);
  assert.equal(ac.pulsesPerBar('3/4'), 3);
  assert.equal(ac.pulsesPerBar('12/8'), 4, '12/8 pulses four times, not twelve');
  assert.equal(ac.pulsesPerBar('6/8'), 2);
  assert.equal(ac.pulsesPerBar('9/8'), 3);
});

test('pulsesPerBar falls back to 4/4 on anything it cannot read', () => {
  assert.equal(ac.pulsesPerBar(''), 4);
  assert.equal(ac.pulsesPerBar(null), 4);
  assert.equal(ac.pulsesPerBar('nonsense'), 4);
  // 5/8 is not a compound meter — 5 is not divisible by 3.
  assert.equal(ac.pulsesPerBar('5/8'), 5);
});

// ── Telling the player why a file would not decode ────────────────────────────
//
// The browser's own failure is "Unable to decode audio data", which leaves a
// musician who attached a .mid or a .musicxml with nothing to act on. These
// guard the two things the message has to get right: naming the format they
// actually picked, and pointing at the door that does handle it.

test('a score file is explained as the wrong door, not as a failure', () => {
  for (const [name, kind] of [
    ['song.mid', 'MIDI'],
    ['song.midi', 'MIDI'],
    ['Sultans.musicxml', 'MusicXML'],
    ['chart.xml', 'MusicXML'],
    ['blue-sky.gp5', 'Guitar Pro'],
    ['tune.ptb', 'Power Tab'],
    ['reel.abc', 'ABC notation'],
  ]) {
    const msg = ac.decodeFailureMessage(name, 'Play-Along');
    assert.match(msg, new RegExp(kind), `${name} should be named as ${kind}`);
    assert.match(msg, /Import/, 'and should point at the importer that reads it');
    assert.match(msg, /^Play-Along/, 'and should name the feature that refused');
  }
});

test('an unrecognised file names the audio formats that do work', () => {
  const msg = ac.decodeFailureMessage('mystery.bin', 'Audio import');
  assert.match(msg, /MP3/);
  assert.match(msg, /WAV/);
  assert.doesNotMatch(msg, /Import to turn/, 'no score advice for a non-score file');
});

test('a missing or extensionless filename still produces usable advice', () => {
  for (const name of ['', null, undefined, 'recording']) {
    assert.match(ac.decodeFailureMessage(name), /MP3/);
  }
});

test('the extension match is case-insensitive and anchored to the end', () => {
  assert.match(ac.decodeFailureMessage('SONG.MID'), /MIDI/);
  // A name that merely contains "mid" is not a MIDI file.
  assert.doesNotMatch(ac.decodeFailureMessage('midsummer.wav'), /MIDI/);
});

// ── The playback transport ────────────────────────────────────────────────────
//
// Play-Along used to drive an <audio> element on a blob: URL, which iOS Safari
// refuses with "NotSupportedError: The operation is not supported" even for a
// file it has just decoded. createFilePlayer replaces it with Web Audio. The
// AudioContext is a browser object, but everything that made the old version
// fragile — where the playhead is, resuming before starting, releasing the
// context — is logic, and a stub context puts all of it under test.

/** A minimal AudioContext with a clock a test can advance by hand. */
function fakeAudio(opts) {
  opts = opts || {};
  const log = [];
  let now = 0;
  const sources = [];
  const ctx = {
    state: 'suspended',
    destination: {},
    get currentTime() {
      return now;
    },
    async decodeAudioData() {
      if (opts.decodeFails) throw new Error('Unable to decode audio data');
      return { duration: opts.duration || 10, sampleRate: 44100, numberOfChannels: 1 };
    },
    async resume() {
      ctx.state = 'running';
      log.push('resume');
    },
    close() {
      ctx.state = 'closed';
      log.push('close');
    },
    createBufferSource() {
      const src = {
        buffer: null,
        onended: null,
        connect: () => log.push('connect'),
        start: (when, offset) => log.push('start@' + offset),
        stop: () => log.push('stop'),
      };
      sources.push(src);
      return src;
    },
  };
  return {
    log,
    sources,
    advance: (s) => {
      now += s;
    },
    win: {
      AudioContext: function () {
        return ctx;
      },
    },
  };
}

test('the playhead advances with the context clock while playing', () => {
  const fake = fakeAudio({ duration: 30 });
  return loadWith(fake.win)
    .createFilePlayer(new ArrayBuffer(8))
    .then(async (p) => {
      assert.equal(p.durationSec, 30);
      assert.equal(p.currentTime(), 0);
      assert.equal(p.isPlaying(), false);

      await p.play();
      assert.equal(p.isPlaying(), true);
      fake.advance(4.5);
      assert.equal(p.currentTime(), 4.5);
    });
});

test('play resumes the context before starting a source — the iOS requirement', () => {
  const fake = fakeAudio();
  return loadWith(fake.win)
    .createFilePlayer(new ArrayBuffer(8))
    .then(async (p) => {
      await p.play();
      assert.deepEqual(
        fake.log.filter((e) => e === 'resume' || e.startsWith('start')),
        ['resume', 'start@0'],
        'a source started against a suspended context plays silence'
      );
    });
});

test('pause holds its position and resuming continues from there', () => {
  const fake = fakeAudio({ duration: 30 });
  return loadWith(fake.win)
    .createFilePlayer(new ArrayBuffer(8))
    .then(async (p) => {
      await p.play();
      fake.advance(6);
      p.pause();
      assert.equal(p.isPlaying(), false);
      assert.equal(p.currentTime(), 6, 'the position survives the pause');

      // Time passes while paused; the playhead must not drift with it.
      fake.advance(100);
      assert.equal(p.currentTime(), 6);

      await p.play();
      assert.ok(
        fake.log.includes('start@6'),
        'the second source starts at the paused offset, not from the top'
      );
    });
});

test('stopping our own source does not fire the ended callback', () => {
  // The recording did not end — we paused it. Reporting "ended" would reset the
  // button and clear the highlight mid-song.
  const fake = fakeAudio();
  return loadWith(fake.win)
    .createFilePlayer(new ArrayBuffer(8))
    .then(async (p) => {
      let ended = 0;
      p.onEnded(() => ended++);
      await p.play();
      p.pause();
      assert.equal(ended, 0);
      assert.equal(fake.sources[0].onended, null, 'the handler is detached before stop()');
    });
});

test('reaching the end reports it once and rewinds for the next play', () => {
  const fake = fakeAudio({ duration: 12 });
  return loadWith(fake.win)
    .createFilePlayer(new ArrayBuffer(8))
    .then(async (p) => {
      let ended = 0;
      p.onEnded(() => ended++);
      await p.play();
      fake.sources[0].onended(); // the buffer ran out
      assert.equal(ended, 1);
      assert.equal(p.isPlaying(), false);

      await p.play();
      assert.ok(fake.log.includes('start@0'), 'a finished recording replays from the start');
    });
});

test('the playhead never runs past the end of the recording', () => {
  // rAF keeps firing for a frame or two after the buffer stops; a time beyond
  // the end would index off the end of the alignment map.
  const fake = fakeAudio({ duration: 5 });
  return loadWith(fake.win)
    .createFilePlayer(new ArrayBuffer(8))
    .then(async (p) => {
      await p.play();
      fake.advance(99);
      assert.equal(p.currentTime(), 5);
    });
});

test('seek and loop: a new source starts at the right place and loops by itself', () => {
  const fake = fakeAudio({ duration: 60 });
  return loadWith(fake.win)
    .createFilePlayer(new ArrayBuffer(8))
    .then(async (p) => {
      await p.play();
      await p.seek(20);
      assert.equal(p.isPlaying(), true, 'seeking while playing plays on');
      assert.ok(fake.log.includes('start@20'));

      await p.setLoop(30, 34);
      const src = fake.sources.at(-1);
      assert.deepEqual([src.loop, src.loopStart, src.loopEnd], [true, 30, 34]);
      assert.ok(fake.log.includes('start@30'), 'outside the loop: it starts at its beginning');
      fake.advance(9);
      assert.equal(p.currentTime(), 31, 'the playhead goes round with it');

      await p.setLoop(null);
      assert.equal(p.currentTime(), 31, 'leaving the loop keeps the place');
      assert.notEqual(fake.sources.at(-1).loop, true);
      p.pause();
      await p.seek(999);
      assert.equal(p.currentTime(), 60);
      assert.equal(p.isPlaying(), false);
    });
});

test('close releases the context — Safari caps how many a page may hold', () => {
  const fake = fakeAudio();
  return loadWith(fake.win)
    .createFilePlayer(new ArrayBuffer(8))
    .then(async (p) => {
      await p.play();
      p.close();
      assert.ok(fake.log.includes('stop'), 'the running source is stopped');
      assert.ok(fake.log.includes('close'), 'and the context is closed');
      assert.equal(p.isPlaying(), false);
    });
});

test('a file that will not decode releases the context and reports decodeFailed', async () => {
  const fake = fakeAudio({ decodeFails: true });
  await assert.rejects(
    () => loadWith(fake.win).createFilePlayer(new ArrayBuffer(8)),
    (e) => e.decodeFailed === true
  );
  assert.ok(fake.log.includes('close'), 'a failed decode must not leak its context');
});

test('Play-Along does not reach for an <audio> element or a blob URL', () => {
  // The regression guard for the iOS NotSupportedError. Scoped to the
  // Play-Along block so unrelated download links keep using createObjectURL.
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const start = html.indexOf('── Play-Along');
  const block = html.slice(start, html.indexOf('── "Decode tab"', start));
  assert.ok(start > -1 && block.length > 500, 'Play-Along block not found');
  assert.doesNotMatch(block, /new Audio\(/, 'a media element cannot play a blob URL on iOS');
  assert.doesNotMatch(block, /createObjectURL/);
  assert.match(block, /createFilePlayer/, 'playback goes through the Web Audio transport');
});

// ── Vocal-isolation A/B gate ──────────────────────────────────────────────────

test('clarityDelta only calls isolation a win when it clears the noise margin', () => {
  // Clarity is a relative gauge, so a tiny bump is measurement noise, not a real
  // improvement. A 1% rise must not flip the decision.
  const tiny = ac.clarityDelta(0.4, 0.404);
  assert.equal(tiny.deltaPct, 1);
  assert.equal(tiny.helps, false, '1% is within the noise floor');

  const win = ac.clarityDelta(0.4, 0.52);
  assert.equal(win.deltaPct, 30);
  assert.equal(win.helps, true, '30% cleaner is a real win');
});

test('clarityDelta never calls it a win when isolation made the signal worse', () => {
  const worse = ac.clarityDelta(0.5, 0.3);
  assert.equal(worse.deltaPct, -40);
  assert.equal(worse.helps, false, 'a panned-instrument mess is not an improvement');
});

test('clarityDelta reports the numbers it read back for the UI', () => {
  const d = ac.clarityDelta(0.42, 0.61);
  assert.equal(d.raw, 0.42);
  assert.equal(d.isolated, 0.61);
});

test('clarityDelta is safe when the raw mix scored zero clarity', () => {
  // No divide-by-zero: a from-nothing gain reads as a full win, silence as none.
  assert.equal(ac.clarityDelta(0, 0.3).deltaPct, 100);
  assert.equal(ac.clarityDelta(0, 0.3).helps, true);
  assert.equal(ac.clarityDelta(0, 0).helps, false);
});

test('clarityDelta honours a caller-supplied margin', () => {
  assert.equal(ac.clarityDelta(0.4, 0.42, 10).helps, false, '5% under a 10% bar');
  assert.equal(ac.clarityDelta(0.4, 0.42, 4).helps, true, '5% over a 4% bar');
});

// ── Reference-audio sync: chart → engine score ───────────────────────────────

// Results cross the vm realm boundary, so normalise arrays before deepEqual
// (a vm-realm Array/Object fails deepStrictEqual against a test-realm literal).
const arr = (x) => Array.from(x);
const plain = (x) => JSON.parse(JSON.stringify(x));

test('chartChordList mirrors hrBar: events-with-chord win over the bar token', () => {
  const bar = { chordToken: 'C', events: [{ chord: 'Am' }, { chord: 'F' }] };
  assert.deepEqual(arr(ac.chartChordList(bar)), ['Am', 'F'], 'per-event chords, in order');
});

test('chartChordList splits a multi-chord token and strips accent/sustain flags', () => {
  assert.deepEqual(arr(ac.chartChordList({ chordToken: 'Bb_C7!' })), ['Bb', 'C7']);
  assert.deepEqual(arr(ac.chartChordList({ chordToken: 'G~' })), ['G']);
  assert.deepEqual(arr(ac.chartChordList({})), [], 'an empty bar contributes no chords');
});

test('csmpnChartToScore builds the engine score and a key→chord-index map', () => {
  // Stub the global parser the seam reads, and a chordToMidi that tags its input.
  const parseResult = {
    time: '4/4',
    sections: [{ bars: [{ chordToken: 'C' }, { chordToken: 'Am_F' }] }],
  };
  const seam = loadWith({ parseHybridChartFromCSMPN: () => parseResult });
  const midi = (sym) => (sym === 'C' ? [48, 52, 55] : [1]);
  const built = seam.csmpnChartToScore('ignored', midi);

  assert.equal(built.chordCount, 3, 'C + (Am,F) = 3 chords');
  assert.equal(built.score.bars.length, 2);
  // Bar 1: one chord fills the bar at beat 0; bar 2: two chords split evenly (beats 0, 2).
  assert.deepEqual(
    arr(built.score.bars[1].events).map((e) => e.beat),
    [0, 2],
    'a two-chord 4/4 bar splits at beats 0 and 2'
  );
  assert.deepEqual(
    arr(built.score.bars[0].events[0].midis),
    [48, 52, 55],
    'midis come from chordToMidi'
  );
  // keyToCi keys are `${barNumber}.${beat}` and map to the running chord index.
  assert.equal(built.keyToCi['1.0'], 0, 'first chord');
  assert.equal(built.keyToCi['2.0'], 1, 'second bar, first chord');
  assert.equal(built.keyToCi['2.2'], 2, 'second bar, second chord');
  assert.deepEqual(
    arr(built.score.bars[0].timeSig),
    [4, 4],
    'timeSig is [num,den] for scoreEventTimes'
  );
});

test('csmpnChartToScore returns null when there is no chart to align', () => {
  assert.equal(
    ac.csmpnChartToScore('anything', () => []),
    null,
    'no global parser → null'
  );
  const empty = loadWith({ parseHybridChartFromCSMPN: () => ({ sections: [] }) });
  assert.equal(
    empty.csmpnChartToScore('x', () => []),
    null,
    'no sections → null'
  );
  const noChords = loadWith({
    parseHybridChartFromCSMPN: () => ({ time: '4/4', sections: [{ bars: [{}] }] }),
  });
  assert.equal(
    noChords.csmpnChartToScore('x', () => []),
    null,
    'no chords → null'
  );
});

test('segmentsToCi translates alignment keys to chord indices, -1 for unknown', () => {
  const keyToCi = { '1.0': 0, '2.0': 1 };
  const segs = ac.segmentsToCi(
    [
      { sec: 0, key: '1.0' },
      { sec: 1.2, key: '2.0' },
      { sec: 3, key: null },
      { sec: 4, key: '9.9' },
    ],
    keyToCi
  );
  assert.deepEqual(plain(segs), [
    { sec: 0, ci: 0 },
    { sec: 1.2, ci: 1 },
    { sec: 3, ci: -1 },
    { sec: 4, ci: -1 },
  ]);
});

// ── Shipping ─────────────────────────────────────────────────────────────────

test('supported() is false without Web Audio rather than throwing', () => {
  assert.equal(ac.supported(), false, 'no AudioContext in the vm');
});

test('audioCapture ships', () => {
  assert.ok(siteFiles().includes('audioCapture.js'));
});

test('Play-Along aligns on drum-suppressed (HPSS) chroma by default, with an opt-out', async () => {
  let seen = null;
  const engine = {
    scoreEventTimes: () => ({ events: [], duration: 4 }),
    alignPcmToScore: (_m, _sr, _score, o) => {
      seen = o;
      return { segments: [], confidence: 0.9 };
    },
  };
  const A = loadWith({
    parseHybridChartFromCSMPN: () => ({
      time: '4/4',
      sections: [{ bars: [{ chordToken: 'C' }, { chordToken: 'G' }] }],
    }),
    RecognitionBridge: { loadEngine: async () => engine },
  });
  const pcm = { mono: new Float32Array(16000), sampleRate: 16000 };
  await A.alignReference(pcm, '| C | G |', {});
  assert.equal(seen && seen.hpss, true, 'hpss on by default');
  await A.alignReference(pcm, '| C | G |', { hpss: false });
  assert.equal(seen.hpss, false, 'and can be turned off');
});

// ── A recording → a chart, with the engine's current chord decoder ───────────

const engine = await import('../recognitionEngine.mjs');
const heard = loadWith({ RecognitionBridge: { loadEngine: async () => engine } });
const SR = 16000;
/** Strummed chords: one note list per bar, a strum on every beat. */
function strums(bars, bpm, beatsPerBar = 4) {
  const beat = Math.round((60 / bpm) * SR);
  const out = new Float32Array(beat * beatsPerBar * bars.length + SR);
  bars.forEach((midis, b) => {
    for (let k = 0; k < beatsPerBar; k++)
      for (const m of midis) {
        const f = 440 * 2 ** ((m - 69) / 12);
        const at = (b * beatsPerBar + k) * beat;
        for (let i = 0; i < beat; i++) {
          const t = i / SR;
          const env = Math.min(1, t * 200) * Math.exp(-3 * t);
          let v = 0;
          for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * f * h * t) / h ** 1.5;
          out[at + i] += v * env * 0.06;
        }
      }
  });
  return out;
}
const POP = [
  [48, 64, 67, 72],
  [43, 62, 67, 71],
  [45, 64, 69, 72],
  [41, 65, 69, 72],
];
const JAZZ = [
  [50, 60, 65, 69],
  [43, 59, 65, 74],
  [48, 59, 64, 67],
  [48, 59, 64, 67],
];
const chartLine = (csmpn) =>
  csmpn
    .split('\n')
    .filter((l) => /\|/.test(l))
    .join(' ')
    .replace(/\|[:\]]?|:\|/g, ' ')
    .trim()
    .split(/\s+/);
const header = (csmpn, name) => (csmpn.match(new RegExp(`^${name}: ?(.+)$`, 'm')) || [])[1] || null;

test('a recording is charted at its own tempo, one chord a bar', async () => {
  const res = await heard.pcmToChart(
    { mono: strums([...POP, ...POP], 100), sampleRate: SR },
    { title: 'Loop' }
  );
  const bpm = parseFloat(header(res.csmpn, 'Tempo'));
  assert.ok(Math.abs(bpm - 100) < 3, `tempo ${bpm}`);
  assert.deepEqual(chartLine(res.csmpn), ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F']);
  assert.equal(header(res.csmpn, 'Key'), 'C');
  assert.equal(res.bars, 8);
  assert.ok(Math.abs(res.bpm - 100) < 3);
  assert.equal(res.bpmHeard, true);
});

test("the player's own tempo is kept", async () => {
  const res = await heard.pcmToChart(
    { mono: strums([...POP, ...POP], 100), sampleRate: SR },
    { title: 'Loop', bpm: 50 }
  );
  assert.equal(header(res.csmpn, 'Tempo'), '50');
  assert.equal(header(res.csmpn, 'Tempo Map'), null);
  assert.equal(res.bars, 4, 'half the tempo, half the bars');
  assert.equal(res.bpmHeard, false);
});

test('sevenths are named; Simple writes no slash or extension', async () => {
  const mono = strums([...JAZZ, ...JAZZ], 110);
  const chart = await heard.pcmToChart({ mono, sampleRate: SR }, {});
  assert.deepEqual(chartLine(chart.csmpn).slice(0, 3), ['Dm7', 'G7', 'Cmaj7']);
  const simple = await heard.pcmToChart({ mono, sampleRate: SR }, { simple: true });
  assert.ok(!/\/[A-G]|9|11|13/.test(chartLine(simple.csmpn).join(' ')), simple.csmpn);
});

test('the chart vocabulary goes to the current decoder, not the old one', async () => {
  const asked = [];
  const spy = {
    ...engine,
    transcribeChords: () => assert.fail('the old decoder'),
    analyzeAudioChords: (s, sr, o) => {
      asked.push(o.vocabulary);
      return engine.analyzeAudioChords(s, sr, o);
    },
  };
  const seam = loadWith({ RecognitionBridge: { loadEngine: async () => spy } });
  const mono = strums(POP, 120);
  await seam.pcmToChart({ mono, sampleRate: SR }, {});
  await seam.pcmToChart({ mono, sampleRate: SR }, { simple: true });
  assert.deepEqual(asked, ['chart', 'basic']);
});

test('flat keys are spelled with flats, as every other import is', async () => {
  const up = (ms) => ms.map((m) => m + 8); // C G Am F → Ab Eb Fm Db
  const res = await heard.pcmToChart(
    { mono: strums([...POP, ...POP].map(up), 100), sampleRate: SR },
    {}
  );
  assert.deepEqual(chartLine(res.csmpn).slice(0, 4), ['Ab', 'Eb', 'Fm', 'Db']);
  assert.equal(header(res.csmpn, 'Key'), 'Ab');
});

test('silence is no chart', async () => {
  assert.equal(
    await heard.pcmToChart({ mono: new Float32Array(SR * 4), sampleRate: SR }, {}),
    null
  );
});

test('the import screen no longer tells the decoder 120 BPM', () => {
  const page = readFileSync(join(root, 'index.html'), 'utf8');
  const call = page.slice(
    page.indexOf('AudioCapture.pcmToChart('),
    page.indexOf("importDiagnostics.miner = 'Audio'")
  );
  assert.ok(!/bpm:/.test(call), call);
  assert.ok(!/assume 120 BPM/.test(page));
});

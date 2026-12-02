import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('..', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');

// audioPlayback.js alone — the pure chord/interval helpers need no other modules.
function loadAudio() {
  const ctx = { window: {}, console, module: { exports: {} } };
  vm.createContext(ctx);
  vm.runInContext(read('chordGrammar.js'), ctx);
  vm.runInContext(read('audioPlayback.js'), ctx);
  return ctx.window.AudioPlayback;
}

// Full stack so buildSchedule can call the real parseHybridChartFromCSMPN.
function loadStack() {
  const ctx = {
    window: {},
    console,
    document: {
      head: { appendChild() {} },
      getElementById: () => null,
      createElement: () => ({ style: {}, setAttribute() {} }),
      querySelector: () => null,
    },
    fbSettings: { barsPerRow: 4 },
    validationWarnings: [],
    notationPreference: 'flat',
    CustomEvent: class {
      constructor(t) {
        this.type = t;
      }
    },
  };
  ctx.window.document = ctx.document;
  ctx.window.dispatchEvent = () => {};
  ctx.window.addEventListener = () => {};
  vm.createContext(ctx);
  for (const f of [
    'utils.js',
    'chordProcessing.js',
    'csmpnParser.js',
    'musicXmlCore.js',
    'renderer.js',
    'importPipeline.js',
    'audioPlayback.js',
  ])
    vm.runInContext(read(f), ctx);
  return ctx.window.AudioPlayback;
}

// Array.from rebuilds the array in THIS realm (chordToMidi returns vm-realm arrays,
// whose prototype would otherwise trip deepStrictEqual).
const pcs = (midi) => Array.from(midi, (m) => ((m % 12) + 12) % 12);

test('chordToMidi builds correct pitch classes for common qualities', () => {
  const A = loadAudio();
  // C major triad → C E G (+ bass C)
  assert.deepEqual(pcs(A.chordToMidi('C')), [0, 0, 4, 7]);
  // C minor → C Eb G
  assert.deepEqual(pcs(A.chordToMidi('Cm')), [0, 0, 3, 7]);
  // C7 → C E G Bb
  assert.deepEqual(pcs(A.chordToMidi('C7')), [0, 0, 4, 7, 10]);
  // Cmaj7 → C E G B
  assert.deepEqual(pcs(A.chordToMidi('Cmaj7')), [0, 0, 4, 7, 11]);
  // half-diminished F#m7b5 → F# A C E
  assert.deepEqual(pcs(A.chordToMidi('F#m7b5')), [6, 6, 9, 0, 4]);
});

test('chordToMidi puts the slash bass at the bottom', () => {
  const A = loadAudio();
  const midi = A.chordToMidi('D/F#');
  assert.equal(pcs([midi[0]])[0], 6, 'lowest note is F# (the slash bass)');
  // and the chord itself is a D major triad above it
  assert.deepEqual(
    pcs(midi.slice(1)).sort((a, b) => a - b),
    [2, 6, 9]
  );
});

test('chordToMidi returns nothing for non-pitched tokens', () => {
  const A = loadAudio();
  assert.equal(A.chordToMidi('%').length, 0);
  assert.equal(A.chordToMidi('N.C.').length, 0);
  assert.equal(A.chordToMidi('').length, 0);
});

test('plain bars get a default groove (downbeat per bar carries the chord change)', () => {
  const A = loadStack();
  const s = A.buildSchedule('Tempo: 120\nTime: 4/4\n\n- V\n| C | Am | F | G |\n');
  assert.equal(s.tempo, 120);
  // Groove comps each bar, so there are many more strikes than one-per-bar.
  assert.ok(s.strikes.length > 4, 'grooves rather than one held chord per bar');
  // The accented downbeat (vel 1) of each bar lands at 0,2,4,6 with the bar's chord.
  const downs = s.strikes.filter((k) => k.vel === 1);
  assert.deepEqual(
    Array.from(downs, (k) => Math.round(k.t * 100) / 100),
    [0, 2, 4, 6]
  );
  assert.deepEqual(
    Array.from(downs, (k) => k.chord),
    ['C', 'Am', 'F', 'G']
  );
});

test('default groove is a beat pulse plus a softer off-beat (straight feel)', () => {
  const A = loadStack();
  const s = A.buildSchedule('Tempo: 120\nTime: 4/4\n\n- V\n| C |\n');
  // 4 beats × (on + off) = 8 strikes; straight off-beats at .25/.75/etc.
  assert.equal(s.strikes.length, 8);
  const times = Array.from(s.strikes, (k) => Math.round(k.t * 1000) / 1000);
  assert.deepEqual(times, [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75]);
  // off-beats are softer than beats
  assert.ok(s.strikes[1].vel < s.strikes[0].vel);
});

test('swing/blues and compound meters shuffle the off-beats', () => {
  const A = loadStack();
  const s = A.buildSchedule('Style: Slow Blues Swing\nTempo: 90\nTime: 12/8\n\n- V\n| Bb7 |\n');
  // 4 dotted-quarter pulses at 0,1,2,3s; off-beats SWUNG to ~0.66 of the beat.
  const onbeats = s.strikes.filter((k) => k.vel >= 0.8);
  assert.deepEqual(
    Array.from(onbeats, (k) => Math.round(k.t * 100) / 100),
    [0, 1, 2, 3]
  );
  // first off-beat is at ~0.66s (swung), not 0.5s (straight)
  const off = s.strikes.find((k) => k.vel < 0.6);
  assert.ok(Math.abs(off.t - 0.66) < 0.03, `swung off-beat near 0.66s, got ${off.t}`);
});

test('buildSchedule follows the notated hybrid rhythm', () => {
  const A = loadStack();
  const s = A.buildSchedule(
    'Tempo: 120\nTime: 4/4\n\n- V\n| C | G |\n{hybrid\nb1: 1:q(C) 2:e 2&:e 3:q 4:q\nb2: 1:h(G) 3:h\n}'
  );
  // bar 1 = 5 hits, bar 2 = 2 hits
  assert.equal(s.strikes.length, 7);
  // first hit at t=0, the "2&" hit at t=0.75 (beat 2.5 × 0.5s)
  assert.equal(Math.round(s.strikes[0].t * 100) / 100, 0);
  assert.equal(Math.round(s.strikes[2].t * 100) / 100, 0.75);
  // bar 2 half-note G at t=2.0 lasting 1.0s
  const g = s.strikes.find((k) => k.chord === 'G');
  assert.equal(Math.round(g.t * 100) / 100, 2);
  assert.equal(Math.round(g.dur * 100) / 100, 1);
});

test('buildSchedule holds the previous chord through a % repeat bar', () => {
  const A = loadStack();
  const s = A.buildSchedule('Tempo: 120\nTime: 4/4\n\n- V\n| C | % |\n');
  const downs = s.strikes.filter((k) => k.vel === 1);
  assert.equal(downs.length, 2, 'one accented downbeat per bar');
  assert.equal(downs[1].chord, 'C', '% bar repeats the previous chord');
});

test('buildSchedule respects compound-meter bar length (12/8)', () => {
  const A = loadStack();
  // 12/8 at 120 BPM → 6 quarter-units/bar × 0.5s = 3s per bar; 2 bars → 6s total
  const s = A.buildSchedule('Tempo: 120\nTime: 12/8\n\n- V\n| Bb7 | Eb7 |\n');
  assert.equal(Math.round(s.duration * 100) / 100, 6);
  // second bar's accented downbeat lands at the bar boundary (3s)
  const downs = s.strikes.filter((k) => k.vel === 1);
  assert.equal(Math.round(downs[1].t * 100) / 100, 3);
  assert.equal(downs[1].chord, 'Eb7');
});

// ── Chord voicings against the shared table ──────────────────────────────────
//
// The synth used to parse qualities with its own regex, and got the whole jazz
// palette wrong: `6/9` failed to parse at all and played SILENCE, while `add9`,
// `7sus4`, `7b9` and `7#9` all collapsed to a plain dominant 9. Every one of
// those appears in a Steely Dan "Peg" chart decoded from audio, so most of that
// tune played either nothing or the wrong chord. Voicings now come from
// chordTheory.js, which already had them right.

/** audioPlayback WITH chordTheory present — how the app actually loads. */
function loadAudioWithTheory() {
  const ctx = { window: {}, console, module: { exports: {} } };
  vm.createContext(ctx);
  vm.runInContext(read('chordTheory.js'), ctx);
  vm.runInContext(read('audioPlayback.js'), ctx);
  return ctx.window.AudioPlayback;
}

const AP = loadAudioWithTheory();

/** Root-relative interval set of a token's voicing (bass note excluded). */
function ivals(token) {
  const midis = Array.from(AP.chordToMidi(token) || []);
  if (midis.length < 2) return null;
  const root = midis[1];
  return [...new Set(midis.slice(1).map((m) => (m - root + 144) % 12))].sort((a, b) => a - b);
}

test('the 6/9 family voices as a 6/9 — it used to be silent', () => {
  for (const tok of ['C6/9', 'C6add9', 'C69']) {
    assert.deepEqual(ivals(tok), [0, 2, 4, 7, 9], `${tok} is root/9/3rd/5th/6th`);
  }
  assert.ok(Array.from(AP.chordToMidi('C6/9')).length > 0, 'not silent');
});

test('add9 has no seventh — it used to gain a flat 7', () => {
  assert.deepEqual(ivals('Cadd9'), [0, 2, 4, 7]);
  assert.deepEqual(ivals('Gadd9'), [0, 2, 4, 7], 'as it appears in the Peg chart');
});

test('a suspended dominant keeps its 4th — it used to sound a major 3rd', () => {
  assert.deepEqual(ivals('C7sus4'), [0, 5, 7, 10]);
  assert.deepEqual(ivals('G7sus4'), [0, 5, 7, 10]);
  assert.deepEqual(ivals('C9sus4'), [0, 2, 5, 7, 10]);
});

test('altered ninths are altered — they used to flatten to a natural 9', () => {
  assert.deepEqual(ivals('C7b9'), [0, 1, 4, 7, 10], 'flat 9');
  assert.deepEqual(ivals('C7#9'), [0, 3, 4, 7, 10], 'sharp 9 (the Hendrix chord)');
  assert.notDeepEqual(ivals('C7b9'), ivals('C7#9'), 'the two alterations must differ');
});

test('the plain palette is unchanged — this was additive, not a rewrite', () => {
  assert.deepEqual(ivals('C'), [0, 4, 7]);
  assert.deepEqual(ivals('Cm'), [0, 3, 7]);
  assert.deepEqual(ivals('C7'), [0, 4, 7, 10]);
  assert.deepEqual(ivals('Cmaj7'), [0, 4, 7, 11]);
  assert.deepEqual(ivals('Cm7'), [0, 3, 7, 10]);
  assert.deepEqual(ivals('C6'), [0, 4, 7, 9]);
  assert.deepEqual(ivals('Cm7b5'), [0, 3, 6, 10]);
  assert.deepEqual(ivals('C9'), [0, 2, 4, 7, 10]);
});

test('a slash bass still sounds below the voicing, and 6/9 keeps its bass', () => {
  const slash = Array.from(AP.chordToMidi('C/E'));
  assert.equal(slash[0] % 12, 4, 'E in the bass');
  assert.ok(slash[0] < slash[1], 'below the voicing');
  // The case that used to fail outright: a quality slash AND a bass slash.
  const both = Array.from(AP.chordToMidi('C6/9/G'));
  assert.equal(both[0] % 12, 7, 'G in the bass');
  assert.deepEqual(ivals('C6/9/G'), [0, 2, 4, 7, 9], 'quality survives the bass split');
});

test('non-chords stay silent rather than voicing something', () => {
  for (const tok of ['%', 'N.C.', '', '   ']) {
    assert.deepEqual(Array.from(AP.chordToMidi(tok)), [], `${JSON.stringify(tok)} is silent`);
  }
});

test('an extension the table lacks still sounds, via the structural fallback', () => {
  // 13ths are not in CHORD_PATTERNS; they must approximate, not go quiet.
  const m = Array.from(AP.chordToMidi('C13'));
  assert.ok(m.length > 2, 'C13 still voices something');
});

test('the schedule carries each bar’s start (Phase 6 bar highlight) and barAt finds the sounding bar', () => {
  const A = loadStack();
  const s = A.buildSchedule('Title: T\nTempo: 120\nTime: 4/4\n\n- A\n| C | G | Am | F |\n');
  const starts = Array.from(s.barStarts);
  assert.deepEqual(starts, [0, 2, 4, 6], 'four 4/4 bars at 120 = 2 s each');
  assert.equal(A.barAt(starts, -0.1), -1);
  assert.equal(A.barAt(starts, 0), 0);
  assert.equal(A.barAt(starts, 1.99), 0);
  assert.equal(A.barAt(starts, 2), 1);
  assert.equal(A.barAt(starts, 7.5), 3);
  assert.equal(A.barAt(starts, 99), 3);
  assert.equal(A.barAt([], 1), -1);
  assert.equal(A.barAt(null, 1), -1);
  // A "%" bar still counts as a bar (it sounds; the page draws it).
  assert.equal(A.buildSchedule('Tempo: 120\n\n| C | % | G |\n').barStarts.length, 3);
});

// ── Playable register, bass line, pulse (2026-12-01) ─────────────────────────
//
// Reported: ▶ Play "just gives a sort of humming and never follows a pattern".
// Measured on the old synth (offline render of the real player): RMS −35 dBFS,
// 92 % of the energy below 300 Hz — a phone speaker plays almost none of that.
// voiceChord moves the comp to F3..F#5 and the bass to E2..Eb3; buildSchedule
// adds a root–fifth bass line and a hi-hat pulse so the groove is audible.

test('voiceChord puts the comp where small speakers play and the bass in E2..Eb3', () => {
  for (const tok of ['C', 'F#m7', 'Bb7', 'Ebmaj7', 'Ab', 'E7b9', 'G13', 'B/D#', 'C6/9']) {
    const v = AP.voiceChord(tok);
    assert.ok(v, tok);
    const comp = Array.from(v.comp);
    assert.ok(
      Math.min(...comp) >= 53 && Math.max(...comp) <= 80,
      `${tok} comp in F3..G#5: ${comp}`
    );
    assert.ok(comp.length <= 4, `${tok} keeps at most four comp notes`);
    assert.ok(v.bass >= 40 && v.bass <= 51, `${tok} bass in E2..Eb3: ${v.bass}`);
    assert.ok(v.bass < Math.min(...comp), `${tok} bass under the comp`);
  }
});

test('voiceChord keeps the chord tones; a 5-tone chord drops the root (the bass has it)', () => {
  const pcsOf = (a) => [...new Set(Array.from(a, (m) => m % 12))].sort((x, y) => x - y);
  assert.deepEqual(pcsOf(AP.voiceChord('C').comp), [0, 4, 7]);
  assert.deepEqual(pcsOf(AP.voiceChord('Cmaj7').comp), [0, 4, 7, 11]);
  const c9 = AP.voiceChord('C9');
  assert.deepEqual(pcsOf(c9.comp), [2, 4, 7, 10], 'rootless C9');
  assert.equal(c9.bass % 12, 0, 'the root is in the bass');
  assert.equal(AP.voiceChord('D/F#').bass % 12, 6, 'slash bass');
  assert.equal(
    AP.voiceChord('Bm7b5').fifth % 12,
    5,
    'the fifth of a half-diminished chord is its b5'
  );
  for (const tok of ['%', 'N.C.', '']) assert.equal(AP.voiceChord(tok), null, `${tok} is silent`);
});

test('the comp strikes now sound in the playable register', () => {
  const A = loadStackWithTheory();
  const s = A.buildSchedule('Tempo: 120\nTime: 4/4\n\n- V\n| C | Am | F | G |\n');
  for (const k of s.strikes)
    assert.ok(Math.min(...Array.from(k.midi)) >= 53, `${k.chord}: ${Array.from(k.midi)}`);
});

test('a plain chart gets a root–fifth bass line: 1 and 3 in 4/4, one root per chord change', () => {
  const A = loadStackWithTheory();
  const s = A.buildSchedule('Tempo: 120\nTime: 4/4\n\n- V\n| C | G_D |\n');
  const t = Array.from(s.bass, (b) => Math.round(b.t * 100) / 100);
  assert.deepEqual(t, [0, 1, 2, 3], 'C root, C fifth, G root (beat 1), D root (beat 3)');
  assert.deepEqual(
    Array.from(s.bass, (b) => b.midi % 12),
    [0, 7, 7, 2]
  );
  // legato: each note lasts (almost) until the next
  assert.ok(Math.abs(s.bass[0].dur - 0.92) < 0.01);
  assert.ok(s.bass[3].dur > 0.8, 'the last note rings to the end of its bar');
});

test('compound and waltz meters: 12/8 plays root + fifth on pulses 1 and 3, 3/4 the root only', () => {
  const A = loadStackWithTheory();
  const s12 = A.buildSchedule('Tempo: 60\nTime: 12/8\n\n- V\n| Bb7 |\n');
  assert.deepEqual(
    Array.from(s12.bass, (b) => Math.round(b.t * 100) / 100),
    [0, 3],
    'dotted-quarter pulses 1 and 3 at 60 bpm'
  );
  const s3 = A.buildSchedule('Tempo: 120\nTime: 3/4\n\n- V\n| C | F |\n');
  assert.deepEqual(
    Array.from(s3.bass, (b) => Math.round(b.t * 100) / 100),
    [0, 1.5]
  );
});

test('an N.C. bar silences the bass at its bar line; the pulse keeps time through it', () => {
  const A = loadStackWithTheory();
  const s = A.buildSchedule('Tempo: 120\nTime: 4/4\n\n- V\n| C | N.C. | G |\n');
  const fifth = s.bass[1]; // C's fifth on beat 3 of bar 1
  assert.ok(fifth.t + fifth.dur <= 2 + 1e-9, 'the C bass stops by the N.C. bar line');
  assert.equal(Math.round(s.bass[2].t * 100) / 100, 4, 'next bass note is G on bar 3');
  assert.equal(s.hats.length, 3 * 4 * 2, 'a hi-hat on every pulse and off-beat, N.C. bar included');
});

test('notated rhythm: the bass plays the bar’s first hit and each chord change; muted hits stay muted', () => {
  const A = loadStackWithTheory();
  const s = A.buildSchedule(
    'Tempo: 120\nTime: 4/4\n\n- V\n| C | G |\n{hybrid\nb1: 1:q(C) 2:e 2&:e 3:q(F) 4:qx\nb2: 1:h(G) 3:h\n}'
  );
  assert.deepEqual(
    Array.from(s.bass, (b) => Math.round(b.t * 100) / 100),
    [0, 1, 2]
  );
  assert.deepEqual(
    Array.from(s.bass, (b) => b.midi % 12),
    [0, 5, 7]
  );
  assert.equal(s.strikes.filter((k) => k.muted).length, 1);
});

/** Full stack WITH chordTheory (how index.html loads it). */
function loadStackWithTheory() {
  const ctx = {
    window: {},
    console,
    document: {
      head: { appendChild() {} },
      getElementById: () => null,
      createElement: () => ({ style: {}, setAttribute() {} }),
      querySelector: () => null,
    },
    fbSettings: { barsPerRow: 4 },
    validationWarnings: [],
    notationPreference: 'flat',
    CustomEvent: class {
      constructor(t) {
        this.type = t;
      }
    },
  };
  ctx.window.document = ctx.document;
  ctx.window.dispatchEvent = () => {};
  ctx.window.addEventListener = () => {};
  vm.createContext(ctx);
  for (const f of [
    'utils.js',
    'chordTheory.js',
    'chordProcessing.js',
    'csmpnParser.js',
    'musicXmlCore.js',
    'renderer.js',
    'importPipeline.js',
    'audioPlayback.js',
  ])
    vm.runInContext(read(f), ctx);
  const api = ctx.window.AudioPlayback;
  api.__parse = ctx.window.parseHybridChartFromCSMPN;
  return api;
}

// ── The runtime, against a fake AudioContext ─────────────────────────────────

function fakeAudio() {
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    setTargetAtTime() {},
    exponentialRampToValueAtTime() {},
  });
  const created = { osc: 0, noise: 0, stopped: 0 };
  const timers = [];
  class FakeCtx {
    constructor() {
      this.currentTime = 0;
      this.state = 'running';
      this.sampleRate = 44100;
      this.destination = {};
    }
    createGain() {
      return { gain: param(), connect() {} };
    }
    createDynamicsCompressor() {
      return {
        threshold: param(),
        knee: param(),
        ratio: param(),
        attack: param(),
        release: param(),
        connect() {},
      };
    }
    createBiquadFilter() {
      return { type: '', Q: param(), frequency: param(), connect() {} };
    }
    createBuffer(c, n) {
      return { getChannelData: () => new Float32Array(n) };
    }
    createOscillator() {
      created.osc++;
      return {
        type: '',
        frequency: param(),
        connect() {},
        start() {},
        stop() {
          created.stopped++;
        },
      };
    }
    createBufferSource() {
      return {
        connect() {},
        start(at, off, dur) {
          if (dur) created.noise++;
        },
        stop() {
          created.stopped++;
        },
      };
    }
    resume() {
      return Promise.resolve();
    }
  }
  const navigator = { audioSession: { type: 'auto' } };
  const ctx = {
    window: { AudioContext: FakeCtx },
    navigator,
    console,
    module: { exports: {} },
    setTimeout: (fn, ms) => {
      timers.push({ fn, ms });
      return timers.length;
    },
    clearTimeout: (id) => {
      if (timers[id - 1]) timers[id - 1].fn = null;
    },
  };
  vm.createContext(ctx);
  vm.runInContext(read('chordTheory.js'), ctx);
  vm.runInContext(read('audioPlayback.js'), ctx);
  return { A: ctx.window.AudioPlayback, created, timers, navigator };
}

function longSchedule() {
  const strikes = [],
    bass = [],
    hats = [];
  for (let i = 0; i < 400; i++) {
    strikes.push({ t: i * 0.25, dur: 0.2, midi: [60, 64, 67], vel: 0.8 });
    hats.push({ t: i * 0.25, vel: 0.5 });
    if (i % 4 === 0) bass.push({ t: i * 0.25, dur: 0.9, midi: 48, vel: 1 });
  }
  return { tempo: 120, duration: 100, strikes, bass, hats, barStarts: [0] };
}

test('the player schedules ahead in windows, not the whole song at once', () => {
  const { A, created, timers } = fakeAudio();
  const p = A.createPlayer();
  const ctx = p.ensureCtx();
  const base = created.osc;
  assert.ok(p.play(longSchedule(), null));
  // First pump: only what is due in the next second (≈4 strikes × 3 notes + 1 bass).
  const first = created.osc - base;
  assert.ok(first > 0 && first <= 20, `first window created ${first} oscillators, not ~1,300`);
  // Advance the clock 1 s and run the next pump: the window moves forward.
  ctx.currentTime = 1.0;
  const pending = timers.filter((t) => t.fn && t.ms === 200); // the pump (the end-of-song timer is the other one)
  pending[pending.length - 1].fn();
  assert.ok(created.osc - base > first && created.osc - base <= 40, 'the next window, and only it');
  p.stop();
  assert.equal(p.liveCount(), 0, 'stop clears every scheduled source');
});

test('a note the pump reaches too late is dropped, not started late in a pile', () => {
  const { A, created, timers } = fakeAudio();
  const p = A.createPlayer();
  const ctx = p.ensureCtx();
  p.play(longSchedule(), null);
  const before = created.osc;
  ctx.currentTime = 30; // the tab was throttled for 30 s
  const pending = timers.filter((t) => t.fn && t.ms === 200); // the pump (the end-of-song timer is the other one)
  pending[pending.length - 1].fn();
  const made = created.osc - before;
  assert.ok(made <= 20, `only the notes still due are created after a stall (${made})`);
  p.stop();
});

test('play claims the iOS "playback" audio session (silent switch) and stop restores it', () => {
  const { A, navigator } = fakeAudio();
  const p = A.createPlayer();
  p.play(longSchedule(), null);
  assert.equal(navigator.audioSession.type, 'playback');
  p.stop();
  assert.equal(navigator.audioSession.type, 'auto');
});

test('offline rendering can schedule everything (lookahead: Infinity)', () => {
  const { A, created } = fakeAudio();
  const p = A.createPlayer({ lookahead: Infinity });
  p.ensureCtx();
  const base = created.osc;
  p.play(longSchedule(), null);
  assert.equal(created.osc - base, 400 * 3 + 100);
});

// ── {hybrid} positions count the meter's unit (eighths in 12/8, halves in 2/2) ─

test('2/2: quarters on 1, 1&, 2, 2& all play — "1&" used to be dropped as overlapping', () => {
  const A = loadStackWithTheory();
  const s = A.buildSchedule(
    'Tempo: 120\nTime: 2/2\n\n- V\n| C |\n{hybrid\nb1: 1:q(C) 1&:q(F) 2:q(G) 2&:q(C)\n}'
  );
  assert.deepEqual(
    Array.from(s.strikes, (k) => Math.round(k.t * 100) / 100),
    [0, 0.5, 1, 1.5]
  );
  assert.deepEqual(
    Array.from(s.strikes, (k) => k.chord),
    ['C', 'F', 'G', 'C']
  );
});

test('12/8: dotted-quarter pulses on eighths 1 4 7 10 play on the pulse; overlapping quarters are caught', () => {
  const A = loadStackWithTheory();
  const s = A.buildSchedule(
    'Tempo: 60\nTime: 12/8\n\n- V\n| C |\n{hybrid\nb1: 1:q(C) 4:q(F) 7:q(G) 10:q(C)\n}'
  );
  assert.deepEqual(
    Array.from(s.strikes, (k) => Math.round(k.t * 100) / 100),
    [0, 1.5, 3, 4.5]
  );
  // A quarter is two eighths: a hit on eighth 2 overlaps a quarter on 1 (it used to pass, comparing quarters to eighths).
  const h = A.__parse('Time: 12/8\n\n- V\n| C |\n{hybrid\nb1: 1:q(C) 2:q 4:q\n}');
  assert.deepEqual(
    Array.from(h.sections[0].bars[0].events, (e) => e.beat),
    [1, 4]
  );
  assert.ok(h.warnings.some((w) => /overlaps/.test(w)));
});

// ── Codex review on #395 ─────────────────────────────────────────────────────

test('an N.C. segment inside a bar ends the bass where it starts (and a hybrid N.C. hit does too)', () => {
  const A = loadStackWithTheory();
  const s = A.buildSchedule('Tempo: 120\nTime: 4/4\n\n- V\n| C_N.C. | G |\n');
  assert.ok(
    s.bass[0].t === 0 && s.bass[0].t + s.bass[0].dur <= 1 + 1e-9,
    `C bass stops by beat 3, got dur ${s.bass[0].dur}`
  );
  const h = A.buildSchedule(
    'Tempo: 120\nTime: 4/4\n\n- V\n| C |\n{hybrid\nb1: 1:q(C) 2:q(N.C.) 3:q(C)\n}'
  );
  assert.deepEqual(
    Array.from(h.bass, (b) => b.t),
    [0, 1],
    'C, silence on the N.C. hit, then C re-attacks'
  );
  assert.ok(h.bass[0].dur <= 0.5 + 1e-9, 'the first C ends where N.C. begins');
});

test('a song that plays to its end gives the audio session back, with or without an end callback', () => {
  for (const withCb of [true, false]) {
    const { A, timers, navigator } = fakeAudio();
    const p = A.createPlayer();
    let ended = 0;
    p.play(longSchedule(), withCb ? () => ended++ : null);
    assert.equal(navigator.audioSession.type, 'playback');
    const end = timers.filter((t) => t.fn && t.ms === (100 + 0.5) * 1000);
    assert.equal(end.length, 1, `one end-of-song timer (callback: ${withCb})`);
    end[0].fn();
    assert.equal(navigator.audioSession.type, 'auto', `session restored (callback: ${withCb})`);
    assert.equal(ended, withCb ? 1 : 0);
    assert.equal(p.elapsed(), -1, 'not playing any more');
  }
});

test('meter change: each bar plays for its own meter (contract gap B, 2026-12-01)', () => {
  const A = loadStack();
  const src = 'Title: M\nTime: 4/4\nTempo: 120\n\n- A\nC | 3:4 F | G | 4:4 C ||\n';
  const s = A.buildSchedule(src);
  // 4/4 = 2 s at 120 bpm, 3/4 = 1.5 s
  assert.deepEqual(
    Array.from(s.barStarts, (t) => Math.round(t * 1000) / 1000),
    [0, 2, 3.5, 5]
  );
  assert.equal(Math.round(s.duration * 1000) / 1000, 7);
  // the 3/4 bars comp 3 pulses each (strikes on the beats of F at 2.0/2.5/3.0 s)
  const onF = s.strikes
    .filter((x) => x.t >= 2 - 1e-9 && x.t < 3.5 - 1e-9 && x.vel >= 0.8)
    .map((x) => x.t);
  assert.deepEqual(
    Array.from(onF, (t) => Math.round(t * 1000) / 1000),
    [2, 2.5, 3]
  );
});

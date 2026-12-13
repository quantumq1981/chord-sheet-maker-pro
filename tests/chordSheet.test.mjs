import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Phase 7 — the chord sheet's pure core (chordSheet.js). Loaded with the render stack so the
// occurrences found in the chart TEXT can be checked against the chords the fake book DRAWS.
function load() {
  const root = new URL('..', import.meta.url);
  const read = (f) => readFileSync(new URL(f, root), 'utf8');
  const context = {
    window: {},
    document: {
      querySelector: () => null,
      createElement: () => ({ click() {}, setAttribute() {}, style: {} }),
      body: { appendChild() {} },
    },
    fbSettings: { fgColor: '#111', bgColor: '#fff', chordColor: '#04c', barsPerRow: 4 },
    validationWarnings: [],
    notationPreference: 'sharp',
    console,
  };
  vm.createContext(context);
  for (const f of [
    'chordGrammar.js',
    'utils.js',
    'chordProcessing.js',
    'csmpnParser.js',
    'importPipeline.js',
    'musicXmlCore.js',
    'renderer.js',
    'audioPlayback.js',
    'chordSheet.js',
  ])
    vm.runInContext(read(f), context);
  return context;
}
const ctx = load();
const CS = ctx.window.ChordSheet;
const tokensOf = (occ) => Array.from(occ, (o) => o.token);
const drawn = (text) =>
  Array.from(ctx.renderDoc(ctx.parseCSMPN(text)).matchAll(/data-chord="([^"]*)"/g), (m) =>
    m[1].replace(/&amp;/g, '&')
  );

const CHART = `Title: Demo
Key: C
Time: 4/4
Tempo: 120

- Verse
| C | Am7 | Dm7_G7 | C |
; when the night has come
| F | % | "Intro"G7? | N.C. |
{tab
  G: 3,2,0,0,0,3
}
= Chorus
|: Bb_C7 | Eb6/9 :|
`;

test('chordOccurrences finds every chord on bar lines, in order, and skips headers, lyrics, labels and blocks', () => {
  assert.deepEqual(tokensOf(CS.chordOccurrences(CHART)), [
    'C',
    'Am7',
    'Dm7',
    'G7',
    'C',
    'F',
    'G7',
    'Bb',
    'C7',
    'Eb6/9',
  ]);
});

test('each occurrence points at its own text', () => {
  for (const o of CS.chordOccurrences(CHART)) assert.equal(CHART.slice(o.start, o.end), o.token);
});

test('the occurrences found in the text are the chords the fake book draws', () => {
  assert.deepEqual(drawn(CHART), tokensOf(CS.chordOccurrences(CHART)));
  assert.equal(CS.isAligned(CHART, drawn(CHART)), true);
});

test('isAligned is false when the drawing differs (a repeat expanded, a token the scan does not know)', () => {
  assert.equal(CS.isAligned(CHART, drawn(CHART).slice(1)), false);
  assert.equal(CS.isAligned(CHART, ['D', ...drawn(CHART).slice(1)]), false);
});

test('replaceOccurrence changes that one chord only, leaving annotations and suffixes', () => {
  const occ = CS.chordOccurrences(CHART);
  const g = occ.findIndex(
    (o) => o.token === 'G7' && CHART.slice(o.start - 7, o.start) === '"Intro"'
  );
  const out = CS.replaceOccurrence(CHART, occ[g], 'G13');
  assert.match(out, /"Intro"G13\? \|/);
  assert.match(out, /Dm7_G7/); // the other G7 is untouched
  const second = CS.replaceOccurrence(CHART, occ[4], 'Cmaj7');
  assert.equal(CS.chordOccurrences(second)[0].token, 'C');
  assert.equal(CS.chordOccurrences(second)[4].token, 'Cmaj7');
  assert.match(second, /^Key: C$/m); // the header is never a chord
});

test('replaceEvery changes every copy of the chord (same chord name, any spelling) and counts them', () => {
  const r = CS.replaceEvery(CHART, 'C', 'Cmaj7');
  assert.equal(r.count, 2);
  assert.deepEqual(
    tokensOf(CS.chordOccurrences(r.text)).filter((t) => t.startsWith('C')),
    ['Cmaj7', 'Cmaj7', 'C7']
  );
  assert.match(r.text, /^Key: C$/m);
  const g = CS.replaceEvery(CHART, 'G7', 'G9');
  assert.equal(g.count, 2);
  assert.equal(CS.countEvery(CHART, 'Bb'), 1);
});

test('describeChord gives the notes with intervals, the bass, and refuses a non-chord', () => {
  const d = CS.describeChord('C7/E');
  assert.equal(d.symbol, 'C7/E');
  assert.deepEqual(
    Array.from(d.notes, (n) => `${n.name} ${n.interval}`),
    ['C R', 'E 3', 'G 5', 'Bb b7']
  );
  assert.equal(d.bass, 'E');
  const m = CS.describeChord('F#m7b5');
  assert.deepEqual(
    Array.from(m.notes, (n) => n.name),
    ['F#', 'A', 'C', 'E']
  );
  assert.equal(CS.describeChord('N.C.'), null);
  assert.equal(CS.describeChord('hello'), null);
});

test('hearSchedule is one strike of the chord with its bass, and nothing for a non-chord', () => {
  const s = CS.hearSchedule('Cmaj7', ctx.window.AudioPlayback);
  assert.equal(s.strikes.length, 1);
  assert.ok(s.strikes[0].midi.length >= 3);
  assert.equal(s.bass.length, 1);
  assert.equal(s.bass[0].midi % 12, 0);
  assert.equal(s.hats.length, 0);
  assert.equal(CS.hearSchedule('N.C.', ctx.window.AudioPlayback), null);
});

test('alsoReadAs: other names for exactly the same notes — never a chord that adds or drops one', () => {
  const fake = () => ({
    symbol: 'Am7/C',
    alternatives: [
      { symbol: 'C6', confidence: 1 },
      { symbol: 'C6/9', confidence: 0.8 },
      { symbol: 'Am9', confidence: 0.6 },
    ],
  });
  assert.deepEqual(Array.from(CS.alsoReadAs('C6', fake)), ['Am7/C']);
  assert.deepEqual(Array.from(CS.alsoReadAs('C6', () => null)), []);
  assert.deepEqual(
    Array.from(
      CS.alsoReadAs('C6', () => {
        throw new Error('x');
      })
    ),
    []
  );
});

test('alsoReadAs with the real engine: C6 reads as Am7/C and nothing with other notes', async () => {
  const engine = await import(new URL('../recognitionEngine.mjs', import.meta.url));
  const names = Array.from(CS.alsoReadAs('C6', engine.readChord, ctx.window.AudioPlayback));
  assert.ok(names.includes('Am7/C'), names.join(' '));
  assert.ok(!names.includes('C6/9') && !names.includes('Am9'), names.join(' '));
});

test('a {…} block spanning lines is never read as chords', () => {
  assert.deepEqual(tokensOf(CS.chordOccurrences('{vt\nC D E\n}\n| F | G |')), ['F', 'G']);
  assert.deepEqual(tokensOf(CS.chordOccurrences('{c: Am}\n| F |')), ['F']);
});

test('a quoted annotation with spaces is one piece of its beat: its words are never chords (Codex on #409)', () => {
  const t = '| "Play C softly"G7 | C |';
  assert.deepEqual(tokensOf(CS.chordOccurrences(t)), ['G7', 'C']);
  assert.equal(CS.replaceEvery(t, 'C', 'Dm').text, '| "Play C softly"G7 | Dm |');
  assert.deepEqual(drawn(t), ['G7', 'C']);
});

test('chartToken: a validated name with its spaces removed, so the chart reads it as one chord (Codex on #409)', () => {
  assert.equal(CS.chartToken('C maj7'), 'Cmaj7');
  assert.equal(CS.chartToken(' C / E '), 'C/E');
  assert.equal(CS.chartToken('Bb7'), 'Bb7');
  assert.equal(CS.chartToken('hello world'), null);
  assert.equal(CS.chartToken(''), null);
});

test('alsoReadAs: the engine’s own best reading counts only when it is exact (Codex on #409)', async () => {
  const fake = () => ({
    symbol: 'C7b9',
    confidence: 0.67,
    alternatives: [{ symbol: 'Edim7/C', confidence: 1 }],
  });
  assert.deepEqual(Array.from(CS.alsoReadAs('C7alt', fake)), ['Edim7/C']);
  const engine = await import(new URL('../recognitionEngine.mjs', import.meta.url));
  const AP = ctx.window.AudioPlayback;
  const midis = Array.from(AP.chordToMidi('C7alt'));
  const pcs = (m) => [...new Set(m.map((x) => ((x % 12) + 12) % 12))].sort().join();
  for (const nm of CS.alsoReadAs('C7alt', engine.readChord, AP))
    assert.equal(pcs(Array.from(AP.chordToMidi(nm))), pcs(midis), nm);
});

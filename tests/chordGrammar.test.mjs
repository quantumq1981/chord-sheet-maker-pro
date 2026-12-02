/*
 * Family chord-name grammar (docs/CHORD-GRAMMAR.md) — Chord Sheet Maker Pro side.
 *  1. chordGrammar.js is the generated wrapper around the pinned block (same bytes as
 *     Tab-Translator-Pro's engine.tsx), and chord-grammar-cases.json matches its pin;
 *  2. the grammar reads every conformance case as written there;
 *  3. every chord-name reader on the real page (same script order as index.html) agrees with
 *     the grammar: split, ▶ Play, ABC, MusicXML <harmony>, chart display, transpose, import and
 *     lyric-page chord detection — and every name this app WRITES reads back as its own chord;
 *  4. index.html / the service worker / CI ship chordGrammar.js before its readers;
 *  5. sibling Tab-Translator-Pro / chord-sheet-maker checkouts (if present) hold the same block,
 *     cases and doc.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { extractBlock, wrap } from '../scripts/sync-chord-grammar.mjs';

const root = new URL('..', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

const doc = read('docs/CHORD-GRAMMAR.md');
const pins = [...doc.matchAll(/`([0-9a-f]{64})`/g)].map((m) => m[1]);
const casesText = read('chord-grammar-cases.json');
const D = JSON.parse(casesText);

// The page's script order (index.html) for every module that reads chord names.
function loadPage() {
  const ctx = {
    console,
    fbSettings: {
      maj7Style: 'maj7',
      minorStyle: 'm',
      dimStyle: 'dim',
      halfDimStyle: 'm7b5',
      barsPerRow: 4,
      includeLyrics: false,
    },
    document: undefined,
    setTimeout,
    clearTimeout,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of [
    'utils.js',
    'chordGrammar.js',
    'chordTheory.js',
    'chordProcessing.js',
    'csmpnParser.js',
    'musicXmlCore.js',
    'audioPlayback.js',
    'lyricsView.js',
    'performanceLyrics.js',
    'abcSuite.js',
    'importPipeline.js',
  ]) {
    vm.runInContext(read(f), ctx, { filename: f });
  }
  return ctx;
}
const P = loadPage();
const G = P.ChordGrammar;
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pcOf = (n) => {
  const s = String(n).replace('♭', 'b').replace('♯', '#');
  return (PC[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0) + 12) % 12;
};
// values from the vm realm compared as plain JSON (cross-realm arrays fail deepEqual)
const plain = (a) => JSON.parse(JSON.stringify(a));
const set = (a) => [...new Set([...a].map((x) => ((x % 12) + 12) % 12))].sort((x, y) => x - y);
const valid = D.cases.filter(([, w]) => Array.isArray(w)).map(([n]) => n);

test('chordGrammar.js is the pinned family block, wrapped', () => {
  const file = read('chordGrammar.js');
  const block = extractBlock(file);
  assert.equal(sha(block), pins[0], 'grammar block sha256 = the pin in docs/CHORD-GRAMMAR.md');
  assert.equal(
    file,
    wrap(block),
    'chordGrammar.js is exactly the generated wrapper (no hand edits)'
  );
  assert.equal(sha(casesText), pins[1], 'chord-grammar-cases.json sha256 = the pin');
  assert.equal(G.VERSION, 1);
});

test('the sibling Tab-Translator-Pro checkout (if present) holds the same block, cases and doc', (t) => {
  const ttp = ['../Tab-Translator-Pro/', '../tab-translator-pro/']
    .map((p) => new URL(p, root))
    .find((u) => fs.existsSync(new URL('engine.tsx', u)));
  if (!ttp) return t.skip('no sibling checkout — the contract skill checks this');
  assert.equal(
    extractBlock(fs.readFileSync(new URL('engine.tsx', ttp), 'utf8')),
    extractBlock(read('chordGrammar.js'))
  );
  assert.equal(fs.readFileSync(new URL('chord-grammar-cases.json', ttp), 'utf8'), casesText);
  assert.equal(fs.readFileSync(new URL('docs/CHORD-GRAMMAR.md', ttp), 'utf8'), doc);
});

test('the sibling chord-sheet-maker checkout (if present) holds the same block, cases and doc', (t) => {
  const csm = new URL('../chord-sheet-maker/', root);
  if (!fs.existsSync(new URL('src/chordGrammar/chordGrammar.js', csm)))
    return t.skip('no sibling checkout — the contract skill checks this with --csm');
  assert.equal(
    extractBlock(fs.readFileSync(new URL('src/chordGrammar/chordGrammar.js', csm), 'utf8')),
    extractBlock(read('chordGrammar.js'))
  );
  assert.equal(fs.readFileSync(new URL('chord-grammar-cases.json', csm), 'utf8'), casesText);
  assert.equal(fs.readFileSync(new URL('docs/CHORD-GRAMMAR.md', csm), 'utf8'), doc);
});

test('the grammar reads every conformance case as written', () => {
  for (const [n, want] of D.cases) {
    const p = G.parse(n);
    const got = p.noChord
      ? 'NC'
      : !p.ok
        ? null
        : [p.root, set(p.intervals), p.bassPc != null ? p.bass : null];
    assert.deepEqual(got, want, n);
  }
  for (const n of D.strict)
    assert.equal(G.isChord(n, { strict: true }), false, `strict rejects ${n}`);
  for (const [n, w] of D.format) assert.equal(G.format(n), w, n);
  for (const [n, w] of D.formatUnicode) assert.equal(G.format(n, { unicode: true }), w, n);
});

test('chordTheory split + intervals = the grammar', () => {
  for (const n of valid) {
    const g = G.parse(n);
    const s = P.ChordTheory.splitChordToken(n);
    assert.equal(pcOf(s.root), g.rootPc, `${n} root`);
    assert.equal(s.bass && pcOf(s.bass) !== g.rootPc ? pcOf(s.bass) : null, g.bassPc, `${n} bass`);
    assert.deepEqual(
      plain(P.ChordTheory.intervalsForSuffix(s.suffix)),
      plain(g.intervals),
      `${n} intervals`
    );
  }
  assert.equal(P.ChordTheory.splitChordToken('N.C.'), null);
});

test('▶ Play sounds the grammar’s chord: root, bass, only chord tones, every required tone', () => {
  for (const n of valid) {
    const g = G.parse(n);
    const m = P.AudioPlayback.chordToMidi(n);
    assert.ok(m.length > 1, `${n} sounds`);
    assert.equal(m[0] % 12, g.bassPc ?? g.rootPc, `${n} bass note`);
    assert.equal(m[1] % 12, g.rootPc, `${n} root`);
    const heard = set(m.slice(1).map((x) => x - m[1]));
    for (const x of heard) assert.ok(g.intervals.includes(x), `${n} plays ${x}, not a chord tone`);
    for (const x of g.formula.required)
      assert.ok(heard.includes(x), `${n} drops required tone ${x}`);
    const v = P.AudioPlayback.voiceChord(n);
    assert.ok(v.comp.length <= 4, `${n} comp ≤ 4 notes`);
  }
  for (const n of ['N.C.', '%', '']) assert.deepEqual(plain(P.AudioPlayback.chordToMidi(n)), [], n);
});

test('ABC voicings use the grammar’s chord tones', () => {
  for (const n of valid) {
    const g = G.parse(n);
    const m = P.ABCSuite.chordTokenToMidis(n, P.ChordTheory.CHORD_PATTERNS);
    assert.ok(m && m.length, `${n} voices`);
    for (const x of m) assert.ok(g.pcs.includes(x % 12) || x % 12 === g.bassPc, `${n}: ${x}`);
  }
});

test('MusicXML <harmony>: root, bass and kind from the grammar (case-sensitive M7 vs m7)', () => {
  for (const n of valid) {
    const g = G.parse(n);
    const x = P.mxHarmony(n, 0);
    const step = /<root-step>([A-G])<\/root-step>(?:<alter>(-?1)<\/alter>)?/.exec(x);
    assert.equal((PC[step[1]] + Number(step[2] || 0) + 12) % 12, g.rootPc, `${n} root`);
    const b = /<bass-step>([A-G])<\/bass-step>(?:<bass-alter>(-?1)<\/bass-alter>)?/.exec(x);
    assert.equal(b ? (PC[b[1]] + Number(b[2] || 0) + 12) % 12 : null, g.bassPc, `${n} bass`);
    assert.match(x, new RegExp(`<kind>${P.mxKindFromIntervals(g.intervals)}</kind>`), `${n} kind`);
  }
  assert.equal(P.mxChordKind('M7'), 'major-seventh');
  assert.equal(P.mxChordKind('m7'), 'minor-seventh');
  assert.equal(P.mxChordKind('M13'), 'major-seventh');
  assert.equal(P.mxChordKind('m(maj7)'), 'major-minor');
  assert.equal(P.mxChordKind('m6'), 'minor-sixth');
  assert.equal(P.mxChordKind('7sus4'), 'dominant');
  assert.equal(P.mxChordKind('5'), 'power');
});

test('chart display split and transpose follow the grammar', () => {
  for (const n of valid) {
    const g = G.parse(n);
    const d = P.parseChordToken(n);
    assert.equal(pcOf(d.root), g.rootPc, `${n} display root`);
    assert.equal(
      d.bass && pcOf(d.bass) !== g.rootPc ? pcOf(d.bass) : null,
      g.bassPc,
      `${n} display bass`
    );
    const up = P.transposeChordToken(n, 5, 'default');
    const u = G.parse(up);
    assert.ok(u.ok, `${n} +5 = ${up} still a chord`);
    assert.equal(u.rootPc, (g.rootPc + 5) % 12, `${n} +5 root`);
    assert.deepEqual(plain(u.intervals), plain(g.intervals), `${n} +5 = ${up} keeps the quality`);
    assert.equal(u.bassPc, g.bassPc == null ? null : (g.bassPc + 5) % 12, `${n} +5 bass`);
  }
});

test('import and lyric-page chord detection = the grammar (lyric pages: strict)', () => {
  for (const [n, w] of D.cases) {
    if (n === '' || n === '%') continue;
    const ok = w !== null;
    assert.equal(P.isChordLikeToken(n), ok, `isChordLikeToken(${n})`);
  }
  for (const [n] of D.cases) {
    if (n === '—') continue;
    const strict = G.parse(n, { strict: true });
    const want = strict.ok || !!strict.noChord;
    assert.equal(P.PerformanceLyrics.isChordToken(n), want, `performanceLyrics ${n}`);
    assert.equal(P.LyricsView.isChordOnlyLine(n), want, `lyricsView ${n}`);
  }
  for (const w of ['Add', 'Cab', 'Bad', 'Fed', 'Gem', 'Bee', 'Ace', 'Go', 'a']) {
    assert.equal(P.PerformanceLyrics.isChordToken(w), false, w);
  }
});

test('every name this app WRITES reads back as its own chord (recognisers emit the family spelling)', () => {
  const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  for (const pat of P.ChordTheory.CHORD_PATTERNS) {
    for (let r = 0; r < 12; r++) {
      const name = NOTES[r] + pat.suffix;
      const g = G.parse(name);
      assert.ok(g.ok, name);
      assert.deepEqual(plain(g.intervals), plain([...pat.intervals].sort((a, b) => a - b)), name);
      assert.equal(G.format(name), name, `${name} is already the family spelling`);
    }
  }
  // recognising notes names them the way Tab Translator Pro does
  const rec = (pcs, bass) =>
    P.ChordTheory.recognizeChordFromPcs(Object.fromEntries(pcs.map((p) => [p, 1])), bass);
  assert.equal(rec([0, 3, 7, 11], 0), 'Cm(maj7)');
  assert.equal(rec([0, 2, 4, 7, 9], 0), 'C6/9');
});

test('the page ships chordGrammar.js before every reader', () => {
  const html = read('index.html');
  const at = (f) => html.indexOf(`<script src="${f}"`);
  assert.ok(at('chordGrammar.js') > 0);
  for (const f of [
    'chordTheory.js',
    'chordProcessing.js',
    'musicXmlCore.js',
    'importPipeline.js',
  ]) {
    assert.ok(at('chordGrammar.js') < at(f), `chordGrammar.js before ${f}`);
  }
  assert.match(read('sw.js'), /'\.\/chordGrammar\.js'/);
  const ci = read('.github/workflows/ci.yml');
  assert.equal(
    (ci.match(/chordGrammar\.js/g) || []).length,
    2,
    'CI syntax-checks and deploys chordGrammar.js'
  );
  assert.match(read('ug-txt-importer.html'), /chordGrammar\.js/);
});

test('MusicXML <degree> import keeps the root (an added #11 is Cadd#11, not C#11)', () => {
  // a minimal element with the two query methods harmonyToChord uses
  const el = (tags) => ({
    querySelector: (sel) => {
      const v = tags[sel];
      return v == null ? null : { textContent: String(v), getAttribute: () => null };
    },
    querySelectorAll: () =>
      (tags.degrees || []).map((d) => ({
        querySelector: (q) => (d[q] == null ? null : { textContent: String(d[q]) }),
      })),
  });
  const deg = (v, a, t) => ({ 'degree-value': v, 'degree-alter': a, 'degree-type': t });
  const cases = [
    ['major', deg(11, 1, 'add'), 'Cadd#11', [0, 4, 6, 7]],
    ['major', deg(9, -1, 'add'), 'Caddb9', [0, 1, 4, 7]],
    ['dominant', deg(9, -1, 'alter'), 'C7(b9)', [0, 1, 4, 7, 10]],
    ['major', deg(5, 1, 'alter'), 'C(#5)', [0, 4, 8]],
    ['major', deg(3, 0, 'subtract'), 'Cno3', [0, 7]],
  ];
  for (const [kind, d, name, pcs] of cases) {
    const got = P.harmonyToChord(el({ 'root root-step': 'C', kind, degrees: [d] }));
    assert.equal(got, name);
    const g = G.parse(got);
    assert.equal(g.rootPc, 0, `${got} keeps root C`);
    assert.deepEqual(plain(g.pcs), pcs, got);
  }
});

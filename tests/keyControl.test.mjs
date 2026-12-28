/*
 * keyControl.test.mjs — the one Key control (keyControl.js), with the real
 * transpose (chordProcessing.js) loaded the way the page loads it.
 * Family design rule K: choosing a key MOVES the chords; "as written" restores the
 * chart exactly; the step shown is from the key the chart was written in.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = vm.createContext({ console });
ctx.globalThis = ctx;
ctx.window = ctx;
for (const f of [
  'utils.js',
  'chordGrammar.js',
  'chordTheory.js',
  'chordProcessing.js',
  'keyControl.js',
])
  vm.runInContext(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx, { filename: f });
const KC = ctx.KeyControl;
const tt = (text, d) => ctx.transposeWholeText(text, d);

const CHART = 'Title: Rockin\nKey: Ab\nCapo: 2\n\n- Verse\n| Ab6 | Fm7 | Bbm7 Eb7 | Db/Eb |';

test('the written key and its neighbours, each with its step', () => {
  const st = KC.keyState({ text: CHART, anchor: null, detected: '' });
  assert.equal(st.current, 'Ab');
  assert.equal(st.written, 'Ab');
  assert.equal(st.shift, 0);
  assert.equal(st.source, 'written');
  const labels = Array.from(st.options, (o) => o.label);
  assert.ok(labels.includes('Ab \u00b7 as written'), labels.join(' | '));
  assert.ok(labels.includes('G (\u22121)'), labels.join(' | '));
  assert.ok(labels.includes('A (+1)'), labels.join(' | '));
  assert.ok(labels.includes('D (+6)') && labels.includes('Eb (\u22125)'), labels.join(' | '));
  assert.equal(st.options.filter((o) => o.current).length, 1);
  assert.equal(st.options.find((o) => o.current).step, 0);
});

test('choosing a key moves the chords and the Key line together', () => {
  const r = KC.moveTo({ text: CHART, anchor: null, step: -1, transposeText: tt });
  assert.ok(r, 'a move');
  assert.match(r.text, /^Key: G$/m);
  assert.match(r.text, /\| G6 \| Em7 \| Am7 D7 \| C\/D \|/);
  assert.match(r.text, /^Capo: 2$/m, 'Capo is not a chord');
  // the control now reads "G (−1)", still from A♭ as written
  const st = KC.keyState({ text: r.text, anchor: r.anchor, detected: '' });
  assert.equal(st.current, 'G');
  assert.equal(st.written, 'Ab');
  assert.equal(st.shift, -1);
  assert.equal(st.options.find((o) => o.current).label, 'G (\u22121)');
});

test('every option names the key the chart gets when it goes there', () => {
  const st = KC.keyState({ text: CHART, anchor: null, detected: '' });
  for (const o of st.options) {
    if (!o.step) continue;
    const r = KC.moveTo({ text: CHART, anchor: null, step: o.step, transposeText: tt });
    assert.equal(KC.keyLineOf(r.text), o.name, `step ${o.step}`);
  }
});

test('moving on from a moved chart counts from the written key, not from the last move', () => {
  const a = KC.moveTo({ text: CHART, anchor: null, step: -1, transposeText: tt });
  const b = KC.moveTo({ text: a.text, anchor: a.anchor, step: 2, transposeText: tt });
  assert.equal(KC.keyLineOf(b.text), 'Bb');
  assert.equal(b.anchor.shift, 2);
  assert.equal(b.anchor.original, CHART);
  assert.equal(b.anchor.writtenKey, 'Ab');
});

test('"as written" restores the chart exactly — its own spelling, not a round trip', () => {
  const src = 'Key: Db\n| Db | Gb | Ab7 |';
  const up = KC.moveTo({ text: src, anchor: null, step: 2, transposeText: tt });
  const back = KC.moveTo({ text: up.text, anchor: up.anchor, step: 0, transposeText: tt });
  assert.equal(back.text, src);
  assert.equal(back.anchor, null);
  // a round trip through the transpose alone would spell it the family way
  assert.notEqual(tt(up.text, -2), src);
});

test('the anchor holds only while the chart is exactly the moved text', () => {
  const a = KC.moveTo({ text: CHART, anchor: null, step: 3, transposeText: tt });
  assert.equal(KC.anchorShift(a.anchor, a.text), 3);
  const edited = a.text.replace('Title: Rockin', 'Title: Rockin Around');
  assert.equal(
    KC.anchorShift(a.anchor, edited),
    0,
    'an edit since: the current key is the written key'
  );
  const st = KC.keyState({ text: edited, anchor: a.anchor, detected: '' });
  assert.equal(st.written, 'B');
  assert.equal(st.shift, 0);
  // and nothing is "restored" into a chart that changed
  const r = KC.moveTo({ text: edited, anchor: a.anchor, step: 0, transposeText: tt });
  assert.equal(r, null);
});

test('choosing the key it is already in does nothing', () => {
  assert.equal(KC.moveTo({ text: CHART, anchor: null, step: 0, transposeText: tt }), null);
  assert.equal(KC.moveTo({ text: CHART, anchor: null, step: 12, transposeText: tt }), null);
});

test('no Key line: the key read from the chords is the base, marked detected', () => {
  const src = '| G | C | D7 | G |';
  const st = KC.keyState({ text: src, anchor: null, detected: 'G' });
  assert.equal(st.source, 'detected');
  assert.equal(st.options.find((o) => o.step === 0).label, 'G \u00b7 as written (detected)');
  const r = KC.moveTo({ text: src, anchor: null, step: 2, transposeText: tt, detected: 'G' });
  assert.match(r.text, /\| A \| D \| E7 \| A \|/);
  assert.equal(KC.keyLineOf(r.text), '', 'no Key line is invented');
  const after = KC.keyState({ text: r.text, anchor: r.anchor, detected: 'A' });
  assert.equal(after.written, 'G');
  assert.equal(after.options.find((o) => o.current).label, 'A (+2)');
});

test('no key at all: steps in semitones', () => {
  const st = KC.keyState({ text: '| N.C. |', anchor: null, detected: '' });
  assert.equal(st.source, 'none');
  const labels = Array.from(st.options, (o) => o.label);
  assert.ok(
    labels.includes('As written') &&
      labels.includes('\u22121 semitone') &&
      labels.includes('+2 semitones'),
    labels.join(' | ')
  );
});

test('a shift past the list is still offered (−/+ can go further)', () => {
  let r = { text: CHART, anchor: null };
  for (let i = 0; i < 7; i++)
    r = KC.moveTo({ text: r.text, anchor: r.anchor, step: i + 1, transposeText: tt });
  const st = KC.keyState({ text: r.text, anchor: r.anchor, detected: '' });
  assert.equal(st.shift, 7);
  assert.equal(st.options.find((o) => o.current).label, 'Eb (+7)');
});

test('Written in lists the 24 keys in the family spelling', () => {
  const c = KC.writtenInChoices();
  assert.equal(c.major.join(' '), 'C C# D Eb E F F# G Ab A Bb B');
  assert.equal(c.minor.join(' '), 'Cm C#m Dm Ebm Em Fm F#m Gm Abm Am Bbm Bm');
});

test('the Key line read is the last one (as the parser reads it)', () => {
  assert.equal(KC.keyLineOf('Key: C\nKey: Eb\n| Eb |'), 'Eb');
  assert.equal(KC.keyLineOf('| C |'), '');
});

// Codex on #413: a move worked from the text the LAST move left, so a diagram that didn't
// fit an intermediate key was gone for good.
test('trying a key on the way never costs a diagram the final key can hold', () => {
  const chart = 'Key: C\n// C x32010\n| C |';
  const direct = KC.moveTo({ text: chart, anchor: null, step: 2, transposeText: tt });
  assert.match(direct.text, /\/\/ D x54232/);
  const down = KC.moveTo({ text: chart, anchor: null, step: -1, transposeText: tt });
  const up = KC.moveTo({ text: down.text, anchor: down.anchor, step: 2, transposeText: tt });
  assert.equal(up.text, direct.text);
  assert.equal(up.anchor.shift, 2);
  assert.equal(up.anchor.original, chart);
});

test('every route to a key gives the same chart', () => {
  const chart =
    'Key: C\nCapo: 1\n// C x32010\n- V\n| C | G/B | Am7 | F |\n{tab\n  C: 0,1,0,2,3,x\n  G/B: 3,0,0,0,2,x\n}';
  for (const via of KC.STEPS) {
    if (!via) continue;
    const a = KC.moveTo({ text: chart, anchor: null, step: via, transposeText: tt });
    for (const to of KC.STEPS) {
      if (!to || to === via) continue;
      const direct = KC.moveTo({ text: chart, anchor: null, step: to, transposeText: tt });
      const b = KC.moveTo({ text: a.text, anchor: a.anchor, step: to, transposeText: tt });
      assert.equal(b.text, direct.text, `${via} then ${to}`);
    }
  }
});

test('an empty Key line is no key, not the row under it', () => {
  assert.equal(KC.keyLineOf('Key:\n| C | F | G | C |'), '');
  assert.equal(KC.keyLineOf('Key:  \r\n| C | F |'), '');
  assert.equal(KC.keyLineOf('Title: X\r\nKey: F#m \r\n| F#m |'), 'F#m');
  const st = KC.keyState({ text: 'Key:\n| C | F | G | C |', anchor: null, detected: 'C' });
  assert.equal(st.source, 'detected');
  assert.equal(st.current, 'C');
});

// Codex on #413: tied readings can resolve differently after a move, so the chip and the
// picker named two different keys.
test('without a Key line the moved key follows the choice, not a second reading of the chords', () => {
  const infer = (t) =>
    ctx.ChordTheory.inferKeyFromChords(t.split(/[|\s]+/).filter((c) => /^[A-G]/.test(c)));
  const chart = '| C | C | Bb |';
  assert.equal(infer(chart), 'C');
  const r = KC.moveTo({ text: chart, anchor: null, step: -2, transposeText: tt, detected: 'C' });
  assert.equal(infer(r.text), 'Cm', 'the second reading really differs here');
  const st = KC.keyState({ text: r.text, anchor: r.anchor, detected: infer(r.text) });
  assert.equal(st.current, 'Bb');
  assert.equal(st.options.find((o) => o.current).name, 'Bb');
  assert.equal(st.source, 'detected');
  // typing ends the move: from then on the chords are read again
  const typed = KC.keyState({ text: r.text + ' ', anchor: r.anchor, detected: 'Cm' });
  assert.equal(typed.current, 'Cm');
});

test('an anchor is gone for good once the chart has shown any other text', () => {
  const a = KC.moveTo({ text: 'Key: C\n| C | F |', anchor: null, step: 2, transposeText: tt });
  assert.equal(KC.keepAnchor(a.anchor, a.text), a.anchor, 'the moved chart keeps it');
  const other = KC.keepAnchor(a.anchor, 'Key: A\n| A | D |');
  assert.equal(other, null);
  // The saved D chart opened again later: D is the key it is written in now.
  const again = KC.keyState({ text: a.text, anchor: other, detected: '' });
  assert.equal(again.shift, 0);
  assert.equal(again.written, again.current);
  assert.equal(KC.keepAnchor(null, 'x'), null);
});

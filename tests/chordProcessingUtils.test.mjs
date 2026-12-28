/**
 * tests/chordProcessingUtils.test.mjs
 *
 * Unit tests for the pure utility functions in chordProcessing.js.
 * Uses Node.js `vm` to load the browser-global script into a sandboxed
 * context with mocked dependencies (fbSettings, normalizeAccidentals, escapeHtml).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// ── Context factory ───────────────────────────────────────────────────────────

function makeContext(fbOverrides = {}) {
  const context = {
    fbSettings: {
      maj7Style: 'Maj7', // default: display as "MA7"
      minorStyle: 'm',
      dimStyle: 'dim',
      halfDimStyle: 'ø',
      barLines: 'visible',
      ...fbOverrides,
    },
    validationWarnings: [],
    // Inline stubs matching utils.js implementations
    normalizeAccidentals: (s) =>
      (s ?? '').replace(/♭/g, 'b').replace(/♯/g, '#').replace(/ /g, ' ').trim(),
    escapeHtml: (s) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;'),
    console,
  };

  const src = readFileSync(new URL('../chordProcessing.js', import.meta.url), 'utf8');
  vm.createContext(context);
  vm.runInContext(src, context);
  return context;
}

// Shared context — pure functions are idempotent so sharing is safe
const ctx = makeContext();

// ── detectNotationPreferenceFromKeyOrText ─────────────────────────────────────

describe('detectNotationPreferenceFromKeyOrText', () => {
  it('key containing "b" returns flat', () => {
    assert.equal(ctx.detectNotationPreferenceFromKeyOrText('Gb', ''), 'flat');
  });
  it('key containing "#" returns sharp', () => {
    assert.equal(ctx.detectNotationPreferenceFromKeyOrText('F#', ''), 'sharp');
  });
  it('no key but flat chord in text returns flat', () => {
    assert.equal(ctx.detectNotationPreferenceFromKeyOrText('', 'G Ab C Dm'), 'flat');
  });
  it('no key but sharp chord in text returns sharp', () => {
    assert.equal(ctx.detectNotationPreferenceFromKeyOrText('', 'C# G D'), 'sharp');
  });
  it('no key and no accidentals defaults to sharp', () => {
    assert.equal(ctx.detectNotationPreferenceFromKeyOrText('', 'G Am C D'), 'sharp');
  });
  it('key "C" with flat chords in text returns flat', () => {
    assert.equal(ctx.detectNotationPreferenceFromKeyOrText('C', 'Bb F C G'), 'flat');
  });
});

// ── transposeNote ─────────────────────────────────────────────────────────────

describe('transposeNote', () => {
  it('C up 2 semitones = D', () => {
    assert.equal(ctx.transposeNote('C', 2, 'sharp'), 'D');
  });
  it('C up 1 semitone sharp pref = C#', () => {
    assert.equal(ctx.transposeNote('C', 1, 'sharp'), 'C#');
  });
  it('C up 1 semitone flat pref = Db', () => {
    assert.equal(ctx.transposeNote('C', 1, 'flat'), 'Db');
  });
  it('B up 1 semitone = C (wrap-around)', () => {
    assert.equal(ctx.transposeNote('B', 1, 'sharp'), 'C');
  });
  it('G up 5 semitones = C', () => {
    assert.equal(ctx.transposeNote('G', 5, 'sharp'), 'C');
  });
  it('up 12 semitones = same note (octave)', () => {
    assert.equal(ctx.transposeNote('D', 12, 'sharp'), 'D');
  });
  it('Ab up 0 semitones = Ab', () => {
    assert.equal(ctx.transposeNote('Ab', 0, 'flat'), 'Ab');
  });
  // Family default (no/auto pref) ALWAYS spells Bb C# Eb F# Ab — never A#/Db/D#/Gb/G#.
  it('default pref spells the 5 black keys canonically', () => {
    assert.equal(ctx.transposeNote('C', 1, 'default'), 'C#'); // not Db
    assert.equal(ctx.transposeNote('D', 1, 'default'), 'Eb'); // not D#
    assert.equal(ctx.transposeNote('F', 1, 'default'), 'F#'); // not Gb
    assert.equal(ctx.transposeNote('G', 1, 'default'), 'Ab'); // not G#
    assert.equal(ctx.transposeNote('A', 1, 'default'), 'Bb'); // not A#
  });
  it('undefined pref also uses the canonical default', () => {
    assert.equal(ctx.transposeNote('C', 1), 'C#');
    assert.equal(ctx.transposeNote('A', 1), 'Bb');
  });
});

describe('transposeWholeText (canonical default spelling)', () => {
  it('transposes a chart with the family enharmonic default regardless of key', () => {
    const src = 'Key: C\n\n- Verse\nC G A F';
    const out = ctx.transposeWholeText(src, 1); // up a semitone
    assert.ok(out.includes('C#'), out); // C → C#  (not Db)
    assert.ok(out.includes('Ab'), out); // G → Ab  (not G#)
    assert.ok(out.includes('Bb'), out); // A → Bb  (not A#)
    assert.ok(out.includes('F#'), out); // F → F#  (not Gb)
    assert.ok(!/Db|G#|A#|Gb/.test(out), out);
  });
});

// ── transposeChordSimple ──────────────────────────────────────────────────────

describe('transposeChordSimple', () => {
  it('transposes root and preserves minor quality', () => {
    assert.equal(ctx.transposeChordSimple('Am', 2, 'sharp'), 'Bm');
  });
  it('transposes dominant seventh', () => {
    assert.equal(ctx.transposeChordSimple('G7', 2, 'sharp'), 'A7');
  });
  it('uses flat preference when specified', () => {
    assert.equal(ctx.transposeChordSimple('G7', 1, 'flat'), 'Ab7');
  });
  it('transposes slash chord root and bass', () => {
    assert.equal(ctx.transposeChordSimple('G/B', 2, 'sharp'), 'A/C#');
  });
  it('leaves N.C. unchanged', () => {
    assert.equal(ctx.transposeChordSimple('N.C.', 5, 'sharp'), 'N.C.');
  });
  it('preserves maj7 quality string', () => {
    assert.equal(ctx.transposeChordSimple('Cmaj7', 5, 'flat'), 'Fmaj7');
  });
  it('transposes Bb correctly with flat pref', () => {
    assert.equal(ctx.transposeChordSimple('Bb', 2, 'flat'), 'C');
  });
});

// ── transposeChordToken ───────────────────────────────────────────────────────

describe('transposeChordToken', () => {
  it('leaves % repeat token unchanged', () => {
    assert.equal(ctx.transposeChordToken('%', 5, 'sharp'), '%');
  });
  it('leaves %% simile token unchanged', () => {
    assert.equal(ctx.transposeChordToken('%%', 3, 'flat'), '%%');
  });
  it('leaves N.C. unchanged', () => {
    assert.equal(ctx.transposeChordToken('N.C.', 7, 'sharp'), 'N.C.');
  });
  it('leaves barline token unchanged', () => {
    assert.equal(ctx.transposeChordToken('|', 2, 'sharp'), '|');
  });
  it('leaves Fine unchanged', () => {
    assert.equal(ctx.transposeChordToken('Fine', 4, 'flat'), 'Fine');
  });
  it('transposes a plain chord', () => {
    assert.equal(ctx.transposeChordToken('Am', 2, 'sharp'), 'Bm');
  });
  it('transposes multi-chord token (underscore-joined)', () => {
    assert.equal(ctx.transposeChordToken('Gm7_C7', 2, 'sharp'), 'Am7_D7');
  });
  it('transposes chord wrapped in parens', () => {
    assert.equal(ctx.transposeChordToken('(G)', 2, 'sharp'), '(A)');
  });
});

// ── transposeWholeText ────────────────────────────────────────────────────────

describe('transposeWholeText', () => {
  it('transposes Key header line', () => {
    const input = 'Key: G\n- Verse\nG D Em C';
    const result = ctx.transposeWholeText(input, 2);
    assert.ok(result.includes('Key: A'), `Expected Key: A, got: ${result}`);
  });
  it('preserves Title and Composer lines unchanged', () => {
    const input = 'Title: My Song\nComposer: Artist\nKey: C\nC G Am F';
    const result = ctx.transposeWholeText(input, 5);
    assert.ok(result.includes('Title: My Song'));
    assert.ok(result.includes('Composer: Artist'));
  });
  it('transposes chord bar lines', () => {
    const input = 'Key: C\n- Verse\nC Am F G';
    const result = ctx.transposeWholeText(input, 2);
    // C→D, Am→Bm, F→G, G→A
    assert.ok(result.includes('D') && result.includes('Bm'));
  });
});

// ── transposeWholeText — the whole chart moves (2026-12-18, the Key control) ──
// Choosing a key now moves the chart, so the transpose must move EVERYTHING a
// chord sheet holds and break nothing: header lines other than Key are not
// chords ("Capo: 2" came back "Bapo: 2"), {hybrid} rhythm lines kept their bar
// labels ("bar1:" came back "bbar1:") and their chords, {tab} voicings and
// diagram lines move their frets with the name, and indentation stays.

describe('transposeWholeText moves the whole chart', () => {
  const CHART = [
    'Title: Test',
    'Key: Ab',
    'Capo: 2',
    'Tuning: Drop D',
    'Tempo Map: 1=100 5=110',
    'Feel: Swing',
    '',
    '- Verse',
    '  | Ab6 | Bbm7 Eb7 | Db/F | % |',
    '; Rockin around the christmas tree',
    '{tab',
    '  Ab6: 4,x,3,5,4,4',
    '  G: 3,0,0,0,2,3',
    '}',
    '{hybrid',
    '  sectionCue: Big band feel',
    '  bar1: 1:q(Ab6) 2:q(Db) 3:h(Eb7)!',
    '  b2: 1q(F7(13)) 2q pm',
    '  tab1: 4,x,3,5,4,4 @ 1',
    '  cue1: Hold the Ab',
    '}',
    '// Ab6 4x3544',
    '- Chorus',
    '|: Fm7 | Bb7 :| 2:4 Eb7 | [Ab Db] | N.C. |',
  ].join('\n');
  const down = ctx.transposeWholeText(CHART, -1);
  const lines = down.split('\n');

  it('only the Key header moves; Capo, Tuning, Tempo Map and other header lines stay', () => {
    assert.ok(lines.includes('Key: G'), down);
    for (const l of [
      'Title: Test',
      'Capo: 2',
      'Tuning: Drop D',
      'Tempo Map: 1=100 5=110',
      'Feel: Swing',
    ])
      assert.ok(lines.includes(l), `${l} kept:\n${down}`);
  });
  it('bar lines move and keep their indentation', () => {
    assert.ok(lines.includes('  | G6 | Am7 D7 | C/E | % |'), down);
    assert.ok(down.includes('|: Em7 | A7 :| 2:4 D7 | [G C] | N.C. |'), down);
  });
  it('{hybrid} chords move; bar labels, cues, flags and pm stay', () => {
    assert.ok(lines.includes('  bar1: 1:q(G6) 2:q(C) 3:h(D7)!'), down);
    assert.ok(lines.includes('  b2: 1q(E7(13)) 2q pm'), down);
    assert.ok(lines.includes('  sectionCue: Big band feel'), down);
    assert.ok(lines.includes('  cue1: Hold the Ab'), down);
    assert.ok(!/bbar|Bbar/.test(down), down);
  });
  it('{tab} voicings and tabN shapes move their frets with the name', () => {
    assert.ok(lines.includes('  G6: 3,x,2,4,3,3'), down);
    assert.ok(lines.includes('  tab1: 3,x,2,4,3,3 @ 1'), down);
  });
  it('a voicing that would go below the nut moves up an octave instead', () => {
    // open G down a semitone: no open strings below fret 0 → the same F# chord at frets 11+
    assert.ok(lines.includes('  F#: 14,11,11,11,13,14'), down);
  });
  it('a "//" diagram definition moves its frets (single digits) with the name', () => {
    assert.ok(lines.includes('// G6 3x2433'), down);
  });
  it('a diagram that cannot be written in single digits is left out, not left wrong', () => {
    const out = ctx.transposeWholeText('Key: C\n// C x32010\n| C |', -1);
    assert.ok(!/^\/\/ B /m.test(out) || /^\/\/ B x2\d{4}$/m.test(out), out);
    assert.ok(!/^\/\/ B x32010$/m.test(out), `old frets under a new name:\n${out}`);
  });
  it('lyric and comment lines are untouched', () => {
    assert.ok(lines.includes('; Rockin around the christmas tree'), down);
  });
  it('a bar line ending in a repeat is a bar line, not a header', () => {
    assert.ok(
      ctx.transposeWholeText('C G :|', 2).startsWith('D A'),
      ctx.transposeWholeText('C G :|', 2)
    );
    assert.equal(ctx.transposeWholeText('Intro: x2', 2), 'Intro: x2');
  });
  it('header fields the parser accepts without a space after the colon are headers too', () => {
    // parseCSMPN reads "Key:C" and "Capo:2"; the transpose must agree with it
    const out = ctx.transposeWholeText(
      'Title:A Day in C\nKey:C\nCapo:2\nTempo:120\nTime:4/4\n| C | F | G |',
      2
    );
    assert.equal(out, 'Title:A Day in C\nKey:D\nCapo:2\nTempo:120\nTime:4/4\n| D | G | A |');
  });
  it('several {tab} voicings on one line, separated by ";", each move', () => {
    const block = '{tab\n  C: 0,1,0,2,3,x; G: 3,0,0,0,2,3\n}';
    assert.equal(ctx.transposeWholeText(block, 2), '{tab\n  D: 2,3,2,4,5,x; A: 5,2,2,2,4,5\n}');
    // the same on the opening line, on the closing line and in a one-line block
    assert.equal(
      ctx.transposeWholeText(
        '{tab C: 0,1,0,2,3,x;G: 3,0,0,0,2,3\nF: 1,1,2,3,3,1; C: 0,1,0,2,3,x}',
        2
      ),
      '{tab D: 2,3,2,4,5,x;A: 5,2,2,2,4,5\nG: 3,3,4,5,5,3; D: 2,3,2,4,5,x}'
    );
    assert.equal(
      ctx.transposeWholeText('{tab C: 0,1,0,2,3,x; G: 3,0,0,0,2,3}', 2),
      '{tab D: 2,3,2,4,5,x; A: 5,2,2,2,4,5}'
    );
  });
  it('a ";" voicing that fits nowhere on the neck is left out, its neighbour stays', () => {
    // frets 0 and 24 together fit in neither octave
    const out = ctx.transposeWholeText('{tab\n  C: 0,24,0,2,3,x; G: 3,0,0,0,2,3\n}', 2);
    assert.equal(out, '{tab\n A: 5,2,2,2,4,5\n}');
    assert.equal(ctx.transposeWholeText('{tab\n  C: 0,24,0,2,3,x;\n}', 2), '{tab\n}');
  });
  it('transposing back restores every line the round trip can keep (family spelling: Db comes back C#)', () => {
    const back = ctx.transposeWholeText(down, 1);
    assert.ok(back.split('\n').includes('  bar1: 1:q(Ab6) 2:q(C#) 3:h(Eb7)!'), back);
    assert.ok(back.split('\n').includes('  Ab6: 4,x,3,5,4,4'), back);
    assert.ok(back.split('\n').includes('Capo: 2'), back);
  });
});

// ── normalizeBarlineDelimiters ────────────────────────────────────────────────

describe('normalizeBarlineDelimiters', () => {
  it('|: and :| preserved as canonical repeat tokens', () => {
    const r = ctx.normalizeBarlineDelimiters('|: G Am :|');
    assert.ok(r.includes('|:'), `Expected |:, got: ${JSON.stringify(r)}`);
    assert.ok(r.includes(':|'), `Expected :|, got: ${JSON.stringify(r)}`);
  });
  it('converts ‖ (unicode double barline) to ||', () => {
    const r = ctx.normalizeBarlineDelimiters('‖ G | Am ‖');
    assert.ok(r.includes('||'), `Expected ||, got: ${JSON.stringify(r)}`);
  });
  it('|] (final barline) is preserved', () => {
    const r = ctx.normalizeBarlineDelimiters('G Am |]');
    assert.ok(r.includes('|]'), `Expected |], got: ${JSON.stringify(r)}`);
  });
  it('leaves plain | separators intact', () => {
    const r = ctx.normalizeBarlineDelimiters('| G | Am |');
    assert.ok(r.includes('|'), 'Expected | separator');
  });
});

// ── tokenizeBars ─────────────────────────────────────────────────────────────

describe('tokenizeBars', () => {
  it('splits a bar line into tokens', () => {
    // Spread into a regular array to avoid vm-realm prototype mismatch with deepEqual
    const tokens = [...ctx.tokenizeBars('| G | Am | F | C |')];
    assert.deepEqual(tokens, ['|', 'G', '|', 'Am', '|', 'F', '|', 'C', '|']);
  });
  it('handles chord names with extensions', () => {
    const tokens = [...ctx.tokenizeBars('| Cmaj7 | G7sus4 |')];
    assert.ok(tokens.includes('Cmaj7'));
    assert.ok(tokens.includes('G7sus4'));
  });
  it('returns empty array for empty input', () => {
    assert.equal(ctx.tokenizeBars('').length, 0);
  });
  it('keeps quoted annotations intact', () => {
    const tokens = [...ctx.tokenizeBars('| G "slow" | Am |')];
    const annotation = tokens.find((t) => t.startsWith('"'));
    assert.equal(annotation, '"slow"');
  });
});

// ── isBarlineToken ────────────────────────────────────────────────────────────

describe('isBarlineToken', () => {
  it('| is a barline token', () => assert.ok(ctx.isBarlineToken('|')));
  it('|| is a barline token', () => assert.ok(ctx.isBarlineToken('||')));
  it('|: is a barline token', () => assert.ok(ctx.isBarlineToken('|:')));
  it(':| is a barline token', () => assert.ok(ctx.isBarlineToken(':|')));
  it('G is not a barline token', () => assert.ok(!ctx.isBarlineToken('G')));
  it('Am7 is not a barline token', () => assert.ok(!ctx.isBarlineToken('Am7')));
});

// ── mapBarlineToken ───────────────────────────────────────────────────────────

describe('mapBarlineToken', () => {
  it('| → single', () => assert.equal(ctx.mapBarlineToken('|'), 'single'));
  it('|| → double', () => assert.equal(ctx.mapBarlineToken('||'), 'double'));
  it('|: → repeat-start', () => assert.equal(ctx.mapBarlineToken('|:'), 'repeat-start'));
  it('||: → repeat-start', () => assert.equal(ctx.mapBarlineToken('||:'), 'repeat-start'));
  it(':| → repeat-end', () => assert.equal(ctx.mapBarlineToken(':|'), 'repeat-end'));
  it(':|| → repeat-end', () => assert.equal(ctx.mapBarlineToken(':||'), 'repeat-end'));
  it('|] → final', () => assert.equal(ctx.mapBarlineToken('|]'), 'final'));
});

// ── formatChordQuality ────────────────────────────────────────────────────────

describe('formatChordQuality', () => {
  it('empty string → empty string', () => {
    assert.equal(ctx.formatChordQuality(''), '');
  });
  it('dim preserved when dimStyle=dim', () => {
    assert.equal(ctx.formatChordQuality('dim'), 'dim');
    assert.equal(ctx.formatChordQuality('dim7'), 'dim7');
  });
  it('aug → + symbol', () => {
    assert.equal(ctx.formatChordQuality('aug'), '+');
  });
  it('m preserved when minorStyle=m', () => {
    assert.equal(ctx.formatChordQuality('m'), 'm');
    assert.equal(ctx.formatChordQuality('m7'), 'm7');
  });
  it('minor suffix variations normalize to m (minorStyle=m)', () => {
    assert.equal(ctx.formatChordQuality('min'), 'm');
    assert.equal(ctx.formatChordQuality('mi7'), 'm7');
  });
  it('maj7 → MA7 (Maj7 style — default)', () => {
    // With maj7Style='Maj7' the code returns 'MA' + suffix
    assert.equal(ctx.formatChordQuality('maj7'), 'MA7');
  });
  it('ø → ø7 (halfDimStyle=ø default)', () => {
    assert.equal(ctx.formatChordQuality('ø'), 'ø7');
    assert.equal(ctx.formatChordQuality('m7b5'), 'ø7');
  });
  it('half-dim recognized universally from every common notation → ø7 (default)', () => {
    // Any way a source / import might spell half-diminished normalizes to the style.
    for (const q of [
      'm7b5',
      'm7♭5',
      'mi7b5',
      'min7b5',
      '-7b5',
      '−7b5',
      'm7-5',
      'ø',
      'ø7',
      'Ø',
      'Ø7',
    ]) {
      assert.equal(ctx.formatChordQuality(q), 'ø7', `${q} should normalize to ø7`);
    }
  });
  it('half-dim universal notations → m7♭5 when halfDimStyle=m7b5', () => {
    const altCtx = makeContext({ halfDimStyle: 'm7b5' });
    for (const q of ['m7b5', 'm7♭5', 'mi7b5', 'min7b5', '-7b5', 'm7-5', 'ø', 'Ø7']) {
      assert.equal(altCtx.formatChordQuality(q), 'm7♭5', `${q} should normalize to m7♭5`);
    }
  });
  it('b/# in extensions converted to unicode (7b9 → 7♭9)', () => {
    assert.equal(ctx.formatChordQuality('7b9'), '7♭9');
    assert.equal(ctx.formatChordQuality('7#11'), '7♯11');
  });
});

// ── parseChordToken ───────────────────────────────────────────────────────────

describe('parseChordToken', () => {
  it('plain major chord', () => {
    const r = ctx.parseChordToken('G');
    assert.equal(r.root, 'G');
    assert.equal(r.quality, '');
    assert.equal(r.bass, '');
  });
  it('minor chord', () => {
    const r = ctx.parseChordToken('Am');
    assert.equal(r.root, 'A');
    assert.equal(r.quality, 'm');
  });
  it('slash chord', () => {
    const r = ctx.parseChordToken('G/B');
    assert.equal(r.root, 'G');
    assert.equal(r.bass, 'B');
  });
  it('flat root uses unicode symbol in display', () => {
    const r = ctx.parseChordToken('Bb7');
    assert.equal(r.root, 'B♭');
    assert.equal(r.quality, '7');
  });
  it('dim7 chord', () => {
    const r = ctx.parseChordToken('Bdim7');
    assert.equal(r.root, 'B');
    assert.equal(r.quality, 'dim7');
  });
  it('returns null for unparseable token', () => {
    assert.equal(ctx.parseChordToken('xyz_unknown'), null);
  });
  it('lowercase root implies minor (a → Am)', () => {
    const r = ctx.parseChordToken('a');
    assert.equal(r.root, 'A');
    assert.equal(r.quality, 'm');
  });
  it('blank chord */G', () => {
    const r = ctx.parseChordToken('*/G');
    assert.ok(r.isBlank);
    assert.equal(r.bass, 'G');
  });
});

// ── parseBarStructures: volta endingLabel ─────────────────────────────────────

describe('parseBarStructures — volta endingLabel', () => {
  it('1. prefix sets endingLabel on the bar and token on the chord', () => {
    // "| 1. G | Am |"
    const bars = ctx.parseBarStructures(['|', '1.', 'G', '|', 'Am', '|']);
    assert.equal(bars.length, 2);
    assert.equal(bars[0].endingLabel, '1.');
    assert.equal(bars[0].token, 'G');
    assert.ok(!bars[1].endingLabel);
    assert.equal(bars[1].token, 'Am');
  });

  it('2. prefix sets endingLabel on the bar', () => {
    // "| 2. Em |"
    const bars = ctx.parseBarStructures(['|', '2.', 'Em', '|']);
    assert.equal(bars.length, 1);
    assert.equal(bars[0].endingLabel, '2.');
    assert.equal(bars[0].token, 'Em');
  });

  it('volta prefix only affects its own bar, not subsequent bars', () => {
    // "| G | Am | 1. C | D |"
    const bars = ctx.parseBarStructures(['|', 'G', '|', 'Am', '|', '1.', 'C', '|', 'D', '|']);
    assert.equal(bars.length, 4);
    assert.ok(!bars[0].endingLabel);
    assert.ok(!bars[1].endingLabel);
    assert.equal(bars[2].endingLabel, '1.');
    assert.equal(bars[2].token, 'C');
    assert.ok(!bars[3].endingLabel);
    assert.equal(bars[3].token, 'D');
  });

  it('volta prefix with repeat barlines preserves leftBar/rightBar', () => {
    // "|: G | Am | 1. C :|"
    const bars = ctx.parseBarStructures(['|:', 'G', '|', 'Am', '|', '1.', 'C', ':|']);
    assert.equal(bars.length, 3);
    assert.equal(bars[0].leftBar, 'repeat-start');
    assert.equal(bars[2].endingLabel, '1.');
    assert.equal(bars[2].rightBar, 'repeat-end');
  });
});

// ── formatChordQuality with alternate fbSettings ──────────────────────────────

describe('formatChordQuality — alternate settings', () => {
  it('maj7 → Δ7 when maj7Style=triangle', () => {
    const altCtx = makeContext({ maj7Style: 'triangle' });
    assert.equal(altCtx.formatChordQuality('maj7'), 'Δ7');
  });
  it('maj7 → maj7 when maj7Style=maj', () => {
    const altCtx = makeContext({ maj7Style: 'maj' });
    assert.equal(altCtx.formatChordQuality('maj7'), 'maj7');
  });
  it('m → min when minorStyle=min', () => {
    const altCtx = makeContext({ minorStyle: 'min' });
    assert.equal(altCtx.formatChordQuality('m'), 'min');
  });
  it('m7b5 → m7♭5 (proper flat glyph) when halfDimStyle=m7b5', () => {
    const altCtx = makeContext({ halfDimStyle: 'm7b5' });
    assert.equal(altCtx.formatChordQuality('m7b5'), 'm7♭5');
  });
  it('ø input → m7♭5 when halfDimStyle=m7b5', () => {
    const altCtx = makeContext({ halfDimStyle: 'm7b5' });
    assert.equal(altCtx.formatChordQuality('ø'), 'm7♭5');
  });
  it('dim → ° when dimStyle=o-circle', () => {
    const altCtx = makeContext({ dimStyle: 'o-circle' });
    assert.equal(altCtx.formatChordQuality('dim7'), '°7');
  });
});

// ── chordsheet.com syntax: beat-level tokens ──────────────────────────────────

describe('renderBeatContent — chordsheet.com tokens', () => {
  it('§ renders the Segno glyph (𝄋)', () => {
    assert.ok(ctx.renderBeatContent('§').includes('𝄋'));
  });
  it('$ still renders Segno (legacy alias)', () => {
    assert.ok(ctx.renderBeatContent('$').includes('𝄋'));
  });
  it('r8 renders the eighth-note rest glyph (𝄾)', () => {
    assert.ok(ctx.renderBeatContent('r8').includes('𝄾'));
  });
  it('r1/r2/r4 still render their rest glyphs', () => {
    assert.ok(ctx.renderBeatContent('r1').includes('𝄻'));
    assert.ok(ctx.renderBeatContent('r2').includes('𝄼'));
    assert.ok(ctx.renderBeatContent('r4').includes('𝄽'));
  });
  it('optional chord A? wraps the chord in .optionalChord', () => {
    const html = ctx.renderBeatContent('A?');
    assert.ok(html.includes('optionalChord'));
    assert.ok(html.includes('chord-root'));
  });
  it('N.C. is unaffected by the diagram/optional logic', () => {
    const html = ctx.renderBeatContent('N.C.');
    assert.ok(html.includes('N.C.'));
    assert.ok(!html.includes('optionalChord'));
    assert.ok(!html.includes('diagSvg'));
  });
});

// ── chordsheet.com syntax: square brackets, time sigs, 3x repeats ─────────────

describe('tokenizeBars / parseBarStructures — chordsheet.com bar structures', () => {
  it('[A B_C] tokenizes as one bracket token', () => {
    assert.deepEqual([...ctx.tokenizeBars('[A B_C] D')], ['[A B_C]', 'D']);
  });
  it('[A B_C] becomes one bar with underscore-joined beats', () => {
    const bars = ctx.parseBarStructures(ctx.tokenizeBars('[A B_C] D'));
    assert.equal(bars.length, 2);
    assert.equal(bars[0].token, 'A_B_C');
    assert.equal(bars[1].token, 'D');
  });
  it('per-bar time signature 2:4 attaches to the next bar', () => {
    const bars = ctx.parseBarStructures(ctx.tokenizeBars('2:4 A 3:4 B C'));
    assert.equal(bars[0].timeSig, '2/4');
    assert.equal(bars[0].token, 'A');
    assert.equal(bars[1].timeSig, '3/4');
    assert.ok(!bars[2].timeSig); // time sig does not persist past one bar
    assert.equal(bars[2].token, 'C');
  });
  it('(A B)3x repeats three times (number-before-x form)', () => {
    const bars = ctx.parseBarStructures(ctx.tokenizeBars('(A B)3x'));
    assert.equal(bars.length, 6);
    assert.deepEqual(
      [...bars].map((b) => b.token),
      ['A', 'B', 'A', 'B', 'A', 'B']
    );
  });
  it('(A B)x3 still repeats three times (x-before-number form)', () => {
    const bars = ctx.parseBarStructures(ctx.tokenizeBars('(A B)x3'));
    assert.equal(bars.length, 6);
  });
});

describe('transposeChordToken — chordsheet.com tokens preserved', () => {
  it('transposes chords inside [ ] groups and keeps the brackets', () => {
    assert.equal(ctx.transposeChordToken('[A B_C]', 2, 'default'), '[B C#_D]');
  });
  it('passes a 2:4 time-signature token through unchanged', () => {
    assert.equal(ctx.transposeChordToken('2:4', 2, 'default'), '2:4');
  });
  it('preserves a trailing ? optional marker', () => {
    assert.equal(ctx.transposeChordToken('A7?', 2, 'default'), 'B7?');
  });
  it('preserves a trailing . diagram marker', () => {
    assert.equal(ctx.transposeChordToken('A7.', 2, 'default'), 'B7.');
  });
});

// ── chordsheet.com syntax: chord diagrams ─────────────────────────────────────

describe('chord diagrams — lookup + render', () => {
  it('built-in shapes resolve for common chords', () => {
    assert.deepEqual([...ctx.lookupDiagramVoicing('C').frets], ['x', 3, 2, 0, 1, 0]);
    assert.ok(ctx.lookupDiagramVoicing('G7').frets);
  });
  it('unknown chord without a definition returns null', () => {
    assert.equal(ctx.lookupDiagramVoicing('Bb13b9'), null);
  });
  it('trailing . on a known chord renders an SVG fretbox', () => {
    assert.ok(ctx.renderBeatContent('C.').includes('diagSvg'));
  });
  it('trailing . on a chord with no known diagram renders no fretbox (chord still shows)', () => {
    const html = ctx.renderBeatContent('Bb13b9.');
    assert.ok(!html.includes('diagSvg'));
    assert.ok(html.includes('chord-root'));
  });
});

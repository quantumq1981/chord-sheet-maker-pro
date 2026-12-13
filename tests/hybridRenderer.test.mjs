import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Loads the full render stack (utils → chordProcessing → csmpnParser →
// importPipeline → renderer) into one sandbox so renderHybridDoc() can be
// exercised directly without a DOM. renderHybridDoc only touches the DOM inside
// updatePreview(), not at module top, so this is safe.
function loadRenderer() {
  const root = new URL('..', import.meta.url);
  const read = (f) => readFileSync(new URL(f, root), 'utf8');

  const context = {
    window: {},
    document: {
      querySelector() {
        return null;
      },
      createElement() {
        return { click() {}, setAttribute() {}, style: {} };
      },
      body: { appendChild() {} },
    },
    fbSettings: { fgColor: '#111', bgColor: '#fff', chordColor: '#0044cc', barsPerRow: 4 },
    validationWarnings: [],
    notationPreference: 'sharp',
    console,
  };
  vm.createContext(context);
  vm.runInContext(read('chordGrammar.js'), context);
  vm.runInContext(read('utils.js'), context);
  vm.runInContext(read('chordProcessing.js'), context);
  vm.runInContext(read('csmpnParser.js'), context);
  vm.runInContext(read('importPipeline.js'), context);
  vm.runInContext(read('musicXmlCore.js'), context);
  vm.runInContext(read('renderer.js'), context);
  return context;
}

test('plain chart (no {hybrid}) renders through the unified SVG engine, not fake-book HTML', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('Title: Demo\nTime: 4/4\n\n- Verse\n| G | D | Em | C |\n');

  // Hybrid SVG engine output, not the fake-book HTML renderer
  assert.ok(out.includes('<svg'), 'should emit an <svg> element');
  // Even slash noteheads (filled parallelograms) for the zero-rhythm case
  assert.ok(out.includes('<polygon'), 'should draw slash noteheads');
  // Chord labels carried from the source
  assert.ok(out.includes('>G<'), 'should label the G chord');
  assert.ok(out.includes('>Em<'), 'should label the Em chord');
});

test('{hybrid} chart still renders notated rhythm through the same engine', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc(
    '- Verse\n| G | D | Em | C |\n{hybrid\nb1: 1:q(G) 2:e 2&:e 3:q 4:rq\n}'
  );
  assert.ok(out.includes('<svg'), 'should emit an <svg> element');
  assert.ok(out.includes('<polygon'), 'should draw noteheads for rhythm events');
});

test('empty source falls back to the fake-book renderer (no <svg>)', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('');
  assert.equal(typeof out, 'string');
  assert.ok(!out.includes('<svg'), 'empty chart must not produce a slash/rhythm SVG');
});

test('compound and simple charts both produce a single <svg> document', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('- Verse\nG D Em C\n');
  assert.equal((out.match(/<svg/g) || []).length, 1, 'one SVG document per chart');
  assert.ok(out.includes('>G<'));
});

// The load-bearing contract for reference-audio sync: the data-ci indices the
// renderer stamps on chord labels must line up, in order, with the chords
// csmpnChartToScore emits — otherwise a playhead highlights the wrong chord.
test('rendered data-ci chord indices align with the reference-audio score builder', () => {
  const ctx = loadRenderer();
  vm.runInContext(readFileSync(new URL('../audioCapture.js', import.meta.url), 'utf8'), ctx);
  const ac = ctx.window.AudioCapture;

  const source = 'Title: Sync\nTime: 4/4\n\n- Verse\n| C | Am_F | G |\n- Chorus\n| D | E |\n';
  const out = ctx.renderHybridDoc(source);

  // Extract (index → chord text) from the rendered SVG, in document order.
  const rendered = [];
  const re = /data-ci="(\d+)"[^>]*>([^<]+)</g;
  let m;
  while ((m = re.exec(out))) rendered[Number(m[1])] = m[2];

  // The builder's chord order (chordToMidi irrelevant here → stub).
  const built = ac.csmpnChartToScore(source, () => []);
  const builtSymbols = Array.from(built.score.bars).flatMap((b) =>
    Array.from(b.events).map((e) => e.symbol)
  );

  assert.equal(rendered.length, built.chordCount, 'same number of chords rendered and scored');
  assert.deepEqual(rendered, builtSymbols, 'chord N on the page is chord N in the score');
  // Spot-check the split bar: C(0) Am(1) F(2) G(3) D(4) E(5)
  assert.deepEqual(builtSymbols, ['C', 'Am', 'F', 'G', 'D', 'E']);
});

// A single chord bar in the no-events (zero-rhythm) path draws one filled
// polygon per slash notehead, so counting <polygon> gives the slash count.
const slashCount = (svg) => (svg.match(/<polygon/g) || []).length;

test('4/4 bar draws 4 slashes (regression)', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('Time: 4/4\n\n- Verse\n| G |\n');
  assert.equal(slashCount(out), 4);
});

test('12/8 bar collapses to 4 dotted-quarter slashes, not 12', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('Time: 12/8\n\n- Verse\n| G |\n');
  assert.equal(slashCount(out), 4, '12/8 should draw 4 slashes (one per dotted quarter)');
});

test('6/8 bar draws 2 slashes; 9/8 draws 3', () => {
  const ctx = loadRenderer();
  const out68 = ctx.renderHybridDoc('Time: 6/8\n\n- Verse\n| G |\n');
  const out98 = ctx.renderHybridDoc('Time: 9/8\n\n- Verse\n| G |\n');
  assert.equal(slashCount(out68), 2);
  assert.equal(slashCount(out98), 3);
});

const dotCount = (svg) => (svg.match(/<circle /g) || []).length;

test('compound meters add an augmentation dot per slash (12/8 -> 4 dots, 6/8 -> 2)', () => {
  const ctx = loadRenderer();
  const out128 = ctx.renderHybridDoc('Time: 12/8\n\n- Verse\n| G |\n');
  const out68 = ctx.renderHybridDoc('Time: 6/8\n\n- Verse\n| G |\n');
  assert.equal(dotCount(out128), 4);
  assert.equal(dotCount(out68), 2);
});

test('simple meters draw no augmentation dots', () => {
  const ctx = loadRenderer();
  const out44 = ctx.renderHybridDoc('Time: 4/4\n\n- Verse\n| G |\n');
  const out34 = ctx.renderHybridDoc('Time: 3/4\n\n- Verse\n| G |\n');
  assert.equal(dotCount(out44), 0);
  assert.equal(dotCount(out34), 0);
});

test('3/4 simple meter still draws 3 slashes (not collapsed)', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('Time: 3/4\n\n- Verse\n| G |\n');
  assert.equal(slashCount(out), 3);
});

// ── 16.2b: treble clef + key signature ──────────────────────────────────────
const sharpCount = (svg) => (svg.match(/♯/g) || []).length;
const flatCount = (svg) => (svg.match(/♭/g) || []).length;

test('renders a real treble clef glyph (U+1D11E)', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('- Verse\n| G |\n');
  assert.ok(out.includes('&#x1D11E;'), 'should emit the treble clef glyph');
});

test('key of G renders one sharp; key of D renders two', () => {
  const ctx = loadRenderer();
  const g = ctx.renderHybridDoc('Key: G\n\n- Verse\n| G |\n');
  const d = ctx.renderHybridDoc('Key: D\n\n- Verse\n| D |\n');
  assert.equal(sharpCount(g), 1);
  assert.equal(sharpCount(d), 2);
});

test('key of F renders one flat; key of Eb renders three', () => {
  const ctx = loadRenderer();
  // Use accidental-free chord roots so the count isolates the key signature —
  // chord roots now render proper ♭/♯ glyphs (they'd otherwise inflate the count).
  const f = ctx.renderHybridDoc('Key: F\n\n- Verse\n| C |\n');
  const eb = ctx.renderHybridDoc('Key: Eb\n\n- Verse\n| C |\n');
  assert.equal(flatCount(f), 1);
  assert.equal(flatCount(eb), 3);
});

test('key of C (and no key) renders no accidentals', () => {
  const ctx = loadRenderer();
  const c = ctx.renderHybridDoc('Key: C\n\n- Verse\n| C |\n');
  const none = ctx.renderHybridDoc('- Verse\n| C |\n');
  assert.equal(sharpCount(c) + flatCount(c), 0);
  assert.equal(sharpCount(none) + flatCount(none), 0);
});

test('minor and worded keys normalize (Em -> 1 sharp, "G major" -> 1 sharp)', () => {
  const ctx = loadRenderer();
  const em = ctx.renderHybridDoc('Key: Em\n\n- Verse\n| Em |\n');
  const gmaj = ctx.renderHybridDoc('Key: G major\n\n- Verse\n| G |\n');
  assert.equal(sharpCount(em), 1);
  assert.equal(sharpCount(gmaj), 1);
});

test('key signature appears once per section first row, not on every row', () => {
  const ctx = loadRenderer();
  // 8 bars at barsPerRow 4 = 2 rows, but one section → clef/keysig only on row 1
  const out = ctx.renderHybridDoc('Key: G\n\n- Verse\n| G | D | Em | C | G | D | Em | C |\n');
  assert.equal(sharpCount(out), 1);
});

// ── 16.2c: navigation markers + capo ────────────────────────────────────────
test('standalone nav marker is carried to the previous section and rendered', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('- Verse\n| G | D |\n- D.C. al Fine\n');
  assert.ok(out.includes('D.C. al Fine'), 'nav text should render');
  assert.ok(out.includes('text-anchor="end"'), 'nav text is right-aligned');
});

test('nav text in a section label is detected', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('- Outro Fine\n| G | C |\n');
  assert.ok(out.includes('text-anchor="end"'));
});

test('Coda / Segno words convert to Unicode musical symbols', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('- Verse\n| G |\n- To Coda\n');
  assert.ok(out.includes('𝄌'), 'Coda symbol rendered');
});

test('plain chart with no nav marker renders no right-aligned nav text', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('- Verse\n| G | D |\n');
  assert.ok(!out.includes('text-anchor="end"'));
});

test('capo metadata renders a Roman-numeral capo marker on the tab lane', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc(
    'Capo: 2\n\n- Verse\n| G |\n{hybrid\nb1: 1:q(G)\ntab1: 3,2,0,0,0,3 @ 1\n}'
  );
  assert.ok(out.includes('cap.II'), 'capo marker should show fret as Roman numeral');
});

test('capo marker is suppressed when the chart has no tab lane', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('Capo: 2\n\n- Verse\n| G | D |\n');
  assert.ok(!out.includes('cap.'), 'no capo marker without a tab staff');
});

// ── 16.2c-2: ending brackets + bar-model refactor ───────────────────────────
test('volta chart renders 1st and 2nd ending brackets', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('- Verse\n| 1. C | Am | 2. F | G |\n');
  assert.ok(out.includes('>1.</text>'), 'first ending label rendered');
  assert.ok(out.includes('>2.</text>'), 'second ending label rendered');
});

test('volta prefix no longer leaks into the chord label (refactor regression)', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('- Verse\n| 1. C | Am |\n');
  assert.ok(out.includes('>C</text>'), 'chord renders as C');
  assert.ok(!out.includes('1. C'), 'volta prefix is not part of the chord text');
});

test('chart without voltas renders no ending brackets', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('- Verse\n| C | Am | F | G |\n');
  assert.ok(!out.includes('>1.</text>'));
  assert.ok(!out.includes('>2.</text>'));
});

// ── 16.2c-3: strum arrows (Fake Book Settings) ──────────────────────────────
const downs = (svg) => (svg.match(/↓/g) || []).length;
const ups = (svg) => (svg.match(/↑/g) || []).length;

test('strum "down" draws one down-arrow per beat (4/4 bar = 4)', () => {
  const ctx = loadRenderer();
  ctx.fbSettings.strumMode = 'down';
  const out = ctx.renderHybridDoc('Time: 4/4\n\n- Verse\n| G |\n');
  assert.equal(downs(out), 4);
  assert.equal(ups(out), 0);
});

test('strum "alt" alternates down/up across beats', () => {
  const ctx = loadRenderer();
  ctx.fbSettings.strumMode = 'alt';
  const out = ctx.renderHybridDoc('Time: 4/4\n\n- Verse\n| G |\n');
  assert.equal(downs(out), 2);
  assert.equal(ups(out), 2);
});

test('custom strum pattern "D U" cycles across beats', () => {
  const ctx = loadRenderer();
  ctx.fbSettings.strumMode = 'custom';
  ctx.fbSettings.strumPattern = 'D U';
  const out = ctx.renderHybridDoc('Time: 4/4\n\n- Verse\n| G |\n');
  assert.equal(downs(out), 2);
  assert.equal(ups(out), 2);
});

test('strum "none" (default) draws no arrows', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('Time: 4/4\n\n- Verse\n| G |\n');
  assert.equal(downs(out) + ups(out), 0);
});

test('strum arrows suppressed on rows that have a tab lane', () => {
  const ctx = loadRenderer();
  ctx.fbSettings.strumMode = 'down';
  const out = ctx.renderHybridDoc('- Verse\n| G |\n{hybrid\nb1: 1:q(G)\ntab1: 3,2,0,0,0,3 @ 1\n}');
  assert.equal(downs(out), 0, 'no strum arrows over a tab lane');
});

// ── 16.2d: MusicXML export from the unified model ───────────────────────────
test('hrBuildMusicXml emits a score-partwise document with title', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('Title: Demo\n\n- Verse\n| C | Am | F | G |\n');
  assert.ok(xml.includes('<score-partwise version="4.0">'));
  assert.ok(xml.includes('<movement-title>Demo</movement-title>'));
  assert.ok(xml.includes('<measure-style><slash type="start" use-stems="no"/></measure-style>'));
});

test('empty chart exports null', () => {
  const ctx = loadRenderer();
  assert.equal(ctx.hrBuildMusicXml(''), null);
});

test('key signature fifths + mode are emitted (G major -> 1, Am -> minor)', () => {
  const ctx = loadRenderer();
  const g = ctx.hrBuildMusicXml('Key: G\n\n- Verse\n| G |\n');
  assert.ok(g.includes('<fifths>1</fifths><mode>major</mode>'));
  const am = ctx.hrBuildMusicXml('Key: Am\n\n- Verse\n| Am |\n');
  assert.ok(am.includes('<fifths>0</fifths><mode>minor</mode>'));
});

test('harmony root, kind, and slash-chord bass are emitted', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('- Verse\n| Am7 | D/F# |\n');
  assert.ok(xml.includes('<root-step>A</root-step>'));
  assert.ok(xml.includes('<kind>minor-seventh</kind>'));
  assert.ok(xml.includes('<bass><bass-step>F</bass-step><bass-alter>1</bass-alter></bass>'));
});

test('one slash notehead note per visual beat (4/4 -> 4, 12/8 -> 4)', () => {
  const ctx = loadRenderer();
  const four = ctx.hrBuildMusicXml('Time: 4/4\n\n- Verse\n| C |\n');
  assert.equal((four.match(/<notehead>slash<\/notehead>/g) || []).length, 4);
  const twelve = ctx.hrBuildMusicXml('Time: 12/8\n\n- Verse\n| C |\n');
  assert.equal((twelve.match(/<notehead>slash<\/notehead>/g) || []).length, 4);
});

test('repeat barlines and volta endings round-trip into MusicXML', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('- Verse\n|: 1. C | Am :| 2. F | G |\n');
  assert.ok(xml.includes('<repeat direction="forward"/>'), 'repeat start');
  assert.ok(xml.includes('<repeat direction="backward"/>'), 'repeat end');
  assert.ok(xml.includes('<ending number="1" type="start"/>'));
  assert.ok(xml.includes('<ending number="2" type="start"/>'));
});

test('section markers become rehearsal marks (= square, - none); nav suppressed', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('= Intro\n| C |\n- Verse\n| G |\n- D.C. al Fine\n');
  assert.ok(xml.includes('<rehearsal enclosure="square" default-y="40">Intro</rehearsal>'));
  assert.ok(xml.includes('<rehearsal enclosure="none" default-y="40">Verse</rehearsal>'));
  assert.ok(!xml.includes('D.C. al Fine'), 'nav marker is not a rehearsal mark');
});

// ── 16.2d-2: hybrid rhythm durations in MusicXML ────────────────────────────
test('hybrid chart exports at triplet-friendly resolution (divisions=12)', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('- Verse\n| G |\n{hybrid\nb1: 1:q(G) 2:e 2&:e 3:h\n}');
  assert.ok(xml.includes('<divisions>12</divisions>'));
  assert.ok(xml.includes('use-stems="yes"'), 'hybrid uses stemmed slashes');
});

test('event durations map to MusicXML note types', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('- Verse\n| G |\n{hybrid\nb1: 1:q(G) 2:e 2&:e 3:h\n}');
  // quarter (12 divs), eighths (6 divs), half (24 divs) at divisions=12
  assert.ok(xml.includes('<duration>12</duration><type>quarter</type>'));
  assert.ok(xml.includes('<duration>6</duration><type>eighth</type>'));
  assert.ok(xml.includes('<duration>24</duration><type>half</type>'));
});

test('rest events export as <rest>, not slash noteheads', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('- Verse\n| G |\n{hybrid\nb1: 1:q(G) 2:rq 3:h\n}');
  assert.ok(xml.includes('<note><rest/><duration>12</duration><type>quarter</type></note>'));
});

test('muted events use x notehead; accents emit <accent/>', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('- Verse\n| G |\n{hybrid\nb1: 1:q(G)x 2:q! 3:h\n}');
  assert.ok(xml.includes('<notehead>x</notehead>'), 'muted → x notehead');
  assert.ok(xml.includes('<articulations><accent/></articulations>'), 'accent notation');
});

test('hybrid harmony is placed at the event beat offset', () => {
  const ctx = loadRenderer();
  // chord change at beat 3 → offset (3-1)*12 = 24 divisions
  const xml = ctx.hrBuildMusicXml('- Verse\n| G |\n{hybrid\nb1: 1:h(G) 3:h(C)\n}');
  assert.ok(xml.includes('<root-step>G</root-step>'));
  assert.ok(xml.includes('<offset>24</offset><root><root-step>C</root-step>'));
});

// ── #3: tuplets in MusicXML (time-modification) ─────────────────────────────
test('triplet events emit <time-modification> 3:2 and tuplet start/stop brackets', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('- Verse\n| G |\n{hybrid\nb1: 1:e(G)t3 1&:et3 2:et3 3:h\n}');
  assert.equal(
    (
      xml.match(
        /<time-modification><actual-notes>3<\/actual-notes><normal-notes>2<\/normal-notes><\/time-modification>/g
      ) || []
    ).length,
    3,
    'all three triplet notes carry 3:2 time-modification'
  );
  assert.ok(xml.includes('<tuplet type="start"/>'), 'tuplet bracket opens');
  assert.ok(xml.includes('<tuplet type="stop"/>'), 'tuplet bracket closes');
});

test('triplet eighths are integer-exact and fill one beat (3 × 4 = 12 divs)', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('- Verse\n| G |\n{hybrid\nb1: 1:e(G)t3 1&:et3 2:et3 3:h\n}');
  // triplet eighth at divisions=12 → 6 × 2/3 = 4 divs each; no spurious rests inside
  assert.equal((xml.match(/<duration>4<\/duration><type>eighth<\/type>/g) || []).length, 3);
  const durs = [...xml.matchAll(/<duration>(\d+)<\/duration>/g)].map((m) => +m[1]);
  assert.equal(
    durs.reduce((a, b) => a + b, 0),
    48,
    'measure fills exactly (48 divs at div=12, 4/4)'
  );
});

test('non-tuplet events carry no time-modification', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml('- Verse\n| G |\n{hybrid\nb1: 1:q(G) 2:q 3:q 4:q\n}');
  assert.ok(!xml.includes('<time-modification>'));
  assert.ok(!xml.includes('<tuplet'));
});

test('hybrid export still emits repeat barlines and voltas', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml(
    '- Verse\n|: 1. C | Am :|\n{hybrid\nb1: 1:q(C) 2:q 3:q 4:q\nb2: 1:h(Am) 3:h\n}'
  );
  assert.ok(xml.includes('<repeat direction="forward"/>'));
  assert.ok(xml.includes('<repeat direction="backward"/>'));
  assert.ok(xml.includes('<ending number="1" type="start"/>'));
});

const svgHeight = (svg) => {
  const m = svg.match(/<svg[^>]*\bheight="([\d.]+)"/);
  return m ? parseFloat(m[1]) : 0;
};

test('compound meters get an auto-roomier layout (fewer bars per row than simple meters)', () => {
  const ctx = loadRenderer();
  // Same 8 bars in one section: 4/4 fits 4/row (2 rows); 12/8 is capped to 2/row (4 rows),
  // so the compound-meter chart must render taller. renderHybridDoc() now returns
  // fixed-size printed pages (height is the physical page height, not content
  // height), so this content-height comparison uses the continuous-SVG export
  // path instead, which still reports true total content height.
  const bars = '| C | C | C | C | C | C | C | C |';
  const h44 = svgHeight(ctx.renderHybridContinuousSvg(`Time: 4/4\n\n- V\n${bars}\n`));
  const h128 = svgHeight(ctx.renderHybridContinuousSvg(`Time: 12/8\n\n- V\n${bars}\n`));
  assert.ok(h44 > 0 && h128 > 0, 'both render an <svg> with a height');
  assert.ok(
    h128 > h44,
    `12/8 should render taller (fewer bars/row) than 4/4: got 12/8=${h128}, 4/4=${h44}`
  );
});

test('dense eighth scaffold in 12/8 renders evenly without overflowing the bar', () => {
  const ctx = loadRenderer();
  const out = ctx.window.toHybridCSMPN('Time: 12/8\n\n- V\n| Bb7 | Eb7 |\n', 'eighth');
  // No duration-overlap warnings should be raised for the corrected pattern.
  const svg = ctx.renderHybridDoc(out);
  assert.ok(svg.includes('<svg'), 'renders an svg');
  assert.ok(
    !ctx.validationWarnings.some((w) => /overlap/i.test(w)),
    `no overlap warnings expected, got: ${JSON.stringify(ctx.validationWarnings)}`
  );
});

// ── Pagination integration (Print/PDF) ──────────────────────────────────────
const pageContainerCount = (html) => (html.match(/class="print-page-container"/g) || []).length;
const clefCount = (html) => (html.match(/&#x1D11E;/g) || []).length;

test('a short chart renders as exactly one print-page-container', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('Title: Demo\nKey: G\n\n- Verse\n| G | D | Em | C |\n');
  assert.equal(pageContainerCount(out), 1);
  assert.equal(clefCount(out), 1);
});

test('a long chart paginates into multiple print-page-container pages, each carrying a clef', () => {
  const ctx = loadRenderer();
  // Build many sections/rows so the chart spans several printed pages.
  let src = 'Title: Long Chart\nKey: G\nTime: 4/4\n\n';
  for (let i = 0; i < 30; i++) {
    src += `- Section ${i}\n| G | D | Em | C | G | D | Em | C |\n`;
  }
  const out = ctx.renderHybridDoc(src);
  const pages = pageContainerCount(out);
  assert.ok(pages > 1, `expected multiple pages, got ${pages}`);
  // Every individual page must show at least one clef (its own section-first
  // row(s), or the synthetic continued-page header when a page starts
  // mid-section) so no page is missing notation context.
  const pageBodies = out.split('<div class="print-page-container">').slice(1);
  assert.equal(pageBodies.length, pages);
  for (const body of pageBodies) {
    assert.ok(clefCount(body) >= 1, 'page is missing a clef');
  }
  // The whole document must show at least as many clefs as pages (one per
  // page minimum; sections that start mid-page add more).
  assert.ok(clefCount(out) >= pages);
  assert.ok(out.includes('class="hybridModeChip"'), 'mode chip still present once');
});

test('SVG/PNG export (continuous SVG) is unaffected by how many printed pages the chart spans', () => {
  const ctx = loadRenderer();
  let src = 'Title: Long Chart\nKey: G\nTime: 4/4\n\n';
  for (let i = 0; i < 30; i++) {
    src += `- Section ${i}\n| G | D | Em | C | G | D | Em | C |\n`;
  }
  const svg = ctx.renderHybridContinuousSvg(src);
  assert.ok(svg.includes('<svg'), 'renders a continuous svg');
  assert.equal((svg.match(/<svg/g) || []).length, 1, 'exactly one continuous svg document');
  assert.ok(!svg.includes('print-page-container'), 'continuous export has no page-card wrapper');
  // Height should be much taller than a single printed page, confirming it is
  // the full content height, not a paginated fixed page height.
  assert.ok(svgHeight(svg) > 1200, `expected tall continuous svg, got height=${svgHeight(svg)}`);
});

// --- Chord-style settings apply live in Slash-Rhythm View ------------------
// Regression: hrChordText() used to print the raw source token, so the Fake
// Book chord-style settings (Half-Dim / Maj7 / accidental glyphs) were ignored
// in Slash-Rhythm View — changing a setting appeared to do nothing until the
// source was hand-edited. Labels now route through parseChordToken.
test('Slash-Rhythm labels honour the Half-Dim style setting (default ø7)', () => {
  const ctx = loadRenderer();
  ctx.fbSettings.halfDimStyle = 'slashed';
  const out = ctx.renderHybridDoc('- V\n| Cm7b5 |\n');
  assert.ok(out.includes('>Cø7<'), 'half-dim renders as ø7 by default');
  assert.ok(!out.includes('>Cm7b5<'), 'raw m7b5 token is not printed verbatim');
});

test('Slash-Rhythm labels update when Half-Dim style = m7♭5', () => {
  const ctx = loadRenderer();
  ctx.fbSettings.halfDimStyle = 'm7b5';
  const out = ctx.renderHybridDoc('- V\n| Cm7b5 |\n');
  assert.ok(out.includes('>Cm7♭5<'), 'half-dim renders as m7♭5 (proper flat) when set');
});

test('Slash-Rhythm labels render accidentals with proper glyphs', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc('- V\n| Bbmaj7 | F#m7 |\n');
  assert.ok(out.includes('B♭'), 'Bb root shows the flat glyph');
  assert.ok(out.includes('F♯'), 'F# root shows the sharp glyph');
});

test('Slash-Rhythm: alternate half-dim spellings normalize universally (min7b5 → ø7)', () => {
  const ctx = loadRenderer();
  ctx.fbSettings.halfDimStyle = 'slashed';
  const out = ctx.renderHybridDoc('- V\n| Cmin7b5 | D-7b5 |\n');
  assert.ok(out.includes('>Cø7<'), 'Cmin7b5 renders as Cø7');
  assert.ok(out.includes('>Dø7<'), 'D-7b5 renders as Dø7');
});

// ---- Meter changes (contract gap B, 2026-12-01): a `3:4` token changes the meter from that bar on ----
const MC =
  'Title: M\nTime: 4/4\nTempo: 120\n\n- A\nC | G | 3:4 F | C ||\n- B\nAm | 4:4 G ||\n{hybrid\n  bar1: 1:w(C)\n  bar2: 1:w(G)\n  bar3: 1:q(F) 2:q(F) 3:q(F)\n  bar4: 1:h(C) 3:q(C)\n}\n{hybrid\n  bar1: 1:q(Am) 3:q(Am)\n  bar2: 1:w(G)\n}\n';

test('meter change: the bar model carries a sticky per-bar meter across sections', () => {
  const ctx = loadRenderer();
  const hy = ctx.parseHybridChartFromCSMPN(MC);
  const bars = hy.sections.flatMap((s) => s.bars);
  assert.deepEqual(
    Array.from(bars, (b) => b.timeSig),
    ['4/4', '4/4', '3/4', '3/4', '3/4', '4/4']
  );
  assert.deepEqual(
    Array.from(bars, (b) => !!b.meterChange),
    [false, false, true, false, false, true]
  );
  // 3/4 bars accept beat 3 and reject nothing; no warnings anywhere
  assert.deepEqual(Array.from(hy.warnings), []);
  assert.equal(bars[2].events.length, 3);
});

test('meter change: MusicXML writes <time> where the meter changes, measures fill their own meter', () => {
  const ctx = loadRenderer();
  const xml = ctx.hrBuildMusicXml(MC);
  const times = [...xml.matchAll(/<measure number="(\d+)">[\s\S]*?(?=<measure|<\/part>)/g)]
    .map((m) => {
      const t = m[0].match(/<time><beats>(\d+)<\/beats><beat-type>(\d+)<\/beat-type><\/time>/);
      return t ? `${m[1]}:${t[1]}/${t[2]}` : null;
    })
    .filter(Boolean);
  assert.deepEqual(times, ['1:4/4', '3:3/4', '6:4/4']);
  // measure 3 (3/4) holds 3 quarters = 36 divisions
  const m3 = xml.match(/<measure number="3">[\s\S]*?<\/measure>/)[0];
  const divs = [...m3.matchAll(/<duration>(\d+)<\/duration>/g)].reduce((a, d) => a + +d[1], 0);
  assert.equal(divs, 36);
  // and a plain chart (no {hybrid}) writes the same changes
  const plain = ctx.hrBuildMusicXml(MC.replace(/\{hybrid[\s\S]*$/, ''));
  assert.equal((plain.match(/<time>/g) || []).length, 3);
});

test('meter change: the slash-rhythm SVG marks the new meter at the bar where it changes', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc(MC.replace(/\{hybrid[\s\S]*$/, ''));
  assert.equal((out.match(/class="hrMeter"/g) || []).length, 2);
  // without a change: no mark
  assert.equal(
    (ctx.renderHybridDoc('Title: X\nTime: 4/4\n\n- A\nC | G ||\n').match(/hrMeter/g) || []).length,
    0
  );
});

test('a triplet note before a straight note is measured by its sounding length (no false overlap drop)', () => {
  const ctx = loadRenderer();
  // 6/4: three half-note triplets on 1, 2, 3& (each sounds 2/3 of a half = 4/3 quarters), then F on 5.
  const src =
    'Title: T\nTime: 6/4\n\n- A\nC_D_E_F ||\n{hybrid\n  bar1: 1:h(C)t3 2:h(D)t3 3&:h(E)t3 5:h(F)\n}\n';
  const hy = ctx.parseHybridChartFromCSMPN(src);
  assert.deepEqual(Array.from(hy.warnings), []);
  assert.equal(hy.sections[0].bars[0].events.length, 4);
  // a straight half note still overlaps a note a quarter later
  const bad = ctx.parseHybridChartFromCSMPN(
    'Title: T\nTime: 4/4\n\n- A\nC_D ||\n{hybrid\n  bar1: 1:h(C) 2:q(D)\n}\n'
  );
  assert.equal(bad.sections[0].bars[0].events.length, 1);
});

// Phase 7 follow-up: the chord sheet opens on chords in Slash-Rhythm View too. Each named chord carries
// data-chord (the token as the chart writes it) on its <text> and on a larger transparent hit rect;
// `%` and N.C. are not chords to open. data-ci stays on the <text> only.
test('Slash-Rhythm chords carry data-chord + a hit rect; % and N.C. do not', () => {
  const ctx = loadRenderer();
  const out = ctx.renderHybridDoc(
    'Title: Tap\nTime: 4/4\n\n- Verse\n| C | Am_F | % | N.C. | Bb7 |\n'
  );
  const texts = [
    ...out.matchAll(/<text class="hrChord" data-ci="\d+"( data-chord="([^"]*)")?[^>]*>([^<]+)</g),
  ];
  const tagged = texts.filter((m) => m[2]).map((m) => m[2]);
  assert.deepEqual(tagged, ['C', 'Am', 'F', 'Bb7']);
  const hits = [
    ...out.matchAll(
      /<rect class="hrChordHit" data-chord="([^"]*)"[^>]*width="([\d.]+)" height="34" fill="transparent"\/>/g
    ),
  ];
  assert.deepEqual(
    hits.map((m) => m[1]),
    tagged,
    'one hit rect per tagged chord, same order'
  );
  assert.ok(
    hits.every((m) => Number(m[2]) >= 44),
    'hit areas are at least 44 user units wide'
  );
  assert.doesNotMatch(out, /class="hrChordHit"[^>]*data-ci=/, 'data-ci only on the text');
});

test('Slash-Rhythm chords line up with the chart text, so "Change this one" works there', () => {
  const ctx = loadRenderer();
  vm.runInContext(readFileSync(new URL('../chordGrammar.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(readFileSync(new URL('../chordSheet.js', import.meta.url), 'utf8'), ctx);
  const CS = ctx.window.ChordSheet || ctx.ChordSheet;
  const source = 'Title: Tap\nTime: 4/4\n\n- Verse\n| C | Am_F | G |\n- Chorus\n| D | E |\n';
  const out = ctx.renderHybridDoc(source);
  const drawn = [...out.matchAll(/<text class="hrChord"[^>]* data-chord="([^"]*)"/g)].map(
    (m) => m[1]
  );
  assert.equal(CS.isAligned(source, drawn), true);
});

const withChordSheet = () => {
  const ctx = loadRenderer();
  vm.runInContext(readFileSync(new URL('../chordGrammar.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(readFileSync(new URL('../chordSheet.js', import.meta.url), 'utf8'), ctx);
  return { ctx, CS: ctx.window.ChordSheet || ctx.ChordSheet };
};
const drawnChords = (out) =>
  [...out.matchAll(/<text class="hrChord"[^>]* data-chord="([^"]*)"/g)].map((m) => m[1]);

test('Slash-Rhythm: chords with marks or annotations are tagged with the core the sheet reads', () => {
  const { ctx, CS } = withChordSheet();
  const source = 'Title: T\nTime: 4/4\n\n- A\n| C? | G. | "soft"Am | F | D^ |\n';
  const drawn = drawnChords(ctx.renderHybridDoc(source));
  assert.deepEqual(drawn, ['C', 'G', 'Am', 'F', 'D']);
  assert.equal(CS.isAligned(source, drawn), true);
});

test('Slash-Rhythm: {hybrid} event chords are tappable and point at their own "(chord)"', () => {
  const { ctx, CS } = withChordSheet();
  const source =
    'Title: T\nTime: 4/4\n\n- A\n| C | G |\n{hybrid\n  bar1: 1:h(C) 3:h(E7)\n  bar2: 1:q(G) 2:q 3:h(Am7)\n}\n' +
    '- B\n| F |\n{hybrid\n  b1: 1h(F!) 3h(Bb)\n}\n';
  const out = ctx.renderHybridDoc(source);
  const tagged = [
    ...out.matchAll(/<text class="hrChord"[^>]* data-chord="([^"]*)" data-hsrc="([^"]*)"/g),
  ].map((m) => [m[1], m[2]]);
  assert.deepEqual(tagged, [
    ['C', '0.0.0'],
    ['E7', '0.0.1'],
    ['G', '0.1.0'],
    ['Am7', '0.1.2'],
    ['F', '1.0.0'],
    ['Bb', '1.0.1'],
  ]);
  // every address resolves to that very chord in the text, and changing one touches only it
  for (const [chord, addr] of tagged) {
    const occ = CS.hybridOccurrenceAt(source, addr);
    assert.ok(occ, addr);
    assert.equal(occ.token, chord);
    assert.equal(source.slice(occ.start, occ.end), chord);
  }
  const occ = CS.hybridOccurrenceAt(source, '0.0.1');
  const changed = CS.replaceOccurrence(source, occ, 'E7#9');
  assert.match(changed, /bar1: 1:h\(C\) 3:h\(E7#9\)/);
  assert.equal(changed.replace('E7#9', 'E7'), source);
  // the new text draws the new chord at the same address
  const again = [
    ...ctx.renderHybridDoc(changed).matchAll(/ data-chord="([^"]*)" data-hsrc="0\.0\.1"/g),
  ];
  assert.equal(again[0][1], 'E7#9');
});

test('Slash-Rhythm: "Change every" rewrites the bar lines and the {hybrid} chords', () => {
  const { CS } = withChordSheet();
  const source =
    'Title: T\n\n- A\n| C | G | C |\n{hybrid\n  bar1: 1:h(C) 3:h(G)\n  bar3: 1:w(C)\n}\n';
  assert.equal(CS.countEvery(source, 'C'), 4);
  const r = CS.replaceEvery(source, 'C', 'Cmaj7');
  assert.equal(r.count, 4);
  assert.match(r.text, /\| Cmaj7 \| G \| Cmaj7 \|/);
  assert.match(r.text, /bar1: 1:h\(Cmaj7\) 3:h\(G\)/);
  assert.match(r.text, /bar3: 1:w\(Cmaj7\)/);
  // the fake-book alignment list is unchanged: {hybrid} chords are not bar-line occurrences
  assert.deepEqual(
    Array.from(CS.chordOccurrences(source), (o) => o.token),
    ['C', 'G', 'C']
  );
});

test('Slash-Rhythm: {hybrid} addresses count like the parser (blank lines, other entries, rests, bad tokens)', () => {
  const { ctx, CS } = withChordSheet();
  ctx.setStatus = () => {}; // the bad token ('3:zz') is reported through the status line
  const source =
    'Title: T\n\n- A\n| C | D |\n\n{hybrid\n\n  sc: push\n  bar2: pm 1:q(D) 2:rq 3:zz 4:q(A7)\n  cue1: soft\n  bar1: 1:w(C)\n}\n';
  const drawn = [
    ...ctx
      .renderHybridDoc(source)
      .matchAll(/<text class="hrChord"[^>]* data-chord="([^"]*)" data-hsrc="([^"]*)"/g),
  ].map((m) => m[1] + '@' + m[2]);
  assert.deepEqual(drawn.sort(), ['A7@0.1.4', 'C@0.3.0', 'D@0.1.1'].sort());
  for (const d of drawn) {
    const [chord, addr] = d.split('@');
    assert.equal(CS.hybridOccurrenceAt(source, addr).token, chord);
  }
  assert.equal(CS.hybridOccurrenceAt(source, '0.1.9'), null);
});

test('Slash-Rhythm: centred event-chord hit areas never overlap', () => {
  const { ctx } = withChordSheet();
  const ev = '1:e(C) 1&:e(D) 2:e(E) 2&:e(F) 3:e(G) 3&:e(A) 4:e(B) 4&:e(C)';
  const out = ctx.renderHybridDoc(
    `Title: T\n\n- A\n| C | C | C | C |\n{hybrid\n  bar1: ${ev}\n  bar2: ${ev}\n  bar3: ${ev}\n  bar4: ${ev}\n}\n`
  );
  const rects = [
    ...out.matchAll(
      /<rect class="hrChordHit"[^>]*data-hsrc="(\d+)\.(\d+)\.\d+" x="([\d.-]+)" y="[\d.-]+" width="([\d.]+)"/g
    ),
  ].map((m) => ({ bar: m[2], x: Number(m[3]), w: Number(m[4]) }));
  assert.equal(rects.length, 32);
  for (let i = 1; i < rects.length; i++)
    if (rects[i].bar === rects[i - 1].bar)
      assert.ok(
        rects[i - 1].x + rects[i - 1].w <= rects[i].x + 1e-6,
        `rect ${i} overlaps the one before`
      );
});

test('Slash-Rhythm: in a split bar no hit area reaches under the next label', () => {
  const { ctx } = withChordSheet();
  const bar = 'Cmaj7_Dm7_Em7_Fmaj7';
  const out = ctx.renderHybridDoc(
    `Title: T\nTime: 4/4\n\n- A\n| ${bar} | ${bar} | ${bar} | ${bar} |\n`
  );
  const rects = [
    ...out.matchAll(
      /<rect class="hrChordHit" data-chord="([^"]*)" x="([\d.]+)"[^>]*width="([\d.]+)"/g
    ),
  ].map((m) => ({ chord: m[1], x: Number(m[2]), w: Number(m[3]) }));
  const texts = [
    ...out.matchAll(/<text class="hrChord"[^>]* data-chord="[^"]*" x="([\d.]+)"/g),
  ].map((m) => Number(m[1]));
  assert.equal(rects.length, 16);
  assert.ok(
    rects.some((r) => r.w < 44),
    'dense enough that areas are clipped'
  );
  for (let i = 0; i < rects.length - 1; i++)
    assert.ok(
      rects[i].x + rects[i].w <= texts[i + 1],
      `${rects[i].chord}'s area stops before the next label`
    );
  for (let i = 1; i < rects.length; i++)
    assert.ok(rects[i].x >= texts[i] - 2, 'and starts at its own label');
});

// Codex P2 on #411: a ";" lyric line inside a {hybrid} block is removed before the render when lyrics are
// hidden; the address must point at the same chord in the full text either way.
test('Slash-Rhythm: {hybrid} addresses survive hidden lyric lines', () => {
  const { ctx, CS } = withChordSheet();
  const source =
    'Title: T\n\n- A\n| C | C |\n{hybrid\n  ; la la la\n  bar1: 1:w(C)\n  bar2: 1:w(C)\n}\n';
  const filtered = source
    .split('\n')
    .filter((l) => !l.trim().startsWith(';'))
    .join('\n');
  for (const shown of [source, filtered]) {
    const addrs = [
      ...ctx.renderHybridDoc(shown).matchAll(/<text class="hrChord"[^>]* data-hsrc="([^"]*)"/g),
    ].map((m) => m[1]);
    assert.equal(addrs.length, 2);
    // the second drawn chord (bar 2) resolves to bar 2's "(C)" in the FULL source
    const occ = CS.hybridOccurrenceAt(source, addrs[1]);
    assert.equal(source.slice(occ.start - 10, occ.end), 'bar2: 1:w(C');
  }
});

// Codex P2 on #411: a chord's own parentheses are part of it ("C7(b9)"), unlike a group's "(A B)".
test('Slash-Rhythm: chord-quality parentheses stay with the chord', () => {
  const { ctx, CS } = withChordSheet();
  const source = 'Title: T\n\n- A\n| C7(b9) | (F G)x2 |\n{hybrid\n  bar1: 1:w(C7(b9))\n}\n';
  const occ = CS.hybridOccurrenceAt(source, '0.0.0');
  assert.equal(occ.token, 'C7(b9)');
  assert.match(CS.replaceOccurrence(source, occ, 'Dm'), /bar1: 1:w\(Dm\)\n/);
  assert.match(ctx.renderHybridDoc(source), /data-chord="C7\(b9\)" data-hsrc="0\.0\.0"/);
  assert.deepEqual(
    Array.from(CS.chordOccurrences(source), (o) => o.token),
    ['C7(b9)', 'F', 'G']
  );
});

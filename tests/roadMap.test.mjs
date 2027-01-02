import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DOMParser } from '@xmldom/xmldom';
import { loadRoadMap, plain, SONG } from './roadMapStack.mjs';

const ctx = loadRoadMap();
const R = ctx.RoadMap;
const form = (text, opts) =>
  R.read(text, opts)
    .roadmap.map((s) => `${s.section_id} ${s.display_name} ${s.bar_count}`)
    .join(' | ');

test('a chart becomes sections in order, with types, numbers, played bars and running time', () => {
  const s = R.read(SONG);
  assert.equal(
    form(SONG),
    'IN Intro 4 | V1 Verse 1 16 | CH1 Chorus 1 8 | V2 Verse 2 16 | CH2 Chorus 2 8 | SO Guitar Solo 8 | BR Bridge 4 | CH3 Chorus 3 8 | OUT Outro 2'
  );
  assert.equal(s.roadmap[5].section_type, 'SOLO_INSTRUMENTAL');
  assert.equal(s.metadata.estimated_duration_sec, Math.round((74 * 4 * 60) / 72));
  assert.equal(R.clock(s.metadata.estimated_duration_sec), '4:07');
  assert.equal(s.roadmap[1].lyrics_incipit, 'hello there my old friend of');
  assert.equal(s.roadmap[1].bar_count_confidence, 'HIGH');
  assert.equal(s.metadata.ending_type, 'FADE OUT');
  assert.deepEqual(plain(s.roadmap[6].arrangement_cues), [
    { bar_offset: 4, cue_type: 'TRANSITION', instruction: 'BIG BUILD' },
  ]);
  assert.equal(s.roadmap[6].dynamic_level, 'BUILD');
  assert.equal(s.roadmap[0].dynamic_level, null, 'not written, so not claimed');
});

test('labels: each kind is known, and one that is none of them stays as written', () => {
  const kinds = {
    'Pre-Chorus': 'PRE_CHORUS',
    'Post Chorus': 'POST_CHORUS',
    Hook: 'CHORUS',
    'Middle 8': 'BRIDGE',
    'Guitar Break': 'SOLO_INSTRUMENTAL',
    Break: 'BREAKDOWN',
    Tag: 'OUTRO',
    'Segue to Uptown': 'SEGUE',
  };
  for (const [label, type] of Object.entries(kinds))
    assert.equal(R.kindOf(label)?.type, type, label);
  for (const label of ['A', 'Head', '1st Ending', 'Adversely'])
    assert.equal(R.kindOf(label), null, label);
  assert.equal(R.read('- Head\n| C | F |').roadmap[0].section_type, null);
});

test('repeats and endings count as they are played', () => {
  assert.equal(form('- Verse\n|: Am | F | 1. C :| 2. G |'), 'V1 Verse 6');
  assert.equal(form('- Verse\n|: Am | F "PLAY 4X" :|'), 'V1 Verse 8');
  assert.equal(form('- Verse\n|: C | 1. D | 1. E :| 2. F | 2. G |'), 'V1 Verse 6');
  assert.equal(
    form('- Verse\n|: C | D :| E | F :|'),
    'V1 Verse 8',
    'a second :| goes back only to where the last one ended'
  );
  assert.equal(form('- Verse\n(A B)x3'), 'V1 Verse 6');
});

test('D.S. al Coda is written out in played order, and repeats are not taken again', () => {
  const chart =
    '- Verse\n|: C "Segno" | D | 1. E :| 2. E "To Coda" |\n- Chorus\n| G | A |\n- D.S. al Coda\n- Coda\n| B | C |';
  const s = R.read(chart);
  assert.deepEqual(plain(s.roadmap.map((x) => x.bars.map((b) => b.chords).join(' '))), [
    'C D E C D E',
    'G A',
    'C D E',
    'B C',
  ]);
  assert.equal(s.roadmap[2].display_name, 'Verse (again)');
  assert.ok(s.review.some((r) => r.field === 'form'));
});

test('D.C. al Fine stops at the Fine; a jump with its sign missing is reported, not guessed', () => {
  assert.equal(
    form('- A\n| C | D "Fine" |\n- B\n| E | F |\n- D.C. al Fine'),
    'A A 2 | B B 2 | A2 A (again) 2'
  );
  const s = R.read('- A\n| C | D |\n- B\n| E | F "D.S. al Coda" |');
  assert.equal(s.roadmap.length, 2);
  assert.match(s.review.map((r) => r.message).join(' '), /no Segno/);
});

test('a repeat that runs over two sections is written out', () => {
  assert.equal(
    form('- A\n|: C | D |\n- B\n| E | F :|\n- C\n| G |'),
    'A A 2 | B B 2 | A2 A (again) 2 | B2 B (again) 2 | C C 1'
  );
});

test('meter changes, a tempo map and compound meters all reach the running time', () => {
  const sec = (t) => R.read(t).metadata.estimated_duration_sec;
  assert.equal(sec('Tempo: 60\nTime: 4/4\n- A\n| C | 3:4 D | E |'), 10);
  assert.equal(sec('Tempo: 60\nTime: 12/8\n- A\n| C | D |'), 12);
  assert.equal(sec('Tempo: 60\nTempo Map: 1=60 3=120\n- A\n| C | D | E | F |'), 12);
  assert.equal(sec('- A\n| C |'), null, 'no tempo, no running time');
});

test('a half-time feel is a cue: neither bars nor time change', () => {
  const s = R.read('Tempo: 60\n- Bridge\n| C "HALF-TIME FEEL" | D |');
  assert.equal(s.roadmap[0].bar_count, 2);
  assert.equal(s.metadata.estimated_duration_sec, 8);
  assert.equal(s.roadmap[0].arrangement_cues[0].cue_type, 'TRANSITION');
});

test('sung words are never read as cues', () => {
  const s = R.read(
    "- Chorus\n| C | F |\n; Don't stop believin'\n; hit me with your best shot\n; (drums only)"
  );
  assert.deepEqual(plain(s.roadmap[0].arrangement_cues.map((c) => c.instruction)), ['DRUMS ONLY']);
  assert.equal(s.roadmap[0].lyrics.length, 2);
});

test('a section with words but no chords: the changes of the one before it, else a marked guess', () => {
  const s = R.read('- Verse\n| C | F | G | C |\n; one\n- Verse\n; two\n- Bridge\n; three\n; four');
  assert.deepEqual(plain(s.roadmap.map((x) => [x.bar_count, x.bar_count_confidence])), [
    [4, 'HIGH'],
    [4, 'MEDIUM'],
    [4, 'LOW'],
  ]);
  assert.equal(s.roadmap[2].bars[0].chords, 'N.C.');
});

test('a chart made from chords over words says its bars are assumed', () => {
  // the second section has more sung lines than bars: some of its chords were never written
  const csmpn = '- Verse 1\n| Am7 | F7 |\n; some words\n- Chorus\n| C | G |\n; one\n; two\n; three';
  const s = R.read(csmpn, { source: 'text' });
  assert.deepEqual(plain(s.roadmap.map((x) => x.bar_count_confidence)), ['MEDIUM', 'LOW']);
});

test('no section names: phrases that repeat are lettered and marked LOW; too little to go on stays whole', () => {
  const a = 'C F G C Am F G C ';
  const s = R.read(a + a + 'Dm G C A Dm G C C ' + a);
  assert.deepEqual(plain(s.roadmap.map((x) => x.display_name)), ['A', 'A (2)', 'B', 'A (3)']);
  assert.ok(s.roadmap.every((x) => x.bar_count_confidence === 'LOW' && x.bar_count === 8));
  assert.equal(R.read('C F G C').roadmap.length, 1);
});

test('what the chart does not say is null and listed', () => {
  const s = R.read('- Verse\n| C |');
  for (const f of ['title', 'key', 'tempo_bpm', 'reference_artist']) {
    assert.equal(s.metadata[f], null, f);
    assert.ok(
      s.review.some((r) => r.field === f),
      f
    );
  }
  assert.equal(s.metadata.time_signature, '4/4');
  assert.ok(s.review.some((r) => r.field === 'time_signature'));
});

test('writing a chart and reading it back changes nothing', () => {
  const charts = [
    SONG,
    '- Verse\n|: Am | F "HARD STOP ON 4" | 1. C :| 2. G |\n- Outro\n| C | 3:4 G "COLD STOP" |]',
    '- V\n. C G\n{tab\n  C: 0,1,0,2,3,x\n}\n// C x32010\n{vt q:c4}',
    'Tempo: 60\nTempo Map: 1=60 3=120\nCapo: 2\n- A\n| C_G | D | E | F |',
    readFileSync(new URL('fixtures/txt/hybrid-guitar-cue.csmpn', import.meta.url), 'utf8'),
    readFileSync(new URL('fixtures/txt/hybrid-muted-funk.csmpn', import.meta.url), 'utf8'),
  ];
  const keep = (s) =>
    plain({ ...s, review: 0, roadmap: s.roadmap.map((x) => ({ ...x, bar_count_confidence: 0 })) });
  for (const c of charts) {
    const s = R.read(c);
    assert.deepEqual(keep(R.read(R.write(s))), keep(s));
  }
});

test('a note on a bar is not part of its chord: drawn beside it, and a noted % still plays', () => {
  const chart = 'Tempo: 60\n- A\n| C "HARD STOP" | % "D.S. al Coda" |';
  const bars = ctx.parseHybridChartFromCSMPN(chart).sections[0].bars;
  assert.deepEqual(plain(bars.map((b) => [b.chordToken, b.annotation])), [
    ['C', 'HARD STOP'],
    ['%', 'D.S. al Coda'],
  ]);
  const svg = ctx.renderHybridDoc(chart);
  assert.match(svg, />HARD STOP</);
  assert.doesNotMatch(svg, /C&quot;/);
  assert.ok(
    ctx.AudioPlayback.buildSchedule(chart).strikes.some((s) => s.t >= 4),
    'the second bar sounds'
  );
});

test('the chord behind a Segno or Coda sign moves with the key', () => {
  assert.equal(ctx.transposeWholeText('| §C | oG | Bb |', 2), '| §D | oA | C |');
});

// ── MusicXML form ────────────────────────────────────────────────────────────

const measure = (n, chord, inner = '', end = '') =>
  `<measure number="${n}">${inner}<harmony><root><root-step>${chord}</root-step></root><kind>major</kind></harmony>${end}</measure>`;
const score = (...m) =>
  new DOMParser().parseFromString(
    `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">${m.join('')}</part></score-partwise>`,
    'text/xml'
  );
const bar = (inner, where = 'right') => `<barline location="${where}">${inner}</barline>`;
const mark = (t) =>
  `<direction><direction-type><rehearsal>${t}</rehearsal></direction-type></direction>`;

test('MusicXML: rehearsal marks, repeats, endings, D.S. al Coda, meter and tempo changes reach the chart', () => {
  const xml = score(
    measure(
      1,
      'C',
      mark('Verse') +
        '<attributes><time><beats>4</beats><beat-type>4</beat-type></time></attributes><sound tempo="100"/><direction><direction-type><segno/></direction-type></direction>' +
        bar('<repeat direction="forward"/>', 'left')
    ),
    measure(
      2,
      'D',
      bar('<ending number="1" type="start"/>', 'left'),
      bar('<ending number="1" type="stop"/><repeat direction="backward"/>')
    ),
    measure(
      3,
      'E',
      bar('<ending number="2" type="start"/>', 'left'),
      '<direction><direction-type><coda/></direction-type></direction>' +
        bar('<ending number="2" type="stop"/>')
    ),
    measure(
      4,
      'F',
      mark('Chorus') +
        '<attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes><sound tempo="120"/>',
      '<direction><direction-type><words>D.S. al Coda</words></direction-type><sound dalsegno="s"/></direction>'
    ),
    measure(5, 'G', '<direction><direction-type><coda/></direction-type></direction>')
  );
  const text = ctx.MusicXmlForm.writeChart(
    { title: 'T', time: '4/4', tempo: '100' },
    ['C', 'D', 'E', 'F', 'G'],
    ctx.MusicXmlForm.readForm(xml),
    4
  );
  assert.match(text, /- Verse\n\|: C "SEGNO" \| 1\. D :\| 2\. E "TO CODA" \|/);
  assert.match(text, /Tempo Map: 1=100 4=120/);
  assert.match(text, /- Chorus\n\| 3:4 F "D\.S\. AL CODA" \|/);
  const s = R.read(text);
  assert.deepEqual(plain(s.roadmap.map((x) => x.bars.map((b) => b.chords).join(' '))), [
    'C D C E',
    'F',
    'C E',
    'G',
  ]);
});

test('MusicXML: an ending for several passes is played on each of them', () => {
  const end = (n, type) => `<ending number="${n}" type="${type}"/>`;
  const chart = (...m) =>
    ctx.MusicXmlForm.writeChart(
      { title: 'T', time: '4/4' },
      ['C', 'D', 'E', 'F', 'G'].slice(0, m.length),
      ctx.MusicXmlForm.readForm(score(...m)),
      4
    );
  const body = [
    measure(1, 'C', mark('Verse') + bar('<repeat direction="forward"/>', 'left')),
    measure(
      2,
      'D',
      bar(end('1, 2', 'start'), 'left'),
      bar(end('1, 2', 'stop') + '<repeat direction="backward"/>')
    ),
    measure(3, 'E', bar(end('3', 'start'), 'left'), bar(end('3', 'stop'))),
  ];
  const played = (t) => plain(R.read(t).roadmap.map((s) => s.bars.map((b) => b.chords).join(' ')));
  assert.deepEqual(played(chart(...body)), ['C D C D C E']);
  // what follows the repeat, and a second plain repeat, are left as they are
  const more = chart(
    ...body,
    measure(4, 'F', mark('Chorus') + bar('<repeat direction="forward"/>', 'left')),
    measure(5, 'G', bar('<repeat direction="backward"/>'))
  );
  assert.deepEqual(played(more), ['C D C D C E', 'F G']);
  assert.equal(R.read(more).roadmap[1].bar_count, 4);
  assert.match(more, /\|: F \| G :\|/);
});

test('MusicXML: a score with no form of its own is left to the plain import', () => {
  assert.equal(ctx.MusicXmlForm.readForm(score(measure(1, 'C'), measure(2, 'D'))), null);
});

test('importMusicXML keeps the form it finds, and SongModel writes it', () => {
  const src = readFileSync(new URL('../importPipeline.js', import.meta.url), 'utf8');
  assert.match(src, /song\.form = [^;]*MusicXmlForm\?\.readForm\(xml\)/);
  ctx.testForm = ctx.MusicXmlForm.readForm(
    score(measure(1, 'C', mark('Intro')), measure(2, 'D', mark('Verse')))
  );
  const text = vm.runInContext(
    "const m = new SongModel(); m.sections = [{ label: '- Main', bars: ['C', 'D'] }]; m.form = testForm; m.toCSMPN()",
    ctx
  );
  assert.equal(text, '- Intro\n| C |\n\n- Verse\n| D |]');
});

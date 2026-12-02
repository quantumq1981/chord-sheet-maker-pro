/*
 * songDetails.test.mjs — the song-detail chips' read/write rules (songDetails.js).
 * The chart text is the single source of truth: an edit must change exactly one
 * header line and leave every other line as it was.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = vm.createContext({ console });
vm.runInContext(readFileSync(new URL('../songDetails.js', import.meta.url), 'utf8'), ctx);
const SD = ctx.SongDetails;
const { readSongDetails: read, setSongDetail: set, songDetailChips: chips } = SD;

const CHART =
  'Title: Sin City Blues\nComposer: Czemba\nStyle: Swing\nTempo: 81\nTime: 4/4\nKey: Bb\nCapo: 2\n\n- Verse\n| Bb7 | Eb7 | Bb7 | % |';

test('reads every field from the header lines', () => {
  const d = read(CHART);
  assert.deepEqual(
    {
      title: d.title,
      composer: d.composer,
      key: d.key,
      time: d.time,
      tempo: d.tempo,
      style: d.style,
    },
    {
      title: 'Sin City Blues',
      composer: 'Czemba',
      key: 'Bb',
      time: '4/4',
      tempo: '81',
      style: 'Swing',
    }
  );
  assert.equal(d.titleFromFirstLine, false);
});

test('reads Artist: as the composer and never Tempo Map: as the tempo', () => {
  const d = read('Title: X\nArtist: Someone\nTempo Map: 1=117.6 9=119.2\n\nC G');
  assert.equal(d.composer, 'Someone');
  assert.equal(d.tempo, '');
});

test('a plain first line is the title; a chord line or section marker is not', () => {
  assert.equal(read('Amazing Grace\n\nC G Am F').title, 'Amazing Grace');
  assert.equal(read('Amazing Grace\n\nC G').titleFromFirstLine, true);
  assert.equal(read('C G Am F\nF G C').title, '');
  assert.equal(read('Bb7_A7 | Eb6 | %').title, '');
  assert.equal(read('- Verse\nC G').title, '');
  assert.equal(read('Key: C\nC G').title, '');
  assert.equal(read('').title, '');
});

test('changing a field rewrites only its line', () => {
  const out = set(CHART, 'key', 'C');
  const a = CHART.split('\n');
  const b = out.split('\n');
  assert.equal(b.length, a.length);
  const changed = a.map((l, i) => (l === b[i] ? -1 : i)).filter((i) => i >= 0);
  assert.deepEqual(changed, [5]);
  assert.equal(b[5], 'Key: C');
});

test('an Artist: line keeps its label', () => {
  assert.equal(set('Title: X\nArtist: A\n\nC', 'composer', 'B'), 'Title: X\nArtist: B\n\nC');
});

test('clearing a field removes its line, and the blank line it leaves on top', () => {
  assert.equal(set('Title: X\nKey: G\n\nC G', 'key', ''), 'Title: X\n\nC G');
  assert.equal(set('Key: G\n\nC G', 'key', '  '), 'C G');
  assert.equal(
    set('Title: X\n\nC G', 'tempo', ''),
    'Title: X\n\nC G',
    'clearing an absent field is a no-op'
  );
});

test('a new field is inserted in header order, inside the header block', () => {
  assert.equal(
    set('Title: X\nKey: G\n\nC G', 'tempo', '120'),
    'Title: X\nTempo: 120\nKey: G\n\nC G'
  );
  assert.equal(
    set('Title: X\nKey: G\n\nC G', 'style', 'Funk'),
    'Title: X\nStyle: Funk\nKey: G\n\nC G'
  );
  assert.equal(set('Key: G\n\nC G', 'title', 'New'), 'Title: New\nKey: G\n\nC G');
  assert.equal(set('Title: X\n\nC G', 'key', 'D'), 'Title: X\nKey: D\n\nC G');
});

test('a mid-chart key change is not where a new header line goes', () => {
  const out = set('Title: X\n\n- A\nC G\nKey: D\n- B\nD A', 'tempo', '90');
  assert.equal(out, 'Title: X\nTempo: 90\n\n- A\nC G\nKey: D\n- B\nD A');
});

test('a header added to a bare chart gets a blank line before the chart', () => {
  assert.equal(set('- Verse\nC G', 'key', 'C'), 'Key: C\n\n- Verse\nC G');
  assert.equal(set('', 'title', 'Song'), 'Title: Song\n');
  assert.equal(set('Capo: 2\n\nC G', 'key', 'G'), 'Capo: 2\nKey: G\n\nC G');
});

test('a title read from the first line is replaced, not duplicated', () => {
  assert.equal(
    set('Amazing Grace\n\nC G', 'title', 'Amazing Grace (G)'),
    'Title: Amazing Grace (G)\n\nC G'
  );
  assert.equal(set('Amazing Grace\n\nC G', 'title', ''), 'C G');
});

test('header lines typed under a first-line title: new lines go below it', () => {
  let t = 'Amazing Grace\nComposer: John Newton\nTime: 3/4\n\n- Verse\n| G | C |';
  t = set(t, 'key', 'G');
  assert.equal(t, 'Amazing Grace\nComposer: John Newton\nTime: 3/4\nKey: G\n\n- Verse\n| G | C |');
  t = set(t, 'title', 'Amazing Grace (G)');
  assert.equal(
    t,
    'Title: Amazing Grace (G)\nComposer: John Newton\nTime: 3/4\nKey: G\n\n- Verse\n| G | C |'
  );
  assert.equal(set('Amazing Grace\n\nC G', 'key', 'G'), 'Amazing Grace\nKey: G\n\nC G');
  assert.equal(
    set('Amazing Grace\n\nC G', 'composer', 'Newton'),
    'Amazing Grace\nComposer: Newton\n\nC G'
  );
});

test('duplicate lines: the chips read and edit the one the parser uses (the last)', () => {
  assert.equal(read('Tempo: 100\nTempo: 120\n\nC').tempo, '120');
  assert.equal(read('Composer: A\nArtist: B\n\nC').composer, 'B');
  assert.equal(set('Tempo: 100\nTempo: 120\n\nC', 'tempo', '90'), 'Tempo: 90\n\nC');
  assert.equal(
    set('Title: X\nComposer: A\nArtist: B\n\nC', 'composer', 'Z'),
    'Title: X\nArtist: Z\n\nC'
  );
  assert.equal(set('Title: X\nTempo: 100\nTempo: 120\n\nC', 'tempo', ''), 'Title: X\n\nC');
  assert.equal(
    set('Tempo: 100\nTempo: 120\n\nC', 'key', 'D'),
    'Tempo: 100\nTempo: 120\nKey: D\n\nC',
    'a new line goes after the last duplicate, not between them'
  );
});

test('a value cannot inject a line break', () => {
  const out = set('Title: X\n\nC G', 'title', 'Evil\nKey: F#\n- Verse');
  assert.equal(out, 'Title: Evil Key: F# - Verse\n\nC G');
  assert.equal(read(out).key, '');
});

test('round trip: what you set is what you read, for every field', () => {
  let text = '- Verse\n| C | G |';
  for (const f of SD.FIELDS) text = set(text, f.id, 'v-' + f.id);
  const d = read(text);
  for (const f of SD.FIELDS) assert.equal(d[f.id], 'v-' + f.id);
  assert.ok(text.endsWith('\n\n- Verse\n| C | G |'), 'chart body untouched');
  for (const f of SD.FIELDS) text = set(text, f.id, '');
  assert.equal(text, '- Verse\n| C | G |');
});

test('the text still parses with the app parser after an edit', () => {
  const ctx = vm.createContext({ console });
  for (const f of ['chordGrammar.js', 'utils.js', 'chordProcessing.js', 'csmpnParser.js']) {
    vm.runInContext(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx);
  }
  const parse = vm.runInContext('parseCSMPN', ctx);
  const out = set(set(CHART, 'key', 'C'), 'tempo', '100');
  const doc = parse(out);
  assert.equal(doc.key, 'C');
  assert.equal(String(doc.tempo), '100');
  assert.equal(doc.title, 'Sin City Blues');
  // With duplicate lines the chip and the parser still agree after an edit.
  const dup = set('Tempo: 100\nTempo: 120\nComposer: A\nArtist: B\n\n| C |', 'tempo', '90');
  assert.equal(String(parse(dup).tempo), '90');
  assert.equal(parse(dup).composer, read(dup).composer);
});

test('chips: display order, empty state and accessible names', () => {
  const c = chips(read('Title: Peg\nKey: G\n\nC'));
  assert.deepEqual(
    Array.from(c, (x) => x.id),
    ['title', 'composer', 'key', 'time', 'tempo', 'style']
  );
  assert.equal(c[0].aria, 'Title: Peg. Edit');
  assert.equal(c[1].empty, true);
  assert.equal(c[1].aria, 'Add composer');
});

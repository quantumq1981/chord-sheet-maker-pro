// The Road Map and Band Maverick Pro's arrangement notes: the form that app reads, and the notes on their sections here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadRoadMap, plain, SONG } from './roadMapStack.mjs';

const ctx = loadRoadMap();
const {
  RoadMap: R,
  Arrangement: A,
  RoadMapStore: S,
  RoadMapSheet: H,
  BandNotes: B,
  FamilyContract: C,
} = ctx;
const HUB = { app: 'bandleaderhq', bandId: 'b1', songId: 's1' };
const memory = (full) => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (full) throw new Error('full');
      m.set(k, String(v));
    },
  };
};
const record = (over) =>
  S.cleanRecord({
    song_id: 'm1',
    title: 'First Dance',
    master: SONG,
    hub: HUB,
    media: [],
    versions: [],
    ...over,
  });
const place = (fields, song) =>
  B.placeNotes(
    B.readNotes(fields).ideas,
    song.roadmap.map((s) => ({ name: s.display_name, type: s.section_type }))
  );

test('the form Band Maverick Pro reads: sections, bars, cues, running time, and each version of it', () => {
  const master = R.read(SONG);
  const song = A.run(master, [
    { op: 'set_bars', section_id: 'V2', bars: 8 },
    { op: 'insert_cue', section_id: 'BR', bar_offset: 2, text: 'Hits' },
  ]).song;
  const version = A.makeVersion(master, song, {
    id: 'v1',
    parent_id: 'm1',
    label: 'Wedding',
    now: 'x',
  });
  const store = memory();
  assert.equal(S.publish(store, record({ versions: [version] })), true);
  const got = plain(C.songFormFor(C.readSongForms(store.getItem(C.FORMS_KEY)), HUB));
  assert.equal(got.title, 'First Dance');
  assert.deepEqual(
    got.sections.map((s) => s.bars),
    [4, 16, 8, 16, 8, 8, 4, 8, 2]
  );
  assert.equal(got.seconds, 247);
  assert.deepEqual(got.sections[6].cues, [{ bar: 4, text: 'BIG BUILD' }]);
  assert.equal(got.versions[0].label, 'Wedding');
  assert.equal(got.versions[0].sections[3].badge, 'CUT FROM 16 TO 8 BARS');
  assert.deepEqual(got.versions[0].sections[6].cues, [
    { bar: 2, text: 'HITS' },
    { bar: 4, text: 'BIG BUILD' },
  ]);
});

test('nothing is published for a chart that belongs to no song, and a full browser is reported', () => {
  const store = memory();
  assert.equal(S.publish(store, record({ hub: null })), true);
  assert.equal(store.getItem(C.FORMS_KEY), null);
  assert.equal(S.publish(memory(true), record()), false);
});

test('a song finds its own record, a record without a song by title, never another song’s', () => {
  const other = { ...HUB, songId: 's2' };
  const mine = record();
  const loose = record({ song_id: 'm2', hub: null });
  assert.equal(S.forSong([loose, mine], HUB, 'renamed').song_id, 'm1');
  assert.equal(S.forSong([mine], other, 'First Dance'), null);
  assert.equal(S.forSong([mine, loose], other, 'first dance').song_id, 'm2');
  assert.equal(record({ hub: { app: 'x', bandId: 'b', songId: 's' } }).hub, null);
});

test('a form out of the notes: written lengths are sure, the others are marked guesses, and nothing claims a running time', () => {
  const notes = B.readNotes(
    {
      form_harmony:
        'INTRO\nGuitar alone\nVERSE (8 BARS)\nE7 for four bars, followed by A7 for another four bars\nBRIDGE\nQuiet',
    },
    { key: 'E' }
  );
  const chart = B.formChart({ title: 'T', key: 'E', bpm: 100 }, notes.form);
  const song = R.read(chart, { source: 'notes' });
  assert.deepEqual(
    plain(song.roadmap.map((s) => [s.display_name, s.bar_count, s.bar_count_confidence])),
    [
      ['Intro', 8, 'LOW'],
      ['Verse', 8, 'HIGH'],
      ['Bridge', 8, 'LOW'],
    ]
  );
  const form = S.songForm(record({ master: chart, source: 'notes' }));
  assert.equal(form.seconds, undefined);
  assert.deepEqual(plain(form.sections.map((s) => [!!s.guess, !!s.chords])), [
    [true, false],
    [false, true],
    [true, false],
  ]);
  // nobody wrote chords for the intro: the page shows none, instead of "no chord"
  assert.deepEqual(plain(song.roadmap.map((s) => H.chordRows(s).rows.length)), [0, 2, 0]);
  // the same text as an ordinary chart has only the section with bars
  assert.equal(R.read(chart).roadmap.length, 1);
  assert.equal(record({ source: 'typed' }).source, 'typed');
});

test('notes land on their sections, and follow a version', () => {
  const master = R.read(SONG);
  const fields = {
    general_notes: 'Before second verse, drop the bass.\nKeep it gentle.',
    endingCue: 'Ring out',
  };
  const p = place(fields, master);
  assert.deepEqual(plain(p.sections.map((x) => x.length)), [0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const cut = place(fields, A.run(master, [{ op: 'delete_section', section_id: 'V2' }]).song);
  assert.deepEqual(plain(cut.whole.map((i) => i.text)), [
    'Before second verse, drop the bass.',
    'Keep it gentle.',
  ]);
});

test('the printed page and the text carry the notes, escaped', () => {
  const master = R.read(SONG);
  const notes = place({ drums: 'Brushes <all> night', endingCue: 'Ring out' }, master);
  const html = H.toHtml(master, { notes });
  assert.match(html, /<li>Drums: Brushes &lt;all&gt; night<\/li>/);
  assert.ok(html.indexOf('Ring out') < html.indexOf('Whole song'));
  const md = H.toMarkdown(master, { notes });
  assert.match(md, /FADE OUT\n {3}- Ring out\n/);
  assert.match(md, /\*\*Whole song\*\*\n\n- Drums: Brushes \\<all\\> night/);
  assert.ok(H.fit(master, notes).pt <= H.fit(master).pt);
  assert.equal(H.toMarkdown(master).includes('Whole song'), false);
});

test('a link for the band brings the notes and leaves the reference to the sender’s library at home', async () => {
  const link = await S.encodeLink(record(), 'https://x.test/', null, {
    key: 'C',
    notes: { drums: 'Brushes' },
  });
  const got = plain((await S.decodeLink(link.slice(link.indexOf('#')))).record);
  assert.equal(got.hub, null);
  assert.deepEqual(got.band, { key: 'C', notes: { drums: 'Brushes' } });
  assert.equal('band' in plain(record()), false);
});

test('the page: the notes module loads after the contract, and Save to Band Maverick Pro sends the form too', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('vendor/band-notes.js') < html.indexOf('src="roadMapStore.js"'));
  assert.match(html, /RoadMapView\.sync\(\);\n\s+if \(!sent\.hubOpen\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadRoadMap, plain, SONG } from './roadMapStack.mjs';

const ctx = loadRoadMap();
const { RoadMap: R, Arrangement: A, RoadMapStore: S, RoadMapSheet: H } = ctx;
const master = R.read(SONG);
const song = A.run(master, [
  { op: 'set_bars', section_id: 'V2', bars: 8 },
  { op: 'set_ending', text: 'cold stop' },
]).song;
const version = plain(
  A.makeVersion(master, song, {
    id: 'v1',
    parent_id: 'm1',
    label: 'Smith Wedding',
    now: '2026-12-31T00:00:00Z',
  })
);
const record = {
  song_id: 'm1',
  title: 'First Dance',
  master: SONG,
  source: null,
  updated: null,
  versions: [version],
  media: [
    {
      media_id: 'a',
      type: 'LIVE_AUDIO',
      label: 'Bellagio 2025',
      url: null,
      file: 'x.mp3',
      is_default: true,
      times: { V2: { start_sec: 10, end_sec: 42 } },
      timing: 'auto',
    },
    {
      media_id: 'b',
      type: 'PLAY_ALONG_VIDEO',
      label: 'YouTube video',
      url: 'https://youtu.be/dQw4w9WgXcQ',
      is_default: false,
      times: {},
      timing: null,
    },
  ],
};
const store = (init = {}) => ({
  data: { ...init },
  getItem(k) {
    return this.data[k] ?? null;
  },
  setItem(k, v) {
    this.data[k] = v;
  },
});

test('kept and read back; a full or broken storage never throws', () => {
  const st = store();
  assert.equal(S.save(st, S.put([], S.cleanRecord(record))), true);
  const back = S.load(st);
  assert.equal(back[0].versions[0].gig_label, 'Smith Wedding');
  assert.equal(A.resolveVersion(R.read(back[0].master), back[0].versions[0]).conflict, null);
  assert.equal(
    S.save(
      {
        setItem() {
          throw new Error('full');
        },
      },
      []
    ),
    false
  );
  assert.deepEqual(plain(S.load(store({ [S.KEY]: '{oops' }))), []);
  assert.deepEqual(plain(S.load(store({ [S.KEY]: '{"v":1,"songs":[null,{"title":"x"}]}' }))), []);
});

test('a version opened in Chart is found again as that version, never as a new master', () => {
  const list = [S.cleanRecord(record)];
  assert.equal(S.versionOf(list, 'first dance (smith wedding)').version.song_id, 'v1');
  assert.equal(S.versionOf(list, 'First Dance'), null);
  assert.equal(S.forTitle(list, 'FIRST DANCE').song_id, 'm1');
});

test('the backup and the offline copy carry the road maps', () => {
  for (const f of ['backupRestore.js', 'offlineStore.js'])
    assert.ok(readFileSync(new URL('../' + f, import.meta.url), 'utf8').includes(`'${S.KEY}'`), f);
});

test('the link carries the chart, the versions and videos, not the recordings', async () => {
  const url = await S.encodeLink(
    S.cleanRecord(record),
    'https://bandmaverickpro.com/charts/',
    'v1'
  );
  assert.ok(url.startsWith('https://bandmaverickpro.com/charts/#roadmap=z'));
  assert.ok(url.length < 2500, String(url.length));
  const got = await S.decodeLink(url.slice(url.indexOf('#')));
  assert.equal(got.show, 'v1');
  assert.equal(got.record.master, SONG);
  assert.deepEqual(plain(got.record.media.map((m) => [m.type, m.is_default])), [
    ['PLAY_ALONG_VIDEO', true],
  ]);
});

test('a damaged or hostile link gives nothing, or only what is safe', async () => {
  for (const h of ['', '#roadmap=', '#roadmap=zAAAA', '#roadmap=p%%%', '#other=1'])
    assert.equal(await S.decodeLink(h), null, h);
  const evil = {
    v: 1,
    record: {
      title: 'x',
      master: '- A\n| C |',
      media: [
        { type: 'PLAY_ALONG_VIDEO', url: 'javascript:alert(1)' },
        {
          type: 'LIVE_AUDIO',
          url: 'https://evil.example/a.mp3',
          label: 7,
          times: { __proto__: 1, V1: { start_sec: 'x' } },
        },
      ],
      versions: [{ patch: 'no' }, 5],
      extra: '<script>',
    },
  };
  const got = await S.decodeLink(
    '#roadmap=p' + Buffer.from(JSON.stringify(evil)).toString('base64url')
  );
  assert.deepEqual(plain(got.record.media.map((m) => [m.type, m.url, m.label])), [
    ['LIVE_AUDIO', null, 'Recording'],
  ]);
  assert.equal(got.record.versions.length, 0);
  assert.equal(got.record.extra, undefined);
});

test('Export writes the schema, with this version’s badges, warning and section times', () => {
  const rec = S.cleanRecord(record);
  const diff = A.compare(master, song);
  const o = plain(S.songObject(rec, song, { version: rec.versions[0], master, diff }));
  assert.deepEqual(Object.keys(o), [
    'song_id',
    'version_info',
    'metadata',
    'reference_media',
    'roadmap',
    'segue_out',
    'review',
  ]);
  assert.equal(o.version_info.parent_song_id, 'm1');
  assert.equal(o.reference_media[0].sync_status, 'FORM_MODIFIED_WARNING');
  const v2 = o.roadmap.find((s) => s.section_id === 'V2');
  assert.equal(v2.custom_edit_badge, 'CUT FROM 16 TO 8 BARS');
  assert.deepEqual(v2.media_sync, { start_sec: 10, end_sec: 26 });
  assert.ok(o.roadmap.every((s) => ['HIGH', 'MEDIUM', 'LOW'].includes(s.bar_count_confidence)));
  const seg = R.read('- A\n| C | D "SEGUE INTO UPTOWN" |');
  assert.equal(S.songObject(rec, seg).segue_out.next_song_title, 'UPTOWN');
});

test('the stand sheet: everything on it, nothing executable, no controls in print', () => {
  const nasty = R.read('Title: <img src=x onerror=alert(1)>\n- Verse <b>\n| C "</p><script>" |');
  const html = H.toHtml(nasty, { label: '<i>' });
  assert.doesNotMatch(html, /<img|<script|<i>|<b>\|/);
  const sheet = H.toHtml(song, {
    label: 'Smith Wedding',
    diff: A.compare(master, song),
    button: true,
  });
  for (const t of ['CUT FROM 16 TO 8 BARS', 'Ending: COLD STOP', 'BIG BUILD', 'Key C'])
    assert.ok(sheet.includes(t), t);
  assert.match(sheet, /@media print\{[^@]*\.no-print\{display:none!important\}/);
  assert.match(sheet, /background:#fff;color:#000/);
});

test('a pattern played over and over prints once with its count; a cue in it keeps the bars apart', () => {
  const four = '| C | G | Am | F |\n';
  const rows = (t) => plain(H.chordRows(R.read('- V\n' + t).roadmap[0]));
  assert.deepEqual([rows(four.repeat(4)).rows.length, rows(four.repeat(4)).times], [1, 4]);
  assert.equal(rows(four + '| C | G "STOP" | Am | F |').rows.length, 2);
  assert.equal(rows(four + '| C | G | Am | G |').times, 1);
});

test('as text: safe Markdown with bars, badges and what was left out', () => {
  const cut = A.ops.delete_section(master, { section_id: 'SO' }).song;
  const md = H.toMarkdown(cut, { label: 'Gig', diff: A.compare(master, cut) });
  assert.match(md, /^# First Dance \(Gig\)/);
  assert.match(md, /2\. \*\*Verse 1\*\*, 16 bars/);
  assert.match(md, /Left out: Guitar Solo/);
});

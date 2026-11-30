/*
 * libraryList.test.mjs — the Library place's song list (libraryList.js), which
 * replaced the Load button's prompt() in UI redesign Phase 5.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function load(withSongDetails) {
  const ctx = vm.createContext({ console });
  if (withSongDetails)
    vm.runInContext(readFileSync(new URL('../songDetails.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(readFileSync(new URL('../libraryList.js', import.meta.url), 'utf8'), ctx);
  return ctx.LibraryList;
}
const plain = (rows) => JSON.parse(JSON.stringify(rows));

const LIB = [
  {
    title: 'Sin City Blues',
    content: 'Title: Sin City Blues\nComposer: Czemba\nKey: Bb\n\n| Bb7 |',
    savedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    title: 'Peg',
    content: 'Title: Peg\nArtist: Steely Dan\nKey: G\n\n| G |',
    savedAt: '2026-11-29T09:00:00.000Z',
  },
  {
    title: 'Amazing Grace',
    content: 'Amazing Grace\n\n| G | C |',
    savedAt: '2026-11-15T12:00:00.000Z',
  },
];

test('newest first, and each row keeps its index in the stored library', () => {
  const L = load(true);
  const rows = plain(L.listSongs(LIB));
  assert.deepEqual(
    rows.map((r) => [r.title, r.index]),
    [
      ['Peg', 1],
      ['Amazing Grace', 2],
      ['Sin City Blues', 0],
    ]
  );
});

test('the line under the title reads the song’s own header (Artist: counts as composer)', () => {
  const L = load(true);
  const [peg, grace, sin] = plain(L.listSongs(LIB));
  assert.equal(peg.meta, 'Steely Dan · Key G · 2026-11-29');
  assert.equal(grace.meta, '2026-11-15');
  assert.equal(sin.meta, 'Czemba · Key Bb · 2026-11-01');
});

test('works without SongDetails loaded (fallback reader)', () => {
  const L = load(false);
  const sin = plain(L.listSongs(LIB)).find((r) => r.title === 'Sin City Blues');
  assert.equal(sin.meta, 'Czemba · Key Bb · 2026-11-01');
});

test('find: every word, any order, case- and accent-insensitive, over title/composer/key', () => {
  const L = load(true);
  const titles = (q) => plain(L.listSongs(LIB, q)).map((r) => r.title);
  assert.deepEqual(titles('steely'), ['Peg']);
  assert.deepEqual(titles('BLUES czemba'), ['Sin City Blues']);
  assert.deepEqual(titles('grâce'), ['Amazing Grace']);
  assert.deepEqual(titles('  '), ['Peg', 'Amazing Grace', 'Sin City Blues']);
  assert.deepEqual(titles('zzz'), []);
});

test('bad entries are skipped; missing title / date are handled', () => {
  const L = load(true);
  const rows = plain(
    L.listSongs([null, 7, { content: '| C |' }, { title: 'B', savedAt: 'junk' }, { title: 'A' }])
  );
  assert.deepEqual(
    rows.map((r) => [r.title, r.index, r.day]),
    [
      ['B', 3, ''],
      ['A', 4, ''],
      ['Untitled', 2, ''],
    ]
  );
  assert.deepEqual(plain(L.listSongs('not a list')), []);
  assert.deepEqual(plain(L.listSongs(undefined)), []);
});

test('delete with Undo: hidden rows are left out; removeSong drops exactly one entry by key', () => {
  const L = load(true);
  const pegKey = L.songKey(LIB[1]);
  assert.deepEqual(
    plain(L.listSongs(LIB, '', [pegKey])).map((r) => r.title),
    ['Amazing Grace', 'Sin City Blues']
  );
  assert.equal(plain(L.listSongs(LIB))[0].songKey, pegKey);
  const after = plain(L.removeSong(LIB, pegKey));
  assert.deepEqual(
    after.map((s) => s.title),
    ['Sin City Blues', 'Amazing Grace']
  );
  assert.equal(LIB.length, 3, 'the input is not changed');
  // Two saves of one title at different times are different songs.
  const twice = [LIB[0], { ...LIB[0], savedAt: '2026-11-02T00:00:00.000Z' }];
  assert.equal(plain(L.removeSong(twice, L.songKey(twice[1]))).length, 1);
  assert.equal(plain(L.removeSong(twice, L.songKey(twice[1])))[0].savedAt, LIB[0].savedAt);
  assert.deepEqual(plain(L.removeSong(LIB, 'missing')).length, 3);
  assert.equal(L.songKey(null), '');
});

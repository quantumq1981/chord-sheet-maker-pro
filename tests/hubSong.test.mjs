/* hubSong.test.mjs — a chart keeps the Band Maverick Pro song it came from, and no other chart gets it (hubSong.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = vm.createContext({});
for (const f of ['vendor/family-contract.js', 'hubSong.js'])
  vm.runInContext(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), ctx);
const H = ctx.HubSong;
const FC = ctx.FamilyContract;
const HUB = { app: 'bandleaderhq', bandId: 'b1', songId: 's1' };
const plain = (v) => JSON.parse(JSON.stringify(v));

test('the reference counts while the chart has the title it came with', () => {
  const t = H.tie(HUB, 'Mustang Sally');
  assert.equal(H.hubFor(t, ' mustang sally '), HUB);
  assert.equal(H.hubFor(t, 'Peg'), null);
  assert.equal(H.hubFor(null, 'Peg'), null);
  assert.equal(H.tie(null, 'Peg'), null);
  assert.equal(H.tie({ bandId: 'b1' }, 'Peg'), null);
});

test('renaming the chart keeps its song; pasting or loading another one does not', () => {
  const t = H.tie(HUB, 'Mustang Sally');
  const renamed = H.afterEdit(t, 'Mustang Sally', 'Mustang Sally (in G)', false);
  assert.equal(H.hubFor(renamed, 'Mustang Sally (in G)'), HUB);
  assert.equal(H.hubFor(H.afterEdit(t, 'Mustang Sally', 'Peg', true), 'Peg'), null);
  // Another chart was loaded (nobody told us), then typed in.
  assert.equal(H.hubFor(H.afterEdit(t, 'Peg', 'Peg 2', false), 'Peg 2'), null);
  assert.equal(H.afterEdit(t, 'Mustang Sally', 'mustang sally', false), t);
});

test('a chart that arrives, or is opened from the library, brings its own song or none', () => {
  const t = H.tie(HUB, 'Mustang Sally');
  const other = { app: 'bandleaderhq', bandId: 'b1', songId: 's2' };
  assert.equal(H.hubFor(H.arrived(t, other, 'Peg'), 'Peg'), other);
  // The same title without a reference is another chart (a second version sent from Tab Translator Pro).
  assert.equal(H.hubFor(H.arrived(t, undefined, 'mustang sally'), 'Mustang Sally'), null);
  assert.equal(H.arrived(t, undefined, 'Peg'), t);
  assert.equal(H.arrived(null, undefined, 'Peg'), null);
});

test('a chart without a name never holds a song: every other nameless chart would inherit it', () => {
  for (const none of ['', '  ', undefined, 'Untitled', ' untitled '])
    assert.equal(H.tie(HUB, none), null);
  assert.equal(H.hubFor({ hub: HUB, title: '' }, ''), null);
});

test('a library song keeps the reference of the chart that is saved, never of the one it replaces', () => {
  const t = H.tie(HUB, 'Peg');
  assert.deepEqual(plain(H.libraryEntry(t, 'Peg', '| G |', 'now')), {
    title: 'Peg',
    content: '| G |',
    savedAt: 'now',
    hub: HUB,
  });
  assert.deepEqual(plain(H.libraryEntry(H.arrived(t, undefined, 'Peg'), 'Peg', '| C |', 'now')), {
    title: 'Peg',
    content: '| C |',
    savedAt: 'now',
  });
  // The page writes exactly this: an older version of the song with the same title must not lend its reference.
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const save = page.slice(
    page.indexOf("getElementById('btnSave')"),
    page.indexOf('saveSongLibrary(library);', page.indexOf("getElementById('btnSave')"))
  );
  assert.match(save, /HubSong\.libraryEntry\(hubTie, songTitle, text\)/);
  assert.doesNotMatch(save, /\.hub\b/);
});

test('it survives storage, and damage reads as nothing', () => {
  const t = H.tie(HUB, 'Peg');
  assert.deepEqual(plain(H.read(JSON.stringify(t))), plain(t));
  for (const bad of [null, '', '{', '{}', '"x"', '{"hub":{}}']) assert.equal(H.read(bad), null);
});

test('song details as Band Maverick Pro files them', () => {
  const meta = (d) => plain(H.songMeta(d));
  assert.deepEqual(
    meta({ title: ' Peg ', composer: 'Steely Dan', key: 'G major', tempo: '♩ = 117', time: '4/4' }),
    { title: 'Peg', artist: 'Steely Dan', key: 'G', bpm: 117, timeSig: '4/4' }
  );
  assert.equal(meta({ key: 'e minor' }).key, 'Em');
  assert.equal(meta({ key: 'B♭' }).key, 'Bb');
  assert.equal(meta({ key: 'F#m' }).key, 'F#m');
  assert.deepEqual(meta({ key: 'H', tempo: 'Slow', time: 'C' }), { title: 'Untitled' });
  assert.equal(meta({ tempo: '1/4 = 92' }).bpm, 92);
  assert.equal(meta({ tempo: '9999' }).bpm, undefined);
});

test('what is sent passes the family contract', () => {
  const [chart, page] = H.artifacts('Peg', 'Title: Peg\n| G |', new Uint8Array([1]));
  const built = FC.buildHubInboxEnvelope(
    {
      song: H.songMeta({ title: 'Peg', tempo: '117', key: 'G' }),
      artifacts: [
        { kind: chart.kind, format: chart.format, name: chart.name, text: chart.text },
        { kind: page.kind, format: page.format, name: page.name, role: page.role, file: 'f1' },
      ],
    },
    { source: 'chord-sheet-maker-pro', hub: HUB }
  );
  assert.equal(built.ok, true, built.reason);
  assert.equal(FC.readHubInboxEnvelope(built.value).ok, true);
});

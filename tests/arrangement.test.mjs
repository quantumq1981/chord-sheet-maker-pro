import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRoadMap, plain, SONG } from './roadMapStack.mjs';

const ctx = loadRoadMap();
const { RoadMap: R, Arrangement: A } = ctx;
const master = R.read(SONG);
const by = (song, id) => song.roadmap.find((s) => s.section_id === id);
const ids = (song) => plain(song.roadmap.map((s) => s.section_id)).join(' ');
const ok = (r) => {
  assert.equal(r.error, undefined);
  return r.song;
};

test('no change ever touches the song it is given', () => {
  const before = JSON.stringify(master);
  const calls = {
    transpose: { semitones: 3 },
    set_key: { key: 'Eb' },
    set_tempo: { bpm: 90 },
    set_ending: { text: 'cold stop' },
    set_count_off: { text: 'two bars' },
    set_bars: { section_id: 'CH3', bars: 4 },
    duplicate_section: { section_id: 'BR' },
    delete_section: { section_id: 'V2' },
    move_section: { section_id: 'SO', after: 'BR' },
    reorder_sections: { order: plain(master.roadmap.map((s) => s.section_id)).reverse() },
    split_section: { section_id: 'V1', at_bar: 9 },
    merge_sections: { first: 'IN', second: 'V1' },
    insert_cue: { section_id: 'V1', bar_offset: 2, text: 'stop' },
    remove_cue: { section_id: 'BR', index: 0 },
    add_section: { name: 'Sax Solo', bars: 8, after: 'BR' },
  };
  assert.deepEqual(
    Object.keys(calls).sort(),
    Object.keys(A.ops).sort(),
    'every change is covered here'
  );
  for (const [name, args] of Object.entries(calls)) {
    const song = ok(A.ops[name](master, args));
    assert.notEqual(song, master, name);
    assert.equal(JSON.stringify(master), before, name);
    // and the result is a chart that reads back to the same bars
    assert.equal(
      R.read(R.write(song))
        .roadmap.map((s) => s.bar_count)
        .join(),
      song.roadmap.map((s) => s.bar_count).join(),
      name
    );
  }
});

test('shortening keeps the first bars; lengthening repeats the pattern; the time follows', () => {
  const cut = ok(A.ops.set_bars(master, { section_id: 'V2', bars: 8 }));
  assert.equal(by(cut, 'V2').bar_count, 8);
  assert.equal(
    master.metadata.estimated_duration_sec - cut.metadata.estimated_duration_sec,
    27,
    '8 bars at 72'
  );
  const long = ok(A.ops.set_bars(master, { section_id: 'BR', bars: 6 }));
  assert.deepEqual(plain(by(long, 'BR').bars.map((b) => b.chords)), [
    'Am',
    'F',
    'C',
    'G',
    'Am',
    'F',
  ]);
});

test('cutting inside a repeat writes it out first, and says when a cue went with the cut', () => {
  const s = ok(A.ops.set_bars(master, { section_id: 'CH3', bars: 6 }));
  assert.deepEqual(plain(by(s, 'CH3').bars.map((b) => b.chords)), ['F', 'G', 'C', 'C', 'F', 'G']);
  assert.ok(by(s, 'CH3').bars.every((b) => b.left === 'single' && b.right === 'single'));
  assert.match(
    A.ops.set_bars(master, { section_id: 'BR', bars: 2 }).note,
    /1 cue was in the bars cut/
  );
});

test('a % never ends up repeating the wrong bar', () => {
  const song = R.read('- Verse\n| C | % | G | % |');
  const s = ok(A.ops.split_section(song, { section_id: 'V1', at_bar: 4 }));
  assert.equal(s.roadmap[1].bars[0].chords, 'G');
});

test('transposing: chords, slash basses, extensions, {hybrid} and {tab}; the key follows; and back', () => {
  const song = R.read(
    'Key: C\n- A\n| Cmaj7 | G/B | F#m7b5_B7#9 | N.C. "HOLD G" |\n{tab\n  C: 0,1,0,2,3,x\n}\n{hybrid\nbar1: 1:h(Cmaj7) 3:q\n}'
  );
  const up = ok(A.ops.transpose(song, { semitones: 2 }));
  assert.deepEqual(plain(up.roadmap[0].bars.map((b) => b.chords)), [
    'Dmaj7',
    'A/C#',
    'Abm7b5_C#7#9',
    'N.C.',
  ]);
  assert.equal(up.roadmap[0].bars[0].hybrid.bar, '1:h(Dmaj7) 3:q');
  assert.deepEqual(plain(up.roadmap[0].tab), [['D: 2,3,2,4,5,x']]);
  assert.equal(up.roadmap[0].arrangement_cues[0].instruction, 'HOLD G', 'words don’t move');
  assert.equal(up.metadata.key, 'D');
  assert.equal(ok(A.ops.transpose(up, { semitones: -2 })).metadata.transposed, 0);
  assert.equal(ok(A.ops.set_key(song, { key: 'Bb' })).metadata.transposed, -2);
  assert.match(A.ops.set_key(song, { key: 'Dm' }).error, /major to minor/);
});

test('a solo is played over the section before it; a breakdown gets no invented chords', () => {
  const solo = ok(A.ops.add_section(master, { name: 'Sax Solo', bars: 6, after: 'BR' }));
  assert.deepEqual(plain(by(solo, 'SO2').bars.map((b) => b.chords)), [
    'Am',
    'F',
    'C',
    'G',
    'Am',
    'F',
  ]);
  const drums = ok(
    A.ops.add_section(master, { name: 'Drum Breakdown', bars: 4, before: 'CH3', cue: 'drums only' })
  );
  assert.ok(by(drums, 'BD2').bars.every((b) => b.chords === 'N.C.'));
  assert.equal(ids(drums), 'IN V1 CH1 V2 CH2 SO BR BD2 CH3 OUT');
});

test('the ending stays on the last bar, whatever section is last', () => {
  const s = ok(
    A.run(master, [
      { op: 'set_ending', text: 'cold stop' },
      { op: 'delete_section', section_id: 'OUT' },
    ])
  );
  const last = by(s, 'CH3');
  assert.deepEqual(plain(last.arrangement_cues.map((c) => c.instruction)), ['COLD STOP']);
  assert.ok(!JSON.stringify(s.roadmap).includes('FADE OUT'), 'the old ending is replaced');
});

test('a cue on one playing of a repeat is not played both times', () => {
  const s = ok(
    A.ops.insert_cue(master, { section_id: 'CH3', bar_offset: 8, text: 'hard stop on 4' })
  );
  assert.equal(by(s, 'CH3').bars.length, 8);
  assert.match(R.write(s), /C "HARD STOP ON 4"/);
  assert.match(
    A.ops.insert_cue(master, { section_id: 'CH3', bar_offset: 9, text: 'x' }).error,
    /bars 1 to 8/
  );
});

test('a cue can’t break the chart it is written into', () => {
  const s = ok(
    A.ops.insert_cue(master, { section_id: 'V1', bar_offset: 1, text: 'stop" | {hybrid\n} _ x' })
  );
  const back = R.read(R.write(s));
  assert.equal(ids(back), ids(master));
  assert.equal(by(back, 'V1').bar_count, 16);
});

test('wrong requests are refused with a reason', () => {
  const bad = [
    ['set_bars', { section_id: 'V1', bars: 0 }],
    ['set_bars', { section_id: 'nope', bars: 4 }],
    ['set_bars', { section_id: 'V1', bars: 2.5 }],
    ['reorder_sections', { order: ['IN', 'IN'] }],
    ['merge_sections', { first: 'IN', second: 'CH1' }],
    ['split_section', { section_id: 'IN', at_bar: 1 }],
    ['set_tempo', { bpm: NaN }],
    ['transpose', { semitones: 12 }],
    ['add_section', { name: '', bars: 4, after: 'IN' }],
  ];
  for (const [op, args] of bad) assert.ok(A.ops[op](master, args).error, op);
  assert.ok(
    A.ops.delete_section(R.read('- A\n| C |'), { section_id: 'A' }).error,
    'the last section stays'
  );
  assert.ok(A.run(master, [{ op: 'constructor' }]).error);
});

test('several changes are all made or none', () => {
  const r = A.run(master, [
    { op: 'delete_section', section_id: 'V2' },
    { op: 'delete_section', section_id: 'V2' },
  ]);
  assert.ok(r.error);
  assert.equal(r.song, undefined);
});

// ── JSON Patch ───────────────────────────────────────────────────────────────

test('RFC 6902: the appendix cases', () => {
  const cases = [
    [{ foo: 'bar' }, [{ op: 'add', path: '/baz', value: 'qux' }], { baz: 'qux', foo: 'bar' }],
    [
      { foo: ['bar', 'baz'] },
      [{ op: 'add', path: '/foo/1', value: 'qux' }],
      { foo: ['bar', 'qux', 'baz'] },
    ],
    [{ baz: 'qux', foo: 'bar' }, [{ op: 'remove', path: '/baz' }], { foo: 'bar' }],
    [{ foo: ['bar', 'qux', 'baz'] }, [{ op: 'remove', path: '/foo/1' }], { foo: ['bar', 'baz'] }],
    [
      { foo: { bar: 'baz', waldo: 'fred' }, qux: { corge: 'grault' } },
      [{ op: 'move', from: '/foo/waldo', path: '/qux/thud' }],
      { foo: { bar: 'baz' }, qux: { corge: 'grault', thud: 'fred' } },
    ],
    [
      { foo: ['all', 'grass', 'cows', 'eat'] },
      [{ op: 'move', from: '/foo/1', path: '/foo/3' }],
      { foo: ['all', 'cows', 'eat', 'grass'] },
    ],
    [
      { foo: ['bar'] },
      [{ op: 'add', path: '/foo/-', value: ['abc', 'def'] }],
      { foo: ['bar', ['abc', 'def']] },
    ],
    [{ '/': 9, '~1': 10 }, [{ op: 'test', path: '/~01', value: 10 }], { '/': 9, '~1': 10 }],
    [{ foo: null }, [{ op: 'copy', from: '/foo', path: '/bar' }], { foo: null, bar: null }],
  ];
  for (const [doc, patch, want] of cases)
    assert.deepEqual(plain(A.applyPatch(doc, patch).doc), want);
  const bad = [
    [{ baz: 'qux' }, [{ op: 'test', path: '/baz', value: 'bar' }]],
    [{ foo: 'bar' }, [{ op: 'add', path: '/baz/bat', value: 'qux' }]],
    [{ foo: [1] }, [{ op: 'add', path: '/foo/5', value: 2 }]],
    [{ foo: [1] }, [{ op: 'remove', path: '/foo/01' }]],
    [{ foo: 1 }, [{ op: 'replace', path: '/bar', value: 2 }]],
    [{ a: { b: 1 } }, [{ op: 'move', from: '/a', path: '/a/b' }]],
    [{}, [{ op: 'add', path: '/__proto__/hit', value: 1 }]],
  ];
  for (const [doc, patch] of bad) assert.ok(A.applyPatch(doc, patch).error, JSON.stringify(patch));
  assert.equal({}.hit, undefined);
});

test('random runs of changes: the patch from the master always gives the version back', () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (let run = 0; run < 60; run++) {
    let song = master;
    for (let k = 0; k < 6; k++) {
      const list = song.roadmap;
      const s = list[rnd(list.length)];
      const t = list[rnd(list.length)];
      const pick = [
        ['set_bars', { section_id: s.section_id, bars: 1 + rnd(20) }],
        ['duplicate_section', { section_id: s.section_id }],
        ['delete_section', { section_id: s.section_id }],
        ['move_section', { section_id: s.section_id, before: t.section_id }],
        ['split_section', { section_id: s.section_id, at_bar: 2 }],
        ['transpose', { semitones: 1 + rnd(5) }],
        ['add_section', { name: 'Drum Break', bars: 4, after: s.section_id }],
        ['insert_cue', { section_id: s.section_id, bar_offset: 1, text: 'stop' }],
      ][rnd(8)];
      const r = A.ops[pick[0]](song, pick[1]);
      if (!r.error) song = r.song;
    }
    const got = A.applyPatch(master, plain(A.diff(master, song)));
    assert.equal(got.error, undefined);
    assert.deepEqual(plain({ ...got.doc, review: 0 }), plain({ ...song, review: 0 }));
    assert.equal(
      new Set(song.roadmap.map((s) => s.section_id)).size,
      song.roadmap.length,
      'ids stay unique'
    );
  }
});

// ── Versions ─────────────────────────────────────────────────────────────────

const wedding = ok(
  A.run(master, [
    { op: 'set_bars', section_id: 'V2', bars: 8 },
    { op: 'delete_section', section_id: 'SO' },
  ])
);
const version = A.makeVersion(master, wedding, {
  id: 'v',
  parent_id: 'm',
  label: 'Smith Wedding',
  now: 'now',
});

test('a change to the master reaches the version where the version said nothing', () => {
  const newer = R.read(
    SONG.replace('Tempo: 72', 'Tempo: 76').replace(
      '| C | F | C | G |\n- Verse 1',
      '| C | F | Am | G |\n- Verse 1'
    )
  );
  const r = A.resolveVersion(newer, version);
  assert.equal(r.conflict, null);
  assert.equal(r.song.metadata.tempo_bpm, 76);
  assert.equal(by(r.song, 'IN').bars[2].chords, 'Am');
  assert.equal(by(r.song, 'V2').bar_count, 8);
});

test('a master whose sections moved: the change is refused, and the saved version is shown whole', () => {
  const other = R.read(SONG.replace('- Intro\n| C | F | C | G |\n', ''));
  const r = A.resolveVersion(other, version);
  assert.match(r.conflict, /master chart has changed/);
  assert.equal(
    r.song.roadmap.map((s) => s.bar_count).join(),
    wedding.roadmap.map((s) => s.bar_count).join()
  );
});

test('badges say what changed, and only a different form warns about the recording', () => {
  const d = A.compare(master, wedding);
  assert.deepEqual(plain(d.badges), { V2: 'CUT FROM 16 TO 8 BARS' });
  assert.deepEqual(plain(d.removed), ['Guitar Solo']);
  assert.equal(d.form_modified, true);
  const same = A.compare(master, master);
  assert.deepEqual(plain([same.badges, same.form_modified]), [{}, false]);
  const key = A.compare(master, ok(A.ops.transpose(master, { semitones: 2 })));
  assert.deepEqual(plain([key.badges, key.form_modified, key.key_moved]), [{}, false, 2]);
  const moved = A.compare(
    master,
    ok(A.ops.move_section(master, { section_id: 'SO', after: 'BR' }))
  );
  assert.deepEqual(plain(moved.badges), { SO: 'MOVED' }, 'one section moved, not all that slid');
});

test('splitting or joining sections is not another form: the recording still fits', () => {
  for (const r of [
    A.ops.split_section(master, { section_id: 'V1', at_bar: 9 }),
    A.ops.merge_sections(master, { first: 'CH1', second: 'V2' }),
  ]) {
    const d = A.compare(master, ok(r));
    assert.deepEqual(plain([d.badges, d.removed, d.form_modified]), [{}, [], false]);
  }
});

test('undo and redo; a new change ends what could be redone', () => {
  const h = A.history(1);
  h.push(2);
  h.push(3);
  assert.equal(h.undo(), 2);
  assert.equal(h.redo(), 3);
  h.undo();
  h.push(9);
  assert.equal(h.canRedo, false);
  assert.equal(h.undo(), 2);
  assert.equal(h.undo(), 1);
  assert.equal(h.undo(), 1);
});

test('ids that now mean other music are a conflict, not a cue on the wrong verse', () => {
  const two = '- Verse\n| C | F |\n- Verse\n| Am | G |\n- Chorus\n| F | G |';
  const m = R.read(two);
  const v = A.makeVersion(
    m,
    A.ops.insert_cue(m, { section_id: 'V1', bar_offset: 1, text: 'stop' }).song,
    { id: 'v' }
  );
  assert.equal(A.resolveVersion(m, v).conflict, null);
  const gone = two.replace('- Verse\n| C | F |\n', '');
  const slid = gone.replace('- Chorus', '- Verse\n| Dm | G |\n- Chorus');
  for (const t of [gone, slid]) {
    const r = A.resolveVersion(R.read(t), v);
    assert.match(r.conflict, /master chart has changed/);
    assert.equal(r.song.roadmap[0].bars[0].chords, 'C', 'the saved version, whole');
  }
  const edited = A.resolveVersion(R.read(two.replace('| C | F |', '| C | Dm |')), v);
  assert.equal(edited.conflict, null, 'an edited chord still reaches the version');
});

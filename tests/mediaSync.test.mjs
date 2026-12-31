import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRoadMap, plain, SONG } from './roadMapStack.mjs';

const ctx = loadRoadMap();
const { RoadMap: R, Arrangement: A, MediaSync: M, RoadMapPlayers: P, MidiImport } = ctx;
const master = R.read(SONG.replace('Tempo: 72', 'Tempo: 120')); // a bar = 2 s
const starts = (times) =>
  plain(Object.fromEntries(Object.entries(times).map(([k, v]) => [k, v.start_sec])));
const TRUE = { IN: 3, V1: 11, CH1: 43, V2: 59, CH2: 91, SO: 107, BR: 123, CH3: 131, OUT: 147 };

test('from the tempo, from bar lines, and stretched over a recording', () => {
  const times = M.fromTempo(master, 3);
  assert.deepEqual(starts(times), TRUE);
  assert.equal(times.OUT.end_sec, 151);
  const downbeats = Array.from({ length: 76 }, (_, i) => i * 2 + 1);
  assert.deepEqual(starts(M.fromDownbeats(master, downbeats, 153, 1)), TRUE);
  assert.equal(M.fromTempo(R.read('- A\n| C |'), 0), null, 'no tempo, no times');
  assert.equal(M.fromLength(R.read('- A\n| C |\n- B\n| D | E | F |'), 40).B.start_sec, 10);
});

const chords = [
  [
    { name: 'C', len: 4 },
    { name: 'F', len: 4 },
  ],
  [
    { name: 'F', len: 4 },
    { name: 'F', len: 4 },
    { name: 'G', len: 4 },
  ],
  [{ name: 'Am', len: 4 }],
];
const small = R.read('- A\n| C | F |\n- B\n| F | F | G |\n- C\n| Am |');

test('from heard chords: a section that starts on the chord held before it is placed by length', () => {
  const heard = [
    { sec: 0, ci: -1 },
    { sec: 1, ci: 0 },
    { sec: 3, ci: 1 },
    { sec: 8.6, ci: 3 }, // where the aligner happened to step: not a boundary anyone can hear
    { sec: 9, ci: 4 },
    { sec: 11, ci: 5 },
    { sec: 13, ci: -1 },
  ];
  const t = M.fromSegments(small, heard, chords, 20);
  assert.deepEqual(starts(t), { A: 1, B: 5, C: 11 });
  assert.equal(t.C.end_sec, 13, 'the silence at the end is not music');
});

test('from heard chords: a missed section goes between its neighbours; nothing heard is null', () => {
  const t = M.fromSegments(
    R.read('- A\n| C | D |\n- B\n| E | F |\n- C\n| G |'),
    [
      { sec: 0, ci: 0 },
      { sec: 8, ci: 4 },
    ],
    [
      [
        { name: 'C', len: 4 },
        { name: 'D', len: 4 },
      ],
      [
        { name: 'E', len: 4 },
        { name: 'F', len: 4 },
      ],
      [{ name: 'G', len: 4 }],
    ],
    10
  );
  assert.deepEqual(starts(t), { A: 0, B: 4, C: 8 });
  assert.equal(M.fromSegments(small, [{ sec: 0, ci: -1 }], chords, 10), null);
});

test('a version plays the master’s recording by what its sections came from', () => {
  const times = M.fromTempo(master, 3);
  const song = A.run(master, [
    { op: 'set_bars', section_id: 'V2', bars: 8 },
    { op: 'split_section', section_id: 'V1', at_bar: 9 },
    { op: 'duplicate_section', section_id: 'CH1' },
    { op: 'merge_sections', first: 'BR', second: 'CH3' },
    { op: 'add_section', name: 'Drum Break', bars: 4, after: 'IN' },
  ]).song;
  const t = plain(M.forVersion(times, master, song));
  assert.deepEqual(t.V2, { start_sec: 59, end_sec: 75 }, 'loops the 8 bars that are left');
  assert.deepEqual(t.V3, { start_sec: 27, end_sec: 43 }, 'the second half of Verse 1');
  assert.deepEqual(t.CH4, t.CH1, 'an extra chorus is the same chorus');
  assert.deepEqual(t.BR, { start_sec: 123, end_sec: 147 }, 'joined: one loop');
  assert.deepEqual(t.BD2, { start_sec: null, end_sec: null }, 'not on the recording');
});

test('setting a start by hand moves the end of the one before it', () => {
  const t = M.setStart(M.fromTempo(master, 3), master, 'CH1', 45);
  assert.equal(t.CH1.start_sec, 45);
  assert.equal(t.V1.end_sec, 45);
  const first = M.setStart({}, master, 'BR', 10);
  assert.deepEqual(plain(first.BR), { start_sec: 10, end_sec: null });
});

test('which section sounds: the one playing wins when two share a time', () => {
  const song = A.ops.duplicate_section(master, { section_id: 'CH1' }).song;
  const t = M.forVersion(M.fromTempo(master, 3), master, song);
  assert.equal(M.sectionAt(t, song, 45, ''), 'CH1');
  assert.equal(M.sectionAt(t, song, 45, 'CH4'), 'CH4');
  assert.equal(M.sectionAt(t, song, 1, ''), '');
});

test('videos: YouTube and Vimeo links in the forms people paste, and nothing else', () => {
  const id = 'dQw4w9WgXcQ';
  for (const u of [
    `https://www.youtube.com/watch?v=${id}&t=3`,
    `https://youtu.be/${id}?si=x`,
    `https://m.youtube.com/shorts/${id}`,
    `https://www.youtube.com/live/${id}`,
  ])
    assert.deepEqual(plain(M.videoFrom(u)), { provider: 'youtube', id }, u);
  assert.deepEqual(plain(M.videoFrom('https://vimeo.com/76979871/abcdef1234')), {
    provider: 'vimeo',
    id: '76979871',
    hash: 'abcdef1234',
  });
  for (const u of [
    'javascript:alert(1)',
    'https://evil.com/watch?v=' + id,
    'https://youtube.com.evil.com/watch?v=' + id,
    'https://youtu.be/short',
    '',
    'https://vimeo.com/about',
  ])
    assert.equal(M.videoFrom(u), null, u);
  assert.match(
    M.videoSrc({ provider: 'youtube', id }, 'https://x.y'),
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?enablejsapi=1/
  );
});

// ── MIDI ─────────────────────────────────────────────────────────────────────

const vlq = (n) => (n < 128 ? [n] : [...vlq(n >> 7).map((b) => b | 128), n & 127]);
const chunk = (id, b) =>
  [...id]
    .map((c) => c.charCodeAt(0))
    .concat([b.length >>> 24, (b.length >> 16) & 255, (b.length >> 8) & 255, b.length & 255], b);
const ev = (t, ...b) => [...vlq(t), ...b];
const name = (s) => ev(0, 0xff, 3, s.length, ...[...s].map((c) => c.charCodeAt(0)));
const end = ev(0, 0xff, 0x2f, 0);

test('a MIDI file in seconds: tempo and meter changes, parts by name, drums left out', () => {
  const tempo = (t, bpm) => {
    const u = Math.round(6e7 / bpm);
    return ev(t, 0xff, 0x51, 3, u >> 16, (u >> 8) & 255, u & 255);
  };
  const meter = (t, n, d) => ev(t, 0xff, 0x58, 4, n, d, 24, 8);
  // 480 ticks: two bars of 4/4 at 120, then 3/4 at 60
  const song = new Uint8Array([
    ...chunk('MThd', [0, 1, 0, 3, 1, 224]),
    ...chunk('MTrk', [
      ...tempo(0, 120),
      ...meter(0, 4, 2),
      ...tempo(3840, 60),
      ...meter(0, 3, 2),
      ...end,
    ]),
    ...chunk('MTrk', [
      ...name('Bass'),
      ...ev(0, 0xc0, 33),
      ...ev(0, 0x90, 36, 90),
      ...ev(3840, 0x80, 36, 0),
      ...ev(0, 0x90, 38, 90),
      ...ev(2880, 0x80, 38, 0),
      ...end,
    ]),
    ...chunk('MTrk', [...name('Kit'), ...ev(0, 0x99, 36, 90), ...ev(480, 0x89, 36, 0), ...end]),
  ]);
  const c = P.midiClock(MidiImport.parseMidi(song));
  assert.deepEqual(plain(c.downbeats), [0, 2, 4, 7]);
  assert.equal(c.duration, 10);
  assert.deepEqual(
    plain(c.tracks.map((t) => [t.name, t.bass, t.notes.map((n) => [n.midi, n.at, n.dur])])),
    [
      [
        'Bass',
        true,
        [
          [36, 0, 4],
          [38, 4, 6],
        ],
      ],
    ]
  );
});

test('the master is edited: starts go with the music, not with the id', () => {
  const two = '- Verse\n| C | F |\n- Verse\n| Am | G |\n- Chorus\n| F | G |';
  const at = (n) => ({ start_sec: n, end_sec: n + 4 });
  const times = { V1: at(0), V2: at(4), CH1: at(8) };
  const go = (t) => plain(M.carry(times, R.read(two), R.read(t)));
  assert.deepEqual(go(two.replace('- Verse\n| C | F |\n', '')), { V1: at(4), CH1: at(8) });
  assert.deepEqual(
    go(two.replace('| C | F |', '| C | Dm |')),
    times,
    'an edited chord moves nothing'
  );
  assert.deepEqual(go('- Intro\n| C |\n' + two), times, 'a new section has no time yet');
});

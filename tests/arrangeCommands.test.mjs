import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRoadMap, plain, SONG } from './roadMapStack.mjs';

const ctx = loadRoadMap();
const { RoadMap: R, Arrangement: A, ArrangeCommands: C } = ctx;
const song = R.read(SONG);
const read = (t) => plain(C.parse(t, song).commands ?? null);

test('the two requests of the brief', () => {
  assert.deepEqual(
    read(
      'Make Verse 2 8 bars instead of 16, add a 4-bar drum breakdown before Chorus 3, and change ending to a cold stop'
    ),
    [
      { op: 'set_bars', section_id: 'V2', bars: 8 },
      { op: 'add_section', name: 'Drum Breakdown', bars: 4, before: 'CH3', cue: 'drums only' },
      { op: 'set_ending', text: 'cold stop' },
    ]
  );
  const cut = read('Delete Verse 2 and Guitar Solo, jump straight from Chorus 1 to Bridge');
  assert.deepEqual(cut.map((c) => c.section_id).sort(), ['CH2', 'SO', 'V2'], 'each once');
  assert.equal(R.clock(A.run(song, cut).song.metadata.estimated_duration_sec), '2:20');
});

test('what bandleaders type', () => {
  const cases = {
    'cut the first verse in half': [{ op: 'set_bars', section_id: 'V1', bars: 8 }],
    'extend chorus 3 to 16 bars': [{ op: 'set_bars', section_id: 'CH3', bars: 16 }],
    'Shorten V1 to eight bars.': [{ op: 'set_bars', section_id: 'V1', bars: 8 }],
    'repeat the last chorus twice': [{ op: 'duplicate_section', section_id: 'CH3', times: 1 }],
    'repeat chorus 3': [{ op: 'duplicate_section', section_id: 'CH3' }],
    'play the bridge again': [{ op: 'duplicate_section', section_id: 'BR', times: 1 }],
    'double the bridge': [{ op: 'duplicate_section', section_id: 'BR' }],
    'lose both verses': [
      { op: 'delete_section', section_id: 'V1' },
      { op: 'delete_section', section_id: 'V2' },
    ],
    'no solo': [{ op: 'delete_section', section_id: 'SO' }],
    'transpose down a whole step': [{ op: 'transpose', semitones: -2 }],
    'take it up a half step': [{ op: 'transpose', semitones: 1 }],
    'put it in B flat': [{ op: 'set_key', key: 'Bb' }],
    'change the key to F#m': [{ op: 'set_key', key: 'F#m' }],
    'set tempo to 92.5': [{ op: 'set_tempo', bpm: 92.5 }],
    'move the solo after the bridge': [{ op: 'move_section', section_id: 'SO', after: 'BR' }],
    'add a hard stop on 4 in Chorus 2 bar 8': [
      { op: 'insert_cue', section_id: 'CH2', bar_offset: 8, text: 'hard stop on 4' },
    ],
    'split verse 1 at bar 9': [{ op: 'split_section', section_id: 'V1', at_bar: 9 }],
    'split verse 1 after bar 8': [{ op: 'split_section', section_id: 'V1', at_bar: 9 }],
    'join chorus 1 and verse 2': [{ op: 'merge_sections', first: 'CH1', second: 'V2' }],
    'end cold': [{ op: 'set_ending', text: 'cold stop' }],
    'add a sax solo of 16 bars after chorus 2': [
      { op: 'add_section', name: 'Sax Solo', bars: 16, after: 'CH2', cue: 'Sax Solo' },
    ],
  };
  for (const [t, want] of Object.entries(cases)) assert.deepEqual(read(t), want, t);
});

test('it reads all of a request or changes nothing, and says why', () => {
  const cases = {
    'delete chorus': /Chorus 1 or Chorus 2 or Chorus 3/,
    'delete verse 7': /this song has Verse 1, Verse 2/,
    'delete verse 2 and make it groovier': /can’t read “make it groovier”/,
    'delete everything but the chorus 2': /can’t find/,
    'delete verse 2 but keep the solo': /can’t find/,
    "don't delete verse 2": /can’t read/,
    'lose the sax solo': /can’t find/,
    'jump from bridge to chorus 1': /comes before/,
    '': /Type what/,
  };
  for (const [t, why] of Object.entries(cases)) {
    const r = C.parse(t, song);
    assert.equal(r.commands, undefined, t);
    assert.match(r.error, why, t);
  }
});

test('every command it can produce is one the arrangement has', () => {
  const have = Object.keys(A.ops);
  const asked = plain(C.schema()).properties.commands.items.anyOf.map(
    (x) => x.properties.op.enum[0]
  );
  for (const op of asked) assert.ok(have.includes(op), op);
});

// ── Claude ───────────────────────────────────────────────────────────────────

const reply =
  (body, status = 200) =>
  async () => ({ ok: status < 400, status, json: async () => body });
const says = (o, stop = 'end_turn') =>
  reply({
    stop_reason: stop,
    content: [
      { type: 'thinking', thinking: '' },
      { type: 'text', text: JSON.stringify(o) },
    ],
  });
const ask = (fetch) =>
  C.askClaude({ text: 'tighten it up', song, apiKey: 'sk-ant-test-0000000000000000', fetch });

test('Claude’s commands are checked like a stranger’s and run through the same rules', async () => {
  const good = await ask(
    says({ commands: [{ op: 'set_bars', section_id: 'V1', bars: 8 }], problem: null })
  );
  assert.deepEqual(plain(good.commands), [{ op: 'set_bars', section_id: 'V1', bars: 8 }]);
  for (const bad of [
    { commands: [{ op: 'set_bars', section_id: 'V9', bars: 8 }], problem: null },
    { commands: [{ op: 'eval', text: 'x' }], problem: null },
    { commands: [{ op: 'set_bars', section_id: 'V1', bars: '8' }], problem: null },
    { nothing: true },
  ])
    assert.ok((await ask(says(bad))).error, JSON.stringify(bad));
  assert.equal(
    (await ask(says({ commands: [], problem: 'Which chorus?' }))).error,
    'Which chorus?'
  );
  assert.ok((await ask(says({ commands: [{ op: 'transpose', semitones: 1 }] }, 'refusal'))).error);
  assert.match((await ask(reply({}, 401))).error, /key wasn’t accepted/);
  assert.match(
    (
      await ask(async () => {
        throw new TypeError('x');
      })
    ).error,
    /Couldn’t reach/
  );
});

test('the request carries the form and nothing private', async () => {
  let sent;
  await ask(async (url, init) => {
    sent = { url, init };
    return { ok: false, status: 500 };
  });
  assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent.init.headers['x-api-key'], 'sk-ant-test-0000000000000000');
  assert.ok(!sent.init.body.includes('old friend'), 'no lyrics');
  assert.ok(!sent.init.body.includes('sk-ant'), 'no key in the body');
  assert.equal(JSON.parse(sent.init.body).output_config.format.type, 'json_schema');
});

test('settings: the ones Chord Sheet Maker’s Ask saves', () => {
  const s = { v: 1, apiKey: ' sk-ant-abcdefghijklmnopqrst ', model: 'claude-haiku-5-5' };
  assert.deepEqual(plain(C.readSettings(JSON.stringify(s))), { ...s, apiKey: s.apiKey.trim() });
  assert.equal(C.readSettings('{"v":1,"apiKey":"hello"}'), null);
  assert.equal(C.readSettings('x'), null);
});

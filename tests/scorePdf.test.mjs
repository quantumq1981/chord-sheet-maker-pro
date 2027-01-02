/*
 * scorePdf.test.mjs — Ultimate Guitar "Pro" PDFs through importUGProPDF, end to end: the real
 * files in tests/fixtures/ug-pdfs/, the pdf.js version the app loads, the real engine. Before this reader was wired
 * in, "Haitian Divorce" came in titled "X X 7 7 X X 7 7 …" with its tuning letters as chords.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import * as engine from '../recognitionEngine.mjs';

const pdfjs = createRequire(import.meta.url)('pdfjs-dist/legacy/build/pdf.js');
const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');

function app() {
  const ctx = {
    fbSettings: { barsPerRow: 4, includeLyrics: true },
    importDiagnostics: { warnings: [] },
    validationWarnings: [],
    statusEl: { textContent: '' },
    document: { getElementById: () => null, createElement: () => ({}), body: {} },
    window: {
      CdnLibs: {
        load: async () => ({
          ...pdfjs,
          OPS: pdfjs.OPS,
          getDocument: (o) => pdfjs.getDocument({ ...o, isEvalSupported: false, verbosity: 0 }),
        }),
      },
    },
    navigator: {},
    URL,
    TextEncoder,
    setTimeout,
    clearTimeout,
    console,
    __loadEngineModule: () => Promise.resolve(engine),
  };
  vm.createContext(ctx);
  for (const f of ['chordGrammar.js', 'utils.js', 'chordTheory.js', 'chordProcessing.js'])
    vm.runInContext(read(f), ctx);
  for (const f of ['csmpnParser.js', 'importPipeline.js']) vm.runInContext(read(f), ctx);
  vm.runInContext(
    read('recognitionBridge.js').replace(
      "import('./recognitionEngine.mjs')",
      '__loadEngineModule()'
    ),
    ctx
  );
  return ctx;
}

const cache = new Map();
function importPdf(name) {
  if (!cache.has(name))
    cache.set(
      name,
      (async () => {
        const ctx = app();
        const buf = readFileSync(new URL(`tests/fixtures/ug-pdfs/${name}`, root));
        const file = { name, arrayBuffer: async () => new Uint8Array(buf).buffer };
        const text = await ctx.importUGProPDF(file);
        return { text, ctx, body: text.slice(text.indexOf('\n\n') + 2) };
      })()
    );
  return cache.get(name);
}
const head = (t, k) => (t.match(new RegExp(`^${k}: (.*)$`, 'm')) || [])[1];
const sections = (t) => [...t.matchAll(/^- (.*)$/gm)].map((m) => m[1]);

// title, artist, chords printed on its pages
const SONGS = {
  'Al Green - Love And Happiness - Pro.pdf': ['Love And Happiness', 'Al Green', 11],
  'Alannah Myles - Black Velvet - Pro.pdf': ['Black Velvet', 'Alannah Myles', 69],
  'Charlie Parker - Nows The Time - Pro.pdf': ['Nows The Time', 'Charlie Parker', 80],
  'Charlie Parker - Parkers Mood - Pro.pdf': ['Parkers Mood', 'Charlie Parker', 53],
  'Confirmation-UG pro- Parker.pdf': ['Confirmation', 'Charlie Parker', 142],
  'I Aint Got Nothin But The Blues - UGPro.pdf': [
    'Aint Got Nothin But The Blues',
    'Robben Ford',
    165,
  ],
  'Larry Carlton - Room 335 - Pro.pdf': ['Room 335', 'Larry Carlton', 372],
  'Robben Ford - Revelation - Pro.pdf': ['Revelation', 'Robben Ford', 56],
  'Steely Dan - Bodhisattva - Pro.pdf': ['Bodhisattva', 'Steely Dan', 189],
  'Steely Dan - Haitian Divorce - Pro.pdf': ['Haitian Divorce', 'Steely Dan', 178],
  'Steely Dan - Kid Charlemagne - Pro.pdf': ['Kid Charlemagne', 'Steely Dan', 249],
  'Steely Dan - Peg - Pro.pdf': ['Peg', 'Steely Dan', 116],
  'Steely Dan - Pretzel Logic - Pro.pdf': ['Pretzel Logic', 'Steely Dan', 79],
  'The Doobie Brothers - Listen To The Music - Pro.pdf': [
    'Listen To The Music',
    'The Doobie Brothers',
    60,
  ],
  'Van Morrison - Wild Night - Pro.pdf': ['Wild Night', 'Van Morrison', 146],
};

test('every score PDF in tests/fixtures/ug-pdfs/ is listed here, but for the scanned one', () => {
  const files = readdirSync(new URL('tests/fixtures/ug-pdfs/', root)).filter((f) =>
    f.endsWith('.pdf')
  );
  const scan = 'Robben Ford - Aint Got Nothin But The Blues.pdf';
  assert.deepEqual(files.filter((f) => f !== scan).sort(), Object.keys(SONGS).sort());
});

for (const [name, [title, artist, chords]] of Object.entries(SONGS)) {
  test(`${title}: its title, its artist, every printed chord and nothing else`, async () => {
    const { text, ctx, body } = await importPdf(name);
    assert.equal(ctx.importDiagnostics.sourceFlavor, 'pdf-score');
    assert.equal(head(text, 'Title'), title);
    assert.equal(head(text, 'Composer'), artist);
    assert.match(ctx.statusEl.textContent, new RegExp(` ${chords} chords `));
    assert.ok(!sections(text).some((s) => /^[X\d ]+$/.test(s)), `no dead notes as sections`);
    const doc = ctx.parseCSMPN(text);
    const tokens = doc.blocks.filter((b) => b.type === 'bars').flatMap((b) => [...b.tokens]);
    const names = tokens.filter((t) => !ctx.isBarlineToken(t)).flatMap((t) => t.split('_'));
    assert.ok(names.length > 20);
    for (const n of names)
      if (n !== '%' && n !== 'N.C.' && !/^\d+:\d+$/.test(n))
        assert.ok(ctx.window.ChordGrammar.isChord(n), `"${n}" is a chord`);
    assert.doesNotMatch(body, /[^\x20-\x7e\n]/);
  });
}

test('Haitian Divorce, checked against the page: the sharps stay, the form is right', async () => {
  const { text } = await importPdf('Steely Dan - Haitian Divorce - Pro.pdf');
  assert.equal(head(text, 'Tempo'), '73');
  assert.deepEqual(sections(text).slice(0, 5), ['Intro', 'Verse', 'Chorus', 'Verse', 'Chorus']);
  assert.match(text, /- Intro\nEm7_Em6 \| % \| E_G#m7_Amaj7 \|\|/);
  assert.match(text, /- Verse\nB_F#m7 \| E_C#m7 \| Amaj7_G#7sus4 \| G#m\/C#_C#m \|/);
});

test('Peg, checked against the page: seven bars, one of them split', async () => {
  const { text } = await importPdf('Steely Dan - Peg - Pro.pdf');
  assert.equal(head(text, 'Tempo'), '117');
  assert.match(
    text.replace(/\s*\n/g, ' '),
    /Gmaj7 \| F#7 \| Fmaj7 \| E7 \| Ebmaj7 \| D \| Cmaj7_Bm7#5/
  );
});

test("spellings only Ultimate Guitar prints are read, not dropped (Now's the Time, Room 335)", async () => {
  const now = await importPdf('Charlie Parker - Nows The Time - Pro.pdf');
  for (const c of ['Bb7add13', 'D7b9', 'Ab13', 'C9']) assert.ok(now.text.includes(c), c);
  const room = await importPdf('Larry Carlton - Room 335 - Pro.pdf');
  for (const c of ['C#m7#5', 'Eb9#11', 'Fmaj7']) assert.ok(room.text.includes(c), c);
  assert.ok(!room.ctx.importDiagnostics.warnings.some((w) => /not read as a chord/.test(w)));
});

test('the tempo is the one the song starts at, and the tuning is the one printed', async () => {
  const { text } = await importPdf('Steely Dan - Bodhisattva - Pro.pdf');
  assert.equal(head(text, 'Tempo'), '300');
  assert.equal(head(text, 'Tuning'), 'Standard');
});

test('a word that looks like a chord but is not one is named in Import Details', async () => {
  const { ctx } = await importPdf('Al Green - Love And Happiness - Pro.pdf');
  assert.ok(ctx.importDiagnostics.warnings.some((w) => /Freely/.test(w)));
  assert.ok(ctx.importDiagnostics.warnings.some((w) => /\d+ of \d+ bars have no chord/.test(w)));
});

test('a picture-only PDF is still refused with a reason', async () => {
  await assert.rejects(importPdf('Robben Ford - Aint Got Nothin But The Blues.pdf'), /Image-only/);
});

test('a PDF with no staves is left to the other readers', async () => {
  const ctx = app();
  const page = {
    textContent: { items: [{ str: 'Am  F  C  G', transform: [12, 0, 0, 12, 50, 700], width: 60 }] },
    viewport: { width: 600, height: 800, transform: [1, 0, 0, -1, 0, 800] },
    operatorList: { fnArray: [], argsArray: [] },
  };
  assert.equal(await ctx.window.RecognitionBridge.importScorePdf([page], pdfjs.OPS, {}), null);
});

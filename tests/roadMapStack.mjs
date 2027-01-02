// The page's scripts the Road Map runs on, in page order, in one sandbox (window is the global, as in a browser).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

export function loadRoadMap(extra = {}) {
  const ctx = {
    console,
    URL,
    TextEncoder,
    TextDecoder,
    Blob,
    Response,
    CompressionStream,
    DecompressionStream,
    crypto: globalThis.crypto,
    btoa,
    atob,
    fbSettings: { barsPerRow: 4 },
    validationWarnings: [],
    notationPreference: 'sharp',
    setStatus() {},
    document: { getElementById: () => null },
    ...extra,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of [
    'vendor/family-contract.js',
    'vendor/band-notes.js',
    'utils.js',
    'chordGrammar.js',
    'chordTheory.js',
    'chordProcessing.js',
    'csmpnParser.js',
    'musicXmlCore.js',
    'renderer.js',
    'importPipeline.js',
    'musicXmlForm.js',
    'audioPlayback.js',
    'midiImport.js',
    'roadMap.js',
    'arrangement.js',
    'arrangeCommands.js',
    'mediaSync.js',
    'roadMapStore.js',
    'roadMapSheet.js',
    'roadMapPlayers.js',
  ])
    vm.runInContext(read(f), ctx, { filename: f });
  return ctx;
}

/** Values made inside the sandbox have its own Array and Object: compare their contents. */
export const plain = (v) => JSON.parse(JSON.stringify(v));

const eight = '| Am | F | C | G |\n| F | G | C | C |\n';
/** Intro 4 · Verse 16 · Chorus 8 · Verse 16 · Chorus 8 · Guitar Solo 8 · Bridge 4 · Chorus 4×2 · Outro 2 = 74 bars. */
export const SONG = `Title: First Dance
Composer: The Testers
Key: C
Tempo: 72
Time: 4/4

- Intro
| C | F | C | G |
- Verse 1
${eight}${eight}; hello there my old friend of mine
- Chorus
${eight}- Verse 2
${eight}${eight}- Chorus
${eight}- Guitar Solo
${eight}- Bridge
| Am | F | C | G "BIG BUILD" |
- Chorus
|: F | G | C | C :|
- Outro
| C | C "FADE OUT" |
`;

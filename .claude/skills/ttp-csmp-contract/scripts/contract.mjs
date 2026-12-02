// TTP → CSMP contract test: real producer code into real consumer code, no fixtures in between.
//
//   node contract.mjs --ttp <Tab-Translator-Pro root> [--csmp <CSMP root>] [--csm <chord-sheet-maker root>] [--corpus] [--json <file>]
//
// Producer: TTP's own parseMusicXML (canonical charts generated as MusicXML here) or
// parseGuitarProOrXML (--corpus: every score file in the TTP root), then TTP's scoreToCSMPN.
// Consumer: CSMP's parseCSMPN, parseHybridChartFromCSMPN and AudioPlayback.buildSchedule /
// voiceChord, loaded from the CSMP checkout in a Node vm.
// Exit code 1 if any check fails.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CSMP_DEFAULT = path.resolve(HERE, '../../../..');
const MS = 0.001; // timing tolerance: 1 ms

function parseArgs(argv) {
  const out = { csmp: CSMP_DEFAULT };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    const v = argv[i + 1];
    if (v == null || v.startsWith('--')) out[k] = true;
    else {
      out[k] = v;
      i++;
    }
  }
  if (!out.ttp) throw new Error('usage: node contract.mjs --ttp <TTP root> [--csmp <root>] [--csm <chord-sheet-maker root>] [--corpus] [--json <file>]');
  if (out.csm && !fs.existsSync(path.join(out.csm, 'src/chordGrammar/chordGrammar.js')))
    throw new Error(`chord-sheet-maker checkout not found at ${out.csm} (no src/chordGrammar/chordGrammar.js)`);
  for (const [name, root, probe] of [
    ['TTP', out.ttp, 'engine.tsx'],
    ['CSMP', out.csmp, 'audioPlayback.js'],
  ]) {
    if (!fs.existsSync(path.join(root, probe))) throw new Error(`${name} checkout not found at ${root} (no ${probe})`);
  }
  return out;
}
const args = parseArgs(process.argv.slice(2));

// ---------- producer: TTP engine (plain ES; Node needs a .mjs name) ----------
async function loadTtp(root, csmpRoot) {
  // parseMusicXML needs a DOMParser: the test-only @xmldom/xmldom from either checkout.
  let xmldom = null;
  for (const base of [path.join(root, 'tests'), csmpRoot]) {
    try {
      xmldom = createRequire(path.join(base, 'package.json'))('@xmldom/xmldom');
      break;
    } catch {
      /* try the next checkout */
    }
  }
  if (!xmldom) throw new Error('@xmldom/xmldom not found: run npm ci in Tab-Translator-Pro/tests or the CSMP root');
  globalThis.DOMParser = xmldom.DOMParser;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ttp-contract-'));
  const file = path.join(tmp, 'engine.mjs');
  fs.writeFileSync(file, fs.readFileSync(path.join(root, 'engine.tsx'), 'utf8'));
  const E = await import(pathToFileURL(file).href);
  fs.rmSync(tmp, { recursive: true, force: true });
  return E;
}

// ---------- consumer: CSMP classic scripts in a vm ----------
function loadCsmp(root) {
  const ctx = {
    window: {},
    console,
    Math,
    JSON,
    Float32Array,
    document: {
      head: { appendChild() {} },
      getElementById: () => null,
      createElement: () => ({ style: {}, setAttribute() {} }),
      querySelector: () => null,
    },
    fbSettings: { barsPerRow: 4 },
    validationWarnings: [],
    notationPreference: 'flat',
    CustomEvent: class {},
  };
  ctx.window.document = ctx.document;
  vm.createContext(ctx);
  for (const f of ['utils.js', 'chordGrammar.js', 'chordTheory.js', 'chordProcessing.js', 'csmpnParser.js', 'musicXmlCore.js', 'renderer.js', 'importPipeline.js', 'audioPlayback.js'])
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  const pick = (name) => ctx[name] || ctx.window[name];
  const api = {
    parseCSMPN: pick('parseCSMPN'),
    parseHybrid: pick('parseHybridChartFromCSMPN'),
    AP: ctx.window.AudioPlayback,
    G: ctx.ChordGrammar,
    mxHarmony: pick('mxHarmony'),
    isChordLikeToken: pick('isChordLikeToken'),
  };
  for (const [k, v] of Object.entries(api)) if (!v) throw new Error(`CSMP: ${k} not found after loading the scripts`);
  return api;
}

// ---------- canonical charts, written as MusicXML so TTP's real parser makes the score ----------
const VOICE = {
  C: [48, 52, 55, 60],
  G: [43, 47, 50, 55],
  G7: [43, 47, 50, 53],
  Am: [45, 52, 57, 60],
  F: [41, 48, 53, 57],
  Dm7: [50, 57, 60, 65],
  D7: [50, 54, 57, 60],
  Em: [40, 47, 52, 55],
  D: [50, 54, 57, 62],
  Bb7: [46, 50, 53, 56],
  Eb7: [51, 55, 58, 61],
  F7: [41, 45, 48, 51],
  C7: [48, 52, 55, 58],
};
// Each event: [chord, onset in quarters, duration in quarters, tuplet?]; null chord = rest.
const CHARTS = [
  { id: 'meter-4-4', time: [4, 4], tempo: 96, bars: [
      [['C', 0, 1], ['G', 1, 0.5], ['Am', 1.5, 1.5], ['F', 3, 1]],
      [['C', 0, 2], ['G7', 2, 2]],
      [['Dm7', 0, 2 / 3, 3], ['G7', 2 / 3, 2 / 3, 3], ['C', 4 / 3, 2 / 3, 3], ['F', 2, 2]],
      [[null, 0, 4]],
      [['C', 0, 4]],
    ] },
  { id: 'meter-3-4', time: [3, 4], tempo: 120, bars: [
      [['C', 0, 3]],
      [['G', 0, 1], ['D7', 1, 2]],
      [['Em', 0, 1], ['C', 1, 1], ['D', 2, 1]],
      [['G', 0, 3]],
    ] },
  { id: 'meter-6-8', time: [6, 8], tempo: 90, bars: [
      [['C', 0, 1.5], ['G', 1.5, 1.5]],
      [['Am', 0, 1], ['F', 1, 0.5], ['G', 1.5, 1.5]],
      [['C', 0, 3]],
    ] },
  { id: 'meter-12-8', time: [12, 8], tempo: 72, bars: [
      [['Bb7', 0, 1.5], ['Eb7', 1.5, 1.5], ['Bb7', 3, 1.5], ['F7', 4.5, 1.5]],
      [['C7', 0, 1], ['F7', 1, 0.5], ['C7', 1.5, 1], ['F7', 2.5, 0.5], ['C7', 3, 3]],
      [['C7', 0, 6]],
    ] },
  { id: 'meter-2-2', time: [2, 2], tempo: 100, bars: [
      [['C', 0, 1], ['G', 1, 1], ['Am', 2, 1], ['F', 3, 1]],
      [['C', 0, 2], ['G', 2, 2]],
    ] },
  { id: 'meter-change', note: 'a 4/4 → 3/4 → 4/4 chart', time: [4, 4], tempo: 100,
    bars: [
      [['C', 0, 4]],
      { time: [3, 4], events: [['G', 0, 3]] },
      { time: [4, 4], events: [['F', 0, 2], ['C', 2, 2]] },
    ] },
  { id: 'sections', note: 'Verse / Chorus with a repeat, rhythm in every bar', time: [4, 4], tempo: 100, bars: [
      { section: 'Verse', repeatStart: true, events: [['C', 0, 2], ['G', 2, 2]] },
      { repeatEnd: true, events: [['Am', 0, 2], ['F', 2, 2]] },
      { section: 'Chorus', events: [['F', 0, 1], ['G', 1, 1], ['C', 2, 2]] },
      { events: [['G7', 0, 2], ['C', 2, 2]] },
    ] },
];

const STEPS = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];
const ALTER = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
const DIV = 12; // divisions per quarter: eighths, sixteenths and triplets are integers
function pitchXml(m) {
  const pc = m % 12;
  return `<pitch><step>${STEPS[pc]}</step>${ALTER[pc] ? '<alter>1</alter>' : ''}<octave>${Math.floor(m / 12) - 1}</octave></pitch>`;
}
function chartToMusicXml(ch) {
  let time = ch.time;
  const measures = ch.bars.map((raw, bi) => {
    const bar = Array.isArray(raw) ? { events: raw } : raw;
    const changed = bar.time && (bar.time[0] !== time[0] || bar.time[1] !== time[1]);
    if (bar.time) time = bar.time;
    const len = (time[0] * 4) / time[1];
    let x = `<measure number="${bi + 1}">`;
    if (bi === 0 || changed)
      x += `<attributes>${bi === 0 ? `<divisions>${DIV}</divisions><key><fifths>0</fifths></key>` : ''}<time><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time>${bi === 0 ? '<clef><sign>G</sign><line>2</line></clef>' : ''}</attributes>`;
    if (bi === 0) x += `<direction placement="above"><sound tempo="${ch.tempo}"/></direction>`;
    if (bar.section) x += `<direction placement="above"><direction-type><rehearsal>${bar.section}</rehearsal></direction-type></direction>`;
    if (bar.repeatStart) x += '<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>';
    let cursor = 0;
    const rest = (q) => `<note><rest/><duration>${Math.round(q * DIV)}</duration></note>`;
    for (const [sym, on, dur, tup] of bar.events) {
      if (on > cursor + 1e-9) x += rest(on - cursor);
      const d = Math.round(dur * DIV);
      const tm = tup ? `<time-modification><actual-notes>${tup}</actual-notes><normal-notes>2</normal-notes></time-modification>` : '';
      if (!sym) x += rest(dur);
      else
        VOICE[sym].forEach((m, k) => {
          x += `<note>${k ? '<chord/>' : ''}${pitchXml(m)}<duration>${d}</duration>${tm}</note>`;
        });
      cursor = on + dur;
    }
    if (cursor < len - 1e-9) x += rest(len - cursor);
    if (bar.repeatEnd) x += '<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>';
    return x + '</measure>';
  });
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1">${measures.join('')}</part></score-partwise>`;
}

// ---------- the contract ----------
function contract(E, C, score, label, { timing = true } = {}) {
  const fails = [];
  const infos = [];
  const fail = (check, bar, producer, consumer, owner) => fails.push({ check, bar, producer, consumer, owner });
  const key = E.analyzeKey(score);
  const tempo = Math.round(score.tempo || 100);
  const text = E.scoreToCSMPN(score, { title: label, tempo, key });
  // Objects from the vm realm: copy arrays into this realm before spreading them.
  const doc = C.parseCSMPN(text);
  const hy0 = C.parseHybrid(text);
  const hy = {
    warnings: Array.from(hy0.warnings || []),
    sections: Array.from(hy0.sections || [], (sec) => ({ bars: Array.from(sec.bars || [], (b) => ({ chordToken: b.chordToken, events: Array.from(b.events || []) })) })),
  };
  const s0 = C.AP.buildSchedule(text);
  const sched = { duration: s0.duration, barStarts: Array.from(s0.barStarts || []), strikes: Array.from(s0.strikes || [], (x) => ({ t: x.t })) };
  const [n0, d0] = score.timeSig;

  // 1. headers
  if (String(doc.time) !== `${n0}/${d0}`) fail('Time header', null, `${n0}/${d0}`, doc.time, 'CSMP parser');
  if (Number(doc.tempo) !== tempo) fail('Tempo header', null, tempo, doc.tempo, 'CSMP parser');
  const kn = E.keyName(key, true);
  if (kn && doc.key !== kn) fail('Key header', null, kn, doc.key, 'CSMP parser');
  if (score.capo && Number(doc.capo) !== Number(score.capo)) fail('Capo header', null, score.capo, doc.capo, 'CSMP parser');
  if (score.tuning && doc.tuning !== score.tuning) fail('Tuning header', null, score.tuning, doc.tuning, 'CSMP parser');

  // 2. no warnings on the consumer side
  for (const w of hy.warnings || []) fail(warningCheck(w), null, '(none)', w, ownerOfWarning(w));

  // 3. bars and chords
  const cBars = hy.sections.flatMap((s) => s.bars);
  if (cBars.length !== score.bars.length) fail('bar count', null, score.bars.length, cBars.length, 'TTP export / CSMP parser');
  let prev = '';
  const nBars = Math.min(cBars.length, score.bars.length);
  for (let i = 0; i < nBars; i++) {
    const want = score.bars[i].events.length ? score.bars[i].events.map((e) => E._csmpnSym(e.symbol)).join('_') : 'N.C.';
    let got = cBars[i].chordToken || '';
    if (got === '%') got = prev;
    prev = got;
    if (got !== want) fail('chords in bar', i + 1, want, got, 'TTP export / CSMP parser');
  }

  // 4. rhythm ({hybrid}) per bar: events, positions in the meter's unit
  for (let i = 0; i < nBars; i++) {
    const b = score.bars[i];
    const den = (b.timeSig || score.timeSig)[1];
    // What TTP sends: each onset on the ½-unit grid, ONE event per slot (onsets that round to the same slot
    // merge; a run of one tuplet keeps its shared slots — TTP gap C fix, 2026-12-01).
    const sent = [];
    b.events.forEach((e, k) => {
      const t = e.tuplet | 0;
      const grouped = t > 1 && ((k > 0 && (b.events[k - 1].tuplet | 0) === t) || (k + 1 < b.events.length && (b.events[k + 1].tuplet | 0) === t));
      const pos = E._csmpnHybridPos(((e.qbeat ?? e.beat) * 4) / den * (den / 4));
      const at = parseInt(pos, 10) + (pos.endsWith('&') ? 0.5 : 0);
      const last = sent[sent.length - 1];
      if (last && at <= last.at && !(grouped && last.tup === t)) return;
      sent.push({ pos, at, tup: grouped ? t : 0 });
    });
    const got = (cBars[i].events || []).map((e) => e.beat);
    if (b.events.length && got.length !== sent.length) {
      fail('rhythm events in bar', i + 1, `${sent.length} (${sent.map((x) => x.pos).join(' ')})`, `${got.length}`, 'TTP export / CSMP parser');
      continue;
    }
    sent.forEach((x, k) => {
      if (Math.abs(x.at - got[k]) > 1e-9) fail('rhythm position', i + 1, x.pos, got[k], 'TTP export / CSMP parser');
      // tuplet flags: TTP writes tN for runs of ≥ 2 same-tuplet events; CSMP must read the same N
      const g = cBars[i].events[k] ? cBars[i].events[k].tuplet | 0 : 0;
      if (x.tup && g !== x.tup) fail('tuplet flag', i + 1, `t${x.tup}`, g ? `t${g}` : 'none', 'TTP export / CSMP parser');
    });
  }

  // 5. timing: bar starts, strike times, total length (both apps' clocks must agree)
  if (timing) {
    const spq = 60 / tempo;
    let t = 0;
    const ttpBarStart = score.bars.map((b) => {
      const s = t;
      const [n, d] = b.timeSig || score.timeSig;
      t += ((n * 4) / d) * spq;
      return s;
    });
    const ttpTotal = t;
    for (let i = 0; i < Math.min(nBars, sched.barStarts.length); i++) {
      if (Math.abs(sched.barStarts[i] - ttpBarStart[i]) > MS) {
        fail('bar start (s)', i + 1, +ttpBarStart[i].toFixed(4), +sched.barStarts[i].toFixed(4), 'both (one Time: per chart)');
        break; // later bars inherit the same offset
      }
    }
    if (Math.abs(sched.duration - ttpTotal) > MS) fail('chart length (s)', null, +ttpTotal.toFixed(4), +sched.duration.toFixed(4), 'both (one Time: per chart)');
    // Every onset must have a strike within 1 ms of WHERE TTP PUT IT: its position on the
    // {hybrid} ½-unit grid. An on-grid onset therefore keeps the strict 1 ms check; only an
    // off-grid onset (a triplet) may differ from its true time, and that is reported as info.
    const ttpEv = E.scoreEventTimes(score, tempo).events.filter((e) => e.midis.length);
    const strikes = sched.strikes.map((s) => s.t);
    const byNumber = new Map(score.bars.map((b, i) => [b.number, i]));
    const lost = [];
    let moved = 0;
    let worst = 0;
    const movedBars = [];
    for (const e of ttpEv) {
      const bi = byNumber.get(e.bar);
      const den = (score.bars[bi].timeSig || score.timeSig)[1];
      const unitSec = (4 / den) * spq;
      const pos = E._csmpnHybridPos((e.start - ttpBarStart[bi]) / unitSec);
      const p = parseInt(pos, 10) + (pos.endsWith('&') ? 0.5 : 0);
      const expected = ttpBarStart[bi] + (p - 1) * unitSec;
      if (!strikes.some((st) => Math.abs(st - expected) <= MS)) lost.push({ ...e, expected });
      else if (Math.abs(expected - e.start) > MS) {
        moved++;
        worst = Math.max(worst, Math.abs(expected - e.start));
        if (!movedBars.includes(e.bar)) movedBars.push(e.bar);
      }
    }
    if (moved) infos.push(`${moved} off-grid onset(s) sent on the {hybrid} ½-unit grid (max ${Math.round(worst * 1000)} ms from the true time): bar(s) ${movedBars.join(', ')}`);
    if (lost.length) fail('strike times', lost[0].bar, `${lost.length} onset(s) with no CSMP strike within 1 ms of the position TTP sent`, `first expected at ${lost[0].expected.toFixed(3)} s`, 'TTP export / CSMP parser');
  }

  // 6. voicing bounds downstream
  const syms = new Set(score.bars.flatMap((b) => b.events.map((e) => E._csmpnSym(e.symbol))).filter((s) => s !== 'N.C.'));
  for (const s of syms) {
    const v = C.AP.voiceChord(s);
    if (!v) {
      fail('voicing', null, s, 'no voicing (silent)', 'CSMP player');
      continue;
    }
    const comp = Array.from(v.comp);
    if (!(Math.min(...comp) >= 53 && Math.max(...comp) <= 80 && comp.length <= 4)) fail('voicing comp range', null, s, comp.join(','), 'CSMP player');
    if (!(v.bass >= 40 && v.bass <= 51)) fail('voicing bass range', null, s, v.bass, 'CSMP player');
  }
  return { label, bars: score.bars.length, sections: hy.sections.length, fails, infos, csmpn: text };
}
function warningCheck(w) {
  if (/does not exist|nonexistent section/.test(w)) return 'CSMP warning: rhythm for a bar outside its section';
  if (/overlaps/.test(w)) return 'CSMP warning: overlapping rhythm events dropped';
  return 'CSMP warning: other';
}
function ownerOfWarning(w) {
  return /does not exist|nonexistent section/.test(w) ? 'TTP export ({hybrid} per section)' : 'TTP export / CSMP parser';
}

// ---------- run ----------
const E = await loadTtp(args.ttp, args.csmp);
const C = loadCsmp(args.csmp);
const results = [];
for (const ch of CHARTS) {
  const score = E.parseMusicXML(chartToMusicXml(ch), true, 0);
  const r = contract(E, C, score, ch.id);
  const gap = ch.knownGap || null;
  const expected = gap ? r.fails.filter((f) => gap.checks.includes(f.check)) : [];
  results.push({ id: ch.id, note: ch.note || null, knownGap: gap, ...r, fails: r.fails.filter((f) => !expected.includes(f)), expected });
}

let corpus = null;
if (args.corpus) {
  const exts = /\.(gp|gp3|gp4|gp5|gpx|ptb|xml|musicxml)$/i;
  const files = fs.readdirSync(args.ttp).filter((f) => exts.test(f)).sort();
  corpus = { files: files.length, parts: 0, failedParts: 0, byCheck: {}, examples: {} };
  for (const f of files) {
    let first;
    try {
      first = await E.parseGuitarProOrXML(new Uint8Array(fs.readFileSync(path.join(args.ttp, f))), f, true, 0);
    } catch {
      continue; // not a score TTP reads: not this contract's concern
    }
    const nParts = Math.max(1, (first.parts || []).length);
    for (let p = 0; p < Math.min(nParts, 4); p++) {
      let score;
      try {
        score = p === 0 ? first : await E.parseGuitarProOrXML(new Uint8Array(fs.readFileSync(path.join(args.ttp, f))), f, true, p);
      } catch {
        continue;
      }
      if (!score.bars || !score.bars.length || (score.tuningMidi && E.isPercussionTuning && E.isPercussionTuning(score.tuningMidi))) continue;
      // As the app sends it: a melodic part is auto-simplified to one chord per bar (ChartPanel).
      const melodic = E.isMelodicScore(score);
      if (melodic) score = E.simplifyScore(score, true);
      corpus.parts++;
      if (melodic) corpus.simplified = (corpus.simplified || 0) + 1;
      const r = contract(E, C, score, `${f} #${p}`);
      const checks = [...new Set(r.fails.map((x) => x.check))];
      if (checks.length) corpus.failedParts++;
      // Gap B (meter changes) explains a failing part only if the part changes meter: count the others.
      const ts = (b) => String(b.timeSig || score.timeSig);
      if (checks.length && !score.bars.some((b, i) => i && ts(b) !== ts(score.bars[i - 1]))) {
        corpus.steadyMeterFails = (corpus.steadyMeterFails || 0) + 1;
        if (!corpus.steadyExample) corpus.steadyExample = `${r.label}: ${checks.join(', ')}`;
      }
      for (const c of checks) {
        corpus.byCheck[c] = (corpus.byCheck[c] || 0) + 1;
        if (!corpus.examples[c]) corpus.examples[c] = { part: r.label, ...r.fails.find((x) => x.check === c) };
      }
    }
  }
}

// ---------- chord-name grammar: one grammar, both sides (docs/CHORD-GRAMMAR.md) ----------
function grammarContract(E, C) {
  const START = '/* >>> CHORD-NAME GRAMMAR v1 >>>', END = '/* <<< CHORD-NAME GRAMMAR v1 <<< */';
  const block = (t) => { const a = t.indexOf(START), b = t.indexOf(END); return a < 0 || b < a ? null : t.slice(a, b + END.length); };
  const rd = (root, f) => (fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), 'utf8') : null);
  const fails = [];
  const fail = (check, name, producer, consumer, owner = 'both') => fails.push({ check, bar: name, producer, consumer, owner });
  const tb = block(rd(args.ttp, 'engine.tsx') || ''), cb = block(rd(args.csmp, 'chordGrammar.js') || '');
  if (!tb || tb !== cb) fail('grammar-identity', 'chordGrammar.js', 'engine.tsx block', cb ? 'different bytes' : 'missing', 'CSMP: run scripts/sync-chord-grammar.mjs');
  for (const f of ['chord-grammar-cases.json', 'docs/CHORD-GRAMMAR.md'])
    if (rd(args.ttp, f) == null || rd(args.ttp, f) !== rd(args.csmp, f)) fail('grammar-identity', f, 'TTP copy', 'CSMP copy differs or missing');
  if (args.csm) {
    // chord-sheet-maker (the third copy): same block, cases and doc as TTP
    const mb = block(rd(args.csm, 'src/chordGrammar/chordGrammar.js') || '');
    if (!tb || tb !== mb) fail('grammar-identity', 'src/chordGrammar/chordGrammar.js', 'engine.tsx block', mb ? 'different bytes' : 'missing', 'CSM: run scripts/sync-chord-grammar.mjs');
    for (const f of ['chord-grammar-cases.json', 'docs/CHORD-GRAMMAR.md'])
      if (rd(args.ttp, f) == null || rd(args.ttp, f) !== rd(args.csm, f)) fail('grammar-identity', f, 'TTP copy', 'CSM copy differs or missing', 'CSM');
  }
  if (typeof E.parseChordName !== 'function' || !C.G) {
    fail('grammar-identity', 'parseChordName', E.parseChordName ? 'exported' : 'not exported by engine.tsx', C.G ? 'loaded' : 'chordGrammar.js not loaded');
    return { fails, names: 0, cases: 0 };
  }
  const cases = JSON.parse(rd(args.ttp, 'chord-grammar-cases.json') || '{"cases":[]}').cases;
  const J = (x) => JSON.stringify(x);
  for (const [n] of cases) if (J(E.parseChordName(n)) !== J(C.G.parse(n))) fail('grammar-read', n, J(E.parseChordName(n)).slice(0, 60), J(C.G.parse(n)).slice(0, 60));
  // every name TTP's engine WRITES (QUALITIES × 12 roots, plain and over a bass) read by CSMP's readers
  const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let names = 0;
  for (const q of E.QUALITIES) for (let r = 0; r < 12; r++) for (const bass of [null, NOTES[(r + 7) % 12], NOTES[(r + 2) % 12]]) {
    const sym = NOTES[r] + q.suffix + (bass ? '/' + bass : ''), t = E.parseChordName(sym);
    names++;
    if (!C.isChordLikeToken(sym)) fail('grammar-detect', sym, 'chord', 'not a chord token', 'CSMP');
    const m = [...C.AP.chordToMidi(sym)];
    const heard = new Set(m.slice(1).map((x) => (((x - m[1]) % 12) + 12) % 12));
    if (!m.length || m[0] % 12 !== (t.bassPc ?? t.rootPc) || m[1] % 12 !== t.rootPc || [...heard].some((x) => !t.intervals.includes(x)) || t.formula.required.some((x) => !heard.has(x)))
      fail('grammar-play', sym, t.pcs.join(' '), m.map((x) => x % 12).join(' '), 'CSMP');
    const x = C.mxHarmony(sym, 0);
    const st = /<root-step>([A-G])<\/root-step>(?:<alter>(-?1)<\/alter>)?/.exec(x), bs = /<bass-step>([A-G])<\/bass-step>(?:<bass-alter>(-?1)<\/bass-alter>)?/.exec(x);
    const rpc = st ? (PC[st[1]] + Number(st[2] || 0) + 12) % 12 : null, bpc = bs ? (PC[bs[1]] + Number(bs[2] || 0) + 12) % 12 : null;
    if (rpc !== t.rootPc || bpc !== t.bassPc) fail('grammar-musicxml', sym, `root ${t.rootPc} bass ${t.bassPc}`, `root ${rpc} bass ${bpc}`, 'CSMP');
  }
  return { fails, names, cases: cases.length };
}
const grammar = grammarContract(E, C);

// ---------- report ----------
const out = [];
let failures = 0;
const fixedGaps = [];
out.push('| Chart | Bars | Sections | Result |', '|---|---|---|---|');
for (const r of results) {
  failures += r.fails.length;
  let res = r.fails.length ? `❌ ${r.fails.length} failure(s)` : '✅ pass';
  if (r.knownGap && r.expected.length) res += `${r.fails.length ? ' + ' : ' — '}known gap ${r.knownGap.cause.slice(0, 1)} (${r.expected.length})`;
  if (r.knownGap && !r.expected.length) fixedGaps.push(r.id);
  out.push(`| ${r.id}${r.note ? ` (${r.note})` : ''} | ${r.bars} | ${r.sections} | ${res} |`);
}
const table = (rows) => {
  out.push('', '| Check | Bar | TTP sent | CSMP read | Owner |', '|---|---|---|---|---|');
  for (const f of rows.slice(0, 12)) out.push(`| ${f.check} | ${f.bar ?? '—'} | ${f.producer} | ${f.consumer} | ${f.owner} |`);
  if (rows.length > 12) out.push(`| … ${rows.length - 12} more | | | | |`);
};
for (const r of results.filter((x) => x.fails.length || x.expected.length || x.infos.length)) {
  out.push('', `### ${r.id}`);
  if (r.fails.length) table(r.fails);
  if (r.expected.length) {
    out.push('', `Known gap ${r.knownGap.cause}:`);
    table(r.expected);
  }
  for (const i of r.infos) out.push(`- info: ${i}`);
}
for (const id of fixedGaps) out.push('', `✳ ${id} now passes every check listed as a known gap: remove its knownGap entry in contract.mjs.`);
if (corpus) {
  out.push('', `### Corpus: ${corpus.parts} parts from ${corpus.files} files in the TTP root (first 4 pitched parts per file)`, '');
  out.push(`${corpus.failedParts} of ${corpus.parts} parts fail at least one check (${corpus.simplified || 0} melodic parts simplified to one chord per bar first, as the app does).`, '');
  if (corpus.failedParts) out.push(`${corpus.steadyMeterFails || 0} of those parts keep one meter throughout${corpus.steadyExample ? ` (first: ${corpus.steadyExample})` : ''}.`, '');
  if (Object.keys(corpus.byCheck).length) {
    out.push('| Check | Parts failing | Example |', '|---|---|---|');
    for (const [c, n] of Object.entries(corpus.byCheck).sort((a, b) => b[1] - a[1])) {
      const ex = corpus.examples[c];
      out.push(`| ${c} | ${n} | ${ex.part}${ex.bar ? `, bar ${ex.bar}` : ''}: TTP ${ex.producer} → CSMP ${ex.consumer} |`);
    }
  }
}
out.push('', `### Chord-name grammar: ${grammar.cases} conformance cases read identically, ${grammar.names} TTP-written names through CSMP's readers`, '');
if (grammar.fails.length) {
  failures += grammar.fails.length;
  table(grammar.fails);
} else out.push(`✅ same grammar block, cases and doc in ${args.csm ? 'all three checkouts (TTP, CSMP, CSM)' : 'both checkouts'}; every name TTP writes is detected, played (root, bass, only chord tones, every required tone) and exported to MusicXML (root, bass) by CSMP as the same chord.`);
out.push('', failures ? `**${failures} contract failure(s) in the canonical charts (beyond the known gaps).**` : '**Canonical charts: no failures beyond the known gaps.**');
console.log(out.join('\n'));
if (args.json) fs.writeFileSync(args.json, JSON.stringify({ results, corpus }, null, 2) + '\n');
process.exit(failures ? 1 : 0);

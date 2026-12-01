// Play-Along alignment on a synthetic take with a loud hi-hat (deterministic: seeded noise).
//
//   node align.mjs [--out <result.json>] [--repo <CSMP root>] [--old <old audioCapture.js>]
//
// 8 chords (C G Am F ×2) played with uneven lengths (rubato), hi-hat 8ths at 120 bpm at
// −60, 0 and +6 dB. The take is made at 48 kHz, resampled to 16 kHz by the app, and aligned to
// the chart. Reports match confidence and how far each detected chord start is from the true one.
// --old runs the same takes through another audioCapture.js too, for an A/B.
import path from 'node:path';
import {
  CSMP_ROOT,
  gitHead,
  lcg,
  loadAudioCapture,
  machine,
  parseArgs,
  writeJson,
} from './lib.mjs';

const args = parseArgs(process.argv.slice(2), { defaults: { repo: CSMP_ROOT } });
const SR = 48000;
const CHORDS = {
  C: [48, 60, 64, 67],
  G: [43, 59, 62, 67],
  Am: [45, 57, 60, 64],
  F: [41, 57, 60, 65],
};
const SEQ = ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F'];
const DURS = [2.2, 1.8, 2.6, 1.6, 2.0, 2.4, 1.7, 2.3];
const TOTAL = DURS.reduce((a, b) => a + b, 0) + 0.5;
const CHART = 'Title: AB\nTime: 4/4\nTempo: 120\n\n- A\n| C | G | Am | F |\n| C | G | Am | F |\n';
const HATS_DB = [-60, 0, 6];

function take(hatDb) {
  const rnd = lcg(12345);
  const x = new Float32Array(Math.ceil(SR * TOTAL));
  const starts = [];
  let t = 0;
  for (let k = 0; k < SEQ.length; k++) {
    starts.push(t);
    const n0 = Math.floor(t * SR);
    const n1 = Math.floor((t + DURS[k]) * SR);
    for (const m of CHORDS[SEQ[k]]) {
      const f = 440 * 2 ** ((m - 69) / 12);
      for (let h = 1; h <= 6; h++) {
        const a = 0.08 / h;
        for (let i = n0; i < n1; i++)
          x[i] +=
            a * Math.sin((2 * Math.PI * f * h * (i - n0)) / SR) * Math.exp(-(i - n0) / SR / 1.5);
      }
    }
    t += DURS[k];
  }
  // Hi-hat: white noise high-passed (second difference), 40 ms decay.
  const g = 10 ** (hatDb / 20);
  for (let ht = 0; ht < TOTAL - 0.1; ht += 0.25) {
    const n0 = Math.floor(ht * SR);
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < SR * 0.08 && n0 + i < x.length; i++) {
      const w = rnd();
      const hp = w - 2 * p1 + p2;
      p2 = p1;
      p1 = w;
      x[n0 + i] += g * 0.25 * hp * Math.exp(-i / SR / 0.04);
    }
  }
  return { x, starts };
}

async function run(AC) {
  const out = {};
  for (const hatDb of HATS_DB) {
    const { x, starts } = take(hatDb);
    const mono = AC.resample(x, SR, 16000);
    const r = await AC.alignReference(
      { mono, left: mono, right: mono, sampleRate: 16000 },
      CHART,
      {}
    );
    const errs = [];
    for (let ci = 0; ci < SEQ.length; ci++) {
      const seg = (r.dtw || []).find((s) => s.ci === ci);
      if (seg) errs.push(Math.abs(seg.sec - starts[ci]) * 1000);
    }
    errs.sort((a, b) => a - b);
    out[hatDb] = {
      confidencePct: +(r.confidence * 100).toFixed(1),
      useDtw: !!r.useDtw,
      chordsFound: errs.length,
      medianStartErrMs: errs.length ? Math.round(errs[(errs.length - 1) >> 1]) : null,
      maxStartErrMs: errs.length ? Math.round(errs[errs.length - 1]) : null,
    };
  }
  return out;
}

const current = await run(await loadAudioCapture(args.repo));
const old = args.old ? await run(await loadAudioCapture(args.repo, args.old)) : null;
const metrics = {};
for (const db of HATS_DB) {
  const tag = db < 0 ? `hatMinus${-db}dB` : `hatPlus${db}dB`;
  metrics[`${tag}ConfidencePct`] = current[db].confidencePct;
  metrics[`${tag}ChordsFound`] = current[db].chordsFound;
  metrics[`${tag}MedianStartErrMs`] = current[db].medianStartErrMs;
}
const result = {
  id: 'playalong:align',
  kind: 'playalong',
  metrics,
  context: {
    byHatDb: current,
    old: old ? { file: path.resolve(args.old), byHatDb: old } : null,
    chords: SEQ.length,
    repo: { root: path.resolve(args.repo), commit: gitHead(args.repo) },
    machine: machine(),
  },
  warnings: HATS_DB.filter((db) => current[db].chordsFound < SEQ.length).map(
    (db) => `hat ${db} dB: only ${current[db].chordsFound}/${SEQ.length} chords were placed`
  ),
};
if (args.out) writeJson(args.out, result);
console.log(JSON.stringify({ id: result.id, current, old }));

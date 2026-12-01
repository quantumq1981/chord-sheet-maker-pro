// Play-Along drum suppression (HPSS) on a 4-minute drum-heavy synthetic take (seeded, deterministic).
//
//   node hpss.mjs [--out <result.json>] [--repo <CSMP root>]
//
// Chords (C G Am F, lengths varying 1.8–2.4 s) with four loud broadband drum hits per chord,
// at 16 kHz. Aligned with HPSS off and on. The app default is on (alignReference hpss !== false).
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
const AC = await loadAudioCapture(args.repo);
const SR = 16000;
const SEC = 240;
const PROG = [
  [48, 60, 64, 67],
  [43, 59, 62, 67],
  [45, 57, 60, 64],
  [41, 57, 60, 65],
];

const x = new Float32Array(SR * SEC);
const starts = [];
const rnd = lcg(7);
for (let b = 0, t = 0; t < SEC - 2.2; b++) {
  const d = 1.8 + (0.6 * ((b * 7919) % 5)) / 4;
  starts.push(t);
  const n0 = Math.floor(t * SR);
  const n1 = Math.min(x.length, Math.floor((t + d) * SR));
  for (const m of PROG[b % 4]) {
    const f = 440 * 2 ** ((m - 69) / 12);
    for (let i = n0; i < n1; i++)
      x[i] += 0.05 * Math.sin((2 * Math.PI * f * (i - n0)) / SR) * Math.exp(-(i - n0) / SR / 1.5);
  }
  for (let k = 0; k < 4; k++) {
    const h = Math.floor((t + (k * d) / 4) * SR);
    for (let i = 0; i < 2400 && h + i < x.length; i++)
      x[h + i] += 0.35 * rnd() * Math.exp(-i / 500);
  }
  t += d;
}
const bars = starts.length;
const chart =
  'Title: H\nTime: 4/4\nTempo: 120\n\n- A\n' +
  Array.from({ length: Math.ceil(bars / 4) }, () => '| C | G | Am | F |').join('\n') +
  '\n';

const byMode = {};
for (const hpss of [false, true]) {
  const t0 = performance.now();
  const r = await AC.alignReference({ mono: x, left: x, right: x, sampleRate: SR }, chart, {
    hpss,
  });
  const ms = performance.now() - t0;
  const errs = [];
  for (let ci = 0; ci < bars; ci++) {
    const seg = (r.dtw || []).find((s) => s.ci === ci);
    if (seg) errs.push(Math.abs(seg.sec - starts[ci]) * 1000);
  }
  errs.sort((a, b) => a - b);
  byMode[hpss ? 'on' : 'off'] = {
    confidencePct: +(r.confidence * 100).toFixed(1),
    chordsFound: errs.length,
    medianStartErrMs: errs.length ? Math.round(errs[errs.length >> 1]) : null,
    p90StartErrMs: errs.length ? Math.round(errs[Math.floor(errs.length * 0.9)]) : null,
    runMs: Math.round(ms),
  };
}

const result = {
  id: 'playalong:hpss',
  kind: 'playalong',
  metrics: {
    hpssOnConfidencePct: byMode.on.confidencePct,
    hpssOffConfidencePct: byMode.off.confidencePct,
    hpssGainPts: +(byMode.on.confidencePct - byMode.off.confidencePct).toFixed(1),
    hpssOnChordsFoundPct: +((100 * byMode.on.chordsFound) / bars).toFixed(1),
    hpssOnMedianStartErrMs: byMode.on.medianStartErrMs,
    hpssOnRunMs: byMode.on.runMs,
  },
  context: {
    byMode,
    chords: bars,
    repo: { root: path.resolve(args.repo), commit: gitHead(args.repo) },
    machine: machine(),
  },
  warnings: [],
};
if (args.out) writeJson(args.out, result);
console.log(JSON.stringify({ id: result.id, ...byMode }));

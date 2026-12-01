// Play-Along resampler: stopband, passband, and the speed of a 4-minute stereo downsample.
//
//   node alias.mjs [--out <result.json>] [--repo <CSMP root>] [--capture <other audioCapture.js>]
//
// A tone of each frequency is resampled from 48 kHz and from 44.1 kHz to the 16 kHz analysis
// rate; the level is the RMS of the output after the filter has settled (first quarter
// skipped), relative to the input tone, in dB. Same method as tests/audioCapture.test.mjs.
import path from 'node:path';
import { CSMP_ROOT, gitHead, loadAudioCapture, machine, parseArgs, writeJson } from './lib.mjs';

const args = parseArgs(process.argv.slice(2), { defaults: { repo: CSMP_ROOT } });
const AC = await loadAudioCapture(args.repo, args.capture || null);
const TARGET = 16000;

function toneLevelDb(freq, from) {
  const x = new Float32Array(from * 2);
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * freq * i) / from);
  const y = AC.resample(x, from, TARGET);
  let s = 0;
  let n = 0;
  for (let i = Math.floor(y.length / 4); i < y.length; i++, n++) s += y[i] * y[i];
  return 20 * Math.log10(Math.sqrt(s / n) / (0.5 / Math.SQRT2));
}

const sweep = {};
for (const from of [48000, 44100]) {
  sweep[from] = {};
  for (const f of [100, 1000, 4000, 6000, 9000, 10000, 12000, 15000])
    sweep[from][f] = +toneLevelDb(f, from).toFixed(2);
}
const worst = (key) => Math.max(sweep[48000][key], sweep[44100][key]);
const passbandDevDb = Math.max(...[100, 1000, 4000, 6000].map((f) => Math.abs(sweep[48000][f])));

// 4 minutes of stereo at 48 kHz → 16 kHz (what decodeToPcm does to L and R). Machine-dependent.
const long = new Float32Array(48000 * 240);
const rnd = (() => {
  let s = 1;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
})();
for (let i = 0; i < long.length; i++) long[i] = 0.3 * rnd();
const t0 = performance.now();
AC.resample(long, 48000, TARGET);
AC.resample(long, 48000, TARGET);
const resampleMs = performance.now() - t0;

const result = {
  id: 'playalong:resampler',
  kind: 'playalong',
  metrics: {
    stopband12kDb: +worst(12000).toFixed(2),
    stopband15kDb: +worst(15000).toFixed(2),
    passbandMaxDevDb: +passbandDevDb.toFixed(2),
    resample4minStereoMs: +resampleMs.toFixed(0),
  },
  context: {
    sweepDb: sweep,
    note: 'stopband = worse of 48k and 44.1k sources; passband = 100/1000/4000/6000 Hz from 48k',
    capture: args.capture ? path.resolve(args.capture) : 'audioCapture.js',
    repo: { root: path.resolve(args.repo), commit: gitHead(args.repo) },
    machine: machine(),
  },
  warnings: [],
};
if (args.out) writeJson(args.out, result);
console.log(JSON.stringify({ id: result.id, ...result.metrics }));

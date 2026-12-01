// Real-time scheduling probe for Chord Sheet Maker Pro's ▶ Play, on a live AudioContext.
//
//   node lag.mjs --chart <file.csmpn> [--cpu 1|4|6] [--repeat 5] [--window-ms 5000]
//                [--id probe:name@6x] [--out <result.json>] [--repo <CSMP root>]
//
// Measures how long play() blocks the main thread (the first scheduling pass), the most
// audio sources alive at once while playing, and what is left after stop().
// --cpu throttles the page's MAIN thread through CDP (a stand-in for a slow phone); the
// audio rendering thread is not slowed. Late-note dropping (50 ms) is not measured here:
// tests/audioPlayback.test.mjs asserts it with a fake clock.
// Each repeat runs in a fresh tab (cold JavaScript, like a first tap); the first-pass time is
// reported as the median over repeats, because a single run is noisy (±10 ms at 4–6×).
// Live sources are watched for --window-ms on the first run and 1 s on the others.
import path from 'node:path';
import fs from 'node:fs';
import {
  CSMP_ROOT,
  gitHead,
  machine,
  openPage,
  parseArgs,
  throttleCpu,
  writeJson,
} from './lib.mjs';

const args = parseArgs(process.argv.slice(2), {
  defaults: { repo: CSMP_ROOT, cpu: '1', repeat: '5', 'window-ms': '5000' },
  required: ['chart'],
  usage:
    'node lag.mjs --chart <file.csmpn> [--cpu 1|4|6] [--repeat 5] [--window-ms 5000] [--id ...] [--out result.json]',
});
const cpu = Number(args.cpu);
const windowMs = Number(args['window-ms']);
const repeat = Math.max(1, Number(args.repeat));
const chart = fs.readFileSync(args.chart, 'utf8');
const id = args.id || `probe:${path.basename(args.chart, path.extname(args.chart))}@${cpu}x`;

// Runs in the page.
async function measure({ chart, windowMs }) {
  const sched = AudioPlayback.buildSchedule(chart);
  const p = AudioPlayback.createPlayer();
  const ctx = p.ensureCtx();
  await ctx.resume();
  await new Promise((res) => setTimeout(res, 300));
  const hasLive = typeof p.liveCount === 'function';
  const w0 = performance.now();
  p.play(sched, null);
  const firstPassMs = performance.now() - w0;
  let maxLive = hasLive ? p.liveCount() : null;
  const steps = Math.max(1, Math.round(windowMs / 200));
  for (let i = 0; i < steps; i++) {
    await new Promise((res) => setTimeout(res, 200));
    if (hasLive) maxLive = Math.max(maxLive, p.liveCount());
  }
  const elapsed = typeof p.elapsed === 'function' ? p.elapsed() : null;
  const state = ctx.state;
  p.stop();
  const left = hasLive ? p.liveCount() : null;
  await ctx.close();
  return {
    firstPassMs,
    maxLive,
    liveAfterStop: left,
    elapsed,
    state,
    strikes: sched.strikes.length,
    bassNotes: sched.bass ? sched.bass.length : null,
    hats: sched.hats ? sched.hats.length : null,
    duration: sched.duration,
  };
}

const app = await openPage(args.repo, { autoplay: true });
try {
  const runs = [];
  for (let k = 0; k < repeat; k++) {
    const page = k === 0 ? app.page : await app.newPage();
    await page.goto(`${app.origin}/index.html`, { waitUntil: 'load' });
    await page.waitForFunction(
      () => window.AudioPlayback && window.parseHybridChartFromCSMPN,
      null,
      {
        timeout: 20000,
      }
    );
    await throttleCpu(page, cpu);
    runs.push(await page.evaluate(measure, { chart, windowMs: k === 0 ? windowMs : 1000 }));
    await page.close();
  }
  const r = runs[0];
  const passes = runs.map((x) => x.firstPassMs).sort((a, b) => a - b);
  const median = passes[Math.floor((passes.length - 1) / 2)];
  const maxLive = runs.some((x) => x.maxLive == null)
    ? null
    : Math.max(...runs.map((x) => x.maxLive));
  const leftAfterStop = runs.some((x) => x.liveAfterStop == null)
    ? null
    : Math.max(...runs.map((x) => x.liveAfterStop));
  const result = {
    id,
    kind: 'probe',
    metrics: {
      firstPassMs: +median.toFixed(2),
      firstPassMaxMs: +passes[passes.length - 1].toFixed(2),
      maxLiveSources: maxLive,
      liveAfterStop: leftAfterStop,
      clockAdvancedSec: r.elapsed != null ? +r.elapsed.toFixed(2) : null,
    },
    context: {
      cpuThrottle: cpu,
      repeats: repeat,
      firstPassRunsMs: runs.map((x) => +x.firstPassMs.toFixed(2)),
      windowMs,
      contextState: r.state,
      strikes: r.strikes,
      bassNotes: r.bassNotes,
      hats: r.hats,
      songSec: +r.duration.toFixed(2),
      chart: path.basename(args.chart),
      repo: { root: path.resolve(args.repo), commit: gitHead(args.repo) },
      chromium: app.chromium,
      machine: machine(),
      pageErrors: app.errors,
    },
    warnings: runs.some((x) => x.state !== 'running')
      ? ['an AudioContext was not running: timings are not real']
      : [],
  };
  if (args.out) writeJson(args.out, result);
  console.log(JSON.stringify({ id, ...result.metrics }));
} finally {
  await app.close();
}

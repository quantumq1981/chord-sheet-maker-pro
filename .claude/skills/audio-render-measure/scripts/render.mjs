// Render Chord Sheet Maker Pro's ▶ Play offline, exactly as the app schedules it.
//
//   node render.mjs --chart <file.csmpn> --out <file.f32> [--id csmp:name] [--repo <CSMP root>] [--sr 44100]
//
// Writes raw little-endian float32 mono PCM plus <out>.json (the sidecar analyze.py needs).
// The page's AudioContext is replaced by an OfflineAudioContext and the player is asked to
// schedule the whole song (lookahead: Infinity), so the render is deterministic.
import fs from 'node:fs';
import path from 'node:path';
import {
  CSMP_ROOT,
  firstSoundSec,
  gitHead,
  machine,
  openPage,
  parseArgs,
  writeF32,
  writeJson,
} from './lib.mjs';

const USAGE =
  'node render.mjs --chart <file.csmpn> --out <file.f32> [--id csmp:name] [--repo <root>] [--sr 44100]';
const args = parseArgs(process.argv.slice(2), {
  defaults: { repo: CSMP_ROOT, sr: '44100' },
  required: ['chart', 'out'],
  usage: USAGE,
});
const sampleRate = Number(args.sr);
const chart = fs.readFileSync(args.chart, 'utf8');
const id = args.id || 'csmp:' + path.basename(args.chart, path.extname(args.chart));

const app = await openPage(args.repo);
try {
  await app.page.goto(`${app.origin}/index.html`, { waitUntil: 'load' });
  await app.page.waitForFunction(
    () => window.AudioPlayback && window.parseHybridChartFromCSMPN,
    null,
    {
      timeout: 20000,
    }
  );
  const res = await app.page.evaluate(
    async ({ chart, sampleRate }) => {
      const toB64 = (d) => {
        let s = '';
        const u8 = new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
        for (let i = 0; i < u8.length; i += 0x8000)
          s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return btoa(s);
      };
      const sched = AudioPlayback.buildSchedule(chart);
      const length = Math.ceil(sampleRate * (sched.duration + 1));
      class OfflineAsLive extends OfflineAudioContext {
        constructor() {
          super(1, length, sampleRate);
        }
        get state() {
          return 'running';
        }
        resume() {
          return Promise.resolve();
        }
        close() {
          return Promise.resolve();
        }
      }
      window.AudioContext = OfflineAsLive;
      window.webkitAudioContext = OfflineAsLive;
      // Earliest scheduled source start = t0 + first event, whatever the player exposes.
      // (AudioBufferSourceNode has its own start(); the others inherit the base one.)
      let firstStart = Infinity;
      for (const proto of [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype]) {
        if (!Object.prototype.hasOwnProperty.call(proto, 'start')) continue;
        const orig = proto.start;
        proto.start = function (when = 0, ...rest) {
          // A few-sample silent buffer is the iOS audio unlock, started at 0 from the tap.
          const unlock = this.buffer && this.buffer.length < 64;
          if (!unlock && when < firstStart) firstStart = when;
          return orig.call(this, when, ...rest);
        };
      }
      const player = AudioPlayback.createPlayer({ lookahead: Infinity });
      const w0 = performance.now();
      player.play(sched, null);
      const scheduleMs = performance.now() - w0;
      // currentTime is 0 until rendering starts, so elapsed() = −(start offset).
      const el = typeof player.elapsed === 'function' ? player.elapsed() : null;
      const t0 = el != null && el < 0 ? -el : null;
      const buf = await player.ensureCtx().startRendering();
      const firstEvent = Math.min(
        sched.strikes.length ? sched.strikes[0].t : Infinity,
        sched.bass && sched.bass.length ? sched.bass[0].t : Infinity,
        sched.hats && sched.hats.length ? sched.hats[0].t : Infinity
      );
      return {
        b64: toB64(buf.getChannelData(0)),
        t0,
        firstStart: Number.isFinite(firstStart) ? firstStart : null,
        firstEvent: Number.isFinite(firstEvent) ? firstEvent : 0,
        tempo: sched.tempo,
        duration: sched.duration,
        scheduleMs,
        strikeT: sched.strikes.map((s) => +s.t.toFixed(4)),
        bassNotes: sched.bass ? sched.bass.length : null,
        hats: sched.hats ? sched.hats.length : null,
        barStarts: sched.barStarts || null,
      };
    },
    { chart, sampleRate }
  );
  const pcm = writeF32(args.out, res.b64);
  const first = firstSoundSec(pcm, sampleRate);
  const fromSources = res.firstStart != null ? res.firstStart - res.firstEvent : null;
  const t0 = res.t0 != null ? res.t0 : fromSources;
  if (t0 == null) throw new Error('nothing was scheduled: no start offset can be found');
  if (res.t0 != null && fromSources != null && Math.abs(res.t0 - fromSources) > 0.002)
    throw new Error(
      `player start offset ${res.t0} s disagrees with the first scheduled source (${fromSources} s)`
    );
  const sidecar = {
    schema: 1,
    id,
    kind: 'csmp-play',
    sampleRate,
    channels: 1,
    t0: +t0.toFixed(4),
    t0Source: res.t0 != null ? 'player.elapsed' : 'first-source-start',
    firstSoundSec: first,
    // Time from the scheduled start to the first audible sample: Chromium's
    // DynamicsCompressor delays its output by its lookahead (~6 ms).
    outputDelayMs: first != null ? +((first - t0 - res.firstEvent) * 1000).toFixed(2) : null,
    tempo: res.tempo,
    duration: res.duration,
    scheduleMs: +res.scheduleMs.toFixed(2),
    strikes: res.strikeT.length,
    strikeT: res.strikeT,
    bassNotes: res.bassNotes,
    hats: res.hats,
    barStarts: res.barStarts,
    chart: path.basename(args.chart),
    repo: { root: path.resolve(args.repo), commit: gitHead(args.repo) },
    chromium: app.chromium,
    machine: machine(),
    blockedRequests: app.blocked.length,
    pageErrors: app.errors,
  };
  writeJson(args.out + '.json', sidecar);
  console.log(
    JSON.stringify({
      id,
      t0: sidecar.t0,
      t0Source: sidecar.t0Source,
      strikes: sidecar.strikes,
      duration: res.duration,
    })
  );
} finally {
  await app.close();
}

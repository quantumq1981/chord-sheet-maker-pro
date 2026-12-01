// Render Tab-Translator-Pro's playScore (▶ Play; 🎧 Check by ear uses the same voice) offline.
//
//   node ttp-render.mjs --ttp <TTP root> --file "<score file in TTP root>" --part <n> --out <file.f32>
//                       [--bars 16] [--id ttp:name] [--sr 44100]
//
// playScore() exposes no start offset, so t0 is the earliest scheduled source start minus the
// first event time (exact, and not shifted by the compressor's output delay).
import fs from 'node:fs';
import path from 'node:path';
import {
  firstSoundSec,
  gitHead,
  machine,
  openPage,
  parseArgs,
  writeF32,
  writeJson,
} from './lib.mjs';

const USAGE =
  'node ttp-render.mjs --ttp <root> --file "<score>" --part <n> --out <file.f32> [--bars 16] [--id ttp:name] [--sr 44100]';
const args = parseArgs(process.argv.slice(2), {
  defaults: { bars: '16', sr: '44100' },
  required: ['ttp', 'file', 'part', 'out'],
  usage: USAGE,
});
const sampleRate = Number(args.sr);
if (!fs.existsSync(path.join(args.ttp, args.file)))
  throw new Error(`no such file in the TTP root: ${args.file}`);
const id =
  args.id || 'ttp:' + path.basename(args.file, path.extname(args.file)).replace(/\s+/g, '-');

const app = await openPage(args.ttp);
try {
  // A blank page on the server's origin: engine.tsx is imported directly (it is plain ES).
  await app.page.goto(`${app.origin}/`, { waitUntil: 'commit' }).catch(() => {});
  await app.page.setContent('<!doctype html><title>render</title>');
  const res = await app.page.evaluate(
    async ({ origin, file, part, bars, sampleRate }) => {
      const toB64 = (d) => {
        let s = '';
        const u8 = new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
        for (let i = 0; i < u8.length; i += 0x8000)
          s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return btoa(s);
      };
      const E = await import(`${origin}/engine.tsx`);
      const bytes = new Uint8Array(
        await (await fetch(`${origin}/${encodeURIComponent(file)}`)).arrayBuffer()
      );
      let score = await E.parseGuitarProOrXML(bytes, file, true, part);
      score = { ...score, bars: score.bars.slice(0, bars) };
      const bpm = score.tempo || 100;
      const { duration, events } = E.scoreEventTimes(score, bpm);
      const length = Math.ceil(sampleRate * (duration + 1));
      let ctx = null;
      class OfflineAsLive extends OfflineAudioContext {
        constructor() {
          super(1, length, sampleRate);
          ctx = this;
        }
        close() {
          return Promise.resolve();
        }
      }
      window.AudioContext = OfflineAsLive;
      window.webkitAudioContext = OfflineAsLive;
      let firstStart = Infinity;
      for (const proto of [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype]) {
        if (!Object.prototype.hasOwnProperty.call(proto, 'start')) continue;
        const orig = proto.start;
        proto.start = function (when = 0, ...rest) {
          const unlock = this.buffer && this.buffer.length < 64;
          if (!unlock && when < firstStart) firstStart = when;
          return orig.call(this, when, ...rest);
        };
      }
      const w0 = performance.now();
      E.playScore(score, bpm, {});
      const scheduleMs = performance.now() - w0;
      if (!ctx) throw new Error('playScore did not create an AudioContext');
      const buf = await ctx.startRendering();
      return {
        b64: toB64(buf.getChannelData(0)),
        firstStart: Number.isFinite(firstStart) ? firstStart : null,
        firstEvent: events.length ? events[0].start : 0,
        strikeT: events.map((e) => +e.start.toFixed(4)),
        tempo: bpm,
        duration,
        scheduleMs,
        part: (score.parts || [])[part]?.name || null,
      };
    },
    {
      origin: app.origin,
      file: args.file,
      part: Number(args.part),
      bars: Number(args.bars),
      sampleRate,
    }
  );
  const pcm = writeF32(args.out, res.b64);
  if (res.firstStart == null)
    throw new Error('nothing was scheduled: no start offset can be found');
  const t0 = res.firstStart - res.firstEvent;
  const first = firstSoundSec(pcm, sampleRate);
  const sidecar = {
    schema: 1,
    id,
    kind: 'ttp-play',
    sampleRate,
    channels: 1,
    t0: +t0.toFixed(4),
    t0Source: 'first-source-start',
    firstSoundSec: first,
    outputDelayMs: first != null ? +((first - t0 - res.firstEvent) * 1000).toFixed(2) : null,
    tempo: res.tempo,
    duration: res.duration,
    scheduleMs: +res.scheduleMs.toFixed(2),
    strikes: res.strikeT.length,
    strikeT: res.strikeT,
    score: {
      file: args.file,
      part: Number(args.part),
      partName: res.part,
      bars: Number(args.bars),
    },
    repo: { root: path.resolve(args.ttp), commit: gitHead(args.ttp) },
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
      part: res.part,
      strikes: sidecar.strikes,
      duration: res.duration,
    })
  );
} finally {
  await app.close();
}

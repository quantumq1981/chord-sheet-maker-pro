// Shared helpers for the audio-render-measure scripts.
//
// serve() puts a checkout on localhost; openPage() launches headless Chromium
// with every request outside that server refused (listed in `blocked`, so a
// new CDN dependency shows up instead of silently downloading).
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

export const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CSMP_ROOT = path.resolve(SKILL_DIR, '../../..');

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.tsx': 'text/javascript', // Tab-Translator-Pro's engine.tsx is plain ES
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

/** --key value and --flag (=true). Unknown keys are kept; missing required ones throw. */
export function parseArgs(argv, spec) {
  const out = { ...spec.defaults };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Error(`unexpected argument: ${a}`);
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next == null || next.startsWith('--')) out[key] = true;
    else {
      out[key] = next;
      i++;
    }
  }
  for (const k of spec.required || []) {
    if (out[k] == null) throw new Error(`missing --${k}\n${spec.usage || ''}`);
  }
  return out;
}

export function serve(rootDir) {
  const root = path.resolve(rootDir);
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(root, rel.endsWith('/') ? rel + 'index.html' : rel);
    if (!file.startsWith(root)) {
      res.writeHead(403);
      res.end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, {
        'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      });
      res.end(data);
    });
  });
  return new Promise((resolve) =>
    srv.listen(0, '127.0.0.1', () =>
      resolve({ port: srv.address().port, close: () => new Promise((r) => srv.close(r)) })
    )
  );
}

export async function openPage(root, { autoplay = false } = {}) {
  const { chromium } = require('playwright');
  const server = await serve(root);
  const origin = `http://127.0.0.1:${server.port}`;
  const browser = await chromium.launch(
    autoplay ? { args: ['--autoplay-policy=no-user-gesture-required'] } : {}
  );
  const blocked = [];
  const errors = [];
  // A fresh tab: cold JavaScript, network closed to everything but the local server.
  async function newPage() {
    const page = await browser.newPage();
    await page.route(
      (u) => !u.href.startsWith(origin),
      (route) => {
        blocked.push(route.request().url());
        return route.abort();
      }
    );
    page.on('pageerror', (e) => errors.push(e.message));
    return page;
  }
  const page = await newPage();
  return {
    page,
    newPage,
    origin,
    blocked,
    errors,
    chromium: browser.version(),
    async close() {
      await browser.close();
      await server.close();
    },
  };
}

/** Throttle the page's main thread (CDP). The audio rendering thread is NOT slowed. */
export async function throttleCpu(page, rate) {
  if (!(rate > 1)) return;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
}

export function gitHead(root) {
  try {
    const sha = execSync('git rev-parse --short HEAD', {
      cwd: root,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    const dirty = execSync('git status --porcelain --untracked-files=no', {
      cwd: root,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    return dirty ? sha + '+dirty' : sha; // +dirty = tracked files changed (untracked ignored)
  } catch {
    return null; // an exported tree (git archive) has no history
  }
}

export function machine() {
  const cpus = os.cpus();
  return {
    node: process.version,
    platform: process.platform,
    cpus: cpus.length,
    cpuModel: cpus[0]?.model,
  };
}

export function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
}

/** Decode the base64 float32 PCM the page returns and write it as raw little-endian .f32. */
export function writeF32(file, b64) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const buf = Buffer.from(b64, 'base64');
  fs.writeFileSync(file, buf);
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

/** Seconds of the first sample whose magnitude exceeds `floor` (the synths start from silence). */
export function firstSoundSec(pcm, sampleRate, floor = 1e-4) {
  for (let i = 0; i < pcm.length; i++) if (Math.abs(pcm[i]) > floor) return i / sampleRate;
  return null;
}

/**
 * Load the app's AudioCapture (Play-Along) in a Node vm context, with the scripts it needs.
 * `captureFile` swaps in another audioCapture.js (e.g. an old copy, for an A/B).
 */
export async function loadAudioCapture(repo, captureFile = null) {
  const vm = await import('node:vm');
  const { pathToFileURL } = await import('node:url');
  const engine = await import(pathToFileURL(path.join(repo, 'recognitionEngine.mjs')).href);
  const ctx = {
    window: {},
    module: { exports: {} },
    console,
    Float32Array,
    Float64Array,
    Math,
    Promise,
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
  ctx.window.dispatchEvent = () => {};
  ctx.window.addEventListener = () => {};
  ctx.window.RecognitionBridge = { loadEngine: async () => engine };
  vm.createContext(ctx);
  const deps = [
    'utils.js',
    'chordGrammar.js',
    'chordTheory.js',
    'chordProcessing.js',
    'csmpnParser.js',
    'musicXmlCore.js',
    'renderer.js',
    'importPipeline.js',
    'audioPlayback.js',
  ];
  for (const f of deps)
    vm.runInContext(fs.readFileSync(path.join(repo, f), 'utf8'), ctx, { filename: f });
  const cap = captureFile || path.join(repo, 'audioCapture.js');
  vm.runInContext(fs.readFileSync(cap, 'utf8'), ctx, { filename: path.basename(cap) });
  if (!ctx.window.AudioCapture) throw new Error(`${cap} did not define window.AudioCapture`);
  return ctx.window.AudioCapture;
}

/** Deterministic noise (the same LCG the original harness used). */
export function lcg(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
}

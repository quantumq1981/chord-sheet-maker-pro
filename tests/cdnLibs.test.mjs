/*
 * cdnLibs.test.mjs — the on-demand libraries (cdnLibs.js) and the rules that keep them safe:
 * exact versions with a hash, nothing third-party in the page itself, and a PDF reader that
 * never runs code from a PDF.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8');
const flush = () => new Promise((r) => setImmediate(r));

/** A page with scripts that load (`onScript` decides), a fetch and an offline cache. */
function page({ onScript = () => true, onFetch = () => true, cached = [], nav = {} } = {}) {
  const scripts = [];
  const fetched = [];
  const cache = new Set(cached);
  const ctx = vm.createContext({ setTimeout, clearTimeout, Promise, console: { warn() {} } });
  ctx.window = ctx;
  ctx.document = {
    createElement: () => ({ remove() {} }),
    head: {
      appendChild(s) {
        scripts.push(s);
        const ok = onScript(s, scripts.length, cache);
        setImmediate(() => {
          if (!ok) return s.onerror();
          for (const lib of Object.values(ctx.CdnLibs.LIBS))
            if (s.src.endsWith(lib.path))
              ctx[lib.global] = { GlobalWorkerOptions: {}, from: s.src };
          s.onload();
        });
      },
    },
  };
  ctx.Blob = class {
    constructor(parts) {
      this.parts = parts;
    }
  };
  ctx.URL = { createObjectURL: () => 'blob:worker' };
  ctx.fetch = async (url, init) => {
    fetched.push({ url, init });
    const ok = onFetch(url, fetched.length);
    return { ok, status: ok ? 200 : 403, blob: async () => ({ url }) };
  };
  ctx.caches = {
    keys: async () => ['csmp-v1', 'ttp-models'],
    open: async (name) => ({
      delete: async (url) => {
        assert.match(name, /^csmp-/, 'another app’s cache is never touched');
        return cache.delete(url);
      },
    }),
    match: async (url) => (cache.has(url) ? {} : undefined),
  };
  ctx.navigator = nav;
  vm.runInContext(read('cdnLibs.js'), ctx);
  return { ctx, scripts, fetched, cache, CdnLibs: ctx.CdnLibs };
}

test('nothing is loaded until it is asked for, and then only once', async () => {
  const { CdnLibs, scripts } = page();
  await flush();
  assert.equal(scripts.length, 0);
  const [a, b] = await Promise.all([CdnLibs.load('jszip'), CdnLibs.load('jszip')]);
  assert.equal(a, b);
  assert.equal(scripts.length, 1);
  assert.equal(CdnLibs.ready('jszip'), a);
  assert.equal(scripts[0].integrity, CdnLibs.LIBS.jszip.integrity);
  assert.equal(scripts[0].crossOrigin, 'anonymous', 'needed for the hash check');
});

test('a bad copy in the offline cache is thrown away and the file fetched again', async () => {
  const { CdnLibs, scripts, cache } = page({
    cached: ['https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'],
    onScript: (s, n, c) => !c.has(s.src),
  });
  assert.ok(await CdnLibs.load('jspdf'));
  assert.equal(scripts.length, 2);
  assert.equal(cache.size, 0);
});

test('a failure is a sentence, and the next try starts over', async () => {
  let online = false;
  const { CdnLibs, scripts } = page({ onScript: () => online });
  await assert.rejects(CdnLibs.load('html2canvas'), {
    message: "Couldn't load the image tools. Check your connection and try again.",
  });
  assert.equal(scripts.length, 2, 'one try and one retry');
  online = true;
  assert.ok(await CdnLibs.load('html2canvas'));
  CdnLibs.preload(['abcjs']); // never an unhandled rejection
  await flush();
});

test('pdf.js gets a worker made of the checked bytes, not a bare CDN address', async () => {
  const { CdnLibs, ctx, fetched } = page();
  const pdfjs = await CdnLibs.load('pdfjs');
  assert.equal(pdfjs, ctx.pdfjsLib);
  assert.equal(pdfjs.GlobalWorkerOptions.workerSrc, 'blob:worker');
  assert.equal(fetched.length, 1);
  assert.equal(fetched[0].init.integrity, CdnLibs.LIBS.pdfjs.worker.integrity);
});

test('warming fetches each file once for offline use and runs none of them', async () => {
  const have = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
  const sw = { ready: Promise.resolve(), controller: {} };
  const { CdnLibs, scripts, fetched } = page({ cached: [have], nav: { serviceWorker: sw } });
  const n = await CdnLibs.warm();
  assert.equal(n, 6, 'seven files, one already kept');
  assert.ok(!fetched.some((f) => f.url === have));
  assert.ok(fetched.every((f) => f.init.integrity && f.init.priority === 'low'));
  assert.equal(scripts.length, 0);
});

test('warming leaves metered, offline and worker-less visits alone, and never throws', async () => {
  const sw = { ready: Promise.resolve(), controller: {} };
  for (const nav of [
    {},
    { serviceWorker: { ready: Promise.resolve(), controller: null } },
    { serviceWorker: sw, onLine: false },
    { serviceWorker: sw, connection: { saveData: true } },
  ]) {
    const { CdnLibs, fetched } = page({ nav });
    assert.equal(await CdnLibs.warm(), 0);
    assert.equal(fetched.length, 0);
  }
  const failing = page({ nav: { serviceWorker: sw }, onFetch: () => false });
  assert.equal(await failing.CdnLibs.warm(), 0);
});

test('one file that fails to warm does not keep the others from the offline cache', async () => {
  const sw = { ready: Promise.resolve(), controller: {} };
  const { CdnLibs, fetched } = page({
    nav: { serviceWorker: sw },
    onFetch: (url) => !url.includes('pdf.worker'),
  });
  assert.equal(await CdnLibs.warm(), 6, 'seven files, one refused');
  assert.equal(fetched.length, 7, 'every file was asked for');
});

test('every library is one exact version with a SHA-384', () => {
  const { CdnLibs } = page();
  const files = Object.values(CdnLibs.LIBS).flatMap((l) => [l, ...(l.worker ? [l.worker] : [])]);
  assert.equal(files.length, 7);
  for (const f of files) {
    assert.match(f.path, /^(@[\w-]+\/)?[\w-]+@\d+\.\d+\.\d+\//, f.path);
    assert.match(f.integrity, /^sha384-[A-Za-z0-9+/]{64}$/, f.path);
  }
  const gp = read('importGuitarPro.js');
  assert.match(gp, /alphatab@\d+\.\d+\.\d+\/dist/);
  assert.match(gp, /_GP_AT_SRI = 'sha384-[A-Za-z0-9+/]{64}'/);
  assert.match(gp, /script\.integrity = _GP_AT_SRI/);
});

test('the page itself loads no third-party script, and no script from the domain root', () => {
  const html = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  const srcs = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(srcs.length > 30);
  for (const src of srcs) {
    assert.ok(!/^(https?:)?\/\//.test(src), `${src} belongs in cdnLibs.js`);
    // "/src/…" is the domain root; the app lives at /chord-sheet-maker-pro/. {vt} notation
    // was missing from the live site for months because of one such path.
    assert.ok(!src.startsWith('/'), `${src} is not served on GitHub Pages`);
  }
  assert.ok(
    srcs.indexOf('cdnLibs.js') >= 0 && srcs.indexOf('cdnLibs.js') < srcs.indexOf('renderer.js')
  );
  assert.ok(srcs.includes('vexflowNotation.js'));
  assert.ok(!html.includes('cdnjs.cloudflare.com'), 'the CSP allows only the CDN in use');
});

test('no PDF can run code: every getDocument call turns pdf.js eval off (CVE-2024-4367)', () => {
  let calls = 0;
  for (const f of readdirSync(ROOT).filter((n) => /\.(js|mjs|html)$/.test(n))) {
    for (const m of read(f).matchAll(/\bgetDocument\(([^;]*?)\);/gs)) {
      calls++;
      assert.match(m[1], /isEvalSupported:\s*false/, `${f}: getDocument(${m[1]})`);
    }
  }
  assert.ok(calls >= 1);
});
